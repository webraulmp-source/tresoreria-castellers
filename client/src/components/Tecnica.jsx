import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, TIPUS, fmtShort, todayStr } from '../api.js';
import { can } from '../App.jsx';
import { Spinner, Alert, Pill, Modal, Input, useLoad, useToast } from './ui.jsx';

/** Eines de la tècnica compartides: lesions, historial de mides i historial de castells de cada membre */

/** Veu el tronc i les dades de tècnica dels altres (mateix criteri que el servidor) */
export const veuTronc = (u) => can(u, 'veure_tronc') || can(u, 'gestionar_pinyes') || can(u, 'assignar_posicions');
/** Lesió o baixa temporal vigent (el servidor només l'envia a qui la pot veure) */
export const lesionat = (m) => !!(m?.lesio_fins && m.lesio_fins >= todayStr());
export const ESTAT_CASTELL = { previst: ['Previst', ''], descarregat: ['Descarregat', 'ok'], carregat: ['Carregat', 'warn'], intent: ['Intent', 'bad'], intent_desmuntat: ['Intent desmuntat', 'bad'] };
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : '');

/** Pastilla «🩹 fins al 20/01» (amb el motiu al títol) */
export function LesioPill({ m, curt = false }) {
  if (!lesionat(m)) return null;
  return <span className="pill bad lesio-pill" title={`Lesió o baixa temporal fins al ${fmtShort(m.lesio_fins)}${m.lesio_motiu ? ` · ${m.lesio_motiu}` : ''}`}>🩹{curt ? '' : ` fins al ${fmtShort(m.lesio_fins).slice(0, 5)}`}</span>;
}

/** Marcar (o treure) una lesió o baixa temporal: data fins a quan i un motiu curt */
export function LesioModal({ m, onClose, onDesat }) {
  const toast = useToast();
  const [fins, setFins] = useState(lesionat(m) ? m.lesio_fins : '');
  const [motiu, setMotiu] = useState(lesionat(m) ? m.lesio_motiu || '' : '');
  const desa = async (treu = false) => {
    try { const r = await api.put(`/membres/${m.id}/lesio`, treu ? { fins: '' } : { fins, motiu }); toast(treu ? 'Lesió treta' : 'Lesió desada'); onDesat?.(r); onClose(); } catch (e) { toast(e.message); }
  };
  return (
    <Modal title="🩹 Lesió o baixa temporal" onClose={onClose}>
      <p className="small muted">Mentre duri, no surt als suggeriments de les pinyes i es marca allà on estigui col·locat/da. Només ho veuen la tècnica i la mateixa persona.</p>
      <Input label="Fins a" type="date" min={todayStr()} value={fins} onChange={(e) => setFins(e.target.value)} />
      <Input label="Motiu (opcional)" value={motiu} maxLength={120} onChange={(e) => setMotiu(e.target.value)} placeholder="Turmell, esquena…" />
      <div className="row"><button className="btn" disabled={!fins} onClick={() => desa()}>Desa</button>{lesionat(m) && <button className="btn ghost" onClick={() => desa(true)}>Treu la lesió</button>}</div>
    </Modal>
  );
}

