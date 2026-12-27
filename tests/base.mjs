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
  -- Comptes, seconds codes et connexions : tables tenues par Supabase, réduites à ce que nos fonctions lisent (26/12/2026)
  create table auth.users (id uuid primary key default gen_random_uuid(), email text, last_sign_in_at timestamptz);
  create table auth.mfa_factors (id uuid primary key default gen_random_uuid(), user_id uuid, status text);
  create table auth.sessions (id uuid primary key default gen_random_uuid(), user_id uuid);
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
  // Les admins de test existent avant la migration qg_acces : le compte « comite » doit y passer en membres + acces
  if (f.includes('qg_acces')) await db.exec(`insert into public.admins (email, nom, role) values ('admin@test.fr', 'Admin', 'admin'), ('comite@test.fr', 'Comité', 'comite')`);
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

// Dates de l'espace (migration dossier_sans_envoi) : tout figé (paiement, options, fiche passés) ou tout ouvert
const FIGER = `update public.parametres set date_paiement_emplacement = (now() at time zone 'Europe/Paris')::date - 30, date_options_figees = (now() at time zone 'Europe/Paris')::date - 10, date_fiche_figee = (now() at time zone 'Europe/Paris')::date - 1`;
const OUVRIR = `update public.parametres set date_paiement_emplacement = (now() at time zone 'Europe/Paris')::date + 10, date_options_figees = (now() at time zone 'Europe/Paris')::date + 20, date_fiche_figee = (now() at time zone 'Europe/Paris')::date + 30`;

// Feu vert d'ouverture donné dans la base de test : les tests historiques ouvrent des espaces fictifs.
// La migration 20261212020000 le met à faux par défaut ; son bloc de tests le referme et le rouvre lui-même.
await db.exec(`do $$ begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'parametres' and column_name = 'ouverture_exposants')
  then update public.parametres set ouverture_exposants = true; end if;
end $$;`);

// --- Données de test (fictives) ---
await db.exec(`
  -- Membres du QG : écriture sur les exposants, seulement le plan, aucun accès
  insert into public.membres (email, nom, fonction) values ('Equipe@Test.fr ', 'Équipe', 'Bénévole exposants'), ('plan@test.fr', 'Plan', 'Directeur technique'), ('vide@test.fr', 'Vide', null);
  insert into public.acces (email, rubrique, niveau) values ('equipe@test.fr', 'exposants', 'ecriture'), ('plan@test.fr', 'plan', 'lecture');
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
await q(`update public.options_catalogue set actif = true`); // ces scénarios partent d'un catalogue ouvert (masqué en production depuis 20261214090000)
let r = await comme('a@test.fr', () => q(`select public.espace_lire() f`));
vrai(r[0].f.exposant.slug === 'test-a', 'espace_lire renvoie la fiche A');
vrai(!('note_interne' in r[0].f.exposant) && !('etape' in r[0].f.exposant) && !('membre_comite' in r[0].f.exposant), 'champs internes masqués');
vrai(r[0].f.catalogue.length === 12 && r[0].f.catalogue.every(c => !('cout_ht' in c)), 'catalogue : toutes les options actives (sans prix = sur devis), sans coût interne');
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
m = await erreur('a@test.fr', () => q(`select public.espace_enregistrer('options', $1)`, [{ options: [{ code: 'inconnue', quantite: 1 }] }]));
vrai(m !== null, 'option inconnue refusée');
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

console.log('\n8. Équipe (comité passé en lecture, membre en écriture) et admin');
n = await comme('comite@test.fr', () => db.query(`update public.exposants set numero_emplacement='J12' where id=$1`, [B.id]));
vrai(n.affectedRows === 0, 'le comité, passé en lecture seule, ne modifie plus un exposant même attribué');
n = await comme('equipe@test.fr', () => db.query(`update public.exposants set numero_emplacement='J12' where id=$1`, [B.id]));
vrai(n.affectedRows === 1, 'un membre en écriture sur les exposants modifie un exposant');
n = await comme('plan@test.fr', () => db.query(`update public.exposants set numero_emplacement='X' where id=$1`, [A.id]));
vrai(n.affectedRows === 0, 'un membre sans accès aux exposants ne modifie rien');
vrai((await comme('comite@test.fr', () => q(`select * from public.exposants`))).length === 2, 'le comité (lecture) voit tous les exposants');
vrai((await comme('plan@test.fr', () => q(`select * from public.exposants`))).length === 0, 'un membre sans accès aux exposants n\'en voit aucun');
vrai((await erreur('comite@test.fr', () => q(`insert into public.exposants (slug, emails_acces) values ('test-z', array['z@test.fr'])`))) !== null, 'le comité ne crée pas d\'exposant');
vrai((await erreur('equipe@test.fr', () => q(`insert into public.exposants (slug, emails_acces) values ('test-y', array['y@test.fr'])`))) !== null, 'un membre en écriture ne crée pas d\'exposant (admin seulement)');
n = await comme('admin@test.fr', () => db.query(`insert into public.exposants (slug, emails_acces, acces_ouvert) values ('test-z', array['z@test.fr'], true)`));
vrai(n.affectedRows === 1, 'l\'admin crée un exposant par un simple insert');
vrai((await comme('admin@test.fr', () => q(`select * from public.vue_suivi`))).length === 3, 'vue_suivi lisible par l\'admin');
vrai((await comme('a@test.fr', () => q(`select * from public.vue_suivi`))).length === 0, 'vue_suivi vide pour un exposant');

console.log('\n9. Demandes et journal');
await comme('a@test.fr', () => q(`select public.espace_demande('Puis-je venir avec une remorque ?')`));
const [dem] = await q(`select id from public.demandes where exposant_id=$1`, [A.id]);
n = await comme('comite@test.fr', () => db.query(`update public.demandes set reponse='Pirate' where id=$1`, [dem.id]));
vrai(n.affectedRows === 0, 'le comité (lecture) ne répond pas à une demande');
await comme('equipe@test.fr', () => q(`update public.demandes set reponse='Oui, sur le parking.' where id=$1`, [dem.id]));
const [dm] = await q(`select statut, repondu_par, repondu_le from public.demandes where id=$1`, [dem.id]);
vrai(dm.statut === 'repondue' && dm.repondu_par === 'equipe@test.fr' && dm.repondu_le, 'réponse : statut, auteur et date remplis');
const jr = await q(`select qui, action, section from public.journal where exposant_id=$1 order by id`, [A.id]);
vrai(jr.some(j => j.qui === 'exposant' && j.action === 'enregistrement' && j.section === 'communication'), 'journal : enregistrement de l\'exposant');
vrai(jr.some(j => j.qui === 'equipe@test.fr' && j.section === 'demandes'), 'journal : réponse du membre');
vrai(jr.some(j => j.qui === 'claude' && j.section === 'documents'), 'journal : modification en SQL direct notée « claude »');
vrai(!jr.some(j => j.qui === 'exposant' && j.action === 'ajout'), 'journal : pas de doublon ligne à ligne pour l\'exposant');

console.log('\n10. Verrouillage');
await q(FIGER);
m = await erreur('a@test.fr', () => q(`select public.espace_enregistrer('communication', $1)`, [{ texte_court: 'après' }]));
vrai(m && m.includes('figée'), 'après la date de fiche figée : modification refusée');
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
await q(OUVRIR);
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
await q(FIGER);
fa = (await comme('a@test.fr', () => q(`select public.espace_lire() f`)))[0].f;
vrai(fa.verrouille && fa.parametres.annonce && fa.exposant.message_flore, 'annonce et message visibles après le verrouillage');
await comme('admin@test.fr', () => q(`update public.parametres set annonce = '   '`));
const [pa] = await q(`select annonce, annonce_le from public.parametres`);
vrai(pa.annonce === null && pa.annonce_le === null, 'effacer l\'annonce la vide complètement');


console.log('\n14. Structures, accès, relances, capacités');
await q(OUVRIR);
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
vrai((await erreur('equipe@test.fr', () => q(`insert into public.relances (exposant_id, motif) values ($1, 'autre')`, [P.id]))) === null, 'un membre en écriture peut noter une relance');
vrai((await erreur('comite@test.fr', () => q(`insert into public.relances (exposant_id, motif) values ($1, 'autre')`, [P.id]))) !== null, 'le comité (lecture) ne peut pas noter de relance');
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
n = await comme('equipe@test.fr', () => db.query(`update public.parametres set capacite_jardin = 99`));
vrai(n.affectedRows === 0, 'un membre en écriture ne change pas les capacités (admin seulement)');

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
n = await comme('comite@test.fr', () => db.query(`update public.contenus set texte = 'Pirate' where cle = 'faq'`));
vrai(n.affectedRows === 0, 'le comité (lecture) ne modifie pas un texte');
await comme('equipe@test.fr', () => q(`update public.contenus set texte = 'Nouvelle FAQ' where cle = 'faq'`));
const [ct] = await q(`select version from public.contenus where cle='faq'`);
vrai(ct.version === 2, 'un membre en écriture modifie un texte, la version augmente');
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

console.log('\n18. QG : membres et accès par rubrique');
// Passage du comité
const [cm] = await q(`select m.fonction, m.actif, (select json_agg(json_build_object('r', a.rubrique, 'n', a.niveau, 'c', a.cible)) from public.acces a where a.email = m.email) acces from public.membres m where m.email = 'comite@test.fr'`);
vrai(cm && cm.actif && cm.acces.length === 1 && cm.acces[0].r === 'exposants' && cm.acces[0].n === 'lecture' && cm.acces[0].c === null, 'le comité est passé en membre actif, exposants en lecture');

vrai((await q(`select count(*)::int n from public.admins where email = 'admin@test.fr' and role = 'admin'`))[0].n === 1, 'l\'admin complet reste dans admins');
vrai((await q(`select count(*)::int n from public.journal where section = 'membres' and qui = 'claude' and details->>'email' = 'comite@test.fr'`))[0].n === 1, 'journal : passage du comité tracé');
vrai((await q(`select email from public.membres where email like 'equipe%'`))[0].email === 'equipe@test.fr', 'adresse d\'un membre ramenée en minuscules, sans espaces');

// anon : rien
for (const t of ['membres', 'acces']) vrai((await erreur(null, () => q(`select * from public.${t}`))) !== null, `anon ne lit pas ${t}`);
vrai((await q(`select has_schema_privilege('anon', 'droits', 'usage') p`))[0].p === false, 'anon n\'a pas accès au schéma interne droits');
for (const f of ['public.peut(text, text, text)', 'public.mes_acces()', 'public.acces_definir(text, jsonb)', 'droits.peut(text, text, text)', 'droits.mes_acces()', 'droits.journaliser()']) {
  vrai((await q(`select has_function_privilege('anon', '${f}', 'execute') p`))[0].p === false, `anon n'a pas le droit d'exécuter ${f}`);
}
for (const f of ['public.peut(text, text, text)', 'public.mes_acces()', 'public.acces_definir(text, jsonb)', 'droits.peut(text, text, text)']) {
  vrai((await q(`select has_function_privilege('authenticated', '${f}', 'execute') p`))[0].p === true, `les comptes connectés peuvent appeler ${f}`);
}
vrai((await q(`select has_schema_privilege('authenticated', 'prive', 'usage') p`))[0].p === false, 'le schéma prive reste fermé aux comptes connectés');
// anon n'obtient rien : refus (Postgres 17, le projet) ou réponse vide (Postgres 18+ garde le plan en cache)
const rienPourAnon = async sql => { try { const r = await comme(null, () => q(sql)); return r.every(l => Object.values(l).every(v => v === false || v === null)); } catch (e) { return true; } };
vrai(await rienPourAnon(`select public.peut('exposants') p`) && await rienPourAnon(`select public.peut('compta', 'ecriture') p`), 'anon : peut() ne donne rien');
vrai(await rienPourAnon(`select * from public.mes_acces()`), 'anon : mes_acces() ne donne rien');
for (const f of [`select public.acces_definir('admin@test.fr', '[]')`, `select droits.peut('exposants')`, `select * from droits.mes_acces()`])
  vrai((await erreur(null, () => q(f))) !== null, `anon : refusé (${f})`);

// Lecture des tables : admin complet seulement
vrai((await comme('admin@test.fr', () => q(`select * from public.membres`))).length === 4, 'l\'admin lit tous les membres');
vrai((await comme('admin@test.fr', () => q(`select * from public.acces`))).length === 3, 'l\'admin lit tous les accès');
for (const u of ['comite@test.fr', 'equipe@test.fr', 'plan@test.fr', 'vide@test.fr', 'a@test.fr']) {
  vrai((await comme(u, () => q(`select * from public.membres`))).length === 0 && (await comme(u, () => q(`select * from public.acces`))).length === 0, `${u} ne lit aucune ligne de membres ni d'acces`);
}

// mes_acces
const ma = async u => (await comme(u, () => q(`select * from public.mes_acces()`)));
let r18 = await ma('admin@test.fr');
vrai(r18.length === 14 && r18.every(x => x.niveau === 'ecriture' && x.cible === null), 'mes_acces : l\'admin a les 14 rubriques (ainterexpo comprise)');
vrai(!r18.some(x => x.rubrique === 'acces'), '« acces » n\'est pas une rubrique');
r18 = await ma('comite@test.fr');
vrai(r18.length === 1 && r18[0].rubrique === 'exposants' && r18[0].niveau === 'lecture', 'mes_acces : le comité voit seulement exposants en lecture');
vrai((await ma('vide@test.fr')).length === 0, 'mes_acces : un membre sans accès n\'a rien');
vrai((await ma('a@test.fr')).length === 0, 'mes_acces : un exposant n\'a rien');
vrai((await ma('inconnu@test.fr')).length === 0, 'mes_acces : une adresse inconnue n\'a rien');

// peut()
const peut = async (u, ...args) => (await comme(u, () => q(`select public.peut(${args.map((_, i) => '$' + (i + 1)).join(', ')}) p`, args)))[0].p;
vrai(await peut('admin@test.fr', 'compta', 'ecriture') === true, 'peut : l\'admin peut tout');
vrai(!(await comme('comite@test.fr', () => q(`select public.est_admin_complet() e`)))[0].e, 'la ligne « comite » restée dans admins ne fait pas un admin complet');
await q(`delete from public.admins where role = 'comite'`);
vrai(await peut('comite@test.fr', 'exposants') === true, 'sans sa ligne admins, le comité garde son accès par membres + acces');
vrai(await peut('comite@test.fr', 'exposants') === true, 'peut : lecture accordée');
vrai(await peut('comite@test.fr', 'exposants', 'ecriture') === false, 'peut : lecture ne donne pas l\'écriture');
vrai(await peut('equipe@test.fr', 'exposants', 'lecture') === true, 'peut : l\'écriture comprend la lecture');
vrai(await peut('plan@test.fr', 'exposants') === false, 'peut : rien sur une autre rubrique');
vrai(await peut('vide@test.fr', 'plan') === false, 'peut : rien sans accès');
vrai(await peut('comite@test.fr', 'exposants', 'admin') === false, 'peut : niveau inconnu refusé');
vrai(await peut('a@test.fr', 'exposants') === false, 'peut : un exposant n\'a aucun accès');

// est_admin() redéfini
const ea18 = async u => (await comme(u, () => q(`select public.est_admin() e`)))[0].e;
vrai(await ea18('admin@test.fr') && await ea18('comite@test.fr') && await ea18('equipe@test.fr'), 'est_admin : admin complet ou accès exposants');
vrai(!(await ea18('plan@test.fr')) && !(await ea18('vide@test.fr')) && !(await ea18('a@test.fr')), 'est_admin : faux sans accès exposants');

// Écritures sur membres et acces : admin complet seulement
vrai((await erreur('equipe@test.fr', () => q(`insert into public.membres (email, nom) values ('pirate@test.fr', 'Pirate')`))) !== null, 'un membre ne peut pas ajouter de membre');
vrai((await erreur('equipe@test.fr', () => q(`insert into public.acces (email, rubrique, niveau) values ('equipe@test.fr', 'compta', 'ecriture')`))) !== null, 'un membre ne peut pas se donner un accès');
n = await comme('equipe@test.fr', () => db.query(`update public.membres set actif = true where email = 'vide@test.fr'`));
vrai(n.affectedRows === 0, 'un membre ne peut pas modifier un membre');
vrai((await erreur('equipe@test.fr', () => q(`select public.acces_definir('equipe@test.fr', '[{"rubrique":"compta","niveau":"ecriture"}]')`))) !== null, 'un membre ne peut pas appeler acces_definir');
vrai((await erreur('a@test.fr', () => q(`select public.acces_definir('a@test.fr', '[{"rubrique":"exposants"}]')`))) !== null, 'un exposant ne peut pas appeler acces_definir');
n = await comme('admin@test.fr', () => db.query(`insert into public.membres (email, nom, fonction) values (' Schar@Test.fr', '  Event manager  ', 'Event manager activation Schär')`));
vrai(n.affectedRows === 1, 'l\'admin ajoute une personne');
vrai((await erreur('admin@test.fr', () => q(`insert into public.membres (email) values ('schar@test.fr')`))) !== null, 'une personne ne peut être ajoutée deux fois');
vrai((await erreur('admin@test.fr', () => q(`insert into public.membres (email) values ('pas-une-adresse')`))) !== null, 'adresse invalide refusée');

// Grille
let nb = (await comme('admin@test.fr', () => q(`select public.acces_definir('schar@test.fr', $1) n`, [JSON.stringify([
  { rubrique: 'activations', cible: ' Schar ', niveau: 'ecriture' }, { rubrique: 'activations', cible: 'marque-b', niveau: 'lecture' },
  { rubrique: 'tableau', niveau: 'lecture' }, { rubrique: 'tableau', niveau: 'ecriture' }])])))[0].n;
vrai(nb === 3, 'acces_definir : 3 lignes créées (doublon fusionné, l\'écriture l\'emporte)');
let ls = await q(`select rubrique, cible, niveau from public.acces where email = 'schar@test.fr' order by rubrique, cible`);
vrai(JSON.stringify(ls) === JSON.stringify([{ rubrique: 'activations', cible: 'marque-b', niveau: 'lecture' }, { rubrique: 'activations', cible: 'schar', niveau: 'ecriture' }, { rubrique: 'tableau', cible: null, niveau: 'ecriture' }]), 'acces_definir : cibles en minuscules, sans espaces');
vrai(await peut('schar@test.fr', 'activations', 'ecriture', 'schar') === true, 'cible : écriture sur l\'activation schar');
vrai(await peut('schar@test.fr', 'activations', 'ecriture', 'marque-b') === false, 'cible : lecture seule sur marque-b');
vrai(await peut('schar@test.fr', 'activations', 'lecture', 'autre') === false, 'cible : rien sur une autre activation');
vrai(await peut('schar@test.fr', 'activations') === false, 'cible : pas d\'accès à toute la rubrique');
const jAvant = (await q(`select count(*)::int n from public.journal where section = 'acces'`))[0].n;
nb = (await comme('admin@test.fr', () => q(`select public.acces_definir('schar@test.fr', $1) n`, [JSON.stringify([
  { rubrique: 'activations', cible: 'schar', niveau: 'ecriture' }, { rubrique: 'activations', cible: 'marque-b', niveau: 'ecriture' }])])))[0].n;
vrai(nb === 2, 'acces_definir : seules les différences sont écrites (1 modification, 1 suppression)');
vrai((await q(`select count(*)::int n from public.journal where section = 'acces'`))[0].n === jAvant + 2, 'journal : 2 lignes pour 2 différences');
const jd = await q(`select qui, action, details from public.journal where section = 'acces' order by id desc limit 2`);
vrai(jd.every(j => j.qui === 'admin@test.fr') && jd.some(j => j.action === 'modification' && j.details.email === 'schar@test.fr' && j.details.cible === 'marque-b' && j.details.niveau === 'ecriture') && jd.some(j => j.action === 'suppression' && j.details.rubrique === 'tableau'), 'journal : qui, quoi, sur quelle ligne');
vrai((await erreur('admin@test.fr', () => q(`select public.acces_definir('schar@test.fr', '[{"rubrique":"acces","niveau":"ecriture"}]')`))) !== null, 'rubrique « acces » refusée');
vrai((await erreur('admin@test.fr', () => q(`select public.acces_definir('schar@test.fr', '[{"rubrique":"exposants","niveau":"admin"}]')`))) !== null, 'niveau inconnu refusé');
vrai((await erreur('admin@test.fr', () => q(`select public.acces_definir('inconnu@test.fr', '[]')`))) !== null, 'acces_definir : personne inconnue refusée');
vrai((await erreur('admin@test.fr', () => q(`insert into public.acces (email, rubrique, niveau) values ('schar@test.fr', 'activations', 'lecture')`))) === null, 'accès à toute la rubrique en plus des cibles : accepté');
vrai((await erreur('admin@test.fr', () => q(`insert into public.acces (email, rubrique, niveau) values ('schar@test.fr', 'activations', 'lecture')`))) !== null, 'unicité (email, rubrique, cible vide)');
vrai((await erreur('admin@test.fr', () => q(`insert into public.acces (email, rubrique, cible, niveau) values ('schar@test.fr', 'activations', 'SCHAR', 'lecture')`))) !== null, 'unicité (email, rubrique, cible)');

// Désactiver
n = await comme('admin@test.fr', () => db.query(`update public.membres set actif = false where email = 'equipe@test.fr'`));
vrai(n.affectedRows === 1, 'l\'admin désactive une personne');
vrai((await ma('equipe@test.fr')).length === 0 && await peut('equipe@test.fr', 'exposants') === false && !(await ea18('equipe@test.fr')), 'désactivé : plus aucun accès');
vrai((await comme('equipe@test.fr', () => q(`select * from public.exposants`))).length === 0, 'désactivé : ne lit plus les exposants');
vrai((await q(`select count(*)::int n from public.acces where email = 'equipe@test.fr'`))[0].n === 1, 'désactivé : la grille est conservée');
let [hq] = await q(`select public.hook_avant_creation_compte('{"user":{"email":"equipe@test.fr"}}') r`);
vrai(hq.r.error, 'désactivé : ne peut plus créer de compte');
[hq] = await q(`select public.hook_avant_creation_compte('{"user":{"email":"Vide@test.fr"}}') r`);
vrai(JSON.stringify(hq.r) === '{}', 'hook : un membre actif, même sans accès, peut créer son compte');
await comme('admin@test.fr', () => q(`update public.membres set actif = true where email = 'equipe@test.fr'`));
vrai(await peut('equipe@test.fr', 'exposants', 'ecriture') === true, 'réactivé : les accès reviennent');
vrai((await q(`select count(*)::int n from public.journal where section = 'membres' and action = 'modification' and details->>'email' = 'equipe@test.fr' and details ? 'actif'`))[0].n === 2, 'journal : désactivation et réactivation');

// Journal : les lignes du QG réservées à l'admin complet
vrai((await comme('comite@test.fr', () => q(`select * from public.journal where section in ('membres', 'acces')`))).length === 0, 'le comité ne lit pas le journal des accès');
vrai((await comme('comite@test.fr', () => q(`select * from public.journal where section = 'exposants'`))).length > 0, 'le comité lit toujours le journal des exposants');
vrai((await comme('admin@test.fr', () => q(`select * from public.journal where section in ('membres', 'acces')`))).length > 0, 'l\'admin lit le journal des accès');
vrai((await erreur('admin@test.fr', () => q(`delete from public.journal`))) !== null, 'personne n\'efface le journal par l\'API');

// Schéma interne : seulement peut et mes_acces
vrai((await erreur('comite@test.fr', () => q(`select prive.fiche_json($1)`, [FA.id]))) !== null, 'fiche_json reste fermée aux comptes connectés');
vrai((await comme('vide@test.fr', () => q(`select droits.peut('exposants') p`)))[0].p === false, 'droits.peut ne donne rien de plus');
vrai((await erreur('vide@test.fr', () => q(`select droits.journaliser()`))) !== null, 'la fonction du journal n\'est pas appelable directement');

// Suppression d'un membre : ses accès partent, l'historique reste
await q(`delete from public.membres where email = 'schar@test.fr'`);
vrai((await q(`select count(*)::int n from public.acces where email = 'schar@test.fr'`))[0].n === 0, 'suppression d\'un membre : ses accès sont retirés');
vrai((await q(`select count(*)::int n from public.journal where details->>'email' = 'schar@test.fr'`))[0].n > 3, 'suppression d\'un membre : l\'historique reste');

console.log('\n19. QG : outils et documents des outils');
// Membres pour les outils (fictifs) : écriture sur le plan, artistes sans contrats, technique seule, activation ciblée
await db.exec(`
  insert into public.membres (email, nom) values ('planw@test.fr', 'Plan écriture'), ('art@test.fr', 'Artistes'), ('tech@test.fr', 'Technique'), ('lib@test.fr', 'Activation ciblée');
  insert into public.acces (email, rubrique, cible, niveau) values
    ('planw@test.fr', 'plan', null, 'ecriture'), ('art@test.fr', 'artistes', null, 'ecriture'),
    ('tech@test.fr', 'technique', null, 'lecture'), ('lib@test.fr', 'activations', 'liberlo', 'lecture');
`);
// Les outils sont créés par l'admin (comme le fera l'import)
await comme('admin@test.fr', () => db.exec(`
  insert into public.outils (id, titre, onglet, rubrique, cible, aussi, ordre, html) values
    ('implantcad', 'Plan coté', 'plan', 'plan', null, '{}', 1, '<html>plan</html>'),
    ('scene', 'Scène', 'plan', 'plan', null, '{technique}', 2, '<html>scene</html>'),
    ('artistes', 'Artistes', 'artistes', 'artistes', null, '{technique}', 1, '<html>artistes</html>'),
    ('artistes-budget', 'Budget artistes', 'artistes', 'artistes_contrats', null, '{}', 9, ''),
    ('technique-rider', 'Rider technique', 'technique', 'technique', null, '{}', 9, ''),
    ('liberlo', 'Activation A', 'activations', 'activations', 'liberlo', '{}', 1, '<html>a</html>'),
    ('matin-leger', 'Activation B', 'activations', 'activations', 'matin-leger', '{}', 2, '<html>b</html>');
  insert into public.outils_docs (outil, chemin, doc_id, donnees) values
    ('implantcad', 'projects', 'p1', '{"nom": "Plan H"}'), ('implantcad', '_fichiers', 'site/global.json', '{"type": "application/json", "texte": "{}"}'),
    ('scene', '_local', 'flore-sceno-P7', '{"v": 1}'),
    ('artistes', 'donnees', 'artistes', '{"ARTISTS": []}'), ('artistes-budget', 'donnees', 'budget', '{"ENVELOPE": 1}'),
    ('technique-rider', 'donnees', 'rider', '{"TECH_INFO": []}'),
    ('liberlo', '_local', 'x', '{}'), ('matin-leger', '_local', 'y', '{}');
`));
const outilsDe = async (email) => (await comme(email, () => q(`select id from public.outils order by id`))).map(r => r.id).join(',');
const docsDe = async (email) => (await comme(email, () => q(`select outil || '/' || chemin || '/' || doc_id d from public.outils_docs order by 1`))).map(r => r.d).join(',');

// Anon : rien
vrai((await q(`select has_table_privilege('anon', 'public.outils', 'select') a, has_table_privilege('anon', 'public.outils_docs', 'select') b`)).every(r => !r.a && !r.b), 'anon : aucun droit sur outils et outils_docs');
for (const f of ['droits.outils_permis(text)', 'droits.outils_lisibles()', 'droits.peut_outil(text, text)', 'public.peut_outil(text, text)', 'droits.outils_journal()', 'droits.outils_docs_avant()']) {
  vrai((await q(`select has_function_privilege('anon', '${f}', 'execute') p`))[0].p === false, `anon n'a pas le droit d'exécuter ${f}`);
}
vrai((await erreur(null, () => q(`select * from public.outils_docs`))) !== null, 'anon : lecture des documents refusée');

// Ce que chacun voit
vrai(await outilsDe('admin@test.fr') === 'artistes,artistes-budget,implantcad,liberlo,matin-leger,scene,technique-rider', 'admin : tous les outils');
vrai(await outilsDe('plan@test.fr') === 'implantcad,scene', 'plan en lecture : les outils du plan');
vrai(await docsDe('plan@test.fr') === 'implantcad/_fichiers/site/global.json,implantcad/projects/p1,scene/_local/flore-sceno-P7', 'plan en lecture : les documents du plan, fichiers compris');
vrai(await outilsDe('art@test.fr') === 'artistes', 'artistes sans contrats : pas l\'outil budget');
vrai(await docsDe('art@test.fr') === 'artistes/donnees/artistes', 'artistes sans contrats : jamais le document du budget');
vrai((await comme('art@test.fr', () => q(`select * from public.outils_docs where outil = 'artistes-budget'`))).length === 0, 'artistes sans contrats : même en le demandant directement');
vrai((await comme('art@test.fr', () => q(`select public.peut_outil('artistes-budget', 'lecture') p`)))[0].p === false, 'peut_outil : budget refusé sans artistes_contrats');
vrai(await outilsDe('tech@test.fr') === 'artistes,scene,technique-rider', 'technique : le rider, et le code d\'artistes et de la scène (aussi)');
vrai(await docsDe('tech@test.fr') === 'technique-rider/donnees/rider', 'technique : « aussi » ouvre le code, jamais les données des autres outils');
vrai(await outilsDe('lib@test.fr') === 'liberlo', 'activation ciblée : seulement son outil');
vrai(await docsDe('lib@test.fr') === 'liberlo/_local/x', 'activation ciblée : seulement ses documents');
vrai(await outilsDe('vide@test.fr') === '' && await docsDe('vide@test.fr') === '', 'sans accès : rien');
vrai(await outilsDe('comite@test.fr') === '' && await docsDe('comite@test.fr') === '', 'exposants en lecture : aucun outil');
vrai((await comme('admin@test.fr', () => q(`select page from public.outils where id in ('artistes', 'artistes-budget') order by id`))).map(r => r.page).join() === 'true,false', 'page : faux pour un outil de données seules');

// Écritures
vrai((await erreur('plan@test.fr', () => q(`insert into public.outils_docs (outil, chemin, doc_id) values ('implantcad', 'projects', 'p2')`))) !== null, 'plan en lecture : ajout refusé');
vrai((await comme('plan@test.fr', () => q(`update public.outils_docs set donnees = '{"x":1}' where outil = 'implantcad' returning id`))).length === 0, 'plan en lecture : modification sans effet');
vrai((await comme('plan@test.fr', () => q(`delete from public.outils_docs where outil = 'implantcad' returning id`))).length === 0, 'plan en lecture : suppression sans effet');
vrai((await comme('plan@test.fr', () => q(`select public.peut_outil('implantcad', 'ecriture') e, public.peut_outil('implantcad') l`)))[0].e === false, 'peut_outil : lecture seule');
await comme('planw@test.fr', () => q(`insert into public.outils_docs (outil, chemin, doc_id, donnees) values ('implantcad', 'projects', 'p2', '{"nom": "v1"}')`));
let [d2] = await q(`select version, maj_par, cree_le from public.outils_docs where outil = 'implantcad' and doc_id = 'p2'`);
vrai(d2.version === 1 && d2.maj_par === 'planw@test.fr', 'plan en écriture : ajout, version 1, auteur noté');
await comme('planw@test.fr', () => q(`insert into public.outils_docs (outil, chemin, doc_id, donnees) values ('implantcad', 'projects', 'p2', '{"nom": "v2"}')
  on conflict (outil, chemin, doc_id) do update set donnees = excluded.donnees`));
