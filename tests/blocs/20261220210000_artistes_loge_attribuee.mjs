// Loge attribuée à un artiste, distincte de ce qu'il demande (migration 20261220210000_artistes_loge_attribuee).
// Données fictives (loges T-L…, artiste « artiste-a » du jeu de test) ; base remise dans l'état trouvé.
export default async function ({ q, comme, erreur, vrai }) {
  console.log('\nArtistes : loge attribuée sur le plan (20261220210000)');
  const artA = (await q(`select id from public.artistes where slug = 'artiste-a'`))[0].id;
  const [avant] = await q(`select loge, loge_num, repas from public.artistes_logistique where artiste_id = $1`, [artA]);
  const ligne = async () => (await q(`select loge, loge_num from public.artistes_logistique where artiste_id = $1`, [artA]))[0];
  try {
    await q(`insert into public.emplacements (num, hall, type, libelle) values ('T-L1', 'A', 'loge', 'Loge essai'), ('T-L2', 'A', 'loge', 'Loge essai 2'), ('T-B9', 'B', 'exposant', 'Stand essai')`);
    await q(`insert into public.artistes_logistique (artiste_id, loge) values ($1, 'privée, 3 personnes') on conflict (artiste_id) do update set loge = excluded.loge`, [artA]);

    vrai(!(await erreur('logi@test.fr', () => q(`update public.artistes_logistique set loge_num = ' t-l1 ' where artiste_id = $1`, [artA]))), 'chargé des artistes : attribue une loge du plan');
    let L = await ligne();
    vrai(L.loge_num === 'T-L1' && L.loge === 'privée, 3 personnes', 'loge attribuée écrite en majuscules, la demande de l\'artiste reste intacte');
    { const e = await erreur('logi@test.fr', () => q(`update public.artistes_logistique set loge_num = 'T-L7' where artiste_id = $1`, [artA]));
      vrai(!!e && e.includes('n\'existe pas sur le plan'), 'loge absente du plan : refusée'); }
    vrai(!!(await erreur('logi@test.fr', () => q(`update public.artistes_logistique set loge_num = 'T-B9' where artiste_id = $1`, [artA]))), 'un stand exposant n\'est pas une loge : refusé');
    vrai(!!(await erreur('logi-lit@test.fr', () => q(`update public.artistes_logistique set loge_num = 'T-L2' where artiste_id = $1 returning 1`, [artA]).then(r => { if (!r.length) throw new Error('aucune ligne'); }))), 'lecture seule : n\'attribue pas de loge');
    vrai((await comme('vide@test.fr', () => q(`select loge_num from public.artistes_logistique`))).length === 0, 'sans accès : ne voit pas les loges attribuées');
    vrai(!(await erreur('art@test.fr', () => q(`update public.artistes_logistique set loge_num = 'T-L2' where artiste_id = $1`, [artA]))) && (await ligne()).loge_num === 'T-L2', 'rubrique artistes : change la loge');
    vrai(!(await erreur('logi@test.fr', () => q(`update public.artistes_logistique set loge_num = '' where artiste_id = $1`, [artA]))) && (await ligne()).loge_num === null, 'loge vidée : redevient « pas encore attribuée »');

    // Plan republié sans la loge : l'attribution reste, une autre modification de la fiche passe toujours
    await q(`update public.artistes_logistique set loge_num = 'T-L2' where artiste_id = $1`, [artA]);
    await q(`delete from public.emplacements where num = 'T-L2'`);
    vrai(!(await erreur('logi@test.fr', () => q(`update public.artistes_logistique set repas = 'Repas chaud' where artiste_id = $1`, [artA]))) && (await ligne()).loge_num === 'T-L2', 'loge retirée du plan : l\'attribution reste, la fiche se modifie toujours');
  } finally {
    if (avant) await q(`update public.artistes_logistique set loge = $2, repas = $3, loge_num = $4 where artiste_id = $1`, [artA, avant.loge, avant.repas, avant.loge_num]);
    else await q(`delete from public.artistes_logistique where artiste_id = $1`, [artA]);
    await q(`delete from public.emplacements where num in ('T-L1', 'T-L2', 'T-B9')`);
  }
}
