// Tests de la base FLORE espace exposant sur PGlite (Postgres en local), avec des bouchons Supabase.
import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import path from 'node:path';

const MIG = process.argv[2];
const db = new PGlite();
let ok = 0, ko = 0;
const vrai = (cond, msg) => { if (cond) { ok++; console.log('  OK  ' + msg); } else { ko++; console.log('  ÉCHEC ' + msg); } };

// --- Bouchons Supabase : rôles, auth.jwt(), storage ---
await db.exec(`
  create role anon nologin; create role authenticated nologin; create role supabase_auth_admin nologin; create role service_role nologin bypassrls;
  grant usage on schema public to anon, authenticated;
  -- Comme le projet réel : aucun droit automatique sur les nouvelles tables
  create schema auth; grant usage on schema auth to anon, authenticated, supabase_auth_admin;
  create function auth.jwt() returns jsonb language sql stable as $$
    select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
  grant execute on function auth.jwt() to anon, authenticated, supabase_auth_admin;
  create schema storage; grant usage on schema storage to anon, authenticated;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid);
  alter table storage.objects enable row level security;
  grant all on storage.objects to authenticated;
  create function storage.foldername(name text) returns text[] language sql immutable as $$
    select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
  grant execute on function storage.foldername(text) to authenticated;
`);

// --- Migrations ---
for (const f of fs.readdirSync(MIG).filter(f => f.endsWith('.sql')).sort()) {
  try { await db.exec(fs.readFileSync(path.join(MIG, f), 'utf8')); console.log('migration OK : ' + f); }
  catch (e) { console.log('MIGRATION EN ERREUR : ' + f + ' : ' + e.message); process.exit(1); }
}

// --- Aides ---
const q = async (sql, params) => (await db.query(sql, params)).rows;
async function comme(email, fn) {           // exécute fn en tant que compte connecté (ou anon si email null)
  await db.exec('begin');
  try {
    if (email) {
      await db.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ email, role: 'authenticated' })]);
      await db.exec('set local role authenticated');
    } else {
      await db.exec('set local role anon');
    }
    const r = await fn();
    await db.exec('commit');
    return r;
  } catch (e) { await db.exec('rollback'); throw e; }
}
async function erreur(email, fn) { try { await comme(email, fn); return null; } catch (e) { return e.message; } }

// --- Données de test (fictives) ---
await db.exec(`
  insert into public.admins (email, nom, role) values ('admin@test.fr', 'Admin', 'admin'), ('comite@test.fr', 'Comité', 'comite');
  insert into public.exposants (slug, emails_acces, nom_affiche, espace, responsable, acces_ouvert) values
    ('test-a', array['A@Test.fr ', 'a2@test.fr'], 'Stand A', 'boutique', 'Alice Martin', true),
    ('test-b', array['b@test.fr'], 'Stand B', 'jardin', 'Bruno Petit', true);
  update public.exposants set membre_comite = 'comite@test.fr' where slug = 'test-b';
  update public.options_catalogue set prix_ht = 50 where code in ('elec_1kw', 'elec_4kw', 'table', 'chaise');
`);
const [A] = await q(`select id, emails_acces from public.exposants where slug='test-a'`);
const [B] = await q(`select id from public.exposants where slug='test-b'`);

console.log('\n1. Normalisation et unicité des adresses');
vrai(JSON.stringify(A.emails_acces) === JSON.stringify(['a2@test.fr', 'a@test.fr']), 'adresses en minuscules, sans espaces');
let m = null; try { await db.exec(`insert into public.exposants (slug, emails_acces) values ('test-c', array['b@test.fr'])`); } catch (e) { m = e.message; }
vrai(m && m.includes('déjà utilisée'), 'une adresse ne peut appartenir qu\'à un seul exposant');
m = null; try { await db.exec(`insert into public.exposants (slug, emails_acces) values ('test-d', array['1@t.fr','2@t.fr','3@t.fr','4@t.fr'])`); } catch (e) { m = e.message; }
vrai(m !== null, '4 adresses refusées');

