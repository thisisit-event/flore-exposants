-- Tout ce qu'un visiteur anonyme (rôle anon) pourrait atteindre. Attendu : aucune ligne.
select 'fonction' as type, n.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' as objet
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute')
   -- Seule exception voulue (migration 20261212010000_qg_equipes) : la candidature bénévole de la page publique
   -- /benevoles/, et seulement quand Morgan a ouvert les candidatures (parametres.benevoles_candidatures_ouvertes).
   -- Fermées, anon n'a pas ce droit : si la ligne apparaît alors, c'est une anomalie et elle reste signalée.
   and not (p.oid is not distinct from to_regprocedure('public.benevole_candidater(text, text, text, text, text[], boolean, boolean, text[], boolean, text, text, text)')
            and coalesce((select (to_jsonb(x) ->> 'benevoles_candidatures_ouvertes')::boolean from public.parametres x limit 1), false))
   -- Même règle pour la candidature au Club Influence (migration 20261214130000_club_influence, page /club-influence/),
   -- seulement quand Morgan a ouvert ces candidatures (parametres.club_candidatures_ouvertes).
   and not (p.oid is not distinct from to_regprocedure('public.club_candidater(text, text, text, text, text, text, jsonb, text, integer, text[], text, text[], text, boolean, text)')
            and coalesce((select (to_jsonb(x) ->> 'club_candidatures_ouvertes')::boolean from public.parametres x limit 1), false))
   -- Même règle pour le portail presse (migration 20261214140000_portail_presse, page /presse/), portail ouvert seulement
   and not (p.oid is not distinct from to_regprocedure('public.presse_demander(text, text, text, text, text, text, text, text[], text, text, date, integer, boolean, text)')
            and coalesce((select (to_jsonb(x) ->> 'presse_portail_ouvert')::boolean from public.parametres x limit 1), false))
   -- Même règle pour l'offre Partenaire Digital (migration 20261214150000_pack_digital, page /partenaires/), offre ouverte seulement
   and not (p.oid is not distinct from to_regprocedure('public.partenaire_digital_demander(text, text, text, text, text, text, text, text, text, text, text, text, text, text, boolean, text)')
            and coalesce((select (to_jsonb(x) ->> 'pack_digital_ouvert')::boolean from public.parametres x limit 1), false))
   -- Même règle pour la demande d'accès des pages de connexion (migration 20261215010000_demandes_acces), demandes ouvertes seulement
   and not (p.oid is not distinct from to_regprocedure('public.espace_acces_demander(text, text, text, text, text, text)')
            and coalesce((select (to_jsonb(x) ->> 'demandes_acces_ouvertes')::boolean from public.parametres x limit 1), false))
   -- Même règle pour le jeu concours FLORE x Schär (migration 20261216100000_jeu_flore_schar), jeu ouvert seulement
   and not (p.oid is not distinct from to_regprocedure('public.jeu_participer(text, text, text, text, boolean, boolean, boolean, text)')
            and coalesce((select (to_jsonb(x) ->> 'jeu_schar_ouvert')::boolean from public.parametres x limit 1), false))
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
