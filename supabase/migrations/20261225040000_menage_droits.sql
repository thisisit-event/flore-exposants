-- FLORE 2027 · Base · Ménage de droits inutiles (version du 26/12/2026, complète celle du 25/12)
-- PRÉPARÉE, PAS APPLIQUÉE. Attend l'accord de Morgan.
--
-- À QUOI ÇA SERT : retirer aux comptes connectés des droits techniques dont aucune page ne se sert, et éviter qu'une
-- fonction ajoutée demain soit ouverte à tout internet par simple oubli.
--
-- Ce n'est pas une porte ouverte aujourd'hui : l'adresse publique de la base ne sait pas vider une table, et les quatre
-- fonctions citées en bas ne sont pas joignables de l'extérieur (contrôlé le 26/12). C'est une ceinture en plus.
--
-- COMMENT LE POSER
--   1. Copier ce fichier dans /Users/morganspirli/Desktop/flore-exposants/supabase/migrations/
--   2. cd /Users/morganspirli/Desktop/flore-exposants && ./scripts/appliquer-migrations.sh
--      (essais et simulation : rien n'est modifié ; la liste ne doit citer que les fichiers attendus)
--   3. La même commande avec --appliquer. Attendu à la fin : « Rien n'est ouvert aux visiteurs anonymes. »
--   Avant l'étape 2, pour que les essais passent : poser une fois 0-bouchons-des-essais.diff (dossier des corrections), et
--   copier le fichier .mjs du même nom que celui-ci dans flore-exposants/tests/blocs/.
-- COMMENT VÉRIFIER : la requête de contrôle en bas de ce fichier rend 0, 0 et « non ».
-- COMMENT REVENIR EN ARRIÈRE : les lignes « Retour en arrière » en bas de ce fichier.

-- 1. Vider une table, y poser un déclencheur, une référence, ou lancer son entretien : inutile à un compte connecté.
revoke truncate, references, trigger, maintain on all tables in schema public from authenticated;
alter default privileges in schema public revoke truncate, references, trigger, maintain on tables from authenticated;

-- 2. Une fonction neuve n'est plus appelable par tout le monde d'office : il faudra l'ouvrir exprès, par un « grant ».
--    C'est déjà la règle écrite dans nos migrations (« revoke … from public » à chaque fonction) : ici, un oubli ne coûte plus rien.
alter default privileges for role postgres revoke execute on functions from public;

-- 3. Trois fonctions internes gardées ouvertes « à tous » par oubli, sans effet (elles sont dans des tiroirs fermés).
revoke execute on function prive.fiche_json(uuid), droits.actions_maj(), droits.questions_compta_maj() from public;

-- CONTRÔLE (lecture seule) :
--   select
--     (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
--       where n.nspname = 'public' and c.relkind = 'r'
--         and has_table_privilege('authenticated', c.oid, 'TRUNCATE,REFERENCES,TRIGGER,MAINTAIN'))                as tables_encore_ouvertes,
--     (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--       where n.nspname in ('prive', 'droits') and has_function_privilege('anon', p.oid, 'EXECUTE'))              as fonctions_internes_ouvertes,
--     case when exists (select 1 from pg_default_acl where defaclrole = 'postgres'::regrole and defaclnamespace = 0
--       and defaclobjtype = 'f') then 'non' else 'oui' end                                                        as nouvelle_fonction_ouverte_a_tous;
--
-- Retour en arrière :
--   grant truncate, references, trigger, maintain on all tables in schema public to authenticated;
--   alter default privileges in schema public grant truncate, references, trigger, maintain on tables to authenticated;
--   alter default privileges for role postgres grant execute on functions to public;
--   grant execute on function prive.fiche_json(uuid), droits.actions_maj(), droits.questions_compta_maj() to public;
