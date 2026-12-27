// Formulaires publics : frein par connexion internet (migration 20261225020000_formulaires_publics_frein). Personnes fictives.
export default async function ({ db, q, vrai }) {
  console.log('\nFormulaires publics : frein par connexion (20261225020000)');
  async function envoyer(ip, sql, params) {
    await db.exec('begin');
    try {
      if (ip) await db.query(`select set_config('request.headers', $1, true)`, [JSON.stringify({ 'cf-connecting-ip': ip })]);
      await db.exec('set local role anon'); await db.query(sql, params); await db.exec('commit'); return null;
    } catch (e) { await db.exec('rollback'); return e.message; }
  }
  await q('update public.parametres set demandes_acces_ouvertes = true, benevoles_candidatures_ouvertes = true');
  const dem = (n, ip) => envoyer(ip, `select public.espace_acces_demander('exposant', $1, 'Essai', 'Essai', 'Essai', null)`, ['frein' + n + '@test.fr']);
  const r = []; for (let i = 0; i < 17; i++) r.push(await dem(i, '203.0.113.5'));
  vrai(r.slice(0, 15).every(x => !x) && !!r[15] && !!r[16], 'demande d\'accès : 15 passent dans l\'heure, la 16e et la 17e sont refusées' + (r.find(Boolean) ? ' (« ' + r.find(Boolean).slice(0, 60) + '… »)' : ''));
  vrai(!(await dem(30, '203.0.113.6')), 'une autre connexion internet passe');
  vrai(!(await dem(31, null)), 'sans adresse internet (robot de FLORE, éditeur SQL) : pas de frein');
  await q(`update prive.formulaires_debit set le = now() - interval '2 hours'`);
  const s = []; for (let i = 40; i < 55; i++) s.push(await dem(i, '203.0.113.5'));
  await q(`update prive.formulaires_debit set le = now() - interval '2 hours'`);
  const t = []; for (let i = 60; i < 72; i++) t.push(await dem(i, '203.0.113.5'));
  vrai(s.every(x => !x) && t.filter(x => !x).length === 10 && !!t[10], 'dans la journée : 40 en tout, la 41e est refusée');
  vrai((await q(`select count(*)::int n from prive.formulaires_debit where empreinte like '%203.0%'`))[0].n === 0, 'adresse internet jamais écrite en clair');
  const cr = (await q('select (droits.equipes_creneaux_liste())[1] c'))[0].c, b = [];
  for (let i = 0; i < 16; i++) b.push(await envoyer('203.0.113.9', `select public.benevole_candidater('Lea', 'Frein', $1, '0600000000', array[$2], true, true, '{}', null, null, null, null)`, ['frein-b' + i + '@test.fr', cr]));
  vrai(b.slice(0, 15).every(x => !x) && !!b[15], 'bénévoles : 15 passent, la 16e est refusée');
  // Remise en l'état
  await q(`delete from public.demandes_acces where email like 'frein%'`); await q(`delete from public.personnes where nom = 'Frein'`); await q('delete from prive.formulaires_debit');
  await q('update public.parametres set demandes_acces_ouvertes = false, benevoles_candidatures_ouvertes = false');
}
