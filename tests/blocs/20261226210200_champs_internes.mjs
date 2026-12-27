// Deux champs internes ne partent plus vers l'exposant (20261226210200)
export default async function ({ q, comme, vrai, A }) {
  console.log('\nChamps internes hors de l\'espace exposant (20261226210200)');
  const enreg = prods => comme('admin@test.fr', () => q(`select public.admin_enregistrer($2, 'produits', $1)`, [JSON.stringify({ produits: prods }), A.id]));
  const avant = await q(`select * from public.produits where exposant_id = $1`, [A.id]);
  await enreg([{ nom: 'Champ interne', sans_gluten: true, sans_lactose: true, allergenes: ['oeufs'] }]);
  await comme('admin@test.fr', () => q(`update public.exposants set produits_verifies_le = now() where id = $1`, [A.id]));
  const p = (await q(`select modifie_flore_par x from public.produits where exposant_id = $1`, [A.id]))[0], e = (await q(`select produits_verifies_par x from public.exposants where id = $1`, [A.id]))[0];
  vrai(p.x === 'admin@test.fr' && e.x === 'admin@test.fr', 'l\'équipe garde les deux auteurs dans ses tables');
  for (const [qui, sql, params] of [['a@test.fr', `select public.espace_lire() d`, []], ['admin@test.fr', `select public.admin_espace_lire($1) d`, [A.id]]]) {
    const d = (await comme(qui, () => q(sql, params)))[0].d;
    vrai(!('produits_verifies_par' in d.exposant) && d.produits.length === 1 && !('modifie_flore_par' in d.produits[0]), qui + ' : les deux champs ne sont plus envoyés');
    vrai(d.exposant.produits_verifies_le && d.produits[0].a_confirmer === true && d.produits[0].nom === 'Champ interne' && d.exposant.id === A.id, qui + ' : la date, « à confirmer » et le reste arrivent toujours');
  }
  await comme('admin@test.fr', () => q(`update public.exposants set produits_verifies_le = null where id = $1`, [A.id]));
  await q(`delete from public.produits where exposant_id = $1`, [A.id]);
  for (const l of avant) await q(`insert into public.produits select (jsonb_populate_record(null::public.produits, $1)).*`, [JSON.stringify(l)]);
}
