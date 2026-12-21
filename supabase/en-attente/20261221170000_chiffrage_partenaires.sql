-- FLORE 2027 · QG · Chiffrage des espaces et activations partenaires (demande de Morgan du 21/12/2026 : « automatiser
-- un chiffrage en fonction de notre plan, aller chercher des catalogues en ligne de prix »).
--
-- chiffrage_prix     le catalogue des prix sources : un article, son unité, son prix HT et d'où il vient (devis reçu,
--                    grille du site, prix public en ligne, estimation), avec son lien et sa date. Un article relié à
--                    une option Ainterexpo (ainterexpo_code) reprend le coût de cette option à chaque actualisation.
-- chiffrages         un chiffrage par partenaire et par version : l'espace du plan (projet ImplantCAD, zone, surface,
--                    mesures relevées), le coefficient par défaut, le statut, les hypothèses montrées à la marque.
-- chiffrage_lignes   une ligne = une quantité × un coût unitaire HT, avec sa source et sa date. Prix proposé = coût ×
--                    coefficient (celui de la ligne, sinon celui du chiffrage), ou un prix saisi. La règle (regle) dit
--                    comment l'écran recalcule la quantité depuis le plan (surface de la zone, paravents, objets…).
-- chiffrage_totaux   (vue) coût pour FLORE, prix proposé et marge, pour la base et pour les options retenues,
--                    et la part du coût qui reste une estimation.
--
-- Tous les montants sont HT. Aucun nom de partenaire ni aucun prix dans ce fichier : tout est saisi en base.
-- Lecture et écriture : la rubrique partenaires sans cible. Une personne qui n'a accès qu'à un partenaire (cible)
-- ne voit ni les coûts ni les marges. Suppression : admin complet. La marque ne lit jamais ces tables : son espace
-- passe par ses propres fonctions, qui n'y touchent pas. Rien n'est envoyé : un chiffrage se montre en aperçu.

-- ===========================================================================
-- 1. Tables
-- ===========================================================================
create table public.chiffrage_prix (
  id              uuid primary key default gen_random_uuid(),
  code            text not null unique check (code ~ '^[a-z0-9_]{2,60}$'),
  poste           text not null check (poste in ('structure', 'sol', 'mobilier', 'decor', 'plv', 'lumiere_son',
                                                 'electricite', 'main_oeuvre', 'transport', 'divers')),
  libelle         text not null check (char_length(btrim(libelle)) between 2 and 200),
  detail          text check (char_length(detail) <= 600),
  unite           text not null check (unite in ('piece', 'm2', 'ml', 'forfait', 'jour', 'heure', 'lot')),
  prix_ht         numeric(12, 2) check (prix_ht >= 0),
  fournisseur     text check (char_length(fournisseur) <= 120),
  source          text check (char_length(source) <= 300),
  lien            text check (lien is null or (lien ~ '^https://' and char_length(lien) <= 600)),
  date_prix       date,
  nature          text not null default 'estime' check (nature in ('devis', 'grille', 'public', 'estime')),
  ainterexpo_code text references public.ainterexpo_articles (code) on delete set null,
  achat           boolean not null default false,
  actif           boolean not null default true,
  note            text check (char_length(note) <= 1000),
  cree_le         timestamptz not null default now(),
  maj_le          timestamptz not null default now(),
  maj_par         text
);
comment on table public.chiffrage_prix is 'Chiffrage : catalogue des prix sources (HT), avec fournisseur, source, lien, date et nature du prix.';
comment on column public.chiffrage_prix.nature is 'devis : devis reçu ; grille : grille du site (Ainterexpo) ; public : prix public en ligne ; estime : estimation FLORE.';
comment on column public.chiffrage_prix.achat is 'Vrai : article acheté (il reste au partenaire ou à FLORE après le festival). Faux : location.';

