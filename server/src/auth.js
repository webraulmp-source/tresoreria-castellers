import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { memberById } from './data.js';
import { config } from './config.js';

export const ROLES = ['admin', 'junta', 'tecnica', 'casteller'];
// Firebase Hosting només deixa passar la galeta «__session» cap a les Cloud Functions
const COOKIE = '__session';

export function hashPassword(pw) { return bcrypt.hashSync(pw, 10); }
export function checkPassword(pw, hash) { return !!hash && bcrypt.compareSync(pw, hash); }

export function signSession(member) {
  return jwt.sign({ sub: member.id, rol: member.rol }, config.jwtSecret, { expiresIn: '90d' });
}

export function setSessionCookie(res, token) {
  res.cookie(COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isProd && config.appUrl.startsWith('https'),
    maxAge: 90 * 24 * 3600 * 1000,
    path: '/',
  });
}
export function clearSessionCookie(res) { res.clearCookie(COOKIE, { path: '/' }); }

export function publicMember(m) {
  if (!m) return null;
  const { password_hash, invite_token, reset_token, reset_expires, ...rest } = m;
  rest.posicions_pinya = safeJson(rest.posicions_pinya, []);
  rest.notif_prefs = safeJson(rest.notif_prefs, {});
  return rest;
}
export function safeJson(s, def) { try { return s ? JSON.parse(s) : def; } catch { return def; } }

/** Afegeix req.user si hi ha sessió vàlida (no bloqueja). */
export async function attachUser(req, _res, next) {
  const token = req.cookies?.[COOKIE] || bearer(req);
  if (token) {
    try {
      const payload = jwt.verify(token, config.jwtSecret);
      const m = await memberById(payload.sub);
      if (m && m.actiu) req.user = m;
    } catch { /* sessió invàlida */ }
  }
  next();
}
function bearer(req) {
  const h = req.headers.authorization || '';
  return h.startsWith('Bearer ') ? h.slice(7) : null;
}

export function requireAuth(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Cal iniciar sessió' });
  next();
}

/** requireRole('admin','junta') */
export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Cal iniciar sessió' });
    if (!roles.includes(req.user.rol)) return res.status(403).json({ error: 'No tens permisos per fer això' });
    next();
  };
}

export const isStaff = (u) => u && ['admin', 'junta', 'tecnica'].includes(u.rol);
export const isAdmin = (u) => u && u.rol === 'admin';
export const canManageMembers = (u) => u && ['admin', 'junta'].includes(u.rol);
export const canManageEvents = (u) => u && ['admin', 'junta', 'tecnica'].includes(u.rol);
export const canManagePinyes = (u) => u && ['admin', 'tecnica'].includes(u.rol);
