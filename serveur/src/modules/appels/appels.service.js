import { bd } from '../../config/bd.js';
import { peut, peutModifierAppel } from '../../securite/permissions.js';
import { diffuser, notifierUtilisateur } from '../../temps-reel/socket.js';
import { erreurHttp } from '../../utils/http.js';
import { ajouterEvenements, journaliserConsultation, lireHistorique } from '../historique/historique.js';
import { lireParametre } from '../parametres/parametres.routes.js';
import { calculerChangements, construireFiltres, effetSurCloture, SQL_DERNIERE_ACTIVITE, statutChange } from './appels.requetes.js';
import { LIBELLES_ACTIONS } from './appels.schemas.js';

const SELECT_APPEL = `
  SELECT a.id, a.dossier_id, a.nom_appelant, a.telephone, a.recu_le, a.description, a.langue, a.direction, a.consigne_confidentialite,
         a.categorie_id, c.libelle AS categorie, a.boite_vocale_id, b.nom AS boite_vocale,
         a.recu_par_id, rp.nom_complet AS recu_par, a.responsable_id, r.nom_complet AS responsable,
         a.statut_id, s.libelle AS statut, s.couleur AS statut_couleur, s.groupe AS statut_groupe,
         a.rappel_par_id, rap.nom_complet AS rappel_par, a.rappel_depuis, a.archive_le, a.version,
         a.cloture_le, a.motif_cloture_id, mc.libelle AS motif_cloture, a.rouvert_le,
         ${SQL_DERNIERE_ACTIVITE} AS derniere_activite,
         a.cree_le, a.modifie_le, mp.nom_complet AS modifie_par,
         a.fournisseur_externe, a.transcription, a.resume_ia, a.langue_detectee
  FROM appels a
  JOIN statuts s ON s.id = a.statut_id
  LEFT JOIN categories c ON c.id = a.categorie_id
  LEFT JOIN boites_vocales b ON b.id = a.boite_vocale_id
  LEFT JOIN utilisateurs rp ON rp.id = a.recu_par_id
  LEFT JOIN utilisateurs r ON r.id = a.responsable_id
  LEFT JOIN utilisateurs rap ON rap.id = a.rappel_par_id
  LEFT JOIN utilisateurs mp ON mp.id = a.modifie_par_id
  LEFT JOIN motifs_cloture mc ON mc.id = a.motif_cloture_id`;

const CHAMPS_MODIFIABLES = ['nom_appelant', 'telephone', 'recu_le', 'categorie_id', 'description', 'langue', 'direction',
  'consigne_confidentialite', 'boite_vocale_id', 'recu_par_id', 'responsable_id', 'statut_id'];

// Le changement et son inscription à l'historique réussissent ou échouent ensemble
async function enTransaction(travail) {
  const connexion = await bd.getConnection();
  try {
    await connexion.beginTransaction();
    const resultat = await travail(connexion);
    await connexion.commit();
    return resultat;
  } catch (err) {
    await connexion.rollback();
    throw err;
  } finally {
    connexion.release();
  }
}

export async function listerAppels(filtres, utilisateurId) {
  const f = construireFiltres(filtres, utilisateurId);
  const [[[{ total }]], [appels]] = await Promise.all([
    bd.query(`SELECT COUNT(*) AS total FROM appels a JOIN statuts s ON s.id = a.statut_id ${f.where}`, f.valeurs),
    bd.query(`${SELECT_APPEL} ${f.where} ${f.orderBy} LIMIT ? OFFSET ?`, [...f.valeurs, f.limite, f.decalage]),
  ]);
  return { appels, total: Number(total), page: filtres.page, par_page: f.limite };
}

export async function chargerAppel(id, executeur = bd) {
  const [[appel]] = await executeur.query(`${SELECT_APPEL} WHERE a.id = ?`, [id]);
  if (!appel) throw erreurHttp(404, 'Appel introuvable');
  return appel;
}

async function lireStatut(id, executeur = bd) {
  const [[statut]] = await executeur.query('SELECT id, libelle, groupe, actif FROM statuts WHERE id = ?', [id]);
  if (!statut) throw erreurHttp(400, 'Statut inconnu');
  return statut;
}

