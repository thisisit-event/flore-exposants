// FLORE 2027 · Administration · Tableau de bord de contrôle (CONSIGNES.md, sections 10, 16, 17 et 18)
// Reprend le fonctionnement de l'artefact « FLORE Exposants », branché sur Supabase.
// Lecture et écriture directes sur les tables, protégées par RLS : admin = tout ;
// comité = lecture de tout, modification des structures attribuées, relances, demandes et textes.
(function () {
  'use strict';

  var C = window.FLORE_CONFIG, api = window.FLORE_API, MD = window.FLORE_MD;
  var db = api && api.client;
  var $ = function (s) { return document.querySelector(s); };
  var esc = MD.echapper;
  var eur = function (n) { return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(Number(n) || 0); };
  var dateC = function (iso) { return iso ? new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', timeZone: 'Europe/Paris' }).format(new Date(iso)) : ''; };
  var dateH = function (iso) { return iso ? new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' }).format(new Date(iso)) : ''; };
  var dateL = function (iso) { return iso ? new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', timeZone: 'Europe/Paris' }).format(new Date(iso)) : ''; };
  var jours = function (iso) { return iso ? Math.floor((Date.now() - new Date(iso)) / 864e5) : null; };
  var pluriel = function (n, mot, motP) { return n + ' ' + (n > 1 ? (motP || mot + 's') : mot); };
  var SANS_NOUVELLES = 10;

  var ESPACES = { jardin: 'Jardin des Saveurs', boutique: 'Boutique FLORE', foodtruck: 'Food truck', cocon: 'Cocon FLORE', nd: 'Espace à définir' };
  var ETAPES = { prospect: 'Prospect', appele: 'En contact', devis_envoye: 'Devis envoyé', signe: 'Signé', paye: 'Payé', fiche_recue: 'Fiche reçue', conforme: 'Conforme', refuse: 'Refusé', desiste: 'Désisté' };
  var TYPES = { exposant: 'Exposant', partenaire: 'Partenaire', association: 'Association', intervenant: 'Intervenant', presse: 'Presse', prestataire: 'Prestataire', autre: 'Autre' };
  var POINTS = { rouge: 'Bloqué ou sans nouvelles', orange: 'En cours', vert: 'Complet ou validé', gris: 'Prospect' };
  var FACTURES = { a_faire: 'À faire', envoyee: 'Envoyée', payee: 'Payée' };
  var COULEURS = { vert: 'Vert', orange: 'Orange', rouge: 'Rouge' };
  var ETATS_DOC = { recu: 'Reçu', valide: 'Validé', a_refaire: 'À refaire' };
  var STATUTS = { recue: 'Reçue', en_cours: 'En cours', repondue: 'Répondue' };
  var DOCS = { assurance: 'Assurance RC', kbis: 'Kbis', hygiene: 'Attestation d\'hygiène', certification: 'Certification', logo: 'Logo', photo: 'Photo', etiquette: 'Étiquette', presentoir: 'Présentoir', autre: 'Autre document' };
  var DOCS_EXP = { assurance: 'votre attestation d\'assurance responsabilité civile, valable le 17 avril 2027', kbis: 'votre extrait Kbis de moins de 6 mois', hygiene: 'votre attestation de formation à l\'hygiène alimentaire' };
  var SOURCES = { certifie_afdiag: 'Certifié AFDIAG', emballe_mention: 'Emballé avec mention', fait_maison: 'Fait maison' };
  var ARRIVEES = { vendredi_14_18: 'Vendredi 14h-18h', samedi_7_9: 'Samedi 7h-9h' };
  var MOTIFS = { sans_nouvelles: 'Sans nouvelles', pieces_manquantes: 'Pièces manquantes', ticket_non_paye: 'Ticket non payé', invitation: 'Invitation', autre: 'Autre' };
  var STATUTS_TEXTE = { reference: 'Référence v1', brouillon: 'Brouillon', publie: 'Publié' };
  var CATEGORIES = ['Restauration (plats sur place)', 'Traiteur et plats à emporter', 'Snacks salés et apéritif', 'Pâtisserie et douceurs', 'Biscuiterie', 'Boulangerie et pains', 'Glaces et desserts frais', 'Épicerie salée', 'Épicerie sucrée', 'Boissons', 'Bien-être et santé', 'Livres, ateliers et services', 'Autre'];
  var SALE = ['Restauration (plats sur place)', 'Traiteur et plats à emporter', 'Snacks salés et apéritif'];
  var PRISES = ['signe', 'paye', 'fiche_recue', 'conforme'];
  var CUISINE = ['jardin', 'foodtruck'];

  var moi = { email: '', role: '' };
  var D = null, E = [], PAR_ID = {};
  var contenus = null;
  var etat = { vue: 'accueil', fiche: null, recherche: '', point: '', espace: '', etape: '', type: '', acces: '', membre: '', inactifs: false, cpt: '', contactsEtape: '', texte: null };

  var estAdmin = function () { return moi.role === 'admin'; };
  async function q(p) { var r = await p; if (r.error) throw r.error; return r.data; }
  function toast(t) { var el = document.createElement('div'); el.className = 'toast'; el.setAttribute('role', 'status'); el.textContent = t; document.body.appendChild(el); setTimeout(function () { el.remove(); }, 2400); }
  function erreurTexte(e) {
    var m = (e && (e.message || e.details)) || '';
    if (/duplicate key.*slug/i.test(m)) return 'Cet identifiant existe déjà.';
    if (/duplicate key.*cle/i.test(m)) return 'Un texte porte déjà cette clé.';
    if (/[àâéèêîôûç]/i.test(m)) return m;
    if (/permission|row-level/i.test(m)) return 'Action non autorisée pour votre compte.';
    if (/fetch|network/i.test(m)) return 'Connexion impossible. Vérifiez votre réseau.';
    return 'Erreur : ' + m;
  }
  async function copier(texte, msg) {
    try { await navigator.clipboard.writeText(texte); toast(msg || 'Copié'); }
    catch (e) { var t = document.createElement('textarea'); t.value = texte; document.body.appendChild(t); t.select(); try { document.execCommand('copy'); toast(msg || 'Copié'); } catch (e2) { toast('Sélectionnez et copiez le texte'); } t.remove(); }
  }
  function mailto(to, objet, corps) {
    return 'mailto:' + encodeURIComponent(to || '').replace(/%40/g, '@').replace(/%2C/g, ',') + '?subject=' + encodeURIComponent(objet || '') + '&body=' + encodeURIComponent(corps || '');
  }
  function csv(nom, lignes) {
    if (!lignes.length) { toast('Rien à exporter pour le moment.'); return; }
    var cell = function (v) { if (v === null || v === undefined) return ''; var s = typeof v === 'object' ? JSON.stringify(v) : String(v); return /[";\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    var cols = Object.keys(lignes[0]);
    var texte = '﻿' + [cols.join(';')].concat(lignes.map(function (l) { return cols.map(function (c) { return cell(l[c]); }).join(';'); })).join('\r\n');
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([texte], { type: 'text/csv;charset=utf-8' }));
    a.download = nom + '-' + new Date().toISOString().slice(0, 10) + '.csv';
    document.body.appendChild(a); a.click(); a.remove();
  }
  function val(id) { var el = document.getElementById(id); return el ? el.value.trim() : ''; }
  function coche(id) { var el = document.getElementById(id); return !!(el && el.checked); }
  function options(obj, actuelle, vide) {
    return (vide !== undefined ? '<option value="">' + esc(vide) + '</option>' : '') +
      Object.keys(obj).map(function (k) { return '<option value="' + esc(k) + '"' + (k === actuelle ? ' selected' : '') + '>' + esc(obj[k]) + '</option>'; }).join('');
  }

  // ================================================================== Données
  async function charger() {
    var r = await Promise.all([
      q(db.from('exposants').select('*')),
      q(db.from('produits').select('id,exposant_id,nom,sans_gluten,sans_lactose,vegan,source,allergenes,frais,ordre').order('ordre')),
      q(db.from('documents').select('*').order('cree_le')),
      q(db.from('exposant_options').select('*')),
      q(db.from('options_catalogue').select('*').order('ordre')),
      q(db.from('demandes').select('*').order('cree_le', { ascending: false })),
      q(db.from('relances').select('*').order('le')),
      q(db.from('admins').select('email,nom,role').order('email')),
      q(db.from('parametres').select('*').eq('id', true).single())
    ]);
    D = { exposants: r[0], produits: r[1], documents: r[2], options: r[3], catalogue: r[4], demandes: r[5], relances: r[6], admins: r[7], p: r[8] };
    calculer();
  }
  var verrouille = function () { return D && new Date() > new Date(D.p.date_verrouillage); };
  var prixOption = function (o) { var c = D.catalogue.find(function (x) { return x.code === o.option_code; }) || {}; return o.prix_ht_fige !== null && o.prix_ht_fige !== undefined ? Number(o.prix_ht_fige) : Number(c.prix_ht || 0); };

  function calculer() {
    var g = {};
    D.exposants.forEach(function (x) { g[x.id] = { produits: [], documents: [], options: [], demandes: [], relances: [] }; });
    ['produits', 'documents', 'options', 'demandes', 'relances'].forEach(function (k) {
      D[k].forEach(function (l) { if (g[l.exposant_id]) g[l.exposant_id][k].push(l); });
    });
    E = D.exposants.map(function (x) { return element(x, g[x.id]); });
    PAR_ID = {}; E.forEach(function (e) { PAR_ID[e.id] = e; });
  }

  function manques(x, prods, docs, opts) {
    var m = [];
    var ok = function (t) { return docs.some(function (d) { return d.type === t && d.etat !== 'a_refaire'; }); };
    var aRefaire = function (t) { return !ok(t) && docs.some(function (d) { return d.type === t && d.etat === 'a_refaire'; }); };
    if (x.facture_ticket !== 'payee') m.push({ k: 'ticket', t: x.facture_ticket === 'envoyee' ? 'Ticket : facture envoyée, pas encore payée' : 'Ticket : facture à envoyer', exp: x.facture_ticket === 'envoyee' ? 'le règlement de votre facture de réservation, envoyée par e-mail' : null });
    if (!(x.raison_sociale && x.siret && x.adresse_facturation)) m.push({ k: 'facturation', t: 'Coordonnées de facturation', exp: 'vos coordonnées de facturation (raison sociale, SIRET, adresse)' });
    var logo = docs.some(function (d) { return d.type === 'logo' && d.etat !== 'a_refaire'; });
    if (!(x.nom_affiche && x.texte_court && logo)) m.push({ k: 'communication', t: 'Communication (nom, texte court, logo)', exp: 'votre communication : nom du stand, texte court et logo' });
    if (x.espace !== 'cocon') {
      if (!prods.length) m.push({ k: 'produits', t: 'Produits', exp: 'la liste de vos produits, avec leurs allergènes' });
      if (!x.declaration_honneur) m.push({ k: 'declaration', t: 'Déclaration sur l\'honneur', exp: 'la déclaration sur l\'honneur, dans Mes produits' });
    }
    ['assurance', 'kbis'].concat(CUISINE.indexOf(x.espace) >= 0 ? ['hygiene'] : []).forEach(function (t) {
      if (!ok(t)) m.push({ k: t, t: (aRefaire(t) ? 'À refaire : ' : '') + DOCS[t], exp: (aRefaire(t) ? 'une nouvelle version de ' : '') + DOCS_EXP[t], rouge: aRefaire(t) });
    });
    var equipe = (x.equipe || []).filter(function (p) { return p.prenom && p.nom; }).length;
    if (!(equipe >= 2 && (x.vehicules || []).length >= 1 && x.arrivee && x.tel_jour_j)) m.push({ k: 'logistique', t: 'Logistique (équipe, véhicule, arrivée)', exp: 'votre logistique : équipe, véhicule et créneau d\'arrivée' });
    if (D.catalogue.some(function (c) { return c.actif && c.prix_ht !== null; }) && !opts.length) m.push({ k: 'options', t: 'Options : aucune choisie', exp: 'vos options (électricité, mobilier…), si vous en avez besoin' });
    return m;
  }

  function element(x, g) {
    var esp = ESPACES[x.espace] && x.espace !== 'nd' ? x.espace : 'nd';
    var inactif = x.etape === 'refuse' || x.etape === 'desiste';
    var prospect = x.etape === 'prospect';
    var exposant = x.type_contact === 'exposant';
    var manq = exposant && !prospect && !inactif ? manques(x, g.produits, g.documents, g.options) : [];
    var refaire = g.documents.some(function (d) { return d.etat === 'a_refaire'; });
    var dates = [x.cree_le, x.maj_le, x.derniere_connexion].concat(g.relances.map(function (r) { return r.le; }), g.demandes.map(function (d) { return d.cree_le; })).filter(Boolean).sort();
    var derniere = dates[dates.length - 1] || null;
    var age = jours(derniere);
    var point, raison;
    if (inactif) { point = 'gris'; raison = ETAPES[x.etape]; }
    else if (prospect) { point = 'gris'; raison = 'Prospect'; }
    else if (x.etape === 'conforme' || (exposant ? manq.length === 0 : PRISES.indexOf(x.etape) >= 0)) { point = 'vert'; raison = x.etape === 'conforme' ? 'Conforme' : 'Complet'; }
    else if (refaire) { point = 'rouge'; raison = 'Document à refaire'; }
    else if (age !== null && age > SANS_NOUVELLES) { point = 'rouge'; raison = 'Sans nouvelles depuis ' + age + ' jours'; }
    else if (verrouille() && manq.length) { point = 'rouge'; raison = 'Fiche verrouillée et incomplète'; }
    else { point = 'orange'; raison = manq.length ? pluriel(manq.length, 'élément manquant', 'éléments manquants') : 'En cours'; }
    var tel = x.telephone || x.tel_jour_j || '';
    var mail = x.email || (x.emails_acces || [])[0] || '';
    var nom = x.nom_affiche || x.raison_sociale || x.slug;
    var chiffres = [x.telephone, x.tel_jour_j].join(' ').replace(/\D/g, '');
    return {
      x: x, id: x.id, nom: nom, esp: esp, point: point, raison: raison, manq: manq, age: age, derniere: derniere,
      rel: g.relances, derniereRelance: g.relances.length ? g.relances[g.relances.length - 1].le : null,
      prods: g.produits, docs: g.documents, opts: g.options, dem: g.demandes,
      demOuvertes: g.demandes.filter(function (d) { return d.statut !== 'repondue'; }).length,
      tel: tel, mail: mail, inactif: inactif, prospect: prospect, exposant: exposant,
      rech: [nom, x.raison_sociale, x.responsable, x.email, (x.emails_acces || []).join(' '), x.telephone, x.tel_jour_j, x.ville, x.slug, x.categorie_offre, x.activite].join(' ').toLowerCase(),
      chiffres: chiffres
    };
  }

  // ================================================================== Messages prêts (vouvoiement, sans téléphone de FLORE)
  function prenom(x) { var r = (x.responsable || '').trim().split(/\s+/).filter(function (m) { return m && m !== m.toUpperCase(); }); return r[0] || ''; }
  function relanceDe(e) {
    var x = e.x, p = prenom(x), bj = 'Bonjour' + (p ? ' ' + p : '') + ',\n\n', sig = '\n\nL\'équipe FLORE';
    var items = e.manq.filter(function (m) { return m.exp; });
    if (!x.acces_ouvert || e.prospect) {
      return { motif: 'sans_nouvelles', objet: 'FLORE 2027 · Votre participation au festival', corps: bj +
        'Nous revenons vers vous au sujet de FLORE, le premier festival sans gluten et sans lactose, le samedi 17 avril 2027 à Ainterexpo, Bourg-en-Bresse.\n\n' +
        'Souhaitez-vous y participer ? Répondez simplement à ce mail : nous vous expliquons tout et nous vous ouvrons votre espace exposant.\n\nAu plaisir de vous lire,' + sig };
    }
    if (items.length) {
      return { motif: items.every(function (i) { return i.k === 'ticket'; }) ? 'ticket_non_paye' : 'pieces_manquantes',
        objet: 'FLORE 2027 · Votre dossier exposant, il manque quelques éléments', corps: bj +
        'Merci pour votre participation à FLORE. Pour finaliser votre dossier, il nous manque encore :\n\n' +
        items.map(function (i, n) { return (n + 1) + '. ' + i.exp; }).join('\n') +
        '\n\nTout se complète dans votre espace exposant : https://exposants.flore-festival.fr, avec l\'adresse ' + ((x.emails_acces || [])[0] || e.mail) +
        '. Vous avez jusqu\'au ' + dateL(D.p.date_verrouillage) + '.\n\nUne question ? Répondez simplement à ce mail.\n\nBelle journée,' + sig };
    }
    return { motif: 'sans_nouvelles', objet: 'FLORE 2027 · Des nouvelles de votre côté ?', corps: bj +
      'Nous prenons de vos nouvelles avant FLORE. Tout se passe bien de votre côté ? Une question, répondez simplement à ce mail.\n\nBelle journée,' + sig };
  }
  function invitationDe(e) {
    var x = e.x, p = prenom(x);
    return { motif: 'invitation', objet: 'FLORE 2027 · Votre espace exposant est ouvert', corps: 'Bonjour' + (p ? ' ' + p : '') + ',\n\n' +
      'Votre espace exposant FLORE est ouvert. Vous y renseignez tout ce qu\'il faut pour le festival : coordonnées, communication, produits, documents et logistique.\n\n' +
      'Pour vous connecter : https://exposants.flore-festival.fr avec l\'adresse ' + (x.emails_acces || []).join(' ou ') + '. Vous recevrez un code par e-mail, sans mot de passe.\n\n' +
      'Vous pouvez compléter votre fiche jusqu\'au ' + dateL(D.p.date_verrouillage) + '.\n\nAu plaisir de vous accueillir,\n\nL\'équipe FLORE' };
  }
  var GROUPES = {
    sans_nouvelles: { titre: 'Sans nouvelles depuis plus de ' + SANS_NOUVELLES + ' jours', objet: 'FLORE 2027 · Des nouvelles de votre côté ?',
      corps: function () { return 'Bonjour,\n\nNous revenons vers vous au sujet de FLORE, le samedi 17 avril 2027 à Ainterexpo, Bourg-en-Bresse. Où en êtes-vous ? Une question, répondez simplement à ce mail.\n\nBelle journée,\n\nL\'équipe FLORE'; } },
    pieces_manquantes: { titre: 'Pièces ou informations manquantes', objet: 'FLORE 2027 · Votre dossier exposant n\'est pas encore complet',
      corps: function () { return 'Bonjour,\n\nVotre dossier exposant FLORE n\'est pas encore complet. Connectez-vous sur https://exposants.flore-festival.fr avec votre adresse habituelle : la page d\'accueil de votre espace vous indique ce qu\'il reste à faire, avant le ' + dateL(D.p.date_verrouillage) + '.\n\nUne question ? Répondez simplement à ce mail.\n\nBelle journée,\n\nL\'équipe FLORE'; } },
    ticket_non_paye: { titre: 'Ticket non payé (facture envoyée)', objet: 'FLORE 2027 · Votre facture de réservation',
      corps: function () { return 'Bonjour,\n\nNotre facture de réservation vous a été envoyée par e-mail. Son règlement confirme votre place à FLORE. Si vous ne la retrouvez pas, répondez simplement à ce mail et nous vous la renvoyons.\n\nBelle journée,\n\nL\'équipe FLORE'; } }
  };
  function membresGroupe(k) {
    var actifs = E.filter(function (e) { return !e.inactif && !e.prospect; });
    if (k === 'sans_nouvelles') return actifs.filter(function (e) { return e.point === 'rouge' && e.age > SANS_NOUVELLES; });
    if (k === 'pieces_manquantes') return actifs.filter(function (e) { return e.x.acces_ouvert && e.manq.some(function (m) { return m.exp && m.k !== 'ticket'; }); });
    return actifs.filter(function (e) { return e.x.facture_ticket === 'envoyee'; });
  }

  // ================================================================== Écritures
  async function ecrire(fn, ok) {
    try { await fn(); if (ok) toast(ok); await rafraichir(); return true; }
    catch (e) { toast(erreurTexte(e)); return false; }
  }
  async function majStructure(id, patch, ok) {
    return ecrire(async function () {
      var r = await q(db.from('exposants').update(patch).eq('id', id).select('id'));
      if (!r.length) throw new Error('Vous ne pouvez modifier que les structures qui vous sont attribuées.');
    }, ok || 'Enregistré');
  }
  async function noterRelance(ids, motif, objet, groupee) {
    var lignes = ids.map(function (id) { return { exposant_id: id, motif: motif, objet: objet || null, groupee: !!groupee }; });
    return ecrire(function () { return q(db.from('relances').insert(lignes)); }, ids.length > 1 ? pluriel(ids.length, 'relance notée', 'relances notées') : 'Relance notée');
  }
  async function rafraichir() {
    var py = window.scrollY;
    await charger();
    if (etat.vue === 'structure' && etat.mode === 'exposant') { majOnglets(); var t = document.querySelector('.st-tete'); if (t) { /* l'en-tête se met à jour au prochain affichage */ } return; }
    await rendre(true);
    window.scrollTo(0, py);
  }

  // ================================================================== Navigation
  var VUES = [
    ['accueil', 'Accueil'], ['relances', 'Relances'], ['argent', 'Argent'], ['contacts', 'Contacts'], ['offre', 'Offre'],
    ['demandes', 'Demandes'], ['textes', 'Textes'], ['exports', 'Exports'], ['reglages', 'Réglages']
  ];
  function lireHash() {
    var m = location.hash.match(/^#\/?([a-z]+)(?:\/([0-9a-f-]{36}))?(?:\/([a-z]+))?/);
    var v = m && m[1];
    if (v === 'structure' && m[2]) { etat.vue = 'structure'; etat.fiche = m[2]; etat.mode = m[3] === 'suivi' || m[3] === 'exposant' ? m[3] : null; return; }
    // Anciennes adresses #/accueil/<id> : ouvrent la structure
    if (m && m[2]) { etat.vue = 'structure'; etat.fiche = m[2]; etat.mode = null; return; }
    etat.vue = VUES.some(function (x) { return x[0] === v; }) ? v : (v === 'nouvelle' ? 'nouvelle' : 'accueil');
    etat.fiche = null; etat.mode = null;
    if (etat.vue !== 'nouvelle') etat.retour = etat.vue;
  }
  function majOnglets() {
    var nbDem = D ? D.demandes.filter(function (d) { return d.statut !== 'repondue'; }).length : 0;
    var nbRel = D ? ['sans_nouvelles', 'pieces_manquantes', 'ticket_non_paye'].reduce(function (t, k) { return t + membresGroupe(k).length; }, 0) : 0;
    $('#onglets').innerHTML = VUES.map(function (v) {
      var nb = v[0] === 'demandes' ? nbDem : v[0] === 'relances' ? nbRel : 0;
      var actif = etat.vue === v[0] || (etat.vue === 'structure' && (etat.retour || 'accueil') === v[0]);
      return '<a href="#/' + v[0] + '"' + (actif ? ' aria-current="page"' : '') + '><span>' + esc(v[1]) + '</span>' + (nb ? '<span class="nb">' + nb + '</span>' : '') + '</a>';
    }).join('');
  }
  function rendre(silencieux) {
    if (!D) return;
    majOnglets();
    document.body.classList.remove('menu-ouvert');
    var f = { accueil: vueAccueil, relances: vueRelances, argent: vueArgent, contacts: vueContacts, offre: vueOffre, demandes: vueDemandes, textes: vueTextes, exports: vueExports, reglages: vueReglages, nouvelle: vueNouvelle, structure: vueStructure }[etat.vue] || vueAccueil;
    if (!silencieux) window.scrollTo(0, 0);
    var r = f();
    if (r && r.then) return r.catch(function (e) { $('#vue').innerHTML = '<div class="vide">' + esc(erreurTexte(e)) + '</div>'; });
    return r;
  }
  window.addEventListener('hashchange', function () { lireHash(); if (D) rendre(); });

  // ================================================================== Accueil : la grille
  function filtrer() {
    var t = etat.recherche.trim().toLowerCase(), chif = t.replace(/\D/g, '');
    return E.filter(function (e) {
      if (!etat.inactifs && e.inactif && etat.etape !== e.x.etape) return false;
      if (etat.point && e.point !== etat.point) return false;
      if (etat.espace && e.esp !== etat.espace) return false;
      if (etat.etape && e.x.etape !== etat.etape) return false;
      if (etat.type && e.x.type_contact !== etat.type) return false;
      if (etat.acces && String(e.x.acces_ouvert) !== etat.acces) return false;
      if (etat.membre && (e.x.membre_comite || '') !== etat.membre) return false;
      if (etat.cpt === 'contact' && !['appele', 'devis_envoye'].includes(e.x.etape)) return false;
      if (etat.cpt === 'ticket' && e.x.facture_ticket !== 'payee') return false;
      if (etat.cpt === 'complets' && !(e.exposant && e.point === 'vert')) return false;
      if (t && e.rech.indexOf(t) < 0 && !(chif.length >= 4 && e.chiffres.indexOf(chif) >= 0)) return false;
      return true;
    });
  }
  function caseHtml(e) {
    var x = e.x, tags = [];
    if (!e.exposant) tags.push('<span class="tag type">' + esc(TYPES[x.type_contact]) + '</span>');
    if (x.acces_ouvert) tags.push('<span class="tag lime">Fiche ouverte</span>');
    if (e.manq.length) tags.push('<span class="tag manque">' + pluriel(e.manq.length, 'manque') + '</span>');
    if (e.demOuvertes) tags.push('<span class="tag rouge">' + pluriel(e.demOuvertes, 'demande') + '</span>');
    if (e.point === 'rouge' && e.age > SANS_NOUVELLES) tags.push('<span class="tag rouge">' + e.age + ' j sans nouvelles</span>');
    var sous = [e.esp !== 'nd' ? ESPACES[e.esp] : (e.exposant ? 'Espace à définir' : ''), x.categorie_offre || x.activite || ETAPES[x.etape]].filter(Boolean);
    return '<button type="button" class="case esp-' + e.esp + '" data-fiche="' + e.id + '" aria-label="' + esc(e.nom + ', ' + POINTS[e.point]) + '">' +
      '<i class="point p-' + e.point + '" title="' + esc(e.raison) + '"></i>' +
      '<span class="nom">' + esc(e.nom) + '</span><span class="sous">' + esc(sous.join(' · ')) + '</span>' +
      '<span class="bas">' + tags.join('') + '</span></button>';
  }
  function vueAccueil() {
    var actifs = E.filter(function (e) { return !e.inactif; });
    var n = function (f) { return actifs.filter(f).length; };
    var cpts = [
      ['prospect', n(function (e) { return e.prospect; }), 'prospects'],
      ['contact', n(function (e) { return ['appele', 'devis_envoye'].includes(e.x.etape); }), 'en contact'],
      ['ouvertes', n(function (e) { return e.x.acces_ouvert; }), 'fiches ouvertes'],
      ['ticket', n(function (e) { return e.x.facture_ticket === 'payee'; }), 'tickets payés'],
      ['complets', n(function (e) { return e.exposant && e.point === 'vert'; }), 'complets']
    ];
    var cap = function (k) { return D.p['capacite_' + k]; };
    var caps = ['jardin', 'boutique', 'foodtruck', 'cocon'].map(function (k) {
      var ex = actifs.filter(function (e) { return e.exposant && e.esp === k && !e.prospect; });
      var prises = ex.filter(function (e) { return PRISES.indexOf(e.x.etape) >= 0; }).length, encours = ex.length - prises, c = cap(k);
      var w = function (v) { return c ? Math.min(100, v / c * 100) : 0; };
      return '<div class="cap"><h3><i style="background:var(--' + k + ')"></i>' + esc(ESPACES[k]) + '</h3>' +
        '<div class="barre"><i style="width:' + w(prises) + '%;background:var(--vert)"></i><i style="width:' + w(encours) + '%;background:var(--orange)"></i></div>' +
        '<p><b>' + prises + '</b> ' + (c ? '/ ' + c + ' places prises' : 'places prises · capacité à définir') + ' · ' + encours + ' en cours</p></div>';
    }).join('');
    var membres = {}; D.admins.filter(function (a) { return a.role === 'comite'; }).forEach(function (a) { membres[a.email] = a.nom || a.email; });
    var F = filtrer();
    var tri = function (a, b) { return (b.demOuvertes - a.demOuvertes) || ((b.age || 0) - (a.age || 0)) || a.nom.localeCompare(b.nom, 'fr'); };
    var groupes = [['rouge', 'À traiter', 'bloqués ou sans nouvelles'], ['orange', 'En cours', 'il manque des éléments'], ['vert', 'Complets ou validés', ''], ['gris', 'Prospects', etat.inactifs ? 'et refusés ou désistés' : '']];
    $('#vue').innerHTML =
      '<div class="compteurs">' + cpts.map(function (c) {
        var on = c[0] === 'prospect' ? etat.etape === 'prospect' : c[0] === 'ouvertes' ? etat.acces === 'true' : etat.cpt === c[0];
        return '<button type="button" class="cpt' + (on ? ' on' : '') + '" data-cpt="' + c[0] + '"><b>' + c[1] + '</b><span>' + c[2] + '</span></button>';
      }).join('') + '</div>' +
      '<div class="capacites">' + caps + '</div>' +
      '<div class="filtres">' +
        '<input type="search" id="recherche" placeholder="Nom, e-mail ou téléphone" value="' + esc(etat.recherche) + '" aria-label="Rechercher">' +
        '<select data-filtre="espace" aria-label="Espace">' + options(ESPACES, etat.espace, 'Tous les espaces') + '</select>' +
        '<select data-filtre="point" aria-label="Point d\'état">' + options(POINTS, etat.point, 'Tous les états') + '</select>' +
        '<select data-filtre="etape" aria-label="Étape">' + options(ETAPES, etat.etape, 'Toutes les étapes') + '</select>' +
        '<select data-filtre="type" aria-label="Type">' + options(TYPES, etat.type, 'Tous les types') + '</select>' +
        '<select data-filtre="acces" aria-label="Accès">' + options({ 'true': 'Accès ouvert', 'false': 'Accès fermé' }, etat.acces, 'Accès ouvert ou fermé') + '</select>' +
        (Object.keys(membres).length ? '<select data-filtre="membre" aria-label="Comité">' + options(membres, etat.membre, 'Tout le comité') + '</select>' : '') +
        '<label class="case-cocher"><input type="checkbox" id="inactifs"' + (etat.inactifs ? ' checked' : '') + '> Refusés et désistés</label>' +
        (estAdmin() ? '<a class="btn lime" href="#/nouvelle">Nouvelle structure</a>' : '') +
      '</div>' +
      '<div class="legende"><span><i class="p-rouge"></i>Bloqué ou sans nouvelles depuis plus de ' + SANS_NOUVELLES + ' jours</span><span><i class="p-orange"></i>En cours</span><span><i class="p-vert"></i>Complet ou validé</span><span><i class="p-gris"></i>Prospect</span><span>Le bandeau en haut de chaque case indique l\'espace.</span></div>' +
      (E.length ? groupes.map(function (g) {
        var G = F.filter(function (e) { return e.point === g[0]; }).sort(tri);
        if (!G.length) return '';
        return '<div class="section"><i class="pt p-' + g[0] + '"></i><h2>' + esc(g[1]) + '</h2><span class="n">' + G.length + (g[2] ? ' · ' + esc(g[2]) : '') + '</span></div><div class="grille">' + G.map(caseHtml).join('') + '</div>';
      }).join('') || '<div class="vide">Aucune structure ne correspond à ces filtres.</div>'
      : '<div class="vide">Aucune structure pour le moment.' + (estAdmin() ? ' <a href="#/nouvelle">Créer la première</a>.' : '') + '</div>');
    var r = $('#recherche');
    r.addEventListener('input', function () { etat.recherche = r.value; var pos = r.selectionStart; vueAccueil(); var r2 = $('#recherche'); r2.focus(); try { r2.setSelectionRange(pos, pos); } catch (e) { /* rien */ } });
  }

  // ================================================================== Structure : Vue exposant ou Suivi FLORE
  async function vueStructure() {
    var id = etat.fiche, e = PAR_ID[id];
    if (!e) { $('#vue').innerHTML = '<div class="vide">Cette structure n\'existe plus. <a href="#/accueil">Retour au tableau de bord</a></div>'; return; }
    var x = e.x, R = relanceDe(e);
    var mode = etat.mode || (e.exposant ? 'exposant' : 'suivi');
    var tete = '<div class="st-tete esp-' + e.esp + '">' +
      '<a class="lien st-retour" href="#/' + (etat.retour || 'accueil') + '">← Tableau de bord</a>' +
      '<h1>' + esc(e.nom) + '</h1>' +
      '<div class="etat"><i class="p-' + e.point + '"></i>' + esc(e.raison) + ' · ' + esc(ETAPES[x.etape]) + ' · ' + esc(ESPACES[e.esp]) + ' · ' + esc(TYPES[x.type_contact]) + (x.acces_ouvert ? ' · <span class="tag lime">Fiche ouverte</span>' : ' · <span class="tag">Accès fermé</span>') + '</div>' +
      '<div class="coord">' +
        (e.tel ? '<button type="button" class="cbtn" data-copier="' + esc(e.tel) + '"><small>Tél.</small>' + esc(e.tel) + '</button>' : '<span class="cbtn manque"><small>Tél.</small>à récupérer</span>') +
        (e.mail ? '<button type="button" class="cbtn" data-copier="' + esc(e.mail) + '"><small>E-mail</small>' + esc(e.mail) + '</button>' : '<span class="cbtn manque"><small>E-mail</small>à récupérer</span>') +
        (e.mail ? '<a class="btn lime" href="' + esc(mailto(e.mail, R.objet, R.corps)) + '" data-relancer="' + e.id + '" data-motif="' + R.motif + '" data-objet="' + esc(R.objet) + '">Relancer</a>' : '') +
      '</div>' +
      '<div class="bascule" role="tablist">' +
        '<a role="tab" href="#/structure/' + id + '/exposant"' + (mode === 'exposant' ? ' aria-current="page"' : '') + '>Vue exposant</a>' +
        '<a role="tab" href="#/structure/' + id + '/suivi"' + (mode === 'suivi' ? ' aria-current="page"' : '') + '>Suivi FLORE' + (e.manq.length ? ' <span class="nb">' + e.manq.length + '</span>' : '') + '</a>' +
      '</div></div>';
    if (mode === 'exposant') {
      $('#vue').innerHTML = '<div class="structure">' + tete +
        '<p class="histo st-note">L\'espace de cette structure, exactement comme l\'exposant le voit, en lecture seule. Au téléphone, guidez-le avec les mêmes intitulés.' + (x.acces_ouvert ? '' : ' Son accès est fermé : il ne peut pas encore s\'y connecter.') + '</p>' +
        '<iframe class="vue-exposant" src="../?apercu=' + id + '&v=' + Date.now().toString(36) + '#/accueil" title="Espace de ' + esc(e.nom) + ', vu comme l\'exposant"></iframe></div>';
      return;
    }
    var journal = [];
    try { journal = await q(db.from('journal').select('le,qui,action,section').eq('exposant_id', id).order('le', { ascending: false }).limit(40)); } catch (er) { /* historique facultatif */ }
    if (etat.fiche !== id || etat.vue !== 'structure') return;
    var lecture = !(estAdmin() || x.membre_comite === moi.email);
    var membres = {}; D.admins.filter(function (a) { return a.role === 'comite'; }).forEach(function (a) { membres[a.email] = a.nom || a.email; });
    var champ = function (id2, lab, v, attrs) { return '<div class="champ' + (attrs && attrs.large ? ' large' : '') + '"><label for="' + id2 + '">' + esc(lab) + '</label><input id="' + id2 + '" value="' + esc(v || '') + '"' + (attrs && attrs.type ? ' type="' + attrs.type + '"' : '') + (attrs && attrs.liste ? ' list="' + attrs.liste + '"' : '') + '></div>'; };
    var dl = function (paires) { return '<dl class="lignes">' + paires.filter(function (p) { return p[1]; }).map(function (p) { return '<dt>' + esc(p[0]) + '</dt><dd>' + esc(p[1]) + '</dd>'; }).join('') + '</dl>'; };
    var totalOpt = e.opts.reduce(function (t, o) { return t + o.quantite * prixOption(o); }, 0);
    var histo = e.rel.map(function (r) { return { le: r.le, t: 'Relance' + (r.groupee ? ' groupée' : '') + ' · ' + MOTIFS[r.motif] + (r.par ? ' · ' + r.par : '') }; })
      .concat(journal.map(function (j) { return { le: j.le, t: j.qui + ' · ' + j.action + (j.section ? ' · ' + j.section : '') }; }))
      .sort(function (a, b) { return String(b.le).localeCompare(String(a.le)); }).slice(0, 40);

    $('#vue').innerHTML = '<div class="structure">' + tete +
      '<div class="corps">' +

      // Ce qui manque et relance
      '<section class="bloc manques"><h3>Ce qui manque <small>' + (e.manq.length ? pluriel(e.manq.length, 'élément') : (e.exposant && !e.prospect && !e.inactif ? 'rien, tout est complet' : 'suivi d\'un contact')) + '</small></h3>' +
        (e.manq.length ? '<ul class="liste">' + e.manq.map(function (m) { return '<li class="' + (m.rouge ? 'rouge' : '') + '">' + esc(m.t) + '</li>'; }).join('') + '</ul>' : '') +
        '<p class="histo" style="margin:10px 0 0">' + (e.rel.length ? 'Relancé ' + e.rel.length + ' fois, la dernière le ' + esc(dateC(e.derniereRelance)) + '.' : 'Jamais relancé.') + (e.derniere ? ' Dernière nouvelle le ' + esc(dateC(e.derniere)) + '.' : '') + '</p>' +
        '<details style="margin-top:10px"><summary class="lien">Voir le mail de relance</summary><div class="objet" style="margin-top:8px">' + esc(R.objet) + '</div><div class="mailbox">' + esc(R.corps) + '</div></details>' +
        '<div class="actions" style="margin-top:10px">' +
          (e.mail ? '<a class="btn lime" href="' + esc(mailto(e.mail, R.objet, R.corps)) + '" data-relancer="' + e.id + '" data-motif="' + R.motif + '" data-objet="' + esc(R.objet) + '">Relancer</a>' : '<span class="msg erreur">Ajoutez un e-mail pour relancer.</span>') +
          '<button type="button" class="btn sec" data-copier="' + esc('Objet : ' + R.objet + '\n\n' + R.corps) + '">Copier le mail</button>' +
        '</div></section>' +

      // Accès
      '<section class="bloc"><h3>Accès à l\'espace exposant</h3>' +
        '<div class="interrupteur ' + (x.acces_ouvert ? 'ouvert' : 'ferme') + '"><b>' + (x.acces_ouvert ? 'Accès ouvert' : 'Accès fermé') + '</b>' +
          (lecture ? '' : '<button type="button" class="btn ' + (x.acces_ouvert ? 'sec' : 'lime') + ' petit" data-acces="' + (x.acces_ouvert ? 'fermer' : 'ouvrir') + '">' + (x.acces_ouvert ? 'Fermer l\'accès' : 'Ouvrir l\'accès') + '</button>') + '</div>' +
        '<div class="form" style="margin-top:10px">' + [0, 1, 2].map(function (i) { return champ('f-mail' + i, 'Adresse de connexion ' + (i + 1), (x.emails_acces || [])[i], { type: 'email' }); }).join('') + '</div>' +
        (lecture ? '' : '<div class="actions" style="margin-top:10px"><button type="button" class="btn sec petit" data-action="adresses">Enregistrer les adresses</button>' +
          (x.acces_ouvert ? (function () { var I = invitationDe(e); return '<a class="btn petit" href="' + esc(mailto((x.emails_acces || []).join(','), I.objet, I.corps)) + '" data-relancer="' + e.id + '" data-motif="invitation" data-objet="' + esc(I.objet) + '">Prévenir l\'exposant</a>'; })() : '') + '</div>') +
      '</section>' +

      // Suivi FLORE
      '<section class="bloc"><h3>Suivi FLORE</h3><div class="form">' +
        '<div class="champ"><label for="f-etape">Étape</label><select id="f-etape">' + options(ETAPES, x.etape) + '</select></div>' +
        '<div class="champ"><label for="f-type">Type</label><select id="f-type">' + options(TYPES, x.type_contact) + '</select></div>' +
        '<div class="champ"><label for="f-espace">Espace</label><select id="f-espace">' + options({ jardin: ESPACES.jardin, boutique: ESPACES.boutique, foodtruck: ESPACES.foodtruck, cocon: ESPACES.cocon }, x.espace || '', 'Non défini') + '</select></div>' +
        '<div class="champ"><label for="f-comite">Membre du comité</label><select id="f-comite">' + options(membres, x.membre_comite || '', 'Personne') + '</select></div>' +
        '<div class="champ"><label for="f-ticket">Facture ticket</label><select id="f-ticket">' + options(FACTURES, x.facture_ticket) + '</select></div>' +
        '<div class="champ"><label for="f-fopt">Facture options</label><select id="f-fopt">' + options(FACTURES, x.facture_options) + '</select></div>' +
        '<div class="champ"><label for="f-couleur">Couleur de conformité</label><select id="f-couleur">' + options(COULEURS, x.couleur_forcee ? x.couleur_conformite : '', 'Automatique' + (x.couleur_conformite && !x.couleur_forcee ? ' (' + COULEURS[x.couleur_conformite] + ')' : '')) + '</select></div>' +
        champ('f-empl', 'N° d\'emplacement', x.numero_emplacement) +
        champ('f-cat', 'Catégorie d\'offre', x.categorie_offre, { liste: 'liste-categories' }) +
        champ('f-activite', 'Activité (une phrase)', x.activite) +
        '<div class="champ large"><label for="f-note">Note interne (jamais visible par l\'exposant)</label><textarea id="f-note">' + esc(x.note_interne || '') + '</textarea></div>' +
      '</div>' + (lecture ? '' : '<div class="actions" style="margin-top:10px"><button type="button" class="btn" data-action="suivi">Enregistrer le suivi</button></div>') + '</section>' +

      // Coordonnées
      '<section class="bloc"><h3>Coordonnées et facturation</h3><div class="form">' +
        champ('f-nom', 'Nom affiché', x.nom_affiche) + champ('f-resp', 'Responsable', x.responsable) +
        champ('f-email', 'E-mail de contact', x.email, { type: 'email' }) + champ('f-tel', 'Téléphone', x.telephone, { type: 'tel' }) +
        champ('f-ville', 'Ville', x.ville) + champ('f-site', 'Site', x.site) + champ('f-insta', 'Instagram', x.instagram) +
        champ('f-rs', 'Raison sociale', x.raison_sociale) + champ('f-siret', 'SIRET', x.siret) + champ('f-tva', 'TVA intracommunautaire', x.tva_intra) +
        '<div class="champ large"><label for="f-adr">Adresse de facturation</label><textarea id="f-adr" style="min-height:56px">' + esc(x.adresse_facturation || '') + '</textarea></div>' +
      '</div>' + (lecture ? '' : '<div class="actions" style="margin-top:10px"><button type="button" class="btn sec" data-action="coordonnees">Enregistrer les coordonnées</button></div>') + '</section>' +

      // Message personnel
      '<section class="bloc"><h3>Message de l\'équipe FLORE <small>' + (x.message_flore ? 'affiché depuis le ' + esc(dateH(x.message_flore_le)) + ' · ' + esc(x.message_flore_par || '') : 'aucun message affiché') + '</small></h3>' +
        '<textarea class="edit" id="f-message" maxlength="1000" placeholder="Affiché en haut de l\'accueil de cet exposant">' + esc(x.message_flore || '') + '</textarea>' +
        (lecture ? '' : '<div class="actions" style="margin-top:8px"><button type="button" class="btn" data-action="message">' + (x.message_flore ? 'Modifier le message' : 'Publier le message') + '</button>' + (x.message_flore ? '<button type="button" class="lien" data-action="message-effacer">Effacer le message</button>' : '') + '</div>') + '</section>' +

      // Produits
      '<section class="bloc"><h3>Produits <small>' + e.prods.length + ' · atelier partagé : ' + (x.atelier_partage === null || x.atelier_partage === undefined ? 'pas répondu' : x.atelier_partage ? 'oui' : 'non') + (x.analyse_ou_certification ? ' · analyse ou certification' : '') + ' · déclaration : ' + (x.declaration_honneur ? 'oui, le ' + esc(dateC(x.declaration_le)) : 'non') + '</small></h3>' +
        (e.prods.length ? '<div class="prod">' + e.prods.map(function (p) {
          return '<div><b>' + esc(p.nom) + '</b>' + (p.sans_gluten ? '<span class="tag vert">Sans gluten</span>' : '<span class="tag rouge">Gluten</span>') + (p.sans_lactose ? '<span class="tag vert">Sans lactose</span>' : '<span class="tag manque">Lactose</span>') +
            (p.vegan ? '<span class="tag">Vegan</span>' : '') + (p.frais ? '<span class="tag">Froid</span>' : '') + (p.source ? '<span class="tag type">' + esc(SOURCES[p.source]) + '</span>' : '') +
            ((p.allergenes || []).length ? '<span style="color:var(--doux)">Allergènes : ' + esc(p.allergenes.join(', ').replace(/_/g, ' ')) + '</span>' : '') + '</div>';
        }).join('') + '</div>' : '<p class="histo">Aucun produit déclaré.</p>') + '</section>' +

      // Options
      '<section class="bloc"><h3>Options <small>' + (e.opts.length ? eur(totalOpt) + ' HT' : 'aucune') + '</small></h3>' +
        (e.opts.length ? dl(e.opts.map(function (o) { var c = D.catalogue.find(function (z) { return z.code === o.option_code; }) || {}; return [c.libelle || o.option_code, o.quantite + ' × ' + eur(prixOption(o)) + (o.prix_ht_fige !== null ? ' (figé)' : '')]; })) : '') + '</section>' +

      // Documents
      '<section class="bloc"><h3>Documents <small>' + e.docs.length + '</small></h3>' +
        (e.docs.length ? '<div class="docs">' + e.docs.map(function (d) {
          return '<div class="doc"><button type="button" class="vg" data-voir="' + esc(d.chemin) + '" data-vignette="' + esc(d.chemin) + '" data-format="' + esc(d.format || '') + '">' + (/pdf/.test(d.format || '') ? 'PDF' : '') + '</button>' +
            '<span class="nomdoc">' + esc(DOCS[d.type]) + ' · ' + esc(d.nom_original || '') + '</span>' +
            '<span class="tag ' + (d.etat === 'valide' ? 'vert' : d.etat === 'a_refaire' ? 'rouge' : '') + '" style="align-self:flex-start">' + esc(ETATS_DOC[d.etat]) + '</span>' +
            (d.commentaire_flore ? '<span class="com">' + esc(d.commentaire_flore) + '</span>' : '') +
            (lecture ? '' : '<div class="actions"><button type="button" class="btn petit lime" data-doc="valide" data-id="' + d.id + '">Valider</button><button type="button" class="btn petit sec" data-doc="a_refaire" data-id="' + d.id + '">À refaire</button></div>') + '</div>';
        }).join('') + '</div>' : '<p class="histo">Aucun document reçu.</p>') +
        (estAdmin() ? '<div class="form" style="margin-top:14px"><div class="champ"><label for="f-doc-type">Ajouter une pièce pour cet exposant</label><select id="f-doc-type">' +
          options({ assurance: DOCS.assurance, kbis: DOCS.kbis, hygiene: DOCS.hygiene, certification: DOCS.certification, logo: DOCS.logo, photo: DOCS.photo, etiquette: DOCS.etiquette, presentoir: DOCS.presentoir, autre: DOCS.autre }, 'autre') + '</select></div>' +
          '<div class="champ"><label for="f-doc-fichier">Fichier (PDF, JPG, PNG ou HEIC)</label><input type="file" id="f-doc-fichier" accept="application/pdf,image/jpeg,image/png,image/heic,image/heif,.heic,.heif"></div></div>' +
          '<div class="actions" style="margin-top:8px"><button type="button" class="btn sec petit" data-action="doc-ajouter">Envoyer (allégé automatiquement)</button><span class="histo" id="f-doc-msg"></span></div>' : '') +
        '</section>' +

      // Demandes
      '<section class="bloc"><h3>Demandes <small>' + e.dem.length + (e.demOuvertes ? ' · ' + e.demOuvertes + ' à traiter' : '') + '</small></h3>' +
        (e.dem.length ? e.dem.map(blocDemande).join('') : '<p class="histo">Aucune demande.</p>') + '</section>' +

      // Coordonnées remplies par l'exposant
      '<section class="bloc"><h3>Logistique et communication</h3>' + dl([
        ['Équipe', (x.equipe || []).map(function (p) { return [p.prenom, p.nom].filter(Boolean).join(' '); }).filter(Boolean).join('\n')],
        ['Véhicules', (x.vehicules || []).map(function (v) { return [v.type, v.plaque].filter(Boolean).join(' · '); }).filter(Boolean).join('\n')],
        ['Arrivée', (ARRIVEES[x.arrivee] || '') + (x.heure_arrivee_precise ? ', ' + x.heure_arrivee_precise : '')],
        ['Matériel', x.materiel_apporte], ['Tél. jour J', x.tel_jour_j],
        ['Texte court', x.texte_court], ['Texte long', x.texte_long], ['Facebook', x.facebook],
        ['CGV acceptées', x.cgv_acceptees ? 'Oui' : ''], ['Dernière connexion', dateH(x.derniere_connexion)]
      ]) + '</section>' +

      // Historique
      '<details class="bloc"><summary class="lien">Historique (journal et relances)</summary><div class="histo" style="margin-top:10px">' +
        (histo.length ? histo.map(function (h) { return '<div><b>' + esc(dateH(h.le)) + '</b> · ' + esc(h.t) + '</div>'; }).join('') : 'Rien pour le moment.') + '</div></details>' +

      (estAdmin() ? '<section class="bloc"><h3>Zone sensible</h3><div id="zone-suppr"><button type="button" class="btn sec" data-action="supprimer-demande">Supprimer cette structure</button></div></section>' : '') +
      '</div></div>' +
      '<datalist id="liste-categories">' + CATEGORIES.map(function (c) { return '<option value="' + esc(c) + '">'; }).join('') + '</datalist>';
    chargerVignettes();
  }
  function blocDemande(d) {
    var e = PAR_ID[d.exposant_id];
    return '<div class="demande"><div class="tete"><span>' + (etat.vue === 'demandes' && e ? '<button type="button" class="lien" data-fiche="' + e.id + '">' + esc(e.nom) + '</button> · ' : '') + esc(dateH(d.cree_le)) + '</span>' +
      '<span class="tag ' + (d.statut === 'repondue' ? 'vert' : 'rouge') + '">' + esc(STATUTS[d.statut]) + '</span></div>' +
      '<p>' + esc(d.texte) + '</p>' +
      '<textarea class="edit" id="rep-' + d.id + '" placeholder="Votre réponse, visible par l\'exposant">' + esc(d.reponse || '') + '</textarea>' +
      (d.repondu_le ? '<span class="histo">Répondu le ' + esc(dateH(d.repondu_le)) + ' par ' + esc(d.repondu_par || '') + '</span>' : '') +
      '<div class="actions"><button type="button" class="btn petit" data-repondre="' + d.id + '">Envoyer la réponse</button>' +
      (d.statut === 'recue' ? '<button type="button" class="lien" data-encours="' + d.id + '">Marquer en cours</button>' : '') + '</div></div>';
  }
  async function chargerVignettes() {
    var boutons = document.querySelectorAll('[data-vignette]');
    for (var i = 0; i < boutons.length; i++) {
      var b = boutons[i], f = b.dataset.format || '';
      if (!/image\/(jpeg|png)/.test(f)) continue;
      try { var u = await api.urlSignee(b.dataset.vignette); b.style.backgroundImage = 'url("' + u + '")'; } catch (e) { /* aperçu facultatif */ }
    }
  }

  // ================================================================== Relances
  function vueRelances() {
    $('#vue').innerHTML = '<div class="titre-vue"><h1>Relances</h1><p>Copiez les adresses en Cci et le texte commun, envoyez, puis notez la relance groupée.</p></div>' +
      ['sans_nouvelles', 'pieces_manquantes', 'ticket_non_paye'].map(function (k) {
        var G = membresGroupe(k), gr = GROUPES[k];
        var mails = Array.from(new Set(G.map(function (e) { return e.mail; }).filter(function (m) { return m && m.indexOf('@') > 0; })));
        return '<div class="groupe"><div class="section"><h2>' + esc(gr.titre) + '</h2><span class="n">' + G.length + '</span></div>' +
          (G.length ? '<div class="bloc"><div class="objet">' + esc(gr.objet) + '</div><div class="mailbox">' + esc(gr.corps()) + '</div>' +
            '<div class="actions" style="margin-top:10px"><button type="button" class="btn sec" data-copier="' + esc(mails.join(', ')) + '" data-msg="' + mails.length + ' adresses copiées">Copier les ' + mails.length + ' adresses (Cci)</button>' +
            '<button type="button" class="btn sec" data-copier="' + esc('Objet : ' + gr.objet + '\n\n' + gr.corps()) + '">Copier le texte</button>' +
            '<button type="button" class="btn" data-groupe="' + k + '">Relance groupée envoyée</button></div></div>' +
            '<div class="tb"><table><thead><tr><th></th><th>Structure</th><th>Raison</th><th>Dernière relance</th><th></th></tr></thead><tbody>' +
            G.map(function (e) {
              var R = relanceDe(e);
              return '<tr class="cl" data-fiche="' + e.id + '"><td><i class="pt p-' + e.point + '"></i></td><td><b>' + esc(e.nom) + '</b></td><td>' + esc(k === 'pieces_manquantes' ? e.manq.map(function (m) { return m.t; }).join(', ') : e.raison) + '</td>' +
                '<td>' + (e.derniereRelance ? esc(dateC(e.derniereRelance)) : 'Jamais') + '</td>' +
                '<td>' + (e.mail ? '<a class="btn petit lime" href="' + esc(mailto(e.mail, R.objet, R.corps)) + '" data-relancer="' + e.id + '" data-motif="' + R.motif + '" data-objet="' + esc(R.objet) + '">Relancer</a>' : '') + '</td></tr>';
            }).join('') + '</tbody></table></div>'
          : '<div class="vide">Personne dans ce groupe.</div>') + '</div>';
      }).join('');
  }

  // ================================================================== Argent
  function vueArgent() {
    var p = D.p, tva = Number(p.tva), prix = Number(p.prix_ticket_ht);
    var T = E.filter(function (e) { return e.exposant && !e.inactif && !e.prospect; });
    var payes = T.filter(function (e) { return e.x.facture_ticket === 'payee'; }), envoyes = T.filter(function (e) { return e.x.facture_ticket === 'envoyee'; });
    var parCode = {};
    D.options.forEach(function (o) {
      var e = PAR_ID[o.exposant_id]; if (!e || e.inactif) return;
      var c = D.catalogue.find(function (z) { return z.code === o.option_code; }) || {};
      var l = parCode[o.option_code] = parCode[o.option_code] || { libelle: c.libelle || o.option_code, qte: 0, vente: 0, cout: 0, coutConnu: c.cout_ht !== null && c.cout_ht !== undefined };
      l.qte += o.quantite; l.vente += o.quantite * prixOption(o); l.cout += o.quantite * Number(c.cout_ht || 0);
    });
    var L = Object.keys(parCode).map(function (k) { return parCode[k]; });
    var vente = L.reduce(function (t, l) { return t + l.vente; }, 0), cout = L.reduce(function (t, l) { return t + l.cout; }, 0);
    var tickets = T.length * prix, totalHt = tickets + vente;
    $('#vue').innerHTML = '<div class="titre-vue"><h1>Argent</h1><p>Montants HT, TVA ' + Math.round(tva * 100) + ' %. Les factures sont faites dans Pennylane.</p></div>' +
      '<div class="kpis">' +
        '<div class="kpi"><b>' + T.length + ' × ' + eur(prix) + '</b><span>Tickets : ' + eur(tickets) + ' HT</span></div>' +
        '<div class="kpi"><b>' + eur(payes.length * prix) + '</b><span>' + pluriel(payes.length, 'ticket payé', 'tickets payés') + '</span></div>' +
        '<div class="kpi"><b>' + eur(envoyes.length * prix) + '</b><span>' + pluriel(envoyes.length, 'facture envoyée', 'factures envoyées') + ', non payée' + (envoyes.length > 1 ? 's' : '') + '</span></div>' +
        '<div class="kpi"><b>' + eur(vente) + '</b><span>Options vendues · marge ' + eur(vente - cout) + '</span></div>' +
        '<div class="kpi fort"><b>' + eur(totalHt) + '</b><span>Total HT · ' + eur(totalHt * (1 + tva)) + ' TTC</span></div>' +
      '</div>' +
      '<div class="section"><h2>Options commandées</h2></div>' +
      (L.length ? '<div class="tb"><table><thead><tr><th>Option</th><th class="num">Quantité</th><th class="num">Vente HT</th><th class="num">Coût Ainterexpo HT</th><th class="num">Marge</th></tr></thead><tbody>' +
        L.map(function (l) { return '<tr><td>' + esc(l.libelle) + '</td><td class="num">' + l.qte + '</td><td class="num">' + eur(l.vente) + '</td><td class="num">' + (l.coutConnu ? eur(l.cout) : 'à confirmer') + '</td><td class="num">' + eur(l.vente - l.cout) + '</td></tr>'; }).join('') +
        '<tr><td><b>Total</b></td><td></td><td class="num"><b>' + eur(vente) + '</b></td><td class="num"><b>' + eur(cout) + '</b></td><td class="num"><b>' + eur(vente - cout) + '</b></td></tr></tbody></table></div>'
        : '<div class="vide">Aucune option commandée pour le moment.</div>') +
      '<div class="section"><h2>Factures par exposant</h2><span class="n">Pennylane</span></div>' +
      '<div class="actions" style="margin-bottom:10px"><button type="button" class="btn sec" data-export="pennylane-tickets">Export Pennylane : tickets</button><button type="button" class="btn sec" data-export="pennylane-options">Export Pennylane : options</button></div>' +
      (T.length ? '<div class="tb"><table><thead><tr><th></th><th>Exposant</th><th>Ticket</th><th class="num">Options HT</th><th>Facture options</th><th class="num">Total HT</th><th class="num">Total TTC</th></tr></thead><tbody>' +
        T.sort(function (a, b) { return a.nom.localeCompare(b.nom, 'fr'); }).map(function (e) {
          var o = e.opts.reduce(function (t, z) { return t + z.quantite * prixOption(z); }, 0), ht = prix + o;
          return '<tr class="cl" data-fiche="' + e.id + '"><td><i class="pt p-' + e.point + '"></i></td><td><b>' + esc(e.nom) + '</b></td><td>' + esc(FACTURES[e.x.facture_ticket]) + '</td><td class="num">' + eur(o) + '</td><td>' + esc(FACTURES[e.x.facture_options]) + '</td><td class="num">' + eur(ht) + '</td><td class="num">' + eur(ht * (1 + tva)) + '</td></tr>';
        }).join('') + '</tbody></table></div>' : '<div class="vide">Aucun exposant engagé pour le moment.</div>');
  }

  // ================================================================== Contacts
  function vueContacts() {
    var F = E.filter(function (e) { return !etat.contactsEtape || e.x.etape === etat.contactsEtape; }).sort(function (a, b) { return a.nom.localeCompare(b.nom, 'fr'); });
    var mails = Array.from(new Set(F.map(function (e) { return e.mail; }).filter(function (m) { return m && m.indexOf('@') > 0; })));
    $('#vue').innerHTML = '<div class="titre-vue"><h1>Contacts</h1><p>' + pluriel(E.length, 'structure') + '</p></div>' +
      '<div class="puces"><button type="button" class="puce' + (!etat.contactsEtape ? ' on' : '') + '" data-cetape="">Toutes</button>' +
        Object.keys(ETAPES).map(function (k) { var n = E.filter(function (e) { return e.x.etape === k; }).length; return n ? '<button type="button" class="puce' + (etat.contactsEtape === k ? ' on' : '') + '" data-cetape="' + k + '">' + esc(ETAPES[k]) + ' · ' + n + '</button>' : ''; }).join('') + '</div>' +
      '<div class="actions" style="margin-bottom:10px"><button type="button" class="btn lime" data-copier="' + esc(mails.join(', ')) + '" data-msg="' + mails.length + ' adresses copiées"' + (mails.length ? '' : ' disabled') + '>Copier les ' + mails.length + ' adresses' + (etat.contactsEtape ? ' (' + esc(ETAPES[etat.contactsEtape]) + ')' : '') + '</button></div>' +
      '<div class="tb"><table><thead><tr><th></th><th>Nom</th><th>Type</th><th>Structure</th><th>Responsable</th><th>E-mail</th><th>Téléphone</th><th>Étape</th><th>Dernière relance</th></tr></thead><tbody>' +
      F.map(function (e) {
        var x = e.x;
        return '<tr class="cl" data-fiche="' + e.id + '"><td><i class="pt p-' + e.point + '"></i></td><td><b>' + esc(e.nom) + '</b></td><td>' + esc(TYPES[x.type_contact]) + '</td><td>' + esc(x.raison_sociale || '') + '</td><td>' + esc(x.responsable || '') + '</td><td>' + esc(e.mail) + '</td><td>' + esc(e.tel) + '</td><td>' + esc(ETAPES[x.etape]) + '</td><td>' + (e.derniereRelance ? esc(dateC(e.derniereRelance)) : '·') + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }

  // ================================================================== Offre
  function vueOffre() {
    var A = E.filter(function (e) { return !e.inactif && !e.prospect && e.x.type_contact === 'exposant'; });
    var parEsp = ['jardin', 'foodtruck', 'boutique', 'cocon', 'nd'].map(function (k) {
      var G = A.filter(function (e) { return e.esp === k; });
      if (!G.length && k === 'nd') return '';
      var cats = {}; G.forEach(function (e) { var c = e.x.categorie_offre || 'Non classé'; (cats[c] = cats[c] || []).push(e); });
      var attendues = k === 'jardin' || k === 'foodtruck' ? SALE.concat(['Pâtisserie et douceurs', 'Glaces et desserts frais']) : [];
      attendues.forEach(function (c) { if (!cats[c]) cats[c] = []; });
      var prods = G.reduce(function (t, e) { return t + e.prods.length; }, 0);
      return '<div class="section"><i class="pt" style="border-radius:3px;background:var(--' + k + ')"></i><h2>' + esc(ESPACES[k]) + '</h2><span class="n">' + pluriel(G.length, 'exposant') + ' · ' + pluriel(prods, 'produit') + '</span></div>' +
        '<div class="cats">' + Object.keys(cats).sort(function (a, b) { return cats[b].length - cats[a].length; }).map(function (c) {
          var L = cats[c], double = L.length >= 2 && c !== 'Non classé' && k !== 'boutique';
          return '<div class="cat' + (double ? ' double' : '') + (!L.length ? ' manque' : '') + '"><h3><span>' + esc(c) + '</span><span>' + L.length + '</span></h3>' +
            (L.length ? '<div class="noms">' + L.map(function (e) { return '<button type="button" data-fiche="' + e.id + '"><i class="pt p-' + e.point + '"></i>' + esc(e.nom) + '</button>'; }).join('') + '</div>' : '<span class="histo">Personne pour l\'instant</span>') +
            (double ? '<p class="histo" style="margin:8px 0 0;color:#A85A0E">Doublon possible : vérifier que les spécialités se complètent.</p>' : '') + '</div>';
        }).join('') + '</div>';
    }).join('');
    $('#vue').innerHTML = '<div class="titre-vue"><h1>Offre</h1><p>Ce que le festival propose, par espace et par catégorie. Les cases en pointillés sont des manques, les cases orange des doublons possibles.</p></div>' +
      (A.length ? parEsp : '<div class="vide">Aucun exposant engagé pour le moment. La catégorie d\'offre se règle dans la fiche (Suivi FLORE).</div>');
  }

  // ================================================================== Demandes
  function vueDemandes() {
    var L = D.demandes.filter(function (d) { return d.statut !== 'repondue'; }).sort(function (a, b) { return String(a.cree_le).localeCompare(String(b.cree_le)); });
    $('#vue').innerHTML = '<div class="titre-vue"><h1>Demandes à traiter</h1><p>Tous exposants confondus, de la plus ancienne à la plus récente.</p></div>' +
      (L.length ? '<div class="bloc">' + L.map(blocDemande).join('') + '</div>' : '<div class="vide">Aucune demande en attente. Tout est à jour.</div>');
  }

  // ================================================================== Textes (contenus)
  async function vueTextes() {
    if (!contenus) { $('#vue').innerHTML = '<div class="chargement">Chargement des textes…</div>'; contenus = await q(db.from('contenus').select('*').order('titre')); }
    var refs = contenus.filter(function (t) { return t.statut === 'reference'; }), nos = contenus.filter(function (t) { return t.statut !== 'reference'; });
    var edite = etat.texte === 'nouveau' ? { id: 'nouveau', cle: '', titre: '', texte: '', statut: 'brouillon', visible_exposant: false, version: 0 } : contenus.find(function (t) { return t.id === etat.texte; });
    var ligne = function (t) {
      return '<tr><td><b>' + esc(t.titre) + '</b><div class="histo">' + esc(t.cle) + ' · version ' + t.version + ' · ' + esc(dateH(t.maj_le)) + '</div></td>' +
        '<td><span class="statut ' + t.statut + '">' + esc(STATUTS_TEXTE[t.statut]) + '</span>' + (t.statut === 'publie' ? (t.visible_exposant ? ' <span class="tag vert">Visible exposants</span>' : ' <span class="tag">Masqué</span>') : '') + '</td>' +
        '<td class="actions">' + (t.statut === 'reference'
          ? '<button type="button" class="btn petit sec" data-texte-voir="' + t.id + '">Lire</button><button type="button" class="btn petit lime" data-texte-copie="' + t.id + '">Créer un brouillon à partir de ce texte</button>'
          : '<button type="button" class="btn petit" data-texte-editer="' + t.id + '">Modifier</button>') + '</td></tr>';
    };
    $('#vue').innerHTML = '<div class="titre-vue"><h1>Textes</h1><p>Les textes de FLORE, modifiables sans toucher au code. Seuls les textes publiés et visibles apparaissent dans les Infos pratiques des exposants.</p></div>' +
      (edite ? editeurTexte(edite) : '') +
      '<div class="section"><h2>Nos textes</h2><span class="n">' + nos.length + '</span><button type="button" class="btn lime petit" data-texte-editer="nouveau">Nouveau texte</button></div>' +
      (nos.length ? '<div class="tb"><table><tbody>' + nos.map(ligne).join('') + '</tbody></table></div>' : '<div class="vide">Aucun texte pour le moment. Partez d\'une référence v1 ou créez un nouveau texte.</div>') +
      '<div class="section"><h2>Références v1</h2><span class="n">' + refs.length + ' · bibliothèque, jamais montrée aux exposants</span></div>' +
      (refs.length ? '<div class="tb"><table><tbody>' + refs.map(ligne).join('') + '</tbody></table></div>' : '<div class="vide">Aucune référence importée pour le moment (import prévu par Claude dans claude.ai).</div>') +
      '<div id="lecture-ref"></div>';
    var zone = document.getElementById('t-texte');
    if (zone) zone.addEventListener('input', function () { document.getElementById('t-apercu').innerHTML = MD.rendre(zone.value); });
  }
  function editeurTexte(t) {
    var nouveau = t.id === 'nouveau', lecture = false;
    return '<section class="bloc" style="margin-bottom:14px"><h3>' + (nouveau ? 'Nouveau texte' : 'Modifier « ' + esc(t.titre) + ' »') + ' <small>' + (nouveau ? '' : esc(STATUTS_TEXTE[t.statut]) + ' · version ' + t.version) + '</small></h3>' +
      '<div class="form"><div class="champ"><label for="t-titre">Titre</label><input id="t-titre" value="' + esc(t.titre) + '"></div>' +
      '<div class="champ"><label for="t-cle">Clé (minuscules, chiffres et _)</label><input id="t-cle" value="' + esc(t.cle) + '"' + (nouveau ? '' : ' disabled') + ' placeholder="regles_vente"></div></div>' +
      '<div class="editeur" style="margin-top:10px"><div class="champ"><label for="t-texte">Texte (markdown : # titre, **gras**, - liste, [lien](https://…))</label><textarea id="t-texte" class="edit code">' + esc(t.texte) + '</textarea></div>' +
      '<div class="champ"><label>Aperçu</label><div class="apercu-md md" id="t-apercu">' + MD.rendre(t.texte) + '</div></div></div>' +
      '<label class="case-cocher" style="margin-top:10px"><input type="checkbox" id="t-visible"' + (t.visible_exposant ? ' checked' : '') + '> Visible par les exposants (une fois publié)</label>' +
      (lecture ? '' : '<div class="actions" style="margin-top:12px"><button type="button" class="btn sec" data-texte-sauver="brouillon">Enregistrer en brouillon</button><button type="button" class="btn lime" data-texte-sauver="publie">Publier</button>' +
        '<button type="button" class="lien" data-texte-fermer>Fermer</button>' + (nouveau || !estAdmin() ? '' : '<span id="zone-suppr-texte"><button type="button" class="lien" data-texte-suppr="' + t.id + '" style="color:var(--rouge)">Supprimer</button></span>') + '</div>') +
      '</section>';
  }
  async function sauverTexte(statut) {
    var titre = val('t-titre'), cle = val('t-cle'), texte = document.getElementById('t-texte').value, visible = coche('t-visible');
    if (!titre) { toast('Donnez un titre au texte.'); return; }
    try {
      if (etat.texte === 'nouveau') {
        if (!/^[a-z0-9]+(_[a-z0-9]+)*$/.test(cle)) { toast('Clé invalide : minuscules, chiffres et _ uniquement.'); return; }
        var r = await q(db.from('contenus').insert({ cle: cle, titre: titre, texte: texte, statut: statut, visible_exposant: visible }).select('id').single());
        etat.texte = r.id;
      } else {
        await q(db.from('contenus').update({ titre: titre, texte: texte, statut: statut, visible_exposant: visible }).eq('id', etat.texte).select('id'));
      }
      toast(statut === 'publie' ? 'Texte publié' : 'Brouillon enregistré');
      contenus = null; vueTextes();
    } catch (e) { toast(erreurTexte(e)); }
  }

  // ================================================================== Exports
  function vueExports() {
    var bloc = function (k, titre, aide) { return '<div class="bloc"><h3>' + esc(titre) + '</h3><p class="histo" style="margin:0 0 10px">' + esc(aide) + '</p><button type="button" class="btn sec" data-export="' + k + '">Télécharger le CSV</button></div>'; };
    $('#vue').innerHTML = '<div class="titre-vue"><h1>Exports</h1><p>Fichiers CSV pour Excel, Numbers ou Pennylane.</p></div><div class="cats">' +
      bloc('options-ainterexpo', 'Options pour Ainterexpo', 'Commande groupée : total par option, puis le détail par exposant.') +
      bloc('pennylane-tickets', 'Pennylane : tickets', 'Facture 1 (janvier) : une ligne par exposant engagé.') +
      bloc('pennylane-options', 'Pennylane : options', 'Facture 2 (après le verrouillage) : une ligne par option commandée.') +
      bloc('badges', 'Badges', 'Une ligne par personne de l\'équipe de chaque exposant.') +
      bloc('parking', 'Parking', 'Véhicules, plaques et créneaux d\'arrivée.') +
      bloc('complet', 'Liste complète', 'Toutes les structures et toutes leurs informations.') + '</div>';
  }
  function exporter(k) {
    var engages = E.filter(function (e) { return e.exposant && !e.inactif && !e.prospect; });
    var client = function (x) { return { client: x.raison_sociale || x.nom_affiche, siret: x.siret || '', tva_intracommunautaire: x.tva_intra || '', adresse: x.adresse_facturation || '', ville: x.ville || '', email: x.email || (x.emails_acces || [])[0] || '' }; };
    var tva = Number(D.p.tva) * 100;
    if (k === 'pennylane-tickets') return csv('flore-pennylane-tickets', engages.map(function (e) { return Object.assign(client(e.x), { libelle: 'FLORE 2027 · Emplacement exposant ' + ESPACES[e.esp], quantite: 1, prix_unitaire_ht: D.p.prix_ticket_ht, taux_tva: tva, total_ht: D.p.prix_ticket_ht, etat_facture: FACTURES[e.x.facture_ticket] }); }));
    if (k === 'pennylane-options') { var l = []; engages.forEach(function (e) { e.opts.forEach(function (o) { var c = D.catalogue.find(function (z) { return z.code === o.option_code; }) || {}; l.push(Object.assign(client(e.x), { libelle: 'FLORE 2027 · ' + (c.libelle || o.option_code), quantite: o.quantite, prix_unitaire_ht: prixOption(o), taux_tva: tva, total_ht: o.quantite * prixOption(o), prix_fige: o.prix_ht_fige !== null ? 'oui' : 'non', etat_facture: FACTURES[e.x.facture_options] })); }); }); return csv('flore-pennylane-options', l); }
    if (k === 'options-ainterexpo') {
      var tot = {}, det = [];
      D.options.forEach(function (o) { var e = PAR_ID[o.exposant_id]; if (!e || e.inactif) return; var c = D.catalogue.find(function (z) { return z.code === o.option_code; }) || {};
        tot[o.option_code] = tot[o.option_code] || { exposant: 'TOTAL', emplacement: '', option: c.libelle || o.option_code, quantite: 0 }; tot[o.option_code].quantite += o.quantite;
        det.push({ exposant: e.nom, emplacement: e.x.numero_emplacement || '', option: c.libelle || o.option_code, quantite: o.quantite }); });
      return csv('flore-options-ainterexpo', Object.keys(tot).map(function (c) { return tot[c]; }).concat(det.sort(function (a, b) { return a.exposant.localeCompare(b.exposant, 'fr'); })));
    }
    if (k === 'badges') { var b = []; engages.forEach(function (e) { (e.x.equipe || []).forEach(function (p) { b.push({ exposant: e.nom, prenom: p.prenom || '', nom: p.nom || '' }); }); }); return csv('flore-badges', b); }
    if (k === 'parking') { var pk = []; engages.forEach(function (e) { (e.x.vehicules || []).forEach(function (v) { pk.push({ exposant: e.nom, vehicule: v.type, plaque: v.plaque, arrivee: ARRIVEES[e.x.arrivee] || '', heure_prevue: e.x.heure_arrivee_precise || '', tel_jour_j: e.x.tel_jour_j || '' }); }); }); return csv('flore-parking', pk); }
    if (k === 'complet') return csv('flore-structures', E.map(function (e) { var x = Object.assign({}, e.x); x.emails_acces = (x.emails_acces || []).join(', '); x.point_etat = POINTS[e.point]; x.derniere_relance = e.derniereRelance || ''; return x; }));
  }

  // ================================================================== Réglages
  function versChampDate(iso) { var d = new Date(iso), p = function (n) { return String(n).padStart(2, '0'); }; return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T' + p(d.getHours()) + ':' + p(d.getMinutes()); }
  function vueReglages() {
    var p = D.p, ro = estAdmin() ? '' : ' disabled';
    var num = function (id, lab, v, aide) { return '<div class="champ"><label for="' + id + '">' + esc(lab) + '</label><input id="' + id + '" type="number" min="0" step="any" value="' + esc(v === null || v === undefined ? '' : v) + '"' + ro + (aide ? ' placeholder="' + esc(aide) + '"' : '') + '></div>'; };
    $('#vue').innerHTML = '<div class="titre-vue"><h1>Réglages</h1>' + (estAdmin() ? '' : '<p>Lecture seule : seul un admin peut modifier les réglages.</p>') + '</div>' +
      '<section class="bloc" style="margin-bottom:12px"><h3>Annonce pour tous les exposants <small>' + (p.annonce ? 'en ligne depuis le ' + esc(dateH(p.annonce_le)) : 'aucune annonce') + '</small></h3>' +
        '<textarea class="edit" id="r-annonce" maxlength="500"' + ro + ' placeholder="Affichée en haut de l\'espace de tous les exposants">' + esc(p.annonce || '') + '</textarea>' +
        (estAdmin() ? '<div class="actions" style="margin-top:8px"><button type="button" class="btn" data-action="annonce">Publier l\'annonce</button>' + (p.annonce ? '<button type="button" class="lien" data-action="annonce-effacer">Effacer l\'annonce</button>' : '') + '</div>' : '') + '</section>' +
      '<section class="bloc" style="margin-bottom:12px"><h3>Festival et verrouillage</h3><div class="form">' +
        '<div class="champ"><label for="r-date">Verrouillage des fiches (heure de Paris)</label><input id="r-date" type="datetime-local" value="' + versChampDate(p.date_verrouillage) + '"' + ro + '></div>' +
        num('r-prix', 'Prix du ticket HT', p.prix_ticket_ht) + num('r-tva', 'TVA (0,20 pour 20 %)', p.tva) +
        '<div class="champ"><label for="r-cgv">Lien des CGV exposant</label><input id="r-cgv" type="url" value="' + esc(p.cgv_url || '') + '"' + ro + '></div>' +
        num('r-cap-jardin', 'Places Jardin des Saveurs', p.capacite_jardin, 'à définir') + num('r-cap-boutique', 'Places Boutique FLORE', p.capacite_boutique, 'à définir') +
        num('r-cap-foodtruck', 'Places food trucks', p.capacite_foodtruck, 'à définir') + num('r-cap-cocon', 'Places Cocon Flore', p.capacite_cocon, 'à définir') +
        '<div class="champ large"><label for="r-infos">Infos pratiques (horaires, installation)</label><textarea id="r-infos"' + ro + '>' + esc(p.texte_infos_pratiques || '') + '</textarea></div>' +
      '</div><label class="case-cocher" style="margin-top:10px"><input type="checkbox" id="r-panneau"' + (p.panneau_inclus ? ' checked' : '') + ro + '> Panneau au nom de l\'exposant fourni par FLORE</label>' +
        (estAdmin() ? '<div class="actions" style="margin-top:10px"><button type="button" class="btn" data-action="parametres">Enregistrer</button></div>' : '') + '</section>' +
      '<section class="bloc" style="margin-bottom:12px"><h3>Options exposant <small>une option sans prix reste invisible pour les exposants</small></h3><div class="tb"><table><thead><tr><th>Option</th><th class="num">Prix HT exposant</th><th class="num">Coût HT</th><th>Unité</th><th class="num">Max</th><th>Active</th><th></th></tr></thead><tbody>' +
        D.catalogue.map(function (c) {
          return '<tr><td><input id="o-lib-' + c.code + '" value="' + esc(c.libelle) + '"' + ro + ' style="min-width:220px;padding:6px 8px;border:1px solid var(--trait-fort);border-radius:8px;font:inherit"></td>' +
            '<td class="num"><input id="o-prix-' + c.code + '" type="number" step="0.01" min="0" value="' + (c.prix_ht === null ? '' : c.prix_ht) + '" placeholder="à fixer"' + ro + ' style="width:100px;padding:6px 8px;border:1px solid var(--trait-fort);border-radius:8px;font:inherit"></td>' +
            '<td class="num">' + (c.cout_ht === null ? '·' : eur(c.cout_ht)) + '</td><td>' + esc(c.unite) + '</td>' +
            '<td class="num"><input id="o-max-' + c.code + '" type="number" min="1" max="50" value="' + c.quantite_max + '"' + ro + ' style="width:64px;padding:6px 8px;border:1px solid var(--trait-fort);border-radius:8px;font:inherit"></td>' +
            '<td><input id="o-actif-' + c.code + '" type="checkbox"' + (c.actif ? ' checked' : '') + ro + '></td>' +
            '<td>' + (estAdmin() ? '<button type="button" class="btn petit sec" data-option="' + c.code + '">Enregistrer</button>' : '') + '</td></tr>';
        }).join('') + '</tbody></table></div></section>' +
      '<section class="bloc" style="margin-bottom:12px"><h3>Équipe <small>admin : tout</small></h3>' +
        '<p style="margin:0 0 10px;font-size:13px;color:var(--doux)">Les autres accès (lecture ou écriture, rubrique par rubrique) se donnent dans le QG : <a href="https://admin.flore-festival.fr/#/acces" target="_blank" rel="noopener">admin.flore-festival.fr</a>, onglet Accès.</p>' +
        '<div class="tb"><table><tbody>' + D.admins.map(function (a) { return '<tr><td><b>' + esc(a.email) + '</b></td><td>' + esc(a.nom || '') + '</td><td>' + (a.role === 'admin' ? 'Admin' : 'Comité') + '</td><td>' + (estAdmin() && a.email !== moi.email ? '<button type="button" class="lien" data-retirer="' + esc(a.email) + '" style="color:var(--rouge)">Retirer</button>' : '') + '</td></tr>'; }).join('') + '</tbody></table></div>' +
        (estAdmin() ? '<div class="form" style="margin-top:10px"><div class="champ"><label for="e-mail">Adresse e-mail</label><input id="e-mail" type="email"></div><div class="champ"><label for="e-nom">Nom</label><input id="e-nom"></div>' +
          '<div class="champ"><label for="e-role">Rôle</label><select id="e-role"><option value="admin">Admin</option></select></div><div class="champ" style="justify-content:flex-end"><button type="button" class="btn" data-action="equipe">Ajouter</button></div></div>' : '') + '</section>' +
      (estAdmin() ? '<section class="bloc"><h3>Après le verrouillage</h3><p class="histo" style="margin:0 0 10px">Fige le prix de chaque option commandée, pour la facture 2 dans Pennylane. À faire une fois, après le ' + esc(dateL(p.date_verrouillage)) + '.</p><div id="zone-figer"><button type="button" class="btn sec" data-action="figer-demande">Figer les prix des options</button></div></section>' : '');
  }

  // ================================================================== Nouvelle structure
  function vueNouvelle() {
    if (!estAdmin()) { $('#vue').innerHTML = '<div class="vide">Seul un admin peut créer une structure.</div>'; return; }
    var champ = function (id, lab, type) { return '<div class="champ"><label for="' + id + '">' + esc(lab) + '</label><input id="' + id + '"' + (type ? ' type="' + type + '"' : '') + (id === 'n-cat' ? ' list="liste-categories-n"' : '') + '></div>'; };
    $('#vue').innerHTML = '<div class="titre-vue"><h1>Nouvelle structure</h1><p>L\'accès à l\'espace exposant reste fermé : vous l\'ouvrirez depuis la fiche, au bon moment.</p></div>' +
      '<section class="bloc"><div class="form">' + champ('n-nom', 'Nom (structure ou stand)') +
        '<div class="champ"><label for="n-type">Type</label><select id="n-type">' + options(TYPES, 'exposant') + '</select></div>' +
        '<div class="champ"><label for="n-espace">Espace</label><select id="n-espace">' + options({ jardin: ESPACES.jardin, boutique: ESPACES.boutique, foodtruck: ESPACES.foodtruck, cocon: ESPACES.cocon }, '', 'Non défini') + '</select></div>' +
        '<div class="champ"><label for="n-etape">Étape</label><select id="n-etape">' + options(ETAPES, 'prospect') + '</select></div>' +
        champ('n-resp', 'Responsable') + champ('n-email', 'E-mail', 'email') + champ('n-tel', 'Téléphone', 'tel') + champ('n-ville', 'Ville') +
        champ('n-cat', 'Catégorie d\'offre') + champ('n-activite', 'Activité (une phrase)') +
        '<div class="champ large"><label for="n-note">Note interne</label><textarea id="n-note"></textarea></div></div>' +
        '<div class="actions" style="margin-top:12px"><button type="button" class="btn lime" data-action="creer">Créer la structure</button><a class="lien" href="#/accueil">Annuler</a></div></section>' +
      '<datalist id="liste-categories-n">' + CATEGORIES.map(function (c) { return '<option value="' + esc(c) + '">'; }).join('') + '</datalist>';
  }
  function slugDe(nom) {
    var base = String(nom || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24).replace(/-+$/, '');
    return (base || 'structure') + '-' + Math.random().toString(36).slice(2, 7);
  }

  // ================================================================== Actions
  document.addEventListener('click', async function (ev) {
    var t = ev.target.closest('button, a, tr.cl, label');
    if (!t) return;
    var ds = t.dataset;

    if (ds.copier !== undefined) { copier(ds.copier, ds.msg); return; }
    if (ds.relancer) { var ids = [ds.relancer]; setTimeout(function () { noterRelance(ids, ds.motif || 'autre', ds.objet); }, 50); return; }
    if (ds.fiche) { location.hash = '#/structure/' + ds.fiche; return; }
    if (t.id === 'menu') { var ouvert = document.body.classList.toggle('menu-ouvert'); t.setAttribute('aria-expanded', ouvert ? 'true' : 'false'); return; }
    if (ds.cpt) {
      var k = ds.cpt;
      if (k === 'prospect') { etat.etape = etat.etape === 'prospect' ? '' : 'prospect'; etat.cpt = ''; }
      else if (k === 'ouvertes') { etat.acces = etat.acces === 'true' ? '' : 'true'; etat.cpt = ''; }
      else { etat.cpt = etat.cpt === k ? '' : k; }
      vueAccueil(); return;
    }
    if (ds.cetape !== undefined) { etat.contactsEtape = ds.cetape; vueContacts(); return; }
    if (ds.export) { exporter(ds.export); return; }
    if (ds.groupe) {
      var G = membresGroupe(ds.groupe); if (!G.length) return;
      noterRelance(G.map(function (e) { return e.id; }), ds.groupe, GROUPES[ds.groupe].objet, true); return;
    }
    if (ds.repondre) {
      var rep = val('rep-' + ds.repondre); if (!rep) { toast('Écrivez une réponse.'); return; }
      ecrire(function () { return q(db.from('demandes').update({ reponse: rep }).eq('id', ds.repondre).select('id')); }, 'Réponse envoyée'); return;
    }
    if (ds.encours) { ecrire(function () { return q(db.from('demandes').update({ statut: 'en_cours' }).eq('id', ds.encours).select('id')); }, 'Demande en cours'); return; }
    if (ds.doc) {
      var com = ds.doc === 'a_refaire' ? (window.prompt('Commentaire pour l\'exposant (ce qu\'il doit corriger) :', '') || '') : null;
      if (ds.doc === 'a_refaire' && !com.trim()) { toast('Indiquez ce qu\'il faut refaire.'); return; }
      var patch = { etat: ds.doc }; if (com !== null) patch.commentaire_flore = com.trim(); else patch.commentaire_flore = null;
      ecrire(async function () { var r = await q(db.from('documents').update(patch).eq('id', ds.id).select('id')); if (!r.length) throw new Error('Vous ne pouvez modifier que les structures qui vous sont attribuées.'); }, ds.doc === 'valide' ? 'Document validé' : 'Document à refaire'); return;
    }
    if (ds.voir) { var w = window.open('', '_blank'); try { var u = await api.urlSignee(ds.voir); if (w) w.location = u; else location.href = u; } catch (er) { if (w) w.close(); toast(erreurTexte(er)); } return; }
    if (ds.acces) {
      var e = PAR_ID[etat.fiche]; if (!e) return;
      if (ds.acces === 'ouvrir' && !(e.x.emails_acces || []).length) { toast('Ajoutez d\'abord une adresse de connexion, puis enregistrez-la.'); return; }
      majStructure(e.id, { acces_ouvert: ds.acces === 'ouvrir' }, ds.acces === 'ouvrir' ? 'Accès ouvert : prévenez l\'exposant' : 'Accès fermé'); return;
    }
    if (ds.option) {
      var c = ds.option, prix = val('o-prix-' + c);
      ecrire(function () { return q(db.from('options_catalogue').update({ libelle: val('o-lib-' + c), prix_ht: prix === '' ? null : Number(prix), quantite_max: Number(val('o-max-' + c)) || 1, actif: coche('o-actif-' + c) }).eq('code', c).select('code')); }, 'Option enregistrée'); return;
    }
    if (ds.retirer) { if (!confirmerDansPage(t, 'Retirer l\'accès de ' + ds.retirer + ' ?', function () { return ecrire(function () { return q(db.from('admins').delete().eq('email', ds.retirer)); }, 'Accès retiré'); })) return; return; }
    if (ds.texteEditer) { etat.texte = ds.texteEditer; vueTextes(); window.scrollTo(0, 0); return; }
    if (ds.texteFermer !== undefined) { etat.texte = null; vueTextes(); return; }
    if (ds.texteSauver) { sauverTexte(ds.texteSauver); return; }
    if (ds.texteVoir) { var tv = contenus.find(function (x) { return x.id === ds.texteVoir; }); document.getElementById('lecture-ref').innerHTML = '<section class="bloc" style="margin-top:14px"><h3>' + esc(tv.titre) + ' <small>référence v1, lecture seule</small></h3><div class="md">' + MD.rendre(tv.texte) + '</div></section>'; document.getElementById('lecture-ref').scrollIntoView({ behavior: 'smooth' }); return; }
    if (ds.texteCopie) {
      var ref = contenus.find(function (x) { return x.id === ds.texteCopie; });
      var cle = window.prompt('Clé du nouveau brouillon (minuscules, chiffres et _) :', ref.cle.replace(/_(v1|ref|reference)$/, '') === ref.cle ? ref.cle + '_2027' : ref.cle.replace(/_(v1|ref|reference)$/, ''));
      if (!cle) return;
      try { var r = await q(db.from('contenus').insert({ cle: cle.trim(), titre: ref.titre.replace(/\s*\(v1\)\s*$/i, ''), texte: ref.texte, statut: 'brouillon', visible_exposant: false }).select('id').single()); contenus = null; etat.texte = r.id; toast('Brouillon créé'); vueTextes(); window.scrollTo(0, 0); }
      catch (er) { toast(erreurTexte(er)); } return;
    }
    if (ds.texteSuppr) { confirmerDansPage(t, 'Supprimer ce texte ?', async function () { await q(db.from('contenus').delete().eq('id', ds.texteSuppr)); contenus = null; etat.texte = null; toast('Texte supprimé'); vueTextes(); }); return; }

    var a = ds.action; if (!a) return;
    var f = PAR_ID[etat.fiche];
    if (a === 'adresses') { majStructure(f.id, { emails_acces: [0, 1, 2].map(function (i) { return val('f-mail' + i).toLowerCase(); }).filter(Boolean) }, 'Adresses enregistrées'); return; }
    if (a === 'suivi') {
      var coul = val('f-couleur');
      majStructure(f.id, { etape: val('f-etape'), type_contact: val('f-type'), espace: val('f-espace') || null, membre_comite: val('f-comite') || null,
        facture_ticket: val('f-ticket'), facture_options: val('f-fopt'), couleur_forcee: !!coul, couleur_conformite: coul || null,
        numero_emplacement: val('f-empl') || null, categorie_offre: val('f-cat') || null, activite: val('f-activite') || null, note_interne: val('f-note') || null }, 'Suivi enregistré'); return;
    }
    if (a === 'coordonnees') {
      majStructure(f.id, { nom_affiche: val('f-nom') || null, responsable: val('f-resp') || null, email: val('f-email') || null, telephone: val('f-tel') || null, ville: val('f-ville') || null,
        site: val('f-site') || null, instagram: val('f-insta') || null, raison_sociale: val('f-rs') || null, siret: val('f-siret') || null, tva_intra: val('f-tva') || null, adresse_facturation: val('f-adr') || null }, 'Coordonnées enregistrées'); return;
    }
    if (a === 'doc-ajouter') {
      var inp = document.getElementById('f-doc-fichier'), fic = inp && inp.files && inp.files[0], typeDoc = val('f-doc-type'), zm = document.getElementById('f-doc-msg');
      if (!fic) { toast('Choisissez d\'abord un fichier.'); return; }
      t.disabled = true;
      var chemin = null;
      try {
        zm.textContent = 'Préparation…';
        var prep = await window.FLORE_FICHIERS.preparer(fic, typeDoc);
        chemin = f.id + '/' + typeDoc + '/' + window.FLORE_FICHIERS.nomFichier(fic.name, prep.ext);
        await api.envoyerFichier(chemin, prep.blob, prep.type, function (x) { zm.textContent = 'Envoi : ' + Math.round(x * 100) + '\u00a0%'; });
        await q(db.from('documents').insert({ exposant_id: f.id, type: typeDoc, chemin: chemin, nom_original: fic.name, taille: prep.blob.size, format: prep.type, etat: 'recu' }));
        toast(prep.apres < prep.avant ? 'Pièce envoyée (' + window.FLORE_FICHIERS.mo(prep.avant) + ' → ' + window.FLORE_FICHIERS.mo(prep.apres) + ')' : prep.lourd ? 'PDF envoyé tel quel (' + window.FLORE_FICHIERS.mo(prep.apres) + ')' : 'Pièce envoyée');
        await rafraichir();
      } catch (er) {
        if (chemin) { try { await api.supprimerFichier(chemin); } catch (e3) { /* rien */ } }
        toast(erreurTexte(er)); t.disabled = false; zm.textContent = '';
      }
      return;
    }
    if (a === 'message') { majStructure(f.id, { message_flore: val('f-message') || null }, 'Message publié'); return; }
    if (a === 'message-effacer') { majStructure(f.id, { message_flore: null }, 'Message effacé'); return; }
    if (a === 'supprimer-demande') {
      confirmerDansPage(t, 'Supprimer définitivement ' + f.nom + ', ses produits, ses demandes et ses documents ?', async function () {
        var chemins = f.docs.map(function (d) { return d.chemin; });
        if (chemins.length) { try { await db.storage.from(C.bucket).remove(chemins); } catch (er) { /* fichiers déjà retirés */ } }
        await q(db.from('exposants').delete().eq('id', f.id));
        toast('Structure supprimée'); await charger(); location.hash = '#/' + (etat.retour || 'accueil');
      }); return;
    }
    if (a === 'annonce') { ecrire(function () { return q(db.from('parametres').update({ annonce: val('r-annonce') || null }).eq('id', true).select('id')); }, 'Annonce publiée'); return; }
    if (a === 'annonce-effacer') { ecrire(function () { return q(db.from('parametres').update({ annonce: null }).eq('id', true).select('id')); }, 'Annonce effacée'); return; }
    if (a === 'parametres') {
      var ent = function (id) { var v = val(id); return v === '' ? null : Number(v); };
      ecrire(function () { return q(db.from('parametres').update({ date_verrouillage: new Date(val('r-date')).toISOString(), prix_ticket_ht: Number(val('r-prix')), tva: Number(val('r-tva')), cgv_url: val('r-cgv') || null,
        capacite_jardin: ent('r-cap-jardin'), capacite_boutique: ent('r-cap-boutique'), capacite_foodtruck: ent('r-cap-foodtruck'), capacite_cocon: ent('r-cap-cocon'),
        texte_infos_pratiques: val('r-infos') || null, panneau_inclus: coche('r-panneau') }).eq('id', true).select('id')); }, 'Réglages enregistrés'); return;
    }
    if (a === 'equipe') {
      var em = val('e-mail').toLowerCase(); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) { toast('Adresse e-mail invalide.'); return; }
      ecrire(function () { return q(db.from('admins').insert({ email: em, nom: val('e-nom') || null, role: val('e-role') })); }, 'Accès ajouté'); return;
    }
    if (a === 'figer-demande') { confirmerDansPage(t, 'Figer maintenant le prix de toutes les options commandées ?', async function () { var n = await api.rpc('figer_prix_options'); toast(n + ' option(s) figée(s)'); await rafraichir(); }); return; }
    if (a === 'creer') {
      var nom = val('n-nom'); if (!nom) { toast('Indiquez au moins un nom.'); return; }
      try {
        var r2 = await q(db.from('exposants').insert({ slug: slugDe(nom), nom_affiche: nom, type_contact: val('n-type'), espace: val('n-espace') || null, etape: val('n-etape'),
          responsable: val('n-resp') || null, email: val('n-email') || null, telephone: val('n-tel') || null, ville: val('n-ville') || null,
          categorie_offre: val('n-cat') || null, activite: val('n-activite') || null, note_interne: val('n-note') || null }).select('id').single());
        toast('Structure créée'); await charger(); location.hash = '#/structure/' + r2.id + '/suivi';
      } catch (er) { toast(erreurTexte(er)); }
    }
  });
  document.addEventListener('change', function (ev) {
    var t = ev.target;
    if (t.dataset && t.dataset.filtre) { etat[t.dataset.filtre] = t.value; if (t.dataset.filtre === 'etape') etat.cpt = ''; vueAccueil(); }
    if (t.id === 'inactifs') { etat.inactifs = t.checked; vueAccueil(); }
  });
  document.addEventListener('keydown', function (ev) {
    if (ev.key !== 'Escape') return;
    if (document.body.classList.contains('menu-ouvert')) { document.body.classList.remove('menu-ouvert'); return; }
    if (etat.vue === 'structure' && !/INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName || '')) location.hash = '#/' + (etat.retour || 'accueil');
  });
  document.getElementById('voile-menu').addEventListener('click', function () { document.body.classList.remove('menu-ouvert'); });

  // Confirmation dans la page (jamais confirm())
  function confirmerDansPage(bouton, question, action) {
    var zone = document.createElement('div'); zone.className = 'confirmer';
    zone.innerHTML = '<span>' + esc(question) + '</span><button type="button" class="btn rouge petit">Confirmer</button><button type="button" class="lien">Annuler</button>';
    bouton.replaceWith(zone);
    zone.querySelector('.btn').addEventListener('click', async function (ev) { ev.stopPropagation(); ev.target.disabled = true; try { await action(); } catch (er) { toast(erreurTexte(er)); zone.replaceWith(bouton); } });
    zone.querySelector('.lien').addEventListener('click', function (ev) { ev.stopPropagation(); zone.replaceWith(bouton); });
    return true;
  }

  // ================================================================== Connexion
  function ecranConnexion(message) {
    moi = { email: '', role: '' }; D = null;
    document.body.classList.remove('connecte', 'menu-ouvert');
    $('#onglets').innerHTML = ''; $('#barre').classList.add('cache');
    var etape = 1;
    $('#vue').innerHTML = '<div class="connexion"><h1>Administration FLORE</h1><p>Réservée à l\'équipe. Connexion par code reçu par e-mail.</p>' +
      '<form id="f-connexion" class="actions" style="flex-direction:column;align-items:stretch;gap:10px" novalidate>' +
      '<label class="sr" for="c-email">Adresse e-mail</label><input id="c-email" type="email" autocomplete="email" placeholder="vous@flore-festival.fr">' +
      '<label class="sr" for="c-code">Code reçu par e-mail</label><input id="c-code" class="code cache" inputmode="numeric" autocomplete="one-time-code" maxlength="8" placeholder="Code">' +
      '<label class="case-cocher"><input type="checkbox" id="c-rester" checked> Rester connecté 30 jours sur cet appareil</label>' +
      '<button class="btn lime" type="submit" id="c-bouton" style="justify-content:center;padding:12px">Recevoir mon code</button>' +
      '<div id="c-msg">' + (message ? '<div class="msg erreur">' + esc(message) + '</div>' : '') + '</div></form></div>';
    var form = $('#f-connexion'), em = $('#c-email'), code = $('#c-code'), b = $('#c-bouton'), msg = $('#c-msg');
    form.addEventListener('submit', async function (ev) {
      ev.preventDefault(); msg.innerHTML = ''; b.disabled = true;
      try {
        if (etape === 1) {
          await api.envoyerCode(em.value.trim().toLowerCase());
          etape = 2; code.classList.remove('cache'); em.disabled = true; b.textContent = 'Se connecter'; code.focus();
          msg.innerHTML = '<div class="msg info">Code envoyé. Pensez aux courriers indésirables.</div>';
        } else {
          await api.verifierCode(em.value.trim().toLowerCase(), code.value.replace(/\D/g, ''), coche('c-rester'));
          await demarrerSession();
        }
      } catch (e) {
        msg.innerHTML = '<div class="msg erreur">' + esc(etape === 1 ? (/rate|too many|security purposes/i.test(e.message || '') ? 'Patientez une minute avant de redemander un code.' : 'Cette adresse n\'est pas reconnue.') : 'Ce code est incorrect ou a expiré.') + '</div>';
      }
      b.disabled = false;
    });
    setTimeout(function () { em.focus(); }, 50);
  }

  async function demarrerSession() {
    var s = await api.session();
    if (!s) return ecranConnexion();
    var email = ((s.user && s.user.email) || '').toLowerCase();
    var r = await db.from('admins').select('email, role').eq('email', email).maybeSingle();
    if (r.error || !r.data) { await api.deconnexion(); return ecranConnexion('Cette adresse n\'a pas accès à l\'administration.'); }
    moi = { email: email, role: r.data.role };
    document.body.classList.add('connecte');
    $('#barre').classList.remove('cache'); $('#moi').textContent = email + (moi.role === 'comite' ? ' · comité' : '');
    $('#vue').innerHTML = '<div class="chargement">Chargement du tableau de bord…</div>';
    try { await charger(); }
    catch (e) { $('#vue').innerHTML = '<div class="vide">' + esc(erreurTexte(e)) + ' <button type="button" class="btn" onclick="location.reload()">Réessayer</button></div>'; return; }
    lireHash(); rendre();
  }

  $('#sortie').addEventListener('click', async function () { await api.deconnexion(); ecranConnexion(); });
  var j = Math.ceil((new Date('2027-04-17T11:00:00+02:00') - Date.now()) / 864e5);
  $('#jm').textContent = j > 0 ? 'J-' + j + ' · samedi 17 avril 2027' : 'Festival passé';

  if (!api || api.demo) {
    $('#vue').innerHTML = '<div class="vide">L\'administration fonctionne uniquement avec la base réelle (pas en mode démonstration).</div>';
  } else {
    demarrerSession().catch(function () { ecranConnexion(); });
  }
})();
