import { listEvents, attendanceByEvent, reminderSent, markReminder, activeMemberIds, store } from '../data.js';
import { config } from '../config.js';
import { notify } from './notify.js';
import { todayStr, addDays, fmtDataLlarga } from '../util.js';
import { TIPUS_LABEL } from './ics.js';
import { netejaAuditoria } from './auditoria.js';

/**
 * Recordatoris automàtics:
 *  - "dema": el dia abans de cada activitat, a REMINDER_HOUR, a tothom que ha dit que ve o no ha respost.
 *  - "limit": 24h abans que tanqui el termini de confirmació, als qui no han respost.
 */
export async function runReminders(now = new Date()) {
  const sent = [];
  const already = reminderSent;
  const mark = markReminder;

  // Neteja del registre de canvis (un cop al dia): s'esborra el que té més de 13 mesos
  const avui = todayStr();
  if (!(await already('neteja_auditoria', avui))) {
    await mark('neteja_auditoria', avui);
    const n = await netejaAuditoria(13, now);
    // comptadors d'intents ja caducats
    for (const r of await store.query('limits', { where: [['fins', '<', Date.now()]] })) await store.delete('limits', r.id);
    if (n) sent.push({ kind: 'neteja_auditoria', n });
  }

  // Recordatori del dia abans
  if (now.getHours() >= config.reminderHour) {
    const dema = addDays(todayStr(), 1);
    const events = (await listEvents({ from: dema, to: dema, visibleOnly: true })).filter((e) => !e.cancelat);
    for (const ev of events) {
      if (await already(ev.id, 'dema')) continue;
      const noVenen = new Set((await attendanceByEvent(ev.id)).filter((r) => r.resposta === 'no').map((r) => r.member_id));
      const ids = (await activeMemberIds({ withAccount: true })).filter((id) => !noVenen.has(id));
      const quan = [fmtDataLlarga(ev.data), ev.convocatoria_hora ? `convocatòria a les ${ev.convocatoria_hora}` : ev.hora_inici ? `a les ${ev.hora_inici}` : ''].filter(Boolean).join(', ');
      const etiq = ev.tipus === 'altres' ? 'Activitat' : TIPUS_LABEL[ev.tipus] || 'Activitat';
      await mark(ev.id, 'dema'); // abans d'enviar: si l'enviament es talla, no es tornarà a enviar a tothom
      await notify({
        memberIds: ids, tipus: 'recordatori',
        titol: `Demà ${etiq.toLowerCase()}: ${ev.titol}`,
        cos: `${etiq} ${quan}${ev.lloc ? ` · ${ev.lloc}` : ''}${ev.convocatoria_lloc ? ` (punt de trobada: ${ev.convocatoria_lloc})` : ''}.`,
        url: `/esdeveniments/${ev.id}`, event: ev,
      });
      sent.push({ event: ev.id, kind: 'dema', n: ids.length });
    }
  }

  // Recordatori de termini de confirmació (als que no han respost)
  const in24h = new Date(now.getTime() + 24 * 3600 * 1000);
  const fmtLocal = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const lo = fmtLocal(now), hi = fmtLocal(in24h);
  const pendents = (await listEvents({ from: todayStr(), visibleOnly: true })).filter((e) => e.limit_confirmacio && e.limit_confirmacio > lo && e.limit_confirmacio <= hi && !e.cancelat && e.assistencia_oberta);
  for (const ev of pendents) {
    if (await already(ev.id, 'limit')) continue;
    const responded = new Set((await attendanceByEvent(ev.id)).map((r) => r.member_id));
    const ids = (await activeMemberIds({ withAccount: true })).filter((id) => !responded.has(id));
    await mark(ev.id, 'limit');
    if (ids.length) {
      await notify({
        memberIds: ids, tipus: 'recordatori',
        titol: `Encara no has dit si vens: ${ev.titol}`,
        cos: `El termini per confirmar l'assistència a «${ev.titol}» (${fmtDataLlarga(ev.data)}) acaba aviat. Digues-nos si vindràs!`,
        url: `/esdeveniments/${ev.id}`, event: ev,
      });
    }
    sent.push({ event: ev.id, kind: 'limit', n: ids.length });
  }
  return sent;
}

export function startScheduler() {
  const tick = () => runReminders().catch((e) => console.error('[scheduler]', e));
  setTimeout(tick, 15 * 1000);
  setInterval(tick, 10 * 60 * 1000);
}
