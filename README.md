# App de la colla castellera

Aplicació web (PWA) per gestionar una colla castellera, inspirada en el funcionament de Fem Pinya: cada membre
té el seu compte, confirma si ve als assaigs i actuacions, veu la seva posició a la pinya, manté les seves
dades de contacte al dia, sincronitza el calendari de la colla amb el seu mòbil i rep avisos per l'app,
correu electrònic, notificacions push o WhatsApp.

> El fitxer `index.html` de l'arrel és l'antiga app de tresoreria, que es manté tal com estava.

## Què fa

**Per a tots els membres**
- **Calendari** d'assaigs, actuacions, diades, col·laboracions, reunions i actes socials, en llista o vista mensual.
- **Assistència**: «Vinc / Potser / No vinc» amb un toc, amb l'opció «vinc més tard» o «marxo abans» amb l'hora
  prevista, i comentari opcional. El dia de l'activitat, cadascú confirma l'arribada amb «He arribat».
- **Pinyes**: veure la pròpia posició al tronc o a la pinya de cada castell, amb diagrama de rectangles de colors
  per tipus de posició i l'alçada de cada casteller.
- **Perfil** en dues pestanyes: les dades que manté cada membre (contacte, dades personals, adreça, contacte
  d'emergència, observacions mèdiques, talla de camisa) i les **dades de la tècnica** (posicions habituals, mides
  i instruments), que només canvia qui té el permís. Tema clar, fosc o automàtic.
