-- FLORE 2027 · Formulaires publics · Un frein par connexion internet
-- Repris de la correction du 25/12/2026, revérifié le 26/12, avec UN changement : 15 envois par heure et 40 par jour, au lieu de
-- 5 et 15. Raison : en 4G, beaucoup de visiteurs partagent la même adresse internet ; à 5, de vraies personnes auraient été
-- refusées un soir de story. PAS APPLIQUÉ. Attend l'accord de Morgan.
--
-- À QUOI ÇA SERT : empêcher un plaisantin ou un petit robot de remplir nos 4 formulaires ouverts (bénévoles, Club, Pack Digital,
-- demande d'accès) jusqu'au plafond, ce qui les fermerait aux vraies personnes. Aucune donnée n'est en jeu, c'est du sabotage.
-- L'adresse internet n'est jamais gardée : seulement son empreinte, effacée après un jour.
-- Les ajouts faits depuis le Dashboard ou par nos robots ne sont pas concernés.
-- Limite : quelqu'un qui loue beaucoup de connexions passe quand même.
--
-- COMMENT LE POSER
--   1. Copier ce fichier dans /Users/morganspirli/Desktop/flore-exposants/supabase/migrations/
--   2. cd /Users/morganspirli/Desktop/flore-exposants && ./scripts/appliquer-migrations.sh
--      (essais et simulation : rien n'est modifié ; la liste ne doit citer que les fichiers attendus)
--   3. La même commande avec --appliquer. Attendu à la fin : « Rien n'est ouvert aux visiteurs anonymes. »
--   Avant l'étape 2, pour que les essais passent : poser une fois 0-bouchons-des-essais.diff (dossier des corrections), et
--   copier le fichier .mjs du même nom que celui-ci dans flore-exposants/tests/blocs/.
-- COMMENT VÉRIFIER : envoyer une demande d'accès d'essai depuis la page, elle arrive dans le Dashboard ; puis
--   select formulaire, count(*) from prive.formulaires_debit group by 1;   attendu : 1 ligne (puis supprimer la demande d'essai)
-- COMMENT REVENIR EN ARRIÈRE (Supabase > SQL Editor) :
--   drop trigger if exists a_frein_formulaire on public.personnes;            drop trigger if exists a_frein_formulaire on public.club_membres;
--   drop trigger if exists a_frein_formulaire on public.partenaires_digital;  drop trigger if exists a_frein_formulaire on public.demandes_acces;
--   drop function if exists prive.formulaire_frein();                         drop table if exists prive.formulaires_debit;

create table prive.formulaires_debit (
  id         bigint generated always as identity primary key,
  formulaire text not null,
  empreinte  text not null,
  le         timestamptz not null default now()
);
create index formulaires_debit_recherche on prive.formulaires_debit (empreinte, formulaire, le);
alter table prive.formulaires_debit enable row level security;
revoke all on prive.formulaires_debit from public, anon, authenticated;

create or replace function prive.formulaire_frein()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_entetes json := nullif(current_setting('request.headers', true), '')::json;
  v_ip      text := nullif(btrim(split_part(coalesce(v_entetes ->> 'cf-connecting-ip', v_entetes ->> 'x-forwarded-for', ''), ',', 1)), '');
  v_e       text;
begin
  delete from prive.formulaires_debit d where d.le < now() - interval '1 day';
  if v_ip is null then return new; end if;   -- pas une requête du site (script, test, éditeur SQL)
  v_e := droits.empreinte(v_ip);
  if (select count(*) from prive.formulaires_debit d
       where d.empreinte = v_e and d.formulaire = tg_argv[0] and d.le > now() - interval '1 hour') >= 15
     or (select count(*) from prive.formulaires_debit d
          where d.empreinte = v_e and d.formulaire = tg_argv[0]) >= 40 then
    raise exception 'Plusieurs envois viennent d''arriver depuis votre connexion. Réessayez plus tard ou écrivez à contact@flore-festival.fr.'
      using errcode = '22023';
  end if;
  insert into prive.formulaires_debit (formulaire, empreinte) values (tg_argv[0], v_e);
  return new;
end;
$$;
revoke execute on function prive.formulaire_frein() from public, anon, authenticated;

create trigger a_frein_formulaire before insert on public.personnes
  for each row when (new.source = 'candidature') execute function prive.formulaire_frein('benevole');
create trigger a_frein_formulaire before insert on public.club_membres
  for each row when (new.source = 'candidature') execute function prive.formulaire_frein('club');
create trigger a_frein_formulaire before insert on public.partenaires_digital
  for each row when (new.source = 'site') execute function prive.formulaire_frein('digital');
create trigger a_frein_formulaire before insert on public.demandes_acces
  for each row when (new.origine = 'site') execute function prive.formulaire_frein('acces');
