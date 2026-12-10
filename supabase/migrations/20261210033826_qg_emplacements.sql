-- FLORE 2027 · QG · 11 · Emplacements du plan, reliés aux exposants
-- Une ligne par emplacement du plan en vigueur (ImplantCAD, indice H du 09/12/2026) : stands exposants,
-- stands partenaires, loges, bars, zones d'activation. Attribuer un emplacement à une structure met à jour
-- exposants.numero_emplacement automatiquement (et inversement quand on la retire).
-- Lecture : rubrique plan ou exposants. Écriture : plan ou exposants en écriture. Anon : rien.
-- Aucune donnée ici (dépôt public) : les emplacements sont importés par Claude dans claude.ai.

create table public.emplacements (
  id          uuid primary key default gen_random_uuid(),
  num         text not null unique check (num ~ '^[A-Z0-9][A-Z0-9-]{0,29}$'),
  hall        text not null check (hall in ('A', 'B', 'C', 'auditorium', 'exterieur', 'autre')),
  type        text not null check (type in ('exposant', 'partenaire', 'activation', 'loge', 'bar', 'autre')),
  libelle     text check (char_length(libelle) <= 200),
  largeur     numeric(6,2),
  profondeur  numeric(6,2),
  surface     numeric(8,2),
  phase       text check (phase is null or phase ~ '^P[0-9]$'),
  eau         boolean not null default false,
  kw          numeric(6,2),
  x           numeric(8,2),
  y           numeric(8,2),
  rotation    numeric(6,2) not null default 0,
  indice      text not null default 'H',
  exposant_id uuid references public.exposants (id) on delete set null,
  statut      text not null default 'libre' check (statut in ('libre', 'option', 'attribue', 'reserve', 'retire')),
  note        text check (char_length(note) <= 2000),
  cree_le     timestamptz not null default now(),
  maj_le      timestamptz not null default now(),
  maj_par     text
);
create index emplacements_exposant on public.emplacements (exposant_id);

-- Statut cohérent avec l'attribution, auteur et date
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
  new.maj_le := now();
  new.maj_par := coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude');
  return new;
end;
$$;

-- exposants.numero_emplacement suit les attributions (plusieurs emplacements : séparés par une virgule)
create or replace function droits.emplacements_relier()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ids uuid[] := array[]::uuid[];
  v_id  uuid;
begin
  if tg_op in ('UPDATE', 'DELETE') and old.exposant_id is not null then v_ids := v_ids || old.exposant_id; end if;
  if tg_op in ('INSERT', 'UPDATE') and new.exposant_id is not null then v_ids := v_ids || new.exposant_id; end if;
  foreach v_id in array v_ids loop
    update public.exposants e
       set numero_emplacement = (select string_agg(m.num, ', ' order by m.num)
                                   from public.emplacements m
                                  where m.exposant_id = v_id and m.statut <> 'retire')
     where e.id = v_id
       and e.numero_emplacement is distinct from (select string_agg(m.num, ', ' order by m.num)
                                                    from public.emplacements m
                                                   where m.exposant_id = v_id and m.statut <> 'retire');
  end loop;

  insert into public.journal (exposant_id, qui, action, section, details)
  values (coalesce(case when tg_op = 'DELETE' then old.exposant_id else new.exposant_id end,
                   case when tg_op = 'UPDATE' then old.exposant_id end),
          coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude'),
          case tg_op when 'INSERT' then 'ajout' when 'UPDATE' then 'modification' else 'suppression' end,
          'emplacements',
          jsonb_strip_nulls(jsonb_build_object(
            'num', case when tg_op = 'DELETE' then old.num else new.num end,
            'statut', case when tg_op = 'DELETE' then old.statut else new.statut end,
            'avant_exposant', case when tg_op <> 'INSERT' then old.exposant_id end,
            'apres_exposant', case when tg_op <> 'DELETE' then new.exposant_id end)));
  return null;
end;
$$;

create trigger emplacements_avant before insert or update on public.emplacements
  for each row execute function droits.emplacements_avant();
create trigger emplacements_relier after insert or update or delete on public.emplacements
  for each row execute function droits.emplacements_relier();

alter table public.emplacements enable row level security;

create policy emplacements_lecture on public.emplacements for select to authenticated
  using ((select public.peut('plan', 'lecture')) or (select public.est_admin()));
create policy emplacements_ajout on public.emplacements for insert to authenticated
  with check ((select public.peut('plan', 'ecriture')) or (select public.peut('exposants', 'ecriture')));
create policy emplacements_modif on public.emplacements for update to authenticated
  using ((select public.peut('plan', 'ecriture')) or (select public.peut('exposants', 'ecriture')))
  with check ((select public.peut('plan', 'ecriture')) or (select public.peut('exposants', 'ecriture')));
create policy emplacements_suppr on public.emplacements for delete to authenticated
  using ((select public.est_admin_complet()));

revoke execute on function droits.emplacements_avant(), droits.emplacements_relier() from public, anon;
grant select, insert, update, delete on public.emplacements to authenticated;

alter publication supabase_realtime add table public.emplacements;
