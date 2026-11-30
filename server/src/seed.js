/**
 * Dades de demostració: `npm run seed`
 * Crea membres d'exemple, el calendari 2026 de la colla i alguns assaigs.
 * No esborra res que ja existeixi (només afegeix si la taula de membres és buida).
 */
import { db, setSetting } from './db.js';
import { hashPassword } from './auth.js';
import { token, addDays } from './util.js';
import { ensureBuiltinTemplates } from './services/pinyaTemplates.js';

ensureBuiltinTemplates();

const n = db.prepare('SELECT COUNT(*) AS n FROM members').get().n;
if (n > 0) {
  console.log(`Ja hi ha ${n} membres; no s'afegeixen dades de demostració.`);
  process.exit(0);
}

const ADMIN_PW = process.env.SEED_ADMIN_PASSWORD || 'capgirats2026';
const insM = db.prepare(`INSERT INTO members(nom, cognoms, malnom, email, telefon, password_hash, rol, posicio_tronc, posicions_pinya, es_canalla, alcada_cm, alcada_espatlla_cm, alcada_mans_cm, cal_token, data_alta)
  VALUES (@nom, @cognoms, @malnom, @email, @telefon, @pw, @rol, @posicio_tronc, @pinya, @canalla, @alcada, @espatlla, @mans, @tok, date('now'))`);

