// Partenaires : échéances du contrat cochées une à une (partenaire_echeance_marquer) et activation suivie par un
// responsable ciblé (mise en place et conférences dans outils_docs, carte partenaires_activations() sans montant).
// Migration 20261212030000_partenaires_echeances_activation.sql. Données fictives, comptes en @test.fr, base remise en état.
export default async function ({ db, q, comme, erreur, vrai }) {
  console.log('\nPartenaires : échéances cochées une à une, activation par un responsable ciblé (20261212030000)');

  const EMAILS = ['essai-resp-act@test.fr', 'essai-resp-lect@test.fr', 'essai-resp-part@test.fr', 'essai-part-lect@test.fr', 'essai-vide-part@test.fr'];
  const outilCree = (await q(`select count(*)::int n from public.outils where id = 'partenaires'`))[0].n === 0;

  // --- Données fictives ---
  const echAlpha = [
    { date: '2027-01-04', quoi: 'Émettre la facture', sens: 'flore', article: 'Art. 2.1' },
    { date: '2027-01-31', quoi: 'Paiement attendu', sens: 'encaissement', article: 'Art. 2.1', montant_ht: 1234 },
    { date: '2027-02-28', quoi: 'Le partenaire envoie le programme des conférences', sens: 'partenaire', article: 'Art. 2.3' },
    { date: '2026-11-15', quoi: 'Facture n° 1 émise', sens: 'flore', article: 'Art. 2.1', fait: true },
    { id: 'ech-fixe', date: '2027-03-01', quoi: 'Identifiant déjà posé', sens: 'flore' },
    { id: 'ech-fixe', date: '2027-03-02', quoi: 'Identifiant en double', sens: 'flore' },
    { date: '2027-06-17', quoi: 'Fin du contrat', sens: 'info', article: 'Art. 5' },
    'texte libre'
  ];
  await db.exec(`
    ${outilCree ? `insert into public.outils (id, titre, onglet, rubrique, html) values ('partenaires', 'Partenaires : mise en place et conférences', 'partenaires', 'partenaires', '');` : ''}
    insert into public.membres (email, nom) values ${EMAILS.map(e => `('${e}', 'Essai')`).join(', ')};
    insert into public.acces (email, rubrique, cible, niveau) values
      ('essai-resp-act@test.fr', 'activations', 'essai-alpha', 'ecriture'),
      ('essai-resp-lect@test.fr', 'activations', 'essai-alpha', 'lecture'),
      ('essai-resp-part@test.fr', 'partenaires', 'essai-alpha', 'ecriture'),
      ('essai-part-lect@test.fr', 'partenaires', null, 'lecture'), ('essai-part-lect@test.fr', 'exposants', null, 'lecture'),
      ('essai-vide-part@test.fr', 'plan', null, 'lecture');
  `);
  await q(`insert into public.partenaires (slug, nom, palier, formule, montant_ht, statut, contact_nom, contact_email, regles, note, donnees, ordre)
           values ('essai-alpha', 'Essai Alpha', 'majeur', 'Majeur', 1234, 'signe', 'Contact Alpha', 'contact@alpha.test.fr', 'Règle secrète', 'Note interne',
                   $1, 900),
                  ('essai-beta', 'Essai Beta', 'officiel', 'Officiel', 4321, 'signe', 'Contact Beta', 'contact@beta.test.fr', null, null,
                   $2, 901)`,
    [{ echeances: echAlpha, conferences: true, enveloppe_activation: 999 },
     { echeances: [{ date: '2027-01-10', quoi: 'Envoyer le logo', sens: 'flore' }] }]);
  const alpha = (await q(`select id, donnees from public.partenaires where slug = 'essai-alpha'`))[0];
  const beta = (await q(`select id, donnees from public.partenaires where slug = 'essai-beta'`))[0];
  await q(`insert into public.budget_lignes (code, bloc, poste, pu_ht, q_objectif, source, donnees) values ('ZE01', 'Recette', 'Partenaire essai', 1234, 1, 'partenaires', '{"partenaire": "essai-alpha"}')`);

  // --- 1. Identifiants stables des échéances ---
  const E = alpha.donnees.echeances;
  const objets = E.filter(e => typeof e === 'object');
  vrai(objets.every(e => typeof e.id === 'string' && e.id.length > 0), 'identifiant : chaque échéance (objet) en reçoit un');
  vrai(new Set(objets.map(e => e.id)).size === objets.length, 'identifiant : tous différents dans la liste');
  vrai(E[4].id === 'ech-fixe' && E[5].id !== 'ech-fixe' && /^ech-[0-9a-f]{10}$/.test(E[5].id), 'identifiant : un id déjà posé est gardé, un doublon est remplacé');
  vrai(E[7] === 'texte libre' && E.length === echAlpha.length, 'identifiant : ordre gardé, élément non objet laissé tel quel');
  vrai(E[3].fait === true && E[1].montant_ht === 1234 && E[0].quoi === 'Émettre la facture', 'identifiant : aucun autre champ touché');
  await q(`update public.partenaires set note = 'Note modifiée' where slug = 'essai-alpha'`);
  await q(`update public.partenaires set donnees = donnees || '{"x": 1}' where slug = 'essai-alpha'`);
  const apres = (await q(`select donnees from public.partenaires where slug = 'essai-alpha'`))[0].donnees;
  vrai(JSON.stringify(apres.echeances.map(e => e.id)) === JSON.stringify(E.map(e => e.id)), 'identifiant : stable après d\'autres modifications');
  await q(`update public.partenaires set donnees = donnees - 'x' where slug = 'essai-alpha'`);
  // Une échéance ajoutée par l'écran (compte connecté, toute la rubrique) reçoit aussi son identifiant
  await comme('admin@test.fr', () => q(`update public.partenaires set donnees = jsonb_set(donnees, '{echeances}', (donnees -> 'echeances') || '[{"date": "2027-04-01", "quoi": "Ajout écran", "sens": "flore"}]') where slug = 'essai-alpha'`));
  const ajout = (await q(`select donnees -> 'echeances' -> -1 e from public.partenaires where slug = 'essai-alpha'`))[0].e;
  vrai(/^ech-[0-9a-f]{10}$/.test(ajout.id) && ajout.quoi === 'Ajout écran', 'identifiant : posé aussi sur une échéance ajoutée par un compte connecté');
  await q(`update public.partenaires set donnees = jsonb_set(donnees, '{echeances}', (donnees -> 'echeances') - -1) where slug = 'essai-alpha'`);

  // Reprise des échéances déjà en base (même requête que la migration), déclencheur coupé le temps de créer une ligne « ancienne »
  await db.exec(`alter table public.partenaires disable trigger partenaires_echeances_ids`);
  await q(`update public.partenaires set donnees = $1 where slug = 'essai-beta'`, [{ echeances: [{ date: '2027-01-10', quoi: 'Envoyer le logo', sens: 'flore' }, { date: '2027-01-11', quoi: 'Logo reçu', sens: 'partenaire', fait: true }] }]);
  await db.exec(`alter table public.partenaires enable trigger partenaires_echeances_ids`);
  vrai((await q(`select donnees from public.partenaires where slug = 'essai-beta'`))[0].donnees.echeances.every(e => !e.id), 'reprise : ligne ancienne sans identifiant (préparation)');
  await q(`update public.partenaires set donnees = donnees
            where jsonb_typeof(donnees -> 'echeances') = 'array'
              and exists (select 1 from jsonb_array_elements(donnees -> 'echeances') as e(x)
                           where jsonb_typeof(e.x) = 'object' and coalesce(btrim(e.x ->> 'id'), '') = '')`);
  const betaE = (await q(`select donnees from public.partenaires where slug = 'essai-beta'`))[0].donnees.echeances;
  vrai(betaE.every(e => /^ech-[0-9a-f]{10}$/.test(e.id)) && betaE[1].fait === true && betaE[0].quoi === 'Envoyer le logo', 'reprise : identifiants posés, contenu et « fait » gardés');

  // --- 2. partenaire_echeance_marquer ---
  const marquer = (email, p, id, fait) => comme(email, () => q(`select public.partenaire_echeance_marquer($1, $2, $3) e`, [p, id, fait]));
  const ligneAlpha = async () => (await q(`select donnees, montant_ht, maj_par from public.partenaires where slug = 'essai-alpha'`))[0];
  const nbJournal = async () => (await q(`select count(*)::int n from public.journal where section = 'partenaires' and action like 'echeance%' and details->>'slug' = 'essai-alpha'`))[0].n;

  let r = (await marquer('admin@test.fr', 'essai-alpha', E[0].id, true))[0].e;
  vrai(r.fait === true && r.fait_par === 'admin@test.fr' && !!r.fait_le && r.id === E[0].id && r.quoi === 'Émettre la facture', 'marquer fait : fait, fait_le, fait_par, échéance renvoyée');
  let la = await ligneAlpha();
  const sansE0 = (d) => JSON.stringify({ ...d, echeances: d.echeances.filter((_, i) => i !== 0) });
  vrai(sansE0(la.donnees) === sansE0(alpha.donnees) && la.donnees.echeances[0].fait === true, 'marquer fait : une seule échéance change, le reste du JSON intact');
  vrai(la.maj_par === 'admin@test.fr', 'marquer fait : auteur de la modification noté sur le partenaire');
  const j1 = await q(`select qui, details from public.journal where section = 'partenaires' and action = 'echeance_faite' and details->>'slug' = 'essai-alpha'`);
  vrai(j1.length === 1 && j1[0].qui === 'admin@test.fr' && j1[0].details.echeance === E[0].id && j1[0].details.quoi === 'Émettre la facture' && j1[0].details.sens === 'flore', 'journal : échéance faite, qui, quelle échéance');
  const jl = (await comme('essai-part-lect@test.fr', () => q(`select count(*) filter (where section = 'partenaires')::int p, count(*)::int t from public.journal`)))[0];
  vrai(jl.p === 0 && jl.t > 0, 'journal : la ligne de l\'échéance est réservée à l\'admin complet (un membre qui lit le journal ne la voit pas)');

  const n1 = await nbJournal();
  r = (await marquer('admin@test.fr', alpha.id, E[0].id, true))[0].e;
  vrai(r.fait === true && (await nbJournal()) === n1, 'déjà faite : rien d\'écrit, rien de noté (appel par id)');

  r = (await marquer('admin@test.fr', 'essai-alpha', E[3].id, false))[0].e;
  la = await ligneAlpha();
  vrai(!('fait' in r) && !('fait_le' in r) && !('fait_par' in r) && !('fait' in la.donnees.echeances[3]) && la.donnees.echeances[3].quoi === 'Facture n° 1 émise', 'à refaire : fait, fait_le et fait_par retirés');
  vrai((await q(`select count(*)::int n from public.journal where section = 'partenaires' and action = 'echeance_a_refaire' and details->>'echeance' = $1`, [E[3].id]))[0].n === 1, 'journal : échéance à refaire');

  let m = await erreur('admin@test.fr', () => q(`select public.partenaire_echeance_marquer('essai-alpha', $1, true)`, [E[1].id]));
  vrai(m && m.includes('BP 2027'), 'encaissement : refusé, le BP fait foi');
  vrai(!('fait' in (await ligneAlpha()).donnees.echeances[1]), 'encaissement : rien n\'est écrit');
  m = await erreur('admin@test.fr', () => q(`select public.partenaire_echeance_marquer('essai-alpha', $1, true)`, [E[6].id]));
  vrai(m && m.includes('à faire par FLORE ou par le partenaire'), 'information du contrat : ne se coche pas');
  m = await erreur('admin@test.fr', () => q(`select public.partenaire_echeance_marquer('essai-alpha', 'ech-inconnue', true)`));
  vrai(m && m.includes('introuvable'), 'échéance inconnue : message clair');
  m = await erreur('admin@test.fr', () => q(`select public.partenaire_echeance_marquer('essai-alpha', $1, null)`, [E[0].id]));
  vrai(m && m.includes('faite ou à refaire'), 'fait vide : refusé');
  m = await erreur('admin@test.fr', () => q(`select public.partenaire_echeance_marquer('inconnu', $1, true)`, [E[0].id]));
  vrai(m && m.includes('Partenaire introuvable'), 'partenaire inconnu : message clair pour qui a toute la rubrique');

  // Droits : écriture sur ce partenaire (toute la rubrique ou cible = slug), jamais par la rubrique Activations
  r = (await marquer('essai-resp-part@test.fr', 'essai-alpha', E[2].id, true))[0].e;
  vrai(r.fait === true && r.fait_par === 'essai-resp-part@test.fr', 'accès ciblé Partenaires : coche une échéance du partenaire');
  m = await erreur('essai-resp-part@test.fr', () => q(`select public.partenaire_echeance_marquer('essai-beta', $1, true)`, [betaE[0].id]));
  vrai(m && m.includes('Accès refusé'), 'accès ciblé Partenaires : rien sur un autre partenaire');
  m = await erreur('essai-resp-part@test.fr', () => q(`select public.partenaire_echeance_marquer('inconnu', $1, true)`, [E[0].id]));
  vrai(m && m.includes('Accès refusé'), 'accès ciblé : un partenaire inconnu ne se distingue pas d\'un refus');
  m = await erreur('essai-part-lect@test.fr', () => q(`select public.partenaire_echeance_marquer('essai-alpha', $1, false)`, [E[2].id]));
  vrai(m && m.includes('Accès refusé'), 'lecture seule : refusé');
  m = await erreur('essai-resp-act@test.fr', () => q(`select public.partenaire_echeance_marquer('essai-alpha', $1, false)`, [E[2].id]));
  vrai(m && m.includes('Accès refusé'), 'responsable d\'activation : les échéances du contrat restent hors de portée');
  vrai((await erreur(null, () => q(`select public.partenaire_echeance_marquer('essai-alpha', $1, true)`, [E[0].id]))) !== null, 'anon : refusé');

  la = await ligneAlpha();
  const bp = (await q(`select pu_ht from public.budget_lignes where code = 'ZE01'`))[0];
  vrai(Number(la.montant_ht) === 1234 && Number(bp.pu_ht) === 1234, 'BP 2027 : ni le montant ni la ligne du BP ne bougent');

  // --- 3. Activation : mise en place et conférences avec un accès ciblé ---
  const doc = (pid, extra) => JSON.stringify({ partenaire: pid, ...extra });
  await q(`insert into public.outils_docs (outil, chemin, doc_id, donnees) values
    ('partenaires', 'mise_en_place', 'essai-m-a1', $1), ('partenaires', 'mise_en_place', 'essai-m-a2', $2),
    ('partenaires', 'conferences', 'essai-c-a1', $3), ('partenaires', 'mise_en_place', 'essai-m-b1', $4),
    ('partenaires', 'conferences', 'essai-c-b1', $5), ('partenaires', 'autre', 'essai-x-a1', $6)`,
    [doc(alpha.id, { libelle: 'Stand', etat: 'a_faire' }), doc(alpha.id, { libelle: 'Logos', etat: 'a_faire' }),
     doc(alpha.id, { titre: 'Causerie', etat: 'a_confirmer' }), doc(beta.id, { libelle: 'Stand B', etat: 'a_faire' }),
     doc(beta.id, { titre: 'Causerie B', etat: 'a_confirmer' }), doc(alpha.id, { x: 1 })]);
  const voit = async (email) => (await comme(email, () => q(`select outil || '/' || chemin || '/' || doc_id d from public.outils_docs order by 1`))).map(x => x.d).join(',');

  const attendu = 'partenaires/conferences/essai-c-a1,partenaires/mise_en_place/essai-m-a1,partenaires/mise_en_place/essai-m-a2';
  vrai(await voit('essai-resp-act@test.fr') === attendu, 'responsable (Activations : alpha) : lit la mise en place et les conférences de son partenaire, rien d\'autre');
  vrai(await voit('essai-resp-lect@test.fr') === attendu, 'responsable en lecture : lit la même chose');
  vrai(await voit('essai-resp-part@test.fr') === attendu, 'accès ciblé Partenaires : lit aussi la mise en place et les conférences de son partenaire');
  vrai(!(await voit('essai-vide-part@test.fr')).includes('partenaires/'), 'membre sans droit partenaire : aucune mise en place');

  // Écriture du responsable : son partenaire seulement, ses deux chemins seulement
  vrai((await erreur('essai-resp-act@test.fr', () => q(`insert into public.outils_docs (outil, chemin, doc_id, donnees) values ('partenaires', 'mise_en_place', 'essai-m-a3', $1)`, [doc(alpha.id, { libelle: 'Kakémonos' })]))) === null, 'responsable : ajoute un élément de mise en place');
  vrai((await erreur('essai-resp-act@test.fr', () => q(`insert into public.outils_docs (outil, chemin, doc_id, donnees) values ('partenaires', 'conferences', 'essai-c-a2', $1)`, [doc(alpha.id, { titre: 'Atelier' })]))) === null, 'responsable : ajoute une conférence');
  vrai((await erreur('essai-resp-act@test.fr', () => q(`insert into public.outils_docs (outil, chemin, doc_id, donnees) values ('partenaires', 'mise_en_place', 'essai-m-b2', $1)`, [doc(beta.id, { libelle: 'x' })]))) !== null, 'responsable : rien chez un autre partenaire');
  vrai((await erreur('essai-resp-act@test.fr', () => q(`insert into public.outils_docs (outil, chemin, doc_id, donnees) values ('partenaires', 'autre', 'essai-x-a2', $1)`, [doc(alpha.id, {})]))) !== null, 'responsable : aucun autre chemin de l\'outil');
  vrai((await erreur('essai-resp-act@test.fr', () => q(`insert into public.outils_docs (outil, chemin, doc_id, donnees) values ('partenaires', '_fichiers', 'essai-f', $1)`, [doc(alpha.id, {})]))) !== null, 'responsable : pas de fichiers protégés');
  vrai((await erreur('essai-resp-act@test.fr', () => q(`insert into public.outils_docs (outil, chemin, doc_id, donnees) values ('partenaires', 'mise_en_place', 'essai-m-z', '{"partenaire": "pas-un-id"}')`))) !== null, 'responsable : identifiant de partenaire illisible refusé (sans erreur de conversion)');

  // Modification par ajout-remplacement (comme l'écran) et tentative de déplacement vers un autre partenaire
  vrai((await erreur('essai-resp-act@test.fr', () => q(`insert into public.outils_docs (outil, chemin, doc_id, donnees) values ('partenaires', 'mise_en_place', 'essai-m-a1', $1)
       on conflict (outil, chemin, doc_id) do update set donnees = excluded.donnees returning version`, [doc(alpha.id, { libelle: 'Stand', etat: 'fait' })]))) === null, 'responsable : modifie par ajout-remplacement (écran)');
  const ma1 = (await q(`select donnees, version, maj_par from public.outils_docs where doc_id = 'essai-m-a1'`))[0];
  vrai(ma1.donnees.etat === 'fait' && ma1.version === 2 && ma1.maj_par === 'essai-resp-act@test.fr', 'responsable : version et auteur notés');
  vrai((await erreur('essai-resp-act@test.fr', () => q(`update public.outils_docs set donnees = $1 where doc_id = 'essai-m-a2'`, [doc(beta.id, { libelle: 'Logos' })]))) !== null, 'responsable : un document ne passe pas chez un autre partenaire');
  vrai((await comme('essai-resp-act@test.fr', () => q(`update public.outils_docs set donnees = donnees || '{"etat": "fait"}' where doc_id in ('essai-m-b1', 'essai-x-a1') returning id`))).length === 0, 'responsable : modification sans effet ailleurs');
  vrai((await comme('essai-resp-act@test.fr', () => q(`delete from public.outils_docs where doc_id in ('essai-m-b1', 'essai-c-b1', 'essai-x-a1') returning id`))).length === 0, 'responsable : suppression sans effet ailleurs');
  vrai((await comme('essai-resp-act@test.fr', () => q(`delete from public.outils_docs where doc_id = 'essai-m-a3' returning id`))).length === 1, 'responsable : supprime un élément de son partenaire');

  // Lecture seule
  vrai((await erreur('essai-resp-lect@test.fr', () => q(`insert into public.outils_docs (outil, chemin, doc_id, donnees) values ('partenaires', 'mise_en_place', 'essai-m-a4', $1)`, [doc(alpha.id, { libelle: 'x' })]))) !== null, 'responsable en lecture : ajout refusé');
  vrai((await comme('essai-resp-lect@test.fr', () => q(`update public.outils_docs set donnees = donnees || '{"etat": "en_cours"}' where doc_id = 'essai-m-a2' returning id`))).length === 0, 'responsable en lecture : modification sans effet');
  vrai((await comme('essai-resp-lect@test.fr', () => q(`delete from public.outils_docs where doc_id = 'essai-m-a2' returning id`))).length === 0, 'responsable en lecture : suppression sans effet');

  // Accès ciblé Partenaires : écrit aussi la mise en place de son partenaire, pas celle d'un autre
  vrai((await comme('essai-resp-part@test.fr', () => q(`update public.outils_docs set donnees = donnees || '{"etat": "en_cours"}' where doc_id = 'essai-m-a2' returning id`))).length === 1, 'accès ciblé Partenaires : modifie la mise en place de son partenaire');
  vrai((await comme('essai-resp-part@test.fr', () => q(`update public.outils_docs set donnees = donnees || '{"etat": "en_cours"}' where doc_id = 'essai-m-b1' returning id`))).length === 0, 'accès ciblé Partenaires : rien chez un autre partenaire');

  // Sans montants ni autres partenaires : le responsable d'activation ne lit aucune table qui en porte
  for (const t of ['partenaires', 'partenaires_docs', 'partenaires_docs_versions', 'livrables', 'budget_lignes', 'association_docs', 'invites', 'outils']) {
    vrai((await comme('essai-resp-act@test.fr', () => q(`select * from public.${t}`))).length === 0, `responsable d'activation : aucune ligne de ${t}`);
  }
  vrai((await comme('essai-resp-act@test.fr', () => q(`select id from public.journal where section in ('partenaires', 'outils_docs', 'budget_lignes')`))).length === 0, 'responsable d\'activation : aucun journal des partenaires');
  m = await erreur('essai-resp-act@test.fr', () => q(`select public.budget_reel()`));
  vrai(m && m.includes('Accès refusé'), 'responsable d\'activation : aucun total du budget');

  // La carte sans montant
  const carte = await comme('essai-resp-act@test.fr', () => q(`select * from public.partenaires_activations()`));
  const COLS = 'annonce_publique,conferences,contact_email,contact_nom,couleur,ecriture,formule,id,nom,palier,slug,statut';
  vrai(carte.length === 1 && carte[0].slug === 'essai-alpha' && carte[0].nom === 'Essai Alpha', 'carte : son partenaire seulement');
  vrai(Object.keys(carte[0]).sort().join() === COLS, 'carte : ni montant, ni règles, ni note, ni échéances, ni données');
  vrai(carte[0].ecriture === true && carte[0].conferences === true && carte[0].contact_nom === 'Contact Alpha', 'carte : droit d\'écriture, conférences prévues, contact');
  const texteCarte = JSON.stringify(carte.map(({ id, ...x }) => x));
  vrai(!texteCarte.includes('1234') && !texteCarte.includes('Règle secrète') && !texteCarte.includes('999') && !texteCarte.includes('Note interne'), 'carte : aucun montant, règle ni note du contrat dans le résultat');
  const carteL = await comme('essai-resp-lect@test.fr', () => q(`select slug, ecriture from public.partenaires_activations()`));
  vrai(carteL.length === 1 && carteL[0].ecriture === false, 'carte : lecture seule signalée');
  vrai((await comme('essai-vide-part@test.fr', () => q(`select * from public.partenaires_activations()`))).length === 0, 'carte : vide sans droit partenaire');
  const carteA = await comme('admin@test.fr', () => q(`select slug, ecriture, conferences from public.partenaires_activations() where slug like 'essai-%' order by slug`));
  vrai(carteA.map(x => x.slug + ':' + x.ecriture + ':' + x.conferences).join() === 'essai-alpha:true:true,essai-beta:true:false', 'carte : l\'admin voit tous les partenaires');
  vrai((await erreur(null, () => q(`select * from public.partenaires_activations()`))) !== null, 'carte : anon refusé');
  const priv = (await q(`select has_function_privilege('authenticated', 'droits.partenaires_echeances_ids()', 'execute') d,
                                has_function_privilege('anon', 'public.partenaire_echeance_marquer(text, text, boolean)', 'execute') m,
                                has_function_privilege('anon', 'public.partenaires_activations()', 'execute') c,
                                has_function_privilege('anon', 'droits.partenaire_activation_permis(text, text)', 'execute') r,
                                has_function_privilege('authenticated', 'public.partenaire_echeance_marquer(text, text, boolean)', 'execute') ma`))[0];
  vrai(!priv.d && !priv.m && !priv.c && !priv.r && priv.ma, 'droits des fonctions : rien pour anon, déclencheur fermé, fonctions ouvertes aux comptes connectés');

  // --- Remise en état ---
  await db.exec(`
    delete from public.outils_docs where outil = 'partenaires' and doc_id like 'essai-%';
    ${outilCree ? `delete from public.outils where id = 'partenaires';` : ''}
    delete from public.budget_lignes where code = 'ZE01';
    delete from public.partenaires where slug in ('essai-alpha', 'essai-beta');
    delete from public.acces where email in (${EMAILS.map(e => `'${e}'`).join(', ')});
    delete from public.membres where email in (${EMAILS.map(e => `'${e}'`).join(', ')});
    delete from public.journal where details->>'slug' in ('essai-alpha', 'essai-beta') or details->>'email' in (${EMAILS.map(e => `'${e}'`).join(', ')})
       or (section = 'outils_docs' and details->>'doc_id' like 'essai-%') or (section = 'budget_lignes' and details->>'code' = 'ZE01')
       or (section = 'outils' and details->>'outil' = 'partenaires' and ${outilCree ? 'true' : 'false'});
  `);
  vrai((await q(`select count(*)::int n from public.partenaires where slug like 'essai-%'`))[0].n === 0, 'remise en état : partenaires, documents et comptes d\'essai retirés');
}