- **Mapa**: cada activitat pot tenir un enllaç de Google Maps, amb mapa incrustat i botó «Com arribar-hi».
- **Compartir cotxe** (pestanya «🚗 Cotxes» de l'activitat; per defecte a les actuacions i diades): qui porta cotxe
  ofereix places, hora i lloc de sortida; la resta s'hi apunta (o hi apunta la canalla vinculada) o demana lloc.
  Places limitades, avís al conductor quan algú s'hi apunta i als passatgers si l'anul·la. El telèfon només el veu
  la gent del mateix cotxe (i qui gestiona activitats).
- **Tauler d'anuncis**: notícies de la colla (text, imatge i enllaç https, fixades a dalt, amb caducitat) per llegir
  sense soroll; avisar és opcional. Els publica qui pot enviar missatges; punt de «nou» per a cadascú i els darrers a l'inici.
- **Aniversaris**: a l'inici, qui fa anys aquesta setmana (només nom i dia, mai l'any ni l'edat), per a qui veu el
  directori de membres. Cadascú ho pot amagar des del perfil (i el pare o la mare, per la canalla).
- **Entrar amb Google** (opcional, també directament des de la invitació, amb qualsevol compte de Google) i **comptes vinculats**: el pare, la mare o el tutor responen l'assistència i
  confirmen l'arribada de la canalla des del seu propi compte.
- **Sincronització de calendari** amb iPhone/iPad/Mac, Google Calendar, Outlook o qualsevol app (feed iCal personal
  que inclou la resposta d'assistència i la posició a la pinya de cada activitat).
- **Notificacions** a la safata de l'app i, segons les preferències de cadascú, per correu, push o WhatsApp.
- S'instal·la al mòbil com una app (Android i iPhone).
- **Enquestes i votacions**: cada membre vota (un sol vot, que pot canviar fins que tanca) les enquestes de la
  colla o del seu grup; les anònimes no guarden qui ha votat què. Les pendents surten a l'inici.
- **Autoritzacions**: drets d'imatge, autorització per a menors, protecció de dades… s'accepten des de l'app (la
  canalla, els seus tutors) i queda registrat qui, per a qui, quan i quina versió.

**Per a la tècnica**
- **Editor de plantilles**: 22 plantilles de sèrie (gamma de 4 a 9, amb agulla, folre i manilles) dibuixades per
  rengles (baix, crosses D/E, contrafort, mans, laterals i vents D/E, taps i agulles) amb etiquetes de paraules
  senceres, que es poden retocar o crear de nou: tipus amb color, mida i gir,
  selecció múltiple arrossegant, copiar i enganxar entre plantilles, pestanyes de folre, manilles i puntals,
  **referències** (escenari, església…) perquè la gent se situï, i **qui canta** el castell sense ocupar lloc a la pinya.
  Eines de disposició: alinear, distribuir i posar en recta, girar un grup, aplicar una rengla a totes les altres
  (girada al seu lloc), graella magnètica i zoom. Avisa si surts amb canvis sense desar.
- **Col·locar la gent a la pinya**: llista de qui ve i encara no està col·locat, per arrossegar a la casella (o
  tocar la persona i després la casella, al mòbil); intercanviar arrossegant una casella sobre una altra, també a la
  taula del tronc; suggeriments per posició habitual i alçada del pis; buidar la pinya o el tronc; desfer (Ctrl+Z);
  zoom i pantalla completa (també a les proves netes).
- **Catàleg de troncs** (tècnica): tauler a pantalla completa amb tots els troncs que es poden portar a plaça, sense
  lligar-los a cap activitat: cerca per tronc o persona, grups, arrossegar gent, falques, desfer, i importar cada tronc
  a la prova que es vulgui (activitat o castell objectiu).
- **Importar a una prova** (⇪ Importa, a la pinya): tronc, canalla i/o pinya, per separat, d'una altra prova de
  l'activitat, d'un altre dia («la darrera vegada que vam fer el 4d7»), d'un castell objectiu o del catàleg. El que ja
  està pintat mana: no es sobreescriu cap casella ni es mou ningú; si la persona prevista ja hi és en un altre lloc o
  ha dit que no ve, la casella queda buida amb un avís («forat») per resoldre-la. Previsualització abans d'importar i
  «Desfés la importació». A la pinya, Ctrl+Z desfà l'últim canvi.
- **Pissarra ordenable**: les proves es reordenen arrossegant (o amb fletxes al mòbil), cada prova té una durada
  estimada i, amb «Hores en cadena», l'hora de cada prova surt de l'anterior més la seva durada.
- **Avís de baixes a les pinyes**: quan algú col·locat en una pinya d'una activitat futura diu que no ve (o que arriba
  tard o marxa abans de l'hora de la prova), la tècnica rep un avís amb 2-3 substituts (posició habitual, que vénen i
  no estan col·locats; al tronc, alçada d'espatlla semblant) i l'enllaç a la pinya.
- **Lesions i baixes temporals**: la tècnica marca fins a quina data un membre no pot fer castells (i un motiu curt);
  mentre dura no surt als suggeriments i es marca a la pinya, a la llista per col·locar i al catàleg de troncs. Només
  ho veuen la tècnica i el mateix membre.
- **Seguiment de les mides**: cada canvi d'alçada queda a l'historial de mides del membre (taula i gràfica petita) i
  l'inici avisa la tècnica de la canalla que fa més de 3 mesos que no es mesura.
- **Historial de castells de cada casteller** (tècnica): per temporada, quantes vegades ha fet cada posició
  (actuacions i assajos per separat) i els resultats a les actuacions. Cada membre té **Els meus castells** al perfil.
- **Pantalla gran per a l'assaig**: des de la pissarra, la prova que toca en gran per a la tele o el projector (castell,
  hora, pinya i tronc), amb ‹ › o les fletxes del teclat.
- **Imprimir la pinya** o desar-la en PDF: castell, data, dibuix i taula del tronc en un A4, sense menús ni botons.
- **Pinyes en esborrany**: cada pinya d'una activitat només la veu la tècnica fins que la publica; en publicar-la
  s'avisa qui hi és col·locat. Els castellers no veuen castells en preparació.
- **Analítica** (tècnica i junta): assistència per membre i temporada, i castells per gamma i resultat
  (descarregat, carregat, intent, intent desmuntat), per actuacions o assajos, per castell i per activitat.
  Només per a la tècnica, «Tronc i canalla»: quants castells de cada ha fet cada membre al tronc o al pom.