/** Historial de mides: gràfica petita de l'alçada (SVG, sense llibreries) i taula de les darreres mesures */
export function Mesures({ mesures }) {
  const l = (mesures || []).filter((x) => x && x.data);
  if (!l.length) return <div className="tiny muted">Encara no hi ha mesures desades. Cada canvi d'alçada queda registrat amb la data.</div>;
  const punts = l.filter((x) => x.alcada_cm);
  let spark = null;
  if (punts.length > 1) {
    const W = 220, H = 48, P = 4;
    const t = punts.map((x) => new Date(`${x.data}T12:00:00`).getTime()); const v = punts.map((x) => x.alcada_cm);
    const [t0, t1, v0, v1] = [Math.min(...t), Math.max(...t), Math.min(...v), Math.max(...v)];
    const xy = punts.map((_, i) => [P + ((t[i] - t0) / Math.max(1, t1 - t0)) * (W - 2 * P), H - P - ((v[i] - v0) / Math.max(1, v1 - v0)) * (H - 2 * P)]);
    spark = (
      <svg className="mesures-spark" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Alçada de ${v[0]} a ${v[v.length - 1]} cm`}>
        <polyline points={xy.map((p) => p.map((n) => n.toFixed(1)).join(',')).join(' ')} />
        {xy.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="2.5"><title>{fmtShort(punts[i].data)}: {v[i]} cm</title></circle>)}
      </svg>
    );
  }
  const primera = punts[0], darrera = punts[punts.length - 1];
  return (
    <div className="mesures">
      {spark && <div className="row" style={{ gap: '.6rem' }}>{spark}<span className="small"><b>{darrera.alcada_cm - primera.alcada_cm >= 0 ? '+' : ''}{darrera.alcada_cm - primera.alcada_cm} cm</b> <span className="muted">des del {fmtShort(primera.data)}</span></span></div>}
      <table className="mesures-tbl">
        <thead><tr><th>Data</th><th>Alçada</th><th>Espatlla</th><th>Mans</th></tr></thead>
        <tbody>{[...l].reverse().slice(0, 8).map((x) => <tr key={x.data}><td>{fmtShort(x.data)}</td><td>{x.alcada_cm ?? '—'}</td><td>{x.alcada_espatlla_cm ?? '—'}</td><td>{x.alcada_mans_cm ?? '—'}</td></tr>)}</tbody>
      </table>
      {l.length > 8 && <div className="tiny muted">{l.length} mesures en total; es mostren les 8 darreres.</div>}
    </div>
  );
}

/**
 * Historial de castells d'un membre per temporada. `propi`: «Els meus castells» (el mateix casteller només rep les
 * pinyes publicades). `detall` (tècnica): també quantes vegades ha fet cada posició, per actuacions i assajos.
 */
export function HistorialCastells({ memberId, propi = false, detall = false }) {
  const [temporada, setTemporada] = useState('');
  const [tots, setTots] = useState(false);
  const h = useLoad(() => api.get(`/membres/${memberId}/historial${temporada ? `?temporada=${encodeURIComponent(temporada)}` : ''}`), [memberId, temporada]);
  if (h.loading) return <div className="card"><h3>{propi ? 'Els meus castells' : 'Historial de castells'}</h3><Spinner /></div>;
  if (h.error) return <div className="card"><h3>{propi ? 'Els meus castells' : 'Historial de castells'}</h3><Alert type="error">{h.error}</Alert></div>;
  const d = h.data; const r = d.resum;
  const items = tots ? d.items : d.items.slice(0, 12);
  const resultats = Object.entries(d.resultats || {}).filter(([k]) => k !== 'previst');
  return (
    <div className="card historial">
      <div className="row between">
        <h3 style={{ margin: 0 }}>{propi ? 'Els meus castells' : 'Historial de castells'}</h3>
        {d.temporades.length > 1 && <select value={d.temporada} onChange={(e) => setTemporada(e.target.value)} aria-label="Temporada">{d.temporades.map((t) => <option key={t} value={t}>Temporada {t}</option>)}</select>}
      </div>
      <div className="small mt-xs"><b>{r.castells}</b> {r.castells === 1 ? 'castell fet' : 'castells fets'} · {r.actuacions} {r.actuacions === 1 ? 'a actuació' : 'a actuacions'} · {r.assaigs} {r.assaigs === 1 ? 'a assaig' : 'a assajos'}{r.previstos ? <span className="muted"> · {r.previstos} {r.previstos === 1 ? 'previst' : 'previstos'}</span> : null}</div>
      {detall && d.posicions.length > 0 && (
        <table className="historial-pos mt">
          <thead><tr><th>Posició</th><th>Actuacions</th><th>Assajos</th><th>Total</th></tr></thead>
          <tbody>{d.posicions.map((p) => <tr key={p.posicio}><td>{cap(p.posicio)}</td><td>{p.actuacions}</td><td>{p.assaigs}</td><td><b>{p.total}</b></td></tr>)}</tbody>
        </table>
      )}
      {resultats.length > 0 && <div className="row mt-xs" style={{ gap: '.3rem' }}><span className="tiny muted">Resultats a les actuacions:</span>{resultats.map(([k, n]) => <Pill key={k} type={ESTAT_CASTELL[k]?.[1]}>{n} {(ESTAT_CASTELL[k]?.[0] || k).toLowerCase()}</Pill>)}</div>}
      {d.items.length === 0 && <div className="muted small mt">{propi ? 'Aquesta temporada encara no t\'han col·locat en cap pinya publicada.' : 'Aquesta temporada no ha estat col·locat/da en cap castell.'}</div>}
      <div className="list mt">
        {items.map((i) => (
          <Link key={i.castell_id} to={`/esdeveniments/${i.event_id}/pinyes/${i.castell_id}`} className="list-item historial-item">
            <div className="hist-data"><b>{fmtShort(i.event_data).slice(0, 5)}</b>{i.hora && <div className="tiny muted">{i.hora}</div>}</div>
            <div className="grow" style={{ minWidth: 0 }}>
              <div className="title">{i.castell} <span className="muted" style={{ fontWeight: 400 }}>· {i.posicio}</span></div>
              <div className="tiny muted ellipsis">{TIPUS[i.event_tipus]?.label || i.event_tipus} · {i.event_titol}</div>
            </div>
            {i.futur ? <Pill>previst</Pill> : i.event_tipus !== 'assaig' && i.estat !== 'previst' ? <Pill type={ESTAT_CASTELL[i.estat]?.[1]}>{ESTAT_CASTELL[i.estat]?.[0] || i.estat}</Pill> : null}
            {!i.publicat && <Pill type="warn">esborrany</Pill>}
          </Link>
        ))}
      </div>
      {d.items.length > 12 && <button className="btn sm ghost mt" onClick={() => setTots(!tots)}>{tots ? 'Mostra\'n menys' : `Mostra'ls tots (${d.items.length})`}</button>}
    </div>
  );
}
