// Mon profil : préférences, téléphone, nom affiché, demandes d'accès (migration 20261213060000_mon_profil_preferences).
// Comptes fictifs en @test.fr ; la base est remise dans l'état trouvé à la fin.
export default async function ({ db, q, comme, erreur, vrai, fs }) {
  console.log('\nMon profil : préférences et demandes d\'accès (20261213060000)');
  const M1 = 'profil-un@test.fr', M2 = 'profil-deux@test.fr', OFF = 'profil-parti@test.fr', ADMIN = 'admin@test.fr';
  const verifAnon = async () => q(fs.readFileSync(new URL('../../scripts/verifier-anon.sql', import.meta.url), 'utf8'));
  const profil = async (email) => (await comme(email, () => q(`select public.mon_profil() p`)))[0].p;
  const maj = (email, nom, tel, prefs) => comme(email, () => q(`select public.profil_maj($1, $2, $3::jsonb) p`, [nom, tel, prefs == null ? null : JSON.stringify(prefs)]));
  const adminNomAvant = (await q(`select nom from public.admins where email = $1`, [ADMIN]))[0].nom;

  await db.exec(`
    insert into public.membres (email, nom, fonction) values ('${M1}', 'Profil Un', 'Bénévole accueil'), ('${M2}', 'Profil Deux', 'Comité');
    insert into public.membres (email, nom, fonction, actif) values ('${OFF}', 'Parti', null, false);
    insert into public.acces (email, rubrique, niveau) values ('${M1}', 'invitations', 'lecture');
  `);

  // --- Structure : anon fermé, liste des rubriques alignée ---
  for (const f of ['public.profil_maj(text, text, jsonb)', 'public.acces_demander(text, text, text)', 'public.acces_demande_traiter(uuid, boolean)', 'public.mon_profil()'])
    vrai(!(await q(`select has_function_privilege('anon', '${f}', 'execute') p`))[0].p, `anon n'exécute pas ${f}`);
  vrai(!(await q(`select has_function_privilege('authenticated', 'droits.membre_qg()', 'execute') p`))[0].p, 'droits.membre_qg reste interne');
  for (const t of ['membres_preferences', 'acces_demandes']) {
    vrai((await erreur(null, () => q(`select * from public.${t}`))) !== null, `anon ne lit pas ${t}`);
    vrai((await erreur(M1, () => q(`insert into public.${t} (email) values ('${M1}')`))) !== null, `${t} : aucune écriture directe`);
  }
  const def = (await q(`select pg_get_constraintdef(oid) d from pg_constraint where conname = 'acces_rubrique_check'`))[0].d;
  const dansContrainte = [...def.matchAll(/'([a-z_]+)'/g)].map(m => m[1]).sort();
  const liste = (await q(`select droits.rubriques_qg() r`))[0].r.slice().sort();
  vrai(JSON.stringify(dansContrainte) === JSON.stringify(liste), 'droits.rubriques_qg() est alignée sur la contrainte acces_rubrique_check');

  // --- Profil et préférences ---
  let p = await profil(M1);
  vrai(p.email === M1 && p.nom === 'Profil Un' && p.fonction === 'Bénévole accueil' && p.telephone === null && JSON.stringify(p.preferences) === '{}', 'mon_profil : identité, sans téléphone ni préférences au départ');
  p = (await maj(M1, ' Profil  Un bis ', '06 12 34 56 78', { accueil: '#/invitations/liste', favoris: ['invitations', 'equipes'], barre_reduite: true, densite: 'compact', pastilles: { invitations: false } }))[0].p;
  vrai(p.nom === 'Profil  Un bis' && p.telephone === '06 12 34 56 78' && p.preferences.densite === 'compact' && p.preferences.favoris.length === 2 && p.preferences.pastilles.invitations === false,
       'profil_maj : nom, téléphone et préférences enregistrés, rendus par mon_profil');
  vrai((await q(`select fonction from public.membres where email = $1`, [M1]))[0].fonction === 'Bénévole accueil', 'la fonction ne change pas');
  p = (await maj(M1, null, null, { densite: 'confort', barre_reduite: null }))[0].p;
  vrai(p.nom === 'Profil  Un bis' && p.telephone === '06 12 34 56 78' && p.preferences.densite === 'confort' && !('barre_reduite' in p.preferences) && p.preferences.accueil === '#/invitations/liste',
       'profil_maj : paramètre nul inchangé, préférences fusionnées, clé à null retirée');
  p = (await maj(M1, null, '', null))[0].p;
  vrai(p.telephone === null, 'téléphone vide : effacé');
  for (const [prefs, attendu, lib] of [
    [{ theme: 'sombre' }, 'Préférence inconnue', 'clé inconnue'],
    [{ densite: 'serre' }, 'Densité', 'densité hors liste'],
    [{ accueil: 'https://exemple.invalid' }, 'Page d\'ouverture', 'page d\'ouverture hors QG'],
    [{ favoris: Array.from({ length: 13 }, (_, i) => 'f' + i) }, '12 au plus', '13 favoris'],
    [{ favoris: ['<script>'] }, 'Favori invalide', 'favori avec balise'],
    [{ pastilles: { inconnue: true } }, 'rubrique inconnue', 'pastille d\'une rubrique inconnue'],
    [{ barre_reduite: 'oui' }, 'oui ou non', 'barre réduite non booléenne'],
  ]) {
    const m = await erreur(M1, () => maj(M1, null, null, prefs));
    vrai(m && m.includes(attendu), `préférences refusées : ${lib}`);
  }
  vrai((await erreur(M1, () => maj(M1, null, 'appelez-moi', null)))?.includes('téléphone invalide'), 'téléphone invalide refusé');
  vrai((await erreur(M1, () => maj(M1, '   ', null, null)))?.includes('Indiquez votre nom'), 'nom vide refusé');
  vrai((await erreur(M1, () => maj(M1, 'x'.repeat(121), null, null)))?.includes('trop long'), 'nom trop long refusé');

  // --- Cloisonnement ---
  await maj(M2, null, '07 00 00 00 02', { densite: 'compact' });
  vrai((await comme(M1, () => q(`select email from public.membres_preferences`))).map(r => r.email).join() === M1, 'chacun ne lit que sa ligne de préférences (pas le téléphone des autres)');
  vrai((await comme(ADMIN, () => q(`select count(*)::int n from public.membres_preferences where email in ($1, $2)`, [M1, M2])))[0].n === 2, 'l\'admin complet lit les préférences et téléphones de tous');
  vrai((await erreur(M1, () => q(`update public.membres set fonction = 'Admin' where email = '${M1}'`))) === null
       && (await q(`select fonction from public.membres where email = $1`, [M1]))[0].fonction === 'Bénévole accueil', 'un membre ne change pas sa fonction en direct');
  vrai((await erreur(OFF, () => maj(OFF, 'Revenu', null, null))) === 'Accès refusé.', 'membre désactivé : profil_maj refusé');
  vrai((await erreur('a@test.fr', () => maj('a@test.fr', 'Exposant', null, null))) === 'Accès refusé.', 'exposant connecté : profil_maj refusé');
  vrai((await profil(M2)).telephone === '07 00 00 00 02' && (await profil(M1)).telephone === null, 'mon_profil ne rend que son propre téléphone');
  p = (await maj(ADMIN, 'Admin renommé', null, { densite: 'compact' }))[0].p;
  vrai(p.nom === 'Admin renommé' && p.admin === true && p.preferences.densite === 'compact', 'l\'admin complet (hors membres) règle aussi son nom et ses préférences');

  // --- Demandes d'accès ---
  let d = (await comme(M1, () => q(`select public.acces_demander('equipes', 'lecture', 'Je coordonne les bénévoles de l''accueil') r`)))[0].r;
  vrai(d.statut === 'en_attente' && d.email === M1 && d.rubrique === 'equipes', 'acces_demander : demande en attente');
  vrai((await erreur(M1, () => q(`select public.acces_demander('equipes', 'ecriture')`)))?.includes('déjà en attente'), 'une seule demande en attente par rubrique');
  vrai((await erreur(M1, () => q(`select public.acces_demander('banque', 'lecture')`))) === 'Rubrique inconnue.', 'rubrique inconnue refusée');
  vrai((await erreur(M1, () => q(`select public.acces_demander('plan', 'admin')`)))?.includes('Niveau'), 'niveau inconnu refusé');
  vrai((await erreur(OFF, () => q(`select public.acces_demander('plan', 'lecture')`))) === 'Accès refusé.', 'membre désactivé : demande refusée');
  vrai((await erreur('a@test.fr', () => q(`select public.acces_demander('plan', 'lecture')`))) === 'Accès refusé.', 'exposant : demande refusée');
  vrai((await comme(M2, () => q(`select count(*)::int n from public.acces_demandes`)))[0].n === 0, 'un membre ne voit pas les demandes des autres');
  vrai((await erreur(M2, () => q(`select public.acces_demande_traiter($1, true)`, [d.id])))?.includes('admin complet'), 'traiter une demande : admin complet seulement');
  const r = (await comme(ADMIN, () => q(`select public.acces_demande_traiter($1, true) r`, [d.id])))[0].r;
  vrai(r.statut === 'accorde' && r.traite_par === ADMIN, 'accorder : demande notée accordée, par qui');
  vrai((await comme(M1, () => q(`select public.peut('equipes', 'lecture') p`)))[0].p === true, 'accorder : l\'accès est effectif');
  vrai((await erreur(ADMIN, () => q(`select public.acces_demande_traiter($1, false)`, [d.id])))?.includes('déjà traitée'), 'une demande traitée ne se retraite pas');
  const d2 = (await comme(M1, () => q(`select public.acces_demander('invitations', 'ecriture') r`)))[0].r;
  await comme(ADMIN, () => q(`select public.acces_demande_traiter($1, true)`, [d2.id]));
  vrai((await q(`select niveau from public.acces where email = $1 and rubrique = 'invitations' and cible is null`, [M1]))[0].niveau === 'ecriture', 'accorder l\'écriture sur une rubrique déjà en lecture : passe en écriture');
  const d3 = (await comme(M1, () => q(`select public.acces_demander('compta', 'lecture') r`)))[0].r;
  await comme(ADMIN, () => q(`select public.acces_demande_traiter($1, false)`, [d3.id]));
  vrai((await comme(M1, () => q(`select public.peut('compta', 'lecture') p`)))[0].p === false
       && (await q(`select statut from public.acces_demandes where id = $1`, [d3.id]))[0].statut === 'refuse', 'refuser : aucun accès, demande notée refusée');
  for (const rb of ['plan', 'technique', 'artistes', 'partenaires', 'association']) await comme(M2, () => q(`select public.acces_demander($1, 'lecture')`, [rb]));
  vrai((await erreur(M2, () => q(`select public.acces_demander('compta', 'lecture')`)))?.includes('Cinq demandes'), 'cinq demandes en attente au plus');
  vrai((await q(`select count(*)::int n from public.journal where section = 'acces_demandes' and details ->> 'email' = $1`, [M1]))[0].n >= 3, 'les demandes sont au journal');

  // --- Remise en état ---
  await q(`update public.admins set nom = $1 where email = $2`, [adminNomAvant, ADMIN]);
  await db.exec(`
    delete from public.acces_demandes where email in ('${M1}', '${M2}', '${OFF}');
    delete from public.membres_preferences where email in ('${M1}', '${M2}', '${OFF}', '${ADMIN}', 'a@test.fr');
    delete from public.acces where email in ('${M1}', '${M2}', '${OFF}');
    delete from public.membres where email in ('${M1}', '${M2}', '${OFF}');
    delete from public.journal where section in ('acces_demandes', 'membres_preferences') or details ->> 'email' in ('${M1}', '${M2}', '${OFF}');
  `);
  vrai((await verifAnon()).length === 0 && (await q(`select count(*)::int n from public.membres_preferences`))[0].n === 0, 'remise en état ; contrôle anonyme vide');
}
