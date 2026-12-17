import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, fmtDateTime } from '../api.js';
import { Alert, Modal, Pill, useLoad, useToast } from './ui.jsx';

/** Text d'un document d'autorització i botó per acceptar-lo (per a un mateix o per a la canalla de qui és tutor/a) */
function AcceptaDocument({ item, onFet }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const { autoritzacio: d, member } = item;
  const accepta = async () => {
    setBusy(true);
    try { await api.post(`/autoritzacions/${d.id}/accepta`, { member_id: member.id, versio: d.versio }); toast('Acceptat. Gràcies!'); onFet(); }
    catch (e) { toast(e.message); if (e.status === 409) onFet(); } finally { setBusy(false); }
  };
  return (
    <div className="autoritzacio">
      <div className="row between"><b>{d.titol}</b>{!member.jo && <Pill type="primary">per a {member.nom_mostrar}</Pill>}</div>
      <div className="autoritzacio-text">{d.text}</div>
      <button className="btn block" onClick={accepta} disabled={busy}>{member.jo ? 'He llegit i ho accepto' : `Ho accepto com a tutor/a de ${member.nom_mostrar}`}</button>
      <div className="tiny muted mt center">Versió {d.versio}. Queda registrat qui ho accepta i quan.</div>
    </div>
  );
}

/**
 * Autoritzacions pendents d'acceptar (pròpies i de la canalla de qui és tutor/a).
 * `perfil`: targeta del perfil amb les pendents i les ja acceptades; si no, avís a l'inici (només si n'hi ha).
 */
export function AvisAutoritzacions({ perfil = false }) {
  const meves = useLoad(() => api.get('/autoritzacions/meves').catch(() => ({ pendents: [], acceptades: [] })));
  const [obert, setObert] = useState(false);
  const pendents = meves.data?.pendents || [];
  const acceptades = meves.data?.acceptades || [];
  const llista = pendents.length > 0 && (
    <Modal title="Autoritzacions pendents" onClose={() => setObert(false)}>
      <div className="stack">{pendents.map((it) => <AcceptaDocument key={`${it.autoritzacio.id}_${it.member.id}`} item={it} onFet={() => { meves.reload(); if (pendents.length <= 1) setObert(false); }} />)}</div>
    </Modal>
  );
  if (!perfil) {
    if (!pendents.length) return null;
    return (
      <>
        <div className="alert warn avis-autoritzacions">
          <span className="grow">Tens <b>{pendents.length}</b> {pendents.length === 1 ? 'autorització pendent' : 'autoritzacions pendents'} d'acceptar ({[...new Set(pendents.map((p) => p.autoritzacio.titol))].join(', ')}).</span>
          <button className="btn sm" onClick={() => setObert(true)}>Revisa-les</button>
        </div>
        {obert && llista}
      </>
    );
  }
  if (!pendents.length && !acceptades.length) return null;
  return (
    <div className="card">
      <h3>Autoritzacions</h3>
      {pendents.length > 0 && <Alert type="warn">Tens {pendents.length} {pendents.length === 1 ? 'document pendent' : 'documents pendents'} d'acceptar. <button className="btn sm" style={{ marginLeft: '.4rem' }} onClick={() => setObert(true)}>Llegeix i accepta</button></Alert>}
      <div className="list">
        {acceptades.map((a) => (
          <div key={`${a.autoritzacio.id}_${a.member.id}`} className="list-item">
            <span className="pill ok">✓</span>
            <div className="grow"><b>{a.autoritzacio.titol}</b>{!a.member.jo && <span className="muted"> · per a {a.member.nom_mostrar}</span>}<div className="tiny muted">Acceptat el {fmtDateTime(a.at)} · versió {a.autoritzacio.versio}</div></div>
          </div>
        ))}
      </div>
      {obert && llista}
    </div>
  );
}

/** Estat de les autoritzacions d'un membre (fitxa, vista de la junta) */
export function AutoritzacionsMembre({ memberId }) {
  const r = useLoad(() => api.get(`/autoritzacions/membre/${memberId}`).catch(() => []), [memberId]);
  if (!r.data?.length) return null;
  return (
    <div className="card">
      <h3>Autoritzacions</h3>
      <div className="list">
        {r.data.map((d) => (
          <div key={d.id} className="list-item">
            {d.acceptada ? <span className="pill ok">✓</span> : <span className="pill warn">!</span>}
            <div className="grow"><b>{d.titol}</b><div className="tiny muted">{d.acceptada ? `Acceptat el ${fmtDateTime(d.at)}${d.acceptat_per_nom ? ` per ${d.acceptat_per_nom}` : ''}` : d.versio_anterior ? `Pendent: va acceptar una versió anterior (ara és la ${d.versio})` : 'Pendent d\'acceptar'}</div></div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Enquestes obertes on encara no he votat (targeta de l'inici) */
export function EnquestesPendents() {
  const r = useLoad(() => api.get('/enquestes/pendents').catch(() => []));
  if (!r.data?.length) return null;
  return (
    <div className="card enquestes-pendents">
      <div className="row between"><h3 style={{ margin: 0 }}>Enquestes per respondre <span className="pill warn">{r.data.length}</span></h3><Link to="/enquestes" className="small">Totes →</Link></div>
      <div className="list">
        {r.data.slice(0, 4).map((e) => (
          <Link key={e.id} to={`/enquestes/${e.id}`} className="list-item">
            <div className="grow"><div className="title">{e.pregunta}</div><div className="tiny muted">{e.tanca_at ? `Tanca ${fmtDateTime(e.tanca_at)}` : 'Oberta'}{e.anonima ? ' · anònima' : ''}</div></div>
            <span className="btn sm">Vota</span>
          </Link>
        ))}
      </div>
    </div>
  );
}
