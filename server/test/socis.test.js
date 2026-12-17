import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Proves de les funcions per als socis: compartir cotxe, aniversaris i tauler d'anuncis
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'colla-socis-'));
process.env.DATA_DIR = tmp;
process.env.JWT_SECRET = 'test';
process.env.APP_URL = 'http://localhost';

const { app } = await import('../src/app.js');
const { localDate } = await import('../src/util.js');
let server, base;

/** Petició amb la galeta de qui la fa ({ c: '' } es va actualitzant amb la sessió) */
const call = async (who, method, p, body) => {
  const r = await fetch(base + p, { method, headers: { 'Content-Type': 'application/json', Cookie: who.c || '' }, body: body ? JSON.stringify(body) : undefined });
  const sc = r.headers.get('set-cookie'); if (sc) who.c = sc.split(';')[0];
  const text = await r.text();
  return { status: r.status, body: text.startsWith('{') || text.startsWith('[') ? JSON.parse(text) : text };
};
const admin = { c: '' };
const U = {}; // usuaris: { c, id }
/** Crea un membre amb compte i hi entra */
async function membre(nom, dades = {}) {
  const email = `${nom.toLowerCase()}@test.cat`;
  const r = await call(admin, 'POST', '/api/membres', { nom, cognoms: 'Prova', email, ...dades });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  await call(admin, 'POST', `/api/membres/${r.body.id}/set-password`, { password: 'contrasenya1' });
  const u = { c: '', id: r.body.id };
  assert.equal((await call(u, 'POST', '/api/auth/login', { email, password: 'contrasenya1' })).status, 200);
  return u;
}
const dataEnDies = (n, any) => { const d = new Date(); d.setDate(d.getDate() + n); return `${any}${localDate(d).slice(4)}`; };
const safata = async (u) => (await call(u, 'GET', '/api/notificacions')).body.notificacions;

