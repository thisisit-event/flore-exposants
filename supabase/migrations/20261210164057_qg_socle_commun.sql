-- FLORE 2027 · QG · 12 · Socle commun : partenaires, documents, livrables, invités, artistes, budget
-- Décision de Morgan du 10/12/2026 : tout relier. Chaque fait n'existe qu'à un endroit ; les outils le lisent ici.
--   partenaires (+ documents versionnés, livrables)  → rubrique partenaires (cible = slug du partenaire)
--   invites                                          → rubrique invitations
--   artistes                                         → rubrique artistes ; leurs coûts → artistes_contrats
--   budget_lignes                                    → rubrique compta ; budget_reel() calcule le réel
--     à partir des emplacements payés, des partenaires signés et des coûts d'artistes confirmés.
-- Aucune donnée ici (dépôt public) : l'import se fait par script local avec la clé du Trousseau.

-- ===========================================================================
-- 1. Tables
-- ===========================================================================
create table public.partenaires (
  id            uuid primary key default gen_random_uuid(),
  slug          text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{0,59}$'),
  nom           text not null check (char_length(nom) between 1 and 160),
  palier        text check (palier in ('digital', 'officiel', 'majeur', 'media', 'caution', 'institution', 'autre')),
  formule       text check (char_length(formule) <= 200),     -- ex. « Majeur · Causeries de Flore »
  montant_ht    numeric(12,2) check (montant_ht is null or montant_ht >= 0),
  statut        text not null default 'prospect'
                check (statut in ('prospect', 'proposition', 'negociation', 'signe', 'decline', 'annule')),
  signe_le      date,
  annonce_publique boolean not null default false,              -- false : rien en public (ex. avant l'annonce)
  annonce_le    date,
  contact_nom   text check (char_length(contact_nom) <= 160),
  contact_email text check (char_length(contact_email) <= 200),
  couleur       text check (couleur is null or couleur ~ '^#[0-9A-Fa-f]{6}$'),
  regles        text check (char_length(regles) <= 4000),       -- règles du contrat à respecter
  note          text check (char_length(note) <= 8000),
  donnees       jsonb not null default '{}'::jsonb,             -- champs propres aux outils (options, santé…)
  ordre         int not null default 0,
  cree_le       timestamptz not null default now(),
  maj_le        timestamptz not null default now(),
  maj_par       text
);

create table public.partenaires_docs (
  id            uuid primary key default gen_random_uuid(),
  partenaire_id uuid not null references public.partenaires (id) on delete cascade,
  type          text not null default 'proposition'
                check (type in ('proposition', 'contrat', 'convention', 'dossier', 'facture', 'autre')),
  titre         text not null check (char_length(titre) between 1 and 200),
  html          text not null default '' check (octet_length(html) <= 3000000),
  statut        text not null default 'brouillon' check (statut in ('brouillon', 'envoye', 'signe', 'archive')),
  version       int not null default 1,
  cree_le       timestamptz not null default now(),
  maj_le        timestamptz not null default now(),
  maj_par       text
);
create index partenaires_docs_partenaire on public.partenaires_docs (partenaire_id);

create table public.partenaires_docs_versions (
  id         bigint generated always as identity primary key,
  doc_id     uuid not null references public.partenaires_docs (id) on delete cascade,
  version    int not null,
  titre      text not null,
  html       text not null,
  statut     text not null,
  maj_le     timestamptz not null,
  maj_par    text,
  unique (doc_id, version)
);

create table public.livrables (
  id            uuid primary key default gen_random_uuid(),
  partenaire_id uuid not null references public.partenaires (id) on delete cascade,
  code          text check (char_length(code) <= 60),           -- identifiant d'origine (outil Livrables)
  article       text check (char_length(article) <= 60),        -- ex. « Art. 3.2 »
  libelle       text not null check (char_length(libelle) between 1 and 600),
  categorie     text check (char_length(categorie) <= 60),
  mois          text check (mois is null or mois ~ '^[0-9]{4}-[0-9]{2}$'),
  echeance      date,
  statut        text not null default 'a_faire' check (statut in ('a_faire', 'en_cours', 'fait', 'sans_objet')),
  source        text not null default 'contrat' check (source in ('contrat', 'extra')),
  note          text check (char_length(note) <= 4000),
  donnees       jsonb not null default '{}'::jsonb,
  ordre         int not null default 0,
  cree_le       timestamptz not null default now(),
  maj_le        timestamptz not null default now(),
  maj_par       text,
  unique nulls not distinct (partenaire_id, code)
);
create index livrables_partenaire on public.livrables (partenaire_id);

create table public.invites (
  id            uuid primary key default gen_random_uuid(),
  nom           text not null check (char_length(nom) between 1 and 160),
  structure     text check (char_length(structure) <= 200),
  type          text not null default 'Invitation' check (char_length(type) <= 60),
  places        int not null default 1 check (places between 0 and 500),
  confirme      boolean not null default false,
  partenaire_id uuid references public.partenaires (id) on delete set null,
  note          text check (char_length(note) <= 2000),
  cree_le       timestamptz not null default now(),
  maj_le        timestamptz not null default now(),
  maj_par       text
);

create table public.artistes (
  id            uuid primary key default gen_random_uuid(),
  slug          text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{0,59}$'),
  nom           text not null check (char_length(nom) between 1 and 160),
  statut        text not null default 'pressenti'
                check (statut in ('pressenti', 'option', 'confirme', 'contrat_signe', 'annule')),
  annonce_publique boolean not null default false,
  annonce_le    date,
  scene         text check (char_length(scene) <= 160),
  horaires      jsonb not null default '{}'::jsonb,              -- arrivée, balance, set…
  fiche_tech    jsonb not null default '[]'::jsonb,              -- lignes [intitulé, valeur]
  donnees       jsonb not null default '{}'::jsonb,              -- le reste de la fiche d'origine
  note          text check (char_length(note) <= 8000),
  ordre         int not null default 0,
  cree_le       timestamptz not null default now(),
  maj_le        timestamptz not null default now(),
  maj_par       text
);

create table public.artistes_couts (
  id          uuid primary key default gen_random_uuid(),
  artiste_id  uuid references public.artistes (id) on delete cascade,   -- vide : coût partagé (loges…)
  categorie   text not null default 'autre'
              check (categorie in ('cachet', 'hebergement', 'transport', 'repas', 'technique', 'partage', 'reserve', 'autre')),
  libelle     text not null check (char_length(libelle) between 1 and 400),
  montant_ht  numeric(12,2),                                    -- vide : à chiffrer
  compte      boolean not null default true,                    -- compté dans le budget
  note        text check (char_length(note) <= 2000),
  ordre       int not null default 0,
  cree_le     timestamptz not null default now(),
  maj_le      timestamptz not null default now(),
  maj_par     text
);
create index artistes_couts_artiste on public.artistes_couts (artiste_id);

create table public.budget_lignes (
  code        text primary key check (code ~ '^[A-Z][A-Z0-9_-]{0,19}$'),   -- ex. L10, A16, S13
  bloc        text not null check (char_length(bloc) between 1 and 60),     -- Recette, Dépense FLORE…
  categorie   text check (char_length(categorie) <= 120),
  poste       text not null check (char_length(poste) between 1 and 400),
  pu_ht       numeric(12,2) not null default 0,
  tva         numeric(5,4) not null default 0.2 check (tva between 0 and 1),
  q_objectif  numeric(12,2) not null default 0,
  deja        numeric(12,2) not null default 0,
  source      text not null default 'manuel'
              check (source in ('manuel', 'emplacements', 'partenaires', 'artistes')),
  donnees     jsonb not null default '{}'::jsonb,                -- formule, adulte, tva_2026… (champs du BP)
  ordre       int not null default 0,
  cree_le     timestamptz not null default now(),
  maj_le      timestamptz not null default now(),
  maj_par     text
);

-- ===========================================================================
-- 2. Auteur, date, versions des documents, journal
-- ===========================================================================
create or replace function droits.socle_avant()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.maj_le := now();
  new.maj_par := coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude');
  return new;
end;
$$;

-- Document modifié : l'ancienne version est gardée, le numéro augmente
create or replace function droits.partenaires_docs_versionner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.html is distinct from old.html or new.titre is distinct from old.titre or new.statut is distinct from old.statut then
    insert into public.partenaires_docs_versions (doc_id, version, titre, html, statut, maj_le, maj_par)
    values (old.id, old.version, old.titre, old.html, old.statut, old.maj_le, old.maj_par)
    on conflict (doc_id, version) do nothing;
    new.version := old.version + 1;
  end if;
  return new;
end;
$$;

-- Journal sans le contenu lourd (html) : qui, quoi, quelle ligne
create or replace function droits.socle_journal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui     text := coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude');
  v_ligne   jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  v_details jsonb;
begin
  if tg_op = 'UPDATE' then
    select jsonb_object_agg(n.cle, case when n.cle in ('html', 'donnees', 'fiche_tech', 'horaires') then '"(modifié)"'::jsonb else n.valeur end)
      into v_details
      from jsonb_each(to_jsonb(new)) as n(cle, valeur)
     where n.cle not in ('maj_le', 'maj_par', 'version')
       and (to_jsonb(old) -> n.cle) is distinct from n.valeur;
    if v_details is null then return null; end if;
  else
    v_details := v_ligne - 'html' - 'donnees' - 'fiche_tech' - 'horaires';
  end if;
  v_details := jsonb_strip_nulls(jsonb_build_object(
                 'id', v_ligne -> 'id', 'code', v_ligne -> 'code', 'slug', v_ligne -> 'slug',
                 'nom', v_ligne -> 'nom', 'titre', v_ligne -> 'titre')) || v_details;
  insert into public.journal (exposant_id, qui, action, section, details)
  values (null, v_qui, case tg_op when 'INSERT' then 'ajout' when 'UPDATE' then 'modification' else 'suppression' end,
          tg_table_name, v_details);
  return null;
end;
$$;

do $$
declare t text;
begin
  foreach t in array array['partenaires', 'partenaires_docs', 'livrables', 'invites', 'artistes', 'artistes_couts', 'budget_lignes'] loop
    execute format('create trigger %I before insert or update on public.%I for each row execute function droits.socle_avant()', t || '_avant', t);
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function droits.socle_journal()', t || '_journal', t);
  end loop;
end $$;
create trigger partenaires_docs_versions before update on public.partenaires_docs
  for each row execute function droits.partenaires_docs_versionner();

-- ===========================================================================
-- 3. Qui peut quoi (RLS) : la base décide, pas l'écran
-- ===========================================================================
alter table public.partenaires               enable row level security;
alter table public.partenaires_docs          enable row level security;
alter table public.partenaires_docs_versions enable row level security;
alter table public.livrables                 enable row level security;
alter table public.invites                   enable row level security;
alter table public.artistes                  enable row level security;
alter table public.artistes_couts            enable row level security;
alter table public.budget_lignes             enable row level security;

-- Partenaires : toute la rubrique, ou ce partenaire précis (cible = slug)
create policy partenaires_lecture on public.partenaires for select to authenticated
  using ((select public.peut('partenaires', 'lecture')) or public.peut('partenaires', 'lecture', slug));
create policy partenaires_ajout on public.partenaires for insert to authenticated
  with check ((select public.peut('partenaires', 'ecriture')));
create policy partenaires_modif on public.partenaires for update to authenticated
  using ((select public.peut('partenaires', 'ecriture')) or public.peut('partenaires', 'ecriture', slug))
  with check ((select public.peut('partenaires', 'ecriture')) or public.peut('partenaires', 'ecriture', slug));
create policy partenaires_suppr on public.partenaires for delete to authenticated
  using ((select public.est_admin_complet()));

create or replace function droits.partenaire_permis(p_id uuid, p_niveau text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.partenaires p
                  where p.id = p_id and (droits.peut('partenaires', p_niveau) or droits.peut('partenaires', p_niveau, p.slug)));
$$;

create policy partenaires_docs_lecture on public.partenaires_docs for select to authenticated
  using (droits.partenaire_permis(partenaire_id, 'lecture'));
create policy partenaires_docs_ajout on public.partenaires_docs for insert to authenticated
  with check (droits.partenaire_permis(partenaire_id, 'ecriture'));
create policy partenaires_docs_modif on public.partenaires_docs for update to authenticated
  using (droits.partenaire_permis(partenaire_id, 'ecriture')) with check (droits.partenaire_permis(partenaire_id, 'ecriture'));
create policy partenaires_docs_suppr on public.partenaires_docs for delete to authenticated
  using ((select public.est_admin_complet()));

create policy partenaires_docs_versions_lecture on public.partenaires_docs_versions for select to authenticated
  using (exists (select 1 from public.partenaires_docs d where d.id = doc_id and droits.partenaire_permis(d.partenaire_id, 'lecture')));

create policy livrables_lecture on public.livrables for select to authenticated
  using (droits.partenaire_permis(partenaire_id, 'lecture'));
create policy livrables_ajout on public.livrables for insert to authenticated
  with check (droits.partenaire_permis(partenaire_id, 'ecriture'));
create policy livrables_modif on public.livrables for update to authenticated
  using (droits.partenaire_permis(partenaire_id, 'ecriture')) with check (droits.partenaire_permis(partenaire_id, 'ecriture'));
create policy livrables_suppr on public.livrables for delete to authenticated
  using (droits.partenaire_permis(partenaire_id, 'ecriture'));

create policy invites_lecture on public.invites for select to authenticated using ((select public.peut('invitations', 'lecture')));
create policy invites_ajout on public.invites for insert to authenticated with check ((select public.peut('invitations', 'ecriture')));
create policy invites_modif on public.invites for update to authenticated
  using ((select public.peut('invitations', 'ecriture'))) with check ((select public.peut('invitations', 'ecriture')));
create policy invites_suppr on public.invites for delete to authenticated using ((select public.peut('invitations', 'ecriture')));

create policy artistes_lecture on public.artistes for select to authenticated
  using ((select public.peut('artistes', 'lecture')) or (select public.peut('technique', 'lecture')));
create policy artistes_ajout on public.artistes for insert to authenticated with check ((select public.peut('artistes', 'ecriture')));
create policy artistes_modif on public.artistes for update to authenticated
  using ((select public.peut('artistes', 'ecriture'))) with check ((select public.peut('artistes', 'ecriture')));
create policy artistes_suppr on public.artistes for delete to authenticated using ((select public.est_admin_complet()));

-- Les montants des artistes : rubrique artistes_contrats (ou compta en lecture)
create policy artistes_couts_lecture on public.artistes_couts for select to authenticated
  using ((select public.peut('artistes_contrats', 'lecture')) or (select public.peut('compta', 'lecture')));
create policy artistes_couts_ajout on public.artistes_couts for insert to authenticated
  with check ((select public.peut('artistes_contrats', 'ecriture')));
create policy artistes_couts_modif on public.artistes_couts for update to authenticated
  using ((select public.peut('artistes_contrats', 'ecriture'))) with check ((select public.peut('artistes_contrats', 'ecriture')));
create policy artistes_couts_suppr on public.artistes_couts for delete to authenticated
  using ((select public.peut('artistes_contrats', 'ecriture')));

create policy budget_lignes_lecture on public.budget_lignes for select to authenticated using ((select public.peut('compta', 'lecture')));
create policy budget_lignes_ajout on public.budget_lignes for insert to authenticated with check ((select public.peut('compta', 'ecriture')));
create policy budget_lignes_modif on public.budget_lignes for update to authenticated
  using ((select public.peut('compta', 'ecriture'))) with check ((select public.peut('compta', 'ecriture')));
create policy budget_lignes_suppr on public.budget_lignes for delete to authenticated using ((select public.peut('compta', 'ecriture')));

-- Journal : l'historique de ces rubriques n'est lu que par l'admin complet
create policy journal_socle_admin_seul on public.journal as restrictive for select to authenticated
  using ((select public.est_admin_complet()) or coalesce(section, '') not in
         ('partenaires', 'partenaires_docs', 'livrables', 'invites', 'artistes', 'artistes_couts', 'budget_lignes'));

-- ===========================================================================
-- 4. Le réel, calculé à partir de la base (pour le BP et le tableau de bord)
-- ===========================================================================
create or replace function public.budget_reel()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_prix numeric := (select prix_ticket_ht from public.parametres limit 1);
begin
  if not (droits.peut('compta', 'lecture') or droits.peut('tableau', 'lecture')) then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'calcule_le', now(),
    'stands', (
      select jsonb_build_object(
        'prix_ht', v_prix,
        'total', count(*) filter (where m.statut <> 'retire'),
        'libres', count(*) filter (where m.statut = 'libre'),
        'en_option', count(*) filter (where m.statut = 'option'),
        'attribues', count(*) filter (where m.statut in ('attribue', 'reserve')),
        'payes', count(*) filter (where m.statut in ('attribue', 'reserve') and e.facture_ticket = 'payee'),
        'montant_paye_ht', coalesce(v_prix, 0) * count(*) filter (where m.statut in ('attribue', 'reserve') and e.facture_ticket = 'payee'),
        'par_hall', (select coalesce(jsonb_object_agg(h.hall, h.n), '{}'::jsonb)
                       from (select hall, count(*) n from public.emplacements
                              where type = 'exposant' and statut <> 'retire' group by hall) h))
        from public.emplacements m left join public.exposants e on e.id = m.exposant_id
       where m.type = 'exposant'),
    'partenaires', (
      select jsonb_build_object(
        'signes', count(*) filter (where statut = 'signe'),
        'montant_signe_ht', coalesce(sum(montant_ht) filter (where statut = 'signe'), 0),
        'en_cours', count(*) filter (where statut in ('proposition', 'negociation')),
        'montant_en_cours_ht', coalesce(sum(montant_ht) filter (where statut in ('proposition', 'negociation')), 0),
        'par_palier', (select coalesce(jsonb_object_agg(x.palier, x.m), '{}'::jsonb)
                         from (select coalesce(palier, 'autre') palier, sum(montant_ht) m from public.partenaires
                                where statut = 'signe' group by 1) x))
        from public.partenaires),
    'artistes', (
      select jsonb_build_object(
        'confirmes', (select count(*) from public.artistes where statut in ('confirme', 'contrat_signe')),
        'cout_compte_ht', coalesce(sum(montant_ht) filter (where compte and categorie <> 'reserve'), 0),
        'reserve_ht', coalesce(sum(montant_ht) filter (where compte and categorie = 'reserve'), 0),
        'a_chiffrer', count(*) filter (where montant_ht is null and compte))
        from public.artistes_couts)
  );
end;
$$;

-- ===========================================================================
-- 5. Droits explicites (anon : rien), temps réel
-- ===========================================================================
revoke execute on function droits.socle_avant(), droits.partenaires_docs_versionner(), droits.socle_journal(),
  droits.partenaire_permis(uuid, text), public.budget_reel() from public, anon;
grant execute on function droits.partenaire_permis(uuid, text), public.budget_reel() to authenticated;

grant select, insert, update, delete on public.partenaires, public.partenaires_docs, public.livrables, public.invites,
  public.artistes, public.artistes_couts, public.budget_lignes to authenticated;
grant select on public.partenaires_docs_versions to authenticated;
grant all on public.partenaires, public.partenaires_docs, public.partenaires_docs_versions, public.livrables,
  public.invites, public.artistes, public.artistes_couts, public.budget_lignes to service_role;
grant execute on function public.budget_reel() to service_role;

alter publication supabase_realtime add table public.partenaires, public.partenaires_docs, public.livrables,
  public.invites, public.artistes, public.artistes_couts, public.budget_lignes;
