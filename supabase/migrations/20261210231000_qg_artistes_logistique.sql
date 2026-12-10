-- FLORE 2027 · QG · 15 · Artistes : logistique cloisonnée, documents, liste sans montants
-- Onglet Artistes de admin.flore-festival.fr (assets/artistes.js et assets/artistes-logistique.js du dépôt flore-admin).
-- Décision de Morgan du 10/12/2026 : les artistes se gèrent à un seul endroit, l'onglet Artistes.
--
--   rubrique « artistes_logistique »  la personne chargée des artistes : arrivées, départs, loges, repas,
--                                      hébergement, pointage (arrivé, balances faites, parti). Jamais un montant.
--   artistes_logistique               une ligne par artiste (artiste_id), hors du budget, avec sa propre RLS ;
--                                      tout montant y est refusé (les montants vont dans artistes_couts).
--   artistes_liste()                  nom, statut, scène, passage et balances de chaque artiste (lus dans
--                                      artistes.horaires), sans les notes ni les données libres : c'est ce que
--                                      voient la logistique et la technique, qui ne lisent plus la table artistes.
--   artistes (colonnes ajoutées)      contrat_etat (à envoyer, envoyé, signé), paiement_piece (facture ou GUSO),
--                                      sans_objet (pièces dont l'artiste n'a pas besoin) : la colonne « Ce qui manque »
--   artistes_couts (colonnes ajoutées) catégorie « charges », echeance et paye_le (paiement du cachet et des frais)
--   artistes_docs + bucket « artistes »  les documents d'un artiste : contrats, factures et devis (confidentiels,
--                                      rubrique artistes_contrats) rangés sous <artiste_id>/contrats/ ; rider,
--                                      feuille de route, visuels sous <artiste_id>/docs/ (rubrique artistes ;
--                                      la technique lit seulement les riders).
--
-- Cloisonnement par la base, pas par l'écran : quelqu'un qui n'a que « artistes_logistique » ne lit ni la table
-- artistes (ses notes contiennent des échéances de paiement), ni artistes_couts, ni les documents de l'outil
-- artistes ou artistes-budget, ni artistes_docs, même en appelant l'API REST directement.
-- Personne n'a accès à rien tant que Morgan ne l'a pas ajouté dans l'onglet Accès ; ajouter quelqu'un n'envoie rien.
-- Aucune donnée ici (dépôt public) : la reprise des données existantes se fait par script local, hors dépôt.

-- ===========================================================================
-- 1. La nouvelle rubrique (13 rubriques)
-- ===========================================================================
alter table public.acces drop constraint if exists acces_rubrique_check;
alter table public.acces add constraint acces_rubrique_check
  check (rubrique in ('tableau', 'exposants', 'plan', 'partenaires', 'activations', 'artistes', 'artistes_contrats',
                      'artistes_logistique', 'technique', 'equipes', 'invitations', 'compta', 'association'));

alter table public.outils drop constraint if exists outils_rubrique_check;
alter table public.outils add constraint outils_rubrique_check
  check (rubrique in ('tableau', 'exposants', 'plan', 'partenaires', 'activations', 'artistes', 'artistes_contrats',
                      'artistes_logistique', 'technique', 'equipes', 'invitations', 'compta', 'association'));

-- mes_acces() : l'admin complet reçoit aussi la nouvelle rubrique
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
                      'compta', 'association']) as r(rubrique)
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
-- Suivi de chaque artiste (ce qui manque) : rubrique artistes. Aucun montant : les montants restent dans artistes_couts.
alter table public.artistes
  add column contrat_etat   text not null default 'a_envoyer' check (contrat_etat in ('a_envoyer', 'envoye', 'signe', 'sans_objet')),
  add column paiement_piece text not null default 'a_recevoir' check (paiement_piece in ('a_recevoir', 'facture_recue', 'guso_declare', 'sans_objet')),
  add column sans_objet     text[] not null default '{}'
             check (sans_objet <@ array['rider', 'contrat', 'facture', 'hebergement', 'transport', 'bio_photo']::text[]);

-- L'argent des artistes : charges (GUSO…), échéance et date de paiement de chaque ligne
alter table public.artistes_couts drop constraint if exists artistes_couts_categorie_check;
alter table public.artistes_couts add constraint artistes_couts_categorie_check
  check (categorie in ('cachet', 'charges', 'hebergement', 'transport', 'repas', 'technique', 'partage', 'reserve', 'autre'));
