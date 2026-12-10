-- FLORE 2027 · QG · 16 · Compta : verrou des notes de frais
-- Complète 20261210213000_qg_notes_de_frais (déjà appliquée : ce fichier ne la modifie pas, il remplace ses règles).
-- Décision de Morgan (10/12/2026) : une note validée, payée, exportée vers Pennylane ou archivée ne se supprime jamais,
-- même par un admin complet ou la clé secrète ; on peut toujours y joindre des justificatifs.
--
--   Supprimer               seulement une note au brouillon (trigger notes_de_frais_suppression, message clair).
--                           Une note validée pas encore payée se corrige : retour en brouillon, puis suppression.
--   Note verrouillée        payée, archivée ou exportée vers Pennylane : elle ne repasse plus en brouillon ni à une étape
--                           précédente (archivée vers payée reste possible), l'export reste noté, son contenu, ses dates
--                           de signature et de paiement ne changent plus, pour personne (note importée : son contenu reste
--                           corrigeable, comme avant).
--   Export Pennylane        seulement une note signée (signée, validée, payée ou archivée).
--   Justificatifs           une fois la note signée, seulement des ajouts à la fin de la liste : J1, J2… déjà joints ne
--                           se retirent, ne se remplacent ni ne changent de place. Les montants et signatures restent figés.
--   Fichiers (bucket compta) le fichier d'un justificatif d'une note signée ne se supprime ni ne se remplace ; le PDF et
--                           les signatures d'une note verrouillée ne se suppriment pas.
-- Droits inchangés : rubrique compta, anon : rien.

-- ===========================================================================
-- 1. Contrôles avant écriture (remplace droits.ndf_avant)
-- ===========================================================================
create or replace function droits.ndf_avant()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_j       jsonb;
  v_i       int := 0;
  v_admin   boolean := current_user <> 'authenticated' or public.est_admin_complet();
  v_ordre   text[] := array['brouillon', 'a_signer', 'signee', 'validee', 'payee', 'archivee'];
  v_verrou  boolean;
