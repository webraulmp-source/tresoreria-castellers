import { Router } from 'express';
import { listMembers, attendanceByTemporada, temporadaActual } from '../data.js';
import { requireAuth, can } from '../auth.js';
import { todayStr, nomMostrar } from '../util.js';

/**
 * Llistat per a l'assegurança o la federació: membres actius amb les dades que demanen (DNI, naixement, edat…).
 * Són dades personals: cal gestionar membres i, alhora, poder veure dades personals.
 */
export const llistatsRouter = Router();
llistatsRouter.use(requireAuth, (req, res, next) => {
  if (!can(req.user, 'gestionar_membres') || !can(req.user, 'veure_dades_personals')) return res.status(403).json({ error: 'Cal el permís de gestionar membres i el de veure dades personals' });
  next();
});
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);

/** Edat en anys complerts a una data (YYYY-MM-DD) */
export function edat(naixement, avui = todayStr()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(naixement || '')) return null;
  const [y, m, d] = naixement.split('-').map(Number); const [ay, am, ad] = avui.split('-').map(Number);
  return ay - y - (am < m || (am === m && ad < d) ? 1 : 0);
}

/** Files del llistat. `nomesAssistents`: només qui ha vingut almenys a una activitat de la temporada (passada la llista o «He arribat») */
async function files({ nomesAssistents, temporada }) {
  let membres = await listMembers();
  if (nomesAssistents) {
    const presents = new Set((await attendanceByTemporada(temporada)).filter((a) => a.assistencia_real === 1).map((a) => a.member_id));
    membres = membres.filter((m) => presents.has(m.id));
  }
  const noms = new Map(membres.map((m) => [m.id, nomMostrar(m)]));
  const totsNoms = membres.some((m) => (m.tutors || []).some((t) => !noms.has(t))) ? new Map((await listMembers({ inactius: true })).map((m) => [m.id, nomMostrar(m)])) : noms;
  return membres.sort((a, b) => `${a.cognoms} ${a.nom}`.localeCompare(`${b.cognoms} ${b.nom}`, 'ca')).map((m) => ({
    id: m.id, nom: m.nom, cognoms: m.cognoms || '', dni: m.dni || '', data_naixement: m.data_naixement || '', edat: edat(m.data_naixement),
    telefon: m.telefon || '', email: m.email || '', es_canalla: m.es_canalla ? 1 : 0, data_alta: m.data_alta || '',
    tutors: [...new Set([...(m.tutors || []), ...(m.tutor_id ? [m.tutor_id] : [])])].map((t) => totsNoms.get(t)).filter(Boolean).join(', '),
  }));
}
const opcions = async (q) => ({ nomesAssistents: q.assistents === '1', temporada: String(q.temporada || await temporadaActual()).slice(0, 10) });

llistatsRouter.get('/asseguranca', wrap(async (req, res) => {
  const o = await opcions(req.query);
  const rows = await files(o);
  res.json({ temporada: o.temporada, nomes_assistents: o.nomesAssistents, files: rows, sense_dni: rows.filter((r) => !r.dni).length, sense_naixement: rows.filter((r) => !r.data_naixement).length });
}));

llistatsRouter.get('/asseguranca.csv', wrap(async (req, res) => {
  const rows = await files(await opcions(req.query));
  const cols = [['nom', 'Nom'], ['cognoms', 'Cognoms'], ['dni', 'DNI'], ['data_naixement', 'Data de naixement'], ['edat', 'Edat'], ['telefon', 'Telèfon'], ['email', 'Correu'], ['es_canalla', 'Canalla'], ['tutors', 'Tutors'], ['data_alta', 'Data d\'alta']];
  // «=», «+», «-» i «@» al principi d'una cel·la els fulls de càlcul ho poden interpretar com una fórmula
  const esc = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s) && !/^\+\d+$/.test(s)) s = `'${s}`; return `"${s.replace(/"/g, '""')}"`; };
  const fmt = (r, c) => (c === 'es_canalla' ? (r[c] ? 'sí' : 'no') : r[c]);
  const csv = [cols.map((c) => c[1]).join(';'), ...rows.map((r) => cols.map(([c]) => esc(fmt(r, c))).join(';'))].join('\r\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="llistat-asseguranca.csv"');
  res.send('\uFEFF' + csv);
}));
