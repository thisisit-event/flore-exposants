-- FLORE 2027 · Droit limité : Claude ouvre l'espace d'un exposant et choisit Jardin des Saveurs ou Boutique
-- Demande de Morgan, 28/12/2026 : « au moins valider leur espace exposant et choisir s'ils seraient au jardin des saveurs ou en boutique ».
--
-- CE QUE ÇA PERMET : à partir d'une demande d'accès « exposant » encore nouvelle, ouvrir la fiche et poser son espace.
-- CE QUE ÇA NE PERMET PAS : refuser, retirer un accès, toucher aux partenaires, à l'équipe, à la presse ou aux comptes,
--   rouvrir une fiche fermée, refusée ou désistée, changer un espace déjà choisi, donner un emplacement, ouvrir un paiement.
-- QUI : la clé du serveur seulement (service_role). Aucun compte du Dashboard ni visiteur. Dix ouvertures par jour au plus. Tout est au journal.
-- POUR LE COUPER : drop function public.claude_exposant_ouvrir(uuid, text, text);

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

revoke all on function public.claude_exposant_ouvrir(uuid, text, text) from public, anon, authenticated;
grant execute on function public.claude_exposant_ouvrir(uuid, text, text) to service_role;
comment on function public.claude_exposant_ouvrir(uuid, text, text) is 'Droit limité donné par Morgan le 28/12/2026 : ouvrir un exposant depuis sa demande, au Jardin des Saveurs ou à la Boutique. Rien d''autre.';
