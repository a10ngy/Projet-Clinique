export class ErreurApi extends Error {
  statut: number;
  champs: Record<string, string>;
  details: Record<string, unknown>;

  constructor(message: string, statut: number, champs?: Record<string, string>, details?: Record<string, unknown>) {
    super(message);
    this.statut = statut;
    this.champs = champs ?? {};
    this.details = details ?? {};
  }
}

// Point d'entrée unique vers l'API. Le cookie de session suit automatiquement (même adresse).
export async function api<T = unknown>(chemin: string, methode = 'GET', corps?: unknown): Promise<T> {
  const reponse = await fetch(`/api${chemin}`, {
    method: methode,
    headers: corps === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: corps === undefined ? undefined : JSON.stringify(corps),
  });
  const donnees = await reponse.json().catch(() => ({}));
  if (reponse.status === 401 && chemin !== '/auth/connexion') window.dispatchEvent(new Event('session-expiree'));
  if (!reponse.ok) {
    throw new ErreurApi(donnees.erreur ?? `Le serveur ne répond pas (${reponse.status})`, reponse.status, donnees.champs, donnees.details);
  }
  return donnees as T;
}

// Construit « ?a=1&b=2 » en ignorant les valeurs vides
export function versRequete(parametres: Record<string, string | number | undefined>) {
  const p = new URLSearchParams();
  for (const [cle, valeur] of Object.entries(parametres)) {
    if (valeur !== undefined && valeur !== '') p.set(cle, String(valeur));
  }
  const texte = p.toString();
  return texte ? `?${texte}` : '';
}

// Envoi d'un fichier audio avec progression et annulation (fetch ne donne pas la progression d'envoi).
// Le fichier part seul dans le corps ; les informations de l'appel voyagent dans un en-tête.
export function envoyerAudio<T>(fichier: File, infos: Record<string, unknown>, onProgression: (pourcentage: number) => void) {
  const requete = new XMLHttpRequest();
  const promesse = new Promise<T>((resoudre, rejeter) => {
    requete.open('POST', '/api/audio');
    requete.setRequestHeader('Content-Type', 'application/octet-stream');
    requete.setRequestHeader('X-Infos-Appel', encodeURIComponent(JSON.stringify(infos)));
    requete.upload.onprogress = (e) => e.lengthComputable && onProgression(Math.round((e.loaded / e.total) * 100));
    requete.onload = () => {
      let donnees: Record<string, unknown> = {};
      try {
        donnees = JSON.parse(requete.responseText);
      } catch { /* réponse vide */ }
      if (requete.status === 401) window.dispatchEvent(new Event('session-expiree'));
      if (requete.status >= 200 && requete.status < 300) return resoudre(donnees as T);
      rejeter(new ErreurApi(
        (donnees.erreur as string) ?? `Le serveur ne répond pas (${requete.status})`,
        requete.status,
        donnees.champs as Record<string, string>,
        donnees.details as Record<string, unknown>,
      ));
    };
    requete.onerror = () => rejeter(new ErreurApi('Connexion au serveur perdue pendant l’envoi', 0));
    requete.onabort = () => rejeter(new ErreurApi('Import annulé', 0));
    requete.send(fichier);
  });
  return { promesse, annuler: () => requete.abort() };
}
