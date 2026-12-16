# ADR 0020 — Polices importées et polices du système

- **Statut** : accepté (2026-12-16)
- **Contexte** : #591, retour de test (« pouvoir ajouter ses polices, ou utiliser toutes les polices installées sur le PC »), ADR 0003, 0004, 0006, 0008, 0010, 0012, 0015

## Contexte

Aujourd'hui, une police est toujours **une clé d'une liste fermée**, et le fichier est toujours **livré avec l'app** (SIL OFL, `licenses/fonts/`) :

| Endroit | Ce qui est enregistré | Polices possibles | Où vit la valeur |
|---|---|---|---|
| Thème du monde (titres) | `theme.headingFont` (énumération `HeadingFont`, ADR 0015) | Alegreya, Cinzel, EB Garamond, Playfair Display, Oxanium | `world.json` |
| Thème du wiki (titres, texte) | `headingFont`, `bodyFont` (`check_key` : `[a-z0-9-]`, 60 car.) | `SITE_FONTS` : les cinq ci-dessus, Inter, Lora, Source Serif 4, Alegreya Sans | `wiki_settings` (base) |
| Lecture de Quill | `reader_settings.font` | `WIKI_FONTS` (six polices) | `stories.reader_settings` (base) |
| Textes et étiquettes de map | `style.font` dans le JSON de la map | les familles génériques CSS `serif`, `sans-serif`, `monospace`, `cursive` | JSON de la map |
| Interface | rien | Alegreya et Alegreya Sans (ADR 0012) | — |

Dans l'app, les fichiers viennent de `@fontsource` (sous-ensembles latin et latin étendu), la CSP dit `font-src 'self'`. À l'export :

- **site du wiki** : `fonts.css` contient les polices du thème en `data:` (sous-ensembles latins), avec leur copyright et l'OFL en tête (ADR 0008 ; `src/features/wiki/export/fonts.ts`). Le `data:` est nécessaire : un site ouvert en `file://` ne charge pas une police d'un autre fichier ;
- **PDF (Typst)** : l'exe embarque, en `include_bytes!`, les polices de lecture et Space Mono ; Typst les intègre (en sous-ensemble). Le `FontStore` y ajoute **déjà les polices du PC** (`typst_kit::fonts::system()`, via `fontdb`), pour les seuls caractères absents des nôtres (ADR 0010, note #564) ;
- **ePub** : la feuille de style **nomme** la police (`"EB Garamond", Georgia, serif`) sans l'intégrer : la liseuse prend la sienne si elle ne l'a pas ;
- **DOCX** : le document nomme la police ; Word la remplace s'il ne l'a pas.

Les briques utiles sont déjà dans l'arbre des dépendances Rust, sans être des dépendances directes : `fontdb` 0.23 (MIT, liste des polices du système), `ttf-parser` 0.25 (MIT/Apache, lecture des tables `name` et `OS/2`), `subsetter` 0.2 (MIT/Apache, sous-ensembles, utilisé par `typst-pdf`).

## Les questions à trancher

1. D'où vient une police : un fichier copié dans le monde, ou une police installée sur le PC ?
2. Comment l'enregistrer dans les cinq endroits ci-dessus sans casser les valeurs existantes ni les versions antérieures ?
3. Que devient un monde ouvert sur un PC qui n'a pas la police ?
4. Que peut-on intégrer dans les exports, au regard de la licence de la police ?

## Options

### A. Importer des fichiers de police dans le monde

On importe un `.ttf` ou un `.otf` dans la médiathèque du monde (`assets/`, nommé par son hash comme les autres fichiers). Le Rust lit le fichier (`ttf-parser`) : famille, style, graisse, droits d'intégration (`OS/2.fsType`), copyright et licence (table `name`, ID 0, 13 et 14). Plusieurs fichiers d'une même famille (normal, gras, italique) forment **une** police du monde.

- **Portabilité** : totale, le fichier voyage avec le dossier du monde, comme une image.
- **Exports** : intégrables partout où le format le permet (site en `data:`, PDF par Typst, ePub en ressource), si la licence le permet.
- **Effort** : moyen. Lecture des métadonnées en Rust, type MIME `font/ttf` et `font/otf`, chargement dans l'app par `FontFace` (voir plus bas), un sélecteur de police, et les exports.
- **Risque** : faible pour les données (un fichier de plus dans `assets/`). Le risque est sur la licence : l'utilisateur importe ce qu'il veut, et l'app ne peut pas tout vérifier.
- **Performance** : une police pèse de 50 Ko à plusieurs Mo (une police CJK dépasse 10 Mo). Le site du wiki les met en `data:` (+33 %) : il faut un sous-ensemble ou un plafond.
- **Limite** : il faut avoir le fichier. Une police achetée ou téléchargée, oui ; une police « vue sur le PC », il faut aller la chercher dans `C:\Windows\Fonts`.

