import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth, canManagePinyes } from '../App.jsx';
import { Spinner, Alert, useLoad, Modal, Input, Select, useToast, Pill } from '../components/ui.jsx';
import PinyaDiagram, { PESTANYES, visibleEnPestanya } from '../components/PinyaDiagram.jsx';
import { TroncTable } from './Pinya.jsx';

const GRUPS = { pinya: 'Pinya', folre: 'Folre', manilles: 'Manilles', baixos: 'Baixos', tronc: 'Tronc', canalla: 'Pom de dalt' };
const gamma = (nom) => { const m = String(nom).match(/d(\d+)|^p\D*(\d+)/i); return m ? Number(m[1] || m[2]) : 0; };

/** Llista de plantilles */
export function TemplatesPage() {
  const { user } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const tpl = useLoad(() => api.get('/admin/plantilles'));
  const [q, setQ] = useState('');
  const [g, setG] = useState(0);
  const [nova, setNova] = useState(null);
  if (!canManagePinyes(user)) return <Alert type="error">Només la tècnica pot gestionar les plantilles.</Alert>;
  if (tpl.loading) return <Spinner />;
  const list = (tpl.data || []).filter((t) => (!q || t.nom.toLowerCase().includes(q.toLowerCase())) && (!g || gamma(t.nom) === g));
  const gammes = [...new Set((tpl.data || []).map((t) => gamma(t.nom)).filter(Boolean))].sort();
  const crea = async () => {
    try { const r = await api.post('/admin/plantilles', nova); setNova(null); nav(`/plantilles/${r.id}`); } catch (e) { toast(e.message); }
  };
  const esborra = async (t) => { if (!confirm(`Eliminar la plantilla ${t.nom}? Els castells ja creats no canvien.`)) return; await api.del(`/admin/plantilles/${t.id}`); tpl.reload(); };
  return (
    <div className="stack">
      <div className="row between"><div><h1>Plantilles</h1><p className="muted small" style={{ margin: 0 }}>Dibuixos de pinya i tronc sobre els quals es munten els castells de cada activitat.</p></div>
        <button className="btn sm" onClick={() => setNova({ nom: '', copia_de: '' })}>+ Nova plantilla</button></div>
      <div className="row">
        <input placeholder="Cerca…" value={q} onChange={(e) => setQ(e.target.value)} style={{ flex: 1, minWidth: 160, padding: '.55rem', border: '1px solid var(--line)', borderRadius: 10 }} />
        <button className={`chip ${!g ? 'active' : ''}`} onClick={() => setG(0)}>Totes</button>
        {gammes.map((x) => <button key={x} className={`chip ${g === x ? 'active' : ''}`} onClick={() => setG(x)}>Gamma de {x}</button>)}
      </div>
      <div className="tpl-grid">
        {list.map((t) => (
          <Link key={t.id} to={`/plantilles/${t.id}`} className="card clickable tpl-card">
            <div className="tpl-thumb"><PinyaDiagram posicions={t.estructura.map((p, i) => ({ ...p, id: i }))} tab="tot" showNames={false} legend={false} /></div>
            <div className="row between mt"><b>{t.nom}</b>{t.builtin ? <Pill>de sèrie</Pill> : <Pill type="primary">pròpia</Pill>}</div>
            <div className="tiny muted">{t.descripcio} · {t.n_posicions} caselles{t.estructura.some((p) => p.grup === 'folre') ? ' · folre' : ''}{t.estructura.some((p) => p.grup === 'manilles') ? ' · manilles' : ''}</div>
            <div className="row mt" style={{ justifyContent: 'flex-end' }}><button className="btn sm ghost" onClick={(e) => { e.preventDefault(); esborra(t); }}>Elimina</button></div>
          </Link>
        ))}
        {list.length === 0 && <div className="empty">Cap plantilla.</div>}
      </div>
      {nova && (
        <Modal title="Nova plantilla" onClose={() => setNova(null)}>
          <Input label="Nom" value={nova.nom} onChange={(e) => setNova({ ...nova, nom: e.target.value })} placeholder="3d8, 4d9f, 2d7 castellar…" autoFocus hint="Si el nom és un castell (3d7, 4d8, p5, 2d8f, 3d9fm…) es dibuixa sol. Si no, tria una plantilla per copiar." />
          <Select label="Copia una plantilla existent (opcional)" value={nova.copia_de} onChange={(e) => setNova({ ...nova, copia_de: e.target.value })} options={[['', '— Genera-la a partir del nom —'], ...(tpl.data || []).map((t) => [t.id, t.nom])]} />
          <button className="btn block" onClick={crea} disabled={!nova.nom.trim()}>Crea i obre l'editor</button>
        </Modal>
      )}
    </div>
  );
}

