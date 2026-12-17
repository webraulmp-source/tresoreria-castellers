import { Router } from 'express';
import { config } from '../config.js';
import { getSetting, memberById, memberByEmail, listMembers, createMember, updateMember, deleteMember, countAdmins, listEvents, attendanceByMember, pushSubsOf, vinculatsOf, canActFor, teCompte, lesioActiva } from '../data.js';
import { requireAuth, requirePerm, requireAdmin, canManageMembers, canSeeMembers, canSeeTronc, can, publicMember, hashPassword, contrasenyaFeble, checkPassword } from '../auth.js';
import { getRols } from '../permissions.js';
import { token, str, bool, intOrNull, isEmail, normPhone, nomMostrar, todayStr, addDays, hashToken, nowIso } from '../util.js';
import { sendMail, textToHtml, mailBranding } from '../services/mail.js';
import { prefsOf, NOTIF_TYPES, channelStatus } from '../services/notify.js';
import { ambMesura, historialMembre, canallaPerMesurar } from '../services/tecnica.js';

export const membersRouter = Router();
membersRouter.use(requireAuth);
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);

/** Camps que un membre pot editar del seu propi perfil (les seves dades) */
const SELF_FIELDS = ['nom', 'cognoms', 'malnom', 'email', 'telefon', 'data_naixement', 'dni', 'adreca', 'poblacio', 'codi_postal',
  'talla_camisa', 'contacte_emergencia_nom', 'contacte_emergencia_tel', 'observacions_mediques', 'amaga_aniversari'];
/** Camps addicionals que pot editar qui gestiona membres */
const STAFF_FIELDS = [...SELF_FIELDS, 'rol', 'actiu', 'es_canalla', 'tutor_id', 'tutors', 'observacions', 'data_alta', 'data_baixa'];
/** Només l'administració: bloquejar l'accés a l'app sense donar de baixa */
const ADMIN_FIELDS = ['bloquejat'];
/** Dades de la tècnica: posició habitual, mides i instruments. Només qui té el permís «assignar_posicions», mai el mateix membre */
const POSICIONS_FIELDS = ['posicio_tronc', 'posicions_pinya', 'alcada_cm', 'pes_kg', 'alcada_espatlla_cm', 'alcada_mans_cm', 'instruments'];
const INT_FIELDS = new Set(['alcada_cm', 'pes_kg', 'alcada_espatlla_cm', 'alcada_mans_cm']);
const BOOL_FIELDS = new Set(['actiu', 'es_canalla', 'bloquejat', 'amaga_aniversari']);

async function sanitize(body, allowed, isAdmin) {
  const rolsValids = (await getRols()).map((r) => r.id);
  const out = {};
  for (const k of allowed) {
    if (!(k in body)) continue;
    let v = body[k];
    if (k === 'posicions_pinya') v = JSON.stringify(Array.isArray(v) ? v.map(String) : []);
    else if (k === 'instruments') v = (Array.isArray(v) ? v : []).map(String).filter((i) => ['gralla', 'tabal'].includes(i));
    else if (INT_FIELDS.has(k)) v = intOrNull(v);
    else if (k === 'tutor_id') v = str(v) || null;
    else if (k === 'tutors') v = (Array.isArray(v) ? v : []).map(String).filter(Boolean).slice(0, 3);
    else if (BOOL_FIELDS.has(k)) v = bool(v);
    else if (k === 'email') { v = str(v).toLowerCase(); if (v && !isEmail(v)) throw new Error('Correu electrònic no vàlid'); if (!v) v = null; }
    else if (k === 'telefon' || k === 'contacte_emergencia_tel') v = normPhone(v);
    else if (k === 'rol') { if (!rolsValids.includes(v)) throw new Error('Rol no vàlid'); if (v === 'admin' && !isAdmin) throw new Error('Només un administrador pot nomenar administradors'); }
    else if (k === 'data_naixement' || k === 'data_alta' || k === 'data_baixa') v = str(v) || null;
    else v = str(v);
    out[k] = v;
  }
  return out;
}