### B. Utiliser les polices installées, par leur nom

Une commande Rust liste les familles installées (`fontdb`, déjà compilé ; `font-kit` n'apporterait rien de plus et tirerait d'autres dépendances). Le monde enregistre le **nom** de la famille. WebView2 affiche une police installée par son nom, sans fichier ni changement de CSP.

- **Portabilité** : nulle. Sur un autre PC, la police manque et l'app se rabat sur une autre. Le monde n'est plus « autonome » au sens de l'ADR 0001.
- **Exports** :
  - PDF : Typst trouve déjà les polices du PC par leur nom, et peut les intégrer ;
  - site du wiki et ePub : il faudrait lire le fichier sur le disque et le copier dans le site. Les polices livrées avec Windows ou Office sont sous licence Microsoft : leur redistribution dans un site ou un livre n'est en général pas permise. Sans intégration, le lecteur voit sa propre police ;
  - DOCX : le nom seul, comme aujourd'hui.
- **Effort** : faible pour la liste et l'affichage, moyen pour les replis et les avertissements.
- **Risque** : celui d'un monde qui change d'apparence d'un PC à l'autre, sans que l'utilisateur le comprenne.
- **Performance** : la liste se lit une fois par session (quelques centaines de fichiers, de l'ordre de 100 à 500 ms, à mesurer) : c'est déjà ce que fait le premier export PDF.
- **Variante écartée** : l'API web « Local Font Access » (`queryLocalFonts`) donnerait la liste sans Rust, mais elle demande une permission du navigateur dont le comportement dans WebView2 n'est pas garanti, et le Rust possède déjà la liste.

### C. Les deux, avec une seule notion de « police »

Une police est soit **livrée par Atlasaga**, soit **du monde** (option A), soit **de ce PC** (option B). Le même sélecteur les propose partout. Une police de ce PC peut être **copiée dans le monde** d'un geste (« Ajouter au monde »), quand ses droits le permettent : elle devient alors une police du monde, portable et intégrable.

- **Effort** : la somme de A et B, mais les deux partagent le format, le sélecteur et les replis : le surcoût de B après A est faible.
- **Risque** : deux origines à expliquer dans l'interface. Le sélecteur les sépare et dit clairement ce qui suit le monde et ce qui ne le suit pas.

### Tableau

| | A. Importer | B. Système | C. Les deux |
|---|---|---|---|
| Le monde reste autonome (ADR 0001) | ✅ | ❌ (repli) | ✅ pour les polices du monde |
| Intégrée dans le site du wiki | ✅ si la licence le permet | ❌ | ✅ / ❌ selon l'origine |
| Intégrée dans le PDF | ✅ | ✅ si la licence le permet | ✅ |
| Intégrée dans l'ePub | ✅ | ❌ (nommée) | ✅ / nommée |
| DOCX | nommée | nommée | nommée |
| Nouvelle dépendance | non (dépendances déjà compilées) | non | non |
| Migration de la base | non | non | non |
| Répond au retour de test | à moitié (« ajouter ») | à moitié (« installées ») | ✅ |

## Décision : C, en deux temps

D'abord **A** (polices du monde), qui répond au critère d'acceptation de #591 (« suit le monde sur un autre PC »). Ensuite **B** (polices de ce PC), avec « Ajouter au monde ». Les deux temps partagent le format ci-dessous.

### Format : une référence de police, une chaîne

Partout où une clé de police est enregistrée aujourd'hui, on garde **le même champ** et on élargit ses valeurs :

| Valeur | Sens |
|---|---|
| `cinzel`, `garamond`, `ebGaramond`… | une police livrée, clés actuelles inchangées |
| `world:<famille>` | une police du monde, désignée par le **nom de sa famille** (lu dans le fichier) : le gras et l'italique se trouvent parmi les fichiers de cette famille |
| `system:<famille>` | une police de ce PC |

- **Aucune migration** : `theme.headingFont` (`world.json`), `wiki_settings.heading_font` et `body_font`, `reader_settings.font` et `style.font` des maps sont déjà des chaînes. `HeadingFont` devient en Rust un type « référence de police » au lieu d'une énumération fermée, avec la même lecture tolérante.
- **Écriture stricte** : le Rust vérifie la forme (préfixe connu, famille non vide, 100 caractères au plus, sans caractère de contrôle). Une famille `world:` doit exister dans le monde au moment où on la choisit. `check_key` du wiki accepte la nouvelle forme.
- **Versions antérieures** : dans `world.json`, la 1.8 et suivantes lisent une police inconnue comme la police par défaut et **réécrivent la valeur telle quelle** (ADR 0015, §4). Dans la base (wiki, Quill, maps), une version antérieure affiche la police par défaut de l'endroit ; son `check_key` refuserait d'enregistrer des réglages du wiki qui citent encore `world:…`. Accepté : un seul utilisateur, toujours mis à jour vers l'avant (ADR 0004).
- **Les polices du monde** sont des assets ordinaires (`kind = 'other'`, MIME `font/ttf` ou `font/otf`), donc sans migration de la table `assets` (dont le `CHECK` ne connaît que `image`, `audio`, `other`). Une commande `list_world_fonts` lit leurs métadonnées (gardées en mémoire pendant la session) et les groupe par famille. Deux familles du même nom (deux versions d'une police) : la plus récemment importée l'emporte, et la médiathèque le signale.

### Dans l'app

- Une police du monde est chargée par l'API `FontFace` à partir de ses octets (`fetch` sur `bzasset://`, déjà permis par `connect-src`), puis `document.fonts.add`. La CSP `font-src 'self'` **ne change pas** : une police donnée en octets n'est pas une requête de police.
- Une police de ce PC est utilisée par son nom (`font-family`), sans fichier.
- **Repli** : chaque endroit garde sa police par défaut derrière la police choisie (`"<famille>", <police par défaut de l'endroit>, <générique>`) : Alegreya pour les titres du monde, la police du thème fourni pour le wiki, EB Garamond pour Quill, la famille générique pour la map. Une police absente (fichier supprimé, autre PC) n'empêche jamais d'afficher.
- Une police choisie mais absente est **signalée** là où on la choisit (« Absente de ce PC », « Retirée du monde »), jamais par une erreur ailleurs.
- **Accessibilité** : le texte courant de l'interface, **texte des fiches compris**, reste en Alegreya Sans (ADR 0012). Une police libre ne s'applique qu'aux **titres** du thème du monde, comme aujourd'hui, et aux contenus (wiki, lecture de Quill, textes de map), où l'auteur assume son choix. Le contraste ne dépend pas de la police : les deux modes restent couverts par les tokens.

### Où l'on choisit

Un seul composant, le **sélecteur de police** : une liste avec recherche (motif *combobox*, navigable au clavier), groupée en « Atlasaga », « Ce monde » et « Ce PC », chaque nom écrit dans sa propre police, avec un aperçu plus grand (un titre et une phrase de notre cru, traduits) et des pastilles « Suit le monde », « Ne suit pas le monde », « Non intégrable aux exports ». La liste des polices du PC (souvent plusieurs centaines) est virtualisée.

| Endroit | Choix |
|---|---|
| Thème du monde | « Police des titres » de « Modifier » (thème personnalisé) |
| Wiki | « Police des titres » et « Police du texte » du style du site |
| Quill | « Police » des réglages de lecture |
| Map | « Police » d'un texte et des étiquettes de zone, en plus des quatre familles génériques |

Une section **Polices** des réglages du monde liste les polices du monde (familles, styles présents, licence lue dans le fichier, « Utilisé par »), avec « Importer » et « Supprimer ». Supprimer le dernier fichier d'une famille ne réécrit rien : les endroits qui la citent se rabattent sur leur police par défaut, et « Utilisé par » prévient avant (règle de l'ADR 0004 pour un réglage qui dépend d'un asset).

### Licences et exports

À l'import, le Rust lit `OS/2.fsType` et la licence déclarée (table `name`, ID 13 et 14). L'app ne juge pas une licence, elle **montre** ce que dit le fichier et applique les droits d'intégration qu'il déclare :

| `fsType` | Dans l'app | PDF | ePub, site du wiki |
|---|---|---|---|
| Installable (0) | ✅ | ✅ | ✅ |
| Modifiable (8) | ✅ | ✅ | ✅ |
| Aperçu et impression (4) | ✅ | ✅ | ❌, nommée seulement |
| Restreinte (2) | ✅ | ❌, repli et avertissement | ❌, repli et avertissement |
| « Pas de sous-ensemble » (0x100) | ✅ | intégrée entière | intégrée entière |

- **Site du wiki** : une police du monde intégrable rejoint `fonts.css` en `data:`, **réduite aux caractères du site** (`subsetter`, côté Rust, puisqu'il faut lire le fichier), avec son copyright et sa licence dans l'en-tête, comme les polices livrées (condition 2 de l'OFL). Une police de ce PC n'est **jamais** intégrée au site, même si son fichier se dit installable : le site la nomme, puis se rabat sur la police par défaut du thème. Pour l'intégrer, il faut d'abord la copier dans le monde (« Ajouter au monde »). La boîte d'export liste les polices intégrées et celles qui ne le sont pas, avant d'exporter.
- **PDF** : le `FontStore` d'un export reçoit, en plus des polices livrées, les polices du monde citées par les réglages de lecture. Typst intègre un sous-ensemble. Les polices de ce PC y sont déjà.
- **ePub** : une police du monde intégrable devient une ressource du livre (`@font-face` dans la feuille de style). L'occasion d'intégrer aussi les polices livrées, ce que l'ePub ne fait pas aujourd'hui.
- **DOCX** : inchangé, le nom de la police. Intégrer une police dans un DOCX demande un format obfusqué que `docx-rs` ne produit pas : hors de cet ADR.
- **Copier une police de ce PC dans le monde** n'est proposé que si elle est installable ou modifiable, et prévient que la police sera copiée avec le monde (et donc partout où le dossier ira).

### Formats de fichier

**TTF et OTF seulement** : ce sont les formats que Typst, `fontdb` et `ttf-parser` lisent sans rien de plus. WOFF et WOFF2 sont refusés à l'import avec un message : ce sont des formats compressés pour le web, qu'il faudrait décompresser (une dépendance de plus, Brotli) pour le PDF. Les collections `.ttc` sont refusées aussi dans un premier temps (un fichier, plusieurs familles : le modèle « un fichier, une famille » reste simple) ; elles pourront s'ajouter sans changer le format.

## Décisions de Clément

Réglages par défaut acceptés le 2026-12-16 :

1. **Ordre** : d'abord les polices importées dans le monde (option A), ensuite les polices de ce PC (option B, avec « Ajouter au monde »).
2. **Formats** : TTF et OTF seulement ; WOFF, WOFF2 et TTC refusés avec un message.
3. **Bibliothèque partagée** (ADR 0006) : plus tard, hors des étapes ci-dessous.
4. **Texte des fiches** : une police libre ne s'y applique pas ; le texte courant de l'app reste en Alegreya Sans. Les polices libres servent aux titres du monde, au wiki, à Quill et aux maps.
5. **Polices de ce PC et site du wiki** : jamais intégrées au site ; les copier d'abord dans le monde pour qu'elles le soient.

## Plan de réalisation

Chaque étape est une PR, avec la spec (`docs/features/00-interface.md`, `07-wiki.md`, `08-quill.md`, `03-map.md`) à jour.

1. **Rust : polices du monde.** Type MIME des polices, lecture des métadonnées à l'import (`ttf-parser` en dépendance directe, même version), refus des fichiers illisibles, des WOFF, WOFF2 et TTC, commande `list_world_fonts`, type « référence de police » (lecture tolérante, écriture stricte) à la place de `HeadingFont` et de `check_key`. Tests sur des fichiers OFL de `licenses/fonts/`.
2. **Front : chargement et sélecteur.** Chargement `FontFace` des polices du monde citées, repli, composant « sélecteur de police » (sans les polices du PC), section « Polices » des réglages du monde avec « Utilisé par ». Les deux modes, clavier, lecteur d'écran.
3. **Brancher les quatre endroits** : thème du monde, wiki, Quill, map. Une PR par module si le diff est gros.
4. **Exports** : site du wiki (sous-ensemble par `subsetter`, en-tête de licence), PDF (`FontStore` par export), ePub (polices intégrées, livrées comprises). Liste des polices intégrées ou non dans les boîtes d'export.
5. **Polices de ce PC** : commande `list_system_fonts` (`fontdb` en dépendance directe, liste partagée avec Typst, lue une fois par session), groupe « Ce PC » du sélecteur, pastilles et replis, avertissements d'export.
6. **« Ajouter au monde »** pour une police de ce PC installable ou modifiable.
7. **Plus tard (hors de cet ADR)** : les polices dans la bibliothèque partagée (ADR 0006), copiées dans le monde quand on les choisit ; les collections TTC si le besoin vient.
8. **Recette** : un monde avec une police importée, ouvert depuis un autre dossier `BUILDERZ_HOME` (un « autre PC »), puis exporté en site, PDF et ePub ; un monde avec une police de ce PC absente ailleurs.

## Addendum (2026-12-16, #683)

1. **« Pas de sous-ensemble » (`0x100`) et PDF** : la police n'est **pas** intégrée au PDF, contrairement au tableau ci-dessus (« intégrée entière »). Le moteur de PDF (Typst, `krilla`) n'intègre que les caractères utilisés, sans réglage pour l'éviter : respecter la licence passe avant. EB Garamond prend sa place. L'ePub, lui, la reçoit entière.
2. **L'utilisateur le sait avant d'exporter** : l'onglet Export dit si la police accompagne le livre, sinon pourquoi et laquelle la remplace. Les réglages du monde et le sélecteur le disent aussi (« Dans l'app et en ePub »).
3. **Droits illisibles** : un fichier sans table `OS/2`, aux droits contradictoires, ou qui ne permet que les images de la police (`0x200`) est traité comme restreint (#680).
4. **Wiki** : le sélecteur du style du site et l'export du site sont reportés à la refonte du wiki ; ce qui reste à faire est noté dans #591.
