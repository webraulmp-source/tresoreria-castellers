/**
 * Compartir cotxe per anar a una activitat (sobretot actuacions i diades fora del local).
 * Cada membre pot oferir el seu cotxe («tinc N places, surto de X a les HH:MM») o demanar lloc («necessito lloc des de X»).
 * Els altres s'apunten a un cotxe (o hi apunten la canalla que tenen vinculada); el conductor veu qui porta i en pot treure.
 * El telèfon només el veu la gent del mateix cotxe (i qui gestiona activitats), mai tothom.
 *
 * Col·lecció «cotxes»: { event_id, tipus: 'oferta'|'peticio', member_id, … }
 *  - oferta: places, sortida_lloc, sortida_hora, comentari, passatgers: [{ member_id, afegit_per }], passatger_ids
 *  - peticio: des_de, comentari
 */
import { Router } from 'express';
import { eventById, listMembers, vinculatsOf, canActFor, store } from '../data.js';
import { requireAuth, can, canManageEvents } from '../auth.js';
import { str, intOrNull, todayStr, nowIso, nomMostrar, fmtDataLlarga } from '../util.js';
import { notify } from '../services/notify.js';

export const cotxesRouter = Router({ mergeParams: true });
cotxesRouter.use(requireAuth);
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);

const MAX_PLACES = 8;
/** Té activat compartir cotxe? Si l'activitat no ho diu, per defecte sí a les actuacions i diades */
export const cotxeActiu = (ev) => (ev.compartir_cotxe === undefined || ev.compartir_cotxe === null ? ['actuacio', 'diada'].includes(ev.tipus) : !!ev.compartir_cotxe);
const horaOk = (h) => !h || /^\d{2}:\d{2}$/.test(h);
const urlCotxes = (ev) => `/esdeveniments/${ev.id}?tab=cotxes`;
const cotxesDe = (eventId) => store.query('cotxes', { where: [['event_id', '==', String(eventId)]] });

async function loadEvent(req, res, { modifica = false } = {}) {
  const ev = await eventById(req.params.id);
  if (!ev || (!ev.visible && !canManageEvents(req.user))) { res.status(404).json({ error: 'Activitat no trobada' }); return null; }
  if (!cotxeActiu(ev)) { res.status(400).json({ error: 'Aquesta activitat no té activat compartir cotxe' }); return null; }
  if (modifica) {
    if (ev.cancelat) { res.status(400).json({ error: 'L\'activitat està cancel·lada' }); return null; }
    if (ev.data < todayStr() && !canManageEvents(req.user)) { res.status(400).json({ error: 'Aquesta activitat ja ha passat' }); return null; }
  }
  return ev;
}
/** Qui rep l'avís per un membre: la canalla amb tutors, els seus tutors; la resta, ell mateix */
const destinataris = (m) => (m?.es_canalla && Array.isArray(m.tutors) && m.tutors.length ? m.tutors : m ? [m.id] : []);
const queden = (n) => (n <= 0 ? 'El cotxe ja és ple.' : n === 1 ? 'Queda 1 plaça lliure.' : `Queden ${n} places lliures.`);
const quin = (ev) => `«${ev.titol}» del ${fmtDataLlarga(ev.data)}`;

