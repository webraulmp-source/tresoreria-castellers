import { Router } from 'express';
import { db, getSetting } from '../db.js';
import { requireAuth, requireRole, canManageEvents, isStaff } from '../auth.js';
import { str, bool, intOrNull, todayStr, addDays, fmtDataLlarga, nomMostrar, token } from '../util.js';
import { notify, activeMemberIds } from '../services/notify.js';
import { TIPUS_LABEL, buildCalendar } from '../services/ics.js';
import { parseCastell, generatePositions, descripcioCastell } from '../services/pinyaTemplates.js';

export const eventsRouter = Router();
eventsRouter.use(requireAuth);

export const TIPUS = Object.keys(TIPUS_LABEL);
const FIELDS = ['titol', 'tipus', 'data', 'hora_inici', 'hora_fi', 'lloc', 'adreca', 'poblacio', 'descripcio', 'convocatoria_hora', 'convocatoria_lloc',
  'transport', 'castells_previstos', 'temporada', 'assistencia_oberta', 'limit_confirmacio', 'visible', 'cancelat', 'maps_url'];

function sanitize(body) {
  const out = {};
  for (const k of FIELDS) {
    if (!(k in body)) continue;
    let v = body[k];
    if (['assistencia_oberta', 'visible', 'cancelat'].includes(k)) v = bool(v);
    else if (k === 'tipus') { v = str(v); if (!TIPUS.includes(v)) throw new Error('Tipus d\'activitat no vàlid'); }
    else if (k === 'data') { v = str(v); if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new Error('Data no vàlida'); }
    else if (k === 'limit_confirmacio') v = str(v) || null;
    else if (k === 'maps_url') { v = str(v); if (v && !/^https?:\/\//i.test(v)) throw new Error('L\'enllaç de Google Maps ha de començar per http'); }
    else v = str(v);
    out[k] = v;
  }
  if (out.data && !out.temporada) out.temporada = out.data.slice(0, 4);
  return out;
}

const attendanceSummary = db.prepare(`SELECT
    SUM(CASE WHEN resposta = 'si' THEN 1 ELSE 0 END) AS si,
    SUM(CASE WHEN resposta = 'no' THEN 1 ELSE 0 END) AS no,
    SUM(CASE WHEN resposta = 'potser' THEN 1 ELSE 0 END) AS potser,
    SUM(CASE WHEN assistencia_real = 1 THEN 1 ELSE 0 END) AS reals,
    SUM(CASE WHEN resposta != 'no' AND hora_arribada_prevista != '' THEN 1 ELSE 0 END) AS tard,
    SUM(CASE WHEN resposta != 'no' AND hora_sortida_prevista != '' THEN 1 ELSE 0 END) AS abans,
    COUNT(*) AS total
  FROM attendance WHERE event_id = ?`);

function withSummary(ev, userId) {
  const s = attendanceSummary.get(ev.id);
  const mine = db.prepare('SELECT resposta, comentari, assistencia_real, hora_arribada_prevista, hora_sortida_prevista, hora_arribada FROM attendance WHERE event_id = ? AND member_id = ?').get(ev.id, userId);
  const castells = db.prepare('SELECT id, nom, ordre, estat FROM castells WHERE event_id = ? ORDER BY ordre, id').all(ev.id);
  const myPos = db.prepare(`SELECT p.nom AS posicio, c.nom AS castell, c.id AS castell_id FROM pinya_positions p JOIN castells c ON c.id = p.castell_id
    WHERE c.event_id = ? AND p.member_id = ? ORDER BY c.ordre`).all(ev.id, userId);
  return { ...ev, tipus_label: TIPUS_LABEL[ev.tipus], assistencia: { si: s.si || 0, no: s.no || 0, potser: s.potser || 0, reals: s.reals || 0, tard: s.tard || 0, abans: s.abans || 0 }, la_meva: mine || null, castells, les_meves_posicions: myPos };
}

/** Llista d'esdeveniments. ?from=YYYY-MM-DD&to=YYYY-MM-DD&tipus=assaig&temporada=2026 */
eventsRouter.get('/', (req, res) => {
  const where = ['1=1'];
  const params = {};
  if (!isStaff(req.user)) where.push('visible = 1');
  if (req.query.from) { where.push('data >= @from'); params.from = req.query.from; }
  if (req.query.to) { where.push('data <= @to'); params.to = req.query.to; }
  if (req.query.tipus && TIPUS.includes(req.query.tipus)) { where.push('tipus = @tipus'); params.tipus = req.query.tipus; }
  if (req.query.temporada) { where.push('temporada = @temporada'); params.temporada = req.query.temporada; }
  if (req.query.upcoming === '1') { where.push('data >= @today'); params.today = todayStr(); }
  const limit = Math.min(500, Number(req.query.limit) || 500);
  const rows = db.prepare(`SELECT * FROM events WHERE ${where.join(' AND ')} ORDER BY data, hora_inici LIMIT ${limit}`).all(params);
  res.json(rows.map((ev) => withSummary(ev, req.user.id)));
});

eventsRouter.get('/temporades', (req, res) => {
  res.json(db.prepare('SELECT DISTINCT temporada FROM events ORDER BY temporada DESC').all().map((r) => r.temporada));
});

eventsRouter.get('/:id', (req, res) => {
  const ev = db.prepare('SELECT * FROM events WHERE id = ?').get(req.params.id);
  if (!ev || (!ev.visible && !isStaff(req.user))) return res.status(404).json({ error: 'Activitat no trobada' });
  const out = withSummary(ev, req.user.id);
  const llistaVisible = isStaff(req.user) || getSetting('llista_assistents_visible', true);
  if (llistaVisible) {
    out.respostes = db.prepare(`SELECT a.member_id, a.resposta, a.comentari, a.assistencia_real, a.hora_arribada_prevista, a.hora_sortida_prevista, a.hora_arribada, a.updated_at, m.nom, m.cognoms, m.malnom, m.posicio_tronc, m.es_canalla
      FROM attendance a JOIN members m ON m.id = a.member_id WHERE a.event_id = ? AND m.actiu = 1 ORDER BY a.resposta, m.nom`).all(ev.id)
      .map((r) => ({ ...r, nom_mostrar: nomMostrar(r), comentari: isStaff(req.user) || r.member_id === req.user.id ? r.comentari : '' }));
  }
  if (isStaff(req.user)) {
    out.sense_resposta = db.prepare(`SELECT m.id AS member_id, m.nom, m.cognoms, m.malnom, m.telefon, m.posicio_tronc, m.es_canalla FROM members m
      WHERE m.actiu = 1 AND m.id NOT IN (SELECT member_id FROM attendance WHERE event_id = ?) ORDER BY m.nom`).all(ev.id)
      .map((r) => ({ ...r, nom_mostrar: nomMostrar(r) }));
  }
  res.json(out);
});

eventsRouter.post('/', requireRole('admin', 'junta', 'tecnica'), async (req, res) => {
  let data;
  try { data = sanitize(req.body || {}); } catch (e) { return res.status(400).json({ error: e.message }); }
  if (!data.titol || !data.data) return res.status(400).json({ error: 'El títol i la data són obligatoris' });
  data.tipus = data.tipus || 'assaig';
  data.created_by = req.user.id;
  const cols = Object.keys(data);
  const id = db.prepare(`INSERT INTO events(${cols.join(',')}) VALUES (${cols.map((c) => '@' + c).join(',')})`).run(data).lastInsertRowid;
  const ev = db.prepare('SELECT * FROM events WHERE id = ?').get(id);
  if (req.body.notificar && ev.visible) {
    await notify({ memberIds: activeMemberIds({ withAccount: true }), tipus: 'nou_esdeveniment', titol: `Nova activitat: ${ev.titol}`,
      cos: `${TIPUS_LABEL[ev.tipus]} el ${fmtDataLlarga(ev.data)}${ev.hora_inici ? ` a les ${ev.hora_inici}` : ''}${ev.lloc ? ` · ${ev.lloc}` : ''}. Confirma si vindràs!`, url: `/esdeveniments/${ev.id}` });
  }
  res.status(201).json(withSummary(ev, req.user.id));
});

/** Crea assaigs recurrents: { titol, dies:[2,5], hora_inici, hora_fi, lloc, from, to } */
eventsRouter.post('/recurrent', requireRole('admin', 'junta', 'tecnica'), (req, res) => {
  const b = req.body || {};
  const dies = (Array.isArray(b.dies) ? b.dies : []).map(Number).filter((d) => d >= 0 && d <= 6);
  if (!dies.length || !b.from || !b.to) return res.status(400).json({ error: 'Cal indicar els dies de la setmana i el període' });
  if (b.to < b.from) return res.status(400).json({ error: 'La data final és anterior a la inicial' });
  const serie = token(8);
  const ins = db.prepare(`INSERT INTO events(titol, tipus, data, hora_inici, hora_fi, lloc, adreca, poblacio, descripcio, temporada, serie_id, created_by)
    VALUES (@titol, 'assaig', @data, @hora_inici, @hora_fi, @lloc, @adreca, @poblacio, @descripcio, @temporada, @serie, @by)`);
  const exists = db.prepare("SELECT id FROM events WHERE tipus = 'assaig' AND data = ?");
  let n = 0;
  const tx = db.transaction(() => {
    for (let d = b.from; d <= b.to; d = addDays(d, 1)) {
      const dow = new Date(d + 'T12:00:00').getDay();
      if (!dies.includes(dow)) continue;
      if (!b.duplicar && exists.get(d)) continue;
      ins.run({ titol: str(b.titol) || 'Assaig', data: d, hora_inici: str(b.hora_inici), hora_fi: str(b.hora_fi), lloc: str(b.lloc), adreca: str(b.adreca), poblacio: str(b.poblacio), descripcio: str(b.descripcio), temporada: str(b.temporada) || d.slice(0, 4), serie, by: req.user.id });
      n++;
    }
  });
  tx();
  res.status(201).json({ creats: n, serie_id: serie });
});

eventsRouter.put('/:id', requireRole('admin', 'junta', 'tecnica'), async (req, res) => {
  const ev = db.prepare('SELECT * FROM events WHERE id = ?').get(req.params.id);
  if (!ev) return res.status(404).json({ error: 'Activitat no trobada' });
  let data;
  try { data = sanitize(req.body || {}); } catch (e) { return res.status(400).json({ error: e.message }); }
  if (Object.keys(data).length) {
    const sets = Object.keys(data).map((k) => `${k} = @${k}`).join(', ');
    db.prepare(`UPDATE events SET ${sets}, updated_at = datetime('now') WHERE id = @id`).run({ ...data, id: ev.id });
  }
  const fresh = db.prepare('SELECT * FROM events WHERE id = ?').get(ev.id);
  if (req.body.notificar && fresh.visible) {
    const cancelat = fresh.cancelat && !ev.cancelat;
    const ids = db.prepare("SELECT member_id FROM attendance WHERE event_id = ? AND resposta != 'no'").all(ev.id).map((r) => r.member_id);
    const dest = req.body.notificar === 'tots' ? activeMemberIds({ withAccount: true }) : ids;
    await notify({ memberIds: dest, tipus: 'canvi_esdeveniment',
      titol: cancelat ? `Cancel·lat: ${fresh.titol}` : `Canvis a: ${fresh.titol}`,
      cos: cancelat ? `L'activitat «${fresh.titol}» del ${fmtDataLlarga(fresh.data)} s'ha cancel·lat.` : `${str(req.body.missatge) || 'S\'han actualitzat les dades de l\'activitat'} · ${fmtDataLlarga(fresh.data)}${fresh.hora_inici ? ` a les ${fresh.hora_inici}` : ''}${fresh.lloc ? ` · ${fresh.lloc}` : ''}.`,
      url: `/esdeveniments/${fresh.id}` });
  }
  res.json(withSummary(fresh, req.user.id));
});

eventsRouter.delete('/:id', requireRole('admin', 'junta', 'tecnica'), (req, res) => {
  const ev = db.prepare('SELECT * FROM events WHERE id = ?').get(req.params.id);
  if (!ev) return res.status(404).json({ error: 'Activitat no trobada' });
  if (req.query.serie === '1' && ev.serie_id) db.prepare('DELETE FROM events WHERE serie_id = ? AND data >= ?').run(ev.serie_id, ev.data);
  else db.prepare('DELETE FROM events WHERE id = ?').run(ev.id);
  res.json({ ok: true });
});

/** Fitxer .ics d'una sola activitat */
eventsRouter.get('/:id/ics', (req, res) => {
  const ev = db.prepare('SELECT * FROM events WHERE id = ?').get(req.params.id);
  if (!ev) return res.status(404).json({ error: 'Activitat no trobada' });
  res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="activitat-${ev.id}.ics"`);
  res.send(buildCalendar([ev], { name: ev.titol }));
});

/** Enviar un missatge als membres relacionats amb l'activitat */
eventsRouter.post('/:id/missatge', requireRole('admin', 'junta', 'tecnica'), async (req, res) => {
  const ev = db.prepare('SELECT * FROM events WHERE id = ?').get(req.params.id);
  if (!ev) return res.status(404).json({ error: 'Activitat no trobada' });
  const { destinataris = 'tots', titol, cos } = req.body || {};
  if (!str(cos)) return res.status(400).json({ error: 'El missatge és buit' });
  let ids;
  if (destinataris === 'confirmats') ids = db.prepare("SELECT member_id FROM attendance WHERE event_id = ? AND resposta = 'si'").all(ev.id).map((r) => r.member_id);
  else if (destinataris === 'sense_resposta') ids = db.prepare('SELECT id FROM members WHERE actiu = 1 AND password_hash IS NOT NULL AND id NOT IN (SELECT member_id FROM attendance WHERE event_id = ?)').all(ev.id).map((r) => r.id);
  else if (destinataris === 'potser') ids = db.prepare("SELECT member_id FROM attendance WHERE event_id = ? AND resposta = 'potser'").all(ev.id).map((r) => r.member_id);
  else ids = activeMemberIds({ withAccount: true });
  const r = await notify({ memberIds: ids, tipus: 'missatge', titol: str(titol) || `${ev.titol}`, cos: str(cos), url: `/esdeveniments/${ev.id}` });
  res.json(r);
});

// ── Assistència ────────────────────────────────────────────
eventsRouter.post('/:id/assistencia', (req, res) => {
  const ev = db.prepare('SELECT * FROM events WHERE id = ?').get(req.params.id);
  if (!ev || !ev.visible) return res.status(404).json({ error: 'Activitat no trobada' });
  const staff = canManageEvents(req.user);
  const memberId = staff && req.body.member_id ? Number(req.body.member_id) : req.user.id;
  const resposta = String(req.body.resposta || '');
  if (!['si', 'no', 'potser'].includes(resposta)) return res.status(400).json({ error: 'Resposta no vàlida' });
  if (!staff) {
    if (!ev.assistencia_oberta || ev.cancelat) return res.status(400).json({ error: 'Les confirmacions d\'aquesta activitat estan tancades' });
    const now = new Date();
    const local = `${todayStr()}T${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    if (ev.limit_confirmacio && local > ev.limit_confirmacio) return res.status(400).json({ error: 'El termini de confirmació ha acabat. Parla amb la tècnica.' });
    if (ev.data < todayStr()) return res.status(400).json({ error: 'Aquesta activitat ja ha passat' });
  }
  const hora = (v) => { const h = str(v); if (h && !/^\d{2}:\d{2}$/.test(h)) throw new Error('Hora no vàlida'); return h; };
  let tard, abans;
  try { tard = resposta === 'no' ? '' : hora(req.body.hora_arribada_prevista); abans = resposta === 'no' ? '' : hora(req.body.hora_sortida_prevista); }
  catch (e) { return res.status(400).json({ error: e.message }); }
  db.prepare(`INSERT INTO attendance(event_id, member_id, resposta, comentari, hora_arribada_prevista, hora_sortida_prevista, updated_at) VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(event_id, member_id) DO UPDATE SET resposta = excluded.resposta, comentari = excluded.comentari,
      hora_arribada_prevista = excluded.hora_arribada_prevista, hora_sortida_prevista = excluded.hora_sortida_prevista, updated_at = datetime('now')`)
    .run(ev.id, memberId, resposta, str(req.body.comentari), tard, abans);
  res.json(withSummary(ev, req.user.id));
});

/** Confirmació d'arribada («he arribat») pel propi membre, el mateix dia de l'activitat */
eventsRouter.post('/:id/arribada', (req, res) => {
  const ev = db.prepare('SELECT * FROM events WHERE id = ?').get(req.params.id);
  if (!ev || !ev.visible) return res.status(404).json({ error: 'Activitat no trobada' });
  const staff = canManageEvents(req.user);
  const memberId = staff && req.body.member_id ? Number(req.body.member_id) : req.user.id;
  if (!staff && ev.data !== todayStr()) return res.status(400).json({ error: 'Només pots confirmar l\'arribada el dia de l\'activitat' });
  if (ev.cancelat) return res.status(400).json({ error: 'L\'activitat està cancel·lada' });
  const now = new Date();
  const hora = req.body.desfer ? null : `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  db.prepare(`INSERT INTO attendance(event_id, member_id, resposta, assistencia_real, hora_arribada, updated_at) VALUES (?, ?, 'si', ?, ?, datetime('now'))
    ON CONFLICT(event_id, member_id) DO UPDATE SET assistencia_real = excluded.assistencia_real, hora_arribada = excluded.hora_arribada, updated_at = datetime('now')`)
    .run(ev.id, memberId, hora ? 1 : null, hora);
  res.json(withSummary(ev, req.user.id));
});

/** Passar llista: { member_id, present: true|false|null } o { llista: [{member_id, present}] } */
eventsRouter.post('/:id/passar-llista', requireRole('admin', 'junta', 'tecnica'), (req, res) => {
  const ev = db.prepare('SELECT * FROM events WHERE id = ?').get(req.params.id);
  if (!ev) return res.status(404).json({ error: 'Activitat no trobada' });
  const items = Array.isArray(req.body.llista) ? req.body.llista : [req.body];
  const up = db.prepare(`INSERT INTO attendance(event_id, member_id, resposta, assistencia_real, hora_arribada, updated_at) VALUES (?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(event_id, member_id) DO UPDATE SET assistencia_real = excluded.assistencia_real,
      hora_arribada = CASE WHEN excluded.assistencia_real = 1 THEN COALESCE(attendance.hora_arribada, excluded.hora_arribada) ELSE NULL END, updated_at = datetime('now')`);
  const now = new Date();
  const ara = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const tx = db.transaction(() => {
    for (const it of items) {
      const present = it.present === null || it.present === undefined ? null : bool(it.present);
      // Si no havia respost, mantenim la resposta coherent amb la presència
      up.run(ev.id, Number(it.member_id), present === 1 ? 'si' : 'no', present, present === 1 ? (str(it.hora) || ara) : null);
    }
  });
  tx();
  res.json({ ok: true, ...withSummary(ev, req.user.id) });
});

// ── Castells i pinyes ──────────────────────────────────────
function loadCastell(id) {
  const c = db.prepare('SELECT * FROM castells WHERE id = ?').get(id);
  if (!c) return null;
  c.posicions = db.prepare(`SELECT p.*, m.nom AS m_nom, m.cognoms AS m_cognoms, m.malnom AS m_malnom, m.alcada_cm, m.alcada_espatlla_cm, m.alcada_mans_cm
    FROM pinya_positions p LEFT JOIN members m ON m.id = p.member_id
    WHERE p.castell_id = ? ORDER BY p.ordre, p.id`).all(id).map((p) => ({ ...p, member_nom: p.member_id ? nomMostrar({ nom: p.m_nom, cognoms: p.m_cognoms, malnom: p.m_malnom }) : null, m_nom: undefined, m_cognoms: undefined, m_malnom: undefined }));
  c.descripcio = descripcioCastell(c.nom);
  return c;
}

eventsRouter.get('/:id/castells', (req, res) => {
  const rows = db.prepare('SELECT id FROM castells WHERE event_id = ? ORDER BY ordre, id').all(req.params.id);
  res.json(rows.map((r) => loadCastell(r.id)));
});

eventsRouter.post('/:id/castells', requireRole('admin', 'tecnica'), (req, res) => {
  const ev = db.prepare('SELECT * FROM events WHERE id = ?').get(req.params.id);
  if (!ev) return res.status(404).json({ error: 'Activitat no trobada' });
  const nom = str(req.body.nom);
  if (!nom) return res.status(400).json({ error: 'Cal el nom del castell (p. ex. 3d7)' });
  let positions = [];
  const tplId = intOrNull(req.body.template_id);
  if (tplId) {
    const t = db.prepare('SELECT * FROM pinya_templates WHERE id = ?').get(tplId);
    if (t) positions = JSON.parse(t.estructura);
  } else {
    const t = db.prepare('SELECT * FROM pinya_templates WHERE lower(nom) = lower(?)').get(nom);
    if (t) positions = JSON.parse(t.estructura);
    else { const spec = parseCastell(nom); if (spec) positions = generatePositions(spec); }
  }
  const ordre = (db.prepare('SELECT COALESCE(MAX(ordre), 0) + 1 AS o FROM castells WHERE event_id = ?').get(ev.id)).o;
  const tx = db.transaction(() => {
    const cid = db.prepare('INSERT INTO castells(event_id, nom, ordre, notes, template_id) VALUES (?, ?, ?, ?, ?)').run(ev.id, nom, ordre, str(req.body.notes), tplId).lastInsertRowid;
    const ins = db.prepare('INSERT INTO pinya_positions(castell_id, nom, grup, rengla, ordre, x, y, rot, nivell) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
    positions.forEach((p, i) => ins.run(cid, p.nom, p.grup || 'pinya', p.rengla || '', p.ordre ?? i, p.x || 0, p.y || 0, p.rot || 0, p.nivell || 0));
    // Copiar assignacions d'un castell anterior igual (opcional): { copia_de: castellId }
    if (req.body.copia_de) {
      const src = db.prepare('SELECT nom, member_id FROM pinya_positions WHERE castell_id = ? AND member_id IS NOT NULL').all(Number(req.body.copia_de));
      const upd = db.prepare('UPDATE pinya_positions SET member_id = ? WHERE castell_id = ? AND nom = ?');
      for (const s of src) upd.run(s.member_id, cid, s.nom);
    }
    return cid;
  });
  res.status(201).json(loadCastell(tx()));
});

eventsRouter.put('/:id/castells/:cid', requireRole('admin', 'tecnica'), (req, res) => {
  const c = db.prepare('SELECT * FROM castells WHERE id = ? AND event_id = ?').get(req.params.cid, req.params.id);
  if (!c) return res.status(404).json({ error: 'Castell no trobat' });
  const estat = str(req.body.estat) || c.estat;
  if (!['previst', 'descarregat', 'carregat', 'intent', 'intent_desmuntat'].includes(estat)) return res.status(400).json({ error: 'Estat no vàlid' });
  db.prepare('UPDATE castells SET nom = ?, estat = ?, notes = ?, ordre = ? WHERE id = ?').run(str(req.body.nom) || c.nom, estat, 'notes' in req.body ? str(req.body.notes) : c.notes, intOrNull(req.body.ordre) ?? c.ordre, c.id);
  res.json(loadCastell(c.id));
});

eventsRouter.delete('/:id/castells/:cid', requireRole('admin', 'tecnica'), (req, res) => {
  db.prepare('DELETE FROM castells WHERE id = ? AND event_id = ?').run(req.params.cid, req.params.id);
  res.json({ ok: true });
});

/** Afegir una posició manualment */
eventsRouter.post('/:id/castells/:cid/posicions', requireRole('admin', 'tecnica'), (req, res) => {
  const c = db.prepare('SELECT * FROM castells WHERE id = ? AND event_id = ?').get(req.params.cid, req.params.id);
  if (!c) return res.status(404).json({ error: 'Castell no trobat' });
  const nom = str(req.body.nom);
  if (!nom) return res.status(400).json({ error: 'Cal el nom de la posició' });
  const ordre = (db.prepare('SELECT COALESCE(MAX(ordre), 0) + 1 AS o FROM pinya_positions WHERE castell_id = ?').get(c.id)).o;
  db.prepare('INSERT INTO pinya_positions(castell_id, nom, grup, rengla, ordre, x, y, rot, nivell, member_id) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)')
    .run(c.id, nom, str(req.body.grup) || 'pinya', str(req.body.rengla), ordre, Number(req.body.x) || 50, Number(req.body.y) || 85, intOrNull(req.body.nivell) || 0, intOrNull(req.body.member_id));
  res.status(201).json(loadCastell(c.id));
});

/** Assignar/desassignar membres a posicions: { assignacions: [{position_id, member_id|null}], notificar: bool } */
eventsRouter.put('/:id/castells/:cid/posicions', requireRole('admin', 'tecnica'), async (req, res) => {
  const c = db.prepare('SELECT c.*, e.titol AS ev_titol, e.data AS ev_data FROM castells c JOIN events e ON e.id = c.event_id WHERE c.id = ? AND c.event_id = ?').get(req.params.cid, req.params.id);
  if (!c) return res.status(404).json({ error: 'Castell no trobat' });
  const items = Array.isArray(req.body.assignacions) ? req.body.assignacions : [];
  const upd = db.prepare('UPDATE pinya_positions SET member_id = @member_id, x = COALESCE(@x, x), y = COALESCE(@y, y), nom = COALESCE(@nom, nom) WHERE id = @id AND castell_id = @cid');
  const del = db.prepare('DELETE FROM pinya_positions WHERE id = ? AND castell_id = ?');
  const changed = new Set();
  const tx = db.transaction(() => {
    for (const it of items) {
      if (it.eliminar) { del.run(Number(it.position_id), c.id); continue; }
      const before = db.prepare('SELECT member_id FROM pinya_positions WHERE id = ?').get(Number(it.position_id));
      const mid = intOrNull(it.member_id);
      if (mid) {
        // Un membre només pot ocupar una posició per castell: alliberem l'anterior
        db.prepare('UPDATE pinya_positions SET member_id = NULL WHERE castell_id = ? AND member_id = ? AND id != ?').run(c.id, mid, Number(it.position_id));
      }
      upd.run({ id: Number(it.position_id), cid: c.id, member_id: mid, x: it.x === undefined ? null : Number(it.x), y: it.y === undefined ? null : Number(it.y), nom: it.nom === undefined ? null : str(it.nom) });
      if (mid && before?.member_id !== mid) changed.add(mid);
    }
  });
  tx();
  if (req.body.notificar && changed.size) {
    for (const mid of changed) {
      const p = db.prepare('SELECT nom FROM pinya_positions WHERE castell_id = ? AND member_id = ?').get(c.id, mid);
      await notify({ memberIds: [mid], tipus: 'pinya', titol: `Tens posició al ${c.nom}: ${p?.nom || ''}`,
        cos: `A «${c.ev_titol}» (${fmtDataLlarga(c.ev_data)}) vas de ${p?.nom || 'posició assignada'} al ${descripcioCastell(c.nom)}.`, url: `/esdeveniments/${c.event_id}/pinyes/${c.id}` });
    }
  }
  res.json(loadCastell(c.id));
});

/** Notificar a tots els assignats d'un castell la seva posició */
eventsRouter.post('/:id/castells/:cid/notificar', requireRole('admin', 'tecnica'), async (req, res) => {
  const c = db.prepare('SELECT c.*, e.titol AS ev_titol, e.data AS ev_data FROM castells c JOIN events e ON e.id = c.event_id WHERE c.id = ? AND c.event_id = ?').get(req.params.cid, req.params.id);
  if (!c) return res.status(404).json({ error: 'Castell no trobat' });
  const rows = db.prepare('SELECT member_id, nom FROM pinya_positions WHERE castell_id = ? AND member_id IS NOT NULL').all(c.id);
  let n = 0;
  for (const r of rows) {
    await notify({ memberIds: [r.member_id], tipus: 'pinya', titol: `La teva posició al ${c.nom}: ${r.nom}`,
      cos: `A «${c.ev_titol}» (${fmtDataLlarga(c.ev_data)}) vas de ${r.nom} al ${descripcioCastell(c.nom)}.`, url: `/esdeveniments/${c.event_id}/pinyes/${c.id}` });
    n++;
  }
  res.json({ notificats: n });
});