console.log('\n2. Hook de création de compte');
let [h] = await q(`select public.hook_avant_creation_compte('{"user":{"email":"A@test.fr"}}') r`);
vrai(JSON.stringify(h.r) === '{}', 'adresse d\'exposant acceptée');
[h] = await q(`select public.hook_avant_creation_compte('{"user":{"email":"admin@test.fr"}}') r`);
vrai(JSON.stringify(h.r) === '{}', 'adresse admin acceptée');
[h] = await q(`select public.hook_avant_creation_compte('{"user":{"email":"inconnu@test.fr"}}') r`);
vrai(h.r.error && h.r.error.http_code === 403, 'adresse inconnue refusée (403)');

console.log('\n3. Rôle anon : aucun accès');
for (const t of ['exposants', 'produits', 'documents', 'demandes', 'admins', 'parametres', 'options_catalogue', 'journal', 'vue_suivi']) {
  vrai((await erreur(null, () => q(`select * from public.${t}`))) !== null, `anon ne lit pas ${t}`);
}
vrai((await erreur(null, () => q(`select public.espace_lire()`))) !== null, 'anon ne peut pas appeler espace_lire');

console.log('\n4. Exposant A : lecture de sa fiche seulement');
let r = await comme('a@test.fr', () => q(`select public.espace_lire() f`));
vrai(r[0].f.exposant.slug === 'test-a', 'espace_lire renvoie la fiche A');
vrai(!('note_interne' in r[0].f.exposant) && !('etape' in r[0].f.exposant) && !('membre_comite' in r[0].f.exposant), 'champs internes masqués');
vrai(r[0].f.catalogue.length === 4 && r[0].f.catalogue.every(c => !('cout_ht' in c)), 'catalogue : seulement les options avec prix, sans coût interne');
vrai((await comme('a@test.fr', () => q(`select * from public.exposants`))).length === 0, 'A ne lit aucune ligne de la table exposants en direct');
vrai((await comme('a@test.fr', () => q(`select * from public.produits`))).length === 0, 'A ne lit pas la table produits en direct');
r = await comme('a2@test.fr', () => q(`select public.espace_lire() f`));
vrai(r[0].f.exposant.slug === 'test-a', 'la 2e adresse d\'accès ouvre la même fiche');
r = await comme('inconnu@test.fr', () => q(`select public.espace_lire() f`));
vrai(r[0].f === null, 'adresse non rattachée : fiche nulle');

console.log('\n5. Exposant A : écritures interdites en direct');
let n = await comme('a@test.fr', () => db.query(`update public.exposants set etape='paye', note_interne='x' where id=$1`, [A.id]));
vrai(n.affectedRows === 0, 'A ne peut pas modifier etape ou note_interne en direct');
vrai((await erreur('a@test.fr', () => q(`insert into public.produits (exposant_id, nom) values ($1, 'x')`, [A.id]))) !== null, 'A ne peut pas insérer de produit en direct');
vrai((await erreur('a@test.fr', () => q(`insert into public.journal (qui, action) values ('x','y')`))) !== null, 'A ne peut pas écrire dans le journal');

console.log('\n6. espace_enregistrer');
r = await comme('a@test.fr', () => q(`select public.espace_enregistrer('communication', $1) r`, [{ nom_affiche: 'Biscuits A', texte_court: 'Des biscuits.', etape: 'paye', note_interne: 'pirate' }]));
let [ea] = await q(`select nom_affiche, texte_court, etape, note_interne from public.exposants where id=$1`, [A.id]);
vrai(ea.nom_affiche === 'Biscuits A' && ea.texte_court === 'Des biscuits.', 'communication enregistrée');
vrai(ea.etape !== 'paye' && ea.note_interne === null, 'les champs interdits sont ignorés');
let [eb] = await q(`select nom_affiche from public.exposants where id=$1`, [B.id]);
vrai(eb.nom_affiche === 'Stand B', 'la fiche B n\'est pas touchée');
vrai((await erreur('a@test.fr', () => q(`select public.espace_enregistrer('communication', $1)`, [{ texte_court: 'x'.repeat(301) }]))) !== null, 'texte court > 300 refusé');

