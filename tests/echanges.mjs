// Tests de la migration exposants_echanges : fil « Échanges », questions par champ, avis e-mail, BP L10.
// Appelé par base.mjs (mêmes aides, même base PGlite, données fictives).
export default async function ({ db, q, comme, erreur, vrai }) {
  console.log('\nÉchanges, questions par champ, avis e-mail et BP L10 (migration exposants_echanges)');
  const [A] = await q(`select id from public.exposants where slug = 'test-a'`);
  const [B] = await q(`insert into public.exposants (slug, emails_acces, nom_affiche, espace, acces_ouvert) values ('echange-b', array['eb@test.fr'], 'Stand Échange B', 'boutique', true) returning id`);

  // ---------------------------------------------------------------- 1. Échanges notés
  let r = await comme('equipe@test.fr', () => q(`insert into public.echanges (exposant_id, type, texte, par) values ($1, 'appel', '  Appel : rappeler lundi  ', 'pirate@test.fr') returning *`, [A.id]));
  vrai(r[0].par === 'equipe@test.fr' && r[0].texte === 'Appel : rappeler lundi' && r[0].type === 'appel', 'l\'équipe en écriture note un appel ; auteur imposé par la base, texte nettoyé');
  const ech = r[0];
  vrai((await q(`select count(*)::int n from public.journal where exposant_id = $1 and section = 'echanges' and action = 'ajout'`, [A.id]))[0].n === 1, 'échange noté au journal');
  vrai(!!(await erreur('equipe@test.fr', () => q(`insert into public.echanges (exposant_id, type) values ($1, 'pigeon')`, [A.id]))), 'type d\'échange inconnu refusé');
  vrai(!!(await erreur('equipe@test.fr', () => q(`insert into public.echanges (exposant_id, le) values ($1, now() + interval '3 days')`, [A.id]))), 'échange daté dans le futur refusé');
  vrai(!!(await erreur('equipe@test.fr', () => q(`insert into public.echanges (exposant_id, texte) values ($1, $2)`, [A.id, 'x'.repeat(1001)]))), 'note de plus de 1 000 caractères refusée');
  r = await comme('equipe@test.fr', () => q(`insert into public.echanges (exposant_id, type, le) values ($1, 'rendez_vous', now() - interval '2 days') returning le`, [A.id]));
  vrai(new Date(r[0].le) < new Date(Date.now() - 86400000), 'un échange passé se note à sa date');
  vrai(!!(await erreur('comite@test.fr', () => q(`insert into public.echanges (exposant_id) values ($1)`, [A.id]))), 'lecture seule : ne note pas d\'échange');
  vrai((await comme('comite@test.fr', () => q(`select id from public.echanges`))).length === 2, 'lecture seule : voit les échanges');
  vrai((await comme('a@test.fr', () => q(`select id from public.echanges`))).length === 0, 'l\'exposant ne voit jamais les échanges notés');
  vrai((await comme('plan@test.fr', () => q(`select id from public.echanges`))).length === 0, 'sans accès aux exposants : aucun échange visible');
  vrai(!!(await erreur('a@test.fr', () => q(`insert into public.echanges (exposant_id) values ($1)`, [A.id]))), 'l\'exposant n\'écrit pas d\'échange');
  vrai(!!(await erreur('equipe@test.fr', () => q(`update public.echanges set texte = 'réécrit' where id = $1`, [ech.id]))), 'un échange ne se modifie pas');
  vrai((await comme('comite@test.fr', () => db.query(`delete from public.echanges where id = $1`, [ech.id]))).affectedRows === 0, 'lecture seule : ne supprime pas un échange');
  vrai((await comme('equipe@test.fr', () => db.query(`delete from public.echanges where id = $1`, [ech.id]))).affectedRows === 1, 'l\'auteur supprime son échange');
  await q(`insert into public.echanges (exposant_id, type, par) values ($1, 'sms', 'autre@test.fr')`, [A.id]);
  const [autre] = await q(`select id, par from public.echanges where type = 'sms'`);
  vrai((await comme('equipe@test.fr', () => db.query(`delete from public.echanges where id = $1`, [autre.id]))).affectedRows === 0, 'on ne supprime pas l\'échange d\'un autre membre');
  vrai((await comme('admin@test.fr', () => db.query(`delete from public.echanges where id = $1`, [autre.id]))).affectedRows === 1, 'l\'admin complet supprime n\'importe quel échange');
  await q(`delete from public.exposants where slug = 'echange-temp'`);
  const [T] = await q(`insert into public.exposants (slug, nom_affiche) values ('echange-temp', 'Structure temporaire') returning id`);
  await comme('equipe@test.fr', () => q(`insert into public.echanges (exposant_id) values ($1)`, [T.id]));
  await q(`delete from public.exposants where id = $1`, [T.id]);
  vrai((await q(`select count(*)::int n from public.echanges where exposant_id = $1`, [T.id]))[0].n === 0, 'structure supprimée : ses échanges partent avec elle');

  // ---------------------------------------------------------------- 2. Questions par champ et annulation d'une relance
  r = await comme('equipe@test.fr', () => q(`insert into public.relances (exposant_id, motif, section, champ, message) values ($1, 'autre', 'coordonnees', 'siret', 'Pouvez-vous indiquer votre SIRET ?') returning *`, [A.id]));
  vrai(r[0].champ === 'siret' && r[0].par === 'equipe@test.fr', 'question sur un champ précis enregistrée');
  const question = r[0];
  vrai(!!(await erreur('equipe@test.fr', () => q(`insert into public.relances (exposant_id, section, champ, message) values ($1, 'coordonnees', 'SIRET <b>', 'x')`, [A.id]))), 'nom de champ invalide refusé');
  vrai(!!(await erreur('equipe@test.fr', () => q(`insert into public.relances (exposant_id, section, champ) values ($1, 'coordonnees', 'siret')`, [A.id]))), 'une question sur un champ a toujours un message');
  r = await comme('a@test.fr', () => q(`select public.espace_lire() f`));
  const vue = r[0].f.relances.find(x => x.id === question.id);
  vrai(!!vue && vue.champ === 'siret' && vue.section === 'coordonnees' && vue.message.includes('SIRET'), 'l\'exposant reçoit la question avec le champ visé (affichée à côté du champ)');
  vrai(!('par' in vue), 'l\'exposant ne voit pas qui a posé la question');
  r = await comme('eb@test.fr', () => q(`select public.espace_lire() f`));
  vrai(!r[0].f.relances.some(x => x.id === question.id), 'la question de A n\'apparaît pas chez B');
  // Relance par e-mail notée puis annulée par son auteur
  r = await comme('equipe@test.fr', () => q(`insert into public.relances (exposant_id, motif, objet) values ($1, 'sans_nouvelles', 'Objet') returning id`, [A.id]));
  const rel = r[0];
  vrai((await comme('comite@test.fr', () => db.query(`delete from public.relances where id = $1`, [rel.id]))).affectedRows === 0, 'lecture seule : n\'annule pas une relance');
  vrai((await comme('equipe@test.fr', () => db.query(`delete from public.relances where id = $1`, [rel.id]))).affectedRows === 1, 'l\'auteur annule sa relance dans l\'heure');
  const [vieille] = await comme('equipe@test.fr', () => q(`insert into public.relances (exposant_id, motif) values ($1, 'autre') returning id`, [A.id]));
  await q(`update public.relances set le = now() - interval '2 hours' where id = $1`, [vieille.id]);
  vrai((await comme('equipe@test.fr', () => db.query(`delete from public.relances where id = $1`, [vieille.id]))).affectedRows === 0, 'après une heure, la relance ne s\'annule plus');
  const [dAutre] = await q(`insert into public.relances (exposant_id, motif) values ($1, 'autre') returning id`, [A.id]);
  await q(`update public.relances set par = 'autre@test.fr' where id = $1`, [dAutre.id]);
  vrai((await comme('equipe@test.fr', () => db.query(`delete from public.relances where id = $1`, [dAutre.id]))).affectedRows === 0, 'on n\'annule pas la relance d\'un autre membre');
  vrai((await comme('a@test.fr', () => db.query(`delete from public.relances where id = $1`, [question.id]))).affectedRows === 0, 'l\'exposant ne supprime pas une question');

  // ---------------------------------------------------------------- 3. Avis e-mail
  vrai((await q(`select notifications_actives v from public.parametres`))[0].v === false, 'avis e-mail désactivés par défaut');
  vrai((await q(`select count(*)::int n from public.notifications`))[0].n === 0, 'avis désactivés : rien en file malgré la question posée');
  vrai(!!(await erreur('equipe@test.fr', () => q(`update public.parametres set notifications_actives = true`))) ||
    (await q(`select notifications_actives v from public.parametres`))[0].v === false, 'l\'équipe ne peut pas activer les avis');
  await comme('admin@test.fr', () => q(`update public.parametres set notifications_actives = true`));
  vrai((await q(`select notifications_actives v from public.parametres`))[0].v === true, 'l\'admin complet active les avis');
  const [dm] = await q(`insert into public.demandes (exposant_id, texte) values ($1, 'Question fictive de l''exposant') returning id`, [A.id]);
  vrai((await q(`select count(*)::int n from public.notifications`))[0].n === 0, 'un message de l\'exposant ne déclenche aucun avis');
  await comme('equipe@test.fr', () => q(`update public.demandes set reponse = 'Réponse fictive' where id = $1`, [dm.id]));
  let file = await q(`select exposant_id, motif from public.notifications where envoye_le is null`);
  vrai(file.length === 1 && file[0].exposant_id === A.id && file[0].motif === 'reponse', 'réponse de FLORE : un avis en file');
  await comme('equipe@test.fr', () => q(`insert into public.relances (exposant_id, section, message) values ($1, 'logistique', 'Pouvez-vous compléter votre logistique ?')`, [A.id]));
  await comme('equipe@test.fr', () => q(`update public.exposants set message_flore = 'Message fictif' where id = $1`, [A.id]));
  vrai((await q(`select count(*)::int n from public.notifications where exposant_id = $1 and envoye_le is null`, [A.id]))[0].n === 1, 'plusieurs écrits de FLORE : un seul avis en attente par exposant');
  await comme('equipe@test.fr', () => q(`insert into public.relances (exposant_id, motif, objet) values ($1, 'sans_nouvelles', 'Relance e-mail')`, [B.id]));
  vrai((await q(`select count(*)::int n from public.notifications where exposant_id = $1`, [B.id]))[0].n === 0, 'une relance par e-mail (sans message) ne crée pas d\'avis');
  await comme('equipe@test.fr', () => q(`update public.exposants set message_flore = 'Message fictif B' where id = $1`, [B.id]));
  vrai((await q(`select motif from public.notifications where exposant_id = $1`, [B.id]))[0]?.motif === 'message_flore', 'message en haut de son espace : avis en file');
  vrai((await comme('comite@test.fr', () => q(`select id from public.notifications`))).length === 2, 'l\'équipe voit la file des avis');
  vrai((await comme('a@test.fr', () => q(`select id from public.notifications`))).length === 0, 'l\'exposant ne lit pas la file');
  vrai(!!(await erreur('equipe@test.fr', () => q(`insert into public.notifications (exposant_id, motif) values ($1, 'reponse')`, [A.id]))), 'personne n\'écrit dans la file depuis l\'API');
  vrai(!!(await erreur('admin@test.fr', () => q(`update public.notifications set envoye_le = now()`))), 'personne, même l\'admin, ne marque un avis envoyé depuis l\'API');
  for (const qui of [null, 'a@test.fr', 'equipe@test.fr', 'admin@test.fr']) {
    vrai(!!(await erreur(qui, () => q(`select * from public.notifications_a_envoyer()`))), 'notifications_a_envoyer : refusé à ' + (qui || 'anon'));
    vrai(!!(await erreur(qui, () => q(`select public.notifications_marquer(array[]::uuid[])`))), 'notifications_marquer : refusé à ' + (qui || 'anon'));
  }
  vrai((await q(`select has_function_privilege('service_role', 'public.notifications_a_envoyer()', 'execute') p`))[0].p === true, 'notifications_a_envoyer : réservé à service_role');
  // Envoi (comme l'Edge Function) : un avis par exposant à l'accès ouvert, avec ses adresses
  let lot = await q(`select * from public.notifications_a_envoyer()`);
  vrai(lot.length === 2 && lot.every(l => l.emails.length >= 1 && l.ids.length === 1), 'à envoyer : un avis par exposant, avec ses adresses de connexion');
  await q(`update public.exposants set acces_ouvert = false where id = $1`, [B.id]);
  lot = await q(`select * from public.notifications_a_envoyer()`);
  vrai(lot.length === 1 && lot[0].exposant_id === A.id, 'accès fermé : pas d\'avis (il ne pourrait pas se connecter)');
  await q(`update public.exposants set acces_ouvert = true where id = $1`, [B.id]);
  await q(`select public.notifications_marquer($1, 'SMTP indisponible')`, [lot[0].ids]);
  vrai((await q(`select tentatives, erreur, envoye_le from public.notifications where id = $1`, [lot[0].ids[0]]))[0].tentatives === 1, 'échec d\'envoi : tentative comptée, avis gardé en file');
  await q(`select public.notifications_marquer($1)`, [lot[0].ids]);
  vrai(!!(await q(`select envoye_le from public.notifications where id = $1`, [lot[0].ids[0]]))[0].envoye_le, 'envoi réussi : avis marqué envoyé');
  await comme('equipe@test.fr', () => q(`insert into public.relances (exposant_id, section, message) values ($1, 'documents', 'Pouvez-vous envoyer votre Kbis ?')`, [A.id]));
  lot = await q(`select * from public.notifications_a_envoyer()`);
  vrai(!lot.some(l => l.exposant_id === A.id), 'pas plus d\'un avis toutes les 30 minutes au même exposant');
  await comme('admin@test.fr', () => q(`update public.parametres set notifications_actives = false`));
  vrai((await q(`select * from public.notifications_a_envoyer()`)).length === 0, 'avis désactivés : plus rien à envoyer, même en file');
  await comme('equipe@test.fr', () => q(`update public.demandes set reponse = 'Réponse modifiée' where id = $1`, [dm.id]));
  vrai((await q(`select count(*)::int n from public.notifications where cree_le > now() - interval '1 second' and motif = 'reponse' and envoye_le is null`))[0].n === 0, 'avis désactivés : une nouvelle réponse ne met rien en file');

  // ---------------------------------------------------------------- 4. BP 2027, ligne L10
  await q(`insert into public.budget_lignes (code, bloc, poste, pu_ht, q_objectif, deja, source) values ('L10', 'Recette', 'Emplacement exposant (exemple)', 99, 87, 1234, 'emplacements')
           on conflict (code) do update set deja = 1234`);
  await q(`update public.exposants set facture_ticket = 'a_faire'`);
  vrai(Number((await q(`select deja from public.budget_lignes where code = 'L10'`))[0].deja) === 0, 'L10 : aucune place payée, déjà = 0');
  await comme('equipe@test.fr', () => q(`update public.exposants set facture_ticket = 'envoyee' where id = $1`, [A.id]));
  vrai(Number((await q(`select deja from public.budget_lignes where code = 'L10'`))[0].deja) === 0, 'L10 : un devis envoyé ne compte pas');
  await comme('equipe@test.fr', () => q(`update public.exposants set facture_ticket = 'payee' where id in ($1, $2)`, [A.id, B.id]));
  vrai(Number((await q(`select deja from public.budget_lignes where code = 'L10'`))[0].deja) === 2 * 99, 'L10 : deux places payées = 2 × 99 (mis à jour par l\'équipe exposants, sans droit compta)');
  vrai((await comme('equipe@test.fr', () => q(`select code from public.budget_lignes`))).length === 0, 'l\'équipe exposants ne lit toujours pas le budget');
  await comme('admin@test.fr', () => q(`update public.parametres set prix_ticket_ht = 120`));
  vrai(Number((await q(`select deja from public.budget_lignes where code = 'L10'`))[0].deja) === 240, 'L10 : prix de l\'emplacement changé, montant recalculé');
  await comme('admin@test.fr', () => q(`update public.parametres set prix_ticket_ht = 99`));
  await comme('equipe@test.fr', () => q(`update public.exposants set facture_ticket = 'a_faire' where id = $1`, [B.id]));
  vrai(Number((await q(`select deja from public.budget_lignes where code = 'L10'`))[0].deja) === 99, 'L10 : paiement annulé, montant recalculé');
  await q(`insert into public.budget_lignes (code, bloc, poste, deja) values ('L11', 'Recette', 'Autre ligne (exemple)', 50) on conflict (code) do nothing`);
  await comme('equipe@test.fr', () => q(`update public.exposants set facture_ticket = 'payee' where id = $1`, [B.id]));
  vrai(Number((await q(`select deja from public.budget_lignes where code = 'L11'`))[0].deja) === 50, 'les autres lignes du budget ne sont pas touchées');
  await q(`update public.exposants set facture_ticket = 'a_faire'`);

  // ---------------------------------------------------------------- 5. anon : rien
  for (const t of ['echanges', 'notifications']) {
    vrai(!!(await erreur(null, () => q(`select * from public.${t}`))), `anon ne lit pas ${t}`);
  }
  vrai((await q(`select has_table_privilege('anon', 'public.echanges', 'insert') p`))[0].p === false, 'anon n\'écrit pas dans echanges');
  vrai((await q(`select has_function_privilege('anon', 'public.notifications_marquer(uuid[], text)', 'execute') p`))[0].p === false, 'anon n\'appelle pas notifications_marquer');
}
