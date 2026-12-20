-- FLORE 2027 · Pack Digital : l'espace de la marque s'ouvre avant l'accord commercial (décision de Morgan du 20/12/2026 :
-- « ils peuvent dans tous les cas créer un compte, et nous on gère l'acceptation ou le refus. Avoir un compte ne veut pas dire
-- avoir l'acceptation du deal. Pas de lien de paiement tant qu'on n'a pas accepté. »)
--   1. partenaires_digital.espace_ouvert_le : date à laquelle l'espace de la marque a été ouvert (avant ou après l'accord).
--      Le Dashboard s'en sert aussi pour savoir que cette migration est appliquée.
--   2. partenaire_digital_agir, nouvelle action « espace » (administrateur complet seulement, comme toute ouverture d'espace
--      partenaire) : sur une demande nouvelle, acceptée ou payée, crée la fiche partenaire au statut prospect (une piste) si la
--      demande n'en a pas encore, la relie à la demande, puis donne l'accès par espace_acces_donner (même circuit que Demandes
--      d'accès : une ligne « manuel », mêmes plafonds). Jamais de reprise d'une autre fiche (relecture sécurité du 20/12 : une
--      adresse de contact modifiable ne doit pas rattacher une demande publique à la fiche d'une autre marque) ; une adresse qui
--      ouvre déjà l'espace d'un autre partenaire est refusée par partenaires_acces_controler, tout est annulé. Le statut de la
--      demande ne change pas : rien n'est accepté. Aucun e-mail, aucun code (le code part seulement au clic dans le Dashboard).
--      « accepter » fait passer une fiche prospect à proposition ; « rouvrir » remet une fiche déclinée en prospect ;
--      « refuser » efface le lien de paiement et ne ferme pas l'espace (on ne ferme jamais une piste : Retirer l'accès reste dans
--      Demandes d'accès). Le reste de la fonction est recopié à l'identique de 20261215130000_partenaire_espace.
--   3. Le lien de paiement reste réservé aux demandes acceptées (action « lien »), comme l'acceptation des conditions du pack
--      (partenaire_digital_conditions) ; partenaire_espace_lire ne renvoie le lien que pour une demande acceptée, et le montant
--      que pour une fiche signée. La marque d'une demande nouvelle voit sa fiche, sa facturation (partenaire_facturation) et les
--      échanges, jamais de paiement.
--   4. partenaires_digital_controler protège aussi espace_ouvert_le (seule partenaire_digital_agir l'écrit), recopiée sinon à
--      l'identique de 20261214150000_pack_digital.
--   5. Fiche de la marque : partenaire_fiche(p_fiche), pour l'adresse connectée d'un partenaire à l'accès ouvert
--      (droits.mon_partenaire_id(), comme les autres partenaire_*). Champs connus seulement, texte court sans < ni >,
--      rangés dans partenaires.donnees.fiche_marque ; partenaire_espace_lire() en renvoie les seuls champs connus (clé « fiche »),
--      le reste de la fonction est recopié à l'identique de 20261215130000_partenaire_espace.
-- Aucune donnée ici (dépôt public).

alter table public.partenaires_digital add column espace_ouvert_le timestamptz;
comment on column public.partenaires_digital.espace_ouvert_le is
  'Date d''ouverture de l''espace partenaire de la marque (partenaire_digital_agir, action espace). Ouvrir l''espace n''accepte pas la demande.';

-- Tout ce qui fait avancer la demande passe par partenaire_digital_agir (espace_ouvert_le compris) ; l'écran ne modifie que les notes
-- et la facturation. Recopiée de 20261214150000_pack_digital, plus espace_ouvert_le.
create or replace function droits.partenaires_digital_controler()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if coalesce(current_setting('flore.digital_site', true), '') <> 'oui' then new.source := 'qg'; new.consentement_le := null; end if;
    new.statut := 'nouvelle'; new.statut_le := null; new.statut_par := null; new.partenaire_id := null;
    new.schar_prevenu_le := null; new.lien_paiement := null; new.paye_le := null; new.espace_ouvert_le := null; new.cree_le := now();
  elsif coalesce(current_setting('flore.digital_agir', true), '') <> 'oui' then
    if (new.statut, new.statut_le, new.statut_par, new.partenaire_id, new.schar_prevenu_le, new.lien_paiement, new.paye_le, new.espace_ouvert_le)
       is distinct from (old.statut, old.statut_le, old.statut_par, old.partenaire_id, old.schar_prevenu_le, old.lien_paiement, old.paye_le, old.espace_ouvert_le) then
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
  v_deja boolean := false;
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

  elsif p_action = 'espace' then
    -- Ouvrir l'espace n'est pas accepter (20/12/2026) : la fiche devient une piste, la marque se connecte et remplit sa fiche
    if not public.est_admin_complet() then
      raise exception 'Seul l''administrateur ouvre l''espace d''un partenaire.' using errcode = '42501';
    end if;
    if v_d.statut not in ('nouvelle', 'acceptee', 'payee') then
      raise exception 'Demande refusée : rouvrez-la avant d''ouvrir l''espace.' using errcode = '22023';
    end if;
    -- Seule la fiche de cette demande sert : jamais de reprise d'une autre fiche par son adresse (relecture sécurité du 20/12)
    if v_p is null then
      v_base := left(trim(both '-' from regexp_replace(lower(translate(v_d.marque, 'àâäáãåçéèêëíìîïñóòôöõúùûüýÿœæÀÂÄÁÃÅÇÉÈÊËÍÌÎÏÑÓÒÔÖÕÚÙÛÜÝŒÆ',
                                                                         'aaaaaaceeeeiiiinooooouuuuyyoaAAAAAACEEEEIIIINOOOOOUUUUYOA')), '[^a-z0-9]+', '-', 'g')), 50);
      if v_base = '' then v_base := 'partenaire'; end if;
      v_slug := v_base;
      while exists (select 1 from public.partenaires where slug = v_slug) loop v_n := v_n + 1; v_slug := v_base || '-' || v_n; end loop;
      insert into public.partenaires (slug, nom, palier, formule, statut, contact_nom, contact_email, annonce_publique, note, donnees)
      values (v_slug, left(v_d.marque, 160), 'digital', 'Partenaire Digital', 'prospect', left(v_d.prenom || ' ' || v_d.nom, 160), v_d.email, false,
              'Demande du site (offre Partenaire Digital). Espace ouvert avant l''accord : la demande reste à décider.',
              jsonb_build_object('demande_digital', v_d.id, 'site', v_d.site, 'instagram', v_d.instagram, 'categorie', v_d.categorie))
      returning id into v_p;
    end if;
    update public.partenaires_digital set partenaire_id = v_p where id = p_id and partenaire_id is distinct from v_p;
    select (x.acces_ouvert and v_d.email = any (x.emails_acces)) into v_deja from public.partenaires x where x.id = v_p;
    if not coalesce(v_deja, false) then
      perform public.espace_acces_donner('partenaire', v_d.email, v_d.prenom, v_d.nom, v_d.marque, v_p, null);
    end if;
    update public.partenaires_digital set espace_ouvert_le = coalesce(espace_ouvert_le, now()) where id = p_id;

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
      -- Une piste dont l'espace était ouvert avant l'accord (prospect) devient une proposition acceptée
      update public.partenaires set statut = 'proposition' where id = v_p and statut in ('prospect', 'decline', 'annule');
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
    update public.partenaires set statut = 'signe', signe_le = current_date, montant_ht = 1000, palier = 'digital', formule = 'Partenaire Digital',
                                   invitations_quota = coalesce(invitations_quota, 2)  -- les 2 invitations du jeu concours du pack (15/12/2026)
     where id = v_p;
    -- Les livrables du pack, datés jusqu'au festival (17 avril 2027)
    if not exists (select 1 from public.livrables where partenaire_id = v_p and code like 'digital-%') then
      insert into public.livrables (partenaire_id, code, libelle, categorie, echeance, ordre) values
        (v_p, 'digital-page', 'Logo et lien sur la page Partenaires du site', 'Site', current_date + 7, 1),
        (v_p, 'digital-post', 'Post d''annonce dédié sur Instagram', 'Instagram', current_date + 14, 2),
        (v_p, 'digital-une', 'Ajout à la story à la une des partenaires', 'Instagram', current_date + 14, 3),
        (v_p, 'digital-jeu', 'Jeu concours : 2 invitations à faire gagner', 'Instagram', least(date '2027-03-31', current_date + 60), 4);
      -- Bilan chiffré après le festival et mention « Partenaire Digital FLORE 2027 » (offre enrichie le 13/12/2026)
      insert into public.livrables (partenaire_id, code, libelle, categorie, echeance, ordre) values
        (v_p, 'digital-mention', 'Envoyer le visuel « Partenaire Digital FLORE 2027 » à utiliser dans sa communication', 'Marque', current_date + 7, 5),
        (v_p, 'digital-bilan', 'Bilan chiffré après le festival : vues et portée des publications', 'Bilan', date '2027-05-15', 30);
      v_liv := 6;
      -- 3 stories dédiées, réparties entre le paiement et le festival (quelle que soit la date de signature)
      for v_n in 1..3 loop
        v_m := least(date '2027-04-15', current_date + greatest(9, (date '2027-04-10' - current_date)) * v_n / 3);
        insert into public.livrables (partenaire_id, code, libelle, categorie, mois, echeance, ordre)
        values (v_p, 'digital-story-' || v_n, 'Story dédiée avec lien (' || v_n || ' sur 3)', 'Instagram', to_char(v_m, 'YYYY-MM'), v_m, 10 + v_n);
      end loop;
      v_liv := 9;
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
    -- Le lien de paiement d'un accord refusé disparaît (20/12/2026) : rouvrir puis accepter demande un nouveau lien
    update public.partenaires_digital set statut = 'refusee', statut_le = now(), statut_par = v_qui, lien_paiement = null where id = p_id;

  elsif p_action = 'rouvrir' then
    if v_d.statut <> 'refusee' then raise exception 'Seule une demande refusée se rouvre.' using errcode = '22023'; end if;
    -- La fiche redevient une piste (20/12/2026)
    if v_p is not null then update public.partenaires set statut = 'prospect' where id = v_p and statut = 'decline'; end if;
    update public.partenaires_digital set statut = 'nouvelle', statut_le = now(), statut_par = v_qui where id = p_id;
  else
    raise exception 'Action inconnue.' using errcode = '22023';
  end if;
  perform set_config('flore.digital_agir', '', true);
  select * into v_d from public.partenaires_digital where id = p_id;
  return jsonb_build_object('id', v_d.id, 'statut', v_d.statut, 'partenaire_id', v_d.partenaire_id, 'schar_prevenu_le', v_d.schar_prevenu_le,
                            'lien_paiement', v_d.lien_paiement, 'paye_le', v_d.paye_le, 'livrables_crees', v_liv,
                            'espace_ouvert_le', v_d.espace_ouvert_le);
end;
$$;

revoke execute on function public.partenaire_digital_agir(uuid, text, text) from public, anon;
grant execute on function public.partenaire_digital_agir(uuid, text, text) to authenticated;

-- La fiche de la marque, remplie dans son espace : une base de données des marques qui se présentent
create or replace function public.partenaire_fiche(p_fiche jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id     uuid := droits.mon_partenaire_id();
  v_ctrl   constant text := '[<>\x01-\x08\x0b\x0c\x0e-\x1f\x7f​-‏‪-‮⁦-⁩﻿]';
  v_champs constant text[] := array['activite', 'pays', 'creation', 'distribution', 'labels', 'public', 'attentes', 'reseaux'];
  v_max    constant int[]  := array[1500, 80, 4, 800, 400, 400, 800, 400];
  v_noms   constant text[] := array['Votre activité', 'Pays', 'Année de création', 'Où trouver vos produits', 'Labels et certifications',
                                    'Votre public', 'Ce que vous attendez de FLORE', 'Autres réseaux'];
  v_out    jsonb := '{}'::jsonb;
  v_v      text;
  i        int;
begin
  if v_id is null then raise exception 'Accès refusé.' using errcode = '42501'; end if;
  if p_fiche is null or jsonb_typeof(p_fiche) <> 'object' then raise exception 'Fiche invalide.' using errcode = '22023'; end if;
  for i in 1..array_length(v_champs, 1) loop
    v_v := nullif(btrim(coalesce(p_fiche ->> v_champs[i], '')), '');
    continue when v_v is null;
    if char_length(v_v) > v_max[i] or v_v ~ v_ctrl then
      raise exception '% : % caractères au plus, sans < ni >.', v_noms[i], v_max[i] using errcode = '22023';
    end if;
    if v_champs[i] = 'creation' and (v_v !~ '^[0-9]{4}$' or v_v::int not between 1800 and extract(year from current_date)::int) then
      raise exception 'Année de création : quatre chiffres, par exemple 2008.' using errcode = '22023';
    end if;
    v_out := v_out || jsonb_build_object(v_champs[i], v_v);
  end loop;
  perform set_config('flore.qui', coalesce(public.email_connecte(), 'partenaire'), true);
  update public.partenaires
     set donnees = coalesce(donnees, '{}'::jsonb) || jsonb_build_object('fiche_marque', v_out || jsonb_build_object('maj_le', now()))
   where id = v_id;
  return jsonb_build_object('ok', true);
end;
$$;

revoke execute on function public.partenaire_fiche(jsonb) from public, anon;
grant execute on function public.partenaire_fiche(jsonb) to authenticated;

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
                                     'montant_ht', case when v_p.statut = 'signe' then v_p.montant_ht end, 'annonce_publique', v_p.annonce_publique, 'annonce_le', v_p.annonce_le,
                                     'invitations_quota', v_p.invitations_quota, 'couleur', v_p.couleur,
                                     'logo', case when v_p.donnees ->> 'logo' ~ '^(https://|data:image/(png|webp|jpeg|svg\+xml);base64,)' then v_p.donnees ->> 'logo' end,
                                     'infos', coalesce(v_p.donnees -> 'espace', '{}'::jsonb)),
    'fiche', case when jsonb_typeof(v_p.donnees -> 'fiche_marque') = 'object' then jsonb_strip_nulls(jsonb_build_object(
               'activite', v_p.donnees #>> '{fiche_marque,activite}', 'pays', v_p.donnees #>> '{fiche_marque,pays}',
               'creation', v_p.donnees #>> '{fiche_marque,creation}', 'distribution', v_p.donnees #>> '{fiche_marque,distribution}',
               'labels', v_p.donnees #>> '{fiche_marque,labels}', 'public', v_p.donnees #>> '{fiche_marque,public}',
               'attentes', v_p.donnees #>> '{fiche_marque,attentes}', 'reseaux', v_p.donnees #>> '{fiche_marque,reseaux}',
               'maj_le', v_p.donnees #>> '{fiche_marque,maj_le}')) else '{}'::jsonb end,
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
    'paiement', (select jsonb_build_object('statut', g.statut, 'lien', case when g.statut = 'acceptee' then g.lien_paiement end, 'paye_le', g.paye_le,
                                         'raison_sociale', g.raison_sociale, 'siret', g.siret, 'tva_intra', g.tva_intra, 'adresse', g.adresse,
                                         'facturation_complete', g.raison_sociale is not null and g.adresse is not null,
                                         'conditions_acceptees_le', g.conditions_acceptees_le)
                   from public.partenaires_digital g where g.partenaire_id = v_id order by g.cree_le desc limit 1)
  );
end;
$$;

revoke execute on function public.partenaire_espace_lire() from public, anon;
grant execute on function public.partenaire_espace_lire() to authenticated;