m = await erreur('a@test.fr', () => q(`select public.espace_enregistrer('produits', $1)`, [{ atelier_partage: true, produits: [{ nom: 'Cookie', sans_gluten: true, source: 'fait_maison' }] }]));
vrai(m && m.includes('atelier partagé'), 'atelier partagé + sans gluten sans analyse : refusé');
m = await erreur('a@test.fr', () => q(`select public.espace_enregistrer('produits', $1)`, [{ atelier_partage: true, analyse_ou_certification: true, produits: [{ nom: 'Cookie', sans_gluten: true, source: 'fait_maison', allergenes: ['oeufs'] }] }]));
vrai(m === null, 'avec analyse ou certification : accepté');
let [c] = await q(`select couleur_conformite c from public.exposants where id=$1`, [A.id]);
vrai(c.c === 'orange', 'couleur orange (fait maison, atelier partagé)');
await comme('a@test.fr', () => q(`select public.espace_enregistrer('produits', $1)`, [{ atelier_partage: false, analyse_ou_certification: false, declaration_honneur: true, produits: [{ nom: 'Pâtes', sans_gluten: true, sans_lactose: true, source: 'emballe_mention' }] }]));
[c] = await q(`select couleur_conformite c, declaration_le from public.exposants where id=$1`, [A.id]);
vrai(c.c === 'vert' && c.declaration_le !== null, 'couleur verte (emballé), déclaration datée');
vrai((await q(`select count(*)::int n from public.produits where exposant_id=$1`, [A.id]))[0].n === 1, 'la liste de produits remplace l\'ancienne');
m = await erreur('a@test.fr', () => q(`select public.espace_enregistrer('produits', $1)`, [{ produits: [{ nom: 'X', allergenes: ['poison'] }] }]));
vrai(m !== null, 'allergène inconnu refusé');

m = await erreur('a@test.fr', () => q(`select public.espace_enregistrer('options', $1)`, [{ options: [{ code: 'elec_1kw', quantite: 1 }, { code: 'elec_4kw', quantite: 1 }] }]));
vrai(m && m.includes('une seule puissance'), 'deux puissances électriques refusées');
m = await erreur('a@test.fr', () => q(`select public.espace_enregistrer('options', $1)`, [{ options: [{ code: 'eau_froide', quantite: 1 }] }]));
vrai(m !== null, 'option sans prix (masquée) refusée');
m = await erreur('a@test.fr', () => q(`select public.espace_enregistrer('options', $1)`, [{ options: [{ code: 'table', quantite: 9 }] }]));
vrai(m && m.includes('au maximum'), 'quantité au-delà du maximum refusée');
r = await comme('a@test.fr', () => q(`select public.espace_enregistrer('options', $1) r`, [{ options: [{ code: 'elec_4kw', quantite: 1 }, { code: 'table', quantite: 2 }] }]));
vrai(r[0].r.fiche.options.length === 2, 'options enregistrées et renvoyées');

await comme('a@test.fr', () => q(`select public.espace_enregistrer('logistique', $1)`, [{ equipe: [{ prenom: 'Alice', nom: 'Martin' }, { prenom: '', nom: '' }, { prenom: 'Paul', nom: 'Roy' }], vehicules: [{ type: 'Utilitaire', plaque: 'ab-123-cd' }], arrivee: 'samedi_7_9', tel_jour_j: '0600000000' }]));
[ea] = await q(`select equipe, vehicules, arrivee from public.exposants where id=$1`, [A.id]);
vrai(ea.equipe.length === 2 && ea.vehicules[0].plaque === 'AB-123-CD' && ea.arrivee === 'samedi_7_9', 'logistique enregistrée (lignes vides retirées, plaque en majuscules)');
vrai((await erreur('a@test.fr', () => q(`select public.espace_enregistrer('logistique', $1)`, [{ arrivee: 'dimanche' }]))) !== null, 'créneau inconnu refusé');
vrai((await erreur('a@test.fr', () => q(`select public.espace_enregistrer('pirate', '{}')`))) !== null, 'section inconnue refusée');

