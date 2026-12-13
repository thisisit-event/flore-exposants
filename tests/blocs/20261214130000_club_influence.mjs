// Club Influence, lot 1 : candidatures publiques et décision (migration 20261214130000_club_influence).
// Comptes fictifs en @test.fr ; la base est remise dans l'état trouvé à la fin.
export default async function ({ db, q, comme, erreur, vrai, fs }) {
  console.log('\nClub Influence (20261214130000)');
  const SIG = 'public.club_candidater(text, text, text, text, text, text, jsonb, text, integer, text[], text, text[], text, boolean, text)';
  const anonPeut = async () => (await q(`select has_function_privilege('anon', '${SIG}', 'execute') p`))[0].p;
  const verifAnon = async () => q(fs.readFileSync(new URL('../../scripts/verifier-anon.sql', import.meta.url), 'utf8'));
  const RES = JSON.stringify([{ reseau: 'instagram', lien: 'https://www.instagram.com/essai.sansgluten/', abonnes: 12500 },
                              { reseau: 'tiktok', lien: 'https://www.tiktok.com/@essai', abonnes: 3400 }]);
  const BASE = { prenom: 'Léa', nom: 'Essai', pseudo: '@essai.sansgluten', email: 'Lea.Club@Test.fr ', telephone: '06 00 00 00 09',
                 ville: 'Lyon', reseaux: RES, principal: null, audience: 82, liens: ['coeliaque'], contenu: 'Recettes sans gluten du quotidien.',
                 envies: ['jeu_concours', 'contenu'], message: null, consentement: true, piege: null };
  const candidater = (email, c) => comme(email, () => q(`select public.club_candidater($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10, $11, $12, $13, $14, $15) r`,
    [c.prenom, c.nom, c.pseudo, c.email, c.telephone, c.ville, c.reseaux, c.principal, c.audience, c.liens, c.contenu, c.envies, c.message, c.consentement, c.piege]));

  vrai((await q(`select 'club' = any (droits.rubriques_qg()) ok`))[0].ok === true, 'rubrique club déclarée');
  await q(`insert into public.membres (email, nom) values ('club-ecrit@test.fr', 'Club écriture'), ('club-lit@test.fr', 'Club lecture'), ('club-sans@test.fr', 'Sans club')`);
  await q(`insert into public.acces (email, rubrique, niveau) values ('club-ecrit@test.fr', 'club', 'ecriture'), ('club-lit@test.fr', 'club', 'lecture'), ('club-sans@test.fr', 'presse', 'ecriture')`);

  // --- Fermé par défaut : anon n'a aucun droit ---
  vrai((await q(`select club_candidatures_ouvertes o from public.parametres`))[0].o === false, 'candidatures fermées par défaut');
  vrai((await anonPeut()) === false, 'fermées : anon n\'exécute pas club_candidater');
  vrai((await erreur(null, () => q(`select id from public.club_membres`))) !== null, 'anon ne lit pas club_membres');
  for (const f of ['public.club_decider(uuid, text)', 'public.club_coordonnees()'])
    vrai((await q(`select has_function_privilege('anon', '${f}', 'execute') p`))[0].p === false, `anon n'exécute pas ${f}`);
  vrai((await verifAnon()).length === 0, 'contrôle anonyme : vide');
  vrai(/ouvriront bientôt/.test(await erreur('club-sans@test.fr', () => candidater('club-sans@test.fr', BASE))), 'fermées : un compte connecté reçoit « ouvriront bientôt »');

  // --- Ouvrir : anon reçoit le droit ---
  await q(`update public.parametres set club_candidatures_ouvertes = true`);
  vrai((await anonPeut()) === true, 'ouvertes : anon peut candidater');
  vrai((await verifAnon()).length === 0, 'contrôle anonyme : la candidature ouverte est l\'exception voulue');
  const r = (await candidater(null, BASE))[0].r;
  vrai(r.ok === true, 'candidature anonyme acceptée');
  let m = (await q(`select * from public.club_membres where email = 'lea.club@test.fr'`))[0];
  vrai(m && m.source === 'candidature' && m.statut === 'candidat' && m.consentement_le && m.pseudo === 'essai.sansgluten', 'enregistrée : candidat, source candidature, pseudo sans @, consentement daté');
  vrai(m.abonnes_max === 12500 && m.reseau_principal === 'instagram', 'abonnés max et réseau principal calculés');

  // Doublon, piège : même réponse, rien de plus
  vrai((await candidater(null, { ...BASE, prenom: 'Autre' }))[0].r.ok === true, 'adresse déjà connue : même réponse');
  vrai((await candidater(null, { ...BASE, email: 'robot@test.fr', piege: 'x' }))[0].r.ok === true, 'champ piège : même réponse');
  vrai((await q(`select count(*)::int n from public.club_membres`))[0].n === 1, 'ni doublon ni robot enregistré');

  // Champs refusés
  const refus = async (c, label) => vrai(!!(await erreur(null, () => candidater(null, { ...BASE, email: 'x' + Math.random().toString(36).slice(2, 7) + '@test.fr', ...c }))), label);
  await refus({ prenom: '<b>' }, 'prénom avec balise refusé');
  await refus({ reseaux: '[]' }, 'aucun réseau refusé');
  await refus({ reseaux: JSON.stringify([{ reseau: 'instagram', lien: 'javascript:alert(1)' }]) }, 'lien non https refusé');
  await refus({ reseaux: JSON.stringify([{ reseau: 'myspace', lien: 'https://x.fr/a' }]) }, 'réseau inconnu refusé');
  await refus({ reseaux: JSON.stringify([{ reseau: 'instagram', lien: 'https://x.fr/a', abonnes: '12k' }]) }, 'abonnés en texte refusé');
  await refus({ reseaux: JSON.stringify([{ reseau: 'instagram', lien: 'https://x.fr/a', pirate: 1 }]) }, 'clé inconnue refusée');
  await refus({ audience: 140 }, 'audience au-delà de 100 % refusée');
  await refus({ liens: ['astrologie'] }, 'lien SG/SL inconnu refusé');
  await refus({ contenu: '' }, 'contenu vide refusé');
  await refus({ consentement: false }, 'sans accord refusé');

  // --- Lecture : sans e-mail ni téléphone ; coordonnées en écriture seulement ---
  vrai((await comme('club-lit@test.fr', () => q(`select pseudo from public.club_membres`))).length === 1, 'lecture : voit les candidatures');
  vrai(!!(await erreur('club-lit@test.fr', () => q(`select email from public.club_membres`))), 'lecture : pas d\'e-mail');
  vrai(!!(await erreur('club-lit@test.fr', () => q(`select * from public.club_coordonnees()`))), 'lecture : pas de coordonnées');
  vrai((await comme('club-ecrit@test.fr', () => q(`select email from public.club_coordonnees()`)))[0].email === 'lea.club@test.fr', 'écriture : coordonnées lisibles');
  vrai((await comme('club-sans@test.fr', () => q(`select id from public.club_membres`))).length === 0, 'sans la rubrique : rien');
  vrai((await comme('a@test.fr', () => q(`select id from public.club_membres`))).length === 0, 'un exposant : rien');

  // --- Décider ---
  vrai(!!(await erreur('club-ecrit@test.fr', () => q(`update public.club_membres set statut = 'accepte'`))), 'statut jamais modifié directement');
  vrai(!!(await erreur('club-lit@test.fr', () => q(`select public.club_decider($1, 'accepte')`, [m.id]))), 'lecture : ne décide pas');
  await comme('club-ecrit@test.fr', () => q(`select public.club_decider($1, 'accepte')`, [m.id]));
  m = (await q(`select * from public.club_membres where id = $1`, [m.id]))[0];
  vrai(m.statut === 'accepte' && m.statut_par === 'club-ecrit@test.fr' && m.statut_le, 'accepté : date et auteur posés');
  await comme('club-ecrit@test.fr', () => q(`update public.club_membres set notes = 'Belle communauté lyonnaise', source = 'qg' where id = $1`, [m.id]).catch(() => null));
  await comme('club-ecrit@test.fr', () => q(`update public.club_membres set notes = 'Belle communauté lyonnaise' where id = $1`, [m.id]));
  m = (await q(`select * from public.club_membres where id = $1`, [m.id]))[0];
  vrai(m.notes === 'Belle communauté lyonnaise' && m.source === 'candidature', 'notes modifiables, source inchangée');

  // Ajout depuis le Dashboard : toujours « candidat », source qg, sans consentement inventé
  await comme('club-ecrit@test.fr', () => q(`insert into public.club_membres (prenom, nom, pseudo, email, reseaux) values ('Zoé', 'Essai', 'zoe', 'zoe-club@test.fr', $1::jsonb)`, [RES]));
  const z = (await q(`select statut, source, consentement_le from public.club_membres where email = 'zoe-club@test.fr'`))[0];
  vrai(z.statut === 'candidat' && z.source === 'qg' && z.consentement_le === null, 'ajout Dashboard : candidat, source qg');

  // Fermer : anon perd le droit
  await q(`update public.parametres set club_candidatures_ouvertes = false`);
  vrai((await anonPeut()) === false && (await verifAnon()).length === 0, 'refermées : anon perd le droit, contrôle anonyme vide');

  await q(`delete from public.club_membres`);
  await q(`delete from public.acces where email like 'club-%@test.fr'`);
  await q(`delete from public.membres where email like 'club-%@test.fr'`);
}
