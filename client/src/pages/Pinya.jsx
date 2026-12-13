import React, { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, TIPUS_POSICIO, TIPUS_PINYA, GRUP_DEL_TIPUS } from '../api.js';
import { useAuth, canManagePinyes } from '../App.jsx';
import { Spinner, Alert, useLoad, Modal, Avatar, Pill, useToast, Input, Select } from '../components/ui.jsx';
import PinyaDiagram, { PESTANYES, alcadaUtil } from '../components/PinyaDiagram.jsx';

const NIVELL_NOM = { baix: 1, segon: 2, 'terç': 3, quart: 4, quint: 5, 'sisè': 6, 'setè': 7, 'vuitè': 8 };
/** Pis d'una posició del tronc (per a castells creats abans que es desés el nivell, es dedueix del nom) */
function nivellDe(p, maxTronc) {
  if (p.nivell) return p.nivell;
  const n = String(p.nom || '').toLowerCase();
  for (const [k, v] of Object.entries(NIVELL_NOM)) if (n.startsWith(k)) return v;
  if (n.startsWith('dos')) return maxTronc + 1;
  if (n.startsWith('acotxador')) return maxTronc + 2;
  if (n.startsWith('enxaneta')) return maxTronc + 3;
  return 0;
}
const mesures = (m) => [m.alcada_cm && `${m.alcada_cm} cm`, m.alcada_espatlla_cm && `esp. ${m.alcada_espatlla_cm}`, m.alcada_mans_cm && `mans ${m.alcada_mans_cm}`].filter(Boolean).join(' · ');

