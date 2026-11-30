import { db } from '../db.js';
import { config } from '../config.js';
import { notify, activeMemberIds } from './notify.js';
import { todayStr, addDays, fmtDataLlarga } from '../util.js';
import { TIPUS_LABEL } from './ics.js';

/**
 * Recordatoris automàtics:
 *  - "dema": el dia abans de cada activitat, a REMINDER_HOUR, a tothom que ha dit que ve o no ha respost.
 *  - "limit": 24h abans que tanqui el termini de confirmació, als qui no han respost.
 */
export async function runReminders(now = new Date()) {
  const sent = [];
  const already = (id, kind) => db.prepare('SELECT 1 FROM reminders_sent WHERE event_id = ? AND kind = ?').get(id, kind);
  const mark = (id, kind) => db.prepare('INSERT OR IGNORE INTO reminders_sent(event_id, kind) VALUES (?, ?)').run(id, kind);

  // Recordatori del dia abans
  if (now.getHours() >= config.reminderHour) {
    const dema = addDays(todayStr(), 1);
    const events = db.prepare('SELECT * FROM events WHERE data = ? AND visible = 1 AND cancelat = 0').all(dema);
    for (const ev of events) {
      if (already(ev.id, 'dema')) continue;
      const noVenen = new Set(db.prepare("SELECT member_id FROM attendance WHERE event_id = ? AND resposta = 'no'").all(ev.id).map((r) => r.member_id));
      const ids = activeMemberIds({ withAccount: true }).filter((id) => !noVenen.has(id));
      const quan = [fmtDataLlarga(ev.data), ev.convocatoria_hora ? `convocatòria a les ${ev.convocatoria_hora}` : ev.hora_inici ? `a les ${ev.hora_inici}` : ''].filter(Boolean).join(', ');
      await notify({
        memberIds: ids, tipus: 'recordatori',
        titol: `Demà: ${ev.titol}`,
        cos: `${TIPUS_LABEL[ev.tipus] || 'Activitat'} ${quan}${ev.lloc ? ` · ${ev.lloc}` : ''}${ev.convocatoria_lloc ? ` (punt de trobada: ${ev.convocatoria_lloc})` : ''}.`,
        url: `/esdeveniments/${ev.id}`,
      });
      mark(ev.id, 'dema');
      sent.push({ event: ev.id, kind: 'dema', n: ids.length });
    }
  }

  // Recordatori de termini de confirmació (als que no han respost)
  const in24h = new Date(now.getTime() + 24 * 3600 * 1000);
  const fmtLocal = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const pendents = db.prepare(`SELECT * FROM events WHERE limit_confirmacio IS NOT NULL AND limit_confirmacio > ? AND limit_confirmacio <= ?
    AND visible = 1 AND cancelat = 0 AND assistencia_oberta = 1`).all(fmtLocal(now), fmtLocal(in24h));
  for (const ev of pendents) {
    if (already(ev.id, 'limit')) continue;
    const responded = new Set(db.prepare('SELECT member_id FROM attendance WHERE event_id = ?').all(ev.id).map((r) => r.member_id));
    const ids = activeMemberIds({ withAccount: true }).filter((id) => !responded.has(id));
    if (ids.length) {
      await notify({
        memberIds: ids, tipus: 'recordatori',
        titol: `Encara no has dit si vens: ${ev.titol}`,
        cos: `El termini per confirmar l'assistència a «${ev.titol}» (${fmtDataLlarga(ev.data)}) acaba aviat. Digues-nos si vindràs!`,
        url: `/esdeveniments/${ev.id}`,
      });
    }
    mark(ev.id, 'limit');
    sent.push({ event: ev.id, kind: 'limit', n: ids.length });
  }
  return sent;
}

export function startScheduler() {
  const tick = () => runReminders().catch((e) => console.error('[scheduler]', e));
  setTimeout(tick, 15 * 1000);
  setInterval(tick, 10 * 60 * 1000);
}
