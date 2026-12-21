-- Espace Ainterexpo, vue Options en magasin (21/12/2026) : le site corrige le nom et la description d'une option.
--
-- Jusqu'ici le site ne pouvait qu'ajouter une précision (commentaire_ainterexpo) : le nom et la description restaient ceux
-- de FLORE. Cette fonction lui permet de les corriger depuis la fiche de l'option, avec l'aperçu de la carte.
-- Même garde que les autres fonctions ainterexpo_* : droits.ainterexpo_ecrire() (rubrique ainterexpo en écriture),
-- chaque champ modifié est journalisé (ainterexpo_journal) et marqué « modifié par Ainterexpo » pour l'admin.
-- Ne touche ni au prix, ni au statut, ni à l'option exposant liée : rien ne change pour les exposants.
-- Sans cette fonction, l'écran garde le nom et la description en lecture pour le site (il la détecte à l'exécution).

create or replace function public.ainterexpo_article_texte(p_code text, p_libelle text, p_description text)
returns public.ainterexpo_articles
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_qui text := droits.ainterexpo_ecrire();
  v_art public.ainterexpo_articles;
begin
  if char_length(btrim(coalesce(p_libelle, ''))) = 0 then raise exception 'Indique le nom de l''option.'; end if;
  if char_length(btrim(p_libelle)) > 200 then raise exception 'Nom : 200 caractères au plus.'; end if;
  if char_length(coalesce(p_description, '')) > 2000 then raise exception 'Description : 2 000 caractères au plus.'; end if;
  select * into v_art from public.ainterexpo_articles where code = p_code for update;
  if not found then raise exception 'Option introuvable.'; end if;
  perform set_config('flore.qui', v_qui, true);
  update public.ainterexpo_articles
     set libelle = btrim(p_libelle), description = nullif(btrim(p_description), '')
   where code = p_code
  returning * into v_art;
  return v_art;
end;
$$;

revoke execute on function public.ainterexpo_article_texte(text, text, text) from public, anon;
grant execute on function public.ainterexpo_article_texte(text, text, text) to authenticated;
