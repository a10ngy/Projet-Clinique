-- Phase 1 : un appel « principal » sert de dossier (option B).
-- dossier_id vide = dossier principal ; rempli = appel rattaché à ce dossier (utilisé à la phase 2).

ALTER TABLE appels
  ADD COLUMN dossier_id INT UNSIGNED NULL AFTER id,
  ADD COLUMN cloture_le DATETIME NULL AFTER archive_le,
  ADD COLUMN motif_cloture_id SMALLINT UNSIGNED NULL AFTER cloture_le,
  ADD COLUMN rouvert_le DATETIME NULL AFTER motif_cloture_id,
  ADD KEY idx_appels_dossier (dossier_id),
  ADD KEY idx_appels_cloture (cloture_le),
  ADD CONSTRAINT fk_appels_dossier FOREIGN KEY (dossier_id) REFERENCES appels (id),
  ADD CONSTRAINT fk_appels_motif_cloture FOREIGN KEY (motif_cloture_id) REFERENCES motifs_cloture (id);

-- Reprise des données : un appel terminé ou archivé reçoit une date de clôture.
-- Meilleure estimation disponible : la date d'archivage, sinon la dernière modification.
-- « modifie_le = modifie_le » empêche MySQL de remplacer cette date par maintenant.
UPDATE appels a
JOIN statuts s ON s.id = a.statut_id
SET a.cloture_le = COALESCE(a.archive_le, a.modifie_le),
    a.modifie_le = a.modifie_le
WHERE s.groupe = 'termine' OR a.archive_le IS NOT NULL;

-- Un dossier archivé est toujours clôturé
ALTER TABLE appels
  ADD CONSTRAINT ck_appels_archive_cloture CHECK (archive_le IS NULL OR cloture_le IS NOT NULL);
