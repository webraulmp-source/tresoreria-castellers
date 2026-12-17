import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'colla-junta-'));
process.env.DATA_DIR = tmp;
process.env.JWT_SECRET = 'test';
process.env.APP_URL = 'http://localhost';

const { app } = await import('../src/app.js');
const { store } = await import('../src/data.js');
const { calculaEstoc, resumCamises } = await import('../src/routes/material.js');
const { edat } = await import('../src/routes/llistats.js');
let server, base;

const call = async (method, p, body, cookie = '') => {
  const r = await fetch(base + p, { method, headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: body ? JSON.stringify(body) : undefined });
  const sc = r.headers.get('set-cookie');
  const text = await r.text();
  return { status: r.status, cookie: sc ? sc.split(';')[0] : '', text, body: text.startsWith('{') || text.startsWith('[') ? JSON.parse(text) : text };
};

let admin, pau, tutor, tecnica;
const ids = {};
before(async () => {
  await new Promise((res) => { server = app.listen(0, () => { base = `http://localhost:${server.address().port}`; res(); }); });
  admin = (await call('POST', '/api/auth/setup', { nom: 'Admin', email: 'admin@test.cat', password: 'contrasenya1' })).cookie;
  const nou = async (dades) => {
    const r = await call('POST', '/api/membres', dades, admin); assert.equal(r.status, 201);
    if (dades.email) { await call('POST', `/api/membres/${r.body.id}/set-password`, { password: 'contrasenya1' }, admin); }
    return r.body.id;
  };
  ids.pau = await nou({ nom: 'Pau', cognoms: 'Ferrer', email: 'pau@test.cat', talla_camisa: 'M', dni: '12345678Z', data_naixement: '1990-05-10' });
  ids.tutor = await nou({ nom: 'Rosa', cognoms: 'Mas', email: 'rosa@test.cat', talla_camisa: 'M' });
  ids.tecnica = await nou({ nom: 'Marta', email: 'marta@test.cat', rol: 'tecnica', talla_camisa: 'L' });
  ids.nen = await nou({ nom: 'Nil', cognoms: 'Mas', es_canalla: 1, tutors: [ids.tutor], talla_camisa: 'Infantil 8', data_naixement: '2016-02-01' });
  const login = async (email) => (await call('POST', '/api/auth/login', { email, password: 'contrasenya1' })).cookie;
  pau = await login('pau@test.cat'); tutor = await login('rosa@test.cat'); tecnica = await login('marta@test.cat');
});
after(() => { server.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

test('autoritzacions: el membre i el tutor per la canalla accepten, amb versions', async () => {
  // plantilles d'exemple: es creen inactives
  const pl = await call('POST', '/api/autoritzacions/plantilles', {}, admin); assert.equal(pl.body.creades, 3);
  assert.ok((await call('GET', '/api/autoritzacions', null, admin)).body.every((d) => d.actiu === 0));
  assert.equal((await call('GET', '/api/autoritzacions/meves', null, pau)).body.pendents.length, 0);
  // un casteller no gestiona documents
  assert.equal((await call('GET', '/api/autoritzacions', null, pau)).status, 403);
  assert.equal((await call('POST', '/api/autoritzacions', { titol: 'X', text: 'Y' }, pau)).status, 403);
  const img = await call('POST', '/api/autoritzacions', { titol: 'Drets d\'imatge 2027', text: 'Autoritzo…', ambit: 'tots', actiu: true }, admin);
  assert.equal(img.status, 201); assert.equal(img.body.versio, 1);
  const men = await call('POST', '/api/autoritzacions', { titol: 'Menors', text: 'Com a tutor…', ambit: 'canalla', actiu: 1 }, admin);
  // en Pau només té pendent el de tothom; la Rosa, el seu i els dos del seu fill
  const pp = (await call('GET', '/api/autoritzacions/meves', null, pau)).body.pendents;
  assert.deepEqual(pp.map((p) => p.autoritzacio.titol), ['Drets d\'imatge 2027']);
  const pt = (await call('GET', '/api/autoritzacions/meves', null, tutor)).body.pendents;
  assert.equal(pt.length, 3); assert.equal(pt.filter((p) => p.member.id === ids.nen).length, 2);
  // cal acceptar la versió llegida
  assert.equal((await call('POST', `/api/autoritzacions/${img.body.id}/accepta`, { versio: 7 }, pau)).status, 409);
  const ok = await call('POST', `/api/autoritzacions/${img.body.id}/accepta`, { versio: 1 }, pau); assert.equal(ok.status, 201);
  const dup = await call('POST', `/api/autoritzacions/${img.body.id}/accepta`, { versio: 1 }, pau); assert.equal(dup.status, 200); assert.equal(dup.body.ja_acceptada, true); assert.equal(dup.body.at, ok.body.at);
  // en Pau no pot acceptar per la canalla d'un altre; la canalla l'accepta el tutor
  assert.equal((await call('POST', `/api/autoritzacions/${men.body.id}/accepta`, { versio: 1, member_id: ids.nen }, pau)).status, 403);
  assert.equal((await call('POST', `/api/autoritzacions/${men.body.id}/accepta`, { versio: 1, member_id: ids.pau }, pau)).status, 400); // no s'aplica a adults
  assert.equal((await call('POST', `/api/autoritzacions/${men.body.id}/accepta`, { versio: 1, member_id: ids.nen }, tutor)).status, 201);
  assert.equal((await call('POST', `/api/autoritzacions/${img.body.id}/accepta`, { versio: 1, member_id: ids.nen }, tutor)).status, 201);
  const est = await call('GET', `/api/autoritzacions/${img.body.id}/estat`, null, admin);
  assert.deepEqual(est.body.acceptats.map((a) => a.member_id).sort(), [ids.pau, ids.nen].sort());
  assert.equal(est.body.acceptats.find((a) => a.member_id === ids.nen).acceptat_per_nom, 'Rosa Mas');
  assert.ok(est.body.falten.some((f) => f.member_id === ids.tutor));
  assert.ok(!est.body.falten.some((f) => '_avisar' in f));
  const llista = (await call('GET', '/api/autoritzacions', null, admin)).body.find((d) => d.id === img.body.id);
  assert.equal(llista.n_acceptats, 2); assert.equal(llista.n_total, 5);
  // l'estat d'un membre: ell, el seu tutor i la junta; un altre casteller no
  assert.equal((await call('GET', `/api/autoritzacions/membre/${ids.nen}`, null, tutor)).status, 200);
  assert.equal((await call('GET', `/api/autoritzacions/membre/${ids.nen}`, null, pau)).status, 403);
  // canviar només l'àmbit o activar no canvia la versió; canviar el text sí, i cal tornar-lo a acceptar
  assert.equal((await call('PUT', `/api/autoritzacions/${img.body.id}`, { actiu: 1 }, admin)).body.versio, 1);
  const v2 = await call('PUT', `/api/autoritzacions/${img.body.id}`, { text: 'Autoritzo (text nou)…' }, admin); assert.equal(v2.body.versio, 2);
  const pp2 = (await call('GET', '/api/autoritzacions/meves', null, pau)).body;
  assert.equal(pp2.pendents.length, 1); assert.equal(pp2.pendents[0].autoritzacio.versio, 2);
  const m = (await call('GET', `/api/autoritzacions/membre/${ids.pau}`, null, admin)).body.find((d) => d.id === img.body.id);
  assert.equal(m.acceptada, false); assert.equal(m.versio_anterior, true);
  // el registre de la versió 1 es conserva
  assert.ok(await store.get('acceptacions', `${img.body.id}_${ids.pau}_v1`));
  // recordatori: la Rosa (per ella i pel seu fill) i en Pau; la canalla no rep res directament
  const rec = await call('POST', `/api/autoritzacions/${img.body.id}/recorda`, {}, admin);
  assert.equal(rec.status, 200); assert.equal(rec.body.avisats, 4); // Admin, Pau, Rosa, Marta
  const inbox = (await call('GET', '/api/notificacions', null, tutor)).body.notificacions;
  assert.ok(inbox.some((n) => n.tipus === 'autoritzacio'));
});

test('llistat per a l\'assegurança: permisos, CSV i filtre d\'assistents', async () => {
  assert.equal((await call('GET', '/api/llistats/asseguranca', null, pau)).status, 403);
  assert.equal((await call('GET', '/api/llistats/asseguranca.csv', null, pau)).status, 403);
  // la tècnica veu dades personals però no gestiona membres
  assert.equal((await call('GET', '/api/llistats/asseguranca', null, tecnica)).status, 403);
  const r = await call('GET', '/api/llistats/asseguranca', null, admin);
  assert.equal(r.status, 200);
  const p = r.body.files.find((f) => f.id === ids.pau);
  assert.equal(p.dni, '12345678Z'); assert.equal(p.edat, edat('1990-05-10'));
  assert.equal(r.body.files.find((f) => f.id === ids.nen).tutors, 'Rosa Mas');
  const raw = await fetch(`${base}/api/llistats/asseguranca.csv`, { headers: { Cookie: admin } });
  assert.match(raw.headers.get('content-type'), /text\/csv/);
  const bytes = Buffer.from(await raw.arrayBuffer()); const csv = bytes.toString('utf8');
  assert.deepEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf]); // BOM perquè el full de càlcul llegeixi bé els accents
  assert.ok(csv.slice(1).startsWith('Nom;Cognoms;DNI;Data de naixement;Edat'));
  assert.ok(csv.includes('"Pau";"Ferrer";"12345678Z";"1990-05-10"'));
  // només els que han vingut a alguna activitat de la temporada
  const ev = await call('POST', '/api/esdeveniments', { titol: 'Assaig', tipus: 'assaig', data: '2030-03-01', temporada: '2030' }, admin);
  assert.equal((await call('POST', `/api/esdeveniments/${ev.body.id}/passar-llista`, { llista: [{ member_id: ids.pau, present: 1 }, { member_id: ids.tutor, present: 0 }] }, admin)).status, 200);
  const a = await call('GET', '/api/llistats/asseguranca?assistents=1&temporada=2030', null, admin);
  assert.deepEqual(a.body.files.map((f) => f.id), [ids.pau]);
  assert.equal(edat('2016-02-01', '2026-01-31'), 9); assert.equal(edat('2016-02-01', '2026-02-01'), 10); assert.equal(edat(''), null);
});

