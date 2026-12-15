import { Router } from 'express';
import { config } from '../config.js';
import { getSetting, memberBy, memberByEmail, memberById, createMember, updateMember, countAdmins, vinculatsOf } from '../data.js';
import { nomMostrar } from '../util.js';
import { getRols, permisosDe } from '../permissions.js';
import { hashPassword, checkPassword, signSession, signImpersonation, setSessionCookie, clearSessionCookie, publicMember, requireAuth } from '../auth.js';
import { token, isEmail, nowIso } from '../util.js';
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
  res.json({ needsSetup: (await countAdmins()) === 0, colla: await getSetting('nom_colla'), color: await getSetting('color_primari'), colors_tipus: await getSetting('colors_tipus'), temporada: await getSetting('temporada_actual'), channels: channelStatus(), vapidPublicKey: config.vapid.publicKey, googleClientId: config.googleClientId, links: await enllacos(), rols: await getRols() });
}));

/** Primer administrador (només si no n'hi ha cap) */
authRouter.post('/setup', wrap(async (req, res) => {
  if ((await countAdmins()) > 0) return res.status(400).json({ error: 'L\'aplicació ja està configurada' });
  const { nom, cognoms = '', email, password } = req.body || {};
  if (!nom || !isEmail(email) || !password || password.length < 8) return res.status(400).json({ error: 'Nom, correu vàlid i contrasenya de mínim 8 caràcters' });
  const existing = await memberByEmail(email);
  const m = existing
    ? await updateMember(existing.id, { rol: 'admin', password_hash: hashPassword(password), actiu: 1 })
    : await createMember({ nom, cognoms, email: email.toLowerCase(), password_hash: hashPassword(password), rol: 'admin', cal_token: token(), data_alta: nowIso().slice(0, 10) });
  setSessionCookie(res, signSession(m));
  res.json({ user: await meWithLinks(m) });
}));

authRouter.post('/login', wrap(async (req, res) => {
  const { email, password } = req.body || {};
  const m = await memberByEmail(email);
  if (!m || !checkPassword(String(password || ''), m.password_hash)) return res.status(401).json({ error: 'Correu o contrasenya incorrectes' });
  if (!m.actiu) return res.status(403).json({ error: 'Aquest compte està donat de baixa' });
  if (m.bloquejat) return res.status(403).json({ error: 'L\'accés d\'aquest compte està bloquejat. Parla amb l\'administració de la colla.' });
  setSessionCookie(res, signSession(m));
  res.json({ user: await meWithLinks(m), token: signSession(m) });
}));

authRouter.post('/logout', (req, res) => { clearSessionCookie(res); res.json({ ok: true }); });

/** Usuari actual amb els comptes vinculats (pels quals pot respondre) */
export async function meWithLinks(user) {
  const vinculats = (await vinculatsOf(user.id)).map((m) => ({ id: m.id, nom: m.nom, cognoms: m.cognoms, malnom: m.malnom, nom_mostrar: nomMostrar(m), es_canalla: m.es_canalla }));
  const { permisos: _p, ...pub } = publicMember(user);
  return { ...pub, vinculats, permisos: [...(await permisosDe(user.rol))], suplantat_per: user.suplantat_per || null };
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
    m = await memberBy('invite_token', inviteToken);
    if (!m || !m.actiu) return res.status(404).json({ error: 'Invitació no vàlida o caducada' });
    const altre = (await memberBy('google_sub', info.sub)) || (await memberByEmail(info.email));
    if (altre && altre.id !== m.id) return res.status(400).json({ error: `El compte de Google ${info.email} ja és d'un altre membre de la colla. Tria una contrasenya o fes servir un altre compte de Google.` });
  } else {
    m = (await memberBy('google_sub', info.sub)) || (await memberByEmail(info.email)) || (await memberBy('google_email', String(info.email).toLowerCase()));
  }
  if (!m) return res.status(404).json({ error: `No hi ha cap membre amb el correu ${info.email}. Demana a la junta que t'hi afegeixi amb aquest correu, o entra des de l'enllaç de la invitació.` });
  if (!m.actiu) return res.status(403).json({ error: 'Aquest compte està donat de baixa' });
  if (m.bloquejat) return res.status(403).json({ error: 'L\'accés d\'aquest compte està bloquejat. Parla amb l\'administració de la colla.' });
  // L'entrada amb Google deixa el compte activat sense haver de triar contrasenya, i el vincula al compte de Google
  const patch = { google_sub: info.sub, google_email: String(info.email).toLowerCase(), invite_token: null };
  if (!m.email) patch.email = String(info.email).toLowerCase();
  const fresh = await updateMember(m.id, patch);
  res.locals.audit = { accio: inviteToken ? 'Ha activat el compte amb Google des de la invitació' : 'Ha entrat amb Google' };
  setSessionCookie(res, signSession(fresh));
  res.json({ user: await meWithLinks(fresh) });
}));

