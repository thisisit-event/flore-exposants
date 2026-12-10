-- FLORE 2027 · QG · BP 2027 : la compta lit le nom et le statut des artistes, sans ouvrir la table artistes
--
-- Le BP 2027 (outil de la rubrique compta) montre, sous l'enveloppe Artistes du budget, le détail de l'onglet Artistes :
-- les coûts comptés de chaque artiste (artistes_couts), regroupés par artiste avec son nom et son statut.
-- artistes_couts est déjà lisible par la compta (règle artistes_couts_lecture : artistes_contrats ou compta, lecture).
-- La table artistes reste fermée à la compta : ses notes et données libres (échéances de paiement, éléments de contrat)
-- ne lui sont pas ouvertes. La compta passe par public.bp_artistes(), qui ne renvoie que id, slug, nom et statut.
--
--   - avec la rubrique compta (lecture ou écriture) : tous les artistes, ces quatre colonnes seulement ;
--   - sans la rubrique compta : aucune ligne (même avec la rubrique artistes, qui lit déjà la table elle-même) ;
--   - anon : aucun droit d'exécution ;
--   - aucune règle ni aucun droit changé sur les tables artistes et artistes_couts.

create or replace function public.bp_artistes()
returns table (id uuid, slug text, nom text, statut text)
language sql
stable
security definer
set search_path = ''
as $$
  select a.id, a.slug, a.nom, a.statut
    from public.artistes a
   where droits.peut('compta', 'lecture')
   order by a.ordre, a.nom
$$;

revoke execute on function public.bp_artistes() from public, anon;
grant execute on function public.bp_artistes() to authenticated;