console.log('\n7. Fichiers (Storage)');
const cheminA = `${A.id}/assurance/attestation.pdf`;
vrai((await erreur('a@test.fr', () => q(`insert into storage.objects (bucket_id, name) values ('exposants', $1)`, [cheminA]))) === null, 'A envoie dans son dossier');
vrai((await erreur('a@test.fr', () => q(`insert into storage.objects (bucket_id, name) values ('exposants', $1)`, [`${B.id}/assurance/x.pdf`]))) !== null, 'A ne peut pas envoyer dans le dossier de B');
vrai((await erreur('a@test.fr', () => q(`insert into storage.objects (bucket_id, name) values ('exposants', $1)`, [`${A.id}/virus/x.exe`]))) !== null, 'rubrique inconnue refusée');
await q(`insert into storage.objects (bucket_id, name) values ('exposants', $1)`, [`${B.id}/kbis/kbis-b.pdf`]);
vrai((await comme('a@test.fr', () => q(`select name from storage.objects`))).every(o => o.name.startsWith(A.id)), 'A ne voit que ses fichiers');
r = await comme('a@test.fr', () => q(`select public.espace_enregistrer('document_ajouter', $1) r`, [{ type: 'assurance', chemin: cheminA, nom_original: 'attestation.pdf', taille: 12000, format: 'application/pdf' }]));
const docId = r[0].r.document_id;
vrai(!!docId, 'document enregistré');
vrai((await erreur('a@test.fr', () => q(`select public.espace_enregistrer('document_ajouter', $1)`, [{ type: 'kbis', chemin: `${B.id}/kbis/kbis-b.pdf` }]))) !== null, 'A ne peut pas déclarer un fichier de B');
await q(`update public.documents set etat='valide' where id=$1`, [docId]);
vrai((await erreur('a@test.fr', () => q(`select public.espace_enregistrer('document_supprimer', $1)`, [{ id: docId }]))) !== null, 'document validé : suppression refusée');
n = await comme('a@test.fr', () => db.query(`delete from storage.objects where name=$1`, [cheminA]));
vrai(n.affectedRows === 0, 'fichier d\'un document validé : suppression Storage refusée');

console.log('\n8. Comité et admin');
n = await comme('comite@test.fr', () => db.query(`update public.exposants set numero_emplacement='J12' where id=$1`, [B.id]));
vrai(n.affectedRows === 1, 'le comité modifie un exposant qui lui est attribué');
n = await comme('comite@test.fr', () => db.query(`update public.exposants set numero_emplacement='X' where id=$1`, [A.id]));
vrai(n.affectedRows === 0, 'le comité ne modifie pas un exposant non attribué');
vrai((await comme('comite@test.fr', () => q(`select * from public.exposants`))).length === 2, 'le comité voit tous les exposants');
vrai((await erreur('comite@test.fr', () => q(`insert into public.exposants (slug, emails_acces) values ('test-z', array['z@test.fr'])`))) !== null, 'le comité ne crée pas d\'exposant');
n = await comme('admin@test.fr', () => db.query(`insert into public.exposants (slug, emails_acces, acces_ouvert) values ('test-z', array['z@test.fr'], true)`));
vrai(n.affectedRows === 1, 'l\'admin crée un exposant par un simple insert');
vrai((await comme('admin@test.fr', () => q(`select * from public.vue_suivi`))).length === 3, 'vue_suivi lisible par l\'admin');
vrai((await comme('a@test.fr', () => q(`select * from public.vue_suivi`))).length === 0, 'vue_suivi vide pour un exposant');

console.log('\n9. Demandes et journal');
await comme('a@test.fr', () => q(`select public.espace_demande('Puis-je venir avec une remorque ?')`));
const [dem] = await q(`select id from public.demandes where exposant_id=$1`, [A.id]);
await comme('comite@test.fr', () => q(`update public.demandes set reponse='Oui, sur le parking.' where id=$1`, [dem.id]));
const [dm] = await q(`select statut, repondu_par, repondu_le from public.demandes where id=$1`, [dem.id]);
vrai(dm.statut === 'repondue' && dm.repondu_par === 'comite@test.fr' && dm.repondu_le, 'réponse : statut, auteur et date remplis');
const jr = await q(`select qui, action, section from public.journal where exposant_id=$1 order by id`, [A.id]);
vrai(jr.some(j => j.qui === 'exposant' && j.action === 'enregistrement' && j.section === 'communication'), 'journal : enregistrement de l\'exposant');
vrai(jr.some(j => j.qui === 'comite@test.fr' && j.section === 'demandes'), 'journal : réponse du comité');
vrai(jr.some(j => j.qui === 'claude' && j.section === 'documents'), 'journal : modification en SQL direct notée « claude »');
vrai(!jr.some(j => j.qui === 'exposant' && j.action === 'ajout'), 'journal : pas de doublon ligne à ligne pour l\'exposant');

