-- Le Cocon Flore est gratuit (décision de Morgan du 19/12/2026) : les prestataires bien-être ne paient pas
-- d'emplacement ; en échange, ils proposent leurs services librement aux festivaliers.
-- 1. facture_ticket gagne la valeur « offert » : place confirmée par FLORE, sans facture (Cocon seulement).
-- 2. place_confirmee_le se date aussi pour « offert » ; l'avis « place confirmée » part aussi.
-- 3. Garde-fous : « offert » n'existe qu'au Cocon (un changement d'espace le remet à « a_faire ») et aucun
--    paiement d'emplacement ne peut être créé pour le Cocon.

alter table public.exposants drop constraint if exists exposants_facture_ticket_check;
alter table public.exposants add constraint exposants_facture_ticket_check
  check (facture_ticket in ('a_faire', 'envoyee', 'payee', 'offert'));

create or replace function prive.exposants_statut()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_qui text := coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude');
begin
  -- « offert » : Cocon seulement
  if new.facture_ticket = 'offert' and new.espace is distinct from 'cocon' then
    new.facture_ticket := 'a_faire';
  end if;
  if new.facture_ticket is distinct from old.facture_ticket then
    new.place_confirmee_le := case when new.facture_ticket in ('payee', 'offert') then now() end;
  end if;
  if (new.fiche_site_active is distinct from old.fiche_site_active
      or new.fiche_publique is distinct from old.fiche_publique
      or new.fiche_publique_le is distinct from old.fiche_publique_le
      or new.fiche_publique_par is distinct from old.fiche_publique_par)
     and coalesce(current_setting('flore.publication', true), '') <> 'oui'
     and public.email_connecte() is not null then
    raise exception 'La fiche sur le site FLORE se publie avec le bouton de publication : il enregistre la version validée par FLORE.' using errcode = '42501';
  end if;
  if new.fiche_site_active is distinct from old.fiche_site_active then
    new.fiche_site_le := now();
    new.fiche_site_par := v_qui;
  end if;
  return new;
end;
$$;

create or replace function prive.notifier_exposant_etapes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.facture_ticket in ('payee', 'offert') and old.facture_ticket not in ('payee', 'offert') then
    perform prive.notifier(new.id, 'place_confirmee');
  end if;
  if new.fiche_publique_le is not null and new.fiche_publique_le is distinct from old.fiche_publique_le then
    perform prive.notifier(new.id, 'fiche_publiee');
  end if;
  return null;
end;
$$;
revoke execute on function prive.notifier_exposant_etapes() from public, anon, authenticated;

create or replace function prive.paiements_cocon_gratuit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.objet = 'emplacement'
     and exists (select 1 from public.exposants e where e.id = new.exposant_id and e.espace = 'cocon') then
    raise exception 'Le Cocon Flore est gratuit : pas de paiement d''emplacement.' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function prive.paiements_cocon_gratuit() from public, anon, authenticated;
drop trigger if exists paiements_cocon_gratuit on public.paiements;
create trigger paiements_cocon_gratuit before insert on public.paiements
  for each row execute function prive.paiements_cocon_gratuit();
