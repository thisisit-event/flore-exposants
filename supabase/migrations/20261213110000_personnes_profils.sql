-- FLORE 2027 · QG · Profil des membres du comité de contrôle (demande de Morgan du 11/12/2026).
-- Le comité FLORE (contrôle sans gluten et sans lactose des exposants, pas l'association) a répondu à un questionnaire
-- « Présentation, disponibilités & cadre de participation ». Chaque réponse devient le profil de la fiche bénévole
-- (table personnes, type « comite ») : même personne, mêmes coordonnées, plus de double saisie.
--
--   personnes_profils  une ligne par personne : les champs utiles au tri (âge, métier, présence les 16 et 17/04,
--                      lien d'intérêts, droit à l'image, photo) et toutes les réponses dans « donnees »
--                      (liste de { s: rubrique, q: question, r: réponse }), jamais recopiées dans le journal.
--   stockage « personnes » (privé) : profils/<personne_id>/<fichier>, la photo autorisée.
--
-- Données personnelles : mêmes droits que les coordonnées des bénévoles (écriture de la rubrique équipes,
-- pour lire comme pour écrire). Rien pour anon. Aucune donnée dans ce dépôt public.

create table if not exists public.personnes_profils (
  personne_id       uuid primary key references public.personnes (id) on delete cascade,
  repondu_le        timestamptz,
  age               smallint check (age is null or age between 0 and 120),
  situation         text check (char_length(situation) <= 200),
  metier            text check (char_length(metier) <= 300),
  structure         text check (char_length(structure) <= 300),
  fonction_affichee text check (char_length(fonction_affichee) <= 300),
  instagram         text check (char_length(instagram) <= 200),
  linkedin          text check (char_length(linkedin) <= 400),
  present_16        text check (char_length(present_16) <= 120),
  present_17        text check (char_length(present_17) <= 120),
  lien_interets     boolean,
  image_nom         boolean,
  image_photo       boolean,
  image_metier      boolean,
  image_instagram   boolean,
  photo_path        text check (photo_path is null or (char_length(photo_path) <= 300 and photo_path ~ '^profils/[0-9a-f-]{36}/[A-Za-z0-9._-]+$')),
  donnees           jsonb not null default '[]'::jsonb
                    check (jsonb_typeof(donnees) = 'array' and octet_length(donnees::text) <= 200000),
  cree_le           timestamptz not null default now(),
  maj_le            timestamptz not null default now(),
  maj_par           text
);

alter table public.personnes_profils enable row level security;
create policy personnes_profils_lecture on public.personnes_profils for select to authenticated
  using ((select public.peut('equipes', 'ecriture')));
create policy personnes_profils_ajout on public.personnes_profils for insert to authenticated
  with check ((select public.peut('equipes', 'ecriture')));
create policy personnes_profils_modif on public.personnes_profils for update to authenticated
  using ((select public.peut('equipes', 'ecriture'))) with check ((select public.peut('equipes', 'ecriture')));
create policy personnes_profils_suppr on public.personnes_profils for delete to authenticated
  using ((select public.peut('equipes', 'ecriture')));
revoke all on table public.personnes_profils from public, anon, authenticated;
grant select, insert, update, delete on public.personnes_profils to authenticated;
grant all on public.personnes_profils to service_role;

create trigger personnes_profils_avant before insert or update on public.personnes_profils
  for each row execute function droits.socle_avant();
create trigger personnes_profils_journal after insert or update or delete on public.personnes_profils
  for each row execute function droits.socle_journal();

-- Photos autorisées : stockage privé, images seulement
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('personnes', 'personnes', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy "flore_personnes_lecture" on storage.objects for select to authenticated
  using (bucket_id = 'personnes' and (select public.peut('equipes', 'ecriture')));
create policy "flore_personnes_envoi" on storage.objects for insert to authenticated
  with check (bucket_id = 'personnes' and (storage.foldername(name))[1] = 'profils' and (select public.peut('equipes', 'ecriture')));
create policy "flore_personnes_modif" on storage.objects for update to authenticated
  using (bucket_id = 'personnes' and (select public.peut('equipes', 'ecriture')))
  with check (bucket_id = 'personnes' and (storage.foldername(name))[1] = 'profils' and (select public.peut('equipes', 'ecriture')));
create policy "flore_personnes_suppr" on storage.objects for delete to authenticated
  using (bucket_id = 'personnes' and (select public.peut('equipes', 'ecriture')));
