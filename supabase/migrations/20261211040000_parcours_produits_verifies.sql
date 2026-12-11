-- Parcours exposant en 5 temps (11/12/2026) : repère « produits vérifiés » et produits dans la fiche publique.
-- 1. Le comité marque les produits vérifiés (date et auteur) ; toute vraie modification des produits efface ce repère.
-- 2. La fiche publique (instantané publié sur le site) contient les produits : mentions, composition, allergènes, prix.
--    Les photos d'étiquettes restent privées (preuves pour le comité).

alter table public.exposants
  add column if not exists produits_verifies_le timestamptz,
  add column if not exists produits_verifies_par text check (char_length(produits_verifies_par) <= 200);

-- Auteur du repère : toujours la personne connectée, jamais une valeur envoyée
create or replace function prive.produits_verifies_auteur()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.produits_verifies_le is distinct from old.produits_verifies_le then
    new.produits_verifies_par := case when new.produits_verifies_le is null then null
                                      else coalesce(public.email_connecte(), 'claude') end;
  else
    new.produits_verifies_par := old.produits_verifies_par;
  end if;
  return new;
end;
$$;
revoke execute on function prive.produits_verifies_auteur() from public, anon, authenticated;
drop trigger if exists exposants_produits_verifies on public.exposants;
create trigger exposants_produits_verifies before update on public.exposants
  for each row execute function prive.produits_verifies_auteur();

-- Une vraie modification des produits (pas un simple réenregistrement à l'identique) efface le repère
create or replace function prive.produits_a_reverifier()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.exposants
     set produits_verifies_le = null
   where id = coalesce(new.exposant_id, old.exposant_id)
     and produits_verifies_le is not null;
  return null;
end;
$$;
revoke execute on function prive.produits_a_reverifier() from public, anon, authenticated;
drop trigger if exists produits_reverifier_ajout on public.produits;
drop trigger if exists produits_reverifier_modif on public.produits;
create trigger produits_reverifier_ajout after insert or delete on public.produits
  for each row execute function prive.produits_a_reverifier();
create trigger produits_reverifier_modif after update on public.produits
  for each row
  when (row(old.nom, old.sans_gluten, old.sans_lactose, old.vegan, old.source, old.allergenes, old.frais, old.composition,
            old.prix_public, old.format_mini, old.ingredients, old.emballe, old.etiquettes)
        is distinct from
        row(new.nom, new.sans_gluten, new.sans_lactose, new.vegan, new.source, new.allergenes, new.frais, new.composition,
            new.prix_public, new.format_mini, new.ingredients, new.emballe, new.etiquettes))
  execute function prive.produits_a_reverifier();

-- Fiche publique : les produits en plus de la communication
create or replace function prive.contenu_public(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
           'slug', e.slug, 'nom', e.nom_affiche, 'espace', e.espace, 'ville', e.ville,
           'texte_court', e.texte_court, 'texte_long', e.texte_long,
           'instagram', e.instagram, 'facebook', e.facebook, 'tiktok', e.tiktok, 'site', e.site,
           'telephone', e.contact_public_tel, 'email', e.contact_public_email,
           'emplacement', e.numero_emplacement,
           -- Visuels seulement avec l'autorisation de l'exposant ; identifiants de documents (fichiers privés)
           'visuels', case when e.autorisation_visuels then (
              select coalesce(jsonb_agg(jsonb_build_object('type', d.type, 'document', d.id) order by d.type, d.cree_le, d.id), '[]'::jsonb)
                from public.documents d
               where d.exposant_id = e.id and d.type in ('logo', 'photo') and d.etat <> 'a_refaire')
             else '[]'::jsonb end,
           'produits', (
              select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
                       'nom', x.nom, 'sans_gluten', x.sans_gluten, 'sans_lactose', x.sans_lactose, 'vegan', x.vegan,
                       'emballe', x.emballe, 'composition', case when x.emballe then null else x.composition end,
                       'allergenes', to_jsonb(x.allergenes), 'prix_public', x.prix_public, 'format_mini', x.format_mini))
                     order by x.ordre, x.cree_le), '[]'::jsonb)
                from public.produits x where x.exposant_id = e.id))
    from public.exposants e
   where e.id = p_id
$$;
revoke execute on function prive.contenu_public(uuid) from public, anon, authenticated;
