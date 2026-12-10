-- FLORE 2027 · Espace exposant · Code promo de billetterie (Weezevent) par exposant
-- Morgan crée lui-même un code promo par exposant dans Weezevent, puis le recopie dans la fiche (Dashboard, onglet Exposants).
-- L'exposant le voit dans « Ma communication » pour le partager à sa communauté.
--
-- 1. Deux colonnes sur exposants :
--    code_promo      : le code tel qu'il existe dans Weezevent, normalisé (espaces retirés aux bords, majuscules) ;
--                      lettres A à Z, chiffres et tiret seulement, de 3 à 30 caractères ; un code n'appartient qu'à une structure.
--    code_promo_note : ce que donne le code, en une phrase courte (140 caractères au plus), par exemple « 10 % sur le billet adulte ».
-- 2. Écriture : l'équipe FLORE et le comité qui ont l'écriture sur l'exposant (peut_modifier_exposant, comme toutes les colonnes
--    de exposants, par la règle exposants_modif_admin). Claude en SQL direct (sans compte connecté) aussi.
--    L'exposant le lit dans sa fiche (espace_lire, prive.fiche_json renvoie toute la ligne sauf les champs internes) et ne
--    peut pas le changer : espace_enregistrer refuse ces champs, et un trigger refuse tout changement venant d'un compte
--    qui n'a pas l'écriture sur cet exposant (défense en profondeur, quel que soit le chemin).
-- 3. anon : rien (aucun droit sur exposants, aucune nouvelle fonction appelable).
-- Le code n'entre pas dans la fiche publique (prive.contenu_public inchangé).

-- ===========================================================================
-- 1. Colonnes
-- ===========================================================================
alter table public.exposants
  add column code_promo      text check (code_promo is null or (code_promo ~ '^[A-Z0-9]+(-[A-Z0-9]+)*$' and char_length(code_promo) between 3 and 30)),
  add column code_promo_note text check (code_promo_note is null or char_length(code_promo_note) <= 140);

create unique index exposants_code_promo_unique on public.exposants (code_promo) where code_promo is not null;

comment on column public.exposants.code_promo is
  'Code promo de billetterie créé par FLORE dans Weezevent pour cet exposant (majuscules, chiffres, tiret). Écrit par l''équipe qui a l''écriture sur l''exposant, lu par l''exposant dans Ma communication.';
comment on column public.exposants.code_promo_note is
  'Ce que donne le code promo, en une phrase courte, affichée sous le code dans l''espace exposant.';

-- ===========================================================================
-- 2. Normalisation, messages clairs, et refus de tout changement par l'exposant
-- ===========================================================================
create or replace function prive.exposants_code_promo()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := public.email_connecte();
begin
  -- Un compte connecté sans l'écriture sur cet exposant (l'exposant lui-même, par exemple) ne touche pas au code
  if tg_op = 'UPDATE'
     and (new.code_promo is distinct from old.code_promo or new.code_promo_note is distinct from old.code_promo_note)
     and v_email is not null
     and not public.peut_modifier_exposant(new.id) then
    raise exception 'Le code promo est attribué par l''équipe FLORE : il ne se modifie pas depuis votre espace.' using errcode = '42501';
  end if;

  new.code_promo := nullif(upper(btrim(coalesce(new.code_promo, ''))), '');
  new.code_promo_note := nullif(btrim(coalesce(new.code_promo_note, '')), '');

  if new.code_promo is not null
     and not (new.code_promo ~ '^[A-Z0-9]+(-[A-Z0-9]+)*$' and char_length(new.code_promo) between 3 and 30) then
    raise exception 'Code promo invalide : de 3 à 30 caractères, lettres sans accent, chiffres et tiret seulement (par exemple FLORE-BISCUIT10).';
  end if;
  if new.code_promo_note is not null and char_length(new.code_promo_note) > 140 then
    raise exception 'La note du code promo dépasse 140 caractères.';
  end if;
  if new.code_promo is not null
     and exists (select 1 from public.exposants x where x.code_promo = new.code_promo and x.id <> new.id) then
    raise exception 'Ce code promo est déjà attribué à une autre structure.';
  end if;
  return new;
end;
$$;
revoke execute on function prive.exposants_code_promo() from public, anon, authenticated;

create trigger exposants_code_promo before insert or update of code_promo, code_promo_note on public.exposants
  for each row execute function prive.exposants_code_promo();

-- ===========================================================================
-- 3. L'exposant enregistre sa fiche : les champs du code promo sont refusés avec un message clair
--    (prive.dossier_enregistrer ne les connaît d'ailleurs dans aucune section)
-- ===========================================================================
create or replace function public.espace_enregistrer(p_section text, p_donnees jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if jsonb_typeof(p_donnees) = 'object' and p_donnees ?| array['code_promo', 'code_promo_note'] then
    raise exception 'Le code promo est attribué par l''équipe FLORE : il ne se modifie pas depuis votre espace.' using errcode = '42501';
  end if;
  return prive.dossier_enregistrer(public.mon_exposant_id(), p_section, p_donnees, false);
end;
$$;
revoke execute on function public.espace_enregistrer(text, jsonb) from public, anon;
grant execute on function public.espace_enregistrer(text, jsonb) to authenticated;
