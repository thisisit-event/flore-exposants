-- FLORE 2027 · Journal · Les fiches des bénévoles et du comité n'y sont plus recopiées en clair
-- PRÉPARÉE LE 26/12/2026, PAS APPLIQUÉE. Attend l'accord de Morgan. (Point NOUVEAU-base-comptes-3)
--
-- À QUOI ÇA SERT : le journal continue de dire qui a changé une fiche et quand, mais n'écrit plus les allergies, le régime,
-- la date de naissance ni la personne à prévenir. Même quand on efface une personne : aujourd'hui, effacer une fiche
-- recopie toute la fiche dans le journal.
--
-- COMMENT LA POSER
--   1. Copier ce fichier dans flore-exposants/supabase/migrations/ et le .mjs du même nom dans flore-exposants/tests/blocs/
--      (si une migration plus récente est déjà appliquée, renommer les deux avec une date plus récente)
--   2. cd /Users/morganspirli/Desktop/flore-exposants && ./scripts/appliquer-migrations.sh        (essais et simulation)
--   3. Vérifier que la simulation ne cite que les fichiers attendus, puis la même commande avec --appliquer
--   4. Ensuite seulement, et si Morgan dit oui : nettoyer-anciennes-lignes.sql (même dossier)
-- COMMENT VÉRIFIER : la requête de contrôle en bas de ce fichier rend « equipes_journal ».
-- COMMENT REVENIR EN ARRIÈRE : retour-arriere.sql (même dossier). Aucune donnée n'est touchée par cette migration.
-- ORDRE : les fichiers 20261225… du dossier de corrections « base-inconnu » portent une date plus ancienne. Les poser avant ou en
--   même temps ; posés après, les renommer d'abord avec une date plus récente (la commande refuse une migration plus ancienne).
-- AUCUN ÉCRAN NE CHANGE : aucune page du Dashboard ne lit ces lignes (cherché le 26/12 dans flore-qg/assets).
-- ESSAYÉE le 26/12/2026 sur une copie de la base en mémoire, données inventées : défaut reproduit avant, disparu après, retour en
--   arrière à l'identique. Toute la suite du dépôt avec les deux fichiers de ce dossier : 3 167 essais réussis, 0 échec.
--   Avec celles de « base-inconnu » en plus : 3 186 réussis, 0 échec. Jamais posée dans la vraie base.

create or replace function droits.equipes_journal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_qui   text := coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude');
  v_new   jsonb := case when tg_op = 'DELETE' then null else to_jsonb(new) end;
  v_old   jsonb := case when tg_op = 'INSERT' then null else to_jsonb(old) end;
  v_ligne jsonb := coalesce(v_new, v_old);
  v_prive text[] := case tg_table_name
                      when 'personnes' then array['prenom', 'nom', 'competences', 'taille']
                      when 'personnes_coordonnees' then array['telephone', 'email', 'ville', 'message', 'notes']
                      -- Profils : tout est masqué, sauf cette courte liste (dates et accords oui/non). Un champ ajouté demain
                      -- sera masqué d'office.
                      when 'personnes_profils' then array(
                        select k from jsonb_object_keys(v_ligne) as k
                         where k <> all (array['personne_id', 'repondu_le', 'cree_le', 'image_nom', 'image_photo', 'image_metier',
                                               'image_instagram', 'image_signee_le', 'convention_version', 'convention_signee_le']))
                      else '{}'::text[] end;
  v_det   jsonb;
  v_modif jsonb;
begin
  v_det := jsonb_strip_nulls(jsonb_build_object(
             'id', v_ligne -> 'id', 'personne_id', v_ligne -> 'personne_id', 'poste_id', v_ligne -> 'poste_id',
             'code', v_ligne -> 'code',
             'nom', case when tg_table_name in ('equipes', 'postes') then v_ligne -> 'nom' end));
  if tg_op = 'UPDATE' then
    select jsonb_object_agg(n.cle, case when n.cle = any (v_prive) then '"(modifié)"'::jsonb else n.valeur end)
      into v_modif
      from jsonb_each(v_new) as n(cle, valeur)
     where n.cle not in ('maj_le', 'maj_par', 'statut_le', 'statut_par')
       and (v_old -> n.cle) is distinct from n.valeur;
    if v_modif is null then return null; end if;
    v_det := v_det || v_modif;
  elsif tg_table_name = 'personnes' then
    v_det := v_det || jsonb_strip_nulls(jsonb_build_object('type', v_ligne -> 'type', 'statut', v_ligne -> 'statut',
                                                            'source', v_ligne -> 'source'));
  elsif tg_table_name in ('equipes', 'postes') and tg_op = 'INSERT' then
    v_det := v_det || (v_ligne - 'cree_le' - 'maj_le' - 'maj_par' - 'creneaux');
  end if;
  insert into public.journal (exposant_id, qui, action, section, details)
  values (null, v_qui, case tg_op when 'INSERT' then 'ajout' when 'UPDATE' then 'modification' else 'suppression' end,
          tg_table_name, v_det);
  return null;
end;
$function$;

create or replace trigger personnes_profils_journal
  after insert or delete or update on public.personnes_profils
  for each row execute function droits.equipes_journal();

-- Contrôle : select p.proname from pg_trigger t join pg_proc p on p.oid = t.tgfoid
--            where t.tgrelid = 'public.personnes_profils'::regclass and t.tgname = 'personnes_profils_journal';
