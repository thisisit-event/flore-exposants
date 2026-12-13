// Adresse publique : fixée à la première mise en ligne, tirée du nom, unique, puis définitive.
export default async function ({ q, vrai, comme, erreur }) {
  console.log('\nAdresse publique définitive (20261214110000)');
  const cree = async (slug, nom, ville) => (await q(`insert into public.exposants (slug, nom_affiche, ville) values ($1, $2, $3) returning id`, [slug, nom, ville]))[0].id;
  const u1 = await cree('url-t1', 'La Fournée des Sans', 'Lyon');
  const u2 = await cree('url-t2', 'La Fournée des Sans', 'Mâcon');
  const u3 = await cree('url-t3', 'La Fournée des Sans', 'Mâcon');
  const url = async (id) => (await q(`select url_publique from public.exposants where id = $1`, [id]))[0].url_publique;
  vrai(await url(u1) === null, 'pas d\'adresse avant la mise en ligne');
  await q(`update public.exposants set fiche_site_active = true where id = $1`, [u1]);
  vrai(await url(u1) === 'la-fournee-des-sans', 'adresse tirée du nom, sans accents : la-fournee-des-sans');
  await q(`update public.exposants set fiche_site_active = true where id = $1`, [u2]);
  vrai(await url(u2) === 'la-fournee-des-sans-macon', 'doublon : la ville est ajoutée');
  await q(`update public.exposants set fiche_site_active = true where id = $1`, [u3]);
  vrai(await url(u3) === 'la-fournee-des-sans-2', 'doublon encore : un numéro');
  await q(`update public.exposants set nom_affiche = 'Autre nom', fiche_site_active = false where id = $1`, [u1]);
  await q(`update public.exposants set fiche_site_active = true where id = $1`, [u1]);
  vrai(await url(u1) === 'la-fournee-des-sans', 'changer de nom ou republier ne change pas l\'adresse');
  vrai((await erreur('comite@test.fr', () => q(`update public.exposants set url_publique = 'pirate' where id = $1`, [u1]))) !== null || await url(u1) === 'la-fournee-des-sans', 'personne d\'autre qu\'un admin complet ne la change');
  await comme('admin@test.fr', () => q(`update public.exposants set url_publique = 'nouvelle-adresse' where id = $1`, [u1]));
  vrai(await url(u1) === 'nouvelle-adresse', 'un admin complet peut la changer exprès');
  const t = await cree('url-t4', 'Fiche de test', 'Lyon');
  await q(`update public.exposants set fiche_test = true, fiche_site_active = true where id = $1`, [t]);
  vrai(await url(t) === null, 'une fiche de test n\'a jamais d\'adresse publique');
  await q(`delete from public.exposants where slug in ('url-t1', 'url-t2', 'url-t3', 'url-t4')`);
}
