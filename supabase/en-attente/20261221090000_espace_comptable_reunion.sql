-- FLORE 2027 · QG · Espace comptable, version « rendez-vous » (demande de Morgan du 20/12/2026 : « quand je clique sur
-- Répondre, c'est elle qui répond ? c'est moi ? » ; « un vrai signal répondu ou pas répondu » ; « ne pas répéter ce
-- qu'on a déjà » ; « fini les notes illisibles »).
--
-- Ce que la migration ajoute à questions_compta :
--   qui             qui doit répondre, écrit en clair (prénom ou rôle), affiché tel quel
--   piste           ce que nous savons déjà, ou ce que nous avons compris et qu'il faut seulement confirmer
--   source          d'où vient la piste ou la réponse (e-mail du…, contrat signé le…)
--   regroupee_avec  question regroupée avec une autre : on y répond là-bas, elle ne compte plus à part
--   reponse_mode    qui a écrit la réponse : espace (la comptable, dans son espace), reunion (dite par la comptable,
--                   saisie par Morgan pendant le rendez-vous), ecrit (reprise d'un e-mail ou d'un document, source
--                   obligatoire), decision (décision de Morgan)
--   decision        la décision de Morgan quand la réponse appelle un choix de sa part
-- et deux statuts : a_confirmer (une piste à valider d'un mot) et decision (la suite revient à Morgan).
--
-- compta_repondre() prend un 4e paramètre p_mode :
--   la comptable répond toujours en « espace » (elle ne peut pas se faire passer pour une réunion ou un document) ;
--   l'admin complet répond en « reunion » (par défaut), « ecrit » ou « decision », jamais en « espace » ;
--   p_statut 'confirme' : la piste devient la réponse (« c'est exact ») ; 'decision' (admin) : la suite revient à Morgan.
-- Une réponse écrite par l'admin est marquée lue aussitôt : Morgan ne reçoit plus de pastille pour sa propre saisie.
-- compta_decider() : Morgan inscrit sa décision et la question est réglée.
-- Aucune donnée dans ce dépôt public : les questions se remplissent dans la base.

-- ===========================================================================
-- 1. Colonnes et statuts
-- ===========================================================================
alter table public.questions_compta
  add column qui            text check (char_length(btrim(qui)) between 1 and 60),
  add column piste          text check (char_length(piste) <= 2000),
  add column source         text check (char_length(source) <= 400),
  add column regroupee_avec integer references public.questions_compta (num) on delete set null,
  add column reponse_mode   text check (reponse_mode in ('espace', 'reunion', 'ecrit', 'decision')),
  add column decision       text check (char_length(decision) <= 2000),
  add column decide_le      timestamptz;

alter table public.questions_compta add constraint questions_compta_regroupee_autre check (regroupee_avec is null or regroupee_avec <> num);
-- Une réponse reprise d'un e-mail ou d'un document cite toujours sa source
alter table public.questions_compta add constraint questions_compta_ecrit_source check (reponse_mode is distinct from 'ecrit' or char_length(btrim(coalesce(source, ''))) > 0);

alter table public.questions_compta drop constraint if exists questions_compta_statut_check;
alter table public.questions_compta add constraint questions_compta_statut_check
  check (statut in ('a_traiter', 'en_verification', 'a_confirmer', 'decision', 'repondu', 'close'));

-- ===========================================================================
-- 2. Répondre
-- ===========================================================================
drop function if exists public.compta_repondre(integer, text, text);

create function public.compta_repondre(p_num integer, p_reponse text, p_statut text default 'repondu', p_mode text default null)
returns public.questions_compta
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin boolean := public.est_admin_complet();
  v_mode  text;
  v_txt   text := nullif(btrim(coalesce(p_reponse, '')), '');
  v_q     public.questions_compta;
begin
  if not (v_admin or public.peut('comptable', 'ecriture')) then
    raise exception 'Accès refusé.' using errcode = '42501';
  end if;
  if char_length(coalesce(p_reponse, '')) > 6000 then
    raise exception 'Réponse trop longue (6 000 caractères au plus).';
  end if;

  if v_admin then
    if p_statut not in ('repondu', 'en_verification', 'confirme', 'decision') then raise exception 'Statut inconnu.'; end if;
    v_mode := coalesce(p_mode, 'reunion');
    if v_mode not in ('reunion', 'ecrit', 'decision') then raise exception 'Mode de réponse inconnu.'; end if;
  else
    if p_statut not in ('repondu', 'en_verification', 'confirme') then raise exception 'Statut inconnu.'; end if;
    v_mode := 'espace';
  end if;

  select * into v_q from public.questions_compta where num = p_num for update;
  if not found or v_q.statut = 'close' or v_q.regroupee_avec is not null then
    raise exception 'Question introuvable, close ou regroupée avec une autre.';
  end if;

  if p_statut = 'confirme' then
    if char_length(btrim(coalesce(v_q.piste, ''))) = 0 then raise exception 'Rien à confirmer sur cette question.'; end if;
    v_txt := coalesce(v_txt, v_q.piste);
  end if;
  if p_statut in ('repondu', 'confirme') and v_txt is null then
    raise exception 'Écrivez votre réponse.';
  end if;
  if v_mode = 'ecrit' and char_length(btrim(coalesce(v_q.source, ''))) = 0 then
    raise exception 'Indiquez d''abord la source (e-mail, document).';
  end if;

  update public.questions_compta
     set reponse          = coalesce(v_txt, reponse),
         statut           = case p_statut when 'confirme' then 'repondu' else p_statut end,
         reponse_mode     = case when v_txt is null then reponse_mode else v_mode end,
         repondu_le       = now(),
         repondu_par      = coalesce(public.email_connecte(), 'claude'),
         vu_par_morgan_le = case when v_admin then now() else vu_par_morgan_le end
   where num = p_num
  returning * into v_q;
  return v_q;
end;
$$;

-- ===========================================================================
-- 3. Décider (Morgan) : la question est réglée
-- ===========================================================================
create or replace function public.compta_decider(p_num integer, p_decision text)
returns public.questions_compta
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_txt text := nullif(btrim(coalesce(p_decision, '')), '');
  v_q   public.questions_compta;
begin
  if not public.est_admin_complet() then
    raise exception 'Accès refusé.' using errcode = '42501';
  end if;
  if v_txt is null then raise exception 'Écrivez la décision.'; end if;
  if char_length(v_txt) > 2000 then raise exception 'Décision trop longue (2 000 caractères au plus).'; end if;
  update public.questions_compta
     set decision = v_txt, decide_le = now(), vu_par_morgan_le = now(),
         statut = 'close'
   where num = p_num and regroupee_avec is null
  returning * into v_q;
  if not found then raise exception 'Question introuvable ou regroupée avec une autre.'; end if;
  return v_q;
end;
$$;

revoke all on function public.compta_repondre(integer, text, text, text) from public, anon;
revoke all on function public.compta_decider(integer, text) from public, anon;
grant execute on function public.compta_repondre(integer, text, text, text) to authenticated;
grant execute on function public.compta_decider(integer, text) to authenticated;
