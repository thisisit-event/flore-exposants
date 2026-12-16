// Jeu concours FLORE x Schär (migration 20261216100000_jeu_flore_schar). Adresses fictives ; base remise en l'état.
export default async function ({ q, comme, erreur, vrai }) {
  console.log('\nJeu concours FLORE x Schär (20261216100000)');
  const anon = f => comme(null, f);
  const anonErreur = async f => { try { await anon(f); return null; } catch (e) { return e; } };
  for (const [m, r, n] of [['jeu-part@test.fr', 'partenaires', 'ecriture'], ['jeu-lect@test.fr', 'partenaires', 'lecture'], ['jeu-expo@test.fr', 'exposants', 'ecriture']]) {
    await q(`insert into public.membres (email, nom) values ($1, 'Essai')`, [m]);
    await q(`insert into public.acces (email, rubrique, niveau) values ($1, $2, $3)`, [m, r, n]);
  }
  const participer = (mail, o = {}) => q(`select public.jeu_participer($1, $2, $3, $4, $5, $6, $7, $8) r`,
    [mail, o.prenom ?? 'Camille', o.nom ?? 'Essai', o.cp ?? '01000', o.reglement ?? true, o.schar ?? false, o.flore ?? false, o.origine ?? null]);

  vrai((await q(`select jeu_schar_ouvert o from public.parametres`))[0].o === false, 'jeu fermé par défaut');
  vrai(!!(await anonErreur(() => participer('camille@jeu.test'))), 'fermé : un visiteur ne peut pas participer');
  await q(`update public.parametres set jeu_schar_ouvert = true`);
  vrai((await anon(() => participer('Camille@Jeu.test', { schar: true, origine: 'schar' })))[0].r.ok, 'ouvert : un visiteur participe');
  let c = (await q(`select * from public.jeu_participations where email = 'camille@jeu.test'`))[0];
  vrai(c && c.accord_schar && c.accord_schar_le && c.accord_schar_texte.includes('Dr. Schär France') && !c.accord_flore && c.origine === 'schar' && c.reglement_version === 'v1',
    'accord Schär daté avec son texte, accord FLORE absent, provenance notée');
  await anon(() => participer('camille@jeu.test', { schar: false, flore: true }));
  c = (await q(`select * from public.jeu_participations where email = 'camille@jeu.test'`));
  vrai(c.length === 1 && c[0].accord_schar && c[0].accord_flore, 'une seule participation par adresse ; un accord donné n\'est pas retiré par une nouvelle participation');
  vrai(!!(await anonErreur(() => participer('sans-reglement@jeu.test', { reglement: false }))), 'règlement non accepté : refusé');
  vrai(!!(await anonErreur(() => participer('pas-une-adresse'))), 'adresse illisible refusée');
  vrai(!!(await anonErreur(() => participer('<img/src=x>@jeu.test'))), 'adresse avec < > refusée');
  vrai(!!(await anonErreur(() => participer('x@jeu.test', { prenom: '<b>' }))), 'balise refusée');
  vrai(!!(await anonErreur(() => participer('y@jeu.test', { cp: '!!' }))), 'code postal illisible refusé');
  vrai(!!(await anonErreur(() => participer('z@jeu.test', { prenom: '' }))), 'prénom obligatoire');
  await anon(() => participer('orig@jeu.test', { origine: '<x>' }));
  vrai((await q(`select origine from public.jeu_participations where email = 'orig@jeu.test'`))[0].origine === null, 'provenance illisible ignorée, participation gardée');
  vrai(!!(await anonErreur(() => q(`select * from public.jeu_participations`))), 'un visiteur ne lit pas les participations');
  vrai(!!(await anonErreur(() => q(`insert into public.jeu_participations (email, prenom, nom, code_postal, reglement_version) values ('d@jeu.test', 'A', 'B', '01000', 'v1')`))), 'un visiteur n\'écrit pas dans la table');
  vrai(!!(await anonErreur(() => q(`select * from public.jeu_transmissibles_schar()`))), 'un visiteur ne lit pas la liste Schär');

  // Lecture et gestion : partenaires en écriture seulement
  vrai((await comme('jeu-lect@test.fr', () => q(`select 1 from public.jeu_participations`))).length === 0, 'Partenaires (lecture) ne voit rien');
  vrai((await comme('jeu-expo@test.fr', () => q(`select 1 from public.jeu_participations`))).length === 0, 'autre rubrique : rien');
  vrai((await comme('jeu-part@test.fr', () => q(`select 1 from public.jeu_participations`))).length === 2, 'Partenaires (écriture) voit les participations');
  const liste = await comme('jeu-part@test.fr', () => q(`select * from public.jeu_transmissibles_schar()`));
  vrai(liste.length === 1 && liste[0].email === 'camille@jeu.test', 'liste Schär : seulement les accords Schär');
  vrai(!!(await erreur('jeu-part@test.fr', () => q(`update public.jeu_participations set accord_schar = true where email = 'orig@jeu.test'`))), 'un accord ne se crée pas à la main');
  await comme('jeu-part@test.fr', () => q(`update public.jeu_participations set gagnant_tirage = '2027-02' where email = 'orig@jeu.test'`));
  vrai((await q(`select gagnant_tirage g from public.jeu_participations where email = 'orig@jeu.test'`))[0].g === '2027-02', 'tirage noté');
  vrai(!!(await erreur('jeu-lect@test.fr', () => q(`select public.jeu_retirer_accord('camille@jeu.test', 'schar')`))), 'lecture seule : pas de retrait');
  await comme('jeu-part@test.fr', () => q(`select public.jeu_retirer_accord('camille@jeu.test', 'schar')`));
  c = (await q(`select * from public.jeu_participations where email = 'camille@jeu.test'`))[0];
  vrai(!c.accord_schar && c.retrait_schar_le && c.accord_schar_texte && c.accord_schar_le && c.accord_flore, 'retrait de l\'accord Schär daté, preuve de l\'accord gardée, accord FLORE gardé');
  await anon(() => participer('camille@jeu.test', { schar: true }));
  vrai(!(await q(`select accord_schar a from public.jeu_participations where email = 'camille@jeu.test'`))[0].a, 'après un retrait, une nouvelle participation ne rallume pas l\'accord Schär');
  vrai(!!(await erreur('jeu-part@test.fr', () => q(`update public.jeu_participations set retrait_schar_le = null where email = 'camille@jeu.test'`))), 'une date de retrait ne s\'efface pas à la main');
  vrai((await comme('jeu-part@test.fr', () => q(`select * from public.jeu_transmissibles_schar()`))).length === 0, 'après retrait : plus dans la liste Schär');
  await comme('jeu-part@test.fr', () => q(`delete from public.jeu_participations where email = 'orig@jeu.test'`));
  vrai((await q(`select 1 from public.jeu_participations where email = 'orig@jeu.test'`)).length === 0, 'effacement à la demande');
  await anon(() => participer('orig@jeu.test', { schar: true, flore: true }));
  const re = (await q(`select accord_schar, accord_flore from public.jeu_participations where email = 'orig@jeu.test'`))[0];
  vrai(re && !re.accord_schar && !re.accord_flore, 'adresse effacée : elle peut rejouer, mais ses accords ne se rallument pas (liste d\'opposition)');
  vrai(!!(await anonErreur(() => q(`select * from public.jeu_oppositions`))), 'un visiteur ne lit pas la liste d\'opposition');
  await anon(() => participer('formule@jeu.test', { prenom: '=1+1', schar: true }));
  const fo = (await comme('jeu-part@test.fr', () => q(`select prenom from public.jeu_transmissibles_schar() where email = 'formule@jeu.test'`)))[0];
  vrai(fo && fo.prenom === "'=1+1", 'export Schär : une formule de tableur est neutralisée');

  // Débit par visiteur : 5 envois par heure et par connexion
  await q(`select set_config('request.headers', '{"cf-connecting-ip":"203.0.113.7"}', false)`);
  for (let k = 0; k < 5; k++) await anon(() => participer('debit' + k + '@jeu.test'));
  vrai(!!(await anonErreur(() => participer('debit5@jeu.test'))), 'débit : 6e envoi de la même connexion en une heure refusé');
  vrai((await q(`select count(*)::int n from public.jeu_debit`))[0].n === 5 && !(await q(`select 1 from public.jeu_debit where ip_empreinte like '%203.0.113%'`)).length, 'débit : IP gardée seulement en empreinte');
  await q(`select set_config('request.headers', '{"cf-connecting-ip":"198.51.100.4"}', false)`);
  vrai((await anon(() => participer('debit6@jeu.test')))[0].r.ok, 'débit : une autre connexion participe');
  await q(`select set_config('request.headers', '', false)`);

  // Remise en l'état
  await q(`update public.parametres set jeu_schar_ouvert = false`);
  vrai(!!(await anonErreur(() => participer('apres@jeu.test'))), 'refermé : plus de participation');
  await q(`delete from public.jeu_participations`);
  await q(`delete from public.jeu_oppositions`);
  await q(`delete from public.jeu_debit`);
  await q(`delete from public.acces where email in ('jeu-part@test.fr', 'jeu-lect@test.fr', 'jeu-expo@test.fr')`);
  await q(`delete from public.membres where email in ('jeu-part@test.fr', 'jeu-lect@test.fr', 'jeu-expo@test.fr')`);
}
