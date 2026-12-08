// Applique, dans l'ordre, les fichiers de sql/migrations/ qui ne l'ont pas encore été.
// Une migration appliquée n'est jamais relancée : pour changer la base, on ajoute un NOUVEAU fichier.
import { readdir, readFile } from 'node:fs/promises';

const DOSSIER = new URL('../sql/migrations/', import.meta.url);
const NOM_VALIDE = /^\d{3}_[a-z0-9_]+\.sql$/;

export async function listerMigrations() {
  return (await readdir(DOSSIER)).filter((f) => NOM_VALIDE.test(f)).sort();
}

// La connexion doit être ouverte avec multipleStatements: true
export async function appliquerMigrations(connexion, afficher = console.log) {
  await connexion.query(
    `CREATE TABLE IF NOT EXISTS migrations_appliquees (
       nom VARCHAR(100) PRIMARY KEY,
       appliquee_le DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
     )`,
  );
  const [lignes] = await connexion.query('SELECT nom FROM migrations_appliquees');
  const faites = new Set(lignes.map((l) => l.nom));
  const nouvelles = (await listerMigrations()).filter((f) => !faites.has(f));

  for (const fichier of nouvelles) {
    afficher(`  → ${fichier}`);
    await connexion.query(await readFile(new URL(fichier, DOSSIER), 'utf8'));
    await connexion.query('INSERT INTO migrations_appliquees (nom) VALUES (?)', [fichier]);
  }
  return nouvelles;
}

// Migrations présentes dans le code mais pas encore appliquées à la base (vérifié au démarrage)
export async function migrationsEnAttente(requete) {
  const [lignes] = await requete('SELECT nom FROM migrations_appliquees').catch(() => [[]]);
  const faites = new Set(lignes.map((l) => l.nom));
  return (await listerMigrations()).filter((f) => !faites.has(f));
}
