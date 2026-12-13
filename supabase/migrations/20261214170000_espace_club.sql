-- FLORE 2027 · Espace membre du Club Influence (demande de Morgan du 13/12/2026 : espace « comme les exposants, en plus
-- simple »). Un membre accepté se connecte par code quand Morgan a ouvert les espaces (parametres.club_espace_ouvert) :
--   - ses 2 invitations (elle + 1, 11h à 22h) : créées d'office dans la liste des invitations à l'acceptation, retirées
--     si le membre est retiré ou refusé (sauf déjà pointées le jour J) ;
--   - ses demandes de jeu concours (2 places à faire gagner) et de contenus en collab : acceptées ou refusées par FLORE,
--     la réponse s'affiche dans son espace ;
--   - jeu concours accepté : elle saisit prénom, nom et e-mail du gagnant, l'invitation (2 places) se crée pour que
--     FLORE l'envoie ;
--   - son code promo (saisi par FLORE après création dans Weezevent) ;
--   - sa fiche publique sur le site : double accord, le sien (fiche_membre) et celui de FLORE (fiche_flore).
-- Aucun e-mail n'est envoyé.

alter table public.parametres add column club_espace_ouvert boolean not null default false;
comment on column public.parametres.club_espace_ouvert is 'Espaces des membres du Club Influence ouverts (connexion par code des membres acceptés). Faux par défaut.';

alter table public.club_membres
  add column invite_id   uuid references public.invites (id) on delete set null,
  add column code_promo  text check (code_promo ~ '^[A-Z0-9-]{3,30}$'),
  add column bio         text check (char_length(bio) <= 600 and bio !~ '[<>]'),
  add column fiche_membre boolean not null default false,
  add column fiche_flore  boolean not null default false;
comment on column public.club_membres.fiche_membre is 'Le membre accepte sa fiche publique sur le site (réglé par le membre seul).';
comment on column public.club_membres.fiche_flore is 'FLORE accepte de publier sa fiche (rubrique club en écriture).';

