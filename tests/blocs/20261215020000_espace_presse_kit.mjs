// Espace presse en accès validé et kit presse (migration 20261215020000_espace_presse_kit). Données fictives ; base remise en l'état.
export default async function ({ q, comme, erreur, vrai }) {
  console.log('\nEspace presse validé et kit presse (20261215020000)');
  const anon = f => comme(null, f);
  const hook = async e => (await q(`select public.hook_avant_creation_compte($1::jsonb) r`, [JSON.stringify({ user: { email: e } })]))[0].r;
  for (const [m, n] of [['kp-presse@test.fr', 'ecriture'], ['kp-lecteur@test.fr', 'lecture']]) {
    await q(`insert into public.membres (email, nom) values ($1, 'Essai')`, [m]);
    await q(`insert into public.acces (email, rubrique, niveau) values ($1, 'presse', $2)`, [m, n]);
  }
  await q(`update public.parametres set demandes_acces_ouvertes = true, presse_espace_ouvert = true`);

  // Une demande presse classique encore nouvelle : pas de connexion
  await q(`select set_config('flore.presse_portail', 'oui', false)`);
  const [n1] = await q(`insert into public.presse_demandes (prenom, nom, email, media, objets, sujet) values ('Léa', 'Essai', 'lea@media.test', 'Journal Essai', array['question'], 'Une question') returning id`);
  await q(`select set_config('flore.presse_portail', '', false)`);
  vrai(!!(await hook('lea@media.test')).error, 'demande presse non validée : pas de connexion');
  vrai((await comme('lea@media.test', () => q(`select public.presse_espace_lire() r`)))[0].r === null, 'non validée : l\'espace ne s\'ouvre pas');

  // Demande d'accès presse depuis la page de connexion
  await anon(() => q(`select public.espace_acces_demander('presse', 'Paul@Radio.test', 'Paul', 'Essai', 'Radio Essai', 'Interview avant le festival')`));
  const [d] = await q(`select id from public.demandes_acces where email = 'paul@radio.test' and espace = 'presse'`);
  vrai(!!d, 'demande d\'accès presse enregistrée');
  vrai((await comme('kp-lecteur@test.fr', () => q(`select id from public.demandes_acces where espace = 'presse'`))).length === 1, 'la rubrique presse lit les demandes presse');
  vrai(!!(await erreur('kp-lecteur@test.fr', () => q(`select public.espace_acces_valider($1)`, [d.id]))), 'lecture seule : pas de validation');
  const v = (await comme('kp-presse@test.fr', () => q(`select public.espace_acces_valider($1) r`, [d.id])))[0].r;
  const pd = (await q(`select statut, media, media_id from public.presse_demandes where id = $1`, [v.cible]))[0];
  vrai(pd.statut === 'acceptee' && pd.media === 'Radio Essai' && !!pd.media_id && v.espace_ouvert === true, 'validée : demande presse acceptée, média rangé');
  vrai(!(await hook('paul@radio.test')).error, 'validé : le journaliste se connecte');

  // Kit presse
  vrai(!!(await erreur('kp-lecteur@test.fr', () => q(`insert into public.presse_kit (categorie, titre, url) values ('logos', 'Logo', 'https://exemple.test/logo.svg')`))), 'lecture seule : pas d\'ajout au kit');
  vrai(!!(await erreur('kp-presse@test.fr', () => q(`insert into public.presse_kit (categorie, titre, url) values ('logos', 'Logo', 'javascript:alert(1)')`))), 'lien non https refusé');
  await comme('kp-presse@test.fr', () => q(`insert into public.presse_kit (categorie, titre, url, format, ordre) values ('logos', 'Logo officiel', 'https://exemple.test/logo.svg', 'SVG', 1), ('photos', 'Photo cachée', 'https://exemple.test/p.jpg', 'JPG', 2)`));
  await q(`update public.presse_kit set visible = false where titre = 'Photo cachée'`);
  const e = (await comme('paul@radio.test', () => q(`select public.presse_espace_lire() r`)))[0].r;
  vrai(e.kit.length === 1 && e.kit[0].titre === 'Logo officiel' && e.kit[0].format === 'SVG', 'le journaliste validé lit le kit visible seulement');
  vrai((await anon(() => q(`select has_table_privilege('anon', 'public.presse_kit', 'select') p`)))[0].p === false, 'anon : aucun droit sur le kit');
  vrai((await comme('paul@radio.test', () => q(`select id from public.presse_kit`))).length === 0, 'le journaliste ne lit pas la table directement');

  // Ménage
  await q(`delete from public.presse_kit`);
  const med = (await q(`select media_id from public.presse_demandes where id = $1`, [v.cible]))[0].media_id;
  await q(`delete from public.presse_echanges where media_id = $1`, [med]);
  await q(`delete from public.presse_demandes where id = any ($1::uuid[])`, [[v.cible, n1.id]]);
  await q(`delete from public.presse_medias where id = $1`, [med]);
  await q(`delete from public.demandes_acces`);
  await q(`update public.parametres set demandes_acces_ouvertes = false, presse_espace_ouvert = false`);
  await q(`delete from public.acces where email like 'kp-%@test.fr'`);
  await q(`delete from public.membres where email like 'kp-%@test.fr'`);
}
