// FLORE 2027 · Espace exposant · Adresses propres : exposants.flore-festival.fr/stand, jamais /#/stand.
// GitHub Pages ne sert que de vrais fichiers : toute autre adresse tombe sur 404.html, qui renvoie vers /?route=…
// et l'adresse propre est remise aussitôt (sans rechargement visible). Les anciennes adresses en #/ restent valables.
// Le reste de l'application garde sa forme interne « #/page » : FLORE_ROUTE.hash() la reconstruit depuis le chemin.
(function () {
  'use strict';
  var INTERNE = /^\/(?!admin(\/|$)|partenaire(\/|$)|club(\/|$)|benevole(\/|$)|presse(\/|$)|assets\/|docs\/)/;
  // 1. Retour de 404.html : /?route=stand&demo → /stand?demo
  var m = location.search.match(/[?&]route=([^&]*)/);
  if (m) {
    // On garde le reste de la requête tel quel (« ?demo » ne devient pas « ?demo= »)
    var reste = location.search.replace(m[0], '').replace(/^&/, '?').replace(/^\?$/, '');
    if (reste && reste.charAt(0) !== '?') reste = '?' + reste;
    history.replaceState(null, '', '/' + decodeURIComponent(m[1]).replace(/^\/+/, '') + reste + location.hash);
  }
  // 2. Anciennes adresses : /?demo#/stand → /stand?demo
  if (/^#\//.test(location.hash)) history.replaceState(null, '', location.hash.slice(1) + location.search);

  function hash() {
    var p = location.pathname.replace(/\/+$/, '').replace(/^\/index\.html$/, '');
    return p ? '#' + p : '';
  }
  // « #/stand » ou « /stand » → adresse à afficher (on garde ?demo ou ?apercu=…)
  function lien(cible) {
    var p = String(cible || '').replace(/^#/, '');
    if (p.charAt(0) !== '/') p = '/' + p;
    if (p === '/accueil') p = '/';
    return p + location.search;
  }
  function aller(cible, remplacer) {
    var u = lien(cible);
    if (u === location.pathname + location.search) return;
    history[remplacer ? 'replaceState' : 'pushState'](null, '', u);
    window.dispatchEvent(new Event('flore:route'));
  }
  // Un clic sur un lien interne ne recharge pas la page
  document.addEventListener('click', function (ev) {
    if (ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
    var a = ev.target.closest && ev.target.closest('a[href]');
    if (!a || a.target === '_blank' || a.hasAttribute('download')) return;
    var href = a.getAttribute('href');
    if (/^#\//.test(href)) { ev.preventDefault(); aller(href); return; }
    if (href.charAt(0) === '/' && href.charAt(1) !== '/' && INTERNE.test(href)) { ev.preventDefault(); aller(href.split('?')[0]); }
  });
  window.addEventListener('popstate', function () { window.dispatchEvent(new Event('flore:route')); });
  // Une ancienne adresse en #/ tapée ou collée sans recharger : on la convertit aussi
  window.addEventListener('hashchange', function () {
    if (!/^#\//.test(location.hash)) return;
    history.replaceState(null, '', location.hash.slice(1) + location.search);
    window.dispatchEvent(new Event('flore:route'));
  });
  window.FLORE_ROUTE = { hash: hash, lien: lien, aller: aller };
})();
