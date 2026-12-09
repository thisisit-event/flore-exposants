# Mise en place de l'espace exposant (une seule fois)

Comptez 15 minutes. Tout se fait dans le tableau de bord Supabase du projet `flore-exposants`, sauf l'étape 9 (Infomaniak).
Aucun mot de passe ni aucune clé secrète ne doit être envoyé à Claude ni copié dans le dépôt.

## 1. Créer la base (fait le 9 décembre 2026)
La base a été installée sur `flore-exposants` par le connecteur Supabase de claude.ai, en 5 migrations :
`20261209224024_tables`, `20261209224207_securite_fonctions`, `20261209224213_acces_comptes`, `20261209224218_fichiers`, `20261209224223_catalogue_options`.
**Ne pas relancer `supabase/installation.sql`** : ce fichier ne sert que pour un projet vide.
Toute évolution passe par une nouvelle migration (numéro plus récent) dans `supabase/migrations/`.

## 2. Se déclarer admin
Dans une nouvelle requête du SQL Editor, remplacer l'adresse puis **Run** :
```sql
insert into public.admins (email, nom, role) values ('votre-adresse@exemple.fr', 'Morgan', 'admin');
```
Pour ajouter ensuite l'équipe, passer par la page **Équipe** de l'administration.

## 3. Connexion par code (Authentication > Sign In / Providers > Email)
- **Enable Email provider** : activé.
- **Confirm email** : activé (important pour la sécurité).
- **Allow new users to sign up** : activé (le filtre des adresses autorisées est fait par l'étape 4).
- **Email OTP Expiration** : `900` secondes (15 minutes).
- **Email OTP Length** : `6`.

## 4. Filtre des adresses autorisées (Authentication > Auth Hooks)
**Add hook** > **Before User Created** > type **Postgres** > schéma `public` > fonction `hook_avant_creation_compte` > **Create / Enable**.
Seules les adresses présentes dans un exposant ou dans l'équipe pourront alors recevoir un code.

## 5. Envoi des e-mails par contact@flore-festival.fr (Authentication > Emails > SMTP Settings)
Activer **Enable Custom SMTP** :
- Sender email : `contact@flore-festival.fr`
- Sender name : `FLORE Festival`
- Host : `mail.infomaniak.com`
- Port : `465`
- Username : `contact@flore-festival.fr`
- Password : le mot de passe de la boîte, saisi par vous uniquement
- Minimum interval between emails : `60`

## 6. Le texte de l'e-mail (Authentication > Emails > Templates)
Remplacer le contenu de **deux** modèles : **Magic Link** et **Confirm signup** (le premier envoi à un nouvel exposant utilise « Confirm signup »).

Objet :
```
Votre code de connexion FLORE
```
Message :
```html
<p>Bonjour,</p>
<p>Voici votre code pour accéder à votre espace exposant FLORE :</p>
<p style="font-size:28px;font-weight:bold;letter-spacing:6px">{{ .Token }}</p>
<p>Il est valable 15 minutes. Si vous n'avez rien demandé, ignorez ce message.</p>
<p>L'équipe FLORE</p>
```

## 7. Limites d'envoi (Authentication > Rate Limits)
**Rate limit for sending emails** : `100` par heure au minimum.

## 8. Adresse du site (Authentication > URL Configuration)
**Site URL** : `https://exposants.flore-festival.fr`

## 9. Infomaniak (DNS de flore-festival.fr)
- Ajouter un enregistrement **CNAME** : nom `exposants`, valeur `thisisit-event.github.io.`
- Vérifier que le domaine a bien ses enregistrements **SPF** et **DKIM** pour la boîte contact@ (Infomaniak > Domaine > Zone DNS). Sans eux, les codes risquent d'arriver dans les indésirables.

## 10. Donner à Claude les deux valeurs publiques
Project Settings > **API** (ou **API Keys**) :
- **Project URL** (`https://xxxx.supabase.co`)
- la clé **anon public** (ou **publishable**, qui commence par `sb_publishable_`)

Jamais la clé `service_role` ni une clé `sb_secret_`.

## Ensuite, au quotidien
- Créer un exposant : page **Créer un exposant** de l'administration, ou demander à Claude dans claude.ai. Puis prévenir l'exposant : « Connectez-vous sur exposants.flore-festival.fr avec cette adresse. »
- Fixer le prix des options : page **Options**. Une option sans prix reste invisible pour les exposants.
- Le 16 mars 2027 : page **Paramètres** > « Figer les prix des options », puis export « Options commandées » pour Pennylane et Ainterexpo.
- Après le festival : supprimer les assurances, Kbis, étiquettes et photos de présentoir au bout de 3 mois (RGPD).
