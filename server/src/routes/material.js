import { Router } from 'express';
import { store, listMembers, memberById, membersMap } from '../data.js';
import { requireAuth, requirePerm } from '../auth.js';
import { str, intOrNull, nowIso, todayStr, nomMostrar } from '../util.js';

/**
 * Inventari de material: camises, faixes, mocadors i altres, amb l'estoc de cada article (i talla) i els préstecs
 * o assignacions a membres (qui té què, des de quan i quan ho ha tornat). Les camises es comparen amb la talla
 * de camisa de cada membre per saber quantes en falten.
 */
export const materialRouter = Router();
materialRouter.use(requireAuth);
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);
export const TIPUS_MATERIAL = { camisa: 'Camisa', faixa: 'Faixa', mocador: 'Mocador', altres: 'Altres' };
const ART = 'material';
const PRE = 'material_prestecs';
const DATA = /^\d{4}-\d{2}-\d{2}$/;

/** Estoc disponible de cada article: estoc total menys el que hi ha en préstec (no retornat) */
export function calculaEstoc(articles, prestecs) {
  const fora = new Map();
  for (const p of prestecs) if (!p.data_retorn) fora.set(p.item_id, (fora.get(p.item_id) || 0) + (p.quantitat || 1));
  return articles.map((a) => ({ ...a, assignat: fora.get(a.id) || 0, disponible: (a.stock || 0) - (fora.get(a.id) || 0) }));
}
/** Camises per talla: membres actius que la necessiten (segons la seva talla), quants ja en tenen, estoc i quantes en falten */
export function resumCamises(articles, prestecs, membres) {
  const camises = new Map(articles.filter((a) => a.tipus === 'camisa').map((a) => [a.id, a]));
  const ambCamisa = new Set(prestecs.filter((p) => !p.data_retorn && camises.has(p.item_id)).map((p) => p.member_id));
  const talles = new Map();
  const t = (k) => { if (!talles.has(k)) talles.set(k, { talla: k, membres: 0, amb_camisa: 0, sense_camisa: 0, stock: 0, disponible: 0 }); return talles.get(k); };
  for (const m of membres) if (m.talla_camisa) { const r = t(m.talla_camisa); r.membres++; if (ambCamisa.has(m.id)) r.amb_camisa++; else r.sense_camisa++; }
  for (const a of calculaEstoc([...camises.values()], prestecs)) { const r = t(a.talla || ''); r.stock += a.stock || 0; r.disponible += a.disponible; }
  return [...talles.values()].map((r) => ({ ...r, falten: Math.max(0, r.sense_camisa - r.disponible) })).sort((a, b) => a.talla.localeCompare(b.talla, 'ca', { numeric: true }));
}

/** El meu material (el que tinc en préstec) */
materialRouter.get('/meu', wrap(async (req, res) => {
  const prestecs = (await store.query(PRE, { where: [['member_id', '==', req.user.id]] })).filter((p) => !p.data_retorn);
  const arts = new Map((await store.query(ART)).map((a) => [a.id, a]));
  res.json(prestecs.map((p) => ({ id: p.id, quantitat: p.quantitat, data_inici: p.data_inici, article: arts.get(p.item_id) ? { nom: arts.get(p.item_id).nom, tipus: arts.get(p.item_id).tipus, talla: arts.get(p.item_id).talla } : null })));
}));

materialRouter.use(requirePerm('gestionar_material'));

function camps(b) {
  const o = {};
  if ('nom' in b) { o.nom = str(b.nom).slice(0, 100); if (!o.nom) throw new Error('Cal un nom'); }
  if ('tipus' in b) { if (!TIPUS_MATERIAL[b.tipus]) throw new Error('Tipus no vàlid'); o.tipus = b.tipus; }
  if ('talla' in b) o.talla = str(b.talla).slice(0, 20);
  if ('notes' in b) o.notes = str(b.notes).slice(0, 500);
  if ('stock' in b) { const n = intOrNull(b.stock); if (n === null || n < 0 || n > 100000) throw new Error('Estoc no vàlid'); o.stock = n; }
  return o;
}