alter table public.artistes_couts
  add column echeance date,
  add column paye_le  date;

create table public.artistes_logistique (
  artiste_id          uuid primary key references public.artistes (id) on delete cascade,
  arrivee_date        date,
  arrivee_heure       time,
  arrivee_moyen       text check (char_length(arrivee_moyen) <= 80),     -- train, voiture, avion…
  arrivee_lieu        text check (char_length(arrivee_lieu) <= 200),     -- gare, aéroport, entrée artistes…
  depart_date         date,
  depart_heure        time,
  depart_moyen        text check (char_length(depart_moyen) <= 80),
  depart_lieu         text check (char_length(depart_lieu) <= 200),
  loge                text check (char_length(loge) <= 300),
  repas               text check (char_length(repas) <= 600),
  regimes             text check (char_length(regimes) <= 400),          -- régimes alimentaires
  allergies           text check (char_length(allergies) <= 400),
  hebergement         text check (char_length(hebergement) <= 800),
  contact_nom         text check (char_length(contact_nom) <= 160),      -- contact sur place
  contact_tel         text check (char_length(contact_tel) <= 40),
  accompagnants       int not null default 0 check (accompagnants between 0 and 50),   -- nombre annoncé
  accompagnants_liste jsonb not null default '[]'::jsonb                             -- [{ nom, role, zone }] : futures accréditations
                      check (jsonb_typeof(accompagnants_liste) = 'array' and jsonb_array_length(accompagnants_liste) <= 50),
                      -- zone d'accès de l'accréditation : loges, backstage ou scene (export vers Invitations à venir)
  besoins_tech        text check (char_length(besoins_tech) <= 1200),    -- résumé ; le détail est dans le rider (Technique)
  notes               text check (char_length(notes) <= 4000),
  arrive_le           timestamptz,                                         -- pointage du jour J
  balances_faites_le  timestamptz,
  parti_le            timestamptz,
  cree_le             timestamptz not null default now(),
  maj_le              timestamptz not null default now(),
  maj_par             text
);

create table public.artistes_docs (
  id          uuid primary key default gen_random_uuid(),
  artiste_id  uuid not null references public.artistes (id) on delete cascade,
  categorie   text not null default 'autre'
              check (categorie in ('contrat', 'facture', 'devis', 'rider', 'feuille_de_route', 'bio', 'photo', 'visuel', 'autre')),
  titre       text not null check (char_length(btrim(titre)) between 1 and 200),
  date_doc    date,
  chemin      text unique check (chemin ~ '^[0-9a-f-]{36}/(contrats|docs)/[A-Za-z0-9._-]{1,160}$'),
              -- objet du bucket « artistes » : <artiste_id>/contrats/<fichier> (contrat, facture, devis)
              -- ou <artiste_id>/docs/<fichier> (rider, feuille de route, bio, photo, visuel, autre) ; vide : document attendu, pas encore de fichier
  type_mime   text check (type_mime in ('application/pdf', 'image/png', 'image/jpeg')),
  note        text check (char_length(note) <= 2000),
  ordre       int not null default 0,
  cree_le     timestamptz not null default now(),
  maj_le      timestamptz not null default now(),
  maj_par     text,
  check ((chemin is null) = (type_mime is null)),
  -- Le fichier est rangé chez son artiste, dans le dossier de sa confidentialité
  check (chemin is null
         or (split_part(chemin, '/', 1) = artiste_id::text
             and split_part(chemin, '/', 2) = case when categorie in ('contrat', 'facture', 'devis') then 'contrats' else 'docs' end))
);
create index artistes_docs_artiste on public.artistes_docs (artiste_id, ordre);

