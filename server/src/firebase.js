/**
 * Punt d'entrada per a Firebase (Cloud Functions 2a generació).
 *  - `api`: l'aplicació Express sencera, servida a /api/** via una «rewrite» de Firebase Hosting.
 *  - `recordatoris`: els recordatoris automàtics, cada 30 minuts.
 * Les dades viuen a Firestore (vegeu store/firestoreStore.js).
 */
process.env.TZ = 'Europe/Madrid';
process.env.STORE = 'firestore';
import { onRequest } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { setGlobalOptions } from 'firebase-functions/v2';
import { app, init } from './app.js';
import { runReminders } from './services/scheduler.js';

setGlobalOptions({ region: 'europe-west1', memory: '512MiB', timeoutSeconds: 60, maxInstances: 5 });

const SECRETS = ['JWT_SECRET', 'SMTP_PASS', 'VAPID_PRIVATE_KEY', 'WHATSAPP_TOKEN'];

export const api = onRequest({ secrets: SECRETS }, app);

export const recordatoris = onSchedule({ schedule: 'every 30 minutes', timeZone: 'Europe/Madrid', secrets: SECRETS }, async () => {
  await init();
  const sent = await runReminders();
  if (sent.length) console.log('Recordatoris enviats:', JSON.stringify(sent));
});
