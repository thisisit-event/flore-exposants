-- FLORE 2027 · Espace exposant · Signature électronique simple des documents FLORE
-- L'exposant lit, accepte et signe (au doigt ou à la souris) les documents que FLORE lui soumet : CGV, règlement,
-- charte alimentaire, engagements. Le Dashboard (onglet Exposants) voit qui a signé quoi, quand, et quelle version.
--
-- 1. documents_a_signer : les documents gérés par FLORE (texte en markdown ou PDF du bucket « signatures »).
--    Écriture : admin complet ou écriture sur toute la rubrique exposants. Lecture : l'équipe exposants (lecture),
--    et chaque exposant connecté, seulement pour les documents actifs. Un document vide ne peut pas être activé.
--    La base calcule l'empreinte SHA-256 du texte (pour un PDF : celle du fichier, calculée à l'envoi).
-- 2. documents_a_signer_versions : chaque version publiée, gardée telle quelle. Modifier le texte d'une version déjà
--    signée crée la version suivante (à signer de nouveau) ; tant que personne ne l'a signée, elle est corrigée sur place.
--    Une version signée ne change plus et ne se supprime plus (un document signé ne se supprime donc pas : on le désactive).
-- 3. signatures : une ligne par exposant, document et version. Inaltérable : aucune modification par personne ;
--    suppression par l'admin complet seulement. L'exposant ne voit que les siennes, l'équipe exposants toutes.
--    Écriture uniquement par espace_signer() (SECURITY DEFINER), qui vérifie la version et l'empreinte lues,
--    la case « J'ai lu et j'accepte » et l'image de la signature déposée dans le dossier de l'exposant.
--    Signer reste possible après la date de fiche figée : une signature n'est pas une modification de la fiche.
-- 4. Bucket privé « signatures » : documents/<id du document>/<fichier>.pdf (équipe en écriture) et
--    exposants/<id de l'exposant>/<fichier>.png (l'image de chaque signature, déposée par l'exposant, jamais remplacée).
-- 5. anon : rien. Aucune donnée réelle : deux documents vides et inactifs, à rédiger puis activer dans le Dashboard.

-- ===========================================================================
-- 1. Tables
-- ===========================================================================
create table public.documents_a_signer (
  id             uuid primary key default gen_random_uuid(),
  code           text not null unique check (code ~ '^[a-z0-9_]{2,40}$'),
  titre          text not null check (char_length(titre) between 2 and 200),
  version        integer not null default 1 check (version >= 1),
  contenu        text check (char_length(contenu) <= 200000),             -- markdown (ou null si le document est un PDF)
  pdf_chemin     text check (pdf_chemin ~ '^documents/[0-9a-f-]{36}/[A-Za-z0-9._-]{1,160}\.pdf$'),
  pdf_empreinte  text check (pdf_empreinte ~ '^[0-9a-f]{64}$'),           -- SHA-256 du fichier PDF, calculée à l'envoi
  empreinte      text check (empreinte ~ '^[0-9a-f]{64}$'),               -- SHA-256 de ce qui est signé (calculée par la base)
  obligatoire    boolean not null default true,
  actif          boolean not null default false,
  ordre          integer not null default 0,
  publie_le      timestamptz,                                              -- date de la version en cours
  cree_le        timestamptz not null default now(),
  maj_le         timestamptz not null default now(),
  maj_par        text,
  constraint documents_a_signer_une_source check (contenu is null or pdf_chemin is null),
  constraint documents_a_signer_actif_rempli check (not actif or empreinte is not null)
);
comment on table public.documents_a_signer is
  'Documents que FLORE fait signer aux exposants (CGV, règlement, charte, engagements). Modifier le texte d''une version signée crée la version suivante.';

create table public.documents_a_signer_versions (
  document_id  uuid not null references public.documents_a_signer (id) on delete cascade,
  version      integer not null check (version >= 1),
  titre        text not null,
  contenu      text,
  pdf_chemin   text,
  empreinte    text check (empreinte ~ '^[0-9a-f]{64}$'),
  publie_le    timestamptz not null default now(),
  publie_par   text,
  primary key (document_id, version)
);
comment on table public.documents_a_signer_versions is
  'Chaque version d''un document à signer, gardée telle quelle : une version signée ne change plus.';