/** Vista dels cotxes per a un usuari: el telèfon només a qui comparteix cotxe (o el gestiona), i el de la canalla mai sense permís */
async function vista(ev, user) {
  const [rows, membres, vinculats] = await Promise.all([cotxesDe(ev.id), listMembers(), vinculatsOf(user.id)]);
  const mm = new Map(membres.map((m) => [m.id, m]));
  const meus = new Set([user.id, ...vinculats.map((v) => v.id)]);
  const staff = canManageEvents(user);
  const personals = can(user, 'veure_dades_personals');
  const persona = (id, veuTel) => {
    const m = mm.get(id);
    return { id, nom_mostrar: nomMostrar(m), es_canalla: m.es_canalla ? 1 : 0, telefon: veuTel && (!m.es_canalla || personals) ? m.telefon || '' : '' };
  };
  const ofertes = rows.filter((r) => r.tipus === 'oferta' && mm.has(r.member_id)).map((r) => {
    const passatgers = (r.passatgers || []).filter((p) => mm.has(p.member_id));
    const dins = [r.member_id, ...passatgers.map((p) => p.member_id)];
    const hiSoc = dins.some((id) => meus.has(id));
    const veuTel = hiSoc || staff;
    return {
      id: r.id, conductor: persona(r.member_id, veuTel), places: r.places, lliures: Math.max(0, r.places - passatgers.length),
      sortida_lloc: r.sortida_lloc || '', sortida_hora: r.sortida_hora || '', comentari: r.comentari || '',
      passatgers: passatgers.map((p) => {
        const o = persona(p.member_id, veuTel);
        // la canalla va amb el contacte de qui l'ha apuntat (el pare, la mare o el tutor)
        const qui = p.afegit_per && p.afegit_per !== p.member_id ? mm.get(p.afegit_per) : null;
        if (o.es_canalla && qui) o.contacte = { nom_mostrar: nomMostrar(qui), telefon: veuTel ? qui.telefon || '' : '' };
        o.puc_treure = meus.has(p.member_id) || meus.has(r.member_id) || staff;
        return o;
      }),
      hi_soc: hiSoc, gestiona: meus.has(r.member_id) || staff,
    };
  }).sort((a, b) => (a.sortida_hora || '99').localeCompare(b.sortida_hora || '99') || a.conductor.nom_mostrar.localeCompare(b.conductor.nom_mostrar, 'ca'));
  const peticions = rows.filter((r) => r.tipus === 'peticio' && mm.has(r.member_id)).map((r) => ({
    id: r.id, member: persona(r.member_id, staff), des_de: r.des_de || '', comentari: r.comentari || '', gestiona: meus.has(r.member_id) || staff,
  })).sort((a, b) => a.member.nom_mostrar.localeCompare(b.member.nom_mostrar, 'ca'));
  return {
    ofertes, peticions,
    // per a qui pot fer coses aquest usuari (ell i els vinculats), per apuntar-los
    per_a: [{ id: user.id, nom_mostrar: nomMostrar(user), es_canalla: user.es_canalla ? 1 : 0 }, ...vinculats.map((v) => ({ id: v.id, nom_mostrar: nomMostrar(v), es_canalla: v.es_canalla ? 1 : 0 }))],
  };
}

/** On és aquest membre en aquesta activitat: conductor, passatger o demanant lloc */
function onEs(rows, memberId) {
  return {
    condueix: rows.find((r) => r.tipus === 'oferta' && r.member_id === memberId) || null,
    passatger: rows.find((r) => r.tipus === 'oferta' && (r.passatger_ids || []).includes(memberId)) || null,
    peticio: rows.find((r) => r.tipus === 'peticio' && r.member_id === memberId) || null,
  };
}
const potActuar = async (user, memberId) => canManageEvents(user) || canActFor(user.id, memberId);

cotxesRouter.get('/', wrap(async (req, res) => {
  const ev = await loadEvent(req, res); if (!ev) return;
  res.json(await vista(ev, req.user));
}));

