-- FLORE 2027 · QG · Verrous exposants et profil de la personne connectée (12/12/2026)
-- Chantier « optimisation totale » du QG. Pourquoi : deux règles de Morgan n'existaient que dans l'écran du QG,
-- et un clic suffisait à les contourner (audit du 11/12 : lien « Ouvrir l'accès » en 1 clic pour le comité,
-- interrupteur « Fiche sur le site FLORE » actif dans « Voir comme l'exposant »). La règle passe dans la base.
--
--   parametres.ouverture_exposants   faux par défaut : feu vert de Morgan pour ouvrir les espaces exposants.
--                                    Tant qu'il est faux, la base refuse de passer exposants.acces_ouvert à vrai
--                                    (création comprise), pour tout le monde (admin complet, comité, clé secrète),
--                                    sauf pour une fiche de test (slug « test » ou « test-… »). Aucun accès déjà
--                                    ouvert n'est fermé. Seul l'admin complet change ce réglage (règle existante
--                                    parametres_modif_admin) ; chaque changement est au journal (parametres_journal).
--   fiche_publique_publier(id)       refuse une fiche qui n'est pas prête : nom affiché manquant, emplacement non payé
--                                    (facture_ticket <> 'payee'), document reçu non vérifié ou à refaire, aucun
--                                    produit, produits non vérifiés (produits_verifies_le vide), structure refusée
--                                    ou désistée. Le message liste tout ce qui manque ; la mise à jour d'une fiche
--                                    déjà en ligne suit la même règle (la version publiée reste en ligne).
--                                    fiche_publique_retirer(id) reste toujours possible.
--   mon_profil()                     e-mail, nom, fonction et admin complet (oui ou non) de la personne connectée,
--                                    pour le bloc utilisateur du QG (au lieu de « Comité » pour tous).
--   admins                           lisible par l'admin complet seulement (avant : toute personne qui lit les
--                                    exposants voyait e-mail, nom et rôle des admins). Les fonctions qui lisent
--                                    admins sont toutes SECURITY DEFINER : elles ne changent pas.
--
-- Aucun e-mail n'est envoyé par cette migration. Rien pour anon. Aucune donnée réelle (dépôt public).

-- ===========================================================================
-- 1. Feu vert d'ouverture des espaces exposants
-- ===========================================================================
alter table public.parametres
  add column if not exists ouverture_exposants boolean not null default false;

comment on column public.parametres.ouverture_exposants is
  'Feu vert de Morgan pour ouvrir les espaces exposants. Faux : la base refuse acces_ouvert = vrai, sauf fiches de test (slug « test » ou « test-… »). Ne ferme aucun accès déjà ouvert. Réglé par l''admin complet seulement.';

