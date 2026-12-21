// Espace partenaire : téléchargement des fichiers partagés (migration 20261221190000_espace_partenaire_telechargement).
// Partenaires, comptes et fichiers fictifs ; base remise en l'état.
export default async function ({ q, comme, vrai }) {
  console.log('\nEspace partenaire : téléchargement des fichiers partagés (20261221190000)');
  await q(`insert into public.partenaires (slug, nom, statut) values ('tl-alpha', 'Alpha Essai', 'negociation'), ('tl-beta', 'Beta Essai', 'negociation')`);
  const [A, B] = (await q(`select id from public.partenaires where slug in ('tl-alpha', 'tl-beta') order by slug`)).map(x => x.id);
  await comme('admin@test.fr', () => q(`update public.partenaires set emails_acces = array['tl@alpha.fr'], acces_ouvert = true where id = $1`, [A]));
  await comme('admin@test.fr', () => q(`update public.partenaires set emails_acces = array['tl@beta.fr'], acces_ouvert = true where id = $1`, [B]));
  const f = (p, n) => `partenaires/${p}/${n}`;
  await q(`insert into public.association_docs (categorie, titre, partenaire_id, chemin, type_mime, partage) values
    ('autre', 'Partagé A', $1, $3, 'application/pdf', true),
    ('autre', 'Interne A', $1, $4, 'application/pdf', false),
    ('autre', 'Partagé B', $2, $5, 'application/pdf', true)`, [A, B, f(A, 'partage.pdf'), f(A, 'interne.pdf'), f(B, 'partage.pdf')]);
  await q(`insert into storage.objects (bucket_id, name) values ('association', $1), ('association', $2), ('association', $3), ('association', 'contrat/statuts.pdf')`,
          [f(A, 'partage.pdf'), f(A, 'interne.pdf'), f(B, 'partage.pdf')]);
  const voit = async e => (await comme(e, () => q(`select name from storage.objects where bucket_id = 'association' order by name`))).map(o => o.name);

  let v = await voit('tl@alpha.fr');
  vrai(v.length === 1 && v[0] === f(A, 'partage.pdf'), 'le partenaire télécharge le fichier partagé avec lui, et lui seul');
  vrai(!v.includes(f(A, 'interne.pdf')), 'un fichier de sa fiche non partagé reste caché');
  vrai(!v.includes(f(B, 'partage.pdf')), 'le fichier partagé avec un autre partenaire reste caché');
  vrai((await comme('tl@alpha.fr', () => q(`select count(*)::int n from public.association_docs`)))[0].n === 0, 'le partenaire ne lit toujours aucune ligne de association_docs');
  vrai((await voit('tl@beta.fr')).join() === f(B, 'partage.pdf'), 'l\'autre partenaire ne voit que le sien');

  await q(`update public.association_docs set partage = false where chemin = $1`, [f(A, 'partage.pdf')]);
  vrai((await voit('tl@alpha.fr')).length === 0, 'partage décoché : plus de téléchargement');
  await q(`update public.association_docs set partage = true where chemin = $1`, [f(A, 'partage.pdf')]);
  await comme('admin@test.fr', () => q(`update public.partenaires set acces_ouvert = false where id = $1`, [A]));
  vrai((await voit('tl@alpha.fr')).length === 0, 'espace fermé : plus de téléchargement');
  vrai((await voit('inconnu@test.fr')).length === 0, 'adresse inconnue : rien');
  vrai((await comme(null, () => q(`select count(*)::int n from storage.objects where bucket_id = 'association'`).catch(() => [{ n: 0 }])))[0].n === 0, 'anon : rien');
  const voitAdmin = await voit('admin@test.fr');
  const nos = [f(A, 'partage.pdf'), f(A, 'interne.pdf'), f(B, 'partage.pdf'), 'contrat/statuts.pdf'];
  vrai(nos.every(n => voitAdmin.includes(n)), 'l\'équipe (admin) voit toujours tous ces fichiers, partagés ou non');

  // (voitAdmin lu avant la remise en l'état)
  // Remise en l'état
  await q(`delete from storage.objects where bucket_id = 'association' and (name like 'partenaires/' || $1 || '/%' or name like 'partenaires/' || $2 || '/%' or name = 'contrat/statuts.pdf')`, [A, B]);
  await q(`delete from public.association_docs where partenaire_id in ($1, $2)`, [A, B]);
  await q(`delete from public.partenaires where id in ($1, $2)`, [A, B]);
}
