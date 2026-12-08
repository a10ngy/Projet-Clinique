import test from 'node:test';
import assert from 'node:assert/strict';
import { detecterFormat } from '../src/modules/audio/detecter-format.js';
import { schemaImport } from '../src/modules/audio/audio.schemas.js';
import { analyserTranscription, verifierIdentite } from '../src/integrations/ia/index.js';

const octets = (debut) => Buffer.concat([Buffer.from(debut, 'binary'), Buffer.alloc(32)]);

test('le vrai format est reconnu par la signature, pas par le nom', () => {
  assert.equal(detecterFormat(octets('\0\0\0\x20ftypM4A ')).format, 'm4a');
  assert.equal(detecterFormat(octets('\0\0\0\x18ftypmp42')).format, 'mp4');
  assert.equal(detecterFormat(octets('RIFF\0\0\0\0WAVEfmt ')).format, 'wav');
  assert.equal(detecterFormat(octets('ID3\x04')).format, 'mp3');
  assert.equal(detecterFormat(octets('\xff\xfb\x90\x64')).format, 'mp3');
  assert.equal(detecterFormat(octets('\xff\xf1\x50\x80')).format, 'aac');
  assert.equal(detecterFormat(octets('%PDF-1.7')), null);
  assert.equal(detecterFormat(octets('<html><body>')), null);
});

const importValide = { recu_le: new Date(Date.now() - 60_000).toISOString(), direction: 'entrant', test_autorise: true };

test('un import est accepté sans numéro ni nom', () => {
  const r = schemaImport.safeParse(importValide);
  assert.ok(r.success);
  assert.equal(r.data.telephone, null);
  assert.equal(r.data.nom_appelant, null);
});

test('un import exige la confirmation de test et refuse un numéro invalide', () => {
  const r = schemaImport.safeParse({ ...importValide, test_autorise: false, telephone: '123' });
  assert.ok(!r.success);
  const champs = r.error.issues.map((i) => i.path[0]);
  assert.ok(champs.includes('test_autorise'));
  assert.ok(champs.includes('telephone'));
});

test('une transcription vide n’est pas envoyée à l’IA et reste « incertaine »', async () => {
  const analyse = await analyserTranscription('  ', [{ id: 1, libelle: 'Autre' }]);
  assert.equal(analyse.fiabilite, 'incertaine');
  assert.equal(analyse.categorie_suggeree_id, null);
});

test('le mode simulé est clairement identifié', async () => {
  const analyse = await analyserTranscription('Bonjour, je voudrais annuler mon rendez-vous de jeudi.', [{ id: 2, libelle: 'Annulation' }]);
  assert.equal(analyse.simulee, true);
  assert.match(analyse.resume, /SIMULÉE/);
});

const transcription = 'Bonjour, je m’appelle Léa Démo. Je voudrais un rendez-vous. Mon numéro est le 8 19 555 01 42.';

test('le nom et le numéro dits dans l’appel sont gardés, même dictés en morceaux', () => {
  const r = verifierIdentite({ nom_appelant: 'Léa Demo', telephone: '8195550142' }, transcription);
  assert.equal(r.nom_appelant, 'Léa Demo');
  assert.equal(r.telephone, '+18195550142');
});

test('un nom ou un numéro absent de la transcription est rejeté (invention de l’IA)', () => {
  const r = verifierIdentite({ nom_appelant: 'Julie Tremblay', telephone: '8195559999' }, transcription);
  assert.equal(r.nom_appelant, null);
  assert.equal(r.telephone, null);
});
