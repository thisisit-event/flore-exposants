// FLORE 2027 · Espace membre du Club Influence (refonte du 15/12/2026, migration 20261215190000_club_espace_v2).
// Même principe que l'espace exposant : un accueil qui dit quoi faire ensuite, un parcours qui se met à jour tout seul,
// un vrai profil (photo, réseaux, formats) qui alimente la fiche du site une fois validée par FLORE, le jeu concours
// avec la saisie des gagnants, les collabs, les infos pratiques. Le Club tutoie. Rien n'est envoyé d'ici : FLORE envoie
// les invitations depuis le Dashboard. Sans la migration, l'écran se replie sur l'ancienne version (bio et fiche seules).
(function () {
  'use strict';
  var V = window.VIP, esc = V.esc, app = document.getElementById('vip-app'), D = null, vue = 'accueil';
  var photoNouvelle; // undefined = inchangée, '' = retirée, data:image… = nouvelle (pas encore enregistrée)
  var RESEAUX = { instagram: 'Instagram', tiktok: 'TikTok', youtube: 'YouTube', facebook: 'Facebook', pinterest: 'Pinterest', blog: 'Blog', linkedin: 'LinkedIn', twitch: 'Twitch', autre: 'Autre' };
  var FORMATS = { recettes: 'Recettes', restos: 'Restos et adresses', produits: 'Tests produits', voyage: 'Voyage', bien_etre: 'Bien-être', sante: 'Santé', famille: 'Famille', sport: 'Sport', mode: 'Mode et beauté', humour: 'Humour', lifestyle: 'Lifestyle' };
  var ST = { nouvelle: ['En attente de réponse', 'vip-p-avenir'], acceptee: ['Acceptée', 'vip-p-fait'], refusee: ['Pas cette fois', 'vip-p-non'] };
  var FICHE = {
    a_faire: ['Pas demandée', 'vip-p-avenir', 'Coche la case pour apparaître sur la page Club Influence du site.'],
    en_attente: ['En attente de FLORE', 'vip-p-cours', 'FLORE relit ta fiche avant de la mettre en ligne.'],
    en_ligne: ['En ligne', 'vip-p-fait', 'Ta fiche est sur le site, telle que tu la vois ici.'],
    a_revalider: ['Modifs à valider', 'vip-p-cours', 'Le site montre encore ta version précédente : FLORE valide tes changements.']
  };
  var SITE = 'https://flore-festival.fr';
  var ADRESSE = 'Ainterexpo, 25 avenue du Maréchal Juin, 01000 Bourg-en-Bresse';
  var PHOTO_OK = /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/;

  // ------------------------------------------------------------------ Démonstration (données fictives, rien n'est envoyé)
  var X = {
    membre: { prenom: 'Léa', nom: 'Exemple', pseudo: 'lea.sansgluten', ville: 'Lyon', reseau_principal: 'instagram', abonnes_max: 18400, membre_depuis: '2026-12-12T10:00:00Z',
      reseaux: [{ reseau: 'instagram', lien: 'https://www.instagram.com/lea.sansgluten', abonnes: 18400 }, { reseau: 'tiktok', lien: 'https://www.tiktok.com/@lea.sansgluten', abonnes: 6200 }],
      code_promo: 'LEA-FLORE', code_promo_note: 'Exemple : une réduction sur le Pass Journée pour ta communauté.', photo: null, formats: ['recettes', 'restos'],
      bio: 'Cœliaque depuis 2015, je teste les bonnes adresses sans gluten de Lyon et je partage mes recettes du quotidien.',
      mot_flore: 'Ravie de t\'avoir au Club, Léa ! Ton reel sur les boulangeries lyonnaises nous a donné faim.',
      fiche_membre: true, fiche_flore: true, fiche_publiee_le: '2026-12-14T09:00:00Z' },
    invitation: { places: 2, confirme: true },
    infos: { accueil_lieu: 'Exemple : accueil créateurs à l\'entrée du public', accueil_heure: 'Exemple : dès 10h30', contact_nom: 'Exemple', contact_tel: '06 00 00 00 00', message: 'Exemple : le mot de FLORE pour ton arrivée.' },
    demandes: [
      { id: 'q2', type: 'jeu_concours', description: 'Jeu concours en story : 2 gagnants tirés au sort parmi les abonnés qui partagent leur meilleure recette sans gluten.', reseau: 'instagram', date_prevue: '2027-03-01', statut: 'acceptee',
        reponse: 'Validé ! Deux gagnants, deux places chacun.', gagnants_max: 2, places_par_gagnant: 2, cree_le: '2026-12-13T09:00:00Z',
        gagnants: [{ id: 'g1', prenom: 'Camille', nom: 'Martin', email: 'camille.martin@exemple.fr', envoyee_le: '2026-12-14T16:00:00Z' }] },
      { id: 'q1', type: 'collab', description: 'Un reel « ma journée au festival » avec FLORE identifié en collab.', reseau: 'instagram', date_prevue: '2027-03-20', statut: 'acceptee', reponse: 'Avec plaisir ! On partage en collab dès que c\'est en ligne.', cree_le: '2026-12-12T12:00:00Z', gagnants: [] }
    ]
  };
  function ficheDe(m) { return JSON.stringify([m.pseudo, m.ville, m.photo, m.bio, m.formats, (m.reseaux || []).map(function (r) { return [r.reseau, r.lien]; })]); }
  var demoPublie = ficheDe(X.membre);
  function demo(nom, p) {
    if (nom === 'club_espace_lire') {
      var mm = X.membre; mm.fiche_etat = !mm.fiche_membre ? 'a_faire' : !mm.fiche_flore ? 'en_attente' : ficheDe(mm) === demoPublie ? 'en_ligne' : 'a_revalider';
      return JSON.parse(JSON.stringify(X));
    }
    if (nom === 'club_demande_envoyer') {
      if (p.p_type === 'jeu_concours' && X.demandes.some(function (d) { return d.type === 'jeu_concours' && d.statut !== 'refusee'; })) throw new Error('Un jeu concours par membre : le tien est déjà proposé.');
      X.demandes.unshift({ id: 'q' + Date.now(), type: p.p_type, description: p.p_description, reseau: p.p_reseau, date_prevue: p.p_date, statut: 'nouvelle', reponse: null, gagnants_max: 1, places_par_gagnant: 2, gagnants: [], cree_le: new Date().toISOString() });
      return { ok: true };
    }
    if (nom === 'club_gagnant_ajouter') {
      var d = X.demandes.filter(function (x) { return x.id === p.p_demande; })[0], em = p.p_email.trim().toLowerCase();
      if (d.gagnants.length >= d.gagnants_max) throw new Error('Tous les gagnants prévus sont déjà saisis.');
      if (d.gagnants.some(function (g) { return g.email === em; })) throw new Error('Cette adresse est déjà dans tes gagnants.');
      d.gagnants.push({ id: 'g' + Date.now(), prenom: p.p_prenom.trim(), nom: p.p_nom.trim(), email: em, envoyee_le: null });
      return { ok: true };
    }
    if (nom === 'club_gagnant_retirer') { X.demandes.forEach(function (x) { x.gagnants = (x.gagnants || []).filter(function (g) { return g.id !== p.p_gagnant; }); }); return { ok: true }; }
    if (nom === 'club_profil_enregistrer') {
      var m = X.membre, q = p.p;
      ['pseudo', 'ville', 'bio', 'reseaux', 'formats'].forEach(function (k) { if (k in q) m[k] = q[k]; });
      if ('photo' in q) m.photo = q.photo || null;
      if ('fiche' in q) m.fiche_membre = q.fiche;
      return { ok: true };
    }
    return null;
  }

  // ------------------------------------------------------------------ Données : tolère l'absence de la migration
  function norm(d) {
    var M = d.membre;
    d.v2 = 'formats' in M && 'infos' in d;
    M.formats = M.formats || []; M.reseaux = M.reseaux || [];
    if (!M.fiche_etat) M.fiche_etat = !M.fiche_membre ? 'a_faire' : M.fiche_flore ? 'en_ligne' : 'en_attente';
    d.infos = d.infos || {};
    (d.demandes || []).forEach(function (x) {
      x.gagnants_max = x.gagnants_max || 1; x.places_par_gagnant = x.places_par_gagnant || 2;
      if (!x.gagnants) x.gagnants = x.gagnant ? [{ id: null, prenom: x.gagnant, nom: '', email: '', envoyee_le: null }] : [];
    });
    return d;
  }
  function absente(e) { var c = (e && e.code) || '', m = (e && e.message) || ''; return c === 'PGRST202' || c === '42883' || c === '42703' || /could not find the function/i.test(m); }
  function jeu() { return (D.demandes || []).filter(function (d) { return d.type === 'jeu_concours'; })[0] || null; }
  function pl(n, mot) { return n + ' ' + mot + (n > 1 ? 's' : ''); }
  function photoDe(M) { var p = photoNouvelle !== undefined ? photoNouvelle : M.photo; return p && PHOTO_OK.test(p) ? p : ''; }
  function initiale(M) { return esc(String(M.prenom || M.pseudo || '?').charAt(0).toUpperCase()); }
  // Profil : 4 éléments qui font une belle fiche
  function profilPoints(M) {
    return [['photo', 'ta photo', !!photoDe(M)], ['bio', 'ta présentation', !!(M.bio && M.bio.trim())], ['formats', 'ce que tu crées', M.formats.length > 0], ['ville', 'ta ville', !!(M.ville && M.ville.trim())]];
  }
  function manque(M) { return profilPoints(M).filter(function (x) { return !x[2]; }).map(function (x) { return x[1]; }); }

  // État du jeu concours : proposé, validé, gagnants saisis, invitations envoyées
  function etatJeu(j) {
    if (!j) return { cle: 'aucun', mot: 'À proposer', etape: 0 };
    if (j.statut === 'refusee') return { cle: 'refuse', mot: 'Pas cette fois', etape: 0 };
    if (j.statut !== 'acceptee') return { cle: 'propose', mot: 'Proposé', etape: 1 };
    var n = j.gagnants.length, env = j.gagnants.filter(function (g) { return g.envoyee_le; }).length;
    if (n < j.gagnants_max) return { cle: 'valide', mot: n ? n + ' / ' + j.gagnants_max + ' gagnants' : 'Validé', etape: 2, reste: j.gagnants_max - n };
    if (env < n) return { cle: 'saisis', mot: 'Gagnants saisis', etape: 3 };
    return { cle: 'envoye', mot: 'Invitations envoyées', etape: 4 };
  }

  // ------------------------------------------------------------------ Écran
  var ONGLETS = [['accueil', 'Mon club'], ['profil', 'Mon profil'], ['jeu', 'Jeu concours'], ['collab', 'Collabs'], ['infos', 'Infos pratiques']];
  // Kit FLORE : la médiathèque rangée dans le Dashboard (onglet visible dès qu'elle répond, rien sinon)
  var MEDIA = null;
  if (window.FLORE_MEDIA) FLORE_MEDIA.brancher(app, V.client);
  function vKit() {
    return '<div class="vip-pile"><p class="vip-intro" style="margin:0">Logos, visuels et gabarits de FLORE, toujours à jour : pour tes contenus et tes stories.</p>' + FLORE_MEDIA.html(MEDIA, { tu: true, vide: 'Les premiers fichiers arrivent ici très vite.' }) + '</div>';
  }
  function rendre(d) {
    MEDIA = window.FLORE_MEDIA ? FLORE_MEDIA.suivre('club', V, function () { if (D) rendre(D); }) : null;
    var O = ONGLETS.concat(MEDIA ? [['kit', 'Kit FLORE']] : []); if (!O.some(function (o) { return o[0] === vue; })) vue = 'accueil';
    D = norm(d); var M = D.membre, ej = etatJeu(jeu()), pts = profilPoints(M), faits = pts.filter(function (x) { return x[2]; }).length;
    document.title = '@' + M.pseudo + ' · Club Influence FLORE';
    var ph = photoDe(M);
    var h = '<section class="vip-hero"><div class="vip-hero-in">' +
      '<div class="vip-logo vip-avatar' + (ph ? ' cl-av' : '') + '">' + (ph ? '<img src="' + esc(ph) + '" alt="">' : '<b>' + initiale(M) + '</b>') + '</div>' +
      '<div class="vip-hero-t"><span class="vip-badge">Club Influence</span><h1>@' + esc(M.pseudo) + '</h1>' +
      '<p>Salut ' + esc(M.prenom) + ' ! Ton espace pour vivre et raconter FLORE.</p></div>' +
      '<div class="vip-j"><b>J-' + V.jMoins() + '</b><span>avant le 17 avril</span></div></div></section>';
    h += '<div class="vip-corps"><div class="vip-stats">' +
      '<div class="vip-stat vip-stat-anneau">' + V.anneau(faits, pts.length) + '<div><b style="font-size:17px">Profil</b><span>' + (faits === pts.length ? 'complet' : pl(pts.length - faits, 'élément') + ' à ajouter') + '</span></div></div>' +
      '<div class="vip-stat"><b>' + (D.invitation ? D.invitation.places : 2) + ' places</b><span>tes invitations</span></div>' +
      '<div class="vip-stat"><b>' + (M.code_promo ? 'Prêt' : 'Bientôt') + '</b><span>code promo</span></div>' +
      '<div class="vip-stat"><b>' + esc(ej.mot) + '</b><span>jeu concours</span></div></div>';
    h += '<nav class="vip-onglets" aria-label="Sections">' + O.map(function (o) {
      var n = o[0] === 'jeu' && ej.reste ? ej.reste : 0;
      return '<button type="button" data-vue="' + o[0] + '"' + (vue === o[0] ? ' aria-current="page"' : '') + '>' + o[1] + (n ? '<i>' + n + '</i>' : '') + '</button>';
    }).join('') + '</nav>' + ({ accueil: vAccueil, profil: vProfil, jeu: vJeu, collab: vCollab, infos: vInfos, kit: vKit }[vue])() + '</div>';
    app.innerHTML = h;
  }

  // ---------------------------------------------------------------- Accueil : prochaine action, invitations, parcours
  function prochaine() {
    var M = D.membre, ej = etatJeu(jeu()), mq = manque(M);
    if (ej.cle === 'valide') return { sur: 'Ton jeu concours est validé', titre: ej.reste > 1 ? 'Saisis tes ' + ej.reste + ' gagnants' : 'Saisis ton gagnant', texte: 'Après ton tirage, indique prénom, nom et e-mail : FLORE leur envoie leurs invitations.', bouton: 'Saisir les gagnants', vue: 'jeu' };
    if (mq.length) return { sur: 'Ton profil', titre: 'Ajoute ' + mq[0], texte: 'Il manque ' + mq.join(', ') + '. Ton profil sert à ta fiche sur le site et aux marques partenaires.', bouton: 'Compléter mon profil', vue: 'profil' };
    if (M.fiche_etat === 'a_faire') return { sur: 'Ta fiche sur le site', titre: 'Apparais sur flore-festival.fr', texte: 'Ta photo, ta présentation et tes réseaux sur la page Club Influence, pour que le public te découvre.', bouton: 'Activer ma fiche', vue: 'profil' };
    if (ej.cle === 'aucun') return { sur: 'Jeu concours', titre: 'Fais gagner des places à ta communauté', texte: 'Propose ton jeu concours : FLORE le valide et offre les invitations aux gagnants.', bouton: 'Proposer mon jeu', vue: 'jeu' };
    return { sur: 'Tout est en ordre', titre: 'Rendez-vous le 17 avril', texte: 'Une idée de contenu avec FLORE ? Propose-la, on te répond ici.', bouton: 'Proposer une collab', vue: 'collab' };
  }
  function vAccueil() {
    var M = D.membre, a = prochaine();
    var h = M.mot_flore ? '<section class="cl-mot" aria-label="Le mot de FLORE"><img src="/assets/logo-flore-noir.png" alt=""><div><span class="vip-sur">Le mot de FLORE</span><p>' + esc(M.mot_flore) + '</p></div></section>' : '';
    return h + '<div class="vip-deux"><div class="vip-pile">' +
      '<section class="vip-carte vip-carte-soleil cl-action"><span class="vip-sur">' + esc(a.sur) + '</span><h2>' + esc(a.titre) + '</h2><p>' + esc(a.texte) + '</p><button type="button" class="vip-btn" data-vue="' + a.vue + '">' + esc(a.bouton) + '</button></section>' +
      '<section class="vip-billet"><div><span class="vip-sur">Samedi 17 avril 2027 · 11h à 22h</span><h3>Tes invitations sont prêtes</h3><p>Toi et la personne de ton choix. Elles sont à ton nom à l\'accueil : rien à imprimer, rien à faire.</p></div><div class="vip-billet-n"><b>' + (D.invitation ? D.invitation.places : 2) + '</b><span>places</span></div></section>' +
      '<section class="vip-carte vip-carte-nuit"><span class="vip-sur">Ton code promo</span>' + (M.code_promo ?
        '<div class="vip-code" style="margin:12px 0"><b>' + esc(M.code_promo) + '</b><button type="button" class="vip-btn vip-btn-soleil" data-copier="' + esc(M.code_promo) + '">Copier</button></div><p style="color:rgba(255,255,255,.85)">' + esc(M.code_promo_note || 'À partager avec ta communauté.') + ' Sur la <a href="' + SITE + '/billetterie/" target="_blank" rel="noopener">billetterie de flore-festival.fr</a>.</p>' :
        '<h3 style="margin:8px 0 6px">Il arrive très vite</h3><p style="color:rgba(255,255,255,.85)">FLORE le crée pour toi : il apparaîtra ici, prêt à partager.</p>') + '</section>' +
      '</div>' + blocParcours() + '</div>';
  }
  function blocParcours() {
    var M = D.membre, ej = etatJeu(jeu()), mq = manque(M), L = [];
    L.push({ etat: 'ok', titre: 'Bienvenue au Club', texte: 'Membre depuis le ' + V.jour((M.membre_depuis || '').slice(0, 10) || V.aujourdhui()) + '.' });
    L.push({ etat: 'ok', titre: 'Tes ' + (D.invitation ? D.invitation.places : 2) + ' invitations', texte: 'Toi + 1, sur la liste de l\'accueil à ton nom.' });
    L.push(mq.length ? { etat: 'cours', titre: 'Ton profil', texte: 'À ajouter : ' + mq.join(', ') + '.', vue: 'profil', lien: 'Compléter' } : { etat: 'ok', titre: 'Ton profil', texte: 'Complet. Tu peux le modifier quand tu veux.' });
    var f = FICHE[M.fiche_etat] || FICHE.a_faire;
    L.push({ etat: M.fiche_etat === 'en_ligne' ? 'ok' : M.fiche_etat === 'a_faire' ? 'avenir' : 'cours', titre: 'Ta fiche sur le site', texte: f[2], vue: 'profil', lien: M.fiche_etat === 'a_faire' ? 'Activer' : M.fiche_etat === 'en_ligne' ? 'Voir l\'aperçu' : null });
    var tj = { aucun: 'Propose-le : FLORE le valide et offre les places.', refuse: 'Pas retenu cette fois. Tu peux en proposer un autre.', propose: 'Proposé, FLORE te répond ici.',
      valide: 'Validé : saisis ' + pl(ej.reste || 0, 'gagnant') + ' après ton tirage.', saisis: 'Gagnants saisis : FLORE leur envoie leurs invitations.', envoye: 'Invitations envoyées à tes gagnants. Merci !' }[ej.cle];
    L.push({ etat: ej.cle === 'envoye' ? 'ok' : ej.cle === 'aucun' || ej.cle === 'refuse' ? 'avenir' : 'cours', titre: 'Ton jeu concours', texte: tj, vue: 'jeu', lien: ej.cle === 'aucun' || ej.cle === 'refuse' ? 'Proposer' : ej.cle === 'valide' ? 'Saisir' : null });
    L.push({ etat: 'avenir', titre: 'Le jour J', texte: 'Samedi 17 avril 2027, 11h à 22h, Ainterexpo, Bourg-en-Bresse.', vue: 'infos', lien: 'Infos pratiques' });
    var n = L.filter(function (x) { return x.etat === 'ok'; }).length;
    return '<section class="vip-carte cl-parcours"><div class="parcours-tete" style="margin-bottom:12px"><h2>Mon parcours</h2><span style="font-size:var(--t3);color:var(--encre-douce)">' + n + ' sur ' + L.length + ' · se met à jour tout seul</span></div><ol class="situation">' + L.map(function (x) {
      var mot = x.etat === 'ok' ? '✓ Fait' : x.etat === 'cours' ? 'En cours' : 'À venir';
      return '<li class="situation-etape situation-' + x.etat + '"><span class="situation-rond" aria-hidden="true">' + (x.etat === 'ok' ? '✓' : '') + '</span><div class="situation-corps"><div class="situation-tete"><h3>' + esc(x.titre) + '</h3><span class="situation-etat">' + mot + '</span></div><p>' + esc(x.texte) + '</p>' +
        (x.vue && x.lien ? '<button type="button" class="vip-lien" data-vue="' + x.vue + '">' + esc(x.lien) + '</button>' : '') + '</div></li>';
    }).join('') + '</ol></section>';
  }

  // ---------------------------------------------------------------- Profil et aperçu de la fiche
  function ligneReseau(r) {
    r = r || {};
    return '<div class="cl-reseau"><label>Réseau<select name="r_reseau">' + Object.keys(RESEAUX).map(function (k) { return '<option value="' + k + '"' + (k === r.reseau ? ' selected' : '') + '>' + RESEAUX[k] + '</option>'; }).join('') + '</select></label>' +
      '<label class="cl-r-lien">Lien<input name="r_lien" type="url" inputmode="url" maxlength="300" placeholder="https://www.instagram.com/ton.pseudo" value="' + esc(r.lien || '') + '"></label>' +
      '<label class="cl-r-abonnes">Abonnés<input name="r_abonnes" type="number" min="0" max="1000000000" step="1" inputmode="numeric" value="' + (r.abonnes != null ? esc(r.abonnes) : '') + '"></label>' +
      '<button type="button" class="cl-suppr" data-suppr-reseau aria-label="Retirer ce réseau" title="Retirer">×</button></div>';
  }
  function vProfil() {
    var M = D.membre, ph = photoDe(M), v2 = D.v2;
    var h = '<div class="vip-deux"><form class="vip-carte vip-form" id="cf-profil" novalidate><header><div><span class="vip-sur">Ce que FLORE et le public voient de toi</span><h2>Mon profil</h2></div></header>';
    if (v2) {
      h += '<div class="cl-photo-bloc"><div class="cl-photo" id="cl-photo">' + (ph ? '<img src="' + esc(ph) + '" alt="Ta photo">' : initiale(M)) + '</div><div class="cl-photo-actions">' +
        '<label class="vip-btn vip-btn-blanc cl-btn-fichier">' + (ph ? 'Changer de photo' : 'Ajouter ma photo') + '<input class="cl-fichier" type="file" id="cl-fichier" accept="image/*"></label>' +
        '<button type="button" class="vip-lien" id="cl-photo-retirer"' + (ph ? '' : ' hidden') + '>Retirer</button><small>Un portrait net et lumineux. Recadré au carré dans ton navigateur.</small></div></div>' +
        '<div class="vip-champs"><label>Pseudo<input name="pseudo" maxlength="80" required value="' + esc(M.pseudo || '') + '" autocomplete="nickname"></label><label>Ville<input name="ville" maxlength="80" value="' + esc(M.ville || '') + '" autocomplete="address-level2"></label></div>' +
        '<fieldset class="cl-puces"><legend>Ce que tu crées <small>(6 au plus)</small></legend>' + Object.keys(FORMATS).map(function (k) {
          return '<label class="cl-puce"><input type="checkbox" name="formats" value="' + k + '"' + (M.formats.indexOf(k) >= 0 ? ' checked' : '') + '><span>' + FORMATS[k] + '</span></label>';
        }).join('') + '</fieldset>';
    }
    h += '<label><span>Ta présentation <small>(600 caractères au plus)</small></span><textarea name="bio" rows="4" maxlength="600" placeholder="Ce que tu partages, ton lien avec le sans gluten ou le sans lactose...">' + esc(M.bio || '') + '</textarea><span class="cl-compteur" id="cl-compteur">' + (M.bio || '').length + ' / 600</span></label>';
    if (v2) h += '<div><span class="vip-sur" style="display:block;margin-bottom:6px">Tes réseaux</span><div class="cl-reseaux" id="cl-reseaux">' + (M.reseaux.length ? M.reseaux : [{}]).map(ligneReseau).join('') + '</div>' +
      '<button type="button" class="vip-lien" id="cl-ajout-reseau" style="margin-top:6px">+ Ajouter un réseau</button></div>';
    h += '<label class="vip-case"><input type="checkbox" name="fiche"' + (M.fiche_membre ? ' checked' : '') + '><span>Je veux ma fiche sur la page Club Influence de flore-festival.fr</span></label>' +
      '<button class="vip-btn" type="submit">Enregistrer</button><p class="vip-msg" role="status"></p></form>';
    var f = FICHE[M.fiche_etat] || FICHE.a_faire;
    h += '<section class="vip-carte"><header><div><span class="vip-sur">Aperçu</span><h2>Ta fiche sur le site</h2></div><span class="vip-pill ' + f[1] + '">' + f[0] + '</span></header><div id="cl-apercu">' + apercu(M) + '</div>' +
      '<p class="cl-etat-fiche">' + esc(f[2]) + ' Rien n\'apparaît sans ton accord et la validation de FLORE. Jamais ton nom de famille, ton e-mail ni tes abonnés.</p>' +
      (v2 ? '' : '<p class="cl-etat-fiche">Photo, ville ou réseaux à changer ? Écris à <a href="mailto:contact@flore-festival.fr">contact@flore-festival.fr</a>.</p>') + '</section></div>';
    return h;
  }
  function apercu(M) {
    var ph = photoDe(M), R = (M.reseaux || []).filter(function (r) { return /^https:\/\/[^\s<>"']+$/.test(r.lien || ''); });
    return '<div class="cl-fiche"><div class="cl-fiche-tete"><div class="cl-photo">' + (ph ? '<img src="' + esc(ph) + '" alt="">' : initiale(M)) + '</div><div><b>@' + esc(M.pseudo || '') + '</b><small>' + esc([M.prenom, M.ville].filter(Boolean).join(' · ')) + '</small></div></div>' +
      (M.formats.length ? '<div class="cl-etiquettes">' + M.formats.map(function (k) { return '<span>' + esc(FORMATS[k] || k) + '</span>'; }).join('') + '</div>' : '') +
      (M.bio ? '<p>' + esc(M.bio) + '</p>' : '<p style="color:var(--pale)">Ta présentation apparaîtra ici.</p>') +
      (R.length ? '<div class="cl-liens">' + R.map(function (r) { return '<a href="' + esc(r.lien) + '" target="_blank" rel="noopener">' + esc(RESEAUX[r.reseau] || r.reseau) + '</a>'; }).join('') + '</div>' : '') + '</div>';
  }
  // Lecture du formulaire de profil (aperçu en direct et enregistrement)
  function lireProfil(f) {
    var p = { bio: f.bio.value.trim(), fiche: f.fiche.checked };
    if (!D.v2) return p;
    p.pseudo = f.pseudo.value.trim().replace(/^@+/, ''); p.ville = f.ville.value.trim();
    p.formats = Array.prototype.filter.call(f.querySelectorAll('[name=formats]'), function (c) { return c.checked; }).map(function (c) { return c.value; });
    p.reseaux = Array.prototype.map.call(f.querySelectorAll('.cl-reseau'), function (l) {
      var lien = l.querySelector('[name=r_lien]').value.trim(), ab = l.querySelector('[name=r_abonnes]').value.trim();
      if (lien && !/^https?:\/\//i.test(lien)) lien = 'https://' + lien.replace(/^\/+/, '');
      lien = lien.replace(/^http:\/\//i, 'https://');
      var r = { reseau: l.querySelector('[name=r_reseau]').value, lien: lien };
      if (ab !== '') r.abonnes = Math.max(0, Math.round(Number(ab) || 0));
      return r;
    }).filter(function (r) { return r.lien; });
    if (photoNouvelle !== undefined) p.photo = photoNouvelle;
    return p;
  }
  function majApercu() {
    var f = document.getElementById('cf-profil'), z = document.getElementById('cl-apercu'); if (!f || !z) return;
    var p = lireProfil(f), M = D.membre, T = {};
    Object.keys(M).forEach(function (k) { T[k] = M[k]; });
    ['bio', 'pseudo', 'ville', 'formats', 'reseaux'].forEach(function (k) { if (k in p) T[k] = p[k]; });
    z.innerHTML = apercu(T);
    var c = document.getElementById('cl-compteur'); if (c) c.textContent = f.bio.value.length + ' / 600';
  }
  // Photo : recadrée au carré, 480 px, WebP (ou JPEG si le navigateur ne sait pas), dans le navigateur
  function reduirePhoto(file) {
    return new Promise(function (ok, ko) {
      if (file.size > 25 * 1024 * 1024) { ko(new Error('Photo trop lourde (25 Mo au plus).')); return; }
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var c = document.createElement('canvas'), t = 480, s = Math.min(img.naturalWidth, img.naturalHeight);
        c.width = c.height = t;
        c.getContext('2d').drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, t, t);
        URL.revokeObjectURL(url);
        var d = c.toDataURL('image/webp', 0.82); if (d.indexOf('data:image/webp') !== 0) d = c.toDataURL('image/jpeg', 0.85);
        ok(d);
      };
      img.onerror = function () { URL.revokeObjectURL(url); ko(new Error('Photo illisible : choisis un JPG ou un PNG.')); };
      img.src = url;
    });
  }

  // ---------------------------------------------------------------- Jeu concours
  function vJeu() {
    var j = jeu();
    if (j && j.statut !== 'refusee') return carteJeu(j);
    return (j ? carteJeu(j) + '<div style="height:12px"></div>' : '') + '<div class="vip-deux">' + formDemande('jeu_concours') +
      '<section class="vip-carte vip-carte-nuit"><span class="vip-sur">Comment ça marche</span><ol style="margin:12px 0 0;padding-left:20px;display:grid;gap:10px"><li>Tu proposes ton jeu concours.</li><li>FLORE le valide et fixe le nombre de gagnants.</li><li>Après ton tirage, tu saisis ici tes gagnants.</li><li>FLORE leur envoie leurs invitations par e-mail. Tu n\'as rien à envoyer.</li></ol></section></div>';
  }
  function carteJeu(j) {
    var e = etatJeu(j), s = { refuse: ST.refusee, propose: ['En attente de FLORE', 'vip-p-avenir'], valide: ['Validé', 'vip-p-cours'], saisis: ['Gagnants saisis', 'vip-p-cours'], envoye: ['Invitations envoyées', 'vip-p-fait'] }[e.cle] || ST.nouvelle;
    var h = '<section class="vip-carte"><header><div><span class="vip-sur">Ton jeu concours' + (j.reseau ? ' · ' + esc(RESEAUX[j.reseau] || j.reseau) : '') + '</span><h3 style="margin-top:4px">' + esc(j.description) + '</h3></div><span class="vip-pill ' + s[1] + '">' + s[0] + '</span></header>' +
      '<p class="vip-intro" style="margin:0">' + (j.date_prevue ? 'Prévu le ' + V.jour(j.date_prevue) + ' · ' : '') + 'proposé le ' + V.court(j.cree_le) + '</p>';
    if (j.statut !== 'refusee') {
      h += '<ol class="cl-etapes" aria-label="Étapes du jeu concours">' + ['Proposé', 'Validé par FLORE', 'Gagnants saisis', 'Invitations envoyées'].map(function (t, i) {
        var n = i + 1, c = n <= e.etape ? 'fait' : n === e.etape + 1 ? 'cours' : '';
        return '<li class="' + c + '"' + (c === 'cours' ? ' aria-current="step"' : '') + '>' + t + '</li>';
      }).join('') + '</ol>';
    }
    if (j.reponse) h += '<div class="vip-m vip-m-flore" style="margin-top:14px;max-width:100%"><div class="vip-bulle">' + esc(j.reponse) + '</div><small>FLORE</small></div>';
    if (j.statut === 'acceptee') {
      var n = j.gagnants.length, max = j.gagnants_max, pp = j.places_par_gagnant;
      h += '<div class="cl-sep"><div style="display:flex;justify-content:space-between;align-items:baseline;gap:10px;flex-wrap:wrap"><h3>Tes gagnants</h3><span class="vip-pill vip-p-avenir">' + n + ' / ' + max + '</span></div>' +
        '<p class="vip-intro" style="margin:6px 0 0">' + pl(max, 'gagnant') + ' prévu' + (max > 1 ? 's' : '') + ', ' + pl(pp, 'place') + ' chacun. FLORE envoie les invitations par e-mail : vérifie bien chaque adresse.</p><div class="cl-gagnants">';
      j.gagnants.forEach(function (g) {
        h += '<div class="cl-gagnant"><div><b>' + esc((g.prenom + ' ' + g.nom).trim()) + '</b>' + (g.email ? '<small>' + esc(g.email) + '</small>' : '') + '</div>' +
          (g.envoyee_le ? '<span class="vip-pill vip-p-fait">Invitation envoyée</span>' : '<span class="vip-pill vip-p-avenir">À envoyer par FLORE</span>' + (g.id && D.v2 ? '<button type="button" class="vip-lien" data-retirer="' + esc(g.id) + '">Retirer</button>' : '')) + '</div>';
      });
      if (n < max) {
        h += '<form class="vip-form" id="cf-gagnant" data-id="' + esc(j.id) + '" novalidate style="margin-top:4px"><div class="cl-place-vide">' + (max - n > 1 ? (max - n) + ' gagnants à saisir' : 'Encore 1 gagnant à saisir') + '</div>' +
          '<div class="vip-champs"><label>Prénom<input name="prenom" maxlength="80" required autocomplete="off"></label><label>Nom<input name="nom" maxlength="80" required autocomplete="off"></label></div>' +
          '<label>E-mail du gagnant<input name="email" type="email" maxlength="200" required autocomplete="off"></label>' +
          '<button class="vip-btn" type="submit">Ajouter ce gagnant</button><p class="vip-msg" role="status"></p></form>';
      } else h += '<p class="vip-intro" style="margin:4px 0 0">' + (e.cle === 'envoye' ? 'Toutes les invitations sont parties. Merci pour ce jeu !' : 'C\'est complet. FLORE envoie les invitations, le statut change ici.') + '</p>';
      h += '</div></div>';
    }
    return h + '</section>';
  }
  function carteDemande(d) {
    var s = ST[d.statut] || ST.nouvelle;
    return '<section class="vip-carte"><header><div><span class="vip-sur">Contenu en collab' + (d.reseau ? ' · ' + esc(RESEAUX[d.reseau] || d.reseau) : '') + '</span><h3 style="margin-top:4px">' + esc(d.description) + '</h3></div><span class="vip-pill ' + s[1] + '">' + s[0] + '</span></header>' +
      '<p class="vip-intro" style="margin:0">' + (d.date_prevue ? 'Prévu le ' + V.jour(d.date_prevue) + ' · ' : '') + 'proposé le ' + V.court(d.cree_le) + '</p>' +
      (d.reponse ? '<div class="vip-m vip-m-flore" style="margin-top:14px;max-width:100%"><div class="vip-bulle">' + esc(d.reponse) + '</div><small>FLORE</small></div>' : '') + '</section>';
  }
  function formDemande(type) {
    var opts = Object.keys(RESEAUX).map(function (k) { return '<option value="' + k + '"' + (k === D.membre.reseau_principal ? ' selected' : '') + '>' + RESEAUX[k] + '</option>'; }).join('');
    var jt = type === 'jeu_concours';
    return '<form class="vip-carte vip-form" id="cf-demande" data-type="' + type + '"><span class="vip-sur">' + (jt ? 'Des places à faire gagner' : 'FLORE identifié en collab') + '</span><h2>' + (jt ? 'Proposer ton jeu concours' : 'Proposer un contenu') + '</h2>' +
      '<label>' + (jt ? 'Comment tu imagines ton jeu ?' : 'Ton idée de contenu') + '<textarea name="description" rows="3" maxlength="1500" required placeholder="' + (jt ? 'Format, conditions de participation, date du tirage...' : 'Reel, post, story, vlog... et ce que tu veux raconter') + '"></textarea></label>' +
      '<div class="vip-champs"><label>Réseau<select name="reseau">' + opts + '</select></label><label><span>Date prévue <small>(facultatif)</small></span><input name="date" type="date" min="' + V.aujourdhui() + '" max="2027-04-30"></label></div>' +
      '<button class="vip-btn" type="submit">Envoyer ma proposition</button><p class="vip-msg" role="status"></p></form>';
  }
  function vCollab() {
    var L = (D.demandes || []).filter(function (d) { return d.type === 'collab'; });
    return '<div class="vip-deux">' + formDemande('collab') + '<div class="vip-pile">' + (L.length ? L.map(carteDemande).join('') : '<section class="vip-carte"><h3>Tes propositions</h3><p class="vip-intro" style="margin:8px 0 0">Elles apparaîtront ici avec la réponse de FLORE. Si une marque partenaire veut s\'y associer, on te le dit ici.</p></section>') + '</div></div>';
  }

  // ---------------------------------------------------------------- Infos pratiques (source : flore-festival.fr/infos-pratiques/)
  function vInfos() {
    var I = D.infos || {}, q = encodeURIComponent('Ainterexpo 25 avenue du Maréchal Juin 01000 Bourg-en-Bresse');
    var accueil = I.accueil_lieu || I.accueil_heure || I.contact_nom || I.contact_tel || I.message;
    var tel = String(I.contact_tel || '').replace(/[^0-9+]/g, '');
    return '<div class="vip-deux"><div class="vip-pile">' +
      '<section class="vip-carte vip-carte-nuit cl-infos-jour"><span class="vip-sur">Le jour J</span><b class="cl-gros">Samedi 17 avril 2027</b><span>11h à 22h · ' + esc(ADRESSE) + '</span>' +
        '<div class="cl-boutons"><a class="vip-btn" href="https://www.google.com/maps/dir/?api=1&amp;destination=' + q + '" target="_blank" rel="noopener">Itinéraire Google Maps</a><a class="vip-btn vip-btn-blanc" href="https://waze.com/ul?q=' + q + '&amp;navigate=yes" target="_blank" rel="noopener">Waze</a></div></section>' +
      '<section class="vip-carte"><span class="vip-sur">Ton arrivée</span><h2 style="margin:6px 0 10px">Accueil des créateurs</h2>' + (accueil ?
        ((I.accueil_lieu || I.accueil_heure) ? '<ul class="vip-liste">' + (I.accueil_lieu ? '<li class="vip-ligne"><span class="vip-ico">Où</span><div><b>' + esc(I.accueil_lieu) + '</b></div></li>' : '') +
          (I.accueil_heure ? '<li class="vip-ligne"><span class="vip-ico">H</span><div><b>' + esc(I.accueil_heure) + '</b></div></li>' : '') + '</ul>' : '') +
        (I.message ? '<p style="margin:12px 0 0;font-size:15px">' + esc(I.message) + '</p>' : '') +
        (I.contact_nom || I.contact_tel ? '<div class="cl-contact" style="margin-top:12px"><span class="vip-sur">Contact sur place</span><span>' + esc(I.contact_nom || '') + (tel ? (I.contact_nom ? ' · ' : '') + '<a href="tel:' + esc(tel) + '">' + esc(I.contact_tel) + '</a>' : '') + '</span></div>' : '')
        : '<p class="vip-intro" style="margin:0">Tes invitations sont à ton nom à l\'accueil. Le point de rendez-vous des créateurs et le contact sur place arrivent ici avant le festival.</p>') + '</section>' +
      '<section class="vip-carte"><span class="vip-sur">Liens utiles</span><ul class="vip-liste" style="margin-top:10px">' +
        [['billetterie', 'Billetterie', 'Pour ta communauté, avec ton code promo'], ['programme', 'Programme', 'Concerts, Causeries et animations'], ['artistes', 'Les artistes', 'Le line-up du 17 avril'], ['infos-pratiques', 'Préparer sa venue', 'Accès, accessibilité, sur place'], ['hebergement', 'Se loger', 'Hôtels et gîtes autour du site']].map(function (l) {
          return '<li><a class="vip-ligne" href="' + SITE + '/' + l[0] + '/" target="_blank" rel="noopener"><div><b>' + l[1] + '</b><small>' + l[2] + '</small></div><span aria-hidden="true">↗</span></a></li>';
        }).join('') + '</ul></section></div>' +
      '<div class="vip-pile"><section class="vip-carte"><span class="vip-sur">Venir</span><h2 style="margin:6px 0 12px">Accès</h2><ul class="cl-acces">' +
        '<li><b>Voiture</b><span>A40 / A39, sortie 7 : 50 min depuis Lyon, 1h15 depuis Genève. Parking gratuit sur place, plus de 2 000 places.</span></li>' +
        '<li><b>Train</b><span>Gare de Bourg-en-Bresse, à quelques minutes du site. Lyon en TER, Genève et Paris en TGV. <a href="https://www.sncf-connect.com/" target="_blank" rel="noopener">SNCF Connect</a></span></li>' +
        '<li><b>Bus</b><span>Réseau Rubis, lignes 2 et 6, depuis la gare ou le centre-ville. <a href="https://www.rubis.grandbourg.fr/" target="_blank" rel="noopener">Rubis</a></span></li>' +
        '<li><b>Covoiturage</b><span>Aire de covoiturage sur place. <a href="https://www.blablacar.fr/" target="_blank" rel="noopener">BlaBlaCar</a></span></li>' +
        '<li><b>Vélo</b><span>Rubis\'Vélo dans toute la ville, parking vélo à l\'entrée du site.</span></li>' +
        '<li><b>Avion</b><span>Lyon-Saint Exupéry à environ 50 min du site, Genève à environ 1h15.</span></li></ul></section>' +
      '<section class="vip-carte"><span class="vip-sur">Une question ?</span><p style="margin:8px 0 0;font-size:15px">Écris-nous à <a href="mailto:contact@flore-festival.fr" style="color:var(--marine);font-weight:600">contact@flore-festival.fr</a>, on te répond vite.</p></section></div></div>';
  }

  // ------------------------------------------------------------------ Actions
  app.addEventListener('click', async function (ev) {
    var v = ev.target.closest('[data-vue]');
    if (v) {
      vue = v.getAttribute('data-vue'); photoNouvelle = undefined; rendre(D);
      if (!v.closest('.vip-onglets')) window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    var c = ev.target.closest('[data-copier]');
    if (c) { try { await navigator.clipboard.writeText(c.getAttribute('data-copier')); c.textContent = 'Copié ✓'; } catch (e) { c.textContent = 'Sélectionne le code'; } return; }
    if (ev.target.closest('[data-suppr-reseau]')) {
      var box = document.getElementById('cl-reseaux');
      if (box.children.length > 1) ev.target.closest('.cl-reseau').remove(); else box.querySelectorAll('input').forEach(function (i) { i.value = ''; });
      majApercu(); return;
    }
    if (ev.target.id === 'cl-ajout-reseau') {
      var b2 = document.getElementById('cl-reseaux');
      if (b2.children.length >= 8) { ev.target.textContent = '8 réseaux au plus'; return; }
      b2.insertAdjacentHTML('beforeend', ligneReseau({ reseau: 'tiktok' })); b2.lastElementChild.querySelector('[name=r_lien]').focus(); return;
    }
    if (ev.target.id === 'cl-photo-retirer') { photoNouvelle = ''; majPhoto(); return; }
    var r = ev.target.closest('[data-retirer]');
    if (r) {
      if (!V.confirmer(r, 'Confirmer le retrait ?')) { V.dire('Son invitation ne partira pas.'); return; }
      r.disabled = true;
      try { await V.rpc('club_gagnant_retirer', { p_gagnant: r.getAttribute('data-retirer') }); await V.recharger(); }
      catch (e) { r.disabled = false; r.textContent = absente(e) ? 'Écris-nous pour le changer' : V.erreurTexte(e); }
    }
  });
  function majPhoto() {
    var M = D.membre, ph = photoDe(M), z = document.getElementById('cl-photo');
    if (z) z.innerHTML = ph ? '<img src="' + esc(ph) + '" alt="Ta photo">' : initiale(M);
    var lab = app.querySelector('.cl-btn-fichier'); if (lab && lab.firstChild) lab.firstChild.nodeValue = ph ? 'Changer de photo' : 'Ajouter ma photo';
    var ret = document.getElementById('cl-photo-retirer'); if (ret) ret.hidden = !ph;
    majApercu();
    var m = app.querySelector('#cf-profil .vip-msg'); if (m) { m.className = 'vip-msg'; m.textContent = 'Pense à enregistrer.'; }
  }
  app.addEventListener('input', function (ev) { if (ev.target.closest('#cf-profil')) majApercu(); });
  app.addEventListener('change', async function (ev) {
    if (ev.target.id === 'cl-fichier' && ev.target.files && ev.target.files[0]) {
      var m = app.querySelector('#cf-profil .vip-msg');
      try { photoNouvelle = await reduirePhoto(ev.target.files[0]); majPhoto(); }
      catch (e) { if (m) { m.className = 'vip-msg err'; m.textContent = e.message; } }
      ev.target.value = ''; return;
    }
    var box = ev.target.closest('.cl-puces');
    if (box && box.querySelectorAll('input:checked').length > 6) { ev.target.checked = false; }
    if (ev.target.closest('#cf-profil')) majApercu();
  });
  app.addEventListener('submit', async function (ev) {
    // Les écrans de connexion et de demande d'accès ont leurs propres formulaires (vip-commun.js, demande-acces.js) : on n'y touche pas
    if (ev.target.closest('.vip-cx')) return;
    var f = ev.target; ev.preventDefault();
    var b = f.querySelector('button[type=submit]'), m = f.querySelector('.vip-msg'), ok = '';
    if (m) { m.className = 'vip-msg'; m.textContent = ''; }
    try {
      if (f.id === 'cf-demande') {
        if (f.description.value.trim().length < 5) throw new Error('Décris ton idée en quelques mots.');
        b.disabled = true;
        await V.rpc('club_demande_envoyer', { p_type: f.getAttribute('data-type'), p_description: f.description.value, p_reseau: f.reseau.value || null, p_date: f.date.value || null });
      } else if (f.id === 'cf-gagnant') {
        if (!f.prenom.value.trim() || !f.nom.value.trim()) throw new Error('Indique le prénom et le nom.');
        if (!/^[^\s@<>]+@[^\s@<>]+\.[a-z]{2,}$/i.test(f.email.value.trim())) throw new Error('Vérifie l\'adresse e-mail : c\'est là que part l\'invitation.');
        b.disabled = true;
        var g = { p_demande: f.getAttribute('data-id'), p_prenom: f.prenom.value, p_nom: f.nom.value, p_email: f.email.value };
        try { await V.rpc('club_gagnant_ajouter', g); } catch (e) { if (!absente(e)) throw e; await V.rpc('club_gagnant', g); }
      } else if (f.id === 'cf-profil') {
        var p = lireProfil(f);
        if (D.v2 && !p.pseudo) throw new Error('Indique ton pseudo.');
        if (D.v2 && !p.reseaux.length) throw new Error('Garde au moins un réseau, avec son lien.');
        b.disabled = true;
        try { await V.rpc('club_profil_enregistrer', { p: p }); ok = 'Enregistré.'; }
        catch (e) { if (!absente(e)) throw e; await V.rpc('club_profil', { p_bio: p.bio || null, p_fiche: p.fiche }); ok = 'Présentation enregistrée.'; }
        photoNouvelle = undefined;
      } else return;
      await V.recharger();
      if (ok) { var m2 = app.querySelector('#cf-profil .vip-msg'); if (m2) { m2.className = 'vip-msg ok'; m2.textContent = ok; } }
    } catch (e) { if (b) b.disabled = false; if (m) { m.className = 'vip-msg err'; m.textContent = V.erreurTexte(e).replace(/le vôtre/, 'le tien'); } }
  });

  V.demarrer({ session: 'flore-club-session', titre: 'Club Influence', accroche: 'Ton espace Club Influence', lire: 'club_espace_lire', rendre: rendre, demo: demo, tu: true,
    texteConnexion: 'Entre l\'adresse e-mail de ta demande : tu recevras un code de connexion à 6 chiffres.',
    texteFerme: 'Ton adresse est bien connectée, mais ton espace n\'est pas encore ouvert.' });
})();
