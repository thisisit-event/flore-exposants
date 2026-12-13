-- Paiements des exposants (13/12/2026) : deux paiements par exposant, l'emplacement puis les options.
--
-- Parcours : FLORE autorise le paiement (ligne « autorise », la facture est à créer dans Pennylane),
-- dépose la facture PDF et colle le lien de paiement Pennylane (statut « a_regler »), l'exposant paie,
-- FLORE clique « Payé » (statut « paye »). La base reporte l'état sur exposants.facture_ticket /
-- facture_options : la place se confirme toute seule (place_confirmee_le, déclencheur existant).
--
-- Les factures sont toujours créées par Pennylane, jamais par cette base. Aucun IBAN ici : il est sur la facture.
-- Lecture et écriture réservées aux admins complets ; l'exposant lit les siennes par prive.fiche_json,
-- sans note interne ni auteur, et ne voit le lien que tant que la facture est à régler.
-- Les factures PDF vont dans le bucket privé « exposants », rubrique <exposant_id>/facture/ :
-- l'exposant peut les lire, jamais les envoyer ni les supprimer.

create table public.paiements (
  id              uuid primary key default gen_random_uuid(),
  exposant_id     uuid not null references public.exposants (id) on delete cascade,
  objet           text not null check (objet in ('emplacement', 'options', 'complement')),
  libelle         text check (char_length(libelle) <= 200),
  montant_ht      numeric(10, 2) not null check (montant_ht >= 0 and montant_ht <= 100000),
  tva             numeric(5, 4) not null default 0.2 check (tva >= 0 and tva <= 1),
  lignes          jsonb not null default '[]'::jsonb check (jsonb_typeof(lignes) = 'array' and jsonb_array_length(lignes) <= 60),
  statut          text not null default 'autorise' check (statut in ('autorise', 'a_regler', 'paye', 'rembourse', 'annule')),
  facture_numero  text check (char_length(facture_numero) <= 60),
  facture_chemin  text check (char_length(facture_chemin) <= 300),
  lien_paiement   text check (lien_paiement is null or (lien_paiement ~ '^https://[^[:space:]<>"]+$' and char_length(lien_paiement) <= 500)),
  lien_expire_le  date,
  moyen           text check (moyen in ('carte', 'virement')),
  autorise_le     timestamptz not null default now(),
  autorise_par    text,
  envoye_le       timestamptz,
  paye_le         timestamptz,
  paye_par        text,
  rembourse_le    timestamptz,
  note_interne    text check (char_length(note_interne) <= 2000),
  cree_le         timestamptz not null default now(),
  maj_le          timestamptz not null default now()
);
comment on table public.paiements is 'Paiements des exposants (emplacement, options, complément) : facture Pennylane déposée, lien de paiement, état. Les factures sont créées par Pennylane.';

-- Un seul paiement d'emplacement et un seul paiement d'options en cours par exposant
create unique index paiements_un_emplacement on public.paiements (exposant_id) where objet = 'emplacement' and statut <> 'annule';
create unique index paiements_un_options     on public.paiements (exposant_id) where objet = 'options' and statut <> 'annule';
create index paiements_statut on public.paiements (statut, cree_le);

alter table public.paiements enable row level security;
revoke all on public.paiements from public, anon, authenticated;
grant select, insert, update, delete on public.paiements to authenticated;

create policy paiements_admin_complet on public.paiements for all to authenticated
  using (public.est_admin_complet()) with check (public.est_admin_complet());