create table public.chiffrages (
  id            uuid primary key default gen_random_uuid(),
  partenaire_id uuid not null references public.partenaires (id) on delete cascade,
  titre         text not null check (char_length(btrim(titre)) between 2 and 160),
  espace        jsonb not null default '{}'::jsonb check (jsonb_typeof(espace) = 'object'),
  coef_defaut   numeric(5, 3) not null default 1.25 check (coef_defaut between 1 and 5),
  statut        text not null default 'brouillon' check (statut in ('brouillon', 'a_valider', 'valide', 'envoye', 'archive')),
  version       integer not null default 1 check (version between 1 and 999),
  hypotheses    text check (char_length(hypotheses) <= 4000),
  notes         text check (char_length(notes) <= 4000),
  valide_par    text,
  valide_le     timestamptz,
  cree_le       timestamptz not null default now(),
  maj_le        timestamptz not null default now(),
  maj_par       text
);
comment on table public.chiffrages is 'Chiffrage d''un espace ou d''une activation partenaire (en-tête). Montants HT, dans chiffrage_lignes.';
comment on column public.chiffrages.espace is 'Espace du plan : projet ImplantCAD, révision, zone, libellé, surface et mesures relevées au dernier calcul.';
comment on column public.chiffrages.hypotheses is 'Conditions montrées dans la version pour la marque (une par ligne).';
comment on column public.chiffrages.notes is 'Notes internes, jamais montrées à la marque.';
create index chiffrages_partenaire on public.chiffrages (partenaire_id);

create table public.chiffrage_lignes (
  id               uuid primary key default gen_random_uuid(),
  chiffrage_id     uuid not null references public.chiffrages (id) on delete cascade,
  ordre            integer not null default 0,
  poste            text not null check (poste in ('structure', 'sol', 'mobilier', 'decor', 'plv', 'lumiere_son',
                                                  'electricite', 'main_oeuvre', 'transport', 'divers')),
  zone             text check (char_length(zone) <= 80),
  designation      text not null check (char_length(btrim(designation)) between 2 and 200),
  detail           text check (char_length(detail) <= 600),
  quantite         numeric(12, 2) not null default 1 check (quantite >= 0),
  unite            text not null check (unite in ('piece', 'm2', 'ml', 'forfait', 'jour', 'heure', 'lot')),
  regle            text check (regle ~ '^(fixe|surface|paravents|compte:.{2,60}|surface_de:.{2,60}|longueur:.{2,60}|perimetre:.{2,60}|pourcent:[0-9]{1,2}(\.[0-9])?)$'),
  facteur          numeric(10, 3) not null default 1 check (facteur >= 0),
  prix_id          uuid references public.chiffrage_prix (id) on delete set null,
  cout_unitaire_ht numeric(12, 2) not null default 0 check (cout_unitaire_ht >= 0),
  source           text check (char_length(source) <= 300),
  lien             text check (lien is null or (lien ~ '^https://' and char_length(lien) <= 600)),
  date_prix        date,
  nature           text not null default 'estime' check (nature in ('devis', 'grille', 'public', 'estime', 'interne')),
  fige             boolean not null default false,
  coef             numeric(5, 3) check (coef is null or coef between 0 and 5),
  prix_unitaire_ht numeric(12, 2) check (prix_unitaire_ht >= 0),
  optionnel        boolean not null default false,
  inclus           boolean not null default true,
  note             text check (char_length(note) <= 1000),
  cree_le          timestamptz not null default now(),
  maj_le           timestamptz not null default now(),
  maj_par          text
);
comment on table public.chiffrage_lignes is 'Ligne de chiffrage : quantité × coût unitaire HT, source et date ; prix proposé = coût × coefficient, ou prix saisi.';
comment on column public.chiffrage_lignes.regle is 'Calcul de la quantité depuis le plan : fixe, surface, paravents, compte:<libellé>, surface_de:<libellé>, longueur:<libellé>, perimetre:<libellé>, pourcent:<n> (coût = n % des autres lignes), × facteur.';
comment on column public.chiffrage_lignes.fige is 'Vrai : le coût saisi est gardé à l''actualisation des prix.';
comment on column public.chiffrage_lignes.nature is 'Comme chiffrage_prix.nature, plus interne (travail de l''équipe FLORE, sans facture).';
comment on column public.chiffrage_lignes.optionnel is 'Ligne en option : comptée à part, seulement si inclus est vrai.';
create index chiffrage_lignes_chiffrage on public.chiffrage_lignes (chiffrage_id, ordre);

