-- FLORE 2027 · Accès aux espaces : pouvoir revenir en arrière (15/12/2026)
-- Un audit a relevé cinq gestes sans retour possible. Cette migration donne à chacun son geste inverse, avec les mêmes
-- droits que le geste d'origine, sans rien envoyer : aucun e-mail ne part de la base.
--
--   1. Équipe : une personne retirée se remet dans l'équipe par benevole_decider(…, 'accepte') (déjà permis par la base,
--      seul l'écran manquait). Ses créneaux et son rôle de responsable ne reviennent pas : ils sont à réattribuer.
--   2. Presse : presse_acces_retirer(email) coupe d'un coup l'accès d'une adresse (ses demandes acceptées ou traitées
--      passent « retiree », nouveau statut) ; presse_acces_rendre(email) rend le statut d'avant (statut_avant_retrait).
--      mon_email_presse() et hook_avant_creation_compte ne comptent que « acceptee » et « traitee » : « retiree » ferme
--      l'espace et la création de compte, « rendre » les rouvre, sans toucher à ces fonctions.
--   3. Demandes d'accès : espace_acces_reexaminer(demande) remet une demande refusée (ou dont l'accès a été retiré) dans
--      « À traiter » ; espace_acces_retirer(demande) coupe l'accès ouvert par une demande validée : adresse retirée de la
--      fiche exposant ou partenaire (fiche fermée si c'était sa dernière adresse), personne retirée de l'équipe,
--      accès presse retiré. La demande passe « retiree » (nouveau statut) et peut être réexaminée. espace_acces_valider
--      remet dans l'équipe une personne « retire » (seul changement de cette fonction).
--   4. Exposants : exposants.acces_ouvert_le, posé par la base à la première vraie ouverture (jamais pour une fiche de
--      test, jamais écrit par un compte). Le verrou d'ouverture laisse rouvrir, avant l'ouverture générale, une fiche qui
--      a déjà été ouverte une fois. Le reste du verrou est inchangé (fiches de test, adresses).
--   5. Membres du Dashboard : acces_espaces_de(email) liste les espaces publics où une adresse a encore un accès ;
--      acces_couper_espaces(email) les coupe tous. Réservées à l'administrateur complet.
--
-- Toutes les fonctions appelables : security definer, search_path vide, droit vérifié en tête, rien pour anon.

-- ===========================================================================
-- 4. Exposants : date de première ouverture et verrou
-- ===========================================================================
alter table public.exposants add column if not exists acces_ouvert_le timestamptz;
comment on column public.exposants.acces_ouvert_le is
  'Première ouverture réelle de l''accès (fiche hors test), posée par la base. Non nulle : la fiche peut être rouverte avant l''ouverture générale des espaces exposants.';

-- Reprise : fiches ouvertes aujourd'hui, et fiches ouvertes puis refermées depuis la pose du verrou (12/12/2026).
-- Le journal d'avant le verrou est ignoré : la migration 20261210002725 avait ouvert toutes les fiches d'un coup.
-- Déclencheurs coupés le temps de la reprise : ni journal, ni maj_le, ni recalcul pour une colonne technique.
alter table public.exposants disable trigger user;
update public.exposants e
   set acces_ouvert_le = coalesce(
         (select min(j.le) from public.journal j
           where j.exposant_id = e.id and j.section = 'exposants' and j.action in ('ajout', 'modification')
             and j.le >= timestamptz '2026-12-12 00:00:00+01'
             and j.details ->> 'acces_ouvert' = 'true'
             and (j.details ->> 'fiche_test') is distinct from 'true'),
         case when e.acces_ouvert then now() end)
 where not e.fiche_test and e.acces_ouvert_le is null;
alter table public.exposants enable trigger user;

create or replace function prive.exposants_acces_ouvert_le()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Jamais écrite par un compte : recopiée de l'ancienne valeur, posée seulement à la première vraie ouverture
  if tg_op = 'INSERT' then
    new.acces_ouvert_le := case when coalesce(new.acces_ouvert, false) and not coalesce(new.fiche_test, false) then now() end;
  else
    new.acces_ouvert_le := coalesce(old.acces_ouvert_le,
                                    case when coalesce(new.acces_ouvert, false) and not coalesce(new.fiche_test, false) then now() end);
  end if;
  return new;
end;
$$;
drop trigger if exists exposants_acces_ouvert_le on public.exposants;
create trigger exposants_acces_ouvert_le before insert or update on public.exposants
  for each row execute function prive.exposants_acces_ouvert_le();

-- Même verrou que 20261215060000, une seule différence en b : une fiche déjà ouverte une fois (old.acces_ouvert_le)
-- se rouvre. Le verrou lit l'ancienne valeur (OLD) : l'ordre des déclencheurs n'y change rien.
create or replace function prive.exposants_ouverture_verrou()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- a. Fiche de test : marquée ou démarquée par l'admin complet (ou la clé secrète) seulement, à toute date
  if ((tg_op = 'INSERT' and new.fiche_test) or (tg_op = 'UPDATE' and new.fiche_test is distinct from old.fiche_test))
     and not prive.admin_complet_ou_cle() then
    raise exception 'Seul l''admin complet marque ou démarque une fiche de test.' using errcode = '42501';
  end if;

  if coalesce((select p.ouverture_exposants from public.parametres p where p.id), false) then
    return new;
  end if;

  -- b. Avant l'ouverture générale, aucune vraie fiche ne s'ouvre pour la première fois : création ouverte,
  --    fermé vers ouvert d'une fiche jamais ouverte, ou fiche de test ouverte qui redevient une vraie fiche.
  --    Une fiche fermée après une vraie ouverture (acces_ouvert_le posé) se rouvre.
  if new.acces_ouvert
     and not new.fiche_test
     and (tg_op = 'INSERT' or (not old.acces_ouvert and old.acces_ouvert_le is null) or old.fiche_test) then
    raise exception 'Les espaces exposants ne sont pas encore ouverts. Un administrateur complet les ouvre dans Demandes d''accès.'
      using errcode = '42501',
            hint = 'Seules les fiches de test, et les fiches déjà ouvertes une fois, s''ouvrent avant l''ouverture. Les accès déjà ouverts restent ouverts.';
  end if;

  -- c. Avant l'ouverture, une fiche de test (ouverte ou non) ne reçoit pas de vraie adresse sans l'admin complet.
  --    emails_acces est déjà normalisé (exposants_normaliser passe avant, ordre alphabétique).
  if tg_op = 'UPDATE'
     and new.fiche_test
     and not prive.admin_complet_ou_cle()
     and exists (select 1 from unnest(new.emails_acces) as x(email)
                  where not (x.email = any (coalesce(old.emails_acces, '{}'))) and not prive.email_fictif_ou_flore(x.email)) then
    raise exception 'Les espaces exposants ne sont pas encore ouverts. Sur une fiche de test, seul l''admin complet ajoute une adresse de connexion (une adresse fictive ou @flore-festival.fr reste possible).'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

-- ===========================================================================
-- 2. Presse : statut « retiree » et statut d'avant le retrait
-- ===========================================================================
alter table public.presse_demandes drop constraint if exists presse_demandes_statut_check;
alter table public.presse_demandes add constraint presse_demandes_statut_check
  check (statut in ('nouvelle', 'acceptee', 'refusee', 'traitee', 'retiree'));
alter table public.presse_demandes add column if not exists statut_avant_retrait text
  check (statut_avant_retrait in ('acceptee', 'traitee'));
comment on column public.presse_demandes.statut_avant_retrait is
  'Statut au moment du retrait d''accès (presse_acces_retirer), rendu par presse_acces_rendre. Écrit par la base seulement.';

create or replace function public.presse_acces_retirer(p_email text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_e   text := lower(btrim(coalesce(p_email, '')));
  v_qui text;
  v_n   int := 0;
begin
  if not (public.peut('presse', 'ecriture') or public.est_admin_complet()) then
    raise exception 'Accès refusé.' using errcode = '42501';
  end if;
  if v_e = '' then raise exception 'Adresse manquante.' using errcode = '22023'; end if;
  v_qui := coalesce(public.email_connecte(), 'claude');
  perform set_config('flore.qui', v_qui, true);
  perform set_config('flore.presse_decider', 'oui', true);
  update public.presse_demandes
     set statut_avant_retrait = statut, statut = 'retiree', statut_le = now(), statut_par = v_qui
   where email = v_e and statut in ('acceptee', 'traitee');
  get diagnostics v_n = row_count;
  perform set_config('flore.presse_decider', '', true);
  -- La demande d'accès qui avait ouvert l'espace suit, pour un historique juste dans Demandes d'accès
  update public.demandes_acces set statut = 'retiree', traite_le = now(), traite_par = v_qui, maj_le = now()
   where espace = 'presse' and email = v_e and statut = 'validee';
  return jsonb_build_object('ok', true, 'retirees', v_n);
end;
$$;

create or replace function public.presse_acces_rendre(p_email text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_e   text := lower(btrim(coalesce(p_email, '')));
  v_qui text;
  v_n   int := 0;
begin
  if not (public.peut('presse', 'ecriture') or public.est_admin_complet()) then
    raise exception 'Accès refusé.' using errcode = '42501';
  end if;
  if v_e = '' then raise exception 'Adresse manquante.' using errcode = '22023'; end if;
  v_qui := coalesce(public.email_connecte(), 'claude');
  perform set_config('flore.qui', v_qui, true);
  perform set_config('flore.presse_decider', 'oui', true);
  update public.presse_demandes
     set statut = coalesce(statut_avant_retrait, 'acceptee'), statut_avant_retrait = null, statut_le = now(), statut_par = v_qui
   where email = v_e and statut = 'retiree';
  get diagnostics v_n = row_count;
  perform set_config('flore.presse_decider', '', true);
  if v_n > 0 then
    update public.demandes_acces set statut = 'validee', traite_le = now(), traite_par = v_qui, maj_le = now()
     where espace = 'presse' and email = v_e and statut = 'retiree';
  end if;
  return jsonb_build_object('ok', true, 'rendues', v_n);
end;
$$;

-- ===========================================================================
-- 3. Demandes d'accès : réexaminer, retirer
-- ===========================================================================
alter table public.demandes_acces drop constraint if exists demandes_acces_statut_check;
alter table public.demandes_acces add constraint demandes_acces_statut_check
  check (statut in ('nouvelle', 'validee', 'refusee', 'retiree'));

-- Valider : identique à 20261215020000, sauf l'équipe : une personne « retire » dont la demande est réexaminée puis
-- validée revient dans l'équipe (avant : refus « acceptez-la dans l'Organigramme »).
create or replace function public.espace_acces_valider(p_demande uuid, p_cible uuid default null, p_type text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_d   public.demandes_acces;
  v_qui text := coalesce(public.email_connecte(), 'claude');
  v_id  uuid := p_cible;
  v_nom text;
  v_ouvert boolean := true;
begin
  select * into v_d from public.demandes_acces where id = p_demande for update;
  if not found then raise exception 'Demande introuvable.'; end if;
  if not droits.peut(droits.acces_rubrique(v_d.espace), 'ecriture') then raise exception 'Accès refusé.' using errcode = '42501'; end if;
  if v_d.statut <> 'nouvelle' then raise exception 'Cette demande est déjà traitée.' using errcode = '22023'; end if;
  v_nom := nullif(btrim(concat_ws(' ', v_d.prenom, v_d.nom)), '');
  perform set_config('flore.qui', v_qui, true);

  if v_d.espace = 'exposant' then
    if v_id is null then
      insert into public.exposants (slug, nom_affiche, responsable, responsable_prenom, email, emails_acces, acces_ouvert, etape, note_interne)
      values (droits.slug_libre(coalesce(v_d.structure, v_nom, split_part(v_d.email, '@', 1))), coalesce(v_d.structure, v_nom, v_d.email), v_nom, v_d.prenom,
              v_d.email, array[v_d.email], true, 'prospect', case when v_d.message is not null then 'Demande d''accès : ' || v_d.message end)
      returning id into v_id;
    else
      if (select cardinality(x.emails_acces) from public.exposants x where x.id = v_id) >= 3
         and not exists (select 1 from public.exposants x where x.id = v_id and v_d.email = any (x.emails_acces)) then
        raise exception 'Cette structure a déjà 3 adresses : retirez-en une dans sa fiche.' using errcode = '22023';
      end if;
      update public.exposants
         set emails_acces = case when v_d.email = any (emails_acces) then emails_acces else emails_acces || v_d.email end, acces_ouvert = true
       where id = v_id;
      if not found then raise exception 'Structure introuvable.'; end if;
    end if;
  elsif v_d.espace = 'partenaire' then
    if not public.est_admin_complet() then
      raise exception 'Seul l''administrateur ouvre l''espace d''un partenaire.' using errcode = '42501';
    end if;
    if v_id is null then raise exception 'Choisissez le partenaire à qui donner cet accès.' using errcode = '22023'; end if;
    if (select cardinality(x.emails_acces) from public.partenaires x where x.id = v_id) >= 5
       and not exists (select 1 from public.partenaires x where x.id = v_id and v_d.email = any (x.emails_acces)) then
      raise exception 'Ce partenaire a déjà 5 adresses : retirez-en une dans sa fiche.' using errcode = '22023';
    end if;
    update public.partenaires
       set emails_acces = case when v_d.email = any (emails_acces) then emails_acces else emails_acces || v_d.email end, acces_ouvert = true
     where id = v_id;
    if not found then raise exception 'Partenaire introuvable.'; end if;
  elsif v_d.espace = 'presse' then
    -- Une demande presse acceptée : le journaliste se connecte à l'espace presse et voit le kit
    if v_d.structure is null then raise exception 'Le nom du média manque : refusez et demandez-lui de recommencer.' using errcode = '22023'; end if;
    insert into public.presse_demandes (prenom, nom, email, media, objets, sujet)
    values (coalesce(v_d.prenom, split_part(v_d.email, '@', 1)), coalesce(v_d.nom, '-'), v_d.email, left(regexp_replace(v_d.structure, '[<>]', '', 'g'), 120), array['visuels'],
            left(coalesce(regexp_replace(v_d.message, '[<>]', '', 'g'), 'Accès à l''espace presse et au kit'), 2000))
    returning id into v_id;
    perform public.presse_demande_decider(v_id, 'acceptee', 'Accès ouvert depuis Demandes d''accès');
    v_ouvert := coalesce((select x.presse_espace_ouvert from public.parametres x limit 1), false);
  else
    if coalesce(p_type, 'benevole') not in ('benevole', 'comite', 'bureau', 'pro') then raise exception 'Profil inconnu.' using errcode = '22023'; end if;
    select c.personne_id into v_id from public.personnes_coordonnees c where c.email = v_d.email;
    if v_id is not null then
      -- Personne retirée (accès retiré par erreur) : remise dans l'équipe par benevole_decider (droits et majorité vérifiés)
      if (select p.statut from public.personnes p where p.id = v_id) = 'retire' then
        perform public.benevole_decider(v_id, 'accepte');
      elsif (select p.statut from public.personnes p where p.id = v_id) <> 'accepte' then
        raise exception 'Cette adresse a déjà une candidature : acceptez-la dans l''Organigramme.' using errcode = '22023';
      end if;
    else
      insert into public.personnes (prenom, nom, type, statut, source)
      values (coalesce(v_d.prenom, split_part(v_d.email, '@', 1)), v_d.nom, coalesce(p_type, 'benevole'), 'accepte', 'qg') returning id into v_id;
      insert into public.personnes_coordonnees (personne_id, email) values (v_id, v_d.email);
    end if;
    v_ouvert := coalesce((select x.benevole_espace_ouvert from public.parametres x limit 1), false);
  end if;

  update public.demandes_acces set statut = 'validee', cible = v_id, traite_le = now(), traite_par = v_qui, maj_le = now() where id = p_demande;
  return jsonb_build_object('ok', true, 'email', v_d.email, 'espace', v_d.espace, 'cible', v_id, 'espace_ouvert', v_ouvert);
end;
$$;

-- Couper l'accès d'une adresse à un espace. Interne : appelée par des fonctions qui ont déjà vérifié le droit.
-- Exposant, partenaire : l'adresse quitte la fiche (fiche fermée si c'était la dernière). Club, équipe : statut
-- « retire » par club_decider et benevole_decider (leurs propres contrôles s'appliquent). Presse : presse_acces_retirer.
-- p_cible (facultatif) limite à une fiche, une personne ou un membre précis. Renvoie le nombre d'accès coupés.
create or replace function droits.acces_couper(p_espace text, p_email text, p_cible uuid default null)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  v_e  text := lower(btrim(coalesce(p_email, '')));
  v_n  int := 0;
  v_id uuid;
begin
  if v_e = '' then return 0; end if;
  if p_espace = 'exposant' then
    update public.exposants
       set emails_acces = array_remove(emails_acces, v_e),
           acces_ouvert = acces_ouvert and cardinality(array_remove(emails_acces, v_e)) > 0
     where v_e = any (emails_acces) and (p_cible is null or id = p_cible);
    get diagnostics v_n = row_count;
  elsif p_espace = 'partenaire' then
    update public.partenaires
       set emails_acces = array_remove(emails_acces, v_e),
           acces_ouvert = acces_ouvert and cardinality(array_remove(emails_acces, v_e)) > 0
     where v_e = any (emails_acces) and (p_cible is null or id = p_cible);
    get diagnostics v_n = row_count;
  elsif p_espace = 'club' then
    for v_id in select m.id from public.club_membres m
                 where m.statut = 'accepte' and (case when p_cible is null then m.email = v_e else m.id = p_cible end) loop
      perform public.club_decider(v_id, 'retire');
      v_n := v_n + 1;
    end loop;
  elsif p_espace = 'equipe' then
    for v_id in select p.id from public.personnes p left join public.personnes_coordonnees c on c.personne_id = p.id
                 where p.statut = 'accepte' and (case when p_cible is null then c.email = v_e else p.id = p_cible end) loop
      perform public.benevole_decider(v_id, 'retire');
      v_n := v_n + 1;
    end loop;
  elsif p_espace = 'presse' then
    v_n := coalesce((public.presse_acces_retirer(v_e) ->> 'retirees')::int, 0);
  else
    raise exception 'Espace inconnu.' using errcode = '22023';
  end if;
  return v_n;
end;
$$;

-- Remettre dans « À traiter » une demande refusée, ou dont l'accès a été retiré. Mêmes droits que Refuser.
create or replace function public.espace_acces_reexaminer(p_demande uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v_d public.demandes_acces;
begin
  select * into v_d from public.demandes_acces where id = p_demande for update;
  if not found then raise exception 'Demande introuvable.'; end if;
  if not droits.peut(droits.acces_rubrique(v_d.espace), 'ecriture') then raise exception 'Accès refusé.' using errcode = '42501'; end if;
  if v_d.statut not in ('refusee', 'retiree') then
    raise exception 'Seule une demande refusée, ou dont l''accès a été retiré, se réexamine.' using errcode = '22023';
  end if;
  if exists (select 1 from public.demandes_acces d where d.espace = v_d.espace and d.email = v_d.email and d.statut = 'nouvelle') then
    raise exception 'Une demande de cette adresse attend déjà dans « À traiter ».' using errcode = '22023';
  end if;
  -- cible gardée : l'écran propose la même fiche à la nouvelle validation (pas de fiche en double)
  update public.demandes_acces set statut = 'nouvelle', traite_le = null, traite_par = null, maj_le = now() where id = p_demande;
  return jsonb_build_object('ok', true);
end;
$$;

-- Couper l'accès ouvert par une demande validée. Mêmes droits que Valider (partenaire : administrateur complet).
create or replace function public.espace_acces_retirer(p_demande uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_d   public.demandes_acces;
  v_qui text := coalesce(public.email_connecte(), 'claude');
  v_n   int := 0;
begin
  select * into v_d from public.demandes_acces where id = p_demande for update;
  if not found then raise exception 'Demande introuvable.'; end if;
  if not droits.peut(droits.acces_rubrique(v_d.espace), 'ecriture') then raise exception 'Accès refusé.' using errcode = '42501'; end if;
  if v_d.espace = 'partenaire' and not public.est_admin_complet() then
    raise exception 'Seul un administrateur complet retire l''accès d''un partenaire.' using errcode = '42501';
  end if;
  if v_d.statut <> 'validee' then raise exception 'Cette demande n''a pas d''accès ouvert.' using errcode = '22023'; end if;
  perform set_config('flore.qui', v_qui, true);
  v_n := droits.acces_couper(v_d.espace, v_d.email, case when v_d.espace in ('exposant', 'partenaire', 'equipe') then v_d.cible end);
  update public.demandes_acces set statut = 'retiree', traite_le = now(), traite_par = v_qui, maj_le = now() where id = p_demande;
  return jsonb_build_object('ok', true, 'espace', v_d.espace, 'email', v_d.email, 'coupes', v_n);
end;
$$;

-- ===========================================================================
-- 5. Espaces publics d'une adresse (membre du Dashboard désactivé)
-- ===========================================================================
-- Mêmes critères que hook_avant_creation_compte (20261215000000) ; « ouvert » dit si l'espace est ouvert à tous.
create or replace function public.acces_espaces_de(p_email text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_e text := lower(btrim(coalesce(p_email, '')));
  v_p public.parametres;
begin
  if not public.est_admin_complet() then
    raise exception 'Réservé à un administrateur complet.' using errcode = '42501';
  end if;
  if v_e = '' then return '[]'::jsonb; end if;
  select * into v_p from public.parametres limit 1;
  return coalesce((
    select jsonb_agg(x order by x ->> 'espace', x ->> 'nom') from (
      select jsonb_build_object('espace', 'exposant', 'id', e.id, 'nom', coalesce(e.nom_affiche, e.slug), 'ouvert', true) x
        from public.exposants e where e.acces_ouvert and v_e = any (e.emails_acces)
      union all
      select jsonb_build_object('espace', 'partenaire', 'id', p.id, 'nom', p.nom, 'ouvert', true)
        from public.partenaires p where p.acces_ouvert and v_e = any (p.emails_acces)
      union all
      select jsonb_build_object('espace', 'club', 'id', m.id, 'nom', m.prenom || ' ' || m.nom || ' (@' || m.pseudo || ')',
                                'ouvert', coalesce(v_p.club_espace_ouvert, false))
        from public.club_membres m where m.statut = 'accepte' and m.email = v_e
      union all
      select jsonb_build_object('espace', 'equipe', 'id', p.id, 'nom', concat_ws(' ', p.prenom, p.nom), 'ouvert', coalesce(v_p.benevole_espace_ouvert, false))
        from public.personnes p join public.personnes_coordonnees c on c.personne_id = p.id where p.statut = 'accepte' and c.email = v_e
      union all
      select jsonb_build_object('espace', 'presse', 'id', null, 'nom', string_agg(distinct d.media, ', '), 'ouvert', coalesce(v_p.presse_espace_ouvert, false))
        from public.presse_demandes d where d.email = v_e and d.statut in ('acceptee', 'traitee') having count(*) > 0
    ) s), '[]'::jsonb);
end;
$$;

-- Couper tous ces accès d'un coup. Un espace qui refuse (ex. équipes pas encore reprises) n'empêche pas les autres :
-- il est rendu dans « erreurs ».
create or replace function public.acces_couper_espaces(p_email text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_e    text := lower(btrim(coalesce(p_email, '')));
  v_qui  text := coalesce(public.email_connecte(), 'claude');
  v_esp  text;
  v_n    int;
  v_fait jsonb := '{}'::jsonb;
  v_err  jsonb := '[]'::jsonb;
begin
  if not public.est_admin_complet() then
    raise exception 'Réservé à un administrateur complet.' using errcode = '42501';
  end if;
  if v_e = '' then raise exception 'Adresse manquante.' using errcode = '22023'; end if;
  perform set_config('flore.qui', v_qui, true);
  foreach v_esp in array array['exposant', 'partenaire', 'club', 'equipe', 'presse'] loop
    begin
      v_n := droits.acces_couper(v_esp, v_e, null);
      if v_n > 0 then v_fait := v_fait || jsonb_build_object(v_esp, v_n); end if;
    exception when others then
      v_err := v_err || jsonb_build_object('espace', v_esp, 'message', sqlerrm);
    end;
  end loop;
  update public.demandes_acces set statut = 'retiree', traite_le = now(), traite_par = v_qui, maj_le = now()
   where email = v_e and statut = 'validee'
     and not exists (select 1 from jsonb_array_elements(v_err) x where x ->> 'espace' = demandes_acces.espace);
  return jsonb_build_object('ok', true, 'coupes', v_fait, 'erreurs', v_err, 'restants', public.acces_espaces_de(v_e));
end;
$$;

-- ===========================================================================
-- Droits
-- ===========================================================================
revoke execute on function prive.exposants_acces_ouvert_le(), prive.exposants_ouverture_verrou() from public, anon, authenticated;
revoke execute on function droits.acces_couper(text, text, uuid) from public, anon, authenticated;
revoke execute on function public.presse_acces_retirer(text), public.presse_acces_rendre(text),
  public.espace_acces_reexaminer(uuid), public.espace_acces_retirer(uuid),
  public.acces_espaces_de(text), public.acces_couper_espaces(text) from public, anon;
grant execute on function public.presse_acces_retirer(text), public.presse_acces_rendre(text),
  public.espace_acces_reexaminer(uuid), public.espace_acces_retirer(uuid),
  public.acces_espaces_de(text), public.acces_couper_espaces(text) to authenticated;