-- ===========================================================================
-- 3. Contrôles : aucun montant ni IBAN dans la logistique ; textes vides ramenés à null
-- ===========================================================================
create or replace function droits.artistes_logistique_controler()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_textes text;
begin
  new.arrivee_moyen := nullif(btrim(new.arrivee_moyen), '');
  new.arrivee_lieu  := nullif(btrim(new.arrivee_lieu), '');
  new.depart_moyen  := nullif(btrim(new.depart_moyen), '');
  new.depart_lieu   := nullif(btrim(new.depart_lieu), '');
  new.loge          := nullif(btrim(new.loge), '');
  new.repas         := nullif(btrim(new.repas), '');
  new.regimes       := nullif(btrim(new.regimes), '');
  new.allergies     := nullif(btrim(new.allergies), '');
  new.hebergement   := nullif(btrim(new.hebergement), '');
  new.contact_nom   := nullif(btrim(new.contact_nom), '');
  new.contact_tel   := nullif(btrim(new.contact_tel), '');
  new.besoins_tech  := nullif(btrim(new.besoins_tech), '');
  new.notes         := nullif(btrim(new.notes), '');
  if tg_op = 'UPDATE' and new.artiste_id <> old.artiste_id then
    raise exception 'La logistique d''un artiste ne change pas d''artiste.' using errcode = '42501';
  end if;
  -- Accompagnants nommés : nom (obligatoire), rôle, zone d'accès ; rien d'autre
  if exists (select 1 from jsonb_array_elements(new.accompagnants_liste) e
              where jsonb_typeof(e) <> 'object'
                 or exists (select 1 from jsonb_object_keys(e) k where k not in ('nom', 'role', 'zone'))
                 or char_length(btrim(coalesce(e ->> 'nom', ''))) not between 1 and 160
                 or char_length(coalesce(e ->> 'role', '')) > 120
                 or coalesce(e ->> 'zone', 'loges') not in ('loges', 'backstage', 'scene')) then
    raise exception 'Accompagnant : un nom, un rôle et une zone (loges, backstage ou scène).' using errcode = '22023';
  end if;
  v_textes := concat_ws(' ', new.accompagnants_liste::text, new.arrivee_moyen, new.arrivee_lieu, new.depart_moyen, new.depart_lieu, new.loge, new.repas,
                        new.regimes, new.allergies, new.hebergement, new.contact_nom, new.contact_tel, new.besoins_tech, new.notes);
  -- Un montant (« 250 € », « 1 000 euros », « 2 k€ », « € 90 », « 300 EUR ») n'a rien à faire ici : la personne
  -- chargée des artistes ne doit jamais voir un montant. Il va dans le budget des artistes (artistes_couts).
  if v_textes ~* '[0-9][[:space:]]*k?€|€[[:space:]]*[0-9]|[0-9][[:space:]]*(\meuros?\M|\meur\M)' then
    raise exception 'Pas de montant dans la logistique : il va dans le budget des artistes.' using errcode = '22023';
  end if;
  if droits.contient_iban(v_textes) then
    raise exception 'Un IBAN ne s''enregistre pas dans la base.' using errcode = '42501';
  end if;
  return new;
end;
$$;

create or replace function droits.artistes_docs_controler()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.titre := btrim(new.titre);
  new.note := nullif(btrim(new.note), '');
  if droits.contient_iban(concat_ws(' ', new.titre, new.note)) then
    raise exception 'Un IBAN ne s''enregistre pas dans la base.' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- Journal (qui, quoi, quand, quel artiste) : la logistique n'a pas de colonne id, on note l'artiste
create or replace function droits.artistes_logistique_journal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui     text := coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude');
  v_details jsonb;
begin
  if tg_op = 'UPDATE' then
    select jsonb_object_agg(n.cle, n.valeur) into v_details
      from jsonb_each(to_jsonb(new)) as n(cle, valeur)
     where n.cle not in ('maj_le', 'maj_par')
       and (to_jsonb(old) -> n.cle) is distinct from n.valeur;
    if v_details is null then return null; end if;
    v_details := jsonb_build_object('artiste_id', new.artiste_id) || v_details;
  elsif tg_op = 'INSERT' then
    v_details := jsonb_strip_nulls(to_jsonb(new) - 'cree_le' - 'maj_le' - 'maj_par');
  else
    v_details := jsonb_build_object('artiste_id', old.artiste_id);
  end if;
  insert into public.journal (exposant_id, qui, action, section, details)
  values (null, v_qui, case tg_op when 'INSERT' then 'ajout' when 'UPDATE' then 'modification' else 'suppression' end,
          tg_table_name, v_details);
  return null;
end;
$$;

-- Ordre des déclencheurs : contrôle (a…) puis auteur et date (socle_avant), puis journal
create trigger artistes_logistique_a_controler before insert or update on public.artistes_logistique
  for each row execute function droits.artistes_logistique_controler();
create trigger artistes_logistique_avant before insert or update on public.artistes_logistique
  for each row execute function droits.socle_avant();
create trigger artistes_logistique_journal after insert or update or delete on public.artistes_logistique
  for each row execute function droits.artistes_logistique_journal();

