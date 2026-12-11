-- FLORE 2027 · QG · Espace Ainterexpo : l'onglet s'appelle « Options » (décision de Morgan du 11/12/2026).
-- On y veut le prix de tout ce que le site propose, du branchement électrique au chariot élévateur au quart d'heure.
--
--   Unité « heure » en plus (agents de sécurité, personnel), à côté de pièce, ml, m², forfait, jour, quart d'heure.
--   Catégories « manutention » (chariot élévateur, nacelle) et « personnel » (agents, SSIAP, nettoyage).
--   ainterexpo_articles.option_part : part d'un article du site dans l'option vendue à l'exposant
--     (le bloc électrique 4 kVA partagé en quatre donne l'option « 1 kW » : 0,25). Le coût exposant proposé
--     vaut cout_ht × option_part ; seul l'admin complet le règle (écriture directe réservée), jamais le site.
--   Messages : « options » au lieu de « boutique ».
-- Les noms internes (tables ainterexpo_articles…) ne changent pas.

alter table public.ainterexpo_articles drop constraint if exists ainterexpo_articles_unite_check;
alter table public.ainterexpo_articles add constraint ainterexpo_articles_unite_check
  check (unite in ('piece', 'ml', 'm2', 'forfait', 'jour', 'heure', 'quart_heure'));

alter table public.ainterexpo_articles drop constraint if exists ainterexpo_articles_categorie_check;
alter table public.ainterexpo_articles add constraint ainterexpo_articles_categorie_check
  check (categorie in ('electricite', 'eau', 'froid', 'structure', 'sol_lumiere', 'mobilier', 'services', 'cuisson',
                       'manutention', 'personnel'));

alter table public.ainterexpo_articles
  add column if not exists option_part numeric(8, 4) not null default 1
  check (option_part > 0 and option_part <= 1000);
comment on column public.ainterexpo_articles.option_part is
  'Part de cet article dans l''option exposant liée (option_code) : coût exposant proposé = cout_ht × option_part. Ex. bloc 4 kVA partagé en quatre : 0,25. Réglé par l''admin complet.';

-- Corriger une option. Tous les champs sont envoyés (l'écran renvoie les valeurs affichées).
-- p_statut : « confirme » (prix vérifié) ou « pas_propose » ; une option ajoutée par le site garde son statut.
-- p_photo_path : null = inchangée, '' = retirer la photo.
create or replace function public.ainterexpo_article_maj(
  p_code text, p_cout_ht numeric, p_unite text, p_stock integer, p_dimensions text, p_commentaire text,
  p_statut text, p_photo_path text default null)
returns public.ainterexpo_articles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui text := droits.ainterexpo_ecrire();
  v_art public.ainterexpo_articles;
  v_statut text;
begin
  select * into v_art from public.ainterexpo_articles where code = p_code for update;
  if not found then raise exception 'Option introuvable.'; end if;
  if p_statut not in ('confirme', 'pas_propose') then
    raise exception 'Statut refusé : « Je confirme », « Enregistrer » ou « On ne le propose pas ».';
  end if;
  if p_statut = 'confirme' and p_cout_ht is null then
    raise exception 'Indique le prix HT avant de le confirmer.';
  end if;
  if p_unite not in ('piece', 'ml', 'm2', 'forfait', 'jour', 'heure', 'quart_heure') then
    raise exception 'Unité inconnue.';
  end if;
  if p_photo_path is not null and p_photo_path <> '' and not droits.ainterexpo_photo_valide(p_code, p_photo_path) then
    raise exception 'Photo introuvable : envoie-la d''abord.';
  end if;
  v_statut := case when v_art.statut = 'propose_ainterexpo' and p_statut = 'confirme' then 'propose_ainterexpo' else p_statut end;
  perform set_config('flore.qui', v_qui, true);
  update public.ainterexpo_articles
     set cout_ht                = p_cout_ht,
         unite                  = p_unite,
         stock                  = p_stock,
         dimensions             = nullif(btrim(p_dimensions), ''),
         commentaire_ainterexpo = nullif(btrim(p_commentaire), ''),
         statut                 = v_statut,
         photo_path             = case when p_photo_path is null then photo_path else nullif(p_photo_path, '') end
   where code = p_code
  returning * into v_art;
  return v_art;
end;
$$;

-- Ajouter une option que la liste n'avait pas (statut « propose_ainterexpo »)
create or replace function public.ainterexpo_article_ajouter(
  p_categorie text, p_libelle text, p_cout_ht numeric, p_unite text, p_stock integer default null,
  p_dimensions text default null, p_commentaire text default null, p_description text default null)
returns public.ainterexpo_articles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui  text := droits.ainterexpo_ecrire();
  v_base text;
  v_code text;
  v_n    integer := 1;
  v_art  public.ainterexpo_articles;
begin
  if (select count(*) from public.ainterexpo_articles) >= 400 then
    raise exception 'La liste compte déjà 400 options.';
  end if;
  if char_length(btrim(coalesce(p_libelle, ''))) = 0 then raise exception 'Indique le nom de l''option.'; end if;
  if coalesce(p_unite, 'piece') not in ('piece', 'ml', 'm2', 'forfait', 'jour', 'heure', 'quart_heure') then
    raise exception 'Unité inconnue.';
  end if;
  v_base := 'ax_' || left(trim(both '_' from regexp_replace(lower(translate(btrim(p_libelle),
              'àâäáãçéèêëíìîïñóòôöõúùûüýÿœæ', 'aaaaaceeeeiiiinooooouuuuyyoa')), '[^a-z0-9]+', '_', 'g')), 40);
  if v_base = 'ax_' then v_base := 'ax_option'; end if;
  v_code := v_base;
  while exists (select 1 from public.ainterexpo_articles where code = v_code) loop
    v_n := v_n + 1; v_code := v_base || '_' || v_n;
  end loop;
  perform set_config('flore.qui', v_qui, true);
  insert into public.ainterexpo_articles (code, categorie, libelle, description, unite, cout_ht, stock, dimensions,
                                          commentaire_ainterexpo, statut, ordre)
  values (v_code, p_categorie, btrim(p_libelle), nullif(btrim(p_description), ''), coalesce(p_unite, 'piece'),
          p_cout_ht, p_stock, nullif(btrim(p_dimensions), ''), nullif(btrim(p_commentaire), ''), 'propose_ainterexpo', 1000)
  returning * into v_art;
  return v_art;
end;
$$;

revoke execute on function public.ainterexpo_article_maj(text, numeric, text, integer, text, text, text, text) from public, anon;
grant execute on function public.ainterexpo_article_maj(text, numeric, text, integer, text, text, text, text) to authenticated;
revoke execute on function public.ainterexpo_article_ajouter(text, text, numeric, text, integer, text, text, text) from public, anon;
grant execute on function public.ainterexpo_article_ajouter(text, text, numeric, text, integer, text, text, text) to authenticated;
