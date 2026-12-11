// Ma logistique (20261213160000) : une personne ou un véhicule de plus se demande avec une raison, FLORE accorde ou refuse
export default async function ({ q, comme, erreur, vrai, A }) {
  console.log('\nRenforts logistique : demande justifiée, accord du comité (20261213160000)');
  const enreg = (d) => comme('a@test.fr', () => q(`select public.espace_enregistrer('logistique', $1)`, [JSON.stringify(d)]));
  const plafonds = async () => (await q(`select equipe_max, vehicules_max from public.exposants where id = $1`, [A.id]))[0];
  let p = await plafonds();
  vrai(p.equipe_max >= 2 && p.vehicules_max >= 1, 'plafonds par défaut : 2 personnes, 1 véhicule');
  await q(`update public.exposants set equipe_max = 2, vehicules_max = 1, vehicules = '[]', equipe = '[]' where id = $1`, [A.id]);
  let m = await erreur('a@test.fr', () => q(`select public.espace_enregistrer('logistique', $1)`, [JSON.stringify({ vehicules: [{ type: 'Utilitaire', plaque: 'AB-123-CD' }, { type: 'Voiture', plaque: 'EF-456-GH' }] })]));
  vrai(m && /1 véhicule/.test(m), 'un second véhicule est refusé sans accord : ' + m);
  vrai((await erreur('a@test.fr', () => q(`select public.renfort_demander('vehicule', 1, 'ok')`))) !== null, 'une raison trop courte est refusée');
  const id = (await comme('a@test.fr', () => q(`select public.renfort_demander('vehicule', 1, 'Un camion frigorifique en plus de la voiture') id`)))[0].id;
  vrai(!!id, 'l\'exposant demande un véhicule de plus, avec sa raison');
  vrai((await erreur('a@test.fr', () => q(`select public.renfort_demander('vehicule', 1, 'Encore un autre véhicule')`))) !== null, 'une seule demande en attente par objet');
  vrai((await erreur('a@test.fr', () => q(`select public.renfort_traiter($1, true)`, [id]))) !== null, 'l\'exposant ne s\'accorde pas sa propre demande');
  vrai((await erreur('a@test.fr', () => q(`update public.exposants set vehicules_max = 4 where id = $1`, [A.id]).then(async () => {
    if ((await plafonds()).vehicules_max === 4) throw new Error('modifié'); return null; }))) === null || (await plafonds()).vehicules_max === 1, 'l\'exposant ne relève pas son plafond lui-même');
  vrai((await plafonds()).vehicules_max === 1, 'plafond inchangé après la tentative de l\'exposant');
  const vu = await comme('b@test.fr', () => q(`select id from public.renforts where id = $1`, [id]));
  vrai(vu.length === 0, 'un autre exposant ne voit pas la demande');
  vrai((await comme('a@test.fr', () => q(`select statut from public.renforts where id = $1`, [id])))[0].statut === 'en_attente', 'l\'exposant voit sa demande en attente');
  await comme('admin@test.fr', () => q(`select public.renfort_traiter($1, true, 'Accordé, garez-le côté quai')`, [id]));
  vrai((await plafonds()).vehicules_max === 2, 'accordé : 2 véhicules autorisés');
  await enreg({ vehicules: [{ type: 'Utilitaire', plaque: 'AB-123-CD' }, { type: 'Voiture', plaque: 'EF-456-GH' }] });
  vrai((await q(`select jsonb_array_length(vehicules) n from public.exposants where id = $1`, [A.id]))[0].n === 2, 'le second véhicule s\'enregistre');
  vrai((await erreur('admin@test.fr', () => q(`select public.renfort_traiter($1, false)`, [id]))) !== null, 'une demande traitée ne se retraite pas');
  const id2 = (await comme('a@test.fr', () => q(`select public.renfort_demander('equipe', 1, 'Une troisième personne pour le service du midi') id`)))[0].id;
  await comme('admin@test.fr', () => q(`select public.renfort_traiter($1, false, 'Deux personnes suffisent sur 3 x 2 m')`, [id2]));
  vrai((await plafonds()).equipe_max === 2, 'refusé : le plafond de l\'équipe ne bouge pas');
  vrai((await erreur('anon', () => q(`select public.renfort_demander('equipe', 1, 'Anonyme pirate')`))) !== null, 'anonyme : aucun droit');
  await q(`delete from public.renforts where exposant_id = $1`, [A.id]);
  await q(`update public.exposants set vehicules = '[]', vehicules_max = 1, equipe_max = 2 where id = $1`, [A.id]);
}
