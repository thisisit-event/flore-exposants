// Onglet « Les chiffres » (migration 20261223120000_donnees_publiques).
// Comptes et données fictifs ; base remise en l'état.
export default async function ({ db, q, comme, erreur, vrai }) {
  console.log('\nLes chiffres : lecture par exposants, partenaires et presse seulement (20261223120000)');
  const LIRE = `select public.donnees_publiques_lire() d`;
  const P0 = (await q(`select presse_espace_ouvert p from public.parametres`))[0].p;
  await db.exec(`
    update public.donnees_publiques set donnees = '{"tuiles":[{"valeur":"15 200","libelle":"abonnés"}]}'::jsonb;
    insert into public.exposants (slug, emails_acces, nom_affiche, acces_ouvert) values ('dp-ouvert', array['dp-expo@test.fr'], 'Stand chiffres', true),
      ('dp-ferme', array['dp-ferme@test.fr'], 'Stand fermé', false);
    insert into public.partenaires (slug, nom, palier, montant_ht, statut, emails_acces, acces_ouvert)
      values ('dp-partenaire', 'Partenaire chiffres', 'officiel', 4000, 'signe', array['dp-part@test.fr'], true);
    insert into public.presse_demandes (prenom, nom, email, media, objets, sujet) values ('Léa', 'Essai', 'dp-presse@media.test', 'Journal', array['question'], 'Chiffres');
    update public.parametres set presse_espace_ouvert = true;
  `);
  await q(`select set_config('flore.presse_decider', 'oui', false)`);
  await q(`update public.presse_demandes set statut = 'acceptee' where email = 'dp-presse@media.test'`);
  await q(`select set_config('flore.presse_decider', '', false)`);
  const lu = async (e) => (await comme(e, () => q(LIRE)))[0].d;
  const a = await lu('dp-expo@test.fr');
  vrai(a && a.donnees.tuiles[0].valeur === '15 200' && !!a.maj_le, 'exposant à l\'accès ouvert : lit les chiffres et la date');
  vrai(!!(await lu('dp-part@test.fr')), 'partenaire à l\'accès ouvert : lit les chiffres');
  vrai(!!(await lu('dp-presse@media.test')), 'journaliste accepté, espace presse ouvert : lit les chiffres');
  vrai(!!(await lu('admin@test.fr')), 'admin complet : aperçu');
  vrai((await lu('dp-ferme@test.fr')) === null, 'exposant à l\'accès fermé : rien');
  vrai((await lu('quelconque@test.fr')) === null, 'compte quelconque : rien');
  vrai(!!(await erreur(null, () => q(LIRE))), 'anon : refusé');
  vrai(!!(await erreur('dp-expo@test.fr', () => q(`select * from public.donnees_publiques`))), 'lecture directe de la table : refusée');
  vrai(!!(await erreur('admin@test.fr', () => q(`update public.donnees_publiques set donnees = '{}'::jsonb`))), 'écriture directe, même admin : refusée');
  vrai(!!(await erreur(null, () => q(`select * from public.donnees_publiques`))), 'anon, lecture directe : refusée');
  await db.exec(`update public.parametres set presse_espace_ouvert = false`);
  vrai((await lu('dp-presse@media.test')) === null, 'espace presse fermé : le journaliste ne lit plus rien');
  vrai(!!(await erreur(null, () => q(`insert into public.donnees_publiques (id) values (false)`))), 'une seule ligne possible');
  // Remise en l'état
  await db.exec(`
    update public.parametres set presse_espace_ouvert = ${P0 ? 'true' : 'false'};
    update public.donnees_publiques set donnees = '{}'::jsonb;
    delete from public.presse_demandes where email = 'dp-presse@media.test';
    delete from public.partenaires where slug = 'dp-partenaire';
    delete from public.exposants where slug in ('dp-ouvert', 'dp-ferme');
  `);
}
