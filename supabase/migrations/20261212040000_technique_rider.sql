-- FLORE 2027 · QG · Technique : rider modifiable par le DT, riders des artistes, bilan de puissance
-- Onglet Technique de admin.flore-festival.fr (vue native #/technique/rider, assets/artistes-rider.js du dépôt flore-admin).
--
-- Pourquoi. Le rider technique global est un document figé : un JSON écrit à la main dans outils_docs
-- (« technique-rider »). Le directeur technique (DT) ne peut ni cocher un point ouvert, ni changer le statut d'un
-- matériel, et la page affiche toujours « Version 1 du 28/11/2026 ». Il ne lit pas non plus le rider de chaque artiste :
-- fiche_tech est dans la table artistes, fermée à la technique parce que ses notes contiennent des échéances de
-- paiement. Enfin, il n'a aucun bilan de puissance face à la capacité électrique du Hall A.
--
--   technique_points       les points ouverts du rider (colonnes Point, Artiste, Action, Échéance du document actuel) :
--                          texte, action, état ouvert ou fait (date et auteur calculés), prioritaire, échéance (date,
--                          ou repère écrit quand il n'y a pas de date), responsable, artistes liés (identifiants)
--   technique_materiel     le matériel (colonnes Poste, Besoin maximum, Demandé par, Devis du prestataire, Statut) :
--                          libellé, quantité, demandé par, prestataire, prévu par le prestataire, statut, note, et
--                          puissance (kW) avec son hall pour le bilan électrique (scène, régies)
--   technique_rider        une seule ligne : version et date calculées (une version de plus par enregistrement, quel
--                          que soit le nombre de lignes changées), état provisoire ou définitif, capacité par hall (kW)
--   artistes_fiches_tech() le rider de chaque artiste (fiche_tech, heures d'arrivée et d'installation) pour la technique,
--                          sans notes ni données libres, sans aucune ligne qui contient un montant ou parle d'argent
--                          (cachet, coût, frais, défraiement, rémunération, acompte…)
--   technique_puissance()  les kW des emplacements du plan publié par hall et par type (technique et plan), plus le
--                          matériel technique qui a une puissance (technique seulement) : jamais d'exposant ni de montant
--   technique_historique() le journal du rider, y compris les changements du document de la direction technique,
--                          lisible par la rubrique technique (le journal général reste à l'admin)
--   droits.contient_montant(texte) le repérage des montants, commun au rider et aux fiches (réutilisable ailleurs)
--
-- Aucun montant dans le rider : son PDF part chez le prestataire scène et chez les équipes son des artistes. Un montant
-- écrit dans un point ou une ligne de matériel est refusé (il va dans le BP), qu'il soit séparé ou collé au chiffre
-- (« 450 € », « 1200HT », « 450euros », « 800 CHF », « $500 », « cachet 800 »). Jamais d'IBAN.
-- La version imprimée sur les PDF ne repart jamais de 1 : la ligne du rider ne se supprime pas, et les dates de
-- création ne se saisissent pas.
-- Lecture : rubrique technique. Écriture : technique en écriture (directement dans les tables, la base contrôle).
-- Anon : rien. Personne n'a accès à rien tant que Morgan ne l'a pas ajouté dans l'onglet Accès ; rien n'est envoyé.
-- Le reste du document (informations générales, contacts, principes, patchs, synthèse plateau, notes du planning)
-- reste dans outils_docs « technique-rider » : le modifier compte aussi comme une nouvelle version du rider.
-- Les tables sont créées vides (dépôt public) : la reprise du document actuel se fait par script local, hors dépôt.

-- ===========================================================================
-- 1. Tables
-- ===========================================================================
create table public.technique_rider (
  id                   text primary key default 'vigueur' check (id = 'vigueur'),
  etat                 text not null default 'provisoire' check (etat in ('provisoire', 'definitif')),
  capacites_kw         jsonb not null default '{}'::jsonb check (jsonb_typeof(capacites_kw) = 'object'),
                       -- { "A": <kW>, "B": <kW> } : puissance disponible par hall, à comparer à technique_puissance()
  version              integer not null default 1 check (version >= 1),         -- calculée, jamais saisie
  derniere_transaction bigint,                                                  -- interne : une version par enregistrement
  cree_le              timestamptz not null default now(),
  maj_le               timestamptz not null default now(),                      -- date de la version
  maj_par              text
);

create table public.technique_points (
  id            uuid primary key default gen_random_uuid(),
  texte         text not null check (char_length(btrim(texte)) between 1 and 400),   -- le point : « Backline de … »
  action        text check (char_length(action) <= 1000),                           -- ce qu'il faut faire
  etat          text not null default 'ouvert' check (etat in ('ouvert', 'fait')),
  prioritaire   boolean not null default false,                                      -- à traiter en premier
  echeance      date,
  echeance_note text check (char_length(echeance_note) <= 200),   -- repère sans date : « Avant la signature du contrat »
  responsable   text check (char_length(responsable) <= 160),
  artistes      uuid[] not null default '{}' check (cardinality(artistes) <= 20),     -- identifiants de public.artistes
  fait_le       timestamptz,                                                         -- calculés au passage à « fait »
  fait_par      text,
  ordre         integer not null default 0,
  cree_le       timestamptz not null default now(),
  maj_le        timestamptz not null default now(),
  maj_par       text,
  check ((etat = 'fait') = (fait_le is not null))
);
create index technique_points_ordre on public.technique_points (etat, ordre);
create index technique_points_artistes on public.technique_points using gin (artistes);

create table public.technique_materiel (
  id          uuid primary key default gen_random_uuid(),
  libelle     text not null check (char_length(btrim(libelle)) between 1 and 200),   -- le poste : diffusion, console…
  quantite    text check (char_length(quantite) <= 300),       -- besoin maximum : « 4 liaisons sur un même set »
  demande_par text check (char_length(demande_par) <= 600),    -- artistes et exigences de leur fiche technique
  prestataire text check (char_length(prestataire) <= 160),
  prevu       text check (char_length(prevu) <= 300),          -- ce que prévoit le devis du prestataire (modèle, nombre)
  statut      text not null default 'a_prevoir' check (statut in ('a_prevoir', 'a_verifier', 'couvert', 'sans_objet')),
  note        text check (char_length(note) <= 1000),
  kw          numeric(7,2) check (kw is null or (kw >= 0 and kw <= 2000)),            -- puissance électrique estimée
  hall        text check (hall in ('A', 'B', 'C', 'auditorium', 'exterieur', 'autre')),
  ordre       integer not null default 0,
  cree_le     timestamptz not null default now(),
  maj_le      timestamptz not null default now(),
  maj_par     text,
  check (kw is null or hall is not null)
);
create index technique_materiel_ordre on public.technique_materiel (ordre);

-- ===========================================================================
-- 2. Contrôles : aucun montant ni IBAN ; textes vides ramenés à null ; artistes existants ; « fait » daté
-- ===========================================================================
-- Vrai si le texte contient un montant, séparé ou collé au chiffre : « 250 € », « 2 k€ », « 1,2 M€ », « € 90 »,
-- « 1 000 euros », « 450euros », « 300 EUR », « 4 000 HT », « 1200HT », « 800 CHF », « CHF 800 », « $500 », « 50 £ »,
-- « 1200 net », « 800 brut », ou un mot d'argent suivi d'un chiffre : « cachet 800 », « Prix : 300 », « coût 300 »,
-- « défraiement 200 », « acompte 30 ».
-- Pas un montant : « 12 HF et 4 DI », « 2 heures », « 20:05 », « 10 x 5 m à 0,80 m », « 10 HTTP », « 2 eurorack », « 4 kW »,
-- « Devis : 2 consoles », « montants 3 m de structure » (le mot « montant » désigne aussi un élément de structure).
-- (\m, début de mot, ne prend jamais juste après un chiffre : les unités collées se cherchent sans lui.)
create or replace function droits.contient_montant(p_texte text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(p_texte, '') ~* (
       '[0-9][\s\u00a0\u202f]*[km]?[\s\u00a0\u202f]*[€$£]|[€$£][\s\u00a0\u202f]*[0-9]'
    || '|[0-9][\s\u00a0\u202f]*[km]?[\s\u00a0\u202f]*(euros?|eur|usd|ht|ttc|chf|francs?|net|brut)\M'
    || '|\m(eur|usd|chf)[\s\u00a0\u202f]*[0-9]'
    || '|\m(cachet|prix|tarifs?|co[uû]ts?|budgets?|acomptes?|d[ée]fraiements?|r[ée]mun[ée]rations?|honoraires?|factures?)\M'
    || '[\s\u00a0\u202f]*[:=]?[\s\u00a0\u202f]*[0-9]')
$$;

-- Un montant n'a rien à faire dans le rider : il part chez le prestataire et chez les équipes des artistes. Il va dans le BP.
create or replace function droits.technique_refuser(p_textes text)
returns void
language plpgsql
immutable
set search_path = ''
as $$
begin
  if droits.contient_montant(p_textes) then
    raise exception 'Pas de montant dans le rider : il part chez le prestataire et les artistes. Le montant va dans le BP.'
      using errcode = '22023';
  end if;
  if droits.contient_iban(p_textes) then
    raise exception 'Un IBAN ne s''enregistre pas dans la base.' using errcode = '42501';
  end if;
end;
$$;

create or replace function droits.technique_points_controler()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui   text := coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude');
  v_avant uuid[] := '{}';
begin
  -- Date de création : jamais saisie
  if tg_op = 'UPDATE' then
    v_avant := old.artistes;
    new.cree_le := old.cree_le;
  else
    new.cree_le := now();
  end if;
  new.texte         := btrim(new.texte);
  new.action        := nullif(btrim(new.action), '');
  new.echeance_note := nullif(btrim(new.echeance_note), '');
  new.responsable   := nullif(btrim(new.responsable), '');
  -- Artistes liés : un artiste ajouté doit exister (la technique ne lit pas la table artistes : on vérifie ici).
  -- Un artiste déjà lié puis supprimé est retiré sans bloquer l'enregistrement.
  if exists (select 1 from unnest(new.artistes) as x(id)
              where x.id is null
                 or (not (x.id = any (v_avant)) and not exists (select 1 from public.artistes a where a.id = x.id))) then
    raise exception 'Artiste inconnu : choisissez-le dans la liste des artistes.' using errcode = '22023';
  end if;
  new.artistes := coalesce((select array_agg(distinct x.id) from unnest(new.artistes) as x(id)
                             where exists (select 1 from public.artistes a where a.id = x.id)), '{}');
  -- « Fait » : date et auteur calculés ; rouvrir un point les efface
  if new.etat = 'fait' and (tg_op = 'INSERT' or old.etat <> 'fait') then
    new.fait_le := now();
    new.fait_par := v_qui;
  elsif new.etat = 'fait' then
    new.fait_le := old.fait_le;
    new.fait_par := old.fait_par;
  else
    new.fait_le := null;
    new.fait_par := null;
  end if;
  perform droits.technique_refuser(concat_ws(' ', new.texte, new.action, new.echeance_note, new.responsable));
  return new;
end;
$$;

create or replace function droits.technique_materiel_controler()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Date de création : jamais saisie
  if tg_op = 'UPDATE' then
    new.cree_le := old.cree_le;
  else
    new.cree_le := now();
  end if;
  new.libelle     := btrim(new.libelle);
  new.quantite    := nullif(btrim(new.quantite), '');
  new.demande_par := nullif(btrim(new.demande_par), '');
  new.prestataire := nullif(btrim(new.prestataire), '');
  new.prevu       := nullif(btrim(new.prevu), '');
  new.note        := nullif(btrim(new.note), '');
  if new.kw is not null and new.hall is null then
    raise exception 'Puissance : indiquez dans quel hall elle est consommée.' using errcode = '22023';
  end if;
  perform droits.technique_refuser(concat_ws(' ', new.libelle, new.quantite, new.demande_par, new.prestataire, new.prevu, new.note));
  return new;
end;
$$;

-- La ligne du rider : version et date calculées. Une version de plus par transaction (un enregistrement de l'écran),
-- quel que soit le nombre de lignes changées. Un enregistrement direct sans changement ne crée pas de version ;
-- la version et les dates ne se saisissent jamais.
create or replace function droits.technique_rider_avant()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_tx  bigint := txid_current();
  v_qui text := coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude');
begin
  if exists (select 1 from jsonb_each(new.capacites_kw) as c(hall, kw)
              where c.hall not in ('A', 'B', 'C', 'auditorium', 'exterieur', 'autre')
                 or case when jsonb_typeof(c.kw) = 'number' then (c.kw)::numeric not between 0 and 100000 else true end) then
    raise exception 'Capacité : une puissance en kW (nombre positif) pour un hall connu (A, B, C, auditorium, extérieur, autre).'
      using errcode = '22023';
  end if;
  if tg_op = 'INSERT' then
    new.version := 1;
    new.derniere_transaction := v_tx;
    new.cree_le := now();
    new.maj_le := now();
    new.maj_par := v_qui;
    return new;
  end if;
  new.cree_le := old.cree_le;
  if pg_trigger_depth() = 1 and new.etat is not distinct from old.etat and new.capacites_kw is not distinct from old.capacites_kw then
    new.version := old.version;
    new.derniere_transaction := old.derniere_transaction;
    new.maj_le := old.maj_le;
    new.maj_par := old.maj_par;
    return new;
  end if;
  new.version := old.version + case when old.derniere_transaction is distinct from v_tx then 1 else 0 end;
  new.derniere_transaction := v_tx;
  new.maj_le := now();
  new.maj_par := v_qui;
  return new;
end;
$$;

-- Un point, un matériel ou le document de la direction technique change : nouvelle version du rider
create or replace function droits.technique_nouvelle_version()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and (to_jsonb(new) - 'maj_le' - 'maj_par' - 'version') = (to_jsonb(old) - 'maj_le' - 'maj_par' - 'version') then
    return null;
  end if;
  update public.technique_rider set maj_le = now() where id = 'vigueur';
  if not found then
    insert into public.technique_rider (id) values ('vigueur') on conflict (id) do nothing;
  end if;
  return null;
end;
$$;

-- Journal : qui, quoi, quand ; pour une modification, les valeurs nouvelles et, dans « avant », les anciennes ;
-- une suppression garde tout le contenu (rien ne se perd). Les colonnes calculées n'y figurent pas.
create or replace function droits.technique_journal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui     text := coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude');
  v_calc    text[] := array['cree_le', 'maj_le', 'maj_par', 'version', 'derniere_transaction', 'fait_le', 'fait_par'];
  v_nouv    jsonb;
  v_avant   jsonb;
  v_details jsonb;
begin
  if tg_op = 'UPDATE' then
    select jsonb_object_agg(n.cle, n.valeur), jsonb_object_agg(n.cle, to_jsonb(old) -> n.cle)
      into v_nouv, v_avant
      from jsonb_each(to_jsonb(new)) as n(cle, valeur)
     where n.cle <> all (v_calc)
       and (to_jsonb(old) -> n.cle) is distinct from n.valeur;
    if v_nouv is null then return null; end if;
    v_details := jsonb_strip_nulls(jsonb_build_object('id', to_jsonb(new) -> 'id', 'texte', to_jsonb(new) -> 'texte',
                                                      'libelle', to_jsonb(new) -> 'libelle'))
                 || v_nouv || jsonb_build_object('avant', v_avant);
  elsif tg_op = 'INSERT' then
    v_details := jsonb_strip_nulls(to_jsonb(new) - v_calc);
  else
    v_details := jsonb_strip_nulls(to_jsonb(old) - v_calc);
  end if;
  insert into public.journal (exposant_id, qui, action, section, details)
  values (null, v_qui, case tg_op when 'INSERT' then 'ajout' when 'UPDATE' then 'modification' else 'suppression' end,
          tg_table_name, v_details);
  return null;
end;
$$;

-- Un artiste supprimé disparaît des points qui le citaient. Quand une seule instruction supprime plusieurs artistes,
-- ce déclencheur passe une fois par artiste, après la suppression de tous : on retire donc du point chaque
-- identifiant qui n'existe plus (sinon le contrôle des points refuserait l'artiste suivant, déjà supprimé).
create or replace function droits.technique_artiste_supprime()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.technique_points p
     set artistes = coalesce((select array_agg(x.id) from unnest(p.artistes) as x(id)
                               where exists (select 1 from public.artistes a where a.id = x.id)), '{}')
   where old.id = any (p.artistes);
  return null;
end;
$$;

-- La ligne du rider ne se supprime jamais (ni par l'admin, ni par la clé de service) : elle porte la version imprimée
-- sur les PDF, et recréée elle repartirait de la version 1.
create or replace function droits.technique_rider_garder()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'La ligne du rider ne se supprime pas : elle porte la version imprimée sur les PDF.' using errcode = '42501';
end;
$$;

-- Ordre des déclencheurs : contrôle (a…) puis auteur et date (socle_avant), puis journal et version
create trigger technique_points_a_controler before insert or update on public.technique_points
  for each row execute function droits.technique_points_controler();
create trigger technique_points_avant before insert or update on public.technique_points
  for each row execute function droits.socle_avant();
create trigger technique_points_journal after insert or update or delete on public.technique_points
  for each row execute function droits.technique_journal();
create trigger technique_points_version after insert or update or delete on public.technique_points
  for each row execute function droits.technique_nouvelle_version();

create trigger technique_materiel_a_controler before insert or update on public.technique_materiel
  for each row execute function droits.technique_materiel_controler();
create trigger technique_materiel_avant before insert or update on public.technique_materiel
  for each row execute function droits.socle_avant();
create trigger technique_materiel_journal after insert or update or delete on public.technique_materiel
  for each row execute function droits.technique_journal();
create trigger technique_materiel_version after insert or update or delete on public.technique_materiel
  for each row execute function droits.technique_nouvelle_version();

create trigger technique_rider_avant before insert or update on public.technique_rider
  for each row execute function droits.technique_rider_avant();
create trigger technique_rider_journal after insert or update or delete on public.technique_rider
  for each row execute function droits.technique_journal();
create trigger technique_rider_garder before delete on public.technique_rider
  for each row execute function droits.technique_rider_garder();
create trigger technique_rider_garder_vider before truncate on public.technique_rider
  for each statement execute function droits.technique_rider_garder();

-- Le document de la direction technique (outils_docs « technique-rider ») fait partie du rider
create trigger outils_docs_technique_version after insert or update on public.outils_docs
  for each row when (new.outil = 'technique-rider') execute function droits.technique_nouvelle_version();
create trigger outils_docs_technique_version_suppr after delete on public.outils_docs
  for each row when (old.outil = 'technique-rider') execute function droits.technique_nouvelle_version();

create trigger artistes_technique_points after delete on public.artistes
  for each row execute function droits.technique_artiste_supprime();

-- La ligne unique du rider (sans contenu : la capacité des halls se renseigne dans la base, pas dans ce dépôt)
insert into public.technique_rider (id) values ('vigueur');

-- ===========================================================================
-- 3. Qui peut quoi
-- ===========================================================================
alter table public.technique_rider    enable row level security;
alter table public.technique_points   enable row level security;
alter table public.technique_materiel enable row level security;

create policy technique_rider_lecture on public.technique_rider for select to authenticated
  using ((select public.peut('technique', 'lecture')));
create policy technique_rider_ajout on public.technique_rider for insert to authenticated
  with check ((select public.est_admin_complet()));
create policy technique_rider_modif on public.technique_rider for update to authenticated
  using ((select public.peut('technique', 'ecriture'))) with check ((select public.peut('technique', 'ecriture')));
-- Pas de suppression de la ligne du rider (voir droits.technique_rider_garder)

create policy technique_points_lecture on public.technique_points for select to authenticated
  using ((select public.peut('technique', 'lecture')));
create policy technique_points_ajout on public.technique_points for insert to authenticated
  with check ((select public.peut('technique', 'ecriture')));
create policy technique_points_modif on public.technique_points for update to authenticated
  using ((select public.peut('technique', 'ecriture'))) with check ((select public.peut('technique', 'ecriture')));
create policy technique_points_suppr on public.technique_points for delete to authenticated
  using ((select public.peut('technique', 'ecriture')));

create policy technique_materiel_lecture on public.technique_materiel for select to authenticated
  using ((select public.peut('technique', 'lecture')));
create policy technique_materiel_ajout on public.technique_materiel for insert to authenticated
  with check ((select public.peut('technique', 'ecriture')));
create policy technique_materiel_modif on public.technique_materiel for update to authenticated
  using ((select public.peut('technique', 'ecriture'))) with check ((select public.peut('technique', 'ecriture')));
create policy technique_materiel_suppr on public.technique_materiel for delete to authenticated
  using ((select public.peut('technique', 'ecriture')));

-- Journal général : l'historique du rider n'est lu en direct que par l'admin complet ;
-- la rubrique technique le lit par technique_historique()
create policy journal_technique_admin_seul on public.journal as restrictive for select to authenticated
  using ((select public.est_admin_complet()) or coalesce(section, '') not in ('technique_rider', 'technique_points', 'technique_materiel'));

-- ===========================================================================
-- 4. Lectures pour la technique
-- ===========================================================================
-- Le rider de chaque artiste, sans les notes ni les données libres : lignes [intitulé, valeur] de fiche_tech, heures
-- d'arrivée et d'installation (artistes.horaires, format contrôlé). Une ligne ne sort jamais si elle contient un
-- montant (droits.contient_montant, intitulé ou valeur) ou un IBAN, si son intitulé parle d'argent (cachet, contrat,
-- montant, prix, tarif, budget, paiement, facture, devis, coût, frais, défraiement, rémunération, acompte, honoraires,
-- indemnité, salaire, per diem, Guso, IBAN), ou si sa valeur en parle (cachet, défraiement, rémunération, acompte,
-- honoraires, paiement, facture, salaire, per diem, Guso, IBAN). Mieux vaut masquer une ligne que laisser sortir un montant.
-- Pour la technique et la rubrique artistes ; vide pour les autres. Le passage et les balances : artistes_liste().
create or replace function public.artistes_fiches_tech()
returns table (id uuid, slug text, nom text, statut text, scene text, ordre int,
               arrivee text, installation text, fiche_tech jsonb)
language sql
stable
security definer
set search_path = ''
as $$
  select a.id, a.slug, a.nom, a.statut, a.scene, a.ordre,
         case when a.horaires ->> 'arr' ~ '^[0-9]{1,2}:[0-9]{2}$' then a.horaires ->> 'arr' end,
         case when a.horaires ->> 'inst' ~ '^[0-9]{1,2}:[0-9]{2}$' then a.horaires ->> 'inst' end,
         coalesce((
           select jsonb_agg(jsonb_build_array(l.intitule, l.valeur) order by l.n)
             from (select left(btrim(r.ligne ->> 0), 160) as intitule, left(btrim(r.ligne ->> 1), 2000) as valeur, r.n
                     from jsonb_array_elements(case when jsonb_typeof(a.fiche_tech) = 'array' then a.fiche_tech else '[]'::jsonb end)
                          with ordinality as r(ligne, n)
                    where jsonb_typeof(r.ligne) = 'array'
                      and jsonb_typeof(r.ligne -> 0) = 'string'
                      and jsonb_typeof(r.ligne -> 1) = 'string'
                      and r.n <= 80) as l
            where l.intitule <> ''
              and l.intitule !~* ('(cachet|contrat|montant|prix|tarif|budget|paiement|factur|guso|iban|devis|\mco[uû]ts?\M|\mfrais\M'
                                  || '|d[ée]fraiement|r[ée]mun[ée]ration|acompte|honoraire|indemnit|salaire|per[ -]?diem)')
              and l.valeur !~* '(cachet|d[ée]fraiement|r[ée]mun[ée]ration|acompte|honoraire|paiement|factur|guso|iban|salaire|per[ -]?diem)'
              and not droits.contient_montant(l.intitule || ' ' || l.valeur)
              and not droits.contient_iban(l.valeur)), '[]'::jsonb)
    from public.artistes a
   where droits.peut('technique', 'lecture') or droits.peut('artistes', 'lecture')
   order by a.ordre, a.nom
$$;

-- Bilan de puissance : kW des emplacements du plan publié (statut autre que « retiré »), par hall et par type
-- (exposant, partenaire, activation, loge, bar, autre), et, en type « technique », le matériel du rider qui a une
-- puissance (hors « sans objet »). nombre = emplacements dans le plan ; avec_kw / sans_kw = puissance renseignée ou
-- non dans ImplantCAD ; kw = somme ; hors_plan = emplacements attribués sortis du plan (non comptés).
-- Jamais d'exposant ni de montant. Lignes des emplacements : technique et plan (qui lit déjà les emplacements) ;
-- lignes « technique » (matériel du rider) : technique seulement. Vide pour les autres.
-- À comparer à technique_rider.capacites_kw (ex. le Hall A).
create or replace function public.technique_puissance()
returns table (hall text, type text, nombre int, avec_kw int, sans_kw int, kw numeric, hors_plan int)
language sql
stable
security definer
set search_path = ''
as $$
  select x.hall, x.type, x.nombre, x.avec_kw, x.sans_kw, x.kw, x.hors_plan
    from (
      select e.hall, e.type,
             (count(*) filter (where not e.hors_plan))::int as nombre,
             (count(*) filter (where not e.hors_plan and e.kw is not null))::int as avec_kw,
             (count(*) filter (where not e.hors_plan and e.kw is null))::int as sans_kw,
             coalesce(sum(e.kw) filter (where not e.hors_plan), 0)::numeric as kw,
             (count(*) filter (where e.hors_plan))::int as hors_plan
        from public.emplacements e
       where e.statut <> 'retire'
         and ((select droits.peut('technique', 'lecture')) or (select droits.peut('plan', 'lecture')))
       group by e.hall, e.type
      union all
      select m.hall, 'technique', count(*)::int, count(*)::int, 0, sum(m.kw)::numeric, 0
        from public.technique_materiel m
       where m.kw is not null and m.statut <> 'sans_objet'
         and (select droits.peut('technique', 'lecture'))
       group by m.hall
    ) as x
   order by x.hall, x.type
$$;

-- L'historique du rider pour la rubrique technique ; vide pour les autres. Sections : technique_points, technique_materiel,
-- technique_rider (état et capacités) et outils_docs pour le document de la direction technique (outils_docs
-- « technique-rider » : détails { outil, chemin, doc_id, version }, sans le contenu), qui crée aussi une version du rider.
create or replace function public.technique_historique(p_limite integer default 100)
returns table (le timestamptz, qui text, action text, section text, details jsonb)
language sql
stable
security definer
set search_path = ''
as $$
  select j.le, j.qui, j.action, j.section, j.details
    from public.journal j
   where (j.section in ('technique_rider', 'technique_points', 'technique_materiel')
          or (j.section = 'outils_docs' and j.details ->> 'outil' = 'technique-rider'))
     and (select droits.peut('technique', 'lecture'))
   order by j.le desc, j.id desc
   limit least(greatest(coalesce(p_limite, 100), 1), 500)
$$;

-- ===========================================================================
-- 5. Droits explicites (anon : rien), temps réel
-- ===========================================================================
revoke execute on function droits.technique_refuser(text), droits.technique_points_controler(),
  droits.technique_materiel_controler(), droits.technique_rider_avant(), droits.technique_nouvelle_version(),
  droits.technique_journal(), droits.technique_artiste_supprime(), droits.technique_rider_garder()
  from public, anon, authenticated;
-- Fonction pure, sans données : utilisable par les contrôles des autres rubriques (comme droits.contient_iban)
revoke execute on function droits.contient_montant(text) from public, anon;
grant execute on function droits.contient_montant(text) to authenticated, service_role;
revoke execute on function public.artistes_fiches_tech(), public.technique_puissance(),
  public.technique_historique(integer) from public, anon;
grant execute on function public.artistes_fiches_tech(), public.technique_puissance(),
  public.technique_historique(integer) to authenticated, service_role;

grant select, insert, update on public.technique_rider to authenticated;
grant select, insert, update, delete on public.technique_points, public.technique_materiel to authenticated;
grant all on public.technique_rider, public.technique_points, public.technique_materiel to service_role;

alter publication supabase_realtime add table public.technique_rider, public.technique_points, public.technique_materiel;
