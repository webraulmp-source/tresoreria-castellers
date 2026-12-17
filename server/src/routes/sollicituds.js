import { Router } from 'express';
import { store, getSetting, setSetting, memberByEmail, createMember } from '../data.js';
import { requireAuth, requirePerm, can } from '../auth.js';
import { membresAmbPermis } from '../permissions.js';
import { estatLimit, comptaIntent } from '../services/limits.js';
import { notify } from '../services/notify.js';
import { enviaInvitacio } from '../services/invitacio.js';
import { str, isEmail, normPhone, nowIso, todayStr, token, hashToken } from '../util.js';

/**
 * Formulari d'inscripció públic (sense compte): qui vol entrar a la colla deixa les seves dades i queda com a
 * sol·licitud pendent (no és cap membre). La junta la revisa i l'aprova (es crea el membre i, si vol, se li envia
 * la invitació) o la rebutja. La part pública és mínima: validada, amb límit d'enviaments i un camp parany per als robots.
 */
export const sollicitudsRouter = Router();
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);
const COL = 'sollicituds_alta';
export const COM_ENS_HAS_CONEGUT = ['Actuació', 'Amics o família', 'Xarxes socials', 'Web', 'Escola o institut', 'Altres'];
// Límits: per adreça (IP xifrada) i per correu, i un màxim global perquè ningú pugui omplir la base de dades
const LIMIT_IP = { max: 5, minuts: 60 };
const LIMIT_CORREU = { max: 3, minuts: 24 * 60 };
const LIMIT_GLOBAL = { max: 60, minuts: 60 };
const oberta = async () => (await getSetting('inscripcio_publica', true)) !== false;

/** Valida i neteja el formulari. Llença un error amb el missatge per a l'usuari. */
export function validaSollicitud(b) {
  const txt = (k, max) => str(b[k]).replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, max);
  const o = { nom: txt('nom', 80), cognoms: txt('cognoms', 120), email: str(b.email).toLowerCase().slice(0, 150), telefon: str(b.telefon).slice(0, 30), data_naixement: str(b.data_naixement),
    menor: b.menor === true || b.menor === 1 || b.menor === '1' ? 1 : 0, tutor_nom: txt('tutor_nom', 150), tutor_telefon: str(b.tutor_telefon).slice(0, 30),
    com_ens_has_conegut: COM_ENS_HAS_CONEGUT.includes(b.com_ens_has_conegut) ? b.com_ens_has_conegut : '', comentari: String(b.comentari ?? '').trim().slice(0, 1000) };
  if (!o.nom) throw new Error('Escriu el teu nom');
  if (o.email && !isEmail(o.email)) throw new Error('El correu electrònic no és vàlid');
  if (o.telefon && !/^[+\d][\d\s().-]{5,}$/.test(o.telefon)) throw new Error('El telèfon no és vàlid');
  if (o.tutor_telefon && !/^[+\d][\d\s().-]{5,}$/.test(o.tutor_telefon)) throw new Error('El telèfon del tutor no és vàlid');
  if (!o.email && !o.telefon) throw new Error('Deixa\'ns un correu o un telèfon per poder-te contestar');
  if (o.data_naixement) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(o.data_naixement) || o.data_naixement > todayStr() || o.data_naixement < '1900-01-01') throw new Error('La data de naixement no és vàlida');
  }
  if (o.menor && !o.tutor_nom) throw new Error('Si ets menor, cal el nom del pare, la mare o el tutor/a');
  o.telefon = o.telefon ? normPhone(o.telefon) : ''; o.tutor_telefon = o.tutor_telefon ? normPhone(o.tutor_telefon) : '';
  if (b.privacitat !== true) throw new Error('Cal acceptar la política de privacitat');
  return o;
}

/** Part pública: el formulari està obert? */
sollicitudsRouter.get('/formulari', wrap(async (req, res) => res.json({ oberta: await oberta(), com_ens_has_conegut: COM_ENS_HAS_CONEGUT })));
sollicitudsRouter.post('/formulari', wrap(async (req, res) => {
  const b = req.body || {};
  if (!(await oberta())) return res.status(403).json({ error: 'Ara mateix el formulari d\'inscripció està tancat. Posa\'t en contacte amb la colla.' });
  // Darrere de Firebase Hosting, req.ip pot ser el mateix per a tothom: es fa servir la primera IP de X-Forwarded-For
  // (es pot falsejar, però el límit global i el del correu continuen protegint)
  const ip = hashToken(`ip:${String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.ip || ''}`);
  for (const [tipus, clau, lim] of [['alta_ip', ip, LIMIT_IP], ['alta_global', 'tots', LIMIT_GLOBAL]]) {
    const e = await estatLimit(tipus, clau, lim);
    if (e.bloquejat) return res.status(429).json({ error: `Massa sol·licituds. Torna-ho a provar d'aquí a ${e.falten_min} minuts.` });
  }
  await comptaIntent('alta_ip', ip, LIMIT_IP);
  // Camp parany: invisible per a les persones; si arriba omplert és un robot. Es respon igual, però no es desa res.
  if (str(b.web) || str(b.website)) return res.status(201).json({ ok: true });
  let d; try { d = validaSollicitud(b); } catch (e) { return res.status(400).json({ error: e.message }); }
  if (d.email) {
    const e = await estatLimit('alta_correu', d.email, LIMIT_CORREU);
    if (e.bloquejat) return res.status(429).json({ error: 'Ja hem rebut sol·licituds amb aquest correu. La junta et contestarà aviat.' });
    await comptaIntent('alta_correu', d.email, LIMIT_CORREU);
  }
  await comptaIntent('alta_global', 'tots', LIMIT_GLOBAL);
  await store.add(COL, { ...d, estat: 'pendent', created_at: nowIso() });
  const junta = (await membresAmbPermis('gestionar_membres')).map((m) => m.id);
  await notify({ memberIds: junta, tipus: 'inscripcio', titol: 'Nova sol·licitud d\'alta', cos: `${d.nom} ${d.cognoms}`.trim() + ' vol entrar a la colla. Revisa la sol·licitud a l\'app.', url: '/sollicituds' }).catch((e) => console.error('[sol·licitud]', e.message));
  res.status(201).json({ ok: true });
}));