// Fiche complète : l'appel, ses notes, ses actions de suivi, son historique et son audio éventuel
export async function obtenirFiche(id, utilisateur) {
  const appel = await chargerAppel(id);
  if ((await lireParametre('journaliser_consultations')) === '1') await journaliserConsultation(id, utilisateur.id);
  const [[notes], [suivis], historique, [[enregistrement]]] = await Promise.all([
    bd.query(`SELECT n.id, n.type, n.contenu, n.cree_le, u.nom_complet AS auteur
              FROM notes_appel n JOIN utilisateurs u ON u.id = n.auteur_id WHERE n.appel_id = ? ORDER BY n.id DESC`, [id]),
    bd.query(`SELECT su.id, su.action, su.details, su.prochain_rappel_le, su.cree_le, u.nom_complet AS auteur
              FROM suivis su JOIN utilisateurs u ON u.id = su.utilisateur_id WHERE su.appel_id = ? ORDER BY su.id DESC`, [id]),
    lireHistorique(id),
    bd.query(`SELECT id, source, format, taille_octets, duree_secondes, statut, erreur, fournisseur_transcription,
                     transcription_simulee, analyse_ia, cree_le
              FROM enregistrements_audio WHERE appel_id = ?`, [id]),
  ]);
  if (enregistrement && typeof enregistrement.analyse_ia === 'string') enregistrement.analyse_ia = JSON.parse(enregistrement.analyse_ia); // MariaDB
  return { ...appel, notes, suivis, historique, enregistrement: enregistrement ?? null };
}

// utilisateur = null pour une future intégration (ex. ComUnik) : l'appel arrive alors sans créateur humain
export async function creerAppel(donnees, utilisateur) {
  const id = await enTransaction(async (cx) => {
    const statut = await lireStatut(donnees.statut_id, cx);
    const [resultat] = await cx.query('INSERT INTO appels SET ?', [{ ...donnees, cree_par_id: utilisateur?.id ?? null }]);
    const evenements = [{ type: 'creation', champ: 'Création', nouvelle: 'Appel enregistré' }];
    // Un appel enregistré directement comme « terminé » est clôturé tout de suite (NOW() : heure UTC de MySQL)
    if (statut.groupe === 'termine') {
      await cx.query('UPDATE appels SET cloture_le = NOW() WHERE id = ?', [resultat.insertId]);
      evenements.push({ type: 'cloture', champ: 'Clôture', nouvelle: 'Clôturé dès l’enregistrement' });
    }
    await ajouterEvenements(resultat.insertId, utilisateur?.id ?? null, evenements, cx);
    return resultat.insertId;
  });
  diffuser('appel:cree', { id });
  if (donnees.responsable_id && donnees.responsable_id !== utilisateur?.id) {
    notifierUtilisateur(donnees.responsable_id, 'suivi:attribue', { id });
  }
  return chargerAppel(id);
}

function conflit(appel) {
  const qui = appel.modifie_par ?? 'une autre personne';
  return erreurHttp(409, `Cet appel vient d’être modifié par ${qui}. Rechargez la fiche pour voir la version à jour.`, {
    version: appel.version,
  });
}

function verifierModifiable(appel, utilisateur) {
  if (appel.archive_le) throw erreurHttp(409, 'Ce dossier est archivé. Rouvrez-le avant de le modifier.');
  if (!peutModifierAppel(utilisateur, appel)) throw erreurHttp(403, 'Seule la personne responsable ou la réception peut modifier cet appel');
}

export async function modifierAppel(id, { version, ...changements }, utilisateur) {
  const resultat = await enTransaction(async (cx) => {
    const avant = await chargerAppel(id, cx);
    verifierModifiable(avant, utilisateur);
    if (avant.version !== version) throw conflit(avant);

    const colonnes = CHAMPS_MODIFIABLES.filter((c) => changements[c] !== undefined);
    if (!colonnes.length) return { avant, apres: avant };

    // Un nouveau statut termine le « Je rappelle » en cours, et peut clôturer ou rouvrir le dossier
    const extras = [];
    let effet = null;
    if (statutChange(avant, changements)) {
      extras.push('rappel_par_id = NULL', 'rappel_depuis = NULL');
      effet = effetSurCloture(avant.statut_groupe, (await lireStatut(changements.statut_id, cx)).groupe);
      if (effet === 'cloture') extras.push('cloture_le = NOW()');
      if (effet === 'reouverture') extras.push('cloture_le = NULL', 'motif_cloture_id = NULL', 'rouvert_le = NOW()');
    }

    const [maj] = await cx.query(
      `UPDATE appels SET ${[...colonnes.map((c) => `${c} = ?`), ...extras].join(', ')},
         version = version + 1, modifie_par_id = ? WHERE id = ? AND version = ?`,
      [...colonnes.map((c) => changements[c]), utilisateur.id, id, version],
    );
    if (maj.affectedRows === 0) throw conflit(await chargerAppel(id, cx)); // modifié entre la lecture et l'écriture

    const apres = await chargerAppel(id, cx);
    const evenements = calculerChangements(avant, apres);
    if (effet === 'cloture') evenements.push({ type: 'cloture', champ: 'Clôture', nouvelle: 'Dossier clôturé (sans motif précisé)' });
    if (effet === 'reouverture') evenements.push({ type: 'reouverture', champ: 'Réouverture', ancienne: 'Clôturé', nouvelle: 'Dossier rouvert' });
    await ajouterEvenements(id, utilisateur.id, evenements, cx);
    return { avant, apres };
  });

  const { avant, apres } = resultat;
  if (apres === avant) return apres;
  diffuser('appel:modifie', { id, version: apres.version });
  if (apres.responsable_id && apres.responsable_id !== avant.responsable_id && apres.responsable_id !== utilisateur.id) {
    notifierUtilisateur(apres.responsable_id, 'suivi:attribue', { id });
  }
  return apres;
}

