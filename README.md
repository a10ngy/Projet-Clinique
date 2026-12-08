# Gestion des appels — Clinique des femmes de l'Outaouais

Application web interne pour centraliser les appels et les messages vocaux, attribuer les suivis, noter les actions et collaborer en temps réel. Frontend React + TypeScript (Vite), backend Node.js + Express, base MySQL, temps réel avec Socket.IO.

> **Données fictives seulement.** Aucun renseignement réel de cliente ne doit être saisi avant que la clinique ait validé la sécurité et la confidentialité de l'application.

Tout le code est en français : variables, fonctions, fichiers, routes (`/api/appels`), tables et colonnes (`appels.nom_appelant`). Les noms sont écrits sans accents pour éviter les problèmes de compatibilité. Les mots imposés par les bibliothèques (`useState`, `express.Router`, etc.) restent en anglais.

## Ce qu'il faut sur l'ordinateur

Node.js 22 ou plus récent (`node -v` pour vérifier), MySQL 8 ou MariaDB (XAMPP convient), VS Code et Git.

## 1. Installer le serveur

Dans le terminal de VS Code :

```bash
cd serveur
npm install
copy .env.exemple .env          # PowerShell : Copy-Item .env.exemple .env   ·   Mac/Linux : cp .env.exemple .env
```

Ouvre `serveur/.env` et remplis deux valeurs. `BD_MOT_DE_PASSE` est le mot de passe MySQL (vide par défaut avec XAMPP). `SECRET_SESSION` doit contenir au moins 32 caractères aléatoires ; cette commande en génère :

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

## 2. Créer la base de développement

MySQL doit être démarré. Ensuite :

```bash
npm run bd:init
```

Le script crée la base `clinique_appels_dev`, ses tables (structure de départ puis toutes les migrations), les statuts, les motifs, les 6 bureaux qui prennent des appels, 6 comptes fictifs et 24 appels fictifs. Il **efface** la base indiquée dans `.env` à chaque exécution, et refuse de tourner si le nom ne finit pas par `_dev` ou `_test`.

### Mettre la base à jour sans l'effacer (migrations)

Depuis la phase 1, la structure évolue par **migrations** : des fichiers numérotés dans `serveur/sql/migrations/`, appliqués une seule fois chacun, dans l'ordre. `npm run bd:init` les applique déjà ; pour une base qui contient des données à garder, on utilise plutôt :

```bash
# 1. Sauvegarde (XAMPP : C:\xampp\mysql\bin\mysqldump.exe)
mysqldump -u root clinique_appels_dev > sauvegarde-avant-migration.sql
# 2. Migration
npm run bd:migrer
```

Une migration appliquée n'est jamais modifiée : pour changer la base, on ajoute un nouveau fichier (`005_…sql`). Au démarrage, le serveur avertit s'il reste des migrations à appliquer. MySQL valide chaque changement de structure aussitôt ; en cas d'échec, restaurer la sauvegarde (`mysql -u root clinique_appels_dev < sauvegarde-avant-migration.sql`).

L'historique des dossiers est protégé par deux déclencheurs MySQL (migration 004) : toute modification ou suppression d'un événement est refusée, même hors de l'application.

## 3. Lancer l'application

Il faut deux terminaux dans VS Code (bouton « + » du panneau Terminal).

```bash
# Terminal 1
cd serveur
npm run dev
```

Ouvre http://127.0.0.1:3001/api/sante dans le navigateur. La réponse attendue est `{"serveur":"ok","baseDeDonnees":"connectée"}`.

```bash
# Terminal 2
cd client
npm install
npm run dev
```

Ouvre http://localhost:5173.

## 4. Comptes fictifs

Le mot de passe de tous les comptes est `Clinique2026!` (modifiable avec `MOT_DE_PASSE_DEMO` dans `.env`).

| Courriel | Rôle |
| --- | --- |
| admin@clinique.test | Direction (administration) |
| reception@clinique.test | Réception / Accueil |
| coordination@clinique.test | Infirmière coordonnatrice |
| equipe@clinique.test | Membre de l'équipe |
| infirmiere@clinique.test | Infirmière d'accueil |
| maxime@clinique.test | Membre de l'équipe |

