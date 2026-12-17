import { Router } from 'express';
import { config } from '../config.js';
import { memberBy, updateMember, listEvents, attendanceByMember, castellsOfMember } from '../data.js';
import { requireAuth } from '../auth.js';
import { buildCalendar } from '../services/ics.js';
import { token, addDays, todayStr } from '../util.js';

export const calendarRouter = Router();
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);

/** Enllaços de subscripció del membre (requereix sessió) */
calendarRouter.get('/links', requireAuth, wrap(async (req, res) => {
  let t = req.user.cal_token;
  if (!t) { t = token(); await updateMember(req.user.id, { cal_token: t }); }
  const https = `${config.appUrl}/api/cal/${t}/colla.ics`;
  const webcal = https.replace(/^https?:\/\//, 'webcal://');
  res.json({
    ics: https,
    webcal,
    google: `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`,
    outlook: `https://outlook.live.com/calendar/0/addfromweb?url=${encodeURIComponent(https)}&name=${encodeURIComponent('Colla')}`,
  });
}));
calendarRouter.post('/links/regenera', requireAuth, wrap(async (req, res) => { await updateMember(req.user.id, { cal_token: token() }); res.json({ ok: true }); }));

/** Feed iCal personal: públic per token (Google Calendar / iPhone / Outlook hi accedeixen sense sessió) */
calendarRouter.get('/:token/colla.ics', wrap(async (req, res) => {
  const m = await memberBy('cal_token', req.params.token);
  if (!m || !m.actiu || m.bloquejat) return res.status(404).type('text/plain').send('Calendari no trobat');
  const events = await listEvents({ from: addDays(todayStr(), -60), visibleOnly: true });
  const att = new Map((await attendanceByMember(m.id)).map((r) => [r.event_id, r.resposta]));
  const posByEv = new Map();
  for (const c of (await castellsOfMember(m.id)).filter((c) => c.publicat !== 0)) {
    for (const p of c.posicions) if (p.member_id === m.id) { if (!posByEv.has(c.event_id)) posByEv.set(c.event_id, []); posByEv.get(c.event_id).push(`${c.nom}: ${p.nom}`); }
  }
  for (const ev of events) for (const [inst, ids] of Object.entries(ev.musics || {})) if ((ids || []).includes(m.id)) { if (!posByEv.has(ev.id)) posByEv.set(ev.id, []); posByEv.get(ev.id).push(`Músics: ${inst}`); }
  const ics = await buildCalendar(events, { extraFor: (ev) => ({ estat: att.get(ev.id), posicions: posByEv.get(ev.id) || [] }) });
  res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
  res.setHeader('Cache-Control', 'private, no-cache');
  res.send(ics);
}));
