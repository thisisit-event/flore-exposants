// FLORE 2027 · Espace exposant · Application
// Une seule page, navigation par #/section. Les données passent uniquement par espace_lire,
// espace_enregistrer et espace_demande (voir CONSIGNES.md, sections 5 et 7).
(function () {
  'use strict';

  var C = window.FLORE_CONFIG;
  var api = window.FLORE_API;
  var F = window.FLORE_FICHIERS;
  var app = document.getElementById('app');
  var APERCU = (location.search.match(/[?&]apercu=([0-9a-f-]{36})/) || [])[1] || null;
  var etat = { fiche: null, email: '', apercu: !!APERCU, rester: true };

  // ================================================================== Outils
  function h(tag, attrs) {
    var el = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v === null || v === undefined || v === false) return;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else if (k === 'value') el.value = v;
      else if (k === 'checked') el.checked = !!v;
      else if (k === 'disabled') el.disabled = !!v;
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, v);
    });
    for (var i = 2; i < arguments.length; i++) ajouter(el, arguments[i]);
    return el;
  }
  function ajouter(el, c) {
    if (c === null || c === undefined || c === false) return;
    if (Array.isArray(c)) { c.forEach(function (x) { ajouter(el, x); }); return; }
    el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
  }
  // Vide un élément puis y place des contenus (nœuds, textes ou tableaux)
  function remplacer(el) {
    el.textContent = '';
    for (var i = 1; i < arguments.length; i++) ajouter(el, arguments[i]);
    return el;
  }
  var euros = function (n) { return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(Number(n) || 0); };
  var dateLongue = function (iso) { return new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', timeZone: 'Europe/Paris' }).format(new Date(iso)); };
  var dateCourte = function (iso) {
    return new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' }).format(new Date(iso));
  };
  var pluriel = function (n, mot) { return n + ' ' + mot + (n > 1 ? 's' : ''); };
  var copie = function (o) { return JSON.parse(JSON.stringify(o)); };
  // Lecture seule : fiche verrouillée, ou vue FLORE (l'équipe regarde l'espace d'un exposant)
  var lecture = function () { return !!(etat.fiche && (etat.apercu || etat.fiche.verrouille)); };
  var NBSP = ' ';

  function toast(texte) {
    var el = h('div', { class: 'toast', role: 'status', text: texte });
    document.body.appendChild(el);
    setTimeout(function () { el.remove(); }, 2600);
  }

  function messageErreur(e) {
    var m = (e && (e.message || e.error_description || e.msg)) || '';
    if (/Token has expired or is invalid|invalid.*otp|otp.*(expired|invalid)/i.test(m)) return 'Ce code est incorrect ou a expiré. Vérifiez-le ou demandez-en un nouveau.';
    if (/JWT|session.*(missing|expired)|refresh token/i.test(m)) return 'Votre session a expiré. Reconnectez-vous.';
    if (/fetch|network|load failed/i.test(m)) return 'Connexion impossible. Vérifiez votre réseau et réessayez.';
    if (/[àâéèêëîïôûùçœ]|\b(Vous|Votre|Cette|Chaque|Choisissez|Deux|Liste|Section|Trop|Un texte|Une de|Ce fichier|Format|Envoi|Connexion)\b/.test(m)) return m;
    return 'Une erreur est survenue. Réessayez, ou écrivez-nous à ' + C.contact + '.';
  }

  // ================================================================== Référentiels
  var ESPACES = {
    jardin: { nom: 'Le Jardin des Saveurs', lieu: 'Hall A, on mange sur place' },
    boutique: { nom: 'La Boutique Flore', lieu: 'Hall B, vente à emporter' },
    foodtruck: { nom: 'Food truck', lieu: 'Sur le parvis, en plein air' },
    cocon: { nom: 'Le Cocon Flore', lieu: 'Espace bien-être' }
  };
  var CUISINE = ['jardin', 'foodtruck'];
  var CATEGORIES = { electricite: 'Électricité', eau: 'Eau', froid: 'Froid', separation: 'Séparation', mobilier: 'Mobilier' };
  var UNITES = { forfait: 'le forfait', jour: 'par jour', piece: 'la pièce' };
  var ALLERGENES = [
    ['gluten', 'Gluten'], ['crustaces', 'Crustacés'], ['oeufs', 'Œufs'], ['poissons', 'Poissons'], ['arachides', 'Arachides'],
    ['soja', 'Soja'], ['lait', 'Lait'], ['fruits_a_coque', 'Fruits à coque'], ['celeri', 'Céleri'], ['moutarde', 'Moutarde'],
    ['sesame', 'Sésame'], ['sulfites', 'Sulfites'], ['lupin', 'Lupin'], ['mollusques', 'Mollusques']
  ];
  var SOURCES = [
    ['certifie_afdiag', 'Certifié AFDIAG (épi barré)'],
    ['emballe_mention', 'Emballé, avec la mention sur l\'étiquette'],
    ['fait_maison', 'Fait maison']
  ];
  var DOCS = {
    assurance: { titre: 'Assurance responsabilité civile', court: 'votre assurance', aide: 'Attestation de responsabilité civile professionnelle, valable le samedi 17 avril 2027.' },
    kbis: { titre: 'Extrait Kbis', court: 'votre Kbis', aide: 'Extrait Kbis de moins de 6 mois.' },
    hygiene: { titre: 'Attestation d\'hygiène', court: 'votre attestation d\'hygiène', aide: 'Attestation de formation à l\'hygiène alimentaire, pour la cuisine sur place.' },
    certification: { titre: 'Analyse ou certification', court: 'votre certification', aide: 'Analyse ou certification sans gluten de vos produits, si vous en avez une.' },
    autre: { titre: 'Autre document', court: 'le document', aide: 'Tout autre document utile.' },
    logo: { titre: 'Logo', court: 'votre logo' },
    photo: { titre: 'Photos', court: 'vos photos' },
    etiquette: { titre: 'Photos d\'étiquettes', court: 'vos étiquettes' },
    presentoir: { titre: 'Photo de présentoir', court: 'votre présentoir' }
  };
  var MAX_DOCS = { logo: 1, photo: 4, presentoir: 2, etiquette: 40 };
  var ETATS_DOC = { recu: ['attente', 'Reçu'], valide: ['ok', 'Validé'], a_refaire: ['alerte', 'À refaire'] };
  var ETATS_DEMANDE = { recue: ['attente', 'Reçue'], en_cours: ['attente', 'En cours'], repondue: ['ok', 'Répondue'] };
  var REGLES = [
    'Ce qui est annoncé sans gluten l\'est vraiment : jamais de mention « peut contenir des traces de gluten ».',
    'Un produit présenté déballé (sous cloche ou vitrine fermée, servi à la pince) est sans gluten et sans lactose. Sinon, il reste emballé.',
    'Chaque produit affiche ses mentions (sans gluten, sans lactose) et ses allergènes.',
    'Au Jardin des Saveurs et en food truck, tout est sans gluten et sans lactose, avec un plan de travail et une friteuse dédiés.',
    'Produits frais : votre propre froid (ou l\'option vitrine), thermomètre visible, 4' + NBSP + '°C maximum.',
    'Une pince par produit, mains lavées ou gel avant de servir.',
    'Contrôle le jour J entre 9h et 11h : un produit non déclaré ne se vend pas. Une erreur se corrige, une tromperie entraîne l\'exclusion.',
    'Présentation : nappe unie blanche ou naturelle jusqu\'au sol, aucun carton visible, un seul kakémono ou une seule bâche (classés M1, 2,5 m de haut au maximum).',
    'Pas de vente de boissons sur les stands (réservée à la buvette de l\'association).',
    'Présence de 11h à 22h, sans démontage avant la fermeture.'
  ];
  var DECLARATION = 'Je certifie l\'exactitude de mes déclarations (sans gluten, sans lactose, allergènes, conservation au froid). Je m\'engage à respecter les règles de vente de FLORE et je reste responsable de mes produits, couverts par mon assurance. Je sais qu\'une fausse déclaration ou un manquement grave entraîne le retrait des produits concernés ou l\'exclusion, sans remboursement.';

  var PAGES = [
    { id: 'accueil', titre: 'Accueil' },
    { id: 'stand', titre: 'Mon stand' },
    { id: 'coordonnees', titre: 'Mes coordonnées' },
    { id: 'communication', titre: 'Ma communication' },
    { id: 'produits', titre: 'Mes produits' },
    { id: 'documents', titre: 'Mes documents' },
    { id: 'logistique', titre: 'Ma logistique' },
    { id: 'demandes', titre: 'Mes demandes' },
    { id: 'infos', titre: 'Infos pratiques' }
  ];

  // ================================================================== Brouillons (navigateur)
  function cleBrouillon(s) { return 'flore-brouillon-' + etat.fiche.exposant.id + '-' + s; }
  function lireBrouillon(s) { try { var v = localStorage.getItem(cleBrouillon(s)); return v ? JSON.parse(v) : null; } catch (e) { return null; } }
  function ecrireBrouillon(s, m) { try { localStorage.setItem(cleBrouillon(s), JSON.stringify({ m: m, le: Date.now() })); } catch (e) { /* stockage indisponible */ } }
  function effacerBrouillon(s) { try { localStorage.removeItem(cleBrouillon(s)); } catch (e) { /* rien */ } }

  // Modèle d'une section : brouillon s'il existe, sinon les données enregistrées
  function modeleSection(section, initial) {
    var br = lecture() ? null : lireBrouillon(section);
    var m = br ? br.m : initial;
    return { m: m, restaure: !!br, sauver: function () { if (!lecture()) ecrireBrouillon(section, m); } };
  }
  function avisBrouillon(section, s) {
    if (!s.restaure) return null;
    return h('div', { class: 'message message-info actions' },
      h('span', { text: 'Vos modifications non enregistrées ont été restaurées.' }),
      h('button', { type: 'button', class: 'bouton-lien', text: 'Revenir à la version enregistrée', onclick: function () { effacerBrouillon(section); afficher(true); } }));
  }

  // ================================================================== Bilan (progression)
  function bilan(f) {
    var e = f.exposant, docs = f.documents || [];
    var de = function (t) { return docs.filter(function (d) { return d.type === t; }); };
    var docOk = function (t) { return de(t).some(function (d) { return d.etat !== 'a_refaire'; }); };
    var reste = [];

    var coordOk = !!(e.responsable && e.telephone && e.raison_sociale && e.siret && e.adresse_facturation && e.ville);
    if (!coordOk) reste.push({ texte: 'Compléter vos coordonnées de facturation', page: 'coordonnees' });
    var cgvRequises = !!(f.parametres.cgv_url || texteCgv(f));
    if (cgvRequises && !e.cgv_acceptees) reste.push({ texte: 'Accepter les conditions générales de vente', page: 'coordonnees' });
    if (e.facture_ticket === 'envoyee') reste.push({ texte: 'Régler la facture de réservation reçue par e-mail', page: 'stand' });
    var resaOk = coordOk && (!cgvRequises || e.cgv_acceptees) && e.facture_ticket === 'payee';

    var comOk = !!(e.nom_affiche && e.texte_court) && docOk('logo');
    if (!e.nom_affiche || !e.texte_court) reste.push({ texte: 'Écrire le nom et le texte court de votre stand', page: 'communication' });
    if (!docOk('logo')) reste.push({ texte: 'Envoyer votre logo', page: 'communication' });

    var prodOk = true;
    if (e.espace !== 'cocon') {
      if (!(f.produits || []).length) { reste.push({ texte: 'Déclarer vos produits', page: 'produits' }); prodOk = false; }
      if (e.atelier_partage === null || e.atelier_partage === undefined) { reste.push({ texte: 'Indiquer si votre atelier est partagé', page: 'produits' }); prodOk = false; }
      if (!e.declaration_honneur) { reste.push({ texte: 'Cocher la déclaration sur l\'honneur', page: 'produits' }); prodOk = false; }
    }

    var requis = ['assurance', 'kbis'].concat(CUISINE.indexOf(e.espace) >= 0 ? ['hygiene'] : []);
    var docsOk = true;
    requis.forEach(function (t) {
      if (docOk(t)) return;
      docsOk = false;
      reste.push({ texte: (de(t).length ? 'Renvoyer ' : 'Envoyer ') + DOCS[t].court, page: 'documents' });
    });

    var equipeOk = (e.equipe || []).filter(function (p) { return p.prenom && p.nom; }).length >= 2;
    var logOk = equipeOk && (e.vehicules || []).length >= 1 && !!e.arrivee && !!e.tel_jour_j;
    if (!logOk) reste.push({ texte: 'Compléter votre logistique (équipe, véhicule, arrivée)', page: 'logistique' });

    return {
      etapes: [
        { titre: 'Réservation', page: coordOk ? 'stand' : 'coordonnees', fait: resaOk },
        { titre: 'Communication', page: 'communication', fait: comOk },
        { titre: 'Produits', page: 'produits', fait: prodOk },
        { titre: 'Documents', page: 'documents', fait: docsOk },
        { titre: 'Logistique', page: 'logistique', fait: logOk }
      ],
      pages: { stand: resaOk, coordonnees: coordOk && (!cgvRequises || e.cgv_acceptees), communication: comOk, produits: prodOk, documents: docsOk, logistique: logOk },
      reste: reste
    };
  }

  // Texte publié des CGV (table contenus), s'il existe
  function texteCgv(f) { return ((f || etat.fiche).contenus || []).find(function (c) { return c.cle === 'cgv'; }); }
  function lienCgv() { var p = etat.fiche.parametres; return p.cgv_url || (texteCgv() ? '#/infos' : null); }

  // ================================================================== Composants
  function pastille(type, texte) { return h('span', { class: 'pastille pastille-' + type, text: texte }); }

  function entetePage(surtitre, titre, intro) {
    return h('div', { class: 'titre-page' },
      surtitre ? h('span', { class: 'surtitre', text: surtitre }) : null,
      h('h1', { text: titre }),
      intro ? h('p', { text: intro }) : null);
  }

  function bandeauVerrou() {
    if (!(etat.fiche && etat.fiche.verrouille)) return null;
    return h('div', { class: 'bandeau-verrou', role: 'status' },
      'Votre fiche est verrouillée depuis le ' + dateLongue(etat.fiche.parametres.date_verrouillage) + '. Pour toute modification, ',
      h('a', { href: '#/demandes', style: 'color:inherit', text: 'faites une demande' }), '.');
  }

  // Annonce pour tous les exposants, en haut de chaque page
  function bandeauAnnonce() {
    var p = etat.fiche.parametres;
    if (!p.annonce) return null;
    return h('aside', { class: 'annonce', 'aria-label': 'Information FLORE' },
      h('span', { class: 'annonce-tete', text: 'Information FLORE' + (p.annonce_le ? ' · ' + dateLongue(p.annonce_le) : '') }),
      h('p', { class: 'texte-libre', text: p.annonce }));
  }

  // Message personnel de l'équipe, en haut de l'accueil
  function encadreMessage() {
    var e = etat.fiche.exposant;
    if (!e.message_flore) return null;
    return h('section', { class: 'message-flore', 'aria-labelledby': 't-message' },
      h('div', { class: 'message-flore-tete' },
        h('h2', { id: 't-message', text: 'Message de l\'équipe FLORE' }),
        e.message_flore_le ? h('span', { class: 'discret', text: dateLongue(e.message_flore_le) }) : null),
      h('p', { class: 'texte-libre', text: e.message_flore }),
      etat.apercu ? null : h('div', { class: 'actions' }, h('button', { type: 'button', class: 'bouton bouton-secondaire', text: 'Répondre', onclick: function () {
        etat.reponseA = e.message_flore_le || true;
        location.hash = '#/demandes';
      } })));
  }

  function carte(titre, contenu, id) {
    var tid = id || ('t-' + Math.random().toString(36).slice(2, 8));
    return h('section', { class: 'carte', 'aria-labelledby': titre ? tid : null },
      titre ? h('h2', { id: tid, text: titre }) : null, contenu);
  }

  var compteurId = 0;
  function champ(o) {
    var id = 'c' + (++compteurId);
    var compteur = null;
    function majCompteur() {
      if (!compteur) return;
      var n = (input.value || '').length;
      compteur.textContent = n + ' / ' + o.max;
      compteur.classList.toggle('trop', n > o.max);
    }
    var attrs = {
      id: id, value: o.valeur || '', maxlength: o.max || null, placeholder: o.placeholder || null,
      autocomplete: o.autocomplete || 'off', inputmode: o.inputmode || null, disabled: lecture(),
      'aria-describedby': o.aide ? id + '-aide' : null,
      oninput: function (ev) { o.surSaisie(ev.target.value); majCompteur(); }
    };
    var input = o.multi ? h('textarea', Object.assign({ rows: o.lignes || 4 }, attrs)) : h('input', Object.assign({ type: o.type || 'text' }, attrs));
    if (o.compteur) { compteur = h('div', { class: 'compteur', 'aria-live': 'polite' }); }
    var el = h('div', { class: 'champ' },
      h('label', { for: id, text: o.label }),
      o.aide ? h('div', { class: 'aide', id: id + '-aide', text: o.aide }) : null,
      input, compteur);
    majCompteur();
    return el;
  }

  function caseACocher(libelle, coche, surChange, attrs) {
    return h('label', { class: 'case' },
      h('input', Object.assign({ type: 'checkbox', checked: coche, disabled: lecture(), onchange: function (ev) { surChange(ev.target.checked); } }, attrs || {})),
      h('span', null, libelle));
  }

  function groupeRadios(nom, options, valeur, surChange) {
    return h('div', { class: 'choix', role: 'radiogroup' }, options.map(function (o) {
      return h('label', null,
        h('input', { type: 'radio', name: nom, value: String(o[0]), checked: valeur === o[0], disabled: lecture(), onchange: function () { surChange(o[0]); } }),
        o[1]);
    }));
  }

  // Bouton d'enregistrement, avec message d'erreur à côté
  function barreEnregistrer(libelle, action) {
    if (lecture()) return null;
    var msg = h('div', { 'aria-live': 'polite', style: 'flex-basis:100%' });
    var b = h('button', { type: 'button', class: 'bouton bouton-principal bouton-plein', text: libelle });
    b.addEventListener('click', async function () {
      remplacer(msg);
      b.disabled = true; b.textContent = 'Enregistrement…';
      try { await action(); }
      catch (e) {
        remplacer(msg, h('div', { class: 'message message-erreur', role: 'alert', text: messageErreur(e) }));
        b.disabled = false; b.textContent = libelle;
      }
    });
    return h('div', { class: 'barre-enregistrer' }, b, msg);
  }

  async function sauverSection(section, donnees) {
    var r = await api.enregistrer(section, donnees);
    etat.fiche = r.fiche;
    effacerBrouillon(section);
    afficher(true);
    toast('Enregistré');
    return r;
  }

  // ---------------------------------------------------------------- Fichiers
  function fichiersDe(type) { return (etat.fiche.documents || []).filter(function (d) { return d.type === type; }); }

  async function voirFichier(chemin) {
    var fenetre = window.open('', '_blank');
    try {
      var url = await api.urlSignee(chemin);
      if (fenetre) fenetre.location = url; else location.href = url;
    } catch (e) { if (fenetre) fenetre.close(); toast('Ce fichier ne peut pas être ouvert pour le moment.'); }
  }

  function ligneFichier(d) {
    var etatDoc = ETATS_DOC[d.etat] || ETATS_DOC.recu;
    var actions = h('span', { class: 'actions' });
    var supprimer = null;
    if (!lecture() && d.etat !== 'valide') {
      supprimer = h('button', { type: 'button', class: 'bouton-danger', text: 'Supprimer' });
      supprimer.addEventListener('click', function () {
        remplacer(actions, 
          h('button', { type: 'button', class: 'bouton-danger', text: 'Confirmer la suppression', onclick: async function (ev) {
            ev.target.disabled = true;
            try {
              var r = await api.enregistrer('document_supprimer', { id: d.id });
              if (r.chemin) { try { await api.supprimerFichier(r.chemin); } catch (e2) { /* fichier déjà retiré */ } }
              etat.fiche = r.fiche; afficher(true); toast('Fichier supprimé');
            } catch (e) { toast(messageErreur(e)); ev.target.disabled = false; }
          } }),
          h('button', { type: 'button', class: 'bouton-lien', text: 'Annuler', onclick: function () { remplacer(actions, voir, supprimer); } }));
      });
    }
    var voir = h('button', { type: 'button', class: 'bouton-lien', text: 'Voir', onclick: function () { voirFichier(d.chemin); } });
    remplacer(actions, voir, supprimer || '');
    return h('li', { class: 'fichier' },
      h('span', { class: 'fichier-nom', text: d.nom_original || 'Fichier' }),
      pastille(etatDoc[0], etatDoc[1]),
      actions,
      d.commentaire_flore ? h('span', { class: 'fichier-com', text: 'FLORE : ' + d.commentaire_flore }) : null);
  }

  function vignette(d) {
    var fig = h('div', { class: 'vignette' });
    api.urlSignee(d.chemin).then(function (u) {
      var img = h('img', { src: u, alt: d.nom_original || '', loading: 'lazy' });
      img.addEventListener('error', function () { remplacer(fig, h('span', { class: 'discret', style: 'padding:8px;display:block', text: 'Aperçu indisponible' })); });
      fig.appendChild(img);
    }).catch(function () { /* aperçu facultatif */ });
    return fig;
  }

  // Zone d'envoi : compresse dans le navigateur (moins de 1 Mo visé), envoie avec la progression,
  // puis enregistre le document. Un PDF de plus de 1 Mo : on propose plutôt une photo de chaque page.
  function zoneEnvoi(type, libelle, options) {
    options = options || {};
    var max = MAX_DOCS[type] || 5;
    if (lecture() || fichiersDe(type).length >= max) return null;
    var id = 'f' + (++compteurId);
    var jauge = h('div', { class: 'jauge cache' }, h('span'));
    var msg = h('div', { 'aria-live': 'polite' });
    var choix = h('div');
    var envoyes = 0;
    var infos = function (t) { remplacer(msg, h('div', { class: 'discret', text: t })); };

    async function envoyerUn(f, nomAffiche, prefixe) {
      jauge.classList.remove('cache'); jauge.firstChild.style.width = '0%';
      infos(prefixe + 'Préparation de ' + nomAffiche + '…');
      var p = await F.preparer(f, type);
      return p;
    }
    async function transmettre(p, nomOriginal, prefixe) {
      var chemin = etat.fiche.exposant.id + '/' + type + '/' + F.nomFichier(nomOriginal, p.ext);
      var allege = p.avant && p.apres < p.avant ? ' (allégé : ' + F.mo(p.avant) + ' → ' + F.mo(p.apres) + ')' : '';
      await api.envoyerFichier(chemin, p.blob, p.type, function (x) {
        jauge.firstChild.style.width = Math.round(x * 100) + '%';
        infos(prefixe + 'Envoi : ' + Math.round(x * 100) + NBSP + '%' + allege);
      });
      try {
        var r = await api.enregistrer('document_ajouter', { type: type, chemin: chemin, nom_original: nomOriginal, taille: p.blob.size, format: p.type });
        etat.fiche = r.fiche; envoyes++;
      } catch (e) {
        try { await api.supprimerFichier(chemin); } catch (e2) { /* rien */ }
        throw e;
      }
    }
    // PDF lourd : l'exposant choisit entre envoyer le PDF quand même ou des photos des pages
    function demanderChoixPdf(f, p) {
      return new Promise(function (resoudre) {
        var photos = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/heic,image/heif,.heic,.heif', multiple: true, class: 'sr' });
        photos.addEventListener('change', function () { var l = Array.prototype.slice.call(photos.files || []); if (l.length) { remplacer(choix); resoudre({ photos: l }); } });
        remplacer(choix, h('div', { class: 'message message-alerte pile', style: 'gap:10px' },
          h('p', null, h('b', { text: f.name + ' fait ' + F.mo(f.size) + '.' }), ' Pour un envoi plus léger, vous pouvez plutôt envoyer une photo de chaque page : elles seront allégées automatiquement.'),
          h('div', { class: 'actions' },
            h('button', { type: 'button', class: 'bouton bouton-principal', text: 'Envoyer des photos des pages', onclick: function () { photos.click(); } }),
            h('button', { type: 'button', class: 'bouton bouton-secondaire', text: 'Envoyer le PDF quand même', onclick: function () { remplacer(choix); resoudre({ pdf: true }); } }),
            h('button', { type: 'button', class: 'bouton-lien', text: 'Annuler', onclick: function () { remplacer(choix); resoudre({}); } })),
          photos));
        setTimeout(function () { if (choix.scrollIntoView) choix.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, 30);
      });
    }

    var input = h('input', {
      type: 'file', id: id, multiple: options.multiple ? true : null,
      accept: options.imagesSeules ? 'image/jpeg,image/png,image/heic,image/heif,.heic,.heif' : 'application/pdf,image/jpeg,image/png,image/heic,image/heif,.heic,.heif',
      onchange: async function () {
        var liste = Array.prototype.slice.call(input.files || []);
        input.value = '';
        if (!liste.length) return;
        remplacer(msg); envoyes = 0;
        var place = max - fichiersDe(type).length;
        if (liste.length > place) {
          remplacer(msg, h('div', { class: 'message message-alerte', text: 'Vous pouvez encore ajouter ' + pluriel(place, 'fichier') + ' ici. Les premiers seront envoyés.' }));
          liste = liste.slice(0, place);
        }
        for (var i = 0; i < liste.length; i++) {
          var f = liste[i];
          var prefixe = liste.length > 1 ? (i + 1) + '/' + liste.length + ' · ' : '';
          try {
            if (options.imagesSeules && /pdf/i.test(f.type)) throw new Error('Envoyez une image (JPG, PNG ou HEIC) pour cette rubrique.');
            var p = await envoyerUn(f, f.name, prefixe);
            if (p.lourd) {
              jauge.classList.add('cache'); remplacer(msg);
              var c = await demanderChoixPdf(f, p);
              if (c.pdf) { await transmettre(p, f.name, prefixe); }
              else if (c.photos) {
                var restant = max - fichiersDe(type).length;
                var pages = c.photos.slice(0, Math.max(0, restant));
                for (var k = 0; k < pages.length; k++) {
                  var base = f.name.replace(/\.pdf$/i, '');
                  var pp = await envoyerUn(pages[k], 'la page ' + (k + 1), 'Page ' + (k + 1) + '/' + pages.length + ' · ');
                  await transmettre(pp, base + ' (page ' + (k + 1) + ')', 'Page ' + (k + 1) + '/' + pages.length + ' · ');
                }
                if (c.photos.length > pages.length) toast('Limite atteinte : ' + pluriel(pages.length, 'page envoyée', 'pages envoyées') + '.');
              }
              continue;
            }
            await transmettre(p, f.name, prefixe);
          } catch (e) {
            jauge.classList.add('cache');
            remplacer(msg, h('div', { class: 'message message-erreur', role: 'alert', text: f.name + ' : ' + messageErreur(e) }));
            if (envoyes) { afficherApresEnvoi(envoyes); }
            return;
          }
        }
        if (envoyes) afficherApresEnvoi(envoyes); else { jauge.classList.add('cache'); remplacer(msg); }
      }
    });
    return h('div', { class: 'envoi' }, input,
      h('label', { for: id, class: 'envoi-bouton', text: libelle }),
      h('div', { class: 'aide discret', text: options.aide || 'PDF, JPG, PNG ou HEIC. Les photos sont allégées automatiquement (moins de 1 Mo).' }),
      jauge, msg, choix);
  }
  function afficherApresEnvoi(n) {
    afficher(true);
    toast(n > 1 ? n + ' fichiers envoyés' : 'Fichier envoyé');
  }

  function blocFichiers(type, libelleEnvoi, options) {
    var liste = fichiersDe(type);
    return h('div', { class: 'pile', style: 'gap:10px' },
      options && options.vignettes && liste.length ? h('div', { class: 'vignettes' }, liste.map(vignette)) : null,
      liste.length ? h('ul', { class: 'fichiers' }, liste.map(ligneFichier)) : null,
      zoneEnvoi(type, libelleEnvoi, options));
  }

  // ================================================================== Pages
  function pageAccueil() {
    var f = etat.fiche, e = f.exposant, b = bilan(f);
    var faits = b.etapes.filter(function (x) { return x.fait; }).length;
    var prenom = ((e.responsable || '').trim().split(/\s+/)[0]) || '';
    var limite = dateLongue(f.parametres.date_verrouillage);
    var esp = ESPACES[e.espace];
    return h('div', { class: 'pile' },
      entetePage('FLORE 2027 · Samedi 17 avril', prenom ? 'Bonjour ' + prenom + ', voici votre espace FLORE' : 'Bienvenue dans votre espace FLORE'),
      encadreMessage(),
      bandeauVerrou(),
      carte('Votre progression', [
        h('div', { class: 'progression', role: 'img', 'aria-label': faits + ' étapes terminées sur 5' },
          b.etapes.map(function (x) { return h('span', { class: x.fait ? 'fait' : '' }); })),
        h('ul', { class: 'etapes' }, b.etapes.map(function (x) {
          return h('li', null, h('a', { href: '#/' + x.page }, h('span', { text: x.titre }),
            x.fait ? pastille('ok', 'Terminé') : pastille('attente', 'À compléter')));
        }))
      ]),
      carte('Ce qu\'il reste à faire', b.reste.length
        ? [h('p', { text: lecture() ? 'Éléments encore incomplets :' : 'Il vous reste ' + pluriel(b.reste.length, 'élément') + ' avant le ' + limite + '.' }),
           h('ul', { class: 'reste' }, b.reste.map(function (r) { return h('li', null, h('a', { href: '#/' + r.page, text: r.texte })); }))]
        : h('p', { text: lecture() ? 'Votre fiche est complète. Merci !' : 'Votre fiche est complète. Merci ! Vous pouvez encore la modifier jusqu\'au ' + limite + '.' })),
      carte('Votre stand', h('div', { class: 'resume-stand' },
        h('div', null, h('b', { text: esp ? esp.nom : 'Espace à confirmer' }), h('span', { text: esp ? esp.lieu : 'Confirmé par FLORE' })),
        h('div', null, h('b', { text: e.numero_emplacement ? 'Emplacement ' + e.numero_emplacement : 'Emplacement à venir' }), h('span', { text: e.numero_emplacement ? 'Attribué par FLORE' : 'Attribué par FLORE avant le festival' })),
        h('div', null, h('b', { text: 'Samedi 17 avril 2027' }), h('span', { text: '11h-22h, Ainterexpo, Bourg-en-Bresse' }))))
    );
  }

  function pageStand() {
    var f = etat.fiche, e = f.exposant, p = f.parametres;
    var esp = ESPACES[e.espace];
    var choisis = {};
    (f.options || []).forEach(function (o) { choisis[o.code] = o.quantite; });
    var s = modeleSection('options', { options: choisis });
    var m = s.m;
    var zoneTotal = h('div');

    function total() {
      var opt = (f.catalogue || []).reduce(function (t, c) { return t + (m.options[c.code] || 0) * Number(c.prix_ht); }, 0);
      var ticket = Number(p.prix_ticket_ht), ht = ticket + opt, tva = ht * Number(p.tva);
      remplacer(zoneTotal, h('div', { class: 'total' },
        h('span', { text: 'Réservation de l\'emplacement' }), h('span', { text: euros(ticket) + ' HT' }),
        h('span', { text: 'Options' }), h('span', { text: euros(opt) + ' HT' }),
        h('span', { text: 'Total' }), h('span', { text: euros(ht) + ' HT' }),
        h('span', { text: 'TVA ' + Math.round(Number(p.tva) * 100) + NBSP + '%' }), h('span', { text: euros(tva) }),
        h('span', { class: 'fort', text: 'Total TTC estimé' }), h('span', { class: 'fort', text: euros(ht + tva) })));
    }
    function changer(code, q) { if (q > 0) m.options[code] = q; else delete m.options[code]; s.sauver(); total(); }

    function stepper(c) {
      var out = h('output', { text: String(m.options[c.code] || 0) });
      var moins = h('button', { type: 'button', 'aria-label': 'Retirer : ' + c.libelle, text: '−' });
      var plus = h('button', { type: 'button', 'aria-label': 'Ajouter : ' + c.libelle, text: '+' });
      function maj() {
        var q = m.options[c.code] || 0;
        out.textContent = String(q);
        moins.disabled = lecture() || q <= 0; plus.disabled = lecture() || q >= c.quantite_max;
      }
      moins.addEventListener('click', function () { changer(c.code, (m.options[c.code] || 0) - 1); maj(); });
      plus.addEventListener('click', function () { changer(c.code, (m.options[c.code] || 0) + 1); maj(); });
      maj();
      return h('div', { class: 'quantite' }, moins, out, plus);
    }

    var cat = f.catalogue || [];
    var groupes = Object.keys(CATEGORIES).map(function (k) {
      var items = cat.filter(function (c) { return c.categorie === k; });
      if (!items.length) return null;
      var unique = k === 'electricite' || k === 'eau';
      var contenu;
      if (unique) {
        var actuel = (items.find(function (c) { return m.options[c.code]; }) || {}).code || '';
        contenu = h('div', { class: 'pile', style: 'gap:2px', role: 'radiogroup', 'aria-label': CATEGORIES[k] },
          [['', k === 'eau' ? 'Pas de point d\'eau' : 'Pas d\'électricité', null]].concat(items.map(function (c) { return [c.code, c.libelle, c]; })).map(function (o) {
            return h('label', { class: 'case' },
              h('input', { type: 'radio', name: 'opt-' + k, checked: actuel === o[0], disabled: lecture(), onchange: function () {
                items.forEach(function (c) { delete m.options[c.code]; });
                if (o[0]) m.options[o[0]] = 1;
                s.sauver(); total();
              } }),
              h('span', null, o[1], o[2] ? h('span', { class: 'discret', text: ' · ' + euros(o[2].prix_ht) + ' HT ' + UNITES[o[2].unite] }) : null));
          }));
      } else {
        contenu = items.map(function (c) {
          return h('div', { class: 'option' },
            h('div', { class: 'option-txt' }, h('b', { text: c.libelle }), h('span', { text: euros(c.prix_ht) + ' HT ' + UNITES[c.unite] + (c.quantite_max > 1 ? ', ' + c.quantite_max + ' au maximum' : '') })),
            stepper(c));
        });
      }
      return h('div', { class: 'pile', style: 'gap:6px' }, h('h3', { text: CATEGORIES[k] }), contenu);
    });

    var fact = function (etatF, avant) {
      return etatF === 'payee' ? pastille('ok', 'Payée') : etatF === 'envoyee' ? pastille('alerte', 'À régler') : pastille('neutre', avant);
    };
    total();

    return h('div', { class: 'pile' },
      entetePage(esp ? esp.nom : 'Espace à confirmer', 'Mon stand'),
      bandeauVerrou(),
      avisBrouillon('options', s),
      carte('Votre emplacement', [
        h('p', null, h('b', { text: esp ? esp.nom + ', ' + esp.lieu.charAt(0).toLowerCase() + esp.lieu.slice(1) + '.' : 'Votre espace sera confirmé par FLORE.' })),
        h('p', { text: 'Un emplacement de 3 m de façade sur 3 m de profondeur : un stand de 3 × 2 m, et une bande arrière de 1 × 3 m pour votre stock et votre préparation.' }),
        h('p', { text: 'L\'emplacement est nu : ni structure, ni mobilier, ni éclairage, ni électricité. Choisissez ci-dessous les options dont vous avez besoin.' + (p.panneau_inclus ? ' FLORE vous fournit un panneau à votre nom.' : '') }),
        e.numero_emplacement ? h('p', null, 'Votre emplacement : ', h('b', { text: e.numero_emplacement })) : null
      ]),
      carte('Mes options', cat.length ? groupes
        : h('div', { class: 'message message-info', text: 'Les options (électricité, eau, froid, mobilier) seront bientôt proposées ici, avec leurs prix.' })),
      carte('Total estimé', [zoneTotal,
        h('p', { class: 'discret', text: 'Les options sont facturées après le ' + dateLongue(p.date_verrouillage) + '. Vous pouvez les modifier jusque-là.' })]),
      carte('Mes factures', h('div', { class: 'pile', style: 'gap:12px' },
        h('div', { class: 'actions', style: 'justify-content:space-between' }, h('span', null, h('b', { text: 'Réservation' }), h('br'), h('span', { class: 'discret', text: e.facture_ticket === 'payee' ? 'Votre place est confirmée.' : 'Envoyée en janvier 2027. Son règlement confirme votre place.' })), fact(e.facture_ticket, 'À venir')),
        h('div', { class: 'actions', style: 'justify-content:space-between' }, h('span', null, h('b', { text: 'Options' }), h('br'), h('span', { class: 'discret', text: 'Envoyée après le ' + dateLongue(p.date_verrouillage) + ', selon vos options.' })), fact(e.facture_options, 'À venir')))),
      cat.length ? barreEnregistrer('Enregistrer mes options', function () {
        var liste = Object.keys(m.options).filter(function (k) { return m.options[k] > 0 && cat.some(function (c) { return c.code === k; }); })
          .map(function (k) { return { code: k, quantite: m.options[k] }; });
        return sauverSection('options', { options: liste });
      }) : null
    );
  }

  function pageCoordonnees() {
    var f = etat.fiche, e = f.exposant;
    var cles = ['responsable', 'telephone', 'email', 'raison_sociale', 'statut_juridique', 'siret', 'tva_intra', 'adresse_facturation', 'ville', 'cgv_acceptees'];
    var init = {}; cles.forEach(function (k) { init[k] = e[k] === null || e[k] === undefined ? (k === 'cgv_acceptees' ? false : '') : e[k]; });
    var s = modeleSection('identite', init), m = s.m;
    var c = function (k, o) { return champ(Object.assign({ valeur: m[k], surSaisie: function (v) { m[k] = v; s.sauver(); } }, o)); };
    return h('div', { class: 'pile' },
      entetePage('Réservation', 'Mes coordonnées', 'Pour vous joindre et établir vos factures.'),
      bandeauVerrou(),
      avisBrouillon('identite', s),
      carte('Contact', h('div', { class: 'grille-2' },
        c('responsable', { label: 'Prénom et nom du responsable', max: 120, autocomplete: 'name' }),
        c('telephone', { label: 'Téléphone', type: 'tel', max: 30, autocomplete: 'tel', inputmode: 'tel' }),
        c('email', { label: 'E-mail de contact', type: 'email', max: 200, autocomplete: 'email', aide: 'Peut être différent de votre adresse de connexion.' }))),
      carte('Facturation', h('div', { class: 'grille-2' },
        c('raison_sociale', { label: 'Raison sociale', max: 200, autocomplete: 'organization' }),
        c('statut_juridique', { label: 'Statut juridique', max: 100, placeholder: 'SAS, SARL, EI, micro-entreprise…' }),
        c('siret', { label: 'SIRET', max: 30, inputmode: 'numeric' }),
        c('tva_intra', { label: 'N° de TVA intracommunautaire', max: 30, aide: 'Si vous en avez un.' }),
        c('adresse_facturation', { label: 'Adresse de facturation', max: 500, multi: true, lignes: 2, autocomplete: 'street-address' }),
        c('ville', { label: 'Code postal et ville', max: 120, autocomplete: 'address-level2' }))),
      carte('Conditions générales de vente', lienCgv()
        ? [h('p', null, h('a', { href: lienCgv(), target: f.parametres.cgv_url ? '_blank' : null, rel: 'noopener', text: 'Lire les conditions générales de vente exposant' })),
           caseACocher('J\'ai lu et j\'accepte les conditions générales de vente exposant.', m.cgv_acceptees, function (v) { m.cgv_acceptees = v; s.sauver(); })]
        : h('div', { class: 'message message-info', text: 'Les conditions générales de vente exposant seront disponibles ici prochainement.' })),
      carte('Adresses de connexion', [
        h('ul', { class: 'fichiers' }, (e.emails_acces || []).map(function (a) { return h('li', { class: 'fichier', text: a }); })),
        h('p', { class: 'discret', text: 'Ces adresses (3 au maximum) peuvent ouvrir votre espace. Pour en ajouter ou en changer une, faites une demande.' })]),
      barreEnregistrer('Enregistrer mes coordonnées', function () { return sauverSection('identite', copie(m)); })
    );
  }

  function pageCommunication() {
    var f = etat.fiche, e = f.exposant;
    var cles = ['nom_affiche', 'texte_court', 'texte_long', 'instagram', 'site', 'facebook'];
    var init = {}; cles.forEach(function (k) { init[k] = e[k] || ''; });
    var s = modeleSection('communication', init), m = s.m;
    var apercu = h('div');
    var logo = fichiersDe('logo')[0];
    var logoImg = null;
    if (logo) api.urlSignee(logo.chemin).then(function (u) { logoImg = u; majApercu(); }).catch(function () {});
    function majApercu() {
      var esp = ESPACES[e.espace];
      remplacer(apercu, h('div', { class: 'apercu' },
        h('div', { class: 'apercu-logo' }, logoImg ? h('img', { src: logoImg, alt: '' }) : 'Votre logo'),
        h('div', null,
          h('span', { class: 'apercu-espace', text: esp ? esp.nom : 'FLORE 2027' }),
          h('b', { text: m.nom_affiche || 'Nom de votre stand' }),
          h('p', { text: m.texte_court || 'Votre texte court apparaîtra ici.' }),
          m.instagram ? h('p', { text: m.instagram }) : null)));
    }
    var c = function (k, o) { return champ(Object.assign({ valeur: m[k], surSaisie: function (v) { m[k] = v; s.sauver(); majApercu(); } }, o)); };
    majApercu();
    return h('div', { class: 'pile' },
      entetePage('Site et réseaux FLORE', 'Ma communication', 'Ces informations présentent votre stand sur le site de FLORE et sur nos réseaux.'),
      bandeauVerrou(),
      avisBrouillon('communication', s),
      carte('Aperçu de votre carte', [apercu, h('p', { class: 'discret', text: 'Aperçu indicatif de la présentation sur le site.' })]),
      carte('Vos textes', h('div', { class: 'pile', style: 'gap:14px' },
        c('nom_affiche', { label: 'Nom affiché', max: 120, aide: 'Tel qu\'il apparaîtra sur le site, les plans et votre panneau.' }),
        c('texte_court', { label: 'Texte court', max: 300, multi: true, lignes: 3, compteur: true, aide: 'Une ou deux phrases qui donnent envie de venir vous voir.' }),
        c('texte_long', { label: 'Texte long', max: 800, multi: true, lignes: 6, compteur: true, aide: 'Votre histoire, vos produits phares, ce qui vous rend unique.' }))),
      carte('Vos liens', h('div', { class: 'grille-2' },
        c('instagram', { label: 'Instagram', max: 200, placeholder: '@votrecompte' }),
        c('site', { label: 'Site internet', max: 300, inputmode: 'url', placeholder: 'https://' }),
        c('facebook', { label: 'Facebook', max: 300, placeholder: 'Lien de votre page' }))),
      carte('Logo', blocFichiers('logo', logo ? 'Remplacer le logo' : 'Envoyer mon logo', { vignettes: true, imagesSeules: true, aide: 'Idéalement un PNG sur fond transparent. Pour le remplacer, supprimez d\'abord l\'actuel.' })),
      carte('Photos (4 au maximum)', blocFichiers('photo', 'Ajouter des photos', { vignettes: true, multiple: true, imagesSeules: true, aide: 'Vos produits, votre stand, votre équipe. JPG, PNG ou HEIC, allégées automatiquement.' })),
      barreEnregistrer('Enregistrer ma communication', function () { return sauverSection('communication', copie(m)); })
    );
  }

  function pageProduits() {
    var f = etat.fiche, e = f.exposant;
    var cuisine = CUISINE.indexOf(e.espace) >= 0;
    var init = {
      atelier_partage: e.atelier_partage === undefined ? null : e.atelier_partage,
      analyse_ou_certification: !!e.analyse_ou_certification,
      declaration_honneur: !!e.declaration_honneur,
      produits: (f.produits || []).map(function (x) {
        return { id: x.id, nom: x.nom, sans_gluten: x.sans_gluten, sans_lactose: x.sans_lactose, vegan: x.vegan, source: x.source || '', allergenes: x.allergenes || [], frais: x.frais };
      })
    };
    var s = modeleSection('produits', init), m = s.m;
    var zoneListe = h('div', { class: 'pile', style: 'gap:14px' });
    var zoneAnalyse = h('div');

    function alertes(p) {
      var a = [];
      if (m.atelier_partage === true && !m.analyse_ou_certification && p.sans_gluten) {
        a.push(['erreur', 'Avec un atelier partagé, ce produit ne peut pas être annoncé sans gluten, sauf analyse ou certification.']);
      }
      if (cuisine && !(p.sans_gluten && p.sans_lactose)) {
        a.push(['alerte', 'Au Jardin des Saveurs et en food truck, chaque produit doit être sans gluten et sans lactose.']);
      } else if (!cuisine && !p.sans_gluten && !p.sans_lactose && p.nom) {
        a.push(['alerte', 'Ce produit n\'est ni sans gluten ni sans lactose : il ne peut pas être vendu à FLORE.']);
      }
      return a.map(function (x) { return h('div', { class: 'message message-' + x[0], role: x[0] === 'erreur' ? 'alert' : null, text: x[1] }); });
    }
    function bloquant() {
      return m.atelier_partage === true && !m.analyse_ou_certification && m.produits.some(function (p) { return p.sans_gluten; });
    }

    function carteProduit(p, i) {
      var zoneAlertes = h('div', { class: 'pile', style: 'gap:8px' });
      var majAlertes = function () { remplacer(zoneAlertes, alertes(p)); };
      var maj = function () { s.sauver(); majAlertes(); };
      var resumeAll = h('span');
      var majResume = function () { resumeAll.textContent = 'Allergènes présents (' + p.allergenes.length + ')'; };
      majResume(); majAlertes();
      var marque = function (k, libelle) {
        return h('label', null, h('input', { type: 'checkbox', checked: p[k], disabled: lecture(), onchange: function (ev) { p[k] = ev.target.checked; maj(); } }), libelle);
      };
      var idNom = 'p' + (++compteurId), idSrc = 'p' + (++compteurId);
      return h('div', { class: 'produit' },
        h('div', { class: 'produit-tete' }, h('h3', { text: 'Produit ' + (i + 1) }),
          lecture() ? null : h('button', { type: 'button', class: 'bouton-danger', text: 'Retirer', onclick: function () { m.produits.splice(i, 1); s.sauver(); rendreListe(); } })),
        h('div', { class: 'champ' }, h('label', { for: idNom, text: 'Nom du produit' }),
          h('input', { type: 'text', id: idNom, value: p.nom, maxlength: 120, disabled: lecture(), placeholder: 'Par exemple : cookie chocolat noisette', oninput: function (ev) { p.nom = ev.target.value; maj(); } })),
        h('div', { class: 'choix' }, marque('sans_gluten', 'Sans gluten'), marque('sans_lactose', 'Sans lactose'), marque('vegan', 'Vegan'), marque('frais', 'À conserver au froid')),
        h('div', { class: 'champ' }, h('label', { for: idSrc, text: 'Provenance' }),
          h('select', { id: idSrc, disabled: lecture(), onchange: function (ev) { p.source = ev.target.value; maj(); } },
            h('option', { value: '', text: 'Choisir…' }),
            SOURCES.map(function (o) { var opt = h('option', { value: o[0], text: o[1] }); if (p.source === o[0]) opt.selected = true; return opt; }))),
        h('details', { class: 'repli' }, h('summary', null, resumeAll),
          h('div', { class: 'allergenes' }, ALLERGENES.map(function (a) {
            return h('label', { class: 'case' }, h('input', { type: 'checkbox', checked: p.allergenes.indexOf(a[0]) >= 0, disabled: lecture(), onchange: function (ev) {
              p.allergenes = p.allergenes.filter(function (x) { return x !== a[0]; });
              if (ev.target.checked) p.allergenes.push(a[0]);
              majResume(); maj();
            } }), h('span', { text: a[1] }));
          }))),
        zoneAlertes);
    }
    function rendreListe() {
      remplacer(zoneListe, 
        m.produits.length ? m.produits.map(carteProduit) : h('p', { class: 'discret', text: 'Aucun produit déclaré pour le moment.' }),
        lecture() || m.produits.length >= 100 ? null : h('button', { type: 'button', class: 'bouton bouton-secondaire', text: 'Ajouter un produit', onclick: function () {
          m.produits.push({ nom: '', sans_gluten: false, sans_lactose: false, vegan: false, source: '', allergenes: [], frais: false });
          s.sauver(); rendreListe();
          var champs = zoneListe.querySelectorAll('input[type="text"]'); if (champs.length) champs[champs.length - 1].focus();
        } }));
    }
    function rendreAnalyse() {
      remplacer(zoneAnalyse, m.atelier_partage === true ? h('div', { class: 'pile', style: 'gap:8px;margin-top:12px' },
        caseACocher('J\'ai une analyse ou une certification sans gluten pour mes produits.', m.analyse_ou_certification, function (v) { m.analyse_ou_certification = v; s.sauver(); rendreListe(); }),
        h('p', { class: 'discret' }, 'Envoyez-la dans ', h('a', { href: '#/documents', text: 'Mes documents' }), ', rubrique « Analyse ou certification ».')) : '');
    }
    rendreListe(); rendreAnalyse();

    return h('div', { class: 'pile' },
      entetePage(cuisine ? 'Entièrement sans gluten et sans lactose' : 'Sans gluten, sans lactose ou les deux', 'Mes produits',
        cuisine ? 'Au Jardin des Saveurs et en food truck, chaque produit est sans gluten et sans lactose.'
          : 'Déclarez chaque produit que vous vendrez, avec ses mentions et ses allergènes.'),
      bandeauVerrou(),
      avisBrouillon('produits', s),
      carte('Votre atelier', [
        h('p', { text: 'Votre atelier travaille-t-il aussi avec du blé ou du gluten ?' }),
        groupeRadios('atelier', [[true, 'Oui'], [false, 'Non']], m.atelier_partage, function (v) { m.atelier_partage = v; s.sauver(); rendreAnalyse(); rendreListe(); }),
        zoneAnalyse]),
      carte('Vos produits', zoneListe),
      carte('Étiquettes et présentoir', [
        h('p', { class: 'discret', text: 'Une photo nette de l\'étiquette de chaque produit emballé (ingrédients et mentions), et une photo de votre présentoir.' }),
        h('h3', { text: 'Étiquettes' }),
        blocFichiers('etiquette', 'Ajouter des photos d\'étiquettes', { vignettes: true, multiple: true }),
        h('h3', { text: 'Présentoir' }),
        blocFichiers('presentoir', 'Ajouter une photo du présentoir', { vignettes: true })]),
      carte('Déclaration sur l\'honneur', [
        caseACocher(DECLARATION, m.declaration_honneur, function (v) { m.declaration_honneur = v; s.sauver(); }),
        e.declaration_honneur && e.declaration_le ? h('p', { class: 'discret', text: 'Déclaration enregistrée le ' + dateCourte(e.declaration_le) + '.' }) : null]),
      barreEnregistrer('Enregistrer mes produits', function () {
        if (bloquant()) throw new Error('Avec un atelier partagé, ce produit ne peut pas être annoncé sans gluten, sauf analyse ou certification.');
        if (m.produits.some(function (p) { return !String(p.nom || '').trim(); })) throw new Error('Chaque produit doit avoir un nom. Complétez-le ou retirez le produit.');
        var d = copie(m);
        d.produits = d.produits.map(function (p) { if (!p.source) p.source = null; return p; });
        return sauverSection('produits', d);
      })
    );
  }

  function pageDocuments() {
    var e = etat.fiche.exposant;
    var cuisine = CUISINE.indexOf(e.espace) >= 0;
    var bloc = function (type, requis) {
      var d = DOCS[type];
      return h('section', { class: 'carte' },
        h('div', { class: 'actions', style: 'justify-content:space-between' }, h('h2', { text: d.titre }),
          requis ? pastille('attente', 'Obligatoire') : pastille('neutre', 'Si concerné')),
        h('p', { class: 'discret', text: d.aide }),
        blocFichiers(type, fichiersDe(type).length ? 'Ajouter un autre fichier' : 'Envoyer le fichier'));
    };
    return h('div', { class: 'pile' },
      entetePage('Pièces justificatives', 'Mes documents', 'FLORE vérifie chaque pièce. Vous voyez ici son état : reçue, validée ou à refaire.'),
      bandeauVerrou(),
      bloc('assurance', true),
      bloc('kbis', true),
      cuisine ? bloc('hygiene', true) : null,
      bloc('certification', false),
      bloc('autre', false));
  }

  function pageLogistique() {
    var e = etat.fiche.exposant;
    var equipe = (e.equipe || []).map(function (x) { return { prenom: x.prenom || '', nom: x.nom || '' }; });
    while (equipe.length < 2) equipe.push({ prenom: '', nom: '' });
    var vehicules = (e.vehicules || []).map(function (x) { return { type: x.type || '', plaque: x.plaque || '' }; });
    if (!vehicules.length) vehicules.push({ type: '', plaque: '' });
    var s = modeleSection('logistique', {
      equipe: equipe, vehicules: vehicules, materiel_apporte: e.materiel_apporte || '', arrivee: e.arrivee || null,
      heure_arrivee_precise: e.heure_arrivee_precise || '', tel_jour_j: e.tel_jour_j || ''
    });
    var m = s.m;
    var zoneEquipe = h('div', { class: 'pile', style: 'gap:10px' });
    var zoneVehicules = h('div', { class: 'pile', style: 'gap:10px' });

    function lignes(zone, liste, cles, max, min, libelleAjout, rendre) {
      remplacer(zone, 
        liste.map(function (x, i) {
          return h('div', { class: 'ligne-saisie' },
            cles.map(function (k) {
              var id = 'l' + (++compteurId);
              return h('div', { class: 'champ' }, h('label', { for: id, text: k[1] + (cles[0] === k ? ' ' + (i + 1) : '') }),
                h('input', { type: 'text', id: id, value: x[k[0]], maxlength: k[2], disabled: lecture(), placeholder: k[3] || null, autocomplete: 'off',
                  oninput: function (ev) { x[k[0]] = ev.target.value; s.sauver(); } }));
            }),
            !lecture() && liste.length > min ? h('button', { type: 'button', class: 'bouton-danger', 'aria-label': 'Retirer la ligne ' + (i + 1), text: 'Retirer', onclick: function () { liste.splice(i, 1); s.sauver(); rendre(); } }) : h('span'));
        }),
        !lecture() && liste.length < max ? h('button', { type: 'button', class: 'bouton bouton-secondaire', text: libelleAjout, onclick: function () {
          var o = {}; cles.forEach(function (k) { o[k[0]] = ''; }); liste.push(o); s.sauver(); rendre();
        } }) : null);
    }
    function rendreEquipe() { lignes(zoneEquipe, m.equipe, [['prenom', 'Prénom', 80], ['nom', 'Nom', 80]], 4, 1, 'Ajouter une personne', rendreEquipe); }
    function rendreVehicules() { lignes(zoneVehicules, m.vehicules, [['type', 'Véhicule', 80, 'Voiture, utilitaire…'], ['plaque', 'Plaque', 20, 'AB-123-CD']], 2, 1, 'Ajouter un véhicule', rendreVehicules); }
    rendreEquipe(); rendreVehicules();

    var c = function (k, o) { return champ(Object.assign({ valeur: m[k], surSaisie: function (v) { m[k] = v; s.sauver(); } }, o)); };
    return h('div', { class: 'pile' },
      entetePage('Le jour J', 'Ma logistique', 'Pour préparer vos badges, votre accès et votre installation.'),
      bandeauVerrou(),
      avisBrouillon('logistique', s),
      carte('Votre équipe sur place', [h('p', { class: 'discret', text: 'De 2 à 4 personnes, pour les badges exposants.' }), zoneEquipe]),
      carte('Vos véhicules', [h('p', { class: 'discret', text: '1 ou 2 véhicules, pour l\'accès au déchargement et au parking.' }), zoneVehicules]),
      carte('Votre arrivée', [
        groupeRadios('arrivee', [['vendredi_14_18', 'Vendredi 16 avril, de 14h à 18h'], ['samedi_7_9', 'Samedi 17 avril, de 7h à 9h']], m.arrivee, function (v) { m.arrivee = v; s.sauver(); }),
        c('heure_arrivee_precise', { label: 'Heure d\'arrivée prévue (facultatif)', max: 100, placeholder: 'Par exemple : vers 15h30' })]),
      carte('Votre matériel', c('materiel_apporte', { label: 'Matériel que vous apportez', max: 2000, multi: true, lignes: 4, aide: 'Tables, vitrine, réfrigérateur, éclairage, présentoirs…' })),
      carte('Le jour J', c('tel_jour_j', { label: 'Téléphone joignable le jour J', type: 'tel', max: 30, inputmode: 'tel', autocomplete: 'tel' })),
      barreEnregistrer('Enregistrer ma logistique', function () { return sauverSection('logistique', copie(m)); })
    );
  }

  function pageDemandes() {
    var f = etat.fiche;
    var id = 'd' + (++compteurId);
    var zone = h('textarea', { id: id, rows: 5, maxlength: 5000, placeholder: 'Votre question ou votre demande' });
    if (etat.reponseA) {
      zone.value = 'En réponse à votre message' + (etat.reponseA !== true ? ' du ' + dateLongue(etat.reponseA) : '') + ' :\n';
      etat.reponseA = null;
      setTimeout(function () { zone.focus(); zone.setSelectionRange(zone.value.length, zone.value.length); }, 60);
    }
    var msg = h('div', { 'aria-live': 'polite' });
    var bouton = h('button', { type: 'button', class: 'bouton bouton-principal', text: 'Envoyer ma demande' });
    bouton.addEventListener('click', async function () {
      var t = zone.value.trim();
      remplacer(msg);
      if (!t) { remplacer(msg, h('div', { class: 'message message-alerte', text: 'Écrivez votre demande avant de l\'envoyer.' })); return; }
      bouton.disabled = true; bouton.textContent = 'Envoi…';
      try {
        var r = await api.demande(t);
        etat.fiche = r.fiche; afficher(true); toast('Demande envoyée');
      } catch (e) {
        remplacer(msg, h('div', { class: 'message message-erreur', role: 'alert', text: messageErreur(e) }));
        bouton.disabled = false; bouton.textContent = 'Envoyer ma demande';
      }
    });
    var liste = f.demandes || [];
    return h('div', { class: 'pile' },
      entetePage('Toujours ouvert', 'Mes demandes', 'Une question, une modification après le ' + dateLongue(f.parametres.date_verrouillage) + ' ? Écrivez-nous ici, nous vous répondons sur cette page.'),
      etat.apercu ? null : carte('Poser une question ou faire une demande', [
        h('div', { class: 'champ' }, h('label', { for: id, class: 'sr', text: 'Votre demande' }), zone),
        h('div', { class: 'actions' }, bouton), msg]),
      carte('Vos demandes', liste.length ? h('div', { class: 'pile', style: 'gap:14px' }, liste.map(function (d) {
        var st = ETATS_DEMANDE[d.statut] || ETATS_DEMANDE.recue;
        return h('article', { class: 'demande' },
          h('div', { class: 'demande-tete' }, h('span', { text: 'Envoyée le ' + dateCourte(d.cree_le) }), pastille(st[0], st[1])),
          h('p', { class: 'demande-texte', text: d.texte }),
          d.reponse ? h('div', { class: 'demande-reponse' }, h('b', { text: 'Réponse de FLORE' }), d.reponse) : null);
      })) : h('p', { class: 'discret', text: 'Vous n\'avez pas encore fait de demande.' }))
    );
  }

  function pageInfos() {
    var p = etat.fiche.parametres;
    var textes = (etat.fiche.contenus || []).map(function (c) {
      var corps = h('div', { class: 'md' }); corps.innerHTML = window.FLORE_MD ? window.FLORE_MD.rendre(c.texte) : '';
      var bloc = carte(c.titre, corps); bloc.id = 'texte-' + c.cle; return bloc;
    });
    return h('div', { class: 'pile' },
      entetePage('FLORE 2027', 'Infos pratiques'),
      p.texte_infos_pratiques ? carte('Horaires et installation', h('p', { class: 'texte-libre', text: p.texte_infos_pratiques })) : null,
      textes,
      carte('Les règles de vente', h('ol', { class: 'regles' }, REGLES.map(function (r) { return h('li', { text: r }); }))),
      p.cgv_url ? carte('Conditions générales de vente', h('p', null, h('a', { href: p.cgv_url, target: '_blank', rel: 'noopener', text: 'Lire les conditions générales de vente exposant' })))
        : texteCgv() ? null : carte('Conditions générales de vente', h('p', { class: 'discret', text: 'Les conditions générales de vente exposant seront disponibles ici prochainement.' })),
      carte('Nous contacter', h('p', null, 'Écrivez-nous à ', h('a', { href: 'mailto:' + C.contact, text: C.contact }), ', ou passez par ', h('a', { href: '#/demandes', text: 'Mes demandes' }), '.'))
    );
  }

  var RENDUS = {
    accueil: pageAccueil, stand: pageStand, coordonnees: pageCoordonnees, communication: pageCommunication,
    produits: pageProduits, documents: pageDocuments, logistique: pageLogistique, demandes: pageDemandes, infos: pageInfos
  };

  // ================================================================== Navigation
  function pageCourante() {
    var m = location.hash.match(/^#\/([a-z]+)/);
    var id = m && m[1];
    return RENDUS[id] ? id : 'accueil';
  }

  function majOnglets() {
    var lat = document.getElementById('laterale'), zone = document.getElementById('onglets-in'), menu = document.getElementById('menu');
    if (!etat.fiche) {
      lat.classList.add('cache'); document.body.classList.remove('avec-laterale', 'menu-ouvert');
      if (menu) menu.classList.add('cache');
      return;
    }
    lat.classList.remove('cache'); document.body.classList.add('avec-laterale');
    if (menu) menu.classList.remove('cache');
    var b = bilan(etat.fiche), courant = pageCourante();
    remplacer(zone, PAGES.map(function (p) {
      var fait = b.pages[p.id];
      return h('a', { class: 'lat-lien', href: '#/' + p.id, 'aria-current': p.id === courant ? 'page' : null },
        h('span', { class: 'lat-puce' + (fait === undefined ? ' sans' : fait ? ' fait' : ''), 'aria-hidden': 'true' }),
        h('span', { text: p.titre }), fait ? h('span', { class: 'sr', text: ' (terminé)' }) : null);
    }));
    var nom = document.getElementById('lat-nom');
    if (nom) nom.textContent = etat.fiche.exposant.nom_affiche || '';
  }

  function afficher(garderDefilement) {
    if (!etat.fiche) return;
    var id = pageCourante();
    var y = window.scrollY;
    majOnglets();
    remplacer(app, h('div', { class: 'pile' }, bandeauAnnonce(), RENDUS[id]()));
    document.body.classList.remove('menu-ouvert');
    document.title = (etat.apercu ? 'Vue FLORE · ' : '') + PAGES.find(function (p) { return p.id === id; }).titre + ' · Espace exposant FLORE';
    if (garderDefilement) window.scrollTo(0, y);
    else { window.scrollTo(0, 0); app.focus({ preventScroll: true }); }
  }

  window.addEventListener('hashchange', function () { if (etat.fiche) afficher(false); });
  document.getElementById('menu').addEventListener('click', function () {
    var ouvert = document.body.classList.toggle('menu-ouvert');
    this.setAttribute('aria-expanded', ouvert ? 'true' : 'false');
  });
  document.getElementById('voile-menu').addEventListener('click', function () { document.body.classList.remove('menu-ouvert'); });

  // ================================================================== Connexion
  function montrerSortie(visible) { document.getElementById('sortie').classList.toggle('cache', !visible || etat.apercu); }

  function ecranConnexion(message) {
    etat.fiche = null; majOnglets(); montrerSortie(false);
    document.title = 'Connexion · Espace exposant FLORE';
    var msg = h('div', { 'aria-live': 'polite' }, message ? h('div', { class: 'message message-erreur', role: 'alert', text: message }) : null);
    var email = h('input', { type: 'email', id: 'email', autocomplete: 'email', inputmode: 'email', required: true, value: etat.email, placeholder: 'vous@exemple.fr' });
    var bouton = h('button', { type: 'submit', class: 'bouton bouton-principal bouton-plein', text: 'Recevoir mon code' });
    var form = h('form', { class: 'pile', style: 'gap:14px', novalidate: true },
      h('div', { class: 'champ' }, h('label', { for: 'email', text: 'Votre adresse e-mail' }), email),
      h('label', { class: 'case' },
        h('input', { type: 'checkbox', id: 'rester', checked: etat.rester, onchange: function (ev) { etat.rester = ev.target.checked; } }),
        h('span', null, 'Rester connecté 30 jours sur cet appareil', h('span', { class: 'discret', style: 'display:block', text: 'À décocher sur un ordinateur partagé.' }))),
      bouton, msg);
    form.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var v = email.value.trim().toLowerCase();
      remplacer(msg);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) { remplacer(msg, h('div', { class: 'message message-alerte', role: 'alert', text: 'Saisissez une adresse e-mail valide.' })); return; }
      bouton.disabled = true; bouton.textContent = 'Envoi du code…';
      try {
        await api.envoyerCode(v);
        etat.email = v; ecranCode();
      } catch (e) {
        bouton.disabled = false; bouton.textContent = 'Recevoir mon code';
        var texte = /rate|too many|security purposes/i.test(e.message || '') || e.status === 429
          ? 'Trop de demandes de code. Patientez une minute, puis réessayez.'
          : /fetch|network|load failed/i.test(e.message || '') ? 'Connexion impossible. Vérifiez votre réseau et réessayez.'
          : 'Cette adresse n\'est pas reconnue. Écrivez-nous à ' + C.contact + '.';
        remplacer(msg, h('div', { class: 'message message-erreur', role: 'alert', text: texte }));
      }
    });
    remplacer(app, h('div', { class: 'connexion' }, h('div', { class: 'carte pile', style: 'gap:18px' },
      h('div', { class: 'titre-page' }, h('span', { class: 'surtitre', text: 'FLORE 2027 · Exposants' }), h('h1', { text: 'Votre espace exposant FLORE' }),
        h('p', { text: 'Saisissez l\'adresse e-mail que vous avez communiquée à FLORE. Vous recevrez un code de connexion à 6 chiffres.' })),
      form)));
    setTimeout(function () { email.focus(); }, 50);
  }

  function ecranCode() {
    document.title = 'Code de connexion · Espace exposant FLORE';
    var msg = h('div', { 'aria-live': 'polite' });
    var code = h('input', { type: 'text', id: 'code', class: 'code-saisie', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: 8, pattern: '[0-9]*', });
    var bouton = h('button', { type: 'submit', class: 'bouton bouton-principal bouton-plein', text: 'Se connecter' });
    var renvoi = h('button', { type: 'button', class: 'bouton-lien', disabled: true });
    var attente = 60, minuteur = null;
    function majRenvoi() {
      if (attente > 0) { renvoi.disabled = true; renvoi.textContent = 'Je n\'ai pas reçu le code (nouvel envoi dans ' + attente + ' s)'; }
      else { renvoi.disabled = false; renvoi.textContent = 'Je n\'ai pas reçu le code : le renvoyer'; }
    }
    function lancerMinuteur() {
      attente = 60; majRenvoi(); clearInterval(minuteur);
      minuteur = setInterval(function () { attente--; majRenvoi(); if (attente <= 0) clearInterval(minuteur); }, 1000);
    }
    renvoi.addEventListener('click', async function () {
      remplacer(msg);
      try { await api.envoyerCode(etat.email); lancerMinuteur(); remplacer(msg, h('div', { class: 'message message-ok', text: 'Un nouveau code vient de partir.' })); }
      catch (e) { remplacer(msg, h('div', { class: 'message message-erreur', role: 'alert', text: /rate|too many|security purposes/i.test(e.message || '') ? 'Patientez encore un peu avant de redemander un code.' : messageErreur(e) })); }
    });
    var form = h('form', { class: 'pile', style: 'gap:14px', novalidate: true },
      h('div', { class: 'champ' }, h('label', { for: 'code', text: 'Code reçu par e-mail' }), code),
      bouton, msg,
      h('p', { class: 'discret', text: 'Le code arrive de ' + C.contact + ' et reste valable 15 minutes. Pensez à regarder dans vos courriers indésirables.' }),
      h('div', { class: 'pile', style: 'gap:6px;align-items:flex-start' }, renvoi,
        h('button', { type: 'button', class: 'bouton-lien', text: 'Utiliser une autre adresse', onclick: function () { clearInterval(minuteur); ecranConnexion(); } })));
    async function valider() {
      var v = code.value.replace(/\D/g, '');
      remplacer(msg);
      if (v.length < 6) { remplacer(msg, h('div', { class: 'message message-alerte', role: 'alert', text: 'Saisissez les 6 chiffres du code.' })); return; }
      bouton.disabled = true; bouton.textContent = 'Connexion…';
      try {
        await api.verifierCode(etat.email, v, etat.rester);
        clearInterval(minuteur);
        await chargerFiche();
      } catch (e) {
        bouton.disabled = false; bouton.textContent = 'Se connecter';
        remplacer(msg, h('div', { class: 'message message-erreur', role: 'alert', text: messageErreur(e) }));
      }
    }
    form.addEventListener('submit', function (ev) { ev.preventDefault(); valider(); });
    code.addEventListener('input', function () {
      code.value = code.value.replace(/\D/g, '').slice(0, 8);
      if (code.value.length === 6) valider();
    });
    remplacer(app, h('div', { class: 'connexion' }, h('div', { class: 'carte pile', style: 'gap:18px' },
      h('div', { class: 'titre-page' }, h('span', { class: 'surtitre', text: 'Étape 2 sur 2' }), h('h1', { text: 'Saisissez votre code' }),
        h('p', null, 'Nous venons d\'envoyer un code à ', h('b', { text: etat.email }), '.')),
      form)));
    lancerMinuteur();
    setTimeout(function () { code.focus(); }, 50);
  }

  function ecranNonReconnu(admin) {
    etat.fiche = null; majOnglets(); montrerSortie(true);
    remplacer(app, h('div', { class: 'connexion' }, h('div', { class: 'carte pile', style: 'gap:16px' },
      admin
        ? [h('h1', { text: 'Adresse d\'administration' }), h('p', { text: 'Cette adresse donne accès à l\'administration de l\'espace exposant.' }),
           h('a', { class: 'bouton bouton-principal', href: 'admin/', text: 'Ouvrir l\'administration' })]
        : [h('h1', { text: 'Adresse non reconnue' }), h('p', null, 'Cette adresse n\'est pas reconnue. Écrivez-nous à ', h('a', { href: 'mailto:' + C.contact, text: C.contact }), '.')],
      h('button', { type: 'button', class: 'bouton-lien', text: 'Se déconnecter', onclick: function () { api.deconnexion().then(function () { ecranConnexion(); }); } }))));
  }

  async function chargerFiche() {
    remplacer(app, h('div', { class: 'chargement', text: 'Chargement de votre espace…' }));
    try {
      var f = etat.apercu ? await api.lireApercu(APERCU) : await api.lire();
      if (!f && etat.apercu) {
        remplacer(app, h('div', { class: 'connexion' }, h('div', { class: 'carte pile', style: 'gap:12px' },
          h('h1', { text: 'Fiche introuvable' }), h('p', { text: 'Cette structure n\'existe plus, ou votre compte n\'a pas accès à la vue FLORE.' }))));
        return;
      }
      if (!f) {
        var admin = false;
        try { admin = await api.estAdmin(); } catch (e) { /* rien */ }
        ecranNonReconnu(admin);
        return;
      }
      etat.fiche = f;
      montrerSortie(true);
      afficher(false);
    } catch (e) {
      remplacer(app, h('div', { class: 'connexion' }, h('div', { class: 'carte pile', style: 'gap:14px' },
        h('h1', { text: 'Chargement impossible' }), h('p', { text: messageErreur(e) }),
        h('button', { type: 'button', class: 'bouton bouton-principal', text: 'Réessayer', onclick: chargerFiche }))));
    }
  }

  // ================================================================== Démarrage
  document.getElementById('sortie').addEventListener('click', async function () {
    await api.deconnexion();
    ecranConnexion();
  });

  async function demarrer() {
    if (!api) {
      remplacer(app, h('div', { class: 'connexion' }, h('div', { class: 'carte pile', style: 'gap:12px' },
        h('h1', { text: 'Votre espace exposant FLORE' }),
        h('p', null, 'L\'espace ouvre très prochainement. Pour toute question : ', h('a', { href: 'mailto:' + C.contact, text: C.contact }), '.'))));
      return;
    }
    if (etat.apercu) {
      document.body.classList.add('mode-apercu');
      document.body.insertBefore(h('div', { class: 'bandeau-apercu', role: 'note' },
        h('b', { text: 'Vue FLORE' }), ' · Vous voyez cet espace exactement comme l\'exposant, en lecture seule.'), document.body.firstChild);
      var s0 = null;
      try { s0 = await api.session(); } catch (e) { /* rien */ }
      if (!s0) {
        remplacer(app, h('div', { class: 'connexion' }, h('div', { class: 'carte pile', style: 'gap:12px' },
          h('h1', { text: 'Vue FLORE' }), h('p', null, 'Connectez-vous d\'abord à ', h('a', { href: 'admin/', text: 'l\'administration' }), '.'))));
        return;
      }
      await chargerFiche();
      return;
    }
    if (api.demo) {
      document.body.insertBefore(h('div', { class: 'message message-alerte', style: 'border-radius:0;text-align:center;font-weight:800' },
        'Mode démonstration : données fictives, rien n\'est enregistré. Adresse demo@exemple.fr, code 123456.'), document.body.firstChild);
    }
    api.surChangement(function (evt) { if (evt === 'SIGNED_OUT' && etat.fiche) ecranConnexion(); });
    var s = null;
    try { s = await api.session(); } catch (e) { /* pas de session */ }
    if (s) await chargerFiche(); else ecranConnexion();
  }

  demarrer();
})();
