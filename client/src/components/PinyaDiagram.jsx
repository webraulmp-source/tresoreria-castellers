import React, { useEffect, useRef, useState } from 'react';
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
/** Tipus MIME per arrossegar persones (des de la llista o des d'una altra casella) */
export const DRAG_MEMBRE = 'application/x-colla-membre';
export const DRAG_POSICIO = 'application/x-colla-posicio';

/**
 * Diagrama de la pinya. Props:
 *  posicions, tab, selectedIds (Set), onSelect(p, ev), showNames, userId,
 *  draggable (moure caselles amb el punter), onMove(id, x, y), onMoveEnd(id),
 *  onMarquee(ids, ev) / onBackground(ev): selecció arrossegant pel fons (editor),
 *  graella (bool): mostra la graella magnètica,
 *  onDropMembre(p, memberId) / onDropPosicio(p, fromPositionId): deixar anar una persona o una casella ocupada,
 *  arrossegaPersones (bool): les caselles ocupades es poden arrossegar a una altra (intercanviar),
 *  marcats (Set de position ids): caselles ressaltades (p. ex. on es pot col·locar la persona triada),
 *  forats (Map position id → text): caselles buides amb un avís d'importació («Previst: Joan, ja és a Segon 2»),
 *  hint, legend, zoomable.
 */
