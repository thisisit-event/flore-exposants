-- Espace partenaire : le partenaire télécharge vraiment les fichiers partagés avec lui.
--
-- La règle association_fichier_partenaire (20261214160000) cherchait le fichier dans association_docs avec les droits
-- du partenaire connecté. Or le partenaire ne lit aucune ligne de association_docs (lecture réservée à l'équipe) :
-- la recherche ne trouvait rien et le bouton « Télécharger » de son espace était toujours refusé.
--
-- La vérification passe désormais par une fonction security definer qui répond seulement oui ou non : le fichier
-- est-il un document partagé du partenaire de la personne connectée ? Le partenaire ne lit toujours aucune ligne
-- de association_docs, ni aucun autre fichier du bucket. Ni table ni colonne.

create or replace function droits.partenaire_fichier_partage(p_nom text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.association_docs d
     where d.chemin = p_nom and d.partage and d.partenaire_id is not null
       and d.partenaire_id = droits.mon_partenaire_id())
$$;

revoke execute on function droits.partenaire_fichier_partage(text) from public, anon;
grant execute on function droits.partenaire_fichier_partage(text) to authenticated;

drop policy if exists association_fichier_partenaire on storage.objects;
create policy association_fichier_partenaire on storage.objects for select to authenticated
  using (bucket_id = 'association' and droits.partenaire_fichier_partage(name));
