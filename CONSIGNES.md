# FLORE 2027 · Espace exposant · Consignes de construction

À placer à la racine d'un **nouveau dépôt GitHub, séparé du site principal** (par exemple `flore-exposants`), sous le nom `CONSIGNES.md`, et à référencer depuis `CLAUDE.md` avec la ligne :
`Pour l'espace exposant, lire et suivre CONSIGNES.md (fait foi).`

Le site principal (flore-festival.fr) n'est **pas touché**. L'espace exposant vit dans son propre dépôt et à sa propre adresse : `https://exposants.flore-festival.fr`.

---

## 0. Pour Claude Code : comment travailler

1. Lis tout ce fichier avant d'écrire du code.
2. Propose à Morgan un plan court (10 lignes maximum) : structure des fichiers, mise en ligne, ce que tu crées dans Supabase. Attends son accord.
3. Construis par étapes (section 12), en testant chaque étape avant la suivante.
4. Site **statique** (HTML, CSS, JavaScript), sans framework lourd ni étape de compilation obligatoire. La bibliothèque `@supabase/supabase-js` est chargée par CDN avec une version exacte.
5. Ce fichier fait foi. Si une demande de Morgan le contredit, signale-le et demande confirmation avant de changer.

---

## 1. Le partage des rôles (important)

| Où | Qui | Ce qui s'y fait |
|---|---|---|
| Ce dépôt, dans VS Code | Claude Code | La **structure** : pages, connexion, formulaires, envoi de fichiers, structure de la base (migrations SQL), sécurité |
| Supabase | (la base) | Comptes, fiches, options, produits, documents, demandes, fichiers |
| claude.ai (chat du projet FLORE) | Claude, avec le connecteur Supabase | La **gestion au quotidien** : créer les exposants, lire les fiches, valider les documents, répondre aux demandes, suivre les options, préparer les factures Pennylane, mettre à jour le tableau de bord |

