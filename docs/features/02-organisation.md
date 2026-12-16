# 02 — Organisation (sidebar)

**Milestone** : M3 · **Figma** : node `4:197`

## Objectif

Retrouver instantanément n'importe quel document, même dans un monde qui en compte des milliers, et le ranger comme on veut.

**V2 (ADR 0012)** : la sidebar est un panneau de verre qui s'adapte à **sa propre largeur**, de 200 à 480 px.

- En dessous d'environ 240 px, le bouton « Nouvelle fiche » du pied ne garde que son icône (son nom reste lu par les lecteurs d'écran et affiché en info-bulle). Le pied ne déborde plus et aucune barre de défilement horizontale n'apparaît.
- La recherche (« Rechercher… ») affiche le raccourci « Ctrl K » à droite quand il y a la place et que rien n'est tapé.
- La rubrique « Épinglés » est en petites capitales. Le document ouvert est surligné d'un voile doré, en gras. Le survol éclaire la ligne.
- Un nom coupé par manque de place se lit en entier en info-bulle (arbre et épinglés).

## Structure de la sidebar

De haut en bas :

1. la **barre de recherche** et le bouton de filtres/tri ;
2. la section **Épinglés** ;
3. l'**arborescence** : dossiers et documents ;
4. les **boutons de création** en bas.

La sidebar peut être redimensionnée et repliée. Sa largeur et l'état ouvert/fermé des dossiers sont mémorisés pour chaque monde.


**Réalisé en M3 (3.1)** : le socle de données de l'arborescence existe (dossiers, parent / enfant, ordre manuel, place des épingles), sans interface pour l'instant. Choix validés par Clément le 01/10/2026 : dans la racine et dans un dossier, **dossiers et documents se mélangent librement** dans un même ordre ; mettre à la corbeille un document qui a des enfants **laisse ses enfants dans la sidebar**, à sa place. Un document restauré revient à son emplacement s'il existe encore, sinon à la racine. Les cartes d'un monde de la 0.3.0 sont à la racine, dans l'ordre de création.

**Réalisé en M3 (3.2)** : la sidebar affiche l'arborescence : dossiers, documents et leurs enfants, chacun avec son icône (pour une carte, l'icône et la couleur de son type), fermés au départ. Un clic sur un document l'ouvre ; un clic sur un dossier, ou sur le chevron d'un document qui a des enfants, l'ouvre ou le referme. Ouvrir un document, depuis la sidebar ou ailleurs, ouvre les dossiers et parents autour de lui et le fait défiler dans la vue ; il est mis en évidence. Au clavier, l'arbre est un seul arrêt de tabulation : flèches haut / bas pour se déplacer, droite pour ouvrir (puis aller au premier enfant), gauche pour refermer (puis remonter au parent), Début / Fin, Entrée ou Espace pour ouvrir. Seules les lignes visibles sont construites, ce qui garde la sidebar fluide avec des milliers de cartes. Les dossiers ouverts sont gardés pendant la session ; leur mémorisation par monde arrive en 3.9.

