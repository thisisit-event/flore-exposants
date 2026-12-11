-- Raccourcis : un raccourci peut viser une fiche précise d'un onglet (ex. la fiche du partenaire « afdiag »).
-- cible vide : tout l'onglet. Demande de Morgan du 11/12/2026 (lien de travail rangé dans le dossier d'un partenaire).
alter table public.raccourcis add column if not exists cible text
  check (cible is null or cible ~ '^[a-z0-9][a-z0-9-]{0,59}$');