let [d3] = await q(`select version, donnees, cree_le from public.outils_docs where outil = 'implantcad' and doc_id = 'p2'`);
vrai(d3.version === 2 && d3.donnees.nom === 'v2' && +d3.cree_le === +d2.cree_le, 'écriture par dessus (set) : version 2, date de création gardée');
vrai((await erreur('planw@test.fr', () => q(`insert into public.outils_docs (outil, chemin, doc_id) values ('implantcad', '_fichiers', 'bg/x.png')`))) !== null, 'fichiers protégés : ajout réservé à l\'admin');
vrai((await comme('planw@test.fr', () => q(`update public.outils_docs set donnees = '{}' where chemin = '_fichiers' returning id`))).length === 0, 'fichiers protégés : modification réservée à l\'admin');
vrai((await erreur('planw@test.fr', () => q(`insert into public.outils_docs (outil, chemin, doc_id) values ('artistes', 'donnees', 'x')`))) !== null, 'plan en écriture : rien sur un autre outil');
vrai((await erreur('planw@test.fr', () => q(`update public.outils_docs set doc_id = 'p3' where outil = 'implantcad' and doc_id = 'p2'`))) !== null, 'un document ne change pas d\'adresse');
vrai((await erreur('planw@test.fr', () => q(`insert into public.outils_docs (outil, chemin, doc_id) values ('implantcad', 'projects', 'p1')`))) !== null, 'unicité (outil, chemin, doc_id)');
vrai((await erreur('planw@test.fr', () => q(`insert into public.outils (id, titre, onglet, rubrique) values ('intrus', 'x', 'plan', 'plan')`))) !== null, 'seul l\'admin crée un outil');
vrai((await comme('planw@test.fr', () => q(`update public.outils set html = 'pirate' where id = 'implantcad' returning id`))).length === 0, 'seul l\'admin modifie la page d\'un outil');
// Import des outils (requêtes telles que l'API les envoie) : ajout simple puis mise à jour ; l'ajout-remplacement
// (on conflict) d'un outil nouveau bute sur la règle de lecture, qui ne voit pas encore la ligne en cours d'ajout
vrai((await erreur('admin@test.fr', () => q(`insert into public.outils (id, titre, onglet, rubrique) values ('essai-import', 'x', 'plan', 'plan') returning 1`))) === null, 'import : ajout simple d\'un outil par l\'admin');
vrai((await erreur('admin@test.fr', () => q(`update public.outils set titre = 'y' where id = 'essai-import' returning 1`))) === null, 'import : mise à jour d\'un outil existant');
vrai((await erreur('admin@test.fr', () => q(`insert into public.outils (id, titre, onglet, rubrique) values ('essai-import2', 'x', 'plan', 'plan') on conflict (id) do update set titre = excluded.titre returning 1`))) !== null, 'import : l\'ajout-remplacement d\'un outil nouveau est refusé (d\'où l\'ajout simple)');
vrai((await erreur('admin@test.fr', () => q(`insert into public.outils_docs (outil, chemin, doc_id) values ('essai-import', 'donnees', 'a') on conflict (outil, chemin, doc_id) do update set donnees = excluded.donnees returning 1`))) === null, 'import : ajout-remplacement des documents d\'un outil existant');
await comme('admin@test.fr', () => q(`delete from public.outils where id = 'essai-import'`));
vrai((await erreur('art@test.fr', () => q(`insert into public.outils_docs (outil, chemin, doc_id) values ('artistes-budget', 'donnees', 'x')`))) !== null, 'artistes sans contrats : écriture du budget refusée');
vrai((await erreur('tech@test.fr', () => q(`insert into public.outils_docs (outil, chemin, doc_id) values ('artistes', 'donnees', 'x')`))) !== null, 'technique : « aussi » ne donne aucune écriture');
vrai((await erreur('planw@test.fr', () => q(`insert into public.outils_docs (outil, chemin, doc_id, donnees) values ('implantcad', '_local', 'profil', '{"valeur": {"nom": "A", "IBAN": "FR76 0000"}}')`))) !== null, 'IBAN refusé par la base (clé à n\'importe quel niveau, majuscules comprises)');
vrai((await erreur('planw@test.fr', () => q(`insert into public.outils_docs (outil, chemin, doc_id, donnees) values ('implantcad', '_local', 'profil', '{"valeur": {"nom": "A", "iban": ""}}')`))) === null, 'IBAN vide : accepté (le champ existe dans le profil)');
vrai((await erreur('planw@test.fr', () => q(`update public.outils_docs set donnees = '{"valeur": {"nom": "A", "liste": [{"iban": "FR76"}]}}' where doc_id = 'profil'`))) !== null, 'IBAN refusé aussi en modification, même dans une liste');
await comme('planw@test.fr', () => q(`delete from public.outils_docs where doc_id = 'profil'`));
await comme('planw@test.fr', () => q(`delete from public.outils_docs where outil = 'implantcad' and doc_id = 'p2'`));
vrai((await q(`select count(*)::int n from public.outils_docs where doc_id = 'p2'`))[0].n === 0, 'plan en écriture : suppression');

// Journal
const jo = await q(`select qui, action, details from public.journal where section = 'outils_docs' and details->>'doc_id' = 'p2' order by id`);
vrai(jo.map(j => j.action).join() === 'ajout,modification,suppression' && jo.every(j => j.qui === 'planw@test.fr'), 'journal : ajout, modification, suppression, avec l\'auteur');
vrai(jo.every(j => !('donnees' in j.details) && j.details.outil === 'implantcad' && j.details.chemin === 'projects'), 'journal : outil, chemin, document, sans le contenu');
await comme('admin@test.fr', () => q(`update public.outils set html = '<html>plan v2</html>' where id = 'implantcad'`));
const [jh] = await q(`select qui, details from public.journal where section = 'outils' and action = 'modification' order by id desc limit 1`);
vrai(jh.qui === 'admin@test.fr' && jh.details.outil === 'implantcad' && JSON.stringify(jh.details.champs) === '["html"]' && !JSON.stringify(jh.details).includes('plan v2'), 'journal : changement de page noté sans recopier le HTML');
vrai((await comme('equipe@test.fr', () => q(`select * from public.journal where section in ('outils', 'outils_docs')`))).length === 0, 'journal des outils : invisible pour qui voit seulement les exposants');
vrai((await comme('equipe@test.fr', () => q(`select * from public.journal where section = 'exposants'`))).length > 0, 'journal des exposants : toujours visible pour l\'équipe');
vrai((await comme('admin@test.fr', () => q(`select * from public.journal where section in ('outils', 'outils_docs')`))).length > 0, 'journal des outils : visible pour l\'admin');

// Désactivation, suppression d'un outil, temps réel
await q(`update public.membres set actif = false where email = 'plan@test.fr'`);
vrai(await outilsDe('plan@test.fr') === '' && await docsDe('plan@test.fr') === '', 'membre désactivé : plus aucun outil ni document');
await q(`update public.membres set actif = true where email = 'plan@test.fr'`);
await comme('admin@test.fr', () => q(`delete from public.outils where id = 'matin-leger'`));
vrai((await q(`select count(*)::int n from public.outils_docs where outil = 'matin-leger'`))[0].n === 0, 'suppression d\'un outil : ses documents partent');
vrai((await q(`select count(*)::int n from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'outils_docs'`))[0].n === 1, 'temps réel : outils_docs publié');
vrai((await q(`select count(*)::int n from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'outils'`))[0].n === 0, 'temps réel : la table outils (pages) n\'est pas diffusée');

console.log('\n20. QG : emplacements du plan');
vrai((await q(`select has_table_privilege('anon', 'public.emplacements', 'select') a`))[0].a === false, 'anon : aucun droit sur les emplacements');
for (const f of ['droits.emplacements_avant()', 'droits.emplacements_relier()']) {
  vrai((await q(`select has_function_privilege('anon', '${f}', 'execute') p`))[0].p === false, `anon n'a pas le droit d'exécuter ${f}`);
}
await comme('admin@test.fr', () => q(`insert into public.emplacements (num, hall, type, largeur, profondeur, surface, phase, eau) values
  ('B01', 'B', 'exposant', 3, 3, 9, 'P1', true), ('B02', 'B', 'exposant', 3, 2, 6, 'P2', false), ('L01', 'A', 'loge', 2.5, 4, 10, null, false)`));
vrai((await erreur('admin@test.fr', () => q(`insert into public.emplacements (num, hall, type) values ('b-03', 'B', 'exposant')`))) !== null, 'numéro en minuscules refusé');
vrai((await erreur('admin@test.fr', () => q(`insert into public.emplacements (num, hall, type) values ('B01', 'B', 'exposant')`))) !== null, 'numéro unique');
const empl = async (email) => (await comme(email, () => q(`select num from public.emplacements order by num`))).map(r => r.num).join(',');
vrai(await empl('plan@test.fr') === 'B01,B02,L01', 'plan en lecture : voit les emplacements');
vrai(await empl('comite@test.fr') === 'B01,B02,L01', 'exposants en lecture : voit les emplacements');
vrai(await empl('tech@test.fr') === '' && await empl('vide@test.fr') === '' && await empl('art@test.fr') === '', 'technique, artistes, sans accès : rien');
vrai((await erreur(null, () => q(`select * from public.emplacements`))) !== null, 'anon : lecture refusée');
const numA = async () => (await q(`select numero_emplacement n from public.exposants where id = $1`, [A.id]))[0].n;
await comme('planw@test.fr', () => q(`update public.emplacements set exposant_id = $1 where num = 'B01'`, [A.id]));
vrai((await q(`select statut from public.emplacements where num = 'B01'`))[0].statut === 'option' && await numA() === 'B01', 'plan en écriture : attribution, statut « option », numéro recopié sur la fiche');
await comme('equipe@test.fr', () => q(`update public.emplacements set exposant_id = $1, statut = 'attribue' where num = 'B02'`, [A.id]));
vrai(await numA() === 'B01, B02', 'exposants en écriture : second emplacement, numéros séparés par une virgule');
vrai((await comme('plan@test.fr', () => q(`update public.emplacements set exposant_id = null where num = 'B01' returning id`))).length === 0, 'plan en lecture : attribution sans effet');
vrai((await comme('comite@test.fr', () => q(`update public.emplacements set note = 'x' returning id`))).length === 0, 'exposants en lecture : modification sans effet');
await comme('planw@test.fr', () => q(`update public.emplacements set statut = 'retire' where num = 'B02'`));
vrai(await numA() === 'B01', 'emplacement retiré : ne compte plus sur la fiche');
await comme('planw@test.fr', () => q(`update public.emplacements set exposant_id = null where num = 'B01'`));
vrai((await q(`select statut from public.emplacements where num = 'B01'`))[0].statut === 'libre' && await numA() === null, 'retrait : statut « libre », numéro effacé de la fiche');
vrai((await comme('planw@test.fr', () => q(`delete from public.emplacements returning id`))).length === 0, 'suppression : refusée hors admin complet');
const je = await q(`select qui, action, details from public.journal where section = 'emplacements' and details->>'num' = 'B01' order by id`);
vrai(je.length === 3 && je[1].qui === 'planw@test.fr' && je[1].details.apres_exposant === A.id && je[2].details.avant_exposant === A.id, 'journal : attribution et retrait, avec l\'auteur');
vrai((await q(`select maj_par from public.emplacements where num = 'B01'`))[0].maj_par === 'planw@test.fr', 'emplacement : auteur de la dernière modification');
vrai((await q(`select count(*)::int n from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'emplacements'`))[0].n === 1, 'temps réel : emplacements publié');

console.log('\n20 bis. QG : implantation en vigueur (ImplantCAD, source unique du plan)');
{
  vrai((await q(`select has_table_privilege('anon', 'public.implantation', 'select') a`))[0].a === false, 'anon : aucun droit sur l\'implantation');
  vrai((await q(`select has_function_privilege('anon', 'public.implantation_publier(jsonb, jsonb, boolean, jsonb)', 'execute') p`))[0].p === false, 'anon ne peut pas publier le plan');
  vrai((await q(`select has_function_privilege('anon', 'droits.implantation_voulu(jsonb)', 'execute') p`))[0].p === false, 'anon n\'exécute pas droits.implantation_voulu');
  // État de départ : B01 libre, B02 retiré (structure A), L01 libre (section 20)
  const st = (n, x, y, o = {}) => ({ hall: 'B', type: 'exposant', libelle: '3 × 3', largeur: 3, profondeur: 3, surface: 9, eau: false, kw: 0.9, x, y, rotation: 0, ...o });
  const plan = (rev, objets = [{ id: 'o1', type: 'rect', layer: 'stands', num: 'B01' }]) => ({ projet: 'ptest01', nom: 'Plan de test', rev, indice: 'J', site: { w: 100, h: 80 }, calques: [{ id: 'stands' }], objets });
  const publier = (email, p, e, simu = false) => comme(email, () => q(`select public.implantation_publier($1, $2, $3) b`, [JSON.stringify(p), JSON.stringify(e), simu])).then(r => r[0].b);
  const E1 = { B01: st('B01', 10, 10), L01: st('L01', 0, 0, { hall: 'A', type: 'loge', libelle: 'Loge', largeur: 2.5, profondeur: 4, surface: 10, kw: null }), 'B-77': st('B-77', 20, 10), 'b-78': st('b-78', 23, 10, { hall: 'Z', type: 'inconnu', phase: 'P2' }), 'pas valide!': st('x', 0, 0) };
  vrai(!!(await erreur('plan@test.fr', () => q(`select public.implantation_publier($1, $2)`, [JSON.stringify(plan(1)), JSON.stringify(E1)]))), 'plan en lecture : publication refusée');
  vrai(!!(await erreur('equipe@test.fr', () => q(`select public.implantation_publier($1, $2)`, [JSON.stringify(plan(1)), JSON.stringify(E1)]))), 'exposants en écriture sans le plan : publication refusée');
  vrai(!!(await erreur(null, () => q(`select public.implantation_publier($1, $2)`, [JSON.stringify(plan(1)), JSON.stringify(E1)]))), 'anon : publication refusée');
  const nbAvant = (await q(`select count(*)::int n from public.emplacements`))[0].n;
  let b = await publier('planw@test.fr', plan(1), E1, true);
  vrai(b.simulation === true && b.ajouts.join() === 'B-77,B-78' && b.maj.join() === 'B01,L01' && b.invalides.join() === 'pas valide!', 'simulation : ajouts, mises à jour et numéros invalides annoncés');
  vrai((await q(`select count(*)::int n from public.emplacements`))[0].n === nbAvant && (await q(`select count(*)::int n from public.implantation`))[0].n === 0, 'simulation : rien n\'est écrit');
  b = await publier('planw@test.fr', plan(1), E1);
  const em = async (num) => (await q(`select * from public.emplacements where num = $1`, [num]))[0];
  vrai(b.ajouts.length === 2 && (await em('B-78')).hall === 'autre' && (await em('B-78')).type === 'autre' && (await em('B-78')).phase === 'P2', 'publication : nouveaux emplacements créés, valeurs hors liste ramenées à « autre »');
  vrai(Number((await em('B01')).x) === 10 && (await em('B01')).indice === 'J', 'publication : géométrie et indice reportés');
  const [im] = await q(`select projet, rev, indice, publie_par, jsonb_array_length(objets) n, bilan from public.implantation`);
  vrai(im.projet === 'ptest01' && im.rev === 1 && im.n === 1 && im.publie_par === 'planw@test.fr' && im.bilan.ajouts.length === 2, 'implantation : plan en vigueur enregistré avec son auteur et son bilan');
  // Attribution, puis le stand bouge et grandit dans ImplantCAD : la structure et le statut restent
  await comme('planw@test.fr', () => q(`update public.emplacements set exposant_id = $1, statut = 'attribue' where num = 'B-77'`, [A.id]));
  b = await publier('planw@test.fr', plan(2), { ...E1, 'B-77': st('B-77', 30, 12, { largeur: 6, surface: 18 }) });
  let e77 = await em('B-77');
  vrai(e77.exposant_id === A.id && e77.statut === 'attribue' && Number(e77.x) === 30 && Number(e77.largeur) === 6, 'déplacé et agrandi : structure et statut gardés, géométrie à jour');
  // Stand supprimé dans ImplantCAD : B-77 (attribué) signalé, B-78 (libre) retiré
  const E2 = { B01: E1.B01, L01: E1.L01 };
  b = await publier('planw@test.fr', plan(3), E2);
  e77 = await em('B-77');
  vrai(b.hors_plan.length === 1 && b.hors_plan[0].num === 'B-77' && b.hors_plan[0].nouveau === true && b.retires.join() === 'B-78', 'bilan : stand attribué supprimé signalé, stand libre retiré');
  vrai(e77.hors_plan === true && e77.exposant_id === A.id && e77.statut === 'attribue' && !!e77.hors_plan_le, 'hors plan : la structure, le statut et la date sont gardés (rien n\'est effacé)');
  vrai((await q(`select numero_emplacement n from public.exposants where id = $1`, [A.id]))[0].n === 'B-77', 'hors plan : le numéro reste sur la fiche de la structure');
  vrai((await em('B-78')).statut === 'retire', 'emplacement libre absent du plan : statut « retire », ligne gardée');
  b = await publier('planw@test.fr', plan(3), E2, true);
  vrai(b.hors_plan.length === 1 && b.hors_plan[0].nouveau === false && b.retires.length === 0, 'republication : le stand hors plan reste signalé, rien d\'autre ne bouge');
  vrai(!!(await erreur('planw@test.fr', () => q(`select public.implantation_publier($1, $2)`, [JSON.stringify(plan(2)), JSON.stringify(E2)]))), 'révision plus ancienne que celle publiée : refusée');
  // Le stand revient dans le plan : il n'est plus hors plan
  b = await publier('planw@test.fr', plan(4), E1);
  e77 = await em('B-77');
  vrai(e77.hors_plan === false && e77.hors_plan_le === null && e77.statut === 'attribue' && b.revenus.includes('B-77') && b.revenus.includes('B-78'), 'stand revenu : plus hors plan, structure gardée ; stand retiré revenu');
  vrai((await em('B-78')).statut === 'libre', 'stand retiré revenu sans structure : statut « libre »');
  // Hors plan puis libéré : passe en « retire »
  await publier('planw@test.fr', plan(5), E2);
  await comme('planw@test.fr', () => q(`update public.emplacements set exposant_id = null where num = 'B-77'`));
  e77 = await em('B-77');
  vrai(e77.statut === 'retire' && e77.hors_plan === false && (await q(`select numero_emplacement n from public.exposants where id = $1`, [A.id]))[0].n === null, 'stand hors plan libéré : statut « retire », numéro effacé de la fiche');
  // Changer de plan en vigueur (autre projet) : accepté
  b = await publier('planw@test.fr', { ...plan(1), projet: 'pautre2' }, E2);
  vrai((await q(`select projet, rev from public.implantation`))[0].projet === 'pautre2', 'autre projet désigné comme plan en vigueur : accepté');
  vrai((await q(`select count(*)::int n from public.implantation`))[0].n === 1 && !!(await erreur('admin@test.fr', () => q(`insert into public.implantation (id, projet) values ('autre', 'x')`))), 'une seule ligne de plan en vigueur');
  // Lecture
  const lit = async (email) => (await comme(email, () => q(`select projet from public.implantation`))).length;
  vrai(await lit('plan@test.fr') === 1 && await lit('tech@test.fr') === 1 && await lit('comite@test.fr') === 1, 'lecture : plan, technique (Scène 3D) et exposants');
  vrai(await lit('vide@test.fr') === 0 && await lit('art@test.fr') === 0, 'lecture : rien sans accès ni pour les artistes');
  vrai((await comme('plan@test.fr', () => q(`update public.implantation set nom = 'x' returning id`))).length === 0, 'plan en lecture : implantation non modifiable');
  vrai((await comme('planw@test.fr', () => q(`delete from public.implantation returning id`))).length === 0, 'suppression de l\'implantation : admin complet seulement');
  // Clé secrète (scripts de Claude) : publication possible
  await db.exec('begin'); await db.exec('set local role service_role');
  let okService = true; try { await db.query(`select public.implantation_publier($1, $2, true)`, [JSON.stringify(plan(9)), JSON.stringify(E2)]); } catch (e) { okService = false; }
  await db.exec('rollback');
  vrai(okService, 'clé secrète : publication possible');
  const jl = await q(`select qui, details from public.journal where section = 'implantation' order by id`);
  vrai(jl.length >= 6 && jl[0].qui === 'planw@test.fr' && jl[0].details.rev === 1 && !('objets' in jl[0].details && Array.isArray(jl[0].details.objets)), 'journal : une ligne par publication, sans les objets');
  vrai((await q(`select count(*)::int n from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'implantation'`))[0].n === 1, 'temps réel : implantation publiée');
  // Zones d'accès (accréditations) : même source que les emplacements
  vrai((await q(`select has_table_privilege('anon', 'public.zones', 'select') a`))[0].a === false, 'anon : aucun droit sur les zones d\'accès');
  vrai((await q(`select string_agg(code, ',' order by ordre) c from public.zones`))[0].c === 'public,backstage,scene,montage', 'zones : les 4 codes de base (public, backstage, scene, montage)');
  const carre = (x, y, c = 5) => [{ pts: [[x, y], [x + c, y], [x + c, y + c], [x, y + c]] }];
  const Z1 = [{ code: 'public', geometrie: carre(0, 0), surface: 25 }, { code: 'Backstage', geometrie: carre(40, 0, 3) },
    { code: 'vip', libelle: 'Espace invités', couleur: '#123456', geometrie: carre(60, 0) }, { code: 'Pas valide!', geometrie: carre(0, 0) }];
  const publierZ = (p, z, simu = false) => comme('planw@test.fr', () => q(`select public.implantation_publier($1, $2, $3, $4) b`, [JSON.stringify(p), JSON.stringify(E2), simu, JSON.stringify(z)])).then(r => r[0].b);
  const zon = async () => Object.fromEntries((await q(`select code, libelle, couleur, geometrie, surface from public.zones`)).map(r => [r.code, r]));
  b = await publierZ({ ...plan(2), projet: 'pautre2' }, Z1, true);
  vrai(b.zones.join() === 'backstage,public,vip' && (await zon()).public.geometrie.length === 0, 'zones : simulation annoncée, rien n\'est écrit');
  b = await publierZ({ ...plan(2), projet: 'pautre2' }, Z1);
  let zz = await zon();
  vrai(zz.public.geometrie[0].pts.length === 4 && Number(zz.public.surface) === 25 && zz.backstage.geometrie.length === 1, 'zones : géométrie publiée depuis ImplantCAD, code normalisé');
  vrai(zz.vip && zz.vip.libelle === 'Espace invités' && zz.vip.couleur === '#123456' && !zz['pas valide!'], 'zones : nouveau code ajouté avec son libellé, code invalide écarté');
  await comme('planw@test.fr', () => q(`update public.zones set libelle = 'Public (tout le site)' where code = 'public'`));
  b = await publierZ({ ...plan(3), projet: 'pautre2' }, [{ code: 'public', libelle: 'Autre', geometrie: carre(1, 1) }]);
  zz = await zon();
  vrai(zz.public.libelle === 'Public (tout le site)' && zz.public.geometrie[0].pts[0][0] === 1, 'zones : le libellé du QG est gardé, la géométrie suit le plan');
  vrai(b.zones_vides.join() === 'backstage,vip' && zz.vip.geometrie.length === 0 && zz.backstage.libelle === 'Backstage et loges', 'zones : une zone plus dessinée garde sa ligne, géométrie vidée');
  await publier('planw@test.fr', { ...plan(4), projet: 'pautre2' }, E2);
  vrai((await zon()).public.geometrie.length === 1, 'zones : publication sans zones (ancien appel), zones inchangées');
  vrai(!!(await erreur('planw@test.fr', () => q(`select public.implantation_publier($1, $2, false, '{"code": "x"}')`, [JSON.stringify({ ...plan(5), projet: 'pautre2' }), JSON.stringify(E2)]))), 'zones : liste invalide refusée');
  await q(`insert into public.membres (email, nom) values ('invit@test.fr', 'Invitations') on conflict do nothing`);
  await q(`insert into public.acces (email, rubrique, cible, niveau) values ('invit@test.fr', 'invitations', null, 'lecture')`);
  const litZ = async (email) => (await comme(email, () => q(`select code from public.zones`))).length;
  vrai(await litZ('invit@test.fr') === 5 && await litZ('plan@test.fr') === 5 && await litZ('tech@test.fr') === 5, 'zones : lisibles par plan, invitations et technique');
  vrai(await litZ('vide@test.fr') === 0 && await litZ('art@test.fr') === 0, 'zones : invisibles sans accès');
  vrai(!!(await erreur('invit@test.fr', () => q(`insert into public.zones (code, libelle) values ('presse', 'Presse')`))), 'zones : invitations en lecture ne crée pas de zone');
  await comme('planw@test.fr', () => q(`insert into public.zones (code, libelle, couleur) values ('presse', 'Presse', '#2E7FB8')`));
  vrai((await q(`select maj_par from public.zones where code = 'presse'`))[0].maj_par === 'planw@test.fr', 'zones : ajout d\'un code par le plan en écriture, auteur noté');
  vrai(!!(await erreur('planw@test.fr', () => q(`insert into public.zones (code, libelle) values ('Mauvais Code', 'x')`))), 'zones : code stable en minuscules exigé');
  vrai((await comme('planw@test.fr', () => q(`delete from public.zones where code = 'presse' returning code`))).length === 0, 'zones : suppression réservée à l\'admin complet');
  vrai((await q(`select count(*)::int n from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'zones'`))[0].n === 1, 'temps réel : zones publiées');
  await db.exec(`delete from public.zones where code in ('presse', 'vip'); update public.zones set geometrie = '[]', surface = null, libelle = 'Public' where code = 'public'`);
  await q(`delete from public.acces where email = 'invit@test.fr'`);
  // Retour à l'état de la section 20 pour la suite
  await q(`delete from public.emplacements where num in ('B-77', 'B-78')`);
  await q(`update public.emplacements set x = null, y = null, indice = 'H' where num in ('B01', 'L01')`);
}

// --- Clé secrète (service_role) : lecture et écriture directes, anon toujours fermé ---
async function commeService(fn) { await db.exec('begin'); try { await db.exec('set local role service_role'); const r = await fn(); await db.exec('rollback'); return r; } catch (e) { await db.exec('rollback'); throw e; } }
vrai((await commeService(() => q(`select count(*)::int n from public.outils`)))[0].n >= 0, 'clé secrète : lecture des outils');
vrai((await commeService(() => q(`update public.parametres set annonce = annonce returning id`))).length >= 0, 'clé secrète : écriture des paramètres');
vrai((await commeService(() => q(`select count(*)::int n from public.exposants`)))[0].n === (await q(`select count(*)::int n from public.exposants`))[0].n, 'clé secrète : voit toutes les structures (passe la RLS)');
vrai(!!(await erreur(null, () => q(`select id from public.outils limit 1`))), 'anon : toujours aucun droit sur les outils');

// --- Socle commun : partenaires, documents versionnés, livrables, invités, artistes, budget ---
await db.exec(`
  insert into public.membres (email, nom) values ('parte@test.fr', 'Partenaire Schär seul'), ('compta@test.fr', 'Compta'), ('artiste@test.fr', 'Artistes');
  insert into public.acces (email, rubrique, cible, niveau) values ('parte@test.fr', 'partenaires', 'schar', 'ecriture'),
    ('compta@test.fr', 'compta', null, 'lecture'), ('artiste@test.fr', 'artistes', null, 'ecriture');
  insert into public.partenaires (slug, nom, palier, montant_ht, statut) values ('schar', 'Schär', 'majeur', 6000, 'signe'),
    ('secret', 'Partenaire non annoncé', 'majeur', 6000, 'negociation'), ('pizza', 'Pizza', 'officiel', 4000, 'signe');
  insert into public.artistes (slug, nom, statut) values ('artiste-a', 'Artiste A', 'contrat_signe');
  insert into public.artistes_couts (artiste_id, categorie, libelle, montant_ht) select id, 'cachet', 'Cachet', 3456 from public.artistes where slug = 'artiste-a';
  insert into public.artistes_couts (categorie, libelle, montant_ht) values ('reserve', 'Réserve', 1000), ('partage', 'Loges', null);
  insert into public.budget_lignes (code, bloc, poste, pu_ht, source) values ('L10', 'Recette', 'Emplacement exposant', 99, 'emplacements');
`);
const sch = (await q(`select id from public.partenaires where slug = 'schar'`))[0].id;
const sec = (await q(`select id from public.partenaires where slug = 'secret'`))[0].id;
vrai((await comme('parte@test.fr', () => q(`select slug from public.partenaires order by slug`))).map(r => r.slug).join() === 'schar', 'partenaires : accès à un seul partenaire, ne voit que lui');
vrai((await comme('parte@test.fr', () => q(`update public.partenaires set note = 'ok' where id = $1 returning id`, [sec]))).length === 0, 'partenaires : ne modifie pas un autre partenaire');
vrai(!!(await erreur('parte@test.fr', () => q(`insert into public.partenaires (slug, nom) values ('nouveau', 'Nouveau')`))), 'partenaires : accès ciblé, pas de création');
vrai((await comme('equipe@test.fr', () => q(`select id from public.partenaires`))).length === 0, 'partenaires : invisibles pour un membre exposants');
vrai((await comme('admin@test.fr', () => q(`select id from public.partenaires`))).length === 3, 'partenaires : tous visibles pour l\'admin complet');
vrai(!!(await erreur(null, () => q(`select id from public.partenaires`))), 'partenaires : anon refusé');
// Documents : création par l'accès ciblé, versions gardées
const doc = (await comme('parte@test.fr', () => q(`insert into public.partenaires_docs (partenaire_id, titre, html) values ($1, 'Proposition', '<p>v1</p>') returning id`, [sch])))[0].id;
await comme('parte@test.fr', () => q(`update public.partenaires_docs set html = '<p>v2</p>' where id = $1`, [doc]));
await comme('parte@test.fr', () => q(`update public.partenaires_docs set html = '<p>v3</p>' where id = $1`, [doc]));
const dv = await q(`select version, html, maj_par from public.partenaires_docs where id = $1`, [doc]);
const vv = await q(`select version, html from public.partenaires_docs_versions where doc_id = $1 order by version`, [doc]);
vrai(dv[0].version === 3 && vv.length === 2 && vv[0].html === '<p>v1</p>' && vv[1].html === '<p>v2</p>', 'documents : chaque modification garde la version précédente');
vrai(dv[0].maj_par === 'parte@test.fr', 'documents : auteur de la dernière modification');
vrai((await comme('parte@test.fr', () => q(`select version from public.partenaires_docs_versions where doc_id = $1`, [doc]))).length === 2, 'documents : versions lisibles avec l\'accès au partenaire');
vrai((await comme('equipe@test.fr', () => q(`select id from public.partenaires_docs_versions`))).length === 0, 'documents : versions invisibles sans accès');
vrai(!!(await erreur('parte@test.fr', () => q(`insert into public.partenaires_docs (partenaire_id, titre) values ($1, 'X')`, [sec]))), 'documents : pas de document chez un autre partenaire');
const jdoc = await q(`select details from public.journal where section = 'partenaires_docs' order by id desc limit 1`);
vrai(jdoc.length === 1 && jdoc[0].details.html === '(modifié)', 'journal : document noté sans son contenu');
vrai((await comme('equipe@test.fr', () => q(`select id from public.journal where section in ('partenaires', 'partenaires_docs')`))).length === 0, 'journal : historique partenaires réservé à l\'admin complet');
// Livrables
await comme('parte@test.fr', () => q(`insert into public.livrables (partenaire_id, code, libelle) values ($1, 's1', 'Logo sur le site')`, [sch]));
vrai((await comme('admin@test.fr', () => q(`select id from public.livrables`))).length === 1 && !!(await erreur('parte@test.fr', () => q(`insert into public.livrables (partenaire_id, libelle) values ($1, 'X')`, [sec]))), 'livrables : rattachés au partenaire, mêmes droits');
// Artistes : la fiche d'un côté, les montants de l'autre
vrai((await comme('artiste@test.fr', () => q(`select id from public.artistes`))).length === 1, 'artistes : fiche visible avec la rubrique artistes');
vrai((await comme('artiste@test.fr', () => q(`select id from public.artistes_couts`))).length === 0, 'artistes : montants invisibles sans artistes_contrats');
vrai((await comme('compta@test.fr', () => q(`select id from public.artistes_couts`))).length === 3, 'artistes : montants lisibles par la compta');
// Budget : lignes et réel
vrai((await comme('compta@test.fr', () => q(`select code from public.budget_lignes`))).length === 1, 'budget : lignes lisibles par la compta');
vrai((await comme('equipe@test.fr', () => q(`select code from public.budget_lignes`))).length === 0, 'budget : invisible pour un membre exposants');
vrai(!!(await erreur('compta@test.fr', () => q(`update public.budget_lignes set pu_ht = 1 where code = 'L10' returning code`).then(r => { if (!r.length) throw new Error('refus'); }))), 'budget : compta en lecture ne modifie pas');
const br = (await comme('compta@test.fr', () => q(`select public.budget_reel() r`)))[0].r;
vrai(Number(br.partenaires.montant_signe_ht) === 10000 && Number(br.partenaires.montant_en_cours_ht) === 6000, 'budget réel : partenaires signés et en cours');
vrai(Number(br.artistes.cout_compte_ht) === 3456 && Number(br.artistes.reserve_ht) === 1000 && br.artistes.a_chiffrer === 1, 'budget réel : coûts d\'artistes comptés, réserve, à chiffrer');
vrai(Number(br.stands.prix_ht) > 0 || br.stands.prix_ht === null, 'budget réel : stands calculés depuis les emplacements');
vrai(!!(await erreur('equipe@test.fr', () => q(`select public.budget_reel()`))), 'budget réel : refusé sans compta ni tableau de bord');
vrai(!!(await erreur(null, () => q(`select public.budget_reel()`))), 'budget réel : anon refusé');
vrai((await q(`select count(*)::int n from pg_publication_tables where pubname = 'supabase_realtime' and tablename in ('partenaires', 'partenaires_docs', 'livrables', 'invites', 'artistes', 'artistes_couts', 'budget_lignes')`))[0].n === 7, 'temps réel : tables du socle publiées');