before(async () => {
  await new Promise((res) => { server = app.listen(0, () => { base = `http://localhost:${server.address().port}`; res(); }); });
  await call(admin, 'POST', '/api/auth/setup', { nom: 'Admin', email: 'admin@test.cat', password: 'contrasenya1' });
  U.marta = await membre('Marta', { rol: 'tecnica', telefon: '600000001' });
  U.pau = await membre('Pau', { telefon: '600000002', data_naixement: dataEnDies(2, '1990') });
  U.laia = await membre('Laia', { telefon: '600000003', data_naixement: dataEnDies(20, '1985') });
  U.joan = await membre('Joan', { telefon: '600000004' });
  // canalla sense compte, amb en Pau de tutor
  const nen = await call(admin, 'POST', '/api/membres', { nom: 'Nen', cognoms: 'Prova', es_canalla: 1, tutors: [U.pau.id], telefon: '600000099', data_naixement: dataEnDies(0, '2016') });
  U.nen = { id: nen.body.id };
});
after(() => { server.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

// ── Compartir cotxe ───────────────────────────────────────
test('cotxes: activat per defecte a les diades, no als assaigs, i desactivable', async () => {
  const diada = await call(admin, 'POST', '/api/esdeveniments', { titol: 'Diada', tipus: 'diada', data: '2030-06-01' });
  U.ev = diada.body.id;
  assert.equal((await call(U.pau, 'GET', `/api/esdeveniments/${U.ev}/cotxes`)).status, 200);
  const assaig = await call(admin, 'POST', '/api/esdeveniments', { titol: 'Assaig', tipus: 'assaig', data: '2030-06-02' });
  assert.equal((await call(U.pau, 'GET', `/api/esdeveniments/${assaig.body.id}/cotxes`)).status, 400);
  const sense = await call(admin, 'POST', '/api/esdeveniments', { titol: 'Actuació', tipus: 'actuacio', data: '2030-06-03', compartir_cotxe: 0 });
  assert.equal(sense.body.compartir_cotxe, 0);
  assert.equal((await call(U.pau, 'POST', `/api/esdeveniments/${sense.body.id}/cotxes`, { tipus: 'oferta', places: 2 })).status, 400);
  const activat = await call(admin, 'PUT', `/api/esdeveniments/${assaig.body.id}`, { compartir_cotxe: true });
  assert.equal(activat.body.compartir_cotxe, 1);
});

test('cotxes: places, tutor que apunta la canalla i avís al conductor', async () => {
  const url = `/api/esdeveniments/${U.ev}/cotxes`;
  assert.equal((await call(U.pau, 'POST', url, { tipus: 'oferta', places: 9 })).status, 400);
  const of = await call(U.pau, 'POST', url, { tipus: 'oferta', places: 2, sortida_lloc: 'Local', sortida_hora: '09:30', comentari: 'Tornem a dinar' });
  assert.equal(of.status, 201); U.cotxe = of.body.id;
  assert.equal((await call(U.pau, 'POST', url, { tipus: 'oferta', places: 3 })).status, 400); // només un cotxe per persona
  // la canalla no pot oferir cotxe, ni que ho faci el tutor
  assert.equal((await call(U.pau, 'POST', url, { tipus: 'oferta', places: 2, member_id: U.nen.id })).status, 400);
  // la Laia s'hi apunta i en Pau en rep l'avís
  const j = await call(U.laia, 'POST', `${url}/${U.cotxe}/passatgers`, {});
  assert.equal(j.status, 200); assert.equal(j.body.ofertes[0].lliures, 1);
  assert.ok((await safata(U.pau)).some((n) => n.tipus === 'cotxe' && /Laia/.test(n.cos)));
  assert.equal((await call(U.laia, 'POST', `${url}/${U.cotxe}/passatgers`, {})).status, 400); // ja hi és
  // la Laia no pot apuntar la canalla d'un altre; en Pau (tutor) sí
  assert.equal((await call(U.laia, 'POST', `${url}/${U.cotxe}/passatgers`, { member_id: U.nen.id })).status, 403);
  const nen = await call(U.pau, 'POST', `${url}/${U.cotxe}/passatgers`, { member_id: U.nen.id });
  assert.equal(nen.status, 200); assert.equal(nen.body.ofertes[0].lliures, 0);
  // ple: en Joan ja no hi cap
  const ple = await call(U.joan, 'POST', `${url}/${U.cotxe}/passatgers`, {});
  assert.equal(ple.status, 400); assert.match(ple.body.error, /ple/);
  // no es poden reduir les places per sota dels passatgers
  assert.equal((await call(U.pau, 'PUT', `${url}/${U.cotxe}`, { places: 1 })).status, 400);
});

test('cotxes: el telèfon només el veu la gent del mateix cotxe i la tècnica', async () => {
  const url = `/api/esdeveniments/${U.ev}/cotxes`;
  const laia = (await call(U.laia, 'GET', url)).body.ofertes[0];
  assert.equal(laia.conductor.telefon, '+34600000002'); assert.equal(laia.hi_soc, true);
  const nen = laia.passatgers.find((p) => p.id === U.nen.id);
  assert.equal(nen.telefon, ''); // el de la canalla, mai
  assert.equal(nen.contacte.telefon, '+34600000002'); // el de qui l'ha apuntat, sí
  const joan = (await call(U.joan, 'GET', url)).body;
  const cJoan = joan.ofertes[0];
  assert.equal(cJoan.conductor.telefon, ''); assert.equal(cJoan.hi_soc, false);
  assert.ok(cJoan.passatgers.every((p) => !p.telefon && !p.contacte?.telefon));
  assert.ok(!JSON.stringify(joan).includes('60000000'));
  const marta = (await call(U.marta, 'GET', url)).body.ofertes[0];
  assert.equal(marta.conductor.telefon, '+34600000002'); assert.ok(marta.passatgers.some((p) => p.telefon === '+34600000003'));
  // en Joan demana lloc: el seu telèfon no el veu la resta, la tècnica sí
  assert.equal((await call(U.joan, 'POST', url, { tipus: 'peticio', des_de: 'Sabadell' })).status, 201);
  assert.equal((await call(U.joan, 'POST', url, { tipus: 'peticio' })).status, 400);
  assert.equal((await call(U.laia, 'GET', url)).body.peticions[0].member.telefon, '');
  assert.equal((await call(U.marta, 'GET', url)).body.peticions[0].member.telefon, '+34600000004');
});

test('cotxes: el conductor treu i afegeix passatgers; en anul·lar-lo, s\'avisa', async () => {
  const url = `/api/esdeveniments/${U.ev}/cotxes`;
  // en Joan no pot treure ningú; en Pau (conductor) sí, i la Laia en rep l'avís
  assert.equal((await call(U.joan, 'DELETE', `${url}/${U.cotxe}/passatgers/${U.laia.id}`)).status, 403);
  assert.equal((await call(U.pau, 'DELETE', `${url}/${U.cotxe}/passatgers/${U.laia.id}`)).status, 200);
  assert.ok((await safata(U.laia)).some((n) => n.tipus === 'cotxe' && /ha tret/.test(n.cos)));
  // el conductor porta qui ha demanat lloc; la petició desapareix
  const porta = await call(U.pau, 'POST', `${url}/${U.cotxe}/passatgers`, { member_id: U.joan.id });
  assert.equal(porta.status, 200); assert.equal(porta.body.peticions.length, 0);
  assert.equal(porta.body.ofertes[0].passatgers.length, 2);
  // però no pot afegir algú que no ha demanat lloc
  assert.equal((await call(U.pau, 'POST', `${url}/${U.cotxe}/passatgers`, { member_id: U.laia.id })).status, 403);
  // en Joan, ara al cotxe, veu el telèfon del conductor
  assert.equal((await call(U.joan, 'GET', url)).body.ofertes[0].conductor.telefon, '+34600000002');
  // ningú més que el conductor (o la tècnica) pot anul·lar el cotxe
  assert.equal((await call(U.laia, 'DELETE', `${url}/${U.cotxe}`)).status, 403);
  assert.equal((await call(U.pau, 'DELETE', `${url}/${U.cotxe}`)).status, 200);
  assert.ok((await safata(U.joan)).some((n) => n.tipus === 'cotxe' && /anul·lat/.test(n.titol)));
  assert.equal((await call(U.joan, 'GET', url)).body.ofertes.length, 0);
});

// ── Aniversaris ───────────────────────────────────────────
test('aniversaris: només nom i dia, sense l\'any, i respecta qui l\'amaga', async () => {
  const r = await call(U.joan, 'GET', '/api/membres/aniversaris');
  assert.equal(r.status, 200);
  const noms = r.body.map((a) => a.nom_mostrar);
  assert.ok(noms.includes('Pau Prova') && noms.includes('Nen Prova')); assert.ok(!noms.includes('Laia Prova')); // la Laia en fa d'aquí 20 dies
  for (const a of r.body) assert.deepEqual(Object.keys(a).sort(), ['avui', 'dia', 'falten', 'id', 'mes', 'nom_mostrar']);
  const txt = JSON.stringify(r.body);
  assert.ok(!/1990|2016|naixement|edat/.test(txt));
  assert.equal(r.body.find((a) => a.nom_mostrar === 'Nen Prova').avui, true);
  // la ruta no s'ha confós amb la fitxa d'un membre
  assert.ok(Array.isArray(r.body));
  // qui l'amaga (ell mateix, o el tutor per la canalla) ja no hi surt; un altre no ho pot canviar
  assert.equal((await call(U.laia, 'PUT', `/api/membres/${U.nen.id}/aniversari`, { amaga: true })).status, 403);
  assert.equal((await call(U.pau, 'PUT', `/api/membres/${U.nen.id}/aniversari`, { amaga: true })).status, 200);
  assert.equal((await call(U.pau, 'PUT', `/api/membres/${U.pau.id}`, { amaga_aniversari: true })).body.amaga_aniversari, 1);
  const r2 = await call(U.joan, 'GET', '/api/membres/aniversaris');
  assert.equal(r2.body.length, 0);
  await call(U.pau, 'PUT', `/api/membres/${U.pau.id}/aniversari`, { amaga: false });
  assert.equal((await call(U.joan, 'GET', '/api/membres/aniversaris')).body.length, 1);
});

test('aniversaris: sense permís per veure els membres, res', async () => {
  const cat = await call(admin, 'GET', '/api/admin/rols');
  await call(admin, 'PUT', '/api/admin/rols', { rols: [...cat.body.rols, { id: 'amic', nom: 'Amic' }], permisos: { ...cat.body.permisos, amic: [] } });
  const amic = await membre('Amic', { rol: 'amic' });
  assert.equal((await call(amic, 'GET', '/api/membres/aniversaris')).status, 403);
  // i la fitxa pròpia no ensenya la data de naixement dels altres
  assert.equal((await call(amic, 'GET', `/api/membres/${U.pau.id}`)).status, 403);
});

// ── Tauler d'anuncis ──────────────────────────────────────
test('anuncis: un casteller no pot publicar; imatge i enllaç només https', async () => {
  assert.equal((await call(U.pau, 'POST', '/api/anuncis', { titol: 'Hola' })).status, 403);
  for (const [k, v] of [['imatge_url', 'http://web.cat/foto.jpg'], ['imatge_url', 'javascript:alert(1)'], ['enllac_url', 'data:text/html,hola'], ['enllac_url', 'https://web .cat'], ['enllac_url', 'ftp://web.cat']]) {
    const r = await call(U.marta, 'POST', '/api/anuncis', { titol: 'X', [k]: v });
    assert.equal(r.status, 400, `${k}=${v}`);
  }
  assert.equal((await call(U.marta, 'POST', '/api/anuncis', { titol: '' })).status, 400);
  const ok = await call(U.marta, 'POST', '/api/anuncis', { titol: 'Samarretes noves', text: 'Ja han arribat!\nMireu https://capgirats.cat', imatge_url: 'https://capgirats.cat/foto.jpg', enllac_url: 'https://capgirats.cat/botiga', enllac_text: 'Botiga' });
  assert.equal(ok.status, 201); assert.equal(ok.body.imatge_url, 'https://capgirats.cat/foto.jpg'); assert.equal(ok.body.avisats, 0);
  U.anunci = ok.body.id;
  // sense «avisar» no s'envia cap notificació
  assert.ok(!(await safata(U.pau)).some((n) => n.tipus === 'anunci'));
});

test('anuncis: no llegits, fixats a dalt, caducats i avís opcional', async () => {
  let n = await call(U.pau, 'GET', '/api/anuncis/no-llegits'); assert.equal(n.body.n, 1);
  assert.equal((await call(U.marta, 'GET', '/api/anuncis/no-llegits')).body.n, 0); // els propis no compten
  const l = await call(U.pau, 'GET', '/api/anuncis'); assert.equal(l.body.anuncis[0].nou, true); assert.equal(l.body.pot_publicar, false);
  assert.equal((await call(U.pau, 'POST', '/api/anuncis/llegits')).status, 200);
  n = await call(U.pau, 'GET', '/api/anuncis/no-llegits'); assert.equal(n.body.n, 0);
  assert.equal((await call(U.pau, 'GET', '/api/anuncis')).body.anuncis[0].nou, false);
  // un de fixat (i amb avís) surt primer i torna a comptar com a nou
  await new Promise((r) => setTimeout(r, 5));
  const fix = await call(U.marta, 'POST', '/api/anuncis', { titol: 'Assemblea', fixat: true, avisar: true });
  assert.ok(fix.body.avisats >= 3);
  assert.ok((await safata(U.pau)).some((x) => x.tipus === 'anunci' && /Assemblea/.test(x.titol) && x.url === '/anuncis'));
  await new Promise((r) => setTimeout(r, 5));
  await call(U.marta, 'POST', '/api/anuncis', { titol: 'Més nou però no fixat' });
  const llista = (await call(U.pau, 'GET', '/api/anuncis')).body;
  assert.equal(llista.anuncis[0].titol, 'Assemblea'); assert.equal(llista.anuncis[1].titol, 'Més nou però no fixat');
  assert.equal(llista.no_llegits, 2);
  assert.equal((await call(U.pau, 'GET', '/api/anuncis?limit=2')).body.anuncis.length, 2);
  // caducat: no surt a la llista (només a qui publica, si ho demana) ni compta
  const d = new Date(); d.setDate(d.getDate() - 1); const ahir = localDate(d);
  const vell = await call(U.marta, 'POST', '/api/anuncis', { titol: 'Caducat', caduca: ahir });
  assert.equal(vell.status, 201);
  assert.ok(!(await call(U.pau, 'GET', '/api/anuncis?caducats=1')).body.anuncis.some((a) => a.titol === 'Caducat'));
  assert.ok((await call(U.marta, 'GET', '/api/anuncis?caducats=1')).body.anuncis.some((a) => a.titol === 'Caducat' && a.caducat));
  assert.equal((await call(U.pau, 'GET', '/api/anuncis/no-llegits')).body.n, 2);
  assert.equal((await call(U.marta, 'PUT', `/api/anuncis/${U.anunci}`, { caduca: '31-12-2030' })).status, 400);
});

test('anuncis: només l\'autor o l\'administració l\'editen o l\'eliminen', async () => {
  assert.equal((await call(U.pau, 'PUT', `/api/anuncis/${U.anunci}`, { titol: 'Hack' })).status, 403);
  assert.equal((await call(U.pau, 'DELETE', `/api/anuncis/${U.anunci}`)).status, 403);
  const ed = await call(U.marta, 'PUT', `/api/anuncis/${U.anunci}`, { titol: 'Samarretes (editat)', enllac_url: '' });
  assert.equal(ed.status, 200); assert.equal(ed.body.titol, 'Samarretes (editat)'); assert.equal(ed.body.enllac_url, ''); assert.equal(ed.body.imatge_url, 'https://capgirats.cat/foto.jpg');
  assert.equal((await call(U.marta, 'PUT', `/api/anuncis/${U.anunci}`, { imatge_url: 'http://x.cat/a.png' })).status, 400);
  assert.equal((await call(admin, 'DELETE', `/api/anuncis/${U.anunci}`)).status, 200);
  assert.equal((await call(U.marta, 'DELETE', `/api/anuncis/${U.anunci}`)).status, 404);
  assert.equal((await call(U.marta, 'PUT', '/api/anuncis/__proto__', { titol: 'x' })).status, 404);
});
