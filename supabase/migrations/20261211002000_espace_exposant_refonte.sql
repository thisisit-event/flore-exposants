-- FLORE 2027 · Espace exposant · Refonte de l'espace (11 décembre 2026)
-- Le reste de la refonte (message d'accueil, panier d'options, texte de présentation unique, schéma du stand)
-- se fait dans l'interface, sans changement de structure.
--
-- A. Adresses de connexion (décision de Morgan du 10/12/2026) : l'exposant ajoute lui-même ses collègues, jusqu'à
--    3 adresses au total, sans validation de FLORE.
-- 1. espace_ajouter_acces(email) et espace_retirer_acces(email) : seule voie d'écriture de l'exposant sur
--    exposants.emails_acces (aucune ouverture directe de la table). SECURITY DEFINER, appelant connecté et
--    présent dans emails_acces d'une structure à l'accès ouvert. Adresse valide, normalisée (minuscules, sans
--    espaces), 3 adresses au plus, jamais celle d'une autre structure, d'un admin ou d'un membre du QG (message
--    neutre : on ne dit pas à qui elle appartient). On ne retire ni sa propre adresse ni la dernière.
-- 2. Chaque ajout et chaque retrait est noté au journal (section « acces_exposant », adresse et auteur).
-- 3. Possible à toute date, même après la date limite de la fiche.
-- 4. Aucun e-mail automatique : l'exposant prévient lui-même son collègue. Le hook de création de compte accepte
--    déjà toute adresse de emails_acces d'une structure ouverte : le collègue reçoit son code de connexion.
-- 5. Côté Dashboard, rien ne change : l'équipe modifie toujours les 3 adresses directement (règles existantes).
-- B. Signature dans « Mes engagements » : une seule façon de s'engager sur chaque point. Signer les CGV (code « cgv »)
--    vaut acceptation (exposants.cgv_acceptees passe à vrai) ; signer la charte alimentaire (code « charte_alimentaire »)
--    vaut déclaration sur l'honneur (declaration_honneur, declaration_le). Trigger sur signatures, à toute date.
-- C. Guide exposant (remplace la rubrique « Dossier exposant », table ressources gardée) : table guide_exposant,
--    une ligne par section (ancre unique citée depuis les autres rubriques, markdown, espaces ciblés ou null = tous).
--    Lecture : l'équipe (toutes les sections) et les exposants connectés à l'accès ouvert (sections publiées ; le
--    filtre par espace est fait par l'espace exposant, une section n'a rien de secret). Écriture : admin complet.
--    Le formulaire de l'édition renvoie désormais au « guide exposant » (plus de « dossier exposant »).
-- D. Dégustation autorisée dans tous les espaces (décision du 10/12/2026) : si l'exposant la propose, trois
--    engagements obligatoires s'ajoutent au formulaire (pince, cloche, vitrine réfrigérée pour le frais),
--    avec un lien vers la section « degustation » du guide.
-- Anon : aucun droit.