export default function PinyaPage() {
  const { id, cid } = useParams();
  const { user } = useAuth();
  const toast = useToast();
  const editable = canManagePinyes(user);
  const isTram = id.startsWith('tram:');
  const c = useLoad(() => api.get(`/esdeveniments/${id}/castells`).then((l) => l.find((x) => String(x.id) === String(cid))), [id, cid]);
  const ev = useLoad(() => (isTram ? api.get(`/trams/${id.slice(5)}`).then((t) => ({ titol: `Castells objectiu · ${t.nom}`, respostes: [] })) : api.get(`/esdeveniments/${id}`)), [id]);
  const members = useLoad(() => api.get('/membres'));
  const [sel, setSel] = useState(null);
  const [tab, setTab] = useState('tot');
  const [filter, setFilter] = useState('');
  const [onlyConfirmed, setOnlyConfirmed] = useState(!isTram);
  const [notificar, setNotificar] = useState(!isTram);
  const [showNames, setShowNames] = useState(true);
  const [addPos, setAddPos] = useState(null);
  const [moveMode, setMoveMode] = useState(false);
  const [mode, setMode] = useState('complet');
  const [modeInit, setModeInit] = useState(false);
  const settings = useLoad(() => api.get('/admin/settings').then((r) => r.settings).catch(() => ({})));

  const confirmed = useMemo(() => new Set((ev.data?.respostes || []).filter((r) => r.resposta === 'si').map((r) => r.member_id)), [ev.data]);
  const assignedIds = useMemo(() => new Set((c.data?.posicions || []).map((p) => p.member_id).filter(Boolean)), [c.data]);

  if (c.loading || members.loading || ev.loading) return <Spinner />;
  if (c.error || !c.data) return <Alert type="error">{c.error || 'Castell no trobat'}</Alert>;
  const castell = c.data;
  const posicions = castell.posicions;
  if (!modeInit) { setModeInit(true); if (castell.neta) setMode('neta'); }
  const tePinya = posicions.some((p) => !['tronc', 'canalla', 'canta'].includes(p.grup));
  const canta = posicions.filter((p) => p.grup === 'canta');
  const conflictes = castell.conflictes || [];
  const dispo = new Map((ev.data?.respostes || []).map((r) => [r.member_id, r]));
  const dispoDe = (mid) => {
    const a = dispo.get(mid); const h = castell.hora || '';
    if (!a) return ['sense', 'sense resposta'];
    if (a.resposta === 'no') return ['no', 'no ve'];
    if (h && a.hora_arribada_prevista && a.hora_arribada_prevista > h) return ['tard', `arriba ${a.hora_arribada_prevista}`];
    if (h && a.hora_sortida_prevista && a.hora_sortida_prevista <= h) return ['abans', `marxa ${a.hora_sortida_prevista}`];
    if (a.resposta === 'potser') return ['potser', 'potser'];
    return ['ok', a.hora_arribada_prevista ? `arriba ${a.hora_arribada_prevista}` : a.hora_sortida_prevista ? `marxa ${a.hora_sortida_prevista}` : 've'];
  };
  const ocupables = posicions.filter((p) => p.grup !== 'referencia');
  const nAssigned = ocupables.filter((p) => p.member_id || p.ocult).length;
  const pestanyes = PESTANYES.filter(([k]) => k === 'tot' || k === 'pinya' || posicions.some((p) => p.grup === k));

  const put = (assignacions, extra = {}) => api.put(`/esdeveniments/${id}/castells/${cid}/posicions`, { assignacions, ...extra });
  const assign = async (position_id, member_id) => {
    try { c.setData(await put([{ position_id, member_id }], { notificar: notificar && !!member_id })); setSel(null); } catch (e) { toast(e.message); }
  };
  const removePos = async (p) => {
    if (!confirm(`Eliminar la posició «${p.nom}»?`)) return;
    try { c.setData(await put([{ position_id: p.id, eliminar: true }])); setSel(null); } catch (e) { toast(e.message); }
  };
  const renamePos = async (p) => {
    const nom = prompt('Nom de la posició', p.nom); if (!nom || nom === p.nom) return;
    try { c.setData(await put([{ position_id: p.id, member_id: p.member_id, nom }])); setSel(null); } catch (e) { toast(e.message); }
  };
  const createPos = async () => {
    const t = TIPUS_POSICIO.find((x) => x[0] === addPos.tipus);
    const body = { ...addPos, grup: GRUP_DEL_TIPUS[addPos.tipus] || 'pinya', etiqueta: addPos.tipus === 'referencia' ? addPos.nom : (t?.[3] || ''), y: addPos.tipus === 'referencia' ? 6 : addPos.y };
    try { c.setData(await api.post(`/esdeveniments/${id}/castells/${cid}/posicions`, body)); setAddPos(null); } catch (e) { toast(e.message); }
  };
  const publica = async () => {
    const n = posicions.filter((p) => p.member_id).length;
    const notificar = n > 0 && confirm(`Publicar la pinya i avisar ${n === 1 ? 'la persona col·locada' : `les ${n} persones col·locades`} de la seva posició?\n\n(Cancel·la per publicar-la sense avisar.)`);
    try { const r = await api.put(`/esdeveniments/${id}/castells/${cid}`, { publicat: true, notificar }); c.setData({ ...castell, publicat: 1 }); toast(r.avisats ? `Publicada · ${r.avisats} avisats` : 'Pinya publicada'); } catch (e) { toast(e.message); }
  };
  const notifyAll = async () => { try { const r = await api.post(`/esdeveniments/${id}/castells/${cid}/notificar`); toast(`Avisats ${r.notificats} castellers`); } catch (e) { toast(e.message); } };
  const falques = (castell.falques && castell.falques[mode]) || {};
  const setFalques = async (rengla, sizes) => {
    const next = { ...(castell.falques || { complet: {}, neta: {} }), [mode]: { ...falques, [rengla]: sizes } };
    c.setData({ ...castell, falques: next });
    try { c.setData(await api.put(`/esdeveniments/${id}/castells/${cid}`, { falques: next })); } catch (e) { toast(e.message); }
  };
  const onMove = (pid, x, y) => c.setData((d) => ({ ...d, posicions: d.posicions.map((p) => (p.id === pid ? { ...p, x, y } : p)) }));
  const onMoveEnd = async (pid) => { const p = c.data.posicions.find((q) => q.id === pid); try { await put([{ position_id: p.id, member_id: p.member_id, x: p.x, y: p.y }]); } catch (e) { toast(e.message); } };

  const mine = posicions.find((p) => p.member_id === user.id);
  const list = (members.data || []).filter((m) => (!onlyConfirmed || confirmed.has(m.id)) && (!filter || `${m.nom} ${m.cognoms} ${m.malnom}`.toLowerCase().includes(filter.toLowerCase())));

  return (
    <div className="stack">
      <div>
        <Link to={isTram ? '/castells-objectiu' : `/esdeveniments/${id}`} className="small">‹ {ev.data?.titol}</Link>
        <div className="row between">
          <h1>{castell.nom} <span className="muted" style={{ fontWeight: 400, fontSize: '1rem' }}>{castell.descripcio}</span></h1>
          <Pill type={nAssigned === ocupables.length ? 'ok' : 'warn'}>{nAssigned}/{ocupables.length} posicions</Pill>
        </div>
        {castell.hora && <div className="small muted">⏰ Prova a les <b>{castell.hora}</b>{castell.neta ? ' · prova neta (de segons amunt)' : ''}</div>}
        {castell.publicat === 0 && !isTram && (
          <div className="alert warn row between" style={{ marginTop: '.5rem' }}>
            <span><b>Esborrany:</b> els castellers encara no veuen aquesta pinya. En publicar-la s'avisa qui hi és col·locat.</span>
            {editable && <button className="btn sm" onClick={publica}>Publica la pinya</button>}
          </div>
        )}
        {mine && <div className="alert ok">📍 La teva posició: <b>{mine.nom}</b></div>}
        {conflictes.length > 0 && <div className="alert warn"><b>{conflictes.length} {conflictes.length === 1 ? 'persona col·locada no hi serà' : 'persones col·locades no hi seran'}{castell.hora ? ` a les ${castell.hora}` : ''}:</b> {conflictes.map((k) => `${k.nom} (${k.posicio}: ${k.text})`).join(' · ')}</div>}
      </div>

      {editable && (
        <div className="row">
          <button className={`chip ${!moveMode ? 'active' : ''}`} onClick={() => setMoveMode(false)}>Assignar</button>
          <button className={`chip ${moveMode ? 'active' : ''}`} onClick={() => setMoveMode(true)}>Moure posicions</button>
          <button className="chip" onClick={() => setAddPos({ nom: '', tipus: tab === 'folre' ? 'folre' : tab === 'manilles' ? 'manilles' : tab === 'puntals' ? 'puntal' : 'mans', rengla: '', x: 50, y: 85 })}>+ Posició</button>
          <button className="chip" onClick={() => setShowNames(!showNames)}>{showNames ? 'Veure posicions' : 'Veure noms'}</button>
          {!isTram && <button className="chip" onClick={notifyAll}>🔔 Avisar a tots</button>}
        </div>
      )}

      {tePinya && <div className="card">
        {pestanyes.length > 2 && <div className="row mb" style={{ gap: '.3rem' }}>{pestanyes.map(([k, l]) => <button key={k} className={`chip ${tab === k ? 'active' : ''}`} onClick={() => setTab(k)}>{l}</button>)}</div>}
        <PinyaDiagram posicions={posicions} tab={tab} selectedIds={sel ? new Set([sel.id]) : null} onSelect={(p) => !moveMode && p.grup !== 'referencia' && setSel(p)} showNames={showNames} userId={user.id}
          draggable={moveMode && editable} onMove={onMove} onMoveEnd={onMoveEnd}
          hint={`${moveMode ? 'Arrossega les posicions per reorganitzar la pinya' : editable ? 'Toca una posició per assignar-hi un casteller' : 'Toca una posició per veure qui hi va'} · el número és l'alçada fins a l'espatlla en cm (* = aproximada)`} />
      </div>}

      {!castell.tronc_ocult && <>
        <div className="row" style={{ marginBottom: '-.25rem' }}>
          <button className={`chip ${mode === 'complet' ? 'active' : ''}`} onClick={() => setMode('complet')}>Castell complet</button>
          <button className={`chip ${mode === 'neta' ? 'active' : ''}`} onClick={() => setMode('neta')}>Prova neta (de segons amunt)</button>
        </div>
        <TroncTable posicions={posicions} sel={sel} setSel={setSel} userId={user.id} mode={mode} falques={falques} falquesCm={settings.data?.falques_cm || [2, 4, 6]} onFalques={editable ? setFalques : null} />
      </>}
      {castell.tronc_ocult && !tePinya && <div className="card empty">Aquesta prova és només de tronc. La tècnica avisa a cadascú de la seva posició.</div>}
      {canta.length > 0 && (
        <div className="card">
          <h3>🎤 Qui canta</h3>
          <div className="list">
            {canta.map((p) => (
              <div key={p.id} className={`list-item ${sel?.id === p.id ? 'sel' : ''}`} onClick={() => setSel(p)} style={{ cursor: 'pointer' }}>
                {p.member_id ? <Avatar name={p.member_nom} /> : <span className="muted">🎤</span>}
                <div className="grow"><div className="title">{p.member_nom || <span className="muted">— lliure —</span>}</div><div className="tiny muted">{p.nom}</div></div>
                {p.member_id === user.id && <Pill type="primary">tu</Pill>}
              </div>
            ))}
          </div>
        </div>
      )}

      {sel && (
        <Modal title={sel.nom} onClose={() => setSel(null)}>
          {sel.member_id && <div className="list-item"><Avatar name={sel.member_nom} /><div className="grow"><b>{sel.member_nom}</b><div className="tiny muted">{mesures(sel) || 'sense mides'}</div>{sel.disponibilitat && sel.disponibilitat !== 'ok' && <Pill type={sel.disponibilitat === 'no' ? 'bad' : sel.disponibilitat === 'sense' ? '' : 'warn'}>{sel.disponibilitat_text}</Pill>}</div>{editable && <button className="btn sm ghost" onClick={() => assign(sel.id, null)}>Treure</button>}</div>}
          {!sel.member_id && !editable && <p className="muted">Posició lliure.</p>}
          {editable && (
            <div className="mt">
              <div className="row between mb">
                <input placeholder="Cerca casteller…" value={filter} onChange={(e) => setFilter(e.target.value)} autoFocus style={{ flex: 1, padding: '.5rem', border: '1px solid var(--line)', borderRadius: 10 }} />
              </div>
              {!isTram && <label className="check"><input type="checkbox" checked={onlyConfirmed} onChange={(e) => setOnlyConfirmed(e.target.checked)} /> Només qui ha confirmat ({confirmed.size})</label>}
              {!isTram && castell.publicat !== 0 && <label className="check"><input type="checkbox" checked={notificar} onChange={(e) => setNotificar(e.target.checked)} /> Avisar el casteller de la seva posició</label>}
              {!isTram && castell.publicat === 0 && <div className="tiny muted">Pinya en esborrany: els avisos s'enviaran quan la publiquis.</div>}
              <div className="picker list">
                {list.map((m) => (
                  <div key={m.id} className="list-item" onClick={() => assign(sel.id, m.id)}>
                    <Avatar name={m.nom_mostrar} />
                    <div className="grow"><div className="title">{m.nom_mostrar}</div><div className="tiny muted">{[m.posicio_tronc, ...(m.posicions_pinya || [])].filter(Boolean).join(', ')}{mesures(m) ? ` · ${mesures(m)}` : ''}</div></div>
                    {!isTram && (() => { const [st, tx] = dispoDe(m.id); return st === 'ok' && tx === 've' ? null : <Pill type={st === 'no' ? 'bad' : st === 'sense' ? '' : 'warn'}>{tx}</Pill>; })()}
                    {assignedIds.has(m.id) && <Pill>ja col·locat</Pill>}
                  </div>
                ))}
                {list.length === 0 && <div className="empty">Ningú coincideix.</div>}
              </div>
              <div className="row mt"><button className="btn sm ghost" onClick={() => renamePos(sel)}>Canvia el nom</button><button className="btn sm ghost" style={{ color: 'var(--bad)' }} onClick={() => removePos(sel)}>Elimina la posició</button></div>
            </div>
          )}
        </Modal>
      )}

      {addPos && (
        <Modal title="Nova posició" onClose={() => setAddPos(null)}>
          <Select label="Tipus" value={addPos.tipus} onChange={(e) => setAddPos({ ...addPos, tipus: e.target.value })} options={[...TIPUS_PINYA, 'tronc', 'canalla', 'canta', 'referencia'].map((k) => { const t = TIPUS_POSICIO.find((x) => x[0] === k); return [k, t[1]]; })} />
          <Input label="Nom" value={addPos.nom} onChange={(e) => setAddPos({ ...addPos, nom: e.target.value })} placeholder={addPos.tipus === 'referencia' ? 'Escenari' : addPos.tipus === 'canta' ? 'Canta 1' : 'Terceres mans 2'} autoFocus />
          {addPos.tipus === 'tronc' && <Input label="Pis (1 = baixos)" type="number" value={addPos.nivell || ''} onChange={(e) => setAddPos({ ...addPos, nivell: Number(e.target.value) || 0 })} />}
          <button className="btn block" onClick={createPos} disabled={!addPos.nom.trim()}>Afegeix</button>
        </Modal>
      )}
    </div>
  );
}

/**
 * Taula del tronc: un pis per fila, una rengla per columna, amb l'alçada acumulada fins a l'espatlla de cada pis.
 * mode 'complet' compta des dels baixos; 'neta' (prova neta) comença als segons, que van a terra.
 * falques: { rengla: [cm, cm] } sota la primera persona de cada rengla; falquesCm: mides disponibles.
 */
export function TroncTable({ posicions, sel, setSel, userId, mode = 'complet', falques = {}, falquesCm = [], onFalques }) {
  const raw = posicions.filter((p) => ['baixos', 'tronc', 'canalla'].includes(p.grup));
  if (!raw.length) return null;
  const maxTronc = Math.max(0, ...raw.filter((p) => p.grup !== 'canalla').map((p) => nivellDe(p, 0)));
  const tronc = raw.map((p) => ({ ...p, nivell: nivellDe(p, maxTronc) }));
  const rengles = [...new Set(tronc.filter((p) => p.grup !== 'canalla').map((p) => p.rengla))];
  const nivells = [...new Set(tronc.map((p) => p.nivell || 0))].sort((a, b) => a - b).filter((n) => mode !== 'neta' || n !== 1);
  const falcaTotal = (r) => (falques[r] || []).reduce((a, b) => a + b, 0);
  const acum = {};
  for (const r of rengles) {
    let sum = falcaTotal(r), complet = true;
    acum[r] = {};
    for (const n of nivells) {
      const p = tronc.find((q) => q.rengla === r && (q.nivell || 0) === n && q.grup !== 'canalla');
      if (!p) continue;
      const h = alcadaUtil(p);
      if (h) sum += h.v; else complet = false;
      acum[r][n] = { sum, complet, h };
    }
  }
  // Suggeriment: quantes falques caldrien perquè totes les rengles arribin a la més alta (al pis més alt complet)
  const topLevel = [...nivells].reverse().find((n) => rengles.every((r) => acum[r][n]?.complet));
  const tops = topLevel ? Object.fromEntries(rengles.map((r) => [r, acum[r][topLevel].sum])) : null;
  const maxTop = tops ? Math.max(...Object.values(tops)) : 0;
  const Cell = ({ p, extra }) => {
    const h = alcadaUtil(p);
    return (
      <div className={`cell ${sel?.id === p.id ? 'sel' : ''} ${p.member_id === userId ? 'me' : ''}`} onClick={() => setSel?.(p)} title={p.nom}>
        <div className={`who ${p.member_id ? '' : 'free'}`}>{p.member_nom || (p.member_id === undefined ? p.nom : '— lliure —')}</div>
        {h && <div className="tiny">{h.v}{h.aprox ? '*' : ''} cm</div>}
        {extra}
      </div>
    );
  };
  const rows = [...nivells].reverse().map((n) => {
    const canalla = tronc.filter((p) => p.grup === 'canalla' && (p.nivell || 0) === n);
    const perRengla = rengles.map((r) => tronc.find((q) => q.rengla === r && (q.nivell || 0) === n && q.grup !== 'canalla'));
    const nomNivell = perRengla.find(Boolean)?.nom.replace(/ .*/, '') || canalla[0]?.nom || '';
    const vals = rengles.map((r) => acum[r][n]).filter((a) => a && a.complet).map((a) => a.sum);
    const diff = vals.length > 1 ? Math.max(...vals) - Math.min(...vals) : null;
    const nomesCanalla = canalla.length > 0 && !perRengla.some(Boolean);
    return (
      <tr key={n}>
        <td className="lvl">{nomesCanalla ? (canalla[0].nom.startsWith('Dos') ? 'Dosos' : canalla[0].nom.replace(/ .*/, '')) : nomNivell}</td>
        {nomesCanalla
          ? <td colSpan={rengles.length}><div className="row" style={{ justifyContent: 'center' }}>{canalla.map((p) => <Cell key={p.id} p={p} />)}</div></td>
          : rengles.map((r, i) => {
            const p = perRengla[i];
            if (!p) return <td key={r} />;
            const a = acum[r][n];
            return <td key={r}><Cell p={p} extra={a?.h ? <div className="acum">acum. {a.sum}{a.complet ? '' : '*'}</div> : null} /></td>;
          })}
        <td>{diff !== null && <span className={`diff ${diff > 10 ? 'bad' : diff > 5 ? 'warn' : ''}`}>{diff} cm</span>}{canalla.length > 0 && !nomesCanalla && <div className="row" style={{ justifyContent: 'center' }}>{canalla.map((p) => <Cell key={p.id} p={p} />)}</div>}</td>
      </tr>
    );
  });
  const falcaRow = (onFalques || Object.keys(falques).length > 0) && (
    <tr className="falques-row">
      <td className="lvl">Falques</td>
      {rengles.map((r) => (
        <td key={r}>
          <div className="row" style={{ justifyContent: 'center', gap: '.25rem' }}>
            {(falques[r] || []).map((cm, i) => <span key={i} className="pill warn" style={{ cursor: onFalques ? 'pointer' : 'default' }} title={onFalques ? 'Treu la falca' : ''} onClick={() => onFalques?.(r, (falques[r] || []).filter((_, j) => j !== i))}>{cm} cm{onFalques ? ' ✕' : ''}</span>)}
            {onFalques && falquesCm.length > 0 && <select value="" onChange={(e) => e.target.value && onFalques(r, [...(falques[r] || []), Number(e.target.value)])} style={{ padding: '.15rem', borderRadius: 6, border: '1px solid var(--line)', fontSize: '.75rem' }}><option value="">+ falca</option>{falquesCm.map((cm) => <option key={cm} value={cm}>{cm} cm</option>)}</select>}
          </div>
          {falcaTotal(r) > 0 && <div className="acum">total {falcaTotal(r)} cm</div>}
          {tops && maxTop - tops[r] > 0 && <div className="tiny" style={{ color: 'var(--warn)' }}>falten {maxTop - tops[r]} cm</div>}
        </td>
      ))}
      <td />
    </tr>
  );
  return (
    <div className="card tbl-wrap">
      <h3>Tronc i pom de dalt{mode === 'neta' ? ' · prova neta' : ''}</h3>
      <p className="tiny muted">Cada cel·la mostra l'alçada fins a l'espatlla del casteller i l'acumulada des del terra{mode === 'neta' ? ' (els segons van a terra; els baixos no compten)' : ''}, falques incloses. L'última columna és la diferència entre rengles en aquell pis (taronja a partir de 5 cm, vermell a partir de 10). * = alçada aproximada.</p>
      <table className="tronc-tbl">
        <thead><tr><th>Pis</th>{rengles.map((r) => <th key={r}>{r === 'única' ? 'Pilar' : r === 'pilar' ? 'Pilar central' : r === 'agulla' ? 'Agulla' : `Rengla ${r}`}</th>)}<th>Dif.</th></tr></thead>
        <tbody>{rows}{falcaRow}</tbody>
      </table>
      {onFalques && <div className="tiny muted mt">Les falques van sota {mode === 'neta' ? 'els segons' : 'els baixos'} de la rengla. «Falten X cm» indica quant li falta a la rengla per igualar la més alta al pis més alt complet. Les mides es defineixen a Configuració.</div>}
    </div>
  );
}
