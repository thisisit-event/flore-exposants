// Espace Ainterexpo : rayons « espaces » et « scene » (20261213090000)
export default async function ({ db, q, comme, erreur, vrai }) {
  console.log('\nEspace Ainterexpo : rayons espaces et scène (20261213090000)');
  await db.exec(`
    insert into public.membres (email, nom, fonction) values ('ray-site@test.fr', 'Site rayons', 'Exploitation du site');
    insert into public.acces (email, rubrique, niveau) values ('ray-site@test.fr', 'ainterexpo', 'ecriture');
  `);
  const essai = async (sql) => { try { await db.exec(sql); return true; } catch (e) { return false; } };
  vrai(await essai(`insert into public.ainterexpo_articles (code, categorie, libelle, unite) values ('ray_hall', 'espaces', 'Hall', 'jour')`), 'rayon espaces accepté');
  vrai(await essai(`insert into public.ainterexpo_articles (code, categorie, libelle, unite) values ('ray_scene', 'scene', 'Scène', 'm2')`), 'rayon scène accepté');
  vrai(!!(await erreur(null, () => q(`insert into public.ainterexpo_articles (code, categorie, libelle) values ('ray_x', 'boutique', 'Inconnu')`))), 'rayon inconnu toujours refusé');
  const a = (await comme('ray-site@test.fr', () => q(`select (public.ainterexpo_article_ajouter('scene', 'Proscénium', null, 'forfait')).*`)))[0];
  vrai(a && a.categorie === 'scene' && a.statut === 'propose_ainterexpo', 'le site ajoute une option dans le rayon scène');
  await db.exec(`delete from public.ainterexpo_articles where code in ('ray_hall', 'ray_scene') or libelle = 'Proscénium';`);
}
