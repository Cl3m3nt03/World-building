# ADR 0021 — Onglets de documents

- **Statut** : proposé (2026-11-28)
- **Contexte** : #592, retour de test (« garder plusieurs documents ouverts en onglets, avec un « + » pour en ajouter »), roadmap V2-M4 (« onglets de documents et panneaux côte à côte »), ADR 0003, 0005, 0012, #583, #586, #604

## Contexte

### La coque aujourd'hui

- **Routage** : TanStack Router, historique en *hash*, routes en code (`src/app/router.tsx`). Un document ouvert **est** une URL : `/world/$worldId/world/card/$cardId`, `…/map/$mapId`, `…/graph/…`, `…/tree/…`, `…/canvas/…`, `…/timeline/…` (`documentRoute`, `src/lib/documentRoute.ts`). Chaque route attend ses données (`ready()`) : la page précédente reste à l'écran jusqu'à ce que la suivante soit prête.
- **Onglets de la coque** : Home, World, Wiki, Quill, pilotés par l'URL (`WorldLayout`, `TopBar`). Depuis #583, un clic sur World depuis un document ramène à l'accueil de World. Revenir de Wiki à World ramène aussi à son accueil : le document ouvert avant est perdu.
- **World** : la sidebar redimensionnable (`react-resizable-panels`) et **un seul** document au centre (`WorldWorkspace`). Il n'y a ni panneaux côte à côte ni historique propre à World : seul le wiki a un bouton « Retour » (`router.history.back()`).
- **dockview** (`dockview-react` 8.4, MIT) est déjà une dépendance, mais seulement dans le panneau « Monde » de Quill (`src/features/quill/panel/WorldPanel.tsx`) : des onglets de fiches et de maps à côté du texte, sa disposition gardée par histoire (`writing_panel.layout`, le `toJSON()` de dockview).
- **Enregistrements** : un éditeur enregistre quand on le quitte (`useSaveOnLeave`, `src/lib/pendingSaves.ts`) et avant la fermeture du monde (`flushPendingSaves`). Le texte part dans le cache dès le début de l'enregistrement, et un chargement attend les enregistrements en cours du même document (`src/lib/contentSaves.ts`, #586). Changer de route démonte l'éditeur, donc enregistre.
- **Corbeille** : mettre à la corbeille le document ouvert ramène à l'accueil de World ; « Annuler » (#604) le rouvre.
- **État d'interface** d'un monde : `world.db`, table `ui_state` (ADR 0005), lu avec tolérance et borné par le Rust. Seule la clé `sidebar` existe.

### Ce que demande le retour de test

Garder plusieurs documents ouverts, passer de l'un à l'autre sans perdre sa place, en ajouter avec un « + ». L'issue demande aussi : fermer, réordonner, Ctrl+Tab et Ctrl+W, onglets retrouvés à la réouverture du monde.

## Options

### A. Une barre d'onglets à nous, chaque onglet retient une URL

Un **espace de travail** (store Zustand, persisté par le Rust dans `ui_state`) tient la liste des onglets ouverts. L'onglet actif est **la route courante** ; un onglet inactif ne garde que son adresse (genre et identifiant du document). Changer d'onglet, c'est naviguer. Seul le document de l'onglet actif est monté.

