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

- `20261221120000_ainterexpo_plan_questions.sql` : espace Ainterexpo. (1) `ainterexpo_plan_cad()` : le compte du site lit le
  plan de masse dessiné depuis le plan maître (copie publiée par l'écran admin dans `outils_docs` implantcad / ainterexpo / plan),
  champs de dessin d'une liste fermée, jamais prix, partenaire ni libellé de stand ; sans elle, Lény voit l'ancienne image du
  11/12. (2) `ainterexpo_plan()` ne renvoie plus l'enseigne (nom de l'exposant) qu'à l'admin complet. (3) Photo jointe à une
  réponse : colonne `questions_site.piece_path`, dossier `questions/<num>/`, fonction `ainterexpo_question_piece` ; le site ne
  supprime plus que dans `articles/` et `questions/`. Deux assertions existantes (base.mjs, bloc 20261213010000) s'adaptent
  seules selon que la migration est appliquée. Bloc : `tests/en-attente/20261221120000_ainterexpo_plan_questions.mjs`.
- `20261221130000_accreditations_exposants_offerts.sql` : accréditations des exposants à place offerte (oui de Morgan du
  21/12 pour la préparer, question 43). (1) `droits.accreditations_voulues` : une place offerte (`facture_ticket = 'offert'`,
  Cocon seulement) donne les mêmes accréditations qu'une place payée ; reste de la fonction identique à la production
  (empreinte vérifiée le 21/12). (2) Le déclencheur `accreditations_exposants` suit aussi `espace` : quitter le Cocon remet
  « offert » à « a_faire » et retire les accréditations. (3) Mise à jour immédiate de la source « exposants ». Aucune place
  offerte en production au 21/12 : rien ne change à l'application tant qu'il n'y en a pas. Bloc :
  `tests/en-attente/20261221130000_accreditations_exposants_offerts.mjs`.
- `20261221140000_espace_comptable_dossiers.sql` : Espace comptable, dossier « Formulaire M0 à valider » (demande de Morgan
  du 21/12 : formulaire modifiable, contacts et historique sur l'espace de Clara). (1) Table `compta_dossiers` : formulaire
  par cadres, valeurs, contacts, échanges, journal, PDF à jour ; lecture par la comptable et l'admin complet, écriture
  directe par l'admin complet seulement. (2) `compta_dossier_enregistrer(code, valeurs)` : seuls les champs du formulaire,
  types et longueurs vérifiés, PDF marqué « à régénérer », validation retirée si un champ change, auteur et nom notés.
  (3) `compta_dossier_valider(code, pour)` : date et auteur ; l'admin complet peut noter « validé par Clara en
  rendez-vous ». (4) Bucket privé `comptable` (PDF, PNG, JPEG, 20 Mo), lecture comptable et admin, dépôt par l'admin dans
  `dossiers/`. Après application : `python3 -I iCloud/FLORE/outils/compta_dossier_m0.py --initialiser` (remplit le dossier
  et régénère le PDF) ; la tâche du Mac `fr.flore.compta-dossiers` refait ensuite le PDF toutes les 2 minutes après une
  modification. Bloc : `tests/en-attente/20261221140000_espace_comptable_dossiers.mjs` (41 vérifications, 3058 OK avec).

## Appliquées (sorties de ce dossier)

- `20261220230000_pack_digital_espace_avant_accord.sql` : appliquée en production le 20/12/2026 sur l'accord de Morgan.
- `20261221090000_espace_comptable_reunion.sql` : appliquée en production le 21/12/2026 sur l'accord de Morgan (Espace comptable, version rendez-vous).
