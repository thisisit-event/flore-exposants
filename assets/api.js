// FLORE 2027 · Espace exposant · Accès aux données
// Version réelle (Supabase) et version de démonstration (?demo, données fictives en mémoire).
(function () {
  'use strict';
  var C = window.FLORE_CONFIG;

  function erreurReseau(e) {
    if (e && /fetch|network|load failed/i.test(e.message || '')) {
      return new Error('Connexion impossible. Vérifiez votre réseau et réessayez.');
    }
    return e;
  }

  // ------------------------------------------------------------------ Supabase
  // Sessions séparées : l'équipe (admin, et vue exposant depuis l'admin) et les exposants
  // peuvent être connectés en même temps dans le même navigateur.
  var SCOPE = (/\/admin\//.test(location.pathname) || /[?&]apercu=/.test(location.search)) ? 'admin' : 'exposants';
  var CLE_RESTER = 'flore-rester-' + SCOPE, CLE_DEPUIS = 'flore-connecte-le-' + SCOPE;
  var TRENTE_JOURS = 30 * 864e5;
  function lireLocal(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function ecrireLocal(k, v) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* stockage indisponible */ } }
  // « Rester connecté 30 jours » : session gardée sur l'appareil ; sinon, effacée à la fermeture du navigateur
  var stockage = {
    getItem: function (k) { try { return localStorage.getItem(k) || sessionStorage.getItem(k); } catch (e) { return null; } },
    setItem: function (k, v) {
      try {
        if (lireLocal(CLE_RESTER) === '0') { sessionStorage.setItem(k, v); localStorage.removeItem(k); }
        else { localStorage.setItem(k, v); sessionStorage.removeItem(k); }
      } catch (e) { /* stockage indisponible */ }
    },
    removeItem: function (k) { try { localStorage.removeItem(k); sessionStorage.removeItem(k); } catch (e) { /* rien */ } }
  };

  function apiSupabase() {
    var client = window.supabase.createClient(C.supabaseUrl, C.supabaseAnonKey, {
      // Dans la vue FLORE (cadre de l'admin), c'est la page admin qui renouvelle la session
      auth: { persistSession: true, autoRefreshToken: !/[?&]apercu=/.test(location.search), detectSessionInUrl: false, storage: stockage, storageKey: 'flore-' + SCOPE + '-session' }
    });

    async function rpc(nom, params) {
      try {
        var r = await client.rpc(nom, params || {});
        if (r.error) throw r.error;
        return r.data;
      } catch (e) { throw erreurReseau(e); }
    }

    return {
      demo: false,
      client: client,
      session: async function () {
        var s = (await client.auth.getSession()).data.session;
        if (s) {
          var depuis = Number(lireLocal(CLE_DEPUIS) || 0);
          if (!depuis) ecrireLocal(CLE_DEPUIS, String(Date.now()));
          else if (Date.now() - depuis > TRENTE_JOURS) { await client.auth.signOut({ scope: 'local' }); ecrireLocal(CLE_DEPUIS, null); return null; }
        }
        return s;
      },
      resteConnecte: function () { return lireLocal(CLE_RESTER) !== '0'; },
      surChangement: function (fn) { client.auth.onAuthStateChange(function (evt, s) { fn(evt, s); }); },
      envoyerCode: async function (email) {
        var r = await client.auth.signInWithOtp({ email: email, options: { shouldCreateUser: true } });
        if (r.error) throw r.error;
      },
      verifierCode: async function (email, code, rester) {
        ecrireLocal(CLE_RESTER, rester === false ? '0' : '1');
        var r = await client.auth.verifyOtp({ email: email, token: code, type: 'email' });
        if (r.error) throw r.error;
        ecrireLocal(CLE_DEPUIS, String(Date.now()));
        return r.data.session;
      },
      deconnexion: async function () { await client.auth.signOut({ scope: 'local' }); ecrireLocal(CLE_DEPUIS, null); },
      rpc: rpc,
      lire: function () { return rpc('espace_lire'); },
      enregistrer: function (section, donnees) { return rpc('espace_enregistrer', { p_section: section, p_donnees: donnees }); },
      demande: function (texte) { return rpc('espace_demande', { p_texte: texte }); },
      estAdmin: function () { return rpc('est_admin'); },
      lireApercu: function (id) { return rpc('admin_espace_lire', { p_exposant_id: id }); },

      // Envoi direct à Storage, avec la progression
      envoyerFichier: async function (chemin, blob, type, progression) {
        var s = (await client.auth.getSession()).data.session;
        if (!s) throw new Error('Votre session a expiré. Reconnectez-vous.');
        return new Promise(function (ok, ko) {
          var xhr = new XMLHttpRequest();
          xhr.open('POST', C.supabaseUrl + '/storage/v1/object/' + C.bucket + '/' + chemin);
          xhr.setRequestHeader('Authorization', 'Bearer ' + s.access_token);
          xhr.setRequestHeader('apikey', C.supabaseAnonKey);
          xhr.setRequestHeader('Content-Type', type);
          xhr.setRequestHeader('x-upsert', 'false');
          xhr.upload.onprogress = function (e) { if (e.lengthComputable && progression) progression(e.loaded / e.total); };
          xhr.onload = function () {
            if (xhr.status >= 200 && xhr.status < 300) return ok();
            var msg = 'L\'envoi a échoué. Réessayez.';
            if (xhr.status === 413 || /size|large/i.test(xhr.responseText)) msg = 'Ce fichier dépasse 10 Mo. Envoyez une version plus légère ou une photo de chaque page.';
            else if (/mime|type/i.test(xhr.responseText)) msg = 'Format non accepté. Envoyez un PDF ou une photo (JPG, PNG ou HEIC).';
            else if (xhr.status === 403 || xhr.status === 400) msg = 'Envoi refusé. Si votre fiche est verrouillée, faites une demande.';
            ko(new Error(msg));
          };
          xhr.onerror = function () { ko(new Error('Connexion interrompue. Vérifiez votre réseau et réessayez.')); };
          xhr.send(blob);
        });
      },
      urlSignee: async function (chemin) {
        var r = await client.storage.from(C.bucket).createSignedUrl(chemin, 300);
        if (r.error) throw r.error;
        return r.data.signedUrl;
      },
      supprimerFichier: async function (chemin) {
        var r = await client.storage.from(C.bucket).remove([chemin]);
        if (r.error) throw r.error;
      }
    };
  }

  // ------------------------------------------------------------------ Démonstration
  function apiDemo() {
    var fichiers = {};
    var connecte = false;
    var id = '00000000-0000-4000-8000-000000000001';
    var fiche = {
      verrouille: /verrou/.test(location.search),
      maintenant: new Date().toISOString(),
      parametres: {
        date_verrouillage: '2027-03-15T22:59:00Z', prix_ticket_ht: 99, tva: 0.2, panneau_inclus: true, cgv_url: null,
        annonce: 'Le plan des halls sera disponible ici début février.', annonce_le: '2026-12-09T09:00:00Z',
        texte_infos_pratiques: 'Samedi 17 avril 2027, de 11h à 22h, à Ainterexpo, Bourg-en-Bresse.\nInstallation le vendredi 16 avril de 14h à 18h, ou le samedi 17 avril de 7h à 9h.\nContrôle des stands le samedi entre 9h et 11h, avant l\'ouverture au public.'
      },
      exposant: {
        id: id, slug: 'demo', emails_acces: ['demo@exemple.fr'], nom_affiche: 'Biscuiterie Démo', responsable: 'Camille Durand',
        raison_sociale: '', statut_juridique: '', siret: '', tva_intra: '', email: 'demo@exemple.fr', telephone: '', adresse_facturation: '', ville: '',
        espace: 'boutique', numero_emplacement: null, facture_ticket: 'envoyee', facture_options: 'a_faire',
        texte_court: '', texte_long: '', instagram: '', site: '', facebook: '',
        equipe: [], vehicules: [], materiel_apporte: '', arrivee: null, heure_arrivee_precise: '', tel_jour_j: '',
        atelier_partage: null, analyse_ou_certification: false, declaration_honneur: false, declaration_le: null, cgv_acceptees: false,
        message_flore: 'Bienvenue à FLORE ! Pensez à envoyer votre logo avant fin janvier pour l\'annonce sur Instagram.', message_flore_le: '2026-12-09T10:00:00Z'
      },
      catalogue: [
        { code: 'elec_1kw', libelle: 'Électricité 1 kW (bloc partagé)', categorie: 'electricite', prix_ht: 60, unite: 'forfait', quantite_max: 1 },
        { code: 'elec_4kw', libelle: 'Électricité 4 kW', categorie: 'electricite', prix_ht: 210, unite: 'forfait', quantite_max: 1 },
        { code: 'froid_vitrine', libelle: 'Vitrine ou armoire réfrigérée', categorie: 'froid', prix_ht: 140, unite: 'jour', quantite_max: 2 },
        { code: 'table', libelle: 'Table 1,80 × 0,80 m', categorie: 'mobilier', prix_ht: 15, unite: 'piece', quantite_max: 4 },
        { code: 'chaise', libelle: 'Chaise', categorie: 'mobilier', prix_ht: 5, unite: 'piece', quantite_max: 6 }
      ],
      options: [], produits: [], documents: [],
      contenus: [{ cle: 'regles_vente', titre: 'Les règles de vente (exemple)', texte: '## En bref\n\n- Ce qui est annoncé **sans gluten** l\'est vraiment.\n- Chaque produit affiche ses allergènes.\n\n> Texte d\'exemple du mode démonstration.', version: 1 }],
      demandes: [{ id: 'd1', texte: 'Peut-on arriver avec une remorque ?', statut: 'repondue', reponse: 'Oui, garez-la sur le parking exposants, côté hall B.', cree_le: '2026-12-08T10:00:00Z', repondu_le: '2026-12-08T15:00:00Z' }]
    };
    var copie = function (o) { return JSON.parse(JSON.stringify(o)); };
    var attendre = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
    var uuid = function () { return 'x' + Math.random().toString(36).slice(2) + Date.now().toString(36); };

    function verrou() { if (fiche.verrouille) throw new Error('Votre fiche est verrouillée. Pour toute modification, faites une demande.'); }

    return {
      demo: true,
      session: async function () { return connecte ? { user: { email: 'demo@exemple.fr' } } : null; },
      surChangement: function () {},
      envoyerCode: async function (email) {
        await attendre(400);
        if (!/demo@exemple\.fr/i.test(email)) { var e = new Error('Cette adresse n\'est pas reconnue.'); e.status = 403; throw e; }
      },
      resteConnecte: function () { return true; },
      lireApercu: async function () { return copie(fiche); },
      verifierCode: async function (email, code) {
        await attendre(400);
        if (code !== '123456') throw new Error('Token has expired or is invalid');
        connecte = true; return { user: { email: email } };
      },
      deconnexion: async function () { connecte = false; },
      lire: async function () { await attendre(150); return copie(fiche); },
      estAdmin: async function () { return false; },
      demande: async function (texte) {
        await attendre(300);
        fiche.demandes.unshift({ id: uuid(), texte: texte, statut: 'recue', reponse: null, cree_le: new Date().toISOString() });
        return { fiche: copie(fiche) };
      },
      enregistrer: async function (section, d) {
        await attendre(350); verrou();
        var e = fiche.exposant, retour = {};
        if (section === 'identite' || section === 'communication' || section === 'logistique') {
          Object.keys(d).forEach(function (k) { e[k] = d[k]; });
        } else if (section === 'options') {
          fiche.options = d.options.map(function (o) {
            var c = fiche.catalogue.find(function (x) { return x.code === o.code; });
            return { code: o.code, libelle: c.libelle, categorie: c.categorie, unite: c.unite, quantite: o.quantite, prix_ht: c.prix_ht };
          });
        } else if (section === 'produits') {
          ['atelier_partage', 'analyse_ou_certification', 'declaration_honneur'].forEach(function (k) { if (k in d) e[k] = d[k]; });
          if (d.declaration_honneur && !e.declaration_le) e.declaration_le = new Date().toISOString();
          if (d.produits) fiche.produits = d.produits.map(function (p) { return Object.assign({ id: p.id || uuid() }, p); });
          if (e.atelier_partage && !e.analyse_ou_certification && fiche.produits.some(function (p) { return p.sans_gluten; })) {
            throw new Error('Avec un atelier partagé, ce produit ne peut pas être annoncé sans gluten, sauf analyse ou certification.');
          }
        } else if (section === 'document_ajouter') {
          var doc = { id: uuid(), type: d.type, chemin: d.chemin, nom_original: d.nom_original, taille: d.taille, format: d.format, etat: 'recu', commentaire_flore: null, cree_le: new Date().toISOString() };
          fiche.documents.push(doc); retour.document_id = doc.id;
        } else if (section === 'document_supprimer') {
          var i = fiche.documents.findIndex(function (x) { return x.id === d.id; });
          retour.chemin = fiche.documents[i].chemin; fiche.documents.splice(i, 1);
        }
        return Object.assign({ fiche: copie(fiche) }, retour);
      },
      envoyerFichier: async function (chemin, blob, type, progression) {
        verrou();
        for (var p = 0; p <= 1; p += 0.25) { if (progression) progression(p); await attendre(120); }
        fichiers[chemin] = URL.createObjectURL(blob);
      },
      urlSignee: async function (chemin) { return fichiers[chemin]; },
      supprimerFichier: async function (chemin) { delete fichiers[chemin]; }
    };
  }

  var demo = /[?&]demo\b/.test(location.search);
  window.FLORE_API = demo ? apiDemo()
    : (C.supabaseUrl && C.supabaseAnonKey && window.supabase ? apiSupabase() : null);
})();
