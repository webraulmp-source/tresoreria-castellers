import { Router } from 'express';
import { llistaAuditoria } from '../services/auditoria.js';
import { getSetting, setSettings, allSettings, DEFAULT_SETTINGS, listTemplates, templateById, templateByNom, upsertTemplate, updateTemplate, deleteTemplate, listMembers, listEvents, attendanceByTemporada, castellsByTemporada, membersMap, store, teCompte } from '../data.js';
import { requireAuth, requirePerm, requireAdmin, canSeeTronc } from '../auth.js';
import { PERMISOS, PERMIS_IDS, ROLS_BASE, getRols, getPermisos } from '../permissions.js';
import { listMembers as _lm, updateMember } from '../data.js';
import { channelStatus } from '../services/notify.js';
import { parseCastell, generatePositions, descripcioCastell } from '../services/pinyaTemplates.js';
import { todayStr, nomMostrar, str } from '../util.js';

export const adminRouter = Router();
adminRouter.use(requireAuth);
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);

/** Configuració pública de la colla (tothom) */
adminRouter.get('/settings', wrap(async (req, res) => res.json({ settings: await allSettings(), channels: channelStatus(), defaults: DEFAULT_SETTINGS })));
adminRouter.put('/settings', requireAdmin, wrap(async (req, res) => {
  const patch = {};
  for (const k of Object.keys(DEFAULT_SETTINGS)) if (k in (req.body || {})) patch[k] = req.body[k];
  if (patch.color_primari !== undefined && !/^#[0-9a-f]{6}$/i.test(String(patch.color_primari))) return res.status(400).json({ error: 'El color principal ha de ser un codi hexadecimal com #881719' });
  if (patch.falques_cm !== undefined) patch.falques_cm = (Array.isArray(patch.falques_cm) ? patch.falques_cm : String(patch.falques_cm).split(/[,\s]+/)).map(Number).filter((n) => n > 0 && n <= 50).sort((a, b) => a - b);
  if (patch.colors_tipus !== undefined) {
    const c = patch.colors_tipus && typeof patch.colors_tipus === 'object' ? patch.colors_tipus : {};
    const clean = {};
    for (const k of ['assaig', 'actuacio', 'diada', 'collaboracio', 'reunio', 'social', 'altres']) if (/^#[0-9a-f]{6}$/i.test(String(c[k] || ''))) clean[k] = String(c[k]).toLowerCase();
    patch.colors_tipus = clean;
  }
  if (patch.auditoria_rols !== undefined) { const ids = (await getRols()).map((r) => r.id); patch.auditoria_rols = (Array.isArray(patch.auditoria_rols) ? patch.auditoria_rols : []).map(String).filter((r) => ids.includes(r)); }
  res.json({ settings: await setSettings(patch) });
}));
/** Registre de canvis (qui ha fet què): només rols auditats, les últimes 500 entrades */
adminRouter.get('/auditoria', requirePerm('veure_registre'), wrap(async (req, res) => res.json(await llistaAuditoria(500))));

/** Plantilles de pinya */
adminRouter.get('/plantilles', wrap(async (req, res) => {
  res.json((await listTemplates()).map((t) => ({ id: t.id, nom: t.nom, descripcio: t.descripcio, builtin: t.builtin, estructura: t.estructura, n_posicions: t.estructura.length })));
}));
adminRouter.post('/plantilles/preview', (req, res) => {
  const spec = parseCastell(req.body?.nom);
  if (!spec) return res.status(400).json({ error: 'No reconec aquest castell. Exemples: p5, 2d7, 3d7, 3d7a, 4d8, 5d7, 2d8f' });
  res.json({ nom: req.body.nom, descripcio: descripcioCastell(req.body.nom), estructura: generatePositions(spec) });
});
adminRouter.post('/plantilles', requirePerm('gestionar_pinyes'), wrap(async (req, res) => {
  const nom = str(req.body?.nom);
  let estructura = Array.isArray(req.body?.estructura) ? req.body.estructura : null;
  if (!nom) return res.status(400).json({ error: 'Cal un nom' });
  if (!estructura && req.body.copia_de) { const src = await templateById(req.body.copia_de); if (src) estructura = src.estructura; }
  if (!estructura) { const spec = parseCastell(nom); if (!spec) return res.status(400).json({ error: 'No reconec aquest nom. Escriu-lo com 3d7, 4d8, p5, 2d8f… o tria una plantilla per copiar' }); estructura = generatePositions(spec); }
  if (await templateByNom(nom)) return res.status(400).json({ error: 'Ja hi ha una plantilla amb aquest nom' });
  try { estructura = cleanEstructura(estructura); } catch (e) { return res.status(400).json({ error: e.message }); }
  const t = await upsertTemplate({ nom, descripcio: str(req.body.descripcio) || descripcioCastell(nom), estructura });
  res.status(201).json({ id: t.id, nom: t.nom });
}));
adminRouter.get('/plantilles/:id', wrap(async (req, res) => {
  const t = await templateById(req.params.id);
  if (!t) return res.status(404).json({ error: 'Plantilla no trobada' });
  res.json({ ...t, n_posicions: t.estructura.length, descripcio_auto: descripcioCastell(t.nom) });
}));
const POS_FIELDS = ['nom', 'grup', 'tipus', 'etiqueta', 'mida', 'rengla', 'nivell', 'ordre', 'x', 'y', 'rot'];
const GRUPS_VALIDS = ['pinya', 'folre', 'manilles', 'puntals', 'baixos', 'tronc', 'canalla', 'canta', 'referencia'];
function cleanEstructura(arr) {
  if (!Array.isArray(arr)) throw new Error('Estructura no vàlida');
  return arr.map((p, i) => {
    const o = {};
    for (const k of POS_FIELDS) o[k] = p[k];
    o.nom = str(o.nom); if (!o.nom) throw new Error(`La casella ${i + 1} no té nom`);
    o.grup = GRUPS_VALIDS.includes(o.grup) ? o.grup : 'pinya'; o.rengla = str(o.rengla);
    o.tipus = str(o.tipus).slice(0, 20); o.etiqueta = str(o.etiqueta).slice(0, 14);
    o.mida = Math.max(0.5, Math.min(2, Number(o.mida) || 1)); if (o.mida === 1) delete o.mida;
    o.nivell = Number(o.nivell) || 0; o.ordre = Number.isFinite(Number(o.ordre)) ? Number(o.ordre) : i;
    o.x = Math.max(0, Math.min(100, Number(o.x) || 0)); o.y = Math.max(0, Math.min(100, Number(o.y) || 0)); o.rot = Number(o.rot) || 0;
    return o;
  });
}
adminRouter.put('/plantilles/:id', requirePerm('gestionar_pinyes'), wrap(async (req, res) => {
  const t = await templateById(req.params.id);
  if (!t) return res.status(404).json({ error: 'Plantilla no trobada' });
  const patch = {};
  if (req.body.nom !== undefined) { const nom = str(req.body.nom); if (!nom) return res.status(400).json({ error: 'Cal un nom' }); const o = await templateByNom(nom); if (o && o.id !== t.id) return res.status(400).json({ error: 'Ja hi ha una plantilla amb aquest nom' }); patch.nom = nom; }
  if (req.body.descripcio !== undefined) patch.descripcio = str(req.body.descripcio);
  if (req.body.estructura !== undefined) { try { patch.estructura = cleanEstructura(req.body.estructura); } catch (e) { return res.status(400).json({ error: e.message }); } }
  res.json(await updateTemplate(t.id, patch));
}));
/** Torna a generar la plantilla a partir del nom (per a les integrades o per començar de nou) */
/** Torna a generar totes les plantilles de sèrie amb el generador actual (les pròpies no es toquen) */
adminRouter.post('/plantilles/restaura-totes', requirePerm('gestionar_pinyes'), wrap(async (req, res) => {
  let n = 0;
  for (const t of await listTemplates()) { const spec = t.builtin && parseCastell(t.nom); if (spec) { await updateTemplate(t.id, { estructura: generatePositions(spec), descripcio: descripcioCastell(t.nom) }); n++; } }
  res.locals.audit = { accio: 'Ha regenerat totes les plantilles de sèrie', detall: `${n} plantilles` };
  res.json({ regenerades: n });
}));
adminRouter.post('/plantilles/:id/restaura', requirePerm('gestionar_pinyes'), wrap(async (req, res) => {
  const t = await templateById(req.params.id);
  if (!t) return res.status(404).json({ error: 'Plantilla no trobada' });
  const spec = parseCastell(t.nom);
  if (!spec) return res.status(400).json({ error: 'No es pot generar automàticament a partir d\'aquest nom' });
  res.json(await updateTemplate(t.id, { estructura: generatePositions(spec), descripcio: descripcioCastell(t.nom) }));
}));
adminRouter.delete('/plantilles/:id', requirePerm('gestionar_pinyes'), wrap(async (req, res) => { await deleteTemplate(req.params.id); res.json({ ok: true }); }));

/** Resum per al tauler */
/** Comptadors de la pantalla d'inici (junta i tècnica): només el que es mostra, amb les consultes justes */
adminRouter.get('/dashboard', requirePerm('veure_estadistiques'), wrap(async (req, res) => {
  const temporada = await getSetting('temporada_actual');
  const today = todayStr();
  const members = await listMembers();
  const membres = { n: members.length, amb_compte: members.filter(teCompte).length, canalla: members.filter((m) => m.es_canalla).length };
  const events = (await listEvents({ temporada, visibleOnly: true })).filter((e) => !e.cancelat);
  const properes = events.filter((e) => e.data >= today).length;
  const fetes = events.filter((e) => e.data < today).length;
  // Només els presents (no tota l'assistència de la temporada): dues igualtats, sense índex compost
  const presents = await store.query('attendance', { where: [['temporada', '==', String(temporada)], ['assistencia_real', '==', 1]] });
  const perEvent = {};
  for (const a of presents) if (a.event_data < today) perEvent[a.event_id] = (perEvent[a.event_id] || 0) + 1;
  const vals = Object.values(perEvent);
  const mitjana = vals.length ? Math.round(vals.reduce((s, v) => s + v, 0) / vals.length) : null;
  res.json({ temporada, membres, properes, fetes, mitjana_assistencia: mitjana });
}));

/** Estadístiques d'assistència per membre (tècnica/junta) */
adminRouter.get('/assistencia', requirePerm('veure_estadistiques'), wrap(async (req, res) => {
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
    return { id: m.id, nom: m.nom, cognoms: m.cognoms, malnom: m.malnom, posicio_tronc: canSeeTronc(req.user) ? m.posicio_tronc || '' : '', es_canalla: m.es_canalla, nom_mostrar: nomMostrar(m), total: events.length, ...s, percentatge: events.length ? Math.round((100 * s.assistits) / events.length) : 0 };
  });
  rows.sort((a, b) => b.assistits - a.assistits || a.nom.localeCompare(b.nom, 'ca'));
  res.json(rows);
}));

