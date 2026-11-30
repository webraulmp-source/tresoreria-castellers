import { Router } from 'express';
import { db } from '../db.js';
import { config } from '../config.js';
import { requireAuth } from '../auth.js';
import { buildCalendar } from '../services/ics.js';
import { token } from '../util.js';

export const calendarRouter = Router();

/** Enllaços de subscripció del membre (requereix sessió) */
calendarRouter.get('/links', requireAuth, (req, res) => {
  let t = req.user.cal_token;
  if (!t) { t = token(); db.prepare('UPDATE members SET cal_token = ? WHERE id = ?').run(t, req.user.id); }
  const https = `${config.appUrl}/api/cal/${t}/colla.ics`;
  const webcal = https.replace(/^https?:\/\//, 'webcal://');
  res.json({
    ics: https,
    webcal,
    google: `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`,
    outlook: `https://outlook.live.com/calendar/0/addfromweb?url=${encodeURIComponent(https)}&name=${encodeURIComponent('Colla')}`,
  });
});
calendarRouter.post('/links/regenera', requireAuth, (req, res) => {
  db.prepare('UPDATE members SET cal_token = ? WHERE id = ?').run(token(), req.user.id);
  res.json({ ok: true });
});

/** Feed iCal personal: públic per token (Google Calendar / iPhone / Outlook hi accedeixen sense sessió) */
calendarRouter.get('/:token/colla.ics', (req, res) => {
  const m = db.prepare('SELECT * FROM members WHERE cal_token = ? AND actiu = 1').get(req.params.token);
  if (!m) return res.status(404).type('text/plain').send('Calendari no trobat');
  const events = db.prepare("SELECT * FROM events WHERE visible = 1 AND data >= date('now', '-60 days') ORDER BY data").all();
  const att = new Map(db.prepare('SELECT event_id, resposta FROM attendance WHERE member_id = ?').all(m.id).map((r) => [r.event_id, r.resposta]));
  const pos = db.prepare(`SELECT c.event_id, c.nom AS castell, p.nom AS posicio FROM pinya_positions p JOIN castells c ON c.id = p.castell_id WHERE p.member_id = ?`).all(m.id);
  const posByEv = new Map();
  for (const p of pos) { if (!posByEv.has(p.event_id)) posByEv.set(p.event_id, []); posByEv.get(p.event_id).push(`${p.castell}: ${p.posicio}`); }
  const ics = buildCalendar(events, { extraFor: (ev) => ({ estat: att.get(ev.id), posicions: posByEv.get(ev.id) || [] }) });
  res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache');
  res.send(ics);
});
