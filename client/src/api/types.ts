// Les noms suivent les colonnes MySQL renvoyées par l'API
export type Role = 'admin' | 'reception' | 'coordination' | 'equipe' | 'infirmiere';
export type Groupe = 'en_attente' | 'rappel' | 'en_cours' | 'termine';
export type Langue = 'fr' | 'en' | 'es' | 'autre';

export interface Utilisateur {
  id: number;
  nom_complet: string;
  courriel: string;
  role: Role;
  role_libelle: string;
  permissions: string[];
}

export interface Statut {
  id: number;
  libelle: string;
  couleur: string;
  groupe: Groupe;
  ordre: number;
  actif: number;
}

export interface Categorie {
  id: number;
  libelle: string;
  ordre: number;
  actif: number;
}

export interface References {
  statuts: Statut[];
  categories: Categorie[];
  motifs_cloture: Categorie[]; // même forme que les motifs d'appel
  boites: { id: number; nom: string; poste: string | null; actif: number }[];
  roles: { id: number; code: Role; libelle: string }[];
  employes: { id: number; nom_complet: string; role: Role }[];
}

export interface Appel {
  id: number;
  dossier_id: number | null; // vide = dossier principal
  nom_appelant: string | null;
  telephone: string | null;
  recu_le: string;
  description: string | null;
  langue: Langue;
  direction: 'entrant' | 'sortant' | null;
  consigne_confidentialite: string | null;
  categorie_id: number | null;
  categorie: string | null;
  boite_vocale_id: number | null;
  boite_vocale: string | null;
  recu_par_id: number | null;
  recu_par: string | null;
  responsable_id: number | null;
  responsable: string | null;
  statut_id: number;
  statut: string;
  statut_couleur: string;
  statut_groupe: Groupe;
  rappel_par_id: number | null;
  rappel_par: string | null;
  rappel_depuis: string | null;
  archive_le: string | null;
  cloture_le: string | null;
  motif_cloture_id: number | null;
  motif_cloture: string | null;
  rouvert_le: string | null;
  derniere_activite: string | null;
  version: number;
  cree_le: string;
  modifie_le: string;
  modifie_par: string | null;
  fournisseur_externe: string | null;
  transcription: string | null;
  resume_ia: string | null;
  langue_detectee: string | null;
}

// Centre de test audio
export type StatutAudio = 'recu' | 'attente_transcription' | 'transcription' | 'analyse' | 'termine' | 'erreur';

// Suggestions de l'IA : toujours à valider par une employée
export interface AnalyseIa {
  resume: string;
  langue: Langue | 'inconnue';
  motif: string;
  categorie_suggeree_id: number | null;
  points_a_suivre: string[];
  actions_suggerees: string[];
  fiabilite: 'bonne' | 'incertaine';
  remarque_fiabilite: string | null;
  simulee: boolean;
  fournisseur: string;
  basee_sur_transcription_simulee: boolean;
  nom_appelant?: string | null; // nom et numéro mentionnés dans l'appel (vérifiés dans la transcription)
  telephone?: string | null;
  champs_remplis?: string[]; // champs de la fiche remplis automatiquement, à vérifier
}

export interface Enregistrement {
  id: number;
  source: string;
  format: string;
  taille_octets: number;
  duree_secondes: string | null;
  statut: StatutAudio;
  erreur: string | null;
  fournisseur_transcription: string | null;
  transcription_simulee: number | null;
  analyse_ia: AnalyseIa | null;
  cree_le: string;
}

export interface ImportAudio {
  id: number;
  appel_id: number;
  format: string;
  taille_octets: number;
  duree_secondes: string | null;
  statut: StatutAudio;
  erreur: string | null;
  transcription_simulee: number | null;
  cree_le: string;
  nom_appelant: string | null;
  recu_le: string;
  direction: 'entrant' | 'sortant' | null;
  importe_par: string | null;
}

export interface FicheAppel extends Appel {
  enregistrement: Enregistrement | null;
  notes: { id: number; type: 'note' | 'commentaire'; contenu: string; cree_le: string; auteur: string }[];
  suivis: { id: number; action: string; details: string | null; prochain_rappel_le: string | null; cree_le: string; auteur: string }[];
  historique: EvenementHistorique[];
}

export type TypeEvenement =
  | 'creation' | 'modification' | 'statut' | 'responsable' | 'note' | 'suivi'
  | 'cloture' | 'reouverture' | 'archivage' | 'consultation';

export interface EvenementHistorique {
  id: number;
  type_evenement: TypeEvenement;
  champ: string;
  ancienne_valeur: string | null;
  nouvelle_valeur: string | null;
  commentaire: string | null;
  cree_le: string;
  auteur: string | null;
}

export interface PageAppels {
  appels: Appel[];
  total: number;
  page: number;
  par_page: number;
}

export interface TableauDeBord {
  recus_aujourdhui: number;
  en_attente: number;
  a_rappeler: number;
  en_cours: number;
  termines: number;
  mes_suivis: number;
  activite: { type: TypeEvenement; appel_id: number; detail: string; valeur: string | null; auteur: string; nom_appelant: string | null; cree_le: string }[];
}

export interface Employe {
  id: number;
  nom_complet: string;
  courriel: string;
  role: Role;
  role_libelle: string;
  actif: number;
  derniere_connexion: string | null;
  suivis_ouverts: number;
}
