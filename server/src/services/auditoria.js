/**
 * Registre de canvis: qui ha fet què i quan (confirmacions d'assistència, pinyes, activitats, membres…).
 * S'anota cada petició que modifica dades i que surt bé, només si el rol de qui la fa és dels que
 * l'administració ha triat (ajust `auditoria_rols`; buit = tots els rols).
 * Les rutes poden descriure el canvi amb `res.locals.audit = { accio, detall, event, target_id, target_nom }`;
 * si no ho fan, es descriu a partir de la ruta.
 */
import { store } from '../store/index.js';
import { getSetting, eventById, memberById } from '../data.js';
import { nowIso, nomMostrar } from '../util.js';

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
/** Rutes que no cal registrar (sessió, lectures marcades, subscripcions push, previsualitzacions) */
const IGNORA = [/^\/auth\/(login|logout|setup|google|forgot|reset|invite|suplanta\/fi)/, /^\/notificacions\/(llegides|push|prova)/, /^\/anuncis\/llegits$/, /^\/admin\/plantilles\/preview$/, /^\/cal\//];

/** Descripció genèrica d'una ruta quan la pròpia ruta no n'ha donat cap */
const GENERIQUES = [
  ['POST', /^\/esdeveniments\/recurrent$/, 'Ha creat els assajos de la temporada'],
  ['POST', /^\/esdeveniments$/, 'Ha creat una activitat'],
  ['PUT', /^\/esdeveniments\/[^/]+$/, 'Ha editat l\'activitat'],
  ['DELETE', /^\/esdeveniments\/[^/]+$/, 'Ha eliminat l\'activitat'],
  ['POST', /^\/esdeveniments\/[^/]+\/missatge$/, 'Ha enviat un missatge sobre l\'activitat'],
  ['PUT', /^\/esdeveniments\/[^/]+\/musics$/, 'Ha canviat els músics'],
  ['POST', /^\/esdeveniments\/[^/]+\/castells$/, 'Ha afegit un castell'],
  ['PUT', /^\/esdeveniments\/[^/]+\/castells\/[^/]+$/, 'Ha editat un castell'],
  ['DELETE', /^\/esdeveniments\/[^/]+\/castells\/[^/]+$/, 'Ha eliminat un castell'],
  ['POST', /^\/esdeveniments\/[^/]+\/castells\/[^/]+\/posicions$/, 'Ha afegit una posició a un castell'],
  ['PUT', /^\/esdeveniments\/[^/]+\/castells\/[^/]+\/posicions$/, 'Ha canviat posicions d\'un castell'],
  ['POST', /^\/esdeveniments\/[^/]+\/castells\/[^/]+\/notificar$/, 'Ha avisat tothom de la seva posició'],
  ['POST', /^\/esdeveniments\/[^/]+\/inscripcio$/, 'S\'ha apuntat a l\'àpat o l\'autocar'],
  ['POST', /^\/esdeveniments\/[^/]+\/cotxes$/, 'Ha ofert cotxe o demanat lloc'],
  ['PUT', /^\/esdeveniments\/[^/]+\/cotxes\/[^/]+$/, 'Ha editat un cotxe o una petició de lloc'],
  ['DELETE', /^\/esdeveniments\/[^/]+\/cotxes\/[^/]+$/, 'Ha retirat un cotxe o una petició de lloc'],
  ['POST', /^\/esdeveniments\/[^/]+\/cotxes\/[^/]+\/passatgers$/, 'S\'ha apuntat a un cotxe'],
  ['DELETE', /^\/esdeveniments\/[^/]+\/cotxes\/[^/]+\/passatgers\/[^/]+$/, 'Ha sortit d\'un cotxe'],
  ['POST', /^\/anuncis$/, 'Ha publicat un anunci'],
  ['PUT', /^\/anuncis\/[^/]+$/, 'Ha editat un anunci'],
  ['DELETE', /^\/anuncis\/[^/]+$/, 'Ha eliminat un anunci'],
  ['PUT', /^\/membres\/[^/]+\/aniversari$/, 'Ha canviat si es mostra l\'aniversari'],
  ['PUT', /^\/troncs\/ordre$/, 'Ha reordenat el catàleg de troncs'],
  ['PUT', /^\/troncs\/[^/]+$/, 'Ha editat un tronc del catàleg'],
  ['POST', /^\/patrocinadors$/, 'Ha afegit un patrocinador'],
  ['PUT', /^\/patrocinadors\/[^/]+$/, 'Ha editat un patrocinador'],
  ['DELETE', /^\/patrocinadors\/[^/]+$/, 'Ha eliminat un patrocinador'],
  ['POST', /^\/membres$/, 'Ha donat d\'alta un membre'],
  ['PUT', /^\/membres\/[^/]+$/, 'Ha editat un membre'],
  ['DELETE', /^\/membres\/[^/]+$/, 'Ha eliminat un membre'],
  ['POST', /^\/membres\/[^/]+\/invite$/, 'Ha enviat una invitació'],
  ['POST', /^\/membres\/[^/]+\/set-password$/, 'Ha canviat la contrasenya d\'un membre'],
  ['PUT', /^\/membres\/[^/]+\/notificacions$/, 'Ha canviat les preferències d\'avís'],
  ['PUT', /^\/membres\/[^/]+\/lesio$/, 'Ha canviat la lesió o baixa temporal d\'un membre'],
  ['POST', /^\/auth\/change-password$/, 'Ha canviat la seva contrasenya'],
  ['POST', /^\/auth\/suplanta\/[^/]+$/, 'Ha començat a veure l\'app com un altre membre'],
  ['POST', /^\/notificacions\/enviar$/, 'Ha enviat un missatge a la colla'],
  ['POST', /^\/notificacions\/recordatoris\/executa$/, 'Ha executat els recordatoris'],
  ['PUT', /^\/admin\/settings$/, 'Ha canviat la configuració de la colla'],
  ['PUT', /^\/admin\/rols$/, 'Ha canviat els rols i permisos'],
  ['POST', /^\/admin\/plantilles\/[^/]+\/restaura$/, 'Ha regenerat una plantilla'],
  ['POST', /^\/admin\/plantilles$/, 'Ha creat una plantilla de pinya'],
  ['PUT', /^\/admin\/plantilles\/[^/]+$/, 'Ha editat una plantilla de pinya'],
  ['DELETE', /^\/admin\/plantilles\/[^/]+$/, 'Ha eliminat una plantilla de pinya'],
  ['POST', /^\/trams$/, 'Ha creat un tram de castells objectiu'],
  ['PUT', /^\/trams\/[^/]+$/, 'Ha editat un tram'],
  ['DELETE', /^\/trams\/[^/]+$/, 'Ha eliminat un tram'],
  ['POST', /^\/suggeriments$/, 'Ha enviat un suggeriment sobre l\'app'],
  ['PUT', /^\/suggeriments\/[^/]+$/, 'Ha gestionat un suggeriment sobre l\'app'],
  ['DELETE', /^\/suggeriments\/[^/]+$/, 'Ha eliminat un suggeriment sobre l\'app'],
  ['POST', /^\/grups\/[^/]+\/surt$/, 'S\'ha donat de baixa d\'un grup d\'avisos'],
  ['POST', /^\/grups$/, 'Ha creat un grup d\'avisos'],
  ['PUT', /^\/grups\/[^/]+$/, 'Ha editat un grup d\'avisos'],
  ['DELETE', /^\/grups\/[^/]+$/, 'Ha eliminat un grup d\'avisos'],
  ['POST', /^\/autoritzacions\/[^/]+\/accepta$/, 'Ha acceptat una autorització'],
  ['POST', /^\/autoritzacions\/[^/]+\/recorda$/, 'Ha enviat un recordatori d\'una autorització'],
  ['POST', /^\/autoritzacions(\/plantilles)?$/, 'Ha creat un document d\'autorització'],
  ['PUT', /^\/autoritzacions\/[^/]+$/, 'Ha editat un document d\'autorització'],
  ['DELETE', /^\/autoritzacions\/[^/]+$/, 'Ha eliminat un document d\'autorització'],
  ['POST', /^\/material$/, 'Ha afegit material a l\'inventari'],
  ['PUT', /^\/material\/[^/]+$/, 'Ha editat material de l\'inventari'],
  ['DELETE', /^\/material\/[^/]+$/, 'Ha eliminat material de l\'inventari'],
  ['POST', /^\/material\/prestecs$/, 'Ha deixat material a un membre'],
  ['POST', /^\/material\/prestecs\/[^/]+\/retorna$/, 'Ha marcat material com a retornat'],
  ['DELETE', /^\/material\/prestecs\/[^/]+$/, 'Ha eliminat un préstec de material'],
  ['POST', /^\/sollicituds\/formulari$/, 'Ha enviat el formulari d\'inscripció'],
  ['PUT', /^\/sollicituds\/config$/, 'Ha obert o tancat el formulari d\'inscripció'],
  ['POST', /^\/sollicituds\/[^/]+\/aprova$/, 'Ha aprovat una sol·licitud d\'alta'],
  ['POST', /^\/sollicituds\/[^/]+\/rebutja$/, 'Ha rebutjat una sol·licitud d\'alta'],
  ['DELETE', /^\/sollicituds\/[^/]+$/, 'Ha eliminat una sol·licitud d\'alta'],
  ['POST', /^\/enquestes$/, 'Ha creat una enquesta'],
  ['PUT', /^\/enquestes\/[^/]+$/, 'Ha editat una enquesta'],
  ['DELETE', /^\/enquestes\/[^/]+$/, 'Ha eliminat una enquesta'],
  ['POST', /^\/enquestes\/[^/]+\/vota$/, 'Ha votat en una enquesta'],
  ['POST', /^\/enquestes\/[^/]+\/tanca$/, 'Ha tancat una enquesta'],
  ['POST', /^\/enquestes\/[^/]+\/recorda$/, 'Ha enviat un recordatori d\'una enquesta'],
];

/** Rols que s'auditen; una llista buida vol dir tots */
export async function rolsAuditats() {
  const v = await getSetting('auditoria_rols');
  return Array.isArray(v) ? v : [];
}
async function calRegistrar(user) {
  if (!user) return false;
  const rols = await rolsAuditats();
  return rols.length === 0 || rols.includes(user.rol);
}

/** Middleware: en acabar una petició que modifica dades, l'anota */
export function auditoria(req, res, next) {
  if (!MUTATING.has(req.method)) return next();
  res.on('finish', () => { anota(req, res).catch((e) => console.error('auditoria:', e.message)); });
  next();
}

async function anota(req, res) {
  const user = req.user;
  if (!user || res.statusCode >= 300) return;
  const ruta = req.originalUrl.replace(/^\/api/, '').split('?')[0];
  if (IGNORA.some((r) => r.test(ruta))) return;
  if (!(await calRegistrar(user))) return;
  const a = res.locals.audit || {};
  let accio = a.accio;
  if (!accio) { const g = GENERIQUES.find(([m, r]) => m === req.method && r.test(ruta)); accio = g ? g[2] : `${req.method} ${ruta}`; }
  let event = a.event || null;
  if (!event) { const m = ruta.match(/^\/esdeveniments\/([^/]+)/); if (m && !m[1].startsWith('tram:')) event = await eventById(m[1]).catch(() => null); }
  let targetNom = a.target_nom || '';
  if (!targetNom && a.target_id) { const t = await memberById(a.target_id).catch(() => null); if (t) targetNom = nomMostrar(t); }
  await store.add('auditoria', {
    ts: nowIso(), member_id: user.id, nom: nomMostrar(user), rol: user.rol,
    suplantat_per: user.suplantat_per ? user.suplantat_per.nom : '',
    accio, detall: String(a.detall || '').slice(0, 400), metode: req.method, ruta,
    event_id: event?.id || '', event_titol: event?.titol || '', event_data: event?.data || '', event_tipus: event?.tipus || '',
    target_id: a.target_id ? String(a.target_id) : '', target_nom: targetNom,
  });
}

/** Les últimes entrades, de més nova a més antiga */
export async function llistaAuditoria(limit = 500) {
  return store.query('auditoria', { orderBy: ['ts', 'desc'], limit });
}

/** Neteja: les entrades de més de `mesos` mesos s'esborren (per defecte 13, per poder comparar amb l'any anterior) */
export async function netejaAuditoria(mesos = 13, now = new Date()) {
  const limit = new Date(now); limit.setMonth(limit.getMonth() - mesos);
  const velles = await store.query('auditoria', { where: [['ts', '<', limit.toISOString()]], limit: 500 });
  for (const r of velles) await store.delete('auditoria', r.id);
  return velles.length;
}