// --- Lien partenaire → BP : le montant de la fiche alimente la ligne du budget ---
await db.exec(`insert into public.budget_lignes (code, bloc, poste, pu_ht, source, donnees) values ('L16', 'Recette', 'Schär', 1, 'partenaires', '{"partenaire": "schar"}')`);
await comme('parte@test.fr', () => q(`update public.partenaires set montant_ht = 52000 where slug = 'schar'`));
const l16 = (await q(`select pu_ht, maj_par from public.budget_lignes where code = 'L16'`))[0];
vrai(Number(l16.pu_ht) === 52000, 'lien BP : le montant du partenaire passe dans sa ligne du budget');
vrai(l16.maj_par === 'parte@test.fr', 'lien BP : auteur de la modification noté sur la ligne');
vrai(Number((await q(`select pu_ht from public.budget_lignes where code = 'L10'`))[0].pu_ht) === 99, 'lien BP : les autres lignes ne bougent pas');


// --- Compta : notes de frais (rubrique compta, bucket compta, jamais d'IBAN) ---
console.log('\nCompta : notes de frais');
{
  await db.exec(`
    insert into public.membres (email, nom) values ('ndf-lit@test.fr', 'Compta lecture'), ('ndf-ecrit@test.fr', 'Compta écriture');
    insert into public.acces (email, rubrique, niveau) values ('ndf-lit@test.fr', 'compta', 'lecture'), ('ndf-ecrit@test.fr', 'compta', 'ecriture');
  `);
  // IBAN fictif à la clé juste (calculé ici, aucun vrai compte)
  const num = s => s.split('').map(c => /[0-9]/.test(c) ? c : String(c.charCodeAt(0) - 55)).join('');
  const IBAN = 'FR' + String(98n - (BigInt(num('00000000000000000000000' + 'FR00')) % 97n)).padStart(2, '0') + '00000000000000000000000';
  const IBAN_GROUPES = IBAN.replace(/(.{4})/g, '$1 ').trim();
  const W = 'ndf-ecrit@test.fr', R = 'ndf-lit@test.fr';
  const ins = (who, champs) => comme(who, () => q(`insert into public.notes_de_frais (numero, lignes, total_ttc, part_flore, part_asso, explication)
    values ($1, $2, $3, $4, $5, $6) returning id, statut, maj_par`, champs));

  // anon : rien
  for (const t of ['notes_de_frais', 'notes_de_frais_reglages']) {
    vrai((await q(`select has_table_privilege('anon', 'public.${t}', 'select') a, has_table_privilege('anon', 'public.${t}', 'insert') b`)).every(r => !r.a && !r.b), `anon : aucun droit sur ${t}`);
    vrai(!!(await erreur(null, () => q(`select * from public.${t}`))), `anon : lecture de ${t} refusée`);
  }
  for (const f of ['public.prochain_numero_ndf(int)', 'droits.ndf_iban_present(text)', 'droits.ndf_avant()', 'droits.ndf_journal()'])
    vrai((await q(`select has_function_privilege('anon', '${f}', 'execute') p`))[0].p === false, `anon n'a pas le droit d'exécuter ${f}`);
  vrai(!!(await erreur(null, () => q(`select public.prochain_numero_ndf(2026)`))), 'anon : numérotation refusée');
  const [bk] = await q(`select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'compta'`);
  vrai(bk && bk.public === false && Number(bk.file_size_limit) === 10485760 && bk.allowed_mime_types.length === 3, 'fichiers : bucket compta privé, 10 Mo, PDF JPEG PNG');
  vrai((await q(`select count(*)::int n from pg_policies where (tablename like 'notes_de_frais%' or policyname like 'flore_compta%') and not (roles = '{authenticated}')`))[0].n === 0, 'règles : toutes réservées aux comptes connectés');
  vrai((await q(`select count(*)::int n from information_schema.columns where table_schema = 'public' and table_name like 'notes_de_frais%' and column_name ilike '%iban%' and column_name <> 'iban_masque'`))[0].n === 0, 'aucune colonne IBAN (seulement iban_masque, contrôlée)');
  vrai((await q(`select count(*)::int n from public.notes_de_frais_reglages`))[0].n === 1, 'réglages : une ligne vide créée par la migration');

  // Numérotation
  vrai((await comme(W, () => q(`select public.prochain_numero_ndf(2026) n`)))[0].n === 'NDF-2026-001', 'numérotation : première note de l\'année NDF-2026-001');
  const n1 = (await ins(W, ['ndf-2026-001 ', '[{"date":"2026-11-02","four":"Fournisseur exemple","motif":"Exemple","projet":"FLORE","cat":"Autre","ttc":10}]', 10, 10, 0, 'Explication exemple']))[0];
  vrai(n1 && n1.statut === 'brouillon' && n1.maj_par === W, 'écriture : brouillon créé, auteur noté');
  vrai((await q(`select numero from public.notes_de_frais where id = $1`, [n1.id]))[0].numero === 'NDF-2026-001', 'numéro normalisé en majuscules');
  vrai((await comme(W, () => q(`select public.prochain_numero_ndf(2026) n`)))[0].n === 'NDF-2026-002', 'numérotation : numéro suivant');
  await ins(W, ['NDF-2026-007', '[]', 0, 0, 0, null]);
  vrai((await comme(W, () => q(`select public.prochain_numero_ndf(2026) n`)))[0].n === 'NDF-2026-008', 'numérotation : après le plus grand numéro de l\'année');
  vrai((await comme(W, () => q(`select public.prochain_numero_ndf(2027) n`)))[0].n === 'NDF-2027-001', 'numérotation : chaque année repart à 001');
  vrai(!!(await erreur(W, () => ins(W, ['NDF-2026-001', '[]', 0, 0, 0, null]))), 'numéro unique');
  vrai(!!(await erreur(W, () => ins(W, ['NOTE-1', '[]', 0, 0, 0, null]))), 'numéro hors format refusé');
  vrai(!!(await erreur(W, () => ins(W, ['NDF-2026-009', '[]', 10, 3, 3, null]))), 'parts FLORE + association différentes du total : refusé');

  // Jamais d'IBAN
  vrai(!!(await erreur(W, () => ins(W, ['NDF-2026-010', '[]', 0, 0, 0, 'Virement sur ' + IBAN]))), 'IBAN refusé dans l\'explication');
  vrai(!!(await erreur(W, () => ins(W, ['NDF-2026-010', JSON.stringify([{ motif: 'rib ' + IBAN_GROUPES.toLowerCase(), ttc: 0 }]), 0, 0, 0, null]))), 'IBAN par groupes de 4, en minuscules, dans une ligne : refusé');
  vrai(!!(await erreur(W, () => q(`update public.notes_de_frais_reglages set demandeur_adresse = $1`, [IBAN]))), 'IBAN refusé dans les réglages');
  vrai(!(await erreur(W, () => ins(W, ['NDF-2026-010', '[]', 0, 0, 0, 'IBAN : FR76 •••• •••• 0000, référence DS0000000000000000000000000']))), 'IBAN masqué et référence ordinaire acceptés');
  vrai(!(await erreur(W, () => q(`update public.notes_de_frais set iban_masque = 'FR76 •••• 0000' where numero = 'NDF-2026-010'`))), 'IBAN masqué (pays, clé, 4 derniers caractères) accepté');
  vrai(!!(await erreur(W, () => q(`update public.notes_de_frais set iban_masque = $1 where numero = 'NDF-2026-010'`, [IBAN]))), 'colonne iban_masque : un IBAN complet est refusé');
  vrai(!!(await erreur(W, () => q(`update public.notes_de_frais set iban_masque = 'FR76 •••• 00000000' where numero = 'NDF-2026-010'`))), 'colonne iban_masque : plus de 4 caractères refusés');

  // Justificatifs et fichiers
  const chemin = `ndf/${n1.id}/j1.pdf`;
  await comme(W, () => q(`insert into storage.objects (bucket_id, name) values ('compta', $1)`, [chemin]));
  vrai(!(await erreur(W, () => q(`update public.notes_de_frais set justificatifs = $1, pdf_chemin = $2 where id = $3`, [JSON.stringify([{ code: 'J1', titre: 'Facture exemple', chemin, type_mime: 'application/pdf' }]), `ndf/${n1.id}/note.pdf`, n1.id]))), 'justificatif J1 enregistré');
  vrai(!!(await erreur(W, () => q(`update public.notes_de_frais set justificatifs = $1 where id = $2`, [JSON.stringify([{ code: 'J2', titre: 'x', chemin, type_mime: 'application/pdf' }]), n1.id]))), 'justificatifs : J1, J2… dans l\'ordre');
  vrai(!!(await erreur(W, () => q(`update public.notes_de_frais set justificatifs = $1 where id = $2`, [JSON.stringify([{ code: 'J1', titre: 'x', chemin: 'ndf/00000000-0000-4000-8000-000000000000/x.pdf', type_mime: 'application/pdf' }]), n1.id]))), 'justificatifs : fichier d\'une autre note refusé');
  vrai(!!(await erreur(W, () => q(`update public.notes_de_frais set justificatifs = $1 where id = $2`, [JSON.stringify([{ code: 'J1', titre: 'x', chemin, type_mime: 'text/html' }]), n1.id]))), 'justificatifs : type de fichier refusé');
  vrai(!!(await erreur(W, () => q(`insert into storage.objects (bucket_id, name) values ('compta', 'pirate/x.pdf')`))), 'fichiers : dossier inconnu refusé');

  // Étapes
  await comme(W, () => q(`update public.notes_de_frais set statut = 'signee' where id = $1`, [n1.id]));
  let st = (await q(`select statut, signe_le from public.notes_de_frais where id = $1`, [n1.id]))[0];
  vrai(st.statut === 'signee' && st.signe_le !== null, 'étape signée : date de signature posée');
  { const e = await erreur(W, () => q(`update public.notes_de_frais set total_ttc = 20, part_flore = 20 where id = $1`, [n1.id])); vrai(!!e && e.includes('signée'), 'note signée : montants figés'); }
  vrai(!(await erreur(W, () => q(`update public.notes_de_frais set note = 'Vu' where id = $1`, [n1.id]))), 'note signée : la note interne reste modifiable');
  await comme(W, () => q(`update public.notes_de_frais set statut = 'brouillon' where id = $1`, [n1.id]));
  st = (await q(`select statut, signe_le from public.notes_de_frais where id = $1`, [n1.id]))[0];
  vrai(st.statut === 'brouillon' && st.signe_le === null, 'retour en brouillon : dates d\'étape effacées');
  await comme(W, () => q(`update public.notes_de_frais set statut = 'payee', reference_virement = ' NDF-2026-001 ' where id = $1`, [n1.id]));
  st = (await q(`select signe_le, valide_le, paye_le, reference_virement from public.notes_de_frais where id = $1`, [n1.id]))[0];
  vrai(st.signe_le && st.valide_le && st.paye_le && st.reference_virement === 'NDF-2026-001', 'étape payée : dates posées, référence nettoyée');
  vrai(!!(await erreur(W, () => q(`update public.notes_de_frais set statut = 'brouillon' where id = $1`, [n1.id]))), 'note payée : pas de retour en brouillon sans l\'admin');
  { const e = await erreur(W, () => q(`delete from public.notes_de_frais where id = $1 returning id`, [n1.id])); vrai(!!e && e.includes('seule une note au brouillon se supprime'), 'note payée : non supprimable en écriture compta (message clair)'); }
  const imp = (await comme(W, () => q(`insert into public.notes_de_frais (numero, origine, statut, paye_le, total_ttc, part_flore, part_asso) values ('NDF-2025-004', 'importee', 'payee', '2025-12-01', 5, 0, 5) returning id`)))[0];
  vrai(!(await erreur(W, () => q(`update public.notes_de_frais set total_ttc = 6, part_asso = 6 where id = $1`, [imp.id]))), 'note importée : montants encore corrigeables');
  { const e = await erreur('admin@test.fr', () => q(`update public.notes_de_frais set statut = 'brouillon' where id = $1`, [n1.id])); vrai(!!e && e.includes('ne repasse plus en brouillon'), 'admin : une note payée ne repasse plus en brouillon (verrou du 11/12)'); }

  // Lecture seule
  vrai((await comme(R, () => q(`select numero from public.notes_de_frais`))).length >= 3, 'lecture seule : lit le registre');
  vrai((await comme(R, () => q(`select name from storage.objects where bucket_id = 'compta'`))).length === 1, 'lecture seule : voit les justificatifs');
  vrai(!!(await erreur(R, () => q(`select public.prochain_numero_ndf(2026)`))), 'lecture seule : numérotation refusée');
  vrai(!!(await erreur(R, () => ins(R, ['NDF-2026-020', '[]', 0, 0, 0, null]))), 'lecture seule : création refusée');
  vrai((await comme(R, () => q(`update public.notes_de_frais set statut = 'payee' returning id`))).length === 0, 'lecture seule : aucune note modifiable');
  vrai((await comme(R, () => q(`update public.notes_de_frais_reglages set validateur = 'Pirate' returning id`))).length === 0, 'lecture seule : réglages non modifiables');
  vrai((await comme(R, () => q(`delete from public.notes_de_frais returning id`))).length === 0, 'lecture seule : aucune note supprimable');
  vrai(!!(await erreur(R, () => q(`insert into storage.objects (bucket_id, name) values ('compta', $1)`, [`ndf/${n1.id}/pirate.pdf`]))), 'lecture seule : envoi de fichier refusé');
  vrai((await comme(R, () => q(`delete from storage.objects where bucket_id = 'compta' returning id`))).length === 0, 'lecture seule : suppression de fichier refusée');

  // Sans la rubrique : rien
  for (const who of ['vide@test.fr', 'equipe@test.fr', 'plan@test.fr']) {
    const rien = (await comme(who, () => q(`select id from public.notes_de_frais`))).length === 0
      && (await comme(who, () => q(`select id from public.notes_de_frais_reglages`))).length === 0
      && (await comme(who, () => q(`select name from storage.objects where bucket_id = 'compta'`))).length === 0
      && !!(await erreur(who, () => q(`select public.prochain_numero_ndf(2026)`)))
      && !!(await erreur(who, () => ins(who, ['NDF-2026-030', '[]', 0, 0, 0, null])));
    vrai(rien, `sans la rubrique compta (${who}) : aucune ligne, aucun fichier, aucun numéro`);
  }

  // Brouillon supprimable, journal sans montants ni lignes, lu par l'admin seul
  const n7 = (await q(`select id from public.notes_de_frais where numero = 'NDF-2026-007'`))[0];
  vrai((await comme(W, () => q(`delete from public.notes_de_frais where id = $1 returning id`, [n7.id]))).length === 1, 'brouillon supprimable en écriture compta');
  const jr = await q(`select details from public.journal where section = 'notes_de_frais'`);
  vrai(jr.length >= 5 && jr.every(j => !('lignes' in j.details) && !('total_ttc' in j.details) && !JSON.stringify(j.details).includes('Fournisseur exemple')), 'journal : numéro, étape et champs modifiés, jamais les montants ni les lignes');
  vrai((await comme(W, () => q(`select id from public.journal where section = 'notes_de_frais'`))).length === 0, 'journal des notes : lu par l\'admin complet seulement');
  vrai((await q(`select count(*)::int n from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'notes_de_frais'`))[0].n === 1, 'temps réel : notes_de_frais publié');

  // --- Verrou (migration ndf_verrou) : suppression au brouillon seulement, justificatifs ajoutables après la signature
  console.log('\nCompta : verrou des notes de frais');
  const A_ = 'admin@test.fr';
  const ligne = '[{"date":"2026-12-01","four":"Fournisseur fictif","motif":"Exemple","projet":"FLORE","cat":"Autre","ttc":12}]';
  const nouv = async (numero) => (await ins(W, [numero, ligne, 12, 12, 0, null]))[0].id;
  const fichier = async (id, nom) => { const c = `ndf/${id}/${nom}`; await comme(W, () => q(`insert into storage.objects (bucket_id, name) values ('compta', $1)`, [c])); return c; };
  const js = (...chemins) => JSON.stringify(chemins.map((c, k) => ({ code: 'J' + (k + 1), titre: 'Pièce fictive ' + (k + 1), chemin: c, type_mime: c.endsWith('.pdf') ? 'application/pdf' : 'image/jpeg' })));
  const setJ = (who, id, liste) => erreur(who, () => q(`update public.notes_de_frais set justificatifs = $1 where id = $2`, [liste, id]));
  const statut = async id => (await q(`select statut from public.notes_de_frais where id = $1`, [id]))[0];
  const existe = async id => (await q(`select count(*)::int n from public.notes_de_frais where id = $1`, [id]))[0].n === 1;

  vrai((await q(`select count(*)::int n from pg_trigger where tgname = 'notes_de_frais_suppression' and tgrelid = 'public.notes_de_frais'::regclass`))[0].n === 1, 'verrou : trigger avant suppression en place');
  for (const f of ['droits.ndf_avant_suppression()', 'droits.ndf_fichier_fige(text, boolean)'])
    vrai((await q(`select has_function_privilege('anon', '${f}', 'execute') p`))[0].p === false, `verrou : anon n'exécute pas ${f}`);
  vrai((await q(`select count(*)::int n from pg_policies where policyname in ('notes_de_frais_suppr', 'flore_compta_modif', 'flore_compta_suppr') and roles = '{authenticated}'`))[0].n === 3, 'verrou : règles de suppression et de fichiers réservées aux comptes connectés');

  // Brouillon : supprimable (écriture compta et admin), fichiers compris
  const b1 = await nouv('NDF-2026-041'); const fb1 = await fichier(b1, 'ticket.jpg');
  vrai(!(await setJ(W, b1, js(fb1))), 'brouillon : justificatif joint');
  vrai(!(await setJ(W, b1, '[]')), 'brouillon : justificatif retiré de la liste');
  vrai((await comme(W, () => q(`delete from storage.objects where name = $1 returning id`, [fb1]))).length === 1, 'brouillon : fichier supprimable');
  vrai((await comme(A_, () => q(`delete from public.notes_de_frais where id = $1 returning id`, [b1]))).length === 1, 'admin : supprime un brouillon');

  // Validée : ni supprimable (admin, clé secrète), ni justificatif retiré ; corrigeable par le retour en brouillon
  const v1 = await nouv('NDF-2026-042'); const fv1 = await fichier(v1, 'facture.pdf');
  await setJ(W, v1, js(fv1));
  await comme(W, () => q(`update public.notes_de_frais set statut = 'validee' where id = $1`, [v1]));
  for (const [who, lib] of [[W, 'écriture compta'], [A_, 'admin complet']]) {
    const e = await erreur(who, () => q(`delete from public.notes_de_frais where id = $1`, [v1]));
    vrai(!!e && e.includes('seule une note au brouillon se supprime'), `validée : suppression refusée (${lib}), message clair`);
  }
  { let e = null; try { await q(`delete from public.notes_de_frais where id = $1`, [v1]); } catch (x) { e = x.message; } vrai(!!e && await existe(v1), 'validée : suppression refusée même avec la clé secrète'); }
  vrai((await comme(W, () => q(`delete from public.notes_de_frais where statut <> 'brouillon' returning id`).catch(() => []))).length === 0 && await existe(v1), 'validée : une suppression groupée ne l\'emporte pas');
  const fv2 = await fichier(v1, 'photo-telephone.jpg');
  vrai(!(await setJ(W, v1, js(fv1, fv2))), 'validée : un justificatif s\'ajoute (J2)');
  { const e = await setJ(W, v1, js(fv2)); vrai(!!e && e.includes('ne se retire pas'), 'validée : un justificatif ne se retire pas'); }
  vrai(!!(await setJ(W, v1, js(fv2, fv1))), 'validée : les justificatifs ne changent pas de place');
  vrai(!!(await setJ(A_, v1, js(fv1))), 'validée : l\'admin ne retire pas non plus un justificatif');
  vrai((await comme(W, () => q(`delete from storage.objects where name = $1 returning id`, [fv1]))).length === 0, 'validée : le fichier d\'un justificatif ne se supprime pas');
  vrai((await comme(W, () => q(`update storage.objects set owner = null where name = $1 returning id`, [fv2]))).length === 0, 'validée : le fichier d\'un justificatif ne se remplace pas');
  vrai(!!(await erreur(W, () => q(`update public.notes_de_frais set total_ttc = 99, part_flore = 99 where id = $1`, [v1]))), 'validée : les montants restent figés');
  // Correction : brouillon, puis suppression
  vrai(!(await erreur(W, () => q(`update public.notes_de_frais set statut = 'brouillon', pdf_chemin = null where id = $1`, [v1]))), 'validée pas encore payée : repasse en brouillon');
  vrai((await comme(W, () => q(`delete from public.notes_de_frais where id = $1 returning id`, [v1]))).length === 1, 'validée corrigée : supprimable une fois au brouillon');

  // Payée : verrouillée pour tout le monde, justificatifs ajoutables
  const p1 = await nouv('NDF-2026-043'); const fp1 = await fichier(p1, 'facture.pdf');
  await setJ(W, p1, js(fp1));
  await comme(W, () => q(`update public.notes_de_frais set statut = 'validee', pdf_chemin = $2 where id = $1`, [p1, `ndf/${p1}/note.pdf`]));
  await fichier(p1, 'note.pdf'); await fichier(p1, 'signature-demandeur.png');
  await comme(W, () => q(`update public.notes_de_frais set statut = 'payee', paye_le = '2026-12-09', reference_virement = 'NDF-2026-043' where id = $1`, [p1]));
  const fp2 = await fichier(p1, 'ticket-ajoute-apres-paiement.jpg');
  vrai(!(await setJ(W, p1, js(fp1, fp2))), 'payée : un justificatif s\'ajoute après le paiement');
  vrai(JSON.parse(JSON.stringify((await q(`select justificatifs from public.notes_de_frais where id = $1`, [p1]))[0].justificatifs)).length === 2, 'payée : J2 enregistré');
  vrai(!!(await setJ(A_, p1, js(fp1))), 'payée : un justificatif ne se retire pas (admin compris)');
  for (const [sql, lib] of [
    [`update public.notes_de_frais set total_ttc = 50, part_flore = 50 where id = $1`, 'montants'],
    [`update public.notes_de_frais set signe_le = '2026-01-01' where id = $1`, 'date de signature'],
    [`update public.notes_de_frais set paye_le = '2026-01-01' where id = $1`, 'date de paiement'],
    [`update public.notes_de_frais set pdf_chemin = null where id = $1`, 'PDF de la note'],
    [`update public.notes_de_frais set origine = 'importee' where id = $1`, 'origine']]) {
    vrai(!!(await erreur(A_, () => q(sql, [p1]))), `payée : changement refusé à l'admin (${lib})`);
  }
  vrai(!!(await erreur(A_, () => q(`update public.notes_de_frais set statut = 'validee' where id = $1`, [p1]))), 'payée : ne revient pas à « validée » (admin)');
  { let e = null; try { await q(`update public.notes_de_frais set statut = 'brouillon' where id = $1`, [p1]); } catch (x) { e = x.message; } vrai(!!e && e.includes('ne repasse plus en brouillon'), 'payée : ne repasse pas en brouillon, même avec la clé secrète'); }
  { const e = await erreur(A_, () => q(`delete from public.notes_de_frais where id = $1`, [p1])); vrai(!!e && e.includes('reste au registre'), 'payée : suppression refusée à l\'admin complet'); }
  vrai((await comme(W, () => q(`delete from storage.objects where name = any($1) returning id`, [[fp1, fp2, `ndf/${p1}/note.pdf`, `ndf/${p1}/signature-demandeur.png`]]))).length === 0, 'payée : ni justificatifs, ni PDF, ni signature supprimables');
  const orphelin = await fichier(p1, 'envoi-interrompu.jpg');
  vrai((await comme(W, () => q(`delete from storage.objects where name = $1 returning id`, [orphelin]))).length === 1, 'payée : un fichier hors de la note (envoi interrompu) se nettoie');
  vrai(!(await erreur(W, () => q(`update public.notes_de_frais set note = 'Vu', pennylane_exporte_le = now() where id = $1`, [p1]))), 'payée : export Pennylane noté, note interne modifiable');
  vrai(!(await erreur(W, () => q(`update public.notes_de_frais set statut = 'archivee' where id = $1`, [p1]))) && (await statut(p1)).statut === 'archivee', 'payée : archivée');
  vrai(!(await erreur(W, () => q(`update public.notes_de_frais set statut = 'payee' where id = $1`, [p1]))), 'archivée : peut revenir à « payée »');
  vrai(!!(await erreur(A_, () => q(`update public.notes_de_frais set pennylane_exporte_le = null where id = $1`, [p1]))), 'exportée : l\'export reste noté');

  // Exportée avant paiement : plus de retour en brouillon ni de suppression
  const x1 = await nouv('NDF-2026-044');
  vrai(!!(await erreur(W, () => q(`update public.notes_de_frais set pennylane_exporte_le = now() where id = $1`, [x1]))), 'brouillon : pas d\'export Pennylane');
  await comme(W, () => q(`update public.notes_de_frais set statut = 'validee' where id = $1`, [x1]));
  vrai(!(await erreur(W, () => q(`update public.notes_de_frais set pennylane_exporte_le = now() where id = $1`, [x1]))), 'validée : export Pennylane accepté');
  { const e = await erreur(A_, () => q(`update public.notes_de_frais set statut = 'brouillon' where id = $1`, [x1])); vrai(!!e && e.includes('exportée vers Pennylane ne repasse plus en brouillon'), 'exportée : ne repasse plus en brouillon (admin)'); }
  vrai(!!(await erreur(A_, () => q(`delete from public.notes_de_frais where id = $1`, [x1]))) && await existe(x1), 'exportée : suppression refusée');
  vrai(!!(await erreur(A_, () => q(`update public.notes_de_frais set total_ttc = 1, part_flore = 1 where id = $1`, [x1]))), 'exportée : montants figés pour l\'admin');
  vrai(!(await erreur(W, () => q(`update public.notes_de_frais set statut = 'payee' where id = $1`, [x1]))), 'exportée : se marque payée ensuite');

  // Note importée payée : contenu corrigeable, mais ni brouillon ni suppression
  const i1 = (await comme(W, () => q(`insert into public.notes_de_frais (numero, origine, statut, paye_le, total_ttc, part_flore, part_asso) values ('NDF-2025-008', 'importee', 'payee', '2025-12-01', 5, 0, 5) returning id`)))[0].id;
  vrai(!(await erreur(W, () => q(`update public.notes_de_frais set total_ttc = 7, part_asso = 7 where id = $1`, [i1]))), 'importée payée : montants corrigeables');
  vrai(!!(await erreur(A_, () => q(`update public.notes_de_frais set statut = 'brouillon' where id = $1`, [i1]))), 'importée payée : pas de retour en brouillon');
  vrai(!!(await erreur(A_, () => q(`delete from public.notes_de_frais where id = $1`, [i1]))), 'importée payée : suppression refusée');
  const fi1 = await fichier(i1, 'ancien-ticket.png');
  vrai(!(await setJ(W, i1, JSON.stringify([{ code: 'J1', titre: 'Ticket', chemin: fi1, type_mime: 'image/png' }]))), 'importée payée : un justificatif s\'ajoute');
  vrai(!!(await setJ(W, i1, '[]')), 'importée payée : un justificatif ne se retire pas');

  // Lecture seule et anon : rien
  vrai((await comme(R, () => q(`delete from public.notes_de_frais returning id`))).length === 0, 'lecture seule : toujours aucune suppression');
  vrai((await comme(R, () => q(`update public.notes_de_frais set justificatifs = justificatifs where id = $1 returning id`, [p1]))).length === 0, 'lecture seule : aucun ajout de justificatif');
  vrai(!!(await erreur(null, () => q(`delete from public.notes_de_frais`))), 'anon : suppression refusée');
  vrai(!!(await erreur(null, () => q(`select droits.ndf_fichier_fige('ndf/x/y.pdf', true)`))), 'anon : fonction du verrou inaccessible');

  // Contrôle anonyme global (scripts/verifier-anon.sql) : aucune ligne
  const anonRestes = await q(fs.readFileSync(new URL('../scripts/verifier-anon.sql', import.meta.url), 'utf8'));
  vrai(anonRestes.length === 0, 'verifier-anon.sql : aucune ligne (' + anonRestes.map(r => r.objet).join(', ') + ')');
}

