# Beer Terminal

Un terminal interactif mondial sur le secteur de la bière : marchés, entreprises cotées, tendances, réglementation et actualités.

Projet académique en cours de construction. L'interface est en anglais; ce guide explique comment la lancer.

## Lancer le site sur son ordinateur

1. Installer Node.js (version 20 ou plus récente).
2. Ouvrir un terminal dans le dossier du projet.
3. Taper `npm install`, puis `npm run dev`.
4. Ouvrir l'adresse locale affichée (habituellement `http://localhost:5173`).

Pour vérifier la version publiable, taper `npm run build`.

## Utiliser le globe

- Le globe orthographique tourne automatiquement. Faites-le glisser horizontalement et verticalement pour changer d'hémisphère; le bouton pause/reprise donne le contrôle de l'animation.
- Utilisez la roulette de la souris ou les boutons `+` / `−` pour zoomer/dézoomer.
- Cliquez sur un pays pour ouvrir sa fiche et la carte zoomée.
- La couche **Indicator** filtre par catégorie, indicateur et année; sa légende est calculée sur les valeurs source disponibles. Une carte grise signifie absence de valeur, jamais zéro. La fiche du pays montre son historique disponible et le compare à l'agrégat mondial publié, lorsqu'il existe, ainsi qu'à la moyenne non pondérée des pays cartographiés.
- La rubrique **Countries** contient les 177 pays et territoires dessinés sur la carte, avec recherche et fiches.
- La rubrique **Compare** permet de comparer jusqu'à quatre pays.
- Le sélecteur **Trend / Brand** permet de choisir une tendance ou une marque AB InBev.
- Les données de présence géographique des marques ne sont pas encore vérifiées : le mode Brand n'affirme donc pas qu'une marque est distribuée dans un pays.

## Couverture des données

Les fiches de tous les territoires sont disponibles, mais cela ne signifie pas que leurs statistiques sectorielles sont déjà collectées. La plupart des indicateurs de marché, de démographie et de réglementation sont `Not available` jusqu'à vérification par une source. La liste JSON des profils indique explicitement les lacunes par pays; elle ne crée pas de chiffres fictifs.

Le registre `public/data/indicators.json` distingue les indicateurs propres à la bière du contexte général. Le jeu rafraîchi depuis l'API de la Banque mondiale conserve l'identifiant pays, l'année observée, la valeur, le code d'indicateur et l'horodatage de collecte. La consommation totale d'alcool est un indicateur de contexte OMS, pas une mesure de consommation de bière. La population et le PIB par habitant ne sont pas des mesures de demande ou de chiffre d'affaires de la bière. Aucun jeu de données mondial comparable de volume de bière n'est intégré à ce jour. Une absence d'observation reste absente; elle n'est jamais remplacée par zéro. Le fichier livré peut ne contenir aucune observation si l'API est inaccessible : l'interface l'indique au lieu de fabriquer une carte de chaleur.

Le workflow GitHub Pages actualise ces séries chaque semaine avant de construire le site. Pour demander la mise à jour localement, exécuter `npm run data:refresh` (connexion Internet requise), puis `npm run build`. Le script échoue explicitement si la source ne répond pas ou renvoie un format inattendu.

## Sources cartographiques

Les limites des pays sont fournies par Natural Earth via le paquet `world-atlas` et conservées dans `public/data/countries-110m.json`. La géométrie est disponible hors ligne; les crédits et la licence du paquet sont dans `public/data/world-atlas-LICENSE.txt`.

La carte est au niveau pays. Les frontières infranationales, les sites de brasserie et leurs coordonnées ne sont ajoutés qu'après vérification de sources.

## Publication

Le site public est construit par GitHub Actions et publié avec GitHub Pages à l'adresse `https://1234hugostial.github.io/beer-terminal/`. Les données de recherche et le workflow d'actualités existants sont conservés dans le dépôt.

Pour autoriser le premier déploiement, ouvrir **Settings → Pages**, choisir **GitHub Actions** comme source, puis lancer **Actions → Deploy Beer Terminal → Run workflow** si le premier essai a échoué avant l'activation.

## Données bière intégrées

`public/data/library.json`, `breweries.json` et `companies.json` alimentent les fiches pays, la carte, la comparaison, les brasseurs et les actualités. Sources : classeur `base_mondiale_biere.xlsx` et `data_points_biere.csv`, BarthHaas Hop Report 2024/2025 (chiffres cités avec la source, le PDF n'est pas publié ici), Our World in Data (tranches lues sur la carte, CC BY), Open Brewery DB, et `data/companies/tier-a`. Les valeurs issues d'une lecture automatique sont à contrôler avant toute présentation.

Marques par pays, bière sans alcool et croissance Kirin (17/12/2026) : ajoutées depuis des pages de brasseurs, des dépôts SEC, Wikipedia et la presse, avec la source de chaque ligne dans `library.json`. Listes partielles, à vérifier avant présentation.
