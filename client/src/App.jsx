import React, { createContext, useContext, useEffect, useState } from 'react';
import { Routes, Route, Navigate, NavLink, useLocation, Link, Outlet } from 'react-router-dom';
import { api } from './api.js';
import { Icons, Spinner, ToastProvider, SocialLinks } from './components/ui.jsx';
import { LoginPage, SetupPage, InvitePage, ForgotPage, ResetPage } from './pages/Auth.jsx';
import Dashboard from './pages/Dashboard.jsx';
import CalendarPage from './pages/Calendar.jsx';
import EventPage from './pages/Event.jsx';
import EventForm from './pages/EventForm.jsx';
import PinyaPage from './pages/Pinya.jsx';
import MembersPage from './pages/Members.jsx';
import MemberPage from './pages/Member.jsx';
import NotificationsPage from './pages/Notifications.jsx';
import AttendancePage from './pages/Attendance.jsx';
import SettingsPage from './pages/Settings.jsx';
import MessagePage from './pages/Message.jsx';
import { TemplatesPage, TemplateEditorPage } from './pages/Templates.jsx';
import OficialsPage from './pages/Oficials.jsx';
import GrupsPage from './pages/Grups.jsx';

const AuthCtx = createContext(null);
export const useAuth = () => useContext(AuthCtx);
export const isStaff = (u) => u && ['admin', 'junta', 'tecnica'].includes(u.rol);
export const canManageMembers = (u) => u && ['admin', 'junta'].includes(u.rol);
export const canManagePinyes = (u) => u && ['admin', 'tecnica'].includes(u.rol);

export default function App() {
  const [user, setUser] = useState(undefined);
  const [status, setStatus] = useState(null);
  const [pendents, setPendents] = useState(0);

  const refreshStatus = () => api.get('/auth/status').then(setStatus).catch(() => setStatus({}));
  useEffect(() => {
    refreshStatus();
    api.get('/auth/me').then((r) => setUser(r.user)).catch(() => setUser(null));
  }, []);
  useEffect(() => {
    if (status?.color) document.documentElement.style.setProperty('--primary', status.color);
    if (status?.colla) document.title = status.colla;
  }, [status]);
  useEffect(() => {
    if (!user) return;
    const load = () => api.get('/notificacions').then((r) => setPendents(r.pendents)).catch(() => {});
    load();
    const t = setInterval(load, 60 * 1000);
    return () => clearInterval(t);
  }, [user]);

  const ctx = { user, setUser, status, refreshStatus, pendents, setPendents, logout: async () => { await api.post('/auth/logout'); setUser(null); } };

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
              <Route path="/assistencia" element={<AttendancePage />} />
              <Route path="/missatge" element={<MessagePage />} />
              <Route path="/configuracio" element={<SettingsPage />} />
              <Route path="/plantilles" element={<TemplatesPage />} />
              <Route path="/plantilles/:id" element={<TemplateEditorPage />} />
              <Route path="/castells-oficials" element={<OficialsPage />} />
              <Route path="/grups" element={<GrupsPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          )}
        </Routes>
      </ToastProvider>
    </AuthCtx.Provider>
  );
}

function Layout() {
  const { user, status, pendents, logout } = useAuth();
  const loc = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [loc.pathname]);
  const nav = [
    ['/', 'Inici', Icons.home],
    ['/calendari', 'Calendari', Icons.calendar],
    ['/notificacions', 'Avisos', Icons.bell],
    ['/membres', 'Membres', Icons.people],
    ['/perfil', 'Perfil', Icons.user],
  ];
  const side = [
    ['/', 'Inici', Icons.home],
    ['/calendari', 'Calendari', Icons.calendar],
    ['/membres', 'Membres', Icons.people],
    ...(isStaff(user) ? [['/assistencia', 'Assistència', Icons.chart], ['/missatge', 'Enviar missatge', Icons.send], ['/grups', 'Grups d\'avisos', Icons.people]] : []),
    ...(canManagePinyes(user) ? [['/plantilles', 'Plantilles', Icons.pinya], ['/castells-oficials', 'Castells oficials', Icons.pinya]] : []),
    ['/notificacions', 'Notificacions', Icons.bell],
    ['/perfil', 'El meu perfil', Icons.user],
    ...(user.rol === 'admin' ? [['/configuracio', 'Configuració', Icons.settings]] : []),
  ];
  return (
    <div className="app">
      <nav className="sidenav">
        <div className="brand"><img src="/logo-small.png" alt="" /><span>{status.colla}</span></div>
        {side.map(([to, l, ic]) => <NavLink key={to} to={to} end={to === '/'}>{ic}<span>{l}</span>{to === '/notificacions' && pendents > 0 && <span className="pill warn" style={{ marginLeft: 'auto' }}>{pendents}</span>}</NavLink>)}
        <div className="spacer" />
        <SocialLinks links={status.links} />
        <a href="#" onClick={(e) => { e.preventDefault(); logout(); }}>{Icons.logout}<span>Surt</span></a>
      </nav>
      <div className="grow" style={{ minWidth: 0 }}>
        <header className="topbar">
          <Link to="/" className="brand"><img src="/logo-small.png" alt="" /><span>{status.colla}</span></Link>
          <Link to="/notificacions" className="iconbtn" aria-label="Notificacions">{Icons.bell}{pendents > 0 && <span className="badge">{pendents}</span>}</Link>
          {user.rol === 'admin' && <Link to="/configuracio" className="iconbtn" aria-label="Configuració">{Icons.settings}</Link>}
          <button className="iconbtn" onClick={logout} aria-label="Surt">{Icons.logout}</button>
        </header>
        <main className="main"><Outlet /></main>
      </div>
      <nav className="bottomnav">
        {nav.map(([to, l, ic]) => <NavLink key={to} to={to} end={to === '/'}>{ic}<span>{l}</span>{to === '/notificacions' && pendents > 0 && <span className="badge">{pendents}</span>}</NavLink>)}
      </nav>
    </div>
  );
}