-- Avant écriture : auteur et dates posés par la base, facture rangée dans le dossier de l'exposant
create or replace function prive.paiements_avant()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui text := coalesce(public.email_connecte(), 'claude');
begin
  if tg_op = 'INSERT' then
    new.autorise_le := now();
    new.autorise_par := v_qui;
    new.cree_le := now();
  else
    new.exposant_id := old.exposant_id;
    new.objet := old.objet;
    new.autorise_le := old.autorise_le;
    new.autorise_par := old.autorise_par;
    new.cree_le := old.cree_le;
  end if;
  new.libelle := nullif(btrim(new.libelle), '');
  new.facture_numero := nullif(btrim(new.facture_numero), '');
  new.lien_paiement := nullif(btrim(new.lien_paiement), '');
  if new.facture_chemin is not null and split_part(new.facture_chemin, '/', 1) <> new.exposant_id::text then
    raise exception 'La facture doit être rangée dans le dossier de cet exposant.';
  end if;
  if new.facture_chemin is not null and (split_part(new.facture_chemin, '/', 2) <> 'facture' or split_part(new.facture_chemin, '/', 3) = '' or split_part(new.facture_chemin, '/', 4) <> '') then
    raise exception 'Chemin de facture invalide.';
  end if;
  if new.statut = 'a_regler' and new.facture_chemin is null and new.lien_paiement is null then
    raise exception 'Déposez la facture ou collez le lien de paiement avant de la passer « à régler ».';
  end if;
  if new.statut = 'a_regler' and (tg_op = 'INSERT' or old.statut is distinct from 'a_regler') then
    new.envoye_le := coalesce(new.envoye_le, now());
  end if;
  if new.statut = 'paye' and (tg_op = 'INSERT' or old.statut is distinct from 'paye') then
    new.paye_le := now();
    new.paye_par := v_qui;
  elsif new.statut <> 'paye' and new.statut <> 'rembourse' then
    new.paye_le := null;
    new.paye_par := null;
    new.moyen := null;
  end if;
  if new.statut = 'rembourse' and (tg_op = 'INSERT' or old.statut is distinct from 'rembourse') then
    new.rembourse_le := now();
  elsif new.statut <> 'rembourse' then
    new.rembourse_le := null;
  end if;
  new.maj_le := now();
  return new;
end;
$$;
revoke all on function prive.paiements_avant() from public, anon, authenticated;

create trigger paiements_avant before insert or update on public.paiements
  for each row execute function prive.paiements_avant();

-- Après écriture : l'état est reporté sur la fiche de l'exposant (la place se confirme toute seule)
create or replace function prive.paiements_reporter()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r      public.paiements := case when tg_op = 'DELETE' then old else new end;
  v_etat text;
begin
  if r.objet not in ('emplacement', 'options') then
    return null;
  end if;
  v_etat := case when tg_op = 'DELETE' then 'a_faire'
                 when r.statut = 'paye' then 'payee'
                 when r.statut = 'a_regler' then 'envoyee'
                 else 'a_faire' end;
  if r.objet = 'emplacement' then
    update public.exposants set facture_ticket = v_etat where id = r.exposant_id and facture_ticket is distinct from v_etat;
  else
    update public.exposants set facture_options = v_etat where id = r.exposant_id and facture_options is distinct from v_etat;
  end if;
  return null;
end;
$$;
revoke all on function prive.paiements_reporter() from public, anon, authenticated;

create trigger paiements_reporter after insert or update or delete on public.paiements
  for each row execute function prive.paiements_reporter();

-- Factures PDF : l'exposant les lit (politique existante sur son dossier), ne peut ni les envoyer
-- (rubrique « facture » absente de la liste autorisée) ni les supprimer.
drop policy if exists "flore_exposant_supprime_dans_son_dossier" on storage.objects;
create policy "flore_exposant_supprime_dans_son_dossier"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'exposants'
    and (storage.foldername(name))[1] = public.mon_exposant_id()::text
    and (storage.foldername(name))[2] <> 'facture'
    and not public.fiche_verrouillee()
    and not public.document_valide(name)
  );

-- La fiche de l'exposant donne ses paiements (sans note interne ni auteur ; lien seulement tant que c'est à régler)
do $migration$
declare
  v_def text := pg_get_functiondef('prive.fiche_json(uuid)'::regprocedure);
  v_ancre text := $a$    'ressources', ($a$;
begin
  if position('''paiements''' in v_def) > 0 then
    return;
  end if;
  if position(v_ancre in v_def) = 0 then
    raise exception 'prive.fiche_json : ancre « ressources » introuvable';
  end if;
  v_def := replace(v_def, v_ancre, $n$    'paiements', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'id', x.id, 'objet', x.objet, 'libelle', x.libelle, 'montant_ht', x.montant_ht, 'tva', x.tva,
               'lignes', x.lignes, 'statut', x.statut, 'facture_numero', x.facture_numero, 'facture_chemin', x.facture_chemin,
               'lien_paiement', case when x.statut = 'a_regler' then x.lien_paiement end,
               'lien_expire_le', case when x.statut = 'a_regler' then x.lien_expire_le end,
               'moyen', x.moyen, 'envoye_le', x.envoye_le, 'paye_le', x.paye_le, 'rembourse_le', x.rembourse_le)
             order by x.cree_le), '[]'::jsonb)
        from public.paiements x where x.exposant_id = p_id and x.statut <> 'annule'),
$n$ || v_ancre);
  execute v_def;
end;
$migration$;
