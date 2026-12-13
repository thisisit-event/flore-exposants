// Options masquées : plus rien au catalogue de l'espace exposant ; un choix déjà fait reste enregistrable,
// une nouvelle option masquée est refusée, et retirer une option de la liste la supprime bien.
export default async function ({ q, vrai, comme, A }) {
  console.log('\nOptions masquées en attendant Ainterexpo (20261214090000)');
  const avant = await q(`select code, actif from public.options_catalogue`);
  await q(`update public.options_catalogue set actif = false`); // état de production après la migration
  const fiche = (await comme('a@test.fr', () => q(`select public.espace_lire() f`)))[0].f;
  vrai(Array.isArray(fiche.catalogue) && fiche.catalogue.length === 0, 'l\'espace exposant ne montre plus aucune option');
  vrai(avant.length > 0, 'le catalogue existe toujours (rien n\'est supprimé)');
  const [o1, o2] = avant.filter(o => o.code === 'table' || o.code === 'chaise').map(o => o.code);
  await q(`delete from public.exposant_options where exposant_id = $1`, [A.id]);
  await q(`insert into public.exposant_options (exposant_id, option_code, quantite) values ($1, $2, 1)`, [A.id, o1]);
  const enreg = (liste) => q(`select prive.dossier_enregistrer($1, 'options', $2::jsonb, false)`, [A.id, JSON.stringify({ options: liste })]);
  await enreg([{ code: o1, quantite: 2 }]);
  vrai((await q(`select quantite from public.exposant_options where exposant_id = $1 and option_code = $2`, [A.id, o1]))[0]?.quantite === 2, 'une option déjà choisie, puis masquée, reste enregistrable');
  let msg = null; try { await enreg([{ code: o1, quantite: 1 }, { code: o2, quantite: 1 }]); } catch (e) { msg = e.message; }
  vrai(/pas disponible/.test(msg || ''), 'une nouvelle option masquée est refusée');
  vrai((await q(`select count(*)::int n from public.exposant_options where exposant_id = $1`, [A.id]))[0].n === 1, 'le refus ne touche pas aux choix existants');
  await enreg([]);
  vrai((await q(`select count(*)::int n from public.exposant_options where exposant_id = $1`, [A.id]))[0].n === 0, 'retirer une option de la liste la supprime');
  for (const o of avant) await q(`update public.options_catalogue set actif = $1 where code = $2`, [o.actif, o.code]);
}
