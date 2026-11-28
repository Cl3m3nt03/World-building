# ADR 0019 — Point focal des images recadrées

- **Statut** : proposé (2026-11-28)
- **Contexte** : #637, retour de test de #587 (« Bannières : choisir la partie visible de l'image »)

## Contexte

Plusieurs images sont recadrées pour remplir leur cadre (`object-fit: cover`) : la couverture de la Home (image principale du monde), la bannière du wiki, l'image d'une fiche (portrait 3:4 ou paysage 16:9) et l'en-tête d'un chapitre de Quill (4:1 dans l'espace d'écriture, 3:1 dans la lecture). Le cadrage est toujours centré : un visage en haut d'une image ou un horizon en bas peuvent disparaître, sans moyen de le corriger.

## Décision

1. **Un point focal par image recadrée**, gardé avec la référence de l'image : `x` et `y` en pourcentage (0 à 100), la valeur `object-position` de CSS. Le centre (50, 50) est ce que toutes les images montraient avant : c'est la valeur par défaut, et la donnée est compatible vers l'arrière.
2. **Où il est gardé** :
   - dans la base (migration 0028), deux colonnes entières par image, `NOT NULL DEFAULT 50`, bornées par un `CHECK` : `cards.image_focus_x/y`, `chapters.header_focus_x/y`, `wiki_settings.banner_focus_x/y` ;
   - dans `world.json`, pour l'image principale : `"mainImageFocus": { "x": 40, "y": 10 }`, absent au centre (un monde sans point focal est réécrit à l'identique), lu avec tolérance (une valeur illisible est le centre, avec un avertissement dans le journal).
3. **Changer d'image remet le point au centre** ; reprendre la même image le garde. Le Rust le fait pour la fiche, le chapitre et l'image principale ; le wiki l'envoie avec ses réglages. Une fiche dupliquée garde le sien.
4. **Commandes** : `set_card_image_focus`, `set_chapter_header_focus`, `set_world_main_image_focus` ; le wiki passe par `save_wiki_settings` (`bannerFocus`, facultatif à la lecture). Un point hors de 0 à 100 est refusé.
5. **Rendu** : partout où l'image est recadrée, l'app pose `object-position` (fiche et ses vignettes du canvas et des arbres, tuiles et diaporama du wiki, couverture, en-têtes). L'export du wiki l'écrit dans la page (bannière, diaporama, tuiles). Les exports du livre (PDF, DOCX, ePub) gardent l'en-tête tel qu'ils le font aujourd'hui (entier en DOCX et ePub, centré en PDF).

## Alternatives écartées

| Alternative | Raison |
|---|---|
| Recadrer l'image (une nouvelle image dans la médiathèque) | Perte de qualité, une image de plus à gérer, et le cadre change de forme selon l'écran (4:1, 3:1, 3:4) : un point focal vaut pour toutes les formes. |
| Un point focal par image de la médiathèque | Une même image peut servir de bannière et d'image de fiche avec des cadrages différents. |
| Une colonne JSON | Deux entiers bornés se vérifient dans le schéma et se lisent sans analyse. |

## Conséquences

- Une version plus ancienne d'Atlasaga refuse d'ouvrir un monde migré (règle de toujours, ADR 0001) ; elle ignorerait de toute façon `mainImageFocus`.
- Les miniatures de la liste des mondes restent centrées (elles sont mises en cache à part).
