-- FLORE 2027 · QG · Espace « Comptable » (demande de Morgan du 11/12/2026 : « on fait comme avec Lény, un espace
-- hyper facile » pour la comptable, au lieu d'un long e-mail).
--
--   rubrique « comptable »   seule rubrique de ce compte : les questions, rien d'autre (ni BP, ni exposants, ni contrats)
--   questions_compta         une question, son contexte, l'enjeu, l'échéance ; la réponse de la comptable
--   compta_repondre()        la comptable répond (ou indique qu'elle vérifie) ; journalisé dans le champ repondu_par
--   compta_question_vue()    Morgan marque une réponse comme lue
--
-- Personne n'a accès à rien tant que Morgan ne l'a pas ajouté dans l'onglet Accès ; ajouter quelqu'un n'envoie rien.
-- La table est créée vide : les questions se remplissent dans la base, jamais dans ce dépôt public.

-- ===========================================================================
-- 1. La rubrique « comptable »
-- ===========================================================================
create or replace function droits.rubriques_qg()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['tableau', 'exposants', 'plan', 'partenaires', 'activations', 'artistes', 'artistes_contrats',
               'artistes_logistique', 'technique', 'equipes', 'invitations', 'compta', 'association', 'ainterexpo', 'presse',
               'comptable']
$$;

alter table public.acces drop constraint if exists acces_rubrique_check;
alter table public.acces add constraint acces_rubrique_check
  check (rubrique in ('tableau', 'exposants', 'plan', 'partenaires', 'activations', 'artistes', 'artistes_contrats',
                      'artistes_logistique', 'technique', 'equipes', 'invitations', 'compta', 'association', 'ainterexpo',
                      'presse', 'comptable'));

alter table public.outils drop constraint if exists outils_rubrique_check;
alter table public.outils add constraint outils_rubrique_check
  check (rubrique in ('tableau', 'exposants', 'plan', 'partenaires', 'activations', 'artistes', 'artistes_contrats',
                      'artistes_logistique', 'technique', 'equipes', 'invitations', 'compta', 'association', 'ainterexpo',
                      'presse', 'comptable'));

-- ===========================================================================
-- 2. La table
-- ===========================================================================
create table public.questions_compta (
  num              integer primary key check (num between 1 and 10000),
  theme            text not null check (char_length(btrim(theme)) between 1 and 80),
  question         text not null check (char_length(btrim(question)) between 1 and 2000),
  contexte         text check (char_length(contexte) <= 3000),
  enjeu            text check (char_length(enjeu) <= 200),
  echeance         date,
  priorite         smallint not null default 2 check (priorite between 1 and 3),
  reponse          text check (char_length(reponse) <= 6000),
  statut           text not null default 'a_traiter' check (statut in ('a_traiter', 'en_verification', 'repondu', 'close')),
  repondu_le       timestamptz,
  repondu_par      text check (char_length(repondu_par) <= 200),
  vu_par_morgan_le timestamptz,
  ordre            integer not null default 0,
  cree_le          timestamptz not null default now(),
  maj_le           timestamptz not null default now()
);
create index questions_compta_tri on public.questions_compta (statut, priorite, echeance, ordre, num);

create or replace function droits.questions_compta_maj()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.maj_le := now();
  return new;
end;
$$;
create trigger questions_compta_maj before update on public.questions_compta
  for each row execute function droits.questions_compta_maj();

-- ===========================================================================
-- 3. Règles d'accès : lecture pour la rubrique, écriture directe pour l'admin complet seulement
-- ===========================================================================
alter table public.questions_compta enable row level security;

create policy questions_compta_lecture on public.questions_compta for select to authenticated
  using ((select public.peut('comptable', 'lecture')) or (select public.est_admin_complet()));
create policy questions_compta_ajout on public.questions_compta for insert to authenticated
  with check ((select public.est_admin_complet()));
create policy questions_compta_modif on public.questions_compta for update to authenticated
  using ((select public.est_admin_complet())) with check ((select public.est_admin_complet()));
create policy questions_compta_suppr on public.questions_compta for delete to authenticated
  using ((select public.est_admin_complet()));

revoke all on public.questions_compta from anon;
grant select, insert, update, delete on public.questions_compta to authenticated;
grant all on public.questions_compta to service_role;

-- ===========================================================================
-- 4. Fonctions
-- ===========================================================================
-- La comptable répond : p_statut 'repondu' (réponse obligatoire) ou 'en_verification' (« je vérifie », note facultative)
create or replace function public.compta_repondre(p_num integer, p_reponse text, p_statut text default 'repondu')
returns public.questions_compta
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui text;
  v_q   public.questions_compta;
begin
  if not (public.peut('comptable', 'ecriture') or public.est_admin_complet()) then
    raise exception 'Accès refusé.' using errcode = '42501';
  end if;
  if p_statut not in ('repondu', 'en_verification') then
    raise exception 'Statut inconnu.';
  end if;
  if p_statut = 'repondu' and char_length(btrim(coalesce(p_reponse, ''))) = 0 then
    raise exception 'Écrivez votre réponse.';
  end if;
  if char_length(coalesce(p_reponse, '')) > 6000 then
    raise exception 'Réponse trop longue (6 000 caractères au plus).';
  end if;
  v_qui := coalesce(public.email_connecte(), 'claude');
  update public.questions_compta
     set reponse     = nullif(btrim(coalesce(p_reponse, '')), ''),
         statut      = p_statut,
         repondu_le  = now(),
         repondu_par = v_qui
   where num = p_num and statut <> 'close'
  returning * into v_q;
  if not found then raise exception 'Question introuvable ou close.'; end if;
  return v_q;
end;
$$;

-- Morgan : réponse lue (et, s'il le souhaite, question close)
create or replace function public.compta_question_vue(p_num integer, p_close boolean default false)
returns public.questions_compta
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_q public.questions_compta;
begin
  if not public.est_admin_complet() then
    raise exception 'Accès refusé.' using errcode = '42501';
  end if;
  update public.questions_compta
     set vu_par_morgan_le = now(),
         statut = case when p_close then 'close' else statut end
   where num = p_num
  returning * into v_q;
  if not found then raise exception 'Question introuvable.'; end if;
  return v_q;
end;
$$;

revoke all on function public.compta_repondre(integer, text, text) from public, anon;
revoke all on function public.compta_question_vue(integer, boolean) from public, anon;
grant execute on function public.compta_repondre(integer, text, text) to authenticated;
grant execute on function public.compta_question_vue(integer, boolean) to authenticated;
