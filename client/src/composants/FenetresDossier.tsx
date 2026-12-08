import { useState, type FormEvent } from 'react';
import { api, ErreurApi } from '../api/client';
import type { FicheAppel } from '../api/types';
import { useAuth } from '../contexte/Authentification';
import { useReferences } from '../contexte/References';
import { Alerte, Champ, Modale } from './Interface';

interface Props {
  fiche: FicheAppel;
  onFermer: () => void;
  onTermine: () => void;
}

// Clôturer : étape « terminé », motif obligatoire, commentaire, et archivage immédiat si permis
export function FenetreCloture({ fiche, onFermer, onTermine }: Props) {
  const { peut } = useAuth();
  const { statuts, motifs_cloture } = useReferences();
  const statutsFinaux = statuts.filter((s) => s.groupe === 'termine' && s.actif);
  const [champs, setChamps] = useState({
    statut_id: String(statutsFinaux.find((s) => s.id === fiche.statut_id)?.id ?? statutsFinaux[0]?.id ?? ''),
    motif_cloture_id: '',
    commentaire: '',
    archiver: false,
  });
  const [erreurs, setErreurs] = useState<Record<string, string>>({});
  const [message, setMessage] = useState('');

  async function envoyer(e: FormEvent) {
    e.preventDefault();
    try {
      await api(`/appels/${fiche.id}/cloturer`, 'POST', {
        version: fiche.version,
        statut_id: Number(champs.statut_id),
        motif_cloture_id: Number(champs.motif_cloture_id),
        commentaire: champs.commentaire || null,
        archiver: champs.archiver,
      });
      onTermine();
    } catch (err) {
      setErreurs((err as ErreurApi).champs ?? {});
      setMessage((err as Error).message);
    }
  }

  return (
    <Modale titre="Clôturer le dossier" onFermer={onFermer}>
      <form className="formulaire" onSubmit={envoyer}>
        {message && <Alerte type="erreur">{message}</Alerte>}
        <div className="grille-champs">
          <Champ etiquette="Statut final *" erreur={erreurs.statut_id}>
            <select value={champs.statut_id} onChange={(e) => setChamps({ ...champs, statut_id: e.target.value })} required>
              {statutsFinaux.map((s) => <option key={s.id} value={s.id}>{s.libelle}</option>)}
            </select>
          </Champ>
          <Champ etiquette="Motif de clôture *" erreur={erreurs.motif_cloture_id}>
            <select value={champs.motif_cloture_id} onChange={(e) => setChamps({ ...champs, motif_cloture_id: e.target.value })} required>
              <option value="">Choisir…</option>
              {motifs_cloture.filter((m) => m.actif).map((m) => <option key={m.id} value={m.id}>{m.libelle}</option>)}
            </select>
          </Champ>
          <Champ etiquette="Commentaire (facultatif)" erreur={erreurs.commentaire} large>
            <textarea rows={3} maxLength={500} value={champs.commentaire} onChange={(e) => setChamps({ ...champs, commentaire: e.target.value })} />
          </Champ>
          {peut('appels:archiver') && (
            <label className="case">
              <input type="checkbox" checked={champs.archiver} onChange={(e) => setChamps({ ...champs, archiver: e.target.checked })} />
              Archiver le dossier tout de suite
            </label>
          )}
        </div>
        <footer className="modale-actions">
          <button type="button" className="bouton bouton-secondaire" onClick={onFermer}>Annuler</button>
          <button type="submit" className="bouton">Clôturer</button>
        </footer>
      </form>
    </Modale>
  );
}

// Rouvrir : le dossier redevient actif ; rien n'est effacé
export function FenetreReouverture({ fiche, onFermer, onTermine }: Props) {
  const [commentaire, setCommentaire] = useState('');
  const [message, setMessage] = useState('');

  async function envoyer(e: FormEvent) {
    e.preventDefault();
    try {
      await api(`/appels/${fiche.id}/rouvrir`, 'POST', { commentaire: commentaire || null });
      onTermine();
    } catch (err) {
      setMessage((err as Error).message);
    }
  }

  return (
    <Modale titre="Rouvrir le dossier" onFermer={onFermer}>
      <form className="formulaire" onSubmit={envoyer}>
        {message && <Alerte type="erreur">{message}</Alerte>}
        <p>
          Le dossier redevient actif (étape « en cours »). Les notes, les actions de suivi et l’historique sont conservés,
          et la réouverture est inscrite à l’historique.
        </p>
        <Champ etiquette="Raison de la réouverture (facultatif)" large>
          <textarea rows={3} maxLength={500} value={commentaire} onChange={(e) => setCommentaire(e.target.value)} placeholder="Ex. : la cliente rappelle pour la même demande" />
        </Champ>
        <footer className="modale-actions">
          <button type="button" className="bouton bouton-secondaire" onClick={onFermer}>Annuler</button>
          <button type="submit" className="bouton">Rouvrir</button>
        </footer>
      </form>
    </Modale>
  );
}
