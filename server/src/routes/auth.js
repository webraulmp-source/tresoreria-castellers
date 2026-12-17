import { Router } from 'express';
import { config } from '../config.js';
import { getSetting, memberBy, memberByEmail, memberById, createMember, updateMember, calConfigurar, vinculatsOf, teCompte } from '../data.js';
import { nomMostrar } from '../util.js';
import { getRols, permisosDe } from '../permissions.js';
import { hashPassword, checkPassword, contrasenyaFeble, signSession, signImpersonation, setSessionCookie, clearSessionCookie, publicMember, requireAuth } from '../auth.js';
import { estatLimit, comptaIntent, reiniciaLimit } from '../services/limits.js';
import { token, isEmail, nowIso, hashToken } from '../util.js';
import { sendMail, textToHtml, mailBranding } from '../services/mail.js';
import { channelStatus } from '../services/notify.js';

export const authRouter = Router();
async function enllacos() {
  const s = await (await import('../data.js')).allSettings();
  return Object.fromEntries(['web_url', 'instagram_url', 'x_url', 'facebook_url', 'youtube_url'].map((k) => [k.replace('_url', ''), String(s[k] || '').trim()]).filter(([, v]) => /^https?:\/\//.test(v)));
}
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);

/** Estat inicial: cal crear el primer administrador? */
authRouter.get('/status', wrap(async (req, res) => {
  res.json({ needsSetup: await calConfigurar(), colla: await getSetting('nom_colla'), color: await getSetting('color_primari'), colors_tipus: await getSetting('colors_tipus'), temporada: await getSetting('temporada_actual'), channels: channelStatus(), vapidPublicKey: config.vapid.publicKey, googleClientId: config.googleClientId, links: await enllacos(), rols: await getRols() });
}));

/** Primer administrador (només si no n'hi ha cap) */
authRouter.post('/setup', wrap(async (req, res) => {
  if (!(await calConfigurar())) return res.status(400).json({ error: 'L\'aplicació ja està configurada' });
  const { nom, cognoms = '', email, password } = req.body || {};
  if (!nom || !isEmail(email)) return res.status(400).json({ error: 'Cal el nom i un correu vàlid' });
  const feble = contrasenyaFeble(password); if (feble) return res.status(400).json({ error: feble });
  const existing = await memberByEmail(email);
  const m = existing
    ? await updateMember(existing.id, { rol: 'admin', password_hash: await hashPassword(password), actiu: 1 })
    : await createMember({ nom, cognoms, email: email.toLowerCase(), password_hash: await hashPassword(password), rol: 'admin', cal_token: token(), data_alta: nowIso().slice(0, 10) });
  setSessionCookie(res, signSession(m));
  res.json({ user: await meWithLinks(m) });
}));

// Màxim 8 intents fallits per compte cada 15 minuts (contra endevinar contrasenyes)
const LIMIT_LOGIN = { max: 8, minuts: 15 };
authRouter.post('/login', wrap(async (req, res) => {
  const { email, password } = req.body || {};
  const correu = String(email || '').trim().toLowerCase();
  const lim = await estatLimit('login', correu, LIMIT_LOGIN);
  if (lim.bloquejat) return res.status(429).json({ error: `Massa intents fallits. Torna-ho a provar d'aquí a ${lim.falten_min} minuts o fes servir «He oblidat la contrasenya».` });
  const m = await memberByEmail(correu);
  if (!(await checkPassword(password, m?.password_hash))) { await comptaIntent('login', correu, LIMIT_LOGIN); return res.status(401).json({ error: 'Correu o contrasenya incorrectes' }); }
  if (!m.actiu) return res.status(403).json({ error: 'Aquest compte està donat de baixa' });
  if (m.bloquejat) return res.status(403).json({ error: 'L\'accés d\'aquest compte està bloquejat. Parla amb l\'administració de la colla.' });
  await reiniciaLimit('login', correu);
  setSessionCookie(res, signSession(m));
  res.json({ user: await meWithLinks(m) });
}));

authRouter.post('/logout', (req, res) => { clearSessionCookie(res); res.json({ ok: true }); });
/** Tanca la sessió a tots els dispositius (p. ex. si has perdut el mòbil): les sessions anteriors deixen de valer */
authRouter.post('/logout-all', requireAuth, wrap(async (req, res) => {
  await updateMember(req.user.id, { session_ver: (req.user.session_ver || 0) + 1 });
  clearSessionCookie(res);
  res.locals.audit = { accio: 'Ha tancat la sessió a tots els dispositius' };
  res.json({ ok: true });
}));
/** Invalida les sessions obertes d'un membre (canvi de contrasenya…) i, si és qui ho fa, li'n dona una de nova */
async function renovaSessions(m, res = null) {
  const fresh = await updateMember(m.id, { session_ver: (m.session_ver || 0) + 1 });
  if (res) setSessionCookie(res, signSession(fresh));
  return fresh;
}
/** Avís per correu d'un canvi sensible al compte (a l'adreça indicada) */
async function avisaCanviCompte(m, assumpte, cos, a = m.email) {
  if (!isEmail(a)) return;
  const colla = await getSetting('nom_colla');
  const text = `Hola ${m.nom},\n\n${cos}\n\nSi no has estat tu, avisa de seguida l'administració de la colla.`;
  sendMail({ to: a, subject: `[${colla}] ${assumpte}`, text, html: textToHtml(text, { title: assumpte, ...(await mailBranding()) }) }).catch((e) => console.error('[avís compte]', e.message));
}

/** Usuari actual amb els comptes vinculats (pels quals pot respondre) */
export async function meWithLinks(user) {
  const vinculats = (await vinculatsOf(user.id)).map((m) => ({ id: m.id, nom: m.nom, cognoms: m.cognoms, malnom: m.malnom, nom_mostrar: nomMostrar(m), es_canalla: m.es_canalla }));
  const { permisos: _p, ...pub } = publicMember(user);
  const permisos = await permisosDe(user.rol);
  if (user.rol !== 'admin' && !permisos.has('gestionar_membres')) delete pub.observacions; // notes internes de la junta
  return { ...pub, vinculats, permisos: [...permisos], suplantat_per: user.suplantat_per || null };
}
authRouter.get('/me', wrap(async (req, res) => res.json({ user: req.user ? await meWithLinks(req.user) : null })));

/** Tornar a ser l'administració */
authRouter.post('/suplanta/fi', wrap(async (req, res) => {
  if (!req.user?.suplantat_per) return res.status(400).json({ error: 'No estàs veient l\'app com ningú' });
  const admin = await memberById(req.user.suplantat_per.id);
  if (!admin || !admin.actiu) { clearSessionCookie(res); return res.json({ user: null }); }
  setSessionCookie(res, signSession(admin));
  res.json({ user: await meWithLinks(admin) });
}));
/** «Veure com a»: l'administració entra com un altre membre, només en lectura, per fer proves */
authRouter.post('/suplanta/:id', wrap(async (req, res) => {
  if (!req.user) return res.status(401).json({ error: 'Cal iniciar sessió' });
  if (req.user.rol !== 'admin' || req.user.suplantat_per) return res.status(403).json({ error: 'Només l\'administració pot veure l\'app com un altre membre' });
  const target = await memberById(req.params.id);
  if (!target || !target.actiu) return res.status(404).json({ error: 'Membre no trobat' });
  if (target.id === req.user.id) return res.status(400).json({ error: 'Ja ets tu' });
  res.locals.audit = { accio: 'Ha començat a veure l\'app com un altre membre (només lectura)', target_id: target.id };
  setSessionCookie(res, signImpersonation(req.user, target));
  const fake = { ...target, suplantat_per: { id: req.user.id, nom: `${req.user.nom} ${req.user.cognoms || ''}`.trim() } };
  res.json({ user: await meWithLinks(fake) });
}));


/** Entrar amb Google: el client envia l'ID token de Google Identity Services */
authRouter.post('/google', wrap(async (req, res) => {
  if (!config.googleClientId) return res.status(400).json({ error: 'L\'entrada amb Google no està configurada' });
  const credential = String(req.body?.credential || '');
  if (!credential) return res.status(400).json({ error: 'Falta la credencial de Google' });
  const r = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`);
  if (!r.ok) return res.status(401).json({ error: 'La credencial de Google no és vàlida' });
  const info = await r.json();
  if (info.aud !== config.googleClientId || info.email_verified !== 'true') return res.status(401).json({ error: 'La credencial de Google no és vàlida per a aquesta app' });
  // Des de la invitació: l'enllaç demostra que és la persona convidada, encara que el compte de Google tingui un altre correu
  const inviteToken = String(req.body?.invite || '');
  let m;
  if (inviteToken) {
    m = await perInvitacio(inviteToken);
    if (!m) return res.status(404).json({ error: 'Invitació no vàlida o caducada' });
    const altre = (await memberBy('google_sub', info.sub)) || (await memberByEmail(info.email));
    if (altre && altre.id !== m.id) return res.status(400).json({ error: `El compte de Google ${info.email} ja és d'un altre membre de la colla. Tria una contrasenya o fes servir un altre compte de Google.` });
  } else {
    m = (await memberBy('google_sub', info.sub)) || (await memberByEmail(info.email)) || (await memberBy('google_email', String(info.email).toLowerCase()));
  }
  if (!m) return res.status(404).json({ error: `No hi ha cap membre amb el correu ${info.email}. Demana a la junta que t'hi afegeixi amb aquest correu, o entra des de l'enllaç de la invitació.` });
  if (!m.actiu) return res.status(403).json({ error: 'Aquest compte està donat de baixa' });
  if (m.bloquejat) return res.status(403).json({ error: 'L\'accés d\'aquest compte està bloquejat. Parla amb l\'administració de la colla.' });
  // L'entrada amb Google deixa el compte activat sense haver de triar contrasenya, i el vincula al compte de Google
  const patch = { google_sub: info.sub, google_email: String(info.email).toLowerCase(), invite_token: null, invite_hash: null, invite_expires: null };
  if (!m.email) patch.email = String(info.email).toLowerCase();
  const fresh = await updateMember(m.id, patch);
  setSessionCookie(res, signSession(fresh));
  res.json({ user: await meWithLinks(fresh) });
}));

