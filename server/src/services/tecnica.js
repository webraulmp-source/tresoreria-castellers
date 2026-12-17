/**
 * Eines per a la tècnica: posició habitual de cada casella, avís quan falla algú col·locat a una pinya,
 * historial de castells de cada membre i seguiment de les mides (sobretot de la canalla).
 */
import { listMembers, listEvents, castellsByEvent, castellsOfMember, attendanceByEvent, disponibilitat, lesioActiva } from '../data.js';
import { getPermisos } from '../permissions.js';
import { safeJson } from '../auth.js';
import { notify } from './notify.js';
import { TIPUS_LABEL } from './ics.js';
import { todayStr, localDate, fmtDataLlarga, nomMostrar } from '../util.js';

const NOM_NIVELL = { 1: 'baix', 2: 'segon', 3: 'terç', 4: 'quart', 5: 'quint' };
const TIPUS_PINYA = ['baix', 'agulla', 'crossa', 'contrafort', 'mans', 'lateral', 'vent', 'tap', 'folre', 'manilles', 'puntal'];
const esTronc = (p) => ['baixos', 'tronc', 'canalla'].includes(p.grup);

/** Posició habitual que correspon a una casella («segon», «enxaneta», «crossa»…): la mateixa lògica que els suggeriments de l'app */
export function habitualDe(p) {
  const n = String(p.nom || '').toLowerCase();
  if (p.grup === 'canalla') return n.startsWith('dos') ? 'dosos' : n.startsWith('acotxador') ? 'acotxador' : n.startsWith('enxaneta') ? 'enxaneta' : '';
  if (p.grup === 'tronc' || p.grup === 'baixos') return NOM_NIVELL[p.nivell] || Object.values(NOM_NIVELL).find((v) => n.startsWith(v)) || (p.grup === 'baixos' ? 'baix' : '');
  if (p.grup === 'canta') return 'canta';
  if (p.tipus && TIPUS_PINYA.includes(p.tipus)) return p.tipus;
  if (p.grup === 'folre' || p.grup === 'manilles') return p.grup;
  if (p.grup === 'puntals') return 'puntal';
  if (n.includes('mans')) return 'mans';
  return TIPUS_PINYA.find((t) => n.startsWith(t)) || '';
}
/** Nom de posició per agrupar l'historial: la posició habitual o, si no, el nom sense números ni costat */
const nomPosicio = (p) => habitualDe(p) || String(p.nom || '').toLowerCase().replace(/\d+/g, '').replace(/\b(d|e|dreta|esquerra)\b/g, '').replace(/\s+/g, ' ').trim() || 'altres';
const habituals = (m) => [m.posicio_tronc, ...(Array.isArray(m.posicions_pinya) ? m.posicions_pinya : safeJson(m.posicions_pinya, []))].filter(Boolean);
const espatlla = (m) => m?.alcada_espatlla_cm || (m?.alcada_cm ? Math.round(m.alcada_cm * 0.82) : null);

/**
 * Substituts per a una casella: la posició habitual hi encaixa, ha dit que ve i hi és a l'hora de la prova,
 * no està lesionat i no és en aquest castell. Al tronc, primer qui té l'alçada d'espatlla més semblant a `ref`.
 */
export function suggerimentsPer(c, p, membres, att, { ref = null, n = 3 } = {}) {
  const h = habitualDe(p); if (!h) return [];
  const ja = new Set(c.member_ids || c.posicions.map((q) => q.member_id).filter(Boolean));
  const objectiu = esTronc(p) ? espatlla(ref) : null;
  return membres.filter((m) => !ja.has(m.id) && !lesioActiva(m) && habituals(m).includes(h) && disponibilitat(att.get(m.id) || null, c.hora || '').estat === 'ok')
    .map((m) => ({ m, dif: objectiu && espatlla(m) ? Math.abs(espatlla(m) - objectiu) : null }))
    .sort((a, b) => (a.dif === null) - (b.dif === null) || (a.dif || 0) - (b.dif || 0) || nomMostrar(a.m).localeCompare(nomMostrar(b.m), 'ca'))
    .slice(0, n).map((x) => x.m);
}

