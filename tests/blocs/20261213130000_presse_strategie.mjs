// QG · Relations presse, stratégie (20261213130000) : vagues de contact, zone, région, angle, suivi
export default async function ({ db, q, comme, erreur, vrai }) {
  console.log('\nQG : relations presse, stratégie de contact (20261213130000)');
  await db.exec(`
    insert into public.membres (email, nom, fonction) values ('rp-ext@test.fr', 'Attachée de presse', 'Relations presse'),
      ('rp-lit@test.fr', 'Lecture presse', 'Comité'), ('rp-rien@test.fr', 'Sans presse', 'Comité');
    insert into public.acces (email, rubrique, niveau) values ('rp-ext@test.fr', 'presse', 'ecriture'),
      ('rp-lit@test.fr', 'presse', 'lecture'), ('rp-rien@test.fr', 'equipes', 'ecriture');
  `);
  const v = (await comme('rp-ext@test.fr', () => q(`insert into public.presse_vagues (numero, titre, debut, fin, cibles)
    values (1, 'Vague test', '2027-01-05', '2027-01-20', 'Presse locale') returning *`)))[0];
  vrai(v && v.maj_par === 'rp-ext@test.fr', 'l\'écriture presse crée une vague, auteur noté');
  const m = (await comme('rp-ext@test.fr', () => q(`insert into public.presse_medias (nom, portee, zone, region, vague, angle, suivi_par)
    values ('Média test', 'local', 'Bourg-en-Bresse', 'Auvergne-Rhône-Alpes', 1, 'Angle test', 'Attachée') returning *`)))[0];
  vrai(m && m.vague === 1 && m.zone === 'Bourg-en-Bresse', 'un média reçoit zone, région, vague et angle');
  vrai(!!(await erreur('rp-ext@test.fr', () => q(`update public.presse_medias set vague = 9 where id = $1`, [m.id]))), 'vague inconnue refusée');
  vrai(!!(await erreur('rp-ext@test.fr', () => q(`insert into public.presse_vagues (numero, titre, debut, fin) values (2, 'X', '2027-02-10', '2027-02-01')`))), 'fin avant le début refusée');
  vrai(!!(await erreur('rp-ext@test.fr', () => q(`insert into public.presse_vagues (numero, titre) values (1, 'Doublon')`))), 'numéro de vague en double refusé');
  vrai((await comme('rp-lit@test.fr', () => q(`select count(*)::int n from public.presse_vagues`)))[0].n === 1, 'la lecture presse voit les vagues');
  vrai(!!(await erreur('rp-lit@test.fr', () => q(`insert into public.presse_vagues (numero, titre) values (3, 'Interdit')`))), 'la lecture presse ne crée pas de vague');
  vrai((await comme('rp-rien@test.fr', () => q(`select count(*)::int n from public.presse_vagues`)))[0].n === 0, 'sans la rubrique presse : aucune vague visible');
  vrai(!!(await erreur(null, () => q(`select * from public.presse_vagues`))), 'anon ne lit pas les vagues');
  await comme('rp-ext@test.fr', () => q(`update public.presse_vagues set numero = 4 where id = $1`, [v.id]));
  vrai((await q(`select vague from public.presse_medias where id = $1`, [m.id]))[0].vague === 4, 'renuméroter une vague suit dans les médias');
  await comme('rp-ext@test.fr', () => q(`delete from public.presse_vagues where id = $1`, [v.id]));
  vrai((await q(`select vague from public.presse_medias where id = $1`, [m.id]))[0].vague === null, 'supprimer une vague garde le média, sans vague');
  vrai((await q(`select count(*)::int n from public.journal where section = 'presse_vagues'`))[0].n >= 1, 'vagues journalisées');
  await db.exec(`delete from public.presse_medias where nom = 'Média test'`);
}