authRouter.post('/change-password', requireAuth, wrap(async (req, res) => {
  const { current, password } = req.body || {};
  if (req.user.password_hash && !checkPassword(String(current || ''), req.user.password_hash)) return res.status(400).json({ error: 'La contrasenya actual no és correcta' });
  if (!password || password.length < 8) return res.status(400).json({ error: 'La contrasenya ha de tenir mínim 8 caràcters' });
  await updateMember(req.user.id, { password_hash: hashPassword(password) });
  res.json({ ok: true });
}));

/** Invitació: comprovar token i establir contrasenya */
authRouter.get('/invite/:token', wrap(async (req, res) => {
  const m = await memberBy('invite_token', req.params.token);
  if (!m || !m.actiu) return res.status(404).json({ error: 'Invitació no vàlida o caducada' });
  res.json({ nom: m.nom, email: m.email, colla: await getSetting('nom_colla') });
}));
authRouter.post('/invite/:token', wrap(async (req, res) => {
  const m = await memberBy('invite_token', req.params.token);
  if (!m || !m.actiu) return res.status(404).json({ error: 'Invitació no vàlida o caducada' });
  const { password } = req.body || {};
  if (!password || password.length < 8) return res.status(400).json({ error: 'La contrasenya ha de tenir mínim 8 caràcters' });
  const fresh = await updateMember(m.id, { password_hash: hashPassword(password), invite_token: null });
  setSessionCookie(res, signSession(fresh));
  res.json({ user: await meWithLinks(fresh) });
}));

/** Recuperació de contrasenya */
authRouter.post('/forgot', wrap(async (req, res) => {
  const m = await memberByEmail(req.body?.email);
  if (m && m.actiu) {
    const t = token();
    await updateMember(m.id, { reset_token: t, reset_expires: new Date(Date.now() + 2 * 3600 * 1000).toISOString() });
    const url = `${config.appUrl}/recupera/${t}`;
    const colla = await getSetting('nom_colla');
    const text = `Hola ${m.nom},\n\nHem rebut una petició per restablir la contrasenya del teu compte a l'aplicació de ${colla}. Fes clic a l'enllaç següent (vàlid durant 2 hores):\n\n${url}\n\nSi no ho has demanat tu, ignora aquest correu.`;
    try {
      await sendMail({ to: m.email, subject: `[${colla}] Restablir la contrasenya`, text, html: textToHtml(text, { title: 'Restablir la contrasenya', url, urlLabel: 'Nova contrasenya', ...(await mailBranding()) }) });
    } catch (e) { console.error('[forgot]', e.message); }
  }
  res.json({ ok: true, message: 'Si el correu existeix, hi rebràs un enllaç per restablir la contrasenya.' });
}));
async function byResetToken(t) { const m = await memberBy('reset_token', t); return m && m.reset_expires > nowIso() ? m : null; }
authRouter.get('/reset/:token', wrap(async (req, res) => {
  const m = await byResetToken(req.params.token);
  if (!m) return res.status(404).json({ error: 'Enllaç no vàlid o caducat' });
  res.json({ nom: m.nom });
}));
authRouter.post('/reset/:token', wrap(async (req, res) => {
  const m = await byResetToken(req.params.token);
  if (!m) return res.status(404).json({ error: 'Enllaç no vàlid o caducat' });
  const { password } = req.body || {};
  if (!password || password.length < 8) return res.status(400).json({ error: 'La contrasenya ha de tenir mínim 8 caràcters' });
  const fresh = await updateMember(m.id, { password_hash: hashPassword(password), reset_token: null, reset_expires: null });
  setSessionCookie(res, signSession(fresh));
  res.json({ user: await meWithLinks(fresh) });
}));
