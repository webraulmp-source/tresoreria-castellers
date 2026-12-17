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

// 5 minuts: prou perquè un avís a tota la colla (correu + push) acabi encara que el servidor de correu vagi lent
setGlobalOptions({ region: 'europe-west1', memory: '512MiB', timeoutSeconds: 300, maxInstances: 5 });

const SECRETS = ['JWT_SECRET', 'SMTP_PASS', 'VAPID_PRIVATE_KEY', 'WHATSAPP_TOKEN'];

// Instàncies sempre enceses (opcional, API_MIN_INSTANCES a server/.env): eviten l'arrencada en fred de 2-5 s
// quan ningú ha fet servir l'app en una estona. Cada instància té un cost mensual petit a Google Cloud.
export const api = onRequest({ secrets: SECRETS, minInstances: Math.max(0, Number(process.env.API_MIN_INSTANCES) || 0) }, app);

export const recordatoris = onSchedule({ schedule: 'every 30 minutes', timeZone: 'Europe/Madrid', secrets: SECRETS }, async () => {
  await init();
  const sent = await runReminders();
  if (sent.length) console.log('Recordatoris enviats:', JSON.stringify(sent));
});
