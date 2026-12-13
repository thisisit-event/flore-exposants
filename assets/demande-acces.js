// FLORE 2027 · Fenêtre « Demander l'accès », commune aux pages de connexion (exposant, partenaire, équipe).
// L'adresse n'a pas encore d'accès : la personne laisse son nom, FLORE valide dans le Dashboard et le code part de là.
// La base n'accepte la demande que si Morgan a ouvert la fenêtre (parametres.demandes_acces_ouvertes) ;
// sinon la personne voit l'adresse de contact. ?demo : rien n'est envoyé.
(function () {
  'use strict';
  var C = window.FLORE_CONFIG, DEMO = /[?&]demo\b/.test(location.search), client = null;
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var TEXTES = {
    exposant: { struct: 'Nom de votre structure', aide: 'Boulangerie, marque, restaurant…', msg: 'Ce que vous proposez (facultatif)' },
    partenaire: { struct: 'Votre entreprise', aide: '', msg: 'Votre rôle dans le partenariat (facultatif)' },
    equipe: { struct: '', aide: '', msg: 'Ce qui vous donne envie de rejoindre l\'équipe (facultatif)', msgTu: 'Ce qui te donne envie de rejoindre l\'équipe (facultatif)' },
    presse: { struct: 'Votre média', aide: 'Journal, radio, télévision, site, podcast…', msg: 'Votre sujet ou votre besoin (facultatif)' }
  };

  async function envoyer(espace, d) {
    if (DEMO) return { ok: true };
    if (!client) client = window.supabase.createClient(C.supabaseUrl, C.supabaseAnonKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'flore-demande-acces' } });
    var r = await client.rpc('espace_acces_demander', { p_espace: espace, p_email: d.email, p_prenom: d.prenom || null, p_nom: d.nom || null, p_structure: d.structure || null, p_message: d.message || null });
    if (r.error) throw r.error;
    return r.data;
  }

  // conteneur : élément où peindre ; o = { espace, email, bouton (classe du bouton de la page), retour() }
  function monter(conteneur, o) {
    var T = TEXTES[o.espace]; if (!T || !conteneur) return;
    var V = function (vous, tu) { return o.tu ? tu : vous; };
    conteneur.innerHTML = '<form class="da-form" novalidate><h2>Demander l\'accès</h2>' +
      (o.note ? '<p class="da-note" role="status">' + esc(o.note) + '</p>' : '') +
      '<p class="da-intro">' + V('FLORE valide votre demande et vous envoie votre code de connexion par e-mail.', 'FLORE valide ta demande et t\'envoie ton code de connexion par e-mail.') + '</p>' +
      '<label>Adresse e-mail<input type="email" name="email" autocomplete="email" required maxlength="200" value="' + esc(o.email || '') + '"></label>' +
      '<div class="da-2"><label>Prénom<input name="prenom" autocomplete="given-name" required maxlength="80"></label><label>Nom<input name="nom" autocomplete="family-name" required maxlength="80"></label></div>' +
      (T.struct ? '<label>' + T.struct + '<input name="structure" autocomplete="organization" required maxlength="160"' + (T.aide ? ' placeholder="' + esc(T.aide) + '"' : '') + '></label>' : '') +
      '<label>' + (o.tu && T.msgTu ? T.msgTu : T.msg) + '<textarea name="message" rows="3" maxlength="1000"></textarea></label>' +
      '<button type="submit" class="' + esc(o.bouton || '') + '">Envoyer ma demande</button>' +
      '<p class="da-msg" role="status"></p>' +
      (o.retour ? '<button type="button" class="da-lien" data-da-retour>J\'ai déjà un accès : recevoir mon code</button>' : '') + '</form>';
    var f = conteneur.querySelector('form'), m = f.querySelector('.da-msg');
    var r = f.querySelector('[data-da-retour]'); if (r) r.addEventListener('click', o.retour);
    f.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var d = { email: f.email.value.trim().toLowerCase(), prenom: f.prenom.value.trim(), nom: f.nom.value.trim(), structure: f.structure ? f.structure.value.trim() : '', message: f.message.value.trim() };
      m.className = 'da-msg da-err';
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) { m.textContent = V('Saisissez une adresse e-mail valide.', 'Saisis une adresse e-mail valide.'); return; }
      if (!d.prenom || !d.nom || (f.structure && !d.structure)) { m.textContent = 'Merci de remplir les champs obligatoires.'; return; }
      if (/[<>]/.test(d.prenom + d.nom + d.structure + d.message)) { m.textContent = 'Les signes < et > ne sont pas acceptés.'; return; }
      var b = f.querySelector('button[type="submit"]'); b.disabled = true; m.className = 'da-msg'; m.textContent = 'Envoi…';
      try {
        await envoyer(o.espace, d);
        conteneur.innerHTML = '<div class="da-ok"><h2>Demande envoyée</h2><p>Merci ' + esc(d.prenom) + '. ' + V('FLORE vérifie votre demande et vous envoie votre code de connexion à ', 'FLORE vérifie ta demande et t\'envoie ton code de connexion à ') + '<b>' + esc(d.email) + '</b>. ' + V('Pensez aux indésirables.', 'Pense à regarder tes indésirables.') + '</p>' +
          (o.retour ? '<button type="button" class="da-lien" data-da-retour>Retour à la connexion</button>' : '') + '</div>';
        var r2 = conteneur.querySelector('[data-da-retour]'); if (r2) r2.addEventListener('click', o.retour);
      } catch (e) {
        b.disabled = false; m.className = 'da-msg da-err';
        var t = (e && e.message) || '';
        m.textContent = /pas encore ouvertes|42501|permission/i.test(t) ? V('Les demandes en ligne ne sont pas encore ouvertes. Écrivez-nous à ', 'Les demandes en ligne ne sont pas encore ouvertes. Écris-nous à ') + C.contact + '.'
          : /Beaucoup de demandes/.test(t) ? t : /fetch|network/i.test(t) ? V('Connexion impossible. Vérifiez votre réseau et réessayez.', 'Connexion impossible. Vérifie ton réseau et réessaie.') : V('La demande n\'est pas partie. Écrivez-nous à ', 'La demande n\'est pas partie. Écris-nous à ') + C.contact + '.';
      }
    });
    setTimeout(function () { var x = f.querySelector(o.email ? '[name="prenom"]' : '[name="email"]'); if (x) x.focus(); }, 50);
  }
  window.FLORE_DEMANDE = { monter: monter };
})();
