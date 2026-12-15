// FLORE 2027 · Espace presse (migration 20261214190000_espaces_benevole_presse)
// Le journaliste suit ses demandes (accréditation, interview, question, visuels), en fait de nouvelles, échange avec FLORE.
(function () {
  'use strict';
  var V = window.VIP, esc = V.esc, app = document.getElementById('vip-app'), D = null, vue = 'accueil';
  var OBJETS = { accreditation: 'Accréditation', interview: 'Interview', question: 'Question', visuels: 'Visuels HD' };
  var ST = { nouvelle: ['En cours de traitement', 'vip-p-avenir'], acceptee: ['Acceptée', 'vip-p-fait'], traitee: ['Traitée', 'vip-p-fait'], refusee: ['Non retenue', 'vip-p-non'] };
  var FONCTIONS = { journaliste: 'Journaliste', redaction_chef: 'Rédaction en chef', photographe: 'Photographe', cadreur: 'Cadreur ou vidéaste', animateur: 'Animation', createur: 'Création de contenu', pigiste: 'Pigiste', autre: 'Presse' };
  var LOGO = 'https://enjoylife.b-cdn.net/Flore/FLORE-FESTIVAL-LOGO.svg', DOSSIER = 'https://flore-festival.fr/dossier/';

  // ------------------------------------------------------------------ Démonstration
  var X = {
    moi: { prenom: 'Jade', nom: 'Exemple', media: 'Le Journal Exemple', type_media: 'presse_ecrite', fonction: 'journaliste', depuis: '2026-12-11T10:00:00Z' },
    demandes: [
      { id: 'd2', objets: ['interview'], sujet: 'Portrait de l\'équipe fondatrice pour le numéro de mars.', interview_avec: 'L\'équipe fondatrice', echeance: '2027-02-20', accompagnants: 0, statut: 'nouvelle', cree_le: '2026-12-13T09:00:00Z' },
      { id: 'd1', objets: ['accreditation', 'visuels'], sujet: 'Reportage le jour du festival.', interview_avec: null, echeance: null, accompagnants: 1, statut: 'acceptee', statut_le: '2026-12-12T15:00:00Z', places: 2, cree_le: '2026-12-11T10:00:00Z' }],
    // Kit comme en vrai au 15/12 (logo et dossier ajoutés d'office) : la démo montre ce que verra un journaliste
    kit: [],
    messages: [{ auteur: 'membre', texte: 'Bonjour, pourrons-nous photographier les stands avant l\'ouverture ?', cree_le: '2026-12-12T10:00:00Z', lu: true }, { auteur: 'flore', texte: 'Bonjour Jade, oui : rendez-vous à 10h15 à l\'accueil, on vous fait faire le tour avant l\'ouverture.', cree_le: '2026-12-12T16:00:00Z' }]
  };
  function demo(nom, p) {
    if (nom === 'presse_espace_lire') { var x = JSON.parse(JSON.stringify(X)); if (/[?&]nouveau\b/.test(location.search)) { x.demandes = []; x.messages = []; } return x; }
    if (nom === 'presse_espace_demander') { X.demandes.unshift({ id: 'n' + Date.now(), objets: p.p_objets, sujet: p.p_sujet, interview_avec: p.p_interview_avec, echeance: p.p_echeance, accompagnants: p.p_accompagnants, statut: 'nouvelle', cree_le: new Date().toISOString() }); return { ok: true }; }
    if (nom === 'espace_message_envoyer') { X.messages.push({ auteur: 'membre', texte: p.p_texte, cree_le: new Date().toISOString() }); return { ok: true }; }
    return null;
  }
  function accreditation() { return (D.demandes || []).filter(function (d) { return d.places; })[0] || null; }

  // ------------------------------------------------------------------ Écran
  var ONGLETS = [['accueil', 'Mes demandes'], ['ressources', 'Kit presse'], ['nouvelle', 'Nouvelle demande'], ['echanges', 'Échanges']];
  var CAT = [['communique', 'Communiqués', 'C'], ['photos', 'Photos HD', 'P'], ['logos', 'Logos', 'L'], ['dossier', 'Dossier de présentation', 'D'], ['chiffres', 'Chiffres clés', '#'], ['autre', 'Autres documents', '+']];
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
  // Ce qui n'est pas encore en ligne s'affiche « À venir » : le journaliste sait ce qui arrive (15/12/2026)
  var A_VENIR = [['communique', 'Communiqué de presse', 'Le prochain communiqué de FLORE 2027'], ['photos', 'Photos HD', 'Ambiance, lieu et équipe, libres de droits pour la presse'],
    ['affiche', 'Affiche officielle 2027', 'En haute définition, pour illustrer vos articles'], ['chiffres', 'Chiffres clés', 'Billets, exposants, communauté : les chiffres à jour']];
  function aVenir() {
    var K = kit();
    return A_VENIR.filter(function (x) { return !K.some(function (k) { return k.categorie === x[0]; }); });
  }
  function ligneAVenir(x) {
    return '<div class="vip-ligne" style="opacity:.6"><span class="vip-ico">…</span><div><b>' + esc(x[1]) + '</b><small>' + esc(x[2]) + '</small></div><span class="vip-pill">À venir</span></div>';
  }
  function lienKit(k) { return /^https:\/\//.test(k.url) ? k.url : '#'; }
  function ligneKit(k, i) {
    var c = CAT.find(function (x) { return x[0] === k.categorie; }) || CAT[5];
    return '<a class="vip-ligne" href="' + esc(lienKit(k)) + '" target="_blank" rel="noopener"><span class="vip-ico' + (i % 2 ? ' vip-ico-soleil' : '') + '">' + c[2] + '</span><div><b>' + esc(k.titre) + '</b><small>' + esc([k.format, k.description].filter(Boolean).join(' · ')) + '</small></div></a>';
  }
  function rendre(d) {
    D = d; var M = D.moi, A = accreditation(), L = D.demandes || [];
    var enCours = L.filter(function (x) { return x.statut === 'nouvelle'; }).length, nonLu = (D.messages || []).length && D.messages[D.messages.length - 1].auteur === 'flore';
    document.title = M.media + ' · Espace presse FLORE';
    var h = '<section class="vip-hero"><div class="vip-hero-in">' +
      '<div class="vip-logo vip-avatar"><b>' + esc(String(M.media || '?').charAt(0).toUpperCase()) + '</b></div>' +
      '<div class="vip-hero-t"><span class="vip-badge">Espace presse · ' + esc(FONCTIONS[M.fonction] || 'Presse') + '</span><h1>' + esc(M.media) + '</h1>' +
      '<p>Bonjour ' + esc(M.prenom) + '. Vos demandes, votre accréditation et nos ressources, au même endroit.</p></div>' +
      '<div class="vip-j"><b>J-' + V.jMoins() + '</b><span>avant le 17 avril</span></div></div></section>';
    h += '<div class="vip-corps"><div class="vip-stats">' +
      '<div class="vip-stat vip-stat-anneau"><div style="font:800 34px/1 var(--titre);color:var(--soleil)">' + (A ? A.places : '–') + '</div><div><b style="font-size:18px;color:#fff">' + (A ? (A.places > 1 ? 'places accréditées' : 'place accréditée') : 'accréditation') + '</b><span>' + (A ? 'pour le 17 avril' : 'pas encore demandée') + '</span></div></div>' +
      '<div class="vip-stat"><b>' + L.length + '</b><span>demande' + (L.length > 1 ? 's' : '') + '</span></div>' +
      '<div class="vip-stat"><b>' + enCours + '</b><span>en cours</span></div>' +
      '<div class="vip-stat"><b>' + (D.messages || []).length + '</b><span>message' + ((D.messages || []).length > 1 ? 's' : '') + '</span></div></div>';
    h += '<nav class="vip-onglets" aria-label="Sections">' + ONGLETS.map(function (o) {
      return '<button type="button" data-vue="' + o[0] + '"' + (vue === o[0] ? ' aria-current="page"' : '') + '>' + o[1] + (o[0] === 'echanges' && nonLu && vue !== 'echanges' ? '<i>1</i>' : '') + '</button>';
    }).join('') + '</nav>' + ({ accueil: vAccueil, nouvelle: vNouvelle, ressources: vRessources, echanges: vEchanges }[vue])() + '</div>';
    app.innerHTML = h;
    if (vue === 'echanges') { var f = app.querySelector('.vip-fil'); if (f) f.scrollTop = f.scrollHeight; }
  }
  function carte(d) {
    var s = ST[d.statut] || ST.nouvelle;
    return '<section class="vip-carte"><header><div><span class="vip-sur">' + d.objets.map(function (o) { return OBJETS[o] || o; }).join(' · ') + '</span><h3 style="margin-top:4px">' + esc(d.sujet) + '</h3></div><span class="vip-pill ' + s[1] + '">' + s[0] + '</span></header>' +
      '<p class="vip-intro" style="margin:0">' + [d.interview_avec ? 'Interview : ' + esc(d.interview_avec) : '', d.echeance ? 'Pour le ' + V.jour(d.echeance) : '', d.accompagnants ? d.accompagnants + ' accompagnant' + (d.accompagnants > 1 ? 's' : '') : '', 'envoyée le ' + V.court(d.cree_le)].filter(Boolean).join(' · ') + '</p>' +
      (d.places ? '<div class="vip-billet" style="margin-top:14px"><div><span class="vip-sur" style="color:var(--encre)">Samedi 17 avril 2027 · Ainterexpo</span><h3>Accréditation confirmée</h3><p>Votre nom est sur la liste de l\'accueil. Présentez-vous avec une pièce d\'identité.</p></div><div class="vip-billet-n"><b>' + d.places + '</b><span>place' + (d.places > 1 ? 's' : '') + '</span></div></div>' : '') + '</section>';
  }
  function vAccueil() {
    var L = D.demandes || [];
    return '<div class="vip-deux"><div class="vip-pile">' + (L.length ? L.map(carte).join('') : '<section class="vip-carte"><span class="vip-sur">Bienvenue</span><h3 style="margin:6px 0 8px">Pas encore de demande</h3><p class="vip-intro">Accréditation pour le 17 avril, interview, visuels : faites votre demande, l\'équipe presse vous répond ici.</p><button type="button" class="vip-btn" data-vue="nouvelle" style="margin-top:12px">Faire une demande</button></section>') + '</div>' +
      '<div class="vip-pile"><section class="vip-carte vip-carte-nuit"><span class="vip-sur">Besoin d\'autre chose ?</span><h2 style="margin:6px 0 10px;color:#fff">Une interview, des visuels, une précision</h2><p style="color:rgba(255,255,255,.85)">Faites une nouvelle demande : elle arrive directement à l\'équipe presse de FLORE.</p><button type="button" class="vip-btn vip-btn-soleil" data-vue="nouvelle" style="margin-top:14px">Nouvelle demande</button></section>' +
      '<section class="vip-carte"><span class="vip-sur">Kit presse</span><div class="vip-liste" style="margin-top:12px">' + kit().slice(0, 3).map(ligneKit).join('') + aVenir().slice(0, 2).map(ligneAVenir).join('') + '</div>' +
      '<button type="button" class="vip-btn" data-vue="ressources" style="margin-top:14px">Tout le kit presse</button></section></div></div>';
  }
  function vNouvelle() {
    return '<div class="vip-deux"><form class="vip-carte vip-form" id="xf-demande"><span class="vip-sur">Avec votre identité et votre média</span><h2>Nouvelle demande</h2>' +
      '<div class="vip-liste">' + Object.keys(OBJETS).map(function (k) { return '<label class="vip-case"><input type="checkbox" name="objet" value="' + k + '"><span>' + OBJETS[k] + '</span></label>'; }).join('') + '</div>' +
      '<label>Votre sujet, votre angle<textarea name="sujet" rows="3" maxlength="2000" required placeholder="Ce que vous préparez, pour quel support"></textarea></label>' +
      '<div class="vip-champs"><label><span>Interview avec <small>(facultatif)</small></span><input name="avec" maxlength="300" placeholder="L\'équipe, un exposant, un artiste..."></label><label><span>Échéance <small>(facultatif)</small></span><input name="echeance" type="date" min="' + V.aujourdhui() + '"></label></div>' +
      '<label><span>Accompagnants le jour J <small>(photographe, cadreur, pour une accréditation)</small></span><select name="acc"><option value="0">Aucun</option><option value="1">1</option><option value="2">2</option><option value="3">3</option></select></label>' +
      '<button class="vip-btn" type="submit">Envoyer ma demande</button><p class="vip-msg" role="status"></p></form>' +
      '<section class="vip-carte vip-carte-nuit"><span class="vip-sur">Comment ça marche</span><ol style="margin:12px 0 0;padding-left:20px;display:grid;gap:10px"><li>Votre demande arrive à l\'équipe presse.</li><li>Vous suivez sa réponse dans Mes demandes.</li><li>Accréditation acceptée : votre nom est sur la liste de l\'accueil le 17 avril.</li></ol></section></div>';
  }
  function vRessources() {
    var K = kit();
    var blocs = CAT.map(function (c) {
      var L = K.filter(function (k) { return k.categorie === c[0]; }); if (!L.length) return '';
      return '<section class="vip-carte"><span class="vip-sur">' + c[1] + '</span><div class="vip-liste" style="margin-top:12px">' + L.map(ligneKit).join('') + '</div></section>';
    }).join('');
    return '<div class="vip-deux"><div class="vip-pile"><section class="vip-carte vip-carte-nuit"><span class="vip-sur">FLORE Festival 2027</span><h2 style="margin:6px 0 14px;color:#fff">L\'essentiel</h2><ul class="vip-liste">' +
      '<li class="vip-ligne" style="background:rgba(255,255,255,.08);border-color:rgba(255,255,255,.16)"><span class="vip-ico vip-ico-soleil">17</span><div><b style="color:#fff">Samedi 17 avril 2027, 11h à 22h</b><small style="color:rgba(255,255,255,.8)">Ainterexpo, Bourg-en-Bresse</small></div></li>' +
      '<li class="vip-ligne" style="background:rgba(255,255,255,.08);border-color:rgba(255,255,255,.16)"><span class="vip-ico vip-ico-soleil">1</span><div><b style="color:#fff">Le premier festival sans gluten et sans lactose de France</b><small style="color:rgba(255,255,255,.8)">Gastronomie, concerts, causeries, marques</small></div></li></ul>' +
      '<button type="button" class="vip-btn vip-btn-soleil" data-vue="nouvelle" style="margin-top:14px">Demander une interview ou des visuels</button></section></div>' +
      '<div class="vip-pile">' + blocs + (aVenir().length ? '<section class="vip-carte"><span class="vip-sur">Bientôt dans le kit</span><div class="vip-liste" style="margin-top:12px">' + aVenir().map(ligneAVenir).join('') + '</div></section>' : '') + '</div></div>';
  }
  function vEchanges() { return V.fil(D.messages, { id: 'xf-msg', moi: 'Vous', intro: 'Une question pratique, un horaire, une précision : écrivez-nous ici.', placeholder: 'Votre message à l\'équipe presse' }); }

  // ------------------------------------------------------------------ Actions
  app.addEventListener('click', function (ev) {
    var v = ev.target.closest('[data-vue]');
    if (v) { vue = v.getAttribute('data-vue'); rendre(D); var o = app.querySelector('.vip-onglets'); if (o) window.scrollTo({ top: o.getBoundingClientRect().top + window.scrollY - 12, behavior: 'smooth' }); }
  });
  app.addEventListener('submit', async function (ev) {
    // Les écrans de connexion et de demande d'accès ont leurs propres formulaires (vip-commun.js, demande-acces.js) : on n'y touche pas
    if (ev.target.closest('.vip-cx')) return;
    var f = ev.target; ev.preventDefault();
    var b = f.querySelector('button[type=submit]'), m = f.parentNode.querySelector('.vip-msg') || f.querySelector('.vip-msg');
    b.disabled = true;
    try {
      if (f.id === 'xf-msg') await V.rpc('espace_message_envoyer', { p_espace: 'presse', p_texte: f.texte.value });
      else if (f.id === 'xf-demande') {
        var o = Array.prototype.map.call(f.querySelectorAll('[name=objet]:checked'), function (x) { return x.value; });
        if (!o.length) throw new Error('Cochez au moins une demande.');
        await V.rpc('presse_espace_demander', { p_objets: o, p_sujet: f.sujet.value, p_interview_avec: f.avec.value || null, p_echeance: f.echeance.value || null, p_accompagnants: Number(f.acc.value) });
        vue = 'accueil';
      }
      await V.recharger();
    } catch (e) { b.disabled = false; if (m) { m.className = 'vip-msg err'; m.textContent = V.erreurTexte(e); } }
  });

  V.demarrer({ session: 'flore-presse-session', titre: 'Espace presse', accroche: 'Votre espace presse', lire: 'presse_espace_lire', rendre: rendre, demo: demo,
    texteConnexion: 'Saisissez votre adresse e-mail professionnelle : vous recevrez un code de connexion à 6 chiffres.',
    texteFerme: 'Votre adresse est bien connectée, mais l\'espace presse n\'est pas encore ouvert.' });
})();
