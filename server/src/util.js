import crypto from 'node:crypto';

export const token = (n = 24) => crypto.randomBytes(n).toString('base64url');
export const nowIso = () => new Date().toISOString();
export const todayStr = () => localDate(new Date());

/** Data local YYYY-MM-DD */
export function localDate(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
export function addDays(dateStr, n) {
  const d = new Date(dateStr + 'T12:00:00');
  d.setDate(d.getDate() + n);
  return localDate(d);
}
const DIES = ['diumenge', 'dilluns', 'dimarts', 'dimecres', 'dijous', 'divendres', 'dissabte'];
const MESOS = ['gener', 'febrer', 'març', 'abril', 'maig', 'juny', 'juliol', 'agost', 'setembre', 'octubre', 'novembre', 'desembre'];
export function fmtDataLlarga(dateStr) {
  const d = new Date(dateStr + 'T12:00:00');
  const mes = MESOS[d.getMonth()];
  return `${DIES[d.getDay()]} ${d.getDate()} ${/^[aeiou]/.test(mes) ? "d'" : 'de '}${mes} de ${d.getFullYear()}`;
}
export function fmtData(dateStr) {
  const [y, m, d] = dateStr.split('-');
  return `${d}/${m}/${y}`;
}

export function pick(obj, keys) {
  const out = {};
  for (const k of keys) if (obj[k] !== undefined) out[k] = obj[k];
  return out;
}
export const bool = (v) => (v === true || v === 1 || v === '1' || v === 'true') ? 1 : 0;
export const str = (v) => (v === null || v === undefined) ? '' : String(v).trim();
export const intOrNull = (v) => (v === '' || v === null || v === undefined || Number.isNaN(Number(v))) ? null : Math.round(Number(v));
export function isEmail(s) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(s || '')); }
export function normPhone(s) {
  const digits = String(s || '').replace(/[^\d+]/g, '');
  if (!digits) return '';
  if (digits.startsWith('+')) return digits;
  if (digits.length === 9) return '+34' + digits;
  return '+' + digits;
}

/** Nom per mostrar: malnom si en té, si no nom + cognoms */
export function nomMostrar(m) {
  if (!m) return '';
  if (m.malnom) return m.malnom;
  return `${m.nom} ${m.cognoms}`.trim();
}
export function nomComplet(m) {
  return `${m.nom} ${m.cognoms}`.trim() + (m.malnom ? ` «${m.malnom}»` : '');
}
/** Hash d'un token (invitació, restabliment): a la base de dades només es desa el hash, mai el token */
export function hashToken(t) { return crypto.createHash('sha256').update(String(t || '')).digest('hex'); }
