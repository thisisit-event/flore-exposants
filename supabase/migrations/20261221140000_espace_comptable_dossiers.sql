-- FLORE 2027 · QG · Espace comptable : dossiers à valider avec la comptable (demande de Morgan du 21/12/2026 :
-- « mettre le formulaire modifiable sur le dash de Clara » et « les contacts et mails qu'on a »).
-- Premier dossier : le formulaire M0 association (cerfa 15909*02) à déposer au SIE après la validation de la comptable.
--
-- Une ligne de compta_dossiers = un dossier :
--   formulaire  la liste des cadres et de leurs champs (libellé, type, options), lue par l'écran : aucun libellé
--               ni aucune valeur dans le code public, tout vient de la base
--   valeurs     les valeurs des champs { clé : valeur } ; texte, case cochée (vrai / faux) ou choix parmi des options
--   contacts    les interlocuteurs utiles (service, adresse, e-mail, téléphone)
--   echanges    l'historique daté, chaque élément avec sa pièce en aperçu (bucket privé « comptable »)
--   pdf_path    le PDF à jour, régénéré par l'outil de Claude à partir des valeurs (jamais corrigé à la main)
--   a_regenerer vrai quand une valeur a changé depuis le dernier PDF
--   journal     qui a modifié quoi, quand, et qui a validé
--
-- La comptable (rubrique « comptable », écriture) et l'admin complet :
--   compta_dossier_enregistrer(code, valeurs) : seulement des champs déclarés dans le formulaire, au bon type ;
--     un changement retire la validation (le contenu validé n'est plus le même) et demande un nouveau PDF ;
--   compta_dossier_valider(code, pour) : date et auteur de la validation ; l'admin complet peut noter, pendant le
--     rendez-vous, la validation dite par la comptable (« Clara, en rendez-vous, noté par Morgan »).
-- Les noms affichés viennent des fiches (membres, admins), l'e-mail reste noté pour la trace.
-- Lecture : la rubrique comptable (lecture) et l'admin complet. Écriture directe sur la table : admin complet seul.
-- Les fichiers du bucket « comptable » : lus par les mêmes, déposés par l'admin complet (ou l'outil de Claude).

-- ===========================================================================
-- 1. Table
-- ===========================================================================
create table public.compta_dossiers (
  id            uuid primary key default gen_random_uuid(),
  code          text not null unique check (code ~ '^[a-z0-9-]{2,40}$'),
  titre         text not null check (char_length(btrim(titre)) between 2 and 160),
  sous_titre    text check (char_length(sous_titre) <= 400),
  question_num  integer references public.questions_compta (num) on delete set null,
  ordre         integer not null default 0,
  formulaire    jsonb not null default '[]'::jsonb check (jsonb_typeof(formulaire) = 'array'),
  valeurs       jsonb not null default '{}'::jsonb check (jsonb_typeof(valeurs) = 'object'),
  contacts      jsonb not null default '[]'::jsonb check (jsonb_typeof(contacts) = 'array'),
  echanges      jsonb not null default '[]'::jsonb check (jsonb_typeof(echanges) = 'array'),
  journal       jsonb not null default '[]'::jsonb check (jsonb_typeof(journal) = 'array'),
  pdf_path      text check (pdf_path ~ '^dossiers/[a-z0-9-]+/[A-Za-z0-9._-]+\.pdf$'),
  pdf_genere_le timestamptz,
  a_regenerer   boolean not null default false,
  modifie_le    timestamptz,
  modifie_par   text,
  modifie_par_nom text,
  valide_le     timestamptz,
  valide_par    text,
  valide_par_nom text,
  cree_le       timestamptz not null default now()
);
comment on table public.compta_dossiers is 'Espace comptable : dossiers à valider avec la comptable (formulaire modifiable, contacts, historique, PDF à jour).';

alter table public.compta_dossiers enable row level security;
create policy compta_dossiers_lecture on public.compta_dossiers for select to authenticated
  using ((select public.peut('comptable', 'lecture')) or (select public.est_admin_complet()));
create policy compta_dossiers_ajout on public.compta_dossiers for insert to authenticated
  with check ((select public.est_admin_complet()));
create policy compta_dossiers_modif on public.compta_dossiers for update to authenticated
  using ((select public.est_admin_complet())) with check ((select public.est_admin_complet()));
create policy compta_dossiers_suppr on public.compta_dossiers for delete to authenticated
  using ((select public.est_admin_complet()));
revoke all on public.compta_dossiers from anon;
grant select, insert, update, delete on public.compta_dossiers to authenticated;
grant all on public.compta_dossiers to service_role;

-- Nom affiché d'un compte : sa fiche de membre, sinon sa fiche d'admin, sinon l'e-mail
create or replace function droits.compta_nom(p_email text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(nullif(btrim((select m.nom from public.membres m where lower(m.email) = lower(p_email) limit 1)), ''),
                  nullif(btrim((select a.nom from public.admins a where lower(a.email) = lower(p_email) limit 1)), ''),
                  p_email)
$$;
revoke all on function droits.compta_nom(text) from public, anon;

-- ===========================================================================
-- 2. Enregistrer des valeurs (comptable ou admin complet)
-- ===========================================================================
create or replace function public.compta_dossier_enregistrer(p_code text, p_valeurs jsonb)
returns public.compta_dossiers
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_d       public.compta_dossiers;
  v_qui     text := public.email_connecte();
  v_nom     text;
  v_cle     text;
  v_val     jsonb;
  v_champ   jsonb;
  v_type    text;
  v_max     integer;
  v_change  text[] := '{}';
  v_nouv    jsonb;
begin
  if not (public.peut('comptable', 'ecriture') or public.est_admin_complet()) then
    raise exception 'Accès refusé.' using errcode = '42501';
  end if;
  if p_valeurs is null or jsonb_typeof(p_valeurs) <> 'object' then raise exception 'Valeurs illisibles.'; end if;
  if (select count(*) from jsonb_object_keys(p_valeurs)) > 200 then raise exception 'Trop de champs à la fois.'; end if;
  select * into v_d from public.compta_dossiers where code = p_code for update;
  if not found then raise exception 'Dossier introuvable.'; end if;
  v_nouv := v_d.valeurs;

  for v_cle, v_val in select key, value from jsonb_each(p_valeurs) loop
    v_champ := jsonb_path_query_first(v_d.formulaire, '$[*].champs[*] ? (@.cle == $k)', jsonb_build_object('k', v_cle));
    if v_champ is null or coalesce((v_champ ->> 'lecture_seule')::boolean, false) then
      raise exception 'Champ non modifiable : %', left(v_cle, 80);
    end if;
    v_type := coalesce(v_champ ->> 'type', 'texte');
    if jsonb_typeof(v_val) = 'null' then
      null; -- champ vidé
    elsif v_type = 'case' then
      if jsonb_typeof(v_val) <> 'boolean' then raise exception 'Case attendue : %', v_champ ->> 'libelle'; end if;
    elsif v_type = 'choix' then
      if jsonb_typeof(v_val) <> 'string'
         or not exists (select 1 from jsonb_array_elements(coalesce(v_champ -> 'options', '[]'::jsonb)) o where o ->> 'valeur' = v_val #>> '{}') then
        raise exception 'Choix inconnu : %', v_champ ->> 'libelle';
      end if;
    else
      if jsonb_typeof(v_val) <> 'string' then raise exception 'Texte attendu : %', v_champ ->> 'libelle'; end if;
      v_max := least(coalesce((v_champ ->> 'max')::integer, case when v_type = 'long' then 1200 else 300 end), 2000);
      if char_length(v_val #>> '{}') > v_max then
        raise exception 'Texte trop long pour « % » (% caractères au plus).', v_champ ->> 'libelle', v_max;
      end if;
      if (v_val #>> '{}') ~ '[\x01-\x08\x0B\x0C\x0E-\x1F\x7F]' or (v_type <> 'long' and (v_val #>> '{}') ~ '[\r\n]') then
        raise exception 'Caractère non accepté dans « % ».', v_champ ->> 'libelle';
      end if;
      v_val := to_jsonb(btrim(v_val #>> '{}'));
    end if;
    if (v_nouv -> v_cle) is distinct from v_val then
      v_change := v_change || v_cle;
      v_nouv := jsonb_set(v_nouv, array[v_cle], v_val, true);
    end if;
  end loop;

  if cardinality(v_change) = 0 then return v_d; end if;
  v_nom := droits.compta_nom(v_qui);
  update public.compta_dossiers
     set valeurs = v_nouv, a_regenerer = true, modifie_le = now(), modifie_par = v_qui, modifie_par_nom = v_nom,
         valide_le = null, valide_par = null, valide_par_nom = null,
         journal = (case when jsonb_array_length(journal) >= 300 then journal - 0 else journal end)
                   || jsonb_build_array(jsonb_build_object('le', now(), 'par', v_qui, 'nom', v_nom, 'action', 'modifie', 'champs', to_jsonb(v_change)))
   where id = v_d.id
  returning * into v_d;
  return v_d;
end;
$$;

-- ===========================================================================
-- 3. Valider (comptable ou admin complet)
-- ===========================================================================
create or replace function public.compta_dossier_valider(p_code text, p_pour text default null)
returns public.compta_dossiers
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_d    public.compta_dossiers;
  v_qui  text := public.email_connecte();
  v_nom  text := droits.compta_nom(public.email_connecte());
  v_pour text := nullif(btrim(coalesce(p_pour, '')), '');
begin
  if not (public.peut('comptable', 'ecriture') or public.est_admin_complet()) then
    raise exception 'Accès refusé.' using errcode = '42501';
  end if;
  if v_pour is not null then
    -- Validation dite en rendez-vous et notée par l'admin complet
    if not public.est_admin_complet() then raise exception 'Accès refusé.' using errcode = '42501'; end if;
    if char_length(v_pour) > 60 or v_pour ~ '[<>\r\n]' then raise exception 'Nom illisible.'; end if;
    v_nom := v_pour || ', en rendez-vous (noté par ' || v_nom || ')';
  end if;
  update public.compta_dossiers
     set valide_le = now(), valide_par = v_qui, valide_par_nom = v_nom,
         journal = (case when jsonb_array_length(journal) >= 300 then journal - 0 else journal end)
                   || jsonb_build_array(jsonb_build_object('le', now(), 'par', v_qui, 'nom', v_nom, 'action', 'valide'))
   where code = p_code
  returning * into v_d;
  if not found then raise exception 'Dossier introuvable.'; end if;
  return v_d;
end;
$$;

revoke all on function public.compta_dossier_enregistrer(text, jsonb) from public, anon;
revoke all on function public.compta_dossier_valider(text, text) from public, anon;
grant execute on function public.compta_dossier_enregistrer(text, jsonb) to authenticated;
grant execute on function public.compta_dossier_valider(text, text) to authenticated;

-- ===========================================================================
-- 4. Bucket privé « comptable » : PDF des dossiers et pièces de l'historique
-- ===========================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('comptable', 'comptable', false, 20971520, array['application/pdf', 'image/png', 'image/jpeg'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy "flore_comptable_lecture" on storage.objects for select to authenticated
  using (bucket_id = 'comptable' and ((select public.est_admin_complet()) or (select public.peut('comptable', 'lecture'))));
create policy "flore_comptable_envoi" on storage.objects for insert to authenticated
  with check (bucket_id = 'comptable' and (storage.foldername(name))[1] = 'dossiers' and (select public.est_admin_complet()));
create policy "flore_comptable_modif" on storage.objects for update to authenticated
  using (bucket_id = 'comptable' and (select public.est_admin_complet()))
  with check (bucket_id = 'comptable' and (storage.foldername(name))[1] = 'dossiers' and (select public.est_admin_complet()));
create policy "flore_comptable_suppr" on storage.objects for delete to authenticated
  using (bucket_id = 'comptable' and (select public.est_admin_complet()));