- **Àpats i autocar**: a qualsevol activitat la junta pot obrir un dinar o sopar amb inscripció (menú normal,
  vegetarià, vegà, sense gluten o sense lactosa, preu, data límit i convidats de fora de la colla) i un
  desplaçament en autocar amb places, data límit i acompanyants; la junta veu les llistes i les baixa en CSV.
- **Patrocinadors** (junta): empresa, contacte, període de validesa i import, amb els vigents destacats.
- **Bloqueig d'accés**: l'administració pot bloquejar l'entrada d'un membre a l'app sense donar-lo de baixa.
- **Castells objectiu per tram**: els castells que la colla es proposa, amb la gent col·locada, que es copien a qualsevol activitat amb un clic.
- **Pissarra de l'assaig**: cada prova amb la seva hora (castells, proves netes «2d5n», pilars + pom, descans…),
  ordenada per hora, i avisos de qui no hi serà a cada prova segons les respostes d'assistència (no ve, arriba
  tard, marxa abans), amb el recompte de gent disponible a cada hora.
- Crear castells per a cada activitat (3d7, 4d7a, p5, 2d8f…) a partir de la plantilla o d'un castell objectiu.
- Assignar castellers a les posicions (preferentment entre els que han confirmat), moure posicions al diagrama,
  afegir-ne de noves i avisar cada casteller de la seva posició.
- Taula del tronc amb l'alçada fins a l'espatlla de cada casteller, l'acumulada per pis i la diferència entre rengles,
  amb mode **prova neta** (de segons amunt) i **falques** de mida fixa per rengla per quadrar les alçades.
