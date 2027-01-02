// FLORE 2027 · Espace exposant · Application
// Une seule page, navigation par #/section. Les données passent uniquement par espace_lire,
// espace_enregistrer et espace_demande (voir CONSIGNES.md, sections 5 et 7).
(function () {
  'use strict';

  var C = window.FLORE_CONFIG;
  var api = window.FLORE_API;
  var F = window.FLORE_FICHIERS;
  var app = document.getElementById('app');
  // Images, polices et scripts de l'espace : lus à l'adresse de ce fichier, pour que la vue FLORE du Dashboard
  // (admin.flore-festival.fr/apercu/, qui charge ce même code) les trouve aussi.
  var RACINE = (function () { var m = ((document.currentScript || {}).src || '').match(/^(.*\/)assets\/app\.js/); return m ? m[1] : ''; })();
  var APERCU = (location.search.match(/[?&]apercu=([0-9a-f-]{36})/) || [])[1] || null;
  var etat = { fiche: null, email: '', moi: '', apercu: !!APERCU, equipe: false, rester: true, guide: [] };
  // Mes messages et questions de FLORE à côté du champ (assets/echanges.js)
  window.FLORE_ESPACE = { etat: etat, afficher: function (g) { afficher(g); }, toast: function (t) { toast(t); }, formulaire: function () { return formulaire(); } };

  // ================================================================== Outils
  // Typographie (25/12/2026) : espace insécable avant « ? ! : ; » et entre un nombre et son unité, pour ne jamais laisser un signe
  // ou un « h » seul à la ligne. Affichage seulement : jamais dans une zone de saisie ni une option (leur texte est aussi leur valeur).
  function fine(t) {
    return typeof t === 'string' ? t.replace(/ ([?!:;»€%])/g, '\u00a0$1').replace(/« /g, '«\u00a0').replace(/(\d) (h|min|m|cm|kg|W|kW|A|V)(?![\wÀ-ÿ])/g, '$1\u00a0$2') : t;
  }
  function saisie(el) { return el.tagName === 'TEXTAREA' || el.tagName === 'OPTION'; }
  function h(tag, attrs) {
    var el = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v === null || v === undefined || v === false) return;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = saisie(el) ? v : fine(v);
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else if (k === 'value') el.value = v;
      else if (k === 'checked') el.checked = !!v;
      else if (k === 'disabled') el.disabled = !!v;
      else if (v === true) el.setAttribute(k, '');
      else if (k === 'href' && /^#\//.test(v)) el.setAttribute(k, window.FLORE_ROUTE.lien(v));
      else el.setAttribute(k, v);
    });
    for (var i = 2; i < arguments.length; i++) ajouter(el, arguments[i]);
    return el;
  }
  function ajouter(el, c) {
    if (c === null || c === undefined || c === false) return;
    if (Array.isArray(c)) { c.forEach(function (x) { ajouter(el, x); }); return; }
    el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(saisie(el) ? String(c) : fine(String(c))) : c);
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
  var QG = 'https://admin.flore-festival.fr/exposants';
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
    // La base garde l'ancienne phrase tant que sa migration n'est pas passée : on dit la règle de la charte
    if (/Avec un atelier partagé, ce produit/.test(m)) return 'Produits non enregistrés : du gluten entre dans votre atelier. Sans analyse ni certification, un produit qui en sort ne se vend pas à FLORE. Vos produits viennent d\'un fabricant ? Écrivez-nous dans Mes messages.';
    if (/[àâéèêëîïôûùçœ]|\b(Vous|Votre|Cette|Chaque|Choisissez|Deux|Liste|Section|Trop|Un texte|Une de|Ce fichier|Format|Envoi|Connexion|Le SIRET|Indiquez|Au Jardin)\b/.test(m)) return m;
    return 'Une erreur est survenue. Réessayez, ou écrivez-nous à ' + C.contact + '.';
  }

  // ================================================================== Référentiels
  // Pas de food truck en 2027 (décision de Morgan du 10/12/2026). La valeur « foodtruck » reste admise en base ;
  // pour la réactiver, passer FOODTRUCK_2027 à true : espace, questions ft_*, textes et règles de cuisine reviennent.
  var FOODTRUCK_2027 = false;
  var ESPACES = {
    jardin: { nom: 'Le Jardin des Saveurs', lieu: 'Hall A, on mange sur place' },
    boutique: { nom: 'La Boutique FLORE', lieu: 'Hall B, vente à emporter' },
    cocon: { nom: 'Le Cocon Flore', lieu: 'Espace bien-être' }
  };
  if (FOODTRUCK_2027) ESPACES.foodtruck = { nom: 'Food truck', lieu: 'Sur le parvis, en plein air' };
  var CUISINE = FOODTRUCK_2027 ? ['jardin', 'foodtruck'] : ['jardin'];
  // « Au Jardin des Saveurs » (et « en food truck » si l'espace revient) : là où tout est sans gluten et sans lactose
  var LIEUX_CUISINE = FOODTRUCK_2027 ? 'Au Jardin des Saveurs et en food truck' : 'Au Jardin des Saveurs';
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
    assurance: { titre: 'Assurance responsabilité civile', court: 'votre assurance', aide: 'Attestation d\'assurance responsabilité civile professionnelle couvrant le salon des 16 et 17 avril 2027, à déposer avant le 31 mars.' },
    kbis: { titre: 'Justificatif d\'existence', court: 'votre justificatif d\'existence', aide: 'Extrait Kbis de moins de 6 mois, ou avis de situation SIRENE.' },
    hygiene: { titre: 'Attestation d\'hygiène', court: 'votre attestation d\'hygiène', aide: 'Attestation de formation à l\'hygiène alimentaire (14 h), ou 3 ans d\'expérience dans l\'alimentaire du responsable du stand. Pour le Jardin des Saveurs.' },
    certification: { titre: 'Analyse ou certification', court: 'votre certification', aide: 'Atelier qui travaille aussi du blé : une analyse (20 mg/kg au plus) ou une certification. Atelier entièrement sans gluten : une attestation sur l\'honneur, ou votre licence AFDIAG.' },
    autre: { titre: 'Autre document', court: 'le document', aide: 'Par exemple : votre déclaration à la DDPP si vous fabriquez chez vous, ou la fiche du fabricant d\'un produit dont l\'étiquette manque.' },
    logo: { titre: 'Logo', court: 'votre logo' },
    photo: { titre: 'Photos', court: 'vos photos' },
    etiquette: { titre: 'Photos d\'étiquettes', court: 'vos étiquettes' },
    presentoir: { titre: 'Photo de votre installation', court: 'votre installation' }
  };
  var MAX_DOCS = { logo: 1, photo: 4, presentoir: 2, etiquette: 150, couverture: 1, produit: 100 };
  var ETATS_DOC = { recu: ['attente', 'Reçu'], valide: ['ok', 'Validé'], a_refaire: ['alerte', 'À refaire'] };
  var ETATS_DEMANDE = { recue: ['attente', 'Reçue'], en_cours: ['attente', 'En cours'], repondue: ['ok', 'Répondue'] };
  var REGLES = [
    'Tout est sans gluten, partout. En Boutique, un produit avec lactose n\'est vendu qu\'emballé.',
    'Ce qui est annoncé sans gluten l\'est vraiment : jamais de mention « peut contenir des traces de gluten ».',
    'Un produit présenté déballé (sous cloche ou vitrine fermée, servi à la pince) est sans gluten et sans lactose. Sinon, il reste emballé.',
    'Chaque produit affiche par écrit, sur votre stand, son nom, son prix et ses allergènes : c\'est votre responsabilité. FLORE ajoute un QR code tiré de votre fiche, qui ne remplace pas votre affichage.',
    LIEUX_CUISINE + ', tout est sans gluten et sans lactose, avec un plan de travail et une friteuse dédiés.',
    'Produits frais : votre propre froid (ou l\'option vitrine), thermomètre visible, +4' + NBSP + '°C au plus pour le frais et −18' + NBSP + '°C pour le surgelé : c\'est la loi.',
    'Une pince par produit, mains lavées avant de servir (le gel vient en complément).',
    'Le comité FLORE passe sur les stands de 9 h à 11 h, puis pendant l\'ouverture : un produit non déclaré ou non conforme est retiré de la vente. Une erreur se corrige, une tromperie entraîne l\'exclusion.',
    'Décor autoporté et classé M1 : rien d\'accroché ni de suspendu aux structures du hall.',
    'Pas de vente de boissons sur les stands : les bars sont tenus par FLORE.',
    'Présence de 11 h à 22 h : aucun départ ni rangement avant le feu vert de FLORE.',
    'Ni musique, ni enceinte, ni micro sur les stands. Ni cigarette ni vapotage.'
  ];
  var DECLARATION = 'Je certifie l\'exactitude de mes déclarations (sans gluten, sans lactose, allergènes, conservation au froid). Je m\'engage à respecter les règles de vente de FLORE et je reste responsable de mes produits, couverts par mon assurance. Je sais qu\'une fausse déclaration ou un manquement grave entraîne le retrait des produits concernés ou l\'exclusion, sans remboursement.';

  // ================================================================== Brouillons (navigateur)
  function cleBrouillon(s) { return 'flore-brouillon-' + etat.fiche.exposant.id + '-' + s; }
  function lireBrouillon(s) { try { var v = localStorage.getItem(cleBrouillon(s)); return v ? JSON.parse(v) : null; } catch (e) { return null; } }
  function ecrireBrouillon(s, m) { try { localStorage.setItem(cleBrouillon(s), JSON.stringify({ m: m, le: Date.now() })); } catch (e) { /* stockage indisponible */ } }
  function effacerBrouillon(s) { try { localStorage.removeItem(cleBrouillon(s)); } catch (e) { /* rien */ } }

  // Modèle d'une section : brouillon s'il existe, sinon les données enregistrées.
  // Un brouillon laissé par une version précédente de l'espace peut avoir une autre forme (champ absent, liste
  // devenue objet…) : on ne garde que les champs connus, du même type que les données enregistrées. Sans cela,
  // un ancien brouillon de « Mes produits » sans « reponses » faisait échouer l'affichage de la page.
  function memeType(a, b) {
    if (a === null || a === undefined || b === null || b === undefined) return true;
    if (Array.isArray(a) || Array.isArray(b)) return Array.isArray(a) && Array.isArray(b);
    return typeof a === typeof b || (typeof a !== 'object' && typeof b !== 'object');
  }
  function fusionBrouillon(initial, br) {
    if (!br || typeof br !== 'object' || Array.isArray(br)) return null;
    var m = copie(initial), garde = 0;
    Object.keys(initial).forEach(function (k) {
      if (!(k in br) || !memeType(initial[k], br[k])) return;
      if (br[k] === null && initial[k] !== null && typeof initial[k] === 'object') return;
      m[k] = br[k]; garde++;
    });
    return garde ? m : null;
  }
  function modeleSection(section, initial) {
    var br = lecture() ? null : lireBrouillon(section);
    var m = br ? fusionBrouillon(initial, br.m) : null;
    if (br && !m) effacerBrouillon(section);
    var restaure = !!m;
    m = m || initial;
    return { m: m, restaure: restaure, sauver: function () { if (!lecture()) ecrireBrouillon(section, m); } };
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
      aide: 'Relevez la puissance sur la plaque de chaque appareil, en W (1 kW = 1 000 W). Sans plaque, repères : LED 10 W, caisse 30 W, frigo 150 W, vitrine froide 300 W, induction 2 000 W, plancha 2 500 W, friteuse 3 000 W.' },
    { id: 'puissance_simultanee', section: 'stand', bloc: 'electricite', type: 'nombre', unite: 'W', si: { champ: 'electricite_besoin', egal: 'oui' },
      libelle: 'Puissance maximale utilisée en même temps (W)',
      aide: 'Exemple : plancha 2 500 W et frigo 150 W allumés ensemble = 2 650 W. Vous ne savez pas ? Laissez vide, nous vous appelons pour le caler ensemble.' },
    { id: 'cuisson', section: 'stand', bloc: 'electricite', type: 'choix', si: { et: [{ espace: ['jardin'] }, { champ: 'electricite_besoin', egal: 'oui' }] }, libelle: 'Cuisson ou chauffe',
      options: [['journee', 'Toute la journée'], ['midi_soir', 'Surtout midi et soir'], ['ponctuel', 'Ponctuellement'], ['aucune', 'Pas de cuisson']] },
    { id: 'atelier_lait', section: 'produits', bloc: 'atelier', type: 'oui_non', obligatoire: true, libelle: 'Votre atelier travaille-t-il aussi avec du lait ou des produits laitiers ?',
      aide: 'Les traces de lait ne gênent pas les intolérants au lactose, mais elles comptent pour les allergiques au lait.' },
    { id: 'atelier_lait_precautions', section: 'produits', bloc: 'atelier', type: 'case', obligatoire: true, si: { champ: 'atelier_lait', egal: true },
      libelle: 'J\'utilise du matériel dédié pour mes produits sans lactose, et je coche l\'allergène Lait quand un produit peut en contenir des traces.' },
    { id: 'souhaits', section: 'stand', bloc: 'souhaits', type: 'texte_long', libelle: 'Voisinage souhaité ou à éviter, besoins particuliers',
      aide: 'Sans garantie : nous faisons au mieux.' },

    { id: 'categories', section: 'produits', bloc: 'vente', type: 'cases', obligatoire: true, libelle: 'Votre catégorie',
      options: [['sucre', 'Alimentaire sucré'], ['sale', 'Alimentaire salé'], ['restauration', 'Restauration'], ['epicerie', 'Épicerie, produits emballés'],
        ['cosmetique', 'Cosmétique, bien-être'], ['createur', 'Créateur, artisanat'], ['association', 'Association, information']] },
    { id: 'afdiag', section: 'produits', bloc: 'vente', type: 'choix', obligatoire: true, libelle: 'Êtes-vous certifié AFDIAG ?',
      options: [['oui', 'Oui'], ['en_cours', 'En cours'], ['non', 'Non']] },
    {"id": "degustation", "si": {"espace": ["boutique"]}, "aide": "Une pince pour servir, les produits à goûter sous cloche, le frais en vitrine réfrigérée.", "bloc": "vente", "type": "oui_non", "guide": "degustation", "libelle": "Proposez-vous une dégustation sur votre stand ?", "section": "produits", "obligatoire": true},
    {"id": "degustation_pince", "si": {"et": [{"espace": ["boutique"]}, {"egal": true, "champ": "degustation"}]}, "bloc": "vente", "type": "case", "libelle": "Je sers avec une pince.", "section": "produits", "obligatoire": true},
    {"id": "degustation_cloche", "si": {"et": [{"espace": ["boutique"]}, {"egal": true, "champ": "degustation"}]}, "bloc": "vente", "type": "case", "libelle": "Les produits à goûter sont sous une cloche ou un support fermé.", "section": "produits", "obligatoire": true},
    {"id": "degustation_froid", "si": {"et": [{"espace": ["boutique"]}, {"egal": true, "champ": "degustation"}]}, "bloc": "vente", "type": "case", "libelle": "Si je propose des produits frais à goûter, ils sont dans une vitrine réfrigérée.", "section": "produits", "obligatoire": true},
    {"id": "lave_mains", "si": {"ou": [{"espace": ["jardin"]}, {"et": [{"espace": ["boutique"]}, {"champ": "degustation", "egal": true}]}]}, "aide": "La loi demande un lave-mains accessible à tout stand qui touche des aliments non emballés. Pour le partager, placez-vous à côté de ce voisin : indiquez-le dans vos souhaits de voisinage (Mon stand).", "bloc": "vente", "type": "choix", "libelle": "Pour vous laver les mains sur le stand", "options": [["le_mien", "J'apporte mon lave-mains"], ["option", "Je prends l'option lave-mains (eau froide ou chaude)"], ["voisin", "Je le partage avec un voisin placé à côté de moi"]], "section": "produits", "obligatoire": true},
    { id: 'paiement', section: 'produits', bloc: 'vente', type: 'cases', obligatoire: true, libelle: 'Paiements acceptés sur votre stand',
      options: [['especes', 'Espèces'], ['carte', 'Carte bancaire'], ['tickets', 'Tickets restaurant']] },
    {"id": "materiel", "aide": "Cochez ce qui vient avec vous. Ce qui se loue (tables, vitrine, frigo) se commande dans Mon stand.", "bloc": "materiel", "type": "cases", "libelle": "Ce que vous apportez", "options": [["tables", "Tables"], ["nappes", "Nappes"], ["vitrine", "Vitrine"], ["frigo", "Frigo ou vitrine réfrigérée"], ["glacieres", "Glacières"], ["cuisson", "Appareil de cuisson"], ["eclairage", "Éclairage"], ["presentoir", "Présentoir ou étagère"], ["caisse", "Caisse ou terminal de paiement"], ["rallonges", "Rallonges et multiprises"], ["deco", "Décoration"], ["enseigne", "Enseigne ou kakémono"]], "section": "logistique"},
    { id: 'classement_m1', section: 'logistique', bloc: 'materiel', type: 'case', obligatoire: true, si: { champ: 'materiel', contient: ['nappes', 'deco', 'enseigne'] },
      libelle: 'Mes nappes, tissus, décors, enseigne ou kakémono sont classés au feu M1 (ou classe B en norme européenne), et j\'en garde la preuve sur mon stand : étiquette, facture ou certificat.',
      aide: 'Pourquoi : dans un hall plein de monde, un tissu qui s\'enflamme est le premier risque d\'incendie. Le jour J, un élément sans preuve est retiré, votre stand reste ouvert. Une nappe en coton ordinaire n\'est pas M1 : cherchez la mention « M1 » à l\'achat, ou un spray ignifugeant vendu avec son attestation.' },
    {"id": "portions_benevoles", "aide": "Facultatif. Chaque portion devient un ticket repas pour un bénévole, à échanger sur votre stand : nous comptons les tickets donnés et ceux qui restent, stand par stand.", "bloc": "vente", "type": "choix", "libelle": "Portions offertes aux bénévoles", "options": [[0, "Aucune"], [5, "5"], [10, "10"], [20, "20"], [30, "30"]], "section": "produits"},
    {"id": "froid_transport", "bloc": "froid", "type": "choix", "libelle": "Comment vos produits frais arrivent-ils au festival ?", "options": [["aucun", "Je n'ai aucun produit frais ni surgelé"], ["camion", "Véhicule frigorifique"], ["glacieres", "Glacières avec plaques eutectiques"]], "section": "produits", "obligatoire": true},
    {"id": "froid_stockage", "si": {"dans": ["camion", "glacieres"], "champ": "froid_transport"}, "aide": "La glacière ne sert qu'au trajet : sur le stand, tout produit frais reste dans un frigo ou une vitrine branchés. Une vitrine ou un frigo se commande dans Mon stand.", "bloc": "froid", "type": "choix", "libelle": "Sur le stand, où restent-ils au froid ?", "options": [["commande", "Vitrine ou frigo commandé dans Mon stand"], ["propre", "Mon propre frigo ou ma vitrine"]], "section": "produits", "obligatoire": true},
    {"id": "froid_controle", "si": {"dans": ["camion", "glacieres"], "champ": "froid_transport"}, "bloc": "froid", "type": "case", "libelle": "Je contrôle la température (+4 °C au plus pour le frais, −18 °C pour le surgelé : c'est la loi), je note mes relevés par écrit dans la journée, et je jette tout produit qui a rompu la chaîne du froid.", "section": "produits", "obligatoire": true},

    { id: 'ft_longueur', section: 'logistique', bloc: 'foodtruck', type: 'nombre', unite: 'm', obligatoire: true, si: { espace: ['foodtruck'] }, libelle: 'Longueur du food truck (m)' },
    { id: 'ft_hauteur', section: 'logistique', bloc: 'foodtruck', type: 'nombre', unite: 'm', obligatoire: true, si: { espace: ['foodtruck'] }, libelle: 'Hauteur (m)' },
    { id: 'ft_poids', section: 'logistique', bloc: 'foodtruck', type: 'nombre', unite: 't', si: { espace: ['foodtruck'] }, libelle: 'Poids (t)' },
    { id: 'ft_cote', section: 'logistique', bloc: 'foodtruck', type: 'choix', obligatoire: true, si: { espace: ['foodtruck'] }, libelle: 'Côté de service',
      options: [['gauche', 'Gauche'], ['droite', 'Droite']] },

    {"id": "appareils_cuisson", "si": {"espace": ["jardin"]}, "aide": "Tout à l'électrique : gaz, barbecue, feu de bois et charbon sont interdits dans les halls. Un appareil de cuisson ou de chauffe non déclaré au 15 mars peut être refusé le jour J.", "bloc": "cuisson", "type": "cases", "libelle": "Vos appareils de cuisson ou de chauffe", "options": [["plancha", "Plancha"], ["friteuse", "Friteuse"], ["four", "Four électrique"], ["induction", "Plaque à induction"], ["crepiere", "Crêpière ou gaufrier"], ["bain_marie", "Bain-marie ou chauffe-plat"], ["autre", "Autre appareil"]], "section": "engagements", "obligatoire": true},
    {"id": "hotte", "si": {"espace": ["jardin"]}, "bloc": "cuisson", "type": "case", "libelle": "Au-dessus de tout appareil qui fait de la buée ou de la fumée (plancha, friteuse, crêpière…), j'ai une hotte autonome à filtre : aucune fumée ni graisse dans le hall.", "section": "engagements", "obligatoire": true},
    {"id": "extincteur", "si": {"espace": ["jardin"]}, "aide": "Obligatoire pour chaque stand qui cuit. C'est l'exposant qui l'apporte ; FLORE le vérifie lors de sa tournée avant l'ouverture.", "bloc": "cuisson", "type": "case", "libelle": "J'apporte mon propre extincteur adapté, vérifié et à portée de main. Son type m'est confirmé dans mon espace avant le 15 mars.", "section": "engagements", "obligatoire": true},
    {"id": "friteuse", "si": {"espace": ["jardin"]}, "bloc": "cuisson", "type": "case", "libelle": "Si j'utilise une friteuse : un extincteur classe F et une couverture anti-feu à portée de main, un couvercle, un bac pour les huiles usagées et un branchement électrique dédié (option payante). Je ne la laisse jamais sans surveillance.", "section": "engagements"},
    { id: 'guide_lu', section: 'engagements', bloc: 'engagements', type: 'case', obligatoire: true,
      libelle: 'J\'ai lu le guide exposant FLORE et j\'applique sa méthode : matériel dédié, vérification de chaque étiquette, préparation au propre, traçabilité.' },
    { id: 'composition_affichee', section: 'engagements', bloc: 'engagements', type: 'case', obligatoire: true,
      libelle: 'J\'affiche moi-même, par écrit, la composition et les allergènes de mes produits sur mon stand, et je respecte les normes d\'hygiène en vigueur.' },
    { id: 'doute', section: 'engagements', bloc: 'engagements', type: 'case', obligatoire: true,
      libelle: 'Au moindre doute sur un ingrédient, une trace ou une contamination, je préviens l\'organisation avant l\'événement : dans le doute, je ne sers pas.' },
    { id: 'volet_jardin', section: 'engagements', bloc: 'engagements', type: 'case', obligatoire: true, si: { espace: ['jardin', 'foodtruck'] },
      libelle: 'Je garantis que tout ce qui est consommé sur place est entièrement sans gluten et sans lactose, et j\'applique la méthode contre la contamination croisée.' },
    { id: 'volet_boutique', section: 'engagements', bloc: 'engagements', type: 'case', obligatoire: true, si: { espace: ['boutique'] },
      libelle: 'Toute mon offre est sans gluten. Un produit avec lactose n\'est vendu qu\'emballé ; tout ce que je déballe ou fais goûter est sans gluten et sans lactose.' },
    { id: 'charte', section: 'engagements', bloc: 'engagements', type: 'case', obligatoire: true,
      libelle: 'J\'ai lu et j\'accepte la charte de l\'exposant du guide exposant FLORE.' },
    { id: 'reglement_site', section: 'engagements', bloc: 'engagements', type: 'case', obligatoire: true,
      libelle: 'Je respecte la notice de sécurité d\'Ainterexpo, disponible dans mon espace, l\'affichage des prix et le droit de la consommation.' },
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
    if (si.et) return si.et.every(function (c) { return condition(c, e, rep); });
    if (si.espace) return si.espace.indexOf(e.espace) >= 0 && (FOODTRUCK_2027 || e.espace !== 'foodtruck');
    if (si.champ) {
      var v = rep[si.champ];
      if ('egal' in si) return v === si.egal;
      if (si.dans) return si.dans.indexOf(v) >= 0;
      // Réponse à cases (liste) : au moins une des valeurs cochée
      if (si.contient) return Array.isArray(v) && si.contient.some(function (x) { return v.indexOf(x) >= 0; });
      return v !== undefined && v !== null && v !== '';
    }
    return true;
  }
  function questions(section, bloc, e, rep, f) {
    return formulaire(f).filter(function (q) { return q.section === section && (!bloc || q.bloc === bloc) && condition(q.si, e, rep) && !masquee(q); });
  }
  // La charte signée (Mes engagements) remplace la case « charte » ; sans guide publié, on ne demande pas de l'avoir lu
  function masquee(q) {
    if (!FOODTRUCK_2027 && (/^ft_/.test(q.id) || q.bloc === 'foodtruck')) return true;
    if (q.id === 'charte') return docActif('charte_alimentaire');
    if (q.id === 'guide_lu') return !guideSections().length;
    if (q.bloc === 'atelier') return !atelierBesoin(produitsCourants()).lait.length;
    return false;
  }
  // « Là où vous fabriquez » ne concerne que les produits faits par l'exposant (son atelier ou un laboratoire) :
  // la question gluten seulement s'il en annonce un sans gluten, la question lait seulement s'il en annonce un sans lactose.
  // Un revendeur (« Chez un fabricant ») ou une préparation sur le stand ne voient aucune de ces questions.
  var FAIT_MAISON = ['atelier', 'laboratoire'];
  function atelierBesoin(prods) {
    var fm = (prods || []).filter(function (p) { return FAIT_MAISON.indexOf(p.fabrication) >= 0; });
    return { gluten: fm.filter(function (p) { return p.sans_gluten; }), lait: fm.filter(function (p) { return p.sans_lactose; }) };
  }
  // Atelier où entre aussi du gluten : une seule règle, celle de la charte (art. 4), dite partout avec les mêmes mots
  var REGLE_ATELIER = 'une analyse (20 mg de gluten par kg au plus) ou une certification sans gluten';
  function nomsProduits(L, max) {
    var n = L.map(function (q) { return String(q.nom || '').trim() || 'un produit sans nom'; }), reste = max && n.length > max ? n.length - max : 0;
    return reste ? n.slice(0, max).join(', ') + ' et ' + (reste > 1 ? reste + ' autres' : 'un autre') : n.join(', ');
  }
  // La preuve sans gluten attendue pour le dossier enregistré : 'analyse', 'attestation' ou rien
  function preuveGluten(f) {
    var L = atelierBesoin(f.produits).gluten, a = f.exposant.atelier_partage;
    if (!L.length || (a !== true && a !== false)) return null;
    return { type: a ? 'analyse' : 'attestation', noms: nomsProduits(L, 4), plusieurs: L.length > 1 };
  }
  function produitsCourants() { return etat.produitsEnCours || (etat.fiche && etat.fiche.produits) || []; }
  // Documents à signer (assets/signatures.js) : un document actif de ce code ?
  function docActif(code) { return !!(SIG && SIG.actif && SIG.actif(code)); }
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
  function blocQuestions(section, bloc, m, s, apres) {
    var zone = h('div', { class: 'pile', style: 'gap:14px' });
    var e = etat.fiche.exposant;
    var signature = function () { return questions(section, bloc, e, m.reponses).map(function (q) { return q.id; }).join(','); };
    var avant = '';
    var rendre = function () {
      avant = signature();
      remplacer(zone, questions(section, bloc, e, m.reponses).map(function (q) {
        var c = champQuestion(q, m.reponses, function (k, v) {
          if (v === null || v === undefined) delete m.reponses[k]; else m.reponses[k] = v;
          s.sauver();
          if (signature() !== avant) rendre();
          if (apres) apres();
        });
        // « guide » : ancre d'une section du guide exposant (lien affiché seulement si la section est publiée)
        var lg = q.guide ? lienGuide(q.guide) : null;
        if (lg && c && c.appendChild) c.appendChild(lg);
        return c;
      }));
    };
    rendre();
    return zone;
  }
  function marqueRequis() { return h('span', { class: 'requis', title: 'Obligatoire' }, h('span', { 'aria-hidden': 'true', text: ' *' }), h('span', { class: 'sr', text: ' (obligatoire)' })); }
  function legendeRequis() { return lecture() ? null : h('p', { class: 'legende-requis' }, h('span', { class: 'requis', 'aria-hidden': 'true', text: '*' }), ' Champ obligatoire. Vous pouvez remplir les étapes dans l\'ordre que vous voulez.'); }

  var PAGES = [
    { id: 'accueil', titre: 'Accueil' },
    { id: 'bienvenue', titre: 'Comment ça marche' },
    { id: 'coordonnees', titre: 'Mon profil', num: 1, groupe: 'dossier' },
    { id: 'stand', titre: 'Mon stand et mes options', court: 'Mon stand', num: 2, groupe: 'dossier' },
    { id: 'produits', titre: 'Mes produits', num: 3, groupe: 'dossier' },
    { id: 'documents', titre: 'Mes documents', num: 4, groupe: 'dossier' },
    { id: 'engagements', titre: 'Mes engagements', num: 5, groupe: 'dossier' },
    { id: 'communication', titre: 'Ma communication', num: 6, groupe: 'dossier' },
    { id: 'logistique', titre: 'Ma logistique', num: 7, groupe: 'dossier' },
    { id: 'regles', titre: 'Questions fréquentes', groupe: 'aide' },
    { id: 'guide', titre: 'Guide exposant', groupe: 'aide' },
    { id: 'infos', titre: 'Infos pratiques', groupe: 'aide' },
    { id: 'demandes', titre: 'Mes messages', groupe: 'aide' },
    { id: 'paiements', titre: 'Mes paiements', groupe: 'aide' },
    { id: 'kit', titre: 'Kit de communication', groupe: 'aide' },
    { id: 'chiffres', titre: 'Les chiffres de FLORE', court: 'Les chiffres', groupe: 'aide' },
    // Anciennes adresses : #/signer et #/signer/<code> mènent à Mes engagements, #/ressources au guide
    { id: 'signer', titre: 'Mes engagements' },
    { id: 'ressources', titre: 'Guide exposant' }
  ];
  // Documents à signer (assets/signatures.js) : affichés et signés dans « Mes engagements »
  var SIG = window.FLORE_SIGNATURES || null;
  var ETAPES = PAGES.filter(function (p) { return p.num; });
  // Section des demandes de FLORE (table relances) pour chaque page
  var SECTION_RELANCE = { coordonnees: 'coordonnees', stand: 'stand', produits: 'produits', communication: 'communication', documents: 'documents', logistique: 'logistique', engagements: 'general' };
  // Plus d'envoi ni de validation du dossier : c'est le paiement de l'emplacement qui confirme la place
  var PLACE = {
    confirmee: { titre: 'Place confirmée', classe: 'confirmee' },
    a_confirmer: { titre: 'Place à confirmer', classe: 'a-confirmer' }
  };
  function placeDe(f) { return (f.place_confirmee || f.exposant.facture_ticket === 'payee' || f.exposant.facture_ticket === 'offert') ? PLACE.confirmee : PLACE.a_confirmer; }
  // Le Cocon Flore est gratuit (décision de Morgan du 19/12/2026) : pas d'emplacement à payer ; en échange, le prestataire
  // propose ses services librement aux festivaliers. FLORE confirme la place après avoir relu le dossier (« offert »).
  function gratuit(f) { return !!(f && f.exposant && f.exposant.espace === 'cocon'); }
  var TXT_COCON = 'Le Cocon est gratuit : pas d\'emplacement à payer. En échange, vous proposez vos services librement aux festivaliers. FLORE confirme votre place après avoir relu votre dossier.';

  // Paiement après contrôle (décision de Morgan du 27/12/2026) : FLORE vérifie les points essentiels, puis ouvre le paiement
  var TXT_ESSENTIELS = 'votre entreprise, vos produits avec leurs étiquettes, votre lieu de fabrication, vos appareils de cuisson si vous cuisinez, et vos signatures (CGV et charte)';
  // Points vérifiés, lien en préparation : le paiement est « autorisé », ou la facture est déjà partie ou payée
  var TXT_VERIFIE = 'FLORE a vérifié les points essentiels : votre lien de paiement arrive dans Mes paiements.';
  function essentielsVus(f) { return ['autorise', 'a_regler', 'paye'].indexOf((paiementDe(f, 'emplacement') || {}).statut) >= 0 || ['envoyee', 'payee', 'offert'].indexOf(f.exposant.facture_ticket) >= 0; }

  // Les trois dates de l'édition, avec la prochaine échéance
  function lesDates(f) {
    var p = f.parametres;
    var auj = f.maintenant ? jourParis(new Date(f.maintenant)) : jourParis(new Date());
    var d1 = p.date_paiement_emplacement || '2027-01-01', d2 = p.date_options_figees || '2027-03-15', d3 = p.date_fiche_figee || '2027-03-31';
    var liste = [
      { cle: 'paiement', jour: d1, titre: 'Paiement de l\'emplacement', quand: 'À partir du ' + jourLong(d1, true), passee: auj >= d1,
        texte: prix(p.prix_ticket_ht || 99) + ' HT, en ligne, depuis Mes paiements' + (essentielsVus(f) ? '' : ', dès que FLORE a vérifié les points essentiels de votre dossier') + '. C\'est ce paiement qui confirme votre place.' },
      { cle: 'options', jour: d2, titre: 'Options et stand définitif', quand: jourLong(d2, true), passee: auj > d2,
        texte: 'Vos options et votre stand sont figés ce jour-là. La facture des options suit.' },
      { cle: 'fiche', jour: d3, titre: 'Dernier jour pour votre fiche', quand: jourLong(d3, true), passee: auj > d3,
        texte: 'Vous modifiez votre fiche jusqu\'à ce jour inclus. Ensuite, elle passe en lecture seule : écrivez-nous dans Mes messages pour tout changement.' }
    ];
    if (gratuit(f)) liste = liste.filter(function (x) { return x.cle !== 'paiement'; });
    var prochaine = liste.find(function (x) { return !x.passee; }) || null;
    return { liste: liste, prochaine: prochaine, auj: auj };
  }

  // L'attestation d'hygiène : seulement au Jardin des Saveurs (décision F1 du 15/12/2026), rien en Boutique ni pour la dégustation
  function hygieneRequise(f) {
    if (CUISINE.indexOf(f.exposant.espace) >= 0) return 'vous cuisinez ou servez sur place';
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

    // Facturation : seulement ce qui sert à facturer (la forme juridique est facultative)
    [['responsable_prenom', 'Prénom du responsable'], ['responsable_nom', 'Nom du responsable'], ['telephone', 'Téléphone'], ['email', 'E-mail de contact'], ['raison_sociale', 'Raison sociale'],
     ['siret', 'SIRET'], ['adresse_facturation', 'Adresse de facturation'], ['ville', 'Code postal et ville']]
      .forEach(function (c) { req('coordonnees', c[1], c[0] === 'siret' ? /^\d{14}$/.test(String(e.siret || '').replace(/\s/g, '')) : plein(e[c[0]])); });

    parQuestions('stand');

    var sansProduits = e.espace === 'cocon';
    if (!sansProduits) {
      var prods = f.produits || [];
      req('produits', 'Au moins un produit', prods.length > 0);
      prods.forEach(function (p, i) {
        var nom = p.nom || 'produit ' + (i + 1);
        if (p.emballe) req('produits', 'Photo de l\'étiquette de « ' + nom + ' »', (p.etiquettes || []).length > 0);
        else req('produits', 'Composition de « ' + nom + ' »', plein(p.composition));
        req('produits', 'Mention sans gluten de « ' + nom + ' »', p.sans_gluten);
        if (p.a_confirmer) req('produits', 'Confirmer « ' + nom + ' », modifié par FLORE', false);
      });
      if (atelierBesoin(prods).gluten.length) req('produits', 'Gluten dans votre lieu de fabrication', e.atelier_partage === true || e.atelier_partage === false);
      parQuestions('produits');
      // Charte alimentaire active : elle se signe dans Mes engagements et vaut déclaration sur l'honneur
      if (!docActif('charte_alimentaire')) req('produits', 'Déclaration sur l\'honneur', !!e.declaration_honneur);
    }

    req('communication', 'Nom affiché', plein(e.nom_affiche));
    req('communication', 'Texte de présentation', plein(e.texte_long) || plein(e.texte_court));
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

    // Documents à signer obligatoires (CGV, charte…) : l'étape n'est complète que quand tout est signé
    var docsSig = SIG && SIG.obligatoires ? SIG.obligatoires() : [];
    docsSig.forEach(function (d) { req('engagements', 'Signer : ' + d.titre, d.signe); });
    parQuestions('engagements');
    // La CGV signée vaut acceptation : la case n'existe que sans document CGV à signer
    if (!docActif('cgv') && (f.parametres.cgv_url || texteCgv(f))) req('engagements', 'Conditions générales de vente', !!e.cgv_acceptees);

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
  function carteDates(f, intro) {
    var D = lesDates(f), e = f.exposant;
    var etatPaiement = e.facture_ticket === 'payee' ? pastille('ok', 'Payée')
      : e.facture_ticket === 'envoyee' ? pastille('alerte', 'Facture à régler') : null;
    return carte('Votre place et vos dates', [intro ? h('p', { class: 'dates-intro', text: intro }) : null, h('ol', { class: 'dates' }, D.liste.map(function (x) {
      var prochaine = D.prochaine && D.prochaine.cle === x.cle;
      var fait = x.cle === 'paiement' ? e.facture_ticket === 'payee' : x.passee;
      return h('li', { class: 'date' + (prochaine ? ' date-prochaine' : '') + (fait ? ' date-faite' : '') },
        h('div', { class: 'date-tete' },
          h('span', { class: 'date-quand', text: x.quand }),
          prochaine ? h('span', { class: 'date-marque', text: 'Prochaine date' }) : null,
          x.cle === 'paiement' ? etatPaiement : x.passee ? pastille('neutre', 'Passée') : null),
        h('b', { text: x.titre }),
        h('span', { class: 'discret', text: x.texte }));
    }))]);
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
        window.FLORE_ROUTE.aller('#/demandes');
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
  function barreEnregistrer(libelle, action, page, avant) {
    if (lecture()) return avant ? h('div', { class: 'barre-enregistrer' }, avant) : null;
    var msg = h('div', { 'aria-live': 'polite', style: 'flex-basis:100%' });
    var idx = ETAPES.findIndex(function (p) { return p.id === (page || pageCourante()); });
    var suivante = idx >= 0 && idx < ETAPES.length - 1 ? ETAPES[idx + 1] : null;
    var b = h('button', { type: 'button', class: 'bouton bouton-principal', text: libelle });
    // Au téléphone, le second bouton se raccourcit (« Puis étape 3 ») pour garder la barre basse
    var b2 = suivante ? h('button', { type: 'button', class: 'bouton bouton-secondaire bouton-suite', 'aria-label': 'Enregistrer et passer à l\'étape ' + suivante.num },
      h('span', { class: 'txt-long', text: 'Enregistrer et passer à l\'étape ' + suivante.num }), h('span', { class: 'txt-court', 'aria-hidden': 'true', text: 'Puis étape ' + suivante.num + ' →' })) : null;
    var lancer = async function (bouton, ensuite) {
      remplacer(msg);
      var t = Array.prototype.slice.call(bouton.childNodes);
      b.disabled = true; if (b2) b2.disabled = true; bouton.textContent = 'Enregistrement…';
      try { await action(); if (ensuite) window.FLORE_ROUTE.aller('#/' + ensuite.id); }
      catch (e) {
        remplacer(msg, h('div', { class: 'message message-erreur', role: 'alert', text: messageErreur(e) }));
        b.disabled = false; if (b2) b2.disabled = false; remplacer(bouton, t);
      }
    };
    b.addEventListener('click', function () { lancer(b, null); });
    if (b2) b2.addEventListener('click', function () { lancer(b2, suivante); });
    return h('div', { class: 'barre-enregistrer' }, avant || null, b, b2, msg);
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
      var allege = '';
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

    // Deux entrées : « Choisir un fichier » (photo ou PDF) et, au téléphone, « Prendre en photo » (appareil photo arrière)
    var input = h('input', {
      type: 'file', id: id, multiple: options.multiple ? true : null,
      accept: options.imagesSeules ? 'image/*' : 'image/*,application/pdf',
      onchange: function () { traiter(input); }
    });
    var idPhoto = id + '-photo';
    var inputPhoto = options.photo ? h('input', { type: 'file', id: idPhoto, accept: 'image/*', capture: 'environment', onchange: function () { traiter(inputPhoto); } }) : null;
    async function traiter(source) {
        var liste = Array.prototype.slice.call(source.files || []);
        source.value = '';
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
            if (type === 'logo') verifierCarre(f);
          } catch (e) {
            jauge.classList.add('cache');
            remplacer(msg, h('div', { class: 'message message-erreur', role: 'alert', text: f.name + ' : ' + messageErreur(e) }));
            if (envoyes) { afficherApresEnvoi(envoyes); }
            return;
          }
        }
        if (envoyes) afficherApresEnvoi(envoyes); else { jauge.classList.add('cache'); remplacer(msg); }
    }
    return h('div', { class: 'envoi' }, input, inputPhoto,
      h('div', { class: 'envoi-boutons' },
        h('label', { for: id, class: 'envoi-bouton', text: libelle }),
        inputPhoto ? h('label', { for: idPhoto, class: 'envoi-bouton envoi-photo', text: 'Prendre en photo' }) : null),
      h('div', { class: 'aide discret', text: options.aide || 'PDF ou photo.' }),
      jauge, msg, choix);
  }
  function afficherApresEnvoi(n) {
    afficher(true);
    toast(n > 1 ? n + ' fichiers envoyés' : 'Fichier envoyé');
  }

  function blocFichiers(type, libelleEnvoi, options) {
    var liste = fichiersDe(type);
    if (options && options.filtre) liste = liste.filter(options.filtre);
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

  // ================================================================== Les bons gestes (contamination croisée), en photos
  // Pour comprendre en un coup d'œil quoi apporter : du matériel simple, facile à trouver et peu cher.
  // Des exemples seulement, sans prix ni marque ni lien : l'exposant cherche ce qui lui va (Morgan, 13/12).
  function carteGestes(cuisine) {
    var G = [
      ['cloche-par-produit', 'Une cloche par produit', 'Les miettes d\'un gâteau ne tombent pas sur le voisin. Un produit, une cloche, une assiette.', 'Par exemple : une cloche en verre ou en plastique'],
      ['pince', 'Une pince par produit', 'Jamais à la main, et jamais la même pince d\'un produit à l\'autre : elle transporterait les traces.', 'Par exemple : une pince inox'],
      ['boite-fermee', 'Fermé côté public', 'Le public regarde, vous servez. Un couvercle fermé et un petit mot « Merci de ne pas toucher ».', 'Par exemple : une boîte à viennoiseries à couvercle'],
      ['etiquette', 'Le nom, le prix et les allergènes devant chaque produit', 'Le public sait ce qu\'il regarde, combien il paie et ce que le produit contient. Vous l\'écrivez vous-même ; le QR code FLORE de votre stand vient en plus.', 'Par exemple : une mini-ardoise ou un chevalet'],
      ['sur-pied', 'En hauteur, loin du bord', 'Sur un pied, hors de portée des mains, des sacs et des poussettes. Et bien plus beau en vitrine.', 'Par exemple : un présentoir sur pied avec cloche']
    ];
    return carte('Les bons gestes contre la contamination croisée', [
      h('p', { class: 'discret', text: cuisine
        ? 'Sur votre stand, chaque plat doit rester à l\'abri des traces de gluten et de lait jusqu\'à l\'assiette. Du matériel simple suffit pour ce qui est exposé ; en cuisine, des ustensiles dédiés à chaque préparation.'
        : 'Sur votre stand, chaque produit doit rester à l\'abri des traces de gluten et de lait jusqu\'à la main du client. Du matériel simple suffit. Si vous proposez une dégustation, il est obligatoire : pince, cloche ou support fermé, et vitrine réfrigérée pour le frais.' }),
      h('ul', { class: 'gestes' }, G.map(function (g) {
        return h('li', { class: 'geste' },
          h('img', { src: RACINE + 'assets/gestes/' + g[0] + '.jpg?v=1', alt: g[1], loading: 'lazy', width: 800, height: 600 }),
          h('div', { class: 'geste-corps' }, h('b', { text: g[1] }), h('span', { text: g[2] }), h('span', { class: 'geste-prix', text: g[3] })));
      })),
      h('p', { class: 'discret', text: 'Ce ne sont que des exemples : à vous de trouver ce qui va le mieux avec votre stand. Rien à commander auprès de FLORE.' })]);
  }

  // ================================================================== Accueil
  // Pensé en parcours : d'abord l'émotion (vous êtes exposant FLORE, le compte à rebours), puis UNE chose à faire,
  // puis la carte du dossier, puis les dates. Pas d'orange « à compléter » partout : « à faire », en neutre.
  var DUREE = { coordonnees: 'environ 3 minutes', stand: 'environ 5 minutes', produits: 'environ 5 minutes par produit',
    documents: 'environ 5 minutes, justificatifs sous la main', engagements: 'environ 5 minutes', communication: 'environ 10 minutes', logistique: 'environ 5 minutes' };
  function heroFlore(titre, sous) {
    var f = etat.fiche, p = f.parametres, D = lesDates(f);
    var jours = Math.round((Date.parse((p.date_festival || '2027-04-17') + 'T12:00:00Z') - Date.parse(D.auj + 'T12:00:00Z')) / 864e5);
    var logo = h('a', { class: 'hero-logo', href: '/', 'aria-label': 'Retour à l\'accueil', title: 'Accueil', hidden: true }), lg = fichiersDe('logo')[0];
    if (lg) api.urlSignee(lg.chemin).then(function (u) { logo.appendChild(h('img', { src: u, alt: '' })); logo.hidden = false; }).catch(function () {});
    return h('section', { class: 'hero-accueil', 'aria-labelledby': 't-hero' },
      h('div', { class: 'hero-corps' }, logo,
        h('div', { class: 'hero-textes' },
          h('p', { class: 'hero-sur', text: 'FLORE ' + (p.edition || 2027) + ' · Samedi 17 avril · Ainterexpo, Bourg-en-Bresse' }),
          h('h1', { id: 't-hero', text: titre }),
          sous ? h('p', { class: 'hero-sous', text: sous }) : null)),
      jours > 0 ? h('div', { class: 'hero-compte', 'aria-label': 'Plus que ' + jours + ' jours avant le festival' },
        h('b', { text: 'J-' + jours }), h('span', { text: 'avant le festival' })) : null);
  }
  function pageAccueil() {
    var f = etat.fiche, e = f.exposant, b = bilan(f), p = f.parametres, esp = ESPACES[e.espace];
    var prenom = (e.responsable_prenom || '').trim() || ((e.responsable || '').trim().split(/\s+/)[0]) || '';
    if (prenom && prenom === prenom.toUpperCase()) prenom = prenom.toLowerCase().replace(/(^|[-'])(\S)/g, function (m, a, c) { return a + c.toUpperCase(); });
    var S = placeDe(f), figee = !!(f.fiche_figee || f.verrouille);
    var limite = jourLong(p.date_fiche_figee || '2027-03-31');

    // La place, en une phrase (le détail des dates suit dans « Vos dates »)
    var phrase;
    if (S === PLACE.confirmee) phrase = 'Votre place est confirmée' + (e.place_confirmee_le ? ' depuis le ' + dateLongue(e.place_confirmee_le) : '') + '.';
    else if (gratuit(f)) phrase = 'Le Cocon est gratuit : rien à payer. FLORE confirme votre place après avoir relu votre dossier.';
    else if (e.facture_ticket === 'envoyee') phrase = 'Votre facture est dans Mes paiements : son paiement confirme votre place.';
    else if (essentielsVus(f)) phrase = TXT_VERIFIE + ' Son paiement confirme votre place.';
    else if (lesDates(f).auj >= (p.date_paiement_emplacement || '2027-01-01')) phrase = 'Votre paiement s\'ouvre dès que FLORE a vérifié les points essentiels : ' + TXT_ESSENTIELS + '. C\'est lui qui confirme votre place.';
    else phrase = 'Rien à régler pour l\'instant : votre paiement s\'ouvre à partir du ' + jourLong(p.date_paiement_emplacement || '2027-01-01', true) + ', dès que FLORE a vérifié les points essentiels de votre dossier. C\'est lui qui confirme votre place.';

    // À faire maintenant : les demandes de FLORE d'abord, puis une facture à régler, puis UNE étape
    var ESSENTIEL = ['coordonnees', 'stand', 'produits', 'documents', 'engagements'];
    var ess = b.etapes.filter(function (x) { return ESSENTIEL.indexOf(x.page) >= 0; });
    var ryt = b.etapes.filter(function (x) { return ESSENTIEL.indexOf(x.page) < 0; });
    var suivante = figee ? null : ess.find(function (x) { return !x.fait && !x.sans; }) || ryt.find(function (x) { return !x.fait && !x.sans; });
    var faire = [];
    (f.relances || []).forEach(function (r) {
      var page = Object.keys(SECTION_RELANCE).find(function (k) { return SECTION_RELANCE[k] === r.section; }) || 'demandes';
      faire.push(h('a', { class: 'afaire-lien', href: '#/' + page },
        h('span', { class: 'afaire-sur', text: 'FLORE vous demande' }), h('b', { text: r.message }), h('span', { class: 'afaire-fleche', 'aria-hidden': 'true', text: '→' })));
    });
    ['emplacement', 'options'].forEach(function (o) {
      var x = paiementDe(f, o);
      if (x && x.statut === 'a_regler') faire.push(h('a', { class: 'afaire-lien', href: '#/paiements' },
        h('span', { class: 'afaire-sur', text: 'Paiement' }), h('b', { text: (o === 'emplacement' ? 'Payer votre emplacement : ' : 'Payer vos options : ') + euros(montantTTC(x)) + ' TTC' }), h('span', { class: 'afaire-fleche', 'aria-hidden': 'true', text: '→' })));
    });
    if (suivante) faire.push(h('div', { class: 'afaire-etape' },
      h('span', { class: 'afaire-sur', text: b.etapesFaites ? 'Votre prochaine étape' : 'Pour commencer' }),
      h('b', { class: 'afaire-titre', text: suivante.titre }),
      h('span', { class: 'discret', text: (DUREE[suivante.page] ? DUREE[suivante.page] + ' · ' : '') + 'tout s\'enregistre au fur et à mesure' }),
      h('a', { class: 'bouton bouton-principal', href: '#/' + suivante.page, text: b.etapesFaites ? 'Continuer' : 'Commencer' })));
    var aFaire = carte('À faire maintenant', faire.length ? h('div', { class: 'afaire' }, faire)
      : h('p', { class: 'prochaine-ok', text: figee ? 'Votre fiche est figée : pour tout changement, écrivez-nous dans Mes messages.' : 'Tout est à jour. Vous pouvez encore modifier votre dossier jusqu\'au ' + limite + ' inclus.' }));

    // La carte du dossier : 7 étapes, sur une ligne chacune
    var ligne = function (x) {
      return h('li', null, h('a', { class: 'dossier-ligne' + (x.fait ? ' fait' : x.sans ? ' sans' : ''), href: '#/' + x.page },
        h('span', { class: 'etape-num', 'aria-hidden': 'true', text: x.fait ? '✓' : String(x.num) }),
        h('b', { text: x.titre }),
        h('span', { class: 'dossier-etat', text: x.sans ? 'Non concerné' : x.fait ? 'Terminé' : 'À faire' })));
    };
    var listeDossier = h('ol', { class: 'dossier-liste' }, ess.concat(ryt).map(ligne));

    var ress = guideSections().length;
    return h('div', { class: 'pile' },
      heroFlore(prenom ? 'Bonjour ' + prenom + ', bienvenue à FLORE' : 'Bienvenue à FLORE',
        (e.nom_affiche || '') + (esp ? ' · ' + esp.nom : '') + (e.numero_emplacement ? ' · emplacement ' + e.numero_emplacement : '')),
      encadreMessage(),
      bandeauVerrou(),
      aFaire,
      blocParcours(f, listeDossier),
      carteDates(f, phrase),
      h('p', { class: 'aide-accueil' }, 'Besoin d\'aide ? ',
        h('a', { href: '#/regles', text: 'Questions fréquentes' }), ' · ',
        ress ? h('a', { href: '#/guide', text: 'Le guide exposant' }) : null, ress ? ' · ' : null,
        h('a', { href: '#/demandes', text: 'Écrire à FLORE' })));
  }

  // ================================================================== Mon parcours : où en est la participation, étape par étape
  // Chaque étape se valide toute seule, à partir de ce qui est en base : aucun bouton à cliquer côté exposant.
  function situationDe(f) {
    var e = f.exposant, p = f.parametres, b = bilan(f), D = lesDates(f), S = placeDe(f);
    var figee = !!(f.fiche_figee || f.verrouille);
    var limite = jourLong(p.date_fiche_figee || '2027-03-31', true);
    var suivante = b.etapes.find(function (x) { return !x.fait && !x.sans; });
    var L = [];
    L.push({ cle: 'espace', etat: 'ok', titre: 'Espace exposant ouvert', court: 'Espace ouvert', texte: 'Vous pouvez remplir votre dossier. Ce n\'est pas encore une réservation : ' + (gratuit(f) ? 'c\'est FLORE qui confirme votre place, après avoir relu votre dossier.' : 'c\'est le paiement de l\'emplacement qui confirme votre place.') });
    L.push({ cle: 'dossier', court: 'Dossier', etat: b.etapesFaites >= b.etapesTotal ? 'ok' : 'cours', titre: 'Dossier rempli',
      texte: b.etapesFaites >= b.etapesTotal ? 'Toutes les étapes sont complètes. Vous pouvez encore modifier jusqu\'au ' + limite + ' inclus.'
        : (b.etapesFaites ? b.etapesFaites + ' étape' + (b.etapesFaites > 1 ? 's' : '') + ' complète' + (b.etapesFaites > 1 ? 's' : '') + ' sur ' + b.etapesTotal : 'Aucune étape complète pour l\'instant, sur ' + b.etapesTotal) + '. Vous avez jusqu\'au ' + limite + ' inclus.',
      action: suivante && !figee ? { href: '#/' + suivante.page, texte: 'Continuer : ' + suivante.titre } : null });
    L.push(S === PLACE.confirmee
      ? { cle: 'place', etat: 'ok', court: 'Place', titre: 'Place confirmée', texte: (gratuit(f) ? 'Place confirmée par FLORE' : 'Emplacement réglé') + (e.place_confirmee_le ? ' le ' + dateLongue(e.place_confirmee_le) : '') + '. Votre place est à vous.' }
      : gratuit(f) ? { cle: 'place', etat: 'avenir', court: 'Place', titre: 'Place confirmée', texte: TXT_COCON }
      : e.facture_ticket === 'envoyee'
        ? { cle: 'place', etat: 'cours', court: 'Place', titre: 'Place confirmée', texte: 'Votre facture de ' + prix(p.prix_ticket_ht || 99) + ' HT est arrivée : son paiement confirme votre place.', action: { href: '#/paiements', texte: 'Payer mon emplacement' } }
        : { cle: 'place', etat: 'avenir', court: 'Place', titre: 'Place confirmée', texte: essentielsVus(f) ? TXT_VERIFIE : 'Le paiement de l\'emplacement (' + prix(p.prix_ticket_ht || 99) + ' HT) s\'ouvre à partir du ' + jourLong(p.date_paiement_emplacement || '2027-01-01', true) + ', dès que FLORE a vérifié les points essentiels : ' + TXT_ESSENTIELS + '.' });
    // Premier temps : FLORE annonce la venue de l'exposant (fiche sur le site, post collaboratif)
    L.push(e.fiche_site_active
      ? { cle: 'annonce', court: 'Présence annoncée', etat: 'ok', titre: 'Présence annoncée', texte: 'Votre fiche est en ligne sur flore-festival.fr' + (e.fiche_publique_le ? ' depuis le ' + dateLongue(e.fiche_publique_le) : '') + ' : partagez-la à votre communauté.', lien: { href: lienFiche(e), texte: 'Voir ma fiche' } }
      : { cle: 'annonce', court: 'Présence annoncée', etat: 'avenir', titre: 'Présence annoncée', texte: 'FLORE annonce votre venue : votre fiche sur flore-festival.fr et un post collaboratif sur Instagram et Facebook. Il nous faut pour cela votre nom, votre texte, votre logo et une photo, dans Ma communication.' });
    // Second temps : FLORE vérifie chaque produit, chaque étiquette et chaque réponse
    L.push({ cle: 'verifie', court: 'Dossier vérifié', etat: 'avenir', titre: 'Dossier vérifié par FLORE', texte: 'Avant le ' + limite + ', FLORE vérifie chaque produit, chaque étiquette et vos réponses. S\'il manque quelque chose, nous vous l\'écrivons dans Mes messages.' });
    L.push(figee
      ? { cle: 'fige', court: 'Dossier figé', etat: 'ok', titre: 'Dossier figé', texte: 'Votre fiche est figée depuis le ' + limite + '. Pour tout changement, écrivez-nous dans Mes messages.' }
      : { cle: 'fige', court: 'Dossier figé', etat: 'avenir', titre: 'Dossier figé', texte: 'Le ' + limite + ' au soir, votre fiche passe en lecture seule : c\'est elle qui sert au site et aux étiquettes de votre stand.' });
    // L'emplacement vient après : le plan se fait quand les dossiers ne bougent plus
    L.push(e.numero_emplacement
      ? { cle: 'emplacement', court: 'Emplacement', etat: 'ok', titre: 'Emplacement attribué', texte: 'Emplacement ' + e.numero_emplacement + (ESPACES[e.espace] ? ', ' + ESPACES[e.espace].nom : '') + '.' }
      : { cle: 'emplacement', court: 'Emplacement', etat: 'avenir', titre: 'Emplacement attribué', texte: 'Une fois les dossiers figés, nous plaçons chaque stand. Votre numéro apparaîtra ici, avec le plan du parking pour décharger et recharger.' });
    L.push({ cle: 'jourj', court: 'Jour J', etat: 'avenir', titre: 'Le jour J', texte: 'Montage le samedi dès 7 h, ou la veille, le vendredi 16 avril de 14h à 18h. Tout est prêt à 9 h : le comité FLORE passe sur les stands de 9 h à 11 h, ouverture au public à 11 h.' });
    return L;
  }
  var ETAT_SIT = { ok: { mot: 'Validé', signe: '✓' }, cours: { mot: 'En cours', signe: '' }, avenir: { mot: 'À venir', signe: '' } };
  // Mon parcours, dans l'accueil : 8 étapes en colonne ; l'étape Dossier montre ses 7 parties
  function blocParcours(f, listeDossier) {
    var L = situationDe(f);
    var faits = L.filter(function (x) { return x.etat === 'ok'; }).length;
    return h('section', { class: 'carte parcours', id: 'parcours', 'aria-labelledby': 't-parcours' },
      h('div', { class: 'parcours-tete' }, h('h2', { id: 't-parcours', text: 'Mon parcours' }),
        h('span', { class: 'discret', text: faits + ' étape' + (faits > 1 ? 's' : '') + ' validée' + (faits > 1 ? 's' : '') + ' sur ' + L.length + ' · tout se met à jour tout seul' })),
      h('ol', { class: 'situation' }, L.map(function (x) {
        var E = ETAT_SIT[x.etat];
        return h('li', { class: 'situation-etape situation-' + x.etat },
          h('span', { class: 'situation-rond', 'aria-hidden': 'true', text: E.signe }),
          h('div', { class: 'situation-corps' },
            h('div', { class: 'situation-tete' }, h('h3', { text: x.titre }), h('span', { class: 'situation-etat', text: (E.signe ? E.signe + ' ' : '') + E.mot })),
            h('p', { text: x.texte }),
            x.cle === 'dossier' && listeDossier ? listeDossier : null,
            x.action && x.cle !== 'dossier' ? h('a', { class: 'bouton bouton-principal', href: x.action.href, text: x.action.texte }) : null,
            x.lien ? h('a', { class: 'bouton bouton-secondaire', href: x.lien.href, target: '_blank', rel: 'noopener', text: x.lien.texte }) : null));
      })));
  }

  // Kit de communication : ce qui sert à annoncer sa venue, à télécharger directement (dossier, logo, code promo),
  // avec les règles du logo montrées en images. L'affiche personnalisée arrivera ici (modèle fourni par FLORE).
  function ligneKit(ico, titre, texte, actions, apercu) {
    return h('section', { class: 'kit-ligne' },
      apercu || icoSpan('kit-ico', ico, 26),
      h('div', { class: 'kit-txt' }, h('h2', { text: titre }), h('p', { text: texte })),
      h('div', { class: 'kit-actions' }, actions));
  }
  function icoSpan(cls, d, t) { var sp = h('span', { class: cls, 'aria-hidden': 'true' }); sp.innerHTML = svgIco(d, t); return sp; }
  function regleLogo(ok, cls, legende, contenu) {
    return h('figure', { class: 'kit-regle ' + (ok ? 'oui' : 'non') },
      h('div', { class: 'kit-regle-fond ' + cls }, contenu || h('img', { src: RACINE + 'assets/logo-flore-noir.png', alt: '' })),
      h('figcaption', null, icoSpan('kit-regle-marque', ok ? 'M5 12l5 5 9-10' : 'M6 6l12 12M18 6L6 18', 14), legende));
  }
  // Affiche personnalisée (brief du 20/12/2026). Le fond est l'« Affiche officielle 2027 · A4 exposant » de la Médiathèque,
  // tenue à jour dans le Dashboard (écran Affiche officielle) : partenaires déjà posés, bas libre sur un bleu uni.
  // L'espace ne dessine que cette bande : logo de l'exposant, son nom, son emplacement, son code promo, le QR de la billetterie.
  // Tant que ce fichier n'est pas dans la Médiathèque, la ligne reste « Bientôt ». Tout se compose dans le navigateur.
  var AFF_W = 2480, AFF_H = 3508, AFF_BANDEAU = 0.85, AFF_BLEU = '#0F6395', AFF_LIME = '#DAEF52';
  function estAfficheExposant(x) { return !!x && x.categorie === 'affiche' && /a4\s*exposant/i.test(x.titre || ''); }
  var MEDIA_EXPO = null;
  function listeMediaExposant() {
    var M = window.FLORE_MEDIA;
    if (!M) return Promise.resolve(null);
    return MEDIA_EXPO || (MEDIA_EXPO = api.demo ? Promise.resolve(M.demo('exposant')) : M.charger('exposant', api.rpc));
  }
  // Adresse du fond : lien signé de 10 minutes sur le stockage privé de la Médiathèque (ou lien https si c'est un lien)
  async function sourceAffiche() {
    if (api.demo) return RACINE + 'assets/affiche/a4-exposant-essai.jpg'; // essai local, ignoré par git : en ligne, la démo reste « Bientôt »
    var el = ((await listeMediaExposant()) || []).filter(function (x) { return x.statut === 'pret' && estAfficheExposant(x); })[0];
    if (!el) return null;
    if (el.url) return el.url;
    if (!el.fichier) return null;
    var c = typeof api.client === 'function' ? api.client() : api.client;
    var r = await c.storage.from('mediatheque').createSignedUrl(el.fichier, 600);
    return (r && r.data && r.data.signedUrl) || null;
  }
  function ajusterTexte(x, texte, poids, taille, largeur) {
    do { x.font = poids + ' ' + taille + 'px Telegraf, sans-serif'; taille -= 2; } while (x.measureText(texte).width > largeur && taille > 30);
  }
  function rectArrondi(x, gx, gy, w, hh, r) {
    x.beginPath(); x.moveTo(gx + r, gy);
    x.arcTo(gx + w, gy, gx + w, gy + hh, r); x.arcTo(gx + w, gy + hh, gx, gy + hh, r);
    x.arcTo(gx, gy + hh, gx, gy, r); x.arcTo(gx, gy, gx + w, gy, r); x.closePath();
  }
  function poserImage(x, img, cx, cy, w, hh) {
    var r = Math.min(w / img.width, hh / img.height);
    x.drawImage(img, cx - img.width * r / 2, cy - img.height * r / 2, img.width * r, img.height * r);
  }
  // Haut de la bande claire du bas, mesuré sur le fichier : couleur moyenne de chaque ligne (le grain s'annule), comparée
  // à celle du bas ; la bande commence là où la moyenne change franchement (10 lignes de suite). Marge de sécurité de 12 px.
  // Mesure impossible ou bande hors de 8 à 25 % de la hauteur : AFF_BANDEAU.
  function hautBande(x) {
    var defaut = Math.round(AFF_H * AFF_BANDEAU);
    try {
      var y1 = Math.round(AFF_H * 0.72), hz = AFF_H - y1, d = x.getImageData(0, y1, AFF_W, hz).data, moy = [];
      for (var r = 0; r < hz; r++) {
        var s0 = 0, s1 = 0, s2 = 0, n = 0;
        for (var px = 60; px < AFF_W - 60; px += 6) { var k = (r * AFF_W + px) * 4; s0 += d[k]; s1 += d[k + 1]; s2 += d[k + 2]; n++; }
        moy.push([s0 / n, s1 / n, s2 / n]);
      }
      var ref = [0, 0, 0], nr = 0;
      for (var b = hz - 120; b < hz - 40; b++) { ref[0] += moy[b][0]; ref[1] += moy[b][1]; ref[2] += moy[b][2]; nr++; }
      ref = ref.map(function (v) { return v / nr; });
      var ecart = function (m) { return Math.max(Math.abs(m[0] - ref[0]), Math.abs(m[1] - ref[1]), Math.abs(m[2] - ref[2])); };
      var suite = 0;
      for (var y = hz - 41; y >= 0; y--) {
        if (ecart(moy[y]) > 14) { if (++suite >= 10) { var haut = y1 + y + suite + 12; return (haut > AFF_H * 0.92 || haut < AFF_H * 0.75) ? defaut : haut; } }
        else suite = 0;
      }
      return defaut;
    } catch (err) { return defaut; }
  }
  async function dessinerAffiche(fond, e, logoUrl) {
    await chargerPolicesKit();
    var c = document.createElement('canvas'); c.width = AFF_W; c.height = AFF_H;
    var x = c.getContext('2d');
    x.drawImage(fond, 0, 0, AFF_W, AFF_H);
    // Marges calées sur l'affiche : à gauche, le cadre de flore-festival.fr (7 %) ; à droite, les pastilles partenaires (8,2 %)
    var y0 = hautBande(x), hb = AFF_H - y0, m = Math.round(AFF_W * 0.07), md = Math.round(AFF_W * 0.082), pad = Math.max(60, Math.round(hb * 0.13));
    var s = Math.min(hb - 2 * pad, 380), yc = y0 + hb / 2, gauche = m, R = 28;
    // Logo de l'exposant dans une case blanche arrondie, à gauche
    if (logoUrl) {
      try {
        var img = await chargerImage(logoUrl);
        x.fillStyle = '#FFFFFF'; rectArrondi(x, m, yc - s / 2, s, s, R); x.fill();
        poserImage(x, img, m + s / 2, yc, s * 0.8, s * 0.8);
        gauche = m + s + 70;
      } catch (err) { /* logo indisponible : le texte prend la place */ }
    }
    // QR code personnel de l'exposant dans une case blanche, à droite, avec « Vos billets » dessous
    var qx = AFF_W - md - s, ql = 46, qmarge = 12, qt = s - 2 * qmarge - ql;
    x.fillStyle = '#FFFFFF'; rectArrondi(x, qx, yc - s / 2, s, s, R); x.fill();
    window.FLORE_QR.dessiner(x, lienQrExposant(e.code_promo), qx + (s - qt) / 2, yc - s / 2 + qmarge, qt, AFF_BLEU, '#FFFFFF');
    x.fillStyle = AFF_BLEU; x.font = '800 38px Telegraf, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'alphabetic';
    x.fillText('Vos billets', qx + s / 2, yc + s / 2 - qmarge + 2); x.textAlign = 'left';
    // Texte au centre : où nous trouver, le nom, le code promo (tailles réduites si la bande est basse)
    var largeur = qx - 70 - gauche, code = String(e.code_promo || '').trim(), note = String(e.code_promo_note || '').trim();
    var base = 44 + 18 + 96 + 26 + 36 + 12 + 92, k = Math.min(1, (hb - 2 * pad) / base);
    var T = function (v) { return Math.round(v * k); }, y = yc - T(base) / 2;
    var ou = 'Retrouvez-nous à FLORE' + (e.numero_emplacement ? ', emplacement ' + e.numero_emplacement : '');
    x.textBaseline = 'top'; x.fillStyle = '#FFFFFF';
    ajusterTexte(x, ou, '400', T(44), largeur); x.fillText(ou, gauche, y); y += T(44 + 18);
    var nom = e.nom_affiche || 'Votre stand';
    ajusterTexte(x, nom, '800', T(96), largeur); x.fillText(nom, gauche, y); y += T(96 + 26);
    x.fillStyle = AFF_LIME; x.font = '400 ' + T(36) + 'px Telegraf, sans-serif'; x.fillText('Code promo billetterie', gauche, y); y += T(36 + 12);
    {
      ajusterTexte(x, code, '800', T(60), largeur - 120);
      var cw = x.measureText(code).width + T(64), ch = T(92);
      x.fillStyle = AFF_LIME; rectArrondi(x, gauche, y, cw, ch, T(18)); x.fill();
      x.fillStyle = AFF_BLEU; x.textBaseline = 'middle'; x.fillText(code, gauche + T(32), y + ch / 2 + 3);
      if (note && cw + 30 < largeur) {
        x.fillStyle = '#FFFFFF'; ajusterTexte(x, note, '400', T(40), largeur - cw - 30); x.fillText(note, gauche + cw + 30, y + ch / 2 + 2);
      }
      x.textBaseline = 'top';
    }
    return c;
  }
  // QR code personnel : la billetterie Weezevent avec le marqueur o=expo-<code>, pour compter les billets venus de chaque
  // affiche (provenance_ventes.py). Il existe dès que FLORE a créé le code dans Weezevent et coché « Créé » au Dashboard :
  // la base ne montre le code à l'exposant qu'à ce moment-là. Sans code, pas d'affiche (jamais de QR générique).
  function lienQrExposant(code) {
    return 'https://widget.weezevent.com/ticket/E2235763/?code=15099&locale=fr-FR&o=expo-' + encodeURIComponent(String(code || '').trim().toLowerCase());
  }
  function ligneAffiche() {
    var ligne = ligneKit('M4 3h16v18H4zM8 7h8M8 11h8M8 15h5', 'Votre affiche personnalisée', 'Bientôt ici : l\'affiche FLORE avec votre logo, votre code promo et votre QR code, prête à imprimer pour votre boutique. Rien à faire de votre côté.', [h('span', { class: 'pastille pastille-neutre', text: 'Bientôt' })]);
    if (!String(etat.fiche.exposant.code_promo || '').trim()) return ligne;
    sourceAffiche().then(function (src) { if (!src) throw new Error('affiche absente'); return chargerImage(src); }).then(async function (fond) {
      var e = etat.fiche.exposant, logo = fichiersDe('logo')[0], lu = null;
      if (logo) { try { lu = await api.urlSignee(logo.chemin); } catch (err) { lu = null; } }
      var cv = await dessinerAffiche(fond, e, lu);
      cv.toBlob(function (blob) {
        if (!blob) return;
        var url = URL.createObjectURL(blob), nom = 'affiche-flore-' + (slugPublic(e.nom_affiche) || 'exposant') + '.jpg';
        var imprimer = function () {
          var w = window.open('', '_blank'); if (!w) { toast('Autorisez les fenêtres pour imprimer.'); return; }
          w.document.write('<!DOCTYPE html><title>Affiche FLORE</title><style>@page{size:A4;margin:0}html,body{margin:0}img{display:block;width:210mm;height:297mm}</style><img src="' + url + '" onload="setTimeout(function(){print()},300)">');
          w.document.close();
        };
        var nouv = ligneKit(null, 'Votre affiche personnalisée', 'L\'affiche FLORE avec votre logo, votre nom, votre code promo et votre QR code vers la billetterie. Format A4, à imprimer pour votre boutique, votre vitrine ou vos proches.', [
          h('a', { class: 'bouton bouton-principal', href: url, download: nom, text: 'Télécharger (A4)' }),
          h('button', { type: 'button', class: 'bouton bouton-secondaire', text: 'Imprimer', onclick: imprimer })],
          h('a', { class: 'kit-apercu-affiche', href: url, target: '_blank', rel: 'noopener', title: 'Voir en grand' }, h('img', { src: url, alt: 'Votre affiche personnalisée' })));
        nouv.classList.add('kit-ligne-affiche');
        if (ligne.parentNode) ligne.parentNode.replaceChild(nouv, ligne);
      }, 'image/jpeg', 0.92);
    }).catch(function () { /* fichier pas encore dans la Médiathèque : « Bientôt » reste */ });
    return ligne;
  }
  // Médiathèque FLORE (rangée dans le Dashboard) : remplace le dossier et les logos ci-dessous dès que la base répond.
  // Migration absente ou lecture impossible : les deux lignes d'avant restent, sans erreur.
  function zoneMediatheque(repli) {
    var zone = h('div', { class: 'pile kit-mediatheque' }, repli);
    var M = window.FLORE_MEDIA;
    if (!M) return zone;
    listeMediaExposant().then(function (L) {
      // Le fond de l'affiche personnalisée sert à la ligne « Votre affiche personnalisée », pas à la liste
      L = (L || []).filter(function (x) { return !estAfficheExposant(x); });
      if (!L.some(function (x) { return x.statut === 'pret'; })) return;
      zone.innerHTML = M.html(L, { vide: 'Les premiers fichiers arrivent ici très bientôt.' });
      M.brancher(zone, api.demo ? null : api.client);
    });
    return zone;
  }
  function pageKit() {
    var pdf = '/presentation/FLORE_2027_Presentation.pdf';
    return h('div', { class: 'pile kit' },
      heroFlore('Kit de communication', 'Tout pour annoncer votre venue à FLORE : à télécharger, imprimer et partager.'),
      zoneMediatheque([ligneKit(null, 'Dossier de présentation', 'Le festival en quelques pages, toujours à jour. À montrer à vos clients et partenaires.',
        [h('a', { class: 'bouton bouton-principal', href: pdf, download: 'FLORE-2027-dossier-de-presentation.pdf', target: '_blank', rel: 'noopener', text: 'Télécharger le PDF' }),
         h('a', { class: 'bouton bouton-secondaire', href: '/presentation/', target: '_blank', rel: 'noopener', text: 'Voir en ligne' })],
        h('img', { class: 'kit-apercu', src: '/presentation/pages/page-01.jpg', alt: '', loading: 'lazy' })),
      ligneKit(null, 'Logo FLORE', 'Noir sur fond clair, blanc sur fond foncé. Format PNG transparent.',
        [h('a', { class: 'bouton bouton-principal', href: RACINE + 'assets/logo-flore-noir.png', download: 'FLORE-logo-noir.png', text: 'Logo noir' }),
         h('a', { class: 'bouton bouton-secondaire', href: RACINE + 'assets/logo-flore-blanc.png', download: 'FLORE-logo-blanc.png', text: 'Logo blanc' })],
        h('div', { class: 'kit-apercu kit-apercu-logos' }, h('span', { class: 'clair' }, h('img', { src: RACINE + 'assets/logo-flore-noir.png', alt: '' })), h('span', { class: 'fonce' }, h('img', { src: RACINE + 'assets/logo-flore-blanc.png', alt: '' }))))]),
      h('section', { class: 'carte kit-regles' },
        h('h2', { text: 'Le logo FLORE : ce qui est permis, ce qui ne l\'est pas' }),
        h('div', { class: 'kit-regles-grille' },
          regleLogo(true, 'clair', 'Tel quel, sur un fond clair et calme'),
          regleLogo(true, 'fonce', 'En blanc sur un fond foncé', h('img', { src: RACINE + 'assets/logo-flore-blanc.png', alt: '' })),
          regleLogo(false, 'clair', 'Réécrit dans une autre police', h('span', { class: 'kit-faux-texte', text: 'FLORE' })),
          regleLogo(false, 'clair etire', 'Étiré ou écrasé'),
          regleLogo(false, 'clair penche', 'Penché ou tourné'),
          regleLogo(false, 'clair recolore', 'Recoloré'),
          regleLogo(false, 'charge', 'Sur un fond chargé, illisible'),
          regleLogo(false, 'clair coupe', 'Coupé, avec un effet ou une ombre')),
        h('p', { class: 'discret', text: 'Gardez de l\'espace autour du logo, et ne l\'utilisez que pour annoncer votre présence à FLORE.' })),
      carteCodePromo(),
      ligneAffiche());
  }


  // ================================================================== Message d'accueil (première arrivée, puis « Comment ça marche »)
  function cleBienvenue() { return 'flore-bienvenue-vue-' + etat.fiche.exposant.id; }
  function bienvenueVue() { try { return !!localStorage.getItem(cleBienvenue()); } catch (e) { return true; } }
  function marquerBienvenue() { try { localStorage.setItem(cleBienvenue(), String(Date.now())); } catch (e) { /* rien */ } }

  // Première arrivée : d'abord « vous en êtes », puis ce qui va se passer, en trois temps simples.
  // Les règles sont présentées comme la promesse faite au public ; les conditions de réservation restent lisibles, repliées.
  function pageBienvenue() {
    var f = etat.fiche, p = f.parametres, e = f.exposant;
    if (!etat.apercu) marquerBienvenue();
    var limite = jourLong(p.date_fiche_figee || '2027-03-31', true);
    var bloc = function (n, titre, corps) {
      return h('li', { class: 'bienvenue-etape' }, h('span', { class: 'etape-num', 'aria-hidden': 'true', text: String(n) }),
        h('div', { class: 'pile', style: 'gap:6px' }, h('h2', { text: titre }), corps));
    };
    return h('div', { class: 'pile bienvenue' },
      heroFlore('Bienvenue parmi les exposants de FLORE', 'Merci de faire vivre la première édition du premier festival sans gluten et sans lactose.'),
      h('ol', { class: 'bienvenue-etapes' },
        bloc(1, 'Présentez-vous et présentez vos produits',
          h('p', { text: 'Votre profil, votre stand, vos produits, vos photos. Tout s\'enregistre au fur et à mesure, dans l\'ordre que vous voulez : rien à envoyer, et vous avez jusqu\'au ' + limite + ' inclus.' + (gratuit(f) ? '' : ' Commencez par les points essentiels : ce sont eux qui ouvrent votre paiement.') })),
        gratuit(f) ? bloc(2, 'Votre place est offerte', h('p', { text: TXT_COCON })) :
        bloc(2, 'Réglez votre emplacement à partir du ' + jourLong(p.date_paiement_emplacement || '2027-01-01', true),
          h('p', { text: prix(p.prix_ticket_ht || 99) + ' HT, en ligne, depuis Mes paiements. Le paiement s\'ouvre dès que FLORE a vérifié les points essentiels : ' + TXT_ESSENTIELS + '. C\'est ce paiement qui confirme votre place. Votre facture acquittée arrive ici le jour même ou le lendemain.' })),
        bloc(3, 'FLORE relit, puis vous met en avant',
          h('p', { text: 'Votre fiche sur le site, le post collaboratif sur Instagram et Facebook, et le QR code de vos produits sur votre stand le jour J.' }))),
      carte('La promesse faite au public', h('div', { class: 'pile', style: 'gap:8px' },
        h('p', { text: 'Le public vient à FLORE parce qu\'il peut faire confiance à chaque stand. C\'est pour cela que chaque exposant s\'engage sur :' }),
        h('ul', { class: 'bienvenue-regles' },
          h('li', { text: 'tout sans gluten, et aussi sans lactose au Jardin des Saveurs et pour tout ce qui est déballé ou goûté ;' }),
          h('li', { text: 'la méthode contre la contamination croisée ;' }),
          h('li', { text: 'la chaîne du froid, respectée du début à la fin ;' }),
          h('li', { text: 'la sécurité, sur son stand comme dans le hall.' })),
        h('details', { class: 'repli' }, h('summary', { text: 'Conditions de réservation' }),
          gratuit(f) ? h('p', { class: 'discret', text: 'Vous signez les CGV et la charte en ligne, dans Mes engagements. Elles évoluent jusqu\'au festival : chaque nouvelle version se signe à nouveau. ' + TXT_COCON }) :
          h('p', { class: 'discret', text: 'Vous signez les CGV et la charte en ligne, dans Mes engagements. Elles évoluent jusqu\'au festival : chaque nouvelle version se signe à nouveau. FLORE vérifie les points essentiels de votre dossier, puis ouvre le paiement. Le paiement de l\'emplacement confirme votre place. Juste avant de payer, vous cochez « J\'ai lu le résumé des règles et mon offre les respecte » : vous payez en connaissance de cause, et une fausse déclaration ne donne lieu à aucun remboursement. Si votre dossier ne respecte pas la charte FLORE au ' + jourLong(p.date_fiche_figee || '2027-03-31') + ' (produits, documents), FLORE peut refuser votre stand : tout vous est alors remboursé. En cas d\'annulation pour force majeure, vous choisissez : le remboursement de l\'emplacement ou le report en 2028 ; les options sont remboursées dans la limite de ce qu\'Ainterexpo rembourse.' })))),
      h('div', { class: 'actions' },
        h('a', { class: 'bouton bouton-principal', href: '#/coordonnees', text: 'Commencer par mon profil' }),
        h('a', { class: 'bouton bouton-secondaire', href: '#/accueil', text: 'Voir mon accueil' })));
  }

  // ================================================================== Guide exposant (sections publiées, lisibles dans l'espace)
  function guideSections() {
    var esp = etat.fiche && etat.fiche.exposant.espace;
    return (etat.guide || []).filter(function (g) { return !g.espaces || !g.espaces.length || g.espaces.indexOf(esp) >= 0; });
  }
  // Lien discret vers une section du guide, seulement si elle est publiée
  function lienGuide(ancre, texte) {
    var g = guideSections().find(function (x) { return x.ancre === ancre; });
    return g ? h('a', { class: 'lien-guide', href: '#/guide/' + ancre, text: texte || 'Voir le guide' }) : null;
  }
  // Pictogrammes au trait (24 × 24), un par section du guide et par tuile des infos pratiques
  var PICTO = {
    'bienvenue': 'M5 21V4M5 4h11l-2 4 2 4H5',
    'construire-votre-offre': 'M9 4h6v3H9zM7 5H5v16h14V5h-2M8 12h8M8 16h5',
    'sans-gluten': 'M12 21V10M12 10c-2.2-.8-3.4-2.6-3.4-5 2 .3 3.4 1.8 3.4 3.8M12 10c2.2-.8 3.4-2.6 3.4-5-2 .3-3.4 1.8-3.4 3.8M12 15c-2.2-.8-3.4-2.6-3.4-5M12 15c2.2-.8 3.4-2.6 3.4-5M4 4l16 16',
    'sans-lactose': 'M9.5 3h5M10 3v3.5L7 10v11h10V10l-3-3.5V3M7 14h10M4 4l16 16',
    'contamination-croisee': 'M4 7h13l-3-3M20 17H7l3 3',
    'froid-et-hygiene': 'M10 13.6V5a2 2 0 1 1 4 0v8.6a4 4 0 1 1-4 0zM12 9v7',
    'allergenes-et-affichage': 'M3 12 12 3h8v8l-9 9zM16 8h.01',
    'votre-stand': 'M3 10l2-5h14l2 5M3 10h18M5 10v10h14V10M10 20v-5h4v5',
    'bien-vendre': 'M17 6.5a7 7 0 1 0 0 11M5 10h9M5 14h9',
    'degustation': 'M8 3v7a2 2 0 0 1-2 2v9M8 3c0 0 3 0 3 4s-3 5-3 5M16 3v18M16 3c2 0 3 2 3 5s-3 3-3 3',
    'jour-j-et-apres': 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
    caisse: 'M3 7h18v12H3zM3 11h18M7 15h3', diable: 'M6 3v15h13M7 20.5a2 2 0 1 0 .01 0M17 20.5a2 2 0 1 0 .01 0M9 6h8v9H9z', nappe: 'M3 6h18l-2 14H5zM3 6l3 5h12l3-5', ardoise: 'M4 5h16v11H4zM8 20l2-4M16 20l-2-4M8 9h6M8 12h4',
    pince: 'M6 3l6 11M18 3l-6 11M12 14v7M9 21h6', froid: 'M10 13.6V5a2 2 0 1 1 4 0v8.6a4 4 0 1 1-4 0zM12 9v7', rallonge: 'M7 4v5M11 4v5M5 9h8v3a4 4 0 0 1-8 0zM9 16v2a3 3 0 0 0 6 0v-6h4',
    extincteur: 'M9 8h6v13H9zM12 8V5M12 5h4l2-2M10 5h2', poubelle: 'M5 7h14M9 7V4h6v3M7 7l1 14h8l1-14M10 11v6M14 11v6',
    vehicule: 'M3 16V8h11v8M14 11h4l3 3v2h-7M6 19a2 2 0 1 0 0-.01M17 19a2 2 0 1 0 0-.01', colis: 'M4 8l8-4 8 4v9l-8 4-8-4zM4 8l8 4 8-4M12 12v9',
    scotch: 'M12 12m-7 0a7 7 0 1 0 14 0 7 7 0 1 0-14 0M12 12m-2.5 0a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0M19 12h3', feu: 'M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-3 2-4 2-7 2 1 3 2 3 4',
    musique: 'M9 18V5l11-2v13M6 18m-3 0a3 3 0 1 0 6 0 3 3 0 1 0-6 0M17 16m-3 0a3 3 0 1 0 6 0 3 3 0 1 0-6 0', cigarette: 'M3 14h14v4H3zM17 14h4v4h-4M18 10c0-2-2-2-2-4M21 10c0-2-2-2-2-4',
    boisson: 'M7 3h10l-1.5 17h-7zM7.5 8h9', horloge: 'M12 12m-9 0a9 9 0 1 0 18 0 9 9 0 1 0-18 0M12 7v5l3 2', lieu: 'M12 21s-7-6-7-12a7 7 0 0 1 14 0c0 6-7 12-7 12zM12 9m-2.5 0a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0'
  };
  // Icônes du menu pour les onglets sans numéro (même trait que les pictos)
  var ICO_MENU = {
    accueil: 'M3 11l9-7 9 7M5 9.5V20h5v-6h4v6h5V9.5',
    demandes: 'M4 5h16v11H9l-5 4z',
    regles: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7M12 17h.01',
    guide: 'M4 5a2 2 0 0 1 2-2h13v15H6a2 2 0 0 0-2 2zM4 20a2 2 0 0 0 2 2h13v-4M8 7h7',
    infos: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v6M12 7.5h.01',
    kit: 'M4 4h16v12H4zM8 20h8M12 16v4M8 8h8M8 12h5',
    chiffres: 'M3 20h18M6 20v-7M11 20V5M16 20v-10M21 20v-4',
    paiements: 'M3 6h18v12H3zM3 10h18M7 15h4'
  };
  // Titres de section : une icône choisie d'après le titre, pour repérer chaque bloc d'un coup d'œil
  var ICO_TITRE = [
    [/équipe|personnes/i, 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20c0-3 2.7-5 6-5s6 2 6 5M16 5a3 3 0 0 1 0 6M18 15c1.8.6 3 2.4 3 5'],
    [/véhicule|food truck/i, PICTO.vehicule],
    [/électricité/i, 'M13 3 5 14h6l-1 7 8-11h-6z'],
    [/froid/i, PICTO.froid],
    [/cuisson|sécurité/i, PICTO.extincteur],
    [/contamination/i, PICTO['contamination-croisee']],
    [/créneau|montage|dates|jour j/i, PICTO.horloge],
    [/matériel|kit/i, PICTO.colis],
    [/fabriquez/i, 'M3 11l9-7 9 7M5 9.5V20h14V9.5'],
    [/produit|étiquette/i, PICTO['allergenes-et-affichage']],
    [/photo/i, 'M4 8h3l2-3h6l2 3h3v11H4zM12 17a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z'],
    [/factur|paiement/i, PICTO.caisse],
    [/emplacement|place/i, PICTO.lieu],
    [/option/i, PICTO['votre-stand']],
    [/lien/i, 'M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1'],
    [/souhait|promesse/i, 'M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10z'],
    [/contact|question|demande|message/i, 'M4 5h16v11H9l-5 4z'],
    [/à faire/i, 'M5 12l5 5L20 7'],
    [/parcours/i, PICTO.bienvenue],
    [/règle/i, 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v6M12 7.5h.01'],
    [/donnée|image|autorisation|document|condition|déclaration|charte|engagement/i, 'M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6'],
    [/vente|dégustation/i, 'M5 8h14l1 12H4zM9 8V6a3 3 0 0 1 6 0v2'],
    [/espace/i, PICTO['votre-stand']]
  ];
  function decorerTitres(racine) {
    racine.querySelectorAll('.carte > h2:first-child').forEach(function (t) {
      if (t.querySelector('.titre-ico')) return;
      var txt = t.textContent || '', d = null;
      for (var i = 0; i < ICO_TITRE.length; i++) if (ICO_TITRE[i][0].test(txt)) { d = ICO_TITRE[i][1]; break; }
      if (!d) return;
      var sp = document.createElement('span');
      sp.className = 'titre-ico'; sp.setAttribute('aria-hidden', 'true');
      sp.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="' + d + '"/></svg>';
      t.insertBefore(sp, t.firstChild);
    });
  }
  function icoMenu(id) {
    var sp = h('span', { class: 'lat-ico', 'aria-hidden': 'true' });
    sp.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="' + (ICO_MENU[id] || ICO_MENU.infos) + '"/></svg>';
    return sp;
  }
  function picto(cle, taille) {
    var sp = h('span', { class: 'picto', 'aria-hidden': 'true' });
    sp.innerHTML = '<svg viewBox="0 0 24 24" width="' + (taille || 28) + '" height="' + (taille || 28) + '" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="' + (PICTO[cle] || PICTO['bienvenue']) + '"/></svg>';
    return sp;
  }
  // Guide : le texte (markdown) devient une page visuelle, sans rien réécrire. L'introduction en « L'essentiel »,
  // chaque sous-partie en carte à en-tête sombre et icône, les listes « **Terme** : explication » en tuiles,
  // les interdits avec une croix, le reste avec une coche, les citations en « À retenir », et un sommaire en pastilles.
  var ICO_GUIDE = [
    [/réglement|loi|règle|norme/i, 'M12 3v18M5 7h14M5 7l-2.5 6a3 3 0 0 0 5 0zM19 7l-2.5 6a3 3 0 0 0 5 0zM8 21h8'],
    [/cache|où|repérer|trouver/i, 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4'],
    [/frit|cuisson|cuire|chaud|feu/i, 'M12 3c1 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-2.5 1.5-4 2.5-5.5.5 1.5 1.5 2.5 2.5 2.5 0-2.5-1-4.5 0-7z'],
    [/froid|frigo|températ|conserv/i, 'M10 13.6V5a2 2 0 1 1 4 0v8.6a4 4 0 1 1-4 0zM12 9v7'],
    [/matériel|ustensile|outil/i, 'M14 4l6 6-9 9H5v-6zM12 6l6 6'],
    [/preuve|document|étiquet|certif|analyse/i, 'M7 3h7l5 5v13H7zM14 3v5h5M9.5 14.5l2 2 3.5-4'],
    [/affich|ardoise|logo|épi/i, 'M4 5h16v11H4zM8 20h8M12 16v4'],
    [/stand|install|montage|démont/i, 'M3 10l2-6h14l2 6M3 10h18M5 10v10h14V10'],
    [/vend|prix|client|caisse/i, 'M3 6h18v12H3zM3 10h18M7 15h4'],
    [/dégust|goût/i, 'M7 3v8a3 3 0 0 0 6 0V3M10 3v18M17 3c-1.5 2-2 4-2 7h3v11'],
    [/contamin|croisé|séparer/i, 'M8 12a5 5 0 1 0 0-.01M16 12a5 5 0 1 0 0-.01'],
    [/jour j|horaire|heure|planning/i, 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2'],
    [/avoine|blé|céréale|gluten/i, 'M12 21V8M12 8c-3 0-4-3-4-5 2 0 4 1 4 5zM12 8c3 0 4-3 4-5-2 0-4 1-4 5zM12 13c-3 0-4-3-4-5 2 0 4 1 4 5zM12 13c3 0 4-3 4-5-2 0-4 1-4 5z'],
    [/lait|lactose/i, 'M9 3h6v4l2 3v11H7V10l2-3z']
  ];
  var ICO_DEFAUT_GUIDE = 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9 12l2 2 4-4';
  var NEGATIF = /\b(jamais|interdit|interdite|ne suffit pas|n'est pas|ne le présentez|aucun|aucune|pas de|ne servez pas|on ne sert pas)\b/i;
  function svgIco(d, taille) { return '<svg viewBox="0 0 24 24" width="' + (taille || 20) + '" height="' + (taille || 20) + '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + d + '"/></svg>'; }
  function enrichirGuide(corps) {
    var enfants = Array.prototype.slice.call(corps.childNodes), intro = [], parties = [], cour = null;
    enfants.forEach(function (n) {
      if (n.nodeType === 1 && /^H[23]$/.test(n.tagName)) { cour = { titre: n.textContent, noeuds: [] }; parties.push(cour); return; }
      if (n.nodeType === 3 && !n.textContent.trim()) return;
      (cour ? cour.noeuds : intro).push(n);
    });
    corps.innerHTML = '';
    if (intro.length) {
      var ess = document.createElement('section'); ess.className = 'gv-essentiel';
      ess.innerHTML = '<span class="gv-essentiel-tag">L\'essentiel</span>';
      intro.forEach(function (n) { ess.appendChild(n); }); corps.appendChild(ess);
    }
    if (parties.length > 1) {
      var som = document.createElement('nav'); som.className = 'gv-sommaire'; som.setAttribute('aria-label', 'Dans cette fiche');
      parties.forEach(function (p, k) {
        var a = document.createElement('a'); a.href = '#'; a.textContent = p.titre;
        a.addEventListener('click', function (ev) { ev.preventDefault(); var c = document.getElementById('gv-' + k); if (c) c.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
        som.appendChild(a);
      });
      corps.appendChild(som);
    }
    parties.forEach(function (p, k) {
      var d = ICO_DEFAUT_GUIDE; for (var i = 0; i < ICO_GUIDE.length; i++) if (ICO_GUIDE[i][0].test(p.titre)) { d = ICO_GUIDE[i][1]; break; }
      var c = document.createElement('section'); c.className = 'gv-carte'; c.id = 'gv-' + k;
      c.innerHTML = '<h2 class="gv-tete"><span class="gv-num">' + (k + 1) + '</span>' + svgIco(d, 20) + '<span></span></h2>';
      c.querySelector('h2 span:last-child').textContent = p.titre;
      var corpsC = document.createElement('div'); corpsC.className = 'gv-corps';
      p.noeuds.forEach(function (n) {
        if (n.nodeType === 1 && (n.tagName === 'UL' || n.tagName === 'OL')) {
          var lis = Array.prototype.slice.call(n.children);
          var termes = lis.every(function (li) { var f = li.firstElementChild; return f && f.tagName === 'STRONG' && li.textContent.trim().indexOf(f.textContent.trim()) === 0; });
          n.classList.add(termes ? 'gv-tuiles' : 'gv-liste');
          lis.forEach(function (li) {
            var neg = NEGATIF.test(li.textContent);
            li.classList.add(neg ? 'gv-non' : 'gv-oui');
            if (termes) {
              var f = li.firstElementChild, t = document.createElement('b'); t.className = 'gv-terme'; t.textContent = f.textContent.replace(/[\s\u00a0]*:[\s\u00a0]*$/, '');
              f.remove(); var reste = li.innerHTML.replace(/^(\s|&nbsp;|\u00a0)*:(\s|&nbsp;|\u00a0)*/, ''); li.innerHTML = ''; li.appendChild(t);
              var dd = document.createElement('span'); dd.innerHTML = reste; li.appendChild(dd);
            } else {
              var m = document.createElement('span'); m.className = 'gv-marque'; m.setAttribute('aria-hidden', 'true'); m.innerHTML = svgIco(neg ? 'M6 6l12 12M18 6L6 18' : 'M5 12l5 5 9-10', 14);
              var txt = document.createElement('span'); while (li.firstChild) txt.appendChild(li.firstChild); li.appendChild(m); li.appendChild(txt);
            }
          });
        } else if (n.nodeType === 1 && n.tagName === 'BLOCKQUOTE') {
          n.className = 'gv-retenir'; n.insertAdjacentHTML('afterbegin', '<span class="gv-retenir-tag">À retenir</span>');
        } else if (n.nodeType === 1 && n.tagName === 'P' && NEGATIF.test(n.textContent) && n.textContent.length < 260) {
          n.classList.add('gv-alerte');
        }
        corpsC.appendChild(n);
      });
      c.appendChild(corpsC); corps.appendChild(c);
    });
  }
  function cleGuideLu() { return 'flore-guide-lu-' + etat.fiche.exposant.id; }
  function guideLu() { try { return JSON.parse(localStorage.getItem(cleGuideLu()) || '[]'); } catch (e) { return []; } }
  function minutes(t) { return Math.max(1, Math.round(String(t || '').length / 1100)) + ' min'; }
  function pageGuide() {
    var liste = guideSections();
    var m = window.FLORE_ROUTE.hash().match(/^#\/guide\/([a-z0-9-]+)/), voulue = m ? m[1] : null;
    var f = etat.fiche, ress = f.ressources || [];
    if (!liste.length) {
      return h('div', { class: 'pile' }, heroFlore('Guide exposant', 'Le guide exposant sera disponible ici très prochainement.'));
    }
    var lus = guideLu();
    var i = voulue ? liste.findIndex(function (g) { return g.ancre === voulue; }) : -1;
    if (i >= 0) {
      // Lecture d'une section : une page à la fois, avec la suivante au bout
      var g = liste[i];
      if (lus.indexOf(g.ancre) < 0) { lus.push(g.ancre); try { localStorage.setItem(cleGuideLu(), JSON.stringify(lus)); } catch (e) { /* rien */ } }
      var corps = h('div', { class: 'md guide-md gv' }); corps.innerHTML = window.FLORE_MD ? window.FLORE_MD.rendre(g.contenu || '') : '';
      try { enrichirGuide(corps); } catch (er) { /* en cas d'imprévu, le texte reste lisible tel quel */ }
      var prec = liste[i - 1], suiv = liste[i + 1];
      setTimeout(function () { window.scrollTo(0, 0); }, 0);
      return h('div', { class: 'pile guide-lecture' },
        h('a', { class: 'guide-retour', href: '#/guide', text: '← Toutes les fiches du guide' }),
        h('header', { class: 'guide-entete' }, picto(g.ancre, 40),
          h('div', null, h('span', { class: 'guide-num', text: 'Fiche ' + (i + 1) + ' sur ' + liste.length + ' · ' + minutes(g.contenu) }), h('h1', { text: g.titre }))),
        h('article', { class: 'guide-article gv-article' }, corps),
        h('nav', { class: 'guide-suite', 'aria-label': 'Fiches voisines' },
          prec ? h('a', { class: 'guide-voisin', href: '#/guide/' + prec.ancre }, h('span', { text: '← Précédente' }), h('b', { text: prec.titre })) : h('span'),
          suiv ? h('a', { class: 'guide-voisin suivante', href: '#/guide/' + suiv.ancre }, h('span', { text: 'Suivante →' }), h('b', { text: suiv.titre })) : h('a', { class: 'guide-voisin suivante', href: '#/regles' }, h('span', { text: 'Pour finir →' }), h('b', { text: 'Testez-vous : vos questions' }))));
    }
    var nbLus = liste.filter(function (g) { return lus.indexOf(g.ancre) >= 0; }).length;
    return h('div', { class: 'pile' },
      heroFlore('Guide exposant', liste.length + ' fiches courtes pour préparer votre stand sans risque. ' + (nbLus ? nbLus + ' lue' + (nbLus > 1 ? 's' : '') + ' sur ' + liste.length + '.' : 'Commencez par celle qui vous parle.')),
      h('div', { class: 'guide-tuiles' }, liste.map(function (g, k) {
        var lu = lus.indexOf(g.ancre) >= 0;
        return h('a', { class: 'guide-tuile' + (lu ? ' lue' : ''), href: '#/guide/' + g.ancre },
          picto(g.ancre, 34),
          h('b', { text: g.titre }),
          h('span', { class: 'guide-meta', text: lu ? '✓ Lue' : 'Fiche ' + (k + 1) + ' · ' + minutes(g.contenu) }));
      })),
      ress.length ? carte('Documents à télécharger', h('ul', { class: 'etapes' }, ress.map(function (r) {
        return h('li', null, h('a', { href: '#/guide', onclick: function (ev) {
          ev.preventDefault();
          api.urlRessource(r.chemin).then(function (u) { window.open(u, '_blank', 'noopener'); }).catch(function () { toast('Ce document ne peut pas être ouvert pour le moment.'); });
        } }, h('span', { text: r.titre }), h('span', { class: 'discret', text: r.description || '' })));
      }))) : null);
  }



  // ================================================================== Les règles FLORE (questions-réponses, assets/regles.js)
  function reglesPourMoi() {
    var esp = etat.fiche && etat.fiche.exposant.espace;
    return (window.FLORE_REGLES || []).map(function (t) {
      return { id: t.id, titre: t.titre, questions: t.questions.filter(function (q) { return !q.esp || !esp || q.esp.indexOf(esp) >= 0; }) };
    }).filter(function (t) { return t.questions.length; });
  }
  // Vos questions : une FAQ. Chaque question avec sa réponse visible tout de suite, groupées par thème.
  // Mise à jour au fil des questions des exposants (assets/regles.js).
  var VERDICT = { oui: 'Oui', non: 'Non', si: 'Oui, sous condition', info: 'À savoir' };
  function pageRegles() {
    var themes = reglesPourMoi();
    var filtre = 'tout';
    var blocs = themes.map(function (t) {
      return h('section', { class: 'regles-theme', 'data-theme': t.id, 'aria-labelledby': 'rt-' + t.id },
        h('h2', { id: 'rt-' + t.id, text: t.titre }),
        t.questions.map(function (q) {
          var v = q.confirmer ? 'confirmer' : q.v;
          return h('article', { class: 'faq quiz-' + v },
            h('h3', { class: 'faq-q', text: q.q }),
            h('div', { class: 'faq-r' },
              h('span', { class: 'quiz-verdict', text: q.confirmer ? 'À confirmer' : VERDICT[q.v] }),
              h('div', { class: 'faq-texte' },
                q.confirmer ? h('p', { class: 'quiz-confirmer', text: 'En cours de confirmation avec Ainterexpo : nous vous répondrons ici. Ce que nous savons aujourd\'hui :' }) : null,
                h('p', { text: q.r }),
                q.guide ? lienGuide(q.guide, 'En savoir plus dans le guide') : null)));
        }));
    });
    var puces = h('div', { class: 'regles-filtres', role: 'group', 'aria-label': 'Thèmes' },
      [{ id: 'tout', titre: 'Tout' }].concat(themes).map(function (t) {
        var b = h('button', { type: 'button', class: 'regles-filtre', 'aria-pressed': String(t.id === filtre), text: t.titre });
        b.addEventListener('click', function () {
          filtre = t.id;
          puces.querySelectorAll('button').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
          blocs.forEach(function (sct) { sct.hidden = filtre !== 'tout' && sct.getAttribute('data-theme') !== filtre; });
        });
        return b;
      }));
    return h('div', { class: 'pile regles' },
      heroFlore('Questions fréquentes', 'Les réponses aux questions que se posent les exposants. Choisissez un thème pour filtrer.'),
      puces, blocs,
      h('p', { class: 'aide-accueil' }, 'Votre question n\'est pas ici ? ', h('a', { href: '#/demandes', text: 'Écrivez-nous' })));
  }



  // ================================================================== Engagements (avec les documents à signer)
  // Une seule façon de s'engager sur chaque point : la CGV signée remplace la case des CGV,
  // la charte alimentaire signée remplace la case « charte » et la déclaration sur l'honneur de Mes produits.
  function pageEngagements() {
    var f = etat.fiche, e = f.exposant;
    var s = modeleSection('engagements', { reponses: copie(reponses(f)), cgv_acceptees: !!e.cgv_acceptees }), m = s.m;
    var cuisson = questions('engagements', 'cuisson', e, m.reponses).length;
    var caseCgv = !docActif('cgv') && lienCgv();
    var signer = SIG && SIG.blocs ? SIG.blocs() : null;
    return h('div', { class: 'pile' },
      entetePage('Étape 5', 'Mes engagements', signer ? 'Vos documents à signer en ligne, puis les règles du site et de FLORE, à lire et à cocher.' : 'Les règles du site et de FLORE, à lire et à cocher.'),
      bandeauVerrou(),
      enteteSection('engagements'),
      signer,
      avisBrouillon('engagements', s),
      legendeRequis(),
      CUISINE.indexOf(e.espace) >= 0 ? carte('Les 3 règles d\'or', [h('ol', { class: 'regles' },
        h('li', { text: 'Un format mini obligatoire, à prix mini : une part de pizza, un burger coupé en quatre. Le produit entier reste en vente à côté.' }),
        h('li', { text: 'Présence continue de 11 h à 22 h : aucun départ ni rangement avant le feu vert de FLORE.' }),
        h('li', { text: 'Une offre disponible toute la journée : stock suffisant, pas de rupture ni de fermeture anticipée.' })),
        null]) : null,
      cuisson ? carte('Cuisson et sécurité', [h('p', { class: 'discret', text: 'Tout à l\'électrique : plancha, friteuse, four électrique, plaque à induction, crêpière ou gaufrier, bain-marie ou chauffe-plat. Une hotte au-dessus de tout appareil qui fait de la buée ou de la fumée. Moins de 20 kW par stand. Interdit : gaz, barbecue et feu de bois. Huiles usagées remportées par vos soins.' }),
        blocQuestions('engagements', 'cuisson', m, s)]) : null,
      carte('Sécurité, hygiène et charte', [blocQuestions('engagements', 'engagements', m, s),
        guideSections().length ? h('p', { class: 'discret' }, 'La méthode complète est dans le ', h('a', { href: '#/guide', text: 'guide exposant' }), '.') : null]),
      caseCgv ? carte('Conditions générales de vente', [
        h('p', null, h('a', { href: lienCgv(), target: f.parametres.cgv_url ? '_blank' : null, rel: 'noopener', text: 'Lire les conditions générales de vente exposant' })),
        h('label', { class: 'case' }, h('input', { type: 'checkbox', checked: m.cgv_acceptees, disabled: lecture(), onchange: function (ev) { m.cgv_acceptees = ev.target.checked; s.sauver(); } }),
          h('span', null, 'J\'ai lu et j\'accepte les conditions générales de vente exposant.', marqueRequis()))]) : null,
      carte('Vos données et votre image', blocQuestions('engagements', 'donnees', m, s)),
      barreEnregistrer('Enregistrer mes engagements', async function () {
        if (caseCgv && m.cgv_acceptees !== !!e.cgv_acceptees) await enreg('identite', { cgv_acceptees: m.cgv_acceptees });
        return sauverSection('engagements', null, m.reponses);
      }, 'engagements')
    );
  }

  // ================================================================== Visuels d'annonce (équipe FLORE)
  // QR code de la fiche, post 3:4 (1080 × 1440), story (1080 × 1920) et description, à partir de la fiche.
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
  // Logo : format carré attendu (vignette du Programme). Simple conseil, jamais bloquant.
  function verifierCarre(fichier) {
    try {
      var u = URL.createObjectURL(fichier), im = new Image();
      im.onload = function () {
        URL.revokeObjectURL(u);
        var r = im.naturalWidth / im.naturalHeight;
        if (r < 0.9 || r > 1.1) toast('Logo reçu. Il n\'est pas carré : sur le site, il sera centré dans un carré blanc. Un logo carré rendra mieux.');
        else if (im.naturalWidth < 800) toast('Logo reçu. Il est un peu petit (' + im.naturalWidth + ' px) : 800 px minimum pour qu\'il reste net.');
      };
      im.onerror = function () { URL.revokeObjectURL(u); };
      im.src = u;
    } catch (e) {}
  }

  // Adresse publique de la fiche : même règle que scripts/exposants/publier.py (site) : tirée du nom public
  function slugPublic(nom) {
    return String(nom || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  }
  function lienFiche(e) {
    if (e.url_publique) return 'https://flore-festival.fr/nos-exposants/' + e.url_publique + '/';
    var pub = e.fiche_publique && e.fiche_publique.nom;
    return 'https://flore-festival.fr/nos-exposants/' + (slugPublic(pub || e.nom_affiche) || e.slug) + '/';
  }
  function compteInstagram(v) {
    v = String(v || '').trim(); if (!v) return '';
    var m = v.match(/instagram\.com\/([A-Za-z0-9._]+)/); return '@' + (m ? m[1] : v.replace(/^@/, '').replace(/\/.*$/, ''));
  }
  function mentionsStand(prods) {
    var t = [];
    if (prods.length && prods.every(function (p) { return p.sans_gluten; })) t.push('Sans gluten');
    if (prods.length && prods.every(function (p) { return p.sans_lactose; })) t.push('Sans lactose');
    if (prods.length && prods.every(function (p) { return p.vegan; })) t.push('Vegan');
    else if (prods.some(function (p) { return p.vegan; })) t.push('Options vegan');
    return t;
  }
  var POLICES_KIT = null;
  function chargerPolicesKit() {
    if (!POLICES_KIT) {
      POLICES_KIT = Promise.all([['800', 'telegraf-ultrabold'], ['400', 'telegraf-regular']].map(function (p) {
        var f = new FontFace('Telegraf', 'url(' + RACINE + 'assets/fonts/' + p[1] + '.woff2)', { weight: p[0] });
        return f.load().then(function (ff) { document.fonts.add(ff); }).catch(function () {});
      }));
    }
    return POLICES_KIT;
  }
  function pilule(x, texte, px, py, fond, encre, taille) {
    x.font = '800 ' + taille + 'px Telegraf, sans-serif';
    var l = x.measureText(texte).width + taille * 1.3, ht = taille * 1.9;
    x.fillStyle = fond; x.beginPath(); x.roundRect(px, py, l, ht, ht / 2); x.fill();
    x.fillStyle = encre; x.textBaseline = 'middle'; x.fillText(texte, px + taille * 0.65, py + ht / 2 + 1); x.textBaseline = 'top';
    return l;
  }

  // Visuels d'annonce aux couleurs du site : post 3:4 (1080 × 1440) et story (1080 × 1920)
  async function dessinerVisuel(format, e, logoUrl, prods) {
    var story = format === 'story', W = 1080, H = story ? 1920 : 1440;
    var c = document.createElement('canvas'); c.width = W; c.height = H;
    var x = c.getContext('2d');
    await chargerPolicesKit();
    // Bleu FLORE, comme les fiches artistes et exposants du site
    var gr = x.createLinearGradient(W * 0.2, 0, W * 0.8, H);
    gr.addColorStop(0, '#2E7FB8'); gr.addColorStop(0.58, '#5C4E92'); gr.addColorStop(1, '#0B1832');
    x.fillStyle = gr; x.fillRect(0, 0, W, H);
    var g = x.getImageData(0, 0, W, H), d = g.data;
    for (var i = 0; i < d.length; i += 4) { var n = (Math.random() - 0.5) * 16; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
    x.putImageData(g, 0, 0);
    x.textBaseline = 'top';
    var marge = 90, y = story ? 250 : 96;
    var esp = ESPACES[e.espace];
    pilule(x, (esp ? esp.nom.replace(/^(Le|La) /, '') : 'Exposant').toUpperCase(), marge, y, 'rgba(255,255,255,.62)', '#0B1832', 28);
    try {
      var lf = await chargerImage(RACINE + 'assets/logo-flore-blanc.png'), lw = 190, lh = lw * lf.height / lf.width;
      x.drawImage(lf, W - marge - lw, y + 26 - lh / 2, lw, lh);
    } catch (err) { /* logo FLORE indisponible */ }
    y += story ? 130 : 110;
    // Logo de l'exposant : format carré fixe, comme sa vignette dans le Programme
    var cote = story ? 520 : 440;
    x.save(); x.shadowColor = 'rgba(11,24,50,.35)'; x.shadowBlur = 50; x.shadowOffsetY = 18;
    x.fillStyle = '#FFFFFF'; x.beginPath(); x.roundRect(marge, y, cote, cote, 48); x.fill(); x.restore();
    if (logoUrl) {
      try {
        var img = await chargerImage(logoUrl);
        x.save(); x.beginPath(); x.roundRect(marge, y, cote, cote, 48); x.clip();
        var r = Math.max(cote / img.width, cote / img.height);
        if (Math.abs(img.width / img.height - 1) > 0.1) r = Math.min((cote - 60) / img.width, (cote - 60) / img.height);
        x.drawImage(img, marge + (cote - img.width * r) / 2, y + (cote - img.height * r) / 2, img.width * r, img.height * r);
        x.restore();
      } catch (err) { /* logo indisponible */ }
    }
    y += cote + (story ? 80 : 64);
    x.fillStyle = '#FFFFFF'; x.font = '800 ' + (story ? 104 : 92) + 'px Telegraf, sans-serif';
    lignesTexte(x, e.nom_affiche || 'Nom du stand', W - 2 * marge, 2).forEach(function (l) { x.fillText(l, marge, y); y += story ? 108 : 96; });
    var sous = [e.activite, e.ville].filter(Boolean).join(' · ');
    if (sous) {
      y += 6; x.fillStyle = 'rgba(255,255,255,.86)'; x.font = '400 ' + (story ? 42 : 38) + 'px Telegraf, sans-serif';
      lignesTexte(x, sous, W - 2 * marge, 2).forEach(function (l) { x.fillText(l, marge, y); y += story ? 54 : 50; });
    }
    var tags = mentionsStand(prods || []);
    if (tags.length) {
      y += 26; var px = marge;
      tags.forEach(function (t) { px += pilule(x, t, px, y, '#DAEF52', '#0B1832', story ? 30 : 28) + 14; });
    }
    // Post : la présentation courte de l'exposant remplit l'espace avant la date
    if (!story && e.texte_court) {
      y += tags.length ? 100 : 40; x.fillStyle = '#FFFFFF'; x.font = '400 40px Telegraf, sans-serif';
      lignesTexte(x, e.texte_court, W - 2 * marge, 4).forEach(function (l) { x.fillText(l, marge, y); y += 56; });
    }
    // Bas : la date, et pour la story une bulle vide où poser l'autocollant « lien » d'Instagram
    var bas = story ? 1290 : H - 150;
    x.fillStyle = '#FFFFFF'; x.font = '800 ' + (story ? 50 : 44) + 'px Telegraf, sans-serif';
    x.fillText('Samedi 17 avril 2027', marge, bas);
    x.fillStyle = 'rgba(255,255,255,.86)'; x.font = '400 ' + (story ? 38 : 34) + 'px Telegraf, sans-serif';
    x.fillText('Ainterexpo, Bourg-en-Bresse', marge, bas + (story ? 64 : 56));
    if (story) {
      x.strokeStyle = 'rgba(255,255,255,.95)'; x.lineWidth = 3;
      x.beginPath(); x.roundRect(180, 1450, 720, 160, 40); x.stroke();
    }
    return c;
  }

  // Description de la publication, prête à copier (même lien que le QR code et la bulle de la story)
  function descriptionPost(e, prods) {
    var esp = ESPACES[e.espace], noms = prods.map(function (p) { var n = String(p.nom || '').trim(); return /^[A-ZÀ-Ý][a-zà-ÿ]/.test(n) ? n.charAt(0).toLowerCase() + n.slice(1) : n; }).filter(Boolean).slice(0, 3);
    var lieu = e.espace === 'jardin' ? 'au Jardin des Saveurs (Hall A)' : e.espace === 'boutique' ? 'à la Boutique FLORE (Hall B)' : (esp ? 'à ' + esp.nom : '');
    var l = [(e.nom_affiche || 'Ce stand') + ' sera à FLORE !', ''];
    if (e.texte_court) l.push(e.texte_court.trim(), '');
    l.push('À retrouver ' + (lieu ? lieu + ' ' : '') + 'le samedi 17 avril 2027 à Ainterexpo, Bourg-en-Bresse.');
    if (noms.length) l.push((e.espace === 'boutique' ? 'Dans sa sélection : ' : 'Au menu : ') + (noms.length > 1 ? noms.slice(0, -1).join(', ') + ' et ' + noms[noms.length - 1] : noms[0]) + '.');
    l.push('', 'Sa fiche complète et tous ses liens : ' + lienFiche(e).replace(/^https:\/\//, ''), 'Billets sur flore-festival.fr');
    var ig = compteInstagram(e.instagram); if (ig) l.push('', ig);
    l.push('', '#FLOREFestival #SansGluten #SansLactose #BourgEnBresse');
    return l.join('\n');
  }

  function carteVisuels() {
    var e = etat.fiche.exposant, prods = etat.fiche.produits || [];
    var logo = fichiersDe('logo')[0];
    var zone = h('div', { class: 'visuels' });
    var url = lienFiche(e);
    // QR code de la fiche : pour le stand, les supports imprimés, les réseaux
    var qr = document.createElement('canvas'); qr.width = qr.height = 1200;
    var qx = qr.getContext('2d');
    window.FLORE_QR.dessiner(qx, url, 0, 0, 1200, '#0B1832', '#FFFFFF');
    var qrLien = qr.toDataURL('image/png');
    var produire = async function () {
      remplacer(zone, h('div', { class: 'chargement', text: 'Préparation des visuels…' }));
      var lu = null;
      if (logo) { try { lu = await api.urlSignee(logo.chemin); } catch (err) { lu = null; } }
      var items = [];
      for (var k = 0; k < 2; k++) {
        var fmt = k ? 'story' : 'post';
        var cv = await dessinerVisuel(fmt, e, lu, prods), lien;
        try { lien = cv.toDataURL('image/png'); } catch (err) { lien = null; }
        items.push(h('figure', { class: 'visuel' },
          lien ? h('img', { src: lien, alt: 'Visuel ' + fmt }) : h('div', { class: 'message message-alerte', text: 'Le logo bloque l\'export : téléchargez-le puis réessayez.' }),
          h('figcaption', null, h('span', { text: k ? 'Story 1080 × 1920, bulle prête pour le lien' : 'Post 3:4, 1080 × 1440' }),
            lien ? h('a', { class: 'bouton bouton-secondaire', href: lien, download: 'flore-' + slugPublic(e.nom_affiche) + '-' + fmt + '.png', text: 'Télécharger' }) : null)));
      }
      var desc = descriptionPost(e, prods);
      var zoneTexte = h('textarea', { class: 'kit-texte', rows: 12, readonly: true }); zoneTexte.value = desc;
      items.push(h('div', { class: 'kit-desc' }, h('h3', { text: 'Description du post' }), zoneTexte,
        h('button', { type: 'button', class: 'bouton bouton-secondaire', text: 'Copier la description', onclick: function () {
          (navigator.clipboard ? navigator.clipboard.writeText(desc) : Promise.reject()).then(function () { toast('Description copiée'); }, function () { zoneTexte.select(); document.execCommand('copy'); toast('Description copiée'); });
        } })));
      remplacer(zone, items);
    };
    return carte('Kit d\'annonce (équipe FLORE)', [
      h('div', { class: 'kit-qr' },
        h('img', { src: qrLien, alt: 'QR code de la fiche FLORE', width: 132, height: 132 }),
        h('div', null,
          h('h3', { text: 'QR code de sa fiche FLORE' }),
          h('p', { class: 'discret' }, 'Il mène à ', h('a', { href: url, target: '_blank', rel: 'noopener', text: url.replace(/^https:\/\//, '') }),
            ' : ce qu\'il propose à FLORE, son emplacement et tous ses liens (site, Instagram…).'),
          h('a', { class: 'bouton bouton-secondaire', href: qrLien, download: 'flore-' + slugPublic(e.nom_affiche) + '-qr-code.png', text: 'Télécharger le QR code' }))),
      e.fiche_site_active ? null : h('p', { class: 'message message-alerte', text: 'La fiche n\'est pas encore en ligne : le QR code et le lien ne mèneront nulle part tant qu\'elle n\'est pas publiée sur le site.' }),
      h('div', { class: 'actions' }, h('button', { type: 'button', class: 'bouton bouton-principal', text: 'Préparer le post, la story et la description', onclick: produire })),
      zone]);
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



  // ================================================================== Mes paiements : l'emplacement, puis les options
  // Les factures sont créées par Pennylane ; FLORE dépose le PDF et le lien de paiement, l'exposant paie en un clic.
  function paiementDe(f, objet) { if (objet === 'emplacement' && gratuit(f)) return null; return (f.paiements || []).filter(function (x) { return x.objet === objet && x.statut !== 'annule'; })[0] || null; }
  function montantTTC(x) { return Math.round(Number(x.montant_ht || 0) * (1 + Number(x.tva === null || x.tva === undefined ? 0.2 : x.tva)) * 100) / 100; }
  function payerLien(x, texte) {
    var a = h('a', { class: 'bouton bouton-principal bouton-payer', href: x.lien_paiement, target: '_blank', rel: 'noopener', text: texte });
    if (api.demo) a.addEventListener('click', function (ev) { ev.preventDefault(); toast('Mode démonstration : la page de paiement Pennylane s\'ouvrirait ici.'); });
    return a;
  }
  function boutonFacture(x) {
    if (!x.facture_chemin) return null;
    var b = h('button', { type: 'button', class: 'bouton bouton-secondaire', text: 'Télécharger la facture' + (x.facture_numero ? ' ' + x.facture_numero : '') });
    b.addEventListener('click', function () { if (api.demo) toast('Mode démonstration : la facture PDF s\'ouvrirait ici.'); else voirFichier(x.facture_chemin); });
    return b;
  }
  // Facture présentée comme un document (portail de facturation) : en-tête, lignes, totaux, paiement
  var TVA_DEF = function (p) { return Number(p.tva === null || p.tva === undefined ? 0.2 : p.tva); };
  function lignesPrevues(f, objet) {
    var p = f.parametres, e = f.exposant || {};
    if (objet === 'emplacement' && gratuit(f)) return [];
    if (objet === 'emplacement') return [{ libelle: 'Emplacement exposant 3 × 2 m' + (e.numero_emplacement ? ', n° ' + e.numero_emplacement : '') + ', FLORE Festival, samedi 17 avril 2027, Ainterexpo', detail: 'Comprend votre communication : fiche sur le site, publication collaborative, QR code', quantite: 1, prix_ht: Number(p.prix_ticket_ht || 99) }];
    var cat = f.catalogue || [];
    return (f.options || []).filter(function (o) { return o.quantite > 0; }).map(function (o) {
      var c = cat.find(function (z) { return z.code === o.code; }) || {};
      return { libelle: c.libelle || o.code, quantite: o.quantite, prix_ht: Number(o.prix_ht !== undefined && o.prix_ht !== null ? o.prix_ht : c.prix_ht || 0) };
    });
  }
  var totalLignes = function (L) { return Math.round(L.reduce(function (s, l) { return s + (Number(l.prix_ht) || 0) * (Number(l.quantite) || 1); }, 0) * 100) / 100; };
  var ICO_CADENAS = 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3';
  function ico(d, cls) { var s = svg('svg', { viewBox: '0 0 24 24', class: cls || 'fac-ico', 'aria-hidden': 'true' }); s.appendChild(svg('path', { d: d })); return s; }
  function facture(f, objet) {
    var p = f.parametres, x = paiementDe(f, objet), emp = objet === 'emplacement', e = f.exposant || {};
    var tva = x ? Number(x.tva === null || x.tva === undefined ? 0.2 : x.tva) : TVA_DEF(p);
    var L = x && x.lignes && x.lignes.length ? x.lignes : lignesPrevues(f, objet);
    var ht = x ? Number(x.montant_ht) : totalLignes(L), ttc = Math.round(ht * (1 + tva) * 100) / 100;
    var st = !x || x.statut === 'autorise' ? 'avenir' : x.statut === 'a_regler' ? 'cours' : x.statut === 'paye' ? 'ok' : 'rembourse';
    var expire = x && x.statut === 'a_regler' && x.lien_expire_le && x.lien_expire_le < lesDates(f).auj;
    var dOuv = emp ? jourLong(p.date_paiement_emplacement || '2027-01-01', true) : jourLong(p.date_options_figees || '2027-03-15', true);
    var badge = { avenir: pastille('neutre', x ? 'En préparation' : 'À venir'), cours: pastille('alerte', expire ? 'Lien expiré' : 'À payer'), ok: pastille('ok', 'Payée'), rembourse: pastille('neutre', 'Remboursée') }[st];

    // En-tête : objet, numéro, statut
    var tete = h('header', { class: 'fac-tete' },
      h('div', { class: 'fac-titre' },
        h('span', { class: 'fac-objet', text: emp ? '1 · Emplacement' : '2 · Options' }),
        h('b', { text: x && x.facture_numero ? 'Facture ' + x.facture_numero : st === 'avenir' ? 'Facture à venir' : 'Facture' })),
      badge);
    // Méta : dates et montant
    var meta = h('dl', { class: 'fac-meta' },
      h('div', null, h('dt', { text: st === 'avenir' ? 'Ouverture' : 'Émise le' }), h('dd', { text: st === 'avenir' ? dOuv : x.envoye_le ? dateLongue(x.envoye_le) : '-' })),
      h('div', null, h('dt', { text: st === 'ok' ? 'Payée le' : st === 'rembourse' ? 'Remboursée le' : x && x.lien_expire_le ? 'Lien valable jusqu\'au' : 'Échéance' }),
        h('dd', { text: st === 'ok' ? dateLongue(x.paye_le) + (x.moyen === 'carte' ? ', par carte' : x.moyen === 'virement' ? ', par virement' : '') : st === 'rembourse' ? (x.rembourse_le ? dateLongue(x.rembourse_le) : '-') : x && x.lien_expire_le ? dateLongue(x.lien_expire_le) : 'À réception' })),
      h('div', { class: 'fac-meta-montant' }, h('dt', { text: 'Montant TTC' }), h('dd', { text: L.length ? euros(ttc) : '-' })));
    // Parties : émetteur et client
    var parties = h('div', { class: 'fac-parties' },
      h('div', null, h('small', { text: 'Émise par' }), h('b', { text: 'MG Entertainment' }), h('span', { text: 'FLORE Festival' })),
      h('div', null, h('small', { text: 'Facturée à' }), h('b', { text: e.raison_sociale || e.nom_affiche || 'Votre structure' }),
        h('span', { text: [e.adresse_facturation, e.ville].filter(Boolean).join(', ') || 'Adresse à compléter dans Mon profil' })));
    // Lignes
    var tableau = L.length ? h('table', { class: 'fac-lignes' },
      h('thead', null, h('tr', null, h('th', { text: 'Désignation' }), h('th', { class: 'num', text: 'Qté' }), h('th', { class: 'num', text: 'Prix unit. HT' }), h('th', { class: 'num', text: 'Total HT' }))),
      h('tbody', null, L.map(function (l) {
        return h('tr', null, h('td', null, h('span', { text: l.libelle || '' }), l.detail ? h('small', { text: l.detail }) : null),
          h('td', { class: 'num', text: String(l.quantite || 1) }), h('td', { class: 'num', text: euros(l.prix_ht) }), h('td', { class: 'num', text: euros((Number(l.prix_ht) || 0) * (Number(l.quantite) || 1)) }));
      }))) : h('p', { class: 'fac-vide', text: (f.catalogue || []).length ? 'Aucune option dans votre panier pour l\'instant. Vous pouvez en ajouter jusqu\'au ' + jourLong(p.date_options_figees || '2027-03-15', true) + '.' : 'Les options ouvrent bientôt dans Mon stand : électricité, eau, froid, mobilier.' });
    var totaux = L.length ? h('dl', { class: 'fac-totaux' },
      h('div', null, h('dt', { text: 'Total HT' }), h('dd', { text: euros(ht) })),
      h('div', null, h('dt', { text: 'TVA ' + Math.round(tva * 100) + ' %' }), h('dd', { text: euros(ttc - ht) })),
      h('div', { class: 'fac-ttc' }, h('dt', { text: 'Total TTC' }), h('dd', { text: euros(ttc) }))) : null;

    // Pied : l'action qui compte selon l'état
    var pied = [], nSig = st === 'cours' && SIG && SIG.nbASigner ? SIG.nbASigner() : 0;
    if (st === 'cours' && !expire) {
      if (nSig > 0) {
        // CGV 5.1 : aucun paiement sans la signature des documents en vigueur
        pied.push(h('p', { class: 'message message-info' }, 'Avant de payer, signez vos ' + (nSig > 1 ? nSig + ' documents' : 'documents') + ' dans ', h('a', { href: '#/engagements', text: 'Mes engagements' }), '.'));
      } else if (!x.lien_paiement) {
        // Facture sans lien : virement. Même case à cocher que pour la carte (CGV 5.4) avant d'ouvrir la facture
        var pdfV = boutonFacture(x);
        pied.push(h('p', { class: 'fac-note', text: !pdfV ? 'Votre facture à régler arrive ici.' : 'Cette facture se règle par virement : les coordonnées bancaires sont écrites dessus.' + (x.facture_numero ? ' Indiquez ' + x.facture_numero + ' en référence.' : '') + (emp ? ' Votre place est confirmée' : ' Vos options sont confirmées') + ' ici dès que FLORE a reçu votre virement.' }));
        if (pdfV) {
          pdfV.textContent = 'Télécharger la facture à régler'; pdfV.disabled = true;
          pied.push(h('label', { class: 'case' }, h('input', { type: 'checkbox', onchange: function (ev) { pdfV.disabled = !ev.target.checked; } }),
            h('span', null, 'J\'ai lu ', h('a', { href: '#/regles', text: 'le résumé des règles' }), ' et mon offre les respecte.')));
          pied.push(h('div', { class: 'fac-outils' }, pdfV));
        }
      } else {
        var payer = payerLien(x, 'Payer ' + euros(ttc)); payer.classList.add('bouton-inactif'); payer.setAttribute('aria-disabled', 'true');
        payer.addEventListener('click', function (ev) { if (payer.getAttribute('aria-disabled') === 'true') { ev.preventDefault(); ev.stopImmediatePropagation(); toast('Cochez d\'abord la case juste au-dessus.'); } }, true);
        var lu = h('input', { type: 'checkbox', onchange: function (ev) { payer.classList.toggle('bouton-inactif', !ev.target.checked); payer.setAttribute('aria-disabled', ev.target.checked ? 'false' : 'true'); } });
        pied.push(h('label', { class: 'case' }, lu, h('span', null, 'J\'ai lu ', h('a', { href: '#/regles', text: 'le résumé des règles' }), ' et mon offre les respecte.')));
        var rang = h('div', { class: 'fac-outils' }, payer);
        var pdf1 = boutonFacture(x); if (pdf1) { pdf1.textContent = 'Télécharger le PDF'; rang.appendChild(pdf1); }
        pied.push(rang);
        pied.push(h('span', { class: 'fac-moyens' }, ico(ICO_CADENAS), 'Paiement en ligne sécurisé. Votre facture acquittée arrive ici le jour même ou le lendemain.'));
      }
    } else if (expire) pied.push(h('p', { class: 'message message-alerte', text: 'Le lien de paiement a expiré. Écrivez-nous dans Mes messages : nous vous en envoyons un nouveau.' }));
    else if (st === 'avenir') pied.push(h('p', { class: 'fac-note', text: x ? 'Votre lien de paiement est en préparation : il arrive ici.'
      : emp ? 'Le paiement s\'ouvre à partir du ' + dOuv + ', dès que FLORE a vérifié les points essentiels : ' + TXT_ESSENTIELS + '. Le bouton pour payer arrive ici : votre place est confirmée dès le paiement, et votre facture acquittée suit le jour même ou le lendemain.'
      : 'Le paiement de vos options ouvre quand votre panier est figé, le ' + dOuv + '. D\'ici là, vous pouvez le modifier.' }));
    else if (st === 'ok') pied.push(h('p', { class: 'fac-note fac-note-ok', text: emp ? 'Votre place est confirmée.' : 'Vos options sont commandées.' }));
    else if (st === 'rembourse') pied.push(h('p', { class: 'fac-note', text: 'Remboursée par le moyen de paiement utilisé.' }));
    var outils = h('div', { class: 'fac-outils' });
    var dl = x && !(st === 'cours' && (!expire || nSig > 0)) ? boutonFacture(x) : null; if (dl) { dl.className = 'bouton bouton-secondaire fac-pdf'; dl.textContent = 'Télécharger le PDF'; outils.appendChild(dl); }
    if (!emp && st === 'avenir' && !f.options_figees && (f.catalogue || []).length) outils.appendChild(h('a', { class: 'bouton bouton-secondaire', href: '#/stand', text: L.length ? 'Modifier mon panier' : 'Voir les options' }));
    if (outils.children.length) pied.push(outils);

    return h('article', { class: 'facture fac-' + st },
      tete, meta, h('div', { class: 'fac-doc' }, parties, tableau, totaux), h('footer', { class: 'fac-pied' }, pied));
  }
  function pagePaiements() {
    var f = etat.fiche, p = f.parametres;
    var cocon = gratuit(f);
    var P = ['emplacement', 'options'].map(function (o) { return { o: o, x: paiementDe(f, o) }; });
    if (cocon) P[0].x = { statut: 'paye', gratuit: true, montant_ht: 0, tva: 0, lignes: [] };
    var ttcDe = function (x) { return x ? montantTTC(x) : 0; };
    var paye = P.reduce(function (s, z) { return s + (z.x && z.x.statut === 'paye' ? ttcDe(z.x) : 0); }, 0);
    var aRegler = P.reduce(function (s, z) { return s + (z.x && z.x.statut === 'a_regler' ? ttcDe(z.x) : 0); }, 0);
    var prochaine = !P[0].x || P[0].x.statut === 'autorise' ? 'Emplacement, à partir du ' + jourLong(p.date_paiement_emplacement || '2027-01-01', true) + (essentielsVus(f) ? '' : ', après vérification')
      : P[0].x.statut === 'a_regler' ? 'Emplacement, à payer maintenant'
      : !P[1].x || P[1].x.statut === 'autorise' ? 'Options, après le ' + jourLong(p.date_options_figees || '2027-03-15', true)
      : P[1].x.statut === 'a_regler' ? 'Options, à payer maintenant' : 'Tout est réglé';
    var resume = h('div', { class: 'fac-resume' },
      h('div', null, h('small', { text: 'Payé' }), h('b', { text: euros(paye) })),
      h('div', { class: aRegler ? 'fac-resume-du' : '' }, h('small', { text: 'À payer' }), h('b', { text: euros(aRegler) })),
      h('div', null, h('small', { text: 'Prochaine échéance' }), h('span', { text: prochaine })));
    return h('div', { class: 'pile paiements' },
      heroFlore('Mes paiements', cocon ? 'Votre place au Cocon est gratuite. Si vous prenez des options, leur facture arrive ici, payable en ligne en un clic.' : 'Deux factures en tout : votre emplacement, puis vos options. Payables en ligne en un clic, et toujours disponibles ici.'),
      resume,
      cocon ? carte('1 · Votre place au Cocon', h('p', { text: TXT_COCON })) : facture(f, 'emplacement'),
      facture(f, 'options'),
      h('p', { class: 'discret fac-conditions', text: 'Si FLORE refuse votre stand au ' + jourLong(p.date_fiche_figee || '2027-03-31') + ' (dossier non conforme à la charte), ou si FLORE annule le festival hors force majeure, tout vous est remboursé. En cas d\'annulation pour force majeure, vous choisissez : le remboursement de l\'emplacement ou le report en 2028 ; les options sont remboursées dans la limite de ce qu\'Ainterexpo rembourse. Dans les autres cas, l\'emplacement et les options ne sont pas remboursables. Un remboursement se fait par le moyen de paiement utilisé.' }),
      h('p', { class: 'aide-accueil' }, 'Une question sur une facture ? ', h('a', { href: '#/demandes', text: 'Écrivez-nous' })));
  }

  // ================================================================== Mon stand : schéma, options en boutique, panier
  var SVGNS = 'http://www.w3.org/2000/svg';
  function svg(tag, attrs, texte) {
    var el = document.createElementNS(SVGNS, tag);
    Object.keys(attrs || {}).forEach(function (k) { el.setAttribute(k, attrs[k]); });
    if (texte) el.textContent = texte;
    return el;
  }
  // Petites icônes au trait (24 × 24), par option ou par catégorie
  var ICONES = {
    electricite: 'M13 2 5 13.5h6L10 22l8.5-12H12.5z',
    eau: 'M12 3.5c3 4.2 5.8 7.6 5.8 10.7a5.8 5.8 0 0 1-11.6 0c0-3.1 2.8-6.5 5.8-10.7z',
    froid: 'M10 13.6V5a2 2 0 1 1 4 0v8.6a4 4 0 1 1-4 0zM12 9v7',
    separation: 'M3.5 5h5v14h-5zM9.5 5h5v14h-5zM15.5 5h5v14h-5z',
    table: 'M3 9h18M5.5 9v10M18.5 9v10M3 12h18',
    chaise: 'M7.5 3v18M7.5 12.5h9.5v8.5M7.5 12.5',
    mange_debout: 'M5 6.5h14M12 6.5v13M8 19.5h8',
    tabouret: 'M8 5.5h8M9 5.5 7 20M15 5.5l2 14.5M8 12.5h8',
    comptoir: 'M3 7.5h18v12H3zM3 11.5h18',
    mobilier: 'M3 9h18M5.5 9v10M18.5 9v10'
  };
  function icone(c) {
    var d = ICONES[c.code] || ICONES[c.categorie] || ICONES.mobilier;
    var s = svg('svg', { viewBox: '0 0 24 24', width: '26', height: '26', 'aria-hidden': 'true', class: 'icone' });
    s.appendChild(svg('path', { d: d, fill: 'none', stroke: 'currentColor', 'stroke-width': '1.5', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
    return s;
  }

  // Schéma vu de dessus, coté : 3 m de large × 2 m de profondeur ; au Jardin des Saveurs, + bande de préparation 1 × 3 m à l'arrière
  function schemaStand(jardin) {
    var u = 56, x0 = 24, y0 = 34, L = 3 * u, P = (jardin ? 3 : 2) * u, droite = jardin ? 100 : 60;
    var W = x0 + L + droite, H = y0 + P + 40;
    var s = svg('svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'schema', role: 'img',
      'aria-label': jardin ? 'Vu de dessus : stand de 3 mètres de large sur 2 mètres de profondeur, avec à l\'arrière une bande de préparation de 1 mètre sur 3, soit 3 mètres sur 3 au total.'
        : 'Vu de dessus : stand de 3 mètres de large sur 2 mètres de profondeur.' });
    var trait = { fill: 'none', stroke: '#15395B', 'stroke-width': '1' };
    var txt = function (x, y, t, o) { return svg('text', Object.assign({ x: x, y: y, 'text-anchor': 'middle', 'font-size': '12', fill: '#12263D', 'font-family': 'Inter, system-ui, sans-serif' }, o || {}), t); };
    var yStand = y0 + (jardin ? u : 0);
    if (jardin) {
      s.appendChild(svg('rect', { x: x0, y: y0, width: L, height: u, fill: '#F4F9D3', stroke: '#15395B', 'stroke-width': '1', 'stroke-dasharray': '4 3' }));
      s.appendChild(txt(x0 + L / 2, y0 + u / 2 - 2, 'Bande de préparation', { 'font-weight': '600' }));
      s.appendChild(txt(x0 + L / 2, y0 + u / 2 + 14, '1 × 3 m, comprise', { fill: '#4E5F72' }));
    }
    s.appendChild(svg('rect', Object.assign({ x: x0, y: yStand, width: L, height: 2 * u }, trait, { fill: '#FFFFFF' })));
    s.appendChild(txt(x0 + L / 2, yStand + u - 2, 'Votre stand', { 'font-weight': '600' }));
    s.appendChild(txt(x0 + L / 2, yStand + u + 14, '3 × 2 m', { fill: '#4E5F72' }));
    // Côté public, devant
    var yBas = y0 + P;
    s.appendChild(svg('line', { x1: x0 - 10, y1: yBas + 1, x2: x0 + L + 10, y2: yBas + 1, stroke: '#15395B', 'stroke-width': '2' }));
    s.appendChild(txt(x0 + L / 2, yBas + 22, 'Côté public', { fill: '#4E5F72' }));
    // Cote de largeur, au-dessus
    var yc = y0 - 14;
    [[x0, yc, x0 + L, yc], [x0, yc - 5, x0, yc + 5], [x0 + L, yc - 5, x0 + L, yc + 5]].forEach(function (l) {
      s.appendChild(svg('line', { x1: l[0], y1: l[1], x2: l[2], y2: l[3], stroke: '#4E5F72', 'stroke-width': '1' }));
    });
    s.appendChild(svg('rect', { x: x0 + L / 2 - 18, y: yc - 9, width: 36, height: 16, fill: '#FFFFFF' }));
    s.appendChild(txt(x0 + L / 2, yc + 4, '3 m', { 'font-weight': '600' }));
    // Cotes de profondeur, à droite
    var cote = function (x, ya, yb, t) {
      [[x, ya, x, yb], [x - 5, ya, x + 5, ya], [x - 5, yb, x + 5, yb]].forEach(function (l) {
        s.appendChild(svg('line', { x1: l[0], y1: l[1], x2: l[2], y2: l[3], stroke: '#4E5F72', 'stroke-width': '1' }));
      });
      s.appendChild(svg('rect', { x: x - 16, y: (ya + yb) / 2 - 9, width: 32, height: 16, fill: '#FFFFFF' }));
      s.appendChild(txt(x, (ya + yb) / 2 + 4, t, { 'font-weight': '600' }));
    };
    if (jardin) { cote(x0 + L + 22, y0, y0 + u, '1 m'); cote(x0 + L + 22, yStand, yStand + 2 * u, '2 m'); cote(x0 + L + 66, y0, y0 + P, '3 m'); }
    else cote(x0 + L + 24, y0, y0 + P, '2 m');
    return s;
  }

  // Dimensions insécables : « 3 × 2 m » ne se coupe jamais en fin de ligne
  function nb(t) { return String(t).replace(/(\d) × (\d)/g, '$1' + NBSP + '×' + NBSP + '$2').replace(/(\d) m\b/g, '$1' + NBSP + 'm'); }
  function carteEmplacement(f) {
    var e = f.exposant, p = f.parametres, esp = ESPACES[e.espace], jardin = e.espace === 'jardin';
    var fourni = [jardin ? 'L\'emplacement au sol de 3 × 2 m, et la bande de préparation de 1 × 3 m à l\'arrière' : 'L\'emplacement au sol de 3 × 2 m']
      .concat(p.panneau_inclus ? ['Un panneau à votre nom'] : [])
      .concat(['Les badges de votre équipe (2 personnes, plus sur demande)']);
    var pasFourni = ['Structure, cloisons, enseigne et éclairage', 'Mobilier, électricité, eau et froid : à choisir en option ci-dessous'];
    var liste = function (items, classe) { return h('ul', { class: 'liste-fourni ' + classe }, items.map(function (t) { return h('li', { text: nb(t) }); })); };
    if (FOODTRUCK_2027 && e.espace === 'foodtruck') {
      return carte('Votre emplacement', [
        h('p', null, h('b', { text: esp.nom + ', ' + esp.lieu.charAt(0).toLowerCase() + esp.lieu.slice(1) + '.' })),
        h('p', { text: 'Votre emplacement est calé d\'après les dimensions de votre food truck, à indiquer dans Ma logistique.' }),
        e.numero_emplacement ? h('p', null, 'Votre emplacement : ', h('b', { text: e.numero_emplacement })) : null]);
    }
    return carte('Votre emplacement', [
      h('p', null, h('b', { text: esp ? esp.nom + ', ' + esp.lieu.charAt(0).toLowerCase() + esp.lieu.slice(1) + '.' : 'Votre espace sera confirmé par FLORE.' }),
        e.numero_emplacement ? h('span', null, ' Emplacement ', h('b', { text: e.numero_emplacement }), '.') : null),
      h('div', { class: 'emplacement' },
        h('figure', { class: 'schema-cadre' }, schemaStand(jardin), h('figcaption', { class: 'discret', text: 'Vu de dessus' })),
        h('div', { class: 'pile', style: 'gap:10px' },
          jardin ? h('p', null, 'Au Jardin des Saveurs, l\'emplacement est vendu ', h('b', { text: nb('3 × 2 m') }), ', comme tous les stands. Vous disposez en plus, à l\'arrière, d\'une ',
              h('b', { text: nb('bande de préparation de 1 × 3 m') }), nb(', comprise et sans surcoût : emprise réelle 3 × 3 m.'))
            : h('p', null, 'Votre emplacement fait ', h('b', { text: nb('3 m de large sur 2 m de profondeur') }), '.'),
          h('div', null, h('span', { class: 'etiquette-liste', text: 'Fourni' }), liste(fourni, 'oui')),
          h('div', null, h('span', { class: 'etiquette-liste', text: 'Non fourni' }), liste(pasFourni, 'non')))),
      lienGuide('votre-stand')]);
  }

  var UNITES_PANIER = { forfait: '', jour: ' par jour', piece: ' la pièce' };
  // Prix des options indicatifs tant que la grille d'Ainterexpo n'est pas confirmée : passer à false une fois les prix fermes en base
  var PRIX_INDICATIFS = true;
  function prixConnu(c) { return c.prix_ht !== null && c.prix_ht !== undefined && c.prix_ht !== ''; }
  function prixOption(c) { return prixConnu(c) ? prix(c.prix_ht) + ' HT' + UNITES_PANIER[c.unite || 'forfait'] + (PRIX_INDICATIFS ? ' · indicatif' : '') : 'Prix à confirmer'; }

  // ---- Votre espace : la différence entre le Jardin et la Boutique, et la demande de changement (validée par FLORE)
  var COMPARAISON = {
    jardin: ['On mange sur place : plats, parts et desserts à consommer tout de suite.', 'Tout est sans gluten et sans lactose, sans exception.',
      'Un format mini à petit prix est obligatoire, pour que le public goûte partout.', 'Cuisson à l\'électrique sur le stand, dans les règles de sécurité.'],
    boutique: ['Vente à emporter : épicerie, biscuits, pâtes, farines, produits emballés.', 'Tout est sans gluten. Un produit avec lactose n\'est vendu qu\'emballé.',
      'Dégustation possible, servie à la pince, sous cloche ou en vitrine réfrigérée.', 'Le public repart avec vos produits et vous retrouve après le festival.']
  };
  function carteEspace(e) {
    var actuel = e.espace, attente = e.espace_demande_statut === 'en_attente';
    var zoneForm = h('div');
    function demander(code) {
      var id = 'esp' + (++compteurId);
      var motif = h('textarea', { id: id, rows: 3, maxlength: 500, placeholder: 'Par exemple : je vends surtout des produits emballés à emporter.' });
      var msg = h('div', { 'aria-live': 'polite' });
      var bouton = h('button', { type: 'button', class: 'bouton bouton-principal', text: 'Envoyer ma demande' });
      bouton.addEventListener('click', async function () {
        var t = motif.value.trim();
        if (t.length < 5) { remplacer(msg, h('div', { class: 'message message-alerte', text: 'Expliquez en quelques mots pourquoi cet espace vous correspond mieux.' })); return; }
        bouton.disabled = true;
        try { await api.espaceDemander(code, t); etat.fiche = await api.lire(); afficher(true); toast('Demande envoyée à FLORE'); }
        catch (err) { bouton.disabled = false; remplacer(msg, h('div', { class: 'message message-erreur', role: 'alert', text: messageErreur(err) })); }
      });
      remplacer(zoneForm, h('div', { class: 'renfort-form' },
        h('div', { class: 'champ' }, h('label', { for: id, text: 'Pourquoi ' + ESPACES[code].nom.replace(/^L[ea] /, function (x) { return x.toLowerCase(); }) + ' vous correspond mieux ?' }), motif),
        h('div', { class: 'actions' }, bouton, h('button', { type: 'button', class: 'bouton-lien', text: 'Annuler', onclick: function () { remplacer(zoneForm); } })), msg));
      motif.focus();
    }
    var tuiles = ['jardin', 'boutique'].map(function (code) {
      var ici = actuel === code, demande = attente && e.espace_demande === code;
      return h('div', { class: 'espace-tuile' + (ici ? ' ici' : '') + (code === 'jardin' ? ' jardin' : ' boutique') },
        h('div', { class: 'espace-tuile-tete' }, h('b', { text: ESPACES[code].nom }), ici ? h('span', { class: 'espace-ici', text: 'Votre espace' }) : demande ? h('span', { class: 'espace-demande', text: 'Demandé' }) : null),
        h('span', { class: 'discret', text: ESPACES[code].lieu }),
        h('ul', null, COMPARAISON[code].map(function (t) { return h('li', { text: t }); })),
        !ici && !attente && !lecture() && !etat.equipe ? h('button', { type: 'button', class: 'bouton bouton-secondaire', text: actuel ? 'Demander à passer ici' : 'Choisir cet espace', onclick: function () { demander(code); } }) : null);
    });
    var etatDemande = null;
    if (attente) etatDemande = h('div', { class: 'renfort-attente' }, h('b', { text: 'Demande envoyée : ' + ESPACES[e.espace_demande].nom + ', en attente de FLORE' }), e.espace_demande_motif ? h('span', { text: '« ' + e.espace_demande_motif + ' »' }) : null);
    else if (e.espace_demande_statut === 'accorde' || e.espace_demande_statut === 'refuse') etatDemande = h('div', { class: 'renfort-reponse ' + e.espace_demande_statut },
      h('b', { text: e.espace_demande_statut === 'accorde' ? 'Changement accepté : ' + (ESPACES[e.espace] || { nom: 'le nouvel espace' }).nom + ' est maintenant votre espace' : 'Votre demande pour ' + (ESPACES[e.espace_demande] || { nom: 'cet espace' }).nom + ' n\'a pas été retenue' }),
      e.espace_demande_reponse ? h('span', { text: e.espace_demande_reponse }) : null);
    return carte(null, [h('h2', { text: 'Votre espace' }),
      h('p', { class: 'discret', text: actuel ? 'FLORE vous a placé ici. Vous pensez être mieux dans l\'autre espace ? Faites la demande : nous vous répondons ici.' : 'Choisissez l\'espace qui correspond à ce que vous vendez : FLORE valide votre choix.' }),
      h('div', { class: 'espaces-comparer' }, tuiles), etatDemande, zoneForm]);
  }

  function pageStand() {
    var f = etat.fiche, e = f.exposant, p = f.parametres;
    var esp = ESPACES[e.espace];
    var choisis = {};
    (f.options || []).forEach(function (o) { choisis[o.code] = o.quantite; });
    var s = modeleSection('options', { options: choisis, reponses: copie(reponses(f)) });
    var m = s.m;
    var cat = f.catalogue || [];
    var UNIQUE = { electricite: 'Une seule puissance par stand.', eau: 'Un seul point d\'eau par stand.' };
    var figes = !!f.options_figees;
    var dOpt = jourLong(p.date_options_figees || '2027-03-15');

    // ---- Panier : sur le côté au bureau, en barre collante au téléphone
    var panierCote = h('div', { class: 'panier', 'aria-live': 'polite' });
    var panierBarre = h('details', { class: 'panier-mobile' });
    function lignesPanier() {
      var l = [], ht = gratuit(f) ? 0 : Number(p.prix_ticket_ht || 99), aConfirmer = 0, articles = 1;
      l.push(h('li', { class: 'panier-ligne' }, h('span', null, h('b', { text: 'Emplacement' }), h('small', { text: nb(e.espace === 'jardin' ? '3 × 2 m + préparation 1 × 3 m' : '3 × 2 m') })),
        h('span', { class: 'panier-prix', text: gratuit(f) ? 'Offert' : prix(ht) + ' HT' })));
      cat.forEach(function (c) {
        var q = m.options[c.code] || 0;
        if (!q) return;
        articles += q;
        var connu = prixConnu(c);
        if (connu) ht += q * Number(c.prix_ht); else aConfirmer++;
        l.push(h('li', { class: 'panier-ligne' }, h('span', null, h('b', { text: (q > 1 ? q + ' × ' : '') + c.libelle })),
          h('span', { class: 'panier-prix' + (connu ? '' : ' a-confirmer'), text: connu ? prix(q * Number(c.prix_ht)) + ' HT' : 'Prix à confirmer' })));
      });
      return { lignes: l, ht: ht, aConfirmer: aConfirmer, articles: articles };
    }
    function majPanier() {
      var P = lignesPanier(), tva = Number(p.tva || 0.2);
      var totalTxt = prix(P.ht) + ' HT';
      var plus = P.aConfirmer ? h('p', { class: 'panier-plus', text: '+ ' + (P.aConfirmer > 1 ? P.aConfirmer + ' options' : '1 option') + ' à prix à confirmer' }) : null;
      remplacer(panierCote,
        h('div', { class: 'panier-tete' }, h('h2', { text: 'Votre panier' }), h('span', { class: 'pastille pastille-neutre', text: PRIX_INDICATIFS ? 'Prix indicatifs' : 'Estimation' })),
        h('ul', { class: 'panier-lignes' }, P.lignes),
        Object.keys(m.options).length ? null : h('p', { class: 'discret', text: 'Aucune option pour l\'instant.' }),
        h('div', { class: 'panier-total' }, h('span', { text: 'Total estimé' }), h('b', { text: totalTxt })),
        plus,
        h('p', { class: 'discret', text: 'Soit ' + euros(P.ht * (1 + tva)) + ' TTC (TVA ' + Math.round(tva * 100) + NBSP + '%)' + (P.aConfirmer ? ', hors options à prix à confirmer.' : '.') }),
        h('p', { class: 'panier-note', text: 'Une estimation, pas une commande : rien n\'est payé ici. L\'emplacement se règle sur facture, les options sont facturées après le ' + dOpt + '.' }));
      remplacer(panierBarre,
        h('summary', null, h('span', { class: 'panier-resume' }, h('span', { text: 'Panier · ' + pluriel(P.articles, 'article') }), h('b', { text: totalTxt + (P.aConfirmer ? ' + à confirmer' : '') })),
          h('span', { class: 'panier-voir', text: 'Détail' })),
        h('div', { class: 'panier-detail' }, h('ul', { class: 'panier-lignes' }, lignesPanier().lignes), plus ? plus.cloneNode(true) : null,
          h('p', { class: 'panier-note', text: 'Une estimation, pas une commande : rien n\'est payé ici.' })));
    }
    function changer(code, q) { if (q > 0) m.options[code] = q; else delete m.options[code]; s.sauver(); majPanier(); if (typeof majConseilElec === 'function' && conseilElec) majConseilElec(); }

    // ---- Les options en cartes produit
    var cartesParCode = {};
    // Ce qui reste chez Ainterexpo pour chaque option (la base refuse de toute façon une demande qui dépasse)
    var restes = etat.restesOptions || {};
    function maxOption(c) { var r = restes[c.code]; return r == null ? (c.quantite_max || 1) : Math.min(c.quantite_max || 1, r); }
    if (api.optionsRestantes && !etat.restesLus) {
      etat.restesLus = true;
      api.optionsRestantes().then(function (l) {
        etat.restesOptions = {}; (l || []).forEach(function (x) { etat.restesOptions[x.option_code] = x.reste; });
        restes = etat.restesOptions; Object.keys(cartesParCode).forEach(function (k) { cartesParCode[k](); });
      }).catch(function () { etat.restesLus = false; });
    }
    function carteOption(c) {
      var out = h('output', { 'aria-live': 'polite' });
      var dispo = h('small', { class: 'option-dispo' });
      var moins = h('button', { type: 'button', 'aria-label': 'Retirer : ' + c.libelle, text: '−' });
      var plus = h('button', { type: 'button', 'aria-label': 'Ajouter : ' + c.libelle, text: '+' });
      var el = h('div', { class: 'produit-option' },
        h('span', { class: 'produit-icone' }, icone(c)),
        h('div', { class: 'produit-texte' }, h('b', { text: c.libelle }),
          h('span', { class: 'produit-prix' + (prixConnu(c) ? '' : ' a-confirmer'), text: prixOption(c) }),
          c.quantite_max > 1 ? h('small', { class: 'discret', text: c.quantite_max + ' au maximum' }) : null, dispo),
        h('div', { class: 'quantite' }, moins, out, plus));
      function maj() {
        var q = m.options[c.code] || 0;
        out.textContent = String(q);
        el.classList.toggle('choisi', q > 0);
        var max = maxOption(c), r = restes[c.code];
        moins.disabled = lecture() || q <= 0; plus.disabled = lecture() || q >= max;
        var libre = r == null ? null : r - q;
        dispo.textContent = libre == null ? '' : r <= 0 && !q ? 'Plus disponible' : libre > 0 && libre <= 3 ? 'Plus que ' + libre + ' disponible' + (libre > 1 ? 's' : '') : '';
        dispo.hidden = !dispo.textContent; el.classList.toggle('epuise', r != null && r <= 0 && !q);
      }
      moins.addEventListener('click', function () { changer(c.code, (m.options[c.code] || 0) - 1); maj(); });
      plus.addEventListener('click', function () {
        // Électricité et eau : une seule option de la catégorie
        if (UNIQUE[c.categorie]) cat.forEach(function (x) { if (x.categorie === c.categorie && x.code !== c.code && m.options[x.code]) { delete m.options[x.code]; if (cartesParCode[x.code]) cartesParCode[x.code](); } });
        changer(c.code, (m.options[c.code] || 0) + 1); maj();
      });
      cartesParCode[c.code] = maj;
      maj();
      return el;
    }
    var groupes = Object.keys(CATEGORIES).map(function (k) {
      var items = cat.filter(function (c) { return c.categorie === k; });
      if (!items.length) return null;
      return h('div', { class: 'pile', style: 'gap:8px', id: 'options-' + k },
        h('div', { class: 'groupe-tete' }, h('h3', { text: CATEGORIES[k] }), UNIQUE[k] ? h('span', { class: 'discret', text: UNIQUE[k] }) : null),
        h('div', { class: 'grille-options' }, items.map(carteOption)));
    });
    var aConfirmer = cat.some(function (c) { return !prixConnu(c); });
    majPanier();

    // ---- Électricité : à partir de la puissance déclarée, l'option adaptée en un clic
    var PUISSANCE_OPTION = { elec_1kw: 1000, elec_4kw: 4000, elec_8_15kw: 15000 };
    var conseilElec = h('div', { 'aria-live': 'polite' });
    function majConseilElec() {
      var r = m.reponses || {};
      if (r.electricite_besoin !== 'oui') { remplacer(conseilElec); return; }
      var installe = (r.appareils || []).reduce(function (t, a) { return t + (Number(a.w) || 0) * (Number(a.n) || 1); }, 0);
      var w = Number(r.puissance_simultanee) > 0 ? Number(r.puissance_simultanee) : installe;
      if (!w) { remplacer(conseilElec); return; }
      var fmt = new Intl.NumberFormat('fr-FR').format(w) + ' W';
      var elec = cat.filter(function (c) { return c.categorie === 'electricite' && PUISSANCE_OPTION[c.code]; })
        .sort(function (a, b) { return PUISSANCE_OPTION[a.code] - PUISSANCE_OPTION[b.code]; });
      var c = elec.find(function (x) { return w <= PUISSANCE_OPTION[x.code]; });
      var voir = h('a', { href: '#/stand', class: 'bouton-lien', text: 'Ou choisir moi-même', onclick: function (ev) {
        ev.preventDefault(); var g = document.getElementById('options-electricite'); if (g && g.scrollIntoView) g.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } });
      if (!elec.length) {
        remplacer(conseilElec, h('div', { class: 'conseil-elec' },
          h('p', null, h('b', { text: 'Votre besoin : ' + fmt + (Number(r.puissance_simultanee) > 0 ? ' en même temps.' : ' installés.') }), ' C\'est noté : l\'option électricité adaptée vous sera proposée ici dès l\'ouverture des options.'))); return;
      }
      if (!c) {
        remplacer(conseilElec, h('div', { class: 'conseil-elec' },
          h('p', null, h('b', { text: 'Votre besoin : ' + fmt + '.' }), ' C\'est au-delà de nos options : nous vous appelons pour le prévoir ensemble.'))); return;
      }
      var dejaPris = !!m.options[c.code];
      var ajouter = h('button', { type: 'button', class: 'bouton bouton-principal', disabled: lecture() || figes || dejaPris, text: dejaPris ? '\u2713 Dans votre panier' : 'Ajouter au panier', onclick: function () {
        elec.forEach(function (x) { if (x.code !== c.code && m.options[x.code]) { delete m.options[x.code]; if (cartesParCode[x.code]) cartesParCode[x.code](); } });
        changer(c.code, 1); if (cartesParCode[c.code]) cartesParCode[c.code]();
        majConseilElec(); toast(c.libelle + ' ajoutée au panier');
      } });
      remplacer(conseilElec, h('div', { class: 'conseil-elec' + (dejaPris ? ' pris' : '') },
        h('p', null, h('b', { text: 'Votre besoin : ' + fmt + (Number(r.puissance_simultanee) > 0 ? ' en même temps.' : ' installés.') }), ' L\'option adaptée :'),
        h('div', { class: 'conseil-elec-option' }, h('span', null, h('b', { text: c.libelle }), h('span', { class: 'discret', text: prixOption(c) })), ajouter),
        dejaPris ? null : voir));
    }
    majConseilElec();

    var colonne = h('div', { class: 'pile' },
      carteEmplacement(f),
      carte('Votre électricité, pas à pas', [h('p', { class: 'discret', text: 'Puissance déclarée = puissance fournie : au-delà, le disjoncteur coupe. Listez vos appareils, nous dimensionnons votre accès.' }),
        blocQuestions('stand', 'electricite', m, s, majConseilElec), conseilElec]),
      carte('Les options', cat.length ? [
        h('p', { class: 'discret', text: 'Ajoutez ce dont vous avez besoin : le panier se met à jour tout de suite. Vous pouvez changer d\'avis jusqu\'au ' + dOpt + '.' }),
        PRIX_INDICATIFS ? h('p', { class: 'message message-info', text: 'Les prix affichés sont indicatifs : ils vous sont confirmés ici avant le 15 mars. Votre facture d\'options suivra les prix confirmés, et vous pouvez modifier vos options jusqu\'au ' + dOpt + '.' }) :
        aConfirmer ? h('p', { class: 'discret', text: 'Certains prix sont en cours de confirmation avec Ainterexpo : ils s\'afficheront ici dès qu\'ils seront fixés, jamais sans votre accord.' }) : null
      ].concat(groupes) : h('div', { class: 'message message-info', text: 'Les options (électricité, eau, froid, mobilier) arrivent ici bientôt : nous finalisons les prix avec le parc des expositions. Vous pourrez les choisir jusqu\'au ' + dOpt + '.' })),
      carte('Les règles du lieu, en bref', [
        h('p', { class: 'discret', text: 'Ce sont les règles de sécurité d\'Ainterexpo : elles valent pour tous les stands, et le chargé de sécurité les vérifie le matin du festival.' }),
        h('ul', { class: 'liste-regles' }, [
          'Aucun carton sur le stand : sortez les emballages vides avant 11 h.',
          '3 m de haut maximum, kakémonos et arches compris.',
          'Tentes, toiles et tissus classés M1 ; dépôt des PV dans votre espace avant le 31 mars.',
          'Rien d\'accroché ni de collé aux murs, cloisons ou structures du lieu.',
          'Allées, issues de secours et extincteurs toujours dégagés.',
          'Un seul adaptateur multiple par prise, câbles avec prise de terre.',
          'Vous êtes sur le stand pour la visite de sécurité, installation terminée.'
        ].map(function (t) { return h('li', { text: t }); })),
        lienGuide('votre-stand', 'Tout le détail dans le guide')]),
      carte('Vos souhaits', blocQuestions('stand', 'souhaits', m, s)),
      h('p', { class: 'aide-accueil' }, 'Le paiement de vos options et vos factures : ', h('a', { href: '#/paiements', text: 'Mes paiements' })));

    return h('div', { class: 'pile' },
      entetePage('Étape 2 · ' + (esp ? esp.nom : 'Espace à confirmer'), 'Mon stand et mes options'),
      bandeauVerrou(),
      enteteSection('stand'),
      avisBrouillon('options', s),
      carteEspace(e),
      legendeRequis(),
      figes ? h('p', { class: 'discret', text: 'Vos options et votre stand sont figés depuis le ' + dOpt + '. La facture des options suit.' }) : null,
      h('div', { class: 'deux-colonnes' }, colonne, h('aside', { class: 'colonne-cote', 'aria-label': 'Votre panier' }, panierCote)),
      barreEnregistrer('Enregistrer mon stand', function () {
        var liste = Object.keys(m.options).filter(function (k) { return m.options[k] > 0 && cat.some(function (c) { return c.code === k; }); })
          .map(function (k) { return { code: k, quantite: m.options[k] }; });
        return sauverSection('options', { options: liste }, m.reponses, 'stand');
      }, 'stand', panierBarre)
    );
  }

  // ================================================================== Mon profil
  // Recherche d'entreprise (API publique et gratuite de l'État, sans clé) : on n'envoie que ce que l'exposant tape.
  var API_ENTREPRISES = 'https://recherche-entreprises.api.gouv.fr/search';
  var NATURES = { '1000': 'Entrepreneur individuel', '5499': 'SARL', '5498': 'EURL', '5410': 'SARL', '5710': 'SAS', '5720': 'SASU', '5599': 'SA', '5505': 'SA',
    '5202': 'SNC', '6540': 'SCI', '5306': 'SCS', '5785': 'SELAS', '5385': 'SELARL', '9220': 'Association déclarée', '9210': 'Association non déclarée', '6316': 'CUMA', '6317': 'Société coopérative agricole', '5560': 'SCOP SA', '5460': 'SCOP SARL' };
  function casse(t) {
    return String(t || '').toLowerCase().replace(/(^|[\s'’(-])([a-zàâäéèêëîïôöùûüç])/g, function (m0, sep, l, pos) { return sep + l.toUpperCase(); })
      .replace(/\b(De|Des|Du|La|Le|Les|Et|En|Sur|Sous|Aux|Au|A)\b/g, function (w, x, pos) { return pos === 0 ? w : w.toLowerCase(); })
      .replace(/\bD'|\bL'/g, function (w) { return w.toLowerCase(); });
  }
  function tvaDepuisSiren(siren) {
    if (!/^\d{9}$/.test(siren)) return '';
    var cle = (12 + 3 * (Number(siren) % 97)) % 97;
    return 'FR' + (cle < 10 ? '0' : '') + cle + siren;
  }
  // Clé de Luhn du SIRET (exception de La Poste : somme des chiffres multiple de 5)
  function siretValide(v) {
    if (!/^\d{14}$/.test(v)) return false;
    if (v.slice(0, 9) === '356000000') return v.split('').reduce(function (t, c) { return t + Number(c); }, 0) % 5 === 0;
    var t = 0;
    for (var i = 0; i < 14; i++) { var n = Number(v[13 - i]); if (i % 2) { n *= 2; if (n > 9) n -= 9; } t += n; }
    return t % 10 === 0;
  }
  function entrepriseDepuis(r) {
    var sg = r.siege || {};
    var masque = function (x) { return !x || /\[ND\]/.test(x); };
    var rue = [sg.numero_voie, sg.indice_repetition, sg.type_voie, sg.libelle_voie].filter(Boolean).join(' ');
    var siren = r.siren || '';
    return {
      raison_sociale: r.nom_raison_sociale || r.nom_complet || '',
      siret: sg.siret || '',
      statut_juridique: NATURES[r.nature_juridique] || '',
      adresse_facturation: masque(rue) ? '' : casse(rue) + (sg.complement_adresse && !masque(sg.complement_adresse) ? ', ' + casse(sg.complement_adresse) : ''),
      code_postal: masque(sg.code_postal) ? '' : (sg.code_postal || ''),
      commune: masque(sg.libelle_commune) ? '' : casse(sg.libelle_commune || ''),
      tva_intra: (Array.isArray(r.tva) && r.tva[0]) || tvaDepuisSiren(siren)
    };
  }

  // Champ de recherche au clavier (combobox) : délai avant envoi, flèches, Entrée, Échap, « aucun résultat »
  function rechercheEntreprise(surChoix) {
    var id = 'rech' + (++compteurId), idListe = id + '-liste';
    var input = h('input', { type: 'search', id: id, role: 'combobox', 'aria-autocomplete': 'list', 'aria-expanded': 'false', 'aria-controls': idListe,
      autocomplete: 'off', enterkeyhint: 'search', placeholder: 'Nom de votre entreprise ou SIRET', maxlength: 120, disabled: lecture() });
    var liste = h('ul', { id: idListe, class: 'rech-liste cache', role: 'listbox', 'aria-label': 'Entreprises trouvées' });
    var etatRech = h('div', { class: 'rech-etat discret', 'aria-live': 'polite' });
    var resultats = [], actif = -1, minuteur = null, ctrl = null;
    function fermer() { liste.classList.add('cache'); input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); actif = -1; }
    function surligner(i) {
      actif = i;
      Array.prototype.forEach.call(liste.children, function (li, k) { li.setAttribute('aria-selected', k === i ? 'true' : 'false'); });
      if (i >= 0 && liste.children[i]) { input.setAttribute('aria-activedescendant', liste.children[i].id); liste.children[i].scrollIntoView({ block: 'nearest' }); }
    }
    function choisir(i) {
      var r = resultats[i]; if (!r) return;
      fermer(); input.value = '';
      etatRech.textContent = '';
      surChoix(entrepriseDepuis(r), r);
    }
    function afficherResultats() {
      remplacer(liste, resultats.map(function (r, i) {
        var sg = r.siege || {};
        var siret = (sg.siret || '').replace(/^(\d{3})(\d{3})(\d{3})(\d{5})$/, '$1 $2 $3 $4');
        return h('li', { id: idListe + '-' + i, role: 'option', 'aria-selected': 'false',
          onmousedown: function (ev) { ev.preventDefault(); }, onclick: function () { choisir(i); } },
          h('b', { text: r.nom_raison_sociale || r.nom_complet || 'Entreprise' }),
          h('span', { text: [siret ? 'SIRET ' + siret : null, [sg.code_postal, casse(sg.libelle_commune || '')].filter(Boolean).join(' ')].filter(Boolean).join(' · ') }));
      }));
      liste.classList.toggle('cache', !resultats.length);
      input.setAttribute('aria-expanded', resultats.length ? 'true' : 'false');
      actif = -1;
    }
    async function chercher(texte) {
      if (ctrl) ctrl.abort();
      ctrl = window.AbortController ? new AbortController() : null;
      etatRech.textContent = 'Recherche…';
      var chiffres = texte.replace(/\s/g, '');
      var q = /^\d{9}(\d{5})?$/.test(chiffres) ? chiffres : texte;
      try {
        var rep = await fetch(API_ENTREPRISES + '?q=' + encodeURIComponent(q) + '&per_page=6&page=1', { signal: ctrl ? ctrl.signal : undefined, credentials: 'omit', referrerPolicy: 'no-referrer', headers: { Accept: 'application/json' } });
        if (!rep.ok) throw new Error('http ' + rep.status);
        var d = await rep.json();
        if (input.value.trim() !== texte) return;
        resultats = (d.results || []).filter(function (r) { return r.etat_administratif !== 'C'; }).slice(0, 6);
        afficherResultats();
        etatRech.textContent = resultats.length ? pluriel(resultats.length, 'résultat') + ' : choisissez votre entreprise (flèches et Entrée au clavier).'
          : 'Aucune entreprise trouvée. Vérifiez l\'orthographe, essayez votre SIRET, ou remplissez les cases ci-dessous.';
      } catch (er) {
        if (er && er.name === 'AbortError') return;
        resultats = []; afficherResultats();
        etatRech.textContent = 'La recherche ne répond pas pour le moment : remplissez les cases ci-dessous.';
      }
    }
    input.addEventListener('input', function () {
      clearTimeout(minuteur);
      var t = input.value.trim();
      if (t.length < 3) { if (ctrl) ctrl.abort(); resultats = []; afficherResultats(); etatRech.textContent = t.length ? 'Encore quelques lettres…' : ''; return; }
      minuteur = setTimeout(function () { chercher(t); }, 350);
    });
    input.addEventListener('keydown', function (ev) {
      if (ev.key === 'ArrowDown' && resultats.length) { ev.preventDefault(); if (liste.classList.contains('cache')) afficherResultats(); surligner(Math.min(actif + 1, resultats.length - 1)); }
      else if (ev.key === 'ArrowUp' && resultats.length) { ev.preventDefault(); surligner(Math.max(actif - 1, 0)); }
      else if (ev.key === 'Enter') { ev.preventDefault(); if (resultats.length) choisir(actif >= 0 ? actif : 0); }
      else if (ev.key === 'Escape') { fermer(); }
    });
    input.addEventListener('blur', function () { setTimeout(fermer, 150); });
    return h('div', { class: 'champ rech' },
      h('label', { for: id, text: 'Retrouver votre entreprise' }),
      h('div', { class: 'aide', text: 'Tapez son nom ou son SIRET : les cases se remplissent toutes seules. Seul ce que vous tapez est envoyé à l\'annuaire public des entreprises.' }),
      h('div', { class: 'rech-zone' }, input, liste), etatRech);
  }

  function pageCoordonnees() {
    var f = etat.fiche, e = f.exposant;
    var cles = ['responsable_prenom', 'responsable_nom', 'telephone', 'email', 'raison_sociale', 'statut_juridique', 'siret', 'tva_intra', 'adresse_facturation', 'ville'];
    var init = {}; cles.forEach(function (k) { init[k] = e[k] === null || e[k] === undefined ? '' : String(e[k]); });
    // Profil d'avant la séparation : le premier mot de « responsable » sert de prénom, le reste de nom
    if (!init.responsable_prenom && !init.responsable_nom && e.responsable) {
      var mots = String(e.responsable).trim().split(/\s+/); init.responsable_prenom = mots.shift() || ''; init.responsable_nom = mots.join(' ');
    }
    var s = modeleSection('identite', init), m = s.m;
    // « ville » garde le code postal et la commune ensemble (« 01000 Bourg-en-Bresse ») : deux cases à l'écran
    var cp0 = (String(m.ville || '').match(/^\s*(\d{5})\s*(.*)$/) || []);
    var lieu = { cp: cp0[1] || '', commune: cp0[1] ? cp0[2] : String(m.ville || '') };
    var champs = {};
    var c = function (k, o) {
      var el = champ(Object.assign({ valeur: m[k], surSaisie: function (v) { m[k] = v; s.sauver(); if (o.apres) o.apres(v); } }, o));
      champs[k] = el.querySelector('input,textarea');
      if (o.classe) el.classList.add(o.classe);
      return el;
    };
    var majVille = function () { m.ville = [lieu.cp.trim(), lieu.commune.trim()].filter(Boolean).join(' '); s.sauver(); };
    var cpEl = champ({ label: 'Code postal', requis: true, valeur: lieu.cp, max: 10, inputmode: 'numeric', autocomplete: 'postal-code', surSaisie: function (v) { lieu.cp = v; majVille(); } });
    var communeEl = champ({ label: 'Ville', requis: true, valeur: lieu.commune, max: 100, autocomplete: 'address-level2', surSaisie: function (v) { lieu.commune = v; majVille(); } });
    cpEl.classList.add('champ-cp'); communeEl.classList.add('champ-ville');
    var avisSiret = h('div', { class: 'aide', 'aria-live': 'polite' });
    var majSiret = function (v) {
      var x = String(v || '').replace(/\s/g, '');
      avisSiret.textContent = !x ? '14 chiffres, sur votre Kbis ou votre avis de situation.'
        : /^\d{14}$/.test(x) ? (siretValide(x) ? 'SIRET valide.' : 'Ce SIRET semble incorrect : vérifiez les chiffres.') : (/\D/.test(x) ? 'Uniquement des chiffres : ' : '') + x.replace(/\D/g, '').length + ' chiffre' + (x.replace(/\D/g, '').length > 1 ? 's' : '') + ' sur 14.';
      avisSiret.className = 'aide' + (/^\d{14}$/.test(x) && !siretValide(x) ? ' aide-alerte' : '');
    };
    var siretEl = c('siret', { requis: true, label: 'SIRET', max: 20, inputmode: 'numeric', classe: 'champ-siret', apres: majSiret });
    siretEl.appendChild(avisSiret); majSiret(m.siret);
    // Seuls les chiffres (et les espaces de lecture) entrent dans le SIRET
    (function (i) { if (i) i.addEventListener('input', function () { var v = i.value.replace(/[^\d ]/g, ''); if (v !== i.value) { i.value = v; m.siret = v; majSiret(v); } }); })(siretEl.querySelector('input'));
    var rempli = h('div', { 'aria-live': 'polite' });
    var recherche = rechercheEntreprise(function (x) {
      ['raison_sociale', 'siret', 'adresse_facturation', 'tva_intra'].forEach(function (k) { if (x[k]) { m[k] = x[k]; if (champs[k]) champs[k].value = x[k]; } });
      if (x.statut_juridique) { m.statut_juridique = x.statut_juridique; champs.statut_juridique.value = x.statut_juridique; }
      if (x.code_postal || x.commune) {
        lieu.cp = x.code_postal; lieu.commune = x.commune;
        cpEl.querySelector('input').value = lieu.cp; communeEl.querySelector('input').value = lieu.commune; majVille();
      }
      majSiret(m.siret); s.sauver();
      remplacer(rempli, h('div', { class: 'message message-ok', text: 'Informations reprises de l\'annuaire des entreprises : vérifiez-les, puis enregistrez.' }));
    });

    return h('div', { class: 'pile' },
      entetePage('Étape 1', 'Mon profil', 'Qui vous êtes et comment vous facturer. Votre profil reste d\'une édition à l\'autre : vous ne le remplissez qu\'une fois.'),
      bandeauVerrou(),
      enteteSection('coordonnees'),
      avisBrouillon('identite', s),
      legendeRequis(),
      carte('Contact', h('div', { class: 'grille-form' },
        c('responsable_prenom', { requis: true, label: 'Prénom du responsable', max: 60, autocomplete: 'given-name', classe: 'champ-moitie' }),
        c('responsable_nom', { requis: true, label: 'Nom du responsable', max: 60, autocomplete: 'family-name', classe: 'champ-moitie' }),
        c('telephone', { requis: true, label: 'Téléphone', type: 'tel', max: 30, autocomplete: 'tel', inputmode: 'tel', classe: 'champ-moitie' }),
        c('email', { requis: true, label: 'E-mail de contact', type: 'email', max: 200, autocomplete: 'email', classe: 'champ-moitie', aide: 'Peut être différent de votre adresse de connexion.' }))),
      carte('Facturation', [
        lecture() ? null : recherche, rempli,
        h('div', { class: 'grille-form' },
          c('raison_sociale', { requis: true, label: 'Raison sociale', max: 200, autocomplete: 'organization', classe: 'champ-plein' }),
          siretEl,
          c('statut_juridique', { label: 'Forme juridique (facultatif)', max: 100, placeholder: 'SAS, SARL, EI…', classe: 'champ-forme' }),
          c('adresse_facturation', { requis: true, label: 'Adresse du siège', max: 500, autocomplete: 'street-address', classe: 'champ-plein', placeholder: 'Numéro et rue' }),
          cpEl, communeEl,
          c('tva_intra', { label: 'TVA intracommunautaire', max: 30, classe: 'champ-tva', placeholder: 'FR00123456789', aide: 'Laissez vide si vous n\'êtes pas assujetti à la TVA.' }))]),
      carteAcces(f),
      barreEnregistrer('Enregistrer mon profil', function () {
        var d = copie(m);
        d.siret = String(d.siret || '').replace(/\s/g, '');
        if (d.siret && !(/^\d{14}$/.test(d.siret) && siretValide(d.siret))) {
          var i = siretEl.querySelector('input'); if (i) i.focus();
          throw new Error(/^\d{14}$/.test(d.siret) ? 'Ce SIRET semble incorrect : vérifiez les 14 chiffres sur votre Kbis.' : 'Le SIRET compte 14 chiffres : vous en avez saisi ' + d.siret.replace(/\D/g, '').length + '.');
        }
        d.tva_intra = String(d.tva_intra || '').replace(/\s/g, '').toUpperCase();
        d.responsable_prenom = String(d.responsable_prenom || '').trim(); d.responsable_nom = String(d.responsable_nom || '').trim();
        return sauverSection('identite', d);
      }, 'coordonnees')
    );
  }

  // Les personnes qui ont accès à l'espace : jusqu'à 3, ajoutées par l'exposant lui-même (aucun e-mail envoyé)
  var LIEN_ESPACE = 'https://espace.flore-festival.fr';
  function carteAcces(f) {
    var e = f.exposant, liste = e.emails_acces || [], moi = (etat.moi || '').toLowerCase();
    var msg = h('div', { 'aria-live': 'polite' });
    var gerer = !etat.apercu && !!api.ajouterAcces;
    var ligne = function (a) {
      var actions = h('span', { class: 'actions' });
      var retirer = gerer && a !== moi && liste.length > 1 ? h('button', { type: 'button', class: 'bouton-danger', text: 'Retirer', onclick: function () {
        remplacer(actions,
          h('button', { type: 'button', class: 'bouton-danger', text: 'Confirmer le retrait', onclick: async function (ev) {
            ev.target.disabled = true;
            try { var r = await api.retirerAcces(a); etat.fiche = r.fiche; afficher(true); toast('Accès retiré'); }
            catch (er) { ev.target.disabled = false; remplacer(msg, h('div', { class: 'message message-erreur', role: 'alert', text: messageErreur(er) })); }
          } }),
          h('button', { type: 'button', class: 'bouton-lien', text: 'Annuler', onclick: function () { remplacer(actions, retirer); } }));
      } }) : null;
      remplacer(actions, retirer || '');
      return h('li', { class: 'fichier' }, h('span', { class: 'fichier-nom', text: a }), a === moi ? pastille('attente', 'Vous') : null, actions);
    };
    var ajout = null;
    if (gerer && liste.length < 3) {
      var champEmail = h('input', { type: 'email', id: 'acces-nouveau', autocomplete: 'off', inputmode: 'email', maxlength: 200, placeholder: 'prenom@exemple.fr' });
      var bouton = h('button', { type: 'button', class: 'bouton bouton-secondaire', text: 'Ajouter' });
      var lancer = async function () {
        var v = champEmail.value.trim();
        remplacer(msg);
        if (!v) { champEmail.focus(); return; }
        bouton.disabled = true;
        try {
          var r = await api.ajouterAcces(v);
          etat.fiche = r.fiche; etat.accesAjoute = v.replace(/\s/g, '').toLowerCase();
          afficher(true); toast('Accès ajouté');
        } catch (er) { bouton.disabled = false; remplacer(msg, h('div', { class: 'message message-erreur', role: 'alert', text: messageErreur(er) })); }
      };
      bouton.addEventListener('click', lancer);
      champEmail.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); lancer(); } });
      ajout = h('div', { class: 'champ' }, h('label', { for: 'acces-nouveau', text: 'Ajouter un collègue (' + (3 - liste.length) + ' place' + (3 - liste.length > 1 ? 's' : '') + ' restante' + (3 - liste.length > 1 ? 's' : '') + ')' }),
        h('div', { class: 'ligne-ajout' }, champEmail, bouton));
    }
    var nouveau = etat.accesAjoute && liste.indexOf(etat.accesAjoute) >= 0 ? etat.accesAjoute : null;
    etat.accesAjoute = null;
    var prevenir = nouveau ? h('div', { class: 'message message-ok pile', style: 'gap:8px' },
      h('p', null, h('b', { text: nouveau }), ' a maintenant accès. Prévenez-le : il se connecte sur espace.flore-festival.fr avec cette adresse et reçoit un code. Aucun e-mail ne part de notre côté.'),
      h('div', { class: 'actions' }, h('button', { type: 'button', class: 'bouton bouton-secondaire', text: 'Copier le lien', onclick: function () { copierTexte(LIEN_ESPACE, 'Lien copié'); } }))) : null;
    return carte('Les personnes qui ont accès', [
      h('p', { text: 'Jusqu\'à 3 personnes de votre structure peuvent se connecter à cet espace, chacune avec sa propre adresse : elles voient et complètent le même dossier.' }),
      h('ul', { class: 'fichiers' }, liste.map(ligne)),
      prevenir, ajout, msg,
      etat.apercu ? h('p', { class: 'discret', text: 'Vue FLORE : l\'équipe modifie ces adresses depuis la fiche du Dashboard.' })
        : liste.length >= 3 ? h('p', { class: 'discret', text: 'Les 3 places sont prises. Retirez une adresse pour en ajouter une autre.' })
        : h('p', { class: 'discret', text: 'Vous ne pouvez pas retirer votre propre adresse : un collègue peut le faire, ou écrivez-nous.' })]);
  }

  // ================================================================== Code promo de billetterie
  // Créé par FLORE dans Weezevent pour chaque exposant (exposants.code_promo, lecture seule ici), à partager à sa communauté
  var LIEN_BILLETTERIE = 'https://flore-festival.fr';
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
      return h('section', { class: 'bonus', 'aria-label': 'Bonus : votre code promo' },
        h('p', null, h('span', { class: 'bonus-marque', text: 'Bonus' }), ' Votre code promo pour votre communauté arrive bientôt ici, avec un message prêt à poster. Rien à faire de votre côté.'));
    }
    var message = messageCodePromo(code, note);
    return h('section', { class: 'carte code-promo', 'aria-labelledby': 't-code-promo' },
      h('h2', { id: 't-code-promo' }, h('span', { class: 'bonus-marque', text: 'Bonus' }), ' Votre code promo'),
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

  // ================================================================== Ma communication
  // Un seul texte de présentation : rangé dans texte_long (800 caractères, lu par la fiche publique), et un extrait
  // automatique dans texte_court (300 caractères) pour les endroits qui veulent un texte court (visuels, Dashboard).
  var MAX_TEXTE = 800, MAX_COURT = 300, MAX_NOM = 60;
  function texteUnique(court, long) {
    var c = String(court || '').trim(), l = String(long || '').trim();
    if (!l) return c;
    if (!c) return l;
    var plat = function (t) { return t.replace(/\s+/g, ' ').toLowerCase(); };
    if (plat(l).indexOf(plat(c).replace(/…$/, '')) >= 0) return l;
    if (plat(c).indexOf(plat(l)) >= 0) return c;
    return c + '\n\n' + l;
  }
  function extrait(t) {
    var x = String(t || '').replace(/\s+/g, ' ').trim();
    if (x.length <= MAX_COURT) return x;
    var coupe = x.slice(0, MAX_COURT);
    var fin = Math.max(coupe.lastIndexOf('. '), coupe.lastIndexOf('! '), coupe.lastIndexOf('? '));
    if (fin >= 80) return coupe.slice(0, fin + 1);
    return coupe.slice(0, MAX_COURT - 1).replace(/\s+\S*$/, '') + '…';
  }
  function nomPropre(v) { return String(v || '').replace(/\s+/g, ' ').trim(); }

  function pageCommunication() {
    var f = etat.fiche, e = f.exposant;
    var cles = ['nom_affiche', 'instagram', 'site', 'facebook', 'tiktok', 'contact_public_tel', 'contact_public_email'];
    var init = {}; cles.forEach(function (k) { init[k] = e[k] || ''; });
    init.texte = texteUnique(e.texte_court, e.texte_long);
    init.autorisation_visuels = !!e.autorisation_visuels;
    init.autres_liens = (e.autres_liens || []).map(function (x) { return { type: x.type || 'autre', url: x.url || '' }; });
    // Un nom déjà enregistré est considéré comme vérifié ; le modifier demande de cocher de nouveau
    init.nom_verifie = !!nomPropre(e.nom_affiche);
    init.couleur_fiche = e.couleur_fiche || '';
    init.couverture_point = e.couverture_point || '';
    init.lieu = Object.assign({ type: '', nom: '', adresse: '', code_postal: '', ville: '', google_maps: '' }, e.lieu_physique || {});
    init.guide_accord = !!e.guide_accord;
    var s = modeleSection('communication', init), m = s.m;
    var esp = ESPACES[e.espace];
    var logo = fichiersDe('logo')[0];
    var logoImg = null;
    var photos = fichiersDe('photo');

    // ---- Photo de couverture : aperçu téléphone et ordinateur, point à garder visible
    var couv = fichiersDe('couverture')[0], couvUrl = null, couvInfo = h('div', { 'aria-live': 'polite' });
    var couvChoix = h('div'), couvApercus = h('div', { class: 'couv-apercus' });
    function pointXY() { var r = /^(\d+)% (\d+)%$/.exec(m.couverture_point || ''); return r ? [+r[1], +r[2]] : [50, 50]; }
    function rendreCouv() {
      if (!couvUrl) return;
      var xy = pointXY(), pos = xy[0] + '% ' + xy[1] + '%';
      var img = h('img', { src: couvUrl, alt: 'Votre photo de couverture : touchez ce qui doit rester visible' });
      var repere = h('span', { class: 'couv-repere', style: 'left:' + xy[0] + '%;top:' + xy[1] + '%' });
      var zone = h('div', { class: 'couv-zone' + (lecture() ? '' : ' active') }, img, repere);
      if (!lecture()) zone.addEventListener('click', function (ev) {
        var b = img.getBoundingClientRect();
        var x = Math.round(Math.max(0, Math.min(100, (ev.clientX - b.left) / b.width * 100)));
        var y = Math.round(Math.max(0, Math.min(100, (ev.clientY - b.top) / b.height * 100)));
        m.couverture_point = x + '% ' + y + '%'; s.sauver(); rendreCouv(); majApercu();
      });
      img.addEventListener('load', function () {
        var w = img.naturalWidth, hh = img.naturalHeight;
        remplacer(couvInfo, w < 1200 || !hh || w / hh < 1.3
          ? h('div', { class: 'message message-info', text: 'Cette photo est ' + (w / hh < 1.3 ? 'verticale ou carrée' : 'un peu petite') + ' : votre fiche affichera un fond flouté tiré de cette photo, c\'est prévu pour. Pour une couverture en grand, choisissez une photo horizontale d\'au moins 1 200 px de large.' })
          : null);
      }, { once: true });
      remplacer(couvChoix, h('div', { class: 'pile', style: 'gap:8px' },
        lecture() ? null : h('p', { class: 'discret', text: 'Touchez sur la photo ce qui doit toujours rester visible : votre vitrine, un produit, un visage.' }), zone));
      remplacer(couvApercus, [['Sur téléphone', 'tel'], ['Sur ordinateur', 'ordi']].map(function (o) {
        return h('figure', { class: 'couv-apercu ' + o[1] },
          h('div', { class: 'couv-cadre', style: 'background-image:url("' + couvUrl + '");background-position:' + pos }),
          h('figcaption', { class: 'discret', text: o[0] }));
      }));
    }
    if (couv) api.urlSignee(couv.chemin).then(function (u) { couvUrl = u; rendreCouv(); majApercu(); }).catch(function () {});

    // ---- Couleur de la fiche (facultative) : celle du logo par défaut, toujours assez foncée pour rester lisible
    function lum(hex) {
      var c = [1, 3, 5].map(function (k) { var v = parseInt(hex.substr(k, 2), 16) / 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); });
      return .2126 * c[0] + .7152 * c[1] + .0722 * c[2];
    }
    function lisible(hex) {
      if (!/^#[0-9a-f]{6}$/i.test(hex || '')) return null;
      var r = parseInt(hex.substr(1, 2), 16), g = parseInt(hex.substr(3, 2), 16), b = parseInt(hex.substr(5, 2), 16), k = 1;
      var hx = function (v) { return ('0' + Math.round(v).toString(16)).slice(-2); };
      var cur = hex.toLowerCase();
      while (1.05 / (lum(cur) + .05) < 4.5 && k > .05) { k -= .04; cur = '#' + hx(r * k) + hx(g * k) + hx(b * k); }
      return cur;
    }
    var PALETTE = [['#2f6b55', 'Vert sapin'], ['#1f4e79', 'Bleu'], ['#2d5f6e', 'Bleu canard'], ['#7a2e3a', 'Bordeaux'],
                   ['#8a4b14', 'Caramel'], ['#5b3f86', 'Violet'], ['#6b5b2e', 'Olive'], ['#3a3a3a', 'Anthracite']];
    var couleursLogo = [], zoneCouleur = h('div', { class: 'pile', style: 'gap:10px' });
    function couleurActive() { return lisible(m.couleur_fiche) || couleursLogo[0] || '#15395b'; }
    function rendreCouleur() {
      var pastille = function (hex, nom, valeur) {
        var actif = (m.couleur_fiche || '') === valeur;
        return h('button', { type: 'button', class: 'teinte' + (valeur ? '' : ' auto'), 'aria-pressed': String(actif), title: nom, 'aria-label': nom, disabled: lecture(),
          style: hex ? 'background:' + hex : null, onclick: function () { m.couleur_fiche = valeur; s.sauver(); rendreCouleur(); majApercu(); } },
          valeur ? null : h('span', { text: 'Auto' }));
      };
      var idAutre = 'coul' + (++compteurId);
      var ajustee = m.couleur_fiche && lisible(m.couleur_fiche) !== m.couleur_fiche.toLowerCase();
      remplacer(zoneCouleur,
        couleursLogo.length ? h('div', { class: 'pile', style: 'gap:6px' }, h('span', { class: 'prod-ligne-titre', text: 'Tirées de votre logo' }),
          h('div', { class: 'teintes' }, pastille(null, 'Automatique : la couleur de votre logo', ''), couleursLogo.map(function (c) { return pastille(c, 'Couleur de votre logo ' + c, c); }))) : null,
        h('div', { class: 'pile', style: 'gap:6px' }, h('span', { class: 'prod-ligne-titre', text: couleursLogo.length ? 'Ou une teinte de notre palette' : 'Une teinte de notre palette' }),
          h('div', { class: 'teintes' }, couleursLogo.length ? null : pastille(null, 'Automatique', ''), PALETTE.map(function (c) { return pastille(c[0], c[1], c[0]); }))),
        h('div', { class: 'champ champ-court' }, h('label', { for: idAutre, text: 'Ou votre couleur exacte' }),
          h('input', { type: 'color', id: idAutre, class: 'teinte-libre', value: lisible(m.couleur_fiche) || '#15395b', disabled: lecture(), onchange: function (ev) { m.couleur_fiche = ev.target.value.toLowerCase(); s.sauver(); rendreCouleur(); majApercu(); } })),
        ajustee ? h('p', { class: 'discret', text: 'Légèrement assombrie sur votre fiche, pour que le texte reste lisible sur fond blanc.' }) : null);
    }
    // Couleurs du logo : lues dans le navigateur (fichier privé, jamais envoyé ailleurs)
    function couleursDuLogo(url) {
      return fetch(url).then(function (r) { return r.blob(); }).then(createImageBitmap).then(function (bmp) {
        var cv = document.createElement('canvas'); cv.width = cv.height = 32;
        var cx = cv.getContext('2d'); cx.drawImage(bmp, 0, 0, 32, 32);
        var px = cx.getImageData(0, 0, 32, 32).data, cases = {};
        for (var i = 0; i < px.length; i += 4) {
          if (px[i + 3] < 200) continue;
          var r = px[i], g = px[i + 1], b = px[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b);
          if (mx - mn < 40 || mx < 40 || mn > 225) continue;
          var hue = mx === r ? ((g - b) / (mx - mn) + 6) % 6 : mx === g ? (b - r) / (mx - mn) + 2 : (r - g) / (mx - mn) + 4;
          var k = Math.floor(hue * 2);
          cases[k] = cases[k] || [0, 0, 0, 0]; cases[k][0] += r; cases[k][1] += g; cases[k][2] += b; cases[k][3]++;
        }
        var hx = function (v) { return ('0' + Math.round(v).toString(16)).slice(-2); };
        return Object.keys(cases).map(function (k) { return cases[k]; }).filter(function (c) { return c[3] >= 6; })
          .sort(function (a, b) { return b[3] - a[3]; }).slice(0, 3)
          .map(function (c) { return lisible('#' + hx(c[0] / c[3]) + hx(c[1] / c[3]) + hx(c[2] / c[3])); });
      });
    }
    rendreCouleur();

    // ---- Où vous trouver toute l'année : uniquement ce que l'exposant déclare, jamais d'horaires
    var TYPES_LIEU = [['boutique', 'Une boutique ou une épicerie'], ['restaurant', 'Un restaurant, un salon de thé ou un café'],
                      ['atelier', 'Un atelier ouvert au public'], ['marches', 'Sur les marchés'],
                      ['en_ligne', 'En ligne uniquement'], ['magasins', 'Dans des magasins qui revendent mes produits']];
    var AVEC_ADRESSE = ['boutique', 'restaurant', 'atelier'];
    var GMAPS = /^https:\/\/(www\.google\.[a-z.]+\/maps|maps\.google\.[a-z.]+|maps\.app\.goo\.gl|goo\.gl\/maps|g\.page)\/\S*$/i;
    var zoneLieu = h('div', { class: 'pile' });
    function rendreLieu() {
      var L = m.lieu, adr = AVEC_ADRESSE.indexOf(L.type) >= 0;
      var lc = function (k, o) { return champ(Object.assign({ valeur: L[k] || '', surSaisie: function (v) { L[k] = v; s.sauver(); } }, o)); };
      remplacer(zoneLieu,
        h('div', { class: 'prod-pastilles', role: 'group', 'aria-label': 'Où vous trouver' }, TYPES_LIEU.map(function (o) {
          return h('button', { type: 'button', class: 'prod-pastille', 'aria-pressed': String(L.type === o[0]), disabled: lecture(), onclick: function () {
            L.type = L.type === o[0] ? '' : o[0]; s.sauver(); rendreLieu();
          } }, o[1]);
        })),
        adr ? h('div', { class: 'pile' },
          lc('nom', { label: 'Nom du lieu, s\'il diffère de votre nom affiché', max: 120 }),
          lc('adresse', { label: 'Adresse', max: 200, autocomplete: 'street-address', placeholder: 'Numéro et rue' }),
          h('div', { class: 'grille-2' }, lc('code_postal', { label: 'Code postal', max: 12, inputmode: 'numeric', autocomplete: 'postal-code' }), lc('ville', { label: 'Ville', max: 120, autocomplete: 'address-level2' })),
          lc('google_maps', { label: 'Lien de votre fiche Google Maps (facultatif)', max: 500, inputmode: 'url', placeholder: 'https://maps.app.goo.gl/…',
            aide: 'Sur Google Maps, ouvrez votre établissement, touchez Partager, puis copiez le lien. Le public y trouvera vos horaires à jour : FLORE ne les affiche jamais elle-même.' }))
          : L.type === 'marches' ? lc('nom', { label: 'Vos marchés (facultatif)', max: 120, placeholder: 'Par exemple : marché de la Croix-Rousse, le samedi' })
          : null,
        L.type ? h('label', { class: 'case' }, h('input', { type: 'checkbox', checked: !!m.guide_accord, disabled: lecture(), onchange: function (ev) { m.guide_accord = ev.target.checked; s.sauver(); } }),
          h('span', { text: 'J\'accepte que FLORE présente aussi cette adresse dans son Guide des bonnes adresses sans gluten et sans lactose.' })) : null);
    }
    rendreLieu();

    // ---- Autres liens : LinkedIn, YouTube, Pinterest ou autre, 4 au plus
    var TYPES_LIENS = [['linkedin', 'LinkedIn'], ['youtube', 'YouTube'], ['pinterest', 'Pinterest'], ['autre', 'Autre lien']];
    var zoneLiens = h('div', { class: 'pile', style: 'gap:10px' });
    function rendreLiens() {
      remplacer(zoneLiens, m.autres_liens.map(function (l, i) {
        var idT = 'lt' + (++compteurId), idU = 'lu' + (++compteurId);
        return h('div', { class: 'ligne-lien' },
          h('div', { class: 'champ' }, h('label', { for: idT, text: 'Réseau' }),
            h('select', { id: idT, disabled: lecture(), onchange: function (ev) { l.type = ev.target.value; s.sauver(); } },
              TYPES_LIENS.map(function (o) { var opt = h('option', { value: o[0], text: o[1] }); if (l.type === o[0]) opt.selected = true; return opt; }))),
          h('div', { class: 'champ' }, h('label', { for: idU, text: 'Adresse' }),
            h('input', { type: 'url', id: idU, value: l.url, maxlength: 300, inputmode: 'url', placeholder: 'https://', disabled: lecture(), oninput: function (ev) { l.url = ev.target.value; s.sauver(); } })),
          lecture() ? h('span') : h('button', { type: 'button', class: 'bouton-danger', text: 'Retirer', 'aria-label': 'Retirer le lien ' + (i + 1), onclick: function () { m.autres_liens.splice(i, 1); s.sauver(); rendreLiens(); } }));
      }), lecture() || m.autres_liens.length >= 4 ? null : h('button', { type: 'button', class: 'bouton bouton-secondaire', text: '+ Ajouter un lien', onclick: function () {
        m.autres_liens.push({ type: 'linkedin', url: '' }); s.sauver(); rendreLiens();
        var u = zoneLiens.querySelectorAll('input[type="url"]'); if (u.length) u[u.length - 1].focus();
      } }));
    }
    rendreLiens();

    // ---- Nom affiché : grand champ, aperçu en direct, compteur, case de vérification
    var idNom = 'nom' + (++compteurId);
    var nomInput = h('input', { type: 'text', id: idNom, class: 'champ-nom', value: m.nom_affiche, maxlength: MAX_NOM, disabled: lecture(),
      autocomplete: 'organization', autocapitalize: 'off', spellcheck: 'false', 'aria-describedby': idNom + '-aide' });
    var nomCompteur = h('div', { class: 'compteur', 'aria-live': 'polite' });
    var nomConseil = h('div', { class: 'aide', 'aria-live': 'polite' });
    var panneau = h('div', { class: 'apercu-panneau', 'aria-hidden': 'true' });
    // Adresse de la fiche sur le site : tirée du nom, définitive dès la mise en ligne (fixée par la base)
    var adresseNom = h('b', { class: 'adresse-nom', text: e.url_publique ? 'flore-festival.fr/nos-exposants/' + e.url_publique + '/' : '' });
    var caseNom = h('input', { type: 'checkbox', checked: !!m.nom_verifie, disabled: lecture(), onchange: function (ev) { m.nom_verifie = ev.target.checked; s.sauver(); } });
    function majNom() {
      var v = m.nom_affiche || '';
      nomCompteur.textContent = v.length + ' / ' + MAX_NOM;
      var conseils = [];
      if (/\s{2,}|^\s|\s$/.test(v)) conseils.push('Les espaces en trop seront retirés.');
      if (v.length > 3 && v === v.toUpperCase() && /[A-Z]/.test(v)) conseils.push('Votre nom est tout en majuscules : il s\'affichera exactement ainsi.');
      nomConseil.textContent = conseils.join(' ');
      panneau.textContent = nomPropre(v) || 'Votre nom';
      panneau.classList.toggle('vide', !nomPropre(v));
      if (!e.url_publique) adresseNom.textContent = 'flore-festival.fr/nos-exposants/' + (slugPublic(nomPropre(v)) || '…') + '/';
    }
    nomInput.addEventListener('input', function (ev) {
      m.nom_affiche = ev.target.value;
      if (m.nom_verifie) { m.nom_verifie = false; caseNom.checked = false; }
      s.sauver(); majNom(); majApercu();
    });

    // ---- Texte de présentation unique
    var idTexte = 'tx' + (++compteurId);
    var texte = h('textarea', { id: idTexte, rows: 7, maxlength: MAX_TEXTE + 200, disabled: lecture(), value: m.texte, 'aria-describedby': idTexte + '-aide' });
    var texteCompteur = h('div', { class: 'compteur', 'aria-live': 'polite' });
    var accroche = h('p', { class: 'discret accroche' });
    function majTexte() {
      var n = (m.texte || '').length;
      texteCompteur.textContent = n + ' / ' + MAX_TEXTE;
      texteCompteur.classList.toggle('trop', n > MAX_TEXTE);
      var x = extrait(m.texte);
      remplacer(accroche, x && x.length < (m.texte || '').replace(/\s+/g, ' ').trim().length
        ? [h('b', { text: 'Version courte, faite pour vous : ' }), x] : '');
    }
    texte.addEventListener('input', function (ev) { m.texte = ev.target.value; s.sauver(); majTexte(); majApercu(); });

    // ---- Aperçu de la fiche publique
    // Échantillon de couleur : les vrais éléments de la fiche qui prennent la couleur (plus d'aperçu « indicatif » de toute la fiche,
    // qui ne ressemblait pas assez à la vraie : produits, allergènes et mise en page n'y étaient pas)
    var echantillon = h('div');
    if (logo) api.urlSignee(logo.chemin).then(function (u) {
      couleursDuLogo(u).then(function (l) { couleursLogo = l.filter(Boolean); rendreCouleur(); majApercu(); }).catch(function () {});
    }).catch(function () {});
    function majApercu() {
      remplacer(echantillon, h('div', { class: 'echantillon', style: '--marque:' + couleurActive(), 'aria-label': 'Exemple des éléments de votre fiche dans cette couleur' },
        couv ? null : h('div', { class: 'ech-couv', text: 'Bandeau, sans photo de couverture' }),
        h('div', { class: 'ech-titre', text: 'Nos produits' }),
        h('div', { class: 'ech-ligne' }, h('span', { class: 'ech-bouton', text: 'Voir sur le plan' }), h('span', { class: 'ech-bouton second', text: 'Itinéraire' })),
        h('div', { class: 'ech-ligne' }, h('span', { class: 'ech-puce', text: 'Lait' }), h('span', { class: 'ech-puce off', text: 'Œufs' }), h('a', { class: 'ech-lien', href: '#', onclick: function (ev) { ev.preventDefault(); }, text: 'Notre site' }))));
    }
    var c = function (k, o) { return champ(Object.assign({ valeur: m[k], surSaisie: function (v) { m[k] = v; s.sauver(); majApercu(); } }, o)); };
    majNom(); majTexte(); majApercu();

    var colonne = h('div', { class: 'pile' },
      carte(null, [h('h2', null, 'Votre nom affiché', marqueRequis()),
        h('div', { class: 'champ' },
          h('label', { for: idNom, text: 'Le nom sous lequel FLORE vous présente, exactement comme il doit s\'écrire' }),
          h('div', { class: 'aide', id: idNom + '-aide', text: 'Majuscules, accents, espaces : il apparaît tel quel sur le plan, le site et nos réseaux.' }),
          nomInput, nomCompteur, nomConseil),
        h('div', { class: 'adresse-fiche' }, h('span', { text: e.url_publique ? 'L\'adresse de votre fiche, définitive :' : 'L\'adresse de votre fiche sur le site :' }), adresseNom,
          h('small', { text: e.url_publique ? 'Changer de nom ne la change plus : vos QR codes et liens restent valables.' : 'Elle devient définitive dès la mise en ligne de votre fiche : vérifiez bien votre nom.' })),
        h('label', { class: 'case case-verif' }, caseNom, h('span', null, 'J\'ai vérifié l\'orthographe exacte de mon nom affiché.', marqueRequis()))]),
      carte(null, [h('h2', null, 'Votre texte de présentation', marqueRequis()),
        h('div', { class: 'champ' },
          h('label', { for: idTexte, text: 'Présentez votre stand en quelques lignes' }),
          h('div', { class: 'aide', id: idTexte + '-aide', text: 'Qui vous êtes, ce que vous proposez, ce qui vous rend unique. Les premières phrases servent d\'accroche.' }),
          texte, texteCompteur),
        accroche]),
      carte(null, [h('h2', null, 'Logo et photos', marqueRequis()),
        h('h3', { text: 'Logo' }),
        blocFichiers('logo', logo ? 'Remplacer le logo' : 'Envoyer mon logo', { vignettes: true, imagesSeules: true, aide: 'Carré, 1 000 × 1 000 px. PNG transparent accepté.' }),
        h('h3', { text: 'Photos (de 1 à 4)' }),
        blocFichiers('photo', 'Ajouter des photos', { vignettes: true, multiple: true, imagesSeules: true, photo: true, aide: 'Vos produits, votre stand, votre équipe. Horizontales, 2 000 × 1 500 px. Ajoutez-en une verticale (1 600 × 2 000 px) d\'un produit, de près et sans texte : elle pourra servir à vous annoncer sur Instagram et Facebook.' })]),
      carte(null, [h('h2', { text: 'Photo de couverture (facultatif)' }),
        h('p', { class: 'discret', text: 'Le grand bandeau en haut de votre fiche. Idéalement une photo horizontale : votre vitrine, votre stand, vos produits. Sans photo, votre fiche prend un fond à vos couleurs.' }),
        couv ? h('div', { class: 'pile' }, couvChoix, couvInfo, couvApercus, h('ul', { class: 'fichiers' }, ligneFichier(couv)),
            lecture() ? null : h('p', { class: 'discret', text: 'Pour la changer, supprimez d\'abord celle-ci.' }))
          : blocFichiers('couverture', 'Envoyer ma photo de couverture', { imagesSeules: true, photo: true, aide: 'Horizontale, 2 000 × 1 000 px.' })]),
      carte(null, [h('h2', { text: 'Couleur de votre fiche (facultatif)' }),
        h('p', { class: 'discret', text: 'Elle colore les liens, les boutons et le bandeau de votre fiche, pour qu\'elle vous ressemble. Sans choix, nous prenons la couleur de votre logo.' }),
        zoneCouleur, echantillon,
        h('p', { class: 'discret', text: 'Ce sont exactement les éléments de votre fiche qui prennent cette couleur.' })]),
      carte(null, [h('h2', { text: 'Où vous trouver toute l\'année ? (facultatif)' }),
        h('p', { class: 'discret', text: 'Après le festival, le public veut vous retrouver. Indiquez seulement ce qui est vrai toute l\'année : nous l\'affichons tel quel sur votre fiche, avec un bouton Itinéraire.' }),
        zoneLieu]),
      carte('Vos liens', [h('p', { class: 'discret', text: 'Tous facultatifs : remplissez ceux que vous utilisez, ils apparaîtront sur votre fiche.' }), h('div', { class: 'grille-2' },
        c('instagram', { label: 'Instagram', max: 200, placeholder: '@votrecompte' }),
        c('site', { label: 'Site internet', max: 300, inputmode: 'url', placeholder: 'https://' }),
        c('facebook', { label: 'Facebook', max: 300, placeholder: 'Lien de votre page' }),
        c('tiktok', { label: 'TikTok', max: 200, placeholder: '@votrecompte' }),
        c('contact_public_tel', { label: 'Téléphone affiché au public', type: 'tel', max: 30, inputmode: 'tel' }),
        c('contact_public_email', { label: 'E-mail affiché au public', type: 'email', max: 200 })), zoneLiens]),
      carte('Autorisation', h('label', { class: 'case' }, h('input', { type: 'checkbox', checked: m.autorisation_visuels, disabled: lecture(), onchange: function (ev) { m.autorisation_visuels = ev.target.checked; s.sauver(); } }),
        h('span', null, 'J\'autorise MG Entertainment / FLORE à utiliser mon nom, mon logo et mes photos, y compris celles de mes produits, pour la communication du festival : post collaboratif Instagram et Facebook, fiche sur le site, supports imprimés. Je garantis détenir les droits sur ces éléments.', marqueRequis()))),
      etat.equipe || /[?&]equipe\b/.test(location.search) ? carteVisuels() : null);

    return h('div', { class: 'pile' },
      entetePage('Étape 6 · Site et réseaux FLORE', 'Ma communication', 'Ces informations présentent votre stand sur le site de FLORE et dans le post collaboratif Instagram et Facebook. FLORE relit votre fiche avant de la mettre en ligne.'),
      bandeauVerrou(),
      enteteSection('communication'),
      avisBrouillon('communication', s),
      legendeRequis(),
      colonne,
      // Le code promo est un cadeau, pas une information à fournir : il vient après, en bonus
      carteCodePromo(),
      barreEnregistrer('Enregistrer ma communication', function () {
        var nom = nomPropre(m.nom_affiche), t = String(m.texte || '').trim();
        if (nom && !m.nom_verifie) { caseNom.focus(); throw new Error('Cochez « J\'ai vérifié l\'orthographe exacte de mon nom affiché » avant d\'enregistrer.'); }
        if (t.length > MAX_TEXTE) { texte.focus(); throw new Error('Votre texte de présentation dépasse ' + MAX_TEXTE + ' caractères : raccourcissez-le.'); }
        var d = {};
        cles.forEach(function (k) { d[k] = k === 'nom_affiche' ? nom : String(m[k] || '').trim(); });
        d.texte_long = t; d.texte_court = extrait(t);
        d.autorisation_visuels = !!m.autorisation_visuels;
        m.autres_liens.forEach(function (l) { var u = String(l.url || '').trim(); if (u && !/^[a-z]+:/i.test(u)) l.url = 'https://' + u.replace(/^\/+/, ''); });
        var mauvais = m.autres_liens.filter(function (l) { var u = String(l.url || '').trim(); return u && !/^https?:\/\/\S+$/i.test(u); });
        if (mauvais.length) throw new Error('Chaque lien commence par https:// : vérifiez ' + (mauvais.length > 1 ? 'vos liens' : 'votre lien') + '.');
        d.autres_liens = m.autres_liens.filter(function (l) { return String(l.url || '').trim(); }).map(function (l) { return { type: l.type, url: String(l.url).trim() }; });
        d.couleur_fiche = m.couleur_fiche || '';
        d.couverture_point = m.couverture_point || '';
        var L = {}, avecAdr = AVEC_ADRESSE.indexOf(m.lieu.type) >= 0;
        ['type', 'nom', 'adresse', 'code_postal', 'ville', 'google_maps'].forEach(function (k) { var v = String(m.lieu[k] || '').trim(); if (v) L[k] = v; });
        if (!avecAdr) { delete L.adresse; delete L.code_postal; delete L.ville; delete L.google_maps; if (m.lieu.type !== 'marches') delete L.nom; }
        if (L.google_maps && !GMAPS.test(L.google_maps)) throw new Error('Le lien Google Maps doit venir du bouton Partager de votre fiche Google (il commence par https://maps.app.goo.gl/ ou https://www.google.fr/maps/).');
        if (avecAdr && !L.adresse) throw new Error('Indiquez l\'adresse de votre lieu, ou retirez votre choix dans « Où vous trouver toute l\'année ? ».');
        d.lieu_physique = L;
        d.guide_accord = !!(m.lieu.type && m.guide_accord);
        return sauverSection('communication', d);
      }, 'communication')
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
          composition: x.composition || '', prix_public: x.prix_public === null || x.prix_public === undefined ? '' : x.prix_public, format_mini: !!x.format_mini,
          ingredients: (x.ingredients || []).map(function (g) { return { nom: g.nom, marque: g.marque || '', etiquette: g.etiquette || null }; }),
          emballe: !!x.emballe, etiquettes: (x.etiquettes || []).slice(),
          fabrication: x.fabrication || '', conservation: x.conservation || (x.frais ? 'frais' : ''),
          a_confirmer: !!x.a_confirmer, modifie_flore_le: x.modifie_flore_le || null, photo_document: x.photo_document || null };
      })
    };
    var s = modeleSection('produits', init), m = s.m;
    // La marque « modifié par FLORE » vient toujours de la base, jamais d'un brouillon local
    (function () {
      var parId = {}; (f.produits || []).forEach(function (x) { parId[x.id] = x; });
      (m.produits || []).forEach(function (p) { var x = p.id ? parId[p.id] : null; p.a_confirmer = !!(x && x.a_confirmer); p.modifie_flore_le = x ? x.modifie_flore_le || null : null; });
    })();
    var charte = docActif('charte_alimentaire');
    var zoneListe = h('div', { class: 'pile', style: 'gap:14px' });
    var zoneAnalyse = h('div');

    function alertes(p) {
      var a = [];
      if (m.atelier_partage === true && !m.analyse_ou_certification && p.sans_gluten && FAIT_MAISON.indexOf(p.fabrication) >= 0) {
        a.push(['erreur', 'Du gluten entre dans votre atelier : il faut ' + REGLE_ATELIER + '. Sans elle, ce produit ne se vend pas à FLORE.']);
      }
      if (cuisine && !(p.sans_gluten && p.sans_lactose)) {
        a.push(['alerte', LIEUX_CUISINE + ', chaque produit doit être sans gluten et sans lactose.']);
      } else if (!cuisine && !p.sans_gluten && p.nom) {
        a.push(['alerte', 'À FLORE, tout est sans gluten : ce produit ne peut être vendu qu\'avec la mention sans gluten.']);
      } else if (!cuisine && !p.sans_lactose && !p.emballe && p.nom) {
        a.push(['alerte', 'Avec du lactose, ce produit n\'est vendu qu\'emballé.']);
      }
      if ((p.allergenes || []).indexOf('gluten') >= 0) {
        a.push(['alerte', 'Vous avez coché Gluten. Gardez cette case seulement pour de l\'avoine ou de l\'amidon de blé dont l\'étiquette dit « sans gluten ». Avec du gluten, ou des traces de gluten, ce produit ne se vend pas à FLORE.']);
      }
      return a.map(function (x) { return h('div', { class: 'message message-' + x[0], role: x[0] === 'erreur' ? 'alert' : null, text: x[1] }); });
    }
    function bloquant() {
      return m.atelier_partage === true && !m.analyse_ou_certification && atelierBesoin(m.produits).gluten.length > 0;
    }


    // ---- Ingrédients : un par un, chacun avec la photo de son étiquette (le cœur du dossier)
    // Mot entier, accents compris (\b ne connaît pas Œ ni é)
    function mot(src) { return new RegExp('(?<!\\p{L})(' + src + ')(?!\\p{L})', 'iu'); }
    // L'avoine est à part : acceptée si elle est sans gluten, et toujours nommée (charte, art. 4 ; décision du 15/12/2026)
    var MOT_AVOINE = mot('avoine');
    // Dérivés du blé hors étiquetage du gluten (règlement (UE) n° 1169/2011, annexe II, point 1)
    var MOT_DERIVE = mot('glucose|dextrose|maltodextrines?');
    var MOTS_ALLERGENES = [
      ['gluten', mot('bl[ée](?! noir)|seigle|orge|[ée]peautre|kamut|froment|malt|boulgour|seitan')], ['oeufs', mot('œufs?|oeufs?')],
      ['lait', mot('lait|beurre|ghee|cr[èe]me|fromage|yaourt|lactos[ée]|lactos[ée]e|petit-lait|mascarpone|ricotta')],
      ['fruits_a_coque', mot('noisettes?|amandes?|noix|pistaches?|cajou|p[ée]can|macadamia')], ['arachides', mot('arachides?|cacahu[èe]tes?')],
      ['soja', mot('soja')], ['sesame', mot('s[ée]same')], ['moutarde', mot('moutarde')], ['celeri', mot('c[ée]leri')],
      ['poissons', mot('poissons?|thon|saumon|anchois|cabillaud')], ['crustaces', mot('crevettes?|crabe|homard|langoustines?')],
      ['mollusques', mot('moules?|hu[îi]tres?|calamars?|poulpe|seiche')], ['lupin', mot('lupin')], ['sulfites', mot('sulfites?|vin')]
    ];
    function libelleAllergene(c) { var a = ALLERGENES.find(function (x) { return x[0] === c; }); return a ? a[1] : c; }
    function ingredientsConnus(sauf) {
      var vus = {}, l = [];
      m.produits.forEach(function (q) { if (q === sauf) return; (q.ingredients || []).forEach(function (g) {
        var k = (g.nom + '|' + (g.marque || '')).toLowerCase(); if (!vus[k]) { vus[k] = 1; l.push(g); }
      }); });
      return l;
    }
    async function envoyerEtiquette(fic, libelle) {
      var pr = await F.preparer(fic, 'etiquette');
      var chemin = etat.fiche.exposant.id + '/etiquette/' + F.nomFichier(fic.name, pr.ext);
      await api.envoyerFichier(chemin, pr.blob, pr.type, function () {});
      try {
        var r = await enreg('document_ajouter', { type: 'etiquette', chemin: chemin, nom_original: libelle + (fic.name ? ' (' + fic.name + ')' : ''), taille: pr.blob.size, format: pr.type });
        etat.fiche = r.fiche;
      } catch (e) { try { await api.supprimerFichier(chemin); } catch (e2) { /* rien */ } throw e; }
      return chemin;
    }
    function icoPhoto() {
      var sp = h('span', { class: 'ico-photo', 'aria-hidden': 'true' });
      sp.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h3l1.6-2.4h6.8L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="3.6"/></svg>';
      return sp;
    }
    function miniature(chemin, alt) {
      var cadre = h('span', { class: 'ingr-photo faite' });
      api.urlSignee(chemin).then(function (u) {
        var img = h('img', { src: u, alt: alt, loading: 'lazy' });
        img.addEventListener('click', function () { voirFichier(chemin); });
        cadre.appendChild(img);
      }).catch(function () { cadre.textContent = '\u2713'; });
      return cadre;
    }
    // Produit fini emballé : l'étiquette fait foi, une à quatre photos suffisent
    function blocEtiquettesProduit(p, maj) {
      p.etiquettes = p.etiquettes || [];
      var zone = h('div', { class: 'ingr' });
      function rendre() {
        var n = p.etiquettes.length;
        var input = h('input', { type: 'file', accept: 'image/*,.heic,.heif', class: 'sr' });
        var lab = lecture() || n >= 4 ? null : h('label', { class: n ? 'bouton-lien etiq-autre' : 'ingr-bouton a-faire' }, input, n ? null : icoPhoto(), h('span', { text: n ? 'Ajouter une autre photo' : 'Photo de l\'étiquette' }));
        if (lab) input.addEventListener('change', async function () {
          var fic = input.files && input.files[0]; if (!fic) return;
          lab.classList.add('en-cours'); lab.lastChild.textContent = 'Envoi…';
          try { p.etiquettes.push(await envoyerEtiquette(fic, 'Étiquette ' + (p.nom || 'produit'))); maj(); rendre(); toast('Photo ajoutée. Pensez à enregistrer.'); }
          catch (e) { rendre(); toast(messageErreur(e)); }
        });
        remplacer(zone,
          h('div', { class: 'ingr-tete' }, h('b', { text: 'L\'étiquette du produit' })),
          n ? null : h('p', { class: 'discret', text: 'Une photo nette, de près : la liste des ingrédients, et la mention « sans gluten » si elle y est. L\'étiquette manque ? La fiche du fabricant la remplace.' }),
          n ? h('div', { class: 'etiq-photos' }, p.etiquettes.map(function (c, i) {
            return h('span', { class: 'etiq-photo' }, miniature(c, 'Étiquette ' + (i + 1)),
              lecture() ? null : h('button', { type: 'button', class: 'ingr-retirer', 'aria-label': 'Retirer cette photo', text: '\u00d7', onclick: function () { p.etiquettes.splice(i, 1); maj(); rendre(); } }));
          })) : null,
          lab);
      }
      rendre();
      return zone;
    }
    function blocIngredients(p, maj, majAllergenes) {
      p.ingredients = p.ingredients || [];
      var zone = h('div', { class: 'ingr' });
      // Composition lisible, allergènes en MAJUSCULES comme sur une étiquette
      var compo = function () { return p.ingredients.map(function (g) {
        var allergene = MOT_AVOINE.test(g.nom) || MOTS_ALLERGENES.some(function (a) { return a[1].test(g.nom); });
        return (allergene ? g.nom.toUpperCase() : g.nom) + (g.marque ? ' (' + g.marque + ')' : '');
      }).join(', '); };
      function photoDe(g) {
        var cadre = h('span', { class: 'ingr-photo' + (g.etiquette ? ' faite' : '') });
        if (g.etiquette) {
          api.urlSignee(g.etiquette).then(function (u) {
            var img = h('img', { src: u, alt: 'Étiquette : ' + g.nom, loading: 'lazy' });
            img.addEventListener('click', function () { voirFichier(g.etiquette); });
            cadre.appendChild(img);
          }).catch(function () { cadre.textContent = '✓'; });
        } else cadre.appendChild(icoPhoto());
        return cadre;
      }
      function boutonPhoto(g) {
        if (lecture()) return null;
        var input = h('input', { type: 'file', accept: 'image/*,.heic,.heif', class: 'sr' });
        var etiq = h('span', null, h('span', { class: 'txt-long', text: g.etiquette ? 'Changer la photo' : 'Photo de l\'étiquette' }), h('span', { class: 'txt-court', text: g.etiquette ? 'Changer' : 'Photo' }));
        var lab = h('label', { class: 'ingr-bouton' + (g.etiquette ? '' : ' a-faire'), title: 'Photo de l\'étiquette de ' + g.nom }, input, g.etiquette ? null : icoPhoto(), etiq);
        input.addEventListener('change', async function () {
          var fic = input.files && input.files[0]; if (!fic) return;
          lab.classList.add('en-cours'); etiq.textContent = 'Envoi…';
          try {
            g.etiquette = await envoyerEtiquette(fic, 'Étiquette ' + g.nom); maj(); rendre();
            toast('Étiquette de « ' + g.nom + ' » ajoutée. Pensez à enregistrer.');
          } catch (e) { lab.classList.remove('en-cours'); rendre(); toast(messageErreur(e)); }
        });
        return lab;
      }
      function ligne(g, i) {
        return h('li', { class: 'ingr-ligne' },
          photoDe(g),
          h('span', { class: 'ingr-nom' }, h('b', { text: g.nom }), g.marque ? h('small', { text: g.marque }) : null),
          h('span', { class: 'ingr-actions' }, boutonPhoto(g),
            lecture() ? null : h('button', { type: 'button', class: 'ingr-retirer', 'aria-label': 'Retirer ' + g.nom, title: 'Retirer', text: '×', onclick: function () { p.ingredients.splice(i, 1); maj(); rendre(); } })));
      }
      function formAjout() {
        var idL = 'dl' + (++compteurId);
        var connus = ingredientsConnus(p);
        var nom = h('input', { type: 'text', maxlength: 120, list: idL, placeholder: 'Ingrédient (ex. : farine de riz)', 'aria-label': 'Nom de l\'ingrédient' });
        var marque = h('input', { type: 'text', maxlength: 80, placeholder: 'Marque du paquet', 'aria-label': 'Marque de l\'ingrédient' });
        var liste = h('datalist', { id: idL }, connus.map(function (g) { return h('option', { value: g.nom }); }));
        var ajouter = function () {
          var n = nom.value.trim(); if (!n) { nom.focus(); return; }
          if (p.ingredients.length >= 30) { toast('30 ingrédients au maximum par produit.'); return; }
          var mq = marque.value.trim();
          // Déjà saisi dans un autre produit : même nom, et même marque si elle est précisée. On reprend marque et photo.
          var deja = connus.find(function (x) { return x.nom.toLowerCase() === n.toLowerCase() && (!mq || (x.marque || '').toLowerCase() === mq.toLowerCase()); });
          p.ingredients.push({ nom: n, marque: mq || (deja ? deja.marque || '' : ''), etiquette: deja && deja.etiquette ? deja.etiquette : null });
          maj(); rendre();
          if (deja && deja.etiquette) toast('Étiquette reprise d\'un autre produit');
          var champ = zone.querySelector('.ingr-ajout input'); if (champ) champ.focus();
        };
        [nom, marque].forEach(function (c) { c.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); ajouter(); } }); });
        return h('div', { class: 'ingr-ajout' }, nom, marque, liste,
          h('button', { type: 'button', class: 'bouton bouton-secondaire', text: '+ Ajouter', onclick: ajouter }));
      }
      function suggestions() {
        var txt = p.ingredients.map(function (g) { return g.nom; }).join(' ');
        // Le gluten n'est pas un allergène à cocher parmi d'autres : à FLORE, c'est l'ingrédient qu'il faut vérifier
        var manquants = MOTS_ALLERGENES.filter(function (a) { return a[0] !== 'gluten' && a[1].test(txt) && p.allergenes.indexOf(a[0]) < 0; }).map(function (a) { return a[0]; });
        if (lecture()) return null;
        var motGluten = MOTS_ALLERGENES[0][1];
        var gluten = p.ingredients.filter(function (g) { return motGluten.test(g.nom) && !MOT_DERIVE.test(g.nom); }).map(function (g) { return g.nom; });
        var avoine = p.ingredients.some(function (g) { return MOT_AVOINE.test(g.nom); });
        return [
          gluten.length ? h('div', { class: 'ingr-suggestion' }, h('span', { text: '« ' + gluten.join(' », « ') + ' » : le blé, l\'orge, le seigle et le malt contiennent du gluten. Sans la mention « sans gluten » sur l\'étiquette de cet ingrédient, le produit ne se vend pas à FLORE.' })) : null,
          avoine ? h('div', { class: 'ingr-suggestion' }, h('span', { text: 'Avoine : elle est acceptée si son étiquette dit « sans gluten ». Écrivez aussi « avoine » dans les allergènes affichés sur votre stand.' })) : null,
          manquants.length ? h('div', { class: 'ingr-suggestion' },
            h('span', { text: 'D\'après vos ingrédients, vérifiez : ' + manquants.map(libelleAllergene).join(', ') + '.' }),
            h('button', { type: 'button', class: 'bouton-lien', text: 'Cocher ' + (manquants.length > 1 ? 'ces allergènes' : 'cet allergène'), onclick: function () {
              manquants.forEach(function (c) { if (p.allergenes.indexOf(c) < 0) p.allergenes.push(c); }); majAllergenes(); maj(); rendre();
            } })) : null];
      }
      function rendre() {
        if (p.ingredients.length) p.composition = compo();
        var n = p.ingredients.length, ph = p.ingredients.filter(function (g) { return g.etiquette; }).length;
        remplacer(zone,
          h('div', { class: 'ingr-tete' }, h('b', { text: 'Ses ingrédients' }),
            n ? h('span', { class: 'ingr-compte' + (ph === n ? ' complet' : ''), text: ph === n ? '✓ Toutes les étiquettes sont là' : (n - ph) + ' ingrédient' + (n - ph > 1 ? 's' : '') + ' sans photo d\'étiquette' }) : null),
          n ? null : h('p', { class: 'discret', text: 'Ajoutez les ingrédients un par un, comme sur une étiquette. On ne vous demande jamais votre recette. Exemple : « farine de riz », la marque du paquet, et une photo nette de sa liste d\'ingrédients.' }),
          ph === n && n ? null : h('p', { class: 'discret', text: 'La photo prouve l\'ingrédient : farines, amidons, chocolat, levure, épices, sauces, avoine, laitages. Fruits, légumes, œufs, viande, poisson et riz nature : pas de photo à faire.' }),
          n ? h('ol', { class: 'ingr-liste' }, p.ingredients.map(ligne)) : null,
          lecture() ? null : formAjout(),
          n ? h('p', { class: 'ingr-compo' }, h('span', { text: 'Composition affichée : ' }), compo()) : null,
          suggestions());
      }
      rendre();
      return zone;
    }

    // « Pourquoi on vous le demande » : une phrase qui change avec la réponse, pour comprendre au lieu de subir
    var POURQUOI_FAB = {
      '': 'Pourquoi on le demande : le risque de traces de gluten dépend de l\'endroit où le produit est fabriqué. Votre réponse dit quelle preuve il faut joindre.',
      atelier: 'Ce qu\'on travaille d\'autre dans votre atelier peut laisser des traces : c\'est l\'objet de « Là où vous fabriquez », juste après vos produits.',
      laboratoire: 'D\'autres y travaillent peut-être le blé ou le lait : c\'est l\'objet de « Là où vous fabriquez », juste après vos produits.',
      sur_place: 'Préparé sur le stand le jour J : FLORE vérifie votre cuisson, votre plan de travail et la séparation des ustensiles.',
      fournisseur: 'Fabriqué par un autre : c\'est son étiquette qui fait foi. Ajoutez-la en photo dans ce produit. Elle manque ? La fiche du fabricant la remplace.' };
    var POURQUOI_CONS = {
      '': 'Pourquoi on le demande : un produit frais qui reste trop longtemps hors du froid peut rendre malade.',
      ambiant: 'Rien de particulier à prévoir : il se garde à température ambiante.',
      frais: 'Il doit rester entre 0 et 4 °C du départ de chez vous jusqu\'à la vente : c\'est l\'objet de « Chaîne du froid », plus bas.',
      surgele: 'Il doit rester à −18 °C, sans jamais décongeler puis recongeler : c\'est l\'objet de « Chaîne du froid », plus bas.' };
    // Chaîne du froid reliée aux produits : elle dit lesquels sont concernés et signale une contradiction
    var zoneFroid = h('div', { class: 'pile', style: 'gap:8px' });
    function majFroid() {
      var froids = m.produits.filter(function (q) { return q.conservation === 'frais' || q.conservation === 'surgele'; });
      var noms = froids.map(function (q) { return String(q.nom || '').trim() || 'un produit sans nom'; });
      var aucun = (m.reponses || {}).froid_transport === 'aucun';
      remplacer(zoneFroid,
        h('p', { class: 'discret', text: 'Pourquoi on le demande : au-dessus de 4 °C, les bactéries se multiplient. Un produit frais doit donc rester au froid à chaque moment : le trajet, l\'attente sur le stand, la vente.' }),
        froids.length
          ? h('p', null, h('b', { text: froids.length === 1 ? 'Votre produit à garder au froid : ' : 'Vos ' + froids.length + ' produits à garder au froid : ' }), noms.join(', ') + '.')
          : h('p', { text: 'Aucun de vos produits n\'est déclaré « au frais » ou « surgelé ». Si c\'est bien le cas, choisissez « Je n\'ai aucun produit frais ni surgelé ».' }),
        froids.length && aucun ? h('div', { class: 'message message-erreur', role: 'alert', text: 'Vous avez répondu « aucun produit frais ni surgelé », mais ' + noms.join(', ') + (froids.length > 1 ? ' sont déclarés' : ' est déclaré') + ' au frais ou surgelé. Corrigez l\'un ou l\'autre.' }) : null);
    }
    majFroid();

    function carteProduit(p, i) {
      var zoneAlertes = h('div', { class: 'pile', style: 'gap:8px' });
      var majAlertes = function () { remplacer(zoneAlertes, alertes(p)); };
      var zonePourquoiFab = h('p', { class: 'prod-pourquoi' }), zonePourquoiCons = h('p', { class: 'prod-pourquoi' });
      var majPourquoi = function () {
        zonePourquoiFab.textContent = POURQUOI_FAB[p.fabrication || ''] || POURQUOI_FAB[''];
        zonePourquoiCons.textContent = POURQUOI_CONS[p.conservation || ''] || POURQUOI_CONS[''];
      };
      var maj = function () { s.sauver(); majAlertes(); majPourquoi(); majFroid(); majAtelier(); };
      var resumeAll = h('span');
      var zoneAll = h('div', { class: 'allergenes' });
      var majResume = function () { resumeAll.textContent = p.allergenes.length ? 'Allergènes présents (' + p.allergenes.length + ')' : 'Allergènes : aucun coché'; };
      function rendreAllergenes() {
        remplacer(zoneAll, ALLERGENES.map(function (a) {
          return h('label', { class: 'case' }, h('input', { type: 'checkbox', checked: p.allergenes.indexOf(a[0]) >= 0, disabled: lecture(), onchange: function (ev) {
            p.allergenes = p.allergenes.filter(function (x) { return x !== a[0]; });
            if (ev.target.checked) p.allergenes.push(a[0]);
            majResume(); maj();
          } }), h('span', { text: a[1] }));
        }));
      }
      rendreAllergenes(); majResume(); majAlertes();
      var marque = function (k, libelle) {
        return h('label', null, h('input', { type: 'checkbox', checked: p[k], disabled: lecture(), onchange: function (ev) { p[k] = ev.target.checked; maj(); } }), libelle);
      };
      var idNom = 'p' + (++compteurId), idSrc = 'p' + (++compteurId), idCompo = 'p' + (++compteurId), idPrix = 'p' + (++compteurId);
      // Avancement du produit, comme une fiche à compléter : chaque point validé s'allume
      var jauge = h('div', { class: 'prod-points', 'aria-live': 'polite' });
      function points() {
        var ing = p.emballe ? (p.etiquettes || []).length > 0 : (p.ingredients || []).length > 0;
        return [['Nom', !!String(p.nom || '').trim()], ['Photo', !!p.photo_document], [p.emballe ? 'Étiquette' : 'Ingrédients', ing], ['Mentions', !!p.sans_gluten],
          ['Fabrication', !!p.fabrication], ['Conservation', !!p.conservation], ['Prix', p.prix_public !== '' && p.prix_public !== null && p.prix_public !== undefined]];
      }
      function majPoints() {
        var l = points(), n = l.filter(function (x) { return x[1]; }).length;
        // Pas de fraction (« 0 / 7 » se lisait « produit 0 sur 7 ») : ce qui reste à remplir, puis « Produit complet »
        if (n === l.length) return remplacer(jauge, h('span', { class: 'prod-score complet', text: '✓ Produit complet' }));
        remplacer(jauge, h('span', { class: 'prod-score', text: 'À remplir :' }),
          l.filter(function (x) { return !x[1]; }).map(function (x) { return h('span', { class: 'prod-point', text: x[0] }); }));
      }
      var maj0 = maj; maj = function () { maj0(); majPoints(); };
      function pastilles(cle, choix, multiple) {
        return h('div', { class: 'prod-pastilles', role: 'group' }, choix.map(function (o) {
          var actif = multiple ? !!p[o[0]] : p[cle] === o[0];
          return h('button', { type: 'button', class: 'prod-pastille', 'aria-pressed': String(actif), disabled: lecture(), title: o[2] || null, onclick: function (ev) {
            if (multiple) p[o[0]] = !p[o[0]]; else p[cle] = p[cle] === o[0] ? '' : o[0];
            if (multiple) ev.currentTarget.setAttribute('aria-pressed', String(!!p[o[0]]));
            else Array.prototype.forEach.call(ev.currentTarget.parentNode.children, function (b, k) { b.setAttribute('aria-pressed', String(p[cle] === choix[k][0])); });
            maj(); if (o[0] === 'format_mini') rendreListe();
          } }, o[1]);
        }));
      }
      var MENTIONS = [['sans_gluten', 'Sans gluten'], ['sans_lactose', 'Sans lactose'], ['vegan', 'Vegan']].concat(
        cuisine ? [['format_mini', 'Format mini', 'Petite portion à petit prix : la part, la mini-portion, la boule']] : [['format_mini', 'Format mini à petit prix']]);
      var FABRICATION = [['atelier', 'Dans mon atelier'], ['laboratoire', 'Laboratoire loué ou partagé'], ['sur_place', 'Sur le stand, le jour J'], ['fournisseur', 'Chez un fabricant']];
      var CONSERVATION = [['ambiant', 'Température ambiante'], ['frais', 'Au frais (0 à 4 °C)'], ['surgele', 'Surgelé']];
      majPoints(); majPourquoi();
      var titre = h('h3', { text: String(p.nom || '').trim() || 'Nouveau produit' });
      return h('div', { class: 'produit' + (p.format_mini ? ' produit-mini' : '') },
        h('div', { class: 'produit-tete' }, h('span', { class: 'prod-num', text: String(i + 1) }), titre,
          lecture() ? null : h('button', { type: 'button', class: 'bouton-danger', text: 'Retirer', onclick: function () { m.produits.splice(i, 1); s.sauver(); rendreListe(); } })),
        p.a_confirmer ? bandeauConfirmer(p) : null,
        jauge,
        blocPhotoProduit(p, maj),
        h('div', { class: 'champ' }, h('label', { for: idNom }, 'Nom du produit, tel qu\'il sera affiché', marqueRequis()),
          h('input', { type: 'text', id: idNom, value: p.nom, maxlength: 120, disabled: lecture(), placeholder: cuisine ? 'Par exemple : part de pizza margherita' : 'Par exemple : cookie chocolat noisette', oninput: function (ev) { p.nom = ev.target.value; titre.textContent = p.nom.trim() || 'Nouveau produit'; maj(); } })),
        h('div', { class: 'prod-genre', role: 'group', 'aria-label': 'Type de produit' },
          [[false, 'Je le fabrique', 'On le décrit ingrédient par ingrédient'], [true, 'Produit emballé', 'Déjà étiqueté, comme en magasin : une photo suffit']].map(function (o) {
            return h('button', { type: 'button', class: 'prod-genre-choix', 'aria-pressed': String(!!p.emballe === o[0]), disabled: lecture(), onclick: function () {
              if (!!p.emballe === o[0]) return;
              p.emballe = o[0];
              if (!p.source || p.source === 'emballe_mention' || p.source === 'fait_maison') p.source = o[0] ? 'emballe_mention' : 'fait_maison';
              maj(); rendreListe();
            } }, h('b', { text: o[1] }), h('span', { text: o[2] }));
          })),
        p.emballe ? blocEtiquettesProduit(p, maj) : blocIngredients(p, maj, function () { rendreAllergenes(); majResume(); }),
        !p.emballe && !(p.ingredients || []).length && p.composition ? h('div', { class: 'champ' }, h('label', { for: idCompo }, 'Composition déjà saisie'),
          h('div', { class: 'aide', text: 'Elle sera remplacée par la liste des ingrédients dès que vous en ajoutez un.' }),
          h('textarea', { id: idCompo, rows: 3, maxlength: 2000, disabled: lecture(), value: p.composition || '', oninput: function (ev) { p.composition = ev.target.value; maj(); } })) : null,
        h('div', { class: 'prod-ligne' }, h('span', { class: 'prod-ligne-titre', text: 'Mentions' }), pastilles(null, MENTIONS, true)),
        h('div', { class: 'prod-ligne' }, h('span', { class: 'prod-ligne-titre', text: 'Où est-il fabriqué ?' }), pastilles('fabrication', FABRICATION), zonePourquoiFab),
        h('div', { class: 'prod-ligne' }, h('span', { class: 'prod-ligne-titre', text: 'Comment se conserve-t-il ?' }), pastilles('conservation', CONSERVATION), zonePourquoiCons),
        h('div', { class: 'champ champ-court' }, h('label', { for: idPrix }, 'Prix public (€ TTC)', cuisine && p.format_mini ? marqueRequis() : null),
          h('div', { class: 'aide', text: cuisine && p.format_mini ? 'Obligatoire pour le format mini : c\'est lui que le public compare d\'un stand à l\'autre.' : 'Affiché sur votre fiche, pour que le public prévoie son budget.' }),
          h('input', { type: 'number', id: idPrix, min: 0, step: '0.10', inputmode: 'decimal', disabled: lecture(), value: p.prix_public, oninput: function (ev) { p.prix_public = ev.target.value; maj(); } })),
        h('div', { class: 'champ' }, h('label', { for: idSrc, text: 'Provenance' }),
          h('select', { id: idSrc, disabled: lecture(), onchange: function (ev) { p.source = ev.target.value; maj(); } },
            h('option', { value: '', text: 'Choisir…' }),
            SOURCES.map(function (o) { var opt = h('option', { value: o[0], text: o[1] }); if (p.source === o[0]) opt.selected = true; return opt; }))),
        h('details', { class: 'repli', open: !p.emballe }, h('summary', null, resumeAll),
          h('p', { class: 'discret', text: p.emballe
            ? 'Recopiez les allergènes de l\'étiquette (en gras ou en majuscules), et ceux annoncés en traces (« peut contenir »).'
            : 'Cochez les allergènes de tous vos ingrédients, et ceux annoncés en traces (« peut contenir »).' }),
          h('p', { class: 'discret', text: 'Lait délactosé, ou lactose ajouté dans un ingrédient : cochez Lait. Aucun de ces allergènes dans le produit : ne cochez rien.' }),
          zoneAll),
        zoneAlertes);
    }
    // Photo du produit : une par produit, recadrée en carré sur la fiche. Envoyée tout de suite, rattachée à l'enregistrement.
    function blocPhotoProduit(p, maj) {
      var zone = h('div', { class: 'prod-photo' });
      var supprimerDoc = function (id) {
        return enreg('document_supprimer', { id: id }).then(function (r) {
          etat.fiche = r.fiche; if (r.chemin) return api.supprimerFichier(r.chemin).catch(function () {});
        }).catch(function () { /* déjà retirée ou validée : on la laisse */ });
      };
      function rendre(message) {
        var doc = p.photo_document ? (etat.fiche.documents || []).filter(function (d) { return d.id === p.photo_document; })[0] : null;
        var idF = 'pp' + (++compteurId);
        var input = h('input', { type: 'file', id: idF, class: 'sr', accept: 'image/*', disabled: lecture(), onchange: function () {
          var f = input.files && input.files[0]; input.value = ''; if (!f) return; envoyer(f);
        } });
        var cadre = h('div', { class: 'prod-photo-cadre' + (doc ? '' : ' vide') });
        if (doc) api.urlSignee(doc.chemin).then(function (u) { cadre.appendChild(h('img', { src: u, alt: 'Photo de ' + (p.nom || 'ce produit') })); }).catch(function () {});
        else cadre.appendChild(h('span', { text: 'Photo' }));
        remplacer(zone, cadre, h('div', { class: 'pile', style: 'gap:6px' },
          h('b', { text: 'Photo du produit' }),
          h('span', { class: 'discret', text: message || 'Le produit seul, de face. Carrée, 1 200 × 1 200 px. Avec votre autorisation dans « Ma communication », elle pourra aussi servir à vous annoncer sur nos réseaux.' }),
          lecture() ? null : h('div', { class: 'actions' },
            input, h('label', { for: idF, class: 'bouton bouton-secondaire', text: doc ? 'Changer la photo' : 'Ajouter une photo' }),
            doc ? h('button', { type: 'button', class: 'bouton-lien', text: 'Retirer', onclick: function () {
              var id = p.photo_document; p.photo_document = null; maj(); rendre(); supprimerDoc(id);
            } }) : null)));
      }
      async function envoyer(f) {
        rendre('Envoi en cours…');
        try {
          var pr = await F.preparer(f, 'produit');
          var chemin = etat.fiche.exposant.id + '/produit/' + F.nomFichier(f.name, pr.ext);
          await api.envoyerFichier(chemin, pr.blob, pr.type, function (x) { rendre('Envoi : ' + Math.round(x * 100) + NBSP + '%'); });
          var r;
          try { r = await enreg('document_ajouter', { type: 'produit', chemin: chemin, nom_original: f.name, taille: pr.blob.size, format: pr.type }); }
          catch (e) { try { await api.supprimerFichier(chemin); } catch (e2) { /* rien */ } throw e; }
          etat.fiche = r.fiche;
          var ancien = p.photo_document; p.photo_document = r.document_id; maj(); rendre();
          if (ancien) supprimerDoc(ancien);
          toast('Photo ajoutée : enregistrez vos produits pour la garder.');
        } catch (e) { rendre(); toast(messageErreur(e)); }
      }
      rendre();
      return zone;
    }
    // Produit modifié par FLORE : l'exposant vérifie et confirme (ses mentions et allergènes engagent sa déclaration)
    function bandeauConfirmer(p) {
      var quand = p.modifie_flore_le ? ' le ' + dateCourte(p.modifie_flore_le) : '';
      if (etat.equipe || etat.apercu) return h('div', { class: 'prod-confirmer' }, h('b', { text: 'Modifié par FLORE' + quand + ', à confirmer par l\'exposant' }));
      var bouton = h('button', { type: 'button', class: 'bouton bouton-principal', text: 'Je confirme ce produit' });
      bouton.addEventListener('click', async function () {
        bouton.disabled = true;
        try { await api.produitConfirmer(p.id); etat.fiche = await api.lire(); afficher(true); toast('Produit confirmé'); }
        catch (err) { bouton.disabled = false; toast(messageErreur(err)); }
      });
      return h('div', { class: 'prod-confirmer', role: 'note' },
        h('b', { text: 'FLORE a modifié ce produit' + quand }),
        h('span', { text: 'Vérifiez son nom, ses mentions et ses allergènes : ils engagent votre déclaration. S\'ils sont justes, confirmez. Sinon, corrigez puis enregistrez.' }),
        p.id ? bouton : null);
    }
    // Jardin des Saveurs : au moins un format mini à petit prix, ce n'est pas un choix
    var zoneMini = h('div');
    function rendreMini() {
      if (!cuisine) return remplacer(zoneMini);
      var n = m.produits.filter(function (p) { return p.format_mini; }).length;
      remplacer(zoneMini, h('div', { class: 'mini-regle' + (n ? ' ok' : '') },
        h('b', { text: n ? (n > 1 ? n + ' formats mini' : '1 format mini') + ' : parfait.' : 'Format mini obligatoire' }),
        h('span', { text: 'Au Jardin des Saveurs, chaque stand propose au moins un format mini à petit prix, pour que le public goûte partout : la part de pizza, la mini-portion, le burger coupé en quatre. Le produit entier reste en vente à côté. Touchez « Format mini » sur le produit concerné.' })));
    }
    function rendreListe() {
      majFroid();
      remplacer(zoneListe, 
        m.produits.length ? m.produits.map(carteProduit) : h('p', { class: 'discret', text: 'Aucun produit déclaré pour le moment.' }),
        lecture() || m.produits.length >= 100 ? null : h('button', { type: 'button', class: 'prod-ajout', onclick: function () {
          m.produits.push({ nom: '', sans_gluten: false, sans_lactose: false, vegan: false, source: '', allergenes: [], frais: false, composition: '', prix_public: '', format_mini: false, ingredients: [], emballe: false, etiquettes: [], fabrication: '', conservation: '' });
          s.sauver(); rendreListe();
          var champs = zoneListe.querySelectorAll('input[type="text"]'); if (champs.length) champs[champs.length - 1].focus();
        } }, h('span', { class: 'prod-ajout-plus', 'aria-hidden': 'true', text: '+' }), h('span', null, h('b', { text: 'Ajouter un produit' }), h('small', { text: m.produits.length ? pluriel(m.produits.length, 'produit') + ' déjà' : 'Commencez par votre produit phare' }))));
      rendreMini();
      majAtelier();
    }
    // La conséquence de chaque réponse, écrite noir sur blanc
    function rendreAnalyse() {
      var L = atelierBesoin(m.produits).gluten, noms = nomsProduits(L, 4), pl = L.length > 1;
      var piece = fichiersDe('certification').some(function (d) { return d.etat !== 'a_refaire'; });
      var versDocuments = function () { return h('a', { href: '#/documents', text: 'Mes documents' }); };
      remplacer(zoneAnalyse,
        m.atelier_partage === false && L.length ? h('div', { class: 'message message-ok' },
          'Atelier entièrement sans gluten : pas d\'analyse à fournir. ',
          piece ? ['Votre pièce est bien dans ', versDocuments(), '.']
            : ['Déposez dans ', versDocuments(), ' une attestation sur l\'honneur, ou votre licence AFDIAG. Un exemple à recopier vous y attend.']) : null,
        m.atelier_partage === true ? h('div', { class: 'pile', style: 'gap:8px' },
          caseACocher('J\'ai ' + REGLE_ATELIER + ' pour ces produits.', m.analyse_ou_certification, function (v) { m.analyse_ou_certification = v; s.sauver(); rendreAnalyse(); rendreListe(); }),
          !L.length ? null : m.analyse_ou_certification
            ? (piece ? h('div', { class: 'message message-ok' }, 'Votre pièce est bien dans ', versDocuments(), '. FLORE la vérifie.')
              : h('div', { class: 'message message-alerte' }, 'Il reste à la déposer dans ', versDocuments(), ', rubrique « Analyse ou certification ». Une bonne pièce montre le nom du produit, le laboratoire ou l\'organisme, la date et le résultat.'))
            : h('div', { class: 'message message-erreur', role: 'alert' }, h('p', { text: 'Sans analyse ni certification, ' + noms + (pl ? ' ne se vendent pas' : ' ne se vend pas') + ' à FLORE : rien ne prouve l\'absence de traces.' }),
              h('p', { text: 'Vous avez ce document ? Cochez la case ci-dessus. Vous ne l\'avez pas ? Retirez ' + (pl ? 'ces produits' : 'ce produit') + ', ou écrivez-nous dans Mes messages.' }))) : null);
    }
    var concerneG = h('p'), concerneL = h('p');
    var partG = h('div', { class: 'pile', style: 'gap:10px' },
      h('h3', { text: 'Le gluten' }),
      h('p', { class: 'prod-pourquoi', text: 'Pourquoi on le demande : la farine reste en suspension dans l\'air et se dépose partout, sur le plan de travail comme dans les bacs. Pour une personne cœliaque, une trace invisible suffit à la rendre malade.' }),
      concerneG,
      h('p', { class: 'etiquette' }, 'Dans ce lieu, travaille-t-on aussi du blé, de l\'orge, du seigle ou une farine avec gluten ?', lecture() ? null : marqueRequis()),
      h('p', { class: 'prod-pourquoi', text: 'Répondez « Non » si aucun produit avec gluten n\'entre dans ce lieu, votre cuisine familiale comprise.' }),
      groupeRadios('atelier', [[true, 'Oui'], [false, 'Non']], m.atelier_partage, function (v) { m.atelier_partage = v; s.sauver(); rendreAnalyse(); rendreListe(); }),
      zoneAnalyse);
    var partL = h('div', { class: 'pile', style: 'gap:10px;margin-top:12px;padding-top:14px;border-top:1px solid var(--ligne)' },
      h('h3', { text: 'Le lait' }),
      h('p', { class: 'prod-pourquoi', text: 'Pourquoi on le demande : un intolérant au lactose supporte une trace de lait, un allergique au lait non. Pour lui, la mention « peut contenir des traces de lait » fait toute la différence.' }),
      concerneL,
      blocQuestions('produits', 'atelier', m, s));
    var carteAtelier = carte('Là où vous fabriquez', [
      h('p', { class: 'discret', text: 'Seulement pour les produits que vous fabriquez vous-même, dans votre atelier ou un laboratoire. Ce qu\'on y travaille d\'autre peut laisser des traces.' }),
      partG, partL]);
    var signatureAtelier = '';
    function majAtelier() {
      var B = atelierBesoin(m.produits);
      var nomsDe = nomsProduits;
      var sig = nomsDe(B.gluten) + '|' + nomsDe(B.lait);
      carteAtelier.hidden = !B.gluten.length && !B.lait.length;
      // .pile impose display:flex, plus fort que l'attribut hidden : on masque par le style
      partG.style.display = B.gluten.length ? '' : 'none'; partL.style.display = B.lait.length ? '' : 'none';
      if (sig === signatureAtelier) return;
      var relancerLait = (signatureAtelier.split('|')[1] === '') !== (B.lait.length === 0);
      signatureAtelier = sig;
      concerneG.replaceChildren(h('b', { text: 'Concerné' + (B.gluten.length > 1 ? 's' : '') + ' : ' }), nomsDe(B.gluten) + ', annoncé' + (B.gluten.length > 1 ? 's' : '') + ' sans gluten.');
      concerneL.replaceChildren(h('b', { text: 'Concerné' + (B.lait.length > 1 ? 's' : '') + ' : ' }), nomsDe(B.lait) + ', annoncé' + (B.lait.length > 1 ? 's' : '') + ' sans lactose.');
      if (relancerLait) { var nv = blocQuestions('produits', 'atelier', m, s); partL.replaceChild(nv, partL.lastChild); }
      rendreAnalyse();
    }
    etat.produitsEnCours = m.produits;
    rendreListe(); rendreAnalyse();

    return h('div', { class: 'pile' },
      entetePage('Étape 3 · ' + (cuisine ? 'Entièrement sans gluten et sans lactose' : 'Tout sans gluten'), 'Mes produits',
        cuisine ? LIEUX_CUISINE + ', chaque produit est sans gluten et sans lactose.'
          : 'Le cœur de FLORE : chaque produit, sa composition complète, ses mentions et ses allergènes.'),
      bandeauVerrou(),
      enteteSection('produits'),
      avisBrouillon('produits', s),
      legendeRequis(),
      carte('Vos produits', [zoneMini, zoneListe, lienGuide('construire-votre-offre', 'Voir le guide : construire votre offre sans risque')]),
      carteAtelier,
      carte('Chaîne du froid', [zoneFroid, blocQuestions('produits', 'froid', m, s, majFroid)]),
      carteGestes(cuisine),
      carte(cuisine ? 'Votre vente sur le stand' : 'Votre vente et la dégustation', blocQuestions('produits', 'vente', m, s)),
      // Bonus, présenté comme tel : un encadré léger, pas une carte de plus à remplir
      h('section', { class: 'bonus', 'aria-label': 'Bonus : photo de votre installation' },
        h('p', null, h('span', { class: 'bonus-marque', text: 'Bonus' }), ' Vous avez déjà monté votre stand chez vous ? Une photo nous aide à imaginer l\'ensemble. Sinon, aucun souci.'),
        blocFichiers('presentoir', 'Ajouter une photo', { vignettes: true, photo: true, aide: ' ' })),
      (function () {
        var orphelines = fichiersDe('etiquette').filter(function (d) {
          return !m.produits.some(function (q) { return (q.etiquettes || []).indexOf(d.chemin) >= 0 || (q.ingredients || []).some(function (g) { return g.etiquette === d.chemin; }); });
        });
        return orphelines.length ? carte('Photos d\'étiquettes non rattachées', [
          h('p', { class: 'discret', text: 'Ces photos ne sont liées à aucun produit. Rattachez-les en reprenant la photo dans le produit, ou supprimez-les.' }),
          h('ul', { class: 'fichiers' }, orphelines.map(ligneFichier))]) : null;
      })(),
      // Charte alimentaire à signer : elle vaut déclaration sur l'honneur (une seule façon de s'engager)
      charte ? carte('Déclaration sur l\'honneur', h('p', { class: 'discret' }, 'Votre engagement sur l\'exactitude de vos déclarations se prend en signant la charte alimentaire, dans ',
          h('a', { href: '#/engagements', text: 'Mes engagements' }), '.'))
        : carte('Déclaration sur l\'honneur', [
        caseACocher(DECLARATION, m.declaration_honneur, function (v) { m.declaration_honneur = v; s.sauver(); }),
        e.declaration_honneur && e.declaration_le ? h('p', { class: 'discret', text: 'Déclaration enregistrée le ' + dateCourte(e.declaration_le) + '.' }) : null]),
      barreEnregistrer('Enregistrer mes produits', function () {
        if (bloquant()) throw new Error('Produits non enregistrés : du gluten entre dans votre atelier. Vous avez une analyse ou une certification ? Cochez la case dans « Là où vous fabriquez ». Sinon, retirez le produit : sans cette preuve, il ne se vend pas à FLORE.');
        // La base refuse aussi un produit dont on ignore l'atelier : on dit lequel, au lieu d'un refus sans explication
        var sansLieu = m.atelier_partage === true && !m.analyse_ou_certification ? m.produits.filter(function (p) { return p.sans_gluten && !p.fabrication; }) : [];
        if (sansLieu.length) throw new Error('Produits non enregistrés. Répondez à « Où est-il fabriqué ? » pour : ' + nomsProduits(sansLieu, 3) + '.');
        if (m.produits.some(function (p) { return !String(p.nom || '').trim(); })) throw new Error('Chaque produit doit avoir un nom. Complétez-le ou retirez le produit.');
        if (cuisine && m.produits.length && !m.produits.some(function (p) { return p.format_mini; })) throw new Error('Au Jardin des Saveurs, au moins un produit doit être en format mini à petit prix (la part, la mini-portion).');
        if (cuisine && m.produits.some(function (p) { return p.format_mini && (p.prix_public === '' || p.prix_public === null || p.prix_public === undefined); })) throw new Error('Indiquez le prix public de votre format mini.');
        var d = copie(m); delete d.reponses;
        if (charte) delete d.declaration_honneur;
        d.produits = d.produits.map(function (p) { if (!p.source) p.source = null; if (p.prix_public === '') p.prix_public = null; if (!p.fabrication) p.fabrication = null; if (!p.conservation) p.conservation = null; return p; });
        return sauverSection('produits', d, m.reponses);
      }, 'produits')
    );
  }

  function pageDocuments() {
    var raisonHygiene = hygieneRequise(etat.fiche);
    // La preuve sans gluten dépend de « Là où vous fabriquez » (Mes produits) : mêmes règles que la charte, art. 4
    var preuve = preuveGluten(etat.fiche);
    var aidePreuve = !preuve ? null : preuve.type === 'analyse'
      ? 'Demandée pour ' + preuve.noms + ', car du gluten entre aussi dans votre atelier : ' + REGLE_ATELIER + '. Sans elle, ' + (preuve.plusieurs ? 'ces produits ne se vendent pas' : 'ce produit ne se vend pas') + ' à FLORE. Une bonne pièce montre le nom du produit, le laboratoire ou l\'organisme, la date et le résultat.'
      : 'Demandée pour ' + preuve.noms + '. Votre atelier est entièrement sans gluten : une attestation sur l\'honneur suffit, ou votre licence AFDIAG. Pas d\'analyse à fournir.';
    var modeleAttestation = preuve && preuve.type === 'attestation' && !fichiersDe('certification').length ? h('details', { class: 'repli' },
      h('summary', { text: 'Un exemple d\'attestation à recopier' }),
      h('p', { text: '« Je soussigné(e) (prénom et nom), responsable de (nom de l\'entreprise), atteste sur l\'honneur que mon atelier, situé (adresse), est entièrement sans gluten : aucun produit avec gluten n\'y entre. Fait le (date). » Puis votre signature.' }),
      h('p', { class: 'discret', text: 'Sur papier, à la main ou à l\'ordinateur : une photo suffit.' })) : null;
    var bloc = function (type, requis, aide, demandee) {
      var d = DOCS[type];
      return h('section', { class: 'carte' },
        h('div', { class: 'actions', style: 'justify-content:space-between' }, h('h2', null, d.titre, requis ? marqueRequis() : null),
          requis ? pastille('alerte', 'Obligatoire') : demandee ? pastille('alerte', 'Demandée') : pastille('neutre', 'Si concerné')),
        h('p', { class: 'discret', text: aide || d.aide }),
        type === 'certification' ? modeleAttestation : null,
        blocFichiers(type, fichiersDe(type).length ? 'Ajouter un autre fichier' : 'Choisir un fichier', { photo: true }));
    };
    return h('div', { class: 'pile' },
      entetePage('Étape 4 · Pièces justificatives', 'Mes documents', 'FLORE vérifie chaque pièce. Vous voyez ici son état : reçue, validée ou à refaire. Au téléphone, prenez la pièce en photo directement.'),
      bandeauVerrou(),
      enteteSection('documents'),
      bloc('assurance', true),
      bloc('kbis', true, 'Un extrait Kbis de moins de 6 mois, ou votre avis de situation SIRENE, gratuit et téléchargeable en une minute sur avis-situation-sirene.insee.fr avec votre SIRET. Il montre que votre activité est bien en cours. Association sans SIRET : votre récépissé de déclaration en préfecture.'),
      bloc('hygiene', !!raisonHygiene, raisonHygiene ? 'Obligatoire pour vous, car ' + raisonHygiene + ' : attestation de formation à l\'hygiène alimentaire (14 h), ou justificatif de 3 ans d\'expérience dans l\'alimentaire du responsable du stand, à déposer avant le 31 mars.' : 'Seulement pour les stands du Jardin des Saveurs.'),
      bloc('certification', false, aidePreuve, !!preuve),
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
    var maxEquipe = e.equipe_max || 2, maxVehicules = e.vehicules_max === 0 ? 0 : (e.vehicules_max || 1);
    function rendreEquipe() { lignes(zoneEquipe, m.equipe, [['prenom', 'Prénom', 80], ['nom', 'Nom', 80]], maxEquipe, 1, 'Ajouter une personne', rendreEquipe); }
    function rendreVehicules() { lignes(zoneVehicules, m.vehicules, [['type', 'Véhicule', 80, 'Voiture, utilitaire…'], ['plaque', 'Plaque', 20, 'AB-123-CD']], Math.max(1, maxVehicules), 1, 'Ajouter un véhicule', rendreVehicules); }
    rendreEquipe(); rendreVehicules();

    // Une personne ou un véhicule de plus : l'exposant explique pourquoi, FLORE accorde ou refuse
    var renforts = [];
    var zoneRenfortEquipe = h('div'), zoneRenfortVehicule = h('div');
    function blocRenfort(objet, zone) {
      var mot = objet === 'equipe' ? 'une personne' : 'un véhicule';
      var liste = renforts.filter(function (r) { return r.objet === objet; });
      var attente = liste.filter(function (r) { return r.statut === 'en_attente'; })[0];
      var reponses = liste.filter(function (r) { return r.statut !== 'en_attente'; }).slice(0, 2);
      var histo = reponses.map(function (r) {
        return h('div', { class: 'renfort-reponse ' + r.statut },
          h('b', { text: (r.statut === 'accorde' ? 'Accordé' : 'Refusé') + ' : ' + pluriel(r.nombre, objet === 'equipe' ? 'personne' : 'véhicule') + ' de plus' }),
          r.reponse ? h('span', { text: r.reponse }) : null);
      });
      if (lecture() || etat.equipe) return remplacer(zone, histo);
      if (attente) return remplacer(zone, histo, h('div', { class: 'renfort-attente' },
        h('b', { text: 'Demande envoyée, en attente de FLORE' }), h('span', { text: '« ' + attente.motif + ' »' })));
      var ouvert = false;
      var id = 'r' + (++compteurId);
      var motif = h('textarea', { id: id, rows: 2, maxlength: 500, placeholder: objet === 'equipe' ? 'Par exemple : une personne de plus pour le service du midi' : 'Par exemple : un camion frigorifique en plus de la voiture' });
      var msg = h('div', { 'aria-live': 'polite' });
      var envoyer = h('button', { type: 'button', class: 'bouton bouton-secondaire', text: 'Envoyer la demande' });
      envoyer.addEventListener('click', async function () {
        var t = motif.value.trim();
        if (t.length < 5) { remplacer(msg, h('div', { class: 'message message-alerte', text: 'Expliquez en quelques mots pourquoi vous en avez besoin.' })); return; }
        envoyer.disabled = true;
        try { await api.renfortDemander(objet, 1, t); toast('Demande envoyée'); await chargerRenforts(); }
        catch (err) { envoyer.disabled = false; remplacer(msg, h('div', { class: 'message message-erreur', role: 'alert', text: messageErreur(err) })); }
      });
      var formulaireRenfort = h('div', { class: 'renfort-form' },
        h('div', { class: 'champ' }, h('label', { for: id, text: 'Pourquoi en avez-vous besoin ?' }), motif),
        h('div', { class: 'actions' }, envoyer), msg);
      var lien = h('button', { type: 'button', class: 'lien-bouton', text: 'Besoin d\'' + mot + ' de plus ? Faire une demande', onclick: function () {
        ouvert = !ouvert; formulaireRenfort.hidden = !ouvert; if (ouvert) motif.focus();
      } });
      formulaireRenfort.hidden = true;
      remplacer(zone, histo, lien, formulaireRenfort);
    }
    async function chargerRenforts() {
      try { renforts = await api.renforts(); } catch (err) { renforts = []; }
      blocRenfort('equipe', zoneRenfortEquipe); blocRenfort('vehicule', zoneRenfortVehicule);
    }
    blocRenfort('equipe', zoneRenfortEquipe); blocRenfort('vehicule', zoneRenfortVehicule);
    if (api.renforts) chargerRenforts();

    // Ce que l'exposant apporte déclenche la règle qui va avec, et seulement celle-là (pourquoi + où agir)
    var zoneMateriel = h('div', { class: 'pile', style: 'gap:8px' });
    function majMateriel() {
      var mat = (m.reponses || {}).materiel || [], a = function (x) { return mat.indexOf(x) >= 0; };
      var branche = ['frigo', 'cuisson', 'eclairage'].filter(a).length > 0;
      remplacer(zoneMateriel,
        a('rallonges') ? h('div', { class: 'message message-info' }, h('b', { text: 'Rallonges et multiprises : ' }), 'marquage CE, câble entièrement déroulé, jamais une multiprise branchée sur une autre. Pourquoi : un câble enroulé ou des prises en cascade chauffent, c\'est la première cause de départ de feu électrique.') : null,
        branche ? h('div', { class: 'message message-info' }, h('b', { text: 'Ce qui se branche : ' }), 'frigo, cuisson et éclairage comptent dans votre puissance électrique. Vérifiez-la dans ', h('a', { href: '#/stand', text: 'Mon stand' }), '.') : null,
        a('cuisson') ? h('div', { class: 'message message-info' }, h('b', { text: 'Cuisson : ' }), 'extincteur et hotte sont dans ', h('a', { href: '#/engagements', text: 'Mes engagements' }), '.') : null);
    }
    majMateriel();
    var c = function (k, o) { return champ(Object.assign({ valeur: m[k], surSaisie: function (v) { m[k] = v; s.sauver(); } }, o)); };
    return h('div', { class: 'pile' },
      entetePage('Étape 7 · Le jour J', 'Ma logistique', 'Pour préparer vos badges, votre accès et votre installation.'),
      bandeauVerrou(),
      enteteSection('logistique'),
      avisBrouillon('logistique', s),
      legendeRequis(),
      carte(null, [h('h2', null, 'Votre équipe sur place', marqueRequis()), h('p', { class: 'discret', text: pluriel(maxEquipe, 'personne') + ' pour votre stand, celles qui montent ou tiennent le stand. Badges inclus.' }), zoneEquipe, zoneRenfortEquipe]),
      carte(null, [h('h2', null, 'Vos véhicules', marqueRequis()), h('p', { class: 'discret', text: (maxVehicules > 1 ? pluriel(maxVehicules, 'véhicule') + ' autorisés' : 'Un véhicule inclus') + ', jusqu\'à 3,5 t (permis B), pour le déchargement et le parking exposants. Aucun véhicule dans les halls. Un deuxième véhicule, ou plus : faites la demande ci-dessous. Poids lourd sur demande.' }), h('p', { class: 'message message-info', text: 'Le plan du parking, avec l\'endroit où vous garer pour décharger et recharger, est en préparation. Il apparaîtra ici, dans votre espace, avant le festival.' }), zoneVehicules, zoneRenfortVehicule]),
      FOODTRUCK_2027 && questions('logistique', 'foodtruck', e, m.reponses).length ? carte('Votre food truck', blocQuestions('logistique', 'foodtruck', m, s)) : null,
      carte(null, [h('h2', null, 'Votre créneau de montage', marqueRequis()),
        h('p', { class: 'discret', text: 'Indicatif : vous pourrez le changer jusqu\'au jour J. Il nous sert seulement à étaler les arrivées.' }),
        groupeRadios('arrivee', [['vendredi_14_18', 'Vendredi 16 avril, de 14h à 18h'], ['samedi_7_9', 'Samedi 17 avril, dès 7h (produits et matériel prêts à 9h)']], m.arrivee, function (v) { m.arrivee = v; s.sauver(); }),
        c('heure_arrivee_precise', { label: 'Heure d\'arrivée prévue (facultatif)', max: 100, placeholder: 'Par exemple : vers 15h30' })]),
      carte('Votre matériel', [blocQuestions('logistique', 'materiel', m, s, majMateriel), zoneMateriel,
        c('materiel_apporte', { label: 'Autre chose, ou une précision (facultatif)', max: 2000, multi: true, lignes: 2, aide: 'Par exemple : une vitrine de 1,20 m, un frigo de 150 W.' })]),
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
      entetePage('Toujours ouvert', 'Mes messages', 'Une question, une modification après le ' + jourLong(f.parametres.date_fiche_figee || '2027-03-31') + ' ? Écrivez-nous ici, nous vous répondons sur cette page.'),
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

  // Infos pratiques : le jour J en ligne de temps, la liste du coffre à cocher, les interdits en tuiles
  function cleCoffre() { return 'flore-coffre-' + etat.fiche.exposant.id; }
  // Les chiffres de FLORE (23/12/2026) : agrégés et anonymes, publiés par le robot le 1er et le 15 (table donnees_publiques).
  // Le lien du menu n'apparaît que lorsqu'il y a des chiffres ; sinon la page renvoie à l'accueil.
  function chiffresPrets() {
    if (!window.FLORE_CHIFFRES) return false;
    return !!window.FLORE_CHIFFRES.suivre(api.rpc, api.demo, function () { majOnglets(); if (pageCourante() === 'chiffres') afficher(true); });
  }
  function pageChiffres() {
    if (!chiffresPrets()) return pageAccueil();
    var zone = h('div', { class: 'carte chf-carte' });
    zone.innerHTML = window.FLORE_CHIFFRES.html(window.FLORE_CHIFFRES.suivre(api.rpc, api.demo), { pour: 'exposant', sansTitre: true });
    return h('div', { class: 'pile' }, heroFlore('Les chiffres de FLORE', 'Qui viendra à votre stand : le public de FLORE, en vrais chiffres, mis à jour tous les quinze jours.'), zone);
  }
  function pageInfos() {
    var f = etat.fiche, p = f.parametres, e = f.exposant;
    var cuisine = CUISINE.indexOf(e.espace) >= 0;
    var rep = reponses(f), cuit = cuisine || ['journee', 'midi_soir', 'ponctuel'].indexOf(rep.cuisson) >= 0;
    var frais = (f.produits || []).some(function (x) { return x.conservation === 'frais' || x.conservation === 'surgele'; });
    var JOUR = [
      ['Vendredi 16 avril', '14 h-18 h', 'Installation, au choix', 'Vous montez votre stand la veille, au calme. La nuit, le site n\'est pas gardé : repartez avec votre caisse et vos objets de valeur.'],
      ['Samedi 17 avril', 'dès 7 h', 'Installation, au choix', 'Ou le matin même : tout doit être prêt à 9 h, surtout au Jardin des Saveurs.'],
      ['Samedi', '9 h-11 h', 'Le comité FLORE passe sur les stands', 'Produits, étiquettes, matériel : on vérifie ensemble. Il repasse pendant l\'ouverture.'],
      ['Samedi', '11 h', 'Ouverture au public', 'C\'est parti jusqu\'au soir.'],
      ['Samedi', '22 h', 'Fermeture', 'Le public sort du hall. Aucun départ ni rangement avant le feu vert de FLORE.'],
      ['Samedi', '22 h-minuit', 'Démontage', 'Au feu vert de FLORE, une fois le dernier visiteur sorti. Tout est parti à minuit : pas de démontage le dimanche.']
    ];
    var COFFRE = [
      ['diable', 'Diable ou chariot', 'Vous déchargez en autonomie : pas de prêt de matériel ni de porteurs. Des coordinateurs FLORE vous orientent.'],
      ['caisse', 'Fond de caisse et terminal de carte', 'Pas de monnaie sur place.'],
      ['ardoise', 'Une ardoise par produit', 'Le nom, le prix et les allergènes, écrits par vous. Le QR code FLORE vient en plus.'],
      ['pince', 'Pinces et cloches', 'Une pince par produit, le déballé sous cloche.'],
      ['nappe', 'Un décor autoporté', 'Classé M1, avec la preuve. Rien d\'accroché ni de suspendu.'],
      frais ? ['froid', 'Frigo ou vitrine branchés, et un thermomètre', '+4 °C au plus pour le frais, −18 °C pour le surgelé : c\'est la loi. Relevés notés par écrit. La glacière ne sert qu\'au trajet.'] : null,
      ['rallonge', 'Rallonges aux normes', 'Marquage CE, câble déroulé.'],
      cuit ? ['extincteur', 'Votre extincteur', 'Adapté, type confirmé avant le 15 mars. Avec une friteuse : classe F et couverture anti-feu.'] : null,
      ['poubelle', 'Bidons pour vos huiles', 'Déchets courants triés dans les bacs FLORE. Huiles, graisses, palettes et gros volumes : vous les remportez.']
    ].filter(Boolean);
    var INTERDITS = [
      ['vehicule', 'Pas de véhicule dans le hall'], ['colis', 'Pas de colis livrés sur place'], ['scotch', 'Rien d\'accroché ni de suspendu'],
      ['feu', 'Ni gaz, ni barbecue, ni feu de bois'], ['boisson', 'Pas de vente de boissons'], ['horloge', 'Pas de départ avant le feu vert de FLORE'],
      ['musique', 'Ni musique, ni enceinte, ni micro'], ['cigarette', 'Ni cigarette ni vapotage']
    ];
    var coche = {}; try { coche = JSON.parse(localStorage.getItem(cleCoffre()) || '{}') || {}; } catch (er) { coche = {}; }
    var compteCoffre = h('span', { class: 'coffre-compte' });
    var majCoffre = function () { var n = COFFRE.filter(function (c) { return coche[c[0]]; }).length; compteCoffre.textContent = n === COFFRE.length ? '✓ Tout est prêt' : n + ' sur ' + COFFRE.length; };
    majCoffre();
    var maps = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent('Ainterexpo, Bourg-en-Bresse');
    var textes = (f.contenus || []).map(function (c) {
      var corps = h('div', { class: 'md' }); corps.innerHTML = window.FLORE_MD ? window.FLORE_MD.rendre(c.texte) : '';
      var d = h('details', { class: 'repli', id: 'texte-' + c.cle }, h('summary', { text: c.titre }), corps); return d;
    });
    return h('div', { class: 'pile infos' },
      heroFlore('Infos pratiques', 'Samedi 17 avril 2027, Ainterexpo, Bourg-en-Bresse.'),
      h('div', { class: 'infos-lieu' }, picto('lieu', 30),
        h('div', null, h('b', { text: 'Ainterexpo, Bourg-en-Bresse' }), h('span', { class: 'discret', text: 'Le plan du parking et des zones de déchargement arrive dans votre espace avant le festival.' })),
        h('a', { class: 'bouton bouton-secondaire', href: maps, target: '_blank', rel: 'noopener', text: 'Itinéraire' })),
      h('section', { class: 'pile', 'aria-labelledby': 'i-jour' }, h('h2', { id: 'i-jour', class: 'infos-titre', text: 'Votre journée' }),
        h('ol', { class: 'situation' }, JOUR.map(function (x, k) {
          return h('li', { class: 'situation-etape ' + (k === 3 ? 'situation-cours' : 'situation-avenir') },
            h('span', { class: 'situation-rond', 'aria-hidden': 'true', text: '' }),
            h('div', { class: 'situation-corps' },
              h('div', { class: 'situation-tete' }, h('h2', { text: x[2] }), h('span', { class: 'situation-etat', text: x[0] + ' · ' + x[1] })),
              h('p', { text: x[3] })));
        }))),
      h('section', { class: 'pile', 'aria-labelledby': 'i-coffre' },
        h('div', { class: 'infos-titre-ligne' }, h('h2', { id: 'i-coffre', class: 'infos-titre', text: 'Dans votre coffre' }), compteCoffre),
        h('p', { class: 'discret', text: 'Cochez au fur et à mesure : la liste reste sur cet appareil.' }),
        h('div', { class: 'coffre' }, COFFRE.map(function (c) {
          var cb = h('input', { type: 'checkbox', checked: !!coche[c[0]] });
          var lab = h('label', { class: 'coffre-item' + (coche[c[0]] ? ' fait' : '') }, cb, picto(c[0], 30), h('span', null, h('b', { text: c[1] }), h('small', { text: c[2] })));
          cb.addEventListener('change', function () {
            coche[c[0]] = cb.checked; lab.classList.toggle('fait', cb.checked); majCoffre();
            try { localStorage.setItem(cleCoffre(), JSON.stringify(coche)); } catch (er) { /* rien */ }
          });
          return lab;
        }))),
      h('section', { class: 'pile', 'aria-labelledby': 'i-non' }, h('h2', { id: 'i-non', class: 'infos-titre', text: 'Ce qui n\'est pas possible' }),
        h('div', { class: 'interdits' }, INTERDITS.map(function (x) { return h('div', { class: 'interdit' }, picto(x[0], 30), h('b', { text: x[1] })); })),
        h('p', { class: 'discret' }, 'Pourquoi ? Tout est expliqué dans ', h('a', { href: '#/regles', text: 'Questions fréquentes' }), '.')),
      textes.length || p.cgv_url ? h('section', { class: 'pile', 'aria-labelledby': 'i-docs' }, h('h2', { id: 'i-docs', class: 'infos-titre', text: 'Documents' }),
        p.cgv_url ? h('a', { href: p.cgv_url, target: '_blank', rel: 'noopener', text: 'Conditions générales de vente exposant' }) : null, textes) : null,
      h('p', { class: 'aide-accueil' }, 'Une question pratique ? ', h('a', { href: '#/demandes', text: 'Écrivez-nous' })));
  }


  var RENDUS = {
    accueil: pageAccueil, kit: pageKit, paiements: pagePaiements, stand: pageStand, coordonnees: pageCoordonnees, communication: pageCommunication,
    produits: pageProduits, documents: pageDocuments, logistique: pageLogistique, demandes: function () { return window.FLORE_ECHANGES ? window.FLORE_ECHANGES.page() : pageDemandes(); }, infos: pageInfos,
    engagements: pageEngagements, regles: pageRegles, guide: pageGuide, bienvenue: pageBienvenue, chiffres: pageChiffres,
    // Anciennes adresses, redirigées dans afficher()
    signer: pageEngagements, ressources: pageGuide
  };

  // ================================================================== Navigation
  function pageCourante() {
    var m = window.FLORE_ROUTE.hash().match(/^#\/([a-z]+)/);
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
        : icoMenu(p.id);
      var reste = x && !x.fait && !x.sans ? h('span', { class: 'lat-reste', text: String(x.manque.length) }) : null;
      if (p.id === 'demandes' && window.FLORE_ECHANGES && window.FLORE_ECHANGES.nonLus) {
        var nl = window.FLORE_ECHANGES.nonLus(etat.fiche);
        if (nl) reste = h('span', { class: 'lat-nouveau', text: String(nl), title: nl > 1 ? nl + ' nouvelles réponses' : 'Nouvelle réponse' });
      }
      return h('a', { class: 'lat-lien', href: '#/' + p.id, 'aria-current': p.id === courant ? 'page' : null },
        puce, h('span', { class: 'lat-titre', text: p.court || p.titre }), reste,
        x ? h('span', { class: 'sr', text: x.fait ? ' (complet)' : x.sans ? '' : ' (' + x.manque.length + ' à compléter)' }) : null);
    };
    var place = placeDe(etat.fiche);
    var avecGuide = guideSections().length > 0;
    remplacer(zone,
      lien(PAGES[0]),
      lien(PAGES.filter(function (p) { return p.id === 'demandes'; })[0]),
      lien(PAGES.filter(function (p) { return p.id === 'paiements'; })[0]),
      h('div', { class: 'lat-groupe' }, h('span', { text: 'Dossier ' + (etat.fiche.parametres.edition || 2027) }), h('span', { class: 'lat-pourcent', text: b.pourcent + '\u202f%' })),
      h('div', { class: 'lat-jauge', 'aria-hidden': 'true' }, h('span', { style: 'width:' + b.pourcent + '%' })),
      PAGES.filter(function (p) { return p.groupe === 'dossier'; }).map(lien),
      h('div', { class: 'lat-groupe' }, h('span', { text: 'Ressources' })),
      PAGES.filter(function (p) { return p.groupe === 'aide' && p.id !== 'demandes' && p.id !== 'paiements' && (p.id !== 'guide' || avecGuide) && (p.id !== 'chiffres' || chiffresPrets()); }).map(lien),
      null);
    var nom = document.getElementById('lat-nom');
    if (nom) {
      // Logo de l'exposant au-dessus de son nom, dès qu'il est envoyé (lien signé gardé tant que le fichier ne change pas)
      var lg = fichiersDe('logo')[0];
      remplacer(nom, []);
      if (lg) {
        var im = h('img', { class: 'lat-logo', alt: '' }), cadre = h('span', { class: 'lat-logo-cadre', hidden: true }, im);
        nom.appendChild(cadre);
        var poser = function (u) { if (!u) return; im.onload = function () { cadre.hidden = false; }; im.src = u; };
        // Le logo s'affiche en 56 px : on garde sur l'appareil une miniature de 112 px (quelques Ko), liée au fichier.
        // Sans elle, chaque visite redemandait un lien signé (nouvelle adresse, donc pas de cache) puis l'image entière (jusqu'à 1 Mo).
        var cleMini = 'flore-logo-mini:' + lg.chemin, mini = null;
        try { mini = localStorage.getItem(cleMini); } catch (er) { /* rien */ }
        if (mini) poser(mini);
        else api.urlSignee(lg.chemin).then(function (u) {
          var src = new Image(); src.crossOrigin = 'anonymous';
          src.onload = function () {
            poser(u);
            try {
              var r = 112 / Math.min(src.width, src.height), cv = document.createElement('canvas');
              cv.width = Math.round(src.width * Math.min(1, r)); cv.height = Math.round(src.height * Math.min(1, r));
              cv.getContext('2d').drawImage(src, 0, 0, cv.width, cv.height);
              var d = cv.toDataURL('image/png');
              Object.keys(localStorage).forEach(function (k) { if (k.indexOf('flore-logo-mini:') === 0) localStorage.removeItem(k); });
              if (d.length < 200000) localStorage.setItem(cleMini, d);
            } catch (er) { /* stockage plein ou image protégée : on garde l'affichage normal */ }
          };
          src.onerror = function () { poser(u); };
          src.src = u;
        }, function () {});
      }
      nom.appendChild(h('span', { class: 'lat-nom-texte', text: etat.fiche.exposant.nom_affiche || '' }));
    }
  }

  // Anciennes adresses : #/signer/<code> ouvre le document dans Mes engagements, #/ressources ouvre le guide
  function redirection() {
    var hsh = window.FLORE_ROUTE.hash(), m;
    if ((m = hsh.match(/^#\/signer(?:\/([a-z0-9_]+))?/))) return '#/engagements' + (m[1] ? '/' + m[1] : '');
    if (/^#\/ressources/.test(hsh)) return '#/guide';
    if (/^#\/(situation|parcours)/.test(hsh)) return '#/accueil';
    if (/^#\/presentation/.test(hsh)) return '#/kit';
    // Première arrivée : le message d'accueil, une fois par appareil (jamais dans la vue FLORE)
    if (!etat.apercu && !etat.bienvenueFaite && !bienvenueVue() && pageCourante() === 'accueil') return '#/bienvenue';
    return null;
  }
  function afficher(garderDefilement) {
    if (!etat.fiche) return;
    var cible = redirection();
    etat.bienvenueFaite = true;
    if (cible) { history.replaceState(null, '', window.FLORE_ROUTE.lien(cible)); garderDefilement = false; }
    var id = pageCourante();
    var y = window.scrollY;
    etat.produitsEnCours = null;
    majOnglets();
    var contenu;
    try { contenu = RENDUS[id](); }
    catch (er) {
      // Une page qui échoue ne bloque plus la navigation : brouillon local écarté, puis message clair
      if (window.console) console.warn('Affichage de « ' + id + ' » impossible', er);
      ['identite', 'options', 'produits', 'communication', 'logistique', 'engagements'].forEach(effacerBrouillon);
      try { contenu = RENDUS[id](); }
      catch (er2) {
        contenu = h('div', { class: 'pile' }, entetePage(null, PAGES.find(function (p) { return p.id === id; }).titre),
          h('div', { class: 'message message-erreur', role: 'alert' }, 'Cette page n\'a pas pu s\'afficher. Rechargez la page ; si le problème continue, écrivez-nous à ' + C.contact + '.'));
      }
    }
    app.dataset.page = id; document.body.dataset.page = id;
    remplacer(app, h('div', { class: 'pile' }, etat.apercu ? bandeauEquipe() : null, bandeauAnnonce(), contenu));
    decorerTitres(app);
    if (window.FLORE_ECHANGES) window.FLORE_ECHANGES.placer(app, id);
    if (window.FLORE_ECHANGES && window.FLORE_ECHANGES.chat) window.FLORE_ECHANGES.chat();
    document.body.classList.remove('menu-ouvert');
    document.title = (etat.apercu ? 'Vue FLORE · ' : '') + PAGES.find(function (p) { return p.id === id; }).titre + ' · Espace exposant FLORE';
    if (garderDefilement) window.scrollTo(0, y);
    else { window.scrollTo(0, 0); app.focus({ preventScroll: true }); }
  }

  window.addEventListener('flore:route', function () { if (etat.fiche) afficher(false); });
  document.getElementById('menu').addEventListener('click', function () {
    var ouvert = document.body.classList.toggle('menu-ouvert');
    this.setAttribute('aria-expanded', ouvert ? 'true' : 'false');
  });
  document.getElementById('voile-menu').addEventListener('click', function () { document.body.classList.remove('menu-ouvert'); });

  // ================================================================== Connexion
  function porte(oui) { document.body.classList.toggle('mode-porte', !!oui && !etat.apercu); }
  function montrerSortie(visible) { document.getElementById('sortie').classList.toggle('cache', !visible || etat.apercu); }

  function ecranConnexion(message) {
    if (/^\/demande(\/|$)/.test(location.pathname)) history.replaceState(null, '', '/' + location.search);
    etat.fiche = null; majOnglets(); montrerSortie(false); porte(true);
    document.title = 'Connexion · Mon espace FLORE';
    var msg = h('div', { 'aria-live': 'polite' }, message ? h('div', { class: 'message message-erreur', role: 'alert', text: message }) : null);
    var email = h('input', { type: 'email', id: 'email', autocomplete: 'email', inputmode: 'email', required: true, value: etat.email, placeholder: 'vous@exemple.fr' });
    var bouton = h('button', { type: 'submit', class: 'bouton bouton-principal bouton-plein', text: 'Recevoir mon code' });
    var form = h('form', { class: 'pile', style: 'gap:14px', novalidate: true },
      h('div', { class: 'champ' }, h('label', { for: 'email', text: 'Votre adresse e-mail' }), email),
      h('label', { class: 'case' },
        h('input', { type: 'checkbox', id: 'rester', checked: etat.rester, onchange: function (ev) { etat.rester = ev.target.checked; } }),
        h('span', null, 'Rester connecté 30 jours sur cet appareil', h('span', { class: 'discret', style: 'display:block', text: 'À décocher sur un ordinateur partagé.' }))),
      bouton, msg);
    // Adresse sans doute mal tapée (gmail.fr, hotmial.com…) : « Vouliez-vous dire … ? » sous le champ (assets/demande-acces.js)
    var sugg = window.FLORE_ADRESSE ? window.FLORE_ADRESSE.brancher(email) : null;
    form.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var v = email.value.trim().toLowerCase();
      remplacer(msg);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) { remplacer(msg, h('div', { class: 'message message-alerte', role: 'alert', text: 'Saisissez une adresse e-mail valide.' })); return; }
      if (sugg && sugg.retenir()) { remplacer(msg, h('div', { class: 'message message-alerte', role: 'alert', text: 'Vérifiez votre adresse e-mail : corrigez-la avec la suggestion, ou envoyez de nouveau pour la garder.' })); return; }
      bouton.disabled = true; bouton.textContent = 'Envoi du code…';
      try {
        await api.envoyerCode(v);
        etat.email = v; ecranCode();
      } catch (e) {
        bouton.disabled = false; bouton.textContent = 'Recevoir mon code';
        var texte = /rate|too many|security purposes/i.test(e.message || '') || e.status === 429
          ? 'Trop de demandes de code. Patientez une minute, puis réessayez.'
          : /error sending .*e-?mail|recipient address rejected|does not accept mail/i.test(e.message || '') ? 'Le mail n\'a pas pu être livré à cette adresse. Vérifiez-la (faute de frappe, par exemple gmail.fr au lieu de gmail.com).'
          : /fetch|network|load failed/i.test(e.message || '') ? 'Connexion impossible. Vérifiez votre réseau et réessayez.'
          : 'Cette adresse n\'est pas reconnue. Écrivez-nous à ' + C.contact + '.';
        if (/pas reconnue/.test(texte) && window.FLORE_DEMANDE) texte = 'Cette adresse n\'a pas encore d\'accès. Demandez-le ci-dessous : FLORE valide et vous envoie votre code.';
        remplacer(msg, h('div', { class: 'message message-erreur', role: 'alert', text: texte }));
        if (window.FLORE_DEMANDE && /pas encore d'accès/.test(texte)) { etat.email = v; ecranChoixDemande(true); }
      }
    });
    remplacer(app, h('div', { class: 'connexion' }, h('div', { class: 'carte pile', style: 'gap:18px' },
      h('div', { class: 'titre-page' }, h('span', { class: 'surtitre', text: 'Connexion' }), h('h1', { text: 'Bienvenue sur votre espace' }),
        h('p', { text: 'Saisissez l\'adresse e-mail que vous avez communiquée à FLORE. Vous recevez un code de connexion, puis vous arrivez directement dans votre espace.' })),
      form,
      window.FLORE_DEMANDE ? h('p', { class: 'da-entre' }, 'Pas encore d\'accès ? ', h('button', { type: 'button', class: 'da-lien', text: 'Demander l\'accès', onclick: function () { etat.email = email.value.trim().toLowerCase(); ecranChoixDemande(false); } })) : null)));
    setTimeout(function () { email.focus(); }, 50);
  }
  // Porte d'entrée unique (14/12/2026) : on dit qui l'on est, puis la demande part du bon espace
  // Adresses propres en ligne (/presse/demande), « ?demande=… » en local où 404.html n'est pas servi
  function adresseDemande(esp, sous) {
    return /^(127\.0\.0\.1|localhost)$/.test(location.hostname) ? '/' + esp + '/?demande=' + sous : '/' + esp + '/' + sous;
  }
  function ecranChoixDemande(sansAcces) {
    porte(true); document.title = 'Demander l\'accès · Mon espace FLORE';
    var choix = [
      { nom: 'Exposant', txt: 'Un stand au Jardin des Saveurs ou à la Boutique', go: function () { ecranDemandeAcces(); } },
      { nom: 'Pack Partenaire Digital', txt: '1 000 € HT, en ligne : votre marque sur le site et l\'Instagram de FLORE', url: adresseDemande('partenaire', 'pack-digital') },
      { nom: 'Partenariat sur mesure', txt: 'Stand de marque, animation, visibilité : sur devis', url: adresseDemande('partenaire', 'sur-mesure') },
      { nom: 'Bénévole ou comité', txt: 'Rejoindre l\'équipe du festival', url: adresseDemande('benevole', 'demande') },
      { nom: 'Journaliste', txt: 'Une demande d\'accréditation presse', url: adresseDemande('presse', 'demande') },
      { nom: 'Créateur de contenu', txt: 'Rejoindre le Club Influence', url: adresseDemande('club', 'demande') }
    ];
    remplacer(app, h('div', { class: 'connexion' }, h('div', { class: 'carte pile', style: 'gap:16px' },
      h('div', { class: 'titre-page' }, h('span', { class: 'surtitre', text: 'FLORE 2027' }), h('h1', { text: 'Demander l\'accès' }),
        h('p', { text: (sansAcces ? 'Cette adresse n\'a pas encore d\'accès. ' : '') + 'Vous êtes :' })),
      h('div', { class: 'pile', style: 'gap:10px' }, choix.map(function (c) {
        return h('button', { type: 'button', class: 'bouton bouton-secondaire bouton-plein', style: 'flex-direction:column;align-items:flex-start;padding:12px 16px;min-height:0;text-align:left',
          onclick: function () { if (c.go) c.go(); else location.href = c.url; } },
          h('b', { text: c.nom }), h('span', { class: 'discret', text: c.txt }));
      })),
      h('button', { type: 'button', class: 'bouton-lien', text: 'J\'ai déjà un accès : recevoir mon code', onclick: function () { ecranConnexion(); } }))));
  }
  // Pas encore d'accès : la demande part dans le Dashboard, le code arrive après validation (assets/demande-acces.js)
  function ecranDemandeAcces() {
    porte(true); document.title = 'Demander l\'accès · Espace exposant FLORE';
    var zone = h('div');
    remplacer(app, h('div', { class: 'connexion' }, h('div', { class: 'carte pile', style: 'gap:18px' },
      h('div', { class: 'titre-page' }, h('span', { class: 'surtitre', text: 'FLORE 2027 · Exposants' })), zone)));
    window.FLORE_DEMANDE.monter(zone, { espace: 'exposant', email: etat.email, bouton: 'bouton bouton-principal bouton-plein', retour: function () { ecranConnexion(); } });
  }

  function ecranCode() {
    porte(true); document.title = 'Code de connexion · Mon espace FLORE';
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
      if (v.length < 6) { remplacer(msg, h('div', { class: 'message message-alerte', role: 'alert', text: 'Saisissez tous les chiffres du code.' })); return; }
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
      if (code.value.length === 8) valider();   // code à 8 chiffres : envoi d'office ; plus court : le bouton
    });
    remplacer(app, h('div', { class: 'connexion' }, h('div', { class: 'carte pile', style: 'gap:18px' },
      h('div', { class: 'titre-page' }, h('span', { class: 'surtitre', text: 'Étape 2 sur 2' }), h('h1', { text: 'Saisissez votre code' }),
        h('p', null, 'Nous venons d\'envoyer un code à ', h('b', { text: etat.email }), '.')),
      form)));
    lancerMinuteur();
    setTimeout(function () { code.focus(); }, 50);
  }

  function ecranNonReconnu(admin) {
    etat.fiche = null; majOnglets(); montrerSortie(true); porte(true);
    remplacer(app, h('div', { class: 'connexion' }, h('div', { class: 'carte pile', style: 'gap:16px' },
      admin
        ? [h('h1', { text: 'Adresse d\'administration' }), h('p', { text: 'Cette adresse donne accès à l\'administration de l\'espace exposant, dans le Dashboard FLORE.' }),
           h('a', { class: 'bouton bouton-principal', href: QG, text: 'Ouvrir le Dashboard FLORE' })]
        : [h('h1', { text: 'Adresse non reconnue' }), h('p', null, 'Cette adresse n\'est pas reconnue. Écrivez-nous à ', h('a', { href: 'mailto:' + C.contact, text: C.contact }), '.')],
      h('button', { type: 'button', class: 'bouton-lien', text: 'Se déconnecter', onclick: function () { api.deconnexion().then(function () { ecranConnexion(); }); } }))));
  }

  // Les autres espaces (partenaire, équipe, presse, Club) : après le code, chacun arrive directement dans le sien
  var AUTRES_ESPACES = [
    { rpc: 'partenaire_espace_lire', cle: 'flore-partenaires-session', url: '/partenaire/', nom: 'Espace partenaire' },
    { rpc: 'benevole_espace_lire', cle: 'flore-benevole-session', url: '/benevole/', nom: 'Espace équipe' },
    { rpc: 'presse_espace_lire', cle: 'flore-presse-session', url: '/presse/', nom: 'Espace presse' },
    { rpc: 'club_espace_lire', cle: 'flore-club-session', url: '/club/', nom: 'Club Influence' }
  ];
  async function mesEspaces() {
    if (api.demo || !api.client) return [];
    var r = await Promise.all(AUTRES_ESPACES.map(function (e) {
      return api.client.rpc(e.rpc).then(function (x) { return !x.error && x.data ? e : null; }, function () { return null; });
    }));
    return r.filter(Boolean);
  }
  // La session est déplacée (jamais copiée) vers l'espace choisi : un seul onglet renouvelle la connexion
  function entrer(e) {
    try { api.client.auth.stopAutoRefresh(); } catch (x) { /* rien */ }
    var k = 'flore-exposants-session', v = null;
    try { v = localStorage.getItem(k) || sessionStorage.getItem(k); } catch (x) { /* rien */ }
    if (v) { try { localStorage.setItem(e.cle, v); localStorage.removeItem(k); sessionStorage.removeItem(k); } catch (x) { /* rien */ } }
    location.replace(e.url);
  }
  function ecranEspaces(liste) {
    etat.fiche = null; majOnglets(); montrerSortie(true); porte(true);
    document.title = 'Mon espace FLORE';
    remplacer(app, h('div', { class: 'connexion' }, h('div', { class: 'carte pile', style: 'gap:16px' },
      h('div', { class: 'titre-page' }, h('span', { class: 'surtitre', text: 'FLORE 2027' }), h('h1', { text: 'Choisissez votre espace' }),
        h('p', { text: 'Votre adresse ouvre plusieurs espaces FLORE.' })),
      h('div', { class: 'pile', style: 'gap:10px' }, liste.map(function (e) {
        return h('button', { type: 'button', class: 'bouton bouton-principal bouton-plein', text: e.nom, onclick: function () { entrer(e); } });
      })),
      h('button', { type: 'button', class: 'bouton-lien', text: 'Se déconnecter', onclick: function () { api.deconnexion().then(function () { ecranConnexion(); }); } }))));
  }

  async function chargerFiche() {
    porte(false);
    remplacer(app, h('div', { class: 'chargement', text: 'Chargement de votre espace…' }));
    try {
      var f = etat.apercu ? await api.lireApercu(APERCU) : await api.lire();
      if (!f && etat.apercu) {
        remplacer(app, h('div', { class: 'connexion' }, h('div', { class: 'carte pile', style: 'gap:12px' },
          h('h1', { text: 'Fiche introuvable' }), h('p', { text: 'Cette structure n\'existe plus, ou votre compte n\'a pas accès à la vue FLORE.' }))));
        return;
      }
      if (!f) {
        var liste = await mesEspaces();
        if (liste.length === 1) { entrer(liste[0]); return; }
        if (liste.length > 1) { ecranEspaces(liste); return; }
        var admin = false;
        try { admin = await api.estAdmin(); } catch (e) { /* rien */ }
        ecranNonReconnu(admin);
        return;
      }
      etat.fiche = f;
      // Documents à signer et guide exposant, en parallèle ; l'adresse connectée (« Vous » dans les accès)
      var guide = api.lireGuide ? api.lireGuide().catch(function () { return []; }) : Promise.resolve([]);
      var sess = etat.apercu ? Promise.resolve(null) : api.session().catch(function () { return null; });
      var r = await Promise.all([SIG ? SIG.charger() : null, guide, sess]);
      etat.guide = r[1] || [];
      if (r[2] && r[2].user && r[2].user.email) etat.moi = String(r[2].user.email).toLowerCase();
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
    messageErreur: messageErreur, etat: etat, api: api, apercuId: APERCU, afficher: afficher,
    // Après une signature : la fiche relue (la CGV signée vaut acceptation, la charte signée vaut déclaration)
    rechargerFiche: async function () { try { var f = etat.apercu ? await api.lireApercu(APERCU) : await api.lire(); if (f) etat.fiche = f; } catch (e) { /* la signature est faite */ } } });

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
    // Lien du site public : « ?demande=exposant » ouvre la demande d'accès exposant, « ?demande » le choix du profil
    var dem = (location.search.match(/[?&]demande(?:=([a-z]+))?\b/) || [])[0] ? ((location.search.match(/[?&]demande=([a-z]+)/) || [])[1] || 'choix') : null;
    // Adresses propres : /demande (choix du profil), /demande/exposant
    var dp = location.pathname.match(/^\/demande(?:\/([a-z]+))?\/?$/); if (dp) dem = dp[1] || 'choix';
    if (s && dp) history.replaceState(null, '', '/' + location.search);
    // Ancien lien « /?demande=exposant » : on remet l'adresse propre (/demande/exposant), sauf en local
    if (!dp && dem && !/^(127\.0\.0\.1|localhost)$/.test(location.hostname)) {
      var resteQ = location.search.replace(/[?&]demande(=[a-z]+)?/, '').replace(/^&/, '?');
      history.replaceState(null, '', (s ? '/' : '/demande' + (dem === 'choix' ? '' : '/' + dem)) + (resteQ === '?' ? '' : resteQ));
    }
    if (s) await chargerFiche();
    else if (dem && window.FLORE_DEMANDE) { if (dem === 'exposant') ecranDemandeAcces(); else ecranChoixDemande(false); }
    else ecranConnexion();
  }

  demarrer();
})();
