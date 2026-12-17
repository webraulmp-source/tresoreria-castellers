import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, fmtDateTime } from '../api.js';
import { useAuth, canSend } from '../App.jsx';
import { Spinner, Alert, useLoad, Modal, Input, Select, Textarea, Switch, Pill, useToast } from '../components/ui.jsx';

const NOVA = { pregunta: '', descripcio: '', opcions: ['', ''], multiple: false, anonima: false, resultats: 'vot', tanca_at: '', audiencia: 'tots', grup_id: '' };
/** «YYYY-MM-DDTHH:mm» local d'aquí a uns dies, per al camp de tancament */
const dataLocal = (d) => { const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };

/** Enquestes i votacions de la colla: cadascú vota les que li pertoquen; qui envia missatges les crea */
export default function EnquestesPage() {
  const { user } = useAuth();
  const { id } = useParams();
  const nav = useNavigate();
  const list = useLoad(() => api.get('/enquestes'));
  const [nova, setNova] = useState(null);
  if (list.loading) return <Spinner />;
  const rows = list.data || [];
  return (
    <div className="stack" style={{ maxWidth: 760 }}>
      <div className="row between"><div><h1>Enquestes</h1><p className="muted small" style={{ margin: 0 }}>Vota les enquestes de la colla. Pots canviar el vot fins que tanquin.</p></div>
        {canSend(user) && <button className="btn sm" onClick={() => setNova({ ...NOVA, opcions: ['', ''] })}>+ Nova enquesta</button>}</div>
      <Alert type="error">{list.error}</Alert>
      {id && <DetallEnquesta key={id} id={id} onCanvi={list.reload} onTanca={() => nav('/enquestes')} />}
      {rows.length === 0 && <div className="card empty">Encara no hi ha cap enquesta.</div>}
      <div className="card list">
        {rows.map((e) => (
          <Link key={e.id} to={`/enquestes/${e.id}`} className={`list-item enquesta-item ${e.id === id ? 'sel' : ''}`}>
            <div className="grow" style={{ minWidth: 0 }}>
              <div className="title">{e.pregunta}</div>
              <div className="row" style={{ gap: '.3rem' }}>
                {e.oberta ? <Pill type="ok">oberta</Pill> : <Pill>tancada</Pill>}
                {e.anonima && <Pill>anònima</Pill>}
                {e.audiencia === 'grup' && <Pill>{e.grup_nom || 'grup'}</Pill>}
                {e.he_votat ? <Pill type="primary">has votat</Pill> : e.pot_votar ? <Pill type="warn">pendent</Pill> : null}
                <span className="tiny muted">{e.oberta && e.tanca_at ? `tanca ${fmtDateTime(e.tanca_at)}` : ''}</span>
              </div>
            </div>
            <span className="muted">›</span>
          </Link>
        ))}
      </div>
      {nova && <NovaEnquesta f={nova} setF={setNova} onCreada={(e) => { setNova(null); list.reload(); nav(`/enquestes/${e.id}`); }} />}
    </div>
  );
}

