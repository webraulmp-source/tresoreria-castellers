import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, nomRol, POSICIONS_TRONC, POSICIONS_PINYA, TALLES, TIPUS, fmtShort } from '../api.js';
import { useAuth, canManageMembers, can } from '../App.jsx';
import { Spinner, Alert, Input, Select, Textarea, Switch, Avatar, Pill, useToast, Modal, useLoad, SocialLinks, Tabs } from '../components/ui.jsx';
import { AniversariOpcions } from '../components/Socis.jsx';
import { LesioPill, LesioModal, Mesures, HistorialCastells, lesionat, veuTronc } from '../components/Tecnica.jsx';
import { AvisAutoritzacions, AutoritzacionsMembre } from '../components/Junta.jsx';
import { MaterialMembre, ElMeuMaterial } from './Material.jsx';

const EMPTY = { nom: '', cognoms: '', malnom: '', email: '', telefon: '', data_naixement: '', dni: '', adreca: '', poblacio: '', codi_postal: '', talla_camisa: '', alcada_cm: '', pes_kg: '', alcada_espatlla_cm: '', alcada_mans_cm: '', posicio_tronc: '', posicions_pinya: [], contacte_emergencia_nom: '', contacte_emergencia_tel: '', observacions_mediques: '', observacions: '', rol: 'casteller', actiu: 1, es_canalla: 0, bloquejat: 0, tutor_id: '', tutors: [], instruments: [], data_alta: '' };

