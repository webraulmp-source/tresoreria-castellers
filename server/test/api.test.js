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

test('membres: crear, invitar i editar', async () => {
  const r = await call('POST', '/api/membres', { nom: 'Marta', cognoms: 'Puig', email: 'marta@test.cat', telefon: '600111222', rol: 'tecnica' });
  assert.equal(r.status, 201); assert.equal(r.body.telefon, '+34600111222');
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
  const m = await call('POST', '/api/membres', { nom: 'Pau', email: 'pau@test.cat' });
  await call('POST', `/api/membres/${m.body.id}/set-password`, { password: 'contrasenya1' });
  cookie = '';
  const login = await call('POST', '/api/auth/login', { email: 'pau@test.cat', password: 'contrasenya1' });
  assert.equal(login.status, 200);
  const other = await call('PUT', '/api/membres/1', { nom: 'Hack' }); assert.equal(other.status, 403);
  const self = await call('PUT', `/api/membres/${m.body.id}`, { malnom: 'Pauet', rol: 'admin' });
  assert.equal(self.status, 200); assert.equal(self.body.malnom, 'Pauet'); assert.equal(self.body.rol, 'casteller');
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
  const llista = await call('POST', `/api/esdeveniments/${ev.body.id}/passar-llista`, { llista: [{ member_id: 1, present: true }, { member_id: 2, present: false }] });
  assert.equal(llista.body.assistencia.reals, 1);
  const rec = await call('POST', '/api/esdeveniments/recurrent', { titol: 'Assaig', dies: [2, 5], from: '2030-01-01', to: '2030-01-31', hora_inici: '20:30' });
  assert.equal(rec.body.creats, 9);
  const list = await call('GET', '/api/esdeveniments?from=2030-01-01&to=2030-01-31&tipus=assaig'); assert.equal(list.body.length, 9);
  const inbox = await call('GET', '/api/notificacions'); assert.ok(inbox.body.notificacions.some((n) => n.titol.includes('Nova activitat')));
});

test('castells i pinyes', async () => {
  const ev = await call('POST', '/api/esdeveniments', { titol: 'Actuació', tipus: 'actuacio', data: '2030-06-01' });
  const c = await call('POST', `/api/esdeveniments/${ev.body.id}/castells`, { nom: '3d7' });
  assert.equal(c.status, 201); assert.equal(c.body.posicions.length, 53); assert.equal(c.body.descripcio, '3 de 7');
  const baix = c.body.posicions.find((p) => p.nom === 'Baix 1');
  const asg = await call('PUT', `/api/esdeveniments/${ev.body.id}/castells/${c.body.id}/posicions`, { assignacions: [{ position_id: baix.id, member_id: 2 }], notificar: true });
  assert.equal(asg.body.posicions.find((p) => p.id === baix.id).member_id, 2);
  // el mateix membre a una altra posició allibera l'anterior
  const seg = c.body.posicions.find((p) => p.nom === 'Segon 1');
  const asg2 = await call('PUT', `/api/esdeveniments/${ev.body.id}/castells/${c.body.id}/posicions`, { assignacions: [{ position_id: seg.id, member_id: 2 }] });
  assert.equal(asg2.body.posicions.filter((p) => p.member_id === 2).length, 1);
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
  const r = await call('PUT', '/api/membres/1/notificacions', { canals: { whatsapp: true, invent: true }, tipus: { recordatori: false } });
  assert.equal(r.body.prefs.canals.whatsapp, true); assert.equal(r.body.prefs.canals.invent, undefined); assert.equal(r.body.prefs.tipus.recordatori, false);
  const prova = await call('POST', '/api/notificacions/prova'); assert.equal(prova.body.total, 1);
});
