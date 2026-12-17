import { getSetting, membersMap, addNotification, activeMemberIds as _activeMemberIds } from '../data.js';
import { config } from '../config.js';
import { safeJson } from '../auth.js';
import { sendMail, textToHtml, mailEnabled, mailBranding } from './mail.js';
import { sendPushToMember, pushEnabled, pushError } from './push.js';
import { sendWhatsApp, whatsappEnabled } from './whatsapp.js';
import { isEmail } from '../util.js';

export const NOTIF_TYPES = {
  nou_esdeveniment: 'Noves activitats al calendari',
  canvi_esdeveniment: 'Canvis o cancel·lacions d\'activitats',
  recordatori: 'Recordatoris abans de cada activitat',
  pinya: 'Assignació a una pinya o canvi de posició',
  missatge: 'Missatges de la junta i la tècnica',
  cotxe: 'Compartir cotxe: algú s\'apunta al teu cotxe o canvia el teu lloc',
  anunci: 'Anuncis del tauler (només quan qui publica tria avisar)',
  baixa_pinya: 'Baixes de gent col·locada a les pinyes (tècnica)',
  enquesta: 'Enquestes i votacions noves',
  autoritzacio: 'Autoritzacions pendents d\'acceptar',
  inscripcio: 'Sol·licituds d\'alta noves (junta)',
};
export const DEFAULT_PREFS = {
  canals: { email: true, push: true, whatsapp: false },
  tipus: Object.fromEntries(Object.keys(NOTIF_TYPES).map((k) => [k, true])),
};

export function prefsOf(member) {
  const p = safeJson(member.notif_prefs, {});
  return {
    canals: { ...DEFAULT_PREFS.canals, ...(p.canals || {}) },
    tipus: { ...DEFAULT_PREFS.tipus, ...(p.tipus || {}) },
  };
}

export function channelStatus() {
  return { email: mailEnabled(), push: pushEnabled(), whatsapp: whatsappEnabled(), push_motiu: pushEnabled() ? '' : pushError() };
}

const insertLog = (row) => addNotification(row);

/**
 * Envia una notificació a un conjunt de membres pels canals que tinguin activats.
 * @param {object} o
 * @param {number[]} o.memberIds
 * @param {string} o.tipus  clau de NOTIF_TYPES o 'sistema'
 * @param {string} o.titol
 * @param {string} o.cos
 * @param {string} [o.url]  ruta relativa dins l'app (p. ex. /esdeveniments/12)
 * @param {boolean} [o.force]  ignora les preferències de tipus (p. ex. invitacions)
 */
export async function notify({ memberIds, tipus, titol, cos, url = '', force = false, event = null }) {
  const ids = [...new Set(memberIds)].filter(Boolean).map(String);
  if (!ids.length) return { total: 0 };
  const members = [...(await membersMap(ids)).values()].filter((m) => m.actiu);
  const colla = await getSetting('nom_colla', 'La colla');
  const marca = await mailBranding();
  const color = await getSetting('color_primari', '#881719');
  const fullUrl = url ? `${config.appUrl}${url.startsWith('/') ? '' : '/'}${url}` : config.appUrl;
  const results = { total: members.length, email: 0, push: 0, whatsapp: 0, errors: 0 };
  // Resum de l'activitat relacionada, desat amb la notificació perquè la safata el mostri sense consultes
  const ev = event ? { event_id: event.id, event_titol: event.titol, event_tipus: event.tipus, event_data: event.data, event_hora: event.hora_inici || '', event_lloc: event.lloc || '' } : {};

  /** Envia a un membre per tots els seus canals (en paral·lel) i ho registra */
  const enviaA = async (m) => {
    if (m.bloquejat) return; // sense accés a l'app: tampoc avisos
    const prefs = prefsOf(m);
    // Safata d'entrada dins l'app: sempre
    await insertLog({ member_id: m.id, canal: 'app', tipus, titol, cos, url, estat: 'enviat', error: '', ...ev });
    if (!force && tipus in NOTIF_TYPES && !prefs.tipus[tipus]) return;

    const tasks = [];
    if (prefs.canals.email && isEmail(m.email)) {
      tasks.push(['email', () => sendMail({
        to: m.email, subject: `[${colla}] ${titol}`, text: `${cos}\n\n${fullUrl}`,
        html: textToHtml(cos, { title: titol, url: fullUrl, ...marca }),
      })]);
    }
    if (prefs.canals.push) {
      tasks.push(['push', () => sendPushToMember(m.id, { title: titol, body: cos, url: fullUrl, tag: `${tipus}-${url}` })]);
    }
    if (prefs.canals.whatsapp && m.telefon) {
      tasks.push(['whatsapp', () => sendWhatsApp(m.telefon, { title: `${colla} · ${titol}`, text: cos, url: fullUrl })]);
    }
    await Promise.all(tasks.map(async ([canal, fn]) => {
      try {
        const r = await fn();
        // sense el canal configurat (SMTP, push, WhatsApp) no s'envia res: consta com a omès
        const motiu = r?.simulated ? 'canal no configurat' : r?.skipped || '';
        const estat = motiu ? 'omès' : 'enviat';
        await insertLog({ member_id: m.id, canal, tipus, titol, cos, url, estat, error: motiu });
        if (estat === 'enviat') results[canal]++;
      } catch (e) {
        results.errors++;
        await insertLog({ member_id: m.id, canal, tipus, titol, cos, url, estat: 'error', error: String(e.message || e).slice(0, 500) });
        console.error(`[notify:${canal}] membre ${m.id}:`, e.message);
      }
    }));
  };
  // De 10 en 10: prou ràpid per a enviaments a tota la colla i sense saturar el correu
  for (let i = 0; i < members.length; i += 10) await Promise.all(members.slice(i, i + 10).map(enviaA));
  return results;
}

/** Tots els membres actius (opcionalment només amb compte creat) */
export const activeMemberIds = _activeMemberIds;
