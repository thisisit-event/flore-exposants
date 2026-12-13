// Prénom et nom du responsable séparés (20261214050000)
export default async function ({ q, comme, vrai, A }) {
  console.log('\nPrénom et nom du responsable (20261214050000)');
  const enreg = (d) => comme('a@test.fr', () => q(`select public.espace_enregistrer('identite', $1)`, [JSON.stringify(d)]));
  const [avant] = await q(`select responsable, responsable_prenom, responsable_nom from public.exposants where id = $1`, [A.id]);
  await enreg({ responsable_prenom: ' Marie Claire ', responsable_nom: 'Dupont' });
  let e = (await q(`select responsable, responsable_prenom, responsable_nom from public.exposants where id = $1`, [A.id]))[0];
  vrai(e.responsable_prenom === 'Marie Claire' && e.responsable_nom === 'Dupont', 'prénom composé et nom gardés tels quels');
  vrai(e.responsable === 'Marie Claire Dupont', 'responsable recomposé par la base');
  await enreg({ responsable: 'Autre Personne' });
  e = (await q(`select responsable, responsable_prenom from public.exposants where id = $1`, [A.id]))[0];
  vrai(e.responsable === 'Autre Personne' && e.responsable_prenom === 'Marie Claire', 'l\'ancien champ seul reste accepté (ancienne version de l\'espace)');
  let refus = false; try { await q(`update public.exposants set responsable_prenom = repeat('x', 61) where id = $1`, [A.id]); } catch (x) { refus = true; }
  vrai(refus, 'prénom limité à 60 caractères');
  await q(`update public.exposants set responsable = $2, responsable_prenom = $3, responsable_nom = $4 where id = $1`, [A.id, avant.responsable, avant.responsable_prenom, avant.responsable_nom]);
}
