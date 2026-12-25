// FLORE 2027 · Dossier de presse vivant (/presse/dossier/), 15/12/2026.
// Un vrai dossier de presse éditorial, distinct du dossier de présentation commercial (flore-festival.fr/dossier/).
// Réservé aux journalistes connectés à l'espace presse : même session que presse/index.html (clé « flore-presse-session »),
// même lecture presse_espace_lire() (migration 20261215180000_espace_presse_profil) qui rend les artistes et partenaires
// annoncés publiquement, et rien d'autre (ni montant, ni niveau, ni contrat).
// Les bios et photos des artistes viennent du fichier public du site (flore-festival.fr/assets/data/artistes.json), mot pour mot.
// Rien n'est écrit en base, aucun e-mail. ?demo = données fictives, sans connexion.
(function () {
  'use strict';
  var C = window.FLORE_CONFIG || {}, DEMO = /[?&]demo\b/.test(location.search);
  var SITE = 'https://flore-festival.fr', CONTACT = 'contact@flore-festival.fr';
  var app = document.getElementById('dp-app'), btnPdf = document.getElementById('dp-pdf');

  // ------------------------------------------------------------------ À compléter par Morgan
  // Le mot du fondateur : une citation validée par Morgan, mot pour mot. Vide = bloc masqué (visible en démo seulement).
  var CITATION = '';
  // L'affiche officielle en HD (adresse https). Vide = emplacement « Affiche officielle à venir ».
  var AFFICHE = '';

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function sur(u) { return /^https:\/\/[^\s<>"]{4,}$/.test(String(u || '')) ? String(u) : ''; }
  function aujourdhui() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function dateLongue(d) { return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }); }

  // ------------------------------------------------------------------ Démonstration (?demo)
  // Données fictives : les artistes et partenaires réellement annoncés, pour juger la mise en page.
  var X = {
    artistes: [{ nom: 'ESTL', slug: 'estl' }, { nom: 'Lily', slug: 'lily' }, { nom: 'Kristina Moe', slug: 'kristina-moe' }],
    partenaires: [
      { nom: 'Schär', logo: 'https://enjoylife.b-cdn.net/Flore/web/logo-schar-flore-festival.webp' },
      { nom: 'Gutsense', logo: 'https://enjoylife.b-cdn.net/Flore/web/logo-gutsense-flore-festival.webp' },
      { nom: 'AFDIAG', logo: 'https://enjoylife.b-cdn.net/Flore/web/logo-afdiag-flore-festival.webp' },
      { nom: 'Sans Gluten Pizza', logo: 'https://enjoylife.b-cdn.net/Flore/web/logo-sans-gluten-pizza-flore-festival.webp' },
      { nom: 'Radio Scoop', logo: 'https://enjoylife.b-cdn.net/Flore/web/logo-radio-scoop-flore-festival.webp' }]
  };

  // ------------------------------------------------------------------ Lecture
  async function lire() {
    if (DEMO) return JSON.parse(JSON.stringify(X));
    if (!window.supabase || !C.supabaseUrl) throw new Error('Connexion impossible. Vérifiez votre réseau et réessayez.');
    var client = window.supabase.createClient(C.supabaseUrl, C.supabaseAnonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'flore-presse-session' } });
    var s = (await client.auth.getSession()).data.session;
    if (!s) return { horsConnexion: true };
    var r = await client.rpc('presse_espace_lire');
    if (r.error) throw r.error;
    return r.data || { ferme: true };
  }
  // Fiches publiques des artistes (bio, photo, crédit) : fichier du site, servi avec CORS ouvert
  async function fiches() {
    try {
      var r = await fetch(SITE + '/assets/data/artistes.json', { cache: 'no-cache' });
      if (!r.ok) return {};
      var L = await r.json(), M = {};
      (Array.isArray(L) ? L : []).forEach(function (a) { if (a && a.slug) M[a.slug] = a; });
      return M;
    } catch (e) { return {}; }
  }

  // ------------------------------------------------------------------ Sections
  function surtitre(n, t) { return '<p class="dp-sur"><span class="dp-num">' + n + '</span>' + esc(t) + '</p>'; }
  function logo(cls) { return '<span class="dp-logo ' + (cls || '') + '" role="img" aria-label="FLORE Festival"></span>'; }
  // La date écrite à la main (lettrage de Morgan et Laurie, comme l'affiche et les cartes de stand)
  function dateManuscrite() {
    var M = [['samedi', 1], ['17', 1.15], ['avril', .86], ['2027', 1]];
    return '<p class="dp-manuscrit" aria-label="Samedi 17 avril 2027, de 11h à 22h"><span class="dp-mots">' + M.map(function (m) {
      return '<img src="/assets/manuscrit/' + m[0] + '.svg?v=1" alt="" style="height:calc(var(--u) * ' + m[1] + ')">';
    }).join('') + '</span><span class="dp-horaires" aria-hidden="true"></span></p>';
  }

  function laUne() {
    var aff = sur(AFFICHE);
    return '<section class="dp-une" id="une" aria-label="La une">' +
      '<div class="dp-une-in">' +
        '<div class="dp-une-texte">' + logo('dp-logo-une') +
          '<p class="dp-une-sur">Dossier de presse</p>' +
          '<h1>Le premier festival sans gluten et sans lactose</h1>' +
          dateManuscrite() +
          '<p class="dp-une-lieu">Ainterexpo, Bourg-en-Bresse (Ain)</p>' +
          '<p class="dp-une-chapo">Une vraie journée de fête : des concerts, un food court, des rencontres. Tout ce qui y est servi est sans gluten et sans lactose, sans que la fête y perde quoi que ce soit.</p>' +
        '</div>' +
        '<div class="dp-une-visuel"><figure class="dp-affiche">' + (aff ? '<img src="' + esc(aff) + '" alt="Affiche officielle de FLORE Festival 2027">'
          : '<div class="dp-affiche-vide"><b>Affiche officielle</b><span>À venir</span></div>') + '</figure>' +
          '<img class="dp-marguerite" src="/assets/marguerites.png?v=1" alt="" aria-hidden="true"></div>' +
      '</div></section>';
  }

  function histoire() {
    var cit = String(CITATION || '').trim();
    return '<section class="dp-section" id="histoire">' + surtitre('01', 'L\'histoire') +
      '<h2>Née d\'un manque, devenue une fête</h2>' +
      '<div class="dp-colonnes">' +
        '<p>FLORE n\'est pas née d\'une étude de marché. Son fondateur, Morgan Spirli, connaît de près la frustration de se sentir exclu de la plupart des événements musicaux et culinaires : devoir renoncer, surveiller, s\'excuser de ce qu\'on ne peut pas manger. FLORE est sa réponse : une fête où l\'on ne vous demande pas ce que vous ne pouvez pas manger, mais ce qui vous fait plaisir.</p>' +
        '<p>Le parti pris est simple : festival d\'abord. FLORE se vit comme n\'importe quel grand festival, avec une scène, un food court et des rencontres. Il se trouve simplement que tout ce qui y est servi est sans gluten et sans lactose. Celles et ceux qui vivent avec une intolérance mangent enfin sans vigilance ; les autres passent une journée de fête sans même s\'en apercevoir.</p>' +
        '<p>Le festival est porté par MG Entertainment, association loi 1901 à but non lucratif, et mobilise plus de 100\u00a0bénévoles. Morgan Spirli organise des événements dans la Plaine de l\'Ain depuis plus de dix ans (Enjoylife, la Nuit des Amateurs) et est passé par la cellule concerts du Groupama Stadium. Les éventuels excédents sont intégralement réinvestis dans le festival.</p>' +
        '<p>Première édition le samedi 17 avril 2027 à Ainterexpo, à Bourg-en-Bresse, entre Lyon et Genève. L\'ambition : une vocation régionale, puis nationale, en construisant pour durer.</p>' +
      '</div>' +
      (cit ? '<blockquote class="dp-citation"><p>« ' + esc(cit) + ' »</p><footer>Morgan Spirli, fondateur de FLORE Festival</footer></blockquote>'
        : DEMO ? '<div class="dp-citation dp-a-venir"><b>Le mot du fondateur</b><span>Citation à venir : texte validé par Morgan Spirli. Ce bloc reste masqué dans le vrai dossier tant qu\'il est vide.</span></div>' : '') +
      '</section>';
  }

  function chiffres() {
    var C2 = [
      ['1<sup>re</sup>', 'édition', 'Samedi 17 avril 2027'],
      ['11\u00a0h', 'de fête', 'De 11h à 22h, en Pass Journée ou Pass Soirée (18h-22h)'],
      ['1\u00a0000', 'préventes', 'Billets vendus au 20 novembre 2026'],
      ['91\u00a0%', 'de femmes', 'Dans la communauté Instagram de FLORE, cœur de cible 25-45 ans'],
      ['6', 'univers', 'Scène, Jardin des Saveurs, Boutique, Causeries, Salon, Cocon'],
      ['50\u00a0min', 'de Lyon', '1h15 de Genève, parking gratuit de plus de 2\u00a0000 places']
    ];
    return '<section class="dp-section" id="chiffres">' + surtitre('02', 'Chiffres repères') +
      '<h2>FLORE en quelques repères</h2>' +
      '<div class="dp-chiffres">' + C2.map(function (c) { return '<div class="dp-chiffre"><b>' + c[0] + '</b><span class="dp-ch-l">' + esc(c[1]) + '</span><small>' + esc(c[2]) + '</small></div>'; }).join('') + '</div>' +
      '<div class="dp-revue"><span class="dp-revue-sur">Dans la presse</span><p>« Morgan Spirli lance le premier festival sans gluten et sans lactose »</p><small>Le Progrès, 15 août 2026</small></div>' +
      '<p class="dp-sources">Sources : billetterie FLORE (préventes au 20/11/2026) ; statistiques du compte Instagram @flore.festival (juillet 2026) ; Ainterexpo.</p>' +
      '</section>';
  }

  function experience() {
    var U = [
      ['La Scène Flore', 'Le cœur de vie', 'Des concerts live toute la journée, une fosse debout prolongée d\'une zone assise pour souffler.'],
      ['Le Jardin des Saveurs', 'Le food court', 'Tout ce qu\'on aime trouver à un festival, avec un bar à bières : entièrement sans gluten et sans lactose, vérifié par FLORE avant le festival. Un format mini sur chaque stand pour tout goûter.'],
      ['La Boutique Flore', 'L\'espace exposants', 'Épicerie, douceurs et marques autour du sans gluten et du sans lactose, à découvrir sur place et à rapporter chez soi. Tout y est sans gluten ; le lactose n\'y entre qu\'en produit emballé.'],
      ['Les Causeries Flore', 'Les rencontres', 'Un espace cosy de talks et d\'échanges autour de la santé et du mieux-vivre, avec des professionnels de santé et des experts invités. Accès libre dans la limite des places.'],
      ['Le Salon Flore', 'La pause conviviale', 'Un coin plus calme pour manger, discuter et rencontrer partenaires et exposants entre deux concerts.'],
      ['Le Cocon Flore', 'La zone calme', 'Un espace apaisé, à l\'écart du bruit et de la foule : hypersensibilité, fatigue, anxiété, ou simple envie d\'une pause.']
    ];
    return '<section class="dp-section" id="experience">' + surtitre('03', 'L\'expérience') +
      '<h2>Une journée, six univers</h2>' +
      '<p class="dp-chapo">On danse, on déguste, on déniche, on échange, on souffle et on se pose. Chacun circule librement entre les espaces, de 11h à 22h.</p>' +
      '<div class="dp-univers">' + U.map(function (u) { return '<article class="dp-univ"><span>' + esc(u[1]) + '</span><h3>' + esc(u[0]) + '</h3><p>' + esc(u[2]) + '</p></article>'; }).join('') + '</div>' +
      '</section>';
  }

  // La base et le site n'écrivent pas toujours l'artiste pareil (ex. « Kristina Moe » / kristina-moe en base,
  // « Kristina Moe Hals » / kristina-moe-hals sur le site) : même slug, sinon même nom ou nom du site qui commence par celui de la base.
  // Le nom et l'adresse affichés sont ceux de la fiche publiée sur le site.
  function norme(t) { return String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim(); }
  function fiche(a, F) {
    if (F[a.slug]) return F[a.slug];
    var n = norme(a.nom), k = Object.keys(F).filter(function (s) { var m = norme(F[s].nom); return n && (m === n || m.indexOf(n + ' ') === 0); });
    return k.length === 1 ? F[k[0]] : {};
  }
  function lineup(Ar, F) {
    Ar = Ar || [];
    var h = '<section class="dp-section" id="lineup">' + surtitre('04', 'Le line-up') + '<h2>À l\'affiche</h2>';
    if (!Ar.length) return h + '<p class="dp-chapo">La programmation s\'annonce au fil des semaines : chaque nom apparaît ici le jour de son annonce.</p></section>';
    h += '<p class="dp-chapo">Les artistes annoncés à ce jour. La programmation se dévoile au fil des semaines ; horaires de passage communiqués plus près du festival.</p><div class="dp-artistes">';
    h += Ar.map(function (a) {
      var f = fiche(a, F), slug = f.slug || a.slug, nom = f.nom || a.nom, lien = SITE + '/artistes/' + encodeURIComponent(slug) + '/';
      var photo = f.photo_url ? (/^\//.test(f.photo_url) ? SITE + f.photo_url : sur(f.photo_url)) : '';
      var une = f.a_la_une && f.a_la_une.fr ? f.a_la_une.fr : '';
      var bio = Array.isArray(f.bio) && f.bio.length ? f.bio[0] : '';
      return '<article class="dp-artiste">' +
        '<figure class="dp-art-photo">' + (photo ? '<img src="' + esc(photo) + '" alt="' + esc(nom) + '" loading="lazy">' : '<span>' + esc(nom) + '</span>') +
          (f.photo_credit ? '<figcaption>© ' + esc(f.photo_credit) + '</figcaption>' : '') + '</figure>' +
        '<div class="dp-art-texte">' + (une ? '<span class="dp-pastille">' + esc(une) + '</span>' : '') +
          '<h3>' + esc(nom) + '</h3>' +
          (Array.isArray(f.genres) && f.genres.length ? '<p class="dp-genres">' + esc(f.genres.join(' · ')) + '</p>' : '') +
          (bio ? '<p class="dp-bio">' + esc(bio) + '</p>' : '') +
          '<a class="dp-lien" href="' + esc(lien) + '" target="_blank" rel="noopener">Biographie complète et photos : flore-festival.fr/artistes/' + esc(slug) + '</a>' +
        '</div></article>';
    }).join('');
    return h + '</div></section>';
  }

  function partenaires(Pa) {
    Pa = Pa || [];
    var h = '<section class="dp-section" id="partenaires">' + surtitre('05', 'Les partenaires') + '<h2>Ils accompagnent FLORE</h2>';
    if (!Pa.length) return h + '<p class="dp-chapo">Les partenaires apparaissent ici dès leur annonce publique.</p></section>';
    return h + '<p class="dp-chapo">Les partenaires annoncés publiquement à ce jour.</p><ul class="dp-logos">' + Pa.map(function (p) {
      var l = sur(p.logo);
      return '<li>' + (l ? '<img src="' + esc(l) + '" alt="' + esc(p.nom) + '" loading="lazy">' : '') + '<span>' + esc(p.nom) + '</span></li>';
    }).join('') + '</ul></section>';
  }

  function pratique() {
    var I = [
      ['Lieu', 'Ainterexpo, 25 avenue du Maréchal Juin, 01000 Bourg-en-Bresse. Site couvert, de plain-pied.'],
      ['Horaires', 'Samedi 17 avril 2027, de 11h à 22h. Pass Journée (11h-22h) ou Pass Soirée (18h-22h).'],
      ['Billetterie', 'Sur flore-festival.fr. Tarif Enfant de 6 à 14 ans, gratuit pour les moins de 6 ans.'],
      ['En voiture', 'A40/A39, sortie 7 : 50 min depuis Lyon, 1h15 depuis Genève. Parking gratuit sur place, plus de 2\u00a0000 places, aire de covoiturage.'],
      ['En train', 'Gare de Bourg-en-Bresse, à quelques minutes du site : Lyon en TER, Paris en TGV (1h50).'],
      ['En avion', 'Lyon-Saint Exupéry à environ 50 min du site, Genève à environ 1h15.'],
      ['En bus et à vélo', 'Réseau Rubis, lignes 2 et 6, depuis la gare ou le centre-ville. Rubis\'Vélo et parking vélo à l\'entrée.'],
      ['Accessibilité', 'Accès PMR, cheminements adaptés, sanitaires accessibles, places dédiées. Le Cocon, zone calme, toute la journée.'],
      ['Sécurité', 'Tolérance zéro pour les violences et le harcèlement sexistes et sexuels : équipe formée et point d\'écoute identifiable.']
    ];
    return '<section class="dp-section" id="pratique">' + surtitre('06', 'Infos pratiques') + '<h2>Venir à FLORE</h2>' +
      '<dl class="dp-pratique">' + I.map(function (i) { return '<div><dt>' + esc(i[0]) + '</dt><dd>' + esc(i[1]) + '</dd></div>'; }).join('') + '</dl>' +
      '<div class="dp-contact"><div><span class="dp-contact-sur">Contact presse</span><h3>Interviews, visuels, accréditations</h3>' +
        '<p>Écrivez-nous, ou passez par votre espace presse pour demander une accréditation, une interview ou des visuels HD.</p></div>' +
        '<a class="dp-contact-mail" href="mailto:' + CONTACT + '">' + CONTACT + '</a></div>' +
      '</section>';
  }

  function pied(gen) {
    return '<footer class="dp-pied">' + logo('dp-logo-pied') +
      '<p><b>Version du ' + esc(dateLongue(gen)) + '</b> · Ce dossier se met à jour automatiquement.</p>' +
      '<p>FLORE Festival est organisé par MG Entertainment, association loi 1901. flore-festival.fr</p>' +
      (DEMO ? '<p class="dp-pied-demo">Exemple de démonstration : données fictives.</p>' : '') + '</footer>';
  }

  // ------------------------------------------------------------------ Écrans d'attente
  function carte(titre, texte, bouton) {
    app.innerHTML = '<div class="dp-carte-cx"><p class="dp-sur">Dossier de presse</p><h1>' + esc(titre) + '</h1><p>' + texte + '</p>' +
      (bouton ? '<a class="dp-btn dp-btn-action" href="/presse/">' + esc(bouton) + '</a>' : '') + '</div>';
  }

  // ------------------------------------------------------------------ PDF : window.print, nom de fichier suggéré par le titre
  var TITRE_ECRAN = document.title, TITRE_PDF = 'FLORE-Dossier-de-presse-' + aujourdhui();
  window.addEventListener('beforeprint', function () { document.title = TITRE_PDF; });
  window.addEventListener('afterprint', function () { document.title = TITRE_ECRAN; });
  btnPdf.addEventListener('click', function () {
    document.title = TITRE_PDF;
    // Les images du line-up sont en « lazy » : on les force avant l'impression
    Array.prototype.forEach.call(app.querySelectorAll('img[loading="lazy"]'), function (i) { i.loading = 'eager'; });
    setTimeout(function () { window.print(); }, 150);
  });

  // ------------------------------------------------------------------ Démarrage
  (async function () {
    if (DEMO) {
      var bd = document.createElement('div');
      bd.className = 'dp-demo'; bd.textContent = 'Mode démonstration : données fictives, rien n\'est enregistré.';
      document.body.insertBefore(bd, document.body.firstChild);
    }
    var D, F;
    try { D = await lire(); }
    catch (e) { carte('Lecture impossible', esc((e && e.message) || 'Une erreur est survenue. Réessayez.') + ' Écrivez-nous à <a href="mailto:' + CONTACT + '">' + CONTACT + '</a>.', 'Retour à l\'espace presse'); return; }
    if (D.horsConnexion) { carte('Connectez-vous', 'Le dossier de presse est réservé aux journalistes accrédités. Connectez-vous à votre espace presse avec votre adresse professionnelle, puis revenez sur cette page.', 'Se connecter à l\'espace presse'); return; }
    if (D.ferme) { carte('Pas encore ouvert', 'Votre adresse est bien connectée, mais l\'espace presse n\'est pas encore ouvert. Écrivez-nous à <a href="mailto:' + CONTACT + '">' + CONTACT + '</a>.', 'Retour à l\'espace presse'); return; }
    F = (D.artistes && D.artistes.length) ? await fiches() : {};
    var gen = new Date();
    app.innerHTML = '<article class="dp-doc">' + laUne() + histoire() + chiffres() + experience() + lineup(D.artistes, F) + partenaires(D.partenaires) + pratique() + pied(gen) + '</article>';
    btnPdf.classList.remove('cache');
  })();
})();
