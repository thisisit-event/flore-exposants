-- FLORE 2027 · QG · Espace Ainterexpo : boutique d'options, questions, plan d'exploitation
-- Le gestionnaire du site d'accueil (Ainterexpo) se connecte au QG par code e-mail et voit trois onglets seulement :
-- Boutique (les vrais coûts des options du site), Questions (nos questions sur le site), Plan (exploitation).
-- Il corrige lui-même ; tout arrive en direct chez l'admin, rien n'est recopié à la main.
--
--   rubrique « ainterexpo »        seule rubrique de ce compte : aucun exposant, aucune compta, aucun prix de revente
--   ainterexpo_articles            la grille du site (coût HT, unité, stock, photo, statut) ; option_code relie
--                                  un article à options_catalogue, sans jamais exposer le prix exposant
--   questions_site                 nos questions sur le site, ses réponses (une par question)
--   validations_exploitation       « OK exploitation » ou « Problème » sur un emplacement, un hall ou une zone
--   ainterexpo_journal             chaque modification, champ par champ (table, ligne, champ, avant, après, par, le)
--   ainterexpo_plan()              le plan sans données exposant : numéro, hall, type, phase, eau, kW, géométrie,
--                                  nom d'enseigne si l'emplacement est attribué ; jamais contact, e-mail ni montant
--   bucket privé « ainterexpo »    photos des articles (articles/<code>/<fichier>)
--
-- Le compte du site écrit SEULEMENT par les fonctions ainterexpo_article_maj, ainterexpo_article_ajouter,
-- ainterexpo_question_repondre et ainterexpo_valider (security definer), qui ne touchent que ses champs.
-- Elles n'écrivent jamais option_code, ce_qu_on_sait, source ni vu_par_morgan_le, et aucun prix exposant :
-- options_catalogue ne change que par l'admin (clic « Je valide » dans le QG).
-- Les tables sont créées vides : elles se remplissent dans la base, jamais dans ce dépôt public.
-- Personne n'a accès à rien tant que Morgan ne l'a pas ajouté dans l'onglet Accès ; ajouter quelqu'un n'envoie rien.

-- ===========================================================================
-- 1. La rubrique (14 rubriques)
-- ===========================================================================
alter table public.acces drop constraint if exists acces_rubrique_check;
alter table public.acces add constraint acces_rubrique_check
  check (rubrique in ('tableau', 'exposants', 'plan', 'partenaires', 'activations', 'artistes', 'artistes_contrats',
                      'artistes_logistique', 'technique', 'equipes', 'invitations', 'compta', 'association', 'ainterexpo'));

alter table public.outils drop constraint if exists outils_rubrique_check;
alter table public.outils add constraint outils_rubrique_check
  check (rubrique in ('tableau', 'exposants', 'plan', 'partenaires', 'activations', 'artistes', 'artistes_contrats',
                      'artistes_logistique', 'technique', 'equipes', 'invitations', 'compta', 'association', 'ainterexpo'));

create or replace function droits.mes_acces()
returns table (rubrique text, cible text, niveau text)
language sql
stable
security definer
set search_path = ''
as $$
  select r.rubrique, null::text, 'ecriture'::text
    from unnest(array['tableau', 'exposants', 'plan', 'partenaires', 'activations', 'artistes',
                      'artistes_contrats', 'artistes_logistique', 'technique', 'equipes', 'invitations',
                      'compta', 'association', 'ainterexpo']) as r(rubrique)
   where public.est_admin_complet()
  union all
  select a.rubrique, a.cible, a.niveau
    from public.acces a
    join public.membres m on m.email = a.email
   where m.email = public.email_connecte()
     and m.actif
     and not public.est_admin_complet()
$$;

-- ===========================================================================
-- 2. Tables
-- ===========================================================================
create table public.ainterexpo_articles (
  code                   text primary key check (code ~ '^[a-z0-9_]{2,60}$'),
  categorie              text not null check (categorie in ('electricite', 'eau', 'froid', 'structure', 'sol_lumiere',
                                                            'mobilier', 'services', 'cuisson')),
  libelle                text not null check (char_length(btrim(libelle)) between 1 and 200),
  description            text check (char_length(description) <= 2000),
  unite                  text not null default 'piece' check (unite in ('piece', 'ml', 'm2', 'forfait', 'jour', 'quart_heure')),
  cout_ht                numeric(10, 2) check (cout_ht is null or (cout_ht >= 0 and cout_ht <= 100000)),
  stock                  integer check (stock is null or (stock >= 0 and stock <= 100000)),
  dimensions             text check (char_length(dimensions) <= 200),
  photo_path             text check (char_length(photo_path) <= 300),
  statut                 text not null default 'a_chiffrer'
                         check (statut in ('a_chiffrer', 'a_confirmer', 'confirme', 'propose_ainterexpo', 'pas_propose')),
  ce_qu_on_sait          text check (char_length(ce_qu_on_sait) <= 2000),
  source                 text check (char_length(source) <= 500),
  commentaire_ainterexpo text check (char_length(commentaire_ainterexpo) <= 2000),
  option_code            text references public.options_catalogue (code) on update cascade on delete set null,
  ordre                  integer not null default 0,
  cree_le                timestamptz not null default now(),
  maj_le                 timestamptz not null default now(),
  maj_par                text check (char_length(maj_par) <= 200),
  vu_par_morgan_le       timestamptz
);
create index ainterexpo_articles_categorie on public.ainterexpo_articles (categorie, ordre);

