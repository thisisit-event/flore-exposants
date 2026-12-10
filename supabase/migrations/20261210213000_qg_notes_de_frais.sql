-- FLORE 2027 · QG · 15 · Compta : notes de frais
-- Onglet Compta de admin.flore-festival.fr (assets/ndf.js du dépôt flore-admin), route #/compta/notes-de-frais.
-- Remplace l'outil importé « Note de frais MGE » (un seul brouillon) par un registre :
--   notes_de_frais            une ligne par note (NDF-AAAA-NNN) : demandeur, dépenses, trajets, totaux, étapes
--                             (brouillon, à signer, signée, validée, payée, archivée), PDF et justificatifs dans le bucket « compta »
--   notes_de_frais_reglages   une seule ligne : en-tête de l'association sur le PDF, demandeur et validateur par défaut, barème
--   prochain_numero_ndf(an)   le numéro suivant de l'année, pour les membres qui écrivent en compta
-- Droits : rubrique « compta » de l'onglet Accès. Lecture pour lire, écriture pour modifier. anon : rien.
-- RÈGLE ABSOLUE : aucune colonne IBAN. L'IBAN du demandeur reste dans son navigateur et n'apparaît que sur le PDF
-- généré sur son appareil pour la signature. Un texte qui ressemble à un IBAN français (FR + 25 caractères,
-- d'un bloc ou par groupes) est refusé dans tous les champs, listes JSON comprises (contrainte CHECK). Seule une forme
-- masquée est gardée (iban_masque : pays, clé et 4 derniers caractères), pour l'archive et l'aperçu.
-- Une note signée (ou plus loin) ne change plus de contenu ; elle peut repasser en brouillon (dates d'étape effacées),
-- sauf une note payée ou archivée : seul l'admin complet la rouvre. Une note importée (PDF déjà signé) reste modifiable.
-- Aucune donnée ici (dépôt public) : la ligne de réglages est créée vide, les notes sont importées hors dépôt.

-- ===========================================================================
-- 1. Jamais d'IBAN
-- ===========================================================================
-- Vrai si le texte contient quelque chose qui ressemble à un IBAN français : FR, 2 chiffres, puis 23 caractères
-- (chiffres ou lettres), séparés au plus par une espace, un point, un tiret ou une espace insécable.
-- Un IBAN masqué (« FR76 •••• 0000 ») passe.
create or replace function droits.ndf_iban_present(p_texte text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(upper(p_texte) ~ 'FR[0-9]{2}([ . -]?[0-9A-Z]){23}', false)
$$;

-- ===========================================================================
-- 2. Tables
-- ===========================================================================
create table public.notes_de_frais (
  id                   uuid primary key default gen_random_uuid(),
  numero               text not null unique check (numero ~ '^NDF-[0-9]{4}-[0-9]{3,4}$'),
  etablie_le           date not null default current_date,
  demandeur_nom        text check (char_length(demandeur_nom) <= 160),
  demandeur_fonction   text check (char_length(demandeur_fonction) <= 160),
  demandeur_adresse    text check (char_length(demandeur_adresse) <= 400),
  demandeur_email      text check (char_length(demandeur_email) <= 200),
  validateur           text check (char_length(validateur) <= 200),        -- nom et fonction (ex. trésorière)
  iban_masque          text check (iban_masque ~ '^[A-Z]{2}[0-9]{2} •••• [0-9A-Z]{4}$'),
                       -- seulement le pays, la clé et les 4 derniers caractères (ex. « FR76 •••• 0000 ») : jamais l'IBAN
  periode              text check (char_length(periode) <= 200),
  explication          text check (char_length(explication) <= 8000),
  lignes               jsonb not null default '[]'::jsonb
                       check (jsonb_typeof(lignes) = 'array' and jsonb_array_length(lignes) <= 200),
                       -- [{ "date", "four", "motif", "projet", "cat", "ttc", "tva" }] : une ligne = un justificatif (J1, J2…)
  trajets              jsonb not null default '[]'::jsonb
                       check (jsonb_typeof(trajets) = 'array' and jsonb_array_length(trajets) <= 200),
                       -- [{ "date", "trajet", "motif", "projet", "km" }] : indemnités kilométriques
  ik_cv                int not null default 5 check (ik_cv between 3 and 7),   -- puissance fiscale (barème)
  ik_electrique        boolean not null default false,                         -- +20 %
  tva                  boolean not null default false,                         -- TVA affichée (dépenses récupérables)
  total_ttc            numeric(12,2) not null default 0 check (total_ttc >= 0),
  part_flore           numeric(12,2) not null default 0 check (part_flore >= 0),
  part_asso            numeric(12,2) not null default 0 check (part_asso >= 0),   -- tout ce qui n'est pas FLORE
  statut               text not null default 'brouillon'
                       check (statut in ('brouillon', 'a_signer', 'signee', 'validee', 'payee', 'archivee')),
  origine              text not null default 'creee' check (origine in ('creee', 'importee')),
                       -- importee : PDF déjà signé déposé pour classer une ancienne note
  signe_le             date,
  valide_le            date,
  paye_le              date,
  reference_virement   text check (char_length(reference_virement) <= 120),
  pdf_chemin           text check (pdf_chemin ~ '^ndf/[0-9a-f-]{36}/[A-Za-z0-9._-]{1,160}$'),
                       -- objet du bucket « compta » : la note seule (IBAN masqué), générée ou importée
  justificatifs        jsonb not null default '[]'::jsonb
                       check (jsonb_typeof(justificatifs) = 'array' and jsonb_array_length(justificatifs) <= 60),
                       -- [{ "code": "J1", "titre", "chemin": "ndf/<id>/…", "type_mime" }] dans l'ordre des dépenses
  pennylane_exporte_le timestamptz,
  note                 text check (char_length(note) <= 4000),                -- note interne
  cree_le              timestamptz not null default now(),
  maj_le               timestamptz not null default now(),
  maj_par              text,
  constraint notes_de_frais_parts check (part_flore + part_asso = total_ttc),
  constraint notes_de_frais_sans_iban check (not droits.ndf_iban_present(concat_ws(' ',
    numero, demandeur_nom, demandeur_fonction, demandeur_adresse, demandeur_email, validateur, iban_masque, periode, explication,
    lignes::text, trajets::text, reference_virement, pdf_chemin, justificatifs::text, note)))
);
create index notes_de_frais_etablie on public.notes_de_frais (etablie_le desc);
create index notes_de_frais_statut on public.notes_de_frais (statut);

create table public.notes_de_frais_reglages (
  id                   boolean primary key default true check (id),            -- une seule ligne
  association_nom      text check (char_length(association_nom) <= 160),       -- en-tête du PDF
  association_mentions text check (char_length(association_mentions) <= 200), -- ex. « Association loi 1901 · SIREN … »
  association_adresse  text check (char_length(association_adresse) <= 400),
  association_email    text check (char_length(association_email) <= 200),
  logo_chemin          text check (logo_chemin ~ '^reglages/[A-Za-z0-9._-]{1,160}$'),   -- PNG ou JPEG du bucket « compta »
  demandeur_nom        text check (char_length(demandeur_nom) <= 160),        -- demandeur par défaut d'une nouvelle note
  demandeur_fonction   text check (char_length(demandeur_fonction) <= 160),
  demandeur_adresse    text check (char_length(demandeur_adresse) <= 400),
  demandeur_email      text check (char_length(demandeur_email) <= 200),
  validateur           text check (char_length(validateur) <= 200),
  ik_cv                int not null default 5 check (ik_cv between 3 and 7),
  ik_electrique        boolean not null default false,
  cree_le              timestamptz not null default now(),
  maj_le               timestamptz not null default now(),
  maj_par              text,
  constraint notes_de_frais_reglages_sans_iban check (not droits.ndf_iban_present(concat_ws(' ',
    association_nom, association_mentions, association_adresse, association_email, logo_chemin,
    demandeur_nom, demandeur_fonction, demandeur_adresse, demandeur_email, validateur)))
);

-- ===========================================================================
-- 3. Contrôles, étapes, auteur
-- ===========================================================================
create or replace function droits.ndf_avant()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_j     jsonb;
  v_i     int := 0;
  v_admin boolean := current_user <> 'authenticated' or public.est_admin_complet();
begin
  if tg_table_name = 'notes_de_frais' then
    new.numero := upper(btrim(new.numero));
    new.reference_virement := nullif(btrim(new.reference_virement), '');

    -- Justificatifs : J1, J2… dans l'ordre, rangés sous le dossier de la note
    for v_j in select value from jsonb_array_elements(new.justificatifs) loop
      v_i := v_i + 1;
      if jsonb_typeof(v_j) <> 'object'
         or exists (select 1 from jsonb_object_keys(v_j) k where k not in ('code', 'titre', 'chemin', 'type_mime'))
         or coalesce(v_j ->> 'code', '') <> 'J' || v_i
         or char_length(coalesce(v_j ->> 'titre', '')) > 200
         or coalesce(v_j ->> 'chemin', '') not like 'ndf/' || new.id::text || '/%'
         or coalesce(v_j ->> 'chemin', '') !~ '^ndf/[0-9a-f-]{36}/[A-Za-z0-9._-]{1,160}$'
         or coalesce(v_j ->> 'type_mime', '') not in ('application/pdf', 'image/jpeg', 'image/png') then
        raise exception 'Justificatif % : code J1, J2… dans l''ordre, fichier PDF, JPEG ou PNG de cette note.', v_i using errcode = '22023';
      end if;
    end loop;
    if new.pdf_chemin is not null and new.pdf_chemin not like 'ndf/' || new.id::text || '/%' then
      raise exception 'Le PDF doit être rangé dans le dossier de cette note.' using errcode = '22023';
    end if;

    if tg_op = 'UPDATE' then
      if new.id <> old.id then raise exception 'Une note ne change pas d''identifiant.'; end if;
      new.cree_le := old.cree_le;
      -- Retour en brouillon : les dates d'étape sont effacées ; une note payée ou archivée : admin complet seulement
      if new.statut = 'brouillon' and old.statut <> 'brouillon' then
        if old.statut in ('payee', 'archivee') and not v_admin then
          raise exception 'Une note payée ne repasse pas en brouillon (admin seulement).' using errcode = '42501';
        end if;
        new.signe_le := null; new.valide_le := null; new.paye_le := null;
      -- Contenu figé après la signature (note créée ici) : il faut la rouvrir en brouillon
      elsif old.statut in ('signee', 'validee', 'payee', 'archivee') and old.origine = 'creee' and not v_admin
            and (new.numero, new.etablie_le, new.demandeur_nom, new.demandeur_fonction, new.demandeur_adresse,
                 new.demandeur_email, new.validateur, new.iban_masque, new.periode, new.explication, new.lignes, new.trajets,
                 new.ik_cv, new.ik_electrique, new.tva, new.total_ttc, new.part_flore, new.part_asso, new.origine)
                is distinct from
                (old.numero, old.etablie_le, old.demandeur_nom, old.demandeur_fonction, old.demandeur_adresse,
                 old.demandeur_email, old.validateur, old.iban_masque, old.periode, old.explication, old.lignes, old.trajets,
                 old.ik_cv, old.ik_electrique, old.tva, old.total_ttc, old.part_flore, old.part_asso, old.origine) then
        raise exception 'Note signée : son contenu ne change plus. Repassez-la en brouillon pour la corriger.' using errcode = '42501';
      end if;
    else
      new.cree_le := now();
    end if;

    -- Dates d'étape posées si elles manquent
    if new.statut in ('signee', 'validee', 'payee', 'archivee') then new.signe_le := coalesce(new.signe_le, current_date); end if;
    if new.statut in ('validee', 'payee', 'archivee') then new.valide_le := coalesce(new.valide_le, current_date); end if;
    if new.statut = 'payee' then new.paye_le := coalesce(new.paye_le, current_date); end if;
  end if;

  new.maj_le := now();
  new.maj_par := coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude');
  return new;
end;
$$;

-- Journal : qui, quelle note, quelle étape, quels champs ; jamais les montants ni les lignes
create or replace function droits.ndf_journal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui     text := coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude');
  v_ligne   jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  v_champs  jsonb;
begin
  if tg_op = 'UPDATE' then
    select coalesce(jsonb_agg(n.cle order by n.cle), '[]'::jsonb) into v_champs
      from jsonb_each(to_jsonb(new)) as n(cle, valeur)
     where n.cle not in ('maj_le', 'maj_par') and (to_jsonb(old) -> n.cle) is distinct from n.valeur;
    if v_champs = '[]'::jsonb then return null; end if;
  end if;
  insert into public.journal (exposant_id, qui, action, section, details)
  values (null, v_qui, case tg_op when 'INSERT' then 'ajout' when 'UPDATE' then 'modification' else 'suppression' end,
          tg_table_name,
          jsonb_strip_nulls(jsonb_build_object('id', v_ligne -> 'id', 'numero', v_ligne -> 'numero',
                                               'statut', v_ligne -> 'statut', 'champs', v_champs)));
  return null;
end;
$$;

create trigger notes_de_frais_avant before insert or update on public.notes_de_frais
  for each row execute function droits.ndf_avant();
create trigger notes_de_frais_journal after insert or update or delete on public.notes_de_frais
  for each row execute function droits.ndf_journal();
create trigger notes_de_frais_reglages_avant before insert or update on public.notes_de_frais_reglages
  for each row execute function droits.ndf_avant();
create trigger notes_de_frais_reglages_journal after insert or update or delete on public.notes_de_frais_reglages
  for each row execute function droits.ndf_journal();

-- ===========================================================================
-- 4. Numéro suivant : NDF-AAAA-NNN (écriture compta seulement)
-- ===========================================================================
create or replace function public.prochain_numero_ndf(annee int)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_max int;
begin
  if not droits.peut('compta', 'ecriture') then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  if annee is null or annee not between 2000 and 2999 then
    raise exception 'Année invalide' using errcode = '22023';
  end if;
  select max(substring(numero from '^NDF-[0-9]{4}-([0-9]{3,4})$')::int) into v_max
    from public.notes_de_frais where numero like 'NDF-' || annee || '-%';
  return 'NDF-' || annee || '-' || lpad((coalesce(v_max, 0) + 1)::text, 3, '0');
end;
$$;

-- ===========================================================================
-- 5. Qui peut quoi (RLS) : rubrique compta
-- ===========================================================================
alter table public.notes_de_frais          enable row level security;
alter table public.notes_de_frais_reglages enable row level security;

create policy notes_de_frais_lecture on public.notes_de_frais for select to authenticated
  using ((select public.peut('compta', 'lecture')));
create policy notes_de_frais_ajout on public.notes_de_frais for insert to authenticated
  with check ((select public.peut('compta', 'ecriture')));
create policy notes_de_frais_modif on public.notes_de_frais for update to authenticated
  using ((select public.peut('compta', 'ecriture'))) with check ((select public.peut('compta', 'ecriture')));
-- Supprimer : un brouillon (écriture compta) ; toute autre note : admin complet
create policy notes_de_frais_suppr on public.notes_de_frais for delete to authenticated
  using (((select public.peut('compta', 'ecriture')) and statut = 'brouillon') or (select public.est_admin_complet()));

create policy notes_de_frais_reglages_lecture on public.notes_de_frais_reglages for select to authenticated
  using ((select public.peut('compta', 'lecture')));
create policy notes_de_frais_reglages_modif on public.notes_de_frais_reglages for update to authenticated
  using ((select public.peut('compta', 'ecriture'))) with check ((select public.peut('compta', 'ecriture')));

-- Journal : l'historique des notes de frais n'est lu que par l'admin complet
create policy journal_ndf_admin_seul on public.journal as restrictive for select to authenticated
  using ((select public.est_admin_complet()) or coalesce(section, '') not in ('notes_de_frais', 'notes_de_frais_reglages'));

-- ===========================================================================
-- 6. Fichiers : bucket privé « compta »
--    ndf/<id de la note>/<fichier>  la note (PDF) et ses justificatifs
--    reglages/<fichier>             le logo de l'en-tête
-- ===========================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('compta', 'compta', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png'])
on conflict (id) do update
  set public             = false,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy "flore_compta_lecture"
  on storage.objects for select to authenticated
  using (bucket_id = 'compta' and (select public.peut('compta', 'lecture')));
create policy "flore_compta_envoi"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'compta' and (storage.foldername(name))[1] in ('ndf', 'reglages')
              and (select public.peut('compta', 'ecriture')));
create policy "flore_compta_modif"
  on storage.objects for update to authenticated
  using (bucket_id = 'compta' and (select public.peut('compta', 'ecriture')))
  with check (bucket_id = 'compta' and (storage.foldername(name))[1] in ('ndf', 'reglages')
              and (select public.peut('compta', 'ecriture')));
create policy "flore_compta_suppr"
  on storage.objects for delete to authenticated
  using (bucket_id = 'compta' and (select public.peut('compta', 'ecriture')));

-- ===========================================================================
-- 7. La ligne de réglages, vide (remplie ensuite dans la base, jamais dans ce dépôt)
-- ===========================================================================
insert into public.notes_de_frais_reglages (id) values (true) on conflict (id) do nothing;

-- ===========================================================================
-- 8. Droits explicites (anon : rien), temps réel
-- ===========================================================================
revoke execute on function droits.ndf_iban_present(text), droits.ndf_avant(), droits.ndf_journal(),
  public.prochain_numero_ndf(int) from public, anon;
grant execute on function droits.ndf_iban_present(text), public.prochain_numero_ndf(int) to authenticated;
grant execute on function public.prochain_numero_ndf(int) to service_role;

grant select, insert, update, delete on public.notes_de_frais to authenticated;
grant select, update on public.notes_de_frais_reglages to authenticated;
grant all on public.notes_de_frais, public.notes_de_frais_reglages to service_role;

alter publication supabase_realtime add table public.notes_de_frais;