/** Vista reduïda per a la resta de membres (sense dades sensibles). La posició al tronc i les mides només per a qui pot veure el tronc. */
function compactMember(m, user) {
  const tecnica = canSeeTronc(user);
  return {
    id: m.id, nom: m.nom, cognoms: m.cognoms, malnom: m.malnom, nom_mostrar: nomMostrar(m), rol: m.rol, actiu: m.actiu,
    posicio_tronc: tecnica ? m.posicio_tronc || '' : '', posicions_pinya: tecnica ? JSON.parse(m.posicions_pinya || '[]') : [], instruments: m.instruments || [], es_canalla: m.es_canalla,
    // el contacte de la canalla (menors) només el veu qui pot veure dades personals
    telefon: m.es_canalla ? '' : m.telefon, email: m.es_canalla ? '' : m.email, te_compte: teCompte(m),
    alcada_cm: tecnica ? m.alcada_cm ?? null : null, alcada_espatlla_cm: tecnica ? m.alcada_espatlla_cm ?? null : null, alcada_mans_cm: tecnica ? m.alcada_mans_cm ?? null : null,
    // lesió o baixa temporal: només la vigent, i només per a qui veu el tronc
    ...(tecnica && lesioActiva(m) ? { lesio_fins: m.lesio_fins, lesio_motiu: m.lesio_motiu || '' } : {}),
  };
}
/**
 * Fitxa completa (un mateix, o qui pot veure dades personals). Les dades del compte d'un altre (Google, preferències)
 * no surten, i les observacions internes només les veu qui gestiona membres.
 */
const fullMember = (m, user) => {
  const out = fitxa(m);
  if (user?.id !== m.id) { delete out.google_email; delete out.notif_prefs; }
  if (!can(user, 'gestionar_membres')) delete out.observacions;
  // l'historial de mides només surt a la fitxa (GET /:id) per a la tècnica; la lesió, a la tècnica i al mateix membre i només si és vigent
  delete out.mesures;
  if (!lesioActiva(m) || (user?.id !== m.id && !canSeeTronc(user))) { delete out.lesio_fins; delete out.lesio_motiu; }
  return out;
};
const fitxa = (m) => ({ ...publicMember(m), instruments: m.instruments || [], nom_mostrar: nomMostrar(m), te_compte: teCompte(m), tutors: m.tutors || (m.tutor_id ? [m.tutor_id] : []) });

membersRouter.get('/', wrap(async (req, res) => {
  let rows = await listMembers({ inactius: req.query.inactius === '1' && canManageMembers(req.user) });
  // sense permís de veure els membres: només un mateix i els comptes vinculats (per poder respondre per ells)
  if (!canSeeMembers(req.user)) { const meus = new Set([req.user.id, ...(await vinculatsOf(req.user.id)).map((v) => v.id)]); rows = rows.filter((m) => meus.has(m.id)); }
  res.json(rows.map((m) => (can(req.user, 'veure_dades_personals') ? fullMember(m, req.user) : compactMember(m, req.user))));
}));

/**
 * Qui fa anys aquesta setmana (avui i els 6 dies següents), per a l'inici. Només el nom i el dia:
 * mai la data de naixement, l'any ni l'edat. Cal poder veure el directori de membres; qui ho ha demanat no hi surt.
 */
membersRouter.get('/aniversaris', wrap(async (req, res) => {
  if (!canSeeMembers(req.user)) return res.status(403).json({ error: 'No tens permís per veure els altres membres' });
  const avui = todayStr();
  const dies = new Map(Array.from({ length: 7 }, (_, i) => [addDays(avui, i).slice(5), i])); // 'MM-DD' → dies que falten
  const out = [];
  for (const m of await listMembers()) {
    const d = /^\d{4}-(\d{2})-(\d{2})$/.exec(m.data_naixement || '');
    if (!d || m.amaga_aniversari) continue;
    let md = `${d[1]}-${d[2]}`;
    // els del 29 de febrer, els anys que no és de traspàs ho celebren el 28
    if (md === '02-29' && !dies.has(md)) md = '02-28';
    if (!dies.has(md)) continue;
    out.push({ id: m.id, nom_mostrar: nomMostrar(m), dia: Number(md.slice(3)), mes: Number(md.slice(0, 2)), avui: dies.get(md) === 0, falten: dies.get(md) });
  }
  res.json(out.sort((a, b) => a.falten - b.falten || a.nom_mostrar.localeCompare(b.nom_mostrar, 'ca')));
}));

