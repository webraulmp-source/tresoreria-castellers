/**
 * Tauler d'anuncis: notícies de la colla per llegir quan es vulgui, sense soroll d'avisos.
 * Tothom els llegeix; els publica qui pot enviar missatges. Cada anunci té títol, text pla, imatge i enllaç opcionals
 * (només https), es pot fixar a dalt i pot caducar. Es recorda quan ha llegit el tauler cada membre (per marcar els nous).
 *
 * Col·leccions: «anuncis» i «anuncis_lectures» (id = membre, { ts }).
 */
import { Router } from 'express';
import { activeMemberIds, store } from '../data.js';
import { requireAuth, requirePerm, can } from '../auth.js';
import { str, bool, todayStr, nowIso, nomMostrar } from '../util.js';
import { notify } from '../services/notify.js';

export const anuncisRouter = Router();
anuncisRouter.use(requireAuth);
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);

const potPublicar = (u) => can(u, 'enviar_missatges');
/** URL https vàlida (imatge o enllaç): res de javascript:, data: ni http sense xifrar */
export function urlHttps(v, camp) {
  const s = str(v);
  if (!s) return '';
  let u = null; try { u = new URL(s); } catch { /* no vàlida */ }
  if (!u || u.protocol !== 'https:' || /\s/.test(s) || s.length > 500 || !/^https:\/\//i.test(s)) throw new Error(`${camp} ha de ser una adreça que comenci per https://`);
  return s;
}
function sanitize(b, parcial = false) {
  const out = {};
  if (!parcial || 'titol' in b) { out.titol = str(b.titol).slice(0, 120); if (!out.titol) throw new Error('El títol és obligatori'); }
  if (!parcial || 'text' in b) out.text = String(b.text ?? '').replace(/\r\n/g, '\n').trim().slice(0, 4000);
  if (!parcial || 'imatge_url' in b) out.imatge_url = urlHttps(b.imatge_url, 'La imatge');
  if (!parcial || 'enllac_url' in b) out.enllac_url = urlHttps(b.enllac_url, 'L\'enllaç');
  if (!parcial || 'enllac_text' in b) out.enllac_text = str(b.enllac_text).slice(0, 80);
  if (!parcial || 'fixat' in b) out.fixat = bool(b.fixat);
  if (!parcial || 'caduca' in b) { const c = str(b.caduca); if (c && !/^\d{4}-\d{2}-\d{2}$/.test(c)) throw new Error('Data de caducitat no vàlida'); out.caduca = c || null; }
  return out;
}
const vigent = (a) => !a.caduca || a.caduca >= todayStr();
/** Fixats primer i després els més nous */
const ordena = (a, b) => (b.fixat || 0) - (a.fixat || 0) || String(b.created_at).localeCompare(String(a.created_at));
const darreraLectura = async (memberId) => (await store.get('anuncis_lectures', memberId))?.ts || '';
const esNou = (a, ts, userId) => a.autor_id !== userId && String(a.created_at) > ts;
const potEditar = (a, u) => u.rol === 'admin' || (a.autor_id === u.id && potPublicar(u));
const surt = (a, ts, u) => ({ id: a.id, titol: a.titol, text: a.text || '', imatge_url: a.imatge_url || '', enllac_url: a.enllac_url || '', enllac_text: a.enllac_text || '',
  fixat: a.fixat ? 1 : 0, caduca: a.caduca || null, autor_nom: a.autor_nom || '', created_at: a.created_at, updated_at: a.updated_at || a.created_at,
  nou: esNou(a, ts, u.id), pot_editar: potEditar(a, u), caducat: !vigent(a) });

/** Anuncis vigents (?caducats=1: també els caducats, per a qui publica; ?limit=3 per a l'inici) i quants en queden per llegir */
anuncisRouter.get('/', wrap(async (req, res) => {
  const [rows, ts] = await Promise.all([store.query('anuncis'), darreraLectura(req.user.id)]);
  const vigents = rows.filter(vigent);
  const llista = (req.query.caducats === '1' && potPublicar(req.user) ? rows : vigents).sort(ordena);
  const limit = Math.max(0, Math.min(100, Number(req.query.limit) || 0));
  res.json({ anuncis: (limit ? llista.slice(0, limit) : llista).map((a) => surt(a, ts, req.user)), no_llegits: vigents.filter((a) => esNou(a, ts, req.user.id)).length, pot_publicar: potPublicar(req.user) });
}));
/** Només el comptador (per al punt del menú) */
anuncisRouter.get('/no-llegits', wrap(async (req, res) => {
  const [rows, ts] = await Promise.all([store.query('anuncis'), darreraLectura(req.user.id)]);
  res.json({ n: rows.filter((a) => vigent(a) && esNou(a, ts, req.user.id)).length });
}));
/** Marca el tauler com a llegit (fins ara) */
anuncisRouter.post('/llegits', wrap(async (req, res) => {
  await store.set('anuncis_lectures', req.user.id, { member_id: req.user.id, ts: nowIso() });
  res.json({ ok: true });
}));

anuncisRouter.post('/', requirePerm('enviar_missatges'), wrap(async (req, res) => {
  let data;
  try { data = sanitize(req.body || {}); } catch (e) { return res.status(400).json({ error: e.message }); }
  const a = { ...data, autor_id: req.user.id, autor_nom: nomMostrar(req.user), created_at: nowIso(), updated_at: nowIso() };
  const id = await store.add('anuncis', a);
  // avisar és opcional (per defecte no): la gràcia del tauler és llegir-lo sense rebre avisos
  let avisats = 0;
  if (req.body?.avisar) {
    const r = await notify({ memberIds: (await activeMemberIds({ withAccount: true })).filter((x) => x !== req.user.id), tipus: 'anunci', titol: `📌 ${a.titol}`,
      cos: a.text ? (a.text.length > 300 ? `${a.text.slice(0, 297)}…` : a.text) : 'Nou anunci al tauler de la colla.', url: '/anuncis' });
    avisats = r.total || 0;
  }
  res.locals.audit = { accio: 'Ha publicat un anunci', detall: `${a.titol}${avisats ? ` · avisats ${avisats}` : ''}` };
  res.status(201).json({ ...surt({ ...a, id }, '', req.user), avisats });
}));

anuncisRouter.put('/:aid', wrap(async (req, res) => {
  const a = await store.get('anuncis', req.params.aid);
  if (!a) return res.status(404).json({ error: 'Anunci no trobat' });
  if (!potEditar(a, req.user)) return res.status(403).json({ error: 'Només el pot canviar qui l\'ha publicat o l\'administració' });
  let data;
  try { data = sanitize(req.body || {}, true); } catch (e) { return res.status(400).json({ error: e.message }); }
  await store.update('anuncis', a.id, { ...data, updated_at: nowIso() });
  res.locals.audit = { accio: 'Ha editat un anunci', detall: data.titol || a.titol };
  res.json(surt({ ...a, ...data }, await darreraLectura(req.user.id), req.user));
}));

anuncisRouter.delete('/:aid', wrap(async (req, res) => {
  const a = await store.get('anuncis', req.params.aid);
  if (!a) return res.status(404).json({ error: 'Anunci no trobat' });
  if (!potEditar(a, req.user)) return res.status(403).json({ error: 'Només el pot eliminar qui l\'ha publicat o l\'administració' });
  await store.delete('anuncis', a.id);
  res.locals.audit = { accio: 'Ha eliminat un anunci', detall: a.titol };
  res.json({ ok: true });
}));
