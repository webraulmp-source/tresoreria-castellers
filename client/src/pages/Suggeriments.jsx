import React, { useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../App.jsx';
import { Spinner, Alert, useLoad, Textarea, useToast, Pill, Avatar } from '../components/ui.jsx';

const TIPUS = [['proposta', '💡 Proposta'], ['error', '🐞 Error'], ['comentari', '💬 Comentari']];
const ESTATS = { nou: ['Nou', 'warn'], llegit: ['Llegit', ''], fet: ['Fet', 'ok'], descartat: ['Descartat', 'bad'] };
const quan = (iso) => new Date(iso).toLocaleString('ca-ES', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });

/** Comentaris i propostes sobre l'aplicació: qualsevol membre n'envia; l'administració els gestiona i hi respon */
export default function SuggerimentsPage() {
  const { user } = useAuth();
  const toast = useToast();
  const list = useLoad(() => api.get('/suggeriments'));
  const [tipus, setTipus] = useState('proposta');
  const [text, setText] = useState('');
  const [filtre, setFiltre] = useState('oberts');
  const [resposta, setResposta] = useState({});
  const admin = user.rol === 'admin';
  const envia = async (e) => {
    e.preventDefault();
    try { await api.post('/suggeriments', { tipus, text }); setText(''); toast(admin ? 'Desat' : 'Enviat a l\'administració. Gràcies!'); list.reload(); } catch (err) { toast(err.message); }
  };
  const gestiona = async (s, patch) => { try { await api.put(`/suggeriments/${s.id}`, patch); list.reload(); } catch (err) { toast(err.message); } };
  const rows = (list.data || []).filter((s) => !admin || filtre === 'tots' || (filtre === 'oberts' ? ['nou', 'llegit'].includes(s.estat) : s.estat === filtre));
  return (
    <div className="stack" style={{ maxWidth: 760 }}>
      <div><h1>Suggeriments sobre l'app</h1><p className="muted small" style={{ margin: 0 }}>Propostes de millora, errors que trobis o qualsevol comentari sobre l'aplicació. Arriben a l'administració de la colla, que et pot respondre aquí mateix.</p></div>
      <form className="card" onSubmit={envia}>
        <div className="row mb">{TIPUS.map(([k, l]) => <button type="button" key={k} className={`chip ${tipus === k ? 'active' : ''}`} onClick={() => setTipus(k)}>{l}</button>)}</div>
        <Textarea value={text} onChange={(e) => setText(e.target.value)} placeholder={tipus === 'error' ? 'Què ha passat, on i què esperaves que passés…' : tipus === 'proposta' ? 'Què t\'agradaria que fes l\'app…' : 'El que vulguis dir-nos…'} rows={4} maxLength={2000} />
        <div className="row between"><span className="tiny muted">{text.length}/2000</span><button className="btn" disabled={text.trim().length < 5}>Envia</button></div>
      </form>
      {admin && <div className="row">{[['oberts', 'Pendents'], ['fet', 'Fets'], ['descartat', 'Descartats'], ['tots', 'Tots']].map(([k, l]) => <button key={k} className={`chip ${filtre === k ? 'active' : ''}`} onClick={() => setFiltre(k)}>{l}</button>)}</div>}
      <Alert type="error">{list.error}</Alert>
      {list.loading && <Spinner />}
      {list.data && (
        <div className="stack">
          {rows.length === 0 && <div className="card empty">{admin ? 'Cap suggeriment aquí.' : 'Encara no n\'has enviat cap.'}</div>}
          {rows.map((s) => (
            <div key={s.id} className="card">
              <div className="row between">
                <div className="row">{admin && <Avatar name={s.autor} />}<div><b>{TIPUS.find((t) => t[0] === s.tipus)?.[1] || s.tipus}</b>{admin && <> · {s.autor}</>}<div className="tiny muted">{quan(s.created_at)}</div></div></div>
                <Pill type={ESTATS[s.estat]?.[1]}>{ESTATS[s.estat]?.[0] || s.estat}</Pill>
              </div>
              <p className="mt" style={{ whiteSpace: 'pre-wrap', marginBottom: '.5rem' }}>{s.text}</p>
              {s.resposta && !(admin && resposta[s.id] !== undefined) && <div className="alert info" style={{ marginBottom: '.5rem' }}><b>Resposta de l'administració:</b> {s.resposta}</div>}
              {admin && (
                <div className="stack" style={{ gap: '.4rem' }}>
                  <div className="row">{Object.entries(ESTATS).map(([k, [l]]) => <button key={k} className={`chip ${s.estat === k ? 'active' : ''}`} onClick={() => gestiona(s, { estat: k })}>{l}</button>)}
                    <span className="grow" /><button className="chip" onClick={() => setResposta({ ...resposta, [s.id]: resposta[s.id] === undefined ? (s.resposta || '') : undefined })}>{s.resposta ? 'Edita la resposta' : 'Respon'}</button></div>
                  {resposta[s.id] !== undefined && <div className="row"><input value={resposta[s.id]} onChange={(e) => setResposta({ ...resposta, [s.id]: e.target.value })} placeholder="Resposta per a l'autor (rep un avís)" style={{ flex: 1, padding: '.5rem', border: '1px solid var(--line)', borderRadius: 10 }} />
                    <button className="btn sm" onClick={async () => { await gestiona(s, { resposta: resposta[s.id], ...(s.estat === 'nou' ? { estat: 'llegit' } : {}) }); setResposta({ ...resposta, [s.id]: undefined }); }}>Envia</button></div>}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
