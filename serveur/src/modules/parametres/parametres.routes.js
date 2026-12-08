import { Router } from 'express';
import { z } from 'zod';
import { bd } from '../../config/bd.js';
import { exigerPermission } from '../../middlewares/authentification.js';
import { valider } from '../../middlewares/valider.js';
import { erreurHttp } from '../../utils/http.js';
import { journaliser } from '../journal/journal.js';
import { diffuser } from '../../temps-reel/socket.js';

// Seules ces clés existent ; chacune a sa règle de validation et sa valeur par défaut.
// Les seuils d'alerte (phase 5) s'ajouteront ici.
export const PARAMETRES = {
  journaliser_consultations: { schema: z.enum(['0', '1']), defaut: '0' },
};

export async function lireParametre(cle) {
  const [[ligne]] = await bd.query('SELECT valeur FROM parametres WHERE cle = ?', [cle]);
  return ligne?.valeur ?? PARAMETRES[cle].defaut;
}

export const routeurParametres = Router();

routeurParametres.get('/', async (req, res) => {
  const [lignes] = await bd.query('SELECT cle, valeur FROM parametres');
  const valeurs = Object.fromEntries(Object.entries(PARAMETRES).map(([cle, p]) => [cle, p.defaut]));
  for (const { cle, valeur } of lignes) if (cle in valeurs) valeurs[cle] = valeur;
  res.json(valeurs);
});

routeurParametres.put('/:cle', exigerPermission('parametres:gerer'), valider(z.object({ valeur: z.string() })), async (req, res) => {
  if (!Object.hasOwn(PARAMETRES, req.params.cle)) throw erreurHttp(404, 'Paramètre inconnu');
  const resultat = PARAMETRES[req.params.cle].schema.safeParse(req.donnees.valeur);
  if (!resultat.success) throw erreurHttp(400, 'Valeur invalide pour ce paramètre');
  await bd.query(
    'INSERT INTO parametres (cle, valeur, modifie_par_id) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE valeur = VALUES(valeur), modifie_par_id = VALUES(modifie_par_id)',
    [req.params.cle, resultat.data, req.utilisateur.id],
  );
  await journaliser(req, req.utilisateur.id, 'parametre_modifie', `${req.params.cle} = ${resultat.data}`);
  diffuser('references:modifiees');
  res.json({ ok: true });
});
