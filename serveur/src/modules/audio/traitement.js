import { bd } from '../../config/bd.js';
import { analyserTranscription, fournisseurIa } from '../../integrations/ia/index.js';
import { fournisseurTranscription, transcrire } from '../../integrations/transcription/index.js';
import { diffuser } from '../../temps-reel/socket.js';
import { calculerChangements } from '../appels/appels.requetes.js';
import { chargerAppel } from '../appels/appels.service.js';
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
    await bd.query('UPDATE appels SET resume_ia = ?, langue_detectee = ? WHERE id = ?', [analyse.resume, analyse.langue, e.appel_id]);
    const champsRemplis = t.simulee || analyse.simulee ? [] : await remplirFiche(e.appel_id, analyse);
    const suggestions = { ...analyse, basee_sur_transcription_simulee: t.simulee, champs_remplis: champsRemplis };

    await changerStatut(e, 'termine', { analyse_ia: JSON.stringify(suggestions) });
  } catch (err) {
    // Message court et sans contenu d'appel ; le détail technique reste dans la console du serveur
    console.error(`[audio] enregistrement ${id} : ${err.code ?? err.name} ${err.message}`);
    await changerStatut(e, 'erreur', { erreur: (err.messagePublic ?? 'Le traitement a échoué. Vous pouvez le relancer.').slice(0, 255) }).catch(() => {});
  }
}

// Remplit la fiche avec ce que l'IA a trouvé, SEULEMENT dans les champs encore vides.
// COALESCE garde toute valeur déjà saisie ; la langue n'est changée que si personne n'a modifié l'appel.
// Chaque changement est inscrit dans l'historique, marqué « IA, à vérifier ».
const CHAMPS_IA = { nom_appelant: 'Nom', telephone: 'Téléphone', categorie: 'Motif', langue: 'Langue' };

async function remplirFiche(appelId, analyse) {
  const avant = await chargerAppel(appelId);
  const langue = ['fr', 'en', 'es'].includes(analyse.langue) ? analyse.langue : null;
  await bd.query(
    `UPDATE appels SET nom_appelant = COALESCE(nom_appelant, ?), telephone = COALESCE(telephone, ?),
       categorie_id = COALESCE(categorie_id, ?), langue = IF(modifie_par_id IS NULL AND ? IS NOT NULL, ?, langue),
       version = version + 1
     WHERE id = ?`,
    [analyse.nom_appelant, analyse.telephone, analyse.categorie_suggeree_id, langue, langue, appelId],
  );
  const apres = await chargerAppel(appelId);
  const changements = calculerChangements(avant, apres).filter((c) => Object.values(CHAMPS_IA).includes(c.champ));
  if (changements.length) {
    const lignes = changements.map((c) => [appelId, null, `${c.champ} (IA, à vérifier)`, c.ancienne, c.nouvelle]);
    await bd.query('INSERT INTO historique_appels (appel_id, utilisateur_id, champ, ancienne_valeur, nouvelle_valeur) VALUES ?', [lignes]);
    diffuser('appel:modifie', { id: appelId, version: apres.version });
  }
  const colonnes = { Nom: 'nom_appelant', Téléphone: 'telephone', Motif: 'categorie_id', Langue: 'langue' };
  return changements.map((c) => colonnes[c.champ]);
}

// Au démarrage : reprend ce qu'un redémarrage du serveur a interrompu
export async function reprendreTraitements() {
  console.log(`[audio] transcription : ${fournisseurTranscription()} · analyse IA : ${fournisseurIa()}`);
  const [enAttente] = await bd.query(
    "SELECT id FROM enregistrements_audio WHERE statut IN ('recu', 'attente_transcription', 'transcription', 'analyse') ORDER BY id",
  );
  for (const { id } of enAttente) planifierTraitement(id);
}