create table public.questions_site (
  num              integer primary key check (num between 1 and 10000),
  theme            text not null check (char_length(btrim(theme)) between 1 and 80),
  question         text not null check (char_length(btrim(question)) between 1 and 2000),
  ce_qu_on_sait    text check (char_length(ce_qu_on_sait) <= 2000),
  source           text check (char_length(source) <= 500),
  reponse          text check (reponse in ('ok', 'corrige', 'repond', 'pas_propose', 'ne_sait_pas')),
  "precision"      text check (char_length("precision") <= 4000),
  repondu_le       timestamptz,
  repondu_par      text check (char_length(repondu_par) <= 200),
  vu_par_morgan_le timestamptz,
  ordre            integer not null default 0,
  cree_le          timestamptz not null default now(),
  maj_le           timestamptz not null default now()
);
create index questions_site_theme on public.questions_site (theme, ordre, num);

create table public.validations_exploitation (
  id          uuid primary key default gen_random_uuid(),
  cible_type  text not null check (cible_type in ('emplacement', 'hall', 'zone')),
  cible       text not null check (char_length(btrim(cible)) between 1 and 60),
  statut      text not null check (statut in ('ok', 'probleme')),
  commentaire text check (char_length(commentaire) <= 2000),
  par         text check (char_length(par) <= 200),
  le          timestamptz not null default now(),
  traite_le   timestamptz,
  traite_par  text check (char_length(traite_par) <= 200),
  unique (cible_type, cible),
  check (statut = 'ok' or char_length(btrim(coalesce(commentaire, ''))) > 0)
);

create table public.ainterexpo_journal (
  id        bigint generated always as identity primary key,
  table_nom text not null,
  ligne     text not null,
  champ     text not null,
  avant     text,
  apres     text,
  par       text,
  le        timestamptz not null default now()
);
create index ainterexpo_journal_le on public.ainterexpo_journal (le desc);

-- ===========================================================================
-- 3. Horodatage et journal
-- ===========================================================================
-- maj_le et maj_par suivent chaque vraie modification ; marquer « Vu » (vu_par_morgan_le) ne compte pas comme une modification
create or replace function droits.ainterexpo_avant()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui text := coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude');
begin
  if tg_op = 'UPDATE' then
    if (to_jsonb(new) - 'vu_par_morgan_le' - 'maj_le' - 'maj_par') = (to_jsonb(old) - 'vu_par_morgan_le' - 'maj_le' - 'maj_par') then
      new.maj_le := old.maj_le;
      if tg_table_name = 'ainterexpo_articles' then new.maj_par := old.maj_par; end if;
      return new;
    end if;
  end if;
  new.maj_le := now();
  if tg_table_name = 'ainterexpo_articles' then new.maj_par := v_qui; end if;
  return new;
end;
$$;

create trigger ainterexpo_articles_avant before insert or update on public.ainterexpo_articles
  for each row execute function droits.ainterexpo_avant();
create trigger questions_site_avant before insert or update on public.questions_site
  for each row execute function droits.ainterexpo_avant();

-- Une ligne de journal par champ modifié (avant, après) ; l'ajout et la suppression en une ligne
create or replace function droits.ainterexpo_journaliser()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui   text := coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude');
  v_ligne text;
  v_new   jsonb := case when tg_op = 'DELETE' then null else to_jsonb(new) end;
  v_old   jsonb := case when tg_op = 'INSERT' then null else to_jsonb(old) end;
