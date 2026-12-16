# ADR 0021 — Onglets de documents et côte à côte

- **Statut** : accepté (2026-12-16)
- **Contexte** : #592, retours de test (« garder plusieurs documents ouverts en onglets dans la barre du haut, avec un « + » pour en ajouter », puis « mettre des documents côte à côte dans World »), roadmap V2-M4 (« onglets de documents et panneaux côte à côte »), ADR 0003, 0005, 0012, #583, #586, #604

## Contexte

### La coque aujourd'hui

- **Routage** : TanStack Router, historique en *hash*, routes en code (`src/app/router.tsx`). Un document ouvert **est** une URL : `/world/$worldId/world/card/$cardId`, `…/map/$mapId`, `…/graph/…`, `…/tree/…`, `…/canvas/…`, `…/timeline/…` (`documentRoute`, `src/lib/documentRoute.ts`). Chaque route attend ses données (`ready()`) : la page précédente reste à l'écran jusqu'à ce que la suivante soit prête.
- **Barre du haut** (`TopBar`, ADR 0003 et 0012) : une grille de trois colonnes `1fr auto 1fr`. À gauche, l'îlot du monde (`WorldIsland`, jusqu'à 16 rem, précédé du bouton du rail quand le rail est caché) ; au centre, les espaces Home, World, Wiki et Quill, toujours centrés sur la fenêtre ; à droite, les actions (recherche, radio, réglages, « Mondes »). L'espace pilote l'URL. Depuis #583, un clic sur World (« Monde ») depuis un document ramène à l'accueil de World. Revenir de Wiki à World ramène aussi à son accueil : le document ouvert avant est perdu.
- **World** : la sidebar redimensionnable (`react-resizable-panels`) et **un seul** document au centre (`WorldWorkspace`, `src/app/shell/Workspace.tsx`). Il n'y a ni panneaux côte à côte ni historique propre à World : seul le wiki a un bouton « Retour » (`router.history.back()`).
- **dockview** (`dockview-react` 8.4, MIT) est déjà une dépendance, mais seulement dans le panneau « Monde » de Quill (`src/features/quill/panel/WorldPanel.tsx`) : des onglets de fiches et de maps à côté du texte, sa disposition gardée par histoire (`writing_panel.layout`).
- **Enregistrements** : un texte s'enregistre peu après la dernière frappe, quand on quitte l'éditeur (`useSaveOnLeave`, `src/lib/pendingSaves.ts`) et avant la fermeture du monde (`flushPendingSaves`). Le texte part dans le cache dès le début de l'enregistrement, et un chargement attend les enregistrements en cours du même document (`src/lib/contentSaves.ts`, #586). Changer de route démonte l'éditeur, donc enregistre.
- **Raccourcis des éditeurs** : la map, la frise, l'arbre et le lecteur d'histoire écoutent le clavier sur `window` (Ctrl+Z, Suppr, `0` pour tout voir…). Ils supposent être le seul document à l'écran.
- **Corbeille** : mettre à la corbeille le document ouvert ramène à l'accueil de World ; « Annuler » (#604) le rouvre.
- **État d'interface** d'un monde : `world.db`, table `ui_state` (ADR 0005), lu avec tolérance et borné par le Rust. Clés existantes : `sidebar`, `home` (ADR 0023).
- **Fenêtre** : 1024 × 680 au minimum (`tauri.conf.json`).

### Ce que demandent les retours de test

1. Garder plusieurs documents ouverts **en onglets, dans la barre du haut**, juste après le nom du monde ; passer de l'un à l'autre sans perdre sa place ; en ajouter avec un « + ».
2. **Un document par onglet** : deux fiches différentes sont dans deux onglets.
3. Les onglets **reviennent à la réouverture** du monde, tels qu'on les a laissés.
4. **Mettre des documents côte à côte** dans World (une fiche à côté d'une map, deux fiches), sans que cela crée le moindre lien entre eux : c'est de la disposition, rien d'autre.

L'issue demande aussi : fermer, réordonner, Ctrl+Tab et Ctrl+W.

## Options

### Les onglets

#### A. Une barre d'onglets à nous, chaque onglet retient une URL

Un **espace de travail** (store Zustand, persisté par le Rust dans `ui_state`) tient la liste des onglets ouverts. L'onglet actif est **la route courante** ; un onglet inactif ne garde que son adresse (l'identifiant du document). Changer d'onglet, c'est naviguer. Seul le document de l'onglet actif est monté.

