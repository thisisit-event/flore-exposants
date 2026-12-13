// FLORE 2027 · Espace membre du Club Influence (migration 20261214170000_espace_club)
// Invitations (elle + 1) créées d'office, jeu concours et collabs sur demande, gagnant saisi ici, code promo, fiche publique à double accord.
(function () {
  'use strict';
  var V = window.VIP, esc = V.esc, app = document.getElementById('vip-app'), D = null, vue = 'accueil';
  var RESEAUX = { instagram: 'Instagram', tiktok: 'TikTok', youtube: 'YouTube', facebook: 'Facebook', pinterest: 'Pinterest', blog: 'Blog', linkedin: 'LinkedIn', twitch: 'Twitch', autre: 'Autre' };
  var ST = { nouvelle: ['En attente de réponse', 'vip-p-avenir'], acceptee: ['Acceptée', 'vip-p-fait'], refusee: ['Pas cette fois', 'vip-p-non'] };

  // ------------------------------------------------------------------ Démonstration
  var X = {
    membre: { prenom: 'Léa', nom: 'Exemple', pseudo: 'lea.sansgluten', ville: 'Lyon', reseau_principal: 'instagram', abonnes_max: 18400, membre_depuis: '2026-12-12T10:00:00Z',
      reseaux: [{ reseau: 'instagram', lien: 'https://www.instagram.com/lea.sansgluten', abonnes: 18400 }, { reseau: 'tiktok', lien: 'https://www.tiktok.com/@lea.sansgluten', abonnes: 6200 }],
      code_promo: 'LEA-FLORE', bio: '', fiche_membre: false, fiche_flore: true },
    invitation: { places: 2, confirme: true },
    demandes: [{ id: 'q1', type: 'collab', description: 'Un reel « ma journée au festival » avec FLORE identifié en collab.', reseau: 'instagram', date_prevue: '2027-03-20', statut: 'acceptee', reponse: 'Avec plaisir ! On partage en collab dès que c\'est en ligne.', cree_le: '2026-12-12T12:00:00Z' }]
  };
  function demo(nom, p) {
    if (nom === 'club_espace_lire') return JSON.parse(JSON.stringify(X));
    if (nom === 'club_demande_envoyer') {
      if (p.p_type === 'jeu_concours' && X.demandes.some(function (d) { return d.type === 'jeu_concours' && d.statut !== 'refusee'; })) throw new Error('Un jeu concours par membre : le vôtre est déjà demandé.');
      X.demandes.unshift({ id: 'q' + Date.now(), type: p.p_type, description: p.p_description, reseau: p.p_reseau, date_prevue: p.p_date, statut: p.p_type === 'jeu_concours' ? 'acceptee' : 'nouvelle', reponse: p.p_type === 'jeu_concours' ? 'Validé, lance-le quand tu veux !' : null, cree_le: new Date().toISOString() }); return { ok: true };
    }
    if (nom === 'club_gagnant') { X.demandes.forEach(function (d) { if (d.id === p.p_demande) d.gagnant = p.p_prenom + ' ' + p.p_nom; }); return { ok: true }; }
    if (nom === 'club_profil') { X.membre.bio = p.p_bio; X.membre.fiche_membre = p.p_fiche; return { ok: true }; }
    return null;
  }
  function total(m) { return (m.reseaux || []).reduce(function (a, r) { return a + (Number(r.abonnes) || 0); }, 0); }
  function jeu() { return (D.demandes || []).filter(function (d) { return d.type === 'jeu_concours'; })[0] || null; }

  // ------------------------------------------------------------------ Écran
  var ONGLETS = [['accueil', 'Mon club'], ['jeu', 'Jeu concours'], ['collab', 'Collabs'], ['fiche', 'Ma fiche sur le site']];
  function rendre(d) {
    D = d; var M = D.membre, j = jeu(), fiche = M.fiche_membre && M.fiche_flore;
    document.title = '@' + M.pseudo + ' · Club Influence FLORE';
    var h = '<section class="vip-hero"><div class="vip-hero-in">' +
      '<div class="vip-logo vip-avatar"><b>' + esc(String(M.prenom || '?').charAt(0).toUpperCase()) + '</b></div>' +
      '<div class="vip-hero-t"><span class="vip-badge">Membre du Club Influence</span><h1>@' + esc(M.pseudo) + '</h1>' +
      '<p>Bienvenue ' + esc(M.prenom) + ' ! Ici, tout ce qu\'il te faut pour vivre et raconter FLORE.</p></div>' +
      '<div class="vip-j"><b>J-' + V.jMoins() + '</b><span>avant le 17 avril</span></div></div></section>';
    h += '<div class="vip-corps"><div class="vip-stats">' +
      '<div class="vip-stat vip-stat-anneau"><div style="font:800 34px/1 var(--titre);color:var(--soleil)">' + V.nombre(total(M)) + '</div><div><b style="font-size:18px;color:#fff">abonnés</b><span>sur ' + (M.reseaux || []).length + ' réseau' + ((M.reseaux || []).length > 1 ? 'x' : '') + '</span></div></div>' +
      '<div class="vip-stat"><b>' + (D.invitation ? D.invitation.places : 2) + '</b><span>invitations</span></div>' +
      '<div class="vip-stat"><b>' + (M.code_promo ? 'Prêt' : 'Bientôt') + '</b><span>code promo</span></div>' +
      '<div class="vip-stat"><b>' + (fiche ? 'En ligne' : M.fiche_membre ? 'En cours' : 'À faire') + '</b><span>fiche sur le site</span></div></div>';
    h += '<nav class="vip-onglets" aria-label="Sections">' + ONGLETS.map(function (o) {
      var n = o[0] === 'jeu' && j && j.statut === 'acceptee' && !j.gagnant ? 1 : 0;
      return '<button type="button" data-vue="' + o[0] + '"' + (vue === o[0] ? ' aria-current="page"' : '') + '>' + o[1] + (n ? '<i>' + n + '</i>' : '') + '</button>';
    }).join('') + '</nav>' + ({ accueil: vAccueil, jeu: vJeu, collab: vCollab, fiche: vFiche }[vue])() + '</div>';
    app.innerHTML = h;
  }
  function vAccueil() {
    var M = D.membre, j = jeu(), etapes = [{ date: (M.membre_depuis || '').slice(0, 10), titre: 'Bienvenue dans le Club Influence', etat: 'fait' }];
    (D.demandes || []).forEach(function (d) {
      etapes.push({ date: (d.date_prevue || d.cree_le || '').slice(0, 10), titre: (d.type === 'jeu_concours' ? 'Ton jeu concours' : 'Contenu en collab'), sous: (ST[d.statut] || ST.nouvelle)[0], etat: d.statut === 'acceptee' ? 'fait' : 'avenir' });
    });
    etapes.push({ date: '2027-04-17', titre: 'FLORE Festival, toi + 1', sous: 'Ainterexpo, Bourg-en-Bresse · 11h à 22h', etat: 'final' });
    return '<div class="vip-deux"><div class="vip-pile">' +
      '<section class="vip-billet"><div><span class="vip-sur" style="color:var(--encre)">Samedi 17 avril 2027 · 11h à 22h</span><h3>Tes invitations sont prêtes</h3><p>Toi et la personne de ton choix, sur la liste de l\'accueil à ton nom. Rien à faire.</p></div><div class="vip-billet-n"><b>2</b><span>places</span></div></section>' +
      '<section class="vip-carte vip-carte-nuit"><span class="vip-sur">Ton code promo</span>' + (M.code_promo ?
        '<div class="vip-code" style="margin:12px 0"><b>' + esc(M.code_promo) + '</b><button type="button" class="vip-btn vip-btn-soleil" data-copier="' + esc(M.code_promo) + '">Copier</button></div><p style="color:rgba(255,255,255,.85)">À partager avec ta communauté pour la billetterie, sur <b>flore-festival.fr</b>.</p>' :
        '<h3 style="margin:8px 0 6px">Il arrive très vite</h3><p style="color:rgba(255,255,255,.85)">FLORE le crée pour toi : il apparaîtra ici, prêt à partager.</p>') + '</section>' +
      '<section class="vip-carte"><span class="vip-sur">Ce que tu peux nous proposer</span><h2 style="margin:6px 0 14px">Faisons des choses ensemble</h2><div class="vip-liste">' +
        '<div class="vip-ligne"><span class="vip-ico vip-ico-soleil">2</span><div><b>Un jeu concours</b><small>' + (j ? (ST[j.statut] || ST.nouvelle)[0] : '2 places à faire gagner à ta communauté') + '</small></div><button type="button" class="vip-btn vip-btn-blanc" data-vue="jeu">' + (j ? 'Voir' : 'Proposer') + '</button></div>' +
        '<div class="vip-ligne"><span class="vip-ico">♥</span><div><b>Un contenu en collab</b><small>Reel, post, story : FLORE identifié en collab</small></div><button type="button" class="vip-btn vip-btn-blanc" data-vue="collab">Proposer</button></div>' +
      '</div></section></div>' +
      '<section class="vip-carte"><header><div><span class="vip-sur">Jusqu\'au 17 avril</span><h2>Ton parcours</h2></div></header>' + V.frise(etapes.filter(function (e) { return e.date; })) + '</section></div>';
  }
  function carteDemande(d) {
    var s = ST[d.statut] || ST.nouvelle;
    var h = '<section class="vip-carte"><header><div><span class="vip-sur">' + (d.type === 'jeu_concours' ? 'Jeu concours' : 'Contenu en collab') + (d.reseau ? ' · ' + esc(RESEAUX[d.reseau] || d.reseau) : '') + '</span><h3 style="margin-top:4px">' + esc(d.description) + '</h3></div><span class="vip-pill ' + s[1] + '">' + s[0] + '</span></header>' +
      '<p class="vip-intro" style="margin:0">' + (d.date_prevue ? 'Prévu le ' + V.jour(d.date_prevue) + ' · ' : '') + 'demandé le ' + V.court(d.cree_le) + '</p>';
    if (d.reponse) h += '<div class="vip-m vip-m-flore" style="margin-top:14px;max-width:100%"><div class="vip-bulle">' + esc(d.reponse) + '</div><small>FLORE</small></div>';
    if (d.type === 'jeu_concours' && d.statut === 'acceptee') {
      h += d.gagnant ? '<div class="vip-billet" style="margin-top:16px"><div><span class="vip-sur" style="color:var(--encre)">Gagnant</span><h3>' + esc(d.gagnant) + '</h3><p>FLORE lui envoie ses 2 invitations par e-mail. Merci pour ce jeu !</p></div><div class="vip-billet-n"><b>2</b><span>places</span></div></div>' :
        '<form class="vip-form" id="cf-gagnant" data-id="' + esc(d.id) + '" style="margin-top:16px;padding-top:16px;border-top:1px solid var(--ligne)"><h3>Le tirage est fait ? Indique ton gagnant</h3><p class="vip-intro" style="margin:0">FLORE lui envoie directement ses 2 invitations.</p>' +
        '<div class="vip-champs"><label>Prénom<input name="prenom" maxlength="80" required></label><label>Nom<input name="nom" maxlength="80" required></label></div><label>E-mail du gagnant<input name="email" type="email" maxlength="300" required></label>' +
        '<button class="vip-btn" type="submit">Envoyer le gagnant</button><p class="vip-msg" role="status"></p></form>';
    }
    return h + '</section>';
  }
  function formDemande(type) {
    var opts = Object.keys(RESEAUX).map(function (k) { return '<option value="' + k + '"' + (k === D.membre.reseau_principal ? ' selected' : '') + '>' + RESEAUX[k] + '</option>'; }).join('');
    return '<form class="vip-carte vip-form" id="cf-demande" data-type="' + type + '"><span class="vip-sur">' + (type === 'jeu_concours' ? '2 places à faire gagner' : 'FLORE identifié en collab') + '</span><h2>' + (type === 'jeu_concours' ? 'Proposer ton jeu concours' : 'Proposer un contenu') + '</h2>' +
      '<label>' + (type === 'jeu_concours' ? 'Comment tu imagines ton jeu ?' : 'Ton idée de contenu') + '<textarea name="description" rows="3" maxlength="1500" required placeholder="' + (type === 'jeu_concours' ? 'Format, conditions de participation, date du tirage...' : 'Reel, post, story, vlog... et ce que tu veux raconter') + '"></textarea></label>' +
      '<div class="vip-champs"><label>Réseau<select name="reseau">' + opts + '</select></label><label><span>Date prévue <small>(facultatif)</small></span><input name="date" type="date" min="' + V.aujourdhui() + '" max="2027-04-30"></label></div>' +
      '<button class="vip-btn" type="submit">Envoyer ma proposition</button><p class="vip-msg" role="status"></p></form>';
  }
  function vJeu() {
    var j = jeu();
    if (j && j.statut !== 'refusee') return carteDemande(j);
    return (j ? carteDemande(j) + '<div style="height:18px"></div>' : '') + '<div class="vip-deux">' + formDemande('jeu_concours') +
      '<section class="vip-carte vip-carte-nuit"><span class="vip-sur">Comment ça marche</span><ol style="margin:12px 0 0;padding-left:20px;display:grid;gap:10px"><li>Tu nous proposes ton jeu concours.</li><li>On te répond ici, en général très vite.</li><li>Tu fais ton tirage et tu indiques ici le gagnant.</li><li>FLORE lui envoie ses 2 invitations.</li></ol></section></div>';
  }
  function vCollab() {
    var L = (D.demandes || []).filter(function (d) { return d.type === 'collab'; });
    return '<div class="vip-deux">' + formDemande('collab') + '<div class="vip-pile">' + (L.length ? L.map(carteDemande).join('') : '<section class="vip-carte"><h3>Tes propositions</h3><p class="vip-intro" style="margin-top:8px">Elles apparaîtront ici avec notre réponse. On dit oui la plupart du temps !</p></section>') + '</div></div>';
  }
  function vFiche() {
    var M = D.membre, etat = M.fiche_membre && M.fiche_flore ? ['En ligne sur le site', 'vip-p-fait'] : M.fiche_membre ? ['En attente de validation par FLORE', 'vip-p-cours'] : ['Pas encore activée', 'vip-p-avenir'];
    return '<div class="vip-deux"><form class="vip-carte vip-form" id="cf-fiche"><header><div><span class="vip-sur">Page Club Influence de flore-festival.fr</span><h2>Ta fiche sur le site</h2></div><span class="vip-pill ' + etat[1] + '">' + etat[0] + '</span></header>' +
      '<p class="vip-intro" style="margin:0">Ton pseudo, ta présentation et un lien vers ton compte, pour que le public du festival te découvre. Elle n\'apparaît que si tu le veux et que FLORE l\'a validée.</p>' +
      '<label><span>Ta présentation en une ou deux phrases <small>(600 caractères au plus)</small></span><textarea name="bio" rows="3" maxlength="600" placeholder="Ce que tu partages, ton lien avec le sans gluten ou le sans lactose...">' + esc(M.bio || '') + '</textarea></label>' +
      '<label class="vip-case"><input type="checkbox" name="fiche"' + (M.fiche_membre ? ' checked' : '') + '><span>Je veux ma fiche sur le site de FLORE</span></label>' +
      '<button class="vip-btn" type="submit">Enregistrer</button><p class="vip-msg" role="status"></p></form>' +
      '<section class="vip-carte"><span class="vip-sur">Tes réseaux</span><h3 style="margin:6px 0 14px">Ce que FLORE connaît de toi</h3><ul class="vip-liste">' + (M.reseaux || []).map(function (r) {
        return '<li class="vip-ligne"><span class="vip-ico">' + esc((RESEAUX[r.reseau] || r.reseau).slice(0, 2).toUpperCase()) + '</span><div><b>' + esc(RESEAUX[r.reseau] || r.reseau) + '</b><small><a href="' + esc(r.lien) + '" target="_blank" rel="noopener">' + esc(String(r.lien).replace(/^https:\/\/(www\.)?/, '')) + '</a></small></div><span class="vip-pill vip-p-avenir">' + V.nombre(r.abonnes) + '</span></li>';
      }).join('') + '</ul><p class="vip-intro" style="margin:14px 0 0">Un changement ? Écris-nous à <a href="mailto:contact@flore-festival.fr">contact@flore-festival.fr</a>.</p></section></div>';
  }

  // ------------------------------------------------------------------ Actions
  app.addEventListener('click', async function (ev) {
    var v = ev.target.closest('[data-vue]');
    if (v) { vue = v.getAttribute('data-vue'); rendre(D); var o = app.querySelector('.vip-onglets'); if (o) window.scrollTo({ top: o.getBoundingClientRect().top + window.scrollY - 12, behavior: 'smooth' }); return; }
    var c = ev.target.closest('[data-copier]');
    if (c) { try { await navigator.clipboard.writeText(c.getAttribute('data-copier')); c.textContent = 'Copié ✓'; } catch (e) { c.textContent = 'Sélectionne le code'; } }
  });
  app.addEventListener('submit', async function (ev) {
    // Les écrans de connexion et de demande d'accès ont leurs propres formulaires (vip-commun.js, demande-acces.js) : on n'y touche pas
    if (ev.target.closest('.vip-cx')) return;
    var f = ev.target; ev.preventDefault();
    var b = f.querySelector('button[type=submit]'), m = f.querySelector('.vip-msg');
    b.disabled = true; if (m) { m.className = 'vip-msg'; m.textContent = ''; }
    try {
      if (f.id === 'cf-demande') await V.rpc('club_demande_envoyer', { p_type: f.getAttribute('data-type'), p_description: f.description.value, p_reseau: f.reseau.value || null, p_date: f.date.value || null });
      else if (f.id === 'cf-gagnant') await V.rpc('club_gagnant', { p_demande: f.getAttribute('data-id'), p_prenom: f.prenom.value, p_nom: f.nom.value, p_email: f.email.value });
      else if (f.id === 'cf-fiche') await V.rpc('club_profil', { p_bio: f.bio.value || null, p_fiche: f.fiche.checked });
      await V.recharger();
      var m2 = app.querySelector('#cf-fiche .vip-msg'); if (m2 && f.id === 'cf-fiche') { m2.className = 'vip-msg ok'; m2.textContent = 'Enregistré.'; }
    } catch (e) { b.disabled = false; if (m) { m.className = 'vip-msg err'; m.textContent = V.erreurTexte(e).replace(/le vôtre/, 'le tien'); } }
  });

  V.demarrer({ session: 'flore-club-session', titre: 'Club Influence', accroche: 'Ton espace Club Influence', lire: 'club_espace_lire', rendre: rendre, demo: demo, tu: true,
    candidature: { texte: 'Pas encore membre ?', bouton: 'Candidate au Club Influence', lien: 'https://flore-festival.fr/club-influence/' },
    texteConnexion: 'Entre l\'adresse e-mail de ta candidature : tu recevras un code de connexion à 6 chiffres.',
    texteFerme: 'Ton adresse est bien connectée, mais ton espace n\'est pas encore ouvert.' });
})();