console.log('\n10. Verrouillage');
await q(`update public.parametres set date_verrouillage = now() - interval '1 day'`);
m = await erreur('a@test.fr', () => q(`select public.espace_enregistrer('communication', $1)`, [{ texte_court: 'après' }]));
vrai(m && m.includes('verrouillée'), 'après verrouillage : modification refusée');
vrai((await erreur('a@test.fr', () => q(`insert into storage.objects (bucket_id, name) values ('exposants', $1)`, [`${A.id}/photo/p.jpg`]))) !== null, 'après verrouillage : envoi de fichier refusé');
vrai((await erreur('a@test.fr', () => q(`select public.espace_demande('Une question après le 15 mars')`))) === null, 'après verrouillage : les demandes passent toujours');
r = await comme('a@test.fr', () => q(`select public.espace_lire() f`));
vrai(r[0].f.verrouille === true, 'espace_lire indique le verrouillage');
const [fg] = await q(`select public.figer_prix_options() n`);
vrai(fg.n === 2, 'figer_prix_options fige les 2 options de A');
vrai((await erreur('a@test.fr', () => q(`select public.figer_prix_options()`))) !== null, 'un exposant ne peut pas figer les prix');

console.log('\n11. Suppression');
await q(`delete from public.exposants where slug='test-z'`);
vrai((await q(`select count(*)::int n from public.journal where action='suppression' and section='exposants'`))[0].n === 1, 'suppression d\'un exposant journalisée sans erreur');
await q(`delete from public.exposants where slug='test-b'`);
vrai(true, 'suppression d\'un exposant avec produits et documents en cascade');


console.log('\n12. Fonctions internes fermées');
vrai((await erreur('a@test.fr', () => q(`select public.couleur_calculee($1, 'jardin', true)`, [B.id]))) !== null, 'un exposant ne peut pas appeler couleur_calculee');
vrai((await erreur('a@test.fr', () => q(`select public.hook_avant_creation_compte('{}')`))) !== null, 'un exposant ne peut pas appeler le hook');
vrai((await erreur('a@test.fr', () => q(`select public.espace_lire()`))) === null, 'espace_lire reste appelable');


console.log('\n13. Annonce et message personnel');
await q(`update public.parametres set date_verrouillage = now() + interval '30 days'`);
await q(`insert into public.exposants (slug, emails_acces, nom_affiche, acces_ouvert) values ('test-b2', array['b@test.fr'], 'Stand B2', true)`);
await comme('admin@test.fr', () => q(`update public.parametres set annonce = '  Le plan du hall est en ligne.  '`));
await comme('admin@test.fr', () => q(`update public.exposants set message_flore = 'Votre emplacement est confirmé.' where slug = 'test-a'`));
let fa = (await comme('a@test.fr', () => q(`select public.espace_lire() f`)))[0].f;
let fb = (await comme('b@test.fr', () => q(`select public.espace_lire() f`)))[0].f;
vrai(fa.parametres.annonce === 'Le plan du hall est en ligne.' && fa.parametres.annonce_le, 'l\'annonce apparaît chez A, avec sa date');
vrai(fb.parametres.annonce === 'Le plan du hall est en ligne.', 'l\'annonce apparaît chez B');
vrai(fa.exposant.message_flore === 'Votre emplacement est confirmé.' && fa.exposant.message_flore_le, 'A voit son message, avec sa date');
vrai(!('message_flore_par' in fa.exposant), 'l\'auteur du message n\'est pas transmis à l\'exposant');
vrai(fb.exposant.message_flore === null && !JSON.stringify(fb).includes('emplacement est confirmé'), 'le message de A n\'apparaît jamais chez B');
const [mp] = await q(`select message_flore_par from public.exposants where slug='test-a'`);
vrai(mp.message_flore_par === 'admin@test.fr', 'auteur du message enregistré (admin)');
m = await erreur('a@test.fr', () => q(`select public.espace_enregistrer('communication', $1)`, [{ message_flore: 'Je me réponds' }]));
vrai(m && m.includes('ne peuvent pas'), 'un exposant ne peut pas modifier son message');
m = await erreur('a@test.fr', () => q(`select public.espace_enregistrer('identite', $1)`, [{ annonce: 'pirate' }]));
vrai(m !== null, 'un exposant ne peut pas modifier l\'annonce');
n = await comme('a@test.fr', () => db.query(`update public.exposants set message_flore = 'x'`));
vrai(n.affectedRows === 0, 'un exposant ne peut pas modifier son message en direct');
const jm = await q(`select qui, section, details from public.journal order by id desc limit 20`);
vrai(jm.some(j => j.section === 'parametres' && j.qui === 'admin@test.fr' && j.details.annonce), 'journal : modification de l\'annonce');
vrai(jm.some(j => j.section === 'exposants' && j.qui === 'admin@test.fr' && j.details.message_flore), 'journal : modification du message');
await q(`update public.exposants set message_flore = 'Message écrit par Claude' where slug='test-a'`);
vrai((await q(`select message_flore_par from public.exposants where slug='test-a'`))[0].message_flore_par === 'claude', 'auteur « claude » en SQL direct');
await q(`update public.parametres set date_verrouillage = now() - interval '1 day'`);
fa = (await comme('a@test.fr', () => q(`select public.espace_lire() f`)))[0].f;
vrai(fa.verrouille && fa.parametres.annonce && fa.exposant.message_flore, 'annonce et message visibles après le verrouillage');
await comme('admin@test.fr', () => q(`update public.parametres set annonce = '   '`));
const [pa] = await q(`select annonce, annonce_le from public.parametres`);
vrai(pa.annonce === null && pa.annonce_le === null, 'effacer l\'annonce la vide complètement');


