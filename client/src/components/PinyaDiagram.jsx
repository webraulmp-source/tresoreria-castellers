import React, { useRef } from 'react';
import { tipusPosicio, TIPUS_POSICIO } from '../api.js';

export const PESTANYES = [['tot', 'Tot'], ['pinya', 'Pinya'], ['folre', 'Folre'], ['manilles', 'Manilles']];
const short = (n) => String(n || '').replace(/^(Primeres|Segones|Terceres) mans/, (m) => (m.startsWith('P') ? '1es mans' : m.startsWith('S') ? '2es mans' : '3es mans')).replace('Crossa ', 'Cr. ').replace('Contrafort', 'Ctf.').replace('Lateral', 'Lat.').replace(/esquerra|esquerre/, 'esq').replace(/dreta|dret/, 'dr').replace('Folre: ', 'F ').replace('Manilles: ', 'M ');
/** El text no ha de quedar mai cap per avall: els rectangles són simètrics, així que girem 180° quan cal */
export const rotText = (r) => { let d = ((Number(r) || 0) % 360 + 360) % 360; if (d > 90 && d < 270) d -= 180; return d; };
/** Alçada que s'apila al tronc: fins a l'espatlla si la sabem; si no, aproximem amb el 82 % de l'alçada total */
export function alcadaUtil(p) {
  if (!p.member_id) return null;
  if (p.alcada_espatlla_cm) return { v: p.alcada_espatlla_cm, aprox: false };
  if (p.alcada_cm) return { v: Math.round(p.alcada_cm * 0.82), aprox: true };
  return null;
}
export function visibleEnPestanya(p, tab) {
  if (['tronc', 'canalla'].includes(p.grup) || (p.grup === 'baixos' && p.rengla === 'agulla')) return false;
  if (tab === 'tot') return true;
  if (tab === 'pinya') return p.grup === 'pinya' || p.grup === 'baixos';
  return p.grup === tab;
}

/**
 * Diagrama de la pinya. Props:
 *  posicions, tab ('tot'|'pinya'|'folre'|'manilles'), selectedIds (Set), onSelect(p, ev), showNames, userId,
 *  draggable (bool), onMove(id, x, y) durant l'arrossegament, onMoveEnd(id), hint (text sota el diagrama)
 */
export default function PinyaDiagram({ posicions, tab = 'tot', selectedIds, onSelect, showNames = true, userId, draggable = false, onMove, onMoveEnd, hint, legend = true, children }) {
  const wrapRef = useRef(null);
  const dragging = useRef(null);
  const shown = posicions.filter((p) => visibleEnPestanya(p, tab));
  const legendItems = TIPUS_POSICIO.filter((t) => shown.some((p) => tipusPosicio(p)[0] === t[0]));
  const onPointerDown = (p) => (e) => { if (!draggable) return; dragging.current = { id: p.id, moved: false }; e.currentTarget.setPointerCapture(e.pointerId); };
  const onPointerMove = (e) => {
    if (!dragging.current || !wrapRef.current) return;
    const r = wrapRef.current.getBoundingClientRect();
    const x = Math.max(1, Math.min(99, ((e.clientX - r.left) / r.width) * 100));
    const y = Math.max(1, Math.min(99, ((e.clientY - r.top) / r.height) * 100));
    dragging.current.moved = true;
    onMove?.(dragging.current.id, +x.toFixed(1), +y.toFixed(1));
  };
  const onPointerUp = () => { if (!dragging.current) return; const d = dragging.current; dragging.current = null; if (d.moved) onMoveEnd?.(d.id); };
  return (
    <div>
      <div className="pinya-wrap" ref={wrapRef} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
        {shown.map((p) => {
          const t = tipusPosicio(p);
          const h = alcadaUtil(p);
          const sel = selectedIds?.has(p.id);
          return (
            <div key={p.id} className={`pos ${p.grup} ${p.member_id ? 'assigned' : ''} ${sel ? 'sel' : ''} ${userId && p.member_id === userId ? 'me' : ''} ${p.disponibilitat && p.disponibilitat !== 'ok' ? `conflicte ${p.disponibilitat}` : ''}`}
              style={{ left: `${p.x}%`, top: `${p.y}%`, '--pc': t[2], transform: `translate(-50%, -50%) rotate(${rotText(p.rot)}deg)` }}
              title={`${p.nom}${p.member_nom ? ` — ${p.member_nom}` : ''}${p.alcada_cm ? ` (${p.alcada_cm} cm)` : ''}${p.disponibilitat_text ? ` · ${p.disponibilitat_text}` : ''}`}
              onClick={(e) => { if (!dragging.current?.moved) onSelect?.(p, e); }} onPointerDown={onPointerDown(p)}>
              {p.member_id && showNames ? <><span>{p.member_nom?.split(' ')[0]}</span>{h && <span className="h">{h.v}{h.aprox ? '*' : ''}</span>}</> : <span>{short(p.nom)}</span>}
            </div>
          );
        })}
        {children}
      </div>
      {legend && <div className="legend">{legendItems.map((t) => <span key={t[0]}><i style={{ background: t[2] }} />{t[1]}</span>)}</div>}
      {hint && <div className="tiny muted center mt">{hint}</div>}
    </div>
  );
}
