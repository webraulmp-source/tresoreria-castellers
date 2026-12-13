import React, { useState } from 'react';
import { api } from '../api.js';
import { useAuth, canSend } from '../App.jsx';
import { Spinner, Alert, useLoad, Modal, Input, useToast, Avatar, Pill } from '../components/ui.jsx';

/** Grups d'avisos: per enviar missatges només a uns quants. Cada membre veu al seu perfil els grups on és i se'n pot donar de baixa; no veu els altres grups. */
export default function GrupsPage() {
  const { user, status } = useAuth();
  const toast = useToast();
  const grups = useLoad(() => api.get('/grups'));
  const members = useLoad(() => api.get('/membres'));
  const [edit, setEdit] = useState(null);
  const [q, setQ] = useState('');
  if (!canSend(user)) return <Alert type="error">No tens permís per gestionar els grups d'avisos.</Alert>;
  if (grups.loading || members.loading) return <Spinner />;
  const save = async () => {
    try {
      const body = { nom: edit.nom, descripcio: edit.descripcio, tipus: edit.tipus, member_ids: [...edit.ids], rols: [...edit.rols], canalla: edit.canalla, instruments: [...edit.instruments] };
      if (edit.id) await api.put(`/grups/${edit.id}`, body); else await api.post('/grups', body);
      setEdit(null); grups.reload(); toast('Grup desat');
    } catch (e) { toast(e.message); }
  };
  const del = async (g) => { if (!confirm(`Eliminar el grup «${g.nom}»?`)) return; await api.del(`/grups/${g.id}`); grups.reload(); };
  const toggle = (id) => { const s = new Set(edit.ids); s.has(id) ? s.delete(id) : s.add(id); setEdit({ ...edit, ids: s }); };
  const list = (members.data || []).filter((m) => !q || m.nom_mostrar.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="stack" style={{ maxWidth: 760 }}>
      <div className="row between"><div><h1>Grups d'avisos</h1><p className="muted small" style={{ margin: 0 }}>Per enviar missatges només a uns quants: la canalla, els baixos, els que porten cotxe… Cada membre veu al seu perfil els grups on és i se'n pot donar de baixa; no veu els altres grups.</p></div>
        <button className="btn sm" onClick={() => setEdit({ nom: '', descripcio: '', tipus: 'estatic', ids: new Set(), rols: new Set(), canalla: false, instruments: new Set() })}>+ Nou grup</button></div>
      {(grups.data || []).length === 0 && <div className="card empty">Encara no hi ha cap grup.</div>}
      <div className="card list">
        {(grups.data || []).map((g) => (
          <div key={g.id} className="list-item">
            <div className="grow"><div className="title">{g.nom} <Pill>{g.n}</Pill> {g.tipus === 'dinamic' ? <Pill type="primary">dinàmic</Pill> : <Pill>estàtic</Pill>}</div><div className="tiny muted">{g.tipus === 'dinamic' ? [...(g.rols || []).map((r) => (status.rols || []).find((x) => x.id === r)?.nom || r), g.canalla && 'canalla', ...(g.instruments || [])].filter(Boolean).join(' + ') : (g.descripcio || g.membres.map((m) => m.nom_mostrar).join(', '))}</div></div>
            <button className="btn sm secondary" onClick={() => setEdit({ id: g.id, nom: g.nom, descripcio: g.descripcio || '', tipus: g.tipus || 'estatic', ids: new Set(g.tipus === 'dinamic' ? g.member_ids || [] : g.membres.map((m) => m.id)), rols: new Set(g.rols || []), canalla: !!g.canalla, instruments: new Set(g.instruments || []) })}>Edita</button>
            <button className="btn sm ghost" onClick={() => del(g)}>✕</button>
          </div>
        ))}
      </div>
      {edit && (
        <Modal title={edit.id ? 'Edita el grup' : 'Nou grup'} onClose={() => setEdit(null)}>
          <Input label="Nom" value={edit.nom} onChange={(e) => setEdit({ ...edit, nom: e.target.value })} placeholder="Canalla, Baixos, Els que porten cotxe…" autoFocus />
          <Input label="Descripció (opcional)" value={edit.descripcio} onChange={(e) => setEdit({ ...edit, descripcio: e.target.value })} />
          <div className="row mb"><button type="button" className={`chip ${edit.tipus === 'estatic' ? 'active' : ''}`} onClick={() => setEdit({ ...edit, tipus: 'estatic' })}>Estàtic: tria els membres</button><button type="button" className={`chip ${edit.tipus === 'dinamic' ? 'active' : ''}`} onClick={() => setEdit({ ...edit, tipus: 'dinamic' })}>Dinàmic: per rol</button></div>
          {edit.tipus === 'estatic' && <>
            <input placeholder="Cerca…" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: '100%', padding: '.5rem', border: '1px solid var(--line)', borderRadius: 10, marginBottom: '.4rem' }} />
            <div className="picker list" style={{ maxHeight: '40vh' }}>
              {list.map((m) => <label key={m.id} className="list-item" style={{ cursor: 'pointer' }}><input type="checkbox" checked={edit.ids.has(m.id)} onChange={() => toggle(m.id)} /><Avatar name={m.nom_mostrar} /><span>{m.nom_mostrar}{m.es_canalla ? ' 🧒' : ''}</span></label>)}
            </div>
          </>}
          {edit.tipus === 'dinamic' && <div className="stack" style={{ gap: '.25rem' }}>
            <div className="small muted">Hi seran sempre els membres actius que compleixin qualsevol d'aquests criteris, també els que s'hi afegeixin més endavant.</div>
            <div className="field"><label>Rols</label><div className="row">{(status.rols || []).map((r) => <button type="button" key={r.id} className={`chip ${edit.rols.has(r.id) ? 'active' : ''}`} onClick={() => { const s2 = new Set(edit.rols); s2.has(r.id) ? s2.delete(r.id) : s2.add(r.id); setEdit({ ...edit, rols: s2 }); }}>{r.nom}</button>)}</div></div>
            <div className="field"><label>Altres criteris</label><div className="row">
              <button type="button" className={`chip ${edit.canalla ? 'active' : ''}`} onClick={() => setEdit({ ...edit, canalla: !edit.canalla })}>🧒 Canalla</button>
              {[['gralla', '🎺 Gralles'], ['tabal', '🥁 Tabals']].map(([k, l]) => <button type="button" key={k} className={`chip ${edit.instruments.has(k) ? 'active' : ''}`} onClick={() => { const s2 = new Set(edit.instruments); s2.has(k) ? s2.delete(k) : s2.add(k); setEdit({ ...edit, instruments: s2 }); }}>{l}</button>)}
            </div></div>
            <div className="small muted">Ara mateix hi entrarien: <b>{(members.data || []).filter((m) => edit.rols.has(m.rol) || (edit.canalla && m.es_canalla) || (m.instruments || []).some((i) => edit.instruments.has(i))).length}</b> membres</div>
          </div>}
          <div className="row mt between"><span className="small muted">{edit.tipus === 'estatic' ? `${edit.ids.size} membres` : ''}</span><button className="btn" onClick={save} disabled={!edit.nom.trim() || (edit.tipus === 'dinamic' && !edit.rols.size && !edit.canalla && !edit.instruments.size)}>Desa</button></div>
        </Modal>
      )}
    </div>
  );
}