/** Una enquesta: votar, resultats i, per a qui la gestiona, tancar, recordar i eliminar */
function DetallEnquesta({ id, onCanvi, onTanca }) {
  const toast = useToast();
  const d = useLoad(() => api.get(`/enquestes/${id}`), [id]);
  const [tria, setTria] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (d.data) setTria(d.data.el_meu_vot || []); }, [d.data]);
  if (d.loading) return <div className="card"><Spinner /></div>;
  if (d.error) return <Alert type="error">{d.error}</Alert>;
  const e = d.data;
  const sel = tria || [];
  const toggle = (o) => setTria(e.multiple ? (sel.includes(o) ? sel.filter((x) => x !== o) : [...sel, o]) : [o]);
  const vota = async () => {
    setBusy(true);
    try { d.setData(await api.post(`/enquestes/${e.id}/vota`, { opcions: sel })); toast(e.he_votat ? 'Vot canviat' : 'Vot desat'); onCanvi(); } catch (er) { toast(er.message); } finally { setBusy(false); }
  };
  const accio = async (fn, msg) => { try { const r = await fn(); if (r?.id) d.setData(r); toast(typeof msg === 'function' ? msg(r) : msg); onCanvi(); } catch (er) { toast(er.message); } };
  const max = Math.max(1, ...(e.resultats?.per_opcio || []).map((o) => o.n));
  const canviat = JSON.stringify([...sel].sort()) !== JSON.stringify([...(e.el_meu_vot || [])].sort());
  return (
    <div className="card stack enquesta-detall">
      <div className="row between" style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}><h2 style={{ margin: 0 }}>{e.pregunta}</h2><button className="iconbtn" style={{ color: 'var(--muted)' }} onClick={onTanca} aria-label="Tanca">✕</button></div>
      {e.descripcio && <p className="pre-wrap" style={{ margin: 0 }}>{e.descripcio}</p>}
      <div className="tiny muted">
        {e.oberta ? (e.tanca_at ? `Oberta fins ${fmtDateTime(e.tanca_at)}` : 'Oberta') : 'Tancada'} · {e.multiple ? 'pots triar diverses opcions' : 'una sola opció'} · {e.anonima ? 'anònima: ningú no pot veure què has votat' : 'no anònima: qui l\'ha creat veu què vota cadascú'}
        {e.creat_per_nom && ` · de ${e.creat_per_nom}`}
      </div>
      {e.pot_votar && (
        <div className="stack" style={{ gap: '.4rem' }}>
          {e.opcions.map((o) => (
            <label key={o.id} className={`opcio-vot ${sel.includes(o.id) ? 'sel' : ''}`}>
              <input type={e.multiple ? 'checkbox' : 'radio'} name={`vot-${e.id}`} checked={sel.includes(o.id)} onChange={() => toggle(o.id)} />
              <span>{o.text}</span>
            </label>
          ))}
          <button className="btn" onClick={vota} disabled={busy || !sel.length || (e.he_votat && !canviat)}>{e.he_votat ? 'Canvia el vot' : 'Vota'}</button>
          {e.he_votat && <div className="tiny muted">Ja has votat. Pots canviar el vot fins que tanqui.</div>}
        </div>
      )}
      {!e.pot_votar && !e.oberta && e.he_votat && <div className="small">El teu vot: <b>{e.opcions.filter((o) => e.el_meu_vot.includes(o.id)).map((o) => o.text).join(', ')}</b></div>}
      {!e.pot_votar && e.oberta && !e.per_a_mi && <Alert type="info">Aquesta enquesta és per a un altre grup: la veus perquè la gestiones.</Alert>}
      {e.veu_resultats && e.resultats ? (
        <div className="stack" style={{ gap: '.5rem' }}>
          <h3 style={{ margin: 0 }}>Resultats <span className="small muted" style={{ fontWeight: 400 }}>{e.resultats.vots} {e.resultats.vots === 1 ? 'vot' : 'vots'} de {e.resultats.audiencia} persones{e.oberta && ' · en directe'}</span></h3>
          {e.resultats.per_opcio.map((o) => (
            <div key={o.id}>
              <div className="row between small"><span>{o.text}{e.el_meu_vot.includes(o.id) && <span className="muted"> (el teu vot)</span>}</span><b>{o.n}{e.resultats.vots ? <span className="muted" style={{ fontWeight: 400 }}> · {Math.round((100 * o.n) / e.resultats.vots)}%</span> : ''}</b></div>
              <div className="bar"><div style={{ width: `${(100 * o.n) / max}%`, background: 'var(--primary)' }} /></div>
              {e.resultats.votants && <div className="tiny muted">{e.resultats.votants.find((v) => v.id === o.id)?.noms.join(', ')}</div>}
            </div>
          ))}
        </div>
      ) : e.he_votat && <div className="small muted">{e.resultats_quan === 'tancada' ? 'Els resultats es veuran quan tanqui l\'enquesta.' : ''}</div>}
      {e.gestiona && (
        <div className="row">
          {e.oberta && <button className="btn sm secondary" onClick={() => accio(() => api.post(`/enquestes/${e.id}/recorda`), (r) => `Recordatori enviat a ${r.avisats} persones`)}>Recorda-ho a qui no ha votat</button>}
          {e.oberta && <button className="btn sm ghost" onClick={() => confirm('Tancar l\'enquesta ara? Ja no es podrà votar.') && accio(() => api.post(`/enquestes/${e.id}/tanca`), 'Enquesta tancada')}>Tanca-la ara</button>}
          {!e.oberta && <button className="btn sm ghost" onClick={() => accio(() => api.put(`/enquestes/${e.id}`, { tancada: false, tanca_at: '' }), 'Enquesta reoberta')}>Reobre-la</button>}
          <button className="btn sm ghost" style={{ color: 'var(--bad)' }} onClick={() => confirm('Eliminar l\'enquesta i tots els vots?') && accio(async () => { await api.del(`/enquestes/${e.id}`); onTanca(); }, 'Enquesta eliminada')}>Elimina</button>
        </div>
      )}
    </div>
  );
}

