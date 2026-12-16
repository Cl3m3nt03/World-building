# ADR 0022 — Vue calendrier et semaine du monde

- **Statut** : accepté (2026-12-16)
- **Contexte** : #589 (partie « Calendrier »), retours de test (« une vue calendrier semaine / mois / année, liée à la frise dans les deux sens ; renommer les jours de la semaine et choisir leur nombre », confirmés le 2026-12-16 : choisir un jour et y poser des évènements, renommer les jours, régler le nombre de jours d'une semaine), notes de l'agent de la frise sur #589, ADR 0011, 0014, 0018

## Contexte

La partie « Frise » de #589 est livrée : dates minimum et maximum (#628, migration 0026), placement au jour près dans le calendrier du monde (#635), défilement au-dessus et en dessous des pistes (#639). Restent la vue calendrier et la semaine.

Ce qui existe :

- **Le calendrier du monde** (`world.json`, champ `calendar`, ADR 0011) : des ères et des mois (nom, nombre de jours). Il est lu avec tolérance (`src-tauri/src/world/calendar.rs`) ; il n'a **aucune notion de semaine**. Il se règle dans *Réglages du monde › Calendrier* (`CalendarSection.tsx`).
- **Les dates** : un nombre de jours depuis l'an 0 et une précision (`year`, `month`, `day`). Les éléments de frise (`timeline_items` : piste, carte facultative, début, fin facultative, précision) et les propriétés « Date » des fiches (ADR 0014) ont la même forme. `src/features/timelines/calendar.ts` sait passer d'une date aux jours et inversement (`toDays`, `fromDays`, `lastDay`, `yearLength`, `eraYear`, `formatDate`).
- **Pas d'années bissextiles** (ADR 0011) : une année vaut toujours la somme de ses mois.
- **Une frise** est un document (sidebar, corbeille, wiki) ; elle a toujours au moins une piste (`delete_track` refuse la dernière). Un monde peut avoir plusieurs frises, et aucune n'est « la frise par défaut ».
- **Le wiki** montre une frise visible en lecture, et l'export du site l'écrit.

## Les questions à trancher

1. Comment décrire la semaine, sans déplacer aucune date enregistrée ?
2. Où vit le calendrier : une vue d'une frise, une page du monde, ou un nouveau genre de document ?
3. Quelle frise et quelle piste reçoivent un élément créé depuis le calendrier ?
4. Comment montrer, dans des cases de jours, ce qui n'est daté qu'à l'année ou au mois ?
5. Les dates des fiches y apparaissent-elles ? Et dans le wiki ?

## La semaine (commune à toutes les options)

Un champ facultatif `week` dans `calendar` :

```json
"calendar": {
  "eras": [],
  "months": [{ "name": "Brume", "days": 30 }],
  "week": { "days": ["Lunaire", "", "Forgeron", "Ventôse", "Sabbat"], "dayZero": 2 }
}
```

