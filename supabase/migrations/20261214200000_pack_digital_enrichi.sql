-- FLORE 2027 · Pack Partenaire Digital enrichi (décision de Morgan du 13/12/2026) : 3 stories dédiées réparties jusqu'au
-- festival quelle que soit la date de signature (au lieu d'une tous les deux mois), un bilan chiffré après le festival,
-- la mention « Partenaire Digital FLORE 2027 » utilisable dans la communication de la marque. Livrables créés au paiement.
-- Seule partenaire_digital_agir change ; les packs déjà payés gardent leurs livrables. Aucune donnée ici (dépôt public).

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

revoke execute on function public.partenaire_digital_agir(uuid, text, text) from public, anon;
grant execute on function public.partenaire_digital_agir(uuid, text, text) to authenticated;
