-- FLORE 2027 · Espaces bénévole et presse : accès seulement après validation (règle de Morgan du 13/12/2026 : « l'accès
-- à leur espace n'est pas dispo tant qu'on ne les valide pas »). Un bénévole se connecte une fois accepté (plus en
-- candidat ni en attente) ; un journaliste une fois une de ses demandes acceptée ou traitée (plus en attente).
-- Même règle que le Club Influence (membre accepté), les partenaires et les exposants (accès ouvert par FLORE).

create or replace function droits.mon_benevole_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.id from public.personnes p join public.personnes_coordonnees c on c.personne_id = p.id
   where public.email_connecte() is not null and c.email = public.email_connecte()
     and p.type = 'benevole' and p.statut = 'accepte'
     and coalesce((select x.benevole_espace_ouvert from public.parametres x limit 1), false)
   limit 1
$$;

create or replace function droits.mon_email_presse()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select public.email_connecte()
   where public.email_connecte() is not null
     and exists (select 1 from public.presse_demandes d where d.email = public.email_connecte() and d.statut in ('acceptee', 'traitee'))
     and coalesce((select x.presse_espace_ouvert from public.parametres x limit 1), false)
$$;

create or replace function public.hook_avant_creation_compte(event jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(coalesce(event #>> '{user,email}', event ->> 'email', '')));
begin
  if v_email <> ''
     and (exists (select 1 from public.admins a where a.email = v_email)
          or exists (select 1 from public.membres m where m.email = v_email and m.actif)
          or exists (select 1 from public.exposants e where e.acces_ouvert and v_email = any (e.emails_acces))
          or exists (select 1 from public.partenaires p where p.acces_ouvert and v_email = any (p.emails_acces))
          or (exists (select 1 from public.club_membres c where c.statut = 'accepte' and c.email = v_email)
              and coalesce((select x.club_espace_ouvert from public.parametres x limit 1), false))
          or (exists (select 1 from public.personnes p join public.personnes_coordonnees c on c.personne_id = p.id
                       where c.email = v_email and p.type = 'benevole' and p.statut = 'accepte')
              and coalesce((select x.benevole_espace_ouvert from public.parametres x limit 1), false))
          or (exists (select 1 from public.presse_demandes d where d.email = v_email and d.statut in ('acceptee', 'traitee'))
              and coalesce((select x.presse_espace_ouvert from public.parametres x limit 1), false))) then
    return '{}'::jsonb;
  end if;

  return jsonb_build_object(
    'error', jsonb_build_object(
      'http_code', 403,
      'message', 'Cette adresse n''est pas reconnue. Écrivez-nous à contact@flore-festival.fr.'
    )
  );
end;
$$;

revoke execute on function droits.mon_benevole_id(), droits.mon_email_presse() from public, anon;
grant execute on function droits.mon_benevole_id(), droits.mon_email_presse() to authenticated;
revoke execute on function public.hook_avant_creation_compte(jsonb) from public, anon, authenticated;
grant execute on function public.hook_avant_creation_compte(jsonb) to supabase_auth_admin;