/** Amagar o mostrar el propi aniversari (o el d'un vinculat, p. ex. la canalla) a l'inici: { amaga } */
membersRouter.put('/:id/aniversari', wrap(async (req, res) => {
  const m = await memberById(req.params.id);
  if (!m) return res.status(404).json({ error: 'Membre no trobat' });
  if (!canManageMembers(req.user) && !(await canActFor(req.user.id, m.id))) return res.status(403).json({ error: 'No pots canviar això d\'aquest membre' });
  const amaga = bool(req.body?.amaga);
  await updateMember(m.id, { amaga_aniversari: amaga });
  res.locals.audit = { accio: amaga ? 'Ha amagat l\'aniversari a l\'inici' : 'Ha tornat a mostrar l\'aniversari a l\'inici', target_id: m.id === req.user.id ? '' : m.id };
  res.json({ amaga_aniversari: amaga });
}));

/** Canalla que fa més de 3 mesos que no es mesura (avís a l'inici per a la tècnica) */
membersRouter.get('/canalla/mesures', wrap(async (req, res) => {
  if (!canSeeTronc(req.user)) return res.status(403).json({ error: 'No tens permisos per fer això' });
  res.json(await canallaPerMesurar());
}));

/** Exportació CSV (junta/admin) */
membersRouter.get('/export/csv', requirePerm('gestionar_membres'), wrap(async (req, res) => {
  const rows = (await listMembers({ inactius: true })).sort((a, b) => `${a.cognoms} ${a.nom}`.localeCompare(`${b.cognoms} ${b.nom}`, 'ca'));
  const cols = ['id', 'nom', 'cognoms', 'malnom', 'email', 'telefon', 'rol', 'actiu', 'data_naixement', 'dni', 'adreca', 'poblacio', 'codi_postal', 'talla_camisa', 'alcada_cm', 'alcada_espatlla_cm', 'alcada_mans_cm', 'posicio_tronc', 'posicions_pinya', 'instruments', 'es_canalla', 'contacte_emergencia_nom', 'contacte_emergencia_tel', 'data_alta', 'data_baixa'];
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = [cols.join(';'), ...rows.map((r) => cols.map((c) => esc(r[c])).join(';'))].join('\r\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="membres.csv"');
  res.send('﻿' + csv);
}));

membersRouter.get('/:id', wrap(async (req, res) => {
  const m = await memberById(req.params.id);
  if (!m) return res.status(404).json({ error: 'Membre no trobat' });
  const self = m.id === req.user.id;
  if (!self && !canSeeMembers(req.user) && !(await canActFor(req.user.id, m.id))) return res.status(403).json({ error: 'No tens permís per veure els altres membres' });
  if (!self && !can(req.user, 'veure_dades_personals')) return res.json(compactMember(m, req.user));
  const out = { ...fullMember(m, req.user), pending_invite: !teCompte(m) && !!(m.invite_hash || m.invite_token) };
  const tutorIds = [...new Set([...(m.tutors || []), ...(m.tutor_id ? [m.tutor_id] : [])])];
  out.tutors_info = (await Promise.all(tutorIds.map(memberById))).filter(Boolean).map((t) => ({ id: t.id, nom_mostrar: nomMostrar(t) }));
  out.tutor = out.tutors_info[0] || null;
  out.vinculats = (await vinculatsOf(m.id)).map((v) => ({ id: v.id, nom_mostrar: nomMostrar(v), es_canalla: v.es_canalla ? 1 : 0, amaga_aniversari: v.amaga_aniversari ? 1 : 0 }));
  // Estadístiques d'assistència de la temporada (activitats ja fetes)
  const temporada = await getSetting('temporada_actual');
  const events = (await listEvents({ temporada, to: todayStr(), visibleOnly: true })).filter((e) => !e.cancelat);
  const att = new Map((await attendanceByMember(m.id)).map((a) => [a.event_id, a]));
  const stats = {};
  for (const e of events) {
    const s = (stats[e.tipus] ||= { tipus: e.tipus, total: 0, confirmats: 0, assistits: 0, amb_llista: 0 });
    const a = att.get(e.id);
    s.total++;
    if (a?.resposta === 'si') s.confirmats++;
    if (a?.assistencia_real === 1) s.assistits++;
    if (a && a.assistencia_real !== null && a.assistencia_real !== undefined) s.amb_llista++;
  }
  out.estadistiques = Object.values(stats);
  if (canSeeTronc(req.user)) out.mesures = Array.isArray(m.mesures) ? m.mesures : [];
  res.json(out);
}));

