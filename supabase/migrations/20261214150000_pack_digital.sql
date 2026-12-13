-- FLORE 2027 · Pack Partenaire Digital à 1 000 € HT, automatisé (demande de Morgan du 13/12/2026 : « l'offre vitrine de
-- 1 000 euros facile à payer et à livrer »). Pour les marques absentes du festival : 1 post d'annonce dédié, 1 story
-- dédiée tous les 2 mois avec lien, la story à la une des partenaires, la page Partenaires avec lien, un jeu concours
-- de 2 invitations. Ni espace, ni affiche, ni plans.
--
--   partenaires_digital             la demande venue de la page /partenaires/ du site (marque, catégorie, facturation,
--                                   contact) et son avancement : nouvelle, acceptée, payée, refusée
--   partenaire_digital_demander()   exécutable par anon seulement quand Morgan ouvre l'offre (parametres.pack_digital_ouvert)
--   partenaire_digital_agir()       rubrique partenaires en écriture :
--     schar     Schär prévenu par écrit aujourd'hui (contrat Schär : une marque qui vend des aliments sans gluten sous son
--               nom peut être Digital après avoir prévenu Schär, 10 jours ouvrés) ;
--     accepter  crée le partenaire (palier digital, statut proposition, sans montant : le BP ne bouge pas encore).
--               Refusé pour une marque alimentaire sans gluten tant que Schär n'a pas été prévenu depuis 14 jours ;
--     lien      le lien de paiement de la facture Pennylane (créée dans Pennylane, jamais ici) ;
--     payee     le partenaire passe signé à 1 000 € HT (le BP suit par partenaires_vers_budget) et ses livrables sont
--               créés, datés jusqu'au festival ;
--     refuser, rouvrir.
-- Aucun e-mail n'est envoyé. Aucune donnée ici (dépôt public).

alter table public.parametres add column pack_digital_ouvert boolean not null default false;
comment on column public.parametres.pack_digital_ouvert is
  'Offre Partenaire Digital en ligne (partenaire_digital_demander) : faux par défaut. Vrai : anon reçoit le droit d''appeler la fonction.';

create or replace function droits.digital_categories_liste()
returns text[] language sql immutable set search_path = ''
as $$ select array['alimentaire_sg', 'alimentaire', 'boisson', 'sante', 'cosmetique', 'service', 'autre']::text[] $$;

create table public.partenaires_digital (
  id                uuid primary key default gen_random_uuid(),
  statut            text not null default 'nouvelle' check (statut in ('nouvelle', 'acceptee', 'payee', 'refusee')),
  statut_le         timestamptz,
  statut_par        text check (char_length(statut_par) <= 200),
  marque            text not null check (char_length(btrim(marque)) between 1 and 120 and marque !~ '[<>]'),
  site              text check (site ~ '^https://[^\s<>"]+$' and char_length(site) <= 300),
  instagram         text check (char_length(instagram) <= 120 and instagram !~ '[<>\s]'),
  categorie         text not null check (categorie = any (droits.digital_categories_liste())),
  raison_sociale    text not null check (char_length(btrim(raison_sociale)) between 1 and 160 and raison_sociale !~ '[<>]'),
  siret             text check (siret ~ '^[0-9]{14}$'),
  tva_intra         text check (tva_intra ~ '^[A-Z]{2}[0-9A-Z]{2,13}$'),
  adresse           text not null check (char_length(btrim(adresse)) between 5 and 300 and adresse !~ '[<>]'),
  prenom            text not null check (char_length(btrim(prenom)) between 1 and 80),
  nom               text not null check (char_length(btrim(nom)) between 1 and 80),
  fonction          text check (char_length(fonction) <= 120 and fonction !~ '[<>]'),
  email             text not null check (char_length(email) <= 300),
  telephone         text check (char_length(telephone) <= 30),
  message           text check (char_length(message) <= 1500 and message !~ '[<>]'),
  partenaire_id     uuid references public.partenaires (id) on delete set null,
  schar_prevenu_le  date,
  lien_paiement     text check (lien_paiement ~ '^https://[^\s<>"]+$' and char_length(lien_paiement) <= 500),
  paye_le           date,
  notes             text check (char_length(notes) <= 4000),
  consentement_le   timestamptz,
  source            text not null default 'site' check (source in ('site', 'qg')),
  cree_le           timestamptz not null default now(),
  maj_le            timestamptz not null default now(),
  maj_par           text
);
create index partenaires_digital_tri on public.partenaires_digital (statut, cree_le desc);

