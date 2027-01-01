// FLORE 2027 · Espace équipe : bénévoles, comité, bureau, production (refonte du 15/12/2026).
// Migrations 20261214190000_espaces_benevole_presse, 20261215000000_membres_fiche_dispos et 20261215200000_espace_benevole_envies.
// Ce que chacun voit dépend de son rôle (personnes.type) :
//   bénévole  accueil, fiche, envies de missions, moments, missions, équipe, infos pratiques, papiers, échanges
//   comité    son rôle (relecture des dossiers exposants dans le Dashboard, onglet Exposants), fiche, moments, infos, papiers
//   bureau    son rôle dans l'association, fiche, moments, infos, papiers
//   pro       fiche, missions, infos, droit à l'image (son contrat remplace la convention)
// Tolérant à l'absence de la dernière migration : envies et infos se replient proprement (PGRST202, 42703, 42883).
(function () {
  'use strict';
  var V = window.VIP, esc = V.esc, app = document.getElementById('vip-app'), D = null, vue = 'accueil', photoUrl = '', photoDe = '', sansEnvies = false;
  var ESPACES = { hall_a: 'Hall A', hall_b: 'Hall B', accueil: 'Accueil', auditorium: 'Auditorium', parvis: 'Entrée 2', parking: 'Parking', exterieur: 'Extérieur' };
  var JOURS = { vendredi: 'Vendredi 16 avril', samedi: 'Samedi 17 avril', dimanche: 'Dimanche 18 avril' };
  var JOUR_DATE = { vendredi: '2027-04-16', samedi: '2027-04-17' };
  var ROLES = { benevole: 'Bénévole FLORE', comite: 'Membre du comité', bureau: 'Membre du bureau', pro: 'Production FLORE' };
  var DASHBOARD_EXPOSANTS = 'https://admin.flore-festival.fr/exposants';

  // Les moments du festival, en un clic (le festival ouvre de 11 h à 22 h ; jamais le dimanche, on range le samedi soir)
  var MOMENTS = [['2027-04-16', '08:00', '20:00', 'Vendredi 16 avril', 'Montage, la veille'],
                 ['2027-04-17', '08:00', '11:00', 'Avant l\'ouverture', 'Samedi, 8 h à 11 h'],
                 ['2027-04-17', '11:00', '14:00', 'Ouverture et midi', 'Samedi, 11 h à 14 h'],
                 ['2027-04-17', '14:00', '18:00', 'Après-midi', 'Samedi, 14 h à 18 h'],
                 ['2027-04-17', '18:00', '22:00', 'Soirée', 'Samedi, 18 h à 22 h'],
                 ['2027-04-17', '22:00', '00:00', 'Démontage', 'Samedi, 22 h à minuit']];
  // Envies de missions : même liste fermée que la base (droits.equipes_missions_liste)
  var ENVIES = [['accueil', 'Accueil du public', 'Sourire, orienter, répondre'],
                ['billetterie', 'Billetterie et contrôle', 'Scanner les billets à l\'entrée'],
                ['information', 'Point info', 'Programme, plan, bons conseils'],
                ['bars', 'Bars', 'Servir avec le sourire'],
                ['jardin', 'Jardin des Saveurs', 'Tables, propreté, orientation au food court'],
                ['technique', 'Scène et technique', 'Épauler la régie et le plateau'],
                ['coulisses', 'Artistes et coulisses', 'Loges, backstage, accueil des artistes'],
                ['logistique', 'Logistique', 'Ravitailler les bars, le matériel FLORE'],
                ['proprete', 'Propreté et tri', 'Un site propre, un tri bien fait'],
                ['photo', 'Presse et photo', 'Accueillir la presse, photos et vidéos'],
                ['installation', 'Montage', 'Installer le festival la veille'],
                ['demontage', 'Démontage', 'Samedi, de 22 h à minuit'],
                ['indifferent', 'Peu importe', 'Là où on a besoin de toi']];
  var IMAGE = [['image_nom', 'Mon prénom et mon nom', 'peuvent apparaître dans les contenus de FLORE (organigramme public, remerciements)'],
               ['image_photo', 'Les photos et vidéos où j\'apparais', 'peuvent être publiées par FLORE (site, réseaux, presse, aftermovie)'],
               ['image_metier', 'Mon métier ou ma structure', 'peuvent être cités à côté de mon nom'],
               ['image_instagram', 'Mon compte Instagram', 'peut être identifié dans les publications de FLORE']];

  // Convention d'engagement bénévole, version 1 (parametres.convention_benevole_version). Toute nouvelle version
  // s'écrit ici ET passe la version en base : chacun la re-signe. Le texte signé ne change pas ; « En bref » le résume.
  var CONVENTION = { 1: [
    ['Entre les deux parties', 'MG Entertainment, association loi 1901, 7 rue Pierre Bernin, 01800 Meximieux, organisatrice de FLORE Festival (« l\'association »), et la personne qui signe ci-dessous (« le bénévole »).'],
    ['1. Objet', 'Le bénévole participe à la préparation et au déroulement de FLORE Festival, le samedi 17 avril 2027 à Ainterexpo (Bourg-en-Bresse), sur les missions et les horaires convenus ensemble dans cet espace.'],
    ['2. Un engagement libre', 'Le bénévolat est libre et non rémunéré. Il ne crée ni contrat de travail ni lien de subordination. Le bénévole peut arrêter à tout moment : il prévient l\'association le plus tôt possible pour qu\'elle s\'organise.'],
    ['3. Consignes', 'Le bénévole suit les consignes de son responsable d\'équipe et de la régie, en particulier pour la sécurité, l\'évacuation et l\'hygiène. Dans les zones de préparation, de service et aux bars, aucun aliment extérieur n\'est introduit : c\'est la protection des personnes cœliaques et intolérantes.'],
    ['4. Comportement', 'Le bénévole respecte le public, les exposants, les artistes, les partenaires et les autres membres de l\'équipe. Ni alcool ni substance pendant les missions. En cas de manquement grave, l\'association peut mettre fin à sa participation.'],
    ['5. Confidentialité', 'Les informations non publiques (partenaires, artistes, exposants, chiffres, données du public) restent confidentielles, pendant et après le festival. Aucune image des coulisses ni information interne n\'est publiée sans l\'accord de l\'association.'],
    ['6. Sécurité', 'Le bénévole signale tout de suite un incident, une blessure ou une situation à risque à son responsable ou à la régie. Il ne prend aucun risque pour lui ni pour les autres et ne fait pas une tâche pour laquelle il n\'est pas formé ou équipé.'],
    ['7. Matériel et accès', 'Le matériel confié (radio, badge, tenue si elle est fournie) est rendu à la fin de la mission. Le badge est personnel et ne se prête pas.'],
    ['8. Données personnelles', 'Les informations de cette fiche servent seulement à organiser le festival (planning, sécurité, personne à prévenir). Elles sont conservées jusqu\'à un an après le festival au plus. Pour les consulter, les corriger ou les supprimer : contact@flore-festival.fr.'],
    ['9. Mineurs', 'Si le bénévole a moins de 18 ans le jour du festival, un parent ou responsable légal signe avec lui et autorise sa participation.'],
    ['Signature', 'En tapant son prénom et son nom puis en signant, le bénévole accepte cette convention. La date et l\'heure de la signature sont enregistrées.']] };
  var EN_BREF = { 1: ['Tu donnes de ton temps librement, sans salaire, et tu peux arrêter quand tu veux (préviens-nous vite).',
                      'Tu suis les consignes de ton responsable et de la régie, surtout pour la sécurité et l\'hygiène.',
                      'Aucun aliment extérieur en préparation, au service et aux bars : on protège les cœliaques.',
                      'Ni alcool ni substance pendant tes missions, et du respect pour tout le monde.',
                      'Ce qui est interne reste interne : rien des coulisses sur les réseaux sans notre accord.',
                      'Tes infos servent seulement à organiser le festival, un an au plus après.'] };

  // ------------------------------------------------------------------ Démonstration
  var Q = location.search;
  var X = {
    moi: { id: '00000000-0000-4000-8000-000000000001', prenom: 'Camille', nom: 'Exemple', type: 'benevole', statut: 'accepte', statut_le: '2026-12-12T10:00:00Z', depuis: '2026-12-10T10:00:00Z',
           creneaux: ['sam_matin'], missions: ['accueil', 'bars'], taille: 'M', competences: 'Premiers secours (PSC1), anglais', majeur: true, telephone: '06 00 00 00 00', ville: 'Bourg-en-Bresse', fonction: null },
    fiche: { photo: null, date_naissance: '1996-05-14', urgence_nom: null, urgence_tel: null, regime: 'Sans gluten', allergies: null, instagram: null,
             image_nom: null, image_photo: null, image_metier: null, image_instagram: null, image_signee_le: null, envies_note: 'Avec mon amie Léa si possible' },
    convention: { version: 1, signee_version: null, signee_le: null, nom: null, parent: null },
    dispos: [{ jour: '2027-04-17', debut: '11:00', fin: '14:00', note: null }, { jour: '2027-03-06', debut: '10:00', fin: '12:00', note: 'Réunion des bénévoles' }],
    equipe: { nom: 'Accueil', mission: 'Accueillir le public, scanner les billets et orienter vers les halls.', canal: 'Canal 2', responsable: 'Inès', responsable_initiale: 'M', responsable_tel: '06 00 00 00 01', moi_responsable: false, membres: 8 },
    postes: [
      { nom: 'Contrôle des billets', jour: 'samedi', debut: '10:30', fin: '13:00', espace: 'accueil', lieu: 'Entrée 2', mission: 'Scanner les billets à l\'entrée.', materiel: 'Douchette fournie', cle: true, equipe: 'Accueil', hors: false },
      { nom: 'Point information', jour: 'samedi', debut: '14:00', fin: '17:00', espace: 'hall_a', lieu: 'Près du Jardin des Saveurs', mission: 'Renseigner le public, plan et programme.', materiel: null, cle: false, equipe: 'Accueil', hors: true }],
    infos: { accueil: 'Exemple : rendez-vous à l\'accueil bénévoles, une heure avant ta première mission.', repas: 'Exemple : le détail des repas de l\'équipe arrive ici.',
             contreparties: ['Exemple : une contrepartie écrite par FLORE', 'Exemple : une autre contrepartie'] },
    messages: [{ auteur: 'flore', texte: 'Bienvenue Camille ! Complète ta fiche, choisis tes envies et tes moments quand tu as cinq minutes.', cree_le: '2026-12-12T11:00:00Z' }]
  };
  if (/[?&]comite\b/.test(Q)) { X.moi.type = 'comite'; X.moi.prenom = 'Diane'; X.moi.fonction = 'Commission de contrôle'; X.equipe = null; X.postes = []; X.moi.missions = []; }
  if (/[?&]bureau\b/.test(Q)) { X.moi.type = 'bureau'; X.moi.prenom = 'Laure'; X.moi.fonction = 'Trésorière'; X.equipe = null; X.postes = []; X.moi.missions = []; }
  if (/[?&]sansequipe\b/.test(Q)) { X.equipe = null; X.postes = []; }
  if (/[?&]sansinfos\b/.test(Q)) X.infos = {};
  if (/[?&]candidat\b/.test(Q)) { X.moi.statut = 'candidat'; X.equipe = null; X.postes = []; }   // ?demo&candidat : demande pas encore acceptée
  if (/[?&]complet\b/.test(Q)) {
    X.fiche = Object.assign(X.fiche, { urgence_nom: 'Paul Exemple', urgence_tel: '06 11 22 33 44', image_nom: true, image_photo: true, image_metier: false, image_instagram: false, image_signee_le: '2026-12-13T09:00:00Z' });
    X.convention = { version: 1, signee_version: 1, signee_le: '2026-12-13T09:05:00Z', nom: 'Camille Exemple', parent: null };
    X.dispos.push({ jour: '2027-04-17', debut: '14:00', fin: '18:00', note: null });
  }
  function demo(nom, p) {
    if (nom === 'benevole_espace_lire') return JSON.parse(JSON.stringify(X));
    if (nom === 'membre_fiche') { var f = p.p; X.moi.telephone = f.telephone; X.moi.ville = f.ville; X.moi.taille = f.taille; X.moi.competences = f.competences;
      ['date_naissance', 'urgence_nom', 'urgence_tel', 'regime', 'allergies', 'instagram'].forEach(function (k) { X.fiche[k] = f[k] || null; }); return { ok: true }; }
    if (nom === 'membre_envies') { X.moi.missions = ENVIES.map(function (e) { return e[0]; }).filter(function (k) { return p.p_missions.indexOf(k) >= 0; }); X.fiche.envies_note = p.p_note || null; return { ok: true }; }
    if (nom === 'membre_image') { X.fiche.image_nom = p.p_nom; X.fiche.image_photo = p.p_photo; X.fiche.image_metier = p.p_metier; X.fiche.image_instagram = p.p_instagram; X.fiche.image_signee_le = new Date().toISOString(); return { ok: true }; }
    if (nom === 'membre_convention_signer') { if (!X.fiche.date_naissance) throw new Error('Indique d\'abord ta date de naissance dans Ma fiche.'); X.convention.signee_version = p.p_version; X.convention.signee_le = new Date().toISOString(); X.convention.nom = p.p_nom; X.convention.parent = p.p_parent; return { ok: true }; }
    if (nom === 'membre_dispos') { X.dispos = p.p_dispos.map(function (x) { return { jour: x.jour, debut: x.debut, fin: x.fin, note: x.note || null }; }); return { ok: true }; }
    if (nom === 'membre_photo') return { ok: true };
    if (nom === 'espace_message_envoyer') { X.messages.push({ auteur: 'membre', texte: p.p_texte, cree_le: new Date().toISOString() }); return { ok: true }; }
    return null;
  }

  // ------------------------------------------------------------------ Calculs
  function absente(e) { return e && /PGRST202|42703|42883/.test(String(e.code || '') + ' ' + String(e.message || '')); }
  function minutes(t) { var p = String(t || '0:0').split(':'); return (+p[0]) * 60 + (+p[1]); }
  function fin(t, d) { var m = minutes(t); return m <= minutes(d) ? m + 1440 : m; }   // 00:00 : minuit
  function hh(t) { return String(t) === '00:00' ? 'minuit' : String(t).slice(0, 5).replace(/^0(\d)/, '$1').replace(':00', ' h').replace(':', ' h '); }
  function age(dn) { if (!dn) return null; var n = new Date(dn + 'T12:00:00'), f = new Date('2027-04-17T12:00:00'), a = f.getFullYear() - n.getFullYear();
    if (f.getMonth() < n.getMonth() || (f.getMonth() === n.getMonth() && f.getDate() < n.getDate())) a--; return a; }
  function type() { return ROLES[D.moi.type] ? D.moi.type : 'benevole'; }
  function benevole() { return type() === 'benevole'; }
  // Candidat : accès ouvert, pas encore accepté dans l'équipe (20/12) : sa fiche et ses échanges, rien d'autre
  function candidat() { return D.moi.statut !== 'accepte'; }
  function mineur() { var a = age(D.fiche.date_naissance); return a != null && a < 18; }
  // Convention fermée à la signature (Morgan, 01/01/2027) : le nouveau texte se signe à partir du 3 avril 2027, deux semaines avant le festival.
  // Pour rouvrir : texte version 2 en place ici et en base, puis CONV_OUVERTE = true.
  var CONV_OUVERTE = false, CONV_DATE = '3 avril 2027';
  function convOk() { return D.convention.signee_version === D.convention.version; }
  function avecConvention() { return type() !== 'pro'; }
  function avecMoments() { return type() !== 'pro'; }
  function imageOk() { return !!D.fiche.image_signee_le; }
  function envies() { return D.moi.missions || []; }
  function dispoFestival() { return D.dispos.some(function (d) { return d.jour >= '2027-04-16'; }); }
  function infos() { return D.infos || {}; }
  function role() { return candidat() ? 'Demande en cours' : ROLES[type()] + (D.moi.fonction ? ' · ' + D.moi.fonction : ''); }
  function aFaire() {
    var F = D.fiche, M = D.moi, L = [
      ['photo', 'Ta photo', 'Pour que l\'équipe te reconnaisse le jour J', !!(F.photo || photoUrl), 'fiche'],
      ['tel', 'Ton téléphone', 'Pour te joindre pendant le festival', !!M.telephone, 'fiche'],
      ['naissance', 'Ta date de naissance', 'Les mineurs ont des règles à part', !!F.date_naissance, 'fiche'],
      ['urgence', 'Une personne à prévenir', 'En cas de pépin, on sait qui appeler', !!(F.urgence_nom && F.urgence_tel), 'fiche']];
    if ((benevole() || type() === 'comite') && !sansEnvies) L.push(['envies', 'Tes envies de missions', 'Ce que tu aimerais faire', envies().length > 0, 'envies']);
    if (avecMoments()) L.push(['dispos', 'Tes moments du festival', 'On te place seulement quand tu es là', dispoFestival(), 'dispos']);
    L.push(['image', 'Ton droit à l\'image', 'Tu choisis ce que FLORE peut publier', imageOk(), 'papiers']);
    if (avecConvention() && CONV_OUVERTE) L.push(['convention', 'Ta convention', 'Elle te protège autant que l\'association', convOk(), 'papiers']);
    return L;
  }

  // ------------------------------------------------------------------ Écran
  function onglets() {
    var t = type(), L = [['accueil', 'Mon festival']];
    if (candidat()) {
      L.push(['fiche', 'Ma fiche']);
      if (t === 'benevole' || t === 'comite') L.push(['envies', 'Mes envies']);
      if (avecMoments()) L.push(['dispos', 'Mes moments']);
      L.push(['infos', 'Infos pratiques'], ['papiers', 'Mes papiers'], ['echanges', 'Échanges']);
      return L;
    }
    if (t === 'comite' || t === 'bureau') L.push(['role', 'Mon rôle']);
    L.push(['fiche', 'Ma fiche']);
    if (t === 'benevole' || t === 'comite') L.push(['envies', 'Mes envies']);
    if (avecMoments()) L.push(['dispos', 'Mes moments']);
    if (t === 'benevole' || t === 'pro' || (D.postes || []).length) L.push(['postes', 'Mes missions']);
    if (t === 'benevole' || D.equipe) L.push(['equipe', 'Mon équipe']);
    L.push(['infos', 'Infos pratiques']);
    if (MEDIA) L.push(['kit', 'Kit FLORE']);
    L.push(['papiers', 'Mes papiers'], ['echanges', 'Échanges']);
    return L;
  }
  function avatar(grand) {
    var u = photoUrl;
    return u ? '<div class="vip-logo vip-avatar mb-photo' + (grand ? ' mb-photo-grand' : '') + '"><img src="' + esc(u) + '" alt=""></div>'
      : '<div class="vip-logo vip-avatar' + (grand ? ' mb-photo-grand' : '') + '"><b>' + esc(String(D.moi.prenom || '?').charAt(0).toUpperCase()) + '</b></div>';
  }
  // Kit FLORE : la médiathèque rangée dans le Dashboard (onglet visible dès qu'elle répond, rien sinon)
  var MEDIA = null;
  if (window.FLORE_MEDIA) FLORE_MEDIA.brancher(app, V.client);
  function vKit() {
    return '<div class="vip-pile"><p class="vip-intro" style="margin:0">Logos et visuels de FLORE, toujours à jour : pour annoncer le festival autour de toi.</p>' + FLORE_MEDIA.html(MEDIA, { tu: true, vide: 'Les premiers fichiers arrivent ici très vite.' }) + '</div>';
  }
  function rendre(d) {
    MEDIA = window.FLORE_MEDIA ? FLORE_MEDIA.suivre('equipe', V, function () { if (D) rendre(D); }) : null;
    D = d; D.infos = D.infos || {}; D.dispos = D.dispos || []; var M = D.moi, L = aFaire(), faits = L.filter(function (x) { return x[3]; }).length;
    var O = onglets(); if (!O.some(function (o) { return o[0] === vue; })) vue = 'accueil';
    chargerPhoto();
    var nonLus = (D.messages || []).length && D.messages[D.messages.length - 1].auteur === 'flore' ? 1 : 0;
    document.title = M.prenom + ' · Espace équipe FLORE';
    var accroche = candidat() ? 'Ta demande est bien reçue. FLORE te répond très vite : en attendant, complète ta fiche.' : faits === L.length ? { benevole: 'Ta fiche est complète. Ici, ton équipe, tes missions et tout ce qu\'il faut pour le jour J.', comite: 'Ta fiche est complète. Ici, ton rôle au comité et tout ce qu\'il faut pour le jour J.', bureau: 'Ta fiche est complète. Ici, ton rôle au bureau et tout ce qu\'il faut pour le jour J.', pro: 'Ta fiche est complète. Ici, tes missions et les infos du jour J.' }[type()]
      : { benevole: 'Bienvenue dans l\'équipe ! Dis-nous ce que tu aimes faire et quand tu es là : on s\'occupe du reste.', comite: 'Bienvenue au comité ! Complète ta fiche en quelques minutes.', bureau: 'Bienvenue ! Complète ta fiche en quelques minutes.', pro: 'Bienvenue ! Complète ta fiche en quelques minutes.' }[type()];
    var h = '<section class="vip-hero"><div class="vip-hero-in">' + avatar() +
      '<div class="vip-hero-t"><span class="vip-badge">' + esc(role()) + '</span><h1>' + esc(M.prenom) + '</h1><p>' + esc(accroche) + '</p></div>' +
      '<div class="vip-j"><b>J-' + V.jMoins() + '</b><span>avant le 17 avril</span></div></div></section>';
    var nDispo = D.dispos.filter(function (x) { return x.jour >= '2027-04-16'; }).length;
    h += '<div class="vip-corps"><div class="vip-stats">' +
      '<div class="vip-stat vip-stat-anneau">' + V.anneau(faits, L.length) + '<div><b style="font-size:18px;color:#fff">Ta fiche</b><span>' + (faits === L.length ? 'complète' : (L.length - faits) + ' chose' + (L.length - faits > 1 ? 's' : '') + ' à faire') + '</span></div></div>' +
      (benevole() ? '<div class="vip-stat"><b>' + envies().length + '</b><span>envie' + (envies().length > 1 ? 's' : '') + ' de mission</span></div>' : '<div class="vip-stat"><b>' + esc(type() === 'comite' ? 'Comité' : type() === 'bureau' ? 'Bureau' : 'Prod') + '</b><span>ton rôle</span></div>') +
      (avecMoments() ? '<div class="vip-stat"><b>' + nDispo + '</b><span>moment' + (nDispo > 1 ? 's' : '') + ' du festival</span></div>' : '<div class="vip-stat"><b>' + (D.postes || []).length + '</b><span>mission' + ((D.postes || []).length > 1 ? 's' : '') + '</span></div>') +
      '<div class="vip-stat"><b>' + (avecConvention() && CONV_OUVERTE ? (convOk() ? '✓' : '1') : (imageOk() ? '✓' : '1')) + '</b><span>' + (avecConvention() && CONV_OUVERTE ? (convOk() ? 'convention signée' : 'convention à signer') : (imageOk() ? 'droit à l\'image signé' : 'papier à signer')) + '</span></div></div>';
    h += '<nav class="vip-onglets" aria-label="Sections">' + O.map(function (o) {
      var pastille = o[0] === 'echanges' && nonLus && vue !== 'echanges' ? '<i>1</i>' : o[0] === 'papiers' && ((avecConvention() && CONV_OUVERTE && !convOk()) || !imageOk()) ? '<i>!</i>' : o[0] === 'envies' && !envies().length && !sansEnvies ? '<i>!</i>' : '';
      return '<button type="button" data-vue="' + o[0] + '"' + (vue === o[0] ? ' aria-current="page"' : '') + '>' + o[1] + pastille + '</button>';
    }).join('') + '</nav>' + ({ accueil: vAccueil, role: vRole, fiche: vFiche, envies: vEnvies, dispos: vDispos, postes: vPostes, equipe: vEquipe, infos: vInfos, kit: vKit, papiers: vPapiers, echanges: vEchanges }[vue] || vAccueil)() + '</div>';
    app.innerHTML = h;
    if (vue === 'echanges') { var f = app.querySelector('.vip-fil'); if (f) f.scrollTop = f.scrollHeight; }
  }

  async function chargerPhoto() {
    var p = D.fiche.photo;
    if (!p || V.demo || photoDe === p) return;
    photoDe = p;
    try { var r = await V.client().storage.from('personnes').createSignedUrl(p, 3600); if (r.data && r.data.signedUrl) { photoUrl = r.data.signedUrl; rendre(D); } } catch (e) { /* initiale */ }
  }

  // ------------------------------------------------------------------ Accueil
  function vAccueil() {
    var L = aFaire(), reste = L.filter(function (x) { return !x[3]; }), P = D.postes || [];
    var liste = '<section class="vip-carte"><header><div><span class="vip-sur">' + (reste.length ? 'Il te reste ' + reste.length + ' chose' + (reste.length > 1 ? 's' : '') : 'Tout est prêt') + '</span><h2>Ma fiche</h2></div></header>' +
      '<div class="vip-liste mb-taches">' + L.map(function (x) {
        return '<button type="button" class="vip-ligne mb-tache' + (x[3] ? ' fait' : '') + '" data-vue="' + x[4] + '"><span class="vip-ico' + (x[3] ? ' vip-ico-soleil' : ' mb-ico-vide') + '">' + (x[3] ? '✓' : '') + '</span><div><b>' + esc(x[1]) + '</b><small>' + esc(x[2]) + '</small></div>' + (x[3] ? '' : '<span class="mb-go">Faire</span>') + '</button>';
      }).join('') + '</div></section>';
    var billet = P.length ? '<section class="vip-billet"><div><span class="vip-sur" style="color:var(--encre)">Ta première mission · ' + esc(JOURS[P[0].jour] || P[0].jour) + '</span><h3>' + esc(P[0].nom) + '</h3><p>' + esc(hh(P[0].debut)) + ' à ' + esc(hh(P[0].fin)) + (P[0].lieu ? ' · ' + esc(P[0].lieu) : '') + '</p></div><div class="vip-billet-n"><b style="font-size:17px;white-space:nowrap">' + esc(P[0].debut.replace(':', 'h')) + '</b><span>début</span></div></section>' : '';
    if (candidat()) return '<div class="vip-deux"><div class="vip-pile">' + carteDemande() + liste + '</div><div class="vip-pile">' + frise() + carteEssentiel() + '</div></div>';
    var gauche = (type() === 'comite' || type() === 'bureau' ? carteRole(true) : '') + liste + billet + (benevole() ? carteContreparties() : '');
    var droite = (benevole() || D.equipe ? carteEquipe(true) : '') + frise() + carteEssentiel();
    return '<div class="vip-deux"><div class="vip-pile">' + gauche + '</div><div class="vip-pile">' + droite + '</div></div>';
  }
  function carteDemande() {
    return '<section class="vip-carte vip-carte-soleil"><span class="vip-sur">Ta demande</span><h2>En cours</h2>' +
      '<p class="vip-intro" style="margin:8px 0 0">L\'équipe FLORE revient vers toi très vite, ici dans Échanges. En attendant, complète ta fiche : elle nous aide à te proposer la bonne mission.</p></section>';
  }
  function carteEssentiel() {
    return '<section class="vip-carte mb-essentiel"><span class="vip-sur">L\'essentiel</span><h2>Samedi 17 avril 2027</h2>' +
      '<p class="mb-ess-l"><b>Ainterexpo</b>, Bourg-en-Bresse</p><p class="mb-ess-l">Festival ouvert au public de <b>11 h à 22 h</b>, démontage de <b>22 h à minuit</b>.</p>' +
      '<button type="button" class="vip-btn vip-btn-blanc" data-vue="infos">Infos pratiques</button></section>';
  }
  function carteContreparties() {
    var C = infos().contreparties || [];
    return '<section class="vip-carte vip-carte-soleil"><span class="vip-sur">Merci d\'être là</span><h2>Ce que tu reçois</h2>' +
      (C.length ? '<ul class="mb-merci">' + C.map(function (c) { return '<li>' + esc(c) + '</li>'; }).join('') + '</ul>'
        : '<p class="vip-intro" style="margin:8px 0 0">À venir : FLORE te dit ici, noir sur blanc, ce que l\'équipe reçoit en retour.</p>') + '</section>';
  }
  function frise() {
    var P = D.postes || [], t = type(), fiche = aFaire().every(function (x) { return x[3]; });
    var etapes = [{ date: (D.moi.statut_le || D.moi.depuis || '').slice(0, 10), titre: candidat() ? 'Demande reçue' : t === 'benevole' ? 'Bienvenue dans l\'équipe' : 'Bienvenue dans ton espace', etat: 'fait' },
                  { date: '2027-01-31', titre: 'Fiche complète', sous: t === 'benevole' ? 'Photo, envies, moments et papiers' : 'Photo, papiers et moments', etat: fiche ? 'fait' : 'cours' }];
    if (t === 'comite') etapes.push({ date: '2027-03-31', titre: 'Fiches exposants figées', sous: 'Dernière relecture des dossiers dans le Dashboard', etat: 'avenir' });
    else etapes.push({ date: '2027-03-15', titre: 'Équipes et missions', sous: P.length ? P.length + ' mission' + (P.length > 1 ? 's' : '') + ' déjà prévue' + (P.length > 1 ? 's' : '') : 'Ton équipe et tes missions arrivent ici', etat: P.length ? 'fait' : 'avenir' });
    etapes.push({ date: '2027-04-17', titre: 'FLORE Festival', sous: 'Ainterexpo, Bourg-en-Bresse · 11 h à 22 h, démontage jusqu\'à minuit', etat: 'final' });
    return '<section class="vip-carte"><header><div><span class="vip-sur">Jusqu\'au 17 avril</span><h2>Ton parcours</h2></div></header>' + V.frise(etapes.filter(function (e) { return e.date; })) + '</section>';
  }

  // ------------------------------------------------------------------ Rôle (comité, bureau)
  function carteRole(court) {
    var t = type(), M = D.moi;
    if (t === 'comite') return '<section class="vip-carte vip-carte-nuit"><span class="vip-sur">Ton rôle</span><h2 style="margin:6px 0 8px">Comité de contrôle</h2>' +
      '<p style="color:rgba(255,255,255,.86)">Tu relis les dossiers des exposants : sans gluten, sans lactose, allergènes. Tout se passe dans le Dashboard, onglet Exposants.</p>' +
      '<p style="margin-top:14px"><a class="vip-btn" href="' + DASHBOARD_EXPOSANTS + '" target="_blank" rel="noopener">Ouvrir l\'onglet Exposants</a></p>' +
      (court ? '' : '<p style="color:rgba(255,255,255,.7);font-size:14px;margin-top:10px">Connexion avec la même adresse e-mail que ton espace.</p>') + '</section>';
    return '<section class="vip-carte vip-carte-nuit"><span class="vip-sur">Ton rôle</span><h2 style="margin:6px 0 8px">' + esc(M.fonction || 'Membre du bureau') + '</h2>' +
      '<p style="color:rgba(255,255,255,.86)">Tu fais partie du bureau de MG Entertainment, l\'association qui organise FLORE.</p></section>';
  }
  function vRole() {
    var t = type();
    var etapes = t === 'comite'
      ? [['1', 'Relire les dossiers', 'Dans le Dashboard, onglet Exposants : conformité sans gluten et sans lactose de chaque dossier.'],
         ['2', 'Jusqu\'au 31 mars', 'Après cette date, les fiches des exposants sont figées.'],
         ['3', 'Le jour J', 'Tournée du comité avant et pendant l\'ouverture : le Jardin des Saveurs, puis les boutiques.']]
      : [['1', 'Ta fonction', D.moi.fonction ? D.moi.fonction + ' de l\'association.' : 'Elle est précisée par Morgan sur ta fiche.'],
         ['2', 'L\'association', 'MG Entertainment, association loi 1901, organisatrice de FLORE Festival.'],
         ['3', 'Le jour J', 'Tes moments et ta place le jour J se règlent ici, comme pour toute l\'équipe.']];
    return '<div class="vip-deux"><div class="vip-pile">' + carteRole(false) + '</div><section class="vip-carte"><span class="vip-sur">' + esc(ROLES[t]) + '</span><h2>Comment ça marche</h2>' +
      '<ol class="mb-etapes">' + etapes.map(function (e) { return '<li><span>' + e[0] + '</span><div><b>' + esc(e[1]) + '</b><small>' + esc(e[2]) + '</small></div></li>'; }).join('') + '</ol>' +
      (t === 'comite' ? '<p class="vip-intro" style="margin:12px 0 0">Dans le Dashboard, tu as l\'onglet Exposants, et les autres onglets que Morgan t\'ouvre.</p>' : '') + '</section></div>';
  }

  // ------------------------------------------------------------------ Fiche
  function vFiche() {
    var M = D.moi, F = D.fiche, a = age(F.date_naissance);
    var champ = function (n, lib, v, t, attrs) { return '<label>' + lib + '<input name="' + n + '" type="' + (t || 'text') + '" value="' + esc(v || '') + '"' + (attrs || '') + '></label>'; };
    return '<div class="vip-deux"><form class="vip-carte vip-form" id="mb-fiche"><span class="vip-sur">Tu peux changer à tout moment</span><h2>Ma fiche</h2>' +
      '<p class="mb-role"><span>Mon rôle</span><b>' + esc(role()) + '</b></p>' +
      '<h3 class="mb-h">Pour te joindre</h3><div class="vip-champs">' + champ('telephone', 'Téléphone', M.telephone, 'tel', ' maxlength="30" autocomplete="tel"') + champ('ville', 'Ville', M.ville, 'text', ' maxlength="80" autocomplete="address-level2"') + '</div>' +
      '<div class="vip-champs">' + champ('date_naissance', 'Date de naissance' + (a != null ? ' <small>(' + a + ' ans le 17 avril)</small>' : ''), F.date_naissance, 'date', ' min="1920-01-01" max="2015-12-31"') +
        '<label>Taille de t-shirt<select name="taille"><option value="">Je ne sais pas</option>' + ['XS', 'S', 'M', 'L', 'XL', 'XXL'].map(function (t) { return '<option' + (M.taille === t ? ' selected' : '') + '>' + t + '</option>'; }).join('') + '</select></label></div>' +
      '<h3 class="mb-h">Personne à prévenir en cas de pépin</h3><div class="vip-champs">' + champ('urgence_nom', 'Prénom et nom', F.urgence_nom, 'text', ' maxlength="120" autocomplete="off"') + champ('urgence_tel', 'Téléphone', F.urgence_tel, 'tel', ' maxlength="30" autocomplete="off"') + '</div>' +
      '<h3 class="mb-h">Ce que tu manges</h3><div class="vip-champs">' + champ('regime', 'Régime <small>(sans gluten, végétarien...)</small>', F.regime, 'text', ' maxlength="200"') + champ('allergies', 'Allergies', F.allergies, 'text', ' maxlength="300"') + '</div>' +
      '<label><span>Compétences utiles <small>(secourisme, langues, permis...)</small></span><textarea name="competences" rows="2" maxlength="500">' + esc(M.competences || '') + '</textarea></label>' +
      champ('instagram', 'Instagram <small>(facultatif)</small>', F.instagram, 'text', ' maxlength="200" placeholder="@toncompte"') +
      '<button class="vip-btn" type="submit">Enregistrer</button><p class="vip-msg" role="status"></p></form>' +
      '<div class="vip-pile"><section class="vip-carte mb-photo-carte"><span class="vip-sur">Ta photo</span>' + avatar(true) +
        '<p class="vip-intro">Une photo de toi, de face et souriante : elle sert à l\'équipe pour te reconnaître et sur ton badge.</p>' +
        '<label class="vip-btn vip-btn-blanc mb-photo-btn">' + (photoUrl || F.photo ? 'Changer ma photo' : 'Ajouter ma photo') + '<input type="file" accept="image/jpeg,image/png,image/webp" id="mb-photo" hidden></label><p class="vip-msg mb-photo-msg" role="status"></p></section>' +
      '<section class="vip-carte"><span class="vip-sur">Visible seulement par l\'équipe FLORE</span><p class="vip-intro" style="margin-top:8px">Ta fiche sert à organiser le festival : planning, sécurité, repas. Elle n\'est jamais publiée ni transmise.</p></section></div></div>';
  }

  // ------------------------------------------------------------------ Envies de missions (bénévoles)
  function vEnvies() {
    var S = envies();
    if (sansEnvies) return '<section class="vip-carte"><span class="vip-sur">Bientôt</span><h2>Mes envies</h2><p class="vip-intro" style="margin-top:8px">Le choix de tes envies arrive très vite ici. En attendant, dis-nous tout dans <button type="button" class="vip-lien" data-vue="echanges">Échanges</button>.</p></section>';
    return '<form class="vip-carte vip-form" id="mb-envies"><span class="vip-sur">Plusieurs choix possibles</span><h2>Ce que j\'aimerais faire</h2>' +
      '<p class="vip-intro" style="margin:6px 0 14px">Coche ce qui te fait envie. On s\'en sert pour former les équipes ; le détail de chaque mission viendra ensuite.</p>' +
      '<div class="mb-envies">' + ENVIES.map(function (e) {
        var on = S.indexOf(e[0]) >= 0;
        return '<label class="mb-envie' + (on ? ' on' : '') + '"><input type="checkbox" name="m" value="' + e[0] + '"' + (on ? ' checked' : '') + '><span class="mb-coche">' + (on ? '✓' : '+') + '</span><b>' + esc(e[1]) + '</b><small>' + esc(e[2]) + '</small></label>';
      }).join('') + '</div>' +
      '<label style="margin-top:14px"><span>Un mot pour nous <small>(facultatif : avec qui, ce que tu préfères éviter...)</small></span><textarea name="note" rows="2" maxlength="300">' + esc(D.fiche.envies_note || '') + '</textarea></label>' +
      '<p class="mb-note">Les exposants installent leur stand en autonomie : la manutention de leur matériel n\'est pas une mission bénévole.</p>' +
      '<button class="vip-btn" type="submit">Enregistrer mes envies</button><p class="vip-msg" role="status"></p></form>';
  }

  // ------------------------------------------------------------------ Moments (disponibilités)
  function cle(d) { return d.jour + ' ' + d.debut + ' ' + d.fin; }
  function vDispos() {
    var S = {}; D.dispos.forEach(function (d) { S[cle(d)] = 1; });
    var rapides = '<div class="mb-rapides">' + MOMENTS.map(function (r, i) {
      var on = !!S[r[0] + ' ' + r[1] + ' ' + r[2]];
      return '<button type="button" class="mb-rapide' + (on ? ' on' : '') + '" data-rapide="' + i + '" aria-pressed="' + on + '"><span class="mb-coche">' + (on ? '✓' : '+') + '</span><b>' + r[3] + '</b><small>' + r[4] + '</small></button>';
    }).join('') + '</div>';
    var parJour = {}; D.dispos.forEach(function (d, i) { (parJour[d.jour] = parJour[d.jour] || []).push([d, i]); });
    var jours = Object.keys(parJour).sort();
    var liste = jours.length ? jours.map(function (j) {
      return '<div class="mb-jour"><b>' + esc(V.jour(j)) + '</b>' + parJour[j].sort(function (a, b) { return a[0].debut < b[0].debut ? -1 : 1; }).map(function (x) {
        return '<span class="mb-plage">' + esc(hh(x[0].debut)) + ' à ' + esc(hh(x[0].fin)) + (x[0].note ? ' · ' + esc(x[0].note) : '') + '<button type="button" data-suppr="' + x[1] + '" aria-label="Retirer ce moment">×</button></span>';
      }).join('') + '</div>';
    }).join('') : '<p class="vip-intro">Aucun moment pour l\'instant.</p>';
    return '<div class="vip-deux"><div class="vip-pile"><section class="vip-carte"><span class="vip-sur">En un clic</span><h2>Je suis là...</h2>' +
      '<p class="vip-intro" style="margin:6px 0 14px">Coche les moments où tu es avec nous. On te place seulement quand tu es là.</p>' + rapides +
      '<p class="mb-note">Pas de dimanche : tout se range le samedi soir, de 22 h à minuit.</p>' + frises() + '</section>' +
      '<form class="vip-carte vip-form" id="mb-plage"><span class="vip-sur">Un autre moment</span><h2>Ajouter un moment</h2>' +
      '<p class="vip-intro">Une réunion, une préparation, un horaire précis : indique quand tu es libre jusqu\'au festival.</p>' +
      '<div class="vip-champs"><label>Date<input name="jour" type="date" required min="' + V.aujourdhui() + '" max="2027-04-17"></label><label>Note <small>(facultatif)</small><input name="note" maxlength="200" placeholder="Ex. dispo en visio"></label></div>' +
      '<div class="vip-champs"><label>De<input name="debut" type="time" required step="900" value="09:00"></label><label>À<input name="fin" type="time" required step="900" value="12:00"></label></div>' +
      '<button class="vip-btn" type="submit">Ajouter</button><p class="vip-msg" role="status"></p></form></div>' +
      '<section class="vip-carte"><span class="vip-sur">Enregistré tout seul</span><h2>Mes moments</h2><div class="mb-jours">' + liste + '</div></section></div>';
  }
  // Frise des deux jours : moments en vert, missions en marine (rouge si hors de tes moments)
  function frises() {
    return ['vendredi', 'samedi'].map(function (j) {
      var date = JOUR_DATE[j], dep = 7 * 60, tot = 17 * 60;   // 7 h à minuit
      var pos = function (a, b) { var x = Math.max(0, a - dep), y = Math.min(tot, b - dep); return 'left:' + (x / tot * 100).toFixed(2) + '%;width:' + (Math.max(0, y - x) / tot * 100).toFixed(2) + '%'; };
      var dispo = D.dispos.filter(function (d) { return d.jour === date; }).map(function (d) { return '<i class="mb-f-dispo" style="' + pos(minutes(d.debut), fin(d.fin, d.debut)) + '"></i>'; }).join('');
      var miss = (D.postes || []).filter(function (p) { return p.jour === j; }).map(function (p) { return '<i class="mb-f-mission' + (p.hors ? ' hors' : '') + '" style="' + pos(minutes(p.debut), fin(p.fin, p.debut)) + '" title="' + esc(p.nom) + '"></i>'; }).join('');
      var ouvert = j === 'samedi' ? '<i class="mb-f-public" style="' + pos(660, 1320) + '" title="Ouvert au public"></i>' : '';
      return '<div class="mb-frise"><span>' + JOURS[j].split(' ')[0] + '</span><div class="mb-f-barre">' + ouvert + dispo + miss + '</div></div>';
    }).join('') + '<div class="mb-f-heures"><span>7 h</span><span>12 h</span><span>18 h</span><span>minuit</span></div>' +
      '<p class="mb-f-leg"><i class="mb-f-dispo"></i>tu es là <i class="mb-f-public"></i>ouvert au public <i class="mb-f-mission"></i>mission' + ((D.postes || []).some(function (p) { return p.hors; }) ? ' <i class="mb-f-mission hors"></i>mission hors de tes moments' : '') + '</p>';
  }
  async function enregistrerDispos(L, msg) {
    await V.rpc('membre_dispos', { p_dispos: L.map(function (d) { return { jour: d.jour, debut: d.debut, fin: d.fin, note: d.note || null }; }) });
    await V.recharger();
    if (msg) { var m = app.querySelector('#mb-plage .vip-msg'); if (m) { m.className = 'vip-msg ok'; m.textContent = msg; } }
  }

  // ------------------------------------------------------------------ Missions
  function vPostes() {
    var P = D.postes || [], E = D.equipe;
    if (!P.length) return '<div class="vip-deux"><section class="vip-carte"><span class="vip-sur">Bientôt</span><h2>Mes missions</h2><p class="vip-intro" style="margin-top:8px">Tes missions précises arrivent ici, avec ton équipe et son canal, une fois les équipes formées. Le détail se fera avec ton responsable.</p>' +
      (benevole() ? '<div class="mb-boutons"><button type="button" class="vip-btn" data-vue="envies">Mes envies</button><button type="button" class="vip-btn vip-btn-blanc" data-vue="dispos">Mes moments</button></div>' : '') + '</section>' +
      '<section class="vip-carte mb-vide-carte"><span class="vip-sur">Ici, bientôt</span><ul class="mb-bientot"><li>Ta mission, son lieu et ses horaires</li><li>Le matériel fourni</li><li>Ton canal radio et ton responsable</li></ul></section></div>';
    var j = null, h = E && E.canal ? '<p class="mb-canal">Ton canal : <b>' + esc(E.canal) + '</b>' + (E.responsable ? ' · responsable : ' + esc(E.responsable) : '') + '</p>' : '';
    P.forEach(function (p) {
      if (p.jour !== j) { if (j) h += '</div></section>'; j = p.jour; h += '<section class="vip-carte"><span class="vip-sur">' + esc(JOURS[p.jour] || p.jour) + '</span><div class="vip-liste" style="margin-top:12px">'; }
      h += '<div class="vip-ligne"><span class="vip-ico' + (p.cle ? ' vip-ico-soleil' : '') + '" style="width:auto;padding:0 10px;font-size:13px">' + esc(p.debut.replace(':', 'h')) + '</span><div><b>' + esc(p.nom) + (p.cle ? ' <span class="vip-pill vip-p-cours" style="margin-left:6px">Poste clé</span>' : '') + '</b><small>' + esc(hh(p.debut)) + ' à ' + esc(hh(p.fin)) + ' · ' + esc([ESPACES[p.espace], p.lieu].filter(Boolean).join(', ') || 'Lieu précisé au briefing') + '</small>' +
        (p.mission ? '<small style="display:block;margin-top:4px;color:var(--encre)">' + esc(p.mission) + '</small>' : '') + (p.materiel ? '<small style="display:block">Matériel : ' + esc(p.materiel) + '</small>' : '') +
        (p.hors ? '<small class="mb-hors">Hors de tes moments. Un souci ? <button type="button" class="vip-lien" data-vue="echanges">Dis-le-nous</button></small>' : '') + '</div></div>';
    });
    return '<div class="vip-pile">' + h + '</div></section></div>';
  }

  // ------------------------------------------------------------------ Équipe
  function carteEquipe(court) {
    var E = D.equipe;
    if (!E) return '<section class="vip-carte vip-carte-nuit"><span class="vip-sur">Ton équipe</span><h2 style="margin:6px 0;color:#fff">À venir</h2><p style="color:rgba(255,255,255,.85)">On forme les équipes à partir de vos envies et de vos moments. Ton équipe et ton responsable arriveront ici.</p>' +
      (court ? '' : '<ul class="mb-bientot mb-bientot-nuit"><li>Le nom de ton équipe et sa mission</li><li>Ton responsable, à joindre en un clic</li><li>Ton canal radio du jour J</li></ul>') + '</section>';
    var resp = E.moi_responsable ? '<div class="vip-ligne" style="background:rgba(255,255,255,.08)"><span class="vip-ico vip-ico-soleil">★</span><div><b style="color:#fff">C\'est toi !</b><small style="color:rgba(255,255,255,.7)">responsable de l\'équipe</small></div></div>'
      : E.responsable ? '<div class="vip-ligne" style="background:rgba(255,255,255,.08)"><span class="vip-ico vip-ico-soleil">' + esc(E.responsable.charAt(0)) + '</span><div><b style="color:#fff">' + esc(E.responsable + (E.responsable_initiale ? ' ' + E.responsable_initiale + '.' : '')) + '</b><small style="color:rgba(255,255,255,.7)">ton responsable d\'équipe</small></div>' +
        (E.responsable_tel ? '<a class="vip-btn mb-appel" href="tel:' + esc(String(E.responsable_tel).replace(/[^0-9+]/g, '')) + '">Appeler</a>' : '') + '</div>'
      : '<div class="vip-ligne" style="background:rgba(255,255,255,.08)"><span class="vip-ico vip-ico-soleil">?</span><div><b style="color:#fff">Bientôt</b><small style="color:rgba(255,255,255,.7)">responsable à désigner</small></div></div>';
    return '<section class="vip-carte vip-carte-nuit"><span class="vip-sur">Ton équipe' + (E.membres ? ' · ' + E.membres + ' personne' + (E.membres > 1 ? 's' : '') : '') + '</span><h2 style="margin:6px 0 10px;color:#fff">' + esc(E.nom) + '</h2>' +
      (E.mission ? '<p style="color:rgba(255,255,255,.85)">' + esc(E.mission) + '</p>' : '') + '<div class="vip-liste" style="margin-top:14px">' + resp +
      (E.canal ? '<div class="vip-ligne" style="background:rgba(255,255,255,.08)"><span class="vip-ico vip-ico-soleil">R</span><div><b style="color:#fff">' + esc(E.canal) + '</b><small style="color:rgba(255,255,255,.7)">canal radio du jour J</small></div></div>' : '') +
      '</div></section>';
  }
  function vEquipe() {
    return '<div class="vip-deux"><div class="vip-pile">' + carteEquipe(false) + '</div><section class="vip-carte"><span class="vip-sur">Le jour J</span><h2>Qui appeler ?</h2>' +
      '<div class="vip-liste" style="margin-top:12px"><div class="vip-ligne"><span class="vip-ico">1</span><div><b>Ton responsable d\'équipe</b><small>' + (D.equipe && D.equipe.responsable ? esc(D.equipe.responsable) + (D.equipe.responsable_tel ? ', bouton Appeler' : '') : 'Son contact arrive ici') + '</small></div></div>' +
      '<div class="vip-ligne"><span class="vip-ico">2</span><div><b>La régie</b><small>Par ta radio, sur ton canal</small></div></div>' +
      '<div class="vip-ligne"><span class="vip-ico">3</span><div><b>FLORE, avant le festival</b><small><button type="button" class="vip-lien" data-vue="echanges">Échanges</button> ou contact@flore-festival.fr</small></div></div></div></section></div>';
  }

  // ------------------------------------------------------------------ Infos pratiques (site public flore-festival.fr/infos-pratiques)
  function vInfos() {
    var I = infos(), aVenir = function (t) { return '<span class="mb-a-venir">À venir</span> ' + esc(t); };
    var bloc = function (sur, titre, corps) { return '<section class="vip-carte"><span class="vip-sur">' + sur + '</span><h2>' + titre + '</h2>' + corps + '</section>'; };
    var lignes = function (L) { return '<div class="vip-liste" style="margin-top:12px">' + L.map(function (x) { return '<div class="vip-ligne"><span class="vip-ico vip-ico-soleil">' + x[0] + '</span><div><b>' + x[1] + '</b><small>' + x[2] + '</small></div></div>'; }).join('') + '</div>'; };
    var gauche = bloc('Samedi 17 avril 2027', 'Le jour J', lignes([
        ['11', 'Festival ouvert au public', 'De 11 h à 22 h (Pass Soirée à partir de 18 h)'],
        ['22', 'Démontage', 'Samedi, de 22 h à minuit. Rien le dimanche.'],
        ['16', 'Montage', 'La veille, vendredi 16 avril, pour l\'équipe de montage']])) +
      bloc('Pour l\'équipe', 'Accueil et repas', lignes([
        ['A', 'Accueil des bénévoles', I.accueil ? esc(I.accueil) : aVenir('Le lieu et l\'heure du rendez-vous arrivent ici.')],
        ['R', 'Repas', I.repas ? esc(I.repas) : aVenir('Le détail des repas arrive ici.')],
        ['T', 'Tes allergies et ton régime', 'Indique-les dans <button type="button" class="vip-lien" data-vue="fiche">Ma fiche</button>']])) +
      (benevole() ? carteContreparties() : '');
    var droite = bloc('Ainterexpo', 'Venir', '<p class="mb-adresse"><b>25 avenue du Maréchal Juin</b><br>01000 Bourg-en-Bresse</p>' +
        '<div class="mb-boutons"><a class="vip-btn vip-btn-blanc" href="https://www.google.com/maps/search/?api=1&amp;query=Ainterexpo%2025%20avenue%20du%20Mar%C3%A9chal%20Juin%2001000%20Bourg-en-Bresse" target="_blank" rel="noopener">Itinéraire</a></div>' +
        lignes([['V', 'En voiture', 'A40 ou A39, sortie 7 : 50 min depuis Lyon, 1 h 15 depuis Genève. Parking gratuit sur place.'],
                ['T', 'En train', 'Gare de Bourg-en-Bresse, à quelques minutes du site (TER depuis Lyon, TGV depuis Paris et Genève).'],
                ['B', 'En bus', 'Réseau Rubis, lignes 2 et 6, depuis la gare ou le centre-ville.'],
                ['C', 'Covoiturage et vélo', 'Aire de covoiturage sur place, parking vélo à l\'entrée.']])) +
      bloc('Une question', 'Contact', '<p class="vip-intro" style="margin-top:8px">Avant le festival : <button type="button" class="vip-lien" data-vue="echanges">Échanges</button> ou <a href="mailto:contact@flore-festival.fr">contact@flore-festival.fr</a>. Le jour J : ton responsable d\'équipe et la régie, par radio.</p>');
    return '<div class="vip-deux"><div class="vip-pile">' + gauche + '</div><div class="vip-pile">' + droite + '</div></div>';
  }

  // ------------------------------------------------------------------ Papiers
  function vPapiers() {
    var F = D.fiche, C = D.convention, texte = CONVENTION[C.version] || CONVENTION[1], bref = EN_BREF[C.version] || EN_BREF[1], min = mineur();
    var image = '<form class="vip-carte vip-form" id="mb-image"><span class="vip-sur">' + (imageOk() ? 'Signé le ' + esc(V.heure(F.image_signee_le)) : 'À signer') + '</span><h2>Mon droit à l\'image</h2>' +
      '<p class="vip-intro">Tu choisis, usage par usage. Tu peux changer d\'avis à tout moment : ta nouvelle réponse remplace l\'ancienne.</p>' +
      IMAGE.map(function (x) { var v = F[x[0]];
        return '<fieldset class="mb-oui-non"><legend><b>' + esc(x[1]) + '</b> ' + esc(x[2]) + '</legend>' +
          '<label><input type="radio" name="' + x[0] + '" value="1" required' + (v === true ? ' checked' : '') + '><span>Oui</span></label>' +
          '<label><input type="radio" name="' + x[0] + '" value="0"' + (v === false ? ' checked' : '') + '><span>Non</span></label></fieldset>'; }).join('') +
      '<button class="vip-btn" type="submit">' + (imageOk() ? 'Mettre à jour' : 'Signer') + '</button><p class="vip-msg" role="status"></p></form>';
    if (!avecConvention()) return '<div class="vip-deux">' + image + '<section class="vip-carte"><span class="vip-sur">Production</span><h2>Ton contrat</h2><p class="vip-intro" style="margin-top:8px">Tu interviens comme professionnel : ton contrat ou ton devis remplace la convention bénévole.</p></section></div>';
    if (!CONV_OUVERTE) return '<div class="vip-deux">' + image + '<section class="vip-carte mb-conv-fermee"><span class="vip-sur">À partir du ' + CONV_DATE + '</span><h2>Ma convention de bénévolat</h2>' +
      '<p class="vip-intro" style="margin-top:8px">On termine le texte. Tu pourras le lire et le signer ici deux semaines avant le festival. Pour l\'instant, tu n\'as rien à faire.</p>' +
      (C.signee_version ? '<p class="vip-intro" style="margin-top:8px">Tu as déjà signé la première version : on te proposera la nouvelle à cette date.</p>' : '') +
      '<button class="vip-btn" type="button" disabled>Signer la convention</button></section></div>';
    var conv = '<section class="vip-carte"><span class="vip-sur">' + (convOk() ? 'Signée le ' + esc(V.heure(C.signee_le)) + ' par ' + esc(C.nom) + (C.parent ? ' et ' + esc(C.parent) : '') : C.signee_version ? 'Nouvelle version à signer' : 'À signer') + '</span>' +
      '<h2>Ma convention de bénévolat</h2>' +
      '<div class="mb-bref"><b>En bref</b><ul>' + bref.map(function (b) { return '<li>' + esc(b) + '</li>'; }).join('') + '</ul></div>' +
      '<details class="mb-conv-d"' + (convOk() ? '' : ' open') + '><summary>Le texte complet <small>(version ' + esc(C.version) + ')</small></summary><div class="mb-conv">' + texte.map(function (s) {
        var m = s[0].match(/^(\d+)\.\s*(.*)$/);
        return '<div class="mb-art">' + (m ? '<span class="mb-art-n">' + m[1] + '</span>' : '<span class="mb-art-n mb-art-v"></span>') + '<div><h4>' + esc(m ? m[2] : s[0]) + '</h4><p>' + esc(s[1]) + '</p></div></div>'; }).join('') + '</div></details>' +
      (convOk() ? '<p class="mb-signee">✓ Convention signée. Tu peux la relire ici quand tu veux.</p>' :
        '<form class="vip-form" id="mb-conv">' + (D.fiche.date_naissance ? '' : '<p class="vip-msg err">Indique d\'abord ta date de naissance dans <button type="button" class="vip-lien" data-vue="fiche">Ma fiche</button>.</p>') +
        '<label class="vip-case"><input type="checkbox" name="lu" required><span>J\'ai lu la convention et je l\'accepte.</span></label>' +
        '<label>Ton prénom et ton nom<input name="nom" required minlength="3" maxlength="160" value="' + esc([D.moi.prenom, D.moi.nom].filter(Boolean).join(' ')) + '"></label>' +
        (min ? '<label>Prénom et nom de ton parent <small>(tu as moins de 18 ans le 17 avril)</small><input name="parent" required minlength="3" maxlength="160"></label>' : '') +
        '<button class="vip-btn" type="submit"' + (D.fiche.date_naissance ? '' : ' disabled') + '>Signer la convention</button><p class="vip-msg" role="status"></p></form>') + '</section>';
    return '<div class="vip-deux">' + conv + image + '</div>';
  }
  function vEchanges() { return V.fil(D.messages, { id: 'bf-msg', moi: 'Toi', intro: 'Une question sur ta mission, un horaire, un empêchement : écris-nous ici, on te répond vite.', placeholder: 'Ton message à l\'équipe FLORE' }); }

  // ------------------------------------------------------------------ Photo (réduite avant l'envoi)
  function reduire(f) {
    return new Promise(function (ok, ko) {
      var img = new Image(), url = URL.createObjectURL(f);
      img.onload = function () {
        var k = Math.min(1, 640 / Math.min(img.width, img.height)), c = document.createElement('canvas');
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
        c.toBlob(function (b) { b ? ok(b) : ko(new Error('Image illisible.')); }, 'image/jpeg', 0.86);
      };
      img.onerror = function () { URL.revokeObjectURL(url); ko(new Error('Image illisible.')); };
      img.src = url;
    });
  }
  async function envoyerPhoto(f) {
    var m = app.querySelector('.mb-photo-msg');
    var dire = function (t, err) { if (m) { m.className = 'vip-msg mb-photo-msg' + (err ? ' err' : ' ok'); m.textContent = t; } };
    if (!f) return;
    if (!/^image\/(jpeg|png|webp)$/.test(f.type)) return dire('Photo au format JPEG, PNG ou WebP.', true);
    if (f.size > 25 * 1024 * 1024) return dire('Photo trop lourde (25 Mo au plus).', true);
    dire('Envoi de la photo…');
    try {
      var b = await reduire(f);
      if (V.demo) { photoUrl = URL.createObjectURL(b); rendre(D); return; }
      var chemin = 'profils/' + D.moi.id + '/photo-' + Date.now() + '.jpg';
      var u = await V.client().storage.from('personnes').upload(chemin, b, { contentType: 'image/jpeg', upsert: false });
      if (u.error) throw u.error;
      await V.rpc('membre_photo', { p_chemin: chemin });
      photoDe = ''; await V.recharger();
    } catch (e) { dire(V.erreurTexte(e), true); }
  }

  // ------------------------------------------------------------------ Actions
  app.addEventListener('click', async function (ev) {
    var v = ev.target.closest('[data-vue]');
    if (v) { vue = v.getAttribute('data-vue'); rendre(D); window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    var r = ev.target.closest('[data-rapide]'), s = ev.target.closest('[data-suppr]');
    if (!r && !s) return;
    var L = D.dispos.slice();
    if (r) {
      var x = MOMENTS[+r.getAttribute('data-rapide')], k = x[0] + ' ' + x[1] + ' ' + x[2], i = L.map(cle).indexOf(k);
      if (i >= 0) L.splice(i, 1); else L.push({ jour: x[0], debut: x[1], fin: x[2] });
    } else L.splice(+s.getAttribute('data-suppr'), 1);
    (r || s).disabled = true;
    try { await enregistrerDispos(L); } catch (e) { (r || s).disabled = false; V.dire(V.erreurTexte(e)); }
  });
  app.addEventListener('change', function (ev) {
    if (ev.target.id === 'mb-photo') envoyerPhoto(ev.target.files && ev.target.files[0]);
    var e = ev.target.closest('.mb-envie');
    if (e) { var on = ev.target.checked; e.classList.toggle('on', on); e.querySelector('.mb-coche').textContent = on ? '✓' : '+'; }
  });
  app.addEventListener('submit', async function (ev) {
    // Les écrans de connexion et de demande d'accès ont leurs propres formulaires (vip-commun.js, demande-acces.js) : on n'y touche pas
    if (ev.target.closest('.vip-cx')) return;
    var f = ev.target; ev.preventDefault();
    var b = f.querySelector('button[type=submit]'), m = f.querySelector('.vip-msg[role=status]') || f.parentNode.querySelector('.vip-msg');
    var ok = function (t) { var n = app.querySelector('#' + f.id + ' .vip-msg[role=status]'); if (n) { n.className = 'vip-msg ok'; n.textContent = t; } };
    b.disabled = true;
    try {
      if (f.id === 'bf-msg') { await V.rpc('espace_message_envoyer', { p_espace: 'benevole', p_texte: f.texte.value }); await V.recharger(); }
      else if (f.id === 'mb-fiche') {
        var p = {}; ['telephone', 'ville', 'date_naissance', 'taille', 'urgence_nom', 'urgence_tel', 'regime', 'allergies', 'competences', 'instagram'].forEach(function (k) { p[k] = f[k].value.trim() || null; });
        await V.rpc('membre_fiche', { p: p }); await V.recharger(); ok('Fiche enregistrée.');
      } else if (f.id === 'mb-envies') {
        var choix = Array.prototype.map.call(f.querySelectorAll('input[name=m]:checked'), function (x) { return x.value; });
        try { await V.rpc('membre_envies', { p_missions: choix, p_note: f.note.value.trim() || null }); }
        catch (e2) { if (absente(e2)) { sansEnvies = true; rendre(D); return; } throw e2; }
        await V.recharger(); ok(choix.length ? 'Envies enregistrées. Merci !' : 'Envies enregistrées.');
      } else if (f.id === 'mb-image') {
        var g = function (n) { var x = f.querySelector('[name=' + n + ']:checked'); return x ? x.value === '1' : null; };
        await V.rpc('membre_image', { p_nom: g('image_nom'), p_photo: g('image_photo'), p_metier: g('image_metier'), p_instagram: g('image_instagram') });
        await V.recharger(); ok('Droit à l\'image signé.');
      } else if (f.id === 'mb-conv') {
        await V.rpc('membre_convention_signer', { p_version: D.convention.version, p_nom: f.nom.value.trim(), p_parent: f.parent ? f.parent.value.trim() : null });
        await V.recharger();
      } else if (f.id === 'mb-plage') {
        var d = { jour: f.jour.value, debut: f.debut.value, fin: f.fin.value, note: f.note.value.trim() || null };
        if (d.fin !== '00:00' && d.fin <= d.debut) throw new Error('La fin doit suivre le début.');
        await enregistrerDispos(D.dispos.concat([d]), 'Moment ajouté.');
      }
    } catch (e) { b.disabled = false; if (m) { m.className = 'vip-msg err'; m.textContent = V.erreurTexte(e); } }
  });

  V.demarrer({ session: 'flore-benevole-session', titre: 'Espace équipe', accroche: 'Ton espace FLORE', lire: 'benevole_espace_lire', rendre: rendre, demo: demo, tu: true,
    texteConnexion: 'Entre l\'adresse e-mail que tu as donnée à FLORE (une fois ta demande acceptée) : tu recevras un code de connexion.',
    texteFerme: 'Ton adresse est bien connectée, mais ton espace n\'est pas encore ouvert.' });
})();
