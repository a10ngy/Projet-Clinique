// Mode SIMULÉ : aucun modèle d'IA n'est appelé. Le résultat le dit clairement.
export async function analyser() {
  await new Promise((r) => setTimeout(r, 1000));
  return {
    resume: '[ANALYSE SIMULÉE] Aucun modèle d’IA n’a été appelé. Ce résumé sert seulement à tester l’affichage.',
    langue: 'inconnue',
    motif: 'Non déterminé (mode simulé)',
    categorie_suggeree_id: null,
    points_a_suivre: ['Exemple de point à suivre (simulé)'],
    actions_suggerees: ['Écouter l’enregistrement original.'],
    fiabilite: 'incertaine',
    remarque_fiabilite: 'Analyse simulée : ne reflète pas le contenu de l’appel.',
    nom_appelant: null, // le mode simulé ne remplit jamais la fiche
    telephone: null,
  };
}
