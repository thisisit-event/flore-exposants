-- FLORE 2027 · QG · 13 · Le montant d'un partenaire alimente sa ligne du BP 2027
-- Une ligne du budget liée à un partenaire (source « partenaires », donnees.partenaire = slug) prend son montant HT.
-- Un seul endroit à modifier : la fiche du partenaire. Le BP suit tout seul.
create or replace function droits.partenaires_vers_budget()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' or new.montant_ht is distinct from old.montant_ht or new.slug is distinct from old.slug then
    update public.budget_lignes
       set pu_ht = coalesce(new.montant_ht, 0)
     where source = 'partenaires'
       and donnees ->> 'partenaire' = new.slug
       and pu_ht is distinct from coalesce(new.montant_ht, 0);
  end if;
  return null;
end;
$$;

create trigger partenaires_budget after insert or update on public.partenaires
  for each row execute function droits.partenaires_vers_budget();

revoke execute on function droits.partenaires_vers_budget() from public, anon;
