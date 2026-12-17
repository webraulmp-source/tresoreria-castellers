import { Router } from 'express';
import crypto from 'node:crypto';
import { config } from '../config.js';
import { store, listMembers, groupById, groupMembers, membersMap, enParallel } from '../data.js';
import { requireAuth, can } from '../auth.js';
import { notify } from '../services/notify.js';
import { str, nowIso, nomMostrar } from '../util.js';

/**
 * Enquestes i votacions: qui pot enviar missatges crea una pregunta amb opcions (una o diverses respostes),
 * per a tota la colla o per a un grup d'avisos, amb data de tancament. Cada membre hi vota un cop (pot canviar
 * el vot fins que tanca). Els resultats els veu qui ha votat (o tothom quan tanca, si així es tria); qui gestiona
 * els veu en directe. En les anònimes el vot es desa sense l'identificador del membre: només amb una clau
 * derivada (HMAC) que impedeix votar dos cops però no permet saber qui ha votat què.
 */
export const enquestesRouter = Router();
enquestesRouter.use(requireAuth);
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);
const COL = 'enquestes';
const VOTS = 'enquestes_vots';

/** Clau del vot d'un membre en una enquesta (no reversible sense el secret del servidor) */
export const votant = (enquestaId, memberId) => crypto.createHmac('sha256', `vots:${config.jwtSecret}`).update(`${enquestaId}:${memberId}`).digest('base64url').slice(0, 32);
const votId = (eId, mId) => `${eId}_${votant(eId, mId)}`;
const gestiona = (u, e) => can(u, 'enviar_missatges') || e.creat_per === u.id;
export const estaOberta = (e, ara = nowIso()) => !e.tancada && (!e.tanca_at || e.tanca_at > ara);

/** Membres que poden votar: tota la colla (actius) o els d'un grup d'avisos */
async function audiencia(e, actius = null) {
  actius ||= await listMembers();
  if (e.audiencia !== 'grup') return actius;
  const g = await groupById(e.grup_id);
  return g ? groupMembers(g, actius) : [];
}

function camps(b, nova) {
  const o = {};
  if (nova || 'pregunta' in b) { o.pregunta = str(b.pregunta).slice(0, 300); if (!o.pregunta) throw new Error('Cal la pregunta'); }
  if ('descripcio' in b) o.descripcio = String(b.descripcio ?? '').trim().slice(0, 2000);
  if (nova || 'opcions' in b) {
    const ops = (Array.isArray(b.opcions) ? b.opcions : []).map((t) => str(typeof t === 'object' && t ? t.text : t).slice(0, 200)).filter(Boolean);
    if (ops.length < 2 || ops.length > 20) throw new Error('Cal entre 2 i 20 opcions');
    if (new Set(ops.map((t) => t.toLowerCase())).size !== ops.length) throw new Error('Hi ha opcions repetides');
    o.opcions = ops.map((text, i) => ({ id: `o${i + 1}`, text }));
  }
  if ('tanca_at' in b) {
    const v = str(b.tanca_at);
    if (v && Number.isNaN(Date.parse(v))) throw new Error('Data de tancament no vàlida');
    o.tanca_at = v ? new Date(v).toISOString() : null;
  }
  if ('resultats' in b) o.resultats = b.resultats === 'tancada' ? 'tancada' : 'vot';
  if (nova) {
    o.multiple = b.multiple ? 1 : 0; o.anonima = b.anonima ? 1 : 0;
    o.audiencia = b.audiencia === 'grup' ? 'grup' : 'tots';
    if (o.audiencia === 'grup') { o.grup_id = str(b.grup_id); if (!o.grup_id) throw new Error('Tria el grup d\'avisos'); }
  }
  return o;
}