/** Formulari de nova enquesta */
function NovaEnquesta({ f, setF, onCreada }) {
  const toast = useToast();
  const grups = useLoad(() => api.get('/grups').catch(() => []));
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const setOp = (i, v) => setF({ ...f, opcions: f.opcions.map((o, j) => (j === i ? v : o)) });
  const crea = async () => {
    setBusy(true);
    try {
      const r = await api.post('/enquestes', { ...f, opcions: f.opcions.map((o) => o.trim()).filter(Boolean), tanca_at: f.tanca_at ? new Date(f.tanca_at).toISOString() : '' });
      toast('Enquesta creada i enviada'); onCreada(r);
    } catch (e) { toast(e.message); } finally { setBusy(false); }
  };
  const valides = f.opcions.filter((o) => o.trim()).length;
  return (
    <Modal title="Nova enquesta" onClose={() => setF(null)}>
      <Input label="Pregunta" value={f.pregunta} onChange={set('pregunta')} autoFocus placeholder="On fem el sopar de final de temporada?" />
      <Textarea label="Explicació (opcional)" value={f.descripcio} onChange={set('descripcio')} />
      <div className="field"><label>Opcions</label>
        {f.opcions.map((o, i) => (
          <div key={i} className="row" style={{ flexWrap: 'nowrap', marginBottom: '.35rem' }}>
            <input value={o} onChange={(e) => setOp(i, e.target.value)} placeholder={`Opció ${i + 1}`} className="grow input-simple" />
            {f.opcions.length > 2 && <button type="button" className="btn sm ghost" onClick={() => setF({ ...f, opcions: f.opcions.filter((_, j) => j !== i) })} aria-label="Treu l'opció">✕</button>}
          </div>
        ))}
        {f.opcions.length < 20 && <button type="button" className="btn sm ghost" onClick={() => setF({ ...f, opcions: [...f.opcions, ''] })}>+ Afegeix una opció</button>}
      </div>
      <Switch label="Es poden triar diverses opcions" checked={f.multiple} onChange={(v) => setF({ ...f, multiple: v })} />
      <Switch label="Anònima" desc="Ningú, ni qui la crea, no podrà veure què ha votat cadascú" checked={f.anonima} onChange={(v) => setF({ ...f, anonima: v })} />
      <div className="grid2 mt">
        <Select label="Qui la pot votar" value={f.audiencia} onChange={set('audiencia')} options={[['tots', 'Tota la colla'], ['grup', 'Un grup d\'avisos']]} />
        {f.audiencia === 'grup' ? <Select label="Grup" value={f.grup_id} onChange={set('grup_id')} options={[['', '— Tria —'], ...(grups.data || []).map((g) => [g.id, `${g.nom} (${g.n})`])]} /> : <div />}
        <Select label="Resultats" value={f.resultats} onChange={set('resultats')} options={[['vot', 'Els veu qui ja ha votat'], ['tancada', 'Només quan tanqui']]} />
        <Input label="Tanca (opcional)" type="datetime-local" value={f.tanca_at} min={dataLocal(new Date())} onChange={set('tanca_at')} />
      </div>
      <p className="tiny muted">Tothom qui la pot votar rebrà un avís. Qui envia missatges veu els resultats en directe.</p>
      <button className="btn block" onClick={crea} disabled={busy || !f.pregunta.trim() || valides < 2 || (f.audiencia === 'grup' && !f.grup_id)}>Crea i envia</button>
    </Modal>
  );
}
