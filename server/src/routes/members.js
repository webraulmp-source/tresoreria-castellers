import { Router } from 'express';
import { config } from '../config.js';
import { getSetting, memberById, memberByEmail, listMembers, createMember, updateMember, deleteMember, countAdmins, listEvents, attendanceByMember, pushSubsOf, vinculatsOf, canActFor, teCompte } from '../data.js';
import { requireAuth, requirePerm, requireAdmin, canManageMembers, canSeeMembers, canSeeTronc, can, publicMember, hashPassword } from '../auth.js';
import { getRols } from '../permissions.js';
import { token, str, bool, intOrNull, isEmail, normPhone, nomMostrar, todayStr } from '../util.js';
import { sendMail, textToHtml, mailBranding } from '../services/mail.js';
import { prefsOf, NOTIF_TYPES, channelStatus } from '../services/notify.js';

export const membersRouter = Router();
membersRouter.use(requireAuth);
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);

/** Camps que un membre pot editar del seu propi perfil (les seves dades) */
const SELF_FIELDS = ['nom', 'cognoms', 'malnom', 'email', 'telefon', 'data_naixement', 'dni', 'adreca', 'poblacio', 'codi_postal',
  'talla_camisa', 'contacte_emergencia_nom', 'contacte_emergencia_tel', 'observacions_mediques'];
/** Camps addicionals que pot editar qui gestiona membres */
const STAFF_FIELDS = [...SELF_FIELDS, 'rol', 'actiu', 'es_canalla', 'tutor_id', 'tutors', 'observacions', 'data_alta', 'data_baixa'];
/** Només l'administració: bloquejar l'accés a l'app sense donar de baixa */
const ADMIN_FIELDS = ['bloquejat'];
/** Dades de la tècnica: posició habitual, mides i instruments. Només qui té el permís «assignar_posicions», mai el mateix membre */
const POSICIONS_FIELDS = ['posicio_tronc', 'posicions_pinya', 'alcada_cm', 'pes_kg', 'alcada_espatlla_cm', 'alcada_mans_cm', 'instruments'];
const INT_FIELDS = new Set(['alcada_cm', 'pes_kg', 'alcada_espatlla_cm', 'alcada_mans_cm']);
const BOOL_FIELDS = new Set(['actiu', 'es_canalla', 'bloquejat']);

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
    telefon: m.telefon, email: m.email, te_compte: teCompte(m),
    alcada_cm: tecnica ? m.alcada_cm ?? null : null, alcada_espatlla_cm: tecnica ? m.alcada_espatlla_cm ?? null : null, alcada_mans_cm: tecnica ? m.alcada_mans_cm ?? null : null,
  };
}
const fullMember = (m) => ({ ...publicMember(m), instruments: m.instruments || [], nom_mostrar: nomMostrar(m), te_compte: teCompte(m), tutors: m.tutors || (m.tutor_id ? [m.tutor_id] : []) });

membersRouter.get('/', wrap(async (req, res) => {
  let rows = await listMembers({ inactius: req.query.inactius === '1' && canManageMembers(req.user) });
  // sense permís de veure els membres: només un mateix i els comptes vinculats (per poder respondre per ells)
  if (!canSeeMembers(req.user)) { const meus = new Set([req.user.id, ...(await vinculatsOf(req.user.id)).map((v) => v.id)]); rows = rows.filter((m) => meus.has(m.id)); }
  res.json(rows.map((m) => (can(req.user, 'veure_dades_personals') ? fullMember(m) : compactMember(m, req.user))));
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
  const out = { ...fullMember(m), pending_invite: !!m.invite_token };
  const tutorIds = [...new Set([...(m.tutors || []), ...(m.tutor_id ? [m.tutor_id] : [])])];
  out.tutors_info = (await Promise.all(tutorIds.map(memberById))).filter(Boolean).map((t) => ({ id: t.id, nom_mostrar: nomMostrar(t) }));
  out.tutor = out.tutors_info[0] || null;
  out.vinculats = (await vinculatsOf(m.id)).map((v) => ({ id: v.id, nom_mostrar: nomMostrar(v) }));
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
  res.json(out);
}));

membersRouter.post('/', requirePerm('gestionar_membres'), wrap(async (req, res) => {
  let data;
  try { data = await sanitize(req.body || {}, can(req.user, 'assignar_posicions') ? [...STAFF_FIELDS, ...POSICIONS_FIELDS] : STAFF_FIELDS, req.user.rol === 'admin'); } catch (e) { return res.status(400).json({ error: e.message }); }
  if (!data.nom) return res.status(400).json({ error: 'El nom és obligatori' });
  if (data.email && await memberByEmail(data.email)) return res.status(400).json({ error: 'Ja hi ha un membre amb aquest correu' });
  const m = await createMember({ ...data, cal_token: token(), data_alta: data.data_alta || todayStr() });
  res.status(201).json(fullMember(m));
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
  if (m.rol === 'admin' && data.rol && data.rol !== 'admin' && req.user.rol !== 'admin') return res.status(403).json({ error: 'No pots canviar el rol d\'un administrador' });
  if (self && data.rol && data.rol !== m.rol && req.user.rol === 'admin' && (await countAdmins()) <= 1) return res.status(400).json({ error: 'Hi ha d\'haver almenys un administrador' });
  if (data.email && data.email !== m.email) { const o = await memberByEmail(data.email); if (o && o.id !== m.id) return res.status(400).json({ error: 'Ja hi ha un membre amb aquest correu' }); }
  const fresh = Object.keys(data).length ? await updateMember(m.id, data) : m;
  const canviats = Object.keys(data).filter((k) => JSON.stringify(data[k]) !== JSON.stringify(m[k]));
  res.locals.audit = { accio: self ? 'Ha editat el seu perfil' : 'Ha editat un membre', detall: canviats.join(', '), target_id: self ? '' : m.id };
  res.json(fullMember(fresh));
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
  const t = m.invite_token || token();
  await updateMember(m.id, { invite_token: t });
  const url = `${config.appUrl}/invitacio/${t}`;
  const colla = await getSetting('nom_colla');
  const text = `Hola ${m.nom},\n\n${req.user.nom} t'ha convidat a l'aplicació de ${colla}. Amb ella podràs veure el calendari d'assaigs i actuacions, confirmar si vens, consultar la teva posició a la pinya i mantenir les teves dades de contacte al dia.\n\nPer crear el teu compte, obre aquest enllaç i tria una contrasenya:\n\n${url}`;
  let simulated = false;
  try {
    const r = await sendMail({ to: m.email, subject: `[${colla}] Invitació a l'aplicació de la colla`, text, html: textToHtml(text, { title: 'Benvingut/da a l\'app de la colla', url, urlLabel: 'Crea el meu compte', ...(await mailBranding()) }) });
    simulated = !!r?.simulated;
  } catch (e) { return res.status(500).json({ error: `No s'ha pogut enviar el correu: ${e.message}`, url }); }
  res.json({ ok: true, url, simulated });
}));

/** Un administrador pot fixar una contrasenya temporal */
membersRouter.post('/:id/set-password', requireAdmin, wrap(async (req, res) => {
  const { password } = req.body || {};
  if (!password || password.length < 8) return res.status(400).json({ error: 'Mínim 8 caràcters' });
  if (!(await memberById(req.params.id))) return res.status(404).json({ error: 'Membre no trobat' });
  await updateMember(req.params.id, { password_hash: hashPassword(password), invite_token: null });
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
