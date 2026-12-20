// Espace Ainterexpo : plan dessiné pour le site sans prix ni partenaire, enseigne réservée à l'admin, photo jointe
// à une réponse (migration 20261221120000_ainterexpo_plan_questions). Comptes et données fictifs ; base remise en l'état.
export default async function ({ db, q, comme, erreur, vrai, A }) {
  console.log('\nEspace Ainterexpo : plan pour le site, enseigne, photo jointe (20261221120000)');
  const SITE = 'pq-site@test.fr', LIT = 'pq-lit@test.fr', ADM = 'admin@test.fr';
  await db.exec(`
    insert into public.membres (email, nom, fonction) values ('${SITE}', 'Site écriture', 'Exploitation du site'), ('${LIT}', 'Site lecture', 'Exploitation du site');
    insert into public.acces (email, rubrique, niveau) values ('${SITE}', 'ainterexpo', 'ecriture'), ('${LIT}', 'ainterexpo', 'lecture');
    insert into public.questions_site (num, theme, question) values (9101, 'Essai', 'Question d''essai ?'), (9102, 'Essai', 'Autre question ?');
    insert into public.ainterexpo_articles (code, categorie, libelle, unite) values ('pq_moquette', 'sol_lumiere', 'Moquette', 'm2');
  `);
  const plan = (email) => comme(email, () => q(`select public.ainterexpo_plan_cad() r`)).then(r => r[0].r);

  // 1. Sans copie publiée : rien
  vrai((await plan(SITE)) === null, 'plan pour le site : null tant qu\'aucune copie n\'est publiée');

  // Copie publiée (comme l'écran admin), avec des champs qui ne doivent jamais sortir
  const copie = {
    version: 1, source: 'ImplantCAD', rev: '54', source_maj: '2026-12-20T10:00:00Z', fond_maj: '2026-12-01T10:00:00Z',
    site: { w: 171.45, h: 142.55 }, secret: 'note interne', marge: 15,
    fond: [{ d: 'M0 0L10 0', c: '#000', w: 0.06 }], fond_textes: [{ x: 1, y: 2, t: 'HALL A' }],
    objets: [
      { id: 's1', type: 'rect', layer: 'stands', x: 1, y: 2, w: 3, h: 2, num: 'B-P1', label: 'MARQUE SECRETE', sub: 'SECRETE · partenaire', prix: 4000, prixM2: 600, partner: 'Marque Secrète', kw: 4, eau: true, pirate: 'x' },
      { id: 's2', type: 'rect', layer: 'stands', x: 5, y: 2, w: 3, h: 2, num: 'B-01', label: 'Biscuits A', sub: 'module 3 × 2', prix: 99, fill: '#fff' },
      { id: 'n1', type: 'text', layer: 'notes', x: 9, y: 9, text: 'PARVIS PARTENAIRE · vue dégagée', size: 1 },
      { id: 'w1', type: 'line', layer: 'salle', pts: [[0, 0], [10, 0]], thick: 0.2 },
      'pas un objet', 42
    ]
  };
  await comme(ADM, () => q(`insert into public.outils_docs (outil, chemin, doc_id, donnees) values ('implantcad', 'ainterexpo', 'plan', $1)`, [copie]));
  const doc = (await q(`select maj_le from public.outils_docs where outil = 'implantcad' and chemin = 'ainterexpo' and doc_id = 'plan'`))[0];
  vrai(!!doc, 'l\'admin publie la copie pour le site (outil implantcad, chemin ainterexpo)');

  let p = await plan(SITE);
  vrai(p && p.rev === '54' && p.source_maj === copie.source_maj && Array.isArray(p.fond) && p.fond.length === 1 && p.fond_textes.length === 1, 'le site lit la copie : révision, date, fond du plan officiel');
  vrai(p && !!p.maj_le, 'date de publication renvoyée');
  vrai(p && !('secret' in p) && !('marge' in p), 'clés de tête hors liste : jamais renvoyées');
  vrai(p && p.objets.length === 4, 'seuls les objets JSON sortent (texte et nombre ignorés)');
  const s1 = p && p.objets.find(o => o.id === 's1'), s2 = p && p.objets.find(o => o.id === 's2'), n1 = p && p.objets.find(o => o.id === 'n1');
  vrai(s1 && !('prix' in s1) && !('prixM2' in s1) && !('partner' in s1) && !('pirate' in s1), 'stand : ni prix, ni prix au m², ni partenaire, ni champ inconnu');
  vrai(s1 && !('label' in s1) && !('sub' in s1) && s1.num === 'B-P1' && s1.kw === 4 && s1.eau === true, 'stand : libellé et mention retirés, numéro, kW et eau gardés');
  vrai(s2 && !('label' in s2) && s2.sub === 'module 3 × 2' && !('prix' in s2) && s2.fill === '#fff', 'stand : seule la mention « module … » reste');
  vrai(n1 && n1.text === 'PARVIS PARTENAIRE · vue dégagée', 'note du plan gardée telle que l\'écran admin l\'a publiée');
  vrai(JSON.stringify(p).indexOf('SECRET') < 0 && JSON.stringify(p).indexOf('Biscuits') < 0, 'aucun nom de partenaire ni d\'exposant dans ce que lit le site');
  vrai(!!(await plan(LIT)), 'lecture seule de la rubrique : lit aussi le plan');
  vrai((await plan('equipe@test.fr')) === null, 'membre sans la rubrique ainterexpo : null');
  vrai((await plan('planw@test.fr')) === null, 'membre de la rubrique plan seule : null par cette fonction');
  vrai(!!(await erreur(null, () => q(`select public.ainterexpo_plan_cad()`))), 'anon ne peut pas appeler ainterexpo_plan_cad');
  vrai((await comme(SITE, () => q(`select doc_id from public.outils_docs where outil = 'implantcad'`))).length === 0, 'le site ne lit jamais l\'outil implantcad directement (ni le plan maître, ni la copie)');
  vrai(!!(await erreur(SITE, () => q(`insert into public.outils_docs (outil, chemin, doc_id, donnees) values ('implantcad', 'ainterexpo', 'pirate', '{}')`))), 'le site ne publie rien dans implantcad');
  vrai((await comme(SITE, () => db.query(`update public.outils_docs set donnees = '{}' where outil = 'implantcad'`))).affectedRows === 0, 'le site ne modifie pas la copie');

  // 2. Enseigne : admin complet seulement
  await db.query(`insert into public.emplacements (num, hall, type, libelle, statut, exposant_id) values ('PQ-E1', 'B', 'exposant', '3 × 2', 'attribue', $1)`, [A.id]);
  const nom = (await q(`select nom_affiche from public.exposants where id = $1`, [A.id]))[0].nom_affiche;
  const ens = async (email) => (await comme(email, () => q(`select enseigne, libelle, attribue from public.ainterexpo_plan() where num = 'PQ-E1'`)))[0];
  let e = await ens(SITE);
  vrai(e && e.enseigne === null && e.attribue === true && e.libelle === '3 × 2', 'site : emplacement attribué visible, sans le nom de l\'exposant');
  vrai((await ens(LIT)).enseigne === null, 'lecture seule : sans le nom de l\'exposant');
  e = await ens(ADM);
  vrai(e && !!nom && e.enseigne === nom, 'admin complet : enseigne de l\'exposant visible');

  // 3. Photo jointe à une réponse
  const envoi = (email, chemin) => erreur(email, () => q(`insert into storage.objects (bucket_id, name) values ('ainterexpo', $1)`, [chemin]));
  vrai((await envoi(SITE, 'questions/9101/photo.jpg')) === null, 'le site envoie une photo dans le dossier d\'une question');
  vrai((await envoi(SITE, 'articles/pq_moquette/m.jpg')) === null, 'envoi dans le dossier d\'une option : toujours permis');
  vrai(!!(await envoi(SITE, 'questions/99999/x.jpg')), 'question inconnue : envoi refusé');
  vrai(!!(await envoi(SITE, 'questions/abc/x.jpg')), 'dossier de question mal formé : envoi refusé');
  vrai(!!(await envoi(SITE, 'plan/pirate.webp')), 'dossier plan : envoi refusé au site');
  vrai(!!(await envoi(LIT, 'questions/9101/lit.jpg')), 'lecture seule : envoi refusé');
  vrai(!!(await envoi('equipe@test.fr', 'questions/9101/eq.jpg')), 'membre sans la rubrique : envoi refusé');
  vrai(!!(await envoi(null, 'questions/9101/anon.jpg')), 'anon : envoi refusé');
  await q(`insert into storage.objects (bucket_id, name) values ('ainterexpo', 'plan/plan-de-masse-hd.webp'), ('ainterexpo', 'questions/9102/autre.jpg')`);
  vrai((await comme(SITE, () => q(`delete from storage.objects where name = 'plan/plan-de-masse-hd.webp' returning id`))).length === 0, 'le site ne supprime pas l\'image du plan');
  vrai((await comme(SITE, () => q(`delete from storage.objects where name = 'articles/pq_moquette/m.jpg' returning id`))).length === 1, 'le site supprime une photo de ses dossiers');

  const PIECE = `select (public.ainterexpo_question_piece($1, $2)).*`;
  let r = (await comme(SITE, () => q(PIECE, [9101, 'questions/9101/photo.jpg'])))[0];
  vrai(r.piece_path === 'questions/9101/photo.jpg' && r.reponse === null, 'photo jointe à la question, sans valoir réponse');
  const j = await q(`select par, avant, apres from public.ainterexpo_journal where table_nom = 'questions_site' and ligne = '9101' and champ = 'piece_path' order by id desc limit 1`);
  vrai(j.length === 1 && j[0].par === SITE && j[0].apres === 'questions/9101/photo.jpg', 'journal : la photo jointe est notée avec son auteur');
  vrai((await comme(SITE, () => q(`select piece_path from public.questions_site where num = 9101`)))[0].piece_path === 'questions/9101/photo.jpg', 'le site relit le chemin de sa photo');
  let m = await erreur(SITE, () => q(PIECE, [9101, 'questions/9102/autre.jpg']));
  vrai(m && m.includes('Photo introuvable'), 'photo d\'une autre question refusée');
  m = await erreur(SITE, () => q(PIECE, [9101, 'questions/9101/absente.jpg']));
  vrai(m && m.includes('Photo introuvable'), 'photo non envoyée refusée');
  m = await erreur(SITE, () => q(PIECE, [9101, 'questions/9101/../9102/autre.jpg']));
  vrai(m && m.includes('Photo introuvable'), 'chemin avec « .. » refusé');
  m = await erreur(SITE, () => q(PIECE, [99999, 'questions/99999/x.jpg']));
  vrai(m && m.includes('Question introuvable'), 'question inconnue refusée');
  vrai(!!(await erreur(LIT, () => q(PIECE, [9101, null]))), 'lecture seule : aucune photo jointe ni retirée');
  vrai(!!(await erreur('equipe@test.fr', () => q(PIECE, [9101, null]))), 'membre sans la rubrique : refusé');
  vrai(!!(await erreur(null, () => q(`select public.ainterexpo_question_piece(9101, null)`))), 'anon ne peut pas appeler ainterexpo_question_piece');
  vrai((await comme(SITE, () => db.query(`update public.questions_site set piece_path = 'questions/9102/autre.jpg' where num = 9101`))).affectedRows === 0, 'le site n\'écrit pas le chemin directement');
  r = (await comme(SITE, () => q(PIECE, [9101, null])))[0];
  vrai(r.piece_path === null, 'photo retirée (chemin vide)');
  vrai(!!(await erreur(ADM, () => q(`update public.questions_site set piece_path = $1 where num = 9101`, ['x'.repeat(301)]))), 'chemin de plus de 300 caractères refusé');

  // Remise en l'état
  await db.exec(`
    delete from storage.objects where bucket_id = 'ainterexpo' and (name like 'questions/910%' or name like 'articles/pq_%' or name = 'plan/plan-de-masse-hd.webp');
    delete from public.outils_docs where outil = 'implantcad' and chemin = 'ainterexpo';
    delete from public.emplacements where num = 'PQ-E1';
    delete from public.questions_site where num in (9101, 9102);
    delete from public.ainterexpo_articles where code = 'pq_moquette';
    delete from public.acces where email in ('${SITE}', '${LIT}');
    delete from public.membres where email in ('${SITE}', '${LIT}');
  `);
}
