import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { memberById } from './data.js';
import { permisosDe } from './permissions.js';
import { config, enProduccio, jwtInsegur } from './config.js';

export const ROLES = ['admin', 'junta', 'tecnica', 'casteller']; // rols de sèrie; els configurats es llegeixen de permissions.js
// Firebase Hosting només deixa passar la galeta «__session» cap a les Cloud Functions
const COOKIE = '__session';

export function hashPassword(pw) { return bcrypt.hash(pw, 10); }
// Hash fictici: quan el correu no existeix es compara igualment, perquè el temps de resposta no delati qui és membre
const HASH_FICTICI = bcrypt.hashSync('contrasenya-que-no-existeix', 10);
export async function checkPassword(pw, hash) { const ok = await bcrypt.compare(String(pw || ''), hash || HASH_FICTICI); return !!hash && ok; }
/** Contrasenya acceptable: mínim 8 caràcters i no de les més habituals */
const MASSA_FACILS = new Set(['12345678', '123456789', '1234567890', 'password', 'contrasenya', 'qwertyui', '11111111', '00000000', 'abcd1234', 'castellers', 'capgirats']);
export function contrasenyaFeble(pw) {
  const p = String(pw || '');
  if (p.length < 8) return 'La contrasenya ha de tenir mínim 8 caràcters';
  if (MASSA_FACILS.has(p.toLowerCase()) || /^(.)\1+$/.test(p)) return 'Aquesta contrasenya és massa fàcil d\'endevinar';
  return null;
}

/** Clau per signar les sessions: en producció, mai una d'exemple */
function clau() {
  if (enProduccio() && jwtInsegur()) throw Object.assign(new Error('JWT_SECRET no està configurat al servidor'), { status: 500 });
  return config.jwtSecret;
}
const SESSIO_DIES = 30;
/** La sessió porta la versió de sessions del membre: en canviar la contrasenya o tancar-les totes, les anteriors deixen de valer */
export function signSession(member) {
  return jwt.sign({ sub: member.id, sv: member.session_ver || 0 }, clau(), { expiresIn: `${SESSIO_DIES}d`, algorithm: 'HS256' });
}
/** Sessió de «veure com a»: l'administració veu l'app com un altre membre, només en lectura, 4 hores */
export function signImpersonation(admin, target) {
  return jwt.sign({ sub: target.id, per: admin.id, psv: admin.session_ver || 0, lectura: true }, clau(), { expiresIn: '4h', algorithm: 'HS256' });
}

export function setSessionCookie(res, token) {
  res.cookie(COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.appUrl.startsWith('https'),
    maxAge: SESSIO_DIES * 24 * 3600 * 1000,
    path: '/',
  });
}
export function clearSessionCookie(res) { res.clearCookie(COOKIE, { path: '/' }); }

/** Camps interns que no surten mai per l'API (ni al mateix membre) */
const CAMPS_INTERNS = ['password_hash', 'invite_token', 'invite_hash', 'invite_expires', 'reset_token', 'reset_hash', 'reset_expires', 'permisos', 'session_ver', 'cal_token', 'google_sub'];
export function publicMember(m) {
  if (!m) return null;
  const rest = { ...m };
  for (const k of CAMPS_INTERNS) delete rest[k];
  rest.posicions_pinya = safeJson(rest.posicions_pinya, []);
  rest.notif_prefs = safeJson(rest.notif_prefs, {});
  return rest;
}
export function safeJson(s, def) { try { return s ? JSON.parse(s) : def; } catch { return def; } }

/** Afegeix req.user si hi ha sessió vàlida (no bloqueja). */
export async function attachUser(req, res, next) {
  const token = req.cookies?.[COOKIE];
  if (token) {
    try {
      const payload = jwt.verify(token, clau(), { algorithms: ['HS256'] });
      const m = await memberById(payload.sub);
      if (m && m.actiu && !m.bloquejat) {
        if (payload.per) {
          // Suplantació: cal que qui la fa continuï sent administració activa i no hagi tancat les seves sessions
          const admin = await memberById(payload.per);
          if (admin && admin.actiu && !admin.bloquejat && admin.rol === 'admin' && (payload.psv || 0) === (admin.session_ver || 0)) {
            req.user = m; req.user.permisos = await permisosDe(m.rol);
            req.user.suplantat_per = { id: admin.id, nom: `${admin.nom} ${admin.cognoms || ''}`.trim() }; req.nomesLectura = true;
          }
        } else if ((payload.sv || 0) === (m.session_ver || 0)) {
          req.user = m; req.user.permisos = await permisosDe(m.rol);
          // Sessió lliscant: si fa més d'un dia que es va emetre, se'n dona una de nova (30 dies més)
          if (payload.iat && Date.now() / 1000 - payload.iat > 24 * 3600) setSessionCookie(res, signSession(m));
        }
      }
    } catch (e) { if (e.status === 500) return next(e); /* sessió invàlida o caducada */ }
  }
  next();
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
