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
- **Perfil**: dades de contacte, dades personals, talla de camisa, mides (alçada completa, fins a l'espatlla i amb
  les mans alçades), posicions habituals, contacte d'emergència.
- **Mapa**: cada activitat pot tenir un enllaç de Google Maps, amb mapa incrustat i botó «Com arribar-hi».
- **Sincronització de calendari** amb iPhone/iPad/Mac, Google Calendar, Outlook o qualsevol app (feed iCal personal
  que inclou la resposta d'assistència i la posició a la pinya de cada activitat).
- **Notificacions** a la safata de l'app i, segons les preferències de cadascú, per correu, push o WhatsApp.
- S'instal·la al mòbil com una app (Android i iPhone).

**Per a la tècnica**
- Crear castells per a cada activitat (3d7, 4d7a, p5, 2d8f…) amb la plantilla de posicions generada automàticament.
- Assignar castellers a les posicions (preferentment entre els que han confirmat), moure posicions al diagrama,
  afegir-ne de noves i avisar cada casteller de la seva posició.
- Taula del tronc amb l'alçada fins a l'espatlla de cada casteller, l'acumulada per pis i la diferència entre rengles.
- Passar llista (amb hora d'arribada) i consultar estadístiques d'assistència per membre i temporada.
- Registrar el resultat de cada castell (descarregat, carregat, intent…).

**Per a la junta / administració**
- Alta i baixa de membres, rols (administrador, junta, tècnica, casteller), canalla amb tutor/a.
- Invitacions per correu per crear el compte; recuperació de contrasenya.
- Crear d'un cop tots els assaigs setmanals de la temporada.
- Enviar missatges a tota la colla, a un grup o als que no han respost una activitat.
- Recordatoris automàtics el dia abans de cada activitat i abans del termini de confirmació.
- Exportació de membres a CSV, configuració de la colla (nom, color, horari d'assaig…).

## Tecnologia

- **Servidor**: Node.js 20+, Express, SQLite (`better-sqlite3`), sessions amb cookie segura.
- **Client**: React + Vite, PWA amb service worker (push i funcionament bàsic sense connexió).
- **Canals**: SMTP (Nodemailer), Web Push (VAPID), WhatsApp Cloud API de Meta.

Tot és un sol procés Node amb una base de dades en un fitxer: es pot desplegar en qualsevol VPS petit,
Raspberry Pi, Railway, Fly.io, Render… Només cal servir-ho per HTTPS perquè les notificacions push funcionin.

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

### Docker

```bash
docker compose up -d --build   # http://localhost:3000, dades a ./data
```

## Configuració dels canals d'avís (`.env`)

| Canal | Variables | Notes |
|---|---|---|
| Correu | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | Gmail amb contrasenya d'aplicació, Brevo, Mailgun, el correu de l'hosting… Sense SMTP, els correus només s'escriuen al log. |
| Push | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Genera les claus amb `npx web-push generate-vapid-keys`. Cal HTTPS. A l'iPhone, l'app s'ha d'afegir a la pantalla d'inici. |
| WhatsApp | `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_TEMPLATE` | Compte de WhatsApp Business a Meta (Cloud API). Per enviar avisos a qui no ha escrit en les últimes 24 h, Meta exigeix una plantilla aprovada amb dos paràmetres (títol i text). |
| Recordatoris | `REMINDER_HOUR` | Hora (0-23) dels recordatoris del dia abans. |

L'estat de cada canal es veu a **Configuració → Canals d'avís**, i tots els enviaments queden al
**Registre d'enviaments**.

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
  app.js, index.js        Express i arrencada
  db.js                   esquema SQLite i configuració
  auth.js                 sessions, rols i permisos
  routes/                 auth, membres, esdeveniments (assistència, castells, pinyes), notificacions, calendari, admin
  services/               correu, push, WhatsApp, despatx de notificacions, iCal, recordatoris, plantilles de pinya
  seed.js                 dades de demostració
client/src/
  App.jsx                 rutes i disposició (barra inferior al mòbil, lateral a l'ordinador)
  pages/                  Inici, Calendari, Activitat, Formulari, Pinya, Membres, Membre/Perfil, Notificacions, Assistència, Missatge, Configuració
  components/             targeta d'activitat amb «Vinc/Potser/No», elements d'interfície
client/public/            manifest PWA, service worker, icones
```

## Rols

| Rol | Pot |
|---|---|
| Casteller/a | veure el calendari, respondre assistència, veure pinyes, editar el seu perfil i preferències |
| Tècnica | a més: crear i editar activitats, castells i pinyes, passar llista, enviar missatges, veure estadístiques |
| Junta | a més: gestionar membres i invitacions, exportar CSV |
| Administrador/a | tot, inclosa la configuració de la colla i les plantilles |
