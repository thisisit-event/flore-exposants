// FLORE 2027 · Espace exposant · Documents à signer, en tête de « Mes engagements » (#/engagements et #/engagements/<code> ;
// les anciennes adresses #/signer et #/signer/<code> y mènent). Une seule façon de s'engager sur chaque point :
// la CGV signée vaut acceptation des CGV, la charte alimentaire signée vaut déclaration sur l'honneur (trigger en base).
// L'exposant lit le document (texte ou PDF), coche « J'ai lu et j'accepte », signe au doigt ou à la souris, puis « Signer ».
// La base (migration signatures_documents) vérifie la version et l'empreinte SHA-256 lues, garde la signature inaltérable.
// Après la signature : « Signé le … par … » et le PDF signé, généré dans le navigateur (assets/signature-pdf.js).
// Signer reste possible après la date de fiche figée. Depuis la vue FLORE (Dashboard), tout se lit, rien ne se signe.
window.FLORE_SIGNATURES = (function () {
  'use strict';
  var K = null;            // outils fournis par app.js : h, remplacer, carte, entetePage, pastille, toast, messageErreur, etat, api, afficher, apercuId
  var D = null;            // { documents, signatures } ; null si la base n'a pas encore les tables
  var PDF = function () { return window.FLORE_SIGNATURE_PDF; };
  var images = {};         // images des signatures déjà lues (URL locales)

  function brancher(kit) { K = kit; }
  async function charger() {
    D = null;
    if (!K || !K.api || !K.api.lireSignatures) return;
    try { D = await K.api.lireSignatures(K.etat.apercu ? K.apercuId : null); }
    catch (e) { D = null; }   // migration pas encore appliquée : la rubrique reste cachée
  }
  function disponible() { return !!(D && (D.documents.length || D.signatures.length)); }
  function documents() {
    return (D ? D.documents.slice() : []).sort(function (a, b) { return (b.obligatoire - a.obligatoire) || (a.ordre - b.ordre) || a.titre.localeCompare(b.titre, 'fr'); });
  }
  function signatureDe(doc) { return D.signatures.find(function (s) { return s.document_id === doc.id && s.version === doc.version; }) || null; }
  function precedente(doc) { return D.signatures.filter(function (s) { return s.document_id === doc.id && s.version < doc.version; })[0] || null; }
  function aSigner() { return D ? documents().filter(function (d) { return !signatureDe(d); }) : []; }
  function nbASigner() { return aSigner().length; }
  // Un document actif de ce code (cgv, charte_alimentaire…) ?
  function actif(code) { return !!(D && D.documents.some(function (d) { return d.code === code; })); }
  // Documents obligatoires, signés ou non (pour l'avancement de « Mes engagements »)
  function obligatoires() { return D ? documents().filter(function (d) { return d.obligatoire; }).map(function (d) { return { code: d.code, titre: d.titre, signe: !!signatureDe(d) }; }) : []; }

  // ------------------------------------------------------------------ Dates
  function jourHeure(iso) {
    var d = new Date(iso);
    var j = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' }).format(d).replace(/^1 /, '1er ');
    var h = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' }).format(d).replace(':', 'h');
    return j + ' à ' + h;
  }
  function jour(iso) { return new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' }).format(new Date(iso)).replace(/^1 /, '1er '); }
  function jourCourt(iso) { return new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', timeZone: 'Europe/Paris' }).format(new Date(iso)); }
  function signePar(s) { return 'Signé le ' + jourHeure(s.signe_le) + ' par ' + s.signataire_nom + (s.signataire_fonction ? ', ' + s.signataire_fonction : '') + '.'; }
  function empreinteCourte(e) { e = String(e || ''); return e.slice(0, 8) + ' … ' + e.slice(-8); }

  // ------------------------------------------------------------------ Signature au doigt (repris du Dashboard, notes de frais)
  // Image rognée au trait (marge de 6 px), pour qu'elle remplisse le cadre du PDF
  function rogner(canvas) {
    var w = canvas.width, h = canvas.height, d = canvas.getContext('2d').getImageData(0, 0, w, h).data;
    var x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 10) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < 0) return null;
    var m = 6; x0 = Math.max(0, x0 - m); y0 = Math.max(0, y0 - m); x1 = Math.min(w - 1, x1 + m); y1 = Math.min(h - 1, y1 + m);
    var c = document.createElement('canvas'); c.width = x1 - x0 + 1; c.height = y1 - y0 + 1;
    c.getContext('2d').drawImage(canvas, x0, y0, c.width, c.height, 0, 0, c.width, c.height);
    return c.toDataURL('image/png');
  }
  function creerPad(canvas, quand) {
    var ctx = canvas.getContext('2d'), ratio = window.devicePixelRatio || 1, trace = false, dernier = null, vide = true, longueur = 0;
    function dim() {
      var r = canvas.getBoundingClientRect();
      canvas.width = Math.max(1, Math.round(r.width * ratio)); canvas.height = Math.max(1, Math.round(r.height * ratio));
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#12263D';
    }
    dim();
    function pos(e) { var r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
    canvas.addEventListener('pointerdown', function (e) {
      e.preventDefault(); try { canvas.setPointerCapture(e.pointerId); } catch (x) { /* rien */ }
      trace = true; dernier = pos(e); vide = false;
      ctx.beginPath(); ctx.moveTo(dernier.x, dernier.y); ctx.lineTo(dernier.x + 0.1, dernier.y + 0.1); ctx.stroke();
    });
    canvas.addEventListener('pointermove', function (e) {
      if (!trace) return;
      var p = pos(e); longueur += Math.hypot(p.x - dernier.x, p.y - dernier.y);
      ctx.beginPath(); ctx.moveTo(dernier.x, dernier.y); ctx.lineTo(p.x, p.y); ctx.stroke(); dernier = p;
    });
    var fin = function () { if (!trace) return; trace = false; quand(vide ? null : rogner(canvas), longueur); };
    canvas.addEventListener('pointerup', fin); canvas.addEventListener('pointercancel', fin); canvas.addEventListener('pointerleave', fin);
    window.addEventListener('resize', function () { if (vide && canvas.isConnected) dim(); });
    return { effacer: function () { ctx.clearRect(0, 0, canvas.width, canvas.height); vide = true; longueur = 0; quand(null, 0); } };
  }

  // ------------------------------------------------------------------ Fichiers
  function blobVersData(blob) { return new Promise(function (ok, ko) { var r = new FileReader(); r.onload = function () { ok(r.result); }; r.onerror = ko; r.readAsDataURL(blob); }); }
  async function urlImage(chemin) {
    if (!images[chemin]) images[chemin] = K.api.lireFichierSignatures(chemin).then(function (b) { return URL.createObjectURL(b); });
    return images[chemin];
  }
  function structure() { var e = K.etat.fiche.exposant; return e.nom_affiche || e.raison_sociale || ''; }

  async function telechargerPdf(sig, doc, bouton) {
    var texte = bouton.textContent;
    bouton.disabled = true; bouton.textContent = 'Préparation du PDF…';
    try {
      var v = doc && doc.version === sig.version ? doc : await K.api.versionSignee(sig.document_id, sig.version);
      if (!v) throw new Error('Cette version n\'est plus lisible. Écrivez-nous à contact@flore-festival.fr.');
      var image = await blobVersData(await K.api.lireFichierSignatures(sig.signature_chemin));
      var pdf = v.pdf_chemin ? await (await K.api.lireFichierSignatures(v.pdf_chemin)).arrayBuffer() : null;
      var o = { titre: sig.titre, version: sig.version, publie_le: v.publie_le, contenu: v.contenu, pdf: pdf, structure: structure(), image: image, signature: sig };
      PDF().telecharger(await PDF().generer(o), PDF().nomFichier(o));
    } catch (e) { K.toast(K.messageErreur(e)); }
    bouton.disabled = false; bouton.textContent = texte;
  }

  // ------------------------------------------------------------------ Dans « Mes engagements » : les documents à signer, en tête
  function codeDemande() { var m = window.FLORE_ROUTE.hash().match(/^#\/(?:engagements|signer)\/([a-z0-9_]+)/); return m ? m[1] : null; }

  function blocs() {
    var h = K.h, docs = documents();
    if (!D) return null;
    if (!docs.length && !D.signatures.length) return null;
    var code = codeDemande();
    var choisi = docs.find(function (d) { return d.code === code; }) || aSigner()[0] || docs[0] || null;
    var reste = aSigner().length;
    var intro = !docs.length ? 'Aucun document à signer pour le moment.'
      : reste ? 'Lisez le document, cochez « J\'ai lu et j\'accepte », signez dans le cadre, puis « Signer ». Signer reste possible à toute date.'
      : 'Tous vos documents sont signés. Vous pouvez télécharger chaque document signé.';
    if (code && choisi) setTimeout(function () { var el = document.getElementById('t-sig-doc'); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'start' }); }, 40);

    var liste = K.carte('Vos documents à signer', [
      h('p', { class: 'discret', text: intro }),
      docs.length > 1 ? h('ul', { class: 'etapes sig-liste' }, docs.map(function (d) {
        var s = signatureDe(d);
        return h('li', null, h('a', { href: window.FLORE_ROUTE.lien('#/engagements/' + d.code), 'aria-current': choisi && d.id === choisi.id ? 'true' : null },
          h('span', { class: 'sig-liste-titre' }, h('span', { text: d.titre }), h('small', { class: 'discret', text: d.obligatoire ? 'Obligatoire' : 'Facultatif' })),
          s ? K.pastille('ok', 'Signé le ' + jourCourt(s.signe_le)) : K.pastille('alerte', 'À signer')));
      })) : null]);

    // Signatures de documents retirés ou de versions précédentes
    var actifs = {}; docs.forEach(function (d) { actifs[d.id] = d; });
    var anciennes = D.signatures.filter(function (s) { var d = actifs[s.document_id]; return !d || s.version !== d.version; });
    var historique = anciennes.length ? K.carte('Historique de vos signatures', [
      h('ul', { class: 'sig-histo' }, anciennes.map(function (s) {
        var b = h('button', { type: 'button', class: 'bouton-lien', text: 'Télécharger' });
        b.addEventListener('click', function () { telechargerPdf(s, null, b); });
        return h('li', null, h('span', null, h('b', { text: s.titre }), h('span', { class: 'discret', text: ' · version ' + s.version + ', signée le ' + jour(s.signe_le) })), b);
      })),
      h('p', { class: 'discret', text: 'Une signature est définitive : elle reste dans votre historique, même quand le document change.' })]) : null;

    return h('div', { class: 'pile sig-zone' }, liste, choisi ? detail(choisi) : null, historique);
  }

  function detail(doc) {
    var h = K.h, s = signatureDe(doc);
    var meta = h('p', { class: 'sig-meta' },
      K.pastille(doc.obligatoire ? 'alerte' : 'neutre', doc.obligatoire ? 'Obligatoire' : 'Facultatif'),
      h('span', { class: 'discret', text: 'Version ' + doc.version + (doc.publie_le ? ', publiée le ' + jour(doc.publie_le) : '') }));
    var lecture = blocLecture(doc, !!s);
    if (s) return h('section', { class: 'carte sig-doc', 'aria-labelledby': 't-sig-doc' }, h('h2', { id: 't-sig-doc', text: doc.titre }), meta, blocSigne(s, doc), lecture);
    return h('section', { class: 'carte sig-doc', 'aria-labelledby': 't-sig-doc' }, h('h2', { id: 't-sig-doc', text: doc.titre }), meta,
      precedente(doc) ? h('div', { class: 'message message-info', text: 'Vous aviez signé la version ' + precedente(doc).version + ' le ' + jour(precedente(doc).signe_le) + '. Ce document a changé : relisez-le et signez la nouvelle version.' }) : null,
      lecture,
      K.etat.apercu ? h('div', { class: 'message message-info', text: 'Vue FLORE : seul l\'exposant peut signer ce document, depuis son espace.' }) : formulaire(doc));
  }

  // Le texte (ou le PDF) à lire ; une fois signé, replié sous « Relire le document »
  function blocLecture(doc, replie) {
    var h = K.h, corps;
    if (doc.pdf_chemin) {
      corps = h('div', { class: 'sig-pdf' }, h('div', { class: 'chargement', text: 'Ouverture du PDF…' }));
      K.api.lireFichierSignatures(doc.pdf_chemin).then(function (b) {
        var u = URL.createObjectURL(new Blob([b], { type: 'application/pdf' }));
        K.remplacer(corps, h('iframe', { class: 'sig-pdf-cadre', src: u + '#view=FitH', title: doc.titre }),
          h('a', { class: 'bouton-lien', href: u, target: '_blank', rel: 'noopener', text: 'Ouvrir le PDF en plein écran' }));
      }).catch(function () { K.remplacer(corps, h('div', { class: 'message message-erreur', text: 'Ce document ne peut pas être ouvert pour le moment. Réessayez dans un instant.' })); });
    } else {
      corps = h('div', { class: 'md sig-texte', tabindex: '0', role: 'document', 'aria-label': 'Texte du document' });
      corps.innerHTML = window.FLORE_MD ? window.FLORE_MD.rendre(doc.contenu || '') : '';
    }
    return replie ? h('details', { class: 'sig-relire' }, h('summary', { text: 'Relire le document' }), corps) : corps;
  }

  function blocSigne(s, doc) {
    var h = K.h;
    var img = h('img', { class: 'sig-image', alt: 'Signature de ' + s.signataire_nom });
    urlImage(s.signature_chemin).then(function (u) { img.src = u; }).catch(function () { img.replaceWith(h('span', { class: 'discret', text: 'Image de la signature indisponible.' })); });
    var b = h('button', { type: 'button', class: 'bouton bouton-secondaire sig-telecharger', text: 'Télécharger le document signé' });
    b.addEventListener('click', function () { telechargerPdf(s, doc, b); });
    return h('div', { class: 'sig-signe' },
      h('div', { class: 'message message-ok', role: 'status', text: signePar(s) }),
      h('div', { class: 'sig-signe-corps' }, img,
        h('p', { class: 'discret' }, 'Version ' + s.version + ' · empreinte SHA-256 ', h('span', { class: 'sig-empreinte', title: s.empreinte, text: empreinteCourte(s.empreinte) }))),
      h('div', { class: 'actions' }, b),
      h('p', { class: 'discret', text: 'Une signature est définitive : elle ne se modifie pas et ne se supprime pas.' }));
  }

  function formulaire(doc) {
    var h = K.h, e = K.etat.fiche.exposant;
    var cleFonction = 'flore-signataire-fonction-' + e.id;
    var derniere = D.signatures[0] || null;
    var m = { accepte: false, nom: (derniere && derniere.signataire_nom) || e.responsable || '', fonction: (derniere && derniere.signataire_fonction) || lire(cleFonction) || '', image: null };
    var id = 'sig-' + doc.code;
    var msg = h('div', { 'aria-live': 'polite' });
    var etatPad = h('span', { class: 'discret', text: 'Signez au doigt ou à la souris dans le cadre.' });
    var canvas = h('canvas', { class: 'sig-pad', id: id + '-pad', role: 'img', 'aria-label': 'Cadre de signature' });
    var pad = null;
    setTimeout(function () {
      if (!canvas.isConnected) return;
      pad = creerPad(canvas, function (data) {
        m.image = data || null;
        if (m.image) K.remplacer(msg);
        etatPad.textContent = m.image ? 'Signature tracée.' : 'Signez au doigt ou à la souris dans le cadre.';
      });
    }, 0);
    var bouton = h('button', { type: 'button', class: 'bouton bouton-signer', text: 'Signer' });
    bouton.addEventListener('click', function () { signer(doc, m, bouton, msg, cleFonction); });
    return h('div', { class: 'sig-form' },
      h('label', { class: 'case sig-accepte' },
        h('input', { type: 'checkbox', id: id + '-ok', onchange: function (ev) { m.accepte = ev.target.checked; if (m.accepte) K.remplacer(msg); } }),
        h('span', { text: 'J\'ai lu et j\'accepte ce document.' })),
      h('div', { class: 'sig-champs' },
        h('div', { class: 'champ' }, h('label', { for: id + '-nom', text: 'Prénom et nom du signataire' }),
          h('input', { type: 'text', id: id + '-nom', value: m.nom, maxlength: 160, autocomplete: 'name', oninput: function (ev) { m.nom = ev.target.value; } })),
        h('div', { class: 'champ' }, h('label', { for: id + '-fonction', text: 'Fonction' }),
          h('input', { type: 'text', id: id + '-fonction', value: m.fonction, maxlength: 160, autocomplete: 'organization-title', placeholder: 'Gérante, président, artisan…', oninput: function (ev) { m.fonction = ev.target.value; } }))),
      h('div', { class: 'champ' },
        h('span', { class: 'sig-pad-tete' }, h('label', { for: id + '-pad', text: 'Votre signature' }),
          h('button', { type: 'button', class: 'bouton-lien', text: 'Effacer', onclick: function () { if (pad) pad.effacer(); } })),
        canvas, etatPad),
      msg,
      h('div', { class: 'actions' }, bouton),
      h('p', { class: 'discret', text: 'Une signature est définitive : elle ne se modifie pas et ne se supprime pas. Si FLORE change ce document, vous signerez la nouvelle version.' }));
  }
  function lire(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }
  function ecrire(k, v) { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch (e) { /* stockage indisponible */ } }

  async function signer(doc, m, bouton, msg, cleFonction) {
    var h = K.h, manque = [];
    if (!m.accepte) manque.push('cochez « J\'ai lu et j\'accepte »');
    if (String(m.nom || '').trim().length < 2) manque.push('indiquez le prénom et le nom du signataire');
    if (!m.image) manque.push('signez dans le cadre');
    if (manque.length) {
      var t = manque.join(', '); K.remplacer(msg, h('div', { class: 'message message-alerte', role: 'alert', text: 'Avant de signer : ' + t + '.' }));
      return;
    }
    K.remplacer(msg);
    bouton.disabled = true; bouton.textContent = 'Signature en cours…';
    try {
      // Ce qui est signé est bien ce qui est affiché : même empreinte que la version en ligne
      var emp = doc.pdf_chemin ? await PDF().empreinte(await (await K.api.lireFichierSignatures(doc.pdf_chemin)).arrayBuffer())
        : await PDF().empreinte(doc.contenu || '');
      if (emp !== doc.empreinte) throw new Error('Ce document vient d\'être mis à jour : rechargez la page pour lire la nouvelle version.');
      var e = K.etat.fiche.exposant;
      var chemin = 'exposants/' + e.id + '/' + doc.code + '-v' + doc.version + '-' + Date.now().toString(36) + '.png';
      await K.api.envoyerSignature(chemin, await (await fetch(m.image)).blob());
      await K.api.signer({ document_id: doc.id, version: doc.version, empreinte: emp, nom: m.nom.trim(), fonction: (m.fonction || '').trim() || null, chemin: chemin, accepte: true });
      ecrire(cleFonction, (m.fonction || '').trim());
      await charger();
      if (K.rechargerFiche) await K.rechargerFiche();
      K.toast('Document signé');
      K.afficher(true);
    } catch (er) {
      bouton.disabled = false; bouton.textContent = 'Signer';
      K.remplacer(msg, h('div', { class: 'message message-erreur', role: 'alert', text: K.messageErreur(er) }));
    }
  }

  return { brancher: brancher, charger: charger, disponible: disponible, nbASigner: nbASigner, actif: actif, obligatoires: obligatoires, blocs: blocs };
})();
