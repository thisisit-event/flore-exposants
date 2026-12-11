// Journal sur chaque fiche : journal_fiche(section, cle, limite) filtré par les droits, sans montants sans la compta,
// et journal des zones, du catalogue des options, du guide exposant et des ressources.
// Migration 20261212060000_journal_fiches.sql. Données fictives, comptes en @test.fr, base remise en état.
export default async function ({ db, q, comme, erreur, vrai, A }) {
  console.log('\nJournal sur chaque fiche (20261212060000)');

  const j0 = (await q(`select coalesce(max(id), 0)::bigint m from public.journal`))[0].m;
  await q(`select set_config('flore.qui', '', false)`);
  const fiche = (email, section, cle, limite) =>
    comme(email, () => q(`select * from public.journal_fiche($1, $2${limite ? ', $3' : ''})`, limite ? [section, cle, limite] : [section, cle]));
  const refus = async (email, section, cle) => {
    const m = await erreur(email, () => q(`select * from public.journal_fiche($1, $2)`, [section, cle]));
    return !!(m && m.includes('Accès refusé'));
  };
  const contientCle = (v, cle) => v && typeof v === 'object'
    && (Object.prototype.hasOwnProperty.call(v, cle) || Object.values(v).some(x => contientCle(x, cle)));

  // --- Comptes d'essai (fictifs) ---
  const COMPTES = {
    'jf-part@test.fr': [['partenaires', 'essai-jf-alpha', 'lecture']],
    'jf-part-b@test.fr': [['partenaires', 'essai-jf-beta', 'lecture']],
    'jf-gam@test.fr': [['partenaires', 'essai-jf-gamma', 'lecture']],
    'jf-gam-2@test.fr': [['partenaires', 'essai-jf-gamma-2', 'lecture']],
    'jf-part-tout@test.fr': [['partenaires', null, 'lecture'], ['invitations', null, 'lecture']],
    'jf-act@test.fr': [['activations', 'essai-jf-alpha', 'lecture']],
    'jf-compta@test.fr': [['compta', null, 'lecture']],
    'jf-art@test.fr': [['artistes', null, 'lecture']],
    'jf-log@test.fr': [['artistes_logistique', null, 'lecture']],
    'jf-con@test.fr': [['artistes_contrats', null, 'lecture']],
    'jf-tec@test.fr': [['technique', null, 'lecture']],
    'jf-plan@test.fr': [['plan', null, 'lecture']],
    'jf-inv@test.fr': [['invitations', null, 'lecture']],
    'jf-expo-cible@test.fr': [['exposants', A.id, 'lecture']],
    'jf-site@test.fr': [['ainterexpo', null, 'ecriture']],
    'jf-vide@test.fr': [],
    'jf-sans-nom@test.fr': []
  };
  for (const [email, liste] of Object.entries(COMPTES)) {
    await q(`insert into public.membres (email, nom, fonction) values ($1, $2, 'Essai')`, [email, email === 'jf-sans-nom@test.fr' ? null : 'Essai ' + email.split('@')[0]]);
    for (const [r, c, n] of liste) await q(`insert into public.acces (email, rubrique, cible, niveau) values ($1, $2, $3, $4)`, [email, r, c, n]);
  }
  const outilCree = (await q(`select count(*)::int n from public.outils where id = 'partenaires'`))[0].n === 0;
  if (outilCree) await q(`insert into public.outils (id, titre, onglet, rubrique, html) values ('partenaires', 'Partenaires : mise en place et conférences', 'partenaires', 'partenaires', '')`);
  const numAvant = (await q(`select numero_emplacement from public.exposants where id = $1`, [A.id]))[0].numero_emplacement;
  const prixAvant = (await q(`select prix_ht, cout_ht from public.options_catalogue where code = 'table'`))[0];
  const noteAvant = (await q(`select note_interne from public.exposants where id = $1`, [A.id]))[0].note_interne;
  const sansAuteur = (v) => Object.keys(v || {}).every(k => !/(^|_)par$/.test(k));

  // =========================================================================
  // 1. Déclencheurs ajoutés : zones, options_catalogue, guide_exposant, ressources
  // =========================================================================
  await comme('admin@test.fr', () => q(`insert into public.zones (code, libelle, geometrie) values ('essai-jf', 'Zone essai', '[{"pts": [[0,0],[1,0],[1,1]]}]')`));
  await comme('admin@test.fr', () => q(`update public.zones set geometrie = '[{"pts": [[0,0],[2,0],[2,2]]}]', libelle = 'Zone essai bis' where code = 'essai-jf'`));
  await comme('admin@test.fr', () => q(`update public.zones set libelle = 'Zone essai bis' where code = 'essai-jf'`));
  let jz = await q(`select qui, action, details from public.journal where section = 'zones' and details->>'code' = 'essai-jf' and id > $1 order by id`, [j0]);
  vrai(jz.length === 2 && jz[0].action === 'ajout' && jz[1].action === 'modification', 'zones : ajout et modification notés, réenregistrement à l\'identique ignoré');
  vrai(jz[0].qui === 'admin@test.fr' && !('geometrie' in jz[0].details) && jz[0].details.libelle === 'Zone essai', 'zones : auteur réel, géométrie jamais recopiée à l\'ajout');
  vrai(jz[1].details.geometrie === '(modifié)' && JSON.stringify(jz[1].details.champs) === '["geometrie","libelle"]' && jz[1].details.code === 'essai-jf',
    'zones : modification = champs changés, géométrie résumée en « (modifié) », code toujours noté');

  await q(`update public.options_catalogue set prix_ht = 77, cout_ht = 11.37 where code = 'table'`);
  const jo = await q(`select details from public.journal where section = 'options_catalogue' and id > $1`, [j0]);
  vrai(jo.length === 1 && Number(jo[0].details.prix_ht) === 77 && jo[0].details.code === 'table' && jo[0].details.champs.includes('prix_ht'),
    'catalogue des options : un changement de prix est noté (code, champs, valeurs)');

  const [g] = await comme('admin@test.fr', () => q(`insert into public.guide_exposant (ancre, titre, contenu) values ('essai-jf', 'Essai', 'Texte long') returning id`));
  await comme('admin@test.fr', () => q(`update public.guide_exposant set contenu = 'Texte changé', publie = true where id = $1`, [g.id]));
  await comme('admin@test.fr', () => q(`delete from public.guide_exposant where id = $1`, [g.id]));
  const jg = await q(`select action, details from public.journal where section = 'guide_exposant' and id > $1 order by id`, [j0]);
  vrai(jg.length === 3 && !('contenu' in jg[0].details) && jg[1].details.contenu === '(modifié)' && jg[1].details.publie === true && jg[2].action === 'suppression' && jg[2].details.ancre === 'essai-jf',
    'guide exposant : ajout, modification (texte jamais recopié) et suppression notés');

  const [rs] = await comme('admin@test.fr', () => q(`insert into public.ressources (titre, chemin) values ('Essai JF', 'essai-jf/doc.pdf') returning id`));
  await comme('admin@test.fr', () => q(`delete from public.ressources where id = $1`, [rs.id]));
  vrai((await q(`select count(*)::int n from public.journal where section = 'ressources' and id > $1`, [j0]))[0].n === 2, 'ressources : ajout et suppression notés');
  vrai((await erreur('jf-plan@test.fr', () => q(`select count(*) from public.journal`))) === null
       && (await comme('jf-plan@test.fr', () => q(`select count(*)::int n from public.journal where section = 'zones'`)))[0].n === 0,
       'lecture directe du journal inchangée : un compte plan seul n\'y lit rien');

  // =========================================================================
  // 2. Données d'une fiche partenaire (fictives)
  // =========================================================================
  const [alpha] = await comme('admin@test.fr', () => q(`insert into public.partenaires (slug, nom, palier, montant_ht, statut, note)
      values ('essai-jf-alpha', 'Essai JF Alpha', 'majeur', 1234, 'signe', 'Facture 2 : 3 000 € HT le 15/12') returning id`));
  const [beta] = await comme('admin@test.fr', () => q(`insert into public.partenaires (slug, nom, montant_ht, statut) values ('essai-jf-beta', 'Essai JF Beta', 4321, 'signe') returning id`));
  await comme('admin@test.fr', () => q(`update public.partenaires set montant_ht = 1500, statut = 'signe', note = 'Acompte de 500 euros reçu' where id = $1`, [alpha.id]));
  const [l1] = await comme('admin@test.fr', () => q(`insert into public.livrables (partenaire_id, code, libelle, mois) values ($1, 'JF-1', 'Logo sur la billetterie', '2027-01') returning id`, [alpha.id]));
  const [l2] = await comme('admin@test.fr', () => q(`insert into public.livrables (partenaire_id, code, libelle) values ($1, 'JF-2', 'Livrable retiré ensuite') returning id`, [alpha.id]));
  await comme('admin@test.fr', () => q(`update public.livrables set statut = 'fait' where id = $1`, [l1.id]));
  await comme('admin@test.fr', () => q(`delete from public.livrables where id = $1`, [l2.id]));
  const [lb] = await comme('admin@test.fr', () => q(`insert into public.livrables (partenaire_id, code, libelle) values ($1, 'JF-B', 'Livrable de Beta') returning id`, [beta.id]));
  const [d1] = await comme('admin@test.fr', () => q(`insert into public.partenaires_docs (partenaire_id, type, titre, html) values ($1, 'contrat', 'Contrat essai', '<p>x</p>') returning id`, [alpha.id]));
  await comme('admin@test.fr', () => q(`update public.partenaires_docs set statut = 'signe' where id = $1`, [d1.id]));
  const [ad] = await comme('admin@test.fr', () => q(`insert into public.association_docs (categorie, titre, partenaire_id) values ('contrat', 'Contrat signé essai', $1) returning id`, [alpha.id]));
  const [inv] = await comme('admin@test.fr', () => q(`insert into public.invites (nom, type, places, partenaire_id) values ('Invité essai', 'partenaire', 2, $1) returning id`, [alpha.id]));
  const [mep] = await comme('admin@test.fr', () => q(`insert into public.outils_docs (outil, chemin, doc_id, donnees) values ('partenaires', 'mise_en_place', 'jf-mep-1', $1) returning id`,
    [{ partenaire: alpha.id, libelle: 'Arche gonflable', categorie: 'stand', etat: 'a_faire' }]));
  await comme('admin@test.fr', () => q(`update public.outils_docs set donnees = donnees || '{"etat": "fait"}' where id = $1`, [mep.id]));

  // --- Admin complet : tout, montants compris ---
  let r = await fiche('admin@test.fr', 'partenaire', 'essai-jf-alpha');
  const secs = new Set(r.map(x => x.section));
  vrai(['partenaires', 'livrables', 'partenaires_docs', 'association_docs', 'invites', 'outils_docs'].every(s => secs.has(s)),
    'partenaire (admin) : fiche, livrables, documents, documents officiels, invitations et mise en place réunis');
  vrai(r.filter(x => x.section === 'livrables').length === 4 && r.some(x => x.section === 'livrables' && x.action === 'suppression' && x.objet === 'Livrable retiré ensuite'),
    'partenaire : un livrable supprimé reste dans l\'historique, avec son libellé');
  vrai(!r.some(x => x.section === 'livrables' && x.details.id === lb.id), 'partenaire : rien d\'un autre partenaire');
  vrai(r.every((x, i) => i === 0 || new Date(r[i - 1].le) >= new Date(x.le)), 'partenaire : du plus récent au plus ancien');
  const modifAlpha = r.find(x => x.section === 'partenaires' && x.action === 'modification');
  vrai(modifAlpha && Number(modifAlpha.details.montant_ht) === 1500 && modifAlpha.details.note.includes('500 euros'), 'partenaire (admin) : montants visibles');
  vrai(modifAlpha.quoi === 'Fiche partenaire modifiée : montant HT, note' && JSON.stringify(modifAlpha.champs) === '["montant_ht","note"]',
    'quoi : « Fiche partenaire modifiée : montant HT, note » (champs changés seulement)');
  const livModif = r.find(x => x.section === 'livrables' && x.action === 'modification');
  vrai(livModif.quoi === 'Livrable modifié : statut' && livModif.objet === 'Logo sur la billetterie', 'quoi et objet : « Livrable modifié : statut », libellé du livrable');
  vrai(r.find(x => x.section === 'outils_docs' && x.action === 'modification').quoi === 'Élément de mise en place modifié'
       && r.find(x => x.section === 'outils_docs').objet === 'Arche gonflable', 'mise en place : libellé et objet');
  vrai(r[0].qui === 'admin@test.fr' && r[0].qui_nom === 'Admin', 'qui (admin complet) : adresse et nom de la personne');
  vrai(r.some(x => x.action === 'ajout' && x.section === 'partenaires' && 'maj_par' in x.details), 'admin complet : détails entiers, auteur compris');
  vrai((await fiche('admin@test.fr', 'partenaire', alpha.id.toUpperCase())).length === r.length, 'partenaire : retrouvé aussi par son identifiant');
  vrai((await fiche('admin@test.fr', 'partenaire', 'essai-jf-alpha', 3)).length === 3, 'limite : 3 lignes demandées, 3 rendues');
  vrai((await fiche('admin@test.fr', 'partenaire', 'essai-jf-alpha', 100000)).length === r.length, 'limite : plafonnée sans erreur');

  // --- Responsable ciblé sur ce partenaire, sans la compta : sans montants ---
  r = await fiche('jf-part@test.fr', 'partenaire', 'essai-jf-alpha');
  vrai(r.length > 0 && !r.some(x => x.section === 'invites'), 'partenaire ciblé : historique lu, sans les invitations (pas la rubrique invitations)');
  vrai(!r.some(x => x.section === 'outils_docs'), 'partenaire ciblé : pas la mise en place (l\'outil qui la range demande toute la rubrique)');
  vrai(r.every(x => x.qui === null && x.qui_nom === 'Admin') && r.every(x => sansAuteur(x.details)),
    'sans être admin complet : qui vide, nom affiché, aucun champ d\'auteur (maj_par) dans les détails');
  vrai(r.every(x => !contientCle(x.details, 'montant_ht')), 'partenaire ciblé sans compta : aucune clé de montant, à aucun niveau');
  const m2 = r.find(x => x.section === 'partenaires' && x.action === 'modification');
  const a2 = r.find(x => x.section === 'partenaires' && x.action === 'ajout');
  vrai(m2.details.note === 'Acompte de (montant masqué) reçu' && a2.details.note === 'Facture 2 : (montant masqué) le 15/12',
    'partenaire ciblé sans compta : montants écrits dans une note masqués');
  vrai(m2.champs.includes('montant_ht') && m2.quoi.includes('montant HT'), 'sans compta : le nom du champ changé reste, jamais sa valeur');
  vrai(await refus('jf-part@test.fr', 'partenaire', 'essai-jf-beta'), 'partenaire ciblé : un autre partenaire est refusé');
  r = await fiche('jf-part-tout@test.fr', 'partenaire', 'essai-jf-alpha');
  vrai(r.some(x => x.section === 'invites' && x.objet === 'Invité essai'), 'partenaires et invitations : les invitations du partenaire apparaissent');
  vrai(r.filter(x => x.section === 'outils_docs').length === 2 && r.find(x => x.section === 'outils_docs').objet === 'Arche gonflable',
    'toute la rubrique partenaires : la mise en place apparaît, avec son libellé');
  vrai(await refus('jf-act@test.fr', 'partenaire', 'essai-jf-alpha') && await refus('jf-act@test.fr', 'partenaire', 'essai-jf-beta'),
    'accès activations (présentations 3D) : aucun historique de partenaire, pas même la mise en place');
  // Échéances cochées (migration partenaires_echeances_activation, quand elle est présente) : ligne lisible sur la fiche
  if ((await q(`select count(*)::int n from pg_proc where proname = 'partenaire_echeance_marquer'`))[0].n) {
    await comme('admin@test.fr', () => q(`update public.partenaires set donnees = $1 where id = $2`, [{ echeances: [{ date: '2027-01-04', quoi: 'Émettre la facture', sens: 'flore' }] }, alpha.id]));
    const idE = (await q(`select donnees->'echeances'->0->>'id' i from public.partenaires where id = $1`, [alpha.id]))[0].i;
    await comme('admin@test.fr', () => q(`select public.partenaire_echeance_marquer('essai-jf-alpha', $1, true)`, [idE]));
    r = await fiche('jf-part@test.fr', 'partenaire', 'essai-jf-alpha');
    vrai(r.some(x => x.action === 'echeance_faite' && x.quoi === 'Échéance faite' && x.objet === 'Émettre la facture'),
      'échéance cochée : « Échéance faite » et son intitulé sur la fiche du partenaire');
  }
  vrai(await refus('jf-compta@test.fr', 'partenaire', 'essai-jf-alpha'), 'la compta seule ne lit pas l\'historique d\'un partenaire');
  vrai(await refus('equipe@test.fr', 'partenaire', 'essai-jf-alpha'), 'un membre exposants ne lit pas l\'historique d\'un partenaire');

  // Montants visibles avec la compta (en plus de la rubrique)
  await q(`insert into public.acces (email, rubrique, niveau) values ('jf-part@test.fr', 'compta', 'lecture')`);
  r = await fiche('jf-part@test.fr', 'partenaire', 'essai-jf-alpha');
  vrai(r.some(x => x.section === 'partenaires' && Number(x.details.montant_ht) === 1500), 'avec la compta : les montants apparaissent');
  await q(`delete from public.acces where email = 'jf-part@test.fr' and rubrique = 'compta'`);

  // Fiche supprimée : toujours lisible par son journal
  const [gam] = await comme('admin@test.fr', () => q(`insert into public.partenaires (slug, nom) values ('essai-jf-gamma', 'Essai JF Gamma') returning id`));
  await comme('admin@test.fr', () => q(`update public.partenaires set slug = 'essai-jf-gamma-2' where id = $1`, [gam.id]));
  await comme('admin@test.fr', () => q(`delete from public.partenaires where id = $1`, [gam.id]));
  r = await fiche('admin@test.fr', 'partenaire', 'essai-jf-gamma');
  vrai(r.length === 3 && r[0].action === 'suppression' && r[0].quoi === 'Fiche partenaire supprimée', 'partenaire supprimé : son historique se lit encore, par un ancien slug aussi');
  vrai(await refus('jf-gam@test.fr', 'partenaire', 'essai-jf-gamma') && (await fiche('jf-gam-2@test.fr', 'partenaire', 'essai-jf-gamma')).length === 3,
    'partenaire renommé puis supprimé : les droits suivent son dernier slug, jamais l\'ancien');
  let m = await erreur('admin@test.fr', () => q(`select * from public.journal_fiche('partenaire', 'essai-jf-inconnu')`));
  vrai(m && m.includes('Fiche introuvable'), 'partenaire inconnu : « Fiche introuvable. »');
  vrai(await refus('jf-part@test.fr', 'partenaire', 'essai-jf-inconnu'), 'partenaire inconnu, sans droit : « Accès refusé » (aucune information)');

  // Livrable passé d'Alpha à Beta, puis supprimé : chaque ligne compte pour le partenaire qu'il avait à ce moment
  const [lv] = await comme('admin@test.fr', () => q(`insert into public.livrables (partenaire_id, code, libelle, note) values ($1, 'JF-M', 'Livrable voyageur', 'NOTE-DU-TEMPS-ALPHA') returning id`, [alpha.id]));
  await comme('admin@test.fr', () => q(`update public.livrables set partenaire_id = $1, libelle = 'Renommé chez Beta', note = 'NOTE-DU-TEMPS-BETA' where id = $2`, [beta.id, lv.id]));
  await comme('admin@test.fr', () => q(`update public.livrables set statut = 'fait' where id = $1`, [lv.id]));
  const deLv = (lignes) => lignes.filter(x => x.section === 'livrables' && x.details.id === lv.id);
  let rb = deLv(await fiche('jf-part-b@test.fr', 'partenaire', 'essai-jf-beta'));
  vrai(rb.length === 2 && !JSON.stringify(rb).includes('NOTE-DU-TEMPS-ALPHA') && !JSON.stringify(rb).includes('Livrable voyageur')
       && rb.every(x => x.objet === 'Renommé chez Beta'), 'livrable déplacé : le nouveau partenaire ne voit rien de la période de l\'ancien');
  let ra = deLv(await fiche('jf-part@test.fr', 'partenaire', 'essai-jf-alpha'));
  const dep = ra.find(x => x.action === 'modification');
  vrai(ra.length === 2 && ra.some(x => x.action === 'ajout' && x.details.note === 'NOTE-DU-TEMPS-ALPHA')
       && dep && dep.quoi === 'Livrable modifié : partenaire' && JSON.stringify(dep.details) === JSON.stringify({ id: lv.id, champs: ['partenaire_id'] })
       && dep.objet === 'Livrable voyageur' && !JSON.stringify(ra).includes('BETA') && !JSON.stringify(ra).includes('Renommé'),
       'livrable déplacé : l\'ancien partenaire garde sa période et « Livrable modifié : partenaire », rien de la suite');
  await comme('admin@test.fr', () => q(`delete from public.livrables where id = $1`, [lv.id]));
  ra = deLv(await fiche('jf-part@test.fr', 'partenaire', 'essai-jf-alpha'));
  rb = deLv(await fiche('jf-part-b@test.fr', 'partenaire', 'essai-jf-beta'));
  vrai(ra.length === 2 && !JSON.stringify(ra).includes('BETA') && rb.length === 3 && rb[0].action === 'suppression',
    'livrable déplacé puis supprimé : la suppression revient au partenaire qui l\'avait, l\'ancien ne voit toujours rien de la suite');
  vrai(deLv(await fiche('admin@test.fr', 'partenaire', 'essai-jf-alpha')).length === 2 && deLv(await fiche('admin@test.fr', 'partenaire', 'essai-jf-beta')).length === 3,
    'livrable déplacé : l\'admin voit la même répartition sur chaque fiche');

  // Slug changé : l'ancien slug ne rouvre pas la fiche
  await comme('admin@test.fr', () => q(`update public.partenaires set slug = 'essai-jf-alpha-2', note = 'APRES-RENOMMAGE' where id = $1`, [alpha.id]));
  vrai(await refus('jf-part@test.fr', 'partenaire', 'essai-jf-alpha') && await refus('jf-part@test.fr', 'partenaire', alpha.id),
    'slug changé : un accès ciblé sur l\'ancien slug ne lit plus l\'historique (ni par l\'ancien slug, ni par l\'identifiant)');
  r = await fiche('admin@test.fr', 'partenaire', 'essai-jf-alpha');
  vrai(r.some(x => x.details.note === 'APRES-RENOMMAGE') && r.some(x => x.section === 'partenaires' && x.action === 'ajout'),
    'slug changé : l\'admin retrouve toute la fiche par son ancien slug');
  await q(`update public.acces set cible = 'essai-jf-alpha-2' where email = 'jf-part@test.fr'`);
  r = await fiche('jf-part@test.fr', 'partenaire', 'essai-jf-alpha');
  vrai(r.some(x => x.details.note === 'APRES-RENOMMAGE') && r.some(x => x.section === 'partenaires' && x.action === 'ajout'),
    'slug changé : un accès sur le nouveau slug lit toute l\'histoire de la fiche');
  await comme('admin@test.fr', () => q(`update public.partenaires set slug = 'essai-jf-alpha', note = 'Acompte de 500 euros reçu' where id = $1`, [alpha.id]));
  await q(`update public.acces set cible = 'essai-jf-alpha' where email = 'jf-part@test.fr'`);

  // =========================================================================
  // 3. Artiste : chaque source suit sa rubrique
  // =========================================================================
  const [art] = await comme('admin@test.fr', () => q(`insert into public.artistes (slug, nom, note) values ('essai-jf-artiste', 'Artiste essai', 'Cachet 1 500 € à payer le 1er avril') returning id`));
  await comme('admin@test.fr', () => q(`update public.artistes set scene = 'Grande scène' where id = $1`, [art.id]));
  await comme('admin@test.fr', () => q(`insert into public.artistes_logistique (artiste_id, loge, accompagnants) values ($1, 'Loge 2', 1)`, [art.id]));
  await comme('admin@test.fr', () => q(`update public.artistes_logistique set repas = 'Sans gluten' where artiste_id = $1`, [art.id]));
  const [dc] = await comme('admin@test.fr', () => q(`insert into public.artistes_docs (artiste_id, categorie, titre) values ($1, 'contrat', 'Contrat de cession') returning id`, [art.id]));
  const [dr] = await comme('admin@test.fr', () => q(`insert into public.artistes_docs (artiste_id, categorie, titre) values ($1, 'rider', 'Rider technique') returning id`, [art.id]));
  const [co] = await comme('admin@test.fr', () => q(`insert into public.artistes_couts (artiste_id, categorie, libelle, montant_ht) values ($1, 'cachet', 'Cachet', 1500) returning id`, [art.id]));
  await comme('admin@test.fr', () => q(`update public.artistes_couts set montant_ht = 1600 where id = $1`, [co.id]));

  r = await fiche('jf-art@test.fr', 'artiste', 'essai-jf-artiste');
  let s = new Set(r.map(x => x.section));
  vrai(s.has('artistes') && s.has('artistes_logistique') && !s.has('artistes_couts'), 'artiste (rubrique artistes) : fiche et logistique, jamais les coûts');
  vrai(r.some(x => x.objet === 'Rider technique') && !r.some(x => x.objet === 'Contrat de cession'), 'artiste (rubrique artistes) : documents hors contrats seulement');
  vrai(r.find(x => x.section === 'artistes' && x.action === 'ajout').details.note === 'Cachet (montant masqué) à payer le 1er avril', 'artiste sans contrats ni compta : montant de la note masqué');
  r = await fiche('jf-log@test.fr', 'artiste', art.id);
  vrai(r.length === 2 && r.every(x => x.section === 'artistes_logistique') && r[0].quoi === 'Logistique modifiée : repas', 'logistique seule : seulement la logistique (« Logistique modifiée : repas »)');
  r = await fiche('jf-con@test.fr', 'artiste', 'essai-jf-artiste');
  s = new Set(r.map(x => x.section));
  vrai(s.has('artistes_couts') && r.some(x => x.objet === 'Contrat de cession') && !s.has('artistes'), 'contrats : coûts et contrats, sans la fiche artiste');
  vrai(r.some(x => x.section === 'artistes_couts' && Number(x.details.montant_ht) === 1600), 'contrats : montants des artistes visibles');
  r = await fiche('jf-tec@test.fr', 'artiste', 'essai-jf-artiste');
  vrai(r.length === 1 && r[0].objet === 'Rider technique', 'technique : seulement le rider');
  r = await fiche('jf-compta@test.fr', 'artiste', 'essai-jf-artiste');
  vrai(r.length === 2 && r.every(x => x.section === 'artistes_couts') && r.some(x => Number(x.details.montant_ht) === 1500), 'compta : les coûts, montants compris');
  vrai(await refus('jf-plan@test.fr', 'artiste', 'essai-jf-artiste'), 'artiste : un compte plan est refusé');

  // Document qui change de catégorie : contrat devenu rider, puis redevenu contrat
  const [art2] = await comme('admin@test.fr', () => q(`insert into public.artistes (slug, nom) values ('essai-jf-artiste-2', 'Artiste essai 2') returning id`));
  const [dx] = await comme('admin@test.fr', () => q(`insert into public.artistes_docs (artiste_id, categorie, titre, note) values ($1, 'contrat', 'Contrat avec annexe', 'CLAUSE-DU-CONTRAT') returning id`, [art2.id]));
  await comme('admin@test.fr', () => q(`update public.artistes_docs set categorie = 'rider', titre = 'Rider', note = 'Plateau 6 x 4' where id = $1`, [dx.id]));
  await comme('admin@test.fr', () => q(`update public.artistes_docs set categorie = 'contrat', titre = 'Avenant', note = 'AUTRE-CLAUSE' where id = $1`, [dx.id]));
  r = await fiche('jf-tec@test.fr', 'artiste', 'essai-jf-artiste-2');
  const txt = JSON.stringify(r);
  vrai(r.length === 2 && r[1].objet === 'Rider' && r[1].details.note === 'Plateau 6 x 4'
       && r[0].quoi === 'Document modifié : catégorie' && JSON.stringify(r[0].details) === JSON.stringify({ id: dx.id, champs: ['categorie'] }) && r[0].objet === 'Rider'
       && !txt.includes('CLAUSE') && !txt.includes('Avenant') && !txt.includes('annexe'),
       'document recatégorisé : la technique voit sa période rider, puis seulement « Document modifié : catégorie »');
  r = await fiche('jf-con@test.fr', 'artiste', 'essai-jf-artiste-2');
  vrai(r.length === 3 && JSON.stringify(r).includes('AUTRE-CLAUSE') && JSON.stringify(r).includes('CLAUSE-DU-CONTRAT'), 'document recatégorisé : les contrats voient tout');

  // =========================================================================
  // 4. Note de frais, invitation, accréditation
  // =========================================================================
  const [ndf] = await comme('admin@test.fr', () => q(`insert into public.notes_de_frais (numero, demandeur_nom, total_ttc, part_flore) values ('NDF-2099-001', 'Essai', 12, 12) returning id`));
  await comme('admin@test.fr', () => q(`update public.notes_de_frais set explication = 'Essai' where id = $1`, [ndf.id]));
  r = await fiche('jf-compta@test.fr', 'note_de_frais', 'ndf-2099-001');
  vrai(r.length === 2 && r[0].quoi === 'Note de frais modifiée : explication' && JSON.stringify(r[0].champs) === '["explication"]', 'note de frais : retrouvée par son numéro, champs changés');
  vrai(await refus('jf-art@test.fr', 'note_de_frais', ndf.id), 'note de frais : sans la compta, refusé');

  const [iv] = await comme('admin@test.fr', () => q(`insert into public.invites (nom, places) values ('Invité grand public', 1) returning id`));
  await comme('admin@test.fr', () => q(`update public.invites set confirme = true where id = $1`, [iv.id]));
  r = await fiche('jf-inv@test.fr', 'invitation', iv.id);
  vrai(r.length === 2 && r[0].quoi === 'Invitation modifiée : confirmation', 'invitation : historique pour la rubrique invitations');
  vrai(await refus('jf-part@test.fr', 'invitation', iv.id), 'invitation : sans la rubrique, refusé');
  const [ac] = await comme('admin@test.fr', () => q(`insert into public.accreditations (type, nom) values ('equipe', 'Prestataire essai') returning id`));
  await comme('admin@test.fr', () => q(`update public.accreditations set note = 'Badge à refaire' where id = $1`, [ac.id]));
  r = await fiche('jf-inv@test.fr', 'accreditation', ac.id);
  vrai(r.length === 2 && r[0].quoi === 'Accréditation modifiée : note', 'accréditation : historique pour la rubrique invitations');
  const [iv0] = await q(`insert into public.invites (nom, places) values ('Invité sans journal', 1) returning id`);
  await q(`delete from public.journal where section = 'invites' and details->>'id' = $1`, [iv0.id]);
  vrai((await fiche('jf-inv@test.fr', 'invitation', iv0.id)).length === 0, 'fiche existante sans aucune ligne : liste vide, sans erreur');
  m = await erreur('jf-inv@test.fr', () => q(`select * from public.journal_fiche('invitation', $1)`, [ac.id]));
  vrai(m && m.includes('Fiche introuvable'), 'invitation : un identifiant d\'une autre table est introuvable');

  // =========================================================================
  // 5. Emplacement, zone, option
  // =========================================================================
  await comme('admin@test.fr', () => q(`insert into public.emplacements (num, hall, type) values ('Z98', 'A', 'exposant')`));
  await comme('admin@test.fr', () => q(`update public.emplacements set exposant_id = $1 where num = 'Z98'`, [A.id]));
  await comme('admin@test.fr', () => q(`update public.emplacements set exposant_id = null where num = 'Z98'`));
  r = await fiche('plan@test.fr', 'emplacement', 'z98');
  vrai(r.length === 3 && r[0].quoi === 'Emplacement libéré' && r[1].quoi === 'Emplacement attribué' && r[2].quoi === 'Emplacement ajouté',
    'emplacement (plan) : ajouté, attribué, libéré');
  vrai((await fiche('equipe@test.fr', 'emplacement', 'Z98')).length === 3, 'emplacement : lisible aussi par la rubrique exposants');
  vrai(await refus('jf-art@test.fr', 'emplacement', 'Z98'), 'emplacement : sans plan ni exposants, refusé');
  r = await fiche('jf-plan@test.fr', 'zone', 'essai-jf');
  vrai(r.length === 2 && r[0].quoi === 'Zone modifiée : géométrie, libellé', 'zone : « Zone modifiée : géométrie, libellé »');
  vrai((await fiche('jf-inv@test.fr', 'zone', 'essai-jf')).length === 2, 'zone : lisible par la rubrique invitations');
  r = await fiche('equipe@test.fr', 'option', 'table');
  vrai(r.length >= 1 && r.every(x => !contientCle(x.details, 'prix_ht') && !contientCle(x.details, 'cout_ht')) && r[0].quoi === 'Option modifiée : coût HT, prix HT',
    'option (exposants, sans compta) : prix et coût retirés, noms des champs gardés');
  r = await fiche('admin@test.fr', 'option', 'table');
  vrai(Number(r[0].details.prix_ht) === 77 && Number(r[0].details.cout_ht) === 11.37, 'option (admin) : prix et coût visibles');
  vrai(await refus('jf-plan@test.fr', 'option', 'table'), 'option : un compte plan seul est refusé');

  // =========================================================================
  // 6. Exposant : tout ce qui est noté pour la structure
  // =========================================================================
  const [pr] = await comme('equipe@test.fr', () => q(`insert into public.produits (exposant_id, nom, prix_public) values ($1, 'Biscuit essai JF', 4.5) returning id`, [A.id]));
  r = await fiche('equipe@test.fr', 'exposant', A.id);
  const lp = r.find(x => x.section === 'produits' && x.details.id === pr.id);
  vrai(lp && lp.objet === 'Biscuit essai JF' && !('prix_public' in lp.details) && lp.quoi === 'Produit ajouté', 'exposant (sans compta) : produit noté, sans son prix');
  vrai(r.some(x => x.section === 'emplacements' && x.objet === 'Z98'), 'exposant : l\'attribution de son emplacement apparaît');
  vrai(r.every(x => typeof x.qui_nom === 'string' && x.qui_nom.length > 0 && !x.qui_nom.includes('@')) && r.every(x => typeof x.quoi === 'string' && x.quoi.length > 0),
    'exposant : chaque ligne a son auteur (nom, jamais d\'adresse d\'un autre) et sa phrase');
  r = await fiche('admin@test.fr', 'exposant', 'test-a');
  vrai(Number(r.find(x => x.section === 'produits' && x.details.id === pr.id).details.prix_public) === 4.5, 'exposant (admin) : prix visible, retrouvé par son slug');
  await comme('admin@test.fr', () => q(`update public.exposants set note_interne = 'NOTE-INTERNE-JF' where id = $1`, [A.id]));
  await comme('admin@test.fr', () => q(`insert into public.echanges (exposant_id, type, texte) values ($1, 'appel', 'ECHANGE-JF')`, [A.id]));
  const lu = JSON.stringify(await comme('jf-expo-cible@test.fr', () => q(`select public.admin_espace_lire($1) f`, [A.id])));
  vrai(lu.includes(A.id) && !lu.includes('NOTE-INTERNE-JF') && !lu.includes('ECHANGE-JF'), 'accès ciblé sur un exposant : sa fiche s\'ouvre, sans note interne ni échanges');
  vrai(await refus('jf-expo-cible@test.fr', 'exposant', A.id) && await refus('jf-expo-cible@test.fr', 'exposant', 'test-a'),
    'exposant : un accès ciblé ne lit pas l\'historique (il y lirait la note interne et les échanges)');
  vrai(await refus('jf-expo-cible@test.fr', 'exposant', 'test-b'), 'exposant : accès ciblé, une autre structure est refusée');
  r = await fiche('equipe@test.fr', 'exposant', A.id);
  vrai(r.some(x => x.section === 'echanges' && x.details.texte === 'ECHANGE-JF') && r.some(x => x.section === 'exposants' && x.details.note_interne === 'NOTE-INTERNE-JF'),
    'exposant : toute la rubrique lit note interne et échanges, comme dans le journal');
  vrai(r.every(x => x.qui === null || x.qui === 'equipe@test.fr') && r.some(x => x.qui === 'equipe@test.fr') && r.every(x => sansAuteur(x.details)),
    'exposant (membre) : ses propres lignes avec son adresse, aucune adresse d\'un autre, aucun champ d\'auteur');
  vrai(await refus('jf-plan@test.fr', 'exposant', A.id), 'exposant : un compte plan est refusé');
  vrai(await refus('a@test.fr', 'exposant', A.id), 'exposant connecté à son espace : refusé (même sa propre fiche)');
  const noms = (await q(`select droits.journal_qui_nom('exposant') a, droits.journal_qui_nom('claude') b, droits.journal_qui_nom('import plan indice H') c,
                                droits.journal_qui_nom('jf-art@test.fr') d, droits.journal_qui_nom('inconnu@test.fr') e,
                                droits.journal_qui_nom('inconnu@test.fr', true) f, droits.journal_qui_nom('jf-sans-nom@test.fr') g,
                                droits.journal_qui_nom('jf-sans-nom@test.fr', true) h, droits.journal_qui_nom('a@test.fr') i`))[0];
  vrai(noms.a === 'L\'exposant' && noms.b === 'Claude' && noms.c === 'Import' && noms.d === 'Essai jf-art',
    'qui : l\'exposant, Claude, un import, le nom d\'un membre');
  vrai(noms.e === 'Ancien compte' && noms.f === 'inconnu@test.fr' && noms.g === 'Équipe FLORE' && noms.h === 'jf-sans-nom@test.fr' && noms.i === 'L\'exposant',
    'qui sans nom : l\'adresse pour l\'admin complet seulement ; sinon « Équipe FLORE », « L\'exposant » ou « Ancien compte »');

  // =========================================================================
  // 7. Comptes sans droit, erreurs, clé secrète, aides
  // =========================================================================
  let tousRefuses = true;
  for (const [sec, cle] of [['partenaire', 'essai-jf-alpha'], ['artiste', 'essai-jf-artiste'], ['note_de_frais', ndf.id], ['invitation', iv.id],
                            ['accreditation', ac.id], ['emplacement', 'Z98'], ['exposant', A.id], ['zone', 'essai-jf'], ['option', 'table']]) {
    tousRefuses = tousRefuses && await refus('jf-site@test.fr', sec, cle) && await refus('jf-vide@test.fr', sec, cle);
  }
  vrai(tousRefuses, 'compte Ainterexpo et membre sans accès : toutes les fiches refusées');
  m = await erreur('admin@test.fr', () => q(`select * from public.journal_fiche('budget', 'x')`));
  vrai(m && m.includes('Type de fiche inconnu'), 'type de fiche inconnu : message clair');
  m = await erreur('admin@test.fr', () => q(`select * from public.journal_fiche('partenaire', '  ')`));
  vrai(m && m.includes('Indiquez la fiche'), 'fiche vide : message clair');
  vrai((await erreur(null, () => q(`select * from public.journal_fiche('partenaire', 'essai-jf-alpha')`))) !== null, 'anon : journal_fiche refusée');

  await db.exec('begin'); await db.exec('set local role service_role');
  try {
    r = (await db.query(`select * from public.journal_fiche('partenaire', 'essai-jf-alpha')`)).rows;
    vrai(r.some(x => x.section === 'invites') && r.some(x => Number(x.details.montant_ht) === 1500), 'clé secrète : tout, montants compris');
  } finally { await db.exec('rollback'); }

  const t = async (txt) => (await q(`select droits.journal_texte_sans_montant($1) t`, [txt]))[0].t;
  vrai(await t('Cachet 2 k€, puis € 90 et 300 EUR, 99 HT') === 'Cachet (montant masqué), puis (montant masqué) et (montant masqué), (montant masqué)'
       && await t('Arrivée à 18 h, loge 2, 3 personnes') === 'Arrivée à 18 h, loge 2, 3 personnes',
       'masquage : €, k€, EUR, HT masqués ; heures et nombres ordinaires gardés');
  vrai(await t('Facture ' + (3000).toLocaleString('fr-FR') + '\u00a0€ HT') === 'Facture (montant masqué)'
       && await t('Facture 3\u00a0000\u00a0€') === 'Facture (montant masqué)'
       && await t('Total 1\u202f234,50\u00a0€\u00a0TTC, réglé') === 'Total (montant masqué), réglé'
       && await t('€\u00a02\u2009500 HT') === '(montant masqué)',
       'masquage : montants au format français (espaces insécables et fines, Intl.NumberFormat) masqués');
  const sm = (await q(`select droits.journal_sans_montants($1) d`, [{ tva_intra: 'FR00', tva: 0.2, options: [{ code: 'table', quantite: 2, prix_ht_fige: 50 }], total_ttc: 12, nom: 'x' }]))[0].d;
  vrai(sm.tva_intra === 'FR00' && !('tva' in sm) && !('total_ttc' in sm) && sm.options[0].quantite === 2 && !('prix_ht_fige' in sm.options[0]),
    'clés de montant retirées à tous les niveaux, numéro de TVA gardé');
  vrai((await erreur('admin@test.fr', () => q(`select droits.journal_sans_montants('{}'::jsonb)`))) !== null, 'aides internes : non appelables par un compte connecté');

  // =========================================================================
  // Remise en état
  // =========================================================================
  await db.exec(`
    delete from public.produits where nom = 'Biscuit essai JF';
    delete from public.emplacements where num = 'Z98';
    delete from public.accreditations where nom = 'Prestataire essai';
    delete from public.invites where nom in ('Invité grand public', 'Invité essai', 'Invité sans journal');
    delete from public.notes_de_frais where numero = 'NDF-2099-001';
    delete from public.echanges where texte = 'ECHANGE-JF';
    delete from public.artistes where slug in ('essai-jf-artiste', 'essai-jf-artiste-2');
    delete from public.outils_docs where outil = 'partenaires' and doc_id = 'jf-mep-1';
    delete from public.association_docs where titre = 'Contrat signé essai';
    delete from public.partenaires where slug in ('essai-jf-alpha', 'essai-jf-beta');
    delete from public.zones where code = 'essai-jf';
    ${outilCree ? `delete from public.outils where id = 'partenaires';` : ''}
  `);
  await q(`update public.options_catalogue set prix_ht = $1, cout_ht = $2 where code = 'table'`, [prixAvant.prix_ht, prixAvant.cout_ht]);
  await q(`update public.exposants set numero_emplacement = $1 where id = $2 and numero_emplacement is distinct from $1`, [numAvant, A.id]);
  await q(`update public.exposants set note_interne = $1 where id = $2 and note_interne is distinct from $1`, [noteAvant, A.id]);
  await q(`delete from public.acces where email = any($1)`, [Object.keys(COMPTES)]);
  await q(`delete from public.membres where email = any($1)`, [Object.keys(COMPTES)]);
  await q(`delete from public.journal where id > $1`, [j0]);
  vrai((await q(`select count(*)::int n from public.partenaires where slug like 'essai-jf-%'`))[0].n === 0
       && (await q(`select count(*)::int n from public.artistes where slug like 'essai-jf-%'`))[0].n === 0
       && (await q(`select count(*)::int n from public.echanges where texte = 'ECHANGE-JF'`))[0].n === 0
       && (await q(`select count(*)::int n from public.journal where id > $1`, [j0]))[0].n === 0, 'remise en état : données et lignes de journal d\'essai retirées');
}
