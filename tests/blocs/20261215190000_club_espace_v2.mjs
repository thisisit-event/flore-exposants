// Espace Club Influence, refonte (migration 20261215190000_club_espace_v2) : profil, fiche publique validée, infos du jour J,
// jeu concours à plusieurs gagnants plafonnés. Membres fictifs ; base remise en l'état à la fin.
export default async function ({ q, comme, erreur, vrai }) {
  console.log('\nEspace Club Influence v2 (20261215190000)');
  await q(`insert into public.membres (email, nom) values ('c2-ecrit@test.fr', 'Club écriture'), ('c2-lit@test.fr', 'Club lecture')`);
  await q(`insert into public.acces (email, rubrique, niveau) values ('c2-ecrit@test.fr', 'club', 'ecriture'), ('c2-lit@test.fr', 'club', 'lecture')`);
  const R = JSON.stringify([{ reseau: 'instagram', lien: 'https://www.instagram.com/mia.essai', abonnes: 9000 }]);
  await comme('c2-ecrit@test.fr', () => q(`insert into public.club_membres (prenom, nom, pseudo, email, reseaux) values
     ('Mia', 'Essai', 'mia.essai', 'mia@club2.test', $1), ('Noé', 'Essai', 'noe.essai', 'noe@club2.test', $1)`, [R]));
  const [M, N] = (await q(`select id from public.club_membres where email in ('mia@club2.test', 'noe@club2.test') order by email`)).map(x => x.id);
  await comme('c2-ecrit@test.fr', () => q(`select public.club_decider($1, 'accepte')`, [M]));
  await comme('c2-ecrit@test.fr', () => q(`select public.club_decider($1, 'accepte')`, [N]));
  await q(`update public.parametres set club_espace_ouvert = true`);

  // Anon : rien
  vrai(!!(await erreur(null, () => q(`select public.club_profil_enregistrer('{}'::jsonb)`))), 'anon : pas de profil');
  vrai(!!(await erreur(null, () => q(`select * from public.club_fiches_publiques()`))), 'anon : pas de fiches');
  vrai(!!(await erreur(null, () => q(`select id from public.club_gagnants`))), 'anon : pas de gagnants');

  // Profil
  const PHOTO = 'data:image/webp;base64,UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA';
  await comme('mia@club2.test', () => q(`select public.club_profil_enregistrer($1::jsonb)`, [JSON.stringify({ pseudo: '@mia.cuisine', ville: 'Annecy', bio: 'Recettes sans gluten du quotidien.', formats: ['recettes', 'restos'], photo: PHOTO, fiche: true })]));
  let e = (await comme('mia@club2.test', () => q(`select public.club_espace_lire() r`)))[0].r;
  vrai(e.membre.pseudo === 'mia.cuisine' && e.membre.ville === 'Annecy' && e.membre.formats.length === 2 && e.membre.photo === PHOTO, 'profil enregistré (pseudo sans @, ville, formats, photo)');
  vrai(e.membre.fiche_etat === 'en_attente', 'fiche demandée : en attente de FLORE');
  vrai(!!(await erreur('mia@club2.test', () => q(`select public.club_profil_enregistrer('{"bio":"<script>"}'::jsonb)`))), 'présentation avec balise refusée');
  vrai(!!(await erreur('mia@club2.test', () => q(`select public.club_profil_enregistrer('{"formats":["inconnu"]}'::jsonb)`))), 'format hors liste refusé');
  vrai(!!(await erreur('mia@club2.test', () => q(`select public.club_profil_enregistrer('{"photo":"data:image/svg+xml;base64,PHN2Zz4="}'::jsonb)`))), 'photo SVG refusée');
  vrai(!!(await erreur('mia@club2.test', () => q(`select public.club_profil_enregistrer('{"email":"x@y.fr"}'::jsonb)`))), 'champ e-mail refusé');
  vrai(!!(await erreur('mia@club2.test', () => q(`select public.club_profil_enregistrer('{"reseaux":[{"reseau":"instagram","lien":"javascript:alert(1)"}]}'::jsonb)`))), 'lien non https refusé');
  vrai(!!(await erreur('mia@club2.test', () => q(`update public.club_membres set fiche_publique = '{}' where id = $1`, [M]))), 'le membre n\'écrit pas la table');
  vrai(!!(await erreur('c2-ecrit@test.fr', () => q(`update public.club_membres set fiche_publique = '{"pseudo":"x"}' where id = $1`, [M]))), 'l\'instantané ne s\'écrit pas à la main');

  // Fiche publique validée par FLORE, puis modifiée
  vrai(!!(await erreur('c2-lit@test.fr', () => q(`select public.club_fiche_publier($1)`, [M]))), 'lecture seule : ne publie pas');
  vrai(!!(await erreur('c2-ecrit@test.fr', () => q(`select public.club_fiche_publier($1)`, [N]))), 'fiche non demandée : pas de publication');
  await comme('c2-ecrit@test.fr', () => q(`select public.club_fiche_publier($1)`, [M]));
  e = (await comme('mia@club2.test', () => q(`select public.club_espace_lire() r`)))[0].r;
  vrai(e.membre.fiche_etat === 'en_ligne', 'validée : en ligne');
  let F = await comme('c2-lit@test.fr', () => q(`select f from public.club_fiches_publiques() f`));
  vrai(F.length === 1 && F[0].f.pseudo === 'mia.cuisine' && !('nom' in F[0].f) && !('email' in F[0].f) && !JSON.stringify(F[0].f).includes('abonnes'), 'fiche publique sans nom, e-mail ni abonnés');
  await comme('mia@club2.test', () => q(`select public.club_profil_enregistrer('{"bio":"Nouvelle présentation."}'::jsonb)`));
  e = (await comme('mia@club2.test', () => q(`select public.club_espace_lire() r`)))[0].r;
  F = await comme('c2-lit@test.fr', () => q(`select f from public.club_fiches_publiques() f`));
  vrai(e.membre.fiche_etat === 'a_revalider' && F[0].f.bio === 'Recettes sans gluten du quotidien.', 'modifiée : à revalider, le site garde la version validée');
  await comme('c2-ecrit@test.fr', () => q(`select public.club_fiche_publier($1)`, [M]));
  F = await comme('c2-lit@test.fr', () => q(`select f from public.club_fiches_publiques() f`));
  vrai(F[0].f.bio === 'Nouvelle présentation.', 'revalidée : nouvelle version publiée');
  await comme('mia@club2.test', () => q(`select public.club_profil_enregistrer('{"fiche":false}'::jsonb)`));
  vrai((await comme('c2-lit@test.fr', () => q(`select f from public.club_fiches_publiques() f`))).length === 0, 'le membre retire sa fiche : retirée du site');

  // Mot de FLORE, note du code, infos du jour J
  await comme('c2-ecrit@test.fr', () => q(`update public.club_membres set mot_flore = 'Ravis de t''avoir !', code_promo = 'MIA-FLORE', code_promo_note = '10 % sur le Pass Journée' where id = $1`, [M]));
  vrai(!!(await erreur('c2-ecrit@test.fr', () => q(`select public.club_infos_enregistrer('{"inconnu":"x"}'::jsonb)`))), 'infos : clé inconnue refusée');
  vrai(!!(await erreur('mia@club2.test', () => q(`select public.club_infos_enregistrer('{"message":"x"}'::jsonb)`))), 'infos : le membre n\'écrit pas');
  await comme('c2-ecrit@test.fr', () => q(`select public.club_infos_enregistrer('{"accueil_lieu":"Accueil créateurs, entrée 2","contact_tel":"06 00 00 00 00","message":""}'::jsonb)`));
  e = (await comme('mia@club2.test', () => q(`select public.club_espace_lire() r`)))[0].r;
  vrai(e.membre.mot_flore === 'Ravis de t\'avoir !' && e.membre.code_promo_note && e.infos.accueil_lieu === 'Accueil créateurs, entrée 2' && !('message' in e.infos), 'mot de FLORE, note du code et infos du jour J visibles');

  // Jeu concours : plafond de gagnants
  await comme('mia@club2.test', () => q(`select public.club_demande_envoyer('jeu_concours', 'Jeu concours en story, tirage le 1er mars.', 'instagram', null)`));
  const J = (await q(`select id from public.club_demandes where membre_id = $1 and type = 'jeu_concours'`, [M]))[0].id;
  vrai(!!(await erreur('mia@club2.test', () => q(`select public.club_gagnant_ajouter($1, 'Paul', 'Un', 'paul@test.fr')`, [J]))), 'gagnant impossible avant validation');
  vrai(!!(await erreur('c2-ecrit@test.fr', () => q(`select public.club_demande_decider($1, 'acceptee', null, 11, 2)`, [J]))), 'plus de 10 gagnants refusé');
  await comme('c2-ecrit@test.fr', () => q(`select public.club_demande_decider($1, 'acceptee', 'Validé !', 2, 2)`, [J]));
  vrai(!!(await erreur('mia@club2.test', () => q(`select public.club_gagnant_ajouter($1, 'Moi', 'Même', 'mia@club2.test')`, [J]))), 'le membre ne se désigne pas gagnant');
  vrai(!!(await erreur('mia@club2.test', () => q(`select public.club_gagnant_ajouter($1, 'Paul', 'Un', 'pas-un-email')`, [J]))), 'e-mail invalide refusé');
  vrai(!!(await erreur('mia@club2.test', () => q(`select public.club_gagnant_ajouter($1, '<b>', 'Un', 'b@test.fr')`, [J]))), 'prénom avec balise refusé');
  await comme('mia@club2.test', () => q(`select public.club_gagnant_ajouter($1, 'Paul', 'Un', 'Paul@Test.fr')`, [J]));
  vrai(!!(await erreur('mia@club2.test', () => q(`select public.club_gagnant_ajouter($1, 'Paul', 'Bis', 'paul@test.fr')`, [J]))), 'même e-mail deux fois refusé');
  await comme('mia@club2.test', () => q(`select public.club_gagnant_ajouter($1, 'Inès', 'Deux', 'ines@test.fr')`, [J]));
  vrai(!!(await erreur('mia@club2.test', () => q(`select public.club_gagnant_ajouter($1, 'Trop', 'Trois', 'trois@test.fr')`, [J]))), 'plafond atteint : troisième gagnant refusé');
  vrai(!!(await erreur('noe@club2.test', () => q(`select public.club_gagnant_ajouter($1, 'Intrus', 'Autre', 'intrus@test.fr')`, [J]))), 'un autre membre n\'écrit pas dans ce jeu');
  const inv = await q(`select i.places, i.confirme from public.club_gagnants g join public.invites i on i.id = g.invite_id where g.demande_id = $1`, [J]);
  vrai(inv.length === 2 && inv.every(x => x.places === 2 && x.confirme === false), 'une invitation de 2 places à envoyer par gagnant');
  vrai(!!(await erreur('c2-ecrit@test.fr', () => q(`select public.club_demande_decider($1, 'acceptee', null, 1, null)`, [J]))), 'FLORE ne descend pas sous le nombre saisi');
  vrai(!!(await erreur('c2-ecrit@test.fr', () => q(`select public.club_demande_decider($1, 'refusee')`, [J]))), 'gagnants saisis : décision figée');
  vrai((await comme('c2-lit@test.fr', () => q(`select id from public.club_gagnants`))).length === 0, 'lecture seule : e-mails des gagnants invisibles');
  vrai((await comme('mia@club2.test', () => q(`select id from public.club_gagnants`))).length === 0, 'aucune lecture directe par le membre');

  // Envoi par FLORE, retrait
  const [G1, G2] = (await q(`select id from public.club_gagnants where demande_id = $1 order by cree_le, email`, [J])).map(x => x.id);
  vrai(!!(await erreur('mia@club2.test', () => q(`select public.club_gagnant_envoye($1)`, [G1]))), 'le membre ne marque pas l\'envoi');
  await comme('c2-ecrit@test.fr', () => q(`select public.club_gagnant_envoye($1)`, [G1]));
  vrai(!!(await erreur('mia@club2.test', () => q(`select public.club_gagnant_retirer($1)`, [G1]))), 'invitation envoyée : retrait impossible');
  await comme('mia@club2.test', () => q(`select public.club_gagnant_retirer($1)`, [G2]));
  e = (await comme('mia@club2.test', () => q(`select public.club_espace_lire() r`)))[0].r;
  const jj = e.demandes.find(d => d.id === J);
  vrai(jj.gagnants.length === 1 && jj.gagnants[0].envoyee_le && jj.gagnants_max === 2 && jj.places_par_gagnant === 2, 'elle voit ses gagnants, le plafond et l\'envoi');
  vrai((await q(`select count(*)::int n from public.invites where note like '%ines@test.fr%'`))[0].n === 0, 'gagnant retiré : son invitation aussi');
  vrai(!!(await erreur('noe@club2.test', () => q(`select public.club_gagnant_retirer($1)`, [G1]))), 'un autre membre ne retire rien');

  await q(`update public.parametres set club_espace_ouvert = false, club_infos = '{}'`);
  await q(`delete from public.invites where structure = 'Club Influence'`);
  await q(`delete from public.club_membres where id in ($1, $2)`, [M, N]);
  await q(`delete from public.acces where email like 'c2-%@test.fr'`);
  await q(`delete from public.membres where email like 'c2-%@test.fr'`);
}
