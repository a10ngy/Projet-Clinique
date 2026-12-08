import { createHash, randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, open, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { erreurHttp } from '../../utils/http.js';
import { detecterFormat } from './detecter-format.js';

// Dossier PRIVÉ, hors du frontend et hors de Git (voir .gitignore). Jamais servi directement :
// on n'y accède que par la route protégée GET /api/audio/:id/fichier.
const racineServeur = fileURLToPath(new URL('../../../', import.meta.url));
export const DOSSIER_AUDIO = path.resolve(racineServeur, process.env.DOSSIER_AUDIO || 'stockage/audio');
const DOSSIER_TEMPORAIRE = path.join(DOSSIER_AUDIO, 'temporaire');
export const TAILLE_MAX = Number(process.env.AUDIO_TAILLE_MAX_MO || 25) * 1024 * 1024;

export const cheminFichier = (fichier) => path.join(DOSSIER_AUDIO, path.basename(fichier));

// Reçoit le corps de la requête en flux (sans tout garder en mémoire) :
// compte les octets, calcule l'empreinte SHA-256 et coupe dès que la taille maximale est dépassée.
export async function recevoirFichier(req) {
  if (Number(req.headers['content-length']) > TAILLE_MAX) throw trop();
  await mkdir(DOSSIER_TEMPORAIRE, { recursive: true, mode: 0o700 });
  const temporaire = path.join(DOSSIER_TEMPORAIRE, randomUUID());
  const empreinte = createHash('sha256');
  let taille = 0;

  const compteur = new Transform({
    transform(morceau, _encodage, suite) {
      taille += morceau.length;
      if (taille > TAILLE_MAX) return suite(trop());
      empreinte.update(morceau);
      suite(null, morceau);
    },
  });

  try {
    await pipeline(req, compteur, createWriteStream(temporaire, { mode: 0o600 }));
    if (taille === 0) throw erreurHttp(400, 'Le fichier est vide');
    const detecte = detecterFormat(await lireDebut(temporaire));
    if (!detecte) throw erreurHttp(415, 'Ce fichier n’est pas un audio pris en charge (M4A, MP3, WAV, AAC ou MP4 audio)');
    return { temporaire, taille, empreinte: empreinte.digest('hex'), ...detecte };
  } catch (err) {
    await rm(temporaire, { force: true });
    // Import annulé par le navigateur : la connexion est fermée, il n'y a personne à qui répondre
    throw err.code === 'ERR_STREAM_PREMATURE_CLOSE' || err.code === 'ECONNRESET' ? erreurHttp(400, 'Import annulé') : err;
  }
}

// Déplace le fichier reçu vers son nom définitif, aléatoire (jamais le nom d'origine)
export async function conserverFichier(temporaire, format) {
  const fichier = `${randomUUID()}.${format}`;
  await rename(temporaire, cheminFichier(fichier));
  return fichier;
}

export const supprimerFichier = (fichierOuChemin) =>
  rm(path.isAbsolute(fichierOuChemin) ? fichierOuChemin : cheminFichier(fichierOuChemin), { force: true });

async function lireDebut(chemin) {
  const fichier = await open(chemin, 'r');
  try {
    const { buffer, bytesRead } = await fichier.read(Buffer.alloc(64), 0, 64, 0);
    return buffer.subarray(0, bytesRead);
  } finally {
    await fichier.close();
  }
}

const trop = () => erreurHttp(413, `Fichier trop volumineux (maximum ${TAILLE_MAX / 1024 / 1024} Mo)`);