-- Tout ce qui fait avancer la demande passe par partenaire_digital_agir ; l'écran ne modifie que les notes
create or replace function droits.partenaires_digital_controler()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if coalesce(current_setting('flore.digital_site', true), '') <> 'oui' then new.source := 'qg'; new.consentement_le := null; end if;
    new.statut := 'nouvelle'; new.statut_le := null; new.statut_par := null; new.partenaire_id := null;
    new.schar_prevenu_le := null; new.lien_paiement := null; new.paye_le := null; new.cree_le := now();
  elsif coalesce(current_setting('flore.digital_agir', true), '') <> 'oui' then
    if (new.statut, new.statut_le, new.statut_par, new.partenaire_id, new.schar_prevenu_le, new.lien_paiement, new.paye_le)
       is distinct from (old.statut, old.statut_le, old.statut_par, old.partenaire_id, old.schar_prevenu_le, old.lien_paiement, old.paye_le) then
      raise exception 'Cette étape se fait par les boutons de la demande.' using errcode = '42501';
    end if;
    new.source := old.source; new.consentement_le := old.consentement_le; new.cree_le := old.cree_le;
  end if;
  new.email := lower(btrim(new.email));
  new.maj_le := now();
  new.maj_par := coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude');
  return new;
end;
$$;
create trigger partenaires_digital_a_controler before insert or update on public.partenaires_digital
  for each row execute function droits.partenaires_digital_controler();

alter table public.partenaires_digital enable row level security;
create policy partenaires_digital_lecture on public.partenaires_digital for select to authenticated
  using ((select public.peut('partenaires', 'lecture')) or (select public.est_admin_complet()));
create policy partenaires_digital_modif on public.partenaires_digital for update to authenticated
  using ((select public.peut('partenaires', 'ecriture')) or (select public.est_admin_complet()))
  with check ((select public.peut('partenaires', 'ecriture')) or (select public.est_admin_complet()));
create policy partenaires_digital_suppr on public.partenaires_digital for delete to authenticated
  using ((select public.est_admin_complet()));
revoke all on public.partenaires_digital from public, anon, authenticated;
grant select, delete on public.partenaires_digital to authenticated;
grant update (notes) on public.partenaires_digital to authenticated;
grant all on public.partenaires_digital to service_role;

create or replace function droits.digital_interrupteur()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.pack_digital_ouvert then
    grant execute on function public.partenaire_digital_demander(text, text, text, text, text, text, text, text, text, text, text, text, text, text, boolean, text) to anon;
  else
    revoke execute on function public.partenaire_digital_demander(text, text, text, text, text, text, text, text, text, text, text, text, text, text, boolean, text) from anon;
  end if;
  return null;
end;
$$;

