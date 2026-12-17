import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, TIPUS, todayStr } from '../api.js';
import { Alert, Input, Select, Textarea, Spinner, useToast, Switch, Tabs } from '../components/ui.jsx';

const MENUS = [['basal', 'Normal'], ['vegetaria', 'Vegetarià'], ['vega', 'Vegà'], ['sense_gluten', 'Sense gluten'], ['sense_lactosa', 'Sense lactosa']];
const APAT0 = { actiu: 0, tipus: 'dinar', lloc: '', hora: '', preu: '', preu_convidat: '', limit: '', menus: MENUS.map((m) => m[0]), convidats: 1, notes: '' };
const AUTOCAR0 = { actiu: 0, sortida_lloc: '', sortida_hora: '', tornada_hora: '', places: '', preu: '', limit: '', convidats: 1, notes: '' };
const EMPTY = { apat: null, autocar: null, titol: '', tipus: 'actuacio', data: '', hora_inici: '', hora_fi: '', lloc: '', adreca: '', poblacio: '', descripcio: '', convocatoria_hora: '', convocatoria_lloc: '', transport: '', castells_previstos: '', assistencia_oberta: 1, limit_confirmacio: '', visible: 1, maps_url: '', compartir_cotxe: 1 };
/** Compartir cotxe: per defecte, a les actuacions i diades */
const cotxeDefecte = (tipus) => (['actuacio', 'diada'].includes(tipus) ? 1 : 0);
const DIES = [['1', 'Dilluns'], ['2', 'Dimarts'], ['3', 'Dimecres'], ['4', 'Dijous'], ['5', 'Divendres'], ['6', 'Dissabte'], ['0', 'Diumenge']];

