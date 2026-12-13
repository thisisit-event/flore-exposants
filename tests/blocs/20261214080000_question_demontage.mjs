// Question 40 (démontage) reformulée : samedi 22h-minuit, jamais le dimanche ; une réponse déjà donnée n'est jamais réécrite.
export default async function ({ q, vrai, fs }) {
  console.log('\nQuestion Ainterexpo du démontage (20261214080000)');
  const sql = fs.readFileSync(new URL('../../supabase/migrations/20261214080000_question_demontage.sql', import.meta.url), 'utf8');
  const avant = await q(`select * from public.questions_site where num = 40`);
  if (!avant.length) await q(`insert into public.questions_site (num, theme, question, ordre) values (40, 'Montage et services', 'Démontage ?', 400)`);
  await q(`update public.questions_site set reponse = null where num = 40`);
  await q(sql);
  const r = (await q(`select question, ce_qu_on_sait from public.questions_site where num = 40`))[0];
  vrai(/22h et minuit/.test(r.question) && /aucun démontage le 18\/04/.test(r.question), 'la question 40 demande de confirmer samedi 22h-minuit');
  vrai(/Pas de dimanche/.test(r.ce_qu_on_sait), 'ce qu\'on sait : pas de dimanche');
  await q(`update public.questions_site set reponse = 'ok', question = 'garde' where num = 40`);
  await q(sql);
  vrai((await q(`select question from public.questions_site where num = 40`))[0].question === 'garde', 'une question déjà répondue n\'est pas réécrite');
  if (!avant.length) await q(`delete from public.questions_site where num = 40`);
  else await q(`update public.questions_site set question = $1, ce_qu_on_sait = $2, reponse = $3 where num = 40`, [avant[0].question, avant[0].ce_qu_on_sait, avant[0].reponse]);
}
