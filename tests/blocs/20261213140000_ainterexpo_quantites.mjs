// Espace Ainterexpo (20261213140000) : quantité du site verrouillée pour FLORE, réserve FLORE, reste calculé
// avec les demandes des exposants, garde-fou côté exposant
export default async function ({ db, q, comme, erreur, vrai, A }) {
  console.log('\nEspace Ainterexpo : quantités du site, réserve FLORE, reste pour les exposants (20261213140000)');
  await db.exec(`
    insert into public.membres (email, nom, fonction) values ('qt-site@test.fr', 'Site quantités', 'Exploitation du site');
    insert into public.acces (email, rubrique, niveau) values ('qt-site@test.fr', 'ainterexpo', 'ecriture');
    insert into public.options_catalogue (code, libelle, categorie, prix_ht, cout_ht, unite, quantite_max, ordre)
      values ('qt_table', 'Table test', 'mobilier', 10, 5, 'piece', 4, 999), ('qt_elec', 'Électricité test 1 kW', 'electricite', 40, 30, 'forfait', 1, 998);
    insert into public.ainterexpo_articles (code, categorie, libelle, unite, cout_ht, statut, option_code, option_part)
      values ('qt_table_a', 'mobilier', 'Table test A', 'piece', 5, 'confirme', 'qt_table', 1),
             ('qt_table_b', 'mobilier', 'Table test B', 'piece', 5, 'confirme', 'qt_table', 1),
             ('qt_bloc', 'electricite', 'Bloc test 4 kVA', 'forfait', 160, 'confirme', 'qt_elec', 0.25),
             ('qt_seul', 'mobilier', 'Chaise test', 'piece', 2, 'confirme', null, 1);
  `);
  const Bx = { id: (await comme('b@test.fr', () => q(`select public.mon_exposant_id() id`)))[0].id };
  const INFOS = `select (public.ainterexpo_article_infos($1, $2, null, null, null)).stock`;

  // 1. La quantité est celle du site
  vrai((await comme('qt-site@test.fr', () => q(INFOS, ['qt_table_a', 3])))[0].stock === 3, 'le site indique sa quantité');
  vrai(!!(await erreur('admin@test.fr', () => q(INFOS, ['qt_table_a', 10]))), 'Morgan (admin complet) ne change pas la quantité du site');
  vrai(!!(await erreur('admin@test.fr', () => q(`update public.ainterexpo_articles set stock = 50 where code = 'qt_table_a'`))), 'pas même en écrivant dans la table');
  vrai((await q(`select stock from public.ainterexpo_articles where code = 'qt_table_a'`))[0].stock === 3, 'la quantité du site reste intacte');
  vrai((await comme('admin@test.fr', () => q(`select (public.ainterexpo_article_infos('qt_table_a', 3, '1,80 m', null, null)).dimensions d`)))[0].d === '1,80 m', 'Morgan peut toujours compléter les détails sans toucher à la quantité');

  // 2. Réserve FLORE : l'équipe FLORE seulement
  vrai((await comme('admin@test.fr', () => q(`select (public.ainterexpo_reserve_maj('qt_table_a', 1)).reserve_flore r`)))[0].r === 1, 'Morgan règle la réserve FLORE');
  vrai(!!(await erreur('qt-site@test.fr', () => q(`select public.ainterexpo_reserve_maj('qt_table_a', 0)`))), 'le site ne règle pas la réserve FLORE');
  vrai(!!(await erreur('admin@test.fr', () => q(`select public.ainterexpo_reserve_maj('qt_table_a', -2)`))), 'réserve négative refusée');

  // 3. Calcul : capacité inconnue tant qu'un article relié n'a pas de quantité
  const lire = async (qui, code) => (await comme(qui, () => q(`select * from public.ainterexpo_quantites() where code = $1`, [code])))[0];
  let x = await lire('qt-site@test.fr', 'qt_table_a');
  vrai(x.capacite === null && x.reste === null && x.articles_lies === 2, 'table B sans quantité : capacité inconnue, rien n\'est bloqué');
  await comme('qt-site@test.fr', () => q(INFOS, ['qt_table_b', 2]));
  x = await lire('admin@test.fr', 'qt_table_a');
  vrai(x.capacite === 4 && x.demande === 0 && x.reste === 4, 'capacité = (3 − 1 réservée) + 2 = 4');
  x = await lire('qt-site@test.fr', 'qt_seul');
  vrai(x.capacite === null, 'article sans quantité ni option : inconnu');
  await comme('qt-site@test.fr', () => q(INFOS, ['qt_bloc', 2]));
  x = await lire('qt-site@test.fr', 'qt_bloc');
  vrai(x.capacite === 8, 'bloc partagé en quatre : 2 blocs = 8 options 1 kW');
  vrai(!!(await erreur('a@test.fr', () => q(`select * from public.ainterexpo_quantites()`))), 'un exposant ne lit pas les quantités du site');
  vrai(!!(await erreur(null, () => q(`select * from public.ainterexpo_quantites()`))), 'anon : rien');

  // 4. Demandes des exposants : comptées, et bloquées au-delà du reste
  const ENR = `select public.espace_enregistrer('options', $1) r`;
  await comme('a@test.fr', () => q(ENR, [{ options: [{ code: 'qt_table', quantite: 3 }] }]));
  x = await lire('admin@test.fr', 'qt_table_b');
  vrai(x.demande === 3 && x.reste === 1, 'la demande de l\'exposant A est déduite (reste 1)');
  const rA = (await comme('a@test.fr', () => q(`select * from public.options_restantes() where option_code = 'qt_table'`)))[0];
  vrai(rA.reste === 4, 'pour A, ses propres tables restent disponibles (il peut garder ou réduire)');
  const rB = (await comme('b@test.fr', () => q(`select * from public.options_restantes() where option_code = 'qt_table'`)))[0];
  vrai(rB.reste === 1, 'pour B, il en reste 1');
  let m = await erreur('b@test.fr', () => q(ENR, [{ options: [{ code: 'qt_table', quantite: 2 }] }]));
  vrai(!!m && /il n'en reste que 1/.test(m), 'B ne peut pas en prendre 2 (message avec le reste)');
  await comme('b@test.fr', () => q(ENR, [{ options: [{ code: 'qt_table', quantite: 1 }] }]));
  m = await erreur('b@test.fr', () => q(ENR, [{ options: [{ code: 'qt_table', quantite: 2 }] }]));
  vrai(!!m && /n'en reste que 1|plus disponible/.test(m), 'B garde sa table mais n\'en ajoute pas une deuxième');
  vrai((await q(`select quantite from public.exposant_options where exposant_id = $1 and option_code = 'qt_table'`, [Bx.id]))[0].quantite === 1, 'la demande refusée ne change rien');
  await comme('a@test.fr', () => q(ENR, [{ options: [{ code: 'qt_table', quantite: 2 }] }]));
  vrai((await lire('admin@test.fr', 'qt_table_a')).reste === 1, 'A réduit : une table se libère');
  // L'équipe FLORE peut dépasser
  await comme('admin@test.fr', () => q(`update public.exposant_options set quantite = 4 where exposant_id = $1 and option_code = 'qt_table'`, [A.id]));
  vrai((await lire('admin@test.fr', 'qt_table_a')).reste === -1, 'l\'équipe FLORE peut dépasser : le reste passe en négatif');
  // Un dossier refusé libère ses options
  await q(`update public.exposants set etape = 'refuse' where id = $1`, [A.id]);
  vrai((await lire('admin@test.fr', 'qt_table_a')).demande === 1, 'un dossier refusé ne compte plus');
  await q(`update public.exposants set etape = 'prospect' where id = $1`, [A.id]);

  await db.exec(`
    delete from public.exposant_options where option_code in ('qt_table', 'qt_elec');
    delete from public.ainterexpo_articles where code in ('qt_table_a', 'qt_table_b', 'qt_bloc', 'qt_seul');
    delete from public.options_catalogue where code in ('qt_table', 'qt_elec');
  `);
}