console.log('\n14. Structures, accès, relances, capacités');
await q(`update public.parametres set date_verrouillage = now() + interval '30 days'`);
await q(`insert into public.exposants (slug, nom_affiche, email, telephone) values ('prospect-p', 'Prospect P', 'p@test.fr', '0600000000')`);
const [pp] = await q(`select acces_ouvert, etape, emails_acces from public.exposants where slug='prospect-p'`);
vrai(pp.acces_ouvert === false && pp.etape === 'prospect' && pp.emails_acces.length === 0, 'un simple contact : sans adresse de connexion, accès fermé, étape prospect');
await q(`insert into public.exposants (slug, nom_affiche, emails_acces) values ('ferme-f', 'Fermé F', array['f@test.fr'])`);
const [pa2] = await q(`select acces_ouvert from public.exposants where slug='ferme-f'`);
vrai(pa2.acces_ouvert === false, 'un exposant créé avec une adresse reste fermé par défaut');
let [hf] = await q(`select public.hook_avant_creation_compte('{"user":{"email":"f@test.fr"}}') r`);
vrai(hf.r.error, 'tant que l\'accès est fermé, son adresse ne peut pas créer de compte');
await q(`update public.exposants set acces_ouvert = true where slug='ferme-f'`);
[hf] = await q(`select public.hook_avant_creation_compte('{"user":{"email":"f@test.fr"}}') r`);
vrai(JSON.stringify(hf.r) === '{}', 'accès ouvert (acces_ouvert = vrai) : son adresse est acceptée');
r = await comme('f@test.fr', () => q(`select public.espace_lire() f`));
vrai(r[0].f && r[0].f.exposant.slug === 'ferme-f', 'accès ouvert : sa fiche s\'affiche');
m = null; try { await db.exec(`update public.exposants set acces_ouvert = true where slug='prospect-p'`); } catch (e) { m = e.message; }
vrai(m && m.includes('au moins une adresse'), 'ouvrir l\'accès sans adresse est refusé');
let [hp] = await q(`select public.hook_avant_creation_compte('{"user":{"email":"p@test.fr"}}') r`);
vrai(hp.r.error, 'un contact sans accès ne peut pas créer de compte');
await q(`update public.exposants set acces_ouvert = false where slug='test-a'`);
[hp] = await q(`select public.hook_avant_creation_compte('{"user":{"email":"a@test.fr"}}') r`);
vrai(hp.r.error, 'accès fermé : le hook refuse l\'adresse');
r = await comme('a@test.fr', () => q(`select public.espace_lire() f`));
vrai(r[0].f === null, 'accès fermé : plus de fiche');
vrai((await erreur('a@test.fr', () => q(`insert into storage.objects (bucket_id, name) values ('exposants', $1)`, [`${A.id}/photo/ferme.jpg`]))) !== null, 'accès fermé : plus d\'envoi de fichier');
await q(`update public.exposants set acces_ouvert = true where slug='test-a'`);
r = await comme('a@test.fr', () => q(`select public.espace_lire() f`));
vrai(r[0].f && r[0].f.exposant.slug === 'test-a', 'accès rouvert : la fiche revient');

