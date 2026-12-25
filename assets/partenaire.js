// FLORE 2027 · Espace partenaire (migrations 20261214160000_espace_partenaire et 20261214180000_espace_partenaire_logo)
// Tout vient des tables du Dashboard : fiche, documents partagés, livrables, invitations, paiement du Pack Digital.
(function () {
  'use strict';
  var V = window.VIP, esc = V.esc, app = document.getElementById('vip-app'), D = null, vue = 'accueil';
  var PALIERS = { majeur: 'Partenaire majeur', officiel: 'Partenaire officiel', digital: 'Partenaire Digital', media: 'Partenaire média', caution: 'Avec le parrainage', institution: 'Partenaire institutionnel', autre: 'Partenaire' };
  var ST = { a_faire: ['À venir', 'vip-p-avenir'], en_cours: ['En cours', 'vip-p-cours'], fait: ['Fait', 'vip-p-fait'] };
  var TYPES_DOC = { contrat: 'Contrat', convention: 'Convention', proposition: 'Proposition', dossier: 'Dossier', facture: 'Facture', autre: 'Document', logo: 'Logo', fiscal: 'Fiscal' };
  // Catégories des livrables en base (minuscules) : libellés affichés ; une catégorie inconnue garde son nom, vide = Autres
  var CATS = { story: 'Stories Instagram', post: 'Publications', video: 'Vidéos', annonce: 'Annonce', autre: 'Autres' };
  var MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  var PACK_DIGITAL = 'https://flore-festival.fr/devenir-partenaire/#pack-digital';

  // ------------------------------------------------------------------ Démonstration
  var X = {
    partenaire: { nom: 'Marque Exemple', palier: 'officiel', formule: 'Partenaire officiel', statut: 'signe', signe_le: '2026-11-25', annonce_publique: true, annonce_le: '2026-12-01', invitations_quota: 4, logo: null, infos: { site: 'https://exemple.invalid', instagram: 'marque.exemple', texte: '' } },
    livrables: [
      { id: 'l1', libelle: 'Post d\'annonce du partenariat', categorie: 'Instagram', echeance: '2026-12-01', statut: 'fait' },
      { id: 'l2', libelle: 'Logo et lien sur la page Partenaires', categorie: 'Site', echeance: '2026-12-05', statut: 'fait' },
      { id: 'l3', libelle: 'Story dédiée avec lien', categorie: 'Instagram', echeance: '2027-01-15', statut: 'a_faire' },
      { id: 'l4', libelle: 'Logo sur l\'affiche officielle', categorie: 'Affiche', echeance: '2027-02-01', statut: 'en_cours' },
      { id: 'l5', libelle: 'Story dédiée avec lien', categorie: 'Instagram', echeance: '2027-03-15', statut: 'a_faire' },
      { id: 'l6', libelle: 'Logo sur les plans XXL du festival', categorie: 'Sur place', echeance: '2027-04-10', statut: 'a_faire' },
      { id: 'l7', libelle: 'Story de avril', categorie: 'story', mois: '2027-04', statut: 'a_faire' },
      { id: 'l8', libelle: 'Publication de octobre', categorie: 'post', mois: '2026-10', statut: 'fait' },
      { id: 'l9', libelle: 'Capsules et extraits sur les réseaux', categorie: 'video', statut: 'a_faire' },
      { id: 'l10', libelle: 'Bulle « À la une » individuelle avec lien', categorie: null, statut: 'en_cours' }],
    documents: [
      { id: 'd1', source: 'apercu', type: 'contrat', titre: 'Contrat de partenariat 2027', statut: 'signe', version: 2, date: '2026-11-25T10:00:00Z' },
      { id: 'd2', source: 'fichier', type: 'contrat', titre: 'Contrat signé (PDF)', statut: 'valide', date: '2026-11-25T10:00:00Z' }],
    messages: [
      { id: 'm1', auteur: 'flore', texte: 'Bienvenue dans votre espace partenaire ! Vous y retrouvez votre contrat, vos contreparties et vos invitations.', le: '2026-12-10T09:00:00Z', lu: true },
      { id: 'm2', auteur: 'partenaire', texte: 'Merci ! Pouvez-vous nous confirmer la date de la story de janvier ?', le: '2026-12-11T15:20:00Z', lu: true },
      { id: 'm3', auteur: 'flore', texte: 'Elle est prévue autour du 15 janvier, nous vous enverrons le visuel avant publication.', le: '2026-12-11T17:02:00Z', lu: true }],
    invites: [{ id: 'i1', nom: 'Julie Martin', places: 2, confirme: true, note: 'Jeu concours · Ajouté par le partenaire' }],
    paiement: null
  };
  // ?demo&digital : lien de paiement prêt ; &digital=facture : facturation à compléter ; &digital=attente : lien pas encore posé ;
  // &digital=payee : payé, facture acquittée partagée
  var DIG = /[?&]digital\b/.test(location.search) ? ((location.search.match(/[?&]digital=(\w+)/) || [])[1] || 'lien') : null;
  if (DIG) {
    X.partenaire.palier = 'digital'; X.partenaire.formule = 'Partenaire Digital';
    if (DIG !== 'payee') { X.partenaire.statut = 'proposition'; X.partenaire.signe_le = null; X.partenaire.annonce_publique = false; X.partenaire.annonce_le = null; X.partenaire.invitations_quota = null; X.livrables = []; X.invites = []; }
    X.paiement = DIG === 'etude' ? { statut: 'nouvelle', lien: null, facturation_complete: false }
      : DIG === 'facture' ? { statut: 'acceptee', lien: null, facturation_complete: false }
      : DIG === 'attente' ? { statut: 'acceptee', lien: null, facturation_complete: true, raison_sociale: 'Marque Exemple SAS' }
      : DIG === 'payee' ? { statut: 'payee', lien: 'https://exemple.invalid/payer', paye_le: '2026-12-12', facturation_complete: true, conditions_acceptees_le: '2026-12-11T10:00:00Z' }
      : { statut: 'acceptee', lien: 'https://exemple.invalid/payer', facturation_complete: true, conditions_acceptees_le: null };
    if (DIG === 'etude') { X.partenaire.statut = 'prospect'; X.documents = []; X.fiche = {}; X.messages = [{ id: 'm1', auteur: 'flore', texte: 'Bienvenue ! Merci pour votre demande de Pack Partenaire Digital. Nous l\'étudions et revenons vers vous ici.', le: '2026-12-20T09:00:00Z', lu: true }]; }
    if (DIG === 'payee') { X.partenaire.invitations_quota = 2; X.documents.push({ id: 'd3', source: 'fichier', type: 'facture', titre: 'Facture acquittée Pack Partenaire Digital', statut: 'valide', chemin: 'partenaires/demo/facture.pdf', date: '2026-12-12T10:00:00Z' }); }
  }
  // ?demo&discussion : marque en discussion (pas encore signée, sans Pack Digital)
  if (/[?&]discussion\b/.test(location.search)) {
    X.partenaire = { nom: 'Marque Exemple', palier: null, formule: null, statut: 'proposition', signe_le: null, annonce_publique: false, annonce_le: null, invitations_quota: null, logo: null, infos: {} };
    X.livrables = []; X.documents = []; X.invites = []; X.paiement = null;
    X.messages = [{ id: 'm1', auteur: 'flore', texte: 'Bienvenue dans votre espace ! Merci pour notre échange. Nous préparons votre proposition sur mesure et nous la déposons ici.', le: '2026-12-18T09:00:00Z', lu: true }];
  }
  function demo(nom, p) {
    if (nom === 'partenaire_espace_lire') return JSON.parse(JSON.stringify(X));
    if (nom === 'partenaire_doc_lire') return { titre: 'Contrat de partenariat 2027', html: '<h1 style="font-family:system-ui;color:#15395B">Contrat de partenariat 2027</h1><p style="font-family:system-ui">Aperçu de démonstration.</p>' };
    if (nom === 'partenaire_message_envoyer') { X.messages.push({ id: 'm' + Date.now(), auteur: 'partenaire', texte: p.p_texte, le: new Date().toISOString() }); return { ok: true }; }
    if (nom === 'partenaire_facturation') { if (!String(p.p_raison_sociale || '').trim() || String(p.p_adresse || '').trim().length < 5) throw new Error('Indiquez votre raison sociale et votre adresse de facturation complète.'); Object.assign(X.paiement, { raison_sociale: p.p_raison_sociale.trim(), adresse: p.p_adresse.trim(), siret: p.p_siret, tva_intra: p.p_tva_intra, facturation_complete: true }); return { ok: true }; }
    if (nom === 'partenaire_digital_conditions') { X.paiement.conditions_acceptees_le = X.paiement.conditions_acceptees_le || new Date().toISOString(); return { ok: true }; }
    if (nom === 'partenaire_fiche') { X.fiche = Object.assign({}, p.p_fiche, { maj_le: new Date().toISOString() }); return { ok: true }; }
    if (nom === 'partenaire_infos') { X.partenaire.infos = { site: p.p_site, instagram: p.p_instagram, texte: p.p_texte }; return { ok: true }; }
    if (nom === 'partenaire_invite_ajouter') {
      if (places(X) + p.p_places > X.partenaire.invitations_quota) throw new Error('Quota atteint : ' + X.partenaire.invitations_quota + ' places prévues au contrat.');
      X.invites.push({ id: 'i' + Date.now(), nom: p.p_nom, places: p.p_places, note: p.p_note }); return { ok: true };
    }
    if (nom === 'partenaire_invite_retirer') { X.invites = X.invites.filter(function (i) { return i.id !== p.p_id; }); return { ok: true }; }
    return null;
  }
  // Date d'un livrable : son échéance, sinon le milieu de son mois (« 2027-04 » vaut 15 avril 2027)
  function dateLiv(l) { return l.echeance || (l.mois ? l.mois + '-15' : null); }
  function moisLettres(m) { var p = String(m || '').split('-'); return p.length >= 2 ? MOIS[Number(p[1]) - 1] + ' ' + p[0] : ''; }
  function quandLiv(l) { return l.echeance ? V.jour(l.echeance) : l.mois ? moisLettres(l.mois) : ''; }
  // « Story de avril » devient « Story d'avril » (élision devant avril, août, octobre)
  function libelle(t) { return String(t || '').replace(/\b([Dd])e (avril|août|octobre)\b/g, "$1'$2"); }
  function categorie(c) { return c ? (CATS[c] || c) : 'Autres'; }
  function facture() { return (D.documents || []).filter(function (d) { return d.type === 'facture' && d.source === 'fichier'; })[0]; }
  function places(d) { return (d.invites || []).reduce(function (a, i) { return a + (Number(i.places) || 0); }, 0); }

  // ------------------------------------------------------------------ Écran
  var ONGLETS = [['accueil', 'Mon partenariat'], ['contreparties', 'Contreparties'], ['documents', 'Contrat et documents'], ['echanges', 'Échanges'], ['invitations', 'Invitations'], ['marque', 'Ma marque']];
  // Marque en discussion (décision de Morgan, 18/12/2026) : ni signée ni en Pack Digital. L'espace sert d'abord à échanger ;
  // contreparties et invitations restent visibles mais grisées, inaccessibles jusqu'à la signature. Étape = statut de la fiche au Dashboard.
  var ONGLETS_DISCUSSION = [['accueil', 'Accueil'], ['echanges', 'Échanges'], ['documents', 'Documents'], ['marque', 'Ma marque'], ['contreparties', 'Contreparties'], ['invitations', 'Invitations']];
  var VERROUS = { contreparties: 1, invitations: 1 };
  var ETAPES_DISCUSSION = ['Premier échange', 'Votre proposition sur mesure', 'Signature du partenariat'];
  // Pack Digital à l'étude (décision de Morgan, 20/12/2026) : l'espace s'ouvre avant l'accord. La marque y présente sa marque, remplit
  // sa fiche et sa facturation ; rien n'est accepté, aucun paiement. Même écran qu'une marque en discussion (refusée : discussion aussi).
  function digitalEtude() { return !!D.paiement && D.paiement.statut === 'nouvelle'; }
  function enDiscussion() { return D.partenaire.statut !== 'signe' && (!D.paiement || D.paiement.statut === 'nouvelle' || D.paiement.statut === 'refusee'); }
  function etapeDiscussion(s) { return digitalEtude() ? 1 : s === 'proposition' || s === 'negociation' ? 1 : 0; }
  var ETAPES_DIGITAL = ['Votre demande', 'Réponse de FLORE', 'Paiement en ligne'];
  // Kit FLORE : la médiathèque rangée dans le Dashboard (onglet visible dès qu'elle répond, rien sinon)
  var MEDIA = null;
  if (window.FLORE_MEDIA) FLORE_MEDIA.brancher(app, V.client);
  // Les chiffres de FLORE (onglet visible seulement quand le robot en a publié, 23/12/2026)
  var CHIFFRES = null;
  function vChiffres() { return CHIFFRES ? FLORE_CHIFFRES.html(CHIFFRES, { pour: 'partenaire' }) : ''; }
  function vKit() {
    return '<div class="vip-pile"><p class="vip-intro" style="margin:0">Logos, visuels et dossiers de FLORE, toujours à jour : pour vos publications et vos supports.</p>' + FLORE_MEDIA.html(MEDIA) + '</div>';
  }
  function rendre(d) {
    D = d; MEDIA = window.FLORE_MEDIA ? FLORE_MEDIA.suivre('partenaire', V, function () { if (D) rendre(D); }) : null;
    CHIFFRES = window.FLORE_CHIFFRES ? FLORE_CHIFFRES.suivre(V.rpc, V.demo, function () { if (D) rendre(D); }) : null;
    var disc = enDiscussion();
    var O = (disc ? ONGLETS_DISCUSSION : ONGLETS).concat(MEDIA ? [['kit', 'Kit FLORE']] : []).concat(CHIFFRES ? [['chiffres', 'Les chiffres']] : []);
    if (!O.some(function (o) { return o[0] === vue; }) || (disc && VERROUS[vue])) vue = 'accueil';
    var P = D.partenaire, L = D.livrables || [], fait = L.filter(function (l) { return l.statut === 'fait'; }).length, q = P.invitations_quota;
    document.title = P.nom + ' · Espace partenaire FLORE';
    var initiale = esc(String(P.nom || '?').trim().charAt(0).toUpperCase());
    var h = '<section class="vip-hero"><div class="vip-hero-in">' +
      '<div class="vip-logo">' + (P.logo ? '<img src="' + esc(P.logo) + '" alt="' + esc(P.nom) + '">' : '<b>' + initiale + '</b>') + '</div>' +
      '<div class="vip-hero-t"><span class="vip-badge">' + (disc ? (digitalEtude() ? 'Demande à l\'étude' : 'En discussion') : esc(PALIERS[P.palier] || P.formule || 'Partenaire')) + '</span><h1>' + esc(P.nom) + '</h1>' +
      (disc ? '<p>' + (digitalEtude() ? 'Bienvenue dans votre espace FLORE : présentez votre marque, nous étudions votre demande de Pack Partenaire Digital.' : 'Bienvenue dans votre espace FLORE : on y construit ensemble votre place au premier festival sans gluten et sans lactose.') + '</p></div>'
        : '<p>Merci de faire exister FLORE, le premier festival sans gluten et sans lactose.</p></div>') +
      '<div class="vip-j"><b>J-' + V.jMoins() + '</b><span>avant le 17 avril</span></div></div></section>';
    h += '<div class="vip-corps"><div class="vip-stats">' + (disc
      ? '<div class="vip-stat vip-stat-anneau"><div><b>' + (digitalEtude() ? 'Demande à l\'étude' : etapeDiscussion(P.statut) ? 'Proposition sur mesure' : 'Premier échange') + '</b><span>étape en cours</span></div></div>' +
        ['Contreparties', 'Invitations', 'Annonce publique'].map(function (t) { return '<div class="vip-stat vip-verrou"><b>' + t + '</b><span>' + (digitalEtude() ? 'après notre accord' : 'à la signature') + '</span></div>'; }).join('')
      : (L.length ? '<div class="vip-stat vip-stat-anneau">' + V.anneau(fait, L.length) + '<div><b>' + fait + ' / ' + L.length + '</b><span>contrepartie' + (L.length > 1 ? 's' : '') + ' livrée' + (L.length > 1 ? 's' : '') + '</span></div></div>'
        : '<div class="vip-stat vip-stat-anneau"><div><b>À venir</b><span>contreparties</span></div></div>') +
        '<div class="vip-stat"><b>' + (P.statut === 'signe' ? 'Signé' : 'En cours') + '</b><span>' + (P.signe_le ? 'depuis le ' + V.court(P.signe_le) : 'votre partenariat') + '</span></div>' +
        '<div class="vip-stat"><b>' + (q ? places(D) + ' / ' + q : 'À venir') + '</b><span>invitations attribuées</span></div>' +
        '<div class="vip-stat"><b>' + (P.annonce_publique ? 'En ligne' : 'Bientôt') + '</b><span>annonce publique</span></div>') + '</div>';
    h += '<nav class="vip-onglets" aria-label="Sections">' + O.map(function (o) {
      var n = o[0] === 'contreparties' ? L.length - fait : 0, ferme = disc && VERROUS[o[0]];
      return '<button type="button" data-vue="' + o[0] + '"' + (vue === o[0] ? ' aria-current="page"' : '') + (ferme ? ' disabled' : '') + '>' + o[1] + (n ? '<i>' + n + '</i>' : '') + '</button>';
    }).join('') + '</nav>' + (disc && vue === 'accueil' ? vAccueilDiscussion() : ({ accueil: vAccueil, contreparties: vContreparties, documents: vDocuments, echanges: vEchanges, invitations: vInvitations, marque: vMarque, kit: vKit, chiffres: vChiffres }[vue] || vAccueil)()) + '</div>';
    app.innerHTML = h;
    if (vue === 'echanges' || (disc && vue === 'accueil')) { var fil = app.querySelector('.vip-fil'); if (fil) fil.scrollTop = fil.scrollHeight; }
  }
  // Pack Partenaire Digital : facturation, puis paiement en ligne (conditions acceptées d'abord), puis « Payé, merci »
  function carteDigital(pay) {
    var sur = '<span class="vip-sur" style="color:var(--encre)">Pack Partenaire Digital', delai = '<p class="vip-intro" style="margin:6px 0 0">Paiement confirmé sous 48 h ouvrées.</p>';
    if (pay.statut === 'payee') {
      var f = facture();
      return '<div class="vip-carte vip-carte-soleil" style="margin-bottom:18px;display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap"><div>' + sur + '</span>' +
        '<h3>' + (pay.paye_le ? 'Payé le ' + esc(V.jour(pay.paye_le)) : 'Paiement reçu') + '. Merci !</h3><p class="vip-intro" style="margin:6px 0 0">Vos contreparties et vos invitations sont ouvertes ci-dessous.</p></div>' +
        (f ? '<button type="button" class="vip-btn vip-btn-blanc" data-doc="' + esc(f.id) + '" data-src="fichier" data-chemin="' + esc(f.chemin || '') + '">Télécharger la facture acquittée</button>' : '') + '</div>';
    }
    if (pay.statut !== 'acceptee') return '';
    if (!pay.lien && !pay.facturation_complete) return '<form id="pf-fact" class="vip-carte vip-form vip-carte-soleil" style="margin-bottom:18px">' + sur + ' · étape 1 sur 2</span><h2>Votre facturation</h2>' +
      '<p class="vip-intro">Pour établir votre facture de 1&nbsp;000&nbsp;€ HT. Le lien de paiement en ligne apparaît ici ensuite.</p>' +
      '<div class="vip-champs"><label>Raison sociale<input name="rs" maxlength="160" required value="' + esc(pay.raison_sociale || '') + '"></label><label><span>SIRET <small>(facultatif)</small></span><input name="siret" maxlength="20" inputmode="numeric" value="' + esc(pay.siret || '') + '"></label></div>' +
      '<label>Adresse de facturation<input name="adresse" maxlength="300" required autocomplete="street-address" value="' + esc(pay.adresse || '') + '" placeholder="Rue, code postal, ville"></label>' +
      '<label><span>N° de TVA intracommunautaire <small>(facultatif)</small></span><input name="tva" maxlength="20" value="' + esc(pay.tva_intra || '') + '"></label>' +
      '<button class="vip-btn" type="submit">Enregistrer ma facturation</button><p class="vip-msg" role="status"></p></form>';
    if (!pay.lien) return '<div class="vip-carte" style="margin-bottom:18px">' + sur.replace(' style="color:var(--encre)"', '') + ' · étape 2 sur 2</span><h3>Facturation reçue' + (pay.raison_sociale ? ' (' + esc(pay.raison_sociale) + ')' : '') + ' : votre lien de paiement arrive ici très vite.</h3>' + delai + '</div>';
    var ok = !!pay.conditions_acceptees_le;
    return '<div class="vip-carte vip-carte-soleil" style="margin-bottom:18px">' + sur + ' · étape 2 sur 2</span><h3>Votre facture de 1&nbsp;000&nbsp;€ HT est prête</h3>' +
      '<label class="pf-cgv" style="display:flex;gap:10px;align-items:flex-start;margin:14px 0 12px;font-weight:600;cursor:pointer"><input type="checkbox" id="pf-conditions" required' + (ok ? ' checked' : '') + ' style="width:20px;height:20px;flex:none;margin-top:1px">' +
        '<span style="font-size:15px;line-height:1.4;text-transform:none;letter-spacing:0">J\'accepte les conditions du Pack Partenaire Digital <a href="' + PACK_DIGITAL + '" target="_blank" rel="noopener" style="font-weight:400">(voir le contenu du pack)</a></span></label>' +
      '<div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap"><a class="vip-btn" id="pf-payer" href="' + esc(pay.lien) + '" target="_blank" rel="noopener"' + (ok ? '' : ' aria-disabled="true" tabindex="-1" style="opacity:.45;pointer-events:none"') + '>Payer en ligne</a>' +
        '<span class="vip-msg" role="status" style="margin:0">' + (ok ? '' : 'Cochez la case pour activer le paiement.') + '</span></div>' + delai + '</div>';
  }
  function etatLiv(l) { return l.statut === 'fait' ? 'fait' : l.statut === 'en_cours' ? 'cours' : 'avenir'; }
  function vAccueil() {
    var P = D.partenaire, L = D.livrables || [], pay = D.paiement, h = '';
    if (pay) h += carteDigital(pay);
    var etapes = [{ date: P.signe_le, titre: 'Signature du partenariat', etat: P.signe_le ? 'fait' : 'cours' }];
    if (P.annonce_le || P.annonce_publique) etapes.push({ date: P.annonce_le, titre: 'Annonce publique de votre marque', etat: P.annonce_publique ? 'fait' : 'avenir' });
    var sansDate = L.filter(function (l) { return !dateLiv(l); });
    L.forEach(function (l) { if (dateLiv(l)) etapes.push({ date: dateLiv(l), titre: libelle(l.libelle), sous: categorie(l.categorie) + (l.echeance ? '' : ' · ' + moisLettres(l.mois)), etat: etatLiv(l) }); });
    etapes.push({ date: '2027-04-17', titre: 'FLORE Festival', sous: 'Ainterexpo, Bourg-en-Bresse · 11h à 22h', etat: 'final' });
    var dernier = (D.messages || []).filter(function (m) { return m.auteur === 'flore'; }).slice(-1)[0], q = P.invitations_quota;
    h += '<div class="vip-deux"><section class="vip-carte"><header><div><span class="vip-sur">Jusqu\'au 17 avril</span><h2>Votre parcours</h2></div></header>' + V.frise(etapes.filter(function (e) { return e.date; })) +
      (sansDate.length ? '<div class="pf-sansdate" style="margin-top:22px;padding-top:16px;border-top:1px solid rgba(21,57,91,.12)"><span class="vip-sur">Sans date</span><h3 style="margin:6px 0 4px">' + sansDate.length + ' contrepartie' + (sansDate.length > 1 ? 's' : '') + ' à caler avec vous</h3>' +
        '<p class="vip-intro" style="margin:0 0 6px">La date s\'affichera ici dès qu\'elle est fixée.</p><ul class="vip-liste">' + sansDate.map(ligneLiv).join('') + '</ul></div>' : '') + '</section>' +
      '<div class="vip-pile">' +
        '<section class="vip-carte vip-carte-nuit"><span class="vip-sur">Dernier mot de FLORE</span>' + (dernier ? '<p style="font-size:17px;margin:10px 0 8px">' + esc(dernier.texte) + '</p><small style="color:rgba(255,255,255,.7)">' + V.heure(dernier.le) + '</small>' : '<p style="margin:10px 0">Une question, une date, un visuel à valider ? L\'équipe vous répond ici.</p>') +
          '<div style="margin-top:16px"><button type="button" class="vip-btn vip-btn-soleil" data-vue="echanges">Écrire à FLORE</button></div></section>' +
        '<section class="vip-billet"><div><span class="vip-sur" style="color:var(--encre)">Vos invités</span><h3>' + (q ? (q - places(D)) + ' place' + (q - places(D) > 1 ? 's' : '') + ' à attribuer' : 'Invitations') + '</h3><p>Samedi 17 avril 2027, de 11h à 22h</p>' +
          '<button type="button" class="vip-lien" style="margin-top:10px;color:var(--encre)" data-vue="invitations">Nommer mes invités</button></div><div class="vip-billet-n">' + (q ? '<b>' + q + '</b><span>places</span>' : '<span>À venir</span>') + '</div></section>' +
        '<section class="vip-carte"><span class="vip-sur">Contrat et documents</span><h3 style="margin:6px 0 12px">' + (D.documents || []).length + ' document' + ((D.documents || []).length > 1 ? 's' : '') + ' partagé' + ((D.documents || []).length > 1 ? 's' : '') + '</h3>' +
          '<button type="button" class="vip-btn vip-btn-blanc" data-vue="documents">Ouvrir</button></section>' +
      '</div></div>';
    return h;
  }
  // Accueil d'une marque en discussion : les échanges d'abord, le dossier de présentation et les étapes à côté
  function carteEtude(pay) {
    var sur = '<span class="vip-sur" style="color:var(--encre)">Pack Partenaire Digital · demande à l\'étude</span>';
    var fiche = '<button type="button" class="vip-btn vip-btn-blanc" data-vue="marque">Présenter ma marque</button>';
    if (!pay.facturation_complete) return '<form id="pf-fact" class="vip-carte vip-form vip-carte-soleil" style="margin-bottom:18px">' + sur + '<h2>Merci pour votre demande</h2>' +
      '<p class="vip-intro">Nous l\'étudions et revenons vers vous ici. En attendant, présentez votre marque et complétez votre facturation : si votre demande est retenue, votre facture sera prête plus vite. Aucun paiement avant notre accord.</p>' +
      '<div class="vip-champs"><label>Raison sociale<input name="rs" maxlength="160" required value="' + esc(pay.raison_sociale || '') + '"></label><label><span>SIRET <small>(facultatif)</small></span><input name="siret" maxlength="20" inputmode="numeric" value="' + esc(pay.siret || '') + '"></label></div>' +
      '<label>Adresse de facturation<input name="adresse" maxlength="300" required autocomplete="street-address" value="' + esc(pay.adresse || '') + '" placeholder="Rue, code postal, ville"></label>' +
      '<label><span>N° de TVA intracommunautaire <small>(facultatif)</small></span><input name="tva" maxlength="20" value="' + esc(pay.tva_intra || '') + '"></label>' +
      '<div style="display:flex;gap:10px;flex-wrap:wrap"><button class="vip-btn" type="submit">Enregistrer ma facturation</button>' + fiche + '</div><p class="vip-msg" role="status"></p></form>';
    return '<div class="vip-carte vip-carte-soleil" style="margin-bottom:18px">' + sur + '<h3>Merci, votre facturation est enregistrée' + (pay.raison_sociale ? ' (' + esc(pay.raison_sociale) + ')' : '') + '.</h3>' +
      '<p class="vip-intro" style="margin:6px 0 12px">Nous étudions votre demande et revenons vers vous ici. Aucun paiement avant notre accord.</p>' + fiche + '</div>';
  }
  function vAccueilDiscussion() {
    var P = D.partenaire, k = etapeDiscussion(P.statut), n = (D.documents || []).length, dig = digitalEtude();
    var frise = '<ol class="vip-frise">' + (dig ? ETAPES_DIGITAL : ETAPES_DISCUSSION).map(function (t, i) {
      var etat = i < k ? 'fait' : i === k ? 'cours' : 'avenir';
      var sous = dig ? (i === 1 ? 'Nous revenons vers vous ici' : i === 2 ? 'Vos contreparties s\'ouvrent alors' : '')
        : i === 1 && k === 1 ? (P.statut === 'negociation' ? 'On l\'ajuste ensemble' : 'FLORE la prépare et la dépose ici') : i === 2 ? 'Vos contreparties et vos invitations s\'ouvrent alors' : '';
      return '<li class="vip-etape ' + etat + '"><span class="vip-pastille">' + (etat === 'fait' ? '✓' : i + 1) + '</span><div class="vip-etape-t"><b>' + esc(t) + '</b>' + (sous ? '<span>' + esc(sous) + '</span>' : '') + '</div></li>';
    }).join('') + '<li class="vip-etape final"><span class="vip-pastille">17</span><div class="vip-etape-t"><small>Samedi 17 avril 2027</small><b>FLORE Festival</b><span>Ainterexpo, Bourg-en-Bresse · 11h à 22h</span></div></li></ol>';
    return (dig ? carteEtude(D.paiement) : '') + '<div class="vip-deux">' + vEchanges() + '<div class="vip-pile">' +
      '<section class="vip-carte vip-carte-nuit"><span class="vip-sur">Pour découvrir FLORE</span><h3 style="margin:6px 0 6px">Le dossier de présentation</h3>' +
        '<p style="margin:0 0 14px">Le festival, son public et ses chiffres, toujours à jour.</p><a class="vip-btn vip-btn-soleil" href="/presentation/" target="_blank" rel="noopener">Ouvrir le dossier</a></section>' +
      '<section class="vip-carte"><header><div><span class="vip-sur">Jusqu\'au 17 avril</span><h2>Les étapes</h2></div></header>' + frise + '</section>' +
      (n ? '<section class="vip-carte"><span class="vip-sur">Documents</span><h3 style="margin:6px 0 12px">' + n + ' document' + (n > 1 ? 's' : '') + ' partagé' + (n > 1 ? 's' : '') + '</h3><button type="button" class="vip-btn vip-btn-blanc" data-vue="documents">Ouvrir</button></section>' : '') +
      '</div></div>';
  }
  function ligneLiv(l) {
    var s = ST[l.statut] || ST.a_faire, d = dateLiv(l), retard = l.statut !== 'fait' && d && d < V.aujourdhui(), q = quandLiv(l);
    var ico = l.statut === 'fait' ? '✓' : l.echeance ? V.court(l.echeance).split(' ')[0] : l.mois ? V.court(l.mois + '-15').split(' ')[1] : '…';
    return '<li class="vip-ligne"><span class="vip-ico' + (l.statut === 'fait' ? ' vip-ico-soleil' : '') + '">' + esc(ico) + '</span><div><b>' + esc(libelle(l.libelle)) + '</b><small>' + esc(categorie(l.categorie)) + ' · ' + (q ? esc(q) : 'date à venir') + '</small></div>' +
      '<span class="vip-pill ' + (retard ? 'vip-p-cours' : s[1]) + '">' + (l.statut === 'fait' ? 'Fait' : retard ? 'En retard' : s[0]) + '</span></li>';
  }
  function vContreparties() {
    var L = D.livrables || [];
    if (!L.length) return '<p class="vip-vide">Vos contreparties apparaîtront ici ' + (D.partenaire.palier === 'digital' ? 'dès votre paiement' : 'dès la signature') + '.</p>';
    var G = {}; L.forEach(function (l) { var k = categorie(l.categorie); (G[k] = G[k] || []).push(l); });
    return '<p class="vip-intro">Ce que FLORE fait pour votre marque, avec les dates. Chaque ligne passe à « Fait » dès que c\'est publié ou livré.</p><div class="vip-pile">' +
      Object.keys(G).map(function (k) {
        var f = G[k].filter(function (l) { return l.statut === 'fait'; }).length;
        return '<section class="vip-carte"><header><h2>' + esc(k) + '</h2><span class="vip-pill vip-p-avenir">' + f + ' / ' + G[k].length + '</span></header><ul class="vip-liste">' + G[k].map(ligneLiv).join('') + '</ul></section>';
      }).join('') + '</div>';
  }
  function vDocuments() {
    var L = D.documents || [];
    if (!L.length) return '<p class="vip-vide">Aucun document partagé pour l\'instant.</p>';
    return '<section class="vip-carte"><header><h2>Contrat et documents</h2></header><ul class="vip-liste">' + L.map(function (d) {
      return '<li class="vip-ligne"><span class="vip-ico">' + (d.source === 'fichier' ? 'PDF' : 'DOC') + '</span><div><b>' + esc(d.titre) + '</b><small>' + esc(TYPES_DOC[d.type] || 'Document') + (d.version > 1 ? ' · version ' + d.version : '') + ' · ' + V.court(d.date) + (d.statut === 'signe' ? ' · signé' : '') + '</small></div>' +
        '<button type="button" class="vip-btn vip-btn-blanc" data-doc="' + esc(d.id) + '" data-src="' + d.source + '"' + (d.chemin ? ' data-chemin="' + esc(d.chemin) + '"' : '') + '>' + (d.source === 'fichier' ? 'Télécharger' : 'Ouvrir') + '</button></li>';
    }).join('') + '</ul></section><div id="vip-apercu" style="margin-top:18px"></div>';
  }
  function vEchanges() {
    return V.fil(D.messages, { id: 'pf-msg', moi: 'Vous', placeholder: 'Votre message à l\'équipe FLORE', intro: enDiscussion()
      ? 'Une question, une idée, un besoin : écrivez-nous ici, l\'équipe FLORE vous répond directement.'
      : 'Une question sur le contrat, une date, un visuel à valider : écrivez-nous ici.' });
  }
  function vInvitations() {
    var P = D.partenaire, I = D.invites || [], u = places(D), q = P.invitations_quota;
    if (!q) return '<p class="vip-vide">Le nombre d\'invitations prévu à votre contrat apparaîtra ici.</p>';
    var h = '<section class="vip-billet" style="margin-bottom:18px"><div><span class="vip-sur" style="color:var(--encre)">Samedi 17 avril 2027 · 11h à 22h</span><h3>' + u + ' place' + (u > 1 ? 's' : '') + ' attribuée' + (u > 1 ? 's' : '') + ' sur ' + q + '</h3><p>Chaque invité est sur la liste de l\'accueil, à son nom. Pour un jeu concours, ajoutez les gagnants dès le tirage.</p></div><div class="vip-billet-n"><b>' + (q - u) + '</b><span>restantes</span></div></section>';
    h += '<div class="vip-deux"><section class="vip-carte"><header><h2>Vos invités</h2></header>' + (I.length ? '<ul class="vip-liste">' + I.map(function (i) {
      return '<li class="vip-ligne"><span class="vip-ico vip-ico-soleil">' + i.places + '</span><div><b>' + esc(i.nom) + '</b><small>' + i.places + ' place' + (i.places > 1 ? 's' : '') + (i.note ? ' · ' + esc(String(i.note).replace(/ ?·? ?Ajouté par le partenaire$/, '')) : '') + '</small></div><button type="button" class="vip-btn vip-btn-non" data-retirer="' + esc(i.id) + '">Retirer</button></li>';
    }).join('') + '</ul>' : '<p class="vip-intro">Aucun invité pour l\'instant.</p>') + '</section>';
    h += u < q ? '<form id="pf-inv" class="vip-carte vip-form"><h2>Ajouter un invité</h2><label>Prénom et nom<input name="nom" maxlength="160" required></label>' +
      '<label>Places<select name="places">' + Array.from({ length: Math.min(10, q - u) }, function (_, k) { return '<option>' + (k + 1) + '</option>'; }).join('') + '</select></label>' +
      '<label><span>Note <small>(facultatif)</small></span><input name="note" maxlength="300" placeholder="Jeu concours, client, équipe..."></label><button class="vip-btn" type="submit">Ajouter</button><p class="vip-msg" role="status"></p></form>' : '<section class="vip-carte"><h2>Complet</h2><p class="vip-intro" style="margin-top:8px">Toutes vos places sont attribuées.</p></section>';
    return h + '</div>';
  }
  // Fiche de la marque (20/12/2026) : le plus d'informations possible, toutes facultatives (partenaire_fiche)
  var FICHE = [['activite', 'Votre activité et vos produits', 1500, 'textarea'], ['pays', 'Pays', 80], ['creation', 'Année de création', 4, 'annee'],
    ['distribution', 'Où trouve-t-on vos produits en France ?', 800, 'textarea', 'Enseignes, pharmacies, magasins bio, en ligne…'], ['labels', 'Labels et certifications', 400],
    ['public', 'Votre public', 400], ['attentes', 'Ce que vous attendez de FLORE', 800, 'textarea'], ['reseaux', 'Autres réseaux', 400, '', 'TikTok, LinkedIn, Facebook…']];
  function champFiche(c, f) {
    var v = esc(f[c[0]] || ''), l = '<span>' + c[1] + ' <small>(facultatif)</small></span>';
    if (c[3] === 'textarea') return '<label>' + l + '<textarea name="f_' + c[0] + '" rows="3" maxlength="' + c[2] + '"' + (c[4] ? ' placeholder="' + esc(c[4]) + '"' : '') + '>' + v + '</textarea></label>';
    return '<label>' + l + '<input name="f_' + c[0] + '" maxlength="' + c[2] + '" value="' + v + '"' + (c[3] === 'annee' ? ' inputmode="numeric" placeholder="2008"' : c[4] ? ' placeholder="' + esc(c[4]) + '"' : '') + '></label>';
  }
  function vMarque() {
    var i = D.partenaire.infos || {}, avecFiche = D.fiche && typeof D.fiche === 'object', f = avecFiche ? D.fiche : {};
    return '<form id="pf-marque" class="vip-carte vip-form"><span class="vip-sur">Pour le site et les publications</span><h2>Votre marque</h2><p class="vip-intro">Envoyez votre logo (SVG ou PNG haute définition) dans Échanges, avec un lien WeTransfer ou Drive.</p>' +
      '<div class="vip-champs"><label>Site<input name="site" maxlength="300" value="' + esc(i.site || '') + '" placeholder="votremarque.fr"></label><label>Instagram<input name="instagram" maxlength="120" value="' + esc(i.instagram ? '@' + i.instagram : '') + '" placeholder="@votremarque"></label></div>' +
      '<label><span>Présentation de votre marque <small>(1 200 caractères au plus)</small></span><textarea name="texte" rows="5" maxlength="1200">' + esc(i.texte || '') + '</textarea></label>' +
      (avecFiche ? '<h3 style="margin:18px 0 0">Votre fiche</h3><p class="vip-intro" style="margin:4px 0 0">Plus elle est complète, mieux nous vous connaissons.</p>' +
        champFiche(FICHE[0], f) + '<div class="vip-champs">' + champFiche(FICHE[1], f) + champFiche(FICHE[2], f) + '</div>' +
        FICHE.slice(3).map(function (c) { return champFiche(c, f); }).join('') : '') +
      '<button class="vip-btn" type="submit">Enregistrer</button><p class="vip-msg" role="status"></p></form>';
  }

  // ------------------------------------------------------------------ Actions
  app.addEventListener('click', async function (ev) {
    var v = ev.target.closest('[data-vue]');
    if (v) { vue = v.getAttribute('data-vue'); rendre(D); var o = app.querySelector('.vip-onglets'); if (o) window.scrollTo({ top: o.getBoundingClientRect().top + window.scrollY - 12, behavior: 'smooth' }); return; }
    var d = ev.target.closest('[data-doc]');
    if (d) {
      d.disabled = true;
      try {
        if (d.getAttribute('data-src') === 'fichier') {
          if (V.demo) V.dire('Démonstration : le PDF se télécharge ici.');
          else { var s = await V.client().storage.from('association').createSignedUrl(d.getAttribute('data-chemin'), 300, { download: true }); if (s.error) throw s.error; location.href = s.data.signedUrl; }
        } else {
          var doc = await V.rpc('partenaire_doc_lire', { p_id: d.getAttribute('data-doc') }), z = document.getElementById('vip-apercu');
          if (!doc) throw new Error('Ce document n\'est plus partagé.');
          z.innerHTML = '<div class="vip-apercu"><header><b>' + esc(doc.titre) + '</b><button type="button" class="vip-btn vip-btn-blanc" id="vip-fermer">Fermer</button></header><iframe sandbox="" title="' + esc(doc.titre) + '"></iframe></div>';
          z.querySelector('iframe').srcdoc = doc.html; z.scrollIntoView({ behavior: 'smooth', block: 'start' });
          document.getElementById('vip-fermer').addEventListener('click', function () { z.innerHTML = ''; });
        }
      } catch (e) { V.dire(V.erreurTexte(e)); }
      d.disabled = false; return;
    }
    var r = ev.target.closest('[data-retirer]');
    if (r) { if (!V.confirmer(r, 'Confirmer ?')) return; r.disabled = true; try { await V.rpc('partenaire_invite_retirer', { p_id: r.getAttribute('data-retirer') }); await V.recharger(); } catch (e) { V.dire(V.erreurTexte(e)); r.disabled = false; } }
  });
  app.addEventListener('change', async function (ev) {
    if (ev.target.id !== 'pf-conditions') return;
    var c = ev.target, a = document.getElementById('pf-payer'), m = a && a.parentNode.querySelector('.vip-msg');
    function activer(oui) { if (!a) return; a.style.opacity = oui ? '' : '.45'; a.style.pointerEvents = oui ? '' : 'none'; if (oui) { a.removeAttribute('aria-disabled'); a.removeAttribute('tabindex'); } else { a.setAttribute('aria-disabled', 'true'); a.setAttribute('tabindex', '-1'); } }
    if (!c.checked) { activer(false); if (m) { m.className = 'vip-msg'; m.textContent = 'Cochez la case pour activer le paiement.'; } return; }
    c.disabled = true;
    try { await V.rpc('partenaire_digital_conditions'); if (D.paiement) D.paiement.conditions_acceptees_le = D.paiement.conditions_acceptees_le || new Date().toISOString(); }
    catch (e) {
      // Tant que la migration 20261215130000_partenaire_espace n'est pas appliquée, la fonction n'existe pas : on n'empêche pas le paiement
      if (!(e && (e.code === 'PGRST202' || e.code === '42883' || /could not find the function|does not exist/i.test(e.message || '')))) { c.checked = false; c.disabled = false; if (m) { m.className = 'vip-msg err'; m.textContent = V.erreurTexte(e); } return; }
    }
    c.disabled = false; activer(true); if (m) { m.className = 'vip-msg'; m.textContent = ''; }
  });
  app.addEventListener('submit', async function (ev) {
    // Les écrans de connexion et de demande d'accès ont leurs propres formulaires (vip-commun.js, demande-acces.js) : on n'y touche pas
    if (ev.target.closest('.vip-cx')) return;
    var f = ev.target; ev.preventDefault();
    var b = f.querySelector('button[type=submit]'), m = f.querySelector('.vip-msg') || f.parentNode.querySelector('.vip-msg');
    b.disabled = true; if (m) { m.className = 'vip-msg'; m.textContent = ''; }
    try {
      if (f.id === 'pf-msg') await V.rpc('partenaire_message_envoyer', { p_texte: f.texte.value });
      else if (f.id === 'pf-inv') await V.rpc('partenaire_invite_ajouter', { p_nom: f.nom.value, p_places: Number(f.places.value), p_note: f.note.value || null });
      else if (f.id === 'pf-fact') await V.rpc('partenaire_facturation', { p_raison_sociale: f.rs.value, p_siret: f.siret.value || null, p_tva_intra: f.tva.value || null, p_adresse: f.adresse.value });
      else if (f.id === 'pf-marque') {
        await V.rpc('partenaire_infos', { p_site: f.site.value || null, p_instagram: f.instagram.value || null, p_texte: f.texte.value || null });
        if (f.querySelector('[name^="f_"]')) {
          var fi = {}; FICHE.forEach(function (c) { var x = f['f_' + c[0]]; if (x) fi[c[0]] = x.value; });
          await V.rpc('partenaire_fiche', { p_fiche: fi });
        }
      }
      await V.recharger();
      var m2 = app.querySelector('#' + f.id + ' .vip-msg'); if (m2 && f.id !== 'pf-msg') { m2.className = 'vip-msg ok'; m2.textContent = 'Enregistré.'; }
    } catch (e) { b.disabled = false; if (m) { m.className = 'vip-msg err'; m.textContent = V.erreurTexte(e); } }
  });

  V.demarrer({ session: 'flore-partenaires-session', titre: 'Espace partenaire', accroche: 'Votre espace partenaire', lire: 'partenaire_espace_lire', rendre: rendre, demo: demo,
    texteFerme: 'Votre adresse est bien connectée, mais votre espace partenaire n\'est pas encore ouvert.' });
})();
