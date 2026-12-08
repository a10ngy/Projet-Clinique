-- Phase 1 : l'historique devient le journal complet du dossier (type d'événement + commentaire).
-- Types utilisés par le serveur : voir src/modules/historique/historique.js

ALTER TABLE historique_appels
  ADD COLUMN type_evenement VARCHAR(30) NOT NULL DEFAULT 'modification' AFTER utilisateur_id,
  ADD COLUMN commentaire VARCHAR(500) NULL AFTER nouvelle_valeur,
  ADD KEY idx_historique_appel_date (appel_id, cree_le),
  ADD KEY idx_historique_type (type_evenement, cree_le);

-- Classe les lignes déjà enregistrées
UPDATE historique_appels SET type_evenement = CASE
  WHEN champ = 'Création' THEN 'creation'
  WHEN champ = 'Archivage' AND nouvelle_valeur = 'Sorti des archives' THEN 'reouverture'
  WHEN champ = 'Archivage' THEN 'archivage'
  WHEN champ = 'Statut' THEN 'statut'
  WHEN champ = 'Responsable' THEN 'responsable'
  ELSE 'modification'
END;

-- Les notes et actions de suivi existantes entrent dans la chronologie, à leur date d'origine.
-- Le texte des notes n'est pas recopié : il reste dans notes_appel.
INSERT INTO historique_appels (appel_id, utilisateur_id, type_evenement, champ, nouvelle_valeur, cree_le)
SELECT appel_id, auteur_id, 'note', 'Note', IF(type = 'note', 'Note interne ajoutée', 'Commentaire ajouté'), cree_le
FROM notes_appel;

INSERT INTO historique_appels (appel_id, utilisateur_id, type_evenement, champ, nouvelle_valeur, commentaire, cree_le)
SELECT appel_id, utilisateur_id, 'suivi', 'Action de suivi',
  CASE action
    WHEN 'rappel_en_cours' THEN 'Rappel en cours'
    WHEN 'message_laisse' THEN 'Message laissé'
    WHEN 'aucune_reponse' THEN 'Aucune réponse'
    WHEN 'cliente_rejointe' THEN 'Cliente rejointe'
    WHEN 'rappel_prevu' THEN 'Rappel prévu'
    WHEN 'transfere' THEN 'Transféré'
    ELSE 'Autre action'
  END,
  LEFT(details, 500), cree_le
FROM suivis;
