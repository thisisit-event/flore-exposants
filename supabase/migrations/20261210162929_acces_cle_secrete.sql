-- Clé secrète (rôle service_role) : écriture directe par les scripts locaux de Morgan et de Claude.
-- Décision de Morgan du 10/12/2026 (contrôle total). La clé n'est jamais dans un dépôt : elle reste dans le Trousseau du Mac.
-- service_role passe outre la RLS par nature ; anon et authenticated ne changent pas.
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;

do $$ begin
  if exists (select 1 from pg_namespace where nspname = 'droits') then
    execute 'grant usage on schema droits to service_role';
    execute 'grant execute on all functions in schema droits to service_role';
  end if;
end $$;
