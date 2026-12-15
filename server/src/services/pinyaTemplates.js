import { upsertTemplate, listTemplates } from '../data.js';

const NIVELLS = ['Baix', 'Segon', 'Terç', 'Quart', 'Quint', 'Sisè', 'Setè', 'Vuitè'];
const RENGLA_NOMS = {
  1: ['única'],
  2: ['dreta', 'esquerra'],
  3: ['1', '2', '3'],
  4: ['1', '2', '3', '4'],
};

/**
 * Interpreta el nom d'un castell: '3d7', '4d8', 'p5', '2d7', '3d7a', '4d9f', '5d7'.
 * Retorna { estructura, pisos, agulla, folre, manilles } o null.
 */
export function parseCastell(nom) {
  const s = String(nom || '').trim().toLowerCase().replace(/\s+/g, '');
  let m = s.match(/^p(?:d)?(\d+)(n|f|m|fm|fn)?$/) || s.match(/^pilar(?:de)?(\d+)(n|f|m|fm)?$/);
  if (m) { const suf = m[2] || ''; return { estructura: 1, pisos: Number(m[1]), agulla: false, folre: /f/.test(suf), manilles: /m/.test(suf), neta: /n/.test(suf) }; }
  m = s.match(/^([2-5])(?:d|de)(\d+)(a|n|na|an|f|fm|fa|s|sf|net|neta|anet|aneta)?$/);
  if (m) {
    const suf = m[3] || '';
    return { estructura: Number(m[1]), pisos: Number(m[2]), agulla: /a/.test(suf) && !/^s/.test(suf), folre: /f/.test(suf), manilles: suf === 'fm', neta: /n/.test(suf) };
  }
  return null;
}

/** Tipus i etiqueta curta (la que es dibuixa a la casella) a partir del nom generat */
export function tipusIEtiqueta(nom, grup) {
  const n = String(nom).toLowerCase();
  const sub = n.includes('crossa') ? 'crossa' : n.includes('contrafort') ? 'contrafort' : n.includes('mans') ? 'mans' : '';
  if (grup === 'folre') return ['folre', sub ? `folre ${sub}` : 'folre'];
  if (grup === 'manilles') return ['manilles', sub ? `manilles ${sub}` : 'manilles'];
  if (grup === 'puntals') return ['puntal', 'puntal'];
  if (n.startsWith('primeres mans')) return ['mans', 'mans 1'];
  if (n.startsWith('segones mans')) return ['mans', 'mans 2'];
  if (n.startsWith('terceres mans')) return ['mans', 'mans 3'];
  if (n.startsWith('mans')) return ['mans', 'mans'];
  if (n.startsWith('crossa')) return ['crossa', 'crossa'];
  if (n.startsWith('contrafort')) return ['contrafort', 'contra\u00ADfort'];
  if (n.startsWith('agulla')) return ['agulla', 'agulla'];
  if (n.startsWith('lateral')) return ['lateral', 'lateral'];
  if (n.startsWith('vent')) return ['vent', 'vent'];
  if (n.startsWith('tap')) return ['tap', 'tap'];
  return ['altres', ''];
}