/** Inventari: articles amb l'estoc disponible i el resum de camises per talla */
materialRouter.get('/', wrap(async (req, res) => {
  const [articles, prestecs, membres] = await Promise.all([store.query(ART), store.query(PRE), listMembers()]);
  const llista = calculaEstoc(articles, prestecs).sort((a, b) => a.tipus.localeCompare(b.tipus) || a.nom.localeCompare(b.nom, 'ca') || (a.talla || '').localeCompare(b.talla || '', 'ca', { numeric: true }));
  res.json({ articles: llista, camises: resumCamises(articles, prestecs, membres), tipus: TIPUS_MATERIAL });
}));
materialRouter.post('/', wrap(async (req, res) => {
  let d; try { d = camps(req.body || {}); } catch (e) { return res.status(400).json({ error: e.message }); }
  if (!d.nom) return res.status(400).json({ error: 'Cal un nom' });
  const id = await store.add(ART, { tipus: 'altres', talla: '', stock: 0, notes: '', ...d, created_at: nowIso(), updated_at: nowIso() });
  res.locals.audit = { accio: `Ha afegit «${d.nom}${d.talla ? ` ${d.talla}` : ''}» a l'inventari` };
  res.status(201).json(await store.get(ART, id));
}));
materialRouter.put('/:id', wrap(async (req, res) => {
  const a = await store.get(ART, req.params.id);
  if (!a) return res.status(404).json({ error: 'Article no trobat' });
  let d; try { d = camps(req.body || {}); } catch (e) { return res.status(400).json({ error: e.message }); }
  if ('stock' in d) {
    const fora = (await store.query(PRE, { where: [['item_id', '==', a.id]] })).filter((p) => !p.data_retorn).reduce((s, p) => s + (p.quantitat || 1), 0);
    if (d.stock < fora) return res.status(400).json({ error: `Hi ha ${fora} unitats en préstec: l'estoc no pot ser més petit` });
  }
  await store.update(ART, a.id, { ...d, updated_at: nowIso() });
  res.locals.audit = { accio: `Ha editat «${d.nom || a.nom}» de l'inventari`, detall: Object.keys(d).join(', ') };
  res.json(await store.get(ART, a.id));
}));
materialRouter.delete('/:id', wrap(async (req, res) => {
  const a = await store.get(ART, req.params.id);
  if (!a) return res.json({ ok: true });
  const prestecs = await store.query(PRE, { where: [['item_id', '==', a.id]] });
  if (prestecs.some((p) => !p.data_retorn)) return res.status(400).json({ error: 'Encara n\'hi ha en préstec: marca\'l com a retornat abans d\'eliminar l\'article' });
  for (const p of prestecs) await store.delete(PRE, p.id);
  await store.delete(ART, a.id);
  res.locals.audit = { accio: `Ha eliminat «${a.nom}» de l'inventari` };
  res.json({ ok: true });
}));

/** Préstecs (els oberts, o tots amb ?tots=1), o els d'un membre amb ?member_id= */
async function prestecsAmbNoms(rows) {
  const [arts, membres] = await Promise.all([store.query(ART), membersMap(rows.map((r) => r.member_id))]);
  const a = new Map(arts.map((x) => [x.id, x]));
  return rows.sort((x, y) => (!!x.data_retorn - !!y.data_retorn) || (y.data_inici || '').localeCompare(x.data_inici || '')).map((p) => ({
    ...p, member_nom: membres.has(p.member_id) ? nomMostrar(membres.get(p.member_id)) : '—', article: a.has(p.item_id) ? { id: p.item_id, nom: a.get(p.item_id).nom, tipus: a.get(p.item_id).tipus, talla: a.get(p.item_id).talla } : null,
  }));
}
materialRouter.get('/prestecs', wrap(async (req, res) => {
  const mid = str(req.query.member_id);
  let rows = await store.query(PRE, mid ? { where: [['member_id', '==', mid]] } : {});
  if (req.query.tots !== '1' && !mid) rows = rows.filter((p) => !p.data_retorn);
  res.json(await prestecsAmbNoms(rows));
}));
materialRouter.post('/prestecs', wrap(async (req, res) => {
  const b = req.body || {};
  const a = await store.get(ART, str(b.item_id));
  if (!a) return res.status(404).json({ error: 'Article no trobat' });
  const m = await memberById(str(b.member_id));
  if (!m) return res.status(404).json({ error: 'Membre no trobat' });
  const q = intOrNull(b.quantitat ?? 1);
  if (!q || q < 1 || q > 1000) return res.status(400).json({ error: 'Quantitat no vàlida' });
  const data = str(b.data_inici) || todayStr();
  if (!DATA.test(data)) return res.status(400).json({ error: 'Data no vàlida' });
  const [disp] = calculaEstoc([a], await store.query(PRE, { where: [['item_id', '==', a.id]] }));
  if (disp.disponible < q) return res.status(400).json({ error: `No n'hi ha prou: en queden ${Math.max(0, disp.disponible)} de disponibles` });
  const id = await store.add(PRE, { item_id: a.id, member_id: m.id, quantitat: q, data_inici: data, data_retorn: null, notes: str(b.notes).slice(0, 300), created_at: nowIso() });
  res.locals.audit = { accio: `Ha deixat «${a.nom}${a.talla ? ` ${a.talla}` : ''}» a un membre`, detall: q > 1 ? `${q} unitats` : '', target_id: m.id };
  res.status(201).json((await prestecsAmbNoms([await store.get(PRE, id)]))[0]);
}));
materialRouter.post('/prestecs/:id/retorna', wrap(async (req, res) => {
  const p = await store.get(PRE, req.params.id);
  if (!p) return res.status(404).json({ error: 'Préstec no trobat' });
  if (p.data_retorn) return res.status(400).json({ error: 'Ja està retornat' });
  const data = str(req.body?.data_retorn) || todayStr();
  if (!DATA.test(data)) return res.status(400).json({ error: 'Data no vàlida' });
  await store.update(PRE, p.id, { data_retorn: data });
  res.locals.audit = { accio: 'Ha marcat material com a retornat', target_id: p.member_id };
  res.json((await prestecsAmbNoms([await store.get(PRE, p.id)]))[0]);
}));
/** Eliminar un préstec (per corregir un error; normalment es marca com a retornat) */
materialRouter.delete('/prestecs/:id', wrap(async (req, res) => {
  const p = await store.get(PRE, req.params.id);
  if (p) { await store.delete(PRE, p.id); res.locals.audit = { accio: 'Ha eliminat un préstec de material', target_id: p.member_id }; }
  res.json({ ok: true });
}));
