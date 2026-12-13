// Code promo : choisi dans le QG, invisible pour l'exposant tant qu'il n'est pas créé dans Weezevent.
export default async function ({ q, vrai, comme, erreur }) {
  console.log('\nCode promo créé dans Weezevent (20261214120000)');
  const id = (await q(`select id from public.exposants where 'a@test.fr' = any(emails_acces) limit 1`))[0].id;
  const lu = async () => (await comme('a@test.fr', () => q(`select public.espace_lire() f`)))[0].f.exposant;
  const cree = async () => (await q(`select code_promo_cree_le c from public.exposants where id = $1`, [id]))[0].c;
  await comme('equipe@test.fr', () => q(`update public.exposants set code_promo = 'WZ-TEST10', code_promo_note = '10 %' where id = $1`, [id]));
  vrai(await cree() === null, 'nouveau code : pas encore créé dans Weezevent');
  let e = await lu();
  vrai(!('code_promo' in e) && !('code_promo_note' in e), 'l\'exposant ne voit pas un code pas encore créé');
  await comme('equipe@test.fr', () => q(`update public.exposants set code_promo_cree_le = now() where id = $1`, [id]));
  e = await lu();
  vrai(e.code_promo === 'WZ-TEST10' && e.code_promo_note === '10 %', 'créé dans Weezevent : l\'exposant le voit');
  await comme('equipe@test.fr', () => q(`update public.exposants set code_promo = 'WZ-TEST20' where id = $1`, [id]));
  vrai(await cree() === null, 'code changé : à recréer dans Weezevent');
  await comme('equipe@test.fr', () => q(`update public.exposants set code_promo = 'WZ-TEST30', code_promo_cree_le = now() where id = $1`, [id]));
  vrai(await cree() !== null, 'code changé et créé dans le même geste : la date reste');
  vrai((await comme('comite@test.fr', () => q(`update public.exposants set code_promo_cree_le = null where id = $1 returning id`, [id]))).length === 0 && await cree() !== null, 'le comité en lecture seule ne touche pas à la case');
  await comme('equipe@test.fr', () => q(`update public.exposants set code_promo = null where id = $1`, [id]));
  vrai(await cree() === null, 'plus de code : plus de date');
}
