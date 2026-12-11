// Prochaines actions : admin complet seulement, lien contrôlé, corbeille purgée après 30 jours (20261214010000)
export default async function ({ q, comme, erreur, vrai }) {
  console.log('\nProchaines actions (20261214010000)');
  await q(`insert into public.membres (email, nom) values ('act-membre@test.fr', 'Membre compta')`);
  await q(`insert into public.acces (email, rubrique, niveau) values ('act-membre@test.fr', 'compta', 'ecriture')`);

  await comme('admin@test.fr', () => q(`insert into public.actions (titre, echeance, lien) values ('Relancer', '2026-12-20', '#/compta'), ('Ancienne', null, null)`));
  vrai((await comme('admin@test.fr', () => q(`select id from public.actions`))).length === 2, 'l\'admin ajoute et lit');
  vrai((await comme('act-membre@test.fr', () => q(`select id from public.actions`))).length === 0, 'un membre, même en écriture sur Compta, ne voit rien');
  vrai((await erreur('act-membre@test.fr', () => q(`insert into public.actions (titre) values ('Intrus')`))) !== null, 'un membre n\'ajoute rien');
  await comme('act-membre@test.fr', () => q(`update public.actions set fait_le = now()`));
  vrai((await q(`select count(*)::int n from public.actions where fait_le is not null`))[0].n === 0, 'un membre ne coche rien');
  vrai((await erreur('admin@test.fr', () => q(`insert into public.actions (titre, lien) values ('Mauvais lien', 'javascript:alert(1)')`))) !== null, 'un lien qui n\'est ni interne ni https est refusé');
  vrai((await erreur('admin@test.fr', () => q(`insert into public.actions (titre) values ('   ')`))) !== null, 'un titre vide est refusé');
  const anon = (await q(`select has_table_privilege('anon', 'public.actions', 'select') s, has_function_privilege('anon', 'public.actions_purger()', 'execute') f`))[0];
  vrai(!anon.s && !anon.f, 'anonyme : aucun droit');

  await comme('admin@test.fr', () => q(`update public.actions set fait_le = now() where titre = 'Relancer'`));
  vrai((await q(`select fait_le from public.actions where titre = 'Relancer'`))[0].fait_le !== null, 'l\'admin coche une action');
  await q(`update public.actions set supprime_le = now() - interval '31 days' where titre = 'Ancienne'`);
  vrai((await erreur('act-membre@test.fr', () => q(`select public.actions_purger()`))) !== null, 'un membre ne purge pas');
  const n = (await comme('admin@test.fr', () => q(`select public.actions_purger() n`)))[0].n;
  vrai(n === 1 && (await q(`select count(*)::int n from public.actions`))[0].n === 1, 'la purge efface ce qui est jeté depuis plus de 30 jours');

  await q(`delete from public.actions`);
  await q(`delete from public.acces where email = 'act-membre@test.fr'`);
  await q(`delete from public.membres where email = 'act-membre@test.fr'`);
}