/** Qui rep els avisos de la tècnica: els membres dels rols amb «Preparar castells i pinyes» (si no n'hi ha cap, l'administració) */
function tecnicaIds(membres, permisos) {
  const rols = new Set(Object.entries(permisos).filter(([r, l]) => r !== 'admin' && l.includes('gestionar_pinyes')).map(([r]) => r));
  const ids = membres.filter((m) => rols.has(m.rol)).map((m) => m.id);
  return ids.length ? ids : membres.filter((m) => m.rol === 'admin').map((m) => m.id);
}

/**
 * Quan algú col·locat en un castell d'una activitat que encara no ha passat diu que no ve (o que arriba tard
 * o marxa abans de l'hora de la prova), s'avisa la tècnica amb 2-3 possibles substituts.
 * No s'avisa qui ha fet el canvi ni la persona mateixa. Retorna a quanta gent s'ha avisat.
 * @param {object} o
 * @param {object} o.ev  activitat
 * @param {string} o.memberId  qui ha canviat la resposta
 * @param {object|null} o.abans  resposta anterior (attendance) o null
 * @param {object} o.despres  resposta nova
 * @param {string} o.actorId  qui ha fet el canvi
 */
export async function avisaBaixaPinya({ ev, memberId, abans, despres, actorId }) {
  if (!ev || ev.cancelat || ev.data < todayStr()) return 0;
  const mid = String(memberId);
  const castells = (await castellsByEvent(ev.id)).filter((c) => (c.member_ids || []).includes(mid));
  const afectats = [];
  for (const c of castells) {
    const d = disponibilitat(despres, c.hora || '');
    if (!['no', 'tard', 'abans'].includes(d.estat)) continue;
    const a = disponibilitat(abans, c.hora || '');
    if (a.estat === d.estat && a.text === d.text) continue; // ja ho sabien
    afectats.push({ c, d, p: c.posicions.find((q) => q.member_id === mid) });
  }
  if (!afectats.length) return 0;
  const [membres, att, permisos] = await Promise.all([listMembers(), attendanceByEvent(ev.id), getPermisos()]);
  const ids = tecnicaIds(membres, permisos).filter((id) => id !== String(actorId) && id !== mid);
  if (!ids.length) return 0;
  const perMembre = new Map(att.map((a) => [a.member_id, a]));
  const qui = membres.find((m) => m.id === mid);
  const nom = qui ? nomMostrar(qui) : 'Algú';
  const linies = afectats.map(({ c, d, p }) => {
    const sug = p ? suggerimentsPer(c, p, membres, perMembre, { ref: qui }) : [];
    return `· ${c.nom}${c.hora ? ` (${c.hora})` : ''}: ${p?.nom || 'col·locat/da'}, ${d.text}. ${sug.length ? `Podrien anar-hi: ${sug.map(nomMostrar).join(', ')}.` : 'Ningú disponible amb aquesta posició habitual.'}`;
  });
  const etiqueta = ev.tipus === 'altres' ? 'Activitat' : TIPUS_LABEL[ev.tipus] || 'Activitat';
  await notify({ memberIds: ids, tipus: 'baixa_pinya', titol: `Baixa a la pinya: ${nom} (${afectats.map((x) => x.c.nom).join(', ')})`,
    cos: `${etiqueta} «${ev.titol}» del ${fmtDataLlarga(ev.data)}: ${nom} ${afectats[0].d.text}.\n${linies.join('\n')}`,
    url: `/esdeveniments/${ev.id}/pinyes/${afectats[0].c.id}`, event: ev });
  return ids.length;
}

/**
 * Historial de castells d'un membre en una temporada: cada castell on ha estat col·locat (amb la posició),
 * quantes vegades ha fet cada posició (assajos i actuacions per separat) i els resultats a les actuacions.
 * `nomesPublicats`: només les pinyes publicades (el que veu el mateix casteller). `ocults`: inclou activitats ocultes.
 */
