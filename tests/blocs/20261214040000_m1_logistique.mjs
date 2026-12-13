// Classement M1 déplacé dans Ma logistique (20261214040000) : même identifiant, sous « Ce que vous apportez », conditionnel.
// La migration est rejouée sur un formulaire d'exemple (celui des tests n'a pas de question M1), puis le formulaire est remis.
export default async function ({ q, vrai, fs }) {
  console.log('\nClassement M1 dans Ma logistique (20261214040000)');
  const sql = fs.readFileSync(new URL('../../supabase/migrations/20261214040000_m1_logistique.sql', import.meta.url), 'utf8');
  const [avant] = await q(`select formulaire::text f from public.parametres`);
  await q(`update public.parametres set formulaire = $1::jsonb`, [JSON.stringify([
    { id: 'guide_lu', section: 'engagements', bloc: 'engagements', type: 'case' },
    { id: 'classement_m1', section: 'engagements', bloc: 'engagements', type: 'case', obligatoire: true, libelle: 'ancien' },
    { id: 'rgpd', section: 'engagements', bloc: 'donnees', type: 'case' },
    { id: 'materiel', section: 'logistique', bloc: 'materiel', type: 'cases' },
    { id: 'apres', section: 'logistique', bloc: 'autre', type: 'texte' }])]);
  await q(sql);
  await q(sql);   // rejouée : aucun doublon
  const ids = (await q(`select array_agg(f ->> 'id' order by n) ids from public.parametres p, jsonb_array_elements(p.formulaire) with ordinality x(f, n)`))[0].ids;
  const m1 = (await q(`select f from public.parametres p, jsonb_array_elements(p.formulaire) f where f ->> 'id' = 'classement_m1'`))[0].f;
  vrai(m1.section === 'logistique' && m1.bloc === 'materiel' && m1.obligatoire === true, 'la question M1 passe dans Ma logistique, bloc matériel');
  vrai(JSON.stringify(m1.si) === JSON.stringify({ champ: 'materiel', contient: ['nappes', 'deco', 'enseigne'] }), 'elle ne s\'affiche que pour nappes, décoration ou enseigne');
  vrai(ids.join(',') === 'guide_lu,rgpd,materiel,classement_m1,apres', 'elle vient juste après « Ce que vous apportez », le reste garde son ordre');
  await q(`update public.parametres set formulaire = $1::jsonb`, [avant.f]);
}