- `days` : les jours de la semaine, dans l'ordre ; leur nombre est la longueur de la semaine, **réglable de 2 à 20 jours**. Un nom vide s'écrit « Jour 2 » (traduit), comme un mois sans nom. 60 caractères au plus par nom, comme les mois et les ères.
- `dayZero` : la place, dans la semaine, du premier jour de l'an 0 (de 0 à `days.length - 1`). Le jour de la semaine d'une date est `(jours + dayZero) mod longueur`, en modulo euclidien pour les dates avant l'an 0.
- **Absent** : la semaine par défaut, **du lundi au dimanche**, sept jours nommés dans la langue de l'app (lundi… dimanche, Monday… Sunday), avec l'an 0 qui commence un lundi. Une valeur par défaut n'est pas écrite (ADR 0004). Dès qu'on la règle (un nom, le nombre de jours, le premier jour), la semaine est écrite en entier : les noms par défaut deviennent alors des noms du monde, dans la langue où ils ont été écrits, et se renomment librement.
- **Rien ne bouge** : les dates restent des jours. Changer la longueur de la semaine, un nom ou `dayZero` ne change que le jour de la semaine affiché.
- Dans les réglages, on ne saisit pas `dayZero` : on dit « le 1er Brume 300 AdA est un *Forgeron* », et l'app en déduit `dayZero`. Un exemple en direct montre la date d'un jour avec son nom de semaine.
- **La semaine est continue** : elle court d'un mois à l'autre et d'une année à l'autre, sans recommencer. Une semaine qui recommence chaque mois ou chaque année, ou des jours hors semaine (fêtes intercalaires), pourront s'ajouter par un champ de plus, lu avec tolérance.
- **Lecture tolérante**, comme le reste du calendrier : une semaine illisible (longueur hors bornes, `dayZero` hors de la semaine) est la semaine par défaut, avec un avertissement dans le journal, et le reste du calendrier est gardé. À partir de cette version, le calendrier **garde ses clés inconnues** (comme le thème depuis l'ADR 0015, #547).
- **Version antérieure** : elle ignore `week`, et comme elle réécrit `world.json` à chaque ouverture, elle **perd la semaine** dès qu'elle ouvre le monde. Accepté, comme pour l'ADR 0015 : un seul utilisateur, toujours mis à jour vers l'avant, et seuls des noms de jours sont en jeu, jamais une date. (Mettre la semaine hors de `calendar`, en clé de premier niveau gardée par la 1.8 et suivantes, éviterait cette perte mais séparerait deux moitiés d'un même réglage.)
- **Années bissextiles : hors de cet ADR.** Les ajouter plus tard changera la date lue pour un même nombre de jours après le premier jour ajouté : il faudra alors choisir entre garder les jours (les dates affichées glissent) et garder les dates affichées (une migration recalcule les jours). La vue calendrier rend ce manque plus visible, mais ne le crée pas.

## Où vit le calendrier : options

### A. Une vue de chaque frise

La page d'une frise gagne une bascule **Frise / Calendrier**. Le calendrier montre les éléments de **cette frise**, avec ses pistes et leurs couleurs.

- **Liaison dans les deux sens** : évidente, ce sont les mêmes éléments, la même requête, le même Ctrl+Z. Créer depuis le calendrier crée un élément de cette frise.
- **Quelle piste** : un choix dans la petite fenêtre de création, présélectionné sur la dernière piste utilisée dans la session, sinon la première (une frise en a toujours une).
- **Effort** : moyen. Aucune nouvelle donnée hors de la semaine, aucune migration.
- **Risque** : faible. Le calendrier est une autre façon de dessiner ce qui existe.
- **Limite** : pas de vue de toutes les frises à la fois.

### B. Une page « Calendrier du monde »

Une page du monde (comme la médiathèque, depuis Home) qui montre les éléments de **toutes** les frises et les dates des fiches.

- **Liaison** : il faut choisir la frise **et** la piste de chaque élément créé, ou une frise cible réglée une fois (et créée à la première utilisation s'il n'y en a pas).
- **Effort** : plus élevé. Une requête des éléments de toutes les frises sur une période (nouvelle commande), une règle de frise cible, des filtres par frise.
- **Risque** : moyen. Beaucoup de frises dans une même case ; la notion de frise cible est un réglage de plus à expliquer.
- **Gain** : la vue d'ensemble du monde.

### C. Un nouveau genre de document « calendrier »

Un document (sidebar, corbeille, épingles, wiki) qui choisit les frises qu'il montre et celle qui reçoit les nouveaux éléments.

- **Effort** : élevé. Une migration qui refait `documents` (son `CHECK` sur `kind`, comme pour la frise), une table `calendars` (frises sources, frise et piste cibles), la sidebar, le wiki et la recherche.
- **Risque** : moyen. Un document qui n'a pas de contenu à lui, seulement un regard sur d'autres : supprimer une frise source doit le laisser lisible.
- **Gain** : plusieurs calendriers nommés (« Campagne », « Histoire du royaume »).

