// QG · Relations presse (20261213100000) : rubrique presse, quatre tables, droits par la base
export default async function ({ db, q, comme, erreur, vrai }) {
  console.log('\nQG : relations presse (20261213100000)');
  await db.exec(`
    insert into public.membres (email, nom, fonction) values ('pr-ecrit@test.fr', 'Presse écriture', 'Relations presse'),
      ('pr-lit@test.fr', 'Presse lecture', 'Comité'), ('pr-rien@test.fr', 'Sans presse', 'Comité');
    insert into public.acces (email, rubrique, niveau) values ('pr-ecrit@test.fr', 'presse', 'ecriture'),
      ('pr-lit@test.fr', 'presse', 'lecture'), ('pr-rien@test.fr', 'partenaires', 'ecriture');
  `);
  vrai((await q(`select 'presse' = any (droits.rubriques_qg()) ok`))[0].ok === true, 'rubrique presse déclarée');

  const m = (await comme('pr-ecrit@test.fr', () => q(`insert into public.presse_medias (nom, type, portee, statut, email)
    values ('Rédaction test', 'radio', 'regional', 'contacte', 'redac@exemple.invalid') returning *`)))[0];
  vrai(m && m.maj_par === 'pr-ecrit@test.fr', 'l\'écriture presse ajoute un média, auteur noté');
  await comme('pr-ecrit@test.fr', () => q(`insert into public.presse_echanges (media_id, canal, resume) values ($1, 'courrier', 'Courrier envoyé')`, [m.id]));
  await comme('pr-ecrit@test.fr', () => q(`insert into public.presse_retombees (media_id, titre, type, lien) values ($1, 'Article test', 'article', 'https://exemple.invalid/a')`, [m.id]));
  await comme('pr-ecrit@test.fr', () => q(`insert into public.presse_communiques (titre, statut) values ('CP test', 'brouillon')`));
  vrai((await comme('pr-lit@test.fr', () => q(`select count(*)::int n from public.presse_medias`)))[0].n === 1, 'la lecture presse voit les médias');
  vrai((await comme('pr-lit@test.fr', () => q(`select count(*)::int n from public.presse_echanges`)))[0].n === 1, 'la lecture presse voit l\'historique');
  vrai(!!(await erreur('pr-lit@test.fr', () => q(`insert into public.presse_medias (nom) values ('Interdit')`))), 'la lecture presse n\'ajoute rien');
  await comme('pr-lit@test.fr', () => q(`update public.presse_medias set statut = 'publie'`));
  vrai((await q(`select statut from public.presse_medias where id = $1`, [m.id]))[0].statut === 'contacte', 'la lecture presse ne modifie rien');
  vrai((await comme('pr-rien@test.fr', () => q(`select count(*)::int n from public.presse_medias`)))[0].n === 0, 'sans la rubrique presse : rien de visible');
  vrai((await comme('pr-rien@test.fr', () => q(`select count(*)::int n from public.presse_retombees`)))[0].n === 0, 'sans la rubrique presse : aucune retombée visible');
  vrai(!!(await erreur(null, () => q(`select * from public.presse_medias`))), 'anon ne lit pas les médias');
  vrai(!!(await erreur('pr-ecrit@test.fr', () => q(`insert into public.presse_medias (nom, email) values ('X', 'pas un mail')`))), 'e-mail invalide refusé');
  vrai(!!(await erreur('pr-ecrit@test.fr', () => q(`insert into public.presse_retombees (titre, lien) values ('X', 'http://exemple.invalid')`))), 'lien sans https refusé');
  vrai(!!(await erreur('pr-ecrit@test.fr', () => q(`insert into public.presse_medias (nom, statut) values ('X', 'inconnu')`))), 'statut inconnu refusé');
  vrai((await q(`select count(*)::int n from public.journal where section = 'presse_medias'`))[0].n >= 1, 'ajout journalisé');
  await comme('pr-ecrit@test.fr', () => q(`delete from public.presse_medias where id = $1`, [m.id]));
  vrai((await q(`select count(*)::int n from public.presse_echanges`))[0].n === 0, 'supprimer un média efface son historique');
  vrai((await q(`select media_id from public.presse_retombees`))[0].media_id === null, 'la retombée reste, sans média');
  await db.exec(`delete from public.presse_retombees; delete from public.presse_communiques;`);
}