/** Analítica de castells: cada castell de la temporada amb el seu estat, gamma i activitat (per a tècnica i junta) */
adminRouter.get('/analitica/castells', requirePerm('veure_estadistiques'), wrap(async (req, res) => {
  const temporada = String(req.query.temporada || await getSetting('temporada_actual'));
  const events = new Map((await listEvents({ temporada })).map((e) => [e.id, e]));
  const items = [];
  for (const c of await castellsByTemporada(temporada)) {
    if (String(c.event_id).startsWith('tram:')) continue;
    const ev = events.get(c.event_id); if (!ev || ev.cancelat) continue;
    const spec = parseCastell(c.nom); if (!spec) continue; // descansos, «pilars + pom»… no compten
    items.push({ id: c.id, nom: c.nom, estat: c.estat || 'previst', neta: c.neta || 0, gamma: spec.pisos, estructura: spec.estructura, agulla: spec.agulla, folre: spec.folre, manilles: spec.manilles,
      event_id: ev.id, event_titol: ev.titol, event_tipus: ev.tipus, event_data: ev.data, event_lloc: ev.lloc || '' });
  }
  items.sort((a, b) => a.event_data.localeCompare(b.event_data) || a.nom.localeCompare(b.nom));
  res.json({ temporada, items });
}));