// Clôture avec motif (et archivage immédiat si demandé et permis)
export async function cloturerDossier(id, { version, statut_id, motif_cloture_id, commentaire, archiver }, utilisateur) {
  const apres = await enTransaction(async (cx) => {
    const avant = await chargerAppel(id, cx);
    verifierModifiable(avant, utilisateur);
    if (archiver && !peut(utilisateur.role, 'appels:archiver')) throw erreurHttp(403, 'Vous ne pouvez pas archiver un dossier');
    if (avant.version !== version) throw conflit(avant);
    if (avant.cloture_le) throw erreurHttp(409, 'Ce dossier est déjà clôturé.');

    const statut = await lireStatut(statut_id, cx);
    if (statut.groupe !== 'termine' || !statut.actif) throw erreurHttp(400, 'Choisissez un statut de l’étape « Terminé »');
    const [[motif]] = await cx.query('SELECT libelle FROM motifs_cloture WHERE id = ? AND actif = 1', [motif_cloture_id]);
    if (!motif) throw erreurHttp(400, 'Motif de clôture inconnu');

    const [maj] = await cx.query(
      `UPDATE appels SET statut_id = ?, motif_cloture_id = ?, cloture_le = NOW(), rappel_par_id = NULL, rappel_depuis = NULL,
         archive_le = ${archiver ? 'NOW()' : 'NULL'}, version = version + 1, modifie_par_id = ?
       WHERE id = ? AND version = ?`,
      [statut_id, motif_cloture_id, utilisateur.id, id, version],
    );
    if (maj.affectedRows === 0) throw conflit(await chargerAppel(id, cx));

    const resultat = await chargerAppel(id, cx);
    const evenements = [
      ...calculerChangements(avant, resultat),
      { type: 'cloture', champ: 'Clôture', nouvelle: motif.libelle, commentaire },
    ];
    if (archiver) evenements.push({ type: 'archivage', champ: 'Archivage', nouvelle: 'Archivé' });
    await ajouterEvenements(id, utilisateur.id, evenements, cx);
    return resultat;
  });
  diffuser('appel:modifie', { id, version: apres.version });
  return apres;
}

export async function archiverDossier(id, utilisateur) {
  await enTransaction(async (cx) => {
    const appel = await chargerAppel(id, cx);
    if (appel.archive_le) throw erreurHttp(409, 'Ce dossier est déjà archivé.');
    if (appel.statut_groupe !== 'termine') throw erreurHttp(400, 'Seul un dossier clôturé peut être archivé');
    await cx.query(
      `UPDATE appels SET archive_le = NOW(), cloture_le = COALESCE(cloture_le, NOW()), version = version + 1, modifie_par_id = ?
       WHERE id = ?`,
      [utilisateur.id, id],
    );
    await ajouterEvenements(id, utilisateur.id, [{ type: 'archivage', champ: 'Archivage', nouvelle: 'Archivé' }], cx);
  });
  diffuser('appel:modifie', { id });
}

