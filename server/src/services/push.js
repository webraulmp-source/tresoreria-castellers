import webpush from 'web-push';
import { config } from '../config.js';
import { pushSubsOf, deletePushSubById } from '../data.js';

export function pushEnabled() { return !!(config.vapid.publicKey && config.vapid.privateKey); }

if (pushEnabled()) {
  webpush.setVapidDetails(config.vapid.subject, config.vapid.publicKey, config.vapid.privateKey);
}

export async function sendPushToMember(memberId, payload) {
  if (!pushEnabled()) return { simulated: true };
  const subs = await pushSubsOf(memberId);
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
        await deletePushSubById(s.id);
      } else {
        throw e;
      }
    }
  }
  if (!sent) return { skipped: 'subscripcions caducades' };
  return { sent };
}
