-- FLORE 2027 · Espace exposant · 8 · admin_espace_lire : aucun droit pour anon (et public)
revoke execute on function public.admin_espace_lire(uuid) from public, anon;
grant execute on function public.admin_espace_lire(uuid) to authenticated;