const withIds = (arr) => arr.map((p, i) => ({ ...p, id: `c${i}_${Math.random().toString(36).slice(2, 6)}` }));
const stripIds = (arr) => arr.map(({ id, member_id, member_nom, ...p }, i) => ({ ...p, ordre: i }));

/** Editor d'una plantilla */
export function TemplateEditorPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const [tpl, setTpl] = useState(null);
  const [cells, setCells] = useState([]);
  const [hist, setHist] = useState([]);
  const [sel, setSel] = useState(new Set());
  const [tab, setTab] = useState('tot');
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState('');
  const [saveAs, setSaveAs] = useState(null);
  const dragStart = useRef(null);

  useEffect(() => { api.get(`/admin/plantilles/${id}`).then((t) => { setTpl(t); setCells(withIds(t.estructura)); setHist([]); setSel(new Set()); setDirty(false); }).catch((e) => setError(e.message)); }, [id]);

  const push = (next) => { setHist((h) => [...h.slice(-40), cells]); setCells(next); setDirty(true); };
  const undo = () => { if (!hist.length) return; setCells(hist[hist.length - 1]); setHist((h) => h.slice(0, -1)); setDirty(true); };
  const selected = useMemo(() => cells.filter((c) => sel.has(c.id)), [cells, sel]);
  const one = selected.length === 1 ? selected[0] : null;
  const updSel = (fn) => push(cells.map((c) => (sel.has(c.id) ? fn(c) : c)));

  useEffect(() => {
    const h = (e) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName) || !sel.size) return;
      const step = e.shiftKey ? 5 : 1;
      if (e.key === 'ArrowLeft') { e.preventDefault(); updSel((c) => ({ ...c, x: Math.max(0, c.x - step) })); }
      if (e.key === 'ArrowRight') { e.preventDefault(); updSel((c) => ({ ...c, x: Math.min(100, c.x + step) })); }
      if (e.key === 'ArrowUp') { e.preventDefault(); updSel((c) => ({ ...c, y: Math.max(0, c.y - step) })); }
      if (e.key === 'ArrowDown') { e.preventDefault(); updSel((c) => ({ ...c, y: Math.min(100, c.y + step) })); }
      if (e.key === 'r' || e.key === 'R') updSel((c) => ({ ...c, rot: ((c.rot || 0) + (e.shiftKey ? -15 : 15)) % 360 }));
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); del(); }
      if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); undo(); }
      if ((e.ctrlKey || e.metaKey) && e.key === 'd') { e.preventDefault(); dup(); }
    };
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h);
  });

  if (error) return <Alert type="error">{error}</Alert>;
  if (!tpl) return <Spinner />;
  if (!canManagePinyes(user)) return <Alert type="error">Només la tècnica pot editar plantilles.</Alert>;

  const onSelect = (p, e) => {
    if (e?.shiftKey) { const s = new Set(sel); s.has(p.id) ? s.delete(p.id) : s.add(p.id); setSel(s); } else setSel(new Set([p.id]));
  };
  const onMove = (pid, x, y) => {
    if (!dragStart.current) { dragStart.current = { cells, pid, from: cells.find((c) => c.id === pid) }; }
    const ids = sel.has(pid) ? sel : new Set([pid]);
    const dx = x - dragStart.current.from.x, dy = y - dragStart.current.from.y;
    setCells(dragStart.current.cells.map((c) => (ids.has(c.id) ? { ...c, x: +Math.max(0, Math.min(100, c.x + dx)).toFixed(1), y: +Math.max(0, Math.min(100, c.y + dy)).toFixed(1) } : c)));
  };
  const onMoveEnd = () => { if (dragStart.current) { setHist((h) => [...h.slice(-40), dragStart.current.cells]); setDirty(true); dragStart.current = null; } };
  const add = () => {
    const grup = tab === 'tot' ? 'pinya' : tab === 'tronc' ? 'tronc' : tab;
    const c = { id: `n${Date.now()}`, nom: grup === 'tronc' ? 'Nou pis' : 'Nova casella', grup, rengla: '', nivell: 0, x: 50, y: 90, rot: 0 };
    push([...cells, c]); setSel(new Set([c.id]));
  };
  const dup = () => {
    if (!selected.length) return;
    const copies = selected.map((c) => ({ ...c, id: `d${Date.now()}_${Math.random().toString(36).slice(2, 5)}`, x: Math.min(100, c.x + 4), y: Math.min(100, c.y + 4) }));
    push([...cells, ...copies]); setSel(new Set(copies.map((c) => c.id)));
  };
  const del = () => { if (!selected.length) return; push(cells.filter((c) => !sel.has(c.id))); setSel(new Set()); };
  const mirror = () => updSel((c) => ({ ...c, x: +(100 - c.x).toFixed(1), rot: (360 - (c.rot || 0)) % 360 }));
  const mirrorAll = () => push(cells.map((c) => ({ ...c, x: +(100 - c.x).toFixed(1), rot: (360 - (c.rot || 0)) % 360 })));
  const save = async () => {
    try { const r = await api.put(`/admin/plantilles/${tpl.id}`, { estructura: stripIds(cells), nom: tpl.nom, descripcio: tpl.descripcio }); setTpl(r); setDirty(false); toast('Plantilla desada'); } catch (e) { toast(e.message); }
  };
  const saveAsNew = async () => {
    try { const r = await api.post('/admin/plantilles', { nom: saveAs, estructura: stripIds(cells) }); setSaveAs(null); nav(`/plantilles/${r.id}`); toast('Plantilla creada'); } catch (e) { toast(e.message); }
  };
  const restore = async () => {
    if (!confirm(`Tornar a generar la plantilla ${tpl.nom} des de zero? Es perdran els canvis fets.`)) return;
    try { const r = await api.post(`/admin/plantilles/${tpl.id}/restaura`); setTpl(r); setCells(withIds(r.estructura)); setHist([]); setSel(new Set()); setDirty(false); } catch (e) { toast(e.message); }
  };
  const nTab = (k) => cells.filter((c) => (k === 'tronc' ? ['baixos', 'tronc', 'canalla'].includes(c.grup) : visibleEnPestanya(c, k))).length;
  const setField = (k, v) => updSel((c) => ({ ...c, [k]: v }));

  return (
    <div className="stack">
      <div>
        <Link to="/plantilles" className="small">‹ Plantilles</Link>
        <div className="row between">
          <div className="row"><input value={tpl.nom} onChange={(e) => { setTpl({ ...tpl, nom: e.target.value }); setDirty(true); }} style={{ fontSize: '1.4rem', fontWeight: 700, border: '1px solid transparent', borderRadius: 8, padding: '.1rem .4rem', width: 220 }} /><span className="muted">{cells.length} caselles</span>{tpl.builtin ? <Pill>de sèrie</Pill> : null}</div>
          <div className="row">
            <button className="btn sm ghost" onClick={undo} disabled={!hist.length}>↶ Desfés</button>
            <button className="btn sm ghost" onClick={restore}>Regenera</button>
            <button className="btn sm secondary" onClick={() => setSaveAs(`${tpl.nom} còpia`)}>Desa com a nova</button>
            <button className="btn sm" onClick={save} disabled={!dirty}>Desa la plantilla</button>
          </div>
        </div>
        <input value={tpl.descripcio || ''} onChange={(e) => { setTpl({ ...tpl, descripcio: e.target.value }); setDirty(true); }} placeholder="Descripció" className="small" style={{ border: '1px solid transparent', borderRadius: 8, padding: '.1rem .4rem', width: '100%', maxWidth: 480 }} />
      </div>

      <div className="row">
        {[...PESTANYES, ['tronc', 'Tronc i pom']].map(([k, l]) => <button key={k} className={`chip ${tab === k ? 'active' : ''}`} onClick={() => { setTab(k); setSel(new Set()); }}>{l} <span className="tiny muted">{nTab(k)}</span></button>)}
        <span className="grow" />
        <button className="chip" onClick={add}>+ Casella</button>
        <button className="chip" onClick={dup} disabled={!selected.length}>Duplica</button>
        <button className="chip" onClick={() => updSel((c) => ({ ...c, rot: ((c.rot || 0) + 15) % 360 }))} disabled={!selected.length}>Gira 15°</button>
        <button className="chip" onClick={mirror} disabled={!selected.length}>Mirall</button>
        <button className="chip" onClick={mirrorAll}>Mirall de tot</button>
        <button className="chip" onClick={del} disabled={!selected.length} style={{ color: 'var(--bad)' }}>Elimina</button>
      </div>

      <div className="editor-layout">
        <div className="card">
          {tab !== 'tronc'
            ? <PinyaDiagram posicions={cells} tab={tab} selectedIds={sel} onSelect={onSelect} showNames={false} draggable onMove={onMove} onMoveEnd={onMoveEnd}
              hint="Toca per seleccionar (Maj + toc per seleccionar-ne diverses), arrossega per moure. Fletxes: mou 1 punt (Maj: 5) · R: gira 15° · Supr: elimina · Ctrl+Z: desfés · Ctrl+D: duplica" />
            : <TroncTable posicions={cells.map((c) => ({ ...c, member_id: undefined }))} sel={one} setSel={(p) => setSel(new Set([p.id]))} />}
        </div>
        <div className="card editor-panel">
          {!selected.length && <div className="muted small">Tria una casella per editar-ne el nom, el grup, la rengla, el pis i l'orientació.<br /><br />Les caselles de la pestanya <b>Tronc i pom</b> no es dibuixen a la pinya: s'ordenen per pis (1 = baixos) i rengla.</div>}
          {selected.length > 1 && <div className="small"><b>{selected.length} caselles seleccionades</b><div className="muted">Mou-les amb les fletxes o arrossegant-ne una. Els canvis de grup o rengla s'apliquen a totes.</div></div>}
          {selected.length > 0 && (
            <div className="mt">
              {one && <Input label="Nom" value={one.nom} onChange={(e) => setField('nom', e.target.value)} />}
              <Select label="Grup" value={one ? one.grup : ''} onChange={(e) => setField('grup', e.target.value)} options={[...(one ? [] : [['', '—']]), ...Object.entries(GRUPS)]} />
              <div className="grid2">
                <Input label="Rengla" value={one ? one.rengla || '' : ''} onChange={(e) => setField('rengla', e.target.value)} placeholder="1, 2, dreta…" />
                <Input label="Pis (tronc)" type="number" value={one ? one.nivell || 0 : ''} onChange={(e) => setField('nivell', Number(e.target.value) || 0)} />
              </div>
              {one && <div className="grid3">
                <Input label="X" type="number" value={one.x} onChange={(e) => setField('x', Number(e.target.value))} />
                <Input label="Y" type="number" value={one.y} onChange={(e) => setField('y', Number(e.target.value))} />
                <Input label="Gir (°)" type="number" value={one.rot || 0} onChange={(e) => setField('rot', Number(e.target.value))} />
              </div>}
            </div>
          )}
        </div>
      </div>

      {saveAs !== null && (
        <Modal title="Desa com a plantilla nova" onClose={() => setSaveAs(null)}>
          <Input label="Nom" value={saveAs} onChange={(e) => setSaveAs(e.target.value)} autoFocus />
          <button className="btn block" onClick={saveAsNew} disabled={!saveAs.trim()}>Crea</button>
        </Modal>
      )}
    </div>
  );
}
