-- Choix de l'espace par l'exposant (demande de Morgan du 11/12/2026)
-- FLORE place l'exposant dans un espace à l'activation (exposants.espace, inchangé). L'exposant peut demander à changer
-- (Jardin des Saveurs, Boutique ou Cocon) avec un mot d'explication ; l'équipe accepte (l'espace change) ou refuse.
--   exposants.espace_demande         : l'espace demandé
--   exposants.espace_demande_motif   : pourquoi
--   exposants.espace_demande_le      : quand
--   exposants.espace_demande_statut  : en_attente | accorde | refuse
--   exposants.espace_demande_reponse : réponse de FLORE, visible par l'exposant
-- L'exposant passe par public.espace_demander ; l'équipe par public.espace_demande_traiter (droit d'écriture Exposants).

alter table public.exposants
  add column if not exists espace_demande text check (espace_demande in ('jardin', 'boutique', 'cocon')),
  add column if not exists espace_demande_motif text check (espace_demande_motif is null or char_length(espace_demande_motif) <= 500),
  add column if not exists espace_demande_le timestamptz,
  add column if not exists espace_demande_statut text check (espace_demande_statut in ('en_attente', 'accorde', 'refuse')),
  add column if not exists espace_demande_reponse text check (espace_demande_reponse is null or char_length(espace_demande_reponse) <= 500);

alter table public.notifications drop constraint if exists notifications_motif_check;
alter table public.notifications add constraint notifications_motif_check
  check (motif in ('reponse', 'demande_flore', 'message_flore', 'renfort', 'place_confirmee', 'fiche_publiee', 'espace'));

create or replace function public.espace_demander(p_espace text, p_motif text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := public.mon_exposant_id();
  e public.exposants;
begin
  if v_id is null then
    raise exception 'Réservé à l''exposant connecté.';
  end if;
  if p_espace not in ('jardin', 'boutique', 'cocon') then
    raise exception 'Espace inconnu.';
  end if;
  select * into e from public.exposants where id = v_id;
  if e.espace is not distinct from p_espace then
    raise exception 'Vous êtes déjà dans cet espace.';
  end if;
  if e.espace_demande_statut = 'en_attente' then
    raise exception 'Une demande est déjà en attente : FLORE vous répond ici.';
  end if;
  update public.exposants set
    espace_demande = p_espace,
    espace_demande_motif = public.texte_propre(p_motif, 500),
    espace_demande_le = now(),
    espace_demande_statut = 'en_attente',
    espace_demande_reponse = null
  where id = v_id;
end;
$$;

create or replace function public.espace_demande_traiter(p_exposant_id uuid, p_accorde boolean, p_reponse text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  e public.exposants;
begin
  if not (public.est_admin() or droits.peut('exposants', 'ecriture', p_exposant_id::text)) then
    raise exception 'Accès refusé.';
  end if;
  select * into e from public.exposants where id = p_exposant_id for update;
  if not found or e.espace_demande_statut is distinct from 'en_attente' then
    raise exception 'Aucune demande en attente.';
  end if;
  update public.exposants set
    espace = case when p_accorde then e.espace_demande else espace end,
    espace_demande_statut = case when p_accorde then 'accorde' else 'refuse' end,
    espace_demande_reponse = public.texte_propre(p_reponse, 500)
  where id = p_exposant_id;
  perform prive.notifier(p_exposant_id, 'espace');
end;
$$;

revoke execute on function public.espace_demander(text, text) from public, anon;
revoke execute on function public.espace_demande_traiter(uuid, boolean, text) from public, anon;
grant execute on function public.espace_demander(text, text) to authenticated;
grant execute on function public.espace_demande_traiter(uuid, boolean, text) to authenticated;