create trigger artistes_docs_a_controler before insert or update on public.artistes_docs
  for each row execute function droits.artistes_docs_controler();
create trigger artistes_docs_avant before insert or update on public.artistes_docs
  for each row execute function droits.socle_avant();
create trigger artistes_docs_journal after insert or update or delete on public.artistes_docs
  for each row execute function droits.socle_journal();

-- ===========================================================================
-- 4. Qui peut quoi
-- ===========================================================================

-- Les artistes sans les notes ni les données libres : nom, statut, scène, passage, balances et line check (artistes.horaires).
-- Pour l'onglet Artistes, la logistique et la technique. Les horaires sont relus champ par champ (format contrôlé) :
-- rien d'autre du JSON ne sort.
create or replace function droits.artistes_liste()
returns table (id uuid, slug text, nom text, statut text, scene text, ordre int,
               balance_jour text, balance_debut text, balance_fin text,
               passage_debut text, passage_fin text, passage_duree text, line_check text)
language sql
stable
security definer
set search_path = ''
as $$
  select a.id, a.slug, a.nom, a.statut, a.scene, a.ordre,
         case a.horaires #>> '{bal,0}' when 'ven' then 'vendredi' when 'sam' then 'samedi' when 'line' then 'line_check' end,
         case when a.horaires #>> '{bal,1}' ~ '^[0-9]{1,2}:[0-9]{2}$' then a.horaires #>> '{bal,1}' end,
         case when a.horaires #>> '{bal,2}' ~ '^[0-9]{1,2}:[0-9]{2}$' then a.horaires #>> '{bal,2}' end,
         case when a.horaires #>> '{set,0}' ~ '^[0-9]{1,2}:[0-9]{2}$' then a.horaires #>> '{set,0}' end,
         case when a.horaires #>> '{set,1}' ~ '^[0-9]{1,2}:[0-9]{2}$' then a.horaires #>> '{set,1}' end,
         case when a.horaires #>> '{set,2}' !~ '[0-9][[:space:]]*k?€|€|\meuros?\M' then left(a.horaires #>> '{set,2}', 120) end,
         case when a.horaires ->> 'check' ~ '^[0-9]{1,2}:[0-9]{2}$' then a.horaires ->> 'check' end
    from public.artistes a
   where droits.peut('artistes', 'lecture') or droits.peut('artistes_logistique', 'lecture') or droits.peut('technique', 'lecture')
   order by a.ordre, a.nom
$$;

create or replace function public.artistes_liste()
returns table (id uuid, slug text, nom text, statut text, scene text, ordre int,
               balance_jour text, balance_debut text, balance_fin text,
               passage_debut text, passage_fin text, passage_duree text, line_check text)
language sql
stable
set search_path = ''
as $$
  select x.id, x.slug, x.nom, x.statut, x.scene, x.ordre, x.balance_jour, x.balance_debut, x.balance_fin,
         x.passage_debut, x.passage_fin, x.passage_duree, x.line_check
    from droits.artistes_liste() as x
$$;