test('inventari de material: estoc disponible, préstecs i camises per talla', async () => {
  assert.equal((await call('GET', '/api/material', null, pau)).status, 403);
  const cm = await call('POST', '/api/material', { nom: 'Camisa', tipus: 'camisa', talla: 'M', stock: 3 }, admin); assert.equal(cm.status, 201);
  await call('POST', '/api/material', { nom: 'Faixa', tipus: 'faixa', stock: 10 }, admin);
  assert.equal((await call('POST', '/api/material', { nom: 'X', tipus: 'barret', stock: 1 }, admin)).status, 400);
  assert.equal((await call('POST', '/api/material', { nom: 'X', tipus: 'altres', stock: -1 }, admin)).status, 400);
  const p1 = await call('POST', '/api/material/prestecs', { item_id: cm.body.id, member_id: ids.pau, quantitat: 2 }, admin);
  assert.equal(p1.status, 201); assert.equal(p1.body.member_nom, 'Pau Ferrer');
  assert.equal((await call('POST', '/api/material/prestecs', { item_id: cm.body.id, member_id: ids.tutor, quantitat: 2 }, admin)).status, 400);
  assert.equal((await call('PUT', `/api/material/${cm.body.id}`, { stock: 1 }, admin)).status, 400);
  await call('POST', '/api/material/prestecs', { item_id: cm.body.id, member_id: ids.tutor }, admin);
  let inv = (await call('GET', '/api/material', null, admin)).body;
  const art = inv.articles.find((a) => a.id === cm.body.id);
  assert.equal(art.assignat, 3); assert.equal(art.disponible, 0);
  // talla M: 2 membres i tots dos en tenen; L: la Marta sense camisa i sense estoc → en falta 1
  assert.deepEqual(inv.camises.find((c) => c.talla === 'M'), { talla: 'M', membres: 2, amb_camisa: 2, sense_camisa: 0, stock: 3, disponible: 0, falten: 0 });
  assert.equal(inv.camises.find((c) => c.talla === 'L').falten, 1);
  // retornar allibera l'estoc
  const ret = await call('POST', `/api/material/prestecs/${p1.body.id}/retorna`, {}, admin); assert.ok(ret.body.data_retorn);
  assert.equal((await call('POST', `/api/material/prestecs/${p1.body.id}/retorna`, {}, admin)).status, 400);
  inv = (await call('GET', '/api/material', null, admin)).body;
  assert.equal(inv.articles.find((a) => a.id === cm.body.id).disponible, 2);
  assert.equal((await call('GET', `/api/material/prestecs?member_id=${ids.pau}`, null, admin)).body.length, 1);
  // el meu material: només el que tinc ara
  assert.equal((await call('GET', '/api/material/meu', null, pau)).body.length, 0);
  assert.equal((await call('GET', '/api/material/meu', null, tutor)).body[0].article.talla, 'M');
  assert.equal((await call('DELETE', `/api/material/${cm.body.id}`, null, admin)).status, 400);
  // càlcul pur
  const e = calculaEstoc([{ id: 'a', stock: 5 }], [{ item_id: 'a', quantitat: 2 }, { item_id: 'a', quantitat: 1, data_retorn: '2026-01-01' }, { item_id: 'a' }]);
  assert.equal(e[0].disponible, 2);
  const r = resumCamises([{ id: 'c', tipus: 'camisa', talla: 'S', stock: 1 }], [], [{ id: 'x', talla_camisa: 'S' }, { id: 'y', talla_camisa: 'S' }, { id: 'z', talla_camisa: '' }]);
  assert.deepEqual(r, [{ talla: 'S', membres: 2, amb_camisa: 0, sense_camisa: 2, stock: 1, disponible: 1, falten: 1 }]);
});

