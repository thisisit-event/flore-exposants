-- Donner un accès à la main depuis Demandes d'accès (13/12/2026) : un seul circuit pour tous les accès aux espaces.
-- La fonction crée (ou reprend) une demande marquée « manuel », puis passe par espace_acces_valider :
-- mêmes droits, mêmes plafonds d'adresses, même historique. Aucun e-mail n'est envoyé par la base :
-- le code part seulement au clic dans le Dashboard.

alter table public.demandes_acces add column origine text not null default 'site' check (origine in ('site', 'manuel'));
comment on column public.demandes_acces.origine is 'site : demandée par la personne ; manuel : accès donné par FLORE depuis le Dashboard.';

create or replace function public.espace_acces_donner(p_espace text, p_email text, p_prenom text default null, p_nom text default null,
                                                     p_structure text default null, p_cible uuid default null, p_type text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_id uuid;
  v_net text;
begin
  if p_espace is null or p_espace not in ('exposant', 'partenaire', 'equipe', 'presse') then raise exception 'Espace inconnu.' using errcode = '22023'; end if;
  if not droits.peut(droits.acces_rubrique(p_espace), 'ecriture') then raise exception 'Accès refusé.' using errcode = '42501'; end if;
  if char_length(v_email) > 200 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Adresse e-mail invalide.' using errcode = '22023'; end if;
  select id into v_id from public.demandes_acces where espace = p_espace and email = v_email and statut = 'nouvelle' for update;
  if v_id is null then
    insert into public.demandes_acces (espace, email, prenom, nom, structure, origine)
    values (p_espace, v_email, left(nullif(btrim(regexp_replace(coalesce(p_prenom, ''), '[<>]', '', 'g')), ''), 80),
            left(nullif(btrim(regexp_replace(coalesce(p_nom, ''), '[<>]', '', 'g')), ''), 80),
            left(nullif(btrim(regexp_replace(coalesce(p_structure, ''), '[<>]', '', 'g')), ''), 160), 'manuel')
    returning id into v_id;
  else
    -- Une demande du site attendait déjà : on la complète sans effacer ce que la personne a écrit
    update public.demandes_acces
       set prenom = coalesce(prenom, left(nullif(btrim(regexp_replace(coalesce(p_prenom, ''), '[<>]', '', 'g')), ''), 80)),
           nom = coalesce(nom, left(nullif(btrim(regexp_replace(coalesce(p_nom, ''), '[<>]', '', 'g')), ''), 80)),
           structure = coalesce(structure, left(nullif(btrim(regexp_replace(coalesce(p_structure, ''), '[<>]', '', 'g')), ''), 160)),
           maj_le = now()
     where id = v_id;
  end if;
  return public.espace_acces_valider(v_id, p_cible, p_type) || jsonb_build_object('demande', v_id);
end;
$$;

revoke execute on function public.espace_acces_donner(text, text, text, text, text, uuid, text) from public, anon;
grant execute on function public.espace_acces_donner(text, text, text, text, text, uuid, text) to authenticated;
