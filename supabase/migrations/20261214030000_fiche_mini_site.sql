-- Fiche exposant publique = mini-site de l'exposant (validé par Morgan le 12/12/2026, « go »).
-- L'exposant renseigne lui-même, depuis son espace :
--   · une photo par produit                      → documents.type 'produit' (100 au plus), produits.photo_document
--   · une photo de couverture                    → documents.type 'couverture' (1 au plus), exposants.couverture_point (point à garder visible)
--   · la couleur de sa fiche (facultative)       → exposants.couleur_fiche (#rrggbb)
--   · où le trouver toute l'année                → exposants.lieu_physique { type, nom, adresse, code_postal, ville, google_maps }
--   · son accord pour figurer dans le Guide      → exposants.guide_accord
-- Jamais d'horaires : FLORE ne les stocke pas et ne les annonce pas (seul le lien Google Maps de l'exposant y mène).
-- Tout passe dans le contenu de la fiche publique (prive.contenu_public), avec la provenance (source) de chaque produit.
-- Aucun envoi, aucun droit nouveau pour anon.

-- ---------------------------------------------------------------------------
-- 1. Nouvelles rubriques de fichiers
-- ---------------------------------------------------------------------------
alter table public.documents drop constraint documents_type_check;
alter table public.documents add constraint documents_type_check
  check (type in ('assurance', 'kbis', 'logo', 'photo', 'etiquette', 'presentoir', 'hygiene', 'certification', 'autre', 'couverture', 'produit'));

drop policy if exists "flore_exposant_envoie_dans_son_dossier" on storage.objects;
create policy "flore_exposant_envoie_dans_son_dossier"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'exposants'
    and (storage.foldername(name))[1] = (public.mon_exposant_id())::text
    and (storage.foldername(name))[2] in ('assurance', 'kbis', 'logo', 'photo', 'etiquette', 'presentoir', 'hygiene', 'certification', 'autre', 'couverture', 'produit')
    and not public.fiche_verrouillee()
  );

drop policy if exists "flore_equipe_envoie_pour_exposant" on storage.objects;
create policy "flore_equipe_envoie_pour_exposant"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'exposants'
    and (storage.foldername(name))[2] in ('assurance', 'kbis', 'logo', 'photo', 'etiquette', 'presentoir', 'hygiene', 'certification', 'autre', 'couverture', 'produit')
    and public.peut_modifier_exposant(droits.uuid_ou_null((storage.foldername(name))[1]))
  );

-- ---------------------------------------------------------------------------
-- 2. Colonnes
-- ---------------------------------------------------------------------------
alter table public.exposants
  add column if not exists couleur_fiche    text check (couleur_fiche ~ '^#[0-9a-f]{6}$'),
  add column if not exists couverture_point text check (couverture_point ~ '^(100|[0-9]{1,2})% (100|[0-9]{1,2})%$'),
  add column if not exists lieu_physique    jsonb not null default '{}'::jsonb
    check (jsonb_typeof(lieu_physique) = 'object' and char_length(lieu_physique::text) <= 2000),
  add column if not exists guide_accord     boolean not null default false;

alter table public.produits
  add column if not exists photo_document uuid references public.documents (id) on delete set null;
create index if not exists produits_photo_document_idx on public.produits (photo_document);

