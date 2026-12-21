-- Espace Ainterexpo : plan de masse dessiné depuis le plan maître, sans nom d'exposant ; photo jointe à une réponse.
-- EN ATTENTE de l'accord de Morgan : rangée dans supabase/en-attente/, jamais appliquée sans son oui.
--
--   1. ainterexpo_plan_cad() : le compte du site (rubrique ainterexpo) lit la copie du plan que l'écran admin publie
--      dans outils_docs (outil implantcad, chemin ainterexpo, doc plan). Il ne lit jamais l'outil implantcad lui-même
--      (rubrique plan). La fonction ne laisse sortir que les champs de dessin d'une liste fermée : jamais le prix,
--      le prix au m², le partenaire ni le libellé d'un stand, même si une copie mal filtrée était publiée.
--      Les noms de partenaires et d'exposants cités dans les notes sont remplacés par l'écran admin avant publication.
--   2. ainterexpo_plan() renvoyait l'enseigne (nom affiché de l'exposant) des emplacements attribués au compte du site :
--      elle ne sort plus que pour l'admin complet. Le site n'a besoin que du numéro, du type, des dimensions, kW et eau.
--   3. Photo jointe à une réponse : colonne questions_site.piece_path, dossier questions/<num>/ du bucket ainterexpo
--      (envoi permis à qui écrit dans la rubrique, pour une question qui existe), fonction ainterexpo_question_piece
--      (chemin vérifié, fichier réellement envoyé, auteur et journal comme les autres réponses).
--      Le site ne supprime plus que dans ses dossiers articles/ et questions/ (avant : tout le bucket, image du plan comprise).
-- Rien n'est envoyé à personne, aucun accès n'est ouvert.