/** Analítica del tronc (només tècnica): cada posició de tronc, baixos o pom ocupada en castells amb resultat */
adminRouter.get('/analitica/tronc', requirePerm('gestionar_pinyes'), wrap(async (req, res) => {
  const temporada = String(req.query.temporada || await getSetting('temporada_actual'));
  const events = new Map((await listEvents({ temporada })).map((e) => [e.id, e]));
  const items = [];
  const ids = new Set();
  for (const c of await castellsByTemporada(temporada)) {
    if (String(c.event_id).startsWith('tram:')) continue;
    const ev = events.get(c.event_id); if (!ev || ev.cancelat) continue;
    const spec = parseCastell(c.nom); if (!spec || (c.estat || 'previst') === 'previst') continue;
    for (const p of c.posicions) {
      if (!p.member_id || !['baixos', 'tronc', 'canalla'].includes(p.grup)) continue;
      ids.add(p.member_id);
      items.push({ member_id: p.member_id, posicio: p.nom, grup: p.grup, nivell: p.nivell || 0, castell: c.nom, estat: c.estat, gamma: spec.pisos, event_id: ev.id, event_titol: ev.titol, event_tipus: ev.tipus, event_data: ev.data });
    }
  }
  const members = await membersMap([...ids]);
  res.json({ temporada, items: items.map((i) => ({ ...i, nom_mostrar: members.get(i.member_id) ? nomMostrar(members.get(i.member_id)) : '—' })) });
}));

