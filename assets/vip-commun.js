// FLORE 2027 · Espaces partenaire et Club Influence : connexion par code, outils communs.
// Chaque page appelle VIP.demarrer({ session, titre, lire, rendre, demo }) ; ?demo = données fictives, rien n'est envoyé.
// Design « régie » de l'espace exposant (15/12/2026) : menu latéral (.laterale) construit d'après les onglets que chaque
// espace dessine (.vip-onglets, gardés hors de vue), repli « Menu » sur téléphone, connexion en .connexion / .carte.
(function () {
  'use strict';
  var C = window.FLORE_CONFIG, DEMO = /[?&]demo\b/.test(location.search);
  var app, sortie, client = null, email = '', opts = null;
  // Tous les espaces acceptent une demande d'accès depuis la connexion : même fenêtre courte (assets/demande-acces.js, 15/12/2026)
  var ESPACE_LIEU = (location.pathname.match(/^\/(partenaire|benevole|presse|club)\//) || [])[1] || '';
  var ESPACE_DEMANDE = /^\/partenaire\//.test(location.pathname) ? 'partenaire' : /^\/benevole\//.test(location.pathname) ? 'equipe' : /^\/presse\//.test(location.pathname) ? 'presse' : /^\/club\//.test(location.pathname) ? 'club' : null;
  // ?demande=digital : l'annonceur arrive directement sur la demande du Pack Digital
  // Adresses propres (15/12/2026) : /partenaire/pack-digital, /partenaire/sur-mesure, /presse/demande… (404.html passe par ?demande=…)
  var SOUS = (location.search.match(/[?&]demande=([a-z-]+)/) || [])[1] || '';
  var DEMANDE_DIGITAL = ESPACE_DEMANDE === 'partenaire' && /^(pack-digital|digital)$/.test(SOUS);
  var DEMANDE_PROJET = ESPACE_DEMANDE === 'partenaire' && /^(sur-mesure|projet)$/.test(SOUS);
  // Porte d'entrée : même grand panneau que l'espace exposant tant qu'on n'est pas connecté
  var PORTES = {
    partenaire: ['Espace partenaire', 'Marques et annonceurs : votre partenariat, vos contenus et vos invitations, au même endroit.'],
    equipe: ['Espace équipe', 'Bénévoles et comité : ton planning, tes missions et tout ce qu\'il faut pour le jour J.'],
    presse: ['Espace presse', 'Journalistes : votre accréditation, le kit presse et vos demandes d\'interview.'],
    club: ['Club Influence', 'Créatrices et créateurs de contenu : tes invitations, ton code promo et tes collabs.']
  };
  function porte(oui) {
    var cadre = document.querySelector('.cadre');
    if (oui && cadre && !document.querySelector('.porte') && PORTES[ESPACE_DEMANDE]) {
      var P = PORTES[ESPACE_DEMANDE], s = document.createElement('section');
      s.className = 'porte'; s.setAttribute('aria-label', 'FLORE Festival 2027');
      s.innerHTML = '<a class="porte-logo" href="https://flore-festival.fr/"><img src="/assets/logo-flore-blanc.png" alt="FLORE Festival" width="120" height="52"></a>' +
        '<div class="porte-coeur"><h2 class="porte-titre">' + esc(P[0]) + '</h2><p class="porte-sous">' + esc(P[1]) + '</p>' +
        '<ul class="porte-publics"><li>Exposants</li><li>Partenaires</li><li>Équipe</li><li>Presse</li><li>Club</li></ul></div>' +
        '<p class="porte-date">Samedi 17 avril 2027 · Ainterexpo, Bourg-en-Bresse</p>';
      cadre.insertBefore(s, cadre.firstChild);
    }
    document.body.classList.toggle('mode-porte', !!oui);
  }
  // « ?demande » (lien du site public, ex. flore-festival.fr/presse/) ouvre directement l'écran « Demander l'accès »
  var DEMANDE_DIRECTE = !!(ESPACE_DEMANDE && window.FLORE_DEMANDE && /[?&]demande\b/.test(location.search));
  // En local (serveur sans 404.html), on garde « ?demande » pour que le rechargement marche
  if (DEMANDE_DIRECTE && !/^(127\.0\.0\.1|localhost)$/.test(location.hostname)) {
    var propre = DEMANDE_DIGITAL ? 'pack-digital' : DEMANDE_PROJET ? 'sur-mesure' : 'demande';
    var resteQ = location.search.replace(/[?&]demande(=[a-z-]*)?/, '').replace(/^&/, '?');
    history.replaceState(null, '', '/' + ESPACE_LIEU + '/' + propre + (resteQ === '?' ? '' : resteQ));
  }

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function dateDe(s) { return new Date(String(s).length === 10 ? s + 'T12:00:00' : s); }
  function jour(s) { return s ? dateDe(s).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : ''; }
  function court(s) { return s ? dateDe(s).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) : ''; }
  function heure(s) { var d = new Date(s); return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) + ' à ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }); }
  function aujourdhui() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  // Jours du calendrier, comme l'espace exposant et le Dashboard (avant, le matin affichait un jour de trop)
  function jMoins() { var a = new Date(); a.setHours(0, 0, 0, 0); return Math.max(0, Math.round((new Date(2027, 3, 17) - a) / 864e5)); }
  function nombre(n) { return new Intl.NumberFormat('fr-FR').format(Number(n || 0)); }
  // Le Club et l'espace équipe tutoient, les autres vouvoient : tout le parcours garde le même registre (13/12/2026)
  function T(vous, tu) { return opts && opts.tu ? tu : vous; }
  function erreurTexte(e) {
    var m = (e && (e.message || e.msg)) || '';
    if (/fetch|network|load failed/i.test(m)) return T('Connexion impossible. Vérifiez votre réseau et réessayez.', 'Connexion impossible. Vérifie ton réseau et réessaie.');
    if (/expired|invalid/i.test(m) && /token|otp|code/i.test(m)) return T('Ce code n\'est pas valable ou a expiré. Demandez-en un nouveau.', 'Ce code n\'est pas valable ou a expiré. Demandes-en un nouveau.');
    if (/rate|seconds/i.test(m)) return T('Patientez une minute avant de demander un nouveau code.', 'Patiente une minute avant de demander un nouveau code.');
    if (/error sending .*e-?mail|recipient address rejected|does not accept mail/i.test(m)) return T('Le mail n\'a pas pu être livré à cette adresse. Vérifiez-la (faute de frappe, par exemple gmail.fr au lieu de gmail.com).', 'Le mail n\'a pas pu être livré à cette adresse. Vérifie-la (faute de frappe, par exemple gmail.fr au lieu de gmail.com).');
    if (/not allowed|reconnue|403|hook/i.test(m)) return T('Cette adresse n\'est pas reconnue. Écrivez-nous à contact@flore-festival.fr.', 'Cette adresse n\'est pas reconnue. Écris-nous à contact@flore-festival.fr.');
    return m || T('Une erreur est survenue. Réessayez.', 'Une erreur est survenue. Réessaie.');
  }
  // Message bref en bas de l'écran (le .toast de l'espace) : erreurs et confirmations, sans fenêtre du navigateur.
  function dire(texte) {
    var el = document.createElement('div'); el.className = 'toast'; el.setAttribute('role', 'status'); el.textContent = texte;
    document.body.appendChild(el); setTimeout(function () { el.remove(); }, 4000);
  }
  // Retrait en deux temps, sans fenêtre du navigateur : le premier clic change le bouton en « Confirmer ? »,
  // le second (dans les 4 secondes) valide. Renvoie true seulement au second clic.
  function confirmer(bouton, texte) {
    var avant = bouton.getAttribute('data-sur');
    clearTimeout(bouton.vipMinuteur);
    if (avant !== null) { bouton.removeAttribute('data-sur'); bouton.textContent = avant; return true; }
    bouton.setAttribute('data-sur', bouton.textContent); bouton.textContent = texte || 'Confirmer ?';
    bouton.vipMinuteur = setTimeout(function () { var a = bouton.getAttribute('data-sur'); if (a !== null) { bouton.removeAttribute('data-sur'); bouton.textContent = a; } }, 4000);
    return false;
  }
  function anneau(fait, total) {
    var r = 30, c = 2 * Math.PI * r, p = total ? fait / total : 0;
    return '<svg class="vip-anneau" viewBox="0 0 74 74" aria-hidden="true"><circle class="fond" cx="37" cy="37" r="' + r + '"/><circle class="plein" cx="37" cy="37" r="' + r + '" stroke-dasharray="' + c.toFixed(1) + '" stroke-dashoffset="' + (c * (1 - p)).toFixed(1) + '"/>' +
      '<text x="37" y="43" text-anchor="middle">' + Math.round(p * 100) + '%</text></svg>';
  }
  // Frise jusqu'au festival : [{ date, titre, sous, etat: 'fait'|'cours'|'avenir'|'final' }]
  function frise(L) {
    var t = aujourdhui(), ici = false, h = '<ol class="vip-frise">';
    L.slice().sort(function (a, b) { return (a.date || '9') < (b.date || '9') ? -1 : 1; }).forEach(function (e) {
      if (!ici && e.date && e.date > t) { ici = true; h += '<li class="vip-ici"><i></i><span>Aujourd\'hui</span></li>'; }
      var pastille = e.etat === 'fait' ? '✓' : e.etat === 'final' ? '17' : (e.date ? dateDe(e.date).getDate() : '');
      h += '<li class="vip-etape ' + (e.etat || 'avenir') + '"><span class="vip-pastille">' + pastille + '</span><div class="vip-etape-t">' +
        (e.date ? '<small>' + esc(e.etat === 'final' ? 'Samedi 17 avril 2027' : jour(e.date)) + '</small>' : '') + '<b>' + esc(e.titre) + '</b>' + (e.sous ? '<span>' + esc(e.sous) + '</span>' : '') + '</div></li>';
    });
    return h + '</ol>';
  }

  // Écrans de connexion : mêmes classes que l'espace exposant ; « vip-cx » reste, les espaces s'y repèrent pour ignorer ces formulaires
  function carteCx(contenu) { return '<div class="connexion vip-cx"><div class="carte vip-cx-carte">' + contenu + '</div></div>'; }
  function titreCx(titre, texte) { return '<div class="titre-page"><span class="surtitre">' + esc(opts.titre) + '</span><h1>' + titre + '</h1>' + (texte ? '<p>' + texte + '</p>' : '') + '</div>'; }

  // Menu latéral : visible une fois connecté, rempli d'après les onglets de l'espace
  var lat, nav, menu;
  function modeConnecte(oui) {
    porte(!oui);
    if (!lat) return;
    lat.classList.toggle('cache', !oui); menu.classList.toggle('cache', !oui);
    document.body.classList.toggle('avec-laterale', !!oui);
    if (!oui) { nav.innerHTML = ''; document.getElementById('lat-nom').innerHTML = ''; fermerMenu(); }
  }
  function fermerMenu() { document.body.classList.remove('menu-ouvert'); if (menu) menu.setAttribute('aria-expanded', 'false'); }
  function synchroniserMenu() {
    var o = app.querySelector('.vip-onglets');
    if (!o || !lat) return;
    o.setAttribute('aria-hidden', 'true');
    nav.innerHTML = Array.prototype.map.call(o.querySelectorAll('button[data-vue]'), function (b) {
      b.tabIndex = -1;
      var i = b.querySelector('i'), titre = Array.prototype.filter.call(b.childNodes, function (n) { return n.nodeType === 3; }).map(function (n) { return n.textContent; }).join('').trim();
      // Onglet fermé (disabled : espace partenaire d'une marque en discussion) : visible, grisé, inaccessible
      if (b.disabled) return '<button type="button" class="lat-lien lat-ferme" disabled><span class="lat-titre">' + esc(titre) + '</span><span class="lat-cle">à la signature</span></button>';
      return '<button type="button" class="lat-lien" data-cible="' + esc(b.getAttribute('data-vue')) + '"' + (b.getAttribute('aria-current') ? ' aria-current="page"' : '') + '>' +
        '<span class="lat-titre">' + esc(titre) + '</span>' + (i ? '<span class="lat-reste">' + esc(i.textContent) + '</span>' : '') + '</button>';
    }).join('');
    // Nom (et logo ou photo) de l'espace en haut du menu, comme le nom de l'exposant
    var h1 = app.querySelector('.vip-hero h1'), img = app.querySelector('.vip-hero .vip-logo img'), nom = document.getElementById('lat-nom');
    nom.innerHTML = (img ? '<span class="lat-logo-cadre"><img class="lat-logo' + (app.querySelector('.vip-hero .vip-avatar') ? '' : ' contenu') + '" alt="" src="' + esc(img.getAttribute('src')) + '"></span>' : '') +
      '<span class="lat-nom-texte">' + esc(h1 ? h1.textContent : '') + '</span>';
  }

  async function rpc(nom, params) {
    if (DEMO) return opts.demo(nom, params || {});
    var r = await client.rpc(nom, params || {});
    if (r.error) throw r.error;
    return r.data;
  }

  function ecranEmail(msg) {
    sortie.classList.add('cache'); modeConnecte(false);
    app.innerHTML = carteCx(titreCx(esc(opts.accroche || 'Bienvenue'), esc(opts.texteConnexion || 'Saisissez l\'adresse e-mail communiquée à FLORE. Vous recevrez un code de connexion à 6 chiffres.')) +
      '<form id="vip-f-email" class="vip-form"><label>Adresse e-mail<input type="email" name="email" autocomplete="email" required value="' + esc(email) + '"></label>' +
      '<button class="vip-btn" type="submit">Recevoir mon code</button><p class="vip-msg' + (msg ? ' err' : '') + '" role="status">' + esc(msg || '') + '</p></form>' +
      (ESPACE_DEMANDE && window.FLORE_DEMANDE ? '<p class="da-entre">' + T('Pas encore d\'accès ?', 'Pas encore d\'accès ?') + ' <button type="button" class="da-lien" id="vip-demander">Demander l\'accès</button></p>'
        : opts.candidature ? '<p class="da-entre">' + esc(opts.candidature.texte) + ' <a class="da-lien" href="' + esc(opts.candidature.lien) + '">' + esc(opts.candidature.bouton) + '</a></p>' : ''));
    // Adresse sans doute mal tapée (gmail.fr, hotmial.com…) : « Vouliez-vous dire … ? » sous le champ (assets/demande-acces.js)
    var fe = document.getElementById('vip-f-email'), sugg = window.FLORE_ADRESSE ? window.FLORE_ADRESSE.brancher(fe.email, { tu: !!opts.tu }) : null;
    fe.addEventListener('submit', async function (ev) {
      ev.preventDefault(); var b = this.querySelector('button[type="submit"]'), m = this.querySelector('.vip-msg');
      if (sugg && sugg.retenir()) { m.className = 'vip-msg err'; m.textContent = T('Vérifiez votre adresse e-mail : corrigez-la avec la suggestion, ou envoyez de nouveau pour la garder.', 'Vérifie ton adresse e-mail : corrige-la avec la suggestion, ou envoie de nouveau pour la garder.'); return; }
      email = this.email.value.trim().toLowerCase(); b.disabled = true; m.className = 'vip-msg'; m.textContent = 'Envoi du code…';
      try { if (!DEMO) { var r = await client.auth.signInWithOtp({ email: email, options: { shouldCreateUser: true } }); if (r.error) throw r.error; } ecranCode(); }
      catch (e) {
        b.disabled = false; m.className = 'vip-msg err'; m.textContent = erreurTexte(e);
        if (ESPACE_DEMANDE && window.FLORE_DEMANDE && /reconnue/.test(m.textContent)) { ecranDemande(T('Cette adresse n\'a pas encore d\'accès : demandez-le ici, FLORE vous envoie votre code après validation.', 'Cette adresse n\'a pas encore d\'accès : demande-le ici, FLORE t\'envoie ton code après validation.')); return; }
        if (opts.candidature && /reconnue/.test(m.textContent)) m.textContent = T('Cette adresse n\'est pas reconnue : utilisez celle de votre candidature.', 'Cette adresse n\'est pas reconnue : utilise celle de ta candidature.');
      }
    });
    var dmd = document.getElementById('vip-demander');
    if (dmd) dmd.addEventListener('click', function () { ecranDemande(); });
  }
  // Pas encore d'accès : la demande part dans le Dashboard, le code arrive après validation (assets/demande-acces.js)
  function ecranDemande(note, espace) {
    var v = document.querySelector('#vip-f-email [name="email"]'); if (v) email = v.value.trim().toLowerCase();
    modeConnecte(false);
    // Espace partenaire : on dit d'abord si l'on vient pour le Pack Digital (annonceur) ou un partenariat déjà discuté avec FLORE
    if (ESPACE_DEMANDE === 'partenaire' && !espace) {
      app.innerHTML = carteCx('<span class="surtitre">' + esc(opts.titre) + '</span><div class="da-form"><h2>Demander l\'accès</h2>' +
        (typeof note === 'string' && note ? '<p class="da-note" role="status">' + esc(note) + '</p>' : '') + '<p class="da-intro">Vous êtes :</p><div class="da-choix">' +
        '<button type="button" data-esp="digital"><b>Pack Partenaire Digital</b><span>1 000 € HT, en ligne : votre marque sur le site et l\'Instagram de FLORE</span></button>' +
        '<button type="button" data-esp="partenaire"><b>Partenariat sur mesure</b><span>Sur devis : stand de marque, animation, visibilité. Ou un partenariat déjà signé</span></button></div>' +
        '<button type="button" class="da-lien" id="vip-retour">J\'ai déjà un accès : recevoir mon code</button></div>');
      Array.prototype.forEach.call(app.querySelectorAll('[data-esp]'), function (b) { b.addEventListener('click', function () { ecranDemande(note, b.getAttribute('data-esp')); }); });
      document.getElementById('vip-retour').addEventListener('click', function () { ecranEmail(); });
      return;
    }
    app.innerHTML = carteCx('<span class="surtitre">' + esc(espace === 'digital' ? 'Pack Partenaire Digital' : espace === 'partenaire' ? 'Partenariat sur mesure' : opts.titre) + '</span><div id="vip-demande"></div>');
    window.FLORE_DEMANDE.monter(document.getElementById('vip-demande'), { espace: espace || ESPACE_DEMANDE, email: email, bouton: 'vip-btn', tu: !!opts.tu, note: typeof note === 'string' ? note : '', retour: function () { ecranEmail(); } });
  }
  function ecranCode() {
    app.innerHTML = carteCx(titreCx(T('Votre code', 'Ton code'), 'Un code à 6 chiffres vient d\'être envoyé à <b>' + esc(email) + '</b>. ' + T('Pensez aux indésirables.', 'Pense à regarder tes indésirables.')) +
      '<form id="vip-f-code" class="vip-form"><label>Code reçu<input name="code" class="vip-code-saisie" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required></label>' +
      '<button class="vip-btn" type="submit">Me connecter</button><p class="vip-msg" role="status"></p><button type="button" class="vip-lien" id="vip-autre">Changer d\'adresse</button></form>');
    var f = document.getElementById('vip-f-code'); f.code.focus();
    document.getElementById('vip-autre').addEventListener('click', function () { ecranEmail(); });
    f.addEventListener('submit', async function (ev) {
      ev.preventDefault(); var b = f.querySelector('button'), m = f.querySelector('.vip-msg'); b.disabled = true; m.className = 'vip-msg'; m.textContent = 'Vérification…';
      try { if (!DEMO) { var r = await client.auth.verifyOtp({ email: email, token: f.code.value.trim(), type: 'email' }); if (r.error) throw r.error; } await charger(); }
      catch (e) { b.disabled = false; m.className = 'vip-msg err'; m.textContent = erreurTexte(e); }
    });
  }
  async function deconnexion() { if (!DEMO && client) await client.auth.signOut({ scope: 'local' }); ecranEmail(); }

  async function charger() {
    var D;
    try { D = await rpc(opts.lire); }
    catch (e) { modeConnecte(false); app.innerHTML = carteCx(titreCx('Lecture impossible', esc(erreurTexte(e)))); return; }
    if (!D) {
      modeConnecte(false);
      app.innerHTML = carteCx(titreCx('Pas encore ouvert', esc(opts.texteFerme) + T(' Écrivez-nous à ', ' Écris-nous à ') + '<a href="mailto:contact@flore-festival.fr">contact@flore-festival.fr</a>.') +
        '<button type="button" class="vip-btn vip-btn-blanc" id="vip-dec">Se déconnecter</button>');
      document.getElementById('vip-dec').addEventListener('click', deconnexion); return;
    }
    sortie.classList.remove('cache'); modeConnecte(true); opts.rendre(D); synchroniserMenu();
  }
  async function recharger() { var D = await rpc(opts.lire); if (D) opts.rendre(D); return D; }

  // Fil de messages commun : M = [{ auteur, texte, cree_le|le, lu }], o = { id, moi, intro, placeholder }
  function fil(M, o) {
    M = M || [];
    return '<section class="vip-carte"><header><h2>Échanges avec FLORE</h2></header><div class="vip-fil">' + (M.length ? M.map(function (m) {
      var moi = m.auteur !== 'flore';
      return '<div class="vip-m ' + (moi ? 'vip-m-moi' : 'vip-m-flore') + '"><div class="vip-bulle">' + esc(m.texte).replace(/\n/g, '<br>') + '</div><small>' + (moi ? o.moi : 'FLORE') + ' · ' + heure(m.cree_le || m.le) + (moi && m.lu ? ' · lu' : '') + '</small></div>';
    }).join('') : '<p class="vip-intro">' + esc(o.intro) + '</p>') + '</div>' +
      '<form id="' + o.id + '" class="vip-saisie"><textarea name="texte" rows="2" maxlength="4000" placeholder="' + esc(o.placeholder) + '" aria-label="' + T('Votre message à FLORE', 'Ton message à FLORE') + '" required></textarea><button class="vip-btn" type="submit">Envoyer</button></form><p class="vip-msg" role="status"></p></section>';
  }
  async function demarrer(o) {
    opts = o; app = document.getElementById('vip-app'); sortie = document.getElementById('vip-sortie');
    sortie.addEventListener('click', deconnexion);
    lat = document.getElementById('laterale'); nav = document.getElementById('onglets-in'); menu = document.getElementById('menu');
    if (lat) {
      menu.addEventListener('click', function () { var ouvert = document.body.classList.toggle('menu-ouvert'); menu.setAttribute('aria-expanded', ouvert ? 'true' : 'false'); });
      document.getElementById('voile-menu').addEventListener('click', fermerMenu);
      document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && document.body.classList.contains('menu-ouvert')) { fermerMenu(); menu.focus(); } });
      // Une section du menu = l'onglet correspondant de l'espace (ses propres gestionnaires restent seuls à décider)
      nav.addEventListener('click', function (ev) {
        var b = ev.target.closest('[data-cible]'); if (!b) return;
        var cible = app.querySelector('.vip-onglets button[data-vue="' + b.getAttribute('data-cible') + '"]');
        fermerMenu();
        if (cible) { cible.click(); window.scrollTo(0, 0); app.focus({ preventScroll: true }); }
      });
      // Chaque espace redessine tout #vip-app : le menu suit à chaque fois
      new MutationObserver(synchroniserMenu).observe(app, { childList: true });
    }
    // Mode démonstration : même bandeau que l'espace exposant
    if (DEMO) {
      var bd = document.createElement('div');
      bd.className = 'message message-alerte'; bd.setAttribute('style', 'border-radius:0;text-align:center;font-weight:800');
      bd.textContent = 'Mode démonstration : données fictives, rien n\'est enregistré.';
      document.body.insertBefore(bd, document.body.firstChild);
    }
    // La photo de profil (ou le logo) de l'en-tête ramène toujours à l'accueil de l'espace, comme partout
    app.addEventListener('click', function (ev) {
      var l = ev.target.closest('.vip-hero .vip-logo'); if (!l) return;
      var o = app.querySelector('.vip-onglets button');
      if (o && o.getAttribute('aria-current') !== 'page') o.click();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
    app.addEventListener('keydown', function (ev) { if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches('.vip-hero .vip-logo')) { ev.preventDefault(); ev.target.click(); } });
    new MutationObserver(function () {
      app.querySelectorAll('.vip-hero .vip-logo:not([role])').forEach(function (l) { l.setAttribute('role', 'button'); l.setAttribute('tabindex', '0'); l.setAttribute('aria-label', 'Retour à l\'accueil'); l.title = 'Accueil'; });
    }).observe(app, { childList: true, subtree: true });
    if (DEMO) { if (DEMANDE_DIRECTE) ecranDemande('', DEMANDE_DIGITAL ? 'digital' : DEMANDE_PROJET ? 'partenaire' : undefined); else await charger(); return; }
    client = window.supabase.createClient(C.supabaseUrl, C.supabaseAnonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: o.session } });
    var s = (await client.auth.getSession()).data.session;
    if (s) { email = (s.user && s.user.email) || ''; await charger(); } else if (DEMANDE_DIRECTE) ecranDemande('', DEMANDE_DIGITAL ? 'digital' : DEMANDE_PROJET ? 'partenaire' : undefined); else ecranEmail();
  }

  window.VIP = { demo: DEMO, esc: esc, jour: jour, court: court, heure: heure, aujourdhui: aujourdhui, jMoins: jMoins, nombre: nombre, erreurTexte: erreurTexte, dire: dire, confirmer: confirmer,
    anneau: anneau, frise: frise, fil: fil, rpc: rpc, recharger: recharger, demarrer: demarrer, client: function () { return client; } };
})();
