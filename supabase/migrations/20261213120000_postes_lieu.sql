-- FLORE 2027 · QG · Opérations jour J : lieu précis d'un poste, espaces de la scène et des coulisses
-- Onglet « Opérations jour J » (rubrique equipes) : chaque poste dit où se trouve la personne (espace + lieu précis),
-- qui y est placé et qui est arrivé. Le placement et le pointage restent faits par equipes_affecter, equipes_retirer et
-- benevole_pointer (aucun droit d'écriture directe sur affectations). Aucune donnée ici.

alter table public.postes
  add column lieu text check (lieu is null or char_length(btrim(lieu)) between 1 and 160);

comment on column public.postes.lieu is
  'Lieu précis du poste dans son espace (ex. « entrée nord, table 2 ») : affiché dans les Opérations jour J.';

alter table public.postes drop constraint postes_espace_check;
alter table public.postes add constraint postes_espace_check
  check (espace in ('hall_a', 'hall_b', 'accueil', 'auditorium', 'scene', 'backstage', 'parvis', 'parking', 'exterieur'));
