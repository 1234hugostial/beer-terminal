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

- Le globe tourne automatiquement. Faites-le glisser pour le tourner à la main.
- Utilisez la roulette de la souris ou les boutons `+` / `−` pour zoomer.
- Cliquez sur un pays pour ouvrir sa fiche et la carte zoomée.
- La rubrique **Countries** contient les 177 pays et territoires dessinés sur la carte, avec recherche et fiches.
- La rubrique **Compare** permet de comparer jusqu'à quatre pays.
- Le sélecteur **Trend / Brand** permet de choisir une tendance ou une marque AB InBev.
- Les données de présence géographique des marques ne sont pas encore vérifiées : le mode Brand n'affirme donc pas qu'une marque est distribuée dans un pays.

## Couverture des données

Les fiches de tous les territoires sont disponibles, mais cela ne signifie pas que leurs statistiques sectorielles sont déjà collectées. La plupart des indicateurs de marché, de démographie et de réglementation sont `Not available` jusqu'à vérification par une source. La liste JSON des profils indique explicitement les lacunes par pays; elle ne crée pas de chiffres fictifs.

## Sources cartographiques

Les limites des pays sont fournies par Natural Earth via le paquet `world-atlas` et conservées dans `public/data/countries-110m.json`. La géométrie est disponible hors ligne; les crédits et la licence du paquet sont dans `public/data/world-atlas-LICENSE.txt`.

La carte est au niveau pays. Les frontières infranationales, les sites de brasserie et leurs coordonnées ne sont ajoutés qu'après vérification de sources.

## Publication

Le site public est construit par GitHub Actions et publié avec GitHub Pages à l'adresse `https://1234hugostial.github.io/beer-terminal/`. Les données de recherche et le workflow d'actualités existants sont conservés dans le dépôt.

Pour autoriser le premier déploiement, ouvrir **Settings → Pages**, choisir **GitHub Actions** comme source, puis lancer **Actions → Deploy Beer Terminal → Run workflow** si le premier essai a échoué avant l'activation.
