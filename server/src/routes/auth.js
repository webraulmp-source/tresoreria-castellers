import { Router } from 'express';
import { db, getSetting } from '../db.js';
import { config } from '../config.js';
import { hashPassword, checkPassword, signSession, setSessionCookie, clearSessionCookie, publicMember, requireAuth } from '../auth.js';
import { token, isEmail, nowIso } from '../util.js';
import { sendMail, textToHtml } from '../services/mail.js';
import { channelStatus } from '../services/notify.js';

export const authRouter = Router();

/** Estat inicial: cal crear el primer administrador? */
authRouter.get('/status', (req, res) => {
  const n = db.prepare('SELECT COUNT(*) AS n FROM members WHERE rol = ? AND password_hash IS NOT NULL').get('admin').n;
  res.json({ needsSetup: n === 0, colla: getSetting('nom_colla'), color: getSetting('color_primari'), channels: channelStatus(), vapidPublicKey: config.vapid.publicKey });
});

/** Primer administrador (només si no n'hi ha cap) */
authRouter.post('/setup', (req, res) => {
  const n = db.prepare('SELECT COUNT(*) AS n FROM members WHERE rol = ? AND password_hash IS NOT NULL').get('admin').n;
  if (n > 0) return res.status(400).json({ error: 'L\'aplicació ja està configurada' });
  const { nom, cognoms = '', email, password } = req.body || {};
  if (!nom || !isEmail(email) || !password || password.length < 8) return res.status(400).json({ error: 'Nom, correu vàlid i contrasenya de mínim 8 caràcters' });
  const existing = db.prepare('SELECT id FROM members WHERE email = ?').get(email.toLowerCase());
  let id;
  if (existing) {
    db.prepare("UPDATE members SET rol = 'admin', password_hash = ?, actiu = 1, updated_at = datetime('now') WHERE id = ?").run(hashPassword(password), existing.id);
    id = existing.id;
  } else {
    id = db.prepare(`INSERT INTO members(nom, cognoms, email, password_hash, rol, cal_token, data_alta) VALUES (?, ?, ?, ?, 'admin', ?, date('now'))`)
      .run(nom, cognoms, email.toLowerCase(), hashPassword(password), token()).lastInsertRowid;
  }
  const m = db.prepare('SELECT * FROM members WHERE id = ?').get(id);
  setSessionCookie(res, signSession(m));
  res.json({ user: publicMember(m) });
});

authRouter.post('/login', (req, res) => {
  const { email, password } = req.body || {};
  const m = db.prepare('SELECT * FROM members WHERE lower(email) = lower(?)').get(String(email || '').trim());
  if (!m || !checkPassword(String(password || ''), m.password_hash)) return res.status(401).json({ error: 'Correu o contrasenya incorrectes' });
  if (!m.actiu) return res.status(403).json({ error: 'Aquest compte està donat de baixa' });
  setSessionCookie(res, signSession(m));
  res.json({ user: publicMember(m), token: signSession(m) });
});

authRouter.post('/logout', (req, res) => { clearSessionCookie(res); res.json({ ok: true }); });

authRouter.get('/me', (req, res) => {
  if (!req.user) return res.json({ user: null });
  res.json({ user: publicMember(req.user) });
});

authRouter.post('/change-password', requireAuth, (req, res) => {
  const { current, password } = req.body || {};
  if (req.user.password_hash && !checkPassword(String(current || ''), req.user.password_hash)) return res.status(400).json({ error: 'La contrasenya actual no és correcta' });
  if (!password || password.length < 8) return res.status(400).json({ error: 'La contrasenya ha de tenir mínim 8 caràcters' });
  db.prepare("UPDATE members SET password_hash = ?, updated_at = datetime('now') WHERE id = ?").run(hashPassword(password), req.user.id);
  res.json({ ok: true });
});

/** Invitació: comprovar token i establir contrasenya */
authRouter.get('/invite/:token', (req, res) => {
  const m = db.prepare('SELECT * FROM members WHERE invite_token = ? AND actiu = 1').get(req.params.token);
  if (!m) return res.status(404).json({ error: 'Invitació no vàlida o caducada' });
  res.json({ nom: m.nom, email: m.email, colla: getSetting('nom_colla') });
});
authRouter.post('/invite/:token', (req, res) => {
  const m = db.prepare('SELECT * FROM members WHERE invite_token = ? AND actiu = 1').get(req.params.token);
  if (!m) return res.status(404).json({ error: 'Invitació no vàlida o caducada' });
  const { password } = req.body || {};
  if (!password || password.length < 8) return res.status(400).json({ error: 'La contrasenya ha de tenir mínim 8 caràcters' });
  db.prepare("UPDATE members SET password_hash = ?, invite_token = NULL, updated_at = datetime('now') WHERE id = ?").run(hashPassword(password), m.id);
  const fresh = db.prepare('SELECT * FROM members WHERE id = ?').get(m.id);
  setSessionCookie(res, signSession(fresh));
  res.json({ user: publicMember(fresh) });
});

/** Recuperació de contrasenya */
authRouter.post('/forgot', async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const m = db.prepare('SELECT * FROM members WHERE lower(email) = ? AND actiu = 1').get(email);
  if (m) {
    const t = token();
    const exp = new Date(Date.now() + 2 * 3600 * 1000).toISOString();
    db.prepare('UPDATE members SET reset_token = ?, reset_expires = ? WHERE id = ?').run(t, exp, m.id);
    const url = `${config.appUrl}/recupera/${t}`;
    const colla = getSetting('nom_colla');
    const text = `Hola ${m.nom},\n\nHem rebut una petició per restablir la contrasenya del teu compte a l'aplicació de ${colla}. Fes clic a l'enllaç següent (vàlid durant 2 hores):\n\n${url}\n\nSi no ho has demanat tu, ignora aquest correu.`;
    try {
      await sendMail({ to: m.email, subject: `[${colla}] Restablir la contrasenya`, text, html: textToHtml(text, { title: 'Restablir la contrasenya', url, urlLabel: 'Nova contrasenya', colla }) });
    } catch (e) { console.error('[forgot]', e.message); }
  }
  res.json({ ok: true, message: 'Si el correu existeix, hi rebràs un enllaç per restablir la contrasenya.' });
});
authRouter.get('/reset/:token', (req, res) => {
  const m = db.prepare('SELECT id, nom FROM members WHERE reset_token = ? AND reset_expires > ?').get(req.params.token, nowIso());
  if (!m) return res.status(404).json({ error: 'Enllaç no vàlid o caducat' });
  res.json({ nom: m.nom });
});
authRouter.post('/reset/:token', (req, res) => {
  const m = db.prepare('SELECT * FROM members WHERE reset_token = ? AND reset_expires > ?').get(req.params.token, nowIso());
  if (!m) return res.status(404).json({ error: 'Enllaç no vàlid o caducat' });
  const { password } = req.body || {};
  if (!password || password.length < 8) return res.status(400).json({ error: 'La contrasenya ha de tenir mínim 8 caràcters' });
  db.prepare("UPDATE members SET password_hash = ?, reset_token = NULL, reset_expires = NULL, updated_at = datetime('now') WHERE id = ?").run(hashPassword(password), m.id);
  const fresh = db.prepare('SELECT * FROM members WHERE id = ?').get(m.id);
  setSessionCookie(res, signSession(fresh));
  res.json({ user: publicMember(fresh) });
});
