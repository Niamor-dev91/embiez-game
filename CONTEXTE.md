# CONTEXTE DU PROJET

## Description
POC d'un jeu "GTA-like" FPS se déroulant sur l'île des Embiez (Var, France).
Style Wind Waker / GTA III : low-poly, couleurs vives, outline noir "toon",
brouillard de distance. Projet solo en vibecoding.

## Stack
- Three.js + Vite, JavaScript ES modules (pas de TypeScript), aucune dépendance ajoutée
- HUD en HTML/CSS simple (index.html), physique arcade maison
- Déploiement auto GitHub Pages (workflow GitHub Actions) :
  https://niamor-dev91.github.io/embiez-game/
- Dev local : `npx vite --port 5173 --strictPort` puis http://localhost:5173/embiez-game/
  (base Vite = `/embiez-game/`, voir vite.config.js)

## Règles de code (IMPORTANT)
- Toujours donner des FICHIERS COMPLETS, jamais d'extraits
- Un fichier = une responsabilité, fichiers courts et lisibles
- Tous les paramètres réglables dans `src/config.js` (objet CONFIG par thème)
- Commentaires en français, noms de variables en anglais
- Pas de nouvelle dépendance sans demande explicite
- `resources/` est gitignoré (données lourdes IGN/OSM)
- Lister clairement les fichiers modifiés ; **commit + push UNIQUEMENT sur demande explicite**
- Annoncer chaque commande shell avant de l'exécuter

## Structure
```
index.html            canvas plein écran + HUD (#hud, #gameover, #compass, #touch-ui, #mission1)
src/main.js           point d'entrée, expose window.__game (debug console F12)
src/Game.js           classe Game : chef d'orchestre (init monde, boucle, entrées, véhicules)
src/config.js         CONFIG : tous les paramètres
src/world/            Terrain, Sea, Roads, Buildings, Vegetation, Ground, Pickups, Chapel,
                      TennisCourts, Clouds, DayNight (cycle jour/nuit + compteur de jours), Weather (météo : orage 1 jour sur 4), Shop (boutique),
                      BuyableHouse (maison achetable) + data/
src/animals/          Horse (chevaux en champ + findField), Birds (goélands/pigeons/cormorans),
                      Dolphins (banc de dauphins), Pets (chats/chiens)
src/player/           Player, PlayerCamera (FPS + 3e pers véhicule), Revolver + Bazooka
                      (view models), Rockets (tir roquettes + explosions)
src/vehicles/         Car (pick-up), Boat (voilier/moteur/jetski), Helicopter (civil),
                      PoliceHelicopter, TrafficCar, TourTrain, VehicleHealth (PV/fumée/feu),
                      VehicleCollisions (séparation générique véhicules/wagons, sans dégâts)
src/npc/              Npc (civils + policiers), GltfModels (personnages GLB)
src/missions/         MissionBarDuPort (mission 1 : filature du docker), MissionCaisse
                      (mission 2 : caisses de la côte sud + contrebandiers), MissionPoursuite (mission 3 : course-poursuite du camion),
                      MissionInterception (mission 4 : interception en mer), MissionFinale (mission 5/épilogue : assaut de la Tour),
                      MissionHeli (livraison hélico)
src/minigames/        TennisGame (mini-jeu tennis : PNJ, paire, balles, swings)
src/ui/               Hud (texte d'état, mini-carte, boussole, overlays)
src/utils/            Input, TouchControls, Collisions, Combat, Humanoid, Outline,
                      Sound, DebugCamera, Fishing, random (PRNG seeded)
scripts/              build-embiez-data.mjs (IGN -> embiez.js), build-embiez-osm.mjs (OSM -> embiez-osm.js), geo.js
public/music/         musique de fond + CREDITS.txt (servie telle quelle par Vite)
```

## Repères et conventions
- 1 unité = 1 m ; x = est, z = -nord (donc +z = sud), y = haut ; mer à y = 0
- Spawn : (-3, -349), quai du port
- Clavier : toujours `event.code` (KeyW = Z en AZERTY), jamais `event.key`
- Caméra : F8 bascule FPS joueur / caméra debug libre ; souris en pointer lock
- Debug console : `window.__game` (ex. `__game.tp(x, z)`, `__game.timeOfDay = 0` pour la nuit)
- Piège collisions : l'index spatial (`attachSpatialIndex`, src/utils/Collisions.js) doit enregistrer
  chaque boîte orientée dans les cellules de son **AABB monde (yaw inclus)** — sinon un bâtiment
  pivoté a des pans de mur entiers hors de l'index et on les traverse (joueur ET caméra 3e personne).

## Fonctionnalités actuelles
- **Terrain réel** de l'île (RGE ALTI 5 m IGN, 2000x2000 m) + décor OSM (routes, 160 bâtiments
  orientés avec fenêtres, 500 pins, 17 pontons solides) ; sol peint façon WW (sable < 3 m)
