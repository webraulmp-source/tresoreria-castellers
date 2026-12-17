import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, fmtDateTime, TIPUS, fmtLong, cap } from '../api.js';
import { DateBox } from '../components/EventCard.jsx';
import { useAuth } from '../App.jsx';
import { Spinner, Alert, useLoad, Switch, Tabs, useToast } from '../components/ui.jsx';

/** Només rutes internes de l'app (mai «javascript:», ni enllaços a altres webs) */
const rutaSegura = (u) => (typeof u === 'string' && /^\/(?![/\\])[^\s]*$/.test(u) ? u : null);

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

export default function NotificationsPage() {
  const { user, setPendents } = useAuth();
  const toast = useToast();
  const [tab, setTab] = useState('safata');
  const inbox = useLoad(() => api.get('/notificacions'));
  const prefs = useLoad(() => api.get(`/membres/${user.id}/notificacions`));
  const links = useLoad(() => api.get('/cal/links'));
  const [pushState, setPushState] = useState('unknown');

  useEffect(() => { if (tab === 'safata' && inbox.data?.pendents) api.post('/notificacions/llegides').then(() => setPendents(0)); }, [tab, inbox.data]);
  useEffect(() => {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) return setPushState('unsupported');
    navigator.serviceWorker.getRegistration().then((reg) => reg?.pushManager.getSubscription()).then((s) => setPushState(s ? 'on' : Notification.permission === 'denied' ? 'denied' : 'off')).catch(() => setPushState('off'));
  }, []);

  const savePrefs = async (p) => { try { const r = await api.put(`/membres/${user.id}/notificacions`, p); prefs.setData((d) => ({ ...d, prefs: r.prefs })); } catch (e) { toast(e.message); } };
  const enablePush = async () => {
    try {
      const { publicKey, enabled } = await api.get('/notificacions/push/key');
      if (!enabled) return toast('El servidor no té configurades les claus push (VAPID)');
      const reg = await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') { setPushState('denied'); return toast('Has denegat el permís de notificacions'); }
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(publicKey) });
      await api.post('/notificacions/push/subscribe', { subscription: sub.toJSON() });
      setPushState('on'); prefs.reload(); toast('Notificacions push activades en aquest dispositiu');
    } catch (e) { toast(`No s'han pogut activar: ${e.message}`); }
  };
  const disablePush = async () => {
    const reg = await navigator.serviceWorker.getRegistration(); const s = await reg?.pushManager.getSubscription();
    if (s) { await api.post('/notificacions/push/unsubscribe', { endpoint: s.endpoint }); await s.unsubscribe(); }
    setPushState('off'); toast('Push desactivat en aquest dispositiu');
  };
  const test = async () => { try { const r = await api.post('/notificacions/prova'); toast(`Prova enviada (correu ${r.email}, push ${r.push}, WhatsApp ${r.whatsapp})`); inbox.reload(); } catch (e) { toast(e.message); } };
  const copy = (t) => navigator.clipboard?.writeText(t).then(() => toast('Enllaç copiat')).catch(() => prompt('Copia l\'enllaç:', t));

  const isIos = /iPhone|iPad|iPod/.test(navigator.userAgent);
  const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const p = prefs.data;

  return (
    <div className="stack" style={{ maxWidth: 720 }}>
      <h1>Notificacions i calendari</h1>
      <Tabs tabs={[['safata', `Safata${inbox.data?.pendents ? ` (${inbox.data.pendents})` : ''}`], ['prefs', 'Preferències'], ['cal', 'Sincronitzar calendari']]} value={tab} onChange={setTab} />

      {tab === 'safata' && (
        <div className="card list">
          {inbox.loading && <Spinner />}
          {(inbox.data?.notificacions || []).length === 0 && !inbox.loading && <div className="empty">Encara no tens cap notificació.</div>}
          {(inbox.data?.notificacions || []).map((n) => {
            const e = n.event; const t = e?.tipus ? (TIPUS[e.tipus] || TIPUS.altres) : null;
            return (
              <Link key={n.id} to={rutaSegura(n.url) || (e ? `/esdeveniments/${e.id}` : '/')} className={`notif ${n.llegit ? '' : 'unread'}`}>
                {e?.data ? <DateBox date={e.data} /> : <span className="avatar">🔔</span>}
                <div className="body">
                  {e && (t || e.titol) && <div className="ev-line">{t && <><span className="typedot" style={{ background: t.color }} /><span className="tipus" style={{ color: t.color }}>{t.label}</span></>}{e.titol && <span>· <b>{e.titol}</b></span>}</div>}
                  {e?.data && <div className="quan muted">{cap(fmtLong(e.data))}{e.hora_inici ? ` · ${e.hora_inici}` : ''}{e.lloc ? ` · ${e.lloc}` : ''}</div>}
                  <div className="titol">{n.titol}</div>
                  <div className="cos">{n.cos}</div>
                </div>
                <div className="when">{fmtDateTime(n.created_at)}</div>
              </Link>
            );
          })}
        </div>
      )}

      {tab === 'prefs' && p && (
        <>
          <div className="card">
            <h3>Canals</h3>
            <Switch label="Dins l'aplicació" desc="Sempre actiu: ho veuràs a la safata" checked onChange={() => {}} />
            <Switch label="Correu electrònic" desc={p.email ? `A ${p.email}${!p.channels.email ? ' · el servidor encara no té el correu configurat' : ''}` : 'Afegeix un correu al teu perfil'} checked={p.prefs.canals.email} onChange={(v) => savePrefs({ canals: { email: v } })} />
            <Switch label="Notificacions push" desc={pushState === 'on' ? 'Actives en aquest dispositiu' : pushState === 'unsupported' ? 'El navegador no ho permet' : 'Al mòbil o a l\'ordinador, com les d\'una app'} checked={p.prefs.canals.push} onChange={(v) => savePrefs({ canals: { push: v } })} />
            <Switch label="WhatsApp" desc={p.telefon ? `Al ${p.telefon}${!p.channels.whatsapp ? ' · el servidor encara no té WhatsApp configurat' : ''}` : 'Afegeix el telèfon al teu perfil'} checked={p.prefs.canals.whatsapp} onChange={(v) => savePrefs({ canals: { whatsapp: v } })} />
          </div>
          <div className="card">
            <h3>Push en aquest dispositiu</h3>
            {pushState === 'unsupported' && <Alert type="warn">Aquest navegador no permet notificacions push.{isIos && !standalone && <> A l'iPhone cal <b>afegir l'app a la pantalla d'inici</b> (botó Compartir → «Afegeix a la pantalla d'inici») i obrir-la des d'allà.</>}</Alert>}
            {pushState === 'denied' && <Alert type="warn">Has bloquejat les notificacions en aquest navegador. Permet-les des de la configuració del lloc web.</Alert>}
            {!p.channels.push && <Alert type="info">L'administrador encara no ha configurat les claus push al servidor.{user.rol === 'admin' && p.channels.push_motiu ? <> Motiu: <b>{p.channels.push_motiu}</b></> : null}</Alert>}
            <div className="row">
              {pushState === 'on' ? <button className="btn sm ghost" onClick={disablePush}>Desactiva en aquest dispositiu</button> : <button className="btn sm" onClick={enablePush} disabled={pushState === 'unsupported'}>Activa les notificacions push</button>}
              <button className="btn sm secondary" onClick={test}>Envia'm una prova</button>
            </div>
            {p.pushSubscriptions?.length > 0 && <div className="tiny muted mt">Dispositius subscrits: {p.pushSubscriptions.length}</div>}
          </div>
          <div className="card">
            <h3>Què vols rebre?</h3>
            {Object.entries(p.tipus).map(([k, l]) => <Switch key={k} label={l} checked={p.prefs.tipus[k]} onChange={(v) => savePrefs({ tipus: { [k]: v } })} />)}
          </div>
        </>
      )}

      {tab === 'cal' && (
        <>
          <div className="card">
            <h3>El teu calendari personal de la colla</h3>
            <p className="small muted">Subscriu-te des del mòbil o l'ordinador i tindràs tots els assaigs i actuacions al teu calendari, actualitzats automàticament. Cada activitat inclou la teva resposta i la teva posició a la pinya.</p>
            {links.data && (
              <div className="stack">
                <div><b>📱 iPhone / iPad / Mac (Calendari d'Apple)</b><div className="small">Toca l'enllaç i accepta «Subscriu-te»:</div><a className="btn sm secondary mt" href={links.data.webcal}>Subscriu-te al calendari</a></div>
                <div><b>📆 Google Calendar</b><div className="small">Des de l'ordinador: obre l'enllaç i confirma «Afegeix». Al mòbil, després apareixerà a l'app de Google Calendar (activa'l a Configuració → el teu calendari).</div><a className="btn sm secondary mt" href={links.data.google} target="_blank" rel="noreferrer">Afegeix a Google Calendar</a></div>
                <div><b>🪟 Outlook</b><a className="btn sm secondary mt" href={links.data.outlook} target="_blank" rel="noreferrer" style={{ marginLeft: 8 }}>Afegeix a Outlook</a></div>
                <div><b>🔗 Qualsevol altra app</b><div className="small">Afegeix un calendari «per URL» amb aquest enllaç:</div><div className="row mt"><code className="inline grow">{links.data.ics}</code><button className="btn sm ghost" onClick={() => copy(links.data.ics)}>Copia</button></div></div>
                <div className="tiny muted">Aquest enllaç és personal: no el comparteixis. <a href="#" onClick={async (e) => { e.preventDefault(); if (confirm('Generar un enllaç nou? Els calendaris subscrits amb l\'antic deixaran de funcionar.')) { await api.post('/cal/links/regenera'); links.reload(); } }}>Genera'n un de nou</a></div>
              </div>
            )}
          </div>
          <div className="card">
            <h3>Instal·la l'app al mòbil</h3>
            <p className="small">Per tenir-la com una app i rebre notificacions push:</p>
            <ul className="small" style={{ paddingLeft: '1.2rem', margin: 0 }}>
              <li><b>iPhone:</b> obre aquesta web amb Safari → botó Compartir → «Afegeix a la pantalla d'inici».</li>
              <li><b>Android:</b> obre amb Chrome → menú ⋮ → «Instal·la l'aplicació» (o «Afegeix a la pantalla d'inici»).</li>
            </ul>
          </div>
        </>
      )}
    </div>
  );
}
