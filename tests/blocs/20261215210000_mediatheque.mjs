// Médiathèque (migration 20261215210000_mediatheque) : écriture admin seul, lecture par espace, à venir sans lien,
// corbeille, version, bucket privé. Comptes et éléments fictifs ; base remise en l'état.
export default async function ({ q, comme, erreur, vrai }) {
  console.log('\nMédiathèque (20261215210000)');
  const A = 'admin@test.fr';
  const lire = async (qui, esp) => (await comme(qui, () => q(`select public.mediatheque_espace($1) r`, [esp])))[0].r;

  // Préremplissage
  const base = await q(`select titre, categorie, statut, public_vise, url from public.mediatheque`);
  const t = x => base.find(b => b.titre === x);
  vrai(!!t('Logo officiel FLORE') && t('Logo officiel FLORE').statut === 'pret' && t('Logo officiel FLORE').public_vise.length === 5, 'prérempli : logo SVG prêt pour les 5 espaces');
  vrai(!!t('Logo FLORE noir') && !!t('Logo FLORE blanc') && !!t('Dossier de présentation'), 'prérempli : PNG noir, PNG blanc, dossier de présentation');
  vrai(['Affiche officielle 2027', 'Dossier de presse', 'Photos HD', 'Gabarits post et story', 'Charte courte'].every(x => t(x) && t(x).statut === 'a_venir' && !t(x).url), 'prérempli : 5 éléments à venir, sans lien');

  // Membres du QG : la rubrique presse lit, n'écrit pas ; un membre d'une autre rubrique ne lit pas
  await q(`insert into public.membres (email, nom) values ('md-presse@test.fr', 'Essai'), ('md-autre@test.fr', 'Essai')`);
  await q(`insert into public.acces (email, rubrique, niveau) values ('md-presse@test.fr', 'presse', 'ecriture'), ('md-autre@test.fr', 'exposants', 'ecriture')`);
  vrai((await comme('md-presse@test.fr', () => q(`select id from public.mediatheque`))).length >= 9, 'rubrique presse : lit la médiathèque');
  vrai((await comme('md-autre@test.fr', () => q(`select id from public.mediatheque`))).length === 0, 'autre rubrique : ne lit rien');
  vrai(!!(await erreur('md-presse@test.fr', () => q(`insert into public.mediatheque (titre, categorie) values ('Pirate', 'logos')`))), 'rubrique presse : pas d\'ajout (admin seul)');
  vrai((await comme('md-presse@test.fr', () => q(`update public.mediatheque set titre = 'x' returning id`))).length === 0, 'rubrique presse : aucune modification');
  vrai(!!(await erreur(null, () => q(`select id from public.mediatheque`))), 'anon : table fermée');
  vrai(!!(await erreur(null, () => q(`select public.mediatheque_espace('presse')`))), 'anon : fonction fermée');

  // Contrôles de l'admin
  vrai(!!(await erreur(A, () => q(`insert into public.mediatheque (titre, categorie, url, statut) values ('Lien', 'logos', 'javascript:alert(1)', 'pret')`))), 'lien non https refusé');
  vrai(!!(await erreur(A, () => q(`insert into public.mediatheque (titre, categorie) values ('<b>x</b>', 'logos')`))), 'titre avec < > refusé');
  vrai(!!(await erreur(A, () => q(`insert into public.mediatheque (titre, categorie, statut) values ('Vide', 'logos', 'pret')`))), 'prêt sans lien ni fichier refusé');
  vrai(!!(await erreur(A, () => q(`insert into public.mediatheque (titre, categorie, public_vise) values ('X', 'logos', array['inconnu'])`))), 'espace inconnu refusé');
  vrai(!!(await erreur(A, () => q(`insert into public.mediatheque (titre, categorie) values ('X', 'musique')`))), 'catégorie inconnue refusée');
  vrai(!!(await erreur(A, () => q(`insert into public.mediatheque (titre, categorie, statut, fichier) values ('X', 'logos', 'pret', '../secret.pdf')`))), 'chemin de fichier hors elements/ refusé');
  const [el] = await comme(A, () => q(`insert into public.mediatheque (titre, categorie, statut, url, public_vise, ordre)
      values ('Visuel essai', 'photos', 'pret', 'https://exemple.test/v1.jpg', array['partenaire', 'partenaire', 'club'], 99) returning id, version, public_vise, maj_par`));
  vrai(el.version === 1 && el.public_vise.length === 2 && el.maj_par === A, 'ajout : version 1, espaces sans doublon, auteur noté');
  let [v] = await comme(A, () => q(`update public.mediatheque set description = 'Retouche' where id = $1 returning version`, [el.id]));
  vrai(v.version === 1, 'une description changée ne monte pas la version');
  [v] = await comme(A, () => q(`update public.mediatheque set url = 'https://exemple.test/v2.jpg' where id = $1 returning version`, [el.id]));
  vrai(v.version === 2, 'nouveau fichier : version 2');

  // Lecture par espace : partenaire connecté
  await q(`insert into public.partenaires (slug, nom, emails_acces, acces_ouvert) values ('md-marque-essai', 'Marque Essai', array['md-part@test.fr'], true)`);
  const P = await lire('md-part@test.fr', 'partenaire');
  vrai(P.some(x => x.titre === 'Visuel essai' && x.url === 'https://exemple.test/v2.jpg' && x.version === 2), 'partenaire : voit l\'élément qui le vise');
  const dp = P.find(x => x.titre === 'Dossier de presse');
  vrai(!!dp && dp.statut === 'a_venir' && !('url' in dp) && !('fichier' in dp), 'à venir : titre seul, sans lien ni fichier');
  vrai(P.some(x => x.titre === 'Photos HD') && P.some(x => x.titre === 'Gabarits post et story'), 'partenaire : photos et gabarits à venir visibles');
  vrai(!!(await erreur('md-part@test.fr', () => q(`select public.mediatheque_espace('presse')`))), 'partenaire : l\'espace presse lui est refusé');
  vrai(!!(await erreur('md-part@test.fr', () => q(`select public.mediatheque_espace('tout')`))), 'espace inconnu refusé');
  vrai(!!(await erreur('md-part@test.fr', () => q(`select id from public.mediatheque`))) || (await comme('md-part@test.fr', () => q(`select id from public.mediatheque`))).length === 0, 'partenaire : ne lit pas la table directement');
  vrai(!!(await erreur('inconnu@test.fr', () => q(`select public.mediatheque_espace('exposant')`))), 'personne sans espace : refusé');

  // L'exposant ne voit pas ce qui vise d'autres espaces
  await q(`insert into public.exposants (slug, nom_affiche, email, emails_acces, acces_ouvert) values ('md-expo', 'Expo Essai', 'md-expo@test.fr', array['md-expo@test.fr'], true)`);
  const E = await lire('md-expo@test.fr', 'exposant');
  vrai(!E.some(x => x.titre === 'Visuel essai') && E.some(x => x.titre === 'Logo FLORE noir') && !E.some(x => x.titre === 'Dossier de presse'), 'exposant : seulement ce qui le vise');
  vrai(E.findIndex(x => x.categorie === 'logos') < E.findIndex(x => x.categorie === 'charte'), 'ordre : logos avant charte');

  // Admin : aperçu de n'importe quel espace
  vrai((await lire(A, 'club')).some(x => x.titre === 'Visuel essai'), 'admin : aperçu de l\'espace club');

  // Bucket privé
  const chemin = `elements/${el.id}/visuel.jpg`;
  vrai(!!(await erreur('md-presse@test.fr', () => q(`insert into storage.objects (bucket_id, name) values ('mediatheque', $1)`, [chemin]))), 'bucket : la rubrique presse ne dépose pas');
  vrai(!!(await erreur(A, () => q(`insert into storage.objects (bucket_id, name) values ('mediatheque', 'ailleurs/x.jpg')`))), 'bucket : dossier hors elements/ refusé');
  await comme(A, () => q(`insert into storage.objects (bucket_id, name) values ('mediatheque', $1)`, [chemin]));
  await comme(A, () => q(`update public.mediatheque set url = null, fichier = $2 where id = $1`, [el.id, chemin]));
  vrai((await comme('md-part@test.fr', () => q(`select name from storage.objects where bucket_id = 'mediatheque'`))).length === 1, 'bucket : le partenaire lit le fichier qui le vise');
  vrai((await comme('md-expo@test.fr', () => q(`select name from storage.objects where bucket_id = 'mediatheque'`))).length === 0, 'bucket : l\'exposant ne le lit pas');
  vrai((await comme(null, () => q(`select count(*)::int n from storage.objects where bucket_id = 'mediatheque'`).catch(() => [{ n: 0 }])))[0].n === 0, 'bucket : anon ne lit rien');

  // Corbeille : plus rien nulle part, fichier compris
  await comme(A, () => q(`update public.mediatheque set corbeille_le = now() where id = $1`, [el.id]));
  vrai(!(await lire('md-part@test.fr', 'partenaire')).some(x => x.titre === 'Visuel essai'), 'corbeille : l\'élément disparaît de l\'espace');
  vrai((await comme('md-part@test.fr', () => q(`select name from storage.objects where bucket_id = 'mediatheque'`))).length === 0, 'corbeille : le fichier n\'est plus lisible');
  vrai((await comme('md-presse@test.fr', () => q(`delete from public.mediatheque where id = $1 returning id`, [el.id]))).length === 0, 'rubrique presse : pas de suppression');
  vrai((await comme(A, () => q(`delete from public.mediatheque where id = $1 returning id`, [el.id]))).length === 1, 'admin : suppression définitive depuis la corbeille');

  // Kit presse historique intact
  vrai((await q(`select to_regclass('public.presse_kit') r`))[0].r !== null, 'presse_kit reste en place (compatibilité)');

  // Ménage
  await q(`delete from storage.objects where bucket_id = 'mediatheque'`);
  await q(`delete from public.exposants where slug = 'md-expo'`);
  await q(`delete from public.partenaires where nom = 'Marque Essai'`);
  await q(`delete from public.acces where email like 'md-%@test.fr'`);
  await q(`delete from public.membres where email like 'md-%@test.fr'`);
}
