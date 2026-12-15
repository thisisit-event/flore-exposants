// Donner un accès à la main (migration 20261215030000_acces_donner). Données fictives ; base remise en l'état.
export default async function ({ q, comme, erreur, vrai }) {
  console.log('\nDonner un accès depuis Demandes d\'accès (20261215030000)');
  const [eq0] = await q(`select equipes_natives_le from public.parametres limit 1`);
  await q(`update public.parametres set equipes_natives_le = now()`);
  for (const [m, r, n] of [['ad-expo@test.fr', 'exposants', 'ecriture'], ['ad-lect@test.fr', 'exposants', 'lecture'], ['ad-presse@test.fr', 'presse', 'ecriture'], ['ad-eq@test.fr', 'equipes', 'ecriture']]) {
    await q(`insert into public.membres (email, nom) values ($1, 'Essai')`, [m]);
    await q(`insert into public.acces (email, rubrique, niveau) values ($1, $2, $3)`, [m, r, n]);
  }
  // L'interrupteur des demandes reste fermé : donner un accès ne dépend pas de lui
  await q(`update public.parametres set demandes_acces_ouvertes = false`);

  vrai(!!(await erreur(null, () => q(`select public.espace_acces_donner('exposant', 'x@essai.test')`))), 'anon : refusé');
  vrai(!!(await erreur('ad-lect@test.fr', () => q(`select public.espace_acces_donner('exposant', 'x@essai.test')`))), 'lecture seule : refusé');
  vrai(!!(await erreur('ad-expo@test.fr', () => q(`select public.espace_acces_donner('presse', 'x@essai.test', 'X', 'Y', 'Média')`))), 'exposants seulement : pas d\'accès presse');
  vrai(!!(await erreur('ad-expo@test.fr', () => q(`select public.espace_acces_donner('exposant', 'x@essai.test')`))), 'Exposants (écriture) : accès exposant réservé à l\'administrateur complet (20261215240000)');
  vrai(!!(await erreur('admin@test.fr', () => q(`select public.espace_acces_donner('exposant', 'pas-un-email')`))), 'e-mail invalide refusé');

  // Exposant : nouvelle structure créée, accès ouvert, demande marquée manuelle
  const r = (await comme('admin@test.fr', () => q(`select public.espace_acces_donner('exposant', ' Jeanne@Essai.TEST ', 'Jeanne', 'Essai', 'La Boulange <b>Essai</b>') r`)))[0].r;
  const x = (await q(`select nom_affiche, emails_acces, acces_ouvert, etape from public.exposants where id = $1`, [r.cible]))[0];
  vrai(x && x.acces_ouvert && x.emails_acces[0] === 'jeanne@essai.test' && x.etape === 'prospect' && !/[<>]/.test(x.nom_affiche), 'exposant créé, accès ouvert, texte nettoyé');
  const d = (await q(`select statut, origine, traite_par from public.demandes_acces where id = $1`, [r.demande]))[0];
  vrai(d.statut === 'validee' && d.origine === 'manuel' && d.traite_par === 'admin@test.fr', 'demande manuelle validée et tracée');
  // Deuxième adresse sur la même structure
  await comme('admin@test.fr', () => q(`select public.espace_acces_donner('exposant', 'paul@essai.test', 'Paul', null, null, $1)`, [r.cible]));
  vrai((await q(`select cardinality(emails_acces) n from public.exposants where id = $1`, [r.cible]))[0].n === 2, 'adresse ajoutée à la structure choisie');

  // Une demande du site déjà en attente est reprise, pas doublée
  await q(`update public.parametres set demandes_acces_ouvertes = true`);
  await comme(null, () => q(`select public.espace_acces_demander('exposant', 'site@essai.test', 'Léa', null, 'Glacier Essai', 'Un mot')`));
  await q(`update public.parametres set demandes_acces_ouvertes = false`);
  const r2 = (await comme('admin@test.fr', () => q(`select public.espace_acces_donner('exposant', 'site@essai.test', 'Autre', 'Essai') r`)))[0].r;
  const d2 = await q(`select prenom, nom, origine, statut from public.demandes_acces where email = 'site@essai.test'`);
  vrai(d2.length === 1 && d2[0].origine === 'site' && d2[0].prenom === 'Léa' && d2[0].nom === 'Essai' && d2[0].statut === 'validee', 'demande du site reprise et complétée');

  // Partenaire : réservé à l'administrateur complet
  vrai(!!(await erreur('ad-expo@test.fr', () => q(`select public.espace_acces_donner('partenaire', 'p@essai.test')`))), 'partenaire : refusé sans le droit');

  // Équipe et presse
  const r3 = (await comme('ad-eq@test.fr', () => q(`select public.espace_acces_donner('equipe', 'tom@essai.test', 'Tom', 'Essai', null, null, 'comite') r`)))[0].r;
  vrai((await q(`select type, statut from public.personnes where id = $1`, [r3.cible]))[0].statut === 'en_attente', 'équipe : membre du comité sans majorité confirmée créé en attente');
  const r4 = (await comme('ad-presse@test.fr', () => q(`select public.espace_acces_donner('presse', 'jo@radio.test', 'Jo', 'Essai', 'Radio Essai') r`)))[0].r;
  vrai((await q(`select statut from public.presse_demandes where id = $1`, [r4.cible]))[0].statut === 'acceptee', 'presse : demande acceptée');

  // Ménage
  const med = (await q(`select media_id from public.presse_demandes where id = $1`, [r4.cible]))[0].media_id;
  await q(`delete from public.presse_echanges where media_id = $1`, [med]);
  await q(`delete from public.presse_demandes where id = $1`, [r4.cible]);
  if (med) await q(`delete from public.presse_medias where id = $1`, [med]);
  await q(`delete from public.personnes_coordonnees where personne_id = $1`, [r3.cible]);
  await q(`delete from public.personnes where id = $1`, [r3.cible]);
  await q(`delete from public.exposants where id = any ($1::uuid[])`, [[r.cible, r2.cible]]);
  await q(`delete from public.demandes_acces`);
  await q(`delete from public.acces where email like 'ad-%@test.fr'`);
  await q(`delete from public.membres where email like 'ad-%@test.fr'`);
  await q(`update public.parametres set equipes_natives_le = $1`, [eq0.equipes_natives_le]);
}
