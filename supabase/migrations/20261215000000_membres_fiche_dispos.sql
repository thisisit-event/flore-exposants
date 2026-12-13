-- FLORE 2027 · L'espace de chaque membre de l'équipe (demande de Morgan du 13/12/2026) : « comme ce sont des membres
-- bénévoles ou comité, il faut qu'ils puissent avoir leur espace avec une fiche complète d'eux, photo, âge, droit
-- d'autorisation, leur convention signée pour protéger l'asso, leur calendrier et horaires de dispo qui créent de facto
-- des personnes disponibles ou pas sur les créneaux voulus ».
--
--   1. L'espace s'ouvre à toute personne acceptée de l'équipe (bénévole, comité, bureau, production), plus seulement
--      aux bénévoles. Même interrupteur (parametres.benevole_espace_ouvert, fermé par défaut), même validation.
--   2. Fiche complète (personnes_profils) : date de naissance (l'âge et la majorité se calculent), personne à prévenir,
--      régime et allergies, droit à l'image signé et daté, convention d'engagement bénévole signée (version, date,
--      nom tapé, et le nom d'un parent pour un mineur).
--   3. Disponibilités en calendrier (personnes_dispos) : des plages datées, jusqu'au samedi 17 avril (le démontage
--      du dimanche n'est pas un créneau bénévole). Elles recalculent d'office les créneaux du festival de la personne,
--      et la base dit pour chaque mission qui est disponible, déjà pris ailleurs ou hors de ses disponibilités.
--   4. Photo : la personne dépose la sienne dans son propre dossier du stockage privé « personnes ».
--
-- Sécurité par la base : la personne ne lit et n'écrit que sa fiche, par des fonctions. Rien pour anon.

-- ===========================================================================
-- 1. Réglages et colonnes
-- ===========================================================================
alter table public.parametres
  add column if not exists convention_benevole_version int not null default 1 check (convention_benevole_version between 1 and 99);

alter table public.personnes_profils
  add column if not exists date_naissance       date check (date_naissance is null or date_naissance between date '1920-01-01' and date '2015-12-31'),
  add column if not exists urgence_nom          text check (char_length(urgence_nom) <= 120),
  add column if not exists urgence_tel          text check (char_length(urgence_tel) <= 30),
  add column if not exists regime               text check (char_length(regime) <= 200),
  add column if not exists allergies            text check (char_length(allergies) <= 300),
  add column if not exists image_signee_le      timestamptz,
  add column if not exists convention_version   int check (convention_version is null or convention_version between 1 and 99),
  add column if not exists convention_signee_le timestamptz,
  add column if not exists convention_nom       text check (char_length(convention_nom) <= 160),
  add column if not exists convention_parent    text check (char_length(convention_parent) <= 160);

-- ===========================================================================
-- 2. Disponibilités en calendrier
-- ===========================================================================
create table public.personnes_dispos (
  id          uuid primary key default gen_random_uuid(),
  personne_id uuid not null references public.personnes (id) on delete cascade,
  jour        date not null check (jour between date '2026-12-01' and date '2027-04-17'),
  debut       time not null,
  fin         time not null,                                   -- 00:00 : jusqu'à minuit
  note        text check (char_length(note) <= 200),
  cree_le     timestamptz not null default now(),
  check (debut <> fin),
  check (fin = time '00:00' or fin > debut)
);
create index personnes_dispos_personne on public.personnes_dispos (personne_id, jour);

alter table public.personnes_dispos enable row level security;
create policy personnes_dispos_lecture on public.personnes_dispos for select to authenticated
  using ((select public.peut('equipes', 'lecture')));
create policy personnes_dispos_ajout on public.personnes_dispos for insert to authenticated
  with check ((select public.peut('equipes', 'ecriture')));
create policy personnes_dispos_suppr on public.personnes_dispos for delete to authenticated
  using ((select public.peut('equipes', 'ecriture')));
revoke all on table public.personnes_dispos from public, anon, authenticated;
grant select, insert, delete on public.personnes_dispos to authenticated;
grant all on public.personnes_dispos to service_role;

-- Une plage datée sur l'échelle des missions (minutes depuis le vendredi 16 avril 2027 à 0 h, comme droits.equipes_plage)
create or replace function droits.dispo_plage(p_jour date, p_debut time, p_fin time)
returns int4range
language sql
immutable
set search_path = ''
as $$
  select int4range(x.o + x.d, x.o + x.f)
    from (select (p_jour - date '2027-04-16') * 1440 as o,
                 (extract(epoch from p_debut) / 60)::int as d,
                 (extract(epoch from p_fin) / 60)::int + case when p_fin <= p_debut then 1440 else 0 end as f) x
$$;

-- Les créneaux du festival se déduisent du calendrier : vendredi (installation), samedi matin (avant 13 h),
-- après-midi (13 h à 18 h), soir (après 18 h)
create or replace function droits.dispos_vers_creneaux()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p uuid := coalesce(new.personne_id, old.personne_id);
  v_c text[];
begin
  select array_remove(array[
           case when bool_or(d.jour = date '2027-04-16') then 'ven_installation' end,
           case when bool_or(droits.dispo_plage(d.jour, d.debut, d.fin) && int4range(1440 + 480, 1440 + 780)) then 'sam_matin' end,
           case when bool_or(droits.dispo_plage(d.jour, d.debut, d.fin) && int4range(1440 + 780, 1440 + 1080)) then 'sam_apres_midi' end,
           case when bool_or(droits.dispo_plage(d.jour, d.debut, d.fin) && int4range(1440 + 1080, 2880)) then 'sam_soir' end], null)
    into v_c
    from public.personnes_dispos d where d.personne_id = v_p and d.jour >= date '2027-04-16';
  perform set_config('flore.qui', coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude'), true);
  update public.personnes set creneaux = coalesce(v_c, '{}') where id = v_p and creneaux is distinct from coalesce(v_c, '{}');
  return null;
end;
$$;
create trigger personnes_dispos_creneaux after insert or delete on public.personnes_dispos
  for each row execute function droits.dispos_vers_creneaux();

-- Hors des disponibilités ? Avec un calendrier du festival : aucune plage ne couvre toute la mission. Sans : les créneaux.
create or replace function droits.hors_dispos(p_personne uuid, p_jour text, p_debut time, p_fin time)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when exists (select 1 from public.personnes_dispos d where d.personne_id = p_personne and d.jour >= date '2027-04-16')
      then not exists (select 1 from public.personnes_dispos d where d.personne_id = p_personne
                          and droits.dispo_plage(d.jour, d.debut, d.fin) @> droits.equipes_plage(p_jour, p_debut, p_fin))
    else not coalesce((select p.creneaux from public.personnes p where p.id = p_personne)
                      && (select array_agg(c) from unnest(droits.equipes_creneaux_liste()) c
                           where droits.equipes_plage(p_jour, p_debut, p_fin) && case c
                             when 'ven_installation' then int4range(0, 1440)
                             when 'sam_matin' then int4range(1440 + 480, 1440 + 780)
                             when 'sam_apres_midi' then int4range(1440 + 780, 1440 + 1080)
                             when 'sam_soir' then int4range(1440 + 1080, 2880)
                             else int4range(2880, 4320) end), false)
  end
$$;

-- ===========================================================================
-- 3. Qui peut se connecter : toute personne acceptée de l'équipe
-- ===========================================================================
create or replace function droits.mon_benevole_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.id from public.personnes p join public.personnes_coordonnees c on c.personne_id = p.id
   where public.email_connecte() is not null and c.email = public.email_connecte()
     and p.statut = 'accepte'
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
                       where c.email = v_email and p.statut = 'accepte')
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

-- ===========================================================================
-- 4. Photo : chacun dépose la sienne dans profils/<son id>/
-- ===========================================================================
create policy "flore_personnes_membre_lecture" on storage.objects for select to authenticated
  using (bucket_id = 'personnes' and (storage.foldername(name))[1] = 'profils'
         and (storage.foldername(name))[2] = (select droits.mon_benevole_id())::text);
create policy "flore_personnes_membre_envoi" on storage.objects for insert to authenticated
  with check (bucket_id = 'personnes' and (storage.foldername(name))[1] = 'profils'
              and (storage.foldername(name))[2] = (select droits.mon_benevole_id())::text);

-- ===========================================================================
-- 5. L'espace : lire sa fiche complète
-- ===========================================================================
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
begin
  if v_id is null then return null; end if;
  select * into v_p from public.personnes where id = v_id;
  select * into v_c from public.personnes_coordonnees where personne_id = v_id;
  select * into v_f from public.personnes_profils where personne_id = v_id;
  select * into v_e from public.equipes where id = v_p.equipe_id;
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
                                'image_instagram', v_f.image_instagram, 'image_signee_le', v_f.image_signee_le),
    'convention', jsonb_build_object('version', (select x.convention_benevole_version from public.parametres x limit 1),
                                     'signee_version', v_f.convention_version, 'signee_le', v_f.convention_signee_le,
                                     'nom', v_f.convention_nom, 'parent', v_f.convention_parent),
    'dispos', coalesce((select jsonb_agg(jsonb_build_object('jour', d.jour, 'debut', to_char(d.debut, 'HH24:MI'), 'fin', to_char(d.fin, 'HH24:MI'), 'note', d.note)
                                         order by d.jour, d.debut)
                          from public.personnes_dispos d where d.personne_id = v_id), '[]'::jsonb),
    'equipe', case when v_e.id is null then null else jsonb_build_object('nom', v_e.nom, 'mission', v_e.mission, 'canal', v_e.canal,
              'responsable', (select r.prenom from public.personnes r where r.id = v_e.responsable_id)) end,
    'postes', coalesce((
      select jsonb_agg(jsonb_build_object('nom', po.nom, 'jour', po.jour, 'debut', to_char(po.debut, 'HH24:MI'), 'fin', to_char(po.fin, 'HH24:MI'),
                                          'espace', po.espace, 'lieu', po.lieu, 'mission', po.mission, 'materiel', po.materiel, 'cle', po.cle,
                                          'equipe', (select e.nom from public.equipes e where e.id = po.equipe_id),
                                          'hors', droits.hors_dispos(v_id, po.jour, po.debut, po.fin))
                       order by case po.jour when 'vendredi' then 1 when 'samedi' then 2 else 3 end, po.debut)
        from public.affectations a join public.postes po on po.id = a.poste_id where a.personne_id = v_id), '[]'::jsonb),
    'messages', droits.espace_fil('benevole', v_id::text));
