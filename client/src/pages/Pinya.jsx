import React, { useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth, canManagePinyes } from '../App.jsx';
import { Spinner, Alert, useLoad, Modal, Avatar, Pill, useToast, Input, Select } from '../components/ui.jsx';

const GRUPS = { baixos: 'Baixos', tronc: 'Tronc', canalla: 'Pom de dalt', pinya: 'Pinya', folre: 'Folre', manilles: 'Manilles' };
const short = (n) => String(n || '').replace(/^(Primeres|Segones) mans/, (m) => (m.startsWith('P') ? '1es mans' : '2es mans')).replace('Crossa ', 'Cr. ').replace('Contrafort', 'Ctf.').replace('Lateral', 'Lat.').replace(/esquerra|esquerre/, 'esq').replace(/dreta|dret/, 'dr');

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
  const tronc = posicions.filter((p) => ['baixos', 'tronc', 'canalla'].includes(p.grup)).sort((a, b) => (b.nivell || 0) - (a.nivell || 0) || a.ordre - b.ordre);
  const nAssigned = posicions.filter((p) => p.member_id).length;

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
  const Node = ({ p }) => (
    <div className={`pos ${p.grup} ${p.member_id ? 'assigned' : ''} ${sel?.id === p.id ? 'sel' : ''} ${p.member_id === user.id ? 'me' : ''}`}
      style={{ left: `${p.x}%`, top: `${p.y}%` }} title={`${p.nom}${p.member_nom ? ` — ${p.member_nom}` : ''}`}
      onClick={() => !moveMode && setSel(p)} onPointerDown={onPointerDown(p)}>
      {p.member_id && showNames ? p.member_nom.split(' ')[0] : short(p.nom)}
    </div>
  );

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
        <div className="tiny muted center mt">{moveMode ? 'Arrossega les posicions per reorganitzar la pinya' : editable ? 'Toca una posició per assignar-hi un casteller' : 'Toca una posició per veure qui hi va'}</div>
      </div>

      <div className="card">
        <h3>Tronc i pom de dalt</h3>
        <div className="tronc-list">
          {tronc.map((p) => (
            <div key={p.id} className={`tronc-row ${p.member_id ? 'assigned' : ''} ${sel?.id === p.id ? 'sel' : ''}`} onClick={() => setSel(p)}>
              <span className="lvl">{p.nom}</span>
              <span className="grow who">{p.member_nom || <span className="muted">— lliure —</span>}</span>
              {p.member_id === user.id && <Pill type="primary">tu</Pill>}
            </div>
          ))}
        </div>
      </div>

      {sel && (
        <Modal title={sel.nom} onClose={() => setSel(null)}>
          {sel.member_id && <div className="list-item"><Avatar name={sel.member_nom} /><div className="grow"><b>{sel.member_nom}</b></div>{editable && <button className="btn sm ghost" onClick={() => assign(sel.id, null)}>Treure</button>}</div>}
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
                    <div className="grow"><div className="title">{m.nom_mostrar}</div><div className="tiny muted">{[m.posicio_tronc, ...(m.posicions_pinya || [])].filter(Boolean).join(', ')}{m.alcada_cm ? ` · ${m.alcada_cm} cm` : ''}</div></div>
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