-- ===========================================================================
-- A. Adresses de connexion
-- ===========================================================================
-- Adresse e-mail normalisée et vérifiée (null si invalide)
create or replace function prive.email_normalise(p_email text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
           when v ~ '^[a-z0-9._%+''-]+@[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*\.[a-z]{2,}$'
                and char_length(v) <= 200
                and v !~ '\.\.'
             then v
         end
    from (select lower(regexp_replace(coalesce(p_email, ''), '\s', '', 'g')) as v) x
$$;
revoke execute on function prive.email_normalise(text) from public, anon, authenticated;

-- Ajouter un collègue
create or replace function public.espace_ajouter_acces(p_email text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_appelant text := public.email_connecte();
  v_email    text := prive.email_normalise(p_email);
  v_id       uuid;
  v_liste    text[];
begin
  if v_appelant is null then
    raise exception 'Connectez-vous pour gérer les accès à votre espace.' using errcode = '42501';
  end if;
  select e.id, e.emails_acces into v_id, v_liste
    from public.exposants e
   where e.acces_ouvert and v_appelant = any (e.emails_acces)
   limit 1
   for update;
  if v_id is null then
    raise exception 'Seules les personnes qui ont accès à cet espace peuvent y ajouter un collègue.' using errcode = '42501';
  end if;
  if v_email is null then
    raise exception 'Cette adresse e-mail n''est pas valide. Vérifiez-la, par exemple prenom@exemple.fr.';
  end if;
  if v_email = any (v_liste) then
    raise exception 'Cette adresse a déjà accès à votre espace.';
  end if;
  if cardinality(v_liste) >= 3 then
    raise exception 'Votre espace compte déjà 3 adresses, le maximum. Retirez-en une pour en ajouter une autre.';
  end if;
  if exists (select 1 from public.exposants x where x.id <> v_id and v_email = any (x.emails_acces))
     or exists (select 1 from public.admins a where a.email = v_email)
     or exists (select 1 from public.membres m where m.email = v_email) then
    raise exception 'Cette adresse ne peut pas être ajoutée. Pour toute question, écrivez-nous dans Mes demandes.';
  end if;

  -- Le journal automatique de la table est remplacé par la ligne ci-dessous (adresse et auteur)
  perform set_config('flore.qui', 'exposant', true);
  update public.exposants set emails_acces = v_liste || v_email where id = v_id;
  insert into public.journal (exposant_id, qui, action, section, details)
  values (v_id, 'exposant', 'ajout', 'acces_exposant', jsonb_build_object('email', v_email, 'par', v_appelant));

  return jsonb_build_object('fiche', prive.fiche_json(v_id));
end;
$$;

-- Retirer un collègue (jamais sa propre adresse, jamais la dernière)
create or replace function public.espace_retirer_acces(p_email text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_appelant text := public.email_connecte();
  v_email    text := lower(regexp_replace(coalesce(p_email, ''), '\s', '', 'g'));
  v_id       uuid;
  v_liste    text[];
begin
  if v_appelant is null then
    raise exception 'Connectez-vous pour gérer les accès à votre espace.' using errcode = '42501';
  end if;
  select e.id, e.emails_acces into v_id, v_liste
    from public.exposants e
   where e.acces_ouvert and v_appelant = any (e.emails_acces)
   limit 1
   for update;
  if v_id is null then
    raise exception 'Seules les personnes qui ont accès à cet espace peuvent en retirer un collègue.' using errcode = '42501';
  end if;
  if v_email = v_appelant then
    raise exception 'Vous ne pouvez pas retirer votre propre adresse. Demandez à un collègue de le faire, ou écrivez-nous dans Mes demandes.';
  end if;
  if not (v_email = any (v_liste)) then
    raise exception 'Cette adresse n''a pas accès à votre espace.';
  end if;
  if cardinality(v_liste) <= 1 then
    raise exception 'Votre espace doit garder au moins une adresse de connexion.';
  end if;

  perform set_config('flore.qui', 'exposant', true);
  update public.exposants set emails_acces = array_remove(v_liste, v_email) where id = v_id;
  insert into public.journal (exposant_id, qui, action, section, details)
  values (v_id, 'exposant', 'suppression', 'acces_exposant', jsonb_build_object('email', v_email, 'par', v_appelant));

  return jsonb_build_object('fiche', prive.fiche_json(v_id));
end;
$$;

revoke execute on function public.espace_ajouter_acces(text) from public, anon;
revoke execute on function public.espace_retirer_acces(text) from public, anon;
grant execute on function public.espace_ajouter_acces(text) to authenticated;
grant execute on function public.espace_retirer_acces(text) to authenticated;

comment on function public.espace_ajouter_acces(text) is 'L''exposant connecté ajoute une adresse de connexion à sa structure (3 au plus, aucune adresse d''une autre structure, d''un admin ou d''un membre). Journalisé. Possible à toute date. Aucun e-mail envoyé.';
comment on function public.espace_retirer_acces(text) is 'L''exposant connecté retire une adresse de connexion de sa structure (jamais la sienne ni la dernière). Journalisé. Possible à toute date.';

-- ===========================================================================
-- B. La CGV signée vaut acceptation, la charte signée vaut déclaration sur l'honneur
-- ===========================================================================
create or replace function prive.signatures_engagements()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code text;
begin
  select d.code into v_code from public.documents_a_signer d where d.id = new.document_id;
  -- La signature est déjà au journal (espace_signer) : pas de seconde ligne pour ces deux cases
  perform set_config('flore.qui', 'exposant', true);
  if v_code = 'cgv' then
    update public.exposants set cgv_acceptees = true where id = new.exposant_id and not cgv_acceptees;
  elsif v_code = 'charte_alimentaire' then
    update public.exposants set declaration_honneur = true, declaration_le = coalesce(declaration_le, new.signe_le)
     where id = new.exposant_id and not declaration_honneur;
  end if;
  return null;
end;
$$;
revoke execute on function prive.signatures_engagements() from public, anon, authenticated;

create trigger signatures_engagements after insert on public.signatures
  for each row execute function prive.signatures_engagements();

-- ===========================================================================
-- C. Guide exposant
-- ===========================================================================
create table public.guide_exposant (
  id       uuid primary key default gen_random_uuid(),
  ancre    text not null unique check (ancre ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(ancre) <= 60),
  ordre    integer not null default 0,
  titre    text not null check (char_length(titre) between 2 and 200),
  contenu  text not null default '' check (char_length(contenu) <= 50000),
  espaces  text[] check (espaces is null or (cardinality(espaces) >= 1 and espaces <@ array['jardin', 'boutique', 'foodtruck', 'cocon'])),
  publie   boolean not null default false,
  cree_le  timestamptz not null default now(),
  maj_le   timestamptz not null default now(),
  maj_par  text check (char_length(maj_par) <= 200)
);
comment on table public.guide_exposant is 'Guide exposant FLORE, section par section (markdown). ancre : identifiant stable cité par les liens « Voir le guide » de l''espace exposant (#/guide/<ancre>). espaces null = toutes les sections. Lecture exposant : sections publiées. Écriture : admin complet.';

create or replace function prive.guide_exposant_maj()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.maj_le := now();
  new.maj_par := coalesce(public.email_connecte(), 'claude');
  new.ancre := lower(btrim(new.ancre));
  return new;
end;
$$;
revoke execute on function prive.guide_exposant_maj() from public, anon, authenticated;
create trigger guide_exposant_maj before insert or update on public.guide_exposant
  for each row execute function prive.guide_exposant_maj();

alter table public.guide_exposant enable row level security;
create policy guide_exposant_lecture on public.guide_exposant for select to authenticated
  using ((select public.est_admin()) or (publie and (select public.mon_exposant_id()) is not null));
create policy guide_exposant_ajout on public.guide_exposant for insert to authenticated
  with check ((select public.est_admin_complet()));
create policy guide_exposant_modif on public.guide_exposant for update to authenticated
  using ((select public.est_admin_complet())) with check ((select public.est_admin_complet()));
create policy guide_exposant_suppr on public.guide_exposant for delete to authenticated
  using ((select public.est_admin_complet()));
revoke all on public.guide_exposant from public, anon;
grant select, insert, update, delete on public.guide_exposant to authenticated;

-- Le formulaire de l'édition parle du guide exposant (le « dossier exposant » n'existe plus)
update public.parametres
   set formulaire = replace(formulaire::text, 'dossier exposant', 'guide exposant')::jsonb
 where formulaire is not null and formulaire::text like '%dossier exposant%';

-- Dégustation (décision de Morgan du 10/12/2026) : autorisée dans tous les espaces, aux mêmes conditions.
-- Si l'exposant répond « oui » à `degustation`, trois engagements obligatoires s'affichent juste en dessous
-- (même mécanisme que les règles de la friteuse : `si` sur une réponse). `guide` = ancre de guide_exposant.
-- Sans effet si le formulaire n'a pas de question `degustation` ; ne s'ajoute qu'une fois.
update public.parametres p
   set formulaire = (
     select jsonb_agg(x.q order by x.n, x.k)
       from (
         select f.n, 0 as k,
                case when f.q ->> 'id' = 'degustation'
                     then f.q || jsonb_build_object(
                       'aide', 'Autorisée dans tous les espaces, aux mêmes conditions : une pince pour servir, les produits à goûter sous cloche, le frais en vitrine réfrigérée.',
                       'guide', 'degustation')
                     else f.q end as q
           from jsonb_array_elements(p.formulaire) with ordinality f(q, n)
         union all
         select f.n, d.k, d.q
           from jsonb_array_elements(p.formulaire) with ordinality f(q, n)
          cross join (values
            (1, '{"id":"degustation_pince","section":"produits","bloc":"vente","type":"case","obligatoire":true,"si":{"champ":"degustation","egal":true},"libelle":"Je sers avec une pince."}'::jsonb),
            (2, '{"id":"degustation_cloche","section":"produits","bloc":"vente","type":"case","obligatoire":true,"si":{"champ":"degustation","egal":true},"libelle":"Les produits à goûter sont sous une cloche ou un support fermé."}'::jsonb),
            (3, '{"id":"degustation_froid","section":"produits","bloc":"vente","type":"case","obligatoire":true,"si":{"champ":"degustation","egal":true},"libelle":"Si je propose des produits frais à goûter, ils sont dans une vitrine réfrigérée."}'::jsonb)
          ) d(k, q)
          where f.q ->> 'id' = 'degustation'
       ) x)
 where exists (select 1 from jsonb_array_elements(p.formulaire) f where f ->> 'id' = 'degustation')
   and not exists (select 1 from jsonb_array_elements(p.formulaire) f where f ->> 'id' = 'degustation_pince');
