-- Moyens de communication du jour J : numéro du talkie (T01 à T12, Motorola) ou du casque (C01 à C06, Holyland)
-- porté par une personne. Un numéro ne peut être porté que par une seule personne.
-- Les droits restent ceux de la table personnes (RLS existante, rubrique équipes).
alter table public.personnes add column if not exists radio text;
alter table public.personnes drop constraint if exists personnes_radio_format;
alter table public.personnes add constraint personnes_radio_format
  check (radio is null or radio ~ '^(T(0[1-9]|1[0-2])|C0[1-6])$');
create unique index if not exists personnes_radio_unique on public.personnes (radio) where radio is not null;
comment on column public.personnes.radio is 'Talkie T01-T12 (Motorola) ou casque C01-C06 (Holyland) porté le jour J.';
