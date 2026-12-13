/** Client HTTP mínim per a l'API */
async function request(method, path, body) {
  const res = await fetch(`/api${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    credentials: 'same-origin',
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = { error: text }; }
  if (!res.ok) {
    const err = new Error(data?.error || `Error ${res.status}`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}
export const api = {
  get: (p) => request('GET', p),
  post: (p, b = {}) => request('POST', p, b),
  put: (p, b = {}) => request('PUT', p, b),
  del: (p) => request('DELETE', p),
};

export const TIPUS = {
  assaig: { label: 'Assaig', color: '#4b7d3a' },
  actuacio: { label: 'Actuació', color: '#2d7a9a' },
  diada: { label: 'Diada', color: '#8B1C23' },
  collaboracio: { label: 'Col·laboració', color: '#c97d20' },
  reunio: { label: 'Reunió', color: '#5b5f97' },
  social: { label: 'Acte social', color: '#7c3aed' },
  altres: { label: 'Altres', color: '#666' },
};
export const ROLS = { admin: 'Administrador/a', junta: 'Junta', tecnica: 'Tècnica', casteller: 'Casteller/a' };
/** Nom d'un rol segons la configuració (status.rols) o el de sèrie */
export const nomRol = (rols, id) => (rols || []).find((r) => r.id === id)?.nom || ROLS[id] || id;
export const POSICIONS_TRONC = ['', 'baix', 'segon', 'terç', 'quart', 'quint', 'dosos', 'acotxador', 'enxaneta'];
export const POSICIONS_PINYA = ['baix', 'crossa', 'contrafort', 'agulla', 'lateral', 'vent', 'mans', 'tap', 'folre', 'manilles'];
export const TALLES = ['', 'XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL', 'Infantil 6', 'Infantil 8', 'Infantil 10', 'Infantil 12', 'Infantil 14'];

const DIES = ['diumenge', 'dilluns', 'dimarts', 'dimecres', 'dijous', 'divendres', 'dissabte'];
export const DIES_CURT = ['dg', 'dl', 'dt', 'dc', 'dj', 'dv', 'ds'];
export const MESOS = ['gener', 'febrer', 'març', 'abril', 'maig', 'juny', 'juliol', 'agost', 'setembre', 'octubre', 'novembre', 'desembre'];
export function parseDate(s) { return new Date(s + 'T12:00:00'); }
export function fmtLong(s) {
  if (!s) return '';
  const d = parseDate(s); const mes = MESOS[d.getMonth()];
  return `${DIES[d.getDay()]} ${d.getDate()} ${/^[aeiou]/.test(mes) ? "d'" : 'de '}${mes}`;
}
export function cap(s) { return s ? s[0].toUpperCase() + s.slice(1) : ''; }
export function fmtShort(s) { if (!s) return ''; const [y, m, d] = s.split('-'); return `${d}/${m}/${y}`; }
export function fmtDateTime(s) { if (!s) return ''; const d = new Date(s.includes('T') ? s : s.replace(' ', 'T') + 'Z'); return d.toLocaleString('ca-ES', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); }
export function todayStr() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
export function initials(n) { return String(n || '?').split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase(); }

/** Tipus de posició a partir del nom, i color associat (per al diagrama de la pinya) */
export const TIPUS_POSICIO = [
  ['baix', 'Baixos', '#6B1C23'],
  ['agulla', 'Agulla', '#b8860b'],
  ['crossa', 'Crosses', '#1565c0'],
  ['contrafort', 'Contraforts', '#2e7d32'],
  ['lateral', 'Laterals', '#00838f'],
  ['vent', 'Vents', '#6a1b9a'],
  ['primeres mans', 'Primeres mans', '#ef6c00'],
  ['segones mans', 'Segones mans', '#f9a825'],
  ['mans', 'Mans', '#ef6c00'],
  ['tap', 'Taps', '#5d4037'],
  ['folre', 'Folre', '#455a64'],
  ['manilles', 'Manilles', '#37474f'],
];
export function tipusPosicio(p) {
  if (p.grup === 'baixos') return TIPUS_POSICIO[0];
  const n = String(p.nom || '').toLowerCase();
  if (p.grup === 'folre') return TIPUS_POSICIO.find((t) => t[0] === 'folre');
  if (p.grup === 'manilles') return TIPUS_POSICIO.find((t) => t[0] === 'manilles');
  return TIPUS_POSICIO.find((t) => n.startsWith(t[0])) || ['altres', 'Altres', '#757575'];
}
/** Alçada «útil» per a la pinya: espatlla si en té, si no la completa */
export function fmtAlcada(m) {
  if (!m) return '';
  if (m.alcada_espatlla_cm) return `${m.alcada_espatlla_cm}`;
  if (m.alcada_cm) return `${m.alcada_cm}*`;
  return '';
}
