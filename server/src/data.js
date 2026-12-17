/**
 * Capa de dades: totes les operacions sobre el magatzem (JSON local o Firestore).
 * Els identificadors són cadenes. Les dates són 'YYYY-MM-DD' i els instants ISO 8601.
 */
import crypto from 'node:crypto';
import { store } from './store/index.js';
import { nowIso, todayStr, nomMostrar } from './util.js';

const now = nowIso;
const byNom = (a, b) => `${a.nom} ${a.cognoms}`.localeCompare(`${b.nom} ${b.cognoms}`, 'ca');

// ── Configuració ──────────────────────────────────────────
export const DEFAULT_SETTINGS = {
  nom_colla: 'Castellers de Castellar',
  nom_curt: 'Capgirats',
  color_primari: '#881719',
  poblacio: 'Castellar del Vallès',
  local_assaig: 'Local de la colla',
  assaig_dies: [2, 5],            // 0 = diumenge ... 6 = dissabte (dimarts i divendres)
  assaig_hora_inici: '20:30',
  assaig_hora_fi: '22:30',
  llista_assistents_visible: true, // els castellers poden veure qui ha confirmat
  falques_cm: [2, 4, 6],           // mides (cm) de les falques que té la colla
  web_url: 'https://capgirats.cat',
  instagram_url: 'https://instagram.com/castellerscastellar/',
  x_url: 'https://x.com/capgiratscdv',
  facebook_url: 'https://www.facebook.com/CollaCastelleraDeCastellarDelValles',
  youtube_url: 'https://www.youtube.com/user/CapgiratsdeCastellar',
  temporada_actual: String(new Date().getFullYear()),
  auditoria_rols: [],              // rols dels quals es registren els canvis (buit = tots)
  colors_tipus: {},
  correu_peu: '',                  // text al peu dels correus (adreça, «no responguis a aquest correu»…)                // colors per tipus d'activitat (assaig, actuacio, diada…) que substitueixen els de sèrie
};
let settingsCache = null;
export async function allSettings() {
  if (!settingsCache) settingsCache = { ...DEFAULT_SETTINGS, ...((await store.get('settings', 'colla')) || {}) };
  const { id, ...rest } = settingsCache;
  return rest;
}
export async function getSetting(key, def = null) { const s = await allSettings(); return key in s ? s[key] : def; }
export async function setSettings(patch) {
  const cur = await allSettings();
  settingsCache = { ...cur, ...patch };
  await store.set('settings', 'colla', settingsCache);
  return allSettings();
}
export const setSetting = (k, v) => setSettings({ [k]: v });
export const temporadaActual = () => getSetting('temporada_actual', String(new Date().getFullYear()));

