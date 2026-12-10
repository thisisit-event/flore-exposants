-- FLORE 2027 · QG · 14 · Association : identité, documents officiels, démarches administratives
-- Onglet Association de admin.flore-festival.fr (assets/association.js du dépôt flore-admin).
--   association_infos      une seule ligne : l'identité de l'association (dénomination, SIRET, RNA, siège…)
--   association_docs       les documents officiels (statuts, licence, marque, assurance…), fichier dans le bucket privé « association » ;
--                          un document lié à un partenaire (partenaire_id, ex. contrat signé) apparaît aussi dans sa fiche
--   association_demarches  le registre des démarches administratives (organisme, statut, échéance, référence)
-- Droits : rubrique « association » de l'onglet Accès. Lecture pour lire, écriture pour modifier. anon : rien.
-- Un document lié à un partenaire suit aussi les droits de ce partenaire (droits.partenaire_permis, comme partenaires_docs).
-- Jamais d'IBAN complet : un compte bancaire se résume à un libellé, une banque et 4 caractères au plus ;
-- un IBAN valide (longueur du pays et clé de contrôle justes) écrit dans n'importe quel champ est refusé.
-- Aucune donnée ici (dépôt public) : la ligne d'identité est créée vide, remplie ensuite dans la base.

-- ===========================================================================
-- 1. Tables
-- ===========================================================================
create table public.association_infos (
  id                    boolean primary key default true check (id),    -- une seule ligne
  denomination          text check (char_length(denomination) <= 200),
  forme                 text check (char_length(forme) <= 120),          -- ex. « Association loi 1901 »
  siret                 text check (siret ~ '^[0-9]{14}$'),
  rna                   text check (rna ~ '^W[0-9A-Z]{9}$'),
  siege                 text check (char_length(siege) <= 400),
  president             text check (char_length(president) <= 160),
  code_naf              text check (code_naf ~ '^[0-9]{2}\.[0-9]{2}[A-Z]$'),
  date_creation         date,
  objet_social          text check (char_length(objet_social) <= 8000),
  derniere_ag_date      date,
  derniere_ag_intitule  text check (char_length(derniere_ag_intitule) <= 300),
  comptes               jsonb not null default '[]'::jsonb
                        check (jsonb_typeof(comptes) = 'array' and jsonb_array_length(comptes) <= 10),
                        -- [{ "libelle": "Compte courant", "banque": "…", "fin": "1234" }] : jamais l'IBAN
  donnees               jsonb not null default '{}'::jsonb check (jsonb_typeof(donnees) = 'object'),
  cree_le               timestamptz not null default now(),
  maj_le                timestamptz not null default now(),
  maj_par               text
);

create table public.association_docs (
  id          uuid primary key default gen_random_uuid(),
  categorie   text not null default 'autre'
              check (categorie in ('licence', 'marque', 'statuts', 'assurance', 'contrat', 'logo', 'fiscal', 'autre')),
  titre       text not null check (char_length(btrim(titre)) between 1 and 200),
  date_doc    date,
  statut      text not null default 'valide'
              check (statut in ('en_instruction', 'depose', 'valide', 'a_faire', 'expire', 'archive')),
  echeance    date,                                                     -- renouvellement, expiration…
  partenaire_id uuid references public.partenaires (id) on delete set null,   -- document d'un partenaire (contrat signé…)
  chemin      text unique check (chemin ~ '^((licence|marque|statuts|assurance|contrat|logo|fiscal|autre)|partenaires/[0-9a-f-]{36})/[A-Za-z0-9._-]{1,160}$'),
              -- objet dans le bucket « association » : <catégorie>/<fichier>, ou partenaires/<partenaire_id>/<fichier>
              -- quand il est déposé depuis la fiche d'un partenaire ; vide : document attendu, pas encore de fichier
  type_mime   text check (type_mime in ('application/pdf', 'image/png', 'image/jpeg', 'image/svg+xml')),
  note        text check (char_length(note) <= 4000),
  ordre       int not null default 0,
  cree_le     timestamptz not null default now(),
  maj_le      timestamptz not null default now(),
  maj_par     text,
  check ((chemin is null) = (type_mime is null))
);
create index association_docs_categorie on public.association_docs (categorie, ordre);
create index association_docs_partenaire on public.association_docs (partenaire_id) where partenaire_id is not null;

