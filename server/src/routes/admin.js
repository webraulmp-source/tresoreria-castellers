import { Router } from 'express';
import { db, getSetting, setSetting, allSettings, DEFAULT_SETTINGS } from '../db.js';
import { requireAuth, requireRole } from '../auth.js';
import { channelStatus } from '../services/notify.js';
import { parseCastell, generatePositions, descripcioCastell } from '../services/pinyaTemplates.js';
import { todayStr, nomMostrar, str } from '../util.js';

export const adminRouter = Router();
adminRouter.use(requireAuth);

/** Configuració pública de la colla (tothom) */
adminRouter.get('/settings', (req, res) => {
  const s = allSettings();
  res.json({ settings: s, channels: channelStatus(), defaults: DEFAULT_SETTINGS });
});
adminRouter.put('/settings', requireRole('admin'), (req, res) => {
  const allowed = Object.keys(DEFAULT_SETTINGS);
  for (const k of allowed) if (k in (req.body || {})) setSetting(k, req.body[k]);
  res.json({ settings: allSettings() });
});

/** Plantilles de pinya */
adminRouter.get('/plantilles', (req, res) => {
  const rows = db.prepare('SELECT id, nom, descripcio, builtin, estructura FROM pinya_templates ORDER BY builtin DESC, nom').all();
  res.json(rows.map((r) => ({ ...r, estructura: JSON.parse(r.estructura), n_posicions: JSON.parse(r.estructura).length })));
});
adminRouter.post('/plantilles/preview', (req, res) => {
  const spec = parseCastell(req.body?.nom);
  if (!spec) return res.status(400).json({ error: 'No reconec aquest castell. Exemples: p5, 2d7, 3d7, 3d7a, 4d8, 5d7, 2d8f' });
  res.json({ nom: req.body.nom, descripcio: descripcioCastell(req.body.nom), estructura: generatePositions(spec) });
});
adminRouter.post('/plantilles', requireRole('admin', 'tecnica'), (req, res) => {
  const nom = str(req.body?.nom);
  let estructura = Array.isArray(req.body?.estructura) ? req.body.estructura : null;
  if (!nom) return res.status(400).json({ error: 'Cal un nom' });
  if (!estructura) { const spec = parseCastell(nom); if (!spec) return res.status(400).json({ error: 'No reconec aquest castell' }); estructura = generatePositions(spec); }
  try {
    const id = db.prepare('INSERT INTO pinya_templates(nom, descripcio, estructura) VALUES (?, ?, ?) ON CONFLICT(nom) DO UPDATE SET estructura = excluded.estructura, descripcio = excluded.descripcio').run(nom, str(req.body.descripcio) || descripcioCastell(nom), JSON.stringify(estructura)).lastInsertRowid;
    res.status(201).json({ id, nom });
  } catch (e) { res.status(400).json({ error: e.message }); }
});
adminRouter.delete('/plantilles/:id', requireRole('admin', 'tecnica'), (req, res) => {
  db.prepare('DELETE FROM pinya_templates WHERE id = ? AND builtin = 0').run(req.params.id);
  res.json({ ok: true });
});

/** Resum per al tauler */
adminRouter.get('/dashboard', (req, res) => {
  const temporada = getSetting('temporada_actual');
  const today = todayStr();
  const membres = db.prepare('SELECT COUNT(*) AS n, SUM(CASE WHEN password_hash IS NOT NULL THEN 1 ELSE 0 END) AS amb_compte, SUM(es_canalla) AS canalla FROM members WHERE actiu = 1').get();
  const properes = db.prepare('SELECT COUNT(*) AS n FROM events WHERE data >= ? AND visible = 1 AND cancelat = 0 AND temporada = ?').get(today, temporada).n;
  const fetes = db.prepare('SELECT COUNT(*) AS n FROM events WHERE data < ? AND visible = 1 AND cancelat = 0 AND temporada = ?').get(today, temporada).n;
  const mitjana = db.prepare(`SELECT AVG(c) AS m FROM (SELECT COUNT(*) AS c FROM attendance a JOIN events e ON e.id = a.event_id
    WHERE e.temporada = ? AND e.data < ? AND a.assistencia_real = 1 GROUP BY e.id)`).get(temporada, today).m;
  const castells = db.prepare(`SELECT c.nom, c.estat, COUNT(*) AS n FROM castells c JOIN events e ON e.id = c.event_id WHERE e.temporada = ? AND c.estat != 'previst' GROUP BY c.nom, c.estat ORDER BY n DESC`).all(temporada);
  res.json({ temporada, membres, properes, fetes, mitjana_assistencia: mitjana ? Math.round(mitjana) : null, castells });
});

/** Estadístiques d'assistència per membre (tècnica/junta) */
adminRouter.get('/assistencia', requireRole('admin', 'junta', 'tecnica'), (req, res) => {
  const temporada = req.query.temporada || getSetting('temporada_actual');
  const tipus = req.query.tipus && req.query.tipus !== 'tots' ? req.query.tipus : null;
  const rows = db.prepare(`
    SELECT m.id, m.nom, m.cognoms, m.malnom, m.posicio_tronc, m.es_canalla,
      (SELECT COUNT(*) FROM events e WHERE e.temporada = @temporada AND e.visible = 1 AND e.cancelat = 0 AND e.data < @today ${tipus ? 'AND e.tipus = @tipus' : ''}) AS total,
      SUM(CASE WHEN a.resposta = 'si' AND e.data < @today THEN 1 ELSE 0 END) AS confirmats,
      SUM(CASE WHEN a.assistencia_real = 1 THEN 1 ELSE 0 END) AS assistits,
      SUM(CASE WHEN a.assistencia_real = 0 THEN 1 ELSE 0 END) AS absents
    FROM members m
    LEFT JOIN attendance a ON a.member_id = m.id
    LEFT JOIN events e ON e.id = a.event_id AND e.temporada = @temporada AND e.visible = 1 AND e.cancelat = 0 ${tipus ? 'AND e.tipus = @tipus' : ''}
    WHERE m.actiu = 1 GROUP BY m.id ORDER BY assistits DESC, m.nom`).all({ temporada, today: todayStr(), tipus });
  res.json(rows.map((r) => ({ ...r, nom_mostrar: nomMostrar(r), percentatge: r.total ? Math.round((100 * (r.assistits || 0)) / r.total) : 0 })));
});
