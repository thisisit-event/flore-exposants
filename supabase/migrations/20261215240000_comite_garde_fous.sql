-- FLORE 2027 · Garde-fous du comité (décisions de Morgan du 15/12/2026, après les tests du parcours comité).
-- Le comité (contrôle sans gluten et sans lactose des exposants) a l'onglet Exposants en écriture. Quatre trous fermés :
--
--   b. Demandes d'accès à l'espace exposant : lire, valider, refuser, donner, retirer et réexaminer sont réservés à
--      l'administrateur complet. droits.acces_rubrique('exposant') ne renvoie plus « exposants » mais une rubrique que
--      personne ne peut recevoir (« admin_complet », absente de la liste fermée de acces) : droits.peut() ne répond oui
--      qu'à l'admin complet. La règle de lecture de demandes_acces et les six fonctions suivent d'elles-mêmes.
--      Partenaire, équipe et presse : inchangés.
--   c. Adresses de connexion et ouverture d'un espace exposant (exposants.emails_acces, exposants.acces_ouvert) :
--      un compte connecté ne les change en direct que s'il est administrateur complet. Les fonctions d'accès
--      (espace_acces_valider, espace_acces_donner, espace_acces_retirer, acces_couper_espaces, espace_ajouter_acces,
--      espace_retirer_acces de l'exposant…) tournent en SECURITY DEFINER : leur rôle n'est ni authenticated ni anon,
--      elles gardent leurs propres contrôles. La clé serveur passe aussi.
--   e. Majorité : une personne de type comite n'est acceptée qu'avec sa majorité confirmée, comme un bénévole.
--      Créée par la validation d'une demande d'accès sans majorité connue, elle arrive « en_attente » : on confirme sa
--      majorité puis on l'accepte dans l'Organigramme.
--   g. Une personne de type comite ou bureau retirée de l'équipe (benevole_decider 'retire', donc aussi
--      espace_acces_retirer et acces_couper_espaces) perd l'accès au Dashboard : son membre (même adresse) passe
--      actif = false. La remise dans l'équipe ne le réactive pas : l'administrateur le fait à la main.
--
-- Rien pour anon. Aucune donnée ici (dépôt public).

-- ===========================================================================
-- b. Demandes d'accès exposant : administrateur complet seulement
-- ===========================================================================
create or replace function droits.acces_rubrique(p_espace text)
returns text language sql immutable set search_path = ''
as $$ select case p_espace when 'exposant' then 'admin_complet' when 'partenaire' then 'partenaires' when 'equipe' then 'equipes' when 'presse' then 'presse' end $$;

comment on function droits.acces_rubrique(text) is
  'Rubrique qui gère les demandes d''accès d''un espace. Exposant : « admin_complet », rubrique que personne ne reçoit (administrateur complet seulement, 15/12/2026).';

-- ===========================================================================
-- c. Adresses de connexion et ouverture : jamais en direct sans l'administrateur complet
-- ===========================================================================
-- Pas de SECURITY DEFINER ici : current_user doit rester celui de l'appel (authenticated ou anon par l'API,
-- propriétaire des fonctions d'accès quand la modification vient de l'une d'elles)
create or replace function prive.exposants_verrou_acces()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon')
     and (new.emails_acces is distinct from old.emails_acces or new.acces_ouvert is distinct from old.acces_ouvert)
     and not public.est_admin_complet() then
    raise exception 'Seul l''administrateur complet change les adresses de connexion ou ouvre et ferme l''espace d''un exposant.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke execute on function prive.exposants_verrou_acces() from public, anon, authenticated;

-- Après exposants_normaliser (ordre alphabétique) : les adresses sont déjà en minuscules et triées
drop trigger if exists exposants_verrou_acces on public.exposants;
create trigger exposants_verrou_acces before update on public.exposants
  for each row execute function prive.exposants_verrou_acces();

-- ===========================================================================
-- e. Majorité confirmée pour accepter un membre du comité
-- ===========================================================================
create or replace function prive.personnes_majorite_comite()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.type <> 'comite' or new.statut <> 'accepte' or new.majeur is true then
    return new;
  end if;
  if tg_op = 'INSERT' then
    -- Création par une demande d'accès validée (majorité inconnue) : en attente, à accepter dans l'Organigramme
    new.statut := 'en_attente';
    return new;
  end if;
  if new.statut is distinct from old.statut or new.type is distinct from old.type or new.majeur is distinct from old.majeur then
    raise exception 'Majorité non confirmée : un membre du comité accepté doit avoir 18 ans ou plus le 16 avril 2027. Confirmez d''abord sa majorité.'
      using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke execute on function prive.personnes_majorite_comite() from public, anon, authenticated;

-- Après personnes_a_controler (qui pose le statut), avant personnes_avant (auteur et date du statut)
drop trigger if exists personnes_b_majorite on public.personnes;
create trigger personnes_b_majorite before insert or update on public.personnes
  for each row execute function prive.personnes_majorite_comite();

-- ===========================================================================
-- g. Comité ou bureau retiré de l'équipe : plus d'accès au Dashboard
-- ===========================================================================
create or replace function prive.personnes_retrait_dashboard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform set_config('flore.qui', coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude'), true);
  update public.membres m
     set actif = false
   where m.actif
     and m.email in (select c.email from public.personnes_coordonnees c where c.personne_id = new.id and c.email is not null);
  return null;
end;
$$;
revoke execute on function prive.personnes_retrait_dashboard() from public, anon, authenticated;

drop trigger if exists personnes_retrait_dashboard on public.personnes;
create trigger personnes_retrait_dashboard after update of statut on public.personnes
  for each row
  when (new.statut = 'retire' and old.statut is distinct from 'retire' and new.type in ('comite', 'bureau'))
  execute function prive.personnes_retrait_dashboard();
