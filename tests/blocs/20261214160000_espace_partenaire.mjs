// Espace partenaire (migration 20261214160000_espace_partenaire). Partenaires et comptes fictifs ; base remise en l'état à la fin.
export default async function ({ q, comme, erreur, vrai }) {
  console.log('\nEspace partenaire (20261214160000)');
  const hook = async e => (await q(`select public.hook_avant_creation_compte($1::jsonb) r`, [JSON.stringify({ user: { email: e } })]))[0].r;
  await q(`insert into public.partenaires (slug, nom, palier, statut, montant_ht, invitations_quota) values
           ('ep-alpha', 'Alpha Essai', 'officiel', 'signe', 4000, 4), ('ep-beta', 'Beta Essai', 'digital', 'signe', 1000, 2)`);
  const [A, B] = (await q(`select id from public.partenaires where slug in ('ep-alpha', 'ep-beta') order by slug`)).map(x => x.id);
  await q(`insert into public.membres (email, nom) values ('ep-ecrit@test.fr', 'Partenaires écriture'), ('ep-lit@test.fr', 'Partenaires lecture')`);
  await q(`insert into public.acces (email, rubrique, niveau) values ('ep-ecrit@test.fr', 'partenaires', 'ecriture'), ('ep-lit@test.fr', 'partenaires', 'lecture')`);

  // Accès : admin complet seul, fermé par défaut
  vrai(!!(await erreur('ep-ecrit@test.fr', () => q(`update public.partenaires set emails_acces = array['x@alpha.fr'], acces_ouvert = true where id = $1`, [A]))),
       'un membre en écriture n\'ouvre pas l\'espace d\'un partenaire');
  await comme('admin@test.fr', () => q(`update public.partenaires set emails_acces = array[' Lea@Alpha.fr '] where id = $1`, [A]));
  vrai((await q(`select emails_acces from public.partenaires where id = $1`, [A]))[0].emails_acces[0] === 'lea@alpha.fr', 'adresse remise en minuscules');
  vrai(!!(await hook('lea@alpha.fr')).error, 'accès fermé : la connexion est refusée');
  vrai((await comme('lea@alpha.fr', () => q(`select public.partenaire_espace_lire() r`)))[0].r === null, 'accès fermé : rien à lire');
  await comme('admin@test.fr', () => q(`update public.partenaires set acces_ouvert = true where id = $1`, [A]));
  vrai(!(await hook('lea@alpha.fr')).error, 'accès ouvert : la connexion est permise');
  vrai(!!(await erreur('admin@test.fr', () => q(`update public.partenaires set emails_acces = array['lea@alpha.fr'] where id = $1`, [B]))), 'une adresse ne sert qu\'à un partenaire');
  await comme('admin@test.fr', () => q(`update public.partenaires set emails_acces = array['tom@beta.fr'], acces_ouvert = true where id = $1`, [B]));

  // Données du QG : livrables, documents partagés ou non, invitations
  await q(`insert into public.livrables (partenaire_id, code, libelle, categorie, echeance, statut, note) values
           ($1, 'ep-1', 'Logo sur l''affiche', 'Affiche', '2027-02-01', 'a_faire', 'NOTE INTERNE'), ($1, 'ep-2', 'Ancien', 'Site', null, 'sans_objet', null),
           ($2, 'ep-3', 'Post Beta', 'Instagram', '2027-01-10', 'fait', null)`, [A, B]);
  await q(`insert into public.partenaires_docs (partenaire_id, type, titre, html, partage) values
           ($1, 'contrat', 'Contrat Alpha', '<p>Contrat</p>', true), ($1, 'proposition', 'Brouillon interne', '<p>Secret</p>', false), ($2, 'contrat', 'Contrat Beta', '<p>Beta</p>', true)`, [A, B]);
  const lu = (await comme('lea@alpha.fr', () => q(`select public.partenaire_espace_lire() r`)))[0].r;
  vrai(lu.partenaire.nom === 'Alpha Essai' && Number(lu.partenaire.montant_ht) === 4000, 'le partenaire voit sa fiche et son propre montant');
  vrai(lu.livrables.length === 1 && lu.livrables[0].libelle === 'Logo sur l\'affiche' && !('note' in lu.livrables[0]), 'ses livrables seulement, sans note interne ni « sans objet »');
  vrai(lu.documents.length === 1 && lu.documents[0].titre === 'Contrat Alpha', 'seulement ses documents partagés');
  const docs = await q(`select id, titre from public.partenaires_docs where partenaire_id in ($1, $2)`, [A, B]);
  const id = t => docs.find(d => d.titre === t).id;
  vrai((await comme('lea@alpha.fr', () => q(`select public.partenaire_doc_lire($1) r`, [id('Contrat Alpha')])))[0].r.html === '<p>Contrat</p>', 'il ouvre son contrat partagé');
  vrai((await comme('lea@alpha.fr', () => q(`select public.partenaire_doc_lire($1) r`, [id('Brouillon interne')])))[0].r === null, 'pas un document non partagé');
  vrai((await comme('lea@alpha.fr', () => q(`select public.partenaire_doc_lire($1) r`, [id('Contrat Beta')])))[0].r === null, 'pas le document d\'un autre partenaire');
  vrai(!!(await erreur('lea@alpha.fr', () => q(`select id from public.partenaires`))) || (await comme('lea@alpha.fr', () => q(`select id from public.partenaires`))).length === 0, 'aucune lecture directe des partenaires');
  vrai((await comme('lea@alpha.fr', () => q(`select id from public.partenaires_messages`))).length === 0, 'aucune lecture directe des messages');
  vrai((await comme('lea@alpha.fr', () => q(`select id from public.exposants`))).length === 0, 'aucun exposant visible');

  // Échanges
  await comme('lea@alpha.fr', () => q(`select public.partenaire_message_envoyer('Bonjour, voici notre logo en lien.')`));
  vrai((await comme('ep-lit@test.fr', () => q(`select auteur, lu_flore_le from public.partenaires_messages where partenaire_id = $1`, [A]))).length === 1, 'le QG lit le message');
  vrai(!!(await erreur('ep-lit@test.fr', () => q(`select public.partenaire_message_flore($1, 'Réponse')`, [A]))), 'lecture : ne répond pas');
  await comme('ep-ecrit@test.fr', () => q(`select public.partenaire_message_flore($1, 'Merci, bien reçu.')`, [A]));
  const fil = (await comme('lea@alpha.fr', () => q(`select public.partenaire_espace_lire() r`)))[0].r.messages;
  vrai(fil.length === 2 && fil[0].lu === true && fil[1].auteur === 'flore', 'fil complet, message du partenaire marqué lu par FLORE');
  vrai((await comme('tom@beta.fr', () => q(`select public.partenaire_espace_lire() r`)))[0].r.messages.length === 0, 'Beta ne voit pas les échanges d\'Alpha');

  // Infos et invités
  await comme('lea@alpha.fr', () => q(`select public.partenaire_infos('alpha.fr', '@alpha', 'Une belle marque.')`));
  vrai((await q(`select donnees -> 'espace' ->> 'site' s from public.partenaires where id = $1`, [A]))[0].s === 'https://alpha.fr', 'liens enregistrés dans la fiche du QG');
  vrai(!!(await erreur('lea@alpha.fr', () => q(`select public.partenaire_infos('javascript:alert(1)', null, null)`))), 'lien douteux refusé');
  const inv = (await comme('lea@alpha.fr', () => q(`select public.partenaire_invite_ajouter('Julie Gagnante', 2, 'Jeu concours') r`)))[0].r;
  const i = (await q(`select * from public.invites where id = $1`, [inv.id]))[0];
  vrai(i.type === 'partenaire' && i.partenaire_id === A && i.places === 2, 'invité rangé dans les invitations du QG');
  await comme('lea@alpha.fr', () => q(`select public.partenaire_invite_ajouter('Paul Second', 2)`));
  vrai(/Quota/i.test(await erreur('lea@alpha.fr', () => q(`select public.partenaire_invite_ajouter('Trop Loin', 1)`))), 'au-delà du quota du contrat : refusé');
  vrai(!!(await erreur('tom@beta.fr', () => q(`select public.partenaire_invite_retirer($1)`, [inv.id]))), 'Beta ne retire pas un invité d\'Alpha');
  await comme('lea@alpha.fr', () => q(`select public.partenaire_invite_retirer($1)`, [inv.id]));
  vrai((await q(`select count(*)::int n from public.invites where partenaire_id = $1`, [A]))[0].n === 1, 'invité retiré');
  vrai(!!(await erreur(null, () => q(`select public.partenaire_espace_lire()`))), 'anon : rien');

  await q(`delete from public.invites where partenaire_id in ($1, $2)`, [A, B]);
  await q(`delete from public.partenaires where id in ($1, $2)`, [A, B]);
  await q(`delete from public.acces where email like 'ep-%@test.fr'`);
  await q(`delete from public.membres where email like 'ep-%@test.fr'`);
}