begin
  if tg_table_name = 'notes_de_frais' then
    new.numero := upper(btrim(new.numero));
    new.reference_virement := nullif(btrim(new.reference_virement), '');

    -- Justificatifs : J1, J2… dans l'ordre, rangés sous le dossier de la note
    for v_j in select value from jsonb_array_elements(new.justificatifs) loop
      v_i := v_i + 1;
      if jsonb_typeof(v_j) <> 'object'
         or exists (select 1 from jsonb_object_keys(v_j) k where k not in ('code', 'titre', 'chemin', 'type_mime'))
         or coalesce(v_j ->> 'code', '') <> 'J' || v_i
         or char_length(coalesce(v_j ->> 'titre', '')) > 200
         or coalesce(v_j ->> 'chemin', '') not like 'ndf/' || new.id::text || '/%'
         or coalesce(v_j ->> 'chemin', '') !~ '^ndf/[0-9a-f-]{36}/[A-Za-z0-9._-]{1,160}$'
         or coalesce(v_j ->> 'type_mime', '') not in ('application/pdf', 'image/jpeg', 'image/png') then
        raise exception 'Justificatif % : code J1, J2… dans l''ordre, fichier PDF, JPEG ou PNG de cette note.', v_i using errcode = '22023';
      end if;
    end loop;
    if new.pdf_chemin is not null and new.pdf_chemin not like 'ndf/' || new.id::text || '/%' then
      raise exception 'Le PDF doit être rangé dans le dossier de cette note.' using errcode = '22023';
    end if;

    if tg_op = 'UPDATE' then
      if new.id <> old.id then raise exception 'Une note ne change pas d''identifiant.'; end if;
      new.cree_le := old.cree_le;
      if new.origine <> old.origine and old.statut <> 'brouillon' then
        raise exception 'Une note signée garde son origine (créée ici ou importée).' using errcode = '42501';
      end if;
      -- Payée, archivée ou exportée vers Pennylane : verrouillée pour tout le monde, admin et clé secrète compris
      v_verrou := old.statut in ('payee', 'archivee') or old.pennylane_exporte_le is not null;

      if old.pennylane_exporte_le is not null and new.pennylane_exporte_le is null then
        raise exception 'Note exportée vers Pennylane : l''export reste noté.' using errcode = '42501';
      end if;

      if v_verrou and new.statut is distinct from old.statut then
        if new.statut = 'brouillon' then
          raise exception 'Une note payée ou exportée vers Pennylane ne repasse plus en brouillon.' using errcode = '42501';
        end if;
        if array_position(v_ordre, new.statut) < array_position(v_ordre, old.statut)
           and not (old.statut = 'archivee' and new.statut = 'payee') then
          raise exception 'Une note payée ou exportée vers Pennylane ne revient pas à une étape précédente.' using errcode = '42501';
        end if;
      end if;

      if v_verrou and old.origine = 'creee'
         and ((new.numero, new.etablie_le, new.demandeur_nom, new.demandeur_fonction, new.demandeur_adresse,
               new.demandeur_email, new.validateur, new.iban_masque, new.periode, new.explication, new.lignes, new.trajets,
               new.ik_cv, new.ik_electrique, new.tva, new.total_ttc, new.part_flore, new.part_asso, new.signe_le, new.valide_le)
              is distinct from
              (old.numero, old.etablie_le, old.demandeur_nom, old.demandeur_fonction, old.demandeur_adresse,
               old.demandeur_email, old.validateur, old.iban_masque, old.periode, old.explication, old.lignes, old.trajets,
               old.ik_cv, old.ik_electrique, old.tva, old.total_ttc, old.part_flore, old.part_asso, old.signe_le, old.valide_le)
           or (old.statut in ('payee', 'archivee')
               and (new.paye_le, new.reference_virement) is distinct from (old.paye_le, old.reference_virement))
           or (old.pdf_chemin is not null and new.pdf_chemin is distinct from old.pdf_chemin)) then
        raise exception 'Note payée ou exportée vers Pennylane : son contenu, ses signatures et son paiement ne changent plus. Seuls des justificatifs s''ajoutent.' using errcode = '42501';
      end if;

      -- Justificatifs d'une note signée : seulement des ajouts, à la fin
      if old.statut not in ('brouillon', 'a_signer') and new.statut <> 'brouillon'
         and (jsonb_array_length(new.justificatifs) < jsonb_array_length(old.justificatifs)
              or exists (select 1 from jsonb_array_elements(old.justificatifs) with ordinality as a(valeur, rang)
                          where new.justificatifs -> (a.rang::int - 1) is distinct from a.valeur)) then
        raise exception 'Note signée : un justificatif s''ajoute, il ne se retire pas et ne change pas de place.' using errcode = '42501';
      end if;

      -- Retour en brouillon (note validée pas encore payée ni exportée) : les dates d'étape sont effacées
      if new.statut = 'brouillon' and old.statut <> 'brouillon' then
        new.signe_le := null; new.valide_le := null; new.paye_le := null;
      -- Contenu figé après la signature (note créée ici) : il faut la rouvrir en brouillon
      elsif not v_verrou and old.statut in ('signee', 'validee') and old.origine = 'creee' and not v_admin
            and (new.numero, new.etablie_le, new.demandeur_nom, new.demandeur_fonction, new.demandeur_adresse,
                 new.demandeur_email, new.validateur, new.iban_masque, new.periode, new.explication, new.lignes, new.trajets,
                 new.ik_cv, new.ik_electrique, new.tva, new.total_ttc, new.part_flore, new.part_asso, new.origine)
                is distinct from
                (old.numero, old.etablie_le, old.demandeur_nom, old.demandeur_fonction, old.demandeur_adresse,
                 old.demandeur_email, old.validateur, old.iban_masque, old.periode, old.explication, old.lignes, old.trajets,
                 old.ik_cv, old.ik_electrique, old.tva, old.total_ttc, old.part_flore, old.part_asso, old.origine) then
        raise exception 'Note signée : son contenu ne change plus. Repassez-la en brouillon pour la corriger.' using errcode = '42501';
      end if;
    else
      new.cree_le := now();
    end if;

    -- Export Pennylane : seulement une note signée
    if new.pennylane_exporte_le is not null and new.statut in ('brouillon', 'a_signer') then
      raise exception 'Seule une note signée et validée s''exporte vers Pennylane.' using errcode = '22023';
    end if;

    -- Dates d'étape posées si elles manquent
    if new.statut in ('signee', 'validee', 'payee', 'archivee') then new.signe_le := coalesce(new.signe_le, current_date); end if;
    if new.statut in ('validee', 'payee', 'archivee') then new.valide_le := coalesce(new.valide_le, current_date); end if;
    if new.statut = 'payee' then new.paye_le := coalesce(new.paye_le, current_date); end if;
  end if;

  new.maj_le := now();
  new.maj_par := coalesce(nullif(current_setting('flore.qui', true), ''), public.email_connecte(), 'claude');
  return new;
