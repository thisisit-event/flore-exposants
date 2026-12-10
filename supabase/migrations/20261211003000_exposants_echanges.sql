-- FLORE 2027 · Exposants · Fil « Échanges », questions par champ, avis e-mail, BP L10 (décisions de Morgan du 10/12/2026)
--
-- 1. echanges : appel, rendez-vous, SMS ou e-mail noté par l'équipe (jamais visible par l'exposant).
-- 2. relances.champ : une demande de complément peut viser un champ précis (« Poser une question ») ;
--    l'auteur d'une relance peut l'annuler dans l'heure (« Relance notée · Annuler »).
--    prive.fiche_json renvoie le champ à l'espace exposant, qui affiche la question à côté du champ.
-- 3. Avis e-mail « comme les banques » : parametres.notifications_actives (faux par défaut : aucun envoi avant le
--    feu vert de Morgan) ; une file notifications remplie par la base quand FLORE écrit à l'exposant (réponse à son
--    message, demande de complément, message en haut de son espace). L'e-mail ne contient jamais le message :
--    seulement « Vous avez un nouveau message dans votre espace exposant ». Envoi par l'Edge Function
--    notifier-exposants (SMTP Infomaniak), qui lit la file par notifications_a_envoyer() et la marque par
--    notifications_marquer() : deux fonctions réservées à service_role.
-- 4. BP 2027 : la colonne deja de la ligne L10 (emplacements) = nombre de places payées × prix de l'emplacement,
--    recalculée par la base à chaque changement de paiement ou de prix.
-- anon : aucun droit.

-- ===========================================================================
-- 1. Échanges notés par l'équipe
-- ===========================================================================
create table public.echanges (
  id           uuid primary key default gen_random_uuid(),
  exposant_id  uuid not null references public.exposants (id) on delete cascade,
  type         text not null default 'appel' check (type in ('appel', 'rendez_vous', 'sms', 'email', 'autre')),
  le           timestamptz not null default now(),
  texte        text check (char_length(texte) <= 1000),
  par          text,
  cree_le      timestamptz not null default now()
);
create index echanges_exposant_idx on public.echanges (exposant_id, le desc);

create or replace function prive.echanges_auteur()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.le > now() + interval '1 day' then
    raise exception 'La date de l''échange ne peut pas être dans le futur.';
  end if;
  new.par := coalesce(public.email_connecte(), 'claude');
  new.cree_le := now();
  new.texte := nullif(btrim(coalesce(new.texte, '')), '');
  return new;
end;
$$;
revoke execute on function prive.echanges_auteur() from public, anon, authenticated;
create trigger echanges_auteur before insert on public.echanges for each row execute function prive.echanges_auteur();
create trigger echanges_journal after insert or delete on public.echanges for each row execute function public.journaliser();

alter table public.echanges enable row level security;
-- Lecture : toute l'équipe exposants ; ajout : l'équipe qui peut modifier cet exposant ;
-- suppression : son auteur (s'il peut toujours modifier l'exposant) ou l'admin complet. Jamais de modification.
create policy echanges_lecture on public.echanges for select to authenticated using (public.est_admin());
create policy echanges_ajout on public.echanges for insert to authenticated with check (public.peut_modifier_exposant(exposant_id));
create policy echanges_suppr on public.echanges for delete to authenticated
  using (public.est_admin_complet() or (public.peut_modifier_exposant(exposant_id) and par = public.email_connecte()));
grant select, insert, delete on public.echanges to authenticated;
grant all on public.echanges to service_role;

-- ===========================================================================
-- 2. Relances : question sur un champ précis, annulation par l'auteur dans l'heure
-- ===========================================================================
alter table public.relances
  add column champ text check (champ ~ '^[a-z0-9_:.-]{1,80}$');
alter table public.relances
  add constraint relances_champ_avec_message check (champ is null or message is not null);

create policy relances_annuler_auteur on public.relances for delete to authenticated
  using (public.peut_modifier_exposant(exposant_id) and par = public.email_connecte() and le > now() - interval '1 hour');