membersRouter.post('/', requirePerm('gestionar_membres'), wrap(async (req, res) => {
  let data;
  try { data = await sanitize(req.body || {}, can(req.user, 'assignar_posicions') ? [...STAFF_FIELDS, ...POSICIONS_FIELDS] : STAFF_FIELDS, req.user.rol === 'admin'); } catch (e) { return res.status(400).json({ error: e.message }); }
  if (!data.nom) return res.status(400).json({ error: 'El nom és obligatori' });
  if (data.email && await memberByEmail(data.email)) return res.status(400).json({ error: 'Ja hi ha un membre amb aquest correu' });
  const mesures = ambMesura(null, data);
  const m = await createMember({ ...data, ...(mesures ? { mesures } : {}), cal_token: token(), data_alta: data.data_alta || todayStr() });
  res.status(201).json(fullMember(m, req.user));
}));

membersRouter.put('/:id', wrap(async (req, res) => {
  const m = await memberById(req.params.id);
  if (!m) return res.status(404).json({ error: 'Membre no trobat' });
  const self = m.id === req.user.id;
  const staff = canManageMembers(req.user);
  const assigna = can(req.user, 'assignar_posicions');
  if (!self && !staff && !assigna) return res.status(403).json({ error: 'No pots editar aquest membre' });
  // qui només assigna posicions pot tocar això d'altres membres; qui gestiona membres, la resta; un mateix, les seves dades
  const allowed = [...(self ? SELF_FIELDS : staff ? STAFF_FIELDS : []), ...(assigna ? POSICIONS_FIELDS : []), ...(req.user.rol === 'admin' && !self ? ADMIN_FIELDS : [])];
  let data;
  try { data = await sanitize(req.body || {}, allowed, req.user.rol === 'admin'); } catch (e) { return res.status(400).json({ error: e.message }); }
  const admin = req.user.rol === 'admin';
  // Les dades d'un administrador només les canvia l'administració (la resta, com a molt, les de tècnica)
  if (m.rol === 'admin' && !self && !admin) for (const k of Object.keys(data)) if (!POSICIONS_FIELDS.includes(k)) return res.status(403).json({ error: 'Les dades d\'un administrador només les pot canviar l\'administració' });
  // Sense cap administrador actiu ningú podria gestionar l'app
  const deixaAdmin = (data.rol && data.rol !== 'admin') || data.actiu === 0;
  if (m.rol === 'admin' && deixaAdmin && (await countAdmins()) <= 1) return res.status(400).json({ error: 'Hi ha d\'haver almenys un administrador actiu' });
  const canviCorreu = data.email !== undefined && (data.email || null) !== (m.email || null);
  if (canviCorreu) {
    // El correu serveix per entrar i recuperar la contrasenya: el d'un compte actiu només el canvia el mateix membre
    // (amb la seva contrasenya) o l'administració; així ningú es pot quedar el compte d'un altre
    if (!self && !admin && teCompte(m)) return res.status(403).json({ error: 'Aquest membre ja té compte: el correu només el pot canviar ell mateix o l\'administració' });
    if (self && m.password_hash && !(await checkPassword(req.body?.contrasenya_actual, m.password_hash))) return res.status(400).json({ error: 'Per canviar el correu, escriu la teva contrasenya actual', cal_contrasenya: true });
    if (data.email) { const o = await memberByEmail(data.email); if (o && o.id !== m.id) return res.status(400).json({ error: 'Ja hi ha un membre amb aquest correu' }); }
  }
  const canviats = Object.keys(data).filter((k) => JSON.stringify(data[k]) !== JSON.stringify(m[k]));
  // Seguiment de les alçades: cada canvi queda a l'historial de mides (una mesura per dia)
  const mesures = ambMesura(m, data); if (mesures) data.mesures = mesures;
  const fresh = Object.keys(data).length ? await updateMember(m.id, data) : m;
  res.locals.audit = { accio: self ? 'Ha editat el seu perfil' : 'Ha editat un membre', detall: canviats.join(', '), target_id: self ? '' : m.id };
  if (canviCorreu && isEmail(m.email) && teCompte(m)) avisaCorreuCanviat(m, fresh.email);
  res.json(self || can(req.user, 'veure_dades_personals') ? fullMember(fresh, req.user) : compactMember(fresh, req.user));
}));

