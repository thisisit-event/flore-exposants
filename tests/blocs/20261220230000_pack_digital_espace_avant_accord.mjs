// Pack Digital : l'espace s'ouvre avant l'accord (migration 20261220230000_pack_digital_espace_avant_accord).
// Comptes et marques fictifs ; base remise en l'état.
export default async function ({ q, comme, erreur, vrai }) {
  console.log('\nPack Digital : espace avant l\'accord (20261220230000)');
  const demander = (c) => comme(null, () => q(`select public.partenaire_digital_demander($1, null, null, $2, null, null, null, null, $3, $4, null, $5, null, null, true, null) r`,
    [c.marque, c.cat, c.prenom, c.nom, c.email]));
  const agir = (qui, id, action, lien = null) => comme(qui, () => q(`select public.partenaire_digital_agir($1, $2, $3) r`, [id, action, lien]));
  const lire = (email) => comme(email, () => q(`select public.partenaire_espace_lire() r`)).then(r => r[0].r);
  const demande = async (email) => (await q(`select * from public.partenaires_digital where email = $1`, [email]))[0];
  const ADM = 'admin@test.fr', ECR = 'pa-ecrit@test.fr', MARQUE = 'claire@avant-accord.fr';
  await q(`insert into public.membres (email, nom) values ($1, 'Partenaires écriture')`, [ECR]);
  await q(`insert into public.acces (email, rubrique, niveau) values ($1, 'partenaires', 'ecriture')`, [ECR]);
  await q(`update public.parametres set pack_digital_ouvert = true`);

  await demander({ marque: 'Avant Accord', cat: 'sante', prenom: 'Claire', nom: 'Essai', email: MARQUE });
  let d = await demande(MARQUE);
  vrai(d.statut === 'nouvelle' && d.partenaire_id === null && d.espace_ouvert_le === null, 'demande nouvelle : ni fiche ni espace');

  // Droits : seul l'administrateur complet ouvre l'espace ; la marque n'agit jamais sur sa demande
  vrai(/Seul l'administrateur/.test(await erreur(ECR, () => agir(ECR, d.id, 'espace')) || ''), 'membre Partenaires (écriture) : ouverture refusée');
  vrai((await q(`select count(*)::int n from public.partenaires where contact_email = $1`, [MARQUE]))[0].n === 0, 'refus : aucune fiche créée (tout est annulé)');
  vrai(/Accès refusé/.test(await erreur(MARQUE, () => agir(MARQUE, d.id, 'espace')) || ''), 'la marque ne peut pas appeler partenaire_digital_agir');
  vrai(!!(await erreur(null, () => q(`select public.partenaire_digital_agir($1, 'espace', null)`, [d.id]))), 'anon ne peut pas appeler partenaire_digital_agir');

  // Ouvrir l'espace : fiche piste, accès donné, demande toujours à décider
  let r = (await agir(ADM, d.id, 'espace'))[0].r;
  d = await demande(MARQUE);
  vrai(r.statut === 'nouvelle' && d.statut === 'nouvelle' && d.statut_le === null, 'ouvrir l\'espace n\'accepte pas la demande');
  vrai(d.partenaire_id && d.partenaire_id === r.partenaire_id && d.espace_ouvert_le !== null, 'demande reliée à sa fiche, date d\'ouverture notée');
  let [p] = await q(`select * from public.partenaires where id = $1`, [d.partenaire_id]);
  vrai(p.statut === 'prospect' && p.palier === 'digital' && p.montant_ht === null && p.signe_le === null, 'fiche partenaire au statut prospect (piste), sans montant');
  vrai(p.acces_ouvert === true && p.emails_acces.includes(MARQUE), 'accès ouvert pour l\'adresse de la demande');
  let da = await q(`select * from public.demandes_acces where espace = 'partenaire' and email = $1`, [MARQUE]);
  vrai(da.length === 1 && da[0].statut === 'validee' && da[0].origine === 'manuel' && da[0].cible === p.id, 'même circuit que Demandes d\'accès : une ligne « manuel » validée');
  vrai((await q(`select count(*)::int n from public.budget_lignes where source = 'partenaires' and donnees ->> 'partenaire' = $1`, [p.slug]))[0].n === 0, 'le BP ne bouge pas');
  vrai((await q(`select count(*)::int n from public.livrables where partenaire_id = $1`, [p.id]))[0].n === 0, 'aucun livrable avant le paiement');
  r = (await agir(ADM, d.id, 'espace'))[0].r;
  vrai(r.partenaire_id === p.id && (await q(`select count(*)::int n from public.demandes_acces where espace = 'partenaire' and email = $1`, [MARQUE]))[0].n === 1,
       'rouvrir l\'espace une 2e fois : même fiche, pas de ligne en double');

  // Ce que voit la marque : sa fiche, sa demande à l'étude, jamais de paiement
  let lu = await lire(MARQUE);
  vrai(lu.partenaire.statut === 'prospect' && lu.paiement.statut === 'nouvelle' && lu.paiement.lien === null, 'la marque voit sa demande « nouvelle », sans lien de paiement');
  vrai(JSON.stringify(lu.fiche) === '{}' && lu.partenaire.montant_ht === null, 'fiche vide, aucun montant');
  await q(`update public.partenaires set montant_ht = 6000, palier = 'majeur' where id = $1`, [p.id]);
  vrai((await lire(MARQUE)).partenaire.montant_ht === null, 'fiche non signée : le montant interne ne sort jamais vers la marque');
  await q(`update public.partenaires set montant_ht = null, palier = 'digital' where id = $1`, [p.id]);
  const ecrire = (col) => erreur(ECR, () => q(`update public.partenaires_digital set ${col} = null where id = $1`, [d.id]));
  const ouvert = d.espace_ouvert_le;
  vrai(/boutons de la demande|permission denied/.test(await ecrire('espace_ouvert_le') || ''), 'date d\'ouverture protégée en écriture directe');
  vrai(/boutons de la demande|permission denied/.test(await ecrire('partenaire_id') || ''), 'lien demande-fiche protégé en écriture directe');
  d = await demande(MARQUE);
  vrai(d.partenaire_id === p.id && +d.espace_ouvert_le === +ouvert, 'demande inchangée après les tentatives');
  vrai((await comme(MARQUE, () => q(`select * from public.partenaires_digital`))).length === 0, 'la marque ne lit pas la table des demandes');
  vrai((await comme(MARQUE, () => q(`select * from public.partenaires`))).length === 0, 'la marque ne lit pas la table des partenaires');
  vrai(/pas encore acceptée/.test(await erreur(MARQUE, () => q(`select public.partenaire_digital_conditions()`)) || ''), 'conditions du pack impossibles avant l\'accord');
  await comme(MARQUE, () => q(`select public.partenaire_facturation('Avant Accord SAS', null, null, '1 rue des Essais, 01000 Bourg-en-Bresse')`));
  lu = await lire(MARQUE);
  vrai(lu.paiement.facturation_complete === true && lu.paiement.raison_sociale === 'Avant Accord SAS', 'la marque remplit sa facturation avant l\'accord');
  vrai(/Acceptez la demande/.test(await erreur(ADM, () => agir(ADM, d.id, 'lien', 'https://app.pennylane.com/p/essai')) || ''), 'pas de lien de paiement avant l\'accord');

  // Fiche de la marque
  const fiche = (email, f) => comme(email, () => q(`select public.partenaire_fiche($1) r`, [f]));
  await fiche(MARQUE, { activite: '  Enzymes digestives.\nGamme complète.  ', pays: 'Pays-Bas', creation: '2008', distribution: 'Pharmacies, en ligne', pirate: 'x', note: 'pirate' });
  lu = await lire(MARQUE);
  vrai(lu.fiche.activite === 'Enzymes digestives.\nGamme complète.' && lu.fiche.pays === 'Pays-Bas' && lu.fiche.creation === '2008' && !!lu.fiche.maj_le, 'fiche enregistrée et relue (retours à la ligne gardés)');
  vrai(!('pirate' in lu.fiche) && !('note' in lu.fiche), 'champs inconnus ignorés');
  await q(`update public.partenaires set donnees = donnees || '{"logo":"https://exemple.test/logo.svg","fiche_marque":{"pays":"Pays-Bas","interne":"secret"}}'::jsonb where id = $1`, [p.id]);
  vrai(!('interne' in (await lire(MARQUE)).fiche), 'seuls les champs connus de la fiche sortent vers la marque');
  await fiche(MARQUE, { pays: 'Pays-Bas', creation: 2008 });
  const dn = (await q(`select donnees from public.partenaires where id = $1`, [p.id]))[0].donnees;
  vrai(dn.logo === 'https://exemple.test/logo.svg' && dn.demande_digital === d.id && dn.fiche_marque.creation === '2008', 'la fiche garde le logo et le reste des données (année en nombre acceptée)');
  vrai(/Pays/.test(await erreur(MARQUE, () => fiche(MARQUE, { pays: 'Pays\u202eBas' })) || ''), 'caractère d\'inversion de texte refusé');
  vrai(/Votre activité/.test(await erreur(MARQUE, () => fiche(MARQUE, { activite: '<script>x</script>' })) || ''), 'balise refusée');
  vrai(/Votre activité/.test(await erreur(MARQUE, () => fiche(MARQUE, { activite: 'x'.repeat(1501) })) || ''), 'activité de plus de 1 500 caractères refusée');
  vrai(/Année de création/.test(await erreur(MARQUE, () => fiche(MARQUE, { creation: '20x8' })) || ''), 'année mal écrite refusée');
  vrai(/Année de création/.test(await erreur(MARQUE, () => fiche(MARQUE, { creation: '2999' })) || ''), 'année future refusée');
  vrai(/Fiche invalide/.test(await erreur(MARQUE, () => comme(MARQUE, () => q(`select public.partenaire_fiche('[1]'::jsonb)`))) || ''), 'fiche qui n\'est pas un objet refusée');
  vrai(/Accès refusé/.test(await erreur('inconnu@test.fr', () => fiche('inconnu@test.fr', { pays: 'France' })) || ''), 'adresse sans espace : fiche refusée');
  vrai(!!(await erreur(null, () => q(`select public.partenaire_fiche('{}'::jsonb)`))), 'anon ne peut pas appeler partenaire_fiche');
  await comme(MARQUE, () => q(`select public.partenaire_infos('avant-accord.fr', '@avantaccord', 'Présentation.')`));
  lu = await lire(MARQUE);
  vrai(lu.partenaire.infos.site === 'https://avant-accord.fr' && lu.fiche.pays === 'Pays-Bas', 'Ma marque (site, Instagram) n\'efface pas la fiche');

  // Accepter reste une décision distincte : la piste devient proposition, puis le lien de paiement est possible
  r = (await agir(ADM, d.id, 'accepter'))[0].r;
  [p] = await q(`select * from public.partenaires where id = $1`, [d.partenaire_id]);
  vrai(r.statut === 'acceptee' && r.partenaire_id === p.id && p.statut === 'proposition', 'accepter : même fiche, piste devenue proposition');
  vrai((await q(`select count(*)::int n from public.partenaires where contact_email = $1`, [MARQUE]))[0].n === 1, 'aucune fiche en double à l\'acceptation');
  vrai((await agir(ECR, d.id, 'lien', 'https://app.pennylane.com/p/essai'))[0].r.lien_paiement === 'https://app.pennylane.com/p/essai', 'après l\'accord : lien de paiement accepté');
  lu = await lire(MARQUE);
  vrai(lu.paiement.statut === 'acceptee' && lu.paiement.lien === 'https://app.pennylane.com/p/essai', 'la marque voit le lien seulement après l\'accord');
  await agir(ECR, d.id, 'refuser');
  lu = await lire(MARQUE);
  vrai(lu.paiement.statut === 'refusee' && lu.paiement.lien === null && (await demande(MARQUE)).lien_paiement === null, 'accord refusé : le lien de paiement est effacé');
  await agir(ECR, d.id, 'rouvrir');
  lu = await lire(MARQUE);
  vrai(lu.paiement.statut === 'nouvelle' && lu.paiement.lien === null, 'rouverte : toujours aucun lien');

  // Refuser ne ferme pas l'espace ; une demande refusée doit être rouverte avant d'ouvrir un espace
  const REF = 'remi@essai-refus.fr';
  await demander({ marque: 'Essai Refus', cat: 'autre', prenom: 'Rémi', nom: 'Essai', email: REF });
  let d2 = await demande(REF);
  await agir(ADM, d2.id, 'espace');
  await agir(ECR, d2.id, 'refuser');
  d2 = await demande(REF);
  let [p2] = await q(`select statut, acces_ouvert from public.partenaires where id = $1`, [d2.partenaire_id]);
  vrai(d2.statut === 'refusee' && p2.statut === 'decline' && p2.acces_ouvert === true, 'refuser : fiche déclinée, espace laissé ouvert (on ne ferme jamais une piste)');
  lu = await lire(REF);
  vrai(lu.paiement.statut === 'refusee' && lu.paiement.lien === null, 'la marque refusée ne voit aucun paiement');
  vrai(/rouvrez-la/.test(await erreur(ADM, () => agir(ADM, d2.id, 'espace')) || ''), 'demande refusée : rouvrir avant d\'ouvrir un espace');
  await agir(ECR, d2.id, 'rouvrir');
  vrai((await q(`select statut from public.partenaires where id = $1`, [d2.partenaire_id]))[0].statut === 'prospect', 'rouvrir : la fiche redevient une piste');

  // Jamais de reprise d'une autre fiche (relecture sécurité) : une adresse de contact identique ne rattache rien
  const CON = 'lea@deja-connue.fr', SIG = 'sig@deja-ouverte.fr';
  const [pc] = await q(`insert into public.partenaires (slug, nom, palier, statut, contact_email, montant_ht) values ('pa-deja-connue', 'Déjà Connue', 'majeur', 'negociation', $1, 6000) returning id`, [CON]);
  await demander({ marque: 'Usurpation', cat: 'boisson', prenom: 'Léa', nom: 'Essai', email: CON });
  const rc = (await agir(ADM, (await demande(CON)).id, 'espace'))[0].r;
  const [pcApres] = await q(`select statut, acces_ouvert, emails_acces, montant_ht from public.partenaires where id = $1`, [pc.id]);
  vrai(rc.partenaire_id !== pc.id && pcApres.statut === 'negociation' && pcApres.acces_ouvert === false && pcApres.emails_acces.length === 0 && pcApres.montant_ht == 6000,
       'même adresse de contact : nouvelle fiche, la fiche existante n\'est ni rattachée ni ouverte');
  // Une adresse qui ouvre déjà l'espace d'un autre partenaire : refus, rien n'est créé
  const [ps] = await comme(ADM, () => q(`insert into public.partenaires (slug, nom, statut, montant_ht, emails_acces, acces_ouvert) values ('pa-deja-ouverte', 'Déjà Ouverte', 'signe', 4000, array[$1], true) returning id`, [SIG]));
  await demander({ marque: 'Doublon Ouvert', cat: 'boisson', prenom: 'Sam', nom: 'Essai', email: SIG });
  const dSig = await demande(SIG);
  vrai(/autre partenaire/.test(await erreur(ADM, () => agir(ADM, dSig.id, 'espace')) || ''), 'adresse déjà ouverte ailleurs : ouverture refusée');
  vrai((await demande(SIG)).partenaire_id === null && (await q(`select count(*)::int n from public.partenaires where nom = 'Doublon Ouvert'`))[0].n === 0, 'refus : ni fiche créée ni demande reliée');
  // Deuxième demande de la même marque : elle ne peut pas ouvrir un 2e espace ni toucher la première
  await demander({ marque: 'Avant Accord bis', cat: 'sante', prenom: 'Claire', nom: 'Essai', email: MARQUE });
  const dBis = (await q(`select * from public.partenaires_digital where email = $1 and marque = 'Avant Accord bis'`, [MARQUE]))[0];
  vrai(/autre partenaire/.test(await erreur(ADM, () => agir(ADM, dBis.id, 'espace')) || ''), 'demande en double : 2e espace refusé');
  vrai((await lire(MARQUE)).paiement.statut === 'nouvelle' && (await q(`select partenaire_id from public.partenaires_digital where id = $1`, [d.id]))[0].partenaire_id === p.id
       && (await q(`select count(*)::int n from public.partenaires where nom = 'Avant Accord bis'`))[0].n === 0, 'la première demande reste intacte, aucune fiche en plus');
  // Une demande acceptée à l'ancienne (sans espace) s'ouvre aussi, sans changer de statut
  const OLD = 'old@essai-ancien.fr';
  await demander({ marque: 'Essai Ancien', cat: 'boisson', prenom: 'Olga', nom: 'Essai', email: OLD });
  const dOld = await demande(OLD);
  await agir(ECR, dOld.id, 'accepter');
  const rOld = (await agir(ADM, dOld.id, 'espace'))[0].r;
  vrai(rOld.statut === 'acceptee' && (await q(`select acces_ouvert from public.partenaires where id = $1`, [rOld.partenaire_id]))[0].acces_ouvert === true, 'demande acceptée : espace ouvert, statut inchangé');

  // Marque d'aliments sans gluten : l'espace peut s'ouvrir, l'accord attend toujours Schär
  const SG = 'sg@essai-sg.fr';
  await demander({ marque: 'Essai SG', cat: 'alimentaire_sg', prenom: 'Sacha', nom: 'Essai', email: SG });
  const d3 = await demande(SG);
  vrai((await agir(ADM, d3.id, 'espace'))[0].r.statut === 'nouvelle', 'sans gluten : espace ouvert sans accord');
  vrai(/prévenez Schär/.test(await erreur(ECR, () => agir(ECR, d3.id, 'accepter')) || ''), 'sans gluten : accepter attend toujours Schär');

  const emails = [MARQUE, REF, CON, SIG, SG, OLD];
  const ids = (await q(`select partenaire_id from public.partenaires_digital where email = any($1)`, [emails])).map(x => x.partenaire_id).filter(Boolean);
  await q(`update public.parametres set pack_digital_ouvert = false`);
  await q(`delete from public.partenaires_digital where email = any($1)`, [emails]);
  await q(`delete from public.demandes_acces where email = any($1)`, [emails]);
  await q(`delete from public.partenaires where id = any($1) or slug in ('pa-deja-connue', 'pa-deja-ouverte')`, [ids]);
  await q(`delete from public.acces where email = $1`, [ECR]);
  await q(`delete from public.membres where email = $1`, [ECR]);
}
