import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, fmtShort } from '../api.js';
import { useAuth, canManageMembers, can } from '../App.jsx';
import { Spinner, Alert, useLoad } from '../components/ui.jsx';

/** Llistat per a l'assegurança o la federació: membres actius amb DNI, naixement i edat, en pantalla i en CSV */
export default function AssegurancaPage() {
  const { user, status } = useAuth();
  const [assistents, setAssistents] = useState(false);
  const [temporada, setTemporada] = useState(status?.temporada || String(new Date().getFullYear()));
  const q = `?temporada=${encodeURIComponent(temporada)}${assistents ? '&assistents=1' : ''}`;
  const r = useLoad(() => api.get(`/llistats/asseguranca${q}`), [q]);
  if (!canManageMembers(user) || !can(user, 'veure_dades_personals')) return <Alert type="error">Cal el permís de gestionar membres i el de veure dades personals.</Alert>;
  const d = r.data;
  return (
    <div className="stack">
      <div className="row between"><div><h1>Llistat per a l'assegurança</h1><p className="muted small" style={{ margin: 0 }}>Membres actius amb les dades que demanen l'assegurança o la federació. Són dades personals: tracta el fitxer amb cura i no el reenviïs més del necessari.</p></div>
        <a className="btn sm" href={`/api/llistats/asseguranca.csv${q}`}>Descarrega el CSV</a></div>
      <div className="card row">
        <label className="check small"><input type="checkbox" checked={assistents} onChange={(e) => setAssistents(e.target.checked)} /> Només qui ha vingut almenys a una activitat de la temporada</label>
        {assistents && <label className="small row" style={{ gap: '.35rem' }}>Temporada <input className="input-simple" style={{ width: '6rem' }} value={temporada} onChange={(e) => setTemporada(e.target.value.replace(/[^\d-]/g, '').slice(0, 9))} /></label>}
      </div>
      <Alert type="error">{r.error}</Alert>
      {r.loading && <Spinner />}
      {d && (
        <>
          <div className="row small">
            <span><b>{d.files.length}</b> membres</span>
            {d.sense_dni > 0 && <span className="pill warn">{d.sense_dni} sense DNI</span>}
            {d.sense_naixement > 0 && <span className="pill warn">{d.sense_naixement} sense data de naixement</span>}
          </div>
          <div className="card tbl-wrap">
            <table className="tbl llistat-asseguranca">
              <thead><tr><th>Nom</th><th>DNI</th><th>Naixement</th><th className="right">Edat</th><th>Telèfon</th><th>Correu</th><th>Alta</th></tr></thead>
              <tbody>
                {d.files.map((m) => (
                  <tr key={m.id}>
                    <td><Link to={`/membres/${m.id}`}><b>{m.cognoms ? `${m.cognoms}, ${m.nom}` : m.nom}</b></Link>{m.es_canalla ? <div className="tiny muted">canalla{m.tutors ? ` · tutors: ${m.tutors}` : ''}</div> : null}</td>
                    <td>{m.dni || <span className="pill warn">falta</span>}</td>
                    <td>{m.data_naixement ? fmtShort(m.data_naixement) : <span className="pill warn">falta</span>}</td>
                    <td className="right">{m.edat ?? '—'}</td>
                    <td className="nowrap">{m.telefon}</td>
                    <td className="small">{m.email}</td>
                    <td className="nowrap">{m.data_alta ? fmtShort(m.data_alta) : ''}</td>
                  </tr>
                ))}
                {d.files.length === 0 && <tr><td colSpan="7" className="empty">Cap membre.</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