- **Joueur FPS** : mains nues au départ (✊) ; **révolver façon XIII** (6 balles + stock 30,
  rechargement auto) gagné en réussissant la mission 1 (ou via les cheats de mission : `hasRevolver`),
  ZQSD + Shift courir + Espace sauter, **nage** en eau profonde (> 1,55 m : tête à la
  surface, 3 m/s), PNJ style XIII (3 variantes dont 1 femme)
- **200 civils** sur les chemins OSM + **5 policiers** qui poursuivent et tirent si le
  joueur agresse un PNJ ; **2 voitures de trafic** ; collisions voiture/PNJ
- **Voiturette pick-up XIII** (20 m/s, portes vitrées, FPV conducteur à 2,5 m avec volant
  qui tourne, caméra qui revient sur l'axe de la voiture, phares la nuit, panne après 3 s
  dans l'eau) ; **3 bateaux** au port (voilier 10 / moteur 15 / jetski 24 m/s ; jetski en VUE FPS :
  caméra aux yeux sur la selle, view model visible, drive-by possible UNIQUEMENT sur le jetski
  (tir clic/F, arme changée avec E maintenu + molette) : voilier redessiné (coque loftée, pont teck texturé, antifouling bleu
  nuit, mât alu + haubans), moteur cabine vitrée + 2 hors-bord, jetski rouge profilé
- **Hélicoptère civil pilotable** posé en colline (Shift/Space = monter/descendre, plafond
  150 m) ; s'il est quitté en l'air il **tombe au sol** ; **hélicoptère de police** (15 PV,
  tir en orbite si recherché, tombe et brûle à 0 PV, projecteur la nuit)
- **Cycle jour/nuit** 24 min (12 min jour / 12 min nuit, progressif) : soleil et lune
  visibles Est->Ouest, 400 étoiles la nuit, 1 fenêtre sur 5 allumée, phares des voitures
- **Météo : 1 jour sur 4 est un jour d'orage** (dernier jour de chaque bloc de 4, cf.
  `dayIndex` dans DayNight) : ciel plomb, brouillard dense, pluie autour de la caméra,
  éclairs + tonnerre (délai = distance), nuages noirs, HUD « ⛈ ORAGE » ; cheat `orage` pour
  avancer au prochain jour d'orage (`__game.dayNight.totalTime = d * 1440` aussi)
- **12 nuages** blancs dans le ciel qui apparaissent, grossissent, dérivent (0,67 m/s),
  rétrécissent et disparaissent (cycle 75-150 s)
- **Mission 1 "Le bar du port"** (se lance au lancement du jeu) : parler à Fernand (cylindre
  bleu, devant le bar du port) -> filature DE NUIT d'un docker en gilet jaune du quai jusqu'au
  hangar : cône de vision + jauge de détection, compteur de distance (perdu de vue = échec),
  échec s'il est blessé ou s'il arrive sans être suivi ; succès = +500 €, réessayable
- **Mission 2 "La caisse sens dessus dessous"** (après la mission 1) : 5 caisses de pastis
  cachées sur la côte sud (losanges dorés, ramassage au contact), gardées par 2 contrebandiers
  armés qui patrouillent (aggro à 30 m, riposte, tirer sur eux ne rend pas "recherché") ;
  une fois les 5 ramassées, les rapporter au dépôt du port (cylindre doré) ; caisses et dépôt pointés sur la mini-carte ;
  succès = +750 €
- **Mission 3 "Course-poursuite au petit jour"** (après la mission 2) : un camion de pastis
  fonce vers la jetée du port (route réelle, camionnette framboise + losange doré + repères
  mini-carte camion/jetée) ; le détruire (balles/roquettes/tampons) avant qu'il n'arrive ;
  succès = +1000 €, échec = retour chez Fernand
- **Mission 4 "Interception en mer"** (après la mission 3) : un bateau de contrebande (coque
  sombre, liseré noir, 30 PV) charge au large de la côte sud puis appareille quand on approche (ou
  après 150 s) et longe la côte avant de mettre le cap au large ; le couler (éperonnage -2 PV
  seulement en fonçant, balles/roquettes en drive-by depuis le jetski en FPS) avant la fin de la
  route ; succès = +1500 €, échec = retour chez Fernand. Cheats (annulent les missions précédentes) :
  "filature" (valide la 1), "caisses" (valide les 1+2), "poursuite" (valide les 1 à 3),
  "interception" (valide les 1 à 4 -> épilogue) — tapés au clavier ou
  filature()/caisses()/poursuite()/interception() en console
- **Mission 5 « Le Maquis de la Tour » (ÉPILOGUE)** (après la mission 4) : Marius le Maquis,
  patron du réseau (50 PV, tout de noir vêtu, losange ROUGE au-dessus), tient la Tour de la Marine
  au sommet de l'île avec 2 gardes (rondes autour de la tour, aggro < 28 m, calme > 80 m) ;
  assaut au crépuscule (timeOfDay imposé) ; quand le joueur approche de la tour (< 150 m), un
  HÉLICOPTÈRE DE CONTREBANDE (PoliceHelicopter livrée rouge/noir, piloté par la mission) décolle
  et l'attaque, et repart après le délai de redéploiement tant que Marius tient ; abattable au
  revolver et à la roquette ; succès (boss à terre) = +2500 €, bandeau épilogue. Cheat "marius"
  (ou marius() en console) force la fin de l'épilogue