### Tableau

| | A. Vue d'une frise | B. Page du monde | C. Document |
|---|---|---|---|
| Frise et piste d'un nouvel élément | cette frise ; piste choisie | à choisir, ou frise cible | réglées par le document |
| Migration | non | non | oui (`documents`, `calendars`) |
| Toutes les frises à la fois | ❌ | ✅ | ✅ (celles choisies) |
| Wiki | la page de la frise | une page à part | un document visible ou non |
| Effort | moyen | élevé | élevé |

## Décision : A

Le calendrier est **une vue de chaque frise**. C'est la lecture la plus directe de « lié dans les deux sens » : rien à synchroniser, rien à choisir de plus qu'une piste. B reste possible ensuite avec les mêmes composants (la grille ne dépend que du calendrier et d'une liste d'éléments).

### Les trois vues

- **Mois** (par défaut) : une colonne par jour de la semaine, nommée (nom court, nom entier en info-bulle et pour le lecteur d'écran), une ligne par semaine. Le premier jour du mois tombe dans sa colonne ; les cases hors du mois sont vides et atténuées. Un mois de 400 jours (le maximum) fait une longue grille qui défile.
- **Semaine** : une colonne par jour, chacune avec la liste entière de ses éléments (le format n'a pas d'heures). Précédente et suivante passent d'un mois ou d'une année à l'autre.
- **Année** : les mois de l'année en petites grilles (jusqu'à 24) ; un jour qui a des éléments est marqué ; un clic ouvre le mois sur ce jour.
- **Ouverture** : sur la date de l'élément sélectionné, sinon la date minimum de la frise, sinon son premier élément, sinon le 1er jour de l'an 0. L'adresse garde la vue et la date (`?view=calendar&scale=month&at=<jours>`), et la bascule Frise / Calendrier garde la date au centre.
- Les ères ne changent rien aux cases : l'en-tête écrit la date dans le calendrier du monde (« Brume 300 AdA »).

### Précision et périodes

| Élément | Mois et semaine | Année |
|---|---|---|
| Évènement au jour | dans sa case | marque sur son jour |
| Période au jour | une barre sur les cases qu'elle couvre, coupée à chaque ligne | marques sur ses jours |
| Daté au mois (évènement ou période) | dans un bandeau « Tout le mois » au-dessus de la grille | sous le nom du mois |
| Daté à l'année | dans un bandeau « Toute l'année » | en tête de l'année |

Un élément moins précis n'est **jamais** posé sur le 1er du mois ou de l'année : ce serait affirmer une date que l'auteur n'a pas donnée. Une case trop pleine montre les premiers éléments et « + N », qui ouvre la liste du jour.

### Éditer depuis le calendrier

- Un clic (ou Entrée) sur un jour libre ouvre une petite fenêtre : titre, piste, « Ajouter ». L'élément créé est un évènement daté au jour, par `save_timeline_item`, comme sur la frise.
- Maj+clic sur un second jour, ou glisser d'un jour à l'autre, crée une période.
- Tirer un élément daté au jour vers un autre jour le déplace (une période garde sa durée) ; au clavier, Alt+flèches, comme sur la frise. Un élément des bandeaux s'ouvre dans le panneau d'élément, où l'on peut préciser sa date.
- Le panneau d'élément est celui de la frise. Ctrl+Z annule dans les deux vues, avec un seul historique.
- Ce qui est créé ou changé dans une vue est aussitôt dans l'autre : c'est la même donnée.

### Dates des fiches

