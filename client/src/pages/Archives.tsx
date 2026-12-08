import { useEffect, useState } from 'react';
import { api, versRequete } from '../api/client';
import type { PageAppels } from '../api/types';
import { Icone } from '../composants/Icones';
import { Alerte, Champ, EntetePage } from '../composants/Interface';
import { TableauAppels } from '../composants/TableauAppels';
import { useReferences } from '../contexte/References';
import { useRoute } from '../routeur';
import { useTempsReel } from '../temps-reel';
import { debutJourneeIso, finJourneeIso } from '../utils/format';

const FILTRES_DEFAUT = {
  recherche: '', categorie: '', responsable: '', motif_cloture: '', boite: '', statut: '',
  champ_date: 'cloture_le', du: '', au: '', tri: 'cloture_le', ordre: 'desc', page: '1',
};
type Filtres = typeof FILTRES_DEFAUT;
const TRI_CROISSANT = ['nom_appelant', 'responsable'];

// Dossiers clôturés et archivés. Consultable par toutes les employées connectées (permission appels:voir).
export function Archives() {
  const { statuts, categories, motifs_cloture, boites, employes } = useReferences();
  const { chemin, recherche, naviguer } = useRoute();
  const filtres: Filtres = { ...FILTRES_DEFAUT, ...Object.fromEntries(new URLSearchParams(recherche)) };
  const [donnees, setDonnees] = useState<PageAppels | null>(null);
  const [erreur, setErreur] = useState('');
  const [plusDeFiltres, setPlusDeFiltres] = useState(false);

  const requeteApi = versRequete({
    ...filtres,
    archives: '1',
    du: filtres.du && debutJourneeIso(filtres.du),
    au: filtres.au && finJourneeIso(filtres.au),
  });

  const charger = () =>
    api<PageAppels>(`/appels${requeteApi}`)
      .then((d) => {
        setDonnees(d);
        setErreur('');
      })
      .catch((e: Error) => setErreur(e.message));

  useEffect(() => {
    const minuterie = setTimeout(charger, 250);
    return () => clearTimeout(minuterie);
  }, [requeteApi]);
  useTempsReel(['appel:modifie'], charger);

  const changer = (nouveaux: Partial<Filtres>) =>
    naviguer(`${chemin}${versRequete({ ...filtres, page: '1', ...nouveaux })}`, true);
  const valeur = (cle: keyof Filtres) => ({
    value: filtres[cle],
    onChange: (e: { target: { value: string } }) => changer({ [cle]: e.target.value } as Partial<Filtres>),
  });
  const trier = (colonne: string) =>
    colonne === filtres.tri
      ? changer({ ordre: filtres.ordre === 'asc' ? 'desc' : 'asc' })
      : changer({ tri: colonne, ordre: TRI_CROISSANT.includes(colonne) ? 'asc' : 'desc' });

  return (
    <>
      <EntetePage
        surtitre="Registre"
        titre="Archives"
        description="Les dossiers réglés et clôturés. Ouvrez un dossier pour consulter son historique complet ou le rouvrir."
      />

      <form className="filtres" role="search" onSubmit={(e) => e.preventDefault()}>
        <Champ etiquette="Rechercher">
          <span className="champ-avec-icone">
            <Icone nom="recherche" taille={16} />
            <input type="search" placeholder="Nom ou numéro de téléphone" {...valeur('recherche')} />
          </span>
        </Champ>
        <button type="button" className="bouton bouton-secondaire bouton-filtres" onClick={() => setPlusDeFiltres(!plusDeFiltres)} aria-expanded={plusDeFiltres}>
          <Icone nom="filtre" taille={15} /> {plusDeFiltres ? 'Moins de filtres' : 'Plus de filtres'}
        </button>
        <div className={`filtres-avances ${plusDeFiltres ? 'ouvert' : ''}`}>
          <Champ etiquette="Motif de l’appel">
            <select {...valeur('categorie')}>
              <option value="">Tous</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.libelle}</option>)}
            </select>
          </Champ>
          <Champ etiquette="Intervenante">
            <select {...valeur('responsable')}>
              <option value="">Toutes</option>
              <option value="aucun">Aucune</option>
              {employes.map((u) => <option key={u.id} value={u.id}>{u.nom_complet}</option>)}
            </select>
          </Champ>
          <Champ etiquette="Motif de clôture">
            <select {...valeur('motif_cloture')}>
              <option value="">Tous</option>
              {motifs_cloture.map((m) => <option key={m.id} value={m.id}>{m.libelle}</option>)}
            </select>
          </Champ>
          <Champ etiquette="Boîte vocale">
            <select {...valeur('boite')}>
              <option value="">Toutes</option>
              {boites.map((b) => <option key={b.id} value={b.id}>{b.nom}</option>)}
            </select>
          </Champ>
          <Champ etiquette="Statut final">
            <select {...valeur('statut')}>
              <option value="">Tous</option>
              {statuts.filter((s) => s.groupe === 'termine').map((s) => <option key={s.id} value={s.id}>{s.libelle}</option>)}
            </select>
          </Champ>
          <Champ etiquette="Dates selon">
            <select {...valeur('champ_date')}>
              <option value="cloture_le">La clôture</option>
              <option value="recu_le">Le premier appel</option>
            </select>
          </Champ>
          <Champ etiquette="Du">
            <input type="date" {...valeur('du')} />
          </Champ>
          <Champ etiquette="Au">
            <input type="date" {...valeur('au')} />
          </Champ>
          <button type="button" className="bouton bouton-fantome" onClick={() => naviguer(chemin, true)}>
            <Icone nom="fermer" taille={15} /> Effacer les filtres
          </button>
        </div>
      </form>

      {erreur && <Alerte type="erreur">{erreur}</Alerte>}
      <TableauAppels
        variante="archives"
        donnees={donnees}
        tri={filtres.tri}
        ordre={filtres.ordre === 'asc' ? 'asc' : 'desc'}
        onTri={trier}
        onPage={(page) => changer({ page: String(page) })}
      />
    </>
  );
}
