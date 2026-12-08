import type { FicheAppel } from '../api/types';
import { useReferences } from '../contexte/References';
import { COULEURS_STATUT_AUDIO, formaterDuree, formaterTaille, formaterTelephone, LANGUES, STATUTS_AUDIO } from '../utils/format';
import { Icone } from './Icones';
import { Alerte, BadgeStatut } from './Interface';

interface Props {
  fiche: FicheAppel;
  modifiable: boolean;
  onAppliquer: (champs: Record<string, unknown>) => void; // applique une suggestion (PATCH habituel)
}

const LIBELLES_CHAMPS: Record<string, string> = { nom_appelant: 'le nom', telephone: 'le numéro', categorie_id: 'le motif', langue: 'la langue' };

// Audio original, transcription et suggestions de l'IA dans la fiche d'un appel
export function PanneauAudio({ fiche, modifiable, onAppliquer }: Props) {
  const { categories } = useReferences();
  const e = fiche.enregistrement;
  if (!e) return null;

  const analyse = e.analyse_ia;
  const enCours = !['termine', 'erreur'].includes(e.statut);
  const categorie = categories.find((c) => c.id === analyse?.categorie_suggeree_id);
  const langueSuggeree = analyse && analyse.langue !== 'inconnue' ? analyse.langue : null;
  const remplis = (analyse?.champs_remplis ?? []).map((c) => LIBELLES_CHAMPS[c] ?? c);

  return (
    <section className="panneau panneau-audio">
      <div className="panneau-entete">
        <h2>Enregistrement et analyse</h2>
        <BadgeStatut libelle={STATUTS_AUDIO[e.statut]} couleur={COULEURS_STATUT_AUDIO[e.statut]} />
      </div>

      <audio className="lecteur-audio" controls preload="metadata" src={`/api/audio/${e.id}/fichier`}>
        Votre navigateur ne peut pas lire cet audio.
      </audio>
      <p className="discret">{e.format.toUpperCase()} · {formaterTaille(e.taille_octets)} · {formaterDuree(e.duree_secondes)} · source : import manuel</p>

      {e.statut === 'erreur' && <Alerte type="erreur">{e.erreur ?? 'Le traitement a échoué.'} Relancez-le depuis le Centre de test audio.</Alerte>}
      {enCours && <p className="statut-direct" role="status"><span className="spinner" />{STATUTS_AUDIO[e.statut]}…</p>}

      <div className="audio-colonnes">
        <div>
          <h3>Transcription {!!e.transcription_simulee && <span className="pastille-simulee">Simulée</span>}</h3>
          {!!e.transcription_simulee && (
            <Alerte type="attention">Mode simulé : ce texte ne provient pas de l’audio. Écoutez l’enregistrement original.</Alerte>
          )}
          <p className="texte-libre transcription">{fiche.transcription ?? 'Pas encore de transcription.'}</p>
        </div>

        {analyse && (
          <div className="suggestions-ia">
            <h3>
              <Icone nom="etincelle" taille={16} /> Suggestions de l’IA {analyse.simulee && <span className="pastille-simulee">Simulée</span>}
            </h3>
            <p className="discret">À vérifier et valider par une employée. L’IA ne pose aucun diagnostic et ne décide de rien.</p>
            {(analyse.fiabilite === 'incertaine' || analyse.basee_sur_transcription_simulee) && (
              <Alerte type="attention">
                {analyse.basee_sur_transcription_simulee ? 'Analyse faite sur une transcription simulée. ' : 'Transcription incertaine ou incomplète. '}
                {analyse.remarque_fiabilite}
              </Alerte>
            )}
            {!!remplis.length && (
              <Alerte type="info">L’IA a rempli {remplis.join(', ')} dans la fiche. Vérifiez en écoutant l’audio, et corrigez avec « Modifier » au besoin.</Alerte>
            )}
            <dl className="details">
              <dt>Résumé</dt><dd>{analyse.resume}</dd>
              <dt>Nom mentionné</dt><dd>{analyse.nom_appelant ?? 'Non mentionné'}</dd>
              <dt>Numéro mentionné</dt><dd>{analyse.telephone ? formaterTelephone(analyse.telephone) : 'Non mentionné'}</dd>
              <dt>Motif probable</dt><dd>{analyse.motif}</dd>
              <dt>Langue détectée</dt>
              <dd>
                {langueSuggeree ? LANGUES[langueSuggeree] : 'Inconnue'}
                {modifiable && langueSuggeree && langueSuggeree !== fiche.langue && (
                  <button type="button" className="bouton bouton-secondaire bouton-compact" onClick={() => onAppliquer({ langue: langueSuggeree })}>Appliquer</button>
                )}
              </dd>
              <dt>Catégorie suggérée</dt>
              <dd>
                {categorie?.libelle ?? 'Aucune'}
                {modifiable && categorie && categorie.id !== fiche.categorie_id && (
                  <button type="button" className="bouton bouton-secondaire bouton-compact" onClick={() => onAppliquer({ categorie_id: categorie.id })}>Appliquer</button>
                )}
              </dd>
            </dl>
            {!!analyse.points_a_suivre.length && (
              <>
                <h4>Éléments importants à suivre</h4>
                <ul className="liste-ia">{analyse.points_a_suivre.map((p) => <li key={p}>{p}</li>)}</ul>
              </>
            )}
            {!!analyse.actions_suggerees.length && (
              <>
                <h4>Prochaines actions suggérées</h4>
                <ul className="liste-ia">{analyse.actions_suggerees.map((a) => <li key={a}>{a}</li>)}</ul>
              </>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