const [P] = await q(`select id from public.exposants where slug='prospect-p'`);
await comme('admin@test.fr', () => q(`insert into public.relances (exposant_id, motif, objet, par) values ($1, 'sans_nouvelles', 'FLORE 2027', 'pirate@x.fr')`, [P.id]));
const [rl] = await q(`select par, motif from public.relances where exposant_id=$1`, [P.id]);
vrai(rl.par === 'admin@test.fr', 'relance : l\'auteur est toujours le compte connecté');
vrai((await erreur('comite@test.fr', () => q(`insert into public.relances (exposant_id, motif) values ($1, 'autre')`, [P.id]))) === null, 'le comité peut noter une relance');
vrai((await erreur('a@test.fr', () => q(`insert into public.relances (exposant_id, motif) values ($1, 'autre')`, [A.id]))) !== null, 'un exposant ne peut pas noter de relance');
vrai((await erreur(null, () => q(`select * from public.relances`))) !== null, 'anon ne lit pas les relances');
vrai((await comme('a@test.fr', () => q(`select * from public.relances`))).length === 0, 'un exposant ne lit aucune relance');
vrai((await erreur('a@test.fr', () => q(`insert into public.relances (exposant_id, motif) values ($1, 'inconnu')`, [A.id]))) !== null, 'motif inconnu refusé');
const vs = (await comme('admin@test.fr', () => q(`select acces_ouvert, nb_relances, derniere_relance, email from public.vue_suivi where slug='prospect-p'`)))[0];
vrai(vs.acces_ouvert === false && Number(vs.nb_relances) === 2 && vs.derniere_relance && vs.email === 'p@test.fr', 'vue_suivi : accès, relances, e-mail');
vrai((await q(`select count(*)::int n from public.journal where section='relances'`))[0].n >= 2, 'journal : relances tracées');
n = await comme('admin@test.fr', () => db.query(`update public.parametres set capacite_jardin = 12, capacite_boutique = 30`));
vrai(n.affectedRows === 1, 'l\'admin règle les capacités');
n = await comme('comite@test.fr', () => db.query(`update public.parametres set capacite_jardin = 99`));
vrai(n.affectedRows === 0, 'le comité ne change pas les capacités');

console.log('\n15. Contenus (textes)');
await comme('admin@test.fr', () => q(`insert into public.contenus (cle, titre, texte, statut) values ('cgv_v1', 'CGV 2027 (v1)', 'Texte de référence', 'reference'), ('regles_vente', 'Règles de vente', '1. Une règle', 'publie'), ('faq', 'FAQ', 'Brouillon', 'brouillon')`));
await comme('admin@test.fr', () => q(`update public.contenus set visible_exposant = true where cle in ('regles_vente', 'cgv_v1', 'faq')`));
r = await comme('a@test.fr', () => q(`select public.espace_lire() f`));
const cles = r[0].f.contenus.map(c => c.cle);
vrai(cles.length === 1 && cles[0] === 'regles_vente', 'l\'exposant ne voit que les textes publiés et visibles (pas les références ni les brouillons)');
await comme('admin@test.fr', () => q(`update public.contenus set visible_exposant = false where cle = 'regles_vente'`));
r = await comme('a@test.fr', () => q(`select public.espace_lire() f`));
vrai(r[0].f.contenus.length === 0, 'publié mais non visible : caché');
vrai((await comme('a@test.fr', () => q(`select * from public.contenus`))).length === 0, 'un exposant ne lit pas la table des contenus');
vrai((await erreur(null, () => q(`select * from public.contenus`))) !== null, 'anon ne lit pas les contenus');
await comme('comite@test.fr', () => q(`update public.contenus set texte = 'Nouvelle FAQ' where cle = 'faq'`));
const [ct] = await q(`select version from public.contenus where cle='faq'`);
vrai(ct.version === 2, 'le comité modifie un texte, la version augmente');
vrai((await q(`select count(*)::int n from public.journal where section='contenus'`))[0].n >= 4, 'journal : chaque modification de texte est tracée');
m = await erreur('a@test.fr', () => q(`select public.espace_enregistrer('communication', $1)`, [{ contenus: 'x' }]));
vrai(m === null, 'espace_enregistrer ignore toute tentative sur les contenus');
vrai((await erreur('admin@test.fr', () => q(`insert into public.contenus (cle, titre) values ('faq', 'Doublon')`))) !== null, 'la clé d\'un texte est unique');