// --- Dossier v2 : formulaire de l'édition, statut, saisie par l'équipe, demandes par section, fiche publique ---
console.log('\nDossier v2');
const [v2B] = await q(`select id from public.exposants where slug = 'test-b2'`);
await db.exec(OUVRIR + `, formulaire = '[{"id":"degustation","section":"produits","type":"oui_non"},{"id":"appareils","section":"options","type":"appareils"},{"id":"souhait","section":"stand","type":"texte"}]'`);
const v2lireA = async () => (await comme('a@test.fr', () => q(`select public.espace_lire() f`)))[0].f;
vrai(!!(await erreur('a@test.fr', () => q(`select public.espace_enregistrer('dossier', '{"reponses":{"statut_dossier":"valide"}}')`))), 'dossier : une question inconnue est refusée (pas de champ interne)');
await comme('a@test.fr', () => q(`select public.espace_enregistrer('dossier', $1)`, [JSON.stringify({ section: 'options', reponses: { degustation: true, appareils: [{ nom: 'Plancha', w: 2500, n: 1 }], souhait: '  près de l\'entrée  ' } })]));
let v2fa = await v2lireA();
vrai(v2fa.exposant.dossier.degustation === true && v2fa.exposant.dossier.appareils[0].w === 2500 && v2fa.exposant.dossier.souhait === 'près de l\'entrée', 'dossier : réponses enregistrées et nettoyées');
await comme('a@test.fr', () => q(`select public.espace_enregistrer('dossier', '{"reponses":{"souhait":""}}')`));
vrai(!('souhait' in (await v2lireA()).exposant.dossier), 'dossier : une réponse vidée est retirée');
vrai(!!(await erreur('a@test.fr', () => q(`select public.espace_enregistrer('dossier', $1)`, [JSON.stringify({ reponses: { appareils: [{ a: { b: 1 } }] } })]))), 'dossier : objets imbriqués refusés');
vrai(v2fa.parametres.edition === 2027 && v2fa.parametres.formulaire.length === 3, 'fiche : édition et formulaire transmis à l\'espace');
vrai(v2fa.catalogue.some(c => c.prix_ht === null) && !v2fa.catalogue.some(c => 'cout_ht' in c), 'options : catalogue complet, « sur devis » visible, coût jamais montré');
await comme('a@test.fr', () => q(`select public.espace_enregistrer('options', '{"options":[{"code":"eau_froide","quantite":1}]}')`));
vrai((await q(`select option_code from public.exposant_options where exposant_id = $1`, [A.id])).some(o => o.option_code === 'eau_froide'), 'options : une option sur devis peut être demandée');
// Produits : composition et prix
await comme('a@test.fr', () => q(`select public.espace_enregistrer('produits', $1)`, [JSON.stringify({ produits: [{ nom: 'Cookie', composition: 'farine de riz, sucre, ŒUFS', prix_public: '3.5', format_mini: true, sans_lactose: true }] })]));
const v2pc = await q(`select composition, prix_public, format_mini from public.produits where exposant_id = $1`, [A.id]);
vrai(v2pc.length === 1 && v2pc[0].composition === 'farine de riz, sucre, ŒUFS' && Number(v2pc[0].prix_public) === 3.5 && v2pc[0].format_mini, 'produits : composition, prix public et format mini');
// Plus d'envoi ni de validation (migration dossier_sans_envoi) : les anciens statuts ne sont plus transmis
vrai(!('statut_dossier' in v2fa.exposant) && v2fa.place_confirmee === false, 'statut : plus de statut d\'envoi dans la fiche, place à confirmer');
vrai(!!(await erreur('a@test.fr', () => q(`select public.espace_enregistrer('envoyer', '{}')`))), 'statut : la section « envoyer » n\'existe plus');
// Demandes de FLORE par section
await comme('equipe@test.fr', () => q(`insert into public.relances (exposant_id, motif, section, message) values ($1, 'autre', 'produits', 'Ajoutez la composition du cookie.')`, [A.id]));
vrai((await v2lireA()).relances.length === 1 && (await v2lireA()).relances[0].section === 'produits', 'demandes : l\'exposant voit la demande de sa section');
vrai(!!(await erreur('plan@test.fr', () => q(`insert into public.relances (exposant_id, section, message) values ($1, 'produits', 'x')`, [A.id]))), 'demandes : refusées sans accès aux exposants');
await comme('a@test.fr', () => q(`select public.espace_enregistrer('produits', '{"atelier_partage": false}')`));
vrai((await v2lireA()).relances.length === 0, 'demandes : traitée quand l\'exposant enregistre la section');
// Saisie par l'équipe au nom de l'exposant
await comme('equipe@test.fr', () => q(`select public.admin_enregistrer($1, 'logistique', '{"tel_jour_j":"0600000000"}')`, [A.id]));
const v2jq = await q(`select qui from public.journal where exposant_id = $1 and action = 'enregistrement' order by id desc limit 1`, [A.id]);
vrai(v2jq[0].qui === 'equipe@test.fr' && (await q(`select tel_jour_j from public.exposants where id = $1`, [A.id]))[0].tel_jour_j === '0600000000', 'équipe : remplit le dossier, son e-mail est dans le journal');
vrai(!!(await erreur('plan@test.fr', () => q(`select public.admin_enregistrer($1, 'logistique', '{}')`, [A.id]))), 'équipe : refusé sans écriture sur les exposants');
vrai(!!(await erreur('a@test.fr', () => q(`select public.admin_enregistrer($1, 'logistique', '{}')`, [v2B.id]))), 'équipe : un exposant ne remplit pas la fiche d\'un autre');
vrai(!!(await erreur('equipe@test.fr', () => q(`select public.admin_enregistrer($1, 'envoyer', '{}')`, [A.id]))), 'équipe : plus d\'envoi non plus');
vrai(!!(await erreur(null, () => q(`select public.admin_enregistrer($1, 'logistique', '{}')`, [A.id]))), 'équipe : anon refusé');
await db.exec(FIGER);
vrai(!!(await erreur('a@test.fr', () => q(`select public.espace_enregistrer('logistique', '{"tel_jour_j":"1"}')`))), 'verrouillage : l\'exposant ne modifie plus');
await comme('equipe@test.fr', () => q(`select public.admin_enregistrer($1, 'logistique', '{"tel_jour_j":"0611111111"}')`, [A.id]));
vrai((await q(`select tel_jour_j from public.exposants where id = $1`, [A.id]))[0].tel_jour_j === '0611111111', 'verrouillage : l\'équipe peut encore compléter');
await db.exec(OUVRIR);
// Ressources
await db.exec(`insert into public.ressources (titre, chemin, visible_exposant) values ('Dossier exposant', 'dossier.pdf', true), ('Brouillon', 'brouillon.pdf', false)`);
const v2rs = (await v2lireA()).ressources;
vrai(v2rs.length === 1 && v2rs[0].titre === 'Dossier exposant', 'ressources : l\'exposant ne voit que les documents publiés');
vrai(!!(await erreur(null, () => q(`select id from public.ressources`))), 'ressources : anon refusé');

console.log('\nAssociation : identité, documents, démarches (rubrique association)');
{
  // Comptes : lecture seule, écriture ; « vide@test.fr » n'a aucune rubrique, « equipe@test.fr » seulement les exposants
  await db.exec(`
    insert into public.membres (email, nom) values ('asso-lit@test.fr', 'Lecture'), ('asso-ecrit@test.fr', 'Écriture');
    insert into public.acces (email, rubrique, niveau) values ('asso-lit@test.fr', 'association', 'lecture'), ('asso-ecrit@test.fr', 'association', 'ecriture');
  `);
  // IBAN fictif à la clé juste (calculé ici, aucun vrai compte)
  const ibanFictif = (pays, bban) => {
    const num = s => s.split('').map(c => /[0-9]/.test(c) ? c : String(c.charCodeAt(0) - 55)).join('');
    const cle = String(98n - (BigInt(num(bban + pays + '00')) % 97n)).padStart(2, '0');
    return pays + cle + bban;
  };
  const IBAN = ibanFictif('FR', '00000000000000000000000');
  const IBAN_GROUPES = IBAN.replace(/(.{4})/g, '$1 ').trim();
  const T = ['association_infos', 'association_docs', 'association_demarches'];

  vrai((await q(`select count(*)::int n from public.association_infos`))[0].n === 1, 'identité : une ligne vide créée par la migration');
  vrai(!!(await erreur(null, () => q(`insert into public.association_infos (id) values (false)`))), 'identité : une seule ligne possible');

  // anon : aucun droit, ni table, ni fonction, ni fichier
  for (const t of T) {
    vrai((await q(`select has_table_privilege('anon', 'public.${t}', 'select') a, has_table_privilege('anon', 'public.${t}', 'insert') b`)).every(r => !r.a && !r.b), `anon : aucun droit sur ${t}`);
    vrai(!!(await erreur(null, () => q(`select * from public.${t}`))), `anon : lecture de ${t} refusée`);
  }
  for (const f of ['droits.contient_iban(text)', 'droits.association_controler()'])
    vrai((await q(`select has_function_privilege('anon', '${f}', 'execute') p`))[0].p === false, `anon n'a pas le droit d'exécuter ${f}`);
  const [bk] = await q(`select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'association'`);
  vrai(bk && bk.public === false && Number(bk.file_size_limit) === 10485760 && bk.allowed_mime_types.length === 4, 'fichiers : bucket privé, 10 Mo, PDF PNG JPEG SVG');
  vrai((await q(`select count(*)::int n from pg_policies where tablename like 'association%' or policyname like 'flore_association%'`))[0].n > 0
    && (await q(`select count(*)::int n from pg_policies where (tablename like 'association%' or policyname like 'flore_association%') and not (roles = '{authenticated}')`))[0].n === 0,
    'règles : toutes réservées aux comptes connectés (aucune pour anon ou public)');

  // Écriture : identité, démarches, documents, fichiers
  await comme('asso-ecrit@test.fr', () => q(`update public.association_infos set denomination = 'Association Exemple', siret = '000 000 000 00000', rna = 'w000000000', code_naf = '9499z',
    comptes = '[{"libelle": "Compte courant", "banque": "Banque Exemple", "fin": "0000"}]'`));
  const [inf] = await q(`select siret, rna, code_naf, maj_par from public.association_infos`);
  vrai(inf.siret === '00000000000000' && inf.rna === 'W000000000' && inf.code_naf === '94.99Z' && inf.maj_par === 'asso-ecrit@test.fr', 'identité : écriture, SIRET, RNA et NAF normalisés, auteur noté');
  vrai(!!(await erreur('asso-ecrit@test.fr', () => q(`update public.association_infos set siret = '123'`))), 'identité : SIRET invalide refusé');
  vrai(!!(await erreur('asso-ecrit@test.fr', () => q(`update public.association_infos set comptes = $1`, [JSON.stringify([{ libelle: 'Courant', fin: '12345' }])]))), 'comptes : plus de 4 caractères refusés');
  vrai(!!(await erreur('asso-ecrit@test.fr', () => q(`update public.association_infos set comptes = $1`, [JSON.stringify([{ libelle: 'Courant', iban: 'x' }])]))), 'comptes : aucun autre champ (iban…) accepté');
  vrai(!!(await erreur('asso-ecrit@test.fr', () => q(`update public.association_infos set donnees = $1`, [JSON.stringify({ banque: { rib: IBAN } })]))), 'IBAN refusé dans les données libres');
  vrai(!!(await erreur('asso-ecrit@test.fr', () => q(`update public.association_infos set objet_social = $1`, ['Compte AB12 ' + IBAN_GROUPES + ' fin']))), 'IBAN écrit par groupes de 4, collé à un autre motif : refusé');
  const dem = (await comme('asso-ecrit@test.fr', () => q(`insert into public.association_demarches (titre, organisme, echeance, reference) values ('Déclaration exemple', 'Organisme exemple', current_date + 10, 'DS0000000000000') returning id`)))[0].id;
  vrai(!!dem, 'démarches : ajout en écriture (référence ordinaire acceptée)');
  vrai(!!(await erreur('asso-ecrit@test.fr', () => q(`insert into public.association_demarches (titre, note) values ('X', $1)`, [IBAN]))), 'démarches : IBAN refusé dans une note');
  vrai(!!(await erreur('asso-ecrit@test.fr', () => q(`insert into public.association_demarches (titre, statut) values ('X', 'pirate')`))), 'démarches : statut inconnu refusé');
  await comme('asso-ecrit@test.fr', () => q(`insert into storage.objects (bucket_id, name) values ('association', 'statuts/exemple.pdf')`));
  const doc = (await comme('asso-ecrit@test.fr', () => q(`insert into public.association_docs (categorie, titre, chemin, type_mime, echeance) values ('statuts', 'Statuts exemple', 'statuts/exemple.pdf', 'application/pdf', current_date + 20) returning id`)))[0].id;
  vrai(!!doc, 'documents : fichier envoyé et document enregistré en écriture');
  vrai(!!(await erreur('asso-ecrit@test.fr', () => q(`insert into storage.objects (bucket_id, name) values ('association', 'pirate/x.pdf')`))), 'fichiers : catégorie inconnue refusée');
  vrai(!!(await erreur('asso-ecrit@test.fr', () => q(`insert into public.association_docs (categorie, titre, chemin) values ('statuts', 'X', 'statuts/y.pdf')`))), 'documents : chemin sans type refusé');
  vrai(!!(await erreur('asso-ecrit@test.fr', () => q(`insert into public.association_docs (categorie, titre, chemin, type_mime) values ('statuts', 'X', '../x.pdf', 'application/pdf')`))), 'documents : chemin hors catégorie refusé');

  // Lecture seule : lit tout, n'écrit rien
  vrai((await comme('asso-lit@test.fr', () => q(`select denomination from public.association_infos`)))[0].denomination === 'Association Exemple', 'lecture seule : lit l\'identité');
  vrai((await comme('asso-lit@test.fr', () => q(`select id from public.association_docs`))).length === 1 && (await comme('asso-lit@test.fr', () => q(`select id from public.association_demarches`))).length === 1, 'lecture seule : lit documents et démarches');
  vrai((await comme('asso-lit@test.fr', () => q(`select name from storage.objects where bucket_id = 'association'`))).length === 1, 'lecture seule : voit le fichier (aperçu)');
  vrai((await comme('asso-lit@test.fr', () => q(`update public.association_infos set denomination = 'Pirate' returning id`))).length === 0, 'lecture seule : identité non modifiable');
  vrai((await comme('asso-lit@test.fr', () => q(`update public.association_demarches set statut = 'fait' returning id`))).length === 0, 'lecture seule : statut d\'une démarche non modifiable');
  vrai((await comme('asso-lit@test.fr', () => q(`update public.association_docs set titre = 'Pirate' returning id`))).length === 0, 'lecture seule : document non renommable');
  vrai((await comme('asso-lit@test.fr', () => q(`delete from public.association_docs returning id`))).length === 0, 'lecture seule : document non supprimable');
  vrai(!!(await erreur('asso-lit@test.fr', () => q(`insert into public.association_demarches (titre) values ('Pirate')`))), 'lecture seule : ajout de démarche refusé');
  vrai(!!(await erreur('asso-lit@test.fr', () => q(`insert into storage.objects (bucket_id, name) values ('association', 'statuts/pirate.pdf')`))), 'lecture seule : envoi de fichier refusé');
  vrai((await comme('asso-lit@test.fr', () => q(`delete from storage.objects where bucket_id = 'association' returning id`))).length === 0, 'lecture seule : suppression de fichier refusée');

  // Sans la rubrique : rien
  for (const who of ['vide@test.fr', 'equipe@test.fr', 'plan@test.fr']) {
    let rien = true;
    for (const t of T) rien = rien && (await comme(who, () => q(`select * from public.${t}`))).length === 0;
    rien = rien && (await comme(who, () => q(`select name from storage.objects where bucket_id = 'association'`))).length === 0;
    vrai(rien, `sans la rubrique association (${who}) : aucune ligne, aucun fichier`);
    vrai(!!(await erreur(who, () => q(`insert into public.association_demarches (titre) values ('Pirate')`))) && (await comme(who, () => q(`update public.association_infos set denomination = 'Pirate' returning id`))).length === 0, `sans la rubrique association (${who}) : aucune écriture`);
  }
  vrai((await comme('asso-ecrit@test.fr', () => q(`delete from public.association_infos returning id`))).length === 0, 'identité : suppression réservée à l\'admin complet');

  // Journal et temps réel
  vrai((await q(`select count(*)::int n from public.journal where section in ('association_infos', 'association_docs', 'association_demarches')`))[0].n >= 3, 'journal : modifications de l\'association tracées');
  vrai((await comme('equipe@test.fr', () => q(`select id from public.journal where section like 'association%'`))).length === 0, 'journal : historique de l\'association réservé à l\'admin complet');
  vrai((await comme('admin@test.fr', () => q(`select id from public.journal where section like 'association%'`))).length >= 3, 'journal : lisible par l\'admin complet');
  vrai((await q(`select count(*)::int n from pg_publication_tables where pubname = 'supabase_realtime' and tablename like 'association%'`))[0].n === 3, 'temps réel : tables de l\'association publiées');

  // Documents liés à un partenaire : visibles aussi dans sa fiche, avec les droits de ce partenaire
  await db.exec(`insert into public.membres (email, nom) values ('part-lit@test.fr', 'Partenaires lecture');
    insert into public.acces (email, rubrique, niveau) values ('part-lit@test.fr', 'partenaires', 'lecture');`);
  const pA = (await q(`select id from public.partenaires where slug = 'schar'`))[0].id;   // parte@test.fr : écriture sur ce seul partenaire
  const pB = (await q(`select id from public.partenaires where slug = 'secret'`))[0].id;
  await comme('asso-ecrit@test.fr', () => q(`insert into storage.objects (bucket_id, name) values ('association', 'contrat/contrat-a.pdf'), ('association', 'contrat/contrat-b.pdf')`));
  const dA = (await comme('asso-ecrit@test.fr', () => q(`insert into public.association_docs (categorie, titre, chemin, type_mime, partenaire_id) values ('contrat', 'Contrat A', 'contrat/contrat-a.pdf', 'application/pdf', $1) returning id`, [pA])))[0].id;
  await comme('asso-ecrit@test.fr', () => q(`insert into public.association_docs (categorie, titre, chemin, type_mime, partenaire_id) values ('contrat', 'Contrat B', 'contrat/contrat-b.pdf', 'application/pdf', $1)`, [pB]));
  let vus = (await comme('part-lit@test.fr', () => q(`select titre from public.association_docs order by titre`))).map(r => r.titre).join();
  vrai(vus === 'Contrat A,Contrat B', 'partenaires (lecture, sans association) : voit les documents liés à un partenaire, pas les autres');
  vrai((await comme('part-lit@test.fr', () => q(`select name from storage.objects where bucket_id = 'association' order by name`))).map(r => r.name).join() === 'contrat/contrat-a.pdf,contrat/contrat-b.pdf', 'partenaires (lecture) : ouvre les fichiers liés seulement (pas les statuts)');
  vrai((await comme('part-lit@test.fr', () => q(`update public.association_docs set titre = 'Pirate' returning id`))).length === 0, 'partenaires (lecture) : ne modifie rien');
  vrai(!!(await erreur('part-lit@test.fr', () => q(`select id from public.association_demarches`))) || (await comme('part-lit@test.fr', () => q(`select id from public.association_demarches`))).length === 0, 'partenaires (lecture) : aucune démarche');
  vus = (await comme('parte@test.fr', () => q(`select titre from public.association_docs`))).map(r => r.titre).join();
  vrai(vus === 'Contrat A', 'accès ciblé sur un partenaire : ne voit que les documents de ce partenaire');
  vrai((await comme('parte@test.fr', () => q(`select name from storage.objects where bucket_id = 'association'`))).map(r => r.name).join() === 'contrat/contrat-a.pdf', 'accès ciblé : seul le fichier de son partenaire');
  vrai((await comme('parte@test.fr', () => q(`update public.association_docs set statut = 'archive' where id = $1 returning id`, [dA]))).length === 1, 'accès ciblé en écriture : modifie le document de son partenaire');
  vrai(!!(await erreur('parte@test.fr', () => q(`update public.association_docs set partenaire_id = null where id = $1`, [dA]))), 'accès ciblé : ne peut pas détacher le document de son partenaire');
  // Dépôt depuis la fiche du partenaire
  vrai((await erreur('parte@test.fr', () => q(`insert into storage.objects (bucket_id, name) values ('association', $1)`, ['partenaires/' + pA + '/signe.pdf']))) === null, 'accès ciblé : dépose un fichier dans le dossier de son partenaire');
  vrai(!!(await erreur('parte@test.fr', () => q(`insert into storage.objects (bucket_id, name) values ('association', $1)`, ['partenaires/' + pB + '/x.pdf']))), 'accès ciblé : refusé dans le dossier d\'un autre partenaire');
  vrai(!!(await erreur('parte@test.fr', () => q(`insert into storage.objects (bucket_id, name) values ('association', 'contrat/x.pdf')`))), 'accès ciblé : refusé dans les dossiers de l\'association');
  vrai((await erreur('parte@test.fr', () => q(`insert into public.association_docs (categorie, titre, chemin, type_mime, partenaire_id) values ('contrat', 'Signé', $1, 'application/pdf', $2)`, ['partenaires/' + pA + '/signe.pdf', pA]))) === null, 'accès ciblé : enregistre le document signé de son partenaire');
  vrai(!!(await erreur('parte@test.fr', () => q(`insert into public.association_docs (categorie, titre, chemin, type_mime, partenaire_id) values ('statuts', 'Vol', 'statuts/exemple.pdf', 'application/pdf', $1)`, [pA]))), 'accès ciblé : ne peut pas lier un fichier de l\'association à son partenaire');
  vrai(!!(await erreur('parte@test.fr', () => q(`insert into public.association_docs (categorie, titre) values ('contrat', 'Sans partenaire')`))), 'accès ciblé : pas de document hors de son partenaire');
  vrai(!!(await erreur(null, () => q(`select id from public.association_docs`))), 'documents liés : anon toujours refusé');
  await q(`delete from public.association_docs where categorie = 'contrat'`);

  // Écriture : statut en un clic, suppression
  vrai((await comme('asso-ecrit@test.fr', () => q(`update public.association_demarches set statut = 'fait' where id = $1 returning id`, [dem]))).length === 1, 'écriture : statut d\'une démarche modifié');
  await comme('asso-ecrit@test.fr', () => q(`delete from storage.objects where bucket_id = 'association' and name = 'statuts/exemple.pdf'`));
  vrai((await comme('asso-ecrit@test.fr', () => q(`delete from public.association_docs where id = $1 returning id`, [doc]))).length === 1, 'écriture : document et fichier supprimés');
}