export async function historialMembre(memberId, { temporada, nomesPublicats = false, ocults = false } = {}) {
  const mid = String(memberId);
  const avui = todayStr();
  const [castells, events] = await Promise.all([castellsOfMember(mid), listEvents()]);
  const temporades = [...new Set(events.map((e) => e.temporada).filter(Boolean))].sort().reverse();
  const evs = new Map(events.filter((e) => e.temporada === temporada).map((e) => [e.id, e]));
  const items = [];
  for (const c of castells) {
    if (String(c.event_id).startsWith('tram:') || (nomesPublicats && c.publicat === 0)) continue;
    const ev = evs.get(c.event_id); if (!ev || ev.cancelat || (!ev.visible && !ocults)) continue;
    const p = c.posicions.find((q) => q.member_id === mid); if (!p) continue;
    items.push({ castell_id: c.id, castell: c.nom, estat: c.estat || 'previst', hora: c.hora || '', publicat: c.publicat === 0 ? 0 : 1,
      event_id: ev.id, event_titol: ev.titol, event_tipus: ev.tipus, event_data: ev.data, posicio: p.nom, grup: p.grup, tipus_posicio: nomPosicio(p), futur: ev.data > avui ? 1 : 0 });
  }
  items.sort((a, b) => `${b.event_data} ${b.hora}`.localeCompare(`${a.event_data} ${a.hora}`));
  const posicions = {}; const resultats = {}; const resum = { castells: 0, assaigs: 0, actuacions: 0, previstos: 0 };
  for (const i of items) {
    if (i.futur) { resum.previstos++; continue; }
    const act = i.event_tipus !== 'assaig';
    resum.castells++; resum[act ? 'actuacions' : 'assaigs']++;
    const r = (posicions[i.tipus_posicio] ||= { posicio: i.tipus_posicio, assaigs: 0, actuacions: 0, total: 0 });
    r.total++; r[act ? 'actuacions' : 'assaigs']++;
    if (act) resultats[i.estat] = (resultats[i.estat] || 0) + 1;
  }
  return { temporada, temporades: temporades.includes(temporada) ? temporades : [temporada, ...temporades], items, posicions: Object.values(posicions).sort((a, b) => b.total - a.total || a.posicio.localeCompare(b.posicio, 'ca')), resultats, resum };
}

// ── Mides ────────────────────────────────────────────────
export const ALCADES = ['alcada_cm', 'alcada_espatlla_cm', 'alcada_mans_cm'];
/**
 * Historial de mides: si `data` canvia alguna alçada respecte de `m`, retorna la llista `mesures` amb la mesura d'avui
 * (una per dia, les 50 últimes); si no canvia res, null.
 */
export function ambMesura(m, data) {
  if (!ALCADES.some((k) => k in data && (data[k] ?? null) !== (m?.[k] ?? null))) return null;
  const nova = { data: todayStr(), ...Object.fromEntries(ALCADES.map((k) => [k, (k in data ? data[k] : m?.[k]) ?? null])) };
  if (ALCADES.every((k) => nova[k] === null)) return null;
  const abans = (Array.isArray(m?.mesures) ? m.mesures : []).filter((x) => x && x.data !== nova.data);
  return [...abans, nova].sort((a, b) => a.data.localeCompare(b.data)).slice(-50);
}
/** La canalla que fa més de `mesos` mesos que no es mesura (o que no s'ha mesurat mai) */
export async function canallaPerMesurar(mesos = 3) {
  const d = new Date(); d.setMonth(d.getMonth() - mesos); const limit = localDate(d);
  const canalla = (await listMembers()).filter((m) => m.es_canalla);
  const rows = canalla.map((m) => {
    const l = Array.isArray(m.mesures) ? m.mesures : [];
    return { id: m.id, nom_mostrar: nomMostrar(m), darrera: l.length ? l[l.length - 1].data : null, alcada_cm: m.alcada_cm ?? null, alcada_espatlla_cm: m.alcada_espatlla_cm ?? null };
  });
  return { total: canalla.length, mesos, pendents: rows.filter((r) => !r.darrera || r.darrera < limit).sort((a, b) => (a.darrera || '').localeCompare(b.darrera || '') || a.nom_mostrar.localeCompare(b.nom_mostrar, 'ca')) };
}
