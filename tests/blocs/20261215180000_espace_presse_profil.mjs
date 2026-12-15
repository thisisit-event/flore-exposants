// Espace presse : profil, photo, communiqués synchronisés, annonces publiques (migration 20261215180000_espace_presse_profil).
// Données fictives ; base remise en l'état.
export default async function ({ q, comme, erreur, vrai }) {
  console.log('\nEspace presse : profil et communiqués (20261215180000)');
  const anon = f => comme(null, f);
  for (const [m, n] of [['pp-presse@test.fr', 'ecriture'], ['pp-lecteur@test.fr', 'lecture']]) {
    await q(`insert into public.membres (email, nom) values ($1, 'Essai')`, [m]);
    await q(`insert into public.acces (email, rubrique, niveau) values ($1, 'presse', $2)`, [m, n]);
  }
  await q(`update public.parametres set presse_espace_ouvert = true`);
  // Deux journalistes acceptés, un en attente
  await q(`select set_config('flore.presse_portail', 'oui', false)`);
  const ids = [];
  for (const [p, e] of [['Jade', 'jade@media.test'], ['Marc', 'marc@media.test'], ['Nina', 'nina@media.test']]) {
    ids.push((await q(`insert into public.presse_demandes (prenom, nom, email, telephone, media, objets, sujet) values ($1, 'Essai', $2, '06 00 00 00 00', 'Média ' || $1, array['question'], 'Une question') returning id`, [p, e]))[0].id);
  }
  await q(`select set_config('flore.presse_portail', '', false)`);
  await q(`select set_config('flore.presse_decider', 'oui', false)`);
  await q(`update public.presse_demandes set statut = 'acceptee' where email in ('jade@media.test', 'marc@media.test')`);
  await q(`select set_config('flore.presse_decider', '', false)`);
  const lire = e => comme(e, () => q(`select public.presse_espace_lire() r`)).then(r => r[0].r);

  // Profil créé à la première lecture
  const l1 = await lire('jade@media.test');
  vrai(!!l1.profil.id && l1.profil.prenom === 'Jade' && l1.profil.media === 'Média Jade' && l1.profil.telephone === '06 00 00 00 00', 'profil créé d\'après la demande');
  vrai(Array.isArray(l1.communiques) && Array.isArray(l1.artistes) && Array.isArray(l1.partenaires), 'communiqués, artistes et partenaires rendus');
  vrai((await lire('nina@media.test')) === null, 'demande non acceptée : pas d\'espace');
  vrai(!!(await erreur('nina@media.test', () => q(`select public.presse_profil_enregistrer('{"prenom":"N","nom":"E","media":"M"}'::jsonb)`))), 'non accepté : pas d\'enregistrement');
  vrai(!!(await erreur(null, () => q(`select public.presse_espace_lire()`))), 'anon : refusé');

  // Enregistrer son profil
  const P = { prenom: 'Jade', nom: 'Essai', media: 'Le Journal Essai', fonction: 'journaliste', type_media: 'magazine', portee: 'national', telephone: '+33 6 00 00 00 01',
    site: 'https://journal.test', instagram: 'https://instagram.com/journal', sujets: ['gastronomie', 'sante'] };
  await comme('jade@media.test', () => q(`select public.presse_profil_enregistrer($1::jsonb)`, [JSON.stringify(P)]));
  const l2 = await lire('jade@media.test');
  vrai(l2.profil.media === 'Le Journal Essai' && l2.profil.portee === 'national' && l2.profil.sujets.length === 2 && l2.moi.media === 'Le Journal Essai', 'profil enregistré et repris dans « moi »');
  for (const [k, v, msg] of [['prenom', '<b>', 'balise refusée'], ['site', 'javascript:alert(1)', 'lien non https refusé'], ['sujets', ['piraterie'], 'sujet hors liste refusé'],
    ['telephone', 'appelez-moi', 'téléphone illisible refusé'], ['fonction', 'espion', 'fonction inconnue refusée'], ['media', '', 'média vide refusé'],
    ['photo_chemin', 'profils/' + l2.profil.id + '/absente.jpg', 'photo absente du stockage refusée']]) {
    vrai(!!(await erreur('jade@media.test', () => q(`select public.presse_profil_enregistrer($1::jsonb)`, [JSON.stringify({ ...P, [k]: v })]))), msg);
  }
  vrai(!!(await erreur('jade@media.test', () => q(`select public.presse_profil_enregistrer($1::jsonb)`, [JSON.stringify({ ...P, prenom: 'x'.repeat(81) })]))), 'prénom trop long refusé');

  // Photo : son dossier seulement
  const m = (await lire('marc@media.test')).profil.id;
  const dossier = 'profils/' + l2.profil.id + '/';
  await comme('jade@media.test', () => q(`insert into storage.objects (bucket_id, name) values ('presse', $1)`, [dossier + 'photo-1.jpg']));
  vrai(!!(await erreur('jade@media.test', () => q(`insert into storage.objects (bucket_id, name) values ('presse', $1)`, ['profils/' + m + '/pirate.jpg']))), 'pas de dépôt dans le dossier d\'un autre');
  vrai(!!(await erreur('nina@media.test', () => q(`insert into storage.objects (bucket_id, name) values ('presse', 'profils/x/y.jpg')`))), 'non accepté : pas de dépôt');
  vrai((await comme('marc@media.test', () => q(`select name from storage.objects where bucket_id = 'presse'`))).length === 0, 'un autre journaliste ne voit pas la photo');
  vrai((await comme('pp-lecteur@test.fr', () => q(`select name from storage.objects where bucket_id = 'presse'`))).length === 1, 'la rubrique presse voit la photo');
  await comme('jade@media.test', () => q(`select public.presse_profil_enregistrer($1::jsonb)`, [JSON.stringify({ ...P, photo_chemin: dossier + 'photo-1.jpg', photo_type: 'logo' })]));
  const l3 = await lire('jade@media.test');
  vrai(l3.profil.photo_chemin === dossier + 'photo-1.jpg' && l3.profil.photo_type === 'logo', 'photo enregistrée dans le profil');
  vrai(!!(await erreur('marc@media.test', () => q(`select public.presse_profil_enregistrer($1::jsonb)`, [JSON.stringify({ ...P, photo_chemin: dossier + 'photo-1.jpg' })]))), 'pas la photo d\'un autre');

  // Lecture directe des profils : rubrique presse seulement
  vrai((await comme('jade@media.test', () => q(`select id from public.presse_profils`))).length === 0, 'le journaliste ne lit pas la table directement');
  vrai((await comme('pp-lecteur@test.fr', () => q(`select id from public.presse_profils`))).length >= 2, 'la rubrique presse lit les profils');
  vrai(!!(await erreur('pp-presse@test.fr', () => q(`update public.presse_profils set media = 'X'`))), 'pas d\'écriture directe, même pour l\'équipe');
  vrai((await anon(() => q(`select has_table_privilege('anon', 'public.presse_profils', 'select') p`)))[0].p === false, 'anon : aucun droit sur les profils');

  // Communiqués synchronisés
  await comme('pp-presse@test.fr', () => q(`insert into public.presse_communiques (titre, statut, resume, lien, note) values
    ('CP brouillon', 'brouillon', 'Pas encore', null, 'interne'), ('CP lancement', 'envoye', 'Le festival ouvre sa billetterie.', 'https://exemple.test/cp.pdf', 'note interne'),
    ('CP caché', 'envoye', null, null, null)`));
  await comme('pp-presse@test.fr', () => q(`update public.presse_communiques set espace_visible = false where titre = 'CP caché'`));
  vrai(!!(await erreur('pp-presse@test.fr', () => q(`insert into public.presse_communiques (titre, resume) values ('X', '<script>')`))), 'résumé avec balise refusé');
  vrai(!!(await erreur('pp-lecteur@test.fr', () => q(`insert into public.presse_communiques (titre) values ('X')`))), 'lecture seule : pas de communiqué');
  let c = (await lire('marc@media.test')).communiques;
  vrai(c.length === 1 && c[0].titre === 'CP lancement' && c[0].resume && c[0].lien && !('note' in c[0]) && !!c[0].publie_le, 'seul le communiqué envoyé et visible apparaît, sans note interne');
  const t1 = c[0].publie_le;
  await comme('pp-presse@test.fr', () => q(`update public.presse_communiques set titre = 'CP lancement 2' where titre = 'CP lancement'`));
  c = (await lire('marc@media.test')).communiques;
  vrai(c[0].titre === 'CP lancement 2' && c[0].publie_le === t1, 'corriger un communiqué envoyé ne change pas sa date');
  await comme('pp-presse@test.fr', () => q(`update public.presse_communiques set statut = 'pret' where titre = 'CP lancement 2'`));
  vrai((await lire('marc@media.test')).communiques.length === 0, 'repassé en « prêt » : retiré des espaces');
  await comme('pp-presse@test.fr', () => q(`update public.presse_communiques set statut = 'envoye' where titre = 'CP lancement 2'`));
  vrai((await lire('marc@media.test')).communiques.length === 1, 'renvoyé : de retour');

  // Vu
  vrai((await lire('marc@media.test')).profil.communiques_vus_le === null, 'jamais vu au départ');
  await comme('marc@media.test', () => q(`select public.presse_communiques_vus()`));
  vrai(!!(await lire('marc@media.test')).profil.communiques_vus_le, 'communiqués marqués vus');
  vrai(!!(await erreur('nina@media.test', () => q(`select public.presse_communiques_vus()`))), 'non accepté : refusé');

  // Annonces publiques seulement
  await q(`insert into public.artistes (slug, nom, statut, annonce_publique, note) values ('pp-a', 'Artiste annoncé', 'confirme', true, 'cachet secret'), ('pp-b', 'Artiste secret', 'confirme', false, null)`);
  await q(`insert into public.partenaires (slug, nom, statut, annonce_publique, montant_ht, donnees) values ('pp-p', 'Partenaire annoncé', 'signe', true, 6000, '{"logo":"https://exemple.test/logo.svg"}'), ('pp-q', 'Partenaire secret', 'signe', false, 4000, '{}')`);
  const l4 = await lire('marc@media.test');
  vrai(l4.artistes.length === 1 && l4.artistes[0].nom === 'Artiste annoncé' && !('note' in l4.artistes[0]), 'seuls les artistes annoncés, sans note');
  vrai(l4.partenaires.length === 1 && l4.partenaires[0].nom === 'Partenaire annoncé' && l4.partenaires[0].logo === 'https://exemple.test/logo.svg' && !('montant_ht' in l4.partenaires[0]), 'seuls les partenaires annoncés, sans montant');

  // Nouvelle demande : identité du profil
  await comme('jade@media.test', () => q(`select public.presse_espace_demander(array['interview'], 'Portrait de l''équipe', null, null, 0)`));
  const nd = (await q(`select media, telephone, fonction from public.presse_demandes where email = 'jade@media.test' order by cree_le desc limit 1`))[0];
  vrai(nd.media === 'Le Journal Essai' && nd.telephone === '+33 6 00 00 00 01' && nd.fonction === 'journaliste', 'nouvelle demande avec l\'identité du profil');

  // Droits des fonctions
  for (const f of ['presse_profil_enregistrer(jsonb)', 'presse_communiques_vus()', 'presse_espace_lire()']) {
    vrai((await q(`select has_function_privilege('anon', 'public.${f}', 'execute') p`))[0].p === false, 'anon ne peut pas exécuter ' + f);
  }

  // Ménage
  await q(`delete from public.artistes where slug in ('pp-a', 'pp-b')`);
  await q(`delete from public.partenaires where slug in ('pp-p', 'pp-q')`);
  await q(`delete from public.presse_communiques`);
  await q(`delete from storage.objects where bucket_id = 'presse'`);
  await q(`delete from public.presse_profils`);
  await q(`delete from public.presse_demandes where email in ('jade@media.test', 'marc@media.test', 'nina@media.test')`);
  await q(`update public.parametres set presse_espace_ouvert = false`);
  await q(`delete from public.acces where email like 'pp-%@test.fr'`);
  await q(`delete from public.membres where email like 'pp-%@test.fr'`);
}
