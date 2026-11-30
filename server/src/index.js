import { app, init } from './app.js';
import { config } from './config.js';
import { startScheduler } from './services/scheduler.js';
import { channelStatus } from './services/notify.js';

await init();
app.listen(config.port, () => {
  const ch = channelStatus();
  console.log(`✔ App de la colla escoltant a ${config.appUrl} (port ${config.port})`);
  console.log(`  Dades: ${process.env.STORE === 'firestore' ? 'Firestore' : config.dbPath}`);
  console.log(`  Canals: correu ${ch.email ? 'actiu' : 'simulat (configura SMTP_*)'} · push ${ch.push ? 'actiu' : 'inactiu (configura VAPID_*)'} · WhatsApp ${ch.whatsapp ? 'actiu' : 'inactiu (configura WHATSAPP_*)'}`);
  startScheduler();
});
