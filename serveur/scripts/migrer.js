// npm run bd:migrer : met la base à jour SANS effacer les données.
// Faire une sauvegarde avant (voir README, « Mettre la base à jour »).
import mysql from 'mysql2/promise';
import { appliquerMigrations } from './migrations.js';

const connexion = await mysql.createConnection({
  host: process.env.BD_HOTE,
  port: Number(process.env.BD_PORT || 3306),
  user: process.env.BD_UTILISATEUR,
  password: process.env.BD_MOT_DE_PASSE,
  database: process.env.BD_NOM,
  multipleStatements: true,
  charset: 'utf8mb4_unicode_ci',
});
await connexion.query("SET time_zone = '+00:00'");

try {
  console.log(`Base « ${process.env.BD_NOM} » :`);
  const appliquees = await appliquerMigrations(connexion);
  console.log(appliquees.length ? `${appliquees.length} migration(s) appliquée(s).` : 'Déjà à jour, rien à faire.');
} catch (err) {
  console.error(`\nÉchec de la migration : ${err.message}`);
  console.error('MySQL valide chaque changement de structure aussitôt : restaurez la sauvegarde faite avant, corrigez, puis relancez.');
  process.exitCode = 1;
} finally {
  await connexion.end();
}
