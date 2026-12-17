import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, MESOS } from '../api.js';
import { useAuth, canSeeMembers } from '../App.jsx';
import { Switch, useLoad, useToast } from './ui.jsx';

/**
 * Peces per als socis: el tauler d'anuncis i els aniversaris a l'inici, la preferència d'aniversari del perfil
 * i el text amb enllaços dels anuncis.
 */

/** Text pla amb salts de línia on les adreces http(s) es tornen enllaços (elements React: mai HTML) */
const URL_RE = /(https?:\/\/[^\s<>"']+)/g;
export function TextAmbEnllacos({ text, className = '' }) {
  const parts = String(text || '').split(URL_RE);
  return (
    <div className={`text-enllacos ${className}`}>
      {parts.map((p, i) => {
        if (i % 2 === 0) return p;
        // la puntuació final («mira https://web.cat.») no forma part de l'enllaç
        const m = /^(.*?)([.,;:!?)»]+)?$/.exec(p);
        const url = m[1]; const resta = m[2] || '';
        return /^https?:\/\/\S+$/.test(url) ? <React.Fragment key={i}><a href={url} target="_blank" rel="noopener noreferrer nofollow">{url.replace(/^https?:\/\//, '')}</a>{resta}</React.Fragment> : p;
      })}
    </div>
  );
}

/** Dia de l'aniversari: «Avui», «Demà» o «dijous 19 de desembre» */
const DIES = ['diumenge', 'dilluns', 'dimarts', 'dimecres', 'dijous', 'divendres', 'dissabte'];
function quanFa(a) {
  if (a.avui) return 'Avui';
  if (a.falten === 1) return 'Demà';
  const d = new Date(); d.setDate(d.getDate() + (a.falten || 0));
  const mes = MESOS[a.mes - 1] || '';
  return `${DIES[d.getDay()]} ${a.dia} ${/^[aeiou]/.test(mes) ? "d'" : 'de '}${mes}`;
}

/** Inici: qui fa anys aquesta setmana (nom i dia, mai l'any ni l'edat). Només per a qui veu el directori de membres. */
export function AniversarisDash() {
  const { user } = useAuth();
  const veu = canSeeMembers(user);
  const r = useLoad(() => (veu ? api.get('/membres/aniversaris').catch(() => []) : Promise.resolve([])), [veu]);
  const llista = r.data || [];
  if (!llista.length) return null;
  return (
    <div className="card aniversaris">
      <h3>🎂 Fan anys aquesta setmana</h3>
      <div className="list">
        {llista.map((a) => (
          <Link key={a.id} to={`/membres/${a.id}`} className={`list-item ${a.avui ? 'avui' : ''}`}>
            <span className="pastis" aria-hidden="true">{a.avui ? '🎉' : '🎈'}</span>
            <span className="grow"><b>{a.nom_mostrar}</b></span>
            <span className={`small ${a.avui ? '' : 'muted'}`}>{quanFa(a)}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}

/** Inici: els últims anuncis (els fixats primer), amb un punt als que encara no has llegit */
export function AnuncisDash() {
  const r = useLoad(() => api.get('/anuncis?limit=3').catch(() => null));
  const d = r.data;
  if (!d || (!d.anuncis.length && !d.pot_publicar)) return null;
  return (
    <div className="card anuncis-dash">
      <div className="row between">
        <h3>📌 Tauler d'anuncis{d.no_llegits > 0 && <span className="pill warn" style={{ marginLeft: '.4rem' }}>{d.no_llegits} {d.no_llegits === 1 ? 'nou' : 'nous'}</span>}</h3>
        <Link to="/anuncis" className="small">Tots →</Link>
      </div>
      {d.anuncis.length === 0 && <div className="small muted">Encara no hi ha cap anunci. <Link to="/anuncis">Publica'n un</Link></div>}
      <div className="list">
        {d.anuncis.map((a) => (
          <Link key={a.id} to="/anuncis" className="list-item anunci-resum">
            {a.nou ? <span className="punt-nou" title="Nou" /> : <span className="punt-buit" />}
            <div className="grow" style={{ minWidth: 0 }}>
              <div className="title">{a.fixat ? '📌 ' : ''}{a.titol}</div>
              {a.text && <div className="small muted resum">{a.text}</div>}
            </div>
            <span className="tiny muted" style={{ whiteSpace: 'nowrap' }}>{new Date(a.created_at).toLocaleDateString('ca-ES', { day: 'numeric', month: 'short' })}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}

/** Perfil: mostrar o amagar l'aniversari a l'inici (el propi i el dels comptes vinculats, p. ex. la canalla) */
export function AniversariOpcions({ m }) {
  const toast = useToast();
  const [estat, setEstat] = useState(() => Object.fromEntries([[m.id, !!m.amaga_aniversari], ...(m.vinculats || []).map((v) => [v.id, !!v.amaga_aniversari])]));
  const canvia = async (id, mostra) => {
    try { const r = await api.put(`/membres/${id}/aniversari`, { amaga: !mostra }); setEstat((s) => ({ ...s, [id]: !!r.amaga_aniversari })); toast(mostra ? 'Es mostrarà a l\'inici' : 'Ja no es mostrarà'); } catch (e) { toast(e.message); }
  };
  return (
    <div className="card">
      <h3>🎂 Aniversari</h3>
      <Switch label="Mostra el meu aniversari a l'inici" desc="La setmana que facis anys, la colla veurà el teu nom i el dia (mai l'any ni l'edat)." checked={!estat[m.id]} onChange={(v) => canvia(m.id, v)} />
      {(m.vinculats || []).map((v) => <Switch key={v.id} label={`Mostra l'aniversari de ${v.nom_mostrar}`} checked={!estat[v.id]} onChange={(on) => canvia(v.id, on)} />)}
    </div>
  );
}