-- La fiche de l'espace : identique à dossier_sans_envoi, plus le champ visé par chaque demande de FLORE
create or replace function prive.fiche_json(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  e public.exposants;
  p public.parametres;
  v_jour date := (now() at time zone 'Europe/Paris')::date;
begin
  -- Défense en profondeur : seulement l'exposant lui-même ou l'équipe
  if not (public.est_admin() or droits.peut('exposants', 'lecture', p_id::text) or public.mon_exposant_id() is not distinct from p_id) then
    return null;
  end if;
  select * into e from public.exposants where id = p_id;
  if not found then
    return null;
  end if;
  select * into p from public.parametres where id;

  return jsonb_build_object(
    'exposant',
      to_jsonb(e) - 'etape' - 'couleur_conformite' - 'couleur_forcee' - 'membre_comite' - 'note_interne' - 'message_flore_par'
        - 'statut_dossier' - 'dossier_envoye_le' - 'dossier_valide_le' - 'dossier_valide_par'
        - 'fiche_site_par' - 'fiche_publique' - 'fiche_publique_par',
    'place_confirmee', e.facture_ticket = 'payee',
    'options_figees', v_jour > p.date_options_figees,
    'fiche_figee', v_jour > p.date_fiche_figee,
    'verrouille', v_jour > p.date_fiche_figee,
    'maintenant', now(),
    'publication', jsonb_build_object(
      'active', e.fiche_site_active,
      'le', e.fiche_publique_le,
      'modifiee', e.fiche_site_active and e.fiche_publique is not null and prive.contenu_public(p_id) is distinct from e.fiche_publique),
    'parametres', jsonb_build_object(
      'date_paiement_emplacement', p.date_paiement_emplacement,
      'date_options_figees', p.date_options_figees,
      'date_fiche_figee', p.date_fiche_figee,
      'date_verrouillage', p.date_verrouillage,
      'prix_ticket_ht', p.prix_ticket_ht,
      'tva', p.tva,
      'panneau_inclus', p.panneau_inclus,
      'texte_infos_pratiques', p.texte_infos_pratiques,
      'cgv_url', p.cgv_url,
      'annonce', p.annonce,
      'annonce_le', p.annonce_le,
      'edition', p.edition,
      'formulaire', p.formulaire),
    'catalogue', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'code', c.code, 'libelle', c.libelle, 'categorie', c.categorie,
               'prix_ht', c.prix_ht, 'unite', c.unite, 'quantite_max', c.quantite_max)
             order by c.ordre, c.code), '[]'::jsonb)
        from public.options_catalogue c
       where c.actif),
    'options', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'code', o.option_code, 'libelle', c.libelle, 'categorie', c.categorie, 'unite', c.unite,
               'quantite', o.quantite, 'prix_ht', coalesce(o.prix_ht_fige, c.prix_ht))
             order by c.ordre, c.code), '[]'::jsonb)
        from public.exposant_options o
        join public.options_catalogue c on c.code = o.option_code
       where o.exposant_id = p_id),
    'produits', (
      select coalesce(jsonb_agg(to_jsonb(x) - 'exposant_id' order by x.ordre, x.cree_le), '[]'::jsonb)
        from public.produits x where x.exposant_id = p_id),
    'documents', (
      select coalesce(jsonb_agg(to_jsonb(d) - 'exposant_id' order by d.cree_le), '[]'::jsonb)
        from public.documents d where d.exposant_id = p_id),
    'demandes', (
      select coalesce(jsonb_agg(to_jsonb(m) - 'exposant_id' - 'repondu_par' order by m.cree_le desc), '[]'::jsonb)
        from public.demandes m where m.exposant_id = p_id),
    'contenus', (
      select coalesce(jsonb_agg(jsonb_build_object('cle', t.cle, 'titre', t.titre, 'texte', t.texte, 'version', t.version, 'maj_le', t.maj_le)
             order by t.titre), '[]'::jsonb)
        from public.contenus t where t.statut = 'publie' and t.visible_exposant),
    'relances', (
      select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'section', r.section, 'champ', r.champ, 'message', r.message, 'le', r.le)
             order by r.le desc), '[]'::jsonb)
        from public.relances r where r.exposant_id = p_id and r.message is not null and r.traitee_le is null),
    'ressources', (
      select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'titre', x.titre, 'description', x.description, 'chemin', x.chemin, 'maj_le', x.maj_le)
             order by x.ordre, x.titre), '[]'::jsonb)
        from public.ressources x where x.visible_exposant)
  );
end;
$$;

-- ===========================================================================
-- 3. Avis e-mail : interrupteur, file d'attente, fonctions de l'Edge Function
-- ===========================================================================
alter table public.parametres
  add column notifications_actives boolean not null default false;

create table public.notifications (
  id           uuid primary key default gen_random_uuid(),
  exposant_id  uuid not null references public.exposants (id) on delete cascade,
  motif        text not null check (motif in ('reponse', 'demande_flore', 'message_flore')),
  cree_le      timestamptz not null default now(),
  envoye_le    timestamptz,
  tentatives   int not null default 0,
  erreur       text check (char_length(erreur) <= 500)
);
create index notifications_attente_idx on public.notifications (exposant_id) where envoye_le is null;

