import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, TIPUS, MESOS, todayStr, fmtLong, cap } from '../api.js';
import { useAuth, canManageEvents as isStaff } from '../App.jsx';
import { Spinner, Alert, useLoad, Tabs } from '../components/ui.jsx';
import EventCard from '../components/EventCard.jsx';

const pad = (n) => String(n).padStart(2, '0');

export default function CalendarPage() {
  const { user } = useAuth();
  const nav = useNavigate();
  const [mode, setMode] = useState(localStorage.getItem('cal-mode') || 'llista');
  const [tipus, setTipus] = useState('tots');
  const today = todayStr();
  const [ym, setYm] = useState(today.slice(0, 7));
  const [sel, setSel] = useState(today);
  const [y, m] = ym.split('-').map(Number);
  const from = mode === 'mes' ? `${y}-${pad(m)}-01` : today;
  const to = mode === 'mes' ? `${y}-${pad(m)}-31` : undefined;
  const ev = useLoad(() => api.get(`/esdeveniments?from=${from}${to ? `&to=${to}` : ''}${tipus !== 'tots' ? `&tipus=${tipus}` : ''}`), [from, to, tipus]);
  const update = (r) => ev.setData((list) => list.map((e) => (e.id === r.id ? r : e)));
  const switchMode = (k) => { setMode(k); localStorage.setItem('cal-mode', k); };

  const byDay = useMemo(() => { const o = {}; for (const e of ev.data || []) (o[e.data] ||= []).push(e); return o; }, [ev.data]);

  const shiftMonth = (n) => { const d = new Date(y, m - 1 + n, 1); setYm(`${d.getFullYear()}-${pad(d.getMonth() + 1)}`); };
  const cells = useMemo(() => {
    const first = new Date(y, m - 1, 1);
    const start = (first.getDay() + 6) % 7; // dilluns = 0
    const out = [];
    for (let i = -start; i < 42 - start; i++) {
      const d = new Date(y, m - 1, 1 + i);
      out.push({ key: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, day: d.getDate(), other: d.getMonth() !== m - 1 });
    }
    return out;
  }, [y, m]);

  return (
    <div className="stack">
      <div className="row between">
        <h1>Calendari</h1>
        {isStaff(user) && <Link className="btn sm" to="/esdeveniments/nou">+ Nova activitat</Link>}
      </div>
      <Tabs tabs={[['llista', 'Properes'], ['mes', 'Mes']]} value={mode} onChange={switchMode} />
      <div className="row" style={{ gap: '.35rem' }}>
        <button className={`chip ${tipus === 'tots' ? 'active' : ''}`} onClick={() => setTipus('tots')}>Tot</button>
        {Object.entries(TIPUS).map(([k, t]) => <button key={k} className={`chip ${tipus === k ? 'active' : ''}`} onClick={() => setTipus(k)}><span className="typedot" style={{ background: t.color, marginRight: 5 }} />{t.label}</button>)}
      </div>
      <Alert type="error">{ev.error}</Alert>
      {ev.loading && <Spinner />}

      {mode === 'llista' && !ev.loading && (
        <div>
          {(ev.data || []).length === 0 && <div className="card empty">Cap activitat prevista.</div>}
          {(ev.data || []).map((e) => <EventCard key={e.id} ev={e} onChange={update} />)}
        </div>
      )}

      {mode === 'mes' && (
        <>
          <div className="row between">
            <button className="btn ghost sm" onClick={() => shiftMonth(-1)}>‹</button>
            <h2 style={{ margin: 0 }}>{cap(MESOS[m - 1])} {y}</h2>
            <button className="btn ghost sm" onClick={() => shiftMonth(1)}>›</button>
          </div>
          <div className="cal-grid">
            {['dl', 'dt', 'dc', 'dj', 'dv', 'ds', 'dg'].map((d) => <div key={d} className="dow">{d}</div>)}
            {cells.map((c) => (
              <div key={c.key} className={`cal-cell ${c.other ? 'other' : ''} ${c.key === today ? 'today' : ''} ${c.key === sel ? 'sel' : ''}`} onClick={() => setSel(c.key)} onDoubleClick={() => isStaff(user) && nav(`/esdeveniments/nou?data=${c.key}`)}>
                <div className="n">{c.day}</div>
                <div className="dots">{(byDay[c.key] || []).map((e) => <span key={e.id} className="typedot" style={{ background: (TIPUS[e.tipus] || TIPUS.altres).color }} />)}</div>
                {(byDay[c.key] || []).map((e) => <div key={e.id} className="evname" style={{ background: (TIPUS[e.tipus] || TIPUS.altres).color, opacity: e.cancelat ? .4 : 1 }}>{e.hora_inici && `${e.hora_inici} `}{e.titol}</div>)}
              </div>
            ))}
          </div>
          <div>
            <h3>{sel && cap(fmtLong(sel))}</h3>
            {(byDay[sel] || []).length === 0 && <div className="muted small">Cap activitat aquest dia.{isStaff(user) && <> <Link to={`/esdeveniments/nou?data=${sel}`}>Afegeix-ne una</Link></>}</div>}
            {(byDay[sel] || []).map((e) => <EventCard key={e.id} ev={e} onChange={update} />)}
          </div>
        </>
      )}
    </div>
  );
}
