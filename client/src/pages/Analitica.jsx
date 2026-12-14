import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, TIPUS, fmtShort } from '../api.js';
import { useAuth, canSeeStats, canManagePinyes } from '../App.jsx';
import { Spinner, Alert, useLoad, Tabs, Pill } from '../components/ui.jsx';
import { AttendanceStats } from './Attendance.jsx';

/** Estats d'un castell amb etiqueta, color i si compta com a «fet» */
const ESTATS = [
  ['descarregat', 'Descarregat', '#2e7d32'],
  ['carregat', 'Carregat', '#f9a825'],
  ['intent', 'Intent', '#ef6c00'],
  ['intent_desmuntat', 'Intent desmuntat', '#c62828'],
  ['previst', 'Previst', '#9e9e9e'],
];
const ESTRUCTURA = { 1: 'Pilar', 2: 'Torre', 3: '3', 4: '4', 5: '5' };
const AMBIT = [['actuacions', 'Actuacions i diades'], ['assaig', 'Assajos'], ['tots', 'Tot']];
const enAmbit = (it, ambit) => (ambit === 'tots' ? true : ambit === 'assaig' ? it.event_tipus === 'assaig' : it.event_tipus !== 'assaig');

/** Barra apilada amb un segment per estat */
function BarraEstats({ counts, total }) {
  if (!total) return <div className="bar" />;
  return (
    <div className="bar stack-bar" title={ESTATS.map(([k, l]) => `${l}: ${counts[k] || 0}`).join(' · ')}>
      {ESTATS.map(([k, , c]) => (counts[k] ? <div key={k} style={{ width: `${(100 * counts[k]) / total}%`, background: c }} /> : null))}
    </div>
  );
}
const agrupa = (items, keyFn) => {
  const m = new Map();
  for (const it of items) { const k = keyFn(it); if (!m.has(k)) m.set(k, { key: k, total: 0, counts: {}, items: [] }); const g = m.get(k); g.total++; g.counts[it.estat] = (g.counts[it.estat] || 0) + 1; g.items.push(it); }
  return [...m.values()];
};

