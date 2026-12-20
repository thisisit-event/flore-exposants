-- Ouvrir l'accès à l'espace équipe n'est plus accepter la personne dans l'équipe (décision de Morgan, 20/12/2026).
-- Constat : « Valider » une demande d'accès équipe créait la personne directement « accepte » (cas de Ninon, 17/12),
-- alors que l'acceptation doit rester un clic de Morgan dans l'Organigramme.
--   1. espace_acces_valider : une nouvelle personne entre « candidat » (comité : « en_attente » comme avant, majorité
--      à confirmer, sans connexion) ; une candidature existante garde son statut ; une personne retirée redevient
--      « candidat » (comité : « en_attente ») ; une personne refusée est refusée ici aussi.
--   2. Connexion (mon_benevole_id, hook_avant_creation_compte, acces_espaces_de) : une personne acceptée, ou une
--      candidate dont la demande d'accès équipe a été validée (droits.equipe_peut_entrer). « en_attente » et une
--      candidature du site sans accès validé ne se connectent toujours pas.
--   3. Ce que voit une candidate : sa fiche, ses messages, les infos générales. Ni équipe, ni responsable, ni postes
--      (benevole_espace_lire), ni médiathèque équipe (droits.mediatheque_mon_espace). Pas de pass : les accréditations
--      ne suivent que les personnes acceptées (inchangé).
--   4. Couper l'accès d'une candidate (droits.acces_couper) passe sa demande validée en « retirée ».

