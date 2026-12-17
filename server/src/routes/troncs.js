import { Router } from 'express';
import { store, eventById, castellById, tramById, TRAM_PREFIX } from '../data.js';
import { importa, creaProva } from '../services/importacio.js';
import { requireAuth, requirePerm } from '../auth.js';
import { str, nowIso } from '../util.js';
import { parseCastell, generatePositions, descripcioCastell } from '../services/pinyaTemplates.js';

/**
 * Catàleg de troncs (tècnica): els troncs que la colla pot portar a plaça, sense lligar-los a cap activitat.
 * Cada tronc és un castell (3d7, 4d6, pd4…) del qual només es guarden els baixos i el tronc (sense pom ni pinya),
 * amb la persona de cada posició, les falques per rengla i un grup per filtrar (titulars, assaig…).
 * Després es pot importar a la prova que es vulgui d'una activitat.
 */
export const troncsRouter = Router();
troncsRouter.use(requireAuth, requirePerm('gestionar_pinyes'));
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);
const COL = 'troncs';
const esTronc = (p) => p.grup === 'baixos' || p.grup === 'tronc';
let seq = 0;
const nouId = () => `t${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 5)}`;

/** Posicions de tronc (baixos + tronc) d'un castell, a partir del generador de plantilles */
function posicionsDe(castell) {
  const spec = parseCastell(castell);
  if (!spec) return null;
  return generatePositions({ ...spec, neta: false }).filter(esTronc).map((p) => ({ id: nouId(), nom: p.nom, grup: p.grup, rengla: p.rengla, nivell: p.nivell, member_id: null }));
}
const out = (t) => ({ ...t, descripcio: descripcioCastell(t.castell) });
function netejaFalques(f) {
  const o = {};
  for (const [r, arr] of Object.entries(f && typeof f === 'object' ? f : {})) {
    const v = (Array.isArray(arr) ? arr : []).map(Number).filter((n) => n > 0 && n <= 50);
    if (v.length) o[String(r).slice(0, 20)] = v;
  }
  return o;
}

troncsRouter.get('/', wrap(async (req, res) => {
  const rows = (await store.query(COL)).sort((a, b) => (a.ordre ?? 0) - (b.ordre ?? 0) || String(a.created_at).localeCompare(String(b.created_at)));
  res.json(rows.map(out));
}));

/** Nou tronc: { castell: '4d6', nom?: '4d6 titular', grup? } o { copia_de: id } */
troncsRouter.post('/', wrap(async (req, res) => {
  const b = req.body || {};
  const totes = await store.query(COL);
  const ordre = totes.reduce((m, t) => Math.max(m, t.ordre ?? 0), 0) + 1;
  let doc;
  if (b.copia_de) {
    const src = await store.get(COL, String(b.copia_de));
    if (!src) return res.status(404).json({ error: 'Tronc no trobat' });
    doc = { nom: str(b.nom) || `${src.nom} (còpia)`, castell: src.castell, grup: src.grup || '', notes: src.notes || '', falques: src.falques || {}, posicions: src.posicions.map((p) => ({ ...p, id: nouId() })) };
  } else {
    const castell = str(b.castell).toLowerCase().replace(/\s+/g, '');
    const posicions = posicionsDe(castell);
    if (!posicions) return res.status(400).json({ error: 'No reconec aquest castell. Escriu-lo com 4d6, 3d7a, pd4, 5d7…' });
    doc = { nom: str(b.nom) || castell, castell, grup: str(b.grup).slice(0, 40), notes: '', falques: {}, posicions };
  }
  const id = await store.add(COL, { ...doc, ordre, created_at: nowIso(), updated_at: nowIso() });
  res.locals.audit = { accio: `Ha afegit el tronc «${doc.nom}» al catàleg` };
  res.status(201).json(out(await store.get(COL, id)));
}));

