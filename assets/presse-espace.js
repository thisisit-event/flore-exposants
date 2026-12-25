// FLORE 2027 · Espace presse (migrations 20261214190000_espaces_benevole_presse, 20261215020000_espace_presse_kit,
// 20261215180000_espace_presse_profil). Refonte du 15/12/2026 : profil du journaliste, communiqués synchronisés depuis
// le Dashboard (presse_communiques « envoyé »), le festival en un coup d'œil (artistes et partenaires annoncés), kit,
// demandes et échanges. Tant que la migration du 15/12 n'est pas appliquée, l'écran se replie sans erreur.
(function () {
  'use strict';
  var V = window.VIP, esc = V.esc, app = document.getElementById('vip-app'), D = null, vue = 'accueil';
  var NOUVEAU = /[?&]nouveau\b/.test(location.search);
  var OBJETS = { accreditation: 'Accréditation', interview: 'Interview', question: 'Question', visuels: 'Visuels HD' };
  var ST = { nouvelle: ['En cours de traitement', 'vip-p-avenir'], acceptee: ['Acceptée', 'vip-p-fait'], traitee: ['Traitée', 'vip-p-fait'], refusee: ['Non retenue', 'vip-p-non'] };
  var FONCTIONS = { journaliste: 'Journaliste', redaction_chef: 'Rédaction en chef', photographe: 'Photographe', cadreur: 'Cadreur ou vidéaste', animateur: 'Animation', createur: 'Création de contenu', pigiste: 'Pigiste', autre: 'Presse' };
  var TYPES = { presse_ecrite: 'Presse écrite', magazine: 'Magazine', web: 'Média web', radio: 'Radio', tele: 'Télévision', agence: 'Agence', createur: 'Création de contenu' };
  var PORTEES = { local: 'Locale', regional: 'Régionale', national: 'Nationale', specialise: 'Spécialisée', international: 'Internationale' };
  var SUJETS = { gastronomie: 'Gastronomie', sante: 'Santé', sans_gluten: 'Sans gluten', nutrition: 'Nutrition', musique: 'Musique', culture: 'Culture', lifestyle: 'Lifestyle', famille: 'Famille',
    economie: 'Économie', entrepreneuriat: 'Entrepreneuriat', tourisme: 'Tourisme', local: 'Vie locale', environnement: 'Environnement', evenementiel: 'Événementiel' };
  var SITE = 'https://flore-festival.fr', LOGO = 'https://enjoylife.b-cdn.net/Flore/FLORE-FESTIVAL-LOGO.svg', DOSSIER = SITE + '/dossier/';

  // ------------------------------------------------------------------ Démonstration (?demo, ?demo&nouveau)
  var X = {
    moi: { prenom: 'Jade', nom: 'Exemple', media: 'Le Journal Exemple', type_media: 'magazine', fonction: 'journaliste', depuis: '2026-12-11T10:00:00Z' },
    profil: { id: '00000000-0000-4000-8000-000000000001', email: 'jade@journal-exemple.fr', prenom: 'Jade', nom: 'Exemple', fonction: 'journaliste', media: 'Le Journal Exemple', type_media: 'magazine',
      portee: 'regional', telephone: '06 12 34 56 78', photo_chemin: null, photo_type: null, site: 'https://journal-exemple.fr', instagram: null, linkedin: null, autre_reseau: null,
      sujets: ['gastronomie', 'sante', 'local'], communiques_vus_le: '2026-12-08T09:00:00Z' },
    demandes: [
      { id: 'd2', objets: ['interview'], sujet: 'Portrait de l\'équipe fondatrice pour le numéro de mars.', interview_avec: 'L\'équipe fondatrice', echeance: '2027-02-20', accompagnants: 0, statut: 'nouvelle', cree_le: '2026-12-13T09:00:00Z' },
      { id: 'd1', objets: ['accreditation', 'visuels'], sujet: 'Reportage le jour du festival.', interview_avec: null, echeance: null, accompagnants: 1, statut: 'acceptee', statut_le: '2026-12-12T15:00:00Z', places: 2, cree_le: '2026-12-11T10:00:00Z' }],
    kit: [],
    communiques: [
      { id: 'c3', titre: 'FLORE 2027 annonce ses premiers artistes', resume: 'ESTL, Lily et Kristina Moe Hals rejoignent la programmation du samedi 17 avril à Ainterexpo.', lien: DOSSIER, date: '2026-12-12', publie_le: '2026-12-12T09:00:00Z' },
      { id: 'c2', titre: 'La billetterie de FLORE 2027 est ouverte', resume: 'Pass Journée et Pass Soirée en vente, en cinq langues.', lien: null, date: '2026-12-05', publie_le: '2026-12-05T09:00:00Z' },
      { id: 'c1', titre: 'Le premier festival sans gluten et sans lactose de France arrive à Bourg-en-Bresse', resume: 'Une journée de gastronomie, de concerts et de rencontres, le 17 avril 2027.', lien: null, date: '2026-08-22', publie_le: '2026-08-22T09:00:00Z' }],
    artistes: [{ nom: 'ESTL', slug: 'estl' }, { nom: 'Lily', slug: 'lily' }, { nom: 'Kristina Moe Hals', slug: 'kristina-moe-hals' }],
    partenaires: [{ nom: 'Schär' }, { nom: 'Gutsense' }, { nom: 'AFDIAG' }, { nom: 'Radio Scoop' }],
    messages: [{ auteur: 'membre', texte: 'Bonjour, pourrons-nous photographier les stands avant l\'ouverture ?', cree_le: '2026-12-12T10:00:00Z', lu: true }, { auteur: 'flore', texte: 'Bonjour Jade, oui : rendez-vous à 10h15 à l\'accueil, on vous fait faire le tour avant l\'ouverture.', cree_le: '2026-12-12T16:00:00Z' }]
  };
  if (NOUVEAU) {
    // Journaliste qui arrive : accès validé, profil repris de sa demande d'accès, rien d'autre
    X.demandes = []; X.messages = [];
    X.profil = { id: X.profil.id, email: 'jade@journal-exemple.fr', prenom: 'Jade', nom: 'Exemple', media: 'Le Journal Exemple', fonction: null, type_media: null, portee: null, telephone: null,
      photo_chemin: null, photo_type: null, site: null, instagram: null, linkedin: null, autre_reseau: null, sujets: [], communiques_vus_le: null };
    X.moi = { prenom: 'Jade', nom: 'Exemple', media: 'Le Journal Exemple', depuis: new Date().toISOString() };
  }
  function demo(nom, p) {
    if (nom === 'presse_espace_lire') return JSON.parse(JSON.stringify(X));
    if (nom === 'presse_espace_demander') { X.demandes.unshift({ id: 'n' + Date.now(), objets: p.p_objets, sujet: p.p_sujet, interview_avec: p.p_interview_avec, echeance: p.p_echeance, accompagnants: p.p_accompagnants, statut: 'nouvelle', cree_le: new Date().toISOString() }); return { ok: true }; }
    if (nom === 'espace_message_envoyer') { X.messages.push({ auteur: 'membre', texte: p.p_texte, cree_le: new Date().toISOString() }); return { ok: true }; }
    if (nom === 'presse_profil_enregistrer') {
      Object.keys(p.p).forEach(function (k) { X.profil[k] = p.p[k]; });
      ['prenom', 'nom', 'media', 'fonction', 'type_media'].forEach(function (k) { X.moi[k] = X.profil[k]; });
      return { ok: true, id: X.profil.id };
    }
    if (nom === 'presse_communiques_vus') { X.profil.communiques_vus_le = new Date().toISOString(); return { ok: true }; }
    return null;
  }
  // Migration du 15/12 pas encore appliquée : fonction ou colonne absente, on se replie sans erreur
  function absente(e) { return /PGRST202|PGRST204|42703|42883/.test((e && e.code) || '') || /could not find the function|does not exist/i.test((e && e.message) || ''); }

  // ------------------------------------------------------------------ Données dérivées
  function P() { return (D && D.profil) || null; }
  function moi() { var p = P() || {}, m = D.moi || {}; return { prenom: p.prenom || m.prenom || '', nom: p.nom || m.nom || '', media: p.media || m.media || '', fonction: p.fonction || m.fonction }; }
  function accreditation() { return (D.demandes || []).filter(function (d) { return d.places; })[0] || null; }
  function accredEnCours() { return (D.demandes || []).some(function (d) { return d.statut === 'nouvelle' && d.objets.indexOf('accreditation') >= 0; }); }
  // Le logo officiel et le dossier de présentation sont toujours là, même si presse_kit n'a pas encore de ligne pour eux
  function kit() {
    var K = (D && D.kit) || [];
    var a = function (c) { return K.some(function (k) { return k.categorie === c; }); };
    var B = 'https://espace.flore-festival.fr/assets/';
    return K.concat(a('logos') ? [] : [{ categorie: 'logos', titre: 'Logo officiel FLORE', description: 'Version vectorielle, fond transparent', url: LOGO, format: 'SVG' },
        { categorie: 'logos', titre: 'Logo FLORE noir', description: 'Pour les fonds clairs', url: B + 'logo-flore-noir.png', format: 'PNG' },
        { categorie: 'logos', titre: 'Logo FLORE blanc', description: 'Pour les fonds foncés et les photos', url: B + 'logo-flore-blanc.png', format: 'PNG' }],
      a('dossier') ? [] : [{ categorie: 'dossier', titre: 'Dossier de présentation', description: 'Le concept, le lieu, l\'équipe et les chiffres clés', url: DOSSIER, format: 'Page web' }]);
  }
  // Communiqués : ceux publiés dans le Dashboard, plus ceux du kit (catégorie « communique »), sans doublon de lien
  function communiques() {
    var L = (D.communiques || []).slice(), liens = L.map(function (c) { return c.lien; }).filter(Boolean);
    ((D.kit || []).filter(function (k) { return k.categorie === 'communique' && liens.indexOf(k.url) < 0; })).forEach(function (k) {
      L.push({ id: 'kit-' + k.url, titre: k.titre, resume: k.description, lien: k.url, date: null, publie_le: null, format: k.format });
    });
    return L;
  }
  var vusAffiches = null; // date de dernière visite figée au chargement : « Nouveau » reste visible pendant la visite
  function estNouveau(c) { return !!c.publie_le && (!vusAffiches || c.publie_le > vusAffiches); }
  function nbNouveaux() { var v = P() && P().communiques_vus_le; return communiques().filter(function (c) { return c.publie_le && (!v || c.publie_le > v); }).length; }
  var A_VENIR = [['communique', 'Communiqué de presse', 'Le prochain communiqué de FLORE 2027'], ['photos', 'Photos HD', 'Ambiance, lieu et équipe, libres de droits pour la presse'],
    ['affiche', 'Affiche officielle 2027', 'En haute définition, pour illustrer vos articles'], ['chiffres', 'Chiffres clés', 'Billets, exposants, communauté : les chiffres à jour']];
  function aVenir() {
    var K = kit(), C = communiques().length;
    return A_VENIR.filter(function (x) { return !(x[0] === 'communique' && C) && !K.some(function (k) { return k.categorie === x[0]; }); });
  }
  // Profil : 7 points, chacun utile à l'équipe presse
  function pointsProfil() {
    var p = P() || {};
    return [['Prénom et nom', !!(p.prenom && p.nom)], ['Fonction', !!p.fonction], ['Type de média', !!(p.media && p.type_media)], ['Portée du média', !!p.portee],
      ['Téléphone', !!p.telephone], ['Photo ou logo', !!p.photo_chemin], ['Sujets couverts', !!(p.sujets && p.sujets.length)]];
  }

  // ------------------------------------------------------------------ Photo ou logo (stockage privé, adresse signée)
  var urls = {}, enCours = {};
  function urlPhoto() {
    var p = P(); if (!p || !p.photo_chemin) return null;
    if (urls[p.photo_chemin]) return urls[p.photo_chemin];
    if (!V.demo && !enCours[p.photo_chemin] && V.client()) {
      var c = p.photo_chemin; enCours[c] = true;
      V.client().storage.from('presse').createSignedUrl(c, 3600).then(function (r) { if (r && r.data && r.data.signedUrl) { urls[c] = r.data.signedUrl; if (D) rendre(D); } }).catch(function () {});
    }
    return null;
  }
  function initiales() { var m = moi(); return ((m.prenom || m.media || '?').charAt(0) + (m.nom || '').charAt(0)).toUpperCase(); }
  function vignette() {
    var u = urlPhoto(), logo = (P() || {}).photo_type === 'logo';
    return '<div class="vip-logo px-vignette' + (u && logo ? ' px-vignette-logo' : ' vip-avatar') + '">' + (u ? '<img src="' + esc(u) + '" alt="">' : '<b>' + esc(initiales()) + '</b>') + '</div>';
  }

  // ------------------------------------------------------------------ Écran
  var ONGLETS = [['accueil', 'Accueil'], ['communiques', 'Communiqués'], ['festival', 'Le festival'], ['ressources', 'Kit presse'], ['demandes', 'Mes demandes'],
    ['nouvelle', 'Nouvelle demande'], ['echanges', 'Échanges'], ['profil', 'Mon profil']];
  var TITRES = { communiques: ['Communiqués', 'Chaque communiqué de FLORE arrive ici dès sa parution.'], festival: ['Le festival', 'Ce qui est annoncé, à jour, pour préparer votre sujet.'],
    ressources: ['Kit presse', 'Logos, dossier, visuels : libres pour la presse.'], demandes: ['Mes demandes', 'Accréditation, interview, visuels : leur suite, au même endroit.'],
    nouvelle: ['Nouvelle demande', 'L\'équipe presse vous répond ici.'], echanges: ['Échanges', 'Une question pratique, un horaire : écrivez-nous.'],
    profil: ['Mon profil', 'Ce que l\'équipe presse sait de vous et de votre média.'] };
  var CAT = [['communique', 'Communiqués', 'C'], ['photos', 'Photos HD', 'P'], ['logos', 'Logos', 'L'], ['dossier', 'Dossier de présentation', 'D'], ['chiffres', 'Chiffres clés', '#'], ['autre', 'Autres documents', '+']];

  // Médiathèque FLORE (rangée dans le Dashboard) : dès qu'elle répond, elle remplace le kit d'avant
  var MEDIA = null;
  if (window.FLORE_MEDIA) FLORE_MEDIA.brancher(app, V.client);
  // Les chiffres de FLORE (onglet visible seulement quand le robot en a publié, 23/12/2026)
  var CHIFFRES = null;
  function vChiffres() { return CHIFFRES ? FLORE_CHIFFRES.html(CHIFFRES, { pour: 'presse' }) : vAccueil(); }
  function rendre(d) {
    D = d; MEDIA = window.FLORE_MEDIA ? FLORE_MEDIA.suivre('presse', V, function () { if (D) rendre(D); }) : null;
    CHIFFRES = window.FLORE_CHIFFRES ? FLORE_CHIFFRES.suivre(V.rpc, V.demo, function () { if (D) rendre(D); }) : null;
    if (vusAffiches === null) vusAffiches = (P() && P().communiques_vus_le) || '';
    var m = moi(), nonLu = (D.messages || []).length && D.messages[D.messages.length - 1].auteur === 'flore', n = nbNouveaux();
    document.title = (m.media || 'Espace presse') + ' · Espace presse FLORE';
    var nomComplet = (m.prenom + ' ' + m.nom).trim() || m.media;
    var h = '<section class="vip-hero px-hero' + (vue === 'accueil' ? '' : ' px-hero-compact') + '"><div class="vip-hero-in">' + vignette() +
      '<div class="vip-hero-t"><span class="vip-badge">Espace presse' + (m.fonction && FONCTIONS[m.fonction] ? ' · ' + esc(FONCTIONS[m.fonction]) : '') + '</span><h1>' + esc(nomComplet) + '</h1>' +
      '<p>' + esc([m.media, 'Samedi 17 avril 2027 · Ainterexpo, Bourg-en-Bresse'].filter(Boolean).join(' · ')) + '</p></div>' +
      '<div class="vip-j"><b>J-' + V.jMoins() + '</b><span>avant le festival</span></div></div></section>';
    var O = CHIFFRES ? ONGLETS.slice(0, 3).concat([['chiffres', 'Les chiffres']], ONGLETS.slice(3)) : ONGLETS;
    h += '<nav class="vip-onglets" aria-label="Sections">' + O.map(function (o) {
      var pastille = o[0] === 'echanges' && nonLu && vue !== 'echanges' ? '<i>1</i>' : o[0] === 'communiques' && n && vue !== 'communiques' ? '<i>' + n + '</i>' : '';
      return '<button type="button" data-vue="' + o[0] + '"' + (vue === o[0] ? ' aria-current="page"' : '') + '>' + o[1] + pastille + '</button>';
    }).join('') + '</nav>';
    var T = TITRES[vue];
    h += '<div class="vip-corps">' + (T ? '<div class="px-titre"><h2>' + T[0] + '</h2><p>' + T[1] + '</p></div>' : '') +
      ({ accueil: vAccueil, communiques: vCommuniques, festival: vFestival, ressources: vRessources, demandes: vDemandes, nouvelle: vNouvelle, echanges: vEchanges, profil: vProfil, chiffres: vChiffres }[vue] || vAccueil)() + '</div>';
    app.innerHTML = h;
    if (vue === 'echanges') { var f = app.querySelector('.vip-fil'); if (f) f.scrollTop = f.scrollHeight; }
    if (vue === 'profil') brancherProfil();
  }

  // ---------- Accueil
  function vAccueil() {
    var L = D.demandes || [], A = accreditation(), pts = pointsProfil(), faits = pts.filter(function (x) { return x[1]; }).length, C = communiques();
    var h = '<div class="vip-stats">' +
      '<div class="vip-stat vip-stat-anneau">' + (A ? '<div style="font:800 34px/1 var(--titre)">' + A.places + '</div>' : '') + '<div><b style="font-size:18px">' + (A ? (A.places > 1 ? 'places accréditées' : 'place accréditée') : 'Accréditation') + '</b><span>' + (A ? 'pour le 17 avril' : accredEnCours() ? 'demande en cours' : 'pas encore demandée') + '</span></div></div>' +
      '<div class="vip-stat"><b>' + C.length + '</b><span>communiqué' + (C.length > 1 ? 's' : '') + '</span></div>' +
      '<div class="vip-stat"><b>' + L.length + '</b><span>demande' + (L.length > 1 ? 's' : '') + '</span></div>' +
      '<div class="vip-stat"><b>' + (P() ? faits + '/' + pts.length : '0') + '</b><span>profil</span></div></div>';
    // Une chose à faire, en tête : le profil tant qu'il n'est pas complet
    if (P() && faits < pts.length) {
      var manque = pts.filter(function (x) { return !x[1]; }).map(function (x) { return x[0]; });
      h += '<section class="vip-carte vip-carte-soleil px-afaire"><div class="px-afaire-in">' + V.anneau(faits, pts.length) + '<div><span class="vip-sur">' + (faits <= 3 ? 'Pour commencer' : 'Presque fini') + '</span>' +
        '<h3 style="margin:4px 0">Complétez votre profil</h3><p class="vip-intro" style="margin:0">Il manque : ' + esc(manque.join(', ').toLowerCase()) + '. L\'équipe presse vous répond plus vite, avec ce qui vous concerne.</p></div></div>' +
        '<button type="button" class="vip-btn" data-vue="profil">Compléter mon profil</button></section>';
    }
    h += '<div class="vip-deux"><div class="vip-pile">' + carteUne(C) + parcours() + '</div><div class="vip-pile">';
    h += '<section class="vip-carte"><header><h2>Mes demandes</h2>' + (L.length ? '<button type="button" class="vip-lien" data-vue="demandes">Tout voir</button>' : '') + '</header>' +
      (L.length ? '<ul class="vip-liste">' + L.slice(0, 3).map(function (d) {
        var s = ST[d.statut] || ST.nouvelle;
        return '<li class="vip-ligne"><div><b>' + esc(d.objets.map(function (o) { return OBJETS[o] || o; }).join(' · ')) + '</b><small>Envoyée le ' + V.court(d.cree_le) + '</small></div><span class="vip-pill ' + s[1] + '">' + s[0] + '</span></li>';
      }).join('') + '</ul>' : '<p class="vip-intro" style="margin:0">Accréditation pour le 17 avril, interview, visuels\u00a0: l\'équipe presse vous répond ici.</p>') +
      '<button type="button" class="vip-btn" data-vue="nouvelle" style="margin-top:12px">Faire une demande</button></section>';
    h += carteContact() + '</div></div>';
    return h;
  }
  function carteUne(C) {
    if (!C.length) return '<section class="vip-carte"><span class="vip-sur">À la une</span><h3 style="margin:6px 0">Le prochain communiqué arrive ici</h3><p class="vip-intro" style="margin:0">Dès sa parution, il s\'affiche dans votre espace, avec son lien. Rien à faire de votre côté.</p></section>';
    var c = C[0];
    return '<section class="vip-carte vip-carte-nuit px-une"><div class="px-une-tete"><span class="vip-sur">À la une' + (c.date ? ' · ' + esc(V.jour(c.date)) : '') + '</span>' + (estNouveau(c) ? '<span class="px-nouveau">Nouveau</span>' : '') + '</div>' +
      '<h2>' + esc(c.titre) + '</h2>' + (c.resume ? '<p>' + esc(c.resume) + '</p>' : '') +
      '<div class="px-actions">' + boutonCp(c, true) + (C.length > 1 ? '<button type="button" class="vip-btn vip-btn-blanc" data-vue="communiques">Tous les communiqués (' + C.length + ')</button>' : '') + '</div></section>';
  }
  function boutonCp(c, principal) {
    if (!c.lien || !/^https:\/\//.test(c.lien)) return '';
    var pdf = /\.pdf(\?|$)/i.test(c.lien) || /pdf/i.test(c.format || '');
    return '<a class="vip-btn' + (principal ? '' : ' vip-btn-blanc') + '" href="' + esc(c.lien) + '" target="_blank" rel="noopener" data-cp-vu>' + (pdf ? 'Ouvrir le PDF' : 'Lire le communiqué') + '</a>';
  }
  // Mon parcours presse : en colonne, chaque étape se valide toute seule (même présentation que l'espace exposant)
  function parcours() {
    var A = accreditation(), pts = pointsProfil(), faits = pts.filter(function (x) { return x[1]; }).length;
    var E = [
      { etat: 'ok', titre: 'Accès à l\'espace presse', texte: 'Communiqués, kit et demandes, au même endroit.' },
      P() ? { etat: faits >= pts.length ? 'ok' : 'cours', titre: 'Profil complété', texte: faits >= pts.length ? 'Merci : l\'équipe presse sait à qui elle parle.' : faits + ' point' + (faits > 1 ? 's' : '') + ' sur ' + pts.length + '.', action: faits < pts.length ? ['profil', 'Compléter'] : null } : null,
      A ? { etat: 'ok', titre: 'Accréditation confirmée', texte: A.places + ' place' + (A.places > 1 ? 's' : '') + ' à votre nom sur la liste de l\'accueil presse.' }
        : accredEnCours() ? { etat: 'cours', titre: 'Accréditation demandée', texte: 'L\'équipe presse vous répond ici.' }
          : { etat: 'avenir', titre: 'Accréditation pour le 17 avril', texte: 'Pour venir couvrir le festival, avec vos accompagnants.', action: ['nouvelle', 'Demander'] },
      { etat: 'avenir', titre: 'Samedi 17 avril 2027', texte: 'Accueil presse à l\'entrée d\'Ainterexpo, ouverture au public à 11h.' }].filter(Boolean);
    var mot = { ok: '✓ Validé', cours: 'En cours', avenir: 'À venir' };
    return '<section class="vip-carte"><header><h2>Mon parcours presse</h2></header><ol class="situation">' + E.map(function (e) {
      return '<li class="situation-etape situation-' + e.etat + '"><span class="situation-rond" aria-hidden="true">' + (e.etat === 'ok' ? '✓' : '') + '</span><div class="situation-corps">' +
        '<div class="situation-tete"><h3>' + esc(e.titre) + '</h3><span class="situation-etat">' + mot[e.etat] + '</span></div><p>' + esc(e.texte) + '</p>' +
        (e.action ? '<button type="button" class="vip-btn" data-vue="' + e.action[0] + '">' + e.action[1] + '</button>' : '') + '</div></li>';
    }).join('') + '</ol></section>';
  }
  function carteContact() {
    return '<section class="vip-carte vip-carte-nuit"><span class="vip-sur">Contact presse</span><h3 style="margin:6px 0 8px">Une question, une interview ?</h3>' +
      '<p style="color:var(--nuit-texte);margin:0 0 12px">Écrivez-nous dans vos échanges, ou à <a href="mailto:contact@flore-festival.fr">contact@flore-festival.fr</a>.</p>' +
      '<button type="button" class="vip-btn" data-vue="echanges">Écrire à l\'équipe presse</button></section>';
  }

  // ---------- Communiqués
  function vCommuniques() {
    var C = communiques();
    if (!C.length) return '<div class="vip-vide">Aucun communiqué pour l\'instant. Le premier s\'affichera ici dès sa parution.</div>';
    return '<div class="px-cps">' + C.map(function (c, i) {
      return '<article class="vip-carte px-cp' + (i === 0 ? ' px-cp-une' : '') + '"><div class="px-cp-date">' + (c.date ? '<b>' + esc(V.court(c.date)) + '</b><span>' + esc(String(c.date).slice(0, 4)) + '</span>' : '<b>CP</b>') + '</div>' +
        '<div class="px-cp-corps">' + (estNouveau(c) ? '<span class="px-nouveau">Nouveau</span>' : '') + '<h3>' + esc(c.titre) + '</h3>' + (c.resume ? '<p>' + esc(c.resume) + '</p>' : '') +
        (boutonCp(c, i === 0) || '<small class="px-discret">Lien à venir</small>') + '</div></article>';
    }).join('') + '</div>';
  }

  // ---------- Le festival
  function vFestival() {
    var Ar = D.artistes, Pa = D.partenaires;
    var h = '<div class="px-chiffres"><div><b>17.04.27</b><span>Samedi, 11h à 22h</span></div><div><b>1<sup>re</sup></b><span>édition</span></div><div><b>6</b><span>univers</span></div><div><b>2</b><span>pass : Journée, Soirée</span></div></div>';
    h += '<div class="vip-deux"><div class="vip-pile">';
    h += '<section class="vip-carte vip-carte-nuit"><span class="vip-sur">L\'essentiel</span><h2 style="margin:6px 0 8px">Le premier festival sans gluten et sans lactose de France</h2>' +
      '<p style="color:var(--nuit-texte);margin:0">Une journée de fête autour de la gastronomie, de la musique et des rencontres, ouverte à tous. Le Jardin des Saveurs est entièrement sans gluten et sans lactose.</p></section>';
    h += '<section class="vip-carte"><header><h2>Au programme</h2></header><ul class="vip-liste">' +
      [['Jardin des Saveurs', 'Restauration sur place, entièrement sans gluten et sans lactose'], ['Boutique', 'Marques et artisans, produits à emporter'],
        ['Concerts', 'Une scène jusqu\'à 22h'], ['Causeries', 'Conférences et rencontres autour de l\'alimentation et de la santé'],
        ['Salon', 'Un coin plus calme pour manger et discuter entre deux concerts'], ['Cocon', 'Une zone calme, à l\'écart du bruit et de la foule']].map(function (u, i) {
        return '<li class="vip-ligne"><span class="vip-ico vip-ico-soleil">' + (i + 1) + '</span><div><b>' + u[0] + '</b><small>' + u[1] + '</small></div></li>';
      }).join('') + '</ul><p class="px-discret" style="margin-top:10px">Horaires de passage annoncés plus près du festival.</p></section>';
    h += '<section class="vip-carte"><header><h2>Artistes annoncés</h2>' + (Ar && Ar.length ? '<span class="px-discret">' + Ar.length + '</span>' : '') + '</header>' +
      (Ar && Ar.length ? '<ul class="px-noms">' + Ar.map(function (a) {
        return '<li><a href="' + SITE + '/artistes/' + encodeURIComponent(a.slug) + '/" target="_blank" rel="noopener">' + esc(a.nom) + '</a></li>';
      }).join('') + '</ul><p class="px-discret" style="margin-top:10px">Biographie et photos officielles sur chaque fiche.</p>'
        : '<p class="vip-intro" style="margin:0">La programmation s\'annonce au fil des semaines : chaque nom arrive ici le jour de son annonce.</p>') + '</section>';
    h += '<section class="vip-carte"><header><h2>Partenaires annoncés</h2></header>' +
      (Pa && Pa.length ? '<ul class="px-partenaires">' + Pa.map(function (p) {
        return '<li>' + (p.logo ? '<img src="' + esc(p.logo) + '" alt="' + esc(p.nom) + '" loading="lazy">' : '<b>' + esc(p.nom) + '</b>') + '</li>';
      }).join('') + '</ul>' : '<p class="vip-intro">Les partenaires s\'annoncent ici dès qu\'ils sont publics.</p>') +
      '<a class="vip-lien" href="' + SITE + '/partenaires/" target="_blank" rel="noopener">Voir les partenaires sur le site</a></section>';
    h += '</div><div class="vip-pile">';
    h += '<section class="vip-carte"><header><h2>Accès presse le jour J</h2></header><ol class="px-etapes">' +
      ['Accréditation nominative, à demander ici : votre nom est sur la liste de l\'accueil presse.', 'Présentez-vous à l\'entrée avec une pièce d\'identité. Ouverture au public à 11h.',
        'Photo ou vidéo avant l\'ouverture, interview sur place : demandez-le à l\'avance, on organise.', 'Accompagnants (photographe, cadreur) : précisez-les dans votre demande.'].map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') +
      '</ol>' + (accreditation() ? '' : '<button type="button" class="vip-btn" data-vue="nouvelle" style="margin-top:12px">Demander mon accréditation</button>') + '</section>';
    h += '<section class="vip-carte"><header><h2>Venir</h2></header><ul class="vip-liste">' +
      [['A', 'Ainterexpo', '25 avenue du Maréchal Juin, 01000 Bourg-en-Bresse'], ['P', 'Parking gratuit sur place', 'Parking vélo à l\'entrée'],
        ['G', 'Gare de Bourg-en-Bresse', 'À quelques minutes : Lyon en TER, Genève et Paris en TGV'], ['B', 'Bus', 'Réseau Rubis, lignes 2 et 6']].map(function (x, i) {
        return '<li class="vip-ligne"><span class="vip-ico' + (i ? ' vip-ico-soleil' : '') + '">' + x[0] + '</span><div><b>' + esc(x[1]) + '</b><small>' + esc(x[2]) + '</small></div></li>';
      }).join('') + '</ul><a class="vip-lien" href="' + SITE + '/infos-pratiques/" target="_blank" rel="noopener" style="display:inline-block;margin-top:10px">Infos pratiques</a></section>';
    h += carteContact() + '</div></div>';
    return h;
  }

  // ---------- Kit presse
  function lienKit(k) { return /^https:\/\//.test(k.url) ? k.url : SITE + '/'; }
  function ligneKit(k, i) {
    var c = CAT.find(function (x) { return x[0] === k.categorie; }) || CAT[5];
    return '<a class="vip-ligne" href="' + esc(lienKit(k)) + '" target="_blank" rel="noopener"><span class="vip-ico' + (i % 2 ? ' vip-ico-soleil' : '') + '">' + c[2] + '</span><div><b>' + esc(k.titre) + '</b><small>' + esc([k.format, k.description].filter(Boolean).join(' · ')) + '</small></div></a>';
  }
  function ligneAVenir(x) {
    return '<div class="vip-ligne px-avenir"><span class="vip-ico vip-ico-soleil">…</span><div><b>' + esc(x[1]) + '</b><small>' + esc(x[2]) + '</small></div><span class="vip-pill vip-p-avenir">À venir</span></div>';
  }
  function vRessources() {
    var nC0 = communiques().length;
    if (MEDIA) return '<div class="vip-pile">' + FLORE_MEDIA.html(MEDIA) + '<div class="vip-deux">' +
      (nC0 ? '<section class="vip-carte"><span class="vip-sur">Communiqués</span><p class="vip-intro" style="margin:8px 0 12px">' + nC0 + ' communiqué' + (nC0 > 1 ? 's' : '') + ' en ligne, le plus récent en tête.</p><button type="button" class="vip-btn vip-btn-blanc" data-vue="communiques">Voir les communiqués</button></section>' : '') +
      '<section class="vip-carte vip-carte-nuit"><span class="vip-sur">Besoin d\'autre chose ?</span><h3 style="margin:6px 0 12px">Un visuel précis, une photo de l\'équipe</h3><button type="button" class="vip-btn" data-vue="nouvelle">Demander des visuels</button></section></div></div>';
    var K = kit().filter(function (k) { return k.categorie !== 'communique'; });
    var blocs = CAT.map(function (c) {
      var L = K.filter(function (k) { return k.categorie === c[0]; }); if (!L.length) return '';
      return '<section class="vip-carte"><span class="vip-sur">' + c[1] + '</span><div class="vip-liste" style="margin-top:12px">' + L.map(ligneKit).join('') + '</div></section>';
    }).join('');
    var nC = communiques().length;
    return '<div class="vip-deux"><div class="vip-pile">' + blocs + '</div><div class="vip-pile">' +
      (nC ? '<section class="vip-carte"><span class="vip-sur">Communiqués</span><p class="vip-intro" style="margin:8px 0 12px">' + nC + ' communiqué' + (nC > 1 ? 's' : '') + ' en ligne, le plus récent en tête.</p><button type="button" class="vip-btn vip-btn-blanc" data-vue="communiques">Voir les communiqués</button></section>' : '') +
      (aVenir().length ? '<section class="vip-carte"><span class="vip-sur">Bientôt dans le kit</span><div class="vip-liste" style="margin-top:12px">' + aVenir().map(ligneAVenir).join('') + '</div></section>' : '') +
      '<section class="vip-carte vip-carte-nuit"><span class="vip-sur">Besoin d\'autre chose ?</span><h3 style="margin:6px 0 12px">Un visuel précis, une photo de l\'équipe</h3><button type="button" class="vip-btn" data-vue="nouvelle">Demander des visuels</button></section></div></div>';
  }

  // ---------- Demandes
  function carte(d) {
    var s = ST[d.statut] || ST.nouvelle;
    return '<section class="vip-carte"><header><div><span class="vip-sur">' + d.objets.map(function (o) { return OBJETS[o] || o; }).join(' · ') + '</span><h3 style="margin-top:4px">' + esc(d.sujet) + '</h3></div><span class="vip-pill ' + s[1] + '">' + s[0] + '</span></header>' +
      '<p class="vip-intro" style="margin:0">' + [d.interview_avec ? 'Interview : ' + esc(d.interview_avec) : '', d.echeance ? 'Pour le ' + V.jour(d.echeance) : '', d.accompagnants ? d.accompagnants + ' accompagnant' + (d.accompagnants > 1 ? 's' : '') : '', 'envoyée le ' + V.court(d.cree_le)].filter(Boolean).join(' · ') + '</p>' +
      (d.places ? '<div class="vip-billet" style="margin-top:14px"><div><span class="vip-sur" style="color:var(--encre)">Samedi 17 avril 2027 · Ainterexpo</span><h3>Accréditation confirmée</h3><p>Votre nom est sur la liste de l\'accueil presse. Présentez-vous avec une pièce d\'identité.</p></div><div class="vip-billet-n"><b>' + d.places + '</b><span>place' + (d.places > 1 ? 's' : '') + '</span></div></div>' : '') + '</section>';
  }
  function vDemandes() {
    var L = D.demandes || [];
    return '<div class="vip-pile">' + (L.length ? L.map(carte).join('') : '<div class="vip-vide">Pas encore de demande.</div>') +
      '<div><button type="button" class="vip-btn" data-vue="nouvelle">Nouvelle demande</button></div></div>';
  }
  function vNouvelle() {
    var m = moi();
    return '<div class="vip-deux"><form class="vip-carte vip-form" id="xf-demande"><span class="vip-sur">Envoyée avec votre profil : ' + esc([(m.prenom + ' ' + m.nom).trim(), m.media].filter(Boolean).join(', ')) + '</span>' +
      '<div class="vip-liste">' + Object.keys(OBJETS).map(function (k) { return '<label class="vip-case"><input type="checkbox" name="objet" value="' + k + '"><span>' + OBJETS[k] + '</span></label>'; }).join('') + '</div>' +
      '<label>Votre sujet, votre angle<textarea name="sujet" rows="3" maxlength="2000" required placeholder="Ce que vous préparez, pour quel support"></textarea></label>' +
      '<div class="vip-champs"><label><span>Interview avec <small>(facultatif)</small></span><input name="avec" maxlength="300" placeholder="L\'équipe, un exposant, un artiste..."></label><label><span>Échéance <small>(facultatif)</small></span><input name="echeance" type="date" min="' + V.aujourdhui() + '"></label></div>' +
      '<label><span>Accompagnants le jour J <small>(photographe, cadreur, pour une accréditation)</small></span><select name="acc"><option value="0">Aucun</option><option value="1">1</option><option value="2">2</option><option value="3">3</option></select></label>' +
      '<button class="vip-btn" type="submit">Envoyer ma demande</button><p class="vip-msg" role="status"></p></form>' +
      '<section class="vip-carte vip-carte-nuit"><span class="vip-sur">Comment ça marche</span><ol style="margin:12px 0 0;padding-left:20px;display:grid;gap:10px"><li>Votre demande arrive à l\'équipe presse.</li><li>Vous suivez sa réponse dans Mes demandes.</li><li>Accréditation acceptée : votre nom est sur la liste de l\'accueil le 17 avril.</li></ol>' +
      '<button type="button" class="vip-lien" data-vue="profil" style="color:#fff;margin-top:12px">Modifier mon profil</button></section></div>';
  }
  function vEchanges() { return V.fil(D.messages, { id: 'xf-msg', moi: 'Vous', intro: 'Une question pratique, un horaire, une précision : écrivez-nous ici.', placeholder: 'Votre message à l\'équipe presse' }); }

  // ---------- Mon profil
  var photoAttente = null; // { chemin, url, type } : image déposée (ou retirée : chemin vide), enregistrée avec le profil
  function opt(L, v) { return '<option value="">Choisir</option>' + Object.keys(L).map(function (k) { return '<option value="' + k + '"' + (v === k ? ' selected' : '') + '>' + L[k] + '</option>'; }).join(''); }
  function vProfil() {
    var p = P(), m = moi();
    if (!p) return '<div class="vip-vide">Votre profil arrive très bientôt dans cet espace. En attendant, vos coordonnées sont celles de votre demande : ' + esc([(m.prenom + ' ' + m.nom).trim(), m.media].filter(Boolean).join(', ')) + '.</div>';
    var aImage = photoAttente ? !!photoAttente.chemin : !!p.photo_chemin, u = photoAttente ? photoAttente.url : urlPhoto();
    var type = (photoAttente && photoAttente.type) || p.photo_type || 'photo';
    var pts = pointsProfil(), faits = pts.filter(function (x) { return x[1]; }).length;
    var champ = function (n, l, v, o) { o = o || {}; return '<label><span>' + l + '</span><input name="' + n + '" value="' + esc(v || '') + '"' + (o.max ? ' maxlength="' + o.max + '"' : '') + (o.req ? ' required' : '') + (o.type ? ' type="' + o.type + '"' : '') + (o.ph ? ' placeholder="' + esc(o.ph) + '"' : '') + (o.auto ? ' autocomplete="' + o.auto + '"' : '') + '></label>'; };
    return '<form class="px-profil" id="xf-profil" novalidate><div class="vip-deux"><div class="vip-pile">' +
      '<section class="vip-carte vip-form"><span class="vip-sur">Vous</span>' +
      '<div class="px-image"><div class="px-image-apercu' + (u && type === 'logo' ? ' logo' : '') + '">' + (u ? '<img src="' + esc(u) + '" alt="">' : '<b>' + esc(initiales()) + '</b>') + '</div>' +
      '<div class="px-image-t"><b>Votre photo ou le logo du média</b><small>JPG ou PNG, réduite avant l\'envoi.</small><div class="px-image-actions"><label class="vip-btn vip-btn-blanc px-fichier">' + (aImage ? 'Changer' : 'Ajouter une image') + '<input type="file" name="fichier" accept="image/jpeg,image/png,image/webp"></label>' +
      (aImage ? '<button type="button" class="vip-lien" id="px-retirer">Retirer</button>' : '') + '</div>' +
      (aImage ? '<div class="px-radios" role="radiogroup" aria-label="Type d\'image"><label><input type="radio" name="photo_type" value="photo"' + (type !== 'logo' ? ' checked' : '') + '> Ma photo</label><label><input type="radio" name="photo_type" value="logo"' + (type === 'logo' ? ' checked' : '') + '> Logo du média</label></div>' : '') +
      '</div></div>' +
      '<div class="vip-champs">' + champ('prenom', 'Prénom', p.prenom, { max: 80, req: true, auto: 'given-name' }) + champ('nom', 'Nom', p.nom, { max: 80, req: true, auto: 'family-name' }) + '</div>' +
      '<div class="vip-champs"><label><span>Fonction</span><select name="fonction">' + opt(FONCTIONS, p.fonction) + '</select></label>' + champ('telephone', 'Téléphone', p.telephone, { max: 30, type: 'tel', auto: 'tel', ph: '06 12 34 56 78' }) + '</div>' +
      '<p class="px-discret">Adresse de connexion : ' + esc(p.email || '') + '</p></section>' +
      '<section class="vip-carte vip-form"><span class="vip-sur">Votre média</span>' + champ('media', 'Nom du média', p.media, { max: 120, req: true, auto: 'organization' }) +
      '<div class="vip-champs"><label><span>Type de média</span><select name="type_media">' + opt(TYPES, p.type_media) + '</select></label><label><span>Portée</span><select name="portee">' + opt(PORTEES, p.portee) + '</select></label></div></section>' +
      '</div><div class="vip-pile">' +
      '<section class="vip-carte vip-form"><span class="vip-sur">Sujets que vous couvrez · 8 au plus</span><div class="px-sujets">' + Object.keys(SUJETS).map(function (k) {
        return '<label class="px-sujet"><input type="checkbox" name="sujets" value="' + k + '"' + ((p.sujets || []).indexOf(k) >= 0 ? ' checked' : '') + '><span>' + SUJETS[k] + '</span></label>';
      }).join('') + '</div></section>' +
      '<section class="vip-carte vip-form"><span class="vip-sur">Réseaux · facultatif</span>' +
      champ('site', 'Site du média', p.site, { max: 200, ph: 'journal.fr', auto: 'url' }) + champ('instagram', 'Instagram', p.instagram, { max: 200, ph: '@votre-compte' }) +
      champ('linkedin', 'LinkedIn', p.linkedin, { max: 200, ph: 'linkedin.com/in/...' }) + champ('autre_reseau', 'Autre réseau', p.autre_reseau, { max: 200, ph: 'TikTok, YouTube, X...' }) + '</section>' +
      '<section class="vip-carte px-enregistrer">' + V.anneau(faits, pts.length) + '<div><button class="vip-btn" type="submit">Enregistrer mon profil</button><p class="vip-msg" role="status"></p></div></section>' +
      '</div></div></form>';
  }
  // Un pseudo ou une adresse sans https deviennent une adresse complète (la base n'accepte que https://)
  function adresse(v, reseau) {
    v = String(v || '').trim(); if (!v) return null;
    if (reseau === 'instagram' && /^@?[A-Za-z0-9._]{1,60}$/.test(v)) return 'https://www.instagram.com/' + v.replace(/^@/, '') + '/';
    if (/^http:\/\//i.test(v)) v = v.replace(/^http:/i, 'https:');
    if (!/^https:\/\//i.test(v)) v = 'https://' + v.replace(/^\/+/, '');
    return v;
  }
  function brancherProfil() {
    var f = document.getElementById('xf-profil'); if (!f) return;
    var r = document.getElementById('px-retirer');
    if (r) r.addEventListener('click', function () { photoAttente = { chemin: null, url: null, type: null }; rendre(D); });
    f.fichier.addEventListener('change', async function () {
      var fichier = f.fichier.files[0], msg = f.querySelector('.vip-msg'); if (!fichier) return;
      msg.className = 'vip-msg'; msg.textContent = 'Préparation de l\'image…';
      try {
        if (fichier.size > 15 * 1048576) throw new Error('Image trop lourde : 15 Mo au plus.');
        var type = (f.querySelector('[name=photo_type]:checked') || {}).value || (photoAttente && photoAttente.type) || P().photo_type || 'photo';
        var b = await reduire(fichier, type === 'logo');
        var chemin = 'profils/' + P().id + '/' + type + '-' + Date.now() + '.' + b.ext;
        if (!V.demo) {
          var up = await V.client().storage.from('presse').upload(chemin, b.blob, { contentType: b.type, upsert: false });
          if (up.error) throw up.error;
        }
        photoAttente = { chemin: chemin, url: URL.createObjectURL(b.blob), type: type };
        rendre(D);
        var m2 = document.querySelector('#xf-profil .vip-msg'); if (m2) { m2.className = 'vip-msg ok'; m2.textContent = 'Image prête : enregistrez votre profil.'; }
      } catch (e) { msg.className = 'vip-msg err'; msg.textContent = /bucket|not found|row-level|policy/i.test((e && e.message) || '') ? 'Le dépôt d\'image arrive très bientôt.' : V.erreurTexte(e); }
    });
  }
  // Réduction dans le navigateur : 600 px au plus, JPEG (PNG gardé pour un logo, à cause de la transparence)
  function reduire(fichier, logo) {
    return new Promise(function (ok, ko) {
      var img = new Image(), u = URL.createObjectURL(fichier);
      img.onload = function () {
        var k = Math.min(1, 600 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
        var x = c.getContext('2d'), png = logo && /png|webp/i.test(fichier.type);
        if (!png) { x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); }
        x.drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(u);
        c.toBlob(function (b) { if (b) ok({ blob: b, type: png ? 'image/png' : 'image/jpeg', ext: png ? 'png' : 'jpg' }); else ko(new Error('Cette image ne peut pas être lue.')); }, png ? 'image/png' : 'image/jpeg', 0.85);
      };
      img.onerror = function () { URL.revokeObjectURL(u); ko(new Error('Cette image ne peut pas être lue : envoyez un JPG ou un PNG.')); };
      img.src = u;
    });
  }
  async function enregistrerProfil(f) {
    var p = P(), sujets = Array.prototype.map.call(f.querySelectorAll('[name=sujets]:checked'), function (x) { return x.value; });
    if (sujets.length > 8) throw new Error('Sujets : 8 au plus.');
    if (!f.prenom.value.trim() || !f.nom.value.trim() || !f.media.value.trim()) throw new Error('Prénom, nom et média sont nécessaires.');
    var chemin = photoAttente ? photoAttente.chemin : p.photo_chemin, ancien = p.photo_chemin;
    var v = { prenom: f.prenom.value.trim(), nom: f.nom.value.trim(), media: f.media.value.trim(), telephone: f.telephone.value.trim() || null,
      fonction: f.fonction.value || null, type_media: f.type_media.value || null, portee: f.portee.value || null, sujets: sujets,
      site: adresse(f.site.value, 'site'), instagram: adresse(f.instagram.value, 'instagram'), linkedin: adresse(f.linkedin.value, 'linkedin'), autre_reseau: adresse(f.autre_reseau.value, 'autre'),
      photo_chemin: chemin || null, photo_type: chemin ? ((f.querySelector('[name=photo_type]:checked') || {}).value || (photoAttente && photoAttente.type) || 'photo') : null };
    await V.rpc('presse_profil_enregistrer', { p: v });
    if (photoAttente && photoAttente.chemin) urls[photoAttente.chemin] = photoAttente.url;
    // L'ancienne image ne sert plus : on la retire du stockage (sans bloquer si cela échoue)
    if (!V.demo && ancien && ancien !== chemin) V.client().storage.from('presse').remove([ancien]).catch(function () {});
    photoAttente = null;
  }

  // ------------------------------------------------------------------ Actions
  function marquerVus() {
    if (!P() || !nbNouveaux()) return;
    P().communiques_vus_le = new Date().toISOString();
    Promise.resolve().then(function () { return V.rpc('presse_communiques_vus'); }).catch(function () {});
  }
  app.addEventListener('click', function (ev) {
    if (ev.target.closest('[data-cp-vu]')) marquerVus();
    var v = ev.target.closest('[data-vue]');
    if (!v) return;
    var avant = vue; vue = v.getAttribute('data-vue');
    if (avant === 'profil' && vue !== 'profil') photoAttente = null;
    if (vue === 'communiques') marquerVus();
    rendre(D);
    var o = app.querySelector('.vip-onglets'); if (o) window.scrollTo({ top: o.getBoundingClientRect().top + window.scrollY - 12, behavior: 'smooth' });
  });
  app.addEventListener('change', function (ev) {
    // Sujets : 8 au plus
    if (ev.target.name === 'sujets' && ev.target.checked && app.querySelectorAll('[name=sujets]:checked').length > 8) {
      ev.target.checked = false; var m = app.querySelector('#xf-profil .vip-msg'); if (m) { m.className = 'vip-msg err'; m.textContent = 'Sujets : 8 au plus.'; }
    }
    if (ev.target.name === 'photo_type' && photoAttente) photoAttente.type = ev.target.value;
  });
  app.addEventListener('submit', async function (ev) {
    // Les écrans de connexion et de demande d'accès ont leurs propres formulaires (vip-commun.js, demande-acces.js) : on n'y touche pas
    if (ev.target.closest('.vip-cx')) return;
    var f = ev.target; ev.preventDefault();
    var b = f.querySelector('button[type=submit]'), m = f.querySelector('.vip-msg') || f.parentNode.querySelector('.vip-msg');
    b.disabled = true;
    try {
      if (f.id === 'xf-msg') await V.rpc('espace_message_envoyer', { p_espace: 'presse', p_texte: f.texte.value });
      else if (f.id === 'xf-demande') {
        var o = Array.prototype.map.call(f.querySelectorAll('[name=objet]:checked'), function (x) { return x.value; });
        if (!o.length) throw new Error('Cochez au moins une demande.');
        await V.rpc('presse_espace_demander', { p_objets: o, p_sujet: f.sujet.value, p_interview_avec: f.avec.value || null, p_echeance: f.echeance.value || null, p_accompagnants: Number(f.acc.value) });
        vue = 'demandes';
      } else if (f.id === 'xf-profil') {
        await enregistrerProfil(f);
        await V.recharger();
        var m3 = document.querySelector('#xf-profil .vip-msg'); if (m3) { m3.className = 'vip-msg ok'; m3.textContent = 'Profil enregistré.'; }
        return;
      }
      await V.recharger();
    } catch (e) {
      b.disabled = false;
      if (m) { m.className = 'vip-msg err'; m.textContent = absente(e) ? 'Cette fonction arrive très bientôt dans votre espace.' : V.erreurTexte(e); }
    }
  });

  V.demarrer({ session: 'flore-presse-session', titre: 'Espace presse', accroche: 'Votre espace presse', lire: 'presse_espace_lire', rendre: rendre, demo: demo,
    texteConnexion: 'Saisissez votre adresse e-mail professionnelle : vous recevrez un code de connexion à 6 chiffres.',
    texteFerme: 'Votre adresse est bien connectée, mais l\'espace presse n\'est pas encore ouvert.' });
})();
