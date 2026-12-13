// FLORE 2027 · Espaces partenaire et Club Influence : connexion par code, outils communs.
// Chaque page appelle VIP.demarrer({ session, titre, lire, rendre, demo }) ; ?demo = données fictives, rien n'est envoyé.
(function () {
  'use strict';
  var C = window.FLORE_CONFIG, DEMO = /[?&]demo\b/.test(location.search);
  var app, sortie, client = null, email = '', opts = null;
  // Espaces où l'on peut demander l'accès depuis la connexion (le Club et la presse ont leur candidature)
  var ESPACE_DEMANDE = /^\/partenaire\//.test(location.pathname) ? 'partenaire' : /^\/benevole\//.test(location.pathname) ? 'equipe' : /^\/presse\//.test(location.pathname) ? 'presse' : null;
  // « ?demande » (lien du site public, ex. flore-festival.fr/presse/) ouvre directement l'écran « Demander l'accès »
  var DEMANDE_DIRECTE = !!(ESPACE_DEMANDE && window.FLORE_DEMANDE && /[?&]demande\b/.test(location.search));

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function dateDe(s) { return new Date(String(s).length === 10 ? s + 'T12:00:00' : s); }
  function jour(s) { return s ? dateDe(s).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : ''; }
  function court(s) { return s ? dateDe(s).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) : ''; }
  function heure(s) { var d = new Date(s); return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) + ' à ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }); }
  function aujourdhui() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function jMoins() { return Math.max(0, Math.ceil((new Date('2027-04-17T11:00:00+02:00') - new Date()) / 864e5)); }
  function nombre(n) { return new Intl.NumberFormat('fr-FR').format(Number(n || 0)); }
  // Le Club et l'espace équipe tutoient, les autres vouvoient : tout le parcours garde le même registre (13/12/2026)
  function T(vous, tu) { return opts && opts.tu ? tu : vous; }
  function erreurTexte(e) {
    var m = (e && (e.message || e.msg)) || '';
    if (/fetch|network|load failed/i.test(m)) return T('Connexion impossible. Vérifiez votre réseau et réessayez.', 'Connexion impossible. Vérifie ton réseau et réessaie.');
    if (/expired|invalid/i.test(m) && /token|otp|code/i.test(m)) return T('Ce code n\'est pas valable ou a expiré. Demandez-en un nouveau.', 'Ce code n\'est pas valable ou a expiré. Demandes-en un nouveau.');
    if (/rate|seconds/i.test(m)) return T('Patientez une minute avant de demander un nouveau code.', 'Patiente une minute avant de demander un nouveau code.');
    if (/not allowed|reconnue|403|hook/i.test(m)) return T('Cette adresse n\'est pas reconnue. Écrivez-nous à contact@flore-festival.fr.', 'Cette adresse n\'est pas reconnue. Écris-nous à contact@flore-festival.fr.');
    return m || T('Une erreur est survenue. Réessayez.', 'Une erreur est survenue. Réessaie.');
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

  async function rpc(nom, params) {
    if (DEMO) return opts.demo(nom, params || {});
    var r = await client.rpc(nom, params || {});
    if (r.error) throw r.error;
    return r.data;
  }

  function ecranEmail(msg) {
    sortie.classList.add('cache');
    app.innerHTML = '<div class="vip-cx"><div class="vip-cx-carte"><span class="vip-sur">' + esc(opts.titre) + '</span><h1>' + esc(opts.accroche || 'Bienvenue') + '</h1>' +
      '<p>' + esc(opts.texteConnexion || 'Saisissez l\'adresse e-mail communiquée à FLORE. Vous recevrez un code de connexion à 6 chiffres.') + '</p>' +
      '<form id="vip-f-email" class="vip-form"><label>Adresse e-mail<input type="email" name="email" autocomplete="email" required value="' + esc(email) + '"></label>' +
      '<button class="vip-btn" type="submit">Recevoir mon code</button><p class="vip-msg' + (msg ? ' err' : '') + '" role="status">' + esc(msg || '') + '</p></form>' +
      (ESPACE_DEMANDE && window.FLORE_DEMANDE ? '<p class="da-entre">' + T('Pas encore d\'accès ?', 'Pas encore d\'accès ?') + ' <button type="button" class="da-lien" id="vip-demander">Demander l\'accès</button></p>'
        : opts.candidature ? '<p class="da-entre">' + esc(opts.candidature.texte) + ' <a class="da-lien" href="' + esc(opts.candidature.lien) + '">' + esc(opts.candidature.bouton) + '</a></p>' : '') + '</div></div>';
    document.getElementById('vip-f-email').addEventListener('submit', async function (ev) {
      ev.preventDefault(); var b = this.querySelector('button'), m = this.querySelector('.vip-msg');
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
  function ecranDemande(note) {
    var v = document.querySelector('#vip-f-email [name="email"]'); if (v) email = v.value.trim().toLowerCase();
    app.innerHTML = '<div class="vip-cx"><div class="vip-cx-carte"><span class="vip-sur">' + esc(opts.titre) + '</span><div id="vip-demande"></div></div></div>';
    window.FLORE_DEMANDE.monter(document.getElementById('vip-demande'), { espace: ESPACE_DEMANDE, email: email, bouton: 'vip-btn', tu: !!opts.tu, note: typeof note === 'string' ? note : '', retour: function () { ecranEmail(); } });
  }
  function ecranCode() {
    app.innerHTML = '<div class="vip-cx"><div class="vip-cx-carte"><span class="vip-sur">' + esc(opts.titre) + '</span><h1>' + T('Votre code', 'Ton code') + '</h1>' +
      '<p>Un code à 6 chiffres vient d\'être envoyé à <b>' + esc(email) + '</b>. ' + T('Pensez aux indésirables.', 'Pense à regarder tes indésirables.') + '</p>' +
      '<form id="vip-f-code" class="vip-form"><label>Code reçu<input name="code" class="vip-code-saisie" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required></label>' +
      '<button class="vip-btn" type="submit">Me connecter</button><p class="vip-msg" role="status"></p><button type="button" class="vip-lien" id="vip-autre">Changer d\'adresse</button></form></div></div>';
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
    catch (e) { app.innerHTML = '<div class="vip-cx"><div class="vip-cx-carte"><h1>Lecture impossible</h1><p>' + esc(erreurTexte(e)) + '</p></div></div>'; return; }
    if (!D) {
      app.innerHTML = '<div class="vip-cx"><div class="vip-cx-carte"><span class="vip-sur">' + esc(opts.titre) + '</span><h1>Pas encore ouvert</h1><p>' + esc(opts.texteFerme) +
        ' Écrivez-nous à <a href="mailto:contact@flore-festival.fr">contact@flore-festival.fr</a>.</p><button type="button" class="vip-btn vip-btn-blanc" id="vip-dec">Se déconnecter</button></div></div>';
      document.getElementById('vip-dec').addEventListener('click', deconnexion); return;
    }
    sortie.classList.remove('cache'); opts.rendre(D);
  }
  async function recharger() { var D = await rpc(opts.lire); if (D) opts.rendre(D); return D; }

  // Fil de messages commun : M = [{ auteur, texte, cree_le|le, lu }], o = { id, moi, intro, placeholder }
  function fil(M, o) {
    M = M || [];
    return '<section class="vip-carte"><header><h2>Échanges avec FLORE</h2></header><div class="vip-fil">' + (M.length ? M.map(function (m) {
      var moi = m.auteur !== 'flore';
      return '<div class="vip-m ' + (moi ? 'vip-m-moi' : 'vip-m-flore') + '"><div class="vip-bulle">' + esc(m.texte).replace(/\n/g, '<br>') + '</div><small>' + (moi ? o.moi : 'FLORE') + ' · ' + heure(m.cree_le || m.le) + (moi && m.lu ? ' · lu' : '') + '</small></div>';
    }).join('') : '<p class="vip-intro">' + esc(o.intro) + '</p>') + '</div>' +
      '<form id="' + o.id + '" class="vip-saisie"><textarea name="texte" rows="2" maxlength="4000" placeholder="' + esc(o.placeholder) + '" required></textarea><button class="vip-btn" type="submit">Envoyer</button></form><p class="vip-msg" role="status"></p></section>';
  }
  async function demarrer(o) {
    opts = o; app = document.getElementById('vip-app'); sortie = document.getElementById('vip-sortie');
    sortie.addEventListener('click', deconnexion);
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
    if (DEMO) { if (DEMANDE_DIRECTE) ecranDemande(); else await charger(); return; }
    client = window.supabase.createClient(C.supabaseUrl, C.supabaseAnonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: o.session } });
    var s = (await client.auth.getSession()).data.session;
    if (s) { email = (s.user && s.user.email) || ''; await charger(); } else if (DEMANDE_DIRECTE) ecranDemande(); else ecranEmail();
  }

  window.VIP = { demo: DEMO, esc: esc, jour: jour, court: court, heure: heure, aujourdhui: aujourdhui, jMoins: jMoins, nombre: nombre, erreurTexte: erreurTexte,
    anneau: anneau, frise: frise, fil: fil, rpc: rpc, recharger: recharger, demarrer: demarrer, client: function () { return client; } };
})();
