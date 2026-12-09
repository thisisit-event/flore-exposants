// FLORE 2027 · Espace exposant · Préparation des fichiers avant l'envoi
// Photos réduites à 2 000 px (JPEG qualité 0,8), HEIC converti en JPEG, PDF envoyés tels quels.
(function () {
  'use strict';
  var MAX = 10 * 1024 * 1024;
  var TROP = 'Ce fichier dépasse 10 Mo. Envoyez une version plus légère ou une photo de chaque page.';
  var FORMAT = 'Format non accepté. Envoyez un PDF ou une photo (JPG, PNG ou HEIC).';
  var HEIC2ANY = 'https://cdn.jsdelivr.net/npm/heic2any@0.0.4/dist/heic2any.min.js';

  function estHeic(f) { return /image\/hei[cf]/i.test(f.type) || /\.(heic|heif)$/i.test(f.name || ''); }
  function estPdf(f) { return f.type === 'application/pdf' || /\.pdf$/i.test(f.name || ''); }

  function chargerScript(src) {
    return new Promise(function (ok, ko) {
      var s = document.createElement('script');
      s.src = src; s.onload = ok; s.onerror = function () { ko(new Error('Conversion indisponible.')); };
      document.head.appendChild(s);
    });
  }

  async function heicVersJpeg(f) {
    if (!window.heic2any) await chargerScript(HEIC2ANY);
    var r = await window.heic2any({ blob: f, toType: 'image/jpeg', quality: 0.8 });
    return Array.isArray(r) ? r[0] : r;
  }

  function chargerImage(blob) {
    return new Promise(function (ok, ko) {
      var url = URL.createObjectURL(blob), img = new Image();
      img.onload = function () { ok(img); };
      img.onerror = function () { ko(new Error('Cette image ne peut pas être lue. Essayez un autre format.')); };
      img.src = url;
    });
  }

  async function reduire(blob, typeEntree, garderPng) {
    var img;
    try { img = await createImageBitmap(blob, { imageOrientation: 'from-image' }); }
    catch (e) { img = await chargerImage(blob); }
    var w = img.width, h = img.height;
    var ratio = Math.min(1, 2000 / Math.max(w, h));
    if (ratio === 1 && blob.size <= 1.5 * 1024 * 1024) return { blob: blob, type: typeEntree };
    var cw = Math.round(w * ratio), ch = Math.round(h * ratio);
    var canvas = document.createElement('canvas');
    canvas.width = cw; canvas.height = ch;
    var ctx = canvas.getContext('2d');
    var typeSortie = garderPng ? 'image/png' : 'image/jpeg';
    if (!garderPng) { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, cw, ch); }
    ctx.drawImage(img, 0, 0, cw, ch);
    var sortie = await new Promise(function (ok) { canvas.toBlob(ok, typeSortie, 0.8); });
    if (!sortie) return { blob: blob, type: typeEntree };
    return { blob: sortie, type: typeSortie };
  }

  // Renvoie { blob, type, ext } prêt à envoyer, ou lève une erreur au message clair
  async function preparer(f, rubrique) {
    if (estPdf(f)) {
      if (f.size > MAX) throw new Error(TROP);
      return { blob: f, type: 'application/pdf', ext: 'pdf' };
    }
    var blob = f, type = f.type;
    if (estHeic(f)) {
      try { blob = await heicVersJpeg(f); type = 'image/jpeg'; }
      catch (e) {
        if (f.size > MAX) throw new Error(TROP);
        return { blob: f, type: 'image/heic', ext: 'heic' };
      }
    } else if (type !== 'image/jpeg' && type !== 'image/png') {
      throw new Error(FORMAT);
    }
    var r = await reduire(blob, type, type === 'image/png' && rubrique === 'logo');
    if (r.blob.size > MAX) throw new Error(TROP);
    return { blob: r.blob, type: r.type, ext: r.type === 'image/png' ? 'png' : 'jpg' };
  }

  function nomFichier(nomOriginal, ext) {
    var base = String(nomOriginal || 'fichier').replace(/\.[^.]+$/, '')
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'fichier';
    return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6) + '-' + base + '.' + ext;
  }

  window.FLORE_FICHIERS = { preparer: preparer, nomFichier: nomFichier, MAX: MAX };
})();
