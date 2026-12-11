// Corbeille des raccourcis : jeté invisible pour les membres, restaurable, purgé après 30 jours (20261213220000)
export default async function ({ q, comme, erreur, vrai }) {
  console.log('\nCorbeille des raccourcis (20261213220000)');
  await q(`insert into public.membres (email, nom) values ('rac-membre@test.fr', 'Membre presse')`);
  await q(`insert into public.acces (email, rubrique, niveau) values ('rac-membre@test.fr', 'presse', 'ecriture')`);
  await q(`insert into public.raccourcis (onglet, rubrique, libelle, url, admin_seul) values
           ('presse', 'presse', 'Visible', 'https://exemple.invalid/a', false),
           ('presse', 'presse', 'Jeté récent', 'https://exemple.invalid/b', false),
           ('presse', 'presse', 'Jeté ancien', 'https://exemple.invalid/c', false)`);
  await q(`update public.raccourcis set supprime_le = now() - interval '2 days' where libelle = 'Jeté récent'`);
  await q(`update public.raccourcis set supprime_le = now() - interval '31 days' where libelle = 'Jeté ancien'`);

  const vus = (await comme('rac-membre@test.fr', () => q(`select libelle from public.raccourcis where onglet = 'presse'`))).map((x) => x.libelle);
  vrai(vus.length === 1 && vus[0] === 'Visible', 'un membre ne voit pas les raccourcis jetés');
  vrai((await comme('admin@test.fr', () => q(`select libelle from public.raccourcis where onglet = 'presse'`))).length === 3, 'l\'admin voit la corbeille');

  // Jeter et restaurer : admin seulement
  await comme('rac-membre@test.fr', () => q(`update public.raccourcis set supprime_le = now() where libelle = 'Visible'`));
  vrai((await q(`select supprime_le from public.raccourcis where libelle = 'Visible'`))[0].supprime_le === null, 'un membre ne jette rien');
  await comme('admin@test.fr', () => q(`update public.raccourcis set supprime_le = null where libelle = 'Jeté récent'`));
  vrai((await q(`select supprime_le from public.raccourcis where libelle = 'Jeté récent'`))[0].supprime_le === null, 'l\'admin restaure');

  // Purge : admin seulement, seulement au-delà de 30 jours
  vrai((await erreur('rac-membre@test.fr', () => q(`select public.raccourcis_purger()`))) !== null, 'un membre ne purge pas');
  const pa = (await q(`select has_function_privilege('anon', 'public.raccourcis_purger()', 'execute') f`))[0];
  vrai(!pa.f, 'anonyme : pas de purge');
  const n = (await comme('admin@test.fr', () => q(`select public.raccourcis_purger() n`)))[0].n;
  const restants = (await q(`select libelle from public.raccourcis where onglet = 'presse' order by libelle`)).map((x) => x.libelle);
  vrai(n === 1 && restants.join(',') === 'Jeté récent,Visible', 'la purge n\'efface que ce qui est jeté depuis plus de 30 jours');

  await q(`delete from public.raccourcis where onglet = 'presse' and url like 'https://exemple.invalid/%'`);
  await q(`delete from public.acces where email = 'rac-membre@test.fr'`);
  await q(`delete from public.membres where email = 'rac-membre@test.fr'`);
}
