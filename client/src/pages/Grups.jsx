import React, { useState } from 'react';
import { api } from '../api.js';
import { useAuth, isStaff } from '../App.jsx';
import { Spinner, Alert, useLoad, Modal, Input, useToast, Avatar, Pill } from '../components/ui.jsx';

/** Grups d'avisos: per enviar missatges només a uns quants. Els castellers no veuen de quins grups són. */
export default function GrupsPage() {
  const { user } = useAuth();
  const toast = useToast();
  const grups = useLoad(() => api.get('/grups'));
  const members = useLoad(() => api.get('/membres'));
  const [edit, setEdit] = useState(null);
  const [q, setQ] = useState('');
  if (!isStaff(user)) return <Alert type="error">Només la junta i la tècnica gestionen els grups.</Alert>;
  if (grups.loading || members.loading) return <Spinner />;
  const save = async () => {
    try {
      const body = { nom: edit.nom, descripcio: edit.descripcio, member_ids: [...edit.ids] };
      if (edit.id) await api.put(`/grups/${edit.id}`, body); else await api.post('/grups', body);
      setEdit(null); grups.reload(); toast('Grup desat');
    } catch (e) { toast(e.message); }
  };
  const del = async (g) => { if (!confirm(`Eliminar el grup «${g.nom}»?`)) return; await api.del(`/grups/${g.id}`); grups.reload(); };
  const toggle = (id) => { const s = new Set(edit.ids); s.has(id) ? s.delete(id) : s.add(id); setEdit({ ...edit, ids: s }); };
  const list = (members.data || []).filter((m) => !q || m.nom_mostrar.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="stack" style={{ maxWidth: 760 }}>
      <div className="row between"><div><h1>Grups d'avisos</h1><p className="muted small" style={{ margin: 0 }}>Per enviar missatges només a uns quants: la canalla, els baixos, els que porten cotxe… Els castellers no veuen de quins grups són.</p></div>
        <button className="btn sm" onClick={() => setEdit({ nom: '', descripcio: '', ids: new Set() })}>+ Nou grup</button></div>
      {(grups.data || []).length === 0 && <div className="card empty">Encara no hi ha cap grup.</div>}
      <div className="card list">
        {(grups.data || []).map((g) => (
          <div key={g.id} className="list-item">
            <div className="grow"><div className="title">{g.nom} <Pill>{g.n}</Pill></div><div className="tiny muted">{g.descripcio || g.membres.map((m) => m.nom_mostrar).join(', ')}</div></div>
            <button className="btn sm secondary" onClick={() => setEdit({ id: g.id, nom: g.nom, descripcio: g.descripcio || '', ids: new Set(g.membres.map((m) => m.id)) })}>Edita</button>
            <button className="btn sm ghost" onClick={() => del(g)}>✕</button>
          </div>
        ))}
      </div>
      {edit && (
        <Modal title={edit.id ? 'Edita el grup' : 'Nou grup'} onClose={() => setEdit(null)}>
          <Input label="Nom" value={edit.nom} onChange={(e) => setEdit({ ...edit, nom: e.target.value })} placeholder="Canalla, Baixos, Els que porten cotxe…" autoFocus />
          <Input label="Descripció (opcional)" value={edit.descripcio} onChange={(e) => setEdit({ ...edit, descripcio: e.target.value })} />
          <input placeholder="Cerca…" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: '100%', padding: '.5rem', border: '1px solid var(--line)', borderRadius: 10, marginBottom: '.4rem' }} />
          <div className="picker list" style={{ maxHeight: '40vh' }}>
            {list.map((m) => <label key={m.id} className="list-item" style={{ cursor: 'pointer' }}><input type="checkbox" checked={edit.ids.has(m.id)} onChange={() => toggle(m.id)} /><Avatar name={m.nom_mostrar} /><span>{m.nom_mostrar}{m.es_canalla ? ' 🧒' : ''}</span></label>)}
          </div>
          <div className="row mt between"><span className="small muted">{edit.ids.size} membres</span><button className="btn" onClick={save} disabled={!edit.nom.trim()}>Desa</button></div>
        </Modal>
      )}
    </div>
  );
}
