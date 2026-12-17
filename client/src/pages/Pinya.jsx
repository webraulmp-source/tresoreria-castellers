import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, TIPUS_POSICIO, TIPUS_PINYA, GRUP_DEL_TIPUS, tipusPosicio, fmtShort, fmtLong, todayStr } from '../api.js';
import { useAuth, canManagePinyes } from '../App.jsx';
import { Spinner, Alert, useLoad, Modal, Avatar, Pill, useToast, Input, Select } from '../components/ui.jsx';
import PinyaDiagram, { PESTANYES, alcadaUtil, DRAG_MEMBRE, DRAG_POSICIO } from '../components/PinyaDiagram.jsx';
import { LesioPill, lesionat } from '../components/Tecnica.jsx';

const NIVELL_NOM = { baix: 1, segon: 2, 'terç': 3, quart: 4, quint: 5, 'sisè': 6, 'setè': 7, 'vuitè': 8 };
/** Pis d'una posició del tronc (per a castells creats abans que es desés el nivell, es dedueix del nom) */
function nivellDe(p, maxTronc) {
  if (p.nivell) return p.nivell;
  const n = String(p.nom || '').toLowerCase();
  for (const [k, v] of Object.entries(NIVELL_NOM)) if (n.startsWith(k)) return v;
  if (n.startsWith('dos')) return maxTronc + 1;
  if (n.startsWith('acotxador')) return maxTronc + 2;
  if (n.startsWith('enxaneta')) return maxTronc + 3;
  return 0;
}
const NOM_NIVELL = { 1: 'baix', 2: 'segon', 3: 'terç', 4: 'quart', 5: 'quint' };
const esTronc = (p) => ['baixos', 'tronc', 'canalla'].includes(p.grup);
/** Posició habitual que correspon a una casella (per suggerir gent): «crossa», «lateral»… o «segon», «enxaneta»… */
function habitualDe(p) {
  if (p.grup === 'canalla') { const n = String(p.nom).toLowerCase(); return n.startsWith('dos') ? 'dosos' : n.startsWith('acotxador') ? 'acotxador' : n.startsWith('enxaneta') ? 'enxaneta' : ''; }
  if (esTronc(p)) return NOM_NIVELL[p.nivell] || (p.grup === 'baixos' ? 'baix' : '');
  return tipusPosicio(p)[0];
}
const espatlla = (m) => m.alcada_espatlla_cm || (m.alcada_cm ? Math.round(m.alcada_cm * 0.82) : null);
const mesures = (m) => [m.alcada_cm && `${m.alcada_cm} cm`, m.alcada_espatlla_cm && `esp. ${m.alcada_espatlla_cm}`, m.alcada_mans_cm && `mans ${m.alcada_mans_cm}`].filter(Boolean).join(' · ');

