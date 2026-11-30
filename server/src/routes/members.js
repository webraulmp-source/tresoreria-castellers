import { Router } from 'express';
import { db, getSetting } from '../db.js';
import { config } from '../config.js';
import { requireAuth, requireRole, canManageMembers, isStaff, publicMember, ROLES, hashPassword } from '../auth.js';
import { token, str, bool, intOrNull, isEmail, normPhone, nomMostrar } from '../util.js';
import { sendMail, textToHtml } from '../services/mail.js';
import { prefsOf, NOTIF_TYPES, channelStatus } from '../services/notify.js';

export const membersRouter = Router();
membersRouter.use(requireAuth);

/** Camps que un membre pot editar del seu propi perfil */
const SELF_FIELDS = ['nom', 'cognoms', 'malnom', 'email', 'telefon', 'data_naixement', 'dni', 'adreca', 'poblacio', 'codi_postal',
  'talla_camisa', 'alcada_cm', 'pes_kg', 'alcada_espatlla_cm', 'alcada_mans_cm', 'posicio_tronc', 'posicions_pinya',
  'contacte_emergencia_nom', 'contacte_emergencia_tel', 'observacions_mediques'];
/** Camps addicionals que pot editar la junta/admin */
const STAFF_FIELDS = [...SELF_FIELDS, 'rol', 'actiu', 'es_canalla', 'tutor_id', 'observacions', 'data_alta', 'data_baixa'];

const INT_FIELDS = new Set(['alcada_cm', 'pes_kg', 'alcada_espatlla_cm', 'alcada_mans_cm', 'tutor_id']);
const BOOL_FIELDS = new Set(['actiu', 'es_canalla']);

function sanitize(body, allowed, isAdmin) {
  const out = {};
  for (const k of allowed) {
    if (!(k in body)) continue;
    let v = body[k];
    if (k === 'posicions_pinya') v = JSON.stringify(Array.isArray(v) ? v.map(String) : []);
    else if (INT_FIELDS.has(k)) v = intOrNull(v);
    else if (BOOL_FIELDS.has(k)) v = bool(v);
    else if (k === 'email') { v = str(v).toLowerCase(); if (v && !isEmail(v)) throw new Error('Correu electrònic no vàlid'); if (!v) v = null; }
    else if (k === 'telefon' || k === 'contacte_emergencia_tel') v = normPhone(v);
    else if (k === 'rol') { if (!ROLES.includes(v)) throw new Error('Rol no vàlid'); if (v === 'admin' && !isAdmin) throw new Error('Només un administrador pot nomenar administradors'); }
    else if (k === 'data_naixement' || k === 'data_alta' || k === 'data_baixa') v = str(v) || null;
    else v = str(v);
    out[k] = v;
  }
  return out;
}

/** Vista reduïda per a la resta de membres (sense dades sensibles) */
function compactMember(m) {
  return {
    id: m.id, nom: m.nom, cognoms: m.cognoms, malnom: m.malnom, nom_mostrar: nomMostrar(m), rol: m.rol, actiu: m.actiu,
    posicio_tronc: m.posicio_tronc, posicions_pinya: JSON.parse(m.posicions_pinya || '[]'), es_canalla: m.es_canalla,
    telefon: m.telefon, email: m.email, te_compte: !!m.password_hash, alcada_cm: m.alcada_cm, alcada_espatlla_cm: m.alcada_espatlla_cm, alcada_mans_cm: m.alcada_mans_cm,
  };
}

membersRouter.get('/', (req, res) => {
  const incl = req.query.inactius === '1' && canManageMembers(req.user);
  const rows = db.prepare(`SELECT * FROM members ${incl ? '' : 'WHERE actiu = 1'} ORDER BY nom, cognoms`).all();
  const staff = isStaff(req.user);
  res.json(rows.map((m) => (staff ? { ...publicMember(m), nom_mostrar: nomMostrar(m), te_compte: !!m.password_hash } : compactMember(m))));
});

