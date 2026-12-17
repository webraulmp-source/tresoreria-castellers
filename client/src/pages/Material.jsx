import React, { useState } from 'react';
import { api, fmtShort, todayStr, TALLES } from '../api.js';
import { useAuth, can } from '../App.jsx';
import { Spinner, Alert, useLoad, Modal, Input, Select, Textarea, Tabs, Pill, useToast } from '../components/ui.jsx';

const TIPUS = [['camisa', 'Camisa'], ['faixa', 'Faixa'], ['mocador', 'Mocador'], ['altres', 'Altres']];
const nomTipus = (t) => TIPUS.find((x) => x[0] === t)?.[1] || t;
const nomArticle = (a) => (a ? `${a.nom}${a.talla ? ` ${a.talla}` : ''}` : 'Article eliminat');

/** Inventari de material (camises, faixes, mocadors…), préstecs als membres i camises per talla */
export default function MaterialPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [tab, setTab] = useState('inventari');
  const [retornats, setRetornats] = useState(false);
  const inv = useLoad(() => api.get('/material'));
  const pre = useLoad(() => api.get(`/material/prestecs${retornats ? '?tots=1' : ''}`), [retornats]);
  const members = useLoad(() => api.get('/membres').catch(() => []));
  const [art, setArt] = useState(null);
  const [prestec, setPrestec] = useState(null);
  if (!can(user, 'gestionar_material')) return <Alert type="error">No tens permís per gestionar el material.</Alert>;
  if (inv.loading) return <Spinner />;
  const recarrega = () => { inv.reload(); pre.reload(); };
  const setA = (k) => (e) => setArt({ ...art, [k]: e.target.value });
  const desaArt = async () => { try { if (art.id) await api.put(`/material/${art.id}`, art); else await api.post('/material', art); setArt(null); toast('Desat'); recarrega(); } catch (e) { toast(e.message); } };
  const delArt = async (a) => { if (!confirm(`Eliminar «${nomArticle(a)}» de l'inventari?`)) return; try { await api.del(`/material/${a.id}`); recarrega(); } catch (e) { toast(e.message); } };
  const desaPrestec = async () => { try { await api.post('/material/prestecs', prestec); setPrestec(null); toast('Préstec desat'); recarrega(); } catch (e) { toast(e.message); } };
  const retorna = async (p) => { try { await api.post(`/material/prestecs/${p.id}/retorna`); toast('Marcat com a retornat'); recarrega(); } catch (e) { toast(e.message); } };
  const delPrestec = async (p) => { if (!confirm('Eliminar aquest préstec? (Si l\'ha tornat, millor marca\'l com a retornat)')) return; try { await api.del(`/material/prestecs/${p.id}`); recarrega(); } catch (e) { toast(e.message); } };
  const articles = inv.data?.articles || [];
  const camises = inv.data?.camises || [];
  const faltenCamises = camises.reduce((s, c) => s + c.falten, 0);
  return (
    <div className="stack">
      <div className="row between"><div><h1>Material</h1><p className="muted small" style={{ margin: 0 }}>Camises, faixes, mocadors i altre material de la colla, i qui té què.</p></div>
        <div className="row"><button className="btn sm secondary" onClick={() => setPrestec({ item_id: '', member_id: '', quantitat: 1, data_inici: todayStr(), notes: '' })} disabled={!articles.length}>Deixa material</button><button className="btn sm" onClick={() => setArt({ nom: '', tipus: 'camisa', talla: '', stock: 0, notes: '' })}>+ Article</button></div></div>
      <Alert type="error">{inv.error}</Alert>
      <Tabs tabs={[['inventari', 'Inventari'], ['prestecs', `Préstecs${pre.data && !retornats ? ` (${pre.data.length})` : ''}`], ['camises', `Camises per talla${faltenCamises ? ` · en falten ${faltenCamises}` : ''}`]]} value={tab} onChange={setTab} />
      {tab === 'inventari' && (
        <div className="card list">
          {articles.map((a) => (
            <div key={a.id} className="list-item">
              <div className="grow" style={{ minWidth: 0 }}>
                <b>{a.nom}</b>{a.talla && <> <Pill>{a.talla}</Pill></>}
                <div className="tiny muted">{nomTipus(a.tipus)} · estoc {a.stock} · deixades {a.assignat}{a.notes ? ` · ${a.notes}` : ''}</div>
              </div>
              <div className="center material-disp"><b className={a.disponible <= 0 ? 'text-bad' : ''}>{a.disponible}</b><div className="tiny muted">disponibles</div></div>
              <button className="btn sm ghost" onClick={() => setArt({ ...a })}>Edita</button>
              <button className="btn sm ghost" style={{ color: 'var(--bad)' }} onClick={() => delArt(a)} aria-label="Elimina">✕</button>
            </div>
          ))}
          {articles.length === 0 && <div className="empty">Encara no hi ha material. Afegeix-ne amb «+ Article» (una fila per talla).</div>}
        </div>
      )}
      {tab === 'prestecs' && (
        <div className="card">
          <label className="check small"><input type="checkbox" checked={retornats} onChange={(e) => setRetornats(e.target.checked)} /> Mostra també els retornats</label>
          {pre.loading ? <Spinner /> : <LlistaPrestecs rows={pre.data || []} onRetorna={retorna} onElimina={delPrestec} ambMembre />}
        </div>
      )}
      {tab === 'camises' && (
        <div className="card tbl-wrap">
          <p className="small muted">Segons la talla de camisa de la fitxa de cada membre actiu: quants la necessiten, quants ja en tenen una deixada i quantes en falten tenint en compte l'estoc disponible.</p>
          <table className="tbl">
            <thead><tr><th>Talla</th><th className="right">Membres</th><th className="right">Amb camisa</th><th className="right">Sense</th><th className="right">Disponibles</th><th className="right">Falten</th></tr></thead>
            <tbody>
              {camises.map((c) => (
                <tr key={c.talla || '-'}>
                  <td><b>{c.talla || 'sense talla'}</b></td><td className="right">{c.membres}</td><td className="right">{c.amb_camisa}</td><td className="right">{c.sense_camisa}</td><td className="right">{c.disponible}</td>
                  <td className="right">{c.falten ? <Pill type="bad">{c.falten}</Pill> : <span className="muted">0</span>}</td>
                </tr>
              ))}
              {camises.length === 0 && <tr><td colSpan="6" className="empty">Cap membre té la talla de camisa posada ni hi ha camises a l'inventari.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
      {art && (
        <Modal title={art.id ? 'Edita l\'article' : 'Nou article'} onClose={() => setArt(null)}>
          <div className="grid2">
            <Select label="Tipus" value={art.tipus} onChange={setA('tipus')} options={TIPUS} />
            <Input label="Nom" value={art.nom} onChange={setA('nom')} placeholder="Camisa de la colla, faixa negra…" autoFocus />
            {art.tipus === 'camisa' ? <Select label="Talla" value={art.talla} onChange={setA('talla')} options={TALLES} /> : <Input label="Talla o mida (opcional)" value={art.talla} onChange={setA('talla')} placeholder="6 m, 9 m…" />}
            <Input label="Estoc total" type="number" min="0" value={art.stock} onChange={setA('stock')} hint="Totes les unitats, també les deixades" />
          </div>
          <Textarea label="Notes" value={art.notes} onChange={setA('notes')} />
          <button className="btn block" onClick={desaArt} disabled={!art.nom.trim()}>Desa</button>
        </Modal>
      )}
      {prestec && (
        <Modal title="Deixa material a un membre" onClose={() => setPrestec(null)}>
          <FormPrestec f={prestec} setF={setPrestec} articles={articles} members={members.data || []} />
          <button className="btn block" onClick={desaPrestec} disabled={!prestec.item_id || !prestec.member_id}>Desa</button>
        </Modal>
      )}
    </div>
  );
}

function FormPrestec({ f, setF, articles, members, ambMembre = true }) {
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  return (
    <>
      <Select label="Article" value={f.item_id} onChange={set('item_id')} options={[['', '— Tria —'], ...articles.map((a) => [a.id, `${nomArticle(a)} · ${a.disponible} disponibles`])]} />
      {ambMembre && <Select label="Membre" value={f.member_id} onChange={set('member_id')} options={[['', '— Tria —'], ...members.map((m) => [m.id, `${m.nom_mostrar}${m.talla_camisa ? ` (talla ${m.talla_camisa})` : ''}`])]} />}
      <div className="grid2">
        <Input label="Quantitat" type="number" min="1" value={f.quantitat} onChange={set('quantitat')} />
        <Input label="Des de" type="date" value={f.data_inici} onChange={set('data_inici')} />
      </div>
      <Input label="Notes (opcional)" value={f.notes} onChange={set('notes')} />
    </>
  );
}

function LlistaPrestecs({ rows, onRetorna, onElimina, ambMembre }) {
  if (!rows.length) return <div className="empty">No hi ha cap préstec.</div>;
  return (
    <div className="list">
      {rows.map((p) => (
        <div key={p.id} className="list-item">
          <div className="grow" style={{ minWidth: 0 }}>
            <b>{nomArticle(p.article)}</b>{p.quantitat > 1 && ` × ${p.quantitat}`}{ambMembre && <span> · {p.member_nom}</span>}
            <div className="tiny muted">Des del {fmtShort(p.data_inici)}{p.data_retorn ? ` · retornat el ${fmtShort(p.data_retorn)}` : ''}{p.notes ? ` · ${p.notes}` : ''}</div>
          </div>
          {!p.data_retorn ? <button className="btn sm secondary" onClick={() => onRetorna(p)}>Retornat</button> : <Pill>retornat</Pill>}
          <button className="btn sm ghost" style={{ color: 'var(--bad)' }} onClick={() => onElimina(p)} aria-label="Elimina">✕</button>
        </div>
      ))}
    </div>
  );
}

/** Material d'un membre a la seva fitxa (qui gestiona el material): què té i deixar-n'hi més */
export function MaterialMembre({ memberId }) {
  const toast = useToast();
  const pre = useLoad(() => api.get(`/material/prestecs?member_id=${encodeURIComponent(memberId)}`), [memberId]);
  const inv = useLoad(() => api.get('/material'));
  const [f, setF] = useState(null);
  const recarrega = () => { pre.reload(); inv.reload(); };
  const oberts = (pre.data || []).filter((p) => !p.data_retorn);
  const desa = async () => { try { await api.post('/material/prestecs', { ...f, member_id: memberId }); setF(null); toast('Préstec desat'); recarrega(); } catch (e) { toast(e.message); } };
  const retorna = async (p) => { try { await api.post(`/material/prestecs/${p.id}/retorna`); recarrega(); } catch (e) { toast(e.message); } };
  const elimina = async (p) => { if (!confirm('Eliminar aquest préstec?')) return; try { await api.del(`/material/prestecs/${p.id}`); recarrega(); } catch (e) { toast(e.message); } };
  return (
    <div className="card">
      <div className="row between"><h3 style={{ margin: 0 }}>Material</h3>{(inv.data?.articles || []).length > 0 && <button className="btn sm secondary" onClick={() => setF({ item_id: '', quantitat: 1, data_inici: todayStr(), notes: '' })}>Deixa-li material</button>}</div>
      {pre.loading ? <Spinner /> : oberts.length ? <LlistaPrestecs rows={oberts} onRetorna={retorna} onElimina={elimina} /> : <div className="small muted mt">No té cap material de la colla.</div>}
      {f && (
        <Modal title="Deixa material" onClose={() => setF(null)}>
          <FormPrestec f={f} setF={setF} articles={inv.data?.articles || []} members={[]} ambMembre={false} />
          <button className="btn block" onClick={desa} disabled={!f.item_id}>Desa</button>
        </Modal>
      )}
    </div>
  );
}

/** El meu material (perfil propi): el que tinc deixat de la colla */
export function ElMeuMaterial() {
  const r = useLoad(() => api.get('/material/meu').catch(() => []));
  if (!r.data?.length) return null;
  return (
    <div className="card">
      <h3>El material que tinc de la colla</h3>
      <div className="list">{r.data.map((p) => <div key={p.id} className="list-item"><div className="grow"><b>{nomArticle(p.article)}</b>{p.quantitat > 1 && ` × ${p.quantitat}`}<div className="tiny muted">Des del {fmtShort(p.data_inici)}</div></div></div>)}</div>
    </div>
  );
}
