import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'colla-test-tecnica-'));
process.env.DATA_DIR = tmp;
process.env.JWT_SECRET = 'test';
process.env.APP_URL = 'http://localhost';

const { app } = await import('../src/app.js');
const { todayStr, addDays } = await import('../src/util.js');
let server, base, cookie = '';

const call = async (method, p, body, opts = {}) => {
  const r = await fetch(base + p, { method, headers: { 'Content-Type': 'application/json', Cookie: opts.cookie ?? cookie }, body: body ? JSON.stringify(body) : undefined });
  const sc = r.headers.get('set-cookie'); if (sc && opts.keep !== false) cookie = sc.split(';')[0];
  const text = await r.text();
  return { status: r.status, body: text.startsWith('{') || text.startsWith('[') ? JSON.parse(text) : text };
};
/** Inicia sessió amb un altre membre i en retorna la galeta (sense tocar la de l'administració) */
const login = async (email) => {
  const r = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'contrasenya1' }) });
  assert.equal(r.status, 200);
  return r.headers.get('set-cookie').split(';')[0];
};
const as = (c) => ({ cookie: c, keep: false });

before(async () => { await new Promise((res) => { server = app.listen(0, () => { base = `http://localhost:${server.address().port}`; res(); }); }); });
after(() => { server.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

const ids = {};
let marta, pau, anna;
test('preparació: administració, tècnica i castellers', async () => {
  const r = await call('POST', '/api/auth/setup', { nom: 'Admin', email: 'admin@test.cat', password: 'contrasenya1' });
  assert.equal(r.status, 200);
  const nous = [
    ['marta', { nom: 'Marta', email: 'marta@test.cat', rol: 'tecnica' }],
    ['pau', { nom: 'Pau', email: 'pau@test.cat', posicio_tronc: 'segon', alcada_espatlla_cm: 140 }],
    ['joan', { nom: 'Joan', email: 'joan@test.cat', posicio_tronc: 'segon', alcada_espatlla_cm: 142 }],
    ['quim', { nom: 'Quim', email: 'quim@test.cat', posicio_tronc: 'segon', alcada_espatlla_cm: 160 }],
    ['anna', { nom: 'Anna', email: 'anna@test.cat', posicio_tronc: 'segon', alcada_espatlla_cm: 141 }],
  ];
  for (const [k, b] of nous) {
    const m = await call('POST', '/api/membres', b); assert.equal(m.status, 201); ids[k] = m.body.id;
    await call('POST', `/api/membres/${m.body.id}/set-password`, { password: 'contrasenya1' });
  }
  marta = await login('marta@test.cat'); pau = await login('pau@test.cat'); anna = await login('anna@test.cat');
});

test('lesions: només les veuen la tècnica i el mateix membre, i les caducades no compten', async () => {
  const fins = addDays(todayStr(), 20);
  assert.equal((await call('PUT', `/api/membres/${ids.anna}/lesio`, { fins, motiu: 'Turmell' }, as(pau))).status, 403);
  assert.equal((await call('PUT', `/api/membres/${ids.anna}/lesio`, { fins: '2026-13-45' })).status, 400);
  const r = await call('PUT', `/api/membres/${ids.anna}/lesio`, { fins, motiu: 'Turmell' }, as(marta));
  assert.equal(r.status, 200); assert.equal(r.body.lesio_fins, fins);
  // un casteller no veu la lesió d'un altre (ni a la fitxa ni a la llista)
  const fitxa = await call('GET', `/api/membres/${ids.anna}`, null, as(pau));
  assert.equal(fitxa.status, 200); assert.equal(fitxa.body.lesio_fins, undefined); assert.equal(fitxa.body.lesio_motiu, undefined);
  const llista = await call('GET', '/api/membres', null, as(pau));
  assert.ok(llista.body.every((m) => m.lesio_fins === undefined && m.lesio_motiu === undefined));
  // la tècnica i la mateixa persona, sí
  assert.equal((await call('GET', `/api/membres/${ids.anna}`, null, as(marta))).body.lesio_motiu, 'Turmell');
  assert.equal((await call('GET', '/api/membres', null, as(marta))).body.find((m) => m.id === ids.anna).lesio_fins, fins);
  assert.equal((await call('GET', `/api/membres/${ids.anna}`, null, as(anna))).body.lesio_fins, fins);
  // caducada: ja no surt
  await call('PUT', `/api/membres/${ids.quim}/lesio`, { fins: addDays(todayStr(), -1), motiu: 'Vella' });
  assert.equal((await call('GET', `/api/membres/${ids.quim}`, null, as(marta))).body.lesio_fins, undefined);
});

test('mides: cada canvi d\'alçada queda a l\'historial (una mesura per dia) i només el veu la tècnica', async () => {
  const c = await call('POST', '/api/membres', { nom: 'Ot', es_canalla: 1 }); ids.ot = c.body.id;
  let pend = await call('GET', '/api/membres/canalla/mesures', null, as(marta));
  assert.equal(pend.status, 200); assert.ok(pend.body.pendents.some((x) => x.id === ids.ot && x.darrera === null));
  assert.equal((await call('GET', '/api/membres/canalla/mesures', null, as(pau))).status, 403);
  await call('PUT', `/api/membres/${ids.ot}`, { alcada_cm: '120' }, as(marta));
  let f = await call('GET', `/api/membres/${ids.ot}`, null, as(marta));
  assert.equal(f.body.mesures.length, 1); assert.equal(f.body.mesures[0].alcada_cm, 120); assert.equal(f.body.mesures[0].data, todayStr());
  // sense canvis d'alçada no s'afegeix res; el mateix dia, la mesura es substitueix
  await call('PUT', `/api/membres/${ids.ot}`, { alcada_cm: 120, posicio_tronc: 'enxaneta' }, as(marta));
  await call('PUT', `/api/membres/${ids.ot}`, { alcada_espatlla_cm: 98 }, as(marta));
  f = await call('GET', `/api/membres/${ids.ot}`, null, as(marta));
  assert.equal(f.body.mesures.length, 1); assert.equal(f.body.mesures[0].alcada_espatlla_cm, 98); assert.equal(f.body.mesures[0].alcada_cm, 120);
  pend = await call('GET', '/api/membres/canalla/mesures', null, as(marta));
  assert.ok(!pend.body.pendents.some((x) => x.id === ids.ot));
  // ni els castellers ni la llista de membres porten l'historial
  assert.equal((await call('GET', `/api/membres/${ids.ot}`, null, as(pau))).body.mesures, undefined);
  assert.ok((await call('GET', '/api/membres')).body.every((m) => m.mesures === undefined));
});

let evId, castellId, segonId;
test('avís a la tècnica quan algú col·locat diu que no ve, amb substituts', async () => {
  const data = addDays(todayStr(), 5);
  const ev = await call('POST', '/api/esdeveniments', { titol: 'Assaig de prova', tipus: 'assaig', data, hora_inici: '20:00' }); evId = ev.body.id;
  const c = await call('POST', `/api/esdeveniments/${evId}/castells`, { nom: '3d7', hora: '20:30' }); castellId = c.body.id;
  const seg = c.body.posicions.find((p) => p.grup === 'tronc' && p.nivell === 2); segonId = seg.id;
  assert.equal((await call('PUT', `/api/esdeveniments/${evId}/castells/${castellId}/posicions`, { assignacions: [{ position_id: seg.id, member_id: ids.pau }] })).status, 200);
  // vénen: Joan i Quim (segons) i Anna (segon, però lesionada)
  for (const k of ['joan', 'quim', 'anna', 'pau']) await call('POST', `/api/esdeveniments/${evId}/assistencia`, { member_id: ids[k], resposta: 'si' });
  const r = await call('POST', `/api/esdeveniments/${evId}/assistencia`, { resposta: 'no' }, as(pau));
  assert.equal(r.status, 200);
  const safata = await call('GET', '/api/notificacions', null, as(marta));
  const n = safata.body.notificacions.find((x) => x.tipus === 'baixa_pinya');
  assert.ok(n, 'la tècnica rep l\'avís');
  assert.equal(n.url, `/esdeveniments/${evId}/pinyes/${castellId}`);
  assert.ok(n.cos.includes('Pau') && n.cos.includes(seg.nom));
  // substituts: Joan (alçada més semblant) abans que Quim; Anna no (lesionada)
  assert.ok(n.cos.includes('Joan') && n.cos.indexOf('Joan') < n.cos.indexOf('Quim'));
  assert.ok(!n.cos.includes('Anna'));
  // ni qui ha canviat la resposta ni l'administració (hi ha tècnica) no reben l'avís
  assert.ok(!(await call('GET', '/api/notificacions', null, as(pau))).body.notificacions.some((x) => x.tipus === 'baixa_pinya'));
  assert.ok(!(await call('GET', '/api/notificacions')).body.notificacions.some((x) => x.tipus === 'baixa_pinya'));
  // tornar a dir que no (sense canvis) no torna a avisar
  await call('POST', `/api/esdeveniments/${evId}/assistencia`, { resposta: 'no', comentari: 'malalt' }, as(pau));
  assert.equal((await call('GET', '/api/notificacions', null, as(marta))).body.notificacions.filter((x) => x.tipus === 'baixa_pinya').length, 1);
});

test('la casella d\'una persona lesionada es marca només per a la tècnica', async () => {
  const quarts = (await call('GET', `/api/esdeveniments/${evId}/castells`)).body[0].posicions.find((p) => p.grup === 'tronc' && p.nivell === 3);
  await call('PUT', `/api/esdeveniments/${evId}/castells/${castellId}/posicions`, { assignacions: [{ position_id: quarts.id, member_id: ids.anna }] });
  await call('PUT', `/api/esdeveniments/${evId}/castells/${castellId}`, { publicat: true });
  const tec = (await call('GET', `/api/esdeveniments/${evId}/castells`, null, as(marta))).body[0];
  assert.equal(tec.posicions.find((p) => p.member_id === ids.anna).lesio, true);
  const cas = (await call('GET', `/api/esdeveniments/${evId}/castells`, null, as(anna))).body[0];
  assert.ok(cas.posicions.every((p) => !p.lesio));
});

test('historial de castells: la tècnica veu el de tothom; cadascú només el seu i només les pinyes publicades', async () => {
  const temporada = addDays(todayStr(), 5).slice(0, 4);
  // una segona prova en esborrany amb Pau
  const c2 = await call('POST', `/api/esdeveniments/${evId}/castells`, { nom: 'pd4', hora: '21:00' });
  const baix = c2.body.posicions.find((p) => p.grup === 'baixos' || p.grup === 'tronc');
  await call('PUT', `/api/esdeveniments/${evId}/castells/${c2.body.id}/posicions`, { assignacions: [{ position_id: baix.id, member_id: ids.pau }] });
  const propi = await call('GET', `/api/membres/${ids.pau}/historial?temporada=${temporada}`, null, as(pau));
  assert.equal(propi.status, 200);
  assert.equal(propi.body.items.length, 1); assert.equal(propi.body.items[0].castell_id, castellId); assert.equal(propi.body.items[0].posicio, (await call('GET', `/api/esdeveniments/${evId}/castells`)).body[0].posicions.find((p) => p.id === segonId).nom);
  assert.ok(propi.body.temporades.includes(temporada));
  assert.equal((await call('GET', `/api/membres/${ids.anna}/historial?temporada=${temporada}`, null, as(pau))).status, 403);
  const tec = await call('GET', `/api/membres/${ids.pau}/historial?temporada=${temporada}`, null, as(marta));
  assert.equal(tec.status, 200); assert.equal(tec.body.items.length, 2);
  assert.equal((await call('GET', `/api/membres/${ids.pau}/historial?temporada=<script>`, null, as(marta))).status, 400);
  // les activitats futures surten com a previstes i no compten a les posicions fetes
  assert.equal(tec.body.resum.previstos, 2); assert.equal(tec.body.resum.castells, 0);
});
