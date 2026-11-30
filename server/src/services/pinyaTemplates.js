import { db } from '../db.js';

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
  let m = s.match(/^p(?:d)?(\d+)(f|m|fm)?$/) || s.match(/^pilar(?:de)?(\d+)(f|m|fm)?$/);
  if (m) return { estructura: 1, pisos: Number(m[1]), agulla: false, folre: /f/.test(m[2] || ''), manilles: /m/.test(m[2] || '') };
  m = s.match(/^([2-5])(?:d|de)(\d+)(a|f|fm|s|sf|net)?$/);
  if (m) {
    const suf = m[3] || '';
    return { estructura: Number(m[1]), pisos: Number(m[2]), agulla: suf === 'a', folre: /f/.test(suf), manilles: suf === 'fm' };
  }
  return null;
}

/** Genera la llista de posicions (tronc + pinya) d'un castell. Coordenades 0..100, centre (50,50). */
export function generatePositions({ estructura, pisos, agulla = false, folre = false, manilles = false }) {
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
      pos.push({ nom: N === 1 ? nivell : `${nivell} ${renglaNoms[i]}`, grup: lvl === 0 ? 'baixos' : 'tronc', rengla: renglaNoms[i], nivell: lvl + 1, ordre: ordre++, x: 0, y: 0, rot: 0 });
    }
    if (estructura === 5) {
      pos.push({ nom: `${nivell} del pilar`, grup: lvl === 0 ? 'baixos' : 'tronc', rengla: 'pilar', nivell: lvl + 1, ordre: ordre++, x: 0, y: 0, rot: 0 });
    }
  }
  if (estructura === 1 || estructura === 2) {
    pos.push({ nom: 'Acotxador', grup: 'canalla', rengla: '', nivell: troncNivells + 1, ordre: ordre++, x: 0, y: 0, rot: 0 });
    pos.push({ nom: 'Enxaneta', grup: 'canalla', rengla: '', nivell: troncNivells + 2, ordre: ordre++, x: 0, y: 0, rot: 0 });
  } else {
    pos.push({ nom: 'Dos 1', grup: 'canalla', rengla: '', nivell: troncNivells + 1, ordre: ordre++, x: 0, y: 0, rot: 0 });
    pos.push({ nom: 'Dos 2', grup: 'canalla', rengla: '', nivell: troncNivells + 1, ordre: ordre++, x: 0, y: 0, rot: 0 });
    pos.push({ nom: 'Acotxador', grup: 'canalla', rengla: '', nivell: troncNivells + 2, ordre: ordre++, x: 0, y: 0, rot: 0 });
    pos.push({ nom: 'Enxaneta', grup: 'canalla', rengla: '', nivell: troncNivells + 3, ordre: ordre++, x: 0, y: 0, rot: 0 });
    if (agulla) {
      for (let lvl = 0; lvl < troncNivells - 1; lvl++) {
        pos.push({ nom: `${NIVELLS[lvl]} de l'agulla`, grup: lvl === 0 ? 'baixos' : 'tronc', rengla: 'agulla', nivell: lvl + 1, ordre: ordre++, x: 0, y: 0, rot: 0 });
      }
      pos.push({ nom: 'Enxaneta de l\'agulla', grup: 'canalla', rengla: 'agulla', nivell: troncNivells, ordre: ordre++, x: 0, y: 0, rot: 0 });
    }
  }

  // ── Pinya (disposició radial) ──
  // Coordenades en un quadrat 0..100; el diagrama és un cercle de radi 50 centrat a (50,50).
  const C = 50;
  const base = estructura === 1 ? 0 : estructura === 2 ? 6 : 11;
  const angles = Array.from({ length: N }, (_, i) => -Math.PI / 2 + (i * 2 * Math.PI) / N);
  const put = (nom, grup, rengla, ang, r, t, rot = 0) => {
    const ux = Math.cos(ang), uy = Math.sin(ang);
    const vx = -uy, vy = ux;
    pos.push({ nom, grup, rengla, nivell: 0, ordre: ordre++, x: +(C + ux * r + vx * t).toFixed(1), y: +(C + uy * r + vy * t).toFixed(1), rot: +((ang * 180) / Math.PI + 90 + rot).toFixed(0) });
  };

  // Baixos a la base del diagrama (reposicionem els que ja hem creat)
  pos.filter((p) => p.grup === 'baixos' && p.rengla !== 'pilar' && p.rengla !== 'agulla').forEach((p, i) => {
    const ang = angles[i];
    p.x = +(C + Math.cos(ang) * base).toFixed(1); p.y = +(C + Math.sin(ang) * base).toFixed(1); p.rot = +((ang * 180) / Math.PI + 90).toFixed(0);
  });
  pos.filter((p) => p.grup === 'baixos' && (p.rengla === 'pilar' || p.rengla === 'agulla')).forEach((p) => { p.x = C; p.y = C; });

  if (estructura === 1) {
    // Pilar: pinya en tots els sentits
    put('Crossa dreta', 'pinya', 'única', 0, 10, 0);
    put('Crossa esquerra', 'pinya', 'única', Math.PI, 10, 0);
    put('Contrafort', 'pinya', 'única', Math.PI / 2, 10, 0);
    put('Agulla', 'pinya', 'única', -Math.PI / 2, 10, 0);
    put('Lateral dret', 'pinya', 'única', Math.PI / 4, 18, 0);
    put('Lateral esquerre', 'pinya', 'única', (3 * Math.PI) / 4, 18, 0);
    put('Vent dret', 'pinya', 'única', -Math.PI / 4, 18, 0);
    put('Vent esquerre', 'pinya', 'única', (-3 * Math.PI) / 4, 18, 0);
    for (let k = 0; k < 8; k++) put(`Mans ${k + 1}`, 'pinya', 'única', -Math.PI / 2 + (k * Math.PI) / 4, 29, 0);
  } else {
    if (N >= 3 && estructura !== 5 && !agulla) put('Agulla', 'pinya', 'centre', 0, 0, 0, -90);
    const wide = N <= 3; // amb poques rengles hi ha més espai entre elles
    angles.forEach((ang, i) => {
      const rn = renglaNoms[i];
      const suf = ` ${rn}`;
      put(`Crossa dreta${suf}`, 'pinya', rn, ang, base + 6, 6);
      put(`Crossa esquerra${suf}`, 'pinya', rn, ang, base + 6, -6);
      put(`Contrafort${suf}`, 'pinya', rn, ang, base + 13, 0);
      put(`Primeres mans${suf} A`, 'pinya', rn, ang, base + 21, 5);
      put(`Primeres mans${suf} B`, 'pinya', rn, ang, base + 21, -5);
      put(`Segones mans${suf} A`, 'pinya', rn, ang, base + 30, 10);
      put(`Segones mans${suf} B`, 'pinya', rn, ang, base + 30, 0);
      put(`Segones mans${suf} C`, 'pinya', rn, ang, base + 30, -10);
      // Entre rengles: laterals, vents i taps
      const mid = ang + Math.PI / N;
      const gap = `${rn}-${renglaNoms[(i + 1) % N]}`;
      put(`Lateral ${gap} A`, 'pinya', gap, mid, base + (wide ? 12 : 16), 5);
      put(`Lateral ${gap} B`, 'pinya', gap, mid, base + (wide ? 12 : 16), -5);
      put(`Vent ${gap}`, 'pinya', gap, mid, base + (wide ? 21 : 25), 0);
      put(`Tap ${gap}`, 'pinya', gap, mid, base + (wide ? 30 : 34), 0);
    });
  }
  if (folre) {
    angles.forEach((ang, i) => {
      const rn = renglaNoms[i];
      put(`Folre: crossa dreta ${rn}`, 'folre', rn, ang, base + 2, 7);
      put(`Folre: crossa esquerra ${rn}`, 'folre', rn, ang, base + 2, -7);
      put(`Folre: contrafort ${rn}`, 'folre', rn, ang, base + 9, 0);
      put(`Folre: mans ${rn}`, 'folre', rn, ang, base + 17, 0);
    });
  }
  if (manilles) {
    angles.forEach((ang, i) => {
      const rn = renglaNoms[i];
      put(`Manilles: crossa ${rn}`, 'manilles', rn, ang, base + 2, 0);
      put(`Manilles: contrafort ${rn}`, 'manilles', rn, ang, base + 9, 7);
    });
  }
  return pos;
}

