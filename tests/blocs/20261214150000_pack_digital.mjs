// Pack Partenaire Digital (migration 20261214150000_pack_digital). Comptes et marques fictifs ; base remise en l'état à la fin.
export default async function ({ q, comme, erreur, vrai, fs }) {
  console.log('\nPack Partenaire Digital (20261214150000)');
  const SIG = 'public.partenaire_digital_demander(text, text, text, text, text, text, text, text, text, text, text, text, text, text, boolean, text)';
  const anonPeut = async () => (await q(`select has_function_privilege('anon', '${SIG}', 'execute') p`))[0].p;
  const verifAnon = async () => q(fs.readFileSync(new URL('../../scripts/verifier-anon.sql', import.meta.url), 'utf8'));
  const B = { marque: 'Biscuits Essai', site: 'biscuits-essai.fr', insta: '@biscuits.essai', cat: 'boisson', rs: 'Biscuits Essai SAS', siret: '123 456 789 00012',
              tva: 'fr12 123456789', adresse: '1 rue des Essais, 01000 Bourg-en-Bresse', prenom: 'Léa', nom: 'Essai', fonction: 'Marketing',
              email: 'Lea@Biscuits-Essai.fr', tel: '06 12 34 56 78', msg: 'Ravie de soutenir FLORE.', ok: true, piege: null };
  const demander = (email, c) => comme(email, () => q(`select public.partenaire_digital_demander($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16) r`,
    [c.marque, c.site, c.insta, c.cat, c.rs, c.siret, c.tva, c.adresse, c.prenom, c.nom, c.fonction, c.email, c.tel, c.msg, c.ok, c.piege]));
  const agir = (email, id, action, lien = null) => comme(email, () => q(`select public.partenaire_digital_agir($1, $2, $3) r`, [id, action, lien]));
  await q(`insert into public.membres (email, nom) values ('pd-ecrit@test.fr', 'Partenaires écriture'), ('pd-lit@test.fr', 'Partenaires lecture')`);
  await q(`insert into public.acces (email, rubrique, niveau) values ('pd-ecrit@test.fr', 'partenaires', 'ecriture'), ('pd-lit@test.fr', 'partenaires', 'lecture')`);

  vrai((await anonPeut()) === false && (await verifAnon()).length === 0, 'fermée par défaut : anon sans droit, contrôle anonyme vide');
  vrai(/ouvrira bientôt/.test(await erreur('pd-lit@test.fr', () => demander('pd-lit@test.fr', B))), 'fermée : « ouvrira bientôt »');
  vrai(!!(await erreur(null, () => q(`select id from public.partenaires_digital`))), 'anon ne lit pas les demandes');

  await q(`update public.parametres set pack_digital_ouvert = true`);
  vrai((await anonPeut()) === true && (await verifAnon()).length === 0, 'ouverte : anon peut demander, exception voulue');
  vrai((await demander(null, B))[0].r.ok === true, 'demande anonyme enregistrée');
  vrai((await demander(null, { ...B, marque: 'Robot', piege: 'x' }))[0].r.ok === true, 'piège : même réponse');
  let d = await q(`select * from public.partenaires_digital`);
  vrai(d.length === 1 && d[0].statut === 'nouvelle' && d[0].source === 'site' && d[0].email === 'lea@biscuits-essai.fr' && d[0].consentement_le, 'une seule demande, nouvelle, source site');
  vrai(d[0].site === 'https://biscuits-essai.fr' && d[0].instagram === 'biscuits.essai' && d[0].siret === '12345678900012' && d[0].tva_intra === 'FR12123456789', 'site, Instagram, SIRET et TVA remis en forme');
  const refus = async (c, l) => vrai(!!(await erreur(null, () => demander(null, { ...B, ...c }))), l);
  await refus({ cat: 'pirate' }, 'catégorie inconnue refusée');
  await refus({ marque: '<b>x</b>' }, 'marque avec balise refusée');
  await refus({ siret: '123' }, 'SIRET incomplet refusé');
  await refus({ adresse: 'ab' }, 'adresse de facturation trop courte refusée');
  await refus({ ok: false }, 'sans accord refusé');
  await refus({ email: 'pas-un-mail' }, 'e-mail invalide refusé');

  // Lecture et droits
  vrai((await comme('pd-lit@test.fr', () => q(`select id from public.partenaires_digital`))).length === 1, 'lecture partenaires : voit la demande');
  vrai(!!(await erreur('pd-lit@test.fr', () => agir('pd-lit@test.fr', d[0].id, 'accepter'))), 'lecture : n\'accepte pas');
  vrai(!!(await erreur('pd-ecrit@test.fr', () => q(`update public.partenaires_digital set statut = 'payee'`))), 'statut jamais modifié directement');
  vrai((await comme('a@test.fr', () => q(`select id from public.partenaires_digital`))).length === 0, 'un exposant ne voit rien');
  vrai(/Acceptez/.test(await erreur('pd-ecrit@test.fr', () => agir('pd-ecrit@test.fr', d[0].id, 'payee'))), 'payée avant acceptation : refusé');

  // Accepter : partenaire créé en proposition, sans montant
  let r = (await agir('pd-ecrit@test.fr', d[0].id, 'accepter'))[0].r;
  let p = (await q(`select * from public.partenaires where id = $1`, [r.partenaire_id]))[0];
  vrai(r.statut === 'acceptee' && p.slug === 'biscuits-essai' && p.palier === 'digital' && p.statut === 'proposition' && p.montant_ht === null && p.annonce_publique === false,
       'acceptée : partenaire Digital créé, en proposition, pas encore annoncé');
  vrai(/https/.test(await erreur('pd-ecrit@test.fr', () => agir('pd-ecrit@test.fr', d[0].id, 'lien', 'javascript:alert(1)'))), 'lien de paiement non https refusé');
  r = (await agir('pd-ecrit@test.fr', d[0].id, 'lien', 'https://app.pennylane.com/paiement/essai'))[0].r;
  vrai(r.lien_paiement === 'https://app.pennylane.com/paiement/essai', 'lien de paiement Pennylane rangé');

  // Payée : signé à 1 000 € HT, livrables et ligne BP créés
  r = (await agir('pd-ecrit@test.fr', d[0].id, 'payee'))[0].r;
  p = (await q(`select * from public.partenaires where id = $1`, [r.partenaire_id]))[0];
  vrai(r.statut === 'payee' && p.statut === 'signe' && Number(p.montant_ht) === 1000 && p.signe_le, 'payée : partenaire signé à 1 000 € HT');
  const l = await q(`select code, echeance from public.livrables where partenaire_id = $1 order by ordre`, [p.id]);
  vrai(r.livrables_crees === l.length && l.length >= 5 && l.some(x => x.code === 'digital-post') && l.some(x => x.code === 'digital-jeu') && l.some(x => /^digital-story-/.test(x.code)),
       'livrables créés : page, post, story à la une, jeu concours, stories');
  vrai(l.filter(x => /^digital-story-/.test(x.code)).length === 3 && l.some(x => x.code === 'digital-bilan') && l.some(x => x.code === 'digital-mention') && l.find(x => x.code === 'digital-bilan').echeance > new Date('2027-04-17'),
       'offre enrichie : 3 stories, bilan chiffré, mention Partenaire Digital');
  vrai(l.filter(x => x.code !== 'digital-bilan').every(x => x.echeance <= new Date('2027-04-17')), 'toutes les échéances avant le festival (sauf le bilan)');
  const bp = await q(`select * from public.budget_lignes where donnees ->> 'partenaire' = 'biscuits-essai'`);
  vrai(bp.length === 1 && Number(bp[0].pu_ht) === 1000 && bp[0].bloc === 'Recette' && /^PD[0-9]+$/.test(bp[0].code), 'ligne de recette au BP à 1 000 € HT');
  await q(`update public.partenaires set montant_ht = 900 where id = $1`, [p.id]);
  vrai(Number((await q(`select pu_ht from public.budget_lignes where code = $1`, [bp[0].code]))[0].pu_ht) === 900, 'le BP suit le montant du partenaire');
  vrai(!!(await erreur('pd-ecrit@test.fr', () => agir('pd-ecrit@test.fr', d[0].id, 'refuser'))), 'une demande payée ne se refuse pas');

  // Marque d'aliments sans gluten : Schär d'abord
  await demander(null, { ...B, marque: 'Pâtes Essai', email: 'pates@test.fr', cat: 'alimentaire_sg' });
  const d2 = (await q(`select id from public.partenaires_digital where email = 'pates@test.fr'`))[0];
  vrai(/Schär/.test(await erreur('pd-ecrit@test.fr', () => agir('pd-ecrit@test.fr', d2.id, 'accepter'))), 'sans gluten : acceptation bloquée sans Schär prévenu');
  r = (await agir('pd-ecrit@test.fr', d2.id, 'schar'))[0].r;
  vrai(!!r.schar_prevenu_le && /Schär/.test(await erreur('pd-ecrit@test.fr', () => agir('pd-ecrit@test.fr', d2.id, 'accepter'))), 'Schär prévenu aujourd\'hui : encore bloqué (10 jours ouvrés)');
  await q(`select set_config('flore.digital_agir', 'oui', false)`);
  await q(`update public.partenaires_digital set schar_prevenu_le = current_date - 15 where id = $1`, [d2.id]);
  await q(`select set_config('flore.digital_agir', '', false)`);
  vrai((await agir('pd-ecrit@test.fr', d2.id, 'accepter'))[0].r.statut === 'acceptee', 'Schär prévenu depuis 15 jours : acceptée');
  r = (await agir('pd-ecrit@test.fr', d2.id, 'refuser'))[0].r;
  vrai(r.statut === 'refusee' && (await q(`select statut from public.partenaires where slug = 'pates-essai'`))[0].statut === 'decline', 'refusée : partenaire passé en décliné');
  vrai((await agir('pd-ecrit@test.fr', d2.id, 'rouvrir'))[0].r.statut === 'nouvelle', 'rouverte');

  await q(`update public.parametres set pack_digital_ouvert = false`);
  vrai((await anonPeut()) === false && (await verifAnon()).length === 0, 'refermée : anon perd le droit');
  await q(`delete from public.budget_lignes where donnees ->> 'partenaire' in ('biscuits-essai', 'pates-essai')`);
  await q(`delete from public.partenaires_digital`);
  await q(`delete from public.partenaires where slug in ('biscuits-essai', 'pates-essai')`);
  await q(`delete from public.acces where email like 'pd-%@test.fr'`);
  await q(`delete from public.membres where email like 'pd-%@test.fr'`);
}
