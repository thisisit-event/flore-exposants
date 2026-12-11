-- Raccord entre le pointage des bénévoles (onglet Équipes) et le journal des tablettes d'accueil (table pointages).
--
-- benevole_pointer marque l'accréditation de la personne arrivée (ou l'annule) sans rien écrire dans pointages :
-- les tablettes d'accueil, qui suivent pointages en direct, ne voyaient pas ce changement avant leur prochain
-- rechargement. Désormais chaque changement d'accréditation fait par l'onglet Équipes ajoute une ligne de pointage
-- (arrivée ou annulation, avec l'arrivée annulée quand on la connaît), comme un geste de tablette.
-- Rien d'autre ne change : mêmes droits, même retour, mêmes règles (une arrivée pointée à l'accueil n'est jamais
-- effacée par l'onglet Équipes).

create or replace function public.benevole_pointer(p_affectation uuid, p_arrive boolean default true)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qui   text := droits.equipes_ecrire();
  v_a     public.affectations;
  v_avant timestamptz;
  v_acc   int := 0;
begin
  select * into v_a from public.affectations where id = p_affectation for update;
  if not found then raise exception 'Affectation introuvable.'; end if;
  v_avant := v_a.arrive_le;
  perform set_config('flore.qui', v_qui, true);
  if coalesce(p_arrive, true) then
    if v_a.arrive_le is null then
      update public.affectations set arrive_le = now(), arrive_par = v_qui where id = p_affectation returning * into v_a;
    end if;
    with m as (
      update public.accreditations
         set arrive_le = v_a.arrive_le
       where source = 'equipes' and source_id = v_a.personne_id::text and source_cle = 'personne' and arrive_le is null
       returning id, arrive_le
    )
    insert into public.pointages (id, accreditation_id, action, nombre, arrives_apres, places, le)
    select gen_random_uuid(), m.id, 'arrivee', 1, 1, 1, m.arrive_le from m;
    get diagnostics v_acc = row_count;
  elsif v_a.arrive_le is not null then
    update public.affectations set arrive_le = null, arrive_par = null where id = p_affectation returning * into v_a;
    with m as (
      update public.accreditations
         set arrive_le = null
       where source = 'equipes' and source_id = v_a.personne_id::text and source_cle = 'personne' and arrive_le = v_avant
         and not exists (select 1 from public.affectations x where x.personne_id = v_a.personne_id and x.arrive_le is not null)
       returning id
    )
    insert into public.pointages (id, accreditation_id, action, nombre, annule, arrives_apres, places, le)
    select gen_random_uuid(), m.id, 'annulation', 1,
           (select t.id from public.pointages t
             where t.accreditation_id = m.id and t.action = 'arrivee' and t.nombre > 0
             order by t.seq desc limit 1),
           0, 1, now()
      from m;
    get diagnostics v_acc = row_count;
    -- Une personne refusée ou retirée gardait son poste parce qu'elle était déjà pointée : pointage annulé, le poste est libéré
    if not droits.personne_active((select p.statut from public.personnes p where p.id = v_a.personne_id)) then
      delete from public.affectations where id = p_affectation;
    end if;
  end if;
  return jsonb_build_object('id', v_a.id, 'poste_id', v_a.poste_id, 'personne_id', v_a.personne_id,
                            'arrive_le', v_a.arrive_le, 'arrive_par', v_a.arrive_par, 'accreditation_modifiee', v_acc > 0);
end;
$$;

-- Droits inchangés (create or replace les garde), rappelés ici pour qu'aucune relecture n'ait à le supposer
revoke execute on function public.benevole_pointer(uuid, boolean) from public, anon;
grant execute on function public.benevole_pointer(uuid, boolean) to authenticated, service_role;
