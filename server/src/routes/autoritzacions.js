import { Router } from 'express';
import crypto from 'node:crypto';
import { store, listMembers, memberById, vinculatsOf, canActFor } from '../data.js';
import { requireAuth, requirePerm, can } from '../auth.js';
import { notify } from '../services/notify.js';
import { str, bool, nowIso, nomMostrar } from '../util.js';

/**
 * Autoritzacions i consentiments (drets d'imatge, autorització per a menors, protecció de dades…).
 * La junta defineix els documents; cada membre els accepta i, per a la canalla, els accepten els seus tutors
 * (comptes vinculats). Cada acceptació és un registre immutable: qui, per a qui, quan i quina versió del text.
 * Canviar el text d'un document n'augmenta la versió i cal tornar-lo a acceptar.
 */
export const autoritzacionsRouter = Router();
autoritzacionsRouter.use(requireAuth);
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);
const COL = 'autoritzacions';
const ACC = 'acceptacions';
export const AMBITS = { tots: 'Tots els membres', canalla: 'Només la canalla (l\'accepten els tutors)' };

/** Plantilles d'exemple (es creen inactives perquè la junta les revisi abans d'activar-les) */
export const PLANTILLES = [
  { titol: 'Drets d\'imatge', ambit: 'tots', text: 'Autoritzo la colla a captar i publicar imatges i vídeos on aparegui (o on aparegui la persona menor de qui soc tutor/a) fets durant assajos, actuacions i activitats de la colla, a la seva web, xarxes socials i materials de difusió, sense finalitat comercial.\n\nAquesta autorització es pot retirar en qualsevol moment comunicant-ho a la junta.' },
  { titol: 'Autorització per a menors', ambit: 'canalla', text: 'Com a pare, mare o tutor/a legal, autoritzo la persona menor a participar en els assajos, actuacions i desplaçaments de la colla, sota la supervisió de les persones responsables de la canalla, i declaro que no em consta cap impediment mèdic per fer activitat castellera.\n\nEn cas d\'urgència, autoritzo les persones responsables a prendre les decisions mèdiques necessàries si no és possible contactar amb mi.' },
  { titol: 'Protecció de dades (RGPD)', ambit: 'tots', text: 'Les dades personals que facilito a la colla es tracten per gestionar la meva condició de membre (comunicacions, assistència, assegurança i federació) d\'acord amb el Reglament General de Protecció de Dades (UE) 2016/679.\n\nNo es cedeixen a tercers excepte per obligació legal o per a l\'assegurança de l\'activitat. Puc exercir els drets d\'accés, rectificació, supressió, oposició i portabilitat adreçant-me a la junta.' },
];

const hashText = (d) => crypto.createHash('sha256').update(`${d.titol}\n${d.text}`).digest('hex');
const accId = (docId, memberId, versio) => `${docId}_${memberId}_v${versio}`;
/** El document s'aplica a aquest membre? */
const aplica = (d, m) => !!m && m.actiu && (d.ambit !== 'canalla' || !!m.es_canalla);
/** Qui pot acceptar per un membre: la canalla, els seus tutors; la resta, ells mateixos */
const potAcceptar = (user, m) => (m.es_canalla ? (Array.isArray(m.tutors) && m.tutors.includes(user.id)) || (m.tutor_id === user.id) : m.id === user.id);
const tutorsDe = (m) => [...new Set([...(m.tutors || []), ...(m.tutor_id ? [m.tutor_id] : [])])];

function camps(b) {
  const o = {};
  if ('titol' in b) { o.titol = str(b.titol).slice(0, 150); if (!o.titol) throw new Error('Cal un títol'); }
  if ('text' in b) { o.text = String(b.text ?? '').trim().slice(0, 20000); if (!o.text) throw new Error('Cal el text del document'); }
  if ('ambit' in b) { if (!AMBITS[b.ambit]) throw new Error('Àmbit no vàlid'); o.ambit = b.ambit; }
  if ('actiu' in b) o.actiu = bool(b.actiu);
  return o;
}
const docs = async () => (await store.query(COL)).sort((a, b) => (b.actiu - a.actiu) || a.titol.localeCompare(b.titol, 'ca'));
const pub = (d) => ({ id: d.id, titol: d.titol, text: d.text, ambit: d.ambit, actiu: d.actiu, versio: d.versio, updated_at: d.updated_at });

