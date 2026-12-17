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
import { ensureBuiltinTemplates } from './services/pinyaTemplates.js';

/** Preparació inicial (plantilles integrades); es fa un sol cop per procés */
let ready = null;
export const init = () => (ready ||= ensureBuiltinTemplates());

export const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(express.json({ limit: '2mb' }));
app.use(cookieParser());
app.use((req, res, next) => { init().then(() => next(), next); });
app.use(attachUser);
app.use(bloquejaLectura);
app.use('/api', auditoria);

app.get('/api/health', (_req, res) => res.json({ ok: true }));
app.use('/api/auth', authRouter);
app.use('/api/membres', membersRouter);
app.use('/api/esdeveniments', eventsRouter);
app.use('/api/notificacions', notificationsRouter);
app.use('/api/cal', calendarRouter);
app.use('/api/admin', adminRouter);
app.use('/api/trams', tramsRouter);
app.use('/api/grups', grupsRouter);
app.use('/api/suggeriments', suggerimentsRouter);
app.use('/api/patrocinadors', patrocinadorsRouter);
app.use('/api/troncs', troncsRouter);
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
