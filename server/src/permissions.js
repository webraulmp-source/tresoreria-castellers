/**
 * Rols i permisos configurables. L'administrador ho té tot sempre.
 * Els rols de sèrie (admin, junta, tecnica, casteller) no es poden esborrar, però sí canviar-los el nom
 * i els permisos; se'n poden crear de nous (p. ex. «Cap de colla»).
 */
import { allSettings } from './data.js';

export const PERMISOS = [
  ['veure_membres', 'Veure els membres de la colla', 'El directori de membres amb noms i contacte, i les fitxes dels altres. Sense aquest permís només es veu el propi perfil (i els comptes vinculats).'],
  ['veure_llista_assistents', 'Veure qui ha confirmat a cada activitat', 'La llista de noms de «Vinc / Potser / No vinc». Sense aquest permís només es veuen els recomptes.'],
  ['veure_tronc', 'Veure qui va al tronc', 'Les posicions del tronc i del pom de dalt amb els noms, les alçades i la taula del tronc. Sense ell es veu la pinya i només la pròpia posició.'],
  ['veure_dades_personals', 'Veure les dades personals de tothom', 'Adreça, DNI, data de naixement, contacte d\'emergència i observacions mèdiques dels altres membres.'],
  ['gestionar_activitats', 'Gestionar activitats', 'Crear i editar activitats, cancel·lar-les, passar llista, respondre per altres i enviar missatges d\'activitat.'],
  ['gestionar_pinyes', 'Preparar castells i pinyes', 'Castells de cada activitat, pissarra, posicions, plantilles, castells objectiu i catàleg de troncs. Inclou veure el tronc.'],
  ['assignar_posicions', 'Gestionar les dades de tècnica de cada membre', 'Posició al tronc, posicions habituals a la pinya, mides i instruments de la fitxa de cada membre. Els membres no s\'ho poden canviar ells mateixos.'],
  ['gestionar_membres', 'Gestionar membres', 'Alta i baixa de membres, rols, invitacions, comptes vinculats i exportació.'],
  ['enviar_missatges', 'Enviar missatges a la colla', 'Missatges generals i grups d\'avisos.'],
  ['veure_estadistiques', 'Veure estadístiques', 'Assistència per membre i temporada i els comptadors de l\'inici.'],
  ['gestionar_patrocinadors', 'Gestionar els patrocinadors', 'Empreses que patrocinen la colla, període de validesa i import.'],
  ['gestionar_material', 'Gestionar el material', 'Inventari de camises, faixes, mocadors i altre material, i què té cada membre en préstec.'],
  ['veure_registre', 'Veure els registres', 'Què s\'ha enviat a qui i per quin canal, i el registre de canvis (qui ha fet què).'],
];
export const PERMIS_IDS = PERMISOS.map((p) => p[0]);

export const ROLS_BASE = [
  { id: 'admin', nom: 'Administrador/a', fix: true },
  { id: 'junta', nom: 'Junta', fix: true },
  { id: 'tecnica', nom: 'Tècnica', fix: true },
  { id: 'casteller', nom: 'Casteller/a', fix: true },
];
export const PERMISOS_DEFECTE = {
  junta: ['veure_membres', 'gestionar_patrocinadors', 'veure_llista_assistents', 'veure_tronc', 'veure_dades_personals', 'gestionar_activitats', 'gestionar_membres', 'enviar_missatges', 'veure_estadistiques', 'veure_registre', 'gestionar_material'],
  tecnica: ['veure_membres', 'veure_llista_assistents', 'veure_tronc', 'veure_dades_personals', 'gestionar_activitats', 'gestionar_pinyes', 'assignar_posicions', 'enviar_missatges', 'veure_estadistiques'],
  casteller: ['veure_membres', 'veure_llista_assistents'],
};

/** Rols configurats: els de sèrie (amb el nom que els hagin posat) més els propis */
export async function getRols() {
  const s = await allSettings();
  const custom = Array.isArray(s.rols) ? s.rols : [];
  const noms = Object.fromEntries(custom.map((r) => [r.id, r.nom]));
  return [...ROLS_BASE.map((r) => ({ ...r, nom: noms[r.id] || r.nom })), ...custom.filter((r) => !ROLS_BASE.some((b) => b.id === r.id)).map((r) => ({ id: r.id, nom: r.nom, fix: false }))];
}
/** Permisos de cada rol (admin: tots) */
export async function getPermisos() {
  const s = await allSettings();
  const stored = s.permisos && typeof s.permisos === 'object' ? s.permisos : {};
  const rols = await getRols();
  const out = {};
  for (const r of rols) {
    if (r.id === 'admin') { out.admin = [...PERMIS_IDS]; continue; }
    let base = PERMISOS_DEFECTE[r.id] || [];
    // compatibilitat amb l'antic ajust «llista d'assistents visible»
    if (r.id === 'casteller' && s.llista_assistents_visible === false) base = base.filter((p) => p !== 'veure_llista_assistents');
    out[r.id] = Array.isArray(stored[r.id]) ? stored[r.id].filter((p) => PERMIS_IDS.includes(p)) : base;
  }
  return out;
}
export async function permisosDe(rol) {
  if (rol === 'admin') return new Set(PERMIS_IDS);
  const p = await getPermisos();
  return new Set(p[rol] || []);
}

/** Membres actius que tenen un permís (l'administració sempre): per avisar la junta de coses noves */
export async function membresAmbPermis(perm) {
  const { listMembers } = await import('./data.js');
  const p = await getPermisos();
  const rols = new Set(Object.keys(p).filter((r) => r === 'admin' || p[r].includes(perm)));
  return (await listMembers()).filter((m) => rols.has(m.rol) && !m.bloquejat);
}
