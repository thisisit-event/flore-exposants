-- FLORE 2027 · Droit limité de Claude : garde-fou de plus, contre les doublons (28/12/2026)
-- La première version pouvait ouvrir une deuxième fiche à quelqu'un déjà validé avec une autre adresse. Elle s'arrête maintenant.
-- Seul changement : ce contrôle. Mêmes droits, mêmes limites que 20261228021000.

create or replace function public.claude_exposant_ouvrir(p_demande uuid, p_espace text, p_nom text default null)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_d   public.demandes_acces;
  v_x   public.exposants;
  v_n   int;
  v_nom text;
  v_deja boolean := false;
begin
  if p_espace is null or p_espace not in ('jardin', 'boutique') then
    raise exception 'Espace : jardin ou boutique seulement.' using errcode = '22023';
  end if;
  if not coalesce((select p.ouverture_exposants from public.parametres p where p.id), false) then
    raise exception 'Les espaces exposants ne sont pas ouverts.' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('claude_exposant_ouvrir'));
  if (select count(*) from public.demandes_acces d where d.traite_par = 'claude' and d.statut = 'validee' and d.traite_le > now() - interval '24 hours') >= 10 then
    raise exception 'Dix ouvertures en 24 heures : la suite revient à Morgan.' using errcode = '42501';
  end if;
  select * into v_d from public.demandes_acces where id = p_demande for update;
  if not found then raise exception 'Demande introuvable.' using errcode = '22023'; end if;
  if v_d.espace <> 'exposant' then raise exception 'Seule une demande d''exposant s''ouvre ici.' using errcode = '42501'; end if;
  if v_d.statut <> 'nouvelle' then raise exception 'Cette demande est déjà traitée.' using errcode = '22023'; end if;

  -- Même personne ou même structure déjà validée avec une autre adresse : jamais ouvert seul, la personne confirme d'abord
  if exists (select 1 from public.demandes_acces o where o.id <> v_d.id and o.espace = 'exposant' and o.statut in ('validee', 'refusee', 'retiree') and o.email <> v_d.email
              and (lower(btrim(o.structure)) = lower(btrim(v_d.structure))
                   or (lower(btrim(o.prenom)) = lower(btrim(v_d.prenom)) and lower(btrim(o.nom)) = lower(btrim(v_d.nom)))))
     or exists (select 1 from public.exposants x where x.acces_ouvert_le is not null and not (v_d.email = any (x.emails_acces))
                 and lower(btrim(x.nom_affiche)) in (lower(btrim(v_d.structure)), lower(btrim(p_nom)))) then
    raise exception 'Cette personne ou cette structure est déjà connue avec une autre adresse : à vérifier avec elle.' using errcode = '42501';
  end if;

  perform set_config('flore.qui', 'claude', true);
  select count(*) into v_n from public.exposants x where v_d.email = any (x.emails_acces) or lower(btrim(x.email)) = v_d.email;
  if v_n > 1 then raise exception 'Plusieurs fiches portent cette adresse : à trancher par Morgan.' using errcode = '42501'; end if;

  if v_n = 1 then
    select * into v_x from public.exposants x where v_d.email = any (x.emails_acces) or lower(btrim(x.email)) = v_d.email for update;
    if v_x.fiche_test or v_x.etape in ('refuse', 'desiste') or (not v_x.acces_ouvert and v_x.acces_ouvert_le is not null) then
      raise exception 'Cette fiche a été fermée, refusée ou sert d''essai : à trancher par Morgan.' using errcode = '42501';
    end if;
    v_deja := v_x.acces_ouvert and v_d.email = any (v_x.emails_acces);
    if not v_deja then
      update public.exposants
         set emails_acces = case when v_d.email = any (emails_acces) then emails_acces else emails_acces || v_d.email end,
             acces_ouvert = true, espace = coalesce(espace, p_espace), etape = case when etape = 'prospect' then 'appele' else etape end
       where id = v_x.id returning * into v_x;
    end if;
  else
    v_nom := nullif(btrim(concat_ws(' ', v_d.prenom, v_d.nom)), '');
    p_nom := left(coalesce(nullif(btrim(regexp_replace(p_nom, '[<>]', '', 'g')), ''), v_d.structure, v_nom, v_d.email), 120);
    insert into public.exposants (slug, nom_affiche, responsable, responsable_prenom, email, emails_acces, acces_ouvert, etape, espace, note_interne)
    values (droits.slug_libre(p_nom), p_nom, left(v_nom, 120), left(v_d.prenom, 60), v_d.email, array[v_d.email], true, 'appele', p_espace,
            left(concat_ws(E'\n', 'Structure indiquée : ' || v_d.structure, 'Demande d''accès : ' || v_d.message), 5000))
    returning * into v_x;
  end if;

  update public.demandes_acces set statut = 'validee', cible = v_x.id, traite_le = now(), traite_par = 'claude', maj_le = now() where id = p_demande;
  return jsonb_build_object('ok', true, 'fiche', v_x.id, 'nom', v_x.nom_affiche, 'espace', v_x.espace, 'deja_ouvert', v_deja);
end;
$$;

