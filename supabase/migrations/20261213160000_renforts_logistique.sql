-- Espace exposant · Ma logistique : une personne ou un véhicule de plus se demande, avec une raison,
-- et l'équipe FLORE (comité compris, selon ses accès Exposants) l'accorde ou le refuse (demande de Morgan du 11/12/2026).
--   exposants.equipe_max    : personnes autorisées (2 par défaut, 8 au plus)
--   exposants.vehicules_max : véhicules autorisés (1 par défaut, 4 au plus)
--   public.renforts         : les demandes (objet equipe ou vehicule, nombre, motif, statut, réponse)
-- L'exposant demande par public.renfort_demander ; FLORE répond par public.renfort_traiter, qui relève le plafond.
-- prive.dossier_enregistrer contrôle désormais les listes avec ces plafonds au lieu de 4 et 2.

alter table public.exposants
  add column if not exists equipe_max smallint not null default 2 check (equipe_max between 1 and 8),
  add column if not exists vehicules_max smallint not null default 1 check (vehicules_max between 0 and 4);

-- Personne ne perd ce qu'il a déjà saisi
update public.exposants set
  equipe_max = greatest(2, least(8, jsonb_array_length(equipe))),
  vehicules_max = greatest(1, least(4, jsonb_array_length(vehicules)));

create table if not exists public.renforts (
  id          uuid primary key default gen_random_uuid(),
  exposant_id uuid not null references public.exposants (id) on delete cascade,
  objet       text not null check (objet in ('equipe', 'vehicule')),
  nombre      smallint not null default 1 check (nombre between 1 and 4),
  motif       text not null check (char_length(btrim(motif)) between 5 and 500),
  statut      text not null default 'en_attente' check (statut in ('en_attente', 'accorde', 'refuse')),
  reponse     text check (reponse is null or char_length(reponse) <= 500),
  traite_par  text,
  traite_le   timestamptz,
  cree_le     timestamptz not null default now()
);
create index if not exists renforts_exposant_idx on public.renforts (exposant_id);
create unique index if not exists renforts_une_attente on public.renforts (exposant_id, objet) where statut = 'en_attente';

alter table public.renforts enable row level security;
revoke all on public.renforts from anon, authenticated;
grant select on public.renforts to authenticated;
drop policy if exists renforts_lecture on public.renforts;
create policy renforts_lecture on public.renforts for select to authenticated
  using (exposant_id = public.mon_exposant_id() or public.est_admin() or droits.peut('exposants', 'lecture', exposant_id::text));

-- L'exposant demande (une demande en attente par objet)
create or replace function public.renfort_demander(p_objet text, p_nombre int, p_motif text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := public.mon_exposant_id();
  v_motif text := public.texte_propre(p_motif, 500);
  v_neuf uuid;
begin
  if v_id is null then
    raise exception 'Réservé à l''exposant connecté.';
  end if;
  if p_objet not in ('equipe', 'vehicule') then
    raise exception 'Demande invalide.';
  end if;
  if p_nombre is null or p_nombre < 1 or p_nombre > 4 then
    raise exception 'Vous pouvez demander de 1 à 4 de plus.';
  end if;
  if v_motif is null or char_length(v_motif) < 5 then
    raise exception 'Expliquez en quelques mots pourquoi vous en avez besoin.';
  end if;
  if exists (select 1 from public.renforts where exposant_id = v_id and objet = p_objet and statut = 'en_attente') then
    raise exception 'Une demande est déjà en attente : FLORE vous répond ici.';
  end if;
  insert into public.renforts (exposant_id, objet, nombre, motif) values (v_id, p_objet, p_nombre, v_motif)
  returning id into v_neuf;
  return v_neuf;
end;
$$;

-- FLORE accorde ou refuse ; accorder relève le plafond de l'exposant
create or replace function public.renfort_traiter(p_id uuid, p_accorde boolean, p_reponse text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.renforts;
begin
  select * into r from public.renforts where id = p_id for update;
  if not found then
    raise exception 'Demande introuvable.';
  end if;
  if not (public.est_admin() or droits.peut('exposants', 'ecriture', r.exposant_id::text)) then
    raise exception 'Accès refusé.';
  end if;
  if r.statut <> 'en_attente' then
    raise exception 'Cette demande a déjà reçu une réponse.';
  end if;
  update public.renforts set
    statut = case when p_accorde then 'accorde' else 'refuse' end,
    reponse = public.texte_propre(p_reponse, 500),
    traite_par = public.email_connecte(),
    traite_le = now()
  where id = p_id;
  if p_accorde then
    if r.objet = 'equipe' then
      update public.exposants set equipe_max = least(8, equipe_max + r.nombre) where id = r.exposant_id;
    else
      update public.exposants set vehicules_max = least(4, vehicules_max + r.nombre) where id = r.exposant_id;
    end if;
  end if;
end;
$$;

revoke execute on function public.renfort_demander(text, int, text) from public, anon;
revoke execute on function public.renfort_traiter(uuid, boolean, text) from public, anon;
grant execute on function public.renfort_demander(text, int, text) to authenticated;
grant execute on function public.renfort_traiter(uuid, boolean, text) to authenticated;

-- Les plafonds remplacent 4 personnes et 2 véhicules dans l'enregistrement du dossier
do $$
declare
  v_def text;
  v_neuf text;
begin
  select pg_get_functiondef('prive.dossier_enregistrer(uuid, text, jsonb, boolean)'::regprocedure) into v_def;
  v_neuf := replace(v_def,
    E'jsonb_array_length(d -> ''equipe'') > 4 then\n        raise exception ''L''''équipe compte 4 personnes au maximum.'';',
    E'(select count(*) from jsonb_array_elements(d -> ''equipe'') z where public.texte_propre(z.value ->> ''prenom'', 80) is not null or public.texte_propre(z.value ->> ''nom'', 80) is not null) > (select x.equipe_max from public.exposants x where x.id = v_id) then\n'
    || E'        raise exception ''Votre équipe compte % personnes au maximum. Pour une de plus, faites la demande sur cette page.'', (select x.equipe_max from public.exposants x where x.id = v_id);');
  v_neuf := replace(v_neuf,
    E'jsonb_array_length(d -> ''vehicules'') > 2 then\n        raise exception ''Deux véhicules au maximum.'';',
    E'(select count(*) from jsonb_array_elements(d -> ''vehicules'') z where public.texte_propre(z.value ->> ''type'', 80) is not null or public.texte_propre(z.value ->> ''plaque'', 20) is not null) > (select x.vehicules_max from public.exposants x where x.id = v_id) then\n'
    || E'        raise exception ''Vous avez % véhicule(s) autorisé(s). Pour un de plus, faites la demande sur cette page.'', (select x.vehicules_max from public.exposants x where x.id = v_id);');
  if v_neuf = v_def or position('equipe_max' in v_neuf) = 0 or position('vehicules_max' in v_neuf) = 0 then
    raise exception 'prive.dossier_enregistrer : remplacements non appliqués (texte de la fonction inattendu).';
  end if;
  execute v_neuf;
end;
$$;
