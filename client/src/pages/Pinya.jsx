import React, { useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, tipusPosicio, TIPUS_POSICIO } from '../api.js';
import { useAuth, canManagePinyes } from '../App.jsx';
import { Spinner, Alert, useLoad, Modal, Avatar, Pill, useToast, Input, Select } from '../components/ui.jsx';

const GRUPS = { baixos: 'Baixos', tronc: 'Tronc', canalla: 'Pom de dalt', pinya: 'Pinya', folre: 'Folre', manilles: 'Manilles' };
const short = (n) => String(n || '').replace(/^(Primeres|Segones) mans/, (m) => (m.startsWith('P') ? '1es mans' : '2es mans')).replace('Crossa ', 'Cr. ').replace('Contrafort', 'Ctf.').replace('Lateral', 'Lat.').replace(/esquerra|esquerre/, 'esq').replace(/dreta|dret/, 'dr');

/** Alçada que s'apila al tronc: fins a l'espatlla si la sabem; si no, aproximem amb el 82 % de l'alçada total */
function alcadaUtil(p) {
  if (!p.member_id) return null;
  if (p.alcada_espatlla_cm) return { v: p.alcada_espatlla_cm, aprox: false };
  if (p.alcada_cm) return { v: Math.round(p.alcada_cm * 0.82), aprox: true };
  return null;
}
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
/** El text no ha de quedar mai cap per avall: els rectangles són simètrics, així que girem 180° quan cal */
const rotText = (r) => { let d = ((Number(r) || 0) % 360 + 360) % 360; if (d > 90 && d < 270) d -= 180; return d; };
const mesures = (m) => [m.alcada_cm && `${m.alcada_cm} cm`, m.alcada_espatlla_cm && `esp. ${m.alcada_espatlla_cm}`, m.alcada_mans_cm && `mans ${m.alcada_mans_cm}`].filter(Boolean).join(' · ');

