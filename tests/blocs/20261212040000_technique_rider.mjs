// Technique : rider modifiable par le DT, riders des artistes, bilan de puissance (migration 20261212040000_technique_rider)
// Comptes, artistes et emplacements fictifs ; tout est retiré à la fin et la ligne du rider remise en l'état.
export default async function ({ db, q, comme, erreur, vrai, A }) {
  console.log('\nTechnique : rider modifiable, riders des artistes, bilan de puissance (20261212040000)');

  const DT = 'dt-rider@test.fr', LIT = 'dt-lit@test.fr', EXPO = 'expo-rider@test.fr', PLAN = 'plan-rider@test.fr',
        LOGI = 'logi-rider@test.fr', ART = 'art-rider@test.fr';
  const riderAvant = (await q(`select * from public.technique_rider`))[0];
  vrai(!!riderAvant && riderAvant.id === 'vigueur', 'la ligne unique du rider existe');

  await db.exec(`
    insert into public.membres (email, nom) values ('${DT}', 'DT'), ('${LIT}', 'DT lecture'), ('${EXPO}', 'Équipe exposants'),
      ('${PLAN}', 'Plan lecture'), ('${LOGI}', 'Chargé des artistes'), ('${ART}', 'Artistes lecture');
    insert into public.acces (email, rubrique, niveau) values ('${DT}', 'technique', 'ecriture'), ('${LIT}', 'technique', 'lecture'),
      ('${EXPO}', 'exposants', 'ecriture'), ('${PLAN}', 'plan', 'lecture'), ('${LOGI}', 'artistes_logistique', 'ecriture'),
      ('${ART}', 'artistes', 'lecture');
    -- Artistes fictifs : la fiche contient, comme les vraies, une note de paiement, un cachet et une ligne chiffrée
    insert into public.artistes (slug, nom, statut, scene, horaires, fiche_tech, note, donnees) values
      ('rider-x', 'Artiste X', 'confirme', 'Scène exemple', '{"arr": "09:10", "inst": "09:20", "bal": ["sam", "10:00", "11:00"]}',
       '[["Console façade", "Une console numérique, 24 entrées"], ["Cachet", "selon contrat"], ["Backline", "location 450 € HT"],
         ["Système son", "Line array, 2 x 4 têtes, 4 000 HT"], ["Retours", "2 wedges et 1 in-ear"], ["Divers", 12], "texte seul"]',
       'Échéance de paiement le 30/01', '{"todo": ["Payer 50 % à la confirmation"]}'),
      ('rider-y', 'Artiste Y', 'option', null, '{"arr": "9h"}', '{}', null, '{}');
  `);
  const X = (await q(`select id from public.artistes where slug = 'rider-x'`))[0].id;
  const Y = (await q(`select id from public.artistes where slug = 'rider-y'`))[0].id;
  const version = async () => (await q(`select version from public.technique_rider`))[0].version;
  const puissance = async (email) => comme(email, () => q(`select * from public.technique_puissance()`));
  const cle = (r) => r.hall + '/' + r.type;
  const puissanceAvant = Object.fromEntries((await puissance(DT)).map(r => [cle(r), r]));

  // --- Anon : rien
  const privs = await q(`select has_table_privilege('anon', 'public.technique_rider', 'select') a, has_table_privilege('anon', 'public.technique_points', 'select') b,
                                has_table_privilege('anon', 'public.technique_materiel', 'select') c`);
  vrai(!privs[0].a && !privs[0].b && !privs[0].c, 'anon : aucun droit sur les tables du rider');
  for (const f of ['public.artistes_fiches_tech()', 'public.technique_puissance()', 'public.technique_historique(integer)', 'droits.technique_refuser(text)', 'droits.technique_nouvelle_version()']) {
    vrai((await q(`select has_function_privilege('anon', '${f}', 'execute') p`))[0].p === false, `anon n'exécute pas ${f}`);
  }
  vrai((await erreur(null, () => q(`select * from public.technique_puissance()`))) !== null, 'anon : bilan de puissance refusé');

  // --- Lecture : la rubrique technique seulement
  const lit = async (email, t) => (await comme(email, () => q(`select count(*)::int n from public.${t}`)))[0].n;
  vrai(await lit(LIT, 'technique_rider') === 1 && await lit(DT, 'technique_rider') === 1, 'technique (lecture et écriture) : lit la ligne du rider');
  let aucun = true;
  for (const e of [EXPO, PLAN, LOGI, ART]) for (const t of ['technique_rider', 'technique_points', 'technique_materiel']) if (await lit(e, t) !== 0) aucun = false;
  vrai(aucun, 'exposants, plan, chargé des artistes, artistes : ne lisent ni le rider, ni les points, ni le matériel');

  // --- Points ouverts
  const insPoint = (champs) => q(
    `insert into public.technique_points (texte, action, prioritaire, echeance, echeance_note, responsable, artistes, ordre)
     values ($1, $2, $3, $4, $5, $6, $7::uuid[], $8) returning *`,
    [champs.texte, champs.action ?? null, champs.prioritaire ?? false, champs.echeance ?? null, champs.echeance_note ?? null,
     champs.responsable ?? null, champs.artistes ?? [], champs.ordre ?? 0]);
  const point = async (email, champs) => (await comme(email, () => insPoint(champs)))[0];
  let v0 = await version();
  const p1 = await point(DT, { texte: '  Backline de l\'artiste X  ', action: 'Devis de location avant la signature', prioritaire: true,
    echeance_note: ' Avant la signature du contrat ', responsable: 'Régie', artistes: [X, X, Y], ordre: 10 });
  vrai(p1.texte === 'Backline de l\'artiste X' && p1.echeance_note === 'Avant la signature du contrat' && p1.etat === 'ouvert' && p1.prioritaire === true,
    'point ajouté par le DT : textes nettoyés, ouvert, prioritaire');
  vrai(p1.artistes.length === 2 && p1.artistes.includes(X) && p1.artistes.includes(Y), 'artistes liés : sans doublon');
  vrai(p1.maj_par === DT && p1.fait_le === null, 'auteur réel, pas encore fait');
  vrai(await version() === v0 + 1, 'version : +1 à l\'ajout d\'un point');
  vrai((await erreur(LIT, () => insPoint({ texte: 'Pirate' }))) !== null, 'technique en lecture : ajout refusé');
  vrai((await erreur(EXPO, () => insPoint({ texte: 'Pirate' }))) !== null, 'exposants : ajout refusé');
  vrai((await comme(LIT, () => db.query(`update public.technique_points set texte = 'piraté' where id = $1`, [p1.id]))).affectedRows === 0, 'technique en lecture : modification sans effet');
  vrai((await comme(EXPO, () => db.query(`delete from public.technique_points where id = $1`, [p1.id]))).affectedRows === 0, 'exposants : suppression sans effet');

  let m = await erreur(DT, () => insPoint({ texte: 'Lien', artistes: ['00000000-0000-0000-0000-000000000000'] }));
  vrai(m && m.includes('Artiste inconnu'), 'artiste inconnu refusé');
  vrai((await erreur(DT, () => insPoint({ texte: '   ' }))) !== null, 'point vide refusé');
  for (const t of ['Backline : 450 €', 'Enveloppe 2 k€', '€ 90 de location', 'Location 1 000 euros', 'Devis 300 EUR', 'Scène 4 000 HT', 'Total 1 234 €']) {
    m = await erreur(DT, () => insPoint({ texte: 'Location', action: t }));
    vrai(m && m.includes('Pas de montant'), `montant refusé : « ${t} »`);
  }
  m = await erreur(DT, () => insPoint({ texte: 'Line check à 20:05, 4 DI, 2 HF, 17 entrées, scène de 10 x 5 m à 0,80 m', echeance: '2027-04-03' }));
  vrai(m === null, 'heures, quantités et dimensions acceptées (pas de faux montant)');
  const ibanFictif = (pays, bban) => {
    const num = s => s.split('').map(c => /[0-9]/.test(c) ? c : String(c.charCodeAt(0) - 55)).join('');
    return pays + String(98n - (BigInt(num(bban + pays + '00')) % 97n)).padStart(2, '0') + bban;
  };
  m = await erreur(DT, () => insPoint({ texte: 'Prestataire', responsable: 'RIB ' + ibanFictif('FR', '00000000000000000000000').replace(/(.{4})/g, '$1 ') }));
  vrai(m && m.includes('IBAN'), 'IBAN refusé');

  // Fait : date et auteur calculés ; rouvrir les efface ; impossible de les écrire à la main
  let r = (await comme(DT, () => q(`update public.technique_points set etat = 'fait', fait_par = 'pirate', fait_le = '2000-01-01' where id = $1 returning *`, [p1.id])))[0];
  vrai(r.etat === 'fait' && r.fait_par === DT && new Date(r.fait_le).getFullYear() > 2020, 'fait : date et auteur calculés (jamais les valeurs envoyées)');
  r = (await comme(DT, () => q(`update public.technique_points set etat = 'ouvert' where id = $1 returning *`, [p1.id])))[0];
  vrai(r.etat === 'ouvert' && r.fait_le === null && r.fait_par === null, 'rouvrir un point efface la date et l\'auteur');
  r = (await comme(DT, () => q(`update public.technique_points set fait_le = now() where id = $1 returning fait_le`, [p1.id])))[0];
  vrai(r.fait_le === null, 'point ouvert : « fait le » ne s\'écrit pas à la main');

  // --- Matériel
  const insMat = (c) => q(
    `insert into public.technique_materiel (libelle, quantite, demande_par, prestataire, prevu, statut, note, kw, hall, ordre)
     values ($1, $2, $3, $4, $5, coalesce($6, 'a_prevoir'), $7, $8, $9, $10) returning *`,
    [c.libelle, c.quantite ?? null, c.demande_par ?? null, c.prestataire ?? null, c.prevu ?? null, c.statut ?? null, c.note ?? null,
     c.kw ?? null, c.hall ?? null, c.ordre ?? 0]);
  const materiel = async (email, c) => (await comme(email, () => insMat(c)))[0];
  m = await erreur(DT, () => insMat({ libelle: 'Diffusion', kw: 12 }));
  vrai(m && m.includes('hall'), 'puissance sans hall refusée');
  const m1 = await materiel(DT, { libelle: 'Diffusion', quantite: 'Line array', demande_par: 'Artiste X', prestataire: 'Prestataire scène',
    prevu: 'Line array 2 x 4', statut: 'a_verifier', note: ' À faire valider ', kw: 12, hall: 'A', ordre: 10 });
  vrai(m1.statut === 'a_verifier' && m1.note === 'À faire valider' && Number(m1.kw) === 12 && m1.maj_par === DT, 'matériel ajouté par le DT');
  await materiel(DT, { libelle: 'Brume', statut: 'sans_objet', kw: 3, hall: 'A' });
  vrai((await erreur(DT, () => insMat({ libelle: 'Console', statut: 'commande' }))) !== null, 'statut inconnu refusé');
  m = await erreur(DT, () => insMat({ libelle: 'Console', prevu: 'Yamaha CL5, 1 200 € la journée' }));
  vrai(m && m.includes('Pas de montant'), 'matériel : montant refusé');
  vrai((await erreur(LIT, () => insMat({ libelle: 'Pirate' }))) !== null, 'technique en lecture : matériel refusé');

  // --- Version et date calculées
  v0 = await version();
  await comme(DT, async () => {
    await q(`insert into public.technique_points (texte, ordre) values ('Point A', 20)`);
    await q(`insert into public.technique_points (texte, ordre) values ('Point B', 30)`);
    await q(`update public.technique_materiel set statut = 'couvert' where id = $1`, [m1.id]);
  });
  vrai(await version() === v0 + 1, 'version : un seul enregistrement de trois lignes = une seule version');
  await comme(DT, () => q(`update public.technique_points set prioritaire = true where texte = 'Point A'`));
  vrai(await version() === v0 + 2, 'version : enregistrement suivant = version suivante');
  await comme(DT, () => q(`update public.technique_points set texte = texte where texte = 'Point A'`));
  vrai(await version() === v0 + 2, 'version : enregistrer sans changement ne crée pas de version');
  let rid = (await comme(DT, () => q(`update public.technique_rider set version = 99, maj_le = '2000-01-01', maj_par = 'pirate' returning *`)))[0];
  vrai(rid.version === v0 + 2 && rid.maj_par === DT && new Date(rid.maj_le).getFullYear() > 2020, 'version et date du rider : jamais saisies');
  rid = (await comme(DT, () => q(`update public.technique_rider set etat = 'definitif' returning *`)))[0];
  vrai(rid.etat === 'definitif' && rid.version === v0 + 3 && rid.maj_par === DT, 'état définitif : nouvelle version, auteur réel');
  vrai((await comme(LIT, () => db.query(`update public.technique_rider set etat = 'provisoire'`))).affectedRows === 0, 'technique en lecture : état du rider inchangé');
  vrai((await erreur(DT, () => q(`delete from public.technique_rider`))) === null && (await q(`select count(*)::int n from public.technique_rider`))[0].n === 1,
    'la ligne du rider ne se supprime pas (admin seul)');
  m = await erreur(DT, () => q(`update public.technique_rider set capacites_kw = '{"Z": 10}'`));
  vrai(m && m.includes('Capacité'), 'capacité : hall inconnu refusé');
  m = await erreur(DT, () => q(`update public.technique_rider set capacites_kw = '{"A": "beaucoup"}'`));
  vrai(m && m.includes('Capacité'), 'capacité : une valeur non chiffrée refusée');
  rid = (await comme(DT, () => q(`update public.technique_rider set capacites_kw = '{"A": 300}' returning *`)))[0];
  vrai(Number(rid.capacites_kw.A) === 300 && rid.version === v0 + 4, 'capacité du Hall A enregistrée : nouvelle version');

  // Le document de la direction technique (outils_docs « technique-rider ») compte aussi ; les autres outils non
  const outilRider = (await q(`select count(*)::int n from public.outils where id = 'technique-rider'`))[0].n === 1;
  await db.exec(`
    ${outilRider ? '' : `insert into public.outils (id, titre, onglet, rubrique, ordre, html) values ('technique-rider', 'Rider technique', 'technique', 'technique', 9, '');`}
    insert into public.outils (id, titre, onglet, rubrique, ordre, html) values ('essai-technique', 'Essai', 'plan', 'plan', 99, '');
  `);
  v0 = await version();
  await comme('admin@test.fr', () => q(`insert into public.outils_docs (outil, chemin, doc_id, donnees) values ('technique-rider', 'donnees', 'essai-version', '{"TECH_INFO": []}')`));
  vrai(await version() === v0 + 1, 'document de la direction technique ajouté : nouvelle version');
  await comme('admin@test.fr', () => q(`update public.outils_docs set donnees = '{"TECH_INFO": [["Lieu", "Hall A"]]}' where doc_id = 'essai-version'`));
  vrai(await version() === v0 + 2, 'document de la direction technique modifié : nouvelle version');
  await comme('admin@test.fr', () => q(`insert into public.outils_docs (outil, chemin, doc_id, donnees) values ('essai-technique', 'donnees', 'x', '{}')`));
  vrai(await version() === v0 + 2, 'un autre outil ne change pas la version du rider');

  // --- Journal
  const jr = await q(`select action, qui, details from public.journal where section = 'technique_points' and details->>'id' = $1 order by id`, [p1.id]);
  const passage = jr.find(j => j.action === 'modification' && j.details.etat === 'fait');
  vrai(jr[0].action === 'ajout' && jr[0].qui === DT && jr[0].details.texte === 'Backline de l\'artiste X', 'journal : ajout, auteur et contenu');
  vrai(passage && passage.details.avant.etat === 'ouvert' && !('maj_le' in passage.details) && !('fait_le' in passage.details), 'journal : avant et après, sans les colonnes calculées');
  vrai((await q(`select count(*)::int n from public.journal where section = 'technique_rider' and details ? 'etat'`))[0].n >= 1 &&
       (await q(`select count(*)::int n from public.journal where section = 'technique_rider' and action = 'modification' and not (details ? 'etat' or details ? 'capacites_kw')`))[0].n === 0,
       'journal du rider : seulement l\'état et les capacités, jamais les changements de version');
  vrai((await comme(EXPO, () => q(`select count(*)::int n from public.journal where section like 'technique%'`)))[0].n === 0,
    'exposants (qui lisent le journal général) : pas l\'historique du rider');
  const hist = await comme(LIT, () => q(`select * from public.technique_historique(5)`));
  vrai(hist.length === 5 && hist.every(h => h.section.startsWith('technique_')) && new Date(hist[0].le) >= new Date(hist[4].le),
    'technique (lecture) : historique du rider par technique_historique(), du plus récent au plus ancien');
  vrai((await comme(EXPO, () => q(`select * from public.technique_historique()`))).length === 0 && (await comme(LOGI, () => q(`select * from public.technique_historique()`))).length === 0,
    'historique vide hors de la rubrique technique');
  await comme(DT, () => q(`delete from public.technique_points where texte = 'Point B'`));
  vrai((await q(`select count(*)::int n from public.journal where section = 'technique_points' and action = 'suppression' and details->>'texte' = 'Point B' and details->>'ordre' = '30'`))[0].n === 1,
    'suppression : le contenu reste dans le journal');

  // --- Riders des artistes pour la technique
  const fiches = await comme(DT, () => q(`select * from public.artistes_fiches_tech()`));
  const fx = fiches.find(f => f.slug === 'rider-x'), fy = fiches.find(f => f.slug === 'rider-y');
  vrai(fx && JSON.stringify(fx.fiche_tech) === JSON.stringify([['Console façade', 'Une console numérique, 24 entrées'], ['Retours', '2 wedges et 1 in-ear']]),
    'fiche technique : seulement les lignes techniques (ni cachet, ni ligne chiffrée, ni valeur non textuelle)');
  vrai(fx.arrivee === '09:10' && fx.installation === '09:20' && fx.scene === 'Scène exemple', 'heures d\'arrivée et d\'installation, scène');
  vrai(fy && JSON.stringify(fy.fiche_tech) === '[]' && fy.arrivee === null, 'fiche vide ou mal formée : liste vide, heure non conforme écartée');
  vrai(Object.keys(fx).sort().join() === 'arrivee,fiche_tech,id,installation,nom,ordre,scene,slug,statut', 'ni note, ni données libres, ni horaires bruts');
  vrai(!JSON.stringify(fiches).match(/€|Payer|paiement|Cachet/), 'aucun montant ni paiement dans les fiches lues par la technique');
  vrai((await comme(DT, () => q(`select id from public.artistes`))).length === 0, 'la technique ne lit toujours pas la table artistes');
  vrai((await comme(ART, () => q(`select * from public.artistes_fiches_tech()`))).some(f => f.slug === 'rider-x'), 'la rubrique artistes lit aussi les fiches techniques');
  vrai((await comme(LOGI, () => q(`select * from public.artistes_fiches_tech()`))).length === 0 && (await comme(EXPO, () => q(`select * from public.artistes_fiches_tech()`))).length === 0,
    'chargé des artistes et exposants : aucune fiche technique');

  // --- Bilan de puissance
  await db.query(`insert into public.emplacements (num, hall, type, kw, statut) values
    ('TR-A1', 'A', 'exposant', 3.5, 'libre'), ('TR-A2', 'A', 'exposant', null, 'libre'), ('TR-A3', 'A', 'exposant', 10, 'retire'),
    ('TR-B1', 'B', 'bar', 6, 'libre')`);
  await db.query(`insert into public.emplacements (num, hall, type, kw, exposant_id, statut, hors_plan) values ('TR-A4', 'A', 'exposant', 2, $1, 'attribue', true)`, [A.id]);
  const apres = Object.fromEntries((await puissance(DT)).map(x => [cle(x), x]));
  const delta = (k, champ) => Number((apres[k] || {})[champ] || 0) - Number((puissanceAvant[k] || {})[champ] || 0);
  vrai(delta('A/exposant', 'nombre') === 2 && delta('A/exposant', 'avec_kw') === 1 && delta('A/exposant', 'sans_kw') === 1 && delta('A/exposant', 'kw') === 3.5,
    'Hall A, exposants : emplacements du plan, puissance renseignée ou non, kW (le retiré n\'est pas compté)');
  vrai(delta('A/exposant', 'hors_plan') === 1, 'emplacement attribué sorti du plan : signalé, non compté');
  vrai(delta('B/bar', 'nombre') === 1 && delta('B/bar', 'kw') === 6, 'Hall B, bar : compté à part');
  vrai(delta('A/technique', 'kw') === 12 && delta('A/technique', 'nombre') === 1, 'matériel technique du Hall A compté (le « sans objet » écarté)');
  vrai(Object.keys(apres['A/exposant']).sort().join() === 'avec_kw,hall,hors_plan,kw,nombre,sans_kw,type', 'bilan : ni exposant, ni numéro, ni montant');
  vrai((await puissance(PLAN)).length > 0, 'le plan lit aussi le bilan de puissance');
  vrai((await puissance(EXPO)).length === 0 && (await puissance(LOGI)).length === 0 && (await puissance(ART)).length === 0, 'exposants, logistique, artistes : bilan vide');

  // --- Un artiste supprimé disparaît des points
  await q(`delete from public.artistes where id = $1`, [Y]);
  vrai(JSON.stringify((await q(`select artistes from public.technique_points where id = $1`, [p1.id]))[0].artistes) === JSON.stringify([X]), 'artiste supprimé : retiré des points qui le citaient');

  // --- Temps réel
  const pub = (await q(`select count(*)::int n from pg_publication_tables where pubname = 'supabase_realtime' and tablename in ('technique_rider', 'technique_points', 'technique_materiel')`))[0].n;
  vrai(pub === 3, 'temps réel : les 3 tables du rider sont diffusées');

  // --- Remise en état
  await db.query(`delete from public.emplacements where num like 'TR-%'`);
  await db.exec(`
    delete from public.technique_points; delete from public.technique_materiel;
    delete from public.outils_docs where outil = 'essai-technique' or doc_id = 'essai-version';
    delete from public.outils where id = 'essai-technique';
    ${outilRider ? '' : `delete from public.outils where id = 'technique-rider';`}
    delete from public.artistes where slug in ('rider-x', 'rider-y');
    delete from public.acces where email in ('${DT}', '${LIT}', '${EXPO}', '${PLAN}', '${LOGI}', '${ART}');
    delete from public.membres where email in ('${DT}', '${LIT}', '${EXPO}', '${PLAN}', '${LOGI}', '${ART}');
    alter table public.technique_rider disable trigger user;
  `);
  await db.query(`update public.technique_rider set etat = $1, capacites_kw = $2, version = $3, derniere_transaction = $4, maj_le = $5, maj_par = $6`,
    [riderAvant.etat, JSON.stringify(riderAvant.capacites_kw), riderAvant.version, riderAvant.derniere_transaction, riderAvant.maj_le, riderAvant.maj_par]);
  await db.exec(`alter table public.technique_rider enable trigger user;`);
  const remis = (await q(`select etat, version from public.technique_rider`))[0];
  vrai(remis.etat === riderAvant.etat && remis.version === riderAvant.version && (await q(`select count(*)::int n from public.technique_points`))[0].n === 0,
    'remise en état : rider, points et matériel comme avant');
}
