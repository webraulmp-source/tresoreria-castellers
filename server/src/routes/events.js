import { Router } from 'express';
import { getSetting, eventById, listEvents, temporades, createEvent, updateEvent, deleteEvent, deleteSerieFrom, eventExistsOn,
  attendanceOf, attendanceByEvent, upsertAttendance, attendanceSummary, listMembers, membersMap,
  castellsByEvent, castellById, createCastell, updateCastell, deleteCastell, savePositions, newPosition, castellWithMembers,
  MENUS, inscripcioOf, inscripcionsByEvent, upsertInscripcio, vinculatsOf, store,
  templateById, templateByNom, activeMemberIds, tramById, groupById, groupMembers, canActFor, disponibilitat, INSTRUMENTS, TRAM_PREFIX } from '../data.js';
import { requireAuth, requirePerm, can, canManageEvents, canManagePinyes, canSeeTronc, esPosicioTronc } from '../auth.js';
import { str, bool, intOrNull, todayStr, addDays, fmtDataLlarga, fmtData, nomMostrar, token } from '../util.js';
import { notify } from '../services/notify.js';
import { TIPUS_LABEL, buildCalendar } from '../services/ics.js';
import { descripcioCastell } from '../services/pinyaTemplates.js';
import { importa, desfesImportacio, creaProva, ordenaPerHora, PARTS } from '../services/importacio.js';
import { avisaBaixaPinya } from '../services/tecnica.js';

export const eventsRouter = Router();
eventsRouter.use(requireAuth);
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);

export const TIPUS = Object.keys(TIPUS_LABEL);
const FIELDS = ['titol', 'tipus', 'data', 'hora_inici', 'hora_fi', 'lloc', 'adreca', 'poblacio', 'descripcio', 'convocatoria_hora', 'convocatoria_lloc',
  'transport', 'castells_previstos', 'temporada', 'assistencia_oberta', 'limit_confirmacio', 'visible', 'cancelat', 'maps_url', 'apat', 'autocar', 'compartir_cotxe'];
const TIPUS_APAT = ['esmorzar', 'dinar', 'berenar', 'sopar'];
const dataHoraOk = (v) => !v || /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/.test(v);
const num = (v) => { const n = Number(String(v ?? '').replace(',', '.')); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : 0; };
/** Configuració de l'àpat (dinar, sopar…) d'una activitat */
function sanitizeApat(a) {
  if (!a || typeof a !== 'object' || !bool(a.actiu)) return null;
  const limit = str(a.limit); if (!dataHoraOk(limit)) throw new Error('Data límit de l\'àpat no vàlida');
  const menus = (Array.isArray(a.menus) ? a.menus : []).map(String).filter((m) => m in MENUS);
  return { actiu: 1, tipus: TIPUS_APAT.includes(a.tipus) ? a.tipus : 'dinar', lloc: str(a.lloc).slice(0, 200), hora: str(a.hora).slice(0, 5), preu: num(a.preu), preu_convidat: num(a.preu_convidat ?? a.preu), limit, menus: menus.length ? menus : Object.keys(MENUS), convidats: bool(a.convidats ?? true), notes: str(a.notes).slice(0, 1000) };
}
/** Configuració del desplaçament en autocar */
function sanitizeAutocar(a) {
  if (!a || typeof a !== 'object' || !bool(a.actiu)) return null;
  const limit = str(a.limit); if (!dataHoraOk(limit)) throw new Error('Data límit de l\'autocar no vàlida');
  return { actiu: 1, sortida_lloc: str(a.sortida_lloc).slice(0, 200), sortida_hora: str(a.sortida_hora).slice(0, 5), tornada_hora: str(a.tornada_hora).slice(0, 5), places: intOrNull(a.places) || 0, preu: num(a.preu), limit, convidats: bool(a.convidats ?? true), notes: str(a.notes).slice(0, 1000) };
}

