-- FLORE 2027 · QG · Implantation en vigueur : ImplantCAD, source unique du plan
-- Remplace l'import ponctuel de l'indice H par un lien permanent. Le plan que Morgan enregistre dans ImplantCAD
-- (le projet désigné « plan en vigueur ») est publié ici à chaque enregistrement :
--   * public.implantation : une seule ligne, la copie lisible du plan en vigueur (objets ImplantCAD, site, calques,
--     indice, révision). Plan FLORE 2027 et Scène 3D la lisent au chargement et se mettent à jour en direct.
--   * public.emplacements : mis à jour dans la même transaction par implantation_publier(), un numéro par stand,
--     loge, bar ou zone d'activation.
-- Règles de la publication :
--   * l'attribution (exposant_id, statut) n'est jamais écrasée : déplacer ou redimensionner un stand ne change
--     que sa géométrie et ses caractéristiques (hall, type, libellé, eau, kW, phase) ;
--   * un emplacement absent du plan et sans structure passe en « retire » (rien n'est supprimé) ;
--   * un emplacement absent du plan mais attribué à une structure n'est ni retiré ni effacé : il est marqué
--     hors_plan (signalé dans le QG) et garde sa structure, son statut et son numéro sur la fiche ;
--   * une révision plus ancienne que celle déjà publiée est refusée.
--   * public.zones : les zones d'accès (accréditations) dessinées dans ImplantCAD, un code stable par zone
--     ('public', 'backstage', 'scene', 'montage', d'autres à ajouter). La publication met à jour leur géométrie ;
--     une zone qui n'est plus dessinée garde sa ligne (code, libellé, couleur) avec une géométrie vide.
--     Lue par Plan FLORE 2027, Scène 3D et, plus tard, Invitations et accréditations (bracelets).
-- Lecture : rubrique plan, technique (Scène 3D) ou exposants (est_admin) ; zones : aussi invitations.
-- Publication : plan en écriture. Anon : rien. Aucune donnée ici (dépôt public).

-- ===========================================================================
-- 1. Le plan en vigueur
-- ===========================================================================
create table public.implantation (
  id          text primary key default 'vigueur' check (id = 'vigueur'),
  projet      text not null check (projet ~ '^[A-Za-z0-9_-]{1,64}$'),   -- identifiant du projet ImplantCAD (outils_docs, chemin projects)
  nom         text check (char_length(nom) <= 200),
  rev         integer not null default 0 check (rev >= 0),              -- révision ImplantCAD publiée
  indice      text check (char_length(indice) <= 10),
  site        jsonb not null default '{}'::jsonb check (jsonb_typeof(site) = 'object'),
  calques     jsonb not null default '[]'::jsonb check (jsonb_typeof(calques) = 'array'),
  objets      jsonb not null default '[]'::jsonb check (jsonb_typeof(objets) = 'array' and octet_length(objets::text) <= 4000000),
  bilan       jsonb not null default '{}'::jsonb check (jsonb_typeof(bilan) = 'object'),
  publie_le   timestamptz not null default now(),
  publie_par  text
);

-- Zones d'accès : code stable, libellé et couleur gérés dans le QG, géométrie publiée depuis ImplantCAD.
-- geometrie = [{ "pts": [[x, y], …] }, …] en mètres, dans le repère ImplantCAD (le même que emplacements.x / y).
create table public.zones (
  code        text primary key check (code ~ '^[a-z][a-z0-9_-]{0,31}$'),
  libelle     text not null check (char_length(btrim(libelle)) between 1 and 80),
  description text check (char_length(description) <= 300),
  couleur     text not null default '#7D8B99' check (couleur ~ '^#[0-9A-Fa-f]{6}$'),
  geometrie   jsonb not null default '[]'::jsonb check (jsonb_typeof(geometrie) = 'array' and octet_length(geometrie::text) <= 200000),
  surface     numeric(10, 2) check (surface >= 0),
  ordre       integer not null default 100,
  cree_le     timestamptz not null default now(),
  maj_le      timestamptz not null default now(),
  maj_par     text
);

insert into public.zones (code, libelle, description, couleur, ordre) values
  ('public',    'Public',                 'Espaces ouverts au public',                 '#3A8F5C', 10),
  ('backstage', 'Backstage et loges',     'Loges, catering artistes, coulisses',       '#9B3D5A', 20),
  ('scene',     'Scène et régie',         'Plateau, régie son et lumière',             '#C9971C', 30),
  ('montage',   'Montage et exposants',   'Accès exposants et montage, dès 8 h',       '#5A6B7B', 40);

-- Emplacement attribué mais absent du plan en vigueur : signalé, jamais effacé
alter table public.emplacements
  add column hors_plan    boolean not null default false,
  add column hors_plan_le timestamptz;

-- ===========================================================================
-- 2. Déclencheurs
-- ===========================================================================
-- Statut cohérent avec l'attribution (comme avant), plus : un emplacement hors plan qu'on libère passe en « retire »
create or replace function droits.emplacements_avant()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.exposant_id is null and new.statut in ('option', 'attribue') then
    new.statut := 'libre';
  elsif new.exposant_id is not null and new.statut = 'libre' then
    new.statut := 'option';
  end if;
  if new.hors_plan and new.exposant_id is null then
    new.hors_plan := false;
    new.hors_plan_le := null;
    new.statut := 'retire';
  elsif not new.hors_plan then
    new.hors_plan_le := null;
  elsif new.hors_plan_le is null then
    new.hors_plan_le := now();
  end if;
  new.maj_le := now();
  new.maj_par := coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude');
  return new;
end;
$$;

create or replace function droits.implantation_avant()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.publie_le := now();
  new.publie_par := coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude');
  return new;
end;
$$;

-- Journal : une ligne par publication, sans les objets
create or replace function droits.implantation_journal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.journal (qui, action, section, details)
  values (coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude'),
          case tg_op when 'INSERT' then 'ajout' when 'UPDATE' then 'modification' else 'suppression' end,
          'implantation',
          jsonb_strip_nulls(jsonb_build_object(
            'projet', case when tg_op = 'DELETE' then old.projet else new.projet end,
            'rev', case when tg_op = 'DELETE' then old.rev else new.rev end,
            'indice', case when tg_op = 'DELETE' then old.indice else new.indice end,
            'objets', case when tg_op = 'DELETE' then null else jsonb_array_length(new.objets) end,
            'bilan', case when tg_op = 'DELETE' then null else new.bilan - 'inchanges' end)));
  return null;
end;
$$;

create or replace function droits.zones_avant()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.libelle := btrim(new.libelle);
  if tg_op = 'INSERT' then new.cree_le := now(); else new.cree_le := old.cree_le; end if;
  new.maj_le := now();
  new.maj_par := coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude');
  return new;
end;
$$;

create trigger zones_avant before insert or update on public.zones
  for each row execute function droits.zones_avant();

create trigger implantation_avant before insert or update on public.implantation
  for each row execute function droits.implantation_avant();
create trigger implantation_journal after insert or update or delete on public.implantation
  for each row execute function droits.implantation_journal();

-- Emplacements voulus, normalisés comme la table (numéros invalides écartés, valeurs hors liste ramenées à « autre »)
create or replace function droits.implantation_voulu(p jsonb)
returns table (num text, hall text, type text, libelle text, largeur numeric, profondeur numeric, surface numeric,
               phase text, eau boolean, kw numeric, x numeric, y numeric, rotation numeric)
language sql
immutable
set search_path = ''
as $$
  select distinct on (upper(btrim(e.key)))
         upper(btrim(e.key)),
         case when r.hall in ('A', 'B', 'C', 'auditorium', 'exterieur', 'autre') then r.hall else 'autre' end,
         case when r.type in ('exposant', 'partenaire', 'activation', 'loge', 'bar', 'autre') then r.type else 'autre' end,
         nullif(left(btrim(coalesce(r.libelle, '')), 200), ''),
         round(r.largeur, 2), round(r.profondeur, 2), round(r.surface, 2),
         case when r.phase ~ '^P[0-9]$' then r.phase end,
         coalesce(r.eau, false),
         nullif(round(r.kw, 2), 0),
         round(r.x, 2), round(r.y, 2), coalesce(round(r.rotation, 2), 0)
    from jsonb_each(case when jsonb_typeof(p) = 'object' then p else '{}'::jsonb end) e
    cross join lateral jsonb_to_record(case when jsonb_typeof(e.value) = 'object' then e.value else '{}'::jsonb end)
         as r(hall text, type text, libelle text, largeur numeric, profondeur numeric, surface numeric,
              phase text, eau boolean, kw numeric, x numeric, y numeric, rotation numeric)
   where upper(btrim(e.key)) ~ '^[A-Z0-9][A-Z0-9-]{0,29}$'
   order by upper(btrim(e.key)), e.key
$$;

-- Zones d'accès voulues : [{ code, libelle, couleur, geometrie, surface }, …], codes invalides écartés
create or replace function droits.implantation_zones(p jsonb)
returns table (code text, libelle text, couleur text, geometrie jsonb, surface numeric)
language sql
immutable
set search_path = ''
as $$
  select distinct on (lower(btrim(z->>'code')))
         lower(btrim(z->>'code')),
         nullif(left(btrim(coalesce(z->>'libelle', '')), 80), ''),
         case when z->>'couleur' ~ '^#[0-9A-Fa-f]{6}$' then z->>'couleur' end,
         case when jsonb_typeof(z->'geometrie') = 'array' then z->'geometrie' else '[]'::jsonb end,
         case when z->>'surface' ~ '^[0-9]{1,7}(\.[0-9]+)?$' then round((z->>'surface')::numeric, 2) end
    from jsonb_array_elements(case when jsonb_typeof(p) = 'array' then p else '[]'::jsonb end) z
   where jsonb_typeof(z) = 'object' and lower(btrim(coalesce(z->>'code', ''))) ~ '^[a-z][a-z0-9_-]{0,31}$'
   order by lower(btrim(z->>'code'))
$$;

-- ===========================================================================
-- 3. Publication : implantation_publier(plan, emplacements, simuler, zones)
--   p_plan         : { projet, nom, rev, indice, site, calques, objets }
--   p_emplacements : { "B-12": { hall, type, libelle, largeur, profondeur, surface, phase, eau, kw, x, y, rotation }, … }
--                    (calculés dans le QG à partir des objets, mêmes règles que l'import de l'indice H)
--   p_simuler      : vrai = renvoie seulement le bilan, rien n'est écrit
--   p_zones        : zones d'accès dessinées [{ code, libelle, couleur, geometrie, surface }, …] ; null = zones
--                    inchangées. Une zone connue qui n'est plus dessinée garde sa ligne, géométrie vidée.
-- Renvoie le bilan : maj, ajouts, retires, hors_plan [{num, exposant_id, statut, nouveau}], revenus, invalides,
-- inchanges, total, zones (codes dessinés), zones_vides (codes dont la géométrie est retirée). SECURITY INVOKER : les règles RLS s'appliquent, en plus du contrôle explicite.
-- ===========================================================================
create or replace function public.implantation_publier(p_plan jsonb, p_emplacements jsonb, p_simuler boolean default false,
                                                       p_zones jsonb default null)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_projet   text := btrim(coalesce(p_plan->>'projet', ''));
  v_rev      integer;
  v_indice   text := nullif(btrim(coalesce(p_plan->>'indice', '')), '');
  v_actuel   record;
  v_maj      text[];
  v_ajouts   text[];
  v_retires  text[];
  v_revenus  text[];
  v_invalid  text[];
  v_hors     jsonb;
  v_inchang  integer;
  v_total    integer;
  v_bilan    jsonb;
  v_note     text;
  v_zones    jsonb;
  v_zvides   jsonb;
begin
  if not (public.peut('plan', 'ecriture') or current_user = 'service_role') then
    raise exception 'Publication du plan réservée à l''écriture sur le plan' using errcode = '42501';
  end if;
  if v_projet !~ '^[A-Za-z0-9_-]{1,64}$' then
    raise exception 'Projet ImplantCAD invalide' using errcode = '22023';
  end if;
  if p_emplacements is null or jsonb_typeof(p_emplacements) <> 'object' then
    raise exception 'Liste des emplacements invalide' using errcode = '22023';
  end if;
  if coalesce(p_plan->>'rev', '0') !~ '^[0-9]{1,9}$' then
    raise exception 'Révision invalide' using errcode = '22023';
  end if;
  v_rev := coalesce(p_plan->>'rev', '0')::integer;

  select projet, rev into v_actuel from public.implantation where id = 'vigueur' for update;
  if found and v_actuel.projet = v_projet and v_actuel.rev > v_rev then
    raise exception 'Une révision plus récente de ce plan est déjà publiée (rév. %)', v_actuel.rev using errcode = '40001';
  end if;

  select coalesce(array_agg(e.key order by e.key), '{}') into v_invalid
    from jsonb_each(p_emplacements) e where upper(btrim(e.key)) !~ '^[A-Z0-9][A-Z0-9-]{0,29}$';
  select count(*) into v_total from droits.implantation_voulu(p_emplacements);

  select coalesce(array_agg(v.num order by v.num), '{}') into v_ajouts
    from droits.implantation_voulu(p_emplacements) v where not exists (select 1 from public.emplacements m where m.num = v.num);

  select coalesce(array_agg(v.num order by v.num) filter (where m.statut = 'retire' or m.hors_plan
              or m.hall is distinct from v.hall or m.type is distinct from v.type or m.libelle is distinct from v.libelle
              or m.largeur is distinct from v.largeur or m.profondeur is distinct from v.profondeur or m.surface is distinct from v.surface
              or m.phase is distinct from v.phase or m.eau is distinct from v.eau or m.kw is distinct from v.kw
              or m.x is distinct from v.x or m.y is distinct from v.y or m.rotation is distinct from v.rotation
              or (v_indice is not null and m.indice is distinct from v_indice)), '{}'),
         coalesce(array_agg(v.num order by v.num) filter (where m.statut = 'retire' or m.hors_plan), '{}')
    into v_maj, v_revenus
    from droits.implantation_voulu(p_emplacements) v join public.emplacements m on m.num = v.num;
  v_inchang := v_total - cardinality(v_ajouts) - cardinality(v_maj);

  select coalesce(array_agg(m.num order by m.num), '{}') into v_retires
    from public.emplacements m
   where m.statut <> 'retire' and m.exposant_id is null
     and not exists (select 1 from droits.implantation_voulu(p_emplacements) v where v.num = m.num);

  select coalesce(jsonb_agg(jsonb_build_object('num', m.num, 'exposant_id', m.exposant_id, 'statut', m.statut, 'nouveau', not m.hors_plan) order by m.num), '[]'::jsonb)
    into v_hors
    from public.emplacements m
   where m.statut <> 'retire' and m.exposant_id is not null
     and not exists (select 1 from droits.implantation_voulu(p_emplacements) v where v.num = m.num);

  if p_zones is not null and jsonb_typeof(p_zones) <> 'array' then
    raise exception 'Liste des zones invalide' using errcode = '22023';
  end if;
  if p_zones is not null then
    select coalesce(jsonb_agg(z.code order by z.code), '[]'::jsonb) into v_zones from droits.implantation_zones(p_zones) z;
    select coalesce(jsonb_agg(z.code order by z.code), '[]'::jsonb) into v_zvides
      from public.zones z
     where z.geometrie <> '[]'::jsonb and not exists (select 1 from droits.implantation_zones(p_zones) v where v.code = z.code);
  end if;

  v_bilan := jsonb_build_object('projet', v_projet, 'rev', v_rev, 'indice', v_indice, 'total', v_total,
    'maj', to_jsonb(v_maj), 'ajouts', to_jsonb(v_ajouts), 'retires', to_jsonb(v_retires), 'hors_plan', v_hors,
    'revenus', to_jsonb(v_revenus), 'invalides', to_jsonb(v_invalid), 'inchanges', v_inchang, 'simulation', coalesce(p_simuler, false))
    || case when p_zones is null then '{}'::jsonb else jsonb_build_object('zones', v_zones, 'zones_vides', v_zvides) end;
  if coalesce(p_simuler, false) then
    return v_bilan;
  end if;

  -- Géométrie et caractéristiques : jamais exposant_id ; le statut ne change que pour un emplacement qui revient
  update public.emplacements m
     set hall = v.hall, type = v.type, libelle = v.libelle, largeur = v.largeur, profondeur = v.profondeur,
         surface = v.surface, phase = v.phase, eau = v.eau, kw = v.kw, x = v.x, y = v.y, rotation = v.rotation,
         indice = coalesce(v_indice, m.indice),
         statut = case when m.statut = 'retire' then (case when m.exposant_id is null then 'libre' else 'option' end) else m.statut end,
         hors_plan = false
    from droits.implantation_voulu(p_emplacements) v
   where m.num = v.num and m.num = any(v_maj);

  v_note := 'Ajout ImplantCAD' || coalesce(' indice ' || v_indice, '') || ' rév. ' || v_rev || ' du ' || to_char(now() at time zone 'Europe/Paris', 'DD/MM/YYYY');
  insert into public.emplacements (num, hall, type, libelle, largeur, profondeur, surface, phase, eau, kw, x, y, rotation, indice, note)
  select v.num, v.hall, v.type, v.libelle, v.largeur, v.profondeur, v.surface, v.phase, v.eau, v.kw, v.x, v.y, v.rotation,
         coalesce(v_indice, 'H'), v_note
    from droits.implantation_voulu(p_emplacements) v where v.num = any(v_ajouts);

  update public.emplacements set statut = 'retire' where num = any(v_retires);
  update public.emplacements set hors_plan = true
   where hors_plan = false and num in (select h->>'num' from jsonb_array_elements(v_hors) h);

  -- Zones d'accès : géométrie publiée, libellé et couleur du QG gardés pour une zone connue
  if p_zones is not null then
    insert into public.zones (code, libelle, couleur, geometrie, surface)
    select v.code, coalesce(v.libelle, v.code), coalesce(v.couleur, '#7D8B99'), v.geometrie, v.surface
      from droits.implantation_zones(p_zones) v
    on conflict (code) do update set geometrie = excluded.geometrie, surface = excluded.surface
     where public.zones.geometrie is distinct from excluded.geometrie or public.zones.surface is distinct from excluded.surface;
    update public.zones set geometrie = '[]'::jsonb, surface = null
     where code in (select c from jsonb_array_elements_text(v_zvides) c);
  end if;

  insert into public.implantation (id, projet, nom, rev, indice, site, calques, objets, bilan)
  values ('vigueur', v_projet, nullif(left(btrim(coalesce(p_plan->>'nom', '')), 200), ''), v_rev, v_indice,
          case when jsonb_typeof(p_plan->'site') = 'object' then p_plan->'site' else '{}'::jsonb end,
          case when jsonb_typeof(p_plan->'calques') = 'array' then p_plan->'calques' else '[]'::jsonb end,
          case when jsonb_typeof(p_plan->'objets') = 'array' then p_plan->'objets' else '[]'::jsonb end,
          v_bilan)
  on conflict (id) do update
     set projet = excluded.projet, nom = excluded.nom, rev = excluded.rev, indice = excluded.indice,
         site = excluded.site, calques = excluded.calques, objets = excluded.objets, bilan = excluded.bilan;

  return v_bilan;
end;
$$;

-- ===========================================================================
-- 4. Règles d'accès
-- ===========================================================================
alter table public.implantation enable row level security;

create policy implantation_lecture on public.implantation for select to authenticated
  using ((select public.peut('plan', 'lecture')) or (select public.peut('technique', 'lecture')) or (select public.est_admin()));
create policy implantation_ajout on public.implantation for insert to authenticated
  with check ((select public.peut('plan', 'ecriture')));
create policy implantation_modif on public.implantation for update to authenticated
  using ((select public.peut('plan', 'ecriture')))
  with check ((select public.peut('plan', 'ecriture')));
create policy implantation_suppr on public.implantation for delete to authenticated
  using ((select public.est_admin_complet()));

alter table public.zones enable row level security;

-- Zones : lues aussi par Invitations et accréditations (attribution des zones aux bracelets)
create policy zones_lecture on public.zones for select to authenticated
  using ((select public.peut('plan', 'lecture')) or (select public.peut('invitations', 'lecture'))
         or (select public.peut('technique', 'lecture')) or (select public.est_admin()));
create policy zones_ajout on public.zones for insert to authenticated
  with check ((select public.peut('plan', 'ecriture')));
create policy zones_modif on public.zones for update to authenticated
  using ((select public.peut('plan', 'ecriture')))
  with check ((select public.peut('plan', 'ecriture')));
create policy zones_suppr on public.zones for delete to authenticated
  using ((select public.est_admin_complet()));

revoke execute on function droits.implantation_avant(), droits.implantation_journal(), droits.implantation_voulu(jsonb),
  droits.implantation_zones(jsonb), droits.zones_avant() from public, anon;
grant execute on function droits.implantation_voulu(jsonb), droits.implantation_zones(jsonb) to authenticated;
revoke execute on function public.implantation_publier(jsonb, jsonb, boolean, jsonb) from public, anon;
grant execute on function public.implantation_publier(jsonb, jsonb, boolean, jsonb) to authenticated, service_role;
grant execute on function droits.implantation_avant(), droits.implantation_journal(), droits.implantation_voulu(jsonb),
  droits.implantation_zones(jsonb), droits.zones_avant() to service_role;
grant select, insert, update, delete on public.implantation to authenticated;
grant all on public.implantation to service_role;
grant select, insert, update, delete on public.zones to authenticated;
grant all on public.zones to service_role;

alter publication supabase_realtime add table public.implantation;
alter publication supabase_realtime add table public.zones;
