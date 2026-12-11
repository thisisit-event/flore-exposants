// QG · Profil des membres du comité (20261213110000) : mêmes droits que les coordonnées des bénévoles
export default async function ({ db, q, comme, erreur, vrai }) {
  console.log('\nQG : profils du comité (20261213110000)');
  await db.exec(`
    insert into public.membres (email, nom, fonction) values ('pf-ecrit@test.fr', 'Équipes écriture', 'Bénévoles'),
      ('pf-lit@test.fr', 'Équipes lecture', 'Comité');
    insert into public.acces (email, rubrique, niveau) values ('pf-ecrit@test.fr', 'equipes', 'ecriture'), ('pf-lit@test.fr', 'equipes', 'lecture');
    insert into public.personnes (prenom, nom, source, majeur) values ('Profil', 'Essai', 'candidature', true);
  `);
  const pid = (await q(`select id from public.personnes where prenom = 'Profil' and nom = 'Essai'`))[0].id;
  const p = (await comme('pf-ecrit@test.fr', () => q(`insert into public.personnes_profils (personne_id, age, metier, lien_interets, donnees)
    values ($1, 30, 'Diététicienne', false, '[{"s":"Parcours","q":"Votre métier","r":"Diététicienne"}]') returning *`, [pid])))[0];
  vrai(p && p.maj_par === 'pf-ecrit@test.fr', 'l\'écriture équipes enregistre un profil, auteur noté');
  vrai((await comme('pf-lit@test.fr', () => q(`select count(*)::int n from public.personnes_profils`)))[0].n === 0, 'la lecture équipes ne voit pas les profils (comme les coordonnées)');
  vrai(!!(await erreur(null, () => q(`select * from public.personnes_profils`))), 'anon ne lit pas les profils');
  vrai(!!(await erreur('pf-ecrit@test.fr', () => q(`update public.personnes_profils set donnees = '{"a":1}' where personne_id = $1`, [pid]))), 'réponses : une liste seulement');
  vrai(!!(await erreur('pf-ecrit@test.fr', () => q(`update public.personnes_profils set photo_path = '../x.jpg' where personne_id = $1`, [pid]))), 'chemin de photo hors dossier refusé');
  const j = (await q(`select details from public.journal where section = 'personnes_profils' order by id desc limit 1`))[0];
  vrai(j && !JSON.stringify(j.details).includes('Diététicienne"}]'), 'les réponses ne sont pas recopiées dans le journal');
  vrai((await q(`select public from storage.buckets where id = 'personnes'`))[0].public === false, 'photos : stockage privé');
  await db.exec(`delete from public.personnes where id = '${pid}'`);
  vrai((await q(`select count(*)::int n from public.personnes_profils`))[0].n === 0, 'supprimer la personne efface son profil');
}
