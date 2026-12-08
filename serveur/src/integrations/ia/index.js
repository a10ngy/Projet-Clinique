import { z } from 'zod';
import * as openai from './openai.js';
import * as simulee from './simulee.js';

// Interface commune d'analyse IA. Chaque fournisseur exporte :
//   analyser(transcription, categories) -> objet brut (vérifié ci-dessous)
// Choix dans .env : IA_FOURNISSEUR=simule (par défaut) ou openai.
const FOURNISSEURS = { simule: simulee, openai };

export const fournisseurIa = () => process.env.IA_FOURNISSEUR || 'simule';

// Forme attendue. Tout ce qui sort de l'IA est une SUGGESTION, à valider par une employée.
const texte = (max) => z.string().trim().max(max);
export const schemaAnalyse = z.object({
  resume: texte(800),
  langue: z.enum(['fr', 'en', 'es', 'autre', 'inconnue']).catch('inconnue'),
  motif: texte(300),
  categorie_suggeree_id: z.number().int().nullable().catch(null),
  points_a_suivre: z.array(texte(300)).max(8).catch([]),
  actions_suggerees: z.array(texte(300)).max(8).catch([]),
  fiabilite: z.enum(['bonne', 'incertaine']).catch('incertaine'),
  remarque_fiabilite: texte(300).nullable().catch(null),
});

const MINIMUM_CARACTERES = 20;

export async function analyserTranscription(transcription, categories) {
  const nom = fournisseurIa();
  const fournisseur = FOURNISSEURS[nom];
  if (!fournisseur) throw new Error(`IA_FOURNISSEUR inconnu : ${nom}`);

  // Rien à analyser : on le dit, plutôt que de laisser l'IA deviner
  if ((transcription ?? '').trim().length < MINIMUM_CARACTERES) {
    return {
      resume: 'Transcription vide ou trop courte : aucune analyse possible.',
      langue: 'inconnue', motif: 'Non déterminé', categorie_suggeree_id: null,
      points_a_suivre: [], actions_suggerees: ['Écouter l’enregistrement original.'],
      fiabilite: 'incertaine', remarque_fiabilite: 'Transcription vide ou incomplète.',
      simulee: false, fournisseur: 'aucun',
    };
  }

  const brut = await fournisseur.analyser(transcription, categories);
  const resultat = schemaAnalyse.safeParse(brut);
  if (!resultat.success) throw Object.assign(new Error('Réponse IA invalide'), { messagePublic: 'L’analyse IA a renvoyé une réponse illisible. Vous pouvez la relancer.' });

  // Une catégorie inventée (absente de la base) est ignorée
  const analyse = resultat.data;
  if (!categories.some((c) => c.id === analyse.categorie_suggeree_id)) analyse.categorie_suggeree_id = null;
  return { ...analyse, simulee: nom === 'simule', fournisseur: nom };
}
