import React, { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, TIPUS, fmtLong, cap, todayStr } from '../api.js';
import { useAuth, canManageEvents, canManagePinyes, canSend } from '../App.jsx';
import { Spinner, Alert, useLoad, Modal, Avatar, Pill, Tabs, Textarea, Select, useToast, Input } from '../components/ui.jsx';
import { Rsvp, Counts } from '../components/EventCard.jsx';
import CotxesTab, { cotxeActiu } from '../components/Cotxes.jsx';

const APAT_NOM = { esmorzar: 'Esmorzar', dinar: 'Dinar', berenar: 'Berenar', sopar: 'Sopar' };
const ESTAT = { previst: ['Previst', ''], descarregat: ['Descarregat', 'ok'], carregat: ['Carregat', 'warn'], intent: ['Intent', 'bad'], intent_desmuntat: ['Intent desmuntat', 'bad'] };

export default function EventPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const ev = useLoad(() => api.get(`/esdeveniments/${id}`), [id]);
  const [tab, setTab] = useState(() => new URLSearchParams(window.location.search).get('tab') || 'info'); // ?tab=cotxes des dels avisos
  const [comment, setComment] = useState(null);
  const [newCastell, setNewCastell] = useState('');
  const [msg, setMsg] = useState(null);
  const [hores, setHores] = useState(null); // { tard, abans }
  const oficials = useLoad(() => (canManagePinyes(user) ? api.get('/trams').catch(() => []) : Promise.resolve([])), []);
  const grups = useLoad(() => (canSend(user) || canManageEvents(user) ? api.get('/grups').catch(() => []) : Promise.resolve([])), []);
  const [copia, setCopia] = useState('');
  const [newHora, setNewHora] = useState('');
  const [picker, setPicker] = useState(null); // instrument per afegir músic
  const [cadena, setCadenaState] = useState(() => { try { return localStorage.getItem(`pissarra_cadena_${id}`) !== '0'; } catch { return true; } });
  const [dragId, setDragId] = useState(null);
  const [overId, setOverId] = useState(null);
  const members = useLoad(() => api.get('/membres'));
  const pissarra = useLoad(() => (tab === 'castells' ? api.get(`/esdeveniments/${id}/pissarra`) : Promise.resolve(null)), [tab, id, ev.data?.castells?.length]);

  if (ev.loading) return <Spinner />;
  if (ev.error) return <Alert type="error">{ev.error}</Alert>;
  const e = ev.data;
  const t = TIPUS[e.tipus] || TIPUS.altres;
  const staff = canManageEvents(user);
  const mapsQuery = [e.lloc, e.adreca, e.poblacio].filter(Boolean).join(', ');
  const mapsUrl = e.maps_url || (mapsQuery ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapsQuery)}` : null);
  const directionsUrl = mapsQuery ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(mapsQuery)}` : e.maps_url || null;
  const isToday = e.data === todayStr();

  const saveHores = async () => {
    try {
      const r = await api.post(`/esdeveniments/${e.id}/assistencia`, { resposta: e.la_meva?.resposta || 'si', comentari: e.la_meva?.comentari || '', hora_arribada_prevista: hores.tardOn ? hores.tard : '', hora_sortida_prevista: hores.abansOn ? hores.abans : '' });
      ev.setData({ ...e, ...r }); setHores(null); toast('Desat');
    } catch (er) { toast(er.message); }
  };
  const checkin = async (desfer = false) => {
    try { const r = await api.post(`/esdeveniments/${e.id}/arribada`, { desfer }); ev.setData({ ...e, ...r }); toast(desfer ? 'Arribada desfeta' : 'Arribada confirmada. Bona feina! 💪'); } catch (er) { toast(er.message); }
  };
  const saveComment = async () => {
    try { const r = await api.post(`/esdeveniments/${e.id}/assistencia`, { resposta: e.la_meva?.resposta || 'si', comentari: comment }); ev.setData({ ...e, ...r }); setComment(null); toast('Comentari desat'); } catch (er) { toast(er.message); }
  };
  const addCastell = async (obrir = true) => {
    if (!newCastell.trim()) return;
    try { const c = await api.post(`/esdeveniments/${e.id}/castells`, { nom: newCastell.trim(), hora: newHora }); setNewCastell(''); ev.reload(); pissarra.reload(); if (obrir && c.posicions.length) nav(`/esdeveniments/${e.id}/pinyes/${c.id}`); } catch (er) { toast(er.message); }
  };
  const addDescans = async () => { try { await api.post(`/esdeveniments/${e.id}/castells`, { nom: 'Descans', hora: newHora }); setNewHora(''); ev.reload(); pissarra.reload(); } catch (er) { toast(er.message); } };
  const setCastell = async (c, patch) => { try { await api.put(`/esdeveniments/${e.id}/castells/${c.id}`, patch); pissarra.reload(); if (patch.estat) ev.reload(); } catch (er) { toast(er.message); } };
  const setEstat = (c, estat) => setCastell(c, { estat });
  // Pissarra: ordre arrossegant i hores en cadena (hora anterior + durada)
  const setCadena = (v) => { setCadenaState(v); try { localStorage.setItem(`pissarra_cadena_${id}`, v ? '1' : '0'); } catch {} if (v) putPissarra({ cadena: true }); };
  const putPissarra = async (body) => { try { pissarra.setData(await api.put(`/esdeveniments/${e.id}/pissarra`, body)); ev.reload(); } catch (er) { toast(er.message); } };
  const mou = (fromId, toId) => {
    const ids = (pissarra.data || []).map((c) => c.id); const from = ids.indexOf(fromId), to = ids.indexOf(toId);
    if (from < 0 || to < 0 || from === to) return;
    ids.splice(to, 0, ids.splice(from, 1)[0]);
    pissarra.setData((d) => ids.map((x) => d.find((c) => c.id === x))); // optimista
    putPissarra({ ids, cadena });
  };
  const mouPas = (c, delta) => { const ids = (pissarra.data || []).map((x) => x.id); const i = ids.indexOf(c.id); const j = i + delta; if (j < 0 || j >= ids.length) return; mou(c.id, ids[j]); };
  const setHora = (c, hora) => putPissarra({ des_de: c.id, hora, cadena });
  const setDurada = async (c, durada) => { pissarra.setData((d) => d.map((x) => (x.id === c.id ? { ...x, durada } : x))); try { await api.put(`/esdeveniments/${e.id}/castells/${c.id}`, { durada }); if (cadena) await putPissarra({ cadena: true }); } catch (er) { toast(er.message); } };
  const publica = async (c) => {
    const notificar = c.assignats > 0 && confirm(`Publicar la pinya del ${c.nom} i avisar ${c.assignats === 1 ? 'la persona col·locada' : `les ${c.assignats} persones col·locades`} de la seva posició?\n\n(Cancel·la per publicar-la sense avisar.)`);
    try { const r = await api.put(`/esdeveniments/${e.id}/castells/${c.id}`, { publicat: true, notificar }); toast(r.avisats ? `Publicada · ${r.avisats} avisats` : 'Pinya publicada'); pissarra.reload(); ev.reload(); } catch (er) { toast(er.message); }
  };
  const delCastell = async (c) => { if (!confirm(`Eliminar «${c.nom}» de la pissarra?`)) return; await api.del(`/esdeveniments/${e.id}/castells/${c.id}`); ev.reload(); pissarra.reload(); };
  const del = async () => {
    const serie = e.serie_id && confirm('Aquesta activitat forma part d\'una sèrie. Vols eliminar també totes les següents de la sèrie?\n\nAccepta = tota la sèrie des d\'avui · Cancel·la = només aquesta');
    if (!serie && !confirm('Segur que vols eliminar aquesta activitat?')) return;
    await api.del(`/esdeveniments/${e.id}${serie ? '?serie=1' : ''}`); nav('/calendari');
  };
  const cancel = async () => {
    if (!confirm(`${e.cancelat ? 'Reactivar' : 'Cancel·lar'} l'activitat i avisar als que havien confirmat?`)) return;
    await api.put(`/esdeveniments/${e.id}`, { cancelat: !e.cancelat, notificar: true }); ev.reload();
  };
  const sendMsg = async () => {
    try { const body = msg.destinataris.startsWith('grup:') ? { ...msg, grup_id: msg.destinataris.slice(5) } : msg; const r = await api.post(`/esdeveniments/${e.id}/missatge`, body); toast(`Missatge enviat a ${r.total} membres`); setMsg(null); } catch (er) { toast(er.message); }
  };
  const respondFor = async (mid, resposta) => {
    try { const r = await api.post(`/esdeveniments/${e.id}/assistencia`, { member_id: mid, resposta }); ev.setData({ ...e, ...r }); toast('Resposta desada'); } catch (er) { toast(er.message); }
  };
  const arribadaFor = async (mid, desfer) => {
    try { const r = await api.post(`/esdeveniments/${e.id}/arribada`, { member_id: mid, desfer }); ev.setData({ ...e, ...r }); } catch (er) { toast(er.message); }
  };
  const setMusics = async (inst, ids, notificar = true) => {
    try { const r = await api.put(`/esdeveniments/${e.id}/musics`, { [inst]: ids, notificar }); ev.setData({ ...e, ...r }); setPicker(null); } catch (er) { toast(er.message); }
  };
  const copiaOficial = async () => {
    if (!copia) return;
    try { const c = await api.post(`/esdeveniments/${e.id}/castells`, { copia_de: copia }); setCopia(''); ev.reload(); nav(`/esdeveniments/${e.id}/pinyes/${c.id}`); } catch (er) { toast(er.message); }
  };

  const tabs = [['info', 'Informació'], ['assistencia', `Assistència (${e.assistencia.si})`], ['castells', e.tipus === 'assaig' ? `Pissarra${e.castells.length ? ` (${e.castells.length})` : ''}` : `Castells i músics${e.castells.length ? ` (${e.castells.length})` : ''}`],
    ...(cotxeActiu(e) ? [['cotxes', '🚗 Cotxes']] : []),
    ...((e.apat || e.autocar) && staff ? [['inscripcions', `${e.apat ? APAT_NOM[e.apat.tipus] : ''}${e.apat && e.autocar ? ' i ' : ''}${e.autocar ? 'autocar' : ''} (${(e.inscripcions_resum?.apat?.total || 0) + (e.inscripcions_resum?.autocar?.places || 0)})`]] : [])];

  return (
    <div className="stack">
      <div>
        <Link to="/calendari" className="small">‹ Calendari</Link>
        <div className="row" style={{ gap: '.4rem', marginTop: '.3rem' }}>
          <span className="typedot" style={{ background: t.color }} /><span className="small muted">{t.label}</span>
          {e.cancelat ? <Pill type="bad">Cancel·lat</Pill> : null}{e.visible === 0 && <Pill>Esborrany (no visible)</Pill>}
        </div>
        <h1 style={{ textDecoration: e.cancelat ? 'line-through' : 'none' }}>{e.titol}</h1>
        <div className="muted">{cap(fmtLong(e.data))} {e.hora_inici && `· ${e.hora_inici}${e.hora_fi ? `–${e.hora_fi}` : ''}`}</div>
        {e.lloc && <div>📍 {mapsUrl ? <a href={mapsUrl} target="_blank" rel="noreferrer">{e.lloc}{e.poblacio && `, ${e.poblacio}`}</a> : e.lloc}</div>}
      </div>

      {e.les_meves_posicions.length > 0 && (
        <div className="card" style={{ background: 'var(--primary-soft)' }}>
          <b>La teva posició:</b> {e.les_meves_posicions.map((p) => <Link key={p.castell_id} to={`/esdeveniments/${e.id}/pinyes/${p.castell_id}`} style={{ marginLeft: 6 }}><Pill type="primary">{p.castell}: {p.posicio}</Pill></Link>)}
        </div>
      )}

      {!e.cancelat && e.data >= todayStr() && (
        <div className="card">
          <b>Vindràs?</b>
          <Rsvp ev={e} onChange={(r) => ev.setData({ ...e, ...r })} />
          {e.limit_confirmacio && <div className="tiny muted mt">Termini per confirmar: {e.limit_confirmacio.replace('T', ' ')}</div>}
          {e.la_meva && e.la_meva.resposta !== 'no' && (hores === null
            ? <div className="small mt">
              {e.la_meva.hora_arribada_prevista && <span>⏰ Arribo més tard, a les <b>{e.la_meva.hora_arribada_prevista}</b> · </span>}
              {e.la_meva.hora_sortida_prevista && <span>⏰ Marxo abans, a les <b>{e.la_meva.hora_sortida_prevista}</b> · </span>}
              <a href="#" onClick={(ev2) => { ev2.preventDefault(); setHores({ tardOn: !!e.la_meva.hora_arribada_prevista, tard: e.la_meva.hora_arribada_prevista || e.hora_inici || '', abansOn: !!e.la_meva.hora_sortida_prevista, abans: e.la_meva.hora_sortida_prevista || e.hora_fi || '' }); }}>{e.la_meva.hora_arribada_prevista || e.la_meva.hora_sortida_prevista ? 'Canvia els horaris' : 'Vinc més tard o marxo abans'}</a>
            </div>
            : <div className="mt stack" style={{ gap: '.4rem' }}>
              <label className="check"><input type="checkbox" checked={hores.tardOn} onChange={(ev2) => setHores({ ...hores, tardOn: ev2.target.checked })} /> Vinc més tard, arribaré a les <input type="time" value={hores.tard} disabled={!hores.tardOn} onChange={(ev2) => setHores({ ...hores, tard: ev2.target.value })} style={{ padding: '.3rem', border: '1px solid var(--line)', borderRadius: 8 }} /></label>
              <label className="check"><input type="checkbox" checked={hores.abansOn} onChange={(ev2) => setHores({ ...hores, abansOn: ev2.target.checked })} /> Marxo abans, sortiré a les <input type="time" value={hores.abans} disabled={!hores.abansOn} onChange={(ev2) => setHores({ ...hores, abans: ev2.target.value })} style={{ padding: '.3rem', border: '1px solid var(--line)', borderRadius: 8 }} /></label>
              <div className="row"><button className="btn sm" onClick={saveHores} disabled={(hores.tardOn && !hores.tard) || (hores.abansOn && !hores.abans)}>Desa</button><button className="btn sm ghost" onClick={() => setHores(null)}>Cancel·la</button></div>
            </div>)}
          {e.la_meva && (comment === null
            ? <div className="small mt">{e.la_meva.comentari ? <>💬 {e.la_meva.comentari} · </> : null}<a href="#" onClick={(ev2) => { ev2.preventDefault(); setComment(e.la_meva.comentari || ''); }}>{e.la_meva.comentari ? 'Edita el comentari' : 'Afegeix un comentari (porto el cotxe, duc la canalla…)'}</a></div>
            : <div className="mt"><Textarea value={comment} onChange={(ev2) => setComment(ev2.target.value)} placeholder="Porto cotxe amb 3 places…" /><div className="row"><button className="btn sm" onClick={saveComment}>Desa</button><button className="btn sm ghost" onClick={() => setComment(null)}>Cancel·la</button></div></div>)}
        </div>
      )}

      {!e.cancelat && isToday && (
        <div className="card" style={{ background: e.la_meva?.hora_arribada ? 'var(--ok-soft)' : 'var(--card)' }}>
          {e.la_meva?.hora_arribada
            ? <div className="row between"><span>✅ Has confirmat l'arribada a les <b>{e.la_meva.hora_arribada}</b></span><button className="btn sm ghost" onClick={() => checkin(true)}>Desfer</button></div>
            : <div className="row between"><div><b>Ja hi ets?</b><div className="small muted">Confirma l'arribada quan siguis a l'activitat.</div></div><button className="btn ok" onClick={() => checkin(false)}>✓ He arribat</button></div>}
        </div>
      )}

      {!e.cancelat && e.data >= todayStr() && (e.vinculats || []).length > 0 && (
        <div className="card">
          <b>Respon per…</b>
          {e.vinculats.map((v) => (
            <div key={v.id} className="vinculat">
              <div className="row between"><span>{v.nom_mostrar}{v.es_canalla ? ' 🧒' : ''}</span>{isToday && (v.hora_arribada ? <span className="small">✅ arribat {v.hora_arribada} <a href="#" onClick={(ev2) => { ev2.preventDefault(); arribadaFor(v.id, true); }}>desfer</a></span> : <button className="btn sm ok" onClick={() => arribadaFor(v.id, false)}>Ha arribat</button>)}</div>
              <div className="rsvp" style={{ marginTop: '.35rem' }}>
                <button className={`si ${v.resposta === 'si' ? 'active' : ''}`} onClick={() => respondFor(v.id, 'si')}>✓ Ve</button>
                <button className={`potser ${v.resposta === 'potser' ? 'active' : ''}`} onClick={() => respondFor(v.id, 'potser')}>? Potser</button>
                <button className={`no ${v.resposta === 'no' ? 'active' : ''}`} onClick={() => respondFor(v.id, 'no')}>✕ No ve</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {staff && (
        <div className="row">
          <Link className="btn sm secondary" to={`/esdeveniments/${e.id}/edita`}>Edita</Link>
          <button className="btn sm secondary" onClick={() => setMsg({ destinataris: 'tots', titol: '', cos: '' })}>Missatge</button>
          <button className="btn sm ghost" onClick={cancel}>{e.cancelat ? 'Reactiva' : 'Cancel·la'}</button>
          <button className="btn sm ghost" style={{ color: 'var(--bad)' }} onClick={del}>Elimina</button>
        </div>
      )}

      <Tabs tabs={tabs} value={tab} onChange={setTab} />

      {tab === 'info' && (
        <div className="card stack">
          {e.descripcio && <p style={{ whiteSpace: 'pre-wrap' }}>{e.descripcio}</p>}
          {(e.convocatoria_hora || e.convocatoria_lloc) && <div><b>Convocatòria:</b> {[e.convocatoria_hora, e.convocatoria_lloc].filter(Boolean).join(' · ')}</div>}
          {e.transport && <div><b>Transport:</b> {e.transport}</div>}
          {e.castells_previstos && <div><b>Castells previstos:</b> {e.castells_previstos}</div>}
          {e.adreca && <div><b>Adreça:</b> {e.adreca}{e.poblacio && `, ${e.poblacio}`}</div>}
          {!e.descripcio && !e.convocatoria_hora && !e.transport && !e.castells_previstos && <p className="muted small">Sense més detalls.</p>}
          {mapsQuery && <iframe title="Mapa" src={`https://maps.google.com/maps?q=${encodeURIComponent(mapsQuery)}&z=15&output=embed`} style={{ width: '100%', height: 220, border: 0, borderRadius: 10 }} loading="lazy" />}
          <div className="row">
            {directionsUrl && <a className="btn sm secondary" href={directionsUrl} target="_blank" rel="noreferrer">🧭 Com arribar-hi</a>}
            {mapsUrl && <a className="btn sm ghost" href={mapsUrl} target="_blank" rel="noreferrer">Obre a Google Maps</a>}
            <a className="btn sm ghost" href={`/api/esdeveniments/${e.id}/ics`}>📅 Afegir al calendari</a>
            <Link className="btn sm ghost" to="/notificacions">Sincronitza tot el calendari</Link>
          </div>
        </div>
      )}

      {tab === 'info' && (e.apat || e.autocar) && !e.cancelat && <InscripcioCards e={e} onChange={(r) => ev.setData({ ...e, ...r })} />}
      {tab === 'assistencia' && <AttendanceTab e={e} staff={staff} reload={ev.reload} />}
      {tab === 'inscripcions' && <InscripcionsTab e={e} />}
      {tab === 'cotxes' && cotxeActiu(e) && <CotxesTab e={e} />}

      {tab === 'castells' && (
        <div className="stack">
          {(e.tipus !== 'assaig' || Object.values(e.musics || {}).some((l) => l.length)) && (
            <div className="card">
              <div className="row between"><h3>Músics</h3>{canManagePinyes(user) || staff ? <span className="tiny muted">Toca un nom per treure'l</span> : null}</div>
              {[['gralla', '🎺 Gralles'], ['tabal', '🥁 Tabals']].map(([inst, label]) => (
                <div key={inst} className="row" style={{ padding: '.35rem 0', borderBottom: '1px solid var(--line)' }}>
                  <b style={{ width: 90 }}>{label}</b>
                  {(e.musics?.[inst] || []).map((m) => <span key={m.id} className={`pill ${m.disponibilitat === 'no' ? 'bad' : m.disponibilitat && m.disponibilitat !== 'ok' && m.disponibilitat !== 'sense' ? 'warn' : 'primary'}`} style={{ cursor: canManagePinyes(user) || staff ? 'pointer' : 'default' }} title={m.disponibilitat_text} onClick={() => (canManagePinyes(user) || staff) && confirm(`Treure ${m.nom_mostrar} de ${inst === 'gralla' ? 'les gralles' : 'els tabals'}?`) && setMusics(inst, e.musics[inst].filter((x) => x.id !== m.id).map((x) => x.id), false)}>{m.nom_mostrar}{m.disponibilitat_text && m.disponibilitat !== 'ok' ? ` · ${m.disponibilitat_text}` : ''}</span>)}
                  {(e.musics?.[inst] || []).length === 0 && <span className="small muted">—</span>}
                  {(canManagePinyes(user) || staff) && <button className="chip" onClick={() => setPicker(inst)}>+ Afegeix</button>}
                </div>
              ))}
            </div>
          )}
          {picker && (
            <Modal title={picker === 'gralla' ? 'Afegeix una gralla' : 'Afegeix un tabal'} onClose={() => setPicker(null)}>
              <div className="picker list">
                {(members.data || []).filter((m) => !(e.musics?.[picker] || []).some((x) => x.id === m.id)).sort((a, b) => ((b.instruments || []).includes(picker) ? 1 : 0) - ((a.instruments || []).includes(picker) ? 1 : 0) || a.nom_mostrar.localeCompare(b.nom_mostrar)).map((m) => {
                  const r = (e.respostes || []).find((x) => x.member_id === m.id);
                  return <div key={m.id} className="list-item" onClick={() => setMusics(picker, [...(e.musics?.[picker] || []).map((x) => x.id), m.id])}><Avatar name={m.nom_mostrar} /><div className="grow"><div className="title">{m.nom_mostrar}</div><div className="tiny muted">{(m.instruments || []).length ? m.instruments.join(', ') : 'sense instrument a la fitxa'}</div></div>{r && <Pill type={r.resposta === 'si' ? 'ok' : r.resposta === 'no' ? 'bad' : 'warn'}>{{ si: 've', no: 'no ve', potser: 'potser' }[r.resposta]}</Pill>}</div>;
                })}
              </div>
              <div className="tiny muted mt">Primer surten els que tenen l'instrument a la fitxa. El músic rep un avís.</div>
            </Modal>
          )}
          {e.castells.length === 0 && <div className="card empty">Encara no hi ha cap prova a la pissarra.</div>}
          {e.castells.length > 0 && (
            <div className="card">
              <div className="row between"><h3>Pissarra {e.tipus === 'assaig' ? 'de l\'assaig' : ''}</h3>
                <Link className="btn sm secondary" to={`/esdeveniments/${e.id}/pantalla`} title="Per a la tele o el projector: la prova que toca, en gran">📺 Pantalla gran</Link>
                {canManagePinyes(user)
                  ? <label className="check small" title="L'hora de cada prova surt de l'anterior més la seva durada"><input type="checkbox" checked={cadena} onChange={(ev2) => setCadena(ev2.target.checked)} /> Hores en cadena</label>
                  : <span className="tiny muted">{(pissarra.data || []).some((c) => c.hora) ? 'Per ordre' : 'Encara sense hores'}</span>}</div>
              {(() => { const l = pissarra.data || []; const last = l[l.length - 1]; const fi = last?.hora && /^\d{2}:\d{2}$/.test(last.hora) ? (() => { const [h, m] = last.hora.split(':').map(Number); const t = h * 60 + m + (last.durada || 5); return `${String(Math.floor(t / 60) % 24).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; })() : ''; const total = l.reduce((a, c) => a + (c.durada || 5), 0); return l.length ? <div className="tiny muted">{l.length} proves · {total} min en total{fi ? ` · acaba cap a les ${fi}` : ''}</div> : null; })()}
              <div className="pissarra">
                {(pissarra.data || e.castells).map((c) => {
                  const te = c.total > 0;
                  const conf = c.conflictes || [];
                  return (
                    <div key={c.id} className={`prova ${!te ? 'noc' : ''} ${dragId === c.id ? 'dragging' : ''} ${overId === c.id && dragId && dragId !== c.id ? 'over' : ''}`}
                      draggable={canManagePinyes(user)} onDragStart={(ev2) => { setDragId(c.id); ev2.dataTransfer.effectAllowed = 'move'; try { ev2.dataTransfer.setData('text/plain', c.id); } catch {} }}
                      onDragOver={(ev2) => { if (dragId) { ev2.preventDefault(); if (overId !== c.id) setOverId(c.id); } }} onDrop={(ev2) => { ev2.preventDefault(); if (dragId && dragId !== c.id) mou(dragId, c.id); setDragId(null); setOverId(null); }} onDragEnd={() => { setDragId(null); setOverId(null); }}>
                      {canManagePinyes(user) && <div className="nansa" title="Arrossega per reordenar"><span className="grip">⋮⋮</span><span className="fletxes"><button type="button" onClick={() => mouPas(c, -1)} aria-label="Puja">▲</button><button type="button" onClick={() => mouPas(c, 1)} aria-label="Baixa">▼</button></span></div>}
                      <div className="hora">{canManagePinyes(user)
                        ? <><input type="time" value={c.hora || ''} onChange={(ev2) => setHora(c, ev2.target.value)} /><div className="durada"><input type="number" min="1" max="240" value={c.durada || 5} onChange={(ev2) => setDurada(c, Math.max(1, Math.min(240, Number(ev2.target.value) || 5)))} title="Durada estimada en minuts" /><span>min</span></div></>
                        : <><b>{c.hora || '—'}</b>{c.durada ? <div className="tiny muted">{c.durada} min</div> : null}</>}</div>
                      <div className="grow" style={{ minWidth: 0 }}>
                        <div className="row" style={{ gap: '.4rem' }}>
                          {te ? <Link to={`/esdeveniments/${e.id}/pinyes/${c.id}`}><b style={{ fontSize: '1.05rem' }}>{c.nom}</b></Link> : <b style={{ fontSize: '1.05rem' }}>{c.nom}</b>}
                          {c.descripcio && c.descripcio !== c.nom && <span className="small muted">{c.descripcio}</span>}
                          {c.neta ? <Pill>prova neta</Pill> : null}
                          {te && c.publicat === 0 && <Pill type="warn" title="Els castellers encara no la veuen">esborrany</Pill>}
                          {te && <Pill type={c.assignats === c.total ? 'ok' : 'warn'}>{c.assignats}/{c.total}</Pill>}
                          {c.hora && c.presents_a_lhora !== undefined && <span className="tiny muted" title="Gent que ha dit que ve i hi és a aquesta hora">{c.presents_a_lhora} a l'hora</span>}
                        </div>
                        {conf.length > 0 && <div className="conflictes">{conf.map((k) => <span key={k.member_id} className={`pill ${k.estat === 'no' ? 'bad' : k.estat === 'sense' ? '' : 'warn'}`} title={k.posicio}>{k.nom}: {k.text}{k.posicio ? ` (${k.posicio})` : ''}</span>)}</div>}
                        {te && c.hora && conf.length === 0 && c.assignats > 0 && <div className="tiny" style={{ color: 'var(--ok)' }}>✓ Tothom col·locat hi serà a aquesta hora</div>}
                      </div>
                      <div className="row" style={{ flexWrap: 'nowrap' }}>
                        {te && (canManagePinyes(user)
                          ? <select value={c.estat} onChange={(ev2) => setEstat(c, ev2.target.value)} style={{ padding: '.3rem', borderRadius: 8, border: '1px solid var(--line)' }}>{Object.entries(ESTAT).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select>
                          : <Pill type={ESTAT[c.estat]?.[1]}>{ESTAT[c.estat]?.[0]}</Pill>)}
                        {te && <Link className="btn sm secondary" to={`/esdeveniments/${e.id}/pinyes/${c.id}`}>Pinya</Link>}
                        {te && canManagePinyes(user) && (c.publicat === 0
                          ? <button className="btn sm" title="Fer visible la pinya als castellers" onClick={() => publica(c)}>Publica</button>
                          : <button className="btn sm ghost" title="Tornar-la a amagar als castellers" onClick={() => setCastell(c, { publicat: false })}>Amaga</button>)}
                        {canManagePinyes(user) && <button className="btn sm ghost" onClick={() => delCastell(c)}>✕</button>}
                      </div>
                    </div>
                  );
                })}
              </div>
              {canManagePinyes(user) && (pissarra.data || []).some((c) => c.publicat === 0 && c.total > 0) && <div className="tiny mt" style={{ color: 'var(--warn)' }}>Les pinyes en esborrany només les veu la tècnica. Quan estiguin a punt, prem «Publica» perquè els castellers les vegin (i rebin l'avís de la seva posició).</div>}
              {canManagePinyes(user) && <div className="tiny muted mt">Arrossega una prova per la nansa ⋮⋮ (o fes servir ▲▼) per reordenar-la. Amb «Hores en cadena», l'hora de cada prova surt de l'anterior més la seva durada; canvia l'hora d'una prova i les següents es recalculen.</div>}
              <div className="tiny muted mt">Els avisos surten de les respostes d'assistència: qui no ve, qui arriba després de l'hora de la prova o qui marxa abans. «N a l'hora» és la gent que hi serà a aquella hora.</div>
            </div>
          )}
          {canManagePinyes(user) && (
            <div className="card">
              <b>Afegeix una prova</b>
              <div className="row mt" style={{ flexWrap: 'nowrap' }}>
                <input type="time" value={newHora} onChange={(ev2) => setNewHora(ev2.target.value)} style={{ padding: '.5rem', border: '1px solid var(--line)', borderRadius: 10 }} title="Hora" />
                <input className="grow" style={{ padding: '.5rem', border: '1px solid var(--line)', borderRadius: 10, minWidth: 0 }} placeholder="3d7, 2d5n, 3d5na, pd4, pilars + pom…" value={newCastell} onChange={(ev2) => setNewCastell(ev2.target.value)} onKeyDown={(ev2) => ev2.key === 'Enter' && addCastell()} />
                <button className="btn" onClick={() => addCastell()}>Afegeix</button>
              </div>
              <div className="row mt"><button className="btn sm ghost" onClick={addDescans}>+ Descans</button></div>
              <div className="tiny muted mt">Si el nom és un castell (3d7, 4d7a, p5, 2d8f…) es crea la pinya a partir de la plantilla (<Link to="/plantilles">Plantilles</Link>). Afegeix «n» per prova neta (2d5n, 3d5na: de segons amunt, sense pinya). Qualsevol altre text («pilars + pom», «descans») queda com a prova sense pinya.</div>
              {(oficials.data || []).some((t) => t.castells.length) && (
                <div className="row mt">
                  <select value={copia} onChange={(ev2) => setCopia(ev2.target.value)} className="grow" style={{ padding: '.5rem', border: '1px solid var(--line)', borderRadius: 10 }}>
                    <option value="">Copia un castell objectiu (amb la gent col·locada)…</option>
                    {(oficials.data || []).flatMap((t) => t.castells.map((c) => <option key={c.id} value={c.id}>{c.nom} · {t.nom} ({c.assignats}/{c.total})</option>))}
                  </select>
                  <button className="btn secondary" onClick={copiaOficial} disabled={!copia}>Copia</button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {msg && (
        <Modal title="Envia un missatge" onClose={() => setMsg(null)}>
          <Select label="Destinataris" value={msg.destinataris} onChange={(ev2) => setMsg({ ...msg, destinataris: ev2.target.value })} options={[['tots', 'Tota la colla'], ['confirmats', 'Només qui ha dit que ve'], ['potser', 'Els «potser»'], ['sense_resposta', 'Qui encara no ha respost'], ...(grups.data || []).map((g) => [`grup:${g.id}`, `Grup: ${g.nom} (${g.n})`])]} />
          <Input label="Títol (opcional)" value={msg.titol} onChange={(ev2) => setMsg({ ...msg, titol: ev2.target.value })} placeholder={`Missatge de ${user.nom} sobre l'activitat`} />
          <Textarea label="Missatge" value={msg.cos} onChange={(ev2) => setMsg({ ...msg, cos: ev2.target.value })} autoFocus />
          <button className="btn block" onClick={sendMsg} disabled={!msg.cos.trim()}>Envia (app, correu, push i WhatsApp segons preferències)</button>
        </Modal>
      )}
    </div>
  );
}

function AttendanceTab({ e, staff, reload }) {
  const toast = useToast();
  const [llista, setLlista] = useState(false);
  const [filter, setFilter] = useState('');
  const resp = e.respostes || [];
  const groups = [['si', '✓ Venen', 'ok'], ['potser', '? Potser', 'warn'], ['no', '✕ No venen', 'bad']];
  const mark = async (member_id, present) => {
    try { await api.post(`/esdeveniments/${e.id}/passar-llista`, { member_id, present }); reload(); } catch (er) { toast(er.message); }
  };
  const all = [...resp, ...(e.sense_resposta || []).map((m) => ({ ...m, resposta: null }))].sort((a, b) => a.nom_mostrar.localeCompare(b.nom_mostrar));
  const shown = all.filter((m) => !filter || m.nom_mostrar.toLowerCase().includes(filter.toLowerCase()));
  if (!e.respostes) return <div className="card"><Counts a={e.assistencia} /><p className="small muted mt">La llista de noms només la veu la tècnica i la junta.</p></div>;
  return (
    <div className="stack">
      {staff && <div className="row"><button className={`chip ${!llista ? 'active' : ''}`} onClick={() => setLlista(false)}>Respostes</button><button className={`chip ${llista ? 'active' : ''}`} onClick={() => setLlista(true)}>Passar llista ({e.assistencia.reals} presents)</button></div>}
      {!llista && groups.map(([k, l, type]) => {
        const items = resp.filter((r) => r.resposta === k);
        return (
          <div key={k} className="card">
            <div className="row between"><h3>{l}</h3><Pill type={type}>{items.length}</Pill></div>
            {items.length === 0 && <div className="small muted">Ningú</div>}
            <div className="list">{items.map((r) => (
              <div key={r.member_id} className="list-item">
                <Avatar name={r.nom_mostrar} />
                <div className="grow"><div className="title">{r.nom_mostrar}{r.es_canalla ? ' 🧒' : ''}</div><div className="tiny muted">{[r.posicio_tronc, r.hora_arribada_prevista && `⏰ arriba ${r.hora_arribada_prevista}`, r.hora_sortida_prevista && `⏰ marxa ${r.hora_sortida_prevista}`, r.comentari && `💬 ${r.comentari}`].filter(Boolean).join(' · ')}</div></div>
                {r.assistencia_real === 1 && <Pill type="ok">present{r.hora_arribada ? ` ${r.hora_arribada}` : ''}</Pill>}{r.assistencia_real === 0 && <Pill type="bad">absent</Pill>}
              </div>))}</div>
          </div>
        );
      })}
      {!llista && staff && e.sense_resposta && (
        <div className="card">
          <div className="row between"><h3>Sense resposta</h3><Pill>{e.sense_resposta.length}</Pill></div>
          <div className="small muted">{e.sense_resposta.map((m) => m.nom_mostrar).join(', ') || 'Tothom ha respost 🎉'}</div>
        </div>
      )}
      {llista && (
        <div className="card">
          <input placeholder="Cerca…" value={filter} onChange={(ev2) => setFilter(ev2.target.value)} style={{ width: '100%', padding: '.5rem', border: '1px solid var(--line)', borderRadius: 10, marginBottom: '.5rem' }} />
          <div className="list">{shown.map((m) => (
            <div key={m.member_id} className="list-item">
              <div className="grow"><div className="title">{m.nom_mostrar}</div><div className="tiny muted">{[m.resposta ? { si: 'havia dit que ve', no: 'havia dit que no', potser: 'potser' }[m.resposta] : 'sense resposta', m.hora_arribada_prevista && `arriba ${m.hora_arribada_prevista}`, m.hora_arribada && `✓ arribat ${m.hora_arribada}`].filter(Boolean).join(' · ')}</div></div>
              <button className={`btn sm ${m.assistencia_real === 1 ? 'ok' : 'ghost'}`} onClick={() => mark(m.member_id, m.assistencia_real === 1 ? null : true)}>Present</button>
              <button className={`btn sm ${m.assistencia_real === 0 ? 'danger' : 'ghost'}`} onClick={() => mark(m.member_id, m.assistencia_real === 0 ? null : false)}>Absent</button>
            </div>))}</div>
        </div>
      )}
    </div>
  );
}

const fmtLimit = (l) => (l ? l.replace('T', ' a les ') : '');
const limitPassat = (l) => l && new Date(l.includes('T') ? l : `${l}T23:59`) < new Date();
const eur = (n) => `${Number(n || 0).toLocaleString('ca-ES', { minimumFractionDigits: 0, maximumFractionDigits: 2 })} €`;

/** Targetes per apuntar-se a l'àpat i a l'autocar (cada membre; i pels seus vinculats) */
function InscripcioCards({ e, onChange }) {
  const { user } = useAuth();
  const toast = useToast();
  const staff = canManageEvents(user);
  const ins = e.inscripcio || { apat_ve: null, menu: '', convidats: [], observacions: '', autocar_ve: null, autocar_places: 1 };
  const menus = e.menus || {};
  const [conv, setConv] = useState(null); // edició de convidats
  const [obs, setObs] = useState(null);
  const send = async (patch, ok) => { try { onChange(await api.post(`/esdeveniments/${e.id}/inscripcio`, patch)); if (ok) toast(ok); } catch (er) { toast(er.message); } };
  const r = e.inscripcions_resum || {};
  return (
    <>
      {e.apat && (() => { const a = e.apat; const tancat = !staff && limitPassat(a.limit); const ve = !!ins.apat_ve; return (
        <div className="card">
          <div className="row between"><h3>🍽️ {APAT_NOM[a.tipus]}{a.hora ? ` a les ${a.hora}` : ''}{a.lloc ? ` · ${a.lloc}` : ''}</h3><Pill>{r.apat?.total || 0} apuntats</Pill></div>
          <div className="small muted">{[a.preu ? `Preu: ${eur(a.preu)}${a.convidats && a.preu_convidat && a.preu_convidat !== a.preu ? ` (convidats ${eur(a.preu_convidat)})` : ''}` : '', a.limit ? `Apunta't abans del ${fmtLimit(a.limit)}` : '', a.notes].filter(Boolean).join(' · ')}</div>
          {tancat && <div className="alert warn mt">El termini per apuntar-se ha acabat. Si cal, parla amb la junta.</div>}
          <div className="rsvp mt">
            <button className={`si ${ins.apat_ve === 1 || ins.apat_ve === true ? 'active' : ''}`} disabled={tancat} onClick={() => send({ apat_ve: true, menu: ins.menu || a.menus[0] }, 'Apuntat/da!')}>✓ Hi vinc</button>
            <button className={`no ${ins.apat_ve === 0 || ins.apat_ve === false ? 'active' : ''}`} disabled={tancat} onClick={() => send({ apat_ve: false }, 'Apuntat que no hi vindràs')}>✕ No hi vinc</button>
          </div>
          {ve && (
            <div className="stack mt" style={{ gap: '.5rem' }}>
              <div className="field"><label>El meu menú</label><div className="row">{a.menus.map((k) => <button type="button" key={k} className={`chip ${(ins.menu || a.menus[0]) === k ? 'active' : ''}`} disabled={tancat} onClick={() => send({ menu: k })}>{menus[k] || k}</button>)}</div></div>
              {a.convidats && (
                <div className="field"><label>Convidats de fora de la colla</label>
                  {conv === null ? (
                    <div className="small">{(ins.convidats || []).length ? <ul style={{ margin: '0 0 .3rem 1rem', padding: 0 }}>{ins.convidats.map((c, i) => <li key={i}>{c.nom} <span className="muted">· {menus[c.menu] || c.menu}</span></li>)}</ul> : <div className="muted">Cap convidat.</div>}
                      {!tancat && <a href="#" onClick={(ev2) => { ev2.preventDefault(); setConv((ins.convidats || []).length ? ins.convidats.map((c) => ({ ...c })) : [{ nom: '', menu: a.menus[0] }]); }}>{(ins.convidats || []).length ? 'Canvia els convidats' : '+ Afegeix un convidat'}</a>}</div>
                  ) : (
                    <div className="stack" style={{ gap: '.3rem' }}>
                      {conv.map((c, i) => <div key={i} className="row" style={{ flexWrap: 'nowrap' }}><input value={c.nom} placeholder="Nom" onChange={(ev2) => setConv(conv.map((x, j) => (j === i ? { ...x, nom: ev2.target.value } : x)))} style={{ flex: 1, minWidth: 0, padding: '.45rem', border: '1px solid var(--line)', borderRadius: 8 }} /><select value={c.menu || a.menus[0]} onChange={(ev2) => setConv(conv.map((x, j) => (j === i ? { ...x, menu: ev2.target.value } : x)))} style={{ padding: '.45rem', border: '1px solid var(--line)', borderRadius: 8 }}>{a.menus.map((k) => <option key={k} value={k}>{menus[k] || k}</option>)}</select><button type="button" className="btn sm ghost" onClick={() => setConv(conv.filter((_, j) => j !== i))}>✕</button></div>)}
                      <div className="row"><button type="button" className="chip" onClick={() => setConv([...conv, { nom: '', menu: a.menus[0] }])}>+ Un altre</button><span className="grow" /><button type="button" className="btn sm" onClick={async () => { await send({ convidats: conv.filter((c) => c.nom.trim()) }, 'Convidats desats'); setConv(null); }}>Desa</button><button type="button" className="btn sm ghost" onClick={() => setConv(null)}>Cancel·la</button></div>
                    </div>
                  )}
                </div>
              )}
              <div className="small">{obs === null
                ? <>{ins.observacions ? <>💬 {ins.observacions} · </> : null}{!tancat && <a href="#" onClick={(ev2) => { ev2.preventDefault(); setObs(ins.observacions || ''); }}>{ins.observacions ? 'Edita les observacions' : 'Al·lèrgies o observacions'}</a>}</>
                : <div className="row" style={{ flexWrap: 'nowrap' }}><input value={obs} onChange={(ev2) => setObs(ev2.target.value)} placeholder="Al·lèrgia als fruits secs, cadira per a nadó…" style={{ flex: 1, padding: '.45rem', border: '1px solid var(--line)', borderRadius: 8 }} /><button className="btn sm" onClick={async () => { await send({ observacions: obs }, 'Desat'); setObs(null); }}>Desa</button></div>}</div>
              {a.preu > 0 && <div className="tiny muted">Total: {eur(a.preu + (ins.convidats || []).length * (a.preu_convidat ?? a.preu))}</div>}
            </div>
          )}
        </div>); })()}
      {e.autocar && (() => { const a = e.autocar; const tancat = !staff && limitPassat(a.limit); const ve = !!ins.autocar_ve; const ple = a.places > 0 && (r.autocar?.places || 0) >= a.places && !ve; return (
        <div className="card">
          <div className="row between"><h3>🚌 Autocar{a.sortida_hora ? ` a les ${a.sortida_hora}` : ''}{a.sortida_lloc ? ` des de ${a.sortida_lloc}` : ''}</h3><Pill type={a.places > 0 && (r.autocar?.places || 0) >= a.places ? 'warn' : ''}>{r.autocar?.places || 0}{a.places > 0 ? `/${a.places}` : ''} places</Pill></div>
          <div className="small muted">{[a.tornada_hora ? `Tornada a les ${a.tornada_hora}` : '', a.preu ? `Preu per plaça: ${eur(a.preu)}` : '', a.limit ? `Apunta't abans del ${fmtLimit(a.limit)}` : '', a.notes].filter(Boolean).join(' · ')}</div>
          {tancat && <div className="alert warn mt">El termini per apuntar-se a l'autocar ha acabat.</div>}
          {ple && <div className="alert warn mt">L'autocar és ple. Parla amb la junta per si queda alguna plaça.</div>}
          <div className="rsvp mt">
            <button className={`si ${ins.autocar_ve === 1 || ins.autocar_ve === true ? 'active' : ''}`} disabled={tancat || ple} onClick={() => send({ autocar_ve: true, autocar_places: ins.autocar_places || 1 }, 'Plaça reservada')}>✓ Hi vaig</button>
            <button className={`no ${ins.autocar_ve === 0 || ins.autocar_ve === false ? 'active' : ''}`} disabled={tancat} onClick={() => send({ autocar_ve: false }, 'Apuntat que no vas amb autocar')}>✕ No hi vaig</button>
          </div>
          {ve && a.convidats && <div className="row mt small"><span>Places (tu i els teus acompanyants):</span><button className="chip" disabled={tancat || (ins.autocar_places || 1) <= 1} onClick={() => send({ autocar_places: (ins.autocar_places || 1) - 1 })}>−</button><b>{ins.autocar_places || 1}</b><button className="chip" disabled={tancat} onClick={() => send({ autocar_places: (ins.autocar_places || 1) + 1 })}>+</button></div>}
        </div>); })()}
    </>
  );
}

/** Llista d'inscrits a l'àpat i l'autocar, per a qui gestiona l'activitat, amb descàrrega CSV */
function InscripcionsTab({ e }) {
  const list = useLoad(() => api.get(`/esdeveniments/${e.id}/inscripcions`), [e.id, e.inscripcions_resum]);
  const menus = e.menus || {};
  const rows = list.data || [];
  const apat = rows.filter((r) => r.apat_ve);
  const bus = rows.filter((r) => r.autocar_ve);
  const perMenu = e.inscripcions_resum?.apat?.per_menu || {};
  const csv = () => {
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [['Nom', 'Telèfon', 'Àpat', 'Menú', 'Convidats', 'Observacions', 'Autocar', 'Places'].map(esc).join(';')];
    for (const r of rows) lines.push([r.nom_mostrar, r.telefon, r.apat_ve ? 'sí' : r.apat_ve === 0 ? 'no' : '', r.apat_ve ? (menus[r.menu] || r.menu || menus.basal) : '', (r.convidats || []).map((c) => `${c.nom} (${menus[c.menu] || c.menu})`).join(', '), r.observacions, r.autocar_ve ? 'sí' : r.autocar_ve === 0 ? 'no' : '', r.autocar_ve ? r.autocar_places || 1 : ''].map(esc).join(';'));
    const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `inscripcions-${e.data}.csv`; a.click();
  };
  if (list.loading) return <Spinner />;
  return (
    <div className="stack">
      <div className="row"><span className="grow" /><button className="btn sm secondary" onClick={csv} disabled={!rows.length}>Descarrega CSV</button></div>
      {e.apat && (
        <div className="card">
          <div className="row between"><h3>🍽️ {APAT_NOM[e.apat.tipus]}</h3><Pill type="ok">{e.inscripcions_resum?.apat?.total || 0} comensals</Pill></div>
          <div className="row small" style={{ gap: '.3rem' }}>{Object.entries(perMenu).map(([k, n]) => <span key={k} className="pill">{menus[k] || k}: <b>{n}</b></span>)}<span className="muted">· {e.inscripcions_resum?.apat?.persones || 0} membres + {e.inscripcions_resum?.apat?.convidats || 0} convidats{e.apat.preu ? ` · ${eur((e.inscripcions_resum?.apat?.persones || 0) * e.apat.preu + (e.inscripcions_resum?.apat?.convidats || 0) * (e.apat.preu_convidat ?? e.apat.preu))}` : ''}</span></div>
          <div className="list mt">
            {apat.map((r) => <div key={r.member_id} className="list-item"><Avatar name={r.nom_mostrar} /><div className="grow"><div className="title">{r.nom_mostrar} <span className="tiny muted">{menus[r.menu] || r.menu || menus.basal}</span></div>{(r.convidats || []).length > 0 && <div className="tiny">+ {r.convidats.map((c) => `${c.nom} (${menus[c.menu] || c.menu})`).join(', ')}</div>}{r.observacions && <div className="tiny" style={{ color: 'var(--warn)' }}>💬 {r.observacions}</div>}</div><Pill>{1 + (r.convidats || []).length}</Pill></div>)}
            {apat.length === 0 && <div className="empty">Encara no s'hi ha apuntat ningú.</div>}
          </div>
          {rows.some((r) => r.apat_ve === 0) && <div className="tiny muted mt">No hi van: {rows.filter((r) => r.apat_ve === 0).map((r) => r.nom_mostrar).join(', ')}</div>}
        </div>
      )}
      {e.autocar && (
        <div className="card">
          <div className="row between"><h3>🚌 Autocar</h3><Pill type={e.autocar.places > 0 && (e.inscripcions_resum?.autocar?.places || 0) >= e.autocar.places ? 'warn' : 'ok'}>{e.inscripcions_resum?.autocar?.places || 0}{e.autocar.places > 0 ? `/${e.autocar.places}` : ''} places</Pill></div>
          <div className="list mt">
            {bus.map((r) => <div key={r.member_id} className="list-item"><Avatar name={r.nom_mostrar} /><div className="grow"><div className="title">{r.nom_mostrar}</div>{r.telefon && <div className="tiny muted">{r.telefon}</div>}</div><Pill>{r.autocar_places || 1} {r.autocar_places > 1 ? 'places' : 'plaça'}</Pill></div>)}
            {bus.length === 0 && <div className="empty">Encara no s'hi ha apuntat ningú.</div>}
          </div>
          {rows.some((r) => r.autocar_ve === 0) && <div className="tiny muted mt">No hi van: {rows.filter((r) => r.autocar_ve === 0).map((r) => r.nom_mostrar).join(', ')}</div>}
        </div>
      )}
    </div>
  );
}
