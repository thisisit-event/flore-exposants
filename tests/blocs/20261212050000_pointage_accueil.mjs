// Pointage du jour J : fonctions atomiques, rejeu sans doublon, droit « accueil » (migration 20261212050000)
// Comptes fictifs (@test.fr) créés ici et retirés à la fin, avec tout ce qu'ils ont écrit.
export default async function ({ db, q, comme, erreur, vrai }) {
  console.log('\nPointage du jour J : fonctions atomiques et droit « accueil » (20261212050000)');

  const ACC = 'accueil@test.fr', ACC_LIT = 'accueil-lit@test.fr', INV = 'pointage-inv@test.fr', INV_LIT = 'pointage-lit@test.fr';
  const COMPTES = [ACC, ACC_LIT, INV, INV_LIT];
  const j0 = (await q(`select coalesce(max(id), 0)::bigint m from public.journal`))[0].m;

  await db.exec(`
    insert into public.membres (email, nom, fonction) values
      ('${ACC}', 'Accueil', 'Accueil du jour J'), ('${ACC_LIT}', 'Accueil lecture', null),
      ('${INV}', 'Invitations', null), ('${INV_LIT}', 'Invitations lecture', null);
    insert into public.acces (email, rubrique, cible, niveau) values
      ('${ACC}', 'invitations', 'accueil', 'ecriture'), ('${ACC_LIT}', 'invitations', ' Accueil ', 'lecture'),
      ('${INV}', 'invitations', null, 'ecriture'), ('${INV_LIT}', 'invitations', null, 'lecture');
    insert into public.partenaires (slug, nom, palier, montant_ht, statut) values ('essai-pointage', 'Partenaire pointage', 'officiel', 4000, 'signe');
  `);
  const part = (await q(`select id from public.partenaires where slug = 'essai-pointage'`))[0].id;
  const inv = async (nom, type, places, extra = {}) => (await q(
    `insert into public.invites (nom, type, places, partenaire_id, note, arrives, arrivees) values ($1, $2, $3, $4, $5, $6, $7) returning id`,
    [nom, type, places, extra.partenaire_id || null, extra.note || null, extra.arrives || 0, JSON.stringify(extra.arrivees || [])]))[0].id;
  const G = await inv('Groupe Pointage', 'grand_public', 3, { note: 'Note interne secrète' });
  const P = await inv('Contact Pointage', 'partenaire', 2, { partenaire_id: part });
  const Z = await inv('Zéro place Pointage', 'media', 0);
  const L = await inv('Ancien Pointage', 'grand_public', 4, { arrives: 2 });                 // ancienne écriture directe, sans historique
  const C = await inv('Classe Pointage', 'grand_public', 40);
  const M = (await q(`insert into public.accreditations (type, nom, structure, role, note) values ('equipe', 'Technicien Pointage', 'Société exemple', 'Son', 'Note interne secrète') returning id`))[0].id;
  const R = (await q(`insert into public.accreditations (type, nom) values ('equipe', 'Retiré Pointage') returning id`))[0].id;
  await q(`update public.accreditations set retiree_le = now() where id = $1`, [R]);

  const id = () => crypto.randomUUID();
  const pointer = (email, i, n, p, le = null) => comme(email, () => q(`select public.invitation_pointer($1, $2, $3, $4) r`, [i, n, p, le])).then(r => r[0].r);
  const annuler = (email, i, p, a = null) => comme(email, () => q(`select public.invitation_annuler_derniere($1, $2, $3) r`, [i, p, a])).then(r => r[0].r);
  const accPointer = (email, i, arrive, p, le = null) => comme(email, () => q(`select public.accreditation_pointer($1, $2, $3, $4) r`, [i, arrive, p, le])).then(r => r[0].r);
  const lire = (email) => comme(email, () => q(`select public.accueil_lire() r`)).then(r => r[0].r);
  const ligne = async (i) => (await q(`select * from public.invites where id = $1`, [i]))[0];
  const somme = (h) => h.reduce((s, e) => s + e.n, 0);

  // ---------------------------------------------------------------- Le droit « accueil »
  vrai((await q(`select cible from public.acces where email = $1`, [ACC_LIT]))[0].cible === 'accueil', 'droit accueil : cible « Accueil » ramenée à « accueil »');
  let m = null; try { await q(`insert into public.acces (email, rubrique, cible, niveau) values ($1, 'invitations', 'vip', 'lecture')`, [ACC]); } catch (e) { m = e.message; }
  vrai(m !== null, 'rubrique invitations : seule la cible « accueil » est admise (« vip » refusée)');
  m = null; try { await q(`insert into public.acces (email, rubrique, cible, niveau) values ($1, 'partenaires', 'essai-pointage', 'lecture')`, [ACC_LIT]); } catch (e) { m = e.message; }
  vrai(m === null, 'les cibles des autres rubriques ne changent pas');
  await q(`delete from public.acces where email = $1 and rubrique = 'partenaires'`, [ACC_LIT]);

  const mes = await comme(ACC, () => q(`select rubrique, cible, niveau from public.mes_acces()`));
  vrai(mes.length === 1 && mes[0].rubrique === 'invitations' && mes[0].cible === 'accueil' && mes[0].niveau === 'ecriture', 'mes_acces : invitations, cible accueil, écriture (point d\'entrée de l\'écran)');
  const pe = (await comme(ACC, () => q(`select public.peut('invitations', 'lecture') l, public.peut('invitations', 'ecriture') e, public.peut('invitations', 'ecriture', 'accueil') a`)))[0];
  vrai(pe.l === false && pe.e === false && pe.a === true, 'droit accueil : ni lecture ni écriture de la rubrique entière, seulement « accueil »');

  // Cloisonnement : aucune table ni vue lisible, sauf pointages
  const objets = (await q(`select table_name t from information_schema.tables where table_schema = 'public' and table_name <> 'pointages' order by 1`)).map(r => r.t);
  const fuites = [];
  for (const t of objets) {
    let n = 0; try { n = (await comme(ACC, () => q(`select count(*)::int n from public."${t}"`)))[0].n; } catch (e) { n = 0; }
    if (n > 0) fuites.push(t);
  }
  vrai(fuites.length === 0, 'accueil : aucune autre table lue en direct (' + objets.length + ' contrôlées)' + (fuites.length ? ' : FUITE ' + fuites.join(', ') : ''));

  // Rien d'autre que le pointage : ni ajout, ni suppression, ni renommage, ni zones, ni règles
  vrai(!!(await erreur(ACC, () => q(`insert into public.invites (nom, type) values ('Intrus', 'grand_public')`))), 'accueil : aucun ajout d\'invitation');
  vrai((await comme(ACC, () => q(`update public.invites set nom = 'Renommé' where id = $1 returning id`, [G]))).length === 0, 'accueil : aucun renommage');
  vrai((await comme(ACC, () => q(`update public.invites set arrives = 3 where id = $1 returning id`, [G]))).length === 0, 'accueil : aucun pointage par écriture directe');
  vrai((await comme(ACC, () => q(`delete from public.invites where id = $1 returning id`, [G]))).length === 0, 'accueil : aucune suppression d\'invitation');
  vrai((await comme(ACC, () => q(`update public.accreditations set zones = '{public,scene}' where id = $1 returning id`, [M]))).length === 0, 'accueil : aucune zone changée');
  vrai((await comme(ACC, () => q(`delete from public.accreditations where id = $1 returning id`, [M]))).length === 0, 'accueil : aucune accréditation supprimée');
  vrai(!!(await erreur(ACC, () => q(`insert into public.accreditations (type, nom) values ('artiste', 'Intrus')`))), 'accueil : aucune accréditation ajoutée');
  vrai((await comme(ACC, () => q(`update public.accreditations_regles set zones = '{public,scene}' where cle = 'type:equipe' returning cle`))).length === 0, 'accueil : zones par défaut intouchables');
  vrai(!!(await erreur(ACC, () => q(`insert into public.accreditations_regles (cle, zones) values ('type:intrus', '{public}')`))), 'accueil : aucune règle ajoutée');
  vrai((await comme(ACC, () => q(`update public.zones set libelle = 'Zone piratée' returning code`))).length === 0, 'accueil : zones du plan intouchables');
  vrai(!!(await erreur(ACC, () => q(`select public.accreditations_synchroniser()`))), 'accueil : mise à jour des accréditations refusée');
  vrai((await comme(ACC, () => q(`select * from public.invitations_partenaires()`))).length === 0, 'accueil : ni quotas ni liste des partenaires');

  // ---------------------------------------------------------------- accueil_lire
  let LU = await lire(ACC);
  const CLES = ['arrivees', 'arrives', 'categorie', 'genre', 'id', 'nom', 'places', 'present_le', 'role', 'seq', 'structure', 'zones'];
  const nInv = (await q(`select count(*)::int n from public.invites`))[0].n;
  const nAcc = (await q(`select count(*)::int n from public.accreditations where retiree_le is null`))[0].n;
  vrai(LU.ecriture === true && LU.personnes.length === nInv + nAcc, 'accueil_lire : toute la liste (invitations et accréditations en cours) en un appel, écriture permise');
  vrai(LU.personnes.every(x => JSON.stringify(Object.keys(x).sort()) === JSON.stringify(CLES)), 'accueil_lire : nom, catégorie, structure, rôle, places, arrivées, zones seulement');
  const txt = JSON.stringify(LU);
  vrai(!txt.includes('Note interne') && !txt.includes('@test.fr') && !txt.includes('4000') && !txt.includes('geometrie'), 'accueil_lire : ni note, ni e-mail, ni montant, ni tracé des zones');
  const nZones = (await q(`select count(*)::int n from public.zones`))[0].n;
  vrai(LU.zones.length === nZones && LU.zones.every(z => JSON.stringify(Object.keys(z).sort()) === '["code","couleur","libelle"]'), 'accueil_lire : zones du plan (code, libellé, couleur) pour le bracelet');
  const lg = (lu, i) => lu.personnes.find(x => x.id === i);
  vrai(lg(LU, P).structure === 'Partenaire pointage' && lg(LU, P).categorie === 'partenaire', 'accueil_lire : invitation partenaire, structure = nom du partenaire');
  vrai(lg(LU, G).zones.join() === 'public' && lg(LU, G).genre === 'invitation' && lg(LU, G).places === 3 && lg(LU, G).arrives === 0 && lg(LU, G).seq === 0, 'accueil_lire : une invitation donne la zone Public, 0 arrivée sur 3');
  vrai(lg(LU, M).genre === 'accreditation' && lg(LU, M).places === 1 && lg(LU, M).role === 'Son' && lg(LU, M).zones.join() === 'public', 'accueil_lire : accréditation, une place, ses zones');
  vrai(!lg(LU, R), 'accueil_lire : accréditation retirée absente');
  vrai(somme(lg(LU, L).arrivees) === 2 && lg(LU, L).arrives === 2, 'accueil_lire : ancien pointage sans historique, historique remis d\'aplomb (somme = arrivées)');
  vrai((await lire(ACC_LIT)).ecriture === false && (await lire(INV_LIT)).ecriture === false && (await lire(INV)).ecriture === true, 'accueil_lire : écriture vraie seulement pour qui peut pointer');
  vrai((await erreur('vide@test.fr', () => q(`select public.accueil_lire()`))).includes('Accès refusé'), 'accueil_lire : refusé sans accès');
  vrai(!!(await erreur('a@test.fr', () => q(`select public.accueil_lire()`))), 'accueil_lire : refusé à un exposant');
  vrai(!!(await erreur(null, () => q(`select public.accueil_lire()`))), 'accueil_lire : refusé à anon');

  // ---------------------------------------------------------------- invitation_pointer
  const P1 = id(), P2 = id(), P3 = id();
  m = await erreur(ACC, () => pointer(ACC, G, 4, id()));
  vrai(m && m.includes('compte seulement 3 places') && (await ligne(G)).arrives === 0, 'plus de personnes que de places : refus « compte seulement 3 places », rien n\'est compté');
  let r = await pointer(ACC, G, 1, P1);
  vrai(r.pointage === P1 && r.rejeu === false && r.deja === false && r.action === 'arrivee' && r.nombre === 1 && r.ligne.arrives === 1 && r.ligne.seq === r.seq && r.seq > 0,
    'invitation_pointer : 1 arrivée, réponse avec la ligne à jour');
  r = await pointer(INV, G, 1, P2);
  vrai(r.ligne.arrives === 2 && (await ligne(G)).arrives === 2, 'deux tablettes sur la même invitation : les deux arrivées comptent (incrément dans la base)');
  const verrou = await q(`select proname, prosrc ~* 'where id = p_id for update' v, prosecdef d, array_to_string(proconfig, ',') c from pg_proc
                           where proname in ('invitation_pointer', 'invitation_annuler_derniere', 'accreditation_pointer', 'accueil_lire') and pronamespace = 'public'::regnamespace`);
  vrai(verrou.length === 4 && verrou.every(f => f.d && f.c.includes('search_path=""')) && verrou.filter(f => f.proname !== 'accueil_lire').every(f => f.v),
    'fonctions security definer, search_path vide ; chaque pointage verrouille sa ligne avant de compter (pas d\'écrasement entre tablettes)');
  r = await pointer(ACC, G, 1, P1);
  vrai(r.rejeu === true && r.pointage === P1 && r.ligne.arrives === 2 && (await ligne(G)).arrives === 2, 'rejeu après coupure (même identifiant) : ignoré, rien ne change');
  m = await erreur(ACC, () => pointer(ACC, G, 2, id()));
  vrai(m && m.includes('Il reste 1 place') && m.includes('2 sur 3'), 'au-delà des places : refus « Il reste 1 place … (2 sur 3 déjà arrivées) »');
  r = await pointer(ACC, G, 1, P3);
  vrai(r.ligne.arrives === 3, 'dernière place pointée (3 sur 3)');
  m = await erreur(ACC, () => pointer(ACC, G, 1, id()));
  vrai(m && m.includes('déjà pointées (3 sur 3)'), 'invitation complète : refus « déjà pointées (3 sur 3) »');
  let g = await ligne(G);
  vrai(g.arrivees.length === 3 && g.arrivees.map(e => e.p).join() === [P1, P2, P3].join() && somme(g.arrivees) === 3 && g.maj_par === ACC,
    'historique dans la base : une entrée par geste (n, heure, identifiant), auteur de la ligne');
  const lesLe = await q(`select id, le from public.pointages where invite_id = $1 order by seq`, [G]);
  vrai(new Date(g.present_le).getTime() === new Date(lesLe[0].le).getTime(), 'première arrivée datée (present_le)');
  vrai((await erreur(ACC, () => pointer(ACC, G, 0, id()))).includes('entre 1 et 500'), 'nombre 0 refusé');
  vrai((await erreur(ACC, () => pointer(ACC, P, 1, null))).includes('Identifiant de pointage manquant'), 'identifiant de pointage obligatoire');
  vrai((await erreur(ACC, () => pointer(ACC, P, 1, P1))).includes('déjà servi'), 'identifiant déjà pris par une autre fiche : refusé');
  vrai((await erreur(ACC, () => pointer(ACC, id(), 1, id()))).includes('introuvable'), 'invitation inconnue : introuvable');
  vrai((await erreur(ACC, () => pointer(ACC, Z, 1, id()))).includes('aucune place'), 'invitation sans place : refus clair');
  r = await pointer(ACC, P, 2, id());
  vrai(r.ligne.arrives === 2 && (await comme(INV, () => q(`select arrives from public.invitations_partenaires() where slug = 'essai-pointage'`)))[0].arrives === 2, 'invitation partenaire : arrivées comptées pour le partenaire');

  // Heure du geste : celle de la tablette, jamais dans le futur
  const avant = new Date(Date.now() - 10 * 60000).toISOString();
  const PL = id();
  r = await pointer(ACC, L, 1, PL, avant);
  vrai((await q(`select le = $2::timestamptz ok from public.pointages where id = $1`, [PL, avant]))[0].ok === true, 'geste mis en attente : l\'heure de la tablette est gardée');
  const l = await ligne(L);
  vrai(l.arrives === 3 && somme(l.arrivees) === 3 && l.arrivees.length === 2 && l.arrivees[1].p === PL, 'ancien pointage sans historique : l\'historique repart juste (2 puis 1)');
  const PF = id(), PV = id();
  await pointer(ACC, C, 1, PF, new Date(Date.now() + 86400000).toISOString());
  await pointer(ACC, C, 1, PV, new Date(Date.now() - 3 * 86400000).toISOString());
  vrai((await q(`select bool_and(le <= now() and le > now() - interval '1 minute') ok from public.pointages where id in ($1, $2)`, [PF, PV]))[0].ok === true, 'heure dans le futur ou trop ancienne : ramenée à maintenant');

  // ---------------------------------------------------------------- invitation_annuler_derniere
  const A1 = id();
  r = await annuler(ACC, G, A1);
  g = await ligne(G);
  vrai(r.action === 'annulation' && r.nombre === 1 && r.ligne.arrives === 2 && g.arrives === 2 && g.arrivees.map(e => e.p).join() === [P1, P2].join(), 'annuler la dernière arrivée : 3 → 2, l\'entrée retirée de l\'historique');
  vrai((await q(`select annule from public.pointages where id = $1`, [A1]))[0].annule === P3, 'annulation : l\'arrivée annulée est notée');
  r = await annuler(ACC, G, A1);
  vrai(r.rejeu === true && (await ligne(G)).arrives === 2, 'annulation renvoyée deux fois : une seule annulation');
  r = await annuler(INV, G, id(), P1);
  g = await ligne(G);
  vrai(r.nombre === 1 && g.arrives === 1 && g.arrivees.map(e => e.p).join() === P2 && new Date(g.present_le).getTime() === new Date(lesLe[1].le).getTime(),
    'annuler une arrivée précise (la sienne) : les autres restent, première arrivée recalculée');
  r = await annuler(ACC, G, id(), P1);
  vrai(r.deja === true && r.nombre === 0 && (await ligne(G)).arrives === 1, 'arrivée déjà annulée par une autre tablette : rien ne change (« deja »)');
  vrai((await erreur(ACC, () => annuler(ACC, G, id(), id()))).includes('plus dans l\'historique'), 'arrivée inconnue : refus clair');
  await annuler(ACC, G, id());
  g = await ligne(G);
  vrai(g.arrives === 0 && g.present_le === null && g.arrivees.length === 0, 'plus aucune arrivée : heure et historique vidés');
  vrai((await erreur(ACC, () => annuler(ACC, G, id()))).includes('Aucune arrivée à annuler'), 'rien à annuler : refus clair');
  vrai((await erreur(ACC, () => annuler(ACC, G, P2))).includes('déjà servi'), 'identifiant d\'une arrivée réutilisé pour annuler : refusé');

  // Historique borné à 30 entrées, la somme reste juste
  let der = null;
  for (let k = 0; k < 33; k++) { der = id(); await pointer(k % 2 ? INV : ACC, C, 1, der); }
  let c = await ligne(C);
  vrai(c.arrives === 35 && c.arrivees.length === 30 && somme(c.arrivees) === 35 && c.arrivees[29].p === der, '35 arrivées une par une sur deux tablettes : 35 comptées, historique de 30 entrées (les plus anciennes réunies)');
  const AC = id();
  await annuler(ACC, C, AC);
  c = await ligne(C);
  vrai(c.arrives === 34 && somme(c.arrivees) === 34 && (await q(`select annule from public.pointages where id = $1`, [AC]))[0].annule === der, 'annuler après regroupement : la dernière arrivée part');
  const seqs = (await q(`select seq from public.pointages where invite_id = $1 order by enregistre_le, seq`, [C])).map(x => Number(x.seq));
  vrai(seqs.every((s, k) => k === 0 || s > seqs[k - 1]) && lg(await lire(ACC), C).seq === Math.max(...seqs), 'seq croissant par fiche ; accueil_lire donne le dernier seq de chaque fiche');

  // ---------------------------------------------------------------- accreditation_pointer
  const C1 = id(), C2 = id(), C3 = id();
  r = await accPointer(ACC, M, true, C1);
  let a = (await q(`select arrive_le, arrive_par from public.accreditations where id = $1`, [M]))[0];
  vrai(r.ligne.arrives === 1 && a.arrive_le !== null && a.arrive_par === ACC, 'accreditation_pointer : arrivée, heure et auteur');
  vrai((await accPointer(ACC, M, true, C1)).rejeu === true, 'accréditation : rejeu ignoré');
  r = await accPointer(INV, M, true, C2);
  vrai(r.deja === true && r.nombre === 0 && r.rejeu === false && String((await q(`select arrive_le from public.accreditations where id = $1`, [M]))[0].arrive_le) === String(a.arrive_le),
    'accréditation déjà pointée par une autre tablette : rien ne change (« deja »)');
  vrai((await accPointer(INV, M, true, C2)).rejeu === true, '… et ce geste renvoyé reste sans effet');
  vrai((await erreur(ACC, () => accPointer(ACC, M, false, C1))).includes('déjà servi'), 'identifiant d\'arrivée réutilisé pour annuler : refusé');
  r = await accPointer(ACC, M, false, C3);
  vrai(r.ligne.arrives === 0 && (await q(`select arrive_le from public.accreditations where id = $1`, [M]))[0].arrive_le === null
    && (await q(`select annule from public.pointages where id = $1`, [C3]))[0].annule === C1, 'accréditation : arrivée annulée, l\'arrivée d\'origine notée');
  vrai((await accPointer(ACC, M, false, id())).deja === true, 'annulation déjà faite : « deja »');
  vrai((await erreur(ACC, () => accPointer(ACC, R, true, id()))).includes('plus accréditée'), 'accréditation retirée : refus clair');
  vrai((await erreur(ACC, () => accPointer(ACC, M, null, id()))).includes('annulation'), 'arrivée ni vraie ni fausse : refusée');
  vrai((await erreur(ACC, () => accPointer(ACC, id(), true, id()))).includes('introuvable'), 'accréditation inconnue : introuvable');

  // ---------------------------------------------------------------- Qui peut pointer
  for (const [email, qui] of [[ACC_LIT, 'accueil en lecture'], [INV_LIT, 'invitations en lecture'], ['vide@test.fr', 'sans accès'], ['a@test.fr', 'un exposant']]) {
    const e1 = await erreur(email, () => pointer(email, P, 1, id()));
    const e2 = await erreur(email, () => annuler(email, P, id()));
    const e3 = await erreur(email, () => accPointer(email, M, true, id()));
    vrai([e1, e2, e3].every(e => e && e.includes('Accès refusé')), `${qui} : aucun pointage (« Accès refusé »)`);
  }
  r = await comme('admin@test.fr', () => q(`select public.accreditation_pointer($1, true, $2) r`, [M, id()])).then(x => x[0].r);
  vrai(r.ligne.arrives === 1, 'admin complet : pointe aussi');
  for (const f of ['public.accueil_lire()', 'public.invitation_pointer(uuid, integer, uuid, timestamptz)', 'public.invitation_annuler_derniere(uuid, uuid, uuid)', 'public.accreditation_pointer(uuid, boolean, uuid, timestamptz)'])
    vrai((await q(`select has_function_privilege('anon', '${f}', 'execute') p`))[0].p === false, `anon n'exécute pas ${f}`);
  for (const f of ['droits.accueil_lignes(uuid)', 'droits.pointage_resultat(uuid, boolean)', 'droits.pointage_recu(uuid, uuid, uuid, text)', 'droits.accueil_ecrire()', 'droits.invites_historique(integer, timestamptz, jsonb)'])
    vrai((await q(`select has_function_privilege('authenticated', '${f}', 'execute') p`))[0].p === false, `compte connecté : ${f} (interne) non appelable`);
  vrai(!!(await erreur(ACC, () => q(`select * from droits.accueil_lignes()`))), 'accueil : la lecture interne sans contrôle reste fermée');

  // ---------------------------------------------------------------- pointages (temps réel)
  const nPt = (await q(`select count(*)::int n from public.pointages`))[0].n;
  vrai((await comme(ACC, () => q(`select count(*)::int n from public.pointages`)))[0].n === nPt && nPt > 0, 'accueil : lit les pointages (diffusés en direct aux tablettes)');
  vrai((await comme(INV_LIT, () => q(`select count(*)::int n from public.pointages`)))[0].n === nPt, 'invitations en lecture : lit les pointages');
  vrai((await comme('vide@test.fr', () => q(`select count(*)::int n from public.pointages`)))[0].n === 0 && (await comme('a@test.fr', () => q(`select count(*)::int n from public.pointages`)))[0].n === 0, 'sans accès ou exposant : aucun pointage lu');
  const cols = (await q(`select column_name c from information_schema.columns where table_schema = 'public' and table_name = 'pointages' order by ordinal_position`)).map(x => x.c);
  vrai(cols.join() === 'id,seq,invite_id,accreditation_id,genre,action,nombre,annule,arrives_apres,places,le,enregistre_le', 'pointages : aucune colonne d\'e-mail ni de note');
  vrai(!!(await erreur(ACC, () => q(`insert into public.pointages (id, invite_id, action, nombre, arrives_apres, places, le) values ($1, $2, 'arrivee', 1, 1, 3, now())`, [id(), G]))), 'pointages : aucune écriture directe (accueil)');
  vrai(!!(await erreur(INV, () => q(`update public.pointages set nombre = 9`))) && !!(await erreur(INV, () => q(`delete from public.pointages`))), 'pointages : ni modifiés ni effacés en direct (invitations en écriture)');
  vrai((await q(`select has_table_privilege('anon', 'public.pointages', 'select') s`))[0].s === false && !!(await erreur(null, () => q(`select * from public.pointages`))), 'anon : aucun droit sur pointages');
  vrai((await q(`select count(*)::int n from pg_policies where tablename = 'pointages' and not (roles = '{authenticated}')`))[0].n === 0, 'pointages : règles réservées aux comptes connectés');
  vrai((await q(`select count(*)::int n from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'pointages'`))[0].n === 1, 'temps réel : pointages publié');

  // ---------------------------------------------------------------- Journal, compatibilité, suppression
  const jr = await comme('admin@test.fr', () => q(`select section, qui, details from public.journal where id > $1 and qui = $2 and section in ('invites', 'accreditations')`, [j0, ACC]));
  vrai(jr.some(j => j.section === 'invites' && j.details.arrives !== undefined) && jr.some(j => j.section === 'accreditations' && j.details.arrive_le !== undefined), 'journal (admin complet) : qui a pointé, quand');
  vrai((await comme(INV, () => q(`update public.invites set arrives = 0 where id = $1 returning id`, [L]))).length === 1, 'écran actuel : l\'écriture directe reste possible pour Invitations en écriture (transition)');
  vrai((await comme(INV, () => q(`delete from public.invites where id = $1 returning id`, [G]))).length === 1
    && (await q(`select count(*)::int n from public.pointages where invite_id = $1`, [G]))[0].n === 0, 'invitation supprimée : ses pointages partent avec elle');
  vrai((await erreur(ACC, () => pointer(ACC, G, 1, P1))).includes('introuvable'), 'rejeu sur une invitation supprimée : introuvable');

  // ---------------------------------------------------------------- Remise en état
  await db.exec(`
    delete from public.invites where nom like '% Pointage';
    delete from public.accreditations where source = 'manuel' and nom like '% Pointage';
    delete from public.partenaires where slug = 'essai-pointage';
    delete from public.membres where email in (${COMPTES.map(e => `'${e}'`).join(', ')});
  `);
  await q(`delete from public.journal where id > $1`, [j0]);
  vrai((await q(`select (select count(*) from public.pointages) + (select count(*) from public.invites where nom like '% Pointage') + (select count(*) from public.acces where email = any ($1)) n`, [COMPTES]))[0].n == 0,
    'remise en état : pointages, fiches et comptes d\'essai retirés');
}
