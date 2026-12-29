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
          else ecrireLocal(CLE_DEPUIS, String(Date.now()));   // les 30 jours repartent à chaque visite, comme dans le Dashboard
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
      // Ce qui reste de chaque option (quantités d'Ainterexpo moins les demandes des autres exposants) ; null = pas de limite connue
      optionsRestantes: function () { return rpc('options_restantes'); },
      // Une personne ou un véhicule de plus : demande justifiée, accordée ou refusée par FLORE (migration renforts_logistique)
      renforts: async function () {
        var r = await client.from('renforts').select('id,objet,nombre,motif,statut,reponse,traite_le,cree_le').order('cree_le', { ascending: false });
        if (r.error) throw r.error; return r.data || [];
      },
      renfortDemander: function (objet, nombre, motif) { return rpc('renfort_demander', { p_objet: objet, p_nombre: nombre, p_motif: motif }); },
      enregistrer: function (section, donnees) { return rpc('espace_enregistrer', { p_section: section, p_donnees: donnees }); },
      demande: function (texte) { return rpc('espace_demande', { p_texte: texte }); },
      messagesLus: function () { return rpc('espace_messages_lus'); },
      produitConfirmer: function (id) { return rpc('produit_confirmer', { p_id: id }); },
      espaceDemander: function (espace, motif) { return rpc('espace_demander', { p_espace: espace, p_motif: motif }); },
      // Adresses de connexion : l'exposant ajoute ou retire un collègue (3 adresses au plus, migration espace_exposant_refonte)
      ajouterAcces: function (email) { return rpc('espace_ajouter_acces', { p_email: email }); },
      retirerAcces: function (email) { return rpc('espace_retirer_acces', { p_email: email }); },
      // Guide exposant : sections publiées (table guide_exposant). Table absente ou erreur : pas de guide
      lireGuide: async function () {
        try {
          var r = await client.from('guide_exposant').select('id,ancre,ordre,titre,contenu,espaces,maj_le').eq('publie', true).order('ordre').order('titre');
          return r.error ? [] : (r.data || []);
        } catch (e) { return []; }
      },
      estAdmin: function () { return rpc('est_admin'); },
      lireApercu: function (id) { return rpc('admin_espace_lire', { p_exposant_id: id }); },
      // L'équipe, depuis la vue FLORE : remplir au nom de l'exposant, demander une information, publier la fiche
      peutModifier: function (id) { return rpc('peut_modifier_exposant', { p_exposant_id: id }); },
      enregistrerPour: function (id, section, donnees) { return rpc('admin_enregistrer', { p_exposant_id: id, p_section: section, p_donnees: donnees }); },
      relancer: async function (id, section, message) {
        var r = await client.from('relances').insert({ exposant_id: id, motif: 'autre', section: section, message: message, objet: message.slice(0, 300) });
        if (r.error) throw r.error;
      },
      journalPour: async function (id) {
        var r = await client.from('journal').select('qui,section,details,le').eq('exposant_id', id).eq('action', 'enregistrement').order('le', { ascending: false }).limit(200);
        if (r.error) throw r.error;
        return r.data;
      },
      majExposant: async function (id, champs) {
        var r = await client.from('exposants').update(champs).eq('id', id).select('id');
        if (r.error) throw r.error;
        if (!r.data || !r.data.length) throw new Error('Vous n\'avez pas le droit de modifier cet exposant.');
      },
      // Fiche sur le site : instantané pris par la base (publier ou mettre à jour), ou retrait
      publierFiche: function (id) { return rpc('fiche_publique_publier', { p_exposant_id: id }); },
      retirerFiche: function (id) { return rpc('fiche_publique_retirer', { p_exposant_id: id }); },
      urlRessource: async function (chemin) {
        var r = await client.storage.from('ressources').createSignedUrl(chemin, 1800);
        if (r.error) throw r.error;
        return r.data.signedUrl;
      },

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
            else if (xhr.status === 403 || xhr.status === 400) msg = 'Envoi refusé. Si votre fiche est figée, écrivez-nous dans Mes messages.';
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
      },

      // Documents à signer (migration signatures_documents) : les documents actifs et les signatures de l'exposant.
      // La base ne renvoie que ses signatures ; depuis la vue FLORE, on filtre sur l'exposant affiché.
      lireSignatures: async function (exposantId) {
        var d = client.from('documents_a_signer').select('id,code,titre,version,contenu,pdf_chemin,empreinte,obligatoire,ordre,publie_le').eq('actif', true).order('ordre').order('titre');
        var s = client.from('signatures').select('*').order('signe_le', { ascending: false });
        if (exposantId) s = s.eq('exposant_id', exposantId);
        var r = await Promise.all([d, s]);
        if (r[0].error) throw r[0].error;
        if (r[1].error) throw r[1].error;
        return { documents: r[0].data || [], signatures: r[1].data || [] };
      },
      // Le texte exact d'une version signée (pour refaire son PDF)
      versionSignee: async function (documentId, version) {
        var r = await client.from('documents_a_signer_versions').select('titre,contenu,pdf_chemin,empreinte,publie_le').eq('document_id', documentId).eq('version', version).maybeSingle();
        if (r.error) throw r.error;
        return r.data;
      },
      envoyerSignature: async function (chemin, blob) {
        var r = await client.storage.from('signatures').upload(chemin, blob, { contentType: 'image/png', upsert: false });
        if (r.error) throw erreurReseau(r.error);
      },
      lireFichierSignatures: async function (chemin) {
        var r = await client.storage.from('signatures').download(chemin);
        if (r.error) throw erreurReseau(r.error);
        return r.data;
      },
      signer: function (o) {
        return rpc('espace_signer', { p_document_id: o.document_id, p_version: o.version, p_empreinte: o.empreinte, p_nom: o.nom,
          p_fonction: o.fonction, p_signature_chemin: o.chemin, p_accepte: o.accepte === true, p_user_agent: (navigator.userAgent || '').slice(0, 500) });
      }
    };
  }

  // ------------------------------------------------------------------ Démonstration
  function apiDemo() {
    var fichiers = {};
    var connecte = /[?&]apercu=/.test(location.search);
    var equipeDemo = /[?&]equipe\b/.test(location.search);
    var id = '00000000-0000-4000-8000-000000000001';
    // ?date=AAAA-MM-JJ simule le jour (par exemple après le 31 mars) ; ?verrou fige la fiche ; ?paye confirme la place
    var jourSimule = (location.search.match(/[?&]date=(\d{4}-\d{2}-\d{2})/) || [])[1] || null;
    var DATES = { date_paiement_emplacement: '2027-01-01', date_options_figees: '2027-03-15', date_fiche_figee: '2027-03-31' };
    var auj = jourSimule || new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Europe/Paris' }).format(new Date());
    var figee = /verrou/.test(location.search) || auj > DATES.date_fiche_figee;
    var paye = /[?&]paye\b/.test(location.search);
    // Mes paiements : facture d'emplacement à régler par défaut (?sanspaiement : pas encore de facture ; ?paye : payée)
    var sansPaiement = /[?&]sanspaiement\b/.test(location.search);
    var sansCode = /[?&]sanscode\b/.test(location.search);
    // ?espace=jardin|boutique|cocon choisit l'espace de l'exposant fictif (boutique par défaut)
    var espaceDemo = (location.search.match(/[?&]espace=(jardin|boutique|cocon)\b/) || [])[1] || 'boutique';
    var renfortsDemo = [];
    var fiche = {
      verrouille: figee, fiche_figee: figee, options_figees: figee || auj > DATES.date_options_figees,
      place_confirmee: paye,
      publication: { active: false, le: null, modifiee: false },
      maintenant: jourSimule ? jourSimule + 'T12:00:00+01:00' : new Date().toISOString(),
      parametres: {
        date_paiement_emplacement: DATES.date_paiement_emplacement, date_options_figees: DATES.date_options_figees, date_fiche_figee: DATES.date_fiche_figee,
        date_verrouillage: '2027-03-15T22:59:00Z', prix_ticket_ht: 99, tva: 0.2, panneau_inclus: false, cgv_url: null, edition: 2027, formulaire: [],
        annonce: 'Le plan des halls sera disponible ici début février.', annonce_le: '2026-12-09T09:00:00Z',
        texte_infos_pratiques: 'Samedi 17 avril 2027, de 11h à 22h, à Ainterexpo, Bourg-en-Bresse.\nInstallation le vendredi 16 avril de 14h à 18h, ou le samedi 17 avril de 7h à 9h.\nContrôle des stands le samedi entre 9h et 11h, avant l\'ouverture au public.'
      },
      exposant: {
        id: id, slug: 'demo', emails_acces: ['demo@exemple.fr'], nom_affiche: 'Biscuiterie Démo', responsable: 'Camille Durand', responsable_prenom: 'Camille', responsable_nom: 'Durand',
        raison_sociale: '', statut_juridique: '', siret: '', tva_intra: '', email: 'demo@exemple.fr', telephone: '', adresse_facturation: '', ville: '',
        espace: espaceDemo, numero_emplacement: null, facture_ticket: espaceDemo === 'cocon' ? (paye ? 'offert' : 'a_faire') : paye ? 'payee' : (sansPaiement ? 'a_faire' : 'envoyee'), facture_options: 'a_faire',
        place_confirmee_le: paye ? '2027-01-12T10:00:00Z' : null, fiche_site_active: false, fiche_publique_le: null,
        texte_court: 'Biscuits sans gluten faits à la main, à croquer sur place ou à emporter.', texte_long: 'Une petite biscuiterie fictive du mode démonstration : sablés, cookies et galettes, préparés dans un atelier dédié.', instagram: '', site: '', facebook: '', tiktok: '', contact_public_tel: '', contact_public_email: '', autorisation_visuels: false,
        dossier: {},
        equipe: [], vehicules: [], equipe_max: 2, vehicules_max: 1, materiel_apporte: '', arrivee: null, heure_arrivee_precise: '', tel_jour_j: '',
        atelier_partage: null, analyse_ou_certification: false, declaration_honneur: false, declaration_le: null, cgv_acceptees: false,
        message_flore: 'Bienvenue à FLORE ! Pensez à envoyer votre logo avant fin janvier pour l\'annonce sur Instagram.', message_flore_le: '2026-12-09T10:00:00Z',
        // Code promo fictif ; ?sanscode montre l'attente (« Votre code promo arrive bientôt »)
        code_promo: sansCode ? null : 'DEMO-FLORE10', code_promo_note: sansCode ? null : '10 % sur le billet adulte'
      },
      // Prix fictifs (mode démonstration) ; null = prix à confirmer, comme en base tant qu'Ainterexpo n'a pas répondu
      catalogue: [
        { code: 'elec_1kw', libelle: 'Électricité 1 kW (bloc partagé)', categorie: 'electricite', prix_ht: 60, unite: 'forfait', quantite_max: 1 },
        { code: 'elec_4kw', libelle: 'Électricité 4 kW', categorie: 'electricite', prix_ht: 210, unite: 'forfait', quantite_max: 1 },
        { code: 'elec_8_15kw', libelle: 'Électricité de 8 à 15 kW', categorie: 'electricite', prix_ht: null, unite: 'forfait', quantite_max: 1 },
        { code: 'eau_froide', libelle: 'Point d\'eau froide (évier et raccordement)', categorie: 'eau', prix_ht: null, unite: 'forfait', quantite_max: 1 },
        { code: 'eau_chaude', libelle: 'Point d\'eau chaude et froide (évier, cumulus, raccordement)', categorie: 'eau', prix_ht: null, unite: 'forfait', quantite_max: 1 },
        { code: 'froid_vitrine', libelle: 'Vitrine ou armoire réfrigérée', categorie: 'froid', prix_ht: 140, unite: 'jour', quantite_max: 2 },
        { code: 'paravent', libelle: 'Paravent autoportant', categorie: 'separation', prix_ht: null, unite: 'piece', quantite_max: 4 },
        { code: 'table', libelle: 'Table 1,80 × 0,80 m', categorie: 'mobilier', prix_ht: 15, unite: 'piece', quantite_max: 4 },
        { code: 'chaise', libelle: 'Chaise', categorie: 'mobilier', prix_ht: 5, unite: 'piece', quantite_max: 6 },
        { code: 'mange_debout', libelle: 'Mange-debout', categorie: 'mobilier', prix_ht: null, unite: 'piece', quantite_max: 4 },
        { code: 'tabouret', libelle: 'Tabouret haut', categorie: 'mobilier', prix_ht: null, unite: 'piece', quantite_max: 6 },
        { code: 'comptoir', libelle: 'Comptoir 1 m', categorie: 'mobilier', prix_ht: null, unite: 'piece', quantite_max: 3 }
      ],
      relances: [{ id: 'r1', section: 'produits', message: 'Pouvez-vous ajouter la composition complète de vos cookies, allergènes en majuscules ?', le: '2026-12-10T09:00:00Z' }],
      ressources: [{ id: 'res1', titre: 'Document à lire (exemple)', description: 'Document fictif du mode démonstration', chemin: 'demo/document-exemple.pdf' }],
      paiements: sansPaiement ? [] : [{ id: 'pai1', objet: 'emplacement', libelle: 'Emplacement exposant', montant_ht: 99, tva: 0.2, statut: paye ? 'paye' : 'a_regler', moyen: paye ? 'carte' : null,
        lignes: [{ libelle: 'Emplacement exposant 3 × 2 m, FLORE Festival, samedi 17 avril 2027, communication incluse', quantite: 1, prix_ht: 99 }],
        facture_numero: 'F-2027-001', facture_chemin: id + '/facture/F-2027-001.pdf', lien_paiement: paye ? null : 'https://exemple.invalid/paiement-demo', lien_expire_le: null,
        envoye_le: '2027-01-02T09:00:00Z', paye_le: paye ? '2027-01-12T10:00:00Z' : null, rembourse_le: null }],
      options: [], produits: [], documents: [],
      contenus: [{ cle: 'regles_vente', titre: 'Les règles de vente (exemple)', texte: '## En bref\n\n- Ce qui est annoncé **sans gluten** l\'est vraiment.\n- Chaque produit affiche ses allergènes.\n\n> Texte d\'exemple du mode démonstration.', version: 1 }],
      demandes: [{ id: 'd1', texte: 'Peut-on arriver avec une remorque ?', statut: 'repondue', reponse: 'Oui, garez-la sur le parking exposants, côté hall B.', cree_le: '2026-12-08T10:00:00Z', repondu_le: '2026-12-08T15:00:00Z' }]
    };
    var copie = function (o) { return JSON.parse(JSON.stringify(o)); };
    var attendre = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
    var uuid = function () { return 'x' + Math.random().toString(36).slice(2) + Date.now().toString(36); };

    function verrou() { if (fiche.fiche_figee) throw new Error('Votre fiche est figée depuis le 31 mars : pour toute modification, écrivez-nous dans Mes messages.'); }
    function verrouStand(section, d) {
      if (fiche.options_figees && (section === 'options' || (section === 'dossier' && d.section === 'stand'))) {
        throw new Error('Vos options et votre stand sont figés depuis le 15 mars : pour tout changement, écrivez-nous dans Mes messages.');
      }
    }
    // Contenu public de la fiche, comparé à l'instantané publié
    function contenuPublic() {
      var e = fiche.exposant;
      return JSON.stringify([e.nom_affiche, e.espace, e.ville, e.texte_court, e.texte_long, e.instagram, e.facebook, e.tiktok, e.site, e.contact_public_tel, e.contact_public_email,
        e.autorisation_visuels ? fiche.documents.filter(function (x) { return (x.type === 'logo' || x.type === 'photo') && x.etat !== 'a_refaire'; }).map(function (x) { return x.id; }) : []]);
    }
    // Documents à signer (fictifs)
    // Documents à signer (fictifs) : CGV et charte alimentaire, comme en base (codes cgv et charte_alimentaire)
    var signature = {
      documents: [{
        id: '00000000-0000-4000-8000-0000000000s1', code: 'cgv', titre: 'Conditions générales de vente exposants (exemple)', version: 1, obligatoire: true, ordre: 1,
        publie_le: '2026-12-10T09:00:00Z', pdf_chemin: null, empreinte: null,
        contenu: '# Conditions générales de vente exposants (exemple)\n\nTexte fictif du mode démonstration : les vraies CGV de FLORE s\'afficheront ici.\n\n## 1. Votre place\n\n- Le paiement de l\'emplacement confirme votre place.\n- Présence de 11h à 22h, sans démontage avant la fermeture.\n\n## 2. Hygiène et sécurité\n\n1. Chaîne du froid respectée.\n2. Aucune contamination croisée.\n\n## 3. Signature\n\nEn signant, vous acceptez ces conditions pour l\'édition 2027.'
      }, {
        id: '00000000-0000-4000-8000-0000000000s2', code: 'charte_alimentaire', titre: 'Charte alimentaire FLORE (exemple)', version: 1, obligatoire: true, ordre: 2,
        publie_le: '2026-12-10T09:00:00Z', pdf_chemin: null, empreinte: null,
        contenu: '# Charte alimentaire FLORE (exemple)\n\nTexte fictif du mode démonstration : la vraie charte s\'affichera ici.\n\n- Ce qui est annoncé **sans gluten** l\'est vraiment.\n- Chaque produit affiche ses allergènes.\n- Je certifie l\'exactitude de mes déclarations.'
      }],
      signatures: [], anciennes: {}
    };

    // Guide exposant : trois sections fictives (?sansguide : aucune section publiée)
    var guide = /[?&]sansguide\b/.test(location.search) ? [] : [
      { id: 'g1', ancre: 'sans-gluten', ordre: 1, titre: 'Sans gluten en pratique', espaces: null, maj_le: '2026-12-10T09:00:00Z',
        contenu: 'Texte d\'exemple du mode démonstration : le vrai guide est rédigé par FLORE.\n\n### Ce qui compte\n- Une **trace invisible** suffit à rendre malade une personne cœliaque.\n- Chaque ingrédient se vérifie sur son étiquette.\n\n> Dans le doute, on ne sert pas.' },
      { id: 'g2', ancre: 'contamination-croisee', ordre: 2, titre: 'Contamination croisée : la méthode', espaces: null, maj_le: '2026-12-10T09:00:00Z',
        contenu: 'Texte d\'exemple du mode démonstration.\n\n### Sur le stand\n- Une pince par produit.\n- Le déballé sous cloche.' },
      { id: 'g3', ancre: 'votre-stand', ordre: 3, titre: 'Votre stand', espaces: null, maj_le: '2026-12-10T09:00:00Z',
        contenu: 'Texte d\'exemple du mode démonstration : la section réelle est rédigée par FLORE.' }
    ];

    var instantane = null;
    function majPublication() { fiche.publication.modifiee = !!(fiche.publication.active && instantane !== null && instantane !== contenuPublic()); }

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
      renforts: async function () { await attendre(60); return renfortsDemo.slice(); },
      renfortDemander: async function (objet, nombre, motif) {
        await attendre(150);
        if (renfortsDemo.some(function (r) { return r.objet === objet && r.statut === 'en_attente'; })) throw new Error('Une demande est déjà en attente : FLORE vous répond ici.');
        renfortsDemo.unshift({ id: 'r' + Date.now(), objet: objet, nombre: nombre, motif: motif, statut: 'en_attente', cree_le: new Date().toISOString() });
      },
      optionsRestantes: async function () { await attendre(80); return [{ option_code: 'froid_vitrine', reste: 0 }, { option_code: 'mange_debout', reste: 2 }, { option_code: 'table', reste: 40 }]; },
      lireGuide: async function () { await attendre(60); return copie(guide); },
      // Adresses de connexion : mêmes règles que la base (3 au plus, ni la sienne ni la dernière)
      ajouterAcces: async function (email) {
        await attendre(250);
        var v = String(email || '').replace(/\s/g, '').toLowerCase(), l = fiche.exposant.emails_acces;
        if (!/^[a-z0-9._%+'-]+@[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*\.[a-z]{2,}$/.test(v) || /\.\./.test(v)) throw new Error('Cette adresse e-mail n\'est pas valide. Vérifiez-la, par exemple prenom@exemple.fr.');
        if (l.indexOf(v) >= 0) throw new Error('Cette adresse a déjà accès à votre espace.');
        if (l.length >= 3) throw new Error('Votre espace compte déjà 3 adresses, le maximum. Retirez-en une pour en ajouter une autre.');
        if (/@flore-festival\.fr$/.test(v)) throw new Error('Cette adresse ne peut pas être ajoutée. Pour toute question, écrivez-nous dans Mes messages.');
        l.push(v); return { fiche: copie(fiche) };
      },
      retirerAcces: async function (email) {
        await attendre(250);
        var v = String(email || '').replace(/\s/g, '').toLowerCase(), l = fiche.exposant.emails_acces;
        if (v === 'demo@exemple.fr') throw new Error('Vous ne pouvez pas retirer votre propre adresse. Demandez à un collègue de le faire, ou écrivez-nous dans Mes messages.');
        if (l.indexOf(v) < 0) throw new Error('Cette adresse n\'a pas accès à votre espace.');
        fiche.exposant.emails_acces = l.filter(function (x) { return x !== v; }); return { fiche: copie(fiche) };
      },
      estAdmin: async function () { return false; },
      espaceDemander: async function (espace, motif) {
        await attendre(150);
        if (fiche.exposant.espace_demande_statut === 'en_attente') throw new Error('Une demande est déjà en attente : FLORE vous répond ici.');
        Object.assign(fiche.exposant, { espace_demande: espace, espace_demande_motif: motif, espace_demande_le: new Date().toISOString(), espace_demande_statut: 'en_attente', espace_demande_reponse: null });
      },
      produitConfirmer: async function (id) { await attendre(120); fiche.produits.forEach(function (x) { if (x.id === id) x.a_confirmer = false; }); return 1; },
      messagesLus: async function () { await attendre(50); fiche.demandes.forEach(function (d) { if (d.reponse) d.lu_le = new Date().toISOString(); }); return 1; },
      demande: async function (texte) {
        await attendre(300);
        fiche.demandes.unshift({ id: uuid(), texte: texte, statut: 'recue', reponse: null, cree_le: new Date().toISOString() });
        return { fiche: copie(fiche) };
      },
      peutModifier: async function () { return equipeDemo; },
      enregistrerPour: function (id, section, d) { return this.enregistrer(section, d, true); },
      relancer: async function (id, section, message) { fiche.relances.unshift({ id: uuid(), section: section, message: message, le: new Date().toISOString() }); },
      journalPour: async function () { return [{ qui: 'exposant', section: 'identite', details: {}, le: '2026-12-09T18:00:00Z' }]; },
      majExposant: async function (id, champs) { Object.assign(fiche.exposant, champs); majPublication(); },
      publierFiche: async function () {
        await attendre(200);
        if (!(fiche.exposant.nom_affiche || '').trim()) throw new Error('Ajoutez le nom affiché avant de publier la fiche.');
        instantane = contenuPublic();
        fiche.exposant.fiche_site_active = true; fiche.exposant.fiche_publique_le = new Date().toISOString();
        fiche.publication = { active: true, le: fiche.exposant.fiche_publique_le, modifiee: false };
      },
      retirerFiche: async function () {
        await attendre(200);
        fiche.exposant.fiche_site_active = false; fiche.publication.active = false; fiche.publication.modifiee = false;
      },
      urlRessource: async function () {
        return URL.createObjectURL(new Blob(['<!doctype html><meta charset="utf-8"><body style="font:16px system-ui;padding:24px"><h1>Document à lire (exemple)</h1><p>Mode démonstration : le vrai document s\'affiche ici, page par page, sans téléchargement.</p></body>'], { type: 'text/html' }));
      },
      enregistrer: async function (section, d, equipe) {
        await attendre(350);
        if (section === 'envoyer') throw new Error('Votre dossier s\'enregistre au fur et à mesure : il n\'y a rien à envoyer.');
        if (!equipe) { verrou(); verrouStand(section, d); }
        var e = fiche.exposant, retour = {};
        if (section === 'dossier') {
          Object.keys(d.reponses || {}).forEach(function (k) { var v = d.reponses[k]; if (v === null || v === '') delete e.dossier[k]; else e.dossier[k] = v; });
        } else if (section === 'identite' || section === 'communication' || section === 'logistique') {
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
          if (e.atelier_partage && !e.analyse_ou_certification && fiche.produits.some(function (p) { return p.sans_gluten && ['sur_place', 'fournisseur'].indexOf(p.fabrication) < 0; })) {
            throw new Error('Du gluten entre dans votre atelier : il faut une analyse (20 mg/kg au plus) ou une certification sans gluten. Sans elle, un produit qui en sort ne se vend pas à FLORE.');
          }
        } else if (section === 'document_ajouter') {
          var doc = { id: uuid(), type: d.type, chemin: d.chemin, nom_original: d.nom_original, taille: d.taille, format: d.format, etat: 'recu', commentaire_flore: null, cree_le: new Date().toISOString() };
          fiche.documents.push(doc); retour.document_id = doc.id;
        } else if (section === 'document_supprimer') {
          var i = fiche.documents.findIndex(function (x) { return x.id === d.id; });
          retour.chemin = fiche.documents[i].chemin; fiche.documents.splice(i, 1);
        }
        majPublication();
        if (!equipe) {
          var sec = { identite: 'coordonnees', document_ajouter: 'documents', document_supprimer: 'documents', options: 'options', dossier: d.section }[section] || section;
          fiche.relances = fiche.relances.filter(function (r) { return r.section !== sec; });
        }
        return Object.assign({ fiche: copie(fiche) }, retour);
      },
      envoyerFichier: async function (chemin, blob, type, progression) {
        verrou();
        for (var p = 0; p <= 1; p += 0.25) { if (progression) progression(p); await attendre(120); }
        fichiers[chemin] = URL.createObjectURL(blob);
      },
      urlSignee: async function (chemin) { return fichiers[chemin]; },
      supprimerFichier: async function (chemin) { delete fichiers[chemin]; },

      // Documents à signer : un document fictif, à signer
      lireSignatures: async function () {
        await attendre(120);
        if (!signature.documents[0].empreinte) {
          for (var i = 0; i < signature.documents.length; i++) signature.documents[i].empreinte = await window.FLORE_SIGNATURE_PDF.empreinte(signature.documents[i].contenu);
        }
        return copie({ documents: signature.documents, signatures: signature.signatures });
      },
      versionSignee: async function (documentId, version) {
        var d = signature.documents.find(function (x) { return x.id === documentId; });
        return d && d.version === version ? { titre: d.titre, contenu: d.contenu, pdf_chemin: null, empreinte: d.empreinte, publie_le: d.publie_le }
          : (signature.anciennes[documentId + ':' + version] || null);
      },
      envoyerSignature: async function (chemin, blob) { await attendre(200); fichiers[chemin] = blob; },
      lireFichierSignatures: async function (chemin) { if (!fichiers[chemin]) throw new Error('Fichier introuvable.'); return fichiers[chemin]; },
      signer: async function (o) {
        await attendre(300);
        var d = signature.documents.find(function (x) { return x.id === o.document_id; });
        if (!d) throw new Error('Ce document n\'est plus à signer.');
        if (o.accepte !== true) throw new Error('Cochez « J\'ai lu et j\'accepte » avant de signer.');
        if (o.version !== d.version || o.empreinte !== d.empreinte) throw new Error('Ce document vient d\'être mis à jour : relisez la nouvelle version avant de signer.');
        if (!fichiers[o.chemin]) throw new Error('Signature introuvable : tracez-la de nouveau, puis signez.');
        if (signature.signatures.some(function (s) { return s.document_id === d.id && s.version === d.version; })) throw new Error('Vous avez déjà signé cette version.');
        var s = { id: uuid(), exposant_id: id, document_id: d.id, version: d.version, titre: d.titre, signe_le: new Date().toISOString(),
          signataire_nom: o.nom, signataire_fonction: o.fonction || null, email: 'demo@exemple.fr', signature_chemin: o.chemin, empreinte: d.empreinte,
          user_agent: (navigator.userAgent || '').slice(0, 500) };
        signature.signatures.unshift(s);
        // Comme le trigger de la base : la CGV signée vaut acceptation, la charte signée vaut déclaration sur l'honneur
        if (d.code === 'cgv') fiche.exposant.cgv_acceptees = true;
        if (d.code === 'charte_alimentaire' && !fiche.exposant.declaration_honneur) { fiche.exposant.declaration_honneur = true; fiche.exposant.declaration_le = s.signe_le; }
        return copie(s);
      }
    };
  }

  var demo = /[?&]demo\b/.test(location.search);
  window.FLORE_API = demo ? apiDemo()
    : (C.supabaseUrl && C.supabaseAnonKey && window.supabase ? apiSupabase() : null);
})();
