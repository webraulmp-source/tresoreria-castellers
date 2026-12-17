import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, TIPUS_POSICIO, TIPUS_PINYA, GRUP_DEL_TIPUS, etiquetaDe } from '../api.js';
import { useAuth, canManagePinyes } from '../App.jsx';
import { Spinner, Alert, useLoad, Modal, Input, Select, useToast, Pill } from '../components/ui.jsx';
import PinyaDiagram, { visibleEnPestanya } from '../components/PinyaDiagram.jsx';
import { alinea, distribueix, enRecta, giraGrup, aplicaATotesLesRengles, aGraella } from '../pinyaGeom.js';
import { TroncTable } from './Pinya.jsx';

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
  if (!canManagePinyes(user)) return <Alert type="error">No tens permís per gestionar les plantilles.</Alert>;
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
        <div className="row"><button className="btn sm ghost" title="Torna a dibuixar les plantilles de sèrie amb el disseny actual; les pròpies no es toquen" onClick={async () => { if (!confirm('Tornar a generar totes les plantilles de sèrie amb el disseny actual? Es perdran els retocs que hi hàgiu fet (les plantilles pròpies no es toquen; els castells ja creats tampoc).')) return; try { const r = await api.post('/admin/plantilles/restaura-totes'); toast(`${r.regenerades} plantilles regenerades`); tpl.reload(); } catch (e) { toast(e.message); } }}>Regenera les de sèrie</button>
        <button className="btn sm" onClick={() => setNova({ nom: '', copia_de: '' })}>+ Nova plantilla</button></div></div>
      <div className="row">
        <input placeholder="Cerca…" value={q} onChange={(e) => setQ(e.target.value)} style={{ flex: 1, minWidth: 160, padding: '.55rem', border: '1px solid var(--line)', borderRadius: 10 }} />
        <button className={`chip ${!g ? 'active' : ''}`} onClick={() => setG(0)}>Totes</button>
        {gammes.map((x) => <button key={x} className={`chip ${g === x ? 'active' : ''}`} onClick={() => setG(x)}>Gamma de {x}</button>)}
      </div>
      <div className="tpl-grid">
        {list.map((t) => (
          <Link key={t.id} to={`/plantilles/${t.id}`} className="card clickable tpl-card">
            <div className="tpl-thumb"><PinyaDiagram posicions={t.estructura.map((p, i) => ({ ...p, id: i }))} tab="tot" showNames={false} legend={false} zoomable={false} /></div>
            <div className="row between mt"><b>{t.nom}</b>{t.builtin ? <Pill>de sèrie</Pill> : <Pill type="primary">pròpia</Pill>}</div>
            <div className="tiny muted">{t.descripcio} · {t.n_posicions} caselles{['folre', 'manilles', 'puntals', 'canta', 'referencia'].filter((g) => t.estructura.some((p) => p.grup === g)).map((g) => ` · ${TABS_EXTRA.find((x) => x[0] === g)[1].toLowerCase()}`).join('')}</div>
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
const newId = (pre) => `${pre}${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
const tipusById = (k) => TIPUS_POSICIO.find((t) => t[0] === k);

/** Pestanyes fixes i les que s'afegeixen amb «Nova pestanya» */
const TABS_BASE = [['pinya', 'Pinya', '◎'], ['tronc', 'Tronc', '≡'], ['tot', 'Tot', '⤢']];
export const TABS_EXTRA = [['folre', 'Folre', '◈'], ['manilles', 'Manilles', '◈'], ['puntals', 'Puntals', '◈'], ['canta', 'Qui canta', '🎤'], ['referencia', 'Referències', '📍']];
const grupDeTab = (tab) => (tab === 'tot' || tab === 'pinya' ? 'pinya' : tab);
const esTronc = (c) => ['baixos', 'tronc', 'canalla'].includes(c.grup);
const enTab = (c, tab) => (tab === 'tronc' ? esTronc(c) : tab === 'canta' ? c.grup === 'canta' : tab === 'referencia' ? c.grup === 'referencia' : visibleEnPestanya(c, tab) && c.grup !== 'referencia');
const CLIP_KEY = 'pinya_portapapers';

/** Editor d'una plantilla: dibuixa la pinya, el tronc i les pestanyes extra (folre, manilles, puntals, qui canta, referències) */
export function TemplateEditorPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const [tpl, setTpl] = useState(null);
  const [cells, setCells] = useState([]);
  const [hist, setHist] = useState([]);
  const [sel, setSel] = useState(new Set());
  const [tab, setTab] = useState('pinya');
  const [extra, setExtra] = useState(new Set());
  const [menu, setMenu] = useState(false);
  const [help, setHelp] = useState(false);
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
  const visibles = useMemo(() => cells.filter((c) => enTab(c, tab)), [cells, tab]);

  const add = (grup = grupDeTab(tab), extraFields = {}) => {
    const tipus = grup === 'tronc' ? 'tronc' : grup === 'canta' ? 'canta' : grup === 'referencia' ? 'referencia' : grup === 'folre' ? 'folre' : grup === 'manilles' ? 'manilles' : grup === 'puntals' ? 'puntal' : 'mans';
    const n = cells.filter((c) => c.grup === grup).length + 1;
    const nom = grup === 'tronc' ? 'Nou pis' : grup === 'canta' ? `Canta ${n}` : grup === 'referencia' ? 'Escenari' : grup === 'puntals' ? `Puntal ${n}` : `${tipusById(tipus)[1].replace(/s$/, '')} ${n}`;
    const c = { id: newId('n'), nom, grup, tipus, etiqueta: grup === 'referencia' ? 'Escenari' : tipusById(tipus)[3], rengla: '', nivell: grup === 'tronc' ? 2 : 0, x: 50, y: grup === 'referencia' ? 6 : 90, rot: 0, ...extraFields };
    push([...cells, c]); setSel(new Set([c.id]));
  };
  const dup = () => {
    if (!selected.length) return;
    const copies = selected.map((c) => ({ ...c, id: newId('d'), x: Math.min(100, c.x + 4), y: Math.min(100, c.y + 4) }));
    push([...cells, ...copies]); setSel(new Set(copies.map((c) => c.id)));
  };
  const del = () => { if (!selected.length) return; push(cells.filter((c) => !sel.has(c.id))); setSel(new Set()); };
  const copy = () => { if (!selected.length) return; try { localStorage.setItem(CLIP_KEY, JSON.stringify(stripIds(selected))); } catch {} toast(`${selected.length} ${selected.length === 1 ? 'casella copiada' : 'caselles copiades'}`); };
  const cut = () => { copy(); del(); };
  const paste = () => {
    let arr = []; try { arr = JSON.parse(localStorage.getItem(CLIP_KEY) || '[]'); } catch {}
    if (!arr.length) return toast('No hi ha res copiat');
    const copies = arr.map((c) => ({ ...c, id: newId('p'), x: Math.min(100, (c.x || 50) + 3), y: Math.min(100, (c.y || 50) + 3) }));
    push([...cells, ...copies]); setSel(new Set(copies.map((c) => c.id)));
  };
  const mirror = () => updSel((c) => ({ ...c, x: +(100 - c.x).toFixed(1), rot: (360 - (c.rot || 0)) % 360 }));
  const mirrorAll = () => push(cells.map((c) => (esTronc(c) || c.grup === 'canta' ? c : { ...c, x: +(100 - c.x).toFixed(1), rot: (360 - (c.rot || 0)) % 360 })));
  const rotate = (d) => updSel((c) => ({ ...c, rot: (((c.rot || 0) + d) % 360 + 360) % 360 }));
  const resize = (d) => updSel((c) => ({ ...c, mida: +Math.max(0.5, Math.min(2, (c.mida || 1) + d)).toFixed(2) }));
  const [graella, setGraellaState] = useState(() => { try { return localStorage.getItem('editor_graella') === '1'; } catch { return false; } });
  const setGraella = (v) => { setGraellaState(v); try { localStorage.setItem('editor_graella', v ? '1' : '0'); } catch {} };
  const geom = (fn) => { const next = fn(cells, sel); if (next !== cells) push(next); };
  const aRengles = () => {
    const r = aplicaATotesLesRengles(cells, sel, () => newId('r'));
    if (r.error) return toast(r.error);
    push(r.cells); toast(`Aplicat a les altres rengles: ${r.mogudes} caselles mogudes${r.creades ? `, ${r.creades} de noves` : ''}`);
  };
  const selectAll = () => setSel(new Set(visibles.map((c) => c.id)));
  const setField = (k, v) => updSel((c) => ({ ...c, [k]: v }));
  const setTipus = (t) => updSel((c) => ({ ...c, tipus: t, grup: GRUP_DEL_TIPUS[t] || 'pinya', etiqueta: tipusById(t)[3] }));

  useEffect(() => {
    const h = (e) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
      if (error || !tpl || !canManagePinyes(user)) return; // encara no s'ha carregat (les accions no existeixen)
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key === 'z') { e.preventDefault(); return undo(); }
      if (mod && e.key === 'a') { e.preventDefault(); return selectAll(); }
      if (mod && e.key === 's') { e.preventDefault(); return save(); }
      if (mod && e.key === 'v') { e.preventDefault(); return paste(); }
      if (e.key === 'Escape') return setSel(new Set());
      if (!sel.size) return;
      const step = graella ? (e.shiftKey ? 10 : 2.5) : (e.shiftKey ? 10 : 1);
      if (e.key === 'ArrowLeft') { e.preventDefault(); updSel((c) => ({ ...c, x: Math.max(0, c.x - step) })); }
      if (e.key === 'ArrowRight') { e.preventDefault(); updSel((c) => ({ ...c, x: Math.min(100, c.x + step) })); }
      if (e.key === 'ArrowUp') { e.preventDefault(); updSel((c) => ({ ...c, y: Math.max(0, c.y - step) })); }
      if (e.key === 'ArrowDown') { e.preventDefault(); updSel((c) => ({ ...c, y: Math.min(100, c.y + step) })); }
      if (e.key === 'r' || e.key === 'R') rotate(e.shiftKey ? -15 : 15);
      if (e.key === 'g' || e.key === 'G') geom((c, s) => giraGrup(c, s, e.shiftKey ? -15 : 15));
      if (e.key === '+' || e.key === '=') resize(0.1);
      if (e.key === '-') resize(-0.1);
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); del(); }
      if (mod && e.key === 'd') { e.preventDefault(); dup(); }
      if (mod && e.key === 'c') { e.preventDefault(); copy(); }
      if (mod && e.key === 'x') { e.preventDefault(); cut(); }
    };
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h);
  });

  // Canvis sense desar: avisa abans de tancar la pestanya o de sortir per un enllaç (menú, «‹ Plantilles»…)
  useEffect(() => {
    if (!dirty) return undefined;
    const tanca = (e) => { e.preventDefault(); e.returnValue = ''; };
    const clic = (e) => {
      const a = e.target.closest?.('a[href]'); if (!a || a.target === '_blank') return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return;
      if (!confirm('Tens canvis sense desar a la plantilla. Vols sortir igualment?')) { e.preventDefault(); e.stopPropagation(); }
    };
    window.addEventListener('beforeunload', tanca); document.addEventListener('click', clic, true);
    return () => { window.removeEventListener('beforeunload', tanca); document.removeEventListener('click', clic, true); };
  }, [dirty]);

  if (error) return <Alert type="error">{error}</Alert>;
  if (!tpl) return <Spinner />;
  if (!canManagePinyes(user)) return <Alert type="error">No tens permís per editar plantilles.</Alert>;

  const onSelect = (p, e) => {
    if (e?.shiftKey) { const s = new Set(sel); s.has(p.id) ? s.delete(p.id) : s.add(p.id); setSel(s); } else setSel(new Set([p.id]));
  };
  const onMarquee = (ids, e) => { const s = e?.shiftKey ? new Set(sel) : new Set(); ids.forEach((i) => s.add(i)); setSel(s); };
  const onMove = (pid, x, y) => {
    if (!dragStart.current) { dragStart.current = { cells, pid, from: cells.find((c) => c.id === pid) }; }
    const ids = sel.has(pid) ? sel : new Set([pid]);
    if (graella) { x = aGraella(x); y = aGraella(y); }
    const dx = x - dragStart.current.from.x, dy = y - dragStart.current.from.y;
    setCells(dragStart.current.cells.map((c) => (ids.has(c.id) ? { ...c, x: +Math.max(0, Math.min(100, c.x + dx)).toFixed(1), y: +Math.max(0, Math.min(100, c.y + dy)).toFixed(1) } : c)));
  };
  const onMoveEnd = () => {
    if (!dragStart.current) return;
    // Cal copiar l'estat inicial abans de buidar la referència: React pot executar l'actualitzador més tard
    const abans = dragStart.current.cells;
    dragStart.current = null;
    setHist((h) => [...h.slice(-40), abans]); setDirty(true);
  };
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
  const nTab = (k) => cells.filter((c) => enTab(c, k)).length;
  const tabsExtra = TABS_EXTRA.filter(([k]) => extra.has(k) || cells.some((c) => c.grup === k));
  const canAddTab = TABS_EXTRA.filter(([k]) => !tabsExtra.some(([x]) => x === k));
  const openTab = (k) => { setExtra(new Set([...extra, k])); setTab(k); setSel(new Set()); setMenu(false); };
  const diagramTab = tab === 'referencia' ? 'tot' : tab;
  const esPinyaTab = !['tronc', 'canta'].includes(tab);

  return (
    <div className="stack" onClick={() => menu && setMenu(false)}>
      <div>
        <Link to="/plantilles" className="small">‹ Plantilles</Link>
        <div className="row between">
          <div className="row"><input value={tpl.nom} onChange={(e) => { setTpl({ ...tpl, nom: e.target.value }); setDirty(true); }} style={{ fontSize: '1.4rem', fontWeight: 700, border: '1px solid transparent', borderRadius: 8, padding: '.1rem .4rem', width: 200 }} /><span className="muted small">{cells.length} caselles</span>{tpl.builtin ? <Pill>de sèrie</Pill> : null}</div>
          <div className="row">
            <button className="btn sm ghost" onClick={() => setHelp(true)} title="Dreceres de teclat">? Ajuda</button>
            <button className="btn sm ghost" onClick={undo} disabled={!hist.length} title="Desfés (Ctrl+Z)">↶</button>
            <button className="btn sm ghost" onClick={restore}>Regenera</button>
            <button className="btn sm secondary" onClick={() => setSaveAs(`${tpl.nom} còpia`)}>Desa com a nova</button>
            <button className="btn sm" onClick={save} disabled={!dirty}>Desa la plantilla</button>
          </div>
        </div>
        <input value={tpl.descripcio || ''} onChange={(e) => { setTpl({ ...tpl, descripcio: e.target.value }); setDirty(true); }} placeholder="Descripció" className="small" style={{ border: '1px solid transparent', borderRadius: 8, padding: '.1rem .4rem', width: '100%', maxWidth: 480 }} />
      </div>

      <div className="row">
        <div className="ed-tabs">
          {[...TABS_BASE, ...tabsExtra].map(([k, l, ic]) => <button key={k} className={tab === k ? 'active' : ''} onClick={() => { setTab(k); setSel(new Set()); }}><span>{ic}</span>{l}<span className="n">{nTab(k)}</span></button>)}
        </div>
        <div style={{ position: 'relative' }} onClick={(e) => e.stopPropagation()}>
          <button className="chip" onClick={() => setMenu(!menu)} disabled={!canAddTab.length}>+ Nova pestanya ▾</button>
          {menu && <div className="menu">
            {canAddTab.map(([k, l, ic]) => <button key={k} onClick={() => openTab(k)}><span>{ic}</span>{l}</button>)}
          </div>}
        </div>
      </div>

      <div className="ed-tools">
        {esPinyaTab && <button className="chip" onClick={() => add(grupDeTab(tab) === 'referencia' ? 'referencia' : grupDeTab(tab))}>+ Casella</button>}
        {esPinyaTab && tab !== 'referencia' && <button className="chip" onClick={() => add('referencia')} title="Un punt de referència (escenari, església…) perquè la gent se situï">📍 Referència</button>}
        {tab === 'tronc' && <button className="chip" onClick={() => add('tronc')}>+ Pis</button>}
        {tab === 'canta' && <button className="chip" onClick={() => add('canta')}>+ Qui canta</button>}
        <span className="sep" />
        <button className="chip" onClick={copy} disabled={!selected.length} title="Copia (Ctrl+C)">Copia</button>
        <button className="chip" onClick={paste} title="Enganxa (Ctrl+V), també d'una altra plantilla">Enganxa</button>
        <button className="chip" onClick={dup} disabled={!selected.length} title="Duplica (Ctrl+D)">Duplica</button>
        {esPinyaTab && <>
          <span className="sep" />
          <button className="chip" onClick={() => rotate(15)} disabled={!selected.length} title="Gira 15° (R)">↻ 15°</button>
          <button className="chip" onClick={() => resize(-0.1)} disabled={!selected.length} title="Més petita (−)">−</button>
          <button className="chip" onClick={() => resize(0.1)} disabled={!selected.length} title="Més gran (+)">+</button>
          <button className="chip" onClick={mirror} disabled={!selected.length}>Mirall</button>
          <button className="chip" onClick={mirrorAll}>Mirall de tot</button>
        </>}
        <span className="sep" />
        <button className="chip" onClick={selectAll} title="Selecciona tot (Ctrl+A)">Tot</button>
        <button className="chip" onClick={del} disabled={!selected.length} style={{ color: 'var(--bad)' }} title="Elimina (Supr)">🗑</button>
      </div>
      {esPinyaTab && (
        <div className="ed-tools">
          <span className="tiny muted">Disposició:</span>
          <button className="chip" onClick={() => geom((c, s) => alinea(c, s, 'h'))} disabled={selected.length < 2} title="Mateixa alçada">⇹ Alinea en fila</button>
          <button className="chip" onClick={() => geom((c, s) => alinea(c, s, 'v'))} disabled={selected.length < 2} title="Mateixa columna">⇳ Alinea en columna</button>
          <button className="chip" onClick={() => geom((c, s) => distribueix(c, s, 'h'))} disabled={selected.length < 3} title="Mateixa distància en horitzontal">↔ Distribueix</button>
          <button className="chip" onClick={() => geom((c, s) => distribueix(c, s, 'v'))} disabled={selected.length < 3} title="Mateixa distància en vertical">↕ Distribueix</button>
          <button className="chip" onClick={() => geom(enRecta)} disabled={selected.length < 3} title="En línia recta entre les dues més allunyades, a la mateixa distància (per a rengles inclinades)">⟋ En recta</button>
          <span className="sep" />
          <button className="chip" onClick={() => geom((c, s) => giraGrup(c, s, -15))} disabled={!selected.length} title="Gira el grup al voltant del seu centre (Maj+G)">↺ Grup</button>
          <button className="chip" onClick={() => geom((c, s) => giraGrup(c, s, 15))} disabled={!selected.length} title="Gira el grup al voltant del seu centre (G)">↻ Grup</button>
          <button className="chip" onClick={aRengles} disabled={!selected.length} title="Aplica la disposició d'aquesta rengla a totes les altres, girada al seu lloc">⟳ A totes les rengles</button>
          <span className="sep" />
          <button className={`chip ${graella ? 'active' : ''}`} onClick={() => setGraella(!graella)} title="Les caselles s'enganxen a la graella en moure-les">▦ Graella</button>
        </div>
      )}

      <div className="editor-layout">
        <div className="card">
          {tab === 'tronc' && <TroncTable posicions={cells.map((c) => ({ ...c, member_id: undefined }))} sel={one} setSel={(p) => setSel(new Set([p.id]))} />}
          {tab === 'canta' && (
            <div className="canta-list">
              <h3>Qui canta el castell</h3>
              <p className="small muted">Posicions que no es dibuixen a la pinya: a cada castell s'hi assigna qui canta, com a les altres caselles.</p>
              <div className="list">
                {visibles.map((c) => (
                  <div key={c.id} className={`list-item ${sel.has(c.id) ? 'sel' : ''}`} onClick={() => setSel(new Set([c.id]))}>
                    <span>🎤</span>
                    <input value={c.nom} onChange={(e) => push(cells.map((x) => (x.id === c.id ? { ...x, nom: e.target.value } : x)))} />
                    <button className="btn sm ghost" style={{ color: 'var(--bad)' }} onClick={(e) => { e.stopPropagation(); push(cells.filter((x) => x.id !== c.id)); }}>✕</button>
                  </div>
                ))}
                {!visibles.length && <div className="empty">Encara no hi ha ningú que canti. Afegeix-hi una posició.</div>}
              </div>
            </div>
          )}
          {esPinyaTab && <PinyaDiagram posicions={cells} tab={diagramTab} selectedIds={sel} onSelect={onSelect} onMarquee={onMarquee} onBackground={() => setSel(new Set())} showNames={false} draggable onMove={onMove} onMoveEnd={onMoveEnd} graella={graella}
            hint={tab === 'referencia' ? 'Les referències (escenari, església, ajuntament…) es veuen a totes les pestanyes i no s\'hi col·loca ningú: serveixen perquè la gent se situï.' : 'Toca per seleccionar, arrossega per moure. Arrossega pel fons per seleccionar-ne diverses (Maj: afegeix).'} />}
        </div>
        <div className="card editor-panel">
          {!selected.length && <div className="muted small">Tria una casella per editar-ne el tipus, l'etiqueta i la mida.{esPinyaTab && <><br /><br />Les caselles de la pestanya <b>Tronc</b> no es dibuixen a la pinya: s'ordenen per pis (1 = baixos) i rengla.</>}</div>}
          {selected.length > 1 && <div className="small"><b>{selected.length} caselles seleccionades</b><div className="muted">Mou-les amb les fletxes o arrossegant-ne una. Els canvis de tipus, rengla o mida s'apliquen a totes.</div></div>}
          {selected.length > 0 && (
            <div className="mt stack" style={{ gap: '.5rem' }}>
              {esPinyaTab && !selected.every(esTronc) && selected.every((c) => c.grup !== 'referencia') && (
                <div className="field"><label>Tipus</label>
                  <div className="tipus-chips">{TIPUS_PINYA.map((k) => { const t = tipusById(k); return <button type="button" key={k} className={`chip ${one?.tipus === k || (one && !one.tipus && (one.grup === 'baixos' ? 'baix' : '') === k) ? 'active' : ''}`} style={{ '--tc': t[2] }} onClick={() => setTipus(k)}>{t[1]}</button>; })}</div>
                </div>
              )}
              {one && one.grup === 'referencia' && <Input label="Text de la referència" value={one.etiqueta || one.nom} onChange={(e) => updSel((c) => ({ ...c, etiqueta: e.target.value, nom: e.target.value }))} placeholder="Escenari, Església, Ajuntament…" autoFocus />}
              {one && one.grup !== 'referencia' && esPinyaTab && <div className="grid2">
                <Input label="Etiqueta (a la casella)" value={one.etiqueta ?? ''} onChange={(e) => setField('etiqueta', e.target.value)} placeholder={etiquetaDe({ ...one, etiqueta: '' })} maxLength={14} />
                <Input label="Nom complet" value={one.nom} onChange={(e) => setField('nom', e.target.value)} />
              </div>}
              {one && tab === 'tronc' && <Input label="Nom" value={one.nom} onChange={(e) => setField('nom', e.target.value)} />}
              <div className="grid2">
                {!selected.some((c) => c.grup === 'referencia') && <Input label="Rengla" value={one ? one.rengla || '' : ''} onChange={(e) => setField('rengla', e.target.value)} placeholder="1, 2, dreta…" />}
                {(tab === 'tronc' || selected.some(esTronc)) && <Input label="Pis (1 = baixos)" type="number" value={one ? one.nivell || 0 : ''} onChange={(e) => setField('nivell', Number(e.target.value) || 0)} />}
              </div>
              {esPinyaTab && <div className="grid2">
                <div className="field"><label>Mida</label><div className="row"><button type="button" className="chip" onClick={() => resize(-0.1)}>−</button><span className="small">{one ? `${Math.round((one.mida || 1) * 100)} %` : '…'}</span><button type="button" className="chip" onClick={() => resize(0.1)}>+</button></div></div>
                <div className="field"><label>Gir</label><div className="row"><button type="button" className="chip" onClick={() => rotate(-15)}>↺</button><span className="small">{one ? `${one.rot || 0}°` : '…'}</span><button type="button" className="chip" onClick={() => rotate(15)}>↻</button></div></div>
              </div>}
              {one && esPinyaTab && <div className="grid2">
                <Input label="X" type="number" value={one.x} onChange={(e) => setField('x', Number(e.target.value))} />
                <Input label="Y" type="number" value={one.y} onChange={(e) => setField('y', Number(e.target.value))} />
              </div>}
            </div>
          )}
        </div>
      </div>

      {help && (
        <Modal title="Dreceres" onClose={() => setHelp(false)}>
          <div className="stack small" style={{ gap: '.5rem' }}>
            <div>Arrossega una casella per moure-la. <span className="kbd">Maj</span> + clic per seleccionar-ne diverses. Arrossega pel fons per seleccionar-ne un grup (<span className="kbd">Maj</span>: afegeix).</div>
            <div><span className="kbd">←↑→↓</span> mou 1 punt (<span className="kbd">Maj</span>: 10). <span className="kbd">R</span> gira 15°. <span className="kbd">−</span> i <span className="kbd">+</span>: més petites o més grans.</div>
            <div><span className="kbd">Ctrl/Cmd + C</span> copia, <span className="kbd">+ X</span> talla i <span className="kbd">+ V</span> enganxa, també a una altra plantilla. <span className="kbd">+ D</span> duplica, <span className="kbd">+ Z</span> desfà, <span className="kbd">+ S</span> desa, <span className="kbd">+ A</span> ho selecciona tot.</div>
            <div><span className="kbd">G</span> gira el grup seleccionat al voltant del seu centre (<span className="kbd">Maj</span>: a l'altra banda). <span className="kbd">Ctrl</span> + roda: zoom.</div>
            <div><b>Disposició</b>: alinea en fila o en columna, distribueix a la mateixa distància o posa en recta (per a rengles inclinades). <b>A totes les rengles</b>: retoca una rengla, selecciona-la i aplica-la a les altres, girada al seu lloc. <b>Graella</b>: les caselles s'enganxen a la graella en moure-les.</div>
            <div><span className="kbd">Supr</span> esborra. <span className="kbd">Esc</span> desfà la selecció.</div>
            <div className="muted">Les pestanyes <b>Folre</b>, <b>Manilles</b> i <b>Puntals</b> s'afegeixen amb «Nova pestanya»; <b>Qui canta</b> són posicions sense lloc a la pinya, i les <b>Referències</b> (escenari, església…) ajuden la gent a situar-se.</div>
          </div>
        </Modal>
      )}
      {saveAs !== null && (
        <Modal title="Desa com a plantilla nova" onClose={() => setSaveAs(null)}>
          <Input label="Nom" value={saveAs} onChange={(e) => setSaveAs(e.target.value)} autoFocus />
          <button className="btn block" onClick={saveAsNew} disabled={!saveAs.trim()}>Crea</button>
        </Modal>
      )}
    </div>
  );
}
