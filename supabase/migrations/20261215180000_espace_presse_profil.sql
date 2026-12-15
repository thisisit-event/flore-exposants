-- FLORE 2027 · Espace presse, refonte (demande de Morgan du 15/12/2026 : « l'espace est trop vide »).
--
--   1. presse_profils : le profil du journaliste (identité, fonction, média, téléphone, photo ou logo du média,
--      réseaux, sujets couverts, portée). Une ligne par adresse, créée à la première lecture de l'espace d'après sa
--      dernière demande. Écrit seulement par presse_profil_enregistrer() ; lu par la rubrique presse du Dashboard.
--   2. Photo ou logo : bucket privé « presse », chemin profils/<profil_id>/<fichier> ; le journaliste ne lit et n'écrit
--      que son dossier, la rubrique presse lit tout.
--   3. Communiqués synchronisés : presse_communiques reçoit resume (texte court lu par les journalistes),
--      espace_visible (vrai par défaut : décocher pour le garder hors des espaces) et publie_le (posé par la base au
--      passage à « envoyé »). Un communiqué « envoyé » et visible apparaît tout seul dans chaque espace presse.
--      presse_communiques_vus() note la dernière visite : l'espace marque « Nouveau » ce qui est paru depuis.
--   4. presse_espace_lire() rend en plus : profil, communiqués, artistes et partenaires annoncés publiquement
--      (annonce_publique, rien d'autre : ni montant, ni contrat, ni note).
--   5. presse_espace_demander() reprend l'identité du profil quand il existe.
--
-- Fonctions appelables : security definer, search_path vide, droit vérifié en tête, rien pour anon.
-- Aucune donnée ici (dépôt public). Aucun e-mail n'est envoyé.

-- ===========================================================================
-- 1. Le profil
-- ===========================================================================
create or replace function droits.presse_sujets_liste()
returns text[] language sql immutable set search_path = ''
as $$ select array['gastronomie', 'sante', 'sans_gluten', 'nutrition', 'musique', 'culture', 'lifestyle', 'famille',
                   'economie', 'entrepreneuriat', 'tourisme', 'local', 'environnement', 'evenementiel']::text[] $$;

create table public.presse_profils (
  id                 uuid primary key default gen_random_uuid(),
  email              text not null unique check (char_length(email) <= 300),
  prenom             text check (char_length(prenom) <= 80 and prenom !~ '[<>]'),
  nom                text check (char_length(nom) <= 80 and nom !~ '[<>]'),
  fonction           text check (fonction = any (droits.presse_fonctions_liste())),
  media              text check (char_length(media) <= 120 and media !~ '[<>]'),
  type_media         text check (type_media in ('tele', 'radio', 'presse_ecrite', 'magazine', 'web', 'agence', 'createur')),
  portee             text check (portee in ('local', 'regional', 'national', 'specialise', 'international')),
  telephone          text check (char_length(telephone) <= 30 and telephone ~ '^[0-9+(). -]*$'),
  photo_chemin       text check (char_length(photo_chemin) <= 300 and photo_chemin ~ '^profils/[0-9a-f-]{36}/[A-Za-z0-9._-]{1,80}$'),
  photo_type         text check (photo_type in ('photo', 'logo')),
  site               text check (char_length(site) <= 200 and site ~ '^https://[^[:space:]<>"]{4,}$'),
  instagram          text check (char_length(instagram) <= 200 and instagram ~ '^https://[^[:space:]<>"]{4,}$'),
  linkedin           text check (char_length(linkedin) <= 200 and linkedin ~ '^https://[^[:space:]<>"]{4,}$'),
  autre_reseau       text check (char_length(autre_reseau) <= 200 and autre_reseau ~ '^https://[^[:space:]<>"]{4,}$'),
  sujets             text[] not null default '{}' check (cardinality(sujets) <= 8 and sujets <@ droits.presse_sujets_liste()),
  communiques_vus_le timestamptz,
  cree_le            timestamptz not null default now(),
  maj_le             timestamptz not null default now()
);
comment on table public.presse_profils is
  'Profil d''un journaliste de l''espace presse. Écrit par presse_profil_enregistrer() seulement ; lu par la rubrique presse.';

create or replace function droits.presse_profils_maj()
returns trigger language plpgsql set search_path = ''
as $$ begin new.email := lower(btrim(new.email)); new.maj_le := now(); return new; end; $$;
create trigger presse_profils_maj before insert or update on public.presse_profils
  for each row execute function droits.presse_profils_maj();

alter table public.presse_profils enable row level security;
create policy presse_profils_lecture on public.presse_profils for select to authenticated
  using ((select public.peut('presse', 'lecture')));
revoke all on table public.presse_profils from public, anon, authenticated;
grant select on public.presse_profils to authenticated;
grant all on public.presse_profils to service_role;

-- Le profil du journaliste connecté (espace ouvert et accès validé), pour les règles du stockage
create or replace function droits.mon_presse_profil_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.id from public.presse_profils p where droits.mon_email_presse() is not null and p.email = droits.mon_email_presse()
$$;

-- ===========================================================================
-- 2. Photo ou logo : bucket privé « presse »
-- ===========================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('presse', 'presse', false, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy "flore_presse_lecture" on storage.objects for select to authenticated
  using (bucket_id = 'presse'
         and ((select public.peut('presse', 'lecture'))
              or ((storage.foldername(name))[1] = 'profils' and (storage.foldername(name))[2] = (select droits.mon_presse_profil_id())::text)));
create policy "flore_presse_envoi" on storage.objects for insert to authenticated
  with check (bucket_id = 'presse' and (storage.foldername(name))[1] = 'profils'
              and (storage.foldername(name))[2] = (select droits.mon_presse_profil_id())::text);
create policy "flore_presse_modif" on storage.objects for update to authenticated
  using (bucket_id = 'presse' and (storage.foldername(name))[1] = 'profils'
         and (storage.foldername(name))[2] = (select droits.mon_presse_profil_id())::text)
  with check (bucket_id = 'presse' and (storage.foldername(name))[1] = 'profils'
              and (storage.foldername(name))[2] = (select droits.mon_presse_profil_id())::text);
create policy "flore_presse_suppr" on storage.objects for delete to authenticated
  using (bucket_id = 'presse'
         and ((select public.peut('presse', 'ecriture'))
              or ((storage.foldername(name))[1] = 'profils' and (storage.foldername(name))[2] = (select droits.mon_presse_profil_id())::text)));

-- ===========================================================================
-- 3. Enregistrer son profil
-- ===========================================================================
create or replace function droits.presse_lien(p_t text, p_libelle text)
returns text language plpgsql immutable set search_path = ''
as $$
declare v text := nullif(btrim(coalesce(p_t, '')), '');
begin
  if v is not null and (char_length(v) > 200 or v !~ '^https://[^[:space:]<>"]{4,}$') then
    raise exception '% : une adresse qui commence par https://, 200 caractères au plus.', p_libelle using errcode = '22023';
  end if;
  return v;
end;
$$;

create or replace function public.presse_profil_enregistrer(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_e      text := droits.mon_email_presse();
  v_id     uuid;
  v_prenom text; v_nom text; v_media text; v_tel text; v_photo text;
  v_sujets text[];
begin
  if v_e is null then raise exception 'Accès refusé.' using errcode = '42501'; end if;
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'Données illisibles.' using errcode = '22023'; end if;
  select id into v_id from public.presse_profils where email = v_e;
  if v_id is null then insert into public.presse_profils (email) values (v_e) returning id into v_id; end if;

  v_prenom := droits.texte_court(p ->> 'prenom', 80, 'Prénom');
  v_nom    := droits.texte_court(p ->> 'nom', 80, 'Nom');
  v_media  := droits.texte_court(p ->> 'media', 120, 'Média');
  if v_prenom is null or v_nom is null or v_media is null then
    raise exception 'Prénom, nom et média sont nécessaires.' using errcode = '22023';
  end if;
  v_tel := droits.texte_court(p ->> 'telephone', 30, 'Téléphone');
  if v_tel is not null and v_tel !~ '^[0-9+(). -]+$' then raise exception 'Téléphone : des chiffres seulement.' using errcode = '22023'; end if;
  if nullif(p ->> 'fonction', '') is not null and not ((p ->> 'fonction') = any (droits.presse_fonctions_liste())) then
    raise exception 'Fonction inconnue.' using errcode = '22023';
  end if;
  if nullif(p ->> 'type_media', '') is not null and (p ->> 'type_media') not in ('tele', 'radio', 'presse_ecrite', 'magazine', 'web', 'agence', 'createur') then
    raise exception 'Type de média inconnu.' using errcode = '22023';
  end if;
  if nullif(p ->> 'portee', '') is not null and (p ->> 'portee') not in ('local', 'regional', 'national', 'specialise', 'international') then
    raise exception 'Portée inconnue.' using errcode = '22023';
  end if;
  if p ? 'sujets' and jsonb_typeof(p -> 'sujets') <> 'array' then raise exception 'Sujets illisibles.' using errcode = '22023'; end if;
  v_sujets := array(select distinct s from jsonb_array_elements_text(coalesce(p -> 'sujets', '[]'::jsonb)) s);
  if cardinality(v_sujets) > 8 or not (v_sujets <@ droits.presse_sujets_liste()) then
    raise exception 'Sujets : 8 au plus, dans la liste.' using errcode = '22023';
  end if;
  -- Photo : seulement un fichier déjà déposé dans son propre dossier
  v_photo := nullif(btrim(coalesce(p ->> 'photo_chemin', '')), '');
  if v_photo is not null and (v_photo !~ ('^profils/' || v_id::text || '/[A-Za-z0-9._-]{1,80}$')
                              or not exists (select 1 from storage.objects o where o.bucket_id = 'presse' and o.name = v_photo)) then
    raise exception 'Photo introuvable : déposez-la à nouveau.' using errcode = '22023';
  end if;
  if nullif(p ->> 'photo_type', '') is not null and (p ->> 'photo_type') not in ('photo', 'logo') then
    raise exception 'Image : photo ou logo.' using errcode = '22023';
  end if;

  update public.presse_profils
     set prenom = v_prenom, nom = v_nom, media = v_media, telephone = v_tel,
         fonction = nullif(p ->> 'fonction', ''), type_media = nullif(p ->> 'type_media', ''), portee = nullif(p ->> 'portee', ''),
         photo_chemin = v_photo, photo_type = case when v_photo is null then null else coalesce(nullif(p ->> 'photo_type', ''), 'photo') end,
         site = droits.presse_lien(p ->> 'site', 'Site'), instagram = droits.presse_lien(p ->> 'instagram', 'Instagram'),
         linkedin = droits.presse_lien(p ->> 'linkedin', 'LinkedIn'), autre_reseau = droits.presse_lien(p ->> 'autre_reseau', 'Autre réseau'),
         sujets = v_sujets
   where id = v_id;
  return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;

create or replace function public.presse_communiques_vus()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v_e text := droits.mon_email_presse();
begin
  if v_e is null then raise exception 'Accès refusé.' using errcode = '42501'; end if;
  update public.presse_profils set communiques_vus_le = now() where email = v_e;
  return jsonb_build_object('ok', true);
end;
$$;

-- ===========================================================================
-- 4. Communiqués : résumé, visibilité, date de publication
-- ===========================================================================
alter table public.presse_communiques
  add column resume text check (char_length(resume) <= 600 and resume !~ '[<>]'),
  add column espace_visible boolean not null default true,
  add column publie_le timestamptz;
comment on column public.presse_communiques.resume is 'Résumé lu par les journalistes dans leur espace (600 caractères, sans < ni >).';
comment on column public.presse_communiques.espace_visible is 'Vrai : un communiqué « envoyé » apparaît dans chaque espace presse. Faux : il reste interne.';
comment on column public.presse_communiques.publie_le is 'Posé par la base au passage à « envoyé » (retiré si le communiqué revient en brouillon ou prêt).';

create or replace function droits.presse_communiques_publie()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.statut = 'envoye' then
    -- Déjà envoyé : la date de publication ne bouge plus (une correction du titre ne le refait pas passer « Nouveau »)
    if tg_op = 'UPDATE' and old.statut = 'envoye' then new.publie_le := coalesce(old.publie_le, new.publie_le, now());
    else new.publie_le := coalesce(new.publie_le, now()); end if;
  else
    new.publie_le := null;
  end if;
  return new;
end;
$$;
create trigger presse_communiques_publie before insert or update on public.presse_communiques
  for each row execute function droits.presse_communiques_publie();

-- Reprise : les communiqués déjà envoyés gardent leur date d'envoi
-- (déclencheurs coupés le temps de la reprise : ni journal, ni maj_le pour une colonne technique)
alter table public.presse_communiques disable trigger user;
update public.presse_communiques
   set publie_le = coalesce((envoye_le::timestamp + interval '9 hours') at time zone 'Europe/Paris', cree_le)
 where statut = 'envoye' and publie_le is null;
alter table public.presse_communiques enable trigger user;

-- ===========================================================================
-- 5. L'espace presse lit tout
-- ===========================================================================
create or replace function public.presse_espace_lire()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_e text := droits.mon_email_presse();
  v_d public.presse_demandes;
  v_p public.presse_profils;
begin
  if v_e is null then return null; end if;
  select * into v_d from public.presse_demandes where email = v_e order by cree_le desc limit 1;
  -- Première visite : le profil part de la dernière demande
  insert into public.presse_profils (email, prenom, nom, media, type_media, fonction, telephone)
  values (v_e, left(v_d.prenom, 80), left(v_d.nom, 80), left(v_d.media, 120), v_d.type_media, v_d.fonction,
          case when v_d.telephone ~ '^[0-9+(). -]*$' then v_d.telephone end)
  on conflict (email) do nothing;
  select * into v_p from public.presse_profils where email = v_e;
  update public.espaces_messages set lu_membre_le = now()
   where espace = 'presse' and cible = v_e and auteur = 'flore' and lu_membre_le is null;
  return jsonb_build_object(
    'moi', jsonb_build_object('prenom', coalesce(v_p.prenom, v_d.prenom), 'nom', coalesce(v_p.nom, v_d.nom), 'media', coalesce(v_p.media, v_d.media),
                              'type_media', coalesce(v_p.type_media, v_d.type_media), 'fonction', coalesce(v_p.fonction, v_d.fonction),
                              'depuis', (select min(x.cree_le) from public.presse_demandes x where x.email = v_e)),
    'profil', jsonb_build_object('id', v_p.id, 'email', v_e, 'prenom', v_p.prenom, 'nom', v_p.nom, 'fonction', v_p.fonction, 'media', v_p.media,
                                 'type_media', v_p.type_media, 'portee', v_p.portee, 'telephone', v_p.telephone,
                                 'photo_chemin', v_p.photo_chemin, 'photo_type', v_p.photo_type, 'site', v_p.site, 'instagram', v_p.instagram,
                                 'linkedin', v_p.linkedin, 'autre_reseau', v_p.autre_reseau, 'sujets', to_jsonb(v_p.sujets),
                                 'communiques_vus_le', v_p.communiques_vus_le, 'maj_le', v_p.maj_le),
    'demandes', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'objets', d.objets, 'sujet', d.sujet, 'interview_avec', d.interview_avec,
                                                              'echeance', d.echeance, 'accompagnants', d.accompagnants, 'statut', d.statut,
                                                              'statut_le', d.statut_le, 'cree_le', d.cree_le,
                                                              'places', (select i.places from public.invites i where i.id = d.invite_id))
                                           order by d.cree_le desc)
                            from public.presse_demandes d where d.email = v_e), '[]'::jsonb),
    'kit', coalesce((select jsonb_agg(jsonb_build_object('categorie', k.categorie, 'titre', k.titre, 'description', k.description, 'url', k.url, 'format', k.format)
                                      order by k.ordre, k.cree_le) from public.presse_kit k where k.visible), '[]'::jsonb),
    'communiques', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'titre', c.titre, 'resume', c.resume, 'lien', c.lien,
                                                                 'date', coalesce(c.envoye_le, (c.publie_le at time zone 'Europe/Paris')::date), 'publie_le', c.publie_le)
                                              order by coalesce(c.envoye_le, (c.publie_le at time zone 'Europe/Paris')::date) desc, c.publie_le desc)
                               from (select * from public.presse_communiques x where x.statut = 'envoye' and x.espace_visible
                                      order by x.publie_le desc nulls last limit 40) c), '[]'::jsonb),
    'artistes', coalesce((select jsonb_agg(jsonb_build_object('nom', a.nom, 'slug', a.slug, 'annonce_le', a.annonce_le) order by a.annonce_le nulls last, a.ordre)
                            from public.artistes a where a.annonce_publique and a.statut <> 'annule'), '[]'::jsonb),
    'partenaires', coalesce((select jsonb_agg(jsonb_build_object('nom', p.nom,
                                                                 'logo', case when p.donnees ->> 'logo' ~ '^https://[^[:space:]<>"]{4,}$' and char_length(p.donnees ->> 'logo') <= 500
                                                                              then p.donnees ->> 'logo' end) order by p.ordre, p.nom)
                               from public.partenaires p where p.annonce_publique and p.statut not in ('decline', 'annule')), '[]'::jsonb),
    'messages', droits.espace_fil('presse', v_e));
