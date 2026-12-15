/**
 * Operacions geomètriques sobre caselles de pinya (coordenades 0..100, gir en graus).
 * Totes reben la llista de caselles i el conjunt d'ids seleccionats, i retornen una llista nova.
 */
const r1 = (v) => +(+v).toFixed(1);
const clamp = (v) => Math.max(0, Math.min(100, v));
const deg = (rad) => (rad * 180) / Math.PI;
const normRot = (d) => +((((d % 360) + 360) % 360).toFixed(0));

/** Arrodoneix a la graella (pas en unitats del diagrama) */
export const aGraella = (v, pas = 2.5) => r1(Math.round(v / pas) * pas);

/** Alinea: 'h' → mateixa alçada (y mitjana); 'v' → mateixa columna (x mitjana) */
export function alinea(cells, ids, eix) {
  const sel = cells.filter((c) => ids.has(c.id)); if (sel.length < 2) return cells;
  const k = eix === 'h' ? 'y' : 'x';
  const m = r1(sel.reduce((a, c) => a + c[k], 0) / sel.length);
  return cells.map((c) => (ids.has(c.id) ? { ...c, [k]: m } : c));
}

/** Distribueix a la mateixa distància entre la primera i l'última, en horitzontal ('h') o vertical ('v') */
export function distribueix(cells, ids, eix) {
  const k = eix === 'h' ? 'x' : 'y';
  const sel = cells.filter((c) => ids.has(c.id)).sort((a, b) => a[k] - b[k]); if (sel.length < 3) return cells;
  const a = sel[0][k], b = sel[sel.length - 1][k];
  const nou = new Map(sel.map((c, i) => [c.id, r1(a + ((b - a) * i) / (sel.length - 1))]));
  return cells.map((c) => (nou.has(c.id) ? { ...c, [k]: nou.get(c.id) } : c));
}

/** Posa les caselles en línia recta entre les dues més allunyades, a la mateixa distància (serveix per a rengles inclinades) */
export function enRecta(cells, ids) {
  const sel = cells.filter((c) => ids.has(c.id)); if (sel.length < 3) return cells;
  let A = sel[0], B = sel[1], best = -1;
  for (const p of sel) for (const q of sel) { const d = (p.x - q.x) ** 2 + (p.y - q.y) ** 2; if (d > best) { best = d; A = p; B = q; } }
  const dx = B.x - A.x, dy = B.y - A.y, L2 = dx * dx + dy * dy || 1;
  const ordre = [...sel].sort((p, q) => ((p.x - A.x) * dx + (p.y - A.y) * dy) / L2 - ((q.x - A.x) * dx + (q.y - A.y) * dy) / L2);
  const nou = new Map(ordre.map((c, i) => { const t = i / (ordre.length - 1); return [c.id, { x: r1(A.x + dx * t), y: r1(A.y + dy * t) }]; }));
  return cells.map((c) => (nou.has(c.id) ? { ...c, ...nou.get(c.id) } : c));
}

/** Gira el grup sencer al voltant del seu centre (les caselles giren amb ell) */
export function giraGrup(cells, ids, graus) {
  const sel = cells.filter((c) => ids.has(c.id)); if (!sel.length) return cells;
  const cx = sel.reduce((a, c) => a + c.x, 0) / sel.length, cy = sel.reduce((a, c) => a + c.y, 0) / sel.length;
  const t = (graus * Math.PI) / 180, cos = Math.cos(t), sin = Math.sin(t);
  return cells.map((c) => {
    if (!ids.has(c.id)) return c;
    const x = c.x - cx, y = c.y - cy;
    return { ...c, x: r1(clamp(cx + x * cos - y * sin)), y: r1(clamp(cy + x * sin + y * cos)), rot: normRot((c.rot || 0) + graus) };
  });
}

/** Rengles de la plantilla en l'ordre dels baixos, amb el seu angle respecte al centre dels baixos */
export function rengles(cells) {
  const baixos = cells.filter((c) => c.grup === 'baixos' && c.rengla && !['pilar', 'agulla'].includes(c.rengla));
  if (baixos.length < 2) return null;
  const cx = baixos.reduce((a, c) => a + c.x, 0) / baixos.length, cy = baixos.reduce((a, c) => a + c.y, 0) / baixos.length;
  return { cx, cy, llista: baixos.map((b) => ({ nom: b.rengla, ang: Math.atan2(b.y - cy, b.x - cx) })) };
}

const escRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Rengla «principal» d'una casella: la mateixa, o la primera d'un buit entre rengles («1-2» → «1») */
const renglaDe = (r) => String(r || '').split('-')[0];
/** Nom sense la referència a la rengla, per trobar la casella equivalent a les altres rengles */
export function nomBase(c) {
  const r = String(c.rengla || '');
  const nom = String(c.nom || '');
  // Noms nous: «Lateral 2 D (rengla 1)», «Tap 1 (1-2)»
  if (/\((rengla [^)]*|[^)]*-[^)]*)\)\s*$/i.test(nom)) return nom.replace(/\s*\((rengla [^)]*|[^)]*-[^)]*)\)\s*$/i, '').trim();
  // Noms antics: «Crossa dreta 1», «Primeres mans 1 A», «Lateral 1-2 A»
  return nom.replace(new RegExp(`\\s+${escRe(r)}(\\s+[A-Z])?$`), (m, lletra) => lletra || '').trim();
}
function nomPerRengla(c, de, a, buitDesti) {
  const nom = String(c.nom || '');
  if (/\(rengla [^)]*\)/i.test(nom)) return nom.replace(/\(rengla [^)]*\)/i, `(rengla ${a})`);
  if (buitDesti && /\([^)]*-[^)]*\)/.test(nom)) return nom.replace(/\([^)]*-[^)]*\)/, `(${buitDesti})`);
  if (new RegExp(`\\s${escRe(c.rengla)}(\\s+[A-Z])?$`).test(nom)) return nom.replace(new RegExp(`\\s${escRe(c.rengla)}((\\s+[A-Z])?)$`), ` ${buitDesti || a}$1`);
  return `${nomBase(c)} (rengla ${a})`;
}

/**
 * Aplica la disposició de les caselles seleccionades (d'una rengla) a totes les altres rengles, girada al seu lloc.
 * Mou la casella equivalent si existeix (mateix grup i nom base) o en crea una de nova.
 * Retorna { cells, mogudes, creades } o { error }.
 */
export function aplicaATotesLesRengles(cells, ids, nouId) {
  const R = rengles(cells);
  if (!R) return { error: 'Cal una plantilla amb almenys dues rengles (amb els baixos marcats).' };
  const sel = cells.filter((c) => ids.has(c.id));
  if (!sel.length) return { error: 'Tria les caselles d\'una rengla.' };
  const origen = [...new Set(sel.map((c) => renglaDe(c.rengla)))];
  if (origen.length !== 1 || !R.llista.some((r) => r.nom === origen[0])) return { error: 'Tria caselles d\'una sola rengla (que tinguin la rengla posada).' };
  const iO = R.llista.findIndex((r) => r.nom === origen[0]);
  const N = R.llista.length;
  let out = [...cells]; let mogudes = 0, creades = 0;
  R.llista.forEach((dest, iD) => {
    if (iD === iO) return;
    const t = dest.ang - R.llista[iO].ang, cos = Math.cos(t), sin = Math.sin(t);
    for (const c of sel) {
      const esBuit = String(c.rengla).includes('-');
      const renglaDesti = esBuit ? `${dest.nom}-${R.llista[(iD + 1) % N].nom}` : dest.nom;
      const x = c.x - R.cx, y = c.y - R.cy;
      const pos = { x: r1(clamp(R.cx + x * cos - y * sin)), y: r1(clamp(R.cy + x * sin + y * cos)), rot: normRot((c.rot || 0) + deg(t)) };
      const base = nomBase(c);
      const idx = out.findIndex((o) => o.grup === c.grup && String(o.rengla) === renglaDesti && nomBase(o) === base && !ids.has(o.id));
      if (idx >= 0) { out[idx] = { ...out[idx], ...pos, mida: c.mida, etiqueta: c.etiqueta, tipus: c.tipus }; mogudes++; }
      else { out.push({ ...c, ...pos, id: nouId(), rengla: renglaDesti, nom: nomPerRengla(c, origen[0], dest.nom, esBuit ? renglaDesti : '') }); creades++; }
    }
  });
  return { cells: out, mogudes, creades };
}
