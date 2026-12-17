/**
 * Importar gent a una prova (castell d'una activitat o castell objectiu) des d'una altra prova o del catàleg de troncs.
 *
 * Es pot triar què s'importa, de manera independent: el tronc (baixos, tronc i canta), la canalla (pom de dalt) i/o la pinya.
 * Regla de prioritat: el que ja està pintat mana.
 *  - Una casella ja ocupada no se sobreescriu mai.
 *  - Una persona que ja és en qualsevol lloc del castell no es mou mai. Si la importació la volia en una altra casella,
 *    aquesta queda buida amb un avís («forat»): «Previst: Joan (ja és a Segon 2)».
 *  - Qui ha dit que no ve a l'activitat no es col·loca (forat amb el motiu «no ve»), i els membres de baixa se salten.
 * Els avisos es desen al castell (només els veu la tècnica) i desapareixen sols quan s'omple la casella.
 * Abans de cada importació es guarda com estava el castell per poder-la desfer.
 */
import { castellsByEvent, updateCastell, savePositions, listMembers, attendanceByEvent, createCastell, templateByNom, templateById, TRAM_PREFIX } from '../data.js';
import { parseCastell, generatePositions } from './pinyaTemplates.js';
import { nowIso, nomMostrar } from '../util.js';

export const PARTS = ['tronc', 'canalla', 'pinya'];
export const NOM_PART = { tronc: 'tronc', canalla: 'canalla', pinya: 'pinya' };

/** A quina part del castell pertany una posició (les referències no s'importen) */
export function partDe(p) {
  if (!p || p.grup === 'referencia') return null;
  if (p.grup === 'canalla') return 'canalla';
  if (['baixos', 'tronc', 'canta'].includes(p.grup)) return 'tronc';
  return 'pinya';
}

/** Claus per fer correspondre posicions de dos castells: primer pel nom; si no, pel lloc (pis i rengla al tronc, cordó i ordre a la pinya) */
function claus(posicions) {
  const perNom = new Map(), perLloc = new Map();
  const comptador = new Map();
  for (const p of [...posicions].sort((a, b) => (a.ordre ?? 0) - (b.ordre ?? 0))) {
    const part = partDe(p); if (!part) continue;
    if (!perNom.has(p.nom)) perNom.set(p.nom, p);
    let k;
    if (part === 'pinya') {
      const base = `${p.grup}|${p.tipus || ''}|${p.rengla || ''}`;
      const n = comptador.get(base) || 0; comptador.set(base, n + 1);
      k = `${base}|${n}`;
    } else k = `${part}|${p.nivell ?? ''}|${p.rengla || ''}`;
    p._lloc = k;
    if (!perLloc.has(k)) perLloc.set(k, p);
  }
  return { perNom, perLloc };
}

/**
 * Calcula (i, si no és una simulació, desa) la importació.
 * @param desti   castell destí (tal com està desat)
 * @param font    posicions d'origen [{ nom, grup, tipus, rengla, nivell, ordre, member_id }]
 * @param parts   quines parts s'importen (['tronc'], ['pinya'], ['tronc','canalla','pinya']…)
 * @param origen  text per als avisos i el registre («4d6 titular (catàleg)», «3d7 · assaig del 12/1»…)
 * @param falques falques de l'origen per rengla ({ rengla: [cm] }), només s'afegeixen on el destí no en té
 */
