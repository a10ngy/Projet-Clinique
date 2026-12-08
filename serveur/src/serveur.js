import { createServer } from 'node:http';
import { migrationsEnAttente } from '../scripts/migrations.js';
import { creerApp } from './app.js';
import { bd } from './config/bd.js';
import { reprendreTraitements } from './modules/audio/traitement.js';
import { initialiserTempsReel } from './temps-reel/socket.js';

// Un seul serveur HTTP pour l'API REST et pour Socket.IO
const serveurHttp = createServer(creerApp());
initialiserTempsReel(serveurHttp);

const hote = process.env.HOTE || '127.0.0.1';
const port = Number(process.env.PORT || 3001);
serveurHttp.listen(port, hote, () => {
  console.log(`API prête : http://${hote}:${port}/api/sante`);
  migrationsEnAttente((sql) => bd.query(sql)).then((attente) => {
    if (attente.length) console.warn(`⚠ Base pas à jour : ${attente.join(', ')}. Lancez « npm run bd:migrer ».`);
  });
  reprendreTraitements().catch((err) => console.error(`[audio] reprise impossible : ${err.code ?? err.message}`));
});
