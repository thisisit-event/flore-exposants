-- FLORE 2027 · Espace Club Influence, refonte (demande de Morgan du 15/12/2026 : « même principe que l'espace exposant »).
-- Rien n'est envoyé par la base : FLORE envoie les invitations depuis le Dashboard.
--
--   Profil du membre    photo (image intégrée, réduite par le navigateur), pseudo, ville, réseaux, présentation, formats
--                       (ce qu'elle ou il crée, liste fermée), choix d'apparaître sur le site. Enregistré par
--                       club_profil_enregistrer(données) ; identité (prénom, nom, e-mail) réservée à FLORE.
--   Fiche publique      instantané `fiche_publique` pris quand les deux accords sont réunis (membre + FLORE) ou par
--                       club_fiche_publier(id) ; un changement du membre après coup reste en attente (« à revalider »)
--                       et le site garde la version validée. club_fiches_publiques() : lecture club, rien pour anon.
--   Mot de FLORE        `mot_flore` (message personnel affiché dans l'espace) et `code_promo_note` (ce que donne le code),
--                       écrits par la rubrique club.
--   Infos jour J        `parametres.club_infos` (accueil des créateurs, horaire, contact sur place, message), clés fermées,
--                       écrites par club_infos_enregistrer (rubrique club en écriture).
--   Jeu concours        FLORE valide en fixant le nombre de gagnants (1 à 10) et les places par gagnant (1 ou 2) ; le membre
--                       saisit ses gagnants (table `club_gagnants`, plafond = nombre de gagnants prévu, e-mail contrôlé,
--                       jamais le sien, pas de doublon) et peut en retirer un tant que FLORE n'a pas envoyé son invitation.
--                       Chaque gagnant crée une invitation « à envoyer par FLORE » ; club_gagnant_envoye() la marque envoyée.
--
-- Aucune donnée ici (dépôt public). Rien pour anon.

-- ===========================================================================
-- 1. Listes fermées et contrôles
-- ===========================================================================
create or replace function droits.club_formats_liste()
returns text[] language sql immutable set search_path = ''
as $$ select array['recettes', 'restos', 'produits', 'voyage', 'bien_etre', 'sante', 'famille', 'sport', 'mode', 'humour', 'lifestyle']::text[] $$;

-- Infos du jour J : objet à clés fermées, textes courts sans < ni >
create or replace function droits.club_infos_ok(p jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  k text;
begin
  if p is null or jsonb_typeof(p) <> 'object' then return false; end if;
  for k in select jsonb_object_keys(p) loop
    if k not in ('accueil_lieu', 'accueil_heure', 'contact_nom', 'contact_tel', 'message') then return false; end if;
    if jsonb_typeof(p -> k) = 'null' then continue; end if;
    if jsonb_typeof(p -> k) <> 'string' or char_length(p ->> k) > 400 or (p ->> k) ~ '[<>]' then return false; end if;
  end loop;
  return true;
end;
$$;

-- ===========================================================================
-- 2. Profil et fiche publique
-- ===========================================================================
alter table public.club_membres
  add column photo           text check (photo is null or (char_length(photo) <= 400000 and photo ~ '^data:image/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$')),
  add column formats         text[] not null default '{}' check (formats <@ droits.club_formats_liste() and cardinality(formats) <= 6),
  add column mot_flore       text check (char_length(mot_flore) <= 600 and mot_flore !~ '[<>]'),
  add column code_promo_note text check (char_length(code_promo_note) <= 140 and code_promo_note !~ '[<>]'),
  add column fiche_publique  jsonb,
  add column fiche_publiee_le timestamptz,
  add column profil_maj_le   timestamptz;
comment on column public.club_membres.fiche_publique is 'Instantané validé par FLORE (pseudo, prénom, ville, photo, présentation, formats, liens). Le site ne lit que lui.';
comment on column public.club_membres.mot_flore is 'Message personnel de FLORE, affiché en tête de l''espace du membre.';

-- Ce que montre la fiche publique : jamais le nom de famille, l'e-mail, le téléphone ni les notes
create or replace function droits.club_fiche_de(m public.club_membres)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'pseudo', m.pseudo, 'prenom', m.prenom, 'ville', m.ville, 'photo', m.photo, 'bio', m.bio, 'formats', to_jsonb(m.formats),
    'reseaux', coalesce((select jsonb_agg(jsonb_build_object('reseau', e ->> 'reseau', 'lien', e ->> 'lien')) from jsonb_array_elements(m.reseaux) e), '[]'::jsonb))
$$;

-- Instantané : pris quand les deux accords se rejoignent, ou à la demande de FLORE (club_fiche_publier) ; un accord retiré
-- retire la fiche. L'instantané ne s'écrit jamais à la main.
create or replace function droits.club_membres_fiche()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not (new.fiche_membre and new.fiche_flore) then
    new.fiche_publique := null; new.fiche_publiee_le := null;
  elsif tg_op = 'INSERT' then
    new.fiche_publique := null; new.fiche_publiee_le := null;
  elsif not (old.fiche_membre and old.fiche_flore) or coalesce(current_setting('flore.club_publier', true), '') = 'oui' then
    new.fiche_publique := droits.club_fiche_de(new); new.fiche_publiee_le := now();
  else
    new.fiche_publique := old.fiche_publique; new.fiche_publiee_le := old.fiche_publiee_le;
  end if;
  return new;
end;
$$;
create trigger club_membres_c_fiche before insert or update on public.club_membres
  for each row execute function droits.club_membres_fiche();

grant select (photo, formats, mot_flore, code_promo_note, fiche_publique, fiche_publiee_le, profil_maj_le) on public.club_membres to authenticated;
grant update (photo, formats, mot_flore, code_promo_note) on public.club_membres to authenticated;

-- Le membre enregistre son profil. Clés admises : pseudo, ville, reseaux, bio, formats, fiche (booléen), photo
-- (absente = inchangée, chaîne vide = supprimée).
create or replace function public.club_profil_enregistrer(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := droits.mon_club_id();
  v_m  public.club_membres;
  v_pseudo text; v_ville text; v_bio text; v_photo text; v_formats text[]; v_reseaux jsonb;
begin
  if v_id is null then raise exception 'Accès refusé.' using errcode = '42501'; end if;
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'Données illisibles.' using errcode = '22023'; end if;
  if exists (select 1 from jsonb_object_keys(p) k where k not in ('pseudo', 'ville', 'reseaux', 'bio', 'formats', 'fiche', 'photo')) then
    raise exception 'Champ inconnu.' using errcode = '22023';
  end if;
  select * into v_m from public.club_membres where id = v_id;

  v_pseudo := case when p ? 'pseudo' then regexp_replace(btrim(coalesce(p ->> 'pseudo', '')), '^@+', '') else v_m.pseudo end;
  if char_length(v_pseudo) not between 1 and 80 or v_pseudo ~ '[<>\s]' then raise exception 'Ton pseudo : 80 caractères au plus, sans espace.' using errcode = '22023'; end if;
  v_ville := case when p ? 'ville' then nullif(btrim(coalesce(p ->> 'ville', '')), '') else v_m.ville end;
  if char_length(v_ville) > 80 or v_ville ~ '[<>]' then raise exception 'Ta ville : 80 caractères au plus.' using errcode = '22023'; end if;
  v_bio := case when p ? 'bio' then nullif(btrim(coalesce(p ->> 'bio', '')), '') else v_m.bio end;
  if char_length(v_bio) > 600 or v_bio ~ '[<>]' then raise exception 'Ta présentation : 600 caractères au plus, sans < ni >.' using errcode = '22023'; end if;
  v_reseaux := case when p ? 'reseaux' then p -> 'reseaux' else v_m.reseaux end;
  if not droits.club_reseaux_ok(v_reseaux) then raise exception 'Tes réseaux : de 1 à 8, chacun avec un lien en https://.' using errcode = '22023'; end if;
  if p ? 'formats' then
    if jsonb_typeof(p -> 'formats') <> 'array' then raise exception 'Formats illisibles.' using errcode = '22023'; end if;
    select coalesce(array_agg(distinct x), '{}') into v_formats from jsonb_array_elements_text(p -> 'formats') x;
    if not (v_formats <@ droits.club_formats_liste()) or cardinality(v_formats) > 6 then raise exception 'Choisis 6 formats au plus dans la liste.' using errcode = '22023'; end if;
  else
    v_formats := v_m.formats;
  end if;
  if p ? 'photo' then
    v_photo := nullif(p ->> 'photo', '');
    if v_photo is not null and (char_length(v_photo) > 400000 or v_photo !~ '^data:image/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$') then
      raise exception 'Photo trop lourde ou dans un format non pris en charge.' using errcode = '22023';
    end if;
  else
    v_photo := v_m.photo;
  end if;

  perform set_config('flore.qui', coalesce(public.email_connecte(), 'membre'), true);
  if p ? 'fiche' then perform set_config('flore.club_membre', 'oui', true); end if;
  update public.club_membres
     set pseudo = v_pseudo, ville = v_ville, bio = v_bio, reseaux = v_reseaux, formats = v_formats, photo = v_photo,
         fiche_membre = case when p ? 'fiche' then coalesce((p ->> 'fiche')::boolean, false) else fiche_membre end,
         profil_maj_le = now()
   where id = v_id;
  perform set_config('flore.club_membre', '', true);
  return jsonb_build_object('ok', true);
end;
$$;

-- FLORE valide la fiche (ou la version modifiée) : instantané repris. Le membre doit l'avoir demandée.
create or replace function public.club_fiche_publier(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (public.peut('club', 'ecriture') or public.est_admin_complet()) then raise exception 'Accès refusé.' using errcode = '42501'; end if;
  if not exists (select 1 from public.club_membres m where m.id = p_id and m.fiche_membre and m.statut = 'accepte') then
    raise exception 'Le membre n''a pas demandé sa fiche sur le site.' using errcode = '22023';
  end if;
  perform set_config('flore.qui', coalesce(public.email_connecte(), 'claude'), true);
  perform set_config('flore.club_publier', 'oui', true);
  update public.club_membres set fiche_flore = true where id = p_id;
  perform set_config('flore.club_publier', '', true);
  return jsonb_build_object('ok', true);
end;
$$;

-- Fiches validées, pour la vitrine du site (script de publication ou Dashboard)
create or replace function public.club_fiches_publiques()
returns setof jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select m.fiche_publique || jsonb_build_object('publiee_le', m.fiche_publiee_le)
    from public.club_membres m
   where m.statut = 'accepte' and m.fiche_membre and m.fiche_flore and m.fiche_publique is not null
     and (public.peut('club', 'lecture') or public.est_admin_complet())
   order by m.fiche_publiee_le
$$;

-- ===========================================================================
-- 3. Infos pratiques du jour J, réglées par FLORE
-- ===========================================================================
alter table public.parametres add column club_infos jsonb not null default '{}'::jsonb check (droits.club_infos_ok(club_infos));
comment on column public.parametres.club_infos is 'Club Influence, jour J : accueil_lieu, accueil_heure, contact_nom, contact_tel, message (lus par les membres).';

create or replace function public.club_infos_enregistrer(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (public.peut('club', 'ecriture') or public.est_admin_complet()) then raise exception 'Accès refusé.' using errcode = '42501'; end if;
  if not droits.club_infos_ok(coalesce(p, '{}'::jsonb)) then raise exception 'Infos : textes courts (400 caractères), sans < ni >.' using errcode = '22023'; end if;
  update public.parametres set club_infos = (select coalesce(jsonb_object_agg(k, v), '{}'::jsonb) from jsonb_each(coalesce(p, '{}'::jsonb)) x(k, v)
                                              where jsonb_typeof(v) = 'string' and btrim(v #>> '{}') <> '')
   where id = true;
  return jsonb_build_object('ok', true);
end;
$$;

-- ===========================================================================
-- 4. Jeu concours : gagnants multiples, plafonnés
-- ===========================================================================
alter table public.club_demandes
  add column gagnants_max       smallint not null default 1 check (gagnants_max between 1 and 10),
  add column places_par_gagnant smallint not null default 2 check (places_par_gagnant between 1 and 2);
comment on column public.club_demandes.gagnants_max is 'Jeu concours : nombre de gagnants prévu par FLORE (plafond de la saisie du membre).';

create table public.club_gagnants (
  id          uuid primary key default gen_random_uuid(),
  demande_id  uuid not null references public.club_demandes (id) on delete cascade,
  membre_id   uuid not null references public.club_membres (id) on delete cascade,
  prenom      text not null check (char_length(btrim(prenom)) between 1 and 80 and prenom !~ '[<>0-9@]'),
  nom         text not null check (char_length(btrim(nom)) between 1 and 80 and nom !~ '[<>0-9@]'),
  email       text not null check (char_length(email) <= 200 and email ~ '^[a-z0-9._%+''-]+@[a-z0-9.-]+\.[a-z]{2,}$'),
  invite_id   uuid references public.invites (id) on delete set null,
  envoyee_le  timestamptz,
  envoyee_par text check (char_length(envoyee_par) <= 200),
  cree_le     timestamptz not null default now(),
  unique (demande_id, email)
);
create index club_gagnants_demande on public.club_gagnants (demande_id, cree_le);
alter table public.club_gagnants enable row level security;
-- E-mails de tiers : seule l'équipe qui envoie les invitations les lit
create policy club_gagnants_lecture on public.club_gagnants for select to authenticated
  using ((select public.peut('club', 'ecriture')) or (select public.est_admin_complet()));
revoke all on public.club_gagnants from public, anon, authenticated;
grant select on public.club_gagnants to authenticated;
grant all on public.club_gagnants to service_role;

-- Gagnants déjà saisis avec l'ancienne version (un seul par jeu)
insert into public.club_gagnants (demande_id, membre_id, prenom, nom, email, invite_id)
select d.id, d.membre_id, d.gagnant_prenom, d.gagnant_nom, d.gagnant_email, d.gagnant_invite_id
  from public.club_demandes d
 where d.type = 'jeu_concours' and d.gagnant_email is not null and d.gagnant_prenom is not null and d.gagnant_nom is not null
on conflict do nothing;

create or replace function public.club_gagnant_ajouter(p_demande uuid, p_prenom text, p_nom text, p_email text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := droits.mon_club_id();
  v_d  public.club_demandes;
  v_m  public.club_membres;
  v_e  text := prive.email_normalise(left(coalesce(p_email, ''), 300));
  v_p  text := btrim(coalesce(p_prenom, ''));
  v_n  text := btrim(coalesce(p_nom, ''));
  v_i  uuid;
begin
  if v_id is null then raise exception 'Accès refusé.' using errcode = '42501'; end if;
  select * into v_d from public.club_demandes where id = p_demande and membre_id = v_id for update;
  if not found or v_d.type <> 'jeu_concours' or v_d.statut <> 'acceptee' then raise exception 'Ce jeu concours n''est pas encore validé par FLORE.' using errcode = '22023'; end if;
  if (select count(*) from public.club_gagnants g where g.demande_id = p_demande) >= v_d.gagnants_max then
    raise exception 'Tous les gagnants prévus sont déjà saisis (%).', v_d.gagnants_max using errcode = '22023';
  end if;
  if char_length(v_p) not between 1 and 80 or v_p ~ '[<>0-9@]' then raise exception 'Vérifie le prénom.' using errcode = '22023'; end if;
  if char_length(v_n) not between 1 and 80 or v_n ~ '[<>0-9@]' then raise exception 'Vérifie le nom.' using errcode = '22023'; end if;
  if v_e is null then raise exception 'Indique une adresse e-mail valide.' using errcode = '22023'; end if;
  select * into v_m from public.club_membres where id = v_id;
  if v_e = v_m.email then raise exception 'Le gagnant ne peut pas être toi : tes invitations sont déjà prêtes.' using errcode = '22023'; end if;
  if exists (select 1 from public.club_gagnants g where g.demande_id = p_demande and g.email = v_e) then
    raise exception 'Cette adresse est déjà dans tes gagnants.' using errcode = '22023';
  end if;
  insert into public.invites (nom, structure, type, places, confirme, note)
  values (left(v_p || ' ' || v_n, 160), 'Club Influence', 'grand_public', v_d.places_par_gagnant, false,
          left('Gagnant du jeu concours de @' || v_m.pseudo || ' · ' || v_e || ' · invitation à envoyer par FLORE', 2000))
  returning id into v_i;
  insert into public.club_gagnants (demande_id, membre_id, prenom, nom, email, invite_id) values (p_demande, v_id, v_p, v_n, v_e, v_i);
  -- Compatibilité : le premier gagnant reste aussi sur la demande (ancien écran du Dashboard)
  update public.club_demandes set gagnant_prenom = v_p, gagnant_nom = v_n, gagnant_email = v_e, gagnant_invite_id = v_i
   where id = p_demande and gagnant_invite_id is null;
  return jsonb_build_object('ok', true);
end;
$$;

-- Ancien nom, même règle
create or replace function public.club_gagnant(p_demande uuid, p_prenom text, p_nom text, p_email text)
returns jsonb
language sql
security definer
set search_path = ''
as $$ select public.club_gagnant_ajouter(p_demande, p_prenom, p_nom, p_email) $$;

-- Corriger une erreur de saisie : possible tant que FLORE n'a pas envoyé l'invitation
create or replace function public.club_gagnant_retirer(p_gagnant uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := droits.mon_club_id();
  v_g  public.club_gagnants;
begin
  if v_id is null then raise exception 'Accès refusé.' using errcode = '42501'; end if;
  select * into v_g from public.club_gagnants where id = p_gagnant and membre_id = v_id for update;
  if not found then raise exception 'Gagnant introuvable.' using errcode = '22023'; end if;
  if v_g.envoyee_le is not null then raise exception 'L''invitation est déjà envoyée : écris-nous pour la changer.' using errcode = '22023'; end if;
  delete from public.club_gagnants where id = p_gagnant;
  if v_g.invite_id is not null then
    delete from public.invites i where i.id = v_g.invite_id and i.present_le is null and coalesce(i.arrives, 0) = 0;
  end if;
  update public.club_demandes d
     set gagnant_prenom = g.prenom, gagnant_nom = g.nom, gagnant_email = g.email, gagnant_invite_id = g.invite_id
    from (select null::int) z
    left join lateral (select x.prenom, x.nom, x.email, x.invite_id from public.club_gagnants x where x.demande_id = v_g.demande_id order by x.cree_le limit 1) g on true
   where d.id = v_g.demande_id;
  return jsonb_build_object('ok', true);
end;
$$;

-- Côté QG : invitation d'un gagnant envoyée (ou annulée)
create or replace function public.club_gagnant_envoye(p_gagnant uuid, p_envoye boolean default true)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_i uuid;
begin
  if not (public.peut('club', 'ecriture') or public.est_admin_complet()) then raise exception 'Accès refusé.' using errcode = '42501'; end if;
  update public.club_gagnants
     set envoyee_le = case when p_envoye then coalesce(envoyee_le, now()) end,
         envoyee_par = case when p_envoye then coalesce(envoyee_par, public.email_connecte(), 'claude') end
   where id = p_gagnant
  returning invite_id into v_i;
  if not found then raise exception 'Gagnant introuvable.' using errcode = '22023'; end if;
  if v_i is not null then update public.invites set confirme = coalesce(p_envoye, false) where id = v_i; end if;
  return jsonb_build_object('ok', true);
end;
$$;

-- Décision de FLORE : statut, réponse et, pour un jeu concours, nombre de gagnants et places par gagnant
drop function public.club_demande_decider(uuid, text, text);
create or replace function public.club_demande_decider(p_id uuid, p_statut text, p_reponse text default null,
                                                        p_gagnants_max integer default null, p_places integer default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_d public.club_demandes;
  v_n integer;
begin
  if not (public.peut('club', 'ecriture') or public.est_admin_complet()) then raise exception 'Accès refusé.' using errcode = '42501'; end if;
  if p_statut not in ('nouvelle', 'acceptee', 'refusee') then raise exception 'Statut inconnu.' using errcode = '22023'; end if;
  if char_length(p_reponse) > 1000 then raise exception 'Réponse : 1 000 caractères au plus.' using errcode = '22023'; end if;
  if p_gagnants_max is not null and p_gagnants_max not between 1 and 10 then raise exception 'De 1 à 10 gagnants.' using errcode = '22023'; end if;
  if p_places is not null and p_places not between 1 and 2 then raise exception '1 ou 2 places par gagnant.' using errcode = '22023'; end if;
  select * into v_d from public.club_demandes where id = p_id for update;
  if not found then raise exception 'Demande introuvable.' using errcode = '22023'; end if;
  select count(*) into v_n from public.club_gagnants g where g.demande_id = p_id;
  if v_n > 0 and p_statut <> 'acceptee' then raise exception 'Des gagnants sont déjà saisis : la décision ne change plus.' using errcode = '22023'; end if;
  if v_n > 0 and p_places is not null and p_places <> v_d.places_par_gagnant then raise exception 'Des gagnants sont déjà saisis : les places ne changent plus.' using errcode = '22023'; end if;
  if p_gagnants_max is not null and p_gagnants_max < v_n then raise exception 'Déjà % gagnants saisis.', v_n using errcode = '22023'; end if;
  update public.club_demandes
     set statut = p_statut, reponse = coalesce(nullif(btrim(coalesce(p_reponse, '')), ''), reponse),
         traite_le = case when p_statut = 'nouvelle' then null else now() end, traite_par = coalesce(public.email_connecte(), 'claude'),
         gagnants_max = coalesce(p_gagnants_max, gagnants_max), places_par_gagnant = coalesce(p_places, places_par_gagnant)
   where id = p_id;
  return jsonb_build_object('ok', true);
end;
$$;

-- ===========================================================================
-- 5. Lecture de l'espace
-- ===========================================================================
create or replace function public.club_espace_lire()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_id uuid := droits.mon_club_id();
  v_m  public.club_membres;
begin
  if v_id is null then return null; end if;
  select * into v_m from public.club_membres where id = v_id;
  return jsonb_build_object(
    'membre', jsonb_build_object('prenom', v_m.prenom, 'nom', v_m.nom, 'pseudo', v_m.pseudo, 'ville', v_m.ville, 'reseaux', v_m.reseaux,
                                 'reseau_principal', v_m.reseau_principal, 'abonnes_max', v_m.abonnes_max, 'membre_depuis', v_m.statut_le,
                                 'code_promo', v_m.code_promo, 'code_promo_note', v_m.code_promo_note, 'bio', v_m.bio, 'photo', v_m.photo,
                                 'formats', to_jsonb(v_m.formats), 'mot_flore', v_m.mot_flore,
                                 'fiche_membre', v_m.fiche_membre, 'fiche_flore', v_m.fiche_flore, 'fiche_publiee_le', v_m.fiche_publiee_le,
                                 'fiche_etat', case when not v_m.fiche_membre then 'a_faire'
                                                    when v_m.fiche_publique is null then 'en_attente'
                                                    when v_m.fiche_publique = droits.club_fiche_de(v_m) then 'en_ligne'
                                                    else 'a_revalider' end),
    'invitation', (select jsonb_build_object('places', i.places, 'confirme', i.confirme) from public.invites i where i.id = v_m.invite_id),
    'infos', coalesce((select p.club_infos from public.parametres p limit 1), '{}'::jsonb),
    'demandes', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'type', d.type, 'description', d.description, 'reseau', d.reseau, 'date_prevue', d.date_prevue,
                                                              'statut', d.statut, 'reponse', d.reponse, 'traite_le', d.traite_le, 'cree_le', d.cree_le,
                                                              'gagnants_max', d.gagnants_max, 'places_par_gagnant', d.places_par_gagnant,
                                                              'gagnants', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'prenom', g.prenom, 'nom', g.nom, 'email', g.email,
                                                                                                                         'envoyee_le', g.envoyee_le) order by g.cree_le)
                                                                                      from public.club_gagnants g where g.demande_id = d.id), '[]'::jsonb),
                                                              'gagnant', case when d.gagnant_nom is null then null else d.gagnant_prenom || ' ' || d.gagnant_nom end) order by d.cree_le desc)
                            from public.club_demandes d where d.membre_id = v_id), '[]'::jsonb)
  );
end;
$$;

-- ===========================================================================
-- 6. Droits
-- ===========================================================================
revoke execute on function droits.club_formats_liste(), droits.club_infos_ok(jsonb), droits.club_fiche_de(public.club_membres),
  droits.club_membres_fiche(),
  public.club_profil_enregistrer(jsonb), public.club_fiche_publier(uuid), public.club_fiches_publiques(),
  public.club_infos_enregistrer(jsonb), public.club_gagnant_ajouter(uuid, text, text, text), public.club_gagnant(uuid, text, text, text),
  public.club_gagnant_retirer(uuid), public.club_gagnant_envoye(uuid, boolean),
  public.club_demande_decider(uuid, text, text, integer, integer), public.club_espace_lire()
  from public, anon;
-- Contrôles des colonnes (formats, infos) et déclencheur : évalués avec les droits de l'appelant
grant execute on function droits.club_formats_liste(), droits.club_infos_ok(jsonb), droits.club_fiche_de(public.club_membres), droits.club_membres_fiche(),
  public.club_profil_enregistrer(jsonb), public.club_fiche_publier(uuid), public.club_fiches_publiques(),
  public.club_infos_enregistrer(jsonb), public.club_gagnant_ajouter(uuid, text, text, text), public.club_gagnant(uuid, text, text, text),
  public.club_gagnant_retirer(uuid), public.club_gagnant_envoye(uuid, boolean),
  public.club_demande_decider(uuid, text, text, integer, integer), public.club_espace_lire()
  to authenticated;
