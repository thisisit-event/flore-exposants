// Accès : déconnecter tous les appareils d'une adresse (migration 20261225030000_deconnecter_partout). Comptes fictifs.
export default async function ({ q, comme, vrai }) {
  console.log('\nAccès : déconnecter partout (20261225030000)');
  const U = '00000000-0000-4000-8000-00000000a002', V = '00000000-0000-4000-8000-00000000a003';
  await q(`insert into auth.users (id, email) values ($1, 'perdu@test.fr'), ($2, 'autre@test.fr')`, [U, V]);
  await q('insert into auth.sessions (user_id) values ($1), ($1), ($2)', [U, V]);
  const r = await comme('admin@test.fr', () => q(`select public.acces_deconnecter(' PERDU@test.fr ') v`));
  vrai(r[0].v.sessions === 2, 'ferme les 2 connexions de l\'adresse, majuscules et espaces compris');
  vrai((await q('select count(*)::int n from auth.sessions'))[0].n === 1, 'les autres personnes restent connectées');
  let a = null, b = null; try { await comme('autre@test.fr', () => q(`select public.acces_deconnecter('perdu@test.fr')`)); } catch (e) { a = e.message; }
  try { await comme(null, () => q(`select public.acces_deconnecter('perdu@test.fr')`)); } catch (e) { b = e.message; }
  vrai(!!a && !!b, 'refusé à un compte ordinaire et sans connexion');
  await q('delete from auth.sessions'); await q('delete from auth.users where id = any($1)', [[U, V]]); await q(`delete from public.journal where action = 'deconnexion'`);
}
