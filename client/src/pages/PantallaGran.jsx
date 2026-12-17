import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api, fmtLong, todayStr } from '../api.js';
import { useAuth } from '../App.jsx';
import { Spinner, Alert, useLoad } from '../components/ui.jsx';
import PinyaDiagram from '../components/PinyaDiagram.jsx';
import { TroncTable } from './Pinya.jsx';

const aMin = (h) => { const m = /^(\d{2}):(\d{2})$/.exec(h || ''); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
const hhmm = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
/**
 * Prova que toca ara (només el dia de l'activitat): la que està en marxa segons l'hora i la durada
 * o, si no n'hi ha cap, la de l'hora més propera. Els altres dies, la primera.
 */
export function provaActual(proves, esAvui, ara) {
  if (!esAvui) return 0;
  const amb = proves.map((c, i) => [i, aMin(c.hora), c.durada || 5]).filter(([, m]) => m !== null);
  if (!amb.length) return 0;
  const enMarxa = amb.filter(([, m, d]) => m <= ara && ara < m + d).pop();
  if (enMarxa) return enMarxa[0];
  return amb.reduce((best, x) => (Math.abs(x[1] - ara) < Math.abs(best[1] - ara) ? x : best))[0];
}

/**
 * Pantalla gran per a l'assaig (tele o projector): la prova que toca, amb l'hora, el dibuix de la pinya i la taula
 * del tronc en gran. ‹ › o les fletxes del teclat canvien de prova; Esc torna a l'activitat. Es refresca cada minut.
 * Cadascú hi veu el mateix que a l'app (el tronc, només qui el pot veure; les pinyes en esborrany, només la tècnica).
 */
export default function PantallaGranPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const { user } = useAuth();
  const ev = useLoad(() => api.get(`/esdeveniments/${id}`), [id]);
  const cs = useLoad(() => api.get(`/esdeveniments/${id}/castells`), [id]);
  const [idx, setIdx] = useState(null);
  const [ara, setAra] = useState(() => new Date());
  const nRef = useRef(0);
  const surt = () => { if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {}); nav(`/esdeveniments/${id}`); };
  const surtRef = useRef(surt); surtRef.current = surt;
  // Rellotge i dades fresques cada minut (per si la tècnica canvia res durant l'assaig)
  useEffect(() => { const t = setInterval(() => { setAra(new Date()); cs.reload(); }, 60 * 1000); return () => clearInterval(t); }, [id]);
  useEffect(() => {
    const h = (e) => {
      if (e.target.matches?.('input, textarea, select')) return;
      if (['ArrowRight', 'PageDown', ' '].includes(e.key)) { e.preventDefault(); setIdx((i) => Math.min(nRef.current - 1, (i ?? 0) + 1)); }
      else if (['ArrowLeft', 'PageUp'].includes(e.key)) { e.preventDefault(); setIdx((i) => Math.max(0, (i ?? 0) - 1)); }
      else if (e.key === 'Escape' && !document.fullscreenElement) surtRef.current();
    };
    window.addEventListener('keydown', h);
    const abans = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', h); document.body.style.overflow = abans; };
  }, []);
  const esAvui = ev.data?.data === todayStr();
  const minuts = ara.getHours() * 60 + ara.getMinutes();
  // En carregar, la prova que toca ara
  useEffect(() => { if (cs.data && ev.data && idx === null) setIdx(provaActual(cs.data, esAvui, minuts)); }, [cs.data, ev.data]);

  if (ev.loading || cs.loading) return <div className="pantalla-gran"><Spinner /></div>;
  if (ev.error || cs.error) return <div className="pantalla-gran"><Alert type="error">{ev.error || cs.error}</Alert><button className="btn" onClick={surt}>Torna</button></div>;
  const proves = cs.data || [];
  nRef.current = proves.length;
  const i = Math.min(Math.max(0, idx ?? 0), Math.max(0, proves.length - 1));
  const c = proves[i];
  const seguent = proves[i + 1];
  const actual = provaActual(proves, esAvui, minuts);
  const posicions = c?.posicions || [];
  const tePinya = posicions.some((p) => !['tronc', 'canalla', 'canta', 'referencia'].includes(p.grup));
  const teTronc = !c?.tronc_ocult && posicions.some((p) => ['baixos', 'tronc', 'canalla'].includes(p.grup));
  const mode = c?.neta ? 'neta' : 'complet';
  const pantallaCompleta = () => { if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {}); else document.documentElement.requestFullscreen?.().catch(() => {}); };
  return (
    <div className="pantalla-gran">
      <header className="pg-cap">
        <div className="pg-ev"><b>{ev.data.titol}</b> <span>· {fmtLong(ev.data.data)}</span></div>
        <div className="pg-rellotge">{hhmm(ara)}</div>
        {esAvui && i !== actual && <button className="btn sm secondary" onClick={() => setIdx(actual)}>Ara</button>}
        <button className="btn sm ghost" onClick={pantallaCompleta} title="Pantalla completa">⛶</button>
        <button className="btn sm ghost" onClick={surt} title="Surt (Esc)">✕</button>
      </header>
      {!c ? <div className="pg-buit">Encara no hi ha cap prova a la pissarra.</div> : <>
        <div className="pg-prova">
          <button className="pg-fletxa" onClick={() => setIdx(Math.max(0, i - 1))} disabled={i === 0} aria-label="Prova anterior">‹</button>
          <div className="pg-titol">
            <div className="pg-hora">{c.hora || ''}{esAvui && i === actual && c.hora ? <span className="pg-ara">ara</span> : null}</div>
            <div className="pg-nom">{c.nom}</div>
            {(c.descripcio && c.descripcio !== c.nom) || c.neta ? <div className="pg-desc">{[c.descripcio !== c.nom && c.descripcio, c.neta && 'prova neta'].filter(Boolean).join(' · ')}</div> : null}
            {c.notes && <div className="pg-notes">{c.notes}</div>}
            <div className="pg-pas">Prova {i + 1} de {proves.length}{seguent ? ` · Després: ${seguent.nom}${seguent.hora ? ` a les ${seguent.hora}` : ''}` : ' · És l\'última'}</div>
          </div>
          <button className="pg-fletxa" onClick={() => setIdx(Math.min(proves.length - 1, i + 1))} disabled={i >= proves.length - 1} aria-label="Prova següent">›</button>
        </div>
        <div className={`pg-cos ${tePinya && teTronc ? 'dos' : ''}`}>
          {tePinya && <div className="pg-diagrama"><PinyaDiagram posicions={posicions} tab="tot" showNames userId={user.id} legend={false} zoomable={false} /></div>}
          {teTronc && <div className="pg-tronc"><TroncTable compacte posicions={posicions} userId={user.id} mode={mode} falques={(c.falques && c.falques[mode]) || {}} /></div>}
          {!tePinya && !teTronc && <div className="pg-buit">{c.tronc_ocult && posicions.length ? 'Prova de tronc: la tècnica avisa cadascú de la seva posició.' : 'Prova sense pinya'}</div>}
        </div>
        <div className="pg-punts">{proves.map((x, j) => <button key={x.id} className={`${j === i ? 'actiu' : ''} ${esAvui && j === actual ? 'ara' : ''}`} onClick={() => setIdx(j)} title={`${x.hora ? `${x.hora} · ` : ''}${x.nom}`} aria-label={x.nom} />)}</div>
      </>}
    </div>
  );
}
