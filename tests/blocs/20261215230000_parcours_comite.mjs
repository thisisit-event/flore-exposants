// Parcours complet d'un membre du comité (contrôle sans gluten et sans lactose des exposants), côté base.
// Décisions de Morgan : le comité n'a que l'onglet Exposants (écriture) ; certains reçoivent en plus des onglets
// stratégiques ; ce sont aussi des bénévoles (fiche personnes type « comite », espace équipe, missions).
// Les tests décrivent le comportement réel de la base. Les écarts avec les décisions sont signalés par « ÉCART » dans
// le libellé (comportement constaté, pas corrigé ici). Adresses fictives (@pc.test) ; base remise dans l'état trouvé.
export default async function ({ db, q, comme, erreur, vrai }) {
  console.log('\nParcours d\'un membre du comité (20261215230000)');
  const [p0] = await q(`select equipes_natives_le, benevole_espace_ouvert, demandes_acces_ouvertes, ouverture_exposants from public.parametres limit 1`);
  const journalAvant = Number((await q(`select coalesce(max(id), 0) n from public.journal`))[0].n);
  const ADMIN = 'admin@test.fr';
  const EQ = 'pc-equipes@test.fr';       // membre Équipes (écriture) : valide les demandes équipe
  const CLAIRE = 'claire@pc.test';       // le membre du comité suivi tout au long du parcours
  const LISE = 'lise@pc.test';           // comité en lecture seule sur Exposants
  const AUTRE = 'autre@pc.test';         // un autre bénévole
  const nb = async (email, table, where = '') => Number((await comme(email, () => q(`select count(*)::int n from ${table} ${where}`)))[0].n);
  const lignes = (r) => r.affectedRows;
  const hook = async (email) => JSON.stringify((await q(`select public.hook_avant_creation_compte($1) r`, [{ user: { email } }]))[0].r) === '{}';
  const mesAcces = async (email) => (await comme(email, () => q(`select rubrique, cible, niveau from public.mes_acces() order by rubrique`)))
    .map(a => `${a.rubrique}${a.cible ? ':' + a.cible : ''}:${a.niveau}`).join(',');
  const ids = { personnes: [], exposants: [], partenaires: [], artistes: [], postes: [], equipes: [], budget: [] };

  try {
    await q(`update public.parametres set equipes_natives_le = now(), benevole_espace_ouvert = true, demandes_acces_ouvertes = true, ouverture_exposants = true`);
    await q(`insert into public.membres (email, nom) values ($1, 'Essai Équipes')`, [EQ]);
    await q(`insert into public.acces (email, rubrique, niveau) values ($1, 'equipes', 'ecriture')`, [EQ]);

    // ------------------------------------------------------------------ Décor : un exposant et des données sensibles
    const [X] = await q(`insert into public.exposants (slug, emails_acces, nom_affiche, espace, acces_ouvert) values ('pc-expo', array['expo@pc.test'], 'Stand PC', 'jardin', true) returning id`);
    ids.exposants.push(X.id);
    const [PR] = await q(`insert into public.produits (exposant_id, nom, sans_gluten, sans_lactose, source) values ($1, 'Galette PC', true, true, 'emballe_mention') returning id`, [X.id]);
    const [DOC] = await q(`insert into public.documents (exposant_id, type, chemin, nom_original) values ($1, 'assurance', $2, 'rc.pdf') returning id`, [X.id, `${X.id}/assurance/rc.pdf`]);
    await q(`insert into public.documents_avis (document_id, verdict, avis) values ($1, 'doute', 'Dates de couverture à vérifier.')`, [DOC.id]);
    const [DEM] = await q(`insert into public.demandes (exposant_id, texte) values ($1, 'Puis-je apporter un frigo ?') returning id`, [X.id]);
    const [PA] = await q(`insert into public.partenaires (slug, nom, montant_ht) values ('pc-partenaire', 'Marque PC', 5000) returning id`);
    ids.partenaires.push(PA.id);
    const [BO] = await q(`insert into public.budget_operations (le, compte, libelle, montant, projet) values (current_date, 'Banque', 'Essai PC', 123.45, 'FLORE') returning id`);
    ids.budget.push(BO.id);
    const [AR] = await q(`insert into public.artistes (slug, nom) values ('pc-artiste', 'Artiste PC') returning id`);
    ids.artistes.push(AR.id);
    // Un autre bénévole avec sa mission
    const [EQP] = await q(`insert into public.equipes (code, nom) values ('pc-accueil', 'Accueil PC') returning id`); ids.equipes.push(EQP.id);
    const [PAU] = await q(`insert into public.personnes (prenom, nom, type, statut, majeur, source) values ('Autre', 'Essai', 'benevole', 'accepte', true, 'qg') returning id`);
    ids.personnes.push(PAU.id);
    await q(`insert into public.personnes_coordonnees (personne_id, email, telephone) values ($1, $2, '0600000001')`, [PAU.id, AUTRE]);
    const [POA] = await q(`insert into public.postes (nom, equipe_id, espace, jour, debut, fin, besoin) values ('Billetterie PC', $1, 'accueil', 'samedi', '09:00', '13:00', 2) returning id`, [EQP.id]);
    const [POC] = await q(`insert into public.postes (nom, equipe_id, espace, jour, debut, fin, besoin) values ('Tournée contrôle PC', $1, 'hall_a', 'samedi', '08:00', '10:00', 2) returning id`, [EQP.id]);
    ids.postes.push(POA.id, POC.id);
    await q(`insert into public.affectations (poste_id, personne_id) values ($1, $2)`, [POA.id, PAU.id]);
    // Demandes d'accès d'autres espaces, et lignes de journal hors exposants
    await comme(null, () => q(`select public.espace_acces_demander('partenaire', 'marque@pc.test', null, null, 'Marque PC')`));
    await comme(null, () => q(`select public.espace_acces_demander('exposant', 'boulange@pc.test', 'Bea', 'Essai', 'Boulange PC')`));
    await q(`insert into public.journal (qui, action, section, details) values ('essai', 'modification', 'partenaires', '{"montant_ht": 5000}'), ('essai', 'modification', 'personnes', '{"telephone": "x"}'), ('essai', 'modification', 'budget_operations', '{}')`);

    // ================================================================== 1. Parcours complet
    console.log('  1. Demande équipe, validation en comité, onglet Exposants');
    await comme(null, () => q(`select public.espace_acces_demander('equipe', ' Claire@PC.test ', 'Claire', 'Essai', null, 'Je veux contrôler les stands')`));
    const dC = (await q(`select id, statut from public.demandes_acces where email = $1`, [CLAIRE]))[0];
    vrai(dC && dC.statut === 'nouvelle', 'demande équipe enregistrée (adresse normalisée)');
    vrai(!(await hook(CLAIRE)), 'avant validation : aucune création de compte');
    vrai(!!(await erreur(CLAIRE, () => q(`select public.espace_acces_valider($1, null, 'comite')`, [dC.id]))), 'la personne ne valide pas sa propre demande');
    const vC = (await comme(EQ, () => q(`select public.espace_acces_valider($1, null, 'comite') r`, [dC.id])))[0].r;
    const pC = (await q(`select p.id, p.type, p.statut, c.email from public.personnes p join public.personnes_coordonnees c on c.personne_id = p.id where p.id = $1`, [vC.cible]))[0];
    ids.personnes.push(vC.cible);
    vrai(pC.type === 'comite' && pC.statut === 'en_attente' && pC.email === CLAIRE, 'validée en comité : personne type comite créée en attente (majorité à confirmer), coordonnées');
    vrai(!(await hook(CLAIRE)) && (await comme(CLAIRE, () => q(`select public.benevole_espace_lire() r`)))[0].r === null, 'en attente : ni connexion ni espace équipe');
    let mj = await erreur(EQ, () => q(`select public.benevole_decider($1, 'accepte')`, [vC.cible]));
    vrai(mj && mj.startsWith('Majorité non confirmée'), 'acceptée sans majorité confirmée : refusé (comme un bénévole)');
    await comme(EQ, () => q(`update public.personnes set majeur = true where id = $1`, [vC.cible]));
    await comme(EQ, () => q(`select public.benevole_decider($1, 'accepte')`, [vC.cible]));
    vrai((await q(`select statut from public.personnes where id = $1`, [vC.cible]))[0].statut === 'accepte' && (await hook(CLAIRE)),
      'majorité confirmée puis acceptée : création de compte possible (espace équipe)');
    vrai((await mesAcces(CLAIRE)) === '' && (await nb(CLAIRE, 'public.exposants')) === 0
      && (await comme(CLAIRE, () => q(`select public.est_admin() a`)))[0].a === false,
      'la validation seule ne donne aucun onglet du Dashboard (aucun lien personnes vers membres)');
    vrai((await comme(CLAIRE, () => q(`select public.benevole_espace_lire() r`)))[0].r.moi.type === 'comite', 'espace équipe ouvert dès la validation');
    // Le QG donne l'onglet : membres + acces_definir, administrateur complet seulement
    vrai(!!(await erreur(EQ, () => q(`insert into public.membres (email, nom) values ($1, 'Claire Essai')`, [CLAIRE]))), 'un membre Équipes ne crée pas de membre du Dashboard');
    await comme(ADMIN, () => q(`insert into public.membres (email, nom, fonction) values ($1, 'Claire Essai', 'Comité')`, [CLAIRE]));
    vrai(!!(await erreur(CLAIRE, () => q(`select public.acces_definir($1, $2)`, [CLAIRE, JSON.stringify([{ rubrique: 'compta', niveau: 'ecriture' }])]))), 'le comité ne se donne pas d\'accès lui-même');
    await comme(ADMIN, () => q(`select public.acces_definir($1, $2)`, [CLAIRE, JSON.stringify([{ rubrique: 'exposants', niveau: 'ecriture' }])]));
    vrai((await mesAcces(CLAIRE)) === 'exposants:ecriture', 'mes_acces : exactement l\'onglet Exposants en écriture');
    const dr = (await comme(CLAIRE, () => q(`select public.est_admin() a, public.est_admin_complet() c, public.peut('exposants', 'ecriture') e, public.peut_modifier_exposant($1) m`, [X.id])))[0];
    vrai(dr.a === true && dr.c === false && dr.e === true && dr.m === true, 'est_admin vrai, est_admin_complet faux, écriture sur chaque exposant');

    // ================================================================== 2. Comité seul (Exposants écriture)
    console.log('  2. Comité seul : ce qu\'il lit, écrit, et ne lit pas');
    vrai((await nb(CLAIRE, 'public.exposants', `where id = '${X.id}'`)) === 1, 'lit les exposants');
    vrai((await nb(CLAIRE, 'public.produits', `where exposant_id = '${X.id}'`)) === 1, 'lit les produits');
    vrai((await nb(CLAIRE, 'public.documents', `where exposant_id = '${X.id}'`)) === 1, 'lit les documents');
    vrai((await nb(CLAIRE, 'public.documents_avis', `where document_id = '${DOC.id}'`)) === 1, 'lit l\'avis de Claude sur les pièces');
    vrai((await nb(CLAIRE, 'public.demandes', `where exposant_id = '${X.id}'`)) === 1, 'lit les demandes de l\'exposant');
    vrai(lignes(await comme(CLAIRE, () => db.query(`update public.documents set etat = 'valide' where id = $1`, [DOC.id]))) === 1
      && (await q(`select etat from public.documents where id = $1`, [DOC.id]))[0].etat === 'valide', 'valide un document');
    vrai(lignes(await comme(CLAIRE, () => db.query(`update public.documents set etat = 'a_refaire', commentaire_flore = 'Attestation périmée' where id = $1`, [DOC.id]))) === 1, 'met un document « à refaire » avec un commentaire');
    await comme(CLAIRE, () => q(`update public.exposants set produits_verifies_le = now() where id = $1`, [X.id]));
    vrai((await q(`select produits_verifies_par p from public.exposants where id = $1`, [X.id]))[0].p === CLAIRE, 'coche « produits vérifiés » (auteur posé par la base)');
    await comme(CLAIRE, () => q(`update public.demandes set reponse = 'Oui, branché sur votre coffret.' where id = $1`, [DEM.id]));
    const dm = (await q(`select statut, repondu_par from public.demandes where id = $1`, [DEM.id]))[0];
    vrai(dm.statut === 'repondue' && dm.repondu_par === CLAIRE, 'répond à une demande de l\'exposant');
    vrai((await erreur(CLAIRE, () => q(`insert into public.echanges (exposant_id, type, texte) values ($1, 'appel', 'Appel de contrôle')`, [X.id]))) === null, 'note un échange avec l\'exposant');
    vrai(!!(await erreur(CLAIRE, () => q(`insert into public.documents_avis (document_id, verdict, avis) values ($1, 'conforme', 'x') on conflict (document_id) do update set verdict = 'conforme'`, [DOC.id]))),
      'n\'écrit pas d\'avis (documents_avis)');
    vrai(lignes(await comme(CLAIRE, () => db.query(`update public.documents_avis set verdict = 'conforme' where document_id = $1`, [DOC.id]))) === 0
      && lignes(await comme(CLAIRE, () => db.query(`delete from public.documents_avis where document_id = $1`, [DOC.id]))) === 0, 'ne modifie ni ne supprime un avis');
    vrai(!!(await erreur(CLAIRE, () => q(`insert into public.exposants (slug, emails_acces) values ('pc-pirate', array['p@pc.test'])`))), 'ne crée pas d\'exposant');
    vrai(lignes(await comme(CLAIRE, () => db.query(`delete from public.exposants where id = $1`, [X.id]))) === 0, 'ne supprime pas d\'exposant');
    // Ne lit pas
    vrai((await nb(CLAIRE, 'public.budget_operations')) === 0 && (await q(`select count(*)::int n from public.budget_operations`))[0].n >= 1, 'ne lit pas la compta (opérations bancaires)');
    vrai((await nb(CLAIRE, 'public.budget_etat')) === 0 && (await nb(CLAIRE, 'public.budget_lignes')) === 0 && (await nb(CLAIRE, 'public.notes_de_frais')) === 0, 'ne lit pas le budget ni les notes de frais');
    vrai((await nb(CLAIRE, 'public.partenaires')) === 0, 'ne lit pas les partenaires (ni leurs montants)');
    vrai((await nb(CLAIRE, 'public.artistes')) === 0 && (await nb(CLAIRE, 'public.artistes_couts')) === 0, 'ne lit pas les artistes ni leurs coûts');
    vrai((await nb(CLAIRE, 'public.membres')) === 0 && (await nb(CLAIRE, 'public.acces')) === 0 && (await nb(CLAIRE, 'public.admins')) === 0, 'ne lit pas les membres ni les accès des autres');
    vrai((await nb(CLAIRE, 'public.paiements')) === 0 && (await nb(CLAIRE, 'public.actions')) === 0, 'ne lit pas les paiements ni la liste d\'actions');
    vrai((await nb(CLAIRE, 'public.personnes')) === 0 && (await nb(CLAIRE, 'public.personnes_coordonnees')) === 0
      && (await nb(CLAIRE, 'public.affectations')) === 0 && (await nb(CLAIRE, 'public.personnes_dispos')) === 0, 'ne lit pas les fiches, coordonnées, missions ni dispos des autres bénévoles');
    const da = (await comme(CLAIRE, () => q(`select espace from public.demandes_acces where email like '%@pc.test'`))).map(d => d.espace);
    vrai(!da.includes('partenaire') && !da.includes('equipe'), 'ne lit pas les demandes d\'accès partenaire ni équipe');
    vrai(!da.includes('exposant'), 'ne lit pas les demandes d\'accès exposant (adresse, message) : administrateur complet seulement');
    const autreDem = (await q(`select id from public.demandes_acces where email = 'boulange@pc.test'`))[0].id;
    for (const [f, a] of [['espace_acces_valider($1)', [autreDem]], ['espace_acces_refuser($1)', [autreDem]], ['espace_acces_donner(\'exposant\', \'y@pc.test\')', []]]) {
      vrai(!!(await erreur(CLAIRE, () => q(`select public.${f}`, a))), `demande d'accès exposant : ${f.replace(/\(.*/, '')} refusé au comité`);
    }
    vrai((await q(`select statut from public.demandes_acces where id = $1`, [autreDem]))[0].statut === 'nouvelle'
      && (await q(`select count(*)::int n from public.exposants where 'boulange@pc.test' = any (emails_acces) or 'y@pc.test' = any (emails_acces)`))[0].n === 0,
      'rien de créé ni de traité');
    const vB = (await comme(ADMIN, () => q(`select public.espace_acces_valider($1) r`, [autreDem])))[0].r;
    ids.exposants.push(vB.cible);
    vrai(!!vB.cible && (await q(`select acces_ouvert from public.exposants where id = $1`, [vB.cible]))[0].acces_ouvert, 'l\'administrateur complet valide la demande exposant');
    const dRet = (await q(`select id from public.demandes_acces where email = 'boulange@pc.test'`))[0].id;
    vrai(!!(await erreur(CLAIRE, () => q(`select public.espace_acces_retirer($1)`, [dRet]))), 'le comité ne retire pas un accès exposant');
    await comme(ADMIN, () => q(`select public.espace_acces_retirer($1)`, [dRet]));
    vrai(!!(await erreur(CLAIRE, () => q(`select public.espace_acces_reexaminer($1)`, [dRet]))), 'le comité ne réexamine pas une demande exposant');
    let mc = await erreur(CLAIRE, () => q(`update public.exposants set emails_acces = emails_acces || array['intrus@pc.test'] where id = $1`, [X.id]));
    vrai(mc && mc.startsWith('Seul l\'administrateur complet'), 'n\'ajoute pas d\'adresse de connexion à un exposant');
    mc = await erreur(CLAIRE, () => q(`update public.exposants set acces_ouvert = false where id = $1`, [X.id]));
    vrai(mc && mc.startsWith('Seul l\'administrateur complet'), 'ne ferme ni n\'ouvre l\'espace d\'un exposant');
    vrai((await q(`select emails_acces, acces_ouvert from public.exposants where id = $1`, [X.id]))[0].emails_acces.join() === 'expo@pc.test', 'adresses intactes');
    vrai(lignes(await comme(CLAIRE, () => db.query(`update public.exposants set note_interne = 'Contrôle fait', emails_acces = emails_acces where id = $1`, [X.id]))) === 1,
      'modifie toujours le reste de la fiche (adresses inchangées acceptées)');
    vrai(lignes(await comme(ADMIN, () => db.query(`update public.exposants set emails_acces = emails_acces || array['collegue@pc.test'] where id = $1`, [X.id]))) === 1,
      'l\'administrateur complet ajoute une adresse en direct');
    await comme('expo@pc.test', () => q(`select public.espace_retirer_acces('collegue@pc.test')`));
    await comme('expo@pc.test', () => q(`select public.espace_ajouter_acces('collegue2@pc.test')`));
    vrai((await q(`select emails_acces from public.exposants where id = $1`, [X.id]))[0].emails_acces.join() === 'collegue2@pc.test,expo@pc.test',
      'l\'exposant gère toujours ses collègues par ses fonctions');
    await q(`update public.exposants set emails_acces = array['expo@pc.test'] where id = $1`, [X.id]);
    vrai(!!(await erreur(CLAIRE, () => q(`select public.espace_acces_donner('equipe', 'x@pc.test', 'X', 'Essai', null, null, 'comite')`))), 'ne donne pas d\'accès équipe');
    vrai(!!(await erreur(CLAIRE, () => q(`select public.espace_acces_donner('partenaire', 'x@pc.test')`))), 'ne donne pas d\'accès partenaire');
    vrai(!!(await erreur(CLAIRE, () => q(`select public.acces_espaces_de($1)`, [AUTRE]))) && !!(await erreur(CLAIRE, () => q(`select public.ouverture_exposants_regler(false)`))),
      'ni les espaces d\'une adresse, ni le feu vert d\'ouverture');
    // Paramètres : lus en entier (est_admin), jamais modifiés
    vrai((await nb(CLAIRE, 'public.parametres')) === 1, 'lit la ligne parametres (règle est_admin : formulaire, dates, interrupteurs, infos bénévoles)');
    vrai(lignes(await comme(CLAIRE, () => db.query(`update public.parametres set demandes_acces_ouvertes = false`))) === 0, 'ne modifie pas les paramètres');
    // Journal : seulement l'historique des dossiers exposants
    const js = (await comme(CLAIRE, () => q(`select distinct coalesce(section, '') s from public.journal where id > $1`, [journalAvant]))).map(j => j.s);
    vrai(!js.includes('partenaires') && !js.includes('personnes') && !js.includes('budget_operations') && !js.includes('membres') && !js.includes('acces'),
      'journal : rien hors exposants (partenaires, personnes, budget, membres, accès)');
    vrai((await comme(CLAIRE, () => q(`select count(*)::int n from public.journal where exposant_id = $1`, [X.id])))[0].n >= 1, 'journal : lit l\'historique du dossier exposant');
    // Balayage : toutes les tables publiques où le comité lit au moins une ligne
    const permises = ['exposants', 'produits', 'documents', 'documents_avis', 'demandes', 'echanges', 'relances', 'journal', 'contenus', 'emplacements',
      'demandes_acces', 'parametres', 'options_catalogue', 'exposant_options', 'ressources', 'dossiers_archives', 'implantation', 'zones',
      'documents_a_signer', 'documents_a_signer_versions', 'signatures', 'notifications', 'guide_exposant', 'renforts', 'exposants_vus', 'paiements_exposants'];
    const tables = (await q(`select tablename t from pg_tables where schemaname = 'public' order by 1`)).map(t => t.t);
    const lues = [];
    for (const t of tables) {
      let n = 0;
      try { n = await nb(CLAIRE, `public.${t}`); } catch (e) { n = 0; }
      if (n > 0) lues.push(t);
    }
    const hors = lues.filter(t => !permises.includes(t));
    vrai(hors.length === 0, 'balayage : le comité ne lit que des tables de l\'onglet Exposants' + (hors.length ? ' (hors liste : ' + hors.join(', ') + ')' : ''));

    // ================================================================== 3. Comité en lecture seule sur Exposants
    console.log('  3. Comité en lecture seule');
    await comme(ADMIN, () => q(`insert into public.membres (email, nom, fonction) values ($1, 'Lise Essai', 'Comité')`, [LISE]));
    await comme(ADMIN, () => q(`select public.acces_definir($1, $2)`, [LISE, JSON.stringify([{ rubrique: 'exposants', niveau: 'lecture' }])]));
    vrai((await comme(LISE, () => q(`select public.est_admin() a, public.peut_modifier_exposant($1) m`, [X.id])))[0].a === true, 'est_admin() vrai en lecture seule (règle : toute la rubrique exposants, lecture ou écriture)');
    vrai((await nb(LISE, 'public.exposants', `where id = '${X.id}'`)) === 1 && (await nb(LISE, 'public.documents_avis', `where document_id = '${DOC.id}'`)) === 1, 'lit exposants et avis');
    vrai(lignes(await comme(LISE, () => db.query(`update public.documents set etat = 'valide' where id = $1`, [DOC.id]))) === 0, 'ne valide pas un document');
    vrai(lignes(await comme(LISE, () => db.query(`update public.exposants set produits_verifies_le = now() where id = $1`, [X.id]))) === 0, 'ne coche pas « produits vérifiés »');
    vrai(lignes(await comme(LISE, () => db.query(`update public.demandes set reponse = 'Non' where id = $1`, [DEM.id]))) === 0, 'ne répond pas à une demande');
    vrai(!!(await erreur(LISE, () => q(`insert into public.echanges (exposant_id, type, texte) values ($1, 'appel', 'x')`, [X.id]))), 'ne note pas d\'échange');
    vrai(lignes(await comme(LISE, () => db.query(`update public.produits set nom = 'Pirate' where id = $1`, [PR.id]))) === 0, 'ne modifie pas un produit');
    vrai(!!(await erreur(LISE, () => q(`insert into public.documents_avis (document_id, verdict, avis) values ($1, 'conforme', 'x')`, [DOC.id]))), 'n\'écrit pas d\'avis');
    await comme(null, () => q(`select public.espace_acces_demander('exposant', 'glace@pc.test', 'Gil', null, 'Glacier PC')`));
    const dG = (await q(`select id from public.demandes_acces where email = 'glace@pc.test'`))[0].id;
    vrai(!!(await erreur(LISE, () => q(`select public.espace_acces_valider($1)`, [dG]))), 'ne valide pas une demande d\'accès exposant');
    vrai((await nb(LISE, 'public.demandes_acces', `where email = 'glace@pc.test'`)) === 0, 'ne lit pas les demandes d\'accès exposant');

    // ================================================================== 4. Comité + onglets stratégiques
    console.log('  4. Comité avec onglets stratégiques en plus');
    const dmd = (await comme(CLAIRE, () => q(`select public.acces_demander('compta', 'lecture', 'Suivi des coûts du contrôle') r`)))[0].r;
    vrai(!!(await erreur(CLAIRE, () => q(`select public.acces_demande_traiter($1, true)`, [dmd.id]))), 'le comité n\'accorde pas sa propre demande');
    await comme(ADMIN, () => q(`select public.acces_demande_traiter($1, true)`, [dmd.id]));
    await comme(ADMIN, () => q(`select public.acces_definir($1, $2)`, [CLAIRE, JSON.stringify([{ rubrique: 'exposants', niveau: 'ecriture' }, { rubrique: 'compta', niveau: 'lecture' }, { rubrique: 'artistes', niveau: 'ecriture' }])]));
    vrai((await mesAcces(CLAIRE)) === 'artistes:ecriture,compta:lecture,exposants:ecriture', 'mes_acces : Exposants + Compta (lecture) + Artistes (écriture), rien d\'autre');
    vrai((await nb(CLAIRE, 'public.budget_operations', `where id = '${BO.id}'`)) === 1, 'compta lecture : lit les opérations bancaires');
    vrai(lignes(await comme(CLAIRE, () => db.query(`update public.budget_operations set libelle = 'Pirate' where id = $1`, [BO.id]))) === 0, 'compta lecture : ne les modifie pas');
    vrai(lignes(await comme(CLAIRE, () => db.query(`update public.artistes set scene = 'Grande scène' where id = $1`, [AR.id]))) === 1, 'artistes écriture : modifie un artiste');
    vrai((await nb(CLAIRE, 'public.partenaires')) === 0 && (await nb(CLAIRE, 'public.personnes')) === 0 && (await nb(CLAIRE, 'public.membres')) === 0,
      'toujours ni partenaires, ni fiches bénévoles, ni membres');
    const pv = (await comme(CLAIRE, () => q(`select public.peut('partenaires') pa, public.peut('artistes_contrats') ac, public.peut('equipes') eq, public.peut('compta', 'ecriture') ce, public.est_admin_complet() c`)))[0];
    vrai(!pv.pa && !pv.ac && !pv.eq && !pv.ce && !pv.c, 'pas de partenaires, contrats d\'artistes, équipes, compta en écriture ni admin complet');
    vrai(!!(await erreur(CLAIRE, () => q(`select public.acces_definir($1, $2)`, [CLAIRE, JSON.stringify([{ rubrique: 'partenaires', niveau: 'ecriture' }])]))), 'ne s\'élargit toujours pas ses accès');

    // ================================================================== 5. Comité qui est aussi bénévole
    console.log('  5. Espace équipe du membre du comité');
    await comme(EQ, () => q(`select public.equipes_affecter($1, $2)`, [POC.id, vC.cible]));
    const esp = (await comme(CLAIRE, () => q(`select public.benevole_espace_lire() r`)))[0].r;
    vrai(esp.moi.id === vC.cible && esp.moi.type === 'comite', 'lit sa fiche (type comité)');
    vrai(esp.postes.length === 1 && esp.postes[0].nom === 'Tournée contrôle PC', 'voit sa mission, et seulement la sienne');
    vrai(!JSON.stringify(esp).includes('0600000001') && !JSON.stringify(esp).includes(AUTRE), 'aucune coordonnée d\'un autre bénévole dans son espace');
    await comme(CLAIRE, () => q(`select public.membre_envies($1, 'Plutôt le Jardin')`, [['jardin', 'billetterie']]));
    vrai((await q(`select missions from public.personnes where id = $1`, [vC.cible]))[0].missions.join() === 'billetterie,jardin', 'modifie ses envies de missions (rangées dans l\'ordre de la liste)');
    vrai(!!(await erreur(CLAIRE, () => q(`select public.membre_envies($1)`, [['pirate']]))), 'mission inconnue refusée');
    await comme(CLAIRE, () => q(`select public.membre_dispos($1)`, [JSON.stringify([{ jour: '2027-04-17', debut: '08:00', fin: '13:00' }])]));
    vrai((await q(`select creneaux from public.personnes where id = $1`, [vC.cible]))[0].creneaux.includes('sam_matin'), 'modifie ses dispos (créneaux recalculés)');
    vrai((await q(`select missions from public.personnes where id = $1`, [PAU.id]))[0].missions.join() === '', 'les fonctions n\'écrivent que sa propre fiche');
    vrai((await nb(CLAIRE, 'public.personnes')) === 0 && (await nb(CLAIRE, 'public.affectations')) === 0 && (await nb(CLAIRE, 'public.postes')) === 0,
      'aucune lecture directe des tables Équipes');
    await q(`update public.parametres set benevole_espace_ouvert = false`);
    vrai((await comme(CLAIRE, () => q(`select public.benevole_espace_lire() r`)))[0].r === null && (await nb(CLAIRE, 'public.exposants', `where id = '${X.id}'`)) === 1,
      'espace équipe fermé par l\'interrupteur : l\'onglet Exposants reste (droits séparés)');
    await q(`update public.parametres set benevole_espace_ouvert = true`);

    // ================================================================== 6. Changement de type
    console.log('  6. Comité vers bureau, comité vers bénévole');
    const avant = await mesAcces(CLAIRE);
    await comme(EQ, () => q(`update public.personnes set type = 'bureau' where id = $1`, [vC.cible]));
    vrai((await comme(CLAIRE, () => q(`select public.benevole_espace_lire() r`)))[0].r.moi.type === 'bureau' && (await mesAcces(CLAIRE)) === avant,
      'passage au bureau : le type change, les onglets du Dashboard ne bougent pas (aucun droit lié au type)');
    await comme(EQ, () => q(`update public.personnes set type = 'comite' where id = $1`, [vC.cible]));
    mj = await erreur(EQ, () => q(`update public.personnes set majeur = false where id = $1`, [vC.cible]));
    vrai(mj && mj.startsWith('Majorité non confirmée'), 'membre du comité accepté déclaré mineur : refusé');
    await comme(EQ, () => q(`update public.personnes set type = 'benevole' where id = $1`, [vC.cible]));
    vrai((await mesAcces(CLAIRE)) === avant && (await nb(CLAIRE, 'public.exposants', `where id = '${X.id}'`)) === 1,
      'ÉCART (documenté) : redevenue bénévole simple, garde l\'onglet Exposants tant que l\'admin ne retire pas l\'accès');
    vrai((await comme(CLAIRE, () => q(`select public.benevole_espace_lire() r`)))[0].r.moi.type === 'benevole', 'bénévole simple : espace équipe intact');
    await comme(EQ, () => q(`update public.personnes set type = 'comite' where id = $1`, [vC.cible]));

    // ================================================================== 7. Retrait et remise en place
    console.log('  7. Retrait et remise en place');
    const rt = (await comme(EQ, () => q(`select public.espace_acces_retirer($1) r`, [dC.id])))[0].r;
    vrai(rt.coupes === 1 && (await q(`select statut from public.personnes where id = $1`, [vC.cible]))[0].statut === 'retire', 'retrait de l\'équipe : personne retirée');
    vrai((await q(`select count(*)::int n from public.affectations where personne_id = $1`, [vC.cible]))[0].n === 0, 'ses missions non pointées sont libérées');
    vrai((await comme(CLAIRE, () => q(`select public.benevole_espace_lire() r`)))[0].r === null && !!(await erreur(CLAIRE, () => q(`select public.membre_envies($1)`, [['jardin']]))),
      'plus d\'espace équipe (lecture nulle, écriture refusée)');
    vrai((await q(`select actif from public.membres where email = $1`, [CLAIRE]))[0].actif === false, 'retirée de l\'équipe : son membre du Dashboard est désactivé d\'office');
    const off = (await comme(CLAIRE, () => q(`select public.est_admin() a`)))[0].a;
    vrai(off === false && (await nb(CLAIRE, 'public.exposants')) === 0 && (await nb(CLAIRE, 'public.documents_avis')) === 0 && (await nb(CLAIRE, 'public.budget_operations')) === 0,
      'plus aucune lecture (Exposants, avis, compta)');
    vrai(lignes(await comme(CLAIRE, () => db.query(`update public.documents set etat = 'valide' where id = $1`, [DOC.id]))) === 0 && (await mesAcces(CLAIRE)) === '', 'plus aucune écriture ni onglet');
    vrai(!(await hook(CLAIRE)), 'plus de création de compte');
    vrai((await q(`select count(*)::int n from public.acces where email = $1`, [CLAIRE]))[0].n === 3, 'ses accès restent notés (réactivation à l\'identique possible)');
    const cp = (await comme(ADMIN, () => q(`select public.acces_couper_espaces($1) r`, [CLAIRE])))[0].r;
    vrai(Object.keys(cp.coupes).length === 0 && cp.restants.length === 0 && cp.erreurs.length === 0, 'acces_couper_espaces : plus rien à couper');
    // Autres profils : bureau désactivé aussi, bénévole simple non concerné (un bénévole n'a pas d'accès au Dashboard par son type)
    for (const [mail, type, attendu] of [['bob@pc.test', 'bureau', false], ['ben@pc.test', 'benevole', true]]) {
      const [pp] = await q(`insert into public.personnes (prenom, nom, type, statut, majeur, source) values ('Essai', $1, $2, 'accepte', true, 'qg') returning id`, [type, type]);
      ids.personnes.push(pp.id);
      await q(`insert into public.personnes_coordonnees (personne_id, email) values ($1, $2)`, [pp.id, mail]);
      await q(`insert into public.membres (email, nom) values ($1, 'Essai')`, [mail]);
      await comme(EQ, () => q(`select public.benevole_decider($1, 'retire')`, [pp.id]));
      vrai((await q(`select actif from public.membres where email = $1`, [mail]))[0].actif === attendu, `${type} retiré de l'équipe : membre du Dashboard ${attendu ? 'inchangé' : 'désactivé'}`);
    }
    await comme(EQ, () => q(`select public.espace_acces_reexaminer($1)`, [dC.id]));
    await comme(EQ, () => q(`select public.espace_acces_valider($1, null, 'comite')`, [dC.id]));
    // Depuis le 20/12, revalider l'accès ne vaut pas acceptation : comité de nouveau « en attente », sans espace, puis accepté dans l'Organigramme
    vrai((await q(`select statut, type from public.personnes where id = $1`, [vC.cible]))[0].statut === 'en_attente'
      && (await comme(CLAIRE, () => q(`select public.benevole_espace_lire() r`)))[0].r === null, 'accès revalidé : même fiche, en attente, pas encore d\'espace');
    await comme(EQ, () => q(`select public.benevole_decider($1, 'accepte')`, [vC.cible]));
    vrai((await q(`select statut, type from public.personnes where id = $1`, [vC.cible]))[0].statut === 'accepte'
      && (await comme(CLAIRE, () => q(`select public.benevole_espace_lire() r`)))[0].r.moi.id === vC.cible, 'remise dans l\'équipe (Organigramme) : même fiche, espace équipe rouvert');
    vrai((await q(`select actif from public.membres where email = $1`, [CLAIRE]))[0].actif === false && (await nb(CLAIRE, 'public.exposants')) === 0,
      'la remise dans l\'équipe ne réactive pas le Dashboard');
    await comme(ADMIN, () => q(`update public.membres set actif = true where email = $1`, [CLAIRE]));
    vrai((await nb(CLAIRE, 'public.exposants', `where id = '${X.id}'`)) === 1 && (await mesAcces(CLAIRE)) === avant, 'réactivé à la main par l\'admin : ses onglets reviennent tels quels');
    await comme(ADMIN, () => q(`select public.acces_definir($1, '[]')`, [CLAIRE]));
    vrai((await nb(CLAIRE, 'public.exposants')) === 0 && (await mesAcces(CLAIRE)) === '' && (await comme(CLAIRE, () => q(`select public.benevole_espace_lire() r`)))[0].r !== null,
      'onglets retirés par l\'admin : plus d\'Exposants, l\'espace équipe reste');

    // ================================================================== 8. Anonyme
    console.log('  8. Anonyme');
    for (const t of ['exposants', 'produits', 'documents', 'documents_avis', 'demandes', 'echanges', 'demandes_acces', 'personnes', 'personnes_coordonnees', 'affectations', 'postes', 'membres', 'acces', 'parametres', 'budget_operations', 'partenaires']) {
      vrai(!!(await erreur(null, () => q(`select 1 from public.${t} limit 1`))), `anon ne lit pas ${t}`);
    }
    for (const [f, a] of [['public.benevole_espace_lire()', []], ['public.membre_envies($1)', [['jardin']]], ['public.membre_dispos($1)', ['[]']],
                          ['public.espace_acces_valider($1)', [dC.id]], ['public.espace_acces_retirer($1)', [dC.id]], ['public.acces_definir($1, $2)', [CLAIRE, '[]']],
                          ['public.acces_demander($1)', ['compta']], ['public.mes_acces()', []], ['public.est_admin()', []]]) {
      const m = await erreur(null, () => q(`select ${f}`, a));
      if (f === 'public.est_admin()') {
        vrai(m !== null || (await comme(null, () => q(`select public.est_admin() a`)))[0].a === false, 'anon : est_admin() refusé ou faux');
      } else vrai(!!m, `anon : ${f.replace(/\(.*/, '')} refusé`);
    }
  } finally {
    // Ménage
    await q(`delete from public.documents_avis where document_id in (select id from public.documents where exposant_id = any ($1::uuid[]))`, [ids.exposants]);
    await q(`delete from public.echanges where exposant_id = any ($1::uuid[])`, [ids.exposants]);
    await q(`delete from public.exposants where id = any ($1::uuid[]) or slug in ('pc-expo', 'boulange-pc', 'glacier-pc', 'pc-pirate')`, [ids.exposants]);
    const pers = (await q(`select personne_id from public.personnes_coordonnees where email like '%@pc.test'`)).map(p => p.personne_id).concat(ids.personnes);
    await q(`delete from public.affectations where personne_id = any ($1::uuid[]) or poste_id = any ($2::uuid[])`, [pers, ids.postes]);
    await q(`delete from public.postes where id = any ($1::uuid[])`, [ids.postes]);
    await q(`delete from public.personnes_coordonnees where personne_id = any ($1::uuid[])`, [pers]);
    await q(`delete from public.personnes where id = any ($1::uuid[])`, [pers]);
    await q(`delete from public.equipes where id = any ($1::uuid[])`, [ids.equipes]);
    await q(`delete from public.accreditations where source = 'equipes' and source_id = any ($1::text[])`, [pers.map(String)]);
    await q(`delete from public.partenaires where id = any ($1::uuid[]) or slug = 'pc-partenaire'`, [ids.partenaires]);
    await q(`delete from public.budget_operations where id = any ($1::uuid[])`, [ids.budget]);
    await q(`delete from public.artistes where id = any ($1::uuid[]) or slug = 'pc-artiste'`, [ids.artistes]);
    await q(`delete from public.demandes_acces where email like '%@pc.test'`);
    await q(`delete from public.acces_demandes where email like '%@pc.test'`);
    await q(`delete from public.acces where email like '%@pc.test' or email = $1`, [EQ]);
    await q(`delete from public.membres where email like '%@pc.test' or email = $1`, [EQ]);
    await q(`update public.parametres set equipes_natives_le = $1, benevole_espace_ouvert = $2, demandes_acces_ouvertes = $3, ouverture_exposants = $4`,
      [p0.equipes_natives_le, p0.benevole_espace_ouvert, p0.demandes_acces_ouvertes, p0.ouverture_exposants]);
    await q(`delete from public.journal where id > $1`, [journalAvant]);
  }
}
