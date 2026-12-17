import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, todayStr, fmtShort, TIPUS } from '../api.js';
import { useAuth, canManagePinyes } from '../App.jsx';
import { Spinner, Alert, useLoad, Modal, Input, Avatar, Pill, useToast } from '../components/ui.jsx';
import { DRAG_MEMBRE } from '../components/PinyaDiagram.jsx';
import { TroncTable, ResumImportacio } from './Pinya.jsx';
import { lesionat, LesioPill } from '../components/Tecnica.jsx';

const DRAG_TRONC = 'application/x-colla-tronc';
const NOM_NIVELL = { 1: 'baix', 2: 'segon', 3: 'terç', 4: 'quart', 5: 'quint' };
const espatlla = (m) => m?.alcada_espatlla_cm || (m?.alcada_cm ? Math.round(m.alcada_cm * 0.82) : null);
const sumaDies = (d, n) => { const x = new Date(`${d}T12:00:00`); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };

/**
 * Catàleg de troncs: tauler a pantalla completa amb tots els troncs que la colla pot portar a plaça.
 * Sense activitats, sense pom ni pinya. Es col·loca la gent arrossegant (o tocant la persona i després la casella),
 * es desfà amb Ctrl+Z i cada tronc es pot importar a la prova que es vulgui.
 */