test('formulari d\'inscripció públic: parany, validació, límit i aprovació', async () => {
  const form = { nom: 'Joan', cognoms: 'Riera', email: 'joan@test.cat', telefon: '600 111 222', data_naixement: '2000-01-01', com_ens_has_conegut: 'Actuació', comentari: 'Hola!', privacitat: true };
  assert.equal((await call('GET', '/api/sollicituds/formulari')).body.oberta, true);
  assert.equal((await call('POST', '/api/sollicituds/formulari', form)).status, 201); // 1
  // un robot que omple el camp parany: es respon igual però no es desa
  assert.equal((await call('POST', '/api/sollicituds/formulari', { ...form, nom: 'Robot', web: 'http://spam' })).status, 201); // 2
  assert.equal((await call('POST', '/api/sollicituds/formulari', { ...form, privacitat: false })).status, 400); // 3
  assert.equal((await call('POST', '/api/sollicituds/formulari', { nom: 'Mia', menor: true, email: 'mia@test.cat', privacitat: true })).status, 400); // 4: menor sense tutor
  assert.equal((await call('POST', '/api/sollicituds/formulari', { nom: 'Mia', menor: true, email: 'mia@test.cat', tutor_nom: 'Pare de la Mia', tutor_telefon: '611222333', privacitat: true })).status, 201); // 5
  // límit per adreça: el sisè en una hora es rebutja
  assert.equal((await call('POST', '/api/sollicituds/formulari', { ...form, email: 'altre@test.cat' })).status, 429);
  assert.equal((await call('GET', '/api/sollicituds', null, pau)).status, 403);
  const list = await call('GET', '/api/sollicituds', null, admin);
  assert.deepEqual(list.body.sollicituds.map((s) => s.nom).sort(), ['Joan', 'Mia']);
  // la junta en rep un avís
  assert.ok((await call('GET', '/api/notificacions', null, admin)).body.notificacions.some((n) => n.tipus === 'inscripcio'));
  // aprovar crea el membre i envia la invitació
  const joan = list.body.sollicituds.find((s) => s.nom === 'Joan');
  const ap = await call('POST', `/api/sollicituds/${joan.id}/aprova`, { convida: true }, admin);
  assert.equal(ap.status, 200); assert.ok(ap.body.invitacio.url.includes('/invitacio/'));
  const m = (await call('GET', `/api/membres/${ap.body.member_id}`, null, admin)).body;
  assert.equal(m.email, 'joan@test.cat'); assert.equal(m.telefon, '+34600111222'); assert.equal(m.data_naixement, '2000-01-01'); assert.equal(m.rol, 'casteller');
  assert.equal((await call('POST', `/api/sollicituds/${joan.id}/aprova`, {}, admin)).status, 400);
  const mia = list.body.sollicituds.find((s) => s.nom === 'Mia');
  const ap2 = await call('POST', `/api/sollicituds/${mia.id}/aprova`, {}, admin);
  const m2 = (await call('GET', `/api/membres/${ap2.body.member_id}`, null, admin)).body;
  assert.equal(m2.es_canalla, 1); assert.equal(m2.contacte_emergencia_nom, 'Pare de la Mia');
  // amb el formulari tancat no s'accepta res
  await call('PUT', '/api/sollicituds/config', { oberta: false }, admin);
  assert.equal((await call('POST', '/api/sollicituds/formulari', form)).status, 403);
  await call('PUT', '/api/sollicituds/config', { oberta: true }, admin);
});

