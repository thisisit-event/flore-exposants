// FLORE 2027 · Document signé en PDF, généré dans le navigateur (rien n'est envoyé)
// Le même fichier vit dans flore-exposants (espace exposant) et flore-admin (Dashboard) : le garder identique.
// Texte (markdown simple) : le document est recomposé page par page, puis le bloc de signature.
// PDF : les pages d'origine, puis une page « Certificat de signature » (pdf-lib).
// Le bloc de signature : signataire, structure, date et heure de Paris, compte, image de la signature, version, empreinte SHA-256.
(function () {
  'use strict';
  var LIBS = {
    jspdf: 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
    pdflib: 'https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js'
  };
  var MARINE = [21, 57, 91], ENCRE = [18, 38, 61], DOUX = [78, 95, 114], TRAIT = [201, 193, 177];

  // Empreintes : si le fichier extérieur change d'un seul octet, le navigateur le refuse
  var EMPREINTES = { 'jspdf.umd.min.js': 'sha384-JcnsjUPPylna1s1fvi1u12X5qjY5OL56iySh75FdtrwhO/SWXgMjoVqcKyIIWOLk', 'pdf-lib.min.js': 'sha384-weMABwrltA6jWR8DDe9Jp5blk+tZQh7ugpCsF3JwSA53WZM9/14PjS5LAJNHNjAI' };
  function chargerScript(src) {
    chargerScript.cache = chargerScript.cache || {};
    if (!chargerScript.cache[src]) chargerScript.cache[src] = new Promise(function (ok, ko) {
      var s = document.createElement('script'); s.src = src; s.integrity = EMPREINTES[src.split('/').pop()] || ''; s.crossOrigin = 'anonymous'; s.onload = ok;
      s.onerror = function () { delete chargerScript.cache[src]; ko(new Error('Le générateur de PDF ne répond pas. Vérifiez votre connexion et réessayez.')); };
      document.head.appendChild(s);
    });
    return chargerScript.cache[src];
  }
  // Texte accepté par les polices standard des PDF (Latin-1, guillemets, apostrophes, euro)
  var SP = new RegExp('[' + String.fromCharCode(0x202f, 0xa0) + ']', 'g');
  function plain(x) {
    return String(x == null ? '' : x).replace(SP, ' ').replace(/→/g, '->').replace(/•/g, '-').replace(/[–—]/g, '-')
      .replace(/[^\x20-\x7e\xa0-\xffŒœ‘’“”…€\n]/g, '');
  }
  function enLigne(t) { return plain(String(t).replace(/\*\*([^*]+)\*\*/g, '$1').replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1$2').replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '$1 ($2)')); }
  function dateHeure(iso) {
    var d = new Date(iso);
    var j = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' }).format(d).replace(/^1 /, '1er ');
    var h = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Europe/Paris' }).format(d);
    return { jour: j, heure: h.replace(':', 'h').replace(/:(\d\d)$/, ' et $1 s') };
  }
  function nomFichier(o) {
    var base = String(o.titre || 'document').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'document';
    var qui = String(o.structure || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
    return 'FLORE-' + base + '-v' + o.version + (qui ? '-' + qui : '') + '-signe.pdf';
  }

  // Le bloc de signature, à partir de y ; renvoie la hauteur utilisée
  function blocSignature(doc, o, x, y, larg) {
    var s = o.signature, dh = dateHeure(s.signe_le), y0 = y;
    doc.setDrawColor.apply(doc, TRAIT); doc.setLineWidth(0.3);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor.apply(doc, MARINE);
    doc.text('Signature électronique', x, y); y += 6;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor.apply(doc, ENCRE);
    var lignes = [
      'Lu et accepté par ' + s.signataire_nom + (s.signataire_fonction ? ', ' + s.signataire_fonction : '') + (o.structure ? ', pour ' + o.structure : '') + '.',
      'Signé le ' + dh.jour + ' à ' + dh.heure + ' (heure de Paris), depuis le compte ' + s.email + '.',
      'Document : ' + o.titre + ', version ' + o.version + (o.publie_le ? ', publiée le ' + dateHeure(o.publie_le).jour : '') + '.'
    ];
    lignes.forEach(function (l) { doc.splitTextToSize(plain(l), larg).forEach(function (t) { doc.text(t, x, y); y += 4.6; }); });
    y += 2;
    var hImg = 24, lImg = 70;
    doc.rect(x, y, lImg, hImg);
    if (o.image) {
      try {
        var p = doc.getImageProperties(o.image), r = Math.min((lImg - 4) / p.width, (hImg - 4) / p.height);
        var w = p.width * r, hh = p.height * r;
        doc.addImage(o.image, 'PNG', x + (lImg - w) / 2, y + (hImg - hh) / 2, w, hh);
      } catch (e) { /* image illisible : le cadre reste vide */ }
    }
    doc.setFontSize(8); doc.setTextColor.apply(doc, DOUX);
    doc.text(plain(s.signataire_nom), x + lImg + 4, y + hImg - 2);
    y += hImg + 6;
    doc.setFontSize(8.5); doc.setTextColor.apply(doc, ENCRE);
    doc.text('Empreinte SHA-256 du document signé :', x, y); y += 4.2;
    doc.setFont('courier', 'normal'); doc.setFontSize(8.5);
    doc.text(String(s.empreinte || '').slice(0, 32), x, y); y += 3.8;
    doc.text(String(s.empreinte || '').slice(32), x, y); y += 5;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor.apply(doc, DOUX);
    var note = 'Signature électronique simple. FLORE conserve, sans modification possible, la version signée, son empreinte, la date, le compte, l\'image de la signature'
      + (s.user_agent ? ' et le navigateur utilisé (' + (String(s.user_agent).length > 140 ? String(s.user_agent).slice(0, 140) + '…' : s.user_agent) + ')' : '') + '.';
    doc.splitTextToSize(plain(note), larg).forEach(function (t) { doc.text(t, x, y); y += 3.4; });
    return y - y0;
  }

  function pied(doc, o) {
    var n = doc.getNumberOfPages();
    for (var i = 1; i <= n; i++) {
      doc.setPage(i);
      doc.setDrawColor.apply(doc, TRAIT); doc.setLineWidth(0.2); doc.line(18, 284, 192, 284);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor.apply(doc, DOUX);
      doc.text(plain('FLORE Festival 2027 · ' + o.titre + ' · version ' + o.version + ' · signé par ' + o.signature.signataire_nom), 18, 288.5, { maxWidth: 150 });
      doc.text(i + ' / ' + n, 192, 288.5, { align: 'right' });
    }
  }
  function entete(doc, o, sous) {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor.apply(doc, MARINE);
    doc.text('FLORE FESTIVAL 2027', 18, 16);
    doc.setFont('helvetica', 'normal'); doc.setTextColor.apply(doc, DOUX);
    doc.text(plain(sous), 192, 16, { align: 'right' });
    doc.setDrawColor.apply(doc, MARINE); doc.setLineWidth(0.5); doc.line(18, 19, 192, 19);
  }

  // Document texte : titre, texte recomposé, bloc de signature
  function pdfTexte(o) {
    var jsPDF = window.jspdf.jsPDF, doc = new jsPDF({ unit: 'mm', format: 'a4' });
    var X = 18, L = 174, BAS = 276, y;
    entete(doc, o, 'Document signé électroniquement');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(17); doc.setTextColor.apply(doc, ENCRE);
    y = 30;
    doc.splitTextToSize(plain(o.titre), L).forEach(function (t) { doc.text(t, X, y); y += 7.5; });
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor.apply(doc, DOUX);
    doc.text(plain('Version ' + o.version + (o.publie_le ? ', publiée le ' + dateHeure(o.publie_le).jour : '') + (o.structure ? ' · ' + o.structure : '')), X, y); y += 8;
    function place(h) { if (y + h > BAS) { doc.addPage(); entete(doc, o, o.titre); y = 28; } }
    var lignes = String(o.contenu || '').replace(/\r\n?/g, '\n').split('\n');
    lignes.forEach(function (l) {
      var m;
      if (!l.trim()) { y += 2.4; return; }
      if (/^\s*(-{3,}|\*{3,})\s*$/.test(l)) { place(5); doc.setDrawColor.apply(doc, TRAIT); doc.line(X, y, X + L, y); y += 4; return; }
      if ((m = l.match(/^(#{1,3})\s+(.*)$/))) {
        var taille = [0, 13.5, 12, 11][m[1].length];
        doc.setFont('helvetica', 'bold'); doc.setFontSize(taille); doc.setTextColor.apply(doc, m[1].length === 1 ? MARINE : ENCRE);
        var tt = doc.splitTextToSize(enLigne(m[2]), L);
        place(tt.length * taille * 0.45 + 4); y += 2;
        tt.forEach(function (t) { doc.text(t, X, y); y += taille * 0.45; }); y += 1.5;
        return;
      }
      var retrait = 0, puce = '';
      if ((m = l.match(/^\s*[-*]\s+(.*)$/))) { retrait = 5; puce = '-'; l = m[1]; }
      else if ((m = l.match(/^\s*(\d+)[.)]\s+(.*)$/))) { retrait = 6; puce = m[1] + '.'; l = m[2]; }
      else if ((m = l.match(/^\s*>\s?(.*)$/))) { retrait = 4; l = m[1]; }
      doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor.apply(doc, ENCRE);
      doc.splitTextToSize(enLigne(l.trim()), L - retrait).forEach(function (t, i) {
        place(5);
        if (i === 0 && puce) doc.text(puce, X, y);
        doc.text(t, X + retrait, y); y += 4.7;
      });
    });
    y += 6;
    if (y + 78 > BAS) { doc.addPage(); entete(doc, o, o.titre); y = 30; }
    doc.setDrawColor.apply(doc, TRAIT); doc.setLineWidth(0.3); doc.line(X, y - 4, X + L, y - 4);
    blocSignature(doc, o, X, y + 2, L);
    pied(doc, o);
    return doc;
  }

  // Page « Certificat de signature » seule (pour un document PDF)
  function pdfCertificat(o) {
    var jsPDF = window.jspdf.jsPDF, doc = new jsPDF({ unit: 'mm', format: 'a4' });
    entete(doc, o, 'Certificat de signature');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(17); doc.setTextColor.apply(doc, ENCRE);
    var y = 30;
    doc.splitTextToSize(plain(o.titre), 174).forEach(function (t) { doc.text(t, 18, y); y += 7.5; });
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor.apply(doc, DOUX);
    doc.splitTextToSize(plain('Ce certificat suit les ' + (o.pagesOrigine || '') + ' page(s) du document d\'origine, reproduites sans modification. L\'empreinte ci-dessous est celle du fichier PDF signé.'), 174)
      .forEach(function (t) { doc.text(t, 18, y); y += 4.6; });
    blocSignature(doc, o, 18, y + 8, 174);
    pied(doc, o);
    return doc;
  }

  // o : { titre, version, publie_le, contenu | pdf (ArrayBuffer), structure, image (data URL PNG),
  //       signature: { signataire_nom, signataire_fonction, email, signe_le, empreinte, user_agent } }
  async function generer(o) {
    await chargerScript(LIBS.jspdf);
    if (!o.pdf) return pdfTexte(o).output('blob');
    await chargerScript(LIBS.pdflib);
    var PL = window.PDFLib, out = await PL.PDFDocument.create();
    var src = await PL.PDFDocument.load(o.pdf, { ignoreEncryption: true });
    o.pagesOrigine = src.getPageCount();
    (await out.copyPages(src, src.getPageIndices())).forEach(function (p) { out.addPage(p); });
    var cert = await PL.PDFDocument.load(pdfCertificat(o).output('arraybuffer'));
    (await out.copyPages(cert, cert.getPageIndices())).forEach(function (p) { out.addPage(p); });
    out.setTitle(plain(o.titre + ' (signé)')); out.setProducer('FLORE Festival');
    return new Blob([await out.save()], { type: 'application/pdf' });
  }

  // Empreinte SHA-256 (hexadécimal) d'un texte (UTF-8) ou d'octets
  async function empreinte(donnees) {
    var octets = typeof donnees === 'string' ? new TextEncoder().encode(donnees) : donnees;
    var h = await crypto.subtle.digest('SHA-256', octets);
    return Array.prototype.map.call(new Uint8Array(h), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
  }

  function telecharger(blob, nom) {
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nom;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
  }

  window.FLORE_SIGNATURE_PDF = { generer: generer, empreinte: empreinte, nomFichier: nomFichier, telecharger: telecharger };
})();
