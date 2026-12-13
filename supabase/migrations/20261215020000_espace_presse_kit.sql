-- FLORE 2027 · Espace presse en accès validé (demande de Morgan du 13/12/2026) :
--   - le journaliste laisse son adresse sur la page de connexion de l'espace presse (demandes_acces, espace « presse ») ;
--     FLORE valide dans le Dashboard : une demande presse acceptée est créée et le code part de là ;
--   - la connexion n'ouvre qu'après validation (mon_email_presse aligné sur le hook : acceptée ou traitée) ;
--   - presse_kit : le kit presse (communiqués, photos HD, logos, dossier, chiffres), tenu dans le Dashboard (rubrique presse),
--     lu seulement par les journalistes acceptés, dans leur espace.

-- 1. Connexion seulement après validation
create or replace function droits.mon_email_presse()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select public.email_connecte()
   where public.email_connecte() is not null
     and exists (select 1 from public.presse_demandes d where d.email = public.email_connecte() and d.statut in ('acceptee', 'traitee'))
     and coalesce((select x.presse_espace_ouvert from public.parametres x limit 1), false)
$$;

-- 2. La presse dans le circuit unique d'accès
alter table public.demandes_acces drop constraint demandes_acces_espace_check;
alter table public.demandes_acces add constraint demandes_acces_espace_check check (espace in ('exposant', 'partenaire', 'equipe', 'presse'));

create or replace function droits.acces_rubrique(p_espace text)
returns text language sql immutable set search_path = ''
as $$ select case p_espace when 'exposant' then 'exposants' when 'partenaire' then 'partenaires' when 'equipe' then 'equipes' when 'presse' then 'presse' end $$;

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
  if p_espace is null or p_espace not in ('exposant', 'partenaire', 'equipe', 'presse') then raise exception 'Espace inconnu.' using errcode = '22023'; end if;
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

-- 3. Le kit presse
create table public.presse_kit (
  id          uuid primary key default gen_random_uuid(),
  categorie   text not null check (categorie in ('communique', 'photos', 'logos', 'dossier', 'chiffres', 'autre')),
  titre       text not null check (char_length(btrim(titre)) between 1 and 120 and titre !~ '[<>]'),
  description text check (char_length(description) <= 300 and description !~ '[<>]'),
  url         text not null check (char_length(url) <= 500 and url ~ '^https://[^\s"<>]{4,}$'),
  format      text check (char_length(format) <= 40 and format !~ '[<>]'),
  ordre       integer not null default 0,
  visible     boolean not null default true,
  cree_le     timestamptz not null default now(),
  maj_le      timestamptz not null default now(),
  maj_par     text
);
comment on table public.presse_kit is 'Kit presse : liens vers les fichiers (CDN), lus par les journalistes acceptés dans leur espace.';
create or replace function droits.presse_kit_maj()
returns trigger language plpgsql set search_path = ''
as $$ begin new.maj_le := now(); new.maj_par := coalesce(public.email_connecte(), 'claude'); return new; end; $$;
create trigger presse_kit_maj before insert or update on public.presse_kit for each row execute function droits.presse_kit_maj();

alter table public.presse_kit enable row level security;
create policy presse_kit_lecture on public.presse_kit for select to authenticated using ((select public.peut('presse', 'lecture')));
create policy presse_kit_ajout on public.presse_kit for insert to authenticated with check ((select public.peut('presse', 'ecriture')));
create policy presse_kit_modif on public.presse_kit for update to authenticated using ((select public.peut('presse', 'ecriture'))) with check ((select public.peut('presse', 'ecriture')));
create policy presse_kit_suppr on public.presse_kit for delete to authenticated using ((select public.peut('presse', 'ecriture')));
revoke all on table public.presse_kit from public, anon, authenticated;
grant select, insert, update, delete on public.presse_kit to authenticated;
grant all on public.presse_kit to service_role;

-- 4. L'espace presse lit le kit
create or replace function public.presse_espace_lire()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_e text := droits.mon_email_presse();
  v_d public.presse_demandes;
begin
  if v_e is null then return null; end if;
  select * into v_d from public.presse_demandes where email = v_e order by cree_le desc limit 1;
  update public.espaces_messages set lu_membre_le = now()
   where espace = 'presse' and cible = v_e and auteur = 'flore' and lu_membre_le is null;
  return jsonb_build_object(
    'moi', jsonb_build_object('prenom', v_d.prenom, 'nom', v_d.nom, 'media', v_d.media, 'type_media', v_d.type_media, 'fonction', v_d.fonction,
                              'depuis', (select min(x.cree_le) from public.presse_demandes x where x.email = v_e)),
    'demandes', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'objets', d.objets, 'sujet', d.sujet, 'interview_avec', d.interview_avec,
                                                              'echeance', d.echeance, 'accompagnants', d.accompagnants, 'statut', d.statut,
                                                              'statut_le', d.statut_le, 'cree_le', d.cree_le,
                                                              'places', (select i.places from public.invites i where i.id = d.invite_id))
                                           order by d.cree_le desc)
                            from public.presse_demandes d where d.email = v_e), '[]'::jsonb),
    'kit', coalesce((select jsonb_agg(jsonb_build_object('categorie', k.categorie, 'titre', k.titre, 'description', k.description, 'url', k.url, 'format', k.format)
                                      order by k.ordre, k.cree_le) from public.presse_kit k where k.visible), '[]'::jsonb),
    'messages', droits.espace_fil('presse', v_e));
end;
$$;

revoke execute on function droits.presse_kit_maj() from public, anon, authenticated;
revoke execute on function public.espace_acces_demander(text, text, text, text, text, text), public.espace_acces_valider(uuid, uuid, text) from public;
grant execute on function public.espace_acces_valider(uuid, uuid, text) to authenticated;
