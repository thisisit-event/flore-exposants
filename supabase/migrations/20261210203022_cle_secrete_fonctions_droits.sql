-- Clé secrète (service_role) : exécution des fonctions des schémas droits et prive créées après le 10/12/2026.
-- Les contrôles appelés par les tables (ex. droits.contient_iban, vérification anti-IBAN) doivent aussi
-- fonctionner pour les scripts locaux qui écrivent avec la clé secrète. anon et authenticated ne changent pas.
do $$
declare s text;
begin
  foreach s in array array['droits', 'prive'] loop
    if exists (select 1 from pg_namespace where nspname = s) then
      execute format('grant usage on schema %I to service_role', s);
      execute format('grant execute on all functions in schema %I to service_role', s);
      execute format('alter default privileges in schema %I grant execute on functions to service_role', s);
    end if;
  end loop;
end $$;