console.log('\nArtistes : logistique cloisonnée, documents, liste sans montants (rubrique artistes_logistique)');
{
  // Comptes fictifs : chargé des artistes (écriture), chargé en lecture, contrats des artistes.
  // Déjà là : art@test.fr et artiste@test.fr (artistes, écriture), tech@test.fr (technique), compta@test.fr (compta).
  await db.exec(`
    insert into public.membres (email, nom) values ('logi@test.fr', 'Chargé des artistes'), ('logi-lit@test.fr', 'Logistique lecture'), ('contrats@test.fr', 'Contrats artistes');
    insert into public.acces (email, rubrique, niveau) values ('logi@test.fr', 'artistes_logistique', 'ecriture'),
      ('logi-lit@test.fr', 'artistes_logistique', 'lecture'), ('contrats@test.fr', 'artistes_contrats', 'ecriture');
    -- Un artiste fictif dont la fiche contient, comme les vraies, des notes avec des échéances de paiement
    update public.artistes set horaires = '{"arr": "09:10", "bal": ["sam", "10:00", "11:00"], "set": ["20:30", "21:30", "60 min"], "check": "20:05"}',
      donnees = '{"todo": ["Paiement : 50 % à la confirmation (1 234 € HT)"], "detail": [["Hébergement", "pris en charge jusqu''à 199 €"]]}',
      note = 'Cachet 2 468 € HT', scene = 'Scène exemple' where slug = 'artiste-a';
    insert into public.artistes (slug, nom, statut, horaires) values ('exemple-b', 'Artiste B', 'option', '{"bal": ["ven", "18:00", "18:45"], "set": ["19:15", "19:55", "40 min"]}');
    insert into public.outils_docs (outil, chemin, doc_id, donnees) values ('artistes-budget', 'donnees', 'budget-exemple', '{"BUDGET": {"artiste-a": [["Cachet", 2468]]}, "ENVELOPE": 12345}');
  `);
  const artA = (await q(`select id from public.artistes where slug = 'artiste-a'`))[0].id;
  const artB = (await q(`select id from public.artistes where slug = 'exemple-b'`))[0].id;
  const T = ['artistes_logistique', 'artistes_docs'];

  // La rubrique existe et se donne par l'onglet Accès (acces_definir, admin seul) ; rien n'est envoyé
  vrai((await erreur('admin@test.fr', () => q(`select public.acces_definir('logi-lit@test.fr', '[{"rubrique":"artistes_logistique","niveau":"lecture"}]')`))) === null, 'rubrique artistes_logistique : se donne par la grille de l\'onglet Accès');
  vrai(!!(await erreur('admin@test.fr', () => q(`insert into public.acces (email, rubrique, niveau) values ('logi@test.fr', 'artistes_pirate', 'lecture')`))), 'rubrique inconnue toujours refusée');
  vrai((await comme('admin@test.fr', () => q(`select rubrique from public.mes_acces() where rubrique = 'artistes_logistique'`))).length === 1, 'mes_acces : l\'admin a la rubrique artistes_logistique');
  vrai((await comme('logi@test.fr', () => q(`select rubrique, niveau from public.mes_acces()`))).map(r => r.rubrique + ':' + r.niveau).join() === 'artistes_logistique:ecriture', 'mes_acces : le chargé des artistes n\'a que sa rubrique');
  vrai((await comme('vide@test.fr', () => q(`select * from public.artistes_logistique`))).length === 0 && (await comme('vide@test.fr', () => q(`select * from public.artistes_liste()`))).length === 0, 'sans accès : ni logistique, ni liste des artistes');

  // anon : rien
  for (const t of T) {
    vrai((await q(`select has_table_privilege('anon', 'public.${t}', 'select') a, has_table_privilege('anon', 'public.${t}', 'insert') b`)).every(r => !r.a && !r.b), `anon : aucun droit sur ${t}`);
    vrai(!!(await erreur(null, () => q(`select * from public.${t}`))), `anon : lecture de ${t} refusée`);
  }
  for (const f of ['public.artistes_liste()', 'droits.artistes_liste()', 'droits.artistes_doc_permis(text, text)', 'droits.artistes_fichier_permis(text, text)', 'droits.artistes_logistique_controler()', 'droits.artistes_logistique_journal()'])
    vrai((await q(`select has_function_privilege('anon', '${f}', 'execute') p`))[0].p === false, `anon n'a pas le droit d'exécuter ${f}`);
  vrai(!!(await erreur(null, () => q(`select * from public.artistes_liste()`))), 'anon : artistes_liste refusée');
  const [bk] = await q(`select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'artistes'`);
  vrai(bk && bk.public === false && Number(bk.file_size_limit) === 10485760 && bk.allowed_mime_types.length === 3, 'fichiers des artistes : bucket privé, 10 Mo, PDF PNG JPEG');
  vrai((await q(`select count(*)::int n from pg_policies where (tablename in ('artistes_logistique', 'artistes_docs') or policyname like 'flore_artistes%') and not (roles = '{authenticated}')`))[0].n === 0,
    'règles : toutes réservées aux comptes connectés');

  // Le chargé des artistes remplit et pointe la logistique
  vrai((await erreur('logi@test.fr', () => q(`insert into public.artistes_logistique (artiste_id, arrivee_date, arrivee_heure, arrivee_moyen, arrivee_lieu, loge, repas, regimes, allergies, hebergement, contact_nom, contact_tel, accompagnants, besoins_tech, notes)
    values ($1, '2027-04-17', '09:10', 'Train', '  Gare exemple ', 'Loge 1', 'Dîner après le concert', 'Végétarien', 'Arachide', 'Hôtel exemple, 3 chambres', 'Contact exemple', '06 00 00 00 00', 3, 'In-ear, clavier', '')`, [artA]))) === null, 'chargé des artistes : enregistre la logistique d\'un artiste');
  const [lg] = await q(`select arrivee_lieu, notes, maj_par from public.artistes_logistique where artiste_id = $1`, [artA]);
  vrai(lg.arrivee_lieu === 'Gare exemple' && lg.notes === null && lg.maj_par === 'logi@test.fr', 'logistique : textes nettoyés, auteur noté');
  vrai((await comme('logi@test.fr', () => q(`update public.artistes_logistique set arrive_le = now(), balances_faites_le = now() where artiste_id = $1 returning artiste_id`, [artA]))).length === 1, 'chargé des artistes : coche « arrivé » et « balances faites »');
  vrai((await comme('logi@test.fr', () => q(`update public.artistes_logistique set parti_le = now() where artiste_id = $1 returning parti_le`, [artA])))[0].parti_le !== null, 'chargé des artistes : coche « parti »');
  for (const [champ, texte] of [['hebergement', 'Hôtel pris en charge jusqu\'à 199 €'], ['notes', 'Remboursement 1 000 euros'], ['repas', 'Forfait 2 k€'], ['notes', 'Avance de 300 EUR'], ['loge', '€ 90 la loge']])
    vrai(!!(await erreur('logi@test.fr', () => q(`update public.artistes_logistique set ${champ} = $2 where artiste_id = $1`, [artA, texte]))), `logistique : montant refusé (« ${texte} »)`);
  vrai((await erreur('logi@test.fr', () => q(`update public.artistes_logistique set notes = 'Arrivée 2 heures avant, Fleur et Europe à la loge 3' where artiste_id = $1`, [artA]))) === null, 'logistique : un texte ordinaire avec des chiffres reste accepté');
  vrai(!!(await erreur('logi@test.fr', () => q(`update public.artistes_logistique set accompagnants = 99 where artiste_id = $1`, [artA]))), 'logistique : nombre d\'accompagnants borné');
  vrai(!!(await erreur('logi@test.fr', () => q(`update public.artistes_logistique set artiste_id = $2 where artiste_id = $1`, [artA, artB]))), 'logistique : ne change pas d\'artiste');
  vrai((await comme('logi@test.fr', () => q(`delete from public.artistes_logistique returning artiste_id`))).length === 0, 'logistique : suppression réservée à l\'admin complet');

  // Lecture seule : lit, n'écrit rien
  vrai((await comme('logi-lit@test.fr', () => q(`select artiste_id from public.artistes_logistique`))).length === 1, 'logistique en lecture : lit la logistique');
  vrai((await comme('logi-lit@test.fr', () => q(`update public.artistes_logistique set arrive_le = null returning artiste_id`))).length === 0, 'logistique en lecture : ne pointe pas');
  vrai(!!(await erreur('logi-lit@test.fr', () => q(`insert into public.artistes_logistique (artiste_id) values ($1)`, [artB]))), 'logistique en lecture : n\'ajoute rien');

  // LE CLOISONNEMENT : un compte qui n'a que artistes_logistique ne lit aucun montant, même par l'API directe.
  // On lit en son nom TOUTES les tables et vues du schéma public qu'il a le droit d'interroger, plus les fonctions
  // de lecture, et on cherche le moindre montant (3456, 2 468, 1 234, 12345, 199 €, le symbole €) ou colonne financière.
  const tables = (await q(`select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'v', 'm') and has_table_privilege('authenticated', c.oid, 'select') order by 1`)).map(r => r.relname);
  let lu = {}, refus = [];
  for (const t of tables) {
    try { lu[t] = await comme('logi@test.fr', () => q(`select * from public.${t}`)); } catch (e) { refus.push(t); }
  }
  lu['artistes_liste()'] = await comme('logi@test.fr', () => q(`select * from public.artistes_liste()`));
  lu['mes_acces()'] = await comme('logi@test.fr', () => q(`select * from public.mes_acces()`));
  for (const f of ['budget_reel()']) { try { lu[f] = await comme('logi@test.fr', () => q(`select public.${f} r`)); } catch (e) { refus.push(f); } }
  const visibles = Object.keys(lu).filter(k => lu[k].length);
  const texte = JSON.stringify(lu);
  const contenu = JSON.stringify(visibles.map(k => lu[k]));   // ce qui est réellement lu (sans les noms des tables vides)
  vrai(tables.length > 20 && visibles.sort().join() === 'artistes_liste(),artistes_logistique,mes_acces()',
    'chargé des artistes seul : parmi toutes les tables lisibles, ne voit que sa logistique et la liste des artistes (' + visibles.join(', ') + ')');
  vrai(!/3456|3 456|2 468|2468|1 234|1234|12345|199 €|€/.test(texte), 'chargé des artistes seul : aucun montant dans tout ce qu\'il peut lire (tables, vues, fonctions)');
  vrai(!/montant|cachet|budget|todo|donnees|"note"/i.test(contenu), 'chargé des artistes seul : aucune colonne financière, ni notes ni données libres de la fiche');
  vrai((await comme('logi@test.fr', () => q(`select * from public.artistes`))).length === 0, 'chargé des artistes seul : la table artistes (notes de paiement) reste fermée');
  vrai((await comme('logi@test.fr', () => q(`select * from public.artistes_couts`))).length === 0, 'chargé des artistes seul : artistes_couts fermée');
  vrai((await comme('logi@test.fr', () => q(`select * from public.outils_docs where outil in ('artistes', 'artistes-budget')`))).length === 0, 'chargé des artistes seul : documents des outils artistes et budget fermés');
  vrai((await comme('logi@test.fr', () => q(`select public.peut_outil('artistes-budget', 'lecture') p`)))[0].p === false, 'chargé des artistes seul : peut_outil refuse le budget');
  vrai(refus.includes('budget_reel()'), 'chargé des artistes seul : budget_reel() refusé');
  vrai(!!(await erreur('logi@test.fr', () => q(`insert into public.artistes_couts (artiste_id, libelle, montant_ht) values ($1, 'Pirate', 1)`, [artA]))), 'chargé des artistes seul : n\'écrit aucun montant');
  vrai((await comme('logi@test.fr', () => q(`update public.artistes set nom = 'Pirate' returning id`))).length === 0, 'chargé des artistes seul : ne modifie pas la fiche artiste');
  const li = await comme('logi@test.fr', () => q(`select * from public.artistes_liste() order by ordre, nom`));
  vrai(li.length === 2 && Object.keys(li[0]).sort().join() === 'balance_debut,balance_fin,balance_jour,id,line_check,nom,ordre,passage_debut,passage_duree,passage_fin,scene,slug,statut',
    'artistes_liste : seulement nom, statut, scène, passage et balances');
  const le = li.find(x => x.slug === 'artiste-a');
  vrai(le.balance_jour === 'samedi' && le.balance_debut === '10:00' && le.passage_debut === '20:30' && le.passage_duree === '60 min' && le.line_check === '20:05', 'artistes_liste : passage, balances et line check relus dans les horaires');
  await q(`update public.artistes set horaires = '{"bal": ["sam", "10:00 payé 50 €", "11:00"], "set": ["20:30", "21:30", "cachet 500 €"], "check": "500 €"}' where slug = 'exemple-b'`);
  const lb = (await comme('logi@test.fr', () => q(`select * from public.artistes_liste() where slug = 'exemple-b'`)))[0];
  vrai(lb.balance_debut === null && lb.passage_duree === null && lb.line_check === null, 'artistes_liste : un horaire mal formé ou avec un montant ne sort pas');

  // La technique : plus la table artistes (notes de paiement), mais la liste, et seulement les riders
  vrai((await comme('tech@test.fr', () => q(`select id from public.artistes`))).length === 0, 'technique : ne lit plus la table artistes');
  vrai((await comme('tech@test.fr', () => q(`select id from public.artistes_liste()`))).length === 2, 'technique : lit la liste des artistes (passage, balances)');
  vrai((await comme('tech@test.fr', () => q(`select * from public.artistes_logistique`))).length === 0, 'technique : pas la logistique');
  vrai((await comme('art@test.fr', () => q(`select artiste_id from public.artistes_logistique`))).length === 1 && (await comme('art@test.fr', () => q(`select id from public.artistes`))).length === 2, 'artistes : lit la fiche et la logistique');
  vrai((await comme('art@test.fr', () => q(`update public.artistes_logistique set loge = 'Loge 2' where artiste_id = $1 returning artiste_id`, [artA]))).length === 1, 'artistes en écriture : modifie la logistique');

  // Documents : contrats confidentiels (artistes_contrats), le reste avec la rubrique artistes ; riders pour la technique
  vrai((await erreur('contrats@test.fr', () => q(`insert into storage.objects (bucket_id, name) values ('artistes', $1)`, [artA + '/contrats/contrat-exemple.pdf']))) === null, 'contrats : dépose un contrat');
  vrai((await erreur('contrats@test.fr', () => q(`insert into public.artistes_docs (artiste_id, categorie, titre, chemin, type_mime) values ($1, 'contrat', 'Contrat exemple', $2, 'application/pdf')`, [artA, artA + '/contrats/contrat-exemple.pdf']))) === null, 'contrats : enregistre le contrat');
  vrai(!!(await erreur('art@test.fr', () => q(`insert into storage.objects (bucket_id, name) values ('artistes', $1)`, [artA + '/contrats/pirate.pdf']))), 'artistes sans contrats : dépôt dans les contrats refusé');
  vrai(!!(await erreur('art@test.fr', () => q(`insert into public.artistes_docs (artiste_id, categorie, titre) values ($1, 'facture', 'Pirate')`, [artA]))), 'artistes sans contrats : pas de facture');
  vrai((await erreur('art@test.fr', () => q(`insert into storage.objects (bucket_id, name) values ('artistes', $1), ('artistes', $2)`, [artA + '/docs/rider-exemple.pdf', artA + '/docs/visuel.jpg']))) === null, 'artistes : dépose rider et visuel');
  vrai((await erreur('art@test.fr', () => q(`insert into public.artistes_docs (artiste_id, categorie, titre, chemin, type_mime) values ($1, 'rider', 'Rider exemple', $2, 'application/pdf'), ($1, 'visuel', 'Visuel', $3, 'image/jpeg')`, [artA, artA + '/docs/rider-exemple.pdf', artA + '/docs/visuel.jpg']))) === null, 'artistes : enregistre rider et visuel');
  vrai(!!(await erreur('contrats@test.fr', () => q(`insert into public.artistes_docs (artiste_id, categorie, titre, chemin, type_mime) values ($1, 'contrat', 'Mal rangé', $2, 'application/pdf')`, [artA, artA + '/docs/rider-exemple.pdf']))), 'documents : un contrat rangé hors du dossier des contrats est refusé');
  vrai(!!(await erreur('art@test.fr', () => q(`insert into public.artistes_docs (artiste_id, categorie, titre, chemin, type_mime) values ($1, 'rider', 'Ailleurs', $2, 'application/pdf')`, [artB, artA + '/docs/visuel.jpg']))), 'documents : un fichier rangé chez un autre artiste est refusé');
  vrai(!!(await erreur('art@test.fr', () => q(`insert into storage.objects (bucket_id, name) values ('artistes', 'inconnu/docs/x.pdf')`))) && !!(await erreur('art@test.fr', () => q(`insert into storage.objects (bucket_id, name) values ('artistes', $1)`, [artA + '/autre/x.pdf']))), 'fichiers : dossier inconnu ou artiste inconnu refusé');
  const titres = async u => (await comme(u, () => q(`select titre from public.artistes_docs order by titre`))).map(r => r.titre).join();
  const fichiers = async u => (await comme(u, () => q(`select name from storage.objects where bucket_id = 'artistes' order by name`))).map(r => r.name.split('/').slice(1).join('/')).join();
  vrai(await titres('contrats@test.fr') === 'Contrat exemple,Rider exemple,Visuel' && await fichiers('contrats@test.fr') === 'contrats/contrat-exemple.pdf,docs/rider-exemple.pdf,docs/visuel.jpg', 'contrats : voit tous les documents et fichiers');
  vrai(await titres('art@test.fr') === 'Rider exemple,Visuel' && await fichiers('art@test.fr') === 'docs/rider-exemple.pdf,docs/visuel.jpg', 'artistes sans contrats : ni le contrat, ni son fichier');
  vrai(await titres('tech@test.fr') === 'Rider exemple' && await fichiers('tech@test.fr') === 'docs/rider-exemple.pdf', 'technique : seulement le rider');
  vrai(await titres('logi@test.fr') === '' && await fichiers('logi@test.fr') === '', 'chargé des artistes seul : aucun document, aucun fichier');
  vrai(!!(await erreur('art@test.fr', () => q(`update public.artistes_docs set categorie = 'devis', chemin = null, type_mime = null where titre = 'Visuel'`))), 'artistes sans contrats : ne fait pas passer un document en confidentiel');
  vrai((await comme('art@test.fr', () => q(`delete from public.artistes_docs where categorie = 'contrat' returning id`))).length === 0, 'artistes sans contrats : ne supprime pas un contrat');

  // Accompagnants nommés (futures accréditations) : nom, rôle, zone d'accès ; jamais un montant
  vrai((await erreur('logi@test.fr', () => q(`update public.artistes_logistique set accompagnants = 2, accompagnants_liste = $2 where artiste_id = $1`,
    [artA, JSON.stringify([{ nom: 'Accompagnant exemple', role: 'Son', zone: 'backstage' }, { nom: 'Second exemple', role: 'Manager', zone: 'loges' }])]))) === null, 'accompagnants : nom, rôle et zone enregistrés');
  vrai(!!(await erreur('logi@test.fr', () => q(`update public.artistes_logistique set accompagnants_liste = $2 where artiste_id = $1`, [artA, JSON.stringify([{ nom: 'X', zone: 'vip' }])]))), 'accompagnants : zone inconnue refusée');
  vrai(!!(await erreur('logi@test.fr', () => q(`update public.artistes_logistique set accompagnants_liste = $2 where artiste_id = $1`, [artA, JSON.stringify([{ nom: '', role: 'x' }])]))), 'accompagnants : nom obligatoire');
  vrai(!!(await erreur('logi@test.fr', () => q(`update public.artistes_logistique set accompagnants_liste = $2 where artiste_id = $1`, [artA, JSON.stringify([{ nom: 'X', role: 'Défraiement 80 €' }])]))), 'accompagnants : montant refusé');
  vrai(!!(await erreur('logi@test.fr', () => q(`update public.artistes_logistique set accompagnants_liste = $2 where artiste_id = $1`, [artA, JSON.stringify([{ nom: 'X', cachet: 1 }])]))), 'accompagnants : aucun autre champ');

  // Suivi (ce qui manque) : état du contrat, facture ou GUSO, pièces sans objet ; rubrique artistes, jamais la logistique
  vrai((await comme('art@test.fr', () => q(`update public.artistes set contrat_etat = 'envoye', paiement_piece = 'guso_declare', sans_objet = '{hebergement}' where id = $1 returning contrat_etat`, [artA])))[0].contrat_etat === 'envoye', 'suivi : état du contrat et pièce de paiement modifiés par la rubrique artistes');
  vrai(!!(await erreur('art@test.fr', () => q(`update public.artistes set contrat_etat = 'pirate' where id = $1`, [artA]))) && !!(await erreur('art@test.fr', () => q(`update public.artistes set sans_objet = '{cachet}' where id = $1`, [artA]))), 'suivi : valeurs inconnues refusées');
  vrai((await comme('logi@test.fr', () => q(`update public.artistes set contrat_etat = 'signe' returning id`))).length === 0, 'suivi : le chargé des artistes ne touche pas au contrat');
  vrai(!JSON.stringify(await comme('logi@test.fr', () => q(`select * from public.artistes_liste()`))).includes('envoye'), 'suivi : l\'état du contrat ne sort pas par artistes_liste()');
  // Argent : charges, échéance, payé le (rubrique artistes_contrats)
  vrai((await erreur('contrats@test.fr', () => q(`insert into public.artistes_couts (artiste_id, categorie, libelle, montant_ht, echeance, paye_le) values ($1, 'charges', 'Charges exemple', 100, '2027-03-17', null)`, [artA]))) === null, 'argent : ligne de charges avec échéance');
  vrai((await comme('art@test.fr', () => q(`select id from public.artistes_couts where categorie = 'charges'`))).length === 0, 'argent : invisible sans artistes_contrats');

  // Désactivé : plus rien
  await comme('admin@test.fr', () => q(`update public.membres set actif = false where email = 'logi@test.fr'`));
  vrai((await comme('logi@test.fr', () => q(`select * from public.artistes_logistique`))).length === 0 && (await comme('logi@test.fr', () => q(`select * from public.artistes_liste()`))).length === 0, 'chargé des artistes désactivé : plus rien');
  await comme('admin@test.fr', () => q(`update public.membres set actif = true where email = 'logi@test.fr'`));

  // Journal et temps réel
  vrai((await q(`select count(*)::int n from public.journal where section = 'artistes_logistique' and details->>'artiste_id' = $1`, [artA]))[0].n >= 3, 'journal : chaque pointage noté avec l\'artiste');
  vrai((await comme('logi@test.fr', () => q(`select id from public.journal where section in ('artistes_logistique', 'artistes_docs')`))).length === 0, 'journal : historique de la logistique réservé à l\'admin complet');
  vrai((await q(`select count(*)::int n from pg_publication_tables where pubname = 'supabase_realtime' and tablename in ('artistes_logistique', 'artistes_docs')`))[0].n === 2, 'temps réel : logistique et documents publiés');
  // Un artiste supprimé emporte sa logistique et ses documents
  await q(`insert into public.artistes_logistique (artiste_id) values ($1)`, [artB]);
  await q(`delete from public.artistes where id = $1`, [artB]);
  vrai((await q(`select count(*)::int n from public.artistes_logistique where artiste_id = $1`, [artB]))[0].n === 0, 'suppression d\'un artiste : sa logistique part avec lui');
}

console.log('\nRIB de l\'association (admins complets seulement)');
{
  const ibanF = (pays, bban) => {
    const num = s => s.split('').map(c => /[0-9]/.test(c) ? c : String(c.charCodeAt(0) - 55)).join('');
    return pays + String(98n - (BigInt(num(bban + pays + '00')) % 97n)).padStart(2, '0') + bban;
  };
  const IB = ibanF('FR', '00000000000000000000001');
  const groupes = IB.replace(/(.{4})/g, '$1 ').trim().toLowerCase();
  vrai((await q(`select has_table_privilege('anon', 'public.association_rib', 'select') a`))[0].a === false, 'RIB : anon n\'a aucun droit');
  vrai(!!(await erreur(null, () => q(`select * from public.association_rib`))), 'RIB : lecture anon refusée');
  const id = (await comme('admin@test.fr', () => q(`insert into public.association_rib (libelle, banque, iban, bic, principal) values ('Compte principal', 'Banque Exemple', $1, 'abcdfr22', true) returning id`, [groupes])))[0].id;
  const [r] = await comme('admin@test.fr', () => q(`select iban, bic, maj_par from public.association_rib where id = $1`, [id]));
  vrai(r.iban === IB && r.bic === 'ABCDFR22' && r.maj_par === 'admin@test.fr', 'RIB : l\'admin complet enregistre, IBAN et BIC normalisés, auteur noté');
  vrai(!!(await erreur('admin@test.fr', () => q(`insert into public.association_rib (libelle, banque, iban) values ('X', 'Y', $1)`, [IB.slice(0, -1) + (IB.endsWith('1') ? '2' : '1')]))), 'RIB : clé de contrôle fausse refusée');
  vrai(!!(await erreur('admin@test.fr', () => q(`insert into public.association_rib (libelle, banque, iban) values ('X', 'Y', 'pas un iban')`))), 'RIB : format invalide refusé');
  vrai(!!(await erreur('admin@test.fr', () => q(`insert into public.association_rib (libelle, banque, iban, principal) values ('X', 'Y', $1, true)`, [IB]))), 'RIB : un seul compte principal actif');
  for (const who of ['comite@test.fr', 'asso-ecrit@test.fr', 'asso-lit@test.fr', 'vide@test.fr']) {
    vrai((await comme(who, () => q(`select * from public.association_rib`))).length === 0, `RIB : ${who} ne lit rien`);
    vrai(!!(await erreur(who, () => q(`insert into public.association_rib (libelle, banque, iban) values ('X', 'Y', $1)`, [IB]))), `RIB : ${who} ne peut rien ajouter`);
    vrai((await comme(who, () => q(`update public.association_rib set libelle = 'Pirate' returning id`))).length === 0, `RIB : ${who} ne peut rien modifier`);
  }
  vrai((await q(`select count(*)::int n from public.journal where coalesce(details::text, '') like $1`, ['%' + IB + '%']))[0].n === 0, 'RIB : l\'IBAN n\'apparaît jamais dans le journal');
  vrai((await comme('admin@test.fr', () => q(`delete from public.association_rib where id = $1 returning id`, [id]))).length === 1, 'RIB : l\'admin complet supprime');
}

// --- Dossier sans envoi (décision du 10/12/2026) : trois dates, place confirmée par le paiement, fiche publique en instantané ---
console.log('\nDossier sans envoi');
const J = `(now() at time zone 'Europe/Paris')::date`;
const dates = (p, o, f) => db.exec(`update public.parametres set date_paiement_emplacement = ${J} + ${p}, date_options_figees = ${J} + ${o}, date_fiche_figee = ${J} + ${f}`);
const defauts = await q(`select column_name c, column_default d from information_schema.columns where table_name = 'parametres' and column_name like 'date_%'`);
const defaut = (c) => (defauts.find(x => x.c === c) || {}).d || '';
vrai(defaut('date_paiement_emplacement').includes('2027-01-01') && defaut('date_options_figees').includes('2027-03-15') && defaut('date_fiche_figee').includes('2027-03-31'), 'dates par défaut : 1er janvier, 15 mars, 31 mars 2027');
await dates(5, 10, 20);
const [dvr] = await q(`select to_char(date_verrouillage at time zone 'Europe/Paris', 'YYYY-MM-DD HH24:MI') v, to_char(date_options_figees, 'YYYY-MM-DD') o from public.parametres`);
vrai(dvr.v === dvr.o + ' 23:59', 'l\'ancienne date de verrouillage suit les options figées (23h59, Paris)');
vrai(!!(await erreur('admin@test.fr', () => q(`update public.parametres set date_fiche_figee = date_options_figees - 1`))), 'dates dans le désordre : refusées');
vrai(!!(await erreur('equipe@test.fr', () => q(`update public.parametres set date_fiche_figee = date_fiche_figee + 1 returning id`).then(r => { if (!r.length) throw new Error('refus'); }))), 'dates : réglables par l\'admin seulement');
await comme('admin@test.fr', () => q(`update public.parametres set date_fiche_figee = date_fiche_figee + 1`));
vrai(true, 'dates : l\'admin les règle');
for (const f of ['public.fiche_publique_publier(uuid)', 'public.fiche_publique_retirer(uuid)', 'public.fiches_publiques_modifiees()']) {
  vrai((await q(`select has_function_privilege('anon', '${f}', 'execute') p`))[0].p === false, `anon n'a pas le droit d'exécuter ${f}`);
}
for (const f of ['prive.contenu_public(uuid)', 'prive.options_figees()', 'prive.dossier_enregistrer(uuid, text, jsonb, boolean)']) {
  vrai((await q(`select has_function_privilege('authenticated', '${f}', 'execute') p`))[0].p === false, `fonction interne ${f} fermée aux comptes connectés`);
}
const anonOuvert = await q(`select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute')`);
vrai(anonOuvert.length === 0, 'aucune fonction publique exécutable par anon' + (anonOuvert.length ? ' (' + anonOuvert.map(x => x.proname).join(', ') + ')' : ''));

// Fiche lue par l'exposant : dates, rien de figé, place à confirmer
let sf = (await comme('a@test.fr', () => q(`select public.espace_lire() f`)))[0].f;
vrai(sf.parametres.date_paiement_emplacement && sf.parametres.date_options_figees && sf.parametres.date_fiche_figee, 'fiche : les trois dates transmises à l\'espace');
vrai(sf.options_figees === false && sf.fiche_figee === false && sf.verrouille === false, 'fiche : rien de figé avant les dates');
vrai(!('statut_dossier' in sf.exposant) && !('dossier_envoye_le' in sf.exposant) && !('fiche_publique_par' in sf.exposant), 'fiche : colonnes obsolètes et auteurs non transmis');
const stAvant = (await q(`select statut_dossier s from public.exposants where id = $1`, [A.id]))[0].s;
await comme('a@test.fr', () => q(`select public.espace_enregistrer('communication', '{"texte_court":"Biscuits sans gluten"}')`));
vrai((await q(`select statut_dossier s from public.exposants where id = $1`, [A.id]))[0].s === stAvant, 'enregistrer ne change plus aucun statut');

// Place confirmée = paiement de l'emplacement reçu
await comme('equipe@test.fr', () => q(`update public.exposants set facture_ticket = 'payee' where id = $1`, [A.id]));
sf = (await comme('a@test.fr', () => q(`select public.espace_lire() f`)))[0].f;
vrai(sf.place_confirmee === true && !!sf.exposant.place_confirmee_le, 'paiement reçu : place confirmée, datée');
await comme('equipe@test.fr', () => q(`update public.exposants set facture_ticket = 'envoyee' where id = $1`, [A.id]));
vrai((await q(`select place_confirmee_le d from public.exposants where id = $1`, [A.id]))[0].d === null, 'paiement annulé : la date de confirmation s\'efface');
vrai((await comme('a@test.fr', () => db.query(`update public.exposants set facture_ticket = 'payee' where id = $1`, [A.id]))).affectedRows === 0, 'l\'exposant ne confirme pas sa place lui-même');

// Après la date 2 : options et stand figés pour l'exposant, le reste ouvert ; l'équipe n'est pas limitée
await dates(-20, -1, 10);
sf = (await comme('a@test.fr', () => q(`select public.espace_lire() f`)))[0].f;
vrai(sf.options_figees === true && sf.fiche_figee === false, 'date 2 passée : options figées, fiche encore ouverte');
m = await erreur('a@test.fr', () => q(`select public.espace_enregistrer('options', '{"options":[]}')`));
vrai(m && m.includes('figés depuis le'), 'date 2 passée : l\'exposant ne change plus ses options');
m = await erreur('a@test.fr', () => q(`select public.espace_enregistrer('dossier', $1)`, [JSON.stringify({ section: 'stand', reponses: { souhait: 'au fond' } })]));
vrai(m && m.includes('figés depuis le'), 'date 2 passée : les questions du stand sont figées aussi');
vrai((await erreur('a@test.fr', () => q(`select public.espace_enregistrer('dossier', $1)`, [JSON.stringify({ section: 'produits', reponses: { degustation: false } })]))) === null, 'date 2 passée : les autres réponses restent modifiables');
vrai((await erreur('a@test.fr', () => q(`select public.espace_enregistrer('logistique', '{"tel_jour_j":"0622222222"}')`))) === null, 'date 2 passée : véhicule, équipe, montage restent modifiables');
vrai((await erreur('equipe@test.fr', () => q(`select public.admin_enregistrer($1, 'options', '{"options":[{"code":"table","quantite":1}]}')`, [A.id]))) === null, 'date 2 passée : l\'équipe change encore les options');

// Après la date 3 : fiche en lecture seule pour l'exposant, messages ouverts, équipe libre
await dates(-30, -10, -1);
sf = (await comme('a@test.fr', () => q(`select public.espace_lire() f`)))[0].f;
vrai(sf.fiche_figee === true && sf.verrouille === true, 'date 3 passée : la fiche est figée');
m = await erreur('a@test.fr', () => q(`select public.espace_enregistrer('logistique', '{"tel_jour_j":"1"}')`));
vrai(m && /figée depuis le \d+/.test(m) && m.includes('Mes messages'), 'date 3 passée : modification refusée avec un message clair');
vrai(!!(await erreur('a@test.fr', () => q(`insert into storage.objects (bucket_id, name) values ('exposants', $1)`, [`${A.id}/photo/apres.jpg`]))), 'date 3 passée : envoi de fichier refusé');
vrai((await erreur('a@test.fr', () => q(`select public.espace_demande('Je dois changer de véhicule.')`))) === null, 'date 3 passée : la boîte Messages reste ouverte');
vrai((await erreur('equipe@test.fr', () => q(`select public.admin_enregistrer($1, 'logistique', '{"tel_jour_j":"0633333333"}')`, [A.id]))) === null, 'date 3 passée : le comité en écriture modifie encore');
vrai((await erreur('comite@test.fr', () => q(`select public.admin_enregistrer($1, 'logistique', '{}')`, [A.id]))) !== null, 'date 3 passée : le comité en lecture seule ne modifie rien');
await dates(10, 20, 30);

// Fiche publique : instantané pris par FLORE, mis à jour seulement à la publication suivante
vrai(!!(await erreur('equipe@test.fr', () => q(`update public.exposants set fiche_site_active = true where id = $1`, [A.id]))), 'publication : l\'interrupteur ne se change plus en direct');
vrai(!!(await erreur('equipe@test.fr', () => q(`update public.exposants set fiche_publique = '{"nom":"Pirate"}' where id = $1`, [A.id]))), 'publication : l\'instantané ne s\'écrit pas en direct');
vrai(!!(await erreur('a@test.fr', () => q(`select public.fiche_publique_publier($1)`, [A.id]))), 'publication : refusée à l\'exposant');
vrai(!!(await erreur('comite@test.fr', () => q(`select public.fiche_publique_publier($1)`, [A.id]))), 'publication : refusée en lecture seule');
vrai(!!(await erreur(null, () => q(`select public.fiche_publique_publier($1)`, [A.id]))), 'publication : refusée à anon');
// Depuis la migration 20261212020000, une fiche ne se publie que prête : emplacement payé et produits vérifiés (testé dans son bloc)
await q(`update public.exposants set facture_ticket = 'payee', produits_verifies_le = now() where id = $1`, [A.id]);
await comme('a@test.fr', () => q(`select public.espace_enregistrer('communication', '{"nom_affiche":"Biscuits A","texte_court":"Version 1","autorisation_visuels":true}')`));
await comme('equipe@test.fr', () => q(`select public.fiche_publique_publier($1)`, [A.id]));
let pub = (await q(`select fiche_site_active a, fiche_publique f, fiche_publique_par par, fiche_site_par sp from public.exposants where id = $1`, [A.id]))[0];
vrai(pub.a && pub.f.nom === 'Biscuits A' && pub.f.texte_court === 'Version 1' && pub.par === 'equipe@test.fr' && pub.sp === 'equipe@test.fr', 'publication : instantané du contenu public, auteur noté');
vrai(!('siret' in pub.f) && !('emails_acces' in pub.f) && !('note_interne' in pub.f) && !('telephone_prive' in pub.f), 'publication : seulement les champs publics');
vrai(JSON.stringify(await comme('equipe@test.fr', () => q(`select public.fiches_publiques_modifiees() m`)).then(r => r[0].m)) === '[]', 'publication : à jour juste après');
await comme('a@test.fr', () => q(`select public.espace_enregistrer('communication', '{"texte_court":"Version 2"}')`));
vrai((await q(`select fiche_publique ->> 'texte_court' t from public.exposants where id = $1`, [A.id]))[0].t === 'Version 1', 'publication : la modification de l\'exposant n\'entre pas dans la fiche publique');
vrai((await comme('equipe@test.fr', () => q(`select public.fiches_publiques_modifiees() m`)))[0].m.includes(A.id), 'publication : la fiche est signalée « modifiée depuis la publication »');
vrai((await comme('a@test.fr', () => q(`select public.espace_lire() f`)))[0].f.publication.modifiee === true, 'publication : l\'espace sait aussi que la fiche attend une mise à jour');
vrai(!!(await erreur('plan@test.fr', () => q(`select public.fiches_publiques_modifiees()`))), 'publication : la liste des fiches modifiées est réservée à l\'équipe exposants');
await comme('equipe@test.fr', () => q(`select public.fiche_publique_publier($1)`, [A.id]));
vrai((await q(`select fiche_publique ->> 'texte_court' t from public.exposants where id = $1`, [A.id]))[0].t === 'Version 2', 'publication : « Mettre à jour la fiche publique » reprend la dernière version');
await comme('equipe@test.fr', () => q(`select public.fiche_publique_retirer($1)`, [A.id]));
pub = (await q(`select fiche_site_active a, fiche_publique f from public.exposants where id = $1`, [A.id]))[0];
vrai(pub.a === false && pub.f.texte_court === 'Version 2', 'publication : retirer la fiche garde l\'instantané, hors ligne');
await q(`insert into public.exposants (slug, emails_acces) values ('sans-nom', '{}')`);
const sansNom = (await q(`select id from public.exposants where slug = 'sans-nom'`))[0].id;
m = await erreur('equipe@test.fr', () => q(`select public.fiche_publique_publier($1)`, [sansNom]));
vrai(m && m.includes('nom affiché'), 'publication : impossible sans nom affiché');
vrai(!!(await erreur(null, () => q(`select fiche_publique from public.exposants`))), 'publication : anon toujours sans accès aux fiches');

// Messages : pas de clôture sans réponse écrite
await comme('a@test.fr', () => q(`select public.espace_demande('Puis-je changer de créneau ?')`));
const [msgA] = await q(`select id from public.demandes where exposant_id = $1 and texte like 'Puis-je changer%'`, [A.id]);
m = await erreur('equipe@test.fr', () => q(`update public.demandes set statut = 'repondue' where id = $1`, [msgA.id]));
vrai(m && m.includes('Écrivez une réponse'), 'messages : « traité » sans réponse refusé');
vrai((await erreur('equipe@test.fr', () => q(`update public.demandes set statut = 'en_cours' where id = $1`, [msgA.id]))) === null, 'messages : « en cours » sans réponse accepté');
await comme('equipe@test.fr', () => q(`update public.demandes set reponse = 'Oui, samedi 7h.' where id = $1`, [msgA.id]));
vrai((await q(`select statut from public.demandes where id = $1`, [msgA.id]))[0].statut === 'repondue', 'messages : répondre clôt le message');
vrai(!!(await erreur('equipe@test.fr', () => q(`update public.demandes set reponse = '  ' where id = $1`, [msgA.id]))), 'messages : impossible d\'effacer la réponse d\'un message clos');
await comme('equipe@test.fr', () => q(`update public.demandes set statut = 'recue' where id = $1`, [msgA.id]));
vrai((await erreur('equipe@test.fr', () => q(`update public.demandes set statut = 'repondue' where id = $1`, [msgA.id]))) === null, 'messages : rouvert avec sa réponse, il se clôt de nouveau');

// Admins complets : jamais zéro, changements au journal
vrai(!!(await erreur('admin@test.fr', () => q(`delete from public.admins where email = 'admin@test.fr'`))), 'admins : le dernier admin complet ne se retire pas');
vrai(!!(await erreur('admin@test.fr', () => q(`update public.admins set role = 'comite' where email = 'admin@test.fr'`))), 'admins : le dernier admin complet ne se rétrograde pas');
vrai(!!(await erreur('equipe@test.fr', () => q(`insert into public.admins (email, nom, role) values ('pirate@test.fr', 'Pirate', 'admin')`))), 'admins : un membre en écriture n\'ajoute pas d\'admin');
await comme('admin@test.fr', () => q(`insert into public.admins (email, nom, role) values ('admin2@test.fr', 'Admin 2', 'admin')`));
vrai(await comme('admin2@test.fr', () => q(`select public.est_admin_complet() e`)).then(r => r[0].e), 'admins : le nouvel admin complet a tous les droits');
await comme('admin2@test.fr', () => q(`delete from public.admins where email = 'admin2@test.fr'`));
vrai((await q(`select count(*)::int n from public.admins where role = 'admin'`))[0].n === 1, 'admins : un admin se retire quand il en reste un autre');
vrai((await q(`select string_agg(action || ':' || qui, ',' order by id) a from public.journal where section = 'admins' and details ->> 'email' = 'admin2@test.fr'`))[0].a === 'ajout:admin@test.fr,suppression:admin2@test.fr', 'admins : ajout et retrait notés dans le journal');
vrai((await comme('equipe@test.fr', () => q(`select id from public.journal where section = 'admins'`))).length === 0, 'admins : journal réservé à l\'admin complet');

