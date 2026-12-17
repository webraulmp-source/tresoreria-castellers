import React from 'react';
import { Link } from 'react-router-dom';
import { api, todayStr } from '../api.js';
import { useAuth, isStaff, canSeeStats, canManageEvents, canManageMembers, canSend } from '../App.jsx';
import { Spinner, Alert, useLoad } from '../components/ui.jsx';
import EventCard from '../components/EventCard.jsx';
import { AvisAutoritzacions, EnquestesPendents } from '../components/Junta.jsx';

export default function Dashboard() {
  const { user, status } = useAuth();
  const ev = useLoad(() => api.get(`/esdeveniments?upcoming=1&limit=40`));
  const dash = useLoad(() => (canSeeStats(user) ? api.get('/admin/dashboard').catch(() => null) : Promise.resolve(null)));
  const update = (r) => ev.setData((list) => list.map((e) => (e.id === r.id ? r : e)));

  if (ev.loading) return <Spinner />;
  const list = ev.data || [];
  const pendents = list.filter((e) => e.id !== list[0]?.id && (!e.la_meva || (e.vinculats || []).some((v) => !v.resposta)) && e.assistencia_oberta && !e.cancelat);
  const properes = list.slice(1, 7);
  const d = dash.data;
  const hora = new Date().getHours();
  const salut = hora < 6 ? 'Bona nit' : hora < 14 ? 'Bon dia' : hora < 21 ? 'Bona tarda' : 'Bona nit';

  const aside = (d && canSeeStats(user)) || isStaff(user);
  return (
    <div className="stack">
      <div>
        <h1>{salut}, {user.nom}!</h1>
        <p className="muted">{status.colla} · temporada {d?.temporada || status.temporada || new Date().getFullYear()}</p>
      </div>
      <Alert type="error">{ev.error}</Alert>
      <AvisAutoritzacions />
      {!status.channels?.push && user.rol === 'admin' && <Alert type="warn">Les notificacions push no estan configurades. Ves a <Link to="/configuracio">Configuració</Link> per veure com activar-les.</Alert>}
      <div className="dash">
      <div className="stack">

      {list[0] && (
        <div>
          <h2>{list[0].data === todayStr() ? 'Avui' : 'Propera activitat'}</h2>
          <EventCard ev={list[0]} onChange={update} />
        </div>
      )}

      <EnquestesPendents />

      {pendents.length > 0 && (
        <div>
          <h2>Pendents de respondre <span className="pill warn">{pendents.length}</span></h2>
          <p className="small muted">Digues si vindràs: així la tècnica pot preparar les pinyes.</p>
          {pendents.slice(0, 3).map((e) => <EventCard key={e.id} ev={e} onChange={update} />)}
        </div>
      )}

      <div>
        <div className="row between"><h2>Properes activitats</h2><Link to="/calendari" className="small">Veure el calendari →</Link></div>
        {properes.length === 0 && <div className="card empty">No hi ha activitats programades.{canManageEvents(user) && <><br /><Link to="/esdeveniments/nou">Crea'n una</Link></>}</div>}
        {properes.map((e) => <EventCard key={e.id} ev={e} onChange={update} />)}
      </div>

      </div>
      {aside && (
        <div className="stack dash-aside">
          {isStaff(user) && (
            <div className="card">
              <h3>Gestió</h3>
              <div className="accions">
                {canManageEvents(user) && <Link className="btn sm" to="/esdeveniments/nou">+ Nova activitat</Link>}
                {canSend(user) && <Link className="btn sm secondary" to="/missatge">Enviar missatge</Link>}
                {canSeeStats(user) && <Link className="btn sm secondary" to="/analitica">Analítica</Link>}
                {canManageMembers(user) && <Link className="btn sm secondary" to="/membres/nou">+ Nou membre</Link>}
                {canManageMembers(user) && <Link className="btn sm secondary" to="/membres">Membres</Link>}
              </div>
            </div>
          )}
          {d && canSeeStats(user) && (
            <div className="card">
              <h3>La colla</h3>
              <div className="stat"><div className="v">{d.membres.n}</div><div className="l">membres actius</div></div>
              <div className="stat"><div className="v">{d.properes}</div><div className="l">activitats properes</div></div>
              <div className="stat"><div className="v">{d.mitjana_assistencia ?? '–'}</div><div className="l">mitjana d'assistents</div></div>
            </div>
          )}
        </div>
      )}
      </div>
    </div>
  );
}
