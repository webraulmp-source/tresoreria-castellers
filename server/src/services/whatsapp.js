import { config } from '../config.js';

export function whatsappEnabled() { return !!(config.whatsapp.token && config.whatsapp.phoneNumberId); }

/**
 * Envia un missatge de WhatsApp via Meta WhatsApp Cloud API.
 * Nota: fora de la finestra de 24h des de l'últim missatge de l'usuari, Meta només
 * accepta missatges de plantilla aprovada. Si WHATSAPP_TEMPLATE està definit s'usa
 * una plantilla amb dos paràmetres de cos: {{1}} títol i {{2}} text.
 */
/** Meta rebutja paràmetres de plantilla amb salts de línia, tabulacions o més de 4 espais seguits */
export const paramPlantilla = (s, max = 900) => String(s ?? '').replace(/\s*[\r\n\t]+\s*/g, ' · ').replace(/ {4,}/g, '   ').trim().slice(0, max) || '-';

export async function sendWhatsApp(phone, { title, text, url }) {
  if (!whatsappEnabled()) {
    console.log(`[whatsapp:simulat] a ${phone} — ${title}\n${text}`);
    return { simulated: true };
  }
  const to = String(phone).replace(/[^\d]/g, '');
  const endpoint = `https://graph.facebook.com/${config.whatsapp.apiVersion}/${config.whatsapp.phoneNumberId}/messages`;
  const body = config.whatsapp.template
    ? {
      messaging_product: 'whatsapp', to, type: 'template',
      template: {
        name: config.whatsapp.template,
        language: { code: config.whatsapp.templateLang },
        components: [{ type: 'body', parameters: [{ type: 'text', text: paramPlantilla(title, 200) }, { type: 'text', text: paramPlantilla(`${text}${url ? ` ${url}` : ''}`) }] }],
      },
    }
    : { messaging_product: 'whatsapp', to, type: 'text', text: { body: `*${title}*\n${text}${url ? `\n${url}` : ''}` } };

  const r = await fetch(endpoint, {
    method: 'POST',
    headers: { Authorization: `Bearer ${config.whatsapp.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`WhatsApp API ${r.status}: ${await r.text()}`);
  return await r.json();
}