- Passar llista (amb hora d'arribada) i consultar estadístiques d'assistència per membre i temporada.
- Registrar el resultat de cada castell (descarregat, carregat, intent…).

**Per a la junta / administració**
- Alta i baixa de membres, rols (administrador, junta, tècnica, casteller), canalla amb tutor/a.
- Invitacions per correu per crear el compte; recuperació de contrasenya.
- Crear d'un cop tots els assaigs setmanals de la temporada.
- **Grups d'avisos** (canalla, baixos, els que porten cotxe…) per enviar missatges només a uns quants; els crea
  qui pot enviar missatges. Cada membre veu al perfil els grups on és i se'n pot donar de baixa, no els altres. Poden ser **estàtics** (es trien els membres a mà) o **dinàmics**
  (per rol, canalla o instrument: hi entren automàticament els membres actius que compleixin els criteris).
- **Músics a les actuacions**: la tècnica marca al perfil de cada membre si toca la gralla o el tabal, i a cada actuació
  s'assignen els músics (amb avís, disponibilitat i posició «Músics» al calendari).
- Enviar missatges a tota la colla, a un grup o als que no han respost una activitat.
- Recordatoris automàtics el dia abans de cada activitat i abans del termini de confirmació.
- Exportació de membres a CSV, configuració de la colla (nom, color principal, colors de cada tipus d'activitat, horari d'assaig…).
- **Veure l'app com un altre membre**: l'administració pot entrar com qualsevol membre per fer proves, només en
  lectura (cap canvi es desa), amb una franja ben visible per tornar a ser ella mateixa.
- **Registre de canvis**: qui ha fet què i quan (respostes d'assistència, arribades, llista, pinyes, activitats,
  membres, configuració…), filtrable, i només dels rols que l'administració triï. Les entrades s'esborren soles
  al cap de 13 mesos.
- **Ajuda** dins l'app: manual per als castellers (instal·lació al mòbil, avisos, assistència, pinyes, àpats, perfil, calendari).
- **Suggeriments sobre l'app**: qualsevol membre envia propostes, errors o comentaris; arriben a tots els
  administradors (safata, correu, push…), que els gestionen i hi poden respondre.
- **Formulari d'inscripció públic** (`/inscripcio`, sense compte): qui vol entrar a la colla hi deixa les seves
  dades (amb límit d'enviaments i protecció contra robots); la junta rep un avís, aprova la sol·licitud (es crea el
  membre i, si vol, se li envia la invitació) o la rebutja, i pot tancar el formulari.
- **Autoritzacions i consentiments**: la junta defineix els documents (amb exemples de drets d'imatge, menors i
  RGPD), veu qui els ha acceptat i qui no, i envia recordatoris. Si canvia el text, cal tornar-los a acceptar.
- **Llistat per a l'assegurança o la federació**: membres actius amb DNI, data de naixement, edat, contacte i data
  d'alta, en pantalla i en CSV, opcionalment només els que han vingut a alguna activitat de la temporada.
- **Inventari de material** (camises, faixes, mocadors…): estoc per article i talla, préstecs a cada membre (des de
  quan i quan l'ha tornat), material de cada membre a la seva fitxa i camises que falten segons la talla de cadascú.
- **Enquestes**: qui envia missatges en crea per a tota la colla o un grup d'avisos (una o diverses respostes,
  anònimes o no, data de tancament), en veu els resultats en directe i recorda-ho a qui no ha votat.

## Tecnologia

- **Servidor**: Node.js 20+, Express, sessions amb cookie segura.
- **Dades**: Cloud Firestore quan es publica a Firebase, o un fitxer JSON local (desenvolupament, proves o servidor propi).
- **Client**: React + Vite, PWA amb service worker (push i funcionament bàsic sense connexió).
- **Canals**: SMTP (Nodemailer), Web Push (VAPID), WhatsApp Cloud API de Meta.

La manera recomanada de publicar-la és **Firebase** (Hosting + Cloud Functions + Firestore), igual que l'app de
tresoreria: una sola comanda, HTTPS inclòs i sense cap servidor a mantenir. També es pot executar en un servidor
propi amb Docker.

## Posada en marxa

```bash
npm install
cp .env.example .env        # edita APP_URL, JWT_SECRET i els canals que vulguis activar
npm run build               # compila el client
npm start                   # http://localhost:3000
```

La primera vegada, l'app demana crear el compte d'administració. Després, des de **Membres** pots donar
d'alta la gent i enviar-los la invitació.

Per provar-ho amb dades de demostració (12 membres i el calendari 2026):

```bash
npm run seed                # usuari admin@colla.cat, contrasenya capgirats2026
```

### Desenvolupament

```bash
npm run dev                 # servidor al 3000 amb recàrrega + client Vite al 5173
npm test                    # proves de l'API
```

### Publicar a Firebase (recomanat)

Cal un projecte de Firebase al **pla Blaze** (pagament per ús): les Cloud Functions de 2a generació i l'enviament
de correus/WhatsApp ho requereixen. Per a una colla el consum queda dins la quota gratuïta.

```bash
npm install -g firebase-tools
firebase login
firebase projects:create colla-capgirats          # o fes servir un projecte existent
cp .firebaserc.example .firebaserc                # i posa-hi l'id del projecte
```

A la consola de Firebase, activa **Firestore** (mode producció, regió `eur3` o `europe-west1`).

Configuració del servidor (es llegeix en desplegar). Crea el fitxer a partir de la plantilla per a Firebase:
`cp server/.env.firebase.example server/.env`. No hi posis `PORT` (Firebase la reserva i el desplegament
falla) ni cap secret: els secrets van al Secret Manager amb les ordres de sota.

```bash
# server/.env  → variables NO secretes
APP_URL=https://colla-capgirats.web.app
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_SECURE=true
SMTP_USER=colla@el-vostre-domini.cat
MAIL_FROM="Castellers de Castellar <colla@el-vostre-domini.cat>"
VAPID_PUBLIC_KEY=...
VAPID_SUBJECT=mailto:colla@el-vostre-domini.cat
REMINDER_HOUR=19

# Secrets (es demanen per pantalla i es guarden a Secret Manager; posa «-» als que no facis servir)
# JWT_SECRET: una clau llarga i aleatòria (p. ex. el resultat d'«openssl rand -base64 48»)
firebase functions:secrets:set JWT_SECRET
firebase functions:secrets:set SMTP_PASS
firebase functions:secrets:set VAPID_PRIVATE_KEY
firebase functions:secrets:set WHATSAPP_TOKEN
```

Rendiment: si l'app triga uns segons a obrir-se quan fa estona que ningú no l'ha feta servir, és l'arrencada en fred
de la funció. Amb `API_MIN_INSTANCES=1` a `server/.env` queda una instància sempre encesa (cost mensual petit a
Google Cloud).

I ja es pot publicar (compila el client, puja el servidor com a funció `api`, el planificador de
recordatoris, les regles de Firestore i el web):

```bash
firebase deploy
```

L'app queda a `https://<projecte>.web.app`. Per usar un domini propi (p. ex. `app.el-vostre-domini.cat`),
afegeix-lo a **Hosting → Afegeix un domini personalitzat** i canvia `APP_URL`.

Els avisos per correu amb Google Workspace: crea la bústia `colla@…`, activa-hi la verificació en dos passos
i genera una **contrasenya d'aplicació**; és el valor de `SMTP_PASS`.

### Docker (servidor propi)

```bash
docker compose up -d --build   # http://localhost:3000, dades a ./data (fitxer JSON)
```

## Configuració dels canals d'avís (`.env`)

| Canal | Variables | Notes |
|---|---|---|
| Correu | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | Gmail amb contrasenya d'aplicació, Brevo, Mailgun, el correu de l'hosting… Sense SMTP, els correus només s'escriuen al log. |
| Push | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Genera les claus amb `npx web-push generate-vapid-keys`. Cal HTTPS. A l'iPhone, l'app s'ha d'afegir a la pantalla d'inici. |
| WhatsApp | `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_TEMPLATE`, `WHATSAPP_TEMPLATE_LANG` (per defecte `ca`), `WHATSAPP_API_VERSION` (per defecte `v23.0`) | Compte de WhatsApp Business a Meta (Cloud API). Per enviar avisos a qui no ha escrit en les últimes 24 h, Meta exigeix una plantilla aprovada amb dos paràmetres (títol i text). |
| Recordatoris | `REMINDER_HOUR` | Hora (0-23) dels recordatoris del dia abans. |

L'estat de cada canal es veu a **Configuració → Canals d'avís**, i tots els enviaments queden a
**Registres → Enviaments** (si un canal no està configurat, hi consta com a «omès»).

### Entrar amb Google

1. A https://console.cloud.google.com/apis/credentials (el mateix projecte de Firebase serveix), crea una
   credencial **ID de client OAuth** de tipus «Aplicació web», amb l'adreça de l'app (p. ex.
   `https://colla-capgirats.web.app`) com a **origen JavaScript autoritzat**.
2. Posa l'ID a `GOOGLE_CLIENT_ID` (no és secret). Apareix el botó «Continua amb Google» a la pantalla d'entrada.
3. Un membre entra amb Google si el seu correu coincideix amb el de la fitxa de membre; no cal invitació ni contrasenya.

## Sincronització de calendaris

Cada membre té a **Notificacions → Sincronitzar calendari** un enllaç personal:
- **iPhone / Mac**: enllaç `webcal://` que obre directament la subscripció al Calendari d'Apple.
- **Google Calendar**: enllaç «Afegeix a Google Calendar» (afegeix el calendari per URL; Google el refresca
  cada unes hores).
- **Outlook** i qualsevol altra app: URL `.ics`.

El calendari es publica amb el fus horari d'Europa/Madrid i inclou, per a cada activitat, la resposta
d'assistència i la posició a la pinya del membre.

## Estructura

```
server/src/
  app.js, index.js        Express i arrencada (servidor propi)
  firebase.js             punt d'entrada per a Cloud Functions (funció «api» i recordatoris)
  data.js                 capa de dades (membres, activitats, assistència, castells, notificacions…)
  store/                  magatzem: Firestore o fitxer JSON, amb la mateixa interfície
  auth.js                 sessions, rols i permisos
  routes/                 auth, membres, esdeveniments (assistència, castells, pinyes), notificacions, calendari, admin
  services/               correu, push, WhatsApp, despatx de notificacions, iCal, recordatoris, plantilles de pinya
  seed.js                 dades de demostració
client/src/
  App.jsx                 rutes i disposició (barra inferior al mòbil, lateral a l'ordinador)
  pages/                  Inici, Calendari, Activitat, Formulari, Pinya, Plantilles (llista i editor), Catàleg de troncs, Castells objectiu, Grups, Membres, Membre/Perfil, Notificacions, Analítica (assistència i castells), Missatge, Suggeriments, Patrocinadors, Ajuda, Configuració i Registres
  components/             targeta d'activitat amb «Vinc/Potser/No», elements d'interfície
client/public/            manifest PWA, service worker, icones
firebase.json             Hosting (client/dist + rewrite /api → funció), Functions (server/), Firestore
```

## Seguretat

- **Dades**: només hi accedeix el servidor; les regles de Firestore deneguen qualsevol accés directe des del navegador.
- **Sessions**: galeta `HttpOnly`, `SameSite=Lax` i `Secure`, de 30 dies (es renova mentre s'usa). Canviar o
  restablir la contrasenya tanca les sessions dels altres dispositius, i des del perfil es poden tancar totes.
  En producció l'app no deixa entrar si `JWT_SECRET` falta o és el d'exemple.
- **Contrasenyes**: bcrypt; mínim 8 caràcters i no de les més habituals. Màxim 8 intents fallits per compte cada
  15 minuts, i 3 correus de recuperació per hora. Els avisos de canvi de contrasenya o de correu arriben per correu.
- **Invitacions i recuperació**: enllaços d'un sol ús, desats només com a hash; les invitacions caduquen als 7 dies i
  no serveixen per a comptes que ja estan activats. Les dades d'un administrador només les canvia l'administració.
- **Navegador**: Content-Security-Policy, protecció contra iframes (clickjacking), `nosniff`, HSTS i comprovació de
  l'origen de les peticions que canvien dades (CSRF). Els enllaços dels avisos només poden ser pàgines de l'app.
- **Dades personals**: DNI, adreça, data de naixement, contacte d'emergència i observacions mèdiques només amb el
  permís «Veure les dades personals»; el contacte de la canalla i les mides, igual. Els tokens interns (calendari,
  Google) no surten mai per l'API.

## Rols i permisos

Hi ha quatre rols de sèrie (Administrador/a, Junta, Tècnica, Casteller/a) i l'administració en pot crear de nous
(«Cap de colla», «Músics»…) a **Configuració → Rols i permisos**, on es marca què pot fer cada rol:

| Permís | Per defecte |
|---|---|
| Veure els membres de la colla (directori i fitxes dels altres) | tothom |
| Veure qui ha confirmat a cada activitat | tothom |
| Veure qui va al tronc (noms, alçades, taula del tronc) | junta, tècnica |
| Veure les dades personals de tothom | junta, tècnica |
| Gestionar activitats (crear, editar, passar llista, missatges d'activitat) | junta, tècnica |
| Preparar castells i pinyes (pissarra, plantilles, castells objectiu) | tècnica |
| Gestionar les dades de tècnica de cada membre (posicions, mides, instruments; el membre no s'ho pot canviar) | tècnica |
| Gestionar membres (altes, rols, invitacions, exportació) | junta |
| Gestionar els patrocinadors | junta |
| Enviar missatges a la colla i grups d'avisos | junta, tècnica |
| Veure estadístiques | junta, tècnica |
| Veure els registres (enviaments i canvis) | junta |

L'administració ho pot fer tot sempre, i és l'única que pot canviar la configuració, els rols i nomenar altres
administradors. Els permisos es comproven al servidor en cada petició.