### Rôles et bureaux (validés par la clinique)

Les **rôles** déterminent les permissions :

| Rôle | Peut faire |
| --- | --- |
| Direction (administration) | Tout : appels, employés, statuts et motifs, journal des accès |
| Réception / Accueil | Modifier, attribuer et archiver tous les appels |
| Infirmière coordonnatrice | Mêmes droits que la réception, pour coordonner les suivis |
| Infirmière d'accueil, Membre de l'équipe | Modifier ses propres suivis et les appels non attribués |

Les **bureaux** qui prennent des appels, chacun avec sa boîte vocale : Directrice, Infirmière coordonnatrice, Réception, Bureau Accueil, Bureau Infirmière Accueil (1) et Bureau Infirmière Accueil (2). Chaque appel laissé dans une boîte vocale indique son bureau ; un appel répondu directement n'en a pas.

## 5. Vérifier chaque étape

**Connexion et rôles.** Un mauvais mot de passe affiche « Courriel ou mot de passe incorrect ». Avec `equipe@clinique.test`, les menus d'administration n'apparaissent pas, et la fiche d'un appel attribué à quelqu'un d'autre ne peut pas être modifiée.

**Appels.** Dans « Appels », essaie la recherche par numéro (`819 555 0102`), les filtres et le tri en cliquant sur les en-têtes. « + Nouvel appel » refuse un numéro de moins de 10 chiffres et une date future.

**Fiche et suivis.** Ouvre un appel, change son statut, ajoute un commentaire et une action de suivi, puis clique sur « Je rappelle ». Chaque changement apparaît dans l'historique avec ton nom.

**Temps réel.** Ouvre l'application dans Chrome avec un compte, et dans une fenêtre de navigation privée avec un autre compte. Une modification faite d'un côté apparaît de l'autre sans rafraîchir.

**Conflits.** Dans les deux fenêtres, ouvre « Modifier » sur le même appel. Enregistre d'un côté, puis de l'autre : le second reçoit « Cet appel vient d'être modifié par… » au lieu d'écraser le travail du premier.

**Administration** (compte admin). Ajoute un employé, désactive-le (sa session est coupée aussitôt), ajoute un statut, puis consulte le journal des accès.

**Archives et historique (phase 1).** Ouvre un appel actif et clique sur « Clôturer » : choisis un statut final et un motif de clôture, coche « Archiver le dossier tout de suite ». Le dossier quitte « Appels actifs » et apparaît dans « Archives », où l'on peut chercher par nom ou numéro et filtrer par motif, intervenante, motif de clôture, boîte vocale, statut et dates (de clôture ou du premier appel). Depuis la fiche archivée, « Rouvrir » le remet en cours sans rien effacer. La section « Historique du dossier » montre, du plus ancien au plus récent, la création, les changements, les notes, les actions de suivi, la clôture, l'archivage et la réouverture. Avec un compte équipe, les archives sont consultables, mais « Rouvrir » n'apparaît pas sur un dossier archivé. Dans Paramètres (compte admin), on gère les motifs de clôture et on peut activer l'inscription des consultations.

## 6. Centre de test audio

Accessible dans le menu « Tests » pour la Direction, la réception et la coordination. On y importe l'enregistrement d'un appel (M4A, MP3, WAV, AAC ou MP4 audio, 25 Mo par défaut) : le serveur vérifie le vrai format du fichier (pas seulement son nom), refuse un fichier déjà importé (empreinte SHA-256), le range sous un nom aléatoire dans `serveur/stockage/audio/` (privé, jamais sur GitHub), crée l'appel, puis lance en arrière-plan la transcription et l'analyse IA. Les statuts s'affichent en direct, et la fiche de l'appel montre le lecteur audio, la transcription et les suggestions de l'IA.

En mode réel, l'IA remplit aussi la fiche à partir de ce qui est dit dans l'appel : nom, numéro, motif et langue. Elle ne remplit que les champs laissés vides à l'import, et seulement avec un nom ou un numéro qui figure vraiment dans la transcription. Chaque valeur porte l'étiquette « IA · à vérifier » et apparaît dans l'historique.