-- Un document d'artiste : contrat, facture, devis = artistes_contrats ; le reste = artistes (ou artistes_contrats) ;
-- la technique lit les riders.
create or replace function droits.artistes_doc_permis(p_categorie text, p_niveau text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_categorie in ('contrat', 'facture', 'devis') then droits.peut('artistes_contrats', p_niveau)
    else droits.peut('artistes', p_niveau) or droits.peut('artistes_contrats', p_niveau)
         or (p_niveau = 'lecture' and p_categorie = 'rider' and droits.peut('technique', 'lecture'))
  end
$$;

-- Un fichier du bucket « artistes » : <artiste_id>/contrats/… ou <artiste_id>/docs/…, chez un artiste qui existe.
-- Écriture : selon le dossier. Lecture : selon le dossier ; un rider s'ouvre aussi avec la technique.
create or replace function droits.artistes_fichier_permis(p_chemin text, p_niveau text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.artistes a where a.id = droits.uuid_ou_null((storage.foldername(p_chemin))[1]))
     and case (storage.foldername(p_chemin))[2]
           when 'contrats' then droits.peut('artistes_contrats', p_niveau)
           when 'docs' then droits.peut('artistes', p_niveau) or droits.peut('artistes_contrats', p_niveau)
                         or (p_niveau = 'lecture' and droits.peut('technique', 'lecture')
                             and exists (select 1 from public.artistes_docs d where d.chemin = p_chemin and d.categorie = 'rider'))
           else false
         end
     and coalesce(array_length(storage.foldername(p_chemin), 1), 0) = 2
$$;

alter table public.artistes_logistique enable row level security;
alter table public.artistes_docs       enable row level security;

-- La logistique : la personne chargée des artistes, ou la rubrique artistes. Suppression : admin complet.
create policy artistes_logistique_lecture on public.artistes_logistique for select to authenticated
  using ((select public.peut('artistes_logistique', 'lecture')) or (select public.peut('artistes', 'lecture')));
create policy artistes_logistique_ajout on public.artistes_logistique for insert to authenticated
  with check ((select public.peut('artistes_logistique', 'ecriture')) or (select public.peut('artistes', 'ecriture')));
create policy artistes_logistique_modif on public.artistes_logistique for update to authenticated
  using ((select public.peut('artistes_logistique', 'ecriture')) or (select public.peut('artistes', 'ecriture')))
  with check ((select public.peut('artistes_logistique', 'ecriture')) or (select public.peut('artistes', 'ecriture')));
create policy artistes_logistique_suppr on public.artistes_logistique for delete to authenticated
  using ((select public.est_admin_complet()));

create policy artistes_docs_lecture on public.artistes_docs for select to authenticated
  using (droits.artistes_doc_permis(categorie, 'lecture'));
create policy artistes_docs_ajout on public.artistes_docs for insert to authenticated
  with check (droits.artistes_doc_permis(categorie, 'ecriture'));
create policy artistes_docs_modif on public.artistes_docs for update to authenticated
  using (droits.artistes_doc_permis(categorie, 'ecriture')) with check (droits.artistes_doc_permis(categorie, 'ecriture'));
create policy artistes_docs_suppr on public.artistes_docs for delete to authenticated
  using (droits.artistes_doc_permis(categorie, 'ecriture'));

-- La table artistes n'est plus lue par la technique : ses notes et données libres contiennent des échéances
-- de paiement et des éléments de contrat. La technique lit artistes_liste() (sans notes) et son rider.
drop policy if exists artistes_lecture on public.artistes;
create policy artistes_lecture on public.artistes for select to authenticated
  using ((select public.peut('artistes', 'lecture')));

-- Journal : l'historique de la logistique et des documents des artistes n'est lu que par l'admin complet
create policy journal_artistes_admin_seul on public.journal as restrictive for select to authenticated
  using ((select public.est_admin_complet()) or coalesce(section, '') not in ('artistes_logistique', 'artistes_docs'));

-- ===========================================================================
-- 5. Fichiers : bucket privé « artistes »
-- ===========================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('artistes', 'artistes', false, 10485760, array['application/pdf', 'image/png', 'image/jpeg'])
on conflict (id) do update
  set public             = false,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy "flore_artistes_lecture"
  on storage.objects for select to authenticated
  using (bucket_id = 'artistes' and droits.artistes_fichier_permis(name, 'lecture'));
create policy "flore_artistes_envoi"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'artistes' and droits.artistes_fichier_permis(name, 'ecriture'));
create policy "flore_artistes_modif"
  on storage.objects for update to authenticated
  using (bucket_id = 'artistes' and droits.artistes_fichier_permis(name, 'ecriture'))
  with check (bucket_id = 'artistes' and droits.artistes_fichier_permis(name, 'ecriture'));
create policy "flore_artistes_suppr"
  on storage.objects for delete to authenticated
  using (bucket_id = 'artistes' and droits.artistes_fichier_permis(name, 'ecriture'));

-- ===========================================================================
-- 6. Droits explicites (anon : rien), temps réel
-- ===========================================================================
revoke execute on function droits.mes_acces(), droits.artistes_logistique_controler(), droits.artistes_docs_controler(),
  droits.artistes_logistique_journal(), droits.artistes_liste(), public.artistes_liste(),
  droits.artistes_doc_permis(text, text), droits.artistes_fichier_permis(text, text) from public, anon;
grant execute on function droits.mes_acces(), droits.artistes_liste(), public.artistes_liste(),
  droits.artistes_doc_permis(text, text), droits.artistes_fichier_permis(text, text) to authenticated;

grant select, insert, update, delete on public.artistes_logistique, public.artistes_docs to authenticated;
grant all on public.artistes_logistique, public.artistes_docs to service_role;
grant execute on function public.artistes_liste() to service_role;

alter publication supabase_realtime add table public.artistes_logistique, public.artistes_docs;
