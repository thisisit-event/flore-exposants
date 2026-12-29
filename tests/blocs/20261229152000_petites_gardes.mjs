// Quatre petites gardes (20261229152000) : lecture seule, prix figés, connexion par mot de passe
export default async function ({ db, q, comme, erreur, vrai, A }) {
  console.log('\nPetites gardes (20261229152000)');
  async function jeton(j, sql, params) {                 // un jeton complet, tel que Supabase l'écrit
    await db.exec('begin');
    try {
      await db.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(j)]);
      await db.exec('set local role authenticated');
      const r = (await db.query(sql, params)).rows; await db.exec('commit'); return { r };
    } catch (e) { await db.exec('rollback'); return { e: e.message }; }
  }
  await db.exec(`insert into public.membres (email, nom) values ('pg-lit@test.fr', 'Lecture'), ('pg-ecrit@test.fr', 'Écriture');
    insert into public.acces (email, rubrique, niveau) values ('pg-lit@test.fr', 'exposants', 'lecture'), ('pg-ecrit@test.fr', 'exposants', 'ecriture');`);
  const avant = (await q(`select espace, equipe_max from public.exposants where id = $1`, [A.id]))[0];
  await q(`update public.exposants set espace = 'boutique', espace_demande_statut = null where id = $1`, [A.id]);
  await comme('a@test.fr', () => q(`select public.espace_demander('jardin', 'Je vends des parts à manger sur place')`));
  const T = `select public.espace_demande_traiter($1, true, 'Essai')`;
  vrai(/refus/i.test(await erreur('pg-lit@test.fr', () => q(T, [A.id])) || ''), 'demande d\'espace : la lecture seule ne répond pas');
  vrai((await erreur('pg-ecrit@test.fr', () => q(T, [A.id]))) === null, 'demande d\'espace : l\'écriture répond toujours');
  const ren = async () => (await comme('a@test.fr', () => q(`select public.renfort_demander('equipe', 1, 'Une personne de plus pour le midi') id`)))[0].id;
  const id = await ren();
  vrai(/refus/i.test(await erreur('pg-lit@test.fr', () => q(`select public.renfort_traiter($1, true)`, [id])) || ''), 'renfort : la lecture seule ne répond pas');
  vrai((await erreur('pg-ecrit@test.fr', () => q(`select public.renfort_traiter($1, false)`, [id]))) === null, 'renfort : l\'écriture répond toujours');
  vrai((await erreur('admin@test.fr', async () => q(`select public.renfort_traiter($1, false)`, [await q(`select 1`).then(() => id)]))) !== null, 'renfort : une demande traitée ne se retraite pas');

  const adr = async j => (await jeton(j, `select public.email_connecte() v, public.est_admin_complet() a, public.mon_exposant_id() x`)).r[0];
  const base = e => ({ email: e, role: 'authenticated', sub: '00000000-0000-4000-8000-0000000000a1' });
  const otp = { method: 'otp', timestamp: 1 }, mdp = { method: 'password', timestamp: 1 }, totp = { method: 'totp', timestamp: 2 };
  let r = await adr({ ...base('admin@test.fr'), amr: [otp] });
  vrai(r.v === 'admin@test.fr' && r.a === true, 'code reçu par mail : tout comme avant');
  r = await adr({ ...base('admin@test.fr'), amr: [totp, otp], aal: 'aal2' });
  vrai(r.v === 'admin@test.fr' && r.a === true, 'code reçu par mail puis second code : tout comme avant');
  vrai((await adr(base('admin@test.fr'))).a === true && (await adr({ ...base('admin@test.fr'), amr: ['otp'] })).a === true, 'jeton sans « amr » ou dans un autre format : personne n\'est bloqué');
  r = await adr({ ...base('admin@test.fr'), amr: [mdp] });
  vrai(r.v === null && r.a === false, 'admin entré par mot de passe : aucun droit');
  r = await adr({ ...base('a@test.fr'), amr: [mdp] });
  vrai(r.v === null && r.x === null, 'exposant entré par mot de passe : aucun espace');
  vrai((await adr({ ...base('a@test.fr'), amr: [otp] })).x === A.id, 'exposant entré par code : son espace');

  const F = `select public.figer_prix_options() n`;
  vrai(!!(await jeton({ role: 'authenticated', sub: base('').sub }, F)).e, 'figer les prix : refusé à un compte sans adresse');
  vrai(!!(await jeton({ ...base('admin@test.fr'), amr: [mdp] }, F)).e, 'figer les prix : refusé à une connexion par mot de passe');
  vrai(!!(await jeton({ ...base('pg-ecrit@test.fr'), amr: [otp] }, F)).e, 'figer les prix : refusé à un membre');
  vrai(!(await jeton({ ...base('admin@test.fr'), amr: [otp] }, F)).e, 'figer les prix : possible pour un admin complet');
  vrai((await q(F)).length === 1, 'figer les prix : possible pour nos programmes');
  await q(`delete from public.renforts where exposant_id = $1`, [A.id]);
  await q(`update public.exposants set espace = $2, equipe_max = $3, espace_demande = null, espace_demande_statut = null, espace_demande_reponse = null, espace_demande_motif = null where id = $1`, [A.id, avant.espace, avant.equipe_max]);
  await db.exec(`delete from public.acces where email like 'pg-%@test.fr'; delete from public.membres where email like 'pg-%@test.fr';`);
}
