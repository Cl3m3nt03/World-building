# ADR 0023 — Disposition de l'accueil du monde

- **Statut** : proposé (2026-11-28)
- **Contexte** : #646, première partie de #590 (retours de test : « Accueil du monde personnalisable »)

## Contexte

L'accueil d'un monde (onglet Home) a une disposition fixe : sous l'en-tête et les chiffres, l'aperçu du graphe et les documents récents l'un sous l'autre, « Gérer » à droite. Le testeur veut la changer comme les sections d'une fiche : déplacer les blocs, régler leur taille, en ajouter dans les places libres, et de nouveaux blocs arrivent (derniers chapitres, fiches d'un type, #647 et #648). Il faut un modèle de disposition et un endroit où le garder.

## Décision

1. **Des lignes de blocs, en douzièmes.** Sous l'en-tête et les chiffres (qui restent fixes : c'est le monde lui-même), l'accueil est une suite de **lignes** ; une ligne porte un à trois **blocs**, chacun large d'un nombre de douzièmes de la ligne (`span`, de 3 à 12). Ce que les blocs d'une ligne laissent est une **place libre**. C'est le modèle des blocs côte à côte d'une fiche (M3, 3.11 : glisser sur le quart gauche ou droit d'un bloc, trois par ligne au plus, bord qui partage la largeur), avec une différence : un bloc n'est pas obligé de remplir sa ligne, d'où les places libres et un bord au bout de la ligne. Les douzièmes donnent les proportions utiles (quart, tiers, moitié, deux tiers, trois quarts) en entiers, simples à valider.
2. **Format** : dans `world.db`, table `ui_state` (ADR 0005), clé `home` :
   ```json
   { "lines": [ { "blocks": [ { "id": "graph", "kind": "graph", "span": 9 },
                              { "id": "manage", "kind": "manage", "span": 3 } ] },
                { "blocks": [ { "id": "recent", "kind": "recent", "span": 9 } ] } ] }
   ```
   Les lignes sont imbriquées (et non une liste plate avec un identifiant de ligne, comme les blocs d'une fiche, qui devaient rester lisibles par une version plus ancienne) : aucune version plus ancienne ne lit cette clé. Les options propres à un genre de bloc (type, propriétés, tri, nombre) s'ajouteront comme champs facultatifs du bloc.
3. **Pas de clé, disposition par défaut.** Un monde dont l'accueil n'a jamais été changé n'a pas de clé `home` et s'ouvre sur la disposition d'avant : le graphe (9/12) et « Gérer » (3/12) sur une ligne, les documents récents (9/12) dessous. La disposition par défaut est connue du front seul ; « Rétablir la disposition » efface la clé.
4. **Lecture tolérante, bloc par bloc** : un JSON illisible donne la disposition par défaut ; un bloc illisible (un genre ajouté par une version plus récente) est écarté, les autres restent. **Écriture bornée** par le Rust : identifiants non vides, courts et uniques, largeurs ramenées entre 3 et 12, trois blocs par ligne, une ligne plus large que le tout partagée à parts égales, lignes vides retirées, 40 lignes au plus. Le front range aussi la disposition à la lecture et après chaque changement (genres connus, genres uniques une fois).
5. **Commandes** : `get_home_layout` (`null` : la disposition par défaut) et `set_home_layout` (`null` : l'effacer), qui rend la disposition telle qu'enregistrée.
6. **Pas de nouvelle dépendance** : le glisser-déposer reste dnd-kit (ADR 0001), la grille est celle de CSS.

## Alternatives écartées

| Alternative | Raison |
|---|---|
| Une grille libre à positions et hauteurs fixes (type tableau de bord, `x`, `y`, `w`, `h`) | Les blocs de l'accueil ont la hauteur de leur contenu (une liste qui grandit, un graphe) : des hauteurs fixes couperaient le contenu ou laisseraient des vides. Il faudrait aussi une bibliothèque de plus, et un geste différent de celui des fiches. |
| Des colonnes contenant des piles de blocs | Reproduit exactement « Gérer » à côté des deux autres blocs, mais ajoute un niveau (colonne puis bloc) au glisser-déposer et au clavier, pour un gain visuel nul : « Gérer » est plus court que le graphe, la place à droite des documents récents était déjà vide. |
| `world.json` (ADR 0004) | Réécrit en entier à chaque bord glissé ; les options des blocs (listes de propriétés) l'allongeraient. La disposition change souvent : c'est un état d'interface. |
| Une table dédiée (migration) | La forme évoluera avec chaque genre de bloc : `ui_state` garde le JSON sans migration, sauvegardé avec la base. |

## Conséquences

- Pas de migration ; `schemaVersion` ne change pas.
- La disposition suit le monde (copie du dossier, sauvegarde de la base) mais n'est pas une donnée du monde : un export peut l'ignorer.
- Chaque nouveau genre de bloc ajoute une valeur à `HomeBlockKind` ; une version plus ancienne de l'app l'écarte à la lecture sans perdre les autres blocs (et le perd si elle réenregistre la disposition, comme pour ADR 0004).

## Addendum (2026-12-16) — hauteur d'un bloc (#658, retour de test #655)

Le testeur veut aussi régler la **hauteur** d'un bloc : à côté d'un bloc court, une ligne laisse un vide sous lui. La décision 1 ne change pas (lignes de blocs en douzièmes, hauteur du contenu par défaut) ; on y ajoute une hauteur facultative.

1. **Champ facultatif `rows`** sur un bloc : sa hauteur en **rangées** de 2,5 rem. Absent (ou `null`), le bloc a la hauteur de son contenu, comme avant : toute disposition déjà enregistrée reste valide et ne change pas d'aspect.
   ```json
   { "id": "manage", "kind": "manage", "span": 3, "rows": 12 }
   ```
2. **Bornes** : de 4 rangées (10 rem) à 30 (75 rem), ramenées dans ces bornes par le Rust à l'écriture et à la lecture, et par le front (une valeur illisible est retirée). Le contenu plus long défile dans le bloc ; un contenu qui sait se dimensionner (l'aperçu du graphe) remplit la hauteur.
3. **Pourquoi des rangées plutôt que des pixels** : comme les douzièmes pour la largeur, des entiers simples à valider, un pas assez fin pour aligner deux blocs voisins, et une hauteur qui suit la taille du texte (rem).
4. **Compatibilité** : une version plus ancienne ignore `rows` à la lecture (champ inconnu) et le perd si elle réenregistre la disposition, comme les options des blocs (décision 2). Pas de migration ; `schemaVersion` ne change pas.

L'alternative d'une grille à hauteurs fixes pour tous les blocs (écartée plus haut) reste écartée : la hauteur reste celle du contenu tant qu'on ne la règle pas.
