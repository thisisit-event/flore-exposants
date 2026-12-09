-- FLORE 2027 · Espace exposant · 4/5 · Fichiers (Storage)
-- Bucket privé « exposants », chemin <exposant_id>/<type>/<fichier>.
-- 10 Mo maximum par fichier, PDF, JPG, PNG, HEIC et HEIF seulement.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('exposants', 'exposants', false, 10485760,
        array['application/pdf', 'image/jpeg', 'image/png', 'image/heic', 'image/heif'])
on conflict (id) do update
  set public             = false,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- L'exposant lit seulement son dossier
create policy "flore_exposant_lit_son_dossier"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'exposants'
    and (storage.foldername(name))[1] = public.mon_exposant_id()::text
  );

-- L'exposant envoie seulement dans son dossier, dans une rubrique connue, avant le verrouillage
create policy "flore_exposant_envoie_dans_son_dossier"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'exposants'
    and (storage.foldername(name))[1] = public.mon_exposant_id()::text
    and (storage.foldername(name))[2] in ('assurance', 'kbis', 'logo', 'photo', 'etiquette', 'presentoir', 'hygiene', 'certification', 'autre')
    and not public.fiche_verrouillee()
  );

-- L'exposant supprime seulement dans son dossier, avant le verrouillage, et jamais un document validé
create policy "flore_exposant_supprime_dans_son_dossier"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'exposants'
    and (storage.foldername(name))[1] = public.mon_exposant_id()::text
    and not public.fiche_verrouillee()
    and not public.document_valide(name)
  );

-- Les admins (et le comité) lisent tout
create policy "flore_admin_lit_tout"
  on storage.objects for select to authenticated
  using (bucket_id = 'exposants' and public.est_admin());

-- Les admins complets gèrent tout (purge RGPD après le festival, par exemple)
create policy "flore_admin_gere_tout"
  on storage.objects for all to authenticated
  using (bucket_id = 'exposants' and public.est_admin_complet())
  with check (bucket_id = 'exposants' and public.est_admin_complet());
