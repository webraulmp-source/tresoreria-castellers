import React, { useState } from 'react';
import { api, fmtDateTime } from '../api.js';
import { useAuth, canManageMembers } from '../App.jsx';
import { Spinner, Alert, useLoad, Modal, Input, Select, Textarea, Switch, Pill, useToast } from '../components/ui.jsx';

const AMBITS = [['tots', 'Tots els membres'], ['canalla', 'Només la canalla (l\'accepten els tutors)']];
const BUIT = { titol: '', text: '', ambit: 'tots', actiu: 0 };

/** Autoritzacions i consentiments (junta): documents, qui els ha acceptat i qui no, i recordatoris */
export default function AutoritzacionsPage() {
  const { user } = useAuth();
  const toast = useToast();
  const list = useLoad(() => api.get('/autoritzacions'));
  const plantilles = useLoad(() => api.get('/autoritzacions/plantilles').catch(() => []));
  const [f, setF] = useState(null);
  const [estat, setEstat] = useState(null);
  if (!canManageMembers(user)) return <Alert type="error">No tens permís per gestionar les autoritzacions.</Alert>;
  if (list.loading) return <Spinner />;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const original = f?.id ? (list.data || []).find((d) => d.id === f.id) : null;
  const canviText = original && (original.text !== f.text || original.titol !== f.titol);
  const save = async () => {
    try {
      if (f.id) await api.put(`/autoritzacions/${f.id}`, f); else await api.post('/autoritzacions', f);
      toast(canviText ? 'Desat: nova versió, caldrà tornar-lo a acceptar' : 'Desat'); setF(null); list.reload();
    } catch (e) { toast(e.message); }
  };
  const del = async (d) => { if (!confirm(`Eliminar «${d.titol}»? Les acceptacions que ja s'han fet es conserven al registre.`)) return; try { await api.del(`/autoritzacions/${d.id}`); list.reload(); } catch (e) { toast(e.message); } };
  const creaPlantilles = async () => { try { const r = await api.post('/autoritzacions/plantilles'); toast(`${r.creades} documents d'exemple creats (inactius)`); list.reload(); } catch (e) { toast(e.message); } };
  const obreEstat = async (d) => { setEstat({ d, loading: true }); try { setEstat({ d, ...(await api.get(`/autoritzacions/${d.id}/estat`)) }); } catch (e) { toast(e.message); setEstat(null); } };
  const recorda = async () => { try { const r = await api.post(`/autoritzacions/${estat.d.id}/recorda`); toast(`Recordatori enviat a ${r.avisats} persones`); } catch (e) { toast(e.message); } };
  const rows = list.data || [];
  return (
    <div className="stack" style={{ maxWidth: 860 }}>
      <div className="row between"><div><h1>Autoritzacions</h1><p className="muted small" style={{ margin: 0 }}>Drets d'imatge, autoritzacions per a menors, protecció de dades… Cada membre els accepta des de l'app (la canalla, els seus tutors). Si canvies el text, caldrà tornar-los a acceptar.</p></div>
        <button className="btn sm" onClick={() => setF({ ...BUIT })}>+ Nou document</button></div>
      <Alert type="error">{list.error}</Alert>
      {rows.length === 0 && <div className="card empty">Encara no hi ha cap document.<br /><button className="btn sm secondary mt" onClick={creaPlantilles}>Crea els documents d'exemple</button><div className="tiny muted mt">Drets d'imatge, autorització per a menors i protecció de dades. Es creen inactius perquè els revisis abans d'activar-los.</div></div>}
      <div>
        {rows.map((d) => (
          <div key={d.id} className="card autoritzacio-fila">
            <div className="row between">
              <div className="grow" style={{ minWidth: 0 }}><b>{d.titol}</b> <span className="tiny muted">v{d.versio}</span>
                <div className="row" style={{ gap: '.3rem' }}>{d.actiu ? <Pill type="ok">actiu</Pill> : <Pill>inactiu</Pill>}<Pill>{d.ambit === 'canalla' ? 'canalla' : 'tothom'}</Pill></div></div>
              <div className="row" style={{ gap: '.25rem' }}>
                {d.actiu ? <button className="btn sm secondary" onClick={() => obreEstat(d)}>Qui falta</button> : null}
                <button className="btn sm ghost" onClick={() => setF({ ...d })}>Edita</button>
                <button className="btn sm ghost" style={{ color: 'var(--bad)' }} onClick={() => del(d)} aria-label="Elimina">✕</button>
              </div>
            </div>
            {d.actiu ? <div className="mt"><div className="row between small"><span>Acceptat per <b>{d.n_acceptats}</b> de {d.n_total}</span><span className="muted">{d.n_total ? Math.round((100 * d.n_acceptats) / d.n_total) : 0}%</span></div><div className="bar"><div style={{ width: `${d.n_total ? (100 * d.n_acceptats) / d.n_total : 0}%` }} /></div></div> : null}
          </div>
        ))}
      </div>
      {f && (
        <Modal title={f.id ? 'Edita el document' : 'Nou document'} onClose={() => setF(null)}>
          {!f.id && (plantilles.data || []).length > 0 && <div className="field"><label>Parteix d'un exemple</label><div className="row">{plantilles.data.map((p) => <button type="button" key={p.titol} className="chip" onClick={() => setF({ ...f, titol: p.titol, text: p.text, ambit: p.ambit })}>{p.titol}</button>)}</div></div>}
          <Input label="Títol" value={f.titol} onChange={set('titol')} autoFocus />
          <Select label="A qui s'aplica" value={f.ambit} onChange={set('ambit')} options={AMBITS} hint="La canalla sempre l'accepten els seus tutors (els comptes vinculats de la fitxa)." />
          <Textarea label="Text" value={f.text} onChange={set('text')} rows={10} />
          <Switch label="Actiu" desc="Els membres el veuen i el poden acceptar" checked={!!f.actiu} onChange={(v) => setF({ ...f, actiu: v ? 1 : 0 })} />
          {canviText && <Alert type="warn">Has canviat el text: es crearà la versió {original.versio + 1} i tothom l'haurà de tornar a acceptar.</Alert>}
          <button className="btn block mt" onClick={save} disabled={!f.titol.trim() || !f.text.trim()}>Desa</button>
        </Modal>
      )}
      {estat && (
        <Modal title={estat.d.titol} onClose={() => setEstat(null)}>
          {estat.loading ? <Spinner /> : (
            <div className="stack">
              <div className="row between"><span><b>{estat.acceptats.length}</b> l'han acceptat · <b>{estat.falten.length}</b> falten</span>{estat.falten.length > 0 && <button className="btn sm" onClick={recorda}>Envia un recordatori a qui falta</button>}</div>
              {estat.falten.length > 0 && <div><h3>Falten</h3><div className="list">{estat.falten.map((x) => <div key={x.member_id} className="list-item"><div className="grow"><b>{x.nom}</b>{x.es_canalla ? <div className="tiny muted">{x.tutors.length ? `Ho han d'acceptar: ${x.tutors.join(', ')}` : 'Canalla sense tutor vinculat a l\'app'}</div> : null}{x.versio_anterior && <div className="tiny muted">Va acceptar una versió anterior</div>}</div></div>)}</div></div>}
              {estat.acceptats.length > 0 && <div><h3>Acceptat</h3><div className="list">{estat.acceptats.map((x) => <div key={x.member_id} className="list-item"><span className="pill ok">✓</span><div className="grow"><b>{x.nom}</b><div className="tiny muted">{fmtDateTime(x.at)}{x.acceptat_per_nom ? ` · per ${x.acceptat_per_nom}` : ''}</div></div></div>)}</div></div>}
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}
