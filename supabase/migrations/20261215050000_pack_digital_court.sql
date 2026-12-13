-- FLORE 2027 · Pack Partenaire Digital en version courte (demande de Morgan du 13/12/2026 : « le formulaire de demande est trop
-- long pour débuter, il faudrait la short version pour créer leur espace et ensuite tout se passe dessus »).
--   - la demande du site ne demande plus que la marque, ses produits, le prénom, le nom et l'e-mail : raison sociale et adresse
--     de facturation deviennent facultatives à la demande ;
--   - la marque les complète dans son espace partenaire (partenaire_facturation), une fois la demande acceptée et l'espace ouvert ;
--     l'équipe peut aussi les saisir dans le Dashboard (rubrique partenaires en écriture) ;
--   - pas de lien de paiement tant que la raison sociale et l'adresse manquent (la facture Pennylane en a besoin) ;
--     une fois le lien posé, la facturation ne se modifie plus depuis l'espace (la facture est émise) ;
--   - partenaire_espace_lire() renvoie la facturation avec le paiement.
-- Aucun e-mail n'est envoyé. Aucune donnée ici (dépôt public).

alter table public.partenaires_digital alter column raison_sociale drop not null, alter column adresse drop not null;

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
  if nullif(btrim(coalesce(p_raison_sociale, '')), '') is not null and (char_length(btrim(p_raison_sociale)) > 160 or p_raison_sociale ~ v_ctrl) then raise exception 'Vérifiez votre raison sociale.' using errcode = '22023'; end if;
  if v_siret is not null and v_siret !~ '^[0-9]{14}$' then raise exception 'Le SIRET compte 14 chiffres.' using errcode = '22023'; end if;
  if v_tva is not null and v_tva !~ '^[A-Z]{2}[0-9A-Z]{2,13}$' then raise exception 'Vérifiez votre numéro de TVA intracommunautaire.' using errcode = '22023'; end if;
  if nullif(btrim(coalesce(p_adresse, '')), '') is not null and (char_length(btrim(p_adresse)) not between 5 and 300 or p_adresse ~ v_ctrl) then raise exception 'Vérifiez votre adresse de facturation.' using errcode = '22023'; end if;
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
  values (btrim(p_marque), v_site, v_insta, p_categorie, nullif(btrim(coalesce(p_raison_sociale, '')), ''), v_siret, v_tva, nullif(btrim(coalesce(p_adresse, '')), ''), btrim(p_prenom),
          btrim(p_nom), nullif(btrim(coalesce(p_fonction, '')), ''), v_email, v_tel, v_msg, now(), 'site');
  perform set_config('flore.digital_site', '', true);
  return v_merci;
end;
$$;

-- L'équipe complète la facturation depuis le Dashboard (le contrôle du statut reste dans partenaires_digital_controler)
grant update (raison_sociale, siret, tva_intra, adresse, telephone, fonction) on public.partenaires_digital to authenticated;

create or replace function droits.partenaires_digital_facturation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.raison_sociale := nullif(btrim(coalesce(new.raison_sociale, '')), '');
  new.adresse := nullif(btrim(coalesce(new.adresse, '')), '');
  if new.lien_paiement is not null and new.lien_paiement is distinct from old.lien_paiement
     and (new.raison_sociale is null or new.adresse is null) then
    raise exception 'Facturation incomplète : la raison sociale et l''adresse manquent (la marque les complète dans son espace partenaire, ou saisissez-les ici).'
      using errcode = '22023';
  end if;
  return new;
end;
$$;
create trigger partenaires_digital_b_facturation before update on public.partenaires_digital
  for each row execute function droits.partenaires_digital_facturation();

-- La marque complète sa facturation dans son espace
create or replace function public.partenaire_facturation(p_raison_sociale text, p_siret text, p_tva_intra text, p_adresse text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id    uuid := droits.mon_partenaire_id();
  v_d     public.partenaires_digital;
  v_rs    text := nullif(btrim(coalesce(p_raison_sociale, '')), '');
  v_ad    text := nullif(btrim(coalesce(p_adresse, '')), '');
  v_siret text := nullif(regexp_replace(coalesce(p_siret, ''), '\s', '', 'g'), '');
  v_tva   text := nullif(upper(regexp_replace(coalesce(p_tva_intra, ''), '\s', '', 'g')), '');
  v_ctrl  constant text := '[<>\x01-\x08\x0b\x0c\x0e-\x1f\x7f]';
begin
  if v_id is null then raise exception 'Accès refusé.' using errcode = '42501'; end if;
  select * into v_d from public.partenaires_digital where partenaire_id = v_id order by cree_le desc limit 1 for update;
  if not found then raise exception 'Aucune demande de Pack Digital liée à votre espace.' using errcode = '22023'; end if;
  if v_d.lien_paiement is not null or v_d.statut in ('payee', 'refusee') then
    raise exception 'Votre facture est déjà émise : pour la modifier, écrivez-nous dans Échanges.' using errcode = '22023';
  end if;
  if v_rs is null or char_length(v_rs) > 160 or v_rs ~ v_ctrl then raise exception 'Indiquez votre raison sociale.' using errcode = '22023'; end if;
  if v_ad is null or char_length(v_ad) not between 5 and 300 or v_ad ~ v_ctrl then raise exception 'Indiquez votre adresse de facturation complète.' using errcode = '22023'; end if;
  if v_siret is not null and v_siret !~ '^[0-9]{14}$' then raise exception 'Le SIRET compte 14 chiffres.' using errcode = '22023'; end if;
  if v_tva is not null and v_tva !~ '^[A-Z]{2}[0-9A-Z]{2,13}$' then raise exception 'Vérifiez votre numéro de TVA intracommunautaire.' using errcode = '22023'; end if;
  perform set_config('flore.qui', coalesce(public.email_connecte(), 'partenaire'), true);
  update public.partenaires_digital set raison_sociale = v_rs, adresse = v_ad, siret = v_siret, tva_intra = v_tva where id = v_d.id;
  return jsonb_build_object('ok', true);
end;
$$;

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
                                     'logo', case when v_p.donnees ->> 'logo' ~ '^(https://|data:image/(png|webp|jpeg|svg\+xml);base64,)' then v_p.donnees ->> 'logo' end,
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
    'paiement', (select jsonb_build_object('statut', g.statut, 'lien', g.lien_paiement, 'paye_le', g.paye_le,
                                         'raison_sociale', g.raison_sociale, 'siret', g.siret, 'tva_intra', g.tva_intra, 'adresse', g.adresse,
                                         'facturation_complete', g.raison_sociale is not null and g.adresse is not null)
                   from public.partenaires_digital g where g.partenaire_id = v_id order by g.cree_le desc limit 1)
  );
end;
$$;

revoke execute on function droits.partenaires_digital_facturation(), public.partenaire_facturation(text, text, text, text), public.partenaire_espace_lire() from public, anon;
grant execute on function droits.partenaires_digital_facturation(), public.partenaire_facturation(text, text, text, text), public.partenaire_espace_lire() to authenticated;
