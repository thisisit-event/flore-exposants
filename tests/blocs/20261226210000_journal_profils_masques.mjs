// Journal : les profils de l'équipe n'y sont jamais recopiés en clair (20261226210000)
export default async function ({ db, q, comme, vrai }) {
  console.log('\nJournal sans données de santé (20261226210000)');
  const SECRETS = ['1991-02-03', 'arachide', 'végétarien', 'Personne à prévenir', '0600000001', 'Graphiste', 'petit mot', 'champ de demain'];
  const lignes = () => q(`select action, qui, details from public.journal where section = 'personnes_profils' and details ->> 'personne_id' = $1 order by id`, [pid]);
  await db.exec(`insert into public.membres (email, nom) values ('js-ecrit@test.fr', 'Essai'); insert into public.acces (email, rubrique, niveau) values ('js-ecrit@test.fr', 'equipes', 'ecriture');
    insert into public.personnes (prenom, nom, source, majeur) values ('Journal', 'Essai', 'candidature', true);
    alter table public.personnes_profils add column essai_futur text;`);
  const pid = (await q(`select id from public.personnes where prenom = 'Journal' and nom = 'Essai'`))[0].id;
  await comme('js-ecrit@test.fr', () => q(`insert into public.personnes_profils (personne_id, date_naissance, allergies, regime, urgence_nom, urgence_tel, metier) values ($1, '1991-02-03', 'arachide', 'végétarien', 'Personne à prévenir', '0600000001', 'Graphiste')`, [pid]));
  await comme('js-ecrit@test.fr', () => q(`update public.personnes_profils set allergies = 'arachide et sésame', envies_note = 'petit mot', image_nom = true, essai_futur = 'champ de demain' where personne_id = $1`, [pid]));
  let l = await lignes();
  vrai(l.length === 2 && l.every(x => x.qui === 'js-ecrit@test.fr'), 'le journal garde qui et quand : une ligne d\'ajout, une de modification');
  vrai(l[1].details.allergies === '(modifié)' && l[1].details.envies_note === '(modifié)' && l[1].details.image_nom === true, 'il dit quel champ a changé, sans la valeur ; l\'accord pour le nom (oui ou non) reste lisible');
  vrai(l[1].details.essai_futur === '(modifié)', 'un champ ajouté plus tard est masqué d\'office');
  await q(`delete from public.personnes where id = $1`, [pid]);
  l = await lignes();
  vrai(l.length === 3 && l[2].action === 'suppression' && Object.keys(l[2].details).join() === 'personne_id', 'effacer la personne ne recopie plus sa fiche');
  const tout = JSON.stringify(l.map(x => x.details));
  vrai(SECRETS.every(s => !tout.includes(s)), 'aucune valeur privée dans le journal, du début à la fin');
  await db.exec(`delete from public.journal where section = 'personnes_profils' and details ->> 'personne_id' = '${pid}'; alter table public.personnes_profils drop column essai_futur;
    delete from public.acces where email = 'js-ecrit@test.fr'; delete from public.membres where email = 'js-ecrit@test.fr';`);
}
