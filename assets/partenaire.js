// FLORE 2027 · Espace partenaire (migration 20261214160000_espace_partenaire)
// Tout vient des tables du Dashboard (fiche partenaire, documents partagés, livrables, invitations, paiement du Pack Digital),
// lu par partenaire_espace_lire(). Connexion par code à 6 chiffres, comme l'espace exposant, session séparée.
// ?demo : données fictives en mémoire, rien n'est envoyé.
(function () {
  'use strict';
  var C = window.FLORE_CONFIG, DEMO = /[?&]demo\b/.test(location.search);
  var app = document.getElementById('pe-app'), sortie = document.getElementById('pe-sortie');
  var D = null, vue = 'accueil', email = '', client = null;

  // ------------------------------------------------------------------ Outils
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function jour(s) { if (!s) return ''; var d = new Date(String(s).length === 10 ? s + 'T12:00:00' : s); return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }); }
  function court(s) { if (!s) return ''; var d = new Date(String(s).length === 10 ? s + 'T12:00:00' : s); return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }); }
  function heure(s) { var d = new Date(s); return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) + ' à ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }); }
  function euros(n) { return new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(Number(n || 0)) + ' € HT'; }
  function aujourdhui() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function jMoins() { return Math.max(0, Math.ceil((new Date('2027-04-17T11:00:00+02:00') - new Date()) / 864e5)); }
  function erreurTexte(e) {
    var m = (e && (e.message || e.msg)) || '';
    if (/fetch|network|load failed/i.test(m)) return 'Connexion impossible. Vérifiez votre réseau et réessayez.';
    if (/expired|invalid/i.test(m) && /token|otp|code/i.test(m)) return 'Ce code n\'est pas valable ou a expiré. Demandez-en un nouveau.';
    if (/rate|seconds/i.test(m)) return 'Patientez une minute avant de demander un nouveau code.';
    if (/not allowed|reconnue|403|hook/i.test(m)) return 'Cette adresse n\'est pas reconnue. Écrivez-nous à contact@flore-festival.fr.';
    return m || 'Une erreur est survenue. Réessayez.';
  }
  var PALIERS = { majeur: 'Partenaire majeur', officiel: 'Partenaire officiel', digital: 'Partenaire Digital', media: 'Partenaire média', caution: 'Avec le parrainage', institution: 'Partenaire institutionnel', autre: 'Partenaire' };
  var STATUTS_L = { a_faire: ['À venir', 'pe-p-avenir'], en_cours: ['En cours', 'pe-p-cours'], fait: ['Fait', 'pe-p-fait'] };
  var TYPES_DOC = { contrat: 'Contrat', convention: 'Convention', proposition: 'Proposition', dossier: 'Dossier', facture: 'Facture', autre: 'Document', licence: 'Licence', logo: 'Logo', fiscal: 'Fiscal', assurance: 'Assurance', marque: 'Marque', statuts: 'Statuts' };

  // ------------------------------------------------------------------ Données
  var DEMO_D = {
    partenaire: { nom: 'Marque Exemple', palier: 'officiel', formule: 'Partenaire officiel', statut: 'signe', signe_le: '2026-11-25', montant_ht: 4000, annonce_publique: true, annonce_le: '2026-12-01', invitations_quota: 4, couleur: '#15395B', infos: { site: 'https://exemple.invalid', instagram: 'marque.exemple', texte: '' } },
    moi: 'contact@exemple.invalid',
    livrables: [
      { id: 'l1', libelle: 'Post d\'annonce du partenariat', categorie: 'Instagram', echeance: '2026-12-01', statut: 'fait' },
      { id: 'l2', libelle: 'Logo et lien sur la page Partenaires du site', categorie: 'Site', echeance: '2026-12-05', statut: 'fait' },
      { id: 'l3', libelle: 'Story dédiée avec lien', categorie: 'Instagram', mois: '2027-01', echeance: '2027-01-15', statut: 'a_faire' },
      { id: 'l4', libelle: 'Logo sur l\'affiche officielle', categorie: 'Affiche', echeance: '2027-02-01', statut: 'en_cours' },
      { id: 'l5', libelle: 'Logo sur les plans XXL du festival', categorie: 'Sur place', echeance: '2027-04-10', statut: 'a_faire' },
      { id: 'l6', libelle: 'Espace dans l\'allée des partenaires', categorie: 'Sur place', echeance: '2027-04-17', statut: 'a_faire' }],
    documents: [
      { id: 'd1', source: 'apercu', type: 'contrat', titre: 'Contrat de partenariat 2027', statut: 'signe', version: 2, date: '2026-11-25T10:00:00Z' },
      { id: 'd2', source: 'fichier', type: 'contrat', titre: 'Contrat signé (PDF)', statut: 'valide', date: '2026-11-25T10:00:00Z' }],
    messages: [
      { id: 'm1', auteur: 'flore', texte: 'Bienvenue dans votre espace partenaire ! Vous y retrouvez votre contrat, vos contreparties et vos invitations. Écrivez-nous ici pour toute question.', le: '2026-12-10T09:00:00Z', lu: true },
      { id: 'm2', auteur: 'partenaire', texte: 'Merci ! Pouvez-vous nous confirmer la date de la story de janvier ?', le: '2026-12-11T15:20:00Z', lu: true },
      { id: 'm3', auteur: 'flore', texte: 'Elle est prévue autour du 15 janvier, nous vous enverrons le visuel avant publication.', le: '2026-12-11T17:02:00Z', lu: true }],
    invites: [{ id: 'i1', nom: 'Julie Martin', places: 2, confirme: true, note: 'Jeu concours · Ajouté par le partenaire' }],
    paiement: null
  };
  var DEMO_DOC = '<h1 style="font-family:Inter,system-ui;color:#15395B">Contrat de partenariat 2027</h1><p style="font-family:Inter,system-ui">Aperçu de démonstration.</p>';

  async function rpc(nom, params) {
    if (DEMO) return demoRpc(nom, params || {});
    var r = await client.rpc(nom, params || {});
    if (r.error) throw r.error;
    return r.data;
  }
  function demoRpc(nom, p) {
    if (nom === 'partenaire_espace_lire') return JSON.parse(JSON.stringify(DEMO_D));
    if (nom === 'partenaire_doc_lire') return { titre: 'Contrat de partenariat 2027', html: DEMO_DOC };
    if (nom === 'partenaire_message_envoyer') { DEMO_D.messages.push({ id: 'm' + Date.now(), auteur: 'partenaire', texte: p.p_texte, le: new Date().toISOString(), lu: false }); return { ok: true }; }
    if (nom === 'partenaire_infos') { DEMO_D.partenaire.infos = { site: p.p_site, instagram: p.p_instagram, texte: p.p_texte }; return { ok: true }; }
    if (nom === 'partenaire_invite_ajouter') {
      var u = DEMO_D.invites.reduce(function (a, i) { return a + i.places; }, 0);
      if (u + p.p_places > DEMO_D.partenaire.invitations_quota) throw new Error('Quota atteint : ' + DEMO_D.partenaire.invitations_quota + ' places prévues au contrat.');
      DEMO_D.invites.push({ id: 'i' + Date.now(), nom: p.p_nom, places: p.p_places, confirme: false, note: p.p_note }); return { ok: true };
    }
    if (nom === 'partenaire_invite_retirer') { DEMO_D.invites = DEMO_D.invites.filter(function (i) { return i.id !== p.p_id; }); return { ok: true }; }
    return null;
  }

  // ------------------------------------------------------------------ Connexion
  function ecranEmail(msg) {
    sortie.classList.add('cache');
    app.innerHTML = '<div class="pe-connexion"><div class="pe-carte-cx"><h1>Votre espace partenaire</h1>' +
      '<p>Saisissez l\'adresse e-mail communiquée à FLORE. Vous recevrez un code de connexion à 6 chiffres.</p>' +
      '<form id="pe-f-email"><label>Adresse e-mail<input type="email" name="email" autocomplete="email" required value="' + esc(email) + '"></label>' +
      '<button class="pe-btn pe-btn-plein" type="submit">Recevoir mon code</button><p class="pe-msg' + (msg ? ' err' : '') + '" role="status">' + esc(msg || '') + '</p></form></div></div>';
    document.getElementById('pe-f-email').addEventListener('submit', async function (ev) {
      ev.preventDefault(); var b = this.querySelector('button'), m = this.querySelector('.pe-msg');
      email = this.email.value.trim().toLowerCase(); b.disabled = true; m.className = 'pe-msg'; m.textContent = 'Envoi du code…';
      try { if (!DEMO) { var r = await client.auth.signInWithOtp({ email: email, options: { shouldCreateUser: true } }); if (r.error) throw r.error; } ecranCode(); }
      catch (e) { b.disabled = false; m.className = 'pe-msg err'; m.textContent = erreurTexte(e); }
    });
  }
  function ecranCode() {
    app.innerHTML = '<div class="pe-connexion"><div class="pe-carte-cx"><h1>Code de connexion</h1>' +
      '<p>Un code à 6 chiffres vient d\'être envoyé à <b>' + esc(email) + '</b>. Pensez à regarder dans les indésirables.</p>' +
      '<form id="pe-f-code"><label>Code reçu<input name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required class="pe-code"></label>' +
      '<button class="pe-btn pe-btn-plein" type="submit">Me connecter</button><p class="pe-msg" role="status"></p>' +
      '<button type="button" class="pe-lien" id="pe-autre">Changer d\'adresse</button></form></div></div>';
    var f = document.getElementById('pe-f-code'); f.code.focus();
    document.getElementById('pe-autre').addEventListener('click', function () { ecranEmail(); });
    f.addEventListener('submit', async function (ev) {
      ev.preventDefault(); var b = f.querySelector('button'), m = f.querySelector('.pe-msg'); b.disabled = true; m.className = 'pe-msg'; m.textContent = 'Vérification…';
      try { if (!DEMO) { var r = await client.auth.verifyOtp({ email: email, token: f.code.value.trim(), type: 'email' }); if (r.error) throw r.error; } await charger(); }
      catch (e) { b.disabled = false; m.className = 'pe-msg err'; m.textContent = erreurTexte(e); }
    });
  }
  async function deconnexion() { if (!DEMO && client) await client.auth.signOut({ scope: 'local' }); D = null; ecranEmail(); }
  sortie.addEventListener('click', deconnexion);

  async function charger() {
    try { D = await rpc('partenaire_espace_lire'); }
    catch (e) { app.innerHTML = '<div class="pe-connexion"><div class="pe-carte-cx"><h1>Lecture impossible</h1><p>' + esc(erreurTexte(e)) + '</p></div></div>'; return; }
    if (!D) {
      app.innerHTML = '<div class="pe-connexion"><div class="pe-carte-cx"><h1>Espace pas encore ouvert</h1><p>Votre adresse est bien connectée, mais votre espace partenaire n\'est pas encore ouvert. Écrivez-nous à <a href="mailto:contact@flore-festival.fr">contact@flore-festival.fr</a>.</p>' +
        '<button type="button" class="pe-btn" id="pe-dec">Se déconnecter</button></div></div>';
      document.getElementById('pe-dec').addEventListener('click', deconnexion); return;
    }
    sortie.classList.remove('cache'); rendre();
  }

  // ------------------------------------------------------------------ Écran
  var ONGLETS = [['accueil', 'Accueil'], ['contreparties', 'Contreparties'], ['documents', 'Contrat et documents'], ['echanges', 'Échanges'], ['invitations', 'Invitations'], ['marque', 'Ma marque']];
  function nbNonLus() { return 0; }
  function rendre() {
    var P = D.partenaire, L = D.livrables || [], fait = L.filter(function (l) { return l.statut === 'fait'; }).length;
    document.title = P.nom + ' · Espace partenaire FLORE';
    var h = '<section class="pe-hero"><div class="pe-hero-in"><div><span class="pe-sur">' + esc(PALIERS[P.palier] || P.formule || 'Partenaire') + '</span><h1>' + esc(P.nom) + '</h1>' +
      '<p>FLORE Festival · samedi 17 avril 2027 · Ainterexpo, Bourg-en-Bresse</p></div>' +
      '<div class="pe-hero-j"><b>J-' + jMoins() + '</b><span>avant le festival</span></div></div>' +
      '<div class="pe-kpis"><div><b>' + (P.statut === 'signe' ? 'Signé' : 'En cours') + '</b><span>' + (P.signe_le ? 'le ' + court(P.signe_le) : 'partenariat') + '</span></div>' +
      '<div><b>' + fait + ' / ' + L.length + '</b><span>contreparties livrées</span></div>' +
      '<div><b>' + (P.invitations_quota ? placesUtilisees() + ' / ' + P.invitations_quota : '·') + '</b><span>invitations</span></div>' +
      '<div><b>' + (P.annonce_publique ? 'Annoncé' : 'À venir') + '</b><span>annonce publique</span></div></div></section>';
    h += '<nav class="pe-onglets" aria-label="Sections">' + ONGLETS.map(function (o) {
      var n = o[0] === 'contreparties' ? L.filter(function (l) { return l.statut !== 'fait'; }).length : 0;
      return '<button type="button" data-vue="' + o[0] + '"' + (vue === o[0] ? ' aria-current="page"' : '') + '>' + o[1] + (n ? ' <i>' + n + '</i>' : '') + '</button>';
    }).join('') + '</nav><div class="pe-vue">' + ({ accueil: vAccueil, contreparties: vContreparties, documents: vDocuments, echanges: vEchanges, invitations: vInvitations, marque: vMarque }[vue])() + '</div>';
    app.innerHTML = h;
    var bar = app.querySelector('.pe-onglets'), act = bar.querySelector('[aria-current]');
    if (act && bar.scrollWidth > bar.clientWidth) bar.scrollLeft = Math.max(0, act.offsetLeft - 24);
    if (vue === 'echanges') { var fil = app.querySelector('.pe-fil'); if (fil) fil.scrollTop = fil.scrollHeight; }
  }
  function placesUtilisees() { return (D.invites || []).reduce(function (a, i) { return a + (Number(i.places) || 0); }, 0); }

  function ligneLivrable(l) {
    var s = STATUTS_L[l.statut] || STATUTS_L.a_faire, retard = l.statut !== 'fait' && l.echeance && l.echeance < aujourdhui();
    return '<li class="pe-liv pe-liv-' + l.statut + '"><span class="pe-liv-date">' + (l.echeance ? court(l.echeance) : '') + '</span>' +
      '<div><b>' + esc(l.libelle) + '</b><small>' + esc(l.categorie || '') + '</small></div><span class="pe-pill ' + (retard ? 'pe-p-cours' : s[1]) + '">' + (l.statut === 'fait' ? 'Fait' : s[0]) + '</span></li>';
  }
  function vAccueil() {
    var L = D.livrables || [], prochains = L.filter(function (l) { return l.statut !== 'fait'; }).slice(0, 3), P = D.partenaire, h = '';
    var pay = D.paiement;
    if (pay && pay.statut === 'acceptee' && pay.lien) h += '<div class="pe-alerte"><div><b>Votre facture est prête</b><span>Pack Partenaire Digital · ' + euros(1000) + '</span></div><a class="pe-btn pe-btn-plein" href="' + esc(pay.lien) + '" target="_blank" rel="noopener">Payer en ligne</a></div>';
    else if (pay && pay.statut === 'acceptee') h += '<div class="pe-alerte pe-info"><div><b>Demande acceptée</b><span>Votre facture et son lien de paiement arrivent ici très vite.</span></div></div>';
    else if (pay && pay.statut === 'payee') h += '<div class="pe-alerte pe-ok"><div><b>Paiement reçu le ' + jour(pay.paye_le) + '</b><span>Merci et bienvenue parmi les partenaires de FLORE.</span></div></div>';
    var nonLus = (D.messages || []).filter(function (m) { return m.auteur === 'flore'; }).slice(-1)[0];
    h += '<div class="pe-grille"><section class="pe-bloc"><header><h2>Prochaines contreparties</h2><button type="button" class="pe-lien" data-vue="contreparties">Tout voir</button></header>' +
      (prochains.length ? '<ul class="pe-livs">' + prochains.map(ligneLivrable).join('') + '</ul>' : '<p class="pe-vide">Tout est livré pour le moment.</p>') + '</section>' +
      '<section class="pe-bloc"><header><h2>Dernier message de FLORE</h2><button type="button" class="pe-lien" data-vue="echanges">Échanges</button></header>' +
      (nonLus ? '<p class="pe-dernier">' + esc(nonLus.texte) + '</p><small class="pe-doux">' + heure(nonLus.le) + '</small>' : '<p class="pe-vide">Aucun message pour l\'instant. Une question ? Écrivez-nous dans Échanges.</p>') + '</section></div>';
    h += '<div class="pe-raccourcis">' +
      '<button type="button" data-vue="documents"><b>Contrat et documents</b><span>' + (D.documents || []).length + ' document' + ((D.documents || []).length > 1 ? 's' : '') + ' partagé' + ((D.documents || []).length > 1 ? 's' : '') + '</span></button>' +
      '<button type="button" data-vue="invitations"><b>Invitations</b><span>' + (P.invitations_quota ? (P.invitations_quota - placesUtilisees()) + ' place' + (P.invitations_quota - placesUtilisees() > 1 ? 's' : '') + ' à attribuer' : 'pas encore ouvertes') + '</span></button>' +
      '<button type="button" data-vue="marque"><b>Ma marque</b><span>liens et présentation</span></button></div>';
    return h;
  }
  function vContreparties() {
    var L = D.livrables || [];
    if (!L.length) return '<p class="pe-vide">Vos contreparties apparaîtront ici dès que votre partenariat sera signé.</p>';
    var groupes = {};
    L.forEach(function (l) { var k = l.categorie || 'Autres'; (groupes[k] = groupes[k] || []).push(l); });
    return '<p class="pe-intro">Ce que FLORE s\'engage à faire pour votre marque, avec les dates. Chaque ligne passe à « Fait » dès que c\'est publié ou livré.</p>' +
      Object.keys(groupes).map(function (k) {
        var G = groupes[k], f = G.filter(function (l) { return l.statut === 'fait'; }).length;
        return '<section class="pe-bloc"><header><h2>' + esc(k) + '</h2><span class="pe-compte">' + f + ' / ' + G.length + '</span></header><ul class="pe-livs">' + G.map(ligneLivrable).join('') + '</ul></section>';
      }).join('');
  }
  function vDocuments() {
    var L = D.documents || [];
    var h = '<p class="pe-intro">Les documents que FLORE partage avec vous : contrat, convention, factures.</p>';
    if (!L.length) return h + '<p class="pe-vide">Aucun document partagé pour l\'instant.</p>';
    return h + '<ul class="pe-docs">' + L.map(function (d) {
      return '<li><span class="pe-doc-ico">' + (d.source === 'fichier' ? 'PDF' : 'DOC') + '</span><div><b>' + esc(d.titre) + '</b><small>' + esc(TYPES_DOC[d.type] || 'Document') + (d.version > 1 ? ' · version ' + d.version : '') + ' · ' + court(d.date) +
        (d.statut === 'signe' ? ' · <em>signé</em>' : '') + '</small></div><button type="button" class="pe-btn" data-doc="' + esc(d.id) + '" data-src="' + d.source + '"' + (d.chemin ? ' data-chemin="' + esc(d.chemin) + '"' : '') + '>' + (d.source === 'fichier' ? 'Télécharger' : 'Ouvrir') + '</button></li>';
    }).join('') + '</ul><div id="pe-apercu"></div>';
  }
  function vEchanges() {
    var M = D.messages || [];
    return '<div class="pe-bloc pe-chat"><div class="pe-fil">' + (M.length ? M.map(function (m) {
      return '<div class="pe-msg-l pe-de-' + m.auteur + '"><div class="pe-bulle">' + esc(m.texte).replace(/\n/g, '<br>') + '</div><small>' + (m.auteur === 'flore' ? 'FLORE' : 'Vous') + ' · ' + heure(m.le) + (m.auteur === 'partenaire' && m.lu ? ' · lu' : '') + '</small></div>';
    }).join('') : '<p class="pe-vide">Écrivez-nous ici : question sur le contrat, une date, un visuel à valider. L\'équipe FLORE vous répond dans cet espace.</p>') + '</div>' +
      '<form id="pe-f-msg" class="pe-saisie"><textarea name="texte" rows="3" maxlength="4000" placeholder="Votre message à l\'équipe FLORE" required></textarea><button class="pe-btn pe-btn-plein" type="submit">Envoyer</button></form><p class="pe-msg" role="status"></p></div>';
  }
  function vInvitations() {
    var P = D.partenaire, I = D.invites || [], u = placesUtilisees(), q = P.invitations_quota;
    if (!q) return '<p class="pe-vide">Vos invitations s\'ouvriront ici avec votre partenariat.</p>';
    var h = '<div class="pe-jauge"><div><b>' + u + ' / ' + q + '</b><span>places attribuées</span></div><div class="pe-jauge-barre"><i style="width:' + Math.min(100, Math.round(100 * u / q)) + '%"></i></div></div>' +
      '<p class="pe-intro">Indiquez le nom de chaque invité : il sera sur la liste de l\'accueil le 17 avril (11h à 22h). Pour un jeu concours, ajoutez ici les gagnants dès le tirage.</p>';
    h += I.length ? '<ul class="pe-docs">' + I.map(function (i) {
      return '<li><span class="pe-doc-ico pe-ico-inv">' + i.places + '</span><div><b>' + esc(i.nom) + '</b><small>' + i.places + ' place' + (i.places > 1 ? 's' : '') + (i.note ? ' · ' + esc(String(i.note).replace(/ ?·? ?Ajouté par le partenaire$/, '')) : '') + '</small></div>' +
        '<button type="button" class="pe-btn pe-btn-non" data-retirer="' + esc(i.id) + '">Retirer</button></li>';
    }).join('') + '</ul>' : '';
    if (u < q) h += '<form id="pe-f-inv" class="pe-bloc pe-form"><h2>Ajouter un invité</h2><div class="pe-ligne"><label>Prénom et nom<input name="nom" maxlength="160" required></label>' +
      '<label>Places<select name="places">' + Array.from({ length: Math.min(10, q - u) }, function (_, k) { return '<option>' + (k + 1) + '</option>'; }).join('') + '</select></label></div>' +
      '<label><span>Note <small>(facultatif)</small></span><input name="note" maxlength="300" placeholder="Jeu concours, client, équipe..."></label><button class="pe-btn pe-btn-plein" type="submit">Ajouter</button><p class="pe-msg" role="status"></p></form>';
    return h;
  }
  function vMarque() {
    var i = D.partenaire.infos || {};
    return '<form id="pe-f-marque" class="pe-bloc pe-form"><h2>Vos liens et votre présentation</h2><p class="pe-intro">FLORE s\'en sert pour la page Partenaires du site et les publications. Votre logo en haute définition (SVG ou PNG) : envoyez-le dans Échanges avec un lien de téléchargement.</p>' +
      '<div class="pe-ligne"><label>Site<input name="site" maxlength="300" value="' + esc(i.site || '') + '" placeholder="votremarque.fr"></label><label>Instagram<input name="instagram" maxlength="120" value="' + esc(i.instagram ? '@' + i.instagram : '') + '" placeholder="@votremarque"></label></div>' +
      '<label><span>Présentation de votre marque <small>(1 200 caractères au plus)</small></span><textarea name="texte" rows="5" maxlength="1200">' + esc(i.texte || '') + '</textarea></label>' +
      '<button class="pe-btn pe-btn-plein" type="submit">Enregistrer</button><p class="pe-msg" role="status"></p></form>';
  }

  // ------------------------------------------------------------------ Actions
  app.addEventListener('click', async function (ev) {
    var v = ev.target.closest('[data-vue]');
    if (v) { vue = v.getAttribute('data-vue'); rendre(); window.scrollTo({ top: app.querySelector('.pe-onglets').offsetTop - 8, behavior: 'smooth' }); return; }
    var d = ev.target.closest('[data-doc]');
    if (d) {
      d.disabled = true;
      try {
        if (d.getAttribute('data-src') === 'fichier') {
          if (DEMO) { alert('Démonstration : le PDF se télécharge ici.'); }
          else { var s = await client.storage.from('association').createSignedUrl(d.getAttribute('data-chemin'), 300, { download: true }); if (s.error) throw s.error; location.href = s.data.signedUrl; }
        } else {
          var doc = await rpc('partenaire_doc_lire', { p_id: d.getAttribute('data-doc') }), z = document.getElementById('pe-apercu');
          if (!doc) throw new Error('Ce document n\'est plus partagé.');
          z.innerHTML = '<div class="pe-apercu"><header><b>' + esc(doc.titre) + '</b><button type="button" class="pe-btn" id="pe-fermer">Fermer</button></header><iframe sandbox="" title="' + esc(doc.titre) + '"></iframe></div>';
          z.querySelector('iframe').srcdoc = doc.html; z.scrollIntoView({ behavior: 'smooth', block: 'start' });
          document.getElementById('pe-fermer').addEventListener('click', function () { z.innerHTML = ''; });
        }
      } catch (e) { alert(erreurTexte(e)); }
      d.disabled = false; return;
    }
    var r = ev.target.closest('[data-retirer]');
    if (r) { if (!confirm('Retirer cet invité de la liste ?')) return; r.disabled = true; try { await rpc('partenaire_invite_retirer', { p_id: r.getAttribute('data-retirer') }); await recharger(); } catch (e) { alert(erreurTexte(e)); r.disabled = false; } }
  });
  app.addEventListener('submit', async function (ev) {
    var f = ev.target; ev.preventDefault();
    var b = f.querySelector('button[type=submit]'), m = f.parentNode.querySelector('.pe-msg') || f.querySelector('.pe-msg');
    b.disabled = true; if (m) { m.className = 'pe-msg'; m.textContent = ''; }
    try {
      if (f.id === 'pe-f-msg') await rpc('partenaire_message_envoyer', { p_texte: f.texte.value });
      else if (f.id === 'pe-f-inv') await rpc('partenaire_invite_ajouter', { p_nom: f.nom.value, p_places: Number(f.places.value), p_note: f.note.value || null });
      else if (f.id === 'pe-f-marque') await rpc('partenaire_infos', { p_site: f.site.value || null, p_instagram: f.instagram.value || null, p_texte: f.texte.value || null });
      await recharger();
      var m2 = app.querySelector('.pe-msg'); if (m2 && f.id !== 'pe-f-msg') { m2.className = 'pe-msg ok'; m2.textContent = 'Enregistré.'; }
    } catch (e) { b.disabled = false; if (m) { m.className = 'pe-msg err'; m.textContent = erreurTexte(e); } }
  });
  async function recharger() { D = await rpc('partenaire_espace_lire'); if (D) rendre(); }

  // ------------------------------------------------------------------ Démarrage
  (async function () {
    if (DEMO) { email = DEMO_D.moi; await charger(); return; }
    client = window.supabase.createClient(C.supabaseUrl, C.supabaseAnonKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'flore-partenaires-session' }
    });
    var s = (await client.auth.getSession()).data.session;
    if (s) { email = (s.user && s.user.email) || ''; await charger(); } else ecranEmail();
  })();
})();