// ── Membres ───────────────────────────────────────────────
export const memberById = (id) => (id ? store.get('members', String(id)) : Promise.resolve(null));
export async function memberBy(field, value) { if (!value) return null; const r = await store.query('members', { where: [[field, '==', value]], limit: 1 }); return r[0] || null; }
export const memberByEmail = (email) => memberBy('email', String(email || '').trim().toLowerCase());
export async function listMembers({ inactius = false } = {}) {
  const rows = await store.query('members', inactius ? {} : { where: [['actiu', '==', 1]] });
  return rows.sort(byNom);
}
export async function membersMap(ids) {
  const uniq = [...new Set((ids || []).filter(Boolean).map(String))];
  const out = new Map();
  if (uniq.length > 15) {
    // molts membres (una pinya, una llista): una sola consulta de tots és més barata que una lectura per membre
    const tots = new Map((await store.query('members')).map((m) => [m.id, m]));
    for (const id of uniq) if (tots.has(id)) out.set(id, tots.get(id));
    return out;
  }
  await Promise.all(uniq.map(async (id) => { const m = await memberById(id); if (m) out.set(id, m); }));
  return out;
}
export async function createMember(obj) {
  const id = await store.add('members', { cognoms: '', malnom: '', telefon: '', rol: 'casteller', actiu: 1, posicions_pinya: '[]', es_canalla: 0, notif_prefs: '{}', ...obj, created_at: now(), updated_at: now() });
  return memberById(id);
}
export async function updateMember(id, patch) { await store.update('members', String(id), { ...patch, updated_at: now() }); return memberById(id); }
export async function deleteMember(id) {
  id = String(id);
  for (const c of ['attendance', 'push_subscriptions', 'notifications']) {
    for (const r of await store.query(c, { where: [['member_id', '==', id]] })) await store.delete(c, r.id);
  }
  for (const c of await store.query('castells', { where: [['member_ids', 'array-contains', id]] })) {
    await store.update('castells', c.id, { posicions: c.posicions.map((p) => (p.member_id === id ? { ...p, member_id: null } : p)), member_ids: c.member_ids.filter((m) => m !== id) });
  }
  // i del catàleg de troncs
  for (const t of await store.query('troncs')) {
    if (t.posicions?.some((p) => p.member_id === id)) await store.update('troncs', t.id, { posicions: t.posicions.map((p) => (p.member_id === id ? { ...p, member_id: null } : p)) });
  }
  await store.delete('members', id);
}
/** Lesió o baixa temporal vigent (marcada per la tècnica fins a una data; les caducades no compten) */
export const lesioActiva = (m, avui = todayStr()) => !!(m?.lesio_fins && m.lesio_fins >= avui);
/** Té compte per entrar a l'app: amb contrasenya o amb Google */
export const teCompte = (m) => !!(m && (m.password_hash || m.google_sub));
export async function countAdmins() { return (await store.query('members', { where: [['rol', '==', 'admin']] })).filter((m) => m.actiu && !m.bloquejat && teCompte(m)).length; }
/** Cal crear el primer administrador? Només en una instal·lació nova: quan encara ningú no té compte */
export async function calConfigurar() { return !(await store.query('members', {})).some(teCompte); }
export async function activeMemberIds({ withAccount = false } = {}) {
  return (await listMembers()).filter((m) => !withAccount || teCompte(m)).map((m) => m.id);
}

// ── Esdeveniments ─────────────────────────────────────────
export const eventById = (id) => (id ? store.get('events', String(id)) : Promise.resolve(null));
export async function listEvents({ from, to, tipus, temporada, upcoming, visibleOnly, limit } = {}) {
  const where = [];
  const lo = upcoming ? (from && from > todayStr() ? from : todayStr()) : from;
  if (lo) where.push(['data', '>=', lo]);
  if (to) where.push(['data', '<=', to]);
  let rows = await store.query('events', { where, orderBy: ['data', 'asc'] });
  if (tipus) rows = rows.filter((e) => e.tipus === tipus);
  if (temporada) rows = rows.filter((e) => e.temporada === temporada);
  if (visibleOnly) rows = rows.filter((e) => e.visible);
  rows.sort((a, b) => (a.data + a.hora_inici).localeCompare(b.data + b.hora_inici));
  return limit ? rows.slice(0, limit) : rows;
}
export async function temporades() { const rows = await store.query('events'); return [...new Set(rows.map((e) => e.temporada))].sort().reverse(); }
export async function createEvent(obj) {
  const id = await store.add('events', { hora_inici: '', hora_fi: '', lloc: '', adreca: '', poblacio: '', descripcio: '', convocatoria_hora: '', convocatoria_lloc: '', transport: '', castells_previstos: '', assistencia_oberta: 1, limit_confirmacio: null, visible: 1, cancelat: 0, serie_id: null, maps_url: '', ...obj, created_at: now(), updated_at: now() });
  return eventById(id);
}
/** Executa fn per a cada element, n a la vegada (escriptures massives a Firestore sense fer-les d'una en una) */
export async function enParallel(items, fn, n = 25) {
  for (let i = 0; i < items.length; i += n) await Promise.all(items.slice(i, i + n).map(fn));
}
export async function updateEvent(id, patch) {
  const abans = await eventById(id);
  await store.update('events', String(id), { ...patch, updated_at: now() });
  const ev = await eventById(id);
  // l'assistència i els castells guarden la data i la temporada (per a les estadístiques): si canvien, s'actualitzen
  if (abans && ev && (abans.data !== ev.data || abans.temporada !== ev.temporada)) {
    const copia = { temporada: ev.temporada, event_data: ev.data };
    for (const c of ['attendance', 'castells']) await enParallel(await store.query(c, { where: [['event_id', '==', String(id)]] }), (r) => store.update(c, r.id, copia));
    // amb una data nova, els recordatoris s'han de tornar a enviar
    if (abans.data !== ev.data) await enParallel(await store.query('reminders_sent', { where: [['event_id', '==', String(id)]] }), (r) => store.delete('reminders_sent', r.id));
  }
  return ev;
}
export async function deleteEvent(id) {
  id = String(id);
  for (const c of ['attendance', 'castells', 'reminders_sent', 'inscripcions', 'cotxes']) {
    await enParallel(await store.query(c, { where: [['event_id', '==', id]] }), (r) => store.delete(c, r.id));
  }
  await store.delete('events', id);
}
export async function deleteSerieFrom(serieId, data) {
  const rows = await store.query('events', { where: [['serie_id', '==', serieId]] });
  await enParallel(rows.filter((e) => e.data >= data), (e) => deleteEvent(e.id), 5);
}
export async function eventExistsOn(tipus, data) { return (await store.query('events', { where: [['data', '==', data]] })).some((e) => e.tipus === tipus); }