authRouter.post('/change-password', requireAuth, wrap(async (req, res) => {
  const { current, password } = req.body || {};
  if (req.user.password_hash && !(await checkPassword(current, req.user.password_hash))) return res.status(400).json({ error: 'La contrasenya actual no és correcta' });
  const feble = contrasenyaFeble(password); if (feble) return res.status(400).json({ error: feble });
  const tenia = !!req.user.password_hash;
  await updateMember(req.user.id, { password_hash: await hashPassword(password), reset_token: null, reset_hash: null, reset_expires: null });
  // les altres sessions obertes (altres dispositius) es tanquen; aquesta continua
  await renovaSessions(await memberById(req.user.id), res);
  avisaCanviCompte(req.user, tenia ? 'Has canviat la contrasenya' : 'Has posat una contrasenya al teu compte', tenia ? 'S\'ha canviat la contrasenya del teu compte a l\'app de la colla.' : 'S\'ha afegit una contrasenya al teu compte de l\'app de la colla (fins ara entraves amb Google).');
  res.json({ ok: true });
}));

/** Invitació: comprovar token i establir contrasenya */
/**
 * Membre d'una invitació vàlida: el token es desa només com a hash, caduca (7 dies) i no serveix si el compte ja està
 * activat (amb contrasenya o Google). Les invitacions antigues (token en clar, sense caducitat) encara es reconeixen.
 */