export default function TroncsPage() {
  const { user } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  const llista = useLoad(() => api.get('/troncs'));
  const members = useLoad(() => api.get('/membres'));
  const settings = useLoad(() => api.get('/admin/settings').then((r) => r.settings).catch(() => ({})));
  const [troncs, setTroncs] = useState(null);
  const [q, setQ] = useState('');
  const [grup, setGrup] = useState('');
  const [mq, setMq] = useState('');
  const [armat, setArmat] = useState(null);
  const [picker, setPicker] = useState(null); // { troncId, posId }
  const [fq, setFq] = useState('');
  const [nou, setNou] = useState(null);
  const [importa, setImporta] = useState(null);
  const [fsc, setFsc] = useState(() => { try { return localStorage.getItem('troncs_fsc') === '1'; } catch { return false; } });
  const [panell, setPanell] = useState(true);
  const hist = useRef([]);
  const dragTronc = useRef(null);
  useEffect(() => { if (llista.data) setTroncs(llista.data); }, [llista.data]);
  const setFscP = (v) => { setFsc(v); try { localStorage.setItem('troncs_fsc', v ? '1' : '0'); } catch {} };

  const membres = useMemo(() => new Map((members.data || []).map((m) => [m.id, m])), [members.data]);
  // Quants troncs del catàleg té cada persona
  const usos = useMemo(() => { const u = new Map(); for (const t of troncs || []) for (const p of t.posicions) if (p.member_id) u.set(p.member_id, (u.get(p.member_id) || 0) + 1); return u; }, [troncs]);

  useEffect(() => {
    const h = (e) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
      if (!troncs || members.loading || !canManagePinyes(user)) return; // encara no s'ha carregat (les accions no existeixen)
      if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); desfes(); }
      if (e.key === 'Escape' && !document.querySelector('.modal')) { if (armat) setArmat(null); else if (fsc) setFscP(false); }
    };
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h);
  });

  if (!canManagePinyes(user)) return <Alert type="error">El catàleg de troncs és només per a la tècnica.</Alert>;
  if (!troncs || members.loading) return <Spinner />;

  // ── Desar amb desfer ──
  const guarda = async (t, abans) => {
    if (abans) hist.current = [...hist.current.slice(-60), abans];
    const actual = troncs.find((x) => x.id === t.id);
    setTroncs((l) => l.map((x) => (x.id === t.id ? t : x)));
    // només les caselles que han canviat: si una altra persona de la tècnica edita el mateix tronc, no se li esborren els canvis
    const canviades = t.posicions.filter((p) => (actual?.posicions.find((q) => q.id === p.id)?.member_id || null) !== (p.member_id || null));
    const cos = {};
    if (!actual || actual.nom !== t.nom) cos.nom = t.nom;
    if (!actual || actual.grup !== t.grup) cos.grup = t.grup;
    if (!actual || JSON.stringify(actual.falques || {}) !== JSON.stringify(t.falques || {})) cos.falques = t.falques;
    if (canviades.length) cos.posicions = canviades.map((p) => ({ id: p.id, member_id: p.member_id || null }));
    if (!Object.keys(cos).length) return;
    try { await api.put(`/troncs/${t.id}`, cos); }
    catch (e) { toast(e.message); llista.reload(); }
  };
  const desfes = async () => {
    const abans = hist.current.pop(); if (!abans) return toast('No hi ha res per desfer');
    await guarda(abans, null); toast('Desfet');
  };
  const troncDe = (posId) => troncs.find((t) => t.posicions.some((p) => p.id === posId));
  /** Col·loca una persona en una posició; si ja era en una altra del mateix tronc, intercanvien */
  const colloca = (t, posId, memberId) => {
    const desti = t.posicions.find((p) => p.id === posId); const anterior = desti.member_id || null;
    const posicions = t.posicions.map((p) => {
      if (p.id === posId) return { ...p, member_id: memberId };
      if (memberId && p.member_id === memberId) return { ...p, member_id: anterior };
      return p;
    });
    guarda({ ...t, posicions }, t);
  };
  const dropMembre = (p, memberId) => { const t = troncDe(p.id); if (t) colloca(t, p.id, memberId); };
  // Dins del mateix tronc s'intercanvien; entre troncs diferents, la persona es copia (es queda al tronc d'origen)
  const dropPosicio = (p, fromId) => {
    const tOrig = troncDe(fromId), tDest = troncDe(p.id); if (!tOrig || !tDest) return;
    const memberId = tOrig.posicions.find((x) => x.id === fromId)?.member_id; if (!memberId) return;
    if (tOrig.id === tDest.id) {
      const desti = tDest.posicions.find((x) => x.id === p.id);
      const posicions = tDest.posicions.map((x) => (x.id === p.id ? { ...x, member_id: memberId } : x.id === fromId ? { ...x, member_id: desti.member_id || null } : x));
      guarda({ ...tDest, posicions }, tDest);
    } else colloca(tDest, p.id, memberId);
  };
  const tria = (p) => {
    const t = troncDe(p.id); if (!t) return;
    if (armat) { colloca(t, p.id, armat.memberId); setArmat(null); return; }
    setFq(''); setPicker({ troncId: t.id, posId: p.id });
  };
  const setFalques = (t, rengla, sizes) => guarda({ ...t, falques: { ...(t.falques || {}), [rengla]: sizes } }, t);
  const reanomena = (t, nom) => { if (nom.trim() && nom !== t.nom) guarda({ ...t, nom: nom.trim() }, t); };
  const canviaGrup = (t, g) => { if (g !== (t.grup || '')) guarda({ ...t, grup: g }, t); };
  const duplica = async (t) => { try { const n = await api.post('/troncs', { copia_de: t.id }); setTroncs((l) => { const i = l.findIndex((x) => x.id === t.id); const c = [...l]; c.splice(i + 1, 0, n); return c; }); toast('Duplicat'); } catch (e) { toast(e.message); } };
  const elimina = async (t) => { if (!confirm(`Eliminar el tronc «${t.nom}» del catàleg?`)) return; try { await api.del(`/troncs/${t.id}`); setTroncs((l) => l.filter((x) => x.id !== t.id)); } catch (e) { toast(e.message); } };
  const buida = (t) => { if (!t.posicions.some((p) => p.member_id)) return; guarda({ ...t, posicions: t.posicions.map((p) => ({ ...p, member_id: null })) }, t); };
  const crea = async () => { try { const n = await api.post('/troncs', nou); setTroncs((l) => [...l, n]); setNou(null); setTimeout(() => document.getElementById(`tronc-${n.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50); } catch (e) { toast(e.message); } };
  const reordena = async (fromId, toId) => {
    if (fromId === toId) return;
    const l = [...troncs]; const i = l.findIndex((x) => x.id === fromId), j = l.findIndex((x) => x.id === toId);
    l.splice(j, 0, l.splice(i, 1)[0]); setTroncs(l);
    try { await api.put('/troncs/ordre', { ids: l.map((x) => x.id) }); } catch (e) { toast(e.message); }
  };

  // ── Filtres ──
  const grups = [...new Set(troncs.map((t) => t.grup).filter(Boolean))].sort();
  const ql = q.trim().toLowerCase();
  const casaMembre = (p) => ql && p.member_id && (membres.get(p.member_id)?.nom_mostrar || '').toLowerCase().includes(ql);
  const visibles = troncs.filter((t) => (!grup || t.grup === grup) && (!ql || `${t.nom} ${t.castell} ${t.grup || ''}`.toLowerCase().includes(ql) || t.posicions.some(casaMembre)));
  const enriqueix = (t) => t.posicions.map((p) => { const m = p.member_id ? membres.get(p.member_id) : null; return { ...p, member_nom: m ? m.nom_mostrar : (p.member_id ? '?' : null), alcada_cm: m?.alcada_cm ?? null, alcada_espatlla_cm: m?.alcada_espatlla_cm ?? null, lesio: lesionat(m) }; });
  const panellMembres = (members.data || []).filter((m) => !mq || `${m.nom} ${m.cognoms} ${m.malnom} ${m.posicio_tronc}`.toLowerCase().includes(mq.toLowerCase()));

  // ── Selector d'una casella ──
  const tPick = picker && troncs.find((t) => t.id === picker.troncId);
  const pPick = tPick?.posicions.find((p) => p.id === picker.posId);
  let candidats = [];
  if (pPick) {
    const habitual = NOM_NIVELL[pPick.nivell] || '';
    const alPis = tPick.posicions.filter((p) => p.nivell === pPick.nivell && p.id !== pPick.id && p.member_id).map((p) => espatlla(membres.get(p.member_id))).filter(Boolean);
    const objectiu = alPis.length ? Math.round(alPis.reduce((a, b) => a + b, 0) / alPis.length) : null;
    const jaHi = new Set(tPick.posicions.map((p) => p.member_id).filter(Boolean));
    candidats = (members.data || []).filter((m) => !fq || `${m.nom} ${m.cognoms} ${m.malnom}`.toLowerCase().includes(fq.toLowerCase()))
      .map((m) => ({ m, encaixa: !!habitual && m.posicio_tronc === habitual, dif: objectiu && espatlla(m) ? espatlla(m) - objectiu : null, ja: jaHi.has(m.id) }))
      .sort((a, b) => (b.encaixa - a.encaixa) || (a.ja - b.ja) || ((a.dif === null) - (b.dif === null)) || Math.abs(a.dif || 0) - Math.abs(b.dif || 0) || a.m.nom_mostrar.localeCompare(b.m.nom_mostrar));
    candidats.objectiu = objectiu;
  }

  return (
    <div className={`troncs-tauler ${fsc ? 'pantalla-completa' : ''}`}>
      <div className="troncs-barra">
        <h1 style={{ margin: 0 }}>Catàleg de troncs</h1>
        <input className="cerca" placeholder="Cerca un tronc o una persona…" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="row" style={{ gap: '.3rem' }}>
          <button className={`chip ${!grup ? 'active' : ''}`} onClick={() => setGrup('')}>Tots ({troncs.length})</button>
          {grups.map((g) => <button key={g} className={`chip ${grup === g ? 'active' : ''}`} onClick={() => setGrup(grup === g ? '' : g)}>{g} ({troncs.filter((t) => t.grup === g).length})</button>)}
        </div>
        <span className="grow" />
        <button className="chip" onClick={desfes} title="Desfés (Ctrl+Z)">↶ Desfés</button>
        <button className="chip" onClick={() => setPanell(!panell)}>{panell ? 'Amaga' : 'Mostra'} la gent</button>
        <button className="chip" onClick={() => setFscP(!fsc)}>{fsc ? '✕ Surt' : '⛶ Pantalla completa'}</button>
        <button className="btn sm" onClick={() => setNou({ castell: '', nom: '', grup: grup || '' })}>+ Nou tronc</button>
      </div>
      {armat && <div className="armat-bar"><span>👆 Toca la casella on vols posar <b>{armat.nom}</b></span><button className="btn sm ghost" onClick={() => setArmat(null)}>Cancel·la</button></div>}

      <div className={`troncs-cos ${panell ? 'amb-panell' : ''}`}>
        <div className="troncs-graella">
          {visibles.map((t) => {
            const ple = t.posicions.filter((p) => p.member_id).length;
            const marcats = ql ? new Set(t.posicions.filter(casaMembre).map((p) => p.id)) : null;
            const lesionats = t.posicions.map((p) => p.member_id && membres.get(p.member_id)).filter(lesionat);
            return (
              <div key={t.id} id={`tronc-${t.id}`} className="card tronc-card"
                onDragOver={(e) => { if (e.dataTransfer.types.includes(DRAG_TRONC)) { e.preventDefault(); e.currentTarget.classList.add('drop'); } }}
                onDragLeave={(e) => e.currentTarget.classList.remove('drop')}
                onDrop={(e) => { if (!e.dataTransfer.types.includes(DRAG_TRONC)) return; e.preventDefault(); e.currentTarget.classList.remove('drop'); reordena(dragTronc.current, t.id); }}>
                <div className="tronc-cap">
                  <span className="grip" draggable title="Arrossega per canviar l'ordre"
                    onDragStart={(e) => { dragTronc.current = t.id; e.dataTransfer.setData(DRAG_TRONC, t.id); e.dataTransfer.effectAllowed = 'move'; const card = e.currentTarget.closest('.tronc-card'); if (card) e.dataTransfer.setDragImage(card, 24, 18); }}>⋮⋮</span>
                  <input className="tronc-nom" defaultValue={t.nom} key={`${t.id}-${t.nom}`} onBlur={(e) => reanomena(t, e.target.value)} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
                  <Pill>{t.castell}</Pill>
                  <span className="tiny muted">{ple}/{t.posicions.length}</span>
                </div>
                {lesionats.length > 0 && <div className="tronc-lesio" title={lesionats.map((m) => `${m.nom_mostrar}: fins al ${fmtShort(m.lesio_fins)}${m.lesio_motiu ? ` (${m.lesio_motiu})` : ''}`).join('\n')}>🩹 {lesionats.map((m) => m.nom_mostrar).join(', ')} {lesionats.length === 1 ? 'té una lesió' : 'tenen una lesió'}</div>}
                <div className="tronc-accions">
                  <input className="tronc-grup" list="grups-troncs" placeholder="grup…" defaultValue={t.grup || ''} key={`g-${t.id}-${t.grup}`} onBlur={(e) => canviaGrup(t, e.target.value.trim())} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
                  <span className="grow" />
                  <button className="icona" title="Importa a una prova d'una activitat" onClick={() => setImporta({ tronc: t, data: todayStr(), event: '', castells: null, desti: '', hora: '' })}>⇪</button>
                  <button className="icona" title="Duplica" onClick={() => duplica(t)}>⧉</button>
                  <button className="icona" title="Buida (treu tothom)" onClick={() => buida(t)}>⌫</button>
                  <button className="icona" title="Elimina" style={{ color: 'var(--bad)' }} onClick={() => elimina(t)}>✕</button>
                </div>
                <TroncTable compacte posicions={enriqueix(t)} setSel={tria} falques={t.falques || {}} falquesCm={settings.data?.falques_cm || [2, 4, 6]} onFalques={(r, s) => setFalques(t, r, s)}
                  marcats={marcats} onDropMembre={dropMembre} onDropPosicio={dropPosicio} />
              </div>
            );
          })}
          {visibles.length === 0 && <div className="card empty">{troncs.length ? 'Cap tronc coincideix amb la cerca.' : 'Encara no hi ha cap tronc al catàleg. Crea\'n un amb «+ Nou tronc».'}</div>}
        </div>
        {panell && (
          <div className="troncs-panell">
            <b className="small">Gent <span className="muted">({panellMembres.length})</span></b>
            <input placeholder="Cerca…" value={mq} onChange={(e) => setMq(e.target.value)} />
            <div className="pendents-llista">
              {panellMembres.map((m) => (
                <div key={m.id} className={`pendent ${armat?.memberId === m.id ? 'actiu' : ''} ${lesionat(m) ? 'lesionat' : ''}`} draggable onDragStart={(e) => { e.dataTransfer.setData(DRAG_MEMBRE, m.id); e.dataTransfer.effectAllowed = 'copy'; }}
                  onClick={() => setArmat(armat?.memberId === m.id ? null : { memberId: m.id, nom: m.nom_mostrar })}>
                  <div className="grow" style={{ minWidth: 0 }}><div className="title">{m.nom_mostrar}</div><div className="tiny muted">{[m.posicio_tronc, espatlla(m) && `${espatlla(m)} cm`].filter(Boolean).join(' · ') || '—'}</div></div>
                  <LesioPill m={m} curt />
                  {usos.get(m.id) ? <Pill>{usos.get(m.id)}</Pill> : null}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
      <datalist id="grups-troncs">{grups.map((g) => <option key={g} value={g} />)}</datalist>
      <div className="tiny muted mt">Arrossega la gent des de la llista o d'una casella a una altra: dins del mateix tronc s'intercanvien, i entre troncs diferents la persona es copia. Al mòbil, toca la persona i després la casella. Ctrl+Z desfà. Cada cel·la mostra l'alçada fins a l'espatlla i la suma (Σ) des del terra, falques incloses.</div>

      {pPick && (
        <Modal title={`${tPick.nom} · ${pPick.nom}`} onClose={() => setPicker(null)}>
          {pPick.member_id && <div className="row between mb"><span>Ara: <b>{membres.get(pPick.member_id)?.nom_mostrar || '?'}</b></span><button className="btn sm ghost" onClick={() => { colloca(tPick, pPick.id, null); setPicker(null); }}>Treu</button></div>}
          <input placeholder="Cerca…" value={fq} onChange={(e) => setFq(e.target.value)} autoFocus style={{ width: '100%', padding: '.5rem', border: '1px solid var(--line)', borderRadius: 10, marginBottom: '.4rem' }} />
          {candidats.objectiu && <div className="tiny muted mb">La resta del pis fa ~{candidats.objectiu} cm fins a l'espatlla</div>}
          <div className="picker list">
            {candidats.slice(0, 60).map(({ m, encaixa, dif, ja }) => (
              <div key={m.id} className="list-item" onClick={() => { colloca(tPick, pPick.id, m.id); setPicker(null); }}>
                <Avatar name={m.nom_mostrar} />
                <div className="grow"><div className="title">{m.nom_mostrar}</div><div className="tiny muted">{[m.posicio_tronc, espatlla(m) && `${espatlla(m)} cm${dif !== null ? ` (${dif > 0 ? '+' : ''}${dif})` : ''}`].filter(Boolean).join(' · ')}</div></div>
                {encaixa && <Pill type="ok">{NOM_NIVELL[pPick.nivell]}</Pill>}
                {ja && <Pill>ja hi és</Pill>}
              </div>
            ))}
          </div>
        </Modal>
      )}

      {nou && (
        <Modal title="Nou tronc" onClose={() => setNou(null)}>
          <Input label="Castell" value={nou.castell} onChange={(e) => setNou({ ...nou, castell: e.target.value })} placeholder="4d6, 3d7a, pd4, 5d7…" autoFocus hint="Es creen els baixos i el tronc (sense pom ni pinya)." />
          <Input label="Nom a la targeta (opcional)" value={nou.nom} onChange={(e) => setNou({ ...nou, nom: e.target.value })} placeholder="4d6 titular, Pd4 1…" />
          <Input label="Grup (opcional)" value={nou.grup} onChange={(e) => setNou({ ...nou, grup: e.target.value })} list="grups-troncs" placeholder="Titulars, Assaig, Actuació…" />
          <button className="btn block" onClick={crea} disabled={!nou.castell.trim()}>Crea</button>
        </Modal>
      )}

      {importa && <ImportaModal estat={importa} setEstat={setImporta} obre={(r) => { setImporta(null); nav(`/esdeveniments/${r.event_id}/pinyes/${r.castell_id}`); }} />}
    </div>
  );
}

/** Importar un tronc a una prova: tria el dia, l'activitat i la prova (o una de nova) */
function ImportaModal({ estat, setEstat, obre }) {
  const toast = useToast();
  const events = useLoad(() => api.get(`/esdeveniments?from=${estat.data}&to=${sumaDies(estat.data, 45)}&limit=60`), [estat.data]);
  const trams = useLoad(() => api.get('/trams').catch(() => []));
  const [previ, setPrevi] = useState(null);
  const [ocupat, setOcupat] = useState(false);
  useEffect(() => {
    if (!estat.event) return undefined;
    let viu = true; // si es canvia d'activitat abans que arribi la resposta, s'ignora
    api.get(`/esdeveniments/${estat.event}/castells`).then((l) => viu && setEstat((s) => (s && s.event === estat.event ? { ...s, castells: l, desti: l.find((c) => c.nom === s.tronc.castell)?.id || 'nova' } : s))).catch((e) => toast(e.message));
    return () => { viu = false; };
  }, [estat.event]);
  // previsualització a una prova existent
  useEffect(() => {
    if (!estat.event || !estat.desti || estat.desti === 'nova' || estat.fet) { setPrevi(null); return undefined; }
    let viu = true; setPrevi('…');
    api.post(`/esdeveniments/${estat.event}/castells/${estat.desti}/importa`, { origen: { tipus: 'cataleg', id: estat.tronc.id }, parts: ['tronc'], simula: true })
      .then((r) => viu && setPrevi(r.resum)).catch((e) => viu && setPrevi({ error: e.message }));
    return () => { viu = false; };
  }, [estat.event, estat.desti]);
  const fes = async () => {
    setOcupat(true);
    try {
      const body = estat.desti === 'nova' ? { event_id: estat.event, crear: true, hora: estat.hora } : { event_id: estat.event, castell_id: estat.desti };
      const r = await api.post(`/troncs/${estat.tronc.id}/importa`, body);
      setEstat((s) => ({ ...s, fet: r }));
    } catch (e) { toast(e.message); }
    setOcupat(false);
  };
  if (estat.fet) {
    const r = estat.fet;
    return (
      <Modal title={`Importat al ${r.castell}`} onClose={() => setEstat(null)}>
        <ResumImportacio resum={r.resum} />
        {r.resum.forats.length > 0 && <p className="tiny muted">Els forats queden marcats a la prova amb un avís, per resoldre'ls allà.</p>}
        <div className="row"><button className="btn" onClick={() => obre(r)}>Obre la prova</button><button className="btn ghost" onClick={() => setEstat(null)}>Tanca</button></div>
      </Modal>
    );
  }
  const triaActivitat = (eid) => setEstat({ ...estat, event: eid, castells: null, desti: '' });
  return (
    <Modal title={`Importa «${estat.tronc.nom}» a una prova`} onClose={() => setEstat(null)}>
      <Input label="A partir del dia" type="date" value={estat.data} onChange={(e) => setEstat({ ...estat, data: e.target.value, event: '', castells: null, desti: '' })} />
      <div className="field"><label>Activitat</label>
        {events.loading ? <Spinner /> : (
          <div className="picker list" style={{ maxHeight: 220 }}>
            {(events.data || []).map((ev) => { const t = TIPUS[ev.tipus] || TIPUS.altres; return (
              <div key={ev.id} className={`list-item ${estat.event === ev.id ? 'sel' : ''}`} onClick={() => triaActivitat(ev.id)} style={estat.event === ev.id ? { background: 'var(--primary-soft)' } : undefined}>
                <span className="typedot" style={{ background: t.color }} /><div className="grow"><div className="title">{ev.titol}</div><div className="tiny muted">{fmtShort(ev.data)}{ev.hora_inici ? ` · ${ev.hora_inici}` : ''} · {t.label}</div></div>
              </div>); })}
            {(events.data || []).length === 0 && <div className="empty">Cap activitat en els 45 dies següents.</div>}
            {(trams.data || []).map((t) => (
              <div key={t.owner_id} className={`list-item ${estat.event === t.owner_id ? 'sel' : ''}`} onClick={() => triaActivitat(t.owner_id)} style={estat.event === t.owner_id ? { background: 'var(--primary-soft)' } : undefined}>
                <span className="typedot" style={{ background: 'var(--muted)' }} /><div className="grow"><div className="title">{t.nom}</div><div className="tiny muted">Castells objectiu</div></div>
              </div>))}
          </div>
        )}
      </div>
      {estat.castells && (
        <div className="field"><label>Prova</label>
          <div className="stack" style={{ gap: '.25rem' }}>
            {estat.castells.filter((c) => c.posicions.some((p) => p.grup === 'baixos' || p.grup === 'tronc')).map((c) => (
              <label key={c.id} className="check"><input type="radio" name="desti" checked={estat.desti === c.id} onChange={() => setEstat({ ...estat, desti: c.id })} /> {c.nom}{c.hora ? ` · ${c.hora}` : ''} <span className="tiny muted">({c.posicions.filter((p) => (p.grup === 'baixos' || p.grup === 'tronc') && p.member_id).length} al tronc)</span></label>
            ))}
            <label className="check"><input type="radio" name="desti" checked={estat.desti === 'nova'} onChange={() => setEstat({ ...estat, desti: 'nova' })} /> Nova prova: <b>{estat.tronc.castell}</b>
              {estat.desti === 'nova' && !String(estat.event).startsWith('tram:') && <input type="time" value={estat.hora} onChange={(e) => setEstat({ ...estat, hora: e.target.value })} style={{ marginLeft: '.5rem', padding: '.2rem', border: '1px solid var(--line)', borderRadius: 6 }} />}</label>
          </div>
        </div>
      )}
      <ResumImportacio resum={previ} previ />
      <button className="btn block mt" onClick={fes} disabled={ocupat || !estat.event || !estat.desti || (previ && (previ === '…' || previ.error))}>{ocupat ? 'Important…' : 'Importa'}</button>
      <div className="tiny muted mt">La gent es posa a les posicions equivalents (Baix 1, Segon 1…). El que ja està pintat a la prova mana: no es treu ningú ni es mou ningú que ja hi sigui; si cal, la casella queda buida amb un avís. La pinya i el pom no es toquen.</div>
    </Modal>
  );
}