export default function PinyaPage() {
  const { id, cid } = useParams();
  const { user } = useAuth();
  const toast = useToast();
  const editable = canManagePinyes(user);
  const isTram = id.startsWith('tram:');
  const c = useLoad(() => api.get(`/esdeveniments/${id}/castells`).then((l) => l.find((x) => String(x.id) === String(cid))), [id, cid]);
  const ev = useLoad(() => (isTram ? api.get(`/trams/${id.slice(5)}`).then((t) => ({ titol: `Castells objectiu · ${t.nom}`, respostes: [] })) : api.get(`/esdeveniments/${id}`)), [id]);
  const members = useLoad(() => api.get('/membres'));
  const [sel, setSel] = useState(null);
  const [tab, setTab] = useState('tot');
  const [filter, setFilter] = useState('');
  const [onlyConfirmed, setOnlyConfirmed] = useState(!isTram);
  const [notificar, setNotificar] = useState(!isTram);
  const [showNames, setShowNames] = useState(true);
  const [addPos, setAddPos] = useState(null);
  const [moveMode, setMoveMode] = useState(false);
  const [mode, setMode] = useState('complet');
  const [modeInit, setModeInit] = useState(false);
  const [armat, setArmat] = useState(null);       // { memberId, nom, fromPos? }: persona triada per col·locar amb un toc
  const [fsc, setFsc] = useState(false);          // pantalla completa
  const [pq, setPq] = useState('');               // cerca a la llista de pendents
  const [buidar, setBuidar] = useState(false);
  const [importar, setImportar] = useState(false);
  const [hist, setHist] = useState([]);            // estats anteriors (qui hi havia a cada casella) per desfer
  const desfesRef = useRef(null);
  useEffect(() => {
    const h = (e) => {
      if (e.key === 'Escape') { setArmat(null); setFsc(false); }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !e.target.matches?.('input, textarea, select')) { e.preventDefault(); desfesRef.current?.(); }
    };
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h);
  }, []);
  const settings = useLoad(() => api.get('/admin/settings').then((r) => r.settings).catch(() => ({})));

  const confirmed = useMemo(() => new Set((ev.data?.respostes || []).filter((r) => r.resposta === 'si').map((r) => r.member_id)), [ev.data]);
  const assignedIds = useMemo(() => new Set((c.data?.posicions || []).map((p) => p.member_id).filter(Boolean)), [c.data]);

  if (c.loading || members.loading || ev.loading) return <Spinner />;
  if (c.error || !c.data) return <Alert type="error">{c.error || 'Castell no trobat'}</Alert>;
  const castell = c.data;
  const posicions = castell.posicions;
  if (!modeInit) { setModeInit(true); if (castell.neta) setMode('neta'); }
  const tePinya = posicions.some((p) => !['tronc', 'canalla', 'canta'].includes(p.grup));
  const canta = posicions.filter((p) => p.grup === 'canta');
  const conflictes = castell.conflictes || [];
  const lesionats = posicions.filter((p) => p.lesio);
  const dispo = new Map((ev.data?.respostes || []).map((r) => [r.member_id, r]));
  const dispoDe = (mid) => {
    const a = dispo.get(mid); const h = castell.hora || '';
    if (!a) return ['sense', 'sense resposta'];
    if (a.resposta === 'no') return ['no', 'no ve'];
    if (h && a.hora_arribada_prevista && a.hora_arribada_prevista > h) return ['tard', `arriba ${a.hora_arribada_prevista}`];
    if (h && a.hora_sortida_prevista && a.hora_sortida_prevista <= h) return ['abans', `marxa ${a.hora_sortida_prevista}`];
    if (a.resposta === 'potser') return ['potser', 'potser'];
    return ['ok', a.hora_arribada_prevista ? `arriba ${a.hora_arribada_prevista}` : a.hora_sortida_prevista ? `marxa ${a.hora_sortida_prevista}` : 've'];
  };
  const ocupables = posicions.filter((p) => p.grup !== 'referencia');
  const nAssigned = ocupables.filter((p) => p.member_id || p.ocult).length;
  const pestanyes = PESTANYES.filter(([k]) => k === 'tot' || k === 'pinya' || posicions.some((p) => p.grup === k));

  const put = (assignacions, extra = {}) => api.put(`/esdeveniments/${id}/castells/${cid}/posicions`, { assignacions, ...extra });
  /** Canvia qui va a cada casella i guarda com estava abans per poder-ho desfer (Ctrl+Z) */
  const desa = async (ops, extra = {}) => {
    const abans = new Map(posicions.map((p) => [p.id, p.member_id || null]));
    const r = await put(ops, extra);
    setHist((h) => [...h.slice(-29), abans]);
    c.setData(r);
    return r;
  };
  const desfes = async () => {
    const abans = hist[hist.length - 1];
    if (!abans) return toast('No hi ha res per desfer');
    setHist((h) => h.slice(0, -1));
    const ops = posicions.filter((p) => abans.has(p.id) && abans.get(p.id) !== (p.member_id || null)).map((p) => ({ position_id: p.id, member_id: abans.get(p.id) }));
    if (!ops.length) return;
    try { c.setData(await put(ops)); toast('Desfet'); } catch (e) { toast(e.message); }
  };
  desfesRef.current = editable ? desfes : null;
  const assign = async (position_id, member_id) => {
    try { await desa([{ position_id, member_id }], { notificar: notificar && !!member_id }); setSel(null); } catch (e) { toast(e.message); }
  };
  /** Deixar anar una persona a una casella: si ja és d'una altra, es demana com quan es toca */
  const deixaAnar = (p, mid) => {
    if (p.member_id && p.member_id !== mid && !confirm(`${p.nom} ja és de ${p.member_nom}. Hi poses ${membresPer.get(mid)?.nom_mostrar || 'aquesta persona'}?`)) return;
    assign(p.id, mid);
  };
  const intercanvia = async (fromId, toId) => {
    const from = posicions.find((q) => q.id === fromId), to = posicions.find((q) => q.id === toId);
    if (!from?.member_id || !to || fromId === toId) return;
    const ops = [{ position_id: toId, member_id: from.member_id }, { position_id: fromId, member_id: to.member_id || null }];
    try { await desa(ops, { notificar: notificar }); toast(to.member_id ? `Intercanviats ${from.member_nom?.split(' ')[0]} i ${to.member_nom?.split(' ')[0]}` : `${from.member_nom?.split(' ')[0]} → ${to.nom}`); } catch (e) { toast(e.message); }
  };
  const colocaArmat = async (p) => {
    const a = armat; setArmat(null);
    if (a.fromPos) return intercanvia(a.fromPos, p.id);
    if (p.member_id && !confirm(`${p.nom} ja és de ${p.member_nom}. Hi poses ${a.nom}?`)) return;
    return assign(p.id, a.memberId);
  };
  /** Toc a una casella: si hi ha una persona triada, la col·loca; si no, obre el selector */
  const tria = (p) => { if (!editable) return setSel(p); if (armat) return colocaArmat(p); setSel(p); };
  const buida = async (quines) => {
    const ops = posicions.filter((q) => q.member_id && (quines === 'tot' || (quines === 'tronc' ? esTronc(q) : !esTronc(q)))).map((q) => ({ position_id: q.id, member_id: null }));
    setBuidar(false); if (!ops.length) return toast('No hi havia ningú col·locat');
    try { await desa(ops); toast(`${ops.length} posicions buidades · Ctrl+Z per desfer`); } catch (e) { toast(e.message); }
  };
  const avisos = castell.avisos || [];
  const forats = new Map(avisos.map((a) => [a.position_id, `Previst: ${a.membre} (${a.text})`]));
  const mouAqui = async (a) => {
    const p = posicions.find((q) => q.id === a.position_id); const abans = posicions.find((q) => q.member_id === a.member_id);
    if (!p) return;
    await assign(p.id, a.member_id);
    if (abans) toast(`${a.membre} → ${p.nom}. ${abans.nom} ha quedat buida.`);
  };
  const descarta = async (a) => { try { c.setData(await put([], { descarta_avisos: [a.position_id] })); } catch (e) { toast(e.message); } };
  const desfesImportacio = async () => {
    if (!confirm(`Desfer la importació (${castell.desfer.origen})?\n\nCada casella torna a qui hi havia abans d'importar, també si després hi has fet canvis.`)) return;
    try { c.setData(await api.post(`/esdeveniments/${id}/castells/${cid}/importa/desfes`)); setHist([]); toast('Importació desfeta'); } catch (e) { toast(e.message); }
  };
  const removePos = async (p) => {
    if (!confirm(`Eliminar la posició «${p.nom}»?`)) return;
    try { c.setData(await put([{ position_id: p.id, eliminar: true }])); setSel(null); } catch (e) { toast(e.message); }
  };
  const renamePos = async (p) => {
    const nom = prompt('Nom de la posició', p.nom); if (!nom || nom === p.nom) return;
    try { c.setData(await put([{ position_id: p.id, member_id: p.member_id, nom }])); setSel(null); } catch (e) { toast(e.message); }
  };
  const createPos = async () => {
    const t = TIPUS_POSICIO.find((x) => x[0] === addPos.tipus);
    const body = { ...addPos, grup: GRUP_DEL_TIPUS[addPos.tipus] || 'pinya', etiqueta: addPos.tipus === 'referencia' ? addPos.nom : (t?.[3] || ''), y: addPos.tipus === 'referencia' ? 6 : addPos.y };
    try { c.setData(await api.post(`/esdeveniments/${id}/castells/${cid}/posicions`, body)); setAddPos(null); } catch (e) { toast(e.message); }
  };
  const publica = async () => {
    const n = posicions.filter((p) => p.member_id).length;
    if (avisos.length && !confirm(`Queden ${avisos.length} ${avisos.length === 1 ? 'forat' : 'forats'} de la importació sense resoldre. Vols publicar igualment?`)) return;
    const notificar = n > 0 && confirm(`Publicar la pinya i avisar ${n === 1 ? 'la persona col·locada' : `les ${n} persones col·locades`} de la seva posició?\n\n(Cancel·la per publicar-la sense avisar.)`);
    try { const r = await api.put(`/esdeveniments/${id}/castells/${cid}`, { publicat: true, notificar }); c.setData({ ...castell, publicat: 1 }); toast(r.avisats ? `Publicada · ${r.avisats} avisats` : 'Pinya publicada'); } catch (e) { toast(e.message); }
  };
  const notifyAll = async () => { try { const r = await api.post(`/esdeveniments/${id}/castells/${cid}/notificar`); toast(`Avisats ${r.notificats} castellers`); } catch (e) { toast(e.message); } };
  const falques = (castell.falques && castell.falques[mode]) || {};
  const setFalques = async (rengla, sizes) => {
    const next = { ...(castell.falques || { complet: {}, neta: {} }), [mode]: { ...falques, [rengla]: sizes } };
    c.setData({ ...castell, falques: next });
    try { c.setData(await api.put(`/esdeveniments/${id}/castells/${cid}`, { falques: next })); } catch (e) { toast(e.message); }
  };
  const onMove = (pid, x, y) => c.setData((d) => ({ ...d, posicions: d.posicions.map((p) => (p.id === pid ? { ...p, x, y } : p)) }));
  const onMoveEnd = async (pid) => { const p = c.data.posicions.find((q) => q.id === pid); try { await put([{ position_id: p.id, member_id: p.member_id, x: p.x, y: p.y }]); } catch (e) { toast(e.message); } };

  const mine = posicions.find((p) => p.member_id === user.id);
  const membresPer = new Map((members.data || []).map((m) => [m.id, m]));
  // Pendents de col·locar: qui ve (o potser) i encara no té posició en aquest castell
  const pendents = (members.data || []).filter((m) => !assignedIds.has(m.id) && (isTram || confirmed.has(m.id) || dispo.get(m.id)?.resposta === 'potser') && (!pq || `${m.nom} ${m.cognoms} ${m.malnom}`.toLowerCase().includes(pq.toLowerCase())))
    .sort((a, b) => lesionat(a) - lesionat(b) || (confirmed.has(b.id) ? 1 : 0) - (confirmed.has(a.id) ? 1 : 0) || a.nom_mostrar.localeCompare(b.nom_mostrar));
  const habituals = (m) => [m.posicio_tronc, ...(m.posicions_pinya || [])].filter(Boolean);
  // Caselles lliures on encaixa la persona triada (per ressaltar-les)
  const marcats = (() => {
    if (!armat) return null;
    const m = membresPer.get(armat.memberId); const h = m ? habituals(m) : [];
    return new Set(posicions.filter((q) => !q.member_id && q.grup !== 'referencia' && h.includes(habitualDe(q))).map((q) => q.id));
  })();
  /** Suggeriments per a una casella: posició habitual que hi encaixa, ve i no està col·locat; al tronc, alçada semblant a la del pis */
  const suggeriments = (p) => {
    const h = habitualDe(p); if (!h) return [];
    let objectiu = null;
    if (esTronc(p) && p.nivell) { const v = posicions.filter((q) => q.id !== p.id && esTronc(q) && q.nivell === p.nivell && q.member_id).map((q) => alcadaUtil(q)?.v).filter(Boolean); if (v.length) objectiu = Math.round(v.reduce((a, b) => a + b, 0) / v.length); }
    return (members.data || []).filter((m) => !assignedIds.has(m.id) && !lesionat(m) && habituals(m).includes(h) && (isTram || dispoDe(m.id)[0] === 'ok'))
      .map((m) => ({ m, dif: objectiu && espatlla(m) ? espatlla(m) - objectiu : null }))
      .sort((a, b) => (a.dif === null) - (b.dif === null) || Math.abs(a.dif || 0) - Math.abs(b.dif || 0) || a.m.nom_mostrar.localeCompare(b.m.nom_mostrar)).slice(0, 6)
      .map((x) => ({ ...x, objectiu }));
  };
  const list = (members.data || []).filter((m) => (!onlyConfirmed || confirmed.has(m.id)) && (!filter || `${m.nom} ${m.cognoms} ${m.malnom}`.toLowerCase().includes(filter.toLowerCase())));

  return (
    <div className="stack pinya-pagina">
      <div>
        <Link to={isTram ? '/castells-objectiu' : `/esdeveniments/${id}`} className="small no-imprimir">‹ {ev.data?.titol}</Link>
        <div className="nomes-imprimir imprimir-cap">{ev.data?.titol}{ev.data?.data ? ` · ${fmtLong(ev.data.data)}` : ''}{castell.hora ? ` · ${castell.hora}` : ''}</div>
        <div className="row between">
          <h1>{castell.nom} <span className="muted" style={{ fontWeight: 400, fontSize: '1rem' }}>{castell.descripcio}</span></h1>
          <div className="row" style={{ gap: '.4rem' }}>
            <button className="btn sm ghost no-imprimir" onClick={() => window.print()} title="Imprimeix la pinya o desa-la en PDF (tria «Desa com a PDF» a la finestra d'impressió)">🖨 Imprimeix</button>
            <Pill type={nAssigned === ocupables.length ? 'ok' : 'warn'}>{nAssigned}/{ocupables.length} posicions</Pill>
          </div>
        </div>
        {castell.hora && <div className="small muted">⏰ Prova a les <b>{castell.hora}</b>{castell.neta ? ' · prova neta (de segons amunt)' : ''}</div>}
        {castell.publicat === 0 && !isTram && (
          <div className="alert warn row between" style={{ marginTop: '.5rem' }}>
            <span><b>Esborrany:</b> els castellers encara no veuen aquesta pinya. En publicar-la s'avisa qui hi és col·locat.</span>
            {editable && <button className="btn sm" onClick={publica}>Publica la pinya</button>}
          </div>
        )}
        {mine && <div className="alert ok">📍 La teva posició: <b>{mine.nom}</b></div>}
        {editable && (avisos.length > 0 || castell.desfer) && (
          <div className="alert warn avisos-imp">
            <div className="row between">
              <b>{avisos.length ? `⚠ ${avisos.length} ${avisos.length === 1 ? 'forat' : 'forats'} de la importació` : `Importat de ${castell.desfer.origen}`}</b>
              {castell.desfer && <button className="btn sm ghost" onClick={desfesImportacio}>↶ Desfés la importació</button>}
            </div>
            {avisos.map((a) => { const p = posicions.find((q) => q.id === a.position_id); if (!p) return null; return (
              <div key={a.position_id} className="avis-imp">
                <span className="grow"><b>{p.nom}</b>: previst <b>{a.membre}</b> <span className="muted">— {a.text}{a.origen ? ` · de ${a.origen}` : ''}</span></span>
                {a.motiu === 'ja_assignat' && <button className="btn sm secondary" onClick={() => mouAqui(a)} title="La treu de la casella on és ara (que quedarà buida) i la posa aquí">Mou-la aquí</button>}
                {a.motiu === 'no_ve' && <button className="btn sm secondary" onClick={() => assign(a.position_id, a.member_id)}>Posa-la igualment</button>}
                <button className="btn sm ghost" onClick={() => tria(p)}>Tria algú</button>
                <button className="btn sm ghost" onClick={() => descarta(a)} title="Treu l'avís i deixa la casella buida">Descarta</button>
              </div>); })}
          </div>
        )}
        {lesionats.length > 0 && <div className="alert warn">🩹 <b>{lesionats.length === 1 ? 'Una persona col·locada té' : `${lesionats.length} persones col·locades tenen`} una lesió o baixa temporal:</b> {lesionats.map((p) => `${p.member_nom} (${p.nom})`).join(' · ')}</div>}
        {conflictes.length > 0 && <div className="alert warn"><b>{conflictes.length} {conflictes.length === 1 ? 'persona col·locada no hi serà' : 'persones col·locades no hi seran'}{castell.hora ? ` a les ${castell.hora}` : ''}:</b> {conflictes.map((k) => `${k.nom} (${k.posicio}: ${k.text})`).join(' · ')}</div>}
      </div>

      {editable && (
        <div className="row">
          <button className={`chip ${!moveMode ? 'active' : ''}`} onClick={() => setMoveMode(false)}>Assignar</button>
          <button className={`chip ${moveMode ? 'active' : ''}`} onClick={() => setMoveMode(true)}>Moure posicions</button>
          <button className="chip" onClick={() => setAddPos({ nom: '', tipus: tab === 'folre' ? 'folre' : tab === 'manilles' ? 'manilles' : tab === 'puntals' ? 'puntal' : 'mans', rengla: '', x: 50, y: 85 })}>+ Posició</button>
          <button className="chip" onClick={() => setShowNames(!showNames)}>{showNames ? 'Veure posicions' : 'Veure noms'}</button>
          <button className="chip" onClick={() => setImportar(true)} title="Porta el tronc, la canalla i/o la pinya d'una altra prova, d'un altre dia, d'un castell objectiu o del catàleg de troncs">⇪ Importa</button>
          <button className="chip" onClick={desfes} disabled={!hist.length} title="Desfà l'últim canvi (Ctrl+Z)">↶ Desfés</button>
          <button className="chip" onClick={() => setBuidar(true)} style={{ color: 'var(--bad)' }}>Buida…</button>
          {!isTram && <button className="chip" onClick={notifyAll}>🔔 Avisar a tots</button>}
        </div>
      )}

      {armat && <div className="armat-bar"><span>👆 Toca la casella on vols {armat.fromPos ? 'moure' : 'col·locar'} <b>{armat.nom}</b>{marcats?.size ? ' (en groc, les que encaixen amb la seva posició habitual)' : ''}</span><button className="btn sm ghost" onClick={() => setArmat(null)}>Cancel·la</button></div>}

      {(() => {
        const pendentsPanel = editable && !moveMode && (
          <div className="pendents">
            <div className="row between"><b className="small">Per col·locar <span className="muted">({pendents.length})</span></b></div>
            <input placeholder="Cerca…" value={pq} onChange={(e) => setPq(e.target.value)} />
            <div className="pendents-llista">
              {pendents.map((m) => { const [st, tx] = isTram ? ['ok', ''] : dispoDe(m.id); return (
                <div key={m.id} className={`pendent ${armat?.memberId === m.id && !armat.fromPos ? 'actiu' : ''} ${lesionat(m) ? 'lesionat' : ''}`} draggable onDragStart={(e) => { e.dataTransfer.setData(DRAG_MEMBRE, m.id); e.dataTransfer.effectAllowed = 'move'; }}
                  onClick={() => setArmat(armat?.memberId === m.id ? null : { memberId: m.id, nom: m.nom_mostrar })} title="Arrossega-la a una casella, o toca-la i després toca la casella">
                  <div className="grow" style={{ minWidth: 0 }}><div className="title">{m.nom_mostrar}</div><div className="tiny muted">{[habituals(m).join(', '), espatlla(m) && `${espatlla(m)} cm`].filter(Boolean).join(' · ') || 'sense posició habitual'}</div></div>
                  <LesioPill m={m} curt />
                  {st !== 'ok' || (tx && tx !== 've') ? <Pill type={st === 'no' ? 'bad' : st === 'sense' ? '' : 'warn'}>{tx}</Pill> : null}
                </div>); })}
              {pendents.length === 0 && <div className="tiny muted">{pq ? 'Ningú coincideix.' : 'Tothom qui ve ja està col·locat 🎉'}</div>}
            </div>
          </div>
        );
        const capcalera = (pestanyesVisibles) => (
          <>
            <div className="row between mb" style={{ gap: '.3rem' }}>
              <div className="row" style={{ gap: '.3rem' }}>{pestanyesVisibles && pestanyes.length > 2 && pestanyes.map(([k, l]) => <button key={k} className={`chip ${tab === k ? 'active' : ''}`} onClick={() => setTab(k)}>{l}</button>)}</div>
              <div className="row" style={{ gap: '.3rem' }}>
                {fsc && editable && <button className="chip" onClick={desfes} disabled={!hist.length} title="Ctrl+Z">↶ Desfés</button>}
                <button className="chip" onClick={() => setFsc(!fsc)}>{fsc ? '✕ Surt' : '⛶ Pantalla completa'}</button>
              </div>
            </div>
            {fsc && armat && <div className="armat-bar"><span>👆 <b>{armat.nom}</b>: toca la casella</span><button className="btn sm ghost" onClick={() => setArmat(null)}>Cancel·la</button></div>}
          </>
        );
        const taulaTronc = !castell.tronc_ocult && <>
          <div className="row" style={{ marginBottom: '-.25rem' }}>
            <button className={`chip ${mode === 'complet' ? 'active' : ''}`} onClick={() => setMode('complet')}>Castell complet</button>
            <button className={`chip ${mode === 'neta' ? 'active' : ''}`} onClick={() => setMode('neta')}>Prova neta (de segons amunt)</button>
          </div>
          <TroncTable posicions={posicions} sel={sel} setSel={tria} userId={user.id} mode={mode} falques={falques} falquesCm={settings.data?.falques_cm || [2, 4, 6]} onFalques={editable ? setFalques : null}
            marcats={marcats} forats={editable ? forats : null} onDropMembre={editable ? deixaAnar : null} onDropPosicio={editable ? (p, from) => intercanvia(from, p.id) : null} />
        </>;
        if (!tePinya) {
          // prova neta o només de tronc: la taula del tronc fa de tauler (amb la llista de pendents i pantalla completa)
          if (!editable) return taulaTronc;
          return (
            <div className={`card pinya-card ${fsc ? 'pantalla-completa' : ''}`}>
              {capcalera(false)}
              <div className="pinya-assigna"><div className="stack" style={{ minWidth: 0 }}>{taulaTronc}</div>{pendentsPanel}</div>
            </div>
          );
        }
        return <>
          <div className={`card pinya-card ${fsc ? 'pantalla-completa' : ''}`}>
            {capcalera(true)}
            <div className={editable && !moveMode ? 'pinya-assigna' : ''}>
              <PinyaDiagram posicions={posicions} tab={tab} selectedIds={sel ? new Set([sel.id]) : null} onSelect={(p) => !moveMode && p.grup !== 'referencia' && tria(p)} showNames={showNames} userId={user.id}
                draggable={moveMode && editable} onMove={onMove} onMoveEnd={onMoveEnd} marcats={marcats} forats={editable ? forats : null}
                arrossegaPersones={editable && !moveMode} onDropMembre={editable && !moveMode ? deixaAnar : null} onDropPosicio={editable && !moveMode ? (p, from) => intercanvia(from, p.id) : null}
                hint={`${moveMode ? 'Arrossega les posicions per reorganitzar la pinya' : editable ? 'Toca una posició per triar qui hi va, arrossega una persona de la llista o d\'una casella a una altra (intercanvia) · Ctrl+Z desfà' : 'Toca una posició per veure qui hi va'} · el número és l'alçada fins a l'espatlla en cm (* = aproximada)`} />
              {pendentsPanel}
            </div>
          </div>
          {taulaTronc}
        </>;
      })()}
      {castell.tronc_ocult && !tePinya && <div className="card empty">Aquesta prova és només de tronc. La tècnica avisa a cadascú de la seva posició.</div>}
      {canta.length > 0 && (
        <div className="card">
          <h3>🎤 Qui canta</h3>
          <div className="list">
            {canta.map((p) => (
              <div key={p.id} className={`list-item ${sel?.id === p.id ? 'sel' : ''}`} onClick={() => tria(p)} style={{ cursor: 'pointer' }}>
                {p.member_id ? <Avatar name={p.member_nom} /> : <span className="muted">🎤</span>}
                <div className="grow"><div className="title">{p.member_nom || <span className="muted">— lliure —</span>}</div><div className="tiny muted">{p.nom}</div></div>
                {p.member_id === user.id && <Pill type="primary">tu</Pill>}
              </div>
            ))}
          </div>
        </div>
      )}

      {sel && (
        <Modal title={sel.nom} onClose={() => setSel(null)}>
          {sel.member_id && <div className="list-item"><Avatar name={sel.member_nom} /><div className="grow"><b>{sel.member_nom}</b><div className="tiny muted">{mesures(sel) || 'sense mides'}</div>{sel.disponibilitat && sel.disponibilitat !== 'ok' && <Pill type={sel.disponibilitat === 'no' ? 'bad' : sel.disponibilitat === 'sense' ? '' : 'warn'}>{sel.disponibilitat_text}</Pill>}</div>
            {editable && <button className="btn sm secondary" onClick={() => { setArmat({ memberId: sel.member_id, nom: sel.member_nom, fromPos: sel.id }); setSel(null); }} title="Toca després una altra casella per moure-hi aquesta persona o intercanviar-la">⇄ Mou</button>}
            {editable && <button className="btn sm ghost" onClick={() => assign(sel.id, null)}>Treu</button>}</div>}
          {editable && (() => { const sg = suggeriments(sel); return sg.length ? (
            <div className="mt">
              <div className="tiny muted">Suggeriments{sg[0].objectiu ? ` · el pis fa ~${sg[0].objectiu} cm` : ''}</div>
              <div className="row mt" style={{ gap: '.3rem' }}>{sg.map(({ m, dif }) => <button key={m.id} className="chip suggeriment" onClick={() => assign(sel.id, m.id)}>{m.nom_mostrar}{espatlla(m) ? <span className="tiny muted"> {espatlla(m)}{dif !== null ? ` (${dif > 0 ? '+' : ''}${dif})` : ''}</span> : null}</button>)}</div>
            </div>) : null; })()}
          {!sel.member_id && !editable && <p className="muted">Posició lliure.</p>}
          {editable && (
            <div className="mt">
              <div className="row between mb">
                <input placeholder="Cerca casteller…" value={filter} onChange={(e) => setFilter(e.target.value)} autoFocus style={{ flex: 1, padding: '.5rem', border: '1px solid var(--line)', borderRadius: 10 }} />
              </div>
              {!isTram && <label className="check"><input type="checkbox" checked={onlyConfirmed} onChange={(e) => setOnlyConfirmed(e.target.checked)} /> Només qui ha confirmat ({confirmed.size})</label>}
              {!isTram && castell.publicat !== 0 && <label className="check"><input type="checkbox" checked={notificar} onChange={(e) => setNotificar(e.target.checked)} /> Avisar el casteller de la seva posició</label>}
              {!isTram && castell.publicat === 0 && <div className="tiny muted">Pinya en esborrany: els avisos s'enviaran quan la publiquis.</div>}
              <div className="picker list">
                {list.map((m) => (
                  <div key={m.id} className="list-item" onClick={() => assign(sel.id, m.id)}>
                    <Avatar name={m.nom_mostrar} />
                    <div className="grow"><div className="title">{m.nom_mostrar}</div><div className="tiny muted">{[m.posicio_tronc, ...(m.posicions_pinya || [])].filter(Boolean).join(', ')}{mesures(m) ? ` · ${mesures(m)}` : ''}</div></div>
                    {!isTram && (() => { const [st, tx] = dispoDe(m.id); return st === 'ok' && tx === 've' ? null : <Pill type={st === 'no' ? 'bad' : st === 'sense' ? '' : 'warn'}>{tx}</Pill>; })()}
                    <LesioPill m={m} />
                    {assignedIds.has(m.id) && <Pill>ja col·locat</Pill>}
                  </div>
                ))}
                {list.length === 0 && <div className="empty">Ningú coincideix.</div>}
              </div>
              <div className="row mt"><button className="btn sm ghost" onClick={() => renamePos(sel)}>Canvia el nom</button><button className="btn sm ghost" style={{ color: 'var(--bad)' }} onClick={() => removePos(sel)}>Elimina la posició</button></div>
            </div>
          )}
        </Modal>
      )}

      {buidar && (
        <Modal title="Buidar posicions" onClose={() => setBuidar(false)}>
          <p className="small muted">Treu la gent de les posicions; les caselles es mantenen.</p>
          <div className="stack" style={{ gap: '.4rem' }}>
            <button className="btn secondary block" onClick={() => buida('pinya')}>Buida la pinya ({posicions.filter((q) => q.member_id && !esTronc(q)).length})</button>
            <button className="btn secondary block" onClick={() => buida('tronc')}>Buida el tronc i el pom ({posicions.filter((q) => q.member_id && esTronc(q)).length})</button>
            <button className="btn danger block" onClick={() => { if (confirm('Treure tothom d\'aquest castell?')) buida('tot'); }}>Buida-ho tot ({posicions.filter((q) => q.member_id).length})</button>
          </div>
        </Modal>
      )}
      {importar && <ImportaProva id={id} castell={castell} isTram={isTram} dataActivitat={ev.data?.data} onClose={() => setImportar(false)}
        onFet={(r) => { c.setData(r.castell); setHist([]); setImportar(false); toast(`${r.resum.colocats} col·locats${r.resum.forats.length ? ` · ${r.resum.forats.length} forats (mira els avisos)` : ''}`); }} />}
      {addPos && (
        <Modal title="Nova posició" onClose={() => setAddPos(null)}>
          <Select label="Tipus" value={addPos.tipus} onChange={(e) => setAddPos({ ...addPos, tipus: e.target.value })} options={[...TIPUS_PINYA, 'tronc', 'canalla', 'canta', 'referencia'].map((k) => { const t = TIPUS_POSICIO.find((x) => x[0] === k); return [k, t[1]]; })} />
          <Input label="Nom" value={addPos.nom} onChange={(e) => setAddPos({ ...addPos, nom: e.target.value })} placeholder={addPos.tipus === 'referencia' ? 'Escenari' : addPos.tipus === 'canta' ? 'Canta 1' : 'Terceres mans 2'} autoFocus />
          {addPos.tipus === 'tronc' && <Input label="Pis (1 = baixos)" type="number" value={addPos.nivell || ''} onChange={(e) => setAddPos({ ...addPos, nivell: Number(e.target.value) || 0 })} />}
          <button className="btn block" onClick={createPos} disabled={!addPos.nom.trim()}>Afegeix</button>
        </Modal>
      )}
    </div>
  );
}