export default function EventForm() {
  const { id } = useParams();
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const toast = useToast();
  const [f, setF] = useState({ ...EMPTY, data: sp.get('data') || '' });
  const [loading, setLoading] = useState(!!id);
  const [error, setError] = useState('');
  const [notificar, setNotificar] = useState(!id);
  const [mode, setMode] = useState('una');
  const [cotxeTocat, setCotxeTocat] = useState(false);
  const [rec, setRec] = useState({ titol: 'Assaig', dies: ['2', '5'], hora_inici: '20:30', hora_fi: '22:30', lloc: '', from: todayStr(), to: '' });

  useEffect(() => {
    if (!id) {
      api.get('/admin/settings').then(({ settings }) => {
        setRec((r) => ({ ...r, dies: (settings.assaig_dies || [2, 5]).map(String), hora_inici: settings.assaig_hora_inici || r.hora_inici, hora_fi: settings.assaig_hora_fi || r.hora_fi, lloc: settings.local_assaig || '', to: `${settings.temporada_actual || new Date().getFullYear()}-12-31` }));
      }).catch(() => {});
      return;
    }
    api.get(`/esdeveniments/${id}`).then((e) => { setF({ ...EMPTY, ...Object.fromEntries(Object.keys(EMPTY).map((k) => [k, e[k] ?? ''])), apat: e.apat || null, autocar: e.autocar || null, compartir_cotxe: e.compartir_cotxe ?? cotxeDefecte(e.tipus) }); setLoading(false); }).catch((e) => { setError(e.message); setLoading(false); });
  }, [id]);

  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault(); setError('');
    try {
      const r = id ? await api.put(`/esdeveniments/${id}`, { ...f, notificar: notificar ? 'tots' : false, missatge: '' }) : await api.post('/esdeveniments', { ...f, notificar });
      toast(id ? 'Activitat desada' : 'Activitat creada'); nav(`/esdeveniments/${r.id}`);
    } catch (er) { setError(er.message); }
  };
  const submitRec = async (e) => {
    e.preventDefault(); setError('');
    try { const r = await api.post('/esdeveniments/recurrent', { ...rec, dies: rec.dies.map(Number) }); toast(`S'han creat ${r.creats} assaigs`); nav('/calendari'); } catch (er) { setError(er.message); }
  };

  if (loading) return <Spinner />;
  return (
    <div className="stack" style={{ maxWidth: 640 }}>
      <div><Link to={id ? `/esdeveniments/${id}` : '/calendari'} className="small">‹ Enrere</Link><h1>{id ? 'Edita l\'activitat' : 'Nova activitat'}</h1></div>
      {!id && <Tabs tabs={[['una', 'Una activitat'], ['assaigs', 'Assaigs setmanals']]} value={mode} onChange={setMode} />}
      <Alert type="error">{error}</Alert>

      {mode === 'una' && (
        <form onSubmit={submit} className="card">
          <Input label="Títol" value={f.titol} onChange={set('titol')} required autoFocus placeholder="Diada de la colla" />
          <div className="grid2">
            <Select label="Tipus" value={f.tipus} onChange={(e) => setF({ ...f, tipus: e.target.value, ...(!id && !cotxeTocat ? { compartir_cotxe: cotxeDefecte(e.target.value) } : {}) })} options={Object.entries(TIPUS).map(([k, t]) => [k, t.label])} />
            <Input label="Data" type="date" value={f.data} onChange={set('data')} required />
            <Input label="Hora d'inici" type="time" value={f.hora_inici} onChange={set('hora_inici')} />
            <Input label="Hora de final" type="time" value={f.hora_fi} onChange={set('hora_fi')} />
          </div>
          <Input label="Lloc" value={f.lloc} onChange={set('lloc')} placeholder="Plaça d'El Mirador" />
          <div className="grid2">
            <Input label="Adreça" value={f.adreca} onChange={set('adreca')} />
            <Input label="Població" value={f.poblacio} onChange={set('poblacio')} />
          </div>
          <div className="field">
            <label>Google Maps</label>
            <div className="row" style={{ flexWrap: 'nowrap' }}>
              <input value={f.maps_url} onChange={set('maps_url')} placeholder="Enganxa aquí l'enllaç «Comparteix» de Google Maps" style={{ flex: 1, padding: '.55rem .7rem', border: '1px solid var(--line)', borderRadius: 10 }} />
              <a className="btn sm secondary" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([f.lloc, f.adreca, f.poblacio].filter(Boolean).join(', ') || 'Catalunya')}`} onClick={(e) => { if (!f.lloc && !f.adreca) { e.preventDefault(); toast('Escriu primer el lloc o l\'adreça'); } }}>Cerca al mapa</a>
            </div>
            <div className="hint">Busca el lloc a Google Maps, prem «Comparteix» i enganxa l'enllaç. Els castellers tindran el botó «Com arribar-hi» i el mapa a la fitxa de l'activitat. Si no poses enllaç, s'usa el lloc i l'adreça.</div>
          </div>
          <Textarea label="Descripció" value={f.descripcio} onChange={set('descripcio')} placeholder="Informació per als castellers: què portar, horaris, dinar…" />
          <h3 className="mt">Convocatòria</h3>
          <div className="grid2">
            <Input label="Hora de convocatòria" type="time" value={f.convocatoria_hora} onChange={set('convocatoria_hora')} />
            <Input label="Punt de trobada" value={f.convocatoria_lloc} onChange={set('convocatoria_lloc')} placeholder="Local de la colla" />
          </div>
          <Input label="Transport" value={f.transport} onChange={set('transport')} placeholder="Autocar a les 9:30 des del local / cotxes particulars" />
          <Input label="Castells previstos" value={f.castells_previstos} onChange={set('castells_previstos')} placeholder="3d7, 4d7, p5" />
          <h3 className="mt">Assistència</h3>
          <Switch label="Permetre confirmar assistència" checked={!!f.assistencia_oberta} onChange={(v) => setF({ ...f, assistencia_oberta: v ? 1 : 0 })} />
          <Input label="Termini per confirmar (opcional)" type="datetime-local" value={f.limit_confirmacio || ''} onChange={set('limit_confirmacio')} hint="Un dia abans del termini s'avisa automàticament a qui no ha respost" />
          <h3 className="mt">Dinar, sopar…</h3>
          <Switch label="Hi ha àpat amb inscripció" desc="Els membres diuen si hi van, trien menú i poden apuntar convidats de fora de la colla" checked={!!f.apat?.actiu} onChange={(v) => setF({ ...f, apat: v ? { ...APAT0, ...(f.apat || {}), actiu: 1 } : (f.apat ? { ...f.apat, actiu: 0 } : null) })} />
          {f.apat?.actiu ? (
            <div className="stack" style={{ gap: '.25rem', paddingLeft: '.5rem', borderLeft: '3px solid var(--primary-soft)' }}>
              <div className="grid2">
                <Select label="Àpat" value={f.apat.tipus} onChange={(e) => setF({ ...f, apat: { ...f.apat, tipus: e.target.value } })} options={[['esmorzar', 'Esmorzar'], ['dinar', 'Dinar'], ['berenar', 'Berenar'], ['sopar', 'Sopar']]} />
                <Input label="Hora" type="time" value={f.apat.hora || ''} onChange={(e) => setF({ ...f, apat: { ...f.apat, hora: e.target.value } })} />
                <Input label="Lloc" value={f.apat.lloc || ''} onChange={(e) => setF({ ...f, apat: { ...f.apat, lloc: e.target.value } })} placeholder="Restaurant, local…" />
                <Input label="Data límit per apuntar-se" type="datetime-local" value={f.apat.limit || ''} onChange={(e) => setF({ ...f, apat: { ...f.apat, limit: e.target.value } })} />
                <Input label="Preu membre (€)" type="number" step="0.5" min="0" value={f.apat.preu ?? ''} onChange={(e) => setF({ ...f, apat: { ...f.apat, preu: e.target.value } })} />
                <Input label="Preu convidat (€)" type="number" step="0.5" min="0" value={f.apat.preu_convidat ?? ''} onChange={(e) => setF({ ...f, apat: { ...f.apat, preu_convidat: e.target.value } })} />
              </div>
              <div className="field"><label>Menús disponibles</label><div className="row">{MENUS.map(([k, l]) => <button type="button" key={k} className={`chip ${(f.apat.menus || []).includes(k) ? 'active' : ''}`} onClick={() => setF({ ...f, apat: { ...f.apat, menus: (f.apat.menus || []).includes(k) ? f.apat.menus.filter((x) => x !== k) : [...(f.apat.menus || []), k] } })}>{l}</button>)}</div></div>
              <Switch label="Es poden portar convidats de fora de la colla" checked={!!f.apat.convidats} onChange={(v) => setF({ ...f, apat: { ...f.apat, convidats: v ? 1 : 0 } })} />
              <Input label="Notes de l'àpat" value={f.apat.notes || ''} onChange={(e) => setF({ ...f, apat: { ...f.apat, notes: e.target.value } })} placeholder="Es paga el dia mateix, inclou cafè…" />
            </div>
          ) : null}
          <h3 className="mt">Autocar</h3>
          <Switch label="Desplaçament en autocar amb inscripció" desc="Els membres diuen si hi van i quantes places reserven" checked={!!f.autocar?.actiu} onChange={(v) => setF({ ...f, autocar: v ? { ...AUTOCAR0, ...(f.autocar || {}), actiu: 1 } : (f.autocar ? { ...f.autocar, actiu: 0 } : null) })} />
          {f.autocar?.actiu ? (
            <div className="stack" style={{ gap: '.25rem', paddingLeft: '.5rem', borderLeft: '3px solid var(--primary-soft)' }}>
              <div className="grid2">
                <Input label="Lloc de sortida" value={f.autocar.sortida_lloc || ''} onChange={(e) => setF({ ...f, autocar: { ...f.autocar, sortida_lloc: e.target.value } })} placeholder="Local de la colla" />
                <Input label="Hora de sortida" type="time" value={f.autocar.sortida_hora || ''} onChange={(e) => setF({ ...f, autocar: { ...f.autocar, sortida_hora: e.target.value } })} />
                <Input label="Hora de tornada" type="time" value={f.autocar.tornada_hora || ''} onChange={(e) => setF({ ...f, autocar: { ...f.autocar, tornada_hora: e.target.value } })} />
                <Input label="Data límit per apuntar-se" type="datetime-local" value={f.autocar.limit || ''} onChange={(e) => setF({ ...f, autocar: { ...f.autocar, limit: e.target.value } })} />
                <Input label="Places de l'autocar" type="number" min="0" value={f.autocar.places || ''} onChange={(e) => setF({ ...f, autocar: { ...f.autocar, places: e.target.value } })} hint="Deixa-ho buit si no hi ha límit" />
                <Input label="Preu per plaça (€)" type="number" step="0.5" min="0" value={f.autocar.preu ?? ''} onChange={(e) => setF({ ...f, autocar: { ...f.autocar, preu: e.target.value } })} />
              </div>
              <Switch label="Es poden reservar places per a convidats" checked={!!f.autocar.convidats} onChange={(v) => setF({ ...f, autocar: { ...f.autocar, convidats: v ? 1 : 0 } })} />
              <Input label="Notes de l'autocar" value={f.autocar.notes || ''} onChange={(e) => setF({ ...f, autocar: { ...f.autocar, notes: e.target.value } })} />
            </div>
          ) : null}
          <h3 className="mt">Compartir cotxe</h3>
          <Switch label="Els membres poden compartir cotxe" desc="Pestanya «🚗 Cotxes» a l'activitat: qui porta cotxe ofereix places i qui en necessita s'hi apunta. Per defecte, a les actuacions i diades." checked={!!Number(f.compartir_cotxe)} onChange={(v) => { setCotxeTocat(true); setF({ ...f, compartir_cotxe: v ? 1 : 0 }); }} />
          <h3 className="mt">Visibilitat i avisos</h3>
          <Switch label="Visible per a tots els membres" desc="Desactiva-ho per deixar-ho com a esborrany" checked={!!f.visible} onChange={(v) => setF({ ...f, visible: v ? 1 : 0 })} />
          <Switch label={id ? 'Avisar a tothom dels canvis' : 'Avisar a tothom de la nova activitat'} desc="Per app, correu, push o WhatsApp segons les preferències de cadascú" checked={notificar} onChange={setNotificar} />
          <div className="row mt"><button className="btn">{id ? 'Desa els canvis' : 'Crea l\'activitat'}</button><Link className="btn ghost" to={id ? `/esdeveniments/${id}` : '/calendari'}>Cancel·la</Link></div>
        </form>
      )}

      {mode === 'assaigs' && (
        <form onSubmit={submitRec} className="card">
          <p className="small muted">Crea d'un cop tots els assaigs de la temporada. Els dies que ja tinguin un assaig es salten.</p>
          <Input label="Títol" value={rec.titol} onChange={(e) => setRec({ ...rec, titol: e.target.value })} required />
          <div className="field"><label>Dies de la setmana</label><div className="row">{DIES.map(([v, l]) => <button type="button" key={v} className={`chip ${rec.dies.includes(v) ? 'active' : ''}`} onClick={() => setRec({ ...rec, dies: rec.dies.includes(v) ? rec.dies.filter((d) => d !== v) : [...rec.dies, v] })}>{l}</button>)}</div></div>
          <div className="grid2">
            <Input label="Hora d'inici" type="time" value={rec.hora_inici} onChange={(e) => setRec({ ...rec, hora_inici: e.target.value })} />
            <Input label="Hora de final" type="time" value={rec.hora_fi} onChange={(e) => setRec({ ...rec, hora_fi: e.target.value })} />
            <Input label="Des de" type="date" value={rec.from} onChange={(e) => setRec({ ...rec, from: e.target.value })} required />
            <Input label="Fins a" type="date" value={rec.to} onChange={(e) => setRec({ ...rec, to: e.target.value })} required />
          </div>
          <Input label="Lloc" value={rec.lloc} onChange={(e) => setRec({ ...rec, lloc: e.target.value })} />
          <div className="row mt"><button className="btn" disabled={!rec.dies.length}>Crea els assaigs</button><Link className="btn ghost" to="/calendari">Cancel·la</Link></div>
        </form>
      )}
    </div>
  );
}
