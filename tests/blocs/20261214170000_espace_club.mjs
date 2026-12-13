// Espace membre du Club Influence (migration 20261214170000_espace_club). Membres fictifs ; base remise en l'état à la fin.
export default async function ({ q, comme, erreur, vrai }) {
  console.log('\nEspace membre du Club Influence (20261214170000)');
  const hook = async e => (await q(`select public.hook_avant_creation_compte($1::jsonb) r`, [JSON.stringify({ user: { email: e } })]))[0].r;
  await q(`insert into public.membres (email, nom) values ('ec-ecrit@test.fr', 'Club écriture')`);
  await q(`insert into public.acces (email, rubrique, niveau) values ('ec-ecrit@test.fr', 'club', 'ecriture')`);
  const R = JSON.stringify([{ reseau: 'instagram', lien: 'https://www.instagram.com/lea.essai', abonnes: 12000 }]);
  await comme('ec-ecrit@test.fr', () => q(`insert into public.club_membres (prenom, nom, pseudo, email, reseaux) values
     ('Léa', 'Essai', 'lea.essai', 'lea@club.test', $1), ('Zoé', 'Essai', 'zoe.essai', 'zoe@club.test', $1)`, [R]));
  const [L, Z] = (await q(`select id from public.club_membres where email in ('lea@club.test', 'zoe@club.test') order by email`)).map(x => x.id);

  // Acceptation : 2 invitations d'office
  await comme('ec-ecrit@test.fr', () => q(`select public.club_decider($1, 'accepte')`, [L]));
  let m = (await q(`select invite_id from public.club_membres where id = $1`, [L]))[0];
  let i = (await q(`select * from public.invites where id = $1`, [m.invite_id]))[0];
  vrai(i && i.places === 2 && i.confirme === true && i.structure === 'Club Influence', 'acceptée : 2 invitations (elle + 1) dans la liste');
  await comme('ec-ecrit@test.fr', () => q(`select public.club_decider($1, 'accepte')`, [L]));
  vrai((await q(`select count(*)::int n from public.invites where nom like 'Léa Essai%'`))[0].n === 1, 'accepter deux fois : pas de doublon');

  // Connexion : seulement espaces ouverts et membre accepté
  vrai(!!(await hook('lea@club.test')).error, 'espaces fermés : connexion refusée');
  vrai((await comme('lea@club.test', () => q(`select public.club_espace_lire() r`)))[0].r === null, 'espaces fermés : rien à lire');
  await q(`update public.parametres set club_espace_ouvert = true`);
  vrai(!(await hook('lea@club.test')).error && !!(await hook('zoe@club.test')).error, 'ouverts : le membre accepté se connecte, la candidate non');
  let e = (await comme('lea@club.test', () => q(`select public.club_espace_lire() r`)))[0].r;
  vrai(e.membre.pseudo === 'lea.essai' && e.invitation.places === 2 && !('email' in e.membre) && !('notes' in e.membre), 'elle voit son profil et ses invitations, sans notes internes');
  vrai((await comme('zoe@club.test', () => q(`select public.club_espace_lire() r`)))[0].r === null, 'une candidate ne lit rien');
  vrai((await comme('lea@club.test', () => q(`select id from public.club_demandes`))).length === 0, 'aucune lecture directe des demandes');

  // Fiche publique : double accord
  vrai(!!(await erreur('ec-ecrit@test.fr', () => q(`update public.club_membres set fiche_membre = true where id = $1`, [L]))), 'FLORE ne coche pas l\'accord du membre');
  await comme('lea@club.test', () => q(`select public.club_profil('Je cuisine sans gluten depuis 10 ans.', true)`));
  await comme('ec-ecrit@test.fr', () => q(`update public.club_membres set fiche_flore = true, code_promo = 'lea-flore' where id = $1`, [L]));
  e = (await comme('lea@club.test', () => q(`select public.club_espace_lire() r`)))[0].r;
  vrai(e.membre.fiche_membre && e.membre.fiche_flore && e.membre.code_promo === 'LEA-FLORE', 'double accord et code promo visibles dans son espace');

  // Jeu concours
  vrai(!!(await erreur('lea@club.test', () => q(`select public.club_demande_envoyer('jeu_concours', '<script>', null, null)`))), 'description avec balise refusée');
  await comme('lea@club.test', () => q(`select public.club_demande_envoyer('jeu_concours', 'Jeu concours en story avec ma communauté.', 'instagram', null)`));
  vrai(!!(await erreur('lea@club.test', () => q(`select public.club_demande_envoyer('jeu_concours', 'Un deuxième jeu concours.', null, null)`))), 'un seul jeu concours par membre');
  await comme('lea@club.test', () => q(`select public.club_demande_envoyer('collab', 'Un reel recette avec FLORE identifié.', 'instagram', null)`));
  const jeu = (await q(`select id from public.club_demandes where type = 'jeu_concours'`))[0].id;
  vrai(!!(await erreur('lea@club.test', () => q(`select public.club_gagnant($1, 'Paul', 'Gagnant', 'paul@test.fr')`, [jeu]))), 'gagnant impossible avant acceptation');
  vrai(!!(await erreur('lea@club.test', () => q(`select public.club_demande_decider($1, 'acceptee')`, [jeu]))), 'le membre ne s\'accepte pas lui-même');
  await comme('ec-ecrit@test.fr', () => q(`select public.club_demande_decider($1, 'acceptee', 'Top, lance-le quand tu veux !')`, [jeu]));
  await comme('lea@club.test', () => q(`select public.club_gagnant($1, 'Paul', 'Gagnant', 'Paul@Test.fr')`, [jeu]));
  const g = (await q(`select i.* from public.club_demandes d join public.invites i on i.id = d.gagnant_invite_id where d.id = $1`, [jeu]))[0];
  vrai(g && g.places === 2 && /paul@test\.fr/.test(g.note) && g.confirme === false, 'gagnant : invitation de 2 places à envoyer par FLORE');
  vrai(!!(await erreur('lea@club.test', () => q(`select public.club_gagnant($1, 'Autre', 'Personne', 'a@test.fr')`, [jeu]))), 'gagnant déjà enregistré : pas de second');
  e = (await comme('lea@club.test', () => q(`select public.club_espace_lire() r`)))[0].r;
  vrai(e.demandes.length === 2 && e.demandes.some(d => d.reponse === 'Top, lance-le quand tu veux !' && d.gagnant === 'Paul Gagnant'), 'elle voit la réponse et son gagnant');

  // Retrait : invitation retirée
  await comme('ec-ecrit@test.fr', () => q(`select public.club_decider($1, 'retire')`, [L]));
  vrai((await q(`select count(*)::int n from public.invites where id = $1`, [m.invite_id]))[0].n === 0, 'retirée : ses 2 invitations sont retirées');
  vrai((await comme('lea@club.test', () => q(`select public.club_espace_lire() r`)))[0].r === null, 'retirée : plus d\'espace');
  await comme('ec-ecrit@test.fr', () => q(`select public.club_decider($1, 'accepte')`, [Z]));
  const iz = (await q(`select invite_id from public.club_membres where id = $1`, [Z]))[0].invite_id;
  await q(`delete from public.club_membres where id = $1`, [Z]);
  vrai((await q(`select count(*)::int n from public.invites where id = $1`, [iz]))[0].n === 0, 'fiche supprimée : son invitation aussi');

  await q(`update public.parametres set club_espace_ouvert = false`);
  await q(`delete from public.invites where structure = 'Club Influence'`);
  await q(`delete from public.club_membres where id in ($1, $2)`, [L, Z]);
  await q(`delete from public.acces where email like 'ec-%@test.fr'`);
  await q(`delete from public.membres where email like 'ec-%@test.fr'`);
}
