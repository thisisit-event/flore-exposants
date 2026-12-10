# FLORE 2027 · Espace exposant

Pour l'espace exposant, lire et suivre CONSIGNES.md (fait foi).

## Repères techniques
- Site statique (HTML, CSS, JavaScript), sans compilation. Servi par GitHub Pages sur https://exposants.flore-festival.fr (fichier `CNAME`).
- `index.html` + `assets/app.js` : l'espace exposant (navigation par `#/section`).
- `admin/index.html` + `assets/admin.js` : l'ancienne administration (table `admins`), gardée en service. Le rôle `comite` n'y est plus proposé : depuis la migration `qg_acces`, il ne donne plus aucun droit.
- Le QG (https://admin.flore-festival.fr, dépôt `thisisit-event/flore-admin`) reprend cette administration dans l'onglet Exposants et gère les accès (tables `membres` et `acces`, fonctions `peut()` et `mes_acces()`). Ses migrations restent ici, dans `supabase/migrations/` : une seule histoire pour la base. Toute évolution de l'administration se fait désormais dans `flore-admin`.
- `assets/api.js` : accès aux données (Supabase) et mode démonstration (`?demo`, données fictives, code 123456).
- `assets/fichiers.js` : réduction des photos, conversion HEIC (heic2any 0.0.4 par CDN), contrôle des 10 Mo.
- `assets/config.js` : URL du projet et clé publique (anon ou publishable) uniquement.
- `supabase/migrations/` : la structure de la base. Les 11 migrations 20261209224024 à 20261210033826 sont **déjà appliquées** sur le projet `flore-exposants` (par le connecteur Supabase de claude.ai) : ne jamais les modifier ni les relancer. Toute évolution = nouvelle migration avec un numéro plus récent. `supabase/installation.sql` (généré par `scripts/assembler-installation.sh`) ne sert que pour un projet vide.
- `20261210030603_qg_acces.sql` (le QG : membres, accès, schéma `droits`) : appliquée le 10/12/2026 par Claude dans claude.ai (elle contient des REVOKE). Dans la base, les commentaires à l'intérieur des fonctions ont été retirés à l'application ; le code est identique.
- `20261210033002_qg_outils.sql` : les outils de production du QG (tables `outils` et `outils_docs`, temps réel, journal sans contenu, refus de tout IBAN). Appliquée le 10/12/2026 par Claude dans claude.ai ; commentaires internes aux fonctions retirés à l'application, code identique. Aucune ligne d'outil dans la migration (dépôt public) : les outils sont créés par l'import, hors dépôt.
- `20261210033826_qg_emplacements.sql` : les emplacements du plan (table `emplacements`, un numéro par stand, loge, bar ou zone ; attribuer un emplacement à une structure met à jour `exposants.numero_emplacement` ; statut « retire » au lieu de supprimer ; temps réel, journal). Écrite et appliquée le 10/12/2026 par Claude dans claude.ai, ajoutée ici telle quelle. Les 101 emplacements de l'indice H sont dans la base, pas dans le dépôt.
- Droits du QG : les fonctions qui lisent `membres` et `acces` sont dans le schéma interne `droits` (non exposé, USAGE pour `authenticated` seulement) ; `public.peut()` et `public.mes_acces()` sont de simples relais SECURITY INVOKER. `est_admin()` = admin complet ou membre actif avec un accès à toute la rubrique exposants. Les futures tables du QG utiliseront `peut('rubrique', niveau, cible)` dans leurs règles ; montants et contrats dans des tables séparées.
- Les exposants n'écrivent que par `espace_lire()`, `espace_enregistrer(section, données)` et `espace_demande(texte)`. Sections : identite, communication, options, produits, logistique, document_ajouter, document_supprimer, dossier (réponses au formulaire de l'édition, `parametres.formulaire`), envoyer.
- `20261210184517_espace_dossier_v2.sql` : statut du dossier, formulaire de l'édition en base (seules les questions déclarées sont acceptées : le formulaire 2027 est chargé en base, il sert aussi de secours dans `FORMULAIRE_DEFAUT` de app.js), saisie par l'équipe `admin_enregistrer` tracée dans le journal, demandes par section (`relances.message`), fiche site seulement après validation, ressources à lire (bucket privé `ressources`), archives par édition. Appliquée le 10/12/2026 par Claude dans claude.ai (contient des REVOKE).

## Règles
- Toujours en français, vouvoiement côté exposant, aucun emoji, aucun tiret long ou moyen dans les textes.
- Jamais « 100 % » : « entièrement sans gluten et sans lactose » seulement pour le Jardin des Saveurs et les food trucks. « Sans lactose », jamais « sans lait ». « Demande d'inscription », jamais « candidature ».
- Jamais de clé `service_role`, de mot de passe ou de donnée d'exposant dans le dépôt (public). Le hook `.githooks/pre-commit` bloque les clés secrètes ; activer avec `git config core.hooksPath .githooks`.
- Avant de livrer un changement de base : `cd tests && npm install && npm test` (PGlite, 335 contrôles, sans droits automatiques comme le projet réel), puis `./scripts/assembler-installation.sh`. Le projet Supabase n'expose pas automatiquement les nouvelles tables : chaque migration donne ses GRANT à `authenticated`, rien à `anon`.

## Connexion à Supabase (depuis le 10/12/2026)
- Projet `flore-exposants`, ref `pgynroiarvigymgteoch`, accessible par le connecteur **claude.ai Supabase** (compte Supabase de Morgan, connexion OAuth). Aucune clé secrète dans le dépôt ni dans la conversation. Ce connecteur voit tout le compte : ne toucher qu'au projet `pgynroiarvigymgteoch`.
- **Toute modification de structure passe par une nouvelle migration** dans `supabase/migrations/`, testée d'abord (`cd tests && npm test`), puis appliquée avec l'outil `apply_migration` du connecteur. Jamais de `execute_sql` pour changer la structure.
- `apply_migration` enregistre la version à l'heure de l'application : relire la version avec `list_migrations`, puis renommer le fichier local pour qu'il porte exactement ce numéro (comme les 5 premières), régénérer `installation.sql`, committer.
- Claude dans claude.ai est aussi connecté à cette base et ne modifie que les **données** (exposants, réponses, messages…), jamais la structure.
- Dans cette session de Claude Code, `apply_migration` est refusé automatiquement dès que Supabase demande une confirmation (DROP, REVOKE…) : préparer le SQL, le faire appliquer par Claude dans claude.ai, puis vérifier ici et renommer le fichier.
- Sur ce projet, une nouvelle fonction est exécutable par PUBLIC (donc anon) par défaut : chaque migration qui crée une fonction appelable doit faire `revoke execute ... from public, anon` puis `grant execute ... to authenticated`. Les fonctions internes vont dans le schéma `prive` (non exposé par l'API).
- Les migrations sans DROP passent par `apply_migration` d'ici ; celles qui demandent une confirmation passent par Claude dans claude.ai.
- Accès des exposants : `acces_ouvert` est **faux par défaut** (décision de Morgan). Créer un exposant prêt à se connecter = `emails_acces` + `acces_ouvert = true`.
- Après une migration : vérifier en anonyme (tout doit être refusé) et, si besoin, avec une session de test (code reçu par Morgan sur contact@, exposants fictifs en `contact+…@flore-festival.fr`, supprimés ensuite).
