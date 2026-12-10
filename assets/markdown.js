// FLORE 2027 · Rendu markdown simple et sûr (le HTML saisi est toujours échappé)
// Titres #, gras **, italique *, liens [texte](https://…), listes - et 1., citations >, séparateurs ---.
(function () {
  'use strict';
  function echapper(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function enLigne(t) {
    t = echapper(t);
    t = t.replace(/\[([^\]]+)\]\(((?:https?:\/\/|mailto:)[^)\s]+)\)/g, function (m, texte, url) {
      return '<a href="' + url + '" target="_blank" rel="noopener">' + texte + '</a>';
    });
    t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    t = t.replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
    return t;
  }
  function rendre(md) {
    var lignes = String(md || '').replace(/\r\n?/g, '\n').split('\n');
    var html = [], para = [], liste = null;
    function fermerPara() { if (para.length) { html.push('<p>' + para.map(enLigne).join('<br>') + '</p>'); para = []; } }
    function fermerListe() { if (liste) { html.push('<' + liste.type + '>' + liste.items.map(function (i) { return '<li>' + enLigne(i) + '</li>'; }).join('') + '</' + liste.type + '>'); liste = null; } }
    lignes.forEach(function (l) {
      var m;
      if (!l.trim()) { fermerPara(); fermerListe(); return; }
      if ((m = l.match(/^(#{1,3})\s+(.*)$/))) { fermerPara(); fermerListe(); html.push('<h' + m[1].length + '>' + enLigne(m[2]) + '</h' + m[1].length + '>'); return; }
      if (/^\s*(-{3,}|\*{3,})\s*$/.test(l)) { fermerPara(); fermerListe(); html.push('<hr>'); return; }
      if ((m = l.match(/^\s*>\s?(.*)$/))) { fermerPara(); fermerListe(); html.push('<blockquote>' + enLigne(m[1]) + '</blockquote>'); return; }
      if ((m = l.match(/^\s*[-*]\s+(.*)$/))) { fermerPara(); if (!liste || liste.type !== 'ul') { fermerListe(); liste = { type: 'ul', items: [] }; } liste.items.push(m[1]); return; }
      if ((m = l.match(/^\s*\d+[.)]\s+(.*)$/))) { fermerPara(); if (!liste || liste.type !== 'ol') { fermerListe(); liste = { type: 'ol', items: [] }; } liste.items.push(m[1]); return; }
      fermerListe(); para.push(l.trim());
    });
    fermerPara(); fermerListe();
    return html.join('\n');
  }
  window.FLORE_MD = { rendre: rendre, echapper: echapper };
})();