Un calque facultatif **« Dates des fiches »**, **éteint par défaut**, montre, en lecture, les propriétés « Date » des fiches du monde tombant dans la période visible (icône et couleur du type, nom de la fiche et de la propriété ; un clic ouvre la fiche). Elles ne créent aucun élément de frise (ADR 0014). Une action « Placer sur cette frise » en fait un élément qui représente la fiche, à cette date et avec cette précision. Une commande Rust donne ces dates sur une période (`card_dates_between`), sans nouvelle table.

### Wiki

- Dans l'app, la page d'une frise visible gagne la même bascule, en lecture seule.
- **Export du site** : **pas de calendrier** dans un premier temps (l'export garde la frise). Plus tard, si le besoin vient, une page par mois qui a des éléments, en HTML statique : jamais une page par mois de toute l'histoire, qui pourrait en compter des milliers. Ce sera un autre ADR ou une issue à part.

### Accessibilité, thèmes, performance

- La grille est une grille ARIA : flèches d'un jour à l'autre, Début et Fin pour le début et la fin de la semaine, Page précédente et Page suivante pour le mois. Chaque case a un nom complet (« 12 Brume 300 AdA, Forgeron, 2 éléments »). La couleur d'une piste n'est jamais la seule information : le titre est toujours écrit.
- Tokens seulement, dans les deux modes ; les couleurs de pistes restent celles de la palette (ADR 0018, les pistes n'ont pas de couleur libre).
- La grille se calcule dans le front à partir du calendrier (`calendar.ts`, plus une fonction de jour de la semaine) ; les éléments de la frise sont déjà chargés en entier. Seules les dates des fiches demandent une requête, bornée à la période visible.

## Décisions de Clément

Retours de test du 2026-12-16 et réglages par défaut :

1. **Une vue de chaque frise** (bascule Frise / Calendrier). Une page du monde qui mêle toutes les frises pourra venir plus tard, avec les mêmes composants.
2. **Semaine par défaut : du lundi au dimanche**, aux noms de la langue de l'app ; les jours se **renomment** et leur **nombre se règle** (de 2 à 20).
3. **Semaine continue** : elle ne recommence ni à chaque mois ni à chaque année.
4. **Dates des fiches** : un calque, **éteint par défaut**.
5. **Export du wiki** : sans calendrier dans un premier temps.
6. Confirmé par le testeur : **choisir un jour et y poser des évènements** depuis le calendrier.

## Plan de réalisation

Chaque étape est une PR, avec `docs/features/09-frise.md` à jour.

1. **Rust : la semaine.** Champ `week` de `WorldCalendar` (lecture tolérante, bornes 2 à 20, valeur par défaut non écrite : une semaine absente reste absente, et le front lui donne les noms lundi… dimanche par l'i18n), clés inconnues du calendrier gardées, `set_world_calendar` inchangé dans sa forme. Tests (semaine absente, illisible, gardée à la réécriture).
2. **Réglages : la semaine.** Section « Semaine » du calendrier du monde : nombre de jours (2 à 20), noms (lundi… dimanche par défaut), « le … est un … », exemple en direct. Calcul du jour de la semaine et de la grille d'un mois dans `calendar.ts`, testés (dates avant l'an 0, mois qui ne font pas un nombre entier de semaines).
3. **Vue Mois** dans la page de la frise : bascule, adresse, bandeaux, barres des périodes, « + N », navigation et clavier, en lecture.
4. **Vues Semaine et Année.**
5. **Éditer depuis le calendrier** : créer un évènement ou une période, tirer, Alt+flèches, panneau d'élément, Ctrl+Z partagé avec la frise.
6. **Dates des fiches** : commande `card_dates_between`, calque, « Placer sur cette frise ».
7. **Wiki** : bascule en lecture dans l'app ; l'export du site reste sans calendrier.
8. **Recette** : un calendrier de 13 mois de 28 jours et d'une semaine de 5 jours nommés, des éléments au jour, au mois et à l'année, des périodes à cheval sur deux mois, une création dans chaque vue retrouvée dans l'autre ; changer la longueur de la semaine ne déplace aucun élément.