create table public.association_demarches (
  id          uuid primary key default gen_random_uuid(),
  titre       text not null check (char_length(btrim(titre)) between 1 and 300),
  organisme   text check (char_length(organisme) <= 200),               -- préfecture, INPI, URSSAF, DRAC…
  statut      text not null default 'a_faire' check (statut in ('a_faire', 'en_cours', 'fait', 'sans_objet')),
  echeance    date,
  reference   text check (char_length(reference) <= 200),               -- numéro de dossier, de récépissé…
  note        text check (char_length(note) <= 4000),
  ordre       int not null default 0,
  cree_le     timestamptz not null default now(),
  maj_le      timestamptz not null default now(),
  maj_par     text
);
create index association_demarches_echeance on public.association_demarches (echeance);

-- ===========================================================================
-- 2. Jamais d'IBAN, comptes résumés, normalisation
-- ===========================================================================
-- Vrai si le texte contient un IBAN valide : pays européen courant, longueur exacte du pays, clé modulo 97 juste.
-- Longueur et clé évitent de refuser un numéro de dossier ordinaire. Écrit d'un bloc ou par groupes de 4.
create or replace function droits.contient_iban(p_texte text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_t     text := upper(p_texte);
  v_brut  text;
  v_cand  text;
  v_long  int;
  v_iban  text;
  v_num   text;
  v_c     text;
  i       int;
  p       int;
begin
  if p_texte is null or v_t !~ '[A-Z]{2}[0-9]{2}(?:[ ]?[A-Z0-9]){11}' then return false; end if;
  -- Chaque position possible (un motif plus long placé juste avant ne doit pas masquer l'IBAN)
  for p in 1 .. greatest(char_length(v_t) - 14, 0) loop
    if substr(v_t, p, 4) !~ '^[A-Z]{2}[0-9]{2}$' then continue; end if;
    v_brut := substring(substr(v_t, p, 64) from '^[A-Z]{2}[0-9]{2}(?:[ ]?[A-Z0-9]){11,30}');
    if v_brut is null then continue; end if;
    v_cand := replace(v_brut, ' ', '');
    v_long := case substr(v_cand, 1, 2)
                when 'FR' then 27 when 'MC' then 27 when 'IT' then 27 when 'DE' then 22 when 'GB' then 22
                when 'IE' then 22 when 'CH' then 21 when 'LI' then 21 when 'ES' then 24 when 'PT' then 25
                when 'BE' then 16 when 'LU' then 20 when 'AT' then 20 when 'NL' then 18 else null end;
    if v_long is null or char_length(v_cand) < v_long then continue; end if;
    -- Le motif peut déborder sur le mot suivant : on garde la longueur du pays
    v_iban := substr(v_cand, 5, v_long - 4) || substr(v_cand, 1, 4);
    v_num := '';
    for i in 1 .. char_length(v_iban) loop
      v_c := substr(v_iban, i, 1);
      v_num := v_num || case when v_c ~ '[0-9]' then v_c else (ascii(v_c) - 55)::text end;
    end loop;
    if (v_num::numeric % 97) = 1 then return true; end if;
  end loop;
  return false;
end;
$$;

create or replace function droits.association_controler()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_compte jsonb;
begin
  if droits.contient_iban(to_jsonb(new)::text) then
    raise exception 'Un IBAN ne s''enregistre pas dans la base : gardez seulement les 4 derniers caractères.' using errcode = '42501';
  end if;

  if tg_table_name = 'association_infos' then
    new.siret := nullif(regexp_replace(coalesce(new.siret, ''), '[^0-9]', '', 'g'), '');
    new.rna := nullif(upper(regexp_replace(coalesce(new.rna, ''), '\s', '', 'g')), '');
    new.code_naf := nullif(upper(regexp_replace(coalesce(new.code_naf, ''), '\s', '', 'g')), '');
    if new.code_naf ~ '^[0-9]{4}[A-Z]$' then new.code_naf := substr(new.code_naf, 1, 2) || '.' || substr(new.code_naf, 3); end if;
    new.denomination := nullif(btrim(new.denomination), '');
    new.forme := nullif(btrim(new.forme), '');
    new.siege := nullif(btrim(new.siege), '');
    new.president := nullif(btrim(new.president), '');
    new.objet_social := nullif(btrim(new.objet_social), '');
    new.derniere_ag_intitule := nullif(btrim(new.derniere_ag_intitule), '');
    -- Comptes : libellé, banque, 4 derniers caractères au plus. Rien d'autre.
    for v_compte in select value from jsonb_array_elements(new.comptes) loop
      if jsonb_typeof(v_compte) <> 'object'
         or exists (select 1 from jsonb_object_keys(v_compte) k where k not in ('libelle', 'banque', 'fin'))
         or char_length(coalesce(v_compte ->> 'libelle', '')) > 120
         or char_length(coalesce(v_compte ->> 'banque', '')) > 120
         or coalesce(v_compte ->> 'fin', '') !~ '^[A-Za-z0-9]{0,4}$' then
        raise exception 'Compte bancaire : libellé, banque et 4 derniers caractères au plus.' using errcode = '22023';
      end if;
    end loop;
  else
    new.titre := btrim(new.titre);
  end if;

  -- Document déposé par quelqu'un qui n'a que les droits d'un partenaire (pas l'écriture sur l'association) :
  -- son fichier doit être rangé sous partenaires/<ce partenaire>/. Sinon, en liant à son partenaire le chemin
  -- d'un fichier de l'association (statuts…), il s'en ouvrirait la lecture. (Claude et la clé secrète : non concernés.)
  if tg_table_name = 'association_docs' and current_user = 'authenticated' then
    if new.chemin is not null
       and (tg_op = 'INSERT' or new.chemin is distinct from old.chemin or new.partenaire_id is distinct from old.partenaire_id)
       and not droits.peut('association', 'ecriture')
       and (new.partenaire_id is null or new.chemin not like 'partenaires/' || new.partenaire_id::text || '/%') then
      raise exception 'Ce fichier doit être déposé depuis la fiche de son partenaire.' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

-- Ordre des déclencheurs : contrôle (a…) puis auteur et date (socle_avant), puis journal
do $$
declare t text;
begin
  foreach t in array array['association_infos', 'association_docs', 'association_demarches'] loop
    execute format('create trigger %I before insert or update on public.%I for each row execute function droits.association_controler()', t || '_a_controler', t);
    execute format('create trigger %I before insert or update on public.%I for each row execute function droits.socle_avant()', t || '_avant', t);
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function droits.socle_journal()', t || '_journal', t);
  end loop;
end $$;

-- ===========================================================================
-- 3. Qui peut quoi (RLS) : rubrique association
-- ===========================================================================
alter table public.association_infos     enable row level security;
alter table public.association_docs      enable row level security;
alter table public.association_demarches enable row level security;

create policy association_infos_lecture on public.association_infos for select to authenticated
  using ((select public.peut('association', 'lecture')));
create policy association_infos_ajout on public.association_infos for insert to authenticated
  with check ((select public.peut('association', 'ecriture')));
create policy association_infos_modif on public.association_infos for update to authenticated
  using ((select public.peut('association', 'ecriture'))) with check ((select public.peut('association', 'ecriture')));
create policy association_infos_suppr on public.association_infos for delete to authenticated
  using ((select public.est_admin_complet()));

-- Documents : toute l'association, ou le partenaire lié (même règle que partenaires_docs)
create policy association_docs_lecture on public.association_docs for select to authenticated
  using ((select public.peut('association', 'lecture'))
         or (partenaire_id is not null and droits.partenaire_permis(partenaire_id, 'lecture')));
create policy association_docs_ajout on public.association_docs for insert to authenticated
  with check ((select public.peut('association', 'ecriture'))
              or (partenaire_id is not null and droits.partenaire_permis(partenaire_id, 'ecriture')));
create policy association_docs_modif on public.association_docs for update to authenticated
  using ((select public.peut('association', 'ecriture'))
         or (partenaire_id is not null and droits.partenaire_permis(partenaire_id, 'ecriture')))
  with check ((select public.peut('association', 'ecriture'))
              or (partenaire_id is not null and droits.partenaire_permis(partenaire_id, 'ecriture')));
create policy association_docs_suppr on public.association_docs for delete to authenticated
  using ((select public.peut('association', 'ecriture'))
         or (partenaire_id is not null and droits.partenaire_permis(partenaire_id, 'ecriture')));

create policy association_demarches_lecture on public.association_demarches for select to authenticated
  using ((select public.peut('association', 'lecture')));
create policy association_demarches_ajout on public.association_demarches for insert to authenticated
  with check ((select public.peut('association', 'ecriture')));
create policy association_demarches_modif on public.association_demarches for update to authenticated
  using ((select public.peut('association', 'ecriture'))) with check ((select public.peut('association', 'ecriture')));
create policy association_demarches_suppr on public.association_demarches for delete to authenticated
  using ((select public.peut('association', 'ecriture')));

-- Journal : l'historique de l'association n'est lu que par l'admin complet
create policy journal_association_admin_seul on public.journal as restrictive for select to authenticated
  using ((select public.est_admin_complet()) or coalesce(section, '') not in
         ('association_infos', 'association_docs', 'association_demarches'));

-- ===========================================================================
-- 4. Fichiers : bucket privé « association »
--    <catégorie>/<fichier> : droits de l'association ;
--    un fichier dont le document est lié à un partenaire : aussi les droits de ce partenaire ;
--    partenaires/<partenaire_id>/<fichier> : dépôt depuis la fiche du partenaire (écriture sur ce partenaire).
-- ===========================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('association', 'association', false, 10485760,
        array['application/pdf', 'image/png', 'image/jpeg', 'image/svg+xml'])
on conflict (id) do update
  set public             = false,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Le fichier appartient-il à un document lié à un partenaire sur lequel la personne a ce niveau ?
create or replace function droits.association_fichier_permis(p_chemin text, p_niveau text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.association_docs d
                  where d.chemin = p_chemin and d.partenaire_id is not null
                    and droits.partenaire_permis(d.partenaire_id, p_niveau));
$$;

-- Dossier partenaires/<id>/ : écriture sur ce partenaire
create or replace function droits.association_dossier_partenaire(p_chemin text, p_niveau text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (storage.foldername(p_chemin))[1] = 'partenaires'
     and coalesce(droits.partenaire_permis(droits.uuid_ou_null((storage.foldername(p_chemin))[2]), p_niveau), false);
$$;

create policy "flore_association_lecture"
  on storage.objects for select to authenticated
  using (bucket_id = 'association'
         and ((select public.peut('association', 'lecture')) or droits.association_fichier_permis(name, 'lecture')));
create policy "flore_association_envoi"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'association'
    and (((storage.foldername(name))[1] in ('licence', 'marque', 'statuts', 'assurance', 'contrat', 'logo', 'fiscal', 'autre', 'partenaires')
          and (select public.peut('association', 'ecriture')))
         or droits.association_dossier_partenaire(name, 'ecriture'))
  );
create policy "flore_association_modif"
  on storage.objects for update to authenticated
  using (bucket_id = 'association' and (select public.peut('association', 'ecriture')))
  with check (
    bucket_id = 'association'
    and (storage.foldername(name))[1] in ('licence', 'marque', 'statuts', 'assurance', 'contrat', 'logo', 'fiscal', 'autre', 'partenaires')
    and (select public.peut('association', 'ecriture'))
  );
create policy "flore_association_suppr"
  on storage.objects for delete to authenticated
  using (bucket_id = 'association'
         and ((select public.peut('association', 'ecriture'))
              or droits.association_fichier_permis(name, 'ecriture')
              or droits.association_dossier_partenaire(name, 'ecriture')));

-- ===========================================================================
-- 5. La ligne d'identité, vide (remplie ensuite dans la base, jamais dans ce dépôt)
-- ===========================================================================
insert into public.association_infos (id) values (true) on conflict (id) do nothing;

-- ===========================================================================
-- 6. Droits explicites (anon : rien), temps réel
-- ===========================================================================
revoke execute on function droits.contient_iban(text), droits.association_controler(),
  droits.association_fichier_permis(text, text), droits.association_dossier_partenaire(text, text) from public, anon;
grant execute on function droits.contient_iban(text), droits.association_fichier_permis(text, text),
  droits.association_dossier_partenaire(text, text) to authenticated;

grant select, insert, update, delete on public.association_infos, public.association_docs,
  public.association_demarches to authenticated;
grant all on public.association_infos, public.association_docs, public.association_demarches to service_role;

alter publication supabase_realtime add table public.association_infos, public.association_docs, public.association_demarches;
