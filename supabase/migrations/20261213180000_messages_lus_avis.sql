-- Espace exposant · messages et avis (demande de Morgan du 11/12/2026)
-- 1. demandes.lu_le : l'exposant a vu la réponse de FLORE. public.espace_messages_lus() la marque quand il ouvre
--    la fenêtre de discussion ; l'espace affiche une pastille tant qu'une réponse n'est pas lue.
-- 2. Avis e-mail (toujours derrière parametres.notifications_actives, faux tant que Morgan n'a pas donné son feu vert) :
--    en plus des réponses et demandes de FLORE, la réponse à une demande de renfort, la place confirmée (paiement reçu)
--    et la fiche publiée sur le site. L'e-mail reste neutre : « Vous avez du nouveau dans votre espace exposant ».

alter table public.demandes add column if not exists lu_le timestamptz;

create or replace function public.espace_messages_lus()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := public.mon_exposant_id();
  n int;
begin
  if v_id is null then
    raise exception 'Réservé à l''exposant connecté.';
  end if;
  update public.demandes set lu_le = now()
   where exposant_id = v_id and reponse is not null and (lu_le is null or lu_le < repondu_le);
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke execute on function public.espace_messages_lus() from public, anon;
grant execute on function public.espace_messages_lus() to authenticated;

alter table public.notifications drop constraint if exists notifications_motif_check;
alter table public.notifications add constraint notifications_motif_check
  check (motif in ('reponse', 'demande_flore', 'message_flore', 'renfort', 'place_confirmee', 'fiche_publiee'));

create or replace function prive.notifier_renfort()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.statut = 'en_attente' and new.statut <> 'en_attente' then
    perform prive.notifier(new.exposant_id, 'renfort');
  end if;
  return null;
end;
$$;
create or replace function prive.notifier_exposant_etapes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.facture_ticket = 'payee' and old.facture_ticket is distinct from 'payee' then
    perform prive.notifier(new.id, 'place_confirmee');
  end if;
  if new.fiche_publique_le is not null and new.fiche_publique_le is distinct from old.fiche_publique_le then
    perform prive.notifier(new.id, 'fiche_publiee');
  end if;
  return null;
end;
$$;
revoke execute on function prive.notifier_renfort(), prive.notifier_exposant_etapes() from public, anon, authenticated;
drop trigger if exists renforts_notifier on public.renforts;
create trigger renforts_notifier after update of statut on public.renforts for each row execute function prive.notifier_renfort();
drop trigger if exists exposants_notifier_etapes on public.exposants;
create trigger exposants_notifier_etapes after update of facture_ticket, fiche_publique_le on public.exposants
  for each row execute function prive.notifier_exposant_etapes();
