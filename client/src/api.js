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

export const TIPUS_DEFECTE = {
  assaig: '#4b7d3a', actuacio: '#2d7a9a', diada: '#8b1c23', collaboracio: '#c97d20', reunio: '#5b5f97', social: '#7c3aed', altres: '#666666',
};
export const TIPUS = {
  assaig: { label: 'Assaig', color: TIPUS_DEFECTE.assaig },
  actuacio: { label: 'Actuació', color: TIPUS_DEFECTE.actuacio },
  diada: { label: 'Diada', color: TIPUS_DEFECTE.diada },
  collaboracio: { label: 'Col·laboració', color: TIPUS_DEFECTE.collaboracio },
  reunio: { label: 'Reunió', color: TIPUS_DEFECTE.reunio },
  social: { label: 'Acte social', color: TIPUS_DEFECTE.social },
  altres: { label: 'Altres', color: TIPUS_DEFECTE.altres },
};
/** Aplica els colors configurats per l'administració (Configuració → La colla) als tipus d'activitat */
export function aplicaColorsTipus(colors) {
  for (const k of Object.keys(TIPUS)) TIPUS[k].color = /^#[0-9a-f]{6}$/i.test(colors?.[k] || '') ? colors[k] : TIPUS_DEFECTE[k];
}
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

/**
 * Tipus de posició: [id, nom, color, etiqueta curta]. Cada casella pot dur `tipus` i `etiqueta` explícits;
 * si no (castells antics), es dedueixen del nom.
 */
export const TIPUS_POSICIO = [
  ['baix', 'Baixos', '#6B1C23', 'baix'],
  ['agulla', 'Agulla', '#b8860b', 'agulla'],
  ['crossa', 'Crosses', '#1565c0', 'crossa'],
  ['contrafort', 'Contraforts', '#2e7d32', 'contra\u00ADfort'],
  ['mans', 'Mans', '#ef6c00', 'mans'],
  ['lateral', 'Laterals', '#00838f', 'lateral'],
  ['vent', 'Vents', '#6a1b9a', 'vent'],
  ['tap', 'Taps', '#5d4037', 'tap'],
  ['folre', 'Folre', '#455a64', 'folre'],
  ['manilles', 'Manilles', '#37474f', 'manilles'],
  ['puntal', 'Puntals', '#8d6e63', 'puntal'],
  ['tronc', 'Tronc', '#6B1C23', ''],
  ['canalla', 'Pom de dalt', '#c2185b', ''],
  ['canta', 'Qui canta', '#00695c', ''],
  ['referencia', 'Referència', '#757575', ''],
  ['altres', 'Altres', '#757575', ''],
];
/** Tipus que es poden triar a l'editor per a les caselles de la pinya */
export const TIPUS_PINYA = ['baix', 'agulla', 'crossa', 'contrafort', 'mans', 'lateral', 'vent', 'tap', 'folre', 'manilles', 'puntal'];
/** Grup (pestanya) on va cada tipus */
export const GRUP_DEL_TIPUS = { baix: 'baixos', folre: 'folre', manilles: 'manilles', puntal: 'puntals', tronc: 'tronc', canalla: 'canalla', canta: 'canta', referencia: 'referencia' };
export const GRUPS_POSICIO = { pinya: 'Pinya', folre: 'Folre', manilles: 'Manilles', puntals: 'Puntals', baixos: 'Baixos', tronc: 'Tronc', canalla: 'Pom de dalt', canta: 'Qui canta', referencia: 'Referències' };
const tipusById = (k) => TIPUS_POSICIO.find((t) => t[0] === k);
export function tipusPosicio(p) {
  if (p.tipus && tipusById(p.tipus)) return tipusById(p.tipus);
  if (p.grup === 'baixos') return tipusById('baix');
  if (['folre', 'manilles', 'canalla', 'canta', 'referencia', 'tronc'].includes(p.grup)) return tipusById(p.grup);
  if (p.grup === 'puntals') return tipusById('puntal');
  const n = String(p.nom || '').toLowerCase();
  if (n.includes('mans')) return tipusById('mans');
  return TIPUS_POSICIO.find((t) => t[3] && n.startsWith(t[0])) || tipusById('altres');
}
const ordinal = (n) => (/primer|1es|1a/.test(n) ? '1a' : /segon|2es|2a/.test(n) ? '2a' : /tercer|3es|3a/.test(n) ? '3a' : /quart|4es|4a/.test(n) ? '4a' : '');
/** Etiqueta que es dibuixa a la casella (baix, crossa D, contrafort, mans 2, lateral 3 E, vent 1 D, tap…) */
export function etiquetaDe(p) {
  if (p.etiqueta) return p.etiqueta;
  const t = tipusPosicio(p);
  const n = String(p.nom || '').toLowerCase();
  const costat = / dret(a)?\b/.test(n) || / d\b/.test(n) ? ' D' : / esquerr(a|e)\b/.test(n) || / e\b/.test(n) ? ' E' : '';
  if (t[0] === 'mans') { const o = ordinal(n).replace(/a$/, ''); return `mans${o ? ` ${o}` : ''}`; }
  if (t[0] === 'folre' || t[0] === 'manilles') { const sub = n.includes('crossa') ? ' crossa' : n.includes('contrafort') ? ' contra\u00ADfort' : n.includes('mans') ? ' mans' : ''; return `${t[3]}${sub}${costat}`; }
  if (['crossa', 'lateral', 'vent'].includes(t[0])) return `${t[3]}${costat}`;
  if (t[3]) return t[3];
  return String(p.nom || '').replace(/^Enxaneta de l'agulla$/, 'Enx. agulla');
}
/** Alçada «útil» per a la pinya: espatlla si en té, si no la completa */
export function fmtAlcada(m) {
  if (!m) return '';
  if (m.alcada_espatlla_cm) return `${m.alcada_espatlla_cm}`;
  if (m.alcada_cm) return `${m.alcada_cm}*`;
  return '';
}
