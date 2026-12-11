// Espace Ainterexpo : onglet « Options » (20261212070000) : unité heure, catégories manutention et personnel, part d'une option exposant
export default async function ({ db, q, comme, erreur, vrai }) {
  console.log('\nEspace Ainterexpo : options, unité heure, manutention, personnel, part (20261212070000)');
  await db.exec(`
    insert into public.membres (email, nom, fonction) values ('opt-site@test.fr', 'Site options', 'Exploitation du site');
    insert into public.acces (email, rubrique, niveau) values ('opt-site@test.fr', 'ainterexpo', 'ecriture');
    insert into public.membres (email, nom, fonction) values ('opt-lit@test.fr', 'Site lecture', 'Exploitation du site');
    insert into public.acces (email, rubrique, niveau) values ('opt-lit@test.fr', 'ainterexpo', 'lecture');
    insert into public.ainterexpo_articles (code, categorie, libelle, unite, cout_ht, statut, option_code)
      values ('opt_bloc_4kva', 'electricite', 'Bloc 4 kVA partagé', 'forfait', 160, 'a_confirmer', 'elec_1kw'),
             ('opt_chariot', 'manutention', 'Chariot élévateur avec cariste', 'quart_heure', null, 'a_chiffrer', null);
  `);
  const MAJ = `select (public.ainterexpo_article_maj($1, $2, $3, null, null, null, $4)).*`;
  const AJOUT = `select (public.ainterexpo_article_ajouter($1, $2, $3, $4)).*`;

  // Structure
  const col = (await q(`select column_default d, is_nullable n from information_schema.columns
                         where table_schema = 'public' and table_name = 'ainterexpo_articles' and column_name = 'option_part'`))[0];
  vrai(col && col.d === '1' && col.n === 'NO', 'option_part : 1 par défaut, jamais vide');
  vrai((await q(`select option_part p from public.ainterexpo_articles where code = 'opt_bloc_4kva'`))[0].p === '1.0000', 'option_part : un article existant vaut 1');
  vrai(!!(await erreur(null, () => q(`update public.ainterexpo_articles set option_part = 0 where code = 'opt_bloc_4kva'`))), 'option_part : zéro refusé');
  vrai(!!(await erreur(null, () => q(`insert into public.ainterexpo_articles (code, categorie, libelle) values ('opt_cat', 'boutique', 'Catégorie inconnue')`))), 'catégorie inconnue refusée');
  vrai(!!(await erreur(null, () => q(`insert into public.ainterexpo_articles (code, categorie, libelle, unite) values ('opt_unite', 'personnel', 'Unité inconnue', 'semaine')`))), 'unité inconnue refusée');

  // Le site confirme ou corrige, à l'heure comme au quart d'heure
  const c = (await comme('opt-site@test.fr', () => q(MAJ, ['opt_chariot', 45, 'quart_heure', 'confirme'])))[0];
  vrai(c.statut === 'confirme' && c.cout_ht === '45.00' && c.unite === 'quart_heure', 'le site indique et confirme le prix du chariot au quart d\'heure');
  const h = (await comme('opt-site@test.fr', () => q(MAJ, ['opt_chariot', 160, 'heure', 'confirme'])))[0];
  vrai(h.unite === 'heure' && h.cout_ht === '160.00', 'le site passe le prix à l\'heure');
  const j = await q(`select champ, avant, apres from public.ainterexpo_journal where table_nom = 'ainterexpo_articles' and ligne = 'opt_chariot' order by id`);
  vrai(j.some(x => x.champ === 'unite' && x.avant === 'quart_heure' && x.apres === 'heure'), 'journal : le changement d\'unité est noté');
  let m = await erreur('opt-site@test.fr', () => q(MAJ, ['opt_chariot', null, 'heure', 'confirme']));
  vrai(m && m.includes('Indique le prix HT'), 'confirmer sans prix : message en tutoiement');
  m = await erreur('opt-site@test.fr', () => q(MAJ, ['opt_chariot', 10, 'semaine', 'confirme']));
  vrai(m && m.includes('Unité inconnue'), 'unité inconnue refusée par la fonction');
  vrai(!!(await erreur('opt-lit@test.fr', () => q(MAJ, ['opt_chariot', 1, 'heure', 'confirme']))), 'lecture seule : ne confirme rien');

  // Ajouts du site dans les nouvelles catégories
  const a1 = (await comme('opt-site@test.fr', () => q(AJOUT, ['personnel', 'Agent de sécurité', 30, 'heure'])))[0];
  vrai(a1.categorie === 'personnel' && a1.unite === 'heure' && a1.statut === 'propose_ainterexpo' && a1.option_part === '1.0000', 'le site ajoute un agent de sécurité à l\'heure (catégorie personnel)');
  const a2 = (await comme('opt-site@test.fr', () => q(AJOUT, ['manutention', 'Nacelle', 90, 'jour'])))[0];
  vrai(a2.categorie === 'manutention', 'le site ajoute une nacelle (catégorie manutention)');
  m = await erreur('opt-site@test.fr', () => q(AJOUT, ['personnel', 'Agent', 30, 'semaine']));
  vrai(m && m.includes('Unité inconnue'), 'ajout : unité inconnue refusée');
  m = await erreur('opt-site@test.fr', () => q(AJOUT, ['personnel', '   ', 30, 'heure']));
  vrai(m && m.includes('Indique le nom de l\'option'), 'ajout sans nom : message clair');

  // La part se règle par l'admin complet seulement
  const r = await comme('opt-site@test.fr', () => db.query(`update public.ainterexpo_articles set option_part = 0.25 where code = 'opt_bloc_4kva'`));
  vrai(r.affectedRows === 0, 'le site ne règle pas la part en direct');
  await comme('admin@test.fr', () => q(`update public.ainterexpo_articles set option_part = 0.25 where code = 'opt_bloc_4kva'`));
  vrai((await q(`select option_part p from public.ainterexpo_articles where code = 'opt_bloc_4kva'`))[0].p === '0.2500', 'l\'admin complet règle la part (bloc partagé en quatre)');
  vrai((await comme('opt-site@test.fr', () => q(`select option_part p from public.ainterexpo_articles where code = 'opt_bloc_4kva'`)))[0].p === '0.2500', 'le site lit la part (sans le prix exposant)');
  vrai((await comme('opt-site@test.fr', () => q(`select code from public.options_catalogue`))).length === 0, 'le site ne voit toujours aucun prix exposant');

  // Remise en état
  await db.exec(`
    delete from public.ainterexpo_journal where ligne in (select code from public.ainterexpo_articles where code like 'opt_%' or code in ('${a1.code}', '${a2.code}'));
    delete from public.ainterexpo_articles where code like 'opt_%' or code in ('${a1.code}', '${a2.code}');
    delete from public.acces where email in ('opt-site@test.fr', 'opt-lit@test.fr');
    delete from public.membres where email in ('opt-site@test.fr', 'opt-lit@test.fr');
  `);
}
