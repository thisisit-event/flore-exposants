-- FLORE 2027 · Espace exposant · 7 · Vue exposant pour l'équipe
-- L'administration affiche la fiche d'un exposant exactement comme il la voit dans son espace.
-- La construction de la fiche passe dans un schéma interne « prive », jamais exposé par l'API.

create schema if not exists prive;

-- Fiche complète d'un exposant, au format de espace_lire()
create or replace function prive.fiche_json(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  e public.exposants;
  p public.parametres;
begin
  -- Défense en profondeur : seulement l'exposant lui-même ou l'équipe
  if not (public.est_admin() or public.mon_exposant_id() is not distinct from p_id) then
    return null;
  end if;
  select * into e from public.exposants where id = p_id;
  if not found then
    return null;
  end if;
  select * into p from public.parametres where id;

  return jsonb_build_object(
    'exposant',
      to_jsonb(e) - 'etape' - 'couleur_conformite' - 'couleur_forcee' - 'membre_comite' - 'note_interne' - 'message_flore_par',
    'verrouille', now() > p.date_verrouillage,
    'maintenant', now(),
    'parametres', jsonb_build_object(
      'date_verrouillage', p.date_verrouillage,
      'prix_ticket_ht', p.prix_ticket_ht,
      'tva', p.tva,
      'panneau_inclus', p.panneau_inclus,
      'texte_infos_pratiques', p.texte_infos_pratiques,
      'cgv_url', p.cgv_url,
      'annonce', p.annonce,
      'annonce_le', p.annonce_le),
    'catalogue', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'code', c.code, 'libelle', c.libelle, 'categorie', c.categorie,
               'prix_ht', c.prix_ht, 'unite', c.unite, 'quantite_max', c.quantite_max)
             order by c.ordre, c.code), '[]'::jsonb)
        from public.options_catalogue c
       where c.actif and c.prix_ht is not null),
    'options', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'code', o.option_code, 'libelle', c.libelle, 'categorie', c.categorie, 'unite', c.unite,
               'quantite', o.quantite, 'prix_ht', coalesce(o.prix_ht_fige, c.prix_ht))
             order by c.ordre, c.code), '[]'::jsonb)
        from public.exposant_options o
        join public.options_catalogue c on c.code = o.option_code
       where o.exposant_id = p_id),
    'produits', (
      select coalesce(jsonb_agg(to_jsonb(x) - 'exposant_id' order by x.ordre, x.cree_le), '[]'::jsonb)
        from public.produits x where x.exposant_id = p_id),
    'documents', (
      select coalesce(jsonb_agg(to_jsonb(d) - 'exposant_id' order by d.cree_le), '[]'::jsonb)
        from public.documents d where d.exposant_id = p_id),
    'demandes', (
      select coalesce(jsonb_agg(to_jsonb(m) - 'exposant_id' - 'repondu_par' order by m.cree_le desc), '[]'::jsonb)
        from public.demandes m where m.exposant_id = p_id),
    'contenus', (
      select coalesce(jsonb_agg(jsonb_build_object('cle', t.cle, 'titre', t.titre, 'texte', t.texte, 'version', t.version, 'maj_le', t.maj_le)
             order by t.titre), '[]'::jsonb)
        from public.contenus t where t.statut = 'publie' and t.visible_exposant)
  );
end;
$$;

-- L'exposant connecté : note sa connexion, puis renvoie sa fiche
create or replace function public.espace_lire()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id   uuid := public.mon_exposant_id();
  v_conn timestamptz;
begin
  if v_id is null then
    return null;
  end if;
  select derniere_connexion into v_conn from public.exposants where id = v_id;
  if v_conn is null or v_conn < now() - interval '10 minutes' then
    perform set_config('flore.qui', 'exposant', true);
    update public.exposants set derniere_connexion = now() where id = v_id;
  end if;
  return prive.fiche_json(v_id);
end;
$$;

-- L'équipe (admin et comité) : la fiche d'un exposant, telle qu'il la voit
create or replace function public.admin_espace_lire(p_exposant_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.est_admin() then
    raise exception 'Action réservée à l''équipe FLORE.' using errcode = '42501';
  end if;
  return prive.fiche_json(p_exposant_id);
end;
$$;

grant execute on function public.admin_espace_lire(uuid) to authenticated;
