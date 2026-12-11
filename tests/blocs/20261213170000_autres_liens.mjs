// Ma communication (20261213170000) : liens en plus (LinkedIn, YouTube, Pinterest, autre), facultatifs
export default async function ({ q, comme, vrai, A }) {
  console.log('\nAutres liens de communication (20261213170000)');
  const enreg = (d) => comme('a@test.fr', () => q(`select public.espace_enregistrer('communication', $1)`, [JSON.stringify(d)]));
  await enreg({ autres_liens: [
    { type: 'linkedin', url: 'https://www.linkedin.com/company/exemple' },
    { type: 'youtube', url: 'https://youtube.com/@exemple' },
    { type: 'pirate', url: 'https://exemple.fr/blog' },
    { type: 'autre', url: 'javascript:alert(1)' },
    { type: 'autre', url: '' },
    { type: 'pinterest', url: 'https://pinterest.fr/exemple' },
    { type: 'autre', url: 'https://cinquieme.fr' }] });
  const l = (await q(`select autres_liens from public.exposants where id = $1`, [A.id]))[0].autres_liens;
  vrai(l.length === 4, '4 liens au plus, lignes vides et adresses non web ignorées');
  vrai(l[0].type === 'linkedin' && l[2].type === 'autre' && l[3].type === 'pinterest', 'types connus gardés, type inconnu ramené à « autre »');
  vrai(!l.some((x) => /javascript/.test(x.url)), 'une adresse javascript: est refusée');
  const pub = (await q(`select prive.contenu_public($1) c`, [A.id]))[0].c;
  vrai(Array.isArray(pub.autres_liens) && pub.autres_liens.length === 4, 'les liens passent dans la fiche publique');
  await enreg({ instagram: '@exemple' });
  vrai((await q(`select jsonb_array_length(autres_liens) n from public.exposants where id = $1`, [A.id]))[0].n === 4, 'enregistrer sans la clé ne vide pas les liens');
  await enreg({ autres_liens: [] });
}
