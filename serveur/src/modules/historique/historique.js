import { bd } from '../../config/bd.js';

// Seule porte d'entrée vers historique_appels. La table refuse toute modification ou suppression
// (déclencheurs MySQL, migration 004) : on ne fait qu'ajouter des événements.
export const TYPES_EVENEMENT = [
  'creation', 'modification', 'statut', 'responsable', 'note', 'suivi',
  'cloture', 'reouverture', 'archivage', 'consultation',
];

const couper = (texte, max) => (texte == null ? null : String(texte).slice(0, max));

// evenements : [{ type, champ, ancienne?, nouvelle?, commentaire? }]
// executeur : bd ou une connexion de transaction, pour écrire dans la même transaction que le changement
export async function ajouterEvenements(appelId, utilisateurId, evenements, executeur = bd) {
  if (!evenements.length) return;
  const lignes = evenements.map((e) => {
    if (!TYPES_EVENEMENT.includes(e.type)) throw new Error(`Type d'événement inconnu : ${e.type}`);
    return [appelId, utilisateurId, e.type, e.champ, couper(e.ancienne, 255), couper(e.nouvelle, 255), couper(e.commentaire, 500)];
  });
  await executeur.query(
    `INSERT INTO historique_appels (appel_id, utilisateur_id, type_evenement, champ, ancienne_valeur, nouvelle_valeur, commentaire)
     VALUES ?`,
    [lignes],
  );
}

// Ordre chronologique : du plus ancien au plus récent
export async function lireHistorique(appelId) {
  const [lignes] = await bd.query(
    `SELECT h.id, h.type_evenement, h.champ, h.ancienne_valeur, h.nouvelle_valeur, h.commentaire, h.cree_le,
            u.nom_complet AS auteur
     FROM historique_appels h LEFT JOIN utilisateurs u ON u.id = h.utilisateur_id
     WHERE h.appel_id = ? ORDER BY h.cree_le, h.id`,
    [appelId],
  );
  return lignes;
}

// Une consultation par personne et par dossier toutes les 15 minutes suffit (sinon le journal déborde)
export async function journaliserConsultation(appelId, utilisateurId) {
  const [[recente]] = await bd.query(
    `SELECT 1 FROM historique_appels
     WHERE appel_id = ? AND utilisateur_id = ? AND type_evenement = 'consultation' AND cree_le > UTC_TIMESTAMP() - INTERVAL 15 MINUTE
     LIMIT 1`,
    [appelId, utilisateurId],
  );
  if (!recente) await ajouterEvenements(appelId, utilisateurId, [{ type: 'consultation', champ: 'Consultation', nouvelle: 'Dossier consulté' }]);
}
