# Intégrations (sources d'appels, transcription, IA)

Chaque morceau est indépendant et remplaçable.

**Sources.** Une source transforme ce qu'elle reçoit en fichier audio + informations d'appel, puis appelle `importerAudio()` dans `modules/audio/audio.service.js`. Ce service crée l'appel avec `creerAppel()`, enregistre le fichier dans `enregistrements_audio` et lance le traitement. La première source est l'import manuel du Centre de test audio (`iphone_import_manuel`). ComUnik deviendra une autre source qui appelle le même service : la transcription et l'IA n'auront pas à changer.

**`transcription/`.** Interface : `transcrire(cheminFichier, { format, typeMime })` renvoie `{ texte, simulee, fournisseur }`. Fournisseurs : `simule` (par défaut, aucun service appelé, texte marqué « SIMULÉE ») et `openai`. Choix avec `TRANSCRIPTION_FOURNISSEUR` dans `.env`.

**`ia/`.** Interface : `analyser(transcription, categories)`. La réponse est vérifiée dans `ia/index.js` (forme, catégorie existante, transcription trop courte). Les consignes du modèle sont dans `ia/consignes.js` : pas de diagnostic, rien d'inventé, fiabilité « incertaine » si besoin. Tout est présenté comme une suggestion à valider. Choix avec `IA_FOURNISSEUR`.

Pour ajouter un fournisseur : créer un fichier qui respecte l'interface et l'inscrire dans `FOURNISSEURS` du `index.js` correspondant.

Avant d'utiliser un vrai fournisseur avec de vraies données : documentation et autorisations du fournisseur, évaluation des facteurs relatifs à la vie privée (Loi 25, l'audio sort du Québec) et accord écrit de la clinique.
