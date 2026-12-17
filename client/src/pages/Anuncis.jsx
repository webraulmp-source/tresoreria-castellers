import React, { useEffect, useRef, useState } from 'react';
import { api, fmtDateTime, fmtShort, todayStr } from '../api.js';
import { useAuth } from '../App.jsx';
import { Spinner, Alert, Modal, Input, Textarea, Switch, Pill, useLoad, useToast } from '../components/ui.jsx';
import { TextAmbEnllacos } from '../components/Socis.jsx';

const BUIT = { titol: '', text: '', imatge_url: '', enllac_url: '', enllac_text: '', fixat: 0, caduca: '', avisar: false };
const httpsOk = (v) => !v || /^https:\/\/\S+$/i.test(v.trim());

/** Tauler d'anuncis: tothom el llegeix; qui pot enviar missatges hi publica (avisant o no la colla) */
export default function AnuncisPage() {
  const { setAnuncisNous } = useAuth();
  const toast = useToast();
  const [caducats, setCaducats] = useState(false);
  const r = useLoad(() => api.get(`/anuncis${caducats ? '?caducats=1' : ''}`), [caducats]);
  const [form, setForm] = useState(null); // { ...camps, id? }
  const marcat = useRef(false);
  // en obrir el tauler queda llegit (els «nous» es continuen marcant fins que es torna a carregar)
  useEffect(() => {
    if (!r.data || marcat.current) return;
    marcat.current = true;
    api.post('/anuncis/llegits').then(() => setAnuncisNous?.(0)).catch(() => {});
  }, [r.data]);

  if (r.loading) return <Spinner />;
  if (r.error) return <Alert type="error">{r.error}</Alert>;
  const { anuncis, pot_publicar } = r.data;
  const desa = async () => {
    if (!httpsOk(form.imatge_url) || !httpsOk(form.enllac_url)) return toast('La imatge i l\'enllaç han de començar per https://');
    try {
      const body = { titol: form.titol, text: form.text, imatge_url: form.imatge_url.trim(), enllac_url: form.enllac_url.trim(), enllac_text: form.enllac_text, fixat: form.fixat, caduca: form.caduca || '' };
      let msg = 'Anunci desat';
      if (form.id) await api.put(`/anuncis/${form.id}`, body);
      else { const a = await api.post('/anuncis', { ...body, avisar: form.avisar }); msg = a.avisats ? `Publicat · avisats ${a.avisats} membres` : 'Anunci publicat'; }
      toast(msg); setForm(null); r.reload();
    } catch (e) { toast(e.message); }
  };
  const elimina = async (a) => { if (!confirm(`Eliminar l'anunci «${a.titol}»?`)) return; try { await api.del(`/anuncis/${a.id}`); r.reload(); } catch (e) { toast(e.message); } };
  const fixa = async (a) => { try { await api.put(`/anuncis/${a.id}`, { fixat: !a.fixat }); r.reload(); } catch (e) { toast(e.message); } };

  return (
    <div className="stack" style={{ maxWidth: 720 }}>
      <div className="row between">
        <div><h1 style={{ margin: 0 }}>Anuncis</h1><p className="small muted" style={{ margin: 0 }}>Les novetats de la colla, per llegir-les quan vulguis.</p></div>
        {pot_publicar && <button className="btn" onClick={() => setForm({ ...BUIT })}>+ Nou anunci</button>}
      </div>
      {pot_publicar && <label className="check small"><input type="checkbox" checked={caducats} onChange={(e) => setCaducats(e.target.checked)} /> Mostra també els caducats</label>}
      {anuncis.length === 0 && <div className="card empty">Encara no hi ha cap anunci.</div>}
      {anuncis.map((a) => (
        <article key={a.id} className={`card anunci ${a.fixat ? 'fixat' : ''} ${a.caducat ? 'caducat' : ''}`}>
          <div className="row between" style={{ alignItems: 'flex-start', flexWrap: 'nowrap' }}>
            <h3 style={{ margin: 0 }}>{a.nou && <span className="punt-nou" title="Nou" />}{a.fixat ? '📌 ' : ''}{a.titol}</h3>
            {a.caducat && <Pill>caducat</Pill>}
          </div>
          <div className="tiny muted">{a.autor_nom}{a.autor_nom ? ' · ' : ''}{fmtDateTime(a.created_at)}{a.caduca && !a.caducat ? ` · fins al ${fmtShort(a.caduca)}` : ''}</div>
          {a.imatge_url && <img className="anunci-img" src={a.imatge_url} alt="" loading="lazy" referrerPolicy="no-referrer" />}
          {a.text && <TextAmbEnllacos text={a.text} className="mt" />}
          {a.enllac_url && <a className="btn sm secondary mt" href={a.enllac_url} target="_blank" rel="noopener noreferrer nofollow">🔗 {a.enllac_text || a.enllac_url.replace(/^https:\/\//, '')}</a>}
          {a.pot_editar && (
            <div className="row mt">
              <button className="btn sm ghost" onClick={() => setForm({ ...BUIT, ...a, caduca: a.caduca || '' })}>Edita</button>
              <button className="btn sm ghost" onClick={() => fixa(a)}>{a.fixat ? 'Desfixa' : 'Fixa a dalt'}</button>
              <button className="btn sm ghost" style={{ color: 'var(--bad)' }} onClick={() => elimina(a)}>Elimina</button>
            </div>
          )}
        </article>
      ))}

      {form && (
        <Modal title={form.id ? 'Edita l\'anunci' : 'Nou anunci'} onClose={() => setForm(null)}>
          <Input label="Títol" value={form.titol} maxLength={120} onChange={(e) => setForm({ ...form, titol: e.target.value })} autoFocus />
          <Textarea label="Text" value={form.text} rows={6} maxLength={4000} onChange={(e) => setForm({ ...form, text: e.target.value })} hint="Text pla. Les adreces que comencin per http(s):// es convertiran en enllaços." />
          <Input label="Imatge (opcional)" value={form.imatge_url} placeholder="https://…/foto.jpg" onChange={(e) => setForm({ ...form, imatge_url: e.target.value })} hint={httpsOk(form.imatge_url) ? 'Adreça d\'una imatge publicada a internet (https)' : '⚠ Ha de començar per https://'} />
          <div className="grid2">
            <Input label="Enllaç (opcional)" value={form.enllac_url} placeholder="https://…" onChange={(e) => setForm({ ...form, enllac_url: e.target.value })} hint={httpsOk(form.enllac_url) ? '' : '⚠ Ha de començar per https://'} />
            <Input label="Text del botó" value={form.enllac_text} maxLength={80} placeholder="Inscripcions" onChange={(e) => setForm({ ...form, enllac_text: e.target.value })} />
          </div>
          <Input label="Caduca (opcional)" type="date" min={todayStr()} value={form.caduca || ''} onChange={(e) => setForm({ ...form, caduca: e.target.value })} hint="L'endemà ja no es mostra" />
          <Switch label="Fixa'l a dalt de tot" checked={!!form.fixat} onChange={(v) => setForm({ ...form, fixat: v ? 1 : 0 })} />
          {!form.id && <Switch label="Avisa la colla" desc="Envia una notificació a tothom (segons les preferències de cadascú). Si no, només es veurà al tauler." checked={form.avisar} onChange={(v) => setForm({ ...form, avisar: v })} />}
          <button className="btn block mt" onClick={desa} disabled={!form.titol.trim() || !httpsOk(form.imatge_url) || !httpsOk(form.enllac_url)}>{form.id ? 'Desa' : 'Publica'}</button>
        </Modal>
      )}
    </div>
  );
}