// ── Assistència ───────────────────────────────────────────
const attId = (e, m) => `${e}_${m}`;
export const attendanceOf = (eventId, memberId) => store.get('attendance', attId(eventId, memberId));
export const attendanceByEvent = (eventId) => store.query('attendance', { where: [['event_id', '==', String(eventId)]] });
export const attendanceByMember = (memberId) => store.query('attendance', { where: [['member_id', '==', String(memberId)]] });
export const attendanceByTemporada = (temporada) => store.query('attendance', { where: [['temporada', '==', String(temporada)]] });
/** Crea o actualitza la resposta d'un membre. `patch` només conté els camps a canviar. */
export async function upsertAttendance(ev, memberId, patch) {
  const id = attId(ev.id, memberId);
  const cur = await store.get('attendance', id);
  const base = cur || { event_id: String(ev.id), member_id: String(memberId), resposta: 'si', comentari: '', assistencia_real: null, hora_arribada_prevista: '', hora_sortida_prevista: '', hora_arribada: null };
  const row = { ...base, ...patch, temporada: ev.temporada, event_data: ev.data, updated_at: now() };
  await store.set('attendance', id, row);
  return { ...row, id };
}
/**
 * Disponibilitat d'un membre a una hora concreta segons la seva resposta:
 * ok | no | potser | tard (arriba després) | abans (marxa abans) | sense (no ha respost)
 */
export function disponibilitat(a, hora) {
  if (!a) return { estat: 'sense', text: 'sense resposta' };
  if (a.resposta === 'no') return { estat: 'no', text: 'no ve' };
  if (hora && a.hora_arribada_prevista && a.hora_arribada_prevista > hora) return { estat: 'tard', text: `arriba a les ${a.hora_arribada_prevista}` };
  if (hora && a.hora_sortida_prevista && a.hora_sortida_prevista <= hora) return { estat: 'abans', text: `marxa a les ${a.hora_sortida_prevista}` };
  if (a.resposta === 'potser') return { estat: 'potser', text: 'potser' };
  return { estat: 'ok', text: '' };
}
export function attendanceSummary(rows) {
  const s = { si: 0, no: 0, potser: 0, reals: 0, tard: 0, abans: 0, total: rows.length };
  for (const r of rows) {
    if (r.resposta in s) s[r.resposta]++;
    if (r.assistencia_real === 1) s.reals++;
    if (r.resposta !== 'no' && r.hora_arribada_prevista) s.tard++;
    if (r.resposta !== 'no' && r.hora_sortida_prevista) s.abans++;
  }
  return s;
}