async function perInvitacio(t) {
  if (!t) return null;
  const m = (await memberBy('invite_hash', hashToken(t))) || (await memberBy('invite_token', String(t)));
  if (!m || !m.actiu || m.bloquejat || teCompte(m)) return null;
  if (m.invite_expires && m.invite_expires < nowIso()) return null;
  return m;
}
authRouter.get('/invite/:token', wrap(async (req, res) => {
  const m = await perInvitacio(req.params.token);
  if (!m) return res.status(404).json({ error: 'Invitació no vàlida o caducada. Demana a la junta que te n\'enviï una de nova.' });
  res.json({ nom: m.nom, email: m.email, colla: await getSetting('nom_colla') });
}));
authRouter.post('/invite/:token', wrap(async (req, res) => {
  const m = await perInvitacio(req.params.token);
  if (!m) return res.status(404).json({ error: 'Invitació no vàlida o caducada. Demana a la junta que te n\'enviï una de nova.' });
  const { password } = req.body || {};
  const feble = contrasenyaFeble(password); if (feble) return res.status(400).json({ error: feble });
  const fresh = await updateMember(m.id, { password_hash: await hashPassword(password), invite_token: null, invite_hash: null, invite_expires: null });
  setSessionCookie(res, signSession(fresh));
  res.json({ user: await meWithLinks(fresh) });
}));