// Le dossier redevient actif (étape « en cours ») ; notes, suivis et historique sont conservés tels quels
export async function rouvrirDossier(id, { commentaire }, utilisateur) {
  const apres = await enTransaction(async (cx) => {
    const avant = await chargerAppel(id, cx);
    if (!avant.archive_le && !avant.cloture_le && avant.statut_groupe !== 'termine') throw erreurHttp(409, 'Ce dossier est déjà actif.');
    const autorise = avant.archive_le ? peut(utilisateur.role, 'appels:archiver') : peutModifierAppel(utilisateur, avant);
    if (!autorise) throw erreurHttp(403, 'Vous ne pouvez pas rouvrir ce dossier');

    const [[statut]] = await cx.query(
      `SELECT id FROM statuts WHERE actif = 1 AND groupe IN ('en_cours', 'en_attente')
       ORDER BY groupe = 'en_cours' DESC, ordre, id LIMIT 1`,
    );
    if (!statut) throw erreurHttp(400, 'Aucun statut actif « en cours » ou « en attente » : vérifiez les paramètres');

    await cx.query(
      `UPDATE appels SET archive_le = NULL, cloture_le = NULL, motif_cloture_id = NULL, rouvert_le = NOW(), statut_id = ?,
         version = version + 1, modifie_par_id = ? WHERE id = ?`,
      [statut.id, utilisateur.id, id],
    );
    const resultat = await chargerAppel(id, cx);
    await ajouterEvenements(id, utilisateur.id, [
      { type: 'reouverture', champ: 'Réouverture', ancienne: avant.archive_le ? 'Archivé' : 'Clôturé', nouvelle: 'Dossier rouvert', commentaire },
      ...calculerChangements(avant, resultat),
    ], cx);
    return resultat;
  });
  diffuser('appel:modifie', { id, version: apres.version });
  return apres;
}

async function verifierActif(id, executeur) {
  const appel = await chargerAppel(id, executeur);
  if (appel.archive_le) throw erreurHttp(409, 'Ce dossier est archivé. Rouvrez-le pour y ajouter quelque chose.');
  return appel;
}

// Le texte de la note reste dans notes_appel : l'historique note seulement qu'elle a été ajoutée
export async function ajouterNote(id, { type, contenu }, utilisateur) {
  await enTransaction(async (cx) => {
    await verifierActif(id, cx);
    await cx.query('INSERT INTO notes_appel (appel_id, auteur_id, type, contenu) VALUES (?, ?, ?, ?)', [id, utilisateur.id, type, contenu]);
    await ajouterEvenements(id, utilisateur.id, [
      { type: 'note', champ: 'Note', nouvelle: type === 'note' ? 'Note interne ajoutée' : 'Commentaire ajouté' },
    ], cx);
  });
  diffuser('appel:activite', { id });
}

// Toute action de suivi autre que « rappel en cours » libère le « Je rappelle »
export async function ajouterSuivi(id, { action, details, prochain_rappel_le }, utilisateur, executeur = null) {
  const travail = async (cx) => {
    await verifierActif(id, cx);
    await cx.query(
      'INSERT INTO suivis (appel_id, utilisateur_id, action, details, prochain_rappel_le) VALUES (?, ?, ?, ?, ?)',
      [id, utilisateur.id, action, details, prochain_rappel_le ?? null],
    );
    if (action !== 'rappel_en_cours') await cx.query('UPDATE appels SET rappel_par_id = NULL, rappel_depuis = NULL WHERE id = ?', [id]);
    await ajouterEvenements(id, utilisateur.id, [
      { type: 'suivi', champ: 'Action de suivi', nouvelle: LIBELLES_ACTIONS[action], commentaire: details },
    ], cx);
  };
  await (executeur ? travail(executeur) : enTransaction(travail));
  diffuser('appel:activite', { id });
}

// « Je rappelle » : avertit si quelqu'un d'autre rappelle déjà, sans bloquer si la personne confirme
export async function prendreRappel(id, forcer, utilisateur) {
  await enTransaction(async (cx) => {
    const appel = await verifierActif(id, cx);
    if (appel.rappel_par_id && appel.rappel_par_id !== utilisateur.id && !forcer) {
      throw erreurHttp(409, `${appel.rappel_par} rappelle déjà cette personne.`, { rappel_par: appel.rappel_par, rappel_depuis: appel.rappel_depuis });
    }
    await cx.query('UPDATE appels SET rappel_par_id = ?, rappel_depuis = NOW() WHERE id = ?', [utilisateur.id, id]);
    await ajouterSuivi(id, { action: 'rappel_en_cours', details: null }, utilisateur, cx);
  });
}

export async function libererRappel(id, utilisateur) {
  await bd.query('UPDATE appels SET rappel_par_id = NULL, rappel_depuis = NULL WHERE id = ? AND rappel_par_id = ?', [id, utilisateur.id]);
  diffuser('appel:activite', { id });
}
