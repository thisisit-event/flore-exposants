// FLORE 2027 · Espace bénévole (migration 20261214190000_espaces_benevole_presse)
// La candidate suit sa candidature ; acceptée, elle voit son équipe, ses postes, et échange avec FLORE.
(function () {
  'use strict';
  var V = window.VIP, esc = V.esc, app = document.getElementById('vip-app'), D = null, vue = 'accueil';
  var CRENEAUX = [['ven_installation', 'Vendredi 16 avril', 'Installation'], ['sam_matin', 'Samedi matin', 'Ouverture, jusqu\'à 13h'], ['sam_apres_midi', 'Samedi après-midi', '13h à 18h'], ['sam_soir', 'Samedi soir', 'Soirée et fermeture']];
  var MISSIONS = { installation: 'Installation', accueil: 'Accueil', information: 'Information', bars: 'Bars', coulisses: 'Coulisses', logistique: 'Logistique', proprete: 'Propreté', indifferent: 'Peu importe' };
  var ESPACES = { hall_a: 'Hall A', hall_b: 'Hall B', accueil: 'Accueil', auditorium: 'Auditorium', parvis: 'Parvis', parking: 'Parking', exterieur: 'Extérieur' };
  var JOURS = { vendredi: 'Vendredi 16 avril', samedi: 'Samedi 17 avril', dimanche: 'Dimanche 18 avril' };
  var STATUT = { candidat: ['Candidature reçue', 'Ta candidature est bien arrivée'], en_attente: ['Candidature en réflexion', 'On revient vers toi très vite'], accepte: ['Bénévole FLORE', 'Bienvenue dans l\'équipe'] };

  // ------------------------------------------------------------------ Démonstration
  var X = {
    moi: { prenom: 'Camille', nom: 'Exemple', statut: 'accepte', statut_le: '2026-12-12T10:00:00Z', depuis: '2026-12-10T10:00:00Z', creneaux: ['sam_matin', 'sam_apres_midi'], missions: ['accueil', 'bars'], taille: 'M', competences: 'Premiers secours (PSC1)', telephone: '06 00 00 00 00', ville: 'Bourg-en-Bresse' },
    equipe: { nom: 'Accueil', mission: 'Accueillir le public, scanner les billets et orienter vers les halls.', canal: 'Canal 2', responsable: 'Inès' },
    postes: [
      { nom: 'Contrôle des billets', jour: 'samedi', debut: '10:30', fin: '13:00', espace: 'accueil', lieu: 'Entrée 2', mission: 'Scanner les billets, poser les bracelets.', materiel: 'Douchette fournie', cle: true, equipe: 'Accueil' },
      { nom: 'Point information', jour: 'samedi', debut: '14:00', fin: '17:00', espace: 'hall_a', lieu: 'Près du Jardin des Saveurs', mission: 'Renseigner le public, plan et programme.', materiel: null, cle: false, equipe: 'Accueil' }],
    messages: [{ auteur: 'flore', texte: 'Bienvenue Camille ! Rendez-vous à 9h45 à l\'Entrée 2 le samedi, on te remet ton t-shirt et ta radio sur place.', cree_le: '2026-12-12T11:00:00Z' }]
  };
  if (/[?&]candidat\b/.test(location.search)) { X.moi.statut = 'candidat'; X.equipe = null; X.postes = []; X.messages = []; }
  function demo(nom, p) {
    if (nom === 'benevole_espace_lire') return JSON.parse(JSON.stringify(X));
    if (nom === 'benevole_profil') { X.moi.creneaux = p.p_creneaux; X.moi.taille = p.p_taille; X.moi.telephone = p.p_telephone; X.moi.competences = p.p_competences; return { ok: true }; }
    if (nom === 'espace_message_envoyer') { X.messages.push({ auteur: 'membre', texte: p.p_texte, cree_le: new Date().toISOString() }); return { ok: true }; }
    return null;
  }
  function libCreneau(c) { var x = CRENEAUX.filter(function (k) { return k[0] === c; })[0]; return x ? x[1] : c; }

  // ------------------------------------------------------------------ Écran
  var ONGLETS = [['accueil', 'Mon festival'], ['postes', 'Mes postes'], ['infos', 'Mes infos'], ['echanges', 'Échanges']];
  function rendre(d) {
    D = d; var M = D.moi, ok = M.statut === 'accepte', st = STATUT[M.statut] || STATUT.candidat;
    var nonLus = (D.messages || []).length && D.messages[D.messages.length - 1].auteur === 'flore' ? 1 : 0;
    document.title = M.prenom + ' · Espace bénévole FLORE';
    var h = '<section class="vip-hero"><div class="vip-hero-in">' +
      '<div class="vip-logo vip-avatar"><b>' + esc(String(M.prenom || '?').charAt(0).toUpperCase()) + '</b></div>' +
      '<div class="vip-hero-t"><span class="vip-badge">' + st[0] + '</span><h1>' + esc(M.prenom) + '</h1>' +
      '<p>' + st[1] + '. ' + (ok ? 'Ici, ton équipe, tes postes et tout ce qu\'il faut pour le jour J.' : 'Ici, tu suis ta candidature et tu peux mettre à jour tes disponibilités.') + '</p></div>' +
      '<div class="vip-j"><b>J-' + V.jMoins() + '</b><span>avant le 17 avril</span></div></div></section>';
    h += '<div class="vip-corps"><div class="vip-stats">' +
      '<div class="vip-stat vip-stat-anneau"><div style="font:800 30px/1 var(--titre);color:var(--soleil)">' + (ok ? esc(D.equipe ? D.equipe.nom : 'Bientôt') : 'En cours') + '</div><div><b style="font-size:18px;color:#fff">' + (ok ? 'ton équipe' : 'ta candidature') + '</b><span>' + (ok && D.equipe && D.equipe.canal ? 'radio ' + esc(D.equipe.canal) : 'envoyée le ' + V.court(M.depuis)) + '</span></div></div>' +
      '<div class="vip-stat"><b>' + (D.postes || []).length + '</b><span>poste' + ((D.postes || []).length > 1 ? 's' : '') + '</span></div>' +
      '<div class="vip-stat"><b>' + (M.creneaux || []).length + '</b><span>créneau' + ((M.creneaux || []).length > 1 ? 'x' : '') + ' dispo</span></div>' +
      '<div class="vip-stat"><b>' + (D.messages || []).length + '</b><span>message' + ((D.messages || []).length > 1 ? 's' : '') + '</span></div></div>';
    h += '<nav class="vip-onglets" aria-label="Sections">' + ONGLETS.filter(function (o) { return ok || o[0] !== 'postes'; }).map(function (o) {
      return '<button type="button" data-vue="' + o[0] + '"' + (vue === o[0] ? ' aria-current="page"' : '') + '>' + o[1] + (o[0] === 'echanges' && nonLus && vue !== 'echanges' ? '<i>1</i>' : '') + '</button>';
    }).join('') + '</nav>' + ({ accueil: vAccueil, postes: vPostes, infos: vInfos, echanges: vEchanges }[vue] || vAccueil)() + '</div>';
    app.innerHTML = h;
    if (vue === 'echanges') { var f = app.querySelector('.vip-fil'); if (f) f.scrollTop = f.scrollHeight; }
  }
  function vAccueil() {
    var M = D.moi, ok = M.statut === 'accepte', P = D.postes || [], E = D.equipe;
    var etapes = [{ date: (M.depuis || '').slice(0, 10), titre: 'Candidature envoyée', etat: 'fait' },
      { date: ok ? (M.statut_le || '').slice(0, 10) : '', titre: ok ? 'Bienvenue dans l\'équipe' : 'Réponse de FLORE', sous: ok ? null : 'On lit chaque candidature', etat: ok ? 'fait' : 'cours' },
      { date: '2027-03-15', titre: 'Planning et briefing', sous: ok && P.length ? P.length + ' poste' + (P.length > 1 ? 's' : '') + ' déjà prévu' + (P.length > 1 ? 's' : '') : 'Tes postes arrivent ici', etat: ok && P.length ? 'fait' : 'avenir' },
      { date: '2027-04-17', titre: 'FLORE Festival', sous: 'Ainterexpo, Bourg-en-Bresse', etat: 'final' }];
    var gauche = ok ? (E ? '<section class="vip-carte vip-carte-nuit"><span class="vip-sur">Ton équipe</span><h2 style="margin:6px 0 10px;color:#fff">' + esc(E.nom) + '</h2>' +
        (E.mission ? '<p style="color:rgba(255,255,255,.85)">' + esc(E.mission) + '</p>' : '') + '<div class="vip-liste" style="margin-top:14px">' +
        (E.responsable ? '<div class="vip-ligne" style="background:rgba(255,255,255,.08)"><span class="vip-ico vip-ico-soleil">' + esc(E.responsable.charAt(0)) + '</span><div><b style="color:#fff">' + esc(E.responsable) + '</b><small style="color:rgba(255,255,255,.7)">responsable d\'équipe</small></div></div>' : '') +
        (E.canal ? '<div class="vip-ligne" style="background:rgba(255,255,255,.08)"><span class="vip-ico vip-ico-soleil">R</span><div><b style="color:#fff">' + esc(E.canal) + '</b><small style="color:rgba(255,255,255,.7)">canal radio du jour J</small></div></div>' : '') +
        '</div></section>' : '<section class="vip-carte vip-carte-nuit"><span class="vip-sur">Ton équipe</span><h2 style="margin:6px 0;color:#fff">Bientôt</h2><p style="color:rgba(255,255,255,.85)">On compose les équipes : la tienne apparaîtra ici.</p></section>') +
        (P.length ? '<section class="vip-billet"><div><span class="vip-sur" style="color:var(--encre)">Ton premier poste · ' + esc(JOURS[P[0].jour] || P[0].jour) + '</span><h3>' + esc(P[0].nom) + '</h3><p>' + esc(P[0].debut) + ' à ' + esc(P[0].fin) + (P[0].lieu ? ' · ' + esc(P[0].lieu) : '') + '</p></div><div class="vip-billet-n"><b style="font-size:24px">' + esc(P[0].debut.replace(':', 'h')) + '</b><span>début</span></div></section>' : '')
      : '<section class="vip-billet"><div><span class="vip-sur" style="color:var(--encre)">Candidature bénévole</span><h3>Merci ' + esc(M.prenom) + ' !</h3><p>On lit chaque candidature avec attention. La réponse arrive ici dès qu\'on a composé les équipes.</p></div><div class="vip-billet-n"><b>✓</b><span>reçue</span></div></section>' +
        '<section class="vip-carte"><span class="vip-sur">Tes disponibilités</span><h3 style="margin:6px 0 12px">' + ((M.creneaux || []).length ? (M.creneaux || []).map(libCreneau).join(', ') : 'Pas encore indiquées') + '</h3><button type="button" class="vip-btn vip-btn-blanc" data-vue="infos">Mettre à jour</button></section>';
    return '<div class="vip-deux"><div class="vip-pile">' + gauche + '</div><section class="vip-carte"><header><div><span class="vip-sur">Jusqu\'au 17 avril</span><h2>Ton parcours</h2></div></header>' + V.frise(etapes.filter(function (e) { return e.date; })) + '</section></div>';
  }
  function vPostes() {
    var P = D.postes || [];
    if (!P.length) return '<section class="vip-carte"><h2>Tes postes</h2><p class="vip-intro" style="margin-top:8px">Ton planning arrive ici dès qu\'il est prêt. Tu n\'as rien à faire.</p></section>';
    var j = null, h = '';
    P.forEach(function (p) {
      if (p.jour !== j) { if (j) h += '</div></section>'; j = p.jour; h += '<section class="vip-carte"><span class="vip-sur">' + esc(JOURS[p.jour] || p.jour) + '</span><div class="vip-liste" style="margin-top:12px">'; }
      h += '<div class="vip-ligne"><span class="vip-ico' + (p.cle ? ' vip-ico-soleil' : '') + '" style="width:auto;padding:0 10px;font-size:13px">' + esc(p.debut.replace(':', 'h')) + '</span><div><b>' + esc(p.nom) + (p.cle ? ' <span class="vip-pill vip-p-cours" style="margin-left:6px">Poste clé</span>' : '') + '</b><small>' + esc(p.debut) + ' à ' + esc(p.fin) + ' · ' + esc([ESPACES[p.espace], p.lieu].filter(Boolean).join(', ') || 'Lieu précisé au briefing') + '</small>' +
        (p.mission ? '<small style="display:block;margin-top:4px;color:var(--encre)">' + esc(p.mission) + '</small>' : '') + (p.materiel ? '<small style="display:block">Matériel : ' + esc(p.materiel) + '</small>' : '') + '</div></div>';
    });
    return h + '</div></section>';
  }
  function vInfos() {
    var M = D.moi;
    return '<div class="vip-deux"><form class="vip-carte vip-form" id="bf-infos"><span class="vip-sur">Tu peux changer à tout moment</span><h2>Mes disponibilités</h2>' +
      '<div class="vip-liste">' + CRENEAUX.map(function (c) {
        return '<label class="vip-case"><input type="checkbox" name="creneau" value="' + c[0] + '"' + ((M.creneaux || []).indexOf(c[0]) >= 0 ? ' checked' : '') + '><span><b>' + c[1] + '</b> · ' + c[2] + '</span></label>';
      }).join('') + '</div>' +
      '<div class="vip-champs"><label>Taille de t-shirt<select name="taille"><option value="">Je ne sais pas</option>' + ['XS', 'S', 'M', 'L', 'XL', 'XXL'].map(function (t) { return '<option' + (M.taille === t ? ' selected' : '') + '>' + t + '</option>'; }).join('') + '</select></label>' +
      '<label>Téléphone<input name="telephone" type="tel" maxlength="30" value="' + esc(M.telephone || '') + '"></label></div>' +
      '<label><span>Compétences utiles <small>(secourisme, langues, permis...)</small></span><textarea name="competences" rows="2" maxlength="500">' + esc(M.competences || '') + '</textarea></label>' +
      '<button class="vip-btn" type="submit">Enregistrer</button><p class="vip-msg" role="status"></p></form>' +
      '<section class="vip-carte"><span class="vip-sur">Ce que FLORE sait de toi</span><h3 style="margin:6px 0 14px">' + esc(M.prenom + ' ' + (M.nom || '')) + '</h3><ul class="vip-liste">' +
      '<li class="vip-ligne"><span class="vip-ico">V</span><div><b>' + esc(M.ville || 'Ville non indiquée') + '</b><small>ville</small></div></li>' +
      '<li class="vip-ligne"><span class="vip-ico">M</span><div><b>' + esc((M.missions || []).map(function (m) { return MISSIONS[m] || m; }).join(', ') || 'Aucune préférence') + '</b><small>missions souhaitées</small></div></li></ul>' +
      '<p class="vip-intro" style="margin:14px 0 0">Autre changement, ou un empêchement ? Écris-nous dans Échanges.</p></section></div>';
  }
  function vEchanges() { return V.fil(D.messages, { id: 'bf-msg', moi: 'Toi', intro: 'Une question sur ton poste, un horaire, un empêchement : écris-nous ici, on te répond vite.', placeholder: 'Ton message à l\'équipe FLORE' }); }

  // ------------------------------------------------------------------ Actions
  app.addEventListener('click', function (ev) {
    var v = ev.target.closest('[data-vue]');
    if (v) { vue = v.getAttribute('data-vue'); rendre(D); var o = app.querySelector('.vip-onglets'); if (o) window.scrollTo({ top: o.getBoundingClientRect().top + window.scrollY - 12, behavior: 'smooth' }); }
  });
  app.addEventListener('submit', async function (ev) {
    var f = ev.target; ev.preventDefault();
    var b = f.querySelector('button[type=submit]'), m = f.parentNode.querySelector('.vip-msg') || f.querySelector('.vip-msg');
    b.disabled = true;
    try {
      if (f.id === 'bf-msg') await V.rpc('espace_message_envoyer', { p_espace: 'benevole', p_texte: f.texte.value });
      else if (f.id === 'bf-infos') await V.rpc('benevole_profil', { p_creneaux: Array.prototype.map.call(f.querySelectorAll('[name=creneau]:checked'), function (x) { return x.value; }), p_taille: f.taille.value || null, p_telephone: f.telephone.value || null, p_competences: f.competences.value || null });
      await V.recharger();
      var ok = app.querySelector('#bf-infos .vip-msg'); if (ok && f.id === 'bf-infos') { ok.className = 'vip-msg ok'; ok.textContent = 'Enregistré.'; }
    } catch (e) { b.disabled = false; if (m) { m.className = 'vip-msg err'; m.textContent = V.erreurTexte(e); } }
  });

  V.demarrer({ session: 'flore-benevole-session', titre: 'Espace bénévole', accroche: 'Ton espace bénévole', lire: 'benevole_espace_lire', rendre: rendre, demo: demo,
    texteConnexion: 'Entre l\'adresse e-mail de ta candidature (une fois acceptée dans l\'équipe) : tu recevras un code de connexion à 6 chiffres.',
    texteFerme: 'Ton adresse est bien connectée, mais ton espace bénévole n\'est pas encore ouvert.' });
})();
