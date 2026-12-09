// FLORE 2027 · Espace exposant · Administration
// Réservée aux adresses de la table admins. Lecture et écriture directes sur les tables, protégées par RLS :
// admin = tout ; comité = lecture de tout, modification des exposants attribués, réponse aux demandes.
(function () {
  'use strict';

  var C = window.FLORE_CONFIG;
  var api = window.FLORE_API;
  var app = document.getElementById('app');
  var db = api && api.client;
  var moi = { email: '', role: '' };
  var cache = { suivi: null, admins: null, catalogue: null };
  var filtres = { recherche: '', couleur: '', etape: '', espace: '', membre: '' };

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
      else if (k === 'selected') el.selected = !!v;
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
  function remplacer(el) { el.textContent = ''; for (var i = 1; i < arguments.length; i++) ajouter(el, arguments[i]); return el; }
  var euros = function (n) { return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(Number(n) || 0); };
  var dateCourte = function (iso) { return iso ? new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' }).format(new Date(iso)) : ''; };
  var dateLongue = function (iso) { return new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' }).format(new Date(iso)); };
  function toast(t) { var el = h('div', { class: 'toast', role: 'status', text: t }); document.body.appendChild(el); setTimeout(function () { el.remove(); }, 2600); }
  function erreurTexte(e) {
    var m = (e && (e.message || e.details)) || '';
    if (/duplicate key.*slug/i.test(m)) return 'Cet identifiant (slug) existe déjà.';
    if (/[àâéèêîôûç]/i.test(m)) return m;
    if (/permission|row-level|violates row-level/i.test(m)) return 'Action non autorisée pour votre compte.';
    if (/fetch|network/i.test(m)) return 'Connexion impossible. Vérifiez votre réseau.';
    return 'Erreur : ' + m;
  }
  async function q(promesse) { var r = await promesse; if (r.error) throw r.error; return r.data; }
  var estAdminComplet = function () { return moi.role === 'admin'; };

  var ESPACES = { jardin: 'Jardin des Saveurs', boutique: 'Boutique Flore', foodtruck: 'Food truck', cocon: 'Cocon Flore' };
  var ETAPES = { appele: 'Appelé', devis_envoye: 'Devis envoyé', signe: 'Signé', paye: 'Payé', fiche_recue: 'Fiche reçue', conforme: 'Conforme', refuse: 'Refusé', desiste: 'Désisté' };
  var FACTURES = { a_faire: 'À faire', envoyee: 'Envoyée', payee: 'Payée' };
  var COULEURS = { vert: 'Vert', orange: 'Orange', rouge: 'Rouge' };
  var ETATS_DOC = { recu: 'Reçu', valide: 'Validé', a_refaire: 'À refaire' };
  var STATUTS = { recue: 'Reçue', en_cours: 'En cours', repondue: 'Répondue' };
  var SOURCES = { certifie_afdiag: 'Certifié AFDIAG', emballe_mention: 'Emballé avec mention', fait_maison: 'Fait maison' };
  var ARRIVEES = { vendredi_14_18: 'Vendredi 14h-18h', samedi_7_9: 'Samedi 7h-9h' };
  var DOCS = { assurance: 'Assurance RC', kbis: 'Kbis', logo: 'Logo', photo: 'Photo', etiquette: 'Étiquette', presentoir: 'Présentoir', hygiene: 'Hygiène', certification: 'Certification', autre: 'Autre' };

  function selecteur(valeurs, actuelle, attrs, vide) {
    var s = h('select', attrs || null);
    if (vide !== undefined) s.appendChild(h('option', { value: '', text: vide }));
    Object.keys(valeurs).forEach(function (k) { s.appendChild(h('option', { value: k, text: valeurs[k], selected: k === actuelle })); });
    return s;
  }
  function champ(label, el, aide) {
    var id = el.id || ('a' + Math.random().toString(36).slice(2, 8)); el.id = id;
    return h('div', { class: 'champ' }, h('label', { for: id, text: label }), aide ? h('div', { class: 'aide', text: aide }) : null, el);
  }
  function carte(titre, contenu) { return h('section', { class: 'carte' }, titre ? h('h2', { text: titre }) : null, contenu); }
  function pastilleCouleur(c) { return c ? h('span', { class: 'pastille pastille-' + c, text: COULEURS[c] }) : h('span', { class: 'discret', text: '·' }); }

  // Bouton qui demande une confirmation dans la page (jamais confirm())
  function boutonConfirme(libelle, question, action, classe) {
    var zone = h('div');
    var b = h('button', { type: 'button', class: classe || 'bouton bouton-secondaire', text: libelle });
    b.addEventListener('click', function () {
      remplacer(zone, h('div', { class: 'confirmer' }, h('span', { text: question }),
        h('button', { type: 'button', class: 'bouton bouton-rouge', text: 'Confirmer', onclick: async function (ev) {
          ev.target.disabled = true;
          try { await action(); } catch (e) { toast(erreurTexte(e)); remplacer(zone, b); }
        } }),
        h('button', { type: 'button', class: 'bouton-lien', text: 'Annuler', onclick: function () { remplacer(zone, b); } })));
    });
    zone.appendChild(b);
    return zone;
  }

  function csv(nom, lignes) {
    var echapper = function (v) {
      if (v === null || v === undefined) return '';
      var s = typeof v === 'object' ? JSON.stringify(v) : String(v);
      return /[";\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    if (!lignes.length) { toast('Rien à exporter pour le moment.'); return; }
    var cols = Object.keys(lignes[0]);
    var texte = '﻿' + [cols.join(';')].concat(lignes.map(function (l) { return cols.map(function (c) { return echapper(l[c]); }).join(';'); })).join('\r\n');
    var a = h('a', { href: URL.createObjectURL(new Blob([texte], { type: 'text/csv;charset=utf-8' })), download: nom + '-' + new Date().toISOString().slice(0, 10) + '.csv' });
    document.body.appendChild(a); a.click(); a.remove();
  }

  // ================================================================== Navigation
  var PAGES = [
    { id: 'exposants', titre: 'Exposants' }, { id: 'demandes', titre: 'Demandes' }, { id: 'nouveau', titre: 'Créer un exposant', admin: true },
    { id: 'options', titre: 'Options' }, { id: 'parametres', titre: 'Paramètres' }, { id: 'equipe', titre: 'Équipe' }, { id: 'exports', titre: 'Exports' }
  ];
  function route() {
    var m = location.hash.match(/^#\/([a-z]+)(?:\/([0-9a-f-]{36}))?/);
    return { page: m && m[1] ? m[1] : 'exposants', id: m && m[2] };
  }
  function majOnglets() {
    var nav = document.getElementById('onglets'), zone = document.getElementById('onglets-in');
    nav.classList.remove('cache');
    var r = route();
    remplacer(zone, PAGES.filter(function (p) { return !p.admin || estAdminComplet(); }).map(function (p) {
      var actif = r.page === p.id || (r.page === 'exposant' && p.id === 'exposants');
      return h('a', { class: 'onglet', href: '#/' + p.id, 'aria-current': actif ? 'page' : null, text: p.titre });
    }));
  }
  async function afficher() {
    var r = route();
    majOnglets();
    remplacer(app, h('div', { class: 'chargement', text: 'Chargement…' }));
    try {
      var contenu;
      if (r.page === 'exposant' && r.id) contenu = await pageFiche(r.id);
      else if (r.page === 'demandes') contenu = await pageDemandes();
      else if (r.page === 'nouveau') contenu = pageNouveau();
      else if (r.page === 'options') contenu = await pageOptions();
      else if (r.page === 'parametres') contenu = await pageParametres();
      else if (r.page === 'equipe') contenu = await pageEquipe();
      else if (r.page === 'exports') contenu = pageExports();
      else contenu = await pageListe();
      remplacer(app, contenu);
    } catch (e) {
      remplacer(app, carte('Chargement impossible', [h('p', { text: erreurTexte(e) }), h('button', { type: 'button', class: 'bouton bouton-principal', text: 'Réessayer', onclick: afficher })]));
    }
    window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', function () { if (moi.role) afficher(); });

  // ================================================================== Liste des exposants
  async function pageListe() {
    var suivi = await q(db.from('vue_suivi').select('*').order('nom', { ascending: true, nullsFirst: false }));
    var admins = await q(db.from('admins').select('email, nom, role'));
    cache.suivi = suivi; cache.admins = admins;
    var zone = h('div');
    function rendre() {
      var t = filtres.recherche.trim().toLowerCase();
      var liste = suivi.filter(function (x) {
        return (!filtres.couleur || x.couleur === filtres.couleur) && (!filtres.etape || x.etape === filtres.etape)
          && (!filtres.espace || x.espace === filtres.espace) && (!filtres.membre || x.membre_comite === filtres.membre)
          && (!t || [x.nom, x.raison_sociale, x.slug].join(' ').toLowerCase().indexOf(t) >= 0);
      });
      remplacer(zone, liste.length ? h('div', { class: 'tableau-zone' }, h('table', { class: 'tableau' },
        h('thead', null, h('tr', null, ['Exposant', 'Espace', 'Étape', 'Couleur', 'Ticket', 'Options', 'Docs', 'Demandes', 'Comité', 'Connexion', 'Modifié'].map(function (c) { return h('th', { scope: 'col', text: c }); }))),
        h('tbody', null, liste.map(function (x) {
          var tr = h('tr', { class: 'cliquable', onclick: function () { location.hash = '#/exposant/' + x.id; } },
            h('td', null, h('a', { href: '#/exposant/' + x.id, text: x.nom || x.slug }), h('div', { class: 'discret', text: x.raison_sociale || x.slug })),
            h('td', { text: ESPACES[x.espace] || '·' }),
            h('td', { text: ETAPES[x.etape] }),
            h('td', null, pastilleCouleur(x.couleur)),
            h('td', { text: FACTURES[x.facture_ticket] }),
            h('td', { text: x.nb_options + ' · ' + FACTURES[x.facture_options] }),
            h('td', { text: x.documents_valides + '/' + x.documents_recus + (x.documents_a_refaire ? ' · ' + x.documents_a_refaire + ' à refaire' : '') }),
            h('td', null, x.demandes_ouvertes ? h('span', { class: 'pastille pastille-alerte', text: String(x.demandes_ouvertes) }) : '0'),
            h('td', { text: x.membre_comite || '·' }),
            h('td', { text: x.derniere_connexion ? dateCourte(x.derniere_connexion) : 'Jamais' }),
            h('td', { text: dateCourte(x.derniere_modification) }));
          return tr;
        }))))
        : h('p', { class: 'discret', text: suivi.length ? 'Aucun exposant ne correspond à ces filtres.' : 'Aucun exposant pour le moment.' }));
    }
    var maj = function (k) { return function (ev) { filtres[k] = ev.target.value; rendre(); }; };
    var membres = {}; admins.filter(function (a) { return a.role === 'comite'; }).forEach(function (a) { membres[a.email] = a.nom || a.email; });
    var compte = function (cond) { return suivi.filter(cond).length; };
    rendre();
    return h('div', { class: 'pile' },
      h('div', { class: 'titre-page' }, h('span', { class: 'surtitre', text: 'Administration' }), h('h1', { text: 'Exposants' })),
      h('div', { class: 'chiffres' },
        h('div', { class: 'chiffre' }, h('b', { text: String(suivi.length) }), h('span', { text: 'exposants' })),
        h('div', { class: 'chiffre' }, h('b', { text: String(compte(function (x) { return x.facture_ticket === 'payee'; })) }), h('span', { text: 'tickets payés' })),
        h('div', { class: 'chiffre' }, h('b', { text: String(compte(function (x) { return x.demandes_ouvertes > 0; })) }), h('span', { text: 'avec une demande ouverte' })),
        h('div', { class: 'chiffre' }, h('b', { text: String(compte(function (x) { return !x.derniere_connexion; })) }), h('span', { text: 'jamais connectés' }))),
      h('div', { class: 'filtres' },
        h('div', { class: 'champ champ-recherche' }, h('label', { for: 'f-q', text: 'Rechercher' }), h('input', { type: 'text', id: 'f-q', value: filtres.recherche, placeholder: 'Nom, raison sociale, slug', oninput: maj('recherche') })),
        champ('Couleur', selecteur(COULEURS, filtres.couleur, { onchange: maj('couleur') }, 'Toutes')),
        champ('Étape', selecteur(ETAPES, filtres.etape, { onchange: maj('etape') }, 'Toutes')),
        champ('Espace', selecteur(ESPACES, filtres.espace, { onchange: maj('espace') }, 'Tous')),
        champ('Comité', selecteur(membres, filtres.membre, { onchange: maj('membre') }, 'Tous'))),
      zone);
  }

  // ================================================================== Fiche détaillée
  async function pageFiche(id) {
    var e = await q(db.from('exposants').select('*').eq('id', id).single());
    var res = await Promise.all([
      q(db.from('produits').select('*').eq('exposant_id', id).order('ordre')),
      q(db.from('exposant_options').select('option_code, quantite, prix_ht_fige, options_catalogue(libelle, prix_ht, unite)').eq('exposant_id', id)),
      q(db.from('documents').select('*').eq('exposant_id', id).order('cree_le')),
      q(db.from('demandes').select('*').eq('exposant_id', id).order('cree_le', { ascending: false })),
      q(db.from('journal').select('*').eq('exposant_id', id).order('le', { ascending: false }).limit(25)),
      q(db.from('admins').select('email, nom, role')),
      q(db.from('parametres').select('prix_ticket_ht, tva').eq('id', true).single())
    ]);
    var produits = res[0], options = res[1], documents = res[2], demandes = res[3], journal = res[4], admins = res[5], param = res[6];

    async function maj(patch, message) {
      var r = await q(db.from('exposants').update(patch).eq('id', id).select('id'));
      if (!r.length) throw new Error('Vous ne pouvez modifier que les exposants qui vous sont attribués.');
      toast(message || 'Enregistré'); afficher();
    }

    // --- Suivi FLORE
    var sEtape = selecteur(ETAPES, e.etape), sTicket = selecteur(FACTURES, e.facture_ticket), sOptions = selecteur(FACTURES, e.facture_options);
    var sEspace = selecteur(ESPACES, e.espace || '', null, 'Non défini');
    var sCouleur = selecteur(COULEURS, e.couleur_forcee ? e.couleur_conformite : '', null, 'Automatique' + (e.couleur_conformite && !e.couleur_forcee ? ' (' + COULEURS[e.couleur_conformite] + ')' : ''));
    var membres = {}; admins.filter(function (a) { return a.role === 'comite'; }).forEach(function (a) { membres[a.email] = a.nom || a.email; });
    var sMembre = selecteur(membres, e.membre_comite || '', null, 'Personne');
    var iEmpl = h('input', { type: 'text', value: e.numero_emplacement || '', maxlength: 20 });
    var iEmails = [0, 1, 2].map(function (i) { return h('input', { type: 'email', value: (e.emails_acces || [])[i] || '', placeholder: i ? 'Facultatif' : 'Adresse principale' }); });
    var iNote = h('textarea', { rows: 4, maxlength: 5000, value: e.note_interne || '' });
    var suivi = carte('Suivi FLORE', [
      h('div', { class: 'grille-3' },
        champ('Étape', sEtape), champ('Facture ticket', sTicket), champ('Facture options', sOptions),
        champ('Espace', sEspace), champ('Couleur', sCouleur, 'Automatique, ou forcée à la main'), champ('Membre du comité', sMembre),
        champ('N° d\'emplacement', iEmpl, 'Visible par l\'exposant une fois rempli')),
      h('div', { class: 'grille-3' }, iEmails.map(function (x, i) { return champ('Adresse de connexion ' + (i + 1), x); })),
      champ('Note interne (jamais visible par l\'exposant)', iNote),
      h('div', { class: 'actions' }, h('button', { type: 'button', class: 'bouton bouton-principal', text: 'Enregistrer le suivi', onclick: async function (ev) {
        ev.target.disabled = true;
        try {
          await maj({
            etape: sEtape.value, facture_ticket: sTicket.value, facture_options: sOptions.value,
            espace: sEspace.value || null, membre_comite: sMembre.value || null,
            couleur_forcee: !!sCouleur.value, couleur_conformite: sCouleur.value || null,
            numero_emplacement: iEmpl.value.trim() || null, note_interne: iNote.value.trim() || null,
            emails_acces: iEmails.map(function (x) { return x.value.trim().toLowerCase(); }).filter(Boolean)
          });
        } catch (err) { toast(erreurTexte(err)); ev.target.disabled = false; }
      } }))]);

    // --- Message personnel
    var iMsg = h('textarea', { rows: 4, maxlength: 1000, value: e.message_flore || '', placeholder: 'Message affiché en haut de l\'accueil de cet exposant' });
    var message = carte('Message de l\'équipe FLORE', [
      e.message_flore ? h('p', { class: 'discret', text: 'Publié le ' + dateCourte(e.message_flore_le) + ' par ' + (e.message_flore_par || '?') + '.' }) : h('p', { class: 'discret', text: 'Aucun message affiché.' }),
      champ('Message (1 000 caractères maximum)', iMsg),
      h('div', { class: 'actions' },
        h('button', { type: 'button', class: 'bouton bouton-principal', text: e.message_flore ? 'Modifier le message' : 'Publier le message', onclick: async function (ev) {
          ev.target.disabled = true;
          try { await maj({ message_flore: iMsg.value.trim() || null }, 'Message publié'); } catch (err) { toast(erreurTexte(err)); ev.target.disabled = false; }
        } }),
        e.message_flore ? boutonConfirme('Effacer le message', 'Effacer ce message ?', function () { return maj({ message_flore: null }, 'Message effacé'); }, 'bouton-lien') : null)]);

    // --- Ce que l'exposant a rempli
    var dl = function (paires) {
      return h('dl', { class: 'lecture-seule' }, paires.map(function (p) { return [h('dt', { text: p[0] }), h('dd', { text: p[1] === null || p[1] === undefined || p[1] === '' ? '·' : String(p[1]) })]; }));
    };
    var totalOpt = options.reduce(function (t, o) { return t + o.quantite * Number(o.prix_ht_fige !== null ? o.prix_ht_fige : (o.options_catalogue && o.options_catalogue.prix_ht) || 0); }, 0);
    var infos = h('div', { class: 'grille-2' },
      carte('Coordonnées', dl([['Responsable', e.responsable], ['Téléphone', e.telephone], ['E-mail', e.email], ['Raison sociale', e.raison_sociale],
        ['Statut', e.statut_juridique], ['SIRET', e.siret], ['TVA intra', e.tva_intra], ['Adresse', e.adresse_facturation], ['Ville', e.ville], ['CGV acceptées', e.cgv_acceptees ? 'Oui' : 'Non']])),
      carte('Communication', dl([['Nom affiché', e.nom_affiche], ['Texte court', e.texte_court], ['Texte long', e.texte_long], ['Instagram', e.instagram], ['Site', e.site], ['Facebook', e.facebook]])),
      carte('Logistique', dl([['Équipe', (e.equipe || []).map(function (p) { return p.prenom + ' ' + p.nom; }).join('\n')],
        ['Véhicules', (e.vehicules || []).map(function (v) { return v.type + ' · ' + v.plaque; }).join('\n')],
        ['Arrivée', ARRIVEES[e.arrivee] + (e.heure_arrivee_precise ? ', ' + e.heure_arrivee_precise : '')], ['Matériel', e.materiel_apporte], ['Tél. jour J', e.tel_jour_j]])),
      carte('Options', [options.length ? dl(options.map(function (o) {
        var pu = o.prix_ht_fige !== null ? o.prix_ht_fige : o.options_catalogue && o.options_catalogue.prix_ht;
        return [(o.options_catalogue ? o.options_catalogue.libelle : o.option_code), o.quantite + ' × ' + euros(pu) + (o.prix_ht_fige !== null ? ' (figé)' : '')];
      })) : h('p', { class: 'discret', text: 'Aucune option.' }),
        h('p', null, h('b', { text: 'Total estimé : ' + euros(Number(param.prix_ticket_ht) + totalOpt) + ' HT' }), ' (ticket ' + euros(param.prix_ticket_ht) + ' + options ' + euros(totalOpt) + ')')]));

    var tabProduits = carte('Produits (' + produits.length + ')', [
      dl([['Atelier partagé', e.atelier_partage === null ? 'Pas répondu' : e.atelier_partage ? 'Oui' : 'Non'], ['Analyse ou certification', e.analyse_ou_certification ? 'Oui' : 'Non'],
        ['Déclaration sur l\'honneur', e.declaration_honneur ? 'Oui, le ' + dateCourte(e.declaration_le) : 'Non']]),
      produits.length ? h('div', { class: 'tableau-zone', style: 'box-shadow:none;border:1px solid var(--ligne)' }, h('table', { class: 'tableau' },
        h('thead', null, h('tr', null, ['Produit', 'SG', 'SL', 'Vegan', 'Froid', 'Provenance', 'Allergènes'].map(function (c) { return h('th', { text: c }); }))),
        h('tbody', null, produits.map(function (p) {
          return h('tr', null, h('td', { text: p.nom }), h('td', { text: p.sans_gluten ? 'Oui' : 'Non' }), h('td', { text: p.sans_lactose ? 'Oui' : 'Non' }),
            h('td', { text: p.vegan ? 'Oui' : '' }), h('td', { text: p.frais ? 'Oui' : '' }), h('td', { text: SOURCES[p.source] || '·' }), h('td', { text: (p.allergenes || []).join(', ') }));
        })))) : null]);

    // --- Documents
    var docs = carte('Documents (' + documents.length + ')', documents.length ? h('div', { class: 'pile', style: 'gap:10px' }, documents.map(function (d) {
      var sEtat = selecteur(ETATS_DOC, d.etat);
      var iCom = h('input', { type: 'text', value: d.commentaire_flore || '', maxlength: 2000, placeholder: 'Commentaire visible par l\'exposant' });
      var iDate = d.type === 'assurance' ? h('input', { type: 'date', value: d.valide_jusqu_au || '' }) : null;
      return h('div', { class: 'doc-admin' },
        h('div', { class: 'actions', style: 'justify-content:space-between' },
          h('span', null, h('b', { text: DOCS[d.type] + ' · ' }), d.nom_original || 'fichier', h('span', { class: 'discret', text: ' · ' + dateCourte(d.cree_le) })),
          h('button', { type: 'button', class: 'bouton-lien', text: 'Voir', onclick: async function () {
            var w = window.open('', '_blank');
            try { var u = await api.urlSignee(d.chemin); if (w) w.location = u; else location.href = u; } catch (err) { if (w) w.close(); toast(erreurTexte(err)); }
          } })),
        h('div', { class: 'grille-3' }, champ('État', sEtat), champ('Commentaire', iCom), iDate ? champ('Valable jusqu\'au', iDate) : null),
        h('div', null, h('button', { type: 'button', class: 'bouton bouton-secondaire', text: 'Enregistrer ce document', onclick: async function (ev) {
          ev.target.disabled = true;
          try {
            var patch = { etat: sEtat.value, commentaire_flore: iCom.value.trim() || null };
            if (iDate) patch.valide_jusqu_au = iDate.value || null;
            var r = await q(db.from('documents').update(patch).eq('id', d.id).select('id'));
            if (!r.length) throw new Error('Vous ne pouvez modifier que les exposants qui vous sont attribués.');
            toast('Document enregistré'); afficher();
          } catch (err) { toast(erreurTexte(err)); ev.target.disabled = false; }
        } })));
    })) : h('p', { class: 'discret', text: 'Aucun document reçu.' }));

    // --- Demandes
    var dem = carte('Demandes (' + demandes.length + ')', demandes.length ? h('div', { class: 'pile', style: 'gap:14px' }, demandes.map(blocDemande)) : h('p', { class: 'discret', text: 'Aucune demande.' }));

    // --- Journal
    var jr = carte('Dernières modifications', journal.length ? h('ul', { class: 'journal' }, journal.map(function (j) {
      return h('li', null, h('b', { text: dateCourte(j.le) }), ' · ' + j.qui + ' · ' + j.action + (j.section ? ' · ' + j.section : ''));
    })) : h('p', { class: 'discret', text: 'Aucune modification.' }));

    var suppr = estAdminComplet() ? carte('Zone sensible', boutonConfirme('Supprimer cet exposant', 'Supprimer définitivement ' + (e.nom_affiche || e.slug) + ', ses produits, ses demandes et ses documents ?', async function () {
      var chemins = documents.map(function (d) { return d.chemin; });
      if (chemins.length) { try { await db.storage.from(C.bucket).remove(chemins); } catch (err) { /* fichiers déjà retirés */ } }
      await q(db.from('exposants').delete().eq('id', id));
      toast('Exposant supprimé'); location.hash = '#/exposants';
    }, 'bouton bouton-secondaire')) : null;

    return h('div', { class: 'pile' },
      h('a', { class: 'retour', href: '#/exposants', text: '← Tous les exposants' }),
      h('div', { class: 'titre-page' },
        h('span', { class: 'surtitre', text: (ESPACES[e.espace] || 'Espace à définir') + ' · ' + e.slug }),
        h('h1', { text: e.nom_affiche || e.raison_sociale || e.slug }),
        h('div', { class: 'actions' }, pastilleCouleur(e.couleur_conformite), h('span', { class: 'discret', text: e.derniere_connexion ? 'Dernière connexion : ' + dateCourte(e.derniere_connexion) : 'Jamais connecté' }))),
      suivi, message, dem, docs, infos, tabProduits, jr, suppr);
  }

  function blocDemande(d) {
    var iRep = h('textarea', { rows: 3, maxlength: 5000, value: d.reponse || '', placeholder: 'Votre réponse, visible par l\'exposant' });
    var sStatut = selecteur(STATUTS, d.statut);
    return h('article', { class: 'demande' },
      h('div', { class: 'demande-tete' },
        h('span', null, d.exposants ? h('a', { href: '#/exposant/' + d.exposant_id, text: d.exposants.nom_affiche || d.exposants.slug }) : null, (d.exposants ? ' · ' : '') + dateCourte(d.cree_le)),
        h('span', { class: 'pastille ' + (d.statut === 'repondue' ? 'pastille-ok' : 'pastille-alerte'), text: STATUTS[d.statut] })),
      h('p', { class: 'demande-texte', text: d.texte }),
      champ('Réponse', iRep, d.repondu_le ? 'Répondu le ' + dateCourte(d.repondu_le) + ' par ' + (d.repondu_par || '?') : null),
      h('div', { class: 'actions' },
        h('button', { type: 'button', class: 'bouton bouton-principal', text: 'Envoyer la réponse', onclick: async function (ev) {
          if (!iRep.value.trim()) { toast('Écrivez une réponse.'); return; }
          ev.target.disabled = true;
          try { await q(db.from('demandes').update({ reponse: iRep.value.trim() }).eq('id', d.id).select('id')); toast('Réponse envoyée'); afficher(); }
          catch (err) { toast(erreurTexte(err)); ev.target.disabled = false; }
        } }),
        h('span', { class: 'actions' }, h('label', { class: 'sr', for: 'st-' + d.id, text: 'Statut' }), (sStatut.id = 'st-' + d.id, sStatut),
          h('button', { type: 'button', class: 'bouton-lien', text: 'Changer le statut', onclick: async function () {
            try { await q(db.from('demandes').update({ statut: sStatut.value }).eq('id', d.id).select('id')); toast('Statut changé'); afficher(); }
            catch (err) { toast(erreurTexte(err)); }
          } }))));
  }

  // ================================================================== Boîte des demandes
  async function pageDemandes() {
    var liste = await q(db.from('demandes').select('*, exposants(nom_affiche, slug)').neq('statut', 'repondue').order('cree_le', { ascending: true }));
    return h('div', { class: 'pile' },
      h('div', { class: 'titre-page' }, h('span', { class: 'surtitre', text: 'Tous exposants confondus' }), h('h1', { text: 'Demandes à traiter' })),
      carte(null, liste.length ? h('div', { class: 'pile', style: 'gap:16px' }, liste.map(blocDemande)) : h('p', { class: 'discret', text: 'Aucune demande en attente. Tout est à jour.' })));
  }

  // ================================================================== Créer un exposant
  function slugDe(nom) {
    var base = String(nom || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24).replace(/-+$/, '');
    var suffixe = Math.random().toString(36).slice(2, 7);
    return (base || 'exposant') + '-' + suffixe;
  }
  function pageNouveau() {
    if (!estAdminComplet()) return carte('Accès réservé', h('p', { text: 'Seul un admin peut créer un exposant.' }));
    var iNom = h('input', { type: 'text', maxlength: 120, autocomplete: 'off' });
    var iSlug = h('input', { type: 'text', maxlength: 60, autocomplete: 'off' });
    var slugManuel = false;
    iNom.addEventListener('input', function () { if (!slugManuel) iSlug.value = iNom.value ? slugDe(iNom.value) : ''; });
    iSlug.addEventListener('input', function () { slugManuel = true; });
    var iEmails = [0, 1, 2].map(function (i) { return h('input', { type: 'email', autocomplete: 'off', placeholder: i ? 'Facultatif' : 'Obligatoire' }); });
    var iTel = h('input', { type: 'tel', maxlength: 30 });
    var sEspace = selecteur(ESPACES, '', null, 'À définir');
    var msg = h('div', { 'aria-live': 'polite' });
    return h('div', { class: 'pile' },
      h('div', { class: 'titre-page' }, h('span', { class: 'surtitre', text: 'Administration' }), h('h1', { text: 'Créer un exposant' }),
        h('p', { text: 'Aucun e-mail n\'est envoyé. Prévenez l\'exposant vous-même : « Connectez-vous sur exposants.flore-festival.fr avec cette adresse. »' })),
      carte(null, [
        h('div', { class: 'grille-2' }, champ('Nom du stand', iNom), champ('Identifiant (slug)', iSlug, 'Proposé à partir du nom, modifiable.')),
        h('div', { class: 'grille-3' }, iEmails.map(function (x, i) { return champ('Adresse de connexion ' + (i + 1), x); })),
        h('div', { class: 'grille-2' }, champ('Téléphone', iTel), champ('Espace', sEspace)),
        h('div', { class: 'actions' }, h('button', { type: 'button', class: 'bouton bouton-principal', text: 'Créer l\'exposant', onclick: async function (ev) {
          var emails = iEmails.map(function (x) { return x.value.trim().toLowerCase(); }).filter(Boolean);
          remplacer(msg);
          if (!iNom.value.trim() || !emails.length || !iSlug.value.trim()) { remplacer(msg, h('div', { class: 'message message-alerte', text: 'Le nom, l\'identifiant et au moins une adresse sont obligatoires.' })); return; }
          if (emails.some(function (x) { return !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x); })) { remplacer(msg, h('div', { class: 'message message-alerte', text: 'Une adresse e-mail n\'est pas valide.' })); return; }
          ev.target.disabled = true;
          try {
            var r = await q(db.from('exposants').insert({
              nom_affiche: iNom.value.trim(), slug: iSlug.value.trim().toLowerCase(), emails_acces: emails,
              email: emails[0], telephone: iTel.value.trim() || null, espace: sEspace.value || null
            }).select('id').single());
            toast('Exposant créé'); location.hash = '#/exposant/' + r.id;
          } catch (err) { remplacer(msg, h('div', { class: 'message message-erreur', text: erreurTexte(err) })); ev.target.disabled = false; }
        } })), msg])
    );
  }

  // ================================================================== Catalogue des options
  async function pageOptions() {
    var cat = await q(db.from('options_catalogue').select('*').order('ordre'));
    var lignes = cat.map(function (c) {
      var iLib = h('input', { type: 'text', value: c.libelle, maxlength: 200 });
      var iPrix = h('input', { type: 'number', step: '0.01', min: '0', value: c.prix_ht === null ? '' : c.prix_ht, placeholder: 'À fixer', style: 'max-width:120px' });
      var iMax = h('input', { type: 'number', min: '1', max: '50', value: c.quantite_max, style: 'max-width:80px' });
      var iActif = h('input', { type: 'checkbox', checked: c.actif });
      return h('tr', null,
        h('td', null, iLib, h('div', { class: 'discret', text: c.code + ' · ' + c.categorie })),
        h('td', null, iPrix),
        h('td', { text: c.cout_ht === null ? '·' : euros(c.cout_ht) }),
        h('td', { text: c.unite }),
        h('td', null, iMax),
        h('td', null, iActif),
        h('td', null, estAdminComplet() ? h('button', { type: 'button', class: 'bouton-lien', text: 'Enregistrer', onclick: async function () {
          try {
            await q(db.from('options_catalogue').update({ libelle: iLib.value.trim(), prix_ht: iPrix.value === '' ? null : Number(iPrix.value), quantite_max: Number(iMax.value) || 1, actif: iActif.checked }).eq('code', c.code).select('code'));
            toast('Option enregistrée');
          } catch (err) { toast(erreurTexte(err)); }
        } }) : null));
    });
    return h('div', { class: 'pile' },
      h('div', { class: 'titre-page' }, h('span', { class: 'surtitre', text: 'Catalogue' }), h('h1', { text: 'Options exposant' }),
        h('p', { text: 'Une option sans prix HT reste masquée pour les exposants. Le coût Ainterexpo n\'est jamais montré aux exposants.' })),
      h('div', { class: 'tableau-zone' }, h('table', { class: 'tableau' },
        h('thead', null, h('tr', null, ['Option', 'Prix HT exposant', 'Coût HT', 'Unité', 'Max', 'Active', ''].map(function (t) { return h('th', { text: t }); }))),
        h('tbody', null, lignes))));
  }

  // ================================================================== Paramètres
  function versChampDate(iso) {
    var d = new Date(iso), p = function (n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T' + p(d.getHours()) + ':' + p(d.getMinutes());
  }
  async function pageParametres() {
    var p = await q(db.from('parametres').select('*').eq('id', true).single());
    var lecture = !estAdminComplet();
    var iAnnonce = h('textarea', { rows: 3, maxlength: 500, value: p.annonce || '', disabled: lecture, placeholder: 'Information affichée en haut de l\'espace de tous les exposants' });
    var apercu = h('div');
    var majApercu = function () {
      var t = iAnnonce.value.trim();
      remplacer(apercu, t ? h('aside', { class: 'annonce' }, h('span', { class: 'annonce-tete', text: 'Information FLORE · ' + new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long' }).format(new Date()) }), h('p', { class: 'texte-libre', text: t }))
        : h('p', { class: 'discret', text: 'Aucune annonce affichée.' }));
    };
    iAnnonce.addEventListener('input', majApercu); majApercu();
    var iDate = h('input', { type: 'datetime-local', value: versChampDate(p.date_verrouillage), disabled: lecture });
    var iPrix = h('input', { type: 'number', step: '0.01', min: '0', value: p.prix_ticket_ht, disabled: lecture });
    var iTva = h('input', { type: 'number', step: '0.01', min: '0', max: '0.99', value: p.tva, disabled: lecture });
    var iPanneau = h('input', { type: 'checkbox', checked: p.panneau_inclus, disabled: lecture });
    var iCgv = h('input', { type: 'url', value: p.cgv_url || '', disabled: lecture, placeholder: 'https://' });
    var iInfos = h('textarea', { rows: 5, maxlength: 5000, value: p.texte_infos_pratiques || '', disabled: lecture });
    async function sauver(patch, texte) { await q(db.from('parametres').update(patch).eq('id', true).select('id')); toast(texte || 'Paramètres enregistrés'); afficher(); }
    return h('div', { class: 'pile' },
      h('div', { class: 'titre-page' }, h('span', { class: 'surtitre', text: 'Administration' }), h('h1', { text: 'Paramètres' })),
      carte('Annonce pour tous les exposants', [
        p.annonce ? h('p', { class: 'discret', text: 'En ligne depuis le ' + dateCourte(p.annonce_le) + '.' }) : null,
        champ('Annonce (500 caractères maximum)', iAnnonce), h('div', null, h('b', { text: 'Aperçu' })), apercu,
        lecture ? null : h('div', { class: 'actions' },
          h('button', { type: 'button', class: 'bouton bouton-principal', text: 'Publier l\'annonce', onclick: function () { sauver({ annonce: iAnnonce.value.trim() || null }, 'Annonce publiée').catch(function (e) { toast(erreurTexte(e)); }); } }),
          p.annonce ? boutonConfirme('Effacer l\'annonce', 'Retirer l\'annonce pour tous les exposants ?', function () { return sauver({ annonce: null }, 'Annonce effacée'); }, 'bouton-lien') : null)]),
      carte('Réservation et verrouillage', [
        h('div', { class: 'grille-3' },
          champ('Date de verrouillage (heure de Paris)', iDate, 'Après cette date, les fiches passent en lecture seule.'),
          champ('Prix du ticket HT', iPrix), champ('TVA', iTva, '0,20 pour 20 %')),
        h('label', { class: 'case' }, iPanneau, h('span', { text: 'Panneau au nom de l\'exposant fourni par FLORE' })),
        champ('Lien des CGV exposant', iCgv),
        champ('Infos pratiques (horaires, installation)', iInfos),
        lecture ? null : h('div', { class: 'actions' }, h('button', { type: 'button', class: 'bouton bouton-principal', text: 'Enregistrer les paramètres', onclick: function () {
          sauver({ date_verrouillage: new Date(iDate.value).toISOString(), prix_ticket_ht: Number(iPrix.value), tva: Number(iTva.value), panneau_inclus: iPanneau.checked, cgv_url: iCgv.value.trim() || null, texte_infos_pratiques: iInfos.value.trim() || null })
            .catch(function (e) { toast(erreurTexte(e)); });
        } }))]),
      lecture ? null : carte('Après le verrouillage', [
        h('p', { text: 'Fige le prix de chaque option commandée, pour préparer la facture des options dans Pennylane. À faire une fois, après le ' + dateLongue(p.date_verrouillage) + '.' }),
        boutonConfirme('Figer les prix des options', 'Figer maintenant le prix de toutes les options commandées ?', async function () {
          var n = await api.rpc('figer_prix_options'); toast(n + ' option(s) figée(s)');
        })]));
  }

  // ================================================================== Équipe
  async function pageEquipe() {
    var liste = await q(db.from('admins').select('*').order('role').order('email'));
    var iEmail = h('input', { type: 'email', autocomplete: 'off' }), iNom = h('input', { type: 'text', maxlength: 120 });
    var sRole = selecteur({ comite: 'Comité', admin: 'Admin' }, 'comite');
    return h('div', { class: 'pile' },
      h('div', { class: 'titre-page' }, h('span', { class: 'surtitre', text: 'Accès à l\'administration' }), h('h1', { text: 'Équipe' }),
        h('p', { text: 'Admin : voit et modifie tout. Comité : voit tout, modifie seulement les exposants qui lui sont attribués, répond aux demandes.' })),
      h('div', { class: 'tableau-zone' }, h('table', { class: 'tableau' },
        h('thead', null, h('tr', null, ['Adresse', 'Nom', 'Rôle', ''].map(function (t) { return h('th', { text: t }); }))),
        h('tbody', null, liste.map(function (a) {
          return h('tr', null, h('td', { text: a.email }), h('td', { text: a.nom || '' }), h('td', { text: a.role === 'admin' ? 'Admin' : 'Comité' }),
            h('td', null, estAdminComplet() && a.email !== moi.email ? boutonConfirme('Retirer', 'Retirer l\'accès de ' + a.email + ' ?', async function () {
              await q(db.from('admins').delete().eq('email', a.email)); toast('Accès retiré'); afficher();
            }, 'bouton-danger') : null));
        })))),
      estAdminComplet() ? carte('Ajouter une personne', [
        h('div', { class: 'grille-3' }, champ('Adresse e-mail', iEmail), champ('Nom', iNom), champ('Rôle', sRole)),
        h('p', { class: 'discret', text: 'Elle se connecte ensuite sur cette page avec son adresse et un code reçu par e-mail.' }),
        h('div', { class: 'actions' }, h('button', { type: 'button', class: 'bouton bouton-principal', text: 'Ajouter', onclick: async function () {
          var em = iEmail.value.trim().toLowerCase();
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) { toast('Adresse e-mail invalide.'); return; }
          try { await q(db.from('admins').insert({ email: em, nom: iNom.value.trim() || null, role: sRole.value })); toast('Accès ajouté'); afficher(); }
          catch (err) { toast(erreurTexte(err)); }
        } }))]) : null);
  }

  // ================================================================== Exports
  function pageExports() {
    var bouton = function (libelle, aide, action) {
      return h('div', { class: 'carte' }, h('h2', { text: libelle }), h('p', { class: 'discret', text: aide }),
        h('button', { type: 'button', class: 'bouton bouton-secondaire', text: 'Télécharger le CSV', onclick: async function (ev) {
          ev.target.disabled = true;
          try { await action(); } catch (err) { toast(erreurTexte(err)); }
          ev.target.disabled = false;
        } }));
    };
    return h('div', { class: 'pile' },
      h('div', { class: 'titre-page' }, h('span', { class: 'surtitre', text: 'Fichiers CSV (Excel, Numbers)' }), h('h1', { text: 'Exports' })),
      h('div', { class: 'grille-2' },
        bouton('Options commandées', 'Pour la commande groupée à Ainterexpo et la facture des options dans Pennylane.', async function () {
          var r = await q(db.from('exposant_options').select('quantite, prix_ht_fige, option_code, exposants(nom_affiche, raison_sociale, slug), options_catalogue(libelle, prix_ht)'));
          csv('flore-options', r.map(function (o) {
            var pu = o.prix_ht_fige !== null ? o.prix_ht_fige : o.options_catalogue.prix_ht;
            return { exposant: o.exposants.nom_affiche, raison_sociale: o.exposants.raison_sociale, slug: o.exposants.slug, option: o.options_catalogue.libelle, code: o.option_code, quantite: o.quantite, prix_unitaire_ht: pu, total_ht: (Number(pu) || 0) * o.quantite, prix_fige: o.prix_ht_fige !== null ? 'oui' : 'non' };
          }));
        }),
        bouton('Badges', 'Une ligne par personne de l\'équipe de chaque exposant.', async function () {
          var r = await q(db.from('exposants').select('nom_affiche, equipe').order('nom_affiche'));
          var l = []; r.forEach(function (e) { (e.equipe || []).forEach(function (p) { l.push({ exposant: e.nom_affiche, prenom: p.prenom, nom: p.nom }); }); });
          csv('flore-badges', l);
        }),
        bouton('Parking', 'Véhicules, plaques et créneaux d\'arrivée.', async function () {
          var r = await q(db.from('exposants').select('nom_affiche, vehicules, arrivee, heure_arrivee_precise, tel_jour_j').order('nom_affiche'));
          var l = []; r.forEach(function (e) { (e.vehicules || []).forEach(function (v) { l.push({ exposant: e.nom_affiche, vehicule: v.type, plaque: v.plaque, arrivee: ARRIVEES[e.arrivee] || '', heure_prevue: e.heure_arrivee_precise || '', tel_jour_j: e.tel_jour_j || '' }); }); });
          csv('flore-parking', l);
        }),
        bouton('Liste complète', 'Toutes les informations des fiches exposants (votre base exposants).', async function () {
          var r = await q(db.from('exposants').select('*').order('nom_affiche'));
          csv('flore-exposants', r.map(function (e) { var x = Object.assign({}, e); x.emails_acces = (e.emails_acces || []).join(', '); return x; }));
        })));
  }

  // ================================================================== Connexion
  function ecranConnexion(message) {
    moi = { email: '', role: '' };
    document.getElementById('onglets').classList.add('cache');
    document.getElementById('sortie').classList.add('cache');
    var msg = h('div', { 'aria-live': 'polite' }, message ? h('div', { class: 'message message-erreur', text: message }) : null);
    var email = h('input', { type: 'email', id: 'email', autocomplete: 'email', placeholder: 'vous@flore-festival.fr' });
    var code = h('input', { type: 'text', id: 'code', class: 'code-saisie', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: 8 });
    var zoneCode = h('div', { class: 'cache pile', style: 'gap:14px' }, champ('Code reçu par e-mail', code));
    var bouton = h('button', { type: 'submit', class: 'bouton bouton-principal bouton-plein', text: 'Recevoir mon code' });
    var etape = 1;
    var form = h('form', { class: 'pile', style: 'gap:14px', novalidate: true }, champ('Adresse e-mail', email), zoneCode, bouton, msg);
    form.addEventListener('submit', async function (ev) {
      ev.preventDefault(); remplacer(msg); bouton.disabled = true;
      try {
        if (etape === 1) {
          await api.envoyerCode(email.value.trim().toLowerCase());
          etape = 2; zoneCode.classList.remove('cache'); email.disabled = true; bouton.textContent = 'Se connecter'; code.focus();
        } else {
          await api.verifierCode(email.value.trim().toLowerCase(), code.value.replace(/\D/g, ''));
          await demarrerSession();
        }
      } catch (e) {
        remplacer(msg, h('div', { class: 'message message-erreur', role: 'alert', text: etape === 1
          ? (/rate|too many|security purposes/i.test(e.message || '') ? 'Patientez une minute avant de redemander un code.' : 'Cette adresse n\'est pas reconnue.')
          : 'Ce code est incorrect ou a expiré.' }));
      }
      bouton.disabled = false;
    });
    remplacer(app, h('div', { class: 'connexion' }, h('div', { class: 'carte pile', style: 'gap:18px' },
      h('div', { class: 'titre-page' }, h('span', { class: 'surtitre', text: 'FLORE 2027' }), h('h1', { text: 'Administration' }),
        h('p', { text: 'Réservée à l\'équipe FLORE. Connexion par code reçu par e-mail.' })), form)));
    setTimeout(function () { email.focus(); }, 50);
  }

  async function demarrerSession() {
    var s = await api.session();
    if (!s) return ecranConnexion();
    var email = (s.user && s.user.email || '').toLowerCase();
    var r = await db.from('admins').select('email, role').eq('email', email).maybeSingle();
    if (r.error || !r.data) {
      await api.deconnexion();
      return ecranConnexion('Cette adresse n\'a pas accès à l\'administration.');
    }
    moi = { email: email, role: r.data.role };
    document.getElementById('sortie').classList.remove('cache');
    afficher();
  }

  document.getElementById('sortie').addEventListener('click', async function () { await api.deconnexion(); ecranConnexion(); });

  if (!api || api.demo) {
    remplacer(app, carte('Administration', h('p', { text: 'L\'administration fonctionne uniquement avec la base réelle (pas en mode démonstration).' })));
  } else {
    demarrerSession().catch(function () { ecranConnexion(); });
  }
})();
