/**
 * Límit d'intents (contra endevinar contrasenyes o inundar de correus).
 * Es desa al magatzem i no en memòria, perquè a Firebase hi pot haver diverses instàncies alhora.
 * La clau és per compte (correu), no per IP: darrere de Firebase Hosting la IP no és fiable i es pot falsejar.
 */
import { store } from '../store/index.js';
import { hashToken } from '../util.js';

const COL = 'limits';
const id = (tipus, clau) => `${tipus}_${hashToken(String(clau || '').toLowerCase()).slice(0, 32)}`;

/** Quants intents queden? { bloquejat, falten_min } sense comptar-ne cap */
export async function estatLimit(tipus, clau, { max, minuts }) {
  const r = await store.get(COL, id(tipus, clau));
  if (!r || r.fins < Date.now()) return { bloquejat: false };
  return { bloquejat: r.n >= max, falten_min: Math.ceil((r.fins - Date.now()) / 60000) };
}
/** Compta un intent (fallit, o una petició de correu) */
export async function comptaIntent(tipus, clau, { minuts }) {
  const k = id(tipus, clau);
  const r = await store.get(COL, k);
  const ara = Date.now();
  if (!r || r.fins < ara) await store.set(COL, k, { n: 1, fins: ara + minuts * 60000 });
  else await store.set(COL, k, { n: r.n + 1, fins: r.fins });
}
/** Esborra el comptador (p. ex. en entrar bé) */
export async function reiniciaLimit(tipus, clau) { await store.delete(COL, id(tipus, clau)).catch(() => {}); }
