-- FLORE 2027 · QG · Espace Ainterexpo : deux quantités qui se parlent (demande de Morgan du 11/12/2026, 18h).
--
--   1. La quantité disponible (ainterexpo_articles.stock) est celle d'Ainterexpo : seul le site la remplit.
--      Morgan (admin complet) ne peut plus la changer, même en écrivant directement dans la table.
--   2. Réserve FLORE (reserve_flore) : ce que le festival garde pour lui (bars, régie, accueil…). Réglée par l'admin complet.
--   3. Ce qui reste pour les exposants : stock du site − réserve FLORE − quantités demandées dans les dossiers.
--      Une option exposant peut s'appuyer sur plusieurs articles du site (paravents de 2, 2,5, 3 et 4 m) et sur une part
--      d'article (bloc 4 kVA partagé en quatre : 0,25). Capacité de l'option = somme des floor((stock − réserve) / part).
--      Tant qu'une quantité du site manque, la capacité est inconnue : rien n'est bloqué.
--   4. Côté exposant : une demande qui dépasse ce qui reste est refusée par la base (message clair, avec le reste).
--      L'équipe FLORE (admin) peut dépasser en connaissance de cause : le reste s'affiche alors en négatif.
--   Les dossiers refusés ou désistés et les fiches de test ne comptent pas.
-- Rien n'est envoyé à personne.

-- ===========================================================================
-- 1. Réserve FLORE
-- ===========================================================================
alter table public.ainterexpo_articles
  add column if not exists reserve_flore integer not null default 0
  check (reserve_flore >= 0 and reserve_flore <= 100000);
comment on column public.ainterexpo_articles.reserve_flore is
  'Quantité gardée par FLORE pour son propre usage, déduite de ce qui reste pour les exposants. Réglée par l''admin complet.';

-- ===========================================================================
-- 2. La quantité du site n'appartient qu'au site
-- ===========================================================================
create or replace function droits.ainterexpo_stock_garde()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.stock is distinct from old.stock and public.est_admin_complet() then
    raise exception 'La quantité disponible est celle d''Ainterexpo : seul le site peut la modifier.' using errcode = '42501';
  end if;
  if new.reserve_flore is distinct from old.reserve_flore
     and coalesce(public.email_connecte(), '') <> '' and not public.est_admin_complet() then
    raise exception 'La réserve FLORE se règle par l''équipe FLORE.' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists ainterexpo_stock_garde on public.ainterexpo_articles;
create trigger ainterexpo_stock_garde before update on public.ainterexpo_articles
  for each row execute function droits.ainterexpo_stock_garde();
revoke execute on function droits.ainterexpo_stock_garde() from public, anon, authenticated;

-- Régler la réserve FLORE d'un article (admin complet seulement)
create or replace function public.ainterexpo_reserve_maj(p_code text, p_reserve integer)
returns public.ainterexpo_articles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_art public.ainterexpo_articles;
begin
  if not public.est_admin_complet() then raise exception 'Accès refusé.' using errcode = '42501'; end if;
  if p_reserve is null or p_reserve < 0 or p_reserve > 100000 then
    raise exception 'Réserve FLORE : un nombre entre 0 et 100 000.';
  end if;
  perform set_config('flore.qui', coalesce(public.email_connecte(), 'claude'), true);
  update public.ainterexpo_articles set reserve_flore = p_reserve where code = p_code returning * into v_art;
  if not found then raise exception 'Option introuvable.'; end if;
  return v_art;
end;
$$;
revoke execute on function public.ainterexpo_reserve_maj(text, integer) from public, anon;
grant execute on function public.ainterexpo_reserve_maj(text, integer) to authenticated;

-- ===========================================================================
-- 3. Calculs (fonctions internes, lues par les fonctions publiques ci-dessous)
-- ===========================================================================
-- Quantité demandée d'une option par les exposants qui comptent (un exposant peut être exclu : celui qu'on enregistre)
create or replace function droits.option_demande(p_option text, p_sauf uuid default null)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(o.quantite), 0)::integer
    from public.exposant_options o
    join public.exposants e on e.id = o.exposant_id
   where o.option_code = p_option
     and (p_sauf is null or o.exposant_id <> p_sauf)
     and e.etape not in ('refuse', 'desiste')
     and coalesce(e.fiche_test, false) = false;
$$;

