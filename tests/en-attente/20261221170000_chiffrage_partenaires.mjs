// Chiffrage des espaces et activations partenaires (20261221170000)
// Partenaire, comptes, prix et lignes fictifs ; base remise en l'état.
export default async function ({ q, comme, erreur, vrai }) {
  const ADMIN = 'admin@test.fr';   // admin complet (créé par base.mjs)
  console.log('\nChiffrage des partenaires (20261221170000)');
  // Migration rangée dans supabase/en-attente tant que Morgan ne l'a pas validée : sans elle, rien à tester ici
  if (!(await q(`select 1 from information_schema.tables where table_schema = 'public' and table_name = 'chiffrages'`)).length) {
    console.log('  (en attente : migration pas encore dans supabase/migrations)'); return;
  }
  const L = 'ch-lec@test.fr', E = 'ch-ecr@test.fr', C = 'ch-cible@test.fr', X = 'ch-autre@test.fr', M = 'ch-marque@test.fr';
  await q(`insert into public.membres (email, nom) values ($1, 'Lecture'), ($2, 'Écriture'), ($3, 'Cible seule'), ($4, 'Autre rubrique')`, [L, E, C, X]);
  await q(`insert into public.acces (email, rubrique, niveau, cible) values ($1, 'partenaires', 'lecture', null), ($2, 'partenaires', 'ecriture', null),
           ($3, 'partenaires', 'ecriture', 'marque-essai'), ($4, 'presse', 'ecriture', null)`, [L, E, C, X]);
  const [p] = await q(`insert into public.partenaires (slug, nom, statut, emails_acces, acces_ouvert) values ('marque-essai', 'Marque essai', 'negociation', array[$1], true) returning id`, [M]);
  await q(`insert into public.ainterexpo_articles (code, categorie, libelle, unite, cout_ht, statut) values ('essai_moquette', 'sol_lumiere', 'Moquette essai', 'm2', 8, 'a_confirmer')`);

  // Catalogue : un prix public, un prix relié à Ainterexpo
  const echoue = async (sql, params) => { try { await q(sql, params); return false; } catch (e) { return true; } };
  vrai(await echoue(`insert into public.chiffrage_prix (code, poste, libelle, unite, lien) values ('essai_lien', 'plv', 'Lien en clair', 'piece', 'http://exemple.test')`), 'lien en http refusé (https seulement)');
  vrai(await echoue(`insert into public.chiffrage_prix (code, poste, libelle, unite, nature) values ('essai_nature', 'plv', 'Nature', 'piece', 'devine')`), 'nature de prix inconnue refusée');
  vrai(await echoue(`insert into public.chiffrage_prix (code, poste, libelle, unite) values ('Pas Bon', 'plv', 'Code', 'piece')`), 'code mal formé refusé');
  const [px1] = await comme(E, () => q(`insert into public.chiffrage_prix (code, poste, libelle, unite, prix_ht, fournisseur, source, lien, date_prix, nature, achat)
    values ('essai_rollup', 'plv', 'Roll-up essai', 'piece', 53, 'Imprimeur essai', 'Prix public en ligne', 'https://exemple.test/rollup', '2026-12-21', 'public', true) returning id, maj_par`));
  vrai(px1.maj_par === E, 'catalogue : auteur noté (' + px1.maj_par + ')');
  const [px2] = await q(`insert into public.chiffrage_prix (code, poste, libelle, unite, prix_ht, nature, ainterexpo_code) values ('essai_moq', 'sol', 'Moquette', 'm2', 7, 'estime', 'essai_moquette') returning id`);
  vrai(!!(await erreur(L, () => q(`insert into public.chiffrage_prix (code, poste, libelle, unite) values ('essai_l', 'plv', 'Lecture', 'piece')`))), 'lecture seule : pas d\'ajout au catalogue');

  // Chiffrage et lignes
  const [ch] = await comme(E, () => q(`insert into public.chiffrages (partenaire_id, titre, espace, coef_defaut) values ($1, 'Espace essai', '{"zone":"z1","surface_m2":100}', 1.25) returning id`, [p.id]));
  vrai(await echoue(`update public.chiffrages set coef_defaut = 0.5 where id = $1`, [ch.id]), 'coefficient par défaut sous 1 refusé');
  vrai(await echoue(`update public.chiffrages set statut = 'signe' where id = $1`, [ch.id]), 'statut inconnu refusé');
  await comme(E, () => q(`insert into public.chiffrage_lignes (chiffrage_id, ordre, poste, designation, quantite, unite, regle, prix_id, cout_unitaire_ht, nature) values
      ($1, 1, 'sol', 'Moquette', 100, 'm2', 'surface', $2, 7, 'estime'),
      ($1, 2, 'plv', 'Roll-up', 2, 'piece', 'fixe', $3, 50, 'public'),
      ($1, 3, 'main_oeuvre', 'Régie', 1, 'jour', 'fixe', null, 400, 'devis'),
      ($1, 4, 'decor', 'Option sol imprimé', 10, 'm2', 'surface_de:Parvis', null, 24, 'public')`, [ch.id, px2.id, px1.id]));
  await q(`update public.chiffrage_lignes set coef = 1, fige = true where chiffrage_id = $1 and ordre = 3`, [ch.id]);
  await q(`update public.chiffrage_lignes set optionnel = true, prix_unitaire_ht = 30 where chiffrage_id = $1 and ordre = 4`, [ch.id]);
  vrai(await echoue(`update public.chiffrage_lignes set quantite = -1 where chiffrage_id = $1 and ordre = 1`, [ch.id]), 'quantité négative refusée');
  vrai(await echoue(`update public.chiffrage_lignes set regle = 'n''importe quoi' where chiffrage_id = $1 and ordre = 1`, [ch.id]), 'règle de quantité inconnue refusée');
  vrai(!(await echoue(`update public.chiffrage_lignes set regle = 'pourcent:5' where chiffrage_id = $1 and ordre = 3`, [ch.id])), 'règle pourcent:5 acceptée');
  await q(`update public.chiffrage_lignes set regle = 'fixe' where chiffrage_id = $1 and ordre = 3`, [ch.id]);

  // Totaux : base = 100×7 + 2×50 + 400 = 1 200 ; prix = 100×8,75 + 2×62,50 + 400 = 1 400 ; option 10×24 = 240 → 300
  let [t] = await comme(L, () => q(`select * from public.chiffrage_totaux where chiffrage_id = $1`, [ch.id]));
  vrai(Number(t.cout_base_ht) === 1200 && Number(t.prix_base_ht) === 1400, 'totaux : base 1 200 de coût, 1 400 proposés (' + t.cout_base_ht + ' / ' + t.prix_base_ht + ')');
  vrai(Number(t.cout_options_ht) === 240 && Number(t.prix_options_ht) === 300, 'totaux : option retenue 240 de coût, 300 proposés');
  vrai(Number(t.cout_ht) === 1440 && Number(t.prix_ht) === 1700 && Number(t.marge_ht) === 260, 'totaux : 1 440 de coût, 1 700 proposés, 260 de marge');
  vrai(Number(t.cout_estime_ht) === 700, 'totaux : 700 de coût encore estimé (la moquette)');
  await q(`update public.chiffrage_lignes set inclus = false where chiffrage_id = $1 and ordre = 4`, [ch.id]);
  [t] = await q(`select * from public.chiffrage_totaux where chiffrage_id = $1`, [ch.id]);
  vrai(Number(t.cout_ht) === 1200 && Number(t.prix_ht) === 1400 && Number(t.cout_options_ht) === 0, 'option écartée : hors du total');

  // Lecture : partenaires sans cible seulement
  vrai((await comme(L, () => q(`select id from public.chiffrage_lignes where chiffrage_id = $1`, [ch.id]))).length === 4, 'partenaires en lecture : lit les lignes');
  vrai((await comme(C, () => q(`select id from public.chiffrages`))).length === 0, 'accès limité à un partenaire (cible) : ne voit aucun chiffrage');
  vrai((await comme(C, () => q(`select id from public.chiffrage_lignes`))).length === 0, 'accès limité à un partenaire (cible) : ne voit aucune ligne');
  vrai((await comme(C, () => q(`select id from public.chiffrage_prix`))).length === 0, 'accès limité à un partenaire (cible) : ne voit pas le catalogue');
  vrai((await comme(C, () => q(`select chiffrage_id from public.chiffrage_totaux`))).length === 0, 'accès limité à un partenaire (cible) : ne voit aucun total');
  vrai((await comme(X, () => q(`select id from public.chiffrages`))).length === 0, 'autre rubrique : ne voit rien');
  vrai((await comme(M, () => q(`select id from public.chiffrages`))).length === 0, 'la marque (adresse de son espace) ne voit aucun chiffrage');
  vrai((await comme(M, () => q(`select chiffrage_id from public.chiffrage_totaux`))).length === 0, 'la marque ne voit aucun total');
  vrai(!!(await erreur(null, () => q(`select id from public.chiffrages`))), 'anon : chiffrages fermés');
  vrai(!!(await erreur(null, () => q(`select chiffrage_id from public.chiffrage_totaux`))), 'anon : totaux fermés');
  vrai(!!(await erreur(null, () => q(`select id from public.chiffrage_prix`))), 'anon : catalogue fermé');

  // Écriture
  vrai((await comme(L, () => q(`update public.chiffrage_lignes set quantite = 1 where chiffrage_id = $1 returning id`, [ch.id]))).length === 0, 'lecture seule : ne modifie pas les lignes');
  vrai((await comme(C, () => q(`update public.chiffrages set titre = 'Pirate' where id = $1 returning id`, [ch.id]))).length === 0, 'cible seule : ne modifie pas le chiffrage');
  vrai(!!(await erreur(C, () => q(`insert into public.chiffrages (partenaire_id, titre) values ($1, 'Pirate')`, [p.id]))), 'cible seule : n\'ajoute pas de chiffrage');
  vrai((await comme(E, () => q(`delete from public.chiffrages where id = $1 returning id`, [ch.id]))).length === 0, 'écriture : ne supprime pas un chiffrage (admin complet seul)');

  // Actualiser : la moquette reprend le coût Ainterexpo (8, à confirmer), le roll-up reprend 53, la régie figée ne bouge pas
  vrai(!!(await erreur(L, () => q(`select public.chiffrage_actualiser($1)`, [ch.id]))), 'lecture seule : n\'actualise pas');
  vrai(!!(await erreur(C, () => q(`select public.chiffrage_actualiser($1)`, [ch.id]))), 'cible seule : n\'actualise pas');
  vrai(!!(await erreur(null, () => q(`select public.chiffrage_actualiser($1)`, [ch.id]))), 'anon : n\'actualise pas');
  const [{ n }] = await comme(E, () => q(`select public.chiffrage_actualiser($1) n`, [ch.id]));
  vrai(n === 2, 'actualiser : 2 lignes changées (' + n + ')');
  const lignes = await q(`select ordre, cout_unitaire_ht, nature, source, lien from public.chiffrage_lignes where chiffrage_id = $1 order by ordre`, [ch.id]);
  vrai(Number(lignes[0].cout_unitaire_ht) === 8 && lignes[0].nature === 'estime' && /Ainterexpo/.test(lignes[0].source), 'actualiser : moquette au coût Ainterexpo, encore à confirmer');
  vrai(Number(lignes[1].cout_unitaire_ht) === 53 && lignes[1].lien === 'https://exemple.test/rollup', 'actualiser : roll-up au prix du catalogue, avec son lien');
  vrai(Number(lignes[2].cout_unitaire_ht) === 400, 'actualiser : la ligne figée garde son coût');
  await q(`update public.ainterexpo_articles set statut = 'confirme' where code = 'essai_moquette'`);
  await comme(E, () => q(`select public.chiffrage_actualiser($1)`, [ch.id]));
  vrai((await q(`select nature from public.chiffrage_lignes where chiffrage_id = $1 and ordre = 1`, [ch.id]))[0].nature === 'grille', 'option confirmée par le site : la ligne passe en grille');
  vrai(!!(await erreur(E, () => q(`select public.chiffrage_actualiser(gen_random_uuid())`))), 'actualiser un chiffrage inconnu : refusé');

  // Dupliquer : même partenaire → version 2 ; lecture seule refusée
  const [{ id: copie }] = await comme(E, () => q(`select public.chiffrage_dupliquer($1) id`, [ch.id]));
  const [cp] = await q(`select version, statut, (select count(*)::int from public.chiffrage_lignes where chiffrage_id = $1) n from public.chiffrages where id = $1`, [copie]);
  vrai(cp.version === 2 && cp.statut === 'brouillon' && cp.n === 4, 'dupliquer : version 2 en brouillon, 4 lignes');
  vrai(!!(await erreur(L, () => q(`select public.chiffrage_dupliquer($1)`, [ch.id]))), 'lecture seule : ne duplique pas');

  // Validation : l'admin complet seul ; la base note qui et quand ; un chiffrage validé est gelé
  vrai(!!(await erreur(E, () => q(`update public.chiffrages set statut = 'valide' where id = $1`, [ch.id]))), 'écriture : ne valide pas (admin complet seul)');
  vrai(!!(await erreur(E, () => q(`insert into public.chiffrages (partenaire_id, titre, statut) values ($1, 'Déjà validé', 'valide')`, [p.id]))), 'écriture : ne crée pas un chiffrage déjà validé');
  await comme(E, () => q(`update public.chiffrages set statut = 'a_valider', valide_par = 'faux@test.fr', valide_le = now() where id = $1`, [ch.id]));
  let [v] = await q(`select statut, valide_par, valide_le from public.chiffrages where id = $1`, [ch.id]);
  vrai(v.statut === 'a_valider' && v.valide_par === null && v.valide_le === null, 'à valider : aucune validation inventée');
  await comme(ADMIN, () => q(`update public.chiffrages set statut = 'valide', valide_par = 'faux@test.fr' where id = $1`, [ch.id]));
  [v] = await q(`select statut, valide_par, valide_le from public.chiffrages where id = $1`, [ch.id]);
  vrai(v.statut === 'valide' && v.valide_par === ADMIN && v.valide_le !== null, 'admin complet : valide, la base note qui (' + v.valide_par + ') et quand');
  vrai(!!(await erreur(E, () => q(`update public.chiffrage_lignes set quantite = 1 where chiffrage_id = $1 and ordre = 1`, [ch.id]))), 'chiffrage validé : lignes gelées');
  vrai(!!(await erreur(ADMIN, () => q(`update public.chiffrage_lignes set quantite = 1 where chiffrage_id = $1 and ordre = 1`, [ch.id]))), 'chiffrage validé : lignes gelées, même pour l\'admin complet');
  vrai(!!(await erreur(E, () => q(`insert into public.chiffrage_lignes (chiffrage_id, poste, designation, unite, cout_unitaire_ht) values ($1, 'divers', 'Ajout tardif', 'forfait', 10)`, [ch.id]))), 'chiffrage validé : pas de ligne ajoutée');
  vrai(!!(await erreur(E, () => q(`delete from public.chiffrage_lignes where chiffrage_id = $1`, [ch.id]))), 'chiffrage validé : pas de ligne supprimée');
  vrai(!!(await erreur(E, () => q(`update public.chiffrages set coef_defaut = 2 where id = $1`, [ch.id]))), 'chiffrage validé : coefficient gelé');
  vrai(!(await erreur(E, () => q(`update public.chiffrages set notes = 'Relance prévue' where id = $1`, [ch.id]))), 'chiffrage validé : notes internes modifiables');
  vrai(!!(await erreur(E, () => q(`select public.chiffrage_actualiser($1)`, [ch.id]))), 'chiffrage validé : pas d\'actualisation des prix');
  vrai(!!(await erreur(E, () => q(`update public.chiffrages set statut = 'envoye' where id = $1`, [ch.id]))), 'écriture : ne note pas envoyé');
  await comme(ADMIN, () => q(`update public.chiffrages set statut = 'envoye' where id = $1`, [ch.id]));
  [v] = await q(`select statut, valide_par from public.chiffrages where id = $1`, [ch.id]);
  vrai(v.statut === 'envoye' && v.valide_par === ADMIN, 'admin complet : noté envoyé, la validation reste');
  const [{ id: copie3 }] = await comme(E, () => q(`select public.chiffrage_dupliquer($1) id`, [ch.id]));
  vrai((await q(`select statut, valide_par from public.chiffrages where id = $1`, [copie3]))[0].statut === 'brouillon', 'dupliquer un chiffrage envoyé : nouvelle version en brouillon, modifiable');
  vrai(!(await erreur(E, () => q(`update public.chiffrage_lignes set quantite = 3 where chiffrage_id = $1 and ordre = 2`, [copie3]))), 'nouvelle version : lignes modifiables');
  await comme(E, () => q(`update public.chiffrages set statut = 'brouillon' where id = $1`, [ch.id]));
  [v] = await q(`select statut, valide_par, valide_le from public.chiffrages where id = $1`, [ch.id]);
  vrai(v.statut === 'brouillon' && v.valide_par === null && v.valide_le === null, 'repassé en brouillon : la validation tombe');
  vrai(!(await erreur(E, () => q(`update public.chiffrage_lignes set quantite = 99 where chiffrage_id = $1 and ordre = 1`, [ch.id]))), 'brouillon : lignes de nouveau modifiables');
  await comme(ADMIN, () => q(`update public.chiffrages set statut = 'valide' where id = $1`, [ch.id]));

  // Suppression par l'admin complet (même validé) ; les lignes partent avec
  await comme(ADMIN, () => q(`delete from public.chiffrages where id = any($1)`, [[ch.id, copie, copie3]]));
  vrai((await q(`select count(*)::int n from public.chiffrage_lignes where chiffrage_id = any($1)`, [[ch.id, copie, copie3]]))[0].n === 0, 'admin complet : supprime, les lignes partent avec');
  vrai((await q(`select count(*)::int n from public.journal where section = 'chiffrage_lignes'`))[0].n > 0, 'journal : les changements de lignes sont notés');

  await q(`delete from public.chiffrage_prix where code like 'essai_%'`);
  await q(`delete from public.ainterexpo_articles where code = 'essai_moquette'`);
  await q(`delete from public.partenaires where slug = 'marque-essai'`);
  await q(`delete from public.acces where email = any($1)`, [[L, E, C, X]]);
  await q(`delete from public.membres where email = any($1)`, [[L, E, C, X]]);
}
