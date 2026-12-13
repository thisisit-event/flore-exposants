// Paiements des exposants (20261214070000) : droits, report sur la fiche, lecture par l'exposant, factures privées.
export default async function ({ db, q, comme, erreur, vrai, A }) {
  console.log('\nPaiements des exposants (20261214070000)');
  await q(`delete from public.exposants where slug = 'paie-b'`);
  const [B] = await q(`insert into public.exposants (slug, emails_acces, nom_affiche, acces_ouvert) values ('paie-b', array['paieb@test.fr'], 'Stand paiement B', true) returning id`);
  await q(`delete from public.paiements where exposant_id in ($1, $2)`, [A.id, B.id]);
  const avant = (await q(`select facture_ticket, facture_options, place_confirmee_le from public.exposants where id = $1`, [A.id]))[0];
  await q(`update public.exposants set facture_ticket = 'a_faire', facture_options = 'a_faire' where id = $1`, [A.id]);

  // Droits : ni l'exposant, ni le comité, ni un anonyme
  vrai(!!await erreur('a@test.fr', () => q(`insert into public.paiements (exposant_id, objet, montant_ht) values ($1, 'emplacement', 99)`, [A.id])), 'l\'exposant ne crée pas de paiement');
  vrai(!!await erreur('a@test.fr', () => q(`update public.paiements set statut = 'paye'`)) || (await comme('a@test.fr', () => q(`select count(*)::int n from public.paiements`)))[0].n === 0, 'l\'exposant ne lit ni ne modifie la table');
  vrai(!!await erreur(null, () => q(`select * from public.paiements`)), 'un anonyme n\'y a pas accès');
  const lusComite = await comme('comite@test.fr', () => q(`select count(*)::int n from public.paiements`)).catch(() => [{ n: 0 }]);
  vrai(lusComite[0].n === 0, 'le comité ne voit pas les paiements');

  // Autoriser : l'auteur et la date sont posés par la base
  const [p] = await comme('admin@test.fr', () => q(`insert into public.paiements (exposant_id, objet, montant_ht, autorise_par) values ($1, 'emplacement', 99, 'pirate@x.fr') returning *`, [A.id]));
  vrai(p.statut === 'autorise' && p.autorise_par === 'admin@test.fr', 'paiement autorisé, auteur = compte connecté');
  vrai(!!await erreur('admin@test.fr', () => q(`insert into public.paiements (exposant_id, objet, montant_ht) values ($1, 'emplacement', 99)`, [A.id])), 'un seul paiement d\'emplacement en cours par exposant');

  // À régler : il faut une facture ou un lien ; la facture reste dans le dossier de l'exposant
  vrai(!!await erreur('admin@test.fr', () => q(`update public.paiements set statut = 'a_regler' where id = $1`, [p.id])), 'pas « à régler » sans facture ni lien');
  vrai(!!await erreur('admin@test.fr', () => q(`update public.paiements set facture_chemin = $2 where id = $1`, [p.id, `${B.id}/facture/f.pdf`])), 'facture refusée hors du dossier de l\'exposant');
  vrai(!!await erreur('admin@test.fr', () => q(`update public.paiements set lien_paiement = 'javascript:alert(1)' where id = $1`, [p.id])), 'lien de paiement : https seulement');
  await comme('admin@test.fr', () => q(`update public.paiements set statut = 'a_regler', facture_chemin = $2, facture_numero = 'F-2027-001', lien_paiement = 'https://app.pennylane.com/lien/abc' where id = $1`, [p.id, `${A.id}/facture/F-2027-001.pdf`]));
  let e = (await q(`select facture_ticket, place_confirmee_le from public.exposants where id = $1`, [A.id]))[0];
  vrai(e.facture_ticket === 'envoyee' && !e.place_confirmee_le, 'facture déposée : « envoyée » sur la fiche, place pas encore confirmée');

  // L'exposant voit sa facture et le lien, sans note interne ni auteur
  await comme('admin@test.fr', () => q(`update public.paiements set note_interne = 'secret' where id = $1`, [p.id]));
  let f = (await comme('a@test.fr', () => q(`select public.espace_lire() f`)))[0].f;
  let vu = (f.paiements || [])[0] || {};
  vrai(vu.lien_paiement === 'https://app.pennylane.com/lien/abc' && vu.facture_numero === 'F-2027-001', 'l\'exposant voit sa facture et son lien');
  vrai(!('note_interne' in vu) && !('autorise_par' in vu) && !('paye_par' in vu), 'ni note interne ni auteur côté exposant');
  const fb = (await comme('paieb@test.fr', () => q(`select public.espace_lire() f`)))[0].f;
  vrai(!(fb.paiements || []).length, 'un autre exposant ne voit rien');

  // Payé : la place se confirme toute seule, le lien disparaît côté exposant
  const [pp] = await comme('admin@test.fr', () => q(`update public.paiements set statut = 'paye', moyen = 'carte', paye_par = 'pirate@x.fr' where id = $1 returning *`, [p.id]));
  vrai(pp.paye_le && pp.paye_par === 'admin@test.fr', 'payé : date et auteur posés par la base');
  e = (await q(`select facture_ticket, place_confirmee_le from public.exposants where id = $1`, [A.id]))[0];
  vrai(e.facture_ticket === 'payee' && !!e.place_confirmee_le, 'payé : place confirmée automatiquement');
  f = (await comme('a@test.fr', () => q(`select public.espace_lire() f`)))[0].f;
  vu = f.paiements[0];
  vrai(vu.statut === 'paye' && !vu.lien_paiement && f.place_confirmee === true, 'côté exposant : payé, plus de lien, place confirmée');

  // Options : même chemin, sur facture_options
  const [po] = await comme('admin@test.fr', () => q(`insert into public.paiements (exposant_id, objet, montant_ht, lignes, statut, lien_paiement) values ($1, 'options', 150, '[{"libelle":"Électricité 3 kW","quantite":1,"prix_ht":150}]', 'a_regler', 'https://app.pennylane.com/lien/opt') returning *`, [A.id]));
  vrai((await q(`select facture_options from public.exposants where id = $1`, [A.id]))[0].facture_options === 'envoyee', 'options : « envoyée » sur la fiche');

  // Remboursé : la place n'est plus confirmée
  await comme('admin@test.fr', () => q(`update public.paiements set statut = 'rembourse' where id = $1`, [p.id]));
  e = (await q(`select facture_ticket, place_confirmee_le from public.exposants where id = $1`, [A.id]))[0];
  vrai(e.facture_ticket === 'a_faire' && !e.place_confirmee_le, 'remboursé : la place n\'est plus confirmée');

  // L'exposant ne peut pas supprimer une facture de son dossier
  const pol = (await q(`select qual from pg_policies where schemaname = 'storage' and policyname = 'flore_exposant_supprime_dans_son_dossier'`))[0].qual;
  vrai(pol.includes("'facture'"), 'l\'exposant ne supprime jamais une facture');

  await q(`delete from public.paiements where exposant_id in ($1, $2)`, [A.id, B.id]);
  await q(`update public.exposants set facture_ticket = $2, facture_options = $3 where id = $1`, [A.id, avant.facture_ticket, avant.facture_options]);
  await q(`update public.exposants set place_confirmee_le = $2 where id = $1`, [A.id, avant.place_confirmee_le]);
  await q(`delete from public.exposants where id = $1`, [B.id]);
  void po;
}