/** Oferir cotxe { tipus: 'oferta', places, sortida_lloc, sortida_hora, comentari } o demanar lloc { tipus: 'peticio', des_de, comentari, member_id? } */
cotxesRouter.post('/', wrap(async (req, res) => {
  const ev = await loadEvent(req, res, { modifica: true }); if (!ev) return;
  const b = req.body || {};
  const tipus = b.tipus === 'peticio' ? 'peticio' : b.tipus === 'oferta' ? 'oferta' : null;
  if (!tipus) return res.status(400).json({ error: 'Tipus no vàlid' });
  const memberId = b.member_id ? String(b.member_id) : req.user.id;
  if (!(await potActuar(req.user, memberId))) return res.status(403).json({ error: 'No pots fer això per aquesta persona' });
  const m = (await listMembers()).find((x) => x.id === memberId);
  if (!m) return res.status(404).json({ error: 'Membre no trobat' });
  const rows = await cotxesDe(ev.id);
  const on = onEs(rows, memberId);
  const comentari = str(b.comentari).slice(0, 300);
  if (tipus === 'oferta') {
    if (m.es_canalla) return res.status(400).json({ error: 'La canalla no pot oferir cotxe' });
    if (on.condueix) return res.status(400).json({ error: 'Ja has ofert el teu cotxe per a aquesta activitat' });
    if (on.passatger) return res.status(400).json({ error: 'Ja vas en un altre cotxe: surt-ne primer' });
    const places = intOrNull(b.places);
    if (!places || places < 1 || places > MAX_PLACES) return res.status(400).json({ error: `Les places lliures han de ser entre 1 i ${MAX_PLACES}` });
    const sortida_hora = str(b.sortida_hora); if (!horaOk(sortida_hora)) return res.status(400).json({ error: 'Hora no vàlida' });
    const id = await store.add('cotxes', { event_id: String(ev.id), tipus, member_id: memberId, places, sortida_lloc: str(b.sortida_lloc).slice(0, 120), sortida_hora, comentari, passatgers: [], passatger_ids: [], creat_per: req.user.id, created_at: nowIso(), updated_at: nowIso() });
    if (on.peticio) await store.delete('cotxes', on.peticio.id); // qui condueix ja no necessita lloc
    res.locals.audit = { accio: 'Ha ofert el seu cotxe', detall: `${places} places`, event: ev, target_id: memberId === req.user.id ? '' : memberId };
    return res.status(201).json({ id, ...(await vista(ev, req.user)) });
  }
  if (on.condueix || on.passatger) return res.status(400).json({ error: on.condueix ? 'Ja hi vas amb el teu cotxe' : 'Ja tens lloc en un cotxe' });
  if (on.peticio) return res.status(400).json({ error: 'Ja has demanat lloc per a aquesta activitat' });
  const id = await store.add('cotxes', { event_id: String(ev.id), tipus, member_id: memberId, des_de: str(b.des_de).slice(0, 120), comentari, creat_per: req.user.id, created_at: nowIso() });
  res.locals.audit = { accio: memberId === req.user.id ? 'Ha demanat lloc en un cotxe' : 'Ha demanat lloc en un cotxe per un altre membre', event: ev, target_id: memberId === req.user.id ? '' : memberId };
  res.status(201).json({ id, ...(await vista(ev, req.user)) });
}));

async function loadCotxe(req, res, ev) {
  const c = await store.get('cotxes', req.params.cid);
  if (!c || c.event_id !== String(ev.id)) { res.status(404).json({ error: 'No trobat' }); return null; }
  return c;
}

/** Editar l'oferta (places, sortida, comentari) o la petició (des de, comentari) */
cotxesRouter.put('/:cid', wrap(async (req, res) => {
  const ev = await loadEvent(req, res, { modifica: true }); if (!ev) return;
  const c = await loadCotxe(req, res, ev); if (!c) return;
  if (!(await potActuar(req.user, c.member_id))) return res.status(403).json({ error: 'Només ho pot canviar qui l\'ha fet' });
  const b = req.body || {}; const patch = {};
  if ('comentari' in b) patch.comentari = str(b.comentari).slice(0, 300);
  if (c.tipus === 'oferta') {
    if ('places' in b) {
      const places = intOrNull(b.places);
      if (!places || places < 1 || places > MAX_PLACES) return res.status(400).json({ error: `Les places lliures han de ser entre 1 i ${MAX_PLACES}` });
      if (places < (c.passatgers || []).length) return res.status(400).json({ error: `Ja hi porto ${(c.passatgers || []).length} persones: treu-ne abans de reduir les places` });
      patch.places = places;
    }
    if ('sortida_lloc' in b) patch.sortida_lloc = str(b.sortida_lloc).slice(0, 120);
    if ('sortida_hora' in b) { const h = str(b.sortida_hora); if (!horaOk(h)) return res.status(400).json({ error: 'Hora no vàlida' }); patch.sortida_hora = h; }
    patch.updated_at = nowIso();
  } else if ('des_de' in b) patch.des_de = str(b.des_de).slice(0, 120);
  await store.update('cotxes', c.id, patch);
  res.locals.audit = { accio: c.tipus === 'oferta' ? 'Ha editat el seu cotxe' : 'Ha editat la petició de lloc en un cotxe', event: ev };
  res.json(await vista(ev, req.user));
}));

