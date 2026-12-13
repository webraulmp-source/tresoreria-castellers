import React, { useState } from 'react';
import { api, fmtShort } from '../api.js';
import { useAuth, can } from '../App.jsx';
import { Spinner, Alert, useLoad, Modal, Input, Select, Textarea, useToast, Pill } from '../components/ui.jsx';

const EMPTY = { nom: '', tipus: 'economic', contacte: '', telefon: '', email: '', data_inici: '', data_fi: '', import_eur: '', notes: '' };
const TIPUS = [['economic', 'Econòmic'], ['especie', 'En espècie (material, serveis…)'], ['mixt', 'Mixt']];
const eur = (n) => new Intl.NumberFormat('ca-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: 2 }).format(n || 0);

/** Patrocinadors de la colla: empresa, contacte, període de validesa i import (junta) */
export default function PatrocinadorsPage() {
  const { user } = useAuth();
  const toast = useToast();
  const list = useLoad(() => api.get('/patrocinadors'));
  const [filtre, setFiltre] = useState('vigents');
  const [f, setF] = useState(null);
  if (!can(user, 'gestionar_patrocinadors')) return <Alert type="error">No tens permís per gestionar els patrocinadors.</Alert>;
  const rows = (list.data || []).filter((p) => filtre === 'tots' || (filtre === 'vigents' ? p.vigent : !p.vigent));
  const totalVigent = (list.data || []).filter((p) => p.vigent).reduce((a, p) => a + (p.import_eur || 0), 0);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async () => {
    try { if (f.id) await api.put(`/patrocinadors/${f.id}`, f); else await api.post('/patrocinadors', f); setF(null); toast('Desat'); list.reload(); } catch (e) { toast(e.message); }
  };
  const del = async (p) => { if (!confirm(`Eliminar el patrocinador «${p.nom}»?`)) return; try { await api.del(`/patrocinadors/${p.id}`); list.reload(); } catch (e) { toast(e.message); } };
  return (
    <div className="stack">
      <div className="row between"><div><h1>Patrocinadors</h1><p className="muted small" style={{ margin: 0 }}>Empreses que patrocinen la colla, amb el període de validesa i l'import.</p></div>
        <button className="btn sm" onClick={() => setF({ ...EMPTY })}>+ Nou patrocinador</button></div>
      <div className="row">
        {[['vigents', 'Vigents'], ['caducats', 'Caducats o futurs'], ['tots', 'Tots']].map(([k, l]) => <button key={k} className={`chip ${filtre === k ? 'active' : ''}`} onClick={() => setFiltre(k)}>{l}</button>)}
        <span className="grow" /><span className="small muted">Vigents: <b>{(list.data || []).filter((p) => p.vigent).length}</b> · {eur(totalVigent)}</span>
      </div>
      <Alert type="error">{list.error}</Alert>
      {list.loading && <Spinner />}
      {list.data && (
        <div className="card tbl-wrap">
          <table className="tbl">
            <thead><tr><th>Empresa</th><th className="hide-mobile">Contacte</th><th>Validesa</th><th className="right">Import</th><th /></tr></thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.id}>
                  <td><b>{p.nom}</b>{!p.vigent && <> <Pill type="warn">{p.data_fi && p.data_fi < new Date().toISOString().slice(0, 10) ? 'caducat' : 'no vigent'}</Pill></>}<div className="tiny muted">{TIPUS.find((t) => t[0] === p.tipus)?.[1] || ''}{p.notes ? ` · ${p.notes}` : ''}</div></td>
                  <td className="hide-mobile small">{p.contacte}{p.telefon && <div className="tiny"><a href={`tel:${p.telefon}`}>{p.telefon}</a></div>}{p.email && <div className="tiny"><a href={`mailto:${p.email}`}>{p.email}</a></div>}</td>
                  <td className="small">{p.data_inici || p.data_fi ? `${p.data_inici ? fmtShort(p.data_inici) : '…'} → ${p.data_fi ? fmtShort(p.data_fi) : '…'}` : <span className="muted">sense límit</span>}</td>
                  <td className="right"><b>{eur(p.import_eur)}</b></td>
                  <td className="right" style={{ whiteSpace: 'nowrap' }}><button className="btn sm ghost" onClick={() => setF({ ...EMPTY, ...p })}>Edita</button><button className="btn sm ghost" style={{ color: 'var(--bad)' }} onClick={() => del(p)}>✕</button></td>
                </tr>
              ))}
              {rows.length === 0 && <tr><td colSpan="5" className="empty">Cap patrocinador aquí.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
      {f && (
        <Modal title={f.id ? 'Edita el patrocinador' : 'Nou patrocinador'} onClose={() => setF(null)}>
          <Input label="Empresa" value={f.nom} onChange={set('nom')} autoFocus required />
          <div className="grid2">
            <Select label="Tipus" value={f.tipus} onChange={set('tipus')} options={TIPUS} />
            <Input label="Import (€)" type="number" step="0.01" min="0" value={f.import_eur} onChange={set('import_eur')} />
            <Input label="Inici de validesa" type="date" value={f.data_inici || ''} onChange={set('data_inici')} />
            <Input label="Fi de validesa" type="date" value={f.data_fi || ''} onChange={set('data_fi')} />
            <Input label="Persona de contacte" value={f.contacte} onChange={set('contacte')} />
            <Input label="Telèfon" type="tel" value={f.telefon} onChange={set('telefon')} />
          </div>
          <Input label="Correu" type="email" value={f.email} onChange={set('email')} />
          <Textarea label="Notes" value={f.notes} onChange={set('notes')} placeholder="Què aporta, contrapartides, logo a la samarreta…" />
          <button className="btn block" onClick={save} disabled={!f.nom.trim()}>Desa</button>
        </Modal>
      )}
    </div>
  );
}
