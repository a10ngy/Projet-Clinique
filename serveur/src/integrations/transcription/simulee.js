// Mode SIMULÉ : aucun service n'est appelé et le fichier audio n'est pas écouté.
// Le texte le dit lui-même, et le champ « simulee » permet à l'interface d'afficher un avertissement.
export async function transcrire() {
  await new Promise((r) => setTimeout(r, 1500)); // laisse le temps de voir les statuts changer
  return {
    fournisseur: 'simulation',
    simulee: true,
    texte:
      '[TRANSCRIPTION SIMULÉE — ce texte ne provient PAS du fichier audio]\n' +
      'Bonjour, ceci est un message fictif de démonstration. Je souhaiterais prendre un rendez-vous ' +
      'la semaine prochaine, idéalement en après-midi. Merci de me rappeler.',
  };
}
