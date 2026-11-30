import { Router } from 'express';
import { getSetting, setSettings, allSettings, DEFAULT_SETTINGS, listTemplates, upsertTemplate, deleteTemplate, listMembers, listEvents, attendanceByTemporada, castellsByTemporada } from '../data.js';
import { requireAuth, requireRole } from '../auth.js';
import { channelStatus } from '../services/notify.js';
import { parseCastell, generatePositions, descripcioCastell } from '../services/pinyaTemplates.js';
import { todayStr, nomMostrar, str } from '../util.js';

export const adminRouter = Router();
adminRouter.use(requireAuth);
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);

/** Configuració pública de la colla (tothom) */
adminRouter.get('/settings', wrap(async (req, res) => res.json({ settings: await allSettings(), channels: channelStatus(), defaults: DEFAULT_SETTINGS })));
adminRouter.put('/settings', requireRole('admin'), wrap(async (req, res) => {
  const patch = {};
  for (const k of Object.keys(DEFAULT_SETTINGS)) if (k in (req.body || {})) patch[k] = req.body[k];
  res.json({ settings: await setSettings(patch) });
}));

/** Plantilles de pinya */
adminRouter.get('/plantilles', wrap(async (req, res) => {
  res.json((await listTemplates()).map((t) => ({ id: t.id, nom: t.nom, descripcio: t.descripcio, builtin: t.builtin, estructura: t.estructura, n_posicions: t.estructura.length })));
}));
adminRouter.post('/plantilles/preview', (req, res) => {
  const spec = parseCastell(req.body?.nom);
  if (!spec) return res.status(400).json({ error: 'No reconec aquest castell. Exemples: p5, 2d7, 3d7, 3d7a, 4d8, 5d7, 2d8f' });
  res.json({ nom: req.body.nom, descripcio: descripcioCastell(req.body.nom), estructura: generatePositions(spec) });
});
adminRouter.post('/plantilles', requireRole('admin', 'tecnica'), wrap(async (req, res) => {
  const nom = str(req.body?.nom);
  let estructura = Array.isArray(req.body?.estructura) ? req.body.estructura : null;
  if (!nom) return res.status(400).json({ error: 'Cal un nom' });
  if (!estructura) { const spec = parseCastell(nom); if (!spec) return res.status(400).json({ error: 'No reconec aquest castell' }); estructura = generatePositions(spec); }
  const t = await upsertTemplate({ nom, descripcio: str(req.body.descripcio) || descripcioCastell(nom), estructura });
  res.status(201).json({ id: t.id, nom: t.nom });
}));
adminRouter.delete('/plantilles/:id', requireRole('admin', 'tecnica'), wrap(async (req, res) => { await deleteTemplate(req.params.id); res.json({ ok: true }); }));

/** Resum per al tauler */
adminRouter.get('/dashboard', wrap(async (req, res) => {
  const temporada = await getSetting('temporada_actual');
  const today = todayStr();
  const members = await listMembers();
  const membres = { n: members.length, amb_compte: members.filter((m) => m.password_hash).length, canalla: members.filter((m) => m.es_canalla).length };
  const events = (await listEvents({ temporada, visibleOnly: true })).filter((e) => !e.cancelat);
  const properes = events.filter((e) => e.data >= today).length;
  const fetes = events.filter((e) => e.data < today).length;
  const att = await attendanceByTemporada(temporada);
  const perEvent = {};
  for (const a of att) if (a.assistencia_real === 1 && a.event_data < today) perEvent[a.event_id] = (perEvent[a.event_id] || 0) + 1;
  const vals = Object.values(perEvent);
  const mitjana = vals.length ? Math.round(vals.reduce((s, v) => s + v, 0) / vals.length) : null;
  const cast = {};
  for (const c of await castellsByTemporada(temporada)) if (c.estat !== 'previst') { const k = `${c.nom}|${c.estat}`; cast[k] = (cast[k] || 0) + 1; }
  const castells = Object.entries(cast).map(([k, n]) => { const [nom, estat] = k.split('|'); return { nom, estat, n }; }).sort((a, b) => b.n - a.n);
  res.json({ temporada, membres, properes, fetes, mitjana_assistencia: mitjana, castells });
}));

/** Estadístiques d'assistència per membre (tècnica/junta) */
adminRouter.get('/assistencia', requireRole('admin', 'junta', 'tecnica'), wrap(async (req, res) => {
  const temporada = String(req.query.temporada || await getSetting('temporada_actual'));
  const tipus = req.query.tipus && req.query.tipus !== 'tots' ? req.query.tipus : null;
  const today = todayStr();
  const events = (await listEvents({ temporada, to: today, visibleOnly: true })).filter((e) => !e.cancelat && e.data < today && (!tipus || e.tipus === tipus));
  const evIds = new Set(events.map((e) => e.id));
  const att = (await attendanceByTemporada(temporada)).filter((a) => evIds.has(a.event_id));
  const per = {};
  for (const a of att) {
    const s = (per[a.member_id] ||= { confirmats: 0, assistits: 0, absents: 0 });
    if (a.resposta === 'si') s.confirmats++;
    if (a.assistencia_real === 1) s.assistits++;
    if (a.assistencia_real === 0) s.absents++;
  }
  const rows = (await listMembers()).map((m) => {
    const s = per[m.id] || { confirmats: 0, assistits: 0, absents: 0 };
    return { id: m.id, nom: m.nom, cognoms: m.cognoms, malnom: m.malnom, posicio_tronc: m.posicio_tronc || '', es_canalla: m.es_canalla, nom_mostrar: nomMostrar(m), total: events.length, ...s, percentatge: events.length ? Math.round((100 * s.assistits) / events.length) : 0 };
  });
  rows.sort((a, b) => b.assistits - a.assistits || a.nom.localeCompare(b.nom, 'ca'));
  res.json(rows);
}));
