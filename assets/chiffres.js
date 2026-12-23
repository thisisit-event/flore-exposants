// FLORE 2027 · Onglet « Les chiffres » des espaces exposant, partenaire et presse (demande de Morgan du 23/12/2026).
// Une seule source : la table donnees_publiques, lue par la fonction donnees_publiques_lire (exposant, partenaire
// ou journaliste à l'accès ouvert). Les chiffres sont agrégés et anonymes, préparés par le robot de Claude
// (outils/chiffres_espaces.py) le 1er et le 15 de chaque mois. L'onglet n'apparaît que s'il y a des chiffres.
// Ce fichier ne contient aucun vrai chiffre (dépôt public) : la démonstration utilise des valeurs d'exemple.
(function () {
  'use strict';
  var cache = { donnees: null, lance: false };

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function jour(s) { return s ? new Date(s + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : ''; }
  function utile(r) { return r && r.donnees && Array.isArray(r.donnees.tuiles) && r.donnees.tuiles.length ? r : null; }

  // Valeurs d'exemple pour ?demo (aucun vrai chiffre dans le code)
  function demo() {
    return { maj_le: new Date().toISOString(), donnees: {
      au: '2026-12-15', prochaine: '2027-01-01', exemple: true,
      tuiles: [
        { valeur: '12 000', libelle: 'abonnés sur Instagram', note: 'exemple' },
        { valeur: '200 000', libelle: 'personnes touchées chaque mois', note: 'exemple' },
        { valeur: 'Plus de 1 000', libelle: 'billets déjà vendus', note: 'exemple' },
        { valeur: '6 pays', libelle: 'et 60 départements', note: 'exemple' }],
      sections: [
        { titre: 'Ce que nos festivaliers nous disent', intro: 'À chaque billet, une question sur les contraintes alimentaires.',
          barres: [{ libelle: 'Concernés par le gluten', part: 50 }, { libelle: 'Concernés par le lactose', part: 25 }, { libelle: 'Les deux à la fois', part: 20 },
                   { libelle: 'Aucune contrainte : ils viennent pour la fête', part: 35, accent: true }],
          puces: ['Exemple de phrase clé.'], source: 'Exemple.' },
        { titre: 'Personnes touchées chaque mois',
          colonnes: [{ libelle: 'sept.', valeur: 150000, texte: '150 000' }, { libelle: 'oct.', valeur: 180000, texte: '180 000' }, { libelle: 'nov.', valeur: 210000, texte: '210 000' }],
          puces: [], source: 'Exemple.' }],
      a_citer: ['Exemple de phrase à reprendre.'],
      mentions: 'Démonstration : chiffres d\'exemple.' } };
  }

  // Charge une fois ; redessiner() est appelé quand les chiffres arrivent (rien ne s'affiche s'il n'y en a pas)
  function suivre(rpc, estDemo, redessiner) {
    if (!cache.lance) {
      cache.lance = true;
      (estDemo ? Promise.resolve(demo()) : Promise.resolve().then(function () { return rpc('donnees_publiques_lire'); }))
        .then(function (r) { if (utile(r)) { cache.donnees = r; if (redessiner) redessiner(); } })
        .catch(function () { /* fonction absente ou accès fermé : pas d'onglet */ });
    }
    return cache.donnees;
  }

  var INTROS = {
    exposant: 'Qui viendra à votre stand ? Les vrais chiffres de FLORE, mis à jour tous les quinze jours.',
    partenaire: 'Le public que FLORE réunit, en vrais chiffres et à jour : à qui votre marque parle.',
    presse: 'Les chiffres clés de FLORE, vérifiés et à jour. Libres de reprise avec la mention «\u00a0Source\u00a0: FLORE Festival\u00a0».'
  };

  function barres(l) {
    return '<ul class="chf-barres">' + l.map(function (b) {
      var p = Math.max(0, Math.min(99, Number(b.part) || 0));
      return '<li' + (b.accent ? ' class="accent"' : '') + '><span class="chf-b-lib">' + esc(b.libelle) + '</span>' +
        '<span class="chf-b-piste" aria-hidden="true"><span style="width:' + p + '%"></span></span><b>' + p + ' %</b></li>';
    }).join('') + '</ul>';
  }
  function colonnes(l) {
    var max = Math.max.apply(null, l.map(function (c) { return Number(c.valeur) || 0; }).concat([1]));
    return '<ol class="chf-cols">' + l.map(function (c) {
      var h = Math.max(4, Math.round((Number(c.valeur) || 0) / max * 100));
      return '<li><b>' + esc(c.texte) + '</b><span class="chf-col" style="height:' + h + '%" aria-hidden="true"></span><span class="chf-col-lib">' + esc(c.libelle) + '</span></li>';
    }).join('') + '</ol>';
  }

  function html(r, opts) {
    opts = opts || {};
    var d = (r && r.donnees) || {}, pour = opts.pour || 'exposant';
    var h = '<div class="chf">';
    // L'espace exposant a déjà son bandeau de titre : on n'y répète pas le titre ni l'introduction
    h += '<header class="chf-tete">' + (opts.sansTitre ? '' : '<h2>FLORE en chiffres</h2><p>' + esc(INTROS[pour] || INTROS.exposant) + '</p>') +
      '<p class="chf-date">' + (d.exemple ? 'Démonstration · ' : '') + 'Chiffres au ' + esc(jour(d.au)) + (d.prochaine ? ' · prochaine mise à jour le ' + esc(jour(d.prochaine)) : '') + '</p></header>';
    h += '<div class="chf-tuiles">' + (d.tuiles || []).map(function (t) {
      return '<div class="chf-tuile"><b>' + esc(t.valeur) + '</b><span>' + esc(t.libelle) + '</span>' + (t.note ? '<small>' + esc(t.note) + '</small>' : '') + '</div>';
    }).join('') + '</div>';
    h += '<div class="chf-sections">' + (d.sections || []).map(function (s) {
      return '<section class="chf-sec"><h3>' + esc(s.titre) + '</h3>' + (s.intro ? '<p class="chf-intro">' + esc(s.intro) + '</p>' : '') +
        (s.barres && s.barres.length ? barres(s.barres) : '') + (s.colonnes && s.colonnes.length ? colonnes(s.colonnes) : '') +
        (s.puces && s.puces.length ? '<ul class="chf-puces">' + s.puces.map(function (p) { return '<li>' + esc(p) + '</li>'; }).join('') + '</ul>' : '') +
        (s.source ? '<p class="chf-source">' + esc(s.source) + '</p>' : '') + '</section>';
    }).join('') + '</div>';
    if (pour === 'presse' && d.a_citer && d.a_citer.length) {
      h += '<section class="chf-citer"><h3>À reprendre tel quel</h3><ul>' + d.a_citer.map(function (p) { return '<li>' + esc(p) + '</li>'; }).join('') + '</ul></section>';
    }
    if (d.mentions) h += '<p class="chf-mentions">' + esc(d.mentions) + '</p>';
    return h + '</div>';
  }

  window.FLORE_CHIFFRES = { suivre: suivre, html: html, demo: demo };
})();