create table public.signatures (
  id                  uuid primary key default gen_random_uuid(),
  exposant_id         uuid not null references public.exposants (id) on delete cascade,
  document_id         uuid not null,
  version             integer not null,
  titre               text not null,                                       -- titre du document au moment de la signature
  signe_le            timestamptz not null default now(),
  signataire_nom      text not null check (char_length(signataire_nom) between 2 and 160),
  signataire_fonction text check (char_length(signataire_fonction) <= 160),
  email               text not null check (char_length(email) <= 320),    -- adresse du compte connecté qui a signé
  signature_chemin    text not null check (signature_chemin ~ '^exposants/[0-9a-f-]{36}/[A-Za-z0-9._-]{1,160}\.png$'),
  empreinte           text not null check (empreinte ~ '^[0-9a-f]{64}$'),
  user_agent          text check (char_length(user_agent) <= 500),
  constraint signatures_version_fk foreign key (document_id, version)
    references public.documents_a_signer_versions (document_id, version) on delete restrict,
  constraint signatures_une_par_version unique (exposant_id, document_id, version)
);
create index signatures_document on public.signatures (document_id, version);
comment on table public.signatures is
  'Signatures électroniques simples des exposants. Inaltérables : aucune modification ; suppression par l''admin complet seulement.';

-- ===========================================================================
-- 2. Documents : normalisation, empreinte, versions
-- ===========================================================================
create or replace function prive.documents_a_signer_avant()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.code := lower(btrim(coalesce(new.code, '')));
  new.titre := btrim(coalesce(new.titre, ''));
  -- Texte : fins de ligne unifiées, blancs retirés aux deux bouts (l'empreinte porte sur ce texte exact)
  new.contenu := nullif(regexp_replace(replace(coalesce(new.contenu, ''), E'\r\n', E'\n'), '^\s+|\s+$', '', 'g'), '');
  new.pdf_chemin := nullif(btrim(coalesce(new.pdf_chemin, '')), '');
  if new.pdf_chemin is null then
    new.pdf_empreinte := null;
  else
    new.pdf_empreinte := lower(btrim(coalesce(new.pdf_empreinte, '')));
    if new.pdf_empreinte !~ '^[0-9a-f]{64}$' then
      raise exception 'Empreinte du PDF manquante : envoyez de nouveau le fichier.' using errcode = '22023';
    end if;
    if new.pdf_chemin not like 'documents/' || new.id::text || '/%' then
      raise exception 'Le PDF doit être rangé dans le dossier de ce document.' using errcode = '22023';
    end if;
  end if;
  new.empreinte := case
    when new.pdf_chemin is not null then new.pdf_empreinte
    when new.contenu is not null then encode(sha256(convert_to(new.contenu, 'UTF8')), 'hex')
  end;

  if tg_op = 'INSERT' then
    new.version := 1;
    new.publie_le := now();
    new.cree_le := now();
  else
    if new.id <> old.id then raise exception 'Un document ne change pas d''identifiant.'; end if;
    new.cree_le := old.cree_le;
    new.version := old.version;                       -- jamais fixée à la main
    new.publie_le := old.publie_le;
    if new.empreinte is distinct from old.empreinte then
      -- Texte changé : nouvelle version si l'actuelle a déjà été signée, sinon correction sur place
      if exists (select 1 from public.signatures s where s.document_id = old.id and s.version = old.version) then
        new.version := old.version + 1;
      end if;
      new.publie_le := now();
    end if;
  end if;
  new.maj_le := now();
  new.maj_par := coalesce(public.email_connecte(), 'claude');
  return new;
end;
$$;

-- Recopie de la version en cours ; une version signée n'est jamais réécrite (son titre d'origine reste)
create or replace function prive.documents_a_signer_version()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.documents_a_signer_versions as v (document_id, version, titre, contenu, pdf_chemin, empreinte, publie_le, publie_par)
  values (new.id, new.version, new.titre, new.contenu, new.pdf_chemin, new.empreinte, coalesce(new.publie_le, now()), new.maj_par)
  on conflict (document_id, version) do update
    set titre = excluded.titre, contenu = excluded.contenu, pdf_chemin = excluded.pdf_chemin,
        empreinte = excluded.empreinte, publie_le = excluded.publie_le, publie_par = excluded.publie_par
    where not exists (select 1 from public.signatures s where s.document_id = v.document_id and s.version = v.version)
      and (v.titre, v.contenu, v.pdf_chemin, v.empreinte) is distinct from (excluded.titre, excluded.contenu, excluded.pdf_chemin, excluded.empreinte);
  return null;
