import React from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../App.jsx';

/** Manual per als castellers: instal·lar l'app, avisos i accions bàsiques */
const SECCIONS = [
  ['entrar', 'Com hi entro'],
  ['instal', 'Posa-la al mòbil'],
  ['avisos', 'Activa els avisos'],
  ['assistencia', 'Digues si véns'],
  ['pinya', 'La teva posició'],
  ['apats', 'Dinars i autocar'],
  ['perfil', 'El meu perfil'],
  ['calendari', 'Calendari al mòbil'],
  ['problemes', 'Problemes habituals'],
];

export default function AjudaPage() {
  const { status } = useAuth();
  const url = window.location.origin;
  const colla = status?.colla || 'la colla';
  return (
    <div className="stack ajuda" style={{ maxWidth: 760 }}>
      <div><h1>Ajuda</h1><p className="muted small" style={{ margin: 0 }}>Com fer servir l'app de {colla}, en pocs passos.</p></div>
      <div className="row" style={{ gap: '.3rem' }}>{SECCIONS.map(([id, l]) => <a key={id} href={`#${id}`} className="chip">{l}</a>)}</div>

      <section className="card" id="entrar">
        <h3>Com hi entro</h3>
        <p>L'app és a <b>{url.replace(/^https?:\/\//, '')}</b>. Només cal un mòbil o un ordinador amb internet, no s'ha de descarregar res de cap botiga.</p>
        <ol>
          <li>La junta t'envia una <b>invitació per correu</b>. Obre l'enllaç i prem <b>Continua amb Google</b> (serveix qualsevol compte de Google, encara que tingui un altre correu) o, si ho prefereixes, posa't una contrasenya (mínim 8 caràcters).</li>
          <li>A partir de llavors entres amb el teu correu i la contrasenya, o amb <b>Entra amb Google</b> si el teu compte de Google té el mateix correu.</li>
          <li>Si l'has oblidat, prem <b>He oblidat la contrasenya</b> a la pantalla d'entrada.</li>
        </ol>
        <p className="small muted">Si no has rebut cap invitació, demana-la a algú de la junta: necessiten el teu correu.</p>
      </section>

      <section className="card" id="instal">
        <h3>Posa-la a la pantalla d'inici del mòbil</h3>
        <p>Tindràs la icona com qualsevol altra app, s'obrirà a pantalla sencera i podràs rebre avisos. Es fa un sol cop.</p>
        <h4>iPhone o iPad (Safari)</h4>
        <ol>
          <li>Obre l'adreça amb <b>Safari</b> (no amb Chrome ni des de WhatsApp).</li>
          <li>Prem el botó de <b>compartir</b> (el quadrat amb una fletxa cap amunt).</li>
          <li>Baixa per la llista i prem <b>Afegeix a la pantalla d'inici</b>, i després <b>Afegeix</b>.</li>
          <li>A partir d'ara obre l'app sempre des d'aquesta icona.</li>
        </ol>
        <h4>Android (Chrome)</h4>
        <ol>
          <li>Obre l'adreça amb <b>Chrome</b>.</li>
          <li>Prem els <b>tres punts</b> de dalt a la dreta.</li>
          <li>Prem <b>Instal·la l'aplicació</b> (o <b>Afegeix a la pantalla d'inici</b>) i confirma.</li>
        </ol>
        <p className="small muted">A l'ordinador no cal instal·lar res: guarda l'adreça als preferits.</p>
      </section>

      <section className="card" id="avisos">
        <h3>Activa els avisos</h3>
        <p>Sabràs quan hi ha una activitat nova, quan et col·loquen a una pinya i quan la tècnica o la junta envien un missatge. Dins l'app sempre els tens a la campana de dalt (al mòbil, a la pestanya <b>Avisos</b>).</p>
        <ol>
          <li>Obre l'app <b>des de la icona de la pantalla d'inici</b> (a l'iPhone és imprescindible).</li>
          <li>Prem la campana i ves a <b>Preferències</b>.</li>
          <li>Prem <b>Activa les notificacions push</b> i, quan el mòbil pregunti, <b>Permet</b>.</li>
          <li>Prem <b>Envia'm una prova</b> per comprovar que arriba.</li>
        </ol>
        <p>A la mateixa pantalla tries <b>què vols rebre</b> i <b>per on</b> (mòbil, correu o WhatsApp). Cal activar-ho a cada dispositiu.</p>
        <p className="small muted">Si no t'arriben: comprova els permisos de notificacions als Ajustos del mòbil i que no tinguis el mode No molestar.</p>
        <Link className="btn sm secondary" to="/notificacions">Obre les preferències d'avisos</Link>
      </section>

      <section className="card" id="assistencia">
        <h3>Digues si véns</h3>
        <p>És el més important: amb les respostes la tècnica prepara les pinyes. A <b>Inici</b> veus la propera activitat i les pendents de respondre; a <b>Calendari</b> les veus totes.</p>
        <ul>
          <li>A cada activitat prem <b>Vinc</b>, <b>Potser</b> o <b>No vinc</b>. Ho pots canviar fins al termini.</li>
          <li>Si arribaràs tard o marxaràs abans, obre l'activitat i prem <b>Vinc més tard o marxo abans</b> per posar-hi l'hora.</li>
          <li>Pots afegir un <b>comentari</b> (porto cotxe amb tres places, duc la canalla…).</li>
          <li>El <b>dia de l'activitat</b>, quan hi siguis, prem <b>He arribat</b>.</li>
          <li>Si respons per la <b>canalla</b> o per algú de casa, a la seva targeta hi ha els mateixos botons amb el seu nom.</li>
        </ul>
        <p className="small muted">Dins de cada activitat hi ha el lloc amb el mapa i el botó «Com arribar-hi», l'hora de convocatòria i la informació de la junta.</p>
      </section>

      <section className="card" id="pinya">
        <h3>La teva posició a la pinya</h3>
        <p>Quan la tècnica publica una pinya on ets, reps un avís i a l'activitat surt <b>La teva posició</b>. Prem-la per veure el dibuix: la teva casella queda marcada.</p>
        <ul>
          <li>A les proves d'assaig, a la pestanya <b>Pissarra</b> hi ha l'hora de cada castell.</li>
          <li>Les pinyes només es veuen quan la tècnica les publica. Mentre les prepara, no surten.</li>
          <li>El tronc el gestiona la tècnica i no es mostra a tothom: cadascú veu la seva posició.</li>
          <li>Si t'assignen com a músic a una actuació, també ho veuràs aquí.</li>
        </ul>
      </section>

      <section className="card" id="apats">
        <h3>Dinars, sopars i autocar</h3>
        <p>Algunes activitats porten un dinar o sopar, o un autocar. Ho trobaràs dins de l'activitat, a <b>Informació</b>, en targetes a part.</p>
        <h4>Dinar o sopar</h4>
        <ol>
          <li>Prem <b>Hi vinc</b> o <b>No hi vinc</b>.</li>
          <li>Tria el teu <b>menú</b> (normal, vegetarià, vegà, sense gluten, sense lactosa).</li>
          <li>Si portes algú de fora de la colla, prem <b>Afegeix un convidat</b> i posa el seu nom i menú.</li>
          <li>Si tens al·lèrgies, escriu-ho a <b>Al·lèrgies o observacions</b>.</li>
        </ol>
        <p>Hi surt el preu, el total i la <b>data límit</b>. Passada la data, parla amb la junta.</p>
        <h4>Autocar</h4>
        <ol>
          <li>Prem <b>Hi vaig</b> o <b>No hi vaig</b>.</li>
          <li>Si véns amb acompanyants, posa les <b>places</b> amb + i −.</li>
        </ol>
      </section>

      <section className="card" id="perfil">
        <h3>El meu perfil</h3>
        <p>A <b>Perfil</b> hi ha les teves dades. Prem <b>Edita</b> per canviar-les.</p>
        <ul>
          <li><b>Les meves dades</b>: nom, malnom, telèfon, correu, naixement, DNI, adreça, contacte d'emergència, observacions mèdiques i talla de camisa. El telèfon i el contacte d'emergència són importants a les actuacions.</li>
          <li><b>Dades de la tècnica</b>: posició habitual, mides i instruments. Les posa la tècnica; si alguna no és correcta, digues-l'hi.</li>
          <li><b>Els meus grups d'avisos</b>: els grups on t'han inclòs. Si no hi vols ser, prem <b>Surt</b>.</li>
          <li><b>Aparença</b>: clar, fosc o segons el mòbil.</li>
          <li><b>Canvia la contrasenya</b> quan vulguis.</li>
        </ul>
        <p className="small muted">Les dades personals només les veuen la junta i la tècnica.</p>
        <Link className="btn sm secondary" to="/perfil">Obre el meu perfil</Link>
      </section>

      <section className="card" id="calendari">
        <h3>El calendari de la colla al teu mòbil</h3>
        <p>Totes les activitats al calendari del mòbil, actualitzades soles, amb la teva resposta i la teva posició.</p>
        <ol>
          <li>Prem la campana i ves a <b>Sincronitzar calendari</b>.</li>
          <li>Prem <b>Copia l'enllaç</b> (és personal: no el passis a ningú).</li>
          <li><b>iPhone</b>: Ajustos → Apps → Calendari → Comptes → Afegeix un compte → Altres → <b>Afegeix un calendari subscrit</b> i enganxa l'enllaç.</li>
          <li><b>Google Calendar</b>: a l'ordinador, calendar.google.com → «Altres calendaris» <b>+</b> → <b>Des d'un URL</b> i enganxa l'enllaç. Al mòbil apareixerà sol.</li>
        </ol>
        <p className="small muted">Per a una sola activitat, dins l'activitat prem «Afegir al calendari».</p>
      </section>

      <section className="card" id="problemes">
        <h3>Problemes habituals</h3>
        <table className="tbl">
          <tbody>
            <tr><td>No veig els últims canvis</td><td>Tanca l'app del tot i torna-la a obrir. A l'ordinador, recarrega la pàgina.</td></tr>
            <tr><td>No rebo avisos al mòbil</td><td>Obre l'app des de la icona de la pantalla d'inici i revisa Avisos → Preferències i els permisos del mòbil.</td></tr>
            <tr><td>He oblidat la contrasenya</td><td>A la pantalla d'entrada, prem «He oblidat la contrasenya».</td></tr>
            <tr><td>No puc respondre a una activitat</td><td>Ha passat el termini o les confirmacions estan tancades. Parla amb la tècnica.</td></tr>
            <tr><td>No veig la pinya</td><td>Encara no s'ha publicat. Rebràs un avís quan ho estigui.</td></tr>
            <tr><td>Em surt que l'accés està bloquejat</td><td>Parla amb l'administració de la colla.</td></tr>
          </tbody>
        </table>
        <p className="mt">Tens una idea o has trobat un error? <Link to="/suggeriments">Envia un suggeriment</Link>: arriba a l'administració i et poden respondre.</p>
      </section>
    </div>
  );
}