-- ---------------------------------------------------------------------------
-- 3. Nettoyage des valeurs envoyées
-- ---------------------------------------------------------------------------
-- Couleur : #rrggbb en minuscules, sinon rien (la fiche prend alors la couleur du logo)
create or replace function prive.couleur_propre(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when lower(btrim(coalesce(p, ''))) ~ '^#[0-9a-f]{6}$' then lower(btrim(p)) end;
$$;
revoke execute on function prive.couleur_propre(text) from public, anon, authenticated;

-- Point de la couverture à garder visible : « x% y% », sinon rien (centre)
create or replace function prive.point_propre(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when btrim(coalesce(p, '')) ~ '^(100|[0-9]{1,2})% (100|[0-9]{1,2})%$' then btrim(p) end;
$$;
revoke execute on function prive.point_propre(text) from public, anon, authenticated;

-- Lieu toute l'année : types connus, textes bornés, lien Google Maps seulement s'il mène bien à Google Maps (https)
create or replace function prive.lieu_propre(p jsonb)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select case when jsonb_typeof(p) <> 'object' then '{}'::jsonb else jsonb_strip_nulls(jsonb_build_object(
    'type', case when (p ->> 'type') in ('boutique', 'restaurant', 'atelier', 'marches', 'en_ligne', 'magasins') then p ->> 'type' end,
    'nom', public.texte_propre(p ->> 'nom', 120),
    'adresse', public.texte_propre(p ->> 'adresse', 200),
    'code_postal', public.texte_propre(p ->> 'code_postal', 12),
    'ville', public.texte_propre(p ->> 'ville', 120),
    'google_maps', case when public.texte_propre(p ->> 'google_maps', 500)
                             ~ '^https://(www\.google\.[a-z.]+/maps|maps\.google\.[a-z.]+|maps\.app\.goo\.gl|goo\.gl/maps|g\.page)/[^[:space:]]*$'
                        then public.texte_propre(p ->> 'google_maps', 500) end)) end;
$$;
revoke execute on function prive.lieu_propre(jsonb) from public, anon, authenticated;

-- Photo d'un produit : seulement un fichier « produit » de ce même exposant, sinon rien
create or replace function prive.photo_produit(p_exposant uuid, p_doc text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select d.id
    from public.documents d
   where p_doc ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     and d.id = p_doc::uuid
     and d.exposant_id = p_exposant
     and d.type = 'produit';
$$;
revoke execute on function prive.photo_produit(uuid, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Enregistrement (prive.dossier_enregistrer) et fiche publique (prive.contenu_public)
-- ---------------------------------------------------------------------------
do $$
declare
  v_def  text;
  v_neuf text;
begin
  select pg_get_functiondef('prive.dossier_enregistrer(uuid, text, jsonb, boolean)'::regprocedure) into v_def;
  v_neuf := v_def;

  -- Rubriques de fichiers et nombre maximum
  v_neuf := replace(v_neuf,
    E'''hygiene'', ''certification'', ''autre''];',
    E'''hygiene'', ''certification'', ''autre'', ''couverture'', ''produit''];');
  v_neuf := replace(v_neuf,
    E'when ''etiquette'' then 150 else 5 end;',
    E'when ''etiquette'' then 150 when ''couverture'' then 1 when ''produit'' then 100 else 5 end;');

  -- Communication : couleur, point de la couverture, lieu toute l'année, accord Guide
  v_neuf := replace(v_neuf,
    E'autres_liens = case when d ? ''autres_liens'' then prive.liens_propres(d -> ''autres_liens'') else autres_liens end,',
    E'autres_liens = case when d ? ''autres_liens'' then prive.liens_propres(d -> ''autres_liens'') else autres_liens end,\n'
    || E'      couleur_fiche    = case when d ? ''couleur_fiche''    then prive.couleur_propre(d ->> ''couleur_fiche'')  else couleur_fiche end,\n'
    || E'      couverture_point = case when d ? ''couverture_point'' then prive.point_propre(d ->> ''couverture_point'') else couverture_point end,\n'
    || E'      lieu_physique    = case when d ? ''lieu_physique''    then prive.lieu_propre(d -> ''lieu_physique'')      else lieu_physique end,\n'
    || E'      guide_accord     = case when d ? ''guide_accord''     then coalesce((d ->> ''guide_accord'')::boolean, false) else guide_accord end,');

  -- Produits : photo (création et mise à jour)
  v_neuf := replace(v_neuf,
    E'ingredients, emballe, etiquettes, fabrication, conservation)',
    E'ingredients, emballe, etiquettes, fabrication, conservation, photo_document)');
  v_neuf := replace(v_neuf,
    E'then v_item ->> ''conservation'' end);',
    E'then v_item ->> ''conservation'' end,\n                  prive.photo_produit(v_id, v_item ->> ''photo_document''));');
  v_neuf := replace(v_neuf,
    E'else conservation end\n          where id = v_prod_id',
    E'else conservation end,\n'
    || E'            photo_document = case when v_item ? ''photo_document'' then prive.photo_produit(v_id, v_item ->> ''photo_document'') else photo_document end\n'
    || E'          where id = v_prod_id');

  if (select count(*) from unnest(array[
        'couverture'', ''produit''];', 'when ''produit'' then 100', 'prive.couleur_propre(', 'prive.lieu_propre(',
        'conservation, photo_document)', 'prive.photo_produit(v_id, v_item ->> ''photo_document''));',
        'photo_document = case when v_item ? ''photo_document''']) m where position(m in v_neuf) > 0) <> 7 then
    raise exception 'prive.dossier_enregistrer : un remplacement n''a pas été appliqué (texte de la fonction inattendu).';
  end if;
  execute v_neuf;

  -- Fiche publique
  select pg_get_functiondef('prive.contenu_public(uuid)'::regprocedure) into v_def;
  v_neuf := v_def;
  v_neuf := replace(v_neuf,
    E'''emplacement'', e.numero_emplacement,',
    E'''emplacement'', e.numero_emplacement,\n'
    || E'           ''couleur'', e.couleur_fiche, ''couverture_point'', e.couverture_point,\n'
    || E'           ''lieu_physique'', case when e.lieu_physique ? ''adresse'' or e.lieu_physique ? ''type'' then e.lieu_physique end,\n'
    || E'           ''guide_accord'', e.guide_accord,');
  v_neuf := replace(v_neuf,
    E'd.type in (''logo'', ''photo'') and d.etat <> ''a_refaire'')',
    E'd.type in (''logo'', ''photo'', ''couverture'') and d.etat <> ''a_refaire'')');
  v_neuf := replace(v_neuf,
    E'''prix_public'', x.prix_public, ''format_mini'', x.format_mini))',
    E'''prix_public'', x.prix_public, ''format_mini'', x.format_mini, ''source'', x.source,\n'
    || E'                       ''photo'', case when e.autorisation_visuels and exists (select 1 from public.documents d\n'
    || E'                                         where d.id = x.photo_document and d.etat <> ''a_refaire'') then x.photo_document end))');
  if (select count(*) from unnest(array['''couleur'', e.couleur_fiche', '''couverture'') and d.etat', '''source'', x.source']) m
       where position(m in v_neuf) > 0) <> 3 then
    raise exception 'prive.contenu_public : un remplacement n''a pas été appliqué (texte de la fonction inattendu).';
  end if;
  execute v_neuf;
end;
$$;