/** Retirar l'oferta (s'avisa els passatgers) o la petició de lloc */
cotxesRouter.delete('/:cid', wrap(async (req, res) => {
  const ev = await loadEvent(req, res, { modifica: true }); if (!ev) return;
  const c = await loadCotxe(req, res, ev); if (!c) return;
  if (!(await potActuar(req.user, c.member_id))) return res.status(403).json({ error: 'Només ho pot retirar qui l\'ha fet' });
  await store.delete('cotxes', c.id);
  if (c.tipus === 'oferta' && (c.passatgers || []).length) {
    const mm = new Map((await listMembers()).map((m) => [m.id, m]));
    const ids = (c.passatgers || []).flatMap((p) => destinataris(mm.get(p.member_id)));
    await notify({ memberIds: ids, tipus: 'cotxe', titol: `S'ha anul·lat el cotxe: ${ev.titol}`,
      cos: `${nomMostrar(mm.get(c.member_id)) || 'El conductor'} ja no porta el cotxe a ${quin(ev)}. Busca un altre cotxe o demana lloc a l'app.`, url: urlCotxes(ev), event: ev });
  }
  res.locals.audit = { accio: c.tipus === 'oferta' ? 'Ha retirat el seu cotxe' : 'Ha retirat la petició de lloc en un cotxe', detall: c.tipus === 'oferta' ? `${(c.passatgers || []).length} passatgers avisats` : '', event: ev };
  res.json(await vista(ev, req.user));
}));

/** Apuntar-se (o apuntar un vinculat) a un cotxe. El conductor també hi pot afegir qui ha demanat lloc. { member_id? } */
cotxesRouter.post('/:cid/passatgers', wrap(async (req, res) => {
  const ev = await loadEvent(req, res, { modifica: true }); if (!ev) return;
  const c = await loadCotxe(req, res, ev); if (!c) return;
  if (c.tipus !== 'oferta') return res.status(400).json({ error: 'Això no és un cotxe' });
  const memberId = req.body?.member_id ? String(req.body.member_id) : req.user.id;
  const rows = await cotxesDe(ev.id);
  const on = onEs(rows, memberId);
  const delConductor = await canActFor(req.user.id, c.member_id);
  // per un mateix o un vinculat; o el conductor, només a qui ha demanat lloc
  if (!(await potActuar(req.user, memberId)) && !(delConductor && on.peticio)) return res.status(403).json({ error: 'No pots apuntar aquesta persona' });
  const mm = new Map((await listMembers()).map((m) => [m.id, m]));
  const m = mm.get(memberId);
  if (!m) return res.status(404).json({ error: 'Membre no trobat' });
  if (memberId === c.member_id) return res.status(400).json({ error: 'Ja és el conductor d\'aquest cotxe' });
  if (on.condueix) return res.status(400).json({ error: 'Ja hi va amb el seu cotxe' });
  if (on.passatger) return res.status(400).json({ error: on.passatger.id === c.id ? 'Ja hi és, en aquest cotxe' : 'Ja té lloc en un altre cotxe: que en surti primer' });
  const passatgers = (c.passatgers || []).filter((p) => mm.has(p.member_id));
  if (passatgers.length >= c.places) return res.status(400).json({ error: 'Aquest cotxe ja és ple' });
  const nous = [...passatgers, { member_id: memberId, afegit_per: req.user.id, at: nowIso() }];
  await store.update('cotxes', c.id, { passatgers: nous, passatger_ids: nous.map((p) => p.member_id), updated_at: nowIso() });
  if (on.peticio) await store.delete('cotxes', on.peticio.id); // ja té lloc
  const conductor = mm.get(c.member_id);
  if (delConductor && !(await canActFor(req.user.id, memberId))) {
    await notify({ memberIds: destinataris(m), tipus: 'cotxe', titol: `Tens lloc en un cotxe: ${ev.titol}`,
      cos: `${nomMostrar(conductor)} ${m.es_canalla ? `porta ${nomMostrar(m)}` : 'et porta'} amb cotxe a ${quin(ev)}${c.sortida_hora ? `, sortida a les ${c.sortida_hora}` : ''}${c.sortida_lloc ? ` des de ${c.sortida_lloc}` : ''}.`, url: urlCotxes(ev), event: ev });
  } else {
    await notify({ memberIds: destinataris(conductor), tipus: 'cotxe', titol: `Nou passatger al teu cotxe: ${ev.titol}`,
      cos: `${nomMostrar(m)} s'ha apuntat al teu cotxe per anar a ${quin(ev)}. ${queden(c.places - nous.length)}`, url: urlCotxes(ev), event: ev });
  }
  res.locals.audit = { accio: memberId === req.user.id ? 'S\'ha apuntat a un cotxe' : 'Ha apuntat algú a un cotxe', detall: `cotxe de ${nomMostrar(conductor)}`, event: ev, target_id: memberId === req.user.id ? '' : memberId };
  res.json(await vista(ev, req.user));
}));

