import { bd } from '../../config/bd.js';
import { diffuser } from '../../temps-reel/socket.js';
import { erreurHttp } from '../../utils/http.js';
import { creerAppel } from '../appels/appels.service.js';
import { conserverFichier, recevoirFichier, supprimerFichier } from './stockage.js';
import { planifierTraitement } from './traitement.js';

// Source de cette première méthode. Plus tard : 'comunik', qui passera par le même service.
export const SOURCE_IPHONE = 'iphone_import_manuel';

const COLONNES_LISTE = `
  e.id, e.appel_id, e.source, e.format, e.taille_octets, e.duree_secondes, e.statut, e.erreur,
  e.transcription_simulee, e.cree_le, a.nom_appelant, a.recu_le, a.direction, u.nom_complet AS importe_par`;

// Point d'entrée commun à toutes les sources : un fichier reçu devient un appel + un enregistrement,
// puis le traitement (transcription, analyse IA) part en arrière-plan.
export async function importerAudio(req, infos, utilisateur, source = SOURCE_IPHONE) {
  const recu = await recevoirFichier(req);
  let fichier = null;
  let appelId = null;
  try {
    const [[doublon]] = await bd.query('SELECT appel_id FROM enregistrements_audio WHERE empreinte_sha256 = ?', [recu.empreinte]);
    if (doublon) throw erreurHttp(409, `Ce fichier a déjà été importé (appel n° ${doublon.appel_id}).`, { appel_id: doublon.appel_id });

    fichier = await conserverFichier(recu.temporaire, recu.format);
    const [[statut]] = await bd.query('SELECT id FROM statuts WHERE actif = 1 ORDER BY ordre, id LIMIT 1');
    const appel = await creerAppel({
      nom_appelant: infos.nom_appelant,
      telephone: infos.telephone,
      recu_le: infos.recu_le,
      direction: infos.direction,
      categorie_id: infos.categorie_id,
      statut_id: statut.id,
      fournisseur_externe: source,
    }, utilisateur);
    appelId = appel.id;

    const [resultat] = await bd.query('INSERT INTO enregistrements_audio SET ?', [{
      appel_id: appelId,
      source,
      fichier,
      format: recu.format,
      type_mime: recu.typeMime,
      taille_octets: recu.taille,
      duree_secondes: infos.duree_secondes,
      empreinte_sha256: recu.empreinte,
      test_autorise: true,
      statut: 'attente_transcription',
      importe_par_id: utilisateur.id,
    }]);
    if (infos.commentaire) {
      await bd.query("INSERT INTO notes_appel (appel_id, auteur_id, type, contenu) VALUES (?, ?, 'note', ?)", [appelId, utilisateur.id, infos.commentaire]);
    }

    diffuser('audio:statut', { id: appelId });
    planifierTraitement(resultat.insertId);
    return { id: resultat.insertId, appel_id: appelId, format: recu.format, taille_octets: recu.taille };
  } catch (err) {
    // Rien ne doit rester à moitié créé : fichier et appel sont retirés
    await supprimerFichier(fichier ?? recu.temporaire);
    if (appelId) await supprimerAppelEtDonnees(appelId).catch(() => {});
    throw err;
  }
}

export async function listerImports() {
  const [lignes] = await bd.query(
    `SELECT ${COLONNES_LISTE} FROM enregistrements_audio e
     JOIN appels a ON a.id = e.appel_id LEFT JOIN utilisateurs u ON u.id = e.importe_par_id
     ORDER BY e.id DESC LIMIT 50`,
  );
  return lignes;
}

export async function chargerEnregistrement(id) {
  const [[enregistrement]] = await bd.query('SELECT * FROM enregistrements_audio WHERE id = ?', [id]);
  if (!enregistrement) throw erreurHttp(404, 'Enregistrement introuvable');
  return enregistrement;
}

export async function obtenirFichier(id) {
  const e = await chargerEnregistrement(id);
  return { fichier: e.fichier, typeMime: e.type_mime };
}

export async function relancerTraitement(id) {
  const e = await chargerEnregistrement(id);
  if (!['erreur', 'termine'].includes(e.statut)) throw erreurHttp(409, 'Le traitement de cet enregistrement est déjà en cours');
  await bd.query("UPDATE enregistrements_audio SET statut = 'attente_transcription', erreur = NULL WHERE id = ?", [id]);
  diffuser('audio:statut', { id: e.appel_id });
  planifierTraitement(id);
}

// Supprime une donnée de TEST : l'appel, ses notes, suivis et historique, l'enregistrement et le fichier
export async function supprimerImport(id) {
  const e = await chargerEnregistrement(id);
  if (e.source !== SOURCE_IPHONE) throw erreurHttp(403, 'Seules les données du Centre de test audio peuvent être supprimées ici');
  if (['transcription', 'analyse'].includes(e.statut)) throw erreurHttp(409, 'Traitement en cours : réessayez dans un instant');
  await supprimerAppelEtDonnees(e.appel_id);
  await supprimerFichier(e.fichier);
  diffuser('audio:statut', { id: e.appel_id });
  diffuser('appel:modifie', { id: e.appel_id });
  return e.appel_id;
}

async function supprimerAppelEtDonnees(appelId) {
  const connexion = await bd.getConnection();
  try {
    await connexion.beginTransaction();
    // Seule exception à la protection de l'historique (déclencheur, migration 004), sur CETTE connexion seulement
    await connexion.query('SET @suppression_donnees_test = 1');
    for (const table of ['enregistrements_audio', 'notes_appel', 'suivis', 'historique_appels']) {
      await connexion.query(`DELETE FROM ${table} WHERE appel_id = ?`, [appelId]);
    }
    await connexion.query('DELETE FROM appels WHERE id = ?', [appelId]);
    await connexion.commit();
  } catch (err) {
    await connexion.rollback();
    throw err;
  } finally {
    await connexion.query('SET @suppression_donnees_test = NULL').catch(() => {});
    connexion.release();
  }
}