**Après avoir récupéré cette version, relance `npm run bd:init`** : la base gagne la table `enregistrements_audio`, et le téléphone devient facultatif. Cette commande efface la base de développement.

**Modes.** Par défaut, `TRANSCRIPTION_FOURNISSEUR=simule` et `IA_FOURNISSEUR=simule` : aucun service externe n'est appelé, et les résultats sont marqués « Simulé » partout. Pour un vrai test, mets `openai` dans ces deux variables et ta clé dans `OPENAI_CLE_API` (voir `.env.exemple`). L'audio et le texte partent alors chez OpenAI, hors du Québec : **appels fictifs seulement**.

**Depuis l'iPhone.** Enregistre un appel fictif avec l'enregistrement natif d'iOS (les participants sont prévenus automatiquement), puis exporte l'audio depuis Notes vers Fichiers. Pour importer directement depuis le téléphone, lance le client avec `npm run dev -- --host`, puis ouvre sur l'iPhone, branché au même Wi-Fi, l'adresse « Network » affichée par Vite (ex. `http://192.168.1.20:5173`). Sinon, transfère le fichier sur l'ordinateur et glisse-le dans la zone d'import.

**Supprimer une donnée de test** : bouton corbeille (Direction seulement). Supprime l'appel, ses notes, l'audio et la transcription, et l'inscrit dans le journal des accès.

## Tests automatiques

```bash
cd serveur
npm test             # 21 tests : permissions, validation, filtres, historique, formats audio, garde-fous IA (sans MySQL)

cd ../client
npm run verifier     # vérification des types TypeScript
```

## Organisation

```
serveur/
  sql/schema.sql                 structure de départ + données de référence
  sql/migrations/                changements de structure, appliqués dans l'ordre (npm run bd:migrer)
  scripts/migrer.js              met la base à jour sans effacer les données
  scripts/initialiser-bd.js      base de développement avec données fictives
  src/serveur.js                 démarre HTTP + Socket.IO
  src/app.js                     Express : sécurité, sessions, routes
  src/config/                    connexion MySQL, sessions
  src/middlewares/               connexion obligatoire, permissions, validation, erreurs
  src/securite/permissions.js    qui peut faire quoi
  src/modules/                   auth, appels, references, tableau-de-bord, utilisateurs, journal
  src/temps-reel/socket.js       événements Socket.IO
  src/modules/audio/             Centre de test audio : réception, stockage privé, traitement en arrière-plan
  src/integrations/              transcription et IA (simulées ou réelles), future source ComUnik
  test/                          tests automatiques
client/
  src/api/                       appels à l'API et types TypeScript
  src/contexte/                  utilisateur connecté, listes de référence
  src/composants/                menu, tableau des appels, formulaire, fenêtre modale
  src/pages/                     tableau de bord, appels, fiche, Centre de test audio, administration
  src/routeur.tsx                navigation entre les pages (sans dépendance)
  src/temps-reel.ts              connexion Socket.IO
  src/styles/global.css          apparence
```

## Sécurité

Déjà en place : mots de passe hachés (bcrypt), sessions côté serveur dans MySQL avec cookie `httpOnly` et `sameSite`, nouvelle session à chaque connexion, limite de 10 essais de connexion par 15 minutes, permissions vérifiées par le serveur sur chaque route, validation de toutes les données (zod), requêtes SQL préparées, en-têtes de sécurité (helmet), journal des accès, historique de chaque modification, et aucun contenu d'appel dans les journaux du serveur.

À faire avant toute mise en production : HTTPS, `NODE_ENV=production`, sauvegardes chiffrées avec restauration testée, politique de conservation, changement de mot de passe à la première connexion, et validation par la clinique (évaluation des facteurs relatifs à la vie privée, Loi 25).

## Transparence

Ce projet a été généré avec l'aide de Claude (IA), puis doit être relu, testé et compris par l'équipe. Indique-le dans le pourcentage de code écrit par toi que demande le professeur.
