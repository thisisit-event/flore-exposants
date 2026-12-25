// FLORE 2027 · Espace exposant · « Mes messages » et questions de FLORE à côté du champ concerné
// (décision de Morgan du 10/12/2026 : un fil unique des échanges ; migration exposants_echanges).
// - page() : la rubrique Mes messages (#/demandes) : ce que FLORE demande, écrire à FLORE, le fil des messages
//   (messages de l'exposant, réponses de FLORE, message de l'équipe), du plus récent au plus ancien.
// - placer(app, page) : après chaque affichage d'une étape, pose chaque question de FLORE visant un champ précis
//   (relances.champ) juste sous ce champ ; un champ introuvable garde sa question en haut de l'étape.
// Branché sur app.js par window.FLORE_ESPACE (etat, afficher, toast, formulaire) : aucune autre dépendance.
window.FLORE_ECHANGES = (function () {
  'use strict';
  var api = window.FLORE_API;
  var E = function () { return window.FLORE_ESPACE; };

  function h(tag, attrs) {
    var el = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v === null || v === undefined || v === false) return;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else if (k === 'value') el.value = v;
      else el.setAttribute(k, v === true ? '' : v);
    });
    for (var i = 2; i < arguments.length; i++) ajouter(el, arguments[i]);
    return el;
  }
  function ajouter(el, c) {
    if (c === null || c === undefined || c === false) return;
    if (Array.isArray(c)) { c.forEach(function (x) { ajouter(el, x); }); return; }
    el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
  }
  var dateH = function (iso) { return iso ? new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' }).format(new Date(iso)).replace(':', 'h') : ''; };
  var dateC = function (iso) { return iso ? new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', timeZone: 'Europe/Paris' }).format(new Date(iso)) : ''; };
  function carte(titre, contenu, classe) {
    return h('section', { class: 'carte' + (classe ? ' ' + classe : '') }, titre ? h('h2', { text: titre }) : null, contenu);
  }

  // Étape de l'espace où vit chaque section de demande (relances.section)
  var PAGE_DE = { coordonnees: 'coordonnees', stand: 'stand', options: 'stand', produits: 'produits', communication: 'communication',
    documents: 'documents', logistique: 'logistique', general: 'engagements' };
  var TITRE_PAGE = { coordonnees: 'Mon profil', stand: 'Mon stand', produits: 'Mes produits', communication: 'Ma communication',
    documents: 'Mes documents', logistique: 'Ma logistique', engagements: 'Mes engagements' };
  // Champ visé (relances.champ, écrit par le Dashboard) : le début du libellé ou du titre affiché dans l'étape
  var LIBELLES = {
    responsable: 'Prénom et nom du responsable', telephone: 'Téléphone', email: 'E-mail de contact', raison_sociale: 'Raison sociale',
    statut_juridique: 'Statut juridique', siret: 'SIRET', adresse_facturation: 'Adresse de facturation', ville: 'Code postal et ville',
    nom_affiche: 'Nom affiché', texte_court: 'Texte court', 'doc:logo': 'Logo', 'doc:photo': 'Photo', autorisation_visuels: 'Autorisation',
    produits: 'Vos produits', atelier_partage: 'Votre atelier', declaration_honneur: 'Déclaration sur l\'honneur',
    'doc:assurance': 'Assurance responsabilité civile', 'doc:kbis': 'Justificatif d\'existence', 'doc:hygiene': 'Attestation d\'hygiène',
    equipe: 'Votre équipe sur place', vehicules: 'Vos véhicules', arrivee: 'Votre créneau de montage', tel_jour_j: 'Téléphone joignable le jour J',
    cgv_acceptees: 'Conditions générales de vente'
  };
  function libelleChamp(champ) {
    if (!champ) return '';
    if (LIBELLES[champ]) return LIBELLES[champ];
    if (/^produit:/.test(champ)) return LIBELLES.produits;
    var m = /^q:(.+)$/.exec(champ);
    if (m) {
      var f = E() && E().formulaire ? E().formulaire() : [];
      var q = (f || []).find(function (x) { return x.id === m[1]; });
      return q ? q.libelle : '';
    }
    return '';
  }
  var norm = function (t) { return String(t || '').replace(/\s*\*\s*/g, ' ').replace(/\(obligatoire\)/g, '').replace(/[’]/g, '\'').replace(/\s+/g, ' ').trim().toLowerCase(); };

  function questions() {
    var f = E() && E().etat.fiche;
    return f ? (f.relances || []).filter(function (r) { return r.message; }) : [];
  }
  function bulle(r, apercu) {
    var page = PAGE_DE[r.section] || 'engagements';
    return h('aside', { class: 'question-flore', 'data-question': r.id },
      h('span', { class: 'question-flore-tete', text: apercu ? 'Question envoyée à l\'exposant' : 'Question de FLORE' }),
      h('p', { class: 'texte-libre', text: r.message }),
      h('span', { class: 'discret', text: (apercu ? '' : 'Complétez ce champ puis enregistrez : la question sera close. ') + 'Envoyée le ' + dateC(r.le) + '.' }),
      apercu ? null : h('button', { type: 'button', class: 'bouton-lien', text: 'Répondre par un message', onclick: function () { repondreA(r, page); } }));
  }
  function repondreA(r, page) {
    brouillon = 'À propos de votre question' + (libelleChamp(r.champ) ? ' sur « ' + libelleChamp(r.champ) + ' »' : '') + ' :\n';
    window.FLORE_ROUTE.aller('#/demandes');
  }

  // ------------------------------------------------------------------ Questions posées à côté du champ
  var cible = null;   // champ à montrer après un clic sur « Compléter »
  function trouver(app, texte) {
    var t = norm(texte);
    if (!t) return null;
    var els = app.querySelectorAll('label, h2, h3, legend, .case > span');
    for (var i = 0; i < els.length; i++) {
      var x = norm(els[i].textContent);
      if (x && (x === t || x.indexOf(t) === 0)) return els[i];
    }
    return null;
  }
  function placer(app, page) {
    if (!app || !E() || !E().etat.fiche) return;
    var apercu = !!E().etat.apercu || !!E().etat.equipe;
    var Q = questions().filter(function (r) { return r.champ && (PAGE_DE[r.section] || 'engagements') === page; });
    if (!Q.length) return;
    var restent = [];
    Q.forEach(function (r) {
      var el = trouver(app, libelleChamp(r.champ));
      if (!el) { restent.push(r); return; }
      var hote = el.closest('.champ') || el.closest('label.case') || null;
      var b = bulle(r, apercu);
      if (hote) hote.insertAdjacentElement('afterend', b);
      else el.insertAdjacentElement('afterend', b);
    });
    if (restent.length) {
      var tete = app.querySelector('.titre-page');
      var bloc = h('div', { class: 'pile', style: 'gap:10px' }, restent.map(function (r) { return bulle(r, apercu); }));
      if (tete) tete.insertAdjacentElement('afterend', bloc); else app.insertBefore(bloc, app.firstChild);
    }
    if (cible) {
      var c = app.querySelector('[data-question="' + cible + '"]');
      cible = null;
      if (c) setTimeout(function () { c.scrollIntoView({ block: 'center' }); c.classList.add('question-flore-vue'); }, 60);
    }
  }

  // ------------------------------------------------------------------ Rubrique « Mes messages »
  var brouillon = '';
  function page() {
    var S = E(), f = S.etat.fiche, apercu = !!S.etat.apercu;
    var Q = questions();
    if (S.etat.reponseA) {
      brouillon = 'En réponse à votre message' + (S.etat.reponseA !== true ? ' du ' + dateC(S.etat.reponseA) : '') + ' :\n';
      S.etat.reponseA = null;
    }
    var zone = h('textarea', { id: 'ech-texte', rows: 3, maxlength: 5000, placeholder: 'Écrivez votre message…' });
    zone.value = brouillon;
    zone.addEventListener('input', function () { brouillon = zone.value; });
    if (brouillon) setTimeout(function () { zone.focus(); zone.setSelectionRange(zone.value.length, zone.value.length); }, 60);
    var msg = h('div', { 'aria-live': 'polite' });
    var bouton = h('button', { type: 'button', class: 'bouton bouton-principal', text: 'Envoyer' });
    bouton.addEventListener('click', async function () {
      var t = zone.value.trim();
      msg.textContent = '';
      if (!t) { ajouter(msg, h('div', { class: 'message message-alerte', text: 'Écrivez votre message avant de l\'envoyer.' })); return; }
      bouton.disabled = true; bouton.textContent = 'Envoi…';
      try {
        var r = await api.demande(t);
        brouillon = ''; S.etat.fiche = r.fiche; S.afficher(true); S.toast('Message envoyé à FLORE');
      } catch (e) {
        ajouter(msg, h('div', { class: 'message message-erreur', role: 'alert', text: (e && e.message) || 'Envoi impossible pour le moment.' }));
        bouton.disabled = false; bouton.textContent = 'Envoyer';
      }
    });

    // La conversation, dans l'ordre (le plus récent en bas, comme une messagerie) : l'équipe à gauche, l'exposant à droite
    var L = [];
    (f.demandes || []).forEach(function (d) {
      var repondu = d.statut === 'repondue' && d.reponse;
      L.push({ le: d.cree_le, moi: true, texte: d.texte, etat: repondu ? '' : 'En attente de réponse' });
      if (d.reponse) L.push({ le: d.repondu_le || d.cree_le, moi: false, texte: d.reponse });
    });
    if (f.exposant.message_flore) L.push({ le: f.exposant.message_flore_le, moi: false, texte: f.exposant.message_flore });
    L.sort(function (a, b) { return String(a.le || '').localeCompare(String(b.le || '')); });
    var jour = '', bulles = [];
    // Toujours un premier mot de l'équipe : on sait à qui l'on parle
    bulles.push(h('div', { class: 'conv-ligne flore' }, h('span', { class: 'conv-avatar', 'aria-hidden': 'true', text: 'F' }),
      h('div', { class: 'conv-bulle' }, h('p', { text: 'Bonjour ! Une question sur votre stand, vos produits ou le jour J ? Écrivez-nous ici : une personne de l\'équipe FLORE vous répond, sur cette page.' }))));
    L.forEach(function (x) {
      var j = dateC(x.le);
      if (j && j !== jour) { jour = j; bulles.push(h('div', { class: 'conv-jour', text: j })); }
      var heure = x.le ? new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' }).format(new Date(x.le)).replace(':', 'h') : '';
      bulles.push(h('div', { class: 'conv-ligne ' + (x.moi ? 'moi' : 'flore') },
        x.moi ? null : h('span', { class: 'conv-avatar', 'aria-hidden': 'true', text: 'F' }),
        h('div', { class: 'conv-bloc' },
          h('div', { class: 'conv-bulle' }, h('span', { class: 'sr', text: x.moi ? (apercu ? 'Message de l\'exposant : ' : 'Vous : ') : 'L\'équipe FLORE : ' }), h('p', { class: 'texte-libre', text: x.texte })),
          h('span', { class: 'conv-meta', text: heure + (x.etat ? ' · ' + x.etat : '') }))));
    });

    return h('div', { class: 'pile' },
      h('div', { class: 'titre-page' }, h('span', { class: 'surtitre', text: 'Toujours ouvert' }), h('h1', { text: 'Mes messages' }),
        h('p', { text: 'Une question, une modification ? Écrivez-nous : l\'équipe FLORE vous répond ici.' })),
      Q.length ? carte('FLORE vous demande', h('ul', { class: 'fil-questions' }, Q.map(function (r) {
        var pg = PAGE_DE[r.section] || 'engagements', lib = libelleChamp(r.champ);
        return h('li', null,
          h('p', { class: 'texte-libre', text: r.message }),
          h('span', { class: 'discret', text: TITRE_PAGE[pg] + (lib ? ' · ' + lib : '') + ' · ' + dateC(r.le) }),
          apercu ? null : h('a', { href: window.FLORE_ROUTE.lien('#/' + pg), class: 'bouton bouton-secondaire', text: 'Compléter', onclick: function () { cible = r.id; } }));
      }))) : null,
      h('section', { class: 'carte conv-carte', 'aria-label': 'Votre conversation avec l\'équipe FLORE' },
        h('header', { class: 'conv-tete' }, h('span', { class: 'conv-avatar grand', 'aria-hidden': 'true', text: 'F' }),
          h('div', null, h('b', { text: 'L\'équipe FLORE' }), h('span', { text: 'Morgan et l\'équipe vous répondent ici' }))),
        h('div', { class: 'conv', role: 'log' }, bulles),
        apercu ? null : h('div', { class: 'conv-saisie' }, h('label', { for: 'ech-texte', class: 'sr', text: 'Votre message' }), zone, bouton),
        msg));
  }

  // ------------------------------------------------------------------ Fenêtre de discussion (en bas à droite, plein écran sur téléphone)
  // Les réponses de FLORE non lues : réponse présente et jamais vue depuis (demandes.lu_le, migration messages_lus_avis)
  function nonLus(f) {
    f = f || (E() && E().etat.fiche);
    if (!f) return 0;
    return (f.demandes || []).filter(function (d) { return d.reponse && (!d.lu_le || (d.repondu_le && d.lu_le < d.repondu_le)); }).length;
  }
  var chat = null, ouvert = false, brouillonChat = '';
  var ICONE = '<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path fill="currentColor" d="M12 3C6.5 3 2 6.9 2 11.6c0 2.5 1.3 4.8 3.4 6.4-.1 1.2-.6 2.5-1.6 3.6 2.2-.1 4-.9 5.3-1.9.9.2 1.9.3 2.9.3 5.5 0 10-3.9 10-8.6S17.5 3 12 3z"/></svg>';
  function filChat(f) {
    var L = [];
    (f.demandes || []).forEach(function (d) {
      L.push({ le: d.cree_le, moi: true, texte: d.texte });
      if (d.reponse) L.push({ le: d.repondu_le || d.cree_le, moi: false, texte: d.reponse, nouveau: !d.lu_le || (d.repondu_le && d.lu_le < d.repondu_le) });
    });
    (f.relances || []).filter(function (r) { return r.message; }).forEach(function (r) { L.push({ le: r.le, moi: false, texte: r.message, titre: 'Question de FLORE' }); });
    if (f.exposant.message_flore) L.push({ le: f.exposant.message_flore_le, moi: false, texte: f.exposant.message_flore, titre: 'Message de l\'équipe' });
    L.sort(function (a, b) { return String(a.le || '').localeCompare(String(b.le || '')); });
    return L;
  }
  // Téléphone et tablette (24/12/2026) : le bouton vit dans l'en-tête, à côté de « Menu » ; en bas de l'écran il cachait le texte et les boutons des cartes
  var TEL = window.matchMedia ? window.matchMedia('(max-width: 899px)') : { matches: false };
  function placerLanceur() {
    if (!chat) return;
    var menu = TEL.matches && document.querySelector('.entete-in .bouton-menu');
    chat.lanceur.classList.toggle('dans-tete', !!menu);
    if (menu) menu.parentNode.insertBefore(chat.lanceur, menu); else chat.racine.appendChild(chat.lanceur);
  }
  if (TEL.addEventListener) TEL.addEventListener('change', placerLanceur);
  function rendreChat() {
    var S = E(), f = S && S.etat.fiche;
    var visible = !!f && !S.etat.apercu && !S.etat.equipe;
    if (!visible) { if (chat) { chat.racine.hidden = true; chat.lanceur.hidden = true; } return; }
    if (!chat) {
      var racine = h('div', { class: 'chat' });
      var lanceur = h('button', { type: 'button', class: 'chat-lanceur', 'aria-expanded': 'false', 'aria-controls': 'chat-panneau' });
      lanceur.innerHTML = ICONE;
      var badge = h('span', { class: 'chat-badge', 'aria-hidden': 'true' });
      var sr = h('span', { class: 'sr' });
      lanceur.appendChild(badge); lanceur.appendChild(sr);
      var corps = h('div', { class: 'chat-corps', role: 'log', 'aria-live': 'polite' });
      var zone = h('textarea', { rows: 1, maxlength: 5000, placeholder: 'Écrivez votre message', 'aria-label': 'Votre message' });
      var envoyer = h('button', { type: 'button', class: 'chat-envoyer', text: 'Envoyer' });
      var info = h('div', { class: 'chat-info', 'aria-live': 'polite' });
      var panneau = h('section', { id: 'chat-panneau', class: 'chat-panneau', role: 'dialog', 'aria-label': 'Discussion avec FLORE', hidden: true },
        h('header', { class: 'chat-tete' },
          h('div', null, h('b', { text: 'L\'équipe FLORE' }), h('span', { text: 'Nous vous répondons ici, et dans Mes messages.' })),
          h('button', { type: 'button', class: 'chat-fermer', 'aria-label': 'Fermer la discussion', text: '×', onclick: function () { basculer(false); } })),
        corps, info,
        h('div', { class: 'chat-saisie' }, zone, envoyer),
        h('a', { class: 'chat-histo', href: window.FLORE_ROUTE.lien('#/demandes'), text: 'Voir tout l\'historique', onclick: function () { basculer(false); } }));
      racine.appendChild(panneau); racine.appendChild(lanceur);
      document.body.appendChild(racine);
      chat = { racine: racine, lanceur: lanceur, badge: badge, sr: sr, corps: corps, zone: zone, panneau: panneau, info: info };
      placerLanceur();
      lanceur.addEventListener('click', function () { basculer(!ouvert); });
      zone.addEventListener('input', function () { brouillonChat = zone.value; zone.style.height = 'auto'; zone.style.height = Math.min(zone.scrollHeight, 120) + 'px'; });
      zone.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); envoyer.click(); } });
      document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && ouvert) basculer(false); });
      envoyer.addEventListener('click', async function () {
        var t = zone.value.trim();
        if (!t) return;
        envoyer.disabled = true; chat.info.textContent = 'Envoi…';
        try {
          var r = await api.demande(t);
          brouillonChat = ''; zone.value = ''; zone.style.height = 'auto'; chat.info.textContent = '';
          E().etat.fiche = r.fiche; E().afficher(true);
        } catch (e) { chat.info.textContent = (e && e.message) || 'Envoi impossible pour le moment.'; }
        envoyer.disabled = false; zone.focus();
      });
    }
    chat.racine.hidden = false; chat.lanceur.hidden = false;
    var n = nonLus(f);
    chat.badge.textContent = n ? String(n) : '';
    chat.badge.hidden = !n;
    chat.sr.textContent = n ? 'Discussion avec FLORE, ' + n + ' nouvelle' + (n > 1 ? 's' : '') + ' réponse' + (n > 1 ? 's' : '') : 'Discussion avec FLORE';
    var L = filChat(f);
    chat.corps.textContent = '';
    if (!L.length) ajouter(chat.corps, h('p', { class: 'chat-vide', text: 'Une question sur votre stand, vos produits, le jour J ? Écrivez-nous ici.' }));
    L.forEach(function (m) {
      ajouter(chat.corps, h('div', { class: 'chat-msg ' + (m.moi ? 'moi' : 'flore') + (m.nouveau ? ' nouveau' : '') },
        m.titre ? h('b', { text: m.titre }) : null, h('p', { class: 'texte-libre', text: m.texte }), h('span', { class: 'chat-date', text: dateH(m.le) })));
    });
    if (chat.zone.value !== brouillonChat) chat.zone.value = brouillonChat;
    if (ouvert) chat.corps.scrollTop = chat.corps.scrollHeight;
  }
  async function basculer(v) {
    ouvert = v;
    if (!chat) return;
    chat.panneau.hidden = !v;
    chat.lanceur.setAttribute('aria-expanded', String(v));
    document.body.classList.toggle('chat-ouvert', v);
    if (v) {
      chat.corps.scrollTop = chat.corps.scrollHeight;
      setTimeout(function () { chat.zone.focus(); }, 30);
      var f = E().etat.fiche;
      if (nonLus(f) && api.messagesLus) {
        try {
          await api.messagesLus();
          var maint = new Date().toISOString();
          (f.demandes || []).forEach(function (d) { if (d.reponse) d.lu_le = maint; });
          setTimeout(function () { E().afficher(true); }, 1500);
        } catch (e) { /* la pastille reviendra au prochain chargement */ }
      }
    }
  }

  return { page: page, placer: placer, libelleChamp: libelleChamp, chat: rendreChat, nonLus: nonLus, ouvrirChat: function () { rendreChat(); basculer(true); } };
})();
