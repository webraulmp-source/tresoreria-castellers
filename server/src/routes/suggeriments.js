import { Router } from 'express';
import { store, listMembers, memberById } from '../data.js';
import { requireAuth, requireAdmin } from '../auth.js';
import { notify } from '../services/notify.js';
import { str, nowIso, nomMostrar } from '../util.js';

/**
 * Comentaris i propostes sobre l'aplicació: qualsevol membre n'envia, i arriben a tots els administradors
 * (safata de l'app i, segons les seves preferències, correu, push o WhatsApp). L'administració els gestiona
 * (nou → llegit → fet / descartat) i pot deixar-hi una resposta que l'autor veu.
 */
export const suggerimentsRouter = Router();
suggerimentsRouter.use(requireAuth);
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);
export const TIPUS_SUGGERIMENT = { proposta: 'Proposta', error: 'Error', comentari: 'Comentari' };
export const ESTATS_SUGGERIMENT = ['nou', 'llegit', 'fet', 'descartat'];

const out = async (s) => { const m = await memberById(s.member_id); return { ...s, autor: m ? nomMostrar(m) : '—' }; };

/** Els meus (o tots, si soc administració), els més nous primer */
suggerimentsRouter.get('/', wrap(async (req, res) => {
  // Firestore demana un índex compost per filtrar per un camp i ordenar per un altre: els d'un membre s'ordenen aquí
  const rows = req.user.rol === 'admin'
    ? await store.query('suggeriments', { orderBy: ['created_at', 'desc'], limit: 500 })
    : (await store.query('suggeriments', { where: [['member_id', '==', req.user.id]] })).sort((a, b) => b.created_at.localeCompare(a.created_at));
  res.json(await Promise.all(rows.map(out)));
}));

suggerimentsRouter.post('/', wrap(async (req, res) => {
  const tipus = TIPUS_SUGGERIMENT[req.body?.tipus] ? req.body.tipus : 'comentari';
  const text = str(req.body?.text).slice(0, 2000);
  if (text.length < 5) return res.status(400).json({ error: 'Explica una mica més què proposes o què passa' });
  const id = await store.add('suggeriments', { member_id: req.user.id, tipus, text, estat: 'nou', resposta: '', created_at: nowIso(), updated_at: nowIso() });
  const admins = (await listMembers()).filter((m) => m.rol === 'admin' && m.id !== req.user.id).map((m) => m.id);
  if (admins.length) {
    await notify({ memberIds: admins, tipus: 'suggeriment', force: true, titol: `${TIPUS_SUGGERIMENT[tipus]} sobre l'app de ${nomMostrar(req.user)}`, cos: text.length > 300 ? `${text.slice(0, 300)}…` : text, url: '/suggeriments' });
  }
  res.locals.audit = { accio: `Ha enviat ${tipus === 'error' ? 'un avís d\'error' : tipus === 'proposta' ? 'una proposta' : 'un comentari'} sobre l'app`, detall: text.slice(0, 120) };
  res.status(201).json(await out(await store.get('suggeriments', id)));
}));

/** Gestió per l'administració: estat i resposta (l'autor rep un avís si hi ha resposta nova) */
suggerimentsRouter.put('/:id', requireAdmin, wrap(async (req, res) => {
  const s = await store.get('suggeriments', req.params.id);
  if (!s) return res.status(404).json({ error: 'Suggeriment no trobat' });
  const patch = { updated_at: nowIso() };
  if (req.body.estat !== undefined) { if (!ESTATS_SUGGERIMENT.includes(req.body.estat)) return res.status(400).json({ error: 'Estat no vàlid' }); patch.estat = req.body.estat; }
  if (req.body.resposta !== undefined) patch.resposta = str(req.body.resposta).slice(0, 2000);
  await store.update('suggeriments', s.id, patch);
  if (patch.resposta && patch.resposta !== s.resposta && s.member_id !== req.user.id) {
    await notify({ memberIds: [s.member_id], tipus: 'suggeriment', force: true, titol: 'Resposta al teu suggeriment sobre l\'app', cos: patch.resposta, url: '/suggeriments' });
  }
  res.locals.audit = { accio: 'Ha gestionat un suggeriment sobre l\'app', detall: [patch.estat, patch.resposta && 'amb resposta'].filter(Boolean).join(' · '), target_id: s.member_id };
  res.json(await out(await store.get('suggeriments', s.id)));
}));

suggerimentsRouter.delete('/:id', requireAdmin, wrap(async (req, res) => { await store.delete('suggeriments', req.params.id); res.json({ ok: true }); }));
