// Technique : rider modifiable par le DT, riders des artistes, bilan de puissance (migration 20261212040000_technique_rider)
// Comptes, artistes et emplacements fictifs ; tout est retiré à la fin et la ligne du rider remise en l'état.
export default async function ({ db, q, comme, erreur, vrai, A, fs }) {
  console.log('\nTechnique : rider modifiable, riders des artistes, bilan de puissance (20261212040000)');

  const DT = 'dt-rider@test.fr', LIT = 'dt-lit@test.fr', EXPO = 'expo-rider@test.fr', PLAN = 'plan-rider@test.fr',
        LOGI = 'logi-rider@test.fr', ART = 'art-rider@test.fr', INACTIF = 'dt-inactif@test.fr', CIBLE = 'dt-cible@test.fr';
  const TOUS = [DT, LIT, EXPO, PLAN, LOGI, ART, INACTIF, CIBLE].map(e => `'${e}'`).join(', ');
  const riderAvant = (await q(`select * from public.technique_rider`))[0];
  vrai(!!riderAvant && riderAvant.id === 'vigueur', 'la ligne unique du rider existe');

  await db.exec(`
    insert into public.membres (email, nom) values ('${DT}', 'DT'), ('${LIT}', 'DT lecture'), ('${EXPO}', 'Équipe exposants'),
      ('${PLAN}', 'Plan lecture'), ('${LOGI}', 'Chargé des artistes'), ('${ART}', 'Artistes lecture'),
      ('${INACTIF}', 'DT désactivé'), ('${CIBLE}', 'DT limité à une cible');
    update public.membres set actif = false where email = '${INACTIF}';
    insert into public.acces (email, rubrique, niveau) values ('${DT}', 'technique', 'ecriture'), ('${LIT}', 'technique', 'lecture'),
      ('${EXPO}', 'exposants', 'ecriture'), ('${PLAN}', 'plan', 'lecture'), ('${LOGI}', 'artistes_logistique', 'ecriture'),
      ('${ART}', 'artistes', 'lecture'), ('${INACTIF}', 'technique', 'ecriture');
    insert into public.acces (email, rubrique, niveau, cible) values ('${CIBLE}', 'technique', 'ecriture', 'essai');
    -- Artistes fictifs : la fiche contient, comme les vraies, une note de paiement, un cachet et une ligne chiffrée
    insert into public.artistes (slug, nom, statut, scene, horaires, fiche_tech, note, donnees) values
      ('rider-x', 'Artiste X', 'confirme', 'Scène exemple', '{"arr": "09:10", "inst": "09:20", "bal": ["sam", "10:00", "11:00"]}',
       '[["Console façade", "Une console numérique, 24 entrées"], ["Cachet", "selon contrat"], ["Backline", "location 450 € HT"],
         ["Système son", "Line array, 2 x 4 têtes, 4 000 HT"], ["Retours", "2 wedges et 1 in-ear"], ["Divers", 12], "texte seul",
         ["Backline", "location 450euros"], ["Divers", "1200HT"], ["Accueil", "800 CHF"], ["Transport", "CHF 800"], ["Loge", "$500"],
         ["Coût", "300"], ["Frais", "Défraiement 200"], ["Formule", "cachet 800 net"], ["Rémunération", "voir avec la production"],
         ["Acompte", "à la signature"], ["Per diem", "2 personnes"], ["Divers", "Acompte versé"], ["450 €", "Diffusion"],
         ["Écoute", "2 retours en façade"], ["Catering", "fruits frais, eau"], ["Plateau", "10 x 5 m à 0,80 m, line check 20:05"]]',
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
  for (const f of ['public.artistes_fiches_tech()', 'public.technique_puissance()', 'public.technique_historique(integer)', 'droits.technique_refuser(text)',
                   'droits.technique_nouvelle_version()', 'droits.contient_montant(text)', 'droits.technique_rider_garder()']) {
    vrai((await q(`select has_function_privilege('anon', '${f}', 'execute') p`))[0].p === false, `anon n'exécute pas ${f}`);
  }
  vrai((await erreur(null, () => q(`select * from public.technique_puissance()`))) !== null, 'anon : bilan de puissance refusé');

  // --- Droits des tables pour authenticated (pas seulement anon). En production, Supabase donne par défaut tous les droits
  // à authenticated (et anon) sur une nouvelle table de public : on le simule (grant all), puis on rejoue le bloc
  // « Droits des tables » de la migration, qui doit tout retirer avant de rendre ce que la conception prévoit.
  const migration = fs.readFileSync(new URL('../../supabase/migrations/20261212040000_technique_rider.sql', import.meta.url), 'utf8');
  const blocDroits = migration.match(/-- Droits des tables \(début\)[\s\S]*?-- Droits des tables \(fin\)/);
  vrai(!!blocDroits, 'migration : bloc « Droits des tables » présent');
  await db.exec(`grant all on public.technique_rider, public.technique_points, public.technique_materiel to anon, authenticated`);
  if (blocDroits) await db.exec(blocDroits[0]);
  const PRIVS = ['select', 'insert', 'update', 'delete', 'truncate', 'references', 'trigger'];
  if (Number((await q(`show server_version_num`))[0].server_version_num) >= 170000) PRIVS.push('maintain');
  const prevus = { technique_rider: ['select', 'insert', 'update'], technique_points: ['select', 'insert', 'update', 'delete'],
                   technique_materiel: ['select', 'insert', 'update', 'delete'] };
  const droitsDe = async (role, t) => {
    const d = [];
    for (const p of PRIVS) if ((await q(`select has_table_privilege($1, $2, $3) d`, [role, 'public.' + t, p]))[0].d) d.push(p);
    return d.join(', ');
  };
  for (const [t, attendu] of Object.entries(prevus)) {
    const reel = await droitsDe('authenticated', t);
    vrai(reel === attendu.join(', '), `authenticated sur ${t}, même après les droits par défaut de Supabase : ${attendu.join(', ')} seulement (${reel})`);
    vrai(await droitsDe('anon', t) === '', `anon sur ${t} : aucun droit, même après les droits par défaut de Supabase`);
  }

  // --- Lecture : la rubrique technique seulement
  const lit = async (email, t) => (await comme(email, () => q(`select count(*)::int n from public.${t}`)))[0].n;
  vrai(await lit(LIT, 'technique_rider') === 1 && await lit(DT, 'technique_rider') === 1, 'technique (lecture et écriture) : lit la ligne du rider');
  let aucun = true;
  for (const e of [EXPO, PLAN, LOGI, ART]) for (const t of ['technique_rider', 'technique_points', 'technique_materiel']) if (await lit(e, t) !== 0) aucun = false;
  vrai(aucun, 'exposants, plan, chargé des artistes, artistes : ne lisent ni le rider, ni les points, ni le matériel');
  vrai(await lit(INACTIF, 'technique_rider') === 0 && await lit(CIBLE, 'technique_rider') === 0,
    'membre désactivé, accès technique limité à une cible : ne lisent pas le rider');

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
  vrai((await erreur(INACTIF, () => insPoint({ texte: 'Pirate' }))) !== null, 'membre désactivé (technique en écriture) : ajout refusé');
  vrai((await erreur(CIBLE, () => insPoint({ texte: 'Pirate' }))) !== null, 'accès technique limité à une cible : ajout refusé');
  vrai((await comme(INACTIF, () => db.query(`update public.technique_points set texte = 'piraté' where id = $1`, [p1.id]))).affectedRows === 0 &&
       (await comme(CIBLE, () => db.query(`delete from public.technique_points where id = $1`, [p1.id]))).affectedRows === 0,
    'membre désactivé, accès à une cible : ni modification, ni suppression');
  vrai((await erreur(EXPO, () => insPoint({ texte: 'Pirate' }))) !== null, 'exposants : ajout refusé');
  vrai((await comme(LIT, () => db.query(`update public.technique_points set texte = 'piraté' where id = $1`, [p1.id]))).affectedRows === 0, 'technique en lecture : modification sans effet');
  vrai((await comme(EXPO, () => db.query(`delete from public.technique_points where id = $1`, [p1.id]))).affectedRows === 0, 'exposants : suppression sans effet');

  let m = await erreur(DT, () => insPoint({ texte: 'Lien', artistes: ['00000000-0000-0000-0000-000000000000'] }));
  vrai(m && m.includes('Artiste inconnu'), 'artiste inconnu refusé');
  vrai((await erreur(DT, () => insPoint({ texte: '   ' }))) !== null, 'point vide refusé');
  for (const t of ['Backline : 450 €', 'Enveloppe 2 k€', '€ 90 de location', 'Location 1 000 euros', 'Devis 300 EUR', 'Scène 4 000 HT', 'Total 1 234 €',
                   '1200HT', 'location 450euros', 'Devis 300EUR', '800 CHF', 'CHF 800', '$500', '300 €HT', '1.200,00 EUR', '2k€', 'Prix : 300',
                   'cachet 800 net', '1200 net', 'Coût 300', 'Défraiement 200', 'acompte 30', '1,2 M€', '50 £', '1\u00a0200\u00a0€', '1\u202f200 HT']) {
    m = await erreur(DT, () => insPoint({ texte: 'Location', action: t }));
    vrai(m && m.includes('Pas de montant'), `montant refusé : « ${t} »`);
  }
  for (const t of ['1200HT', '450euros', '800 CHF']) {
    m = await erreur(DT, () => insPoint({ texte: t }));
    vrai(m && m.includes('Pas de montant'), `montant collé refusé dans le texte du point : « ${t} »`);
  }
  // Les 31 formats essayés par le relecteur : 26 repérés, 5 laissés volontairement (mots trop courants dans un rider :
  // « 2k » désigne aussi un projecteur de 2 kW, « 450 e » un ordinal ; ni « balles », ni « total », ni « location »)
  const RELECTEUR = ['500 GBP', '5 000 NOK', '500 SEK', 'Fr. 450.-', '450.-', '450,-', '450 E HT', '1 200 H.T.', '1200 T.T.C.', 'Cachets 800',
    'cachets : 800', 'Devis : 1 200', 'Montant : 1200', '450 dollars', '450 livres', 'mille euros', '450\u2009€', '1\u2009200\u2009€', 'EUR\u2009450',
    '450\u2007€', 'Tarifs 300', 'Prix unitaire 30', 'prix/jour 300', 'Coût/jour 300', 'Budget scène 4000', 'Enveloppe 4 000'];
  const NON_REPERES = ['Backline 2k', '450 e', '450 balles', 'Total 1 234', 'Location : 450'];
  vrai(RELECTEUR.length + NON_REPERES.length === 31, 'les 31 formats du relecteur sont essayés');
  for (const t of RELECTEUR) {
    m = await erreur(DT, () => insPoint({ texte: 'Location', action: t }));
    vrai(m && m.includes('Pas de montant'), `montant refusé (format du relecteur) : « ${t} »`);
  }
  for (const t of NON_REPERES) {
    vrai((await q(`select droits.contient_montant($1) m`, [t]))[0].m === false, `limite connue, non repéré volontairement : « ${t} »`);
  }
  for (const t of ['Budget 2027 : 4 000', 'Tarif 300 par jour', 'Cachet 800 pour le groupe', 'Prix 30 la journée', 'Prix 30 l\'unité', 'buyout 50 GBP',
                   'Fee 500', 'Solde 999', '4 000 de budget', '200 d\'acompte', '5 000 couronnes', 'USD 1 200', 'TTC : 1 234', '¥ 5000', '300 ₣',
                   'Per diem 25', 'Budget :\n4 000', '1200 HT.', 'RÉMUNÉRATION 300', 'cachet800', '450 (€)', 'Coût 300-400', 'deux millions d\'euros']) {
    m = await erreur(DT, () => insPoint({ texte: 'Location', action: t }));
    vrai(m && m.includes('Pas de montant'), `montant refusé : « ${t.replace('\n', ' ')} »`);
  }
  // Relecture finale : code de devise collé, devises hors zone euro, « kr », « Fr », « SFr », « AUD », « CAD » devant le nombre,
  // parenthèse entre le mot et le nombre, caractères invisibles d'un copier-coller
  for (const t of ['EUR450', 'CHF800', 'GBP1500', 'USD500', 'NOK5000', '450 PLN', '450 CZK', '450 NZD', '450 ₹', '450 ₽', 'kr 5000', 'Fr 450',
                   'SFr 450', 'AUD 500', 'CAD 500', 'Cachet (brut) : 800', '450\u2060€', '450\u00ad€', '450\u200c€', '450\u200d€', '450\u180e€']) {
    m = await erreur(DT, () => insPoint({ texte: 'Location', action: t }));
    vrai(m && m.includes('Pas de montant'), `montant refusé (relecture finale) : « ${t} »`);
  }
  for (const t of ['Fichier CAD 3D du plan', 'Devis (v2)', 'Plan CAD : 3 vues']) {
    m = await erreur(DT, () => insPoint({ texte: 'Technique', action: t }));
    vrai(m === null, `pas un montant, accepté : « ${t} »`);
  }
  // Pas des montants : les trois faux positifs du relecteur, puis des lignes techniques courantes d'un rider
  for (const t of ['Tarifs 2027 du prestataire', 'Budget 2027', 'Hauteur libre 4 m net', '2 x 12 kW', '32 A tétra', '4 retours 15 pouces',
                   'Ampli 2 x 1 000 W, 48 kHz, prise P17 32 A tétra, 16 A mono', 'Sub 2 x 18 pouces, SM58 x 6, câble XLR 10 m',
                   'Le prestataire livre 2 consoles', '2 couronnes de 6 m', 'Devis attendu le 15/01', 'Devis reçu à 14:00', 'Devis n° 12',
                   'Devis : v2', 'HT 230 V', 'Prix : 2 jours de location', 'Paiement à 30 jours', 'Projecteurs 2k et 4 PAR',
                   'fruits frais, 12 bouteilles', 'Budget lumière : 4 projecteurs', 'Coût énergétique : 12 kW']) {
    m = await erreur(DT, () => insPoint({ texte: 'Technique', action: t }));
    vrai(m === null, `pas un montant, accepté : « ${t} »`);
  }
  m = await erreur(DT, () => insPoint({ texte: 'Line check à 20:05, 4 DI, 2 HF, 17 entrées, scène de 10 x 5 m à 0,80 m', echeance: '2027-04-03' }));
  vrai(m === null, 'heures, quantités et dimensions acceptées (pas de faux montant)');
  m = await erreur(DT, () => insPoint({ texte: '12 HF et 4 DI, 2 heures de balance', action: 'Pupitre 2 eurorack, 10 HTTP, 4 kW, Devis : 2 consoles, montants 3 m de structure, fruits frais' }));
  vrai(m === null, 'pas de faux montant : « 12 HF », « 2 heures », « 2 eurorack », « 10 HTTP », « 4 kW », « Devis : 2 consoles », « montants 3 m »');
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
  r = (await comme(DT, () => q(`insert into public.technique_points (texte, cree_le) values ('Date forgée', '2000-01-01') returning *`)))[0];
  vrai(new Date(r.cree_le).getFullYear() > 2020, 'point : la date de création envoyée à l\'ajout est ignorée');
  let vAvant = await version();
  const jAvant = (await q(`select count(*)::int n from public.journal where section = 'technique_points'`))[0].n;
  const r2 = (await comme(DT, () => q(`update public.technique_points set cree_le = '2000-01-01' where id = $1 returning cree_le`, [r.id])))[0];
  vrai(String(r2.cree_le) === String(r.cree_le) && await version() === vAvant &&
       (await q(`select count(*)::int n from public.journal where section = 'technique_points'`))[0].n === jAvant,
    'point : la date de création ne se modifie pas (ni nouvelle version, ni ligne de journal)');
  await comme(DT, () => q(`delete from public.technique_points where id = $1`, [r.id]));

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
  vrai((await erreur(INACTIF, () => insMat({ libelle: 'Pirate' }))) !== null && (await erreur(CIBLE, () => insMat({ libelle: 'Pirate' }))) !== null,
    'membre désactivé, accès à une cible : matériel refusé');
  m = await erreur(DT, () => insMat({ libelle: 'Backline', note: 'location 450euros' }));
  vrai(m && m.includes('Pas de montant'), 'matériel : montant collé refusé');
  const rm = (await comme(DT, () => q(`update public.technique_materiel set cree_le = '2000-01-01' where id = $1 returning cree_le`, [m1.id])))[0];
  vrai(String(rm.cree_le) === String(m1.cree_le), 'matériel : la date de création ne se modifie pas');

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
  vrai((await erreur(DT, () => q(`delete from public.technique_rider`))) !== null, 'DT : suppression de la ligne du rider refusée');
  vrai((await erreur('admin@test.fr', () => q(`delete from public.technique_rider`))) !== null, 'admin : suppression de la ligne du rider refusée');
  m = null;
  try { await q(`delete from public.technique_rider`); } catch (e) { m = e.message; }
  vrai(m && m.includes('ne se supprime pas') && (await q(`select count(*)::int n from public.technique_rider`))[0].n === 1,
    'clé de service : la ligne du rider ne se supprime pas non plus (la version imprimée ne repart jamais de 1)');
  m = null;
  try { await q(`truncate public.technique_rider`); } catch (e) { m = e.message; }
  vrai(m && m.includes('ne se supprime pas'), 'clé de service : la table du rider ne se vide pas');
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
  const histDoc = await comme(LIT, () => q(`select * from public.technique_historique(500) where section = 'outils_docs'`));
  const histEssai = histDoc.filter(h => h.details.doc_id === 'essai-version');
  vrai(histEssai.length === 2 && histDoc.every(h => h.details.outil === 'technique-rider' && !('donnees' in h.details))
       && histEssai.some(h => h.action === 'modification') && histEssai.some(h => h.action === 'ajout'),
    'historique : les changements du document de la direction technique y figurent (sans le contenu), pas ceux des autres outils');

  // Le DT lui-même (non admin, technique en écriture) écrit le document : nouvelle version du rider, à son nom
  const riderQui = async () => (await q(`select version, maj_par from public.technique_rider`))[0];
  let rv = await riderQui();
  vrai(rv.maj_par === 'admin@test.fr', 'avant le DT : la dernière version du rider est celle de l\'admin');
  v0 = rv.version;
  const docDT = (await comme(DT, () => q(`insert into public.outils_docs (outil, chemin, doc_id, donnees)
    values ('technique-rider', 'donnees', 'essai-dt', '{"TECH_INFO": [["Lieu", "Hall A"]]}') returning maj_par, version`)))[0];
  rv = await riderQui();
  vrai(docDT.maj_par === DT && docDT.version === 1 && rv.version === v0 + 1 && rv.maj_par === DT,
    'DT (non admin) : document de la direction technique ajouté, nouvelle version du rider à son nom');
  const docDT2 = (await comme(DT, () => q(`update public.outils_docs set donnees = '{"TECH_INFO": [["Lieu", "Hall B"]]}'
    where outil = 'technique-rider' and doc_id = 'essai-dt' returning maj_par, version`)))[0];
  rv = await riderQui();
  vrai(docDT2 && docDT2.maj_par === DT && docDT2.version === 2 && rv.version === v0 + 2 && rv.maj_par === DT,
    'DT : document modifié, version suivante du rider, auteur réel');
  const histDT = (await comme(LIT, () => q(`select * from public.technique_historique(500) where section = 'outils_docs'`))).filter(h => h.details.doc_id === 'essai-dt');
  vrai(histDT.length === 2 && histDT.every(h => h.qui === DT) && histDT.some(h => h.action === 'ajout') && histDT.some(h => h.action === 'modification'),
    'historique : l\'ajout et la modification du DT, à son nom');
  m = await erreur(LIT, () => q(`insert into public.outils_docs (outil, chemin, doc_id, donnees) values ('technique-rider', 'donnees', 'essai-lit', '{}')`));
  vrai(m !== null && (await riderQui()).version === v0 + 2, 'technique en lecture : document refusé, version inchangée');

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
  vrai(hist.length === 5 && hist.every(h => h.section.startsWith('technique_') || h.details.outil === 'technique-rider') && new Date(hist[0].le) >= new Date(hist[4].le),
    'technique (lecture) : historique du rider par technique_historique(), du plus récent au plus ancien');
  vrai((await comme(EXPO, () => q(`select * from public.technique_historique()`))).length === 0 && (await comme(LOGI, () => q(`select * from public.technique_historique()`))).length === 0,
    'historique vide hors de la rubrique technique');
  vrai((await comme(INACTIF, () => q(`select * from public.technique_historique()`))).length === 0 && (await comme(CIBLE, () => q(`select * from public.technique_historique()`))).length === 0,
    'historique vide pour un membre désactivé ou un accès limité à une cible');
  await comme(DT, () => q(`delete from public.technique_points where texte = 'Point B'`));
  vrai((await q(`select count(*)::int n from public.journal where section = 'technique_points' and action = 'suppression' and details->>'texte' = 'Point B' and details->>'ordre' = '30'`))[0].n === 1,
    'suppression : le contenu reste dans le journal');

  // --- Riders des artistes pour la technique
  // Artiste W : les formats du relecteur (tous masqués), deux lignes dont l'argent est au-delà de la longueur rendue,
  // des lignes techniques qui doivent sortir, et deux lignes trop longues (raccourcies seulement à la sortie)
  const lignesW = [...RELECTEUR.map(t => ['Backline', t]),
    ['Backline', 'x'.repeat(1995) + ' 450 €'],                               // le « € » est après le 2000e caractère
    ['Divers' + ' '.repeat(10) + 'y'.repeat(150) + ' cachet', '800'],         // « cachet » est après le 160e caractère
    ['Alimentation', '2 x 12 kW'], ['Électricité', '32 A tétra'], ['Retours', '4 retours 15 pouces'], ['Plateau', 'Hauteur libre 4 m net'],
    ['Ampli', '2 x 1 000 W, 48 kHz'], ['Planning', 'Tarifs 2027 du prestataire'],
    ['Patch ' + 'p'.repeat(200), 'Entrées ' + 'e'.repeat(2100)]];
  await db.query(`insert into public.artistes (slug, nom, statut, fiche_tech) values ('rider-w', 'Artiste W', 'confirme', $1::jsonb)`, [JSON.stringify(lignesW)]);
  const fiches = await comme(DT, () => q(`select * from public.artistes_fiches_tech()`));
  const fx = fiches.find(f => f.slug === 'rider-x'), fy = fiches.find(f => f.slug === 'rider-y');
  vrai(fx && JSON.stringify(fx.fiche_tech) === JSON.stringify([['Console façade', 'Une console numérique, 24 entrées'], ['Retours', '2 wedges et 1 in-ear'],
       ['Écoute', '2 retours en façade'], ['Catering', 'fruits frais, eau'], ['Plateau', '10 x 5 m à 0,80 m, line check 20:05']]),
    'fiche technique : seulement les lignes techniques (ni cachet, coût, frais, défraiement, rémunération, acompte, per diem, ni montant collé ou en CHF, ni valeur non textuelle)');
  vrai(fx.arrivee === '09:10' && fx.installation === '09:20' && fx.scene === 'Scène exemple', 'heures d\'arrivée et d\'installation, scène');
  vrai(fy && JSON.stringify(fy.fiche_tech) === '[]' && fy.arrivee === null, 'fiche vide ou mal formée : liste vide, heure non conforme écartée');
  const fw = fiches.find(f => f.slug === 'rider-w');
  const sortiesW = fw ? fw.fiche_tech : [];
  vrai(JSON.stringify(sortiesW.slice(0, 6)) === JSON.stringify([['Alimentation', '2 x 12 kW'], ['Électricité', '32 A tétra'], ['Retours', '4 retours 15 pouces'],
       ['Plateau', 'Hauteur libre 4 m net'], ['Ampli', '2 x 1 000 W, 48 kHz'], ['Planning', 'Tarifs 2027 du prestataire']]) && sortiesW.length === 7,
    'fiche : les 26 formats du relecteur masqués, les lignes techniques (kW, A, pouces, m net, année) gardées');
  vrai(!sortiesW.some(l => l[1] === '800' || /x 450 ?$/.test(l[1])),
    'fiche : filtres sur le texte complet (ni le « 800 » d\'un intitulé qui finit par « cachet », ni le « 450 » d\'une valeur qui finit par « € »)');
  const longue = sortiesW[6] || ['', ''];
  vrai(longue[0].length === 160 && longue[0].startsWith('Patch ') && longue[1].length === 2000 && longue[1].startsWith('Entrées '),
    'fiche : intitulé et valeur raccourcis seulement à la sortie (160 et 2000 caractères)');
  vrai(Object.keys(fx).sort().join() === 'arrivee,fiche_tech,id,installation,nom,ordre,scene,slug,statut', 'ni note, ni données libres, ni horaires bruts');
  vrai(!JSON.stringify(fiches).match(/€|Payer|paiement|cachet|CHF|\$|euros|[0-9]HT|[0-9] HT|Coût|"Frais|Défraiement|Acompte|Rémunération|Per diem/i),
    'aucun montant ni paiement dans les fiches lues par la technique');
  vrai((await comme(INACTIF, () => q(`select * from public.artistes_fiches_tech()`))).length === 0 && (await comme(CIBLE, () => q(`select * from public.artistes_fiches_tech()`))).length === 0,
    'membre désactivé, accès à une cible : aucune fiche technique');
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
  const pPlan = await puissance(PLAN);
  vrai(pPlan.some(x => cle(x) === 'A/exposant') && !pPlan.some(x => x.type === 'technique'),
    'le plan lit le bilan des emplacements, sans les lignes du matériel du rider');
  vrai((await puissance(INACTIF)).length === 0 && (await puissance(CIBLE)).length === 0, 'membre désactivé, accès à une cible : bilan vide');
  vrai((await puissance(EXPO)).length === 0 && (await puissance(LOGI)).length === 0 && (await puissance(ART)).length === 0, 'exposants, logistique, artistes : bilan vide');

  // --- Un artiste supprimé disparaît des points
  await q(`delete from public.artistes where id = $1`, [Y]);
  vrai(JSON.stringify((await q(`select artistes from public.technique_points where id = $1`, [p1.id]))[0].artistes) === JSON.stringify([X]), 'artiste supprimé : retiré des points qui le citaient');

  // Plusieurs artistes liés au même point, supprimés en une seule instruction (admin, puis clé de service)
  await db.exec(`insert into public.artistes (slug, nom, statut) values ('rider-z1', 'Z1', 'option'), ('rider-z2', 'Z2', 'option'),
                                                                        ('rider-z3', 'Z3', 'option'), ('rider-z4', 'Z4', 'option')`);
  const Z = Object.fromEntries((await q(`select slug, id from public.artistes where slug like 'rider-z%'`)).map(a => [a.slug, a.id]));
  const pz = await point(DT, { texte: 'Lié à plusieurs', artistes: [X, Z['rider-z1'], Z['rider-z2']] });
  const pz2 = await point(DT, { texte: 'Lié à deux autres', artistes: [Z['rider-z3'], Z['rider-z4']] });
  m = await erreur('admin@test.fr', () => q(`delete from public.artistes where slug in ('rider-z1', 'rider-z2')`));
  vrai(m === null && JSON.stringify((await q(`select artistes from public.technique_points where id = $1`, [pz.id]))[0].artistes) === JSON.stringify([X]),
    'admin : deux artistes liés au même point supprimés en une fois, tous deux retirés du point');
  m = null;
  try { await q(`delete from public.artistes where slug in ('rider-z3', 'rider-z4')`); } catch (e) { m = e.message; }
  vrai(m === null && JSON.stringify((await q(`select artistes from public.technique_points where id = $1`, [pz2.id]))[0].artistes) === '[]',
    'clé de service : suppression groupée sans blocage, le point n\'a plus d\'artiste');

  // Un identifiant disparu sans passer par le déclencheur (import, déclencheur coupé) ne bloque pas le DT
  await db.exec(`insert into public.artistes (slug, nom, statut) values ('rider-z5', 'Z5', 'option')`);
  const Z5 = (await q(`select id from public.artistes where slug = 'rider-z5'`))[0].id;
  const pz5 = await point(DT, { texte: 'Lié à un artiste qui va disparaître', artistes: [X, Z5] });
  await db.exec(`alter table public.artistes disable trigger artistes_technique_points; delete from public.artistes where slug = 'rider-z5';
                 alter table public.artistes enable trigger artistes_technique_points;`);
  r = (await comme(DT, () => q(`update public.technique_points set prioritaire = true where id = $1 returning artistes`, [pz5.id])))[0];
  vrai(JSON.stringify(r.artistes) === JSON.stringify([X]), 'artiste déjà lié puis disparu : retiré à l\'enregistrement suivant, sans erreur');
  m = await erreur(DT, () => q(`update public.technique_points set artistes = array_append(artistes, $2::uuid) where id = $1`, [pz5.id, Z5]));
  vrai(m && m.includes('Artiste inconnu'), 'ajouter un artiste qui n\'existe plus reste refusé');

  // --- Temps réel
  const pub = (await q(`select count(*)::int n from pg_publication_tables where pubname = 'supabase_realtime' and tablename in ('technique_rider', 'technique_points', 'technique_materiel')`))[0].n;
  vrai(pub === 3, 'temps réel : les 3 tables du rider sont diffusées');

  // --- Remise en état
  await db.query(`delete from public.emplacements where num like 'TR-%'`);
  await db.exec(`
    delete from public.technique_points; delete from public.technique_materiel;
    delete from public.outils_docs where outil = 'essai-technique' or doc_id in ('essai-version', 'essai-dt', 'essai-lit');
    delete from public.outils where id = 'essai-technique';
    ${outilRider ? '' : `delete from public.outils where id = 'technique-rider';`}
    delete from public.artistes where slug in ('rider-x', 'rider-y', 'rider-w') or slug like 'rider-z%';
    delete from public.acces where email in (${TOUS});
    delete from public.membres where email in (${TOUS});
    alter table public.technique_rider disable trigger user;
  `);
  await db.query(`update public.technique_rider set etat = $1, capacites_kw = $2, version = $3, derniere_transaction = $4, maj_le = $5, maj_par = $6`,
    [riderAvant.etat, JSON.stringify(riderAvant.capacites_kw), riderAvant.version, riderAvant.derniere_transaction, riderAvant.maj_le, riderAvant.maj_par]);
  await db.exec(`alter table public.technique_rider enable trigger user;`);
  const remis = (await q(`select etat, version from public.technique_rider`))[0];
  vrai(remis.etat === riderAvant.etat && remis.version === riderAvant.version && (await q(`select count(*)::int n from public.technique_points`))[0].n === 0,
    'remise en état : rider, points et matériel comme avant');
}
