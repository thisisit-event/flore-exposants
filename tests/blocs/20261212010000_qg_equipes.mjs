// Équipes et bénévoles natifs, candidatures bénévoles publiques (migration 20261212010000_qg_equipes).
// Comptes fictifs en @test.fr ; la base est remise dans l'état trouvé à la fin.
export default async function ({ db, q, comme, erreur, vrai, fs }) {
  console.log('\nÉquipes et bénévoles natifs, candidatures publiques (20261212010000)');
  const SIG = 'public.benevole_candidater(text, text, text, text, text[], boolean, boolean, text[], boolean, text, text, text)';
  const TABLES = ['equipes', 'personnes', 'personnes_coordonnees', 'postes', 'affectations'];
  const FONCTIONS = [SIG, 'public.benevole_decider(uuid, text)', 'public.equipes_affecter(uuid, uuid)', 'public.equipes_retirer(uuid)',
                     'public.benevole_pointer(uuid, boolean)', 'public.equipes_etat()'];
  const anonPeut = async () => (await q(`select has_function_privilege('anon', '${SIG}', 'execute') p`))[0].p;
  const commeService = async (fn) => { await db.exec('begin'); try { await db.exec('set local role service_role'); const r = await fn(); await db.exec('commit'); return r; } catch (e) { await db.exec('rollback'); throw e; } };
  const essai = async (promesse) => { try { await promesse; return null; } catch (e) { return e.message; } };
  const verifAnon = async () => q(fs.readFileSync(new URL('../../scripts/verifier-anon.sql', import.meta.url), 'utf8'));
  const accEq = async () => q(`select * from public.accreditations where source = 'equipes' order by nom`);
  const accDe = async (id) => (await q(`select * from public.accreditations where source = 'equipes' and source_id = $1 and source_cle = 'personne'`, [id]))[0];
  const candidater = (email, champs) => comme(email, () => q(`select public.benevole_candidater(
      p_prenom => $1, p_nom => $2, p_email => $3, p_telephone => $4, p_creneaux => $5, p_majeur => $6, p_consentement => $7,
      p_missions => $8, p_experience => $9, p_ville => $10, p_message => $11, p_piege => $12) r`,
    [champs.prenom, champs.nom, champs.email, champs.telephone, champs.creneaux, champs.majeur, champs.consentement,
     champs.missions || [], champs.experience ?? null, champs.ville ?? null, champs.message ?? null, champs.piege ?? null]));
  const BASE = { prenom: 'Léa', nom: 'Essai', email: 'Lea.Essai@Test.fr ', telephone: '06 00 00 00 01', creneaux: ['sam_soir', 'sam_matin'],
                 majeur: true, consentement: true, missions: ['bars', 'accueil'], experience: false, ville: 'Bourg-en-Bresse', message: 'Disponible toute la journée.' };

  await db.exec(`
    insert into public.membres (email, nom, fonction) values ('eq-ecrit@test.fr', 'Équipes écriture', 'Responsable bénévoles'),
      ('eq-lit@test.fr', 'Équipes lecture', 'Directeur technique'), ('eq-aucun@test.fr', 'Sans équipes', null);
    insert into public.acces (email, rubrique, niveau) values ('eq-ecrit@test.fr', 'equipes', 'ecriture'), ('eq-lit@test.fr', 'equipes', 'lecture'),
      ('eq-aucun@test.fr', 'invitations', 'lecture');
  `);
  const natifsAvant = (await q(`select equipes_natives_le, benevoles_candidatures_ouvertes from public.parametres`))[0];

  // --- Structure : anon fermé, règles réservées aux comptes connectés, temps réel ---
  for (const t of TABLES) {
    const d = (await q(`select has_table_privilege('anon', 'public.${t}', 'select') a, has_table_privilege('anon', 'public.${t}', 'insert') b`))[0];
    vrai(!d.a && !d.b && !!(await erreur(null, () => q(`select * from public.${t}`))), `anon : aucun droit sur ${t}`);
  }
  for (const f of FONCTIONS) vrai((await q(`select has_function_privilege('anon', '${f}', 'execute') p`))[0].p === false, `anon n'exécute pas ${f} (candidatures fermées)`);
  for (const f of ['droits.equipes_natives()', 'droits.equipes_ecrire()', 'droits.personnes_apres_ajout()', 'droits.benevoles_interrupteur()', 'droits.accreditations_voulues(text)'])
    vrai((await q(`select has_function_privilege('authenticated', '${f}', 'execute') p`))[0].p === false, `compte connecté : ${f} non appelable`);
  vrai((await q(`select count(*)::int n from pg_policies where tablename = any ($1) and not (roles = '{authenticated}')`, [TABLES]))[0].n === 0
    && (await q(`select count(*)::int n from pg_policies where tablename = any ($1)`, [TABLES]))[0].n === 17, 'règles : 17, toutes réservées aux comptes connectés');
  const pub = (await q(`select tablename t from pg_publication_tables where pubname = 'supabase_realtime' and tablename = any ($1)`, [TABLES])).map(r => r.t).sort().join();
  vrai(pub === 'affectations,equipes,personnes,postes', 'temps réel : personnes, postes, affectations (et équipes), jamais les coordonnées');
  vrai(natifsAvant.equipes_natives_le === null && natifsAvant.benevoles_candidatures_ouvertes === false, 'par défaut : candidatures fermées, ancien outil encore source des accréditations');

  // --- Bascule : l'ancien outil reste la source jusqu'à la reprise, qui garde les accréditations existantes ---
  await db.exec(`insert into public.outils (id, titre, onglet, rubrique) values ('equipes', 'Équipes', 'equipes', 'equipes') on conflict (id) do nothing`);
  await db.exec(`insert into public.outils_docs (outil, chemin, doc_id, donnees) values
    ('equipes', 'profils', 'zoe-essai', '{"prenom": "Zoé", "nom": "Essai", "statut": "Bureau", "equipeId": ""}')`);
  let zoeAcc = (await accEq()).find(a => a.source_id === 'zoe-essai');
  vrai(zoeAcc && zoeAcc.source_cle === 'profil' && zoeAcc.role === 'Bureau', 'avant la reprise : un profil de l\'ancien outil reçoit toujours son accréditation');
  await db.exec(`update public.accreditations set zones = '{public,montage}' where id = '${zoeAcc.id}'`);
  await db.exec(`update public.accreditations set arrive_le = '2027-04-16T15:00:00Z' where id = '${zoeAcc.id}'`);
  const ancienProfils = (await accEq()).filter(a => a.source_cle === 'profil' && a.source_id !== 'zoe-essai' && a.arrive_le === null).length;

  await db.exec(`insert into public.personnes (prenom, nom, source, majeur) values ('Seule', 'Candidature', 'candidature', true)`);
  vrai((await q(`select equipes_natives_le from public.parametres`))[0].equipes_natives_le === null, 'une candidature ne fait jamais basculer la source à elle seule');
  await db.exec(`delete from public.personnes where prenom = 'Seule' and source = 'candidature'`);

  // Reprise (clé secrète) : équipes avec leurs codes, puis la personne avec son ancien identifiant
  const [eqScene] = await commeService(() => q(`insert into public.equipes (code, nom, couleur, canal, ordre) values ('scene', 'Scène et artistes', 'violet', 'Canal 3', 1) returning *`));
  const [zoe] = await commeService(() => q(`insert into public.personnes (prenom, nom, type, statut, source, ancien_id) values ('Zoé', 'Essai', 'bureau', 'accepte', 'reprise', 'zoe-essai') returning *`));
  vrai(zoe.source === 'reprise' && zoe.ancien_id === 'zoe-essai', 'reprise : source « reprise » et ancien identifiant gardés');
  vrai((await q(`select equipes_natives_le from public.parametres`))[0].equipes_natives_le !== null, 'première personne hors candidature : les tables natives deviennent la source');
  const zoeApres = (await q(`select * from public.accreditations where id = $1`, [zoeAcc.id]))[0];
  vrai(zoeApres && zoeApres.source_id === zoe.id && zoeApres.source_cle === 'personne', 'reprise : l\'accréditation existante est reprise (même ligne), rattachée à la personne');
  vrai(zoeApres.zones.join() === 'public,montage' && zoeApres.zones_manuelles === true && zoeApres.arrive_le !== null, 'reprise : zones choisies à la main et pointage gardés');
  vrai((await accEq()).filter(a => a.source_cle === 'profil' && a.arrive_le === null).length === 0 && ancienProfils >= 0,
    'après la bascule : les profils de l\'ancien outil ne donnent plus d\'accréditation (' + ancienProfils + ' retirées)');
  await comme('admin@test.fr', () => q(`update public.parametres set equipes_natives_le = null`));
  vrai((await q(`select equipes_natives_le from public.parametres`))[0].equipes_natives_le !== null, 'la bascule ne se défait pas par l\'API');

  // --- Équipes : code stable tiré du nom, couleurs, droits ---
  const [eqA] = await comme('eq-ecrit@test.fr', () => q(`insert into public.equipes (nom, couleur) values (' Accueil et billetterie ', 'bleu') returning *`));
  const [eqA2] = await comme('eq-ecrit@test.fr', () => q(`insert into public.equipes (nom) values ('Accueil et billetterie') returning code`));
  vrai(eqA.code === 'accueil-et-billetterie' && eqA2.code === 'accueil-et-billetterie-2' && eqA.nom === 'Accueil et billetterie', 'équipe : code stable tiré du nom, unique, jamais aléatoire');
  let m = await erreur('eq-ecrit@test.fr', () => q(`update public.equipes set code = 'autre' where id = $1`, [eqA.id]));
  vrai(m && m.includes('ne change pas'), 'équipe : le code ne change pas (zones d\'accréditation)');
  vrai(!!(await erreur('eq-ecrit@test.fr', () => q(`insert into public.equipes (nom, couleur) values ('X', 'lime')`))), 'équipe : couleur hors des 4 refusée');
  vrai(!!(await erreur('eq-lit@test.fr', () => q(`insert into public.equipes (nom) values ('Lecture')`))), 'équipes en lecture : aucun ajout');
  vrai((await comme('eq-lit@test.fr', () => q(`update public.equipes set nom = 'Pirate' returning id`))).length === 0, 'équipes en lecture : aucune modification');
  vrai((await comme('eq-lit@test.fr', () => q(`select id from public.equipes`))).length >= 3, 'équipes en lecture : lit les équipes');
  vrai((await comme('eq-aucun@test.fr', () => q(`select id from public.equipes`))).length === 0, 'sans la rubrique : aucune équipe');
  await comme('eq-ecrit@test.fr', () => q(`delete from public.equipes where code = 'accueil-et-billetterie-2'`));

  // --- Personnes et coordonnées ajoutées dans le QG ---
  const [max] = await comme('eq-ecrit@test.fr', () => q(`insert into public.personnes (prenom, nom, type, equipe_id, creneaux, source, ancien_id)
      values ('Max', 'Essai', 'bureau', $1, '{sam_soir,ven_installation,sam_soir}', 'candidature', 'pirate') returning *`, [eqA.id]));
  vrai(max.source === 'qg' && max.ancien_id === null, 'ajout dans le QG : source « qg », ni « candidature » ni ancien identifiant');
  vrai(max.creneaux.join() === 'ven_installation,sam_soir' && max.statut === 'candidat' && max.statut_par === 'eq-ecrit@test.fr', 'créneaux rangés sans doublon, statut et auteur notés');
  m = await erreur('eq-ecrit@test.fr', () => q(`insert into public.personnes (prenom, creneaux) values ('X', '{lundi}')`));
  vrai(m && m.includes('Créneau inconnu'), 'créneau inconnu refusé avec un message clair');
  vrai(!!(await erreur('eq-ecrit@test.fr', () => q(`insert into public.personnes (prenom, missions) values ('X', '{pirate}')`))), 'mission inconnue refusée');
  let accMax = await accDe(max.id);
  vrai(accMax && accMax.type === 'equipe' && accMax.role === 'Bureau' && accMax.zones.join() === 'public,backstage,scene,montage' && accMax.structure === 'Accueil et billetterie',
    'bureau : accrédité sans candidature à accepter, zones du statut Bureau, équipe en structure');
  m = await erreur('eq-ecrit@test.fr', () => q(`update public.personnes set statut = 'accepte' where id = $1`, [max.id]));
  vrai(m && m.includes('« Accepter »'), 'le statut ne se change pas en direct');

  await comme('eq-ecrit@test.fr', () => q(`insert into public.personnes_coordonnees (personne_id, telephone, email, notes) values ($1, ' 06 11 22 33 44 ', ' Max.Essai@Test.FR', 'Véhicule utilitaire')`, [max.id]));
  vrai((await q(`select email, telephone from public.personnes_coordonnees where personne_id = $1`, [max.id]))[0].email === 'max.essai@test.fr', 'coordonnées : adresse en minuscules, espaces retirés');
  m = await erreur('eq-ecrit@test.fr', () => q(`update public.personnes_coordonnees set email = 'pas-une-adresse' where personne_id = $1`, [max.id]));
  vrai(m && m.includes('Adresse e-mail invalide'), 'coordonnées : adresse invalide refusée');
  m = await erreur('eq-ecrit@test.fr', () => q(`update public.personnes_coordonnees set telephone = 'appelez-moi' where personne_id = $1`, [max.id]));
  vrai(m && m.includes('téléphone'), 'coordonnées : téléphone invalide refusé');
  await comme('eq-ecrit@test.fr', () => q(`update public.personnes_coordonnees set notes = 'Véhicule utilitaire, 9 places' where personne_id = $1`, [max.id]));
  vrai((await comme('eq-lit@test.fr', () => q(`select personne_id from public.personnes_coordonnees`))).length === 0, 'équipes en lecture : aucune coordonnée (téléphone, e-mail, notes)');
  vrai((await comme('eq-lit@test.fr', () => q(`select id from public.personnes where id = $1`, [max.id]))).length === 1, 'équipes en lecture : lit la personne (sans ses coordonnées)');
  vrai(!!(await erreur('eq-lit@test.fr', () => q(`insert into public.personnes_coordonnees (personne_id, notes) values ($1, 'x')`, [zoe.id]))), 'équipes en lecture : n\'écrit aucune coordonnée');
  vrai((await comme('eq-aucun@test.fr', () => q(`select id from public.personnes`))).length === 0, 'sans la rubrique : aucune personne');

  // --- Candidatures publiques : fermées par défaut ---
  m = await essai(candidater('eq-aucun@test.fr', BASE));
  vrai(m === 'Les candidatures ouvriront bientôt.', 'fermées : « Les candidatures ouvriront bientôt. »');
  vrai(!!(await essai(candidater(null, BASE))) && (await anonPeut()) === false, 'fermées : anon ne peut même pas appeler la fonction');
  await comme('eq-ecrit@test.fr', () => q(`update public.parametres set benevoles_candidatures_ouvertes = true`));
  vrai((await q(`select benevoles_candidatures_ouvertes o from public.parametres`))[0].o === false, 'seul l\'admin complet ouvre les candidatures');
  await comme('admin@test.fr', () => q(`update public.parametres set benevoles_candidatures_ouvertes = true`));
  vrai((await anonPeut()) === true, 'ouvertes : anon peut appeler benevole_candidater');
  vrai((await verifAnon()).length === 0, 'contrôle anonyme : la candidature ouverte est la seule exception admise');
  vrai((await q(`select count(*)::int n from public.journal where section = 'parametres' and details ? 'benevoles_candidatures_ouvertes'`))[0].n >= 1, 'ouverture notée au journal (feu vert)');

  // Champs contrôlés
  const cas = [
    [{ prenom: '' }, 'Indiquez votre prénom.'], [{ prenom: '<script>' }, 'Vérifiez votre prénom.'], [{ nom: '   ' }, 'Indiquez votre nom.'],
    [{ nom: 'x'.repeat(81) }, 'Vérifiez votre nom.'], [{ email: 'pas-une-adresse' }, 'Indiquez une adresse e-mail valide.'],
    [{ telephone: '12' }, 'Indiquez un numéro de téléphone valide.'], [{ creneaux: [] }, 'Choisissez au moins une disponibilité.'],
    [{ creneaux: ['lundi'] }, 'Disponibilité inconnue.'], [{ missions: ['pirate'] }, 'Mission inconnue.'],
    [{ ville: 'v'.repeat(81) }, 'Ville : 80 caractères au plus.'], [{ message: 'm'.repeat(1001) }, 'Votre message : 1 000 caractères au plus.'],
    [{ majeur: false }, 'Il faut avoir 18 ans ou plus le 16 avril 2027 pour être bénévole.'], [{ majeur: null }, 'Il faut avoir 18 ans ou plus le 16 avril 2027 pour être bénévole.'],
    [{ consentement: false }, 'Votre accord est nécessaire pour enregistrer votre candidature.']];
  let bons = 0;
  for (const [modif, attendu] of cas) if ((await essai(candidater(null, { ...BASE, ...modif }))) === attendu) bons++;
  vrai(bons === cas.length, `candidature : ${bons} / ${cas.length} champs contrôlés avec un message en français`);
  vrai((await q(`select count(*)::int n from public.personnes where source = 'candidature'`))[0].n === 0, 'candidature refusée : rien n\'est enregistré');

  // Candidature valide (anon)
  let r = (await candidater(null, BASE))[0].r;
  vrai(r.ok === true && r.message === 'Merci, votre candidature est bien enregistrée.', 'candidature valide : réponse « Merci »');
  const [lea] = await q(`select p.*, c.email, c.telephone, c.ville, c.message from public.personnes p join public.personnes_coordonnees c on c.personne_id = p.id where p.source = 'candidature'`);
  vrai(lea && lea.type === 'benevole' && lea.statut === 'candidat' && lea.majeur === true && lea.consentement_le !== null && lea.maj_par === 'candidature',
    'candidature : bénévole, candidat, majeur, consentement daté, auteur « candidature »');
  vrai(lea.email === 'lea.essai@test.fr' && lea.creneaux.join() === 'sam_matin,sam_soir' && lea.missions.join() === 'accueil,bars' && lea.ville === 'Bourg-en-Bresse',
    'candidature : adresse normalisée, créneaux et missions rangés, coordonnées à part');
  vrai(!(await accDe(lea.id)), 'candidat : aucune accréditation');
  // Anti-robot : champ piège, adresse déjà connue, plafond : réponse neutre, rien d'enregistré
  const nb = async () => (await q(`select count(*)::int n from public.personnes where source = 'candidature'`))[0].n;
  r = (await candidater(null, { ...BASE, email: 'robot@test.fr', piege: 'http://spam' }))[0].r;
  vrai(r.ok === true && (await nb()) === 1, 'champ piège rempli : même réponse, rien d\'enregistré');
  r = (await candidater(null, { ...BASE, prenom: 'Autre', email: 'LEA.essai@test.fr' }))[0].r;
  vrai(r.ok === true && (await nb()) === 1, 'adresse déjà connue : même réponse, aucun doublon, rien n\'est révélé');
  await db.exec(`insert into public.personnes (prenom, nom, source, majeur) select 'Plafond', 'Essai ' || g, 'candidature', true from generate_series(1, 2999) g`);
  r = (await candidater(null, { ...BASE, email: 'apres-plafond@test.fr' }))[0].r;
  vrai(r.ok === true && (await nb()) === 3000 && !(await q(`select 1 from public.personnes_coordonnees where email = 'apres-plafond@test.fr'`)).length, 'plafond de 3 000 candidatures : même réponse, rien d\'enregistré');
  let etat = (await comme('eq-lit@test.fr', () => q(`select public.equipes_etat() e`)))[0].e;
  vrai(etat.candidatures_ouvertes === true && etat.plafond_atteint === true && etat.candidatures === 3000 && etat.a_traiter >= 3000, 'equipes_etat : ouvertes, plafond atteint, à traiter (lecture suffit)');
  vrai(!!(await erreur('eq-aucun@test.fr', () => q(`select public.equipes_etat()`))), 'equipes_etat : refusé sans la rubrique');
  await db.exec(`delete from public.personnes where prenom = 'Plafond' and source = 'candidature'`);

  // --- Décider ---
  m = await erreur('eq-lit@test.fr', () => q(`select public.benevole_decider($1, 'accepte')`, [lea.id]));
  vrai(m === 'Accès refusé.', 'décider : refusé en lecture');
  vrai((await erreur('eq-ecrit@test.fr', () => q(`select public.benevole_decider($1, 'valide')`, [lea.id]))).includes('Statut inconnu'), 'décider : statut inconnu refusé');
  const [mineur] = await comme('eq-ecrit@test.fr', () => q(`insert into public.personnes (prenom, nom) values ('Tom', 'Essai') returning id`));
  m = await erreur('eq-ecrit@test.fr', () => q(`select public.benevole_decider($1, 'accepte')`, [mineur.id]));
  vrai(m && m.includes('Majorité non confirmée'), 'accepter un bénévole sans majorité confirmée : refusé');
  r = (await comme('eq-ecrit@test.fr', () => q(`select public.benevole_decider($1, 'accepte') r`, [lea.id])))[0].r;
  vrai(r.statut === 'accepte' && r.statut_par === 'eq-ecrit@test.fr' && r.accreditee === true && r.zones.join() === 'public', 'accepter : accrédité, zone public (la conséquence revient à l\'écran)');
  const accLea = await accDe(lea.id);
  vrai(accLea.type === 'benevole' && accLea.role === 'Bénévole' && accLea.nom === 'Léa Essai', 'accréditation bénévole : nom, rôle');

  // --- Postes : créneaux calculés, contrôles ---
  const poste = async (vals, email = 'eq-ecrit@test.fr') => (await comme(email, () => q(`insert into public.postes (nom, equipe_id, espace, jour, debut, fin, besoin, cle) values ($1, $2, $3, $4, $5, $6, $7, $8) returning *`,
    [vals.nom, vals.equipe_id ?? null, vals.espace ?? null, vals.jour, vals.debut, vals.fin, vals.besoin ?? 1, vals.cle ?? false])))[0];
  const P1 = await poste({ nom: 'Plateau', equipe_id: eqScene.id, espace: 'hall_a', jour: 'samedi', debut: '10:00:30', fin: '16:00' });
  const P2 = await poste({ nom: 'Loges', equipe_id: eqScene.id, jour: 'samedi', debut: '15:00', fin: '18:00', besoin: 2 });
  const P3 = await poste({ nom: 'Fermeture', equipe_id: eqA.id, espace: 'parvis', jour: 'samedi', debut: '21:00', fin: '01:00', besoin: 3 });
  const P4 = await poste({ nom: 'Installation', jour: 'vendredi', debut: '14:00', fin: '18:00', besoin: 2 });
  vrai(P1.creneaux.join() === 'sam_matin,sam_apres_midi' && P1.debut === '10:00:00' && P3.creneaux.join() === 'sam_soir' && P4.creneaux.join() === 'ven_installation',
    'poste : créneaux couverts calculés (passage de minuit compris), heures à la minute');
  vrai(!!(await essai(poste({ nom: 'X', espace: 'safe-zone', jour: 'samedi', debut: '10:00', fin: '11:00' }))), 'poste : espace hors de la liste refusé');
  m = await essai(poste({ nom: 'X', jour: 'samedi', debut: '10:00', fin: '10:00' }));
  vrai(m && m.includes('fin du poste'), 'poste : début et fin identiques refusés');
  vrai(!!(await essai(poste({ nom: 'X', jour: 'samedi', debut: '10:00', fin: '11:00' }, 'eq-lit@test.fr'))), 'postes en lecture : aucun ajout');

  // --- Placer, retirer ---
  const [jo] = await comme('eq-ecrit@test.fr', () => q(`insert into public.personnes (prenom, nom, majeur, creneaux) values ('Jo', 'Essai', true, '{sam_matin}') returning id`));
  m = await erreur('eq-ecrit@test.fr', () => q(`select public.equipes_affecter($1, $2)`, [P1.id, jo.id]));
  vrai(m === 'Acceptez d\'abord cette candidature.', 'placer un candidat : refusé');
  vrai(!!(await erreur('eq-ecrit@test.fr', () => q(`insert into public.affectations (poste_id, personne_id) values ($1, $2)`, [P1.id, lea.id]))), 'aucune affectation écrite en direct');
  vrai((await erreur('eq-lit@test.fr', () => q(`select public.equipes_affecter($1, $2)`, [P1.id, lea.id]))) === 'Accès refusé.', 'placer : refusé en lecture');
  r = (await comme('eq-ecrit@test.fr', () => q(`select public.equipes_affecter($1, $2) r`, [P1.id, lea.id])))[0].r;
  vrai(r.deja === false && r.places === 1 && r.besoin === 1 && r.hors_creneaux === false && r.cree_par === 'eq-ecrit@test.fr', 'placer : une place sur un, dans les disponibilités');
  vrai((await accDe(lea.id)).zones.join() === 'public,backstage,scene', 'placé dans l\'équipe scène : l\'accréditation prend les zones de l\'équipe du poste');
  const aff1 = r.id;
  r = (await comme('eq-ecrit@test.fr', () => q(`select public.equipes_affecter($1, $2) r`, [P1.id, lea.id])))[0].r;
  vrai(r.deja === true && r.id === aff1, 'placer deux fois : rien ne change (double clic)');
  await comme('eq-ecrit@test.fr', () => q(`select public.benevole_decider($1, 'accepte')`, [jo.id]));
  m = await erreur('eq-ecrit@test.fr', () => q(`select public.equipes_affecter($1, $2)`, [P1.id, jo.id]));
  vrai(m === 'Poste complet (1 sur 1) : augmentez le besoin pour ajouter quelqu\'un.', 'poste complet : refusé, le message dit quoi faire');
  m = await erreur('eq-ecrit@test.fr', () => q(`select public.equipes_affecter($1, $2)`, [P2.id, lea.id]));
  vrai(m === 'Cette personne est déjà sur « Plateau » à ce moment-là (samedi, 10:00 à 16:00).', 'deux postes au même moment : refusé, avec le poste en conflit');
  r = (await comme('eq-ecrit@test.fr', () => q(`select public.equipes_affecter($1, $2) r`, [P3.id, lea.id])))[0].r;
  vrai(r.deja === false && r.hors_creneaux === false, 'poste du soir (passe minuit) : pas de conflit avec le poste du jour');
  r = (await comme('eq-ecrit@test.fr', () => q(`select public.equipes_affecter($1, $2) r`, [P4.id, lea.id])))[0].r;
  vrai(r.hors_creneaux === true, 'poste hors des disponibilités déclarées : placé, signalé « hors_creneaux »');
  const aff4 = r.id;
  m = await erreur('eq-ecrit@test.fr', () => q(`update public.postes set besoin = 1 where id = $1`, [P4.id]));
  vrai(m === null, 'baisser le besoin au nombre de personnes placées : accepté');
  await comme('eq-ecrit@test.fr', () => q(`update public.postes set besoin = 3 where id = $1`, [P3.id]));
  await comme('eq-ecrit@test.fr', () => q(`select public.equipes_affecter($1, $2)`, [P3.id, max.id]));
  m = await erreur('eq-ecrit@test.fr', () => q(`update public.postes set besoin = 1 where id = $1`, [P3.id]));
  vrai(m && m.includes('déjà 2 personnes'), 'baisser le besoin sous le nombre de personnes placées : refusé');
  vrai((await comme('eq-lit@test.fr', () => q(`select id from public.affectations`))).length === 4, 'équipes en lecture : lit les affectations');
  r = (await comme('eq-ecrit@test.fr', () => q(`select public.equipes_retirer($1) r`, [aff4])))[0].r;
  vrai(r.id === aff4 && (await q(`select 1 from public.affectations where id = $1`, [aff4])).length === 0, 'retirer d\'un poste');
  vrai((await erreur('eq-ecrit@test.fr', () => q(`select public.equipes_retirer(gen_random_uuid())`))) === 'Affectation introuvable.', 'retirer : affectation inconnue');

  // --- Pointage du jour J : l'accréditation suit ---
  vrai((await erreur('eq-lit@test.fr', () => q(`select public.benevole_pointer($1)`, [aff1]))) === 'Accès refusé.', 'pointer : refusé en lecture');
  r = (await comme('eq-ecrit@test.fr', () => q(`select public.benevole_pointer($1) r`, [aff1])))[0].r;
  let al = await accDe(lea.id);
  vrai(r.arrive_le && r.arrive_par === 'eq-ecrit@test.fr' && r.accreditation_modifiee === true, 'pointer : arrivée et auteur notés');
  vrai(al.arrive_le && new Date(al.arrive_le).getTime() === new Date(r.arrive_le).getTime() && al.arrive_par === 'eq-ecrit@test.fr', 'pointer : l\'accréditation est marquée arrivée à la même heure (pas de double saisie)');
  const r2 = (await comme('eq-ecrit@test.fr', () => q(`select public.benevole_pointer($1, true) r`, [aff1])))[0].r;
  vrai(r2.arrive_le === r.arrive_le, 'pointer deux fois : l\'heure d\'arrivée ne bouge pas');
  r = (await comme('eq-ecrit@test.fr', () => q(`select public.benevole_pointer($1, false) r`, [aff1])))[0].r;
  vrai(r.arrive_le === null && (await accDe(lea.id)).arrive_le === null, 'annuler le pointage : l\'accréditation est annulée aussi');
  await db.exec(`update public.accreditations set arrive_le = '2027-04-17T08:00:00Z' where source_id = '${lea.id}'`);
  await comme('eq-ecrit@test.fr', () => q(`select public.benevole_pointer($1)`, [aff1]));
  await comme('eq-ecrit@test.fr', () => q(`select public.benevole_pointer($1, false)`, [aff1]));
  vrai(new Date((await accDe(lea.id)).arrive_le).toISOString() === '2027-04-17T08:00:00.000Z', 'annuler : une arrivée pointée ailleurs (mode accueil) n\'est pas effacée');
  await db.exec(`update public.accreditations set arrive_le = null where source_id = '${lea.id}'`);

  // --- Refuser, retirer : postes libérés, accréditation retirée ---
  await comme('eq-ecrit@test.fr', () => q(`update public.equipes set responsable_id = $1 where id = $2`, [lea.id, eqScene.id]));
  r = (await comme('eq-ecrit@test.fr', () => q(`select public.benevole_decider($1, 'retire') r`, [lea.id])))[0].r;
  vrai(r.affectations_retirees === 2 && r.responsable_retire === true && r.accreditee === false && !(await accDe(lea.id)), 'retirer : 2 postes libérés, plus responsable, plus d\'accréditation');
  m = await erreur('eq-ecrit@test.fr', () => q(`select public.equipes_affecter($1, $2)`, [P1.id, lea.id]));
  vrai(m && m.includes('refusée ou retirée'), 'placer une personne retirée : refusé');
  r = (await comme('eq-ecrit@test.fr', () => q(`select public.benevole_decider($1, 'retire') r`, [max.id])))[0].r;
  vrai(r.accreditee === false && !(await accDe(max.id)), 'bureau retiré : plus d\'accréditation');

  // --- Suppressions ---
  await comme('eq-ecrit@test.fr', () => q(`select public.benevole_decider($1, 'accepte')`, [max.id]));
  await comme('eq-ecrit@test.fr', () => q(`delete from public.equipes where id = $1`, [eqA.id]));
  vrai((await q(`select equipe_id from public.personnes where id = $1`, [max.id]))[0].equipe_id === null && (await q(`select equipe_id from public.postes where id = $1`, [P3.id]))[0].equipe_id === null,
    'équipe supprimée : ses membres et ses postes restent, sans équipe');
  vrai((await accDe(max.id)).structure === null, 'équipe supprimée : l\'accréditation suit');
  await comme('eq-ecrit@test.fr', () => q(`delete from public.personnes where id = $1`, [max.id]));
  vrai(!(await q(`select 1 from public.personnes_coordonnees where personne_id = $1`, [max.id])).length && !(await accDe(max.id)), 'personne supprimée : coordonnées et accréditation partent avec elle');

  // --- Journal : admin complet seulement, aucune coordonnée en clair ---
  const jn = await q(`select section, details from public.journal where section = any ($1)`, [TABLES]);
  vrai(jn.length > 0 && TABLES.every(t => jn.some(j => j.section === t)), 'journal : les 5 tables sont journalisées');
  const texteJournal = JSON.stringify(jn);
  vrai(!texteJournal.includes('max.essai@test.fr') && !texteJournal.includes('06 11 22 33 44') && !texteJournal.includes('Véhicule') && !texteJournal.includes('lea.essai@test.fr'),
    'journal : aucune adresse, aucun téléphone, aucune note en clair');
  vrai(jn.some(j => j.section === 'personnes_coordonnees' && j.details.notes === '(modifié)'), 'journal : une coordonnée modifiée est notée « (modifié) », sans sa valeur');
  vrai((await comme('eq-ecrit@test.fr', () => q(`select id from public.journal where section = any ($1)`, [TABLES]))).length === 0, 'journal des équipes : illisible sans être admin complet');
  vrai((await comme('admin@test.fr', () => q(`select id from public.journal where section = any ($1)`, [TABLES]))).length === jn.length, 'journal des équipes : lu par l\'admin complet');

  // --- Fermer : anon perd le droit ; anomalie signalée si le droit restait ---
  await comme('admin@test.fr', () => q(`update public.parametres set benevoles_candidatures_ouvertes = false`));
  vrai((await anonPeut()) === false && !!(await essai(candidater(null, { ...BASE, email: 'apres@test.fr' }))), 'fermées à nouveau : anon ne peut plus appeler la fonction');
  await db.exec(`grant execute on function ${SIG} to anon`);
  const anomalie = await verifAnon();
  vrai(anomalie.length === 1 && anomalie[0].objet.startsWith('public.benevole_candidater('), 'contrôle anonyme : droit resté ouvert alors que les candidatures sont fermées, signalé');
  await db.exec(`revoke execute on function ${SIG} from anon`);

  // --- Remise en état ---
  await db.exec(`
    delete from public.affectations; delete from public.postes; update public.equipes set responsable_id = null;
    delete from public.personnes; delete from public.equipes;
    delete from public.outils_docs where outil = 'equipes' and chemin = 'profils' and doc_id = 'zoe-essai';
    delete from public.accreditations where source = 'equipes' and (source_cle = 'personne' or source_id = 'zoe-essai');
    update public.parametres set equipes_natives_le = null, benevoles_candidatures_ouvertes = false;
    delete from public.journal where section = any (array['equipes', 'personnes', 'personnes_coordonnees', 'postes', 'affectations'])
       or (section = 'parametres' and (details ? 'benevoles_candidatures_ouvertes' or details ? 'equipes_natives_le'));
    delete from public.acces where email in ('eq-ecrit@test.fr', 'eq-lit@test.fr', 'eq-aucun@test.fr');
    delete from public.membres where email in ('eq-ecrit@test.fr', 'eq-lit@test.fr', 'eq-aucun@test.fr');
  `);
  await q(`select droits.accreditations_calculer('equipes')`);
  const fin = (await q(`select equipes_natives_le, benevoles_candidatures_ouvertes from public.parametres`))[0];
  vrai(fin.equipes_natives_le === null && fin.benevoles_candidatures_ouvertes === false && (await anonPeut()) === false
    && (await accEq()).filter(a => a.source_cle === 'profil').length === ancienProfils, 'remise en état : candidatures fermées, ancien outil source, accréditations d\'origine');
}