const MEMBRES = [
  { nom: 'Raül', cognoms: 'Montero', malnom: '', email: 'admin@colla.cat', rol: 'admin', posicio_tronc: 'baix', pinya: ['baix'], alcada: 180 },
  { nom: 'Marta', cognoms: 'Puig', malnom: 'Marteta', email: 'marta@exemple.cat', rol: 'tecnica', posicio_tronc: 'segon', pinya: ['crossa'], alcada: 170 },
  { nom: 'Jordi', cognoms: 'Soler', malnom: '', email: 'jordi@exemple.cat', rol: 'junta', posicio_tronc: 'baix', pinya: ['baix', 'contrafort'], alcada: 182 },
  { nom: 'Anna', cognoms: 'Vila', malnom: 'Anneta', email: 'anna@exemple.cat', rol: 'casteller', posicio_tronc: 'terç', pinya: ['mans'], alcada: 165 },
  { nom: 'Pau', cognoms: 'Ferrer', malnom: '', email: 'pau@exemple.cat', rol: 'casteller', posicio_tronc: 'segon', pinya: ['crossa'], alcada: 176 },
  { nom: 'Laia', cognoms: 'Roca', malnom: '', email: 'laia@exemple.cat', rol: 'casteller', posicio_tronc: 'quart', pinya: ['lateral'], alcada: 160 },
  { nom: 'Marc', cognoms: 'Garcia', malnom: 'Marquet', email: 'marc@exemple.cat', rol: 'casteller', posicio_tronc: '', pinya: ['contrafort', 'mans'], alcada: 185 },
  { nom: 'Núria', cognoms: 'Serra', malnom: '', email: 'nuria@exemple.cat', rol: 'casteller', posicio_tronc: 'dosos', pinya: [], alcada: 150, canalla: 1 },
  { nom: 'Ot', cognoms: 'Martí', malnom: '', email: 'ot@exemple.cat', rol: 'casteller', posicio_tronc: 'enxaneta', pinya: [], alcada: 120, canalla: 1 },
  { nom: 'Carla', cognoms: 'Bosch', malnom: '', email: 'carla@exemple.cat', rol: 'casteller', posicio_tronc: 'acotxador', pinya: [], alcada: 128, canalla: 1 },
  { nom: 'Gerard', cognoms: 'Font', malnom: '', email: 'gerard@exemple.cat', rol: 'casteller', posicio_tronc: 'baix', pinya: ['baix'], alcada: 178 },
  { nom: 'Mireia', cognoms: 'Camps', malnom: '', email: 'mireia@exemple.cat', rol: 'casteller', posicio_tronc: 'terç', pinya: ['vent'], alcada: 168 },
];
const ids = [];
const tx = db.transaction(() => {
  for (const m of MEMBRES) {
    // Aproximació: espatlla ≈ 82 % de l'alçada, mans alçades ≈ 125 %
    const id = insM.run({ ...m, telefon: '', pw: hashPassword(ADMIN_PW), pinya: JSON.stringify(m.pinya), canalla: m.canalla || 0, espatlla: Math.round(m.alcada * 0.82), mans: Math.round(m.alcada * 1.25), tok: token() }).lastInsertRowid;
    ids.push(id);
  }
  // Calendari 2026 (del full de tresoreria)
  const CAL = [
    ['2026-01-24', 'Assemblea General Ordinària', "Sala d'Actes del Mirador", 'reunio', '18:00'],
    ['2026-03-07', 'Participació als 100 pilars per al centenari dels Nens del Vendrell', 'Davant monument al 4d8, El Vendrell', 'collaboracio', '17:00'],
    ['2026-03-14', 'Col·laboració Vilabarrakes', 'Espai Tolrà (Castellar del Vallès)', 'collaboracio', '17:15'],
    ['2026-03-15', 'Diada Estrella Damm', 'Barcelona', 'actuacio', '12:00'],
    ['2026-03-21', 'Pilars a les residències', 'Castellar del Vallès', 'actuacio', '10:30'],
    ['2026-03-22', 'Diada aniversari Esperxats', 'Plaça Major (Banyoles)', 'actuacio', '12:00'],
    ['2026-04-11', 'Col·laboració Suma+', 'Castellar del Vallès', 'collaboracio', ''],
    ['2026-04-12', 'Diada Castellers del Foix de Cubelles', 'Cubelles', 'actuacio', '12:00'],
    ['2026-04-26', 'Diada Aniversari Capgirats', "Plaça d'El Mirador (Castellar)", 'diada', '12:00'],
    ['2026-05-17', 'Aplec Castellar Vell', 'Castellar Vell', 'actuacio', '11:00'],
    ['2026-05-24', "Diada Castellers de l'Adroc", 'Sant Andreu de la Barca', 'actuacio', '12:00'],
    ['2026-06-07', 'Diada aniv. Castellers Sta. Coloma', 'Plaça de la Vila (Sta. Coloma de Gramanet)', 'actuacio', '12:00'],
    ['2026-07-04', 'Diada de la Bolera', 'Plaça Moreu (Caldes de Montbui)', 'actuacio', '17:30'],
    ['2026-08-18', 'Festa Major Sant Feliu del Racó', 'Sant Feliu del Racó', 'actuacio', '17:30'],
    ['2026-09-05', 'Festa Major Sant Quirze', 'Sant Quirze del Vallès', 'actuacio', '17:00'],
    ['2026-09-06', 'Col·laboració a Les Arenes', 'Les Arenes', 'collaboracio', '11:00'],
    ['2026-09-11', 'Seguici de Festa Major', 'Castellar del Vallès', 'actuacio', '18:00'],
    ['2026-09-12', 'Festa Major Castellar', "Plaça d'El Mirador (Castellar)", 'diada', '17:30'],
    ['2026-09-27', 'Concurs de Castells (fase)', 'Torredembarra', 'actuacio', ''],
    ['2026-10-04', 'Concurs de Castells', 'Tarragona', 'actuacio', ''],
    ['2026-10-12', 'Fira del Bolet de Llagostera', 'Plaça de Catalunya (Llagostera)', 'actuacio', '12:00'],
    ['2026-10-17', "Diada Xerrics d'Olot", 'Plaça Rector Ferrer (Olot)', 'actuacio', '17:30'],
    ['2026-10-25', 'Diada de la colla', 'Espai Tolrà (Castellar)', 'diada', '12:00'],
    ['2026-11-15', 'Diada Salats de Súria', 'Plaça de la Serradora (Súria)', 'actuacio', '12:00'],
    ['2026-11-21', 'Sopar de Gala', 'Sala Blava (Espai Tolrà)', 'social', '21:00'],
  ];
  const insE = db.prepare(`INSERT INTO events(titol, tipus, data, hora_inici, lloc, temporada, castells_previstos, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
  for (const [data, titol, lloc, tipus, hora] of CAL) insE.run(titol, tipus, data, hora, lloc, data.slice(0, 4), tipus === 'diada' ? '3d7, 4d7, p5' : '', ids[0]);
  // Assaigs dimarts i divendres durant 10 setmanes a partir d'avui
  const insA = db.prepare(`INSERT INTO events(titol, tipus, data, hora_inici, hora_fi, lloc, temporada, serie_id, created_by) VALUES ('Assaig', 'assaig', ?, '20:30', '22:30', 'Local de la colla', ?, 'seed', ?)`);
  const today = new Date().toISOString().slice(0, 10);
  for (let d = today, i = 0; i < 70; d = addDays(d, 1), i++) {
    const dow = new Date(d + 'T12:00:00').getDay();
    if (dow === 2 || dow === 5) insA.run(d, d.slice(0, 4), ids[0]);
  }
  // Algunes respostes d'assistència a la propera activitat
  const next = db.prepare("SELECT id FROM events WHERE data >= date('now') ORDER BY data LIMIT 1").get();
  if (next) {
    const insAtt = db.prepare('INSERT INTO attendance(event_id, member_id, resposta) VALUES (?, ?, ?)');
    ids.forEach((id, i) => insAtt.run(next.id, id, i % 5 === 4 ? 'no' : i % 7 === 6 ? 'potser' : 'si'));
  }
  setSetting('temporada_actual', String(new Date().getFullYear()));
});
tx();
console.log(`Creats ${MEMBRES.length} membres i el calendari de demostració.`);
console.log(`Entra amb admin@colla.cat / ${ADMIN_PW} (tots els membres de prova tenen la mateixa contrasenya).`);
