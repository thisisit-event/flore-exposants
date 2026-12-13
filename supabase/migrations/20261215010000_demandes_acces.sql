-- FLORE 2027 · Un seul circuit d'accès pour tous les espaces (demande de Morgan du 13/12/2026) : « sur la page,
-- une fenêtre pour mettre son mail pour ouvrir le compte, ensuite on le reçoit sur le dash, on valide et ça envoie le
-- code ; pareil pour tout le système, avec la même logique ».
--
--   demandes_acces           la demande laissée sur la page de connexion d'un espace (exposant, partenaire, équipe)
--                            quand l'adresse n'a pas encore d'accès. Le Club Influence et la presse gardent leur
--                            candidature, plus riche, qui suit la même logique (valider puis envoyer le code).
--   espace_acces_demander()         exécutable par anon seulement quand Morgan ouvre les demandes (parametres.demandes_acces_ouvertes,
--                            fermé par défaut) ; ne dit jamais si une adresse est connue.
--   espace_acces_valider()          ouvre l'accès : crée ou complète la structure exposant, ajoute l'adresse au partenaire choisi,
--                            ou crée la personne acceptée dans l'équipe. Le code part ensuite du Dashboard, d'un clic.
--   espace_acces_refuser()          classe la demande, sans rien envoyer.
--
-- Sécurité par la base : chaque rubrique ne lit et ne traite que les demandes de son espace.

alter table public.parametres add column if not exists demandes_acces_ouvertes boolean not null default false;
comment on column public.parametres.demandes_acces_ouvertes is
  'Vrai : les pages de connexion des espaces acceptent les demandes d''accès (espace_acces_demander ouverte aux visiteurs). Faux par défaut.';

