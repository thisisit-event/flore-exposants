// Pack Digital en version courte (migration 20261215050000_pack_digital_court). Comptes et marques fictifs ; base remise en l'état.
export default async function ({ q, comme, erreur, vrai }) {
  console.log('\nPack Digital court (20261215050000)');
  const demander = (c) => comme(null, () => q(`select public.partenaire_digital_demander($1, null, null, $2, null, null, null, null, $3, $4, null, $5, null, null, true, null) r`,
    [c.marque, c.cat, c.prenom, c.nom, c.email]));
  const agir = (id, action, lien = null) => comme('pc-ecrit@test.fr', () => q(`select public.partenaire_digital_agir($1, $2, $3) r`, [id, action, lien]));
  const facturer = (email, rs, siret, tva, adr) => comme(email, () => q(`select public.partenaire_facturation($1, $2, $3, $4) r`, [rs, siret, tva, adr]));
  await q(`insert into public.membres (email, nom) values ('pc-ecrit@test.fr', 'Partenaires écriture')`);
  await q(`insert into public.acces (email, rubrique, niveau) values ('pc-ecrit@test.fr', 'partenaires', 'ecriture')`);
  await q(`update public.parametres set pack_digital_ouvert = true`);

  vrai((await demander({ marque: 'Court Essai', cat: 'boisson', prenom: 'Zoé', nom: 'Essai', email: 'zoe@court-essai.fr' }))[0].r.ok === true,
       'demande courte (marque, produits, prénom, nom, e-mail) enregistrée');
  const d = (await q(`select * from public.partenaires_digital where email = 'zoe@court-essai.fr'`))[0];
  vrai(d.raison_sociale === null && d.adresse === null, 'facturation vide à la demande');

  const r = (await agir(d.id, 'accepter'))[0].r;
  vrai(/Facturation incomplète/.test(await erreur('pc-ecrit@test.fr', () => agir(d.id, 'lien', 'https://app.pennylane.com/p/essai'))), 'pas de lien de paiement sans facturation');

  // Espace ouvert par l'admin : la marque complète sa facturation
  await comme('admin@test.fr', () => q(`update public.partenaires set emails_acces = array['zoe@court-essai.fr'], acces_ouvert = true where id = $1`, [r.partenaire_id]));
  let lu = (await comme('zoe@court-essai.fr', () => q(`select public.partenaire_espace_lire() r`)))[0].r;
  vrai(lu.paiement.statut === 'acceptee' && lu.paiement.facturation_complete === false, 'l\'espace montre la facturation à compléter');
  vrai(!!(await erreur('zoe@court-essai.fr', () => facturer('zoe@court-essai.fr', '', null, null, '1 rue des Essais'))), 'raison sociale obligatoire');
  vrai(!!(await erreur('zoe@court-essai.fr', () => facturer('zoe@court-essai.fr', 'Court Essai SAS', '123', null, '1 rue des Essais'))), 'SIRET incomplet refusé');
  vrai(!!(await erreur('autre@test.fr', () => facturer('autre@test.fr', 'Pirate', null, null, '1 rue Pirate'))), 'une adresse sans espace ne facture rien');
  await facturer('zoe@court-essai.fr', ' Court Essai SAS ', '123 456 789 00012', 'fr12 123456789', '1 rue des Essais, 01000 Bourg-en-Bresse');
  lu = (await comme('zoe@court-essai.fr', () => q(`select public.partenaire_espace_lire() r`)))[0].r;
  vrai(lu.paiement.facturation_complete === true && lu.paiement.raison_sociale === 'Court Essai SAS' && lu.paiement.siret === '12345678900012' && lu.paiement.tva_intra === 'FR12123456789',
       'facturation enregistrée et remise en forme');

  // Lien de paiement possible, puis facturation figée côté marque
  vrai((await agir(d.id, 'lien', 'https://app.pennylane.com/p/essai'))[0].r.lien_paiement === 'https://app.pennylane.com/p/essai', 'facturation complète : lien de paiement accepté');
  vrai(/déjà émise/.test(await erreur('zoe@court-essai.fr', () => facturer('zoe@court-essai.fr', 'Autre SAS', null, null, '2 rue des Essais'))), 'facture émise : plus de modification depuis l\'espace');
  // L'équipe peut corriger dans le Dashboard, jamais le statut
  await comme('pc-ecrit@test.fr', () => q(`update public.partenaires_digital set raison_sociale = 'Court Essai SAS (corrigé)' where id = $1`, [d.id]));
  vrai((await q(`select raison_sociale from public.partenaires_digital where id = $1`, [d.id]))[0].raison_sociale === 'Court Essai SAS (corrigé)', 'l\'équipe corrige la facturation');
  vrai(!!(await erreur('pc-ecrit@test.fr', () => q(`update public.partenaires_digital set statut = 'payee' where id = $1`, [d.id]))), 'statut toujours protégé');

  await q(`update public.parametres set pack_digital_ouvert = false`);
  await q(`delete from public.partenaires_digital where email = 'zoe@court-essai.fr'`);
  await q(`delete from public.partenaires where id = $1`, [r.partenaire_id]);
  await q(`delete from public.acces where email like 'pc-%@test.fr'`);
  await q(`delete from public.membres where email like 'pc-%@test.fr'`);
}
