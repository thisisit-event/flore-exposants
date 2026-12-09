-- FLORE 2027 · Espace exposant · 3/5 · Qui peut créer un compte
-- Auth Hook « Before User Created » : seules les adresses présentes dans exposants.emails_acces
-- ou dans admins peuvent créer un compte (à la première connexion par code).
-- À activer ensuite dans Supabase : Authentication > Auth Hooks > Before User Created >
-- type « Postgres », schéma public, fonction hook_avant_creation_compte.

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
          or exists (select 1 from public.exposants e where v_email = any (e.emails_acces))) then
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

revoke execute on function public.hook_avant_creation_compte(jsonb) from public, anon, authenticated;
grant usage on schema public to supabase_auth_admin;
grant execute on function public.hook_avant_creation_compte(jsonb) to supabase_auth_admin;
