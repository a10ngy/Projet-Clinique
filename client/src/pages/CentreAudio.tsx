import { useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react';
import { api, envoyerAudio, ErreurApi } from '../api/client';
import type { ImportAudio } from '../api/types';
import { Icone } from '../composants/Icones';
import { Alerte, BadgeStatut, Champ, EntetePage, EtatVide } from '../composants/Interface';
import { useAuth } from '../contexte/Authentification';
import { useReferences } from '../contexte/References';
import { Lien } from '../routeur';
import { useTempsReel } from '../temps-reel';
import {
  COULEURS_STATUT_AUDIO, DIRECTIONS, formaterDateCourte, formaterDuree, formaterTaille, STATUTS_AUDIO, versChampLocal, versIso,
} from '../utils/format';

// Le serveur vérifie le vrai format ; cette liste sert seulement au sélecteur de fichiers
const ACCEPTES = 'audio/*,.m4a,.mp3,.wav,.aac,.mp4';
const extension = (nom: string) => nom.split('.').pop()?.toUpperCase() ?? '?';

const CHAMPS_VIDES = { telephone: '', nom_appelant: '', direction: 'entrant', categorie_id: '', commentaire: '', test_autorise: false };

// Durée lue par le navigateur (indicative : le serveur ne décode pas l'audio)
function lireDuree(fichier: File) {
  return new Promise<number | null>((resoudre) => {
    const audio = new Audio();
    const url = URL.createObjectURL(fichier);
    const fin = (valeur: number | null) => {
      URL.revokeObjectURL(url);
      resoudre(valeur);
    };
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => fin(Number.isFinite(audio.duration) ? audio.duration : null);
    audio.onerror = () => fin(null);
    audio.src = url;
  });
}

export function CentreAudio() {
  const { peut } = useAuth();
  const { categories } = useReferences();
  const [fichier, setFichier] = useState<File | null>(null);
  const [duree, setDuree] = useState<number | null>(null);
  const [survol, setSurvol] = useState(false);
  const [champs, setChamps] = useState({ ...CHAMPS_VIDES, recu_le: versChampLocal() });
  const [erreurs, setErreurs] = useState<Record<string, string>>({});
  const [message, setMessage] = useState('');
  const [reussite, setReussite] = useState<number | null>(null);
  const [progression, setProgression] = useState<number | null>(null);
  const annuler = useRef<(() => void) | null>(null);
  const [imports, setImports] = useState<ImportAudio[] | null>(null);

  const charger = () => api<ImportAudio[]>('/audio').then(setImports).catch((e: Error) => setMessage(e.message));
  useEffect(() => {
    charger();
  }, []);
  useTempsReel(['audio:statut'], () => charger());

  const modifier = (cle: keyof typeof champs) => (e: { target: { value: string } }) => setChamps({ ...champs, [cle]: e.target.value });

  async function choisir(f: File | undefined) {
    if (!f) return;
    setFichier(f);
    setDuree(null);
    setMessage('');
    setReussite(null);
    setErreurs({});
    setDuree(await lireDuree(f));
  }

  function deposer(e: DragEvent) {
    e.preventDefault();
    setSurvol(false);
    choisir(e.dataTransfer.files[0]);
  }

  async function importer(e: FormEvent) {
    e.preventDefault();
    const trouvees: Record<string, string> = {};
    if (!fichier) trouvees.fichier = 'Choisissez un fichier audio';
    if (!champs.recu_le) trouvees.recu_le = 'Date et heure requises';
    if (!champs.test_autorise) trouvees.test_autorise = 'Confirmez que l’appel est fictif ou autorisé pour le test';
    setErreurs(trouvees);
    if (!fichier || Object.keys(trouvees).length) return;

    const infos = {
      recu_le: versIso(champs.recu_le),
      telephone: champs.telephone || null,
      nom_appelant: champs.nom_appelant || null,
      direction: champs.direction,
      categorie_id: champs.categorie_id ? Number(champs.categorie_id) : null,
      commentaire: champs.commentaire || null,
      duree_secondes: duree,
      test_autorise: true,
    };
    setMessage('');
    setProgression(0);
    const envoi = envoyerAudio<{ appel_id: number }>(fichier, infos, setProgression);
    annuler.current = envoi.annuler;
    try {
      const { appel_id } = await envoi.promesse;
      setReussite(appel_id);
      setFichier(null);
      setChamps({ ...CHAMPS_VIDES, recu_le: versChampLocal() });
      charger();
    } catch (err) {
      const erreur = err as ErreurApi;
      setErreurs(erreur.champs ?? {});
      setMessage(erreur.message);
    } finally {
      setProgression(null);
      annuler.current = null;
    }
  }

  async function agir(action: () => Promise<unknown>) {
    try {
      await action();
      charger();
    } catch (err) {
      setMessage((err as Error).message);
    }
  }

  const supprimer = (i: ImportAudio) =>
    window.confirm(`Supprimer définitivement l’appel de test n° ${i.appel_id}, son audio et sa transcription ?`) &&
    agir(() => api(`/audio/${i.id}`, 'DELETE'));

  const enCours = progression !== null;

  return (
    <>
      <EntetePage
        surtitre="Tests"
        titre="Centre de test audio"
        description="Importez l’enregistrement d’un appel (iPhone ou ordinateur) : il est transcrit, puis résumé par l’IA, et un appel est créé."
      />
      <Alerte type="attention">
        Appels fictifs ou autorisés seulement. Aucun enregistrement de cliente sans l’accord écrit de la clinique,
        et l’enregistrement d’un appel doit toujours être annoncé aux participants.
      </Alerte>

      <form className="panneau centre-audio" onSubmit={importer} noValidate>
        <h2>Nouvel import</h2>
        {message && <Alerte type="erreur">{message}</Alerte>}
        {reussite && (
          <Alerte type="succes">
            Audio reçu : l’appel n° {reussite} a été créé et son traitement a commencé.{' '}
            <Lien vers={`/appels/${reussite}`}>Ouvrir la fiche</Lien>
          </Alerte>
        )}

        <label
          className={`zone-depot ${survol ? 'zone-depot-survol' : ''} ${erreurs.fichier ? 'zone-depot-erreur' : ''}`}
          onDragOver={(e) => {
            e.preventDefault();
            setSurvol(true);
          }}
          onDragLeave={() => setSurvol(false)}
          onDrop={deposer}
        >
          <input type="file" accept={ACCEPTES} disabled={enCours} onChange={(e) => choisir(e.target.files?.[0])} />
          <span className="zone-depot-icone"><Icone nom="televerser" taille={26} /></span>
          {fichier ? (
            <span className="zone-depot-fichier">
              <strong>{fichier.name}</strong>
              <span className="discret">{extension(fichier.name)} · {formaterTaille(fichier.size)} · {formaterDuree(duree)}</span>
            </span>
          ) : (
            <span>
              <strong>Choisir un fichier audio</strong> ou le glisser ici
              <span className="discret zone-depot-aide">M4A, MP3, WAV, AAC ou MP4 audio. Le nom et le numéro dits dans l’appel seront détectés par l’IA.</span>
            </span>
          )}
        </label>
        {erreurs.fichier && <span className="champ-erreur" role="alert">{erreurs.fichier}</span>}

        <div className="grille-champs">
          <Champ etiquette="Date et heure de l’appel *" erreur={erreurs.recu_le}>
            <input type="datetime-local" value={champs.recu_le} onChange={modifier('recu_le')} required />
          </Champ>
          <Champ etiquette="Direction de l’appel *" erreur={erreurs.direction}>
            <select value={champs.direction} onChange={modifier('direction')}>
              {Object.entries(DIRECTIONS).map(([code, libelle]) => <option key={code} value={code}>{libelle}</option>)}
            </select>
          </Champ>
          <Champ etiquette="Numéro (facultatif, sinon détecté par l’IA)" erreur={erreurs.telephone}>
            <input value={champs.telephone} onChange={modifier('telephone')} inputMode="tel" placeholder="819 555-0142" />
          </Champ>
          <Champ etiquette="Nom (facultatif, sinon détecté par l’IA)" erreur={erreurs.nom_appelant}>
            <input value={champs.nom_appelant} onChange={modifier('nom_appelant')} maxLength={120} autoComplete="off" />
          </Champ>
          <Champ etiquette="Motif (facultatif)" erreur={erreurs.categorie_id}>
            <select value={champs.categorie_id} onChange={modifier('categorie_id')}>
              <option value="">— Laisser l’IA suggérer —</option>
              {categories.filter((c) => c.actif).map((c) => <option key={c.id} value={c.id}>{c.libelle}</option>)}
            </select>
          </Champ>
          <Champ etiquette="Source">
            <input value="Import manuel" disabled />
          </Champ>
          <Champ etiquette="Commentaire interne (facultatif)" erreur={erreurs.commentaire} large>
            <textarea value={champs.commentaire} onChange={modifier('commentaire')} rows={2} maxLength={2000} />
          </Champ>
        </div>

        <label className="case">
          <input type="checkbox" checked={champs.test_autorise} onChange={(e) => setChamps({ ...champs, test_autorise: e.target.checked })} />
          <span>Je confirme que cet appel est fictif, ou qu’il a été autorisé pour ce test et que les participants ont été informés de l’enregistrement.</span>
        </label>
        {erreurs.test_autorise && <span className="champ-erreur" role="alert">{erreurs.test_autorise}</span>}

        {enCours ? (
          <div className="progression-import" role="status">
            <div className="progression-texte">
              <span>Importation en cours… {progression} %</span>
              <button type="button" className="bouton bouton-secondaire bouton-compact" onClick={() => annuler.current?.()}>Annuler</button>
            </div>
            <progress max={100} value={progression} />
          </div>
        ) : (
          <button type="submit" className="bouton"><Icone nom="televerser" taille={16} /> Importer et analyser</button>
        )}
      </form>

      <section className="panneau">
        <div className="panneau-entete">
          <h2>Imports récents</h2>
          <span className="discret">Mis à jour en direct</span>
        </div>
        {imports === null ? (
          <div className="chargement-bloc" role="status"><span className="spinner" />Chargement…</div>
        ) : !imports.length ? (
          <EtatVide icone="micro">Aucun enregistrement importé pour l’instant.</EtatVide>
        ) : (
          <div className="tableau-conteneur">
            <table className="tableau">
              <thead>
                <tr><th>Appel</th><th>Date de l’appel</th><th>Direction</th><th>Audio</th><th>Traitement</th><th>Actions</th></tr>
              </thead>
              <tbody>
                {imports.map((i) => (
                  <tr key={i.id}>
                    <td data-etiquette="Appel"><Lien vers={`/appels/${i.appel_id}`}>n° {i.appel_id} · {i.nom_appelant ?? 'Nom inconnu'}</Lien></td>
                    <td data-etiquette="Date" className="sans-retour">{formaterDateCourte(i.recu_le)}</td>
                    <td data-etiquette="Direction">{i.direction ? DIRECTIONS[i.direction] : '—'}</td>
                    <td data-etiquette="Audio" className="sans-retour">{i.format.toUpperCase()} · {formaterTaille(i.taille_octets)}</td>
                    <td data-etiquette="Traitement">
                      <BadgeStatut libelle={STATUTS_AUDIO[i.statut]} couleur={COULEURS_STATUT_AUDIO[i.statut]} />
                      {!!i.transcription_simulee && <span className="pastille-simulee">Simulé</span>}
                      {i.erreur && <p className="champ-erreur">{i.erreur}</p>}
                    </td>
                    <td data-etiquette="Actions" className="cellule-actions">
                      {['erreur', 'termine'].includes(i.statut) && (
                        <button type="button" className="bouton bouton-secondaire bouton-compact" onClick={() => agir(() => api(`/audio/${i.id}/relancer`, 'POST'))}>
                          <Icone nom="rappel" taille={14} /> Relancer
                        </button>
                      )}
                      {peut('audio:supprimer') && (
                        <button type="button" className="bouton bouton-secondaire bouton-compact" onClick={() => supprimer(i)} aria-label={`Supprimer l’appel de test ${i.appel_id}`}>
                          <Icone nom="corbeille" taille={14} />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
