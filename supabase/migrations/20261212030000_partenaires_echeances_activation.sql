-- FLORE 2027 · QG · Partenaires : échéances du contrat cochées une à une, activation suivie par un responsable
-- Pourquoi (audit Partenaires et Activations du 11/12/2026) :
--   1. Marquer une échéance du contrat « faite » (facture émise, pièce envoyée) était impossible dans l'écran :
--      l'état vit dans partenaires.donnees.echeances, un JSON qu'il fallait réécrire en entier, au risque d'écraser
--      ce qu'une autre personne venait d'enregistrer. Désormais une fonction coche ou décoche UNE échéance,
--      sous verrou, et le note au journal. Un encaissement ne se coche jamais ici : le BP 2027 fait foi.
--   2. Un responsable de partenaire (event manager) ne pouvait ni lire ni remplir la mise en place du jour J et les
--      conférences de son partenaire : outils_docs suivait les droits de toute la rubrique Partenaires, montants compris.
--      Désormais un accès ciblé sur un partenaire suffit, sans montant et sans les autres partenaires.
--
--   Identifiant d'échéance   chaque échéance (objet de donnees.echeances) reçoit un « id » stable (ech-xxxxxxxxxx),
--                            posé par un déclencheur à l'ajout ou à la modification, gardé ensuite ; les échéances
--                            existantes le reçoivent ici. Rien d'autre ne change dans le JSON.
--   partenaire_echeance_marquer(partenaire, echeance, fait)
--                            partenaire = id ou slug ; écriture sur ce partenaire (peut('partenaires', 'ecriture', slug)) ;
--                            seules les échéances « à faire par FLORE » (sens flore) et « à faire par le partenaire »
--                            (sens partenaire) se cochent ; fait = vrai ajoute fait, fait_le, fait_par ; fait = faux
--                            les retire (à refaire) ; aucun autre champ, aucune autre échéance, aucun montant touché.
--   Activation d'un partenaire
--                            mise en place (outils_docs, outil « partenaires », chemin mise_en_place) et conférences
--                            (chemin conferences), rangées par donnees.partenaire = id du partenaire : lecture et écriture
--                            avec un accès sur CE partenaire, dans la rubrique Activations (cible = slug, ce que propose
--                            l'onglet Accès : « Activations : <slug> ») ou Partenaires (cible = slug).
--                            « Activations : <slug> » ne lit ni la table partenaires, ni les contrats, ni les livrables,
--                            ni le BP : seulement l'activation de son partenaire et sa carte par partenaires_activations().
--   partenaires_activations() la carte des partenaires dont la personne suit l'activation : nom, palier, formule, statut,
--                            annonce publique, couleur, contact, conférences prévues, droit d'écriture ; jamais de montant,
--                            de règle du contrat, d'échéance, de note ni de document.
-- Aucune donnée ici (dépôt public). Rien pour anon. Personne n'a de nouvel accès tant que Morgan ne l'a pas donné
-- dans l'onglet Accès ; donner un accès n'envoie rien.

-- ===========================================================================
-- 1. Un identifiant stable pour chaque échéance du contrat
-- ===========================================================================
create or replace function droits.partenaires_echeances_ids()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_liste  jsonb := new.donnees -> 'echeances';
  v_res    jsonb := '[]'::jsonb;
  v_vus    text[] := '{}';
  v_e      jsonb;
  v_id     text;
  v_change boolean := false;
begin
  if jsonb_typeof(v_liste) is distinct from 'array' then
    return new;
  end if;
  for v_e in select t.e from jsonb_array_elements(v_liste) with ordinality as t(e, n) order by t.n loop
    if jsonb_typeof(v_e) = 'object' then
      v_id := nullif(btrim(coalesce(v_e ->> 'id', '')), '');
      -- Absent, en double ou trop long : un nouvel identifiant, jamais déjà pris dans la liste
      if v_id is null or v_id = any (v_vus) or char_length(v_id) > 60 then
        loop
          v_id := 'ech-' || left(replace(gen_random_uuid()::text, '-', ''), 10);
          exit when not (v_id = any (v_vus))
                and not exists (select 1 from jsonb_array_elements(v_liste) as y(e) where y.e ->> 'id' = v_id);
        end loop;
        v_e := v_e || jsonb_build_object('id', v_id);
        v_change := true;
      end if;
      v_vus := v_vus || v_id;
    end if;
    v_res := v_res || jsonb_build_array(v_e);
  end loop;
  if v_change then
    new.donnees := jsonb_set(new.donnees, '{echeances}', v_res);
  end if;
  return new;
end;
$$;

create trigger partenaires_echeances_ids before insert or update of donnees on public.partenaires
  for each row execute function droits.partenaires_echeances_ids();

-- Les échéances déjà en base reçoivent leur identifiant (le journal note la modification, auteur « claude »)
update public.partenaires
   set donnees = donnees
 where jsonb_typeof(donnees -> 'echeances') = 'array'
   and exists (select 1 from jsonb_array_elements(donnees -> 'echeances') as e(x)
                where jsonb_typeof(e.x) = 'object' and coalesce(btrim(e.x ->> 'id'), '') = '');

-- ===========================================================================
-- 2. Cocher ou décocher une échéance, sans réécrire tout le JSON
-- ===========================================================================
create or replace function public.partenaire_echeance_marquer(p_partenaire text, p_echeance text, p_fait boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui text := coalesce(public.email_connecte(), nullif(current_setting('flore.qui', true), ''), 'claude');
  v_cle text := lower(btrim(coalesce(p_partenaire, '')));
  v_p   public.partenaires;
  v_idx integer;
  v_e   jsonb;
  v_n   jsonb;
begin
  if p_fait is null then
    raise exception 'Indiquez si l''échéance est faite ou à refaire.' using errcode = '22023';
  end if;

  -- La ligne est verrouillée jusqu'à la fin : deux coches simultanées ne s'écrasent pas
  select * into v_p
    from public.partenaires p
   where p.id = droits.uuid_ou_null(v_cle) or p.slug = v_cle
   for update;
  if not found then
    if droits.peut('partenaires', 'ecriture') then
      raise exception 'Partenaire introuvable.' using errcode = 'P0002';
    end if;
    raise exception 'Accès refusé : il faut l''écriture sur ce partenaire.' using errcode = '42501';
  end if;
  if not droits.peut('partenaires', 'ecriture', v_p.slug) then
    raise exception 'Accès refusé : il faut l''écriture sur ce partenaire.' using errcode = '42501';
  end if;

  select (t.n - 1)::integer, t.e into v_idx, v_e
    from jsonb_array_elements(case when jsonb_typeof(v_p.donnees -> 'echeances') = 'array'
                                   then v_p.donnees -> 'echeances' else '[]'::jsonb end) with ordinality as t(e, n)
   where jsonb_typeof(t.e) = 'object'
     and t.e ->> 'id' = btrim(coalesce(p_echeance, ''))
   order by t.n
   limit 1;
  if v_idx is null then
    raise exception 'Échéance introuvable : la fiche a changé, rechargez-la.' using errcode = 'P0002';
  end if;
  if v_e ->> 'sens' = 'encaissement' then
    raise exception 'Un encaissement ne se coche pas ici : le BP 2027 fait foi.' using errcode = '42501';
  end if;
  if coalesce(v_e ->> 'sens', '') not in ('flore', 'partenaire') then
    raise exception 'Seules les échéances à faire par FLORE ou par le partenaire se cochent.' using errcode = '22023';
  end if;

  -- Déjà dans l'état demandé : rien n'est écrit, rien n'est noté
  if coalesce(v_e -> 'fait' = 'true'::jsonb, false) = p_fait then
    return v_e;
  end if;

  if p_fait then
    v_n := v_e || jsonb_build_object('fait', true, 'fait_le', to_jsonb(now()), 'fait_par', v_qui);
  else
    v_n := v_e - 'fait' - 'fait_le' - 'fait_par';
  end if;

  perform set_config('flore.qui', v_qui, true);
  update public.partenaires
     set donnees = jsonb_set(donnees, array['echeances', v_idx::text], v_n)
   where id = v_p.id;

  -- Journal lisible (section partenaires : admin complet seulement), en plus de la ligne du déclencheur commun
  insert into public.journal (exposant_id, qui, action, section, details)
  values (null, v_qui, case when p_fait then 'echeance_faite' else 'echeance_a_refaire' end, 'partenaires',
          jsonb_strip_nulls(jsonb_build_object(
            'id', v_p.id, 'slug', v_p.slug, 'nom', v_p.nom,
            'echeance', v_e ->> 'id', 'date', v_e ->> 'date', 'quoi', v_e ->> 'quoi',
            'sens', v_e ->> 'sens', 'article', v_e ->> 'article')));

  return v_n;
end;
$$;

-- ===========================================================================
-- 3. Activation d'un partenaire : mise en place et conférences avec un accès ciblé
-- ===========================================================================

-- Le document (donnees.partenaire = id du partenaire) relève-t-il d'un partenaire sur lequel la personne a ce niveau,
-- par la rubrique Partenaires ou Activations (toute la rubrique ou ce partenaire) ? Identifiant illisible : non.
create or replace function droits.partenaire_activation_permis(p_partenaire text, p_niveau text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.partenaires p
                  where p.id = droits.uuid_ou_null(p_partenaire)
                    and (droits.peut('partenaires', p_niveau, p.slug) or droits.peut('activations', p_niveau, p.slug)))
$$;

-- Règles ajoutées (permissives : elles s'ajoutent à celles de qg_outils, qui restent pour toute la rubrique).
-- Seulement l'outil « partenaires », seulement ses chemins mise_en_place et conferences ; un document ne change
-- jamais de partenaire vers un partenaire hors de portée (vérifié avant ET après la modification).
create policy outils_docs_activation_lecture on public.outils_docs for select to authenticated
  using (outil = 'partenaires' and chemin in ('mise_en_place', 'conferences')
         and droits.partenaire_activation_permis(donnees ->> 'partenaire', 'lecture'));
create policy outils_docs_activation_ajout on public.outils_docs for insert to authenticated
  with check (outil = 'partenaires' and chemin in ('mise_en_place', 'conferences')
              and droits.partenaire_activation_permis(donnees ->> 'partenaire', 'ecriture'));
create policy outils_docs_activation_modif on public.outils_docs for update to authenticated
  using (outil = 'partenaires' and chemin in ('mise_en_place', 'conferences')
         and droits.partenaire_activation_permis(donnees ->> 'partenaire', 'ecriture'))
  with check (outil = 'partenaires' and chemin in ('mise_en_place', 'conferences')
              and droits.partenaire_activation_permis(donnees ->> 'partenaire', 'ecriture'));
create policy outils_docs_activation_suppr on public.outils_docs for delete to authenticated
  using (outil = 'partenaires' and chemin in ('mise_en_place', 'conferences')
         and droits.partenaire_activation_permis(donnees ->> 'partenaire', 'ecriture'));

-- La carte des partenaires suivis, sans montant : ce qu'il faut pour travailler l'activation, rien de plus
create or replace function public.partenaires_activations()
returns table (id uuid, slug text, nom text, palier text, formule text, statut text, annonce_publique boolean,
               couleur text, contact_nom text, contact_email text, conferences boolean, ecriture boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.slug, p.nom, p.palier, p.formule, p.statut, p.annonce_publique, p.couleur,
         p.contact_nom, p.contact_email,
         coalesce(p.donnees -> 'conferences' = 'true'::jsonb, false),
         droits.peut('partenaires', 'ecriture', p.slug) or droits.peut('activations', 'ecriture', p.slug)
    from public.partenaires p
   where droits.peut('partenaires', 'lecture', p.slug) or droits.peut('activations', 'lecture', p.slug)
   order by p.ordre, p.nom
$$;

-- ===========================================================================
-- 4. Droits explicites (anon : rien)
-- ===========================================================================
revoke execute on function droits.partenaires_echeances_ids() from public, anon, authenticated;
revoke execute on function droits.partenaire_activation_permis(text, text),
  public.partenaire_echeance_marquer(text, text, boolean),
  public.partenaires_activations() from public, anon;
grant execute on function droits.partenaire_activation_permis(text, text),
  public.partenaire_echeance_marquer(text, text, boolean),
  public.partenaires_activations() to authenticated;
grant execute on function droits.partenaires_echeances_ids(), droits.partenaire_activation_permis(text, text),
  public.partenaire_echeance_marquer(text, text, boolean), public.partenaires_activations() to service_role;

-- Temps réel : outils_docs et partenaires sont déjà diffusés (qg_outils, qg_socle_commun) ; les règles ci-dessus
-- s'y appliquent, le responsable ne reçoit que les changements de son partenaire.
