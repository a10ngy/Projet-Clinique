import { Router } from 'express';
import { exigerPermission } from '../../middlewares/authentification.js';
import { valider } from '../../middlewares/valider.js';
import { erreurHttp, lireId } from '../../utils/http.js';
import { journaliser } from '../journal/journal.js';
import { schemaImport } from './audio.schemas.js';
import { DOSSIER_AUDIO } from './stockage.js';
import * as service from './audio.service.js';

export const routeurAudio = Router();
const id = (req) => lireId(req.params.id);

// Le fichier voyage seul dans le corps (en flux) ; les informations de l'appel arrivent dans
// l'en-tête X-Infos-Appel (JSON encodé), pour être validées AVANT de recevoir le fichier.
function lireInfos(req, res, suivant) {
  try {
    req.body = JSON.parse(decodeURIComponent(req.get('X-Infos-Appel') ?? ''));
  } catch {
    throw erreurHttp(400, 'Informations de l’appel manquantes ou illisibles');
  }
  suivant();
}

routeurAudio.get('/', exigerPermission('audio:importer'), async (req, res) => {
  res.json(await service.listerImports());
});

routeurAudio.post('/', exigerPermission('audio:importer'), lireInfos, valider(schemaImport), async (req, res) => {
  res.status(201).json(await service.importerAudio(req, req.donnees, req.utilisateur));
});

// Écoute : même droit que voir l'appel. sendFile gère les plages (Range) pour avancer dans l'audio.
routeurAudio.get('/:id/fichier', exigerPermission('appels:voir'), async (req, res) => {
  const { fichier, typeMime } = await service.obtenirFichier(id(req));
  res.type(typeMime).set({ 'Cache-Control': 'private, no-store', 'Content-Disposition': 'inline' });
  res.sendFile(fichier, { root: DOSSIER_AUDIO }, (err) => {
    if (err && !res.headersSent) res.status(404).json({ erreur: 'Fichier audio introuvable' });
  });
});

routeurAudio.post('/:id/relancer', exigerPermission('audio:importer'), async (req, res) => {
  await service.relancerTraitement(id(req));
  res.json({ ok: true });
});

routeurAudio.delete('/:id', exigerPermission('audio:supprimer'), async (req, res) => {
  const appelId = await service.supprimerImport(id(req));
  await journaliser(req, req.utilisateur.id, 'audio_test_supprime', `Appel de test n° ${appelId}`);
  res.json({ ok: true });
});