begin
  v_ligne := coalesce(v_new, v_old) ->> (case tg_table_name
                                            when 'ainterexpo_articles' then 'code'
                                            when 'questions_site' then 'num'
                                            else 'id' end);
  if tg_table_name = 'validations_exploitation' then
    v_ligne := (coalesce(v_new, v_old) ->> 'cible_type') || ' ' || (coalesce(v_new, v_old) ->> 'cible');
  end if;
  if tg_op = 'INSERT' then
    insert into public.ainterexpo_journal (table_nom, ligne, champ, avant, apres, par)
    values (tg_table_name, v_ligne, '(ajout)', null,
            coalesce(v_new ->> 'libelle', v_new ->> 'question', v_new ->> 'statut'), v_qui);
  elsif tg_op = 'DELETE' then
    insert into public.ainterexpo_journal (table_nom, ligne, champ, avant, apres, par)
    values (tg_table_name, v_ligne, '(suppression)', v_old::text, null, v_qui);
  else
    insert into public.ainterexpo_journal (table_nom, ligne, champ, avant, apres, par)
    select tg_table_name, v_ligne, n.cle, v_old ->> n.cle, v_new ->> n.cle, v_qui
      from jsonb_each(v_new) as n(cle, valeur)
     where n.cle not in ('maj_le', 'maj_par', 'vu_par_morgan_le', 'le', 'par')
       and (v_old -> n.cle) is distinct from n.valeur;
  end if;
  return null;
end;
$$;

create trigger ainterexpo_articles_journal after insert or update or delete on public.ainterexpo_articles
  for each row execute function droits.ainterexpo_journaliser();
create trigger questions_site_journal after insert or update or delete on public.questions_site
  for each row execute function droits.ainterexpo_journaliser();
create trigger validations_exploitation_journal after insert or update or delete on public.validations_exploitation
  for each row execute function droits.ainterexpo_journaliser();

-- ===========================================================================
-- 4. Règles d'accès : lecture pour la rubrique, écriture directe pour l'admin complet seulement
-- ===========================================================================
alter table public.ainterexpo_articles enable row level security;
alter table public.questions_site enable row level security;
alter table public.validations_exploitation enable row level security;
alter table public.ainterexpo_journal enable row level security;

create policy ainterexpo_articles_lecture on public.ainterexpo_articles for select to authenticated
  using ((select public.peut('ainterexpo', 'lecture')));
create policy ainterexpo_articles_ajout on public.ainterexpo_articles for insert to authenticated
  with check ((select public.est_admin_complet()));
create policy ainterexpo_articles_modif on public.ainterexpo_articles for update to authenticated
  using ((select public.est_admin_complet())) with check ((select public.est_admin_complet()));
create policy ainterexpo_articles_suppr on public.ainterexpo_articles for delete to authenticated
  using ((select public.est_admin_complet()));

create policy questions_site_lecture on public.questions_site for select to authenticated
  using ((select public.peut('ainterexpo', 'lecture')));
create policy questions_site_ajout on public.questions_site for insert to authenticated
  with check ((select public.est_admin_complet()));
create policy questions_site_modif on public.questions_site for update to authenticated
  using ((select public.est_admin_complet())) with check ((select public.est_admin_complet()));
create policy questions_site_suppr on public.questions_site for delete to authenticated
  using ((select public.est_admin_complet()));

