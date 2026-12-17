import React, { createContext, lazy as reactLazy, Suspense, useContext, useEffect, useState } from 'react';
import { Routes, Route, Navigate, NavLink, useLocation, Link, Outlet } from 'react-router-dom';
import { api, aplicaColorsTipus } from './api.js';
import { Icons, Spinner, ToastProvider, SocialLinks } from './components/ui.jsx';
import { LoginPage, SetupPage, InvitePage, ForgotPage, ResetPage } from './pages/Auth.jsx';
import Dashboard from './pages/Dashboard.jsx';
// Les pàgines es carreguen quan s'obren: la pantalla inicial només baixa el codi de l'inici.
// Si després d'un desplegament el fitxer d'una pàgina ja no existeix (l'app estava oberta), es recarrega un cop.
const lazy = (carrega) => reactLazy(() => carrega().then((m) => { try { sessionStorage.removeItem('recarrega_pagina'); } catch {} return m; }).catch((e) => {
  let ja = false; try { ja = !!sessionStorage.getItem('recarrega_pagina'); sessionStorage.setItem('recarrega_pagina', '1'); } catch {}
  if (!ja) { window.location.reload(); return new Promise(() => {}); }
  throw e;
}));
/** Després de pintar l'inici, es baixen en segon pla les pàgines més habituals perquè s'obrin a l'instant */
const precarregaPagines = () => { for (const f of [() => import('./pages/Calendar.jsx'), () => import('./pages/Event.jsx'), () => import('./pages/Notifications.jsx'), () => import('./pages/Member.jsx')]) f().catch(() => {}); };
const CalendarPage = lazy(() => import('./pages/Calendar.jsx'));
const EventPage = lazy(() => import('./pages/Event.jsx'));
const EventForm = lazy(() => import('./pages/EventForm.jsx'));
const PinyaPage = lazy(() => import('./pages/Pinya.jsx'));
const MembersPage = lazy(() => import('./pages/Members.jsx'));
const MemberPage = lazy(() => import('./pages/Member.jsx'));
const NotificationsPage = lazy(() => import('./pages/Notifications.jsx'));
const AnaliticaPage = lazy(() => import('./pages/Analitica.jsx'));
const SettingsPage = lazy(() => import('./pages/Settings.jsx'));
const RegistresPage = lazy(() => import('./pages/Settings.jsx').then((m) => ({ default: m.RegistresPage })));
const MessagePage = lazy(() => import('./pages/Message.jsx'));
const TemplatesPage = lazy(() => import('./pages/Templates.jsx').then((m) => ({ default: m.TemplatesPage })));
const TemplateEditorPage = lazy(() => import('./pages/Templates.jsx').then((m) => ({ default: m.TemplateEditorPage })));
const OficialsPage = lazy(() => import('./pages/Oficials.jsx'));
const SuggerimentsPage = lazy(() => import('./pages/Suggeriments.jsx'));
const PatrocinadorsPage = lazy(() => import('./pages/Patrocinadors.jsx'));
const AjudaPage = lazy(() => import('./pages/Ajuda.jsx'));
const GrupsPage = lazy(() => import('./pages/Grups.jsx'));
const TroncsPage = lazy(() => import('./pages/Troncs.jsx'));

const AuthCtx = createContext(null);
export const useAuth = () => useContext(AuthCtx);
/** L'usuari té el permís? L'administració els té tots. Els permisos es configuren a Configuració → Rols i permisos. */
export const can = (u, perm) => !!u && (u.rol === 'admin' || (u.permisos || []).includes(perm));
export const canManageMembers = (u) => can(u, 'gestionar_membres');
export const canManageEvents = (u) => can(u, 'gestionar_activitats');
export const canManagePinyes = (u) => can(u, 'gestionar_pinyes');
export const canSend = (u) => can(u, 'enviar_missatges');
export const canSeeStats = (u) => can(u, 'veure_estadistiques');
/** Directori de membres: amb el permís, o perquè gestiona coses que el necessiten */
export const canSeeMembers = (u) => ['veure_membres', 'gestionar_membres', 'gestionar_pinyes', 'gestionar_activitats', 'enviar_missatges', 'assignar_posicions'].some((p) => can(u, p));
export const isStaff = (u) => canManageEvents(u) || canManagePinyes(u) || canManageMembers(u);