// ── Castells i pinyes ─────────────────────────────────────
const newPosId = () => crypto.randomBytes(6).toString('base64url');
export async function castellsByEvent(eventId) {
  const rows = await store.query('castells', { where: [['event_id', '==', String(eventId)]] });
  return rows.sort((a, b) => a.ordre - b.ordre || a.created_at.localeCompare(b.created_at));
}
export const castellById = (id) => store.get('castells', String(id));
export async function castellsOfMember(memberId) { return store.query('castells', { where: [['member_ids', 'array-contains', String(memberId)]] }); }
export async function castellsByTemporada(temporada) { return store.query('castells', { where: [['temporada', '==', String(temporada)]] }); }
export async function createCastell(ev, { nom, notes = '', template_id = null, posicions = [], copia_de = null, hora = '', durada = 5, neta = 0 }) {
  const existing = await castellsByEvent(ev.id);
  const ordre = existing.reduce((m, c) => Math.max(m, c.ordre), 0) + 1;
  let pos = posicions.map((p, i) => ({ id: newPosId(), nom: p.nom, grup: p.grup || 'pinya', tipus: p.tipus || '', etiqueta: p.etiqueta || '', mida: p.mida || 1, rengla: p.rengla || '', ordre: p.ordre ?? i, x: p.x || 0, y: p.y || 0, rot: p.rot || 0, nivell: p.nivell || 0, member_id: p.grup === 'referencia' ? null : (p.member_id || null) }));
  if (copia_de) {
    const src = await castellById(copia_de);
    if (src) { const byNom = new Map(src.posicions.filter((p) => p.member_id).map((p) => [p.nom, p.member_id])); pos = pos.map((p) => ({ ...p, member_id: byNom.get(p.nom) || null })); }
  }
  const publicat = String(ev.id).startsWith(TRAM_PREFIX) ? 1 : 0; // a les activitats, la pinya és un esborrany fins que la tècnica la publica
  const id = await store.add('castells', { event_id: String(ev.id), temporada: ev.temporada, event_data: ev.data, nom, ordre, estat: 'previst', notes, template_id, hora, durada, neta: neta ? 1 : 0, publicat, posicions: pos, member_ids: [...new Set(pos.map((p) => p.member_id).filter(Boolean))], created_at: now() });
  return castellById(id);
}
export async function updateCastell(id, patch) { await store.update('castells', String(id), patch); return castellById(id); }
/**
 * Desa les posicions d'un castell. `extra` pot portar altres camps (avisos, importacio_anterior, falques).
 * Els avisos d'importació («forats») només es mantenen mentre la casella existeix i és buida.
 */
export async function savePositions(castell, posicions, extra = {}) {
  const member_ids = [...new Set(posicions.map((p) => p.member_id).filter(Boolean))];
  const buides = new Set(posicions.filter((p) => !p.member_id).map((p) => p.id));
  const avisos = (extra.avisos ?? castell.avisos ?? []).filter((a) => buides.has(a.position_id));
  await store.update('castells', castell.id, { ...extra, posicions, member_ids, avisos });
  return castellById(castell.id);
}
export const deleteCastell = (id) => store.delete('castells', String(id));
export function newPosition(p) { return { id: newPosId(), nom: p.nom, grup: p.grup || 'pinya', tipus: p.tipus || '', etiqueta: p.etiqueta || '', mida: p.mida || 1, rengla: p.rengla || '', ordre: p.ordre ?? 0, x: p.x ?? 50, y: p.y ?? 85, rot: p.rot || 0, nivell: p.nivell || 0, member_id: p.member_id || null }; }
/** Afegeix a cada posició el nom i les mides del membre assignat */
export async function castellWithMembers(c, membresPre = null) {
  if (!c) return null;
  const members = membresPre || await membersMap(c.member_ids || []);
  return {
    ...c,
    posicions: [...c.posicions].sort((a, b) => a.ordre - b.ordre).map((p) => {
      const m = p.member_id ? members.get(p.member_id) : null;
      return { ...p, castell_id: c.id, member_nom: m ? nomMostrar(m) : null, alcada_cm: m?.alcada_cm ?? null, alcada_espatlla_cm: m?.alcada_espatlla_cm ?? null, alcada_mans_cm: m?.alcada_mans_cm ?? null, ...(lesioActiva(m) ? { lesio: true } : {}) };
    }),
  };
}