/** Sortir d'un cotxe (o treure'n algú, si ets el conductor) */
cotxesRouter.delete('/:cid/passatgers/:mid', wrap(async (req, res) => {
  const ev = await loadEvent(req, res, { modifica: true }); if (!ev) return;
  const c = await loadCotxe(req, res, ev); if (!c) return;
  const mid = String(req.params.mid);
  if (c.tipus !== 'oferta' || !(c.passatger_ids || []).includes(mid)) return res.status(404).json({ error: 'No va en aquest cotxe' });
  const perSiMateix = await canActFor(req.user.id, mid);
  if (!perSiMateix && !(await potActuar(req.user, c.member_id))) return res.status(403).json({ error: 'No pots treure aquesta persona del cotxe' });
  const nous = (c.passatgers || []).filter((p) => p.member_id !== mid);
  await store.update('cotxes', c.id, { passatgers: nous, passatger_ids: nous.map((p) => p.member_id), updated_at: nowIso() });
  const mm = new Map((await listMembers()).map((m) => [m.id, m]));
  const m = mm.get(mid); const conductor = mm.get(c.member_id);
  if (m && conductor) {
    if (perSiMateix) await notify({ memberIds: destinataris(conductor), tipus: 'cotxe', titol: `Un passatger menys: ${ev.titol}`, cos: `${nomMostrar(m)} ja no ve al teu cotxe per anar a ${quin(ev)}.`, url: urlCotxes(ev), event: ev });
    else await notify({ memberIds: destinataris(m), tipus: 'cotxe', titol: `Ja no tens lloc al cotxe: ${ev.titol}`, cos: `${nomMostrar(conductor)} ${m.es_canalla ? `ha tret ${nomMostrar(m)}` : 't\'ha tret'} del seu cotxe per anar a ${quin(ev)}. Busca un altre cotxe o demana lloc a l'app.`, url: urlCotxes(ev), event: ev });
  }
  res.locals.audit = { accio: perSiMateix && mid === req.user.id ? 'Ha sortit d\'un cotxe' : 'Ha tret algú d\'un cotxe', detall: conductor ? `cotxe de ${nomMostrar(conductor)}` : '', event: ev, target_id: mid === req.user.id ? '' : mid };
  res.json(await vista(ev, req.user));
}));
