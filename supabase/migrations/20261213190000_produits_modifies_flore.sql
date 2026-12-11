-- Produits modifiés par FLORE : « à confirmer par l'exposant » (décision de Morgan du 11/12/2026).
-- Les mentions (sans gluten, sans lactose, vegan), les allergènes et la composition engagent l'exposant (déclaration sur
-- l'honneur). Quand quelqu'un d'autre que l'exposant les change ou ajoute un produit, la base le marque :
--   produits.a_confirmer      : vrai tant que l'exposant n'a pas confirmé
--   produits.modifie_flore_le : quand, produits.modifie_flore_par : qui (adresse de l'équipe)
-- L'exposant lève la marque en confirmant (public.produit_confirmer) ou en modifiant lui-même ces informations.
-- Tant qu'un produit attend sa confirmation, la fiche publique ne peut pas être publiée (prive.fiche_publique_manques).
-- Les écritures sans session (service, migrations) ne marquent rien.

alter table public.produits
  add column if not exists a_confirmer boolean not null default false,
  add column if not exists modifie_flore_le timestamptz,
  add column if not exists modifie_flore_par text;

create or replace function droits.produit_modifie_flore()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui text := public.email_connecte();
  v_expo boolean := public.mon_exposant_id() is not distinct from new.exposant_id;
  v_change boolean;
begin
  -- Confirmation par l'exposant (public.produit_confirmer) : seule voie pour lever la marque sans changement
  if current_setting('flore.confirmer', true) = '1' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    v_change := true;
  else
    v_change := row(old.nom, old.sans_gluten, old.sans_lactose, old.vegan, old.allergenes, old.composition, old.ingredients,
                    old.emballe, old.etiquettes, old.source)
                is distinct from
                row(new.nom, new.sans_gluten, new.sans_lactose, new.vegan, new.allergenes, new.composition, new.ingredients,
                    new.emballe, new.etiquettes, new.source);
  end if;
  if v_qui is null or not v_change then
    -- Personne de connecté, ou rien d'engageant n'a changé : la marque ne bouge pas (sauf par produit_confirmer)
    if tg_op = 'UPDATE' then
      new.a_confirmer := old.a_confirmer; new.modifie_flore_le := old.modifie_flore_le; new.modifie_flore_par := old.modifie_flore_par;
    else
      new.a_confirmer := false; new.modifie_flore_le := null; new.modifie_flore_par := null;
    end if;
  elsif v_expo then
    -- L'exposant a lui-même changé ces informations : elles sont de nouveau les siennes
    new.a_confirmer := false;
    if tg_op = 'UPDATE' then new.modifie_flore_le := old.modifie_flore_le; new.modifie_flore_par := old.modifie_flore_par; end if;
  else
    new.a_confirmer := true; new.modifie_flore_le := now(); new.modifie_flore_par := v_qui;
  end if;
  return new;
end;
$$;
revoke execute on function droits.produit_modifie_flore() from public, anon, authenticated;
drop trigger if exists produit_modifie_flore on public.produits;
create trigger produit_modifie_flore before insert or update on public.produits
  for each row execute function droits.produit_modifie_flore();

-- L'exposant confirme un produit (ou tous, p_id null) modifié par FLORE
create or replace function public.produit_confirmer(p_id uuid default null)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := public.mon_exposant_id();
  n int;
begin
  if v_id is null then
    raise exception 'Réservé à l''exposant connecté.';
  end if;
  perform set_config('flore.confirmer', '1', true);
  update public.produits set a_confirmer = false
   where exposant_id = v_id and a_confirmer and (p_id is null or id = p_id);
  get diagnostics n = row_count;
  perform set_config('flore.confirmer', '', true);
  return n;
end;
$$;
revoke execute on function public.produit_confirmer(uuid) from public, anon;
grant execute on function public.produit_confirmer(uuid) to authenticated;

-- Publication bloquée tant qu'un produit attend la confirmation de l'exposant
do $$
declare
  v_def text;
  v_neuf text;
begin
  select pg_get_functiondef('prive.fiche_publique_manques(uuid)'::regprocedure) into v_def;
  v_neuf := replace(v_def, E'  return v_manques;\nend;',
    E'  if exists (select 1 from public.produits x where x.exposant_id = p_id and x.a_confirmer) then\n'
    || E'    v_manques := v_manques || jsonb_build_object(''code'', ''produits_a_confirmer'', ''texte'', ''un produit modifié par FLORE attend la confirmation de l''''exposant'');\n'
    || E'  end if;\n  return v_manques;\nend;');
  if v_neuf = v_def then
    raise exception 'prive.fiche_publique_manques : remplacement non appliqué (texte de la fonction inattendu).';
  end if;
  execute v_neuf;
end;
$$;
