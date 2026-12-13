import { Router } from 'express';
import { listTrams, tramById, createTram, updateTram, deleteTram, castellsByEvent, castellWithMembers, TRAM_PREFIX } from '../data.js';
import { requireAuth, requirePerm } from '../auth.js';
import { str } from '../util.js';
import { descripcioCastell } from '../services/pinyaTemplates.js';

/**
 * Castells oficials per tram (p. ex. «Temporada 2027», «T1 2027»): pinyes de referència que la tècnica
 * prepara un cop i copia a cada assaig o actuació. Els castells d'un tram es guarden com a castells amb
 * event_id = 'tram:<id>', de manera que l'editor de pinyes és el mateix que el de les activitats.
 */
export const tramsRouter = Router();
tramsRouter.use(requireAuth, requirePerm('gestionar_pinyes'));
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);

tramsRouter.get('/', wrap(async (req, res) => {
  const trams = await listTrams();
  res.json(await Promise.all(trams.map(async (t) => {
    const castells = await castellsByEvent(TRAM_PREFIX + t.id);
    return { ...t, owner_id: TRAM_PREFIX + t.id, castells: castells.map((c) => ({ id: c.id, nom: c.nom, descripcio: descripcioCastell(c.nom), estat: c.estat, ordre: c.ordre, assignats: c.posicions.filter((p) => p.member_id).length, total: c.posicions.length })) };
  })));
}));
tramsRouter.get('/:id', wrap(async (req, res) => {
  const t = await tramById(req.params.id);
  if (!t) return res.status(404).json({ error: 'Tram no trobat' });
  const castells = await Promise.all((await castellsByEvent(TRAM_PREFIX + t.id)).map(castellWithMembers));
  res.json({ ...t, owner_id: TRAM_PREFIX + t.id, castells: castells.map((c) => ({ ...c, descripcio: descripcioCastell(c.nom), member_ids: undefined })) });
}));
tramsRouter.post('/', wrap(async (req, res) => {
  const nom = str(req.body?.nom);
  if (!nom) return res.status(400).json({ error: 'Cal el nom del tram (p. ex. «Temporada 2027»)' });
  res.status(201).json(await createTram({ nom, notes: str(req.body.notes) }));
}));
tramsRouter.put('/:id', wrap(async (req, res) => {
  const t = await tramById(req.params.id);
  if (!t) return res.status(404).json({ error: 'Tram no trobat' });
  res.json(await updateTram(t.id, { nom: str(req.body.nom) || t.nom, notes: req.body.notes !== undefined ? str(req.body.notes) : t.notes }));
}));
tramsRouter.delete('/:id', wrap(async (req, res) => { await deleteTram(req.params.id); res.json({ ok: true }); }));