export default function App() {
  const [user, setUser] = useState(undefined);
  const [status, setStatus] = useState(null);
  const [pendents, setPendents] = useState(0);
  const [tema, setTemaState] = useState(() => { try { return localStorage.getItem('tema') || 'auto'; } catch { return 'auto'; } });
  const setTema = (t) => { setTemaState(t); try { localStorage.setItem('tema', t); } catch {} };
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => { const fosc = tema === 'fosc' || (tema === 'auto' && mq.matches); document.documentElement.setAttribute('data-theme', fosc ? 'dark' : 'light'); document.querySelector('meta[name=theme-color]')?.setAttribute('content', fosc ? '#1c1a19' : (status?.color || '#881719')); };
    apply(); mq.addEventListener('change', apply); return () => mq.removeEventListener('change', apply);
  }, [tema, status]);

  const refreshStatus = () => api.get('/auth/status').then(setStatus).catch(() => setStatus({}));
  useEffect(() => {
    refreshStatus();
    api.get('/auth/me').then((r) => setUser(r.user)).catch(() => setUser(null));
  }, []);
  useEffect(() => {
    if (status?.color) document.documentElement.style.setProperty('--primary', status.color);
    aplicaColorsTipus(status?.colors_tipus);
    if (status?.colla) document.title = status.colla;
  }, [status]);
  useEffect(() => {
    if (!user) return undefined;
    const t = setTimeout(() => (window.requestIdleCallback || ((f) => f()))(precarregaPagines), 1500);
    return () => clearTimeout(t);
  }, [!!user]);
  useEffect(() => {
    if (!user) return;
    const load = () => api.get('/notificacions').then((r) => setPendents(r.pendents)).catch(() => {});
    load();
    const t = setInterval(load, 60 * 1000);
    return () => clearInterval(t);
  }, [user]);

  const ctx = { user, setUser, status, refreshStatus, pendents, setPendents, tema, setTema, logout: async () => { await api.post('/auth/logout'); setUser(null); },
    veureComA: async (id) => { const r = await api.post(`/auth/suplanta/${id}`); setUser(r.user); },
    tornarASerJo: async () => { const r = await api.post('/auth/suplanta/fi'); setUser(r.user); } };

  if (user === undefined || status === null) return <Spinner />;

  return (
    <AuthCtx.Provider value={ctx}>
      <ToastProvider>
        <Routes>
          <Route path="/invitacio/:token" element={<InvitePage />} />
          <Route path="/recupera/:token" element={<ResetPage />} />
          <Route path="/recupera" element={<ForgotPage />} />
          {status.needsSetup && !user && <Route path="*" element={<SetupPage />} />}
          {!user && <Route path="*" element={<LoginPage />} />}
          {user && (
            <Route element={<Layout />}>
              <Route path="/" element={<Dashboard />} />
              <Route path="/calendari" element={<CalendarPage />} />
              <Route path="/esdeveniments/nou" element={<EventForm />} />
              <Route path="/esdeveniments/:id" element={<EventPage />} />
              <Route path="/esdeveniments/:id/edita" element={<EventForm />} />
              <Route path="/esdeveniments/:id/pinyes/:cid" element={<PinyaPage />} />
              <Route path="/membres" element={<MembersPage />} />
              <Route path="/membres/nou" element={<MemberPage />} />
              <Route path="/membres/:id" element={<MemberPage />} />
              <Route path="/perfil" element={<MemberPage self />} />
              <Route path="/notificacions" element={<NotificationsPage />} />
              <Route path="/analitica" element={<AnaliticaPage />} />
              <Route path="/assistencia" element={<Navigate to="/analitica" replace />} />
              <Route path="/missatge" element={<MessagePage />} />
              <Route path="/configuracio" element={<SettingsPage />} />
              <Route path="/registres" element={<RegistresPage />} />
              <Route path="/plantilles" element={<TemplatesPage />} />
              <Route path="/plantilles/:id" element={<TemplateEditorPage />} />
              <Route path="/castells-objectiu" element={<OficialsPage />} />
              <Route path="/suggeriments" element={<SuggerimentsPage />} />
              <Route path="/patrocinadors" element={<PatrocinadorsPage />} />
              <Route path="/ajuda" element={<AjudaPage />} />
              <Route path="/menu" element={<MenuPage />} />
              <Route path="/castells-oficials" element={<Navigate to="/castells-objectiu" replace />} />
              <Route path="/grups" element={<GrupsPage />} />
              <Route path="/troncs" element={<TroncsPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          )}
        </Routes>
      </ToastProvider>
    </AuthCtx.Provider>
  );
}

