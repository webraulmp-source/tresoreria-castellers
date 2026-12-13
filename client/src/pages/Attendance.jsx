import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, TIPUS } from '../api.js';
import { Spinner, Alert, useLoad, Avatar } from '../components/ui.jsx';

export default function AttendancePage() { return <div className="stack"><h1>Assistència</h1><AttendanceStats /></div>; }

/** Taula d'assistència per membre i temporada (es fa servir a Analítica) */
export function AttendanceStats() {
  const temporades = useLoad(() => api.get('/esdeveniments/temporades'));
  const [temporada, setTemporada] = useState('');
  const [tipus, setTipus] = useState('tots');
  const [sort, setSort] = useState('assistits');
  const data = useLoad(() => api.get(`/admin/assistencia?tipus=${tipus}${temporada ? `&temporada=${temporada}` : ''}`), [tipus, temporada]);
  const rows = [...(data.data || [])].sort((a, b) => sort === 'nom' ? a.nom_mostrar.localeCompare(b.nom_mostrar) : (b[sort] || 0) - (a[sort] || 0));
  const total = rows[0]?.total || 0;
  return (
    <div className="stack">
      <p className="small muted">Activitats ja fetes de la temporada. «Presents» surt de passar llista; «Confirmats» de les respostes a l'app.</p>
      <div className="row">
        <select value={temporada} onChange={(e) => setTemporada(e.target.value)} style={{ padding: '.4rem', borderRadius: 8, border: '1px solid var(--line)' }}><option value="">Temporada actual</option>{(temporades.data || []).map((t) => <option key={t} value={t}>{t}</option>)}</select>
        <button className={`chip ${tipus === 'tots' ? 'active' : ''}`} onClick={() => setTipus('tots')}>Tot</button>
        {['assaig', 'actuacio', 'diada'].map((k) => <button key={k} className={`chip ${tipus === k ? 'active' : ''}`} onClick={() => setTipus(k)}>{TIPUS[k].label}</button>)}
      </div>
      <Alert type="error">{data.error}</Alert>
      {data.loading && <Spinner />}
      {!data.loading && (
        <div className="card tbl-wrap">
          <table className="tbl">
            <thead><tr>
              <th onClick={() => setSort('nom')} style={{ cursor: 'pointer' }}>Casteller/a</th>
              <th className="right" onClick={() => setSort('assistits')} style={{ cursor: 'pointer' }}>Presents</th>
              <th className="right" onClick={() => setSort('confirmats')} style={{ cursor: 'pointer' }}>Confirmats</th>
              <th className="right hide-mobile">Absències</th>
              <th style={{ width: '30%' }} onClick={() => setSort('percentatge')}>% ({total} act.)</th>
            </tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td><Link to={`/membres/${r.id}`} className="row" style={{ color: 'inherit', flexWrap: 'nowrap' }}><Avatar name={r.nom_mostrar} /><span>{r.nom_mostrar}{r.es_canalla ? ' 🧒' : ''}<div className="tiny muted">{r.posicio_tronc}</div></span></Link></td>
                  <td className="right"><b>{r.assistits || 0}</b></td>
                  <td className="right">{r.confirmats || 0}</td>
                  <td className="right hide-mobile">{r.absents || 0}</td>
                  <td><div className="row" style={{ flexWrap: 'nowrap' }}><div className="bar grow"><div style={{ width: `${r.percentatge}%` }} /></div><span className="tiny">{r.percentatge}%</span></div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
