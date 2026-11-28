# ADR 0018 — Couleurs libres des types et de la map

- **Statut** : proposé (2026-11-28)
- **Contexte** : #627, retour de test de #587 (« Couleur personnalisée (spectre RGB) en plus des pastilles »)

## Contexte

La couleur d'un type de fiche (`card_types.color`), d'une épingle (`color`) et d'une zone de map (`fillColor`, dans le JSON de la map) est le **nom** d'une des neuf couleurs de la palette (`red`, `orange`… `slate`). Chaque nom a une valeur par mode, réglée à la main pour rester lisible (`--bz-type-<nom>` dans `tokens.css`, 5:1 au moins sur les surfaces). Le Rust refuse tout autre nom pour un type ; la map ne vérifie que la longueur.

Un testeur veut choisir sa couleur librement, comme l'accent d'un thème du monde.

## Décision

1. **Format** : la même colonne (ou le même champ JSON) garde soit un nom de la palette, soit une couleur libre **`#rrggbb`**, enregistrée en minuscules. Aucune migration : la colonne est déjà un `TEXT` sans contrainte, et les noms existants restent valables tels quels. `validate_color` (`card_types.rs`) accepte désormais les deux formes. Les pistes de la frise gardent la palette seule (rien ne change pour elles).
2. **Affichage** : une couleur libre n'est jamais montrée telle quelle. Chaque mode en reçoit une **variante**, assombrie en clair ou éclaircie en sombre juste assez pour 4,5:1 sur les fonds du mode, avec un texte posé dessus à 4,5:1 (la règle de l'accent du monde, au seuil du texte, puisqu'une couleur de type colore aussi du texte). Une couleur déjà lisible ne change pas.
3. **Choix du mode** : `typeColor` (`features/card-types/colors.ts`) rend `color-mix(in srgb, <sombre> calc(var(--bz-scheme-dark, 0) * 100%), <clair>)`. `--bz-scheme-dark` vaut 0 dans les jeux de tokens clairs et 1 dans les sombres. La variante suit donc le jeu en vigueur là où elle est posée, comme un token : l'app, le wiki (`data-wiki-scheme`), Quill (`data-quill-scheme`) et l'aperçu des thèmes. Le graph, dessiné sur un canvas, lit `--bz-scheme-dark` et prend la variante en JavaScript. L'export du wiki écrit `--bz-scheme-dark` du mode exporté dans `style.css`.

## Compatibilité

- Un monde sans couleur libre est inchangé, octet pour octet.
- Une version plus ancienne d'Atlasaga ouvre un monde qui en contient : elle lit la couleur comme un nom inconnu et l'affiche en ardoise. Elle ne la réécrit que si l'on choisit une autre couleur pour ce type.

## Alternatives écartées

| Alternative | Raison |
|---|---|
| Une colonne de plus (`custom_color`) | Il faudrait une migration et deux sources à concilier, pour une valeur qui en remplace une autre. |
| Montrer la couleur libre telle quelle | Un jaune pâle disparaît sur le vélin, un bleu nuit sur l'encre : l'interface ne serait plus AA. |
| `light-dark()` de CSS | Il suit `color-scheme`, que seule la racine porte : le wiki ou Quill dans un autre mode que l'app auraient la mauvaise variante. |
