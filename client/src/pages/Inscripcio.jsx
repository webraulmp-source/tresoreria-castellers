import React, { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../App.jsx';
import { Alert, Input, Select, Textarea, SocialLinks, Spinner } from '../components/ui.jsx';

const BUIT = { nom: '', cognoms: '', email: '', telefon: '', data_naixement: '', menor: false, tutor_nom: '', tutor_telefon: '', com_ens_has_conegut: '', comentari: '', privacitat: false, web: '' };

/** Formulari d'inscripció públic (sense compte): qui vol entrar a la colla hi deixa les seves dades */
export default function InscripcioPage() {
  const { status } = useAuth() || {};
  const [info, setInfo] = useState(null);
  const [f, setF] = useState(BUIT);
  const [error, setError] = useState('');
  const [fet, setFet] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.get('/sollicituds/formulari').then(setInfo).catch(() => setInfo({ oberta: false, com_ens_has_conegut: [] })); }, []);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const colla = status?.colla || 'la colla';
  const submit = async (e) => {
    e.preventDefault(); setError(''); setBusy(true);
    try { await api.post('/sollicituds/formulari', f); setFet(true); window.scrollTo(0, 0); } catch (er) { setError(er.message); } finally { setBusy(false); }
  };
  return (
    <div className="login-wrap">
      <div className="login-card inscripcio-card">
        <img className="logo" src="/logo-small.png" alt={colla} />
        <h2 className="center" style={{ fontWeight: 500 }}>Vols fer castells amb nosaltres?</h2>
        {!info && <Spinner />}
        {info && !info.oberta && !fet && <Alert type="info">Ara mateix el formulari d'inscripció està tancat. Vine a veure'ns a un assaig o escriu-nos per les xarxes!</Alert>}
        {fet && <Alert type="ok">Gràcies, {f.nom}! Hem rebut la teva sol·licitud. La junta de {colla} es posarà en contacte amb tu aviat.</Alert>}
        {info?.oberta && !fet && (
          <form onSubmit={submit}>
            <p className="center muted small">Deixa'ns les teves dades i et direm quan pots venir a provar-ho a un assaig. No cal experiència!</p>
            <Alert type="error">{error}</Alert>
            <div className="grid2">
              <Input label="Nom *" value={f.nom} onChange={set('nom')} required maxLength={80} autoComplete="given-name" />
              <Input label="Cognoms" value={f.cognoms} onChange={set('cognoms')} maxLength={120} autoComplete="family-name" />
            </div>
            <Input label="Data de naixement" type="date" value={f.data_naixement} onChange={set('data_naixement')} />
            <label className="check"><input type="checkbox" checked={f.menor} onChange={(e) => setF({ ...f, menor: e.target.checked })} /> Soc menor d'edat (ho omple el pare, la mare o el tutor/a)</label>
            {f.menor && (
              <div className="grid2">
                <Input label="Nom del pare, mare o tutor/a *" value={f.tutor_nom} onChange={set('tutor_nom')} required maxLength={150} />
                <Input label="Telèfon del tutor/a" type="tel" value={f.tutor_telefon} onChange={set('tutor_telefon')} maxLength={30} />
              </div>
            )}
            <div className="grid2">
              <Input label="Correu electrònic" type="email" value={f.email} onChange={set('email')} maxLength={150} autoComplete="email" />
              <Input label="Telèfon" type="tel" value={f.telefon} onChange={set('telefon')} maxLength={30} autoComplete="tel" />
            </div>
            <div className="tiny muted" style={{ marginTop: '-.5rem', marginBottom: '.75rem' }}>Almenys un dels dos, per poder-te contestar.</div>
            <Select label="Com ens has conegut?" value={f.com_ens_has_conegut} onChange={set('com_ens_has_conegut')} options={[['', '—'], ...(info.com_ens_has_conegut || []).map((x) => [x, x])]} />
            <Textarea label="Vols dir-nos alguna cosa?" value={f.comentari} onChange={set('comentari')} maxLength={1000} />
            {/* Camp parany per als robots: les persones no el veuen ni l'omplen */}
            <div className="parany" aria-hidden="true"><label>Web<input type="text" name="web" tabIndex={-1} autoComplete="off" value={f.web} onChange={set('web')} /></label></div>
            <label className="check small"><input type="checkbox" checked={f.privacitat} onChange={(e) => setF({ ...f, privacitat: e.target.checked })} required /> <span>Accepto que {colla} tracti aquestes dades només per gestionar la meva inscripció. No es cedeixen a ningú i en pots demanar l'esborrat quan vulguis.</span></label>
            <button className="btn block mt" disabled={busy || !f.privacitat}>Envia la sol·licitud</button>
          </form>
        )}
        <SocialLinks links={status?.links} />
      </div>
    </div>
  );
}
