// Espace comptable : dossiers à valider avec la comptable (formulaire modifiable, validation, bucket privé) (20261221140000)
// Comptes et dossier fictifs ; base remise en l'état.
export default async function ({ q, comme, erreur, vrai }) {
  console.log('\nEspace comptable, dossiers (20261221140000)');
  // Migration rangée dans supabase/en-attente tant que Morgan ne l'a pas validée : sans elle, rien à tester ici
  if (!(await q(`select 1 from information_schema.tables where table_schema = 'public' and table_name = 'compta_dossiers'`)).length) {
    console.log('  (en attente : migration pas encore dans supabase/migrations)'); return;
  }
  const A = 'admin@test.fr', C = 'cd-cpt@test.fr', L = 'cd-lec@test.fr', X = 'cd-autre@test.fr';
  await q(`insert into public.membres (email, nom) values ($1, 'Comptable essai'), ($2, 'Lecture seule'), ($3, 'Autre rubrique')`, [C, L, X]);
  await q(`insert into public.acces (email, rubrique, niveau) values ($1, 'comptable', 'ecriture'), ($2, 'comptable', 'lecture'), ($3, 'presse', 'ecriture')`, [C, L, X]);
  const formulaire = [
    { cadre: '1', titre: 'Type', champs: [{ cle: 'type', libelle: 'Type', type: 'choix', options: [{ valeur: 'CB1', libelle: 'Loi 1901' }, { valeur: 'CB2', libelle: 'Code civil local' }] }] },
    { cadre: '2', titre: 'Identité', champs: [{ cle: 'Titre p1', libelle: 'Titre', type: 'texte', max: 20 }, { cle: 'Obs', libelle: 'Observations', type: 'long' },
      { cle: 'CB5', libelle: 'Redevable d\'impôt', type: 'case' }, { cle: 'Signature', libelle: 'Signature', type: 'texte', lecture_seule: true }] }
  ];
  await q(`insert into public.compta_dossiers (code, titre, formulaire, valeurs, pdf_path) values ('essai-m0', 'Formulaire essai', $1, $2, 'dossiers/essai-m0/essai.pdf')`,
    [JSON.stringify(formulaire), JSON.stringify({ type: 'CB1', 'Titre p1': 'ASSO ESSAI', CB5: true })]);
  const ligne = async () => (await q(`select * from public.compta_dossiers where code = 'essai-m0'`))[0];
  const enreg = (qui, v) => comme(qui, () => q(`select public.compta_dossier_enregistrer('essai-m0', $1) r`, [JSON.stringify(v)]));

  // Structure
  const echoue = async (sql) => { try { await q(sql); return false; } catch (e) { return true; } };
  vrai(await echoue(`insert into public.compta_dossiers (code, titre) values ('Pas Bon!', 'x y')`), 'code de dossier mal formé refusé');
  vrai(await echoue(`update public.compta_dossiers set pdf_path = '../secret.pdf' where code = 'essai-m0'`), 'chemin de PDF hors dossiers/ refusé');
  vrai(await echoue(`update public.compta_dossiers set valeurs = '[]' where code = 'essai-m0'`), 'valeurs : un objet, pas une liste');

  // Lecture
  vrai((await comme(C, () => q(`select id from public.compta_dossiers`))).length === 1, 'comptable : lit le dossier');
  vrai((await comme(L, () => q(`select id from public.compta_dossiers`))).length === 1, 'comptable en lecture : lit le dossier');
  vrai((await comme(X, () => q(`select id from public.compta_dossiers`))).length === 0, 'autre rubrique : ne lit rien');
  vrai(!!(await erreur(null, () => q(`select id from public.compta_dossiers`))), 'anon : table fermée');

  // Écriture directe : admin seul
  vrai((await comme(C, () => q(`update public.compta_dossiers set titre = 'Pirate' returning id`))).length === 0, 'comptable : pas de modification directe de la table');
  vrai(!!(await erreur(C, () => q(`insert into public.compta_dossiers (code, titre) values ('pirate', 'Pirate')`))), 'comptable : pas d\'ajout de dossier');
  vrai((await comme(A, () => q(`update public.compta_dossiers set sous_titre = 'Note' where code = 'essai-m0' returning id`))).length === 1, 'admin complet : modifie la table');

  // Enregistrer : la comptable change un champ déclaré
  await enreg(C, { 'Titre p1': '  MG ESSAI  ', Obs: 'Ligne 1\nLigne 2' });
  let d = await ligne();
  vrai(d.valeurs['Titre p1'] === 'MG ESSAI' && d.valeurs.Obs === 'Ligne 1\nLigne 2' && d.valeurs.type === 'CB1', 'enregistrement : valeurs à jour (espaces retirés), les autres gardées');
  vrai(d.a_regenerer === true && d.modifie_par === C && !!d.modifie_le, 'enregistrement : PDF à régénérer, auteur et date notés');
  vrai(d.modifie_par_nom === 'Comptable essai' && d.journal[0].nom === 'Comptable essai', 'enregistrement : nom affiché lu dans la fiche du membre');
  vrai(d.journal.length === 1 && d.journal[0].action === 'modifie' && d.journal[0].par === C && d.journal[0].champs.length === 2, 'journal : une entrée avec les deux champs changés');
  await enreg(C, { 'Titre p1': 'MG ESSAI' });
  vrai((await ligne()).journal.length === 1, 'rien de changé : pas de nouvelle entrée au journal');

  // Contrôles des valeurs
  vrai(!!(await erreur(C, () => q(`select public.compta_dossier_enregistrer('essai-m0', '{"Inconnu": "x"}')`))), 'champ inconnu refusé');
  vrai(!!(await erreur(C, () => q(`select public.compta_dossier_enregistrer('essai-m0', '{"Signature": "x"}')`))), 'champ en lecture seule refusé');
  vrai(!!(await erreur(C, () => q(`select public.compta_dossier_enregistrer('essai-m0', '{"CB5": "oui"}')`))), 'case : vrai ou faux seulement');
  vrai(!!(await erreur(C, () => q(`select public.compta_dossier_enregistrer('essai-m0', '{"type": "CB9"}')`))), 'choix hors des options refusé');
  vrai(!!(await erreur(C, () => q(`select public.compta_dossier_enregistrer('essai-m0', '{"Titre p1": "ABCDEFGHIJKLMNOPQRSTUVWXYZ"}')`))), 'texte plus long que le maximum refusé');
  vrai(!!(await erreur(C, () => q(`select public.compta_dossier_enregistrer('essai-m0', $1)`, [JSON.stringify({ 'Titre p1': 'A\nB' })]))), 'retour à la ligne refusé dans un champ court');
  vrai(!!(await erreur(C, () => q(`select public.compta_dossier_enregistrer('essai-m0', '["x"]')`))), 'valeurs en liste refusées');
  vrai(!!(await erreur(C, () => q(`select public.compta_dossier_enregistrer('inconnu', '{}')`))), 'dossier inconnu refusé');
  await enreg(C, { CB5: false, type: 'CB2' });
  d = await ligne();
  vrai(d.valeurs.CB5 === false && d.valeurs.type === 'CB2', 'case décochée et choix changé');

  // Valider, puis un changement retire la validation
  await comme(C, () => q(`select public.compta_dossier_valider('essai-m0')`));
  d = await ligne();
  vrai(d.valide_par === C && d.valide_par_nom === 'Comptable essai' && !!d.valide_le && d.journal[d.journal.length - 1].action === 'valide', 'validation : auteur, nom, date et journal');
  vrai(!!(await erreur(C, () => q(`select public.compta_dossier_valider('essai-m0', 'Quelqu''un')`))), 'la comptable ne valide pas au nom d\'une autre personne');
  await enreg(A, { CB5: true });
  d = await ligne();
  vrai(!d.valide_le && !d.valide_par && !d.valide_par_nom && d.modifie_par === A, 'un changement après validation retire la validation (admin complet autorisé)');
  await comme(A, () => q(`select public.compta_dossier_valider('essai-m0', 'Clara')`));
  d = await ligne();
  vrai(d.valide_par === A && /^Clara, en rendez-vous \(noté par .+\)$/.test(d.valide_par_nom), 'admin : validation dite en rendez-vous, notée à son nom (' + d.valide_par_nom + ')');
  vrai(!!(await erreur(A, () => q(`select public.compta_dossier_valider('essai-m0', '<b>x</b>')`))), 'nom de validation avec < > refusé');

  // Droits sur les fonctions
  vrai(!!(await erreur(L, () => q(`select public.compta_dossier_enregistrer('essai-m0', '{"CB5": false}')`))), 'comptable en lecture : n\'enregistre pas');
  vrai(!!(await erreur(L, () => q(`select public.compta_dossier_valider('essai-m0')`))), 'comptable en lecture : ne valide pas');
  vrai(!!(await erreur(X, () => q(`select public.compta_dossier_valider('essai-m0')`))), 'autre rubrique : ne valide pas');
  vrai(!!(await erreur(null, () => q(`select public.compta_dossier_enregistrer('essai-m0', '{}')`))), 'anon : enregistrement fermé');
  vrai(!!(await erreur(null, () => q(`select public.compta_dossier_valider('essai-m0')`))), 'anon : validation fermée');

  // Bucket privé « comptable »
  const [bk] = await q(`select public, allowed_mime_types from storage.buckets where id = 'comptable'`);
  vrai(!!bk && bk.public === false && bk.allowed_mime_types.includes('application/pdf'), 'bucket comptable : privé, PDF accepté');
  vrai(!!(await erreur(C, () => q(`insert into storage.objects (bucket_id, name) values ('comptable', 'dossiers/essai-m0/x.pdf')`))), 'bucket : la comptable ne dépose pas');
  vrai(!!(await erreur(A, () => q(`insert into storage.objects (bucket_id, name) values ('comptable', 'ailleurs/x.pdf')`))), 'bucket : dossier hors dossiers/ refusé');
  await comme(A, () => q(`insert into storage.objects (bucket_id, name) values ('comptable', 'dossiers/essai-m0/essai.pdf')`));
  vrai((await comme(C, () => q(`select name from storage.objects where bucket_id = 'comptable'`))).length === 1, 'bucket : la comptable lit le PDF');
  vrai((await comme(L, () => q(`select name from storage.objects where bucket_id = 'comptable'`))).length === 1, 'bucket : la comptable en lecture lit le PDF');
  vrai((await comme(X, () => q(`select name from storage.objects where bucket_id = 'comptable'`))).length === 0, 'bucket : une autre rubrique ne lit rien');
  vrai((await comme(null, () => q(`select count(*)::int n from storage.objects where bucket_id = 'comptable'`).catch(() => [{ n: 0 }])))[0].n === 0, 'bucket : anon ne lit rien');

  // Remise en l'état
  await q(`delete from storage.objects where bucket_id = 'comptable'`);
  await q(`delete from public.compta_dossiers where code = 'essai-m0'`);
  await q(`delete from public.acces where email in ($1, $2, $3)`, [C, L, X]);
  await q(`delete from public.membres where email in ($1, $2, $3)`, [C, L, X]);
}
