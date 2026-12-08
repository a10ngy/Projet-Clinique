import { openAsBlob } from 'node:fs';
import { erreurHttp } from '../../utils/http.js';

// Adaptateur OpenAI (API de transcription). ⚠ Le fichier sort du Québec :
// données fictives seulement tant que la clinique n'a pas fait son ÉFVP (Loi 25).
const LIMITE_OCTETS = 25 * 1024 * 1024; // limite du fournisseur

export async function transcrire(chemin, { format, typeMime }) {
  const cle = process.env.OPENAI_CLE_API;
  if (!cle) throw erreurHttp(500, 'Clé OPENAI_CLE_API manquante dans .env');

  const fichier = await openAsBlob(chemin, { type: typeMime });
  if (fichier.size > LIMITE_OCTETS) throw erreurHttp(413, 'Fichier trop volumineux pour le service de transcription (25 Mo)');

  const formulaire = new FormData();
  formulaire.append('file', fichier, `audio.${format}`);
  formulaire.append('model', process.env.TRANSCRIPTION_MODELE || 'gpt-4o-mini-transcribe');
  formulaire.append('response_format', 'json');
  // Simple indication de contexte : la langue n'est pas imposée (français ou anglais)
  formulaire.append('prompt', 'Appel téléphonique à une clinique, en français ou en anglais.');

  const reponse = await fetch('https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${cle}` },
    body: formulaire,
    signal: AbortSignal.timeout(180_000),
  });
  if (!reponse.ok) {
    const message = reponse.status === 400
      ? 'Le service de transcription a refusé ce fichier (format ou contenu non pris en charge)'
      : `Le service de transcription a répondu ${reponse.status}`;
    throw erreurHttp(502, message);
  }
  const { text } = await reponse.json();
  return { fournisseur: `openai:${process.env.TRANSCRIPTION_MODELE || 'gpt-4o-mini-transcribe'}`, simulee: false, texte: (text ?? '').trim() };
}
