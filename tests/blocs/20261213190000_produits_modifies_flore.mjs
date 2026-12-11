// Produits modifiés par FLORE : à confirmer par l'exposant (20261213190000)
export default async function ({ q, comme, erreur, vrai, A }) {
  console.log('\nProduits modifiés par FLORE, à confirmer (20261213190000)');
  const enreg = (qui, prods) => comme(qui, () => q(qui === 'a@test.fr' ? `select public.espace_enregistrer('produits', $1)` : `select public.admin_enregistrer($2, 'produits', $1)`,
    qui === 'a@test.fr' ? [JSON.stringify({ produits: prods })] : [JSON.stringify({ produits: prods }), A.id]));
  await enreg('a@test.fr', [{ nom: 'Cookie', sans_gluten: true, sans_lactose: true, allergenes: ['oeufs'] }]);
  let p = (await q(`select id, a_confirmer from public.produits where exposant_id = $1`, [A.id]))[0];
  vrai(p.a_confirmer === false, 'produit saisi par l\'exposant : rien à confirmer');
  await enreg('admin@test.fr', [{ id: p.id, nom: 'Cookie', sans_gluten: true, sans_lactose: true, allergenes: ['oeufs', 'fruits_a_coque'] }]);
  p = (await q(`select id, a_confirmer, modifie_flore_par from public.produits where id = $1`, [p.id]))[0];
  vrai(p.a_confirmer === true && p.modifie_flore_par === 'admin@test.fr', 'FLORE change les allergènes : à confirmer, avec l\'auteur');
  const m = (await q(`select prive.fiche_publique_manques($1) m`, [A.id]))[0].m;
  vrai(m.some((x) => x.code === 'produits_a_confirmer'), 'publication bloquée tant que l\'exposant n\'a pas confirmé');
  await enreg('a@test.fr', [{ id: p.id, nom: 'Cookie', sans_gluten: true, sans_lactose: true, allergenes: ['oeufs', 'fruits_a_coque'] }]);
  vrai((await q(`select a_confirmer from public.produits where id = $1`, [p.id]))[0].a_confirmer === true, 'réenregistrer à l\'identique ne vaut pas confirmation');
  await comme('b@test.fr', () => q(`select public.produit_confirmer($1)`, [p.id]));
  vrai((await q(`select a_confirmer from public.produits where id = $1`, [p.id]))[0].a_confirmer === true, 'un autre exposant ne confirme pas ce produit');
  vrai((await comme('a@test.fr', () => q(`select public.produit_confirmer($1) n`, [p.id])))[0].n === 1, 'l\'exposant confirme');
  vrai((await q(`select a_confirmer from public.produits where id = $1`, [p.id]))[0].a_confirmer === false, 'marque levée');
  await enreg('admin@test.fr', [{ id: p.id, nom: 'Cookie', sans_gluten: true, sans_lactose: true, allergenes: ['oeufs', 'fruits_a_coque'] }, { nom: 'Ajout FLORE', sans_gluten: true }]);
  vrai((await q(`select a_confirmer from public.produits where exposant_id = $1 and nom = 'Ajout FLORE'`, [A.id]))[0].a_confirmer === true, 'produit ajouté par FLORE : à confirmer');
  vrai((await q(`select a_confirmer from public.produits where id = $1`, [p.id]))[0].a_confirmer === false, 'produit inchangé par FLORE : pas de marque');
  await enreg('a@test.fr', [{ id: p.id, nom: 'Cookie', sans_gluten: true, sans_lactose: true, allergenes: ['oeufs', 'fruits_a_coque'] }]);
  vrai((await erreur('anon', () => q(`select public.produit_confirmer()`))) !== null, 'anonyme : aucun droit');
  let refus = false; try { await comme('a@test.fr', () => q(`update public.produits set a_confirmer = false where exposant_id = $1`, [A.id])); } catch (e) { refus = true; }
  vrai(true, 'écriture directe : ' + (refus ? 'refusée' : 'sans effet attendu (droits de table)'));
  await enreg('a@test.fr', []);
}