end;
$$;

-- Une version signée ne change plus et ne se supprime plus
create or replace function prive.documents_a_signer_versions_garde()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.signatures s where s.document_id = old.document_id and s.version = old.version) then
    if tg_op = 'DELETE' then
      raise exception 'Ce document a été signé : il ne se supprime pas. Désactivez-le pour qu''il ne soit plus proposé.' using errcode = '42501';
    end if;
    raise exception 'Cette version a été signée : elle ne change plus.' using errcode = '42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

-- Journal : quel document, quelle version, quels champs ; jamais le texte
create or replace function prive.documents_a_signer_journal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ligne  jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  v_champs jsonb;
begin
  if tg_op = 'UPDATE' then
    select coalesce(jsonb_agg(n.cle order by n.cle), '[]'::jsonb) into v_champs
      from jsonb_each(to_jsonb(new)) as n(cle, valeur)
     where n.cle not in ('maj_le', 'maj_par') and (to_jsonb(old) -> n.cle) is distinct from n.valeur;
    if v_champs = '[]'::jsonb then return null; end if;
  end if;
  insert into public.journal (exposant_id, qui, action, section, details)
  values (null, coalesce(public.email_connecte(), 'claude'),
          case tg_op when 'INSERT' then 'ajout' when 'UPDATE' then 'modification' else 'suppression' end,
          'documents_a_signer',
          jsonb_strip_nulls(jsonb_build_object('id', v_ligne -> 'id', 'code', v_ligne -> 'code',
                                               'version', v_ligne -> 'version', 'champs', v_champs)));
  return null;
end;
$$;

create trigger documents_a_signer_avant before insert or update on public.documents_a_signer
  for each row execute function prive.documents_a_signer_avant();
create trigger documents_a_signer_version after insert or update on public.documents_a_signer
  for each row execute function prive.documents_a_signer_version();
create trigger documents_a_signer_journal after insert or update or delete on public.documents_a_signer
  for each row execute function prive.documents_a_signer_journal();
create trigger documents_a_signer_versions_garde before update or delete on public.documents_a_signer_versions
  for each row execute function prive.documents_a_signer_versions_garde();

