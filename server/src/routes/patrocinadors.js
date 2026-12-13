import { Router } from 'express';
import { store } from '../data.js';
import { requireAuth, requirePerm } from '../auth.js';
import { str, nowIso, todayStr } from '../util.js';

/** Patrocinadors de la colla: empresa, contacte, període de validesa i import. Només per a qui té el permís (junta). */
export const patrocinadorsRouter = Router();
patrocinadorsRouter.use(requireAuth, requirePerm('gestionar_patrocinadors'));
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);

const out = (p) => { const avui = todayStr(); return { ...p, vigent: (!p.data_inici || p.data_inici <= avui) && (!p.data_fi || p.data_fi >= avui) }; };
function camps(b) {
  const o = {};
  for (const k of ['nom', 'contacte', 'telefon', 'email', 'notes', 'tipus']) if (k in b) o[k] = str(b[k]).slice(0, k === 'notes' ? 2000 : 200);
  for (const k of ['data_inici', 'data_fi']) if (k in b) { const v = str(b[k]); if (v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new Error('Data no vàlida'); o[k] = v; }
  if ('import_eur' in b) { const n = Number(String(b.import_eur).replace(',', '.')); if (Number.isNaN(n) || n < 0) throw new Error('Import no vàlid'); o.import_eur = Math.round(n * 100) / 100; }
  return o;
}
patrocinadorsRouter.get('/', wrap(async (req, res) => {
  const rows = (await store.query('patrocinadors')).map(out).sort((a, b) => (b.vigent - a.vigent) || (b.data_fi || '').localeCompare(a.data_fi || '') || a.nom.localeCompare(b.nom, 'ca'));
  res.json(rows);
}));
patrocinadorsRouter.post('/', wrap(async (req, res) => {
  let data; try { data = camps(req.body || {}); } catch (e) { return res.status(400).json({ error: e.message }); }
  if (!data.nom) return res.status(400).json({ error: 'Cal el nom de l\'empresa' });
  const id = await store.add('patrocinadors', { contacte: '', telefon: '', email: '', notes: '', tipus: 'economic', data_inici: '', data_fi: '', import_eur: 0, ...data, created_at: nowIso(), updated_at: nowIso() });
  res.locals.audit = { accio: `Ha afegit el patrocinador «${data.nom}»` };
  res.status(201).json(out(await store.get('patrocinadors', id)));
}));
patrocinadorsRouter.put('/:id', wrap(async (req, res) => {
  const p = await store.get('patrocinadors', req.params.id);
  if (!p) return res.status(404).json({ error: 'Patrocinador no trobat' });
  let data; try { data = camps(req.body || {}); } catch (e) { return res.status(400).json({ error: e.message }); }
  if ('nom' in data && !data.nom) return res.status(400).json({ error: 'Cal el nom de l\'empresa' });
  await store.update('patrocinadors', p.id, { ...data, updated_at: nowIso() });
  res.locals.audit = { accio: `Ha editat el patrocinador «${data.nom || p.nom}»`, detall: Object.keys(data).join(', ') };
  res.json(out(await store.get('patrocinadors', p.id)));
}));
patrocinadorsRouter.delete('/:id', wrap(async (req, res) => {
  const p = await store.get('patrocinadors', req.params.id);
  if (p) { await store.delete('patrocinadors', p.id); res.locals.audit = { accio: `Ha eliminat el patrocinador «${p.nom}»` }; }
  res.json({ ok: true });
}));
