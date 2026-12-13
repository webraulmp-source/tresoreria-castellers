import { Router } from 'express';
import { listGroups, groupById, createGroup, updateGroup, deleteGroup, groupMembers } from '../data.js';
import { requireAuth, requirePerm } from '../auth.js';
import { str, nomMostrar } from '../util.js';

/** Grups d'avisos: llistes de membres per enviar missatges només a uns quants. Els castellers no veuen de quins grups són. */
export const grupsRouter = Router();
grupsRouter.use(requireAuth, requirePerm('enviar_missatges', 'gestionar_activitats'));
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);

async function out(g) {
  const members = await groupMembers(g);
  return { ...g, tipus: g.tipus || 'estatic', rols: g.rols || [], canalla: !!g.canalla, instruments: g.instruments || [], membres: members.map((m) => ({ id: m.id, nom_mostrar: nomMostrar(m) })), n: members.length };
}
const camps = (b) => ({ descripcio: str(b.descripcio), tipus: b.tipus, member_ids: Array.isArray(b.member_ids) ? b.member_ids : [], rols: Array.isArray(b.rols) ? b.rols : [], canalla: !!b.canalla, instruments: Array.isArray(b.instruments) ? b.instruments : [] });
grupsRouter.get('/', wrap(async (req, res) => res.json(await Promise.all((await listGroups()).map(out)))));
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
  res.json(await out(await updateGroup(g.id, patch)));
}));
grupsRouter.delete('/:id', wrap(async (req, res) => { await deleteGroup(req.params.id); res.json({ ok: true }); }));