// --- Code promo de billetterie (migration exposants_code_promo) : écrit par l'équipe, lu par l'exposant, rien pour anon ---
console.log('\nCode promo de billetterie');
const [B2] = await q(`select id from public.exposants where slug = 'test-b2'`);
const codeDe = async (id) => (await q(`select code_promo c, code_promo_note n from public.exposants where id = $1`, [id]))[0];
// L'équipe (écriture sur les exposants) attribue le code : normalisé en majuscules, sans espaces aux bords
await comme('equipe@test.fr', () => q(`update public.exposants set code_promo = '  flore-a10 ', code_promo_note = '  10 % sur le billet adulte ', code_promo_cree_le = now() where id = $1`, [A.id]));
let cp = await codeDe(A.id);
vrai(cp.c === 'FLORE-A10' && cp.n === '10 % sur le billet adulte', 'code promo : écrit par l\'équipe, normalisé (majuscules, espaces retirés)');
await comme('admin@test.fr', () => q(`update public.exposants set code_promo = 'FLOREB', code_promo_cree_le = now() where id = $1`, [B2.id]));
vrai((await codeDe(B2.id)).c === 'FLOREB', 'code promo : écrit par l\'admin complet');
vrai((await comme('comite@test.fr', () => db.query(`update public.exposants set code_promo = 'COMITE1' where id = $1`, [A.id]))).affectedRows === 0 && (await codeDe(A.id)).c === 'FLORE-A10', 'code promo : le comité en lecture seule ne le change pas');
vrai((await comme('plan@test.fr', () => db.query(`update public.exposants set code_promo = 'PLAN1' where id = $1`, [A.id]))).affectedRows === 0, 'code promo : un membre sans accès aux exposants ne le change pas');
// Formats refusés, doublon refusé, vide = aucun code
m = await erreur('equipe@test.fr', () => q(`update public.exposants set code_promo = 'FLORE 10%' where id = $1`, [A.id]));
vrai(m && m.includes('Code promo invalide'), 'code promo : espaces et symboles refusés, message clair');
vrai(!!(await erreur('equipe@test.fr', () => q(`update public.exposants set code_promo = 'ÉTÉ2027' where id = $1`, [A.id]))), 'code promo : lettres accentuées refusées');
vrai(!!(await erreur('equipe@test.fr', () => q(`update public.exposants set code_promo = 'AB' where id = $1`, [A.id]))), 'code promo : moins de 3 caractères refusé');
vrai(!!(await erreur('equipe@test.fr', () => q(`update public.exposants set code_promo = $2 where id = $1`, [A.id, 'X'.repeat(31)]))), 'code promo : plus de 30 caractères refusé');
vrai(!!(await erreur('equipe@test.fr', () => q(`update public.exposants set code_promo_note = $2 where id = $1`, [A.id, 'x'.repeat(141)]))), 'code promo : note de plus de 140 caractères refusée');
m = await erreur('equipe@test.fr', () => q(`update public.exposants set code_promo = 'floreb' where id = $1`, [A.id]));
vrai(m && m.includes('déjà attribué'), 'code promo : un code n\'appartient qu\'à une structure (message clair)');
vrai((await codeDe(A.id)).c === 'FLORE-A10', 'code promo : inchangé après les refus');
// L'exposant le lit dans sa fiche, pas celui d'un autre
sf = (await comme('a@test.fr', () => q(`select public.espace_lire() f`)))[0].f;
vrai(sf.exposant.code_promo === 'FLORE-A10' && sf.exposant.code_promo_note === '10 % sur le billet adulte', 'code promo : l\'exposant lit son code et sa note');
vrai(!JSON.stringify(sf).includes('FLOREB'), 'code promo : l\'exposant ne lit pas le code d\'un autre exposant');
vrai((await comme('b@test.fr', () => q(`select public.espace_lire() f`)))[0].f.exposant.code_promo === 'FLOREB', 'code promo : chaque exposant lit le sien');
vrai((await comme('a@test.fr', () => q(`select code_promo from public.exposants`))).length === 0, 'code promo : aucune lecture directe de la table par l\'exposant');
vrai(!!(await erreur('a@test.fr', () => q(`select public.admin_espace_lire($1)`, [B2.id]))), 'code promo : l\'exposant ne lit pas la fiche d\'un autre par la fonction de l\'équipe');
// L'exposant ne peut pas le changer, par aucun chemin
for (const sec of ['communication', 'identite', 'logistique']) {
  m = await erreur('a@test.fr', () => q(`select public.espace_enregistrer($1, $2)`, [sec, { code_promo: 'PIRATE', texte_court: 'x' }]));
  vrai(m && m.includes('attribué par l\'équipe FLORE'), `code promo : refusé dans espace_enregistrer (${sec})`);
}
m = await erreur('a@test.fr', () => q(`select public.espace_enregistrer('communication', $1)`, [{ code_promo_note: 'Gratuit pour tous' }]));
vrai(m && m.includes('attribué par l\'équipe FLORE'), 'code promo : la note est refusée aussi');
vrai((await comme('a@test.fr', () => db.query(`update public.exposants set code_promo = 'PIRATE' where id = $1`, [A.id]))).affectedRows === 0, 'code promo : pas de modification directe de la table');
vrai(!!(await erreur('a@test.fr', () => q(`select public.admin_enregistrer($1, 'communication', '{"texte_court":"x"}')`, [A.id]))), 'code promo : admin_enregistrer refusé à l\'exposant');
cp = await codeDe(A.id);
vrai(cp.c === 'FLORE-A10' && cp.n === '10 % sur le billet adulte', 'code promo : toujours celui de FLORE après les tentatives de l\'exposant');
vrai((await erreur('a@test.fr', () => q(`select public.espace_enregistrer('communication', '{"texte_court":"Biscuits sans gluten"}')`))) === null && (await codeDe(A.id)).c === 'FLORE-A10', 'code promo : enregistrer sa communication ne touche pas au code');
vrai((await q(`select count(*)::int n from public.journal where exposant_id = $1 and details ? 'code_promo'`, [A.id]))[0].n >= 1, 'code promo : les changements de l\'équipe sont au journal');
// Fiche figée : l'exposant le lit toujours, l'équipe le change toujours
await dates(-30, -10, -1);
vrai((await comme('a@test.fr', () => q(`select public.espace_lire() f`)))[0].f.exposant.code_promo === 'FLORE-A10', 'code promo : lisible après la date 3');
await comme('equipe@test.fr', () => q(`update public.exposants set code_promo = 'FLORE-A20' where id = $1`, [A.id]));
vrai((await codeDe(A.id)).c === 'FLORE-A20', 'code promo : l\'équipe le change après la date 3');
await dates(10, 20, 30);
await comme('equipe@test.fr', () => q(`update public.exposants set code_promo = '', code_promo_note = ' ' where id = $1`, [A.id]));
cp = await codeDe(A.id);
vrai(cp.c === null && cp.n === null, 'code promo : vide = pas encore de code');
vrai((await comme('a@test.fr', () => q(`select public.espace_lire() f`)))[0].f.exposant.code_promo == null, 'code promo : sans code, la fiche n\'en donne aucun');
// anon : rien
vrai(!!(await erreur(null, () => q(`select code_promo from public.exposants`))), 'code promo : anon ne lit pas la colonne');
vrai(!!(await erreur(null, () => q(`update public.exposants set code_promo = 'ANON1'`))), 'code promo : anon ne l\'écrit pas');
vrai(!!(await erreur(null, () => q(`select public.espace_enregistrer('communication', '{"code_promo":"ANON1"}')`))), 'code promo : anon n\'appelle pas espace_enregistrer');
vrai((await q(`select has_function_privilege('authenticated', 'prive.exposants_code_promo()', 'execute') p`))[0].p === false, 'code promo : fonction du trigger fermée aux comptes connectés');
vrai((await q(`select has_column_privilege('anon', 'public.exposants', 'code_promo', 'select') p`))[0].p === false, 'code promo : aucun droit de colonne pour anon');

// --- Signature électronique des documents (migration signatures_documents) ---
console.log('\nSignature électronique des documents');
{
  const { createHash } = await import('node:crypto');
  const sha = (t) => createHash('sha256').update(t, 'utf8').digest('hex');
  const idDe = async (email) => (await comme(email, () => q(`select public.mon_exposant_id() i`)))[0].i;
  const XA = await idDe('a@test.fr'), XB = await idDe('b@test.fr');
  vrai(!!XA && !!XB && XA !== XB, 'signatures : deux exposants de test connectés');

  // Les deux documents créés par la migration : vides, inactifs, invisibles pour les exposants
  const seeds = await q(`select code, titre, actif, contenu, version, obligatoire from public.documents_a_signer order by ordre`);
  vrai(seeds.length === 2 && seeds.every(d => !d.actif && d.contenu === null && d.version === 1), 'documents de la migration : vides et inactifs');
  vrai(seeds.map(d => d.titre).join('|') === 'Conditions générales de vente exposants|Charte alimentaire FLORE', 'documents de la migration : CGV exposants et charte alimentaire');
  vrai((await comme('a@test.fr', () => q(`select id from public.documents_a_signer`))).length === 0, 'document inactif : invisible pour l\'exposant');
  m = await erreur('equipe@test.fr', () => q(`update public.documents_a_signer set actif = true where code = 'cgv'`));
  vrai(!!m, 'document vide : impossible à activer');

  // Rédaction et activation par l'équipe en écriture ; refus pour les autres
  await comme('equipe@test.fr', () => q(`update public.documents_a_signer set contenu = $1, actif = true where code = 'cgv'`, ['\r\n# CGV exposants\r\n\r\nArticle 1. Texte fictif.  \r\n\r\n']));
  let [cgv] = await q(`select id, version, empreinte, contenu, maj_par from public.documents_a_signer where code = 'cgv'`);
  vrai(cgv.contenu === '# CGV exposants\n\nArticle 1. Texte fictif.' && cgv.empreinte === sha(cgv.contenu), 'empreinte SHA-256 du texte exact (fins de ligne unifiées, blancs retirés aux bouts)');
  vrai(cgv.version === 1 && cgv.maj_par === 'equipe@test.fr', 'activation : version 1, auteur noté');
  vrai((await comme('comite@test.fr', () => db.query(`update public.documents_a_signer set titre = 'Pirate' where id = $1`, [cgv.id]))).affectedRows === 0, 'documents : la lecture seule ne modifie rien');
  vrai(!!(await erreur('plan@test.fr', () => q(`insert into public.documents_a_signer (code, titre) values ('pirate', 'Pirate')`))), 'documents : sans accès aux exposants, aucun ajout');
  vrai(!!(await erreur('a@test.fr', () => q(`insert into public.documents_a_signer (code, titre) values ('pirate', 'Pirate')`))), 'documents : l\'exposant n\'ajoute rien');
  vrai((await comme('a@test.fr', () => db.query(`update public.documents_a_signer set contenu = 'Pirate' where id = $1`, [cgv.id]))).affectedRows === 0, 'documents : l\'exposant ne modifie rien');
  vrai((await comme('a@test.fr', () => q(`select id from public.documents_a_signer`))).map(r => r.id).join() === cgv.id, 'l\'exposant lit seulement le document actif');
  vrai((await comme('comite@test.fr', () => q(`select id from public.documents_a_signer`))).length === 2, 'l\'équipe exposants (lecture) lit tous les documents');

  // L'image de la signature : dans son dossier seulement, jamais remplacée
  const sigA1 = `exposants/${XA}/cgv-v1-a.png`;
  vrai((await erreur('a@test.fr', () => q(`insert into storage.objects (bucket_id, name) values ('signatures', $1)`, [sigA1]))) === null, 'image de signature : l\'exposant la dépose dans son dossier');
  vrai(!!(await erreur('a@test.fr', () => q(`insert into storage.objects (bucket_id, name) values ('signatures', $1)`, [`exposants/${XB}/pirate.png`]))), 'image de signature : refusée dans le dossier d\'un autre exposant');
  vrai(!!(await erreur('a@test.fr', () => q(`insert into storage.objects (bucket_id, name) values ('signatures', $1)`, [`documents/${cgv.id}/pirate.pdf`]))), 'l\'exposant ne dépose pas de document à signer');
  vrai(!!(await erreur('a@test.fr', () => q(`insert into storage.objects (bucket_id, name) values ('signatures', $1)`, [`exposants/${XA}/pirate.pdf`]))), 'image de signature : PNG seulement');

  // Signer : contrôles
  const signer = (email, o) => comme(email, () => q(`select public.espace_signer($1, $2, $3, $4, $5, $6, $7, $8) s`,
    [o.doc, o.version, o.emp, o.nom, o.fonction, o.chemin, o.accepte, 'Navigateur de test/1.0']));
  const base = { doc: cgv.id, version: 1, emp: cgv.empreinte, nom: 'Alice Martin', fonction: 'Gérante', chemin: sigA1, accepte: true };
  m = await erreur('a@test.fr', () => signer('a@test.fr', Object.assign({}, base, { accepte: false })));
  vrai(m && m.includes('J\'ai lu et j\'accepte'), 'signer : la case « J\'ai lu et j\'accepte » est obligatoire');
  m = await erreur('a@test.fr', () => signer('a@test.fr', Object.assign({}, base, { version: 2 })));
  vrai(m && m.includes('mis à jour'), 'signer : une autre version que celle en ligne est refusée');
  m = await erreur('a@test.fr', () => signer('a@test.fr', Object.assign({}, base, { emp: sha('autre texte') })));
  vrai(m && m.includes('mis à jour'), 'signer : une empreinte différente du texte en ligne est refusée');
  m = await erreur('a@test.fr', () => signer('a@test.fr', Object.assign({}, base, { chemin: `exposants/${XA}/absente.png` })));
  vrai(m && m.includes('Signature introuvable'), 'signer : l\'image de la signature doit exister');
  m = await erreur('b@test.fr', () => signer('b@test.fr', base));
  vrai(m && m.includes('Signature introuvable'), 'signer : impossible avec l\'image d\'un autre exposant');
  m = await erreur('a@test.fr', () => signer('a@test.fr', Object.assign({}, base, { nom: ' A ' })));
  vrai(m && m.includes('prénom et le nom'), 'signer : nom du signataire obligatoire');
  vrai(!!(await erreur('comite@test.fr', () => signer('comite@test.fr', base))), 'signer : réservé aux exposants (l\'équipe ne signe pas à leur place)');

  // L'exposant signe (la CGV signée vaut acceptation : cgv_acceptees passe à vrai)
  await q(`update public.exposants set cgv_acceptees = false where id = $1`, [XA]);
  const s1 = (await signer('a@test.fr', base))[0].s;
  vrai((await q(`select cgv_acceptees c from public.exposants where id = $1`, [XA]))[0].c === true, 'CGV signées : cgv_acceptees passe à vrai (une seule façon de s\'engager)');
  vrai((await q(`select count(*)::int n from public.journal where exposant_id = $1 and section = 'exposants' and le > now() - interval '1 minute' and details ->> 'cgv_acceptees' = 'true'`, [XA]))[0].n === 0, 'pas de ligne en double au journal (la signature y est déjà)');
  vrai(s1.version === 1 && s1.exposant_id === XA && s1.email === 'a@test.fr' && s1.empreinte === cgv.empreinte && s1.signataire_nom === 'Alice Martin'
    && s1.signataire_fonction === 'Gérante' && s1.user_agent === 'Navigateur de test/1.0' && !!s1.signe_le && s1.titre === 'Conditions générales de vente exposants',
    'l\'exposant signe : version, empreinte, compte, fonction, date et navigateur notés');
  m = await erreur('a@test.fr', () => signer('a@test.fr', base));
  vrai(m && m.includes('déjà signé'), 'signer : une seule signature par version');
  vrai((await q(`select count(*)::int n from public.journal where exposant_id = $1 and section = 'signatures' and action = 'signature'`, [XA]))[0].n === 1, 'signature notée au journal');

  // Chacun ne voit que ses signatures
  vrai((await comme('a@test.fr', () => q(`select id from public.signatures`))).map(r => r.id).join() === s1.id, 'l\'exposant voit sa signature');
  vrai((await comme('b@test.fr', () => q(`select id from public.signatures`))).length === 0, 'un autre exposant ne voit pas cette signature');
  vrai((await comme('b@test.fr', () => q(`select name from storage.objects where bucket_id = 'signatures'`))).length === 0, 'un autre exposant ne voit pas l\'image de la signature');
  vrai((await comme('b@test.fr', () => q(`select version from public.documents_a_signer_versions`))).length === 0, 'un autre exposant ne lit pas les versions signées par A');
  vrai((await comme('a@test.fr', () => q(`select version from public.documents_a_signer_versions`))).length === 1, 'l\'exposant relit la version qu\'il a signée');
  vrai((await comme('comite@test.fr', () => q(`select id from public.signatures`))).length === 1, 'l\'équipe exposants (lecture) voit les signatures');
  vrai((await comme('plan@test.fr', () => q(`select id from public.signatures`))).length === 0, 'sans accès aux exposants : aucune signature visible');

  // Inaltérable
  vrai(!!(await erreur('a@test.fr', () => q(`update public.signatures set signataire_nom = 'Pirate' where id = $1`, [s1.id]))), 'l\'exposant ne modifie pas sa signature');
  vrai((await comme('a@test.fr', () => db.query(`delete from public.signatures where id = $1`, [s1.id]))).affectedRows === 0, 'l\'exposant ne supprime pas sa signature');
  vrai(!!(await erreur('a@test.fr', () => q(`insert into public.signatures (exposant_id, document_id, version, titre, signataire_nom, email, signature_chemin, empreinte) values ($1, $2, 1, 'x', 'Pirate', 'a@test.fr', $3, $4)`, [XA, cgv.id, sigA1, cgv.empreinte]))), 'aucune signature écrite en direct');
  vrai((await comme('equipe@test.fr', () => db.query(`delete from public.signatures where id = $1`, [s1.id]))).affectedRows === 0, 'l\'équipe en écriture ne supprime pas une signature');
  m = await erreur('admin@test.fr', () => q(`update public.signatures set signataire_nom = 'Pirate' where id = $1`, [s1.id]));
  vrai(!!m, 'même l\'admin complet ne modifie pas une signature');
  m = null; try { await q(`update public.signatures set signe_le = now() - interval '1 year' where id = $1`, [s1.id]); } catch (e) { m = e.message; }
  vrai(m && m.includes('inaltérable'), 'en SQL direct non plus : une signature ne se modifie pas');
  vrai((await comme('a@test.fr', () => db.query(`delete from storage.objects where bucket_id = 'signatures' and name = $1`, [sigA1]))).affectedRows === 0, 'l\'exposant ne supprime pas l\'image de sa signature');
  vrai((await comme('a@test.fr', () => db.query(`update storage.objects set name = name || 'x' where bucket_id = 'signatures' and name = $1`, [sigA1]))).affectedRows === 0, 'l\'image de la signature ne se remplace pas');

  // Nouvelle version : à signer de nouveau, l'ancienne reste dans l'historique
  await comme('equipe@test.fr', () => q(`update public.documents_a_signer set contenu = $1 where id = $2`, ['# CGV exposants\n\nArticle 1. Texte fictif modifié.', cgv.id]));
  let [cgv2] = await q(`select version, empreinte, contenu from public.documents_a_signer where id = $1`, [cgv.id]);
  vrai(cgv2.version === 2 && cgv2.empreinte === sha(cgv2.contenu), 'texte modifié après une signature : version 2, nouvelle empreinte');
  const vers = await q(`select version, contenu, empreinte from public.documents_a_signer_versions where document_id = $1 order by version`, [cgv.id]);
  vrai(vers.length === 2 && vers[0].contenu === cgv.contenu && vers[0].empreinte === cgv.empreinte, 'la version 1 signée reste intacte dans l\'historique');
  const aSigner = (email) => comme(email, () => q(`select d.id from public.documents_a_signer d where not exists (select 1 from public.signatures s where s.document_id = d.id and s.version = d.version)`));
  vrai((await aSigner('a@test.fr')).length === 1, 'nouvelle version : de nouveau à signer');
  m = await erreur('a@test.fr', () => signer('a@test.fr', base));
  vrai(m && m.includes('mis à jour'), 'nouvelle version : signer l\'ancienne est refusé');
  await comme('equipe@test.fr', () => q(`update public.documents_a_signer set titre = 'Conditions générales de vente exposants 2027' where id = $1`, [cgv.id]));
  vrai((await q(`select version from public.documents_a_signer where id = $1`, [cgv.id]))[0].version === 2 && (await q(`select titre from public.documents_a_signer_versions where document_id = $1 and version = 1`, [cgv.id]))[0].titre === 'Conditions générales de vente exposants', 'titre changé : pas de nouvelle version, la version signée garde son titre');
  const sigA2 = `exposants/${XA}/cgv-v2-a.png`;
  await comme('a@test.fr', () => q(`insert into storage.objects (bucket_id, name) values ('signatures', $1)`, [sigA2]));
  const s2 = (await signer('a@test.fr', Object.assign({}, base, { version: 2, emp: cgv2.empreinte, chemin: sigA2 })))[0].s;
  vrai(s2.version === 2 && s2.titre === 'Conditions générales de vente exposants 2027', 'l\'exposant signe la version 2');
  vrai((await comme('a@test.fr', () => q(`select version from public.signatures order by version`))).map(r => r.version).join() === '1,2', 'les deux signatures restent dans l\'historique');
  vrai((await aSigner('a@test.fr')).length === 0, 'version 2 signée : plus rien à signer');
  m = null; try { await q(`update public.documents_a_signer_versions set contenu = 'Réécrit' where document_id = $1 and version = 1`, [cgv.id]); } catch (e) { m = e.message; }
  vrai(m && m.includes('ne change plus'), 'une version signée ne se réécrit pas, même en SQL direct');

  // Correction sur place tant que personne n'a signé
  await comme('equipe@test.fr', () => q(`update public.documents_a_signer set contenu = 'Charte, premier jet.', actif = true where code = 'charte_alimentaire'`));
  await comme('equipe@test.fr', () => q(`update public.documents_a_signer set contenu = 'Charte, texte corrigé.' where code = 'charte_alimentaire'`));
  const [ch] = await q(`select id, version, empreinte from public.documents_a_signer where code = 'charte_alimentaire'`);
  vrai(ch.version === 1 && ch.empreinte === sha('Charte, texte corrigé.') && (await q(`select count(*)::int n from public.documents_a_signer_versions where document_id = $1`, [ch.id]))[0].n === 1, 'pas encore signé : le texte est corrigé sur place (toujours version 1)');

  // Après la date de fiche figée : signer reste possible
  await dates(-30, -10, -1);
  const sigB = `exposants/${XB}/charte-v1-b.png`;
  vrai((await erreur('b@test.fr', () => q(`insert into storage.objects (bucket_id, name) values ('signatures', $1)`, [sigB]))) === null, 'fiche figée : l\'image de la signature se dépose encore');
  m = await erreur('b@test.fr', () => signer('b@test.fr', { doc: ch.id, version: 1, emp: ch.empreinte, nom: 'Bruno Petit', fonction: null, chemin: sigB, accepte: true }));
  vrai(m === null, 'fiche figée : l\'exposant signe encore');
  vrai((await q(`select declaration_honneur d, declaration_le l from public.exposants where id = $1`, [XB])).every(x => x.d === true && !!x.l), 'charte alimentaire signée : déclaration sur l\'honneur notée, même fiche figée');
  await dates(10, 20, 30);

  // Suppression : document signé refusé, document jamais signé accepté (corbeille), désactivation
  m = await erreur('equipe@test.fr', () => q(`delete from public.documents_a_signer where id = $1`, [cgv.id]));
  vrai(m && m.includes('Désactivez-le'), 'document signé : suppression refusée avec un message clair');
  await comme('equipe@test.fr', () => q(`insert into public.documents_a_signer (code, titre, contenu) values ('essai', 'Document d''essai', 'Texte.')`));
  vrai((await comme('equipe@test.fr', () => q(`delete from public.documents_a_signer where code = 'essai' returning id`))).length === 1, 'document jamais signé : supprimé');
  vrai((await q(`select count(*)::int n from public.documents_a_signer_versions v where not exists (select 1 from public.documents_a_signer d where d.id = v.document_id)`))[0].n === 0, 'ses versions partent avec lui');
  await comme('equipe@test.fr', () => q(`update public.documents_a_signer set actif = false where id = $1`, [cgv.id]));
  vrai((await comme('a@test.fr', () => q(`select id from public.documents_a_signer where id = $1`, [cgv.id]))).length === 0 && (await comme('a@test.fr', () => q(`select id from public.signatures`))).length === 2, 'document désactivé : plus proposé, les signatures restent visibles');
  m = await erreur('a@test.fr', () => signer('a@test.fr', Object.assign({}, base, { version: 2, emp: cgv2.empreinte, chemin: sigA2 })));
  vrai(m && m.includes('plus à signer'), 'document désactivé : plus de signature possible');
  await comme('equipe@test.fr', () => q(`update public.documents_a_signer set actif = true where id = $1`, [cgv.id]));

  // PDF : rangé dans le dossier du document, avec son empreinte
  const pdf = `documents/${cgv.id}/cgv-2027.pdf`;
  vrai(!!(await erreur('equipe@test.fr', () => q(`update public.documents_a_signer set contenu = null, pdf_chemin = $1 where id = $2`, [pdf, cgv.id]))), 'PDF sans empreinte : refusé');
  vrai(!!(await erreur('equipe@test.fr', () => q(`update public.documents_a_signer set contenu = null, pdf_chemin = $1, pdf_empreinte = $2 where id = $3`, [`documents/${ch.id}/x.pdf`, sha('pdf'), cgv.id]))), 'PDF rangé ailleurs que dans le dossier du document : refusé');
  vrai((await erreur('equipe@test.fr', () => q(`insert into storage.objects (bucket_id, name) values ('signatures', $1)`, [pdf]))) === null, 'l\'équipe en écriture dépose le PDF du document');
  await comme('equipe@test.fr', () => q(`update public.documents_a_signer set contenu = null, pdf_chemin = $1, pdf_empreinte = $2 where id = $3`, [pdf, sha('pdf fictif'), cgv.id]));
  const [cgv3] = await q(`select version, empreinte from public.documents_a_signer where id = $1`, [cgv.id]);
  vrai(cgv3.version === 3 && cgv3.empreinte === sha('pdf fictif'), 'document passé en PDF : version 3, empreinte du fichier');
  vrai((await comme('a@test.fr', () => q(`select name from storage.objects where bucket_id = 'signatures' and name = $1`, [pdf]))).length === 1, 'PDF d\'un document actif : lisible par l\'exposant');
  vrai((await comme('plan@test.fr', () => q(`select name from storage.objects where bucket_id = 'signatures'`))).length === 0, 'sans accès aux exposants : aucun fichier de signature');
  vrai((await comme('a@test.fr', () => db.query(`delete from storage.objects where bucket_id = 'signatures' and name = $1`, [pdf]))).affectedRows === 0, 'l\'exposant ne supprime pas le PDF');

  // Retrait d'une signature : admin complet seulement, noté au journal
  vrai((await comme('admin@test.fr', () => q(`delete from public.signatures where id = $1 returning id`, [s1.id]))).length === 1, 'l\'admin complet peut retirer une signature');
  vrai((await q(`select count(*)::int n from public.journal where section = 'signatures' and action = 'suppression' and details ->> 'id' = $1`, [s1.id]))[0].n === 1, 'retrait de signature noté au journal');

  // anon : rien
  for (const t of ['documents_a_signer', 'documents_a_signer_versions', 'signatures']) {
    vrai(!!(await erreur(null, () => q(`select * from public.${t}`))), `anon ne lit pas ${t}`);
  }
  vrai(!!(await erreur(null, () => signer(null, base))), 'anon n\'appelle pas espace_signer');
  vrai((await q(`select has_function_privilege('anon', 'public.espace_signer(uuid, integer, text, text, text, text, boolean, text)', 'execute') p`))[0].p === false, 'espace_signer : aucun droit pour anon');
  vrai((await q(`select public from storage.buckets where id = 'signatures'`))[0].public === false, 'bucket des signatures privé');
}

console.log('\nBP 2027 : la compta lit le nom et le statut des artistes par bp_artistes(), jamais la table (20261211001000)');
{
  await db.exec(`
    insert into public.membres (email, nom) values ('bp-lit@test.fr', 'Compta lecture'), ('bp-ecrit@test.fr', 'Compta écriture'),
      ('bp-double@test.fr', 'Compta et artistes'), ('bp-sans@test.fr', 'Partenaires seuls');
    insert into public.acces (email, rubrique, niveau) values ('bp-lit@test.fr', 'compta', 'lecture'), ('bp-ecrit@test.fr', 'compta', 'ecriture'),
      ('bp-double@test.fr', 'compta', 'lecture'), ('bp-double@test.fr', 'artistes', 'lecture'), ('bp-sans@test.fr', 'partenaires', 'lecture');
    insert into public.artistes (slug, nom, statut, note, donnees) values ('bp-exemple', 'Artiste BP', 'pressenti', 'Acompte 1 234 € le 17/01', '{"todo": ["Solde 999 €"]}');
    insert into public.artistes_couts (artiste_id, categorie, libelle, montant_ht, compte) select id, 'cachet', 'Cachet exemple', 111, true from public.artistes where slug = 'bp-exemple';
  `);
  const nA = (await q(`select count(*)::int n from public.artistes`))[0].n;
  const nC = (await q(`select count(*)::int n from public.artistes_couts`))[0].n;
  const bp = (await q(`select id from public.artistes where slug = 'bp-exemple'`))[0].id;
  for (const who of ['bp-lit@test.fr', 'bp-ecrit@test.fr']) {
    const l = await comme(who, () => q(`select * from public.bp_artistes()`));
    vrai(l.length === nA && nA > 0 && l.every(r => Object.keys(r).join() === 'id,slug,nom,statut'), `BP (${who}) : bp_artistes() donne tous les artistes, 4 colonnes seulement`);
    vrai(l.some(r => r.id === bp && r.slug === 'bp-exemple' && r.nom === 'Artiste BP' && r.statut === 'pressenti'), `BP (${who}) : nom et statut justes`);
    vrai(!JSON.stringify(l).includes('1 234') && !JSON.stringify(l).includes('Solde 999'), `BP (${who}) : ni notes ni données libres`); // « Solde 999 » : un UUID aléatoire peut contenir 999
    vrai((await comme(who, () => q(`select id from public.artistes`))).length === 0, `BP (${who}) : la table artistes reste fermée`);
    vrai((await comme(who, () => q(`select id from public.artistes_couts`))).length === nC && nC > 0, `BP (${who}) : lit les coûts des artistes`);
    vrai((await comme(who, () => q(`update public.artistes set statut = 'confirme' where id = $1 returning id`, [bp]))).length === 0, `BP (${who}) : ne modifie pas un artiste`);
    vrai((await comme(who, () => q(`update public.artistes_couts set montant_ht = 1 where artiste_id = $1 returning id`, [bp]))).length === 0, `BP (${who}) : ne modifie pas un coût`);
    vrai(!!(await erreur(who, () => q(`insert into public.artistes_couts (artiste_id, categorie, libelle, montant_ht) values ($1, 'cachet', 'Pirate', 1)`, [bp]))), `BP (${who}) : n'ajoute pas de coût`);
  }
  const ref = JSON.stringify(await comme('bp-lit@test.fr', () => q(`select * from public.bp_artistes()`)));
  vrai(JSON.stringify(await comme('bp-double@test.fr', () => q(`select * from public.bp_artistes()`))) === ref, 'BP : avec aussi la rubrique artistes, même résultat');
  vrai(JSON.stringify(await comme('admin@test.fr', () => q(`select * from public.bp_artistes()`))) === ref, 'BP : l\'admin a le même résultat');
  for (const who of ['bp-sans@test.fr', 'artiste@test.fr', 'tech@test.fr', 'logi@test.fr', 'vide@test.fr'])
    vrai((await comme(who, () => q(`select * from public.bp_artistes()`))).length === 0, `BP : sans compta (${who}), aucune ligne`);
  vrai(!!(await erreur(null, () => q(`select * from public.bp_artistes()`))), 'BP : anon, bp_artistes() refusée');
  vrai((await q(`select has_function_privilege('anon', 'public.bp_artistes()', 'execute') a, has_function_privilege('authenticated', 'public.bp_artistes()', 'execute') b`)).every(r => !r.a && r.b), 'BP : exécutable par les comptes connectés seulement');
  const f = (await q(`select prosecdef, proconfig from pg_proc where oid = 'public.bp_artistes()'::regprocedure`))[0];
  vrai(f.prosecdef === true && JSON.stringify(f.proconfig) === JSON.stringify(['search_path=""']), 'BP : SECURITY DEFINER, search_path vide');
  vrai((await q(`select count(*)::int n from pg_policies where tablename = 'artistes' and policyname = 'artistes_lecture_compta'`))[0].n === 0, 'BP : aucune règle de lecture de la table artistes pour la compta');
  const apres = await q(`select a.statut, c.montant_ht::numeric m from public.artistes a join public.artistes_couts c on c.artiste_id = a.id where a.id = $1`, [bp]);
  vrai(apres.length === 1 && apres[0].statut === 'pressenti' && Number(apres[0].m) === 111, 'BP : artiste et coût intacts après les tentatives de la compta');
  await q(`delete from public.artistes where id = $1`, [bp]);
}

