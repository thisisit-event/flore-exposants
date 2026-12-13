-- FLORE 2027 · Espace partenaire (demande de Morgan du 13/12/2026 : « chaque partenaire a son espace pour les contrats, les
-- échanges, les livrables et suivre », « connecté à ce qu'on a créé dans le Dashboard »). Aucune donnée en double : l'espace
-- lit les tables du QG (partenaires, partenaires_docs, association_docs, livrables, invites, partenaires_digital).
--
--   partenaires.emails_acces / acces_ouvert   qui peut se connecter, fermé par défaut ; réglé par l'admin complet seul
--   partenaires_docs.partage, association_docs.partage   un document n'est montré au partenaire que si FLORE le partage
--   partenaires_messages                       le fil d'échanges entre le partenaire et FLORE
--   droits.mon_partenaire_id()                 le partenaire de la personne connectée (accès ouvert seulement)
--   partenaire_espace_lire()                   tout ce que voit le partenaire, sans note interne ni montant d'un autre
--   partenaire_doc_lire(id)                    un document partagé (aperçu HTML)
--   partenaire_message_envoyer(texte)          écrire à FLORE
--   partenaire_infos(site, instagram, texte)   ses liens et son texte de présentation, relus par FLORE avant usage
--   partenaire_invite_ajouter(nom, places, note) / partenaire_invite_retirer(id)   ses invités, dans le quota du contrat
--   partenaire_message_flore(partenaire, texte) / partenaire_messages_lus(partenaire)   côté QG, rubrique partenaires
-- La connexion par code est permise aux adresses d'un partenaire à l'accès ouvert. Aucun e-mail n'est envoyé.

-- 1. Accès
alter table public.partenaires
  add column emails_acces text[] not null default '{}' check (cardinality(emails_acces) <= 5),
  add column acces_ouvert boolean not null default false;
comment on column public.partenaires.emails_acces is 'Adresses qui se connectent à l''espace partenaire (5 au plus). Réglé par l''admin complet.';
comment on column public.partenaires.acces_ouvert is 'Espace partenaire ouvert : faux par défaut. Réglé par l''admin complet.';

create or replace function droits.partenaires_acces_controler()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_e text;
begin
  if tg_op = 'UPDATE' and new.emails_acces is not distinct from old.emails_acces and new.acces_ouvert is not distinct from old.acces_ouvert then
    return new;
  end if;
  if tg_op = 'INSERT' and cardinality(new.emails_acces) = 0 and not new.acces_ouvert then return new; end if;
  if current_user = 'authenticated' and not public.est_admin_complet() then
    raise exception 'Seul l''administrateur ouvre l''espace d''un partenaire.' using errcode = '42501';
  end if;
  new.emails_acces := coalesce((select array_agg(distinct x order by x) from unnest(new.emails_acces) u(y)
                                 cross join lateral (select lower(btrim(y)) x) n where x <> ''), '{}');
  foreach v_e in array new.emails_acces loop
    if v_e !~ '^[^@\s<>]+@[^@\s<>]+\.[a-z]{2,}$' then raise exception 'Adresse invalide : %', v_e using errcode = '22023'; end if;
    if exists (select 1 from public.partenaires p where p.id <> new.id and v_e = any (p.emails_acces)) then
      raise exception 'L''adresse % ouvre déjà l''espace d''un autre partenaire.', v_e using errcode = '23505';
    end if;
  end loop;
  return new;
end;
$$;
create trigger partenaires_acces_a_controler before insert or update of emails_acces, acces_ouvert on public.partenaires
  for each row execute function droits.partenaires_acces_controler();

create or replace function droits.mon_partenaire_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.id from public.partenaires p
   where p.acces_ouvert and public.email_connecte() is not null and public.email_connecte() = any (p.emails_acces)
   limit 1
$$;

-- La connexion par code : les adresses d'un partenaire à l'accès ouvert s'ajoutent aux adresses permises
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
          or exists (select 1 from public.partenaires p where p.acces_ouvert and v_email = any (p.emails_acces))) then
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

