-- FLORE 2027 · Accès · Quatre petites gardes resserrées
-- Préparée le 26/12/2026, posée le 29/12/2026 avec Morgan devant le Dashboard (son oui du jour). (Points NOUVEAU-base-comptes-1 et 4, et une partie d'AUDIT-5)
--
-- À QUOI ÇA SERT : personne n'en profite aujourd'hui, on ferme avant que ça serve.
--   1 et 2. Un membre « Exposants » en lecture seule ne pourra pas répondre aux demandes des exposants à la place de FLORE.
--   3. Figer les prix des options : réservé aux admins complets et à nos programmes, même pour un compte sans adresse.
--   4. Une connexion ouverte par mot de passe ne donne plus aucun droit. FLORE n'utilise que le code reçu par mail :
--      sans cette ligne, quelqu'un qui tient un appareil déjà connecté pourrait se poser un mot de passe et revenir plus tard,
--      même après « Déconnecter tous ses appareils ».
--
-- COMMENT LA POSER
--   1. Copier ce fichier dans flore-exposants/supabase/migrations/ et le .mjs du même nom dans flore-exposants/tests/blocs/
--      (si une migration plus récente est déjà appliquée, renommer les deux avec une date plus récente)
--   2. cd /Users/morganspirli/Desktop/flore-exposants && ./scripts/appliquer-migrations.sh        (essais et simulation)
--   3. Vérifier que la simulation ne cite que les fichiers attendus, puis la même commande avec --appliquer
--   À faire avec Morgan devant le Dashboard ouvert : la 4 touche la fonction qui reconnaît tout le monde.
-- COMMENT VÉRIFIER : recharger le Dashboard et un espace, ils s'ouvrent comme avant. Aucune personne n'est à prévenir.
--   Avant de poser, revérifier que personne n'entre par mot de passe (0 attendu) :
--   select count(*) from auth.mfa_amr_claims where authentication_method = 'password';
-- COMMENT REVENIR EN ARRIÈRE : retour-arriere.sql (même dossier), aussitôt. Aucune donnée n'est touchée.
-- ORDRE : les fichiers 20261225… du dossier de corrections « base-inconnu » portent une date plus ancienne. Les poser avant ou en
--   même temps ; posés après, les renommer d'abord avec une date plus récente (la commande refuse une migration plus ancienne).
-- ESSAYÉE le 26/12/2026 sur une copie de la base en mémoire, comptes inventés : les 4 défauts reproduits avant, disparus après, avec et
--   sans le second code du 08/01, retour en arrière à l'identique. Toute la suite du dépôt : 3 167 essais réussis, 0 échec.
--   Avec celles de « base-inconnu » en plus : 3 186 réussis, 0 échec. Jamais posée dans la vraie base.

-- 1. Réponse à une demande de changement d'espace : la même garde que la modification d'une fiche
create or replace function public.espace_demande_traiter(p_exposant_id uuid, p_accorde boolean, p_reponse text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  e public.exposants;
begin
  if not public.peut_modifier_exposant(p_exposant_id) then
    raise exception 'Accès refusé.';
  end if;
  select * into e from public.exposants where id = p_exposant_id for update;
  if not found or e.espace_demande_statut is distinct from 'en_attente' then
    raise exception 'Aucune demande en attente.';
  end if;
  update public.exposants set
    espace = case when p_accorde then e.espace_demande else espace end,
    espace_demande_statut = case when p_accorde then 'accorde' else 'refuse' end,
    espace_demande_reponse = public.texte_propre(p_reponse, 500)
  where id = p_exposant_id;
  perform prive.notifier(p_exposant_id, 'espace');
end;
$function$;

-- 2. Réponse à une demande de personne ou de véhicule en plus
create or replace function public.renfort_traiter(p_id uuid, p_accorde boolean, p_reponse text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  r public.renforts;
begin
  select * into r from public.renforts where id = p_id for update;
  if not found then
    raise exception 'Demande introuvable.';
  end if;
  if not public.peut_modifier_exposant(r.exposant_id) then
    raise exception 'Accès refusé.';
  end if;
  if r.statut <> 'en_attente' then
    raise exception 'Cette demande a déjà reçu une réponse.';
  end if;
  update public.renforts set
    statut = case when p_accorde then 'accorde' else 'refuse' end,
    reponse = public.texte_propre(p_reponse, 500),
    traite_par = public.email_connecte(),
    traite_le = now()
  where id = p_id;
  if p_accorde then
    if r.objet = 'equipe' then
      update public.exposants set equipe_max = least(8, equipe_max + r.nombre) where id = r.exposant_id;
    else
      update public.exposants set vehicules_max = least(4, vehicules_max + r.nombre) where id = r.exposant_id;
    end if;
  end if;
end;
$function$;

-- 3. Figer les prix des options. À garder dans la même fournée que la 4 : sans elle, une connexion par mot de passe,
--    devenue « sans adresse », passerait ici.
create or replace function public.figer_prix_options()
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_nb integer;
begin
  if not prive.admin_complet_ou_cle() then
    raise exception 'Action réservée à l''administration.' using errcode = '42501';
  end if;
  update public.exposant_options o
     set prix_ht_fige = c.prix_ht
    from public.options_catalogue c
   where c.code = o.option_code
     and o.prix_ht_fige is null
     and c.prix_ht is not null;
  get diagnostics v_nb = row_count;
  return v_nb;
end;
$function$;

-- 4. L'adresse de la personne connectée. « amr » est écrit par Supabase dans le jeton signé : il dit comment la connexion
--    a été ouverte. Un jeton sans « amr », ou dans un autre format, est lu comme avant : personne n'est bloqué par erreur.
create or replace function public.email_connecte()
returns text
language sql
stable
set search_path = ''
as $function$
  select case when coalesce(auth.jwt() -> 'amr', '[]'::jsonb) @> '[{"method":"password"}]'::jsonb then null
              else nullif(lower(btrim(coalesce(auth.jwt() ->> 'email', ''))), '') end
$function$;
