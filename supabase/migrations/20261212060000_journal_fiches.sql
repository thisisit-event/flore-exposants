-- FLORE 2027 · QG · Journal sur chaque fiche : qui a fait quoi, et quand
-- Pourquoi (audits Transverse et Partenaires du 11/12/2026) : le brief veut un « journal visible sur chaque fiche ».
-- La base note déjà presque tout dans public.journal, mais :
--   1. ces lignes ne se lisent que par l'admin complet (règles restrictives par section) ou par toute la rubrique
--      exposants : un membre qui suit un partenaire, un artiste ou une note de frais ne voit jamais l'historique de
--      ce qu'il gère, et l'écran devrait recoller lui-même les lignes de la fiche (livrables, documents, coûts…) ;
--   2. quatre tables qu'on modifie depuis le QG n'ont aucun journal : zones d'accès, catalogue des options (prix),
--      guide exposant, ressources à lire.
--
--   journal_fiche(section, cle, limite)
--                    l'historique d'UNE fiche, du plus récent au plus ancien (50 lignes par défaut, 500 au plus) :
--                    partenaire, artiste, note_de_frais, invitation, accreditation, emplacement, exposant, zone, option.
--                    Règle : AUCUN élargissement. Chaque source de la fiche suit exactement la règle de lecture de
--                    SA table (peut) : un responsable ciblé sur un partenaire voit ce partenaire seulement (et pas la
--                    mise en place, réservée à toute la rubrique comme l'outil qui la range), la logistique des
--                    artistes ne voit ni les coûts ni les contrats, la technique voit les riders, l'historique d'un
--                    exposant demande toute la rubrique exposants (comme la lecture du journal), etc.
--                    Un élément rattaché (livrable, document, invitation, coût) qui change de fiche ou de catégorie :
--                    chaque ligne compte pour la fiche (et la catégorie) qu'il avait À CE MOMENT ; l'ancienne fiche
--                    garde seulement « Livrable modifié : partenaire », sans rien de la nouvelle.
--                    Fiche renommée : les droits se vérifient sur le slug actuel (l'ancien slug ne rouvre rien) ;
--                    fiche supprimée : sur son dernier slug.
--                    SANS MONTANTS pour qui n'a pas la compta (ni, pour un artiste, artistes_contrats) : les clés de
--                    montant sont retirées des détails à tous les niveaux et les montants écrits dans un texte
--                    (« 3 000 € HT », espaces insécables comprises) deviennent « (montant masqué) ». Les noms des
--                    champs changés restent (comme le journal des notes de frais) : on sait que le montant a
--                    changé, jamais sa valeur.
--                    SANS ADRESSES pour qui n'est pas admin complet (la table membres lui est fermée) : qui est vide
--                    (sauf ses propres lignes) et les champs d'auteur (maj_par, par…) sont retirés ; qui_nom suffit.
--                    Rend aussi, prêts à afficher en français : le nom de la personne, ce qui s'est passé
--                    (« Livrable modifié : statut, note ») et l'élément concerné (titre du document, libellé…).
--   Journal ajouté   zones, options_catalogue, guide_exposant, ressources : une ligne par ajout, modification ou
--                    suppression (champs changés, sans recopier la géométrie d'une zone ni le texte d'une section).
--   Inventaire       toutes les autres tables de fiches avaient déjà leur journal. Restent volontairement sans :
--                    association_rib (jamais d'IBAN au journal), signatures (inaltérables ; la signature et sa
--                    suppression sont déjà notées), versions des documents (partenaires_docs_versions,
--                    documents_a_signer_versions : le document lui-même est journalisé), dossiers_archives
--                    (instantané de fin d'édition), notifications (file d'envoi technique), tables de l'espace
--                    Ainterexpo (leur propre journal champ par champ, ainterexpo_journal), journal lui-même.
-- Aucune table métier ne change : seuls quatre déclencheurs s'ajoutent. Les règles d'accès au journal (lecture
-- directe) ne changent pas. Le journal n'est pas diffusé en temps réel : l'écran relit journal_fiche() quand la
-- table de la fiche (déjà diffusée) change. Rien pour anon. Aucune donnée ici (dépôt public).

-- ===========================================================================
-- 1. Montants : reconnaître une clé de montant, masquer un montant écrit dans un texte
-- ===========================================================================
-- Clés de montant, quelle que soit la table : montant_ht, prix_ht, prix_ht_fige, prix_public, cout_ht, pu_ht,
-- total_ttc, part_flore, tva (taux), deja, q_objectif… ; tva_intra (numéro de TVA) n'en est pas une.
create or replace function droits.journal_cle_montant(p_cle text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(lower(p_cle) ~ '^(montant|prix|cout|tarif|cachet|acompte|solde|remise|total|reste|encaisse|chiffre_affaires)(_|$)'
               or lower(p_cle) ~ '(^|_)(ht|ttc)(_|$)'
               or lower(p_cle) in ('tva', 'pu', 'deja', 'q_objectif', 'part_flore', 'part_asso'), false)
$$;

-- « Facture 2 : 3 000 € HT le 15/12 » devient « Facture 2 : (montant masqué) le 15/12 » (€, k€, euros, EUR, HT, TTC).
-- Un nombre = des chiffres, groupés par une espace, un point ou une virgule suivis d'un chiffre. Espaces reconnues,
-- entre les chiffres comme avant l'unité : ordinaire, insécable (U+00A0), fine insécable (U+202F, celle
-- d'Intl.NumberFormat('fr-FR') et des PDF), fine (U+2009) et de chiffre (U+2007), écrites \uXXXX dans l'expression.
-- « le 15/12, 300 € » ne masque que « 300 € » ; une heure (« 18 h ») ou un nombre sans unité (« 3000 », « 6k »)
-- ne sont pas touchés : rien ne les distingue d'une quantité (personnes, abonnés, visiteurs).
create or replace function droits.journal_texte_sans_montant(p_texte text)
returns text
language sql
immutable
set search_path = ''
as $$
  select regexp_replace(p_texte,
           '[0-9]+([ .,    ][0-9]+)*[[:space:]    ]*(k€|€|euros?\M|eur\M)'
           || '([[:space:]    ]*(ht|ttc)\M)?'
           || '|[0-9]+([ .,    ][0-9]+)*[[:space:]    ]*(ht|ttc)\M'
           || '|€[[:space:]    ]*[0-9]+([ .,    ][0-9]+)*'
           || '([[:space:]    ]*(ht|ttc)\M)?',
           '(montant masqué)', 'gi')
$$;

-- Les détails d'une ligne sans aucun montant : clés retirées à tous les niveaux, textes masqués
create or replace function droits.journal_sans_montants(p jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_res jsonb;
begin
  case jsonb_typeof(p)
    when 'object' then
      select coalesce(jsonb_object_agg(e.key, droits.journal_sans_montants(e.value)), '{}'::jsonb) into v_res
        from jsonb_each(p) as e
       where not droits.journal_cle_montant(e.key);
    when 'array' then
      select coalesce(jsonb_agg(droits.journal_sans_montants(a.v) order by a.n), '[]'::jsonb) into v_res
        from jsonb_array_elements(p) with ordinality as a(v, n);
    when 'string' then
      v_res := to_jsonb(droits.journal_texte_sans_montant(p #>> '{}'));
    else
      v_res := p;
  end case;
  return v_res;
end;
$$;

-- Les détails sans adresse d'auteur (maj_par, par, arrive_par, valide_par…), pour qui n'est pas admin complet
create or replace function droits.journal_sans_auteurs(p jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select case when jsonb_typeof(p) = 'object' then
           (select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) from jsonb_each(p) as e where e.key !~ '(^|_)par$')
         else p end
$$;

-- ===========================================================================
-- 2. Journal des tables qui n'en avaient pas : zones, options_catalogue, guide_exposant, ressources
-- ===========================================================================
-- Une ligne par ajout, modification ou suppression. Arguments du déclencheur : les colonnes lourdes, jamais recopiées
-- (« (modifié) » à la place de la valeur). Modification : la liste des champs changés est notée (champs).
create or replace function droits.journal_ligne()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui    text := coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude');
  v_ligne  jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  v_lourds text[] := coalesce(tg_argv, '{}'::text[]);
  v_champs jsonb;
  v_det    jsonb;
begin
  if tg_op = 'UPDATE' then
    select coalesce(jsonb_agg(n.cle order by n.cle), '[]'::jsonb),
           jsonb_object_agg(n.cle, case when n.cle = any (v_lourds) then '"(modifié)"'::jsonb else n.valeur end)
      into v_champs, v_det
      from jsonb_each(to_jsonb(new)) as n(cle, valeur)
     where n.cle not in ('cree_le', 'maj_le', 'maj_par')
       and (to_jsonb(old) -> n.cle) is distinct from n.valeur;
    if v_det is null then
      return null;   -- réenregistrement à l'identique : rien à noter
    end if;
    v_det := v_det || jsonb_build_object('champs', v_champs);
  else
    v_det := v_ligne - v_lourds - 'cree_le' - 'maj_le' - 'maj_par';
  end if;
  -- De quelle ligne il s'agit (toujours, même si ces champs n'ont pas changé)
  v_det := jsonb_strip_nulls(jsonb_build_object('id', v_ligne -> 'id', 'code', v_ligne -> 'code', 'ancre', v_ligne -> 'ancre',
                                                'libelle', v_ligne -> 'libelle', 'titre', v_ligne -> 'titre')) || v_det;

  insert into public.journal (exposant_id, qui, action, section, details)
  values (null, v_qui, case tg_op when 'INSERT' then 'ajout' when 'UPDATE' then 'modification' else 'suppression' end,
          tg_table_name, v_det);
  return null;
end;
$$;

create trigger zones_journal after insert or update or delete on public.zones
  for each row execute function droits.journal_ligne('geometrie');
create trigger options_catalogue_journal after insert or update or delete on public.options_catalogue
  for each row execute function droits.journal_ligne();
create trigger guide_exposant_journal after insert or update or delete on public.guide_exposant
  for each row execute function droits.journal_ligne('contenu');
create trigger ressources_journal after insert or update or delete on public.ressources
  for each row execute function droits.journal_ligne();

-- ===========================================================================
-- 3. Lecture en français : qui, quels champs, quoi
-- ===========================================================================
-- Le nom de la personne (membre ou admin) ; Claude, l'exposant, un import ; un libellé sans @ tel quel.
-- Sans nom : l'adresse seulement si p_adresse (admin complet, ou la personne elle-même) ; sinon « Équipe FLORE »
-- (membre ou admin), « L'exposant » (adresse de connexion d'un exposant) ou « Ancien compte ».
create or replace function droits.journal_qui_nom(p_qui text, p_adresse boolean default false)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_qui is null then null
    when p_qui = 'claude' then 'Claude'
    when p_qui = 'exposant' then 'L''exposant'
    when p_qui like 'import%' then 'Import'
    when position('@' in p_qui) = 0 then p_qui
    else coalesce((select nullif(btrim(m.nom), '') from public.membres m where m.email = p_qui),
                  (select nullif(btrim(a.nom), '') from public.admins a where a.email = p_qui),
                  case when coalesce(p_adresse, false) then p_qui end,
                  case when exists (select 1 from public.membres m where m.email = p_qui)
                         or exists (select 1 from public.admins a where a.email = p_qui) then 'Équipe FLORE'
                       when exists (select 1 from public.exposants e where p_qui = any (e.emails_acces)) then 'L''exposant'
                       else 'Ancien compte' end)
  end
$$;

-- Les champs changés d'une modification (sans les repères de la ligne, que chaque déclencheur ajoute toujours)
create or replace function droits.journal_champs(p_section text, p_action text, p_details jsonb)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select case
    when jsonb_typeof(p_details -> 'champs') = 'array' then
      array(select c from jsonb_array_elements_text(p_details -> 'champs') as c)
    when p_action is distinct from 'modification' or jsonb_typeof(p_details) is distinct from 'object'
         or p_section in ('emplacements', 'implantation') then '{}'::text[]
    else array(
      select k from jsonb_object_keys(p_details) as k
       where k not in ('maj_le', 'maj_par', 'cree_le', 'version', 'derniere_connexion')
         and k <> all (case
               when p_section = 'exposants' then '{}'::text[]
               when p_section in ('membres', 'acces', 'admins') then array['email', 'rubrique', 'cible']
               when p_section in ('accreditations', 'accreditations_regles') then array['id', 'cle', 'nom']
               when p_section = 'artistes_logistique' then array['artiste_id']
               when p_section = 'outils_docs' then array['outil', 'chemin', 'doc_id']
               when p_section in ('produits', 'exposant_options', 'documents', 'demandes', 'relances', 'echanges',
                                  'parametres', 'contenus') then array['id', 'option_code']
               else array['id', 'code', 'slug', 'nom', 'titre'] end)
       order by k)
  end
$$;

-- Le libellé d'un champ, en minuscules (« statut », « montant HT », « quota d'invitations »)
create or replace function droits.journal_champ_libelle(p_champ text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_champ
    when 'statut' then 'statut' when 'note' then 'note' when 'notes' then 'notes' when 'nom' then 'nom'
    when 'titre' then 'titre' when 'libelle' then 'libellé' when 'categorie' then 'catégorie' when 'type' then 'type'
    when 'mois' then 'mois' when 'echeance' then 'échéance' when 'article' then 'article' when 'source' then 'source'
    when 'donnees' then 'détails' when 'ordre' then 'ordre' when 'code' then 'code' when 'slug' then 'identifiant'
    when 'palier' then 'palier' when 'formule' then 'formule' when 'montant_ht' then 'montant HT'
    when 'signe_le' then 'date de signature' when 'annonce_publique' then 'annonce publique'
    when 'annonce_le' then 'date d''annonce' when 'contact_nom' then 'contact' when 'contact_email' then 'e-mail du contact'
    when 'couleur' then 'couleur' when 'regles' then 'règles du contrat' when 'invitations_quota' then 'quota d''invitations'
    when 'html' then 'contenu' when 'partenaire_id' then 'partenaire' when 'artiste_id' then 'artiste'
    when 'exposant_id' then 'structure' when 'places' then 'places' when 'confirme' then 'confirmation'
    when 'structure' then 'structure' when 'arrives' then 'arrivées' when 'arrivees' then 'pointage'
    when 'present_le' then 'présence' when 'scene' then 'scène' when 'horaires' then 'horaires'
    when 'fiche_tech' then 'fiche technique' when 'contrat_etat' then 'contrat' when 'paiement_piece' then 'pièce de paiement'
    when 'sans_objet' then 'pièces sans objet' when 'compte' then 'compté au budget' when 'paye_le' then 'date de paiement'
    when 'date_doc' then 'date du document' when 'chemin' then 'fichier' when 'type_mime' then 'format'
    when 'arrivee_date' then 'date d''arrivée' when 'arrivee_heure' then 'heure d''arrivée'
    when 'arrivee_moyen' then 'moyen d''arrivée' when 'arrivee_lieu' then 'lieu d''arrivée'
    when 'depart_date' then 'date de départ' when 'depart_heure' then 'heure de départ'
    when 'depart_moyen' then 'moyen de départ' when 'depart_lieu' then 'lieu de départ'
    when 'loge' then 'loge' when 'repas' then 'repas' when 'regimes' then 'régimes' when 'allergies' then 'allergies'
    when 'hebergement' then 'hébergement' when 'contact_tel' then 'téléphone du contact'
    when 'accompagnants' then 'accompagnants' when 'accompagnants_liste' then 'accompagnants nommés'
    when 'besoins_tech' then 'besoins techniques' when 'arrive_le' then 'arrivée pointée'
    when 'balances_faites_le' then 'balances faites' when 'parti_le' then 'départ pointé'
    when 'numero' then 'numéro' when 'etablie_le' then 'date' when 'demandeur_nom' then 'demandeur'
    when 'demandeur_fonction' then 'fonction du demandeur' when 'demandeur_adresse' then 'adresse du demandeur'
    when 'demandeur_email' then 'e-mail du demandeur' when 'validateur' then 'validateur' when 'periode' then 'période'
    when 'explication' then 'explication' when 'lignes' then 'dépenses' when 'trajets' then 'trajets'
    when 'total_ttc' then 'total TTC' when 'part_flore' then 'part FLORE' when 'part_asso' then 'part association'
    when 'valide_le' then 'date de validation' when 'pdf_chemin' then 'PDF' when 'justificatifs' then 'justificatifs'
    when 'pennylane_exporte_le' then 'export Pennylane' when 'reference_virement' then 'référence du virement'
    when 'iban_masque' then 'compte' when 'origine' then 'origine' when 'ik_cv' then 'barème kilométrique'
    when 'ik_electrique' then 'véhicule électrique' when 'tva' then 'TVA'
    when 'num' then 'numéro' when 'hall' then 'hall' when 'largeur' then 'largeur' when 'profondeur' then 'profondeur'
    when 'surface' then 'surface' when 'phase' then 'phase' when 'eau' then 'eau' when 'kw' then 'puissance'
    when 'x' then 'position' when 'y' then 'position' when 'rotation' then 'position' when 'indice' then 'indice'
    when 'hors_plan' then 'hors plan' when 'zones' then 'zones' when 'zones_manuelles' then 'zones choisies à la main'
    when 'role' then 'rôle' when 'retiree_le' then 'retrait' when 'geometrie' then 'géométrie'
    when 'description' then 'description' when 'prix_ht' then 'prix HT' when 'cout_ht' then 'coût HT'
    when 'unite' then 'unité' when 'quantite_max' then 'quantité maximale' when 'actif' then 'activation'
    when 'ancre' then 'ancre' when 'contenu' then 'texte' when 'espaces' then 'espaces' when 'publie' then 'publication'
    when 'visible_exposant' then 'visible par les exposants' when 'nom_affiche' then 'nom affiché'
    when 'raison_sociale' then 'raison sociale' when 'statut_juridique' then 'statut juridique' when 'siret' then 'SIRET'
    when 'tva_intra' then 'TVA intracommunautaire' when 'responsable' then 'responsable' when 'email' then 'e-mail'
    when 'telephone' then 'téléphone' when 'adresse_facturation' then 'adresse de facturation' when 'ville' then 'ville'
    when 'espace' then 'espace' when 'numero_emplacement' then 'emplacement' when 'etape' then 'étape'
    when 'facture_ticket' then 'paiement de l''emplacement' when 'facture_options' then 'paiement des options'
    when 'couleur_conformite' then 'conformité' when 'couleur_forcee' then 'conformité forcée'
    when 'membre_comite' then 'membre du comité' when 'note_interne' then 'note interne'
    when 'message_flore' then 'message de FLORE' when 'texte_court' then 'présentation courte'
    when 'texte_long' then 'présentation' when 'instagram' then 'Instagram' when 'site' then 'site'
    when 'facebook' then 'Facebook' when 'tiktok' then 'TikTok' when 'equipe' then 'équipe' when 'vehicules' then 'véhicules'
    when 'materiel_apporte' then 'matériel apporté' when 'arrivee' then 'arrivée'
    when 'heure_arrivee_precise' then 'heure d''arrivée' when 'tel_jour_j' then 'téléphone du jour J'
    when 'atelier_partage' then 'atelier partagé' when 'analyse_ou_certification' then 'analyse ou certification'
    when 'declaration_honneur' then 'déclaration sur l''honneur' when 'cgv_acceptees' then 'CGV acceptées'
    when 'acces_ouvert' then 'accès à l''espace' when 'emails_acces' then 'adresses de connexion'
    when 'type_contact' then 'type de contact' when 'categorie_offre' then 'offre' when 'activite' then 'activité'
    when 'dossier' then 'dossier' when 'fiche_site_active' then 'fiche sur le site' when 'fiche_publique' then 'fiche publique'
    when 'fiche_publique_le' then 'fiche publique' when 'fiche_publique_par' then 'fiche publique'
    when 'fiche_site_le' then 'fiche sur le site' when 'fiche_site_par' then 'fiche sur le site'
    when 'place_confirmee_le' then 'place confirmée' when 'code_promo' then 'code promo'
    when 'code_promo_note' then 'note du code promo' when 'produits_verifies_le' then 'produits vérifiés'
    when 'produits_verifies_par' then 'produits vérifiés' when 'contact_public_tel' then 'téléphone public'
    when 'contact_public_email' then 'e-mail public' when 'autorisation_visuels' then 'autorisation des visuels'
    when 'sans_gluten' then 'sans gluten' when 'sans_lactose' then 'sans lactose' when 'vegan' then 'végan'
    when 'allergenes' then 'allergènes' when 'frais' then 'produit frais' when 'composition' then 'composition'
    when 'ingredients' then 'ingrédients' when 'prix_public' then 'prix public' when 'emballe' then 'emballé'
    when 'etiquettes' then 'étiquettes' when 'format_mini' then 'format mini' when 'quantite' then 'quantité'
    when 'option_code' then 'option' when 'prix_ht_fige' then 'prix HT' when 'etat' then 'état'
    when 'commentaire_flore' then 'commentaire de FLORE' when 'valide_jusqu_au' then 'validité'
    when 'nom_original' then 'nom du fichier' when 'reponse' then 'réponse' when 'texte' then 'texte'
    when 'traitee_le' then 'traitement' when 'message' then 'message' when 'motif' then 'motif' when 'objet' then 'objet'
    when 'fonction' then 'fonction' when 'niveau' then 'niveau' when 'cible' then 'cible' when 'rubrique' then 'rubrique'
    when 'source_id' then 'source' when 'source_cle' then 'source' when 'arrive_par' then 'arrivée pointée'
    when 'pu_ht' then 'prix unitaire HT' when 'q_objectif' then 'quantité objectif' when 'deja' then 'déjà réalisé'
    when 'poste' then 'poste' when 'bloc' then 'bloc' when 'date_verrouillage' then 'date de verrouillage'
    when 'formulaire' then 'formulaire' when 'panneau_inclus' then 'panneau inclus' when 'comptes' then 'comptes'
    when 'logo_chemin' then 'logo' when 'aussi' then 'onglets associés' when 'onglet' then 'onglet'
    when 'denomination' then 'dénomination' when 'forme' then 'forme' when 'rna' then 'RNA' when 'siege' then 'siège'
    when 'president' then 'président' when 'code_naf' then 'code NAF' when 'date_creation' then 'date de création'
    when 'objet_social' then 'objet social' when 'derniere_ag_date' then 'date de la dernière AG'
    when 'derniere_ag_intitule' then 'dernière AG' when 'organisme' then 'organisme' when 'reference' then 'référence'
    when 'association_nom' then 'nom de l''association' when 'association_mentions' then 'mentions'
    when 'association_adresse' then 'adresse de l''association' when 'association_email' then 'e-mail de l''association'
    when 'prix_ticket_ht' then 'prix de l''emplacement HT' when 'annonce' then 'annonce'
    when 'date_paiement_emplacement' then 'date de paiement de l''emplacement'
    when 'date_options_figees' then 'date des options figées' when 'date_fiche_figee' then 'date de la fiche figée'
    when 'obligatoire' then 'obligatoire' when 'empreinte' then 'empreinte' when 'pdf_empreinte' then 'PDF'
    else replace(p_champ, '_', ' ')
  end
$$;

-- Ce qui s'est passé, en une ligne : « Livrable modifié : statut, note », « Emplacement attribué »
create or replace function droits.journal_quoi(p_section text, p_action text, p_details jsonb, p_champs text[])
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_nom   text;
  v_fem   boolean;
  v_txt   text;
  v_liste text[];
begin
  -- Gestes nommés
  case p_action
    when 'enregistrement' then
      return case p_section
        when 'identite' then 'Profil enregistré' when 'communication' then 'Communication enregistrée'
        when 'options' then 'Options enregistrées' when 'produits' then 'Produits enregistrés'
        when 'logistique' then 'Logistique enregistrée' when 'document_ajouter' then 'Document déposé'
        when 'document_supprimer' then 'Document retiré' when 'dossier' then 'Dossier enregistré'
        else 'Enregistrement' end;
    when 'demande' then return 'Message envoyé';
    when 'signature' then return 'Document signé';
    when 'echeance_faite' then return 'Échéance faite';
    when 'echeance_a_refaire' then return 'Échéance à refaire';
    else null;
  end case;
  if p_section = 'acces_exposant' then
    return case p_action when 'ajout' then 'Adresse de connexion ajoutée' when 'suppression' then 'Adresse de connexion retirée'
                         else 'Adresse de connexion modifiée' end;
  end if;
  if p_section = 'emplacements' and p_action = 'modification' then
    if p_details ? 'apres_exposant' and not p_details ? 'avant_exposant' then return 'Emplacement attribué'; end if;
    if p_details ? 'avant_exposant' and not p_details ? 'apres_exposant' then return 'Emplacement libéré'; end if;
    if p_details -> 'avant_exposant' is distinct from p_details -> 'apres_exposant' then return 'Emplacement réattribué'; end if;
  end if;

  select x.nom, x.fem into v_nom, v_fem
    from (values
      ('partenaires', 'Fiche partenaire', true), ('partenaires_docs', 'Document', false), ('livrables', 'Livrable', false),
      ('association_docs', 'Document officiel', false), ('invites', 'Invitation', true),
      ('artistes', 'Fiche artiste', true), ('artistes_logistique', 'Logistique', true), ('artistes_docs', 'Document', false),
      ('artistes_couts', 'Coût', false), ('notes_de_frais', 'Note de frais', true), ('emplacements', 'Emplacement', false),
      ('accreditations', 'Accréditation', true), ('zones', 'Zone', true), ('options_catalogue', 'Option', true),
      ('guide_exposant', 'Section du guide', true), ('ressources', 'Ressource', true), ('exposants', 'Fiche', true),
      ('produits', 'Produit', false), ('exposant_options', 'Option', true), ('documents', 'Document', false),
      ('demandes', 'Message', false), ('relances', 'Relance', true), ('echanges', 'Échange', false),
      ('signatures', 'Signature', true), ('acces', 'Accès', false), ('membres', 'Membre', false),
      ('admins', 'Admin', false), ('budget_lignes', 'Ligne du BP', true), ('outils', 'Outil', false),
      ('parametres', 'Réglage', false), ('contenus', 'Texte', false), ('association_infos', 'Identité de l''association', true),
      ('association_demarches', 'Démarche', true), ('notes_de_frais_reglages', 'En-tête des notes de frais', false),
      ('documents_a_signer', 'Document à signer', false), ('implantation', 'Plan en vigueur', false),
      ('accreditations_regles', 'Règle d''accréditation', true)
    ) as x(section, nom, fem)
   where x.section = p_section;
  if p_section = 'outils_docs' then
    v_nom := case p_details ->> 'chemin' when 'mise_en_place' then 'Élément de mise en place'
                                         when 'conferences' then 'Conférence' else 'Document de l''outil' end;
    v_fem := p_details ->> 'chemin' = 'conferences';
  end if;
  v_nom := coalesce(v_nom, 'Fiche');
  v_fem := coalesce(v_fem, true);

  if p_action in ('ajout', 'modification', 'suppression') then
    v_txt := v_nom || ' ' || case p_action when 'ajout' then 'ajouté' when 'modification' then 'modifié' else 'supprimé' end
             || case when v_fem then 'e' else '' end;
  else
    v_txt := upper(left(replace(coalesce(p_action, 'modification'), '_', ' '), 1))
             || substr(replace(coalesce(p_action, 'modification'), '_', ' '), 2);
  end if;

  -- Les champs changés, chacun une fois, dans l'ordre ; au-delà de 5 : « et 1 autre », « et N autres »
  if p_action = 'modification' and cardinality(p_champs) > 0 then
    select array_agg(t.l order by t.n) into v_liste
      from (select l, min(n) as n
              from (select droits.journal_champ_libelle(c) as l, n from unnest(p_champs) with ordinality as u(c, n)) s
             where l is not null group by l) t;
    if cardinality(v_liste) > 5 then
      v_txt := v_txt || ' : ' || array_to_string(v_liste[1:5], ', ') || ' et ' || (cardinality(v_liste) - 5)
               || case when cardinality(v_liste) = 6 then ' autre' else ' autres' end;
    elsif cardinality(v_liste) > 0 then
      v_txt := v_txt || ' : ' || array_to_string(v_liste, ', ');
    end if;
  end if;
  return v_txt;
end;
$$;

-- ===========================================================================
-- 4. Les lignes des éléments rattachés à une fiche (livrables, documents, invitations, coûts), y compris supprimés
-- ===========================================================================
-- Un élément peut changer de fiche (partenaire_id, artiste_id) ou de catégorie (contrat devenu rider) : chaque ligne
-- de son journal compte pour l'état qu'il avait À CE MOMENT, rejoué ligne à ligne. Une ligne d'ajout ou de
-- suppression porte toute la ligne ; une modification porte seulement les champs changés (nouvelle valeur), plus
-- les repères (id, titre, nom). Avant la première ligne qui porte le lien : l'état actuel de la table si le lien
-- n'a jamais changé, l'état de la ligne de suppression s'il s'agit d'elle, sinon inconnu (ligne écartée).
-- Rend, pour la fiche p_parent :
--   les lignes faites quand l'élément lui appartenait (depart = faux) : objet = libellé à ce moment,
--     categorie = catégorie à ce moment, categorie_avant = celle de la ligne précédente (changement de catégorie) ;
--   la ligne qui l'a fait partir vers une autre fiche (depart = vrai) : objet et categorie d'avant le départ.
create or replace function droits.journal_lignes_enfants(p_section text, p_parent uuid)
returns table (jid bigint, le timestamptz, objet text, objet_avant text, categorie text, categorie_avant text, depart boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_lien text := case when p_section in ('artistes_docs', 'artistes_couts') then 'artiste_id' else 'partenaire_id' end;
  v_nom  text := case when p_section in ('livrables', 'artistes_couts') then 'libelle'
                      when p_section = 'invites' then 'nom' else 'titre' end;
  v_cat  text := case when p_section in ('partenaires_docs', 'invites') then 'type' else 'categorie' end;
begin
  if p_parent is null or p_section is null
     or p_section not in ('livrables', 'partenaires_docs', 'association_docs', 'invites', 'artistes_docs', 'artistes_couts') then
    return;
  end if;

  return query
    with actuel as (
      select t.id::text as cle, t.partenaire_id as lien, t.libelle as nom, t.categorie as cat
        from public.livrables t where p_section = 'livrables'
      union all
      select t.id::text, t.partenaire_id, t.titre, t.type from public.partenaires_docs t where p_section = 'partenaires_docs'
      union all
      select t.id::text, t.partenaire_id, t.titre, t.categorie from public.association_docs t where p_section = 'association_docs'
      union all
      select t.id::text, t.partenaire_id, t.nom, t.type from public.invites t where p_section = 'invites'
      union all
      select t.id::text, t.artiste_id, t.titre, t.categorie from public.artistes_docs t where p_section = 'artistes_docs'
      union all
      select t.id::text, t.artiste_id, t.libelle, t.categorie from public.artistes_couts t where p_section = 'artistes_couts'
    ),
    -- Les éléments qui ont appartenu à la fiche un jour : aujourd'hui, ou d'après une ligne du journal
    cand as (
      select a.cle from actuel a where a.lien = p_parent
      union
      select j.details ->> 'id' from public.journal j
       where j.section = p_section and j.details ->> v_lien = p_parent::text and j.details ->> 'id' is not null
    ),
    lignes as (
      select j.id as jj, j.le as quand, j.action as act, j.details ->> 'id' as cle,
             j.details ? v_lien as pl, droits.uuid_ou_null(j.details ->> v_lien) as vl,
             j.details ? v_nom as pn, j.details ->> v_nom as vn,
             j.details ? v_cat as pc, j.details ->> v_cat as vc
        from public.journal j
       where j.section = p_section and j.details ->> 'id' in (select c.cle from cand c)
    ),
    -- gl, gn, gc : numéro de la dernière ligne qui a fixé le lien, le libellé, la catégorie (0 : aucune encore)
    groupes as (
      select x.*,
             count(*) filter (where x.pl) over w as gl,
             count(*) filter (where x.pn) over w as gn,
             count(*) filter (where x.pc) over w as gc,
             bool_or(x.pl) over (partition by x.cle) as kl,
             bool_or(x.pc) over (partition by x.cle) as kc,
             first_value(x.act) over (partition by x.cle order by x.pl desc, x.jj) as al1,
             first_value(x.vl) over (partition by x.cle order by x.pl desc, x.jj) as vl1,
             first_value(x.act) over (partition by x.cle order by x.pc desc, x.jj) as ac1,
             first_value(x.vc) over (partition by x.cle order by x.pc desc, x.jj) as vc1,
             first_value(x.vn) over (partition by x.cle order by x.pn desc, x.jj) as vn1
        from lignes x
      window w as (partition by x.cle order by x.jj rows between unbounded preceding and current row)
    ),
    etats as (
      select g.cle, g.jj, g.quand,
             case when g.gl > 0 then first_value(g.vl) over (partition by g.cle, g.gl order by g.jj)
                  when not g.kl then a.lien
                  when g.al1 = 'suppression' then g.vl1 end as lien,
             case when g.gc > 0 then first_value(g.vc) over (partition by g.cle, g.gc order by g.jj)
                  when not g.kc then a.cat
                  when g.ac1 = 'suppression' then g.vc1 end as cat,
             case when g.gn > 0 then first_value(g.vn) over (partition by g.cle, g.gn order by g.jj)
                  else coalesce(g.vn1, a.nom) end as nom
        from groupes g
        left join actuel a on a.cle = g.cle
    ),
    suites as (
      select e.*, lag(e.lien) over p as lien_avant, lag(e.cat) over p as cat_avant, lag(e.nom) over p as nom_avant
        from etats e
      window p as (partition by e.cle order by e.jj)
    )
    select s.jj, s.quand,
           case when s.lien = p_parent then s.nom else s.nom_avant end,
           s.nom_avant,
           case when s.lien = p_parent then s.cat else s.cat_avant end,
           case when s.lien = p_parent then s.cat_avant end,
           s.lien is distinct from p_parent
      from suites s
     where s.lien = p_parent
        or (s.lien_avant = p_parent and s.lien is distinct from p_parent);
end;
$$;

-- ===========================================================================
-- 5. journal_fiche(section, cle, limite) : l'historique d'une fiche, selon les droits de la personne
-- ===========================================================================
-- section : partenaire (cle = slug ou id), artiste (slug ou id), note_de_frais (id ou numéro NDF-AAAA-NNN),
--           invitation (id), accreditation (id), emplacement (numéro ou id), exposant (id ou slug), zone (code),
--           option (code du catalogue). Une fiche supprimée ou renommée se retrouve encore par son journal.
-- Droits (lecture), chacun celui de la table de la source :
--   partenaire     partenaires sur ce partenaire (slug actuel) : fiche, échéances, livrables, documents,
--                  documents officiels liés ; ses invitations avec, en plus, invitations ; la mise en place et les
--                  conférences avec le droit sur l'outil qui les range (toute la rubrique partenaires) ;
--   artiste        artistes (fiche, documents hors contrats), artistes_logistique (logistique),
--                  artistes_contrats (contrats, factures, devis, coûts), compta (coûts), technique (riders) ;
--   note_de_frais  compta ; invitation et accreditation : invitations ;
--   emplacement    plan ou toute la rubrique exposants ; zone : plan, invitations, technique ou exposants ;
--   option         toute la rubrique exposants ;
--   exposant       toute la rubrique exposants (comme la lecture du journal et des échanges) : un accès ciblé sur
--                  un exposant ne lit ni sa note interne ni ses échanges, il n'en lit donc pas l'historique.
-- Montants : seulement avec la compta (et, pour un artiste, artistes_contrats). Adresses (qui, champs *_par) :
-- seulement l'admin complet, ou la personne pour ses propres lignes. Clé secrète : tout.
create or replace function public.journal_fiche(p_section text, p_cle text, p_limite int default 50)
returns table (id bigint, le timestamptz, qui text, qui_nom text, action text, section text,
               quoi text, objet text, champs text[], details jsonb)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_fiche    text := lower(btrim(coalesce(p_section, '')));
  v_cle      text := btrim(coalesce(p_cle, ''));
  v_bas      text := lower(btrim(coalesce(p_cle, '')));
  v_lim      int  := least(greatest(coalesce(p_limite, 50), 1), 500);
  v_secrete  boolean := coalesce(current_setting('role', true), '') = 'service_role';
  v_moi      text := public.email_connecte();
  v_complet  boolean;
  v_id       uuid;
  v_txt      text;                 -- slug, numéro ou code de la fiche
  v_ok       boolean := false;     -- la personne voit au moins une source de la fiche
  v_a        boolean := false;     -- droits par source (voir chaque fiche)
  v_b        boolean := false;
  v_c        boolean := false;
  v_montants boolean;
  v_jids     bigint[];
  v_objets   text[];
  v_reduits  text[];               -- ligne réduite : le champ seul (« partenaire_id » : l'élément est parti ailleurs)
begin
  if v_fiche not in ('partenaire', 'artiste', 'note_de_frais', 'invitation', 'accreditation', 'emplacement',
                     'exposant', 'zone', 'option') then
    raise exception 'Type de fiche inconnu : partenaire, artiste, note_de_frais, invitation, accreditation, emplacement, exposant, zone ou option.'
      using errcode = '22023';
  end if;
  if v_cle = '' then
    raise exception 'Indiquez la fiche dont vous voulez l''historique.' using errcode = '22023';
  end if;
  v_complet := v_secrete or public.est_admin_complet();

  -- ---------------------------------------------------------------------
  -- Partenaire : la fiche (échéances comprises), ses livrables, documents, documents officiels liés,
  -- invitations et mise en place
  -- ---------------------------------------------------------------------
  if v_fiche = 'partenaire' then
    select p.id, p.slug into v_id, v_txt from public.partenaires p
     where p.id = droits.uuid_ou_null(v_cle) or p.slug = v_bas limit 1;
    if v_id is null then
      -- Ancien slug ou fiche supprimée : l'identifiant d'après le journal, puis le slug ACTUEL (fiche renommée)
      -- ou, fiche supprimée, son dernier slug : l'ancien slug ne rouvre jamais la fiche
      select droits.uuid_ou_null(j.details ->> 'id') into v_id
        from public.journal j
       where j.section = 'partenaires' and (j.details ->> 'id' = v_bas or j.details ->> 'slug' = v_bas)
       order by j.id desc limit 1;
      if v_id is not null then
        select p.slug into v_txt from public.partenaires p where p.id = v_id;
        if v_txt is null then
          select j.details ->> 'slug' into v_txt
            from public.journal j
           where j.section = 'partenaires' and j.details ->> 'id' = v_id::text and j.details ? 'slug'
           order by j.id desc limit 1;
        end if;
      end if;
    end if;
    v_a := v_secrete or droits.peut('partenaires', 'lecture', coalesce(v_txt, v_bas));
    v_b := v_secrete or droits.peut('invitations', 'lecture');
    v_c := v_secrete or droits.peut_outil('partenaires', 'lecture');
    v_ok := v_a;
    if v_ok and v_id is not null then
      select coalesce(array_agg(x.jid order by x.le desc, x.jid desc), '{}'),
             coalesce(array_agg(x.objet order by x.le desc, x.jid desc), '{}'),
             coalesce(array_agg(x.reduit order by x.le desc, x.jid desc), '{}')
        into v_jids, v_objets, v_reduits
        from (select y.jid, y.le, y.objet, y.reduit from (
                select j.id as jid, j.le, case when j.action like 'echeance%' then j.details ->> 'quoi' end as objet,
                       null::text as reduit
                  from public.journal j
                 where j.section = 'partenaires' and j.details ->> 'id' = v_id::text
                union all
                select e.jid, e.le, e.objet, case when e.depart then 'partenaire_id' end
                  from droits.journal_lignes_enfants('livrables', v_id) e
                union all
                select e.jid, e.le, e.objet, case when e.depart then 'partenaire_id' end
                  from droits.journal_lignes_enfants('partenaires_docs', v_id) e
                union all
                select e.jid, e.le, e.objet, case when e.depart then 'partenaire_id' end
                  from droits.journal_lignes_enfants('association_docs', v_id) e
                union all
                select e.jid, e.le, e.objet, case when e.depart then 'partenaire_id' end
                  from droits.journal_lignes_enfants('invites', v_id) e
                 where v_b
                union all
                -- Mise en place et conférences (outil « partenaires », donnees.partenaire) : documents présents ;
                -- leurs lignes ne portent que l'adresse du document, jamais son contenu
                select j.id, j.le,
                       coalesce(o.donnees ->> 'libelle', o.donnees ->> 'titre', o.donnees ->> 'sujet', o.donnees ->> 'nom'),
                       null::text
                  from public.outils_docs o
                  join public.journal j on j.section = 'outils_docs' and j.details ->> 'outil' = o.outil
                                       and j.details ->> 'chemin' = o.chemin and j.details ->> 'doc_id' = o.doc_id
                 where v_c and o.outil = 'partenaires' and o.chemin in ('mise_en_place', 'conferences')
                   and o.donnees ->> 'partenaire' = v_id::text
              ) y
              order by y.le desc, y.jid desc
              limit v_lim) x;
    end if;

  -- ---------------------------------------------------------------------
  -- Artiste : la fiche, la logistique, les documents (selon leur catégorie à chaque ligne), les coûts
  -- ---------------------------------------------------------------------
  elsif v_fiche = 'artiste' then
    select a.id, a.slug into v_id, v_txt from public.artistes a
     where a.id = droits.uuid_ou_null(v_cle) or a.slug = v_bas limit 1;
    if v_id is null then
      select droits.uuid_ou_null(j.details ->> 'id'), j.details ->> 'slug' into v_id, v_txt
        from public.journal j
       where j.section = 'artistes' and (j.details ->> 'id' = v_bas or j.details ->> 'slug' = v_bas)
       order by j.id desc limit 1;
    end if;
    v_a := v_secrete or droits.peut('artistes', 'lecture');
    v_b := v_secrete or droits.peut('artistes_logistique', 'lecture');
    v_c := v_secrete or droits.peut('artistes_contrats', 'lecture') or droits.peut('compta', 'lecture');
    v_ok := v_a or v_b or v_c or droits.artistes_doc_permis('rider', 'lecture');
    if v_ok and v_id is not null then
      select coalesce(array_agg(x.jid order by x.le desc, x.jid desc), '{}'),
             coalesce(array_agg(x.objet order by x.le desc, x.jid desc), '{}'),
             coalesce(array_agg(x.reduit order by x.le desc, x.jid desc), '{}')
        into v_jids, v_objets, v_reduits
        from (select y.jid, y.le, y.objet, y.reduit from (
                select j.id as jid, j.le, null::text as objet, null::text as reduit
                  from public.journal j
                 where v_a and j.section = 'artistes' and j.details ->> 'id' = v_id::text
                union all
                select j.id, j.le, null::text, null::text
                  from public.journal j
                 where (v_a or v_b) and j.section = 'artistes_logistique' and j.details ->> 'artiste_id' = v_id::text
                union all
                -- Documents : la catégorie à chaque ligne décide ; un document sorti des catégories lisibles
                -- (rider devenu contrat) laisse seulement « Document modifié : catégorie »
                select d.jid, d.le, case when d.ok then d.objet else d.objet_avant end,
                       case when d.depart then 'artiste_id' when not d.ok then 'categorie' end
                  from (select e.*, v_secrete or droits.artistes_doc_permis(coalesce(e.categorie, 'contrat'), 'lecture') as ok,
                               e.categorie_avant is not null and droits.artistes_doc_permis(e.categorie_avant, 'lecture') as ok_avant
                          from droits.journal_lignes_enfants('artistes_docs', v_id) e) d
                 where d.ok or (not d.depart and d.ok_avant)
                union all
                select e.jid, e.le, e.objet, case when e.depart then 'artiste_id' end
                  from droits.journal_lignes_enfants('artistes_couts', v_id) e
                 where v_c
              ) y
              order by y.le desc, y.jid desc
              limit v_lim) x;
    end if;

  -- ---------------------------------------------------------------------
  -- Note de frais, invitation, accréditation : la ligne elle-même
  -- ---------------------------------------------------------------------
  elsif v_fiche in ('note_de_frais', 'invitation', 'accreditation') then
    if v_fiche = 'note_de_frais' then
      v_ok := v_secrete or droits.peut('compta', 'lecture');
      select n.id into v_id from public.notes_de_frais n
       where n.id = droits.uuid_ou_null(v_cle) or n.numero = upper(v_cle) limit 1;
      if v_id is null then
        select droits.uuid_ou_null(j.details ->> 'id') into v_id from public.journal j
         where j.section = 'notes_de_frais' and (j.details ->> 'id' = v_bas or j.details ->> 'numero' = upper(v_cle))
         order by j.id desc limit 1;
      end if;
    else
      v_ok := v_secrete or droits.peut('invitations', 'lecture');
      v_id := droits.uuid_ou_null(v_cle);
      if v_id is not null
         and not exists (select 1 from public.invites i where v_fiche = 'invitation' and i.id = v_id)
         and not exists (select 1 from public.accreditations c where v_fiche = 'accreditation' and c.id = v_id)
         and not exists (select 1 from public.journal j
                          where j.section = case v_fiche when 'invitation' then 'invites' else 'accreditations' end
                            and j.details ->> 'id' = v_id::text) then
        v_id := null;
      end if;
    end if;
    if v_ok and v_id is not null then
      select coalesce(array_agg(x.id order by x.le desc, x.id desc), '{}') into v_jids
        from (select j.id, j.le from public.journal j
               where j.section = case v_fiche when 'note_de_frais' then 'notes_de_frais'
                                              when 'invitation' then 'invites' else 'accreditations' end
                 and j.details ->> 'id' = v_id::text
               order by j.le desc, j.id desc
               limit v_lim) x;
    end if;

  -- ---------------------------------------------------------------------
  -- Emplacement (numéro), zone (code), option du catalogue (code)
  -- ---------------------------------------------------------------------
  elsif v_fiche in ('emplacement', 'zone', 'option') then
    if v_fiche = 'emplacement' then
      v_ok := v_secrete or droits.peut('plan', 'lecture') or public.est_admin();
      select m.num into v_txt from public.emplacements m
       where m.id = droits.uuid_ou_null(v_cle) or m.num = upper(v_cle) limit 1;
      if v_txt is null and exists (select 1 from public.journal j where j.section = 'emplacements' and j.details ->> 'num' = upper(v_cle)) then
        v_txt := upper(v_cle);
      end if;
    elsif v_fiche = 'zone' then
      v_ok := v_secrete or droits.peut('plan', 'lecture') or droits.peut('invitations', 'lecture')
              or droits.peut('technique', 'lecture') or public.est_admin();
      select z.code into v_txt from public.zones z where z.code = v_bas;
      if v_txt is null and exists (select 1 from public.journal j where j.section = 'zones' and j.details ->> 'code' = v_bas) then
        v_txt := v_bas;
      end if;
    else
      v_ok := v_secrete or public.est_admin();
      select o.code into v_txt from public.options_catalogue o where o.code = v_cle or o.code = v_bas limit 1;
      if v_txt is null and exists (select 1 from public.journal j where j.section = 'options_catalogue' and j.details ->> 'code' = v_cle) then
        v_txt := v_cle;
      end if;
    end if;
    if v_ok and v_txt is not null then
      select coalesce(array_agg(x.id order by x.le desc, x.id desc), '{}') into v_jids
        from (select j.id, j.le from public.journal j
               where (v_fiche = 'emplacement' and j.section = 'emplacements' and j.details ->> 'num' = v_txt)
                  or (v_fiche = 'zone' and j.section = 'zones' and j.details ->> 'code' = v_txt)
                  or (v_fiche = 'option' and j.section = 'options_catalogue' and j.details ->> 'code' = v_txt)
               order by j.le desc, j.id desc
               limit v_lim) x;
    end if;

  -- ---------------------------------------------------------------------
  -- Exposant : tout ce qui est noté pour la structure (fiche, note interne, produits, options, documents,
  -- messages, relances, échanges, emplacement, signatures, enregistrements de l'espace exposant).
  -- Toute la rubrique exposants seulement (est_admin, la règle du journal) : un accès ciblé n'y a pas droit.
  -- ---------------------------------------------------------------------
  else
    v_ok := v_secrete or public.est_admin();
    select e.id into v_id from public.exposants e where e.id = droits.uuid_ou_null(v_cle) or e.slug = v_bas limit 1;
    if v_id is null then
      select droits.uuid_ou_null(j.details ->> 'id') into v_id from public.journal j
       where j.section = 'exposants' and (j.details ->> 'id' = v_bas or j.details ->> 'slug' = v_bas)
       order by j.id desc limit 1;
    end if;
    if v_ok and v_id is not null then
      select coalesce(array_agg(x.id order by x.le desc, x.id desc), '{}'), coalesce(array_agg(x.objet order by x.le desc, x.id desc), '{}')
        into v_jids, v_objets
        from (select j.id, j.le,
                     case j.section
                       when 'produits' then coalesce(j.details ->> 'nom',
                              (select p.nom from public.produits p where p.id = droits.uuid_ou_null(j.details ->> 'id')))
                       when 'exposant_options' then coalesce(
                              (select o.libelle from public.options_catalogue o where o.code = j.details ->> 'option_code'),
                              j.details ->> 'option_code')
                       when 'documents' then coalesce(j.details ->> 'nom_original',
                              (select d.nom_original from public.documents d where d.id = droits.uuid_ou_null(j.details ->> 'id')))
                       when 'document_ajouter' then j.details ->> 'nom_original'
                       when 'emplacements' then j.details ->> 'num'
                       when 'relances' then coalesce(j.details ->> 'objet', j.details ->> 'motif')
                       when 'demandes' then left(j.details ->> 'texte', 120)
                       when 'acces_exposant' then j.details ->> 'email'
                       when 'signatures' then coalesce(
                              (select s.titre from public.documents_a_signer s where s.id = droits.uuid_ou_null(j.details ->> 'document_id')),
                              j.details ->> 'code')
                     end as objet
                from public.journal j
               where j.exposant_id = v_id
               order by j.le desc, j.id desc
               limit v_lim) x;
    end if;
  end if;

  if not v_ok then
    raise exception 'Accès refusé : vous ne pouvez pas voir l''historique de cette fiche.' using errcode = '42501';
  end if;
  if v_id is null and v_txt is null then
    raise exception 'Fiche introuvable.' using errcode = 'P0002';
  end if;

  v_montants := v_secrete or droits.peut('compta', 'lecture')
                or (v_fiche = 'artiste' and droits.peut('artistes_contrats', 'lecture'));

  -- Une ligne réduite (élément parti vers une autre fiche, ou sorti des catégories lisibles) : « modification »,
  -- son identifiant et le champ qui l'a fait partir, rien d'autre
  return query
    select j.id, j.le,
           case when v_complet or j.qui = v_moi then j.qui end,
           droits.journal_qui_nom(j.qui, v_complet or j.qui = v_moi),
           r.act, j.section,
           droits.journal_quoi(j.section, r.act, r.det, ch.champs),
           case when v_montants then c.objet else droits.journal_texte_sans_montant(c.objet) end,
           ch.champs,
           case when v_montants then r.det else droits.journal_sans_montants(r.det) end
      from unnest(coalesce(v_jids, '{}'), coalesce(v_objets, '{}'), coalesce(v_reduits, '{}'))
             with ordinality as c(jid, objet, reduit, n)
      join public.journal j on j.id = c.jid
      cross join lateral (
        select case when c.reduit is null then j.action else 'modification' end as act,
               case when c.reduit is not null
                      then jsonb_strip_nulls(jsonb_build_object('id', j.details -> 'id', 'champs', jsonb_build_array(c.reduit)))
                    when v_complet then j.details
                    else droits.journal_sans_auteurs(j.details) end as det) r
      cross join lateral (select droits.journal_champs(j.section, r.act, r.det) as champs) ch
     order by c.n;
end;
$$;

-- ===========================================================================
-- 6. Droits explicites (anon : rien). Les aides internes ne sont appelées que par journal_fiche et les déclencheurs.
-- ===========================================================================
revoke execute on function droits.journal_cle_montant(text), droits.journal_texte_sans_montant(text),
  droits.journal_sans_montants(jsonb), droits.journal_sans_auteurs(jsonb), droits.journal_ligne(),
  droits.journal_qui_nom(text, boolean), droits.journal_champs(text, text, jsonb), droits.journal_champ_libelle(text),
  droits.journal_quoi(text, text, jsonb, text[]), droits.journal_lignes_enfants(text, uuid)
  from public, anon, authenticated;
revoke execute on function public.journal_fiche(text, text, int) from public, anon;
grant execute on function public.journal_fiche(text, text, int) to authenticated;
grant execute on function droits.journal_cle_montant(text), droits.journal_texte_sans_montant(text),
  droits.journal_sans_montants(jsonb), droits.journal_sans_auteurs(jsonb), droits.journal_ligne(),
  droits.journal_qui_nom(text, boolean), droits.journal_champs(text, text, jsonb), droits.journal_champ_libelle(text),
  droits.journal_quoi(text, text, jsonb, text[]), droits.journal_lignes_enfants(text, uuid),
  public.journal_fiche(text, text, int) to service_role;
