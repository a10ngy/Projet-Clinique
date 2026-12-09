import test from 'node:test';
import assert from 'node:assert/strict';
import { schemaAppel, schemaCloture, schemaFiltres, schemaModification } from '../src/modules/appels/appels.schemas.js';
import { calculerChangements, construireFiltres, effetSurCloture, statutChange } from '../src/modules/appels/appels.requetes.js';

const appelValide = {
  nom_appelant: '  Julie Test ',
  telephone: '819 555-0142',
  recu_le: '2026-11-18T09:14:00-05:00',
  categorie_id: 1,
  description: 'Souhaite un rendez-vous',
  langue: 'fr',
  boite_vocale_id: null,
  recu_par_id: 2,
  responsable_id: null,
  statut_id: 1,
};

test('un appel valide est nettoyé (espaces, téléphone, date UTC)', () => {
  const r = schemaAppel.safeParse(appelValide);
  assert.equal(r.success, true);
  assert.equal(r.data.nom_appelant, 'Julie Test');
  assert.equal(r.data.telephone, '+18195550142');
  assert.equal(r.data.recu_le, '2026-11-18 14:14:00');
  assert.equal(r.data.consigne_confidentialite, null);
});

test('champs invalides refusés avec un message en français', () => {
  const futur = new Date(Date.now() + 86_400_000).toISOString();
  const r = schemaAppel.safeParse({ ...appelValide, telephone: '123', langue: 'de', statut_id: null, recu_le: futur });
  const messages = Object.fromEntries(r.error.issues.map((i) => [i.path[0], i.message]));
  assert.equal(messages.telephone, 'Numéro invalide : 10 chiffres requis');
  assert.equal(messages.langue, 'Langue invalide');
  assert.equal(messages.statut_id, 'Statut requis');
  assert.equal(messages.recu_le, 'La date ne peut pas être dans le futur');
});

test('une modification exige la version lue (détection des conflits)', () => {
  assert.equal(schemaModification.safeParse({ statut_id: 2 }).success, false);
  assert.deepEqual(schemaModification.parse({ statut_id: 2, version: 4 }), { statut_id: 2, version: 4 });
});

test('filtres : valeurs par défaut et tri limité à une liste fixe', () => {
  assert.deepEqual(schemaFiltres.parse({}), { champ_date: 'recu_le', archives: '0', mes_suivis: '0', tri: 'recu_le', ordre: 'desc', page: 1 });
  assert.equal(schemaFiltres.safeParse({ tri: 'id; DROP TABLE appels' }).success, false);
});

test('recherche par numéro, par nom, et pagination', () => {
  const parNumero = construireFiltres(schemaFiltres.parse({ recherche: '819 555 01', page: '3' }), 7);
  assert.match(parNumero.where, /a\.telephone LIKE \?/);
  assert.equal(parNumero.valeurs[0], '%81955501%');
  assert.equal(parNumero.decalage, 50);

  const parNom = construireFiltres(schemaFiltres.parse({ recherche: 'Ju' }), 7);
  assert.doesNotMatch(parNom.where, /telephone/);
  assert.deepEqual(parNom.valeurs, ['%Ju%']);
});

test('« mes suivis » et archives filtrent correctement, sans valeur dans le texte SQL', () => {
  const f = construireFiltres(schemaFiltres.parse({ mes_suivis: '1', archives: '1', responsable: 'aucun', tri: 'statut', ordre: 'asc' }), 7);
  assert.match(f.where, /a\.archive_le IS NOT NULL/);
  assert.match(f.where, /a\.responsable_id IS NULL/);
  assert.deepEqual(f.valeurs, [7]);
  assert.equal(f.orderBy, 'ORDER BY s.ordre IS NULL, s.ordre ASC, a.id DESC');
});

test('historique : libellés lisibles et textes longs masqués', () => {
  const avant = { statut: 'Nouveau message', responsable: null, description: 'Texte A', telephone: '+18195550142' };
  const apres = { statut: 'À rappeler', responsable: 'Émile Équipe', description: 'Texte B', telephone: '+18195550142' };
  assert.deepEqual(calculerChangements(avant, apres), [
    { type: 'responsable', champ: 'Responsable', ancienne: null, nouvelle: 'Émile Équipe' },
    { type: 'statut', champ: 'Statut', ancienne: 'Nouveau message', nouvelle: 'À rappeler' },
    { type: 'modification', champ: 'Description', ancienne: '(texte précédent)', nouvelle: '(texte modifié)' },
  ]);
});

test('« Je rappelle » : seul un nouveau statut y met fin, pas une simple modification', () => {
  const avant = { statut_id: 2 };
  assert.equal(statutChange(avant, { statut_id: 3 }), true);
  assert.equal(statutChange(avant, { statut_id: 2, description: 'Texte corrigé' }), false);
  assert.equal(statutChange(avant, { description: 'Texte corrigé' }), false);
});

test('archives : dossiers principaux seulement, filtres par motif, catégorie et date de clôture', () => {
  const f = construireFiltres(schemaFiltres.parse({
    archives: '1', categorie: '2', motif_cloture: '3', champ_date: 'cloture_le',
    du: '2026-12-01T05:00:00.000Z', tri: 'cloture_le',
  }), 7);
  assert.match(f.where, /a\.dossier_id IS NULL/);
  assert.match(f.where, /a\.categorie_id = \? AND a\.motif_cloture_id = \? AND a\.cloture_le >= \?/);
  assert.deepEqual(f.valeurs, [2, 3, '2026-12-01 05:00:00']);
  assert.match(f.orderBy, /^ORDER BY a\.cloture_le IS NULL/);
  // Les appels actifs aussi excluent les appels rattachés à un dossier
  assert.match(construireFiltres(schemaFiltres.parse({}), 7).where, /a\.dossier_id IS NULL AND a\.archive_le IS NULL/);
});

test('clôture : un changement de statut clôture ou rouvre seulement en franchissant l’étape « terminé »', () => {
  assert.equal(effetSurCloture('en_cours', 'termine'), 'cloture');
  assert.equal(effetSurCloture('termine', 'rappel'), 'reouverture');
  assert.equal(effetSurCloture('termine', 'termine'), null);
  assert.equal(effetSurCloture('en_attente', 'en_cours'), null);
});

test('clôture : motif obligatoire, archivage automatique (pas de case à cocher)', () => {
  const r = schemaCloture.safeParse({ version: 3, statut_id: 10 });
  assert.equal(r.success, false);
  assert.equal(r.error.issues[0].message, 'Motif de clôture requis');
  assert.deepEqual(schemaCloture.parse({ version: 3, statut_id: 10, motif_cloture_id: 1, commentaire: '  ' }), {
    version: 3, statut_id: 10, motif_cloture_id: 1, commentaire: null,
  });
});