end;
$$;

-- ===========================================================================
-- 6. L'espace : compléter sa fiche
-- ===========================================================================
create or replace function droits.texte_court(p_t text, p_max int, p_libelle text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare v text := nullif(btrim(coalesce(p_t, '')), '');
begin
  if v is not null and (char_length(v) > p_max or v ~ '[<>]') then
    raise exception '% : % caractères au plus, sans < ni >.', p_libelle, p_max using errcode = '22023';
  end if;
  return v;
end;
$$;

create or replace function public.membre_fiche(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id  uuid := droits.mon_benevole_id();
  v_tel text := droits.texte_court(p ->> 'telephone', 30, 'Téléphone');
  v_urt text := droits.texte_court(p ->> 'urgence_tel', 30, 'Téléphone à prévenir');
  v_nai date;
begin
  if v_id is null then raise exception 'Accès refusé.' using errcode = '42501'; end if;
  if jsonb_typeof(p) is distinct from 'object' then raise exception 'Fiche illisible.' using errcode = '22023'; end if;
  if v_tel is not null and v_tel !~ '^[0-9 +().-]{6,30}$' then raise exception 'Téléphone : chiffres seulement.' using errcode = '22023'; end if;
  if v_urt is not null and v_urt !~ '^[0-9 +().-]{6,30}$' then raise exception 'Téléphone à prévenir : chiffres seulement.' using errcode = '22023'; end if;
  begin v_nai := nullif(p ->> 'date_naissance', '')::date;
  exception when others then raise exception 'Date de naissance illisible.' using errcode = '22023'; end;
  if v_nai is not null and v_nai not between date '1920-01-01' and date '2015-12-31' then
    raise exception 'Date de naissance improbable.' using errcode = '22023';
  end if;
  if nullif(p ->> 'taille', '') is not null and p ->> 'taille' not in ('XS', 'S', 'M', 'L', 'XL', 'XXL') then
    raise exception 'Taille inconnue.' using errcode = '22023';
  end if;
  perform set_config('flore.qui', coalesce(public.email_connecte(), 'membre'), true);
  update public.personnes
     set taille = nullif(p ->> 'taille', ''),
         competences = droits.texte_court(p ->> 'competences', 500, 'Compétences'),
         majeur = case when v_nai is null then majeur else v_nai <= date '2009-04-16' end
   where id = v_id;
  update public.personnes_coordonnees
     set telephone = v_tel, ville = droits.texte_court(p ->> 'ville', 80, 'Ville')
   where personne_id = v_id;
  insert into public.personnes_profils (personne_id) values (v_id) on conflict (personne_id) do nothing;
  update public.personnes_profils
     set date_naissance = v_nai,
         age = case when v_nai is null then age else extract(year from age(date '2027-04-17', v_nai))::smallint end,
         urgence_nom = droits.texte_court(p ->> 'urgence_nom', 120, 'Personne à prévenir'),
         urgence_tel = v_urt,
         regime = droits.texte_court(p ->> 'regime', 200, 'Régime'),
         allergies = droits.texte_court(p ->> 'allergies', 300, 'Allergies'),
         instagram = droits.texte_court(p ->> 'instagram', 200, 'Instagram')
   where personne_id = v_id;
  return jsonb_build_object('ok', true);
end;
$$;

-- Droit à l'image : chaque usage coché ou non, signé et daté
create or replace function public.membre_image(p_nom boolean, p_photo boolean, p_metier boolean, p_instagram boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v_id uuid := droits.mon_benevole_id();
begin
  if v_id is null then raise exception 'Accès refusé.' using errcode = '42501'; end if;
  if p_nom is null or p_photo is null or p_metier is null or p_instagram is null then
    raise exception 'Répondez oui ou non à chaque usage.' using errcode = '22023';
  end if;
  perform set_config('flore.qui', coalesce(public.email_connecte(), 'membre'), true);
  insert into public.personnes_profils (personne_id) values (v_id) on conflict (personne_id) do nothing;
  update public.personnes_profils
     set image_nom = p_nom, image_photo = p_photo, image_metier = p_metier, image_instagram = p_instagram, image_signee_le = now()
   where personne_id = v_id;
  return jsonb_build_object('ok', true, 'signee_le', now());
end;
$$;

-- Convention d'engagement bénévole : la version en vigueur, le nom tapé, la date ; un mineur la fait signer par un parent
create or replace function public.membre_convention_signer(p_version int, p_nom text, p_parent text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id  uuid := droits.mon_benevole_id();
  v_f   public.personnes_profils;
  v_nom text := droits.texte_court(p_nom, 160, 'Nom');
  v_par text := droits.texte_court(p_parent, 160, 'Nom du parent');
begin
  if v_id is null then raise exception 'Accès refusé.' using errcode = '42501'; end if;
  if p_version is distinct from (select x.convention_benevole_version from public.parametres x limit 1) then
    raise exception 'La convention a changé : rechargez la page pour lire la nouvelle version.' using errcode = '22023';
  end if;
  select * into v_f from public.personnes_profils where personne_id = v_id;
  if v_f.date_naissance is null then
    raise exception 'Indiquez d''abord votre date de naissance dans Ma fiche.' using errcode = '22023';
  end if;
  if v_nom is null or char_length(v_nom) < 3 then raise exception 'Tapez votre prénom et votre nom pour signer.' using errcode = '22023'; end if;
  if v_f.date_naissance > date '2009-04-16' and (v_par is null or char_length(v_par) < 3) then
    raise exception 'Mineur le jour du festival : un parent signe avec vous (son prénom et son nom).' using errcode = '22023';
  end if;
  perform set_config('flore.qui', coalesce(public.email_connecte(), 'membre'), true);
  update public.personnes_profils
     set convention_version = p_version, convention_signee_le = now(), convention_nom = v_nom,
         convention_parent = case when v_f.date_naissance > date '2009-04-16' then v_par end
   where personne_id = v_id;
  return jsonb_build_object('ok', true, 'signee_le', now());
end;
$$;

-- Calendrier : la liste complète remplace l'ancienne (plages datées, jusqu'au samedi 17 avril minuit)
create or replace function public.membre_dispos(p_dispos jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := droits.mon_benevole_id();
  v_x  jsonb;
  v_j  date; v_d time; v_f time;
begin
  if v_id is null then raise exception 'Accès refusé.' using errcode = '42501'; end if;
  if jsonb_typeof(p_dispos) is distinct from 'array' or jsonb_array_length(p_dispos) > 120 then
    raise exception 'Calendrier illisible (120 plages au plus).' using errcode = '22023';
  end if;
  perform set_config('flore.qui', coalesce(public.email_connecte(), 'membre'), true);
  delete from public.personnes_dispos where personne_id = v_id;
  for v_x in select * from jsonb_array_elements(p_dispos) loop
    begin
      v_j := (v_x ->> 'jour')::date; v_d := (v_x ->> 'debut')::time; v_f := (v_x ->> 'fin')::time;
    exception when others then raise exception 'Une plage est illisible.' using errcode = '22023'; end;
    if v_j is null or v_d is null or v_f is null then raise exception 'Une plage est incomplète.' using errcode = '22023'; end if;
    if v_j > date '2027-04-17' then
      raise exception 'Après le samedi 17 avril : le démontage du dimanche n''est pas un créneau bénévole.' using errcode = '22023';
    end if;
    if v_j < current_date then continue; end if;   -- une date passée ne sert plus
    if not (v_f = time '00:00' or v_f > v_d) then raise exception 'Le %, la fin doit suivre le début.', to_char(v_j, 'DD/MM') using errcode = '22023'; end if;
    insert into public.personnes_dispos (personne_id, jour, debut, fin, note)
    values (v_id, v_j, v_d, v_f, droits.texte_court(v_x ->> 'note', 200, 'Note'));
  end loop;
  return jsonb_build_object('ok', true, 'creneaux', (select creneaux from public.personnes where id = v_id));
end;
$$;

-- Photo déposée dans son dossier : la base vérifie le chemin et la présence du fichier
create or replace function public.membre_photo(p_chemin text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v_id uuid := droits.mon_benevole_id();
begin
  if v_id is null then raise exception 'Accès refusé.' using errcode = '42501'; end if;
  if p_chemin is null or p_chemin !~ ('^profils/' || v_id::text || '/[A-Za-z0-9._-]{1,120}$')
     or not exists (select 1 from storage.objects o where o.bucket_id = 'personnes' and o.name = p_chemin) then
    raise exception 'Photo introuvable.' using errcode = '22023';
  end if;
  perform set_config('flore.qui', coalesce(public.email_connecte(), 'membre'), true);
  insert into public.personnes_profils (personne_id) values (v_id) on conflict (personne_id) do nothing;
  update public.personnes_profils set photo_path = p_chemin where personne_id = v_id;
  return jsonb_build_object('ok', true);
end;
$$;

-- ===========================================================================
-- 7. Le QG : qui est disponible pour une mission
-- ===========================================================================
create or replace function public.equipes_disponibles(p_poste uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v_po public.postes;
begin
  if not droits.peut('equipes', 'lecture') then raise exception 'Accès refusé.' using errcode = '42501'; end if;
  select * into v_po from public.postes where id = p_poste;
  if not found then raise exception 'Poste introuvable.'; end if;
  return coalesce((
    select jsonb_object_agg(p.id, case
      when exists (select 1 from public.affectations a where a.poste_id = p_poste and a.personne_id = p.id) then 'place'
      when exists (select 1 from public.affectations a join public.postes o on o.id = a.poste_id
                    where a.personne_id = p.id and o.id <> p_poste
                      and droits.equipes_plage(o.jour, o.debut, o.fin) && droits.equipes_plage(v_po.jour, v_po.debut, v_po.fin)) then 'occupe'
      when cardinality(p.creneaux) = 0 and not exists (select 1 from public.personnes_dispos d where d.personne_id = p.id) then 'inconnu'
      when droits.hors_dispos(p.id, v_po.jour, v_po.debut, v_po.fin) then 'hors'
      else 'dispo' end)
      from public.personnes p where p.statut = 'accepte'), '{}'::jsonb);
end;
$$;

-- Le placement signale « hors disponibilités » d'après le calendrier quand il existe
create or replace function public.equipes_affecter(p_poste uuid, p_personne uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui     text := droits.equipes_ecrire();
  v_po      public.postes;
  v_p       public.personnes;
  v_a       public.affectations;
  v_n       int;
  v_deja    boolean := false;
  v_conflit record;
begin
  perform droits.equipes_apres_reprise();
  select * into v_po from public.postes where id = p_poste for update;
  if not found then raise exception 'Poste introuvable.'; end if;
  select * into v_p from public.personnes where id = p_personne for update;
  if not found then raise exception 'Personne introuvable.'; end if;

  select * into v_a from public.affectations where poste_id = p_poste and personne_id = p_personne;
  if found then
    v_deja := true;
  else
    if v_p.statut in ('refuse', 'retire') then
      raise exception 'Cette personne est refusée ou retirée : elle ne peut pas être placée.' using errcode = '23514';
    end if;
    if not droits.personne_active(v_p.statut) then
      raise exception 'Acceptez d''abord cette candidature.' using errcode = '23514';
    end if;
    select count(*) into v_n from public.affectations where poste_id = p_poste;
    if v_n >= v_po.besoin then
      raise exception 'Poste complet (% sur %) : augmentez le besoin pour ajouter quelqu''un.', v_n, v_po.besoin using errcode = '23514';
    end if;
    select po.nom, po.jour, po.debut, po.fin into v_conflit
      from public.affectations af
      join public.postes po on po.id = af.poste_id
     where af.personne_id = p_personne
       and droits.equipes_plage(po.jour, po.debut, po.fin) && droits.equipes_plage(v_po.jour, v_po.debut, v_po.fin)
     order by po.jour, po.debut
     limit 1;
    if found then
      raise exception 'Cette personne est déjà sur « % » à ce moment-là (%, % à %).',
        v_conflit.nom, v_conflit.jour, to_char(v_conflit.debut, 'HH24:MI'), to_char(v_conflit.fin, 'HH24:MI')
        using errcode = '23514';
    end if;
    perform set_config('flore.qui', v_qui, true);
    insert into public.affectations (poste_id, personne_id, cree_par) values (p_poste, p_personne, v_qui) returning * into v_a;
  end if;
  return jsonb_build_object('id', v_a.id, 'poste_id', v_a.poste_id, 'personne_id', v_a.personne_id,
                            'cree_le', v_a.cree_le, 'cree_par', v_a.cree_par, 'deja', v_deja,
                            'hors_creneaux', droits.hors_dispos(p_personne, v_po.jour, v_po.debut, v_po.fin),
                            'places', (select count(*) from public.affectations x where x.poste_id = p_poste),
                            'besoin', v_po.besoin);
end;
$$;

-- ===========================================================================
-- 8. Droits d'exécution
-- ===========================================================================
revoke execute on function droits.dispo_plage(date, time, time), droits.dispos_vers_creneaux(),
  droits.hors_dispos(uuid, text, time, time), droits.texte_court(text, int, text) from public, anon, authenticated;
revoke execute on function droits.mon_benevole_id() from public, anon;
grant execute on function droits.mon_benevole_id() to authenticated;
revoke execute on function public.hook_avant_creation_compte(jsonb) from public, anon, authenticated;
grant execute on function public.hook_avant_creation_compte(jsonb) to supabase_auth_admin;
revoke execute on function public.benevole_espace_lire(), public.membre_fiche(jsonb), public.membre_image(boolean, boolean, boolean, boolean),
  public.membre_convention_signer(int, text, text), public.membre_dispos(jsonb), public.membre_photo(text),
  public.equipes_disponibles(uuid), public.equipes_affecter(uuid, uuid) from public, anon;
grant execute on function public.benevole_espace_lire(), public.membre_fiche(jsonb), public.membre_image(boolean, boolean, boolean, boolean),
  public.membre_convention_signer(int, text, text), public.membre_dispos(jsonb), public.membre_photo(text),
  public.equipes_disponibles(uuid), public.equipes_affecter(uuid, uuid) to authenticated;