-- Auteur et date de chaque modification, puis journal (mêmes déclencheurs que le socle partenaires)
do $$
declare t text;
begin
  foreach t in array array['chiffrage_prix', 'chiffrages', 'chiffrage_lignes'] loop
    execute format('create trigger %I before insert or update on public.%I for each row execute function droits.socle_avant()', t || '_avant', t);
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function droits.socle_journal()', t || '_journal', t);
  end loop;
end $$;

-- Validation : seul l'admin complet valide un chiffrage (ou le note envoyé) ; la base note qui et quand.
-- Un chiffrage validé ou envoyé est gelé : on peut seulement changer son statut ou ses notes internes ;
-- pour le modifier, on le repasse en brouillon (la validation tombe) ou on le duplique en nouvelle version.
create or replace function droits.chiffrage_statut()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_cle boolean := coalesce(current_setting('role', true), '') = 'service_role';
begin
  if new.statut in ('valide', 'envoye') and (tg_op = 'INSERT' or old.statut is distinct from new.statut) then
    if not (v_cle or public.est_admin_complet()) then
      raise exception 'Seul l''admin complet valide un chiffrage ou le note envoyé.' using errcode = '42501';
    end if;
    if new.statut = 'valide' or new.valide_le is null then
      new.valide_par := coalesce(public.email_connecte(), new.valide_par, 'claude');
      new.valide_le  := now();
    end if;
  elsif new.statut in ('brouillon', 'a_valider') then
    new.valide_par := null;
    new.valide_le  := null;
  end if;
  if tg_op = 'UPDATE' and old.statut in ('valide', 'envoye') and not v_cle
     and (new.titre, new.espace, new.coef_defaut, new.hypotheses, new.version, new.partenaire_id)
         is distinct from (old.titre, old.espace, old.coef_defaut, old.hypotheses, old.version, old.partenaire_id) then
    raise exception 'Chiffrage validé : repassez-le en brouillon ou dupliquez-le pour le modifier.' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger chiffrages_statut before insert or update on public.chiffrages
  for each row execute function droits.chiffrage_statut();

create or replace function droits.chiffrage_lignes_gel()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(current_setting('role', true), '') <> 'service_role'
     and exists (select 1 from public.chiffrages c
                  where c.id in (coalesce(new.chiffrage_id, old.chiffrage_id), coalesce(old.chiffrage_id, new.chiffrage_id))
                    and c.statut in ('valide', 'envoye')) then
    raise exception 'Chiffrage validé : repassez-le en brouillon ou dupliquez-le pour modifier ses lignes.' using errcode = '42501';
  end if;
  return coalesce(new, old);
end;
$$;
revoke all on function droits.chiffrage_statut(), droits.chiffrage_lignes_gel() from public, anon, authenticated;
create trigger chiffrage_lignes_gel before insert or update or delete on public.chiffrage_lignes
  for each row execute function droits.chiffrage_lignes_gel();

-- ===========================================================================
-- 2. Qui peut quoi (RLS) : partenaires sans cible, suppression par l'admin complet
-- ===========================================================================
alter table public.chiffrage_prix   enable row level security;
alter table public.chiffrages       enable row level security;
alter table public.chiffrage_lignes enable row level security;

create policy chiffrage_prix_lecture on public.chiffrage_prix for select to authenticated
  using ((select public.peut('partenaires', 'lecture')));
create policy chiffrage_prix_ajout on public.chiffrage_prix for insert to authenticated
  with check ((select public.peut('partenaires', 'ecriture')));
create policy chiffrage_prix_modif on public.chiffrage_prix for update to authenticated
  using ((select public.peut('partenaires', 'ecriture'))) with check ((select public.peut('partenaires', 'ecriture')));
create policy chiffrage_prix_suppr on public.chiffrage_prix for delete to authenticated
  using ((select public.est_admin_complet()));

create policy chiffrages_lecture on public.chiffrages for select to authenticated
  using ((select public.peut('partenaires', 'lecture')));