// ── Gestió (junta) ─────────────────────────────────────────
sollicitudsRouter.use(requireAuth, requirePerm('gestionar_membres'));
sollicitudsRouter.get('/', wrap(async (req, res) => {
  const rows = (await store.query(COL)).sort((a, b) => ((a.estat === 'pendent') === (b.estat === 'pendent') ? b.created_at.localeCompare(a.created_at) : a.estat === 'pendent' ? -1 : 1));
  // sense el permís de dades personals no es mostra la data de naixement ni el contacte dels menors
  const dades = can(req.user, 'veure_dades_personals');
  res.json({ oberta: await oberta(), sollicituds: dades ? rows : rows.map(({ data_naixement, ...r }) => (r.menor ? { ...r, email: '', telefon: '', tutor_telefon: '' } : r)) });
}));
/** Obrir o tancar el formulari públic */
sollicitudsRouter.put('/config', wrap(async (req, res) => {
  const v = req.body?.oberta !== false;
  await setSetting('inscripcio_publica', v);
  res.locals.audit = { accio: v ? 'Ha obert el formulari d\'inscripció públic' : 'Ha tancat el formulari d\'inscripció públic' };
  res.json({ oberta: v });
}));
/** Aprovar: es crea el membre amb les dades del formulari i, si es demana i té correu, se li envia la invitació */
sollicitudsRouter.post('/:id/aprova', wrap(async (req, res) => {
  const s = await store.get(COL, req.params.id);
  if (!s) return res.status(404).json({ error: 'Sol·licitud no trobada' });
  if (s.estat !== 'pendent') return res.status(400).json({ error: 'Aquesta sol·licitud ja està resolta' });
  const email = s.email && !(await memberByEmail(s.email)) ? s.email : null;
  if (s.email && !email && req.body?.convida) return res.status(400).json({ error: 'Ja hi ha un membre amb aquest correu. Revisa si ja és a la colla.' });
  const notes = [`Sol·licitud d'alta del ${s.created_at.slice(0, 10)}`, s.com_ens_has_conegut && `Ens ha conegut: ${s.com_ens_has_conegut}`, s.comentari && `Comentari: ${s.comentari}`, s.email && !email && `Correu indicat (ja en ús): ${s.email}`].filter(Boolean).join('\n');
  const m = await createMember({ nom: s.nom, cognoms: s.cognoms || '', email, telefon: s.telefon || '', data_naixement: s.data_naixement || null, es_canalla: s.menor ? 1 : 0,
    contacte_emergencia_nom: s.menor ? s.tutor_nom : '', contacte_emergencia_tel: s.menor ? s.tutor_telefon : '', observacions: notes, rol: 'casteller', cal_token: token(), data_alta: todayStr() });
  await store.update(COL, s.id, { estat: 'aprovada', member_id: m.id, resolta_at: nowIso(), resolta_per: req.user.id });
  let invitacio = null;
  if (req.body?.convida && email) {
    try { invitacio = await enviaInvitacio(m, req.user); } catch (e) { invitacio = { error: e.message, url: e.url }; }
  }
  res.locals.audit = { accio: 'Ha aprovat una sol·licitud d\'alta', detall: invitacio && !invitacio.error ? 'amb invitació' : '', target_id: m.id };
  res.json({ ok: true, member_id: m.id, invitacio: invitacio && { simulated: !!invitacio.simulated, error: invitacio.error || '', ...(invitacio.simulated || invitacio.error ? { url: invitacio.url } : {}) } });
}));
sollicitudsRouter.post('/:id/rebutja', wrap(async (req, res) => {
  const s = await store.get(COL, req.params.id);
  if (!s) return res.status(404).json({ error: 'Sol·licitud no trobada' });
  if (s.estat !== 'pendent') return res.status(400).json({ error: 'Aquesta sol·licitud ja està resolta' });
  await store.update(COL, s.id, { estat: 'rebutjada', resolta_at: nowIso(), resolta_per: req.user.id });
  res.locals.audit = { accio: 'Ha rebutjat una sol·licitud d\'alta', detall: `${s.nom} ${s.cognoms || ''}`.trim() };
  res.json({ ok: true });
}));
sollicitudsRouter.delete('/:id', wrap(async (req, res) => {
  const s = await store.get(COL, req.params.id);
  if (s) { await store.delete(COL, s.id); res.locals.audit = { accio: 'Ha eliminat una sol·licitud d\'alta', detall: `${s.nom} ${s.cognoms || ''}`.trim() }; }
  res.json({ ok: true });
}));
