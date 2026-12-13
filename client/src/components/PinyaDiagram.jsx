import React, { useRef, useState } from 'react';
import { tipusPosicio, TIPUS_POSICIO, etiquetaDe } from '../api.js';

export const PESTANYES = [['tot', 'Tot'], ['pinya', 'Pinya'], ['folre', 'Folre'], ['manilles', 'Manilles'], ['puntals', 'Puntals']];
/** El text no ha de quedar mai cap per avall: els rectangles són simètrics, així que girem 180° quan cal */
export const rotText = (r) => { let d = ((Number(r) || 0) % 360 + 360) % 360; if (d > 90 && d < 270) d -= 180; return d; };
/** Alçada que s'apila al tronc: fins a l'espatlla si la sabem; si no, aproximem amb el 82 % de l'alçada total */
export function alcadaUtil(p) {
  if (!p.member_id) return null;
  if (p.alcada_espatlla_cm) return { v: p.alcada_espatlla_cm, aprox: false };
  if (p.alcada_cm) return { v: Math.round(p.alcada_cm * 0.82), aprox: true };
  return null;
}
/** Què es dibuixa a cada pestanya. Les referències (escenari, església…) es veuen sempre per situar-se. */
export function visibleEnPestanya(p, tab) {
  if (['tronc', 'canalla', 'canta'].includes(p.grup) || (p.grup === 'baixos' && p.rengla === 'agulla')) return false;
  if (p.grup === 'referencia') return true;
  if (tab === 'tot') return true;
  if (tab === 'pinya') return p.grup === 'pinya' || p.grup === 'baixos';
  return p.grup === tab;
}

/**
 * Diagrama de la pinya. Props:
 *  posicions, tab ('tot'|'pinya'|'folre'|'manilles'|'puntals'), selectedIds (Set), onSelect(p, ev), showNames, userId,
 *  draggable (bool), onMove(id, x, y) durant l'arrossegament, onMoveEnd(id), hint (text sota el diagrama),
 *  onMarquee(ids, ev): selecció múltiple arrossegant pel fons (només si draggable), onBackground(ev): clic al fons.
 */
export default function PinyaDiagram({ posicions, tab = 'tot', selectedIds, onSelect, showNames = true, userId, draggable = false, onMove, onMoveEnd, onMarquee, onBackground, hint, legend = true, children }) {
  const wrapRef = useRef(null);
  const dragging = useRef(null);
  const marqueeRef = useRef(null);
  const [marquee, setMarquee] = useState(null);
  const shown = posicions.filter((p) => visibleEnPestanya(p, tab));
  const legendItems = TIPUS_POSICIO.filter((t) => t[0] !== 'referencia' && shown.some((p) => tipusPosicio(p)[0] === t[0]));
  const pct = (e) => {
    const r = wrapRef.current.getBoundingClientRect();
    return [Math.max(0, Math.min(100, ((e.clientX - r.left) / r.width) * 100)), Math.max(0, Math.min(100, ((e.clientY - r.top) / r.height) * 100))];
  };
  const onPointerDown = (p) => (e) => { if (!draggable) return; e.stopPropagation(); dragging.current = { id: p.id, moved: false }; e.currentTarget.setPointerCapture(e.pointerId); };
  const onBgDown = (e) => {
    if (e.target !== wrapRef.current) return;
    if (!draggable || !onMarquee) { onBackground?.(e); return; }
    const [x, y] = pct(e);
    marqueeRef.current = { x0: x, y0: y, x1: x, y1: y, shift: e.shiftKey, moved: false };
    setMarquee({ ...marqueeRef.current });
    wrapRef.current.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e) => {
    if (marqueeRef.current) {
      const [x, y] = pct(e);
      marqueeRef.current = { ...marqueeRef.current, x1: x, y1: y, moved: true };
      setMarquee({ ...marqueeRef.current });
      return;
    }
    if (!dragging.current || !wrapRef.current) return;
    const [x, y] = pct(e);
    dragging.current.moved = true;
    onMove?.(dragging.current.id, +Math.max(1, Math.min(99, x)).toFixed(1), +Math.max(1, Math.min(99, y)).toFixed(1));
  };
  const onPointerUp = (e) => {
    if (marqueeRef.current) {
      const m = marqueeRef.current; marqueeRef.current = null; setMarquee(null);
      if (m.moved) {
        const [ax, bx] = [Math.min(m.x0, m.x1), Math.max(m.x0, m.x1)], [ay, by] = [Math.min(m.y0, m.y1), Math.max(m.y0, m.y1)];
        onMarquee(shown.filter((p) => p.x >= ax && p.x <= bx && p.y >= ay && p.y <= by).map((p) => p.id), { shiftKey: m.shift });
      } else onBackground?.(e);
      return;
    }
    if (!dragging.current) return;
    const d = dragging.current; dragging.current = null; if (d.moved) onMoveEnd?.(d.id);
  };
  return (
    <div>
      <div className="pinya-wrap" ref={wrapRef} onPointerDown={onBgDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
        {shown.map((p) => {
          const t = tipusPosicio(p);
          const h = alcadaUtil(p);
          const sel = selectedIds?.has(p.id);
          const ref = p.grup === 'referencia';
          return (
            <div key={p.id} className={`pos ${p.grup} ${p.member_id ? 'assigned' : ''} ${sel ? 'sel' : ''} ${userId && p.member_id === userId ? 'me' : ''} ${p.disponibilitat && p.disponibilitat !== 'ok' ? `conflicte ${p.disponibilitat}` : ''}`}
              style={{ left: `${p.x}%`, top: `${p.y}%`, '--pc': t[2], '--sz': p.mida || 1, transform: `translate(-50%, -50%) rotate(${rotText(p.rot)}deg)` }}
              title={`${p.nom}${p.member_nom ? ` — ${p.member_nom}` : ''}${p.alcada_cm ? ` (${p.alcada_cm} cm)` : ''}${p.disponibilitat_text ? ` · ${p.disponibilitat_text}` : ''}`}
              onClick={(e) => { if (!dragging.current?.moved) onSelect?.(p, e); }} onPointerDown={onPointerDown(p)}>
              {ref ? <span>📍 {p.etiqueta || p.nom}</span>
                : p.member_id && showNames ? <><span>{p.member_nom?.split(' ')[0]}</span>{h && <span className="h">{h.v}{h.aprox ? '*' : ''}</span>}</>
                : <span>{etiquetaDe(p)}</span>}
            </div>
          );
        })}
        {marquee && <div className="marquee" style={{ left: `${Math.min(marquee.x0, marquee.x1)}%`, top: `${Math.min(marquee.y0, marquee.y1)}%`, width: `${Math.abs(marquee.x1 - marquee.x0)}%`, height: `${Math.abs(marquee.y1 - marquee.y0)}%` }} />}
        {children}
      </div>
      {legend && <div className="legend">{legendItems.map((t) => <span key={t[0]}><i style={{ background: t[2] }} />{t[1]}</span>)}</div>}
      {hint && <div className="tiny muted center mt">{hint}</div>}
    </div>
  );
}