/** Resum d'una enquesta per a un membre: si pot votar, el seu vot i, si toca, els resultats */
async function vista(e, user, { actius = null, detall = false } = {}) {
  const oberta = estaOberta(e);
  const aud = await audiencia(e, actius);
  const pot = aud.some((m) => m.id === user.id);
  const meu = await store.get(VOTS, votId(e.id, user.id));
  const gest = gestiona(user, e);
  const veuResultats = gest || (!oberta && pot) || (e.resultats !== 'tancada' && !!meu);
  const out = {
    id: e.id, pregunta: e.pregunta, descripcio: e.descripcio || '', opcions: e.opcions, multiple: !!e.multiple, anonima: !!e.anonima, resultats_quan: e.resultats || 'vot',
    audiencia: e.audiencia, grup_nom: e.audiencia === 'grup' ? e.grup_nom || '' : '', tanca_at: e.tanca_at || null, oberta, creat_per_nom: e.creat_per_nom || '', created_at: e.created_at,
    per_a_mi: pot, pot_votar: pot && oberta, he_votat: !!meu, el_meu_vot: meu ? meu.opcions : [], gestiona: gest, veu_resultats: veuResultats,
  };
  if (detall && veuResultats) {
    const vots = await store.query(VOTS, { where: [['enquesta_id', '==', e.id]] });
    const n = Object.fromEntries(e.opcions.map((o) => [o.id, 0]));
    for (const v of vots) for (const o of v.opcions || []) if (o in n) n[o]++;
    out.resultats = { vots: vots.length, audiencia: aud.length, per_opcio: e.opcions.map((o) => ({ id: o.id, text: o.text, n: n[o.id] })) };
    // qui ha votat què: mai a les anònimes (ni tan sols es desa), i només per a qui gestiona
    if (gest && !e.anonima) {
      const noms = await membersMap(vots.map((v) => v.member_id));
      out.resultats.votants = e.opcions.map((o) => ({ id: o.id, noms: vots.filter((v) => (v.opcions || []).includes(o.id)).map((v) => (noms.has(v.member_id) ? nomMostrar(noms.get(v.member_id)) : '—')).sort((a, b) => a.localeCompare(b, 'ca')) }));
    }
  }
  return out;
}

/** Enquestes que em pertoquen (o totes, si les gestiono), les més noves primer */
enquestesRouter.get('/', wrap(async (req, res) => {
  const actius = await listMembers();
  const totes = (await store.query(COL)).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 100);
  const out = [];
  await enParallel(totes, async (e) => {
    const v = await vista(e, req.user, { actius });
    if (v.gestiona || v.per_a_mi) out.push(v);
  }, 10);
  out.sort((a, b) => (b.oberta - a.oberta) || b.created_at.localeCompare(a.created_at));
  res.json(out);
}));
/** Obertes on encara no he votat (targeta de l'inici) */
enquestesRouter.get('/pendents', wrap(async (req, res) => {
  const actius = await listMembers();
  const obertes = (await store.query(COL)).filter((e) => estaOberta(e));
  const out = [];
  for (const e of obertes) { const v = await vista(e, req.user, { actius }); if (v.pot_votar && !v.he_votat) out.push(v); }
  res.json(out.sort((a, b) => (a.tanca_at || '9').localeCompare(b.tanca_at || '9')));
}));
enquestesRouter.get('/:id', wrap(async (req, res) => {
  const e = await store.get(COL, req.params.id);
  if (!e) return res.status(404).json({ error: 'Enquesta no trobada' });
  const v = await vista(e, req.user, { detall: true });
  if (!v.gestiona && !v.per_a_mi) return res.status(403).json({ error: 'Aquesta enquesta no és per a tu' });
  res.json(v);
}));

/** Votar (o canviar el vot) mentre és oberta. Un sol vot per membre. */
enquestesRouter.post('/:id/vota', wrap(async (req, res) => {
  const e = await store.get(COL, req.params.id);
  if (!e) return res.status(404).json({ error: 'Enquesta no trobada' });
  if (!estaOberta(e)) return res.status(400).json({ error: 'L\'enquesta ja està tancada' });
  if (!(await audiencia(e)).some((m) => m.id === req.user.id)) return res.status(403).json({ error: 'Aquesta enquesta no és per a tu' });
  const valides = new Set(e.opcions.map((o) => o.id));
  const tria = [...new Set((Array.isArray(req.body?.opcions) ? req.body.opcions : [req.body?.opcio]).map(String))].filter((o) => valides.has(o));
  if (!tria.length) return res.status(400).json({ error: 'Tria una opció' });
  if (!e.multiple && tria.length > 1) return res.status(400).json({ error: 'Només pots triar una opció' });
  // a les anònimes no es desa ni qui ha votat ni quan (només la clau derivada al nom del document)
  await store.set(VOTS, votId(e.id, req.user.id), e.anonima ? { enquesta_id: e.id, opcions: tria } : { enquesta_id: e.id, opcions: tria, member_id: req.user.id, updated_at: nowIso() });
  res.locals.audit = { accio: 'Ha votat en una enquesta' };
  res.json(await vista(e, req.user, { detall: true }));
}));