// ── Plantilles de pinya ───────────────────────────────────
export async function listTemplates() { const rows = await store.query('pinya_templates'); return rows.sort((a, b) => (b.builtin - a.builtin) || a.nom.localeCompare(b.nom)); }
export const templateById = (id) => store.get('pinya_templates', String(id));
export async function templateByNom(nom) { const r = await store.query('pinya_templates', { where: [['nom_lc', '==', String(nom).toLowerCase()]], limit: 1 }); return r[0] || null; }
/** Crea una plantilla o, si ja n'hi ha una amb el mateix nom, l'actualitza (tret que `onlyIfMissing`) */
export async function upsertTemplate({ nom, descripcio, estructura, builtin = 0, onlyIfMissing = false }) {
  const cur = await templateByNom(nom);
  if (cur) { if (!onlyIfMissing) await store.update('pinya_templates', cur.id, { descripcio, estructura, updated_at: now() }); return templateById(cur.id); }
  const id = await store.add('pinya_templates', { nom, nom_lc: nom.toLowerCase(), descripcio, estructura, builtin, created_at: now(), updated_at: now() });
  return templateById(id);
}
export async function updateTemplate(id, patch) {
  const p = { ...patch, updated_at: now() };
  if (p.nom) p.nom_lc = p.nom.toLowerCase();
  await store.update('pinya_templates', String(id), p);
  return templateById(id);
}
export async function deleteTemplate(id) { const t = await templateById(id); if (t) await store.delete('pinya_templates', t.id); }

// ── Castells oficials per tram ────────────────────────────
export const TRAM_PREFIX = 'tram:';
export async function listTrams() { const rows = await store.query('trams'); return rows.sort((a, b) => (b.created_at || '').localeCompare(a.created_at || '')); }
export const tramById = (id) => store.get('trams', String(id));
export async function createTram({ nom, notes = '' }) { const id = await store.add('trams', { nom, notes, created_at: now() }); return tramById(id); }
export async function updateTram(id, patch) { await store.update('trams', String(id), patch); return tramById(id); }
export async function deleteTram(id) {
  for (const c of await store.query('castells', { where: [['event_id', '==', TRAM_PREFIX + id]] })) await store.delete('castells', c.id);
  await store.delete('trams', String(id));
}

// ── Grups d'avisos ────────────────────────────────────────
export async function listGroups() { const rows = await store.query('grups'); return rows.sort((a, b) => a.nom.localeCompare(b.nom, 'ca')); }
export const groupById = (id) => store.get('grups', String(id));
export const INSTRUMENTS = ['gralla', 'tabal'];
export async function createGroup({ nom, member_ids = [], descripcio = '', tipus = 'estatic', rols = [], canalla = false, instruments = [] }) {
  const id = await store.add('grups', { nom, descripcio, tipus: tipus === 'dinamic' ? 'dinamic' : 'estatic', member_ids: member_ids.map(String), rols: rols.map(String), canalla: !!canalla, instruments: instruments.filter((i) => INSTRUMENTS.includes(i)), created_at: now() });
  return groupById(id);
}
export async function updateGroup(id, patch) {
  if (patch.member_ids) patch.member_ids = patch.member_ids.map(String);
  if (patch.rols) patch.rols = patch.rols.map(String);
  if (patch.instruments) patch.instruments = patch.instruments.filter((i) => INSTRUMENTS.includes(i));
  if (patch.tipus) patch.tipus = patch.tipus === 'dinamic' ? 'dinamic' : 'estatic';
  if (patch.exclosos) patch.exclosos = patch.exclosos.map(String);
  await store.update('grups', String(id), patch); return groupById(id);
}
export const deleteGroup = (id) => store.delete('grups', String(id));
/** Membres d'un grup: els triats a mà (estàtic) o els que compleixen els criteris (dinàmic: rols, canalla, instruments) */
/** Membres d'un grup d'avisos. `actius`: la llista de membres ja carregada (per no llegir-la un cop per grup) */
export async function groupMembers(g, actius = null) {
  actius ||= await listMembers();
  if (g.tipus !== 'dinamic') { const ids = new Set(g.member_ids || []); return actius.filter((m) => ids.has(m.id)); }
  const rols = new Set(g.rols || []); const inst = new Set(g.instruments || []); const exclosos = new Set(g.exclosos || []);
  return actius.filter((m) => !exclosos.has(m.id) && (rols.has(m.rol) || (g.canalla && m.es_canalla) || (inst.size && (safeArr(m.instruments)).some((i) => inst.has(i)))));
}
const safeArr = (v) => (Array.isArray(v) ? v : []);

// ── Comptes vinculats (canalla) ───────────────────────────
/** Membres pels quals aquest membre pot respondre (els que el tenen com a tutor/a) */
export async function vinculatsOf(memberId) {
  const rows = await store.query('members', { where: [['tutors', 'array-contains', String(memberId)]] });
  return rows.filter((m) => m.actiu).sort(byNom);
}
export async function canActFor(userId, memberId) {
  if (String(userId) === String(memberId)) return true;
  const m = await memberById(memberId);
  return !!m && Array.isArray(m.tutors) && m.tutors.includes(String(userId));
}