membersRouter.get('/:id', (req, res) => {
  const m = db.prepare('SELECT * FROM members WHERE id = ?').get(req.params.id);
  if (!m) return res.status(404).json({ error: 'Membre no trobat' });
  const self = m.id === req.user.id;
  if (!self && !isStaff(req.user)) return res.json(compactMember(m));
  const out = { ...publicMember(m), nom_mostrar: nomMostrar(m), te_compte: !!m.password_hash, pending_invite: !!m.invite_token };
  if (m.tutor_id) { const t = db.prepare('SELECT id, nom, cognoms, malnom FROM members WHERE id = ?').get(m.tutor_id); out.tutor = t ? { ...t, nom_mostrar: nomMostrar(t) } : null; }
  // Estadístiques d'assistència de la temporada
  const temporada = getSetting('temporada_actual');
  out.estadistiques = db.prepare(`
    SELECT e.tipus,
      COUNT(*) AS total,
      SUM(CASE WHEN a.resposta = 'si' THEN 1 ELSE 0 END) AS confirmats,
      SUM(CASE WHEN a.assistencia_real = 1 THEN 1 ELSE 0 END) AS assistits,
      SUM(CASE WHEN a.assistencia_real IS NOT NULL THEN 1 ELSE 0 END) AS amb_llista
    FROM events e LEFT JOIN attendance a ON a.event_id = e.id AND a.member_id = ?
    WHERE e.temporada = ? AND e.cancelat = 0 AND e.visible = 1 AND e.data <= date('now')
    GROUP BY e.tipus`).all(m.id, temporada);
  res.json(out);
});

membersRouter.post('/', requireRole('admin', 'junta'), (req, res) => {
  let data;
  try { data = sanitize(req.body || {}, STAFF_FIELDS, req.user.rol === 'admin'); } catch (e) { return res.status(400).json({ error: e.message }); }
  if (!data.nom) return res.status(400).json({ error: 'El nom és obligatori' });
  if (data.email && db.prepare('SELECT id FROM members WHERE email = ?').get(data.email)) return res.status(400).json({ error: 'Ja hi ha un membre amb aquest correu' });
  data.cal_token = token();
  data.data_alta = data.data_alta || new Date().toISOString().slice(0, 10);
  const cols = Object.keys(data);
  const id = db.prepare(`INSERT INTO members(${cols.join(',')}) VALUES (${cols.map((c) => '@' + c).join(',')})`).run(data).lastInsertRowid;
  res.status(201).json({ ...publicMember(db.prepare('SELECT * FROM members WHERE id = ?').get(id)), nom_mostrar: nomMostrar(data) });
});

membersRouter.put('/:id', (req, res) => {
  const m = db.prepare('SELECT * FROM members WHERE id = ?').get(req.params.id);
  if (!m) return res.status(404).json({ error: 'Membre no trobat' });
  const self = m.id === req.user.id;
  const staff = canManageMembers(req.user);
  if (!self && !staff) return res.status(403).json({ error: 'No pots editar aquest membre' });
  let data;
  try { data = sanitize(req.body || {}, staff ? STAFF_FIELDS : SELF_FIELDS, req.user.rol === 'admin'); } catch (e) { return res.status(400).json({ error: e.message }); }
  if (m.rol === 'admin' && data.rol && data.rol !== 'admin' && req.user.rol !== 'admin') return res.status(403).json({ error: 'No pots canviar el rol d\'un administrador' });
  if (self && data.rol && data.rol !== m.rol && req.user.rol === 'admin') {
    const admins = db.prepare("SELECT COUNT(*) AS n FROM members WHERE rol = 'admin' AND actiu = 1").get().n;
    if (admins <= 1) return res.status(400).json({ error: 'Hi ha d\'haver almenys un administrador' });
  }
  if (data.email && db.prepare('SELECT id FROM members WHERE email = ? AND id != ?').get(data.email, m.id)) return res.status(400).json({ error: 'Ja hi ha un membre amb aquest correu' });
  if (!Object.keys(data).length) return res.json(publicMember(m));
  const sets = Object.keys(data).map((k) => `${k} = @${k}`).join(', ');
  db.prepare(`UPDATE members SET ${sets}, updated_at = datetime('now') WHERE id = @id`).run({ ...data, id: m.id });
  const fresh = db.prepare('SELECT * FROM members WHERE id = ?').get(m.id);
  res.json({ ...publicMember(fresh), nom_mostrar: nomMostrar(fresh) });
});

