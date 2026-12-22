// FLORE 2027 · Fenêtre « Demander l'accès », commune aux pages de connexion (exposant, partenaire, équipe).
// L'adresse n'a pas encore d'accès : la personne laisse son nom, FLORE valide dans le Dashboard et le code part de là.
// La base n'accepte la demande que si Morgan a ouvert la fenêtre (parametres.demandes_acces_ouvertes) ;
// sinon la personne voit l'adresse de contact. ?demo : rien n'est envoyé.
// Adresse sans doute mal tapée (gmail.fr, hotmial.com…) : FLORE_ADRESSE propose la bonne avant l'envoi (21/12/2026), aussi sur les pages de connexion.
(function () {
  'use strict';
  var C = window.FLORE_CONFIG, DEMO = /[?&]demo\b/.test(location.search), client = null;
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var TEXTES = {
    exposant: { struct: 'Nom de votre structure', aide: 'Boulangerie, marque, restaurant…', msg: 'Ce que vous proposez (facultatif)' },
    partenaire: { struct: 'Votre marque ou entreprise', aide: '', msg: 'Votre projet en quelques mots (facultatif)',
      intro: 'Décrivez votre projet : FLORE revient vers vous pour construire l\'offre. Déjà partenaire ? Votre code arrive dès la validation.',
      ok: 'FLORE revient vers vous rapidement à ' },
    equipe: { struct: '', aide: '', envies: true, msg: 'Ce qui vous donne envie de rejoindre l\'équipe (facultatif)', msgTu: 'Ce qui te donne envie de rejoindre l\'équipe (facultatif)' },
    presse: { struct: 'Votre média', aide: 'Journal, radio, télévision, site, podcast…', msg: 'Votre sujet ou votre besoin (facultatif)' },
    // Club Influence et Pack Digital : même fenêtre courte, le reste se complète dans l'espace une fois la demande acceptée
    club: { struct: 'Ton compte Instagram', aide: '@toncompte', msg: 'Ton contenu en une phrase', msgRequis: true, accord: true },
    digital: { struct: 'Votre marque', aide: '', categorie: true, msg: 'Un mot sur votre marque (facultatif)', accord: true }
  };
  // Envies du bénévole à la demande (missions générales, le détail viendra dans l'espace) : jointes au message de la demande
  var ENVIES = ['Accueil du public', 'Billetterie et contrôle', 'Bar', 'Jardin des Saveurs', 'Scène et technique', 'Propreté et tri', 'Montage', 'Démontage (samedi soir)', 'Photo et vidéo', 'Là où il y a besoin'];
  // Rôle demandé : FLORE le confirme dans le Dashboard (le profil y est présélectionné)
  var ROLES = ['Bénévole', 'Membre du comité', 'Membre du bureau'];
  var CATEGORIES = [['alimentaire_sg', 'Aliments sans gluten sous votre marque'], ['alimentaire', 'Autres produits alimentaires'], ['boisson', 'Boissons'],
    ['sante', 'Santé, bien-être'], ['cosmetique', 'Cosmétique, hygiène'], ['service', 'Service, application, média'], ['autre', 'Autre']];

  var FLORE_ADRESSE = (function () {
    var FAUX = {}, FOURNIS = ['gmail.com', 'hotmail.com', 'hotmail.fr', 'outlook.com', 'outlook.fr', 'live.com', 'live.fr', 'yahoo.com', 'yahoo.fr',
      'icloud.com', 'orange.fr', 'wanadoo.fr', 'laposte.net', 'free.fr', 'sfr.fr', 'msn.com', 'aol.com'];
    function ajouter(bon, liste) { liste.split(' ').forEach(function (d) { if (d && d !== bon && FOURNIS.indexOf(d) < 0) FAUX[d] = bon; }); }
    ajouter('gmail.com', 'gmial.com gmal.com gmaill.com gamil.com gmai.com gmil.com gnail.com gmali.com gmaio.com gmsil.com gmaul.com gmail.fr gmail.net gmail.co gmail.c gmail.co.fr gmial.fr gmai.fr gamil.fr');
    ajouter('hotmail.com', 'hotmial.com hotmal.com hotmai.com hotmil.com hotmaill.com hotamil.com homail.com hotnail.com hormail.com htmail.com hotmsil.com');
    ajouter('hotmail.fr', 'hotmial.fr hotmal.fr hotmai.fr hotmil.fr hotmaill.fr hotamil.fr homail.fr hotnail.fr hormail.fr htmail.fr hotmsil.fr');
    ajouter('outlook.com', 'outlok.com outloo.com outllok.com outook.com oulook.com otlook.com outlookk.com outlool.com');
    ajouter('outlook.fr', 'outlok.fr outloo.fr outllok.fr outook.fr oulook.fr otlook.fr outlool.fr');
    ajouter('yahoo.com', 'yaho.com yahooo.com yhoo.com yhaoo.com yahou.com');
    ajouter('yahoo.fr', 'yaho.fr yahooo.fr yhoo.fr yhaoo.fr yahou.fr');
    ajouter('icloud.com', 'icloud.fr icloud.net iclou.com icoud.com iclod.com icluod.com icould.com iclould.com icloude.com');
    ajouter('orange.fr', 'orage.fr ornage.fr oragne.fr ornge.fr');
    ajouter('wanadoo.fr', 'wanado.fr wanadou.fr wannadoo.fr wanaddo.fr');
    ajouter('laposte.net', 'lapost.net lapsote.net lapostte.net');
    // Fin d'adresse mal tapée chez un fournisseur connu : gmail.con, orange.frr, laposte.ne…
    var FIN = { com: 'con cmo ocm vom xom cpm coom comm clm cim col cm om', fr: 'frr fe ft rf fd', net: 'ne nte met bet nett' };
    FOURNIS.forEach(function (d) { var i = d.lastIndexOf('.'), base = d.slice(0, i); FIN[d.slice(i + 1)].split(' ').forEach(function (x) { if (!FAUX[base + '.' + x]) FAUX[base + '.' + x] = d; }); });
    // Une seule lettre de travers dans le nom d'un grand fournisseur, même fin d'adresse (hotmaim.com, gmqil.com, outlool.fr…) (22/12/2026).
    // Seulement les noms de 5 lettres ou plus, jamais un vrai fournisseur voisin (mail.com, ymail.com, email.com…), et rien si deux fournisseurs sont possibles.
    var VRAIS = ['mail.com', 'ymail.com', 'email.com', 'cloud.com', 'orange.com', 'laposte.fr', 'gmx.com', 'gmx.fr'];
    function unePres(a, b) { // une lettre changée, ajoutée, retirée, ou deux lettres voisines inversées
      if (a === b || Math.abs(a.length - b.length) > 1) return false;
      var i = 0; while (i < a.length && a[i] === b[i]) i++;
      if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
      return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
    }
    function proche(dom) {
      var j = dom.lastIndexOf('.');
      if (j < 1 || VRAIS.indexOf(dom) >= 0 || FOURNIS.indexOf(dom) >= 0) return null;
      var base = dom.slice(0, j), fin = dom.slice(j), trouve = null;
      for (var k = 0; k < FOURNIS.length; k++) {
        var f = FOURNIS[k], fj = f.lastIndexOf('.'), fb = f.slice(0, fj);
        if (fb.length < 5 || f.slice(fj) !== fin || !unePres(base, fb)) continue;
        if (trouve && trouve !== f) return null;
        trouve = f;
      }
      return trouve;
    }
    function suggestion(email) {
      var e = String(email || '').trim().toLowerCase().replace(/\.+$/, ''), i = e.lastIndexOf('@');
      if (i < 1) return null;
      var dom = e.slice(i + 1), bon = FAUX[dom] || proche(dom);
      if (!bon && /,/.test(dom)) { var v = dom.replace(/,/g, '.'); bon = FAUX[v] || (FOURNIS.indexOf(v) >= 0 ? v : null); }
      return bon ? { tape: dom, domaine: bon, email: e.slice(0, i + 1) + bon } : null;
    }
    // Champ d'adresse : « Vouliez-vous dire …@gmail.com ? » sous le champ, qui corrige d'un clic.
    // Montré en quittant le champ (pas pendant la frappe : « gmail.co » est un passage normal vers « gmail.com ») ou à l'envoi.
    // retenir() : vrai au premier envoi d'une adresse suspecte (la suggestion s'affiche) ; renvoyer la même adresse passe.
    function brancher(champ, o) {
      o = o || {};
      if (!champ) return { retenir: function () { return false; } };
      var apres = o.apres || champ.closest('label') || champ, z = document.createElement('div'), garde = null;
      z.className = 'da-sugg'; z.hidden = true; z.setAttribute('role', 'status');
      apres.insertAdjacentElement('afterend', z);
      function peindre(montrer) {
        var sg = suggestion(champ.value);
        if (!sg) { z.hidden = true; z.innerHTML = ''; return null; }
        if (!montrer && z.hidden) return sg;
        z.innerHTML = '<button type="button">' + (o.tu ? 'Voulais-tu dire ' : 'Vouliez-vous dire ') + '<b>' + esc(sg.email) + '</b>\u00a0?</button>' +
          '<small>«\u00a0' + esc(sg.tape) + '\u00a0» est sans doute une faute de frappe.</small>';
        z.hidden = false;
        return sg;
      }
      z.addEventListener('click', function (ev) {
        if (!ev.target.closest('button')) return;
        var sg = suggestion(champ.value); if (!sg) return;
        champ.value = sg.email; z.hidden = true; z.innerHTML = '';
        champ.dispatchEvent(new Event('input', { bubbles: true })); champ.focus();
        if (o.corrige) o.corrige(sg.email);
      });
      champ.addEventListener('input', function () { peindre(false); });
      champ.addEventListener('change', function () { peindre(true); });
      champ.addEventListener('blur', function () { peindre(true); });
      if (champ.value) peindre(true);
      return {
        retenir: function () {
          var v = champ.value.trim().toLowerCase();
          if (!suggestion(v) || garde === v) return false;
          garde = v; peindre(true); champ.focus(); return true;
        }
      };
    }
    return { suggestion: suggestion, brancher: brancher, grandPublic: function (dom) { return FOURNIS.indexOf(dom) >= 0 || !!FAUX[dom] || !!proche(dom); } };
  })();
  window.FLORE_ADRESSE = FLORE_ADRESSE;

  async function envoyer(espace, d) {
    if (DEMO) return { ok: true };
    if (!client) client = window.supabase.createClient(C.supabaseUrl, C.supabaseAnonKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'flore-demande-acces' } });
    var r;
    if (espace === 'club') {
      var pseudo = d.structure.replace(/^@+/, '').replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/[\/?#].*$/, '');
      r = await client.rpc('club_candidater', { p_prenom: d.prenom, p_nom: d.nom, p_pseudo: pseudo, p_email: d.email, p_telephone: null, p_ville: null,
        p_reseaux: [{ reseau: 'instagram', lien: 'https://www.instagram.com/' + pseudo + '/' }], p_reseau_principal: 'instagram', p_audience_france: null,
        p_liens: [], p_contenu: d.message, p_envies: [], p_message: null, p_consentement: true, p_piege: null });
    } else if (espace === 'digital') {
      r = await client.rpc('partenaire_digital_demander', { p_marque: d.structure, p_site: null, p_instagram: null, p_categorie: d.categorie, p_raison_sociale: null,
        p_siret: null, p_tva_intra: null, p_adresse: null, p_prenom: d.prenom, p_nom: d.nom, p_fonction: null, p_email: d.email, p_telephone: null,
        p_message: d.message || null, p_consentement: true, p_piege: null });
    } else r = await client.rpc('espace_acces_demander', { p_espace: espace, p_email: d.email, p_prenom: d.prenom || null, p_nom: d.nom || null, p_structure: d.structure || null, p_message: d.message || null });
    if (r.error) throw r.error;
    return r.data;
  }

  // conteneur : élément où peindre ; o = { espace, email, bouton (classe du bouton de la page), retour() }
  function monter(conteneur, o) {
    var T = TEXTES[o.espace]; if (!T || !conteneur) return;
    var V = function (vous, tu) { return o.tu ? tu : vous; };
    conteneur.innerHTML = '<form class="da-form" novalidate><h1>Demander l\'accès</h1>' +
      (o.note ? '<p class="da-note" role="status">' + esc(o.note) + '</p>' : '') +
      '<p class="da-intro">' + (T.intro ? esc(T.intro) : V('FLORE valide votre demande et vous envoie votre code de connexion par e-mail.', 'FLORE valide ta demande et t\'envoie ton code de connexion par e-mail.')) + '</p>' +
      '<label>Adresse e-mail<input type="email" name="email" autocomplete="email" required maxlength="200" value="' + esc(o.email || '') + '"></label>' +
      '<div class="da-2"><label>Prénom<input name="prenom" autocomplete="given-name" required maxlength="80"></label><label>Nom<input name="nom" autocomplete="family-name" required maxlength="80"></label></div>' +
      (T.struct ? '<label>' + T.struct + '<input name="structure"' + (o.espace === 'club' ? ' autocapitalize="none" autocorrect="off" spellcheck="false"' : ' autocomplete="organization"') + ' required maxlength="160"' + (T.aide ? ' placeholder="' + esc(T.aide) + '"' : '') + '></label>' : '') +
      (T.categorie ? '<label>Vos produits<select name="categorie" required><option value="">Choisir</option>' + CATEGORIES.map(function (c) { return '<option value="' + c[0] + '">' + esc(c[1]) + '</option>'; }).join('') + '</select></label>' : '') +
      (T.envies ? '<fieldset class="da-envies da-role"><legend>' + V('Vous rejoignez FLORE comme', 'Tu rejoins FLORE comme') + '</legend>' + ROLES.map(function (r, i) { return '<label><input type="radio" name="role" value="' + esc(r) + '"' + (i ? '' : ' checked') + '><span>' + esc(r) + '</span></label>'; }).join('') +
        '<small class="da-role-aide">' + V('Comité et bureau : FLORE confirme votre rôle avant d\'ouvrir votre accès.', 'Comité et bureau : FLORE confirme ton rôle avant d\'ouvrir ton accès.') + '</small></fieldset>' : '') +
      (T.envies ? '<fieldset class="da-envies" data-da-benevole><legend>' + V('Ce que vous aimeriez faire', 'Ce que tu aimerais faire') + ' <small>(plusieurs choix)</small></legend>' + ENVIES.map(function (e) { return '<label><input type="checkbox" name="envie" value="' + esc(e) + '"><span>' + esc(e) + '</span></label>'; }).join('') + '</fieldset>' : '') +
      '<label' + (T.envies ? ' data-da-benevole' : '') + '>' + (o.tu && T.msgTu ? T.msgTu : T.msg) + '<textarea name="message" rows="3" maxlength="1000"' + (T.msgRequis ? ' required' : '') + '></textarea></label>' +
      (T.accord ? '<label class="da-case"><input type="checkbox" name="accord" required><span>J\'accepte que mes informations servent seulement à traiter ma demande (MG Entertainment, organisateur de FLORE).</span></label>' : '') +
      '<button type="submit" class="' + esc(o.bouton || '') + '">Envoyer ma demande</button>' +
      '<p class="da-msg" role="status"></p>' +
      (o.retour ? '<button type="button" class="da-lien" data-da-retour>J\'ai déjà un accès : recevoir mon code</button>' : '') + '</form>';
    var f = conteneur.querySelector('form'), m = f.querySelector('.da-msg'), sugg = FLORE_ADRESSE.brancher(f.email, { tu: o.tu });
    var r = f.querySelector('[data-da-retour]'); if (r) r.addEventListener('click', o.retour);
    // Comité ou bureau : ni « Ce que vous aimeriez faire » ni « Ce qui vous donne envie » (ils les règlent dans leur espace)
    function selonRole() { var x = f.querySelector('[name="role"]:checked'), ben = !x || x.value === 'Bénévole';
      Array.prototype.forEach.call(f.querySelectorAll('[data-da-benevole]'), function (z) { z.hidden = !ben; }); }
    Array.prototype.forEach.call(f.querySelectorAll('[name="role"]'), function (x) { x.addEventListener('change', selonRole); });
    f.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var d = { email: f.email.value.trim().toLowerCase(), prenom: f.prenom.value.trim(), nom: f.nom.value.trim(), structure: f.structure ? f.structure.value.trim() : '', categorie: f.categorie ? f.categorie.value : '', message: f.message.value.trim() };
      var roleX = f.querySelector('[name="role"]:checked');
      if (roleX && roleX.value !== 'Bénévole') d.message = '';
      var env = (roleX && roleX.value !== 'Bénévole') ? [] : Array.prototype.filter.call(f.querySelectorAll('[name="envie"]'), function (c) { return c.checked; }).map(function (c) { return c.value; });
      if (env.length) d.message = ('Envies : ' + env.join(', ') + (d.message ? '\n' + d.message : '')).slice(0, 1000);
      var role = f.querySelector('[name="role"]:checked');
      if (role && role.value !== 'Bénévole') d.message = ('Rôle demandé : ' + role.value + (d.message ? '\n' + d.message : '')).slice(0, 1000);
      m.className = 'da-msg da-err';
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) { m.textContent = V('Saisissez une adresse e-mail valide.', 'Saisis une adresse e-mail valide.'); return; }
      if (sugg.retenir()) { m.textContent = V('Vérifiez votre adresse e-mail : corrigez-la avec la suggestion, ou envoyez de nouveau pour la garder.', 'Vérifie ton adresse e-mail : corrige-la avec la suggestion, ou envoie de nouveau pour la garder.'); return; }
      if (!d.prenom || !d.nom || (f.structure && !d.structure) || (f.categorie && !d.categorie) || (T.msgRequis && !d.message)) { m.textContent = 'Merci de remplir les champs obligatoires.'; return; }
      if (f.accord && !f.accord.checked) { m.textContent = V('Cochez la case d\'accord pour envoyer votre demande.', 'Coche la case d\'accord pour envoyer ta demande.'); return; }
      if (/[<>]/.test(d.prenom + d.nom + d.structure + d.message)) { m.textContent = 'Les signes < et > ne sont pas acceptés.'; return; }
      var b = f.querySelector('button[type="submit"]'); b.disabled = true; m.className = 'da-msg'; m.textContent = 'Envoi…';
      try {
        await envoyer(o.espace, d);
        conteneur.innerHTML = '<div class="da-ok"><h1>Demande envoyée</h1><p>Merci ' + esc(d.prenom) + '. ' + V('FLORE vérifie votre demande et vous envoie votre code de connexion à ', 'FLORE vérifie ta demande et t\'envoie ton code de connexion à ') + '<b>' + esc(d.email) + '</b>. ' + V('Pensez aux indésirables.', 'Pense à regarder tes indésirables.') + '</p>' +
          (o.retour ? '<button type="button" class="da-lien" data-da-retour>Retour à la connexion</button>' : '') + '</div>';
        var r2 = conteneur.querySelector('[data-da-retour]'); if (r2) r2.addEventListener('click', o.retour);
      } catch (e) {
        b.disabled = false; m.className = 'da-msg da-err';
        var t = (e && e.message) || '';
        m.textContent = /pas encore ouvertes|42501|permission/i.test(t) ? V('Les demandes en ligne ne sont pas encore ouvertes. Écrivez-nous à ', 'Les demandes en ligne ne sont pas encore ouvertes. Écris-nous à ') + C.contact + '.'
          : /Beaucoup de demandes|ouvriront bientôt|ouvrira bientôt|Schär/.test(t) || (e && e.code === '22023') ? t : /fetch|network/i.test(t) ? V('Connexion impossible. Vérifiez votre réseau et réessayez.', 'Connexion impossible. Vérifie ton réseau et réessaie.') : V('La demande n\'est pas partie. Écrivez-nous à ', 'La demande n\'est pas partie. Écris-nous à ') + C.contact + '.';
      }
    });
    setTimeout(function () { var x = f.querySelector(o.email ? '[name="prenom"]' : '[name="email"]'); if (x) x.focus(); }, 50);
  }
  window.FLORE_DEMANDE = { monter: monter };
})();
