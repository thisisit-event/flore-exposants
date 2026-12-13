// BP 2027 natif : budget_etat et budget_operations (migration 20261215040000_budget_natif). Données fictives ; base remise en l'état.
export default async function ({ q, comme, erreur, vrai }) {
  console.log('\nBP 2027 natif (20261215040000)');
  for (const [m, r, n] of [['bn-compta@test.fr', 'compta', 'ecriture'], ['bn-lect@test.fr', 'compta', 'lecture'], ['bn-tb@test.fr', 'tableau', 'lecture'], ['bn-autre@test.fr', 'presse', 'ecriture']]) {
    await q(`insert into public.membres (email, nom) values ($1, 'Essai')`, [m]);
    await q(`insert into public.acces (email, rubrique, niveau) values ($1, $2, $3)`, [m, r, n]);
  }
  vrai((await q(`select count(*)::int n from public.budget_etat`))[0].n === 1, 'une seule ligne d\'état');
  vrai(!!(await erreur(null, () => q(`select * from public.budget_etat`))), 'anon : aucun accès à l\'état');
  vrai((await comme('bn-autre@test.fr', () => q(`select * from public.budget_etat`))).length === 0, 'autre rubrique : rien');
  vrai((await comme('bn-tb@test.fr', () => q(`select * from public.budget_etat`))).length === 1, 'Tableau de bord : lit l\'état');
  vrai((await comme('bn-tb@test.fr', () => q(`select * from public.budget_operations`))).length === 0, 'Tableau de bord : pas les opérations');
  await comme('bn-lect@test.fr', () => q(`update public.budget_etat set banque = 1`));
  vrai((await q(`select banque from public.budget_etat`))[0].banque === null, 'lecture seule : pas de modification');
  await comme('bn-compta@test.fr', () => q(`update public.budget_etat set banque = 1234.5, simulateur = '{"classique": 3000}'`));
  const e = (await q(`select banque, simulateur, maj_par from public.budget_etat`))[0];
  vrai(Number(e.banque) === 1234.5 && e.simulateur.classique === 3000 && e.maj_par === 'bn-compta@test.fr', 'Compta : modifie l\'état, auteur noté');
  vrai(!!(await erreur('bn-compta@test.fr', () => q(`insert into public.budget_etat (id) values (false)`))), 'pas de deuxième ligne');
  vrai(!!(await erreur('bn-lect@test.fr', () => q(`insert into public.budget_operations (le, compte, libelle, montant, projet) values ('2026-12-01', 'Swan', 'Essai', -10, 'FLORE')`))), 'lecture seule : pas d\'ajout d\'opération');
  await comme('bn-compta@test.fr', () => q(`insert into public.budget_operations (le, compte, libelle, montant, projet, ligne) values ('2026-12-01', 'Swan', 'Essai', -10, 'FLORE', 'L33')`));
  vrai(!!(await erreur('bn-compta@test.fr', () => q(`insert into public.budget_operations (le, compte, libelle, montant, projet) values ('2026-12-01', 'Swan', 'Essai', -10, 'Autre')`))), 'projet inconnu refusé');
  vrai((await comme('bn-lect@test.fr', () => q(`select * from public.budget_operations`))).length === 1, 'lecture seule : lit les opérations');
  // 20261215042000 : paramètres du calcul, un objet, réservés à Compta en écriture
  vrai((await q(`select parametres from public.budget_etat`))[0].parametres && typeof (await q(`select parametres from public.budget_etat`))[0].parametres === 'object', 'paramètres : objet vide par défaut');
  vrai(!!(await erreur(null, () => q(`update public.budget_etat set parametres = '[]'`))), 'paramètres : un tableau est refusé');
  await comme('bn-lect@test.fr', () => q(`update public.budget_etat set parametres = '{"x": 1}'`));
  vrai(!(await q(`select parametres from public.budget_etat`))[0].parametres.x, 'lecture seule : paramètres non modifiés');
  await comme('bn-compta@test.fr', () => q(`update public.budget_etat set parametres = '{"x": 1}'`));
  vrai((await q(`select parametres from public.budget_etat`))[0].parametres.x === 1, 'Compta : modifie les paramètres');
  await q(`update public.budget_etat set parametres = '{}'`);
  await q(`delete from public.budget_operations`);
  await q(`update public.budget_etat set banque = null, simulateur = '{}'`);
  await q(`delete from public.acces where email like 'bn-%@test.fr'`);
  await q(`delete from public.membres where email like 'bn-%@test.fr'`);
}
