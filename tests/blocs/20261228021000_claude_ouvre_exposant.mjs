// Droit limité de Claude : ouvrir un exposant depuis sa demande, Jardin ou Boutique (20261228021000)
export default async function ({ q, comme, vrai }) {
  console.log('\nDroit limité : ouvrir un exposant (20261228021000)');
  const F = 'public.claude_exposant_ouvrir(uuid, text, text)';
  const refuse = async (f, quoi) => { let e = null; try { await f(); } catch (x) { e = x; } vrai(!!e, quoi); };
  const demande = async (espace, email, structure) => (await q(`insert into public.demandes_acces (espace, email, prenom, nom, structure, message, origine)
    values ($1, $2, 'Essai', $4, $3, 'Message', 'manuel') returning id`, [espace, email, structure, email.split('@')[0]]))[0].id;
  const ouvrir = (id, esp, nom = null) => q(`select public.claude_exposant_ouvrir($1, $2, $3) r`, [id, esp, nom]).then(l => l[0].r);
  const avant = (await q(`select ouverture_exposants o from public.parametres where id`))[0].o;

  const d = (await q(`select has_function_privilege('anon', '${F}', 'execute') a, has_function_privilege('authenticated', '${F}', 'execute') b, has_function_privilege('service_role', '${F}', 'execute') c`))[0];
  vrai(!d.a && !d.b && d.c, 'seule la clé du serveur peut s\'en servir');

  const n = await demande('exposant', 'droit1@test.fr', 'Entreprise : X. Ma marque : Droit Un');
  await q(`update public.parametres set ouverture_exposants = false where id`);
  await refuse(() => ouvrir(n, 'jardin'), 'espaces fermés : refusé');
  await q(`update public.parametres set ouverture_exposants = true where id`);
  await refuse(() => comme('admin@test.fr', () => ouvrir(n, 'jardin')), 'un compte du Dashboard ne peut pas l\'appeler');
  for (const e of ['cocon', 'foodtruck', null]) await refuse(() => ouvrir(n, e), 'espace ' + e + ' : refusé');

  const r = await ouvrir(n, 'boutique', 'Droit Un');
  const x = (await q(`select * from public.exposants where id = $1`, [r.fiche]))[0], dd = (await q(`select * from public.demandes_acces where id = $1`, [n]))[0];
  vrai(x.nom_affiche === 'Droit Un' && x.espace === 'boutique' && x.acces_ouvert && x.etape === 'appele' && x.emails_acces.length === 1 && x.emails_acces[0] === 'droit1@test.fr', 'nouvelle fiche ouverte à la Boutique');
  vrai(!x.numero_emplacement && x.facture_ticket !== 'payee' && x.facture_ticket !== 'offert' && !x.fiche_test, 'ni emplacement, ni paiement');
  vrai(dd.statut === 'validee' && dd.traite_par === 'claude' && dd.cible === r.fiche, 'demande classée au nom de Claude');
  vrai((await q(`select count(*)::int n from public.journal where exposant_id = $1 and qui = 'claude'`, [r.fiche]))[0].n > 0, 'inscrit au journal');
  await refuse(() => ouvrir(n, 'jardin'), 'demande déjà traitée : refusée');

  const n2 = await demande('exposant', 'droit1@test.fr', 'Doublon');
  const r2 = await ouvrir(n2, 'jardin');
  vrai(r2.deja_ouvert && r2.fiche === r.fiche && r2.espace === 'boutique', 'doublon : même fiche, espace inchangé');

  const n5 = await demande('exposant', 'autre-adresse@test.fr', 'Entreprise : X. Ma marque : Droit Un');
  await refuse(() => ouvrir(n5, 'jardin'), 'même structure, autre adresse : à vérifier d\'abord');
  await q(`update public.demandes_acces set structure = 'Autre nom', nom = 'droit1' where id = $1`, [n5]);
  await refuse(() => ouvrir(n5, 'jardin'), 'même personne, autre adresse : à vérifier d\'abord');

  const autres = [];
  for (const [e, m] of [['partenaire', 'droit2@test.fr'], ['equipe', 'droit3@test.fr'], ['presse', 'droit4@test.fr']]) {
    const i = await demande(e, m, 'Autre'); autres.push(i); await refuse(() => ouvrir(i, 'jardin'), 'demande ' + e + ' : refusée');
  }
  await q(`update public.exposants set acces_ouvert = false where id = $1`, [r.fiche]);
  const n3 = await demande('exposant', 'droit1@test.fr', 'Fermée');
  await refuse(() => ouvrir(n3, 'jardin'), 'fiche fermée par l\'équipe : jamais rouverte');
  await q(`update public.exposants set acces_ouvert = true, etape = 'refuse' where id = $1`, [r.fiche]);
  await refuse(() => ouvrir(n3, 'jardin'), 'fiche refusée : jamais rouverte');

  await q(`insert into public.demandes_acces (espace, email, statut, traite_par, traite_le, origine) select 'exposant', 'plein' || g || '@test.fr', 'validee', 'claude', now(), 'manuel' from generate_series(1, 10) g`);
  const n4 = await demande('exposant', 'droit5@test.fr', 'Onzième');
  await refuse(() => ouvrir(n4, 'jardin'), 'plus de dix en 24 heures : refusé');

  await q(`delete from public.demandes_acces where id = any ($1) or email like 'plein%@test.fr'`, [[n, n2, n3, n4, n5, ...autres]]);
  await q(`delete from public.exposants where id = $1`, [r.fiche]);
  await q(`update public.parametres set ouverture_exposants = $1 where id`, [avant]);
}