**Onglets de documents (ADR 0021, #666)** : un document ouvert depuis la sidebar (arborescence, épingles, recherche) s'ouvre **dans l'onglet actif** de la barre du haut, ou active son onglet s'il en a déjà un (voir « Onglets de documents » dans `00-interface.md`). Ctrl+clic, clic du milieu ou Ctrl+Entrée l'ouvrent dans un nouvel onglet ; le menu d'un document propose « Ouvrir dans un nouvel onglet » (Ctrl+Entrée) juste sous « Ouvrir » (#667). La mise en évidence suit l'onglet actif, puisqu'il est la page affichée.

**Réalisé en M3 (3.3)** : on range à la souris en glissant une ligne (dossier ou document). Lâchée sur le **quart haut** d'une autre ligne, elle se place **avant** (trait au-dessus) ; sur le **quart bas**, **après** (trait en dessous) ; au **milieu**, **dedans** (ligne encadrée) : dans un dossier, ou sous un document dont elle devient l'enfant, à la fin. Un dépôt impossible est encadré en rouge et ne fait rien : un élément dans lui-même ou dans un de ses descendants, un dossier sous un document. Survoler un dossier ou un parent fermé pendant ~0,7 s l'ouvre ; après un dépôt « dedans », il s'ouvre pour que la ligne reste visible. Le déplacement s'affiche tout de suite et s'enregistre ; s'il est refusé, l'arbre revient tel qu'il était et l'erreur s'affiche en haut de la sidebar. Au clavier, le même rangement passera par « Déplacer vers… » du menu du document (3.6).

**Réalisé en M3 (3.4)** : on crée un dossier avec le bouton **Nouveau dossier** en bas de la sidebar (à la fin de la racine) ou par clic droit : dans le vide ou sur un document, « Nouveau dossier » (à la racine) ; sur un dossier, « Nouveau sous-dossier ». Le dossier apparaît avec son nom sélectionné, à taper aussitôt (Entrée ou quitter le champ pour garder, Échap pour annuler ; un nom vide garde l'ancien). Clic droit sur un dossier : **Renommer** (aussi `F2`), **Changer l'icône…** (icône dossier ou bibliothèque des types, enregistrée au clic) et **Supprimer le dossier…** (aussi `Suppr`). Un dossier vide se supprime après confirmation ; sinon on choisit **Remonter le contenu** (il prend sa place, dans le même ordre) ou **Mettre le contenu à la corbeille** (ses documents, avec le nombre indiqué, vont à la corbeille ; ses sous-dossiers sont supprimés). Le menu d'un dossier ne propose pas la création de carte ; celui d'un document le fait en attendant son propre menu (3.6).

**Réalisé en M3 (3.5)** : clic droit sur un document → **Épingler** (ou **Désépingler**). Les épinglés s'affichent en haut de la sidebar, section **Épinglés**, en vignettes avec l'image du document agrandie (à défaut, l'icône de son type) et son nom ; la section n'apparaît que s'il y a des épingles. Leur ordre se règle en glissant une vignette, ou au clavier (Espace pour saisir, flèches, Espace pour déposer) ; Entrée ouvre le document, son clic droit le désépingle. Un document épinglé **reste aussi à sa place dans l'arborescence** (l'épingle est un raccourci, pour ne pas défaire dossiers et hiérarchie ; choix validé par Clément le 01/10/2026). Mis à la corbeille, il quitte les épingles ; restauré, il y revient à la même position.

**Réalisé en M3 (3.6)** : clic droit sur un document (ou `Maj+F10` / touche Menu sur sa ligne) : **Ouvrir** (Entrée), **Renommer** sur place (`F2`), **Épingler / Désépingler**, **Dupliquer** (une carte : « … (copie) », même type, image, alias, propriétés — celles propres à la carte sont recopiées —, valeurs, contenu et liens ; placée juste après l'original, non épinglée), **Déplacer vers…** (dialogue au clavier : on tape pour filtrer, flèches, Entrée ; la racine, chaque dossier et chaque document comme parent, sauf le document lui-même et ses descendants ; l'emplacement actuel est indiqué), **Visible dans le wiki** (grisé, arrive avec M8) et **Mettre à la corbeille** (`Suppr` ; si c'est le document affiché, son onglet se ferme et celui qui prend sa place s'affiche, ADR 0021). La création de carte passe dans un sous-menu « Nouvelle fiche », suivi de « Nouveau dossier ».

**Annuler une mise à la corbeille (#604)** : mettre un document à la corbeille (menu de sa ligne, `Suppr`, ou « … » de la carte) ne demande rien, puisque c'est réversible ; une notification « « Ville » est dans la corbeille » s'affiche aussitôt, avec **Annuler** (voir « Notifications » dans `00-interface.md`). Annuler remet le document **exactement** où il était : même place, même position, ses enfants de nouveau sous lui (ceux qu'on n'a pas déplacés depuis), et parmi les épingles s'il l'était. Sa ligne revient, avec le focus si rien d'autre ne l'a pris. Son onglet de document se ferme à la mise à la corbeille et revient à sa place avec « Annuler » ; s'il était affiché, il s'affiche de nouveau si rien d'autre ne l'a été entre-temps (ADR 0021, #669) ; sans onglet, il se rouvre si l'espace de travail est encore vide. Si sa place a disparu entre-temps (dossier supprimé), il revient comme avec « Restaurer » : à la fin de la racine. Si l'annulation échoue, une notification le dit et renvoie à la corbeille. « Restaurer » depuis la corbeille garde son comportement (à la fin de sa place, enfants laissés où ils sont). Supprimer un dossier passe déjà par un dialogue, et la sidebar n'a pas de sélection multiple : il n'y a donc pas de mise à la corbeille groupée à annuler.
**Réalisé en M3 (3.7)** : un champ **Rechercher…** en haut de la sidebar. Dès qu'on tape, les résultats remplacent épingles et arborescence : d'abord les documents dont le **nom** ou un **alias** contient tous les mots tapés (comme débuts de mots), puis ceux dont le **contenu** les contient, avec un extrait ; les mots trouvés sont surlignés, accents et casse ignorés (« elfe » trouve « Elfé »). Flèches pour se déplacer, Entrée pour ouvrir (la recherche reste affichée), Échap pour effacer (un second Échap quitte le champ), croix pour effacer. `Ctrl+K` ouvre l'onglet World et place le curseur dans le champ, depuis n'importe où dans le monde. Les documents à la corbeille ne sont pas trouvés. Un monde d'une version précédente est indexé à son ouverture. Une recherche déjà faite tient compte du texte d'une carte modifié depuis (dans World, le wiki ou un modèle appliqué à une nouvelle carte) : elle est relancée au lieu de rendre ses anciens résultats (#598).

**Réalisé en M3 (3.8)** : le bouton **Filtres et tri**, à droite du champ de recherche, ouvre un menu qui reste ouvert pendant les choix. **Documents** : cartes (les autres natures sont grisées jusqu'à leur jalon) ; **Types de cartes** : chaque type, ses sous-types en retrait (choisir un type montre aussi ses sous-types). Les filtres se cumulent : on garde les documents qui correspondent, avec les dossiers et parents qui les contiennent (atténués s'ils ne correspondent pas eux-mêmes), ouverts. **Trier par** : ordre manuel (par défaut), nom ou date de création, dossiers d'abord ; **ordre inversé** (Z → A, ou plus récents d'abord). Hors ordre manuel, un bandeau le rappelle (« le glisser-déposer ne réordonne pas », avec un lien « Ordre manuel ») et seul le dépôt « dedans » reste possible. Le bouton est marqué quand un filtre ou un tri est actif ; « Tout réinitialiser » revient à la vue par défaut. Rien ne change dans les données : revenir à l'ordre manuel rend l'ordre choisi. La vue est gardée pendant la session ; par monde en 3.9.

**Réalisé en M3 (3.9)** : chaque monde se souvient de sa sidebar : **largeur**, **repli**, **dossiers et parents ouverts**, **filtres et tri**, retrouvés après relance (deux mondes ont chacun les leurs). Changer la taille de la fenêtre ne change pas la largeur de la sidebar (#506). La poignée entre la sidebar et l'espace de travail prend le focus au clavier et se déplace avec les flèches (par pas d'environ 70 px, entre 200 et 480 px ; sous le minimum, la sidebar se replie). Le bouton **Replier la barre latérale** (en bas, à droite) la masque ; un bouton **Déplier** apparaît alors en haut à gauche de l'espace de travail et reçoit le focus. (Pas de raccourci `Ctrl+B` : il sert au gras dans l'éditeur.)

**Lot D du plan de mouvement (#546)** : replier ou déplier la sidebar par ses boutons la fait glisser et s'effacer (ou entrer) en 200 ms, et le panneau de contenu suit en glissant depuis sa place d'avant. Le texte de la fiche est remis en page d'un coup, au début du geste, et non à chaque image. Pendant sa sortie, la sidebar est inerte ; un geste interrompu repart de l'état visible, sans saut. Sous mouvement réduit, l'état final est posé aussitôt. Redimensionner la sidebar à la poignée reste direct, sans animation.

**État en M2** : en attendant M3, la sidebar de l'onglet World est une liste simple des cartes du monde, par nom (icône et couleur de leur type). Un clic ouvre la carte, qui est mise en évidence. Un clic droit n'importe où ouvre le menu de création ; en bas, « Nouvelle fiche » ouvre le même menu et l'icône **Corbeille** ouvre la corbeille du monde : chaque carte s'y restaure ou s'y supprime définitivement, et « Vider la corbeille » demande une confirmation qui indique le nombre de cartes. Depuis #604, supprimer définitivement un seul élément demande aussi confirmation, sur sa ligne (« Supprimer « Saroumane » définitivement ? ») : le focus va sur « Annuler », et y revient au bouton de suppression si on annule.

**Audit design, lot 3 (#529)** : le globe « visible dans le wiki » d'une ligne n'apparaît qu'au survol ou au focus de cette ligne, sans déplacer le libellé. Une carte épinglée montre son image de fond ; chaque nature de document garde son icône (posée sur l'image quand il y en a une), et le nom tient sur deux lignes. Dans le menu **Filtres et tri**, **Types de fiches** et **Trier par** deviennent des sous-menus qui indiquent le nombre de types choisis et le tri actif, restent ouverts pendant les choix et tiennent dans la fenêtre, comme le menu. Dans un extrait de recherche, les blocs sont séparés par « · », sans réindexer les mondes existants.

## Recherche

- La recherche porte sur les noms, les alias et le texte des documents (FTS5).
- Les résultats s'affichent au fil de la frappe : correspondances de nom d'abord, puis correspondances dans le contenu avec un extrait.
- La navigation se fait au clavier : flèches, `Entrée` pour ouvrir, `Échap` pour fermer.
- Le raccourci global `Ctrl+K` ouvre la recherche depuis n'importe où.

## Filtres et tri

- **Filtres** par type de document (carte, map, graph, canvas, arbre) et par type ou sous-type de carte, cumulables.
- **Tri** : manuel (par défaut), alphabétique ou par date de création. On peut inverser l'ordre.
- Tant qu'un tri autre que manuel est actif, le glisser-déposer pour réordonner est désactivé, et un indicateur le signale.

## Ordre manuel

On réordonne les documents en les glissant vers le haut ou le bas. Cet ordre est enregistré.

## Épingles

Un clic droit sur un document permet de l'épingler ou de le désépingler. Les documents épinglés remontent dans la section Épinglés, avec une **image agrandie**. L'ordre des épingles se règle aussi par glisser-déposer.

## Dossiers

- On crée un dossier par clic droit ou avec un bouton.
- Un dossier a un nom et une **icône**, choisie parmi une bibliothèque d'icônes.
- Les dossiers peuvent être imbriqués.
- On range un document dans un dossier en le glissant dessus.
- Supprimer un dossier demande ce qu'il faut faire de son contenu : le remonter d'un niveau ou le mettre à la corbeille.

## Hiérarchie parent / enfant

Déposer un document **sur** un autre document fait du second le **parent** du premier. Le parent s'affiche alors avec un chevron pour déplier ses enfants. C'est une autre façon de ranger, indépendante des dossiers ; par exemple : Royaume › Ville › Taverne.

Pendant le glisser-déposer, un indicateur visuel distingue trois cas : *insérer avant*, *insérer après* et *devenir enfant de*. Les cycles sont interdits : un document ne peut pas devenir l'enfant de son propre descendant.

## Menu contextuel d'un document

Le clic droit sur un document propose : Ouvrir, Renommer, Épingler, Dupliquer, Déplacer vers…, Visible dans le wiki (case à cocher) et Supprimer.

## Critères d'acceptation

- La recherche trouve une carte par un de ses alias et par un mot de son contenu, en moins de 100 ms sur un monde de 5 000 cartes.
- L'ordre manuel, les épingles, les dossiers et la hiérarchie sont conservés après un redémarrage.
- Un glisser-déposer qui créerait un cycle est refusé.
