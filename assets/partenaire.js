// FLORE 2027 · Espace partenaire (migrations 20261214160000_espace_partenaire et 20261214180000_espace_partenaire_logo)
// Tout vient des tables du Dashboard : fiche, documents partagés, livrables, invitations, paiement du Pack Digital.
(function () {
  'use strict';
  var V = window.VIP, esc = V.esc, app = document.getElementById('vip-app'), D = null, vue = 'accueil';
  var PALIERS = { majeur: 'Partenaire majeur', officiel: 'Partenaire officiel', digital: 'Partenaire Digital', media: 'Partenaire média', caution: 'Avec le parrainage', institution: 'Partenaire institutionnel', autre: 'Partenaire' };
  var ST = { a_faire: ['À venir', 'vip-p-avenir'], en_cours: ['En cours', 'vip-p-cours'], fait: ['Fait', 'vip-p-fait'] };
  var TYPES_DOC = { contrat: 'Contrat', convention: 'Convention', proposition: 'Proposition', dossier: 'Dossier', facture: 'Facture', autre: 'Document', logo: 'Logo', fiscal: 'Fiscal' };

  // ------------------------------------------------------------------ Démonstration
  var X = {
    partenaire: { nom: 'Marque Exemple', palier: 'officiel', formule: 'Partenaire officiel', statut: 'signe', signe_le: '2026-11-25', montant_ht: 4000, annonce_publique: true, annonce_le: '2026-12-01', invitations_quota: 4, logo: null, infos: { site: 'https://exemple.invalid', instagram: 'marque.exemple', texte: '' } },
    livrables: [
      { id: 'l1', libelle: 'Post d\'annonce du partenariat', categorie: 'Instagram', echeance: '2026-12-01', statut: 'fait' },
      { id: 'l2', libelle: 'Logo et lien sur la page Partenaires', categorie: 'Site', echeance: '2026-12-05', statut: 'fait' },
      { id: 'l3', libelle: 'Story dédiée avec lien', categorie: 'Instagram', echeance: '2027-01-15', statut: 'a_faire' },
      { id: 'l4', libelle: 'Logo sur l\'affiche officielle', categorie: 'Affiche', echeance: '2027-02-01', statut: 'en_cours' },
      { id: 'l5', libelle: 'Story dédiée avec lien', categorie: 'Instagram', echeance: '2027-03-15', statut: 'a_faire' },
      { id: 'l6', libelle: 'Logo sur les plans XXL du festival', categorie: 'Sur place', echeance: '2027-04-10', statut: 'a_faire' }],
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
  if (/[?&]digital\b/.test(location.search)) { X.partenaire.palier = 'digital'; X.partenaire.formule = 'Partenaire Digital'; X.paiement = /[?&]digital=facture/.test(location.search) ? { statut: 'acceptee', lien: null, facturation_complete: false } : { statut: 'acceptee', lien: 'https://exemple.invalid/payer', facturation_complete: true }; }
  function demo(nom, p) {
    if (nom === 'partenaire_espace_lire') return JSON.parse(JSON.stringify(X));
    if (nom === 'partenaire_doc_lire') return { titre: 'Contrat de partenariat 2027', html: '<h1 style="font-family:system-ui;color:#15395B">Contrat de partenariat 2027</h1><p style="font-family:system-ui">Aperçu de démonstration.</p>' };
    if (nom === 'partenaire_message_envoyer') { X.messages.push({ id: 'm' + Date.now(), auteur: 'partenaire', texte: p.p_texte, le: new Date().toISOString() }); return { ok: true }; }
    if (nom === 'partenaire_facturation') { if (!String(p.p_raison_sociale || '').trim() || String(p.p_adresse || '').trim().length < 5) throw new Error('Indiquez votre raison sociale et votre adresse de facturation complète.'); Object.assign(X.paiement, { raison_sociale: p.p_raison_sociale.trim(), adresse: p.p_adresse.trim(), siret: p.p_siret, tva_intra: p.p_tva_intra, facturation_complete: true }); return { ok: true }; }
    if (nom === 'partenaire_infos') { X.partenaire.infos = { site: p.p_site, instagram: p.p_instagram, texte: p.p_texte }; return { ok: true }; }
    if (nom === 'partenaire_invite_ajouter') {
      if (places(X) + p.p_places > X.partenaire.invitations_quota) throw new Error('Quota atteint : ' + X.partenaire.invitations_quota + ' places prévues au contrat.');
      X.invites.push({ id: 'i' + Date.now(), nom: p.p_nom, places: p.p_places, note: p.p_note }); return { ok: true };
    }
    if (nom === 'partenaire_invite_retirer') { X.invites = X.invites.filter(function (i) { return i.id !== p.p_id; }); return { ok: true }; }
    return null;
  }
  function places(d) { return (d.invites || []).reduce(function (a, i) { return a + (Number(i.places) || 0); }, 0); }

  // ------------------------------------------------------------------ Écran
  var ONGLETS = [['accueil', 'Mon partenariat'], ['contreparties', 'Contreparties'], ['documents', 'Contrat et documents'], ['echanges', 'Échanges'], ['invitations', 'Invitations'], ['marque', 'Ma marque']];
  function rendre(d) {
    D = d; var P = D.partenaire, L = D.livrables || [], fait = L.filter(function (l) { return l.statut === 'fait'; }).length, q = P.invitations_quota;
    document.title = P.nom + ' · Espace partenaire FLORE';
    var initiale = esc(String(P.nom || '?').trim().charAt(0).toUpperCase());
    var h = '<section class="vip-hero"><div class="vip-hero-in">' +
      '<div class="vip-logo">' + (P.logo ? '<img src="' + esc(P.logo) + '" alt="' + esc(P.nom) + '">' : '<b>' + initiale + '</b>') + '</div>' +
      '<div class="vip-hero-t"><span class="vip-badge">' + esc(PALIERS[P.palier] || P.formule || 'Partenaire') + '</span><h1>' + esc(P.nom) + '</h1>' +
      '<p>Merci de faire exister FLORE, le premier festival sans gluten et sans lactose.</p></div>' +
      '<div class="vip-j"><b>J-' + V.jMoins() + '</b><span>avant le 17 avril</span></div></div></section>';
    h += '<div class="vip-corps"><div class="vip-stats">' +
      '<div class="vip-stat vip-stat-anneau">' + V.anneau(fait, L.length) + '<div><b>' + fait + ' / ' + L.length + '</b><span>contreparties livrées</span></div></div>' +
      '<div class="vip-stat"><b>' + (P.statut === 'signe' ? 'Signé' : 'En cours') + '</b><span>' + (P.signe_le ? 'depuis le ' + V.court(P.signe_le) : 'votre partenariat') + '</span></div>' +
      '<div class="vip-stat"><b>' + (q ? places(D) + ' / ' + q : '·') + '</b><span>invitations attribuées</span></div>' +
      '<div class="vip-stat"><b>' + (P.annonce_publique ? 'En ligne' : 'Bientôt') + '</b><span>annonce publique</span></div></div>';
    h += '<nav class="vip-onglets" aria-label="Sections">' + ONGLETS.map(function (o) {
      var n = o[0] === 'contreparties' ? L.length - fait : 0;
      return '<button type="button" data-vue="' + o[0] + '"' + (vue === o[0] ? ' aria-current="page"' : '') + '>' + o[1] + (n ? '<i>' + n + '</i>' : '') + '</button>';
    }).join('') + '</nav>' + ({ accueil: vAccueil, contreparties: vContreparties, documents: vDocuments, echanges: vEchanges, invitations: vInvitations, marque: vMarque }[vue])() + '</div>';
    app.innerHTML = h;
    if (vue === 'echanges') { var fil = app.querySelector('.vip-fil'); if (fil) fil.scrollTop = fil.scrollHeight; }
  }
  function etatLiv(l) { return l.statut === 'fait' ? 'fait' : l.statut === 'en_cours' ? 'cours' : 'avenir'; }
  function vAccueil() {
    var P = D.partenaire, L = D.livrables || [], pay = D.paiement, h = '';
    if (pay && pay.statut === 'acceptee' && !pay.lien && !pay.facturation_complete) h += '<form id="pf-fact" class="vip-carte vip-form vip-carte-soleil" style="margin-bottom:18px"><span class="vip-sur" style="color:var(--encre)">Pack Partenaire Digital · étape 1 sur 2</span><h2>Votre facturation</h2>' +
      '<p class="vip-intro">Pour établir votre facture de 1 000 € HT. Le lien de paiement en ligne apparaît ici ensuite.</p>' +
      '<div class="vip-champs"><label>Raison sociale<input name="rs" maxlength="160" required value="' + esc(pay.raison_sociale || '') + '"></label><label><span>SIRET <small>(facultatif)</small></span><input name="siret" maxlength="20" inputmode="numeric" value="' + esc(pay.siret || '') + '"></label></div>' +
      '<label>Adresse de facturation<input name="adresse" maxlength="300" required autocomplete="street-address" value="' + esc(pay.adresse || '') + '" placeholder="Rue, code postal, ville"></label>' +
      '<label><span>N° de TVA intracommunautaire <small>(facultatif)</small></span><input name="tva" maxlength="20" value="' + esc(pay.tva_intra || '') + '"></label>' +
      '<button class="vip-btn" type="submit">Enregistrer ma facturation</button><p class="vip-msg" role="status"></p></form>';
    else if (pay && pay.statut === 'acceptee' && !pay.lien) h += '<div class="vip-carte" style="margin-bottom:18px"><span class="vip-sur">Pack Partenaire Digital · étape 2 sur 2</span><h3>Facturation reçue (' + esc(pay.raison_sociale) + ') : votre lien de paiement arrive ici très vite.</h3></div>';
    else if (pay && pay.statut === 'acceptee' && pay.lien) h += '<div class="vip-carte vip-carte-soleil" style="margin-bottom:18px;display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap"><div><span class="vip-sur" style="color:var(--encre)">Pack Partenaire Digital</span><h3>Votre facture de 1 000 € HT est prête</h3></div><a class="vip-btn" href="' + esc(pay.lien) + '" target="_blank" rel="noopener">Payer en ligne</a></div>';
    var etapes = [{ date: P.signe_le, titre: 'Signature du partenariat', etat: P.signe_le ? 'fait' : 'cours' }];
    if (P.annonce_le || P.annonce_publique) etapes.push({ date: P.annonce_le, titre: 'Annonce publique de votre marque', etat: P.annonce_publique ? 'fait' : 'avenir' });
    L.forEach(function (l) { etapes.push({ date: l.echeance || (l.mois ? l.mois + '-15' : null), titre: l.libelle, sous: l.categorie, etat: etatLiv(l) }); });
    etapes.push({ date: '2027-04-17', titre: 'FLORE Festival', sous: 'Ainterexpo, Bourg-en-Bresse · 11h à 22h', etat: 'final' });
    var dernier = (D.messages || []).filter(function (m) { return m.auteur === 'flore'; }).slice(-1)[0], q = P.invitations_quota;
    h += '<div class="vip-deux"><section class="vip-carte"><header><div><span class="vip-sur">Jusqu\'au 17 avril</span><h2>Votre parcours</h2></div></header>' + V.frise(etapes.filter(function (e) { return e.date; })) + '</section>' +
      '<div class="vip-pile">' +
        '<section class="vip-carte vip-carte-nuit"><span class="vip-sur">Dernier mot de FLORE</span>' + (dernier ? '<p style="font-size:17px;margin:10px 0 8px">' + esc(dernier.texte) + '</p><small style="color:rgba(255,255,255,.7)">' + V.heure(dernier.le) + '</small>' : '<p style="margin:10px 0">Une question, une date, un visuel à valider ? L\'équipe vous répond ici.</p>') +
          '<div style="margin-top:16px"><button type="button" class="vip-btn vip-btn-soleil" data-vue="echanges">Écrire à FLORE</button></div></section>' +
        '<section class="vip-billet"><div><span class="vip-sur" style="color:var(--encre)">Vos invités</span><h3>' + (q ? (q - places(D)) + ' place' + (q - places(D) > 1 ? 's' : '') + ' à attribuer' : 'Invitations') + '</h3><p>Samedi 17 avril 2027, de 11h à 22h</p>' +
          '<button type="button" class="vip-lien" style="margin-top:10px;color:var(--encre)" data-vue="invitations">Nommer mes invités</button></div><div class="vip-billet-n"><b>' + (q || 0) + '</b><span>places</span></div></section>' +
        '<section class="vip-carte"><span class="vip-sur">Contrat et documents</span><h3 style="margin:6px 0 12px">' + (D.documents || []).length + ' document' + ((D.documents || []).length > 1 ? 's' : '') + ' partagé' + ((D.documents || []).length > 1 ? 's' : '') + '</h3>' +
          '<button type="button" class="vip-btn vip-btn-blanc" data-vue="documents">Ouvrir</button></section>' +
      '</div></div>';
    return h;
  }
  function ligneLiv(l) {
    var s = ST[l.statut] || ST.a_faire, retard = l.statut !== 'fait' && l.echeance && l.echeance < V.aujourdhui();
    return '<li class="vip-ligne"><span class="vip-ico' + (l.statut === 'fait' ? ' vip-ico-soleil' : '') + '">' + (l.statut === 'fait' ? '✓' : (l.echeance ? V.court(l.echeance).split(' ')[0] : '·')) + '</span><div><b>' + esc(l.libelle) + '</b><small>' + esc(l.categorie || '') + (l.echeance ? ' · ' + V.jour(l.echeance) : '') + '</small></div>' +
      '<span class="vip-pill ' + (retard ? 'vip-p-cours' : s[1]) + '">' + (l.statut === 'fait' ? 'Fait' : s[0]) + '</span></li>';
  }
  function vContreparties() {
    var L = D.livrables || [];
    if (!L.length) return '<p class="vip-vide">Vos contreparties apparaîtront ici dès la signature.</p>';
    var G = {}; L.forEach(function (l) { var k = l.categorie || 'Autres'; (G[k] = G[k] || []).push(l); });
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
    var M = D.messages || [];
    return '<section class="vip-carte"><header><h2>Échanges avec FLORE</h2></header><div class="vip-fil">' + (M.length ? M.map(function (m) {
      var moi = m.auteur !== 'flore';
      return '<div class="vip-m ' + (moi ? 'vip-m-moi' : 'vip-m-flore') + '"><div class="vip-bulle">' + esc(m.texte).replace(/\n/g, '<br>') + '</div><small>' + (moi ? 'Vous' : 'FLORE') + ' · ' + V.heure(m.le) + (moi && m.lu ? ' · lu' : '') + '</small></div>';
    }).join('') : '<p class="vip-intro">Une question sur le contrat, une date, un visuel à valider : écrivez-nous ici.</p>') + '</div>' +
      '<form id="pf-msg" class="vip-saisie"><textarea name="texte" rows="2" maxlength="4000" placeholder="Votre message à l\'équipe FLORE" required></textarea><button class="vip-btn" type="submit">Envoyer</button></form><p class="vip-msg" role="status"></p></section>';
  }
  function vInvitations() {
    var P = D.partenaire, I = D.invites || [], u = places(D), q = P.invitations_quota;
    if (!q) return '<p class="vip-vide">Vos invitations s\'ouvriront ici avec votre partenariat.</p>';
    var h = '<section class="vip-billet" style="margin-bottom:18px"><div><span class="vip-sur" style="color:var(--encre)">Samedi 17 avril 2027 · 11h à 22h</span><h3>' + u + ' place' + (u > 1 ? 's' : '') + ' attribuée' + (u > 1 ? 's' : '') + ' sur ' + q + '</h3><p>Chaque invité est sur la liste de l\'accueil, à son nom. Pour un jeu concours, ajoutez les gagnants dès le tirage.</p></div><div class="vip-billet-n"><b>' + (q - u) + '</b><span>restantes</span></div></section>';
    h += '<div class="vip-deux"><section class="vip-carte"><header><h2>Vos invités</h2></header>' + (I.length ? '<ul class="vip-liste">' + I.map(function (i) {
      return '<li class="vip-ligne"><span class="vip-ico vip-ico-soleil">' + i.places + '</span><div><b>' + esc(i.nom) + '</b><small>' + i.places + ' place' + (i.places > 1 ? 's' : '') + (i.note ? ' · ' + esc(String(i.note).replace(/ ?·? ?Ajouté par le partenaire$/, '')) : '') + '</small></div><button type="button" class="vip-btn vip-btn-non" data-retirer="' + esc(i.id) + '">Retirer</button></li>';
    }).join('') + '</ul>' : '<p class="vip-intro">Aucun invité pour l\'instant.</p>') + '</section>';
    h += u < q ? '<form id="pf-inv" class="vip-carte vip-form"><h2>Ajouter un invité</h2><label>Prénom et nom<input name="nom" maxlength="160" required></label>' +
      '<label>Places<select name="places">' + Array.from({ length: Math.min(10, q - u) }, function (_, k) { return '<option>' + (k + 1) + '</option>'; }).join('') + '</select></label>' +
      '<label><span>Note <small>(facultatif)</small></span><input name="note" maxlength="300" placeholder="Jeu concours, client, équipe..."></label><button class="vip-btn" type="submit">Ajouter</button><p class="vip-msg" role="status"></p></form>' : '<section class="vip-carte"><h2>Complet</h2><p class="vip-intro" style="margin-top:8px">Toutes vos places sont attribuées.</p></section>';
    return h + '</div>';
  }
  function vMarque() {
    var i = D.partenaire.infos || {};
    return '<form id="pf-marque" class="vip-carte vip-form"><span class="vip-sur">Pour le site et les publications</span><h2>Votre marque</h2><p class="vip-intro">Votre logo en haute définition (SVG ou PNG) : envoyez-le dans Échanges avec un lien de téléchargement.</p>' +
      '<div class="vip-champs"><label>Site<input name="site" maxlength="300" value="' + esc(i.site || '') + '" placeholder="votremarque.fr"></label><label>Instagram<input name="instagram" maxlength="120" value="' + esc(i.instagram ? '@' + i.instagram : '') + '" placeholder="@votremarque"></label></div>' +
      '<label><span>Présentation de votre marque <small>(1 200 caractères au plus)</small></span><textarea name="texte" rows="5" maxlength="1200">' + esc(i.texte || '') + '</textarea></label>' +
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
          if (V.demo) alert('Démonstration : le PDF se télécharge ici.');
          else { var s = await V.client().storage.from('association').createSignedUrl(d.getAttribute('data-chemin'), 300, { download: true }); if (s.error) throw s.error; location.href = s.data.signedUrl; }
        } else {
          var doc = await V.rpc('partenaire_doc_lire', { p_id: d.getAttribute('data-doc') }), z = document.getElementById('vip-apercu');
          if (!doc) throw new Error('Ce document n\'est plus partagé.');
          z.innerHTML = '<div class="vip-apercu"><header><b>' + esc(doc.titre) + '</b><button type="button" class="vip-btn vip-btn-blanc" id="vip-fermer">Fermer</button></header><iframe sandbox="" title="' + esc(doc.titre) + '"></iframe></div>';
          z.querySelector('iframe').srcdoc = doc.html; z.scrollIntoView({ behavior: 'smooth', block: 'start' });
          document.getElementById('vip-fermer').addEventListener('click', function () { z.innerHTML = ''; });
        }
      } catch (e) { alert(V.erreurTexte(e)); }
      d.disabled = false; return;
    }
    var r = ev.target.closest('[data-retirer]');
    if (r) { if (!confirm('Retirer cet invité de la liste ?')) return; r.disabled = true; try { await V.rpc('partenaire_invite_retirer', { p_id: r.getAttribute('data-retirer') }); await V.recharger(); } catch (e) { alert(V.erreurTexte(e)); r.disabled = false; } }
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
      else if (f.id === 'pf-marque') await V.rpc('partenaire_infos', { p_site: f.site.value || null, p_instagram: f.instagram.value || null, p_texte: f.texte.value || null });
      await V.recharger();
      var m2 = app.querySelector('#' + f.id + ' .vip-msg'); if (m2 && f.id !== 'pf-msg') { m2.className = 'vip-msg ok'; m2.textContent = 'Enregistré.'; }
    } catch (e) { b.disabled = false; if (m) { m.className = 'vip-msg err'; m.textContent = V.erreurTexte(e); } }
  });

  V.demarrer({ session: 'flore-partenaires-session', titre: 'Espace partenaire', accroche: 'Votre espace partenaire', lire: 'partenaire_espace_lire', rendre: rendre, demo: demo,
    texteFerme: 'Votre adresse est bien connectée, mais votre espace partenaire n\'est pas encore ouvert.' });
})();