-- Le choix du membre ne se change que par lui ; l'invitation n'est posée que par la base
create or replace function droits.club_membres_verrous()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if new.fiche_membre is distinct from old.fiche_membre and coalesce(current_setting('flore.club_membre', true), '') <> 'oui' then
      raise exception 'Seul le membre accepte sa fiche publique.' using errcode = '42501';
    end if;
    -- Vider le lien reste permis (invitation supprimée dans l'onglet Invitations : « on delete set null »)
    if new.invite_id is distinct from old.invite_id and new.invite_id is not null and coalesce(current_setting('flore.club_invite', true), '') <> 'oui' then
      new.invite_id := old.invite_id;
    end if;
  else
    new.fiche_membre := false; new.invite_id := null;
  end if;
  if new.code_promo is not null then new.code_promo := upper(btrim(new.code_promo)); end if;
  return new;
end;
$$;
create trigger club_membres_b_verrous before insert or update on public.club_membres
  for each row execute function droits.club_membres_verrous();

-- Accepté : 2 invitations d'office ; retiré ou refusé : invitation retirée si personne n'est encore venu
create or replace function droits.club_membres_invitation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_i uuid;
begin
  if new.statut = 'accepte' and new.invite_id is null then
    insert into public.invites (nom, structure, type, places, confirme, note)
    values (left(new.prenom || ' ' || new.nom || ' (@' || new.pseudo || ')', 160), 'Club Influence', 'grand_public', 2, true,
            'Club Influence : elle + 1, festival de 11h à 22h')
    returning id into v_i;
    perform set_config('flore.club_invite', 'oui', true);
    update public.club_membres set invite_id = v_i where id = new.id;
    perform set_config('flore.club_invite', '', true);
  elsif new.statut in ('retire', 'refuse') and new.invite_id is not null then
    delete from public.invites i where i.id = new.invite_id and i.present_le is null and coalesce(i.arrives, 0) = 0;
    if found then
      perform set_config('flore.club_invite', 'oui', true);
      update public.club_membres set invite_id = null where id = new.id;
      perform set_config('flore.club_invite', '', true);
    end if;
  end if;
  return null;
end;
$$;
create trigger club_membres_invitation after insert or update of statut on public.club_membres
  for each row when (new.statut in ('accepte', 'retire', 'refuse')) execute function droits.club_membres_invitation();

-- Fiche supprimée : son invitation part avec elle si personne n'est encore venu
create or replace function droits.club_membres_suppression()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.invite_id is not null then
    delete from public.invites i where i.id = old.invite_id and i.present_le is null and coalesce(i.arrives, 0) = 0;
  end if;
  return null;
end;
$$;
create trigger club_membres_suppression after delete on public.club_membres
  for each row execute function droits.club_membres_suppression();
revoke execute on function droits.club_membres_suppression() from public, anon, authenticated;

grant select (invite_id, code_promo, bio, fiche_membre, fiche_flore) on public.club_membres to authenticated;
grant update (code_promo, bio, fiche_flore) on public.club_membres to authenticated;

-- Demandes du membre : jeu concours, contenu en collab
create table public.club_demandes (
  id            uuid primary key default gen_random_uuid(),
  membre_id     uuid not null references public.club_membres (id) on delete cascade,
  type          text not null check (type in ('jeu_concours', 'collab')),
  description   text not null check (char_length(btrim(description)) between 5 and 1500 and description !~ '[<>]'),
  reseau        text check (reseau = any (droits.club_reseaux_liste())),
  date_prevue   date,
  statut        text not null default 'nouvelle' check (statut in ('nouvelle', 'acceptee', 'refusee')),
  reponse       text check (char_length(reponse) <= 1000),
  traite_le     timestamptz,
  traite_par    text,
  gagnant_prenom text check (char_length(gagnant_prenom) <= 80),
  gagnant_nom    text check (char_length(gagnant_nom) <= 80),
  gagnant_email  text check (char_length(gagnant_email) <= 300),
  gagnant_invite_id uuid references public.invites (id) on delete set null,
  cree_le       timestamptz not null default now()
);
create index club_demandes_membre on public.club_demandes (membre_id, cree_le desc);
alter table public.club_demandes enable row level security;
create policy club_demandes_lecture on public.club_demandes for select to authenticated
  using ((select public.peut('club', 'lecture')) or (select public.est_admin_complet()));
revoke all on public.club_demandes from public, anon, authenticated;
grant select on public.club_demandes to authenticated;
grant all on public.club_demandes to service_role;

-- Le membre connecté : accepté, espaces ouverts, son adresse
create or replace function droits.mon_club_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.id from public.club_membres m
   where m.statut = 'accepte' and public.email_connecte() is not null and m.email = public.email_connecte()
     and coalesce((select p.club_espace_ouvert from public.parametres p limit 1), false)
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
              and coalesce((select x.club_espace_ouvert from public.parametres x limit 1), false))) then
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
                                 'code_promo', v_m.code_promo, 'bio', v_m.bio, 'fiche_membre', v_m.fiche_membre, 'fiche_flore', v_m.fiche_flore),
    'invitation', (select jsonb_build_object('places', i.places, 'confirme', i.confirme) from public.invites i where i.id = v_m.invite_id),
    'demandes', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'type', d.type, 'description', d.description, 'reseau', d.reseau, 'date_prevue', d.date_prevue,
                                                              'statut', d.statut, 'reponse', d.reponse, 'traite_le', d.traite_le, 'cree_le', d.cree_le,
                                                              'gagnant', case when d.gagnant_nom is null then null else d.gagnant_prenom || ' ' || d.gagnant_nom end) order by d.cree_le desc)
                            from public.club_demandes d where d.membre_id = v_id), '[]'::jsonb)
  );
end;
$$;

