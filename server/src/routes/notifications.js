import { Router } from 'express';
import { db } from '../db.js';
import { config } from '../config.js';
import { requireAuth, requireRole } from '../auth.js';
import { notify, activeMemberIds, channelStatus } from '../services/notify.js';
import { runReminders } from '../services/scheduler.js';
import { str } from '../util.js';

export const notificationsRouter = Router();
notificationsRouter.use(requireAuth);

/** Safata d'entrada del membre */
notificationsRouter.get('/', (req, res) => {
  const rows = db.prepare(`SELECT id, tipus, titol, cos, url, llegit, created_at FROM notifications WHERE member_id = ? AND canal = 'app' ORDER BY created_at DESC LIMIT 100`).all(req.user.id);
  const pendents = db.prepare(`SELECT COUNT(*) AS n FROM notifications WHERE member_id = ? AND canal = 'app' AND llegit = 0`).get(req.user.id).n;
  res.json({ notificacions: rows, pendents });
});
notificationsRouter.post('/llegides', (req, res) => {
  db.prepare(`UPDATE notifications SET llegit = 1 WHERE member_id = ? AND canal = 'app'`).run(req.user.id);
  res.json({ ok: true });
});

/** Subscripció push del navegador */
notificationsRouter.get('/push/key', (req, res) => res.json({ publicKey: config.vapid.publicKey, enabled: !!config.vapid.publicKey }));
notificationsRouter.post('/push/subscribe', (req, res) => {
  const s = req.body?.subscription || req.body;
  if (!s?.endpoint || !s?.keys?.p256dh || !s?.keys?.auth) return res.status(400).json({ error: 'Subscripció no vàlida' });
  db.prepare(`INSERT INTO push_subscriptions(member_id, endpoint, p256dh, auth, user_agent) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(endpoint) DO UPDATE SET member_id = excluded.member_id, p256dh = excluded.p256dh, auth = excluded.auth`)
    .run(req.user.id, s.endpoint, s.keys.p256dh, s.keys.auth, str(req.headers['user-agent']).slice(0, 200));
  // Activem el canal push a les preferències
  const m = db.prepare('SELECT notif_prefs FROM members WHERE id = ?').get(req.user.id);
  let prefs = {}; try { prefs = JSON.parse(m.notif_prefs || '{}'); } catch { /* ignore */ }
  prefs.canals = { ...(prefs.canals || {}), push: true };
  db.prepare('UPDATE members SET notif_prefs = ? WHERE id = ?').run(JSON.stringify(prefs), req.user.id);
  res.json({ ok: true });
});
notificationsRouter.post('/push/unsubscribe', (req, res) => {
  if (req.body?.endpoint) db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ? AND member_id = ?').run(req.body.endpoint, req.user.id);
  else db.prepare('DELETE FROM push_subscriptions WHERE member_id = ?').run(req.user.id);
  res.json({ ok: true });
});

/** Enviar-se una notificació de prova a un mateix */
notificationsRouter.post('/prova', async (req, res) => {
  const r = await notify({ memberIds: [req.user.id], tipus: 'sistema', titol: 'Notificació de prova', cos: 'Si reps això, les notificacions funcionen correctament. Som-hi!', url: '/notificacions', force: true });
  res.json({ ...r, channels: channelStatus() });
});

/** Missatge general de la junta/tècnica a tota la colla o a una llista */
notificationsRouter.post('/enviar', requireRole('admin', 'junta', 'tecnica'), async (req, res) => {
  const { titol, cos, member_ids, url } = req.body || {};
  if (!str(titol) || !str(cos)) return res.status(400).json({ error: 'Cal títol i missatge' });
  const ids = Array.isArray(member_ids) && member_ids.length ? member_ids.map(Number) : activeMemberIds({ withAccount: true });
  const r = await notify({ memberIds: ids, tipus: 'missatge', titol: str(titol), cos: str(cos), url: str(url) || '/' });
  res.json(r);
});

/** Registre d'enviaments (admin) */
notificationsRouter.get('/registre', requireRole('admin', 'junta'), (req, res) => {
  const rows = db.prepare(`SELECT n.id, n.member_id, m.nom, m.cognoms, n.canal, n.tipus, n.titol, n.estat, n.error, n.created_at
    FROM notifications n LEFT JOIN members m ON m.id = n.member_id WHERE n.canal != 'app' ORDER BY n.created_at DESC LIMIT 300`).all();
  res.json(rows);
});

/** Forçar l'execució dels recordatoris (admin) */
notificationsRouter.post('/recordatoris/executa', requireRole('admin'), async (req, res) => {
  res.json({ enviats: await runReminders() });
});