end;
$$;

-- ===========================================================================
-- 2. Suppression : une note au brouillon seulement, pour tout le monde
-- ===========================================================================
create or replace function droits.ndf_avant_suppression()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.statut <> 'brouillon' or old.pennylane_exporte_le is not null then
    raise exception 'Note % : seule une note au brouillon se supprime. Une note validée se corrige en la repassant en brouillon ; une note payée ou exportée vers Pennylane reste au registre.', old.numero
      using errcode = '42501';
  end if;
  return old;
end;
$$;

create trigger notes_de_frais_suppression before delete on public.notes_de_frais
  for each row execute function droits.ndf_avant_suppression();

-- La règle ne filtre plus par étape (le trigger refuse avec un message) ; plus de passe-droit pour l'admin complet
drop policy if exists notes_de_frais_suppr on public.notes_de_frais;
create policy notes_de_frais_suppr on public.notes_de_frais for delete to authenticated
  using ((select public.peut('compta', 'ecriture')));

-- ===========================================================================
-- 3. Fichiers : justificatifs d'une note signée, PDF et signatures d'une note verrouillée
-- ===========================================================================
-- Vrai si l'objet ndf/<id>/<fichier> du bucket compta est figé :
--   un justificatif (dans la liste) d'une note signée : ni supprimé ni remplacé ;
--   p_suppression : en plus, le PDF et les signatures d'une note payée, archivée ou exportée ne se suppriment pas.
create or replace function droits.ndf_fichier_fige(p_nom text, p_suppression boolean)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.notes_de_frais n
     where split_part(p_nom, '/', 1) = 'ndf' and n.id::text = split_part(p_nom, '/', 2)
       and ((n.statut not in ('brouillon', 'a_signer')
             and exists (select 1 from jsonb_array_elements(n.justificatifs) j where j ->> 'chemin' = p_nom))
         or (p_suppression and (n.statut in ('payee', 'archivee') or n.pennylane_exporte_le is not null)
             and (p_nom = n.pdf_chemin or p_nom ~ '/signature-(demandeur|validation)\.png$'))))
$$;

drop policy if exists "flore_compta_modif" on storage.objects;
create policy "flore_compta_modif"
  on storage.objects for update to authenticated
  using (bucket_id = 'compta' and (select public.peut('compta', 'ecriture')) and not droits.ndf_fichier_fige(name, false))
  with check (bucket_id = 'compta' and (storage.foldername(name))[1] in ('ndf', 'reglages')
              and (select public.peut('compta', 'ecriture')) and not droits.ndf_fichier_fige(name, false));
drop policy if exists "flore_compta_suppr" on storage.objects;
create policy "flore_compta_suppr"
  on storage.objects for delete to authenticated
  using (bucket_id = 'compta' and (select public.peut('compta', 'ecriture')) and not droits.ndf_fichier_fige(name, true));

-- ===========================================================================
-- 4. Droits explicites (anon : rien)
-- ===========================================================================
revoke execute on function droits.ndf_avant(), droits.ndf_avant_suppression(), droits.ndf_fichier_fige(text, boolean) from public, anon;
grant execute on function droits.ndf_fichier_fige(text, boolean) to authenticated;
