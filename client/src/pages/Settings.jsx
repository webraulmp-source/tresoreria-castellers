import React, { useEffect, useState } from 'react';
import { api, fmtShort, nomRol, TIPUS, TIPUS_DEFECTE, aplicaColorsTipus } from '../api.js';
import { useAuth } from '../App.jsx';
import { Spinner, Input, Textarea, Switch, Tabs, useLoad, useToast, Pill, Modal } from '../components/ui.jsx';

const fmtQuan = (iso) => { const d = new Date(iso); return d.toLocaleString('ca-ES', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }); };
const PALETA = ['#4b7d3a', '#2e7d32', '#00838f', '#2d7a9a', '#1565c0', '#5b5f97', '#7c3aed', '#8b1c23', '#c2185b', '#ef6c00', '#c97d20', '#f9a825', '#5d4037', '#666666'];
const DIES = [['1', 'Dl'], ['2', 'Dt'], ['3', 'Dc'], ['4', 'Dj'], ['5', 'Dv'], ['6', 'Ds'], ['0', 'Dg']];

export default function SettingsPage() {
  const { refreshStatus } = useAuth();
  const toast = useToast();
  const [tab, setTab] = useState('colla');
  const data = useLoad(() => api.get('/admin/settings'));
  const log = useLoad(() => (tab === 'registre' ? api.get('/notificacions/registre') : Promise.resolve(null)), [tab]);
  const canvis = useLoad(() => (tab === 'canvis' ? api.get('/admin/auditoria') : Promise.resolve(null)), [tab]);
  const [cq, setCq] = useState('');
  const [cRol, setCRol] = useState('');
  const tpl = useLoad(() => api.get('/admin/plantilles'));
  const [s, setS] = useState(null);
  const [newTpl, setNewTpl] = useState('');
  const rolsData = useLoad(() => api.get('/admin/rols'));
  const [rp, setRp] = useState(null); // { rols, permisos }
  const [nouRol, setNouRol] = useState(null);
  useEffect(() => { if (rolsData.data && !rp) setRp({ rols: rolsData.data.rols, permisos: rolsData.data.permisos }); }, [rolsData.data]);
  useEffect(() => { if (data.data) setS(data.data.settings); }, [data.data]);
  if (!s) return <Spinner />;
  const ch = data.data.channels;
  const save = async () => {
    if (!/^#[0-9a-f]{6}$/i.test(s.color_primari || '')) return toast('El color principal ha de ser un codi com #881719');
    try { await api.put('/admin/settings', s); await refreshStatus(); toast('Configuració desada'); } catch (e) { toast(e.message); }
  };
  const set = (k) => (e) => setS({ ...s, [k]: e.target.value });
  const addTpl = async () => { try { await api.post('/admin/plantilles', { nom: newTpl }); setNewTpl(''); tpl.reload(); toast('Plantilla creada'); } catch (e) { toast(e.message); } };
  const runReminders = async () => { try { const r = await api.post('/notificacions/recordatoris/executa'); toast(`Recordatoris executats: ${r.enviats.length}`); } catch (e) { toast(e.message); } };

  return (
    <div className="stack" style={{ maxWidth: 760 }}>
      <h1>Configuració</h1>
      <Tabs tabs={[['colla', 'La colla'], ['rols', 'Rols i permisos'], ['canals', 'Canals d\'avís'], ['plantilles', 'Plantilles de pinya'], ['registre', 'Enviaments'], ['canvis', 'Registre de canvis']]} value={tab} onChange={setTab} />

      {tab === 'colla' && (
        <div className="stack">
          <div className="card">
            <h3>La colla</h3>
            <p className="tiny muted">Dades bàsiques que surten a l'app, als correus i al calendari.</p>
            <div className="grid2">
              <Input label="Nom de la colla" value={s.nom_colla} onChange={set('nom_colla')} />
              <Input label="Nom curt" value={s.nom_curt} onChange={set('nom_curt')} hint="Per a la barra superior i els avisos" />
              <Input label="Població" value={s.poblacio} onChange={set('poblacio')} />
              <Input label="Temporada actual" value={s.temporada_actual} onChange={set('temporada_actual')} hint="Any que es fa servir a l'inici, l'assistència i l'analítica" />
            </div>
          </div>

          <div className="card">
            <h3>Assajos i castells</h3>
            <p className="tiny muted">Valors per defecte en crear els assajos de la temporada i per quadrar el tronc.</p>
            <Input label="Local d'assaig" value={s.local_assaig} onChange={set('local_assaig')} />
            <div className="field"><label>Dies d'assaig habituals</label><div className="row">{DIES.map(([v, l]) => <button key={v} type="button" className={`chip ${(s.assaig_dies || []).map(String).includes(v) ? 'active' : ''}`} onClick={() => { const cur = (s.assaig_dies || []).map(String); setS({ ...s, assaig_dies: (cur.includes(v) ? cur.filter((d) => d !== v) : [...cur, v]).map(Number) }); }}>{l}</button>)}</div></div>
            <div className="grid2">
              <Input label="Hora d'inici" type="time" value={s.assaig_hora_inici} onChange={set('assaig_hora_inici')} />
              <Input label="Hora de final" type="time" value={s.assaig_hora_fi} onChange={set('assaig_hora_fi')} />
            </div>
            <Input label="Mides de les falques (cm)" value={Array.isArray(s.falques_cm) ? s.falques_cm.join(', ') : (s.falques_cm || '')} onChange={set('falques_cm')} hint="Separades per comes, p. ex. 2, 4, 6. Es fan servir a la taula del tronc per quadrar les rengles." />
          </div>

          <div className="card">
            <h3>Aparença de l'aplicació</h3>
            <p className="tiny muted">El color principal és el de les barres, els botons i els correus. Els colors dels tipus d'activitat són els del calendari, les targetes i els avisos. Escriu un codi hexadecimal o tria'n un de la paleta.</p>
            <div className="field">
              <label>Color principal</label>
              <div className="row" style={{ flexWrap: 'nowrap' }}>
                <span style={{ width: 38, height: 38, borderRadius: 10, background: /^#[0-9a-f]{6}$/i.test(s.color_primari || '') ? s.color_primari : '#ccc', border: '1px solid var(--line)', flexShrink: 0 }} />
                <input value={s.color_primari || ''} onChange={set('color_primari')} placeholder="#881719" style={{ flex: 1, minWidth: 0, padding: '.55rem .7rem', border: '1px solid var(--line)', borderRadius: 10, fontFamily: 'monospace' }} />
                <button type="button" className="btn sm secondary" onClick={() => setS({ ...s, color_primari: '#881719' })}>Bordeus del logo</button>
              </div>
            </div>
            <h4 className="mt" style={{ margin: '0 0 .4rem' }}>Correus</h4>
            <p className="tiny muted">Els correus porten el logo i el nom de la colla sobre el color principal, el botó del mateix color i, al peu, el text d'aquí sota, la web i l'enllaç a les preferències d'avisos.</p>
            <Textarea label="Peu dels correus" value={s.correu_peu || ''} onChange={set('correu_peu')} placeholder="Castellers de Castellar · Local de la colla, c/ … · No responguis a aquest correu" rows={2} />
            <h4 className="mt" style={{ margin: '0 0 .4rem' }}>Colors dels tipus d'activitat</h4>
            <div className="grid2">
              {Object.entries(TIPUS).map(([k, t]) => { const v = (s.colors_tipus || {})[k] || TIPUS_DEFECTE[k]; const ok = /^#[0-9a-f]{6}$/i.test(v); return (
                <div className="field" key={k}>
                  <label>{t.label}</label>
                  <div className="row" style={{ flexWrap: 'nowrap' }}>
                    <span style={{ width: 34, height: 34, borderRadius: 8, background: ok ? v : '#ccc', border: '1px solid var(--line)', flexShrink: 0 }} />
                    <input value={v} onChange={(e) => setS({ ...s, colors_tipus: { ...(s.colors_tipus || {}), [k]: e.target.value } })} style={{ flex: 1, minWidth: 0, padding: '.45rem .6rem', border: '1px solid var(--line)', borderRadius: 10, fontFamily: 'monospace' }} />
                    <button type="button" className="chip" title="Color de sèrie" onClick={() => setS({ ...s, colors_tipus: { ...(s.colors_tipus || {}), [k]: TIPUS_DEFECTE[k] } })}>↺</button>
                  </div>
                  <div className="paleta">{PALETA.map((c) => <button type="button" key={c} style={{ background: c }} className={v.toLowerCase() === c ? 'sel' : ''} onClick={() => setS({ ...s, colors_tipus: { ...(s.colors_tipus || {}), [k]: c } })} title={c} />)}</div>
                </div>); })}
            </div>
          </div>

          <div className="card">
            <h3>Web i xarxes socials</h3>
            <p className="tiny muted">Enllaços que surten al menú, a la pantalla d'entrada i al perfil. Deixa en blanc els que no feu servir.</p>
            <div className="grid2">
              <Input label="Web" value={s.web_url || ''} onChange={set('web_url')} placeholder="https://" />
              <Input label="Instagram" value={s.instagram_url || ''} onChange={set('instagram_url')} placeholder="https://instagram.com/…" />
              <Input label="X (Twitter)" value={s.x_url || ''} onChange={set('x_url')} placeholder="https://x.com/…" />
              <Input label="Facebook" value={s.facebook_url || ''} onChange={set('facebook_url')} placeholder="https://facebook.com/…" />
              <Input label="YouTube" value={s.youtube_url || ''} onChange={set('youtube_url')} placeholder="https://youtube.com/…" />
            </div>
          </div>

          <div className="save-bar"><span className="small muted">Els canvis de totes les seccions es desen junts.</span><button className="btn" onClick={save}>Desa la configuració</button></div>
        </div>
      )}

      {tab === 'rols' && rp && (
        <div className="stack">
          <div className="card tbl-wrap">
            <p className="small muted">Marca què pot fer cada rol. L'administració ho pot fer tot. Els canvis s'apliquen a tothom que tingui el rol, de seguida.</p>
            <table className="tbl perms">
              <thead><tr><th>Permís</th>{rp.rols.map((r) => <th key={r.id} className="center">{r.nom}{!r.fix && <button className="iconbtn tiny" style={{ color: 'var(--bad)' }} title="Elimina el rol" onClick={() => { if (confirm(`Eliminar el rol «${r.nom}»? Els seus membres passaran a Casteller/a.`)) setRp({ rols: rp.rols.filter((x) => x.id !== r.id), permisos: Object.fromEntries(Object.entries(rp.permisos).filter(([k]) => k !== r.id)) }); }}>✕</button>}</th>)}</tr></thead>
              <tbody>
                {(rolsData.data?.cataleg || []).map((perm) => (
                  <tr key={perm.id}>
                    <td><div><b>{perm.nom}</b></div><div className="tiny muted">{perm.desc}</div></td>
                    {rp.rols.map((r) => {
                      const on = r.id === 'admin' || (rp.permisos[r.id] || []).includes(perm.id);
                      return <td key={r.id} className="center"><input type="checkbox" checked={on} disabled={r.id === 'admin'} onChange={(e) => { const cur = new Set(rp.permisos[r.id] || []); e.target.checked ? cur.add(perm.id) : cur.delete(perm.id); setRp({ ...rp, permisos: { ...rp.permisos, [r.id]: [...cur] } }); }} style={{ width: 20, height: 20, accentColor: 'var(--primary)' }} /></td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="row mt">
              <button className="btn" onClick={async () => { try { const r = await api.put('/admin/rols', { rols: rp.rols, permisos: rp.permisos }); setRp({ rols: r.rols, permisos: r.permisos }); await refreshStatus(); toast('Rols i permisos desats'); } catch (e) { toast(e.message); } }}>Desa</button>
              <button className="btn secondary" onClick={() => setNouRol({ nom: '', copia: 'casteller' })}>+ Nou rol</button>
            </div>
          </div>
          <div className="card">
            <h3>Noms dels rols</h3>
            <div className="grid2">{rp.rols.map((r) => <Input key={r.id} label={r.id === 'admin' ? 'Administració' : r.fix ? `Rol de sèrie (${r.id})` : 'Rol propi'} value={r.nom} onChange={(e) => setRp({ ...rp, rols: rp.rols.map((x) => (x.id === r.id ? { ...x, nom: e.target.value } : x)) })} />)}</div>
            <div className="tiny muted">Pots canviar com es diuen (p. ex. «Tècnica» per «Equip tècnic»). Desa amb el botó de dalt.</div>
          </div>
          {nouRol && (
            <Modal title="Nou rol" onClose={() => setNouRol(null)}>
              <Input label="Nom del rol" value={nouRol.nom} onChange={(e) => setNouRol({ ...nouRol, nom: e.target.value })} placeholder="Cap de colla, Canalla, Músics…" autoFocus />
              <div className="field"><label>Comença amb els permisos de</label><select value={nouRol.copia} onChange={(e) => setNouRol({ ...nouRol, copia: e.target.value })}>{rp.rols.filter((r) => r.id !== 'admin').map((r) => <option key={r.id} value={r.id}>{r.nom}</option>)}</select></div>
              <button className="btn block" disabled={!nouRol.nom.trim()} onClick={() => { const id = nouRol.nom.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''); if (rp.rols.some((r) => r.id === id)) return toast('Ja hi ha un rol amb aquest nom'); setRp({ rols: [...rp.rols, { id, nom: nouRol.nom.trim(), fix: false }], permisos: { ...rp.permisos, [id]: [...(rp.permisos[nouRol.copia] || [])] } }); setNouRol(null); }}>Afegeix (recorda desar)</button>
            </Modal>
          )}
        </div>
      )}

      {tab === 'canals' && (
        <div className="stack">
          <div className="card">
            <h3>Estat dels canals</h3>
            <div className="row mb"><Pill type={ch.email ? 'ok' : 'bad'}>Correu {ch.email ? 'actiu' : 'no configurat'}</Pill><Pill type={ch.push ? 'ok' : 'bad'}>Push {ch.push ? 'actiu' : 'no configurat'}</Pill><Pill type={ch.whatsapp ? 'ok' : 'bad'}>WhatsApp {ch.whatsapp ? 'actiu' : 'no configurat'}</Pill></div>
            <p className="small">Els canals es configuren amb variables d'entorn al servidor (fitxer <code className="inline">.env</code>). Quan un canal no està configurat, els avisos es queden a la safata de l'app i al registre.</p>
            <h3 className="mt">Correu electrònic (SMTP)</h3>
            <p className="small">Omple <code className="inline">SMTP_HOST</code>, <code className="inline">SMTP_PORT</code>, <code className="inline">SMTP_USER</code>, <code className="inline">SMTP_PASS</code> i <code className="inline">MAIL_FROM</code>. Funciona amb Gmail (contrasenya d'aplicació), Brevo, Mailgun, el correu de l'hosting…</p>
            <h3 className="mt">Notificacions push</h3>
            <p className="small">Genera un parell de claus amb <code className="inline">npx web-push generate-vapid-keys</code> i posa-les a <code className="inline">VAPID_PUBLIC_KEY</code> i <code className="inline">VAPID_PRIVATE_KEY</code>. Cal que l'app se serveixi per HTTPS. A l'iPhone, els membres han d'afegir l'app a la pantalla d'inici.</p>
            <h3 className="mt">WhatsApp</h3>
            <p className="small">Cal un compte de WhatsApp Business a Meta (Cloud API): posa <code className="inline">WHATSAPP_TOKEN</code> i <code className="inline">WHATSAPP_PHONE_NUMBER_ID</code>. Per enviar avisos sense que el membre hagi escrit abans, Meta exigeix una plantilla aprovada: indica-la a <code className="inline">WHATSAPP_TEMPLATE</code> (amb dos paràmetres: títol i text).</p>
            <h3 className="mt">Recordatoris automàtics</h3>
            <p className="small">Cada dia, a l'hora de <code className="inline">REMINDER_HOUR</code>, s'avisa de les activitats de l'endemà a qui no ha dit que no ve, i 24h abans del termini de confirmació a qui encara no ha respost.</p>
            <button className="btn sm secondary" onClick={runReminders}>Executa ara els recordatoris</button>
          </div>
        </div>
      )}

      {tab === 'plantilles' && (
        <div className="card">
          <p className="small muted">Quan crees un castell en una activitat, es fa servir la plantilla del mateix nom; si no n'hi ha, es genera automàticament. Pots afegir-ne de noves (p. ex. 4d9f, 3d9f, 7d7).</p>
          <div className="row mb"><input value={newTpl} onChange={(e) => setNewTpl(e.target.value)} placeholder="3d8" style={{ padding: '.5rem', border: '1px solid var(--line)', borderRadius: 10 }} /><button className="btn sm" onClick={addTpl} disabled={!newTpl.trim()}>Genera la plantilla</button></div>
          <div className="list">{(tpl.data || []).map((t) => <div key={t.id} className="list-item"><div className="grow"><b>{t.nom}</b> <span className="muted small">{t.descripcio} · {t.n_posicions} posicions</span></div>{!t.builtin && <button className="btn sm ghost" onClick={async () => { await api.del(`/admin/plantilles/${t.id}`); tpl.reload(); }}>✕</button>}</div>)}</div>
        </div>
      )}

      {tab === 'canvis' && (
        <div className="stack">
          <div className="card">
            <h3>Rols dels quals es registren els canvis</h3>
            <p className="small muted">Cada cop que algú amb un d'aquests rols fa un canvi (respon l'assistència, confirma l'arribada, col·loca algú a una pinya, edita una activitat…) queda anotat aquí amb qui, quan i què. Sense cap rol marcat es registra tothom.</p>
            {s && <div className="row">{(rolsData.data?.rols || []).map((r) => { const on = (s.auditoria_rols || []).includes(r.id); return <button key={r.id} className={`chip ${on ? 'active' : ''}`} onClick={() => setS({ ...s, auditoria_rols: on ? (s.auditoria_rols || []).filter((x) => x !== r.id) : [...(s.auditoria_rols || []), r.id] })}>{r.nom}</button>; })}
              <span className="small muted">{!(s?.auditoria_rols || []).length ? 'tothom' : ''}</span>
              <button className="btn sm" onClick={async () => { try { const r = await api.put('/admin/settings', { auditoria_rols: s.auditoria_rols || [] }); setS(r.settings); toast('Desat'); } catch (e) { toast(e.message); } }}>Desa</button></div>}
          </div>
          <div className="card tbl-wrap">
            <div className="row mb">
              <input placeholder="Cerca per nom, acció o activitat…" value={cq} onChange={(e) => setCq(e.target.value)} style={{ flex: 1, minWidth: 180, padding: '.5rem', border: '1px solid var(--line)', borderRadius: 10 }} />
              <select value={cRol} onChange={(e) => setCRol(e.target.value)} style={{ padding: '.5rem', border: '1px solid var(--line)', borderRadius: 10 }}><option value="">Tots els rols</option>{(rolsData.data?.rols || []).map((r) => <option key={r.id} value={r.id}>{r.nom}</option>)}</select>
              <button className="btn sm ghost" onClick={() => canvis.reload()}>Actualitza</button>
            </div>
            {canvis.loading && <Spinner />}
            {canvis.data && (() => {
              const q = cq.toLowerCase();
              const rows = canvis.data.filter((r) => (!cRol || r.rol === cRol) && (!q || `${r.nom} ${r.accio} ${r.detall} ${r.event_titol} ${r.target_nom} ${r.suplantat_per}`.toLowerCase().includes(q)));
              return <table className="tbl"><thead><tr><th>Quan</th><th>Qui</th><th>Què</th><th>Activitat</th></tr></thead><tbody>
                {rows.map((r) => <tr key={r.id}>
                  <td className="tiny" style={{ whiteSpace: 'nowrap' }}>{fmtQuan(r.ts)}</td>
                  <td><b>{r.nom}</b> <span className="tiny muted">{nomRol(rolsData.data?.rols, r.rol)}</span>{r.suplantat_per && <div className="tiny" style={{ color: 'var(--warn)' }}>vist per {r.suplantat_per}</div>}</td>
                  <td>{r.accio}{r.target_nom && <> · <b>{r.target_nom}</b></>}{r.detall && <div className="tiny muted">{r.detall}</div>}</td>
                  <td className="small">{r.event_titol && <>{r.event_titol}<div className="tiny muted">{fmtShort(r.event_data)}</div></>}</td>
                </tr>)}
                {rows.length === 0 && <tr><td colSpan="4" className="empty">{canvis.data.length ? 'Cap entrada coincideix.' : 'Encara no hi ha cap canvi registrat.'}</td></tr>}
              </tbody></table>;
            })()}
            <div className="tiny muted mt">Es mostren les últimes 500 entrades.</div>
          </div>
        </div>
      )}

      {tab === 'registre' && (
        <div className="card tbl-wrap">
          {log.loading && <Spinner />}
          {log.data && <table className="tbl"><thead><tr><th>Quan</th><th>A qui</th><th>Canal</th><th>Títol</th><th>Estat</th></tr></thead><tbody>
            {log.data.map((r) => <tr key={r.id}><td className="tiny">{r.created_at}</td><td>{r.nom} {r.cognoms}</td><td>{r.canal}</td><td>{r.titol}</td><td><Pill type={r.estat === 'enviat' ? 'ok' : r.estat === 'error' ? 'bad' : ''}>{r.estat}</Pill>{r.error && <div className="tiny muted">{r.error}</div>}</td></tr>)}
            {log.data.length === 0 && <tr><td colSpan="5" className="empty">Encara no s'ha enviat res.</td></tr>}
          </tbody></table>}
        </div>
      )}
    </div>
  );
}