/** Pendents i acceptades d'un mateix i de la canalla de qui és tutor/a (banner de l'inici i perfil) */
autoritzacionsRouter.get('/meves', wrap(async (req, res) => {
  const actius = (await store.query(COL, { where: [['actiu', '==', 1]] }));
  const vinc = (await vinculatsOf(req.user.id)).filter((v) => v.es_canalla);
  const jo = await memberById(req.user.id);
  const persones = [...(jo && !jo.es_canalla ? [jo] : []), ...vinc];
  const ids = persones.map((p) => p.id).slice(0, 30);
  const acc = ids.length ? await store.query(ACC, { where: [['member_id', 'in', ids]] }) : [];
  const fet = new Set(acc.map((a) => accId(a.autoritzacio_id, a.member_id, a.versio)));
  const pendents = []; const acceptades = [];
  for (const d of actius) for (const p of persones) {
    if (!aplica(d, p)) continue;
    const item = { autoritzacio: pub(d), member: { id: p.id, nom_mostrar: nomMostrar(p), jo: p.id === req.user.id } };
    if (fet.has(accId(d.id, p.id, d.versio))) acceptades.push({ ...item, at: acc.find((a) => a.autoritzacio_id === d.id && a.member_id === p.id && a.versio === d.versio)?.at });
    else pendents.push(item);
  }
  res.json({ pendents, acceptades });
}));

/** Estat de les autoritzacions d'un membre (ell mateix, els seus tutors o la junta) */
autoritzacionsRouter.get('/membre/:id', wrap(async (req, res) => {
  const m = await memberById(req.params.id);
  if (!m) return res.status(404).json({ error: 'Membre no trobat' });
  if (!can(req.user, 'gestionar_membres') && !(await canActFor(req.user.id, m.id))) return res.status(403).json({ error: 'No permès' });
  const acc = await store.query(ACC, { where: [['member_id', '==', m.id]] });
  const out = (await store.query(COL, { where: [['actiu', '==', 1]] })).filter((d) => aplica(d, m)).map((d) => {
    const a = acc.find((x) => x.autoritzacio_id === d.id && x.versio === d.versio);
    const anterior = !a && acc.some((x) => x.autoritzacio_id === d.id);
    return { id: d.id, titol: d.titol, versio: d.versio, acceptada: !!a, at: a?.at || null, acceptat_per_nom: a?.acceptat_per_nom || '', versio_anterior: anterior };
  });
  res.json(out);
}));

/** Acceptar un document (per a un mateix o per a la canalla de qui és tutor/a). Registre immutable. */
autoritzacionsRouter.post('/:id/accepta', wrap(async (req, res) => {
  const d = await store.get(COL, req.params.id);
  if (!d || !d.actiu) return res.status(404).json({ error: 'Document no trobat o no actiu' });
  const m = await memberById(str(req.body?.member_id) || req.user.id);
  if (!m || !aplica(d, m)) return res.status(400).json({ error: 'Aquest document no s\'aplica a aquest membre' });
  if (!potAcceptar(req.user, m)) return res.status(403).json({ error: m.es_canalla ? 'Les autoritzacions de la canalla les accepten els seus tutors' : 'Només el mateix membre pot acceptar-ho' });
  // cal acceptar la versió que s'ha llegit: si el text ha canviat entremig, s'ha de tornar a llegir
  if (Number(req.body?.versio) !== d.versio) return res.status(409).json({ error: 'El document ha canviat. Torna\'n a llegir el text abans d\'acceptar-lo.' });
  const id = accId(d.id, m.id, d.versio);
  const ja = await store.get(ACC, id);
  if (ja) return res.json({ ok: true, at: ja.at, ja_acceptada: true });
  const at = nowIso();
  await store.set(ACC, id, { autoritzacio_id: d.id, versio: d.versio, titol: d.titol, text_hash: d.text_hash || hashText(d), member_id: m.id, acceptat_per: req.user.id, acceptat_per_nom: nomMostrar(req.user), at });
  res.locals.audit = { accio: `Ha acceptat «${d.titol}» (versió ${d.versio})`, detall: m.id === req.user.id ? '' : `per a ${nomMostrar(m)}`, target_id: m.id === req.user.id ? '' : m.id };
  res.status(201).json({ ok: true, at });
}));

// ── Gestió (junta) ─────────────────────────────────────────
autoritzacionsRouter.use(requirePerm('gestionar_membres'));
autoritzacionsRouter.get('/plantilles', (req, res) => res.json(PLANTILLES));

