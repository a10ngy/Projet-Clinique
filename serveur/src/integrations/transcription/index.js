import * as openai from './openai.js';
import * as simulee from './simulee.js';

// Interface commune de transcription. Chaque fournisseur exporte :
//   transcrire(cheminFichier, { format, typeMime }) -> { texte, simulee, fournisseur }
// Pour en ajouter un : créer un fichier ici et l'inscrire dans FOURNISSEURS.
// Choix dans .env : TRANSCRIPTION_FOURNISSEUR=simule (par défaut) ou openai.
const FOURNISSEURS = { simule: simulee, openai };

function choisir() {
  const nom = process.env.TRANSCRIPTION_FOURNISSEUR || 'simule';
  const fournisseur = FOURNISSEURS[nom];
  if (!fournisseur) throw new Error(`TRANSCRIPTION_FOURNISSEUR inconnu : ${nom}`);
  return fournisseur;
}

export const fournisseurTranscription = () => process.env.TRANSCRIPTION_FOURNISSEUR || 'simule';
export const transcrire = (chemin, infos) => choisir().transcrire(chemin, infos);