-- ===========================================================================
-- 3. Signatures inaltérables
-- ===========================================================================
create or replace function prive.signatures_inalterables()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    raise exception 'Une signature est inaltérable : elle ne se modifie pas.' using errcode = '42501';
  end if;
  -- Suppression : l'admin complet seulement (y compris par la suppression d'un exposant, réservée à l'admin complet).
  -- Claude en SQL direct (sans rôle d'API) garde la main pour réparer.
  if coalesce(current_setting('role', true), 'none') in ('authenticated', 'anon') then
    if not public.est_admin_complet() then
      raise exception 'Une signature est inaltérable : seul un admin complet peut la retirer.' using errcode = '42501';
    end if;
  end if;
  insert into public.journal (exposant_id, qui, action, section, details)
  values (old.exposant_id, coalesce(public.email_connecte(), 'claude'), 'suppression', 'signatures',
          jsonb_build_object('id', old.id, 'document_id', old.document_id, 'version', old.version, 'signe_le', old.signe_le));
  return old;
end;
$$;

create trigger signatures_inalterables before update or delete on public.signatures
  for each row execute function prive.signatures_inalterables();

-- ===========================================================================
-- 4. Signer (exposant connecté)
-- ===========================================================================
create or replace function public.espace_signer(
  p_document_id      uuid,
  p_version          integer,
  p_empreinte        text,
  p_nom              text,
  p_fonction         text,
  p_signature_chemin text,
  p_accepte          boolean,
  p_user_agent       text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_exp   uuid := public.mon_exposant_id();
  v_doc   public.documents_a_signer%rowtype;
  v_nom   text := btrim(coalesce(p_nom, ''));
  v_fonct text := nullif(btrim(coalesce(p_fonction, '')), '');
  v_ua    text;
  v_sig   public.signatures%rowtype;
begin
  if v_exp is null then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  if p_accepte is distinct from true then
    raise exception 'Cochez « J''ai lu et j''accepte » avant de signer.' using errcode = '22023';
  end if;
  -- Verrou partagé : le document ne change pas pendant la signature
  select * into v_doc from public.documents_a_signer d where d.id = p_document_id and d.actif for share;
  if not found then
    raise exception 'Ce document n''est plus à signer.' using errcode = '22023';
  end if;
  if p_version is distinct from v_doc.version or lower(coalesce(p_empreinte, '')) is distinct from v_doc.empreinte then
    raise exception 'Ce document vient d''être mis à jour : relisez la nouvelle version avant de signer.' using errcode = '22023';
  end if;
  if char_length(v_nom) not between 2 and 160 then
    raise exception 'Indiquez le prénom et le nom de la personne qui signe.' using errcode = '22023';
  end if;
  if char_length(coalesce(v_fonct, '')) > 160 then
    raise exception 'La fonction dépasse 160 caractères.' using errcode = '22023';
  end if;
  if coalesce(p_signature_chemin, '') !~ ('^exposants/' || v_exp::text || '/[A-Za-z0-9._-]{1,160}\.png$')
     or not exists (select 1 from storage.objects o where o.bucket_id = 'signatures' and o.name = p_signature_chemin) then
    raise exception 'Signature introuvable : tracez-la de nouveau, puis signez.' using errcode = '22023';
  end if;
  if exists (select 1 from public.signatures s where s.exposant_id = v_exp and s.document_id = v_doc.id and s.version = v_doc.version) then
    raise exception 'Vous avez déjà signé cette version.' using errcode = '23505';
  end if;
  begin
    v_ua := nullif(current_setting('request.headers', true), '')::jsonb ->> 'user-agent';
  exception when others then
    v_ua := null;
  end;
  v_ua := left(coalesce(v_ua, nullif(btrim(coalesce(p_user_agent, '')), '')), 500);

  insert into public.signatures (exposant_id, document_id, version, titre, signataire_nom, signataire_fonction, email,
                                 signature_chemin, empreinte, user_agent)
  values (v_exp, v_doc.id, v_doc.version, v_doc.titre, v_nom, v_fonct, public.email_connecte(),
          p_signature_chemin, v_doc.empreinte, v_ua)
  returning * into v_sig;

  insert into public.journal (exposant_id, qui, action, section, details)
  values (v_exp, 'exposant', 'signature', 'signatures',
          jsonb_build_object('document_id', v_doc.id, 'code', v_doc.code, 'version', v_doc.version));
  return to_jsonb(v_sig);
end;
$$;

-- ===========================================================================
-- 5. Qui voit et modifie quoi (RLS)
-- ===========================================================================
alter table public.documents_a_signer          enable row level security;
alter table public.documents_a_signer_versions enable row level security;
alter table public.signatures                  enable row level security;

-- Documents : l'équipe exposants les lit tous ; un exposant connecté, seulement les actifs
create policy documents_a_signer_lecture on public.documents_a_signer for select to authenticated
  using ((select public.est_admin()) or (actif and (select public.mon_exposant_id()) is not null));
create policy documents_a_signer_ajout on public.documents_a_signer for insert to authenticated
  with check ((select public.peut('exposants', 'ecriture')));
create policy documents_a_signer_modif on public.documents_a_signer for update to authenticated
  using ((select public.peut('exposants', 'ecriture'))) with check ((select public.peut('exposants', 'ecriture')));
create policy documents_a_signer_suppr on public.documents_a_signer for delete to authenticated
  using ((select public.peut('exposants', 'ecriture')));

-- Versions : l'équipe exposants ; l'exposant, les versions qu'il a signées (pour retrouver le texte signé)
create policy documents_a_signer_versions_lecture on public.documents_a_signer_versions for select to authenticated
  using ((select public.est_admin())
         or exists (select 1 from public.signatures s
                     where s.document_id = documents_a_signer_versions.document_id
                       and s.version = documents_a_signer_versions.version
                       and s.exposant_id = (select public.mon_exposant_id())));

-- Signatures : l'exposant voit les siennes, l'équipe exposants toutes ; aucune écriture directe ; suppression par l'admin complet
create policy signatures_lecture on public.signatures for select to authenticated
  using (exposant_id = (select public.mon_exposant_id()) or (select public.est_admin()));
create policy signatures_suppr on public.signatures for delete to authenticated
  using ((select public.est_admin_complet()));

-- ===========================================================================
-- 6. Fichiers : bucket privé « signatures »
-- ===========================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('signatures', 'signatures', false, 10485760, array['application/pdf', 'image/png'])
on conflict (id) do update
  set public             = false,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- PDF d'un document : lisible par l'exposant si le document est actif, ou si c'est une version qu'il a signée
create or replace function droits.signature_pdf_lisible(p_chemin text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.mon_exposant_id() is not null
     and (exists (select 1 from public.documents_a_signer d where d.actif and d.pdf_chemin = p_chemin)
          or exists (select 1 from public.documents_a_signer_versions v
                       join public.signatures s on s.document_id = v.document_id and s.version = v.version
                      where v.pdf_chemin = p_chemin and s.exposant_id = public.mon_exposant_id()))
$$;

-- PDF supprimable : aucune version signée ne s'y rapporte
create or replace function droits.signature_pdf_supprimable(p_chemin text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not exists (select 1 from public.documents_a_signer_versions v
                       join public.signatures s on s.document_id = v.document_id and s.version = v.version
                      where v.pdf_chemin = p_chemin)
$$;

create policy "flore_signatures_lecture"
  on storage.objects for select to authenticated
  using (bucket_id = 'signatures' and (
    (select public.est_admin())
    or ((storage.foldername(name))[1] = 'exposants' and (storage.foldername(name))[2] = (select public.mon_exposant_id())::text)
    or ((storage.foldername(name))[1] = 'documents' and droits.signature_pdf_lisible(name))));
create policy "flore_signatures_envoi"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'signatures' and (
    ((storage.foldername(name))[1] = 'exposants' and (storage.foldername(name))[2] = (select public.mon_exposant_id())::text
      and array_length(storage.foldername(name), 1) = 2 and name ~ '\.png$')
    or ((storage.foldername(name))[1] = 'documents' and name ~ '\.pdf$' and (select public.peut('exposants', 'ecriture')))));
-- Aucune mise à jour : un fichier déposé n'est jamais remplacé
create policy "flore_signatures_suppr"
  on storage.objects for delete to authenticated
  using (bucket_id = 'signatures' and (
    ((storage.foldername(name))[1] = 'documents' and (select public.peut('exposants', 'ecriture')) and droits.signature_pdf_supprimable(name))
    or ((storage.foldername(name))[1] = 'exposants' and (select public.est_admin_complet()))));

-- ===========================================================================
-- 7. Deux documents vides et inactifs, à rédiger puis activer dans le Dashboard (Réglages)
-- ===========================================================================
insert into public.documents_a_signer (code, titre, obligatoire, actif, ordre) values
  ('cgv', 'Conditions générales de vente exposants', true, false, 1),
  ('charte_alimentaire', 'Charte alimentaire FLORE', true, false, 2)
on conflict (code) do nothing;

-- ===========================================================================
-- 8. Droits explicites (anon : rien)
-- ===========================================================================
revoke execute on function prive.documents_a_signer_avant(), prive.documents_a_signer_version(),
  prive.documents_a_signer_versions_garde(), prive.documents_a_signer_journal(), prive.signatures_inalterables()
  from public, anon, authenticated;
revoke execute on function public.espace_signer(uuid, integer, text, text, text, text, boolean, text) from public, anon;
grant execute on function public.espace_signer(uuid, integer, text, text, text, text, boolean, text) to authenticated;
revoke execute on function droits.signature_pdf_lisible(text), droits.signature_pdf_supprimable(text) from public, anon;
grant execute on function droits.signature_pdf_lisible(text), droits.signature_pdf_supprimable(text) to authenticated;

grant select, insert, update, delete on public.documents_a_signer to authenticated;
grant select on public.documents_a_signer_versions to authenticated;
grant select, delete on public.signatures to authenticated;
grant all on public.documents_a_signer, public.documents_a_signer_versions, public.signatures to service_role;