export default function PinyaDiagram({ posicions, tab = 'tot', selectedIds, onSelect, showNames = true, userId, draggable = false, onMove, onMoveEnd, onMarquee, onBackground, graella = false, onDropMembre, onDropPosicio, arrossegaPersones = false, marcats, forats, hint, legend = true, zoomable = true, children }) {
  const wrapRef = useRef(null);
  const scrollRef = useRef(null);
  const dragging = useRef(null);
  const marqueeRef = useRef(null);
  const [marquee, setMarquee] = useState(null);
  const [zoom, setZoom] = useState(1);
  const [dropOn, setDropOn] = useState(null);
  const shown = posicions.filter((p) => visibleEnPestanya(p, tab));
  const legendItems = TIPUS_POSICIO.filter((t) => t[0] !== 'referencia' && shown.some((p) => tipusPosicio(p)[0] === t[0]));

  // Zoom amb Ctrl/Cmd + roda (o pessic al trackpad), mantenint el punt sota el cursor
  useEffect(() => {
    const el = scrollRef.current; if (!el || !zoomable) return undefined;
    const onWheel = (e) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const fx = (el.scrollLeft + e.clientX - r.left) / el.scrollWidth, fy = (el.scrollTop + e.clientY - r.top) / el.scrollHeight;
      setZoom((z) => {
        const nz = Math.max(1, Math.min(4, +(z * (e.deltaY < 0 ? 1.15 : 1 / 1.15)).toFixed(2)));
        requestAnimationFrame(() => { el.scrollLeft = fx * el.scrollWidth - (e.clientX - r.left); el.scrollTop = fy * el.scrollHeight - (e.clientY - r.top); });
        return nz;
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoomable]);
  const zoomA = (nz) => {
    const el = scrollRef.current; const z = Math.max(1, Math.min(4, nz));
    if (!el) return setZoom(z);
    const cx = (el.scrollLeft + el.clientWidth / 2) / el.scrollWidth, cy = (el.scrollTop + el.clientHeight / 2) / el.scrollHeight;
    setZoom(z);
    requestAnimationFrame(() => { el.scrollLeft = cx * el.scrollWidth - el.clientWidth / 2; el.scrollTop = cy * el.scrollHeight - el.clientHeight / 2; });
  };

  const pct = (e) => {
    const r = wrapRef.current.getBoundingClientRect();
    return [Math.max(0, Math.min(100, ((e.clientX - r.left) / r.width) * 100)), Math.max(0, Math.min(100, ((e.clientY - r.top) / r.height) * 100))];
  };
  const onPointerDown = (p) => (e) => { if (!draggable) return; e.stopPropagation(); dragging.current = { id: p.id, moved: false }; e.currentTarget.setPointerCapture(e.pointerId); };
  const onBgDown = (e) => {
    if (e.target !== wrapRef.current) return;
    // Amb el dit, el fons desplaça el diagrama: la selecció per rectangle és només amb ratolí o llapis
    if (!draggable || !onMarquee || e.pointerType === 'touch') { if (e.pointerType !== 'touch') onBackground?.(e); return; }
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
  // Deixar anar una persona (des de la llista) o una casella ocupada (intercanvi)
  const acceptaDrop = !!(onDropMembre || onDropPosicio);
  const dropProps = (p) => (!acceptaDrop || p.grup === 'referencia' ? {} : {
    onDragOver: (e) => { const t = e.dataTransfer.types; if (t.includes(DRAG_MEMBRE) || t.includes(DRAG_POSICIO)) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (dropOn !== p.id) setDropOn(p.id); } },
    onDragLeave: () => setDropOn((x) => (x === p.id ? null : x)),
    onDrop: (e) => {
      e.preventDefault(); setDropOn(null);
      const mem = e.dataTransfer.getData(DRAG_MEMBRE); const from = e.dataTransfer.getData(DRAG_POSICIO);
      if (from && from !== p.id) onDropPosicio?.(p, from); else if (mem) onDropMembre?.(p, mem);
    },
  });

  return (
    <div>
      {zoomable && (
        <div className="pinya-zoom">
          <button type="button" onClick={() => zoomA(zoom / 1.25)} disabled={zoom <= 1} aria-label="Allunya">−</button>
          <span>{Math.round(zoom * 100)}%</span>
          <button type="button" onClick={() => zoomA(zoom * 1.25)} disabled={zoom >= 4} aria-label="Apropa">+</button>
          {zoom > 1 && <button type="button" onClick={() => zoomA(1)}>Encaixa</button>}
        </div>
      )}
      <div className="pinya-scroll" ref={scrollRef}>
        <div className={`pinya-wrap ${graella ? 'graella' : ''} ${draggable ? 'editant' : ''}`} ref={wrapRef} style={{ width: `${zoom * 100}%` }}
          onPointerDown={onBgDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
          {shown.map((p) => {
            const t = tipusPosicio(p);
            const h = alcadaUtil(p);
            const sel = selectedIds?.has(p.id);
            const ref = p.grup === 'referencia';
            const html5 = arrossegaPersones && !draggable && !!p.member_id && !ref;
            return (
              <div key={p.id} className={`pos ${p.grup} ${p.member_id ? 'assigned' : ''} ${sel ? 'sel' : ''} ${userId && p.member_id === userId ? 'me' : ''} ${p.disponibilitat && p.disponibilitat !== 'ok' ? `conflicte ${p.disponibilitat}` : ''} ${dropOn === p.id ? 'drop' : ''} ${marcats?.has(p.id) ? 'marcat' : ''} ${!p.member_id && forats?.has(p.id) ? 'forat' : ''} ${p.lesio ? 'lesio' : ''}`}
                style={{ left: `${p.x}%`, top: `${p.y}%`, '--pc': t[2], '--sz': p.mida || 1, transform: `translate(-50%, -50%) rotate(${rotText(p.rot)}deg)` }}
                title={`${p.nom}${p.member_nom ? ` — ${p.member_nom}` : ''}${p.alcada_cm ? ` (${p.alcada_cm} cm)` : ''}${p.disponibilitat_text ? ` · ${p.disponibilitat_text}` : ''}${p.lesio ? ' · 🩹 lesió o baixa temporal' : ''}${!p.member_id && forats?.has(p.id) ? ` · ⚠ ${forats.get(p.id)}` : ''}`}
                draggable={html5} onDragStart={html5 ? (e) => { e.dataTransfer.setData(DRAG_POSICIO, p.id); e.dataTransfer.effectAllowed = 'move'; } : undefined}
                onClick={(e) => { if (!dragging.current?.moved) onSelect?.(p, e); }} onPointerDown={onPointerDown(p)} {...dropProps(p)}>
                {ref ? <span>📍 {p.etiqueta || p.nom}</span>
                  : p.member_id && showNames ? <><span>{p.member_nom?.split(' ')[0]}</span>{h && <span className="h">{h.v}{h.aprox ? '*' : ''}</span>}</>
                  : <span>{etiquetaDe(p)}</span>}
              </div>
            );
          })}
          {marquee && <div className="marquee" style={{ left: `${Math.min(marquee.x0, marquee.x1)}%`, top: `${Math.min(marquee.y0, marquee.y1)}%`, width: `${Math.abs(marquee.x1 - marquee.x0)}%`, height: `${Math.abs(marquee.y1 - marquee.y0)}%` }} />}
          {children}
        </div>
      </div>
      {legend && <div className="legend">{legendItems.map((t) => <span key={t[0]}><i style={{ background: t[2] }} />{t[1]}</span>)}</div>}
      {hint && <div className="tiny muted center mt">{hint}{zoomable ? ' · Ctrl + roda o els botons + − per fer zoom' : ''}</div>}
    </div>
  );
}
