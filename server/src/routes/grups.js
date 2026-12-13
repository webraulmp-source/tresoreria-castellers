import { Router } from 'express';
import { listGroups, groupById, createGroup, updateGroup, deleteGroup, membersMap } from '../data.js';
import { requireAuth, requirePerm } from '../auth.js';
import { str, nomMostrar } from '../util.js';

/** Grups d'avisos: llistes de membres per enviar missatges només a uns quants. Els castellers no veuen de quins grups són. */
export const grupsRouter = Router();
grupsRouter.use(requireAuth, requirePerm('enviar_missatges', 'gestionar_activitats'));
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);

async function out(g) {
  const members = await membersMap(g.member_ids);
  return { ...g, membres: g.member_ids.filter((id) => members.has(id)).map((id) => ({ id, nom_mostrar: nomMostrar(members.get(id)) })), n: g.member_ids.length };
}
grupsRouter.get('/', wrap(async (req, res) => res.json(await Promise.all((await listGroups()).map(out)))));
grupsRouter.post('/', wrap(async (req, res) => {
  const nom = str(req.body?.nom);
  if (!nom) return res.status(400).json({ error: 'Cal un nom per al grup' });
  res.status(201).json(await out(await createGroup({ nom, descripcio: str(req.body.descripcio), member_ids: Array.isArray(req.body.member_ids) ? req.body.member_ids : [] })));
}));
grupsRouter.put('/:id', wrap(async (req, res) => {
  const g = await groupById(req.params.id);
  if (!g) return res.status(404).json({ error: 'Grup no trobat' });
  const patch = {};
  if (req.body.nom !== undefined) patch.nom = str(req.body.nom) || g.nom;
  if (req.body.descripcio !== undefined) patch.descripcio = str(req.body.descripcio);
  if (Array.isArray(req.body.member_ids)) patch.member_ids = req.body.member_ids;
  res.json(await out(await updateGroup(g.id, patch)));
}));
grupsRouter.delete('/:id', wrap(async (req, res) => { await deleteGroup(req.params.id); res.json({ ok: true }); }));