membersRouter.delete('/:id', requireAdmin, wrap(async (req, res) => {
  if (req.params.id === req.user.id) return res.status(400).json({ error: 'No et pots eliminar a tu mateix' });
  await deleteMember(req.params.id);
  res.json({ ok: true });
}));

/** Envia (o reenvia) la invitació per crear el compte */
membersRouter.post('/:id/invite', requirePerm('gestionar_membres'), wrap(async (req, res) => {
  const m = await memberById(req.params.id);
  if (!m) return res.status(404).json({ error: 'Membre no trobat' });
  if (!isEmail(m.email)) return res.status(400).json({ error: 'Aquest membre no té un correu electrònic vàlid' });
  // Només per activar un compte nou: qui ja en té entra amb la seva contrasenya, amb Google o amb «He oblidat la contrasenya»
  if (teCompte(m)) return res.status(400).json({ error: 'Aquest membre ja té compte. Si no pot entrar, que faci servir «He oblidat la contrasenya».' });
  if (m.rol === 'admin' && req.user.rol !== 'admin') return res.status(403).json({ error: 'Només l\'administració pot convidar un administrador' });
  // Token nou a cada enviament (les invitacions anteriors deixen de valer), desat només com a hash i vàlid 7 dies
  const t = token();
  await updateMember(m.id, { invite_token: null, invite_hash: hashToken(t), invite_expires: new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString() });
  const url = `${config.appUrl}/invitacio/${t}`;
  const colla = await getSetting('nom_colla');
  const text = `Hola ${m.nom},\n\n${req.user.nom} t'ha convidat a l'aplicació de ${colla}. Amb ella podràs veure el calendari d'assaigs i actuacions, confirmar si vens, consultar la teva posició a la pinya i mantenir les teves dades de contacte al dia.\n\nPer crear el teu compte, obre aquest enllaç i tria una contrasenya:\n\n${url}`;
  let simulated = false;
  try {
    const r = await sendMail({ to: m.email, subject: `[${colla}] Invitació a l'aplicació de la colla`, text, html: textToHtml(text, { title: 'Benvingut/da a l\'app de la colla', url, urlLabel: 'Crea el meu compte', ...(await mailBranding()) }) });
    simulated = !!r?.simulated;
  } catch (e) { return res.status(500).json({ error: `No s'ha pogut enviar el correu: ${e.message}`, url }); }
  // l'enllaç només es mostra quan no s'ha pogut enviar per correu (per passar-l'hi per un altre canal)
  res.json({ ok: true, simulated, ...(simulated ? { url } : {}) });
}));

/** Un administrador pot fixar una contrasenya temporal */
membersRouter.post('/:id/set-password', requireAdmin, wrap(async (req, res) => {
  const { password } = req.body || {};
  const feble = contrasenyaFeble(password); if (feble) return res.status(400).json({ error: feble });
  const m = await memberById(req.params.id);
  if (!m) return res.status(404).json({ error: 'Membre no trobat' });
  // contrasenya temporal: les sessions que tingués obertes es tanquen
  await updateMember(m.id, { password_hash: await hashPassword(password), invite_token: null, invite_hash: null, invite_expires: null, reset_hash: null, reset_expires: null, session_ver: (m.session_ver || 0) + 1 });
  res.json({ ok: true });
}));