-- ===========================================================================
-- 1. Plan pour le site : copie publiée par l'admin, champs de dessin seulement
-- ===========================================================================
create or replace function droits.ainterexpo_objet_site(p_o jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select coalesce(jsonb_object_agg(e.k, e.v), '{}'::jsonb)
    from jsonb_each(p_o) as e(k, v)
   where e.k = any (array['id', 'type', 'layer', 'x', 'y', 'w', 'h', 'rot', 'pts', 'label', 'sub', 'text', 'size', 'num',
                          'kw', 'eau', 'gaz', 'fill', 'sym', 'zkind', 'hatch', 'lstyle', 'thick', 'shape', 'nofill',
                          'dash', 'face', 'door'])
     -- Un stand ne garde ni son libellé ni sa mention (souvent le nom de l'occupant), seulement « module … »
     and not (coalesce(p_o ->> 'layer', '') = 'stands'
              and (e.k = 'label' or (e.k = 'sub' and coalesce(e.v #>> '{}', '') !~ '^module')))
$$;
revoke execute on function droits.ainterexpo_objet_site(jsonb) from public, anon, authenticated;

create or replace function public.ainterexpo_plan_cad()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case when public.peut('ainterexpo', 'lecture') then (
    select jsonb_build_object(
             'version',     d.donnees -> 'version',
             'source',      d.donnees -> 'source',
             'rev',         d.donnees -> 'rev',
             'source_maj',  d.donnees -> 'source_maj',
             'fond_maj',    d.donnees -> 'fond_maj',
             'site',        d.donnees -> 'site',
             'fond',        case when jsonb_typeof(d.donnees -> 'fond') = 'array' then d.donnees -> 'fond' else '[]'::jsonb end,
             'fond_textes', case when jsonb_typeof(d.donnees -> 'fond_textes') = 'array' then d.donnees -> 'fond_textes' else '[]'::jsonb end,
             'objets',      coalesce((
                              select jsonb_agg(droits.ainterexpo_objet_site(t.o) order by t.i)
                                from jsonb_array_elements(case when jsonb_typeof(d.donnees -> 'objets') = 'array'
                                                               then d.donnees -> 'objets' else '[]'::jsonb end)
                                     with ordinality as t(o, i)
                               where jsonb_typeof(t.o) = 'object'), '[]'::jsonb),
             'maj_le',      d.maj_le)
      from public.outils_docs d
     where d.outil = 'implantcad' and d.chemin = 'ainterexpo' and d.doc_id = 'plan'
  ) end
$$;
revoke execute on function public.ainterexpo_plan_cad() from public, anon;
grant execute on function public.ainterexpo_plan_cad() to authenticated;
comment on function public.ainterexpo_plan_cad() is
  'Plan de masse pour l''espace Ainterexpo : copie publiée par l''écran admin (implantcad / ainterexpo / plan), champs de dessin d''une liste fermée, sans prix ni partenaire ni libellé de stand. Null sans la rubrique ou sans copie.';

-- ===========================================================================
-- 2. ainterexpo_plan : l'enseigne (nom de l'exposant) pour l'admin complet seulement
-- ===========================================================================
create or replace function public.ainterexpo_plan()
returns table (num text, hall text, type text, libelle text, largeur numeric, profondeur numeric, surface numeric,
               phase text, eau boolean, kw numeric, x numeric, y numeric, rotation numeric, attribue boolean, enseigne text)
language sql
stable
security definer
set search_path = ''
as $$
  select e.num, e.hall, e.type,
         case when e.type in ('partenaire', 'activation') then null else e.libelle end,
         e.largeur, e.profondeur, e.surface, e.phase, e.eau, e.kw,
         e.x, e.y, e.rotation, (e.statut = 'attribue'),
         case when e.statut = 'attribue' and e.type not in ('partenaire', 'activation') and public.est_admin_complet()
              then x.nom_affiche end
    from public.emplacements e
    left join public.exposants x on x.id = e.exposant_id
   where e.statut <> 'retire'
     and public.peut('ainterexpo', 'lecture')
   order by e.hall, e.num
$$;
revoke execute on function public.ainterexpo_plan() from public, anon;
grant execute on function public.ainterexpo_plan() to authenticated;

-- ===========================================================================
-- 3. Photo jointe à une réponse
-- ===========================================================================
alter table public.questions_site
  add column piece_path text check (char_length(piece_path) <= 300);
comment on column public.questions_site.piece_path is
  'Photo jointe par le site à sa réponse : bucket ainterexpo, questions/<num>/<fichier>. Écrite seulement par ainterexpo_question_piece.';

-- Envoi et remplacement : articles/<code existant>/ comme avant, ou questions/<num existant>/
alter policy "flore_ainterexpo_envoi" on storage.objects
  with check (bucket_id = 'ainterexpo'
              and (select public.peut('ainterexpo', 'ecriture'))
              and (((storage.foldername(name))[1] = 'articles'
                    and exists (select 1 from public.ainterexpo_articles a where a.code = (storage.foldername(name))[2]))
                or ((storage.foldername(name))[1] = 'questions'
                    and exists (select 1 from public.questions_site q where q.num::text = (storage.foldername(name))[2]))));
alter policy "flore_ainterexpo_modif" on storage.objects
  using (bucket_id = 'ainterexpo' and (select public.peut('ainterexpo', 'ecriture')))
  with check (bucket_id = 'ainterexpo'
              and (select public.peut('ainterexpo', 'ecriture'))
              and (((storage.foldername(name))[1] = 'articles'
                    and exists (select 1 from public.ainterexpo_articles a where a.code = (storage.foldername(name))[2]))
                or ((storage.foldername(name))[1] = 'questions'
                    and exists (select 1 from public.questions_site q where q.num::text = (storage.foldername(name))[2]))));

-- Suppression : le site ne supprime que dans ses dossiers (articles/, questions/), jamais l'image du plan ni le reste
alter policy "flore_ainterexpo_suppr" on storage.objects
  using (bucket_id = 'ainterexpo'
         and (select public.peut('ainterexpo', 'ecriture'))
         and ((storage.foldername(name))[1] in ('articles', 'questions') or (select public.est_admin_complet())));

-- Joindre (ou retirer, p_chemin null) la photo d'une réponse ; le fichier doit être déjà envoyé dans questions/<num>/
create or replace function public.ainterexpo_question_piece(p_num integer, p_chemin text)
returns public.questions_site
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui text := droits.ainterexpo_ecrire();
  v_c   text := nullif(btrim(coalesce(p_chemin, '')), '');
  v_q   public.questions_site;
begin
  if not exists (select 1 from public.questions_site q where q.num = p_num) then
    raise exception 'Question introuvable.';
  end if;
  if v_c is not null and not (
       char_length(v_c) <= 300
       and v_c like 'questions/' || p_num || '/%'
       and v_c !~ '\.\.'
       and exists (select 1 from storage.objects o where o.bucket_id = 'ainterexpo' and o.name = v_c)) then
    raise exception 'Photo introuvable : envoyez-la d''abord.';
  end if;
  perform set_config('flore.qui', v_qui, true);
  update public.questions_site set piece_path = v_c where num = p_num
  returning * into v_q;
  return v_q;
end;
$$;
revoke execute on function public.ainterexpo_question_piece(integer, text) from public, anon;
grant execute on function public.ainterexpo_question_piece(integer, text) to authenticated;
