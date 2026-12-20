// Espace comptable, version rendez-vous : qui répond, piste, source, regroupement, mode de réponse, décision (20261221090000)
export default async function ({ q, comme, erreur, vrai }) {
  console.log('\nEspace comptable, rendez-vous (20261221090000)');
  // Migration rangée dans supabase/en-attente tant que Morgan ne l'a pas validée : sans elle, rien à tester ici
  if (!(await q(`select 1 from information_schema.columns where table_schema = 'public' and table_name = 'questions_compta' and column_name = 'qui'`)).length) {
    console.log('  (en attente : migration pas encore dans supabase/migrations)'); return;
  }
  await q(`insert into public.membres (email, nom) values ('cpt2@test.fr', 'Comptable essai'), ('autre2@test.fr', 'Sans la rubrique')`);
  await q(`insert into public.acces (email, rubrique, niveau) values ('cpt2@test.fr', 'comptable', 'ecriture'), ('autre2@test.fr', 'presse', 'ecriture')`);
  await q(`insert into public.questions_compta (num, theme, question, statut, qui, piste, source) values
           (1, 'TVA', 'Question un', 'a_traiter', 'La comptable', null, null),
           (2, 'TVA', 'Question deux', 'a_confirmer', 'La comptable', 'Nous avons compris que oui.', 'E-mail du 06/10'),
           (3, 'TVA', 'Question trois', 'a_traiter', 'La comptable', null, null),
           (4, 'Gestion', 'Question quatre', 'a_traiter', 'Le président', null, null),
           (5, 'Gestion', 'Question cinq', 'a_traiter', null, null, null)`);

  // Structure : statuts, regroupement, source obligatoire pour une réponse écrite (en super-utilisateur : seule la contrainte refuse)
  const echoue = async (sql) => { try { await q(sql); return false; } catch (e) { return true; } };
  vrai(await echoue(`update public.questions_compta set statut = 'inconnu' where num = 1`), 'statut inconnu refusé');
  vrai(await echoue(`update public.questions_compta set regroupee_avec = 1 where num = 1`), 'une question ne se regroupe pas avec elle-même');
  vrai(await echoue(`update public.questions_compta set reponse_mode = 'ecrit', source = null where num = 5`), 'réponse écrite sans source refusée');
  await q(`update public.questions_compta set regroupee_avec = 1 where num = 3`);

  // La comptable : toujours « espace », jamais de décision, rien sur une question regroupée
  await comme('cpt2@test.fr', () => q(`select public.compta_repondre(1, 'Oui, en franchise.', 'repondu', 'reunion')`));
  let r = (await q(`select statut, reponse, reponse_mode, repondu_par, vu_par_morgan_le from public.questions_compta where num = 1`))[0];
  vrai(r.statut === 'repondu' && r.reponse_mode === 'espace' && r.repondu_par === 'cpt2@test.fr' && !r.vu_par_morgan_le, 'la comptable répond : mode « espace » imposé, pas encore lue par Morgan');
  vrai((await erreur('cpt2@test.fr', () => q(`select public.compta_repondre(4, 'x', 'decision')`))) !== null, 'la comptable ne met pas une question en « décision »');
  vrai((await erreur('cpt2@test.fr', () => q(`select public.compta_repondre(3, 'x', 'repondu')`))) !== null, 'question regroupée : pas de réponse');
  vrai((await erreur('cpt2@test.fr', () => q(`select public.compta_repondre(4, null, 'confirme')`))) !== null, 'rien à confirmer sans piste');
  await comme('cpt2@test.fr', () => q(`select public.compta_repondre(2, null, 'confirme')`));
  r = (await q(`select statut, reponse, reponse_mode from public.questions_compta where num = 2`))[0];
  vrai(r.statut === 'repondu' && r.reponse === 'Nous avons compris que oui.' && r.reponse_mode === 'espace', '« c\'est exact » : la piste devient la réponse');
  await comme('cpt2@test.fr', () => q(`update public.questions_compta set piste = 'pirate', qui = 'pirate' where num = 4`));
  r = (await q(`select piste, qui from public.questions_compta where num = 4`))[0];
  vrai(r.piste === null && r.qui === 'Le président', 'la comptable ne modifie ni la piste ni « qui » directement');
  vrai((await erreur('autre2@test.fr', () => q(`select public.compta_repondre(4, 'x', 'repondu')`))) !== null, 'sans la rubrique : ne répond pas');
  vrai((await erreur('cpt2@test.fr', () => q(`select public.compta_decider(4, 'x')`))) !== null, 'la comptable ne décide pas');

  // L'admin (Morgan) : réunion par défaut, jamais « espace », réponse lue aussitôt
  await comme('admin@test.fr', () => q(`select public.compta_repondre(p_num => 4, p_reponse => 'Dit en rendez-vous.', p_statut => 'decision')`));
  r = (await q(`select statut, reponse, reponse_mode, vu_par_morgan_le from public.questions_compta where num = 4`))[0];
  vrai(r.statut === 'decision' && r.reponse_mode === 'reunion' && r.vu_par_morgan_le, 'Morgan saisit en rendez-vous : mode « reunion », marqué lu, suite à décider');
  vrai((await erreur('admin@test.fr', () => q(`select public.compta_repondre(5, 'x', 'repondu', 'espace')`))) !== null, 'Morgan ne peut pas répondre « dans l\'espace » de la comptable');
  vrai((await erreur('admin@test.fr', () => q(`select public.compta_repondre(5, 'x', 'repondu', 'ecrit')`))) !== null, 'réponse écrite sans source refusée par la fonction');
  await comme('admin@test.fr', () => q(`select public.compta_decider(4, 'On garde la proposition.')`));
  r = (await q(`select statut, decision, decide_le from public.questions_compta where num = 4`))[0];
  vrai(r.statut === 'close' && r.decision === 'On garde la proposition.' && r.decide_le, 'Morgan décide : la question est réglée');
  vrai((await erreur('admin@test.fr', () => q(`select public.compta_decider(3, 'x')`))) !== null, 'pas de décision sur une question regroupée');

  // Anciens appels (3 paramètres nommés) : toujours valables
  await comme('cpt2@test.fr', () => q(`select public.compta_repondre(p_num => 5, p_reponse => null, p_statut => 'en_verification')`));
  vrai((await q(`select statut from public.questions_compta where num = 5`))[0].statut === 'en_verification', 'appel à 3 paramètres (ancien écran) : « je vérifie » enregistré');
  const pa = (await q(`select has_function_privilege('anon', 'public.compta_repondre(integer, text, text, text)', 'execute') a, has_function_privilege('anon', 'public.compta_decider(integer, text)', 'execute') b`))[0];
  vrai(!pa.a && !pa.b, 'anonyme : aucune des deux fonctions');

  await q(`update public.questions_compta set regroupee_avec = null`);
  await q(`delete from public.questions_compta`);
  await q(`delete from public.acces where email in ('cpt2@test.fr', 'autre2@test.fr')`);
  await q(`delete from public.membres where email in ('cpt2@test.fr', 'autre2@test.fr')`);
}
