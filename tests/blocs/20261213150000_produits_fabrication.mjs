// Mes produits (20261213150000) : lieu de fabrication et conservation de chaque produit
export default async function ({ q, comme, vrai, A }) {
  console.log('\nMes produits : fabrication et conservation (20261213150000)');
  const enreg = (prods) => comme('a@test.fr', () => q(`select public.espace_enregistrer('produits', $1)`, [JSON.stringify({ produits: prods })]));
  await enreg([{ nom: 'Pizza part', sans_gluten: true, sans_lactose: true, fabrication: 'sur_place', conservation: 'frais', format_mini: true, prix_public: 3.5 },
               { nom: 'Biscuits', sans_gluten: true, fabrication: 'atelier', conservation: 'ambiant' },
               { nom: 'Glace', sans_gluten: true, fabrication: 'pirate', conservation: 'tiede' }]);
  let l = await q(`select nom, fabrication, conservation, frais, format_mini, prix_public from public.produits where exposant_id = $1 order by ordre`, [A.id]);
  vrai(l[0].fabrication === 'sur_place' && l[0].conservation === 'frais' && l[0].frais === true, 'fabriqué sur place, gardé au frais : « frais » suit');
  vrai(l[1].fabrication === 'atelier' && l[1].conservation === 'ambiant' && l[1].frais === false, 'fabriqué à l\'atelier, à température ambiante');
  vrai(l[2].fabrication === null && l[2].conservation === null, 'valeurs inconnues ignorées, sans bloquer l\'enregistrement');
  vrai(l[0].format_mini === true && Number(l[0].prix_public) === 3.5, 'format mini et prix public toujours enregistrés');
  // Mise à jour d'un produit existant
  const id = (await q(`select id from public.produits where exposant_id = $1 and nom = 'Biscuits'`, [A.id]))[0].id;
  await enreg([{ id, nom: 'Biscuits', sans_gluten: true, fabrication: 'laboratoire', conservation: 'surgele' }]);
  l = await q(`select fabrication, conservation, frais from public.produits where id = $1`, [id]);
  vrai(l[0].fabrication === 'laboratoire' && l[0].conservation === 'surgele' && l[0].frais === true, 'mise à jour : laboratoire, surgelé (frais vrai)');
  let refus = false; try { await q(`update public.produits set conservation = 'tiede' where id = $1`, [id]); } catch (e) { refus = true; }
  vrai(refus, 'la base refuse une conservation inconnue');
  await enreg([]);
}
