-- Espace exposant · Ma communication : liens en plus d'Instagram, Facebook, TikTok et du site (demande de Morgan du 11/12/2026).
--   exposants.autres_liens : jusqu'à 4 liens { type: linkedin | youtube | pinterest | autre, url: https://… }
-- Facultatifs comme tous les liens. Enregistrés par prive.dossier_enregistrer (section communication) et repris
-- dans le contenu de la fiche publique (prive.contenu_public).

alter table public.exposants
  add column if not exists autres_liens jsonb not null default '[]'::jsonb check (jsonb_typeof(autres_liens) = 'array' and jsonb_array_length(autres_liens) <= 4);

-- Nettoie la liste envoyée : types connus, adresses http(s) seulement, 4 au plus, lignes vides ignorées
create or replace function prive.liens_propres(p jsonb)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce((
    select jsonb_agg(jsonb_build_object('type', t, 'url', u) order by n)
      from (
        select n, t, u
          from (
            select n, case when (x ->> 'type') in ('linkedin', 'youtube', 'pinterest', 'autre') then x ->> 'type' else 'autre' end t,
                   public.texte_propre(x ->> 'url', 300) u
              from jsonb_array_elements(case when jsonb_typeof(p) = 'array' then p else '[]'::jsonb end) with ordinality as a(x, n)
             where jsonb_typeof(x) = 'object'
          ) brut
         where u ~* '^https?://[^[:space:]]+$'
         order by n
         limit 4
      ) l), '[]'::jsonb);
$$;
revoke execute on function prive.liens_propres(jsonb) from public, anon, authenticated;

do $$
declare
  v_def text;
  v_neuf text;
begin
  select pg_get_functiondef('prive.dossier_enregistrer(uuid, text, jsonb, boolean)'::regprocedure) into v_def;
  v_neuf := replace(v_def,
    E'tiktok      = case when d ? ''tiktok''      then public.texte_propre(d ->> ''tiktok'', 200)      else tiktok end,',
    E'tiktok      = case when d ? ''tiktok''      then public.texte_propre(d ->> ''tiktok'', 200)      else tiktok end,\n'
    || E'      autres_liens = case when d ? ''autres_liens'' then prive.liens_propres(d -> ''autres_liens'') else autres_liens end,');
  if v_neuf = v_def then
    raise exception 'prive.dossier_enregistrer : remplacement non appliqué (texte de la fonction inattendu).';
  end if;
  execute v_neuf;

  select pg_get_functiondef('prive.contenu_public(uuid)'::regprocedure) into v_def;
  v_neuf := replace(v_def, E'''tiktok'', e.tiktok, ''site'', e.site,', E'''tiktok'', e.tiktok, ''site'', e.site, ''autres_liens'', e.autres_liens,');
  if v_neuf = v_def then
    raise exception 'prive.contenu_public : remplacement non appliqué (texte de la fonction inattendu).';
  end if;
  execute v_neuf;
end;
$$;
