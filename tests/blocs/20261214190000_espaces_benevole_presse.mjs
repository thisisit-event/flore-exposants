// Espaces bénévole et presse (migration 20261214190000_espaces_benevole_presse). Personnes fictives ; base remise en l'état à la fin.
export default async function ({ q, comme, erreur, vrai }) {
  console.log('\nEspaces bénévole et presse (20261214190000)');
  const hook = async e => (await q(`select public.hook_avant_creation_compte($1::jsonb) r`, [JSON.stringify({ user: { email: e } })]))[0].r;
  const P = (await q(`select benevole_espace_ouvert b, presse_espace_ouvert p from public.parametres`))[0];
  vrai(P.b === false && P.p === false, 'par défaut : espaces bénévole et presse fermés');
  for (const [m, r] of [['ebp-equipes@test.fr', 'equipes'], ['ebp-presse@test.fr', 'presse'], ['ebp-lecteur@test.fr', 'equipes']]) {
    await q(`insert into public.membres (email, nom) values ($1, 'Essai')`, [m]);
    await q(`insert into public.acces (email, rubrique, niveau) values ($1, $2, $3)`, [m, r, m === 'ebp-lecteur@test.fr' ? 'lecture' : 'ecriture']);
  }

  // Bénévoles fictifs : une acceptée avec un poste, une candidate, une refusée
  const [eq] = await q(`insert into public.equipes (nom, mission, canal) values ('Accueil essai', 'Accueillir le public', 'Canal 2') returning id`);
  const ids = {};
  for (const [pr, st, mail] of [['Alice', 'accepte', 'alice@benevole.test'], ['Bruno', 'candidat', 'bruno@benevole.test'], ['Chloé', 'refuse', 'chloe@benevole.test']]) {
    const [p] = await q(`insert into public.personnes (prenom, nom, statut, source, majeur, equipe_id, creneaux) values ($1, 'Essai', $2, 'candidature', true, $3, '{sam_matin}') returning id`, [pr, st, eq.id]);
    await q(`insert into public.personnes_coordonnees (personne_id, email, telephone) values ($1, $2, '0600000000')`, [p.id, mail]);
    ids[pr] = p.id;
  }
  const [po] = await q(`insert into public.postes (nom, equipe_id, espace, jour, debut, fin, mission) values ('Accueil entrée', $1, 'accueil', 'samedi', '10:00', '13:00', 'Scanner les billets') returning id`, [eq.id]);
  await q(`insert into public.affectations (poste_id, personne_id) values ($1, $2)`, [po.id, ids.Alice]);

  vrai(!!(await hook('alice@benevole.test')).error, 'fermé : la bénévole ne se connecte pas');
  vrai((await comme('alice@benevole.test', () => q(`select public.benevole_espace_lire() r`)))[0].r === null, 'fermé : rien à lire');
  vrai(!!(await erreur('admin@test.fr', () => q(`update public.parametres set benevole_espace_ouvert = true`))) === false, 'l\'admin ouvre les espaces bénévoles');
  vrai(!(await hook('alice@benevole.test')).error, 'ouvert : la bénévole acceptée se connecte');
  vrai(!!(await hook('bruno@benevole.test')).error && !!(await hook('chloe@benevole.test')).error, 'candidat et refusée : pas de connexion avant validation');
  vrai((await comme('bruno@benevole.test', () => q(`select public.benevole_espace_lire() r`)))[0].r === null, 'candidat : rien à lire');
  let e = (await comme('alice@benevole.test', () => q(`select public.benevole_espace_lire() r`)))[0].r;
  vrai(e.moi.prenom === 'Alice' && e.equipe.nom === 'Accueil essai' && e.equipe.canal === 'Canal 2' && e.postes.length === 1 && e.postes[0].debut === '10:00',
    'acceptée : son équipe, son canal et son poste');
  vrai(!('notes' in e.moi) && !('email' in e.moi), 'aucune note interne dans son espace');

  vrai((await comme('alice@benevole.test', () => q(`select id from public.personnes`))).length === 0, 'aucune lecture directe des personnes');
  vrai(!!(await erreur('alice@benevole.test', () => q(`select public.benevole_profil('{dim_demontage}', null, null, null)`))), 'démontage du dimanche refusé');
  await comme('alice@benevole.test', () => q(`select public.benevole_profil('{sam_apres_midi,sam_soir}', 'm', '06 11 22 33 44', 'Secourisme')`));
  const b = (await q(`select p.creneaux, p.taille, p.competences, p.statut, c.telephone from public.personnes p join public.personnes_coordonnees c on c.personne_id = p.id where p.id = $1`, [ids.Alice]))[0];
  vrai(b.creneaux.join() === 'sam_apres_midi,sam_soir' && b.taille === 'M' && b.telephone === '06 11 22 33 44' && b.statut === 'accepte',
    'il met à jour ses disponibilités sans toucher à son statut');

  // Fil bénévole
  await comme('alice@benevole.test', () => q(`select public.espace_message_envoyer('benevole', 'Je peux venir dès 8h.')`));
  vrai(!!(await erreur('ebp-lecteur@test.fr', () => q(`select public.espace_message_flore('benevole', $1, 'Bonjour')`, [ids.Alice]))), 'lecture seule : ne répond pas');
  vrai((await comme('ebp-lecteur@test.fr', () => q(`select id from public.espaces_messages`))).length === 1, 'rubrique equipes : lit le fil bénévole');
  vrai((await comme('ebp-presse@test.fr', () => q(`select id from public.espaces_messages`))).length === 0, 'rubrique presse : ne lit pas le fil bénévole');
  await comme('ebp-equipes@test.fr', () => q(`select public.espace_message_flore('benevole', $1, 'Parfait, à 8h à l''Entrée 2.')`, [ids.Alice]));
  e = (await comme('alice@benevole.test', () => q(`select public.benevole_espace_lire() r`)))[0].r;
  vrai(e.messages.length === 2 && e.messages[1].auteur === 'flore', 'elle lit la réponse de FLORE');
  vrai((await q(`select count(*)::int n from public.espaces_messages where lu_flore_le is null`))[0].n === 0, 'répondre marque son message comme lu');
  vrai(!!(await erreur('bruno@benevole.test', () => q(`select public.espace_message_envoyer('presse', 'Coucou')`))), 'un bénévole n\'écrit pas dans l\'espace presse');

  // Presse
  await q(`update public.parametres set presse_portail_ouvert = true`);
  const dem = (mail, nom) => q(`select public.presse_demander('Jade', $2, $1, null, 'Le Journal Essai', 'presse_ecrite', 'journaliste', '{accreditation}', 'Reportage sur le festival.', null, null, 1, true, null)`, [mail, nom]);
  await dem('jade@presse.test', 'Essai'); await dem('refus@presse.test', 'Refus');
  await q(`update public.parametres set presse_portail_ouvert = false`);
  const [dj, dr] = (await q(`select id from public.presse_demandes where email in ('jade@presse.test', 'refus@presse.test') order by email`)).map(x => x.id);
  await comme('ebp-presse@test.fr', () => q(`select public.presse_demande_decider($1, 'refusee')`, [dr]));
  vrai(!!(await hook('jade@presse.test')).error, 'presse fermée : pas de connexion');
  await q(`update public.parametres set presse_espace_ouvert = true`);
  vrai(!!(await hook('jade@presse.test')).error && !!(await hook('refus@presse.test')).error, 'ouverte : demande en attente ou refusée, pas de connexion');
  vrai((await comme('jade@presse.test', () => q(`select public.presse_espace_lire() r`)))[0].r === null, 'demande en attente : rien à lire');
  await comme('ebp-presse@test.fr', () => q(`select public.presse_demande_decider($1, 'acceptee')`, [dj]));
  vrai(!(await hook('jade@presse.test')).error, 'demande acceptée : le journaliste se connecte');
  e = (await comme('jade@presse.test', () => q(`select public.presse_espace_lire() r`)))[0].r;
  vrai(e.moi.media === 'Le Journal Essai' && e.demandes.length === 1 && e.demandes[0].statut === 'acceptee' && e.demandes[0].places === 2,
    'il voit sa demande acceptée et son accréditation (lui + 1)');
  vrai(!('reponse_note' in e.demandes[0]) && !('telephone' in e.moi), 'aucune note interne');
  vrai(!!(await erreur('jade@presse.test', () => q(`select public.presse_espace_demander('{interview}', '<b>', null, null, 0)`))), 'sujet avec balise refusé');
  await comme('jade@presse.test', () => q(`select public.presse_espace_demander('{interview}', 'Interview de l''équipe pour un portrait.', 'Morgan', null, 2)`));
  const n = (await q(`select * from public.presse_demandes where email = 'jade@presse.test' order by cree_le desc limit 1`))[0];
  vrai(n.statut === 'nouvelle' && n.media === 'Le Journal Essai' && n.source === 'site' && n.accompagnants === 0, 'nouvelle demande avec son identité, à traiter dans le QG');
  vrai((await comme('jade@presse.test', () => q(`select id from public.presse_demandes`))).length === 0, 'aucune lecture directe des demandes');
  await comme('jade@presse.test', () => q(`select public.espace_message_envoyer('presse', 'À quelle heure arriver ?')`));
  await comme('ebp-presse@test.fr', () => q(`select public.espace_message_flore('presse', 'Jade@Presse.test', 'À 10h30, accueil presse.')`));
  e = (await comme('jade@presse.test', () => q(`select public.presse_espace_lire() r`)))[0].r;
  vrai(e.messages.length === 2 && e.messages[1].texte === 'À 10h30, accueil presse.', 'fil presse : il lit la réponse');
  vrai(!!(await erreur('ebp-equipes@test.fr', () => q(`select public.espace_message_flore('presse', 'jade@presse.test', 'Salut')`))), 'rubrique equipes : n\'écrit pas à la presse');

  // Remise en l'état
  await q(`update public.parametres set benevole_espace_ouvert = false, presse_espace_ouvert = false`);
  await q(`delete from public.espaces_messages`);
  const inv = (await q(`select invite_id from public.presse_demandes where email = 'jade@presse.test' and invite_id is not null`)).map(x => x.invite_id);
  await q(`delete from public.invites where id = any($1)`, [inv]);
  vrai((await q(`select count(*)::int n from public.presse_demandes where email = 'jade@presse.test' and invite_id is not null`))[0].n === 0, 'invitation presse supprimée : le lien se vide, sans blocage');
  await q(`delete from public.presse_echanges where media_id in (select media_id from public.presse_demandes where email = 'jade@presse.test')`);
  const med = (await q(`select distinct media_id from public.presse_demandes where email = 'jade@presse.test' and media_id is not null`)).map(x => x.media_id);
  await q(`delete from public.presse_demandes where email in ('jade@presse.test', 'refus@presse.test')`);
  for (const m of med) await q(`delete from public.presse_medias where id = $1`, [m]);
  await q(`delete from public.affectations where poste_id = $1`, [po.id]);
  await q(`delete from public.postes where id = $1`, [po.id]);
  await q(`delete from public.personnes where id = any($1)`, [Object.values(ids)]);
  await q(`delete from public.equipes where id = $1`, [eq.id]);
  await q(`delete from public.acces where email like 'ebp-%@test.fr'`);
  await q(`delete from public.membres where email like 'ebp-%@test.fr'`);
}
