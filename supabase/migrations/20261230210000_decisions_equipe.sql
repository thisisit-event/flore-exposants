-- Page « Ce qui est décidé » du Dashboard (30/12/2026). Accord de Morgan le 30/12/2026.
-- Le registre complet reste réservé aux admins (outils_docs, bp2027/decisions). L'équipe lit une liste blanche, réécrite pour elle.
-- Une ligne se cache toute seule si la décision du registre a changé depuis sa relecture (empreinte).
create table public.decisions_equipe (
  sujet text primary key,
  rubriques text[] not null check (cardinality(rubriques) > 0),
  question text not null check (length(question) between 3 and 200),
  decision text not null check (length(decision) between 3 and 600),
  empreinte text not null,
  ordre int not null default 0,
  maj_le timestamptz not null default now()
);
alter table public.decisions_equipe enable row level security;
revoke all on public.decisions_equipe from anon, authenticated;
grant select, insert, update, delete on public.decisions_equipe to authenticated;
create policy decisions_equipe_admin on public.decisions_equipe for all to authenticated
  using ((select public.est_admin_complet())) with check ((select public.est_admin_complet()));

create function public.decisions_pour_moi(p_comme text default null)
returns table (sujet text, rubriques text[], question text, decision text, date text)
language sql stable security definer set search_path to ''
as $$
  with qui as (
    -- « Voir comme » : seul l'admin complet peut demander la vue d'une autre personne
    select case when p_comme is not null and public.est_admin_complet() then lower(btrim(p_comme)) else public.email_connecte() end as email
  ), mes as (
    select distinct a.rubrique from qui
      join public.membres m on m.email = qui.email and m.actif
      join public.acces a on a.email = m.email
     where a.rubrique in ('tableau','exposants','plan','partenaires','activations','artistes','artistes_contrats','artistes_logistique','technique','equipes','invitations','compta','association','presse','club')
  )
  select e.sujet, e.rubriques, e.question, e.decision, d.donnees ->> 'date'
    from public.decisions_equipe e
    join public.outils_docs d on d.outil = 'bp2027' and d.chemin = 'decisions' and d.doc_id = e.sujet
   where d.donnees ->> 'etat' = 'decide'
     and md5(d.donnees ->> 'decision') = e.empreinte
     and exists (select 1 from mes)
     and (e.rubriques @> array['commun'] or e.rubriques && (select array_agg(rubrique) from mes))
   order by e.ordre, e.sujet
$$;
revoke all on function public.decisions_pour_moi(text) from public, anon;
grant execute on function public.decisions_pour_moi(text) to authenticated;

-- Le registre complet : admins seulement, même pour un membre qui aurait un jour la rubrique compta (bp2027 y est rattaché).
create policy outils_docs_decisions_admin on public.outils_docs
  as restrictive for all to authenticated
  using (not (outil = 'bp2027' and chemin = 'decisions') or (select public.est_admin_complet()))
  with check (not (outil = 'bp2027' and chemin = 'decisions') or (select public.est_admin_complet()));
