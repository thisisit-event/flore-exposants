-- FLORE 2027 · Accès · « Déconnecter tous ses appareils » (téléphone ou ordinateur perdu)
-- Repris TEL QUEL de la correction du 25/12/2026, revérifié le 26/12. PAS APPLIQUÉ. Attend l'accord de Morgan.
--
-- À QUOI ÇA SERT : fermer d'un coup toutes les connexions d'une adresse. Aujourd'hui une connexion n'a pas de fin côté serveur :
-- les « 30 jours » du Dashboard sont comptés par l'appareil lui-même.
-- Réservé à un administrateur complet, ou à Claude avec la clé du Trousseau. Un jeton déjà ouvert vit encore une heure au plus :
-- pour couper tout de suite, retirer aussi l'accès de la personne.
--
-- COMMENT LE POSER
--   1. Copier ce fichier dans /Users/morganspirli/Desktop/flore-exposants/supabase/migrations/
--   2. cd /Users/morganspirli/Desktop/flore-exposants && ./scripts/appliquer-migrations.sh
--      (essais et simulation : rien n'est modifié ; la liste ne doit citer que les fichiers attendus)
--   3. La même commande avec --appliquer. Attendu à la fin : « Rien n'est ouvert aux visiteurs anonymes. »
--   Avant l'étape 2, pour que les essais passent : poser une fois 0-bouchons-des-essais.diff (dossier des corrections), et
--   copier le fichier .mjs du même nom que celui-ci dans flore-exposants/tests/blocs/.
-- COMMENT S'EN SERVIR (Supabase > SQL Editor) : select public.acces_deconnecter('adresse de la personne');   la personne redemande un code.
-- COMMENT VÉRIFIER : la réponse dit combien de connexions ont été fermées ; une ligne « deconnexion » apparaît dans le journal.
-- COMMENT REVENIR EN ARRIÈRE : drop function public.acces_deconnecter(text);

create or replace function public.acces_deconnecter(p_email text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_n     int;
begin
  if not (public.est_admin_complet() or coalesce(current_setting('role', true), '') = 'service_role') then
    raise exception 'Réservé à un administrateur complet.' using errcode = '42501';
  end if;
  if v_email = '' then raise exception 'Indiquez une adresse.' using errcode = '22023'; end if;
  delete from auth.sessions s using auth.users u where u.id = s.user_id and lower(u.email) = v_email;
  get diagnostics v_n = row_count;
  insert into public.journal (qui, action, section, details)
  values (coalesce(public.email_connecte(), 'claude'), 'deconnexion', 'acces', jsonb_build_object('email', v_email, 'sessions', v_n));
  return jsonb_build_object('ok', true, 'sessions', v_n);
end;
$$;
revoke execute on function public.acces_deconnecter(text) from public, anon;
grant execute on function public.acces_deconnecter(text) to authenticated, service_role;
