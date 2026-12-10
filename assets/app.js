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
  var etat = { fiche: null, email: '', apercu: !!APERCU, equipe: false, rester: true };
  // Mes messages et questions de FLORE à côté du champ (assets/echanges.js)
  window.FLORE_ESPACE = { etat: etat, afficher: function (g) { afficher(g); }, toast: function (t) { toast(t); }, formulaire: function () { return formulaire(); } };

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
  // Montant rond sans décimales (99 €), sinon au centime
  var prix = function (n) { n = Number(n) || 0; return Number.isInteger(n) ? new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(n) : euros(n); };
  var dateLongue = function (iso) { return new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', timeZone: 'Europe/Paris' }).format(new Date(iso)); };
  // Date du jour (AAAA-MM-JJ) en toutes lettres : « 31 mars », « 1er avril » ; avec l'année si demandé
  var jourLong = function (j, annee) {
    if (!j) return '';
    var d = new Date(String(j).slice(0, 10) + 'T12:00:00Z');
    var t = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: annee ? 'numeric' : undefined, timeZone: 'UTC' }).format(d);
    return t.replace(/^1 /, '1er ');
  };
  // Jour de Paris (AAAA-MM-JJ) d'un instant
  var jourParis = function (d) { return new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Europe/Paris' }).format(d); };
  var dateCourte = function (iso) {
    return new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' }).format(new Date(iso));
  };
  var pluriel = function (n, mot) { return n + ' ' + mot + (n > 1 ? 's' : ''); };
  var copie = function (o) { return JSON.parse(JSON.stringify(o)); };
  // Lecture seule : fiche figée (après la date 3), page Mon stand après la date 2, ou vue FLORE en lecture.
  // L'équipe qui peut modifier cet exposant remplit sa fiche à toute date ; sinon la vue FLORE est en lecture
  var lecture = function () {
    if (!etat.fiche || etat.equipe) return false;
    if (etat.apercu || etat.fiche.fiche_figee || etat.fiche.verrouille) return true;
    return !!etat.fiche.options_figees && pageCourante() === 'stand';
  };
  var QG = 'https://admin.flore-festival.fr/#/exposants';
  function enreg(section, donnees) { return etat.equipe ? api.enregistrerPour(APERCU, section, donnees) : api.enregistrer(section, donnees); }
  async function rechargerApercu() { var f = await api.lireApercu(APERCU); if (f) { etat.fiche = f; afficher(true); } }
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
    kbis: { titre: 'Justificatif d\'existence (Kbis)', court: 'votre justificatif d\'existence', aide: 'Extrait Kbis de moins de 6 mois.' },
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

  // ================================================================== Formulaire de l'édition
  // Les questions propres à une édition (électricité, dégustation, engagements…) sont rangées en base
  // (parametres.formulaire) : l'année suivante, on les change sans toucher au code. Celui-ci sert de
  // référence tant que la base n'a pas encore son formulaire.
  var OUI_NON = [[true, 'Oui'], [false, 'Non']];
  var FORMULAIRE_DEFAUT = [
    { id: 'electricite_besoin', section: 'stand', bloc: 'electricite', type: 'choix', obligatoire: true, libelle: 'Avez-vous besoin d\'électricité ?',
      options: [['non', 'Non, je n\'ai pas d\'appareil électrique'], ['oui', 'Oui, j\'ai des appareils électriques']] },
    { id: 'appareils', section: 'stand', bloc: 'electricite', type: 'appareils', obligatoire: true, si: { champ: 'electricite_besoin', egal: 'oui' },
      libelle: 'Vos appareils, une ligne par type',
      aide: 'Relevez la puissance sur la plaque de chaque appareil, en W (1 kW = 1 000 W). Sans plaque, repères : LED 10 W, caisse 30 W, frigo 150 W, vitrine froide 300 W, cafetière 1 000 W, induction 2 000 W, plancha 2 500 W, friteuse 3 000 W.' },
    { id: 'puissance_simultanee', section: 'stand', bloc: 'electricite', type: 'nombre', unite: 'W', si: { champ: 'electricite_besoin', egal: 'oui' },
      libelle: 'Puissance maximale utilisée en même temps (W)',
      aide: 'Exemple : plancha 2 500 W et frigo 150 W allumés ensemble = 2 650 W. Vous ne savez pas ? Laissez vide, nous vous appelons pour le caler ensemble.' },
    { id: 'cuisson', section: 'stand', bloc: 'electricite', type: 'choix', si: { champ: 'electricite_besoin', egal: 'oui' }, libelle: 'Cuisson ou chauffe',
      options: [['journee', 'Toute la journée'], ['midi_soir', 'Surtout midi et soir'], ['ponctuel', 'Ponctuellement'], ['aucune', 'Pas de cuisson']] },
    { id: 'souhaits', section: 'stand', bloc: 'souhaits', type: 'texte_long', libelle: 'Voisinage souhaité ou à éviter, besoins particuliers',
      aide: 'Sans garantie : nous faisons au mieux.' },

    { id: 'categories', section: 'produits', bloc: 'vente', type: 'cases', obligatoire: true, libelle: 'Votre catégorie',
      options: [['sucre', 'Alimentaire sucré'], ['sale', 'Alimentaire salé'], ['restauration', 'Restauration'], ['epicerie', 'Épicerie, produits emballés'],
        ['cosmetique', 'Cosmétique, bien-être'], ['createur', 'Créateur, artisanat'], ['association', 'Association, information']] },
    { id: 'afdiag', section: 'produits', bloc: 'vente', type: 'choix', obligatoire: true, libelle: 'Êtes-vous certifié AFDIAG ?',
      options: [['oui', 'Oui'], ['en_cours', 'En cours'], ['non', 'Non']] },
    { id: 'degustation', section: 'produits', bloc: 'vente', type: 'oui_non', obligatoire: true, libelle: 'Proposez-vous une dégustation sur votre stand ?',
      aide: 'En Boutique, la dégustation se fait avec la procédure du dossier exposant.' },
    { id: 'paiement', section: 'produits', bloc: 'vente', type: 'cases', obligatoire: true, libelle: 'Paiements acceptés sur votre stand',
      options: [['especes', 'Espèces'], ['carte', 'Carte bancaire'], ['tickets', 'Tickets restaurant']] },
    { id: 'portions_benevoles', section: 'produits', bloc: 'vente', type: 'nombre', libelle: 'Portions que vous pouvez offrir aux bénévoles',
      aide: 'Facultatif. Dans l\'esprit solidaire de FLORE, quelques portions pour les bénévoles qui font vivre le festival.' },

    { id: 'ft_longueur', section: 'logistique', bloc: 'foodtruck', type: 'nombre', unite: 'm', obligatoire: true, si: { espace: ['foodtruck'] }, libelle: 'Longueur du food truck (m)' },
    { id: 'ft_hauteur', section: 'logistique', bloc: 'foodtruck', type: 'nombre', unite: 'm', obligatoire: true, si: { espace: ['foodtruck'] }, libelle: 'Hauteur (m)' },
    { id: 'ft_poids', section: 'logistique', bloc: 'foodtruck', type: 'nombre', unite: 't', si: { espace: ['foodtruck'] }, libelle: 'Poids (t)' },
    { id: 'ft_cote', section: 'logistique', bloc: 'foodtruck', type: 'choix', obligatoire: true, si: { espace: ['foodtruck'] }, libelle: 'Côté de service',
      options: [['gauche', 'Gauche'], ['droite', 'Droite']] },

    { id: 'gaz', section: 'engagements', bloc: 'cuisson', type: 'oui_non', obligatoire: true,
      si: { ou: [{ espace: ['jardin', 'foodtruck'] }, { champ: 'cuisson', dans: ['journee', 'midi_soir', 'ponctuel'] }] },
      libelle: 'Utilisez-vous du gaz ?', aide: 'Bouteille de 13 kg conforme, détendeur valide, à valider avec l\'organisation avant le jour J. Barbecue et feu de bois interdits.' },
    { id: 'gaz_bouteilles', section: 'engagements', bloc: 'cuisson', type: 'nombre', obligatoire: true, si: { champ: 'gaz', egal: true }, libelle: 'Nombre de bouteilles de 13 kg' },
    { id: 'extincteur', section: 'engagements', bloc: 'cuisson', type: 'case', obligatoire: true,
      si: { ou: [{ espace: ['jardin', 'foodtruck'] }, { champ: 'cuisson', dans: ['journee', 'midi_soir', 'ponctuel'] }] },
      libelle: 'J\'aurai un extincteur adapté sur mon stand (poudre ABC 6 kg ou CO2 2 kg), obligatoire dès qu\'il y a cuisson ou chauffe.' },
    { id: 'friteuse', section: 'engagements', bloc: 'cuisson', type: 'case',
      si: { ou: [{ espace: ['jardin', 'foodtruck'] }, { champ: 'cuisson', dans: ['journee', 'midi_soir', 'ponctuel'] }] },
      libelle: 'Si j\'utilise une friteuse, elle dispose d\'un système d\'extinction et d\'un bac à huiles usagées.' },
    { id: 'guide_lu', section: 'engagements', bloc: 'engagements', type: 'case', obligatoire: true,
      libelle: 'J\'ai lu le dossier exposant FLORE et j\'applique sa méthode : matériel dédié, vérification de chaque étiquette, préparation au propre, traçabilité.' },
    { id: 'composition_affichee', section: 'engagements', bloc: 'engagements', type: 'case', obligatoire: true,
      libelle: 'J\'affiche clairement la composition de mes produits et je respecte les normes d\'hygiène en vigueur.' },
    { id: 'doute', section: 'engagements', bloc: 'engagements', type: 'case', obligatoire: true,
      libelle: 'Au moindre doute sur un ingrédient, une trace ou une contamination, je préviens l\'organisation avant l\'événement : dans le doute, je ne sers pas.' },
    { id: 'volet_jardin', section: 'engagements', bloc: 'engagements', type: 'case', obligatoire: true, si: { espace: ['jardin', 'foodtruck'] },
      libelle: 'Je garantis que tout ce qui est consommé sur place est entièrement sans gluten et sans lactose, sans contamination croisée.' },
    { id: 'volet_boutique', section: 'engagements', bloc: 'engagements', type: 'case', obligatoire: true, si: { espace: ['boutique'] },
      libelle: 'Mon offre s\'inscrit dans la thématique sans gluten et/ou sans lactose.' },
    { id: 'charte', section: 'engagements', bloc: 'engagements', type: 'case', obligatoire: true,
      libelle: 'J\'ai lu et j\'accepte la charte de l\'exposant du dossier exposant FLORE.' },
    { id: 'reglement_site', section: 'engagements', bloc: 'engagements', type: 'case', obligatoire: true,
      libelle: 'Je respecte le règlement intérieur et le guide de sécurité d\'Ainterexpo, l\'affichage des prix et le droit de la consommation.' },
    { id: 'classement_m1', section: 'engagements', bloc: 'engagements', type: 'case', obligatoire: true,
      libelle: 'Tout ce que j\'apporte ou construis (toiles, tissus, décors, mobilier) est classé feu M1 ou équivalent, avec PV à présenter sur demande.' },
    { id: 'rgpd', section: 'engagements', bloc: 'donnees', type: 'case', obligatoire: true,
      libelle: 'J\'accepte que mes informations soient utilisées par MG Entertainment pour l\'organisation de FLORE. J\'ai un droit d\'accès, de rectification et de suppression à contact@flore-festival.fr.' },
    { id: 'droit_image', section: 'engagements', bloc: 'donnees', type: 'case',
      libelle: 'J\'accepte d\'être photographié(e) et filmé(e) pendant le festival, et que ces images servent à la communication de FLORE.' }
  ];
  function formulaire(f) {
    var p = (f || etat.fiche).parametres || {};
    return Array.isArray(p.formulaire) && p.formulaire.length ? p.formulaire : FORMULAIRE_DEFAUT;
  }
  function reponses(f) { return ((f || etat.fiche).exposant.dossier) || {}; }
  // Une question s'affiche selon l'espace de l'exposant ou une réponse précédente
  function condition(si, e, rep) {
    if (!si) return true;
    if (si.ou) return si.ou.some(function (c) { return condition(c, e, rep); });
    if (si.espace) return si.espace.indexOf(e.espace) >= 0;
    if (si.champ) {
      var v = rep[si.champ];
      if ('egal' in si) return v === si.egal;
      if (si.dans) return si.dans.indexOf(v) >= 0;
      return v !== undefined && v !== null && v !== '';
    }
    return true;
  }
  function questions(section, bloc, e, rep, f) {
    return formulaire(f).filter(function (q) { return q.section === section && (!bloc || q.bloc === bloc) && condition(q.si, e, rep); });
  }
  function repondu(q, v) {
    if (q.type === 'case') return v === true;
    if (q.type === 'cases') return Array.isArray(v) && v.length > 0;
    if (q.type === 'appareils') return Array.isArray(v) && v.some(function (a) { return a && a.nom && Number(a.w) > 0; });
    if (q.type === 'oui_non') return v === true || v === false;
    return v !== undefined && v !== null && String(v).trim() !== '';
  }

  // Rendu d'une question ; m.reponses est le brouillon de la section
  function champQuestion(q, rep, surChange) {
    var id = 'q' + (++compteurId);
    var lab = function (tag, attrs) { return h(tag || 'label', Object.assign({ for: tag ? null : id }, attrs || {}), q.libelle, q.obligatoire ? marqueRequis() : null); };
    var aide = q.aide ? h('div', { class: 'aide', text: q.aide }) : null;
    var v = rep[q.id];
    if (q.type === 'case') {
      return h('div', { class: 'champ' }, h('label', { class: 'case' },
        h('input', { type: 'checkbox', checked: v === true, disabled: lecture(), onchange: function (ev) { surChange(q.id, ev.target.checked ? true : null); } }),
        h('span', null, q.libelle, q.obligatoire ? marqueRequis() : null)), aide);
    }
    if (q.type === 'oui_non' || q.type === 'choix') {
      var opts = q.type === 'oui_non' ? OUI_NON : q.options;
      return h('fieldset', { class: 'champ groupe' }, lab('legend'), aide,
        h('div', { class: 'choix', role: 'radiogroup' }, opts.map(function (o) {
          return h('label', null, h('input', { type: 'radio', name: id, checked: v === o[0], disabled: lecture(), onchange: function () { surChange(q.id, o[0]); } }), o[1]);
        })));
    }
    if (q.type === 'cases') {
      var liste = Array.isArray(v) ? v.slice() : [];
      return h('fieldset', { class: 'champ groupe' }, lab('legend'), aide,
        h('div', { class: 'choix' }, q.options.map(function (o) {
          return h('label', null, h('input', { type: 'checkbox', checked: liste.indexOf(o[0]) >= 0, disabled: lecture(), onchange: function (ev) {
            liste = liste.filter(function (x) { return x !== o[0]; });
            if (ev.target.checked) liste.push(o[0]);
            surChange(q.id, liste.length ? liste : null);
          } }), o[1]);
        })));
    }
    if (q.type === 'appareils') {
      var app = Array.isArray(v) && v.length ? copie(v) : [{ nom: '', w: '', n: 1 }];
      var zone = h('div', { class: 'pile', style: 'gap:8px' });
      var total = h('div', { class: 'total-w' });
      var publier = function () {
        var propres = app.filter(function (a) { return String(a.nom || '').trim() || Number(a.w) > 0; })
          .map(function (a) { return { nom: String(a.nom || '').trim().slice(0, 80), w: Number(a.w) || 0, n: Math.max(1, Number(a.n) || 1) }; });
        surChange(q.id, propres.length ? propres : null);
        var t = propres.reduce(function (s, a) { return s + a.w * a.n; }, 0);
        total.textContent = 'Puissance totale installée : ' + new Intl.NumberFormat('fr-FR').format(t) + ' W';
      };
      var rendre = function () {
        remplacer(zone, app.map(function (a, i) {
          return h('div', { class: 'ligne-appareil' },
            h('input', { type: 'text', value: a.nom, maxlength: 80, placeholder: 'Appareil (plancha, frigo…)', 'aria-label': 'Appareil ' + (i + 1), disabled: lecture(), oninput: function (ev) { a.nom = ev.target.value; publier(); } }),
            h('input', { type: 'number', min: 0, step: 10, value: a.w, placeholder: 'W', 'aria-label': 'Puissance en W', inputmode: 'numeric', disabled: lecture(), oninput: function (ev) { a.w = ev.target.value; publier(); } }),
            h('input', { type: 'number', min: 1, max: 20, value: a.n, 'aria-label': 'Quantité', inputmode: 'numeric', disabled: lecture(), oninput: function (ev) { a.n = ev.target.value; publier(); } }),
            !lecture() && app.length > 1 ? h('button', { type: 'button', class: 'bouton-danger', text: 'Retirer', onclick: function () { app.splice(i, 1); publier(); rendre(); } }) : h('span'));
        }), lecture() || app.length >= 40 ? null : h('button', { type: 'button', class: 'bouton bouton-secondaire', text: 'Ajouter un appareil', onclick: function () { app.push({ nom: '', w: '', n: 1 }); rendre(); } }));
      };
      rendre();
      var t0 = app.reduce(function (s, a) { return s + (Number(a.w) || 0) * (Number(a.n) || 1); }, 0);
      total.textContent = 'Puissance totale installée : ' + new Intl.NumberFormat('fr-FR').format(t0) + ' W';
      return h('div', { class: 'champ' }, lab('div', { class: 'etiquette' }), aide,
        h('div', { class: 'ligne-appareil entete-appareil', 'aria-hidden': 'true' }, h('span', { text: 'Appareil' }), h('span', { text: 'Puissance (W)' }), h('span', { text: 'Quantité' }), h('span')),
        zone, total);
    }
    var attrs = { id: id, value: v === undefined || v === null ? '' : v, disabled: lecture(), autocomplete: 'off',
      oninput: function (ev) {
        var x = ev.target.value;
        if (q.type === 'nombre') x = x === '' ? null : Number(String(x).replace(',', '.'));
        surChange(q.id, x === '' ? null : x);
      } };
    var input = q.type === 'texte_long' ? h('textarea', Object.assign({ rows: 3, maxlength: 2000 }, attrs))
      : h('input', Object.assign(q.type === 'nombre' ? { type: 'number', min: 0, step: 'any', inputmode: 'decimal' } : { type: 'text', maxlength: 300 }, attrs));
    return h('div', { class: 'champ' }, lab(), aide, input);
  }
  // Un bloc de questions d'une section : se réaffiche quand une réponse change une condition
  function blocQuestions(section, bloc, m, s) {
    var zone = h('div', { class: 'pile', style: 'gap:14px' });
    var e = etat.fiche.exposant;
    var signature = function () { return questions(section, bloc, e, m.reponses).map(function (q) { return q.id; }).join(','); };
    var avant = '';
    var rendre = function () {
      avant = signature();
      remplacer(zone, questions(section, bloc, e, m.reponses).map(function (q) {
        return champQuestion(q, m.reponses, function (k, v) {
          if (v === null || v === undefined) delete m.reponses[k]; else m.reponses[k] = v;
          s.sauver();
          if (signature() !== avant) rendre();
        });
      }));
    };
    rendre();
    return zone;
  }
  function marqueRequis() { return h('span', { class: 'requis', title: 'Obligatoire' }, h('span', { 'aria-hidden': 'true', text: ' *' }), h('span', { class: 'sr', text: ' (obligatoire)' })); }
  function legendeRequis() { return lecture() ? null : h('p', { class: 'legende-requis' }, h('span', { class: 'requis', 'aria-hidden': 'true', text: '*' }), ' Champ obligatoire. Vous pouvez remplir les étapes dans l\'ordre que vous voulez.'); }

  var PAGES = [
    { id: 'accueil', titre: 'Accueil' },
    { id: 'coordonnees', titre: 'Mon profil', num: 1, groupe: 'dossier' },
    { id: 'stand', titre: 'Mon stand et mes options', court: 'Mon stand', num: 2, groupe: 'dossier' },
    { id: 'produits', titre: 'Mes produits', num: 3, groupe: 'dossier' },
    { id: 'communication', titre: 'Ma communication', num: 4, groupe: 'dossier' },
    { id: 'documents', titre: 'Mes documents', num: 5, groupe: 'dossier' },
    { id: 'logistique', titre: 'Ma logistique', num: 6, groupe: 'dossier' },
    { id: 'engagements', titre: 'Mes engagements', num: 7, groupe: 'dossier' },
    { id: 'ressources', titre: 'Dossier exposant', groupe: 'aide' },
    { id: 'infos', titre: 'Infos pratiques', groupe: 'aide' },
    { id: 'demandes', titre: 'Mes messages', groupe: 'aide' },
    { id: 'signer', titre: 'À signer', groupe: 'signer' }
  ];
  // Documents à signer (assets/signatures.js) : rubrique visible dès qu'un document est actif ou signé
  var SIG = window.FLORE_SIGNATURES || null;
  var ETAPES = PAGES.filter(function (p) { return p.num; });
  // Section des demandes de FLORE (table relances) pour chaque page
  var SECTION_RELANCE = { coordonnees: 'coordonnees', stand: 'stand', produits: 'produits', communication: 'communication', documents: 'documents', logistique: 'logistique', engagements: 'general' };
  // Plus d'envoi ni de validation du dossier : c'est le paiement de l'emplacement qui confirme la place
  var PLACE = {
    confirmee: { titre: 'Place confirmée', classe: 'confirmee' },
    a_confirmer: { titre: 'Place à confirmer', classe: 'a-confirmer' }
  };
  function placeDe(f) { return (f.place_confirmee || f.exposant.facture_ticket === 'payee') ? PLACE.confirmee : PLACE.a_confirmer; }

  // Les trois dates de l'édition, avec la prochaine échéance
  function lesDates(f) {
    var p = f.parametres;
    var auj = f.maintenant ? jourParis(new Date(f.maintenant)) : jourParis(new Date());
    var d1 = p.date_paiement_emplacement || '2027-01-01', d2 = p.date_options_figees || '2027-03-15', d3 = p.date_fiche_figee || '2027-03-31';
    var liste = [
      { cle: 'paiement', jour: d1, titre: 'Paiement de l\'emplacement', quand: 'À partir du ' + jourLong(d1, true), passee: auj >= d1,
        texte: prix(p.prix_ticket_ht || 99) + ' HT, sur devis, par virement. C\'est ce paiement qui confirme votre place.' },
      { cle: 'options', jour: d2, titre: 'Options et stand définitif', quand: jourLong(d2, true), passee: auj > d2,
        texte: 'Vos options et votre stand sont figés ce jour-là. La facture des options suit.' },
      { cle: 'fiche', jour: d3, titre: 'Dernier jour pour votre fiche', quand: jourLong(d3, true), passee: auj > d3,
        texte: 'Vous modifiez votre fiche jusqu\'à ce jour inclus. Ensuite, elle passe en lecture seule : écrivez-nous dans Mes demandes pour tout changement.' }
    ];
    var prochaine = liste.find(function (x) { return !x.passee; }) || null;
    return { liste: liste, prochaine: prochaine, auj: auj };
  }

  // L'attestation d'hygiène dépend de ce que l'exposant propose : cuisine sur place, dégustation ou fait maison
  function hygieneRequise(f) {
    var e = f.exposant, rep = reponses(f);
    if (CUISINE.indexOf(e.espace) >= 0) return 'vous cuisinez ou servez sur place';
    if (rep.degustation === true) return 'vous proposez une dégustation';
    if ((f.produits || []).some(function (p) { return p.source === 'fait_maison'; })) return 'vous vendez des produits faits maison';
    return null;
  }

  // ================================================================== Bilan (progression)
  // Pour chaque étape : les informations obligatoires encore manquantes (sur les données enregistrées).
  function bilan(f) {
    var e = f.exposant, docs = f.documents || [], rep = reponses(f);
    var de = function (t) { return docs.filter(function (d) { return d.type === t; }); };
    var docOk = function (t) { return de(t).some(function (d) { return d.etat !== 'a_refaire'; }); };
    var plein = function (v) { return !(v === null || v === undefined || String(v).trim() === ''); };
    var manque = {}, compte = {};
    ETAPES.forEach(function (p) { manque[p.id] = []; compte[p.id] = { total: 0, ok: 0 }; });
    // Une information obligatoire : comptée dans l'avancement, listée si elle manque
    var req = function (page, texte, ok) {
      compte[page].total++;
      if (ok) compte[page].ok++; else manque[page].push({ texte: texte, page: page });
    };
    var parQuestions = function (section) {
      questions(section, null, e, rep, f).forEach(function (q) { if (q.obligatoire) req(section, q.libelle.replace(/ \(.*\)$/, ''), repondu(q, rep[q.id])); });
    };

    [['responsable', 'Prénom et nom du responsable'], ['telephone', 'Téléphone'], ['email', 'E-mail de contact'], ['raison_sociale', 'Raison sociale'],
     ['statut_juridique', 'Statut juridique'], ['siret', 'SIRET'], ['adresse_facturation', 'Adresse de facturation'], ['ville', 'Code postal et ville']]
      .forEach(function (c) { req('coordonnees', c[1], plein(e[c[0]])); });

    parQuestions('stand');

    var sansProduits = e.espace === 'cocon';
    if (!sansProduits) {
      var prods = f.produits || [];
      req('produits', 'Au moins un produit', prods.length > 0);
      prods.forEach(function (p, i) {
        var nom = p.nom || 'produit ' + (i + 1);
        req('produits', 'Composition de « ' + nom + ' »', plein(p.composition));
        req('produits', 'Mention sans gluten ou sans lactose de « ' + nom + ' »', p.sans_gluten || p.sans_lactose);
      });
      req('produits', 'Atelier partagé ou non', e.atelier_partage === true || e.atelier_partage === false);
      parQuestions('produits');
      req('produits', 'Déclaration sur l\'honneur', !!e.declaration_honneur);
    }

    req('communication', 'Nom affiché', plein(e.nom_affiche));
    req('communication', 'Texte court', plein(e.texte_court));
    req('communication', 'Logo', docOk('logo'));
    req('communication', 'Au moins une photo', docOk('photo'));
    req('communication', 'Autorisation d\'utiliser vos visuels', !!e.autorisation_visuels);

    ['assurance', 'kbis'].concat(hygieneRequise(f) ? ['hygiene'] : []).forEach(function (t) {
      req('documents', (de(t).length && !docOk(t) ? 'Renvoyer : ' : '') + DOCS[t].titre, docOk(t));
    });

    req('logistique', 'Deux personnes sur le stand', (e.equipe || []).filter(function (p) { return p.prenom && p.nom; }).length >= 2);
    req('logistique', 'Immatriculation du véhicule', (e.vehicules || []).some(function (v) { return v.plaque; }));
    req('logistique', 'Créneau de montage', !!e.arrivee);
    req('logistique', 'Téléphone du jour J', plein(e.tel_jour_j));
    parQuestions('logistique');

    parQuestions('engagements');
    if (f.parametres.cgv_url || texteCgv(f)) req('engagements', 'Conditions générales de vente', !!e.cgv_acceptees);

    var total = 0, ok = 0, reste = [], pages = {};
    var etapes = ETAPES.map(function (p) {
      var sans = p.id === 'produits' && sansProduits;
      var c = compte[p.id];
      if (!sans) { total += c.total; ok += c.ok; }
      pages[p.id] = sans ? undefined : manque[p.id].length === 0;
      if (!sans) manque[p.id].forEach(function (x) { reste.push(x); });
      return { id: p.id, num: p.num, titre: p.court || p.titre, page: p.id, fait: !sans && manque[p.id].length === 0, manque: sans ? [] : manque[p.id], sans: sans, total: c.total, ok: c.ok };
    });
    return {
      etapes: etapes, pages: pages, reste: reste, complet: reste.length === 0, nbManque: reste.length,
      pourcent: total ? Math.round(100 * ok / total) : 0,
      etapesFaites: etapes.filter(function (x) { return x.fait; }).length, etapesTotal: etapes.filter(function (x) { return !x.sans; }).length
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
    var f = etat.fiche;
    if (!f) return null;
    var p = f.parametres;
    if (f.fiche_figee || f.verrouille) {
      return h('div', { class: 'bandeau-verrou', role: 'status' },
        'Votre fiche est figée depuis le ' + jourLong(p.date_fiche_figee || '2027-03-31') + ' : pour toute modification, ',
        h('a', { href: '#/demandes', style: 'color:inherit', text: 'écrivez-nous' }), '.');
    }
    if (f.options_figees && pageCourante() === 'stand') {
      return h('div', { class: 'bandeau-verrou', role: 'status' },
        'Vos options et votre stand sont figés depuis le ' + jourLong(p.date_options_figees || '2027-03-15') + ' : pour tout changement, ',
        h('a', { href: '#/demandes', style: 'color:inherit', text: 'écrivez-nous' }), '.');
    }
    return null;
  }

  // Les trois dates, la prochaine échéance mise en avant
  function carteDates(f) {
    var D = lesDates(f), e = f.exposant;
    var etatPaiement = e.facture_ticket === 'payee' ? pastille('ok', 'Payée')
      : e.facture_ticket === 'envoyee' ? pastille('alerte', 'Devis à régler') : null;
    return carte('Vos dates', h('ol', { class: 'dates' }, D.liste.map(function (x) {
      var prochaine = D.prochaine && D.prochaine.cle === x.cle;
      var fait = x.cle === 'paiement' ? e.facture_ticket === 'payee' : x.passee;
      return h('li', { class: 'date' + (prochaine ? ' date-prochaine' : '') + (fait ? ' date-faite' : '') },
        h('div', { class: 'date-tete' },
          h('span', { class: 'date-quand', text: x.quand }),
          prochaine ? h('span', { class: 'date-marque', text: 'Prochaine échéance' }) : null,
          x.cle === 'paiement' ? etatPaiement : x.passee ? pastille('neutre', 'Passée') : null),
        h('b', { text: x.titre }),
        h('span', { class: 'discret', text: x.texte }));
    })));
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
      h('label', { for: id }, o.label, o.requis ? marqueRequis() : null),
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

  // Boutons d'enregistrement : « Enregistrer » et « Enregistrer et passer à l'étape suivante »
  function barreEnregistrer(libelle, action, page) {
    if (lecture()) return null;
    var msg = h('div', { 'aria-live': 'polite', style: 'flex-basis:100%' });
    var idx = ETAPES.findIndex(function (p) { return p.id === (page || pageCourante()); });
    var suivante = idx >= 0 && idx < ETAPES.length - 1 ? ETAPES[idx + 1] : null;
    var b = h('button', { type: 'button', class: 'bouton bouton-principal', text: libelle });
    var b2 = suivante ? h('button', { type: 'button', class: 'bouton bouton-secondaire', text: 'Enregistrer et passer à l\'étape ' + suivante.num }) : null;
    var lancer = async function (bouton, ensuite) {
      remplacer(msg);
      var t = bouton.textContent;
      b.disabled = true; if (b2) b2.disabled = true; bouton.textContent = 'Enregistrement…';
      try { await action(); if (ensuite) location.hash = '#/' + ensuite.id; }
      catch (e) {
        remplacer(msg, h('div', { class: 'message message-erreur', role: 'alert', text: messageErreur(e) }));
        b.disabled = false; if (b2) b2.disabled = false; bouton.textContent = t;
      }
    };
    b.addEventListener('click', function () { lancer(b, null); });
    if (b2) b2.addEventListener('click', function () { lancer(b2, suivante); });
    return h('div', { class: 'barre-enregistrer' }, b, b2, msg);
  }

  // Enregistre une section et, s'il y en a, ses réponses au formulaire de l'édition
  async function sauverSection(section, donnees, rep, sectionDossier) {
    var r = null;
    if (donnees) r = await enreg(section, donnees);
    if (rep) {
      var sec = sectionDossier || section, envoi = {};
      formulaire().filter(function (q) { return q.section === sec; }).forEach(function (q) {
        var v = rep[q.id]; envoi[q.id] = v === undefined ? null : v;
      });
      r = await enreg('dossier', { section: sec, reponses: envoi });
    }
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
              var r = await enreg('document_supprimer', { id: d.id });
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
        var r = await enreg('document_ajouter', { type: type, chemin: chemin, nom_original: nomOriginal, taille: p.blob.size, format: p.type });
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
  // ================================================================== Haut de section : demandes de FLORE, outils de l'équipe
  function enteteSection(page) {
    var sec = SECTION_RELANCE[page];
    var f = etat.fiche;
    var rel = (f.relances || []).filter(function (r) { return r.section === sec && !(window.FLORE_ECHANGES && r.champ); });
    var blocs = [];
    if (rel.length) {
      blocs.push(h('aside', { class: 'demande-flore', 'aria-label': 'Demande de FLORE' },
        h('span', { class: 'demande-flore-tete', text: etat.equipe ? 'Demande envoyée à l\'exposant' : 'FLORE vous demande' }),
        rel.map(function (r) {
          return h('div', { class: 'demande-flore-ligne' }, h('p', { class: 'texte-libre', text: r.message }), h('span', { class: 'discret', text: dateCourte(r.le) }));
        }),
        etat.equipe ? null : h('p', { class: 'discret', text: 'Complétez cette étape puis enregistrez : la demande sera close.' })));
    }
    if (etat.equipe) blocs.push(outilsEquipe(page, sec));
    return blocs.length ? h('div', { class: 'pile', style: 'gap:10px' }, blocs) : null;
  }

  // L'équipe : historique de la section et demande d'information à l'exposant
  function outilsEquipe(page, sec) {
    var histo = h('span', { class: 'discret' });
    var J = { coordonnees: ['identite'], stand: ['options', 'dossier:stand'], produits: ['produits', 'dossier:produits'], communication: ['communication'],
      documents: ['document_ajouter', 'document_supprimer'], logistique: ['logistique', 'dossier:logistique'], engagements: ['dossier:engagements', 'identite'] }[page] || [];
    api.journalPour(APERCU).then(function (lignes) {
      var l = (lignes || []).find(function (x) { return J.indexOf(x.section) >= 0 || J.indexOf(x.section + ':' + ((x.details || {}).section || '')) >= 0; });
      histo.textContent = l ? 'Dernière modification : ' + (l.qui === 'exposant' ? 'par l\'exposant' : 'par ' + l.qui) + ', le ' + dateCourte(l.le) : 'Pas encore de modification sur cette étape.';
    }).catch(function () { histo.textContent = ''; });
    var zone = h('div');
    var ouvrir = h('button', { type: 'button', class: 'bouton bouton-secondaire', text: 'Demander une information à l\'exposant' });
    ouvrir.addEventListener('click', function () {
      var t = h('textarea', { rows: 3, maxlength: 2000, placeholder: 'Par exemple : pouvez-vous ajouter la composition complète de vos cookies ?' });
      var msg = h('div', { 'aria-live': 'polite' });
      remplacer(zone, h('div', { class: 'pile', style: 'gap:8px' }, t,
        h('div', { class: 'actions' },
          h('button', { type: 'button', class: 'bouton bouton-principal', text: 'Envoyer la demande', onclick: async function (ev) {
            var v = t.value.trim(); if (!v) { t.focus(); return; }
            ev.target.disabled = true;
            try { await api.relancer(APERCU, sec, v); await rechargerApercu(); toast('Demande envoyée, visible dans son espace'); }
            catch (e) { ev.target.disabled = false; remplacer(msg, h('div', { class: 'message message-erreur', text: messageErreur(e) })); }
          } }),
          h('button', { type: 'button', class: 'bouton-lien', text: 'Annuler', onclick: function () { remplacer(zone); } })),
        h('p', { class: 'discret', text: 'La demande s\'affiche en haut de cette étape dans son espace. Aucun e-mail n\'est envoyé pour l\'instant.' }), msg));
      t.focus();
    });
    return h('div', { class: 'outils-equipe' },
      h('div', { class: 'actions', style: 'justify-content:space-between' }, histo, ouvrir), zone);
  }

  // ================================================================== Accueil
  function pageAccueil() {
    var f = etat.fiche, e = f.exposant, b = bilan(f);
    var prenom = ((e.responsable || '').trim().split(/\s+/)[0]) || '';
    var p = f.parametres;
    var esp = ESPACES[e.espace];
    var S = placeDe(f), D = lesDates(f);
    var figee = !!(f.fiche_figee || f.verrouille);

    var phrase;
    if (S === PLACE.confirmee) phrase = 'Votre emplacement est réglé' + (e.place_confirmee_le ? ' depuis le ' + dateLongue(e.place_confirmee_le) : '') + ' : votre place est confirmée.';
    else if (e.facture_ticket === 'envoyee') phrase = 'Votre devis vous a été envoyé par e-mail : son règlement par virement confirme votre place.';
    else if (D.auj >= (p.date_paiement_emplacement || '2027-01-01')) phrase = 'Le paiement de l\'emplacement est ouvert : votre devis arrive par e-mail, son règlement par virement confirme votre place.';
    else phrase = 'Votre place est confirmée par le paiement de l\'emplacement (' + prix(p.prix_ticket_ht || 99) + ' HT), à partir du ' + jourLong(p.date_paiement_emplacement || '2027-01-01', true) + ', sur devis, par virement.';
    var suite = figee ? 'Votre fiche est figée depuis le ' + jourLong(p.date_fiche_figee || '2027-03-31') + ' : pour toute modification, écrivez-nous dans Mes demandes.'
      : (b.complet ? 'Toutes les informations obligatoires sont là. ' : 'Il manque ' + pluriel(b.nbManque, 'information') + ' obligatoire' + (b.nbManque > 1 ? 's' : '') + '. ')
        + 'Votre dossier s\'enregistre au fur et à mesure, il n\'y a rien à envoyer : complétez-le dans l\'ordre que vous voulez jusqu\'au ' + jourLong(p.date_fiche_figee || '2027-03-31') + ' inclus.';

    var statut = h('section', { class: 'statut statut-' + S.classe, 'aria-labelledby': 't-statut' },
      h('div', { class: 'statut-tete' },
        h('span', { class: 'statut-sur', text: 'Votre place à FLORE ' + (p.edition || 2027) }),
        h('h2', { id: 't-statut', text: S.titre })),
      h('p', { text: phrase }),
      D.prochaine ? h('p', { class: 'statut-echeance' }, h('span', { text: 'Prochaine échéance' }), h('b', { text: D.prochaine.quand + ' · ' + D.prochaine.titre })) : null,
      h('p', { text: suite }),
      h('div', { class: 'jauge-dossier' },
        h('div', { class: 'jauge-dossier-barre', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': b.pourcent, 'aria-label': 'Avancement du dossier' },
          h('span', { style: 'width:' + b.pourcent + '%' })),
        h('b', { class: 'jauge-dossier-chiffre', text: b.pourcent + '\u202f%' })),
      h('p', { class: 'statut-detail', text: b.etapesFaites + ' étape' + (b.etapesFaites > 1 ? 's' : '') + ' complète' + (b.etapesFaites > 1 ? 's' : '') + ' sur ' + b.etapesTotal }));

    var rel = (f.relances || []);
    var demandesFlore = rel.length ? carte('FLORE vous demande', h('ul', { class: 'reste' }, rel.map(function (r) {
      var page = Object.keys(SECTION_RELANCE).find(function (k) { return SECTION_RELANCE[k] === r.section; }) || 'demandes';
      return h('li', null, h('a', { href: '#/' + page, text: r.message }));
    }))) : null;

    var grille = h('ol', { class: 'etapes-grille' }, b.etapes.map(function (x) {
      return h('li', null, h('a', { class: 'etape-tuile' + (x.fait ? ' fait' : x.sans ? ' sans' : ''), href: '#/' + x.page },
        h('span', { class: 'etape-num', text: String(x.num) }),
        h('span', { class: 'etape-corps' },
          h('b', { text: x.titre }),
          h('span', { class: 'etape-etat', text: x.sans ? 'Non concerné' : x.fait ? 'Complet' : x.manque.length === 1 ? '1 information manquante' : x.manque.length + ' informations manquantes' }),
          !x.fait && !x.sans ? h('span', { class: 'etape-manque', text: x.manque.slice(0, 3).map(function (m) { return m.texte; }).join(' · ') + (x.manque.length > 3 ? '…' : '') }) : null)));
    }));

    var ress = f.ressources || [];
    return h('div', { class: 'pile' },
      entetePage('FLORE ' + (f.parametres.edition || 2027) + ' · Samedi 17 avril', prenom ? 'Bonjour ' + prenom + ', voici votre espace FLORE' : 'Bienvenue dans votre espace FLORE'),
      encadreMessage(),
      bandeauVerrou(),
      statut,
      SIG ? SIG.carteAccueil() : null,
      demandesFlore,
      carteDates(f),
      carte('Les étapes de votre dossier', [h('p', { class: 'discret', text: 'Chaque étape s\'ouvre directement : aucune n\'attend la précédente.' }), grille]),
      carte('Paiement', blocFactures(f)),
      carte('Votre stand', h('div', { class: 'resume-stand' },
        h('div', null, h('b', { text: esp ? esp.nom : 'Espace à confirmer' }), h('span', { text: esp ? esp.lieu : 'Confirmé par FLORE' })),
        h('div', null, h('b', { text: e.numero_emplacement ? 'Emplacement ' + e.numero_emplacement : 'Emplacement à venir' }), h('span', { text: e.numero_emplacement ? 'Attribué par FLORE' : 'Attribué par FLORE avant le festival' })),
        h('div', null, h('b', { text: 'Samedi 17 avril 2027' }), h('span', { text: '11h-22h, Ainterexpo, Bourg-en-Bresse' })))),
      ress.length ? carte('À lire', h('ul', { class: 'etapes' }, ress.map(function (r) {
        return h('li', null, h('a', { href: '#/ressources' }, h('span', { text: r.titre }), pastille('attente', 'Lire en ligne')));
      }))) : null
    );
  }

  // ================================================================== Engagements
  function pageEngagements() {
    var f = etat.fiche, e = f.exposant;
    var s = modeleSection('engagements', { reponses: copie(reponses(f)), cgv_acceptees: !!e.cgv_acceptees }), m = s.m;
    var cuisson = questions('engagements', 'cuisson', e, m.reponses).length;
    return h('div', { class: 'pile' },
      entetePage('Étape 7', 'Mes engagements', 'Les règles du site et de FLORE, à lire et à cocher.'),
      bandeauVerrou(),
      enteteSection('engagements'),
      avisBrouillon('engagements', s),
      legendeRequis(),
      carte('Les 3 règles d\'or', h('ol', { class: 'regles' },
        h('li', { text: 'Une offre au format mini obligatoire : un petit format à petit prix, accessible à tous les visiteurs.' }),
        h('li', { text: 'Présence continue de 11h à 22h : aucun démontage ni départ avant la fermeture.' }),
        h('li', { text: 'Une offre disponible toute la journée : stock suffisant, pas de rupture ni de fermeture anticipée.' }))),
      cuisson ? carte('Cuisson et sécurité', [h('p', { class: 'discret', text: 'Autorisé : plancha (hotte autonome), friteuse (système d\'extinction et bac à huiles usagées), four électrique, plaque à induction. Interdit : barbecue et feu de bois. Huiles usagées récupérées par vos soins.' }),
        blocQuestions('engagements', 'cuisson', m, s)]) : null,
      carte('Sécurité, hygiène et charte', [blocQuestions('engagements', 'engagements', m, s),
        h('p', { class: 'discret' }, 'La charte complète et le règlement sont dans le ', h('a', { href: '#/ressources', text: 'dossier exposant' }), '.')]),
      lienCgv() ? carte('Conditions générales de vente', [
        h('p', null, h('a', { href: lienCgv(), target: f.parametres.cgv_url ? '_blank' : null, rel: 'noopener', text: 'Lire les conditions générales de vente exposant' })),
        h('label', { class: 'case' }, h('input', { type: 'checkbox', checked: m.cgv_acceptees, disabled: lecture(), onchange: function (ev) { m.cgv_acceptees = ev.target.checked; s.sauver(); } }),
          h('span', null, 'J\'ai lu et j\'accepte les conditions générales de vente exposant.', marqueRequis()))]) : null,
      carte('Vos données et votre image', blocQuestions('engagements', 'donnees', m, s)),
      barreEnregistrer('Enregistrer mes engagements', async function () {
        if (lienCgv() && m.cgv_acceptees !== !!e.cgv_acceptees) await enreg('identite', { cgv_acceptees: m.cgv_acceptees });
        return sauverSection('engagements', null, m.reponses);
      }, 'engagements')
    );
  }

  // ================================================================== Dossier exposant à lire en ligne
  function pageRessources() {
    var f = etat.fiche, liste = f.ressources || [];
    var lecteur = h('div', { class: 'lecteur' });
    function ouvrir(r) {
      remplacer(lecteur, h('div', { class: 'chargement', text: 'Ouverture…' }));
      api.urlRessource(r.chemin).then(function (u) {
        remplacer(lecteur,
          h('div', { class: 'actions', style: 'justify-content:space-between' }, h('b', { text: r.titre }),
            h('span', { class: 'actions' },
              h('a', { class: 'bouton bouton-secondaire', href: u, target: '_blank', rel: 'noopener', text: 'Plein écran' }),
              h('a', { class: 'bouton bouton-secondaire', href: u, download: (r.titre || 'document') + '.pdf', text: 'Télécharger' }))),
          h('iframe', { class: 'lecteur-cadre', src: u, title: r.titre }));
      }).catch(function () { remplacer(lecteur, h('div', { class: 'message message-erreur', text: 'Ce document ne peut pas être ouvert pour le moment.' })); });
    }
    if (liste.length) setTimeout(function () { ouvrir(liste[0]); }, 0);
    return h('div', { class: 'pile' },
      entetePage('À lire', 'Dossier exposant', 'Les règles, la méthode et les conditions de FLORE, à lire en ligne sans rien télécharger.'),
      liste.length > 1 ? carte('Documents', h('ul', { class: 'etapes' }, liste.map(function (r) {
        return h('li', null, h('a', { href: '#/ressources', onclick: function (ev) { ev.preventDefault(); ouvrir(r); } }, h('span', { text: r.titre }), h('span', { class: 'discret', text: r.description || '' })));
      }))) : null,
      liste.length ? lecteur : carte(null, h('p', { class: 'discret', text: 'Le dossier exposant sera disponible ici très prochainement.' })));
  }

  // ================================================================== Visuels d'annonce (équipe FLORE)
  // Post 3:4 (1080 × 1440) et story (1080 × 1920), à partir de la fiche : nom, texte court, logo, espace.
  function chargerImage(src) {
    return new Promise(function (ok, ko) {
      var i = new Image(); i.crossOrigin = 'anonymous';
      i.onload = function () { ok(i); }; i.onerror = ko; i.src = src;
    });
  }
  function lignesTexte(ctx, texte, largeur, max) {
    var mots = String(texte || '').split(/\s+/), l = [], cour = '';
    mots.forEach(function (m) { var t = cour ? cour + ' ' + m : m; if (ctx.measureText(t).width > largeur && cour) { l.push(cour); cour = m; } else cour = t; });
    if (cour) l.push(cour);
    if (l.length > max) { l = l.slice(0, max); l[max - 1] = l[max - 1].replace(/\s+\S*$/, '') + '…'; }
    return l;
  }
  async function dessinerVisuel(format, e, logoUrl) {
    var W = 1080, H = format === 'story' ? 1920 : 1440;
    var c = document.createElement('canvas'); c.width = W; c.height = H;
    var x = c.getContext('2d');
    try { await Promise.all([document.fonts.load('700 80px Inter'), document.fonts.load('400 40px Inter')]); } catch (err) { /* polices de secours */ }
    x.fillStyle = '#0E1E3D'; x.fillRect(0, 0, W, H);
    // Grain léger
    var g = x.getImageData(0, 0, W, H), d = g.data;
    for (var i = 0; i < d.length; i += 4) { var n = (Math.random() - 0.5) * 14; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
    x.putImageData(g, 0, 0);
    var marge = 90, y = format === 'story' ? 220 : 120;
    x.fillStyle = '#DAEF52'; x.font = '700 38px Inter, sans-serif'; x.textBaseline = 'top';
    x.fillText('EXPOSANT ' + (etat.fiche.parametres.edition || 2027), marge, y);
    y += 90;
    // Carte du logo
    var cote = format === 'story' ? 560 : 500;
    var cx = (W - cote) / 2;
    x.fillStyle = '#FFFFFF'; x.beginPath(); x.roundRect ? x.roundRect(cx, y, cote, cote, 28) : x.rect(cx, y, cote, cote); x.fill();
    if (logoUrl) {
      try {
        var img = await chargerImage(logoUrl);
        var r = Math.min((cote - 80) / img.width, (cote - 80) / img.height);
        x.drawImage(img, cx + (cote - img.width * r) / 2, y + (cote - img.height * r) / 2, img.width * r, img.height * r);
      } catch (err) { /* logo indisponible */ }
    }
    y += cote + 70;
    x.fillStyle = '#FFFFFF'; x.font = '700 84px Inter, sans-serif';
    lignesTexte(x, e.nom_affiche || 'Nom du stand', W - 2 * marge, 2).forEach(function (l) { x.fillText(l, marge, y); y += 94; });
    y += 16;
    x.fillStyle = '#C9D6E8'; x.font = '400 38px Inter, sans-serif';
    lignesTexte(x, e.texte_court || '', W - 2 * marge, format === 'story' ? 5 : 3).forEach(function (l) { x.fillText(l, marge, y); y += 52; });
    var esp = ESPACES[e.espace];
    var bas = H - (format === 'story' ? 300 : 190);
    if (esp) {
      x.font = '700 32px Inter, sans-serif';
      var t = esp.nom.toUpperCase(), lw = x.measureText(t).width + 48;
      x.fillStyle = '#DAEF52'; x.beginPath(); x.roundRect ? x.roundRect(marge, bas - 80, lw, 58, 29) : x.rect(marge, bas - 80, lw, 58); x.fill();
      x.fillStyle = '#0E1E3D'; x.fillText(t, marge + 24, bas - 68);
    }
    x.fillStyle = '#FFFFFF'; x.font = '400 34px Inter, sans-serif';
    x.fillText('Samedi 17 avril 2027 · Ainterexpo, Bourg-en-Bresse', marge, bas + 10);
    try {
      var logoFlore = await chargerImage((window.FLORE_CONFIG && window.FLORE_CONFIG.base ? window.FLORE_CONFIG.base : 'https://exposants.flore-festival.fr/') + 'assets/logo-flore-blanc.png');
      // En haut à droite, sur la ligne « EXPOSANT FLORE 2027 » : rien ne le chevauche
      var lw2 = 200, lh2 = lw2 * logoFlore.height / logoFlore.width;
      x.drawImage(logoFlore, W - marge - lw2, (format === 'story' ? 220 : 120) + 19 - lh2 / 2, lw2, lh2);
    } catch (err) { /* logo FLORE indisponible */ }
    return c;
  }
  function carteVisuels() {
    var e = etat.fiche.exposant;
    var logo = fichiersDe('logo')[0];
    var zone = h('div', { class: 'visuels' });
    var msg = h('div', { 'aria-live': 'polite' });
    var produire = async function () {
      remplacer(zone, h('div', { class: 'chargement', text: 'Préparation des visuels…' }));
      var url = null;
      if (logo) { try { url = await api.urlSignee(logo.chemin); } catch (err) { url = null; } }
      var items = [];
      for (var k = 0; k < 2; k++) {
        var fmt = k ? 'story' : 'post';
        var cv = await dessinerVisuel(fmt, e, url);
        var lien;
        try { lien = cv.toDataURL('image/png'); } catch (err) { lien = null; }
        items.push(h('figure', { class: 'visuel' },
          lien ? h('img', { src: lien, alt: 'Visuel ' + (k ? 'story' : 'post') }) : h('div', { class: 'message message-alerte', text: 'Le logo bloque l\'export : téléchargez-le puis réessayez.' }),
          h('figcaption', null, h('span', { text: k ? 'Story 1080 × 1920' : 'Post 3:4, 1080 × 1440' }),
            lien ? h('a', { class: 'bouton bouton-secondaire', href: lien, download: 'flore-exposant-' + (e.slug || 'stand') + '-' + fmt + '.png', text: 'Télécharger' }) : null)));
      }
      remplacer(zone, items);
    };
    return carte('Visuels d\'annonce (équipe FLORE)', [
      h('p', { class: 'discret', text: 'Générés à partir de la fiche : nom, texte court, logo et espace. Première version du gabarit, à retravailler ensemble.' }),
      h('div', { class: 'actions' }, h('button', { type: 'button', class: 'bouton bouton-principal', text: 'Préparer le post et la story', onclick: produire })),
      zone, msg]);
  }

  // ================================================================== Bandeau de l'équipe (vue FLORE)
  function bandeauEquipe() {
    var f = etat.fiche, e = f.exposant, b = bilan(f);
    var pub = f.publication || { active: !!e.fiche_site_active, le: e.fiche_publique_le || null, modifiee: false };
    var zone = h('div', { class: 'equipe-barre' });
    var lancer = async function (action, texte) {
      try { await action(APERCU); await rechargerApercu(); toast(texte); }
      catch (err) { toast(messageErreur(err)); await rechargerApercu(); }
    };
    // La fiche publique est un instantané : il ne change que par « Mettre à jour la fiche publique »
    var inter = h('label', { class: 'interrupteur' + (!etat.equipe ? ' inactif' : '') },
      h('input', { type: 'checkbox', checked: !!pub.active, disabled: !etat.equipe, onchange: function (ev) {
        if (ev.target.checked) lancer(api.publierFiche, 'Fiche publiée pour le site');
        else lancer(api.retirerFiche, 'Fiche retirée du site');
      } }), h('span', { class: 'interrupteur-rail', 'aria-hidden': 'true' }), h('span', { text: 'Fiche sur le site FLORE' }));
    var etatPub = pub.active
      ? (pub.modifiee ? h('span', { class: 'pastille pastille-alerte', text: 'Modifiée depuis la publication' })
        : h('span', { class: 'discret', text: pub.le ? 'Publiée le ' + dateLongue(pub.le) : 'Publiée' }))
      : null;
    var maj = etat.equipe && pub.active && pub.modifiee
      ? h('button', { type: 'button', class: 'bouton bouton-principal', text: 'Mettre à jour la fiche publique', onclick: function () { lancer(api.publierFiche, 'Fiche publique mise à jour'); } })
      : null;
    remplacer(zone,
      h('span', { class: 'equipe-statut' }, h('b', { text: placeDe(f).titre }), ' · ' + b.pourcent + '\u202f%, ' + pluriel(b.nbManque, 'information') + ' manquante' + (b.nbManque > 1 ? 's' : '')),
      h('span', { class: 'actions' }, inter, etatPub, maj));
    return zone;
  }

  // État des deux factures : l'emplacement (confirme la place) et les options (après la date 2)
  function blocFactures(f) {
    var e = f.exposant, p = f.parametres;
    var d1 = jourLong(p.date_paiement_emplacement || '2027-01-01', true), d2 = jourLong(p.date_options_figees || '2027-03-15');
    var fact = function (etatF) {
      return etatF === 'payee' ? pastille('ok', 'Payée') : etatF === 'envoyee' ? pastille('alerte', 'À régler') : pastille('neutre', 'À venir');
    };
    var txtEmpl = e.facture_ticket === 'payee' ? 'Réglée' + (e.place_confirmee_le ? ' le ' + dateLongue(e.place_confirmee_le) : '') + ' : votre place est confirmée.'
      : e.facture_ticket === 'envoyee' ? 'Devis envoyé par e-mail : son règlement par virement confirme votre place.'
      : prix(p.prix_ticket_ht || 99) + ' HT, sur devis, par virement, à partir du ' + d1 + '. Ce paiement confirme votre place.';
    var txtOpt = e.facture_options === 'payee' ? 'Réglée.' : e.facture_options === 'envoyee' ? 'Envoyée par e-mail, selon vos options.'
      : f.options_figees ? 'En préparation, selon vos options figées le ' + d2 + '.' : 'Envoyée juste après le ' + d2 + ', selon vos options.';
    return h('div', { class: 'pile', style: 'gap:12px' },
      h('div', { class: 'actions', style: 'justify-content:space-between' },
        h('span', null, h('b', { text: 'Emplacement' }), h('br'), h('span', { class: 'discret', text: txtEmpl })), fact(e.facture_ticket)),
      h('div', { class: 'actions', style: 'justify-content:space-between' },
        h('span', null, h('b', { text: 'Options' }), h('br'), h('span', { class: 'discret', text: txtOpt })), fact(e.facture_options)));
  }

  function prixOption(c) { return c.prix_ht === null || c.prix_ht === undefined ? 'sur devis' : euros(c.prix_ht) + ' HT ' + UNITES[c.unite]; }

  function pageStand() {
    var f = etat.fiche, e = f.exposant, p = f.parametres;
    var esp = ESPACES[e.espace];
    var choisis = {};
    (f.options || []).forEach(function (o) { choisis[o.code] = o.quantite; });
    var s = modeleSection('options', { options: choisis, reponses: copie(reponses(f)) });
    var m = s.m;
    var zoneTotal = h('div');

    function total() {
      var opt = (f.catalogue || []).reduce(function (t, c) { return t + (c.prix_ht === null ? 0 : (m.options[c.code] || 0) * Number(c.prix_ht)); }, 0);
      var devis = (f.catalogue || []).some(function (c) { return c.prix_ht === null && m.options[c.code]; });
      var ticket = Number(p.prix_ticket_ht), ht = ticket + opt, tva = ht * Number(p.tva);
      remplacer(zoneTotal, h('div', { class: 'total' },
        h('span', { text: 'Réservation de l\'emplacement' }), h('span', { text: euros(ticket) + ' HT' }),
        h('span', { text: 'Options' }), h('span', { text: euros(opt) + ' HT' }),
        h('span', { text: 'Total' }), h('span', { text: euros(ht) + ' HT' }),
        h('span', { text: 'TVA ' + Math.round(Number(p.tva) * 100) + NBSP + '%' }), h('span', { text: euros(tva) }),
        h('span', { class: 'fort', text: 'Total TTC estimé' }), h('span', { class: 'fort', text: euros(ht + tva) + (devis ? ' + options sur devis' : '') })));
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
              h('span', null, o[1], o[2] ? h('span', { class: 'discret', text: ' · ' + prixOption(o[2]) }) : null));
          }));
      } else {
        contenu = items.map(function (c) {
          return h('div', { class: 'option' },
            h('div', { class: 'option-txt' }, h('b', { text: c.libelle }), h('span', { text: prixOption(c) + (c.quantite_max > 1 ? ', ' + c.quantite_max + ' au maximum' : '') })),
            stepper(c));
        });
      }
      return h('div', { class: 'pile', style: 'gap:6px' }, h('h3', { text: CATEGORIES[k] }), contenu);
    });

    total();
    var figes = !!f.options_figees;

    return h('div', { class: 'pile' },
      entetePage('Étape 2 · ' + (esp ? esp.nom : 'Espace à confirmer'), 'Mon stand et mes options'),
      bandeauVerrou(),
      enteteSection('stand'),
      avisBrouillon('options', s),
      legendeRequis(),
      carte('Votre emplacement', [
        h('p', null, h('b', { text: esp ? esp.nom + ', ' + esp.lieu.charAt(0).toLowerCase() + esp.lieu.slice(1) + '.' : 'Votre espace sera confirmé par FLORE.' })),
        h('p', { text: 'Un emplacement de 3 m de façade sur 3 m de profondeur : un stand de 3 × 2 m, et une bande arrière de 1 × 3 m pour votre stock et votre préparation.' }),
        h('p', { text: 'L\'emplacement est nu : ni structure, ni mobilier, ni éclairage, ni électricité. Choisissez ci-dessous les options dont vous avez besoin.' + (p.panneau_inclus ? ' FLORE vous fournit un panneau à votre nom.' : '') }),
        e.numero_emplacement ? h('p', null, 'Votre emplacement : ', h('b', { text: e.numero_emplacement })) : null
      ]),
      carte('Votre électricité, pas à pas', [h('p', { class: 'discret', text: 'Puissance déclarée = puissance fournie : au-delà, le disjoncteur coupe. Listez vos appareils, nous dimensionnons votre accès.' }),
        blocQuestions('stand', 'electricite', m, s)]),
      carte('Mes options', cat.length ? [h('p', { class: 'discret', text: 'Les prix confirmés sont affichés. Les autres options sont chiffrées sur devis, au coût réel, jamais sans votre accord.' })].concat(groupes)
        : h('div', { class: 'message message-info', text: 'Les options (électricité, eau, froid, mobilier) seront bientôt proposées ici.' })),
      carte('Vos souhaits', blocQuestions('stand', 'souhaits', m, s)),
      carte('Total estimé', [zoneTotal,
        h('p', { class: 'discret', text: figes ? 'Vos options et votre stand sont figés depuis le ' + jourLong(p.date_options_figees || '2027-03-15') + '. La facture des options suit.'
          : 'Vos options et votre stand définitif sont figés le ' + jourLong(p.date_options_figees || '2027-03-15') + '. Vous pouvez les modifier jusque-là ; la facture des options suit.' })]),
      carte('Mes factures', blocFactures(f)),
      barreEnregistrer('Enregistrer mon stand', function () {
        var liste = Object.keys(m.options).filter(function (k) { return m.options[k] > 0 && cat.some(function (c) { return c.code === k; }); })
          .map(function (k) { return { code: k, quantite: m.options[k] }; });
        return sauverSection('options', { options: liste }, m.reponses, 'stand');
      }, 'stand')
    );
  }

  function pageCoordonnees() {
    var f = etat.fiche, e = f.exposant;
    var cles = ['responsable', 'telephone', 'email', 'raison_sociale', 'statut_juridique', 'siret', 'tva_intra', 'adresse_facturation', 'ville'];
    var init = {}; cles.forEach(function (k) { init[k] = e[k] === null || e[k] === undefined ? (k === 'cgv_acceptees' ? false : '') : e[k]; });
    var s = modeleSection('identite', init), m = s.m;
    var c = function (k, o) { return champ(Object.assign({ valeur: m[k], surSaisie: function (v) { m[k] = v; s.sauver(); } }, o)); };
    return h('div', { class: 'pile' },
      entetePage('Étape 1', 'Mon profil', 'Votre structure et vos contacts. Votre profil reste d\'une édition à l\'autre : vous ne le remplissez qu\'une fois.'),
      bandeauVerrou(),
      enteteSection('coordonnees'),
      avisBrouillon('identite', s),
      legendeRequis(),
      carte('Contact', h('div', { class: 'grille-2' },
        c('responsable', { requis: true, label: 'Prénom et nom du responsable', max: 120, autocomplete: 'name' }),
        c('telephone', { requis: true, label: 'Téléphone', type: 'tel', max: 30, autocomplete: 'tel', inputmode: 'tel' }),
        c('email', { requis: true, label: 'E-mail de contact', type: 'email', max: 200, autocomplete: 'email', aide: 'Peut être différent de votre adresse de connexion.' }))),
      carte('Facturation', h('div', { class: 'grille-2' },
        c('raison_sociale', { requis: true, label: 'Raison sociale', max: 200, autocomplete: 'organization' }),
        c('statut_juridique', { requis: true, label: 'Statut juridique', max: 100, placeholder: 'SAS, SARL, EI, micro-entreprise…' }),
        c('siret', { requis: true, label: 'SIRET', max: 30, inputmode: 'numeric' }),
        c('tva_intra', { label: 'N° de TVA intracommunautaire', max: 30, aide: 'Si vous en avez un.' }),
        c('adresse_facturation', { requis: true, label: 'Adresse de facturation', max: 500, multi: true, lignes: 2, autocomplete: 'street-address' }),
        c('ville', { requis: true, label: 'Code postal et ville', max: 120, autocomplete: 'address-level2' }))),
      carte('Adresses de connexion', [
        h('ul', { class: 'fichiers' }, (e.emails_acces || []).map(function (a) { return h('li', { class: 'fichier', text: a }); })),
        h('p', { class: 'discret', text: 'Ces adresses (3 au maximum) peuvent ouvrir votre espace. Pour en ajouter ou en changer une, faites une demande.' })]),
      barreEnregistrer('Enregistrer mon profil', function () { return sauverSection('identite', copie(m)); }, 'coordonnees')
    );
  }

  // ================================================================== Code promo de billetterie
  // Créé par FLORE dans Weezevent pour chaque exposant (exposants.code_promo, lecture seule ici), à partager à sa communauté
  var LIEN_BILLETTERIE = 'https://flore-festival.fr/#billetterie';
  function messageCodePromo(code, note) {
    var n = String(note || '').trim().replace(/[\s.;,:!]+$/, '');
    return 'Venez me voir au FLORE Festival le samedi 17 avril 2027 à Ainterexpo, Bourg-en-Bresse, le premier festival sans gluten et sans lactose. ' +
      (n ? 'Avec mon code ' + code + ' : ' + n + '.' : 'Avec mon code ' + code + ' sur la billetterie du festival.') + '\n' + LIEN_BILLETTERIE;
  }
  async function copierTexte(texte, ok) {
    try { await navigator.clipboard.writeText(texte); toast(ok); return; } catch (e) { /* repli ci-dessous */ }
    var t = h('textarea', { readonly: true, style: 'position:fixed;top:0;left:0;opacity:0' }); t.value = texte;
    document.body.appendChild(t); t.select();
    try { document.execCommand('copy'); toast(ok); } catch (e2) { toast('Sélectionnez le texte puis copiez-le.'); }
    t.remove();
  }
  function carteCodePromo() {
    var e = etat.fiche.exposant, code = String(e.code_promo || '').trim(), note = String(e.code_promo_note || '').trim();
    if (!code) {
      return h('section', { class: 'carte code-promo code-promo-attente', 'aria-labelledby': 't-code-promo' },
        h('h2', { id: 't-code-promo', text: 'Votre code promo' }),
        h('p', { class: 'code-promo-bientot', text: 'Votre code promo arrive bientôt.' }),
        h('p', { class: 'discret', text: 'L\'équipe FLORE le crée pour vous sur la billetterie. Il s\'affichera ici, avec un message prêt à partager à votre communauté.' }));
    }
    var message = messageCodePromo(code, note);
    return h('section', { class: 'carte code-promo', 'aria-labelledby': 't-code-promo' },
      h('h2', { id: 't-code-promo', text: 'Votre code promo' }),
      h('p', { class: 'discret', text: 'Partagez-le à votre communauté : vos clients l\'utilisent en prenant leur billet pour FLORE.' }),
      h('div', { class: 'code-promo-bloc' },
        h('span', { class: 'code-promo-code', translate: 'no', text: code }),
        note ? h('span', { class: 'code-promo-note', text: note }) : null),
      h('div', { class: 'actions' },
        h('button', { type: 'button', class: 'bouton bouton-principal', text: 'Copier le code', onclick: function () { copierTexte(code, 'Code copié'); } }),
        h('button', { type: 'button', class: 'bouton bouton-secondaire', text: 'Copier le message', onclick: function () { copierTexte(message, 'Message copié, prêt à poster'); } })),
      h('div', { class: 'code-promo-message' },
        h('span', { class: 'code-promo-etiquette', text: 'Message prêt à poster' }),
        h('p', { class: 'texte-libre', text: message })));
  }

  function pageCommunication() {
    var f = etat.fiche, e = f.exposant;
    var cles = ['nom_affiche', 'texte_court', 'texte_long', 'instagram', 'site', 'facebook', 'tiktok', 'contact_public_tel', 'contact_public_email'];
    var init = {}; cles.forEach(function (k) { init[k] = e[k] || ''; });
    init.autorisation_visuels = !!e.autorisation_visuels;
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
      entetePage('Étape 4 · Site et réseaux FLORE', 'Ma communication', 'Ces informations présentent votre stand sur le site de FLORE et dans le post collaboratif Instagram et Facebook. FLORE relit votre fiche avant de la mettre en ligne.'),
      bandeauVerrou(),
      enteteSection('communication'),
      carteCodePromo(),
      avisBrouillon('communication', s),
      legendeRequis(),
      carte('Aperçu de votre carte', [apercu, h('p', { class: 'discret', text: 'Aperçu indicatif de la présentation sur le site.' })]),
      carte('Vos textes', h('div', { class: 'pile', style: 'gap:14px' },
        c('nom_affiche', { requis: true, label: 'Nom affiché', max: 120, aide: 'Tel qu\'il apparaîtra sur le site, les plans et votre panneau.' }),
        c('texte_court', { requis: true, label: 'Texte court', max: 300, multi: true, lignes: 3, compteur: true, aide: 'Une ou deux phrases qui donnent envie de venir vous voir.' }),
        c('texte_long', { label: 'Texte long', max: 800, multi: true, lignes: 6, compteur: true, aide: 'Votre histoire, vos produits phares, ce qui vous rend unique.' }))),
      carte('Vos liens', h('div', { class: 'grille-2' },
        c('instagram', { label: 'Instagram', max: 200, placeholder: '@votrecompte' }),
        c('site', { label: 'Site internet', max: 300, inputmode: 'url', placeholder: 'https://' }),
        c('facebook', { label: 'Facebook', max: 300, placeholder: 'Lien de votre page' }),
        c('tiktok', { label: 'TikTok', max: 200, placeholder: '@votrecompte' }),
        c('contact_public_tel', { label: 'Téléphone affiché au public', type: 'tel', max: 30, inputmode: 'tel', aide: 'Facultatif.' }),
        c('contact_public_email', { label: 'E-mail affiché au public', type: 'email', max: 200, aide: 'Facultatif.' }))),
      carte(null, [h('h2', null, 'Logo', marqueRequis()), blocFichiers('logo', logo ? 'Remplacer le logo' : 'Envoyer mon logo', { vignettes: true, imagesSeules: true, aide: 'Idéalement un PNG sur fond transparent. Pour le remplacer, supprimez d\'abord l\'actuel.' })]),
      carte(null, [h('h2', null, 'Photos (de 1 à 4)', marqueRequis()), blocFichiers('photo', 'Ajouter des photos', { vignettes: true, multiple: true, imagesSeules: true, aide: 'Vos produits, votre stand, votre équipe. JPG, PNG ou HEIC, allégées automatiquement.' })]),
      carte('Autorisation', h('label', { class: 'case' }, h('input', { type: 'checkbox', checked: m.autorisation_visuels, disabled: lecture(), onchange: function (ev) { m.autorisation_visuels = ev.target.checked; s.sauver(); } }),
        h('span', null, 'J\'autorise MG Entertainment / FLORE à utiliser mon nom, mon logo et mes visuels pour la communication du festival : post collaboratif Instagram et Facebook, fiche sur le site, supports imprimés. Je garantis détenir les droits sur ces éléments.', marqueRequis()))),
      etat.equipe || /[?&]equipe\b/.test(location.search) ? carteVisuels() : null,
      barreEnregistrer('Enregistrer ma communication', function () { return sauverSection('communication', copie(m)); }, 'communication')
    );
  }

  function pageProduits() {
    var f = etat.fiche, e = f.exposant;
    var cuisine = CUISINE.indexOf(e.espace) >= 0;
    var init = {
      atelier_partage: e.atelier_partage === undefined ? null : e.atelier_partage,
      analyse_ou_certification: !!e.analyse_ou_certification,
      declaration_honneur: !!e.declaration_honneur,
      reponses: copie(reponses(f)),
      produits: (f.produits || []).map(function (x) {
        return { id: x.id, nom: x.nom, sans_gluten: x.sans_gluten, sans_lactose: x.sans_lactose, vegan: x.vegan, source: x.source || '', allergenes: x.allergenes || [], frais: x.frais,
          composition: x.composition || '', prix_public: x.prix_public === null || x.prix_public === undefined ? '' : x.prix_public, format_mini: !!x.format_mini };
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
      var idNom = 'p' + (++compteurId), idSrc = 'p' + (++compteurId), idCompo = 'p' + (++compteurId), idPrix = 'p' + (++compteurId);
      return h('div', { class: 'produit' },
        h('div', { class: 'produit-tete' }, h('h3', { text: 'Produit ' + (i + 1) }),
          lecture() ? null : h('button', { type: 'button', class: 'bouton-danger', text: 'Retirer', onclick: function () { m.produits.splice(i, 1); s.sauver(); rendreListe(); } })),
        h('div', { class: 'champ' }, h('label', { for: idNom }, 'Nom du produit, tel qu\'il sera affiché', marqueRequis()),
          h('input', { type: 'text', id: idNom, value: p.nom, maxlength: 120, disabled: lecture(), placeholder: 'Par exemple : cookie chocolat noisette', oninput: function (ev) { p.nom = ev.target.value; maj(); } })),
        h('div', { class: 'champ' }, h('label', { for: idCompo }, 'Composition complète', marqueRequis()),
          h('div', { class: 'aide', text: 'Comme sur une étiquette, allergènes en MAJUSCULES : farine de riz, sucre, ŒUFS, beurre délactosé (LAIT). C\'est ce texte qui sert à l\'étiquette de votre produit et à sa fiche.' }),
          h('textarea', { id: idCompo, rows: 3, maxlength: 2000, disabled: lecture(), value: p.composition || '', oninput: function (ev) { p.composition = ev.target.value; maj(); } })),
        h('div', { class: 'choix' }, marque('sans_gluten', 'Sans gluten'), marque('sans_lactose', 'Sans lactose'), marque('vegan', 'Vegan'), marque('frais', 'À conserver au froid'), marque('format_mini', 'Format mini à petit prix')),
        h('div', { class: 'champ champ-court' }, h('label', { for: idPrix, text: 'Prix public (€ TTC)' }),
          h('input', { type: 'number', id: idPrix, min: 0, step: '0.10', inputmode: 'decimal', disabled: lecture(), value: p.prix_public, oninput: function (ev) { p.prix_public = ev.target.value; maj(); } })),
        h('div', { class: 'champ' }, h('label', { for: idSrc, text: 'Provenance' }),
          h('select', { id: idSrc, disabled: lecture(), onchange: function (ev) { p.source = ev.target.value; maj(); } },
            h('option', { value: '', text: 'Choisir…' }),
            SOURCES.map(function (o) { var opt = h('option', { value: o[0], text: o[1] }); if (p.source === o[0]) opt.selected = true; return opt; }))),
        h('details', { class: 'repli', open: true }, h('summary', null, resumeAll),
          h('p', { class: 'discret', text: 'Un produit « sans lactose » peut contenir du lait délactosé : cochez alors Lait.' }),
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
          m.produits.push({ nom: '', sans_gluten: false, sans_lactose: false, vegan: false, source: '', allergenes: [], frais: false, composition: '', prix_public: '', format_mini: false });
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
      entetePage('Étape 3 · ' + (cuisine ? 'Entièrement sans gluten et sans lactose' : 'Sans gluten, sans lactose ou les deux'), 'Mes produits',
        cuisine ? 'Au Jardin des Saveurs et en food truck, chaque produit est sans gluten et sans lactose.'
          : 'Le cœur de FLORE : chaque produit, sa composition complète, ses mentions et ses allergènes.'),
      bandeauVerrou(),
      enteteSection('produits'),
      avisBrouillon('produits', s),
      legendeRequis(),
      carte('Votre atelier', [
        h('p', { class: 'etiquette' }, 'Votre atelier travaille-t-il aussi avec du blé ou du gluten ?', lecture() ? null : marqueRequis()),
        groupeRadios('atelier', [[true, 'Oui'], [false, 'Non']], m.atelier_partage, function (v) { m.atelier_partage = v; s.sauver(); rendreAnalyse(); rendreListe(); }),
        zoneAnalyse]),
      carte('Vos produits', zoneListe),
      carte('Vente et dégustation', blocQuestions('produits', 'vente', m, s)),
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
        var d = copie(m); delete d.reponses;
        d.produits = d.produits.map(function (p) { if (!p.source) p.source = null; if (p.prix_public === '') p.prix_public = null; return p; });
        return sauverSection('produits', d, m.reponses);
      }, 'produits')
    );
  }

  function pageDocuments() {
    var raisonHygiene = hygieneRequise(etat.fiche);
    var bloc = function (type, requis, aide) {
      var d = DOCS[type];
      return h('section', { class: 'carte' },
        h('div', { class: 'actions', style: 'justify-content:space-between' }, h('h2', null, d.titre, requis ? marqueRequis() : null),
          requis ? pastille('alerte', 'Obligatoire') : pastille('neutre', 'Si concerné')),
        h('p', { class: 'discret', text: aide || d.aide }),
        blocFichiers(type, fichiersDe(type).length ? 'Ajouter un autre fichier' : 'Envoyer le fichier'));
    };
    return h('div', { class: 'pile' },
      entetePage('Étape 5 · Pièces justificatives', 'Mes documents', 'FLORE vérifie chaque pièce. Vous voyez ici son état : reçue, validée ou à refaire.'),
      bandeauVerrou(),
      enteteSection('documents'),
      bloc('assurance', true),
      bloc('kbis', true, 'Justificatif d\'existence de moins de 6 mois : extrait Kbis (société), avis SIRENE (auto-entrepreneur) ou récépissé de préfecture (association).'),
      bloc('hygiene', !!raisonHygiene, raisonHygiene ? 'Obligatoire pour vous, car ' + raisonHygiene + ' : attestation de formation à l\'hygiène alimentaire (et fiches techniques de vos matières premières).' : 'Seulement si vous cuisinez, servez sur place, proposez une dégustation ou vendez du fait maison.'),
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
      heure_arrivee_precise: e.heure_arrivee_precise || '', tel_jour_j: e.tel_jour_j || '', reponses: copie(reponses(etat.fiche))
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
      entetePage('Étape 6 · Le jour J', 'Ma logistique', 'Pour préparer vos badges, votre accès et votre installation.'),
      bandeauVerrou(),
      enteteSection('logistique'),
      avisBrouillon('logistique', s),
      legendeRequis(),
      carte(null, [h('h2', null, 'Votre équipe sur place', marqueRequis()), h('p', { class: 'discret', text: '2 personnes, jusqu\'à 4 si besoin, réservées à celles qui montent ou tiennent le stand. Badges inclus.' }), zoneEquipe]),
      carte(null, [h('h2', null, 'Vos véhicules', marqueRequis()), h('p', { class: 'discret', text: 'Un véhicule par stand (un second pour les food trucks), pour le déchargement et le parking. Aucun véhicule dans les halls.' }), zoneVehicules]),
      questions('logistique', 'foodtruck', e, m.reponses).length ? carte('Votre food truck', blocQuestions('logistique', 'foodtruck', m, s)) : null,
      carte(null, [h('h2', null, 'Votre créneau de montage', marqueRequis()),
        groupeRadios('arrivee', [['vendredi_14_18', 'Vendredi 16 avril, de 14h à 18h'], ['samedi_7_9', 'Samedi 17 avril, dès 7h (produits et matériel prêts à 9h)']], m.arrivee, function (v) { m.arrivee = v; s.sauver(); }),
        c('heure_arrivee_precise', { label: 'Heure d\'arrivée prévue (facultatif)', max: 100, placeholder: 'Par exemple : vers 15h30' })]),
      carte('Votre matériel', c('materiel_apporte', { label: 'Matériel que vous apportez', max: 2000, multi: true, lignes: 4, aide: 'Tables, vitrine, réfrigérateur, éclairage, présentoirs…' })),
      carte('Le jour J', c('tel_jour_j', { requis: true, label: 'Téléphone joignable le jour J', type: 'tel', max: 30, inputmode: 'tel', autocomplete: 'tel' })),
      barreEnregistrer('Enregistrer ma logistique', function () { var d = copie(m); delete d.reponses; return sauverSection('logistique', d, m.reponses); }, 'logistique')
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
      entetePage('Toujours ouvert', 'Mes demandes', 'Une question, une modification après le ' + jourLong(f.parametres.date_fiche_figee || '2027-03-31') + ' ? Écrivez-nous ici, nous vous répondons sur cette page.'),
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
    produits: pageProduits, documents: pageDocuments, logistique: pageLogistique, infos: pageInfos,
    demandes: function () { return window.FLORE_ECHANGES ? window.FLORE_ECHANGES.page() : pageDemandes(); },
    engagements: pageEngagements, ressources: pageRessources,
    signer: function () { return SIG ? SIG.page() : pageAccueil(); }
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
    var parId = {}; b.etapes.forEach(function (x) { parId[x.id] = x; });
    var lien = function (p) {
      var x = parId[p.id];
      var puce = p.num ? h('span', { class: 'lat-num' + (x && x.sans ? ' sans' : x && x.fait ? ' fait' : ''), 'aria-hidden': 'true', text: String(p.num) })
        : h('span', { class: 'lat-num vide', 'aria-hidden': 'true' });
      var reste = x && !x.fait && !x.sans ? h('span', { class: 'lat-reste', text: String(x.manque.length) }) : null;
      return h('a', { class: 'lat-lien', href: '#/' + p.id, 'aria-current': p.id === courant ? 'page' : null },
        puce, h('span', { class: 'lat-titre', text: p.court || p.titre }), reste,
        x ? h('span', { class: 'sr', text: x.fait ? ' (complet)' : x.sans ? '' : ' (' + x.manque.length + ' à compléter)' }) : null);
    };
    var place = placeDe(etat.fiche);
    var nbSig = SIG && SIG.disponible() ? SIG.nbASigner() : -1;
    var lienSigner = nbSig < 0 ? null : h('a', { class: 'lat-lien', href: '#/signer', 'aria-current': courant === 'signer' ? 'page' : null },
      h('span', { class: 'lat-num vide', 'aria-hidden': 'true' }), h('span', { class: 'lat-titre', text: 'À signer' }),
      nbSig ? h('span', { class: 'lat-reste', text: String(nbSig) }) : null,
      h('span', { class: 'sr', text: nbSig ? ' (' + nbSig + ' à signer)' : ' (tout est signé)' }));
    remplacer(zone,
      lien(PAGES[0]),
      lienSigner,
      h('div', { class: 'lat-groupe' }, h('span', { text: 'Dossier ' + (etat.fiche.parametres.edition || 2027) }), h('span', { class: 'lat-pourcent', text: b.pourcent + '\u202f%' })),
      h('div', { class: 'lat-jauge', 'aria-hidden': 'true' }, h('span', { style: 'width:' + b.pourcent + '%' })),
      PAGES.filter(function (p) { return p.groupe === 'dossier'; }).map(lien),
      h('div', { class: 'lat-statut lat-statut-' + place.classe, text: place.titre }),
      h('div', { class: 'lat-groupe' }, h('span', { text: 'Ressources' })),
      PAGES.filter(function (p) { return p.groupe === 'aide'; }).map(lien));
    var nom = document.getElementById('lat-nom');
    if (nom) nom.textContent = etat.fiche.exposant.nom_affiche || '';
  }

  function afficher(garderDefilement) {
    if (!etat.fiche) return;
    var id = pageCourante();
    var y = window.scrollY;
    majOnglets();
    remplacer(app, h('div', { class: 'pile' }, etat.apercu ? bandeauEquipe() : null, bandeauAnnonce(), RENDUS[id]()));
    if (window.FLORE_ECHANGES) window.FLORE_ECHANGES.placer(app, id);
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
        ? [h('h1', { text: 'Adresse d\'administration' }), h('p', { text: 'Cette adresse donne accès à l\'administration de l\'espace exposant, dans le Dashboard FLORE.' }),
           h('a', { class: 'bouton bouton-principal', href: QG, text: 'Ouvrir le Dashboard FLORE' })]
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
      if (SIG) await SIG.charger();
      montrerSortie(true);
      afficher(false);
    } catch (e) {
      remplacer(app, h('div', { class: 'connexion' }, h('div', { class: 'carte pile', style: 'gap:14px' },
        h('h1', { text: 'Chargement impossible' }), h('p', { text: messageErreur(e) }),
        h('button', { type: 'button', class: 'bouton bouton-principal', text: 'Réessayer', onclick: chargerFiche }))));
    }
  }

  // ================================================================== Documents à signer
  if (SIG) SIG.brancher({ h: h, remplacer: remplacer, carte: carte, entetePage: entetePage, pastille: pastille, toast: toast,
    messageErreur: messageErreur, etat: etat, api: api, apercuId: APERCU, afficher: afficher });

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
      var s0 = null;
      try { s0 = await api.session(); } catch (e) { /* rien */ }
      if (s0) { try { etat.equipe = !!(await api.peutModifier(APERCU)); } catch (e) { etat.equipe = false; } }
      document.body.insertBefore(h('div', { class: 'bandeau-apercu', role: 'note' },
        h('b', { text: 'Vue FLORE' }), etat.equipe
          ? ' · Vous remplissez ce dossier au nom de l\'exposant. Chaque modification est enregistrée à votre nom.'
          : ' · Vous voyez cet espace exactement comme l\'exposant, en lecture seule.'), document.body.firstChild);
      if (!s0) {
        remplacer(app, h('div', { class: 'connexion' }, h('div', { class: 'carte pile', style: 'gap:12px' },
          h('h1', { text: 'Vue FLORE' }), h('p', null, 'Connectez-vous d\'abord au ', h('a', { href: QG, text: 'Dashboard FLORE' }), '.'))));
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
