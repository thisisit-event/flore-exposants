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

- `20261220230000_pack_digital_espace_avant_accord.sql` : l'espace d'une marque Pack Digital peut s'ouvrir avant l'accord
  (fiche piste, facturation et fiche de la marque) ; accepter et lien de paiement restent des décisions distinctes.
  Bloc : `tests/en-attente/20261220230000_pack_digital_espace_avant_accord.mjs`.
