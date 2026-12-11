// Messages lus et avis supplémentaires (20261213180000)
export default async function ({ q, comme, erreur, vrai, A }) {
  console.log('\nMessages lus et avis e-mail (20261213180000)');
  const d = (await comme('a@test.fr', () => q(`select public.espace_demande('Bonjour, une question sur le gaz') r`)));
  const id = (await q(`select id from public.demandes where exposant_id = $1 order by cree_le desc limit 1`, [A.id]))[0].id;
  await comme('admin@test.fr', () => q(`update public.demandes set reponse = 'Une bouteille de 13 kg au plus.' where id = $1`, [id]));
  vrai((await q(`select lu_le from public.demandes where id = $1`, [id]))[0].lu_le === null, 'réponse non lue au départ');
  vrai((await comme('b@test.fr', () => q(`select public.espace_messages_lus() n`)))[0].n === 0, 'un autre exposant ne marque rien');
  vrai((await comme('a@test.fr', () => q(`select public.espace_messages_lus() n`)))[0].n >= 1, 'l\'exposant marque ses réponses comme lues');
  vrai((await q(`select lu_le from public.demandes where id = $1`, [id]))[0].lu_le !== null, 'lu_le renseigné');
  vrai((await erreur('anon', () => q(`select public.espace_messages_lus()`))) !== null, 'anonyme : aucun droit');
  // Avis : rien tant que l'interrupteur est fermé
  await q(`delete from public.notifications`);
  await q(`update public.exposants set facture_ticket = 'a_faire' where id = $1`, [A.id]);
  await q(`update public.exposants set facture_ticket = 'payee' where id = $1`, [A.id]);
  vrai((await q(`select count(*)::int n from public.notifications`))[0].n === 0, 'interrupteur fermé : aucun avis');
  await q(`update public.parametres set notifications_actives = true`);
  await q(`update public.exposants set facture_ticket = 'a_faire' where id = $1`, [A.id]);
  await q(`update public.exposants set facture_ticket = 'payee' where id = $1`, [A.id]);
  vrai((await q(`select motif from public.notifications where exposant_id = $1`, [A.id]))[0]?.motif === 'place_confirmee', 'place confirmée : un avis en file');
  await q(`delete from public.notifications`);
  const r = (await comme('a@test.fr', () => q(`select public.renfort_demander('equipe', 1, 'Une personne pour le midi') id`)))[0].id;
  await comme('admin@test.fr', () => q(`select public.renfort_traiter($1, false, 'Non')`, [r]));
  vrai((await q(`select motif from public.notifications where exposant_id = $1`, [A.id]))[0]?.motif === 'renfort', 'réponse à un renfort : un avis en file');
  await q(`update public.parametres set notifications_actives = false`);
  await q(`delete from public.notifications`); await q(`delete from public.renforts where exposant_id = $1`, [A.id]);
  await q(`update public.exposants set equipe_max = 2 where id = $1`, [A.id]);
}
