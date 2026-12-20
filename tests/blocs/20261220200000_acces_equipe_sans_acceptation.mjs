// Ouvrir l'accès à l'espace équipe n'est plus accepter la personne (migration 20261220200000_acces_equipe_sans_acceptation).
// Données fictives (@ae.test) ; base remise dans l'état trouvé (réglages, fiches, demandes, équipes, accréditations, journal).
export default async function ({ q, comme, erreur, vrai }) {
  console.log('\nÉquipe : ouvrir l\'accès sans accepter (20261220200000)');
  const [p0] = await q(`select equipes_natives_le, benevole_espace_ouvert, demandes_acces_ouvertes from public.parametres limit 1`);
  const journalAvant = Number((await q(`select coalesce(max(id), 0) n from public.journal`))[0].n);
  const hook = async (email) => JSON.stringify((await q(`select public.hook_avant_creation_compte($1) r`, [{ user: { email } }]))[0].r) === '{}';
  const EQ = 'ae-eq@test.fr';
  const equipes = [];
  const demande = async (email, prenom) => {
    await comme(null, () => q(`select public.espace_acces_demander('equipe', $1, $2, 'Essai', null, 'Envie d''aider')`, [email, prenom]));
    return (await q(`select id from public.demandes_acces where email = $1 and statut = 'nouvelle'`, [email]))[0].id;
  };
  const personne = async (id) => (await q(`select id, type, statut, source from public.personnes where id = $1`, [id]))[0];
  const lire = async (email) => (await comme(email, () => q(`select public.benevole_espace_lire() r`)))[0].r;
  const pass = async (id) => (await q(`select count(*)::int n from public.accreditations where source = 'equipes' and source_id = $1 and retiree_le is null`, [String(id)]))[0].n;
  try {
    await q(`insert into public.membres (email, nom) values ($1, 'Essai')`, [EQ]);
    await q(`insert into public.acces (email, rubrique, niveau) values ($1, 'equipes', 'ecriture')`, [EQ]);
    await q(`update public.parametres set equipes_natives_le = now(), benevole_espace_ouvert = true, demandes_acces_ouvertes = true`);
    const [E] = await q(`insert into public.equipes (code, nom) values ('ae-accueil', 'Accueil AE') returning id`); equipes.push(E.id);

    // ---------------------------------------------------------------- 1. Demande validée : candidate, pas acceptée
    const dA = await demande('ana@ae.test', 'Ana');
    const vA = (await comme(EQ, () => q(`select public.espace_acces_valider($1) r`, [dA])))[0].r;
    const pA = await personne(vA.cible);
    vrai(pA.type === 'benevole' && pA.statut === 'candidat' && pA.source === 'qg', 'demande validée : personne créée « candidat », jamais « accepte »');
    vrai(await hook('ana@ae.test'), 'candidate avec accès validé : le code de connexion part');
    await q(`update public.personnes set equipe_id = $1 where id = $2`, [E.id, vA.cible]);
    let L = await lire('ana@ae.test');
    vrai(L && L.moi.id === vA.cible && L.moi.statut === 'candidat', 'candidate : son espace s\'ouvre sur sa fiche, statut candidat');
    vrai(L.equipe === null && Array.isArray(L.postes) && L.postes.length === 0, 'candidate : ni équipe ni responsable ni postes, même rangée dans une équipe');
    vrai((await comme('ana@ae.test', () => q(`select droits.mediatheque_mon_espace('equipe') r`)))[0].r === false, 'candidate : pas de médiathèque équipe');
    vrai((await pass(vA.cible)) === 0, 'candidate : pas de pass (accréditation)');
    vrai(!!(await erreur('ana@ae.test', () => q(`select public.benevole_decider($1, 'accepte')`, [vA.cible]))), 'la candidate ne s\'accepte pas elle-même');
    const esp = (await comme('admin@test.fr', () => q(`select public.acces_espaces_de('ana@ae.test') r`)))[0].r;
    vrai(esp.some(x => x.espace === 'equipe' && x.id === vA.cible), 'acces_espaces_de : l\'accès équipe de la candidate est listé');

    // ---------------------------------------------------------------- 2. Acceptée dans l'Organigramme : tout s'ouvre
    vrai(!!(await erreur(EQ, () => q(`select public.benevole_decider($1, 'accepte')`, [vA.cible]))), 'acceptation sans majorité confirmée : refusée (inchangé)');
    await q(`update public.personnes set majeur = true where id = $1`, [vA.cible]);
    await comme(EQ, () => q(`select public.benevole_decider($1, 'accepte')`, [vA.cible]));
    L = await lire('ana@ae.test');
    vrai((await personne(vA.cible)).statut === 'accepte' && L.equipe && L.equipe.nom === 'Accueil AE', 'acceptée dans l\'Organigramme : son équipe apparaît');
    vrai((await comme('ana@ae.test', () => q(`select droits.mediatheque_mon_espace('equipe') r`)))[0].r === true && (await pass(vA.cible)) === 1, 'acceptée : médiathèque équipe et pass');

    // ---------------------------------------------------------------- 3. Candidature du site : pas de connexion sans accès validé
    const [pB] = await q(`insert into public.personnes (prenom, nom, type, statut, source) values ('Bob', 'Essai', 'benevole', 'candidat', 'candidature') returning id`);
    await q(`insert into public.personnes_coordonnees (personne_id, email) values ($1, 'bob@ae.test')`, [pB.id]);
    vrai(!(await hook('bob@ae.test')) && (await lire('bob@ae.test')) === null, 'candidature du site sans accès validé : pas de connexion');
    const dB = await demande('bob@ae.test', 'Bob');
    const vB = (await comme(EQ, () => q(`select public.espace_acces_valider($1) r`, [dB])))[0].r;
    vrai(vB.cible === pB.id && (await personne(pB.id)).statut === 'candidat' && (await hook('bob@ae.test')), 'candidature existante : même fiche, toujours candidat, accès ouvert');

    // ---------------------------------------------------------------- 4. Retirer l'accès d'une candidate
    const rB = (await comme(EQ, () => q(`select public.espace_acces_retirer($1) r`, [dB])))[0].r;
    vrai(rB.coupes === 1 && (await personne(pB.id)).statut === 'candidat' && !(await hook('bob@ae.test')) && (await lire('bob@ae.test')) === null,
      'accès retiré : plus de connexion, candidature intacte');
    vrai((await q(`select statut from public.demandes_acces where id = $1`, [dB]))[0].statut === 'retiree', 'accès retiré : la demande passe « retirée »');

    // ---------------------------------------------------------------- 5. Refusée, en attente
    const [pR] = await q(`insert into public.personnes (prenom, nom, type, statut, source) values ('Rita', 'Essai', 'benevole', 'refuse', 'candidature') returning id`);
    await q(`insert into public.personnes_coordonnees (personne_id, email) values ($1, 'rita@ae.test')`, [pR.id]);
    const dR = await demande('rita@ae.test', 'Rita');
    const eR = await erreur(EQ, () => q(`select public.espace_acces_valider($1)`, [dR]));
    vrai(!!eR && eR.includes('refusée') && (await personne(pR.id)).statut === 'refuse', 'personne refusée : la validation de l\'accès est refusée, rien ne change');
    const [pW] = await q(`insert into public.personnes (prenom, nom, type, statut, source) values ('Eva', 'Essai', 'benevole', 'en_attente', 'qg') returning id`);
    await q(`insert into public.personnes_coordonnees (personne_id, email) values ($1, 'eva@ae.test')`, [pW.id]);
    await q(`insert into public.demandes_acces (espace, email, prenom, statut, cible, origine) values ('equipe', 'eva@ae.test', 'Eva', 'validee', $1, 'manuel')`, [pW.id]);
    vrai(!(await hook('eva@ae.test')) && (await lire('eva@ae.test')) === null, 'en attente : toujours ni connexion ni espace');

    // ---------------------------------------------------------------- Droits
    const d = (await q(`select has_function_privilege('anon', 'droits.equipe_peut_entrer(uuid, text)', 'execute') a, has_function_privilege('authenticated', 'droits.equipe_peut_entrer(uuid, text)', 'execute') c`))[0];
    vrai(d.a === false && d.c === false, 'droits.equipe_peut_entrer : interne');
  } finally {
    const pers = (await q(`select personne_id from public.personnes_coordonnees where email like '%@ae.test'`)).map(p => p.personne_id);
    await q(`delete from public.accreditations where source = 'equipes' and source_id = any ($1::text[])`, [pers.map(String)]);
    await q(`delete from public.personnes_coordonnees where personne_id = any ($1::uuid[])`, [pers]);
    await q(`delete from public.personnes where id = any ($1::uuid[])`, [pers]);
    await q(`delete from public.equipes where id = any ($1::uuid[])`, [equipes]);
    await q(`delete from public.demandes_acces where email like '%@ae.test'`);
    await q(`delete from public.acces where email = $1`, [EQ]);
    await q(`delete from public.membres where email = $1`, [EQ]);
    await q(`update public.parametres set equipes_natives_le = $1, benevole_espace_ouvert = $2, demandes_acces_ouvertes = $3`,
      [p0.equipes_natives_le, p0.benevole_espace_ouvert, p0.demandes_acces_ouvertes]);
    await q(`delete from public.journal where id > $1`, [journalAvant]);
  }
}
