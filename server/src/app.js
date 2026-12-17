import express from 'express';
import cookieParser from 'cookie-parser';
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';
import { attachUser, bloquejaLectura } from './auth.js';
import { auditoria } from './services/auditoria.js';
import { authRouter } from './routes/auth.js';
import { membersRouter } from './routes/members.js';
import { eventsRouter } from './routes/events.js';
import { notificationsRouter } from './routes/notifications.js';
import { calendarRouter } from './routes/calendar.js';
import { adminRouter } from './routes/admin.js';
import { tramsRouter } from './routes/trams.js';
import { grupsRouter } from './routes/grups.js';
import { suggerimentsRouter } from './routes/suggeriments.js';
import { patrocinadorsRouter } from './routes/patrocinadors.js';
import { troncsRouter } from './routes/troncs.js';
import { cotxesRouter } from './routes/cotxes.js';
import { anuncisRouter } from './routes/anuncis.js';
import { autoritzacionsRouter } from './routes/autoritzacions.js';
import { llistatsRouter } from './routes/llistats.js';
import { materialRouter } from './routes/material.js';
import { sollicitudsRouter } from './routes/sollicituds.js';
import { enquestesRouter } from './routes/enquestes.js';
import { ensureBuiltinTemplates } from './services/pinyaTemplates.js';

/** Preparació inicial (plantilles integrades); es fa un sol cop per procés */
let ready = null;
export const init = () => (ready ||= ensureBuiltinTemplates());

export const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
// Capçaleres de seguretat (les mateixes que firebase.json per al hosting; aquí, per a Docker o servidor propi)
const CSP = "default-src 'self'; script-src 'self' https://accounts.google.com/gsi/client; style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self' https://accounts.google.com/gsi/; frame-src https://accounts.google.com/gsi/ https://maps.google.com https://www.google.com; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  if (req.path.startsWith('/api/')) res.setHeader('Cache-Control', 'no-store'); // dades personals: que no es desin en cap memòria cau
  else { res.setHeader('Content-Security-Policy', CSP); res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()'); res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups'); }
  next();
});
// Protecció CSRF: les peticions que canvien dades han de venir de la mateixa web (els navegadors sempre envien Origin)
const ORIGEN_APP = new URL(config.appUrl).origin;
app.use((req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method) || !req.path.startsWith('/api/')) return next();
  const origin = req.headers.origin;
  if (!origin) return next(); // clients que no són navegadors (proves, eines)
  const propis = new Set([ORIGEN_APP, `${req.protocol}://${req.get('host')}`]);
  const fwd = req.get('x-forwarded-host'); if (fwd) propis.add(`https://${fwd.split(',')[0].trim()}`);
  if (propis.has(origin)) return next();
  return res.status(403).json({ error: 'Petició no permesa des d\'una altra web' });
});
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());
app.use((req, res, next) => { init().then(() => next(), next); });
app.use(attachUser);
app.use(bloquejaLectura);
app.use('/api', auditoria);

app.get('/api/health', (_req, res) => res.json({ ok: true }));
app.use('/api/auth', authRouter);
app.use('/api/membres', membersRouter);
app.use('/api/esdeveniments/:id/cotxes', cotxesRouter);
app.use('/api/esdeveniments', eventsRouter);
app.use('/api/notificacions', notificationsRouter);
app.use('/api/cal', calendarRouter);
app.use('/api/admin', adminRouter);
app.use('/api/trams', tramsRouter);
app.use('/api/grups', grupsRouter);
app.use('/api/suggeriments', suggerimentsRouter);
app.use('/api/patrocinadors', patrocinadorsRouter);
app.use('/api/troncs', troncsRouter);
app.use('/api/anuncis', anuncisRouter);
app.use('/api/autoritzacions', autoritzacionsRouter);
app.use('/api/llistats', llistatsRouter);
app.use('/api/material', materialRouter);
app.use('/api/sollicituds', sollicitudsRouter);
app.use('/api/enquestes', enquestesRouter);
app.use('/api', (_req, res) => res.status(404).json({ error: 'Ruta no trobada' }));

// Frontend compilat (client/dist). En desenvolupament, Vite serveix el client al port 5173.
if (fs.existsSync(config.clientDist)) {
  app.use(express.static(config.clientDist, { maxAge: '1h', index: false }));
  app.get('/sw.js', (_req, res) => { res.setHeader('Cache-Control', 'no-cache'); res.sendFile(path.join(config.clientDist, 'sw.js')); });
  app.get(/^(?!\/api\/).*/, (_req, res) => { res.setHeader('Cache-Control', 'no-cache'); res.sendFile(path.join(config.clientDist, 'index.html')); });
}

// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(err.status || 500).json({ error: err.type === 'entity.parse.failed' ? 'JSON no vàlid' : 'Error intern del servidor' });
});
