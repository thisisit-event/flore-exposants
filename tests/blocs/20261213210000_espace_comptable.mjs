// Espace « Comptable » : questions de FLORE, réponses de la comptable (20261213210000)
export default async function ({ q, comme, erreur, vrai }) {
  console.log('\nEspace comptable (20261213210000)');
  vrai((await q(`select 'comptable' = any (droits.rubriques_qg()) ok`))[0].ok === true, 'rubrique comptable déclarée');
  await q(`insert into public.membres (email, nom) values ('cpt@test.fr', 'Comptable essai'), ('cpt-lit@test.fr', 'Comptable lecture'), ('sans@test.fr', 'Sans accès')`);
  await q(`insert into public.acces (email, rubrique, niveau) values ('cpt@test.fr', 'comptable', 'ecriture'), ('cpt-lit@test.fr', 'comptable', 'lecture'), ('sans@test.fr', 'presse', 'ecriture')`);
  await q(`insert into public.questions_compta (num, theme, question, enjeu, echeance, priorite) values
           (1, 'TVA', 'Question un', 'jusqu''à 2 270 €', '2026-12-31', 1), (2, 'Bilan', 'Question deux', null, null, 3)`);

  // Lecture
  vrai((await comme('cpt@test.fr', () => q(`select num from public.questions_compta`))).length === 2, 'la comptable lit les questions');
  vrai((await comme('sans@test.fr', () => q(`select num from public.questions_compta`))).length === 0, 'un membre sans la rubrique ne lit rien');
  vrai((await comme('a@test.fr', () => q(`select num from public.questions_compta`))).length === 0, 'un exposant ne lit rien');
  // compta_repondre a pris un 4e paramètre (p_mode) avec 20261221090000 : on vérifie la signature présente
  const sig = (await q(`select coalesce(to_regprocedure('public.compta_repondre(integer, text, text, text)'), to_regprocedure('public.compta_repondre(integer, text, text)'))::text s`))[0].s;
  const pa = (await q(`select has_table_privilege('anon', 'public.questions_compta', 'select') s, has_function_privilege('anon', $1, 'execute') f`, [sig]))[0];
  vrai(!pa.s && !pa.f && (await erreur(null, () => q(`select num from public.questions_compta`))) !== null, 'anonyme : aucun droit (table et fonction)');
  vrai((await comme('cpt@test.fr', () => q(`select count(*)::int n from public.exposants`)))[0].n === 0, 'la comptable ne voit aucun exposant');

  // Écriture directe interdite, sauf admin
  await comme('cpt@test.fr', () => q(`update public.questions_compta set question = 'pirate' where num = 1`));
  vrai((await q(`select question from public.questions_compta where num = 1`))[0].question === 'Question un', 'la comptable ne modifie pas une question directement');
  vrai((await erreur('cpt@test.fr', () => q(`insert into public.questions_compta (num, theme, question) values (9, 'x', 'y')`))) !== null, 'la comptable n\'ajoute pas de question');

  // Répondre
  vrai((await erreur('cpt@test.fr', () => q(`select public.compta_repondre(1, '  ', 'repondu')`))) !== null, 'réponse vide refusée');
  vrai((await erreur('cpt-lit@test.fr', () => q(`select public.compta_repondre(1, 'Oui', 'repondu')`))) !== null, 'accès en lecture : ne répond pas');
  vrai((await erreur('sans@test.fr', () => q(`select public.compta_repondre(1, 'Oui', 'repondu')`))) !== null, 'sans la rubrique : ne répond pas');
  vrai((await erreur('a@test.fr', () => q(`select public.compta_repondre(1, 'Oui', 'repondu')`))) !== null, 'un exposant ne répond pas');
  await comme('cpt@test.fr', () => q(`select public.compta_repondre(2, null, 'en_verification')`));
  let r = (await q(`select statut, reponse, repondu_par from public.questions_compta where num = 2`))[0];
  vrai(r.statut === 'en_verification' && r.reponse === null && r.repondu_par === 'cpt@test.fr', '« je vérifie » sans note : enregistré');
  await comme('cpt@test.fr', () => q(`select public.compta_repondre(1, 'Oui, la franchise continue.', 'repondu')`));
  r = (await q(`select statut, reponse, repondu_le, vu_par_morgan_le from public.questions_compta where num = 1`))[0];
  vrai(r.statut === 'repondu' && r.reponse === 'Oui, la franchise continue.' && r.repondu_le && !r.vu_par_morgan_le, 'réponse enregistrée, pas encore vue');

  // Vu et clôture : Morgan seulement
  vrai((await erreur('cpt@test.fr', () => q(`select public.compta_question_vue(1, true)`))) !== null, 'la comptable ne clôt pas');
  await comme('admin@test.fr', () => q(`select public.compta_question_vue(1, true)`));
  r = (await q(`select statut, vu_par_morgan_le from public.questions_compta where num = 1`))[0];
  vrai(r.statut === 'close' && r.vu_par_morgan_le, 'Morgan marque vu et clôt');
  vrai((await erreur('cpt@test.fr', () => q(`select public.compta_repondre(1, 'Encore', 'repondu')`))) !== null, 'une question close ne se rouvre pas par la comptable');

  await q(`delete from public.questions_compta`);
  await q(`delete from public.acces where email in ('cpt@test.fr', 'cpt-lit@test.fr', 'sans@test.fr')`);
  await q(`delete from public.membres where email in ('cpt@test.fr', 'cpt-lit@test.fr', 'sans@test.fr')`);
}