export default function MemberPage({ self }) {
  const params = useParams();
  const { user, setUser, status, veureComA, tema, setTema } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const id = self ? user.id : params.id;
  const isNew = !id;
  const [m, setM] = useState(null);
  const [f, setF] = useState(EMPTY);
  const [edit, setEdit] = useState(isNew);
  const [error, setError] = useState('');
  const [pw, setPw] = useState(null);
  const [ftab, setFtab] = useState('dades');
  const [lesio, setLesio] = useState(false);
  const grupsMeus = useLoad(() => api.get('/grups/meus').catch(() => []));
  const members = useLoad(() => api.get('/membres'));

  const load = () => api.get(`/membres/${id}`).then((d) => { setM(d); setF({ ...EMPTY, ...Object.fromEntries(Object.keys(EMPTY).map((k) => [k, d[k] ?? (k === 'posicions_pinya' || k === 'tutors' || k === 'instruments' ? [] : '')])) }); }).catch((e) => setError(e.message));
  useEffect(() => { if (!isNew) load(); }, [id]);

  const staff = canManageMembers(user);
  const assigna = can(user, 'assignar_posicions');
  const canEdit = isNew ? staff : (m && (m.id === user.id || staff || assigna));
  // qui només té el permís d'assignar posicions (i no gestiona membres) només edita això dels altres
  const nomesPosicions = !isNew && m && m.id !== user.id && !staff && assigna;
  const esJo = !isNew && m && m.id === user.id;
  const ftabReal = nomesPosicions ? 'tecnica' : ftab;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault(); setError('');
    try {
      let r;
      try { r = isNew ? await api.post('/membres', f) : await api.put(`/membres/${id}`, f); }
      catch (er) {
        // per canviar el propi correu cal confirmar la contrasenya
        if (!er.data?.cal_contrasenya) throw er;
        const contrasenya_actual = prompt('Per canviar el correu, escriu la teva contrasenya actual:');
        if (!contrasenya_actual) return;
        r = await api.put(`/membres/${id}`, { ...f, contrasenya_actual });
      }
      toast('Dades desades');
      if (isNew) nav(`/membres/${r.id}`); else { await load(); setEdit(false); if (r.id === user.id) setUser({ ...user, ...r }); }
    } catch (er) { setError(er.message); }
  };
  const invite = async () => {
    try { const r = await api.post(`/membres/${id}/invite`); toast(r.simulated ? 'Correu simulat (SMTP no configurat). Copia l\'enllaç.' : 'Invitació enviada'); if (r.simulated) prompt('Enllaç d\'invitació (el correu no s\'ha pogut enviar perquè no hi ha SMTP configurat). Envia-l\'hi per WhatsApp:', r.url); load(); }
    catch (er) { toast(er.message); if (er.data?.url) prompt('No s\'ha pogut enviar el correu. Enllaç d\'invitació:', er.data.url); }
  };
  const changePw = async () => {
    try {
      if (m.id === user.id) await api.post('/auth/change-password', { current: pw.current, password: pw.password });
      else await api.post(`/membres/${id}/set-password`, { password: pw.password });
      toast('Contrasenya canviada'); setPw(null);
    } catch (er) { toast(er.message); }
  };
  const tancaTot = async () => {
    if (!confirm('Tancar la sessió a tots els dispositius (també aquest)? Hauràs de tornar a entrar.')) return;
    try { await api.post('/auth/logout-all'); window.location.href = '/'; } catch (er) { toast(er.message); }
  };
  const del = async () => { if (!confirm(`Eliminar definitivament ${m.nom}? Es perdrà tot el seu historial. Normalment és millor donar-lo de baixa.`)) return; await api.del(`/membres/${id}`); nav('/membres'); };

  if (!isNew && !m && !error) return <Spinner />;
  if (error && !m) return <Alert type="error">{error}</Alert>;
  const nomMostrar = m ? `${m.nom} ${m.cognoms}` : 'Nou membre';

  return (
    <div className="stack" style={{ maxWidth: 720 }}>
      <div>
        {!self && <Link to="/membres" className="small">‹ Membres</Link>}
        <div className="row mt">
          <Avatar name={m ? (m.malnom || m.nom) : '?'} size="lg" />
          <div className="grow"><h1 style={{ margin: 0 }}>{nomMostrar}{m?.malnom && <span className="muted" style={{ fontWeight: 400 }}> «{m.malnom}»</span>}</h1>
            <div className="row" style={{ gap: '.3rem' }}>{m && <Pill type="primary">{nomRol(status?.rols, m.rol)}</Pill>}{m && !m.actiu ? <Pill type="bad">Baixa</Pill> : null}{m?.bloquejat ? <Pill type="bad">Accés bloquejat</Pill> : null}{m?.es_canalla ? <Pill>Canalla</Pill> : null}{m?.te_compte === false && <Pill type="warn">Sense compte</Pill>}<LesioPill m={m} /></div>
          </div>
          {canEdit && !edit && <button className="btn sm" onClick={() => setEdit(true)}>Edita</button>}
          {assigna && !edit && m && <button className="btn sm ghost" onClick={() => setLesio(true)} title="Marcar una lesió o baixa temporal">🩹 Lesió</button>}
          {!edit && m && user.rol === 'admin' && !user.suplantat_per && m.id !== user.id && m.actiu && m.te_compte !== false && <button className="btn sm ghost" title="Veure l'app tal com la veu aquest membre, sense poder canviar res" onClick={async () => { try { await veureComA(m.id); nav('/'); } catch (e) { setError(e.message); } }}>👁 Veure com a</button>}
        </div>
      </div>
      <Alert type="error">{error}</Alert>

      {!edit && m && (
        <>
          <div className="card stack">
            <h3>Contacte</h3>
            {m.telefon && <div>📞 <a href={`tel:${m.telefon}`}>{m.telefon}</a> · <a href={`https://wa.me/${m.telefon.replace(/\D/g, '')}`} target="_blank" rel="noreferrer">WhatsApp</a></div>}
            {m.email && <div>✉️ <a href={`mailto:${m.email}`}>{m.email}</a></div>}
            {!m.telefon && !m.email && <div className="muted small">Sense dades de contacte.</div>}
          </div>
          <div className="card stack">
            <h3>Dades de la tècnica</h3>
            {lesionat(m) && <div className="alert warn">🩹 <b>Lesió o baixa temporal</b> fins al {fmtShort(m.lesio_fins)}{m.lesio_motiu ? ` · ${m.lesio_motiu}` : ''}</div>}
            <div><b>Posició al tronc:</b> {m.posicio_tronc || '—'}</div>
            <div><b>Posicions a la pinya:</b> {(m.posicions_pinya || []).join(', ') || '—'}</div>
            {(m.instruments || []).length > 0 && <div><b>Músic:</b> {m.instruments.map((i) => (i === 'gralla' ? '🎺 gralla' : '🥁 tabal')).join(', ')}</div>}
            {(m.alcada_cm || m.alcada_espatlla_cm || m.alcada_mans_cm) && <div><b>Mides:</b> {[m.alcada_cm && `alçada ${m.alcada_cm} cm`, m.alcada_espatlla_cm && `fins a l'espatlla ${m.alcada_espatlla_cm} cm`, m.alcada_mans_cm && `mans alçades ${m.alcada_mans_cm} cm`].filter(Boolean).join(' · ')}</div>}
            {Array.isArray(m.mesures) && <div><b>Historial de mides</b><Mesures mesures={m.mesures} /></div>}
          </div>
          {(staff || m.id === user.id) && (
            <div className="card stack">
              <h3>Dades personals</h3>
              {m.data_naixement && <div><b>Naixement:</b> {fmtShort(m.data_naixement)}</div>}
              {m.dni && <div><b>DNI:</b> {m.dni}</div>}
              {(m.adreca || m.poblacio) && <div><b>Adreça:</b> {[m.adreca, m.codi_postal, m.poblacio].filter(Boolean).join(', ')}</div>}
              {m.talla_camisa && <div><b>Talla de camisa:</b> {m.talla_camisa}</div>}
              {m.contacte_emergencia_nom && <div><b>Contacte d'emergència:</b> {m.contacte_emergencia_nom} {m.contacte_emergencia_tel && <a href={`tel:${m.contacte_emergencia_tel}`}>{m.contacte_emergencia_tel}</a>}</div>}
              {m.observacions_mediques && <div><b>Observacions mèdiques:</b> {m.observacions_mediques}</div>}
              {m.tutors_info?.length > 0 && <div><b>Pot respondre per ell/a:</b> {m.tutors_info.map((t, i) => <span key={t.id}>{i > 0 && ', '}<Link to={`/membres/${t.id}`}>{t.nom_mostrar}</Link></span>)}</div>}
              {m.vinculats?.length > 0 && <div><b>Respon per:</b> {m.vinculats.map((t, i) => <span key={t.id}>{i > 0 && ', '}<Link to={`/membres/${t.id}`}>{t.nom_mostrar}</Link></span>)}</div>}
              {m.data_alta && <div><b>Alta:</b> {fmtShort(m.data_alta)}</div>}
              {staff && m.observacions && <div><b>Observacions (junta):</b> {m.observacions}</div>}
            </div>
          )}
          {m.estadistiques && (
            <div className="card">
              <h3>Assistència aquesta temporada</h3>
              {m.estadistiques.length === 0 && <div className="muted small">Encara no hi ha activitats fetes.</div>}
              {m.estadistiques.map((s) => (
                <div key={s.tipus} className="mb">
                  <div className="row between small"><span>{TIPUS[s.tipus]?.label || s.tipus}</span><span className="muted">{s.amb_llista ? `${s.assistits}/${s.amb_llista} presents` : `${s.confirmats}/${s.total} confirmats`}</span></div>
                  <div className="bar"><div style={{ width: `${s.amb_llista ? (100 * s.assistits) / s.amb_llista : (100 * s.confirmats) / Math.max(1, s.total)}%` }} /></div>
                </div>
              ))}
            </div>
          )}
          {(m.id === user.id || veuTronc(user) || (m.tutors || []).includes(user.id)) && <HistorialCastells memberId={m.id} propi={m.id === user.id} detall={veuTronc(user)} />}
          {m.id === user.id && <AvisAutoritzacions perfil />}
          {m.id === user.id && <ElMeuMaterial />}
          {m.id !== user.id && staff && <AutoritzacionsMembre memberId={m.id} />}
          {m.id !== user.id && can(user, 'gestionar_material') && <MaterialMembre memberId={m.id} />}
          {m.id === user.id && (
            <div className="card">
              <h3>Els meus grups d'avisos</h3>
              {(grupsMeus.data || []).length === 0 && <div className="muted small">No ets de cap grup d'avisos.</div>}
              <div className="list">
                {(grupsMeus.data || []).map((g) => (
                  <div key={g.id} className="list-item">
                    <div className="grow"><b>{g.nom}</b>{g.descripcio && <div className="tiny muted">{g.descripcio}</div>}<div className="tiny muted">{g.n} membres{g.tipus === 'dinamic' ? ' · pel teu rol o instrument' : ''}</div></div>
                    <button className="btn sm ghost" onClick={async () => { if (!confirm(`Donar-te de baixa del grup «${g.nom}»? Deixaràs de rebre els seus missatges.`)) return; try { await api.post(`/grups/${g.id}/surt`); toast('Fet'); grupsMeus.reload(); } catch (e) { toast(e.message); } }}>Surt</button>
                  </div>
                ))}
              </div>
              <div className="tiny muted mt">Només veus els grups on ets. Qui envia missatges t'hi pot tornar a afegir.</div>
            </div>
          )}
          {m.id === user.id && <AniversariOpcions key={m.id} m={m} />}
          {m.id === user.id && (
            <div className="card">
              <h3>Aparença</h3>
              <div className="row">{[['clar', '☀️ Clar'], ['fosc', '🌙 Fosc'], ['auto', 'Automàtic']].map(([k, l]) => <button key={k} className={`chip ${tema === k ? 'active' : ''}`} onClick={() => setTema(k)}>{l}</button>)}</div>
              <div className="tiny muted mt">Automàtic segueix l'ajust del telèfon o de l'ordinador.</div>
            </div>
          )}
          {m.id === user.id && (
            <div className="card row">
              <Link className="btn sm secondary" to="/notificacions">Notificacions i calendari</Link>
              <Link className="btn sm secondary" to="/suggeriments">💬 Suggeriments sobre l'app</Link>
              <Link className="btn sm secondary" to="/ajuda">❓ Ajuda</Link>
              <button className="btn sm ghost" onClick={() => setPw({ current: '', password: '' })}>Canvia la contrasenya</button>
              <button className="btn sm ghost" onClick={tancaTot} title="Si has perdut el mòbil o has entrat en un ordinador que no és teu">Tanca la sessió a tots els dispositius</button>
            </div>
          )}
          {m.id === user.id && status?.links && <div className="card"><h3 className="center">La colla a la xarxa</h3><SocialLinks links={status.links} /></div>}
          {staff && m.id !== user.id && (
            <div className="card">
              <h3>Compte</h3>
              <div className="row">
                {m.email && <button className="btn sm secondary" onClick={invite}>{m.te_compte ? 'Reenvia la invitació' : 'Envia la invitació'}</button>}
                {user.rol === 'admin' && <button className="btn sm ghost" onClick={() => setPw({ password: '' })}>Fixa una contrasenya</button>}
                {user.rol === 'admin' && <button className="btn sm ghost" style={{ color: 'var(--bad)' }} onClick={del}>Elimina</button>}
              </div>
              {!m.email && <div className="small muted mt">Cal un correu per poder convidar-lo a l'app.</div>}
              {m.pending_invite && <div className="small muted mt">Invitació enviada, pendent d'acceptar.</div>}
            </div>
          )}
        </>
      )}

      {edit && (
        <form onSubmit={submit} className="card">
          {!isNew && (() => { const tabs = []; if (!nomesPosicions) tabs.push(['dades', esJo ? 'Les meves dades' : 'Dades personals']); tabs.push(['tecnica', 'Dades de la tècnica']); if (staff && !esJo) tabs.push(['gestio', 'Gestió']); return tabs.length > 1 ? <Tabs tabs={tabs} value={ftabReal} onChange={setFtab} /> : null; })()}
          {(isNew || (ftabReal === 'dades' && !nomesPosicions)) && (<>
          <h3>Dades bàsiques</h3>
          <div className="grid2">
            <Input label="Nom" value={f.nom} onChange={set('nom')} required autoFocus />
            <Input label="Cognoms" value={f.cognoms} onChange={set('cognoms')} />
            <Input label="Malnom" value={f.malnom} onChange={set('malnom')} hint="Com et coneixen a la colla" />
            <Input label="Telèfon" type="tel" value={f.telefon} onChange={set('telefon')} />
          </div>
          <Input label="Correu electrònic" type="email" value={f.email || ''} onChange={set('email')} hint="S'usa per entrar a l'app i rebre avisos" />
          <h3 className="mt">Dades personals</h3>
          <div className="grid2">
            <Input label="Data de naixement" type="date" value={f.data_naixement || ''} onChange={set('data_naixement')} />
            <Input label="DNI" value={f.dni} onChange={set('dni')} />
          </div>
          <Input label="Adreça" value={f.adreca} onChange={set('adreca')} />
          <div className="grid2">
            <Input label="Població" value={f.poblacio} onChange={set('poblacio')} />
            <Input label="Codi postal" value={f.codi_postal} onChange={set('codi_postal')} />
            <Input label="Contacte d'emergència" value={f.contacte_emergencia_nom} onChange={set('contacte_emergencia_nom')} />
            <Input label="Telèfon d'emergència" type="tel" value={f.contacte_emergencia_tel} onChange={set('contacte_emergencia_tel')} />
            <Select label="Talla de camisa" value={f.talla_camisa} onChange={set('talla_camisa')} options={TALLES} />
          </div>
          <Textarea label="Observacions mèdiques" value={f.observacions_mediques} onChange={set('observacions_mediques')} hint="Al·lèrgies, lesions… només ho veu la junta i la tècnica" />
          </>)}
          {!isNew && ftabReal === 'tecnica' && (assigna ? (<>
            <p className="small muted">Posició habitual, mides i instruments: ho gestiona la tècnica (permís «Gestionar les dades de tècnica»).</p>
            <h3>Posició habitual</h3>
            <Select label="Posició al tronc" value={f.posicio_tronc} onChange={set('posicio_tronc')} options={POSICIONS_TRONC} />
            <div className="field"><label>Posicions habituals a la pinya</label><div className="row">{POSICIONS_PINYA.map((p) => <button type="button" key={p} className={`chip ${f.posicions_pinya.includes(p) ? 'active' : ''}`} onClick={() => setF({ ...f, posicions_pinya: f.posicions_pinya.includes(p) ? f.posicions_pinya.filter((x) => x !== p) : [...f.posicions_pinya, p] })}>{p}</button>)}</div></div>
            <h3 className="mt">Mides</h3>
            <div className="grid3">
              <Input label="Alçada completa (cm)" type="number" value={f.alcada_cm ?? ''} onChange={set('alcada_cm')} />
              <Input label="Fins a l'espatlla (cm)" type="number" value={f.alcada_espatlla_cm ?? ''} onChange={set('alcada_espatlla_cm')} hint="Del terra a l'espatlla: és la que s'apila al tronc" />
              <Input label="Mans alçades (cm)" type="number" value={f.alcada_mans_cm ?? ''} onChange={set('alcada_mans_cm')} hint="Del terra a la punta dels dits" />
            </div>
            <div className="field"><label>Músic</label><div className="row">{[['gralla', '🎺 Gralla'], ['tabal', '🥁 Tabal']].map(([k, l]) => <button type="button" key={k} className={`chip ${(f.instruments || []).includes(k) ? 'active' : ''}`} onClick={() => setF({ ...f, instruments: (f.instruments || []).includes(k) ? f.instruments.filter((x) => x !== k) : [...(f.instruments || []), k] })}>{l}</button>)}</div><div className="hint">Per poder-lo assignar com a músic a les actuacions.</div></div>
          </>) : (
            <div className="stack small">
              <p className="muted">Aquestes dades les manté la tècnica. Si alguna no és correcta, digues-l'hi.</p>
              <div><b>Posició al tronc:</b> {m?.posicio_tronc || '—'}</div>
              <div><b>Posicions a la pinya:</b> {(m?.posicions_pinya || []).join(', ') || '—'}</div>
              <div><b>Mides:</b> {[m?.alcada_cm && `alçada ${m.alcada_cm} cm`, m?.alcada_espatlla_cm && `fins a l'espatlla ${m.alcada_espatlla_cm} cm`, m?.alcada_mans_cm && `mans alçades ${m.alcada_mans_cm} cm`].filter(Boolean).join(' · ') || '—'}</div>
              <div><b>Músic:</b> {(m?.instruments || []).map((i) => (i === 'gralla' ? '🎺 gralla' : '🥁 tabal')).join(', ') || '—'}</div>
            </div>
          ))}
          {staff && !esJo && (isNew || ftabReal === 'gestio') && (
            <>
              <h3 className={isNew ? 'mt' : ''}>Gestió (junta)</h3>
              <div className="grid2">
                <Select label="Rol" value={f.rol} onChange={set('rol')} options={(status?.rols || []).filter((r) => r.id !== 'admin' || user.rol === 'admin' || f.rol === 'admin').map((r) => [r.id, r.nom])} hint={user.rol === 'admin' ? 'Els permisos de cada rol es configuren a Configuració → Rols i permisos' : ''} />
                <Input label="Data d'alta" type="date" value={f.data_alta || ''} onChange={set('data_alta')} />
              </div>
              <Switch label="Membre actiu" desc="Desactiva-ho per donar-lo de baixa (conserva l'historial)" checked={!!f.actiu} onChange={(v) => setF({ ...f, actiu: v ? 1 : 0 })} />
              <Switch label="Canalla" checked={!!f.es_canalla} onChange={(v) => setF({ ...f, es_canalla: v ? 1 : 0 })} />
              {user.rol === 'admin' && <Switch label="Accés a l'app bloquejat" desc="No podrà entrar ni rebrà avisos, però continua sent membre actiu (pinyes, assistència, estadístiques). Només l'administració ho pot canviar." checked={!!f.bloquejat} onChange={(v) => setF({ ...f, bloquejat: v ? 1 : 0 })} />}
              <div className="field"><label>Comptes vinculats: qui pot respondre l'assistència per aquesta persona (fins a 3)</label>
                <div className="row">{(f.tutors || []).map((tid) => { const t = (members.data || []).find((x) => x.id === tid); return <span key={tid} className="chip active" onClick={() => setF({ ...f, tutors: f.tutors.filter((x) => x !== tid) })}>{t?.nom_mostrar || tid} ✕</span>; })}
                  {(f.tutors || []).length < 3 && <select value="" onChange={(e) => e.target.value && setF({ ...f, tutors: [...(f.tutors || []), e.target.value] })} style={{ padding: '.35rem', borderRadius: 8, border: '1px solid var(--line)' }}><option value="">+ Afegeix…</option>{(members.data || []).filter((x) => String(x.id) !== String(id) && !(f.tutors || []).includes(x.id) && !x.es_canalla).map((x) => <option key={x.id} value={x.id}>{x.nom_mostrar}</option>)}</select>}</div>
                <div className="hint">Pensat per a la canalla sense compte propi: el pare, la mare o el tutor responen des del seu compte.</div></div>
              <Textarea label="Observacions internes" value={f.observacions} onChange={set('observacions')} />
            </>
          )}
          <div className="row mt"><button className="btn">Desa</button>{!isNew && <button type="button" className="btn ghost" onClick={() => { setEdit(false); load(); }}>Cancel·la</button>}</div>
        </form>
      )}

      {lesio && m && <LesioModal m={m} onClose={() => setLesio(false)} onDesat={(r) => setM({ ...m, ...r })} />}
      {pw && (
        <Modal title="Canvia la contrasenya" onClose={() => setPw(null)}>
          {'current' in pw && <Input label="Contrasenya actual" type="password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} />}
          <Input label="Nova contrasenya" type="password" value={pw.password} onChange={(e) => setPw({ ...pw, password: e.target.value })} hint="Mínim 8 caràcters" autoFocus />
          <button className="btn block" onClick={changePw} disabled={pw.password.length < 8}>Desa</button>
        </Modal>
      )}
    </div>
  );
}
