import { Router } from 'express';
import { config } from '../config.js';
import { pushEnabled, pushError } from '../services/push.js';
import { memberById, updateMember, inboxOf, markInboxRead, upsertPushSub, deletePushSub, notificationLog, activeMemberIds, groupById, groupMembers } from '../data.js';
import { requireAuth, requirePerm, requireAdmin, safeJson } from '../auth.js';
import { notify, channelStatus } from '../services/notify.js';
import { runReminders } from '../services/scheduler.js';
import { str } from '../util.js';

export const notificationsRouter = Router();
notificationsRouter.use(requireAuth);
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);

/** Safata d'entrada del membre */
notificationsRouter.get('/', wrap(async (req, res) => res.json(await inboxOf(req.user.id))));
notificationsRouter.post('/llegides', wrap(async (req, res) => { await markInboxRead(req.user.id); res.json({ ok: true }); }));

/** Subscripció push del navegador */
notificationsRouter.get('/push/key', (req, res) => res.json({ publicKey: config.vapid.publicKey, enabled: pushEnabled(), motiu: pushEnabled() ? '' : pushError() }));
notificationsRouter.post('/push/subscribe', wrap(async (req, res) => {
  const s = req.body?.subscription || req.body;
  if (!s?.endpoint || !s?.keys?.p256dh || !s?.keys?.auth) return res.status(400).json({ error: 'Subscripció no vàlida' });
  await upsertPushSub(req.user.id, s, str(req.headers['user-agent']).slice(0, 200));
  // Activem el canal push a les preferències
  const m = await memberById(req.user.id);
  const prefs = safeJson(m.notif_prefs, {});
  prefs.canals = { ...(prefs.canals || {}), push: true };
  await updateMember(m.id, { notif_prefs: JSON.stringify(prefs) });
  res.json({ ok: true });
}));
notificationsRouter.post('/push/unsubscribe', wrap(async (req, res) => { await deletePushSub(req.user.id, req.body?.endpoint); res.json({ ok: true }); }));

/** Enviar-se una notificació de prova a un mateix */
notificationsRouter.post('/prova', wrap(async (req, res) => {
  const r = await notify({ memberIds: [req.user.id], tipus: 'sistema', titol: 'Notificació de prova', cos: 'Si reps això, les notificacions funcionen correctament. Som-hi!', url: '/notificacions', force: true });
  res.json({ ...r, channels: channelStatus() });
}));

/** Missatge general de la junta/tècnica a tota la colla o a una llista */
notificationsRouter.post('/enviar', requirePerm('enviar_missatges'), wrap(async (req, res) => {
  const { titol, cos, member_ids, url, grup_id } = req.body || {};
  if (!str(titol) || !str(cos)) return res.status(400).json({ error: 'Cal títol i missatge' });
  let ids;
  if (grup_id) { const g = await groupById(grup_id); if (!g) return res.status(404).json({ error: 'Grup no trobat' }); ids = (await groupMembers(g)).map((m) => m.id); }
  else ids = Array.isArray(member_ids) && member_ids.length ? member_ids.map(String) : await activeMemberIds({ withAccount: true });
  // l'enllaç només pot ser una ruta de l'app (mai «javascript:» ni una web externa)
  const ruta = str(url) || '/';
  if (!/^\/(?![/\\])[^\s"'<>]*$/.test(ruta)) return res.status(400).json({ error: 'L\'enllaç ha de ser una pàgina de l\'app (p. ex. /esdeveniments/123)' });
  res.json(await notify({ memberIds: ids, tipus: 'missatge', titol: str(titol), cos: str(cos), url: ruta }));
}));

/** Registre d'enviaments (admin) */
notificationsRouter.get('/registre', requirePerm('veure_registre'), wrap(async (req, res) => res.json(await notificationLog(300))));

/** Forçar l'execució dels recordatoris (admin) */
notificationsRouter.post('/recordatoris/executa', requireAdmin, wrap(async (req, res) => res.json({ enviats: await runReminders() })));