/** Genera la llista de posicions (tronc + pinya) d'un castell. Coordenades 0..100, centre (50,50). */
export function generatePositions({ estructura, pisos, agulla = false, folre = false, manilles = false, neta = false }) {
  const pos = generateAll({ estructura, pisos, agulla, folre, manilles });
  // Prova neta: de segons amunt, sense pinya (els segons van a terra)
  if (neta) return pos.filter((p) => ['tronc', 'canalla'].includes(p.grup)).map((p, i) => ({ ...p, ordre: i }));
  return pos;
}
function generateAll({ estructura, pisos, agulla = false, folre = false, manilles = false }) {
  const pos = [];
  const N = estructura === 5 ? 4 : estructura;         // el 5 és un 4 amb pilar central
  const pomPisos = estructura === 1 ? 2 : estructura === 2 ? 2 : 3;
  const troncNivells = Math.max(1, pisos - pomPisos);  // nivells amb N persones (Baix, Segon, ...)
  const renglaNoms = RENGLA_NOMS[N] || Array.from({ length: N }, (_, i) => String(i + 1));
  let ordre = 0;

  // ── Tronc ──
  for (let lvl = 0; lvl < troncNivells; lvl++) {
    const nivell = NIVELLS[lvl] || `Nivell ${lvl + 1}`;
    for (let i = 0; i < N; i++) {
      pos.push({ nom: N === 1 ? nivell : `${nivell} ${renglaNoms[i]}`, grup: lvl === 0 ? 'baixos' : 'tronc', tipus: lvl === 0 ? 'baix' : 'tronc', etiqueta: lvl === 0 ? 'B' : '', rengla: renglaNoms[i], nivell: lvl + 1, ordre: ordre++, x: 0, y: 0, rot: 0 });
    }
    if (estructura === 5) {
      pos.push({ nom: `${nivell} del pilar`, grup: lvl === 0 ? 'baixos' : 'tronc', tipus: lvl === 0 ? 'baix' : 'tronc', etiqueta: lvl === 0 ? 'B' : '', rengla: 'pilar', nivell: lvl + 1, ordre: ordre++, x: 0, y: 0, rot: 0 });
    }
  }
  if (estructura === 1 || estructura === 2) {
    pos.push({ nom: 'Acotxador', grup: 'canalla', tipus: 'canalla', rengla: '', nivell: troncNivells + 1, ordre: ordre++, x: 0, y: 0, rot: 0 });
    pos.push({ nom: 'Enxaneta', grup: 'canalla', tipus: 'canalla', rengla: '', nivell: troncNivells + 2, ordre: ordre++, x: 0, y: 0, rot: 0 });
  } else {
    pos.push({ nom: 'Dos 1', grup: 'canalla', tipus: 'canalla', rengla: '', nivell: troncNivells + 1, ordre: ordre++, x: 0, y: 0, rot: 0 });
    pos.push({ nom: 'Dos 2', grup: 'canalla', tipus: 'canalla', rengla: '', nivell: troncNivells + 1, ordre: ordre++, x: 0, y: 0, rot: 0 });
    pos.push({ nom: 'Acotxador', grup: 'canalla', tipus: 'canalla', rengla: '', nivell: troncNivells + 2, ordre: ordre++, x: 0, y: 0, rot: 0 });
    pos.push({ nom: 'Enxaneta', grup: 'canalla', tipus: 'canalla', rengla: '', nivell: troncNivells + 3, ordre: ordre++, x: 0, y: 0, rot: 0 });
    if (agulla) {
      for (let lvl = 0; lvl < troncNivells - 1; lvl++) {
        pos.push({ nom: `${NIVELLS[lvl]} de l'agulla`, grup: lvl === 0 ? 'baixos' : 'tronc', tipus: lvl === 0 ? 'baix' : 'tronc', etiqueta: '', rengla: 'agulla', nivell: lvl + 1, ordre: ordre++, x: 0, y: 0, rot: 0 });
      }
      pos.push({ nom: 'Enxaneta de l\'agulla', grup: 'canalla', tipus: 'canalla', rengla: 'agulla', nivell: troncNivells, ordre: ordre++, x: 0, y: 0, rot: 0 });
    }
  }

  // ── Pinya: cada rengla és una columna que surt del centre ──
  // Coordenades en un quadrat 0..100 centrat a (50,50). Per rengla: baix a la base amb una crossa a cada costat,
  // contrafort al darrere, la columna de mans darrere el contrafort, laterals (D/E) en columnes paral·leles a banda
  // i banda, vents (D/E) a fora dels laterals a les pinyes grans, taps entre rengles i agulles al centre.
  const C = 50;
  const angles = Array.from({ length: N }, (_, i) => -Math.PI / 2 + (i * 2 * Math.PI) / N);
  const put = (nom, grup, rengla, ang, r, t, etiqueta, tipus, mida = 1, rot = 0) => {
    const ux = Math.cos(ang), uy = Math.sin(ang);
    const vx = -uy, vy = ux;
    const [tipusAuto, etiquetaAuto] = tipusIEtiqueta(nom, grup);
    pos.push({ nom, grup, tipus: tipus || tipusAuto, etiqueta: etiqueta ?? etiquetaAuto, mida, rengla, nivell: 0, ordre: ordre++, x: +(C + ux * r + vx * t).toFixed(1), y: +(C + uy * r + vy * t).toFixed(1), rot: +((ang * 180) / Math.PI + 90 + rot).toFixed(0) });
  };

  if (estructura === 1) {
    // Pilar: pinya en tots els sentits al voltant del baix
    pos.filter((p) => p.grup === 'baixos').forEach((p) => { p.x = C; p.y = C; p.rot = 0; p.etiqueta = 'baix'; });
    put('Crossa D', 'pinya', 'única', 0, 10, 0, 'crossa D');
    put('Crossa E', 'pinya', 'única', Math.PI, 10, 0, 'crossa E');
    put('Contrafort', 'pinya', 'única', Math.PI / 2, 10, 0, 'contra\u00ADfort');
    put('Agulla', 'pinya', 'única', -Math.PI / 2, 10, 0, 'agulla');
    put('Lateral D', 'pinya', 'única', Math.PI / 4, 18, 0, 'lateral D');
    put('Lateral E', 'pinya', 'única', (3 * Math.PI) / 4, 18, 0, 'lateral E');
    put('Vent D', 'pinya', 'única', -Math.PI / 4, 18, 0, 'vent D');
    put('Vent E', 'pinya', 'única', (-3 * Math.PI) / 4, 18, 0, 'vent E');
    for (let k = 0; k < 8; k++) put(`Mans ${k + 1}`, 'pinya', 'única', -Math.PI / 2 + (k * Math.PI) / 4, 29, 0, `mans ${k + 1}`);
    return pos;
  }

  const k = Math.max(2, pisos - 3);                 // mans darrere el contrafort (gamma 6 → 3, 7 → 4, 8 → 5…)
  const base = estructura === 2 ? 8 : 11;           // radi del baix
  const passos = k + 1;                             // files: contrafort + mans
  const pas = Math.min(7.2, (47 - base) / passos);  // separació radial perquè tot càpiga al quadrat
  const mida = +Math.min(1, pas / 7.2).toFixed(2);  // les caselles s'encongeixen amb la pinya gran
  const w = 11.5 * mida;                            // separació entre columnes (amplada d'una casella)
  const r = (n) => base + n * pas;
  const ambVents = pisos >= 7;

  // Baixos a la base de cada rengla (reposicionem els que ja hem creat)
  pos.filter((p) => p.grup === 'baixos' && p.rengla !== 'pilar' && p.rengla !== 'agulla').forEach((p, i) => {
    const ang = angles[i];
    p.x = +(C + Math.cos(ang) * base).toFixed(1); p.y = +(C + Math.sin(ang) * base).toFixed(1); p.rot = +((ang * 180) / Math.PI + 90).toFixed(0); p.mida = mida; p.etiqueta = 'baix';
  });
  pos.filter((p) => p.grup === 'baixos' && (p.rengla === 'pilar' || p.rengla === 'agulla')).forEach((p) => { p.x = C; p.y = C; p.etiqueta = 'baix'; });

  angles.forEach((ang, i) => {
    const rn = renglaNoms[i];
    const suf = N > 1 ? ` (rengla ${rn})` : '';
    put(`Crossa D${suf}`, 'pinya', rn, ang, base, w, 'crossa D', 'crossa', mida);
    put(`Crossa E${suf}`, 'pinya', rn, ang, base, -w, 'crossa E', 'crossa', mida);
    put(`Contrafort${suf}`, 'pinya', rn, ang, r(1), 0, 'contra\u00ADfort', 'contrafort', mida);
    for (let j = 1; j <= k; j++) put(`Mans ${j}${suf}`, 'pinya', rn, ang, r(j + 1), 0, `mans ${j}`, 'mans', mida);
    for (let j = 1; j <= passos; j++) {
      put(`Lateral ${j} D${suf}`, 'pinya', rn, ang, r(j), w, `lateral ${j} D`, 'lateral', mida);
      put(`Lateral ${j} E${suf}`, 'pinya', rn, ang, r(j), -w, `lateral ${j} E`, 'lateral', mida);
      if (ambVents && j >= 2) {
        put(`Vent ${j - 1} D${suf}`, 'pinya', rn, ang, r(j), 2 * w, `vent ${j - 1} D`, 'vent', mida);
        put(`Vent ${j - 1} E${suf}`, 'pinya', rn, ang, r(j), -2 * w, `vent ${j - 1} E`, 'vent', mida);
      }
    }
    // Taps entre aquesta rengla i la següent
    const mid = ang + Math.PI / N;
    const gap = N > 1 ? `${rn}-${renglaNoms[(i + 1) % N]}` : rn;
    const rTap = ambVents ? [r(2), r(Math.min(passos, 4))] : [r(1.5), r(Math.min(passos, 3))];
    rTap.forEach((rr, t) => put(`Tap ${t + 1} (${gap})`, 'pinya', gap, mid, rr, 0, `tap ${t + 1}`, 'tap', mida));
  });
  // Agulles al centre: una per buit entre rengles (una de sola a la torre)
  if (!agulla && estructura !== 5) {
    if (N === 2) put('Agulla', 'pinya', 'centre', 0, 0, 0, 'agulla', 'agulla', mida, -90);
    else angles.forEach((ang, i) => put(`Agulla ${renglaNoms[i]}`, 'pinya', 'centre', ang + Math.PI / N, N >= 4 ? 6.5 : 5.5, 0, 'agulla', 'agulla', +(mida * 0.8).toFixed(2)));
  }
  if (folre) {
    angles.forEach((ang, i) => {
      const rn = renglaNoms[i];
      put(`Folre: crossa D (rengla ${rn})`, 'folre', rn, ang, base + pas * 0.4, w, 'folre crossa D', 'folre', mida);
      put(`Folre: crossa E (rengla ${rn})`, 'folre', rn, ang, base + pas * 0.4, -w, 'folre crossa E', 'folre', mida);
      put(`Folre: contrafort (rengla ${rn})`, 'folre', rn, ang, r(1.4), 0, 'folre contra\u00ADfort', 'folre', mida);
      put(`Folre: mans 1 (rengla ${rn})`, 'folre', rn, ang, r(2.4), 0, 'folre mans 1', 'folre', mida);
      put(`Folre: mans 2 (rengla ${rn})`, 'folre', rn, ang, r(3.4), 0, 'folre mans 2', 'folre', mida);
    });
  }
  if (manilles) {
    angles.forEach((ang, i) => {
      const rn = renglaNoms[i];
      put(`Manilles: crossa (rengla ${rn})`, 'manilles', rn, ang, base + pas * 0.8, 0, 'manilles crossa', 'manilles', mida);
      put(`Manilles: contrafort (rengla ${rn})`, 'manilles', rn, ang, r(1.8), w, 'manilles contra\u00ADfort', 'manilles', mida);
    });
  }
  return pos;
}

