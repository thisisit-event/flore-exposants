// Accès aux espaces : revenir en arrière (migration 20261215070000_acces_retour_arriere). Données fictives (@ra.test) ;
// base remise dans l'état trouvé (réglages, fiches, demandes, journal).
export default async function ({ q, comme, erreur, vrai }) {
  console.log('\nAccès : revenir en arrière (20261215070000)');
  const [p0] = await q(`select equipes_natives_le, ouverture_exposants, presse_espace_ouvert, benevole_espace_ouvert, demandes_acces_ouvertes from public.parametres limit 1`);
  const journalAvant = Number((await q(`select coalesce(max(id), 0) n from public.journal`))[0].n);
  const hook = async (email) => JSON.stringify((await q(`select public.hook_avant_creation_compte($1) r`, [{ user: { email } }]))[0].r) === '{}';
  const membres = [['ra-expo@test.fr', 'exposants', 'ecriture'], ['ra-lect@test.fr', 'exposants', 'lecture'], ['ra-presse@test.fr', 'presse', 'ecriture'], ['ra-eq@test.fr', 'equipes', 'ecriture']];
  const fiches = [];
  try {
    for (const [m, r, n] of membres) {
      await q(`insert into public.membres (email, nom) values ($1, 'Essai')`, [m]);
      await q(`insert into public.acces (email, rubrique, niveau) values ($1, $2, $3)`, [m, r, n]);
    }
    await q(`update public.parametres set equipes_natives_le = now(), ouverture_exposants = true, presse_espace_ouvert = true, benevole_espace_ouvert = true`);

    // ---------------------------------------------------------------- 3 et 4. Exposant : retirer, réexaminer, rouvrir
    const r = (await comme('admin@test.fr', () => q(`select public.espace_acces_donner('exposant', 'x1@ra.test', 'Xa', 'Essai', 'Stand RA') r`)))[0].r;
    fiches.push(r.cible);
    vrai((await q(`select acces_ouvert_le from public.exposants where id = $1`, [r.cible]))[0].acces_ouvert_le !== null, 'première vraie ouverture : date posée par la base');
    vrai(!!(await erreur('ra-lect@test.fr', () => q(`select public.espace_acces_retirer($1)`, [r.demande]))), 'retirer : lecture seule refusée');
    vrai(!!(await erreur(null, () => q(`select public.espace_acces_retirer($1)`, [r.demande]))), 'retirer : anon refusé');
    vrai(!!(await erreur('ra-expo@test.fr', () => q(`select public.espace_acces_retirer($1)`, [r.demande]))), 'retirer : Exposants (écriture) refusé, administrateur complet seulement (20261215240000)');
    const rt = (await comme('admin@test.fr', () => q(`select public.espace_acces_retirer($1) r`, [r.demande])))[0].r;
    const x = (await q(`select acces_ouvert, emails_acces, acces_ouvert_le from public.exposants where id = $1`, [r.cible]))[0];
    vrai(rt.coupes === 1 && x.acces_ouvert === false && x.emails_acces.length === 0 && x.acces_ouvert_le !== null, 'retirer : adresse ôtée, fiche fermée (dernière adresse), date gardée');
    vrai((await q(`select statut from public.demandes_acces where id = $1`, [r.demande]))[0].statut === 'retiree' && !(await hook('x1@ra.test')), 'demande « retiree », plus de création de compte');
    vrai(!!(await erreur('admin@test.fr', () => q(`select public.espace_acces_retirer($1)`, [r.demande]))), 'retirer deux fois : refusé');

    await q(`update public.parametres set ouverture_exposants = false`);
    await comme('admin@test.fr', () => q(`select public.espace_acces_reexaminer($1)`, [r.demande]));
    const d1 = (await q(`select statut, cible, traite_le from public.demandes_acces where id = $1`, [r.demande]))[0];
    vrai(d1.statut === 'nouvelle' && d1.cible === r.cible && d1.traite_le === null, 'réexaminer : de nouveau à traiter, fiche gardée');
    vrai(!!(await erreur('admin@test.fr', () => q(`select public.espace_acces_reexaminer($1)`, [r.demande]))), 'réexaminer une demande à traiter : refusé');
    vrai((await erreur('admin@test.fr', () => q(`select public.espace_acces_valider($1, $2)`, [r.demande, r.cible]))) === null
      && (await q(`select acces_ouvert from public.exposants where id = $1`, [r.cible]))[0].acces_ouvert && (await hook('x1@ra.test')),
      'fiche déjà ouverte une fois : se rouvre avant l\'ouverture générale, le code redevient possible');

    await q(`insert into public.exposants (slug, emails_acces, nom_affiche) values ('ra-jamais', array['j@ra.test'], 'Jamais ouverte')`);
    const J = (await q(`select id from public.exposants where slug = 'ra-jamais'`))[0].id; fiches.push(J);
    vrai(!!(await erreur('ra-expo@test.fr', () => q(`update public.exposants set acces_ouvert = true where id = $1`, [J]))), 'fiche jamais ouverte : toujours refusée avant l\'ouverture générale');
    await comme('admin@test.fr', () => q(`update public.exposants set acces_ouvert_le = now() where id = $1`, [J]));
    vrai((await q(`select acces_ouvert_le from public.exposants where id = $1`, [J]))[0].acces_ouvert_le === null, 'acces_ouvert_le : jamais écrite par un compte, même admin');
    await comme('admin@test.fr', () => q(`insert into public.exposants (slug, emails_acces, nom_affiche, acces_ouvert, fiche_test) values ('ra-test', array['t@ra.test'], 'Test RA', true, true)`));
    const T = (await q(`select id, acces_ouvert_le from public.exposants where slug = 'ra-test'`))[0]; fiches.push(T.id);
    vrai(T.acces_ouvert_le === null, 'fiche de test ouverte : pas de date de vraie ouverture');

    // Demande refusée par erreur : réexaminée
    await q(`update public.parametres set demandes_acces_ouvertes = true`);
    await comme(null, () => q(`select public.espace_acces_demander('exposant', 'refus@ra.test', 'Re', null, 'Stand Refus')`));
    await q(`update public.parametres set demandes_acces_ouvertes = false`);
    const dr = (await q(`select id from public.demandes_acces where email = 'refus@ra.test'`))[0].id;
    await comme('admin@test.fr', () => q(`select public.espace_acces_refuser($1)`, [dr]));
    vrai(!!(await erreur('ra-lect@test.fr', () => q(`select public.espace_acces_reexaminer($1)`, [dr]))), 'réexaminer : lecture seule refusée');
    await comme('admin@test.fr', () => q(`select public.espace_acces_reexaminer($1)`, [dr]));
    vrai((await q(`select statut from public.demandes_acces where id = $1`, [dr]))[0].statut === 'nouvelle', 'demande refusée par erreur : de nouveau à traiter');

    // ---------------------------------------------------------------- 2. Presse : retirer et rendre
    const rp = (await comme('ra-presse@test.fr', () => q(`select public.espace_acces_donner('presse', 'jo@ra.test', 'Jo', 'Essai', 'Radio RA') r`)))[0].r;
    vrai(await hook('jo@ra.test'), '(contrôle) presse acceptée : création de compte possible');
    vrai(!!(await erreur('ra-expo@test.fr', () => q(`select public.presse_acces_retirer('jo@ra.test')`))), 'presse : retirer sans le droit refusé');
    const pr = (await comme('ra-presse@test.fr', () => q(`select public.presse_acces_retirer(' Jo@RA.test ') r`)))[0].r;
    const pd = (await q(`select statut, statut_avant_retrait from public.presse_demandes where id = $1`, [rp.cible]))[0];
    vrai(pr.retirees === 1 && pd.statut === 'retiree' && pd.statut_avant_retrait === 'acceptee' && !(await hook('jo@ra.test')), 'presse : accès retiré d\'un clic, plus de création de compte');
    vrai((await comme('jo@ra.test', () => q(`select public.presse_espace_lire() r`)))[0].r === null, 'presse : l\'espace ne s\'ouvre plus');
    vrai((await q(`select statut from public.demandes_acces where id = $1`, [rp.demande]))[0].statut === 'retiree', 'presse : la demande d\'accès suit');
    const rr = (await comme('ra-presse@test.fr', () => q(`select public.presse_acces_rendre('jo@ra.test') r`)))[0].r;
    vrai(rr.rendues === 1 && (await q(`select statut from public.presse_demandes where id = $1`, [rp.cible]))[0].statut === 'acceptee' && (await hook('jo@ra.test')), 'presse : accès rendu, statut d\'avant');
    vrai(!!(await erreur('ra-presse@test.fr', () => q(`update public.presse_demandes set statut_avant_retrait = 'traitee' where id = $1`, [rp.cible]))), 'statut_avant_retrait : jamais écrit par un compte');

    // ---------------------------------------------------------------- 1. Équipe : retirer puis remettre
    const re = (await comme('ra-eq@test.fr', () => q(`select public.espace_acces_donner('equipe', 'tom@ra.test', 'Tom', 'Essai', null, null, 'bureau') r`)))[0].r;
    await comme('ra-eq@test.fr', () => q(`select public.espace_acces_retirer($1)`, [re.demande]));
    // Depuis le 20/12, ouvrir l'accès ne vaut pas acceptation : Tom est candidat, le retrait coupe l'accès sans toucher à sa candidature
    vrai((await q(`select statut from public.personnes where id = $1`, [re.cible]))[0].statut === 'candidat' && !(await hook('tom@ra.test'))
      && (await q(`select statut from public.demandes_acces where id = $1`, [re.demande]))[0].statut === 'retiree', 'équipe : accès retiré, plus de création de compte, candidature intacte');
    await comme('ra-eq@test.fr', () => q(`select public.espace_acces_reexaminer($1)`, [re.demande]));
    vrai((await erreur('ra-eq@test.fr', () => q(`select public.espace_acces_valider($1)`, [re.demande]))) === null
      && (await q(`select statut from public.personnes where id = $1`, [re.cible]))[0].statut === 'candidat' && (await hook('tom@ra.test')), 'équipe : demande réexaminée puis validée, l\'accès revient (toujours candidat)');
    await comme('ra-eq@test.fr', () => q(`select public.benevole_decider($1, 'retire')`, [re.cible]));
    await comme('ra-eq@test.fr', () => q(`select public.benevole_decider($1, 'accepte')`, [re.cible]));
    vrai((await q(`select statut from public.personnes where id = $1`, [re.cible]))[0].statut === 'accepte' && (await hook('tom@ra.test')), 'équipe : « Remettre dans l\'équipe », code de nouveau possible');

    // ---------------------------------------------------------------- 5. Membre désactivé : ses espaces publics
    await q(`update public.parametres set ouverture_exposants = true`);
    const rm = (await comme('admin@test.fr', () => q(`select public.espace_acces_donner('exposant', 'multi@ra.test', 'Mu', 'Essai', 'Stand Multi') r`)))[0].r;
    fiches.push(rm.cible);
    await comme('ra-presse@test.fr', () => q(`select public.espace_acces_donner('presse', 'multi@ra.test', 'Mu', 'Essai', 'Journal Multi')`));
    vrai(!!(await erreur('ra-expo@test.fr', () => q(`select public.acces_espaces_de('multi@ra.test')`))), 'acces_espaces_de : réservée à l\'administrateur complet');
    const L = (await comme('admin@test.fr', () => q(`select public.acces_espaces_de('multi@ra.test') r`)))[0].r;
    vrai(L.length === 2 && L.map(e => e.espace).join() === 'exposant,presse', 'acces_espaces_de : exposant et presse listés');
    vrai(!!(await erreur('ra-expo@test.fr', () => q(`select public.acces_couper_espaces('multi@ra.test')`))), 'acces_couper_espaces : réservée à l\'administrateur complet');
    const C = (await comme('admin@test.fr', () => q(`select public.acces_couper_espaces('multi@ra.test') r`)))[0].r;
    vrai(C.coupes.exposant === 1 && C.coupes.presse === 1 && C.restants.length === 0 && C.erreurs.length === 0 && !(await hook('multi@ra.test')), 'acces_couper_espaces : tout coupé, plus de création de compte');
    vrai((await q(`select count(*)::int n from public.demandes_acces where email = 'multi@ra.test' and statut = 'validee'`))[0].n === 0, 'acces_couper_espaces : demandes passées « retiree »');

    // ---------------------------------------------------------------- Droits
    for (const f of ['public.presse_acces_retirer(text)', 'public.presse_acces_rendre(text)', 'public.espace_acces_reexaminer(uuid)', 'public.espace_acces_retirer(uuid)',
                     'public.acces_espaces_de(text)', 'public.acces_couper_espaces(text)']) {
      const d = (await q(`select has_function_privilege('anon', '${f}', 'execute') a, has_function_privilege('authenticated', '${f}', 'execute') c`))[0];
      vrai(d.a === false && d.c === true, `${f} : comptes connectés seulement`);
    }
    vrai((await q(`select has_function_privilege('authenticated', 'droits.acces_couper(text, text, uuid)', 'execute') a`))[0].a === false, 'droits.acces_couper : interne');
  } finally {
    const med = (await q(`select distinct media_id from public.presse_demandes where email like '%@ra.test' and media_id is not null`)).map(m => m.media_id);
    await q(`delete from public.presse_echanges where media_id = any ($1::uuid[])`, [med]);
    await q(`delete from public.presse_demandes where email like '%@ra.test'`);
    await q(`delete from public.presse_medias where id = any ($1::uuid[])`, [med]);
    const pers = (await q(`select personne_id from public.personnes_coordonnees where email like '%@ra.test'`)).map(p => p.personne_id);
    await q(`delete from public.personnes_coordonnees where personne_id = any ($1::uuid[])`, [pers]);
    await q(`delete from public.personnes where id = any ($1::uuid[])`, [pers]);
    await q(`delete from public.exposants where id = any ($1::uuid[]) or slug in ('ra-jamais', 'ra-test', 'stand-ra', 'stand-multi', 'stand-refus')`, [fiches]);
    await q(`delete from public.demandes_acces where email like '%@ra.test'`);
    await q(`delete from public.acces where email like 'ra-%@test.fr'`);
    await q(`delete from public.membres where email like 'ra-%@test.fr'`);
    await q(`update public.parametres set equipes_natives_le = $1, ouverture_exposants = $2, presse_espace_ouvert = $3, benevole_espace_ouvert = $4, demandes_acces_ouvertes = $5`,
      [p0.equipes_natives_le, p0.ouverture_exposants, p0.presse_espace_ouvert, p0.benevole_espace_ouvert, p0.demandes_acces_ouvertes]);
    await q(`delete from public.journal where id > $1`, [journalAvant]);
  }
}
