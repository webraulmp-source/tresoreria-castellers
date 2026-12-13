import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth, canManagePinyes } from '../App.jsx';
import { Spinner, Alert, useLoad, Modal, Input, Select, useToast, Pill } from '../components/ui.jsx';

/** Castells objectiu per tram: pinyes de referència que es copien a cada assaig o actuació */
export default function OficialsPage() {
  const { user } = useAuth();
  const toast = useToast();
  const trams = useLoad(() => api.get('/trams'));
  const tpl = useLoad(() => api.get('/admin/plantilles'));
  const [nouTram, setNouTram] = useState(null);
  const [nouCastell, setNouCastell] = useState(null);
  if (!canManagePinyes(user)) return <Alert type="error">No tens permís per veure els castells objectiu.</Alert>;
  if (trams.loading) return <Spinner />;
  const creaTram = async () => { try { await api.post('/trams', { nom: nouTram }); setNouTram(null); trams.reload(); } catch (e) { toast(e.message); } };
  const creaCastell = async () => {
    try { await api.post(`/esdeveniments/tram:${nouCastell.tram}/castells`, nouCastell.copia_de ? { copia_de: nouCastell.copia_de, nom: nouCastell.nom } : { nom: nouCastell.nom }); setNouCastell(null); trams.reload(); } catch (e) { toast(e.message); }
  };
  const esborraTram = async (t) => { if (!confirm(`Eliminar el tram «${t.nom}» i els seus ${t.castells.length} castells?`)) return; await api.del(`/trams/${t.id}`); trams.reload(); };
  const esborraCastell = async (t, c) => { if (!confirm(`Eliminar el ${c.nom} del tram «${t.nom}»?`)) return; await api.del(`/esdeveniments/${t.owner_id}/castells/${c.id}`); trams.reload(); };
  const tots = (trams.data || []).flatMap((t) => t.castells.map((c) => ({ ...c, tram: t.nom })));
  return (
    <div className="stack">
      <div className="row between"><div><h1>Castells objectiu</h1><p className="muted small" style={{ margin: 0 }}>Els castells que la colla es proposa a cada tram, amb la pinya, el tronc i el pom de referència. Des de qualsevol activitat es copien amb un clic, amb la gent ja col·locada. Només els veu la tècnica.</p></div>
        <button className="btn sm" onClick={() => setNouTram('')}>+ Nou tram</button></div>
      {(trams.data || []).length === 0 && <div className="card empty">Encara no hi ha cap tram. Crea'n un (per exemple «Temporada 2027» o «T1 2027») i afegeix-hi els castells.</div>}
      {(trams.data || []).map((t) => (
        <div key={t.id} className="card">
          <div className="row between"><h3>{t.nom}</h3><div className="row"><button className="btn sm secondary" onClick={() => setNouCastell({ tram: t.id, nom: '', copia_de: '' })}>+ Castell</button><button className="btn sm ghost" onClick={() => esborraTram(t)}>Elimina el tram</button></div></div>
          {t.castells.length === 0 && <div className="small muted">Cap castell encara.</div>}
          <div className="list">
            {t.castells.map((c) => (
              <div key={c.id} className="list-item">
                <div className="grow"><Link to={`/esdeveniments/${t.owner_id}/pinyes/${c.id}`}><b>{c.nom}</b></Link> <span className="muted small">{c.descripcio}</span></div>
                <Pill type={c.assignats === c.total ? 'ok' : 'warn'}>{c.assignats}/{c.total}</Pill>
                <Link className="btn sm secondary" to={`/esdeveniments/${t.owner_id}/pinyes/${c.id}`}>Edita la pinya</Link>
                <button className="btn sm ghost" onClick={() => esborraCastell(t, c)}>✕</button>
              </div>
            ))}
          </div>
        </div>
      ))}
      {nouTram !== null && (
        <Modal title="Nou tram" onClose={() => setNouTram(null)}>
          <Input label="Nom" value={nouTram} onChange={(e) => setNouTram(e.target.value)} placeholder="Temporada 2027" autoFocus />
          <button className="btn block" onClick={creaTram} disabled={!nouTram.trim()}>Crea</button>
        </Modal>
      )}
      {nouCastell && (
        <Modal title="Nou castell objectiu" onClose={() => setNouCastell(null)}>
          <Input label="Castell" value={nouCastell.nom} onChange={(e) => setNouCastell({ ...nouCastell, nom: e.target.value })} placeholder="3d7, 4d7a, p5…" autoFocus hint="S'usa la plantilla amb aquest nom; si no n'hi ha, es genera." />
          <Select label="O copia un castell ja fet (amb la gent)" value={nouCastell.copia_de} onChange={(e) => setNouCastell({ ...nouCastell, copia_de: e.target.value })} options={[['', '— Des de la plantilla —'], ...tots.map((c) => [c.id, `${c.nom} · ${c.tram}`])]} />
          <div className="tiny muted mb">Plantilles disponibles: {(tpl.data || []).map((t) => t.nom).join(', ')}</div>
          <button className="btn block" onClick={creaCastell} disabled={!nouCastell.nom.trim() && !nouCastell.copia_de}>Crea</button>
        </Modal>
      )}
    </div>
  );
}
