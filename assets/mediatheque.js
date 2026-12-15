// FLORE 2027 · Médiathèque dans les espaces (migration 20261215210000_mediatheque) : les éléments de marque rangés
// dans le Dashboard, lus par mediatheque_espace(espace). Commun aux espaces exposant, presse, partenaire, club et équipe.
//   FLORE_MEDIA.charger(espace, rpc)  -> Promise : liste, ou null si la migration manque ou si la lecture échoue
//                                        (chaque espace garde alors son affichage d'avant, sans erreur)
//   FLORE_MEDIA.html(liste, { tu })  -> HTML : les éléments prêts par catégorie, puis « Bientôt dans le kit »
//   FLORE_MEDIA.brancher(racine, client) : ouvre un fichier du bucket privé par une adresse signée
//   FLORE_MEDIA.demo(espace)         -> données fictives du mode ?demo
(function () {
  'use strict';
  var CAT = [['logos', 'Logos'], ['affiche', 'Affiche'], ['dossiers', 'Dossiers'], ['photos', 'Photos'], ['gabarits', 'Gabarits réseaux'], ['charte', 'Charte']];
  var SUR = /^https:\/\/[^\s<>"']{4,}$/;
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function absente(e) { return /PGRST202|PGRST204|42883|42P01/.test((e && e.code) || '') || /could not find the function|does not exist/i.test((e && e.message) || ''); }

  // Mode démonstration : les mêmes éléments que la base au départ, plus un exemple de fichier privé
  var LOGO = 'https://enjoylife.b-cdn.net/Flore/FLORE-FESTIVAL-LOGO.svg', ESP = 'https://espace.flore-festival.fr/assets/', TOUS = ['exposant', 'presse', 'partenaire', 'club', 'equipe'];
  var DEMO = [
    { titre: 'Logo officiel FLORE', categorie: 'logos', statut: 'pret', format: 'SVG', url: LOGO, apercu: LOGO, description: 'Vectoriel, toutes tailles, fond transparent', version: 1, v: TOUS },
    { titre: 'Logo FLORE noir', categorie: 'logos', statut: 'pret', format: 'PNG', url: ESP + 'logo-flore-noir.png', apercu: ESP + 'logo-flore-noir.png', description: 'Pour les fonds clairs', version: 1, v: TOUS },
    { titre: 'Logo FLORE blanc', categorie: 'logos', statut: 'pret', format: 'PNG', url: ESP + 'logo-flore-blanc.png', apercu: ESP + 'logo-flore-blanc.png', description: 'Pour les fonds foncés et les photos', version: 1, v: TOUS },
    { titre: 'Affiche officielle 2027', categorie: 'affiche', statut: 'a_venir', description: 'En haute définition, à imprimer et à partager', v: TOUS },
    { titre: 'Dossier de présentation', categorie: 'dossiers', statut: 'pret', format: 'PDF', url: 'https://flore-festival.fr/dossier/FLORE_2027_Presentation.pdf', apercu: 'https://flore-festival.fr/dossier/pages/page-01.jpg', description: 'Le festival en quelques pages, toujours à jour', version: 3, v: TOUS },
    { titre: 'Dossier de presse', categorie: 'dossiers', statut: 'pret', format: 'PDF', url: '/presse/dossier/', apercu: '/presse/dossier/pages/page-01.jpg', description: 'Le festival, ses chiffres et ses contacts presse', v: ['presse', 'partenaire'] },
    { titre: 'Photos HD', categorie: 'photos', statut: 'a_venir', description: 'Ambiance, lieu et équipe, avec leurs crédits', v: ['presse', 'partenaire', 'club'] },
    { titre: 'Gabarits post et story', categorie: 'gabarits', statut: 'a_venir', description: 'Aux couleurs de FLORE, prêts à publier', v: ['exposant', 'partenaire', 'club', 'equipe'] },
    { titre: 'Charte courte', categorie: 'charte', statut: 'a_venir', description: 'Couleurs, typographie et usages du logo', v: TOUS }
  ];
  function demo(espace) {
    return DEMO.filter(function (x) { return x.v.indexOf(espace) >= 0; }).map(function (x, i) {
      var o = { id: 'demo-' + i, titre: x.titre, categorie: x.categorie, statut: x.statut, description: x.description };
      if (x.statut === 'pret') { o.format = x.format; o.url = x.url; o.apercu = x.apercu; o.version = x.version; o.fichier = null; o.credit = null; }
      return o;
    });
  }

  async function charger(espace, rpc) {
    try {
      var r = await rpc('mediatheque_espace', { p_espace: espace });
      return Array.isArray(r) ? r : null;
    } catch (e) { return null; }
  }

  function vignette(x) {
    var sombre = /blanc/i.test(x.titre || '');
    if (x.apercu && SUR.test(x.apercu)) {
      var photo = x.categorie === 'dossiers' || x.categorie === 'photos' || x.categorie === 'affiche';
      return '<span class="md-vignette' + (sombre ? ' md-sombre' : '') + (photo ? ' md-photo' : '') + '"><img src="' + esc(x.apercu) + '" alt="" loading="lazy"></span>';
    }
    return '<span class="md-vignette md-format' + (sombre ? ' md-sombre' : '') + '">' + esc((x.format || 'Fichier').slice(0, 6)) + '</span>';
  }
  function page(x) { return !x.format || /page|web|site/i.test(x.format); }
  function actions(x, tu) {
    if (x.fichier) return '<button type="button" class="bouton bouton-principal md-btn" data-md-fichier="' + esc(x.fichier) + '">Télécharger</button>';
    if (!x.url || !SUR.test(x.url)) return '';
    if (page(x)) return '<a class="bouton bouton-principal md-btn" href="' + esc(x.url) + '" target="_blank" rel="noopener">Ouvrir</a>';
    return '<a class="bouton bouton-principal md-btn" href="' + esc(x.url) + '" target="_blank" rel="noopener" download>Télécharger</a>';
  }
  function carte(x, tu) {
    var info = [x.format, x.version > 1 ? 'version ' + x.version : '', x.credit ? 'Crédit : ' + x.credit : ''].filter(Boolean).join(' · ');
    return '<article class="md-el">' + vignette(x) + '<div class="md-txt"><b>' + esc(x.titre) + '</b>' + (x.description ? '<small>' + esc(x.description) + '</small>' : '') +
      (info ? '<span class="md-info">' + esc(info) + '</span>' : '') + '</div><div class="md-act">' + actions(x, tu) + '</div></article>';
  }
  function html(liste, o) {
    o = o || {};
    var L = liste || [], prets = L.filter(function (x) { return x.statut === 'pret'; }), avenir = L.filter(function (x) { return x.statut !== 'pret'; });
    var h = '<div class="md">';
    CAT.forEach(function (c) {
      var P = prets.filter(function (x) { return x.categorie === c[0]; });
      if (!P.length) return;
      h += '<section class="md-cat"><h3 class="md-cat-t">' + c[1] + '</h3><div class="md-grille">' + P.map(function (x) { return carte(x, o.tu); }).join('') + '</div></section>';
    });
    if (!prets.length) h += '<p class="md-vide">' + esc(o.vide || 'Les premiers fichiers arrivent ici très bientôt.') + '</p>';
    if (avenir.length) {
      h += '<section class="md-cat md-avenir"><h3 class="md-cat-t">Bientôt dans le kit</h3><div class="md-liste">' + avenir.map(function (x) {
        return '<div class="md-av"><div><b>' + esc(x.titre) + '</b>' + (x.description ? '<small>' + esc(x.description) + '</small>' : '') + '</div><span class="md-bientot">Bientôt</span></div>';
      }).join('') + '</div></section>';
    }
    return h + '</div>';
  }

  // Fichier du bucket privé : adresse signée de 10 minutes, ouverte au clic (jamais rangée dans la page)
  function brancher(racine, client) {
    if (!racine || racine.dataset.mdBranche) return;
    racine.dataset.mdBranche = '1';
    racine.addEventListener('click', async function (ev) {
      var b = ev.target.closest('[data-md-fichier]'); if (!b) return;
      ev.preventDefault();
      var c = typeof client === 'function' ? client() : client;
      if (!c) { b.textContent = 'Indisponible en démonstration'; return; }
      var t = b.textContent; b.disabled = true; b.textContent = 'Ouverture…';
      try {
        var r = await c.storage.from('mediatheque').createSignedUrl(b.getAttribute('data-md-fichier'), 600, { download: true });
        if (r.error || !r.data || !r.data.signedUrl) throw r.error || new Error('lien');
        location.href = r.data.signedUrl; // « download » : le fichier se télécharge, la page reste
        b.textContent = t;
      } catch (e) { b.textContent = 'Réessayer'; }
      b.disabled = false;
    });
  }

  // Espaces partenaire, presse, club et équipe (vip-commun.js) : un seul chargement par page, puis l'écran se redessine.
  // Rend la liste (au moins un élément prêt) ou null tant qu'elle n'est pas là, ou si la migration manque.
  var etats = {};
  function suivre(espace, V, redessiner) {
    var e = etats[espace] || (etats[espace] = { liste: null, lance: false });
    if (!e.lance) {
      e.lance = true;
      (V.demo ? Promise.resolve(demo(espace)) : charger(espace, V.rpc)).then(function (L) {
        if (L && L.some(function (x) { return x.statut === 'pret'; })) { e.liste = L; redessiner(); }
      });
    }
    return e.liste;
  }

  window.FLORE_MEDIA = { charger: charger, html: html, brancher: brancher, demo: demo, suivre: suivre, absente: absente, CAT: CAT };
})();
