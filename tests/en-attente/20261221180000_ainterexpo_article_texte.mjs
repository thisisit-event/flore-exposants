// Espace Ainterexpo : le site corrige le nom et la description d'une option (migration 20261221180000_ainterexpo_article_texte).
// Comptes et données fictifs ; base remise en l'état.
export default async function ({ db, q, comme, erreur, vrai }) {
  console.log('\nEspace Ainterexpo : nom et description corrigés par le site (20261221180000)');
  const SITE = 'tx-site@test.fr', LIT = 'tx-lit@test.fr';
  await db.exec(`
    insert into public.membres (email, nom, fonction) values ('${SITE}', 'Site écriture', 'Exploitation du site'), ('${LIT}', 'Site lecture', 'Exploitation du site');
    insert into public.acces (email, rubrique, niveau) values ('${SITE}', 'ainterexpo', 'ecriture'), ('${LIT}', 'ainterexpo', 'lecture');
    insert into public.ainterexpo_articles (code, categorie, libelle, description, unite, cout_ht, statut, option_code)
      values ('tx_coffret', 'electricite', 'Coffret 32 A', 'Notre texte', 'forfait', 120, 'confirme', 'eau_froide');
  `);
  const TEXTE = `select (public.ainterexpo_article_texte($1, $2, $3)).*`;
  const art = async () => (await q(`select libelle, description, cout_ht, statut, option_code, maj_par from public.ainterexpo_articles where code = 'tx_coffret'`))[0];

  // 1. Le site corrige le nom et la description
  const r = (await comme(SITE, () => q(TEXTE, ['tx_coffret', '  Coffret 32 A triphasé  ', ' Avec neutre et terre. '])))[0];
  vrai(r.libelle === 'Coffret 32 A triphasé' && r.description === 'Avec neutre et terre.', 'site : nom et description corrigés (espaces retirés)');
  let a = await art();
  vrai(Number(a.cout_ht) === 120 && a.statut === 'confirme' && a.option_code === 'eau_froide', 'prix, statut et option exposant liée inchangés');
  vrai(a.maj_par === SITE, 'marqué modifié par le site (pour le « Vu » de l\'admin)');
  const j = await q(`select champ, avant, apres, par from public.ainterexpo_journal where ligne = 'tx_coffret' and champ in ('libelle', 'description') order by champ`);
  vrai(j.length === 2 && j.every(x => x.par === SITE) && j.find(x => x.champ === 'libelle').avant === 'Coffret 32 A', 'journal : une ligne par champ, avant et après, signée par le site');

  // 2. Description vidée : null
  await comme(SITE, () => q(TEXTE, ['tx_coffret', 'Coffret 32 A triphasé', '   ']));
  vrai((await art()).description === null, 'description vide : effacée');

  // 3. Refus
  vrai(!!(await erreur(SITE, () => q(TEXTE, ['tx_coffret', '   ', 'x']))), 'nom vide refusé');
  vrai(!!(await erreur(SITE, () => q(TEXTE, ['tx_coffret', 'x'.repeat(201), null]))), 'nom de plus de 200 caractères refusé');
  vrai(!!(await erreur(SITE, () => q(TEXTE, ['tx_coffret', 'Coffret', 'x'.repeat(2001)]))), 'description de plus de 2 000 caractères refusée');
  vrai(!!(await erreur(SITE, () => q(TEXTE, ['tx_inconnu', 'Coffret', null]))), 'option inconnue refusée');
  vrai(!!(await erreur(SITE, () => q(TEXTE, ['', null, null]))), 'appel vide (détection de la fonction par l\'écran) : refusé sans rien écrire');
  vrai(!!(await erreur(LIT, () => q(TEXTE, ['tx_coffret', 'Pirate', null]))), 'lecture seule de la rubrique : refusé');
  vrai(!!(await erreur('equipe@test.fr', () => q(TEXTE, ['tx_coffret', 'Pirate', null]))), 'membre sans la rubrique ainterexpo : refusé');
  vrai(!!(await erreur(null, () => q(TEXTE, ['tx_coffret', 'Pirate', null]))), 'anon : refusé');
  vrai((await art()).libelle === 'Coffret 32 A triphasé', 'après les refus : le nom n\'a pas bougé');
  vrai((await comme(SITE, () => db.query(`update public.ainterexpo_articles set libelle = 'Direct' where code = 'tx_coffret'`))).affectedRows === 0, 'le site ne modifie toujours pas la table en direct');

  // Remise en l'état
  await db.exec(`
    delete from public.ainterexpo_articles where code = 'tx_coffret';
    delete from public.ainterexpo_journal where ligne = 'tx_coffret';
    delete from public.acces where email in ('${SITE}', '${LIT}');
    delete from public.membres where email in ('${SITE}', '${LIT}');
  `);
}
