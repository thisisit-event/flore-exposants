-- Tout ce qu'un visiteur anonyme (rôle anon) pourrait atteindre. Attendu : aucune ligne.
select 'fonction' as type, n.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' as objet
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute')
union all
select 'table', table_schema || '.' || table_name || ' : ' || string_agg(privilege_type, ',')
  from information_schema.role_table_grants
 where grantee = 'anon' and table_schema = 'public'
 group by table_schema, table_name
union all
select 'schema', nspname from pg_namespace where nspname in ('droits', 'prive') and has_schema_privilege('anon', oid, 'usage')
union all
select 'bucket public', id from storage.buckets where public
union all
select 'politique anon', schemaname || '.' || tablename || ' : ' || policyname
  from pg_policies where 'anon' = any (roles) or 'public' = any (roles)
order by 1, 2;
