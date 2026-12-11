// Choix de l'espace : demande de l'exposant, réponse de FLORE (20261213200000)
export default async function ({ q, comme, erreur, vrai, A }) {
  console.log('\nChoix de l\'espace (20261213200000)');
  const esp = async () => (await q(`select espace, espace_demande, espace_demande_statut s, espace_demande_reponse r from public.exposants where id = $1`, [A.id]))[0];
  const avant = (await esp()).espace;
  await q(`update public.exposants set espace = 'boutique', espace_demande_statut = null where id = $1`, [A.id]);
  vrai((await erreur('a@test.fr', () => q(`select public.espace_demander('boutique', 'x')`))) !== null, 'demander l\'espace où il est déjà : refusé');
  vrai((await erreur('a@test.fr', () => q(`select public.espace_demander('foodtruck', 'x')`))) !== null, 'espace inconnu ou fermé : refusé');
  await comme('a@test.fr', () => q(`select public.espace_demander('jardin', 'Je vends des parts de pizza à manger sur place')`));
  let e = await esp();
  vrai(e.espace === 'boutique' && e.espace_demande === 'jardin' && e.s === 'en_attente', 'demande enregistrée, l\'espace ne change pas encore');
  vrai((await erreur('a@test.fr', () => q(`select public.espace_demander('cocon', 'Autre idée')`))) !== null, 'une seule demande en attente');
  vrai((await erreur('a@test.fr', () => q(`select public.espace_demande_traiter($1, true)`, [A.id]))) !== null, 'l\'exposant ne s\'accorde pas sa demande');
  vrai((await erreur('b@test.fr', () => q(`select public.espace_demande_traiter($1, true)`, [A.id]))) !== null, 'un autre exposant non plus');
  await comme('admin@test.fr', () => q(`select public.espace_demande_traiter($1, true, 'Bienvenue au Jardin')`, [A.id]));
  e = await esp();
  vrai(e.espace === 'jardin' && e.s === 'accorde' && e.r === 'Bienvenue au Jardin', 'accordé : l\'espace change, la réponse est visible');
  await comme('a@test.fr', () => q(`select public.espace_demander('boutique', 'Finalement des produits emballés')`));
  await comme('admin@test.fr', () => q(`select public.espace_demande_traiter($1, false, 'Restez au Jardin')`, [A.id]));
  e = await esp();
  vrai(e.espace === 'jardin' && e.s === 'refuse', 'refusé : l\'espace reste le même');
  vrai((await erreur('anon', () => q(`select public.espace_demander('jardin', 'x')`))) !== null, 'anonyme : aucun droit');
  await q(`update public.exposants set espace = $2, espace_demande = null, espace_demande_statut = null, espace_demande_reponse = null, espace_demande_motif = null where id = $1`, [A.id, avant]);
}
