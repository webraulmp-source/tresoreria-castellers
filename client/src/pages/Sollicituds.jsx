import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, fmtShort, fmtDateTime } from '../api.js';
import { useAuth, canManageMembers } from '../App.jsx';
import { Spinner, Alert, useLoad, Modal, Switch, Pill, Tabs, useToast } from '../components/ui.jsx';

/** Sol·licituds d'alta que arriben pel formulari públic: la junta les aprova (crea el membre) o les rebutja */
export default function SollicitudsPage() {
  const { user } = useAuth();
  const toast = useToast();
  const r = useLoad(() => api.get('/sollicituds'));
  const [tab, setTab] = useState('pendent');
  const [aprova, setAprova] = useState(null);
  if (!canManageMembers(user)) return <Alert type="error">No tens permís per gestionar les sol·licituds d'alta.</Alert>;
  if (r.loading) return <Spinner />;
  const enllac = `${window.location.origin}/inscripcio`;
  const totes = r.data?.sollicituds || [];
  const rows = totes.filter((s) => (tab === 'pendent' ? s.estat === 'pendent' : s.estat !== 'pendent'));
  const copia = async () => { try { await navigator.clipboard.writeText(enllac); toast('Enllaç copiat'); } catch { prompt('Copia l\'enllaç del formulari:', enllac); } };
  const obre = async (v) => { try { await api.put('/sollicituds/config', { oberta: v }); r.reload(); toast(v ? 'Formulari obert' : 'Formulari tancat'); } catch (e) { toast(e.message); } };
  const fesAprova = async () => {
    try {
      const x = await api.post(`/sollicituds/${aprova.s.id}/aprova`, { convida: aprova.convida });
      setAprova(null); r.reload();
      if (x.invitacio?.error) { toast(x.invitacio.error); if (x.invitacio.url) prompt('No s\'ha pogut enviar el correu. Enllaç d\'invitació:', x.invitacio.url); }
      else if (x.invitacio?.simulated) prompt('Membre creat. El correu no s\'ha enviat (no hi ha SMTP configurat). Enllaç d\'invitació per passar-l\'hi:', x.invitacio.url);
      else toast(x.invitacio ? 'Membre creat i invitació enviada' : 'Membre creat');
    } catch (e) { toast(e.message); }
  };
  const rebutja = async (s) => { if (!confirm(`Rebutjar la sol·licitud de ${s.nom}?`)) return; try { await api.post(`/sollicituds/${s.id}/rebutja`); r.reload(); } catch (e) { toast(e.message); } };
  const elimina = async (s) => { if (!confirm(`Eliminar la sol·licitud de ${s.nom} i les seves dades?`)) return; try { await api.del(`/sollicituds/${s.id}`); r.reload(); } catch (e) { toast(e.message); } };
  const pendents = totes.filter((s) => s.estat === 'pendent').length;
  return (
    <div className="stack" style={{ maxWidth: 860 }}>
      <div><h1>Sol·licituds d'alta</h1><p className="muted small" style={{ margin: 0 }}>Qui vol entrar a la colla omple el formulari públic, sense compte. Quan n'aproves una es crea el membre amb aquestes dades.</p></div>
      <div className="card stack" style={{ gap: '.5rem' }}>
        <div className="small"><b>Enllaç del formulari</b> (per a la web, les xarxes o un codi QR):</div>
        <div className="row enllac-public"><code className="grow">{enllac}</code><button className="btn sm secondary" onClick={copia}>Copia</button><a className="btn sm ghost" href="/inscripcio" target="_blank" rel="noreferrer">Obre</a></div>
        <Switch label="Formulari obert" desc="Tanca'l si no voleu rebre sol·licituds (p. ex. fora de temporada)" checked={r.data?.oberta} onChange={obre} />
      </div>
      <Alert type="error">{r.error}</Alert>
      <Tabs tabs={[['pendent', `Pendents (${pendents})`], ['resoltes', 'Resoltes']]} value={tab} onChange={setTab} />
      {rows.length === 0 && <div className="card empty">{tab === 'pendent' ? 'No hi ha cap sol·licitud pendent.' : 'Encara no n\'hi ha cap de resolta.'}</div>}
      {rows.map((s) => (
        <div key={s.id} className="card sollicitud">
          <div className="row between">
            <div className="grow" style={{ minWidth: 0 }}><b>{s.nom} {s.cognoms}</b> {s.menor ? <Pill>menor</Pill> : null} {s.estat === 'aprovada' && <Pill type="ok">aprovada</Pill>}{s.estat === 'rebutjada' && <Pill type="bad">rebutjada</Pill>}
              <div className="tiny muted">{fmtDateTime(s.created_at)}</div></div>
            {s.estat === 'pendent' && <div className="row" style={{ gap: '.25rem' }}><button className="btn sm" onClick={() => setAprova({ s, convida: !!s.email })}>Aprova</button><button className="btn sm ghost" onClick={() => rebutja(s)}>Rebutja</button></div>}
            {s.estat === 'aprovada' && s.member_id && <Link className="btn sm secondary" to={`/membres/${s.member_id}`}>Fitxa</Link>}
            <button className="btn sm ghost" style={{ color: 'var(--bad)' }} onClick={() => elimina(s)} aria-label="Elimina">✕</button>
          </div>
          <div className="sollicitud-dades small">
            {s.email && <div>✉️ <a href={`mailto:${s.email}`}>{s.email}</a></div>}
            {s.telefon && <div>📞 <a href={`tel:${s.telefon}`}>{s.telefon}</a></div>}
            {s.data_naixement && <div>🎂 {fmtShort(s.data_naixement)}</div>}
            {s.menor ? <div>👪 Tutor/a: <b>{s.tutor_nom}</b>{s.tutor_telefon && <> · <a href={`tel:${s.tutor_telefon}`}>{s.tutor_telefon}</a></>}</div> : null}
            {s.com_ens_has_conegut && <div className="muted">Ens ha conegut per: {s.com_ens_has_conegut}</div>}
          </div>
          {s.comentari && <p className="pre-wrap small sollicitud-comentari">{s.comentari}</p>}
        </div>
      ))}
      {aprova && (
        <Modal title={`Aprovar ${aprova.s.nom}`} onClose={() => setAprova(null)}>
          <p className="small">Es crearà el membre <b>{aprova.s.nom} {aprova.s.cognoms}</b>{aprova.s.menor ? ' com a canalla (el tutor/a queda com a contacte d\'emergència; després vincula el compte del tutor a la seva fitxa)' : ''} amb rol de casteller. Després podràs completar la fitxa.</p>
          {aprova.s.email ? <Switch label="Envia-li la invitació a l'app" desc={aprova.s.email} checked={aprova.convida} onChange={(v) => setAprova({ ...aprova, convida: v })} /> : <p className="small muted">No ha deixat correu: no se li pot enviar la invitació.</p>}
          <button className="btn block mt" onClick={fesAprova}>Aprova i crea el membre</button>
        </Modal>
      )}
    </div>
  );
}
