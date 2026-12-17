import { Router } from 'express';
import { listGroups, groupById, createGroup, updateGroup, deleteGroup, groupMembers, listMembers } from '../data.js';
import { requireAuth, requirePerm } from '../auth.js';
import { str, nomMostrar } from '../util.js';

/**
 * Grups d'avisos: llistes de membres per enviar missatges només a uns quants. Els crea i gestiona qui pot enviar
 * missatges. Cada membre veu només els grups on és i se'n pot donar de baixa (d'un grup dinàmic, queda exclòs).
 */
export const grupsRouter = Router();
grupsRouter.use(requireAuth);
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);

/** Els grups on soc jo */
grupsRouter.get('/meus', wrap(async (req, res) => {
  const meus = [];
  const actius = await listMembers();
  for (const g of await listGroups()) {
    const members = await groupMembers(g, actius);
    if (members.some((m) => m.id === req.user.id)) meus.push({ id: g.id, nom: g.nom, descripcio: g.descripcio || '', tipus: g.tipus || 'estatic', n: members.length });
  }
  res.json(meus);
}));
/** Donar-se de baixa d'un grup: dels estàtics es treu l'id; dels dinàmics queda a la llista d'exclosos */
grupsRouter.post('/:id/surt', wrap(async (req, res) => {
  const g = await groupById(req.params.id);
  if (!g) return res.status(404).json({ error: 'Grup no trobat' });
  if (!(await groupMembers(g)).some((m) => m.id === req.user.id)) return res.status(400).json({ error: 'No ets d\'aquest grup' });
  const patch = g.tipus === 'dinamic' ? { exclosos: [...new Set([...(g.exclosos || []), req.user.id])] } : { member_ids: (g.member_ids || []).filter((id) => id !== req.user.id) };
  await updateGroup(g.id, patch);
  res.locals.audit = { accio: `S'ha donat de baixa del grup d'avisos «${g.nom}»` };
  res.json({ ok: true });
}));

grupsRouter.use(requirePerm('enviar_missatges'));

async function out(g, actius = null) {
  const members = await groupMembers(g, actius);
  return { ...g, tipus: g.tipus || 'estatic', rols: g.rols || [], canalla: !!g.canalla, instruments: g.instruments || [], exclosos: g.exclosos || [], membres: members.map((m) => ({ id: m.id, nom_mostrar: nomMostrar(m) })), n: members.length };
}
const camps = (b) => ({ descripcio: str(b.descripcio), tipus: b.tipus, member_ids: Array.isArray(b.member_ids) ? b.member_ids : [], rols: Array.isArray(b.rols) ? b.rols : [], canalla: !!b.canalla, instruments: Array.isArray(b.instruments) ? b.instruments : [] });
grupsRouter.get('/', wrap(async (req, res) => { const actius = await listMembers(); res.json(await Promise.all((await listGroups()).map((g) => out(g, actius)))); }));
grupsRouter.post('/', wrap(async (req, res) => {
  const nom = str(req.body?.nom);
  if (!nom) return res.status(400).json({ error: 'Cal un nom per al grup' });
  res.status(201).json(await out(await createGroup({ nom, ...camps(req.body) })));
}));
grupsRouter.put('/:id', wrap(async (req, res) => {
  const g = await groupById(req.params.id);
  if (!g) return res.status(404).json({ error: 'Grup no trobat' });
  const patch = {};
  if (req.body.nom !== undefined) patch.nom = str(req.body.nom) || g.nom;
  if (req.body.descripcio !== undefined) patch.descripcio = str(req.body.descripcio);
  if (req.body.tipus !== undefined) patch.tipus = req.body.tipus;
  if (Array.isArray(req.body.member_ids)) patch.member_ids = req.body.member_ids;
  if (Array.isArray(req.body.rols)) patch.rols = req.body.rols;
  if (req.body.canalla !== undefined) patch.canalla = !!req.body.canalla;
  if (Array.isArray(req.body.instruments)) patch.instruments = req.body.instruments;
  if (Array.isArray(req.body.member_ids)) patch.exclosos = (g.exclosos || []).filter((id) => !req.body.member_ids.includes(id)); // qui es torna a afegir a mà deixa d'estar exclòs
  res.json(await out(await updateGroup(g.id, patch)));
}));
grupsRouter.delete('/:id', wrap(async (req, res) => { await deleteGroup(req.params.id); res.json({ ok: true }); }));