/** Recuperació de contrasenya */
// Màxim 3 correus de recuperació per compte cada hora (contra inundar la bústia)
const LIMIT_FORGOT = { max: 3, minuts: 60 };
authRouter.post('/forgot', wrap(async (req, res) => {
  const correu = String(req.body?.email || '').trim().toLowerCase();
  const m = await memberByEmail(correu);
  const lim = await estatLimit('forgot', correu, LIMIT_FORGOT);
  if (m && m.actiu && !m.bloquejat && !lim.bloquejat) {
    await comptaIntent('forgot', correu, LIMIT_FORGOT);
    const t = token();
    await updateMember(m.id, { reset_token: null, reset_hash: hashToken(t), reset_expires: new Date(Date.now() + 2 * 3600 * 1000).toISOString() });
    const url = `${config.appUrl}/recupera/${t}`;
    const colla = await getSetting('nom_colla');
    const text = `Hola ${m.nom},\n\nHem rebut una petició per restablir la contrasenya del teu compte a l'aplicació de ${colla}. Fes clic a l'enllaç següent (vàlid durant 2 hores):\n\n${url}\n\nSi no ho has demanat tu, ignora aquest correu.`;
    // sense esperar l'enviament: la resposta tarda el mateix tant si el correu és d'un membre com si no
    mailBranding().then((marca) => sendMail({ to: m.email, subject: `[${colla}] Restablir la contrasenya`, text, html: textToHtml(text, { title: 'Restablir la contrasenya', url, urlLabel: 'Nova contrasenya', ...marca }) }))
      .catch((e) => console.error('[forgot]', e.message));
  }
  res.json({ ok: true, message: 'Si el correu existeix, hi rebràs un enllaç per restablir la contrasenya.' });
}));
async function byResetToken(t) { const m = t ? await memberBy('reset_hash', hashToken(t)) : null; return m && m.actiu && !m.bloquejat && m.reset_expires > nowIso() ? m : null; }
authRouter.get('/reset/:token', wrap(async (req, res) => {
  const m = await byResetToken(req.params.token);
  if (!m) return res.status(404).json({ error: 'Enllaç no vàlid o caducat' });
  res.json({ nom: m.nom });
}));
authRouter.post('/reset/:token', wrap(async (req, res) => {
  const m = await byResetToken(req.params.token);
  if (!m) return res.status(404).json({ error: 'Enllaç no vàlid o caducat' });
  const { password } = req.body || {};
  const feble = contrasenyaFeble(password); if (feble) return res.status(400).json({ error: feble });
  await updateMember(m.id, { password_hash: await hashPassword(password), reset_token: null, reset_hash: null, reset_expires: null });
  // qualsevol sessió oberta abans (p. ex. d'algú que la tenia robada) deixa de valer
  const fresh = await renovaSessions(await memberById(m.id), res);
  await reiniciaLimit('login', m.email);
  res.json({ user: await meWithLinks(fresh) });
}));
