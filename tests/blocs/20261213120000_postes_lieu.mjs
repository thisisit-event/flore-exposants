// QG · Opérations jour J (20261213120000) : lieu précis d'un poste, espaces scène et coulisses
export default async function ({ db, q, comme, erreur, vrai }) {
  console.log('\nQG : opérations jour J, lieu des postes (20261213120000)');
  await db.exec(`
    insert into public.membres (email, nom, fonction) values ('op-ecrit@test.fr', 'Opérations écriture', 'Régie'),
      ('op-lit@test.fr', 'Opérations lecture', 'Comité');
    insert into public.acces (email, rubrique, niveau) values ('op-ecrit@test.fr', 'equipes', 'ecriture'),
      ('op-lit@test.fr', 'equipes', 'lecture');
  `);
  const p = (await comme('op-ecrit@test.fr', () => q(`insert into public.postes (nom, espace, lieu, jour, debut, fin)
    values ('Poste test', 'backstage', 'Couloir des loges', 'samedi', '10:00', '12:00') returning *`)))[0];
  vrai(p && p.lieu === 'Couloir des loges' && p.espace === 'backstage', 'un poste reçoit un espace coulisses et un lieu précis');
  vrai(!!(await erreur('op-ecrit@test.fr', () => q(`insert into public.postes (nom, espace, jour, debut, fin) values ('X', 'cave', 'samedi', '10:00', '11:00')`))), 'espace inconnu refusé');
  vrai(!!(await erreur('op-ecrit@test.fr', () => q(`update public.postes set lieu = '   ' where id = $1`, [p.id]))), 'lieu vide refusé');
  await comme('op-lit@test.fr', () => q(`update public.postes set lieu = 'Ailleurs' where id = $1`, [p.id]));
  vrai((await q(`select lieu from public.postes where id = $1`, [p.id]))[0].lieu === 'Couloir des loges', 'la lecture ne change pas le lieu');
  vrai((await comme('op-lit@test.fr', () => q(`select lieu from public.postes where id = $1`, [p.id])))[0].lieu === 'Couloir des loges', 'la lecture voit le lieu');
  vrai(!!(await erreur(null, () => q(`select lieu from public.postes`))), 'anon ne lit pas les postes');
  await db.exec(`delete from public.postes where nom = 'Poste test'`);
}
