-- FLORE 2027 · Espace exposant · Deux champs internes ne partent plus vers l'exposant
-- PRÉPARÉE LE 26/12/2026, PAS APPLIQUÉE. Attend l'accord de Morgan. (Point ACCES-C5 du 25/12, confort)
--
-- À QUOI ÇA SERT : quand quelqu'un de l'équipe coche « produits vérifiés » ou change un produit, son adresse mail part aussi dans
--   les données envoyées à l'espace de l'exposant (produits_verifies_par, modifie_flore_par). Rien ne l'affiche, mais elle s'y lit.
--   Les deux champs sont vides dans la vraie base au 26/12/2026 : personne n'est concerné, on ferme avant que ça serve.
-- CE QUI NE CHANGE PAS : l'exposant voit toujours la date et « à confirmer » ; le Dashboard lit ces champs dans les tables, comme avant.
--
-- COMMENT LA POSER
--   1. Copier ce fichier dans flore-exposants/supabase/migrations/ et le .mjs du même nom dans flore-exposants/tests/blocs/
--      (si une migration plus récente est déjà appliquée, renommer les deux avec une date plus récente)
--   2. cd /Users/morganspirli/Desktop/flore-exposants && ./scripts/appliquer-migrations.sh        (essais et simulation)
--   3. Vérifier que la simulation ne cite que les fichiers attendus, puis la même commande avec --appliquer
-- COMMENT VÉRIFIER : ouvrir un espace exposant, il s'affiche comme avant.
-- COMMENT REVENIR EN ARRIÈRE : retour-arriere.sql (même dossier). Aucune donnée n'est touchée.
-- Si la fonction a changé depuis le 26/12, la migration s'arrête sans rien écrire.
-- ESSAYÉE le 26/12/2026 sur une copie de la base en mémoire, comptes inventés : défaut reproduit avant, disparu après, retour en arrière
--   à l'identique. Le texte de départ de la fonction est exactement celui de la vraie base (même empreinte). Avec toutes les autres
--   corrections : 3 191 essais réussis, 0 échec. Jamais posée dans la vraie base.

do $$
declare
  v_def  text := pg_get_functiondef('prive.fiche_json(uuid)'::regprocedure);
  v_nouv text;
begin
  v_nouv := replace(v_def, $a$- 'fiche_site_par' - 'fiche_publique' - 'fiche_publique_par'$a$,
                           $a$- 'fiche_site_par' - 'fiche_publique' - 'fiche_publique_par' - 'produits_verifies_par'$a$);
  if v_nouv = v_def then
    raise exception 'prive.fiche_json : liste des champs retirés introuvable, migration à revoir';
  end if;
  v_def := v_nouv;
  v_nouv := replace(v_def, $a$to_jsonb(x) - 'exposant_id' order by x.ordre$a$, $a$to_jsonb(x) - 'exposant_id' - 'modifie_flore_par' order by x.ordre$a$);
  if v_nouv = v_def then
    raise exception 'prive.fiche_json : liste des produits introuvable, migration à revoir';
  end if;
  execute v_nouv;
end;
$$;