// Fil « Échanges », questions par champ, avis e-mail, BP L10 (tests/echanges.mjs)
await (await import('./echanges.mjs')).default({ db, q, comme, erreur, vrai });

console.log('\nInvitations (3 types) et accréditations zonées (rubrique invitations)');
{
  // Comptes fictifs : accueil des invitations (écriture, sans compta), invitations en lecture, équipes en écriture
  await db.exec(`
    insert into public.membres (email, nom) values ('inv-ecrit@test.fr', 'Accueil invitations'), ('inv-lit@test.fr', 'Invitations lecture'), ('equipes-w@test.fr', 'Équipes')
      on conflict do nothing;
    insert into public.acces (email, rubrique, niveau) values ('inv-ecrit@test.fr', 'invitations', 'ecriture'), ('inv-lit@test.fr', 'invitations', 'lecture'),
      ('equipes-w@test.fr', 'equipes', 'ecriture');
    insert into public.partenaires (slug, nom, palier, montant_ht, statut) values ('essai-inv', 'Partenaire essai', 'officiel', 4000, 'signe');
  `);
  const pSch = (await q(`select id from public.partenaires where slug = 'schar'`))[0].id;
  const pEss = (await q(`select id from public.partenaires where slug = 'essai-inv'`))[0].id;
  const T = ['accreditations', 'accreditations_regles'];

  // anon : rien
  for (const t of T) {
    vrai((await q(`select has_table_privilege('anon', 'public.${t}', 'select') a, has_table_privilege('anon', 'public.${t}', 'insert') b`)).every(r => !r.a && !r.b), `anon : aucun droit sur ${t}`);
    vrai(!!(await erreur(null, () => q(`select * from public.${t}`))), `anon : lecture de ${t} refusée`);
  }
  for (const f of ['public.invitations_partenaires()', 'public.accreditations_synchroniser(text)', 'droits.accreditations_calculer(text)', 'droits.accreditations_voulues(text)'])
    vrai((await q(`select has_function_privilege('anon', '${f}', 'execute') p`))[0].p === false, `anon n'exécute pas ${f}`);
  for (const f of ['droits.accreditations_calculer(text)', 'droits.accreditations_voulues(text)'])
    vrai((await q(`select has_function_privilege('authenticated', '${f}', 'execute') p`))[0].p === false, `compte connecté : ${f} (calcul sans contrôle) non appelable`);
  vrai(!!(await erreur(null, () => q(`select public.accreditations_synchroniser()`))), 'anon : mise à jour des accréditations refusée');

  // Trois types d'invitation ; les anciennes valeurs sont ramenées aux trois types
  const ajout = (email, ligne) => comme(email, () => q(`insert into public.invites (nom, structure, type, places, partenaire_id) values ($1, $2, $3, $4, $5) returning id, type, partenaire_id`,
    [ligne.nom, ligne.structure || null, ligne.type, ligne.places || 1, ligne.partenaire_id || null]));
  const [gp] = await ajout('inv-ecrit@test.fr', { nom: ' Invité Exemple ', type: 'grand_public', places: 2 });
  const [md] = await ajout('inv-ecrit@test.fr', { nom: 'Journaliste Exemple', structure: 'Radio exemple', type: 'media' });
  const [pa] = await ajout('inv-ecrit@test.fr', { nom: 'Contact Partenaire', type: 'partenaire', places: 3, partenaire_id: pSch });
  vrai(gp.type === 'grand_public' && md.type === 'media' && pa.type === 'partenaire' && pa.partenaire_id === pSch, 'invitations : création des trois types (grand public, partenaire, média)');
  vrai((await q(`select nom from public.invites where id = $1`, [gp.id]))[0].nom === 'Invité Exemple', 'invitations : nom nettoyé');
  const [anc1] = await ajout('inv-ecrit@test.fr', { nom: 'Ancien format', type: 'Accréditation' });
  const [anc2] = await ajout('inv-ecrit@test.fr', { nom: 'Ancien format 2', type: 'Invitation' });
  vrai(anc1.type === 'media' && anc2.type === 'grand_public', 'invitations : anciennes valeurs (« Accréditation », « Invitation ») ramenées à média et grand public');
  let m = await erreur('inv-ecrit@test.fr', () => ajout('inv-ecrit@test.fr', { nom: 'Sans partenaire', type: 'partenaire' }));
  vrai(m && m.includes('Choisissez le partenaire'), 'invitations : type partenaire sans partenaire refusé avec un message clair');
  const [mp] = await ajout('inv-ecrit@test.fr', { nom: 'Média lié', type: 'media', partenaire_id: pEss });
  vrai(mp.type === 'media' && mp.partenaire_id === null, 'invitations : seul le type partenaire garde un lien au partenaire');
  vrai(!!(await erreur('inv-lit@test.fr', () => ajout('inv-lit@test.fr', { nom: 'X', type: 'grand_public' }))), 'invitations en lecture : aucun ajout');

  // Quota du contrat : utilisées / quota, places refusées au-delà
  vrai((await comme('inv-ecrit@test.fr', () => q(`update public.partenaires set invitations_quota = 10 where id = $1 returning id`, [pSch]))).length === 0, 'quota : fixé par la rubrique partenaires, pas par les invitations');
  await comme('admin@test.fr', () => q(`update public.partenaires set invitations_quota = 4 where id = $1`, [pSch]));
  const ip = async (email) => (await comme(email, () => q(`select * from public.invitations_partenaires()`)));
  let L = await ip('inv-ecrit@test.fr');
  const lsch = L.find(x => x.slug === 'schar');
  vrai(lsch && lsch.quota === 4 && lsch.places === 3, 'invitations_partenaires : « utilisées / quota » (3 / 4)');
  vrai(L.every(x => !Object.keys(x).some(k => /montant|ht|prix/i.test(k))) && !JSON.stringify(L).includes('6000'), 'invitations_partenaires : aucun montant');
  vrai(!L.some(x => x.slug === 'secret'), 'invitations_partenaires : un partenaire non signé sans invitation n\'apparaît pas');
  vrai((await comme('inv-ecrit@test.fr', () => q(`select id from public.partenaires`))).length === 0, 'rubrique invitations sans partenaires : la table partenaires (et ses montants) reste invisible');
  vrai((await ip('vide@test.fr')).length === 0 && (await ip('parte@test.fr')).length === 0, 'invitations_partenaires : rien sans accès (ni avec un seul partenaire ciblé)');
  m = await erreur('inv-ecrit@test.fr', () => ajout('inv-ecrit@test.fr', { nom: 'De trop', type: 'partenaire', places: 2, partenaire_id: pSch }));
  vrai(m && m.includes('Quota atteint') && m.includes('3 places sur 4'), 'quota atteint : ajout refusé avec « 3 places sur 4 »');
  await ajout('inv-ecrit@test.fr', { nom: 'Dernière place', type: 'partenaire', places: 1, partenaire_id: pSch });
  vrai((await ip('inv-ecrit@test.fr')).find(x => x.slug === 'schar').places === 4, 'quota : la dernière place passe (4 / 4)');
  vrai(!!(await erreur('inv-ecrit@test.fr', () => q(`update public.invites set places = 4 where id = $1`, [pa.id]))), 'quota : augmenter les places au-delà du quota est refusé');
  vrai(!!(await erreur('inv-ecrit@test.fr', () => q(`update public.invites set type = 'partenaire', partenaire_id = $2 where id = $1`, [gp.id, pSch]))), 'quota : rattacher une invitation à un partenaire complet est refusé');
  vrai((await erreur('inv-ecrit@test.fr', () => q(`update public.invites set places = 2, confirme = true where id = $1`, [pa.id]))) === null, 'quota : retirer des places reste possible');
  await comme('admin@test.fr', () => q(`update public.partenaires set invitations_quota = 2 where id = $1`, [pSch]));
  vrai((await erreur('inv-ecrit@test.fr', () => q(`update public.invites set nom = 'Contact (modifié)' where id = $1`, [pa.id]))) === null, 'quota baissé sous l\'utilisé : les invitations existantes restent modifiables');
  await comme('admin@test.fr', () => q(`update public.partenaires set invitations_quota = null where id = $1`, [pEss]));
  vrai((await erreur('inv-ecrit@test.fr', () => ajout('inv-ecrit@test.fr', { nom: 'Sans quota', type: 'partenaire', places: 40, partenaire_id: pEss }))) === null, 'quota non renseigné : pas de limite');
  // Partenaire supprimé : ses invitations restent, en grand public
  await comme('admin@test.fr', () => q(`delete from public.partenaires where id = $1`, [pEss]));
  vrai((await q(`select type, partenaire_id from public.invites where nom = 'Sans quota'`))[0].type === 'grand_public', 'partenaire supprimé : son invitation reste, en grand public');

  // Pointage dans la table : arrivées bornées aux places
  await comme('inv-ecrit@test.fr', () => q(`update public.invites set arrives = 1, present_le = now(), arrivees = '[{"n": 1, "le": "2027-04-17T10:00:00Z"}]' where id = $1`, [gp.id]));
  let [pt] = await q(`select arrives, present_le from public.invites where id = $1`, [gp.id]);
  vrai(pt.arrives === 1 && pt.present_le !== null, 'pointage : 1 personne sur 2 arrivée');
  await comme('inv-ecrit@test.fr', () => q(`update public.invites set arrives = 9 where id = $1`, [gp.id]));
  vrai((await q(`select arrives from public.invites where id = $1`, [gp.id]))[0].arrives === 2, 'pointage : jamais plus d\'arrivées que de places');
  await comme('inv-ecrit@test.fr', () => q(`update public.invites set arrives = 0 where id = $1`, [gp.id]));
  [pt] = await q(`select present_le, arrivees from public.invites where id = $1`, [gp.id]);
  vrai(pt.present_le === null && pt.arrivees.length === 0, 'pointage annulé : heure et historique effacés');
  vrai((await comme('inv-lit@test.fr', () => q(`update public.invites set arrives = 1 where id = $1 returning id`, [md.id]))).length === 0, 'invitations en lecture : aucun pointage');

  // Zones par défaut (décision du 10/12)
  const regle = async (cle) => (await q(`select zones from public.accreditations_regles where cle = $1`, [cle]))[0].zones.join();
  vrai(await regle('type:artiste') === 'public,backstage,scene' && await regle('type:benevole') === 'public' && await regle('type:exposant') === 'public,montage',
    'zones par défaut : artiste (public, backstage, scène), bénévole (public), exposant (public, montage)');

  // Artistes : l'artiste confirmé et ses accompagnants nommés deviennent des accréditations, sans double saisie
  const artA = (await q(`select id from public.artistes where slug = 'artiste-a'`))[0].id;
  const acc = async () => (await q(`select * from public.accreditations order by type, nom`));
  const de = async (source) => (await acc()).filter(a => a.source === source);
  const r0 = (await comme('admin@test.fr', () => q(`select public.accreditations_synchroniser() r`)))[0].r;
  vrai(Array.isArray(r0) && r0.length === 3 && r0.every(x => 'ajoutees' in x), 'synchroniser : bilan des trois sources (artistes, équipes, exposants)');
  let A1 = (await de('artistes')).find(a => a.source_cle === 'artiste' && a.source_id === artA);
  vrai(A1 && A1.type === 'artiste' && A1.zones.join() === 'public,backstage,scene', 'artiste confirmé : accréditation artiste, zones public, backstage, scène');
  const artBid = (await q(`insert into public.artistes (slug, nom, statut) values ('option-inv', 'Artiste en option', 'option') returning id`))[0].id;
  vrai((await de('artistes')).every(a => a.source_id !== artBid), 'artiste en option : pas encore d\'accréditation');
  await comme('logi@test.fr', () => q(`update public.artistes_logistique set accompagnants_liste = $2 where artiste_id = $1`,
    [artA, JSON.stringify([{ nom: 'Camille Exemple', role: 'Manager', zone: 'loges' }, { nom: 'Sam Exemple', role: 'Son', zone: 'scene' }])]));
  let AA = (await de('artistes')).filter(a => a.source_id === artA && a.source_cle.startsWith('accompagnant:'));
  const cam = AA.find(a => a.nom === 'Camille Exemple'), sam = AA.find(a => a.nom === 'Sam Exemple');
  vrai(AA.length === 2 && cam && sam, 'onglet Artistes : chaque accompagnant nommé devient une accréditation, à l\'enregistrement (sans bouton)');
  vrai(cam.zones.join() === 'public,backstage' && sam.zones.join() === 'public,backstage,scene' && cam.structure === 'Artiste A' && cam.role === 'Manager',
    'accompagnants : zones selon la zone choisie (loges : public, backstage ; scène : public, backstage, scène), artiste et rôle repris');
  vrai(!!(await erreur('inv-ecrit@test.fr', () => q(`update public.accreditations set nom = 'Autre nom' where id = $1`, [cam.id]))), 'accréditation venue des Artistes : le nom se change dans l\'onglet Artistes');
  m = await erreur('inv-ecrit@test.fr', () => q(`update public.accreditations set role = 'Autre' where id = $1`, [cam.id]));
  vrai(m && m.includes('onglet Artistes'), 'message clair : « modifiez-la là-bas » (onglet Artistes)');
  // Zones changées à la main : gardées par la source, puis retour aux zones par défaut
  await comme('inv-ecrit@test.fr', () => q(`update public.accreditations set zones = '{scene,public}' where id = $1`, [cam.id]));
  let c2 = (await q(`select zones, zones_manuelles from public.accreditations where id = $1`, [cam.id]))[0];
  vrai(c2.zones.join() === 'public,scene' && c2.zones_manuelles === true, 'zones changées à la main : rangées dans l\'ordre du plan, marquées « à la main »');
  await comme('admin@test.fr', () => q(`select public.accreditations_synchroniser('artistes')`));
  vrai((await q(`select zones from public.accreditations where id = $1`, [cam.id]))[0].zones.join() === 'public,scene', 'zones à la main : la mise à jour depuis Artistes ne les écrase pas');
  await comme('inv-ecrit@test.fr', () => q(`update public.accreditations set zones_manuelles = false where id = $1`, [cam.id]));
  c2 = (await q(`select zones, zones_manuelles from public.accreditations where id = $1`, [cam.id]))[0];
  vrai(c2.zones.join() === 'public,backstage' && c2.zones_manuelles === false, '« Revenir aux zones par défaut »');
  vrai(!!(await erreur('inv-ecrit@test.fr', () => q(`update public.accreditations set zones = '{public,vip}' where id = $1`, [cam.id]))), 'zone inconnue refusée');
  // Pointage puis retrait dans la source : gardée « retirée » ; jamais pointée : supprimée
  await comme('inv-ecrit@test.fr', () => q(`update public.accreditations set arrive_le = now() where id = $1`, [sam.id]));
  vrai((await q(`select arrive_par from public.accreditations where id = $1`, [sam.id]))[0].arrive_par === 'inv-ecrit@test.fr', 'pointage d\'une accréditation : heure et auteur');
  await comme('logi@test.fr', () => q(`update public.artistes_logistique set accompagnants_liste = $2 where artiste_id = $1`, [artA, JSON.stringify([{ nom: 'Camille Exemple-Martin', role: 'Manager', zone: 'backstage' }])]));
  AA = (await de('artistes')).filter(a => a.source_id === artA && a.source_cle.startsWith('accompagnant:'));
  vrai(!AA.some(a => a.id === cam.id) && AA.some(a => a.nom === 'Camille Exemple-Martin' && a.retiree_le === null), 'accompagnant renommé : l\'accréditation suit (ancienne supprimée, nouvelle créée)');
  vrai(AA.find(a => a.id === sam.id).retiree_le !== null, 'accompagnant retiré mais déjà pointé : gardé, marqué retiré');
  await q(`update public.artistes set statut = 'annule' where id = $1`, [artA]);
  vrai(!(await de('artistes')).some(a => a.source_id === artA && a.arrive_le === null), 'artiste annulé : ses accréditations non pointées disparaissent');
  await q(`update public.artistes set statut = 'contrat_signe' where id = $1`, [artA]);
  vrai((await de('artistes')).filter(a => a.source_id === artA && !a.retiree_le).length === 2, 'artiste reconfirmé : accréditations revenues');

  // Droits de la mise à jour : invitations ou la source en écriture ; lecture des accréditations : invitations seulement
  vrai((await erreur('logi@test.fr', () => q(`select public.accreditations_synchroniser('artistes')`))) === null, 'le chargé des artistes met à jour les accréditations des artistes');
  vrai((await comme('logi@test.fr', () => q(`select id from public.accreditations`))).length === 0, '… sans lire les accréditations (rubrique invitations)');
  vrai(!!(await erreur('logi@test.fr', () => q(`select public.accreditations_synchroniser('exposants')`))), '… ni mettre à jour celles des exposants');
  vrai(!!(await erreur('vide@test.fr', () => q(`select public.accreditations_synchroniser()`))), 'sans accès : mise à jour refusée');
  vrai(!!(await erreur('inv-lit@test.fr', () => q(`select public.accreditations_synchroniser()`))), 'invitations en lecture : mise à jour refusée');
  vrai(!!(await erreur('inv-ecrit@test.fr', () => q(`select public.accreditations_synchroniser('pirate')`))), 'source inconnue refusée');
  vrai((await comme('inv-lit@test.fr', () => q(`select id from public.accreditations`))).length === (await acc()).length, 'invitations en lecture : voit toutes les accréditations');
  vrai((await comme('inv-lit@test.fr', () => q(`update public.accreditations set zones = '{public}' returning id`))).length === 0, 'invitations en lecture : ne change aucune zone');
  vrai((await comme('compta@test.fr', () => q(`select id from public.accreditations`))).length === 0, 'compta sans invitations : aucune accréditation');
  await db.exec('begin'); await db.exec('set local role service_role');
  let rc = null; try { rc = (await q(`select public.accreditations_synchroniser() r`))[0].r; } catch (e) { rc = null; }
  await db.exec('commit');
  vrai(Array.isArray(rc) && rc.length === 3, 'clé secrète (script de reprise) : mise à jour de toutes les sources');

  // Ajout à la main (prestataire) ; source imposée « manuel »
  const [pr] = await comme('inv-ecrit@test.fr', () => q(`insert into public.accreditations (type, nom, structure, role) values ('equipe', 'Technicien Exemple', 'Société exemple', 'Prestataire son') returning *`));
  vrai(pr.zones.join() === 'public' && pr.source === 'manuel', 'ajout à la main : équipe ou prestataire, zones par défaut (public)');
  await comme('inv-ecrit@test.fr', () => q(`update public.accreditations set zones = '{public,scene,backstage}', nom = 'Technicien Exemple 2' where id = $1`, [pr.id]));
  vrai((await q(`select zones, nom from public.accreditations where id = $1`, [pr.id]))[0].zones.join() === 'public,backstage,scene', 'ajout à la main : zones et nom modifiables');
  vrai(!!(await erreur('inv-ecrit@test.fr', () => q(`insert into public.accreditations (type, nom, source, source_id, source_cle) values ('artiste', 'Faux', 'artistes', 'x', 'y')`))), 'une accréditation « venue d\'une source » ne se crée pas à la main');
  vrai(!!(await erreur('inv-ecrit@test.fr', () => q(`update public.accreditations set source = 'artistes', source_id = 'x', source_cle = 'y' where id = $1`, [pr.id]))), 'la source d\'une accréditation ne change pas');
  vrai(!!(await erreur('inv-lit@test.fr', () => q(`insert into public.accreditations (type, nom) values ('equipe', 'X')`))), 'invitations en lecture : aucun ajout d\'accréditation');

  // Exposants : une accréditation par personne déclarée, seulement si l'emplacement est payé
  const ex = await q(`select id, slug from public.exposants where slug in ('test-a', 'test-b') order by slug`);
  await db.exec(`update public.exposants set equipe = '[{"prenom": "Alice", "nom": "Martin"}, {"prenom": "Paul", "nom": "Exemple"}]', facture_ticket = 'a_faire', etape = 'signe', type_contact = 'exposant' where slug = 'test-a';
                 update public.exposants set equipe = '[{"prenom": "Bruno", "nom": "Petit"}]', facture_ticket = 'envoyee', type_contact = 'exposant' where slug = 'test-b'`);
  vrai((await de('exposants')).length === 0, 'exposant sans paiement de l\'emplacement : aucune accréditation');
  await db.exec(`update public.exposants set facture_ticket = 'payee', numero_emplacement = 'B-07' where slug = 'test-a'`);
  let EX = await de('exposants');
  vrai(EX.length === 2 && EX.every(a => a.type === 'exposant' && a.source_id === ex[0].id && a.zones.join() === 'public,montage' && a.role === 'Stand B-07'),
    'emplacement payé : une accréditation exposant par personne déclarée (public, montage), stand indiqué');
  await db.exec(`update public.exposants set equipe = '[{"prenom": "Alice", "nom": "Martin"}]' where slug = 'test-a'`);
  vrai((await de('exposants')).length === 1, 'personne retirée de l\'équipe du stand : son accréditation disparaît');

  // Équipes : bénévoles et équipe depuis l'outil Équipes (outils_docs), zones selon le statut, l'équipe et les postes
  await db.exec(`insert into public.outils (id, titre, onglet, rubrique) values ('equipes', 'Équipes', 'equipes', 'equipes') on conflict (id) do nothing`);
  await comme('equipes-w@test.fr', () => q(`insert into public.outils_docs (outil, chemin, doc_id, donnees) values
    ('equipes', 'equipes', 'accueil', '{"nom": "Accueil"}'),
    ('equipes', 'profils', 'lou-exemple', '{"prenom": "Lou", "nom": "Exemple", "statut": "Bénévole", "equipeId": "accueil"}'),
    ('equipes', 'profils', 'max-exemple', '{"prenom": "Max", "nom": "Exemple", "statut": "Bureau", "equipeId": ""}'),
    ('equipes', 'postes', 'p01', '{"nom": "Plateau", "equipeId": "scene", "profilIds": ["lou-exemple"]}')`));
  let EQ = await de('equipes');
  const lou = EQ.find(a => a.nom === 'Lou Exemple'), max = EQ.find(a => a.nom === 'Max Exemple');
  vrai(lou && lou.type === 'benevole' && lou.structure === 'Accueil' && lou.zones.join() === 'public,backstage,scene', 'bénévole : public, plus la zone de son poste (poste en équipe scène)');
  vrai(max && max.type === 'equipe' && max.zones.join() === 'public,backstage,scene,montage', 'équipe : zones selon le rôle (statut Bureau : toutes les zones)');
  await comme('equipes-w@test.fr', () => q(`delete from public.outils_docs where outil = 'equipes' and chemin = 'postes' and doc_id = 'p01'`));
  vrai((await de('equipes')).find(a => a.nom === 'Lou Exemple').zones.join() === 'public', 'poste retiré : le bénévole garde seulement la zone public');

  // Règles modifiées : les zones par défaut suivent partout (sauf choix à la main)
  vrai((await comme('inv-lit@test.fr', () => q(`update public.accreditations_regles set zones = '{public}' where cle = 'type:exposant' returning cle`))).length === 0, 'zones par défaut : non modifiables en lecture');
  await comme('inv-ecrit@test.fr', () => q(`update public.accreditations_regles set zones = '{montage,public}' where cle = 'type:exposant'`));
  await comme('inv-ecrit@test.fr', () => q(`update public.accreditations_regles set zones = '{public}' where cle = 'type:exposant'`));
  vrai((await de('exposants')).every(a => a.zones.join() === 'public'), 'zones par défaut changées : les accréditations suivent');
  vrai(!!(await erreur('inv-ecrit@test.fr', () => q(`insert into public.accreditations_regles (cle, zones) values ('type:pirate', '{nulle}')`))), 'règle avec une zone inconnue refusée');
  await comme('inv-ecrit@test.fr', () => q(`update public.accreditations_regles set zones = '{public,montage}' where cle = 'type:exposant'`));

  // Journal : gestes faits à la main seulement, lus par l'admin complet seulement
  const jn = await q(`select action, details from public.journal where section = 'accreditations'`);
  vrai(jn.length > 0 && jn.every(j => j.details && (j.details.zones || j.details.nom || j.details.arrive_le || j.details.zones_manuelles !== undefined || j.details.type)), 'journal : les gestes à la main sont notés');
  vrai(!jn.some(j => j.action === 'ajout' && j.details.source && j.details.source !== 'manuel'), 'journal : les mises à jour automatiques ne l\'encombrent pas');
  vrai((await comme('inv-ecrit@test.fr', () => q(`select id from public.journal where section in ('accreditations', 'accreditations_regles')`))).length === 0, 'journal des accréditations : admin complet seulement');
  vrai((await comme('admin@test.fr', () => q(`select id from public.journal where section = 'accreditations'`))).length === jn.length, 'journal des accréditations : lu par l\'admin complet');

  // Aucune erreur des accréditations ne bloque la source ; temps réel
  await db.exec(`update public.accreditations_regles set zones = '{}' where cle = 'type:exposant'`);
  vrai((await erreur('a@test.fr', () => q(`select public.espace_lire()`))) === null, 'la fiche de l\'exposant reste lisible');
  await db.exec(`update public.accreditations_regles set zones = '{public,montage}' where cle = 'type:exposant'`);
  vrai((await q(`select count(*)::int n from pg_publication_tables where pubname = 'supabase_realtime' and tablename in ('accreditations', 'accreditations_regles')`))[0].n === 2, 'temps réel : accréditations publiées');
  vrai((await q(`select count(*)::int n from pg_policies where tablename in ('accreditations', 'accreditations_regles') and not (roles = '{authenticated}')`))[0].n === 0, 'règles : toutes réservées aux comptes connectés');
}

console.log('\nGuide exposant');
{
  await comme('admin@test.fr', () => q(`insert into public.guide_exposant (ancre, ordre, titre, contenu, publie) values ('stand', 1, 'Préparer votre stand', 'Texte fictif.', true), ('brouillon', 2, 'Section en cours', 'Texte fictif.', false)`));
  vrai((await q(`select maj_par from public.guide_exposant where ancre = 'stand'`))[0].maj_par === 'admin@test.fr', 'guide : auteur noté');
  vrai((await comme('a@test.fr', () => q(`select ancre from public.guide_exposant`))).map(x => x.ancre).join() === 'stand', 'exposant connecté : sections publiées seulement');
  vrai((await comme('ferme@test.fr', () => q(`select ancre from public.guide_exposant`))).length === 0, 'compte sans accès ouvert : rien');
  vrai((await comme('comite@test.fr', () => q(`select ancre from public.guide_exposant`))).length === 2, 'l\'équipe lit toutes les sections, publiées ou non');
  vrai(!!(await erreur('equipe@test.fr', () => q(`insert into public.guide_exposant (ancre, titre) values ('x', 'Essai')`))), 'écriture réservée à l\'admin complet (membre en écriture exposants refusé)');
  vrai((await comme('equipe@test.fr', () => db.query(`update public.guide_exposant set titre = 'Pirate'`))).affectedRows === 0, 'un membre ne modifie pas le guide');
  vrai((await comme('a@test.fr', () => db.query(`update public.guide_exposant set titre = 'Pirate'`))).affectedRows === 0, 'l\'exposant ne modifie pas le guide');
  vrai(!!(await erreur('a@test.fr', () => q(`insert into public.guide_exposant (ancre, titre) values ('pirate', 'Pirate')`))), 'l\'exposant n\'ajoute rien');
  vrai(!!(await erreur(null, () => q(`select * from public.guide_exposant`))), 'anon ne lit pas le guide');
  vrai(!!(await erreur('admin@test.fr', () => q(`insert into public.guide_exposant (ancre, titre) values ('stand', 'Doublon')`))), 'ancre unique');
  vrai(!!(await erreur('admin@test.fr', () => q(`insert into public.guide_exposant (ancre, titre) values ('Avec espace', 'Essai')`))), 'ancre : minuscules, chiffres et tirets');
  vrai(!!(await erreur('admin@test.fr', () => q(`insert into public.guide_exposant (ancre, titre, espaces) values ('cible', 'Essai', array['hall'])`))), 'espaces : seulement jardin, boutique, foodtruck, cocon');
  await comme('admin@test.fr', () => q(`insert into public.guide_exposant (ancre, titre, espaces, publie) values ('jardin', 'Au Jardin', array['jardin'], true)`));
  vrai((await comme('admin@test.fr', () => q(`delete from public.guide_exposant where ancre in ('brouillon', 'jardin') returning id`))).length === 2, 'l\'admin complet supprime une section');
  const [form0] = await q(`select formulaire::text f from public.parametres`);
  await q(`update public.parametres set formulaire = '[{"id":"guide_lu","libelle":"J''ai lu le dossier exposant FLORE."}]'::jsonb`);
  await db.exec('--' + fs.readFileSync(path.join(MIG, '20261211005000_espace_exposant_refonte.sql'), 'utf8').split('-- Le formulaire de l\'édition parle du guide exposant')[1]);
  vrai((await q(`select formulaire -> 0 ->> 'libelle' l from public.parametres`))[0].l === 'J\'ai lu le guide exposant FLORE.', 'formulaire : « dossier exposant » devient « guide exposant »');
  // Dégustation : trois engagements insérés juste après la question, une seule fois
  await q(`update public.parametres set formulaire = '[{"id":"degustation","section":"produits","bloc":"vente","type":"oui_non","aide":"ancienne"},{"id":"paiement","section":"produits"}]'::jsonb`);
  const partieForm = '--' + fs.readFileSync(path.join(MIG, '20261211005000_espace_exposant_refonte.sql'), 'utf8').split('-- Le formulaire de l\'édition parle du guide exposant')[1];
  await db.exec(partieForm);
  const ordreDeg = async () => (await q(`select string_agg(f ->> 'id', ',' order by n) l from public.parametres, jsonb_array_elements(formulaire) with ordinality x(f, n)`))[0].l;
  vrai(await ordreDeg() === 'degustation,degustation_pince,degustation_cloche,degustation_froid,paiement', 'dégustation : trois engagements juste après la question');
  const [deg] = await q(`select f from public.parametres, jsonb_array_elements(formulaire) f where f ->> 'id' = 'degustation'`);
  vrai(deg.f.guide === 'degustation' && /pince/.test(deg.f.aide), 'dégustation : aide mise à jour et lien vers le guide');
  const [pince] = await q(`select f from public.parametres, jsonb_array_elements(formulaire) f where f ->> 'id' = 'degustation_pince'`);
  vrai(pince.f.obligatoire === true && pince.f.type === 'case' && pince.f.si.champ === 'degustation' && pince.f.si.egal === true, 'dégustation : engagement obligatoire, affiché si « oui »');
  await db.exec(partieForm);
  vrai(await ordreDeg() === 'degustation,degustation_pince,degustation_cloche,degustation_froid,paiement', 'dégustation : rien n\'est ajouté deux fois');
  await q(`update public.parametres set formulaire = '[{"id":"paiement","section":"produits"}]'::jsonb`);
  await db.exec(partieForm);
  vrai(await ordreDeg() === 'paiement', 'dégustation : sans question « degustation », formulaire inchangé');
  // L'exposant peut enregistrer ces engagements (questions déclarées)
  const [dates0] = await q(`select date_paiement_emplacement::text a, date_options_figees::text b, date_fiche_figee::text c from public.parametres`);
  await db.exec(OUVRIR);
  await q(`update public.parametres set formulaire = '[{"id":"degustation","section":"produits","bloc":"vente","type":"oui_non"}]'::jsonb`);
  await db.exec(partieForm);
  await comme('a@test.fr', () => q(`select public.espace_enregistrer('dossier', $1)`, [JSON.stringify({ section: 'produits', reponses: { degustation: true, degustation_pince: true, degustation_cloche: true, degustation_froid: true } })]));
  const [repDeg] = await q(`select dossier from public.exposants where id = $1`, [A.id]);
  vrai(repDeg.dossier.degustation_pince === true && repDeg.dossier.degustation_froid === true, 'dégustation : l\'exposant enregistre ses trois engagements');
  await q(`update public.parametres set date_paiement_emplacement = $1::date, date_options_figees = $2::date, date_fiche_figee = $3::date`, [dates0.a, dates0.b, dates0.c]);
  await q(`update public.parametres set formulaire = $1::jsonb`, [form0.f]);
}