-- Les validations : lues par la rubrique et par le plan (l'admin les voit sur les emplacements)
create policy validations_exploitation_lecture on public.validations_exploitation for select to authenticated
  using ((select public.peut('ainterexpo', 'lecture')) or (select public.peut('plan', 'lecture')));
create policy validations_exploitation_modif on public.validations_exploitation for update to authenticated
  using ((select public.est_admin_complet())) with check ((select public.est_admin_complet()));
create policy validations_exploitation_suppr on public.validations_exploitation for delete to authenticated
  using ((select public.est_admin_complet()));

create policy ainterexpo_journal_lecture on public.ainterexpo_journal for select to authenticated
  using ((select public.peut('ainterexpo', 'lecture')));

grant select, insert, update, delete on public.ainterexpo_articles, public.questions_site to authenticated;
grant select, update, delete on public.validations_exploitation to authenticated;
grant select on public.ainterexpo_journal to authenticated;
grant all on public.ainterexpo_articles, public.questions_site, public.validations_exploitation,
             public.ainterexpo_journal to service_role;

-- ===========================================================================
-- 5. Fonctions d'écriture du compte du site (ses champs seulement)
-- ===========================================================================
create or replace function droits.ainterexpo_ecrire()
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.peut('ainterexpo', 'ecriture') then
    raise exception 'Accès refusé.' using errcode = '42501';
  end if;
  return coalesce(public.email_connecte(), 'claude');
end;
$$;

-- Une photo d'article : dans le bucket ainterexpo, sous articles/<code>/, et réellement envoyée
create or replace function droits.ainterexpo_photo_valide(p_code text, p_chemin text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_chemin like 'articles/' || p_code || '/%'
     and p_chemin !~ '\.\.'
     and exists (select 1 from storage.objects o where o.bucket_id = 'ainterexpo' and o.name = p_chemin);
$$;

-- Corriger un article. Tous les champs sont envoyés (l'écran renvoie les valeurs affichées).
-- p_statut : « confirme » (prix vérifié) ou « pas_propose » ; un article ajouté par le site garde son statut bleu.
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
  if not found then raise exception 'Article introuvable.'; end if;
  if p_statut not in ('confirme', 'pas_propose') then
    raise exception 'Statut refusé : « Prix OK », « Enregistrer » ou « On ne le propose pas ».';
  end if;
  if p_statut = 'confirme' and p_cout_ht is null then
    raise exception 'Indiquez le prix HT avant de le confirmer.';
  end if;
  if p_unite not in ('piece', 'ml', 'm2', 'forfait', 'jour', 'quart_heure') then
    raise exception 'Unité inconnue.';
  end if;
  if p_photo_path is not null and p_photo_path <> '' and not droits.ainterexpo_photo_valide(p_code, p_photo_path) then
    raise exception 'Photo introuvable : envoyez-la d''abord.';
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

-- Ajouter un article que la grille n'avait pas (statut « propose_ainterexpo », bleu)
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
    raise exception 'La boutique compte déjà 400 articles.';
  end if;
  if char_length(btrim(coalesce(p_libelle, ''))) = 0 then raise exception 'Indiquez le nom de l''article.'; end if;
  v_base := 'ax_' || left(trim(both '_' from regexp_replace(lower(translate(btrim(p_libelle),
              'àâäáãçéèêëíìîïñóòôöõúùûüýÿœæ', 'aaaaaceeeeiiiinooooouuuuyyoa')), '[^a-z0-9]+', '_', 'g')), 40);
  if v_base = 'ax_' then v_base := 'ax_article'; end if;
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

-- Répondre à une question ; p_reponse null retire la réponse (annuler)
create or replace function public.ainterexpo_question_repondre(p_num integer, p_reponse text, p_precision text default null)
returns public.questions_site
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui text := droits.ainterexpo_ecrire();
  v_q   public.questions_site;
begin
  if p_reponse is not null and p_reponse not in ('ok', 'corrige', 'repond', 'pas_propose', 'ne_sait_pas') then
    raise exception 'Réponse inconnue.';
  end if;
  if p_reponse in ('corrige', 'repond') and char_length(btrim(coalesce(p_precision, ''))) = 0 then
    raise exception 'Écrivez votre réponse dans le champ.';
  end if;
  perform set_config('flore.qui', v_qui, true);
  update public.questions_site
     set reponse     = p_reponse,
         "precision" = case when p_reponse is null then null else nullif(btrim(p_precision), '') end,
         repondu_le  = case when p_reponse is null then null else now() end,
         repondu_par = case when p_reponse is null then null else v_qui end
   where num = p_num
  returning * into v_q;
  if not found then raise exception 'Question introuvable.'; end if;
  return v_q;
end;
$$;

-- « OK exploitation » ou « Problème » (commentaire obligatoire) sur un emplacement, un hall ou une zone ;
-- p_statut null retire la validation (annuler). Une nouvelle validation rouvre un problème déjà traité.
create or replace function public.ainterexpo_valider(p_cible_type text, p_cible text, p_statut text, p_commentaire text default null)
returns public.validations_exploitation
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui text := droits.ainterexpo_ecrire();
  v_v   public.validations_exploitation;
  v_c   text := btrim(coalesce(p_cible, ''));
begin
  if p_cible_type = 'emplacement' then
    if not exists (select 1 from public.emplacements e where e.num = v_c and e.statut <> 'retire') then
      raise exception 'Emplacement introuvable.';
    end if;
  elsif p_cible_type = 'hall' then
    if not exists (select 1 from public.emplacements e where e.hall = v_c) then raise exception 'Hall introuvable.'; end if;
  elsif p_cible_type = 'zone' then
    if not exists (select 1 from public.zones z where z.code = v_c) then raise exception 'Zone introuvable.'; end if;
  else
    raise exception 'Cible inconnue.';
  end if;
  perform set_config('flore.qui', v_qui, true);
  if p_statut is null then
    delete from public.validations_exploitation where cible_type = p_cible_type and cible = v_c;
    return null;
  end if;
  if p_statut not in ('ok', 'probleme') then raise exception 'Statut inconnu.'; end if;
  if p_statut = 'probleme' and char_length(btrim(coalesce(p_commentaire, ''))) = 0 then
    raise exception 'Décrivez le problème en quelques mots.';
  end if;
  insert into public.validations_exploitation (cible_type, cible, statut, commentaire, par, le)
  values (p_cible_type, v_c, p_statut, nullif(btrim(p_commentaire), ''), v_qui, now())
  on conflict (cible_type, cible) do update
    set statut = excluded.statut, commentaire = excluded.commentaire, par = excluded.par, le = now(),
        traite_le = null, traite_par = null
  returning * into v_v;
  return v_v;
end;
$$;

-- Le plan d'exploitation : jamais de contact, d'e-mail, de téléphone, de note interne ni de montant
create or replace function public.ainterexpo_plan()
returns table (num text, hall text, type text, libelle text, largeur numeric, profondeur numeric, surface numeric,
               phase text, eau boolean, kw numeric, x numeric, y numeric, rotation numeric, attribue boolean, enseigne text)
language sql
stable
security definer
set search_path = ''
as $$
  select e.num, e.hall, e.type, e.libelle, e.largeur, e.profondeur, e.surface, e.phase, e.eau, e.kw,
         e.x, e.y, e.rotation, (e.statut = 'attribue'),
         case when e.statut = 'attribue' then x.nom_affiche end
    from public.emplacements e
    left join public.exposants x on x.id = e.exposant_id
   where e.statut <> 'retire'
     and public.peut('ainterexpo', 'lecture')
   order by e.hall, e.num
$$;

-- Les zones du plan (géométrie et libellé seulement)
create or replace function public.ainterexpo_zones()
returns table (code text, libelle text, couleur text, geometrie jsonb)
language sql
stable
security definer
set search_path = ''
as $$
  select z.code, z.libelle, z.couleur, z.geometrie
    from public.zones z
   where public.peut('ainterexpo', 'lecture')
   order by z.ordre, z.code
$$;

revoke execute on function droits.ainterexpo_avant(), droits.ainterexpo_journaliser(), droits.ainterexpo_ecrire(),
  droits.ainterexpo_photo_valide(text, text) from public, anon, authenticated;
revoke execute on function public.ainterexpo_article_maj(text, numeric, text, integer, text, text, text, text),
  public.ainterexpo_article_ajouter(text, text, numeric, text, integer, text, text, text),
  public.ainterexpo_question_repondre(integer, text, text),
  public.ainterexpo_valider(text, text, text, text),
  public.ainterexpo_plan(), public.ainterexpo_zones() from public, anon;
grant execute on function public.ainterexpo_article_maj(text, numeric, text, integer, text, text, text, text),
  public.ainterexpo_article_ajouter(text, text, numeric, text, integer, text, text, text),
  public.ainterexpo_question_repondre(integer, text, text),
  public.ainterexpo_valider(text, text, text, text),
  public.ainterexpo_plan(), public.ainterexpo_zones() to authenticated;

-- ===========================================================================
-- 6. Photos des articles : bucket privé « ainterexpo », dossier articles/<code>/
-- ===========================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ainterexpo', 'ainterexpo', false, 5242880, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update
  set public             = false,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy "flore_ainterexpo_lecture"
  on storage.objects for select to authenticated
  using (bucket_id = 'ainterexpo' and (select public.peut('ainterexpo', 'lecture')));
create policy "flore_ainterexpo_envoi"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'ainterexpo'
              and (storage.foldername(name))[1] = 'articles'
              and exists (select 1 from public.ainterexpo_articles a where a.code = (storage.foldername(name))[2])
              and (select public.peut('ainterexpo', 'ecriture')));
create policy "flore_ainterexpo_modif"
  on storage.objects for update to authenticated
  using (bucket_id = 'ainterexpo' and (select public.peut('ainterexpo', 'ecriture')))
  with check (bucket_id = 'ainterexpo'
              and (storage.foldername(name))[1] = 'articles'
              and exists (select 1 from public.ainterexpo_articles a where a.code = (storage.foldername(name))[2])
              and (select public.peut('ainterexpo', 'ecriture')));
create policy "flore_ainterexpo_suppr"
  on storage.objects for delete to authenticated
  using (bucket_id = 'ainterexpo' and (select public.peut('ainterexpo', 'ecriture')));

-- ===========================================================================
-- 7. Temps réel : chaque correction arrive en direct chez l'admin
-- ===========================================================================
alter publication supabase_realtime add table public.ainterexpo_articles, public.questions_site,
  public.validations_exploitation, public.ainterexpo_journal;
