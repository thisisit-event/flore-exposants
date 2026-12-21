-- Accréditations des exposants à place offerte (accord de Morgan du 21/12/2026, Tableau de bord, question 43).
-- Une place offerte (« offert », Cocon seulement, sans facture) est confirmée par FLORE comme une place payée :
-- ses personnes déclarées reçoivent leurs accréditations de la même façon, au même moment.
-- 1. droits.accreditations_voulues : la source « exposants » prend facture_ticket in ('payee', 'offert').
--    Le reste de la fonction est repris à l'identique de 20261212010000_qg_equipes (vérifié sur la production le 21/12).
-- 2. Déclencheur accreditations_exposants : suit aussi la colonne espace. Quitter le Cocon remet « offert » à
--    « a_faire » (prive.exposants_statut) sans que facture_ticket soit dans l'UPDATE : sans espace dans la liste,
--    les accréditations resteraient.
-- 3. Mise à jour immédiate de la source « exposants ».

create or replace function droits.accreditations_voulues(p_source text)
returns table (source text, source_id text, source_cle text, type text, nom text, structure text, role text, zones text[])
language sql
stable
security definer
set search_path = ''
as $$
  -- Artistes confirmés : l'artiste, puis chaque accompagnant nommé (onglet Artistes, logistique)
  select 'artistes', a.id::text, 'artiste', 'artiste', left(btrim(a.nom), 160), null::text, 'Artiste',
         droits.accreditations_zones(array['type:artiste'])
    from public.artistes a
   where p_source = 'artistes' and a.statut in ('confirme', 'contrat_signe')
  union all
  select distinct on (x.artiste_id, x.cle) 'artistes', x.artiste_id::text, x.cle, 'artiste', x.nom, x.artiste, x.role,
         droits.accreditations_zones(array['accompagnant:' || x.zone])
    from (select a.id artiste_id, left(btrim(a.nom), 200) artiste,
                 'accompagnant:' || left(lower(btrim(p.v ->> 'nom')), 160) cle,
                 left(btrim(p.v ->> 'nom'), 160) nom,
                 left(nullif(btrim(p.v ->> 'role'), ''), 120) role,
                 case when p.v ->> 'zone' in ('loges', 'backstage', 'scene') then p.v ->> 'zone' else 'loges' end zone
            from public.artistes a
            join public.artistes_logistique l on l.artiste_id = a.id
           cross join lateral jsonb_array_elements(l.accompagnants_liste) as p(v)
           where p_source = 'artistes' and a.statut in ('confirme', 'contrat_signe')
             and jsonb_typeof(p.v) = 'object' and nullif(btrim(p.v ->> 'nom'), '') is not null) x
  union all
  -- Équipes, tables natives (après la bascule) : les personnes acceptées seulement, quel que soit leur type.
  -- Zones : type, rôle (statut:Bureau…), équipe de la personne et équipe de chacun de ses postes (codes stables).
  select 'equipes', pn.id::text, 'personne', pn.acc_type, pn.nom_complet, left(e.nom, 200), pn.role,
         droits.accreditations_zones(array['type:' || pn.acc_type, 'statut:' || pn.role, 'equipe:' || coalesce(e.code, '')]
           || array(select 'equipe:' || pe.code
                      from public.affectations af
                      join public.postes po on po.id = af.poste_id
                      join public.equipes pe on pe.id = po.equipe_id
                     where af.personne_id = pn.id))
    from (select x.id, x.equipe_id,
                 case when x.type = 'benevole' then 'benevole' else 'equipe' end acc_type,
                 left(btrim(concat_ws(' ', x.prenom, x.nom)), 160) nom_complet,
                 droits.personne_role(x.type) role
            from public.personnes x
           where p_source = 'equipes' and droits.equipes_natives() and droits.personne_active(x.statut)) pn
    left join public.equipes e on e.id = pn.equipe_id
  union all
  -- Équipes, ancien outil (outils_docs), tant que la reprise n'a pas eu lieu : chaque profil, zones selon son statut,
  -- son équipe et ses postes
  select 'equipes', pr.doc_id, 'profil', pr.type, pr.nom, left(e.donnees ->> 'nom', 200), pr.statut,
         droits.accreditations_zones(array['type:' || pr.type, 'statut:' || coalesce(pr.statut, ''), 'equipe:' || coalesce(pr.equipe, '')]
           || array(select 'equipe:' || (po.donnees ->> 'equipeId')
                      from public.outils_docs po
                     where po.outil = 'equipes' and po.chemin = 'postes'
                       and jsonb_typeof(po.donnees -> 'profilIds') = 'array'
                       and po.donnees -> 'profilIds' ? pr.doc_id))
    from (select d.doc_id,
                 case when btrim(d.donnees ->> 'statut') ilike 'b_n_vole' then 'benevole' else 'equipe' end type,
                 left(btrim(concat_ws(' ', nullif(btrim(d.donnees ->> 'prenom'), ''), nullif(btrim(d.donnees ->> 'nom'), ''))), 160) nom,
                 left(nullif(btrim(d.donnees ->> 'statut'), ''), 120) statut,
                 nullif(d.donnees ->> 'equipeId', '') equipe
            from public.outils_docs d
           where p_source = 'equipes' and not droits.equipes_natives() and d.outil = 'equipes' and d.chemin = 'profils') pr
    left join public.outils_docs e on e.outil = 'equipes' and e.chemin = 'equipes' and e.doc_id = pr.equipe
   where pr.nom <> ''
  union all
  -- Exposants dont la place est confirmée, payée ou offerte (Cocon) : une accréditation par personne déclarée sur le stand
  select distinct on (x.exposant_id, x.cle) 'exposants', x.exposant_id::text, x.cle, 'exposant', x.nom, x.structure, x.role,
         droits.accreditations_zones(array['type:exposant'])
    from (select e.id exposant_id,
                 'personne:' || left(lower(btrim(concat_ws(' ', nullif(btrim(p.v ->> 'prenom'), ''), nullif(btrim(p.v ->> 'nom'), '')))), 160) cle,
                 left(btrim(concat_ws(' ', nullif(btrim(p.v ->> 'prenom'), ''), nullif(btrim(p.v ->> 'nom'), ''))), 160) nom,
                 left(coalesce(nullif(btrim(e.nom_affiche), ''), nullif(btrim(e.raison_sociale), ''), e.slug), 200) structure,
                 case when nullif(btrim(e.numero_emplacement), '') is not null then left('Stand ' || btrim(e.numero_emplacement), 120) else 'Exposant' end role
            from public.exposants e
           cross join lateral jsonb_array_elements(case when jsonb_typeof(e.equipe) = 'array' then e.equipe else '[]'::jsonb end) as p(v)
           where p_source = 'exposants' and e.facture_ticket in ('payee', 'offert') and e.type_contact = 'exposant'
             and e.etape not in ('refuse', 'desiste') and jsonb_typeof(p.v) = 'object') x
   where x.nom <> ''
$$;

drop trigger if exists accreditations_exposants on public.exposants;
create trigger accreditations_exposants
  after insert or update of equipe, facture_ticket, etape, type_contact, nom_affiche, raison_sociale, numero_emplacement, espace or delete
  on public.exposants
  for each statement execute function droits.accreditations_suivre('exposants');

select droits.accreditations_calculer('exposants');