/** Ordre de les targetes: { ids: [...] } */
troncsRouter.put('/ordre', wrap(async (req, res) => {
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(String) : [];
  for (let i = 0; i < ids.length; i++) { const t = await store.get(COL, ids[i]); if (t && t.ordre !== i + 1) await store.update(COL, t.id, { ordre: i + 1 }); }
  res.json({ ok: true });
}));

/** Edita: { nom, grup, notes, falques, posicions: [{ id, member_id }] } (l'estructura del tronc no canvia) */
troncsRouter.put('/:id', wrap(async (req, res) => {
  const t = await store.get(COL, req.params.id);
  if (!t) return res.status(404).json({ error: 'Tronc no trobat' });
  const b = req.body || {}; const patch = { updated_at: nowIso() };
  if (b.nom !== undefined) patch.nom = str(b.nom).slice(0, 60) || t.nom;
  if (b.grup !== undefined) patch.grup = str(b.grup).slice(0, 40);
  if (b.notes !== undefined) patch.notes = str(b.notes).slice(0, 500);
  if (b.falques !== undefined) patch.falques = netejaFalques(b.falques);
  if (Array.isArray(b.posicions)) {
    const nou = new Map(b.posicions.map((p) => [String(p.id), p.member_id ? String(p.member_id) : null]));
    const posicions = t.posicions.map((p) => (nou.has(p.id) ? { ...p, member_id: nou.get(p.id) } : p));
    const ids = posicions.map((p) => p.member_id).filter(Boolean);
    if (new Set(ids).size !== ids.length) return res.status(400).json({ error: 'Una persona no pot ser dues vegades al mateix tronc' });
    patch.posicions = posicions;
  }
  await store.update(COL, t.id, patch);
  res.json(out(await store.get(COL, t.id)));
}));

troncsRouter.delete('/:id', wrap(async (req, res) => {
  const t = await store.get(COL, req.params.id);
  if (t) { await store.delete(COL, t.id); res.locals.audit = { accio: `Ha eliminat el tronc «${t.nom}» del catàleg` }; }
  res.json({ ok: true });
}));

/**
 * Importa el tronc a una prova d'una activitat o a un castell objectiu: { event_id, castell_id? | crear?: true, hora? }.
 * El que ja està pintat mana: no se sobreescriu cap casella ni es mou ningú que ja sigui al castell; si cal, la casella
 * queda buida amb un avís (vegeu services/importacio.js). Retorna el resum (col·locats, forats, ocupades…).
 */
troncsRouter.post('/:id/importa', wrap(async (req, res) => {
  const t = await store.get(COL, req.params.id);
  if (!t) return res.status(404).json({ error: 'Tronc no trobat' });
  const eid = String(req.body?.event_id || '');
  let ev;
  if (eid.startsWith(TRAM_PREFIX)) { const tr = await tramById(eid.slice(TRAM_PREFIX.length)); ev = tr && { id: TRAM_PREFIX + tr.id, titol: tr.nom, temporada: tr.nom, data: '' }; }
  else ev = await eventById(eid);
  if (!ev) return res.status(404).json({ error: 'Activitat no trobada' });
  let c;
  if (req.body?.crear) {
    const hora = str(req.body.hora);
    if (hora && !/^([01]\d|2[0-3]):[0-5]\d$/.test(hora)) return res.status(400).json({ error: 'Hora no vàlida' });
    c = await creaProva(ev, { nom: t.castell, hora });
  } else {
    c = await castellById(req.body?.castell_id);
    if (!c || c.event_id !== String(ev.id)) return res.status(404).json({ error: 'Prova no trobada en aquesta activitat' });
  }
  const { resum } = await importa({ desti: c, font: t.posicions, parts: ['tronc'], origen: `${t.nom} (catàleg de troncs)`, falques: t.falques });
  res.locals.audit = { accio: `Ha importat el tronc «${t.nom}» a una prova`, detall: `${c.nom}: ${resum.colocats} col·locats, ${resum.forats.length} forats`, event: String(ev.id).startsWith(TRAM_PREFIX) ? null : ev };
  res.json({ event_id: ev.id, castell_id: c.id, castell: c.nom, resum });
}));
