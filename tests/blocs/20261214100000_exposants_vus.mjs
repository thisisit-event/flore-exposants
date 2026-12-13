// Nouveautés : chacun ne voit et n'écrit que ses propres « vu le », jamais un exposant ni anon.
export default async function ({ q, vrai, comme, erreur, A }) {
  console.log('\nNouveautés exposants : vu par moi (20261214100000)');
  await comme('admin@test.fr', () => q(`insert into public.exposants_vus (email, exposant_id) values ('autre@pirate.fr', $1)`, [A.id]));
  const l = await q(`select email from public.exposants_vus where exposant_id = $1`, [A.id]);
  vrai(l.length === 1 && l[0].email === 'admin@test.fr', 'l\'e-mail enregistré est celui de la session, pas celui envoyé');
  await comme('admin@test.fr', () => q(`insert into public.exposants_vus (exposant_id) values ($1) on conflict (email, exposant_id) do update set vu_le = now()`, [A.id]));
  vrai((await q(`select count(*)::int n from public.exposants_vus where exposant_id = $1`, [A.id]))[0].n === 1, 'revoir la fiche met à jour la même ligne');
  const vusComite = await comme('comite@test.fr', () => q(`select * from public.exposants_vus`));
  vrai(vusComite.length === 0, 'un autre membre ne voit pas les « vu » de l\'admin');
  vrai((await erreur('a@test.fr', () => q(`insert into public.exposants_vus (exposant_id) values ($1)`, [A.id]))) !== null, 'un exposant ne peut rien écrire');
  vrai((await comme('a@test.fr', () => q(`select * from public.exposants_vus`))).length === 0, 'un exposant ne lit rien');
  await q(`delete from public.exposants_vus`);
}
