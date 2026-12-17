import React from 'react';
import { Link } from 'react-router-dom';
import { useAuth, canManagePinyes } from '../App.jsx';

/** Manual: per als castellers (instal·lar l'app, avisos i accions bàsiques) i, per a la tècnica, com preparar les proves */
const SECCIONS = [
  ['entrar', 'Com hi entro'],
  ['instal', 'Posa-la al mòbil'],
  ['avisos', 'Activa els avisos'],
  ['assistencia', 'Digues si véns'],
  ['pinya', 'La teva posició'],
  ['apats', 'Dinars i autocar'],
  ['cotxes', 'Compartir cotxe'],
  ['anuncis', 'Anuncis'],
  ['perfil', 'El meu perfil'],
  ['autoritzacions', 'Autoritzacions'],
  ['enquestes', 'Enquestes'],
  ['calendari', 'Calendari al mòbil'],
  ['problemes', 'Problemes habituals'],
];

export default function AjudaPage() {
  const { status, user } = useAuth();
  const tecnica = canManagePinyes(user);
  const url = window.location.origin;
  const colla = status?.colla || 'la colla';
  return (
    <div className="stack ajuda" style={{ maxWidth: 760 }}>
      <div><h1>Ajuda</h1><p className="muted small" style={{ margin: 0 }}>Com fer servir l'app de {colla}, en pocs passos.</p></div>
      <div className="row" style={{ gap: '.3rem' }}>{SECCIONS.map(([id, l]) => <a key={id} href={`#${id}`} className="chip">{l}</a>)}{tecnica && <a href="#tecnica" className="chip active">Per a la tècnica</a>}</div>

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
          <li>A la pinya, <b>🖨 Imprimeix</b> la treu en paper o en PDF (tria «Desa com a PDF» a la finestra d'impressió).</li>
          <li>Si dius que no vens (o que arribes tard) a una activitat on ja estàs col·locat/da, la tècnica rep un avís per buscar-te substitut.</li>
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

      <section className="card" id="cotxes">
        <h3>Compartir cotxe</h3>
        <p>A les actuacions i diades (i a les activitats on la junta ho activi) hi ha la pestanya <b>🚗 Cotxes</b>.</p>
        <ul>
          <li>Si hi vas amb cotxe i et sobren places, prem <b>Porto cotxe</b>: posa quantes places tens lliures, d'on surts i a quina hora. Quan algú s'hi apunti rebràs un avís.</li>
          <li>Si necessites lloc, prem <b>M'hi apunto</b> en un cotxe amb places lliures, o <b>Necessito lloc</b> perquè els conductors et vegin i et puguin afegir.</li>
          <li>Si tens canalla vinculada, la pots apuntar amb <b>Apunta-hi…</b>: el conductor veurà el teu contacte.</li>
          <li>El conductor veu qui porta i en pot treure algú; si anul·la el cotxe, els passatgers reben un avís.</li>
          <li>El <b>telèfon</b> només el veu la gent del mateix cotxe, per posar-vos d'acord.</li>
        </ul>
      </section>

      <section className="card" id="anuncis">
        <h3>Tauler d'anuncis</h3>
        <p>A <Link to="/anuncis">Anuncis</Link> hi ha les novetats de la colla (samarretes, assemblees, sortides…), per llegir-les quan vulguis. Els nous porten un <b>punt</b> i els últims surten a l'inici. Normalment no generen cap avís, tret que qui publica ho triï.</p>
        <p className="small muted">Els publica la junta o la tècnica (qui pot enviar missatges).</p>
      </section>

      <section className="card" id="perfil">
        <h3>El meu perfil</h3>
        <p>A <b>Perfil</b> hi ha les teves dades. Prem <b>Edita</b> per canviar-les.</p>
        <ul>
          <li><b>Les meves dades</b>: nom, malnom, telèfon, correu, naixement, DNI, adreça, contacte d'emergència, observacions mèdiques i talla de camisa. El telèfon i el contacte d'emergència són importants a les actuacions.</li>
          <li><b>Dades de la tècnica</b>: posició habitual, mides i instruments. Les posa la tècnica; si alguna no és correcta, digues-l'hi.</li>
          <li><b>Els meus castells</b>: els castells de la temporada on t'han col·locat (pinyes publicades), amb la data, l'activitat i la teva posició. Pots mirar temporades anteriors.</li>
          <li><b>Autoritzacions</b>: les que has acceptat i les pendents.</li>
          <li><b>El material que tinc de la colla</b>: la camisa, la faixa o el mocador que t'han deixat (la talla de camisa de les teves dades serveix perquè la junta sàpiga quantes en calen).</li>
          <li><b>Els meus grups d'avisos</b>: els grups on t'han inclòs. Si no hi vols ser, prem <b>Surt</b>.</li>
          <li><b>Aniversari</b>: la setmana que fas anys, la colla veu a l'inici el teu nom i el dia (mai l'any ni l'edat). Si no ho vols, desactiva-ho aquí; també ho pots fer per la canalla que tens vinculada.</li>
          <li><b>Aparença</b>: clar, fosc o segons el mòbil.</li>
          <li><b>Canvia la contrasenya</b> quan vulguis.</li>
        </ul>
        <p className="small muted">Les dades personals només les veuen la junta i la tècnica.</p>
        <Link className="btn sm secondary" to="/perfil">Obre el meu perfil</Link>
      </section>

      <section className="card" id="autoritzacions">
        <h3>Autoritzacions (drets d'imatge, menors, protecció de dades)</h3>
        <p>La junta pot demanar-te que acceptis alguns documents des de l'app. Quan en tens de pendents, surt un avís groc a <b>Inici</b>.</p>
        <ol>
          <li>Prem <b>Revisa-les</b> a l'avís de l'inici (o, al teu <b>Perfil</b>, <b>Llegeix i accepta</b>).</li>
          <li>Llegeix el text i prem <b>He llegit i ho accepto</b>.</li>
          <li>Si ets el pare, la mare o el tutor/a d'algú de la <b>canalla</b>, també hi surten els seus documents amb el seu nom: prem <b>Ho accepto com a tutor/a</b>. La canalla no els accepta ella mateixa.</li>
        </ol>
        <p>Queda registrat qui ho ha acceptat, per a qui i quan. Al teu perfil hi ha la llista del que ja has acceptat. Si la junta canvia el text d'un document, te'l tornarà a demanar.</p>
        <p className="small muted">Si vols retirar una autorització, parla amb la junta.</p>
      </section>

      <section className="card" id="enquestes">
        <h3>Enquestes i votacions</h3>
        <p>La junta o la tècnica de vegades pregunten l'opinió de la colla (on fem el sopar, quins dies us va bé…). Rebràs un avís i a l'<b>Inici</b> surt la targeta <b>Enquestes per respondre</b>.</p>
        <ol>
          <li>Obre l'enquesta (també des de <b>Enquestes</b> al menú; al mòbil, a <b>Més</b>).</li>
          <li>Tria la teva opció (o diverses, si ho permet) i prem <b>Vota</b>.</li>
          <li>Fins que tanqui pots canviar el vot: tria una altra opció i prem <b>Canvia el vot</b>.</li>
        </ol>
        <ul>
          <li>Cada persona té <b>un sol vot</b>.</li>
          <li>Si l'enquesta és <b>anònima</b>, ningú (ni qui l'ha creat) no pot saber què has votat. Si no ho és, qui l'ha creat veu què vota cadascú.</li>
          <li>Els resultats es veuen després de votar o quan l'enquesta tanca, segons com l'hagin configurat.</li>
        </ul>
        <Link className="btn sm secondary" to="/enquestes">Obre les enquestes</Link>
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

      {tecnica && <>
        <section className="card" id="tecnica">
          <h3>Per a la tècnica: preparar les proves</h3>
          <p>Aquesta part només la veu qui prepara castells i pinyes.</p>
          <h4>Catàleg de troncs</h4>
          <p>A <Link to="/troncs">Tècnica → Catàleg de troncs</Link> hi ha tots els troncs que podeu portar a plaça, sense lligar-los a cap assaig ni actuació. És un tauler per fer i desfer ràpid:</p>
          <ul>
            <li><b>+ Nou tronc</b> i escriu el castell (4d6, 3d7a, pd4…). Posa-li un nom («4d6 titular») i un grup per filtrar (titulars, assaig…).</li>
            <li>Arrossega la gent de la llista a les caselles, o toca la persona i després la casella. Dins del mateix tronc s'intercanvien; d'un tronc a un altre es copien.</li>
            <li><b>Ctrl+Z</b> desfà. El cercador troba un tronc o una persona (i marca on surt). <b>⧉</b> duplica un tronc per provar variants.</li>
          </ul>
          <h4>Importar a una prova</h4>
          <p>Des del catàleg (<b>⇪</b> a cada tronc) o des de la pinya d'una prova (<b>⇪ Importa</b>) pots portar gent d'un altre lloc: d'una altra prova del mateix dia, de la darrera vegada que vau fer aquest castell, d'un castell objectiu o del catàleg. Tries què vols portar: <b>tronc</b>, <b>canalla</b> i/o <b>pinya</b>, per separat.</p>
          <ul>
            <li>Abans de confirmar veus què passarà: quanta gent es col·locarà i quins forats quedaran.</li>
            <li><b>El que ja està pintat mana.</b> No es treu ningú d'una casella ni es mou ningú que ja sigui al castell.</li>
            <li>Si la persona prevista ja és en un altre lloc del castell, o ha dit que no ve, la casella queda <b>buida i marcada en vermell</b> (un «forat»). A dalt de la pinya surt la llista de forats amb botons per resoldre'ls: moure-hi la persona, posar-la igualment, triar algú altre o descartar l'avís.</li>
            <li><b>↶ Desfés la importació</b> deixa la prova com estava abans d'importar.</li>
          </ul>
          <h4>Pinya, publicació i avisos</h4>
          <ul>
            <li>La pinya és un <b>esborrany</b> fins que prems <b>Publica la pinya</b>: llavors els castellers la veuen i, si vols, reben un avís amb la seva posició.</li>
            <li>A la llista <b>Per col·locar</b> hi ha qui ha dit que ve i encara no té lloc. En triar una casella surten suggeriments per posició habitual i alçada.</li>
            <li>Les caselles amb un <b>!</b> taronja o vermell són de gent que arriba tard, marxa abans o no ve.</li>
            <li>A la <b>pissarra</b> de l'assaig ordenes les proves arrossegant-les, amb l'hora i la durada de cadascuna.</li>
          </ul>
          <h4>Baixes, lesions i seguiment de cada casteller</h4>
          <ul>
            <li><b>Avís de baixes</b>: quan algú col·locat en una pinya (publicada o en esborrany) d'una activitat que encara no ha passat diu que no ve, o que arriba tard o marxa abans de l'hora de la prova, la tècnica rep un avís amb 2-3 possibles substituts (mateixa posició habitual, que vénen i no estan col·locats; al tronc, d'alçada semblant). Qui fa el canvi no el rep. Es pot desactivar a Notificacions.</li>
            <li><b>🩹 Lesions i baixes temporals</b>: a la fitxa del membre, <b>🩹 Lesió</b> i la data fins a quan (i un motiu curt si vols). Mentre duri, no surt als suggeriments, a la llista «Per col·locar» surt en gris i, si està col·locat, la casella i el catàleg de troncs ho marquen. Passada la data, deixa de comptar. Només ho veuen la tècnica i la mateixa persona.</li>
            <li><b>Mides de la canalla</b>: cada vegada que canvies una alçada a la fitxa queda a l'<b>historial de mides</b> (amb una gràfica petita). A l'inici surt la canalla que fa més de 3 mesos que no es mesura.</li>
            <li><b>Historial de castells</b>: a la fitxa de cada membre, quantes vegades ha fet cada posició aquesta temporada (actuacions i assajos per separat) i com van acabar els castells de les actuacions. Pots triar temporades anteriors.</li>
          </ul>
          <h4>A l'assaig: pantalla gran i impressió</h4>
          <ul>
            <li><b>📺 Pantalla gran</b> (a la pissarra): per a la tele o el projector. Mostra la prova que toca segons l'hora, amb el castell, el dibuix de la pinya i la taula del tronc en gran. Canvia de prova amb ‹ › o les fletxes del teclat; <b>⛶</b> ocupa tota la pantalla i <b>Esc</b> surt.</li>
            <li><b>🖨 Imprimeix</b> (a cada pinya): el castell, la data, el dibuix i la taula del tronc en un A4, sense menús ni botons. Per tenir-la en PDF, tria «Desa com a PDF».</li>
          </ul>
          <h4>Plantilles i castells objectiu</h4>
          <p>Les <Link to="/plantilles">plantilles</Link> són el dibuix de cada castell; quan crees una prova es fa servir la plantilla del mateix nom. Els <Link to="/castells-objectiu">castells objectiu</Link> són els castells que prepareu per a un tram de la temporada, amb la gent que hi aniria.</p>
        </section>
      </>}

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
