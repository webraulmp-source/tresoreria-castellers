/**
 * Dades de demostració: `npm run seed`
 * Crea membres d'exemple, el calendari 2026 de la colla i alguns assaigs.
 * No esborra res que ja existeixi (només afegeix si no hi ha cap membre).
 */
import { store, listMembers, createMember, createEvent, upsertAttendance, setSettings } from './data.js';
import { hashPassword } from './auth.js';
import { token, addDays, todayStr } from './util.js';
import { ensureBuiltinTemplates } from './services/pinyaTemplates.js';

await ensureBuiltinTemplates();

const existing = await listMembers({ inactius: true });
if (existing.length > 0) {
  console.log(`Ja hi ha ${existing.length} membres; no s'afegeixen dades de demostració.`);
  store.flush();
  process.exit(0);
}

const ADMIN_PW = process.env.SEED_ADMIN_PASSWORD || 'capgirats2026';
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
for (const m of MEMBRES) {
  // Aproximació: espatlla ≈ 82 % de l'alçada, mans alçades ≈ 125 %
  const r = await createMember({ nom: m.nom, cognoms: m.cognoms, malnom: m.malnom, email: m.email, telefon: '', password_hash: await hashPassword(ADMIN_PW), rol: m.rol, posicio_tronc: m.posicio_tronc, posicions_pinya: JSON.stringify(m.pinya), es_canalla: m.canalla || 0, alcada_cm: m.alcada, alcada_espatlla_cm: Math.round(m.alcada * 0.82), alcada_mans_cm: Math.round(m.alcada * 1.25), cal_token: token(), data_alta: todayStr() });
  ids.push(r.id);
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
for (const [data, titol, lloc, tipus, hora] of CAL) await createEvent({ titol, tipus, data, hora_inici: hora, lloc, temporada: data.slice(0, 4), castells_previstos: tipus === 'diada' ? '3d7, 4d7, p5' : '', created_by: ids[0] });
// Assaigs dimarts i divendres durant 10 setmanes a partir d'avui
let primer = null;
for (let d = todayStr(), i = 0; i < 70; d = addDays(d, 1), i++) {
  const dow = new Date(d + 'T12:00:00').getDay();
  if (dow === 2 || dow === 5) { const e = await createEvent({ titol: 'Assaig', tipus: 'assaig', data: d, hora_inici: '20:30', hora_fi: '22:30', lloc: 'Local de la colla', temporada: d.slice(0, 4), serie_id: 'seed', created_by: ids[0] }); primer ||= e; }
}
// Algunes respostes d'assistència al primer assaig
if (primer) for (let i = 0; i < ids.length; i++) await upsertAttendance(primer, ids[i], { resposta: i % 5 === 4 ? 'no' : i % 7 === 6 ? 'potser' : 'si' });
await setSettings({ temporada_actual: String(new Date().getFullYear()) });
store.flush();
console.log(`Creats ${MEMBRES.length} membres i el calendari de demostració.`);
console.log(`Entra amb admin@colla.cat / ${ADMIN_PW} (tots els membres de prova tenen la mateixa contrasenya).`);
