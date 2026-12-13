-- Adresse publique définitive de la fiche exposant (demande de Morgan du 13/12) :
-- flore-festival.fr/nos-exposants/<url_publique>/, tirée du nom affiché, fixée à la PREMIÈRE mise en ligne
-- et jamais recalculée ensuite (QR codes, liens partagés, référencement). Avant la mise en ligne, l'espace exposant
-- montre l'adresse prévue et fait confirmer le nom (saisi deux fois). Seul un admin complet peut la changer,
-- en connaissance de cause. Unique : en cas de doublon, la ville puis un numéro sont ajoutés.
alter table public.exposants add column if not exists url_publique text unique
  check (url_publique is null or (url_publique ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(url_publique) <= 80));

create or replace function prive.url_depuis_nom(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select left(btrim(regexp_replace(
           translate(replace(replace(lower(coalesce(p, '')), 'œ', 'oe'), 'æ', 'ae'),
                     'àâäáãåçéèêëíìîïñóòôöõúùûüýÿ', 'aaaaaaceeeeiiiinooooouuuuyy'),
           '[^a-z0-9]+', '-', 'g'), '-'), 70)
$$;
revoke execute on function prive.url_depuis_nom(text) from public, anon, authenticated;

create or replace function prive.url_unique(p_id uuid, p_nom text, p_ville text, p_secours text)
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_base text := nullif(btrim(prive.url_depuis_nom(p_nom), '-'), '');
  v_url  text;
  i      int := 2;
begin
  v_base := coalesce(v_base, p_secours);
  v_url := v_base;
  if exists (select 1 from public.exposants x where x.url_publique = v_url and x.id <> p_id) then
    v_url := btrim(left(v_base || '-' || prive.url_depuis_nom(p_ville), 76), '-');
  end if;
  while exists (select 1 from public.exposants x where x.url_publique = v_url and x.id <> p_id) loop
    v_url := left(v_base, 74) || '-' || i;
    i := i + 1;
  end loop;
  return v_url;
end;
$$;
revoke execute on function prive.url_unique(uuid, text, text, text) from public, anon, authenticated;

create or replace function prive.exposants_url_publique()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and old.url_publique is not null and new.url_publique is distinct from old.url_publique
     and not public.est_admin_complet() then
    raise exception 'L''adresse publique de la fiche est définitive.';
  end if;
  if new.url_publique is null and new.fiche_site_active and not coalesce(new.fiche_test, false) then
    new.url_publique := prive.url_unique(new.id, coalesce(new.fiche_publique ->> 'nom', new.nom_affiche), new.ville, new.slug);
  end if;
  return new;
end;
$$;
revoke execute on function prive.exposants_url_publique() from public, anon, authenticated;

create trigger exposants_url_publique before insert or update on public.exposants
  for each row execute function prive.exposants_url_publique();

-- Fiches déjà en ligne : leur adresse actuelle (celle que le site sert déjà) devient définitive
do $$
declare r record;
begin
  for r in select id, nom_affiche, ville, slug, fiche_publique from public.exposants
            where fiche_site_active and url_publique is null and not coalesce(fiche_test, false) order by fiche_publique_le nulls last loop
    update public.exposants set url_publique = prive.url_unique(r.id, coalesce(r.fiche_publique ->> 'nom', r.nom_affiche), r.ville, r.slug) where id = r.id;
  end loop;
end $$;