// ── Rols i permisos (administració) ───────────────────────
adminRouter.get('/rols', wrap(async (req, res) => res.json({ rols: await getRols(), permisos: await getPermisos(), cataleg: PERMISOS.map(([id, nom, desc]) => ({ id, nom, desc })) })));
adminRouter.put('/rols', requireAdmin, wrap(async (req, res) => {
  const body = req.body || {};
  const slug = (t) => String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 30);
  const rolsIn = Array.isArray(body.rols) ? body.rols : [];
  const rols = [];
  const vistos = new Set();
  for (const r of rolsIn) {
    const nom = str(r.nom); if (!nom) continue;
    let id = str(r.id) || slug(nom);
    if (!ROLS_BASE.some((b) => b.id === id)) id = slug(id);
    if (!id || vistos.has(id)) continue;
    vistos.add(id); rols.push({ id, nom });
  }
  for (const b of ROLS_BASE) if (!vistos.has(b.id)) { rols.push({ id: b.id, nom: b.nom }); vistos.add(b.id); }
  const permisos = {};
  for (const [rol, perms] of Object.entries(body.permisos || {})) if (vistos.has(rol) && rol !== 'admin') permisos[rol] = (Array.isArray(perms) ? perms : []).filter((p) => PERMIS_IDS.includes(p));
  // Rols propis eliminats: els seus membres passen a casteller
  const abans = (await getRols()).map((r) => r.id);
  for (const vell of abans) if (!vistos.has(vell)) for (const m of await _lm({ inactius: true })) if (m.rol === vell) await updateMember(m.id, { rol: 'casteller' });
  await setSettings({ rols: rols.filter((r) => !ROLS_BASE.some((b) => b.id === r.id && b.nom === r.nom)), permisos });
  res.json({ rols: await getRols(), permisos: await getPermisos(), cataleg: PERMISOS.map(([id, nom, desc]) => ({ id, nom, desc })) });
}));