-- Fiche de test : slug « test » ou commençant par « test- » (en production : test-expo).
-- Plus strict que « commence par test » : une vraie structure au nom de « Testa… » n'en profite pas.
create or replace function prive.est_fiche_test(p_slug text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(p_slug ~ '^test(-|$)', false)
$$;

create or replace function prive.exposants_ouverture_verrou()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Seuls comptent : une ouverture (création ouverte, ou fermé vers ouvert), ou une fiche de test ouverte
  -- qui perd son slug de test (sinon on ouvrirait une vraie fiche en la renommant).
  if new.acces_ouvert
     and not prive.est_fiche_test(new.slug)
     and (tg_op = 'INSERT' or not old.acces_ouvert or prive.est_fiche_test(old.slug))
     and not coalesce((select p.ouverture_exposants from public.parametres p where p.id), false) then
    raise exception 'Ouverture des espaces exposants : en attente du feu vert de Morgan.'
      using errcode = '42501',
            hint = 'Seules les fiches de test (slug test-…) s''ouvrent avant le feu vert. Les accès déjà ouverts restent ouverts.';
  end if;
  return new;
end;
$$;
revoke execute on function prive.est_fiche_test(text), prive.exposants_ouverture_verrou() from public, anon, authenticated;

-- Après exposants_normaliser (ordre alphabétique des déclencheurs) : acces_ouvert n'est jamais nul ici
drop trigger if exists exposants_ouverture_verrou on public.exposants;
create trigger exposants_ouverture_verrou before insert or update on public.exposants
  for each row execute function prive.exposants_ouverture_verrou();

-- ===========================================================================
-- 2. Mise en ligne de la fiche publique : seulement une fiche prête
-- ===========================================================================
-- Ce qui manque pour mettre la fiche en ligne, dans l'ordre où le comité le traite : [{code, texte}]
create or replace function prive.fiche_publique_manques(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  e         public.exposants;
  v_recus   integer;
  v_refaire integer;
  v_prods   integer;
  v_manques jsonb := '[]'::jsonb;
begin
  select * into e from public.exposants where id = p_id;
  if not found then
    return null;
  end if;
  select count(*) filter (where d.etat = 'recu'), count(*) filter (where d.etat = 'a_refaire')
    into v_recus, v_refaire
    from public.documents d
   where d.exposant_id = p_id;
  select count(*) into v_prods from public.produits x where x.exposant_id = p_id;

  if e.etape in ('refuse', 'desiste') then
    v_manques := v_manques || jsonb_build_object('code', 'structure_inactive', 'texte',
      case e.etape when 'refuse' then 'la structure est refusée' else 'la structure s''est désistée' end);
  end if;
  if nullif(btrim(e.nom_affiche), '') is null then
    v_manques := v_manques || jsonb_build_object('code', 'nom', 'texte', 'le nom affiché manque');
  end if;
  if e.facture_ticket is distinct from 'payee' then
    v_manques := v_manques || jsonb_build_object('code', 'emplacement_non_paye', 'texte', 'l''emplacement n''est pas payé');
  end if;
  if v_recus > 0 then
    v_manques := v_manques || jsonb_build_object('code', 'documents_a_verifier', 'nombre', v_recus, 'texte',
      v_recus || case when v_recus > 1 then ' documents reçus à vérifier' else ' document reçu à vérifier' end);
  end if;
  if v_refaire > 0 then
    v_manques := v_manques || jsonb_build_object('code', 'documents_a_refaire', 'nombre', v_refaire, 'texte',
      v_refaire || case when v_refaire > 1 then ' documents à refaire' else ' document à refaire' end);
  end if;
  if v_prods = 0 then
    v_manques := v_manques || jsonb_build_object('code', 'aucun_produit', 'texte', 'aucun produit déclaré');
  elsif e.produits_verifies_le is null then
    v_manques := v_manques || jsonb_build_object('code', 'produits_non_verifies', 'texte', 'les produits ne sont pas vérifiés');
  end if;
  return v_manques;
end;
$$;
revoke execute on function prive.fiche_publique_manques(uuid) from public, anon, authenticated;

-- Publier (ou mettre à jour) la fiche publique : mêmes droits qu'avant, plus la règle « fiche prête »
create or replace function public.fiche_publique_publier(p_exposant_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui     text := coalesce(public.email_connecte(), 'claude');
  v_en_ligne boolean;
  v_manques jsonb;
  v_contenu jsonb;
begin
  if p_exposant_id is null or not public.peut_modifier_exposant(p_exposant_id) then
    raise exception 'Action réservée à l''équipe FLORE qui suit cet exposant.' using errcode = '42501';
  end if;
  select e.fiche_site_active into v_en_ligne from public.exposants e where e.id = p_exposant_id for update;
  if not found then
    raise exception 'Cette structure n''existe plus.';
  end if;
  v_manques := prive.fiche_publique_manques(p_exposant_id);
  if jsonb_array_length(v_manques) > 0 then
    raise exception '%',
      case when v_en_ligne
           then 'La fiche en ligne ne peut pas être mise à jour : '
           else 'La fiche ne peut pas être mise en ligne : ' end
      || (select string_agg(m ->> 'texte', ', ' order by o) from jsonb_array_elements(v_manques) with ordinality as t(m, o))
      || '.'
      || case when v_en_ligne then ' La version déjà publiée reste en ligne.' else '' end
      using errcode = 'P0001',
            detail = jsonb_build_object('manques', v_manques)::text;
  end if;
  v_contenu := prive.contenu_public(p_exposant_id);
  perform set_config('flore.qui', v_qui, true);
  perform set_config('flore.publication', 'oui', true);
  update public.exposants
     set fiche_site_active = true, fiche_publique = v_contenu, fiche_publique_le = now(), fiche_publique_par = v_qui
   where id = p_exposant_id;
  perform set_config('flore.publication', '', true);
  return jsonb_build_object('active', true, 'le', now(), 'modifiee', false);
end;
$$;
revoke execute on function public.fiche_publique_publier(uuid) from public, anon;
grant execute on function public.fiche_publique_publier(uuid) to authenticated;

comment on function public.fiche_publique_publier(uuid) is
  'Met en ligne (ou à jour) l''instantané public d''une fiche. Écriture sur l''exposant requise. Refusé tant que la fiche n''est pas prête : nom affiché, emplacement payé, aucun document reçu non vérifié ni à refaire, au moins un produit, produits vérifiés, structure ni refusée ni désistée. Le détail de l''erreur donne la liste {manques: [{code, texte}]}.';

-- ===========================================================================
-- 3. Profil de la personne connectée (bloc utilisateur du QG)
-- ===========================================================================
create or replace function public.mon_profil()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case when public.email_connecte() is null then null else
           jsonb_build_object(
             'email',    public.email_connecte(),
             'nom',      coalesce((select m.nom from public.membres m where m.email = public.email_connecte()),
                                  (select a.nom from public.admins a where a.email = public.email_connecte() and a.role = 'admin')),
             'fonction', (select m.fonction from public.membres m where m.email = public.email_connecte()),
             'admin',    public.est_admin_complet())
         end
$$;
revoke execute on function public.mon_profil() from public, anon;
grant execute on function public.mon_profil() to authenticated;

comment on function public.mon_profil() is
  'Profil de la personne connectée : {email, nom, fonction, admin}. nom : membres, sinon admins (admin complet) ; fonction : membres ; admin : admin complet. Nul sans compte connecté. Rien sur les autres personnes.';

-- ===========================================================================
-- 4. Table admins : lisible par l'admin complet seulement
-- ===========================================================================
drop policy if exists admins_lecture_admin on public.admins;
create policy admins_lecture_admin on public.admins for select to authenticated using (public.est_admin_complet());