-- Demande publique
create or replace function public.partenaire_digital_demander(
  p_marque text, p_site text, p_instagram text, p_categorie text, p_raison_sociale text, p_siret text, p_tva_intra text,
  p_adresse text, p_prenom text, p_nom text, p_fonction text, p_email text, p_telephone text, p_message text,
  p_consentement boolean, p_piege text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_merci constant jsonb := jsonb_build_object('ok', true, 'message', 'Merci, votre demande est bien enregistrée.');
  v_email text := prive.email_normalise(left(coalesce(p_email, ''), 300));
  v_site  text := nullif(btrim(coalesce(p_site, '')), '');
  v_insta text := nullif(regexp_replace(btrim(coalesce(p_instagram, '')), '^@+', ''), '');
  v_siret text := nullif(regexp_replace(coalesce(p_siret, ''), '\s', '', 'g'), '');
  v_tva   text := nullif(upper(regexp_replace(coalesce(p_tva_intra, ''), '\s', '', 'g')), '');
  v_tel   text := nullif(btrim(coalesce(p_telephone, '')), '');
  v_msg   text := nullif(btrim(coalesce(p_message, '')), '');
  v_ctrl  constant text := '[<>\x01-\x08\x0b\x0c\x0e-\x1f\x7f​-‏‪-‮⁦-⁩﻿]';
begin
  if not coalesce((select p.pack_digital_ouvert from public.parametres p limit 1), false) then
    raise exception 'L''offre Partenaire Digital ouvrira bientôt.';
  end if;
  if nullif(btrim(coalesce(p_piege, '')), '') is not null then return v_merci; end if;
  if char_length(btrim(coalesce(p_marque, ''))) not between 1 and 120 or p_marque ~ v_ctrl then raise exception 'Indiquez votre marque.' using errcode = '22023'; end if;
  if v_site is not null then
    if v_site !~* '^https?://' then v_site := 'https://' || v_site; end if;
    v_site := regexp_replace(v_site, '^http://', 'https://', 'i');
    if v_site !~ '^https://[^\s<>"]+\.[^\s<>"]+$' or char_length(v_site) > 300 then raise exception 'Vérifiez l''adresse de votre site.' using errcode = '22023'; end if;
  end if;
  if v_insta is not null and (char_length(v_insta) > 120 or v_insta ~ '[<>\s]') then raise exception 'Vérifiez votre compte Instagram.' using errcode = '22023'; end if;
  if p_categorie is null or not (p_categorie = any (droits.digital_categories_liste())) then raise exception 'Choisissez la catégorie de vos produits.' using errcode = '22023'; end if;
  if char_length(btrim(coalesce(p_raison_sociale, ''))) not between 1 and 160 or p_raison_sociale ~ v_ctrl then raise exception 'Indiquez votre raison sociale.' using errcode = '22023'; end if;
  if v_siret is not null and v_siret !~ '^[0-9]{14}$' then raise exception 'Le SIRET compte 14 chiffres.' using errcode = '22023'; end if;
  if v_tva is not null and v_tva !~ '^[A-Z]{2}[0-9A-Z]{2,13}$' then raise exception 'Vérifiez votre numéro de TVA intracommunautaire.' using errcode = '22023'; end if;
  if char_length(btrim(coalesce(p_adresse, ''))) not between 5 and 300 or p_adresse ~ v_ctrl then raise exception 'Indiquez votre adresse de facturation.' using errcode = '22023'; end if;
  if char_length(btrim(coalesce(p_prenom, ''))) not between 1 and 80 or p_prenom ~ v_ctrl or p_prenom ~ '[0-9@]' then raise exception 'Vérifiez votre prénom.' using errcode = '22023'; end if;
  if char_length(btrim(coalesce(p_nom, ''))) not between 1 and 80 or p_nom ~ v_ctrl or p_nom ~ '[0-9@]' then raise exception 'Vérifiez votre nom.' using errcode = '22023'; end if;
  if char_length(p_fonction) > 120 or p_fonction ~ v_ctrl then raise exception 'Vérifiez votre fonction.' using errcode = '22023'; end if;
  if v_email is null then raise exception 'Indiquez une adresse e-mail valide.' using errcode = '22023'; end if;
  if v_tel is not null and (v_tel !~ '^[0-9 +().-]{9,30}$' or char_length(regexp_replace(v_tel, '[^0-9]', '', 'g')) < 9) then
    raise exception 'Indiquez un numéro de téléphone valide.' using errcode = '22023';
  end if;
  if char_length(v_msg) > 1500 or v_msg ~ '[<>]' then raise exception 'Votre message : 1 500 caractères au plus, sans < ni >.' using errcode = '22023'; end if;
  if p_consentement is not true then raise exception 'Votre accord est nécessaire pour enregistrer votre demande.' using errcode = '22023'; end if;
  if (select count(*) from public.partenaires_digital x where x.source = 'site') >= 500 then return v_merci; end if;

  perform set_config('flore.qui', 'offre digitale du site', true);
  perform set_config('flore.digital_site', 'oui', true);
  insert into public.partenaires_digital (marque, site, instagram, categorie, raison_sociale, siret, tva_intra, adresse, prenom, nom,
                                          fonction, email, telephone, message, consentement_le, source)
  values (btrim(p_marque), v_site, v_insta, p_categorie, btrim(p_raison_sociale), v_siret, v_tva, btrim(p_adresse), btrim(p_prenom),
          btrim(p_nom), nullif(btrim(coalesce(p_fonction, '')), ''), v_email, v_tel, v_msg, now(), 'site');
  perform set_config('flore.digital_site', '', true);
  return v_merci;
end;
$$;

-- Faire avancer une demande
create or replace function public.partenaire_digital_agir(p_id uuid, p_action text, p_lien text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui  text;
  v_d    public.partenaires_digital;
  v_p    uuid;
  v_slug text;
  v_base text;
  v_n    int := 0;
  v_m    date;
  v_liv  int := 0;
begin
  if not (public.peut('partenaires', 'ecriture') or public.est_admin_complet()) then
    raise exception 'Accès refusé.' using errcode = '42501';
  end if;
  select * into v_d from public.partenaires_digital where id = p_id for update;
  if not found then raise exception 'Demande introuvable.'; end if;
  v_qui := coalesce(public.email_connecte(), 'claude');
  perform set_config('flore.qui', v_qui, true);
  perform set_config('flore.digital_agir', 'oui', true);
  v_p := v_d.partenaire_id;

  if p_action = 'schar' then
    update public.partenaires_digital set schar_prevenu_le = current_date where id = p_id;

  elsif p_action = 'accepter' then
    if v_d.statut not in ('nouvelle', 'refusee') then raise exception 'Demande déjà acceptée.' using errcode = '22023'; end if;
    if v_d.categorie = 'alimentaire_sg' and (v_d.schar_prevenu_le is null or v_d.schar_prevenu_le > current_date - 14) then
      raise exception 'Marque d''aliments sans gluten : prévenez Schär par écrit et attendez 10 jours ouvrés avant d''accepter (contrat Schär).' using errcode = '23514';
    end if;
    if v_p is null then
      v_base := left(trim(both '-' from regexp_replace(lower(translate(v_d.marque, 'àâäáãåçéèêëíìîïñóòôöõúùûüýÿœæÀÂÄÁÃÅÇÉÈÊËÍÌÎÏÑÓÒÔÖÕÚÙÛÜÝŒÆ',
                                                                         'aaaaaaceeeeiiiinooooouuuuyyoaAAAAAACEEEEIIIINOOOOOUUUUYOA')), '[^a-z0-9]+', '-', 'g')), 50);
      if v_base = '' then v_base := 'partenaire'; end if;
      v_slug := v_base;
      while exists (select 1 from public.partenaires where slug = v_slug) loop v_n := v_n + 1; v_slug := v_base || '-' || v_n; end loop;
      insert into public.partenaires (slug, nom, palier, formule, statut, contact_nom, contact_email, annonce_publique, note, donnees)
      values (v_slug, left(v_d.marque, 160), 'digital', 'Partenaire Digital', 'proposition', left(v_d.prenom || ' ' || v_d.nom, 160), v_d.email, false,
              'Demande du site (offre Partenaire Digital).',
              jsonb_build_object('demande_digital', v_d.id, 'site', v_d.site, 'instagram', v_d.instagram, 'categorie', v_d.categorie))
      returning id into v_p;
    else
      update public.partenaires set statut = 'proposition' where id = v_p and statut in ('decline', 'annule');
    end if;
    update public.partenaires_digital set statut = 'acceptee', statut_le = now(), statut_par = v_qui, partenaire_id = v_p where id = p_id;

  elsif p_action = 'lien' then
    if v_d.statut <> 'acceptee' then raise exception 'Acceptez la demande avant d''ajouter le lien de paiement.' using errcode = '22023'; end if;
    if p_lien is null or btrim(p_lien) !~ '^https://[^\s<>"]+$' or char_length(btrim(p_lien)) > 500 then
      raise exception 'Collez le lien de paiement de la facture Pennylane (il commence par https://).' using errcode = '22023';
    end if;
    update public.partenaires_digital set lien_paiement = btrim(p_lien) where id = p_id;

  elsif p_action = 'payee' then
    if v_d.statut <> 'acceptee' or v_p is null then raise exception 'Acceptez la demande d''abord.' using errcode = '22023'; end if;
    update public.partenaires set statut = 'signe', signe_le = current_date, montant_ht = 1000, palier = 'digital', formule = 'Partenaire Digital'
     where id = v_p;
    -- Les livrables du pack, datés jusqu'au festival (17 avril 2027)
    if not exists (select 1 from public.livrables where partenaire_id = v_p and code like 'digital-%') then
      insert into public.livrables (partenaire_id, code, libelle, categorie, echeance, ordre) values
        (v_p, 'digital-page', 'Logo et lien sur la page Partenaires du site', 'Site', current_date + 7, 1),
        (v_p, 'digital-post', 'Post d''annonce dédié sur Instagram', 'Instagram', current_date + 14, 2),
        (v_p, 'digital-une', 'Ajout à la story à la une des partenaires', 'Instagram', current_date + 14, 3),
        (v_p, 'digital-jeu', 'Jeu concours : 2 invitations à faire gagner', 'Instagram', least(date '2027-03-31', current_date + 60), 4);
      v_liv := 4;
      v_m := (date_trunc('month', current_date) + interval '1 month')::date;
      while v_m <= date '2027-04-01' loop
        insert into public.livrables (partenaire_id, code, libelle, categorie, mois, echeance, ordre)
        values (v_p, 'digital-story-' || to_char(v_m, 'YYYY-MM'), 'Story dédiée avec lien', 'Instagram', to_char(v_m, 'YYYY-MM'),
                (v_m + interval '14 days')::date, 10 + v_liv);
        v_liv := v_liv + 1;
        v_m := (v_m + interval '2 months')::date;
      end loop;
    end if;
    -- Sa ligne de recette au BP (Recette · Partenaires), une par marque ; le montant suit ensuite partenaires_vers_budget
    select slug into v_slug from public.partenaires where id = v_p;
    if not exists (select 1 from public.budget_lignes where source = 'partenaires' and donnees ->> 'partenaire' = v_slug) then
      v_n := 1;
      while exists (select 1 from public.budget_lignes where code = 'PD' || v_n) loop v_n := v_n + 1; end loop;
      insert into public.budget_lignes (code, bloc, categorie, poste, pu_ht, tva, q_objectif, source, donnees, ordre)
      values ('PD' || v_n, 'Recette', 'Partenaires',
              left(v_d.marque || ', Partenaire Digital (payé le ' || to_char(current_date, 'DD/MM/YYYY') || ')', 400), 1000, 0.2, 1, 'partenaires',
              jsonb_build_object('partenaire', v_slug, 'nom', left(v_d.marque, 160) || ' · Partenaire Digital (payé)', 'formule', '', 'adulte', 0, 'tva_2026', 0),
              coalesce((select max(ordre) from public.budget_lignes where bloc = 'Recette' and categorie = 'Partenaires'), 20) + 1);
    end if;
    update public.partenaires_digital set statut = 'payee', statut_le = now(), statut_par = v_qui, paye_le = current_date where id = p_id;

  elsif p_action = 'refuser' then
    if v_d.statut = 'payee' then raise exception 'Une demande payée ne se refuse pas ici.' using errcode = '22023'; end if;
    if v_p is not null then update public.partenaires set statut = 'decline' where id = v_p and statut <> 'signe'; end if;
    update public.partenaires_digital set statut = 'refusee', statut_le = now(), statut_par = v_qui where id = p_id;

  elsif p_action = 'rouvrir' then
    if v_d.statut <> 'refusee' then raise exception 'Seule une demande refusée se rouvre.' using errcode = '22023'; end if;
    update public.partenaires_digital set statut = 'nouvelle', statut_le = now(), statut_par = v_qui where id = p_id;
  else
    raise exception 'Action inconnue.' using errcode = '22023';
  end if;
  perform set_config('flore.digital_agir', '', true);
  select * into v_d from public.partenaires_digital where id = p_id;
  return jsonb_build_object('id', v_d.id, 'statut', v_d.statut, 'partenaire_id', v_d.partenaire_id, 'schar_prevenu_le', v_d.schar_prevenu_le,
                            'lien_paiement', v_d.lien_paiement, 'paye_le', v_d.paye_le, 'livrables_crees', v_liv);
end;
$$;

create trigger parametres_digital_interrupteur after update of pack_digital_ouvert on public.parametres
  for each row when (old.pack_digital_ouvert is distinct from new.pack_digital_ouvert)
  execute function droits.digital_interrupteur();

revoke execute on function droits.digital_categories_liste(), droits.partenaires_digital_controler(), droits.digital_interrupteur(),
  public.partenaire_digital_demander(text, text, text, text, text, text, text, text, text, text, text, text, text, text, boolean, text),
  public.partenaire_digital_agir(uuid, text, text)
  from public, anon;
revoke execute on function droits.digital_interrupteur() from authenticated;
grant execute on function droits.digital_categories_liste(), droits.partenaires_digital_controler() to authenticated;
grant execute on function
  public.partenaire_digital_demander(text, text, text, text, text, text, text, text, text, text, text, text, text, text, boolean, text),
  public.partenaire_digital_agir(uuid, text, text)
  to authenticated;