Conséquences :
- Les **noms de tables et de champs** ci-dessous sont un contrat avec Claude dans claude.ai : les garder stables, lisibles, en français.
- Tout changement de **structure** de la base passe par une migration de ce dépôt (`supabase/migrations/`). Claude dans claude.ai ne modifie que les **données**.
- Créer un exposant doit pouvoir se faire par un simple `insert` dans la table `exposants` (aucune étape manuelle dans l'interface Supabase), pour que Claude le fasse depuis le chat.

---

## 2. Le contexte

- **FLORE** : festival sans gluten et sans lactose, 1re édition, **samedi 17 avril 2027, 11h-22h**, Ainterexpo, Bourg-en-Bresse.
- **Organisateur** : MG Entertainment (association loi 1901). Contact : contact@flore-festival.fr.
- **Objectif** : chaque exposant a **son compte** et remplit sa fiche en ligne (communication, produits, documents, logistique, options, demandes) jusqu'à la date de verrouillage. FLORE voit tout.
- **Hors périmètre** : paiement en ligne et facturation. Les devis et factures sont faits dans **Pennylane** ; l'outil indique seulement leur état.

---

## 3. L'offre exposant (règles métier)

- **Un seul format pour tous** : l'emplacement fait **3 m de large × 2 m de profondeur**, partout.
- **Jardin des Saveurs seulement** : une **bande de préparation de 1 × 3 m** s'ajoute à l'arrière, comprise et sans surcoût. L'emprise réelle y est donc de 3 × 3 m, mais l'emplacement est vendu 3 × 2 m, comme tous les autres (rectification de Morgan du 10/12/2026 ; l'ancienne bande arrière pour tous n'existe plus).
- **Prix unique** : 99 € HT (valeur dans `parametres.prix_ticket_ht`, modifiable), pour le Jardin des Saveurs et la Boutique Flore. TVA 20 %.
- **Pas de food truck en 2027** (décision de Morgan du 10/12/2026) : l'espace n'est plus proposé. La valeur `foodtruck` reste admise en base pour pouvoir revenir en arrière ; dans l'espace exposant, tout est derrière la constante `FOODTRUCK_2027 = false` de `assets/app.js` (espace, questions `ft_*`, textes, règles de cuisine).
- **Dégustation** : autorisée dans tous les espaces, Boutique comprise, aux mêmes conditions (décision du 10/12/2026) : une pince pour servir, les produits à goûter sous cloche ou support fermé, le frais en vitrine réfrigérée. L'exposant qui la propose coche ces trois engagements (questions `degustation_pince`, `degustation_cloche`, `degustation_froid`).
- **Rien d'autre n'est inclus** : ni structure, ni raidisseur, ni enseigne, ni éclairage, ni mobilier, ni électricité. Le panneau au nom de l'exposant fourni par FLORE dépend de `parametres.panneau_inclus` (vrai par défaut).
- **Options** au choix de l'exposant (catalogue, section 6), avec un prix HT fixé par FLORE.
- **Facturation en deux fois (dans Pennylane)** :
  - facture 1 en janvier 2027 : le ticket. Payée, elle confirme la place ;
  - facture 2 après la date de verrouillage : les options figées.
- **Trois dates (décision de Morgan du 10/12/2026, réglables dans `parametres`)** : paiement de l'emplacement (99 € HT, sur devis, par virement) **à partir du 1er janvier 2027**, c'est ce paiement qui confirme la place ; **options et stand définitif figés le 15 mars 2027**, facture d'options juste après ; **fiche modifiable par l'exposant jusqu'au 31 mars 2027 inclus**, ensuite lecture seule pour lui, **sauf les demandes** (FLORE et le comité en écriture modifient toujours). Pas d'envoi ni de validation du dossier : il se remplit au fur et à mesure.
- **Espaces** : `jardin` (Jardin des Saveurs, hall A, on mange sur place, entièrement sans gluten et sans lactose), `boutique` (Boutique Flore, hall B, vente à emporter, tout sans gluten ; un produit avec lactose n'est vendu qu'emballé), `cocon` (espace bien-être, interventions). `foodtruck` reste en base, sans usage en 2027.
- **Remboursement** (texte des CGV, aucune logique dans l'outil) : faute de l'exposant (fausse déclaration, pièces non fournies, manquement le jour J), aucun remboursement. Refus par FLORE sans faute de l'exposant : ticket remboursé, hors options déjà engagées.

---

## 4. L'accès : de vrais comptes, connexion par code e-mail

### Principe
- Pas de mot de passe. L'exposant saisit son adresse e-mail, reçoit un **code à 6 chiffres**, le saisit, et il est connecté (Supabase Auth, `signInWithOtp` puis `verifyOtp` avec `type: 'email'`).
- La session reste ouverte sur son appareil (rafraîchissement automatique de supabase-js). Bouton « Se déconnecter ».
- **Seules les adresses connues peuvent se connecter** : celles listées dans `exposants.emails_acces` ou dans `admins`. Une adresse inconnue reçoit le message neutre « Cette adresse n'est pas reconnue. Écrivez-nous à contact@flore-festival.fr. » sans en dire plus.
  - Mise en place : Auth Hook **« Before User Created »** (fonction Postgres) qui refuse toute adresse absente de ces deux listes. La création du compte se fait alors à la première connexion, sans action de l'administration.
  - Le lien entre le compte et l'exposant se fait par l'e-mail du jeton de connexion (`auth.jwt() ->> 'email'`, comparé en minuscules à `emails_acces`).
- Un exposant peut avoir **jusqu'à 3 adresses d'accès** (par exemple le gérant et un associé).

### Les e-mails de connexion (SMTP Infomaniak)
- Supabase envoie le code via le **SMTP personnalisé** de la boîte `contact@flore-festival.fr` chez Infomaniak : hôte `mail.infomaniak.com`, port 465 (SSL), expéditeur « FLORE Festival ».
- **Le mot de passe SMTP est saisi par Morgan lui-même** dans le tableau de bord Supabase (Authentication, SMTP Settings). Il n'apparaît jamais dans le dépôt, dans le code ni dans une conversation.
- Modèle d'e-mail « Magic Link » à remplacer par un e-mail de **code** (variable `{{ .Token }}`), en français, sans emoji ni tiret long :
  - Objet : « Votre code de connexion FLORE »
  - Texte : « Bonjour, voici votre code pour accéder à votre espace exposant FLORE : {{ .Token }}. Il est valable 15 minutes. Si vous n'avez rien demandé, ignorez ce message. L'équipe FLORE »
- Durée de validité du code : 15 minutes. Relever la limite d'envoi d'e-mails par heure dans Supabase (au moins 100).
- Vérifier avec Morgan que le domaine flore-festival.fr a bien ses enregistrements SPF et DKIM chez Infomaniak (sinon les codes partent en indésirables).
- **Aucun autre e-mail automatique** dans cette version : seulement le code de connexion.

### Administration
- Même connexion par code, réservée aux adresses de la table `admins` (Morgan et le comité).
- Rôles : `admin` (tout) et `comite` (voit tout, modifie seulement les exposants qui lui sont attribués, répond aux demandes).

---

## 5. La sécurité (impératif)

- **Le dépôt est public.** Ne jamais y mettre : la clé `service_role`, un mot de passe (dont celui du SMTP), ni aucune donnée d'exposant, même un exemple réel. Seules l'URL du projet et la clé **anon** (publishable) de Supabase peuvent être dans le code client.
- **RLS activé sur toutes les tables.** Le rôle `anon` n'a **aucun** accès aux tables.
- **Les exposants n'écrivent jamais directement dans les tables.** Tout passe par des fonctions Postgres `SECURITY DEFINER`, appelées par le rôle `authenticated`, qui retrouvent l'exposant à partir de l'e-mail du compte connecté, vérifient la date de verrouillage et ne touchent **que** ses lignes :
  - `espace_lire()` : renvoie toute la fiche de l'exposant connecté en JSON (stand, options avec prix, produits, documents, logistique, demandes, paramètres utiles) ;
  - `espace_enregistrer(p_section text, p_donnees jsonb)` : met à jour une section, refusé après verrouillage, n'accepte que les champs autorisés pour l'exposant (jamais `etape`, `facture_*`, `couleur_conformite`, `membre_comite`, `note_interne`, `numero_emplacement`) ;
  - `espace_demande(p_texte text)` : ajoute une demande, toujours autorisé.
- Fixer `search_path` dans chaque fonction `SECURITY DEFINER`. Limiter la taille des textes (5 000 caractères maximum).
- **Administration** : politiques RLS pour `authenticated` dont l'e-mail est dans `admins`. Un membre `comite` ne modifie que les exposants où `membre_comite` = son e-mail.
- **Fichiers** : bucket Storage **privé** `exposants`, chemin `<exposant_id>/<type>/<fichier>`. Politiques Storage : l'exposant connecté lit et envoie seulement dans son dossier (et n'envoie plus après verrouillage) ; les admins lisent tout. Affichage par URL signée de courte durée.
- Limites du bucket : 10 Mo par fichier, types autorisés `application/pdf`, `image/jpeg`, `image/png`, `image/heic`, `image/heif`.

---

## 6. Les données (Supabase)

Projet Supabase sur l'**offre Pro**, région **Europe (Paris, eu-west-3)**. Noms en français, sans accents, en minuscules. Tous les enregistrements ont `cree_le` et `maj_le` (timestamptz, `maj_le` mis à jour par trigger).

### `parametres` (une seule ligne)
`date_verrouillage` (timestamptz, défaut 2027-03-15 23:59 Europe/Paris), `prix_ticket_ht` (numeric, 99), `tva` (numeric, 0.20), `panneau_inclus` (bool, true), `texte_infos_pratiques` (text), `cgv_url` (text).

### `admins`
`email` (pk, minuscules), `nom`, `role` (`admin` | `comite`).

### `exposants`
- `id` (uuid), `slug` (text, unique, même identifiant que le tableau de bord de Claude, par exemple `moulin-demo-a1b2c`).
- Accès : `emails_acces` (text[], 1 à 3 adresses en minuscules, index GIN). Une même adresse ne peut appartenir qu'à un seul exposant (contrainte vérifiée par trigger).
- Identité : `nom_affiche`, `raison_sociale`, `statut_juridique`, `siret`, `tva_intra`, `responsable`, `email` (adresse de contact principale), `telephone`, `adresse_facturation`, `ville`.
- Stand : `espace` (`jardin` | `boutique` | `cocon` | null ; `foodtruck` admis en base mais plus proposé en 2027), `numero_emplacement` (text, attribué par FLORE, visible par l'exposant seulement une fois rempli).
- Suivi FLORE : `etape` (`appele` | `devis_envoye` | `signe` | `paye` | `fiche_recue` | `conforme` | `refuse` | `desiste`), `facture_ticket` (`a_faire` | `envoyee` | `payee`), `facture_options` (`a_faire` | `envoyee` | `payee`), `couleur_conformite` (`vert` | `orange` | `rouge` | null, calculée, section 8), `membre_comite` (email), `note_interne` (jamais visible par l'exposant), `derniere_connexion` (timestamptz).
- Communication : `texte_court` (max 300), `texte_long` (max 800), `instagram`, `site`, `facebook`.
- Logistique : `equipe` (jsonb, liste de 2 à 4 `{prenom, nom}`), `vehicules` (jsonb, liste de 1 ou 2 `{type, plaque}`), `materiel_apporte` (text), `arrivee` (`vendredi_14_18` | `samedi_7_9`), `heure_arrivee_precise` (text), `tel_jour_j`.
- Produits (niveau stand) : `atelier_partage` (bool, « votre atelier travaille aussi avec du blé ou du gluten »), `analyse_ou_certification` (bool).
- Engagements : `declaration_honneur` (bool), `declaration_le` (timestamptz), `cgv_acceptees` (bool).

### `options_catalogue`
`code` (pk), `libelle`, `categorie` (`electricite` | `eau` | `froid` | `separation` | `mobilier`), `prix_ht` (numeric, **null tant que Morgan ne l'a pas fixé** : l'option est alors masquée côté exposant), `cout_ht` (numeric, interne, jamais montré à l'exposant), `unite` (`forfait` | `jour` | `piece`), `quantite_max`, `actif` (bool), `ordre`.

Contenu initial (coûts Ainterexpo en cours de confirmation, prix exposant à fixer par Morgan, donc `prix_ht` null au départ) :

| code | libellé | catégorie | coût HT | unité |
|---|---|---|---|---|
| elec_1kw | Électricité 1 kW (bloc partagé) | electricite | 40 | forfait |
| elec_4kw | Électricité 4 kW | electricite | 162 | forfait |
| elec_8_15kw | Électricité de 8 à 15 kW | electricite | 223 | forfait |
| eau_froide | Point d'eau froide (évier et raccordement) | eau | 140 | forfait |
| eau_chaude | Point d'eau chaude et froide (évier, cumulus, raccordement) | eau | 217 | forfait |
| froid_vitrine | Vitrine ou armoire réfrigérée | froid | 108 | jour |
| paravent | Paravent autoportant | separation | null | piece |
| table | Table 1,80 × 0,80 m | mobilier | 10 | piece |
| chaise | Chaise | mobilier | 2 | piece |
| mange_debout | Mange-debout | mobilier | 37 | piece |
| tabouret | Tabouret haut | mobilier | 28 | piece |
| comptoir | Comptoir 1 m | mobilier | 85 | piece |

Ce contenu initial n'est pas une donnée d'exposant : il peut être dans une migration (`seed`).

### `exposant_options`
`exposant_id`, `option_code`, `quantite` (int ≥ 1), `prix_ht_fige` (rempli au verrouillage), clé unique (`exposant_id`, `option_code`).

### `produits`
`id`, `exposant_id`, `nom`, `sans_gluten` (bool), `sans_lactose` (bool), `vegan` (bool), `source` (`certifie_afdiag` | `emballe_mention` | `fait_maison`), `allergenes` (text[], parmi les 14 : gluten, crustaces, oeufs, poissons, arachides, soja, lait, fruits_a_coque, celeri, moutarde, sesame, sulfites, lupin, mollusques), `frais` (bool, à conserver au froid), `ordre`.

### `documents`
`id`, `exposant_id`, `type` (`assurance` | `kbis` | `logo` | `photo` | `etiquette` | `presentoir` | `hygiene` | `certification` | `autre`), `chemin` (Storage), `nom_original`, `taille`, `format`, `etat` (`recu` | `valide` | `a_refaire`), `commentaire_flore`, `valide_jusqu_au` (date, pour l'assurance).

### `demandes`
`id`, `exposant_id`, `texte`, `statut` (`recue` | `en_cours` | `repondue`), `reponse`, `repondu_par`, `repondu_le`.

### `journal`
`id`, `exposant_id`, `qui` (`exposant` | email admin | `claude`), `action`, `section`, `details` (jsonb), `le`. Chaque enregistrement (exposant, admin ou Claude) y écrit une ligne : Claude s'en sert pour savoir ce qui a changé depuis son dernier passage.

### Vue `vue_suivi`
Une ligne par exposant : slug, nom, espace, étape, couleur, factures, nombre d'options, documents reçus ou validés, demandes ouvertes, dernière connexion, dernière modification. Lecture admin seulement.

---

## 7. Les écrans exposant (`https://exposants.flore-festival.fr`)

Français, vouvoiement, ton chaleureux et simple. **Aucun emoji, aucun tiret long ou moyen** dans les textes. Montants en HT, TTC indiqué à côté. Pensé d'abord pour le téléphone. `<meta name="robots" content="noindex">` sur toutes les pages.

0. **Connexion** : « Votre espace exposant FLORE ». Champ e-mail, bouton « Recevoir mon code », puis champ code à 6 chiffres. Lien « Je n'ai pas reçu le code » (renvoi après 60 secondes, et rappel de regarder les indésirables).
1. **Accueil** : « Bonjour <prénom>, voici votre espace FLORE ». Barre de progression : réservation, communication, produits, documents, logistique. En haut, ce qui reste à faire avec la date limite (« Il vous reste 2 éléments avant le 15 mars »).
2. **Mon stand** : son espace et le format, avec un schéma coté vu de dessus : 3 m de large × 2 m de profondeur ; au Jardin des Saveurs, plus la bande de préparation de 1 × 3 m à l'arrière (emprise 3 × 3 m, vendu 3 × 2 m). Ce qui est fourni et ce qui ne l'est pas. Les options du catalogue en petite boutique (cartes avec quantité) et un panier toujours visible : emplacement, options, total estimé HT et TTC ; une option sans prix affiche « Prix à confirmer » et sort du total. L'état des factures. Message : « Les options sont facturées après le 15 mars. Vous pouvez les modifier jusque-là. »
3. **Ma communication** : nom affiché (aperçu du panneau en direct, case obligatoire « J'ai vérifié l'orthographe exacte de mon nom affiché »), un seul texte de présentation (800 caractères, compteur ; la version courte `texte_court` en est tirée automatiquement), Instagram, site. Envoi du logo et de **4 photos au maximum**. Aperçu de la carte telle qu'elle apparaîtra sur le site.
4. **Mes produits** : liste de produits (ajouter, modifier, supprimer), et pour chacun les cases sans gluten, sans lactose, vegan, la provenance, les allergènes (14 cases), « à conserver au froid ». Question unique pour le stand : atelier partagé. Envoi des photos d'étiquettes et d'une photo de présentoir. Case de **déclaration sur l'honneur** (texte section 9), obligatoire pour passer l'étape. Quand la charte alimentaire est à signer dans Mes engagements, la signature la remplace (plus de case en double).
   - Alerte bloquante : un produit annoncé sans gluten avec un atelier partagé, sans analyse ni certification, n'est pas accepté (charte alimentaire, article 4). Le dire comme la charte : sans analyse (20 mg/kg au plus) ni certification, le produit ne se vend pas à FLORE.
   - Alerte : au Jardin des Saveurs, chaque produit doit être sans gluten **et** sans lactose.
5. **Mes documents** : assurance responsabilité civile valable le 17 avril 2027, Kbis de moins de 6 mois, et selon les cas une attestation d'hygiène (Jardin des Saveurs, dégustation ou fait maison) ou une certification. Jamais de pièce d'identité. Au téléphone, un bouton « Prendre en photo » s'ajoute à « Choisir un fichier ». État de chaque pièce : reçue, validée, à refaire (avec le commentaire FLORE).
6. **Ma logistique** : équipe (2 à 4 personnes, pour les badges), véhicule et plaque, matériel apporté, créneau d'arrivée (vendredi 16 avril 14h-18h ou samedi 17 avril 7h-9h), téléphone joignable le jour J.
7. **Mes demandes** : bouton « Poser une question ou faire une demande », liste avec statut et réponse. Toujours ouvert, même après le verrouillage.
8. **Infos pratiques** : règles (section 9), horaires, CGV (lien), contact par e-mail. **Aucun numéro de téléphone de FLORE affiché.**

Après le 15 mars : la page Mon stand (options et questions du stand) passe en lecture seule. Après le 31 mars : bandeau « Votre fiche est figée depuis le 31 mars : pour toute modification, écrivez-nous ». Tous les champs passent en lecture seule.

**Envoi de fichiers** :
- Formats acceptés : PDF, JPG, PNG, HEIC (photos d'iPhone). 10 Mo maximum par fichier.
- Les images sont **réduites dans le navigateur avant l'envoi** (2 000 px maximum sur le plus grand côté, JPEG qualité 0,8). Les HEIC sont convertis en JPEG dans le navigateur (bibliothèque `heic2any` par CDN, version exacte) ; si la conversion échoue, le fichier part tel quel s'il fait moins de 10 Mo.
- Les PDF ne sont pas modifiés. Au-delà de 10 Mo : message « Ce fichier dépasse 10 Mo. Envoyez une version plus légère ou une photo de chaque page. »
- Afficher la progression et un message clair en cas d'erreur.

**Enregistrement** : bouton « Enregistrer » par section, avec un message de confirmation. Ne rien perdre si l'exposant quitte la page en cours de saisie (brouillon local dans le navigateur, effacé après enregistrement).

---

## 8. La conformité : calcul de la couleur

Calculée à chaque enregistrement (fonction ou trigger), stockée dans `exposants.couleur_conformite` :
- **rouge** : espace `jardin` (cuisine sur place ; `foodtruck` aussi en base, sans usage en 2027) ;
- sinon **orange** : au moins un produit `fait_maison`, ou `atelier_partage` = vrai, ou au moins un produit `frais` ;
- sinon **vert** : produits certifiés ou emballés avec la mention, rien au frais, atelier non partagé ;
- null tant qu'aucun produit n'est déclaré.

Usage pour le comité : vert = vérification rapide (étiquettes) ; orange = étiquettes des ingrédients à risque, chaîne du froid ; rouge = échange approfondi, hygiène, poste de cuisine.

---

## 9. Les textes à afficher

**Déclaration sur l'honneur** (case à cocher) :
« Je certifie l'exactitude de mes déclarations (sans gluten, sans lactose, allergènes, conservation au froid). Je m'engage à respecter les règles de vente de FLORE et je reste responsable de mes produits, couverts par mon assurance. Je sais qu'une fausse déclaration ou un manquement grave entraîne le retrait des produits concernés ou l'exclusion, sans remboursement. »

**Règles de vente (Infos pratiques)** :
1. Ce qui est annoncé sans gluten l'est vraiment : jamais de mention « peut contenir des traces de gluten ».
2. Un produit présenté déballé (sous cloche ou vitrine fermée, servi à la pince) est sans gluten et sans lactose. Sinon, il reste emballé.
3. Chaque produit affiche ses mentions (sans gluten, sans lactose) et ses allergènes.
4. Au Jardin des Saveurs, tout est sans gluten et sans lactose, avec un plan de travail et une friteuse dédiés.
5. Produits frais : votre propre froid (ou l'option vitrine), thermomètre visible, 4 °C maximum.
6. Une pince par produit, mains lavées ou gel avant de servir.
7. Contrôle le jour J entre 9h et 11h : un produit non déclaré ne se vend pas. Une erreur se corrige, une tromperie entraîne l'exclusion.
8. Présentation : nappe unie blanche ou naturelle jusqu'au sol, aucun carton visible, un seul kakémono ou une seule bâche (classés M1, 2,5 m de haut au maximum).
9. Pas de vente de boissons sur les stands (réservée à la buvette de l'association).
10. Présence de 11h à 22h, sans démontage avant la fermeture.

Ne jamais écrire que tout le festival est « 100 % sans gluten et sans lactose » : seul le Jardin des Saveurs l'est (avec les bars). On écrit « sans lactose », jamais « sans lait ». On parle de « demande d'inscription », jamais de « candidature ».

---

## 10. L'administration (`/admin/`)

> Depuis le 10/12/2026, l'administration des exposants vit dans le Dashboard FLORE (https://admin.flore-festival.fr/#/exposants) : `/admin/` n'est plus qu'une page de renvoi. Ce qui suit décrit l'ancienne administration, gardée pour mémoire. Plus d'envoi ni de validation du dossier : la place est confirmée par le paiement de l'emplacement.

Priorité plus basse que l'espace exposant : la gestion courante se fait surtout depuis claude.ai. L'administration sert à Morgan et au comité pour consulter et agir vite.

- **Liste** des exposants : nom, espace, étape, couleur, factures, membre du comité, dernière connexion, dernière modification. Filtres par couleur, étape, espace et membre. Recherche.
- **Fiche détaillée** : tout ce que l'exposant a rempli, ses documents (aperçu par URL signée), et les actions :
  - changer l'étape, l'état des factures, la couleur (forçable), le membre du comité, le numéro d'emplacement ;
  - modifier les adresses d'accès ;
  - valider un document ou le marquer « à refaire », avec un commentaire ;
  - répondre aux demandes ;
  - note interne.
  - Toute confirmation se fait dans la page (pas de `confirm()` du navigateur).
- **Créer un exposant** : nom, adresses d'accès, téléphone, espace, slug (proposé à partir du nom). Aucun e-mail n'est envoyé : Morgan prévient l'exposant lui-même (« connectez-vous sur exposants.flore-festival.fr avec cette adresse »).
- **Catalogue des options** : modifier libellés, prix HT, actif ou non.
- **Paramètres** : date de verrouillage, textes, lien des CGV.
- **Exports CSV** :
  - options commandées (commande groupée à Ainterexpo et facture 2 dans Pennylane) : exposant, option, quantité, prix HT ;
  - badges : exposant, prénom, nom ;
  - parking : exposant, véhicule, plaque, créneau d'arrivée ;
  - liste complète.
- **Demandes** : boîte commune des demandes non répondues, tous exposants confondus.

---

## 11. Le style et la mise en ligne

**Style**
- Reprendre la charte du site principal si elle est définie. Sinon : fond crème `#FAF8F3`, cartes blanches, texte bleu nuit `#163657`, accent vert anis `#D9ED4D`, titres en Poppins, texte en Inter.
- Fond clair et sobre, même si l'appareil est en mode sombre.
- Gros boutons, lisible sur téléphone, accessible (contrastes, libellés, navigation au clavier).

**Mise en ligne**
- **GitHub Pages** sur ce dépôt séparé, domaine personnalisé `exposants.flore-festival.fr` (fichier `CNAME` dans le dépôt, HTTPS forcé).
- Chez Infomaniak (DNS de flore-festival.fr) : un enregistrement `CNAME` `exposants` vers `<compte-github>.github.io`. Morgan l'ajoute ; donne-lui la valeur exacte.
- Dans Supabase (Authentication, URL Configuration) : Site URL `https://exposants.flore-festival.fr`.
- Navigation : pages HTML séparées ou routes par `#` (GitHub Pages ne gère pas les routes côté serveur).

---

## 12. Les étapes de construction

1. **Base Supabase** : tables, triggers `maj_le`, RLS, fonctions `espace_*`, Auth Hook « Before User Created », bucket privé et ses politiques, catalogue initial des options. Migrations versionnées dans `supabase/migrations/`, **sans aucune donnée d'exposant**.
2. **Connexion par code** : écran de connexion, modèle d'e-mail, réglages SMTP (Morgan saisit le mot de passe), test avec l'adresse de Morgan.
3. **Espace exposant** : lecture de la fiche, puis chaque section l'une après l'autre.
4. **Fichiers** : envoi avec réduction des images et conversion HEIC, affichage par URL signée.
5. **Verrouillage** et alertes de conformité.
6. **Administration** minimale, exports et boîte des demandes.
7. **Mise en ligne** sur exposants.flore-festival.fr.
8. **Tests** (section 13) avec un exposant fictif « Test FLORE », supprimé avant l'ouverture.

---

## 13. Les tests obligatoires avant l'ouverture

- Une adresse absente de `emails_acces` et de `admins` ne peut pas créer de compte ni recevoir de code exploitable.
- L'exposant A ne peut lire ni modifier aucune donnée de l'exposant B, ni ses fichiers (essayer directement avec la clé anon et un compte A sur l'API REST et Storage : tout doit être refusé).
- L'exposant ne peut pas modifier `etape`, `facture_*`, `couleur_conformite`, `membre_comite`, `note_interne`, `numero_emplacement`.
- Après la date de verrouillage (la mettre dans le passé pour tester) : toute modification et tout envoi de fichier sont refusés côté serveur ; les demandes passent toujours.
- Fichier de 15 Mo ou au format .exe : refusé. Photo de téléphone de 5 Mo (JPG et HEIC) : envoyée et réduite à moins de 1 Mo. PDF scanné de 8 Mo : accepté.
- Un membre `comite` ne peut pas modifier un exposant qui ne lui est pas attribué.
- Le code de connexion arrive bien depuis contact@flore-festival.fr, hors indésirables (Gmail, Outlook, Orange).
- Le dépôt ne contient aucune clé `service_role`, aucun mot de passe et aucune donnée d'exposant (`git grep` avant chaque commit).
- Affichage correct sur téléphone (400 px de large) et sur ordinateur.

---

## 14. Le RGPD

- Mention en bas de l'espace : données traitées par MG Entertainment pour l'organisation de FLORE, droit d'accès, de rectification et de suppression à contact@flore-festival.fr.
- Après le festival : suppression des assurances, Kbis, étiquettes et photos de présentoir **3 mois après** (fonction de purge que Morgan lance). Conserver seulement la communication et les infos de facturation.

---

## 15. Ce qu'il ne faut jamais faire

- Mettre une clé secrète, un mot de passe ou une donnée d'exposant dans le dépôt.
- Toucher au dépôt ou au site principal flore-festival.fr.
- Donner au rôle `anon` un accès aux tables, ou laisser un exposant écrire directement dans une table.
- Envoyer d'autres e-mails automatiques que le code de connexion.
- Afficher un numéro de téléphone de FLORE ou proposer un appel.
- Ajouter un paiement en ligne ou une facturation (c'est Pennylane).
- Ajouter des formats de stand, des niveaux de prix ou des structures (raidisseurs, enseignes, lumière) : l'offre est volontairement unique.
- Changer les noms des tables et des champs sans prévenir Morgan (Claude les lit depuis claude.ai).

---

## 16. Annonce pour tous et message personnel (ajout du 9 décembre 2026)

### Annonce pour tous les exposants
- Table `parametres` : `annonce` (text, 500 caractères maximum, vide = rien n'est affiché) et `annonce_le` (timestamptz, remplie automatiquement).
- Espace exposant : si l'annonce n'est pas vide, bandeau tout en haut « Information FLORE » avec sa date.
- Admin, page Paramètres : champ annonce avec aperçu et bouton « Effacer l'annonce ».

### Message personnel à un exposant
- Table `exposants` : `message_flore` (text, 1 000 caractères maximum, vide = rien n'est affiché), `message_flore_le` (timestamptz), `message_flore_par` (e-mail de l'admin ou « claude »), remplis automatiquement.
- Espace exposant : si le message n'est pas vide, encadré « Message de l'équipe FLORE » avec sa date, sous l'annonce, en haut de l'accueil. Bouton « Répondre » qui ouvre une nouvelle demande.
- Admin, fiche exposant : écrire, modifier ou effacer ce message.

### Règles
- L'annonce et le message restent visibles après le verrouillage du 15 mars.
- L'exposant ne peut jamais les modifier : `espace_enregistrer` refuse `annonce` et `message_flore*`.
- `espace_lire` renvoie l'annonce et le message de l'exposant connecté uniquement (sans `message_flore_par`).
- Chaque modification écrit une ligne dans `journal`.
- Tests : le message de A n'apparaît jamais chez B ; l'annonce apparaît chez tous ; un exposant ne peut pas modifier son message.

---

## 17. Administration : tableau de bord de contrôle (ajout du 10 décembre 2026)

Reprend le fonctionnement de l'ancien artefact « FLORE Exposants » de Morgan, branché sur Supabase.

### Données (migration `20261210002725_structures_relances`)
- La table `exposants` accueille toutes les **structures** : simples contacts et exposants.
  - `type_contact` : `exposant` (par défaut) | `partenaire` | `association` | `intervenant` | `presse` | `prestataire` | `autre`.
  - `etape` : ajout de `prospect` (nouvelle valeur par défaut), avant `appele`.
  - `acces_ouvert` (bool, **faux par défaut**, décision de Morgan) : l'accès s'ouvre fiche par fiche. Accès fermé : pas de création de compte, pas de fiche, pas de fichiers. Ouvrir l'accès exige au moins une adresse dans `emails_acces` (0 à 3 adresses). Créer un exposant prêt à se connecter = insert avec `emails_acces` **et** `acces_ouvert = true`.
  - `categorie_offre` (onglet Offre) et `activite` (une phrase).
- `relances` : `exposant_id`, `motif` (`sans_nouvelles` | `pieces_manquantes` | `ticket_non_paye` | `invitation` | `autre`), `objet`, `groupee`, `par` (rempli automatiquement : e-mail de l'admin ou `claude`), `le`. Lecture et ajout par l'équipe (admin et comité), suppression par un admin.
- `parametres` : `capacite_jardin`, `capacite_boutique`, `capacite_foodtruck` (sans usage en 2027), `capacite_cocon` (vide : à définir).
- `vue_suivi` : colonnes ajoutées `acces_ouvert`, `email`, `telephone`, `categorie_offre`, `derniere_relance`, `nb_relances`, `type_contact`.

### Accueil : une grille
- Une case par structure, le nom en gros, un bandeau de couleur selon l'espace (vert Jardin, rose Boutique, orange food truck, violet Cocon, gris non défini) et un point d'état :
  vert = tout est complet ou validé ; orange = en cours, il manque des éléments ; rouge = bloqué ou sans nouvelles depuis plus de 10 jours ; gris = simple prospect (les refusés et désistés sont aussi en gris, masqués par défaut).
- En haut : compteurs (prospects, en contact, fiches ouvertes, tickets payés, complets) et capacité par espace (places prises / places totales).
- Filtres : espace, point d'état, étape, type de contact, accès ouvert ou fermé, membre du comité. Recherche par nom, e-mail ou téléphone.

### Fiche (panneau latéral au clic sur une case)
- Tout en haut, figés : téléphone et e-mail, chacun avec un bouton Copier.
- Juste dessous : « Ce qui manque » (ticket non payé, communication, produits, déclaration sur l'honneur, assurance, Kbis, logistique, options) et le bouton « Relancer » : il ouvre un mail prêt (lien mailto, objet et texte selon ce qui manque, vouvoiement, sans emoji ni tiret long, jamais de numéro de téléphone de FLORE) et enregistre la relance avec sa date.
- Ensuite : étape, accès ouvert ou fermé, factures, couleur de conformité, membre du comité, message personnel, note interne ; produits avec gluten, lactose et allergènes ; documents avec aperçu et boutons Valider ou À refaire ; demandes avec réponse ; historique (journal et relances).

### Onglets
- Relances : structures à relancer, regroupées (sans nouvelles, pièces manquantes, ticket non payé), avec relance groupée (adresses à copier en Cci et texte commun).
- Argent : tickets (nombre × prix, payés ou non), options commandées (prix de vente, coût Ainterexpo, marge), total HT et TTC, état des factures Pennylane, export pour Pennylane.
- Contacts : la liste complète en tableau (nom, structure, e-mail, téléphone, étape, dernière relance), avec copie des adresses par étape.
- Offre : ce que le festival propose, par espace et par catégorie de produits, pour repérer les doublons et les manques.
- Demandes : boîte commune des demandes non répondues.
- Exports : options (Ainterexpo et Pennylane), badges, parking, liste complète.

### Style
Fond crème `#FAF8F3`, cartes blanches, texte bleu nuit `#163657`, accent vert anis `#D9ED4D`, thème clair uniquement, très visuel, lisible sur téléphone. Police : Telegraf, celle du site.

---

## 18. Table contenus : les textes de FLORE, modifiables sans toucher au code (ajout du 10 décembre 2026)

- `contenus` : `cle` (unique, par exemple `cgv`, `guide_exposant`, `regles_vente`, `faq`, `infos_pratiques`), `titre`, `texte` (markdown), `statut` (`reference` | `brouillon` | `publie`), `version` (augmente à chaque changement de texte ou de titre), `visible_exposant` (faux par défaut), `cree_le`, `maj_le`.
- Les textes de la v1 (guide CGV 2027, référentiel des règles, FAQ, textes du dossier d'inscription v1) sont importés par Claude dans claude.ai avec le statut `reference` : jamais affichés aux exposants, seulement consultables dans l'admin comme bibliothèque où piocher.
- RLS : lecture et écriture par `est_admin()` uniquement.
- `espace_lire()` renvoie seulement les contenus où `statut = 'publie'` et `visible_exposant = vrai`.
- Admin : onglet « Textes » avec deux sections, « Références v1 » (lecture, avec bouton « Créer un brouillon à partir de ce texte ») et « Nos textes » (brouillons et publiés, éditeur simple avec aperçu, bouton Publier). Chaque modification est tracée dans le journal. La clé étant unique, un brouillon tiré d'une référence reçoit sa propre clé (proposée automatiquement, par exemple `cgv` pour `cgv_v1`).
- Espace exposant : la page Infos pratiques affiche les contenus publiés et visibles.

---

## 19. Vue exposant, barres latérales, connexion de 30 jours et compression (ajout du 10 décembre 2026)

- **Vue exposant pour l'équipe.** Dans l'administration, un clic sur une structure ouvre sa page avec deux vues :
  - « Vue exposant » : son espace exactement comme il le voit (mêmes pages, mêmes intitulés, sa barre latérale), en lecture seule, pour le guider au téléphone. Données lues par `admin_espace_lire(p_exposant_id)` (équipe seulement), construites par `prive.fiche_json` (schéma interne, jamais exposé par l'API).
  - « Suivi FLORE » : ce qui manque et relance, accès, suivi, coordonnées, message, produits, options, documents (Valider, À refaire, ajout d'une pièce par un admin), demandes, historique.
- **Barre latérale** pour l'exposant comme pour l'équipe : menu vertical à gauche sur ordinateur, menu escamotable sur téléphone.
- **Rester connecté 30 jours sur cet appareil** (case cochée par défaut à la connexion) : la session reste sur l'appareil 30 jours, puis un nouveau code est demandé. Décochée : session effacée à la fermeture du navigateur. Pas de règle par adresse IP (elle change en 4G et se partage sur un même réseau).
- **Compression dans le navigateur avant tout envoi** (exposant ou admin), cible : moins de 1 Mo par fichier.
  - Images : 2 000 px maximum sur le plus grand côté, JPEG à qualité abaissée par paliers jusqu'à passer sous 1 Mo (puis dimensions réduites si besoin) ; PNG seulement pour un logo réellement transparent ; HEIC converti en JPEG.
  - PDF : envoyés tels quels ; au-delà de 1 Mo, l'exposant se voit proposer d'envoyer plutôt une photo de chaque page (compressée comme une image), ou le PDF quand même. Limite dure : 10 Mo.