membersRouter.delete('/:id', requireRole('admin'), (req, res) => {
  if (Number(req.params.id) === req.user.id) return res.status(400).json({ error: 'No et pots eliminar a tu mateix' });
  db.prepare('DELETE FROM members WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

/** Envia (o reenvia) la invitació per crear el compte */
membersRouter.post('/:id/invite', requireRole('admin', 'junta'), async (req, res) => {
  const m = db.prepare('SELECT * FROM members WHERE id = ?').get(req.params.id);
  if (!m) return res.status(404).json({ error: 'Membre no trobat' });
  if (!isEmail(m.email)) return res.status(400).json({ error: 'Aquest membre no té un correu electrònic vàlid' });
  const t = m.invite_token || token();
  db.prepare('UPDATE members SET invite_token = ? WHERE id = ?').run(t, m.id);
  const url = `${config.appUrl}/invitacio/${t}`;
  const colla = getSetting('nom_colla');
  const text = `Hola ${m.nom},\n\n${req.user.nom} t'ha convidat a l'aplicació de ${colla}. Amb ella podràs veure el calendari d'assaigs i actuacions, confirmar si vens, consultar la teva posició a la pinya i mantenir les teves dades de contacte al dia.\n\nPer crear el teu compte, obre aquest enllaç i tria una contrasenya:\n\n${url}`;
  let simulated = false;
  try {
    const r = await sendMail({ to: m.email, subject: `[${colla}] Invitació a l'aplicació de la colla`, text, html: textToHtml(text, { title: 'Benvingut/da a l\'app de la colla', url, urlLabel: 'Crea el meu compte', colla }) });
    simulated = !!r?.simulated;
  } catch (e) { return res.status(500).json({ error: `No s'ha pogut enviar el correu: ${e.message}`, url }); }
  res.json({ ok: true, url, simulated });
});

/** Un administrador pot fixar una contrasenya temporal */
membersRouter.post('/:id/set-password', requireRole('admin'), (req, res) => {
  const { password } = req.body || {};
  if (!password || password.length < 8) return res.status(400).json({ error: 'Mínim 8 caràcters' });
  const r = db.prepare("UPDATE members SET password_hash = ?, invite_token = NULL, updated_at = datetime('now') WHERE id = ?").run(hashPassword(password), req.params.id);
  if (!r.changes) return res.status(404).json({ error: 'Membre no trobat' });
  res.json({ ok: true });
});

/** Preferències de notificació (pròpies) */
membersRouter.get('/:id/notificacions', (req, res) => {
  if (Number(req.params.id) !== req.user.id && !canManageMembers(req.user)) return res.status(403).json({ error: 'No permès' });
  const m = db.prepare('SELECT * FROM members WHERE id = ?').get(req.params.id);
  if (!m) return res.status(404).json({ error: 'Membre no trobat' });
  const subs = db.prepare('SELECT id, user_agent, created_at FROM push_subscriptions WHERE member_id = ?').all(m.id);
  res.json({ prefs: prefsOf(m), tipus: NOTIF_TYPES, channels: channelStatus(), pushSubscriptions: subs, telefon: m.telefon, email: m.email });
});
membersRouter.put('/:id/notificacions', (req, res) => {
  if (Number(req.params.id) !== req.user.id && !canManageMembers(req.user)) return res.status(403).json({ error: 'No permès' });
  const m = db.prepare('SELECT * FROM members WHERE id = ?').get(req.params.id);
  if (!m) return res.status(404).json({ error: 'Membre no trobat' });
  const cur = prefsOf(m);
  const body = req.body || {};
  const prefs = {
    canals: { ...cur.canals, ...Object.fromEntries(Object.entries(body.canals || {}).filter(([k]) => k in cur.canals).map(([k, v]) => [k, !!v])) },
    tipus: { ...cur.tipus, ...Object.fromEntries(Object.entries(body.tipus || {}).filter(([k]) => k in NOTIF_TYPES).map(([k, v]) => [k, !!v])) },
  };
  db.prepare("UPDATE members SET notif_prefs = ?, updated_at = datetime('now') WHERE id = ?").run(JSON.stringify(prefs), m.id);
  res.json({ prefs });
});

/** Exportació CSV (junta/admin) */
membersRouter.get('/export/csv', requireRole('admin', 'junta'), (req, res) => {
  const rows = db.prepare('SELECT * FROM members ORDER BY cognoms, nom').all();
  const cols = ['id', 'nom', 'cognoms', 'malnom', 'email', 'telefon', 'rol', 'actiu', 'data_naixement', 'dni', 'adreca', 'poblacio', 'codi_postal', 'talla_camisa', 'alcada_cm', 'alcada_espatlla_cm', 'alcada_mans_cm', 'posicio_tronc', 'posicions_pinya', 'es_canalla', 'contacte_emergencia_nom', 'contacte_emergencia_tel', 'data_alta', 'data_baixa'];
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = [cols.join(';'), ...rows.map((r) => cols.map((c) => esc(r[c])).join(';'))].join('\r\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="membres.csv"');
  res.send('﻿' + csv);
});