/** Menú per seccions (lateral a l'ordinador, «Més» al mòbil): el que veu tothom, la colla, la tècnica i l'administració */
function menuSeccions(user) {
  return [
    ['', [
      ['/', 'Inici', Icons.home],
      ['/calendari', 'Calendari', Icons.calendar],
      ['/notificacions', 'Notificacions', Icons.bell],
      ...(canSeeMembers(user) ? [['/membres', 'Membres', Icons.people]] : []),
      ['/perfil', 'El meu perfil', Icons.user],
      ['/suggeriments', 'Suggeriments', Icons.chat],
      ['/ajuda', 'Ajuda', Icons.help],
    ]],
    ['Gestió de la colla', [
      ...(canSeeStats(user) ? [['/analitica', 'Analítica', Icons.chart]] : []),
      ...(canSend(user) ? [['/missatge', 'Enviar missatge', Icons.send], ['/grups', 'Grups d\'avisos', Icons.people]] : []),
      ...(can(user, 'gestionar_patrocinadors') ? [['/patrocinadors', 'Patrocinadors', Icons.star]] : []),
    ]],
    ['Tècnica', [
      ...(canManagePinyes(user) ? [['/troncs', 'Catàleg de troncs', Icons.pinya], ['/plantilles', 'Plantilles', Icons.pinya], ['/castells-objectiu', 'Castells objectiu', Icons.pinya]] : []),
    ]],
    ['Administració', [
      ...(user.rol === 'admin' ? [['/configuracio', 'Configuració', Icons.settings]] : []),
      ...(can(user, 'veure_registre') ? [['/registres', 'Registres', Icons.settings]] : []),
    ]],
  ].filter(([, items]) => items.length);
}

