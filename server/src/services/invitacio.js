import { config } from '../config.js';
import { getSetting, updateMember, teCompte } from '../data.js';
import { token, isEmail, hashToken } from '../util.js';
import { sendMail, textToHtml, mailBranding } from './mail.js';

/**
 * Envia (o reenvia) la invitació per crear el compte a un membre. Token nou a cada enviament (les invitacions
 * anteriors deixen de valer), desat només com a hash i vàlid 7 dies.
 * Retorna { simulated, url }: l'enllaç només s'hauria de mostrar quan no s'ha pogut enviar per correu.
 * Llença un error amb `status` si el membre no es pot convidar, o amb `url` si el correu ha fallat.
 * @param {object} m membre
 * @param {object} convidador qui convida (per al text del correu)
 */
export async function enviaInvitacio(m, convidador) {
  const err = (status, msg) => Object.assign(new Error(msg), { status });
  if (!isEmail(m.email)) throw err(400, 'Aquest membre no té un correu electrònic vàlid');
  // Només per activar un compte nou: qui ja en té entra amb la seva contrasenya, amb Google o amb «He oblidat la contrasenya»
  if (teCompte(m)) throw err(400, 'Aquest membre ja té compte. Si no pot entrar, que faci servir «He oblidat la contrasenya».');
  const t = token();
  await updateMember(m.id, { invite_token: null, invite_hash: hashToken(t), invite_expires: new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString() });
  const url = `${config.appUrl}/invitacio/${t}`;
  const colla = await getSetting('nom_colla');
  const text = `Hola ${m.nom},\n\n${convidador?.nom || 'La junta'} t'ha convidat a l'aplicació de ${colla}. Amb ella podràs veure el calendari d'assaigs i actuacions, confirmar si vens, consultar la teva posició a la pinya i mantenir les teves dades de contacte al dia.\n\nPer crear el teu compte, obre aquest enllaç i tria una contrasenya:\n\n${url}`;
  try {
    const r = await sendMail({ to: m.email, subject: `[${colla}] Invitació a l'aplicació de la colla`, text, html: textToHtml(text, { title: 'Benvingut/da a l\'app de la colla', url, urlLabel: 'Crea el meu compte', ...(await mailBranding()) }) });
    return { simulated: !!r?.simulated, url };
  } catch (e) { throw Object.assign(err(500, `No s'ha pogut enviar el correu: ${e.message}`), { url }); }
}