export default function AnaliticaPage() {
  const { user } = useAuth();
  const [tab, setTab] = useState('castells');
  const [q, setQ] = useState('');
  const temporades = useLoad(() => api.get('/esdeveniments/temporades'));
  const [temporada, setTemporada] = useState('');
  const [ambit, setAmbit] = useState('actuacions');
  const tronc = useLoad(() => (tab === 'tronc' ? api.get(`/admin/analitica/tronc${temporada ? `?temporada=${temporada}` : ''}`) : Promise.resolve(null)), [tab, temporada]);
  const data = useLoad(() => (tab === 'castells' ? api.get(`/admin/analitica/castells${temporada ? `?temporada=${temporada}` : ''}`) : Promise.resolve(null)), [tab, temporada]);
  const items = useMemo(() => (data.data?.items || []).filter((it) => enAmbit(it, ambit)), [data.data, ambit]);
  if (!canSeeStats(user)) return <Alert type="error">No tens permís per veure l'analítica.</Alert>;

  const totals = Object.fromEntries(ESTATS.map(([k]) => [k, items.filter((i) => i.estat === k).length]));
  const fets = items.filter((i) => i.estat !== 'previst');
  const perCastell = agrupa(fets, (i) => i.nom).sort((a, b) => (b.items[0].gamma - a.items[0].gamma) || (b.items[0].estructura - a.items[0].estructura) || a.key.localeCompare(b.key));
  const perGamma = agrupa(fets, (i) => i.gamma).sort((a, b) => b.key - a.key);
  const perActivitat = agrupa(fets, (i) => i.event_id).sort((a, b) => b.items[0].event_data.localeCompare(a.items[0].event_data));
  const pct = (n, d) => (d ? Math.round((100 * n) / d) : 0);

  return (
    <div className="stack">
      <div><h1>Analítica</h1><p className="muted small" style={{ margin: 0 }}>Assistència dels membres i castells per gamma i resultat, per temporada.</p></div>
      <Tabs tabs={[['castells', 'Castells'], ['assistencia', 'Assistència'], ...(canManagePinyes(user) ? [['tronc', 'Tronc i canalla']] : [])]} value={tab} onChange={setTab} />
      {tab === 'tronc' && (
        <div className="stack">
          <p className="small muted" style={{ margin: 0 }}>Quants castells de cada ha fet cada membre al tronc, als baixos o al pom de dalt. Compten les proves amb resultat (descarregat o carregat; els intents a part). Només ho veu la tècnica.</p>
          <div className="row">
            <select value={temporada} onChange={(e) => setTemporada(e.target.value)} style={{ padding: '.4rem', borderRadius: 8, border: '1px solid var(--line)' }}><option value="">Temporada actual</option>{(temporades.data || []).map((t) => <option key={t} value={t}>{t}</option>)}</select>
            {AMBIT.map(([k, l]) => <button key={k} className={`chip ${ambit === k ? 'active' : ''}`} onClick={() => setAmbit(k)}>{l}</button>)}
            <input placeholder="Cerca un membre…" value={q} onChange={(e) => setQ(e.target.value)} style={{ flex: 1, minWidth: 160, padding: '.45rem', border: '1px solid var(--line)', borderRadius: 10 }} />
          </div>
          <Alert type="error">{tronc.error}</Alert>
          {tronc.loading && <Spinner />}
          {tronc.data && (() => {
            const its = (tronc.data.items || []).filter((i) => enAmbit(i, ambit));
            const per = new Map();
            for (const i of its) {
              if (!per.has(i.member_id)) per.set(i.member_id, { id: i.member_id, nom: i.nom_mostrar, fets: new Map(), intents: new Map(), posicions: new Map(), total: 0, nIntents: 0 });
              const m = per.get(i.member_id); const fet = i.estat === 'descarregat' || i.estat === 'carregat';
              const bucket = fet ? m.fets : m.intents; bucket.set(i.castell, (bucket.get(i.castell) || 0) + 1);
              if (fet) m.total++; else m.nIntents++;
              const pos = i.posicio.replace(/ \d+$| (dreta|esquerra|única|del pilar|de l'agulla)$/i, '').toLowerCase(); m.posicions.set(pos, (m.posicions.get(pos) || 0) + 1);
            }
            const rows = [...per.values()].filter((m) => !q || m.nom.toLowerCase().includes(q.toLowerCase())).sort((a, b) => b.total - a.total || b.nIntents - a.nIntents || a.nom.localeCompare(b.nom));
            const chips = (map) => [...map.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
            return (
              <div className="card tbl-wrap">
                {rows.length === 0 && <div className="empty">Cap castell amb resultat on hi hagi gent col·locada al tronc o al pom.</div>}
                {rows.length > 0 && (
                  <table className="tbl">
                    <thead><tr><th>Membre</th><th className="right">Fets</th><th>Castells</th><th className="hide-mobile">Posicions</th></tr></thead>
                    <tbody>{rows.map((m) => (
                      <tr key={m.id}>
                        <td><Link to={`/membres/${m.id}`} style={{ color: 'inherit' }}><b>{m.nom}</b></Link></td>
                        <td className="right"><b>{m.total}</b>{m.nIntents > 0 && <div className="tiny muted">+{m.nIntents} int.</div>}</td>
                        <td><div className="row" style={{ gap: '.25rem' }}>{chips(m.fets).map(([c, n]) => <span key={c} className="pill ok">{n}× {c}</span>)}{chips(m.intents).map(([c, n]) => <span key={`i${c}`} className="pill warn" title="intents">{n}× {c}</span>)}</div></td>
                        <td className="hide-mobile small muted">{chips(m.posicions).map(([p, n]) => `${p} (${n})`).join(', ')}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                )}
              </div>
            );
          })()}
        </div>
      )}
      {tab === 'assistencia' && <AttendanceStats />}
      {tab === 'castells' && (
        <div className="stack">
          <div className="row">
            <select value={temporada} onChange={(e) => setTemporada(e.target.value)} style={{ padding: '.4rem', borderRadius: 8, border: '1px solid var(--line)' }}><option value="">Temporada actual</option>{(temporades.data || []).map((t) => <option key={t} value={t}>{t}</option>)}</select>
            {AMBIT.map(([k, l]) => <button key={k} className={`chip ${ambit === k ? 'active' : ''}`} onClick={() => setAmbit(k)}>{l}</button>)}
          </div>
          <Alert type="error">{data.error}</Alert>
          {data.loading && <Spinner />}
          {data.data && (
            <>
              <div className="card">
                <div className="grid3 tiles">
                  <div className="stat"><div className="v" style={{ color: '#2e7d32' }}>{totals.descarregat}</div><div className="l">descarregats</div></div>
                  <div className="stat"><div className="v" style={{ color: '#f9a825' }}>{totals.carregat}</div><div className="l">carregats</div></div>
                  <div className="stat"><div className="v" style={{ color: '#c62828' }}>{totals.intent + totals.intent_desmuntat}</div><div className="l">intents{totals.intent_desmuntat ? ` (${totals.intent_desmuntat} desmuntats)` : ''}</div></div>
                </div>
                <div className="row between small muted" style={{ marginTop: '.5rem' }}><span>{fets.length} castells amb resultat · {totals.previst} previstos sense resultat</span><span>{fets.length ? `${pct(totals.descarregat + totals.carregat, fets.length)} % completats` : ''}</span></div>
                <BarraEstats counts={totals} total={fets.length} />
                <div className="legend">{ESTATS.map(([k, l, c]) => <span key={k}><i style={{ background: c }} />{l}</span>)}</div>
              </div>

              <div className="card tbl-wrap">
                <h3>Per castell</h3>
                {perCastell.length === 0 && <div className="empty">Encara no hi ha castells amb resultat. El resultat es posa a la pissarra de cada activitat.</div>}
                {perCastell.length > 0 && (
                  <table className="tbl">
                    <thead><tr><th>Castell</th><th className="right">Fets</th><th className="right">Desc.</th><th className="right">Carr.</th><th className="right">Int.</th><th style={{ width: '32%' }}>Resultats</th></tr></thead>
                    <tbody>{perCastell.map((g) => (
                      <tr key={g.key}><td><b>{g.key}</b>{g.items[0].neta ? <span className="tiny muted"> neta</span> : null}</td><td className="right"><b>{g.total}</b></td><td className="right">{g.counts.descarregat || 0}</td><td className="right">{g.counts.carregat || 0}</td><td className="right">{(g.counts.intent || 0) + (g.counts.intent_desmuntat || 0)}</td><td><BarraEstats counts={g.counts} total={g.total} /></td></tr>
                    ))}</tbody>
                  </table>
                )}
              </div>

              <div className="card tbl-wrap">
                <h3>Per gamma</h3>
                {perGamma.length > 0 && (
                  <table className="tbl">
                    <thead><tr><th>Gamma</th><th className="right">Fets</th><th className="right">% descarregats</th><th style={{ width: '40%' }}>Resultats</th></tr></thead>
                    <tbody>{perGamma.map((g) => (
                      <tr key={g.key}><td><b>Gamma de {g.key}</b><div className="tiny muted">{[...new Set(g.items.map((i) => i.nom))].sort().join(', ')}</div></td><td className="right"><b>{g.total}</b></td><td className="right">{pct(g.counts.descarregat || 0, g.total)} %</td><td><BarraEstats counts={g.counts} total={g.total} /></td></tr>
                    ))}</tbody>
                  </table>
                )}
                {perGamma.length === 0 && <div className="empty">Sense dades.</div>}
              </div>

              <div className="card">
                <h3>Per activitat</h3>
                {perActivitat.length === 0 && <div className="empty">Sense dades.</div>}
                <div className="list">
                  {perActivitat.map((g) => { const ev = g.items[0]; const t = TIPUS[ev.event_tipus] || TIPUS.altres; return (
                    <Link key={g.key} to={`/esdeveniments/${ev.event_id}`} className="list-item" style={{ color: 'inherit' }}>
                      <div className="grow"><div className="row" style={{ gap: '.4rem' }}><span className="typedot" style={{ background: t.color }} /><b>{ev.event_titol}</b><span className="tiny muted">{fmtShort(ev.event_data)}{ev.event_lloc ? ` · ${ev.event_lloc}` : ''}</span></div>
                        <div className="row" style={{ gap: '.3rem', marginTop: '.25rem' }}>{g.items.map((i) => { const e = ESTATS.find((x) => x[0] === i.estat); return <span key={i.id} className="pill" style={{ background: e?.[2], color: '#fff' }}>{i.nom}</span>; })}</div>
                      </div>
                    </Link>); })}
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
