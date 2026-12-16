# 01 — Cartes et types de cartes

**Milestone** : M2 · **Figma** : node `4:70`

## Objectif

La carte est l'unité de base du monde. Chaque carte représente un élément de l'histoire : un personnage, un lieu, un objet, un événement, un système de magie… Le **type** d'une carte détermine ce qu'elle représente, ses propriétés par défaut et son template guidé.

## Créer une carte

On peut créer une carte de trois façons :

1. en cliquant au centre de l'espace de travail quand aucun document n'est ouvert ;
2. avec les boutons en bas de la sidebar ;
3. par un clic droit n'importe où dans la sidebar.

Dans les trois cas, on choisit d'abord un type (ou un sous-type). La carte s'ouvre alors directement en édition, avec un nom par défaut sélectionné pour être renommé.

**Réalisé en M2 (2.4)** : la tuile « Fiche » de l'espace vide ouvre le menu de création : les types, leurs sous-types en retrait dessous, puis « Nouveau type » (qui ouvre l'écran des types). La carte créée s'appelle « <Type> sans nom » (« Untitled <Type> » en anglais) et s'ouvre avec ce nom sélectionné. Le même menu s'ouvre par le bouton « Nouvelle fiche » en bas de la sidebar et par un clic droit n'importe où dans la sidebar (2.5). Après Échap, le focus revient là où il était ; après une création, il reste sur le nom de la nouvelle carte.

**V2-3.1** : « Nouvelle fiche » (sidebar, Home, tuile « Fiche » de « Commencer avec… ») ouvre le **sélecteur de types**, un petit panneau :
- en tête, une recherche qui garde le focus (sans casse ni accents : « eve » trouve « Événement ») ;
- puis la liste des types, leurs sous-types en retrait. Un sous-type qui correspond à la recherche fait aussi apparaître son type ;
- les flèches (et Début, Fin) se déplacent dans la liste, Entrée crée la carte du type en surbrillance, Échap ferme ;
- en pied, « Nouveau type » et un rappel du clavier.

La pastille du type d'une carte ouvre le même sélecteur, intitulé « Changer de type », le type actuel marqué « Actuel ». Le clic droit dans la sidebar garde son menu de création.

## Anatomie d'une carte