function sanitize(body) {
  const out = {};
  for (const k of FIELDS) {
    if (!(k in body)) continue;
    let v = body[k];
    if (['assistencia_oberta', 'visible', 'cancelat', 'compartir_cotxe'].includes(k)) v = bool(v);
    else if (k === 'tipus') { v = str(v); if (!TIPUS.includes(v)) throw new Error('Tipus d\'activitat no vàlid'); }
    else if (k === 'data') { v = str(v); if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new Error('Data no vàlida'); }
    else if (k === 'limit_confirmacio') v = str(v) || null;
    else if (k === 'maps_url') { v = str(v); if (v && !/^https?:\/\//i.test(v)) throw new Error('L\'enllaç de Google Maps ha de començar per http'); }
    else if (k === 'apat') v = sanitizeApat(v);
    else if (k === 'autocar') v = sanitizeAutocar(v);
    else v = str(v);
    out[k] = v;
  }
  if (out.data && !out.temporada) out.temporada = out.data.slice(0, 4);
  return out;
}
/** «Assaig», «Actuació»… o «Activitat» per al tipus «altres» (per a textos d'avisos) */
export const etiqueta = (ev) => (ev.tipus === 'altres' ? 'Activitat' : TIPUS_LABEL[ev.tipus] || 'Activitat');
/** «dilluns 14 de desembre de 2026 a les 19:30 · Espai Tolrà» */
export const quan = (ev) => `${fmtDataLlarga(ev.data)}${ev.hora_inici ? ` a les ${ev.hora_inici}` : ''}${ev.lloc ? ` · ${ev.lloc}` : ''}`;
const horaOrThrow = (v) => { const h = str(v); if (h && !/^\d{2}:\d{2}$/.test(h)) throw new Error('Hora no vàlida'); return h; };
const ara = () => { const d = new Date(); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

/** Una pinya en esborrany (publicat = 0) només la veu qui gestiona pinyes; les antigues sense el camp es consideren publicades */
export const esPublicat = (c) => c.publicat !== 0;
const castellsVisibles = (castells, user) => (canManagePinyes(user) ? castells : castells.filter(esPublicat));

/** Consulta «camp in [valors]» per blocs de 30 (el màxim de Firestore) i agrupa el resultat per aquest camp */
async function perBlocs(col, camp, valors) {
  const out = new Map(valors.map((v) => [String(v), []]));
  for (let i = 0; i < valors.length; i += 30) {
    const rows = await store.query(col, { where: [[camp, 'in', valors.slice(i, i + 30).map(String)]] });
    for (const r of rows) out.get(String(r[camp]))?.push(r);
  }
  return out;
}
/**
 * Precàrrega per a una llista d'activitats: assistència, castells i inscripcions de totes en poques consultes,
 * els comptes vinculats de l'usuari un sol cop i els membres actius un sol cop (abans eren unes 3-5 consultes per activitat).
 */
async function precarrega(events, userId) {
  const ids = events.map((e) => String(e.id));
  const ambInscripcions = events.filter((e) => e.apat || e.autocar).map((e) => String(e.id));
  const [att, castells, inscripcions, vinculats, membres] = await Promise.all([
    perBlocs('attendance', 'event_id', ids), perBlocs('castells', 'event_id', ids), perBlocs('inscripcions', 'event_id', ambInscripcions),
    vinculatsOf(userId), listMembers(),
  ]);
  for (const l of castells.values()) l.sort((a, b) => a.ordre - b.ordre || String(a.created_at).localeCompare(String(b.created_at)));
  return { att, castells, inscripcions, vinculats, membres: new Map(membres.map((m) => [m.id, m])) };
}

/** Esdeveniment + resum d'assistència + castells + la resposta i posicions de l'usuari (`pre`: precàrrega de la llista) */
async function withSummary(ev, userId, user = null, pre = null) {
  const att = pre ? pre.att.get(String(ev.id)) || [] : await attendanceByEvent(ev.id);
  const mine = att.find((a) => a.member_id === userId) || null;
  const castells = castellsVisibles(pre ? pre.castells.get(String(ev.id)) || [] : await castellsByEvent(ev.id), user || { id: userId, permisos: new Set() });
  const myPos = castells.flatMap((c) => c.posicions.filter((p) => p.member_id === userId).map((p) => ({ posicio: p.nom, castell: c.nom, castell_id: c.id })));
  const musics = ev.musics || {};
  for (const inst of INSTRUMENTS) if ((musics[inst] || []).includes(userId)) myPos.push({ posicio: inst === 'gralla' ? 'Gralla' : 'Tabal', castell: 'Músics', castell_id: null });
  const vinculats = (pre ? pre.vinculats : await vinculatsOf(userId)).map((m) => { const a = att.find((x) => x.member_id === m.id) || null; return { id: m.id, nom_mostrar: nomMostrar(m), es_canalla: m.es_canalla, resposta: a?.resposta || null, hora_arribada: a?.hora_arribada ?? null, assistencia_real: a?.assistencia_real ?? null }; });
  return {
    ...ev, tipus_label: TIPUS_LABEL[ev.tipus], assistencia: attendanceSummary(att), vinculats,
    la_meva: mine && { resposta: mine.resposta, comentari: mine.comentari, assistencia_real: mine.assistencia_real ?? null, hora_arribada_prevista: mine.hora_arribada_prevista || '', hora_sortida_prevista: mine.hora_sortida_prevista || '', hora_arribada: mine.hora_arribada ?? null },
    castells: castells.map((c) => ({ id: c.id, nom: c.nom, ordre: c.ordre, estat: c.estat, hora: c.hora || '', neta: c.neta || 0, publicat: esPublicat(c) ? 1 : 0 })),
    les_meves_posicions: myPos,
    musics: await musicsAmbNoms(ev, att, pre?.membres),
    ...(ev.apat || ev.autocar ? await inscripcionsResum(ev, userId, pre) : {}),
  };
}
/** La inscripció pròpia (i dels vinculats) a l'àpat i l'autocar, més els totals */
async function inscripcionsResum(ev, userId, pre = null) {
  const totes = pre ? pre.inscripcions.get(String(ev.id)) || [] : await inscripcionsByEvent(ev.id);
  const actius = pre ? new Set(pre.membres.keys()) : new Set((await listMembers()).map((m) => m.id));
  const valides = totes.filter((i) => actius.has(i.member_id));
  const perMenu = {};
  let persones = 0, convidats = 0, places = 0;
  for (const i of valides) {
    if (ev.apat && i.apat_ve) { persones++; perMenu[i.menu || 'basal'] = (perMenu[i.menu || 'basal'] || 0) + 1; for (const c of i.convidats || []) { convidats++; perMenu[c.menu || 'basal'] = (perMenu[c.menu || 'basal'] || 0) + 1; } }
    if (ev.autocar && i.autocar_ve) places += i.autocar_places || 1;
  }
  const meva = totes.find((i) => i.member_id === userId) || null;
  return { inscripcio: meva && { apat_ve: meva.apat_ve, menu: meva.menu, convidats: meva.convidats || [], observacions: meva.observacions || '', autocar_ve: meva.autocar_ve, autocar_places: meva.autocar_places || 1 },
    inscripcions_resum: { apat: ev.apat ? { persones, convidats, total: persones + convidats, per_menu: perMenu } : null, autocar: ev.autocar ? { places, capacitat: ev.autocar.places || 0 } : null }, menus: MENUS };
}
const passatLimit = (limit) => limit && `${todayStr()}T${ara()}` > (limit.includes('T') ? limit : `${limit}T23:59`);
/** Músics de l'activitat amb noms i disponibilitat */
async function musicsAmbNoms(ev, att, membres = null) {
  const m = ev.musics || {};
  const ids = INSTRUMENTS.flatMap((i) => m[i] || []);
  if (!ids.length) return Object.fromEntries(INSTRUMENTS.map((i) => [i, []]));
  const members = membres || await membersMap(ids);
  const out = {};
  for (const inst of INSTRUMENTS) {
    out[inst] = (m[inst] || []).filter((id) => members.has(id)).map((id) => { const a = att.find((x) => x.member_id === id); const d = disponibilitat(a || null, ev.hora_inici || ''); return { id, nom_mostrar: nomMostrar(members.get(id)), disponibilitat: d.estat, disponibilitat_text: d.text }; });
  }
  return out;
}
async function loadEvent(req, res) {
  const ev = await eventById(req.params.id);
  if (!ev || (!ev.visible && !canManageEvents(req.user))) { res.status(404).json({ error: 'Activitat no trobada' }); return null; }
  return ev;
}
/** Propietari d'un castell: una activitat o un tram de castells objectiu ('tram:<id>', només tècnica) */
async function loadOwner(req, res) {
  if (req.params.id.startsWith(TRAM_PREFIX)) {
    if (!canManagePinyes(req.user)) { res.status(403).json({ error: 'No tens permisos per fer això' }); return null; }
    const t = await tramById(req.params.id.slice(TRAM_PREFIX.length));
    if (!t) { res.status(404).json({ error: 'Tram no trobat' }); return null; }
    return { id: TRAM_PREFIX + t.id, titol: t.nom, data: '', temporada: t.nom, visible: 1, cancelat: 0, isTram: true };
  }
  // les activitats ocultes només les veu qui les gestiona o prepara les pinyes
  const ev = await eventById(req.params.id);
  if (!ev || (!ev.visible && !canManageEvents(req.user) && !canManagePinyes(req.user))) { res.status(404).json({ error: 'Activitat no trobada' }); return null; }
  return ev;
}

/** Llista d'esdeveniments. ?from=YYYY-MM-DD&to=YYYY-MM-DD&tipus=assaig&temporada=2026&upcoming=1 */
eventsRouter.get('/', wrap(async (req, res) => {
  const rows = await listEvents({ from: req.query.from, to: req.query.to, tipus: TIPUS.includes(req.query.tipus) ? req.query.tipus : null, temporada: req.query.temporada, upcoming: req.query.upcoming === '1', visibleOnly: !canManageEvents(req.user), limit: Math.min(500, Number(req.query.limit) || 500) });
  const pre = await precarrega(rows, req.user.id);
  res.json(await Promise.all(rows.map((ev) => withSummary(ev, req.user.id, req.user, pre))));
}));

eventsRouter.get('/temporades', wrap(async (req, res) => res.json(await temporades())));

eventsRouter.get('/:id', wrap(async (req, res) => {
  const ev = await loadEvent(req, res); if (!ev) return;
  const out = await withSummary(ev, req.user.id, req.user);
  const staff = canManageEvents(req.user);
  if (staff || can(req.user, 'veure_llista_assistents')) {
    const att = await attendanceByEvent(ev.id);
    const members = await membersMap(att.map((a) => a.member_id));
    out.respostes = att.filter((a) => members.get(a.member_id)?.actiu).map((a) => {
      const m = members.get(a.member_id);
      return { member_id: a.member_id, resposta: a.resposta, comentari: staff || a.member_id === req.user.id ? a.comentari : '', assistencia_real: a.assistencia_real ?? null,
        hora_arribada_prevista: a.hora_arribada_prevista || '', hora_sortida_prevista: a.hora_sortida_prevista || '', hora_arribada: a.hora_arribada ?? null, updated_at: a.updated_at,
        nom: m.nom, cognoms: m.cognoms, malnom: m.malnom, posicio_tronc: canSeeTronc(req.user) ? m.posicio_tronc || '' : '', es_canalla: m.es_canalla, nom_mostrar: nomMostrar(m) };
    }).sort((a, b) => a.resposta.localeCompare(b.resposta) || a.nom.localeCompare(b.nom, 'ca'));
    if (staff) {
      const answered = new Set(att.map((a) => a.member_id));
      out.sense_resposta = (await listMembers()).filter((m) => !answered.has(m.id)).map((m) => ({ member_id: m.id, nom: m.nom, cognoms: m.cognoms, malnom: m.malnom, telefon: m.telefon, posicio_tronc: canSeeTronc(req.user) ? m.posicio_tronc || '' : '', es_canalla: m.es_canalla, nom_mostrar: nomMostrar(m) }));
    }
  }
  res.json(out);
}));

eventsRouter.post('/', requirePerm('gestionar_activitats'), wrap(async (req, res) => {
  let data;
  try { data = sanitize(req.body || {}); } catch (e) { return res.status(400).json({ error: e.message }); }
  if (!data.titol || !data.data) return res.status(400).json({ error: 'El títol i la data són obligatoris' });
  const ev = await createEvent({ tipus: 'assaig', ...data, created_by: req.user.id });
  if (req.body.notificar && ev.visible) {
    await notify({ memberIds: await activeMemberIds({ withAccount: true }), tipus: 'nou_esdeveniment', titol: `${etiqueta(ev)}: ${ev.titol}`,
      cos: `Nova activitat al calendari: ${quan(ev)}. Confirma si vindràs!`, url: `/esdeveniments/${ev.id}`, event: ev });
  }
  res.status(201).json(await withSummary(ev, req.user.id, req.user));
}));

/** Crea assaigs recurrents: { titol, dies:[2,5], hora_inici, hora_fi, lloc, from, to } */
eventsRouter.post('/recurrent', requirePerm('gestionar_activitats'), wrap(async (req, res) => {
  const b = req.body || {};
  const dies = (Array.isArray(b.dies) ? b.dies : []).map(Number).filter((d) => d >= 0 && d <= 6);
  if (!dies.length || !b.from || !b.to) return res.status(400).json({ error: 'Cal indicar els dies de la setmana i el període' });
  if (b.to < b.from) return res.status(400).json({ error: 'La data final és anterior a la inicial' });
  const serie = token(8);
  let n = 0;
  for (let d = b.from; d <= b.to; d = addDays(d, 1)) {
    if (!dies.includes(new Date(d + 'T12:00:00').getDay())) continue;
    if (!b.duplicar && await eventExistsOn('assaig', d)) continue;
    await createEvent({ titol: str(b.titol) || 'Assaig', tipus: 'assaig', data: d, hora_inici: str(b.hora_inici), hora_fi: str(b.hora_fi), lloc: str(b.lloc), adreca: str(b.adreca), poblacio: str(b.poblacio), descripcio: str(b.descripcio), temporada: str(b.temporada) || d.slice(0, 4), serie_id: serie, created_by: req.user.id });
    n++;
  }
  res.status(201).json({ creats: n, serie_id: serie });
}));

eventsRouter.put('/:id', requirePerm('gestionar_activitats'), wrap(async (req, res) => {
  const ev = await eventById(req.params.id);
  if (!ev) return res.status(404).json({ error: 'Activitat no trobada' });
  let data;
  try { data = sanitize(req.body || {}); } catch (e) { return res.status(400).json({ error: e.message }); }
  const fresh = Object.keys(data).length ? await updateEvent(ev.id, data) : ev;
  if (req.body.notificar && fresh.visible) {
    const cancelat = fresh.cancelat && !ev.cancelat;
    const ids = (await attendanceByEvent(ev.id)).filter((a) => a.resposta !== 'no').map((a) => a.member_id);
    const dest = req.body.notificar === 'tots' ? await activeMemberIds({ withAccount: true }) : ids;
    await notify({ memberIds: dest, tipus: 'canvi_esdeveniment',
      titol: cancelat ? `Cancel·lat: ${etiqueta(fresh).toLowerCase()} ${fresh.titol}` : `Canvis: ${etiqueta(fresh).toLowerCase()} ${fresh.titol}`,
      cos: cancelat ? `${etiqueta(fresh)} «${fresh.titol}» del ${fmtDataLlarga(fresh.data)}: s'ha cancel·lat.` : `${str(req.body.missatge) || 'S\'han actualitzat les dades'} · ${quan(fresh)}.`,
      url: `/esdeveniments/${fresh.id}`, event: fresh });
  }
  res.json(await withSummary(fresh, req.user.id, req.user));
}));

eventsRouter.delete('/:id', requirePerm('gestionar_activitats'), wrap(async (req, res) => {
  const ev = await eventById(req.params.id);
  if (!ev) return res.status(404).json({ error: 'Activitat no trobada' });
  if (req.query.serie === '1' && ev.serie_id) await deleteSerieFrom(ev.serie_id, ev.data); else await deleteEvent(ev.id);
  res.json({ ok: true });
}));

/** Fitxer .ics d'una sola activitat */
eventsRouter.get('/:id/ics', wrap(async (req, res) => {
  const ev = await loadEvent(req, res); if (!ev) return;
  res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="activitat-${ev.id}.ics"`);
  res.send(await buildCalendar([ev], { name: ev.titol }));
}));

/** Enviar un missatge als membres relacionats amb l'activitat */
eventsRouter.post('/:id/missatge', requirePerm('gestionar_activitats'), wrap(async (req, res) => {
  const ev = await eventById(req.params.id);
  if (!ev) return res.status(404).json({ error: 'Activitat no trobada' });
  const { destinataris = 'tots', titol, cos, grup_id } = req.body || {};
  if (!str(cos)) return res.status(400).json({ error: 'El missatge és buit' });
  const att = await attendanceByEvent(ev.id);
  let ids;
  if (grup_id) { const g = await groupById(grup_id); if (!g) return res.status(404).json({ error: 'Grup no trobat' }); ids = (await groupMembers(g)).map((m) => m.id); }
  else if (destinataris === 'confirmats') ids = att.filter((a) => a.resposta === 'si').map((a) => a.member_id);
  else if (destinataris === 'potser') ids = att.filter((a) => a.resposta === 'potser').map((a) => a.member_id);
  else if (destinataris === 'sense_resposta') { const done = new Set(att.map((a) => a.member_id)); ids = (await activeMemberIds({ withAccount: true })).filter((id) => !done.has(id)); }
  else ids = await activeMemberIds({ withAccount: true });
  res.json(await notify({ memberIds: ids, tipus: 'missatge', titol: str(titol) && str(titol) !== ev.titol ? str(titol) : `Missatge de ${req.user.nom} sobre ${etiqueta(ev).toLowerCase() === 'activitat' ? 'l\'activitat' : `${etiqueta(ev).match(/^[aeiou]/i) ? 'l\'' : 'la '}${etiqueta(ev).toLowerCase()}`}`, cos: str(cos), url: `/esdeveniments/${ev.id}`, event: ev }));
}));

/** Músics de l'actuació: { gralla: [ids], tabal: [ids], notificar } */
eventsRouter.put('/:id/musics', requirePerm('gestionar_activitats', 'gestionar_pinyes'), wrap(async (req, res) => {
  const ev = await eventById(req.params.id);
  if (!ev) return res.status(404).json({ error: 'Activitat no trobada' });
  const abans = ev.musics || {};
  const musics = {};
  for (const inst of INSTRUMENTS) musics[inst] = [...new Set((Array.isArray(req.body[inst]) ? req.body[inst] : abans[inst] || []).map(String))];
  const fresh = await updateEvent(ev.id, { musics });
  res.locals.audit = { accio: 'Ha canviat els músics', detall: INSTRUMENTS.map((i) => `${i}: ${musics[i].length}`).join(' · '), event: ev };
  if (req.body.notificar) {
    for (const inst of INSTRUMENTS) {
      const nous = musics[inst].filter((id) => !(abans[inst] || []).includes(id));
      if (nous.length) await notify({ memberIds: nous, tipus: 'pinya', titol: `Toques ${inst === 'gralla' ? 'la gralla' : 'el tabal'}: ${ev.titol}`, cos: `${etiqueta(ev)} «${ev.titol}» del ${fmtDataLlarga(ev.data)}: ets dels músics (${inst}).`, url: `/esdeveniments/${ev.id}`, event: ev });
    }
  }
  res.json(await withSummary(fresh, req.user.id, req.user));
}));

// ── Assistència ────────────────────────────────────────────
eventsRouter.post('/:id/assistencia', wrap(async (req, res) => {
  const ev = await loadEvent(req, res); if (!ev) return;
  const staff = canManageEvents(req.user);
  const memberId = req.body.member_id ? String(req.body.member_id) : req.user.id;
  if (!staff && !(await canActFor(req.user.id, memberId))) return res.status(403).json({ error: 'No pots respondre per aquesta persona' });
  const resposta = String(req.body.resposta || '');
  if (!['si', 'no', 'potser'].includes(resposta)) return res.status(400).json({ error: 'Resposta no vàlida' });
  if (!staff) {
    if (!ev.assistencia_oberta || ev.cancelat) return res.status(400).json({ error: 'Les confirmacions d\'aquesta activitat estan tancades' });
    if (ev.limit_confirmacio && `${todayStr()}T${ara()}` > ev.limit_confirmacio) return res.status(400).json({ error: 'El termini de confirmació ha acabat. Parla amb la tècnica.' });
    if (ev.data < todayStr()) return res.status(400).json({ error: 'Aquesta activitat ja ha passat' });
  }
  let tard, abans;
  try { tard = resposta === 'no' ? '' : horaOrThrow(req.body.hora_arribada_prevista); abans = resposta === 'no' ? '' : horaOrThrow(req.body.hora_sortida_prevista); }
  catch (e) { return res.status(400).json({ error: e.message }); }
  const anterior = await attendanceOf(ev.id, memberId);
  const nova = await upsertAttendance(ev, memberId, { resposta, comentari: str(req.body.comentari), hora_arribada_prevista: tard, hora_sortida_prevista: abans, respost_per: memberId === req.user.id ? null : req.user.id });
  // Si era col·locat en alguna pinya i ara no hi serà, s'avisa la tècnica (un error de l'avís no fa fallar la resposta)
  try { await avisaBaixaPinya({ ev, memberId, abans: anterior, despres: nova, actorId: req.user.id }); } catch (e) { console.error('[baixa pinya]', e.message); }
  const RESP = { si: 'Vinc', no: 'No vinc', potser: 'Potser' };
  res.locals.audit = { accio: memberId === req.user.id ? `Ha respost «${RESP[resposta]}»` : `Ha respost «${RESP[resposta]}» per un altre membre`, detall: [tard && `arriba a les ${tard}`, abans && `marxa a les ${abans}`, str(req.body.comentari)].filter(Boolean).join(' · '), event: ev, target_id: memberId === req.user.id ? '' : memberId };
  res.json(await withSummary(ev, req.user.id, req.user));
}));

/** Confirmació d'arribada («he arribat») pel propi membre, el mateix dia de l'activitat */
eventsRouter.post('/:id/arribada', wrap(async (req, res) => {
  const ev = await loadEvent(req, res); if (!ev) return;
  const staff = canManageEvents(req.user);
  const memberId = req.body.member_id ? String(req.body.member_id) : req.user.id;
  if (!staff && !(await canActFor(req.user.id, memberId))) return res.status(403).json({ error: 'No pots confirmar l\'arribada d\'aquesta persona' });
  if (!staff && ev.data !== todayStr()) return res.status(400).json({ error: 'Només pots confirmar l\'arribada el dia de l\'activitat' });
  if (ev.cancelat) return res.status(400).json({ error: 'L\'activitat està cancel·lada' });
  const hora = req.body.desfer ? null : ara();
  const cur = await attendanceOf(ev.id, memberId);
  await upsertAttendance(ev, memberId, { resposta: cur?.resposta || 'si', assistencia_real: hora ? 1 : null, hora_arribada: hora });
  res.locals.audit = { accio: hora ? 'Ha confirmat l\'arribada' : 'Ha desfet la confirmació d\'arribada', detall: hora || '', event: ev, target_id: memberId === req.user.id ? '' : memberId };
  res.json(await withSummary(ev, req.user.id, req.user));
}));

// ── Àpat i autocar ─────────────────────────────────────────
/** Apuntar-se (o un vinculat) a l'àpat i/o l'autocar: { member_id?, apat_ve, menu, convidats:[{nom, menu}], observacions, autocar_ve, autocar_places } */
eventsRouter.post('/:id/inscripcio', wrap(async (req, res) => {
  const ev = await loadEvent(req, res); if (!ev) return;
  if (!ev.apat && !ev.autocar) return res.status(400).json({ error: 'Aquesta activitat no té àpat ni autocar' });
  const staff = canManageEvents(req.user);
  const memberId = req.body.member_id ? String(req.body.member_id) : req.user.id;
  if (!staff && !(await canActFor(req.user.id, memberId))) return res.status(403).json({ error: 'No pots apuntar aquesta persona' });
  if (ev.cancelat) return res.status(400).json({ error: 'L\'activitat està cancel·lada' });
  const b = req.body || {}; const patch = {}; const detall = [];
  if (ev.apat && ('apat_ve' in b || 'menu' in b || 'convidats' in b || 'observacions' in b)) {
    if (!staff && passatLimit(ev.apat.limit)) return res.status(400).json({ error: `El termini per apuntar-se ${ev.apat.tipus === 'sopar' ? 'al sopar' : 'al dinar'} ha acabat` });
    if ('apat_ve' in b) patch.apat_ve = b.apat_ve === null ? null : bool(b.apat_ve);
    if ('menu' in b) { const m = str(b.menu); if (m && !ev.apat.menus.includes(m)) return res.status(400).json({ error: 'Menú no vàlid' }); patch.menu = m; }
    if ('convidats' in b) {
      if (!ev.apat.convidats && Array.isArray(b.convidats) && b.convidats.length) return res.status(400).json({ error: 'En aquesta activitat no es poden portar convidats' });
      patch.convidats = (Array.isArray(b.convidats) ? b.convidats : []).slice(0, 20).map((c) => ({ nom: str(c?.nom).slice(0, 80), menu: ev.apat.menus.includes(str(c?.menu)) ? str(c.menu) : ev.apat.menus[0] })).filter((c) => c.nom);
    }
    if ('observacions' in b) patch.observacions = str(b.observacions).slice(0, 500);
    detall.push(patch.apat_ve === 0 ? 'no ve a l\'àpat' : patch.apat_ve ? `àpat${patch.menu ? ` (${MENUS[patch.menu] || patch.menu})` : ''}${patch.convidats?.length ? ` + ${patch.convidats.length} convidats` : ''}` : '');
  }
  if (ev.autocar && ('autocar_ve' in b || 'autocar_places' in b)) {
    if (!staff && passatLimit(ev.autocar.limit)) return res.status(400).json({ error: 'El termini per apuntar-se a l\'autocar ha acabat' });
    if ('autocar_ve' in b) patch.autocar_ve = b.autocar_ve === null ? null : bool(b.autocar_ve);
    if ('autocar_places' in b) { const n = Math.max(1, Math.min(20, intOrNull(b.autocar_places) || 1)); if (n > 1 && !ev.autocar.convidats) return res.status(400).json({ error: 'En aquest autocar no es poden reservar places per a convidats' }); patch.autocar_places = n; }
    detall.push(patch.autocar_ve === 0 ? 'no va amb autocar' : patch.autocar_ve ? `autocar${patch.autocar_places > 1 ? ` (${patch.autocar_places} places)` : ''}` : '');
  }
  await upsertInscripcio(ev, memberId, patch);
  res.locals.audit = { accio: memberId === req.user.id ? 'S\'ha apuntat a l\'àpat o l\'autocar' : 'Ha apuntat un altre membre a l\'àpat o l\'autocar', detall: detall.filter(Boolean).join(' · '), event: ev, target_id: memberId === req.user.id ? '' : memberId };
  res.json(await withSummary(ev, req.user.id, req.user));
}));
/** Llista d'inscrits amb menús i convidats (qui gestiona activitats) */
eventsRouter.get('/:id/inscripcions', requirePerm('gestionar_activitats'), wrap(async (req, res) => {
  const ev = await loadEvent(req, res); if (!ev) return;
  const rows = await inscripcionsByEvent(ev.id);
  const members = await membersMap(rows.map((r) => r.member_id));
  res.json(rows.filter((r) => members.get(r.member_id)?.actiu).map((r) => { const m = members.get(r.member_id); return { ...r, nom_mostrar: nomMostrar(m), telefon: m.telefon || '', es_canalla: m.es_canalla }; }).sort((a, b) => a.nom_mostrar.localeCompare(b.nom_mostrar, 'ca')));
}));

/** Passar llista: { member_id, present: true|false|null, hora? } o { llista: [{member_id, present}] } */
eventsRouter.post('/:id/passar-llista', requirePerm('gestionar_activitats'), wrap(async (req, res) => {
  const ev = await eventById(req.params.id);
  if (!ev) return res.status(404).json({ error: 'Activitat no trobada' });
  const items = Array.isArray(req.body.llista) ? req.body.llista : [req.body];
  // només membres que existeixen (evita registres d'assistència sense membre)
  const existents = await membersMap(items.map((it) => it.member_id));
  if (!items.length || items.some((it) => !it.member_id || !existents.has(String(it.member_id)))) return res.status(400).json({ error: 'Falta el membre o no existeix' });
  for (const it of items) {
    const present = it.present === null || it.present === undefined ? null : bool(it.present);
    const cur = await attendanceOf(ev.id, it.member_id);
    // Si no havia respost, la resposta queda coherent amb la presència
    await upsertAttendance(ev, it.member_id, { resposta: cur?.resposta || (present === 1 ? 'si' : 'no'), assistencia_real: present, hora_arribada: present === 1 ? (cur?.hora_arribada || str(it.hora) || ara()) : null });
  }
  const un = items.length === 1 ? items[0] : null;
  res.locals.audit = { accio: 'Ha passat llista', detall: un ? (un.present === null || un.present === undefined ? 'sense marcar' : bool(un.present) ? `present${str(un.hora) ? ` a les ${str(un.hora)}` : ''}` : 'absent') : `${items.length} membres`, event: ev, target_id: un ? String(un.member_id) : '' };
  res.json({ ok: true, ...(await withSummary(ev, req.user.id, req.user)) });
}));

// ── Castells i pinyes ──────────────────────────────────────
/** Afegeix a cada posició assignada l'estat de disponibilitat del membre a l'hora del castell, i un resum de conflictes */
async function ambDisponibilitat(c, ownerId, attPre = null) {
  if (ownerId.startsWith(TRAM_PREFIX)) return c;
  const att = attPre || new Map((await attendanceByEvent(ownerId)).map((a) => [a.member_id, a]));
  const conflictes = [];
  const posicions = c.posicions.map((p) => {
    if (!p.member_id) return p;
    const d = disponibilitat(att.get(p.member_id) || null, c.hora || '');
    if (d.estat !== 'ok') conflictes.push({ member_id: p.member_id, nom: p.member_nom, posicio: p.nom, estat: d.estat, text: d.text });
    return { ...p, disponibilitat: d.estat, disponibilitat_text: d.text };
  });
  // Quanta gent de la colla hi ha a aquesta hora (ha dit que ve i no arriba tard ni marxa abans)
  const presents = [...att.values()].filter((a) => disponibilitat(a, c.hora || '').estat === 'ok').length;
  return { ...c, posicions, conflictes, presents_a_lhora: presents };
}
/** L'assistència de l'activitat i els membres de totes les proves, en dues consultes (en lloc d'unes quantes per prova) */
async function precarregaCastells(castells, ownerId) {
  const att = ownerId.startsWith(TRAM_PREFIX) ? null : new Map((await attendanceByEvent(ownerId)).map((a) => [a.member_id, a]));
  const membres = await membersMap(castells.flatMap((c) => c.member_ids || []));
  return { att, membres };
}
/** Castell per a l'app. `pre` (opcional): { att, membres } ja carregats per a totes les proves de l'activitat */
const outCastell = async (c, ownerId = c.event_id, pre = null) => {
  const w = await castellWithMembers(c, pre?.membres); if (!w) return w;
  const desfer = c.importacio_anterior ? { origen: c.importacio_anterior.origen, at: c.importacio_anterior.at } : null;
  return { ...(await ambDisponibilitat({ ...w, descripcio: descripcioCastell(w.nom) }, ownerId, pre?.att)), member_ids: undefined, importacio_anterior: undefined, avisos: c.avisos || [], desfer };
};
/** Els castellers veuen la pinya però no el tronc: s'amaga qui va a cada posició del tronc i del pom (tret de la seva) i els avisos de disponibilitat */
function perRol(c, user) {
  if (!c || canSeeTronc(user)) return c;
  const posicions = c.posicions.map((p) => (esPosicioTronc(p) && p.member_id && p.member_id !== user.id
    ? { ...p, member_id: null, member_nom: null, alcada_cm: null, alcada_espatlla_cm: null, alcada_mans_cm: null, ocult: true, disponibilitat: undefined, disponibilitat_text: undefined, lesio: undefined }
    : { ...p, alcada_cm: null, alcada_espatlla_cm: null, alcada_mans_cm: null, disponibilitat: undefined, disponibilitat_text: undefined, lesio: undefined }));
  return { ...c, posicions, conflictes: [], avisos: [], desfer: null, tronc_ocult: true };
}
async function loadCastell(req, res) {
  const c = await castellById(req.params.cid);
  if (!c || c.event_id !== req.params.id) { res.status(404).json({ error: 'Castell no trobat' }); return null; }
  return c;
}

eventsRouter.get('/:id/castells', wrap(async (req, res) => {
  const owner = await loadOwner(req, res); if (!owner) return;
  const castells = castellsVisibles(await castellsByEvent(owner.id), req.user);
  const pre = await precarregaCastells(castells, owner.id);
  res.json((await Promise.all(castells.map((c) => outCastell(c, owner.id, pre)))).map((c) => perRol(c, req.user)));
}));

/** Pissarra de l'assaig: les proves en l'ordre de la pissarra, amb qui no hi serà a cada una */
async function pissarraOut(ev, user) {
  const visibles = castellsVisibles(await castellsByEvent(ev.id), user);
  const pre = await precarregaCastells(visibles, ev.id);
  const castells = await Promise.all(visibles.map((c) => outCastell(c, ev.id, pre)));
  castells.sort((a, b) => a.ordre - b.ordre || (a.hora || '99').localeCompare(b.hora || '99'));
  return castells.map((c) => ({ id: c.id, nom: c.nom, descripcio: c.descripcio, estat: c.estat, hora: c.hora || '', durada: c.durada || 0, neta: c.neta || 0, publicat: esPublicat(c) ? 1 : 0, notes: c.notes, ordre: c.ordre,
    total: c.posicions.length, assignats: c.posicions.filter((p) => p.member_id).length, conflictes: canSeeTronc(user) ? c.conflictes : [], presents_a_lhora: c.presents_a_lhora }));
}
eventsRouter.get('/:id/pissarra', wrap(async (req, res) => {
  const ev = await loadEvent(req, res); if (!ev) return;
  res.json(await pissarraOut(ev, req.user));
}));
const aMinuts = (h) => { const m = /^(\d{2}):(\d{2})$/.exec(h || ''); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
const aHora = (min) => `${String(Math.floor((min % 1440) / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
/**
 * Reordenar la pissarra i encadenar les hores: { ids?: [castell ids en ordre], des_de?: id, hora?: 'HH:MM', cadena?: bool }
 * - ids: nou ordre de les proves
 * - des_de + hora: posa aquesta hora a la prova i, amb cadena, recalcula les següents (hora anterior + durada)
 * - cadena sola: recalcula totes les hores a partir de la primera prova (o de l'hora d'inici de l'activitat)
 */
eventsRouter.put('/:id/pissarra', requirePerm('gestionar_pinyes'), wrap(async (req, res) => {
  const ev = await loadEvent(req, res); if (!ev) return;
  let castells = (await castellsByEvent(ev.id)).sort((a, b) => a.ordre - b.ordre);
  const b = req.body || {};
  if (Array.isArray(b.ids) && b.ids.length) {
    const pos = new Map(b.ids.map((id, i) => [String(id), i]));
    castells.sort((x, y) => (pos.has(x.id) ? pos.get(x.id) : 1000 + x.ordre) - (pos.has(y.id) ? pos.get(y.id) : 1000 + y.ordre));
  }
  const canvis = new Map();
  castells.forEach((c, i) => { if (c.ordre !== i + 1) { c.ordre = i + 1; canvis.set(c.id, { ...(canvis.get(c.id) || {}), ordre: i + 1 }); } });
  if (b.des_de && b.hora !== undefined) {
    const h = str(b.hora); if (h && !/^([01]\d|2[0-3]):[0-5]\d$/.test(h)) return res.status(400).json({ error: 'Hora no vàlida' });
    const c = castells.find((x) => x.id === String(b.des_de)); if (!c) return res.status(404).json({ error: 'Prova no trobada' });
    c.hora = h; canvis.set(c.id, { ...(canvis.get(c.id) || {}), hora: h });
  }
  if (bool(b.cadena)) {
    const start = b.des_de ? castells.findIndex((x) => x.id === String(b.des_de)) : 0;
    // L'horari comença on començava (l'hora més primerenca de la pissarra) o a l'hora d'inici de l'activitat
    const primera = castells.map((x) => aMinuts(x.hora)).filter((m) => m !== null).sort((x, y) => x - y)[0] ?? null;
    let cursor = b.des_de ? (aMinuts(castells[start]?.hora) ?? primera ?? aMinuts(ev.hora_inici)) : (primera ?? aMinuts(ev.hora_inici));
    for (let i = Math.max(0, start); i < castells.length && cursor !== null; i++) {
      const c = castells[i]; const h = aHora(cursor);
      if (c.hora !== h) { c.hora = h; canvis.set(c.id, { ...(canvis.get(c.id) || {}), hora: h }); }
      cursor += c.durada || 5;
    }
  }
  for (const [id, patch] of canvis) await updateCastell(id, patch);
  if (b.des_de && b.hora !== undefined && !bool(b.cadena)) await ordenaPerHora(ev.id); // sense cadena, l'ordre segueix les hores
  if (canvis.size) res.locals.audit = { accio: b.ids ? 'Ha reordenat la pissarra' : 'Ha canviat les hores de la pissarra', detall: `${canvis.size} proves`, event: ev };
  res.json(await pissarraOut(ev, req.user));
}));
/** Nou castell: a partir d'una plantilla (pel nom o template_id) o copiant un castell existent (copia_de), p. ex. un castell objectiu */
eventsRouter.post('/:id/castells', requirePerm('gestionar_pinyes'), wrap(async (req, res) => {
  const ev = await loadOwner(req, res); if (!ev) return;
  let nom = str(req.body.nom);
  let posicions = null;
  if (req.body.copia_de) {
    const src = await castellById(req.body.copia_de);
    if (!src) return res.status(404).json({ error: 'El castell a copiar no existeix' });
    nom = nom || src.nom;
    posicions = src.posicions.map((p) => ({ ...p, member_id: req.body.sense_gent ? null : p.member_id }));
  }
  if (!nom) return res.status(400).json({ error: 'Cal el nom del castell (p. ex. 3d7)' });
  const hora = str(req.body.hora); if (hora && !/^\d{2}:\d{2}$/.test(hora)) return res.status(400).json({ error: 'Hora no vàlida' });
  const c = await creaProva(ev, { nom, template_id: req.body.template_id || null, posicions, hora, notes: str(req.body.notes), durada: intOrNull(req.body.durada) ?? 5, neta: req.body.neta !== undefined ? bool(req.body.neta) : undefined });
  res.status(201).json(await outCastell(c, ev.id));
}));

eventsRouter.put('/:id/castells/:cid', requirePerm('gestionar_pinyes'), wrap(async (req, res) => {
  const c = await loadCastell(req, res); if (!c) return;
  const estat = str(req.body.estat) || c.estat;
  if (!['previst', 'descarregat', 'carregat', 'intent', 'intent_desmuntat'].includes(estat)) return res.status(400).json({ error: 'Estat no vàlid' });
  const patch = { nom: str(req.body.nom) || c.nom, estat, notes: 'notes' in req.body ? str(req.body.notes) : c.notes, ordre: intOrNull(req.body.ordre) ?? c.ordre };
  if (req.body.hora !== undefined) { const h = str(req.body.hora); if (h && !/^\d{2}:\d{2}$/.test(h)) return res.status(400).json({ error: 'Hora no vàlida' }); patch.hora = h; }
  const horaCanvia = patch.hora !== undefined && patch.hora !== c.hora;
  if (req.body.durada !== undefined) patch.durada = intOrNull(req.body.durada) ?? 5;
  if (req.body.neta !== undefined) patch.neta = bool(req.body.neta);
  // Publicar la pinya: fins llavors només la veu la tècnica. En publicar es pot avisar tothom que hi és col·locat
  let avisats = 0;
  if (req.body.publicat !== undefined) {
    patch.publicat = bool(req.body.publicat) ? 1 : 0;
    if (patch.publicat && !esPublicat(c) && req.body.notificar && !c.event_id.startsWith(TRAM_PREFIX)) {
      const ev = await eventById(c.event_id);
      const w = await castellWithMembers(c);
      avisats = await avisaPosicions(c, ev, w.posicions.filter((q) => q.member_id), 'La teva posició');
    }
    res.locals.audit = { accio: patch.publicat ? `Ha publicat la pinya del ${c.nom}` : `Ha despublicat la pinya del ${c.nom}`, detall: avisats ? `${avisats} avisats` : '' };
  }
  // Falques: { complet: { rengla: [cm, cm] }, neta: { rengla: [cm] } }
  if (req.body.falques !== undefined) {
    const f = req.body.falques && typeof req.body.falques === 'object' ? req.body.falques : {};
    const clean = {};
    for (const mode of ['complet', 'neta']) {
      clean[mode] = {};
      for (const [rengla, arr] of Object.entries(f[mode] || {})) {
        const sizes = (Array.isArray(arr) ? arr : []).map(Number).filter((n) => n > 0 && n <= 50);
        if (sizes.length) clean[mode][String(rengla).slice(0, 20)] = sizes;
      }
    }
    patch.falques = clean;
  }
  const actualitzat = await updateCastell(c.id, patch);
  if (horaCanvia && !c.event_id.startsWith(TRAM_PREFIX)) await ordenaPerHora(c.event_id);
  res.json({ ...(await outCastell(actualitzat, req.params.id)), avisats });
}));

eventsRouter.delete('/:id/castells/:cid', requirePerm('gestionar_pinyes'), wrap(async (req, res) => {
  const c = await loadCastell(req, res); if (!c) return;
  await deleteCastell(c.id);
  res.json({ ok: true });
}));

/** Grups de posició vàlids (els mateixos que a l'editor de plantilles) */
const GRUPS_POSICIO = ['pinya', 'folre', 'manilles', 'puntals', 'baixos', 'tronc', 'canalla', 'canta', 'referencia'];
/** Comprova que tots els membres que es volen col·locar existeixen i són actius */
async function membresValids(ids) {
  const uniq = [...new Set(ids.filter(Boolean).map(String))];
  if (!uniq.length) return true;
  const m = await membersMap(uniq);
  return uniq.every((id) => m.get(id)?.actiu);
}

/** Afegir una posició manualment */
eventsRouter.post('/:id/castells/:cid/posicions', requirePerm('gestionar_pinyes'), wrap(async (req, res) => {
  const c = await loadCastell(req, res); if (!c) return;
  const nom = str(req.body.nom);
  if (!nom) return res.status(400).json({ error: 'Cal el nom de la posició' });
  const grup = GRUPS_POSICIO.includes(req.body.grup) ? req.body.grup : 'pinya';
  const mid = grup !== 'referencia' && req.body.member_id ? String(req.body.member_id) : null;
  if (mid && !(await membresValids([mid]))) return res.status(400).json({ error: 'Aquest membre no existeix o és de baixa' });
  const ordre = c.posicions.reduce((m, p) => Math.max(m, p.ordre), 0) + 1;
  const p = newPosition({ nom, grup, tipus: str(req.body.tipus).slice(0, 20), etiqueta: str(req.body.etiqueta).slice(0, 14), rengla: str(req.body.rengla), ordre, x: Number(req.body.x) || 50, y: Number(req.body.y) || 85, nivell: intOrNull(req.body.nivell) || 0, member_id: mid });
  // un membre només pot ocupar una posició per castell (com en assignar-lo)
  const pos = c.posicions.map((q) => (mid && q.member_id === mid ? { ...q, member_id: null } : q));
  res.status(201).json(await outCastell(await savePositions(c, [...pos, p]), req.params.id));
}));

/**
 * Importar gent a aquesta prova: { origen: { tipus: 'castell'|'cataleg', id }, parts: ['tronc','canalla','pinya'], simula?: bool }
 * El que ja està pintat mana (vegeu services/importacio.js). Amb simula, només retorna què passaria.
 */
eventsRouter.post('/:id/castells/:cid/importa', requirePerm('gestionar_pinyes'), wrap(async (req, res) => {
  const c = await loadCastell(req, res); if (!c) return;
  const o = req.body?.origen || {};
  const parts = (Array.isArray(req.body?.parts) ? req.body.parts : []).filter((p) => PARTS.includes(p));
  if (!parts.length) return res.status(400).json({ error: 'Tria què vols importar: tronc, canalla i/o pinya' });
  let font, origen, falques = null;
  if (o.tipus === 'cataleg') {
    const t = await store.get('troncs', String(o.id || ''));
    if (!t) return res.status(404).json({ error: 'Tronc no trobat al catàleg' });
    font = t.posicions; falques = t.falques; origen = `${t.nom} (catàleg de troncs)`;
  } else {
    const src = await castellById(o.id);
    if (!src) return res.status(404).json({ error: 'La prova d\'origen no existeix' });
    if (src.id === c.id) return res.status(400).json({ error: 'No es pot importar una prova a ella mateixa' });
    font = src.posicions; falques = src.falques?.complet || null;
    if (src.event_id.startsWith(TRAM_PREFIX)) { const t = await tramById(src.event_id.slice(TRAM_PREFIX.length)); origen = `${src.nom} · ${t?.nom || 'castells objectiu'} (objectiu)`; }
    else { const e = await eventById(src.event_id); origen = `${src.nom}${src.hora ? ` de les ${src.hora}` : ''} · ${e ? `${etiqueta(e).toLowerCase()} del ${fmtData(e.data)}` : 'una altra activitat'}`; }
  }
  const simula = !!req.body?.simula;
  const r = await importa({ desti: c, font, parts, origen, falques, simula });
  if (!simula) res.locals.audit = { accio: `Ha importat ${parts.join(', ')} al ${c.nom}`, detall: `De ${origen}: ${r.resum.colocats} col·locats, ${r.resum.forats.length} forats`, event: c.event_id.startsWith(TRAM_PREFIX) ? null : await eventById(c.event_id) };
  res.json({ castell: perRol(await outCastell(r.castell, req.params.id), req.user), resum: r.resum, origen, simula });
}));

/** Desfer l'última importació d'aquesta prova */
eventsRouter.post('/:id/castells/:cid/importa/desfes', requirePerm('gestionar_pinyes'), wrap(async (req, res) => {
  const c = await loadCastell(req, res); if (!c) return;
  const r = await desfesImportacio(c);
  if (!r) return res.status(400).json({ error: 'No hi ha cap importació per desfer' });
  res.locals.audit = { accio: `Ha desfet la importació al ${c.nom}`, detall: c.importacio_anterior.origen };
  res.json(await outCastell(r, req.params.id));
}));

/** Assignar/desassignar membres a posicions: { assignacions: [{position_id, member_id|null, x?, y?, nom?, eliminar?}], notificar: bool } */
eventsRouter.put('/:id/castells/:cid/posicions', requirePerm('gestionar_pinyes'), wrap(async (req, res) => {
  const c = await loadCastell(req, res); if (!c) return;
  const items = Array.isArray(req.body.assignacions) ? req.body.assignacions : [];
  if (!(await membresValids(items.map((i) => i.member_id)))) return res.status(400).json({ error: 'Algun dels membres no existeix o és de baixa' });
  let pos = c.posicions.map((p) => ({ ...p }));
  const changed = new Set();
  for (const it of items) {
    const pid = String(it.position_id);
    if (it.eliminar) { pos = pos.filter((p) => p.id !== pid); continue; }
    const p = pos.find((q) => q.id === pid);
    if (!p) continue;
    const mid = p.grup === 'referencia' ? null : (it.member_id ? String(it.member_id) : null); // les referències no s'ocupen
    // Un membre només pot ocupar una posició per castell: alliberem l'anterior
    if (mid) for (const q of pos) if (q.member_id === mid && q.id !== pid) q.member_id = null;
    if (mid && p.member_id !== mid) changed.add(mid);
    p.member_id = mid;
    if (it.x !== undefined) p.x = Number(it.x);
    if (it.y !== undefined) p.y = Number(it.y);
    if (it.nom !== undefined && str(it.nom)) p.nom = str(it.nom);
  }
  // avisos d'importació que la tècnica descarta: { descarta_avisos: [position_id] }
  const descarta = new Set((Array.isArray(req.body.descarta_avisos) ? req.body.descarta_avisos : []).map(String));
  const saved = await castellWithMembers(await savePositions(c, pos, descarta.size ? { avisos: (c.avisos || []).filter((a) => !descarta.has(a.position_id)) } : {}));
  const nomsCanviats = [...changed].map((mid) => saved.posicions.find((q) => q.member_id === mid)).filter(Boolean).map((p) => `${p.member_nom || p.member_id} → ${p.nom}`);
  res.locals.audit = { accio: `Ha canviat posicions del ${c.nom}`, detall: nomsCanviats.length ? nomsCanviats.join(' · ') : items.some((i) => i.eliminar) ? 'ha eliminat posicions' : items.some((i) => i.x !== undefined) ? 'ha mogut posicions' : 'ha alliberat posicions', event: c.event_id.startsWith(TRAM_PREFIX) ? null : await eventById(c.event_id) };
  if (req.body.notificar && changed.size && !c.event_id.startsWith(TRAM_PREFIX) && esPublicat(c)) {
    const ev = await eventById(c.event_id);
    await avisaPosicions(c, ev, [...changed].map((mid) => saved.posicions.find((q) => q.member_id === mid)).filter(Boolean), 'Tens posició');
  }
  res.json(await outCastell(saved, req.params.id));
}));

/** Avisa cada persona de la seva posició (missatge personal), de 10 en 10 en paral·lel. Retorna quantes. */
async function avisaPosicions(c, ev, posicions, prefix) {
  for (let i = 0; i < posicions.length; i += 10) {
    await Promise.all(posicions.slice(i, i + 10).map((p) => notify({ memberIds: [p.member_id], tipus: 'pinya', titol: `${prefix} al ${c.nom}: ${p.nom}`,
      cos: `${etiqueta(ev)} «${ev.titol}» del ${fmtDataLlarga(ev.data)}: vas de ${p.nom} al ${descripcioCastell(c.nom)}.`, url: `/esdeveniments/${c.event_id}/pinyes/${c.id}`, event: ev })));
  }
  return posicions.length;
}

/** Notificar a tots els assignats d'un castell la seva posició */
eventsRouter.post('/:id/castells/:cid/notificar', requirePerm('gestionar_pinyes'), wrap(async (req, res) => {
  const c = await loadCastell(req, res); if (!c) return;
  if (c.event_id.startsWith(TRAM_PREFIX)) return res.status(400).json({ error: 'Els castells objectiu no s\'avisen; copia\'l a una activitat' });
  if (!esPublicat(c)) return res.status(400).json({ error: 'Publica la pinya primer: fins llavors els castellers no la veuen' });
  const ev = await eventById(c.event_id);
  res.json({ notificats: await avisaPosicions(c, ev, c.posicions.filter((q) => q.member_id), 'La teva posició') });
}));