create policy chiffrages_ajout on public.chiffrages for insert to authenticated
  with check ((select public.peut('partenaires', 'ecriture')));
create policy chiffrages_modif on public.chiffrages for update to authenticated
  using ((select public.peut('partenaires', 'ecriture'))) with check ((select public.peut('partenaires', 'ecriture')));
create policy chiffrages_suppr on public.chiffrages for delete to authenticated
  using ((select public.est_admin_complet()));

create policy chiffrage_lignes_lecture on public.chiffrage_lignes for select to authenticated
  using ((select public.peut('partenaires', 'lecture')));
create policy chiffrage_lignes_ajout on public.chiffrage_lignes for insert to authenticated
  with check ((select public.peut('partenaires', 'ecriture')));
create policy chiffrage_lignes_modif on public.chiffrage_lignes for update to authenticated
  using ((select public.peut('partenaires', 'ecriture'))) with check ((select public.peut('partenaires', 'ecriture')));
create policy chiffrage_lignes_suppr on public.chiffrage_lignes for delete to authenticated
  using ((select public.peut('partenaires', 'ecriture')));

grant select, insert, update, delete on public.chiffrage_prix, public.chiffrages, public.chiffrage_lignes to authenticated;
grant all on public.chiffrage_prix, public.chiffrages, public.chiffrage_lignes to service_role;

-- ===========================================================================
-- 3. Totaux : coût pour FLORE, prix proposé, marge (base, options retenues, part estimée)
-- ===========================================================================
create view public.chiffrage_totaux with (security_invoker = true) as
with l as (
  select l.chiffrage_id, l.optionnel, l.inclus, l.nature,
         round(l.quantite * l.cout_unitaire_ht, 2) as cout,
         round(l.quantite * coalesce(l.prix_unitaire_ht, round(l.cout_unitaire_ht * coalesce(l.coef, c.coef_defaut), 2)), 2) as prix
    from public.chiffrage_lignes l
    join public.chiffrages c on c.id = l.chiffrage_id
)
select c.id as chiffrage_id,
       coalesce(sum(l.cout) filter (where not l.optionnel), 0)              as cout_base_ht,
       coalesce(sum(l.prix) filter (where not l.optionnel), 0)              as prix_base_ht,
       coalesce(sum(l.cout) filter (where l.optionnel and l.inclus), 0)     as cout_options_ht,
       coalesce(sum(l.prix) filter (where l.optionnel and l.inclus), 0)     as prix_options_ht,
       coalesce(sum(l.cout) filter (where not l.optionnel or l.inclus), 0)  as cout_ht,
       coalesce(sum(l.prix) filter (where not l.optionnel or l.inclus), 0)  as prix_ht,
       coalesce(sum(l.prix - l.cout) filter (where not l.optionnel or l.inclus), 0) as marge_ht,
       coalesce(sum(l.cout) filter (where (not l.optionnel or l.inclus) and l.nature = 'estime'), 0) as cout_estime_ht,
       count(l.*)::int as lignes
  from public.chiffrages c
  left join l on l.chiffrage_id = c.id
 group by c.id;
comment on view public.chiffrage_totaux is 'Chiffrage : coût pour FLORE, prix proposé et marge (HT), base et options retenues, part du coût estimée.';
grant select on public.chiffrage_totaux to authenticated;
grant select on public.chiffrage_totaux to service_role;

