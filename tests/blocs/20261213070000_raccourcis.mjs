// Raccourcis du QG (migration 20261213070000_raccourcis). Comptes fictifs @test.fr, base remise en état.
export default async function ({ db, q, comme, erreur, vrai, fs }) {
  console.log('\nRaccourcis du QG (20261213070000)');
  await db.exec(`
    insert into public.membres (email, nom) values ('rac-site@test.fr', 'Site'), ('rac-compta@test.fr', 'Compta');
    insert into public.acces (email, rubrique, niveau) values ('rac-site@test.fr', 'ainterexpo', 'ecriture'), ('rac-compta@test.fr', 'compta', 'ecriture');
    insert into public.raccourcis (onglet, rubrique, libelle, url, admin_seul) values
      ('tableau', 'tableau', 'Mail FLORE', 'https://mail.exemple.invalid/3', true),
      ('compta', 'compta', 'Comptabilité', 'https://compta.exemple.invalid/x', true),
      ('options', 'ainterexpo', 'Visite 360°', 'https://site.exemple.invalid/visite', false);
  `);
  const lus = async (e) => (await comme(e, () => q(`select libelle from public.raccourcis order by libelle`))).map(r => r.libelle).join('|');
  vrai((await lus('admin@test.fr')) === 'Comptabilité|Mail FLORE|Visite 360°', 'l\'admin complet voit tous les raccourcis');
  vrai((await lus('rac-site@test.fr')) === 'Visite 360°', 'le compte du site ne voit que le raccourci ouvert de sa rubrique');
  vrai((await lus('rac-compta@test.fr')) === '', 'un raccourci réservé reste invisible, même avec la rubrique');
  vrai((await erreur(null, () => q(`select * from public.raccourcis`))) !== null, 'anon ne lit rien');
  vrai((await erreur('rac-compta@test.fr', () => q(`insert into public.raccourcis (onglet, rubrique, libelle, url) values ('compta', 'compta', 'x', 'https://x.exemple.invalid')`))) !== null, 'un membre n\'ajoute pas de raccourci');
  vrai((await erreur('admin@test.fr', () => q(`insert into public.raccourcis (onglet, rubrique, libelle, url) values ('compta', 'compta', 'x', 'javascript:alert(1)')`))) !== null, 'adresse autre que https refusée');
  await comme('admin@test.fr', () => q(`delete from public.raccourcis where libelle = 'Mail FLORE'`));
  vrai((await erreur('admin@test.fr', () => q(`insert into public.raccourcis (onglet, rubrique, cible, libelle, url) values ('partenaires', 'partenaires', 'Pas Bon', 'x', 'https://x.exemple.invalid')`))) !== null, 'cible : identifiant de fiche en minuscules seulement');
  vrai((await lus('admin@test.fr')) === 'Comptabilité|Visite 360°', 'l\'admin complet supprime un raccourci');
  await db.exec(`delete from public.raccourcis; delete from public.acces where email like 'rac-%'; delete from public.membres where email like 'rac-%';
    delete from public.journal where section = 'raccourcis';`);
  vrai((await q(fs.readFileSync(new URL('../../scripts/verifier-anon.sql', import.meta.url), 'utf8'))).length === 0, 'contrôle anonyme vide');
}