export default function PinyaPage() {
  const { id, cid } = useParams();
  const { user } = useAuth();
  const toast = useToast();
  const editable = canManagePinyes(user);
  const c = useLoad(() => api.get(`/esdeveniments/${id}/castells`).then((l) => l.find((x) => String(x.id) === String(cid))), [id, cid]);
  const ev = useLoad(() => api.get(`/esdeveniments/${id}`), [id]);
  const members = useLoad(() => api.get('/membres'));
  const [sel, setSel] = useState(null);
  const [filter, setFilter] = useState('');
  const [onlyConfirmed, setOnlyConfirmed] = useState(true);
  const [notificar, setNotificar] = useState(true);
  const [showNames, setShowNames] = useState(true);
  const [addPos, setAddPos] = useState(null);
  const [moveMode, setMoveMode] = useState(false);
  const wrapRef = useRef(null);
  const dragging = useRef(null);

  const confirmed = useMemo(() => new Set((ev.data?.respostes || []).filter((r) => r.resposta === 'si').map((r) => r.member_id)), [ev.data]);
  const assignedIds = useMemo(() => new Set((c.data?.posicions || []).map((p) => p.member_id).filter(Boolean)), [c.data]);

  if (c.loading || members.loading || ev.loading) return <Spinner />;
  if (c.error || !c.data) return <Alert type="error">{c.error || 'Castell no trobat'}</Alert>;
  const castell = c.data;
  const posicions = castell.posicions;
  const diagram = posicions.filter((p) => !['tronc', 'canalla'].includes(p.grup) && !(p.grup === 'baixos' && p.rengla === 'agulla'));
  const nAssigned = posicions.filter((p) => p.member_id).length;
  const legend = TIPUS_POSICIO.filter((t) => diagram.some((p) => tipusPosicio(p)[0] === t[0]));

  const assign = async (position_id, member_id) => {
    try { const r = await api.put(`/esdeveniments/${id}/castells/${cid}/posicions`, { assignacions: [{ position_id, member_id }], notificar: notificar && !!member_id }); c.setData(r); setSel(null); }
    catch (e) { toast(e.message); }
  };
  const removePos = async (p) => {
    if (!confirm(`Eliminar la posició «${p.nom}»?`)) return;
    try { const r = await api.put(`/esdeveniments/${id}/castells/${cid}/posicions`, { assignacions: [{ position_id: p.id, eliminar: true }] }); c.setData(r); setSel(null); } catch (e) { toast(e.message); }
  };
  const renamePos = async (p) => {
    const nom = prompt('Nom de la posició', p.nom); if (!nom || nom === p.nom) return;
    try { const r = await api.put(`/esdeveniments/${id}/castells/${cid}/posicions`, { assignacions: [{ position_id: p.id, member_id: p.member_id, nom }] }); c.setData(r); } catch (e) { toast(e.message); }
  };
  const createPos = async () => {
    try { const r = await api.post(`/esdeveniments/${id}/castells/${cid}/posicions`, addPos); c.setData(r); setAddPos(null); } catch (e) { toast(e.message); }
  };
  const notifyAll = async () => { try { const r = await api.post(`/esdeveniments/${id}/castells/${cid}/notificar`); toast(`Avisats ${r.notificats} castellers`); } catch (e) { toast(e.message); } };

  // Arrossegar posicions (mode moure)
  const onPointerDown = (p) => (e) => { if (!moveMode || !editable) return; dragging.current = { id: p.id }; e.currentTarget.setPointerCapture(e.pointerId); };
  const onPointerMove = (e) => {
    if (!dragging.current || !wrapRef.current) return;
    const r = wrapRef.current.getBoundingClientRect();
    const x = Math.max(2, Math.min(98, ((e.clientX - r.left) / r.width) * 100));
    const y = Math.max(2, Math.min(98, ((e.clientY - r.top) / r.height) * 100));
    c.setData((d) => ({ ...d, posicions: d.posicions.map((p) => (p.id === dragging.current.id ? { ...p, x, y } : p)) }));
  };
  const onPointerUp = async () => {
    if (!dragging.current) return;
    const p = c.data.posicions.find((q) => q.id === dragging.current.id);
    dragging.current = null;
    try { await api.put(`/esdeveniments/${id}/castells/${cid}/posicions`, { assignacions: [{ position_id: p.id, member_id: p.member_id, x: p.x, y: p.y }] }); } catch (e) { toast(e.message); }
  };

  const mine = posicions.find((p) => p.member_id === user.id);
  const list = (members.data || []).filter((m) => (!onlyConfirmed || confirmed.has(m.id)) && (!filter || `${m.nom} ${m.cognoms} ${m.malnom}`.toLowerCase().includes(filter.toLowerCase())));
  const Node = ({ p }) => {
    const t = tipusPosicio(p);
    const h = alcadaUtil(p);
    return (
      <div className={`pos ${p.grup} ${p.member_id ? 'assigned' : ''} ${sel?.id === p.id ? 'sel' : ''} ${p.member_id === user.id ? 'me' : ''}`}
        style={{ left: `${p.x}%`, top: `${p.y}%`, '--pc': t[2], transform: `translate(-50%, -50%) rotate(${rotText(p.rot)}deg)` }}
        title={`${p.nom}${p.member_nom ? ` — ${p.member_nom}` : ''}${p.alcada_cm ? ` (${p.alcada_cm} cm)` : ''}`}
        onClick={() => !moveMode && setSel(p)} onPointerDown={onPointerDown(p)}>
        {p.member_id && showNames ? <><span>{p.member_nom.split(' ')[0]}</span>{h && <span className="h">{h.v}{h.aprox ? '*' : ''}</span>}</> : <span>{short(p.nom)}</span>}
      </div>
    );
  };

  return (
    <div className="stack" onPointerMove={onPointerMove} onPointerUp={onPointerUp}>
      <div>
        <Link to={`/esdeveniments/${id}`} className="small">‹ {ev.data?.titol}</Link>
        <div className="row between">
          <h1>{castell.nom} <span className="muted" style={{ fontWeight: 400, fontSize: '1rem' }}>{castell.descripcio}</span></h1>
          <Pill type={nAssigned === posicions.length ? 'ok' : 'warn'}>{nAssigned}/{posicions.length} posicions</Pill>
        </div>
        {mine && <div className="alert ok">📍 La teva posició: <b>{mine.nom}</b></div>}
      </div>

      {editable && (
        <div className="row">
          <button className={`chip ${!moveMode ? 'active' : ''}`} onClick={() => setMoveMode(false)}>Assignar</button>
          <button className={`chip ${moveMode ? 'active' : ''}`} onClick={() => setMoveMode(true)}>Moure posicions</button>
          <button className="chip" onClick={() => setAddPos({ nom: '', grup: 'pinya', rengla: '', x: 50, y: 85 })}>+ Posició</button>
          <button className="chip" onClick={() => setShowNames(!showNames)}>{showNames ? 'Veure posicions' : 'Veure noms'}</button>
          <button className="chip" onClick={notifyAll}>🔔 Avisar a tots</button>
        </div>
      )}

      <div className="card">
        <div className="pinya-wrap" ref={wrapRef}>
          {diagram.map((p) => <Node key={p.id} p={p} />)}
        </div>
        <div className="legend">{legend.map((t) => <span key={t[0]}><i style={{ background: t[2] }} />{t[1]}</span>)}</div>
        <div className="tiny muted center mt">{moveMode ? 'Arrossega les posicions per reorganitzar la pinya' : editable ? 'Toca una posició per assignar-hi un casteller' : 'Toca una posició per veure qui hi va'} · el número és l'alçada fins a l'espatlla en cm (* = aproximada a partir de l'alçada total)</div>
      </div>

      <TroncTable posicions={posicions} sel={sel} setSel={setSel} userId={user.id} />

      {sel && (
        <Modal title={sel.nom} onClose={() => setSel(null)}>
          {sel.member_id && <div className="list-item"><Avatar name={sel.member_nom} /><div className="grow"><b>{sel.member_nom}</b><div className="tiny muted">{mesures(sel) || 'sense mides'}</div></div>{editable && <button className="btn sm ghost" onClick={() => assign(sel.id, null)}>Treure</button>}</div>}
          {!sel.member_id && !editable && <p className="muted">Posició lliure.</p>}
          {editable && (
            <div className="mt">
              <div className="row between mb">
                <input placeholder="Cerca casteller…" value={filter} onChange={(e) => setFilter(e.target.value)} autoFocus style={{ flex: 1, padding: '.5rem', border: '1px solid var(--line)', borderRadius: 10 }} />
              </div>
              <label className="check"><input type="checkbox" checked={onlyConfirmed} onChange={(e) => setOnlyConfirmed(e.target.checked)} /> Només qui ha confirmat ({confirmed.size})</label>
              <label className="check"><input type="checkbox" checked={notificar} onChange={(e) => setNotificar(e.target.checked)} /> Avisar el casteller de la seva posició</label>
              <div className="picker list">
                {list.map((m) => (
                  <div key={m.id} className="list-item" onClick={() => assign(sel.id, m.id)}>
                    <Avatar name={m.nom_mostrar} />
                    <div className="grow"><div className="title">{m.nom_mostrar}</div><div className="tiny muted">{[m.posicio_tronc, ...(m.posicions_pinya || [])].filter(Boolean).join(', ')}{mesures(m) ? ` · ${mesures(m)}` : ''}</div></div>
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

      {addPos && (
        <Modal title="Nova posició" onClose={() => setAddPos(null)}>
          <Input label="Nom" value={addPos.nom} onChange={(e) => setAddPos({ ...addPos, nom: e.target.value })} placeholder="Terceres mans 2" autoFocus />
          <Select label="Grup" value={addPos.grup} onChange={(e) => setAddPos({ ...addPos, grup: e.target.value })} options={Object.entries(GRUPS)} />
          <button className="btn block" onClick={createPos} disabled={!addPos.nom.trim()}>Afegeix</button>
        </Modal>
      )}
    </div>
  );
}

/** Taula del tronc: un pis per fila, una rengla per columna, amb l'alçada acumulada fins a l'espatlla de cada pis */
function TroncTable({ posicions, sel, setSel, userId }) {
  const raw = posicions.filter((p) => ['baixos', 'tronc', 'canalla'].includes(p.grup));
  if (!raw.length) return null;
  const maxTronc = Math.max(0, ...raw.filter((p) => p.grup !== 'canalla').map((p) => nivellDe(p, 0)));
  const tronc = raw.map((p) => ({ ...p, nivell: nivellDe(p, maxTronc) }));
  const rengles = [...new Set(tronc.filter((p) => p.grup !== 'canalla').map((p) => p.rengla))];
  const nivells = [...new Set(tronc.map((p) => p.nivell || 0))].sort((a, b) => a - b);
  // acumulat[rengla][nivell]
  const acum = {};
  for (const r of rengles) {
    let sum = 0, complet = true;
    acum[r] = {};
    for (const n of nivells) {
      const p = tronc.find((q) => q.rengla === r && (q.nivell || 0) === n && q.grup !== 'canalla');
      if (!p) continue;
      const h = alcadaUtil(p);
      if (h) sum += h.v; else complet = false;
      acum[r][n] = { sum, complet, h };
    }
  }
  const Cell = ({ p, extra }) => {
    const h = alcadaUtil(p);
    return (
      <div className={`cell ${sel?.id === p.id ? 'sel' : ''} ${p.member_id === userId ? 'me' : ''}`} onClick={() => setSel(p)} title={p.nom}>
        <div className={`who ${p.member_id ? '' : 'free'}`}>{p.member_nom || '— lliure —'}</div>
        {h && <div className="tiny">{h.v}{h.aprox ? '*' : ''} cm</div>}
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
    return (
      <tr key={n}>
        <td className="lvl">{canalla.length && !perRengla.some(Boolean) ? (canalla[0].nom.startsWith('Dos') ? 'Dosos' : canalla[0].nom.replace(/ .*/, '')) : nomNivell}</td>
        {canalla.length > 0 && !perRengla.some(Boolean)
          ? <td colSpan={rengles.length}><div className="row" style={{ justifyContent: 'center' }}>{canalla.map((p) => <Cell key={p.id} p={p} />)}</div></td>
          : rengles.map((r, i) => {
            const p = perRengla[i];
            if (!p) return <td key={r} />;
            const a = acum[r][n];
            return <td key={r}><Cell p={p} extra={a?.h ? <div className="acum">acum. {a.sum}{a.complet ? '' : '*'}</div> : null} /></td>;
          })}
        <td>{diff !== null && <span className={`diff ${diff > 10 ? 'bad' : diff > 5 ? 'warn' : ''}`}>{diff} cm</span>}{canalla.length > 0 && perRengla.some(Boolean) && <div className="row" style={{ justifyContent: 'center' }}>{canalla.map((p) => <Cell key={p.id} p={p} />)}</div>}</td>
      </tr>
    );
  });
  return (
    <div className="card tbl-wrap">
      <h3>Tronc i pom de dalt</h3>
      <p className="tiny muted">Cada cel·la mostra l'alçada fins a l'espatlla del casteller i l'acumulada des del terra fins a l'espatlla d'aquell pis. L'última columna és la diferència entre rengles en aquell pis (taronja a partir de 5 cm, vermell a partir de 10). * = alçada aproximada.</p>
      <table className="tronc-tbl">
        <thead><tr><th>Pis</th>{rengles.map((r) => <th key={r}>{r === 'única' ? 'Pilar' : r === 'pilar' ? 'Pilar central' : `Rengla ${r}`}</th>)}<th>Dif.</th></tr></thead>
        <tbody>{rows}</tbody>
      </table>
    </div>
  );
}
