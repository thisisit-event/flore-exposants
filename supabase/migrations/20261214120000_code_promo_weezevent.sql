-- FLORE 2027 · Espace exposant · Code promo : choisi dans le QG, puis créé dans Weezevent
-- Le comité choisit le code sur le Dashboard, le crée dans Weezevent en suivant la fiche « À saisir dans Weezevent »,
-- puis coche « Créé dans Weezevent ». Tant que ce n'est pas coché, l'exposant ne voit pas le code (il ne marcherait pas).
-- Changer le code remet la case à zéro : le nouveau code doit être recréé dans Weezevent.

alter table public.exposants
  add column code_promo_cree_le timestamptz;

comment on column public.exposants.code_promo_cree_le is
  'Date à laquelle FLORE a créé le code promo dans Weezevent. Vide : code choisi mais pas encore utilisable, invisible pour l''exposant.';

-- Ceux qui existent déjà ont été créés dans Weezevent avant d'être recopiés dans le QG
update public.exposants set code_promo_cree_le = now() where code_promo is not null;

create or replace function prive.exposants_code_promo_cree()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE'
     and new.code_promo_cree_le is distinct from old.code_promo_cree_le
     and public.email_connecte() is not null
     and not public.peut_modifier_exposant(new.id) then
    raise exception 'Le code promo est géré par l''équipe FLORE.' using errcode = '42501';
  end if;
  if new.code_promo is null then
    new.code_promo_cree_le := null;
  elsif tg_op = 'UPDATE' and new.code_promo is distinct from old.code_promo
        and new.code_promo_cree_le is not distinct from old.code_promo_cree_le then
    new.code_promo_cree_le := null;
  end if;
  return new;
end;
$$;
revoke execute on function prive.exposants_code_promo_cree() from public, anon, authenticated;

-- Après la normalisation du code (déclencheur exposants_code_promo, ordre alphabétique)
create trigger exposants_code_promo_cree before insert or update of code_promo, code_promo_cree_le on public.exposants
  for each row execute function prive.exposants_code_promo_cree();

-- L'exposant ne reçoit le code et sa note qu'une fois le code créé dans Weezevent
do $$
declare
  v_def text := pg_get_functiondef('prive.fiche_json(uuid)'::regprocedure);
  v_nouv text;
begin
  v_nouv := replace(v_def, $a$- 'fiche_site_par' - 'fiche_publique' - 'fiche_publique_par',$a$,
    $a$- 'fiche_site_par' - 'fiche_publique' - 'fiche_publique_par'
        - (case when e.code_promo_cree_le is null then array['code_promo', 'code_promo_note'] else array[]::text[] end),$a$);
  if v_nouv = v_def then
    raise exception 'prive.fiche_json : texte attendu introuvable, migration à revoir';
  end if;
  execute v_nouv;
end;
$$;
