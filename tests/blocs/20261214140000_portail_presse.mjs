// Portail presse public, lot 1 (migration 20261214140000_portail_presse). Comptes fictifs ; base remise en l'état à la fin.
export default async function ({ q, comme, erreur, vrai, fs }) {
  console.log('\nPortail presse (20261214140000)');
  const SIG = 'public.presse_demander(text, text, text, text, text, text, text, text[], text, text, date, integer, boolean, text)';
  const anonPeut = async () => (await q(`select has_function_privilege('anon', '${SIG}', 'execute') p`))[0].p;
  const verifAnon = async () => q(fs.readFileSync(new URL('../../scripts/verifier-anon.sql', import.meta.url), 'utf8'));
  const B = { prenom: 'Julie', nom: 'Essai', email: 'Julie.Presse@Test.fr', tel: null, media: 'La Voix Essai', type: 'presse_ecrite', fonction: 'journaliste',
              objets: ['accreditation', 'interview'], sujet: 'Reportage sur le premier festival sans gluten et sans lactose.', avec: 'Morgan', echeance: null, acc: 1, ok: true, piege: null };
  const demander = (email, c) => comme(email, () => q(`select public.presse_demander($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) r`,
    [c.prenom, c.nom, c.email, c.tel, c.media, c.type, c.fonction, c.objets, c.sujet, c.avec, c.echeance, c.acc, c.ok, c.piege]));
  await q(`insert into public.membres (email, nom) values ('prp-ecrit@test.fr', 'Presse écriture'), ('prp-lit@test.fr', 'Presse lecture')`);
  await q(`insert into public.acces (email, rubrique, niveau) values ('prp-ecrit@test.fr', 'presse', 'ecriture'), ('prp-lit@test.fr', 'presse', 'lecture')`);

  vrai((await anonPeut()) === false && (await verifAnon()).length === 0, 'fermé par défaut : anon sans droit, contrôle anonyme vide');
  vrai(/ouvrira bientôt/.test(await erreur('prp-lit@test.fr', () => demander('prp-lit@test.fr', B))), 'fermé : « ouvrira bientôt »');
  vrai(!!(await erreur(null, () => q(`select id from public.presse_demandes`))), 'anon ne lit pas les demandes');

  await q(`update public.parametres set presse_portail_ouvert = true`);
  vrai((await anonPeut()) === true && (await verifAnon()).length === 0, 'ouvert : anon peut demander, exception voulue');
  vrai((await demander(null, B))[0].r.ok === true, 'demande anonyme enregistrée');
  vrai((await demander(null, { ...B, email: 'robot@test.fr', piege: 'x' }))[0].r.ok === true, 'piège : même réponse');
  let d = (await q(`select * from public.presse_demandes`));
  vrai(d.length === 1 && d[0].statut === 'nouvelle' && d[0].source === 'site' && d[0].email === 'julie.presse@test.fr' && d[0].consentement_le, 'une seule demande, nouvelle, source site');
  const refus = async (c, l) => vrai(!!(await erreur(null, () => demander(null, { ...B, ...c }))), l);
  await refus({ objets: [] }, 'sans objet refusé');
  await refus({ objets: ['pirate'] }, 'objet inconnu refusé');
  await refus({ media: '<script>' }, 'média avec balise refusé');
  await refus({ acc: 9 }, 'plus de 3 accompagnants refusé');
  await refus({ ok: false }, 'sans accord refusé');
  await refus({ echeance: '2020-01-01' }, 'échéance passée refusée');

  // Lecture, décision
  vrai((await comme('prp-lit@test.fr', () => q(`select id from public.presse_demandes`))).length === 1, 'lecture presse : voit la demande');
  vrai(!!(await erreur('prp-lit@test.fr', () => q(`select public.presse_demande_decider($1, 'acceptee')`, [d[0].id]))), 'lecture : ne décide pas');
  vrai(!!(await erreur('prp-ecrit@test.fr', () => q(`update public.presse_demandes set statut = 'acceptee'`))), 'statut jamais modifié directement');
  vrai((await comme('a@test.fr', () => q(`select id from public.presse_demandes`))).length === 0, 'un exposant ne voit rien');
  const r = (await comme('prp-ecrit@test.fr', () => q(`select public.presse_demande_decider($1, 'acceptee', 'Interview le 2 février') r`, [d[0].id])))[0].r;
  vrai(r.statut === 'acceptee' && r.media_cree === true && r.media_id && r.invite_id, 'acceptée : média créé, invitation créée');
  const m = (await q(`select * from public.presse_medias where id = $1`, [r.media_id]))[0];
  vrai(m.nom === 'La Voix Essai' && m.contact_nom === 'Julie Essai' && m.contact_role === 'Journaliste' && m.statut === 'en_discussion', 'média rangé avec son contact');
  vrai((await q(`select count(*)::int n from public.presse_echanges where media_id = $1`, [r.media_id]))[0].n === 1, 'échange daté dans l\'historique');
  const i = (await q(`select * from public.invites where id = $1`, [r.invite_id]))[0];
  vrai(i.type === 'media' && i.places === 2 && i.structure === 'La Voix Essai', 'invitation média pour 2 places (journaliste + 1 accompagnant)');
  const r2 = (await comme('prp-ecrit@test.fr', () => q(`select public.presse_demande_decider($1, 'acceptee') r`, [d[0].id])))[0].r;
  vrai(r2.invite_id === r.invite_id && (await q(`select count(*)::int n from public.invites where type = 'media' and structure = 'La Voix Essai'`))[0].n === 1, 'accepter deux fois : pas de doublon');

  // Deuxième demande du même média : rattachée au média existant
  await demander(null, { ...B, email: 'autre@test.fr', prenom: 'Paul', objets: ['question'] });
  const d2 = (await q(`select id from public.presse_demandes where email = 'autre@test.fr'`))[0];
  const r3 = (await comme('prp-ecrit@test.fr', () => q(`select public.presse_demande_decider($1, 'acceptee') r`, [d2.id])))[0].r;
  vrai(r3.media_id === r.media_id && r3.media_cree === false && r3.invite_id === null, 'même média retrouvé, pas d\'invitation sans accréditation');

  await q(`update public.parametres set presse_portail_ouvert = false`);
  vrai((await anonPeut()) === false && (await verifAnon()).length === 0, 'refermé : anon perd le droit');
  await q(`delete from public.presse_demandes`);
  await q(`delete from public.invites where structure = 'La Voix Essai'`);
  await q(`delete from public.presse_medias where nom = 'La Voix Essai'`);
  await q(`delete from public.acces where email like 'prp-%@test.fr'`);
  await q(`delete from public.membres where email like 'prp-%@test.fr'`);
}
