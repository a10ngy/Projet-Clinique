-- Phase 1 : l'historique est « ajout seulement », même pour quelqu'un qui contournerait l'API.
-- Seule exception : supprimer une donnée du Centre de test audio (Direction), qui active
-- @suppression_donnees_test sur SA connexion le temps de la transaction (voir audio.service.js).

CREATE TRIGGER historique_appels_sans_modification
BEFORE UPDATE ON historique_appels
FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Historique protégé : modification interdite';

CREATE TRIGGER historique_appels_sans_suppression
BEFORE DELETE ON historique_appels
FOR EACH ROW
BEGIN
  IF COALESCE(@suppression_donnees_test, 0) <> 1 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Historique protégé : suppression interdite';
  END IF;
END;
