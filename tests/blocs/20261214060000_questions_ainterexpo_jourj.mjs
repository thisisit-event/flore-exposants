// Questions Ainterexpo ajoutées (20261214060000) : trois lignes, rejouable sans doublon, journalisées au nom de Claude.
export default async function ({ q, vrai, fs }) {
  console.log('\nQuestions Ainterexpo du jour J (20261214060000)');
  const sql = fs.readFileSync(new URL('../../supabase/migrations/20261214060000_questions_ainterexpo_jourj.sql', import.meta.url), 'utf8');
  await q(`delete from public.questions_site where num in (55, 56, 57)`);
  await q(sql);
  await q(sql);
  const n = (await q(`select count(*)::int n from public.questions_site where num in (55, 56, 57)`))[0].n;
  vrai(n === 3, 'les trois questions sont ajoutées une seule fois');
  const t = (await q(`select array_agg(distinct theme) t from public.questions_site where num in (55, 56, 57)`))[0].t;
  vrai(t.length === 1 && t[0] === 'Montage et services', 'elles sont rangées dans Montage et services');
  const j = (await q(`select count(*)::int n from public.ainterexpo_journal where table_nom = 'questions_site' and ligne in ('55', '56', '57') and champ = '(ajout)' and par = 'claude'`))[0].n;
  vrai(j >= 3, 'l\'ajout est tracé au nom de Claude');
  await q(`delete from public.questions_site where num in (55, 56, 57)`);
}