export async function importa({ desti, font, parts, origen, falques = null, simula = false }) {
  const volem = new Set((parts || []).filter((p) => PARTS.includes(p)));
  const pos = desti.posicions.map((p) => ({ ...p }));
  const { perNom, perLloc } = claus(pos);
  const membres = new Map((await listMembers()).map((m) => [m.id, m]));
  const esActivitat = !String(desti.event_id).startsWith(TRAM_PREFIX);
  const respostes = esActivitat ? new Map((await attendanceByEvent(desti.event_id)).map((a) => [a.member_id, a.resposta])) : new Map();
  const onEs = new Map(pos.filter((p) => p.member_id).map((p) => [p.member_id, p]));
  const usades = new Set();
  const avisosNous = [];
  const resum = { colocats: 0, ja_hi_eren: 0, forats: [], ocupades: [], sense_placa: [], baixes: [] };
  const nom = (id) => (membres.get(id) ? nomMostrar(membres.get(id)) : 'algú que ja no és membre');

  claus(font); // calcula _lloc de l'origen
  for (const s of font.filter((q) => q.member_id && volem.has(partDe(q)))) {
    let d = perNom.get(s.nom);
    if (!d || usades.has(d.id) || partDe(d) !== partDe(s)) d = perLloc.get(s._lloc);
    if (!d || usades.has(d.id)) { resum.sense_placa.push({ posicio: s.nom, membre: nom(s.member_id) }); continue; }
    usades.add(d.id);
    const mid = String(s.member_id);
    if (d.member_id === mid) { resum.ja_hi_eren++; continue; }
    if (!membres.has(mid)) { resum.baixes.push({ posicio: d.nom }); continue; }
    if (d.member_id) { resum.ocupades.push({ posicio: d.nom, previst: nom(mid), actual: nom(d.member_id) }); continue; }
    const ja = onEs.get(mid);
    const resposta = respostes.get(mid);
    let motiu = null, text = '';
    if (ja) { motiu = 'ja_assignat'; text = `ja és a ${ja.nom}`; }
    else if (resposta === 'no') { motiu = 'no_ve'; text = 'ha dit que no ve'; }
    if (motiu) {
      resum.forats.push({ posicio: d.nom, membre: nom(mid), motiu, text });
      avisosNous.push({ position_id: d.id, member_id: mid, membre: nom(mid), motiu, text, origen, at: nowIso() });
      continue;
    }
    d.member_id = mid; onEs.set(mid, d); resum.colocats++;
  }
  for (const p of pos) delete p._lloc;

  // Falques del tronc: només a les rengles on el destí encara no en té
  let falquesNoves = null;
  if (volem.has('tronc') && falques && Object.keys(falques).length) {
    const f = { complet: { ...(desti.falques?.complet || {}) }, neta: { ...(desti.falques?.neta || {}) } };
    let canvi = false;
    for (const [r, arr] of Object.entries(falques)) if (!f.complet[r] && Array.isArray(arr) && arr.length) { f.complet[r] = arr; canvi = true; }
    if (canvi) falquesNoves = f;
  }

  if (simula) return { castell: desti, resum };
  const avisos = [...(desti.avisos || []).filter((a) => !avisosNous.some((n) => n.position_id === a.position_id)), ...avisosNous];
  const extra = {
    avisos,
    importacio_anterior: { at: nowIso(), origen, posicions: desti.posicions.map((p) => ({ id: p.id, member_id: p.member_id || null })), avisos: desti.avisos || [], falques: desti.falques || null },
  };
  if (falquesNoves) extra.falques = falquesNoves;
  const castell = await savePositions(desti, pos, extra);
  return { castell, resum };
}

/** Desfà l'última importació: torna cada casella com estava (les posicions afegides després no es toquen) */
export async function desfesImportacio(c) {
  const a = c.importacio_anterior;
  if (!a) return null;
  const abans = new Map(a.posicions.map((p) => [p.id, p.member_id]));
  const pos = c.posicions.map((p) => (abans.has(p.id) ? { ...p, member_id: abans.get(p.id) } : p));
  // si algú hi era dues vegades (posat en una casella nova després), es queda la de l'estat anterior
  const vist = new Set();
  for (const p of [...pos].sort((x, y) => (abans.has(y.id) ? 1 : 0) - (abans.has(x.id) ? 1 : 0))) {
    if (!p.member_id) continue;
    if (vist.has(p.member_id)) p.member_id = null; else vist.add(p.member_id);
  }
  const extra = { avisos: a.avisos || [], importacio_anterior: null };
  if (a.falques) extra.falques = a.falques;
  return savePositions(c, pos, extra);
}

/** Renumera l'ordre de les proves segons l'hora (les que no en tenen, al final, en l'ordre que tenien) */
export async function ordenaPerHora(eventId) {
  const l = (await castellsByEvent(eventId)).sort((a, b) => (a.hora || '99').localeCompare(b.hora || '99') || a.ordre - b.ordre);
  for (let i = 0; i < l.length; i++) if (l[i].ordre !== i + 1) await updateCastell(l[i].id, { ordre: i + 1 });
}

/**
 * Crea una prova nova a una activitat (o castell objectiu) a partir del nom: amb la plantilla de la colla si n'hi ha
 * (o la que es triï), i si no, amb el generador. Marca la prova neta pel nom (2d5n) i ordena la pissarra per hora.
 * Retorna null si el nom no es reconeix i no hi ha plantilla.
 */
export async function creaProva(ev, { nom, template_id = null, hora = '', durada = 5, notes = '', neta, posicions = null }) {
  let tpl = null;
  if (!posicions) {
    tpl = template_id ? await templateById(template_id) : await templateByNom(nom);
    posicions = tpl ? tpl.estructura : null;
    if (!posicions) { const spec = parseCastell(nom); posicions = spec ? generatePositions(spec) : []; }
  }
  const spec = parseCastell(nom);
  const c = await createCastell(ev, { nom, notes, template_id: tpl?.id || null, posicions, hora, durada, neta: neta !== undefined ? neta : (spec?.neta ? 1 : 0) });
  if (hora && !String(ev.id).startsWith(TRAM_PREFIX)) await ordenaPerHora(ev.id);
  return c;
}
