import webpush from 'web-push';
import { config } from '../config.js';
import { db } from '../db.js';

export function pushEnabled() { return !!(config.vapid.publicKey && config.vapid.privateKey); }

if (pushEnabled()) {
  webpush.setVapidDetails(config.vapid.subject, config.vapid.publicKey, config.vapid.privateKey);
}

export async function sendPushToMember(memberId, payload) {
  if (!pushEnabled()) return { simulated: true };
  const subs = db.prepare('SELECT * FROM push_subscriptions WHERE member_id = ?').all(memberId);
  if (!subs.length) return { skipped: 'sense subscripcions' };
  let sent = 0;
  for (const s of subs) {
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify(payload),
        { TTL: 24 * 3600 },
      );
      sent++;
    } catch (e) {
      if (e.statusCode === 404 || e.statusCode === 410) {
        db.prepare('DELETE FROM push_subscriptions WHERE id = ?').run(s.id);
      } else {
        throw e;
      }
    }
  }
  if (!sent) return { skipped: 'subscripcions caducades' };
  return { sent };
}
