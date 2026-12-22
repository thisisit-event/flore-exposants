-- 22/12/2026 (Morgan : « voir les gens qui se connectent, quand Lény s'est connecté pour la dernière fois »).
-- L'onglet Accès du QG montre la dernière connexion de chaque membre et de chaque admin.
-- Lecture seule de auth.users (adresse et date de dernière connexion), réservée à un administrateur complet.
-- Ni table ni colonne, aucune écriture.

create or replace function public.membres_connexions()
returns table (email text, derniere_connexion timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.est_admin_complet() then
    raise exception 'Réservé à un administrateur complet.' using errcode = '42501';
  end if;
  return query
    select lower(u.email)::text, u.last_sign_in_at
    from auth.users u
    where u.email is not null
      and (exists (select 1 from public.membres m where lower(m.email) = lower(u.email))
        or exists (select 1 from public.admins a where lower(a.email) = lower(u.email)));
end
$$;
revoke execute on function public.membres_connexions() from public, anon;
grant execute on function public.membres_connexions() to authenticated;