create or replace function public.club_demande_envoyer(p_type text, p_description text, p_reseau text, p_date date)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := droits.mon_club_id();
begin
  if v_id is null then raise exception 'Accès refusé.' using errcode = '42501'; end if;
  if p_type not in ('jeu_concours', 'collab') then raise exception 'Choisissez jeu concours ou contenu en collab.' using errcode = '22023'; end if;
  if char_length(btrim(coalesce(p_description, ''))) not between 5 and 1500 or p_description ~ '[<>]' then
    raise exception 'Décrivez votre idée en quelques mots (1 500 caractères au plus).' using errcode = '22023';
  end if;
  if p_reseau is not null and not (p_reseau = any (droits.club_reseaux_liste())) then raise exception 'Réseau inconnu.' using errcode = '22023'; end if;
  if p_date is not null and (p_date < current_date or p_date > date '2027-04-30') then raise exception 'Choisissez une date d''ici fin avril 2027.' using errcode = '22023'; end if;
  if p_type = 'jeu_concours' and exists (select 1 from public.club_demandes d where d.membre_id = v_id and d.type = 'jeu_concours' and d.statut <> 'refusee') then
    raise exception 'Un jeu concours par membre : le vôtre est déjà demandé.' using errcode = '22023';
  end if;
  if (select count(*) from public.club_demandes d where d.membre_id = v_id and d.cree_le > now() - interval '1 day') >= 10 then
    raise exception 'Beaucoup de demandes aujourd''hui : écrivez-nous à contact@flore-festival.fr.' using errcode = '22023';
  end if;
  insert into public.club_demandes (membre_id, type, description, reseau, date_prevue) values (v_id, p_type, btrim(p_description), p_reseau, p_date);
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.club_gagnant(p_demande uuid, p_prenom text, p_nom text, p_email text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id  uuid := droits.mon_club_id();
  v_d   public.club_demandes;
  v_m   public.club_membres;
  v_e   text := prive.email_normalise(left(coalesce(p_email, ''), 300));
  v_i   uuid;
begin
  if v_id is null then raise exception 'Accès refusé.' using errcode = '42501'; end if;
  select * into v_d from public.club_demandes where id = p_demande and membre_id = v_id for update;
  if not found or v_d.type <> 'jeu_concours' or v_d.statut <> 'acceptee' then raise exception 'Ce jeu concours n''est pas accepté.' using errcode = '22023'; end if;
  if v_d.gagnant_invite_id is not null then raise exception 'Le gagnant est déjà enregistré : écrivez-nous pour le changer.' using errcode = '22023'; end if;
  if char_length(btrim(coalesce(p_prenom, ''))) not between 1 and 80 or p_prenom ~ '[<>0-9@]' then raise exception 'Vérifiez le prénom.' using errcode = '22023'; end if;
  if char_length(btrim(coalesce(p_nom, ''))) not between 1 and 80 or p_nom ~ '[<>0-9@]' then raise exception 'Vérifiez le nom.' using errcode = '22023'; end if;
  if v_e is null then raise exception 'Indiquez une adresse e-mail valide.' using errcode = '22023'; end if;
  select * into v_m from public.club_membres where id = v_id;
  insert into public.invites (nom, structure, type, places, confirme, note)
  values (left(btrim(p_prenom) || ' ' || btrim(p_nom), 160), 'Club Influence', 'grand_public', 2, false,
          left('Gagnant du jeu concours de @' || v_m.pseudo || ' · ' || v_e || ' · invitation à envoyer par FLORE', 2000))
  returning id into v_i;
  update public.club_demandes set gagnant_prenom = btrim(p_prenom), gagnant_nom = btrim(p_nom), gagnant_email = v_e, gagnant_invite_id = v_i where id = p_demande;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.club_profil(p_bio text, p_fiche boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := droits.mon_club_id();
  v_b  text := nullif(btrim(coalesce(p_bio, '')), '');
begin
  if v_id is null then raise exception 'Accès refusé.' using errcode = '42501'; end if;
  if char_length(v_b) > 600 or v_b ~ '[<>]' then raise exception 'Votre présentation : 600 caractères au plus, sans < ni >.' using errcode = '22023'; end if;
  perform set_config('flore.qui', coalesce(public.email_connecte(), 'membre'), true);
  perform set_config('flore.club_membre', 'oui', true);
  update public.club_membres set bio = v_b, fiche_membre = coalesce(p_fiche, false) where id = v_id;
  perform set_config('flore.club_membre', '', true);
  return jsonb_build_object('ok', true);
end;
$$;

-- Côté QG : accepter ou refuser une demande (rubrique club en écriture)
create or replace function public.club_demande_decider(p_id uuid, p_statut text, p_reponse text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (public.peut('club', 'ecriture') or public.est_admin_complet()) then raise exception 'Accès refusé.' using errcode = '42501'; end if;
  if p_statut not in ('nouvelle', 'acceptee', 'refusee') then raise exception 'Statut inconnu.' using errcode = '22023'; end if;
  if char_length(p_reponse) > 1000 then raise exception 'Réponse : 1 000 caractères au plus.' using errcode = '22023'; end if;
  update public.club_demandes
     set statut = p_statut, reponse = coalesce(nullif(btrim(coalesce(p_reponse, '')), ''), reponse),
         traite_le = case when p_statut = 'nouvelle' then null else now() end, traite_par = coalesce(public.email_connecte(), 'claude')
   where id = p_id and gagnant_invite_id is null;
  if not found then raise exception 'Demande introuvable, ou gagnant déjà enregistré.' using errcode = '22023'; end if;
  return jsonb_build_object('ok', true);
end;
$$;

-- Les 2 invitations des membres déjà acceptés
do $$
begin
  perform set_config('flore.qui', 'migration espace_club', true);
  update public.club_membres set statut = statut where statut = 'accepte' and invite_id is null;
end $$;

revoke execute on function droits.club_membres_verrous(), droits.club_membres_invitation(), droits.mon_club_id(),
  public.club_espace_lire(), public.club_demande_envoyer(text, text, text, date), public.club_gagnant(uuid, text, text, text),
  public.club_profil(text, boolean), public.club_demande_decider(uuid, text, text)
  from public, anon;
revoke execute on function droits.club_membres_invitation() from authenticated;
grant execute on function droits.club_membres_verrous(), droits.mon_club_id(),
  public.club_espace_lire(), public.club_demande_envoyer(text, text, text, date), public.club_gagnant(uuid, text, text, text),
  public.club_profil(text, boolean), public.club_demande_decider(uuid, text, text)
  to authenticated;
revoke execute on function public.hook_avant_creation_compte(jsonb) from public, anon, authenticated;
grant execute on function public.hook_avant_creation_compte(jsonb) to supabase_auth_admin;
