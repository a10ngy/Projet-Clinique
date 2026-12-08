import { bd } from '../../config/bd.js';
import { analyserTranscription, fournisseurIa } from '../../integrations/ia/index.js';
import { fournisseurTranscription, transcrire } from '../../integrations/transcription/index.js';
import { diffuser } from '../../temps-reel/socket.js';
import { cheminFichier } from './stockage.js';

// Traitement en arrière-plan, un fichier à la fois (file d'attente simple, en mémoire).
// La réponse HTTP de l'import n'attend pas : l'écran suit les statuts grâce à Socket.IO.
let file = Promise.resolve();

export function planifierTraitement(enregistrementId) {
  file = file.then(() => traiter(enregistrementId)).catch(() => {});
}

async function changerStatut(e, statut, champs = {}) {
  await bd.query('UPDATE enregistrements_audio SET ? WHERE id = ?', [{ statut, ...champs }, e.id]);
  diffuser('audio:statut', { id: e.appel_id });
  diffuser('appel:activite', { id: e.appel_id }); // la fiche ouverte se met à jour
}

async function traiter(id) {
  const [[e]] = await bd.query('SELECT id, appel_id, fichier, format, type_mime FROM enregistrements_audio WHERE id = ?', [id]);
  if (!e) return; // supprimé entre-temps

  try {
    await changerStatut(e, 'transcription', { erreur: null });
    const t = await transcrire(cheminFichier(e.fichier), { format: e.format, typeMime: e.type_mime });
    await bd.query('UPDATE appels SET transcription = ? WHERE id = ?', [t.texte, e.appel_id]);

    await changerStatut(e, 'analyse', { fournisseur_transcription: t.fournisseur, transcription_simulee: t.simulee });
    const [categories] = await bd.query('SELECT id, libelle FROM categories WHERE actif = 1 ORDER BY ordre');
    const analyse = await analyserTranscription(t.texte, categories);
    const suggestions = { ...analyse, basee_sur_transcription_simulee: t.simulee };
    await bd.query('UPDATE appels SET resume_ia = ?, langue_detectee = ? WHERE id = ?', [analyse.resume, analyse.langue, e.appel_id]);

    await changerStatut(e, 'termine', { analyse_ia: JSON.stringify(suggestions) });
  } catch (err) {
    // Message court et sans contenu d'appel ; le détail technique reste dans la console du serveur
    console.error(`[audio] enregistrement ${id} : ${err.code ?? err.name} ${err.message}`);
    await changerStatut(e, 'erreur', { erreur: (err.messagePublic ?? 'Le traitement a échoué. Vous pouvez le relancer.').slice(0, 255) }).catch(() => {});
  }
}

// Au démarrage : reprend ce qu'un redémarrage du serveur a interrompu
export async function reprendreTraitements() {
  console.log(`[audio] transcription : ${fournisseurTranscription()} · analyse IA : ${fournisseurIa()}`);
  const [enAttente] = await bd.query(
    "SELECT id FROM enregistrements_audio WHERE statut IN ('recu', 'attente_transcription', 'transcription', 'analyse') ORDER BY id",
  );
  for (const { id } of enAttente) planifierTraitement(id);
}
