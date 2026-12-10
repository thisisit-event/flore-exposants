// FLORE 2027 · Edge Function « notifier-exposants » : avis e-mail « comme les banques »
//
// Quand FLORE écrit à un exposant (réponse à son message, demande de complément, message en haut de son espace),
// la base met un avis en file (table notifications, migration exposants_echanges). Cette fonction envoie, pour chaque
// exposant en attente, UN e-mail depuis contact@flore-festival.fr qui dit seulement :
// « Vous avez un nouveau message dans votre espace exposant », avec un bouton vers l'espace.
// Jamais le contenu du message. Rien ne part tant que parametres.notifications_actives est faux (la base ne renvoie
// alors rien), ni vers un exposant à l'accès fermé, ni plus d'une fois toutes les 30 minutes au même exposant.
//
// Secrets de la fonction (saisis par Morgan, jamais dans le dépôt) :
//   SMTP_MOT_DE_PASSE  mot de passe d'application de la boîte contact@flore-festival.fr (Infomaniak)
//   NOTIF_CLE          clé longue et aléatoire, attendue dans l'en-tête « x-flore-cle » de chaque appel
// Fournis par Supabase : SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.
// Facultatifs : SMTP_HOTE (mail.infomaniak.com), SMTP_PORT (465), SMTP_UTILISATEUR (contact@flore-festival.fr),
//   ESPACE_URL (https://exposants.flore-festival.fr).
// Appel : POST avec l'en-tête x-flore-cle (planifié toutes les 5 minutes). Réponse : { envoyes, echecs }. Déployer avec --no-verify-jwt : la clé x-flore-cle tient lieu de contrôle.
import { createClient } from 'npm:@supabase/supabase-js@2.119.0';
import nodemailer from 'npm:nodemailer@6.9.16';

const env = (k: string, d = '') => Deno.env.get(k) ?? d;
const ESPACE = env('ESPACE_URL', 'https://exposants.flore-festival.fr');
const EXPEDITEUR = env('SMTP_UTILISATEUR', 'contact@flore-festival.fr');

const OBJET = 'Nouveau message dans votre espace exposant FLORE';
const TEXTE = [
  'Bonjour,',
  '',
  'Vous avez un nouveau message dans votre espace exposant FLORE.',
  '',
  'Pour le lire, connectez-vous à votre espace : ' + ESPACE + '/#/demandes',
  '',
  'Par sécurité, cet e-mail ne contient pas le message.',
  '',
  'L\'équipe FLORE',
].join('\n');
const HTML = `<!doctype html><html lang="fr"><body style="margin:0;background:#F5F1E8;font-family:Arial,Helvetica,sans-serif;color:#163657">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F5F1E8;padding:32px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#FFFFFF;border:1px solid #E2DCCD;border-radius:6px">
<tr><td style="padding:28px 28px 8px;font-size:13px;letter-spacing:.04em;text-transform:uppercase;color:#5B6B7C">FLORE Festival 2027</td></tr>
<tr><td style="padding:0 28px 8px;font-size:20px;font-weight:bold">Vous avez un nouveau message dans votre espace exposant</td></tr>
<tr><td style="padding:0 28px 20px;font-size:15px;line-height:1.5">Connectez-vous à votre espace pour le lire. Par sécurité, cet e-mail ne contient pas le message.</td></tr>
<tr><td style="padding:0 28px 28px"><a href="${ESPACE}/#/demandes" style="display:inline-block;background:#163657;color:#FFFFFF;text-decoration:none;font-weight:bold;padding:12px 20px;border-radius:4px">Ouvrir mon espace exposant</a></td></tr>
<tr><td style="padding:16px 28px;border-top:1px solid #E2DCCD;font-size:12px;color:#5B6B7C">L'équipe FLORE · samedi 17 avril 2027, Ainterexpo, Bourg-en-Bresse</td></tr>
</table></td></tr></table></body></html>`;

function egal(a: string, b: string) {
  if (!a || !b || a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
const json = (corps: unknown, status = 200) =>
  new Response(JSON.stringify(corps), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ erreur: 'POST attendu' }, 405);
  if (!egal(req.headers.get('x-flore-cle') ?? '', env('NOTIF_CLE'))) return json({ erreur: 'Accès refusé' }, 401);
  const motDePasse = env('SMTP_MOT_DE_PASSE');
  if (!motDePasse) return json({ erreur: 'Secret SMTP_MOT_DE_PASSE absent' }, 500);

  const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
  const { data: lots, error } = await db.rpc('notifications_a_envoyer');
  if (error) return json({ erreur: error.message }, 500);
  if (!lots || !lots.length) return json({ envoyes: 0, echecs: 0 });

  const smtp = nodemailer.createTransport({
    host: env('SMTP_HOTE', 'mail.infomaniak.com'), port: Number(env('SMTP_PORT', '465')), secure: true,
    auth: { user: EXPEDITEUR, pass: motDePasse },
  });
  let envoyes = 0, echecs = 0;
  for (const l of lots as { exposant_id: string; emails: string[]; ids: string[] }[]) {
    try {
      await smtp.sendMail({ from: { name: 'FLORE Festival', address: EXPEDITEUR }, to: l.emails, subject: OBJET, text: TEXTE, html: HTML });
      await db.rpc('notifications_marquer', { p_ids: l.ids });
      envoyes++;
    } catch (e) {
      await db.rpc('notifications_marquer', { p_ids: l.ids, p_erreur: String((e as Error)?.message ?? e).slice(0, 500) });
      echecs++;
    }
  }
  return json({ envoyes, echecs });
});
