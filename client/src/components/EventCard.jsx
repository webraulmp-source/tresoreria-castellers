import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, TIPUS, DIES_CURT, MESOS, parseDate, todayStr } from '../api.js';
import { useToast } from './ui.jsx';

export function Rsvp({ ev, onChange, compact }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const cur = ev.la_meva?.resposta;
  const past = ev.data < todayStr();
  const closed = !ev.assistencia_oberta || ev.cancelat || past;
  const send = async (resposta) => {
    if (busy || closed) return;
    setBusy(true);
    try { const r = await api.post(`/esdeveniments/${ev.id}/assistencia`, { resposta, comentari: ev.la_meva?.comentari || '', hora_arribada_prevista: ev.la_meva?.hora_arribada_prevista || '', hora_sortida_prevista: ev.la_meva?.hora_sortida_prevista || '' }); onChange?.(r); toast(resposta === 'si' ? 'Apuntat/da! Ens veiem allà 💪' : resposta === 'no' ? 'Apuntat que no vindràs' : 'Apuntat com a «potser»'); }
    catch (e) { toast(e.message); } finally { setBusy(false); }
  };
  if (closed && !cur) return past ? null : <div className="small muted" style={{ marginTop: '.4rem' }}>Confirmacions tancades</div>;
  return (
    <div className="rsvp" style={compact ? { marginTop: '.35rem' } : undefined}>
      <button className={`si ${cur === 'si' ? 'active' : ''}`} disabled={closed} onClick={(e) => { e.preventDefault(); e.stopPropagation(); send('si'); }}>✓ Vinc</button>
      <button className={`potser ${cur === 'potser' ? 'active' : ''}`} disabled={closed} onClick={(e) => { e.preventDefault(); e.stopPropagation(); send('potser'); }}>? Potser</button>
      <button className={`no ${cur === 'no' ? 'active' : ''}`} disabled={closed} onClick={(e) => { e.preventDefault(); e.stopPropagation(); send('no'); }}>✕ No vinc</button>
    </div>
  );
}

export function DateBox({ date }) {
  const d = parseDate(date);
  return <div className="date"><span className="w">{DIES_CURT[d.getDay()]}</span><span className="d">{d.getDate()}</span><span className="m">{MESOS[d.getMonth()].slice(0, 3)}</span></div>;
}

export function Counts({ a }) {
  return <div className="counts"><span>✓ <b>{a.si}</b></span><span>? <b>{a.potser}</b></span><span>✕ <b>{a.no}</b></span>{a.tard > 0 && <span>· tard <b>{a.tard}</b></span>}{a.abans > 0 && <span>· marxen abans <b>{a.abans}</b></span>}{a.reals > 0 && <span>· presents <b>{a.reals}</b></span>}</div>;
}

export default function EventCard({ ev, onChange, showRsvp = true }) {
  const t = TIPUS[ev.tipus] || TIPUS.altres;
  return (
    <Link to={`/esdeveniments/${ev.id}`} className={`card clickable ev ${ev.cancelat ? 'cancelat' : ''}`} style={{ color: 'inherit', display: 'flex' }}>
      <DateBox date={ev.data} />
      <div className="body">
        <div className="row" style={{ gap: '.4rem' }}>
          <span className="typedot" style={{ background: t.color }} /><span className="tiny muted">{t.label}</span>
          {ev.cancelat ? <span className="pill bad">Cancel·lat</span> : null}
          {ev.visible === 0 && <span className="pill">Esborrany</span>}
          {ev.la_meva?.hora_arribada && <span className="pill ok">✓ arribat {ev.la_meva.hora_arribada}</span>}
          {ev.la_meva?.hora_arribada_prevista && ev.la_meva.resposta !== 'no' && <span className="pill warn">⏰ arribo {ev.la_meva.hora_arribada_prevista}</span>}
          {ev.la_meva?.hora_sortida_prevista && ev.la_meva.resposta !== 'no' && <span className="pill warn">⏰ marxo {ev.la_meva.hora_sortida_prevista}</span>}
          {(ev.vinculats || []).map((v) => <span key={v.id} className={`pill ${v.resposta === 'si' ? 'ok' : v.resposta === 'no' ? 'bad' : v.resposta === 'potser' ? 'warn' : ''}`}>{v.nom_mostrar.split(' ')[0]}: {v.resposta ? { si: 've', no: 'no ve', potser: 'potser' }[v.resposta] : 'sense resposta'}</span>)}
          {ev.les_meves_posicions?.length > 0 && <span className="pill primary">📍 {ev.les_meves_posicions.map((p) => `${p.castell}: ${p.posicio}`).join(' · ')}</span>}
        </div>
        <span className="title">{ev.titol}</span>
        <div className="small muted">{[ev.hora_inici && `${ev.hora_inici}${ev.hora_fi ? `–${ev.hora_fi}` : ''}`, ev.lloc].filter(Boolean).join(' · ')}</div>
        {ev.castells_previstos && <div className="small">🏰 {ev.castells_previstos}</div>}
        <Counts a={ev.assistencia} />
        {showRsvp && <Rsvp ev={ev} onChange={onChange} compact />}
      </div>
    </Link>
  );
}