// ── Inscripcions a l'àpat i l'autocar d'una activitat ──────
export const MENUS = { basal: 'Normal', vegetaria: 'Vegetarià', vega: 'Vegà', sense_gluten: 'Sense gluten', sense_lactosa: 'Sense lactosa' };
const insId = (e, m) => `${e}_${m}`;
export const inscripcioOf = (eventId, memberId) => store.get('inscripcions', insId(eventId, memberId));
export const inscripcionsByEvent = (eventId) => store.query('inscripcions', { where: [['event_id', '==', String(eventId)]] });
/** Crea o actualitza la inscripció d'un membre (àpat i/o autocar); `patch` només conté els camps a canviar */
export async function upsertInscripcio(ev, memberId, patch) {
  const id = insId(ev.id, memberId);
  const cur = await store.get('inscripcions', id);
  const base = cur || { event_id: String(ev.id), member_id: String(memberId), apat_ve: null, menu: '', convidats: [], observacions: '', autocar_ve: null, autocar_places: 1 };
  const row = { ...base, ...patch, updated_at: now() };
  await store.set('inscripcions', id, row);
  return { ...row, id };
}

// ── Subscripcions push ────────────────────────────────────
const subId = (endpoint) => crypto.createHash('sha256').update(endpoint).digest('base64url').slice(0, 32);
export const pushSubsOf = (memberId) => store.query('push_subscriptions', { where: [['member_id', '==', String(memberId)]] });
export async function upsertPushSub(memberId, sub, userAgent) {
  await store.set('push_subscriptions', subId(sub.endpoint), { member_id: String(memberId), endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth, user_agent: userAgent, created_at: now() });
}
export async function deletePushSub(memberId, endpoint) {
  if (endpoint) { const s = await store.get('push_subscriptions', subId(endpoint)); if (s && s.member_id === String(memberId)) await store.delete('push_subscriptions', s.id); return; }
  for (const s of await pushSubsOf(memberId)) await store.delete('push_subscriptions', s.id);
}
export const deletePushSubById = (id) => store.delete('push_subscriptions', id);

// ── Notificacions ─────────────────────────────────────────
export function addNotification(n) { return store.add('notifications', { llegit: 0, error: '', url: '', ...n, member_id: String(n.member_id), created_at: now() }); }
export async function inboxOf(memberId, limit = 100) {
  const rows = (await store.query('notifications', { where: [['member_id', '==', String(memberId)]] })).filter((n) => n.canal === 'app');
  rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
  const out = rows.slice(0, limit).map((n) => {
    const { event_id, event_titol, event_tipus, event_data, event_hora, event_lloc, ...rest } = n;
    const idFromUrl = (n.url || '').match(/^\/esdeveniments\/([^/]+)/)?.[1] || null;
    return { ...rest, event: event_id || idFromUrl ? { id: event_id || idFromUrl, titol: event_titol || null, tipus: event_tipus || null, data: event_data || null, hora_inici: event_hora || '', lloc: event_lloc || '' } : null };
  });
  return { notificacions: out, pendents: rows.filter((n) => !n.llegit).length };
}
export async function markInboxRead(memberId) {
  const rows = (await store.query('notifications', { where: [['member_id', '==', String(memberId)]] })).filter((n) => n.canal === 'app' && !n.llegit);
  for (const n of rows) await store.update('notifications', n.id, { llegit: 1 });
}
export async function notificationLog(limit = 300) {
  const rows = (await store.query('notifications', { orderBy: ['created_at', 'desc'], limit: limit * 3 })).filter((n) => n.canal !== 'app').slice(0, limit);
  const members = await membersMap(rows.map((r) => r.member_id));
  return rows.map((r) => { const m = members.get(r.member_id); return { ...r, nom: m?.nom || '', cognoms: m?.cognoms || '' }; });
}

// ── Recordatoris enviats ──────────────────────────────────
export const reminderSent = (eventId, kind) => store.get('reminders_sent', `${eventId}_${kind}`);
export const markReminder = (eventId, kind) => store.set('reminders_sent', `${eventId}_${kind}`, { event_id: String(eventId), kind, at: now() });

export { store };
