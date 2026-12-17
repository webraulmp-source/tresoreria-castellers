import webpush from 'web-push';
import { config, esAnalisiFirebase } from '../config.js';
import { pushSubsOf, deletePushSubById } from '../data.js';

/**
 * Les claus VAPID es validen en arrencar. Si falten o no tenen el format correcte (p. ex. el secret encara
 * és el «-» de quan es va crear, o s'ha enganxat amb cometes o espais), el push queda desactivat amb un avís
 * al registre en comptes de tombar el servidor sencer.
 */
let vapidOk = false;
let vapidError = '';
const net = (v) => String(v || '').trim().replace(/^["']|["']$/g, '');
const pub = net(config.vapid.publicKey), priv = net(config.vapid.privateKey), subject = net(config.vapid.subject) || 'mailto:colla@localhost';
if (pub && priv) {
  try { webpush.setVapidDetails(subject, pub, priv); vapidOk = true; }
  catch (e) { vapidError = e.message; if (!esAnalisiFirebase()) console.warn(`⚠ Push desactivat: les claus VAPID no són vàlides (${e.message}). Revisa VAPID_PUBLIC_KEY, el secret VAPID_PRIVATE_KEY i VAPID_SUBJECT.`); }
} else if (pub || priv) {
  vapidError = pub ? 'falta la clau privada (secret VAPID_PRIVATE_KEY)' : 'falta la clau pública (VAPID_PUBLIC_KEY a server/.env)';
  if (!esAnalisiFirebase()) console.warn(`⚠ Push desactivat: ${vapidError}.`);
}
export function pushEnabled() { return vapidOk; }
export function pushError() { return vapidError; }

export async function sendPushToMember(memberId, payload) {
  if (!pushEnabled()) return { simulated: true };
  const subs = await pushSubsOf(memberId);
  if (!subs.length) return { skipped: 'sense subscripcions' };
  let sent = 0, primerError = null;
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
        primerError ||= e; // un dispositiu que falla no impedeix provar els altres
      }
    }
  }
  if (!sent && primerError) throw primerError;
  if (!sent) return { skipped: 'subscripcions caducades' };
  return { sent };
}
