// Espace équipe : envies de missions, infos réglées par le QG, contact du responsable (migration 20261215200000_espace_benevole_envies).
// Personnes fictives ; base remise en l'état.
export default async function ({ q, comme, erreur, vrai }) {
  console.log('\nEspace équipe : envies, infos, responsable (20261215200000)');
  for (const [m, n] of [['ebe-equipes@test.fr', 'ecriture'], ['ebe-lecteur@test.fr', 'lecture']]) {
    await q(`insert into public.membres (email, nom) values ($1, 'Essai')`, [m]);
    await q(`insert into public.acces (email, rubrique, niveau) values ($1, 'equipes', $2)`, [m, n]);
  }
  const ids = {};
  for (const [pr, type, st, mail, tel] of [['Gaspard', 'benevole', 'accepte', 'gaspard@ebe.test', null], ['Hélène', 'comite', 'accepte', 'helene@ebe.test', '06 11 11 11 11'],
                                           ['Iris', 'benevole', 'candidat', 'iris@ebe.test', null], ['Jules', 'benevole', 'accepte', 'jules@ebe.test', '06 22 22 22 22']]) {
    const [p] = await q(`insert into public.personnes (prenom, nom, type, statut, source, majeur) values ($1, 'Essai', $2, $3, 'candidature', true) returning id`, [pr, type, st]);
    await q(`insert into public.personnes_coordonnees (personne_id, email, telephone) values ($1, $2, $3)`, [p.id, mail, tel]);
    ids[pr] = p.id;
  }
  await q(`update public.parametres set benevole_espace_ouvert = true`);

  // Envies
  vrai(!!(await erreur('gaspard@ebe.test', () => q(`select public.membre_envies(array['accueil','pilote'])`))), 'envie hors liste refusée');
  vrai(!!(await erreur('gaspard@ebe.test', () => q(`select public.membre_envies(array['bars'], '<b>')`))), 'mot avec balise refusé');
  vrai(!!(await erreur('iris@ebe.test', () => q(`select public.membre_envies(array['bars'])`))), 'candidate : aucune écriture');
  vrai(!!(await erreur(null, () => q(`select public.membre_envies(array['bars'])`))), 'anonyme : refusé');
  await comme('gaspard@ebe.test', () => q(`select public.membre_envies(array['photo','jardin','billetterie'], 'Avec ma sœur si possible')`));
  const g = (await q(`select p.missions, f.envies_note from public.personnes p join public.personnes_profils f on f.personne_id = p.id where p.id = $1`, [ids.Gaspard]))[0];
  vrai(g.missions.join() === 'billetterie,jardin,photo' && g.envies_note === 'Avec ma sœur si possible', 'envies enregistrées, rangées dans l\'ordre de la liste');
  vrai((await comme('gaspard@ebe.test', () => q(`select id from public.personnes`))).length === 0, 'aucune lecture directe des personnes');
  vrai((await comme('ebe-lecteur@test.fr', () => q(`select missions from public.personnes where id = $1`, [ids.Gaspard])))[0].missions.length === 3, 'le QG lit les envies');

  // Infos de l'espace
  vrai(!!(await erreur('ebe-lecteur@test.fr', () => q(`select public.benevole_infos_regler('{"repas":"x"}'::jsonb)`))), 'lecture seule : ne règle pas les infos');
  vrai(!!(await erreur('gaspard@ebe.test', () => q(`select public.benevole_infos_regler('{"repas":"x"}'::jsonb)`))), 'un bénévole ne règle pas les infos');
  vrai(!!(await erreur('ebe-equipes@test.fr', () => q(`select public.benevole_infos_regler($1::jsonb)`, [JSON.stringify({ contreparties: Array(9).fill('a') })]))), 'contreparties : 8 au plus');
  vrai(!!(await erreur('ebe-equipes@test.fr', () => q(`select public.benevole_infos_regler('{"accueil":"<script>"}'::jsonb)`))), 'infos : balise refusée');
  await comme('ebe-equipes@test.fr', () => q(`select public.benevole_infos_regler($1::jsonb)`, [JSON.stringify({ accueil: 'Rendez-vous au Hall B', repas: '', contreparties: ['Un repas', ' ', 'Une invitation'] })]));
  const inf = (await q(`select benevole_infos i from public.parametres`))[0].i;
  vrai(inf.accueil === 'Rendez-vous au Hall B' && !('repas' in inf) && inf.contreparties.length === 2, 'infos enregistrées, vides retirées');

  // Équipe et responsable
  const [eq] = await q(`insert into public.equipes (code, nom, responsable_id) values ('ebe-essai', 'Essai EBE', $1) returning id`, [ids.Jules]);
  await q(`update public.personnes set equipe_id = $1 where id = any($2)`, [eq.id, [ids.Gaspard, ids.Jules, ids.Iris]]);
  let e = (await comme('gaspard@ebe.test', () => q(`select public.benevole_espace_lire() r`)))[0].r;
  vrai(e.equipe.responsable === 'Jules' && e.equipe.responsable_tel === '06 22 22 22 22' && e.equipe.membres === 2 && e.equipe.moi_responsable === false,
    'son équipe : responsable joignable, candidate non comptée');
  vrai(e.infos.accueil === 'Rendez-vous au Hall B' && !('maj_par' in e.infos) && e.fiche.envies_note === 'Avec ma sœur si possible', 'son espace : infos et envies');
  e = (await comme('jules@ebe.test', () => q(`select public.benevole_espace_lire() r`)))[0].r;
  vrai(e.equipe.moi_responsable === true && e.equipe.responsable_tel === null, 'le responsable se voit responsable');
  e = (await comme('helene@ebe.test', () => q(`select public.benevole_espace_lire() r`)))[0].r;
  vrai(e.moi.type === 'comite' && e.equipe === null, 'le comité lit son espace, sans équipe');
  let lu = null; const er = await erreur('helene@ebe.test', async () => { lu = await q(`select id from public.exposants`); });
  vrai(!!er || lu.length === 0, 'comité : aucun droit nouveau sur les exposants');
  vrai(!!(await erreur('helene@ebe.test', () => q(`select public.benevole_infos_regler('{}'::jsonb)`))), 'comité : ne règle pas les infos');

  // Remise en l'état
  await q(`update public.parametres set benevole_espace_ouvert = false, benevole_infos = '{}'::jsonb`);
  await q(`update public.personnes set equipe_id = null where id = any($1)`, [Object.values(ids)]);
  await q(`delete from public.equipes where id = $1`, [eq.id]);
  await q(`delete from public.personnes where id = any($1)`, [Object.values(ids)]);
  await q(`delete from public.acces where email like 'ebe-%@test.fr'`);
  await q(`delete from public.membres where email like 'ebe-%@test.fr'`);
}
