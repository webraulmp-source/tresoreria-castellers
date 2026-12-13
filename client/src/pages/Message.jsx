import React, { useState } from 'react';
import { api } from '../api.js';
import { Alert, Input, Textarea, useLoad, useToast, Avatar } from '../components/ui.jsx';

export default function MessagePage() {
  const toast = useToast();
  const members = useLoad(() => api.get('/membres'));
  const grups = useLoad(() => api.get('/grups').catch(() => []));
  const [grup, setGrup] = useState('');
  const [f, setF] = useState({ titol: '', cos: '' });
  const [tots, setTots] = useState(true);
  const [sel, setSel] = useState(new Set());
  const [q, setQ] = useState('');
  const [result, setResult] = useState(null);
  const send = async (e) => {
    e.preventDefault();
    try { const r = await api.post('/notificacions/enviar', { ...f, member_ids: tots || grup ? [] : [...sel], grup_id: !tots && grup ? grup : undefined }); setResult(r); toast('Missatge enviat'); setF({ titol: '', cos: '' }); } catch (er) { toast(er.message); }
  };
  const list = (members.data || []).filter((m) => !q || m.nom_mostrar.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="stack" style={{ maxWidth: 640 }}>
      <h1>Enviar un missatge</h1>
      <p className="small muted">Arriba a la safata de l'app i, segons les preferències de cadascú, per correu, push o WhatsApp.</p>
      {result && <Alert type="ok">Enviat a {result.total} membres · correu {result.email} · push {result.push} · WhatsApp {result.whatsapp}{result.errors ? ` · ${result.errors} errors` : ''}</Alert>}
      <form onSubmit={send} className="card">
        <Input label="Títol" value={f.titol} onChange={(e) => setF({ ...f, titol: e.target.value })} required placeholder="Canvi d'hora de l'assaig de divendres" />
        <Textarea label="Missatge" value={f.cos} onChange={(e) => setF({ ...f, cos: e.target.value })} required style={{ minHeight: 120 }} />
        <div className="row mb"><button type="button" className={`chip ${tots ? 'active' : ''}`} onClick={() => { setTots(true); setGrup(''); }}>Tota la colla</button>
          {(grups.data || []).map((g) => <button type="button" key={g.id} className={`chip ${!tots && grup === g.id ? 'active' : ''}`} onClick={() => { setTots(false); setGrup(g.id); }}>{g.nom} ({g.n})</button>)}
          <button type="button" className={`chip ${!tots && !grup ? 'active' : ''}`} onClick={() => { setTots(false); setGrup(''); }}>Tria els membres ({sel.size})</button></div>
        {!tots && !grup && (
          <div className="mb">
            <input placeholder="Cerca…" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: '100%', padding: '.5rem', border: '1px solid var(--line)', borderRadius: 10, marginBottom: '.4rem' }} />
            <div className="picker list" style={{ maxHeight: '40vh' }}>
              {list.map((m) => <label key={m.id} className="list-item" style={{ cursor: 'pointer' }}><input type="checkbox" checked={sel.has(m.id)} onChange={(e) => { const s = new Set(sel); e.target.checked ? s.add(m.id) : s.delete(m.id); setSel(s); }} /><Avatar name={m.nom_mostrar} /><span>{m.nom_mostrar}</span></label>)}
            </div>
          </div>
        )}
        <button className="btn" disabled={!tots && !grup && sel.size === 0}>Envia</button>
      </form>
    </div>
  );
}