/** Preferències de notificació (pròpies) */
membersRouter.get('/:id/notificacions', wrap(async (req, res) => {
  if (req.params.id !== req.user.id && !canManageMembers(req.user)) return res.status(403).json({ error: 'No permès' });
  const m = await memberById(req.params.id);
  if (!m) return res.status(404).json({ error: 'Membre no trobat' });
  const subs = (await pushSubsOf(m.id)).map((s) => ({ id: s.id, user_agent: s.user_agent, created_at: s.created_at }));
  res.json({ prefs: prefsOf(m), tipus: NOTIF_TYPES, channels: channelStatus(), pushSubscriptions: subs, telefon: m.telefon, email: m.email });
}));
membersRouter.put('/:id/notificacions', wrap(async (req, res) => {
  if (req.params.id !== req.user.id && !canManageMembers(req.user)) return res.status(403).json({ error: 'No permès' });
  const m = await memberById(req.params.id);
  if (!m) return res.status(404).json({ error: 'Membre no trobat' });
  const cur = prefsOf(m);
  const body = req.body || {};
  const prefs = {
    canals: { ...cur.canals, ...Object.fromEntries(Object.entries(body.canals || {}).filter(([k]) => k in cur.canals).map(([k, v]) => [k, !!v])) },
    tipus: { ...cur.tipus, ...Object.fromEntries(Object.entries(body.tipus || {}).filter(([k]) => k in NOTIF_TYPES).map(([k, v]) => [k, !!v])) },
  };
  await updateMember(m.id, { notif_prefs: JSON.stringify(prefs) });
  res.json({ prefs });
}));

/**
 * Lesió o baixa temporal (tècnica): { fins: 'YYYY-MM-DD' | '', motiu }. Mentre és vigent, la persona no surt als
 * suggeriments de les pinyes i es marca allà on és col·locada. Sense data, es treu. El motiu només el veu la tècnica i el membre.
 */
membersRouter.put('/:id/lesio', requirePerm('assignar_posicions'), wrap(async (req, res) => {
  const m = await memberById(req.params.id);
  if (!m) return res.status(404).json({ error: 'Membre no trobat' });
  const fins = str(req.body?.fins);
  if (fins && (!/^\d{4}-\d{2}-\d{2}$/.test(fins) || Number.isNaN(Date.parse(`${fins}T12:00:00Z`)))) return res.status(400).json({ error: 'Data no vàlida' });
  const patch = { lesio_fins: fins || null, lesio_motiu: fins ? str(req.body?.motiu).slice(0, 120) : '' };
  await updateMember(m.id, patch);
  // el motiu pot ser una dada de salut: al registre de canvis només hi consta la data
  res.locals.audit = { accio: fins ? 'Ha marcat una lesió o baixa temporal' : 'Ha tret la lesió o baixa temporal', detall: fins ? `fins al ${fins.split('-').reverse().join('/')}` : '', target_id: m.id };
  res.json(patch);
}));

/**
 * Historial de castells d'un membre en una temporada (?temporada=2026): la tècnica (qui veu el tronc) el veu de
 * tothom, amb les pinyes en esborrany; cadascú (o qui respon per ell) només el seu i només les pinyes publicades.
 */
membersRouter.get('/:id/historial', wrap(async (req, res) => {
  const m = await memberById(req.params.id);
  if (!m) return res.status(404).json({ error: 'Membre no trobat' });
  const tecnica = canSeeTronc(req.user);
  if (!tecnica && !(await canActFor(req.user.id, m.id))) return res.status(403).json({ error: 'No tens permís per veure l\'historial d\'aquest membre' });
  const temporada = str(req.query.temporada) || String(await getSetting('temporada_actual'));
  if (!/^[\w .-]{1,30}$/.test(temporada)) return res.status(400).json({ error: 'Temporada no vàlida' });
  res.json(await historialMembre(m.id, { temporada, nomesPublicats: !tecnica, ocults: tecnica }));
}));

/** Avisa l'adreça antiga quan canvia el correu d'un compte (per si no ho ha fet la persona) */
async function avisaCorreuCanviat(m, nou) {
  const colla = await getSetting('nom_colla');
  const text = `Hola ${m.nom},\n\nEl correu del teu compte a l'app de ${colla} s'ha canviat a ${nou || '(cap)'}.\n\nSi no has estat tu, avisa de seguida l'administració de la colla.`;
  sendMail({ to: m.email, subject: `[${colla}] Ha canviat el correu del teu compte`, text, html: textToHtml(text, { title: 'Ha canviat el correu del teu compte', ...(await mailBranding()) }) }).catch((e) => console.error('[avís correu]', e.message));
}
