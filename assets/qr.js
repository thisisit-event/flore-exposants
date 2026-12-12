/* Encodeur QR code minimal (mode octets, correction M, versions 1 à 10 : jusqu'à 213 octets).
   Écrit pour FLORE, sans dépendance : sert aux QR codes des fiches exposants (stand, visuels).
   Construction conforme à la norme ISO/IEC 18004 (même déroulé que la référence de Nayuki). */
(function () {
  'use strict';
  // Par version (indice = version) : [octets de correction par bloc, [taille des blocs de données…]]
  var BLOCS = [null,
    [10, [16]], [16, [28]], [26, [44]], [18, [32, 32]], [24, [43, 43]],
    [16, [27, 27, 27, 27]], [18, [31, 31, 31, 31]], [22, [38, 38, 39, 39]],
    [22, [36, 36, 36, 37, 37]], [26, [43, 43, 43, 43, 44]]];
  var ALIGN = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

  function mult(x, y) {
    var z = 0;
    for (var i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11D); z ^= ((y >>> i) & 1) * x; }
    return z & 0xFF;
  }
  function diviseur(deg) {
    var r = []; for (var i = 0; i < deg - 1; i++) r.push(0); r.push(1);
    var racine = 1;
    for (i = 0; i < deg; i++) {
      for (var j = 0; j < r.length; j++) { r[j] = mult(r[j], racine); if (j + 1 < r.length) r[j] ^= r[j + 1]; }
      racine = mult(racine, 2);
    }
    return r;
  }
  function reste(donnees, div) {
    var r = div.map(function () { return 0; });
    donnees.forEach(function (b) {
      var f = b ^ r.shift(); r.push(0);
      div.forEach(function (c, i) { r[i] ^= mult(c, f); });
    });
    return r;
  }
  function bit(x, i) { return ((x >>> i) & 1) !== 0; }

  function matrice(texte) {
    var octets = Array.from(new TextEncoder().encode(String(texte)));
    var v, cap;
    for (v = 1; v <= 10; v++) {
      cap = BLOCS[v][1].reduce(function (a, b) { return a + b; }, 0);
      if (4 + (v < 10 ? 8 : 16) + 8 * octets.length <= cap * 8) break;
    }
    if (v > 10) throw new Error('Texte trop long pour le QR code');
    // Flux de bits : mode octets, longueur, données, terminaison, remplissage
    var bits = [];
    function ajoute(val, n) { for (var i = n - 1; i >= 0; i--) bits.push((val >>> i) & 1); }
    ajoute(4, 4); ajoute(octets.length, v < 10 ? 8 : 16);
    octets.forEach(function (b) { ajoute(b, 8); });
    ajoute(0, Math.min(4, cap * 8 - bits.length));
    ajoute(0, (8 - bits.length % 8) % 8);
    var mots = [];
    for (var i = 0; i < bits.length; i += 8) { var o = 0; for (var k = 0; k < 8; k++) o = (o << 1) | bits[i + k]; mots.push(o); }
    for (var pad = 0xEC; mots.length < cap; pad ^= 0xEC ^ 0x11) mots.push(pad);
    // Blocs, correction d'erreurs, entrelacement
    var nec = BLOCS[v][0], div = diviseur(nec), blocs = [], pos = 0;
    BLOCS[v][1].forEach(function (n) { var d = mots.slice(pos, pos + n); pos += n; blocs.push({ d: d, e: reste(d, div) }); });
    var flux = [], max = Math.max.apply(null, BLOCS[v][1]);
    for (i = 0; i < max; i++) blocs.forEach(function (b) { if (i < b.d.length) flux.push(b.d[i]); });
    for (i = 0; i < nec; i++) blocs.forEach(function (b) { flux.push(b.e[i]); });

    var n = 17 + 4 * v, m = [], fn = [];
    for (i = 0; i < n; i++) { m.push(new Array(n).fill(false)); fn.push(new Array(n).fill(false)); }
    function pose(x, y, noir) { m[y][x] = noir; fn[y][x] = true; }
    // Motifs de synchronisation, de repérage, d'alignement
    for (i = 0; i < n; i++) { pose(6, i, i % 2 === 0); pose(i, 6, i % 2 === 0); }
    [[3, 3], [n - 4, 3], [3, n - 4]].forEach(function (c) {
      for (var dy = -4; dy <= 4; dy++) for (var dx = -4; dx <= 4; dx++) {
        var d = Math.max(Math.abs(dx), Math.abs(dy)), xx = c[0] + dx, yy = c[1] + dy;
        if (xx >= 0 && xx < n && yy >= 0 && yy < n) pose(xx, yy, d !== 2 && d !== 4);
      }
    });
    var al = ALIGN[v], na = al.length;
    for (i = 0; i < na; i++) for (var j = 0; j < na; j++) {
      if ((i === 0 && j === 0) || (i === 0 && j === na - 1) || (i === na - 1 && j === 0)) continue;
      for (var dy2 = -2; dy2 <= 2; dy2++) for (var dx2 = -2; dx2 <= 2; dx2++) pose(al[i] + dx2, al[j] + dy2, Math.max(Math.abs(dx2), Math.abs(dy2)) !== 1);
    }
    function format(masque) {
      var d = (0 << 3) | masque, r = d; // niveau M = 00
      for (var i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
      var b = ((d << 10) | r) ^ 0x5412;
      for (i = 0; i <= 5; i++) pose(8, i, bit(b, i));
      pose(8, 7, bit(b, 6)); pose(8, 8, bit(b, 7)); pose(7, 8, bit(b, 8));
      for (i = 9; i < 15; i++) pose(14 - i, 8, bit(b, i));
      for (i = 0; i < 8; i++) pose(n - 1 - i, 8, bit(b, i));
      for (i = 8; i < 15; i++) pose(8, n - 15 + i, bit(b, i));
      pose(8, n - 8, true);
    }
    format(0);
    if (v >= 7) {
      var r = v;
      for (i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1F25);
      var vb = (v << 12) | r;
      for (i = 0; i < 18; i++) { var a = n - 11 + i % 3, b2 = Math.floor(i / 3); pose(a, b2, bit(vb, i)); pose(b2, a, bit(vb, i)); }
    }
    // Données en zigzag
    var idx = 0;
    for (var droite = n - 1; droite >= 1; droite -= 2) {
      if (droite === 6) droite = 5;
      for (var vert = 0; vert < n; vert++) for (j = 0; j < 2; j++) {
        var x = droite - j, haut = ((droite + 1) & 2) === 0, y = haut ? n - 1 - vert : vert;
        if (!fn[y][x] && idx < flux.length * 8) { m[y][x] = bit(flux[idx >>> 3], 7 - (idx & 7)); idx++; }
      }
    }
    // Masques : on garde celui qui a la plus faible pénalité
    function masquer(k) {
      for (var y = 0; y < n; y++) for (var x = 0; x < n; x++) {
        if (fn[y][x]) continue;
        var inv;
        switch (k) {
          case 0: inv = (x + y) % 2 === 0; break;
          case 1: inv = y % 2 === 0; break;
          case 2: inv = x % 3 === 0; break;
          case 3: inv = (x + y) % 3 === 0; break;
          case 4: inv = (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0; break;
          case 5: inv = (x * y % 2 + x * y % 3) === 0; break;
          case 6: inv = (x * y % 2 + x * y % 3) % 2 === 0; break;
          default: inv = ((x + y) % 2 + x * y % 3) % 2 === 0;
        }
        if (inv) m[y][x] = !m[y][x];
      }
    }
    function penalite() {
      var p = 0, noirs = 0, y, x;
      function ligne(get) {
        var s = 0, run = 1, seq = [];
        for (var i = 0; i < n; i++) seq.push(get(i));
        for (i = 1; i <= n; i++) {
          if (i < n && seq[i] === seq[i - 1]) run++;
          else { if (run >= 5) s += 3 + run - 5; run = 1; }
        }
        var motif = [1, 0, 1, 1, 1, 0, 1];
        for (i = 0; i + 7 <= n; i++) {
          var ok = true;
          for (var k = 0; k < 7; k++) if ((seq[i + k] ? 1 : 0) !== motif[k]) { ok = false; break; }
          if (!ok) continue;
          var avant = i >= 4 && !seq[i - 1] && !seq[i - 2] && !seq[i - 3] && !seq[i - 4];
          var apres = i + 11 <= n && !seq[i + 7] && !seq[i + 8] && !seq[i + 9] && !seq[i + 10];
          if (avant || apres) s += 40;
        }
        return s;
      }
      for (y = 0; y < n; y++) p += ligne(function (i) { return m[y][i]; });
      for (x = 0; x < n; x++) p += ligne(function (i) { return m[i][x]; });
      for (y = 0; y < n - 1; y++) for (x = 0; x < n - 1; x++) {
        var c = m[y][x];
        if (c === m[y][x + 1] && c === m[y + 1][x] && c === m[y + 1][x + 1]) p += 3;
      }
      for (y = 0; y < n; y++) for (x = 0; x < n; x++) if (m[y][x]) noirs++;
      p += Math.floor(Math.abs(noirs * 20 - n * n * 10) / (n * n)) * 10;
      return p;
    }
    var meilleur = 0, min = Infinity;
    for (var k2 = 0; k2 < 8; k2++) {
      masquer(k2); format(k2);
      var pe = penalite();
      if (pe < min) { min = pe; meilleur = k2; }
      masquer(k2);
    }
    masquer(meilleur); format(meilleur);
    return { taille: n, version: v, modules: m };
  }

  // Dessine le QR code dans un contexte 2D : carré de côté `cote`, marge de 4 modules comprise
  function dessiner(ctx, texte, x, y, cote, encre, fond) {
    var q = matrice(texte), total = q.taille + 8, t = cote / total;
    if (fond) { ctx.fillStyle = fond; ctx.fillRect(x, y, cote, cote); }
    ctx.fillStyle = encre || '#000';
    for (var r = 0; r < q.taille; r++) for (var c = 0; c < q.taille; c++) {
      if (q.modules[r][c]) ctx.fillRect(Math.floor(x + (c + 4) * t), Math.floor(y + (r + 4) * t), Math.ceil(t), Math.ceil(t));
    }
    return q;
  }

  var api = { matrice: matrice, dessiner: dessiner };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.FLORE_QR = api;
})();