- **Effort** : moyen. Une barre d'onglets (liste d'onglets ARIA, glisser avec dnd-kit déjà présent), le store, la persistance, les raccourcis, et les règles d'ouverture.
- **Risque** : faible. Tout ce qui repose sur l'URL reste vrai : chargement avant affichage, transitions de page, annonce au lecteur d'écran, titre de la fenêtre, liens des mentions, mise en évidence dans la sidebar, préchargement au survol, enregistrement en quittant (#586).
- **Performance** : une seule page montée, comme aujourd'hui. Revenir sur un onglet recharge sa page depuis le cache de TanStack Query : quasi instantané pour un document déjà vu.
- **Limite** : un onglet qu'on quitte perd ce qui n'est pas enregistré dans le document : position de défilement d'une fiche, sélection, historique Ctrl+Z de la map ou de la frise, cadrage de la map et zoom de la frise (aujourd'hui recalculés à chaque ouverture, comme quand on change de document). Garder le cadrage par onglet est possible dans le format (un champ de plus par onglet), mais n'est pas prévu ici.
- **Côte à côte** : à faire nous-mêmes, plus tard (deuxième groupe d'onglets dans un `ResizablePanelGroup`).

### B. dockview pour tout World

L'espace central de World devient un `DockviewReact` : chaque document est un panneau, dockview donne onglets, glisser, groupes côte à côte et sérialisation.

- **Effort** : élevé. Les documents ne sont plus des routes mais des panneaux : chargement avant affichage, transitions, annonces, titres, liens internes, sidebar et préchargement sont à refaire autour des panneaux, et l'URL ne dit plus ce qui est à l'écran (ou bien il faut synchroniser les deux).
- **Risque** : moyen à élevé. Les maps (Leaflet), les canvas (Excalidraw) et le graph (canvas, WebGL) n'aiment pas être déplacés dans le DOM ni redimensionnés sans prévenir ; l'expérience du panneau de Quill montre qu'il faut habiller dockview (thème `dockview-theme-bz`) pour les deux modes, et vérifier son clavier et ses libellés, moins complets que ceux de Radix.
- **Performance** : selon le mode de rendu de dockview, les panneaux inactifs restent montés (mémoire de plusieurs éditeurs lourds à la fois) ou sont recréés : à mesurer.
- **Gain** : côte à côte et glisser entre groupes tout de suite.

### C. Comme A, mais les onglets restent vivants

Même modèle que A, mais les derniers onglets visités restent montés, cachés par `<Activity mode="hidden">` (React 19.2, la version du dépôt est la 19.3). L'état React (défilement, sélection, Ctrl+Z) survit au changement d'onglet. Les effets d'un onglet caché sont arrêtés, donc ses enregistrements « en quittant » partent quand même.

- **Effort** : A, plus le rendu des onglets cachés hors du routeur (qui ne rend qu'une route), plus la vérification de chaque éditeur caché puis remontré (Leaflet, Excalidraw et le graph doivent se redimensionner).
- **Risque** : moyen. Deux instances d'un même éditeur ne doivent jamais coexister ; un document modifié ailleurs pendant qu'il est caché doit se relire ; le cache de contenu (#586) suppose qu'un éditeur quitte avant qu'un autre lise.
- **Performance** : la mémoire grandit avec les onglets vivants : il faut une limite (trois ou quatre).

### Tableau

| | A. URL par onglet | B. dockview | C. A + onglets vivants |
|---|---|---|---|
| Effort | moyen | élevé | moyen à élevé |
| Ce qui repose sur l'URL | inchangé | à refaire | inchangé pour l'onglet actif |
| Garde défilement et Ctrl+Z | ❌ | ✅ (si montés) | ✅ |
| Côte à côte | plus tard, à nous | ✅ | plus tard, à nous |
| Accessibilité | Radix, à nous | à compléter | Radix, à nous |
| Mémoire | une page | plusieurs pages | quelques pages |
| Nouvelle dépendance | non | non (déjà là) | non |

## Recommandation : A, en gardant C pour plus tard

A donne tout ce que demande le retour de test avec le moins de risque : tout ce qui marche par l'URL reste vrai. C pourra s'y ajouter sans changer le format, si garder la position d'un onglet compte vraiment après usage. B est écarté : il remplace le routage de World pour un gain (le côte à côte) qu'on peut obtenir plus tard avec deux groupes.

### Le modèle

1. **Les onglets vivent dans World.** Home, World, Wiki et Quill restent les espaces de la coque, en haut. Les onglets de documents forment une barre **en haut du panneau de document**, sous la barre du haut (qui garde ses trois îlots, ADR 0003). Le wiki et Quill n'ont pas d'onglets de documents (Quill a déjà les siens dans son panneau).
2. **Un onglet = un document** : une fiche, une map, un graph, un arbre, un canvas ou une frise. Le nom, l'icône et la couleur viennent du document (cache des documents) : rien n'est recopié.
3. **Un document n'est ouvert qu'une fois.** L'ouvrir alors qu'il a déjà un onglet active cet onglet. C'est aussi ce qui garde la règle de #586 : un seul éditeur par document.
4. **Ouvrir** :
   - un clic (sidebar, recherche, mention, Home, « Cité dans ») ouvre le document **dans l'onglet actif** ;
   - Ctrl+clic, clic du milieu ou « Ouvrir dans un nouvel onglet » (menu du document) l'ouvre dans un nouvel onglet, placé à droite de l'onglet actif ;
   - créer un document l'ouvre dans un nouvel onglet ;
   - **« + »** ouvre un onglet vide, qui montre l'accueil de World (« Commencer avec » et documents récents) jusqu'à ce qu'on y ouvre un document.
5. **Fermer** : la croix de l'onglet (visible au survol et sur l'onglet actif), le clic du milieu, Ctrl+W. Fermer l'onglet actif active son voisin de droite, sinon de gauche. Fermer le dernier montre l'accueil de World. **Ctrl+Maj+T** rouvre le dernier onglet fermé (les dix derniers, pendant la session).
6. **Réordonner** : glisser à la souris (dnd-kit) ; au clavier, Ctrl+Maj+flèche gauche ou droite sur l'onglet qui a le focus.
7. **Clavier** :
   - la barre est une liste d'onglets ARIA : un seul arrêt de tabulation, flèches pour se déplacer, Entrée ou Espace pour activer, Suppr pour fermer ;
   - **Ctrl+Tab** et **Ctrl+Maj+Tab** : onglet suivant et précédent, dans l'ordre de la barre, en boucle (Ctrl+Page suivante et Ctrl+Page précédente font de même) ;
   - écoutés en capture, comme Ctrl+K, pour passer avant un éditeur ; Ctrl+W et Ctrl+Tab doivent être vérifiés dans WebView2, qui peut les réserver.
8. **Limite** : 20 onglets. Au-delà, ouvrir un nouvel onglet remplace l'onglet actif, avec un message qui le dit. Quand ils ne tiennent plus, les onglets rétrécissent jusqu'à leur icône, puis la barre défile, avec un menu « Tous les onglets ».
9. **Navigation de la coque** :
   - aller à Wiki, Quill ou Home puis revenir à World **retrouve l'onglet actif** : c'est le « sans perdre sa place » du retour de test ;
   - un clic sur World **quand on y est déjà**, sur un document, montre l'accueil de World (règle de #583) **sans fermer d'onglet** : aucun onglet n'est actif, et l'accueil ouvre un document dans un nouvel onglet ;
   - pas d'historique propre à chaque onglet : « Retour » n'existe que dans le wiki, comme aujourd'hui.
10. **Corbeille et suppression** : mettre un document à la corbeille ferme son onglet, comme si on le fermait. « Annuler » (#604) le rouvre à sa place. Un document qui n'existe plus ou qui est à la corbeille (supprimé ailleurs, monde copié) est retiré des onglets à la lecture, sans message.
11. **Enregistrements** : rien ne change dans `contentSaves.ts` ni `pendingSaves.ts`. Changer d'onglet ou fermer l'onglet actif est un changement de route : l'éditeur part, et enregistre en partant. Un onglet inactif n'a pas d'éditeur monté, donc rien en attente. Fermer un onglet ne demande jamais de confirmation (tout s'enregistre seul). Un enregistrement qui échoue après qu'on a quitté le document doit se voir : à vérifier, et sinon un message avec « Rouvrir ».

### Format

Une nouvelle clé `document_tabs` dans `ui_state` (ADR 0005), sans migration :

```json
{
  "tabs": [
    { "id": "<uuid>", "document": "<id du document>" },
    { "id": "<uuid>", "document": null }
  ],
  "active": "<uuid de l'onglet>"
}
```

- `document` vaut `null` pour un onglet vide (« + »). `active` vaut `null` quand l'accueil de World est montré.
- Le genre du document n'est pas recopié : il vient de la table `documents`, comme la route.
- **Lecture tolérante** : une clé absente ou illisible donne « aucun onglet » ; un onglet illisible, en double ou au-delà de 20 est ignoré ; un document inconnu ou à la corbeille aussi.
- **Écriture bornée** par le Rust (20 onglets, identifiants valides), avec un court délai côté front, comme la sidebar.
- À l'ouverture du monde, l'onglet actif est rouvert. L'adresse d'un lien profond (`#/world/…/map/…`) passe avant : le document qu'elle désigne devient l'onglet actif.
- Cet état ne voyage pas dans l'export du wiki (ADR 0005) et ne concerne pas les thèmes : la barre n'utilise que les tokens, dans les deux modes.

## Questions pour Clément

1. **Un clic dans la sidebar** ouvre-t-il le document dans l'onglet actif (Ctrl+clic pour un nouvel onglet), ou toujours dans un nouvel onglet ? *Par défaut : dans l'onglet actif.*
2. **Où sont les onglets** : en haut du panneau de document, dans World seulement, ou aussi pour les pages du wiki et les chapitres de Quill ? *Par défaut : World seulement.*
3. **Revenir à World** depuis Wiki ou Quill retrouve le dernier onglet actif (et non plus l'accueil de World) : d'accord ? *Par défaut : oui ; un second clic sur World montre l'accueil.*
4. **Limite** de 20 onglets ? *Par défaut : 20.*
5. **Côte à côte** : dans la même livraison, ou après usage des onglets ? *Par défaut : après, en V2-M4.*

## Plan de réalisation

Chaque étape est une PR, avec `docs/features/00-interface.md` et `02-organisation.md` à jour.

1. **Rust : état des onglets.** Clé `document_tabs` de `ui_state`, lecture tolérante, écriture bornée, retrait des documents inconnus ou à la corbeille ; commandes `document_tabs` et `set_document_tabs`, bindings, permissions. Tests.
2. **Front : store et barre.** Store de l'espace de travail, branché sur l'URL ; barre d'onglets (ARIA, deux modes, rétrécissement, menu « Tous les onglets »), « + » et accueil dans un onglet vide ; persistance avec délai ; réouverture à l'ouverture du monde.
3. **Règles d'ouverture** : clic, Ctrl+clic, clic du milieu, « Ouvrir dans un nouvel onglet » dans les menus des documents, création, un document ouvert une seule fois. Sidebar, recherche, mentions, Home et « Cité dans ».
4. **Fermer, réordonner, clavier** : croix, clic du milieu, Ctrl+W, Ctrl+Maj+T, Ctrl+Tab, glisser (dnd-kit) et Ctrl+Maj+flèches ; vérification dans WebView2 des raccourcis réservés.
5. **Coque et corbeille** : retour à World sur l'onglet actif, second clic sur World (#583), corbeille et « Annuler » (#604), test de non-régression de #583 et de #586 (changer d'onglet juste après avoir tapé).
6. **Recette** : dix documents de chaque genre ouverts, fermés, réordonnés au clavier et à la souris, monde fermé puis rouvert, document mis à la corbeille depuis la sidebar pendant qu'il est ouvert dans un onglet inactif.
7. **Plus tard (hors de cet ADR)** : côte à côte (deux groupes), puis onglets vivants (option C) si le besoin se confirme.
