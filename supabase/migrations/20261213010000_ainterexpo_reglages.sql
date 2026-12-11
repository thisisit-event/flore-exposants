-- FLORE 2027 · QG · Espace Ainterexpo : marge réglable, détails d'une option sans toucher au prix,
-- retrait d'une option ajoutée par le site, plan d'exploitation sans libellé de stand partenaire.
--
-- Pourquoi :
--   1. La marge sur les options vendues aux exposants n'est pas encore décidée (Morgan, 11/12/2026) : elle ne doit jamais
--      être écrite en dur dans l'écran. Elle est rangée ici (ainterexpo_reglages, une seule ligne), réglable par l'admin
--      complet seulement ; le compte du site (Ainterexpo) ne la lit jamais. Par défaut, la pratique actuelle : coût + 15 %,
--      arrondi à l'euro supérieur. Ce n'est qu'une proposition : options_catalogue ne change qu'au clic « Je valide ».
--   2. ainterexpo_article_maj ne connaît que « confirmé » ou « pas proposé » : ajouter une photo, le stock, les dimensions
--      ou un commentaire faisait passer le prix pour confirmé. ainterexpo_article_infos enregistre ces détails sans toucher
--      au prix, à l'unité ni au statut.
--   3. Tout ce qu'on crée doit pouvoir se supprimer : ainterexpo_article_retirer permet au site de retirer une option qu'il
--      a lui-même ajoutée (jamais une option de FLORE, jamais une option reliée à l'espace des exposants).
--   4. ainterexpo_plan renvoyait le libellé et l'enseigne des stands partenaires et des activations : ils peuvent porter
--      le nom d'un partenaire pas encore annoncé. Le compte du site n'en a pas besoin (numéro, type, dimensions, kW, eau).
-- Rien n'est envoyé à personne. Les noms internes (ainterexpo_articles…) ne changent pas.

-- ===========================================================================
-- 1. Réglages de l'espace Ainterexpo (admin complet seulement)
-- ===========================================================================
create table public.ainterexpo_reglages (
  id        boolean primary key default true check (id),
  marge_pct numeric(6, 2) not null default 15 check (marge_pct >= 0 and marge_pct <= 500),
  arrondi   text not null default 'euro_superieur' check (arrondi in ('euro_superieur', 'centime')),
  maj_le    timestamptz not null default now(),
  maj_par   text check (char_length(maj_par) <= 200)
);
comment on table public.ainterexpo_reglages is
  'Une seule ligne. Marge proposée sur le coût Ainterexpo pour le prix exposant d''une option (proposition seulement : options_catalogue ne change qu''au clic « Je valide » de l''admin complet). Jamais lue par le compte du site.';
insert into public.ainterexpo_reglages (id) values (true) on conflict (id) do nothing;

create or replace function droits.ainterexpo_reglages_avant()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.maj_le := now();
  new.maj_par := coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude');
  return new;
end;
$$;
create trigger ainterexpo_reglages_avant before update on public.ainterexpo_reglages
  for each row execute function droits.ainterexpo_reglages_avant();
-- Journal commun (public.journal, lu par l'équipe exposants, jamais par le site) : qui a changé la marge, quand
create trigger ainterexpo_reglages_journal after update on public.ainterexpo_reglages
  for each row execute function droits.journal_ligne();

alter table public.ainterexpo_reglages enable row level security;
create policy ainterexpo_reglages_lecture on public.ainterexpo_reglages for select to authenticated
  using ((select public.est_admin_complet()));
create policy ainterexpo_reglages_modif on public.ainterexpo_reglages for update to authenticated
  using ((select public.est_admin_complet())) with check ((select public.est_admin_complet()));
revoke all on public.ainterexpo_reglages from public, anon, authenticated;
grant select, update on public.ainterexpo_reglages to authenticated;
grant all on public.ainterexpo_reglages to service_role;
revoke execute on function droits.ainterexpo_reglages_avant() from public, anon, authenticated;

-- ===========================================================================
-- 2. Détails d'une option (stock, dimensions, commentaire, photo) sans toucher au prix ni au statut
-- ===========================================================================
-- p_photo_path : null = inchangée, '' = retirer la photo.
create or replace function public.ainterexpo_article_infos(
  p_code text, p_stock integer, p_dimensions text, p_commentaire text, p_photo_path text default null)
returns public.ainterexpo_articles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui text := droits.ainterexpo_ecrire();
  v_art public.ainterexpo_articles;
begin
  select * into v_art from public.ainterexpo_articles where code = p_code for update;
  if not found then raise exception 'Option introuvable.'; end if;
  if p_stock is not null and (p_stock < 0 or p_stock > 100000) then
    raise exception 'Stock : un nombre entre 0 et 100 000.';
  end if;
  if char_length(coalesce(p_dimensions, '')) > 200 then raise exception 'Dimensions : 200 caractères au plus.'; end if;
  if char_length(coalesce(p_commentaire, '')) > 2000 then raise exception 'Commentaire : 2 000 caractères au plus.'; end if;
  if p_photo_path is not null and p_photo_path <> '' and not droits.ainterexpo_photo_valide(p_code, p_photo_path) then
    raise exception 'Photo introuvable : envoie-la d''abord.';
  end if;
  perform set_config('flore.qui', v_qui, true);
  update public.ainterexpo_articles
     set stock                  = p_stock,
         dimensions             = nullif(btrim(p_dimensions), ''),
         commentaire_ainterexpo = nullif(btrim(p_commentaire), ''),
         photo_path             = case when p_photo_path is null then photo_path else nullif(p_photo_path, '') end
   where code = p_code
  returning * into v_art;
  return v_art;
end;
$$;

-- ===========================================================================
-- 3. Retirer une option que le site a ajoutée (statut « propose_ainterexpo », non reliée à l'espace des exposants)
-- ===========================================================================
-- La photo éventuelle est retirée du stockage par l'écran avant l'appel (le site a le droit de suppression dans son bucket).
create or replace function public.ainterexpo_article_retirer(p_code text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui text := droits.ainterexpo_ecrire();
  v_art public.ainterexpo_articles;
begin
  select * into v_art from public.ainterexpo_articles where code = p_code for update;
  if not found then raise exception 'Option introuvable.'; end if;
  if v_art.statut <> 'propose_ainterexpo' then
    raise exception 'Tu ne peux retirer qu''une option que tu as ajoutée. Pour les autres : « On ne le propose pas ».';
  end if;
  if v_art.option_code is not null then
    raise exception 'Cette option est déjà proposée aux exposants : demande à FLORE de la retirer.';
  end if;
  perform set_config('flore.qui', v_qui, true);
  delete from public.ainterexpo_articles where code = p_code;
  return true;
end;
$$;

revoke execute on function public.ainterexpo_article_infos(text, integer, text, text, text),
  public.ainterexpo_article_retirer(text) from public, anon;
grant execute on function public.ainterexpo_article_infos(text, integer, text, text, text),
  public.ainterexpo_article_retirer(text) to authenticated;

-- ===========================================================================
-- 4. Plan d'exploitation : ni libellé ni enseigne pour les stands partenaires et les activations
-- ===========================================================================
create or replace function public.ainterexpo_plan()
returns table (num text, hall text, type text, libelle text, largeur numeric, profondeur numeric, surface numeric,
               phase text, eau boolean, kw numeric, x numeric, y numeric, rotation numeric, attribue boolean, enseigne text)
language sql
stable
security definer
set search_path = ''
as $$
  select e.num, e.hall, e.type,
         case when e.type in ('partenaire', 'activation') then null else e.libelle end,
         e.largeur, e.profondeur, e.surface, e.phase, e.eau, e.kw,
         e.x, e.y, e.rotation, (e.statut = 'attribue'),
         case when e.statut = 'attribue' and e.type not in ('partenaire', 'activation') then x.nom_affiche end
    from public.emplacements e
    left join public.exposants x on x.id = e.exposant_id
   where e.statut <> 'retire'
     and public.peut('ainterexpo', 'lecture')
   order by e.hall, e.num
$$;
revoke execute on function public.ainterexpo_plan() from public, anon;
grant execute on function public.ainterexpo_plan() to authenticated;
