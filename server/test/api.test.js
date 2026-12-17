import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'colla-test-'));
process.env.DATA_DIR = tmp;
process.env.JWT_SECRET = 'test';
process.env.APP_URL = 'http://localhost';

const { app } = await import('../src/app.js');
let server, base, cookie = '';

const call = async (method, p, body, opts = {}) => {
  const r = await fetch(base + p, { method, headers: { 'Content-Type': 'application/json', Cookie: opts.cookie ?? cookie }, body: body ? JSON.stringify(body) : undefined });
  const sc = r.headers.get('set-cookie'); if (sc && opts.keep !== false) cookie = sc.split(';')[0];
  const text = await r.text();
  return { status: r.status, body: text.startsWith('{') || text.startsWith('[') ? JSON.parse(text) : text };
};

before(async () => { await new Promise((res) => { server = app.listen(0, () => { base = `http://localhost:${server.address().port}`; res(); }); }); });
after(() => { server.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

test('estat inicial demana configuració', async () => {
  const r = await call('GET', '/api/auth/status');
  assert.equal(r.status, 200); assert.equal(r.body.needsSetup, true);
});

test('setup crea admin i inicia sessió', async () => {
  const r = await call('POST', '/api/auth/setup', { nom: 'Admin', email: 'admin@test.cat', password: 'contrasenya1' });
  assert.equal(r.status, 200); assert.equal(r.body.user.rol, 'admin');
  const me = await call('GET', '/api/auth/me'); assert.equal(me.body.user.email, 'admin@test.cat');
  const again = await call('POST', '/api/auth/setup', { nom: 'X', email: 'x@test.cat', password: 'contrasenya1' });
  assert.equal(again.status, 400);
});

let martaId, pauId;
test('membres: crear, invitar i editar', async () => {
  const r = await call('POST', '/api/membres', { nom: 'Marta', cognoms: 'Puig', email: 'marta@test.cat', telefon: '600111222', rol: 'tecnica' });
  assert.equal(r.status, 201); assert.equal(r.body.telefon, '+34600111222'); martaId = r.body.id;
  const inv = await call('POST', `/api/membres/${r.body.id}/invite`);
  assert.equal(inv.status, 200); assert.ok(inv.body.url.includes('/invitacio/'));
  const token = inv.body.url.split('/invitacio/')[1];
  const chk = await call('GET', `/api/auth/invite/${token}`); assert.equal(chk.body.nom, 'Marta');
  const dup = await call('POST', '/api/membres', { nom: 'Dup', email: 'marta@test.cat' }); assert.equal(dup.status, 400);
  const upd = await call('PUT', `/api/membres/${r.body.id}`, { alcada_cm: '172', posicions_pinya: ['crossa', 'mans'] });
  assert.equal(upd.body.alcada_cm, 172); assert.deepEqual(upd.body.posicions_pinya, ['crossa', 'mans']);
});

test('un casteller només pot editar el seu perfil', async () => {
  const adminCookie = cookie;
  const m = await call('POST', '/api/membres', { nom: 'Pau', email: 'pau@test.cat' }); pauId = m.body.id;
  await call('POST', `/api/membres/${m.body.id}/set-password`, { password: 'contrasenya1' });
  cookie = '';
  const login = await call('POST', '/api/auth/login', { email: 'pau@test.cat', password: 'contrasenya1' });
  assert.equal(login.status, 200);
  const other = await call('PUT', `/api/membres/${martaId}`, { nom: 'Hack' }); assert.equal(other.status, 403);
  const self = await call('PUT', `/api/membres/${m.body.id}`, { malnom: 'Pauet', rol: 'admin', posicio_tronc: 'baix', posicions_pinya: ['crossa'] });
  assert.equal(self.status, 200); assert.equal(self.body.malnom, 'Pauet'); assert.equal(self.body.rol, 'casteller');
  // la posició habitual no se la pot posar ell: l'assigna la tècnica
  assert.ok(!self.body.posicio_tronc); assert.deepEqual(self.body.posicions_pinya || [], []);
  // la tècnica (Marta) sí que li pot assignar la posició, però no la resta de dades
  const pauCookie = cookie; cookie = '';
  await call('POST', `/api/membres/${martaId}/set-password`, { password: 'contrasenya2' }, { cookie: adminCookie, keep: false });
  await call('POST', '/api/auth/login', { email: 'marta@test.cat', password: 'contrasenya2' });
  const tec = await call('PUT', `/api/membres/${m.body.id}`, { posicio_tronc: 'segon', posicions_pinya: ['mans'], alcada_cm: 180, instruments: ['tabal'], malnom: 'NoCanvia' });
  assert.equal(tec.status, 200); assert.equal(tec.body.posicio_tronc, 'segon'); assert.deepEqual(tec.body.posicions_pinya, ['mans']); assert.equal(tec.body.alcada_cm, 180); assert.deepEqual(tec.body.instruments, ['tabal']); assert.equal(tec.body.malnom, 'Pauet');
  // i en Pau no es pot canviar les mides ni els instruments: són dades de la tècnica
  cookie = pauCookie;
  const noMides = await call('PUT', `/api/membres/${m.body.id}`, { alcada_cm: 150, instruments: [] });
  assert.equal(noMides.body.alcada_cm, 180); assert.deepEqual(noMides.body.instruments, ['tabal']);
  cookie = pauCookie;
  const create = await call('POST', '/api/esdeveniments', { titol: 'X', data: '2030-01-01' }); assert.equal(create.status, 403);
  cookie = adminCookie;
});

test('esdeveniments, assistència i recordatoris', async () => {
  const ev = await call('POST', '/api/esdeveniments', { titol: 'Diada', tipus: 'diada', data: '2030-05-01', hora_inici: '12:00', lloc: 'Plaça', notificar: true });
  assert.equal(ev.status, 201); assert.equal(ev.body.temporada, '2030');
  const a = await call('POST', `/api/esdeveniments/${ev.body.id}/assistencia`, { resposta: 'si', comentari: 'porto cotxe' });
  assert.equal(a.body.assistencia.si, 1); assert.equal(a.body.la_meva.comentari, 'porto cotxe');
  const bad = await call('POST', `/api/esdeveniments/${ev.body.id}/assistencia`, { resposta: 'xx' }); assert.equal(bad.status, 400);
  const det = await call('GET', `/api/esdeveniments/${ev.body.id}`);
  assert.equal(det.body.respostes.length, 1); assert.ok(Array.isArray(det.body.sense_resposta));
  const llista = await call('POST', `/api/esdeveniments/${ev.body.id}/passar-llista`, { llista: [{ member_id: martaId, present: true }, { member_id: pauId, present: false }] });
  assert.equal(llista.body.assistencia.reals, 1);
  const rec = await call('POST', '/api/esdeveniments/recurrent', { titol: 'Assaig', dies: [2, 5], from: '2030-01-01', to: '2030-01-31', hora_inici: '20:30' });
  assert.equal(rec.body.creats, 9);
  const list = await call('GET', '/api/esdeveniments?from=2030-01-01&to=2030-01-31&tipus=assaig'); assert.equal(list.body.length, 9);
  const inbox = await call('GET', '/api/notificacions'); assert.ok(inbox.body.notificacions.some((n) => n.titol === 'Diada: Diada' && n.event?.tipus === 'diada' && n.event?.data === '2030-05-01'));
});

test('castells i pinyes', async () => {
  const ev = await call('POST', '/api/esdeveniments', { titol: 'Actuació', tipus: 'actuacio', data: '2030-06-01' });
  const c = await call('POST', `/api/esdeveniments/${ev.body.id}/castells`, { nom: '3d7' });
  assert.equal(c.status, 201); assert.equal(c.body.posicions.length, 100); assert.equal(c.body.descripcio, '3 de 7');
  const baix = c.body.posicions.find((p) => p.nom === 'Baix 1');
  const asg = await call('PUT', `/api/esdeveniments/${ev.body.id}/castells/${c.body.id}/posicions`, { assignacions: [{ position_id: baix.id, member_id: martaId }], notificar: true });
  assert.equal(asg.body.posicions.find((p) => p.id === baix.id).member_id, martaId);
  // el mateix membre a una altra posició allibera l'anterior
  const seg = c.body.posicions.find((p) => p.nom === 'Segon 1');
  const asg2 = await call('PUT', `/api/esdeveniments/${ev.body.id}/castells/${c.body.id}/posicions`, { assignacions: [{ position_id: seg.id, member_id: martaId }] });
  assert.equal(asg2.body.posicions.filter((p) => p.member_id === martaId).length, 1);
  const unknown = await call('POST', `/api/esdeveniments/${ev.body.id}/castells`, { nom: 'castell raro' });
  assert.equal(unknown.status, 201); assert.equal(unknown.body.posicions.length, 0);
  const p5 = await call('POST', '/api/admin/plantilles/preview', { nom: 'p5' }); assert.equal(p5.body.estructura.length, 21);
});

test('calendari iCal personal', async () => {
  const links = await call('GET', '/api/cal/links');
  assert.ok(links.body.webcal.startsWith('webcal://'));
  const r = await fetch(base + new URL(links.body.ics).pathname); const txt = await r.text();
  assert.equal(r.headers.get('content-type'), 'text/calendar; charset=utf-8');
  assert.ok(txt.includes('BEGIN:VCALENDAR')); assert.ok(txt.includes('Diada: Diada')); assert.ok(txt.includes('TZID=Europe/Madrid'));
  assert.ok(txt.includes('La teva resposta: Vinc'));
  const bad = await fetch(base + '/api/cal/nope/colla.ics'); assert.equal(bad.status, 404);
});

test('preferències de notificació', async () => {
  const me = (await call('GET', '/api/auth/me')).body.user;
  const r = await call('PUT', `/api/membres/${me.id}/notificacions`, { canals: { whatsapp: true, invent: true }, tipus: { recordatori: false } });
  assert.equal(r.body.prefs.canals.whatsapp, true); assert.equal(r.body.prefs.canals.invent, undefined); assert.equal(r.body.prefs.tipus.recordatori, false);
  const prova = await call('POST', '/api/notificacions/prova'); assert.equal(prova.body.total, 1);
});

test('vinc més tard / marxo abans i confirmació d\'arribada', async () => {
  const today = new Date(); const pad = (n) => String(n).padStart(2, '0');
  const avui = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
  const ev = await call('POST', '/api/esdeveniments', { titol: 'Assaig avui', tipus: 'assaig', data: avui, hora_inici: '20:30', maps_url: 'https://maps.app.goo.gl/abc' });
  assert.equal(ev.body.maps_url, 'https://maps.app.goo.gl/abc');
  const badUrl = await call('POST', '/api/esdeveniments', { titol: 'X', data: avui, maps_url: 'carrer major' }); assert.equal(badUrl.status, 400);
  const a = await call('POST', `/api/esdeveniments/${ev.body.id}/assistencia`, { resposta: 'si', hora_arribada_prevista: '21:00', hora_sortida_prevista: '22:00' });
  assert.equal(a.body.la_meva.hora_arribada_prevista, '21:00'); assert.equal(a.body.assistencia.tard, 1); assert.equal(a.body.assistencia.abans, 1);
  const badHora = await call('POST', `/api/esdeveniments/${ev.body.id}/assistencia`, { resposta: 'si', hora_arribada_prevista: '9pm' }); assert.equal(badHora.status, 400);
  const no = await call('POST', `/api/esdeveniments/${ev.body.id}/assistencia`, { resposta: 'no', hora_arribada_prevista: '21:00' });
  assert.equal(no.body.la_meva.hora_arribada_prevista, ''); assert.equal(no.body.assistencia.tard, 0);
  const arr = await call('POST', `/api/esdeveniments/${ev.body.id}/arribada`, {});
  assert.equal(arr.status, 200); assert.match(arr.body.la_meva.hora_arribada, /^\d{2}:\d{2}$/); assert.equal(arr.body.la_meva.assistencia_real, 1); assert.equal(arr.body.assistencia.reals, 1);
  const undo = await call('POST', `/api/esdeveniments/${ev.body.id}/arribada`, { desfer: true });
  assert.equal(undo.body.la_meva.hora_arribada, null); assert.equal(undo.body.assistencia.reals, 0);
  const futur = await call('POST', '/api/esdeveniments', { titol: 'Futur', data: '2031-01-01' });
  // un casteller no pot confirmar l'arribada d'una activitat que no és avui
  const adminCookie = cookie; cookie = '';
  await call('POST', '/api/auth/login', { email: 'pau@test.cat', password: 'contrasenya1' });
  const noAvui = await call('POST', `/api/esdeveniments/${futur.body.id}/arribada`, {}); assert.equal(noAvui.status, 400);
  cookie = adminCookie;
  const pl = await call('POST', `/api/esdeveniments/${ev.body.id}/passar-llista`, { member_id: martaId, present: true, hora: '20:40' });
  assert.equal(pl.status, 200);
  const det = await call('GET', `/api/esdeveniments/${ev.body.id}`);
  assert.equal(det.body.respostes.find((r) => r.member_id === martaId).hora_arribada, '20:40');
});

test('mides dels membres i alçades a la pinya', async () => {
  const upd = await call('PUT', `/api/membres/${martaId}`, { alcada_cm: 175, alcada_espatlla_cm: 144, alcada_mans_cm: 220 });
  assert.equal(upd.body.alcada_mans_cm, 220);
  const ev = await call('POST', '/api/esdeveniments', { titol: 'Pinya', data: '2031-02-02' });
  const c = await call('POST', `/api/esdeveniments/${ev.body.id}/castells`, { nom: 'p4' });
  const baix = c.body.posicions.find((p) => p.nom === 'Baix');
  const asg = await call('PUT', `/api/esdeveniments/${ev.body.id}/castells/${c.body.id}/posicions`, { assignacions: [{ position_id: baix.id, member_id: martaId }] });
  const p = asg.body.posicions.find((q) => q.id === baix.id);
  assert.equal(p.alcada_espatlla_cm, 144); assert.equal(p.alcada_mans_cm, 220);
});

test('plantilles: editar, duplicar i restaurar', async () => {
  const list = await call('GET', '/api/admin/plantilles');
  const t = list.body.find((x) => x.nom === '3d7');
  assert.ok(t && t.builtin);
  const n0 = t.n_posicions;
  const upd = await call('PUT', `/api/admin/plantilles/${t.id}`, { estructura: [...t.estructura, { nom: 'Terceres mans 1', grup: 'pinya', rengla: '1', x: 50, y: 95, rot: 0 }] });
  assert.equal(upd.status, 200); assert.equal(upd.body.estructura.length, n0 + 1);
  const bad = await call('PUT', `/api/admin/plantilles/${t.id}`, { estructura: [{ grup: 'pinya' }] }); assert.equal(bad.status, 400);
  const dup = await call('POST', '/api/admin/plantilles', { nom: '3d7 castellar', copia_de: t.id });
  assert.equal(dup.status, 201);
  const dupGet = await call('GET', `/api/admin/plantilles/${dup.body.id}`); assert.equal(dupGet.body.estructura.length, n0 + 1); assert.equal(dupGet.body.builtin, 0);
  const rest = await call('POST', `/api/admin/plantilles/${t.id}/restaura`); assert.equal(rest.body.estructura.length, n0);
  const dupNom = await call('POST', '/api/admin/plantilles', { nom: '3d7' }); assert.equal(dupNom.status, 400);
});

test('plantilles: etiquetes curtes, referències i qui canta', async () => {
  const t = (await call('GET', '/api/admin/plantilles')).body.find((x) => x.nom === '4d7');
  const cr = t.estructura.find((p) => p.nom.startsWith('Crossa D'));
  assert.equal(cr.tipus, 'crossa'); assert.equal(cr.etiqueta, 'crossa D');
  assert.equal(t.estructura.find((p) => p.nom.startsWith('Mans 1')).etiqueta, 'mans 1');
  assert.equal(t.estructura.find((p) => p.nom.startsWith('Lateral 2 E')).etiqueta, 'lateral 2 E');
  assert.equal(t.estructura.find((p) => p.grup === 'baixos').etiqueta, 'baix');
  const upd = await call('PUT', `/api/admin/plantilles/${t.id}`, { estructura: [...t.estructura,
    { nom: 'Escenari', etiqueta: 'Escenari', grup: 'referencia', tipus: 'referencia', x: 50, y: 5, rot: 0 },
    { nom: 'Canta 1', grup: 'canta', tipus: 'canta', x: 0, y: 0 },
    { nom: 'Mans grans', grup: 'pinya', tipus: 'mans', etiqueta: 'M 3a', mida: 1.3, x: 50, y: 96 },
    { nom: 'Grup estrany', grup: 'inventat', x: 1, y: 1 }] });
  assert.equal(upd.status, 200);
  const ref = upd.body.estructura.find((p) => p.nom === 'Escenari'); assert.equal(ref.grup, 'referencia');
  assert.equal(upd.body.estructura.find((p) => p.nom === 'Mans grans').mida, 1.3);
  assert.equal(upd.body.estructura.find((p) => p.nom === 'Grup estrany').grup, 'pinya'); // grup desconegut → pinya
  // un castell creat amb la plantilla conserva tipus i etiqueta, i la referència no es pot ocupar
  const ev = await call('POST', '/api/esdeveniments', { titol: 'Prova etiquetes', data: '2032-02-02' });
  const c = await call('POST', `/api/esdeveniments/${ev.body.id}/castells`, { nom: '4d7' });
  assert.equal(c.status, 201);
  assert.equal(c.body.posicions.find((p) => p.nom.startsWith('Crossa D')).etiqueta, 'crossa D');
  const pRef = c.body.posicions.find((p) => p.grup === 'referencia'); const pCanta = c.body.posicions.find((p) => p.grup === 'canta');
  assert.ok(pRef && pCanta);
  const asg = await call('PUT', `/api/esdeveniments/${ev.body.id}/castells/${c.body.id}/posicions`, { assignacions: [{ position_id: pRef.id, member_id: martaId }, { position_id: pCanta.id, member_id: martaId }] });
  assert.equal(asg.body.posicions.find((p) => p.id === pRef.id).member_id, null);
  assert.equal(asg.body.posicions.find((p) => p.id === pCanta.id).member_id, martaId);
  await call('POST', `/api/admin/plantilles/${t.id}/restaura`);
});

test('castells oficials per tram i còpia a una activitat', async () => {
  const tram = await call('POST', '/api/trams', { nom: 'Temporada 2031' });
  assert.equal(tram.status, 201);
  const owner = `tram:${tram.body.id}`;
  const c = await call('POST', `/api/esdeveniments/${owner}/castells`, { nom: '3d7' });
  assert.equal(c.status, 201);
  const baix = c.body.posicions.find((p) => p.nom === 'Baix 1');
  await call('PUT', `/api/esdeveniments/${owner}/castells/${c.body.id}/posicions`, { assignacions: [{ position_id: baix.id, member_id: martaId }], notificar: true });
  const trams = await call('GET', '/api/trams'); assert.equal(trams.body[0].castells[0].assignats, 1);
  const ev = await call('POST', '/api/esdeveniments', { titol: 'Actuació amb oficial', data: '2031-05-05' });
  const copia = await call('POST', `/api/esdeveniments/${ev.body.id}/castells`, { copia_de: c.body.id });
  assert.equal(copia.status, 201); assert.equal(copia.body.nom, '3d7');
  assert.equal(copia.body.posicions.find((p) => p.nom === 'Baix 1').member_id, martaId);
  const sense = await call('POST', `/api/esdeveniments/${ev.body.id}/castells`, { copia_de: c.body.id, sense_gent: true });
  assert.equal(sense.body.posicions.filter((p) => p.member_id).length, 0);
  // un casteller no pot veure els trams
  const adminCookie = cookie; cookie = '';
  await call('POST', '/api/auth/login', { email: 'pau@test.cat', password: 'contrasenya1' });
  assert.equal((await call('GET', '/api/trams')).status, 403);
  assert.equal((await call('GET', `/api/esdeveniments/${owner}/castells`)).status, 403);
  cookie = adminCookie;
  await call('DELETE', `/api/trams/${tram.body.id}`);
  assert.equal((await call('GET', `/api/esdeveniments/${owner}/castells`)).status, 404);
});

test('comptes vinculats: un tutor respon per la canalla', async () => {
  const nena = await call('POST', '/api/membres', { nom: 'Ona', es_canalla: 1, tutors: [pauId] });
  assert.deepEqual(nena.body.tutors, [pauId]);
  const ev = await call('POST', '/api/esdeveniments', { titol: 'Assaig canalla', data: '2031-06-06' });
  const adminCookie = cookie; cookie = '';
  await call('POST', '/api/auth/login', { email: 'pau@test.cat', password: 'contrasenya1' });
  const me = await call('GET', '/api/auth/me'); assert.equal(me.body.user.vinculats.length, 1); assert.equal(me.body.user.vinculats[0].id, nena.body.id);
  const r = await call('POST', `/api/esdeveniments/${ev.body.id}/assistencia`, { member_id: nena.body.id, resposta: 'si' });
  assert.equal(r.status, 200); assert.equal(r.body.vinculats[0].resposta, 'si'); assert.equal(r.body.assistencia.si, 1);
  const noPerm = await call('POST', `/api/esdeveniments/${ev.body.id}/assistencia`, { member_id: martaId, resposta: 'si' }); assert.equal(noPerm.status, 403);
  cookie = adminCookie;
});

test('grups d\'avisos', async () => {
  const g = await call('POST', '/api/grups', { nom: 'Canalla', member_ids: [martaId, pauId] });
  assert.equal(g.status, 201); assert.equal(g.body.n, 2);
  const upd = await call('PUT', `/api/grups/${g.body.id}`, { member_ids: [pauId] }); assert.equal(upd.body.n, 1);
  const sent = await call('POST', '/api/notificacions/enviar', { titol: 'Hola', cos: 'Prova de grup', grup_id: g.body.id }); assert.equal(sent.body.total, 1);
  const ev = await call('POST', '/api/esdeveniments', { titol: 'X', data: '2031-07-07' });
  const sent2 = await call('POST', `/api/esdeveniments/${ev.body.id}/missatge`, { cos: 'Grup via activitat', grup_id: g.body.id }); assert.equal(sent2.body.total, 1);
  await call('DELETE', `/api/grups/${g.body.id}`);
  assert.equal((await call('GET', '/api/grups')).body.length, 0);
});

test('entrar amb Google no configurat', async () => {
  const r = await call('POST', '/api/auth/google', { credential: 'x' }); assert.equal(r.status, 400);
});

test('falques per rengla i mides configurables', async () => {
  const cfg = await call('PUT', '/api/admin/settings', { falques_cm: '6, 2, 4, abc' }); assert.deepEqual(cfg.body.settings.falques_cm, [2, 4, 6]);
  const ev = await call('POST', '/api/esdeveniments', { titol: 'Prova neta', data: '2031-08-08' });
  const c = await call('POST', `/api/esdeveniments/${ev.body.id}/castells`, { nom: '3d7' });
  const upd = await call('PUT', `/api/esdeveniments/${ev.body.id}/castells/${c.body.id}`, { falques: { neta: { 1: [4, 2], 2: [], 3: ['x', 99] }, complet: { 2: [6] } } });
  assert.deepEqual(upd.body.falques, { complet: { 2: [6] }, neta: { 1: [4, 2] } });
  const again = await call('GET', `/api/esdeveniments/${ev.body.id}/castells`); assert.deepEqual(again.body[0].falques.neta, { 1: [4, 2] });
});

test('pissarra: hora de cada prova, prova neta i disponibilitat', async () => {
  const ev = await call('POST', '/api/esdeveniments', { titol: 'Assaig pissarra', tipus: 'assaig', data: '2031-09-09', hora_inici: '20:00' });
  const neta = await call('POST', `/api/esdeveniments/${ev.body.id}/castells`, { nom: '2d5n', hora: '20:40' });
  assert.equal(neta.body.neta, 1); assert.equal(neta.body.descripcio, 'Torre de 5 net'); assert.ok(neta.body.posicions.every((p) => ['tronc', 'canalla'].includes(p.grup)));
  const descans = await call('POST', `/api/esdeveniments/${ev.body.id}/castells`, { nom: 'Descans', hora: '21:10' }); assert.equal(descans.body.posicions.length, 0);
  const c = await call('POST', `/api/esdeveniments/${ev.body.id}/castells`, { nom: '3d6', hora: '21:05' });
  const badHora = await call('POST', `/api/esdeveniments/${ev.body.id}/castells`, { nom: '3d6', hora: '9pm' }); assert.equal(badHora.status, 400);
  // Marta arriba a les 21:00 (ok per al 3d6 de les 21:05, tard per al 2d5n de les 20:40); Pau no ve
  await call('POST', `/api/esdeveniments/${ev.body.id}/assistencia`, { member_id: martaId, resposta: 'si', hora_arribada_prevista: '21:00' });
  await call('POST', `/api/esdeveniments/${ev.body.id}/assistencia`, { member_id: pauId, resposta: 'no' });
  const seg = neta.body.posicions.find((p) => p.nom === 'Segon dreta');
  const r1 = await call('PUT', `/api/esdeveniments/${ev.body.id}/castells/${neta.body.id}/posicions`, { assignacions: [{ position_id: seg.id, member_id: martaId }] });
  assert.equal(r1.body.conflictes.length, 1); assert.equal(r1.body.conflictes[0].estat, 'tard');
  const baix = c.body.posicions.find((p) => p.nom === 'Baix 1'); const seg1 = c.body.posicions.find((p) => p.nom === 'Segon 1');
  const r2 = await call('PUT', `/api/esdeveniments/${ev.body.id}/castells/${c.body.id}/posicions`, { assignacions: [{ position_id: baix.id, member_id: martaId }, { position_id: seg1.id, member_id: pauId }] });
  assert.deepEqual(r2.body.conflictes.map((k) => k.estat), ['no']);
  const pis = await call('GET', `/api/esdeveniments/${ev.body.id}/pissarra`);
  assert.deepEqual(pis.body.map((x) => x.nom), ['2d5n', '3d6', 'Descans']);
  assert.equal(pis.body[0].conflictes.length, 1); assert.equal(pis.body[1].presents_a_lhora, 1);
  const mv = await call('PUT', `/api/esdeveniments/${ev.body.id}/castells/${neta.body.id}`, { hora: '21:30' }); assert.equal(mv.body.conflictes.length, 0);
});

test('els castellers veuen la pinya però no el tronc', async () => {
  const ev = await call('POST', '/api/esdeveniments', { titol: 'Tronc ocult', data: '2031-10-10' });
  const c = await call('POST', `/api/esdeveniments/${ev.body.id}/castells`, { nom: '3d6', hora: '20:30' });
  const seg = c.body.posicions.find((p) => p.nom === 'Segon 1'); const seg2 = c.body.posicions.find((p) => p.nom === 'Segon 2'); const cr = c.body.posicions.find((p) => p.nom === 'Crossa D (rengla 1)');
  const adminId = (await call('GET', '/api/auth/me')).body.user.id;
  await call('PUT', `/api/esdeveniments/${ev.body.id}/castells/${c.body.id}/posicions`, { assignacions: [{ position_id: seg.id, member_id: martaId }, { position_id: seg2.id, member_id: pauId }, { position_id: cr.id, member_id: adminId }], notificar: true });
  const adminCookie = cookie; cookie = '';
  await call('POST', '/api/auth/login', { email: 'pau@test.cat', password: 'contrasenya1' });
  // mentre la pinya és un esborrany, en Pau no la veu (ni a la pissarra ni a la seva posició) i no ha rebut cap avís
  assert.equal((await call('GET', `/api/esdeveniments/${ev.body.id}/castells`)).body.length, 0);
  assert.equal((await call('GET', `/api/esdeveniments/${ev.body.id}/pissarra`)).body.length, 0);
  assert.equal((await call('GET', `/api/esdeveniments/${ev.body.id}`)).body.les_meves_posicions.length, 0);
  assert.ok(!(await call('GET', '/api/notificacions')).body.notificacions.some((n) => n.titol.includes('3d6')));
  // la tècnica la publica amb avís: ara sí
  const pub = await call('PUT', `/api/esdeveniments/${ev.body.id}/castells/${c.body.id}`, { publicat: true, notificar: true }, { cookie: adminCookie, keep: false });
  assert.equal(pub.status, 200); assert.equal(pub.body.publicat, 1); assert.equal(pub.body.avisats, 3);
  assert.ok((await call('GET', '/api/notificacions')).body.notificacions.some((n) => n.titol.includes('3d6')));
  assert.equal((await call('GET', `/api/esdeveniments/${ev.body.id}`)).body.les_meves_posicions.length, 1);
  const list = await call('GET', `/api/esdeveniments/${ev.body.id}/castells`);
  const k = list.body[0];
  assert.equal(k.tronc_ocult, true);
  assert.equal(k.posicions.find((p) => p.id === seg.id).member_id, null); assert.equal(k.posicions.find((p) => p.id === seg.id).ocult, true);
  assert.equal(k.posicions.find((p) => p.id === seg2.id).member_id, pauId); // la seva sí
  assert.equal(k.posicions.find((p) => p.id === cr.id).member_id, adminId); // la pinya es veu
  assert.deepEqual(k.conflictes, []);
  cookie = adminCookie;
  const staff = await call('GET', `/api/esdeveniments/${ev.body.id}/castells`);
  assert.equal(staff.body[0].posicions.find((p) => p.id === seg.id).member_id, martaId);
});

test('rols i permisos configurables', async () => {
  const cat = await call('GET', '/api/admin/rols');
  assert.ok(cat.body.rols.some((r) => r.id === 'casteller')); assert.ok(cat.body.cataleg.length > 5);
  assert.ok(!cat.body.permisos.casteller.includes('veure_tronc'));
  // Dona als castellers el permís de veure el tronc i crea un rol «Cap de colla» amb permisos de tècnica
  const upd = await call('PUT', '/api/admin/rols', { rols: [...cat.body.rols, { id: 'cap_de_colla', nom: 'Cap de colla' }], permisos: { ...cat.body.permisos, casteller: [...cat.body.permisos.casteller, 'veure_tronc'], cap_de_colla: cat.body.permisos.tecnica } });
  assert.equal(upd.status, 200); assert.ok(upd.body.rols.some((r) => r.id === 'cap_de_colla' && !r.fix)); assert.ok(upd.body.permisos.casteller.includes('veure_tronc'));
  const ev = await call('POST', '/api/esdeveniments', { titol: 'Tronc visible', data: '2031-11-11' });
  const c = await call('POST', `/api/esdeveniments/${ev.body.id}/castells`, { nom: '3d6' });
  const seg = c.body.posicions.find((p) => p.nom === 'Segon 1');
  await call('PUT', `/api/esdeveniments/${ev.body.id}/castells/${c.body.id}/posicions`, { assignacions: [{ position_id: seg.id, member_id: martaId }] });
  await call('PUT', `/api/esdeveniments/${ev.body.id}/castells/${c.body.id}`, { publicat: true });
  const adminCookie = cookie; cookie = '';
  await call('POST', '/api/auth/login', { email: 'pau@test.cat', password: 'contrasenya1' });
  const me = await call('GET', '/api/auth/me'); assert.ok(me.body.user.permisos.includes('veure_tronc'));
  const list = await call('GET', `/api/esdeveniments/${ev.body.id}/castells`);
  assert.equal(list.body[0].posicions.find((p) => p.id === seg.id).member_id, martaId); // ara sí que ho veu
  assert.equal((await call('GET', '/api/trams')).status, 403); // però continua sense gestionar pinyes
  const noAdmin = await call('PUT', '/api/admin/rols', { rols: [], permisos: {} }); assert.equal(noAdmin.status, 403);
  // treu als castellers el permís de veure els membres: Pau només es veu a ell mateix
  const permsCast = upd.body.permisos.casteller;
  await call('PUT', '/api/admin/rols', { rols: upd.body.rols, permisos: { ...upd.body.permisos, casteller: permsCast.filter((x) => x !== 'veure_membres') } }, { cookie: adminCookie, keep: false });
  const sols = await call('GET', '/api/membres'); assert.equal(sols.status, 200); assert.ok(sols.body.some((m) => m.id === pauId)); assert.ok(!sols.body.some((m) => m.id === martaId)); // ell i la canalla vinculada, prou
  assert.equal((await call('GET', `/api/membres/${martaId}`)).status, 403);
  assert.equal((await call('GET', `/api/membres/${pauId}`)).status, 200);
  await call('PUT', '/api/admin/rols', { rols: upd.body.rols, permisos: upd.body.permisos }, { cookie: adminCookie, keep: false });
  assert.ok((await call('GET', '/api/membres')).body.length > 1);
  cookie = adminCookie;
  // assigna el rol nou a Pau i comprova que pot gestionar pinyes
  await call('PUT', `/api/membres/${pauId}`, { rol: 'cap_de_colla' });
  cookie = '';
  await call('POST', '/api/auth/login', { email: 'pau@test.cat', password: 'contrasenya1' });
  assert.equal((await call('GET', '/api/trams')).status, 200);
  cookie = adminCookie;
  // elimina el rol: Pau torna a casteller
  const del = await call('PUT', '/api/admin/rols', { rols: cat.body.rols, permisos: cat.body.permisos });
  assert.ok(!del.body.rols.some((r) => r.id === 'cap_de_colla'));
  assert.equal((await call('GET', `/api/membres/${pauId}`)).body.rol, 'casteller');
  const rolInvalid = await call('PUT', `/api/membres/${pauId}`, { rol: 'inventat' }); assert.equal(rolInvalid.status, 400);
});

test('músics a les actuacions i grups dinàmics', async () => {
  await call('PUT', `/api/membres/${martaId}`, { instruments: ['gralla', 'tabal'] });
  const ev = await call('POST', '/api/esdeveniments', { titol: 'Actuació amb músics', tipus: 'actuacio', data: '2031-12-12', hora_inici: '12:00' });
  await call('POST', `/api/esdeveniments/${ev.body.id}/assistencia`, { member_id: martaId, resposta: 'si', hora_arribada_prevista: '12:30' });
  const r = await call('PUT', `/api/esdeveniments/${ev.body.id}/musics`, { gralla: [martaId], tabal: [pauId], notificar: true });
  assert.equal(r.status, 200); assert.equal(r.body.musics.gralla[0].nom_mostrar, 'Marta Puig'); assert.equal(r.body.musics.gralla[0].disponibilitat, 'tard'); assert.equal(r.body.musics.tabal.length, 1);
  const r2 = await call('PUT', `/api/esdeveniments/${ev.body.id}/musics`, { tabal: [] }); assert.equal(r2.body.musics.tabal.length, 0); assert.equal(r2.body.musics.gralla.length, 1);
  const adminCookie = cookie; cookie = '';
  await call('POST', '/api/auth/login', { email: 'pau@test.cat', password: 'contrasenya1' });
  const noPerm = await call('PUT', `/api/esdeveniments/${ev.body.id}/musics`, { gralla: [] }); assert.equal(noPerm.status, 403);
  const inbox = await call('GET', '/api/notificacions'); assert.ok(inbox.body.notificacions.some((n) => n.titol.startsWith('Toques el tabal')));
  cookie = adminCookie;
  const ics = await call('GET', '/api/cal/links'); const txt = await (await fetch(base + new URL(ics.body.ics).pathname)).text(); assert.ok(!txt.includes('Músics: gralla'));
  // grup dinàmic: tècnica + gralles
  const g = await call('POST', '/api/grups', { nom: 'Tècnica i gralles', tipus: 'dinamic', rols: ['tecnica'], instruments: ['gralla'] });
  assert.equal(g.status, 201); assert.equal(g.body.tipus, 'dinamic'); assert.ok(g.body.membres.some((m) => m.id === martaId));
  const nou = await call('POST', '/api/membres', { nom: 'Nova', rol: 'tecnica' });
  const g2 = await call('GET', '/api/grups'); assert.ok(g2.body[0].membres.some((m) => m.id === nou.body.id)); // s'hi afegeix sol
  const sent = await call('POST', '/api/notificacions/enviar', { titol: 'Hola', cos: 'Dinàmic', grup_id: g.body.id }); assert.equal(sent.body.total, g2.body[0].n);
  const est = await call('PUT', `/api/grups/${g.body.id}`, { tipus: 'estatic', member_ids: [pauId] }); assert.equal(est.body.n, 1);
});

test('veure l\'app com un altre membre (només lectura) i registre de canvis', async () => {
  const adminCookie = cookie;
  // l'admin veu l'app com en Pau: GET funciona, qualsevol canvi queda bloquejat
  const sup = await call('POST', `/api/auth/suplanta/${pauId}`);
  assert.equal(sup.status, 200); assert.equal(sup.body.user.id, pauId); assert.ok(sup.body.user.suplantat_per);
  const me = await call('GET', '/api/auth/me'); assert.equal(me.body.user.id, pauId); assert.ok(me.body.user.suplantat_per.nom);
  const ev = (await call('GET', '/api/esdeveniments')).body[0];
  const blocked = await call('POST', `/api/esdeveniments/${ev.id}/assistencia`, { resposta: 'si' });
  assert.equal(blocked.status, 403); assert.equal(blocked.body.nomes_lectura, true);
  assert.equal((await call('PUT', `/api/membres/${pauId}`, { malnom: 'X' })).status, 403);
  assert.equal((await call('POST', `/api/auth/suplanta/${martaId}`)).status, 403); // no es pot encadenar
  const fi = await call('POST', '/api/auth/suplanta/fi'); assert.equal(fi.status, 200); assert.equal(fi.body.user.rol, 'admin');
  // un casteller no pot suplantar
  const pauSession = cookie; cookie = '';
  await call('POST', '/api/auth/login', { email: 'pau@test.cat', password: 'contrasenya1' });
  assert.equal((await call('POST', `/api/auth/suplanta/${martaId}`)).status, 403);
  // en Pau respon a una activitat: queda al registre de canvis
  const ev2 = await call('POST', '/api/esdeveniments', { titol: 'Auditada', data: '2032-05-05' }, { cookie: adminCookie, keep: false });
  const r = await call('POST', `/api/esdeveniments/${ev2.body.id}/assistencia`, { resposta: 'potser', hora_arribada_prevista: '21:00' }); assert.equal(r.status, 200);
  cookie = adminCookie;
  let log = (await call('GET', '/api/admin/auditoria')).body;
  const e1 = log.find((x) => x.event_id === ev2.body.id && x.member_id === pauId);
  assert.ok(e1, 'hi ha l\'entrada de Pau'); assert.ok(e1.accio.includes('Potser')); assert.ok(e1.detall.includes('21:00')); assert.equal(e1.event_titol, 'Auditada');
  assert.ok(log.some((x) => x.accio.includes('veure l\'app com un altre membre')));
  // només s'auditen els rols triats: si només s'audita la junta, els castellers no hi surten
  await call('PUT', '/api/admin/settings', { auditoria_rols: ['junta'] });
  cookie = pauSession;
  await call('POST', `/api/esdeveniments/${ev2.body.id}/assistencia`, { resposta: 'no' });
  cookie = adminCookie;
  log = (await call('GET', '/api/admin/auditoria')).body;
  assert.ok(!log.some((x) => x.event_id === ev2.body.id && x.member_id === pauId && x.accio.includes('No vinc')));
  await call('PUT', '/api/admin/settings', { auditoria_rols: [] });
});

test('suggeriments sobre l\'app i neteja de l\'auditoria', async () => {
  const adminCookie = cookie; cookie = '';
  await call('POST', '/api/auth/login', { email: 'pau@test.cat', password: 'contrasenya1' });
  const curt = await call('POST', '/api/suggeriments', { tipus: 'proposta', text: 'hola' }); assert.equal(curt.status, 400);
  const r = await call('POST', '/api/suggeriments', { tipus: 'proposta', text: 'Estaria bé poder veure el temps que farà el dia de l\'actuació' });
  assert.equal(r.status, 201); assert.equal(r.body.estat, 'nou'); assert.ok(r.body.autor.startsWith('Pau'));
  assert.equal((await call('PUT', `/api/suggeriments/${r.body.id}`, { estat: 'fet' })).status, 403); // només administració
  const meus = await call('GET', '/api/suggeriments'); assert.equal(meus.body.length, 1);
  cookie = adminCookie;
  // l'administració ho ha rebut a la safata
  const inbox = await call('GET', '/api/notificacions');
  assert.ok(inbox.body.notificacions.some((n) => n.titol.includes('Proposta sobre l\'app')));
  const tots = await call('GET', '/api/suggeriments'); assert.ok(tots.body.some((x) => x.id === r.body.id));
  const upd = await call('PUT', `/api/suggeriments/${r.body.id}`, { estat: 'fet', resposta: 'Bona idea, ho mirem' });
  assert.equal(upd.body.estat, 'fet'); assert.equal(upd.body.resposta, 'Bona idea, ho mirem');
  cookie = '';
  await call('POST', '/api/auth/login', { email: 'pau@test.cat', password: 'contrasenya1' });
  const pauInbox = await call('GET', '/api/notificacions'); assert.ok(pauInbox.body.notificacions.some((n) => n.titol.includes('Resposta al teu suggeriment')));
  cookie = adminCookie;
  // neteja: una entrada antiga de l'auditoria desapareix, les recents no
  const { store } = await import('../src/data.js');
  const { netejaAuditoria } = await import('../src/services/auditoria.js');
  await store.add('auditoria', { ts: '2024-01-01T10:00:00.000Z', member_id: 'x', nom: 'Vell', rol: 'junta', accio: 'antiga' });
  const abans = (await call('GET', '/api/admin/auditoria')).body.length;
  const n = await netejaAuditoria(13);
  assert.ok(n >= 1);
  const despres = (await call('GET', '/api/admin/auditoria')).body;
  assert.equal(despres.length, abans - n); assert.ok(!despres.some((x) => x.accio === 'antiga'));
});

test('cada membre veu els seus grups d\'avisos i se\'n pot donar de baixa', async () => {
  const adminCookie = cookie;
  const est = await call('POST', '/api/grups', { nom: 'Cotxes', member_ids: [pauId, martaId] });
  const din = await call('POST', '/api/grups', { nom: 'Tots els castellers', tipus: 'dinamic', rols: ['casteller'] });
  assert.equal(est.status, 201); assert.equal(din.status, 201);
  cookie = '';
  await call('POST', '/api/auth/login', { email: 'pau@test.cat', password: 'contrasenya1' });
  assert.equal((await call('GET', '/api/grups')).status, 403); // no pot gestionar grups
  assert.equal((await call('POST', '/api/grups', { nom: 'X' })).status, 403);
  let meus = (await call('GET', '/api/grups/meus')).body;
  assert.ok(meus.some((g) => g.nom === 'Cotxes') && meus.some((g) => g.nom === 'Tots els castellers'));
  assert.ok(!meus.some((g) => g.membres)); // sense la llista d'altres membres
  assert.equal((await call('POST', `/api/grups/${est.body.id}/surt`)).status, 200);
  assert.equal((await call('POST', `/api/grups/${din.body.id}/surt`)).status, 200);
  meus = (await call('GET', '/api/grups/meus')).body;
  assert.ok(!meus.some((g) => g.nom === 'Cotxes') && !meus.some((g) => g.nom === 'Tots els castellers'));
  cookie = adminCookie;
  const g = (await call('GET', '/api/grups')).body.find((x) => x.id === din.body.id);
  assert.ok(!g.membres.some((m) => m.id === pauId)); assert.ok(g.exclosos.includes(pauId));
});

test('analítica de castells per gamma i estat', async () => {
  const ev = await call('POST', '/api/esdeveniments', { titol: 'Diada analítica', tipus: 'diada', data: '2026-11-11' });
  const c1 = await call('POST', `/api/esdeveniments/${ev.body.id}/castells`, { nom: '3d7' });
  const c2 = await call('POST', `/api/esdeveniments/${ev.body.id}/castells`, { nom: '4d7' });
  await call('POST', `/api/esdeveniments/${ev.body.id}/castells`, { nom: 'Descans' });
  await call('PUT', `/api/esdeveniments/${ev.body.id}/castells/${c1.body.id}`, { estat: 'descarregat' });
  await call('PUT', `/api/esdeveniments/${ev.body.id}/castells/${c2.body.id}`, { estat: 'intent' });
  const r = await call('GET', '/api/admin/analitica/castells?temporada=2026');
  assert.equal(r.status, 200);
  const meus = r.body.items.filter((i) => i.event_id === ev.body.id);
  assert.equal(meus.length, 2); // el descans no compta
  assert.equal(meus.find((i) => i.nom === '3d7').estat, 'descarregat'); assert.equal(meus.find((i) => i.nom === '3d7').gamma, 7); assert.equal(meus.find((i) => i.nom === '4d7').estructura, 4);
});

test('bloquejar l\'accés d\'un membre sense donar-lo de baixa', async () => {
  const adminCookie = cookie;
  const upd = await call('PUT', `/api/membres/${pauId}`, { bloquejat: true });
  assert.equal(upd.status, 200); assert.equal(upd.body.bloquejat, 1); assert.equal(upd.body.actiu, 1);
  assert.ok((await call('GET', '/api/membres')).body.some((m) => m.id === pauId)); // continua sent membre actiu
  cookie = '';
  const login = await call('POST', '/api/auth/login', { email: 'pau@test.cat', password: 'contrasenya1' });
  assert.equal(login.status, 403); assert.ok(login.body.error.includes('bloquejat'));
  cookie = adminCookie;
  // la tècnica no pot bloquejar ni desbloquejar
  cookie = ''; await call('POST', '/api/auth/login', { email: 'marta@test.cat', password: 'contrasenya2' });
  const tec = await call('PUT', `/api/membres/${pauId}`, { bloquejat: false }); assert.equal(tec.body.bloquejat, 1);
  cookie = adminCookie;
  await call('PUT', `/api/membres/${pauId}`, { bloquejat: false });
  cookie = ''; assert.equal((await call('POST', '/api/auth/login', { email: 'pau@test.cat', password: 'contrasenya1' })).status, 200);
  cookie = adminCookie;
});

test('patrocinadors', async () => {
  const adminCookie = cookie;
  const c = await call('POST', '/api/patrocinadors', { nom: 'Forn del Poble', contacte: 'Anna', data_inici: '2026-01-01', data_fi: '2026-12-31', import_eur: '350,50' });
  assert.equal(c.status, 201); assert.equal(c.body.import_eur, 350.5); assert.equal(c.body.vigent, true);
  const old = await call('POST', '/api/patrocinadors', { nom: 'Antic', data_fi: '2020-01-01', import_eur: 100 }); assert.equal(old.body.vigent, false);
  assert.equal((await call('POST', '/api/patrocinadors', { nom: '' })).status, 400);
  assert.equal((await call('POST', '/api/patrocinadors', { nom: 'X', data_fi: 'ahir' })).status, 400);
  const list = await call('GET', '/api/patrocinadors'); assert.equal(list.body[0].nom, 'Forn del Poble'); // els vigents primer
  const upd = await call('PUT', `/api/patrocinadors/${c.body.id}`, { import_eur: 400 }); assert.equal(upd.body.import_eur, 400);
  await call('DELETE', `/api/patrocinadors/${old.body.id}`);
  assert.equal((await call('GET', '/api/patrocinadors')).body.length, 1);
  // la tècnica (sense el permís) no hi accedeix
  cookie = ''; await call('POST', '/api/auth/login', { email: 'marta@test.cat', password: 'contrasenya2' });
  assert.equal((await call('GET', '/api/patrocinadors')).status, 403);
  cookie = adminCookie;
});

test('àpat amb menús i convidats, i autocar amb data límit', async () => {
  const adminCookie = cookie;
  const ev = await call('POST', '/api/esdeveniments', { titol: 'Diada amb dinar', tipus: 'diada', data: '2031-05-05',
    apat: { actiu: true, tipus: 'dinar', lloc: 'Local', preu: 15, preu_convidat: 20, limit: '2031-05-01T20:00', menus: ['basal', 'vega', 'sense_gluten'], convidats: true },
    autocar: { actiu: true, sortida_lloc: 'Plaça Major', sortida_hora: '08:30', places: 55, limit: '2031-05-01', convidats: true } });
  assert.equal(ev.status, 201); assert.equal(ev.body.apat.tipus, 'dinar'); assert.deepEqual(ev.body.apat.menus, ['basal', 'vega', 'sense_gluten']); assert.equal(ev.body.autocar.places, 55);
  assert.equal(ev.body.inscripcions_resum.apat.total, 0);
  cookie = ''; await call('POST', '/api/auth/login', { email: 'pau@test.cat', password: 'contrasenya1' });
  const ins = await call('POST', `/api/esdeveniments/${ev.body.id}/inscripcio`, { apat_ve: true, menu: 'vega', convidats: [{ nom: 'Mare de Pau', menu: 'sense_gluten' }, { nom: 'Veí', menu: 'inexistent' }], observacions: 'al·lèrgia als fruits secs', autocar_ve: true, autocar_places: 3 });
  assert.equal(ins.status, 200);
  assert.equal(ins.body.inscripcio.menu, 'vega'); assert.equal(ins.body.inscripcio.convidats.length, 2); assert.equal(ins.body.inscripcio.convidats[1].menu, 'basal'); // menú invàlid → el primer
  assert.equal(ins.body.inscripcions_resum.apat.total, 3); assert.equal(ins.body.inscripcions_resum.apat.per_menu.vega, 1); assert.equal(ins.body.inscripcions_resum.autocar.places, 3);
  assert.equal((await call('POST', `/api/esdeveniments/${ev.body.id}/inscripcio`, { menu: 'carn' })).status, 400);
  // els inscrits només els veu qui gestiona activitats
  assert.equal((await call('GET', `/api/esdeveniments/${ev.body.id}/inscripcions`)).status, 403);
  cookie = adminCookie;
  const llista = await call('GET', `/api/esdeveniments/${ev.body.id}/inscripcions`);
  assert.equal(llista.body.length, 1); assert.ok(llista.body[0].nom_mostrar.startsWith('Pau')); assert.equal(llista.body[0].observacions, 'al·lèrgia als fruits secs');
  // data límit passada: els membres ja no poden canviar res, la junta sí
  await call('PUT', `/api/esdeveniments/${ev.body.id}`, { apat: { ...ev.body.apat, limit: '2020-01-01T00:00' }, autocar: { ...ev.body.autocar, limit: '2020-01-01' } });
  cookie = ''; await call('POST', '/api/auth/login', { email: 'pau@test.cat', password: 'contrasenya1' });
  assert.equal((await call('POST', `/api/esdeveniments/${ev.body.id}/inscripcio`, { apat_ve: false })).status, 400);
  assert.equal((await call('POST', `/api/esdeveniments/${ev.body.id}/inscripcio`, { autocar_ve: false })).status, 400);
  cookie = adminCookie;
  assert.equal((await call('POST', `/api/esdeveniments/${ev.body.id}/inscripcio`, { member_id: pauId, autocar_ve: false })).status, 200);
  // sense àpat ni autocar no s'hi pot apuntar ningú
  const sense = await call('POST', '/api/esdeveniments', { titol: 'Assaig normal', data: '2031-05-06' });
  assert.equal((await call('POST', `/api/esdeveniments/${sense.body.id}/inscripcio`, { apat_ve: true })).status, 400);
});

test('pissarra: reordenar i hores en cadena', async () => {
  const ev = await call('POST', '/api/esdeveniments', { titol: 'Assaig cadena', tipus: 'assaig', data: '2031-03-03', hora_inici: '20:30' });
  const a = await call('POST', `/api/esdeveniments/${ev.body.id}/castells`, { nom: '3d7', durada: 10 });
  const b = await call('POST', `/api/esdeveniments/${ev.body.id}/castells`, { nom: 'Descans', durada: 15 });
  const c = await call('POST', `/api/esdeveniments/${ev.body.id}/castells`, { nom: '4d7', durada: 20 });
  // en cadena des de l'hora d'inici de l'activitat
  let r = await call('PUT', `/api/esdeveniments/${ev.body.id}/pissarra`, { cadena: true });
  assert.equal(r.status, 200); assert.deepEqual(r.body.map((x) => [x.nom, x.hora]), [['3d7', '20:30'], ['Descans', '20:40'], ['4d7', '20:55']]);
  // reordena: el 4d7 passa primer; les hores es recalculen
  r = await call('PUT', `/api/esdeveniments/${ev.body.id}/pissarra`, { ids: [c.body.id, a.body.id, b.body.id], cadena: true });
  assert.deepEqual(r.body.map((x) => [x.nom, x.hora]), [['4d7', '20:30'], ['3d7', '20:50'], ['Descans', '21:00']]);
  // canvia l'hora d'una prova del mig: només es recalculen les següents
  r = await call('PUT', `/api/esdeveniments/${ev.body.id}/pissarra`, { des_de: a.body.id, hora: '21:10', cadena: true });
  assert.deepEqual(r.body.map((x) => [x.nom, x.hora]), [['4d7', '20:30'], ['3d7', '21:10'], ['Descans', '21:20']]);
  // sense cadena, només canvia l'ordre
  r = await call('PUT', `/api/esdeveniments/${ev.body.id}/pissarra`, { ids: [b.body.id, c.body.id, a.body.id] });
  assert.deepEqual(r.body.map((x) => x.nom), ['Descans', '4d7', '3d7']); assert.equal(r.body[0].hora, '21:20');
  assert.equal((await call('PUT', `/api/esdeveniments/${ev.body.id}/pissarra`, { des_de: a.body.id, hora: '25:99' })).status, 400);
});

test('analítica del tronc: castells fets per cada membre', async () => {
  const ev = await call('POST', '/api/esdeveniments', { titol: 'Actuació tronc', tipus: 'actuacio', data: '2026-10-25' });
  const mk = async (nom, estat) => { const c = await call('POST', `/api/esdeveniments/${ev.body.id}/castells`, { nom }); const seg = c.body.posicions.find((p) => p.nom === 'Segon 1'); const cr = c.body.posicions.find((p) => p.nom.startsWith('Crossa')); await call('PUT', `/api/esdeveniments/${ev.body.id}/castells/${c.body.id}/posicions`, { assignacions: [{ position_id: seg.id, member_id: martaId }, ...(cr ? [{ position_id: cr.id, member_id: pauId }] : [])] }); await call('PUT', `/api/esdeveniments/${ev.body.id}/castells/${c.body.id}`, { estat }); };
  await mk('4d6', 'descarregat'); await mk('4d6', 'carregat'); await mk('3d6a', 'descarregat'); await mk('3d6', 'intent');
  const r = await call('GET', '/api/admin/analitica/tronc?temporada=2026');
  assert.equal(r.status, 200);
  const marta = r.body.items.filter((i) => i.member_id === martaId && i.event_id === ev.body.id);
  assert.equal(marta.filter((i) => i.castell === '4d6').length, 2); assert.equal(marta.filter((i) => i.castell === '3d6a').length, 1); assert.equal(marta.find((i) => i.castell === '3d6').estat, 'intent');
  assert.ok(!r.body.items.some((i) => i.member_id === pauId && i.event_id === ev.body.id)); // la pinya no compta
  // la junta sense gestionar pinyes no hi accedeix
  const adminCookie = cookie; cookie = '';
  await call('POST', '/api/auth/login', { email: 'pau@test.cat', password: 'contrasenya1' });
  assert.equal((await call('GET', '/api/admin/analitica/tronc')).status, 403);
  cookie = adminCookie;
});

test('activar el compte amb Google des de la invitació (encara que el correu sigui un altre)', async () => {
  const { config } = await import('../src/config.js');
  const realFetch = globalThis.fetch; const abans = config.googleClientId;
  config.googleClientId = 'client-prova';
  globalThis.fetch = async (url, opts) => {
    if (String(url).startsWith('https://oauth2.googleapis.com/tokeninfo')) {
      const cred = new URL(url).searchParams.get('id_token');
      const [sub, email] = cred.split('|');
      return new Response(JSON.stringify({ aud: 'client-prova', email_verified: 'true', sub, email }), { status: 200 });
    }
    return realFetch(url, opts);
  };
  try {
    const adminCookie = cookie;
    const m = await call('POST', '/api/membres', { nom: 'Convidada', email: 'convidada@outlook.com' });
    const inv = await call('POST', `/api/membres/${m.body.id}/invite`); const tok = inv.body.url.split('/invitacio/')[1];
    cookie = '';
    // sense invitació, un Google amb un altre correu no troba el membre
    assert.equal((await call('POST', '/api/auth/google', { credential: 'sub-1|convidada@gmail.com' })).status, 404);
    // amb la invitació, el compte queda activat i vinculat a aquest Google
    const r = await call('POST', '/api/auth/google', { credential: 'sub-1|convidada@gmail.com', invite: tok });
    assert.equal(r.status, 200); assert.equal(r.body.user.id, m.body.id);
    assert.equal((await call('GET', `/api/auth/invite/${tok}`)).status, 404); // la invitació ja no serveix
    // a partir d'ara entra amb Google directament
    cookie = '';
    const r2 = await call('POST', '/api/auth/google', { credential: 'sub-1|convidada@gmail.com' }); assert.equal(r2.status, 200); assert.equal(r2.body.user.id, m.body.id);
    // un Google que ja és d'un altre membre no es pot vincular a una altra invitació
    cookie = adminCookie;
    const m2 = await call('POST', '/api/membres', { nom: 'Segona', email: 'segona@exemple.cat' });
    const tok2 = (await call('POST', `/api/membres/${m2.body.id}/invite`)).body.url.split('/invitacio/')[1];
    cookie = '';
    assert.equal((await call('POST', '/api/auth/google', { credential: 'sub-1|convidada@gmail.com', invite: tok2 })).status, 400);
    cookie = adminCookie;
  } finally { globalThis.fetch = realFetch; config.googleClientId = abans; }
});

test('WhatsApp per plantilla: paràmetres sense salts de línia', async () => {
  const { config } = await import('../src/config.js');
  const { sendWhatsApp } = await import('../src/services/whatsapp.js');
  const abans = { ...config.whatsapp }; const realFetch = globalThis.fetch; let enviat = null;
  Object.assign(config.whatsapp, { token: 't', phoneNumberId: '123', template: 'avis_colla', templateLang: 'ca' });
  globalThis.fetch = async (url, opts) => { enviat = { url, body: JSON.parse(opts.body) }; return new Response('{"messages":[{"id":"x"}]}', { status: 200 }); };
  try {
    await sendWhatsApp('+34 600 111 222', { title: 'Demà assaig', text: 'Assaig a les 20:30\nLocal de la colla', url: 'https://app/esdeveniments/1' });
    assert.ok(enviat.url.includes('/123/messages')); assert.equal(enviat.body.to, '34600111222'); assert.equal(enviat.body.template.name, 'avis_colla');
    const [p1, p2] = enviat.body.template.components[0].parameters.map((p) => p.text);
    assert.equal(p1, 'Demà assaig'); assert.ok(!/[\n\t]/.test(p2)); assert.ok(p2.includes('Local de la colla') && p2.includes('https://app/esdeveniments/1'));
  } finally { globalThis.fetch = realFetch; Object.assign(config.whatsapp, abans); }
});

test('catàleg de troncs: crear, col·locar, duplicar i importar a una prova', async () => {
  const t = await call('POST', '/api/troncs', { castell: '4d6', nom: '4d6 titular', grup: 'Titulars' });
  assert.equal(t.status, 201); assert.equal(t.body.castell, '4d6');
  assert.ok(t.body.posicions.every((p) => ['baixos', 'tronc'].includes(p.grup)), 'només baixos i tronc');
  assert.equal(t.body.posicions.length, 12); // 4 rengles × 3 pisos (baix, segon, terç)
  assert.equal((await call('POST', '/api/troncs', { castell: 'castell raro' })).status, 400);
  const seg1 = t.body.posicions.find((p) => p.nom === 'Segon 1'), baix2 = t.body.posicions.find((p) => p.nom === 'Baix 2');
  const upd = await call('PUT', `/api/troncs/${t.body.id}`, { posicions: [{ id: seg1.id, member_id: martaId }, { id: baix2.id, member_id: pauId }], falques: { 1: [2, 4], 2: ['x'] } });
  assert.equal(upd.status, 200); assert.deepEqual(upd.body.falques, { 1: [2, 4] });
  assert.equal((await call('PUT', `/api/troncs/${t.body.id}`, { posicions: [{ id: baix2.id, member_id: martaId }] })).status, 400); // dues vegades al mateix tronc
  const dup = await call('POST', '/api/troncs', { copia_de: t.body.id });
  assert.equal(dup.status, 201); assert.equal(dup.body.posicions.filter((p) => p.member_id).length, 2); assert.notEqual(dup.body.posicions[0].id, t.body.posicions[0].id);
  // importa a una prova nova d'una activitat
  const ev = await call('POST', '/api/esdeveniments', { titol: 'Assaig amb tronc', tipus: 'assaig', data: '2031-04-04' });
  const imp = await call('POST', `/api/troncs/${t.body.id}/importa`, { event_id: ev.body.id, crear: true, hora: '20:30' });
  assert.equal(imp.status, 200); assert.equal(imp.body.resum.colocats, 2);
  const c = (await call('GET', `/api/esdeveniments/${ev.body.id}/castells`)).body.find((x) => x.id === imp.body.castell_id);
  assert.equal(c.nom, '4d6'); assert.equal(c.posicions.find((p) => p.nom === 'Segon 1').member_id, martaId); assert.equal(c.posicions.find((p) => p.nom === 'Baix 2').member_id, pauId);
  // a una prova existent: el que ja està pintat mana
  await call('PUT', `/api/esdeveniments/${ev.body.id}/castells/${c.id}/posicions`, { assignacions: [{ position_id: c.posicions.find((p) => p.nom === 'Segon 1').id, member_id: null }, { position_id: c.posicions.find((p) => p.nom === 'Baix 2').id, member_id: martaId }] });
  const imp2 = await call('POST', `/api/troncs/${t.body.id}/importa`, { event_id: ev.body.id, castell_id: c.id });
  assert.equal(imp2.body.resum.colocats, 0);
  assert.equal(imp2.body.resum.ocupades.length, 1); // en Pau no entra al Baix 2: ja és de la Marta
  assert.equal(imp2.body.resum.forats.length, 1); assert.equal(imp2.body.resum.forats[0].motiu, 'ja_assignat'); // la Marta no es mou
  const c2 = (await call('GET', `/api/esdeveniments/${ev.body.id}/castells`)).body.find((x) => x.id === c.id);
  const s1 = c2.posicions.find((p) => p.nom === 'Segon 1');
  assert.equal(s1.member_id, null); assert.equal(c2.posicions.find((p) => p.nom === 'Baix 2').member_id, martaId);
  assert.equal(c2.avisos.length, 1); assert.equal(c2.avisos[0].position_id, s1.id); assert.ok(c2.desfer);
  // en omplir la casella, l'avís desapareix
  const ple = await call('PUT', `/api/esdeveniments/${ev.body.id}/castells/${c.id}/posicions`, { assignacions: [{ position_id: s1.id, member_id: pauId }] });
  assert.equal(ple.body.avisos.length, 0);
  // importar per parts d'una prova a una altra, simular i desfer
  const adminId = (await call('GET', '/api/auth/me')).body.user.id;
  const c3 = (await call('POST', `/api/esdeveniments/${ev.body.id}/castells`, { nom: '4d6', hora: '21:00' })).body;
  const pinyaPos = c3.posicions.find((p) => p.grup === 'pinya');
  await call('PUT', `/api/esdeveniments/${ev.body.id}/castells/${c.id}/posicions`, { assignacions: [{ position_id: c2.posicions.find((p) => p.nom === pinyaPos.nom).id, member_id: adminId }] });
  const nomesTronc = await call('POST', `/api/esdeveniments/${ev.body.id}/castells/${c3.id}/importa`, { origen: { tipus: 'castell', id: c.id }, parts: ['tronc'], simula: true });
  assert.equal(nomesTronc.status, 200); assert.equal(nomesTronc.body.resum.colocats, 2); assert.ok(nomesTronc.body.simula);
  assert.equal((await call('GET', `/api/esdeveniments/${ev.body.id}/castells`)).body.find((x) => x.id === c3.id).posicions.filter((p) => p.member_id).length, 0, 'la simulació no desa');
  const nomesPinya = await call('POST', `/api/esdeveniments/${ev.body.id}/castells/${c3.id}/importa`, { origen: { tipus: 'castell', id: c.id }, parts: ['pinya'] });
  assert.equal(nomesPinya.body.resum.colocats, 1); assert.equal(nomesPinya.body.castell.posicions.filter((p) => p.member_id).length, 1);
  const des = await call('POST', `/api/esdeveniments/${ev.body.id}/castells/${c3.id}/importa/desfes`);
  assert.equal(des.status, 200); assert.equal(des.body.posicions.filter((p) => p.member_id).length, 0); assert.equal(des.body.desfer, null);
  assert.equal((await call('POST', `/api/esdeveniments/${ev.body.id}/castells/${c3.id}/importa`, { origen: { tipus: 'castell', id: c.id }, parts: [] })).status, 400);
  // ordre i eliminar
  assert.equal((await call('PUT', '/api/troncs/ordre', { ids: [dup.body.id, t.body.id] })).status, 200);
  assert.equal((await call('GET', '/api/troncs')).body[0].id, dup.body.id);
  await call('DELETE', `/api/troncs/${dup.body.id}`);
  assert.ok(!(await call('GET', '/api/troncs')).body.some((x) => x.id === dup.body.id));
  // sense permís de pinyes no s'hi accedeix
  const adminCookie = cookie; cookie = '';
  await call('POST', '/api/auth/login', { email: 'pau@test.cat', password: 'contrasenya1' });
  assert.equal((await call('GET', '/api/troncs')).status, 403);
  cookie = adminCookie;
});

test('permisos: un casteller no veu les mides ni el tronc dels altres; la configuració inicial no es reobre', async () => {
  const adminCookie = cookie;
  cookie = '';
  await call('POST', '/api/auth/login', { email: 'pau@test.cat', password: 'contrasenya1' });
  const llista = await call('GET', '/api/membres');
  const marta = llista.body.find((m) => m.id === martaId);
  assert.equal(marta.alcada_cm, null); assert.deepEqual(marta.posicions_pinya, []);
  cookie = adminCookie;
  const st = await call('GET', '/api/auth/status'); assert.equal(st.body.needsSetup, false);
});

test('enviaments: sense canal configurat consten com a omesos; passar llista exigeix un membre', async () => {
  const r = await call('POST', '/api/notificacions/enviar', { titol: 'Prova', cos: 'Hola', member_ids: [martaId] });
  assert.equal(r.status, 200);
  const log = (await call('GET', '/api/notificacions/registre')).body.filter((x) => x.titol === 'Prova');
  const correus = log.filter((x) => x.canal === 'email');
  assert.ok(correus.length > 0); assert.ok(correus.every((x) => x.estat === 'omès' && x.error === 'canal no configurat'));
  const ev = await call('POST', '/api/esdeveniments', { titol: 'Llista', tipus: 'assaig', data: '2031-05-05' });
  assert.equal((await call('POST', `/api/esdeveniments/${ev.body.id}/passar-llista`, { present: true })).status, 400);
  assert.equal((await call('POST', `/api/esdeveniments/${ev.body.id}/passar-llista`, { member_id: martaId, present: true })).status, 200);
});

test('seguretat: la junta no es pot quedar el compte d\'un administrador', async () => {
  const adminCookie = cookie;
  const adminId = (await call('GET', '/api/auth/me')).body.user.id;
  const j = await call('POST', '/api/membres', { nom: 'Joana', email: 'joana@test.cat', rol: 'junta' });
  await call('POST', `/api/membres/${j.body.id}/set-password`, { password: 'contrasenya-junta' });
  cookie = '';
  await call('POST', '/api/auth/login', { email: 'joana@test.cat', password: 'contrasenya-junta' });
  assert.equal((await call('POST', `/api/membres/${adminId}/invite`)).status, 400); // ja té compte
  assert.equal((await call('POST', `/api/membres/${pauId}/invite`)).status, 400); // en Pau també
  assert.equal((await call('PUT', `/api/membres/${adminId}`, { email: 'dolent@test.cat' })).status, 403);
  assert.equal((await call('PUT', `/api/membres/${adminId}`, { actiu: 0 })).status, 403);
  assert.equal((await call('PUT', `/api/membres/${pauId}`, { email: 'dolent@test.cat' })).status, 403); // compte actiu d'un altre
  const llista = (await call('GET', '/api/membres')).body;
  assert.ok(llista.every((m) => !('cal_token' in m) && !('google_sub' in m) && !('password_hash' in m)));
  cookie = adminCookie;
});

test('seguretat: sessions revocables, límit d\'intents, enllaços i CSRF', async () => {
  const adminCookie = cookie;
  // sessió d'en Pau en un altre dispositiu
  cookie = '';
  await call('POST', '/api/auth/login', { email: 'pau@test.cat', password: 'contrasenya1' });
  const altre = cookie;
  // canvia la contrasenya: l'altra sessió deixa de valer, la d'aquest dispositiu continua
  assert.equal((await call('POST', '/api/auth/change-password', { current: 'contrasenya1', password: 'contrasenya2' })).status, 200);
  assert.equal((await call('GET', '/api/auth/me')).body.user?.email, 'pau@test.cat');
  assert.equal((await call('GET', '/api/auth/me', null, { cookie: altre, keep: false })).body.user, null);
  // tancar-les totes
  await call('POST', '/api/auth/logout-all');
  assert.equal((await call('GET', '/api/auth/me')).body.user, null);
  // contrasenyes febles
  cookie = adminCookie;
  assert.equal((await call('POST', `/api/membres/${pauId}/set-password`, { password: '12345678' })).status, 400);
  // límit d'intents fallits per compte
  cookie = '';
  let darrer;
  for (let i = 0; i < 9; i++) darrer = await call('POST', '/api/auth/login', { email: 'marta@test.cat', password: 'no-es-aquesta' });
  assert.equal(darrer.status, 429);
  cookie = adminCookie;
  // els avisos només poden enllaçar a pàgines de l'app
  assert.equal((await call('POST', '/api/notificacions/enviar', { titol: 'x', cos: 'y', url: 'javascript:alert(1)', member_ids: [pauId] })).status, 400);
  assert.equal((await call('POST', '/api/notificacions/enviar', { titol: 'x', cos: 'y', url: '//dolent.cat', member_ids: [pauId] })).status, 400);
  // ids prohibits al magatzem
  assert.notEqual((await call('PUT', '/api/membres/__proto__', { alcada_cm: 999 })).status, 200);
  assert.equal(({}).alcada_cm, undefined);
  // CSRF: una altra web no pot fer canvis amb la sessió
  const r = await fetch(base + '/api/auth/logout-all', { method: 'POST', headers: { Cookie: cookie, Origin: 'https://dolent.cat' } });
  assert.equal(r.status, 403);
});