/** Documents amb el recompte d'acceptacions de la versió vigent */
autoritzacionsRouter.get('/', wrap(async (req, res) => {
  const [llista, membres, acc] = await Promise.all([docs(), listMembers(), store.query(ACC)]);
  res.json(llista.map((d) => {
    const fets = new Set(acc.filter((a) => a.autoritzacio_id === d.id && a.versio === d.versio).map((a) => a.member_id));
    const afectats = membres.filter((m) => aplica(d, m));
    return { ...pub(d), n_total: afectats.length, n_acceptats: afectats.filter((m) => fets.has(m.id)).length };
  }));
}));
/** Crea les plantilles d'exemple (inactives) */
autoritzacionsRouter.post('/plantilles', wrap(async (req, res) => {
  const existents = new Set((await store.query(COL)).map((d) => d.titol));
  let n = 0;
  for (const p of PLANTILLES) if (!existents.has(p.titol)) { await store.add(COL, { ...p, actiu: 0, versio: 1, text_hash: hashText(p), created_at: nowIso(), updated_at: nowIso() }); n++; }
  res.locals.audit = { accio: 'Ha creat les plantilles d\'autoritzacions d\'exemple' };
  res.status(201).json({ creades: n });
}));
autoritzacionsRouter.post('/', wrap(async (req, res) => {
  let data; try { data = camps(req.body || {}); } catch (e) { return res.status(400).json({ error: e.message }); }
  if (!data.titol || !data.text) return res.status(400).json({ error: 'Cal el títol i el text' });
  const d = { ambit: 'tots', actiu: 0, ...data, versio: 1 };
  const id = await store.add(COL, { ...d, text_hash: hashText(d), created_at: nowIso(), updated_at: nowIso() });
  res.locals.audit = { accio: `Ha creat el document d'autorització «${d.titol}»` };
  res.status(201).json(pub(await store.get(COL, id)));
}));
/** Editar: si canvia el text (o el títol), la versió puja i tothom l'ha de tornar a acceptar */
autoritzacionsRouter.put('/:id', wrap(async (req, res) => {
  const d = await store.get(COL, req.params.id);
  if (!d) return res.status(404).json({ error: 'Document no trobat' });
  let data; try { data = camps(req.body || {}); } catch (e) { return res.status(400).json({ error: e.message }); }
  const nou = { ...d, ...data };
  const canviText = hashText(nou) !== (d.text_hash || hashText(d));
  const patch = { ...data, updated_at: nowIso(), ...(canviText ? { versio: (d.versio || 1) + 1, text_hash: hashText(nou) } : {}) };
  await store.update(COL, d.id, patch);
  res.locals.audit = { accio: `Ha editat el document d'autorització «${nou.titol}»`, detall: canviText ? `nova versió ${patch.versio}: cal tornar-lo a acceptar` : Object.keys(data).join(', ') };
  res.json(pub(await store.get(COL, d.id)));
}));
/** Eliminar un document: les acceptacions ja fetes es conserven com a registre */
autoritzacionsRouter.delete('/:id', wrap(async (req, res) => {
  const d = await store.get(COL, req.params.id);
  if (d) { await store.delete(COL, d.id); res.locals.audit = { accio: `Ha eliminat el document d'autorització «${d.titol}»` }; }
  res.json({ ok: true });
}));

/** Qui l'ha acceptat i qui no (versió vigent) */
async function estat(d) {
  const [membres, acc] = await Promise.all([listMembers(), store.query(ACC, { where: [['autoritzacio_id', '==', d.id]] })]);
  const vigent = new Map(acc.filter((a) => a.versio === d.versio).map((a) => [a.member_id, a]));
  const abans = new Set(acc.filter((a) => a.versio !== d.versio).map((a) => a.member_id));
  const noms = new Map(membres.map((m) => [m.id, nomMostrar(m)]));
  const acceptats = []; const falten = [];
  for (const m of membres.filter((x) => aplica(d, x))) {
    const a = vigent.get(m.id);
    if (a) acceptats.push({ member_id: m.id, nom: nomMostrar(m), at: a.at, acceptat_per_nom: a.acceptat_per !== m.id ? a.acceptat_per_nom : '' });
    else falten.push({ member_id: m.id, nom: nomMostrar(m), es_canalla: !!m.es_canalla, tutors: m.es_canalla ? tutorsDe(m).map((t) => noms.get(t)).filter(Boolean) : [], versio_anterior: abans.has(m.id), _avisar: m.es_canalla ? tutorsDe(m) : [m.id] });
  }
  return { acceptats, falten };
}
autoritzacionsRouter.get('/:id/estat', wrap(async (req, res) => {
  const d = await store.get(COL, req.params.id);
  if (!d) return res.status(404).json({ error: 'Document no trobat' });
  const { acceptats, falten } = await estat(d);
  res.json({ ...pub(d), acceptats, falten: falten.map(({ _avisar, ...f }) => f) });
}));
/** Recordatori a qui falta (la canalla, als seus tutors) */
autoritzacionsRouter.post('/:id/recorda', wrap(async (req, res) => {
  const d = await store.get(COL, req.params.id);
  if (!d || !d.actiu) return res.status(404).json({ error: 'Document no trobat o no actiu' });
  const { falten } = await estat(d);
  const ids = [...new Set(falten.flatMap((f) => f._avisar))];
  const r = await notify({ memberIds: ids, tipus: 'autoritzacio', titol: `Tens pendent d'acceptar: ${d.titol}`, cos: `La junta et demana que llegeixis i acceptis «${d.titol}». Ho trobaràs a l'inici de l'app i al teu perfil.`, url: '/perfil' });
  res.locals.audit = { accio: `Ha enviat un recordatori de «${d.titol}»`, detall: `${ids.length} persones` };
  res.json({ ...r, avisats: ids.length });
}));
