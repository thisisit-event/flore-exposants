# FLORE 2027 · Espace exposant

Pour l'espace exposant, lire et suivre CONSIGNES.md (fait foi).

## Repères techniques
- Site statique (HTML, CSS, JavaScript), sans compilation. Servi par GitHub Pages sur https://exposants.flore-festival.fr (fichier `CNAME`).
- `index.html` + `assets/app.js` : l'espace exposant (navigation par `#/section`).
- `admin/index.html` + `assets/admin.js` : l'administration (table `admins`, rôles `admin` et `comite`).
- `assets/api.js` : accès aux données (Supabase) et mode démonstration (`?demo`, données fictives, code 123456).
- `assets/fichiers.js` : réduction des photos, conversion HEIC (heic2any 0.0.4 par CDN), contrôle des 10 Mo.
- `assets/config.js` : URL du projet et clé publique (anon ou publishable) uniquement.
- `supabase/migrations/` : la structure de la base. Les 5 premières (20261209224024 à 20261209224223) sont **déjà appliquées** sur le projet `flore-exposants` (le 9/12/2026, par le connecteur Supabase de claude.ai) : ne jamais les modifier ni les relancer. Toute évolution = nouvelle migration avec un numéro plus récent. `supabase/installation.sql` (généré par `scripts/assembler-installation.sh`) ne sert que pour un projet vide.
- Les exposants n'écrivent que par `espace_lire()`, `espace_enregistrer(section, données)` et `espace_demande(texte)`. Sections : identite, communication, options, produits, logistique, document_ajouter, document_supprimer.

## Règles
- Toujours en français, vouvoiement côté exposant, aucun emoji, aucun tiret long ou moyen dans les textes.
- Jamais « 100 % » : « entièrement sans gluten et sans lactose » seulement pour le Jardin des Saveurs et les food trucks. « Sans lactose », jamais « sans lait ». « Demande d'inscription », jamais « candidature ».
- Jamais de clé `service_role`, de mot de passe ou de donnée d'exposant dans le dépôt (public). Le hook `.githooks/pre-commit` bloque les clés secrètes ; activer avec `git config core.hooksPath .githooks`.
- Avant de livrer un changement de base : `cd tests && npm install && npm test` (PGlite, 88 contrôles, sans droits automatiques comme le projet réel), puis `./scripts/assembler-installation.sh`. Le projet Supabase n'expose pas automatiquement les nouvelles tables : chaque migration donne ses GRANT à `authenticated`, rien à `anon`.