- **Nom**, modifiable directement.
- **Image**, choisie dans la médiathèque ou importée. Elle sert aussi de vignette dans la sidebar, le graph et le canvas.
- **Type et sous-type**, modifiables après coup.
- **Alias** : autres noms de la carte. Ils sont pris en compte par la recherche, les mentions et la détection de noms dans Quill. Une carte a 20 alias au plus ; les doublons (sans tenir compte de la casse) et les alias vides sont ignorés.
- L'image s'affiche en portrait (3:4) ou en paysage (16:9) selon l'orientation par défaut du type. Supprimer l'image de la médiathèque la retire des cartes qui l'utilisaient. « Ajuster le cadrage », sous l'image, choisit la partie qui se voit (voir « Cadrage des images » dans `00-interface.md`, #637) ; une carte dupliquée garde ce cadrage.
- « … › Mettre à la corbeille » range la carte dans la corbeille du monde (restaurable, voir 2.5), sans rien demander : une notification « « Aragorn » est dans la corbeille » propose **Annuler**, qui remet la carte exactement où elle était et la rouvre si l'espace de travail est encore vide (#604, voir `02-organisation.md`).
- **Propriétés** : des champs structurés (voir plus bas).
- **Contenu** : une suite de **blocs**.

**V2-3.2** : l'en-tête de la carte s'organise ainsi :
- le **titre** en grand à gauche ; sur sa ligne, la pastille du **type**, un **œil** qui montre ou retire la carte du wiki (allumé ou barré, avec une info-bulle qui dit l'état), puis le menu « … ». Sous 700 px de largeur de contenu de l'article (donc à 1028 px de fenêtre, barre latérale ouverte), ces trois éléments passent **toujours** sous le titre, sur toutes les cartes, pour que la fiche ne bouge pas d'une carte à l'autre ;
- l'**image en portrait à droite** ;
- dessous, les **alias** sur une seule ligne : l'étiquette « Alias », les alias en pastilles (chacune se retire d'un clic) et un petit champ « + Ajouter » qui s'élargit au focus. Entrée ajoute l'alias, et le bouton « Ajouter » apparaît dès qu'on tape. L'explication sur les alias passe en info-bulle ;
- puis les propriétés.

Une carte neuve s'ouvre toujours avec son titre sélectionné.

**Largeur de la fiche (#632, retour de test de #587)** : la page d'une carte est une colonne centrée, de 56 rem (896 px) par défaut. Ses deux bords se tirent : au survol de la fiche, une fine poignée apparaît au milieu de chaque bord (curseur ↔, info-bulle « Glisser pour élargir ou rétrécir la fiche · double-clic : largeur par défaut ») ; glisser un bord élargit ou rétrécit la fiche **des deux côtés à la fois**, si bien qu'elle reste centrée, de 560 à 1 600 px, et jamais plus large que la place disponible. Le glissé suit le pointeur une fois par image au plus. Un double-clic sur un bord rend la largeur par défaut. Au clavier, chaque bord prend le focus (Tab) : les flèches gauche et droite déplacent ce bord de 32 px (Maj : 128 px), haut et bas élargissent ou rétrécissent, Début et Fin vont au minimum et au maximum, Entrée rend la largeur par défaut ; le lecteur d'écran entend « Bord droit de la fiche : largeur, séparateur, 896 px de large ». La largeur est un réglage du PC, pas du monde : elle vaut pour toutes les fiches de tous les mondes, est gardée dans `settings.json` (`cardWidth`, en pixels ; une valeur hors bornes est ramenée entre 560 et 1 600, une valeur illisible redevient 896) une fois le glissé arrêté (400 ms), et appliquée avant le premier rendu (`--bz-card-width` sur `<html>`), donc sans saut au démarrage. Une fiche plus large que la fenêtre en prend toute la largeur : tirer un bord repart alors de la largeur affichée.

## Blocs

On ajoute des blocs avec un bouton « + » ou la commande `/` dans l'éditeur.

| Bloc | Rôle |
|---|---|
| Texte | Texte riche TipTap, avec mentions `@carte` |
| Image | Une image de la médiathèque, avec une légende |
| Map | Intègre une map existante, en aperçu cliquable |
| Fiche de stats 5e | Fiche de personnage pour le jeu de rôle (D&D 5e) : caractéristiques, modificateurs calculés, CA, PV, vitesse, compétences, actions |

Les blocs peuvent être réordonnés par glisser-déposer et supprimés.

**Réalisé en M2 (2.9)** : sous l'en-tête de la carte, le contenu est une suite de blocs. Une carte vide propose « Commencez à écrire… » pour seul départ, avec le modèle de son type en lien discret ; « Ajouter un bloc » n'apparaît qu'à partir du premier bloc. Le bloc actif se signale par son curseur et par sa poignée, sans anneau autour du texte. Le bloc Texte gère les titres (« # », « ## », « ### »), le gras (`Ctrl+B`), l'italique (`Ctrl+I`), les listes (« - », « 1. »), la citation (« > ») et son propre historique (`Ctrl+Z`, `Ctrl+Y`). Hors d'un champ de texte, ces raccourcis ne changent aucun texte (#504) ; dans un champ, ils n'annulent que le texte de ce champ. Limite connue : si un autre champ a été modifié après celui où se trouve le curseur, `Ctrl+Z` peut n'y rien faire, et une nouvelle frappe ne rend annulable que cette frappe : le texte plus ancien de ce champ reste hors d'atteinte plutôt que de toucher un texte caché. On ajoute un bloc avec « Ajouter un bloc » ou en tapant « / » sur une ligne vide (la ligne vide disparaît si un bloc est inséré). Chaque bloc a une poignée pour le glisser (au clavier : Espace, flèches, Espace ; les lecteurs d'écran entendent les instructions et la position du bloc dans la langue de l'app, depuis #143) et un menu « Monter », « Descendre », « Supprimer le bloc ». Tout s'enregistre sans bouton, peu après la dernière frappe et en quittant la carte. La carte ouverte aussitôt ailleurs (World ↔ Wiki, panneau monde de Quill) montre le texte tout juste tapé, même si son enregistrement n'est pas fini, et y écrire le garde (#586) ; si cet enregistrement échoue, la carte revient au texte enregistré.

**Fiche de stats 5e (2.13)** : six caractéristiques (Force, Dextérité, Constitution, Intelligence, Sagesse, Charisme ; valeurs de 1 à 30) avec leur modificateur calculé, ⌊(valeur − 10) / 2⌋ ; classe d'armure, points de vie, dés de vie, vitesse, bonus de maîtrise (2 par défaut) ; les 18 compétences de la 5e, rangées par ordre alphabétique dans la langue de l'app, chacune avec sa caractéristique, une case « maîtrise » et son bonus calculé (modificateur, plus le bonus de maîtrise si maîtrisée) ; une liste d'actions (nom et description). Une saisie qui n'est pas un nombre entier est signalée et n'est pas enregistrée ; une valeur hors limites est ramenée dans les limites. Le bloc **Map** figure dans le menu des blocs, grisé, avec « arrive avec M4 ».

**Bloc image (2.11)** : « Image » dans le menu des blocs ajoute un bloc et ouvre aussitôt le sélecteur d'image ; annulé, le bloc reste vide et propose « Choisir une image ». L'image s'affiche avec une légende, modifiable sur place ; « Changer » (au survol ou au clavier) en choisit une autre. Si l'image a été supprimée de la médiathèque, le bloc le dit et propose d'en choisir une autre. Avant de supprimer une image de la médiathèque, la confirmation liste ses usages : image principale du monde, fond du thème du monde, image d'une carte, bloc image d'une carte (en précisant si la carte est à la corbeille).

**Galerie dans le bloc image (M3, 3.10)** : un bloc image peut contenir **plusieurs images** (jusqu'à 50). Avec une seule image, rien ne change. L'image affichée est haute d'au plus 60 % de la fenêtre et 420 px, sans être recadrée. « Ajouter des images » ouvre le sélecteur en sélection multiple : on coche les images (clic, ou Espace au clavier ; un numéro montre l'ordre), on peut en importer plusieurs depuis le PC, puis « Ajouter N images » ; les images s'ajoutent à la fin, dans l'ordre coché. Une seule image s'affiche à la fois, avec **sa propre légende** ; les flèches ‹ › sur l'image et un compteur « 2 / 5 » apparaissent dès deux images, avec une ligne de **miniatures** en dessous (un seul arrêt de Tab : ← → Début Fin passent d'une image à l'autre, Entrée l'affiche). On **réordonne** en glissant une miniature (au clavier : Espace pour saisir, flèches, Espace pour déposer, Échap pour annuler, annoncé au lecteur d'écran) et on **retire** une image par Suppr ou la croix de sa miniature ; elle reste dans la médiathèque. « Changer » remplace l'image affichée. Une image supprimée de la médiathèque le dit et propose « Changer » ou « Retirer ». Chaque image de la galerie compte dans les usages de la médiathèque, et ses légendes sont trouvées par la recherche. Un bloc image d'une version précédente s'ouvre comme une galerie d'une image.

**Blocs côte à côte (M3, 3.11)** : on peut mettre **deux ou trois blocs sur une même ligne**. À la souris, on glisse un bloc par sa poignée sur le **quart gauche ou droit** d'un autre : un trait vertical montre qu'il se placera à côté (une ligne pleine, à trois blocs, ne le propose pas) ; ailleurs sur le bloc, un trait horizontal montre qu'il ira au-dessus ou en dessous de toute la ligne. Il faut pour cela avoir porté le bloc d'au moins 48 px sur le côté : un glissé à peu près vertical réordonne toujours, même si le pointeur, parti de la poignée, passe dans le quart gauche des autres blocs (#503). Au clavier, le menu du bloc propose « Placer à côté du bloc précédent » ; pour un bloc d'une ligne : « Déplacer à gauche », « Déplacer à droite », « Sortir de la ligne » (le bloc passe juste en dessous), et « Monter / Descendre la ligne » qui déplacent toute la ligne. Les colonnes se partagent la largeur à parts égales ; la **bordure** entre deux blocs se glisse à la souris ou se règle aux flèches ← → (10 % par pas, chaque bloc garde au moins 20 %). Un nouveau bloc ajouté depuis un bloc d'une ligne se place sous la ligne. Quand la zone de contenu fait moins de 40 rem (environ 640 px), les blocs d'une ligne se remettent **l'un sous l'autre**, et la ligne revient quand elle s'élargit. Une ancienne version de Atlasaga affiche ces blocs l'un sous l'autre, sans rien perdre.

**Bloc Map (M4, 4.10)** : voir `03-map.md`.

**Mentions (2.10)** : taper `@` après une espace (ou en début de ligne) ouvre la liste des cartes, filtrée par nom et par alias en ignorant la casse et les accents (les noms d'abord, puis les alias, avec l'alias trouvé indiqué ; la carte en cours n'y est pas). Les flèches choisissent, Entrée ou Tab insère, Échap referme. La mention insère le nom de la carte, pas l'alias tapé. Elle affiche toujours le nom actuel de la carte (renommer la carte la met à jour) et l'ouvre d'un clic. Une mention d'une carte à la corbeille s'affiche barrée, avec son dernier nom ; d'une carte supprimée définitivement, barrée avec le nom qu'elle avait. Chaque mention crée un lien `mention` (une carte qui se mentionne elle-même n'en crée pas), donc une entrée dans « Cité dans » de la carte mentionnée.

**Noms de cartes dans le texte (2.18)** : trois préférences du monde (Réglages du monde › Préférences, toutes activées par défaut) agissent dans les blocs texte. Un « nom » est le nom ou un alias d'une carte vivante, d'au moins deux caractères, écrit comme un mot entier (la casse est ignorée) ; la carte en cours n'est jamais proposée, ni un nom partagé par deux cartes (ambigu), ni le texte tapé après `@` ou déjà mentionné.

- **Liens automatiques des mentions** : un nom tapé devient une mention dès le caractère suivant (espace, ponctuation) ou `Entrée`. **Retour arrière** juste après rend le texte tapé. Si un nom plus long commence par ce nom et ce séparateur (« Minas », puis une espace, avec une carte « Minas Tirith »), le lien attend le mot suivant : « Minas Tirith » est lié s'il est complété, sinon « Minas » est lié quand le mot suivant se termine (ou en fin de ligne).
- **Détection d'entités** : les noms déjà écrits (texte collé, écrit avant la carte, lien refusé par Retour arrière, liens automatiques désactivés) sont soulignés en pointillés. Quand on place le curseur sur l'un d'eux (clic, flèches), une petite pastille « Lier à « Gondor » » apparaît dessous ; elle le transforme en mention, comme `Alt+Entrée`. Elle n'apparaît jamais pendant la frappe.
- **Animer les nouveaux liens** : une mention créée par un lien automatique ou par « Lier » apparaît avec une courte animation, jamais si Windows demande de réduire les animations.

**V2-3.4** :
- Les **titres** du texte d'une carte (titre 1, 2 et 3) se lisent comme des **barres de section** : le titre en serif, posé sur une fine ligne qui court sur toute la largeur.
- Chaque bloc a, à côté de sa poignée, un bouton pour le **replier** : il ne montre plus que sa première ligne, fondue, et son contenu est hors d'atteinte. Le même bouton le **déplie**. C'est un état d'affichage, non enregistré.
- Le menu d'un bloc gagne « **Ajouter un bloc dessous** » (sous-menu des genres de blocs ; un bloc de texte ajouté ainsi, comme par « / », prend aussitôt le focus) et « **Copier le bloc** » : une copie du bloc, avec son propre identifiant, sur sa propre ligne, juste sous la ligne du bloc.
- Le menu « / » d'un texte est rangé en familles. D'abord les blocs à insérer, puis « **Cette ligne devient…** » : paragraphe, titre 1 à 3, liste à puces, liste numérotée, citation. Chaque entrée affiche son raccourci (`#`, `##`, `###`, `-`, `1.`, `>`), et « Fermer le menu · Échap » est en pied. Le menu s'ouvre sous la ligne où « / » a été tapé, ou au-dessus d'elle faute de place, sans jamais la couvrir ; une ligne à demi cachée par le bas de la fenêtre ne compte que pour sa partie visible. Il ne passe jamais sur la barre du haut, et quand la place manque seule sa liste défile : le pied reste visible. Choisir une forme transforme la ligne où « / » a été tapé, et le curseur y reste.

## Templates guidés

Chaque type peut avoir un template guidé : une liste de sections avec un titre et une question d'aide. Par exemple, pour un personnage : *Background*, *Personnalité*, *Apparence*.

Appliquer le template ajoute ces sections comme blocs texte pré-titrés, en place de texte indicatif. Cela ne remplace jamais du contenu déjà écrit. L'application est proposée sur une carte vide et reste disponible à tout moment.

**Réalisé en M2 (2.12)** : le template se modifie dans l'écran des types (section « Modèle guidé ») : ajouter une section, saisir son titre et sa question d'aide, la monter, la descendre ou la supprimer, sans bouton Enregistrer ; une section sans titre n'est pas gardée. Un sous-type sans template propre utilise celui de son type. Une carte vide propose « Utiliser le modèle « Personnage » » avec la liste des sections ; ensuite, « … › Appliquer le modèle » reste disponible. Chaque section devient un bloc texte à la fin de la carte : son titre en intertitre, et la question d'aide en texte indicatif sous le titre, qui disparaît dès qu'on écrit. Une section dont le titre existe déjà comme intertitre dans la carte n'est pas ajoutée à nouveau ; si tout est déjà là, un message le dit.

**Réalisé en V2-M3 (3.5)** : une carte neuve reçoit d'emblée les sections du template de son type (ou, pour un sous-type sans template propre, de celui de son type) : elle s'ouvre déjà structurée, le titre sélectionné. C'est un réglage du type, « Appliquer le modèle à la création » (un interrupteur sous l'aide de la section « Modèle guidé » de l'écran des types), activé par défaut, y compris pour les types existants (migration 0024) ; il est gardé quand on duplique le type. Réglage désactivé, ou type sans template : la carte neuve est vide et propose « Utiliser le modèle » comme avant. Cela vaut pour toute carte créée (menu « Nouvelle fiche », menu contextuel, carte créée depuis un passage de Quill). Rien n'est jamais écrasé : seules les cartes qui viennent d'être créées, donc vides, le reçoivent ; « … › Appliquer le modèle » reste au menu de la carte.

## Types et sous-types

- Les types se gèrent depuis Home › Types, ou depuis le menu de création d'une carte (« Nouveau type »).
- Un type a un nom, une icône, une couleur, un template guidé et des **propriétés par défaut**.
- Chaque type peut contenir des **sous-types**, affichés en menu déroulant sous le type. Un sous-type hérite des propriétés de son type et peut en ajouter.
- Des types par défaut sont créés selon le genre du monde. Ils se modifient et se suppriment comme les autres.

### Écran de gestion des types

D'après les captures du board (dialogue « Card Types ») :

- **à gauche**, la liste des types avec une recherche, un bouton « + » pour créer un type, et un chevron par type pour déplier ses sous-types (par exemple *Lieu* › Royaume, Ville, Hameau, Donjon, Point de repère) ;
- **à droite**, le type sélectionné : icône et nom, actions (dupliquer, supprimer), ses **propriétés par défaut** et ses **réglages de carte par défaut**.
- Modifier une propriété du type affiche un bandeau **« Appliquer les changements à toutes les fiches de ce type ? »** avec « Ignorer » et « Oui » (texte du board : « I will apply changes to all cards of this type »).
- Une propriété s'édite dans une petite fenêtre : nom, nature (Texte, Nombre, Lien…) et suppression.

**Réalisé en M2 (2.3)** : l'écran s'ouvre depuis Home › Gérer › Types. La liste se filtre par nom (un sous-type trouvé s'affiche sous son type) ; « + » crée un type « Nouveau type » aussitôt sélectionné. Le détail permet de changer l'icône (grille d'icônes), le nom (enregistré sans bouton, aussi quand l'écran se ferme par Échap ou un clic à côté sans quitter le champ, #614 ; un nom vide n'est jamais enregistré, ni le nom d'un type qu'on supprime), la couleur (neuf couleurs, lisibles dans les deux thèmes), de dupliquer le type avec ses sous-types (« Nom (copie) ») et de le supprimer après confirmation. Les sous-types s'ajoutent par leur nom et reprennent l'icône et la couleur du type. L'orientation (portrait, paysage) et le format canvas (compact, standard, haut, large) sont des groupes de tuiles, au clavier avec les flèches. Les propriétés arrivent avec 2.7, et le choix du type de destination des cartes lors d'une suppression avec 2.4.

**V2-3.6 (socle « Atlas ancien »)** : mêmes fonctions, plus lisibles, dans les deux thèmes.

- **La liste** : le titre « Types de fiches » et leur nombre, la recherche (sans tenir compte des accents ni de la casse : « eve » trouve « Événement »), puis les types. Chacun a son icône sur une tuile teintée de sa couleur ; un trait d'or marque le type ouvert. Le bouton du chevron indique le nombre de sous-types. Les flèches ↑ ↓ (et Début, Fin) passent d'un type à l'autre. « Nouveau type » est en pied de liste.
- **La fiche du type** : en tête, la grande tuile de l'icône (elle ouvre la grille d'icônes), le nom en grand (serif, modifiable sur place) et les neuf couleurs juste dessous ; « Dupliquer » et « Supprimer » à droite, avec leur nom en infobulle. Un sous-type affiche au-dessus de son nom « Sous-type de Lieu », qui ramène à son type.
- **Couleur personnalisée (#627, retour de test de #587, ADR 0018)** : après les neuf couleurs, une dixième pastille en roue des teintes ouvre le sélecteur de couleur du système (spectre, champs RVB et hexadécimal). Pendant qu'on fait glisser, la pastille et la tuile de l'icône suivent la couleur (une fois par image au plus) ; elle est enregistrée une seule fois, quand le sélecteur se ferme ou perd le focus (Tab, fermeture de l’écran des types). La pastille montre alors la couleur choisie dans un anneau de teintes, et son nom lu au lecteur d'écran la donne (« Couleur personnalisée (#1e90aa) ») ; un clic sur une des neuf couleurs revient à la palette. Partant d'une couleur de la palette, le sélecteur s'ouvre sur cette couleur. Au clavier, Tab passe des neuf couleurs (flèches) à la pastille personnalisée, Entrée ou Espace ouvre le sélecteur. Une couleur libre n'est jamais montrée telle quelle : chaque mode en reçoit une variante, assombrie en clair ou éclaircie en sombre juste assez pour 4,5:1 sur les fonds (texte posé dessus à 4,5:1 aussi), comme les neuf couleurs ont la leur. Elle vaut partout où la couleur du type apparaît (sidebar, pastille de type, mentions, graph, arbres, canvas, frise, Home, épingles des maps, wiki et son export, qui garde la variante du mode exporté). Elle est enregistrée en `#rrggbb` minuscules dans la même colonne que les noms de la palette ; une version plus ancienne d'Atlasaga l'affiche en ardoise.
- Puis des rubriques en petites capitales sur un filet, comme les barres de section d'une carte : **Sous-types** (en pastilles qui les ouvrent, et « + Ajouter un sous-type », un champ en pastille comme les alias) ; **Propriétés par défaut** (chaque ligne dit sa nature et, pour un lien, les types acceptés ; « + Ajouter une propriété » ouvre la même petite fenêtre que sur une carte, le nom puis la nature) ; **Template guidé** (sous l'explication, l'interrupteur « Appliquer le modèle à la création » ; puis les sections numérotées, titre en serif et question d'aide en italique, outils au survol ou au focus ; une section ajoutée prend le focus ; un sous-type sans template propre montre les sections de son type) ; **Réglages de carte par défaut** (orientation et format canvas côte à côte).

### Réglages de carte par défaut

Chaque type définit des réglages appliqués à la création de chaque nouvelle carte de ce type (texte du board : « default settings that act like a template for each card you create ») :

| Réglage | Valeurs |
|---|---|
| Orientation par défaut | Portrait, Paysage (forme de l'image de la carte) |
| Format sur le canvas | Quatre formats de vignette pour le canvas (voir `06-canvas.md`) |

**Types par défaut** (validés par Clément le 27/09/2026). Ils sont créés à la création du monde, selon son genre. Les sous-types de *Lieu* dépendent du genre : « Donjon » n'a pas de sens en science-fiction.

| Genre | Types ajoutés aux types communs | Sous-types de *Lieu* |
|---|---|---|
| Tous (types communs) | Personnage, Lieu, Objet, Événement, Faction, Lore, Note | — |
| Fantasy | Système de magie, Religion, Race, Créature, Écologie | Royaume, Ville, Hameau, Donjon, Point de repère |
| Science-fiction | Technologie, Vaisseau, Espèce, Planète | Système stellaire, Station, Colonie, Base |
| Cyberpunk | Technologie, Corporation, Implant | Mégalopole, Quartier, Planque, Réseau |
| Romance | Relation, Lieu de rencontre | Ville, Maison, Lieu de rencontre |
| Contemporain | Organisation, Relation | Pays, Ville, Quartier, Bâtiment |
| Autre | — | Région, Ville, Bâtiment |

Chaque type par défaut a une icône, une couleur et un template guidé (par exemple Personnage : Background, Personnalité, Apparence). Changer le genre d'un monde plus tard n'ajoute ni ne supprime aucun type. Un monde créé avant M2 reçoit les types de son genre à sa première ouverture.

Supprimer un type qui contient des cartes (les siennes et celles de ses sous-types, corbeille comprise) demande vers quel type déplacer ces cartes : la suppression n'est possible qu'une fois ce type choisi.

## Propriétés

Une propriété a un libellé et une nature :

| Nature | Exemple |
|---|---|
| Texte | Âge, titre, surnom |
| Nombre | Population, année de fondation |
| Lien vers une carte | Lieu de naissance → une carte Lieu |
| Liens vers plusieurs cartes | Alliés → plusieurs cartes Personnage |

Un lien peut être restreint à certains types. Chaque lien crée une entrée `property` dans la table des liens (voir `README.md`).

Les propriétés sont définies à deux niveaux :

- **Sur le type.** Ajouter une propriété au type (par exemple « Âge » sur Personnage) propose de **l'appliquer à toutes les cartes existantes** de ce type, et toutes les nouvelles cartes la reçoivent.
- **Sur une seule carte.** On peut aussi ajouter une propriété directement dans une carte, sans modifier son type.

Renommer une propriété de type la renomme partout. La supprimer demande une confirmation, qui indique le nombre de valeurs perdues.

**Réalisé en M2 (2.7)** : une propriété ajoutée à un type s'affiche sur les cartes créées ensuite ; le bandeau « Appliquer les changements à toutes les fiches de ce type ? » propose de l'afficher aussi sur les cartes existantes (« Oui ») ou de les laisser telles quelles (« Ignorer »). Une propriété s'édite dans une petite fenêtre (nom, nature, suppression) ; changer sa nature efface ses valeurs. Sur une carte, les valeurs s'enregistrent sans bouton (peu après la dernière frappe, en quittant le champ, en quittant la carte même sans quitter le champ, #614, et avant la fermeture du monde ou de la fenêtre ; une seule fois chacune) : un texte vide ou un nombre effacé retire la valeur, une saisie qui n'est pas un nombre est signalée et n'est pas enregistrée (la virgule décimale est acceptée ; le nombre reste écrit comme il a été tapé jusqu'à ce qu'on quitte le champ). Ce qu'on tape pendant qu'un enregistrement se termine n'est jamais remplacé ; une valeur changée ailleurs s'affiche dès que le champ n'est plus en cours de saisie (#621). « Propriété propre à cette fiche » en ajoute une qui ne concerne que cette carte. Pour une propriété lien (2.8), la fenêtre propose aussi les types de cartes acceptés (aucun coché : toutes les cartes ; un type accepte ses sous-types). Sur la carte, la valeur se choisit dans une liste qui recherche dans les noms et les alias, au clavier (flèches, Entrée) ; chaque carte liée s'affiche comme une étiquette qui l'ouvre et se retire d'un clic. Une carte liée introuvable (supprimée définitivement) s'affiche comme telle.

**V2-3.3** : « + Ajouter une propriété » ouvre une petite fenêtre :
- en tête, le **nom** de la propriété, qui a le focus ; Entrée seule crée une propriété texte ;
- puis son genre, en deux familles. **Valeur** : texte, nombre, sélection, date. **Lien vers une carte** : n'importe quelle carte, ou une carte d'un type principal précis. La case « Plusieurs fiches à la fois » fait de ce lien une liste de cartes ;
- un clic sur un genre crée la propriété, propre à cette carte, et ouvre son réglage comme avant. Sans nom, elle s'appelle « Nouvelle propriété ».

Les lignes de propriétés sont serrées, à 28 px de pas : un libellé, puis une valeur. Au repos, une valeur se lit comme du texte, sans cadre ; son cadre revient au survol et au focus. Une valeur vide affiche « Vide ». La fenêtre garde son champ de nom et sa case « Plusieurs cartes » visibles, seule la liste des genres défile, et elle ne passe pas sur la barre du haut.

**V2-3.3c (#501)** : les propriétés se réordonnent avec une poignée, à la souris ou au clavier (Espace pour saisir, flèches, Espace pour déposer, Échap pour annuler ; le lecteur d'écran annonce la position). Une liste d'une seule propriété n'a pas de poignée.

- **Sur l'écran des types**, l'ordre des propriétés par défaut vaut pour toutes les cartes du type, tout de suite et sans bandeau « Appliquer » : aucune valeur ne change, seul l'affichage suit.
- **Sur une carte**, seules ses propriétés propres ont une poignée, et elles se réordonnent entre elles. Elles restent après celles du type : une carte ne change jamais l'ordre de son type, et il n'y a pas d'ordre propre à une carte pour les propriétés du type.
- **Pour un sous-type**, ses propriétés se réordonnent sur son écran ; celles du type parent viennent toujours d'abord et se réordonnent sur l'écran du parent.
- Le wiki et son export suivent le même ordre. Une carte dupliquée garde l'ordre de ses propriétés propres.
- Si l'enregistrement échoue, l'erreur s'affiche et l'ordre enregistré revient.

**V2-3.3b (ADR 0014)** : deux genres de plus dans la famille **Valeur**, sur les cartes comme sur l'écran des types.

- **Sélection** : une liste de choix propre à la propriété (Statut : vivant, mort, disparu).
  - Sa petite fenêtre liste les choix : on les renomme sur place, on les monte ou descend, « Ajouter un choix » (Entrée) en ajoute un. Elle s'ouvre seule quand on vient de créer la propriété.
  - Sur la carte, les choix retenus sont des pastilles, à retirer d'un clic. Le menu « Choisir » les propose, au clavier (flèches, Entrée). Une valeur choisie se lit seule : « Changer » n'apparaît qu'au survol ou au focus de la ligne, sans réserver de place au repos ; dans une colonne étroite, il se réduit à son chevron, sur la même ligne que la pastille.
  - « Plusieurs choix par fiche » permet d'en cocher plusieurs : le menu reste alors ouvert. Désactivée, l'option ne retire rien : une carte garde ce qu'elle a, peut en retirer, et un nouveau choix remplace le tout.
  - Une carte retient l'identifiant du choix : le renommer ne change aucune valeur. Retirer un choix qu'au moins une carte utilise dit combien de cartes le perdront et demande confirmation.
  - Dans l'écran des types, la ligne de la propriété dit son nombre de choix.
- **Date** : une date du calendrier du monde (`09-frise.md`), celui des frises. Un clic ouvre le même champ que la frise (jour, mois, année comptée dans son ère, ère), où mois et jour sont facultatifs.
  - La date s'enregistre quand la fenêtre se ferme (« OK », Entrée dans un champ, Échap ou un clic à côté). Une fenêtre fermée sans rien changer n'enregistre rien ; « OK » sur une date vide retient la date affichée. « Effacer la date » retire la valeur.
  - Changer le calendrier ne change pas la valeur : la date s'écrit autrement, comme un élément de frise.

Une valeur illisible, ou qui ne cite que des choix disparus, s'affiche comme une valeur vide : la carte s'ouvre toujours.

## Rétroliens

En bas de chaque carte, une section « Cité dans » liste les documents qui la mentionnent ou la référencent. Chaque document y figure une fois, avec la façon dont il la cite (le nom de la propriété lien, « mention »…), et s'ouvre d'un clic. Un document à la corbeille n'y figure pas, et revient s'il est restauré.

## Modèle de données (indicatif)

- `card_types` : id, parent_id (sous-type), name, icon, color (nom de la palette ou `#rrggbb`), guided_template (JSON), template_on_create, sort_order
- `property_definitions` : id, scope (type ou carte), owner_id, label, kind, target_type_ids, sort_order
- `cards` : document_id, type_id, image_asset_id, aliases (JSON), content (JSON TipTap), content_text (pour FTS)
- `property_values` : card_id, property_id, value (JSON)

## Critères d'acceptation

- On crée un type « Personnage » avec la propriété « Âge », puis trois cartes de ce type, qui affichent toutes le champ « Âge ».
- Une propriété lien vers une autre carte apparaît dans les rétroliens de la carte cible.
- Appliquer un template guidé à une carte qui a déjà du contenu ne détruit rien.
- Une carte neuve d'un type à template reçoit ses sections (sauf si le type a « Appliquer le modèle à la création » désactivé) ; un type sans template donne une carte vide.
- La fiche 5e calcule les modificateurs à partir des caractéristiques.

**Réalisé en M7.5 (7.5.3)** : une propriété de lien (vers une ou plusieurs cartes) peut porter une relation du monde (ADR 0007, migration 0016) : dans sa fenêtre, « Relation » propose « Aucune (simple lien) » et les relations du monde (Parent, Enfant, Conjoint… et celles qu'on a créées). Réglée sur *parent de*, une propriété « Parents » dit que chaque carte choisie est parent de la carte qui la porte ; la fenêtre le rappelle en clair. Le Graph le sait (le lien porte la relation), et les arbres s'en servent pour partir des relations connues (7.5.4). Changer la propriété en texte ou en nombre lui retire sa relation ; supprimer une relation du monde laisse ses propriétés en simples liens. Le nom d'une nouvelle propriété arrive sélectionné : on tape directement le sien.