alter table public.notifications enable row level security;
-- L'équipe voit la file (état des avis) ; personne n'y écrit depuis l'API : seuls la base et service_role
create policy notifications_lecture on public.notifications for select to authenticated using (public.est_admin());
grant select on public.notifications to authenticated;
grant all on public.notifications to service_role;

-- Met un avis en file, seulement si les avis sont actifs, et un seul avis en attente par exposant
create or replace function prive.notifier(p_exposant_id uuid, p_motif text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not coalesce((select p.notifications_actives from public.parametres p where p.id), false) then
    return;
  end if;
  if exists (select 1 from public.notifications n where n.exposant_id = p_exposant_id and n.envoye_le is null) then
    return;
  end if;
  insert into public.notifications (exposant_id, motif) values (p_exposant_id, p_motif);
end;
$$;
revoke execute on function prive.notifier(uuid, text) from public, anon, authenticated;

create or replace function prive.notifier_reponse()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if nullif(btrim(coalesce(new.reponse, '')), '') is not null and new.reponse is distinct from old.reponse then
    perform prive.notifier(new.exposant_id, 'reponse');
  end if;
  return null;
end;
$$;
create or replace function prive.notifier_demande_flore()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.message is not null then
    perform prive.notifier(new.exposant_id, 'demande_flore');
  end if;
  return null;
end;
$$;
create or replace function prive.notifier_message_flore()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if nullif(btrim(coalesce(new.message_flore, '')), '') is not null and new.message_flore is distinct from old.message_flore then
    perform prive.notifier(new.id, 'message_flore');
  end if;
  return null;
end;
$$;
revoke execute on function prive.notifier_reponse(), prive.notifier_demande_flore(), prive.notifier_message_flore() from public, anon, authenticated;
create trigger demandes_notifier after update of reponse on public.demandes for each row execute function prive.notifier_reponse();
create trigger relances_notifier after insert on public.relances for each row execute function prive.notifier_demande_flore();
create trigger exposants_notifier after update of message_flore on public.exposants for each row execute function prive.notifier_message_flore();

-- Pour l'Edge Function (service_role seulement) : un avis par exposant à l'accès ouvert, pas plus d'un toutes les 30 minutes.
-- Rien n'est renvoyé tant que les avis sont désactivés.
create or replace function public.notifications_a_envoyer()
returns table (exposant_id uuid, emails text[], ids uuid[])
language sql
stable
security definer
set search_path = ''
as $$
  select n.exposant_id, e.emails_acces, array_agg(n.id order by n.cree_le)
    from public.notifications n
    join public.exposants e on e.id = n.exposant_id
   where n.envoye_le is null
     and n.tentatives < 5
     and e.acces_ouvert
     and coalesce(array_length(e.emails_acces, 1), 0) > 0
     and coalesce((select p.notifications_actives from public.parametres p where p.id), false)
     and not exists (select 1 from public.notifications x
                      where x.exposant_id = n.exposant_id and x.envoye_le > now() - interval '30 minutes')
   group by n.exposant_id, e.emails_acces
   limit 50
$$;

create or replace function public.notifications_marquer(p_ids uuid[], p_erreur text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_erreur is null then
    update public.notifications set envoye_le = now(), erreur = null where id = any (p_ids);
  else
    update public.notifications set tentatives = tentatives + 1, erreur = left(p_erreur, 500) where id = any (p_ids);
  end if;
end;
$$;
revoke execute on function public.notifications_a_envoyer(), public.notifications_marquer(uuid[], text) from public, anon, authenticated;
grant execute on function public.notifications_a_envoyer(), public.notifications_marquer(uuid[], text) to service_role;

-- ===========================================================================
-- 4. BP 2027 : L10 « déjà » = places payées × prix de l'emplacement
-- ===========================================================================
create or replace function prive.bp_emplacements_payes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v numeric := (select count(*) from public.exposants e where e.facture_ticket = 'payee')
             * coalesce((select p.prix_ticket_ht from public.parametres p where p.id), 99);
begin
  update public.budget_lignes set deja = v where code = 'L10' and deja is distinct from v;
  return null;
end;
$$;
revoke execute on function prive.bp_emplacements_payes() from public, anon, authenticated;
create trigger exposants_bp_l10 after insert or delete or update of facture_ticket on public.exposants
  for each statement execute function prive.bp_emplacements_payes();
create trigger parametres_bp_l10 after update of prix_ticket_ht on public.parametres
  for each statement execute function prive.bp_emplacements_payes();

-- Mise à jour immédiate de L10 (sans effet si la ligne n'existe pas)
update public.budget_lignes
   set deja = (select count(*) from public.exposants e where e.facture_ticket = 'payee')
            * coalesce((select p.prix_ticket_ht from public.parametres p where p.id), 99)
 where code = 'L10';
