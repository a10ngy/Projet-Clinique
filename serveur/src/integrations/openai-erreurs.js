// Traduit les erreurs d'OpenAI en messages clairs (sans jamais afficher la clé ni le contenu de l'appel)
export async function messageErreurOpenai(reponse, service) {
  const code = await reponse.json().then((d) => d?.error?.code ?? d?.error?.type).catch(() => null);
  if (code === 'insufficient_quota') return 'Crédits OpenAI épuisés : ajoutez des crédits dans Billing sur platform.openai.com';
  if (reponse.status === 401) return 'Clé OpenAI refusée : vérifiez OPENAI_CLE_API dans .env, puis redémarrez le serveur';
  if (reponse.status === 429) return 'Trop de requêtes vers OpenAI : attendez une minute, puis relancez';
  if (reponse.status === 400) return `${service} a refusé ce fichier (format ou contenu non pris en charge)`;
  return `${service} a répondu ${reponse.status}`;
}
