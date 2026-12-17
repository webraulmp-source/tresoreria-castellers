import dotenv from 'dotenv';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
// Es llegeix el .env de l'arrel del projecte i, si n'hi ha, el de server/
dotenv.config({ path: [path.resolve(root, '..', '.env'), path.resolve(root, '.env')], quiet: true });

const dataDir = path.resolve(root, process.env.DATA_DIR || './data');
fs.mkdirSync(dataDir, { recursive: true });

export const config = {
  port: Number(process.env.PORT || 3000),
  appUrl: (process.env.APP_URL || `http://localhost:${process.env.PORT || 3000}`).replace(/\/$/, ''),
  jwtSecret: process.env.JWT_SECRET || 'dev-secret-canvia-me',
  dataDir,
  dbPath: process.env.DB_PATH || path.join(dataDir, 'colla.json'),
  clientDist: path.resolve(root, '..', 'client', 'dist'),
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT || 587),
    secure: String(process.env.SMTP_SECURE) === 'true',
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.MAIL_FROM || 'Colla Castellera <noreply@localhost>',
  },
  vapid: {
    publicKey: process.env.VAPID_PUBLIC_KEY || '',
    privateKey: process.env.VAPID_PRIVATE_KEY || '',
    subject: process.env.VAPID_SUBJECT || 'mailto:colla@localhost',
  },
  whatsapp: {
    token: process.env.WHATSAPP_TOKEN || '',
    phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID || '',
    template: process.env.WHATSAPP_TEMPLATE || '',
    templateLang: process.env.WHATSAPP_TEMPLATE_LANG || 'ca',
    apiVersion: process.env.WHATSAPP_API_VERSION || 'v23.0',
  },
  reminderHour: Number(process.env.REMINDER_HOUR ?? 19),
  googleClientId: process.env.GOOGLE_CLIENT_ID || '',
  isProd: process.env.NODE_ENV === 'production',
};

/** El Firebase CLI executa el codi en local per descobrir les funcions, sense els secrets: allà no cal avisar */
export const esAnalisiFirebase = () => !!process.env.FUNCTIONS_CONTROL_API;
/** En producció (Docker amb NODE_ENV=production o Cloud Functions) no s'accepta una clau de sessió buida o d'exemple */
export const enProduccio = () => config.isProd || !!process.env.K_SERVICE;
const CLAUS_EXEMPLE = new Set(['', 'dev-secret-canvia-me', 'canvia-aquesta-clau-secreta', 'test', 'secret', 'changeme']);
export const jwtInsegur = () => CLAUS_EXEMPLE.has(process.env.JWT_SECRET || '');
if (!esAnalisiFirebase()) {
  if (jwtInsegur()) console.warn('⚠ JWT_SECRET no definit o d\'exemple: en producció no es podrà entrar fins que el defineixis (mínim 32 caràcters aleatoris).');
  else if (String(process.env.JWT_SECRET).length < 32) console.warn('⚠ JWT_SECRET és curt: fes-ne servir un de 32 caràcters o més (p. ex. «openssl rand -base64 48»).');
}
