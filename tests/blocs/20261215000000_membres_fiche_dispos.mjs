// Fiche complète et calendrier des membres (migration 20261215000000_membres_fiche_dispos). Personnes fictives ; base remise en l'état.
export default async function ({ q, comme, erreur, vrai }) {
  console.log('\nFiche complète et calendrier des membres (20261215000000)');
  const hook = async e => (await q(`select public.hook_avant_creation_compte($1::jsonb) r`, [JSON.stringify({ user: { email: e } })]))[0].r;
  for (const [m, n] of [['mfd-equipes@test.fr', 'ecriture'], ['mfd-lecteur@test.fr', 'lecture']]) {
    await q(`insert into public.membres (email, nom) values ($1, 'Essai')`, [m]);
    await q(`insert into public.acces (email, rubrique, niveau) values ($1, 'equipes', $2)`, [m, n]);
  }
  const ids = {};
  for (const [pr, type, st, mail] of [['Diane', 'comite', 'accepte', 'diane@membre.test'], ['Eliott', 'benevole', 'accepte', 'eliott@membre.test'],
                                      ['Fanny', 'benevole', 'candidat', 'fanny@membre.test']]) {
    const [p] = await q(`insert into public.personnes (prenom, nom, type, statut, source, majeur) values ($1, 'Essai', $2, $3, 'candidature', true) returning id`, [pr, type, st]);
    await q(`insert into public.personnes_coordonnees (personne_id, email) values ($1, $2)`, [p.id, mail]);
    ids[pr] = p.id;
  }
  vrai((await q(`select convention_benevole_version v from public.parametres`))[0].v === 1, 'convention : version 1 par défaut');
  vrai(!!(await hook('diane@membre.test')).error, 'espaces fermés : le comité ne se connecte pas');
  await q(`update public.parametres set benevole_espace_ouvert = true`);
  vrai(!(await hook('diane@membre.test')).error, 'ouvert : un membre du comité accepté se connecte');
  vrai(!!(await hook('fanny@membre.test')).error, 'candidate : toujours pas de connexion');
  let e = (await comme('diane@membre.test', () => q(`select public.benevole_espace_lire() r`)))[0].r;
  vrai(e.moi.type === 'comite' && e.convention.version === 1 && e.convention.signee_le === null && e.dispos.length === 0, 'le comité lit sa fiche, convention à signer');

  // Fiche
  vrai(!!(await erreur('diane@membre.test', () => q(`select public.membre_fiche('{"telephone":"abc"}'::jsonb)`))), 'téléphone illisible refusé');
  vrai(!!(await erreur('diane@membre.test', () => q(`select public.membre_fiche('{"regime":"<script>"}'::jsonb)`))), 'balise refusée');
  await comme('eliott@membre.test', () => q(`select public.membre_fiche($1::jsonb)`, [JSON.stringify({ telephone: '06 12 34 56 78', date_naissance: '2010-06-01', urgence_nom: 'Paul Essai', urgence_tel: '06 98 76 54 32', regime: 'Sans gluten', allergies: 'Arachide', taille: 'M', ville: 'Bourg' })]));
  const f = (await q(`select f.age, f.urgence_nom, f.regime, p.majeur, p.taille, c.telephone from public.personnes_profils f join public.personnes p on p.id = f.personne_id join public.personnes_coordonnees c on c.personne_id = p.id where p.id = $1`, [ids.Eliott]))[0];
  vrai(f.age === 16 && f.majeur === false && f.urgence_nom === 'Paul Essai' && f.regime === 'Sans gluten' && f.taille === 'M' && f.telephone === '06 12 34 56 78',
    'fiche enregistrée : âge au 17 avril et majorité calculés');

  // Droit à l'image et convention
  vrai(!!(await erreur('eliott@membre.test', () => q(`select public.membre_image(true, null, true, false)`))), 'droit à l\'image : chaque usage a une réponse');
  await comme('eliott@membre.test', () => q(`select public.membre_image(true, false, true, false)`));
  vrai((await q(`select image_photo, image_signee_le is not null s from public.personnes_profils where personne_id = $1`, [ids.Eliott]))[0].s, 'droit à l\'image signé et daté');
  vrai(!!(await erreur('diane@membre.test', () => q(`select public.membre_convention_signer(1, 'Diane Essai')`))), 'convention : date de naissance d\'abord');
  vrai(!!(await erreur('eliott@membre.test', () => q(`select public.membre_convention_signer(2, 'Eliott Essai', 'Paul Essai')`))), 'convention : mauvaise version refusée');
  vrai(!!(await erreur('eliott@membre.test', () => q(`select public.membre_convention_signer(1, 'Eliott Essai')`))), 'mineur : un parent signe avec lui');
  await comme('eliott@membre.test', () => q(`select public.membre_convention_signer(1, 'Eliott Essai', 'Paul Essai')`));
  vrai((await q(`select convention_version v, convention_parent p from public.personnes_profils where personne_id = $1`, [ids.Eliott]))[0].p === 'Paul Essai', 'convention signée avec le parent');

  // Calendrier
  vrai(!!(await erreur('eliott@membre.test', () => q(`select public.membre_dispos('[{"jour":"2027-04-18","debut":"08:00","fin":"12:00"}]'::jsonb)`))), 'dimanche refusé');
  vrai(!!(await erreur('eliott@membre.test', () => q(`select public.membre_dispos('[{"jour":"2027-04-17","debut":"14:00","fin":"10:00"}]'::jsonb)`))), 'fin avant début refusée');
  await comme('eliott@membre.test', () => q(`select public.membre_dispos($1::jsonb)`, [JSON.stringify([
    { jour: '2027-04-16', debut: '14:00', fin: '20:00' }, { jour: '2027-04-17', debut: '09:00', fin: '15:00' }, { jour: '2027-03-01', debut: '19:00', fin: '21:00', note: 'Réunion' }])]));
  vrai((await q(`select creneaux from public.personnes where id = $1`, [ids.Eliott]))[0].creneaux.join() === 'ven_installation,sam_matin,sam_apres_midi',
    'le calendrier recalcule ses créneaux du festival');
  vrai((await comme('eliott@membre.test', () => q(`select id from public.personnes_dispos`))).length === 0, 'aucune lecture directe du calendrier');
  vrai((await comme('mfd-lecteur@test.fr', () => q(`select id from public.personnes_dispos`))).length === 3, 'le QG (lecture) voit le calendrier');

  // Disponibles pour une mission (après la reprise de l'ancien outil, comme en vrai)
  const natives = (await q(`select equipes_natives_le n from public.parametres`))[0].n;
  await q(`update public.parametres set equipes_natives_le = coalesce(equipes_natives_le, now())`);
  const [p1] = await q(`insert into public.postes (nom, jour, debut, fin) values ('Accueil essai', 'samedi', '10:00', '13:00') returning id`);
  const [p2] = await q(`insert into public.postes (nom, jour, debut, fin) values ('Bar essai', 'samedi', '16:00', '18:00') returning id`);
  const [p3] = await q(`insert into public.postes (nom, jour, debut, fin, besoin) values ('Info essai', 'samedi', '11:00', '12:00', 2) returning id`);
  let d = (await comme('mfd-lecteur@test.fr', () => q(`select public.equipes_disponibles($1) r`, [p1.id])))[0].r;
  vrai(d[ids.Eliott] === 'dispo' && d[ids.Diane] === 'inconnu' && !(ids.Fanny in d), 'mission du samedi matin : Eliott disponible, Diane sans calendrier, candidate absente');
  d = (await comme('mfd-lecteur@test.fr', () => q(`select public.equipes_disponibles($1) r`, [p2.id])))[0].r;
  vrai(d[ids.Eliott] === 'hors', 'samedi 16 h : hors de ses disponibilités');
  let r = (await comme('mfd-equipes@test.fr', () => q(`select public.equipes_affecter($1, $2) r`, [p1.id, ids.Eliott])))[0].r;
  vrai(r.hors_creneaux === false, 'placé dans ses disponibilités');
  d = (await comme('mfd-lecteur@test.fr', () => q(`select public.equipes_disponibles($1) r`, [p3.id])))[0].r;
  vrai(d[ids.Eliott] === 'occupe', 'déjà pris sur une autre mission au même moment');
  r = (await comme('mfd-equipes@test.fr', () => q(`select public.equipes_affecter($1, $2) r`, [p2.id, ids.Eliott])))[0].r;
  vrai(r.hors_creneaux === true, 'placement hors calendrier signalé');
  e = (await comme('eliott@membre.test', () => q(`select public.benevole_espace_lire() r`)))[0].r;
  vrai(e.postes.length === 2 && e.postes.filter(x => x.hors).length === 1 && e.dispos.length === 3 && e.fiche.urgence_nom === 'Paul Essai',
    'son espace : ses missions (une hors de ses dispos), son calendrier et sa fiche');
  vrai(!!(await erreur('mfd-lecteur@test.fr', () => q(`select public.equipes_affecter($1, $2)`, [p3.id, ids.Diane]))), 'lecture seule : ne place personne');

  // Photo
  vrai(!!(await erreur('eliott@membre.test', () => q(`select public.membre_photo($1)`, ['profils/' + ids.Diane + '/x.jpg']))), 'photo dans le dossier d\'un autre refusée');
  await q(`insert into storage.objects (bucket_id, name) values ('personnes', $1)`, ['profils/' + ids.Eliott + '/photo.jpg']);
  await comme('eliott@membre.test', () => q(`select public.membre_photo($1)`, ['profils/' + ids.Eliott + '/photo.jpg']));
  vrai((await q(`select photo_path from public.personnes_profils where personne_id = $1`, [ids.Eliott]))[0].photo_path.endsWith('/photo.jpg'), 'sa photo est enregistrée');
  vrai(!!(await erreur('fanny@membre.test', () => q(`select public.membre_fiche('{}'::jsonb)`))), 'candidate : aucune écriture');

  // Remise en l'état
  await q(`update public.parametres set benevole_espace_ouvert = false, equipes_natives_le = $1`, [natives]);
  await q(`delete from storage.objects where name like 'profils/%/photo.jpg'`);
  await q(`delete from public.affectations where poste_id = any($1)`, [[p1.id, p2.id, p3.id]]);
  await q(`delete from public.postes where id = any($1)`, [[p1.id, p2.id, p3.id]]);
  await q(`delete from public.personnes where id = any($1)`, [Object.values(ids)]);
  await q(`delete from public.acces where email like 'mfd-%@test.fr'`);
  await q(`delete from public.membres where email like 'mfd-%@test.fr'`);
}