// ── Gestió (qui pot enviar missatges) ─────────────────────
enquestesRouter.post('/', wrap(async (req, res) => {
  if (!can(req.user, 'enviar_missatges')) return res.status(403).json({ error: 'No tens permisos per crear enquestes' });
  let d; try { d = camps(req.body || {}, true); } catch (er) { return res.status(400).json({ error: er.message }); }
  if (d.audiencia === 'grup') { const g = await groupById(d.grup_id); if (!g) return res.status(404).json({ error: 'Grup no trobat' }); d.grup_nom = g.nom; }
  const id = await store.add(COL, { descripcio: '', tanca_at: null, resultats: 'vot', ...d, tancada: 0, creat_per: req.user.id, creat_per_nom: nomMostrar(req.user), created_at: nowIso() });
  const e = await store.get(COL, id);
  if (req.body?.notificar !== false) {
    const ids = (await audiencia(e)).map((m) => m.id);
    await notify({ memberIds: ids, tipus: 'enquesta', titol: `Enquesta: ${e.pregunta}`.slice(0, 200), cos: e.descripcio || 'Hi ha una enquesta nova. Entra a l\'app per votar.', url: `/enquestes/${id}` });
  }
  res.locals.audit = { accio: `Ha creat l'enquesta «${e.pregunta.slice(0, 80)}»` };
  res.status(201).json(await vista(e, req.user, { detall: true }));
}));
async function gestionable(req, res) {
  const e = await store.get(COL, req.params.id);
  if (!e) { res.status(404).json({ error: 'Enquesta no trobada' }); return null; }
  if (!gestiona(req.user, e)) { res.status(403).json({ error: 'No tens permisos per gestionar aquesta enquesta' }); return null; }
  return e;
}
/** Editar: pregunta, descripció, data de tancament, quan es veuen els resultats; les opcions només sense vots */
enquestesRouter.put('/:id', wrap(async (req, res) => {
  const e = await gestionable(req, res); if (!e) return;
  let d; try { d = camps(req.body || {}, false); } catch (er) { return res.status(400).json({ error: er.message }); }
  if (d.opcions && (await store.query(VOTS, { where: [['enquesta_id', '==', e.id]], limit: 1 })).length) return res.status(400).json({ error: 'Ja hi ha vots: les opcions no es poden canviar' });
  if ('tancada' in (req.body || {})) d.tancada = req.body.tancada ? 1 : 0;
  await store.update(COL, e.id, d);
  res.locals.audit = { accio: `Ha editat l'enquesta «${e.pregunta.slice(0, 80)}»`, detall: Object.keys(d).join(', ') };
  res.json(await vista(await store.get(COL, e.id), req.user, { detall: true }));
}));
enquestesRouter.post('/:id/tanca', wrap(async (req, res) => {
  const e = await gestionable(req, res); if (!e) return;
  await store.update(COL, e.id, { tancada: 1 });
  res.locals.audit = { accio: `Ha tancat l'enquesta «${e.pregunta.slice(0, 80)}»` };
  res.json(await vista(await store.get(COL, e.id), req.user, { detall: true }));
}));
/** Recordatori a qui encara no ha votat */
enquestesRouter.post('/:id/recorda', wrap(async (req, res) => {
  const e = await gestionable(req, res); if (!e) return;
  if (!estaOberta(e)) return res.status(400).json({ error: 'L\'enquesta ja està tancada' });
  const fets = new Set((await store.query(VOTS, { where: [['enquesta_id', '==', e.id]] })).map((v) => v.id));
  const falten = (await audiencia(e)).filter((m) => !fets.has(votId(e.id, m.id))).map((m) => m.id);
  const r = await notify({ memberIds: falten, tipus: 'enquesta', titol: `Encara no has votat: ${e.pregunta}`.slice(0, 200), cos: 'Recorda votar a l\'enquesta de la colla abans que tanqui.', url: `/enquestes/${e.id}` });
  res.locals.audit = { accio: `Ha enviat un recordatori de l'enquesta «${e.pregunta.slice(0, 80)}»`, detall: `${falten.length} persones` };
  res.json({ ...r, avisats: falten.length });
}));
enquestesRouter.delete('/:id', wrap(async (req, res) => {
  const e = await gestionable(req, res); if (!e) return;
  await enParallel(await store.query(VOTS, { where: [['enquesta_id', '==', e.id]] }), (v) => store.delete(VOTS, v.id));
  await store.delete(COL, e.id);
  res.locals.audit = { accio: `Ha eliminat l'enquesta «${e.pregunta.slice(0, 80)}»` };
  res.json({ ok: true });
}));
