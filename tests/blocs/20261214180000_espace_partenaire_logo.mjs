// Espace partenaire : logo de la fiche (migration 20261214180000_espace_partenaire_logo). Partenaire fictif, retiré à la fin.
export default async function ({ q, comme, vrai }) {
  console.log('\nEspace partenaire, logo (20261214180000)');
  await q(`insert into public.partenaires (slug, nom, statut, donnees, emails_acces, acces_ouvert) values
           ('el-logo', 'Logo Essai', 'signe', '{"logo":"https://enjoylife.b-cdn.net/x.png"}', array['logo@essai.fr'], true),
           ('el-faux', 'Faux Essai', 'signe', '{"logo":"javascript:alert(1)"}', array['faux@essai.fr'], true)`);
  vrai((await comme('logo@essai.fr', () => q(`select public.partenaire_espace_lire() r`)))[0].r.partenaire.logo === 'https://enjoylife.b-cdn.net/x.png', 'logo https transmis');
  vrai((await comme('faux@essai.fr', () => q(`select public.partenaire_espace_lire() r`)))[0].r.partenaire.logo === null, 'adresse douteuse jamais transmise');
  await q(`delete from public.partenaires where slug in ('el-logo', 'el-faux')`);
}
