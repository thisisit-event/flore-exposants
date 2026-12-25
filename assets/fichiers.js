// FLORE 2027 · Espace exposant · Compression des fichiers dans le navigateur, avant l'envoi
// Objectif : moins de 1 Mo par fichier (à la manière de Squoosh).
// - Images : 2 000 px maximum sur le plus grand côté, JPEG à qualité abaissée par paliers jusqu'à passer
//   sous 1 Mo (puis dimensions réduites si besoin). PNG gardé seulement pour un logo réellement transparent.
//   HEIC (iPhone) converti en JPEG.
// - PDF : envoyés tels quels ; au-delà de 1 Mo, l'interface propose plutôt une photo de chaque page.
//   Limite dure : 10 Mo.
(function () {
  'use strict';
  var CIBLE = 1024 * 1024;            // 1 Mo
  var MAX = 10 * 1024 * 1024;         // 10 Mo, limite du stockage
  var COTE_MAX = 2000;
  var QUALITES = [0.85, 0.78, 0.7, 0.62, 0.54, 0.46, 0.38];
  var TROP = 'Ce fichier dépasse 10 Mo. Envoyez une version plus légère ou une photo de chaque page.';
  var FORMAT = 'Format non accepté. Envoyez un PDF ou une photo (JPG, PNG ou HEIC).';
  var HEIC2ANY = 'https://cdn.jsdelivr.net/npm/heic2any@0.0.4/dist/heic2any.min.js';

  function estHeic(f) { return /image\/hei[cf]/i.test(f.type) || /\.(heic|heif)$/i.test(f.name || ''); }
  function estPdf(f) { return f.type === 'application/pdf' || /\.pdf$/i.test(f.name || ''); }
  function estImage(f) { return /^image\/(jpeg|png)$/i.test(f.type) || /\.(jpe?g|png)$/i.test(f.name || ''); }
  function mo(n) { return (n / 1048576).toLocaleString('fr-FR', { maximumFractionDigits: n < 1048576 ? 2 : 1 }) + ' Mo'; }

  function chargerScript(src) {
    return new Promise(function (ok, ko) {
      var s = document.createElement('script');
      s.src = src; s.integrity = 'sha384-OTofQ0MEeiSgh62havBcemCIK0gqj809wX6UA0uPISNMRnR6NZyCdGzX3SbLrgwL'; s.crossOrigin = 'anonymous'; s.onload = ok; s.onerror = function () { ko(new Error('Conversion indisponible.')); };
      document.head.appendChild(s);
    });
  }
  async function heicVersJpeg(f) {
    if (!window.heic2any) await chargerScript(HEIC2ANY);
    var r = await window.heic2any({ blob: f, toType: 'image/jpeg', quality: 0.9 });
    return Array.isArray(r) ? r[0] : r;
  }
  function chargerImage(blob) {
    return new Promise(function (ok, ko) {
      var img = new Image();
      img.onload = function () { ok(img); };
      img.onerror = function () { ko(new Error('Cette image ne peut pas être lue. Essayez un autre format.')); };
      img.src = URL.createObjectURL(blob);
    });
  }
  async function decoder(blob) {
    try { return await createImageBitmap(blob, { imageOrientation: 'from-image' }); }
    catch (e) { return chargerImage(blob); }
  }
  function dessiner(img, largeur, hauteur, fondBlanc) {
    var c = document.createElement('canvas');
    c.width = largeur; c.height = hauteur;
    var ctx = c.getContext('2d');
    if (fondBlanc) { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, largeur, hauteur); }
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, largeur, hauteur);
    return c;
  }
  function versBlob(canvas, type, qualite) { return new Promise(function (ok) { canvas.toBlob(ok, type, qualite); }); }
  // Un logo PNG est-il vraiment transparent ? (au moins un pixel non opaque)
  function aTransparence(img) {
    var w = Math.min(img.width, 400), h = Math.round(img.height * w / img.width) || 1;
    var d = dessiner(img, w, h, false).getContext('2d').getImageData(0, 0, w, h).data;
    for (var i = 3; i < d.length; i += 4) if (d[i] < 250) return true;
    return false;
  }

  // Compresse une image (blob déjà décodable) sous la cible
  async function compresserImage(blob, rubrique, typeEntree) {
    var img = await decoder(blob);
    var garderPng = rubrique === 'logo' && typeEntree === 'image/png' && aTransparence(img);
    var ratio = Math.min(1, COTE_MAX / Math.max(img.width, img.height));
    // Déjà léger et aux bonnes dimensions : on garde l'original (sauf PNG non transparent, converti en JPEG)
    if (ratio === 1 && blob.size <= CIBLE && (typeEntree === 'image/jpeg' || garderPng)) {
      return { blob: blob, type: typeEntree, ext: garderPng ? 'png' : 'jpg' };
    }
    var w = Math.round(img.width * ratio), h = Math.round(img.height * ratio), sortie = null;
    for (var essai = 0; essai < 6; essai++) {
      var canvas = dessiner(img, w, h, !garderPng);
      if (garderPng) {
        sortie = await versBlob(canvas, 'image/png');
        if (sortie && sortie.size <= CIBLE) break;
      } else {
        for (var i = 0; i < QUALITES.length; i++) {
          sortie = await versBlob(canvas, 'image/jpeg', QUALITES[i]);
          if (sortie && sortie.size <= CIBLE) break;
        }
        if (sortie && sortie.size <= CIBLE) break;
      }
      // Toujours trop lourd : on réduit les dimensions et on recommence
      w = Math.round(w * 0.8); h = Math.round(h * 0.8);
      if (Math.max(w, h) < 600) break;
    }
    if (!sortie) throw new Error('Cette image ne peut pas être préparée. Essayez un autre format.');
    return { blob: sortie, type: garderPng ? 'image/png' : 'image/jpeg', ext: garderPng ? 'png' : 'jpg' };
  }

  // Renvoie { blob, type, ext, avant, apres, lourd } prêt à envoyer, ou lève une erreur au message clair.
  // lourd = PDF de plus de 1 Mo : l'interface propose alors d'envoyer plutôt des photos des pages.
  async function preparer(f, rubrique) {
    if (estPdf(f)) {
      if (f.size > MAX) throw new Error(TROP);
      return { blob: f, type: 'application/pdf', ext: 'pdf', avant: f.size, apres: f.size, lourd: f.size > CIBLE };
    }
    var blob = f, type = f.type;
    if (estHeic(f)) {
      try { blob = await heicVersJpeg(f); type = 'image/jpeg'; }
      catch (e) {
        if (f.size > MAX) throw new Error(TROP);
        return { blob: f, type: 'image/heic', ext: 'heic', avant: f.size, apres: f.size };
      }
    } else if (!estImage(f)) {
      throw new Error(FORMAT);
    }
    if (!type || !/^image\/(jpeg|png)$/.test(type)) type = /\.png$/i.test(f.name || '') ? 'image/png' : 'image/jpeg';
    var r = await compresserImage(blob, rubrique, type);
    if (r.blob.size > MAX) throw new Error(TROP);
    r.avant = f.size; r.apres = r.blob.size;
    return r;
  }

  function nomFichier(nomOriginal, ext) {
    var base = String(nomOriginal || 'fichier').replace(/\.[^.]+$/, '')
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'fichier';
    return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6) + '-' + base + '.' + ext;
  }

  window.FLORE_FICHIERS = { preparer: preparer, nomFichier: nomFichier, mo: mo, CIBLE: CIBLE, MAX: MAX };
})();
