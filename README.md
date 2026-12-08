# Embiez Game

*Un GTA-like low-poly sur l'île des Embiez — un POC écrit à 100 % avec Mistral Vibe.*

![Stack](https://img.shields.io/badge/Three.js-Vite-blue) ![Type](https://img.shields.io/badge/type-POC-orange)

## 🎮 Qu'est-ce que c'est ?

**Embiez Game** est un petit jeu de type **GTA-like / FPS** qui se déroule sur une
reproduction de l'**île des Embiez** (Var, France). Direction artistique façon
*Wind Waker / GTA III* : low-poly, couleurs vives, contour noir "toon" et
brouillard de distance.

Le projet est avant tout un **POC (proof of concept)** : l'objectif est
d'explorer comment un agent de développement comme **Mistral Vibe** peut
concevoir, structurer et faire évoluer un vrai jeu 3D en JavaScript —
sans aucune dépendance ajoutée, en restant lisible et modulaire.

## ✨ Ce qu'il y a dedans

- **Une vraie île** : terrain issu des données altimétriques IGN (RGE ALTI 5 m,
  2 km × 2 km), décor généré depuis OpenStreetMap — routes, ~160 bâtiments,
  500 pins, pontons.
- **Un joueur FPS** : revolver façon *XIII*, course, saut, nage en eau profonde,
  vue à la première personne et caméra debug.
- **Des véhicules pilotables** : pick-up, voilier, bateau à moteur, jetski
  (avec drive-by !), hélicoptère… et même un petit train touristique.
- **Un monde vivant** : 200 civils, policiers qui interviennent si vous
  agressez quelqu'un, trafic, chevaux, oiseaux, daupins, chats et chiens.
- **Un cycle jour/nuit** complet (24 min) avec étoiles, fenêtres allumées et
  phares des véhicules.
- **5 missions** reliées entre elles (filature, contrebande de pastis,
  course-poursuite, interception en mer, assaut final de la "Tour"), avec
  récompenses en €, mini-carte, boussole et générique de fin.
- **Des extras** : boutique (gilet pare-balles, bazooka), maison achetable,
  mini-jeu de tennis, pêche.

## 🛠️ Stack technique

| Brique | Choix |
|---|---|
| Rendu 3D | [Three.js](https://threejs.org) |
| Build / dev | [Vite](https://vite.dev) |
| Langage | JavaScript ES modules (pas de TypeScript) |
| Physique | arcade, maison |
| HUD | HTML/CSS simple |
| Dépendances ajoutées | **aucune** |

## 🚀 Lancer le jeu

En ligne (GitHub Pages, déploiement automatique) :
**https://niamor-dev91.github.io/embiez-game/**

En local :

```bash
npm install
npx vite --port 5173 --strict
# puis http://localhost:5173/embiez-game/
```

## 🎯 Commandes

- **ZQSD** (ou WASD) : se déplacer — `Shift` courir, `Espace` sauter
- **Souris** (pointer lock) : viser ; clic pour tirer
- **E** : interagir / monter dans un véhicule / acheter
- **F8** : basculer caméra joueur / caméra debug libre

## 📁 Structure du code

```
index.html            canvas plein écran + HUD
src/main.js           point d'entrée (window.__game pour debug en console)
src/Game.js           chef d'orchestre : init, boucle, entrées, véhicules
src/config.js         tous les paramètres réglables (CONFIG, par thème)
src/world/            terrain, mer, routes, bâtiments, végétation, jour/nuit…
src/vehicles/         voiture, bateaux, hélicos, trafic, train, collisions
src/npc/              civils et policiers (personnages GLB)
src/missions/         les 5 missions + épilogue
src/minigames/        tennis
src/player/           joueur, caméra, armes
src/ui/               HUD, mini-carte, boussole
src/utils/            entrées, sons, collisions, pêche, PRNG seedé
scripts/              génération des données IGN/OSM -> JS
```

Conventions : 1 unité = 1 m, commentaires en français, un fichier = une
responsabilité, tout le réglable centralisé dans `src/config.js`.

## 🗺️ Données géographiques

Le terrain est généré par les scripts de `scripts/` à partir de données
publiques (IGN RGE ALTI, OpenStreetMap) vers des modules JS dans
`src/world/data/`. Les données brutes lourdes (`resources/`) ne sont pas
versionnées.

## 🤖 Pourquoi ce projet ?

C'est une **expérimentation de vibecoding** : chaque feature (le terrain, les
missions, les véhicules, le cycle jour/nuit…) a été développée en dialogue
avec Mistral Vibe, en itérant directement sur le code. Le POC cherche à
répondre à : *jusqu'où peut-on aller en construisant un jeu 3D complet
uniquement en promptant, tout en gardant un code propre et maintenable ?*
