import React, { useState } from 'react';
import { api, todayStr } from '../api.js';
import { useAuth, canManageEvents } from '../App.jsx';
import { Spinner, Alert, Modal, Input, Select, Textarea, Avatar, Pill, useLoad, useToast } from './ui.jsx';

/** Compartir cotxe: per defecte, a les actuacions i diades (cada activitat ho pot activar o desactivar) */
export const cotxeActiu = (e) => (e.compartir_cotxe === undefined || e.compartir_cotxe === null || e.compartir_cotxe === '' ? ['actuacio', 'diada'].includes(e.tipus) : !!Number(e.compartir_cotxe));

/** Telèfon amb enllaços per trucar i per WhatsApp (només arriba si el pots veure) */
function Tel({ t }) {
  if (!t) return null;
  return <span className="tiny cotxe-tel"><a href={`tel:${t}`}>📞 {t}</a> · <a href={`https://wa.me/${t.replace(/\D/g, '')}`} target="_blank" rel="noopener noreferrer">WhatsApp</a></span>;
}

/** Pestanya «🚗 Cotxes» de l'activitat: oferir cotxe, demanar lloc i apuntar-se (un mateix o la canalla vinculada) */
export default function CotxesTab({ e }) {
  const { user } = useAuth();
  const toast = useToast();
  const r = useLoad(() => api.get(`/esdeveniments/${e.id}/cotxes`), [e.id]);
  const [form, setForm] = useState(null); // { tipus: 'oferta'|'peticio', id?, member_id, … }
  const [busy, setBusy] = useState(false);

  if (r.loading) return <Spinner />;
  if (r.error) return <Alert type="error">{r.error}</Alert>;
  const { ofertes, peticions, per_a: perA } = r.data;
  const obert = !e.cancelat && (e.data >= todayStr() || canManageEvents(user));
  const crida = async (fn, ok) => {
    if (busy) return; setBusy(true);
    try { const d = await fn(); if (d?.ofertes) r.setData(d); else r.reload(); if (ok) toast(ok); return true; } catch (er) { toast(er.message); return false; } finally { setBusy(false); }
  };
  // on és cadascuna de les persones per les quals puc fer coses (jo i els vinculats)
  const situacio = (id) => {
    const cond = ofertes.find((o) => o.conductor.id === id);
    if (cond) return { tipus: 'condueix', cotxe: cond };
    const pass = ofertes.find((o) => o.passatgers.some((p) => p.id === id));
    if (pass) return { tipus: 'passatger', cotxe: pass };
    const pet = peticions.find((p) => p.member.id === id);
    return pet ? { tipus: 'peticio', peticio: pet } : { tipus: 'cap' };
  };
  const sensePlaca = perA.filter((p) => ['cap', 'peticio'].includes(situacio(p.id).tipus));
  const elMeuCotxe = ofertes.find((o) => o.conductor.id === user.id && o.lliures > 0);
  const nom = (p) => (p.id === user.id ? 'tu' : p.nom_mostrar);
  const lliuresTotal = ofertes.reduce((s, o) => s + o.lliures, 0);
  const potOferir = !user.es_canalla && situacio(user.id).tipus !== 'condueix' && situacio(user.id).tipus !== 'passatger';
  const potDemanar = perA.some((p) => situacio(p.id).tipus === 'cap');

  const desa = async () => {
    const f = form;
    const body = f.tipus === 'oferta' ? { places: Number(f.places), sortida_lloc: f.sortida_lloc, sortida_hora: f.sortida_hora, comentari: f.comentari } : { des_de: f.des_de, comentari: f.comentari };
    const ok = await crida(() => (f.id ? api.put(`/esdeveniments/${e.id}/cotxes/${f.id}`, body) : api.post(`/esdeveniments/${e.id}/cotxes`, { ...body, tipus: f.tipus, member_id: f.member_id })),
      f.id ? 'Desat' : f.tipus === 'oferta' ? 'Gràcies! El teu cotxe ja surt a la llista' : 'Petició de lloc publicada');
    if (ok) setForm(null);
  };
  const apunta = (o, mid, ok = 'Apuntat! El conductor rep un avís') => crida(() => api.post(`/esdeveniments/${e.id}/cotxes/${o.id}/passatgers`, { member_id: mid }), ok);
  const treu = (o, p) => { if (confirm(p.id === user.id ? 'Surts d\'aquest cotxe?' : `Treure ${p.nom_mostrar} del cotxe?`)) crida(() => api.del(`/esdeveniments/${e.id}/cotxes/${o.id}/passatgers/${p.id}`), 'Fet'); };
  const retira = (c, oferta) => { if (confirm(oferta ? `Anul·lar el cotxe?${c.passatgers.length ? ` S'avisarà ${c.passatgers.length === 1 ? 'el passatger' : `els ${c.passatgers.length} passatgers`}.` : ''}` : 'Retirar la petició de lloc?')) crida(() => api.del(`/esdeveniments/${e.id}/cotxes/${c.id}`), oferta ? 'Cotxe anul·lat' : 'Petició retirada'); };

  return (
    <div className="stack cotxes">
      <div className="card">
        <div className="row between"><h3>🚗 Compartir cotxe</h3><span className="row" style={{ gap: '.3rem' }}><Pill type={lliuresTotal ? 'ok' : ''}>{lliuresTotal} places lliures</Pill>{peticions.length > 0 && <Pill type="warn">{peticions.length} busquen lloc</Pill>}</span></div>
        <p className="small muted" style={{ margin: '.3rem 0 0' }}>Si hi vas amb cotxe i et sobren places, ofereix-les. Si necessites lloc, apunta't a un cotxe o demana'n. El telèfon només el veu la gent del mateix cotxe.</p>
        {obert && (potOferir || potDemanar) && (
          <div className="row mt">
            {potOferir && <button className="btn sm" onClick={() => setForm({ tipus: 'oferta', member_id: user.id, places: 3, sortida_lloc: '', sortida_hora: '', comentari: '' })}>🚗 Porto cotxe</button>}
            {potDemanar && <button className="btn sm secondary" onClick={() => setForm({ tipus: 'peticio', member_id: perA.find((p) => situacio(p.id).tipus === 'cap').id, des_de: '', comentari: '' })}>🙋 Necessito lloc</button>}
          </div>
        )}
        {perA.map((p) => { const s = situacio(p.id); return s.tipus === 'cap' ? null : (
          <div key={p.id} className="small mt cotxe-meu">{p.id === user.id ? 'Tu' : p.nom_mostrar}: {s.tipus === 'condueix' ? <b>portes cotxe ({s.cotxe.passatgers.length}/{s.cotxe.places})</b> : s.tipus === 'passatger' ? <b>va al cotxe de {s.cotxe.conductor.id === user.id ? 'tu' : s.cotxe.conductor.nom_mostrar}</b> : <b>busca lloc</b>}</div>); })}
      </div>

      {ofertes.length === 0 && <div className="card empty">Encara ningú no ha ofert cotxe.</div>}
      {ofertes.map((o) => (
        <div key={o.id} className={`card cotxe ${o.hi_soc ? 'meu' : ''}`}>
          <div className="row between" style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
            <div style={{ minWidth: 0 }}>
              <b>🚗 {o.conductor.id === user.id ? 'El teu cotxe' : `Cotxe de ${o.conductor.nom_mostrar}`}</b>
              <div className="small muted">{[o.sortida_lloc && `Surt de ${o.sortida_lloc}`, o.sortida_hora && `a les ${o.sortida_hora}`].filter(Boolean).join(' ') || 'Sortida per concretar'}</div>
              <Tel t={o.conductor.telefon} />
            </div>
            <Pill type={o.lliures ? 'ok' : 'warn'}>{o.lliures ? `${o.lliures} ${o.lliures === 1 ? 'lliure' : 'lliures'}` : 'ple'} · {o.passatgers.length}/{o.places}</Pill>
          </div>
          {o.comentari && <div className="small mt">💬 {o.comentari}</div>}
          {o.passatgers.length > 0 && (
            <div className="list mt">
              {o.passatgers.map((p) => (
                <div key={p.id} className="list-item">
                  <Avatar name={p.nom_mostrar} />
                  <div className="grow" style={{ minWidth: 0 }}>
                    <div className="title">{p.id === user.id ? 'Tu' : p.nom_mostrar}{p.es_canalla ? ' 🧒' : ''}</div>
                    <Tel t={p.telefon} />
                    {p.contacte && <div className="tiny muted">amb {p.contacte.nom_mostrar} <Tel t={p.contacte.telefon} /></div>}
                  </div>
                  {obert && p.puc_treure && <button className="btn sm ghost" onClick={() => treu(o, p)} disabled={busy} title={o.gestiona ? 'Treu del cotxe' : 'Surt del cotxe'}>✕</button>}
                </div>
              ))}
            </div>
          )}
          {obert && ((o.lliures > 0 && sensePlaca.length > 0) || o.gestiona) && (
            <div className="row mt">
              {o.lliures > 0 && sensePlaca.map((p) => <button key={p.id} className="btn sm" disabled={busy} onClick={() => apunta(o, p.id)}>{p.id === user.id ? 'M\'hi apunto' : `Apunta-hi ${p.nom_mostrar}`}</button>)}
              {o.gestiona && <button className="btn sm ghost" onClick={() => setForm({ tipus: 'oferta', id: o.id, places: o.places, sortida_lloc: o.sortida_lloc, sortida_hora: o.sortida_hora, comentari: o.comentari })}>Edita</button>}
              {o.gestiona && <button className="btn sm ghost" style={{ color: 'var(--bad)' }} onClick={() => retira(o, true)}>Anul·la el cotxe</button>}
            </div>
          )}
        </div>
      ))}

      {peticions.length > 0 && (
        <div className="card">
          <h3>🙋 Busquen lloc</h3>
          <div className="list">
            {peticions.map((p) => (
              <div key={p.id} className="list-item">
                <Avatar name={p.member.nom_mostrar} />
                <div className="grow" style={{ minWidth: 0 }}>
                  <div className="title">{p.member.id === user.id ? 'Tu' : p.member.nom_mostrar}{p.member.es_canalla ? ' 🧒' : ''}</div>
                  <div className="tiny muted">{[p.des_de && `des de ${p.des_de}`, p.comentari && `💬 ${p.comentari}`].filter(Boolean).join(' · ')}</div>
                  <Tel t={p.member.telefon} />
                </div>
                {obert && elMeuCotxe && !perA.some((x) => x.id === p.member.id) && <button className="btn sm" disabled={busy} onClick={() => apunta(elMeuCotxe, p.member.id, 'Afegit al teu cotxe: rebrà un avís')}>El porto jo</button>}
                {obert && p.gestiona && <button className="btn sm ghost" onClick={() => setForm({ tipus: 'peticio', id: p.id, des_de: p.des_de, comentari: p.comentari })}>Edita</button>}
                {obert && p.gestiona && <button className="btn sm ghost" onClick={() => retira(p, false)}>✕</button>}
              </div>
            ))}
          </div>
        </div>
      )}

      {form && (
        <Modal title={form.tipus === 'oferta' ? (form.id ? 'El meu cotxe' : 'Porto cotxe') : 'Necessito lloc'} onClose={() => setForm(null)}>
          {form.tipus === 'oferta' ? (<>
            <Input label="Places lliures per a altres" type="number" min="1" max="8" value={form.places} onChange={(ev) => setForm({ ...form, places: ev.target.value })} />
            <div className="grid2">
              <Input label="Surto de" value={form.sortida_lloc} maxLength={120} placeholder="Local de la colla, plaça…" onChange={(ev) => setForm({ ...form, sortida_lloc: ev.target.value })} />
              <Input label="A les" type="time" value={form.sortida_hora} onChange={(ev) => setForm({ ...form, sortida_hora: ev.target.value })} />
            </div>
          </>) : (<>
            {!form.id && perA.filter((p) => situacio(p.id).tipus === 'cap').length > 1 && <Select label="Per a" value={form.member_id} onChange={(ev) => setForm({ ...form, member_id: ev.target.value })} options={perA.filter((p) => situacio(p.id).tipus === 'cap').map((p) => [p.id, p.id === user.id ? 'Per a mi' : p.nom_mostrar])} />}
            <Input label="Des d'on" value={form.des_de} maxLength={120} placeholder="Castellar, Sabadell…" onChange={(ev) => setForm({ ...form, des_de: ev.target.value })} />
          </>)}
          <Textarea label="Comentari (opcional)" value={form.comentari} maxLength={300} onChange={(ev) => setForm({ ...form, comentari: ev.target.value })} placeholder={form.tipus === 'oferta' ? 'Tornem just després de l\'actuació…' : 'Puc anar a buscar-lo a…'} />
          <button className="btn block" onClick={desa} disabled={busy || (form.tipus === 'oferta' && !(Number(form.places) >= 1 && Number(form.places) <= 8))}>{form.id ? 'Desa' : form.tipus === 'oferta' ? 'Ofereix el cotxe' : 'Demana lloc'}</button>
          <div className="tiny muted mt">{form.tipus === 'oferta' ? 'Quan algú s\'apunti al teu cotxe rebràs un avís. Tu veuràs el seu telèfon i ells el teu.' : `Els conductors veuran que ${nom(perA.find((p) => p.id === form.member_id) || { id: user.id })} busca lloc i et podran afegir al seu cotxe.`}</div>
        </Modal>
      )}
    </div>
  );
}