-- ===========================================================================
-- 4. Actualiser les prix : catalogue relié à Ainterexpo, puis lignes reliées au catalogue (sauf lignes figées)
-- ===========================================================================
create or replace function public.chiffrage_actualiser(p_chiffrage uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n integer;
begin
  if not public.peut('partenaires', 'ecriture') then
    raise exception 'Actualiser un chiffrage demande l''écriture sur les partenaires.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.chiffrages where id = p_chiffrage) then
    raise exception 'Chiffrage introuvable.' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.chiffrages where id = p_chiffrage and statut in ('valide', 'envoye')) then
    raise exception 'Chiffrage validé : ses prix ne bougent plus. Dupliquez-le pour l''actualiser.' using errcode = '42501';
  end if;
  -- 1. Les prix reliés à une option Ainterexpo reprennent le coût de l'option (prix du site pour FLORE)
  update public.chiffrage_prix p
     set prix_ht   = a.cout_ht,
         date_prix = (a.maj_le at time zone 'Europe/Paris')::date,
         nature    = case when a.statut = 'confirme' then 'grille' else 'estime' end,
         source    = 'Options Ainterexpo : ' || a.libelle || case when a.statut = 'confirme' then ' (confirmé par le site)' else ' (à confirmer par le site)' end
    from public.ainterexpo_articles a
   where a.code = p.ainterexpo_code
     and a.cout_ht is not null
     and p.id in (select prix_id from public.chiffrage_lignes where chiffrage_id = p_chiffrage and prix_id is not null)
     and (p.prix_ht is distinct from a.cout_ht or p.nature is distinct from (case when a.statut = 'confirme' then 'grille' else 'estime' end));
  -- 2. Les lignes reliées au catalogue reprennent le prix, la source, le lien, la date et la nature
  update public.chiffrage_lignes l
     set cout_unitaire_ht = p.prix_ht,
         source           = p.source,
         lien             = p.lien,
         date_prix        = p.date_prix,
         nature           = p.nature
    from public.chiffrage_prix p
   where l.chiffrage_id = p_chiffrage
     and p.id = l.prix_id
     and not l.fige
     and p.prix_ht is not null
     and (l.cout_unitaire_ht, l.source, l.lien, l.date_prix, l.nature)
         is distinct from (p.prix_ht, p.source, p.lien, p.date_prix, p.nature);
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
comment on function public.chiffrage_actualiser(uuid) is 'Reprend les prix du catalogue (et des options Ainterexpo reliées) dans les lignes non figées d''un chiffrage ; rend le nombre de lignes changées.';
revoke all on function public.chiffrage_actualiser(uuid) from public, anon;
grant execute on function public.chiffrage_actualiser(uuid) to authenticated;

-- ===========================================================================
-- 5. Dupliquer un chiffrage (même partenaire : version suivante ; autre partenaire : version 1)
-- ===========================================================================
create or replace function public.chiffrage_dupliquer(p_chiffrage uuid, p_partenaire uuid default null, p_titre text default null)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_src public.chiffrages;
  v_id  uuid;
  v_p   uuid;
begin
  select * into v_src from public.chiffrages where id = p_chiffrage;
  if not found then raise exception 'Chiffrage introuvable.' using errcode = 'P0002'; end if;
  v_p := coalesce(p_partenaire, v_src.partenaire_id);
  insert into public.chiffrages (partenaire_id, titre, espace, coef_defaut, statut, version, hypotheses, notes)
  values (v_p, coalesce(nullif(btrim(p_titre), ''), v_src.titre), v_src.espace, v_src.coef_defaut, 'brouillon',
          case when v_p = v_src.partenaire_id
               then (select coalesce(max(version), 0) + 1 from public.chiffrages where partenaire_id = v_p)
               else 1 end,
          v_src.hypotheses, v_src.notes)
  returning id into v_id;
  insert into public.chiffrage_lignes (chiffrage_id, ordre, poste, zone, designation, detail, quantite, unite, regle, facteur,
                                       prix_id, cout_unitaire_ht, source, lien, date_prix, nature, fige, coef, prix_unitaire_ht,
                                       optionnel, inclus, note)
  select v_id, ordre, poste, zone, designation, detail, quantite, unite, regle, facteur,
         prix_id, cout_unitaire_ht, source, lien, date_prix, nature, fige, coef, prix_unitaire_ht, optionnel, inclus, note
    from public.chiffrage_lignes where chiffrage_id = p_chiffrage;
  return v_id;
end;
$$;
comment on function public.chiffrage_dupliquer(uuid, uuid, text) is 'Copie un chiffrage et ses lignes (brouillon) pour le même partenaire (version suivante) ou un autre.';
revoke all on function public.chiffrage_dupliquer(uuid, uuid, text) from public, anon;
grant execute on function public.chiffrage_dupliquer(uuid, uuid, text) to authenticated;
