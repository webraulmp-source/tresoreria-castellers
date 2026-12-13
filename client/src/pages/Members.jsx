import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, nomRol } from '../api.js';
import { useAuth, canManageMembers, canSeeMembers } from '../App.jsx';
import { Spinner, Alert, useLoad, Avatar, Pill } from '../components/ui.jsx';

export default function MembersPage() {
  const { user, status } = useAuth();
  const [q, setQ] = useState('');
  const [inactius, setInactius] = useState(false);
  const m = useLoad(() => api.get(`/membres${inactius ? '?inactius=1' : ''}`), [inactius]);
  if (m.loading) return <Spinner />;
  if (!canSeeMembers(user)) return <div className="stack"><h1>Membres</h1><div className="card muted">El teu rol no té permís per veure la llista de membres de la colla. Si et cal, demana-ho a l'administració.</div></div>;
  const list = (m.data || []).filter((x) => !q || `${x.nom} ${x.cognoms} ${x.malnom} ${x.posicio_tronc}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="stack">
      <div className="row between"><h1>Membres <span className="muted" style={{ fontSize: '1rem', fontWeight: 400 }}>({list.length})</span></h1>
        {canManageMembers(user) && <div className="row"><a className="btn sm ghost" href="/api/membres/export/csv">CSV</a><Link className="btn sm" to="/membres/nou">+ Nou membre</Link></div>}
      </div>
      <Alert type="error">{m.error}</Alert>
      <div className="row">
        <input placeholder="Cerca per nom, malnom o posició…" value={q} onChange={(e) => setQ(e.target.value)} style={{ flex: 1, padding: '.6rem', border: '1px solid var(--line)', borderRadius: 10 }} />
        {canManageMembers(user) && <label className="check small"><input type="checkbox" checked={inactius} onChange={(e) => setInactius(e.target.checked)} /> Baixes</label>}
      </div>
      <div className="card list">
        {list.map((x) => (
          <Link key={x.id} to={`/membres/${x.id}`} className="list-item">
            <Avatar name={x.nom_mostrar} />
            <div className="grow" style={{ minWidth: 0 }}>
              <div className="title">{x.nom} {x.cognoms}{x.malnom && <span className="muted" style={{ fontWeight: 400 }}> «{x.malnom}»</span>}{!x.actiu ? <Pill type="bad">baixa</Pill> : null}{x.bloquejat ? <Pill type="bad">bloquejat</Pill> : null}</div>
              <div className="tiny muted">{[x.posicio_tronc, ...(x.posicions_pinya || [])].filter(Boolean).join(', ') || '—'}{x.es_canalla ? ' · canalla' : ''}</div>
            </div>
            {x.rol !== 'casteller' && <Pill type="primary">{nomRol(status.rols, x.rol)}</Pill>}
            {canManageMembers(user) && x.te_compte === false && <Pill type="warn">sense compte</Pill>}
            {x.telefon && <a className="iconbtn" style={{ color: 'var(--primary)' }} href={`tel:${x.telefon}`} onClick={(e) => e.stopPropagation()} title="Truca">📞</a>}
          </Link>
        ))}
        {list.length === 0 && <div className="empty">Cap membre.</div>}
      </div>
    </div>
  );
}