-- Capacité d'une option pour les exposants : null tant qu'un article relié n'a pas de quantité du site
create or replace function droits.option_capacite(p_option text)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select case when count(*) = 0 or bool_or(a.stock is null) then null
              else sum(floor(greatest(a.stock - a.reserve_flore, 0) / a.option_part))::integer end
    from public.ainterexpo_articles a
   where a.option_code = p_option and a.statut <> 'pas_propose';
$$;
revoke execute on function droits.option_demande(text, uuid), droits.option_capacite(text) from public, anon, authenticated;

-- ===========================================================================
-- 4. Lecture : par article (QG, onglet Options) et par option (espace exposant)
-- ===========================================================================
-- Le site voit les totaux (jamais un nom d'exposant ni un prix exposant). L'équipe FLORE aussi.
create or replace function public.ainterexpo_quantites()
returns table (code text, stock integer, reserve_flore integer, option_code text, option_part numeric,
               articles_lies integer, demande integer, capacite integer, reste integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (public.peut('ainterexpo', 'lecture') or public.est_admin()) then
    raise exception 'Accès refusé.' using errcode = '42501';
  end if;
  return query
    select a.code, a.stock, a.reserve_flore, a.option_code, a.option_part,
           (select count(*)::integer from public.ainterexpo_articles b where b.option_code = a.option_code and b.statut <> 'pas_propose'),
           case when a.option_code is null then 0 else droits.option_demande(a.option_code) end,
           case when a.option_code is null then (case when a.stock is null then null else greatest(a.stock - a.reserve_flore, 0) end)
                else droits.option_capacite(a.option_code) end,
           case when a.option_code is null then (case when a.stock is null then null else a.stock - a.reserve_flore end)
                else droits.option_capacite(a.option_code) - droits.option_demande(a.option_code) end
      from public.ainterexpo_articles a;
end;
$$;
revoke execute on function public.ainterexpo_quantites() from public, anon;
grant execute on function public.ainterexpo_quantites() to authenticated;

-- Pour l'exposant connecté : combien il peut encore prendre de chaque option (null = pas de limite connue).
-- Ses propres quantités sont rendues disponibles (il peut garder ou réduire ce qu'il a déjà).
create or replace function public.options_restantes()
returns table (option_code text, reste integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_moi uuid := public.mon_exposant_id();
begin
  if v_moi is null and not public.est_admin() then
    raise exception 'Accès refusé.' using errcode = '42501';
  end if;
  return query
    select c.code,
           case when droits.option_capacite(c.code) is null then null
                else greatest(droits.option_capacite(c.code) - droits.option_demande(c.code, v_moi), 0) end
      from public.options_catalogue c
     where c.actif;
end;
$$;
revoke execute on function public.options_restantes() from public, anon;
grant execute on function public.options_restantes() to authenticated;

-- ===========================================================================
-- 5. Garde-fou : une demande d'exposant ne dépasse jamais ce qui reste
-- ===========================================================================
create or replace function droits.exposant_option_dispo()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cap   integer;
  v_autre integer;
  v_lib   text;
begin
  -- L'équipe FLORE peut dépasser en connaissance de cause (le reste s'affiche en négatif dans le QG)
  if public.est_admin() or coalesce(public.email_connecte(), '') = '' then return new; end if;
  if tg_op = 'UPDATE' and new.quantite <= old.quantite and new.option_code = old.option_code then return new; end if;
  -- Une demande à la fois par option : deux exposants ne prennent pas la dernière table en même temps
  select libelle into v_lib from public.options_catalogue where code = new.option_code for update;
  v_cap := droits.option_capacite(new.option_code);
  if v_cap is null then return new; end if;
  v_autre := droits.option_demande(new.option_code, new.exposant_id);
  if v_autre + new.quantite > v_cap then
    raise exception '%', case when v_cap - v_autre <= 0
      then format('« %s » n''est plus disponible. Écrivez-nous si vous en avez besoin.', v_lib)
      else format('« %s » : il n''en reste que %s.', v_lib, v_cap - v_autre) end
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;
drop trigger if exists exposant_option_dispo on public.exposant_options;
create trigger exposant_option_dispo before insert or update on public.exposant_options
  for each row execute function droits.exposant_option_dispo();
revoke execute on function droits.exposant_option_dispo() from public, anon, authenticated;