-- 2. Documents partagés
alter table public.partenaires_docs add column partage boolean not null default false;
alter table public.association_docs add column partage boolean not null default false;
comment on column public.partenaires_docs.partage is 'Visible dans l''espace du partenaire (faux par défaut).';
comment on column public.association_docs.partage is 'Document d''un partenaire visible et téléchargeable dans son espace (faux par défaut).';

-- Le partenaire télécharge le fichier d'un document partagé avec lui, rien d'autre du bucket
create policy association_fichier_partenaire on storage.objects for select to authenticated
  using (bucket_id = 'association' and exists (
    select 1 from public.association_docs d
     where d.chemin = name and d.partage and d.partenaire_id is not null and d.partenaire_id = (select droits.mon_partenaire_id())));

-- 3. Échanges
create table public.partenaires_messages (
  id               uuid primary key default gen_random_uuid(),
  partenaire_id    uuid not null references public.partenaires (id) on delete cascade,
  auteur           text not null check (auteur in ('partenaire', 'flore')),
  auteur_email     text,
  texte            text not null check (char_length(btrim(texte)) between 1 and 4000),
  lu_flore_le      timestamptz,
  lu_partenaire_le timestamptz,
  cree_le          timestamptz not null default now()
);
create index partenaires_messages_fil on public.partenaires_messages (partenaire_id, cree_le);
alter table public.partenaires_messages enable row level security;
create policy partenaires_messages_lecture on public.partenaires_messages for select to authenticated
  using (droits.partenaire_permis(partenaire_id, 'lecture') or (select public.est_admin_complet()));
revoke all on public.partenaires_messages from public, anon, authenticated;
grant select on public.partenaires_messages to authenticated;
grant all on public.partenaires_messages to service_role;

-- 4. Ce que voit le partenaire
create or replace function public.partenaire_espace_lire()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := droits.mon_partenaire_id();
  v_p  public.partenaires;
begin
  if v_id is null then return null; end if;
  select * into v_p from public.partenaires where id = v_id;
  update public.partenaires_messages set lu_partenaire_le = now() where partenaire_id = v_id and auteur = 'flore' and lu_partenaire_le is null;
  return jsonb_build_object(
    'partenaire', jsonb_build_object('nom', v_p.nom, 'palier', v_p.palier, 'formule', v_p.formule, 'statut', v_p.statut, 'signe_le', v_p.signe_le,
                                     'montant_ht', v_p.montant_ht, 'annonce_publique', v_p.annonce_publique, 'annonce_le', v_p.annonce_le,
                                     'invitations_quota', v_p.invitations_quota, 'couleur', v_p.couleur,
                                     'infos', coalesce(v_p.donnees -> 'espace', '{}'::jsonb)),
    'moi', public.email_connecte(),
    'livrables', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'libelle', l.libelle, 'categorie', l.categorie, 'mois', l.mois,
                                                               'echeance', l.echeance, 'statut', l.statut) order by l.echeance nulls last, l.ordre)
                             from public.livrables l where l.partenaire_id = v_id and l.statut <> 'sans_objet'), '[]'::jsonb),
    'documents', coalesce((select jsonb_agg(x order by x ->> 'date' desc) from (
        select jsonb_build_object('id', d.id, 'source', 'apercu', 'type', d.type, 'titre', d.titre, 'statut', d.statut, 'version', d.version, 'date', d.maj_le) x
          from public.partenaires_docs d where d.partenaire_id = v_id and d.partage
        union all
        select jsonb_build_object('id', a.id, 'source', 'fichier', 'type', a.categorie, 'titre', a.titre, 'statut', a.statut, 'chemin', a.chemin,
                                  'type_mime', a.type_mime, 'date', coalesce(a.date_doc::timestamptz, a.maj_le))
          from public.association_docs a where a.partenaire_id = v_id and a.partage and a.chemin is not null) t), '[]'::jsonb),
    'messages', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'auteur', m.auteur, 'texte', m.texte, 'le', m.cree_le,
                                                              'lu', m.lu_flore_le is not null) order by m.cree_le)
                            from public.partenaires_messages m where m.partenaire_id = v_id), '[]'::jsonb),
    'invites', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'nom', i.nom, 'places', i.places, 'confirme', i.confirme, 'note', i.note) order by i.cree_le)
                           from public.invites i where i.partenaire_id = v_id), '[]'::jsonb),
    'paiement', (select jsonb_build_object('statut', g.statut, 'lien', g.lien_paiement, 'paye_le', g.paye_le)
                   from public.partenaires_digital g where g.partenaire_id = v_id order by g.cree_le desc limit 1)
  );
