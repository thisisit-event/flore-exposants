// Circuit unique de demande d'accès (migration 20261215010000_demandes_acces). Adresses fictives ; base remise en l'état.
export default async function ({ q, comme, erreur, vrai }) {
  console.log('\nDemandes d\'accès aux espaces (20261215010000)');
  const anon = f => comme(null, f);
  const anonErreur = async f => { try { await anon(f); return null; } catch (e) { return e; } };
  for (const [m, r, n] of [['da-expo@test.fr', 'exposants', 'ecriture'], ['da-lecteur@test.fr', 'exposants', 'lecture'], ['da-equipes@test.fr', 'equipes', 'ecriture']]) {
    await q(`insert into public.membres (email, nom) values ($1, 'Essai')`, [m]);
    await q(`insert into public.acces (email, rubrique, niveau) values ($1, $2, $3)`, [m, r, n]);
  }
  const demander = (esp, mail, extra = {}) => q(`select public.espace_acces_demander($1, $2, $3, $4, $5, $6) r`,
    [esp, mail, extra.prenom ?? null, extra.nom ?? null, extra.structure ?? null, extra.message ?? null]);

  vrai((await q(`select demandes_acces_ouvertes o from public.parametres`))[0].o === false, 'demandes fermées par défaut');
  vrai(!!(await anonErreur(() => demander('exposant', 'jeanne@boulange.test'))), 'fermé : un visiteur ne peut pas demander');
  await q(`update public.parametres set demandes_acces_ouvertes = true`);
  vrai((await anon(() => demander('exposant', 'Jeanne@Boulange.test', { prenom: 'Jeanne', nom: 'Essai', structure: 'La Boulange Essai', message: 'Pain sans gluten' })))[0].r.ok,
    'ouvert : un visiteur demande l\'accès exposant');
  await anon(() => demander('exposant', 'jeanne@boulange.test', { message: 'Et des brioches' }));
  const dj = await q(`select * from public.demandes_acces where email = 'jeanne@boulange.test'`);
  vrai(dj.length === 1 && dj[0].message === 'Et des brioches' && dj[0].prenom === 'Jeanne', 'une seule demande en cours par adresse, mise à jour');
  vrai(!!(await anonErreur(() => demander('exposant', 'pas-une-adresse'))), 'adresse illisible refusée');
  vrai(!!(await anonErreur(() => demander('admin', 'a@b.test'))), 'espace inconnu refusé');
  vrai(!!(await anonErreur(() => demander('exposant', 'x@y.test', { message: '<script>' }))), 'balise refusée');
  vrai(!!(await anonErreur(() => q(`select * from public.demandes_acces`))), 'un visiteur ne lit pas les demandes');
  await anon(() => demander('partenaire', 'marque@partenaire.test', { structure: 'Marque Essai' }));
  await anon(() => demander('equipe', 'louise@membre.test', { prenom: 'Louise', nom: 'Essai' }));

  // Lecture par rubrique
  vrai((await comme('da-lecteur@test.fr', () => q(`select espace from public.demandes_acces`))).length === 0, 'Exposants (lecture) ne voit aucune demande (exposant : administrateur complet seulement, 20261215240000)');
  vrai((await comme('da-expo@test.fr', () => q(`select espace from public.demandes_acces`))).length === 0, 'Exposants (écriture) non plus');
  vrai((await comme('admin@test.fr', () => q(`select espace from public.demandes_acces where espace = 'exposant'`))).length >= 1, 'l\'administrateur complet voit les demandes exposant');
  vrai((await comme('da-equipes@test.fr', () => q(`select espace from public.demandes_acces`))).map(x => x.espace).join() === 'equipe', 'Équipes ne voit que les demandes équipe');

  // Validation exposant : nouvelle structure
  const idJ = dj[0].id;
  vrai(!!(await erreur('da-lecteur@test.fr', () => q(`select public.espace_acces_valider($1)`, [idJ]))), 'lecture seule : pas de validation');
  vrai(!!(await erreur('da-equipes@test.fr', () => q(`select public.espace_acces_valider($1)`, [idJ]))), 'autre rubrique : pas de validation');
  vrai(!!(await erreur('da-expo@test.fr', () => q(`select public.espace_acces_valider($1)`, [idJ]))), 'Exposants (écriture) : pas de validation d\'une demande exposant');
  const v = (await comme('admin@test.fr', () => q(`select public.espace_acces_valider($1) r`, [idJ])))[0].r;
  const ex = (await q(`select slug, nom_affiche, emails_acces, acces_ouvert, etape, responsable from public.exposants where id = $1`, [v.cible]))[0];
  vrai(ex.slug === 'la-boulange-essai' && ex.acces_ouvert && ex.emails_acces.join() === 'jeanne@boulange.test' && ex.etape === 'prospect' && ex.responsable === 'Jeanne Essai',
    'validée : structure créée en prospect, accès ouvert à son adresse');
  vrai(!!(await erreur('admin@test.fr', () => q(`select public.espace_acces_valider($1)`, [idJ]))), 'une demande ne se valide qu\'une fois');
  await anon(() => demander('exposant', 'paul@boulange.test', { structure: 'La Boulange Essai' }));
  const idP = (await q(`select id from public.demandes_acces where email = 'paul@boulange.test'`))[0].id;
  await comme('admin@test.fr', () => q(`select public.espace_acces_valider($1, $2)`, [idP, v.cible]));
  vrai((await q(`select emails_acces from public.exposants where id = $1`, [v.cible]))[0].emails_acces.join() === 'jeanne@boulange.test,paul@boulange.test',
    'deuxième adresse ajoutée à la structure existante');
  await anon(() => demander('exposant', 'autre@boulange.test', { structure: 'La Boulange Essai' }));
  const idA = (await q(`select id from public.demandes_acces where email = 'autre@boulange.test'`))[0].id;
  const v2 = (await comme('admin@test.fr', () => q(`select public.espace_acces_valider($1) r`, [idA])))[0].r;
  vrai((await q(`select slug from public.exposants where id = $1`, [v2.cible]))[0].slug === 'la-boulange-essai-2', 'nom court déjà pris : suffixe -2');

  // Refus
  await anon(() => demander('exposant', 'refus@essai.test'));
  const idR = (await q(`select id from public.demandes_acces where email = 'refus@essai.test'`))[0].id;
  vrai(!!(await erreur('da-expo@test.fr', () => q(`select public.espace_acces_refuser($1)`, [idR]))), 'Exposants (écriture) : pas de refus d\'une demande exposant');
  await comme('admin@test.fr', () => q(`select public.espace_acces_refuser($1)`, [idR]));
  vrai((await q(`select statut from public.demandes_acces where id = $1`, [idR]))[0].statut === 'refusee', 'refus classé, rien créé');
  vrai(!(await q(`select 1 from public.exposants where 'refus@essai.test' = any (emails_acces)`)).length, 'aucun accès après refus');

  // Partenaire : administrateur seul, partenaire choisi
  const idM = (await q(`select id from public.demandes_acces where email = 'marque@partenaire.test'`))[0].id;
  const [pa] = await q(`insert into public.partenaires (slug, nom) values ('marque-essai-da', 'Marque Essai') returning id`);
  await q(`insert into public.acces (email, rubrique, niveau) values ('da-expo@test.fr', 'partenaires', 'ecriture')`);
  vrai(!!(await erreur('da-expo@test.fr', () => q(`select public.espace_acces_valider($1, $2)`, [idM, pa.id]))), 'partenaire : seul l\'administrateur ouvre');
  const admin = (await q(`select email from public.admins limit 1`))[0]?.email;
  if (admin) {
    vrai(!!(await erreur(admin, () => q(`select public.espace_acces_valider($1)`, [idM]))), 'partenaire : le choisir est obligatoire');
    await comme(admin, () => q(`select public.espace_acces_valider($1, $2)`, [idM, pa.id]));
    vrai((await q(`select acces_ouvert, emails_acces from public.partenaires where id = $1`, [pa.id]))[0].emails_acces.join() === 'marque@partenaire.test', 'partenaire ouvert à son adresse');
  }

  // Équipe : personne acceptée créée (après la reprise de l'ancien outil, comme en vrai)
  const natives = (await q(`select equipes_natives_le n from public.parametres`))[0].n;
  await q(`update public.parametres set equipes_natives_le = coalesce(equipes_natives_le, now())`);
  const idL = (await q(`select id from public.demandes_acces where email = 'louise@membre.test'`))[0].id;
  vrai(!!(await erreur('da-equipes@test.fr', () => q(`select public.espace_acces_valider($1, null, 'roi')`, [idL]))), 'profil inconnu refusé');
  const vl = (await comme('da-equipes@test.fr', () => q(`select public.espace_acces_valider($1, null, 'comite') r`, [idL])))[0].r;
  const pl = (await q(`select p.type, p.statut, c.email from public.personnes p join public.personnes_coordonnees c on c.personne_id = p.id where p.id = $1`, [vl.cible]))[0];
  vrai(pl.type === 'comite' && pl.statut === 'en_attente' && pl.email === 'louise@membre.test' && vl.espace_ouvert === false, 'équipe : membre du comité créé en attente (majorité à confirmer), espace encore fermé signalé');

  await q(`update public.parametres set equipes_natives_le = $1`, [natives]);

  // Interrupteur refermé
  await q(`update public.parametres set demandes_acces_ouvertes = false`);
  vrai(!!(await anonErreur(() => demander('exposant', 'tard@essai.test'))), 'refermé : plus de demande');

  // Ménage
  await q(`update public.parametres set equipes_natives_le = coalesce(equipes_natives_le, now())`);
  await q(`delete from public.personnes where id = $1`, [vl.cible]);
  await q(`update public.parametres set equipes_natives_le = $1`, [natives]);
  await q(`delete from public.exposants where id = any ($1::uuid[])`, [[v.cible, v2.cible]]);
  await q(`delete from public.partenaires where id = $1`, [pa.id]);
  await q(`delete from public.demandes_acces`);
  await q(`delete from public.acces where email like 'da-%@test.fr'`);
  await q(`delete from public.membres where email like 'da-%@test.fr'`);
}