console.log('\n16. Type de contact');
const [tc] = await q(`select type_contact from public.exposants where slug='prospect-p'`);
vrai(tc.type_contact === 'exposant', 'type par défaut : exposant');
await comme('admin@test.fr', () => q(`insert into public.exposants (slug, nom_affiche, type_contact, email) values ('partenaire-s', 'Partenaire S', 'partenaire', 's@test.fr'), ('asso-a', 'Asso A', 'association', null)`));
vrai((await q(`select count(*)::int n from public.exposants where type_contact in ('partenaire','association')`))[0].n === 2, 'partenaire et association créés comme simples contacts');
vrai((await erreur('admin@test.fr', () => q(`insert into public.exposants (slug, type_contact) values ('x-type', 'sponsor')`))) !== null, 'type inconnu refusé');
const vt = (await comme('admin@test.fr', () => q(`select type_contact from public.vue_suivi where slug='partenaire-s'`)))[0];
vrai(vt && vt.type_contact === 'partenaire', 'vue_suivi : type de contact');


console.log('\n17. Vue exposant pour l\'équipe');
const [FA] = await q(`select id from public.exposants where slug='test-a'`);
const [FP] = await q(`select id from public.exposants where slug='prospect-p'`);
let va = (await comme('a@test.fr', () => q(`select public.espace_lire() f`)))[0].f;
let vadm = (await comme('admin@test.fr', () => q(`select public.admin_espace_lire($1) f`, [FA.id])))[0].f;
vrai(vadm && vadm.exposant.slug === 'test-a', 'l\'admin lit la fiche de A comme A la voit');
vrai(JSON.stringify(Object.keys(vadm).sort()) === JSON.stringify(Object.keys(va).sort()), 'même structure que la fiche vue par l\'exposant');
vrai(!('note_interne' in vadm.exposant) && !('etape' in vadm.exposant), 'champs internes absents, comme côté exposant');
vrai((await comme('comite@test.fr', () => q(`select public.admin_espace_lire($1) f`, [FA.id])))[0].f !== null, 'le comité lit aussi la fiche');
vrai((await comme('admin@test.fr', () => q(`select public.admin_espace_lire($1) f`, [FP.id])))[0].f.exposant.slug === 'prospect-p', 'l\'admin lit aussi une fiche à l\'accès fermé');
vrai((await erreur('a@test.fr', () => q(`select public.admin_espace_lire($1)`, [FP.id]))) !== null, 'un exposant ne lit pas la fiche d\'un autre');
vrai((await erreur(null, () => q(`select public.admin_espace_lire($1)`, [FA.id]))) !== null, 'anon ne lit aucune fiche');
vrai((await q(`select has_function_privilege('anon', 'public.admin_espace_lire(uuid)', 'execute') p`))[0].p === false, 'anon n\'a même pas le droit d\'appeler admin_espace_lire');
vrai((await erreur('a@test.fr', () => q(`select prive.fiche_json($1)`, [FA.id]))) !== null, 'la fonction interne n\'est pas appelable par un compte connecté');
vrai((await erreur(null, () => q(`select prive.fiche_json($1)`, [FA.id]))) !== null, 'ni par anon');
const [cx] = await q(`select derniere_connexion from public.exposants where slug='test-a'`);
await q(`update public.exposants set derniere_connexion = now() - interval '1 hour' where slug='test-a'`);
await comme('admin@test.fr', () => q(`select public.admin_espace_lire($1)`, [FA.id]));
const [cx2] = await q(`select derniere_connexion < now() - interval '30 minutes' as ancienne from public.exposants where slug='test-a'`);
vrai(cx2.ancienne === true, 'la consultation par l\'équipe ne compte pas comme une connexion de l\'exposant');
await comme('a@test.fr', () => q(`select public.espace_lire()`));
const [cx3] = await q(`select derniere_connexion > now() - interval '1 minute' as recente from public.exposants where slug='test-a'`);
vrai(cx3.recente === true, 'la connexion de l\'exposant reste notée');

console.log(`\nRésultat : ${ok} OK, ${ko} échec(s)`);
process.exit(ko ? 1 : 0);
