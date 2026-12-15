import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../App.jsx';
import { Alert, Input, SocialLinks } from '../components/ui.jsx';

function Shell({ title, subtitle, children }) {
  const { status } = useAuth() || {};
  return (
    <div className="login-wrap">
      <div className="login-card">
        <img className="logo" src="/logo-small.png" alt={status?.colla || 'La colla'} />
        {title && <h2 className="center" style={{ fontWeight: 500 }}>{title}</h2>}
        {subtitle && <p className="center muted small">{subtitle}</p>}
        {children}
        <SocialLinks links={status?.links} />
      </div>
    </div>
  );
}

/** Botó «Continua amb Google» (Google Identity Services), només si l'app té GOOGLE_CLIENT_ID */
function GoogleButton({ onError, invite, peu = 'o amb el correu i la contrasenya' }) {
  const { status, setUser } = useAuth();
  const ref = React.useRef(null);
  useEffect(() => {
    if (!status?.googleClientId || !ref.current) return;
    const init = () => {
      if (!window.google?.accounts?.id) return;
      window.google.accounts.id.initialize({ client_id: status.googleClientId, callback: async (r) => { try { const u = await api.post('/auth/google', { credential: r.credential, ...(invite ? { invite } : {}) }); setUser(u.user); if (invite) window.history.replaceState(null, '', '/'); } catch (e) { onError(e.message); } } });
      window.google.accounts.id.renderButton(ref.current, { theme: 'outline', size: 'large', text: 'continue_with', locale: 'ca', width: 300 });
    };
    if (window.google?.accounts?.id) init();
    else { const sc = document.createElement('script'); sc.src = 'https://accounts.google.com/gsi/client'; sc.async = true; sc.onload = init; document.head.appendChild(sc); }
  }, [status?.googleClientId]);
  if (!status?.googleClientId) return null;
  return <><div className="google-btn" ref={ref} /><div className="center tiny muted" style={{ margin: '.25rem 0 .75rem' }}>{peu}</div></>;
}

export function LoginPage() {
  const { setUser } = useAuth();
  const [email, setEmail] = useState(''); const [password, setPassword] = useState('');
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    try { const r = await api.post('/auth/login', { email, password }); setUser(r.user); } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  return (
    <Shell title="Entra a l'aplicació">
      <form onSubmit={submit}>
        <Alert type="error">{error}</Alert>
        <GoogleButton onError={setError} />
        <Input label="Correu electrònic" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
        <Input label="Contrasenya" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        <button className="btn block" disabled={busy}>Entra</button>
        <p className="center small mt"><Link to="/recupera">He oblidat la contrasenya</Link></p>
        <p className="center tiny muted">Si encara no tens compte, demana a la junta que t'afegeixi; amb Google entraràs directament si el correu coincideix.</p>
      </form>
    </Shell>
  );
}

export function SetupPage() {
  const { setUser, refreshStatus } = useAuth();
  const [f, setF] = useState({ nom: '', cognoms: '', email: '', password: '' });
  const [error, setError] = useState('');
  const submit = async (e) => {
    e.preventDefault(); setError('');
    try { const r = await api.post('/auth/setup', f); await refreshStatus(); setUser(r.user); } catch (e) { setError(e.message); }
  };
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  return (
    <Shell title="Benvingut/da!" subtitle="Crea el primer compte d'administració per començar a configurar l'aplicació de la colla.">
      <form onSubmit={submit}>
        <Alert type="error">{error}</Alert>
        <Input label="Nom" value={f.nom} onChange={set('nom')} required autoFocus />
        <Input label="Cognoms" value={f.cognoms} onChange={set('cognoms')} />
        <Input label="Correu electrònic" type="email" value={f.email} onChange={set('email')} required />
        <Input label="Contrasenya" type="password" value={f.password} onChange={set('password')} required minLength={8} hint="Mínim 8 caràcters" />
        <button className="btn block">Crea el compte d'administrador</button>
      </form>
    </Shell>
  );
}

export function InvitePage() {
  const { token } = useParams(); const nav = useNavigate(); const { setUser } = useAuth();
  const [info, setInfo] = useState(null); const [error, setError] = useState(''); const [pw, setPw] = useState(''); const [pw2, setPw2] = useState('');
  useEffect(() => { api.get(`/auth/invite/${token}`).then(setInfo).catch((e) => setError(e.message)); }, [token]);
  const submit = async (e) => {
    e.preventDefault();
    if (pw !== pw2) return setError('Les contrasenyes no coincideixen');
    try { const r = await api.post(`/auth/invite/${token}`, { password: pw }); setUser(r.user); nav('/'); } catch (e) { setError(e.message); }
  };
  return (
    <Shell title={info ? `Hola, ${info.nom}!` : 'Invitació'} subtitle={info ? `Activa el teu compte (${info.email}): entra amb Google o tria una contrasenya.` : ''}>
      <Alert type="error">{error}</Alert>
      {info && <GoogleButton onError={setError} invite={token} peu="o, si ho prefereixes, tria una contrasenya" />}
      {info && <form onSubmit={submit}>
        <Input label="Contrasenya" type="password" value={pw} onChange={(e) => setPw(e.target.value)} required minLength={8} autoFocus hint="Mínim 8 caràcters" />
        <Input label="Repeteix la contrasenya" type="password" value={pw2} onChange={(e) => setPw2(e.target.value)} required />
        <button className="btn block">Crea el meu compte</button>
      </form>}
      {!info && !error && <p className="center muted">Comprovant la invitació…</p>}
      {error && <p className="center"><Link to="/">Torna a l'inici</Link></p>}
    </Shell>
  );
}

export function ForgotPage() {
  const [email, setEmail] = useState(''); const [msg, setMsg] = useState(''); const [error, setError] = useState('');
  const submit = async (e) => { e.preventDefault(); try { const r = await api.post('/auth/forgot', { email }); setMsg(r.message); } catch (e) { setError(e.message); } };
  return (
    <Shell title="Recuperar la contrasenya" subtitle="T'enviarem un enllaç al correu per triar-ne una de nova.">
      <Alert type="error">{error}</Alert><Alert type="ok">{msg}</Alert>
      {!msg && <form onSubmit={submit}>
        <Input label="Correu electrònic" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
        <button className="btn block">Envia l'enllaç</button>
      </form>}
      <p className="center small mt"><Link to="/">Torna a entrar</Link></p>
    </Shell>
  );
}

export function ResetPage() {
  const { token } = useParams(); const nav = useNavigate(); const { setUser } = useAuth();
  const [ok, setOk] = useState(null); const [error, setError] = useState(''); const [pw, setPw] = useState('');
  useEffect(() => { api.get(`/auth/reset/${token}`).then(() => setOk(true)).catch((e) => { setOk(false); setError(e.message); }); }, [token]);
  const submit = async (e) => { e.preventDefault(); try { const r = await api.post(`/auth/reset/${token}`, { password: pw }); setUser(r.user); nav('/'); } catch (e) { setError(e.message); } };
  return (
    <Shell title="Nova contrasenya">
      <Alert type="error">{error}</Alert>
      {ok && <form onSubmit={submit}>
        <Input label="Nova contrasenya" type="password" value={pw} onChange={(e) => setPw(e.target.value)} required minLength={8} autoFocus hint="Mínim 8 caràcters" />
        <button className="btn block">Desa i entra</button>
      </form>}
      <p className="center small mt"><Link to="/">Torna a entrar</Link></p>
    </Shell>
  );
}
