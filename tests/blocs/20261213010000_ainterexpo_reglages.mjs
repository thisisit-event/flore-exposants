// Espace Ainterexpo (20261213010000) : marge réglable (admin complet seulement), détails sans toucher au prix,
// retrait d'une option ajoutée par le site, plan d'exploitation sans libellé de stand partenaire
export default async function ({ db, q, comme, erreur, vrai, A }) {
  console.log('\nEspace Ainterexpo : marge réglable, détails, retrait, plan sans partenaire (20261213010000)');
  await db.exec(`
    insert into public.membres (email, nom, fonction) values ('rg-site@test.fr', 'Site réglages', 'Exploitation du site');
    insert into public.acces (email, rubrique, niveau) values ('rg-site@test.fr', 'ainterexpo', 'ecriture');
    insert into public.membres (email, nom, fonction) values ('rg-lit@test.fr', 'Site lecture', 'Exploitation du site');
    insert into public.acces (email, rubrique, niveau) values ('rg-lit@test.fr', 'ainterexpo', 'lecture');
    insert into public.ainterexpo_articles (code, categorie, libelle, unite, cout_ht, statut, ce_qu_on_sait, source, option_code)
      values ('rg_evier', 'eau', 'Évier eau froide', 'forfait', 140, 'a_confirmer', 'Notre estimation', 'Grille de test', 'eau_froide'),
             ('rg_moquette', 'sol_lumiere', 'Moquette', 'm2', null, 'a_chiffrer', null, null, null);
  `);
  await db.query(`insert into public.emplacements (num, hall, type, libelle, statut, exposant_id) values
    ('RG-P1', 'B', 'partenaire', 'SECRET · partenaire majeur', 'attribue', $1),
    ('RG-E1', 'B', 'exposant', '3 × 2', 'attribue', $1)`, [A.id]);

  // 1. Réglages : une ligne, 15 % et arrondi à l'euro supérieur ; admin complet seulement
  const def = await q(`select marge_pct, arrondi from public.ainterexpo_reglages`);
  vrai(def.length === 1 && Number(def[0].marge_pct) === 15 && def[0].arrondi === 'euro_superieur', 'réglages : une ligne, 15 %, arrondi à l\'euro supérieur (pratique actuelle)');
  vrai((await comme('admin@test.fr', () => q(`select marge_pct from public.ainterexpo_reglages`))).length === 1, 'l\'admin complet lit la marge');
  vrai((await comme('rg-site@test.fr', () => q(`select marge_pct from public.ainterexpo_reglages`))).length === 0, 'le site ne lit jamais la marge');
  vrai((await comme('equipe@test.fr', () => q(`select marge_pct from public.ainterexpo_reglages`))).length === 0, 'l\'équipe exposants ne lit pas la marge');
  vrai(!!(await erreur(null, () => q(`select marge_pct from public.ainterexpo_reglages`))), 'un visiteur anonyme ne lit rien');
  const r1 = await comme('rg-site@test.fr', () => db.query(`update public.ainterexpo_reglages set marge_pct = 0`));
  vrai(r1.affectedRows === 0 && Number((await q(`select marge_pct from public.ainterexpo_reglages`))[0].marge_pct) === 15, 'le site ne change pas la marge');
  vrai(!!(await erreur('admin@test.fr', () => q(`insert into public.ainterexpo_reglages (id) values (true)`))), 'pas de seconde ligne de réglages');
  vrai(!!(await erreur('admin@test.fr', () => q(`delete from public.ainterexpo_reglages`))) || (await q(`select count(*)::int n from public.ainterexpo_reglages`))[0].n === 1, 'les réglages ne se suppriment pas');
  await comme('admin@test.fr', () => q(`update public.ainterexpo_reglages set marge_pct = 20, arrondi = 'centime'`));
  const apres = (await q(`select marge_pct, arrondi, maj_par from public.ainterexpo_reglages`))[0];
  vrai(Number(apres.marge_pct) === 20 && apres.arrondi === 'centime' && apres.maj_par === 'admin@test.fr', 'l\'admin complet règle la marge et l\'arrondi, auteur noté');
  const jm = await q(`select qui, details from public.journal where section = 'ainterexpo_reglages' order by id desc limit 1`);
  vrai(jm.length === 1 && jm[0].qui === 'admin@test.fr' && (jm[0].details.champs || []).includes('marge_pct'), 'journal commun : le changement de marge est noté');
  vrai(!!(await erreur('admin@test.fr', () => q(`update public.ainterexpo_reglages set marge_pct = 600`))), 'marge au-delà de 500 % refusée');
  vrai(!!(await erreur('admin@test.fr', () => q(`update public.ainterexpo_reglages set marge_pct = -1`))), 'marge négative refusée');
  vrai(!!(await erreur('admin@test.fr', () => q(`update public.ainterexpo_reglages set arrondi = 'dizaine'`))), 'arrondi inconnu refusé');
  vrai((await comme('rg-site@test.fr', () => q(`select count(*)::int n from public.journal where section = 'ainterexpo_reglages'`)))[0].n === 0, 'le site ne lit pas le journal de la marge');
  await db.exec(`update public.ainterexpo_reglages set marge_pct = 15, arrondi = 'euro_superieur'`);

  // 2. Détails sans toucher au prix ni au statut
  const INFOS = `select (public.ainterexpo_article_infos($1, $2, $3, $4, $5)).*`;
  let art = (await comme('rg-site@test.fr', () => q(INFOS, ['rg_evier', 3, ' 60 x 40 cm ', 'Livré monté', null])))[0];
  vrai(art.statut === 'a_confirmer' && Number(art.cout_ht) === 140 && art.unite === 'forfait', 'détails : le prix, l\'unité et le statut ne bougent pas');
  vrai(art.stock === 3 && art.dimensions === '60 x 40 cm' && art.commentaire_ainterexpo === 'Livré monté' && art.maj_par === 'rg-site@test.fr', 'détails enregistrés, auteur réel');
  vrai(art.option_code === 'eau_froide' && art.ce_qu_on_sait === 'Notre estimation' && art.source === 'Grille de test' && art.vu_par_morgan_le === null, 'détails : lien exposant, notes et « Vu » intacts');
  const jd = await q(`select champ from public.ainterexpo_journal where table_nom = 'ainterexpo_articles' and ligne = 'rg_evier' order by id`);
  vrai(['stock', 'dimensions', 'commentaire_ainterexpo'].every(c => jd.some(x => x.champ === c)) && !jd.some(x => x.champ === 'statut' || x.champ === 'cout_ht'), 'journal : les détails sont notés, ni prix ni statut');
  art = (await comme('rg-site@test.fr', () => q(INFOS, ['rg_moquette', null, null, 'Au m² posé', null])))[0];
  vrai(art.statut === 'a_chiffrer' && art.cout_ht === null, 'une option sans prix reçoit un commentaire sans être confirmée');
  let m = await erreur('rg-site@test.fr', () => q(INFOS, ['rg_evier', -1, null, null, null]));
  vrai(m && m.includes('Stock'), 'stock négatif refusé, message clair');
  m = await erreur('rg-site@test.fr', () => q(INFOS, ['rg_evier', null, 'x'.repeat(201), null, null]));
  vrai(m && m.includes('Dimensions'), 'dimensions trop longues refusées, message clair');
  vrai(!!(await erreur('rg-site@test.fr', () => q(INFOS, ['inconnu', null, null, null, null]))), 'option inconnue refusée');
  vrai((await erreur('rg-lit@test.fr', () => q(INFOS, ['rg_evier', 1, null, null, null]))) !== null, 'lecture seule : aucun détail modifié');
  vrai((await erreur('equipe@test.fr', () => q(INFOS, ['rg_evier', 1, null, null, null]))) !== null, 'un membre sans la rubrique ne modifie rien');
  vrai(!!(await erreur(null, () => q(INFOS, ['rg_evier', 1, null, null, null]))), 'un visiteur anonyme ne modifie rien');
  // Photo : seulement un fichier réellement envoyé dans le dossier de l'option
  m = await erreur('rg-site@test.fr', () => q(INFOS, ['rg_evier', 3, null, null, 'articles/rg_evier/absente.jpg']));
  vrai(m && m.includes('Photo introuvable'), 'photo non envoyée refusée');
  await comme('rg-site@test.fr', () => q(`insert into storage.objects (bucket_id, name) values ('ainterexpo', 'articles/rg_moquette/a.jpg')`));
  vrai(!!(await erreur('rg-site@test.fr', () => q(INFOS, ['rg_evier', 3, null, null, 'articles/rg_moquette/a.jpg']))), 'la photo d\'une autre option est refusée');
  await comme('rg-site@test.fr', () => q(`insert into storage.objects (bucket_id, name) values ('ainterexpo', 'articles/rg_evier/b.jpg')`));
  art = (await comme('rg-site@test.fr', () => q(INFOS, ['rg_evier', 3, '60 x 40 cm', 'Livré monté', 'articles/rg_evier/b.jpg'])))[0];
  vrai(art.photo_path === 'articles/rg_evier/b.jpg' && art.statut === 'a_confirmer', 'photo rattachée sans confirmer le prix');
  art = (await comme('rg-site@test.fr', () => q(INFOS, ['rg_evier', 3, '60 x 40 cm', 'Livré monté', null])))[0];
  vrai(art.photo_path === 'articles/rg_evier/b.jpg', 'photo inchangée quand rien n\'est envoyé');
  art = (await comme('rg-site@test.fr', () => q(INFOS, ['rg_evier', 3, '60 x 40 cm', 'Livré monté', ''])))[0];
  vrai(art.photo_path === null, 'photo retirée');
  vrai((await comme('admin@test.fr', () => q(INFOS, ['rg_evier', 3, null, 'Vu avec le site', null])))[0].commentaire_ainterexpo === 'Vu avec le site', 'l\'admin complet enregistre aussi les détails (la quantité du site reste la sienne, 20261213140000)');

  // 3. Retirer une option ajoutée par le site
  const RETIRER = `select public.ainterexpo_article_retirer($1) ok`;
  const neuf = (await comme('rg-site@test.fr', () => q(`select (public.ainterexpo_article_ajouter('personnel', 'Agent de test', 30, 'heure')).*`)))[0];
  m = await erreur('rg-lit@test.fr', () => q(RETIRER, [neuf.code]));
  vrai(m !== null, 'lecture seule : rien n\'est retiré');
  m = await erreur('rg-site@test.fr', () => q(RETIRER, ['rg_evier']));
  vrai(m && m.includes('On ne le propose pas'), 'une option de FLORE ne se retire pas (message clair)');
  await db.exec(`insert into public.ainterexpo_articles (code, categorie, libelle, unite, statut, option_code) values ('rg_lie', 'mobilier', 'Ajout relié', 'piece', 'propose_ainterexpo', 'table')`);
  m = await erreur('rg-site@test.fr', () => q(RETIRER, ['rg_lie']));
  vrai(m && m.includes('déjà proposée aux exposants'), 'une option reliée aux exposants ne se retire pas');
  vrai((await comme('rg-site@test.fr', () => q(RETIRER, [neuf.code])))[0].ok === true, 'le site retire une option qu\'il a ajoutée');
  vrai((await q(`select count(*)::int n from public.ainterexpo_articles where code = $1`, [neuf.code]))[0].n === 0, 'l\'option a disparu');
  const js = await q(`select champ, par from public.ainterexpo_journal where table_nom = 'ainterexpo_articles' and ligne = $1 and champ = '(suppression)'`, [neuf.code]);
  vrai(js.length === 1 && js[0].par === 'rg-site@test.fr', 'journal : le retrait est noté avec son auteur');
  vrai(!!(await erreur('rg-site@test.fr', () => q(RETIRER, ['inconnu']))), 'option inconnue : refus');
  vrai(!!(await erreur(null, () => q(RETIRER, ['rg_lie']))), 'un visiteur anonyme ne retire rien');

  // 4. Plan d'exploitation : ni libellé ni enseigne pour un stand partenaire
  const plan = await comme('rg-site@test.fr', () => q(`select * from public.ainterexpo_plan()`));
  const p1 = plan.find(p => p.num === 'RG-P1'), e1 = plan.find(p => p.num === 'RG-E1');
  vrai(p1 && p1.libelle === null && p1.enseigne === null && p1.type === 'partenaire' && p1.attribue === true, 'stand partenaire : ni libellé ni enseigne');
  vrai(!JSON.stringify(plan).includes('SECRET'), 'le nom d\'un partenaire n\'apparaît nulle part dans la réponse');
  const nomA = (await q(`select nom_affiche from public.exposants where id = $1`, [A.id]))[0].nom_affiche;
  // Depuis 20261221120000 (en attente) : l'enseigne d'un exposant ne sort plus pour le site
  const enseigneCachee = (await q(`select count(*)::int n from pg_proc where proname = 'ainterexpo_plan_cad'`))[0].n > 0;
  vrai(e1 && e1.libelle === '3 × 2' && e1.enseigne === (enseigneCachee ? null : nomA),
       enseigneCachee ? 'stand exposant : libellé gardé, enseigne cachée au site' : 'stand exposant : libellé et enseigne gardés');
  vrai((await comme('equipe@test.fr', () => q(`select * from public.ainterexpo_plan()`))).length === 0, 'plan toujours vide sans la rubrique');

  // 5. Le site ne lit toujours aucun prix exposant ni aucune autre table nouvelle
  vrai((await comme('rg-site@test.fr', () => q(`select code from public.options_catalogue`))).length === 0, 'le site ne voit toujours aucun prix exposant');

  // Remise en état
  await db.exec(`
    delete from public.ainterexpo_journal where ligne in ('rg_evier', 'rg_moquette', 'rg_lie', '${neuf.code}');
    delete from public.ainterexpo_articles where code in ('rg_evier', 'rg_moquette', 'rg_lie', '${neuf.code}');
    delete from storage.objects where bucket_id = 'ainterexpo' and name like 'articles/rg_%';
    delete from public.emplacements where num in ('RG-P1', 'RG-E1');
    delete from public.journal where section = 'ainterexpo_reglages';
    delete from public.acces where email in ('rg-site@test.fr', 'rg-lit@test.fr');
    delete from public.membres where email in ('rg-site@test.fr', 'rg-lit@test.fr');
  `);
}