create or replace function droits.equipe_peut_entrer(p_personne uuid, p_statut text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(p_statut = 'accepte'
    or (p_statut = 'candidat'
        and exists (select 1 from public.demandes_acces d where d.espace = 'equipe' and d.statut = 'validee' and d.cible = p_personne)), false)
$$;
revoke execute on function droits.equipe_peut_entrer(uuid, text) from public, anon, authenticated;

create or replace function droits.mon_benevole_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.id from public.personnes p join public.personnes_coordonnees c on c.personne_id = p.id
   where public.email_connecte() is not null and c.email = public.email_connecte()
     and droits.equipe_peut_entrer(p.id, p.statut)
     and coalesce((select x.benevole_espace_ouvert from public.parametres x limit 1), false)
   limit 1
$$;

create or replace function public.hook_avant_creation_compte(event jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(coalesce(event #>> '{user,email}', event ->> 'email', '')));
begin
  if v_email <> ''
     and (exists (select 1 from public.admins a where a.email = v_email)
          or exists (select 1 from public.membres m where m.email = v_email and m.actif)
          or exists (select 1 from public.exposants e where e.acces_ouvert and v_email = any (e.emails_acces))
          or exists (select 1 from public.partenaires p where p.acces_ouvert and v_email = any (p.emails_acces))
          or (exists (select 1 from public.club_membres c where c.statut = 'accepte' and c.email = v_email)
              and coalesce((select x.club_espace_ouvert from public.parametres x limit 1), false))
          or (exists (select 1 from public.personnes p join public.personnes_coordonnees c on c.personne_id = p.id
                       where c.email = v_email and droits.equipe_peut_entrer(p.id, p.statut))
              and coalesce((select x.benevole_espace_ouvert from public.parametres x limit 1), false))
          or (exists (select 1 from public.presse_demandes d where d.email = v_email and d.statut in ('acceptee', 'traitee'))
              and coalesce((select x.presse_espace_ouvert from public.parametres x limit 1), false))) then
    return '{}'::jsonb;
  end if;

  return jsonb_build_object(
    'error', jsonb_build_object(
      'http_code', 403,
      'message', 'Cette adresse n''est pas reconnue. Écrivez-nous à contact@flore-festival.fr.'
    )
  );
end;
$$;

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
    -- Ouvrir l'accès n'est pas accepter (20/12) : une nouvelle personne entre « candidat » (comité : « en_attente »,
    -- majorité à confirmer, comme avant), l'acceptation se fait seulement dans l'Organigramme (benevole_decider).
    -- Une candidature déjà là garde son statut et reçoit l'accès.
    select c.personne_id into v_id from public.personnes_coordonnees c where c.email = v_d.email;
    if v_id is not null then
      if (select p.statut from public.personnes p where p.id = v_id) = 'retire' then
        perform public.benevole_decider(v_id, case when (select p.type from public.personnes p where p.id = v_id) = 'comite' then 'en_attente' else 'candidat' end);
      elsif (select p.statut from public.personnes p where p.id = v_id) = 'refuse' then
        raise exception 'Cette personne a été refusée dans l''Organigramme : changez d''abord sa décision là-bas.' using errcode = '22023';
      end if;
    else
      insert into public.personnes (prenom, nom, type, statut, source)
      values (coalesce(v_d.prenom, split_part(v_d.email, '@', 1)), v_d.nom, coalesce(p_type, 'benevole'),
              case when coalesce(p_type, 'benevole') = 'comite' then 'en_attente' else 'candidat' end, 'qg') returning id into v_id;
      insert into public.personnes_coordonnees (personne_id, email) values (v_id, v_d.email);
    end if;
    v_ouvert := coalesce((select x.benevole_espace_ouvert from public.parametres x limit 1), false);
  end if;

  update public.demandes_acces set statut = 'validee', cible = v_id, traite_le = now(), traite_par = v_qui, maj_le = now() where id = p_demande;
  return jsonb_build_object('ok', true, 'email', v_d.email, 'espace', v_d.espace, 'cible', v_id, 'espace_ouvert', v_ouvert);
end;
$$;

create or replace function droits.acces_couper(p_espace text, p_email text, p_cible uuid default null)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  v_e  text := lower(btrim(coalesce(p_email, '')));
  v_n  int := 0;
  v_id uuid;
  v_k  int := 0;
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
    -- Candidats : leur accès tient à la demande validée, qui passe « retirée » (leur candidature reste à décider)
    update public.demandes_acces d
       set statut = 'retiree', traite_le = now(), maj_le = now(),
           traite_par = coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude')
     where d.espace = 'equipe' and d.statut = 'validee'
       and d.cible in (select p.id from public.personnes p left join public.personnes_coordonnees c on c.personne_id = p.id
                        where p.statut = 'candidat'
                          and (case when p_cible is null then c.email = v_e else p.id = p_cible end));
    get diagnostics v_k = row_count;
    v_n := v_n + v_k;
  elsif p_espace = 'presse' then
    v_n := coalesce((public.presse_acces_retirer(v_e) ->> 'retirees')::int, 0);
  else
    raise exception 'Espace inconnu.' using errcode = '22023';
  end if;
  return v_n;
end;
$$;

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
        from public.personnes p join public.personnes_coordonnees c on c.personne_id = p.id where droits.equipe_peut_entrer(p.id, p.statut) and c.email = v_e
      union all
      select jsonb_build_object('espace', 'presse', 'id', null, 'nom', string_agg(distinct d.media, ', '), 'ouvert', coalesce(v_p.presse_espace_ouvert, false))
        from public.presse_demandes d where d.email = v_e and d.statut in ('acceptee', 'traitee') having count(*) > 0
    ) s), '[]'::jsonb);
end;
$$;

create or replace function droits.mediatheque_mon_espace(p_espace text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.email_connecte() is not null and coalesce(case p_espace
    when 'exposant'   then public.mon_exposant_id() is not null
    when 'presse'     then droits.mon_email_presse() is not null
    when 'partenaire' then droits.mon_partenaire_id() is not null
    when 'club'       then droits.mon_club_id() is not null
    when 'equipe'     then exists (select 1 from public.personnes p where p.id = droits.mon_benevole_id() and p.statut = 'accepte')
    else false end, false)
$$;

create or replace function public.benevole_espace_lire()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := droits.mon_benevole_id();
  v_p  public.personnes;
  v_c  public.personnes_coordonnees;
  v_f  public.personnes_profils;
  v_e  public.equipes;
  v_r  public.personnes;
begin
  if v_id is null then return null; end if;
  select * into v_p from public.personnes where id = v_id;
  select * into v_c from public.personnes_coordonnees where personne_id = v_id;
  select * into v_f from public.personnes_profils where personne_id = v_id;
  -- Candidat : ni équipe, ni responsable, ni postes tant que l'Organigramme ne l'a pas accepté
  if v_p.statut = 'accepte' then select * into v_e from public.equipes where id = v_p.equipe_id; end if;
  if v_e.id is not null then
    select * into v_r from public.personnes where id = v_e.responsable_id and statut = 'accepte';
  end if;
  update public.espaces_messages set lu_membre_le = now()
   where espace = 'benevole' and cible = v_id::text and auteur = 'flore' and lu_membre_le is null;
  return jsonb_build_object(
    'moi', jsonb_build_object('id', v_p.id, 'prenom', v_p.prenom, 'nom', v_p.nom, 'type', v_p.type, 'statut', v_p.statut, 'statut_le', v_p.statut_le,
                              'depuis', v_p.cree_le, 'creneaux', v_p.creneaux, 'missions', v_p.missions, 'taille', v_p.taille,
                              'competences', v_p.competences, 'majeur', v_p.majeur, 'telephone', v_c.telephone, 'ville', v_c.ville,
                              'fonction', v_f.fonction_affichee),
    'fiche', jsonb_build_object('photo', v_f.photo_path, 'date_naissance', v_f.date_naissance, 'urgence_nom', v_f.urgence_nom,
                                'urgence_tel', v_f.urgence_tel, 'regime', v_f.regime, 'allergies', v_f.allergies, 'instagram', v_f.instagram,
                                'image_nom', v_f.image_nom, 'image_photo', v_f.image_photo, 'image_metier', v_f.image_metier,
                                'image_instagram', v_f.image_instagram, 'image_signee_le', v_f.image_signee_le, 'envies_note', v_f.envies_note),
    'convention', jsonb_build_object('version', (select x.convention_benevole_version from public.parametres x limit 1),
                                     'signee_version', v_f.convention_version, 'signee_le', v_f.convention_signee_le,
                                     'nom', v_f.convention_nom, 'parent', v_f.convention_parent),
    'dispos', coalesce((select jsonb_agg(jsonb_build_object('jour', d.jour, 'debut', to_char(d.debut, 'HH24:MI'), 'fin', to_char(d.fin, 'HH24:MI'), 'note', d.note)
                                         order by d.jour, d.debut)
                          from public.personnes_dispos d where d.personne_id = v_id), '[]'::jsonb),
    'equipe', case when v_e.id is null then null else jsonb_build_object('nom', v_e.nom, 'mission', v_e.mission, 'canal', v_e.canal,
              'responsable', v_r.prenom,
              'responsable_initiale', case when v_r.id is not null then left(coalesce(v_r.nom, ''), 1) end,
              'responsable_tel', case when v_r.id is not null and v_r.id <> v_id then (select k.telephone from public.personnes_coordonnees k where k.personne_id = v_r.id) end,
              'moi_responsable', v_r.id = v_id,
              'membres', (select count(*) from public.personnes m where m.equipe_id = v_e.id and m.statut = 'accepte')) end,
    'postes', coalesce((
      select jsonb_agg(jsonb_build_object('nom', po.nom, 'jour', po.jour, 'debut', to_char(po.debut, 'HH24:MI'), 'fin', to_char(po.fin, 'HH24:MI'),
                                          'espace', po.espace, 'lieu', po.lieu, 'mission', po.mission, 'materiel', po.materiel, 'cle', po.cle,
                                          'equipe', (select e.nom from public.equipes e where e.id = po.equipe_id),
                                          'hors', droits.hors_dispos(v_id, po.jour, po.debut, po.fin))
                       order by case po.jour when 'vendredi' then 1 when 'samedi' then 2 else 3 end, po.debut)
        from public.affectations a join public.postes po on po.id = a.poste_id where a.personne_id = v_id and v_p.statut = 'accepte'), '[]'::jsonb),
    'infos', coalesce((select x.benevole_infos - 'maj_par' from public.parametres x limit 1), '{}'::jsonb),
    'messages', droits.espace_fil('benevole', v_id::text));
end;
$$;
