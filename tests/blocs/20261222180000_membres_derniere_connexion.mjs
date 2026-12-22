// Accès : dernière connexion des membres (migration 20261222180000_membres_derniere_connexion).
// Comptes fictifs ; auth.users simulée le temps du bloc, base remise en l'état.
export default async function ({ q, comme, vrai }) {
  console.log('\nAccès : dernière connexion des membres (20261222180000)');
  const avant = (await q(`select to_regclass('auth.users') is not null as la`))[0].la;
  if (!avant) await q(`create table auth.users (id uuid primary key default gen_random_uuid(), email text, last_sign_in_at timestamptz)`);
  await q(`insert into public.membres (email, nom) values ('dc-membre@test.fr', 'Membre Essai')`);
  await q(`insert into auth.users (email, last_sign_in_at) values ('dc-membre@test.fr', '2026-12-22 17:30+01'), ('dc-inconnu@test.fr', '2026-12-22 18:00+01'), ('admin@test.fr', '2026-12-22 09:00+01')`);
  const lire = e => comme(e, () => q(`select email, derniere_connexion from public.membres_connexions() order by email`));
  const L = await lire('admin@test.fr');
  vrai(L.some(x => x.email === 'dc-membre@test.fr' && x.derniere_connexion), 'l\'admin complet voit la dernière connexion d\'un membre');
  vrai(L.some(x => x.email === 'admin@test.fr'), 'et celle d\'un admin');
  vrai(!L.some(x => x.email === 'dc-inconnu@test.fr'), 'un compte qui n\'est ni membre ni admin n\'apparaît pas');
  let refus = null; try { await lire('dc-membre@test.fr'); } catch (e) { refus = e.message; }
  vrai(!!refus, 'un membre qui n\'est pas admin complet est refusé');
  let anon = null; try { await comme(null, () => q(`select * from public.membres_connexions()`)); } catch (e) { anon = e.message; }
  vrai(!!anon, 'anon : refusé');
  // Remise en l'état
  await q(`delete from auth.users where email in ('dc-membre@test.fr', 'dc-inconnu@test.fr', 'admin@test.fr')`);
  if (!avant) await q(`drop table auth.users`);
  await q(`delete from public.membres where email = 'dc-membre@test.fr'`);
}
