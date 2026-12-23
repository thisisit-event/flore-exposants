# Migrations en attente

Migrations prêtes et testées, mais pas encore appliquées en production : elles attendent l'accord explicite de Morgan.

Elles sont rangées ici et pas dans `supabase/migrations/`, parce que `supabase db push` applique tout ce qui se trouve dans
`migrations/` : une autre session qui pousse sa propre migration appliquerait aussi celles-ci sans accord.

Leur bloc de tests est rangé à part (`tests/en-attente/`), pour la même raison : la suite `npm test` ne lit que
`supabase/migrations/` et `tests/blocs/`.

## Sur l'accord de Morgan, pour une migration

1. Vérifier que son horodatage est plus récent que la dernière migration appliquée (`ls supabase/migrations | tail -1`) ;
   sinon la renommer (fichier SQL et bloc de tests, même horodatage), car `db push` refuse une migration plus ancienne.
2. La déplacer dans `supabase/migrations/` et son bloc dans `tests/blocs/`.
3. Lancer toute la suite : `cd tests && npm test`, 0 échec.
4. `supabase db push --remote --yes`, puis `scripts/verifier-anon.sql` sur la production.
5. Committer le déplacement avec la date d'application dans le message.

## En attente

- `20261221180000_ainterexpo_article_texte.sql` (bloc `tests/en-attente/20261221180000_ainterexpo_article_texte.mjs`) : le site (Lény) corrige le nom et la description d'une option depuis sa fiche, dans l'onglet Options refait en magasin. Fonction `ainterexpo_article_texte` seulement : ni table ni colonne, ni prix ni statut ni option exposant touchés, chaque champ journalisé. Sans elle, l'écran garde nom et description en lecture pour le site. Suite avec elle : 3 134 OK, 0 échec.
- `20261221170000_chiffrage_partenaires.sql` (bloc `tests/en-attente/20261221170000_chiffrage_partenaires.mjs`) : chiffrage des espaces et activations partenaires. Tables `chiffrage_prix` (catalogue des prix : fournisseur, source, lien, date, nature devis, grille, public ou estimé, relié si besoin à une option Ainterexpo), `chiffrages` (un chiffrage par partenaire et par version, espace du plan, coefficient par défaut, statut, hypothèses montrées à la marque, notes internes) et `chiffrage_lignes` (quantité, règle de calcul depuis le plan, coût unitaire, coefficient ou prix imposé, options) ; vue `chiffrage_totaux` (coût, prix proposé, marge, part encore estimée) ; fonctions `chiffrage_actualiser` (reprend les prix du catalogue et des Options Ainterexpo dans les lignes non figées) et `chiffrage_dupliquer`. Lecture : rubrique partenaires sans cible ; écriture : partenaires en écriture ; validation (et « envoyé ») : admin complet seul, la base note qui et quand ; un chiffrage validé est gelé (lignes, coefficient, hypothèses, actualisation) : on le repasse en brouillon ou on le duplique ; suppression d'un chiffrage : admin complet. La marque ne voit rien. Aucun prix ni nom dans le fichier. Sans elle, l'onglet Chiffrage de la fiche partenaire affiche « en attente ». Suite avec elle (sans la 20261221180000) : 3 179 OK, 0 échec, verifier-anon sans ligne. Après application : charger le premier chiffrage préparé (script local, hors dépôt).

- Attention : la 20261221190000 est appliquée depuis le 21/12 à 15 h. Avant d'appliquer ces deux-là, les renommer avec un horodatage plus récent (étape 1), fichier SQL et bloc de tests.
- Les deux ensemble (20261221170000 puis 20261221180000, blocs de tests des deux) : 3 194 OK, 0 échec, verifier-anon sans ligne (21/12 au soir). À appliquer ensemble.


## Appliquées (sorties de ce dossier)

- `20261223120000_donnees_publiques.sql` : appliquée en production le 23/12/2026 sur l'accord de Morgan (onglet « Les chiffres » des espaces exposant, partenaire et presse ; suite 3 146 OK, 0 échec ; simulation : elle seule ; verifier-anon : aucune ligne).
- `20261221190000_espace_partenaire_telechargement.sql` : appliquée en production le 21/12/2026 vers 15 h sur l'accord de Morgan (correction du téléchargement des fichiers partagés dans l'espace partenaire ; suite 3 129 OK, 0 échec ; dry-run : celle-ci seule ; verifier-anon : aucune ligne ; partenaire de test vérifié en base : ses deux fichiers partagés seulement).
- `20261220230000_pack_digital_espace_avant_accord.sql` : appliquée en production le 20/12/2026 sur l'accord de Morgan.
- `20261221090000_espace_comptable_reunion.sql` : appliquée en production le 21/12/2026 sur l'accord de Morgan (Espace comptable, version rendez-vous).
- `20261221120000_ainterexpo_plan_questions.sql`, `20261221130000_accreditations_exposants_offerts.sql` et `20261221140000_espace_comptable_dossiers.sql` : appliquées ensemble en production le 21/12/2026 sur l'accord de Morgan (suite 3 119 OK, 0 échec ; dry-run : ces trois seules ; verifier-anon : aucune ligne ; dossier M0 initialisé).
