// FLORE 2027 · Espace de chaque membre de l'équipe : bénévole, comité, bureau, production
// (migrations 20261214190000_espaces_benevole_presse et 20261215000000_membres_fiche_dispos).
// Une fiche complète (photo, âge, personne à prévenir, régime), ses papiers signés (droit à l'image, convention),
// son calendrier de disponibilités (qui le rend disponible ou non sur les missions), ses missions et les échanges.
(function () {
  'use strict';
  var V = window.VIP, esc = V.esc, app = document.getElementById('vip-app'), D = null, vue = 'accueil', photoUrl = '', photoDe = '';
  var ESPACES = { hall_a: 'Hall A', hall_b: 'Hall B', accueil: 'Accueil', auditorium: 'Auditorium', parvis: 'Entrée 2', parking: 'Parking', exterieur: 'Extérieur' };
  var JOURS = { vendredi: 'Vendredi 16 avril', samedi: 'Samedi 17 avril', dimanche: 'Dimanche 18 avril' };
  var JOUR_DATE = { vendredi: '2027-04-16', samedi: '2027-04-17' };
  var TYPES = { benevole: 'Bénévole FLORE', comite: 'Comité FLORE', bureau: 'Bureau de l\'association', pro: 'Production FLORE' };
  // Les plages types du festival, en un clic
  var RAPIDES = [['2027-04-16', '08:00', '20:00', 'Vendredi 16 avril', 'Installation, la journée'],
                 ['2027-04-17', '08:00', '13:00', 'Samedi matin', 'Ouverture, 8 h à 13 h'],
                 ['2027-04-17', '13:00', '18:00', 'Samedi après-midi', '13 h à 18 h'],
                 ['2027-04-17', '18:00', '00:00', 'Samedi soir', '18 h à minuit, démontage compris']];
  var IMAGE = [['image_nom', 'Mon prénom et mon nom', 'peuvent apparaître dans les contenus de FLORE (organigramme public, remerciements)'],
               ['image_photo', 'Les photos et vidéos où j\'apparais', 'peuvent être publiées par FLORE (site, réseaux, presse, aftermovie)'],
               ['image_metier', 'Mon métier ou ma structure', 'peuvent être cités à côté de mon nom'],
               ['image_instagram', 'Mon compte Instagram', 'peut être identifié dans les publications de FLORE']];

  // Convention d'engagement bénévole, version 1 (parametres.convention_benevole_version). Toute nouvelle version
  // s'écrit ici ET passe la version en base : chacun la re-signe.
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

  // ------------------------------------------------------------------ Démonstration
  var X = {
    moi: { id: '00000000-0000-4000-8000-000000000001', prenom: 'Camille', nom: 'Exemple', type: 'benevole', statut: 'accepte', statut_le: '2026-12-12T10:00:00Z', depuis: '2026-12-10T10:00:00Z',
           creneaux: ['sam_matin'], missions: ['accueil', 'bars'], taille: 'M', competences: 'Premiers secours (PSC1), anglais', majeur: true, telephone: '06 00 00 00 00', ville: 'Bourg-en-Bresse', fonction: null },
    fiche: { photo: null, date_naissance: '1996-05-14', urgence_nom: null, urgence_tel: null, regime: 'Sans gluten', allergies: null, instagram: null,
             image_nom: null, image_photo: null, image_metier: null, image_instagram: null, image_signee_le: null },
    convention: { version: 1, signee_version: null, signee_le: null, nom: null, parent: null },
    dispos: [{ jour: '2027-04-17', debut: '08:00', fin: '13:00', note: null }, { jour: '2027-03-06', debut: '10:00', fin: '12:00', note: 'Réunion des bénévoles' }],
    equipe: { nom: 'Accueil', mission: 'Accueillir le public, scanner les billets et orienter vers les halls.', canal: 'Canal 2', responsable: 'Inès' },
    postes: [
      { nom: 'Contrôle des billets', jour: 'samedi', debut: '10:30', fin: '13:00', espace: 'accueil', lieu: 'Entrée 2', mission: 'Scanner les billets, poser les bracelets.', materiel: 'Douchette fournie', cle: true, equipe: 'Accueil', hors: false },
      { nom: 'Point information', jour: 'samedi', debut: '14:00', fin: '17:00', espace: 'hall_a', lieu: 'Près du Jardin des Saveurs', mission: 'Renseigner le public, plan et programme.', materiel: null, cle: false, equipe: 'Accueil', hors: true }],
    messages: [{ auteur: 'flore', texte: 'Bienvenue Camille ! Complète ta fiche et signe ta convention quand tu as cinq minutes.', cree_le: '2026-12-12T11:00:00Z' }]
  };
  if (/[?&]comite\b/.test(location.search)) { X.moi.type = 'comite'; X.moi.prenom = 'Diane'; X.moi.fonction = 'Commission de contrôle'; }
  if (/[?&]complet\b/.test(location.search)) {
    X.fiche = Object.assign(X.fiche, { urgence_nom: 'Paul Exemple', urgence_tel: '06 11 22 33 44', image_nom: true, image_photo: true, image_metier: false, image_instagram: false, image_signee_le: '2026-12-13T09:00:00Z' });
    X.convention = { version: 1, signee_version: 1, signee_le: '2026-12-13T09:05:00Z', nom: 'Camille Exemple', parent: null };
    X.dispos.push({ jour: '2027-04-17', debut: '13:00', fin: '18:00', note: null });
  }
  function demo(nom, p) {
    if (nom === 'benevole_espace_lire') return JSON.parse(JSON.stringify(X));
    if (nom === 'membre_fiche') { var f = p.p; X.moi.telephone = f.telephone; X.moi.ville = f.ville; X.moi.taille = f.taille; X.moi.competences = f.competences;
      ['date_naissance', 'urgence_nom', 'urgence_tel', 'regime', 'allergies', 'instagram'].forEach(function (k) { X.fiche[k] = f[k] || null; }); return { ok: true }; }
    if (nom === 'membre_image') { X.fiche.image_nom = p.p_nom; X.fiche.image_photo = p.p_photo; X.fiche.image_metier = p.p_metier; X.fiche.image_instagram = p.p_instagram; X.fiche.image_signee_le = new Date().toISOString(); return { ok: true }; }
    if (nom === 'membre_convention_signer') { if (!X.fiche.date_naissance) throw new Error('Indiquez d\'abord votre date de naissance dans Ma fiche.'); X.convention.signee_version = p.p_version; X.convention.signee_le = new Date().toISOString(); X.convention.nom = p.p_nom; X.convention.parent = p.p_parent; return { ok: true }; }
    if (nom === 'membre_dispos') { X.dispos = p.p_dispos.map(function (x) { return { jour: x.jour, debut: x.debut, fin: x.fin, note: x.note || null }; }); return { ok: true }; }
    if (nom === 'membre_photo') return { ok: true };
    if (nom === 'espace_message_envoyer') { X.messages.push({ auteur: 'membre', texte: p.p_texte, cree_le: new Date().toISOString() }); return { ok: true }; }
    return null;
  }

  // ------------------------------------------------------------------ Calculs
  function minutes(t) { var p = String(t || '0:0').split(':'); return (+p[0]) * 60 + (+p[1]); }
  function fin(t, d) { var m = minutes(t); return m <= minutes(d) ? m + 1440 : m; }   // 00:00 : minuit
  function hh(t) { return String(t).slice(0, 5).replace(/^0(\d)/, '$1').replace(':00', ' h').replace(':', ' h '); }
  function age(dn) { if (!dn) return null; var n = new Date(dn + 'T12:00:00'), f = new Date('2027-04-17T12:00:00'), a = f.getFullYear() - n.getFullYear();
    if (f.getMonth() < n.getMonth() || (f.getMonth() === n.getMonth() && f.getDate() < n.getDate())) a--; return a; }
  function mineur() { var a = age(D.fiche.date_naissance); return a != null && a < 18; }
  function convOk() { return D.convention.signee_version === D.convention.version; }
  function avecConvention() { return D.moi.type !== 'pro'; }
  function imageOk() { return !!D.fiche.image_signee_le; }
  function dispoFestival() { return D.dispos.some(function (d) { return d.jour >= '2027-04-16'; }); }
  function aFaire() {
    var F = D.fiche, M = D.moi, L = [
      ['photo', 'Ta photo', 'Pour que l\'équipe te reconnaisse le jour J', !!(F.photo || photoUrl), 'fiche'],
      ['tel', 'Ton téléphone', 'Pour te joindre pendant le festival', !!M.telephone, 'fiche'],
      ['naissance', 'Ta date de naissance', 'Les mineurs ont des règles à part', !!F.date_naissance, 'fiche'],
      ['urgence', 'Une personne à prévenir', 'En cas de pépin, on sait qui appeler', !!(F.urgence_nom && F.urgence_tel), 'fiche'],
      ['dispos', 'Tes disponibilités du festival', 'On te place seulement quand tu es libre', dispoFestival(), 'dispos'],
      ['image', 'Ton droit à l\'image', 'Tu choisis ce que FLORE peut publier', imageOk(), 'papiers']];
    if (avecConvention()) L.push(['convention', 'Ta convention bénévole', 'Elle te protège autant que l\'association', convOk(), 'papiers']);
    return L;
  }

  // ------------------------------------------------------------------ Écran
  var ONGLETS = [['accueil', 'Mon festival'], ['fiche', 'Ma fiche'], ['dispos', 'Mes dispos'], ['papiers', 'Mes papiers'], ['postes', 'Mes missions'], ['echanges', 'Échanges']];
  function avatar(grand) {
    var u = photoUrl;
    return u ? '<div class="vip-logo vip-avatar mb-photo' + (grand ? ' mb-photo-grand' : '') + '"><img src="' + esc(u) + '" alt=""></div>'
      : '<div class="vip-logo vip-avatar' + (grand ? ' mb-photo-grand' : '') + '"><b>' + esc(String(D.moi.prenom || '?').charAt(0).toUpperCase()) + '</b></div>';
  }
  function rendre(d) {
    D = d; var M = D.moi, L = aFaire(), faits = L.filter(function (x) { return x[3]; }).length;
    chargerPhoto();
    var nonLus = (D.messages || []).length && D.messages[D.messages.length - 1].auteur === 'flore' ? 1 : 0;
    document.title = M.prenom + ' · Espace équipe FLORE';
    var h = '<section class="vip-hero"><div class="vip-hero-in">' + avatar() +
      '<div class="vip-hero-t"><span class="vip-badge">' + esc(TYPES[M.type] || TYPES.benevole) + (M.fonction ? ' · ' + esc(M.fonction) : '') + '</span><h1>' + esc(M.prenom) + '</h1>' +
      '<p>' + (faits === L.length ? 'Ta fiche est complète. Ici, ton équipe, tes missions et tout ce qu\'il faut pour le jour J.' : 'Bienvenue dans l\'équipe. Complète ta fiche en quelques minutes : tout est ici.') + '</p></div>' +
      '<div class="vip-j"><b>J-' + V.jMoins() + '</b><span>avant le 17 avril</span></div></div></section>';
    h += '<div class="vip-corps"><div class="vip-stats">' +
      '<div class="vip-stat vip-stat-anneau">' + V.anneau(faits, L.length) + '<div><b style="font-size:18px;color:#fff">ta fiche</b><span>' + (faits === L.length ? 'complète' : (L.length - faits) + ' chose' + (L.length - faits > 1 ? 's' : '') + ' à faire') + '</span></div></div>' +
      '<div class="vip-stat"><b>' + (D.postes || []).length + '</b><span>mission' + ((D.postes || []).length > 1 ? 's' : '') + '</span></div>' +
      '<div class="vip-stat"><b>' + D.dispos.length + '</b><span>plage' + (D.dispos.length > 1 ? 's' : '') + ' de dispo</span></div>' +
      '<div class="vip-stat"><b>' + (avecConvention() ? (convOk() ? '✓' : '1') : (imageOk() ? '✓' : '1')) + '</b><span>' + (avecConvention() ? (convOk() ? 'convention signée' : 'convention à signer') : (imageOk() ? 'droit à l\'image signé' : 'papier à signer')) + '</span></div></div>';
    h += '<nav class="vip-onglets" aria-label="Sections">' + ONGLETS.map(function (o) {
      var pastille = o[0] === 'echanges' && nonLus && vue !== 'echanges' ? '<i>1</i>' : o[0] === 'papiers' && ((avecConvention() && !convOk()) || !imageOk()) ? '<i>!</i>' : '';
      return '<button type="button" data-vue="' + o[0] + '"' + (vue === o[0] ? ' aria-current="page"' : '') + '>' + o[1] + pastille + '</button>';
    }).join('') + '</nav>' + ({ accueil: vAccueil, fiche: vFiche, dispos: vDispos, papiers: vPapiers, postes: vPostes, echanges: vEchanges }[vue] || vAccueil)() + '</div>';
    app.innerHTML = h;
    if (vue === 'echanges') { var f = app.querySelector('.vip-fil'); if (f) f.scrollTop = f.scrollHeight; }
  }

  async function chargerPhoto() {
    var p = D.fiche.photo;
    if (!p || V.demo || photoDe === p) return;
    photoDe = p;
    try { var r = await V.client().storage.from('personnes').createSignedUrl(p, 3600); if (r.data && r.data.signedUrl) { photoUrl = r.data.signedUrl; rendre(D); } } catch (e) { /* initiale */ }
  }

  function vAccueil() {
    var L = aFaire(), reste = L.filter(function (x) { return !x[3]; }), P = D.postes || [], E = D.equipe;
    var liste = '<section class="vip-carte"><header><div><span class="vip-sur">' + (reste.length ? 'Il te reste ' + reste.length + ' chose' + (reste.length > 1 ? 's' : '') : 'Tout est prêt') + '</span><h2>Ma fiche</h2></div></header>' +
      '<div class="vip-liste mb-taches">' + L.map(function (x) {
        return '<button type="button" class="vip-ligne mb-tache' + (x[3] ? ' fait' : '') + '" data-vue="' + x[4] + '"><span class="vip-ico' + (x[3] ? ' vip-ico-soleil' : ' mb-ico-vide') + '">' + (x[3] ? '✓' : '') + '</span><div><b>' + esc(x[1]) + '</b><small>' + esc(x[2]) + '</small></div>' + (x[3] ? '' : '<span class="mb-go">Faire</span>') + '</button>';
      }).join('') + '</div></section>';
    var equipe = E ? '<section class="vip-carte vip-carte-nuit"><span class="vip-sur">Ton équipe</span><h2 style="margin:6px 0 10px;color:#fff">' + esc(E.nom) + '</h2>' +
        (E.mission ? '<p style="color:rgba(255,255,255,.85)">' + esc(E.mission) + '</p>' : '') + '<div class="vip-liste" style="margin-top:14px">' +
        (E.responsable ? '<div class="vip-ligne" style="background:rgba(255,255,255,.08)"><span class="vip-ico vip-ico-soleil">' + esc(E.responsable.charAt(0)) + '</span><div><b style="color:#fff">' + esc(E.responsable) + '</b><small style="color:rgba(255,255,255,.7)">responsable d\'équipe</small></div></div>' : '') +
        (E.canal ? '<div class="vip-ligne" style="background:rgba(255,255,255,.08)"><span class="vip-ico vip-ico-soleil">R</span><div><b style="color:#fff">' + esc(E.canal) + '</b><small style="color:rgba(255,255,255,.7)">canal radio du jour J</small></div></div>' : '') +
        '</div></section>' : '<section class="vip-carte vip-carte-nuit"><span class="vip-sur">Ton équipe</span><h2 style="margin:6px 0;color:#fff">Bientôt</h2><p style="color:rgba(255,255,255,.85)">On compose les équipes à partir de vos disponibilités : la tienne apparaîtra ici.</p></section>';
    var billet = P.length ? '<section class="vip-billet"><div><span class="vip-sur" style="color:var(--encre)">Ta première mission · ' + esc(JOURS[P[0].jour] || P[0].jour) + '</span><h3>' + esc(P[0].nom) + '</h3><p>' + esc(hh(P[0].debut)) + ' à ' + esc(hh(P[0].fin)) + (P[0].lieu ? ' · ' + esc(P[0].lieu) : '') + '</p></div><div class="vip-billet-n"><b style="font-size:24px">' + esc(P[0].debut.replace(':', 'h')) + '</b><span>début</span></div></section>' : '';
    return '<div class="vip-deux"><div class="vip-pile">' + liste + billet + '</div><div class="vip-pile">' + equipe + frise() + '</div></div>';
  }
  function frise() {
    var P = D.postes || [], etapes = [
      { date: (D.moi.statut_le || D.moi.depuis || '').slice(0, 10), titre: 'Bienvenue dans l\'équipe', etat: 'fait' },
      { date: '2027-01-31', titre: 'Fiche complète', sous: 'Photo, papiers et disponibilités', etat: aFaire().every(function (x) { return x[3]; }) ? 'fait' : 'cours' },
      { date: '2027-03-15', titre: 'Planning et briefing', sous: P.length ? P.length + ' mission' + (P.length > 1 ? 's' : '') + ' déjà prévue' + (P.length > 1 ? 's' : '') : 'Tes missions arrivent ici', etat: P.length ? 'fait' : 'avenir' },
      { date: '2027-04-17', titre: 'FLORE Festival', sous: 'Ainterexpo, Bourg-en-Bresse', etat: 'final' }];
    return '<section class="vip-carte"><header><div><span class="vip-sur">Jusqu\'au 17 avril</span><h2>Ton parcours</h2></div></header>' + V.frise(etapes.filter(function (e) { return e.date; })) + '</section>';
  }

  function vFiche() {
    var M = D.moi, F = D.fiche, a = age(F.date_naissance);
    var champ = function (n, lib, v, t, attrs) { return '<label>' + lib + '<input name="' + n + '" type="' + (t || 'text') + '" value="' + esc(v || '') + '"' + (attrs || '') + '></label>'; };
    return '<div class="vip-deux"><form class="vip-carte vip-form" id="mb-fiche"><span class="vip-sur">Tu peux changer à tout moment</span><h2>Ma fiche</h2>' +
      '<h3 class="mb-h">Pour te joindre</h3><div class="vip-champs">' + champ('telephone', 'Téléphone', M.telephone, 'tel', ' maxlength="30" autocomplete="tel"') + champ('ville', 'Ville', M.ville, 'text', ' maxlength="80"') + '</div>' +
      '<div class="vip-champs">' + champ('date_naissance', 'Date de naissance' + (a != null ? ' <small>(' + a + ' ans le 17 avril)</small>' : ''), F.date_naissance, 'date', ' min="1920-01-01" max="2015-12-31"') +
        '<label>Taille de t-shirt<select name="taille"><option value="">Je ne sais pas</option>' + ['XS', 'S', 'M', 'L', 'XL', 'XXL'].map(function (t) { return '<option' + (M.taille === t ? ' selected' : '') + '>' + t + '</option>'; }).join('') + '</select></label></div>' +
      '<h3 class="mb-h">Personne à prévenir en cas de pépin</h3><div class="vip-champs">' + champ('urgence_nom', 'Prénom et nom', F.urgence_nom, 'text', ' maxlength="120"') + champ('urgence_tel', 'Téléphone', F.urgence_tel, 'tel', ' maxlength="30"') + '</div>' +
      '<h3 class="mb-h">Pour les repas de l\'équipe</h3><div class="vip-champs">' + champ('regime', 'Régime <small>(sans gluten, végétarien...)</small>', F.regime, 'text', ' maxlength="200"') + champ('allergies', 'Allergies', F.allergies, 'text', ' maxlength="300"') + '</div>' +
      '<label><span>Compétences utiles <small>(secourisme, langues, permis...)</small></span><textarea name="competences" rows="2" maxlength="500">' + esc(M.competences || '') + '</textarea></label>' +
      champ('instagram', 'Instagram <small>(facultatif)</small>', F.instagram, 'text', ' maxlength="200" placeholder="@toncompte"') +
      '<button class="vip-btn" type="submit">Enregistrer</button><p class="vip-msg" role="status"></p></form>' +
      '<div class="vip-pile"><section class="vip-carte mb-photo-carte"><span class="vip-sur">Ta photo</span>' + avatar(true) +
        '<p class="vip-intro">Une photo de toi, de face et souriante : elle sert à l\'équipe pour te reconnaître et sur ton badge.</p>' +
        '<label class="vip-btn vip-btn-blanc mb-photo-btn">' + (photoUrl || F.photo ? 'Changer ma photo' : 'Ajouter ma photo') + '<input type="file" accept="image/jpeg,image/png,image/webp" id="mb-photo" hidden></label><p class="vip-msg mb-photo-msg" role="status"></p></section>' +
      '<section class="vip-carte"><span class="vip-sur">Visible seulement par l\'équipe FLORE</span><p class="vip-intro" style="margin-top:8px">Ta fiche sert à organiser le festival : planning, sécurité, repas. Elle n\'est jamais publiée ni transmise.</p></section></div></div>';
  }

  // Calendrier : les plages types du festival en un clic, puis toute autre date (réunions, installation...)
  function cle(d) { return d.jour + ' ' + d.debut + ' ' + d.fin; }
  function vDispos() {
    var S = {}; D.dispos.forEach(function (d) { S[cle(d)] = 1; });
    var rapides = '<div class="mb-rapides">' + RAPIDES.map(function (r, i) {
      var on = !!S[r[0] + ' ' + r[1] + ' ' + r[2]];
      return '<button type="button" class="mb-rapide' + (on ? ' on' : '') + '" data-rapide="' + i + '" aria-pressed="' + on + '"><span class="mb-coche">' + (on ? '✓' : '+') + '</span><b>' + r[3] + '</b><small>' + r[4] + '</small></button>';
    }).join('') + '</div>';
    var parJour = {}; D.dispos.forEach(function (d, i) { (parJour[d.jour] = parJour[d.jour] || []).push([d, i]); });
    var jours = Object.keys(parJour).sort();
    var liste = jours.length ? jours.map(function (j) {
      return '<div class="mb-jour"><b>' + esc(V.jour(j)) + '</b>' + parJour[j].sort(function (a, b) { return a[0].debut < b[0].debut ? -1 : 1; }).map(function (x) {
        return '<span class="mb-plage">' + esc(hh(x[0].debut)) + ' à ' + esc(x[0].fin === '00:00' ? 'minuit' : hh(x[0].fin)) + (x[0].note ? ' · ' + esc(x[0].note) : '') + '<button type="button" data-suppr="' + x[1] + '" aria-label="Retirer cette plage">×</button></span>';
      }).join('') + '</div>';
    }).join('') : '<p class="vip-intro">Aucune disponibilité pour l\'instant.</p>';
    return '<div class="vip-deux"><div class="vip-pile"><section class="vip-carte"><span class="vip-sur">En un clic</span><h2>Le festival</h2>' +
      '<p class="vip-intro" style="margin:6px 0 14px">Coche quand tu es libre. On te place seulement sur des missions qui tombent dans tes disponibilités.</p>' + rapides + frises() + '</section>' +
      '<form class="vip-carte vip-form" id="mb-plage"><span class="vip-sur">Une autre date</span><h2>Ajouter une disponibilité</h2>' +
      '<p class="vip-intro">Réunions, préparation, installation : indique tes créneaux libres jusqu\'au festival.</p>' +
      '<div class="vip-champs"><label>Date<input name="jour" type="date" required min="' + V.aujourdhui() + '" max="2027-04-17"></label><label>Note <small>(facultatif)</small><input name="note" maxlength="200" placeholder="Ex. dispo en visio"></label></div>' +
      '<div class="vip-champs"><label>De<input name="debut" type="time" required step="900" value="09:00"></label><label>À<input name="fin" type="time" required step="900" value="12:00"></label></div>' +
      '<button class="vip-btn" type="submit">Ajouter</button><p class="vip-msg" role="status"></p></form></div>' +
      '<section class="vip-carte"><span class="vip-sur">Enregistré tout seul</span><h2>Mes disponibilités</h2><div class="mb-jours">' + liste + '</div></section></div>';
  }
  // Frise des deux jours du festival : disponibilités en lime, missions en marine (rouge si hors dispo)
  function frises() {
    return ['vendredi', 'samedi'].map(function (j) {
      var date = JOUR_DATE[j], dep = 7 * 60, tot = 17 * 60;   // 7 h à minuit
      var pos = function (a, b) { var x = Math.max(0, a - dep), y = Math.min(tot, b - dep); return 'left:' + (x / tot * 100).toFixed(2) + '%;width:' + (Math.max(0, y - x) / tot * 100).toFixed(2) + '%'; };
      var dispo = D.dispos.filter(function (d) { return d.jour === date; }).map(function (d) { return '<i class="mb-f-dispo" style="' + pos(minutes(d.debut), fin(d.fin, d.debut)) + '"></i>'; }).join('');
      var miss = (D.postes || []).filter(function (p) { return p.jour === j; }).map(function (p) { return '<i class="mb-f-mission' + (p.hors ? ' hors' : '') + '" style="' + pos(minutes(p.debut), fin(p.fin, p.debut)) + '" title="' + esc(p.nom) + '"></i>'; }).join('');
      return '<div class="mb-frise"><span>' + JOURS[j].split(' ')[0] + '</span><div class="mb-f-barre">' + dispo + miss + '</div></div>';
    }).join('') + '<div class="mb-f-heures"><span>7 h</span><span>12 h</span><span>18 h</span><span>minuit</span></div>' +
      '<p class="mb-f-leg"><i class="mb-f-dispo"></i>disponible <i class="mb-f-mission"></i>mission' + ((D.postes || []).some(function (p) { return p.hors; }) ? ' <i class="mb-f-mission hors"></i>mission hors de tes dispos' : '') + '</p>';
  }
  async function enregistrerDispos(L, msg) {
    await V.rpc('membre_dispos', { p_dispos: L.map(function (d) { return { jour: d.jour, debut: d.debut, fin: d.fin, note: d.note || null }; }) });
    await V.recharger();
    if (msg) { var m = app.querySelector('#mb-plage .vip-msg'); if (m) { m.className = 'vip-msg ok'; m.textContent = msg; } }
  }

  function vPapiers() {
    var F = D.fiche, C = D.convention, texte = CONVENTION[C.version] || CONVENTION[1], min = mineur();
    var image = '<form class="vip-carte vip-form" id="mb-image"><span class="vip-sur">' + (imageOk() ? 'Signé le ' + esc(V.heure(F.image_signee_le)) : 'À signer') + '</span><h2>Mon droit à l\'image</h2>' +
      '<p class="vip-intro">Tu choisis, usage par usage. Tu peux changer d\'avis à tout moment : ta nouvelle réponse remplace l\'ancienne.</p>' +
      IMAGE.map(function (x) { var v = F[x[0]];
        return '<fieldset class="mb-oui-non"><legend><b>' + esc(x[1]) + '</b> ' + esc(x[2]) + '</legend>' +
          '<label><input type="radio" name="' + x[0] + '" value="1" required' + (v === true ? ' checked' : '') + '><span>Oui</span></label>' +
          '<label><input type="radio" name="' + x[0] + '" value="0"' + (v === false ? ' checked' : '') + '><span>Non</span></label></fieldset>'; }).join('') +
      '<button class="vip-btn" type="submit">' + (imageOk() ? 'Mettre à jour' : 'Signer') + '</button><p class="vip-msg" role="status"></p></form>';
    if (!avecConvention()) return '<div class="vip-deux">' + image + '<section class="vip-carte"><span class="vip-sur">Production</span><h2>Ton contrat</h2><p class="vip-intro" style="margin-top:8px">Tu interviens comme professionnel : ton contrat ou ton devis remplace la convention bénévole.</p></section></div>';
    var conv = '<section class="vip-carte"><span class="vip-sur">' + (convOk() ? 'Signée le ' + esc(V.heure(C.signee_le)) + ' par ' + esc(C.nom) + (C.parent ? ' et ' + esc(C.parent) : '') : C.signee_version ? 'Nouvelle version à signer' : 'À signer') + '</span>' +
      '<h2>Ma convention bénévole</h2><div class="mb-conv">' + texte.map(function (s) { return '<h4>' + esc(s[0]) + '</h4><p>' + esc(s[1]) + '</p>'; }).join('') + '</div>' +
      (convOk() ? '<p class="mb-signee">✓ Convention signée. Tu peux la relire ici quand tu veux.</p>' :
        '<form class="vip-form" id="mb-conv">' + (D.fiche.date_naissance ? '' : '<p class="vip-msg err">Indique d\'abord ta date de naissance dans <button type="button" class="vip-lien" data-vue="fiche">Ma fiche</button>.</p>') +
        '<label class="vip-case"><input type="checkbox" name="lu" required><span>J\'ai lu la convention et je l\'accepte.</span></label>' +
        '<label>Ton prénom et ton nom<input name="nom" required minlength="3" maxlength="160" value="' + esc([D.moi.prenom, D.moi.nom].filter(Boolean).join(' ')) + '"></label>' +
        (min ? '<label>Prénom et nom de ton parent <small>(tu as moins de 18 ans le 17 avril)</small><input name="parent" required minlength="3" maxlength="160"></label>' : '') +
        '<button class="vip-btn" type="submit"' + (D.fiche.date_naissance ? '' : ' disabled') + '>Signer la convention</button><p class="vip-msg" role="status"></p></form>') + '</section>';
    return '<div class="vip-deux">' + conv + image + '</div>';
  }

  function vPostes() {
    var P = D.postes || [];
    if (!P.length) return '<section class="vip-carte"><h2>Tes missions</h2><p class="vip-intro" style="margin-top:8px">Ton planning arrive ici dès qu\'il est prêt. Plus tes disponibilités sont à jour, mieux on te place.</p><button type="button" class="vip-btn vip-btn-blanc" data-vue="dispos" style="margin-top:14px">Mes disponibilités</button></section>';
    var j = null, h = '';
    P.forEach(function (p) {
      if (p.jour !== j) { if (j) h += '</div></section>'; j = p.jour; h += '<section class="vip-carte"><span class="vip-sur">' + esc(JOURS[p.jour] || p.jour) + '</span><div class="vip-liste" style="margin-top:12px">'; }
      h += '<div class="vip-ligne"><span class="vip-ico' + (p.cle ? ' vip-ico-soleil' : '') + '" style="width:auto;padding:0 10px;font-size:13px">' + esc(p.debut.replace(':', 'h')) + '</span><div><b>' + esc(p.nom) + (p.cle ? ' <span class="vip-pill vip-p-cours" style="margin-left:6px">Poste clé</span>' : '') + '</b><small>' + esc(hh(p.debut)) + ' à ' + esc(hh(p.fin)) + ' · ' + esc([ESPACES[p.espace], p.lieu].filter(Boolean).join(', ') || 'Lieu précisé au briefing') + '</small>' +
        (p.mission ? '<small style="display:block;margin-top:4px;color:var(--encre)">' + esc(p.mission) + '</small>' : '') + (p.materiel ? '<small style="display:block">Matériel : ' + esc(p.materiel) + '</small>' : '') +
        (p.hors ? '<small class="mb-hors">Hors de tes disponibilités. Un souci ? <button type="button" class="vip-lien" data-vue="echanges">Dis-le-nous</button></small>' : '') + '</div></div>';
    });
    return h + '</div></section>';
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
    if (v) { vue = v.getAttribute('data-vue'); rendre(D); var o = app.querySelector('.vip-onglets'); if (o) window.scrollTo({ top: o.getBoundingClientRect().top + window.scrollY - 12, behavior: 'smooth' }); return; }
    var r = ev.target.closest('[data-rapide]'), s = ev.target.closest('[data-suppr]');
    if (!r && !s) return;
    var L = D.dispos.slice();
    if (r) {
      var x = RAPIDES[+r.getAttribute('data-rapide')], k = x[0] + ' ' + x[1] + ' ' + x[2], i = L.map(cle).indexOf(k);
      if (i >= 0) L.splice(i, 1); else L.push({ jour: x[0], debut: x[1], fin: x[2] });
    } else L.splice(+s.getAttribute('data-suppr'), 1);
    (r || s).disabled = true;
    try { await enregistrerDispos(L); } catch (e) { (r || s).disabled = false; alert(V.erreurTexte(e)); }
  });
  app.addEventListener('change', function (ev) { if (ev.target.id === 'mb-photo') envoyerPhoto(ev.target.files && ev.target.files[0]); });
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
        await enregistrerDispos(D.dispos.concat([d]), 'Disponibilité ajoutée.');
      }
    } catch (e) { b.disabled = false; if (m) { m.className = 'vip-msg err'; m.textContent = V.erreurTexte(e); } }
  });

  V.demarrer({ session: 'flore-benevole-session', titre: 'Espace équipe', accroche: 'Ton espace FLORE', lire: 'benevole_espace_lire', rendre: rendre, demo: demo, tu: true,
    texteConnexion: 'Entre l\'adresse e-mail que tu as donnée à FLORE (une fois accepté dans l\'équipe) : tu recevras un code de connexion à 6 chiffres.',
    texteFerme: 'Ton adresse est bien connectée, mais ton espace n\'est pas encore ouvert.' });
})();