function Layout() {
  const { user, status, pendents, logout, tornarASerJo } = useAuth();
  const loc = useLocation();
  // Seccions del menú plegades (es recorda al dispositiu)
  const [plegades, setPlegades] = useState(() => { try { return new Set(JSON.parse(localStorage.getItem('menu_plegat') || '[]')); } catch { return new Set(); } });
  const plega = (t) => { const s = new Set(plegades); s.has(t) ? s.delete(t) : s.add(t); setPlegades(s); try { localStorage.setItem('menu_plegat', JSON.stringify([...s])); } catch {} };
  useEffect(() => { window.scrollTo(0, 0); }, [loc.pathname]);
  // Barra inferior del mòbil: el més habitual i «Més», que obre el menú sencer (el mateix que el lateral)
  const nav = [
    ['/', 'Inici', Icons.home],
    ['/calendari', 'Calendari', Icons.calendar],
    ['/notificacions', 'Avisos', Icons.bell],
    canSeeMembers(user) ? ['/membres', 'Membres', Icons.people] : ['/perfil', 'Perfil', Icons.user],
  ];
  const aLaBarra = (path) => nav.some(([to]) => (to === '/' ? path === '/' : path === to || path.startsWith(`${to}/`)));
  const seccions = menuSeccions(user);
  return (
    <div className="app">
      <nav className="sidenav">
        <div className="brand"><img src="/logo-small.png" alt="" /><span>{status.colla}</span></div>
        {seccions.map(([titol, items]) => (
          <div key={titol || 'general'} className={`sec ${titol && plegades.has(titol) ? 'plegada' : ''}`}>
            {titol && <button type="button" className="sec-title" onClick={() => plega(titol)} aria-expanded={!plegades.has(titol)}>{titol}<span className="chev">{plegades.has(titol) ? '▸' : '▾'}</span></button>}
            {!(titol && plegades.has(titol)) && items.map(([to, l, ic]) => <NavLink key={to} to={to} end={to === '/'}>{ic}<span>{l}</span>{to === '/notificacions' && pendents > 0 && <span className="pill warn" style={{ marginLeft: 'auto' }}>{pendents}</span>}</NavLink>)}
          </div>
        ))}
        <div className="spacer" />
        <SocialLinks links={status.links} />
        <a href="#" onClick={(e) => { e.preventDefault(); logout(); }}>{Icons.logout}<span>Surt</span></a>
      </nav>
      <div className="grow" style={{ minWidth: 0 }}>
        {user.suplantat_per && (
          <div className="suplanta-bar">
            <span>👁 Estàs veient l'app com a <b>{user.nom} {user.cognoms}</b> · només lectura: no es pot canviar res</span>
            <button className="btn sm" onClick={tornarASerJo}>Torna a ser {user.suplantat_per.nom.split(' ')[0]}</button>
          </div>
        )}
        <header className="topbar">
          <Link to="/" className="brand"><img src="/logo-small.png" alt="" /><span>{status.colla}</span></Link>
          <Link to="/notificacions" className="iconbtn" aria-label="Notificacions">{Icons.bell}{pendents > 0 && <span className="badge">{pendents}</span>}</Link>
          {user.rol === 'admin' && <Link to="/configuracio" className="iconbtn" aria-label="Configuració">{Icons.settings}</Link>}
          <button className="iconbtn" onClick={logout} aria-label="Surt">{Icons.logout}</button>
        </header>
        <main className="main"><Suspense fallback={<Spinner />}><Outlet /></Suspense></main>
      </div>
      <nav className="bottomnav">
        {nav.map(([to, l, ic]) => <NavLink key={to} to={to} end={to === '/'}>{ic}<span>{l}</span>{to === '/notificacions' && pendents > 0 && <span className="badge">{pendents}</span>}</NavLink>)}
        <Link to="/menu" className={!aLaBarra(loc.pathname) ? 'active' : ''}>{Icons.menu}<span>Més</span></Link>
      </nav>
    </div>
  );
}

/** Menú sencer per al mòbil (botó «Més»): totes les opcions del menú lateral, la xarxa de la colla i sortir */
function MenuPage() {
  const { user, status, pendents, logout } = useAuth();
  return (
    <div className="stack menu-mobil">
      <Link to="/perfil" className="card menu-perfil">
        <span className="avatar">{(user.nom || '?')[0]}</span>
        <div className="grow"><b>{user.nom} {user.cognoms}</b><div className="small muted">El meu perfil</div></div>
        <span className="muted">›</span>
      </Link>
      {menuSeccions(user).map(([titol, items]) => (
        <div key={titol || 'general'} className="card menu-sec">
          {titol && <div className="menu-sec-titol">{titol}</div>}
          {items.filter(([to]) => to !== '/perfil').map(([to, l, ic]) => (
            <NavLink key={to} to={to} end={to === '/'} className="menu-item">{ic}<span className="grow">{l}</span>{to === '/notificacions' && pendents > 0 && <span className="pill warn">{pendents}</span>}<span className="muted">›</span></NavLink>
          ))}
        </div>
      ))}
      {status.links && Object.keys(status.links).length > 0 && <div className="card"><SocialLinks links={status.links} /></div>}
      <button className="btn secondary block" onClick={logout}>Surt</button>
    </div>
  );
}