console.log('\nAdresses de connexion gérées par l\'exposant');
{
  await db.exec(`insert into public.exposants (slug, emails_acces, nom_affiche, espace, acces_ouvert) values
    ('test-acces', array['acces1@test.fr'], 'Stand Accès', 'boutique', true),
    ('test-ferme', array['ferme@test.fr'], 'Stand Fermé', 'boutique', false)`);
  const [X] = await q(`select id from public.exposants where slug = 'test-acces'`);
  const liste = async () => (await q(`select emails_acces from public.exposants where id = $1`, [X.id]))[0].emails_acces.slice().sort().join();
  const ajout = (qui, email) => comme(qui, () => q(`select public.espace_ajouter_acces($1) r`, [email]));
  const err = async (fn) => { try { await fn(); return null; } catch (e) { return e.message; } };
  const retrait = (qui, email) => comme(qui, () => q(`select public.espace_retirer_acces($1) r`, [email]));

  // Ajout par l'exposant, adresse normalisée, fiche renvoyée
  r = await ajout('acces1@test.fr', '  Collegue.Deux@Test.FR ');
  vrai(await liste() === 'acces1@test.fr,collegue.deux@test.fr', 'l\'exposant ajoute un collègue, adresse en minuscules et sans espaces');
  vrai(r[0].r.fiche && r[0].r.fiche.exposant.emails_acces.length === 2, 'la fiche renvoyée montre les 2 adresses');
  let [hk] = await q(`select public.hook_avant_creation_compte('{"user":{"email":"collegue.deux@test.fr"}}') r`);
  vrai(JSON.stringify(hk.r) === '{}', 'le collègue ajouté peut créer son compte (hook) et recevoir son code');
  r = await comme('collegue.deux@test.fr', () => q(`select public.espace_lire() f`));
  vrai(r[0].f.exposant.slug === 'test-acces', 'le collègue ouvre le même espace');
  vrai((await q(`select count(*)::int n from public.journal where exposant_id = $1 and section = 'acces_exposant' and action = 'ajout' and details ->> 'email' = 'collegue.deux@test.fr' and details ->> 'par' = 'acces1@test.fr'`, [X.id]))[0].n === 1, 'ajout noté au journal (adresse et auteur)');
  vrai((await q(`select count(*)::int n from public.journal where exposant_id = $1 and section = 'exposants'`, [X.id]))[0].n === 1, 'pas de ligne en double dans le journal automatique (seulement la création)');

  // Refus
  m = await err(() => ajout('acces1@test.fr', 'pas-une-adresse'));
  vrai(m && m.includes('pas valide'), 'adresse invalide refusée');
  m = await err(() => ajout('acces1@test.fr', 'a..b@test.fr'));
  vrai(m && m.includes('pas valide'), 'adresse avec deux points de suite refusée');
  m = await err(() => ajout('acces1@test.fr', 'COLLEGUE.DEUX@test.fr'));
  vrai(m && m.includes('déjà accès'), 'adresse déjà présente refusée');
  m = await err(() => ajout('acces1@test.fr', 'b@test.fr'));
  vrai(m && m.includes('ne peut pas être ajoutée') && !m.includes('Stand'), 'adresse d\'une autre structure refusée, sans dire laquelle');
  m = await err(() => ajout('acces1@test.fr', 'admin@test.fr'));
  vrai(m && m.includes('ne peut pas être ajoutée'), 'adresse d\'un admin refusée');
  m = await err(() => ajout('acces1@test.fr', 'plan@test.fr'));
  vrai(m && m.includes('ne peut pas être ajoutée'), 'adresse d\'un membre du QG refusée');
  m = await err(() => ajout('inconnu@test.fr', 'x@test.fr'));
  vrai(m && m.includes('Seules les personnes'), 'un compte sans accès n\'ajoute rien');
  m = await err(() => ajout('ferme@test.fr', 'x@test.fr'));
  vrai(m && m.includes('Seules les personnes'), 'structure à l\'accès fermé : aucun ajout');
  m = await erreur(null, () => q(`select public.espace_ajouter_acces('x@test.fr')`));
  vrai(!!m, 'anon : aucun ajout');
  m = await erreur(null, () => q(`select public.espace_retirer_acces('acces1@test.fr')`));
  vrai(!!m, 'anon : aucun retrait');
  vrai((await q(`select has_function_privilege('anon', 'public.espace_ajouter_acces(text)', 'execute') a, has_function_privilege('anon', 'public.espace_retirer_acces(text)', 'execute') b`)).every(x => x.a === false && x.b === false), 'aucun droit d\'exécution pour anon');
  vrai((await comme('acces1@test.fr', () => db.query(`update public.exposants set emails_acces = array['acces1@test.fr','pirate@test.fr'] where id = $1`, [X.id]))).affectedRows === 0, 'aucune écriture directe de emails_acces par l\'exposant');

  // 3 adresses au plus, possible après la date limite
  await db.exec(FIGER);
  await ajout('collegue.deux@test.fr', 'trois@test.fr');
  vrai(await liste() === 'acces1@test.fr,collegue.deux@test.fr,trois@test.fr', 'fiche figée : l\'ajout reste possible, par n\'importe quelle adresse de la structure');
  m = await err(() => ajout('acces1@test.fr', 'quatre@test.fr'));
  vrai(m && m.includes('3 adresses'), 'une 4e adresse est refusée');

  // Retrait
  m = await err(() => retrait('acces1@test.fr', 'ACCES1@test.fr'));
  vrai(m && m.includes('propre adresse'), 'on ne retire pas sa propre adresse');
  m = await err(() => retrait('acces1@test.fr', 'b@test.fr'));
  vrai(m && m.includes('n\'a pas accès'), 'retirer une adresse d\'une autre structure : refusé');
  r = await retrait('acces1@test.fr', 'trois@test.fr');
  vrai(await liste() === 'acces1@test.fr,collegue.deux@test.fr', 'fiche figée : le retrait reste possible');
  vrai((await q(`select count(*)::int n from public.journal where exposant_id = $1 and section = 'acces_exposant' and action = 'suppression' and details ->> 'email' = 'trois@test.fr'`, [X.id]))[0].n === 1, 'retrait noté au journal');
  r = await comme('trois@test.fr', () => q(`select public.espace_lire() f`));
  vrai(r[0].f === null, 'l\'adresse retirée n\'ouvre plus l\'espace');
  await retrait('collegue.deux@test.fr', 'acces1@test.fr');
  m = await err(() => retrait('collegue.deux@test.fr', 'collegue.deux@test.fr'));
  vrai(m && (m.includes('propre adresse') || m.includes('au moins une')), 'la dernière adresse ne se retire pas');
  vrai(await liste() === 'collegue.deux@test.fr', 'il reste une adresse');
  await db.exec(OUVRIR);

  // L'équipe garde la main sur les 3 adresses (Dashboard)
  vrai((await comme('admin@test.fr', () => db.query(`update public.exposants set emails_acces = array['acces1@test.fr','collegue.deux@test.fr','trois@test.fr'] where id = $1`, [X.id]))).affectedRows === 1, 'l\'admin modifie toujours les adresses directement');
  await db.exec(`delete from public.exposants where slug in ('test-acces', 'test-ferme')`);
}

console.log('\nLibellé « Mes messages » dans les fonctions (20261211010000)');
vrai((await q(`select count(*)::int n from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'prive', 'droits') and p.prosrc like '%Mes demandes%'`))[0].n === 0, 'aucune fonction ne parle encore de « Mes demandes »');
vrai((await q(`select count(*)::int n from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'prive', 'droits') and p.prosrc like '%Mes messages%'`))[0].n >= 3, 'les messages d\'erreur renvoient vers « Mes messages »');

console.log('\nIngrédients et photos d\'étiquettes (20261211020000)');
{
  await db.exec(OUVRIR);
  const ch = A.id + '/etiquette/farine.jpg', chAutre = '00000000-0000-0000-0000-000000000000/etiquette/x.jpg';
  await db.query(`insert into storage.objects (bucket_id, name) values ('exposants', $1)`, [ch]);
  await db.query(`insert into public.documents (exposant_id, type, chemin) values ($1, 'etiquette', $2)`, [A.id, ch]);
  const enreg = (prods) => comme('a@test.fr', () => q(`select public.espace_enregistrer('produits', $1)`, [JSON.stringify({ produits: prods })]));
  await enreg([{ nom: 'Cookie', sans_lactose: true, composition: 'Farine de riz (Schär), sucre', ingredients: [
    { nom: ' Farine de riz ', marque: 'Schär', etiquette: ch }, { nom: 'Sucre', etiquette: chAutre }] }]);
  let r = (await q(`select id, ingredients from public.produits where exposant_id = $1`, [A.id]))[0];
  vrai(r.ingredients.length === 2 && r.ingredients[0].nom === 'Farine de riz' && r.ingredients[0].marque === 'Schär' && r.ingredients[0].etiquette === ch, 'ingrédient enregistré avec sa marque et la photo de son étiquette');
  vrai(!('etiquette' in r.ingredients[1]), 'une photo qui n\'appartient pas à l\'exposant est ignorée');
  await enreg([{ id: r.id, nom: 'Cookie', sans_lactose: true }]);
  vrai((await q(`select jsonb_array_length(ingredients) n from public.produits where id = $1`, [r.id]))[0].n === 2, 'sans liste d\'ingrédients envoyée, les ingrédients restent');
  let m = await erreur('a@test.fr', () => q(`select public.espace_enregistrer('produits', $1)`, [JSON.stringify({ produits: [{ id: r.id, nom: 'Cookie', ingredients: [{ marque: 'X' }] }] })]));
  vrai(m && m.includes('nom'), 'un ingrédient sans nom est refusé');
  m = await erreur('a@test.fr', () => q(`select public.espace_enregistrer('produits', $1)`, [JSON.stringify({ produits: [{ id: r.id, nom: 'Cookie', ingredients: Array.from({ length: 31 }, (_, i) => ({ nom: 'i' + i })) }] })]));
  vrai(m && m.includes('30 ingrédients'), '30 ingrédients au maximum par produit');
  vrai((await comme('a@test.fr', () => q(`select public.espace_lire() f`)))[0].f.produits[0].ingredients.length === 2, 'l\'espace relit les ingrédients');
  vrai((await q(`select prosrc like '%''etiquette'' then 150 %' ok from pg_proc where proname = 'dossier_enregistrer'`))[0].ok, 'jusqu\'à 150 photos d\'étiquettes par exposant');
  await db.query(`delete from public.produits where exposant_id = $1`, [A.id]);
  await db.query(`delete from public.documents where chemin = $1`, [ch]);
}

console.log('\nProduits emballés : l\'étiquette fait foi (20261211030000)');
{
  await db.exec(OUVRIR);
  const ch = A.id + '/etiquette/chips.jpg';
  await db.query(`insert into storage.objects (bucket_id, name) values ('exposants', $1)`, [ch]);
  await db.query(`insert into public.documents (exposant_id, type, chemin) values ($1, 'etiquette', $2)`, [A.id, ch]);
  const enreg = (prods) => comme('a@test.fr', () => q(`select public.espace_enregistrer('produits', $1)`, [JSON.stringify({ produits: prods })]));
  await enreg([{ nom: 'Chips', sans_gluten: true, emballe: true, etiquettes: [ch, ch, A.id + '/etiquette/inconnue.jpg'] }]);
  let r = (await q(`select id, emballe, etiquettes from public.produits where exposant_id = $1`, [A.id]))[0];
  vrai(r.emballe === true && r.etiquettes.length === 1 && r.etiquettes[0] === ch, 'produit emballé : photo de l\'étiquette gardée, doublon et chemin inconnu ignorés');
  await enreg([{ id: r.id, nom: 'Chips', sans_gluten: true }]);
  r = (await q(`select emballe, etiquettes from public.produits where id = $1`, [r.id]))[0];
  vrai(r.emballe === true && r.etiquettes.length === 1, 'sans ces champs envoyés, le produit reste emballé avec sa photo');
  const m = await erreur('a@test.fr', () => q(`select public.espace_enregistrer('produits', $1)`, [JSON.stringify({ produits: [{ nom: 'Chips', etiquettes: [1, 2, 3, 4, 5].map(String) }] })]));
  vrai(m && m.includes('Quatre photos'), 'quatre photos d\'étiquette au maximum');
  await db.query(`delete from public.produits where exposant_id = $1`, [A.id]);
  await db.query(`delete from public.documents where chemin = $1`, [ch]);
}

console.log('\nParcours : produits vérifiés et produits dans la fiche publique (20261211040000)');
{
  await db.exec(OUVRIR);
  const enreg = (prods) => comme('a@test.fr', () => q(`select public.espace_enregistrer('produits', $1)`, [JSON.stringify({ produits: prods })]));
  await enreg([{ nom: 'Cookie', sans_lactose: true, composition: 'Farine de riz, sucre', prix_public: '3' }]);
  const pid = (await q(`select id from public.produits where exposant_id = $1`, [A.id]))[0].id;
  await comme('admin@test.fr', () => q(`update public.exposants set produits_verifies_le = now(), produits_verifies_par = 'pirate' where id = $1`, [A.id]));
  let r = (await q(`select produits_verifies_le, produits_verifies_par from public.exposants where id = $1`, [A.id]))[0];
  vrai(r.produits_verifies_le && r.produits_verifies_par === 'admin@test.fr', 'produits vérifiés : date et auteur réel (jamais la valeur envoyée)');
  await enreg([{ id: pid, nom: 'Cookie', sans_lactose: true, composition: 'Farine de riz, sucre', prix_public: '3' }]);
  vrai((await q(`select produits_verifies_le from public.exposants where id = $1`, [A.id]))[0].produits_verifies_le !== null, 'réenregistrer à l\'identique garde le repère');
  await enreg([{ id: pid, nom: 'Cookie', sans_lactose: true, composition: 'Farine de riz, sucre, ŒUFS', prix_public: '3' }]);
  r = (await q(`select produits_verifies_le, produits_verifies_par from public.exposants where id = $1`, [A.id]))[0];
  vrai(r.produits_verifies_le === null && r.produits_verifies_par === null, 'une vraie modification des produits efface le repère');
  const m = await erreur('a@test.fr', () => q(`update public.exposants set produits_verifies_le = now() where id = $1`, [A.id]));
  vrai((await q(`select produits_verifies_le from public.exposants where id = $1`, [A.id]))[0].produits_verifies_le === null, 'l\'exposant ne peut pas se marquer vérifié');
  const cp = (await q(`select prive.contenu_public($1) c`, [A.id]))[0].c;
  vrai(Array.isArray(cp.produits) && cp.produits[0].nom === 'Cookie' && cp.produits[0].composition.includes('ŒUFS') && !('ingredients' in cp.produits[0]), 'fiche publique : produits avec composition, sans les photos d\'étiquettes');
  await db.query(`delete from public.produits where exposant_id = $1`, [A.id]);
}

console.log('\nEspace Ainterexpo : boutique, questions, plan d\'exploitation (20261211050000)');
{
  await db.exec(`
    insert into public.membres (email, nom, fonction) values ('site@test.fr', 'Site', 'Exploitation du site');
    insert into public.acces (email, rubrique, niveau) values ('site@test.fr', 'ainterexpo', 'ecriture');
    insert into public.ainterexpo_articles (code, categorie, libelle, unite, cout_ht, statut, ce_qu_on_sait, source, option_code)
      values ('coffret_4kw', 'electricite', 'Coffret 4 kW', 'forfait', 150, 'a_confirmer', 'Prix noté au rendez-vous', 'Notes du rendez-vous', 'elec_4kw'),
             ('table_180', 'mobilier', 'Table 180 cm', 'piece', null, 'a_chiffrer', null, null, null);
    insert into public.questions_site (num, theme, question, ce_qu_on_sait) values (1, 'Général', 'Heure d''ouverture du hall ?', '7 h'), (2, 'Parking', 'Places réservées ?', null);
  `);
  await db.query(`insert into public.emplacements (num, hall, type, exposant_id, statut) values ('A90', 'A', 'exposant', $1, 'attribue')`, [A.id]);
  const prixAvant = (await q(`select prix_ht, cout_ht from public.options_catalogue where code = 'elec_4kw'`))[0];

  const acces = await comme('site@test.fr', () => q(`select rubrique from public.mes_acces()`));
  vrai(acces.length === 1 && acces[0].rubrique === 'ainterexpo', 'le compte du site n\'a que la rubrique ainterexpo');

  // Cloisonnement : aucune autre table ni vue métier lisible
  const permises = ['ainterexpo_articles', 'questions_site', 'validations_exploitation', 'ainterexpo_journal'];
  const objets = (await q(`select table_name t from information_schema.tables where table_schema = 'public' order by 1`)).map(r => r.t).filter(t => !permises.includes(t));
  const fuites = [];
  for (const t of objets) {
    let n = 0; try { n = (await comme('site@test.fr', () => q(`select count(*)::int n from public."${t}"`)))[0].n; } catch (e) { n = 0; }
    if (n > 0) fuites.push(t);
  }
  vrai(fuites.length === 0, 'le compte du site ne lit aucune autre table (' + objets.length + ' contrôlées)' + (fuites.length ? ' : FUITE ' + fuites.join(', ') : ''));
  let lu = null; try { lu = await comme('site@test.fr', () => q(`select prix_ht from public.options_catalogue`)); } catch (e) { lu = []; }
  vrai(lu.length === 0, 'prix exposant (options_catalogue.prix_ht) illisible');

  // Plan d'exploitation : géométrie et enseigne, jamais de contact ni de note
  const plan = await comme('site@test.fr', () => q(`select * from public.ainterexpo_plan()`));
  const a90 = plan.find(p => p.num === 'A90');
  const nomA = (await q(`select nom_affiche from public.exposants where id = $1`, [A.id]))[0].nom_affiche;
  // Depuis 20261221120000 (en attente) : l'enseigne ne sort plus que pour l'admin complet, le site ne voit aucun exposant
  const enseigneCachee = (await q(`select count(*)::int n from pg_proc where proname = 'ainterexpo_plan_cad'`))[0].n > 0;
  vrai(a90 && a90.attribue === true && (enseigneCachee ? a90.enseigne === null : a90.enseigne === nomA),
       enseigneCachee ? 'plan : un emplacement attribué, sans le nom de l\'exposant pour le site' : 'plan : un emplacement attribué montre le nom d\'enseigne');
  vrai(a90 && !['email', 'emails_acces', 'telephone', 'responsable', 'note', 'exposant_id', 'prix_ht'].some(k => k in a90), 'plan : ni contact, ni note, ni identifiant exposant, ni montant');
  vrai((await comme('equipe@test.fr', () => q(`select * from public.ainterexpo_plan()`))).length === 0, 'plan d\'exploitation vide pour qui n\'a pas la rubrique');

  // Écriture directe sans effet : seules les fonctions écrivent
  await comme('site@test.fr', () => q(`update public.ainterexpo_articles set cout_ht = 1, option_code = null, source = 'x' where code = 'coffret_4kw'`));
  let art = (await q(`select * from public.ainterexpo_articles where code = 'coffret_4kw'`))[0];
  vrai(Number(art.cout_ht) === 150 && art.option_code === 'elec_4kw' && art.source === 'Notes du rendez-vous', 'mise à jour directe de la table sans effet');
  vrai((await erreur('site@test.fr', () => q(`insert into public.ainterexpo_articles (code, categorie, libelle) values ('pirate', 'eau', 'x')`))) !== null, 'ajout direct refusé');

  // « Prix OK » : orange vers vert, auteur réel, champs internes intacts, aucun prix exposant modifié
  art = (await comme('site@test.fr', () => q(`select (public.ainterexpo_article_maj('coffret_4kw', 150, 'forfait', 3, null, null, 'confirme')).*`)))[0];
  vrai(art.statut === 'confirme' && art.maj_par === 'site@test.fr' && art.option_code === 'elec_4kw' && art.ce_qu_on_sait === 'Prix noté au rendez-vous' && art.vu_par_morgan_le === null, '« Prix OK » : confirmé, auteur réel, option_code et notes intacts');
  await comme('site@test.fr', () => q(`select public.ainterexpo_article_maj('coffret_4kw', 162, 'forfait', 3, '60 x 40 cm', 'Tarif 2027', 'confirme')`));
  const prixApres = (await q(`select prix_ht, cout_ht from public.options_catalogue where code = 'elec_4kw'`))[0];
  vrai(String(prixApres.prix_ht) === String(prixAvant.prix_ht) && String(prixApres.cout_ht) === String(prixAvant.cout_ht), 'corriger un coût ne change jamais le prix exposant');
  const jr = await q(`select champ, avant, apres, par from public.ainterexpo_journal where table_nom = 'ainterexpo_articles' and ligne = 'coffret_4kw' and champ = 'cout_ht'`);
  vrai(jr.length === 1 && Number(jr[0].avant) === 150 && Number(jr[0].apres) === 162 && jr[0].par === 'site@test.fr', 'journal : champ, avant, après, auteur');
  let m = await erreur('site@test.fr', () => q(`select public.ainterexpo_article_maj('table_180', null, 'piece', null, null, null, 'confirme')`));
  vrai(m && m.includes('prix HT'), 'confirmer sans prix refusé');
  m = await erreur('site@test.fr', () => q(`select public.ainterexpo_article_maj('table_180', 10, 'piece', null, null, null, 'a_chiffrer')`));
  vrai(m !== null, 'le site ne choisit que « confirmé » ou « pas proposé »');
  m = await erreur('equipe@test.fr', () => q(`select public.ainterexpo_article_maj('table_180', 10, 'piece', null, null, null, 'confirme')`));
  vrai(m && m.includes('Accès refusé'), 'un membre sans la rubrique ne peut rien corriger');
  vrai((await comme('equipe@test.fr', () => q(`select code from public.ainterexpo_articles`))).length === 0, 'un membre sans la rubrique ne lit pas la boutique');

  // Ajouter un article (bleu) ; le corriger le garde bleu
  const neuf = (await comme('site@test.fr', () => q(`select (public.ainterexpo_article_ajouter('structure', 'Cloison bois 2 m', 45, 'ml')).*`)))[0];
  vrai(neuf.code === 'ax_cloison_bois_2_m' && neuf.statut === 'propose_ainterexpo', 'ajout : code tiré du nom, statut « Ajouté par toi »');
  vrai((await comme('site@test.fr', () => q(`select (public.ainterexpo_article_maj('ax_cloison_bois_2_m', 50, 'ml', null, null, null, 'confirme')).statut s`)))[0].s === 'propose_ainterexpo', 'un article ajouté par le site reste bleu');

  // Photo : dossier articles/<code>/ d'un article existant
  vrai((await erreur('site@test.fr', () => q(`insert into storage.objects (bucket_id, name) values ('ainterexpo', 'articles/coffret_4kw/photo.jpg')`))) === null, 'photo envoyée dans le dossier de l\'article');
  vrai((await erreur('site@test.fr', () => q(`insert into storage.objects (bucket_id, name) values ('ainterexpo', 'articles/inconnu/photo.jpg')`))) !== null, 'photo refusée pour un article inconnu');
  vrai((await erreur('site@test.fr', () => q(`insert into storage.objects (bucket_id, name) values ('exposants', 'x/photo.jpg')`))) !== null, 'aucun envoi dans le bucket des exposants');
  m = await erreur('site@test.fr', () => q(`select public.ainterexpo_article_maj('coffret_4kw', 162, 'forfait', 3, null, null, 'confirme', 'articles/table_180/photo.jpg')`));
  vrai(m !== null, 'la photo d\'un autre article est refusée');
  vrai((await comme('site@test.fr', () => q(`select (public.ainterexpo_article_maj('coffret_4kw', 162, 'forfait', 3, null, null, 'confirme', 'articles/coffret_4kw/photo.jpg')).photo_path p`)))[0].p === 'articles/coffret_4kw/photo.jpg', 'photo rattachée à l\'article');

  // L'admin marque « Vu » sans faire passer l'article pour modifié
  const avantVu = (await q(`select maj_le, maj_par from public.ainterexpo_articles where code = 'coffret_4kw'`))[0];
  await comme('admin@test.fr', () => q(`update public.ainterexpo_articles set vu_par_morgan_le = now() where code = 'coffret_4kw'`));
  const apresVu = (await q(`select maj_le, maj_par, vu_par_morgan_le from public.ainterexpo_articles where code = 'coffret_4kw'`))[0];
  vrai(apresVu.vu_par_morgan_le !== null && String(apresVu.maj_le) === String(avantVu.maj_le) && apresVu.maj_par === 'site@test.fr', '« Vu » garde la date et l\'auteur de la modification');

  // Questions
  m = await erreur('site@test.fr', () => q(`select public.ainterexpo_question_repondre(1, 'corrige', '')`));
  vrai(m && m.includes('champ'), '« Je corrige » demande un texte');
  let qs = (await comme('site@test.fr', () => q(`select (public.ainterexpo_question_repondre(1, 'corrige', '6 h 30')).*`)))[0];
  vrai(qs.reponse === 'corrige' && qs.precision === '6 h 30' && qs.repondu_par === 'site@test.fr' && qs.ce_qu_on_sait === '7 h', 'réponse enregistrée, « ce qu\'on sait » intact');
  qs = (await comme('site@test.fr', () => q(`select (public.ainterexpo_question_repondre(1, null)).*`)))[0];
  vrai(qs.reponse === null && qs.repondu_le === null, 'annuler une réponse');
  await comme('site@test.fr', () => q(`update public.questions_site set question = 'piratée' where num = 2`));
  vrai((await q(`select question from public.questions_site where num = 2`))[0].question === 'Places réservées ?', 'le site ne réécrit pas nos questions');

  // Validations d'exploitation
  m = await erreur('site@test.fr', () => q(`select public.ainterexpo_valider('emplacement', 'A90', 'probleme', '')`));
  vrai(m && m.includes('problème'), 'un problème demande un commentaire');
  vrai((await erreur('site@test.fr', () => q(`select public.ainterexpo_valider('emplacement', 'Z99', 'ok')`))) !== null, 'emplacement inconnu refusé');
  await comme('site@test.fr', () => q(`select public.ainterexpo_valider('emplacement', 'A90', 'ok')`));
  await comme('site@test.fr', () => q(`select public.ainterexpo_valider('hall', 'A', 'probleme', 'Issue de secours encombrée')`));
  await comme('admin@test.fr', () => q(`update public.validations_exploitation set traite_le = now(), traite_par = 'admin@test.fr' where cible_type = 'hall'`));
  await comme('site@test.fr', () => q(`update public.validations_exploitation set traite_le = null where cible_type = 'hall'`));
  vrai((await q(`select traite_le from public.validations_exploitation where cible_type = 'hall'`))[0].traite_le !== null, '« Traité » réservé à l\'admin');
  await comme('site@test.fr', () => q(`select public.ainterexpo_valider('hall', 'A', 'probleme', 'Toujours encombrée')`));
  vrai((await q(`select traite_le from public.validations_exploitation where cible_type = 'hall'`))[0].traite_le === null, 'un nouveau signalement rouvre le problème');
  vrai((await comme('plan@test.fr', () => q(`select count(*)::int n from public.validations_exploitation`)))[0].n === 2, 'le plan du QG lit les validations d\'exploitation');

  const pub = (await q(`select tablename from pg_publication_tables where pubname = 'supabase_realtime' and tablename = any($1)`, [permises])).length;
  vrai(pub === 4, 'temps réel : les 4 tables de l\'espace Ainterexpo sont diffusées');

  await db.exec(`delete from public.validations_exploitation; delete from public.ainterexpo_articles; delete from public.questions_site;
                 delete from public.emplacements where num = 'A90'; delete from storage.objects where bucket_id = 'ainterexpo';
                 delete from public.acces where email = 'site@test.fr'; delete from public.membres where email = 'site@test.fr';`);
}

// Blocs de tests par chantier (tests/blocs/*.mjs, triés) : chaque fichier exporte une fonction qui reçoit les aides
for (const f of fs.readdirSync(new URL('./blocs/', import.meta.url)).filter(f => f.endsWith('.mjs')).sort()) {
  const bloc = await import(new URL('./blocs/' + f, import.meta.url));
  await bloc.default({ db, q, comme, erreur, vrai, A, B, OUVRIR, FIGER, fs });
}

const verifAnon = await q(fs.readFileSync(new URL('../scripts/verifier-anon.sql', import.meta.url), 'utf8'));
vrai(verifAnon.length === 0, 'scripts/verifier-anon.sql : aucune ligne' + (verifAnon.length ? ' (' + verifAnon.map(x => x.type + ' ' + x.objet).join(' ; ') + ')' : ''));

console.log(`\nRésultat : ${ok} OK, ${ko} échec(s)`);
process.exit(ko ? 1 : 0);