const BUILTIN = ['p4', 'p5', 'p6', '2d6', '2d7', '2d8f', '3d6', '3d7', '3d7a', '3d8', '4d6', '4d7', '4d7a', '4d8', '5d6', '5d7'];

export function ensureBuiltinTemplates() {
  // Les plantilles integrades es regeneren sempre (per si millora el generador); les personalitzades no es toquen.
  const ins = db.prepare(`INSERT INTO pinya_templates(nom, descripcio, estructura, builtin) VALUES (?, ?, ?, 1)
    ON CONFLICT(nom) DO UPDATE SET estructura = excluded.estructura, descripcio = excluded.descripcio WHERE builtin = 1`);
  for (const nom of BUILTIN) {
    const spec = parseCastell(nom);
    ins.run(nom, descripcioCastell(nom), JSON.stringify(generatePositions(spec)));
  }
}

export function descripcioCastell(nom) {
  const s = parseCastell(nom);
  if (!s) return nom;
  const base = s.estructura === 1 ? 'Pilar' : s.estructura === 2 ? 'Torre' : `${s.estructura}`;
  return `${base} de ${s.pisos}${s.agulla ? ' amb l\'agulla' : ''}${s.folre ? ' amb folre' : ''}${s.manilles ? ' i manilles' : ''}`;
}
