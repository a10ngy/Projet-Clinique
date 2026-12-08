// Reconnaît le VRAI format d'un fichier audio à partir de ses premiers octets (« signature »),
// sans se fier à son nom ni au type annoncé par le navigateur. Renvoie null si inconnu.

const FORMATS = {
  m4a: 'audio/mp4',
  mp4: 'audio/mp4',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  aac: 'audio/aac',
};

// Marques « ftyp » des conteneurs MP4 qui transportent de l'audio (iPhone : M4A, mp42, isom…)
const MARQUES_M4A = ['M4A ', 'M4B '];
const MARQUES_MP4 = ['mp41', 'mp42', 'isom', 'iso2', 'iso4', 'iso5', 'iso6', 'qt  ', 'MSNV', '3gp4', '3gp5', 'avc1'];

const texte = (octets, debut, fin) => String.fromCharCode(...octets.subarray(debut, fin));

export function detecterFormat(octets) {
  if (!octets || octets.length < 12) return null;
  let format = null;

  if (texte(octets, 4, 8) === 'ftyp') {
    const marque = texte(octets, 8, 12);
    if (MARQUES_M4A.includes(marque)) format = 'm4a';
    else if (MARQUES_MP4.includes(marque)) format = 'mp4';
  } else if (texte(octets, 0, 4) === 'RIFF' && texte(octets, 8, 12) === 'WAVE') {
    format = 'wav';
  } else if (texte(octets, 0, 3) === 'ID3') {
    format = 'mp3'; // MP3 avec étiquettes ID3
  } else if (octets[0] === 0xff && (octets[1] & 0xf6) === 0xf0) {
    format = 'aac'; // AAC brut (ADTS) : 1111 1111 1111 x00x
  } else if (octets[0] === 0xff && (octets[1] & 0xe0) === 0xe0 && (octets[1] & 0x06) !== 0) {
    format = 'mp3'; // trame MPEG audio sans étiquettes
  }

  return format ? { format, typeMime: FORMATS[format] } : null;
}
