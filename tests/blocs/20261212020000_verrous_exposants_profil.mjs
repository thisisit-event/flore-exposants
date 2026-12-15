// Tests de la migration 20261212020000_verrous_exposants_profil : feu vert d'ouverture des espaces exposants
// (fiche de test marquée par l'admin complet seulement, aucun contournement par le slug ni par les adresses),
// mise en ligne de la fiche publique seulement quand elle est prête, mon_profil(), table admins réservée à l'admin complet.
// Comptes et structures fictifs (@test.fr) ; la base est remise dans l'état trouvé (réglage, structures, journal).
export default async function ({ db, q, comme, erreur, vrai, fs }) {
  console.log('\nVerrous exposants et profil (migration 20261212020000_verrous_exposants_profil)');
  // Messages neutres depuis 20261215060000 (plus de prénom dans l'erreur)
  const FEU = 'Les espaces exposants ne sont pas encore ouverts. Un administrateur complet les ouvre dans Demandes d\'accès.';
  const FEU_ADRESSE = 'Les espaces exposants ne sont pas encore ouverts. Sur une fiche de test, seul l\'admin complet ajoute une adresse de connexion (une adresse fictive ou @flore-festival.fr reste possible).';
  const MARQUE = 'Seul l\'admin complet marque ou démarque une fiche de test.';
  // Depuis 20261215240000 : adresses de connexion et ouverture changées en direct par l'administrateur complet seulement
  const VERROU = 'Seul l\'administrateur complet change les adresses de connexion ou ouvre et ferme l\'espace d\'un exposant.';
  const reglageAvant = (await q(`select ouverture_exposants o from public.parametres where id`))[0].o;
  const journalAvant = Number((await q(`select coalesce(max(id), 0) n from public.journal`))[0].n);
  const slugs = ['verrou-v', 'test-verrou-v', 'test-verrou', 'verrou-renomme', 'verrou-cree', 'test-co-ab12c', 'verrou-cle', 'test-expo', 'pub-p', 'pub-sans-nom'];
  const ferme = (v) => q(`update public.parametres set ouverture_exposants = ${v ? 'true' : 'false'} where id`);
  // Erreur complète (message et détail) d'un appel fait sous un compte
  async function echec(email, sql, params) {
    try { await comme(email, () => q(sql, params)); return null; } catch (e) { return { message: e.message, detail: e.detail }; }
  }
  const ligne = async (slug) => (await q(`select acces_ouvert o, fiche_test t, emails_acces e from public.exposants where slug = $1`, [slug]))[0];
  const ouvert = async (slug) => (await ligne(slug)).o;
  const hook = async (email) => JSON.stringify((await q(`select public.hook_avant_creation_compte($1) r`, [{ user: { email } }]))[0].r) === '{}';

  try {
    // ------------------------------------------------------------------ 1. Feu vert d'ouverture
    const col = (await q(`select column_default d, is_nullable n from information_schema.columns
                          where table_schema = 'public' and table_name = 'parametres' and column_name = 'ouverture_exposants'`))[0];
    vrai(col && col.d === 'false' && col.n === 'NO', 'parametres.ouverture_exposants : booléen, faux par défaut');
    const colT = (await q(`select column_default d, is_nullable n from information_schema.columns
                           where table_schema = 'public' and table_name = 'exposants' and column_name = 'fiche_test'`))[0];
    vrai(colT && colT.d === 'false' && colT.n === 'NO', 'exposants.fiche_test : booléen, faux par défaut');
    // Reprise de la production : la migration marque test-expo (ouverte) comme fiche de test, sans la fermer
    // Le dossier de migrations passé à base.mjs (process.argv[2]), comme pour la construction de la base
    const dossier = process.argv[2] || new URL('../../supabase/migrations/', import.meta.url).pathname;
    const mig = fs.readFileSync(dossier.replace(/\/?$/, '/') + '20261212020000_verrous_exposants_profil.sql', 'utf8');
    const reprise = (mig.match(/update public\.exposants set fiche_test = true where slug = 'test-expo'[^;]*;/) || [])[0];
    await ferme(true);
    await q(`insert into public.exposants (slug, emails_acces, nom_affiche, acces_ouvert) values ('test-expo', array['te@test.fr'], 'Stand essai', true)`);
    await ferme(false);
    if (reprise) await q(reprise);
    const te = await ligne('test-expo');
    vrai(!!reprise && te.t === true && te.o === true && (await hook('te@test.fr')), 'reprise : test-expo marquée fiche de test, accès ouvert gardé');
    vrai((await q(`select prive.email_fictif_ou_flore(x) f from unnest(array['a@exemple.invalid', 'a@b.test', 'a@flore-festival.fr', 'A@Exemple.Invalid ',
                     'a@test.fr', 'a@flore-festival.fr.exemple.com', 'a@flore-festival.fr@exemple.com', 'a@invalid.fr', null]) x`)).map(r => r.f).join() === 'true,true,true,true,false,false,false,false,false',
      'adresses fictives (.invalid, .test, .example, .localhost) et @flore-festival.fr reconnues, rien d\'autre');
    await ferme(false);
    await q(`insert into public.exposants (slug, emails_acces, nom_affiche, espace) values ('verrou-v', array['v@test.fr'], 'Stand Verrou', 'boutique')`);
    vrai((await ouvert('verrou-v')) === false, 'feu vert absent : une structure créée reste fermée');

    let m = await erreur('equipe@test.fr', () => q(`update public.exposants set acces_ouvert = true where slug = 'verrou-v'`));
    vrai(m === FEU, 'feu vert absent : le comité en écriture ne peut pas ouvrir un accès (message clair)');
    m = await erreur('admin@test.fr', () => q(`update public.exposants set acces_ouvert = true where slug = 'verrou-v'`));
    vrai(m === FEU, 'feu vert absent : l\'admin complet non plus (il donne d\'abord le feu vert)');
    m = null; try { await q(`update public.exposants set acces_ouvert = true where slug = 'verrou-v'`); } catch (e) { m = e.message; }
    vrai(m === FEU, 'feu vert absent : SQL direct sans compte (clé secrète, Claude) refusé aussi');
    m = await erreur('admin@test.fr', () => q(`insert into public.exposants (slug, emails_acces, acces_ouvert) values ('verrou-cree', array['vc@test.fr'], true)`));
    vrai(m === FEU, 'feu vert absent : créer une structure déjà ouverte est refusé');
    vrai((await q(`select count(*)::int n from public.exposants where slug = 'verrou-cree'`))[0].n === 0, 'la structure refusée n\'est pas créée');

    // Le slug ne compte plus : une vraie structure au nom de « Test & Co » n'est pas une fiche de test
    m = await erreur('admin@test.fr', () => q(`insert into public.exposants (slug, emails_acces, nom_affiche, acces_ouvert) values ('test-co-ab12c', array['tc@test.fr'], 'Test & Co', true)`));
    vrai(m === FEU, 'slug « test-… » sans marque fiche_test : pas une fiche de test (création ouverte refusée)');

    // Contournements signalés par la relecture du 11/12 : renommer une vraie fiche en « test-… »
    m = await erreur('equipe@test.fr', () => q(`update public.exposants set slug = 'test-verrou-v', acces_ouvert = true where slug = 'verrou-v'`));
    vrai(m === FEU && (await ligne('verrou-v')).o === false, 'contournement 1 : renommer une vraie fiche en « test-… » et l\'ouvrir d\'un coup est refusé');
    vrai(!(await hook('v@test.fr')), 'contournement 1 : l\'adresse réelle ne peut toujours pas créer de compte');
    vrai((await erreur('equipe@test.fr', () => q(`update public.exposants set slug = 'test-verrou-v' where slug = 'verrou-v'`))) === null, '(contrôle) le comité renomme une fiche');
    m = await erreur('equipe@test.fr', () => q(`update public.exposants set acces_ouvert = true where slug = 'test-verrou-v'`));
    vrai(m === FEU && (await ligne('test-verrou-v')).o === false, 'contournement 2 : renommée « test-… », la vraie fiche reste fermée à l\'ouverture');
    await q(`update public.exposants set slug = 'verrou-v' where slug = 'test-verrou-v'`);

    // Marquer une fiche de test : admin complet ou clé secrète seulement
    m = await erreur('equipe@test.fr', () => q(`update public.exposants set fiche_test = true where slug = 'verrou-v'`));
    vrai(m === MARQUE && (await ligne('verrou-v')).t === false, 'le comité ne marque pas une vraie fiche comme fiche de test');
    m = await erreur('equipe@test.fr', () => q(`update public.exposants set fiche_test = true, acces_ouvert = true where slug = 'verrou-v'`));
    vrai(m === MARQUE && (await ligne('verrou-v')).o === false, 'le comité ne marque pas et n\'ouvre pas d\'un coup');
    vrai((await erreur('admin@test.fr', () => q(`insert into public.exposants (slug, emails_acces, nom_affiche, acces_ouvert, fiche_test) values ('test-verrou', array['tv@test.fr'], 'Stand Test', true, true)`))) === null,
      'fiche de test marquée par l\'admin complet : créée ouverte sans feu vert');
    await q(`update public.exposants set acces_ouvert = false where slug = 'test-verrou'`);
    vrai((await erreur('equipe@test.fr', () => q(`update public.exposants set acces_ouvert = true where slug = 'test-verrou'`))) === VERROU && !(await ouvert('test-verrou')),
      'fiche de test : le comité ne la rouvre plus (administrateur complet seulement)');
    vrai((await erreur('admin@test.fr', () => q(`update public.exposants set acces_ouvert = true where slug = 'test-verrou'`))) === null && (await ouvert('test-verrou')),
      'fiche de test : l\'admin complet la rouvre sans feu vert');
    vrai((await erreur('equipe@test.fr', () => q(`update public.exposants set fiche_test = false where slug = 'test-verrou'`))) === MARQUE,
      'le comité ne démarque pas une fiche de test');
    vrai((await erreur('admin@test.fr', () => q(`update public.exposants set fiche_test = false where slug = 'test-verrou'`))) === FEU && (await ligne('test-verrou')).t === true,
      'fiche de test ouverte démarquée (elle deviendrait une vraie fiche ouverte) : refusé, même pour l\'admin complet');
    vrai((await erreur('equipe@test.fr', () => q(`update public.exposants set slug = 'verrou-renomme' where slug = 'test-verrou'`))) === null
      && (await ligne('verrou-renomme')).t === true && (await ligne('verrou-renomme')).o === true, 'renommer une fiche de test ne change rien : elle reste fiche de test');
    await q(`update public.exposants set slug = 'test-verrou' where slug = 'verrou-renomme'`);
    await q(`insert into public.exposants (slug, emails_acces, fiche_test) values ('verrou-cle', array['cle@test.fr'], true)`);
    vrai((await ligne('verrou-cle')).t === true, 'la clé secrète (SQL direct) marque une fiche de test');
    vrai((await erreur('comite@test.fr', () => q(`update public.exposants set fiche_test = true where slug = 'verrou-v'`))) === null && (await ligne('verrou-v')).t === false,
      '(contrôle) le comité en lecture seule ne change rien');

    // Adresses d'une fiche de test avant le feu vert : pas de vraie adresse sans l'admin complet
    m = await erreur('equipe@test.fr', () => q(`update public.exposants set emails_acces = array['tv@test.fr', 'vraie@test.fr'] where slug = 'test-verrou'`));
    vrai(m === FEU_ADRESSE && JSON.stringify((await ligne('test-verrou')).e) === '["tv@test.fr"]', 'comité : ajouter une vraie adresse à une fiche de test ouverte est refusé');
    vrai(!(await hook('vraie@test.fr')), 'cette adresse ne peut pas créer de compte');
    m = await erreur('equipe@test.fr', () => q(`update public.exposants set emails_acces = array['cle@test.fr', 'vraie@test.fr'] where slug = 'verrou-cle'`));
    vrai(m === FEU_ADRESSE, 'comité : même refus sur une fiche de test fermée (qu\'il pourrait ouvrir ensuite)');
    vrai((await erreur('equipe@test.fr', () => q(`update public.exposants set emails_acces = array['tv@test.fr', 'Collegue@Exemple.invalid ', 'essai@flore-festival.fr'] where slug = 'test-verrou'`))) === VERROU,
      'comité : plus aucune adresse ajoutée en direct, même fictive');
    vrai((await erreur('admin@test.fr', () => q(`update public.exposants set emails_acces = array['tv@test.fr', 'Collegue@Exemple.invalid ', 'essai@flore-festival.fr'] where slug = 'test-verrou'`))) === null
      && JSON.stringify((await ligne('test-verrou')).e) === '["collegue@exemple.invalid","essai@flore-festival.fr","tv@test.fr"]', 'admin complet : adresses fictive et @flore-festival.fr acceptées sur la fiche de test');
    vrai((await erreur('equipe@test.fr', () => q(`update public.exposants set emails_acces = array['tv@test.fr'] where slug = 'test-verrou'`))) === VERROU,
      'comité : retirer des adresses en direct est refusé aussi');
    vrai((await erreur('admin@test.fr', () => q(`update public.exposants set emails_acces = array['tv@test.fr'] where slug = 'test-verrou'`))) === null,
      'admin complet : retirer des adresses reste possible');
    m = await erreur('tv@test.fr', () => q(`select public.espace_ajouter_acces('vraie@test.fr')`));
    vrai(m === FEU_ADRESSE, 'côté exposant (« Ajouter un collègue ») sur la fiche de test : vraie adresse refusée');
    vrai((await erreur('tv@test.fr', () => q(`select public.espace_ajouter_acces('collegue@exemple.invalid')`))) === null, 'côté exposant : adresse fictive acceptée (pour tester l\'écran)');
    vrai((await erreur('admin@test.fr', () => q(`update public.exposants set emails_acces = array['tv@test.fr', 'vraie@test.fr'] where slug = 'test-verrou'`))) === null && (await hook('vraie@test.fr')),
      'l\'admin complet ajoute une vraie adresse à la fiche de test');
    vrai((await erreur('equipe@test.fr', () => q(`update public.exposants set nom_affiche = 'Stand Test 2' where slug = 'test-verrou'`))) === null, '(contrôle) le comité modifie le reste de la fiche de test');

    // Seul l'admin complet donne le feu vert, avec un message clair ; le changement est au journal
    const REGLER = `select public.ouverture_exposants_regler($1) r`;
    m = await erreur('equipe@test.fr', () => q(REGLER, [true]));
    vrai(m === 'Seul l\'admin complet donne ou retire le feu vert d\'ouverture des espaces exposants.' && (await q(`select ouverture_exposants o from public.parametres`))[0].o === false,
      'ouverture_exposants_regler : le comité reçoit une erreur claire, rien ne change');
    vrai((await erreur(null, () => q(REGLER, [true]))) !== null, 'ouverture_exposants_regler : anon refusé');
    vrai((await erreur('admin@test.fr', () => q(REGLER, [null]))) !== null, 'ouverture_exposants_regler : valeur vide refusée');
    const rc = await comme('equipe@test.fr', () => db.query(`update public.parametres set ouverture_exposants = true where id`));
    vrai(rc.affectedRows === 0 && (await q(`select ouverture_exposants o from public.parametres`))[0].o === false, 'mise à jour directe par le comité : aucune ligne changée (l\'écran passe par la fonction)');
    vrai((await comme('comite@test.fr', () => q(`select ouverture_exposants o from public.parametres`)))[0].o === false, 'le comité lit l\'état du feu vert (pour l\'écran)');
    const rr = (await comme('admin@test.fr', () => q(REGLER, [true])))[0].r;
    vrai(rr && rr.ouverture_exposants === true, 'ouverture_exposants_regler : l\'admin complet donne le feu vert');
    const jf = await q(`select qui, details from public.journal where section = 'parametres' and id > $1 and details ? 'ouverture_exposants' order by id desc limit 1`, [journalAvant]);
    vrai(jf.length === 1 && jf[0].qui === 'admin@test.fr' && jf[0].details.ouverture_exposants === true, 'feu vert donné par l\'admin complet, noté au journal');
    vrai((await q(`select has_function_privilege('anon', 'public.ouverture_exposants_regler(boolean)', 'execute') a, has_function_privilege('authenticated', 'public.ouverture_exposants_regler(boolean)', 'execute') c`))
      .every(r => r.a === false && r.c === true), 'ouverture_exposants_regler : comptes connectés seulement');

    // Après le feu vert : ouverture normale ; puis retour à « en attente » : rien ne se ferme
    vrai((await erreur('equipe@test.fr', () => q(`update public.exposants set acces_ouvert = true where slug = 'verrou-v'`))) === VERROU && !(await ouvert('verrou-v')),
      'feu vert donné : le comité n\'ouvre toujours pas l\'accès en direct');
    vrai((await erreur('admin@test.fr', () => q(`update public.exposants set acces_ouvert = true where slug = 'verrou-v'`))) === null && (await ouvert('verrou-v')),
      'feu vert donné : l\'admin complet ouvre l\'accès');
    vrai((await erreur('admin@test.fr', () => q(`update public.exposants set emails_acces = array['cle@test.fr', 'autre@test.fr'] where slug = 'verrou-cle'`))) === null,
      'feu vert donné : l\'admin complet ajoute une adresse à une fiche de test');
    vrai((await erreur('equipe@test.fr', () => q(`update public.exposants set fiche_test = true where slug = 'verrou-v'`))) === MARQUE, 'feu vert donné : marquer une fiche de test reste réservé à l\'admin complet');
    await comme('admin@test.fr', () => q(REGLER, [false]));
    vrai((await ouvert('verrou-v')) === true, 'feu vert retiré : l\'accès déjà ouvert reste ouvert');
    const fv = (await comme('v@test.fr', () => q(`select public.espace_lire() f`)))[0].f;
    vrai((await hook('v@test.fr')) && fv && fv.exposant.slug === 'verrou-v', 'accès déjà ouvert : connexion et fiche toujours disponibles');
    vrai((await erreur('equipe@test.fr', () => q(`update public.exposants set nom_affiche = 'Stand Verrou 2', acces_ouvert = true where slug = 'verrou-v'`))) === null,
      'accès déjà ouvert : la fiche se modifie normalement');
    vrai((await erreur('v@test.fr', () => q(`select public.espace_ajouter_acces('collegue-v@test.fr')`))) === null,
      'accès déjà ouvert d\'une vraie fiche : l\'exposant ajoute toujours un collègue');
    vrai((await erreur('equipe@test.fr', () => q(`update public.exposants set acces_ouvert = false where slug = 'verrou-v'`))) === VERROU && (await ouvert('verrou-v')) === true,
      'le comité ne ferme pas un accès en direct');
    vrai((await erreur('admin@test.fr', () => q(`update public.exposants set acces_ouvert = false where slug = 'verrou-v'`))) === null && (await ouvert('verrou-v')) === false,
      'fermer un accès reste toujours possible (admin complet)');
    // Depuis 20261215070000 : une fiche déjà ouverte une fois (acces_ouvert_le) se rouvre avant le feu vert
    vrai((await erreur('admin@test.fr', () => q(`update public.exposants set acces_ouvert = true where slug = 'verrou-v'`))) === null && (await ouvert('verrou-v')) === true,
      'accès refermé après une vraie ouverture : se rouvre sans attendre le feu vert');

    // ------------------------------------------------------------------ 2. Mise en ligne : fiche prête seulement
    await q(`insert into public.exposants (slug, emails_acces, nom_affiche, espace, etape) values ('pub-p', '{}', 'Stand Pub', 'boutique', 'signe')`);
    const P = (await q(`select id from public.exposants where slug = 'pub-p'`))[0].id;
    const PUB = `select public.fiche_publique_publier($1)`;
    let e = await echec('equipe@test.fr', PUB, [P]);
    vrai(e && e.message === 'La fiche ne peut pas être mise en ligne : l\'emplacement n\'est pas payé, aucun produit déclaré.',
      'fiche vide : refus qui liste ce qui manque (emplacement non payé, aucun produit)');
    let codes = e && e.detail ? JSON.parse(e.detail).manques.map(x => x.code) : [];
    vrai(JSON.stringify(codes) === '["emplacement_non_paye","aucun_produit"]', 'détail de l\'erreur : codes des manques pour l\'écran');

    await q(`insert into public.documents (exposant_id, type, chemin, etat) values
               ($1, 'assurance', $2, 'recu'), ($1, 'kbis', $3, 'recu'), ($1, 'logo', $4, 'a_refaire')`,
      [P, `${P}/assurance/a.pdf`, `${P}/kbis/k.pdf`, `${P}/logo/l.png`]);
    await q(`insert into public.produits (exposant_id, nom, sans_gluten, sans_lactose, source) values ($1, 'Biscuit verrou', true, true, 'emballe_mention')`, [P]);
    e = await echec('equipe@test.fr', PUB, [P]);
    vrai(e && e.message === 'La fiche ne peut pas être mise en ligne : l\'emplacement n\'est pas payé, 2 documents reçus à vérifier, 1 document à refaire, les produits ne sont pas vérifiés.',
      'documents reçus, document à refaire et produits non vérifiés : tous listés, au pluriel juste');
    codes = e && e.detail ? JSON.parse(e.detail).manques : [];
    vrai(codes.length === 4 && codes[1].code === 'documents_a_verifier' && codes[1].nombre === 2 && codes[2].nombre === 1, 'détail : nombre de documents par manque');

    await comme('equipe@test.fr', () => q(`update public.exposants set facture_ticket = 'payee' where id = $1`, [P]));
    await comme('equipe@test.fr', () => q(`update public.documents set etat = 'valide' where exposant_id = $1 and type in ('assurance', 'kbis')`, [P]));
    e = await echec('equipe@test.fr', PUB, [P]);
    vrai(e && e.message === 'La fiche ne peut pas être mise en ligne : 1 document à refaire, les produits ne sont pas vérifiés.', 'emplacement payé, documents vérifiés : il reste le document à refaire et les produits');
    await comme('equipe@test.fr', () => q(`update public.documents set etat = 'valide' where exposant_id = $1`, [P]));
    await comme('equipe@test.fr', () => q(`update public.exposants set produits_verifies_le = now() where id = $1`, [P]));
    vrai((await erreur('equipe@test.fr', () => q(PUB, [P]))) === null, 'fiche prête : mise en ligne acceptée');
    let pub = (await q(`select fiche_site_active a, fiche_publique f, fiche_publique_le le from public.exposants where id = $1`, [P]))[0];
    vrai(pub.a === true && pub.f.nom === 'Stand Pub' && pub.f.produits.length === 1, 'instantané publié avec ses produits');

    // Fiche déjà en ligne : la mise à jour suit la même règle, la version publiée reste
    await q(`update public.produits set nom = 'Biscuit verrou 2' where exposant_id = $1`, [P]);
    vrai((await q(`select produits_verifies_le v from public.exposants where id = $1`, [P]))[0].v === null, '(contrôle) produit modifié : à revérifier');
    e = await echec('equipe@test.fr', PUB, [P]);
    vrai(e && e.message === 'La fiche en ligne ne peut pas être mise à jour : les produits ne sont pas vérifiés. La version déjà publiée reste en ligne.',
      'mise à jour d\'une fiche en ligne non prête : refusée avec un message propre');
    const pub2 = (await q(`select fiche_site_active a, fiche_publique f, fiche_publique_le le from public.exposants where id = $1`, [P]))[0];
    vrai(pub2.a === true && pub2.f.produits[0].nom === 'Biscuit verrou' && String(pub2.le) === String(pub.le), 'refus : la version déjà publiée reste en ligne, inchangée');
    vrai((await erreur('equipe@test.fr', () => q(`select public.fiche_publique_retirer($1)`, [P]))) === null
      && (await q(`select fiche_site_active a from public.exposants where id = $1`, [P]))[0].a === false, 'retirer la fiche reste possible même si elle n\'est plus prête');
    await comme('equipe@test.fr', () => q(`update public.exposants set produits_verifies_le = now() where id = $1`, [P]));
    vrai((await erreur('equipe@test.fr', () => q(PUB, [P]))) === null
      && (await q(`select fiche_publique -> 'produits' -> 0 ->> 'nom' n from public.exposants where id = $1`, [P]))[0].n === 'Biscuit verrou 2', 'produits revérifiés : remise en ligne avec la dernière version');

    // Autres manques : nouveau document reçu, emplacement plus payé, structure désistée, nom affiché
    await q(`insert into public.documents (exposant_id, type, chemin, etat) values ($1, 'photo', $2, 'recu')`, [P, `${P}/photo/p.jpg`]);
    e = await echec('equipe@test.fr', PUB, [P]);
    vrai(e && e.message.includes('1 document reçu à vérifier'), 'un nouveau document reçu bloque la mise à jour');
    await q(`delete from public.documents where chemin = $1`, [`${P}/photo/p.jpg`]);
    await q(`update public.exposants set etape = 'desiste', facture_ticket = 'envoyee' where id = $1`, [P]);
    e = await echec('equipe@test.fr', PUB, [P]);
    vrai(e && e.message.includes('la structure s\'est désistée') && e.message.includes('l\'emplacement n\'est pas payé'), 'structure désistée et emplacement non payé : refusé');
    await q(`insert into public.exposants (slug, emails_acces) values ('pub-sans-nom', '{}')`);
    const SN = (await q(`select id from public.exposants where slug = 'pub-sans-nom'`))[0].id;
    e = await echec('equipe@test.fr', PUB, [SN]);
    vrai(e && e.message.startsWith('La fiche ne peut pas être mise en ligne : le nom affiché manque, l\'emplacement n\'est pas payé'), 'sans nom affiché : listé avec le reste');
    vrai((await echec('comite@test.fr', PUB, [P])).message.includes('Action réservée'), 'comité en lecture seule : refus de droits avant tout');
    vrai((await echec(null, PUB, [P])) !== null, 'anon : refusé');
    vrai((await q(`select has_function_privilege('authenticated', 'prive.fiche_publique_manques(uuid)', 'execute') p`))[0].p === false, 'la liste interne des manques est fermée aux comptes connectés');

    // ------------------------------------------------------------------ 3. mon_profil()
    const cles = (o) => JSON.stringify(Object.keys(o || {}).sort());
    let pr = (await comme('equipe@test.fr', () => q(`select public.mon_profil() p`)))[0].p;
    vrai(pr && pr.email === 'equipe@test.fr' && pr.nom === 'Équipe' && pr.fonction === 'Bénévole exposants' && pr.admin === false && cles(pr) === '["admin","email","fonction","nom","preferences","telephone"]', // téléphone et préférences : migration 20261213060000
      'mon_profil : membre (e-mail, nom, fonction, pas admin)');
    pr = (await comme('Admin@Test.fr', () => q(`select public.mon_profil() p`)))[0].p;
    vrai(pr && pr.email === 'admin@test.fr' && pr.admin === true && pr.nom === 'Admin', 'mon_profil : admin complet (nom repris de admins, adresse en minuscules)');
    pr = (await comme('a@test.fr', () => q(`select public.mon_profil() p`)))[0].p;
    vrai(pr && pr.email === 'a@test.fr' && pr.nom === null && pr.fonction === null && pr.admin === false, 'mon_profil : un exposant ne reçoit que sa propre adresse');
    vrai((await q(`select has_function_privilege('anon', 'public.mon_profil()', 'execute') a, has_function_privilege('authenticated', 'public.mon_profil()', 'execute') c`))
      .every(r => r.a === false && r.c === true), 'mon_profil : comptes connectés seulement, rien pour anon');
    vrai((await erreur(null, () => q(`select public.mon_profil()`))) !== null, 'mon_profil : anon refusé');

    // ------------------------------------------------------------------ 4. Table admins : admin complet seulement
    vrai((await comme('equipe@test.fr', () => q(`select * from public.admins`))).length === 0, 'admins : illisible pour un membre en écriture sur les exposants');
    vrai((await comme('comite@test.fr', () => q(`select * from public.admins`))).length === 0, 'admins : illisible pour le comité en lecture');
    vrai((await comme('admin@test.fr', () => q(`select email from public.admins where role = 'admin'`))).length >= 1, 'admins : lisible par l\'admin complet');
    vrai((await comme('equipe@test.fr', () => q(`select count(*)::int n from public.exposants`)))[0].n > 0, '(contrôle) le comité lit toujours les exposants');
    vrai(JSON.stringify((await q(`select public.hook_avant_creation_compte('{"user":{"email":"admin@test.fr"}}') r`))[0].r) === '{}', '(contrôle) le hook de connexion reconnaît toujours les admins');
    vrai((await comme('admin@test.fr', () => q(`select public.est_admin_complet() a`)))[0].a === true, '(contrôle) est_admin_complet() inchangé');
  } finally {
    // Remise en état : structures fictives, réglage d'origine, lignes de journal de ce bloc
    await q(`delete from public.exposants where slug = any ($1)`, [slugs]);
    await q(`update public.parametres set ouverture_exposants = $1 where id`, [reglageAvant]);
    await q(`delete from public.journal where id > $1`, [journalAvant]);
  }
}
