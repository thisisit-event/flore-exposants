-- FLORE 2027 · Médiathèque (demande de Morgan du 15/12/2026) : les éléments de marque rangés une seule fois dans le
-- Dashboard (onglet Médiathèque, admin complet) et affichés tout seuls dans chaque espace pro qui les vise.
--
--   1. mediatheque : un élément = titre, catégorie (logos, affiche, dossiers, photos, gabarits, charte), lien https
--      (CDN Bunny ou autre) OU fichier du bucket privé « mediatheque », aperçu, description courte, statut
--      pret | a_venir, ordre, espaces visés (exposant, presse, partenaire, club, equipe), crédit photo, version,
--      corbeille (corbeille_le : un élément à la corbeille ne s'affiche plus nulle part, il se restaure).
--      Écriture : admin complet seulement. Lecture directe : admin complet et rubrique presse (le Kit presse du
--      Dashboard s'y appuie). Les espaces ne lisent jamais la table : seulement mediatheque_espace().
--   2. Bucket privé « mediatheque » (chemin elements/<id>/<fichier>) : l'admin dépose ; une personne connectée
--      à un espace ne lit que le fichier d'un élément prêt qui vise son espace (adresse signée côté navigateur).
--   3. mediatheque_espace(p_espace) : les éléments visant cet espace, pour la personne qui y a accès (ou l'admin
--      complet, pour l'aperçu). Un élément « a_venir » est rendu sans lien ni fichier (titre seul : « Bientôt »).
--   4. Reprise : les lignes de presse_kit sont recopiées (presse_kit reste en place, inchangée : l'espace presse
--      la lit encore tant que son écran n'a pas basculé, rien ne casse). Puis les éléments de base : logos SVG
--      couleur, PNG noir et PNG blanc, dossier de présentation ; et, à venir : affiche officielle 2027 HD,
--      dossier de presse, photos HD, gabarits post et story, charte courte.
--
-- Fonctions appelables : security definer, search_path vide, droit vérifié en tête, rien pour anon. < > refusés,
-- liens https seulement. Aucune donnée privée ici (dépôt public) : seulement des adresses déjà publiques.

-- ===========================================================================
-- 1. La table
-- ===========================================================================
create or replace function droits.mediatheque_espaces_liste()
returns text[] language sql immutable set search_path = ''
as $$ select array['exposant', 'presse', 'partenaire', 'club', 'equipe']::text[] $$;

create table public.mediatheque (
  id           uuid primary key default gen_random_uuid(),
  titre        text not null check (char_length(btrim(titre)) between 1 and 120 and titre !~ '[<>]'),
  categorie    text not null check (categorie in ('logos', 'affiche', 'dossiers', 'photos', 'gabarits', 'charte')),
  format       text check (char_length(format) <= 40 and format !~ '[<>]'),
  url          text check (char_length(url) <= 500 and url ~ '^https://[^[:space:]<>"'']{4,}$'),
  fichier      text check (char_length(fichier) <= 300 and fichier ~ '^elements/[0-9a-f-]{36}/[A-Za-z0-9._-]{1,120}$'),
  apercu       text check (char_length(apercu) <= 500 and apercu ~ '^https://[^[:space:]<>"'']{4,}$'),
  description  text check (char_length(description) <= 300 and description !~ '[<>]'),
  statut       text not null default 'a_venir' check (statut in ('pret', 'a_venir')),
  ordre        integer not null default 0,
  public_vise  text[] not null default '{}' check (public_vise <@ droits.mediatheque_espaces_liste()),
  credit       text check (char_length(credit) <= 120 and credit !~ '[<>]'),
  version      integer not null default 1 check (version >= 1),
  corbeille_le timestamptz,
  cree_le      timestamptz not null default now(),
  maj_le       timestamptz not null default now(),
  maj_par      text,
  constraint mediatheque_lien_ou_fichier check (url is null or fichier is null),
  constraint mediatheque_pret_avec_contenu check (statut <> 'pret' or url is not null or fichier is not null)
);
comment on table public.mediatheque is
  'Médiathèque FLORE : éléments de marque (logos, affiche, dossiers, photos, gabarits, charte), écrits par l''admin complet, lus par les espaces via mediatheque_espace().';
create index mediatheque_ordre on public.mediatheque (categorie, ordre, cree_le);

-- Dates, auteur, espaces sans doublon ; la version monte quand le fichier ou le lien change
create or replace function droits.mediatheque_maj()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.maj_le := now();
  new.maj_par := coalesce(public.email_connecte(), 'claude');
  new.public_vise := array(select distinct e from unnest(coalesce(new.public_vise, '{}'::text[])) e order by e);
  if tg_op = 'UPDATE' then
    new.cree_le := old.cree_le;
    if new.url is distinct from old.url or new.fichier is distinct from old.fichier then
      new.version := old.version + 1;
    else
      new.version := old.version;
    end if;
  else
    new.version := 1;
  end if;
  return new;
end;
$$;
create trigger mediatheque_maj before insert or update on public.mediatheque
  for each row execute function droits.mediatheque_maj();

alter table public.mediatheque enable row level security;
create policy mediatheque_lecture on public.mediatheque for select to authenticated
  using ((select public.est_admin_complet()) or (select public.peut('presse', 'lecture')));
create policy mediatheque_ajout on public.mediatheque for insert to authenticated
  with check ((select public.est_admin_complet()));
create policy mediatheque_modif on public.mediatheque for update to authenticated
  using ((select public.est_admin_complet())) with check ((select public.est_admin_complet()));
create policy mediatheque_suppr on public.mediatheque for delete to authenticated
  using ((select public.est_admin_complet()));
revoke all on table public.mediatheque from public, anon, authenticated;
grant select, insert, update, delete on public.mediatheque to authenticated;
grant all on public.mediatheque to service_role;

-- ===========================================================================
-- 2. Qui a accès à quel espace
-- ===========================================================================
create or replace function droits.mediatheque_mon_espace(p_espace text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.email_connecte() is not null and coalesce(case p_espace
    when 'exposant'   then public.mon_exposant_id() is not null
    when 'presse'     then droits.mon_email_presse() is not null
    when 'partenaire' then droits.mon_partenaire_id() is not null
    when 'club'       then droits.mon_club_id() is not null
    when 'equipe'     then droits.mon_benevole_id() is not null
    else false end, false)
$$;

-- Un fichier du bucket est lisible s'il appartient à un élément prêt, hors corbeille, qui vise un espace de la personne
create or replace function droits.mediatheque_fichier_lisible(p_nom text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.mediatheque m
                  where m.fichier = p_nom and m.statut = 'pret' and m.corbeille_le is null
                    and exists (select 1 from unnest(m.public_vise) e where droits.mediatheque_mon_espace(e)))
$$;

-- ===========================================================================
-- 3. Bucket privé « mediatheque »
-- ===========================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('mediatheque', 'mediatheque', false, 52428800,
        array['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'application/zip'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy "flore_mediatheque_lecture" on storage.objects for select to authenticated
  using (bucket_id = 'mediatheque' and ((select public.est_admin_complet()) or droits.mediatheque_fichier_lisible(name)));
create policy "flore_mediatheque_envoi" on storage.objects for insert to authenticated
  with check (bucket_id = 'mediatheque' and (storage.foldername(name))[1] = 'elements' and (select public.est_admin_complet()));
create policy "flore_mediatheque_modif" on storage.objects for update to authenticated
  using (bucket_id = 'mediatheque' and (select public.est_admin_complet()))
  with check (bucket_id = 'mediatheque' and (storage.foldername(name))[1] = 'elements' and (select public.est_admin_complet()));
create policy "flore_mediatheque_suppr" on storage.objects for delete to authenticated
  using (bucket_id = 'mediatheque' and (select public.est_admin_complet()));

-- ===========================================================================
-- 4. Lecture par espace
-- ===========================================================================
create or replace function public.mediatheque_espace(p_espace text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_espace is null or not (p_espace = any (droits.mediatheque_espaces_liste())) then
    raise exception 'Espace inconnu.' using errcode = '22023';
  end if;
  if not (droits.mediatheque_mon_espace(p_espace) or public.est_admin_complet()) then
    raise exception 'Accès refusé.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(case when m.statut = 'pret'
             then jsonb_build_object('id', m.id, 'titre', m.titre, 'categorie', m.categorie, 'statut', m.statut,
                                     'description', m.description, 'format', m.format, 'url', m.url, 'fichier', m.fichier,
                                     'apercu', m.apercu, 'credit', m.credit, 'version', m.version, 'maj_le', m.maj_le)
             else jsonb_build_object('id', m.id, 'titre', m.titre, 'categorie', m.categorie, 'statut', m.statut,
                                     'description', m.description) end
           order by array_position(array['logos', 'affiche', 'dossiers', 'photos', 'gabarits', 'charte'], m.categorie), m.ordre, m.cree_le)
      from public.mediatheque m
     where m.corbeille_le is null and p_espace = any (m.public_vise)), '[]'::jsonb);
end;
$$;

-- ===========================================================================
-- 5. Reprise du kit presse, puis les éléments de base
-- ===========================================================================
insert into public.mediatheque (titre, categorie, format, url, description, statut, ordre, public_vise)
select k.titre,
       case k.categorie when 'logos' then 'logos' when 'photos' then 'photos' else 'dossiers' end,
       k.format, k.url, k.description, 'pret', k.ordre,
       case when not k.visible then '{}'::text[]
            when k.categorie in ('logos', 'dossier') then droits.mediatheque_espaces_liste()
            else array['presse']::text[] end
  from public.presse_kit k;

insert into public.mediatheque (titre, categorie, format, url, apercu, description, statut, ordre, public_vise)
select v.titre, v.categorie, v.format, v.url, v.apercu, v.description, 'pret', v.ordre, droits.mediatheque_espaces_liste()
  from (values
    ('Logo officiel FLORE', 'logos', 'SVG', 'https://enjoylife.b-cdn.net/Flore/FLORE-FESTIVAL-LOGO.svg',
     'https://enjoylife.b-cdn.net/Flore/FLORE-FESTIVAL-LOGO.svg', 'Vectoriel, toutes tailles, fond transparent', 10),
    ('Logo FLORE noir', 'logos', 'PNG', 'https://espace.flore-festival.fr/assets/logo-flore-noir.png',
     'https://espace.flore-festival.fr/assets/logo-flore-noir.png', 'Pour les fonds clairs', 20),
    ('Logo FLORE blanc', 'logos', 'PNG', 'https://espace.flore-festival.fr/assets/logo-flore-blanc.png',
     'https://espace.flore-festival.fr/assets/logo-flore-blanc.png', 'Pour les fonds foncés et les photos', 30)
  ) as v (titre, categorie, format, url, apercu, description, ordre)
 where not exists (select 1 from public.mediatheque m where m.url = v.url);

insert into public.mediatheque (titre, categorie, format, url, apercu, description, statut, ordre, public_vise)
select 'Dossier de présentation', 'dossiers', 'PDF', 'https://flore-festival.fr/dossier/FLORE_2027_Presentation.pdf',
       'https://flore-festival.fr/dossier/pages/page-01.jpg', 'Le festival en quelques pages, toujours à jour', 'pret', 10,
       droits.mediatheque_espaces_liste()
 where not exists (select 1 from public.mediatheque m where m.categorie = 'dossiers' and m.titre ilike 'dossier de pr_sentation%');

insert into public.mediatheque (titre, categorie, description, statut, ordre, public_vise)
select v.titre, v.categorie, v.description, 'a_venir', v.ordre, v.public_vise
  from (values
    ('Affiche officielle 2027', 'affiche', 'En haute définition, à imprimer et à partager', 10, array['exposant', 'presse', 'partenaire', 'club', 'equipe']),
    ('Dossier de presse', 'dossiers', 'Le festival, ses chiffres et ses contacts presse', 20, array['presse', 'partenaire']),
    ('Photos HD', 'photos', 'Ambiance, lieu et équipe, avec leurs crédits', 10, array['presse', 'partenaire', 'club']),
    ('Gabarits post et story', 'gabarits', 'Aux couleurs de FLORE, prêts à publier', 10, array['exposant', 'partenaire', 'club', 'equipe']),
    ('Charte courte', 'charte', 'Couleurs, typographie et usages du logo', 10, array['exposant', 'presse', 'partenaire', 'club', 'equipe'])
  ) as v (titre, categorie, description, ordre, public_vise)
 where not exists (select 1 from public.mediatheque m where m.titre = v.titre);

-- ===========================================================================
-- 6. Droits
-- ===========================================================================
revoke execute on function droits.mediatheque_espaces_liste(), droits.mediatheque_maj(), droits.mediatheque_mon_espace(text),
  droits.mediatheque_fichier_lisible(text), public.mediatheque_espace(text) from public, anon;
revoke execute on function droits.mediatheque_maj() from authenticated;
grant execute on function droits.mediatheque_espaces_liste(), droits.mediatheque_mon_espace(text), droits.mediatheque_fichier_lisible(text),
  public.mediatheque_espace(text) to authenticated;