end;
$$;

-- ===========================================================================
-- 6. Une nouvelle demande reprend l'identité du profil
-- ===========================================================================
create or replace function public.presse_espace_demander(p_objets text[], p_sujet text, p_interview_avec text default null,
                                                         p_echeance date default null, p_accompagnants integer default 0)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_e  text := droits.mon_email_presse();
  v_d  public.presse_demandes;
  v_p  public.presse_profils;
  v_s  text := btrim(coalesce(p_sujet, ''));
begin
  if v_e is null then raise exception 'Accès refusé.' using errcode = '42501'; end if;
  if p_objets is null or cardinality(p_objets) not between 1 and 4 or not (p_objets <@ droits.presse_objets_liste()) then
    raise exception 'Choisissez au moins une demande.' using errcode = '22023';
  end if;
  if char_length(v_s) not between 5 and 2000 or v_s ~ '[<>]' then raise exception 'Votre sujet : 5 à 2 000 caractères, sans < ni >.' using errcode = '22023'; end if;
  if char_length(p_interview_avec) > 300 or p_interview_avec ~ '[<>]' then raise exception 'Interview : 300 caractères au plus.' using errcode = '22023'; end if;
  if coalesce(p_accompagnants, 0) not between 0 and 3 then raise exception 'Accompagnants : 3 au plus.' using errcode = '22023'; end if;
  if p_echeance is not null and (p_echeance < current_date or p_echeance > date '2027-12-31') then
    raise exception 'Échéance : une date à venir.' using errcode = '22023';
  end if;
  if (select count(*) from public.presse_demandes d where d.email = v_e and d.statut = 'nouvelle') >= 5 then
    raise exception 'Cinq demandes attendent déjà notre réponse : écrivez-nous dans les échanges.' using errcode = '22023';
  end if;
  select * into v_d from public.presse_demandes where email = v_e order by cree_le desc limit 1;
  select * into v_p from public.presse_profils where email = v_e;
  perform set_config('flore.presse_portail', 'oui', true);
  perform set_config('flore.qui', v_e, true);
  insert into public.presse_demandes (prenom, nom, email, telephone, media, type_media, fonction, objets, sujet, interview_avec,
                                      echeance, accompagnants, consentement_le, source)
  values (coalesce(nullif(v_p.prenom, ''), v_d.prenom), coalesce(nullif(v_p.nom, ''), v_d.nom), v_e, coalesce(v_p.telephone, v_d.telephone),
          coalesce(nullif(v_p.media, ''), v_d.media), coalesce(v_p.type_media, v_d.type_media), coalesce(v_p.fonction, v_d.fonction),
          array(select distinct o from unnest(p_objets) o), v_s, nullif(btrim(coalesce(p_interview_avec, '')), ''),
          p_echeance, case when 'accreditation' = any (p_objets) then coalesce(p_accompagnants, 0) else 0 end, now(), 'site');
  perform set_config('flore.presse_portail', '', true);
  return jsonb_build_object('ok', true);
end;
$$;

-- ===========================================================================
-- 7. Droits
-- ===========================================================================
revoke execute on function droits.presse_sujets_liste(), droits.presse_profils_maj(), droits.presse_lien(text, text),
  droits.presse_communiques_publie(), droits.mon_presse_profil_id(),
  public.presse_profil_enregistrer(jsonb), public.presse_communiques_vus(),
  public.presse_espace_lire(), public.presse_espace_demander(text[], text, text, date, integer)
  from public, anon;
revoke execute on function droits.presse_profils_maj(), droits.presse_communiques_publie() from authenticated;
grant execute on function droits.presse_sujets_liste(), droits.mon_presse_profil_id(), droits.presse_lien(text, text),
  public.presse_profil_enregistrer(jsonb), public.presse_communiques_vus(),
  public.presse_espace_lire(), public.presse_espace_demander(text[], text, text, date, integer)
  to authenticated;
