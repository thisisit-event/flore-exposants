-- FLORE 2027 · Jeu concours FLORE x Schär (demande de Morgan du 16/12/2026) : une page dédiée Schär où l'on peut
-- acheter son billet et participer à un jeu gratuit, sans obligation d'achat (un colis de produits Schär chaque mois,
-- un grand colis de 250 € TTC le jour du festival). Schär y gagne des contacts qualifiés, avec leur accord explicite.
--
--   jeu_participations   une ligne par adresse e-mail et par jeu : prénom, nom, e-mail, code postal, et deux accords
--                        SÉPARÉS et FACULTATIFS (offres de Dr. Schär France ; nouvelles de FLORE), chacun avec sa date
--                        et le texte exact affiché. Aucune donnée de santé.
--   jeu_participer()     exécutable par anon seulement quand Morgan ouvre le jeu (parametres.jeu_schar_ouvert, fermé
--                        par défaut) et jusqu'au 16/04/2027 à 23h59 (heure de Paris) ; réponse identique que l'adresse
--                        soit nouvelle ou non ; un accord donné n'est jamais retiré par une nouvelle participation.
--   jeu_transmissibles_schar()  la liste à transmettre à Schär : seulement les accords Schär en cours.
--
-- Sécurité par la base : rien n'est lisible par anon ; lecture, mise à jour (tirage, transmission, retrait d'accord)
-- et suppression (droit à l'effacement) réservées à la rubrique partenaires en écriture.

alter table public.parametres add column if not exists jeu_schar_ouvert boolean not null default false;
comment on column public.parametres.jeu_schar_ouvert is
  'Vrai : la page du jeu FLORE x Schär accepte les participations (jeu_participer ouverte aux visiteurs). Faux par défaut.';

create table public.jeu_participations (
  id                  uuid primary key default gen_random_uuid(),
  jeu                 text not null default 'flore-schar-2027' check (jeu ~ '^[a-z0-9-]{3,40}$'),
  email               text not null check (email = lower(email) and char_length(email) <= 200 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  prenom              text not null check (char_length(prenom) between 1 and 80),
  nom                 text not null check (char_length(nom) between 1 and 80),
  code_postal         text not null check (code_postal ~ '^[0-9A-Z][0-9A-Z -]{2,9}$'),
  reglement_version   text not null check (char_length(reglement_version) <= 20),
  accord_schar        boolean not null default false,
  accord_schar_le     timestamptz,
  accord_schar_texte  text check (char_length(accord_schar_texte) <= 400),
  accord_flore        boolean not null default false,
  accord_flore_le     timestamptz,
  accord_flore_texte  text check (char_length(accord_flore_texte) <= 400),
  retrait_schar_le    timestamptz,
  retrait_flore_le    timestamptz,
  transmis_schar_le   timestamptz,
  gagnant_tirage      text check (gagnant_tirage ~ '^[0-9]{4}-[0-9]{2}(-[0-9]{2})?$'),
  origine             text check (origine ~ '^[a-z0-9-]{1,30}$'),
  cree_le             timestamptz not null default now(),
  maj_le              timestamptz not null default now(),
  unique (jeu, email),
  check (not accord_schar or (accord_schar_le is not null and accord_schar_texte is not null)),
  check (not accord_flore or (accord_flore_le is not null and accord_flore_texte is not null))
);
create index jeu_participations_jeu on public.jeu_participations (jeu, cree_le desc);

-- Liste d'opposition : l'empreinte (SHA-256) de l'adresse d'une participation effacée ou dont un accord a été retiré.
-- Une nouvelle participation de cette adresse ne rallume jamais d'accord (relecture sécurité du 16/12/2026).
create table public.jeu_oppositions (
  email_empreinte text not null,
  cible           text not null check (cible in ('schar', 'flore')),
  cree_le         timestamptz not null default now(),
  primary key (email_empreinte, cible)
);
alter table public.jeu_oppositions enable row level security;
revoke all on table public.jeu_oppositions from public, anon, authenticated;
grant all on public.jeu_oppositions to service_role;

-- Débit par visiteur : empreinte de l'adresse IP (jamais l'IP en clair), gardée 24 heures au plus
create table public.jeu_debit (
  ip_empreinte text not null,
  le           timestamptz not null default now()
);
create index jeu_debit_ip on public.jeu_debit (ip_empreinte, le);
alter table public.jeu_debit enable row level security;
revoke all on table public.jeu_debit from public, anon, authenticated;
grant all on public.jeu_debit to service_role;

create or replace function droits.empreinte(p text)
returns text language sql immutable set search_path = ''
as $$ select encode(pg_catalog.sha256(pg_catalog.convert_to(lower(btrim(coalesce(p, ''))), 'UTF8')), 'hex') $$;
comment on table public.jeu_participations is
  'Jeu concours FLORE x Schär : participations (aucune donnée de santé). Accords séparés et facultatifs, datés, texte affiché conservé.';

alter table public.jeu_participations enable row level security;
create policy jeu_participations_lecture on public.jeu_participations for select to authenticated
  using ((select droits.peut('partenaires', 'ecriture')));
create policy jeu_participations_maj on public.jeu_participations for update to authenticated
  using ((select droits.peut('partenaires', 'ecriture'))) with check ((select droits.peut('partenaires', 'ecriture')));
create policy jeu_participations_suppr on public.jeu_participations for delete to authenticated
  using ((select droits.peut('partenaires', 'ecriture')));
revoke all on table public.jeu_participations from public, anon, authenticated;
grant select, delete on public.jeu_participations to authenticated;
grant update (transmis_schar_le, gagnant_tirage, maj_le) on public.jeu_participations to authenticated;
grant all on public.jeu_participations to service_role;

-- Ouvrir ou fermer la participation publique avec l'interrupteur
create or replace function droits.jeu_schar_interrupteur()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.jeu_schar_ouvert then
    grant execute on function public.jeu_participer(text, text, text, text, boolean, boolean, boolean, text) to anon;
  else
    revoke execute on function public.jeu_participer(text, text, text, text, boolean, boolean, boolean, text) from anon;
  end if;
  return null;
end;
$$;

-- La participation publique : textes des accords fixés ici (ceux de la page), jamais fournis par le visiteur
create or replace function public.jeu_participer(p_email text, p_prenom text, p_nom text, p_code_postal text,
                                                 p_reglement boolean, p_accord_schar boolean default false,
                                                 p_accord_flore boolean default false, p_origine text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_jeu       constant text := 'flore-schar-2027';
  c_reglement constant text := 'v1';
  c_fin       constant timestamptz := '2027-04-16 23:59:59 Europe/Paris';
  c_schar     constant text := 'J''accepte que Dr. Schär France reçoive mes coordonnées (prénom, nom, e-mail, code postal) pour m''envoyer ses offres et nouveautés.';
  c_flore     constant text := 'Je souhaite recevoir les nouvelles de FLORE Festival.';
  v_e   text := lower(btrim(coalesce(p_email, '')));
  v_cp  text := upper(btrim(coalesce(p_code_postal, '')));
  v_pre text := droits.texte_court(p_prenom, 80, 'Prénom');
  v_nom text := droits.texte_court(p_nom, 80, 'Nom');
  v_ori text := nullif(lower(btrim(coalesce(p_origine, ''))), '');
  v_ip text; v_ipe text;
  v_opp_schar boolean; v_opp_flore boolean; v_schar boolean; v_flore boolean;
begin
  if not coalesce((select x.jeu_schar_ouvert from public.parametres x limit 1), false) then
    raise exception 'Le jeu n''est pas encore ouvert.' using errcode = '42501';
  end if;
  if now() > c_fin then raise exception 'Le jeu est terminé. Merci pour votre intérêt !' using errcode = '22023'; end if;
  if p_reglement is distinct from true then raise exception 'Merci d''accepter le règlement du jeu.' using errcode = '22023'; end if;
  if char_length(v_e) > 200 or v_e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or v_e ~ '[<>"''`]' then raise exception 'Adresse e-mail illisible.' using errcode = '22023'; end if;
  if v_pre is null or v_nom is null then raise exception 'Merci d''indiquer votre prénom et votre nom.' using errcode = '22023'; end if;
  if v_cp !~ '^[0-9A-Z][0-9A-Z -]{2,9}$' then raise exception 'Code postal illisible.' using errcode = '22023'; end if;
  if v_ori is not null and v_ori !~ '^[a-z0-9-]{1,30}$' then v_ori := null; end if;
  -- Débit : 5 envois par heure et par visiteur (IP lue dans les en-têtes de la requête, gardée sous forme d'empreinte),
  -- et un fusible global de 5 000 par heure
  v_ip := nullif(btrim(split_part(coalesce(
            (nullif(current_setting('request.headers', true), '')::json) ->> 'cf-connecting-ip',
            (nullif(current_setting('request.headers', true), '')::json) ->> 'x-forwarded-for', ''), ',', 1)), '');
  delete from public.jeu_debit d where d.le < now() - interval '1 day';
  if v_ip is not null then
    v_ipe := droits.empreinte(v_ip);
    if (select count(*) from public.jeu_debit d where d.ip_empreinte = v_ipe and d.le > now() - interval '1 hour') >= 5 then
      raise exception 'Plusieurs participations viennent d''arriver depuis votre connexion : réessayez dans une heure.' using errcode = '22023';
    end if;
    insert into public.jeu_debit (ip_empreinte) values (v_ipe);
  end if;
  if (select count(*) from public.jeu_participations j where j.cree_le > now() - interval '1 hour') >= 5000 then
    raise exception 'Beaucoup de participations en ce moment : réessayez dans une heure.' using errcode = '22023';
  end if;
  -- Adresse sur la liste d'opposition : la participation compte, mais l'accord concerné ne se rallume pas
  v_opp_schar := exists (select 1 from public.jeu_oppositions o where o.email_empreinte = droits.empreinte(v_e) and o.cible = 'schar');
  v_opp_flore := exists (select 1 from public.jeu_oppositions o where o.email_empreinte = droits.empreinte(v_e) and o.cible = 'flore');
  v_schar := coalesce(p_accord_schar, false) and not v_opp_schar;
  v_flore := coalesce(p_accord_flore, false) and not v_opp_flore;

  insert into public.jeu_participations as j (jeu, email, prenom, nom, code_postal, reglement_version,
                                              accord_schar, accord_schar_le, accord_schar_texte,
                                              accord_flore, accord_flore_le, accord_flore_texte, origine)
  values (c_jeu, v_e, v_pre, v_nom, v_cp, c_reglement,
          v_schar, case when v_schar then now() end, case when v_schar then c_schar end,
          v_flore, case when v_flore then now() end, case when v_flore then c_flore end, v_ori)
  on conflict (jeu, email) do update
    set accord_schar       = j.accord_schar or (excluded.accord_schar and j.retrait_schar_le is null),
        accord_schar_le    = case when excluded.accord_schar and not j.accord_schar and j.retrait_schar_le is null then now() else j.accord_schar_le end,
        accord_schar_texte = case when excluded.accord_schar and not j.accord_schar and j.retrait_schar_le is null then c_schar else j.accord_schar_texte end,
        accord_flore       = j.accord_flore or (excluded.accord_flore and j.retrait_flore_le is null),
        accord_flore_le    = case when excluded.accord_flore and not j.accord_flore and j.retrait_flore_le is null then now() else j.accord_flore_le end,
        accord_flore_texte = case when excluded.accord_flore and not j.accord_flore and j.retrait_flore_le is null then c_flore else j.accord_flore_texte end,
        maj_le             = now();
  return jsonb_build_object('ok', true);
end;
$$;

-- Retirer un accord (demande reçue par e-mail) : l'accord passe à faux, la date de retrait est notée
create or replace function public.jeu_retirer_accord(p_email text, p_cible text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v_e text := lower(btrim(coalesce(p_email, ''))); n int;
begin
  if not droits.peut('partenaires', 'ecriture') then raise exception 'Accès refusé.' using errcode = '42501'; end if;
  if p_cible not in ('schar', 'flore') then raise exception 'Accord inconnu.' using errcode = '22023'; end if;
  -- La preuve de l'accord (date, texte) est gardée ; seul l'accord passe à faux, avec la date du retrait
  if p_cible = 'schar' then
    update public.jeu_participations set accord_schar = false, retrait_schar_le = now(), maj_le = now() where email = v_e and accord_schar;
  else
    update public.jeu_participations set accord_flore = false, retrait_flore_le = now(), maj_le = now() where email = v_e and accord_flore;
  end if;
  get diagnostics n = row_count;
  insert into public.jeu_oppositions (email_empreinte, cible) values (droits.empreinte(v_e), p_cible) on conflict do nothing;
  return jsonb_build_object('ok', true, 'retraits', n);
end;
$$;

-- La liste à transmettre à Schär : accords Schär en cours seulement (ce que prévoit l'accord de partage)
create or replace function public.jeu_transmissibles_schar(p_depuis timestamptz default null)
returns table (prenom text, nom text, email text, code_postal text, accord_le timestamptz, accord_texte text)
language sql
security invoker
set search_path = ''
as $$
  select case when j.prenom ~ '^[=+@-]' then '''' || j.prenom else j.prenom end,
         case when j.nom ~ '^[=+@-]' then '''' || j.nom else j.nom end,
         j.email, j.code_postal, j.accord_schar_le, j.accord_schar_texte
    from public.jeu_participations j
   where j.accord_schar and (p_depuis is null or j.accord_schar_le > p_depuis)
   order by j.accord_schar_le
$$;

-- Effacement d'une participation (droit à l'effacement) : l'adresse rejoint la liste d'opposition pour les deux accords
create or replace function droits.jeu_effacement_opposition()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.jeu_oppositions (email_empreinte, cible)
  values (droits.empreinte(old.email), 'schar'), (droits.empreinte(old.email), 'flore') on conflict do nothing;
  return old;
end;
$$;
create trigger jeu_participations_effacement after delete on public.jeu_participations
  for each row execute function droits.jeu_effacement_opposition();

create trigger parametres_jeu_schar_interrupteur after update of jeu_schar_ouvert on public.parametres
  for each row when (old.jeu_schar_ouvert is distinct from new.jeu_schar_ouvert)
  execute function droits.jeu_schar_interrupteur();

revoke execute on function droits.jeu_schar_interrupteur(), droits.jeu_effacement_opposition(), droits.empreinte(text),
  public.jeu_participer(text, text, text, text, boolean, boolean, boolean, text),
  public.jeu_retirer_accord(text, text), public.jeu_transmissibles_schar(timestamptz)
  from public, anon;
revoke execute on function droits.jeu_schar_interrupteur(), droits.jeu_effacement_opposition(), droits.empreinte(text),
  public.jeu_participer(text, text, text, text, boolean, boolean, boolean, text) from authenticated;
grant execute on function public.jeu_retirer_accord(text, text), public.jeu_transmissibles_schar(timestamptz) to authenticated;
