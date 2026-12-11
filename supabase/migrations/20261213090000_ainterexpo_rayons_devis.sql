-- FLORE 2027 · QG · Espace Ainterexpo : deux rayons de plus dans l'onglet « Options », pour y ranger tout le devis du site
-- et pas seulement le matériel de stand (demande de Morgan du 11/12/2026).
--   « espaces » : halls, jour de montage, wifi organisateurs.
--   « scene »   : scène, praticables, gradin, proscénium, blocs électriques de la scène et de la régie.
-- Ces rayons ne correspondent à aucune option exposant : l'écran les marque « Réservée à FLORE ».
-- Les articles et leurs prix sont écrits en base, jamais dans ce dépôt.

alter table public.ainterexpo_articles drop constraint if exists ainterexpo_articles_categorie_check;
alter table public.ainterexpo_articles add constraint ainterexpo_articles_categorie_check
  check (categorie in ('electricite', 'eau', 'froid', 'structure', 'sol_lumiere', 'mobilier', 'services', 'cuisson',
                       'manutention', 'personnel', 'espaces', 'scene'));