create table public.demandes_acces (
  id         uuid primary key default gen_random_uuid(),
  espace     text not null check (espace in ('exposant', 'partenaire', 'equipe')),
  email      text not null check (email = lower(email) and char_length(email) <= 200 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  prenom     text check (char_length(prenom) <= 80),
  nom        text check (char_length(nom) <= 80),
  structure  text check (char_length(structure) <= 160),
  message    text check (char_length(message) <= 1000),
  statut     text not null default 'nouvelle' check (statut in ('nouvelle', 'validee', 'refusee')),
  cible      uuid,                                   -- exposant, partenaire ou personne ouverte à la validation
  traite_le  timestamptz,
  traite_par text check (char_length(traite_par) <= 200),
  cree_le    timestamptz not null default now(),
  maj_le     timestamptz not null default now()
);
create index demandes_acces_statut on public.demandes_acces (statut, cree_le desc);
create unique index demandes_acces_une_en_cours on public.demandes_acces (espace, email) where statut = 'nouvelle';

create or replace function droits.acces_rubrique(p_espace text)
returns text language sql immutable set search_path = ''
as $$ select case p_espace when 'exposant' then 'exposants' when 'partenaire' then 'partenaires' when 'equipe' then 'equipes' end $$;

alter table public.demandes_acces enable row level security;
create policy demandes_acces_lecture on public.demandes_acces for select to authenticated
  using ((select droits.peut(droits.acces_rubrique(espace), 'lecture')));
revoke all on table public.demandes_acces from public, anon, authenticated;
grant select on public.demandes_acces to authenticated;
grant all on public.demandes_acces to service_role;

-- Ouvrir ou fermer la demande publique avec l'interrupteur
create or replace function droits.demandes_acces_interrupteur()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.demandes_acces_ouvertes then
    grant execute on function public.espace_acces_demander(text, text, text, text, text, text) to anon;
  else
    revoke execute on function public.espace_acces_demander(text, text, text, text, text, text) from anon;
  end if;
  return null;
end;
$$;

-- La demande publique : toujours la même réponse, que l'adresse soit connue ou non
create or replace function public.espace_acces_demander(p_espace text, p_email text, p_prenom text default null, p_nom text default null,
                                                 p_structure text default null, p_message text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_e text := lower(btrim(coalesce(p_email, '')));
begin
  if not coalesce((select x.demandes_acces_ouvertes from public.parametres x limit 1), false) then
    raise exception 'Les demandes d''accès ne sont pas encore ouvertes : écrivez-nous à contact@flore-festival.fr.' using errcode = '42501';
  end if;
  if p_espace is null or p_espace not in ('exposant', 'partenaire', 'equipe') then raise exception 'Espace inconnu.' using errcode = '22023'; end if;
  if char_length(v_e) > 200 or v_e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Adresse e-mail illisible.' using errcode = '22023'; end if;
  if (select count(*) from public.demandes_acces d where d.cree_le > now() - interval '1 hour') >= 60 then
    raise exception 'Beaucoup de demandes en ce moment : réessayez dans une heure ou écrivez à contact@flore-festival.fr.' using errcode = '22023';
  end if;
  insert into public.demandes_acces (espace, email, prenom, nom, structure, message)
  values (p_espace, v_e, droits.texte_court(p_prenom, 80, 'Prénom'), droits.texte_court(p_nom, 80, 'Nom'),
          droits.texte_court(p_structure, 160, 'Structure'), droits.texte_court(p_message, 1000, 'Message'))
  on conflict (espace, email) where statut = 'nouvelle' do update
    set prenom = coalesce(excluded.prenom, public.demandes_acces.prenom), nom = coalesce(excluded.nom, public.demandes_acces.nom),
        structure = coalesce(excluded.structure, public.demandes_acces.structure), message = coalesce(excluded.message, public.demandes_acces.message),
        maj_le = now();
  return jsonb_build_object('ok', true);
end;
$$;

-- Nom court unique pour une nouvelle structure exposant
create or replace function droits.slug_libre(p_texte text)
returns text
language plpgsql
set search_path = ''
as $$
declare
  v text := regexp_replace(regexp_replace(lower(translate(coalesce(p_texte, ''),
              'àâäáãåçéèêëíìîïñóòôöõúùûüýÿœæÀÂÄÁÃÅÇÉÈÊËÍÌÎÏÑÓÒÔÖÕÚÙÛÜÝ', 'aaaaaaceeeeiiiinooooouuuuyyoeaaaaaaceeeeiiiinooooouuuuy')), '[^a-z0-9]+', '-', 'g'), '(^-+|-+$)', '', 'g');
  v_s text;
  n int := 1;
begin
  v := left(coalesce(nullif(v, ''), 'exposant'), 50);
  v := regexp_replace(v, '-+$', '');
  v_s := v;
  while exists (select 1 from public.exposants e where e.slug = v_s) loop
    n := n + 1; v_s := v || '-' || n;
  end loop;
  return v_s;
end;
$$;

-- Valider : ouvrir l'accès (le code part ensuite du Dashboard)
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
  else
    if coalesce(p_type, 'benevole') not in ('benevole', 'comite', 'bureau', 'pro') then raise exception 'Profil inconnu.' using errcode = '22023'; end if;
    select c.personne_id into v_id from public.personnes_coordonnees c where c.email = v_d.email;
    if v_id is not null then
      if (select p.statut from public.personnes p where p.id = v_id) <> 'accepte' then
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

create or replace function public.espace_acces_refuser(p_demande uuid)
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
  update public.demandes_acces set statut = 'refusee', traite_le = now(), traite_par = coalesce(public.email_connecte(), 'claude'), maj_le = now()
   where id = p_demande and statut = 'nouvelle';
  return jsonb_build_object('ok', true);
end;
$$;

create trigger parametres_demandes_acces_interrupteur after update of demandes_acces_ouvertes on public.parametres
  for each row when (old.demandes_acces_ouvertes is distinct from new.demandes_acces_ouvertes)
  execute function droits.demandes_acces_interrupteur();

revoke execute on function droits.acces_rubrique(text), droits.demandes_acces_interrupteur(), droits.slug_libre(text),
  public.espace_acces_demander(text, text, text, text, text, text), public.espace_acces_valider(uuid, uuid, text), public.espace_acces_refuser(uuid)
  from public, anon;
revoke execute on function droits.demandes_acces_interrupteur(), droits.slug_libre(text) from authenticated;
grant execute on function droits.acces_rubrique(text) to authenticated;
grant execute on function public.espace_acces_demander(text, text, text, text, text, text), public.espace_acces_valider(uuid, uuid, text), public.espace_acces_refuser(uuid)
  to authenticated;