- **Générique de fin** (#credits dans index.html, piloté par Hud) : s'affiche une fois l'épilogue
  terminé (mission 5 done, bandeau de victoire retombé) ; se FERME avec E (clavier) ou X (manette),
  appui consommé, définitivement pour la session -> l'île reste libre à 100 %
- **Boutique** (grande maison au toit JAUNE PASTIS, porte dans le mur, plafond beige) :
  intérieur aménagé (sol aplani + parquet, comptoir bloquant, articles exposés au mur du fond :
  gilet pare-balles + bazooka) ; PNJ vendeur au FOND, face à la porte ;
  E = gilet pare-balles 100 € -> 10 points de bouclier prioritaires sur les PV ;
  si pas assez d'€, le vendeur renvoie vers les missions de Fernand
- **Maison achetable** (icône verte, 10 000 €, 25-140 m du spawn) : posée sur un plinthe aux
  couleurs EXACTES des murs du bâtiment (palette OSM par type, plinthe + marches assorties à la
  façade) + marches devant la porte (recette chapelle : plateformes Ground, AUCUN aplatissement
  terrain -> routes/arbres/chapelle intacts) ; sol intérieur parfaitement plat (parquet) ;
  mobilier : lit, lavabo, douche d'angle du fond (colliders) ; porte VERROUILLÉE avant achat ;
  le PNJ voisin qui donnait l'indice hélico a été supprimé
- **Mission 4, contrebandier embarqué** : un contrebandier armé posté à la poupe du bateau de
  contrebande (enfant du groupe, non ciblable) pivote vers le joueur et tire à portée 60 m
  (1 tir / 1,5 s, 30 % de toucher) ; à bord, le véhicule du joueur encaisse ; il coule avec le bateau
- **Pickups** : 10 boîtes de munitions (remplies le stock) + 10 bouteilles de pastis (+PV),
  + 1 de chaque près du spawn
- **Combat** : hitscan, policiers alertés, HUD "RECHERCHÉ", GAME OVER plein écran + R =
  restart complet (monde remis à zéro)
- **Commandes** : clavier + **manette Xbox** (Gamepad API) : sticks (déplacement ANALOGIQUE
  avec courbe |x|^1.5 : virages progressifs, gains padSteerGain 0.75 voiture / 0.85 bateau),
  A = saut + gilet près du vendeur, X = E (interagir), B = bazooka, Y = roquette,
  LT/LB courir, RT/RB tir, View = R (respawn) ; l'UI affiche les boutons Xbox (E->X, T->Y,
  R->☰) dès que la manette est connectée ET manipulée (< 5 s, Input.usesGamepad)
  + **tactile smartphone** (joystick + boutons virtuels)
- **Son** : 100 % procédural WebAudio (tirs, rotor hélico, crash) dans src/utils/Sound.js,
  moteur de voiture désactivé (`sound.engine = false`) + **musique de fond** : Gymnopédie
  No. 1 de Satie (domaine public, Wikimedia Commons) en boucle, lancée au 1er clic/touche
- **Boussole** en bas à droite (cap caméra, N/E/S/O + degrés)

## Données géo (à regénérer si besoin)
- `resources/rgealti/` (IGN, gitignoré) -> `scripts/build-embiez-data.mjs` -> `src/world/data/embiez.js`
- `resources/export.geojson` (Overpass, gitignoré) -> `scripts/build-embiez-osm.mjs` -> `src/world/data/embiez-osm.js`
- Origine monde = centre de l'île : LAMB93 (926783.6, 6223507.2)

## Pièges & procédures (infos non évidentes dans le code)
- **Requête Overpass** (à coller dans https://overpass-turbo.eu, Run, Export > GeoJSON
  -> `resources/export.geojson`) : `[out:json][timeout:120];(way["highway"](43.055,5.765,43.095,5.800);way["building"](...);way["natural"](...);way["landuse"](...);way["leisure"](...);way["amenity"](...);way["man_made"](...);way["tourism"](...);node["natural"="tree"](...););out geom;`
  — le `out geom;` est indispensable (coords dans chaque way). Le script build-embiez-osm.mjs y renvoie.
- Fichiers en CRLF : les edits multi-lignes échouent parfois -> préférer lignes courtes ou sed par plages
- Tests Node : stubber `navigator` (read-only en Node 26), `window.addEventListener` capturant
  les listeners, `document.createElement('canvas')` avec contexte 2D factice ;
  `game = Object.create(Game.prototype)` + `initRenderer` stubbé + `CONFIG.terrain.paintResolution = 64`
- Son de voiture : moteur procédural volontairement désactivé (`sound.engine = false`, copyright GTA III)
