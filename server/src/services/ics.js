import { config } from '../config.js';
import { getSetting } from '../data.js';

const esc = (s) => String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r\n|\r|\n/g, '\\n');
const pad = (n) => String(n).padStart(2, '0');

function fold(line) {
  // RFC 5545: línies de màxim 75 octets
  const out = [];
  let s = line;
  while (Buffer.byteLength(s, 'utf8') > 74) {
    let i = 74;
    while (i > 0 && Buffer.byteLength(s.slice(0, i), 'utf8') > 74) i--;
    out.push(s.slice(0, i));
    s = ' ' + s.slice(i);
  }
  out.push(s);
  return out.join('\r\n');
}

function dtLocal(date, time) {
  const [y, m, d] = date.split('-').map(Number);
  if (!time) return null;
  const [hh, mm] = time.split(':').map(Number);
  return `${y}${pad(m)}${pad(d)}T${pad(hh)}${pad(mm || 0)}00`;
}
function dtStamp() {
  const d = new Date();
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
}
function addHours(time, h) {
  const [hh, mm] = time.split(':').map(Number);
  const t = Math.min(23 * 60 + 59, hh * 60 + (mm || 0) + h * 60);
  return `${pad(Math.floor(t / 60))}:${pad(t % 60)}`;
}

const VTIMEZONE = [
  'BEGIN:VTIMEZONE', 'TZID:Europe/Madrid', 'X-LIC-LOCATION:Europe/Madrid',
  'BEGIN:DAYLIGHT', 'TZOFFSETFROM:+0100', 'TZOFFSETTO:+0200', 'TZNAME:CEST', 'DTSTART:19700329T020000', 'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU', 'END:DAYLIGHT',
  'BEGIN:STANDARD', 'TZOFFSETFROM:+0200', 'TZOFFSETTO:+0100', 'TZNAME:CET', 'DTSTART:19701025T030000', 'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU', 'END:STANDARD',
  'END:VTIMEZONE',
];

export const TIPUS_LABEL = {
  assaig: 'Assaig', actuacio: 'Actuació', diada: 'Diada', collaboracio: 'Col·laboració',
  reunio: 'Reunió', social: 'Acte social', altres: 'Altres',
};

/** Genera un VEVENT. extra = { estat (resposta assistència), posicions [] } */
export function eventToVevent(ev, extra = {}) {
  const uid = `event-${ev.id}@${new URL(config.appUrl).host}`;
  const start = ev.hora_inici ? dtLocal(ev.data, ev.hora_inici) : null;
  const end = ev.hora_inici ? dtLocal(ev.data, ev.hora_fi || addHours(ev.hora_inici, 2)) : null;
  const descLines = [];
  if (ev.descripcio) descLines.push(ev.descripcio);
  if (ev.convocatoria_hora || ev.convocatoria_lloc) descLines.push(`Convocatòria: ${[ev.convocatoria_hora, ev.convocatoria_lloc].filter(Boolean).join(' · ')}`);
  if (ev.transport) descLines.push(`Transport: ${ev.transport}`);
  if (ev.castells_previstos) descLines.push(`Castells previstos: ${ev.castells_previstos}`);
  if (ev.maps_url) descLines.push(`Mapa: ${ev.maps_url}`);
  if (extra.estat) descLines.push(`La teva resposta: ${{ si: 'Vinc', no: 'No vinc', potser: 'Potser' }[extra.estat] || extra.estat}`);
  if (extra.posicions?.length) descLines.push(`La teva posició: ${extra.posicions.join(', ')}`);
  descLines.push(`${config.appUrl}/esdeveniments/${ev.id}`);
  const prefix = ev.cancelat ? 'CANCEL·LAT: ' : '';
  const lines = [
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${dtStamp()}`,
    `SEQUENCE:${Math.floor(new Date(ev.updated_at + 'Z').getTime() / 1000) % 2147483647}`,
    start ? `DTSTART;TZID=Europe/Madrid:${start}` : `DTSTART;VALUE=DATE:${ev.data.replace(/-/g, '')}`,
    end ? `DTEND;TZID=Europe/Madrid:${end}` : `DTEND;VALUE=DATE:${nextDay(ev.data)}`,
    `SUMMARY:${esc(prefix + `${TIPUS_LABEL[ev.tipus] || ''}: ${ev.titol}`)}`,
    `LOCATION:${esc([ev.lloc, ev.adreca, ev.poblacio].filter(Boolean).join(', '))}`,
    `DESCRIPTION:${esc(descLines.join('\n'))}`,
    `URL:${config.appUrl}/esdeveniments/${ev.id}`,
    `CATEGORIES:${esc(TIPUS_LABEL[ev.tipus] || ev.tipus)}`,
    `STATUS:${ev.cancelat ? 'CANCELLED' : 'CONFIRMED'}`,
  ];
  if (extra.estat === 'no') lines.push('TRANSP:TRANSPARENT');
  lines.push('END:VEVENT');
  return lines.map(fold).join('\r\n');
}
function nextDay(date) {
  const d = new Date(date + 'T12:00:00');
  d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
}

export async function buildCalendar(events, { name, extraFor = () => ({}) } = {}) {
  const colla = await getSetting('nom_colla', 'Colla');
  const head = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:-//${esc(colla)}//App de la colla//CA`,
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${esc(name || colla)}`,
    'X-WR-TIMEZONE:Europe/Madrid',
    'X-PUBLISHED-TTL:PT1H',
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
    ...VTIMEZONE,
  ].map(fold).join('\r\n');
  const body = events.map((ev) => eventToVevent(ev, extraFor(ev))).join('\r\n');
  return `${head}\r\n${body}\r\nEND:VCALENDAR\r\n`;
}
