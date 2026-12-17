import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { memberById } from './data.js';
import { permisosDe } from './permissions.js';
import { config } from './config.js';

export const ROLES = ['admin', 'junta', 'tecnica', 'casteller']; // rols de sèrie; els configurats es llegeixen de permissions.js
// Firebase Hosting només deixa passar la galeta «__session» cap a les Cloud Functions
const COOKIE = '__session';

export function hashPassword(pw) { return bcrypt.hashSync(pw, 10); }
export function checkPassword(pw, hash) { return !!hash && bcrypt.compareSync(pw, hash); }

export function signSession(member) {
  return jwt.sign({ sub: member.id, rol: member.rol }, config.jwtSecret, { expiresIn: '90d' });
}
/** Sessió de «veure com a»: l'administració veu l'app com un altre membre, només en lectura, 4 hores */
export function signImpersonation(admin, target) {
  return jwt.sign({ sub: target.id, rol: target.rol, per: admin.id, lectura: true }, config.jwtSecret, { expiresIn: '4h' });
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
  const { password_hash, invite_token, reset_token, reset_expires, permisos, ...rest } = m;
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
      if (m && m.actiu && !m.bloquejat) {
        req.user = m; req.user.permisos = await permisosDe(m.rol);
        if (payload.per) {
          // Suplantació: cal que qui la fa continuï sent administració activa; si no, la sessió no val
          const admin = await memberById(payload.per);
          if (!admin || !admin.actiu || admin.rol !== 'admin') { req.user = null; }
          else { req.user.suplantat_per = { id: admin.id, nom: `${admin.nom} ${admin.cognoms || ''}`.trim() }; req.nomesLectura = true; }
        }
      }
    } catch { /* sessió invàlida */ }
  }
  next();
}
function bearer(req) {
  const h = req.headers.authorization || '';
  return h.startsWith('Bearer ') ? h.slice(7) : null;
}

/** En mode «veure com a» no es pot canviar res: només lectures, i sortir-ne */
export function bloquejaLectura(req, res, next) {
  if (!req.nomesLectura || ['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (/^\/api\/auth\/(suplanta\/fi|logout)$/.test(req.originalUrl.split('?')[0])) return next();
  return res.status(403).json({ error: `Mode de prova: estàs veient l'app com a ${req.user.nom} i no es pot canviar res`, nomes_lectura: true });
}
export function requireAuth(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Cal iniciar sessió' });
  next();
}

/** L'usuari té el permís? L'administrador els té tots. */
export const can = (u, perm) => !!u && (u.rol === 'admin' || (u.permisos instanceof Set ? u.permisos.has(perm) : false));
/** requirePerm('gestionar_activitats') — o diversos: en cal un qualsevol */
export function requirePerm(...perms) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Cal iniciar sessió' });
    if (!perms.some((p) => can(req.user, p))) return res.status(403).json({ error: 'No tens permisos per fer això' });
    next();
  };
}
export const requireAdmin = (req, res, next) => {
  if (!req.user) return res.status(401).json({ error: 'Cal iniciar sessió' });
  if (req.user.rol !== 'admin') return res.status(403).json({ error: 'Només l\'administració pot fer això' });
  next();
};
export const isAdmin = (u) => u && u.rol === 'admin';
export const canManageMembers = (u) => can(u, 'gestionar_membres');
export const canManageEvents = (u) => can(u, 'gestionar_activitats');
export const canManagePinyes = (u) => can(u, 'gestionar_pinyes');
/** Veu qui va al tronc i les mides de tothom: amb el permís, o perquè prepara les pinyes o gestiona les dades de tècnica */
export const canSeeTronc = (u) => can(u, 'veure_tronc') || can(u, 'gestionar_pinyes') || can(u, 'assignar_posicions');
/** Posicions que només veu qui pot veure el tronc: tronc, pom de dalt, canta i el baix de l'agulla (mateix criteri que l'app) */
export const esPosicioTronc = (p) => ['tronc', 'canalla', 'canta'].includes(p.grup) || (p.grup === 'baixos' && p.rengla === 'agulla');
/** Pot veure el directori de membres: amb el permís, o perquè ho necessita per gestionar (pinyes, activitats, missatges…) */
export const canSeeMembers = (u) => ['veure_membres', 'gestionar_membres', 'gestionar_pinyes', 'gestionar_activitats', 'enviar_missatges', 'assignar_posicions'].some((p) => can(u, p));
/** Gent «de gestió»: qui té algun permís de gestió */
export const isStaff = (u) => canManageEvents(u) || canManagePinyes(u) || canManageMembers(u);
