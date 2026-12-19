-- FLORE 2027 · Mail de refus d'une demande, écrit dans le Dashboard (décision de Morgan du 19/12/2026 :
-- « tu peux me permettre de refuser puis d'envoyer un mail »).
--
--   mails_sortants              file des mails écrits dans le Dashboard, envoyés depuis contact@flore-festival.fr
--                               par le Mac de FLORE (~/.flore-mail-sortants, toutes les 2 minutes, copie dans « Envoyés »).
--   demande_refus_mail(...)     administrateur complet seulement : met en file UN mail pour une demande DÉJÀ refusée.
--                               L'adresse est lue dans la base, jamais donnée par le navigateur : la file ne peut écrire
--                               qu'aux personnes qui nous ont fait une demande (pas de relais ouvert).
--
-- Aucune écriture directe : pas de politique insert, update ou delete pour les comptes connectés. L'expéditeur local
-- lit et marque la file avec la clé secrète (Trousseau du Mac).

create table public.mails_sortants (
  id         uuid primary key default gen_random_uuid(),
  a          text not null check (a = lower(a) and char_length(a) <= 200 and a ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  objet      text not null check (char_length(btrim(objet)) between 1 and 200),
  texte      text not null check (char_length(btrim(texte)) between 1 and 4000),
  source     text not null check (source in ('acces', 'benevole', 'club', 'presse')),
  source_id  uuid not null,
  statut     text not null default 'a_envoyer' check (statut in ('a_envoyer', 'en_cours', 'envoye', 'echec', 'annule')),
  erreur     text check (char_length(erreur) <= 500),
  par        text check (char_length(par) <= 200),
  cree_le    timestamptz not null default now(),
  envoye_le  timestamptz
);
create index mails_sortants_file on public.mails_sortants (statut, cree_le);
create index mails_sortants_source on public.mails_sortants (source, source_id);
comment on table public.mails_sortants is
  'Mails écrits dans le Dashboard (refus de demande), envoyés depuis contact@ par le Mac de FLORE. Écriture par demande_refus_mail() seulement.';

alter table public.mails_sortants enable row level security;
revoke all on public.mails_sortants from anon, authenticated;
grant select on public.mails_sortants to authenticated;
create policy mails_sortants_lire on public.mails_sortants for select to authenticated
  using (public.est_admin_complet());

create or replace function public.demande_refus_mail(p_source text, p_id uuid, p_objet text, p_texte text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text;
  v_id    uuid;
begin
  if not public.est_admin_complet() then
    raise exception 'Réservé à l''administrateur.' using errcode = '42501';
  end if;
  if p_source = 'acces' then
    select d.email into v_email from public.demandes_acces d where d.id = p_id and d.statut = 'refusee';
  elsif p_source = 'presse' then
    select d.email into v_email from public.presse_demandes d where d.id = p_id and d.statut = 'refusee';
  elsif p_source = 'benevole' then
    select c.email into v_email from public.personnes_coordonnees c join public.personnes p on p.id = c.personne_id
     where c.personne_id = p_id and p.statut = 'refuse';
  elsif p_source = 'club' then
    select m.email into v_email from public.club_membres m where m.id = p_id and m.statut = 'refuse';
  else
    raise exception 'Type de demande inconnu.' using errcode = '22023';
  end if;
  if v_email is null or btrim(v_email) = '' then
    raise exception 'Demande introuvable, pas encore refusée, ou sans adresse e-mail.' using errcode = '22023';
  end if;
  if exists (select 1 from public.mails_sortants s where s.source = p_source and s.source_id = p_id and s.statut in ('a_envoyer', 'en_cours', 'envoye')) then
    raise exception 'Un mail est déjà parti (ou part) pour cette demande.' using errcode = '23505';
  end if;
  -- Garde-fou : 30 mails par jour au plus depuis le Dashboard
  if (select count(*) from public.mails_sortants s where s.cree_le > now() - interval '1 day') >= 30 then
    raise exception 'Trop de mails aujourd''hui depuis le Dashboard (30 au plus).' using errcode = '54000';
  end if;
  insert into public.mails_sortants (a, objet, texte, source, source_id, par)
  values (lower(btrim(v_email)), btrim(p_objet), btrim(p_texte), p_source, p_id, public.email_connecte())
  returning id into v_id;
  return v_id;
end;
$$;

revoke execute on function public.demande_refus_mail(text, uuid, text, text) from public, anon;
grant execute on function public.demande_refus_mail(text, uuid, text, text) to authenticated;
