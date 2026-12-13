-- Classement au feu M1 : posé là où il a un sens (demande de Morgan du 13/12/2026)
-- Avant : une case dans Mes engagements, cochée par tous, même par un exposant qui n'apporte qu'une caisse.
-- Après : dans Ma logistique, juste sous « Ce que vous apportez », et seulement si l'exposant apporte des nappes,
-- une décoration, une enseigne ou un kakémono (condition « contient » sur la réponse `materiel`).
-- Même identifiant (classement_m1) : les réponses déjà données restent valables. Données seulement, aucune structure.
-- Sans effet si le formulaire n'a pas de question classement_m1.
update public.parametres p
   set formulaire = (
     select jsonb_agg(
              case when f.q ->> 'id' = 'classement_m1'
                   then jsonb_build_object(
                     'id', 'classement_m1',
                     'section', 'logistique',
                     'bloc', 'materiel',
                     'type', 'case',
                     'obligatoire', true,
                     'si', jsonb_build_object('champ', 'materiel', 'contient', jsonb_build_array('nappes', 'deco', 'enseigne')),
                     'libelle', 'Mes nappes, tissus, décors, enseigne ou kakémono sont classés au feu M1 (ou classe B en norme européenne), et j''en garde la preuve sur mon stand : étiquette, facture ou certificat.',
                     'aide', 'Pourquoi : dans un hall plein de monde, un tissu qui s''enflamme est le premier risque d''incendie. Le jour J, un élément sans preuve est retiré, votre stand reste ouvert. Une nappe en coton ordinaire n''est pas M1 : cherchez la mention « M1 » à l''achat, ou un spray ignifugeant vendu avec son attestation.')
                   else f.q end
              -- juste après « Ce que vous apportez » (materiel), dont elle dépend
              order by case when f.q ->> 'id' = 'classement_m1'
                            then coalesce((select m.n from jsonb_array_elements(p.formulaire) with ordinality m(q, n) where m.q ->> 'id' = 'materiel'), f.n) + 0.5
                            else f.n end)
       from jsonb_array_elements(p.formulaire) with ordinality f(q, n))
 where exists (select 1 from jsonb_array_elements(p.formulaire) f where f ->> 'id' = 'classement_m1');
