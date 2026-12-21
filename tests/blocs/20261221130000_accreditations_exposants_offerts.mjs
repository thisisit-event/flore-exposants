// Accréditations des exposants à place offerte (migration 20261221130000_accreditations_exposants_offerts) :
// une place offerte (Cocon) donne les mêmes accréditations qu'une place payée ; quitter le Cocon les retire.
// Exposants, personnes et comptes fictifs ; la base est remise dans l'état trouvé à la fin.
export default async function ({ db, q, vrai }) {
  console.log('\nAccréditations des exposants à place offerte (20261221130000)');
  const regle = (await q(`select zones from public.accreditations_regles where cle = 'type:exposant'`))[0].zones.join();
  const [cocon] = await q(`insert into public.exposants (slug, emails_acces, nom_affiche, espace, type_contact, etape, facture_ticket, equipe, acces_ouvert)
    values ('test-offert', array['offert@test.fr'], 'Stand Offert', 'cocon', 'exposant', 'signe', 'a_faire',
            '[{"prenom": "Iris", "nom": "Exemple"}, {"prenom": "Noé", "nom": "Exemple"}]', true) returning id`);
  const [paye] = await q(`insert into public.exposants (slug, emails_acces, nom_affiche, espace, type_contact, etape, facture_ticket, equipe, acces_ouvert)
    values ('test-paye-acc', array['paye-acc@test.fr'], 'Stand Payé', 'boutique', 'exposant', 'signe', 'payee',
            '[{"prenom": "Léon", "nom": "Exemple"}]', true) returning id`);
  const de = async (id) => q(`select * from public.accreditations where source = 'exposants' and source_id = $1 order by nom`, [id]);
  const statut = async (id) => (await q(`select facture_ticket from public.exposants where id = $1`, [id]))[0].facture_ticket;

  try {
    // 1. Place pas encore confirmée : aucune accréditation
    vrai((await de(cocon.id)).length === 0, 'place au Cocon pas encore confirmée : aucune accréditation');
    vrai((await de(paye.id)).length === 1, 'place payée : accréditation créée (inchangé)');

    // 2. Place offerte : une accréditation par personne déclarée, comme une place payée
    await q(`update public.exposants set facture_ticket = 'offert' where id = $1`, [cocon.id]);
    let C = await de(cocon.id);
    const P = (await de(paye.id))[0];
    vrai(C.length === 2 && C.every(a => a.type === 'exposant' && a.retiree_le === null) && C.map(a => a.nom).join() === 'Iris Exemple,Noé Exemple',
      'place offerte : une accréditation exposant par personne déclarée');
    vrai(C.length === 2 && C.every(a => a.zones.join() === regle && a.zones.join() === P.zones.join()), 'place offerte : mêmes zones qu\'une place payée (règle type:exposant)');
    vrai(C.length === 2 && C.every(a => a.structure === 'Stand Offert' && a.role === 'Exposant'), 'place offerte : structure et rôle comme pour une place payée');
    await q(`update public.exposants set numero_emplacement = 'C-03' where id = $1`, [cocon.id]);
    vrai((await de(cocon.id)).length === 2 && (await de(cocon.id)).every(a => a.role === 'Stand C-03'), 'numéro d\'emplacement donné : le stand suit sur les accréditations');

    // 3. Personne ajoutée ou retirée de l'équipe du stand : les accréditations suivent
    await q(`update public.exposants set equipe = '[{"prenom": "Iris", "nom": "Exemple"}, {"prenom": "Noé", "nom": "Exemple"}, {"prenom": "Zoé", "nom": "Exemple"}]' where id = $1`, [cocon.id]);
    vrai((await de(cocon.id)).length === 3, 'personne ajoutée au stand offert : accréditation ajoutée');
    await q(`update public.exposants set equipe = '[{"prenom": "Iris", "nom": "Exemple"}, {"prenom": "Noé", "nom": "Exemple"}]' where id = $1`, [cocon.id]);
    vrai((await de(cocon.id)).length === 2, 'personne retirée du stand offert : accréditation retirée');

    // 4. Quitter le Cocon (seule la colonne espace dans l'UPDATE) : « offert » redevient « a_faire », les
    //    accréditations non pointées disparaissent, une accréditation déjà pointée est gardée et marquée retirée
    C = await de(cocon.id);
    const iris = C.find(a => a.nom === 'Iris Exemple') || {};
    if (iris.id) await q(`update public.accreditations set arrive_le = now() where id = $1`, [iris.id]);
    await q(`update public.exposants set espace = 'jardin' where id = $1`, [cocon.id]);
    vrai((await statut(cocon.id)) === 'a_faire', 'quitter le Cocon : la place offerte redevient à payer');
    C = await de(cocon.id);
    vrai(!!iris.id && C.length === 1 && C[0].id === iris.id && C[0].retiree_le !== null, 'quitter le Cocon : accréditations retirées (la personne déjà pointée est gardée, marquée retirée)');

    // 5. « offert » hors Cocon : refusé par la base, donc aucune accréditation
    await q(`update public.exposants set facture_ticket = 'offert' where id = $1`, [cocon.id]);
    vrai((await statut(cocon.id)) === 'a_faire' && (await de(cocon.id)).every(a => a.retiree_le !== null), '« offert » hors Cocon : refusé, aucune accréditation active');

    // 6. Retour au Cocon puis désistement : plus d'accréditation active
    await q(`update public.exposants set espace = 'cocon', facture_ticket = 'offert' where id = $1`, [cocon.id]);
    vrai((await de(cocon.id)).filter(a => a.retiree_le === null).length === 2, 'retour au Cocon, place offerte : accréditations revenues');
    await q(`update public.exposants set etape = 'desiste' where id = $1`, [cocon.id]);
    vrai((await de(cocon.id)).filter(a => a.retiree_le === null).length === 0, 'exposant désisté : plus d\'accréditation active');
    await q(`update public.exposants set etape = 'signe', type_contact = 'association' where id = $1`, [cocon.id]);
    vrai((await de(cocon.id)).filter(a => a.retiree_le === null).length === 0, 'place offerte à un contact qui n\'est pas exposant : aucune accréditation');

    // 7. Droits inchangés : la fonction reste fermée aux comptes connectés ; le déclencheur suit la colonne espace
    vrai(!(await q(`select has_function_privilege('authenticated', 'droits.accreditations_voulues(text)', 'execute') p`))[0].p,
      'droits.accreditations_voulues : toujours fermée aux comptes connectés');
    const trig = (await q(`select pg_get_triggerdef(oid) d from pg_trigger where tgname = 'accreditations_exposants'`))[0].d;
    vrai(/UPDATE OF [^O]*\bespace\b/.test(trig) && /FOR EACH STATEMENT/.test(trig), 'déclencheur des exposants : suit aussi l\'espace, une fois par instruction');
  } finally {
    // Remise en l'état
    await q(`delete from public.accreditations where source = 'exposants' and source_id in ($1, $2)`, [cocon.id, paye.id]);
    await q(`delete from public.notifications where exposant_id in ($1, $2)`, [cocon.id, paye.id]).catch(() => null);
    await q(`delete from public.exposants where id in ($1, $2)`, [cocon.id, paye.id]);
    vrai((await q(`select count(*)::int n from public.accreditations where source = 'exposants' and source_id in ($1, $2)`, [cocon.id, paye.id]))[0].n === 0,
      'base remise en l\'état : aucune accréditation d\'essai restante');
  }
}
