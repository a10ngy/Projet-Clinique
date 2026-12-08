-- Phase 1 : motifs de clôture (administrables comme les motifs d'appel) et paramètres de l'application

CREATE TABLE motifs_cloture (
  id SMALLINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  libelle VARCHAR(80) NOT NULL UNIQUE,
  ordre SMALLINT NOT NULL DEFAULT 0,
  actif BOOLEAN NOT NULL DEFAULT TRUE,
  cree_le DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  modifie_le DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

INSERT INTO motifs_cloture (libelle, ordre) VALUES
  ('Demande réglée', 1),
  ('Rendez-vous fixé', 2),
  ('Information transmise', 3),
  ('Dirigée vers une autre ressource', 4),
  ('Cliente injoignable après plusieurs tentatives', 5),
  ('Aucun suivi nécessaire', 6),
  ('Doublon d’un autre dossier', 7),
  ('Autre', 8);

-- Une ligne par réglage. Les clés permises sont fixées par le serveur (modules/parametres).
CREATE TABLE parametres (
  cle VARCHAR(60) PRIMARY KEY,
  valeur VARCHAR(255) NOT NULL,
  modifie_par_id INT UNSIGNED NULL,
  modifie_le DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_parametres_modifie_par FOREIGN KEY (modifie_par_id) REFERENCES utilisateurs (id)
);

INSERT INTO parametres (cle, valeur) VALUES ('journaliser_consultations', '0');