- **Effort** : moyen. Une barre d'onglets (liste d'onglets ARIA, glisser avec dnd-kit déjà présent), le store, la persistance, les raccourcis, les règles d'ouverture.
- **Risque** : faible. Tout ce qui repose sur l'URL reste vrai : chargement avant affichage, transitions de page, annonce au lecteur d'écran, titre de la fenêtre, liens des mentions, mise en évidence dans la sidebar, préchargement au survol, enregistrement en quittant (#586).
- **Limite** : un onglet qu'on quitte perd ce qui n'est pas enregistré dans le document (défilement, sélection, Ctrl+Z, cadrage de la map, zoom de la frise), comme aujourd'hui quand on change de document.

#### B. dockview pour tout World

L'espace central de World devient un `DockviewReact` : chaque document est un panneau, dockview donne onglets, glisser, groupes côte à côte et sérialisation.

- **Effort** : élevé. Les documents ne sont plus des routes : chargement, transitions, annonces, titres, liens, sidebar et préchargement sont à refaire, et l'URL ne dit plus ce qui est à l'écran.
- **Incompatible avec le retour de test** : dockview met ses onglets en tête de chaque groupe, dans la zone de document. Les vouloir dans la barre du haut, c'est se battre contre la bibliothèque.
- **Risque** : moyen à élevé. Leaflet, Excalidraw et le graph supportent mal d'être déplacés dans le DOM ; le thème et le clavier de dockview sont à compléter.

#### C. Comme A, mais les onglets restent vivants

Les derniers onglets visités restent montés, cachés par `<Activity mode="hidden">` (React 19.2+). Le défilement et le Ctrl+Z survivent au changement d'onglet.

- **Effort et risque** : A, plus le rendu hors du routeur des onglets cachés, la relecture d'un document modifié pendant qu'il est caché, la mémoire de plusieurs éditeurs lourds. Une limite de trois ou quatre onglets vivants.

### Le côte à côte

#### P1. Un onglet contient 1 à N panneaux

Un onglet devient une disposition : « Fiche A | Map B » est **un** onglet.

- **Contre** : contredit « un document par onglet » ; le nom de l'onglet ne dit plus ce qu'il montre ; un même document peut se retrouver dans deux onglets, donc deux éditeurs du même document (ce que #586 interdit) ; le format change de forme entre l'étape 1 et l'étape 2.

#### P2. Les panneaux sont une disposition de l'espace de travail

Les onglets restent **un document chacun**, dans la barre du haut. La zone de document de World se partage en 1 à 3 **panneaux** côte à côte ; chaque panneau **montre un onglet**. Le panneau actif montre l'onglet actif, qui reste la route courante.

- **Pour** : garde la règle « un document par onglet » et « un document n'est ouvert qu'une fois » (donc un seul éditeur par document, #586) ; le format de l'étape 1 ne change pas, il gagne une clé ; l'étape 1 n'a rien à défaire.
- **Contre** : un panneau qui n'est pas actif monte son document hors de la route : il faut sortir le chargement et la page de chaque genre de document dans un registre commun aux routes et aux panneaux.

#### P3. Un second groupe d'onglets

Deux barres d'onglets, une par moitié. **Contre** : les onglets ne seraient plus dans la barre du haut.

## Décision

**Onglets : A** (C reste possible plus tard sans changer le format). **Côte à côte : P2**, livré comme **étape 2 de cet ADR**, juste après les onglets. L'étape 1 se livre seule et apporte tout ce qui touche aux onglets ; l'étape 2 n'en défait rien.

### Étape 1 — les onglets

1. **Dans la barre du haut, après l'îlot du monde.** La grille `1fr auto 1fr` ne change pas : les espaces Home, World, Wiki et Quill restent centrés sur la fenêtre quel que soit le nombre d'onglets. La colonne de gauche contient, dans l'ordre : le bouton du rail (s'il est caché), l'îlot du monde, puis la **bande d'onglets**, qui prend la place restante de la colonne (`min-w-0`, l'écart habituel avec l'îlot central, jamais par-dessus).
2. **Notre dessin.** La bande est un îlot de verre (`glass-veil`), de la hauteur des autres (h-10), aux coins de l'îlot du monde. Un onglet est une pastille h-8 : l'icône du genre du document, dans la couleur de son type pour une fiche (ADR 0018), le nom tronqué, et une croix visible au survol, au focus et sur l'onglet actif. L'onglet actif porte le même fond que la pastille de l'espace actif (`bg-secondary`, ombre de voile) ; les autres sont en `text-muted-foreground`. Le **« + »** termine la bande, à l'intérieur de l'îlot, toujours visible. Rien que des tokens : les deux modes et tous les thèmes fonctionnent.
3. **Place et débordement**, du plus large au plus étroit :
   - un onglet mesure au plus 12 rem ; quand ils ne tiennent plus à cette largeur, tous rétrécissent également jusqu'à 7 rem ;
   - en dessous, les onglets inactifs ne montrent plus que leur icône (nom en infobulle), l'onglet actif garde son nom ;
   - en dessous encore, la bande défile horizontalement (molette, onglet actif toujours amené dans la vue), et un bouton **« Tous les onglets »** (avec leur nombre) apparaît avant le « + » : un menu de tous les onglets, l'actif coché, chacun avec sa croix ;
   - quand la colonne est trop étroite pour l'îlot du monde et deux onglets (vers 1024 px, la largeur minimale de la fenêtre), l'îlot du monde se réduit à son image (couverture ou atlas), son nom en infobulle et dans son libellé ;
   - si la place manque encore, la bande se réduit à « Tous les onglets » et au « + ».
   La largeur se mesure avec un `ResizeObserver` sur la colonne, comme la pastille des espaces.
4. **Dans World seulement.** Les onglets ne contiennent que des documents de World (fiche, map, graph, arbre, canvas, frise) ; ni pages du wiki ni chapitres de Quill (Quill garde les onglets de son panneau « Monde »). La bande **reste visible dans les quatre espaces**, pour que la barre ne saute pas d'un espace à l'autre ; hors de World, aucun onglet n'est marqué actif, et cliquer un onglet (ou « + ») ramène dans World sur ce document.
5. **Un onglet = un document.** Le nom, l'icône et la couleur viennent du document (cache des documents) : rien n'est recopié. **Un document n'est ouvert qu'une fois** : l'ouvrir alors qu'il a déjà un onglet active cet onglet.
6. **Ouvrir** :
   - un clic (sidebar, recherche, mention, Home, « Cité dans ») ouvre le document **dans l'onglet actif** ;
   - **Ctrl+clic**, clic du milieu ou « Ouvrir dans un nouvel onglet » (menu du document) l'ouvre dans un nouvel onglet, placé à droite de l'onglet actif, et l'active ;
   - créer un document l'ouvre dans un nouvel onglet ;
   - **« + »** ouvre un onglet vide, qui montre l'accueil de World (« Commencer avec » et documents récents) jusqu'à ce qu'on y ouvre un document.
7. **Fermer** : la croix, le clic du milieu, Ctrl+W. Fermer l'onglet actif active son voisin de droite, sinon de gauche. Fermer le dernier montre l'accueil de World. **Ctrl+Maj+T** rouvre le dernier onglet fermé (les dix derniers, pendant la session). Jamais de confirmation : tout s'enregistre seul.
8. **Réordonner** : glisser à la souris (dnd-kit, axe horizontal) ; au clavier, Ctrl+Maj+flèche gauche ou droite sur l'onglet qui a le focus.
9. **Clavier** :
   - la bande est une liste d'onglets ARIA (`role="tablist"`, distincte de celle des espaces, avec son propre libellé) : un seul arrêt de tabulation, flèches pour se déplacer, Entrée ou Espace pour activer, Suppr pour fermer, Maj+F10 ou la touche Menu pour le menu de l'onglet ;
   - **Ctrl+Tab** et **Ctrl+Maj+Tab** : onglet suivant et précédent, dans l'ordre de la bande, en boucle (Ctrl+Page suivante et Ctrl+Page précédente de même) ;
   - ces raccourcis agissent dans World seulement ; ils sont écoutés en capture, comme Ctrl+K, pour passer avant un éditeur ; Ctrl+W et Ctrl+Tab sont à vérifier dans WebView2, qui peut les réserver.
10. **Limite : 20 onglets.** Au-delà, ouvrir un nouvel onglet ouvre le document dans l'onglet actif, avec un message qui le dit.
11. **Navigation de la coque** :
    - aller à Wiki, Quill ou Home puis revenir à World **retrouve l'onglet actif** : c'est le « sans perdre sa place » ;
    - un clic sur **World quand on y est déjà**, sur un document, montre l'accueil de World (règle de #583) **sans fermer d'onglet** : aucun onglet n'est actif, et l'accueil ouvre un document dans un nouvel onglet ;
    - pas d'historique propre à chaque onglet : « Retour » n'existe que dans le wiki, comme aujourd'hui.
12. **Corbeille et suppression** : mettre un document à la corbeille ferme son onglet. « Annuler » (#604) le rouvre à sa place. Un document inconnu ou à la corbeille (supprimé ailleurs, monde copié) est retiré des onglets à la lecture, sans message.
13. **Enregistrements** : rien ne change dans `contentSaves.ts` ni `pendingSaves.ts`. Changer d'onglet ou fermer l'onglet actif est un changement de route : l'éditeur part et enregistre en partant. Un onglet inactif n'a pas d'éditeur monté, donc rien en attente. Un enregistrement qui échoue après qu'on a quitté le document doit se voir : à vérifier, et sinon un message avec « Rouvrir ».
14. **Persistance** : les onglets sont gardés par monde (clé `document_tabs`, plus bas) et rouverts tels quels à l'ouverture du monde, l'onglet actif compris. L'adresse d'un lien profond (`#/world/…/map/…`) passe avant : le document qu'elle désigne devient l'onglet actif.

### Étape 2 — le côte à côte

15. **Des documents indépendants.** Le côte à côte est une disposition de l'espace de travail et rien d'autre : aucun lien, aucune relation, aucune référence n'est créé entre les documents ; pas de défilement synchronisé ; ni le contenu des documents ni l'export du wiki ne savent qu'ils ont été vus ensemble. Fermer le côte à côte ne change aucun document.
16. **Le modèle (P2).** La zone de document de World (à droite de la sidebar) montre **1 à 3 panneaux** côte à côte, horizontalement, séparés par des poignées de `react-resizable-panels` (déjà utilisé pour la sidebar), avec une largeur minimale de 22 rem par panneau. Chaque panneau montre **un onglet** ; un onglet est dans au plus un panneau ; un document n'ayant qu'un onglet, il n'est jamais dans deux panneaux. Les onglets qui ne sont dans aucun panneau restent dans la bande, comme à l'étape 1.
17. **Panneau actif.** Un seul panneau est actif : il montre **l'onglet actif**, qui reste **la route courante**. Le titre de la fenêtre, la mise en évidence dans la sidebar, l'annonce au lecteur d'écran et la transition de page suivent le panneau actif. Il porte un contour discret (`--ring`, faible opacité) ; les autres n'ont pas de contour. Dans la bande du haut, les onglets visibles dans un panneau non actif ont un soulignement fin, l'onglet actif son fond habituel.
18. **Activer un panneau** : un clic ou le focus dans un panneau le rend actif ; la route change (en *replace*, sans entrée d'historique) **sans remonter aucun panneau**. Cliquer dans la bande un onglet visible dans un panneau active ce panneau ; cliquer un onglet qui n'est dans aucun panneau l'affiche **dans le panneau actif** (le document qui y était reste un onglet). Les règles d'ouverture de l'étape 1 valent pour le panneau actif : un clic dans la sidebar ouvre dans l'onglet du panneau actif, Ctrl+clic dans un nouvel onglet affiché dans le panneau actif.
19. **Créer un panneau** :
    - **glisser un onglet** de la bande vers la zone de document : pendant le glisser, chaque panneau montre trois zones de dépôt, son bord gauche, son bord droit (une bande d'un quart de sa largeur, surlignée au survol) et son centre. Déposer sur un bord crée un panneau de ce côté, qui montre l'onglet et devient actif ; déposer au centre affiche l'onglet dans ce panneau. Si l'onglet était déjà dans un autre panneau, il s'y déplace et l'ancien panneau se ferme. Un bord est refusé (pas de surlignage) quand il y a déjà trois panneaux ou que la place ne permet pas un panneau de plus à sa largeur minimale ;
    - **au clavier ou au menu** : le menu d'un onglet (clic droit, Maj+F10, touche Menu) propose « Afficher à droite », « Afficher à gauche » et « Retirer du côte à côte ».
20. **Fermer un panneau** :
    - le bouton « Retirer du côte à côte » qui apparaît en haut à droite d'un panneau au survol et au focus (s'il y a au moins deux panneaux) : le panneau se ferme, **l'onglet reste** ;
    - fermer l'onglet d'un panneau (croix, Ctrl+W) ferme aussi son panneau ;
    - mettre à la corbeille le document d'un panneau ferme son onglet, donc son panneau ; « Annuler » rouvre l'onglet à sa place dans la bande, affiché dans le panneau actif ;
    - le voisin de gauche, sinon de droite, prend la place et devient actif si le panneau fermé l'était. Avec un seul panneau, on retrouve exactement l'étape 1.
21. **Clavier** :
    - **F6** et **Maj+F6** passent le focus d'une région à l'autre : sidebar, puis chaque panneau de gauche à droite, puis la barre du haut ; le panneau qui reçoit le focus devient actif ;
    - **Ctrl+1**, **Ctrl+2**, **Ctrl+3** activent le panneau 1, 2 ou 3 (lus sur `event.code`, `Digit1`… : sur un clavier AZERTY, `event.key` vaut « & ») ;
    - les poignées entre panneaux se règlent aux flèches, comme celle de la sidebar ;
    - les raccourcis qu'un éditeur écoute sur `window` (Ctrl+Z de la map et de la frise, Suppr, `0`…) n'agissent **que dans le panneau actif** : un contexte `PaneFocus` que chaque éditeur lit avant d'agir. Les écouteurs actuels (map, frise, lecteur d'histoire, arbre) sont à reprendre.
22. **« Monde » (#583).** Un clic sur World quand on y est déjà, sur un document, montre l'accueil de World **dans toute la zone de document**, sans fermer ni onglet ni panneau : la disposition est gardée, aucun onglet n'est actif. Cliquer ensuite un onglet rend la disposition : s'il est dans un panneau, ce panneau devient actif ; sinon il s'affiche dans le dernier panneau actif. Ouvrir un document depuis l'accueil fait de même, dans un nouvel onglet.
23. **Rendu.** Les panneaux ne passent plus par l'`<Outlet>` : la zone de document rend un `PaneLayout` qui monte, pour chaque panneau, la **vue du document** de son onglet, avec l'identifiant de l'onglet comme `key`. Changer de panneau actif change la route mais ne remonte rien ; seuls l'ajout, le retrait ou le changement de document d'un panneau montent ou démontent un éditeur. Pour cela, la première PR de l'étape 2 sort de `router.tsx` un **registre des vues de documents** : pour chaque genre, sa fonction de chargement (celle que `ready()` attend aujourd'hui) et son composant. Les routes de documents gardent leur `loader` (chargement avant affichage du panneau actif) ; un panneau non actif charge avec la même fonction et garde son document précédent jusqu'à ce que le suivant soit prêt. Leaflet, Excalidraw et le graph se recalent quand la largeur de leur panneau change (`ResizeObserver`).
24. **Enregistrements** (`src/lib/contentSaves.ts`, `pendingSaves.ts`) : rien ne change dans ces fichiers.
    - Plusieurs éditeurs sont montés à la fois, mais **jamais deux pour le même document** (règle 16) : les entrées de `contentSaves` sont par document, elles ne se croisent pas.
    - Un panneau non actif enregistre comme l'actif : peu après la dernière frappe, et tous avant la fermeture du monde (`flushPendingSaves` attend chaque éditeur monté).
    - Fermer un panneau, ou y afficher un autre onglet, démonte son éditeur : il enregistre en partant, comme un changement de route.
    - **Déplacer un onglet** d'un panneau à un autre démonte puis remonte le même document : c'est le cas de #586 (le texte part dans le cache au début de l'enregistrement, le chargement attend les enregistrements en cours). À tester : taper, puis glisser aussitôt l'onglet vers l'autre panneau.
25. **Persistance** : la disposition est gardée avec les onglets (clé `panes`, plus bas) et revient à la réouverture du monde, tailles comprises.

### Format

Une nouvelle clé `document_tabs` dans `ui_state` (ADR 0005), **sans migration**. L'étape 1 écrit `tabs` et `active` ; l'étape 2 ajoute `panes`.

```json
{
  "tabs": [
    { "id": "<uuid>", "document": "<id du document>" },
    { "id": "<uuid>", "document": null }
  ],
  "active": "<uuid de l'onglet>",
  "panes": [
    { "tab": "<uuid d'un onglet>", "size": 55 },
    { "tab": "<uuid d'un onglet>", "size": 45 }
  ]
}
```

- `document` vaut `null` pour un onglet vide (« + »). `active` vaut `null` quand l'accueil de World est montré.
- `panes` liste les panneaux de gauche à droite, avec leur largeur en pourcentage. Absente, vide ou d'un seul panneau : pas de côte à côte, l'onglet actif occupe la zone (l'étape 1 n'écrit jamais `panes`, et l'ignore à la lecture). Quand `active` n'est pas `null` et que le côte à côte est montré, l'onglet actif est dans un panneau.
- Le genre du document n'est pas recopié : il vient de la table `documents`, comme la route.
- **Lecture tolérante** : une clé absente ou illisible donne « aucun onglet » ; un onglet illisible, en double ou au-delà de 20 est ignoré ; un document inconnu ou à la corbeille aussi. Un panneau dont l'onglet est inconnu, un onglet en double dans `panes` ou un panneau au-delà de trois est ignoré ; les tailles sont ramenées à 100 ; s'il reste moins de deux panneaux, pas de côte à côte.
- **Écriture bornée** par le Rust (20 onglets, 3 panneaux, identifiants valides, tailles entre 0 et 100), avec un court délai côté front, comme la sidebar.
- Cet état ne voyage pas dans l'export du wiki (ADR 0005) et ne concerne pas les thèmes.

## Décisions de Clément

Retours de test du 2026-12-16, et réglages par défaut pour le reste :

1. **Les onglets sont dans la barre du haut**, juste après l'îlot du monde, et non en haut du panneau de document.
2. **Un document par onglet** : deux fiches différentes sont dans deux onglets.
3. **Les onglets reviennent** à la réouverture du monde, tels qu'on les a laissés, par monde (`ui_state`, sans migration).
4. **Le côte à côte** dans World est l'**étape 2 de cet ADR**, juste après les onglets (et non plus « plus tard, en V2-M4 »). Les documents restent indépendants : aucun lien n'est créé entre eux, c'est seulement la disposition de l'espace de travail.
5. **Un clic dans la sidebar** ouvre dans l'onglet actif ; **Ctrl+clic** dans un nouvel onglet.
6. **World seulement** : ni pages du wiki ni chapitres de Quill dans les onglets.
7. **Revenir à World** depuis Wiki, Quill ou Home retrouve l'onglet actif ; un second clic sur World montre l'accueil.
8. **Limite de 20 onglets.**

## Conséquences

- La barre du haut gagne un îlot ; l'îlot du monde apprend à se réduire à son image aux petites largeurs.
- À l'étape 2, les documents ne sont plus rendus par l'`<Outlet>` de World mais par le `PaneLayout`, à partir d'un registre des vues de documents partagé avec les routes ; l'URL continue de nommer le document actif, et tout ce qui en dépend reste vrai pour lui.
- Les éditeurs qui écoutent le clavier sur `window` doivent savoir s'ils sont dans le panneau actif.
- Le panneau « Monde » de Quill garde dockview ; les deux systèmes ne se croisent pas (Quill et World ne sont jamais montés ensemble).
- Garder le défilement d'un onglet quitté (option C) reste possible plus tard sans changer le format.

## Plan de réalisation

Chaque étape est une PR, avec `docs/features/00-interface.md` et `02-organisation.md` à jour.

### Étape 1 — onglets (livrable seule)

1. **Rust : état des onglets.** Clé `document_tabs` de `ui_state` (lecture tolérante, écriture bornée, `panes` déjà lu et borné mais pas encore utilisé), retrait des documents inconnus ou à la corbeille ; commandes `document_tabs` et `set_document_tabs`, bindings, `build.rs`, permissions. Tests.
2. **Front : store et bande dans la barre du haut.** Store de l'espace de travail, branché sur l'URL ; bande d'onglets après l'îlot du monde (ARIA, deux modes, rétrécissement, icônes seules, défilement, « Tous les onglets », réduction de l'îlot du monde), « + » et accueil dans un onglet vide ; visible dans les quatre espaces ; persistance avec délai ; réouverture à l'ouverture du monde.
3. **Règles d'ouverture** : clic dans l'onglet actif, Ctrl+clic, clic du milieu, « Ouvrir dans un nouvel onglet » dans les menus des documents, création, un document ouvert une seule fois, limite de 20. Sidebar, recherche, mentions, Home et « Cité dans ».
4. **Fermer, réordonner, clavier** : croix, clic du milieu, Ctrl+W, Ctrl+Maj+T, Ctrl+Tab, glisser (dnd-kit) et Ctrl+Maj+flèches, menu de l'onglet ; vérification dans WebView2 des raccourcis réservés.
5. **Coque et corbeille** : retour à World sur l'onglet actif, second clic sur World (#583), corbeille et « Annuler » (#604), non-régression de #583 et de #586 (changer d'onglet juste après avoir tapé).
6. **Recette** : documents de chaque genre ouverts, fermés, réordonnés au clavier et à la souris, à 1024 px et à 1920 px de large, monde fermé puis rouvert, document mis à la corbeille depuis la sidebar pendant qu'il est dans un onglet inactif.

### Étape 2 — côte à côte

7. **Registre des vues de documents** (sans changement visible) : chargement et composant de chaque genre sortis de `router.tsx`, utilisés par les routes. Tests de non-régression des routes.
8. **`PaneLayout`** : 1 à 3 panneaux (`react-resizable-panels`, largeur minimale), un panneau par onglet avec l'onglet pour `key`, panneau actif = route (en *replace*, sans remonter), contour du panneau actif et soulignement des onglets visibles, recalage de Leaflet, Excalidraw et du graph ; lecture et écriture de `panes`.
9. **Créer et fermer** : glisser un onglet vers un bord ou le centre d'un panneau (zones de dépôt dnd-kit), menu « Afficher à droite / à gauche », « Retirer du côte à côte », fermeture par l'onglet et par la corbeille, règle du voisin.
10. **Clavier et focus** : F6 et Maj+F6, Ctrl+1 à 3 (`event.code`), contexte `PaneFocus` lu par les écouteurs clavier des éditeurs (map, frise, lecteur d'histoire, arbre), poignées aux flèches.
11. **« Monde » et enregistrements** : accueil de World dans toute la zone avec la disposition gardée (#583) ; tests de #586 dans le côte à côte (taper puis glisser l'onglet vers l'autre panneau, taper dans un panneau non actif puis fermer le monde).
12. **Recette** : une fiche et une map, deux fiches, trois panneaux, à 1024 px (un troisième panneau refusé faute de place) et à 1920 px ; vérifier qu'aucune relation ni mention n'apparaît entre les documents ; monde fermé puis rouvert avec la disposition et ses tailles.

### Plus tard (hors de cet ADR)

Panneaux empilés verticalement, glisser un document de la sidebar vers un bord, onglets vivants (option C) si le besoin se confirme.

## Addendum (2026-12-16, #676) — la barre du haut en une rangée

Décision de Clément après avoir vu l'étape 1 (#675) : la bande d'onglets, un îlot de verre posé à côté de la pastille des espaces, faisait deux pilules presque identiques côte à côte, et les onglets étaient vite tassés et coupés. Elle remplace les règles 1, 2 et 3 de l'étape 1 ; tout le reste de l'ADR tient (un onglet = un document, ouverture, persistance, étape 2).

1. **Une rangée, plus de grille `1fr auto 1fr`.** Dans l'ordre : le bouton du rail (s'il est replié), l'îlot du monde, les onglets de documents, puis, à droite, les **espaces** (Home, World, Wiki, Quill) et les outils. Les espaces ne sont plus centrés sur la fenêtre : ils sont collés aux outils, en **icônes seules** (nom en infobulle et pour le lecteur d'écran, libellés inchangés), l'actif sur sa pastille qui glisse. Ils ne bougent ni quand des onglets s'ouvrent ou se ferment, ni quand on change d'espace.
2. **Des onglets sans îlot.** Posés à plat sur la barre, sur le fond du monde, dans l'encre lisible sur ce fond (`on-backdrop`, que le voile calculé garde à 4,5:1). L'actif a l'encre forte et un **soulignement d'accent** ; les espaces gardent leur pastille de verre : les deux ne se ressemblent plus. La croix paraît au survol et au focus, le nom s'efface sous elle au lieu d'être coupé.
3. **Toute la place entre le monde et les espaces**, du plus large au plus étroit :
   - les onglets montrent leur nom, de 12 rem jusqu'à **4,5 rem** (nom tronqué) ; avant d'en arriver là, l'îlot du monde se réduit à son image ;
   - puis les onglets inactifs ne montrent que leur icône, ou la **vignette** de la fiche quand elle a une image (cadrée sur son point focal), l'actif garde son nom (7 rem au moins) ;
   - puis seulement les onglets **entiers** qui tiennent autour de l'onglet actif, jamais un onglet coupé au bord (plus de défilement horizontal) ;
   - enfin « Tous les onglets » et « + » seuls.
   « Tous les onglets » n'apparaît que lorsqu'un onglet n'est plus lisible (icônes ou onglets cachés).

## Addendum (2026-12-16) — étape 2 : la vue d'une frise, le glisser depuis la sidebar

1. **La vue d'un document hors de la route.** La frise garde sa vue (frise ou calendrier, échelle, jour, la fiche demandée par « Cité dans ») dans l'adresse (ADR 0022). Le panneau actif la garde dans l'adresse comme avant. En plus, chaque document retient sa vue pour la session, par document (un document n'a qu'un onglet) : une frise dans un panneau non actif lit et écrit cette vue retenue, et la remet dans l'adresse quand son onglet redevient actif. Rien n'est enregistré dans le monde.
2. **Glisser depuis la sidebar** (retour de test : des fiches glissées de la sidebar à gauche ou à droite de la fiche ouverte). Un document de la sidebar, comme un onglet, glissé sur le bord gauche ou droit d'un panneau (ou du document affiché seul) ouvre un panneau de ce côté, avec un aperçu de dépôt. Les zones ne s'éclairent que sur la zone de document : sur la sidebar, le glisser range l'arborescence comme avant. Le centre d'un panneau n'est pas une zone (une fiche lâchée sur une map y reste une épingle). Les voies du menu restent.
3. **Raccourcis des éditeurs.** Dès cette étape, les touches qu'un éditeur écoute sur `window` n'agissent que dans le panneau actif (`PaneActiveContext`). F6, Ctrl+1 à 3 et le reste du clavier des panneaux viennent ensuite.

