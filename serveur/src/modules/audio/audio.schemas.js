import { z } from 'zod';
import { normaliserTelephone, versDateSql } from '../../utils/formats.js';
import { DIRECTIONS } from '../appels/appels.schemas.js';

const texteFacultatif = (max) => z.string().trim().max(max, `${max} caractères maximum`).nullish().transform((v) => v || null);

// Informations saisies dans le Centre de test audio, envoyées avec le fichier
export const schemaImport = z.object({
  recu_le: z
    .string()
    .datetime({ offset: true, message: 'Date et heure invalides' })
    .refine((v) => Date.parse(v) <= Date.now() + 5 * 60 * 1000, 'La date ne peut pas être dans le futur')
    .transform(versDateSql),
  telephone: z
    .string()
    .nullish()
    .refine((v) => !v?.trim() || normaliserTelephone(v) !== null, 'Numéro invalide : 10 chiffres requis')
    .transform((v) => (v?.trim() ? normaliserTelephone(v) : null)),
  nom_appelant: texteFacultatif(120),
  direction: z.enum(DIRECTIONS, { message: 'Choisissez entrant ou sortant' }),
  categorie_id: z.number().int().positive().nullish().transform((v) => v ?? null),
  commentaire: texteFacultatif(2000),
  duree_secondes: z.number().min(0).max(86_400).nullish().transform((v) => (v == null ? null : Math.round(v * 10) / 10)),
  test_autorise: z.literal(true, { errorMap: () => ({ message: 'Confirmez que l’appel est fictif ou autorisé pour le test' }) }),
});