end;
$$;

create or replace function public.partenaire_doc_lire(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('id', d.id, 'titre', d.titre, 'type', d.type, 'statut', d.statut, 'version', d.version, 'html', d.html, 'date', d.maj_le)
    from public.partenaires_docs d
   where d.id = p_id and d.partage and d.partenaire_id = droits.mon_partenaire_id()
$$;

create or replace function public.partenaire_message_envoyer(p_texte text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := droits.mon_partenaire_id();
  v_t  text := btrim(coalesce(p_texte, ''));
begin
  if v_id is null then raise exception 'Accès refusé.' using errcode = '42501'; end if;
  if char_length(v_t) not between 1 and 4000 then raise exception 'Votre message : 4 000 caractères au plus.' using errcode = '22023'; end if;
  if (select count(*) from public.partenaires_messages m where m.partenaire_id = v_id and m.auteur = 'partenaire' and m.cree_le > now() - interval '1 day') >= 30 then
    raise exception 'Beaucoup de messages aujourd''hui : écrivez-nous à contact@flore-festival.fr.' using errcode = '22023';
  end if;
  insert into public.partenaires_messages (partenaire_id, auteur, auteur_email, texte) values (v_id, 'partenaire', public.email_connecte(), v_t);
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.partenaire_infos(p_site text, p_instagram text, p_texte text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id    uuid := droits.mon_partenaire_id();
  v_site  text := nullif(btrim(coalesce(p_site, '')), '');
  v_insta text := nullif(regexp_replace(btrim(coalesce(p_instagram, '')), '^@+', ''), '');
  v_txt   text := nullif(btrim(coalesce(p_texte, '')), '');
begin
  if v_id is null then raise exception 'Accès refusé.' using errcode = '42501'; end if;
  if v_site is not null then
    if v_site !~* '^https?://' then v_site := 'https://' || v_site; end if;
    v_site := regexp_replace(v_site, '^http://', 'https://', 'i');
    if v_site !~ '^https://[^\s<>"]+\.[^\s<>"]+$' or char_length(v_site) > 300 then raise exception 'Vérifiez l''adresse de votre site.' using errcode = '22023'; end if;
  end if;
  if v_insta is not null and (char_length(v_insta) > 120 or v_insta ~ '[<>\s/]') then raise exception 'Vérifiez votre compte Instagram.' using errcode = '22023'; end if;
  if char_length(v_txt) > 1200 or v_txt ~ '[<>]' then raise exception 'Votre présentation : 1 200 caractères au plus, sans < ni >.' using errcode = '22023'; end if;
  perform set_config('flore.qui', coalesce(public.email_connecte(), 'partenaire'), true);
  update public.partenaires
     set donnees = coalesce(donnees, '{}'::jsonb) || jsonb_build_object('espace', jsonb_build_object('site', v_site, 'instagram', v_insta, 'texte', v_txt, 'maj_le', now()))
   where id = v_id;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.partenaire_invite_ajouter(p_nom text, p_places int, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id  uuid := droits.mon_partenaire_id();
  v_p   public.partenaires;
  v_nom text := btrim(coalesce(p_nom, ''));
  v_n   text := nullif(btrim(coalesce(p_note, '')), '');
  v_i   uuid;
begin
  if v_id is null then raise exception 'Accès refusé.' using errcode = '42501'; end if;
  select * into v_p from public.partenaires where id = v_id;
  if v_p.invitations_quota is null or v_p.invitations_quota = 0 then raise exception 'Vos invitations ne sont pas encore ouvertes.' using errcode = '22023'; end if;
  if char_length(v_nom) not between 2 and 160 or v_nom ~ '[<>0-9@]' then raise exception 'Indiquez le prénom et le nom de l''invité.' using errcode = '22023'; end if;
  if p_places is null or p_places not between 1 and 10 then raise exception 'De 1 à 10 places par invité.' using errcode = '22023'; end if;
  if char_length(v_n) > 300 or v_n ~ '[<>]' then raise exception 'Note : 300 caractères au plus.' using errcode = '22023'; end if;
  perform set_config('flore.qui', coalesce(public.email_connecte(), 'partenaire'), true);
  insert into public.invites (nom, structure, type, places, partenaire_id, note)
  values (v_nom, left(v_p.nom, 200), 'partenaire', p_places, v_id, coalesce(v_n || ' · ', '') || 'Ajouté par le partenaire')
  returning id into v_i;
  return jsonb_build_object('ok', true, 'id', v_i);
end;
$$;

create or replace function public.partenaire_invite_retirer(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := droits.mon_partenaire_id();
begin
  if v_id is null then raise exception 'Accès refusé.' using errcode = '42501'; end if;
  delete from public.invites i where i.id = p_id and i.partenaire_id = v_id and i.present_le is null and coalesce(i.arrives, 0) = 0;
  if not found then raise exception 'Cet invité ne peut pas être retiré.' using errcode = '22023'; end if;
  return jsonb_build_object('ok', true);
end;
$$;

-- 5. Côté QG
create or replace function public.partenaire_message_flore(p_partenaire uuid, p_texte text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_t text := btrim(coalesce(p_texte, ''));
begin
  if not (droits.partenaire_permis(p_partenaire, 'ecriture') or public.est_admin_complet()) then raise exception 'Accès refusé.' using errcode = '42501'; end if;
  if char_length(v_t) not between 1 and 4000 then raise exception 'Message : 4 000 caractères au plus.' using errcode = '22023'; end if;
  insert into public.partenaires_messages (partenaire_id, auteur, auteur_email, texte, lu_flore_le) values (p_partenaire, 'flore', public.email_connecte(), v_t, now());
  update public.partenaires_messages set lu_flore_le = now() where partenaire_id = p_partenaire and auteur = 'partenaire' and lu_flore_le is null;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.partenaire_messages_lus(p_partenaire uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (droits.partenaire_permis(p_partenaire, 'lecture') or public.est_admin_complet()) then raise exception 'Accès refusé.' using errcode = '42501'; end if;
  update public.partenaires_messages set lu_flore_le = now() where partenaire_id = p_partenaire and auteur = 'partenaire' and lu_flore_le is null;
end;
$$;

revoke execute on function droits.partenaires_acces_controler(), droits.mon_partenaire_id(),
  public.partenaire_espace_lire(), public.partenaire_doc_lire(uuid), public.partenaire_message_envoyer(text), public.partenaire_infos(text, text, text),
  public.partenaire_invite_ajouter(text, int, text), public.partenaire_invite_retirer(uuid),
  public.partenaire_message_flore(uuid, text), public.partenaire_messages_lus(uuid)
  from public, anon;
grant execute on function droits.partenaires_acces_controler(), droits.mon_partenaire_id(),
  public.partenaire_espace_lire(), public.partenaire_doc_lire(uuid), public.partenaire_message_envoyer(text), public.partenaire_infos(text, text, text),
  public.partenaire_invite_ajouter(text, int, text), public.partenaire_invite_retirer(uuid),
  public.partenaire_message_flore(uuid, text), public.partenaire_messages_lus(uuid)
  to authenticated;
revoke execute on function public.hook_avant_creation_compte(jsonb) from public, anon, authenticated;
grant execute on function public.hook_avant_creation_compte(jsonb) to supabase_auth_admin;