test('enquestes: un vot per membre, anònimes sense identificadors, tancament i audiència', async () => {
  assert.equal((await call('POST', '/api/enquestes', { pregunta: 'X?', opcions: ['a', 'b'] }, pau)).status, 403);
  assert.equal((await call('POST', '/api/enquestes', { pregunta: 'X?', opcions: ['a'] }, admin)).status, 400);
  const an = await call('POST', '/api/enquestes', { pregunta: 'Sopar de gala: on el fem?', opcions: ['Local', 'Restaurant'], anonima: true }, admin);
  assert.equal(an.status, 201);
  const o = an.body.opcions;
  // cada membre de l'audiència en rep un avís
  assert.ok((await call('GET', '/api/notificacions', null, pau)).body.notificacions.some((n) => n.tipus === 'enquesta'));
  assert.equal((await call('GET', '/api/enquestes/pendents', null, pau)).body.length, 1);
  assert.equal((await call('POST', `/api/enquestes/${an.body.id}/vota`, { opcions: [o[0].id, o[1].id] }, pau)).status, 400); // només una
  assert.equal((await call('POST', `/api/enquestes/${an.body.id}/vota`, { opcions: ['zz'] }, pau)).status, 400);
  const v1 = await call('POST', `/api/enquestes/${an.body.id}/vota`, { opcions: [o[0].id] }, pau);
  assert.equal(v1.status, 200); assert.equal(v1.body.resultats.vots, 1);
  // pot canviar el vot: continua sent un sol vot
  const v2 = await call('POST', `/api/enquestes/${an.body.id}/vota`, { opcions: [o[1].id] }, pau);
  assert.equal(v2.body.resultats.vots, 1); assert.deepEqual(v2.body.el_meu_vot, [o[1].id]);
  await call('POST', `/api/enquestes/${an.body.id}/vota`, { opcions: [o[1].id] }, tutor);
  const det = await call('GET', `/api/enquestes/${an.body.id}`, null, admin);
  assert.deepEqual(det.body.resultats.per_opcio.map((x) => x.n), [0, 2]);
  assert.equal(det.body.resultats.votants, undefined);
  // l'API no torna mai identificadors de qui ha votat (ni el magatzem els desa)
  for (const r of [det, v2, await call('GET', '/api/enquestes', null, admin)]) { assert.ok(!r.text.includes(ids.pau)); assert.ok(!r.text.includes(ids.tutor)); }
  const vots = await store.query('enquestes_vots', { where: [['enquesta_id', '==', an.body.id]] });
  assert.equal(vots.length, 2); assert.ok(vots.every((v) => !('member_id' in v) && !('updated_at' in v) && !v.id.includes(ids.pau)));
  assert.equal((await call('GET', '/api/enquestes/pendents', null, pau)).body.length, 0);
  // no anònima amb resultats en tancar: qui gestiona veu els noms; en Pau no veu res fins que tanca
  const no = await call('POST', '/api/enquestes', { pregunta: 'Quins dies us va bé?', opcions: ['Dimarts', 'Dijous', 'Divendres'], multiple: true, resultats: 'tancada', tanca_at: '2099-01-01T20:00:00.000Z' }, admin);
  const vp = await call('POST', `/api/enquestes/${no.body.id}/vota`, { opcions: [no.body.opcions[0].id, no.body.opcions[2].id] }, pau);
  assert.equal(vp.body.veu_resultats, false); assert.equal(vp.body.resultats, undefined);
  const dn = await call('GET', `/api/enquestes/${no.body.id}`, null, admin);
  assert.deepEqual(dn.body.resultats.votants[0].noms, ['Pau Ferrer']);
  assert.equal((await call('POST', `/api/enquestes/${no.body.id}/tanca`, {}, pau)).status, 403);
  const rec = await call('POST', `/api/enquestes/${no.body.id}/recorda`, {}, admin); assert.equal(rec.body.avisats, 6); // tots els actius menys en Pau
  await call('POST', `/api/enquestes/${no.body.id}/tanca`, {}, admin);
  assert.equal((await call('POST', `/api/enquestes/${no.body.id}/vota`, { opcions: [no.body.opcions[1].id] }, pau)).status, 400);
  const tancada = await call('GET', `/api/enquestes/${no.body.id}`, null, pau);
  assert.equal(tancada.body.veu_resultats, true); assert.equal(tancada.body.resultats.vots, 1); assert.equal(tancada.body.resultats.votants, undefined);
  // passada la data de tancament també es rebutja
  const cad = await call('POST', '/api/enquestes', { pregunta: 'Caducada?', opcions: ['Sí', 'No'], tanca_at: '2020-01-01T00:00:00Z', notificar: false }, admin);
  assert.equal((await call('POST', `/api/enquestes/${cad.body.id}/vota`, { opcions: ['o1'] }, pau)).status, 400);
  // audiència d'un grup: qui no n'és no la veu ni hi pot votar
  const g = await call('POST', '/api/grups', { nom: 'Famílies', member_ids: [ids.tutor] }, admin);
  const eg = await call('POST', '/api/enquestes', { pregunta: 'Colònies?', opcions: ['Sí', 'No'], audiencia: 'grup', grup_id: g.body.id }, admin);
  assert.equal((await call('POST', `/api/enquestes/${eg.body.id}/vota`, { opcions: ['o1'] }, pau)).status, 403);
  assert.equal((await call('GET', `/api/enquestes/${eg.body.id}`, null, pau)).status, 403);
  assert.ok(!(await call('GET', '/api/enquestes', null, pau)).body.some((e) => e.id === eg.body.id));
  assert.equal((await call('POST', `/api/enquestes/${eg.body.id}/vota`, { opcions: ['o1'] }, tutor)).status, 200);
  // les opcions no es poden canviar un cop hi ha vots
  assert.equal((await call('PUT', `/api/enquestes/${eg.body.id}`, { opcions: ['A', 'B'] }, admin)).status, 400);
  assert.equal((await call('DELETE', `/api/enquestes/${eg.body.id}`, null, admin)).status, 200);
  assert.equal((await store.query('enquestes_vots', { where: [['enquesta_id', '==', eg.body.id]] })).length, 0);
});
