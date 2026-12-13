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

export function textToHtml(text, { title, url, urlLabel, colla, color = '#881719' } = {}) {
  const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const body = esc(text).replace(/\n/g, '<br>');
  return `<!doctype html><html><body style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;background:#f5f5f5;padding:24px">
  <div style="max-width:560px;margin:0 auto;background:#fff;border-radius:12px;overflow:hidden;border:1px solid #e5e5e5">
    <div style="background:${color};color:#fff;padding:16px 20px;font-weight:700;font-size:18px">${esc(colla || 'La colla')}</div>
    <div style="padding:20px;color:#222;line-height:1.5">
      ${title ? `<h2 style="margin:0 0 12px;font-size:20px">${esc(title)}</h2>` : ''}
      <p style="margin:0 0 16px">${body}</p>
      ${url ? `<a href="${url}" style="display:inline-block;background:${color};color:#fff;text-decoration:none;padding:10px 18px;border-radius:8px;font-weight:600">${esc(urlLabel || 'Obre l\'aplicació')}</a>` : ''}
    </div>
  </div></body></html>`;
}
