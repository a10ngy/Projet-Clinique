import { erreurHttp } from '../../utils/http.js';
import { messageErreurOpenai } from '../openai-erreurs.js';
import { construireConsignes } from './consignes.js';

// Adaptateur OpenAI (Chat Completions, réponse JSON). Même mise en garde que la transcription :
// données fictives seulement avant l'ÉFVP de la clinique.
export async function analyser(transcription, categories) {
  const cle = process.env.OPENAI_CLE_API;
  if (!cle) throw erreurHttp(500, 'Clé OPENAI_CLE_API manquante dans .env');

  const reponse = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${cle}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: process.env.IA_MODELE || 'gpt-4o-mini',
      temperature: 0,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: construireConsignes(categories) },
        { role: 'user', content: `Transcription de l'appel :\n"""\n${transcription}\n"""` },
      ],
    }),
    signal: AbortSignal.timeout(90_000),
  });
  if (!reponse.ok) throw erreurHttp(502, await messageErreurOpenai(reponse, 'Le service d’analyse IA'));
  const donnees = await reponse.json();
  try {
    return JSON.parse(donnees.choices?.[0]?.message?.content ?? '');
  } catch {
    throw erreurHttp(502, 'L’analyse IA a renvoyé une réponse illisible. Vous pouvez la relancer.');
  }
}