const PARTS_IMPORT = [['tronc', 'Tronc', 'baixos, segons, terços… i qui canta'], ['canalla', 'Canalla', 'dosos, acotxador i enxaneta'], ['pinya', 'Pinya', 'pinya, folre, manilles i puntals']];
const desplaca = (d, dies) => { const x = new Date(`${d || todayStr()}T12:00:00`); x.setDate(x.getDate() + dies); return x.toISOString().slice(0, 10); };

/**
 * Importar gent a aquesta prova: d'una altra prova (aquesta activitat, un altre dia o un castell objectiu) o del catàleg de troncs.
 * Es tria què s'importa (tronc, canalla, pinya) i abans de confirmar es veu què passarà. El que ja està pintat no es toca.
 */
function ImportaProva({ id, castell, isTram, dataActivitat, onClose, onFet }) {
  const toast = useToast();
  const [opcions, setOpcions] = useState(null);
  const [origen, setOrigen] = useState('');
  const [parts, setParts] = useState(['tronc', 'canalla', 'pinya']);
  const [previ, setPrevi] = useState(null);
  const [ocupat, setOcupat] = useState(false);
  useEffect(() => {
    let viu = true;
    (async () => {
      const ref = dataActivitat || todayStr();
      const [propis, trams, cataleg, evs] = await Promise.all([
        api.get(`/esdeveniments/${id}/castells`).catch(() => []),
        api.get('/trams').catch(() => []),
        api.get('/troncs').catch(() => []),
        api.get(`/esdeveniments?from=${desplaca(ref, -400)}&to=${desplaca(ref, 90)}`).catch(() => []),
      ]);
      const ops = [];
      const base = castell.nom.toLowerCase();
      // la darrera vegada que es va fer aquest castell (abans d'aquesta activitat)
      const altres = evs.filter((e) => String(e.id) !== String(id) && !e.cancelat && (e.castells || []).length).sort((a, b) => b.data.localeCompare(a.data));
      const darrera = altres.find((e) => e.data <= ref && e.castells.some((x) => x.nom.toLowerCase() === base));
      if (darrera) { const x = darrera.castells.find((k) => k.nom.toLowerCase() === base); ops.push({ key: `c:${x.id}`, tipus: 'castell', id: x.id, grup: 'Suggerit', nom: `La darrera vegada: ${x.nom} · ${darrera.titol} (${fmtShort(darrera.data)})` }); }
      for (const x of propis.filter((k) => k.id !== castell.id && k.posicions.some((q) => q.member_id))) ops.push({ key: `c:${x.id}`, tipus: 'castell', id: x.id, grup: isTram ? 'Aquests castells objectiu' : 'Aquesta activitat', nom: `${x.nom}${x.hora ? ` · ${x.hora}` : ''} — ${x.posicions.filter((q) => q.member_id).length} persones` });
      for (const t of cataleg.filter((k) => k.posicions.some((q) => q.member_id))) ops.push({ key: `t:${t.id}`, tipus: 'cataleg', id: t.id, grup: 'Catàleg de troncs', nom: `${t.nom}${t.nom.toLowerCase().includes(t.castell) ? '' : ` (${t.castell})`}${t.grup ? ` · ${t.grup}` : ''} — ${t.posicions.filter((q) => q.member_id).length} persones` });
      for (const t of trams) for (const x of t.castells.filter((k) => k.assignats > 0 && k.id !== castell.id && !propis.some((p) => p.id === k.id))) ops.push({ key: `c:${x.id}`, tipus: 'castell', id: x.id, grup: 'Castells objectiu', nom: `${x.nom} · ${t.nom} — ${x.assignats} persones` });
      for (const e of altres) for (const x of e.castells) if (!ops.some((o) => o.key === `c:${x.id}`)) ops.push({ key: `c:${x.id}`, tipus: 'castell', id: x.id, grup: 'Altres dies', nom: `${fmtShort(e.data)} · ${e.titol} · ${x.nom}${x.hora ? ` ${x.hora}` : ''}` });
      // primer, les opcions del mateix castell
      const mateix = (o) => (o.grup === 'Suggerit' ? 0 : o.nom.toLowerCase().includes(base) ? 1 : 2);
      const ordre = ['Suggerit', 'Aquesta activitat', 'Aquests castells objectiu', 'Catàleg de troncs', 'Castells objectiu', 'Altres dies'];
      ops.sort((a, b) => ordre.indexOf(a.grup) - ordre.indexOf(b.grup) || (a.grup === 'Altres dies' ? 0 : mateix(a) - mateix(b)));
      if (!viu) return;
      setOpcions(ops);
      const primer = ops.find((o) => mateix(o) < 2) || ops[0];
      if (primer) { setOrigen(primer.key); if (primer.tipus === 'cataleg') setParts(['tronc']); }
    })();
    return () => { viu = false; };
  }, [id, castell.id]);
  const o = opcions?.find((x) => x.key === origen);
  const partsEfectives = o?.tipus === 'cataleg' ? parts.filter((p) => p === 'tronc') : parts;
  const cos = o && { origen: { tipus: o.tipus, id: o.id }, parts: partsEfectives };
  // previsualització: què passaria (sense desar)
  useEffect(() => {
    if (!cos || !partsEfectives.length) { setPrevi(null); return undefined; }
    let viu = true; setPrevi('…');
    api.post(`/esdeveniments/${id}/castells/${castell.id}/importa`, { ...cos, simula: true }).then((r) => viu && setPrevi(r.resum)).catch((e) => viu && setPrevi({ error: e.message }));
    return () => { viu = false; };
  }, [origen, partsEfectives.join()]);
  const fes = async () => {
    setOcupat(true);
    try { onFet(await api.post(`/esdeveniments/${id}/castells/${castell.id}/importa`, cos)); } catch (e) { toast(e.message); setOcupat(false); }
  };
  const grups = opcions ? [...new Set(opcions.map((x) => x.grup))] : [];
  return (
    <Modal title={`Importa al ${castell.nom}`} onClose={onClose}>
      {!opcions ? <Spinner /> : opcions.length === 0 ? <p className="muted">No hi ha cap altra prova, castell objectiu ni tronc del catàleg d'on importar.</p> : <>
        <div className="field"><label>D'on</label>
          <select value={origen} onChange={(e) => { setOrigen(e.target.value); const n = opcions.find((x) => x.key === e.target.value); if (n?.tipus === 'cataleg') setParts(['tronc']); }}>
            {grups.map((g) => <optgroup key={g} label={g}>{opcions.filter((x) => x.grup === g).map((x) => <option key={x.key} value={x.key}>{x.nom}</option>)}</optgroup>)}
          </select>
        </div>
        <div className="field"><label>Què</label>
          <div className="row" style={{ gap: '.4rem' }}>
            {PARTS_IMPORT.map(([k, l, d]) => { const no = o?.tipus === 'cataleg' && k !== 'tronc'; return (
              <label key={k} className={`chip ${partsEfectives.includes(k) ? 'active' : ''}`} title={no ? 'El catàleg només té troncs' : d} style={{ opacity: no ? .45 : 1 }}>
                <input type="checkbox" hidden disabled={no} checked={partsEfectives.includes(k)} onChange={(e) => setParts(e.target.checked ? [...parts, k] : parts.filter((x) => x !== k))} />{partsEfectives.includes(k) ? '✓ ' : ''}{l}
              </label>); })}
          </div>
        </div>
        <ResumImportacio resum={previ} previ />
        <p className="tiny muted">El que ja està pintat mana: no se sobreescriu cap casella ni es mou ningú que ja sigui en aquest castell. Si la persona prevista ja hi és en un altre lloc, o ha dit que no ve, la casella queda buida amb un avís. Es pot desfer.</p>
        <button className="btn block" onClick={fes} disabled={ocupat || !partsEfectives.length || !previ || previ === '…' || previ.error}>{ocupat ? 'Important…' : 'Importa'}</button>
      </>}
    </Modal>
  );
}

