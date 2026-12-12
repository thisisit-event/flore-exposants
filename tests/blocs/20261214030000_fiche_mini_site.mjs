// Fiche mini-site (20261214030000) : photo par produit, couverture, couleur, lieu toute l'année, accord Guide
export default async function ({ q, comme, erreur, vrai, A, B }) {
  console.log('\nFiche mini-site : photos produit, couverture, couleur, lieu (20261214030000)');
  const enreg = (section, d) => comme('a@test.fr', () => q(`select public.espace_enregistrer($1, $2)`, [section, JSON.stringify(d)]));

  // Fichiers : A dépose dans ses nouvelles rubriques, jamais chez B
  const couv = `${A.id}/couverture/c.jpg`, ph = `${A.id}/produit/p.jpg`;
  vrai((await erreur('a@test.fr', () => q(`insert into storage.objects (bucket_id, name) values ('exposants', $1)`, [couv]))) === null, 'A envoie sa couverture dans son dossier');
  vrai((await erreur('a@test.fr', () => q(`insert into storage.objects (bucket_id, name) values ('exposants', $1)`, [ph]))) === null, 'A envoie une photo produit dans son dossier');
  vrai((await erreur('a@test.fr', () => q(`insert into storage.objects (bucket_id, name) values ('exposants', $1)`, [`${B.id}/produit/x.jpg`]))) !== null, 'A ne peut pas envoyer une photo produit chez B');
  const docC = (await enreg('document_ajouter', { type: 'couverture', chemin: couv }))[0].espace_enregistrer.document_id;
  const docP = (await enreg('document_ajouter', { type: 'produit', chemin: ph }))[0].espace_enregistrer.document_id;
  vrai(!!docC && !!docP, 'couverture et photo produit enregistrées');
  await q(`insert into storage.objects (bucket_id, name) values ('exposants', $1)`, [`${A.id}/couverture/c2.jpg`]);
  vrai((await erreur('a@test.fr', () => enreg('document_ajouter', { type: 'couverture', chemin: `${A.id}/couverture/c2.jpg` }))) !== null, 'une seule couverture');
  // Document de B pour vérifier qu'on ne peut pas l'attacher à un produit de A
  const autre = (await q(`select id from public.exposants where id <> $1 limit 1`, [A.id]))[0]?.id;
  vrai(!!autre, 'un autre exposant existe pour le contrôle');
  const docB = (await q(`insert into public.documents (exposant_id, type, chemin) values ($1, 'produit', $2) returning id`, [autre, `${autre}/produit/b.jpg`]))[0].id;

  // Communication : couleur, point, lieu, accord
  await enreg('communication', {
    autorisation_visuels: true, couleur_fiche: ' #2F6B55 ', couverture_point: '30% 70%', guide_accord: true,
    lieu_physique: { type: 'boutique', nom: 'La Fournée', adresse: '12 rue Fictive', code_postal: '69000', ville: 'Lyon',
                     google_maps: 'https://maps.app.goo.gl/abc123', horaires: 'lundi 8h', pirate: 'x' } });
  let e = (await q(`select couleur_fiche, couverture_point, lieu_physique, guide_accord from public.exposants where id = $1`, [A.id]))[0];
  vrai(e.couleur_fiche === '#2f6b55' && e.couverture_point === '30% 70%' && e.guide_accord === true, 'couleur, point et accord Guide enregistrés');
  vrai(e.lieu_physique.adresse === '12 rue Fictive' && e.lieu_physique.google_maps === 'https://maps.app.goo.gl/abc123', 'adresse et lien Google Maps gardés');
  vrai(!('horaires' in e.lieu_physique) && !('pirate' in e.lieu_physique), 'aucun horaire ni champ inconnu stocké');
  await enreg('communication', { couleur_fiche: 'red', couverture_point: '300% 0%',
    lieu_physique: { type: 'casino', adresse: '1 rue', google_maps: 'https://exemple.fr/maps/x' } });
  e = (await q(`select couleur_fiche, couverture_point, lieu_physique from public.exposants where id = $1`, [A.id]))[0];
  vrai(e.couleur_fiche === null && e.couverture_point === null, 'couleur et point invalides ignorés');
  vrai(!('type' in e.lieu_physique) && !('google_maps' in e.lieu_physique), 'type inconnu et lien hors Google Maps refusés');
  let refus = false; try { await q(`update public.exposants set couleur_fiche = 'rouge' where id = $1`, [A.id]); } catch (x) { refus = true; }
  vrai(refus, 'la base refuse une couleur mal formée');

  // Produits : photo de A acceptée, photo de B ignorée
  await enreg('produits', { produits: [
    { nom: 'Cookie', sans_gluten: true, source: 'certifie_afdiag', photo_document: docP },
    { nom: 'Tarte', sans_gluten: true, photo_document: docB }] });
  let l = await q(`select nom, photo_document from public.produits where exposant_id = $1 order by ordre`, [A.id]);
  vrai(l[0].photo_document === docP, 'photo produit attachée');
  vrai(l[1].photo_document === null, 'la photo d\'un autre exposant est ignorée');
  const idCookie = (await q(`select id from public.produits where exposant_id = $1 and nom = 'Cookie'`, [A.id]))[0].id;
  await enreg('produits', { produits: [{ id: idCookie, nom: 'Cookie', sans_gluten: true, source: 'certifie_afdiag' }] });
  vrai((await q(`select photo_document from public.produits where id = $1`, [idCookie]))[0].photo_document === docP, 'enregistrer sans la clé garde la photo');

  // Fiche publique
  await enreg('communication', { couleur_fiche: '#2f6b55', lieu_physique: { type: 'boutique', adresse: '12 rue Fictive', ville: 'Lyon' } });
  const pub = (await q(`select prive.contenu_public($1) c`, [A.id]))[0].c;
  vrai(pub.couleur === '#2f6b55' && pub.lieu_physique.adresse === '12 rue Fictive', 'couleur et lieu dans la fiche publique');
  vrai(pub.produits[0].source === 'certifie_afdiag' && pub.produits[0].photo === docP, 'certification AFDIAG et photo produit dans la fiche publique');
  vrai(pub.visuels.some((v) => v.type === 'couverture' && v.document === docC), 'couverture dans les visuels publics');
  await enreg('communication', { autorisation_visuels: false });
  const pub2 = (await q(`select prive.contenu_public($1) c`, [A.id]))[0].c;
  vrai(!pub2.produits[0].photo && pub2.visuels.length === 0, 'sans autorisation des visuels : aucune photo publiée');

  // Remise en état
  await enreg('produits', { produits: [] });
  await enreg('communication', { couleur_fiche: '', couverture_point: '', lieu_physique: {}, guide_accord: false });
  await q(`delete from public.documents where id in ($1, $2, $3)`, [docC, docP, docB]);
  await q(`delete from storage.objects where name like $1 or name like $2`, [`${A.id}/couverture/%`, `${A.id}/produit/%`]);
}