export const BUILTIN = ['p4', 'p5', 'p6', 'p7f', '2d6', '2d7', '2d8f', '2d9fm', '3d6', '3d6a', '3d7', '3d7a', '3d8', '3d9f', '4d6', '4d7', '4d7a', '4d8', '4d9f', '5d6', '5d7', '5d8'];

export async function ensureBuiltinTemplates() {
  // Les plantilles integrades només es creen si no existeixen: la tècnica les pot editar
  // i, si cal, restaurar l'original des de l'editor.
  // Una sola consulta per saber quines falten (abans eren dues consultes per plantilla a cada arrencada del servidor)
  const existents = new Set((await listTemplates()).map((t) => String(t.nom).toLowerCase()));
  for (const nom of BUILTIN.filter((n) => !existents.has(n))) {
    await upsertTemplate({ nom, descripcio: descripcioCastell(nom), estructura: generatePositions(parseCastell(nom)), builtin: 1, onlyIfMissing: true });
  }
}

export function descripcioCastell(nom) {
  const s = parseCastell(nom);
  if (!s) return nom;
  const base = s.estructura === 1 ? 'Pilar' : s.estructura === 2 ? 'Torre' : `${s.estructura}`;
  return `${base} de ${s.pisos}${s.agulla ? ' amb l\'agulla' : ''}${s.folre ? ' amb folre' : ''}${s.manilles ? ' i manilles' : ''}${s.neta ? ' net' : ''}`;
}