/** Resum d'una importació (o de la previsualització) */
export function ResumImportacio({ resum, previ = false }) {
  if (!resum) return null;
  if (resum === '…') return <div className="tiny muted">Calculant…</div>;
  if (resum.error) return <Alert type="error">{resum.error}</Alert>;
  const r = resum;
  const res = !r.colocats && !r.forats.length && !r.ocupades.length && !r.sense_placa.length && !r.baixes.length;
  return (
    <div className="resum-imp small">
      {res ? <div className="muted">{r.ja_hi_eren ? `Tothom ja hi és (${r.ja_hi_eren}).` : 'L\'origen no té ningú a les parts triades.'}</div> : <>
        <div><b>✓ {r.colocats}</b> {previ ? (r.colocats === 1 ? 'persona es col·locarà' : 'persones es col·locaran') : (r.colocats === 1 ? 'persona col·locada' : 'persones col·locades')}{r.ja_hi_eren ? <span className="muted"> · {r.ja_hi_eren} ja hi eren</span> : null}</div>
        {r.forats.length > 0 && <div className="mt-xs"><b style={{ color: 'var(--warn)' }}>⚠ {r.forats.length} {r.forats.length === 1 ? 'forat' : 'forats'}</b>{r.forats.map((f, i) => <div key={i} className="tiny">· {f.posicio}: {f.membre} — {f.text}</div>)}</div>}
        {r.ocupades.length > 0 && <div className="mt-xs"><b>{r.ocupades.length} {r.ocupades.length === 1 ? 'casella ja ocupada' : 'caselles ja ocupades'}</b> <span className="tiny muted">(es mantenen)</span>{r.ocupades.map((f, i) => <div key={i} className="tiny">· {f.posicio}: es queda {f.actual} (hi anava {f.previst})</div>)}</div>}
        {r.sense_placa.length > 0 && <div className="mt-xs"><b>{r.sense_placa.length} sense casella equivalent</b>{r.sense_placa.map((f, i) => <div key={i} className="tiny">· {f.posicio} ({f.membre})</div>)}</div>}
        {r.baixes.length > 0 && <div className="mt-xs tiny muted">{r.baixes.length} {r.baixes.length === 1 ? 'persona ja no és membre' : 'persones ja no són membres'} i no s'han col·locat.</div>}
      </>}
    </div>
  );
}

/**
 * Taula del tronc: un pis per fila, una rengla per columna, amb l'alçada acumulada fins a l'espatlla de cada pis.
 * mode 'complet' compta des dels baixos; 'neta' (prova neta) comença als segons, que van a terra.
 * falques: { rengla: [cm, cm] } sota la primera persona de cada rengla; falquesCm: mides disponibles.
 */
export function TroncTable({ posicions, sel, setSel, userId, mode = 'complet', falques = {}, falquesCm = [], onFalques, marcats, forats, onDropMembre, onDropPosicio, compacte = false }) {
  // cell() és una funció (no un component) perquè les cel·les no es tornin a muntar a cada render;
  // el destí d'arrossegar es marca a l'element (classList) per no re-renderitzar durant l'arrossegament
  const acceptaDrop = !!(onDropMembre || onDropPosicio);
  const raw = posicions.filter((p) => ['baixos', 'tronc', 'canalla'].includes(p.grup));
  if (!raw.length) return null;
  const maxTronc = Math.max(0, ...raw.filter((p) => p.grup !== 'canalla').map((p) => nivellDe(p, 0)));
  const tronc = raw.map((p) => ({ ...p, nivell: nivellDe(p, maxTronc) }));
  const rengles = [...new Set(tronc.filter((p) => p.grup !== 'canalla').map((p) => p.rengla))];
  const nivells = [...new Set(tronc.map((p) => p.nivell || 0))].sort((a, b) => a - b).filter((n) => mode !== 'neta' || n !== 1);
  const falcaTotal = (r) => (falques[r] || []).reduce((a, b) => a + b, 0);
  const acum = {};
  for (const r of rengles) {
    let sum = falcaTotal(r), complet = true;
    acum[r] = {};
    for (const n of nivells) {
      const p = tronc.find((q) => q.rengla === r && (q.nivell || 0) === n && q.grup !== 'canalla');
      if (!p) continue;
      const h = alcadaUtil(p);
      if (h) sum += h.v; else complet = false;
      acum[r][n] = { sum, complet, h };
    }
  }
  // Suggeriment: quantes falques caldrien perquè totes les rengles arribin a la més alta (al pis més alt complet)
  const topLevel = [...nivells].reverse().find((n) => rengles.every((r) => acum[r][n]?.complet));
  const tops = topLevel ? Object.fromEntries(rengles.map((r) => [r, acum[r][topLevel].sum])) : null;
  const maxTop = tops ? Math.max(...Object.values(tops)) : 0;
  const cell = (p, extra = null) => {
    const h = alcadaUtil(p);
    return (
      <div key={p.id} className={`cell ${sel?.id === p.id ? 'sel' : ''} ${p.member_id === userId ? 'me' : ''} ${marcats?.has(p.id) ? 'marcat' : ''} ${!p.member_id && forats?.has(p.id) ? 'forat' : ''} ${p.lesio ? 'lesio' : ''}`} onClick={() => setSel?.(p)} title={!p.member_id && forats?.has(p.id) ? `${p.nom} · ⚠ ${forats.get(p.id)}` : `${p.nom}${p.lesio ? ' · 🩹 lesió o baixa temporal' : ''}`}
        draggable={acceptaDrop && !!p.member_id} onDragStart={acceptaDrop && p.member_id ? (e) => { e.dataTransfer.setData(DRAG_POSICIO, p.id); e.dataTransfer.effectAllowed = 'move'; } : undefined}
        onDragOver={acceptaDrop ? (e) => { const t = e.dataTransfer.types; if (t.includes(DRAG_MEMBRE) || t.includes(DRAG_POSICIO)) { e.preventDefault(); e.currentTarget.classList.add('drop'); } } : undefined}
        onDragLeave={acceptaDrop ? (e) => e.currentTarget.classList.remove('drop') : undefined}
        onDrop={acceptaDrop ? (e) => { e.preventDefault(); e.currentTarget.classList.remove('drop'); const from = e.dataTransfer.getData(DRAG_POSICIO), mem = e.dataTransfer.getData(DRAG_MEMBRE); if (from && from !== p.id) onDropPosicio?.(p, from); else if (mem) onDropMembre?.(p, mem); } : undefined}>
        <div className={`who ${p.member_id ? '' : 'free'}`}>{p.member_nom || (p.member_id === undefined ? p.nom : compacte ? '—' : '— lliure —')}</div>
        {h && <div className="tiny">{h.v}{h.aprox ? '*' : ''}{compacte ? '' : ' cm'}</div>}
        {extra}
      </div>
    );
  };
  const rows = [...nivells].reverse().map((n) => {
    const canalla = tronc.filter((p) => p.grup === 'canalla' && (p.nivell || 0) === n);
    const perRengla = rengles.map((r) => tronc.find((q) => q.rengla === r && (q.nivell || 0) === n && q.grup !== 'canalla'));
    const nomNivell = perRengla.find(Boolean)?.nom.replace(/ .*/, '') || canalla[0]?.nom || '';
    const vals = rengles.map((r) => acum[r][n]).filter((a) => a && a.complet).map((a) => a.sum);
    const diff = vals.length > 1 ? Math.max(...vals) - Math.min(...vals) : null;
    const nomesCanalla = canalla.length > 0 && !perRengla.some(Boolean);
    return (
      <tr key={n}>
        <td className="lvl">{nomesCanalla ? (canalla[0].nom.startsWith('Dos') ? 'Dosos' : canalla[0].nom.replace(/ .*/, '')) : nomNivell}</td>
        {nomesCanalla
          ? <td colSpan={rengles.length}><div className="row" style={{ justifyContent: 'center' }}>{canalla.map((p) => cell(p))}</div></td>
          : rengles.map((r, i) => {
            const p = perRengla[i];
            if (!p) return <td key={r} />;
            const a = acum[r][n];
            return <td key={r}>{cell(p, a?.h ? <div className="acum">{compacte ? 'Σ' : 'acum.'} {a.sum}{a.complet ? '' : '*'}</div> : null)}</td>;
          })}
        <td>{diff !== null && <span className={`diff ${diff > 10 ? 'bad' : diff > 5 ? 'warn' : ''}`}>{diff} cm</span>}{canalla.length > 0 && !nomesCanalla && <div className="row" style={{ justifyContent: 'center' }}>{canalla.map((p) => cell(p))}</div>}</td>
      </tr>
    );
  });
  const falcaRow = (onFalques || Object.keys(falques).length > 0) && (
    <tr className="falques-row">
      <td className="lvl">Falques</td>
      {rengles.map((r) => (
        <td key={r}>
          <div className="row" style={{ justifyContent: 'center', gap: '.25rem' }}>
            {(falques[r] || []).map((cm, i) => <span key={i} className="pill warn" style={{ cursor: onFalques ? 'pointer' : 'default' }} title={onFalques ? 'Treu la falca' : ''} onClick={() => onFalques?.(r, (falques[r] || []).filter((_, j) => j !== i))}>{cm}{compacte ? '' : ' cm'}{onFalques ? ' ✕' : ''}</span>)}
            {onFalques && falquesCm.length > 0 && <select className="falca-sel" value="" title="Afegeix una falca" onChange={(e) => e.target.value && onFalques(r, [...(falques[r] || []), Number(e.target.value)])}><option value="">{compacte ? '+' : '+ falca'}</option>{falquesCm.map((cm) => <option key={cm} value={cm}>{cm} cm</option>)}</select>}
          </div>
          {!compacte && falcaTotal(r) > 0 && <div className="acum">total {falcaTotal(r)} cm</div>}
          {tops && maxTop - tops[r] > 0 && <div className="tiny" style={{ color: 'var(--warn)' }} title={`Falten ${maxTop - tops[r]} cm per igualar la rengla més alta`}>{compacte ? `−${maxTop - tops[r]}` : `falten ${maxTop - tops[r]} cm`}</div>}
        </td>
      ))}
      <td />
    </tr>
  );
  const capRengla = (r) => (r === 'única' ? 'Pilar' : r === 'pilar' ? (compacte ? 'P' : 'Pilar central') : r === 'agulla' ? (compacte ? 'Ag' : 'Agulla') : compacte ? r.slice(0, 3) : `Rengla ${r}`);
  if (compacte) {
    return (
      <table className="tronc-tbl compacte">
        <thead><tr><th />{rengles.map((r) => <th key={r}>{capRengla(r)}</th>)}<th>Dif.</th></tr></thead>
        <tbody>{rows}{falcaRow}</tbody>
      </table>
    );
  }
  return (
    <div className="card tbl-wrap">
      <h3>Tronc i pom de dalt{mode === 'neta' ? ' · prova neta' : ''}</h3>
      <p className="tiny muted">Cada cel·la mostra l'alçada fins a l'espatlla del casteller i l'acumulada des del terra{mode === 'neta' ? ' (els segons van a terra; els baixos no compten)' : ''}, falques incloses. L'última columna és la diferència entre rengles en aquell pis (taronja a partir de 5 cm, vermell a partir de 10). * = alçada aproximada.</p>
      <table className="tronc-tbl">
        <thead><tr><th>Pis</th>{rengles.map((r) => <th key={r}>{capRengla(r)}</th>)}<th>Dif.</th></tr></thead>
        <tbody>{rows}{falcaRow}</tbody>
      </table>
      {onFalques && <div className="tiny muted mt">Les falques van sota {mode === 'neta' ? 'els segons' : 'els baixos'} de la rengla. «Falten X cm» indica quant li falta a la rengla per igualar la més alta al pis més alt complet. Les mides es defineixen a Configuració.</div>}
    </div>
  );
}
