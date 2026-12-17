import nodemailer from 'nodemailer';
import { config } from '../config.js';

let transporter = null;
export function mailEnabled() { return !!config.smtp.host; }

function getTransporter() {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.secure,
      pool: true, maxConnections: 3, // els enviaments massius reaprofiten connexions (Gmail limita les simultànies)
      auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined,
    });
  }
  return transporter;
}

export async function sendMail({ to, subject, text, html }) {
  if (!mailEnabled()) {
    console.log(`[mail:simulat] a ${to} — ${subject}\n${text}`);
    return { simulated: true };
  }
  return getTransporter().sendMail({ from: config.smtp.from, to, subject, text, html: html || textToHtml(text) });
}

/** Marca dels correus: nom, color, logo, peu i web, des de la configuració de la colla */
export async function mailBranding() {
  const { getSetting } = await import('../data.js');
  return { colla: await getSetting('nom_colla'), color: await getSetting('color_primari'), peu: await getSetting('correu_peu'), web: await getSetting('web_url'), logo: `${config.appUrl}/logo-small.png` };
}

/**
 * Plantilla HTML dels correus: capçalera amb el logo i el nom de la colla sobre el color principal, títol, text,
 * botó i peu. Es força el mode clar (meta color-scheme) i tot porta colors explícits perquè els clients de correu
 * en mode fosc (Apple Mail, Gmail) no els canviïn.
 */
export function textToHtml(text, { title, url, urlLabel, colla, color = '#881719', logo, peu, web } = {}) {
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const body = esc(text).replace(/\n/g, '<br>');
  const c = /^#[0-9a-f]{6}$/i.test(color || '') ? color : '#881719';
  const nom = esc(colla || 'La colla');
  return `<!doctype html><html lang="ca"><head><meta charset="utf-8"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><style>:root{color-scheme:light}</style></head>
<body bgcolor="#f5f2f0" style="margin:0;padding:24px 12px;background:#f5f2f0;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f5f2f0" style="background:#f5f2f0"><tr><td align="center">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="max-width:560px;width:100%;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e4dedc">
  <tr><td bgcolor="${c}" style="background:${c};padding:16px 20px">
    <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
      ${logo ? `<td style="padding-right:12px"><img src="${esc(logo)}" width="44" height="44" alt="" style="display:block;width:44px;height:44px;border-radius:8px;background:#ffffff"></td>` : ''}
      <td style="color:#ffffff;font-weight:700;font-size:18px;line-height:1.2"><span style="color:#ffffff">${nom}</span></td>
    </tr></table>
  </td></tr>
  <tr><td bgcolor="#ffffff" style="background:#ffffff;padding:22px 20px;color:#222222;font-size:16px;line-height:1.5">
    ${title ? `<h2 style="margin:0 0 12px;font-size:20px;line-height:1.25;color:#222222">${esc(title)}</h2>` : ''}
    <p style="margin:0 0 18px;color:#222222">${body}</p>
    ${url ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="${c}" style="background:${c};border-radius:8px"><a href="${esc(url)}" style="display:inline-block;padding:11px 18px;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px"><span style="color:#ffffff">${esc(urlLabel || 'Obre l\'aplicació')}</span></a></td></tr></table>` : ''}
  </td></tr>
  <tr><td bgcolor="#faf7f6" style="background:#faf7f6;padding:14px 20px;color:#6b6b6b;font-size:12px;line-height:1.5;border-top:1px solid #e4dedc">
    ${peu ? `<div style="color:#6b6b6b;margin-bottom:6px">${esc(peu).replace(/\n/g, '<br>')}</div>` : ''}
    <div style="color:#6b6b6b">${nom}${web ? ` · <a href="${esc(web)}" style="color:${c};text-decoration:none">${esc(web.replace(/^https?:\/\//, ''))}</a>` : ''} · <a href="${esc(config.appUrl)}/notificacions" style="color:${c};text-decoration:none">preferències d'avisos</a></div>
  </td></tr>
</table>
</td></tr></table>
</body></html>`;
}
