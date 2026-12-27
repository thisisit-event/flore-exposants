// Base : ménage de droits inutiles (migration 20261225040000_menage_droits)
export default async function ({ db, q, vrai }) {
  console.log('\nBase : ménage de droits inutiles (20261225040000)');
  const n = async p => (await q(`select count(*)::int n from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and has_table_privilege('authenticated', c.oid, '${p}')`))[0].n;
  vrai(await n('TRUNCATE') + await n('REFERENCES') + await n('TRIGGER') + await n('MAINTAIN') === 0, 'compte connecté : ni vider, ni déclencheur, ni référence, ni entretien sur aucune table');
  await db.exec(`create table public.essai_table (id int); create function public.essai_neuve() returns int language sql as 'select 1'; create function droits.essai_neuve() returns int language sql as 'select 1'`);
  const f = async (r, x) => (await q(`select has_function_privilege('${r}', '${x}', 'EXECUTE') v`))[0].v;
  vrai(!(await f('anon', 'public.essai_neuve()')) && !(await f('authenticated', 'public.essai_neuve()')) && !(await f('anon', 'droits.essai_neuve()')), 'une fonction neuve n\'est ouverte à personne sans « grant »');
  vrai((await q(`select has_table_privilege('authenticated', 'public.essai_table', 'TRUNCATE,REFERENCES,TRIGGER,MAINTAIN') v`))[0].v === false, 'une table neuve ne donne pas ces droits');
  await db.exec('drop table public.essai_table; drop function public.essai_neuve(); drop function droits.essai_neuve()');
  vrai(!(await f('anon', 'prive.fiche_json(uuid)')) && !(await f('anon', 'droits.actions_maj()')) && !(await f('anon', 'droits.questions_compta_maj()')), 'les 3 fonctions internes ne sont plus ouvertes à tous');
}
