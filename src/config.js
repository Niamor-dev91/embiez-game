// Tous les paramètres réglables du jeu sont ici.

export const CONFIG = {

  // --- Son (WebAudio procédural, aucune dépendance — src/utils/Sound.js) ---
  sound: {
    master: 0.5,        // volume général
    shootVolume: 0.6,   // volume d'un coup de feu
    engine: false,      // son du moteur de voiture DÉSACTIVÉ (procédural peu convaincant ; pas d'asset GTA III embarquable, copyright)
    engineVolume: 0.18, // volume du moteur si réactivé (grave, en boucle quand on conduit)
    heliVolume: 0.5,    // volume du rotor d'hélicoptère (atténué avec la distance)
    crashVolume: 0.9,   // volume du crash de l'hélicoptère à l'impact
    musicFile: 'music/gymnopedie1.ogg', // musique de fond (libre de droits, voir public/music/CREDITS.txt)
    jetskiFile: 'sounds/jetski-engine.mp3', // moteur de jet ski, enregistrement CC0 (voir public/sounds/CREDITS.txt)
    jetskiVolume: 0.55, // volume du moteur de jet ski (playbackRate = régime selon la vitesse)
    musicVolume: 0.3,   // volume de la musique de fond
    rainVolume: 0.10,    // boucle de pluie pendant l'orage
    thunderVolume: 1.0, // tonnerre (one-shot, après l'éclair) — max : doit s'entendre même sur petits HP
  },

  // --- Rendu ---
  render: {
    maxPixelRatio: 1,        // limité à 1 pour le rendu rétro pixelisé
    antialias: false,        // pas d'antialiasing volontairement
  },

  // --- Ciel et brouillard ---
  sky: {
    color: 0x55b8ff,         // bleu vif (style Wind Waker)
    fogNear: 300,            // distance où le brouillard commence
    fogFar: 2500,            // distance où tout est noyé dans le brouillard
    clouds: {
      count: 12,        // nombre de nuages dans le ciel
      minAltitude: 130, // altitude min d'un nuage (m)
      maxAltitude: 220, // altitude max (m)
      spread: 700,      // demi-largeur de la zone de spawn autour du centre (m)
      minPeriod: 75,           // durée min du cycle (s, 3x plus lent)
      maxPeriod: 150,          // durée max du cycle (s, 3x plus lent)
      maxDelay: 90,            // attente max avant (re)apparition (s)
      windSpeed: 0.67,         // dérive lente vers l'est (m/s, 3x plus lent)
    },
  },

  // --- Caméra ---
  camera: {
    fov: 70,
    near: 0.1,
    far: 5000,
    startPosition: { x: 0, y: 300, z: 900 }, // vue d'ensemble sur l'île
  },

  // --- Caméra libre de debug ---
  debugCamera: {
    moveSpeed: 15,           // mètres par seconde
    fastMultiplier: 3,       // multiplicateur avec Shift
    mouseSensitivity: 0.002, // radians par pixel
    keyTurnSpeed: 1.8,       // radians par seconde (flèches)
  },

  // --- Mer ---
  sea: {
    color: 0x2fa8e8,         // bleu vif uni (matériau basic, plus de gris au port)
    size: 4000,              // taille du plan (mètres) — doit dépasser le terrain
    segments: 40,            // subdivisions (peu = look low-poly)
    waveHeight: 0.25,        // amplitude des vagues
    waveSpeed: 1.2,          // vitesse de l'ondulation
    waveFrequency: 0.15,     // densité des vagues
  },

  // --- Joueur (personnage à pied, 3e personne) ---
  player: {
    radius: 0.35,            // rayon de collision du perso (mètres)
    walkSpeed: 4,            // mètres par seconde
    runSpeed: 8,             // avec Shift
    turnSpeed: 12,           // vitesse de rotation du perso (rad/s)
    gravity: 25,             // mètres par seconde carrée
    jumpSpeed: 9,            // impulsion du saut (m/s)
    swimSpeed: 3,            // vitesse en nage (m/s)
    swimDepth: 1.55,         // profondeur min pour nager : tête à la surface (yeux à 1,62 m)
    diveDepth: 3.2,          // profondeur de plongée (Espace maintenu en nage) : tête sous l'eau
    spawn: { x: -3, z: -349 }, // quai du port de l'île, à côté des pontons (y calé sur le sol)
  },

  // --- Caméra du joueur (3e personne, orbite autour du perso) ---
  playerCamera: {
    distance: 6,             // distance derrière le véhicule (mètres, mode 3e pers. véhicule)
    height: 1.6,             // hauteur du point visé au-dessus des pieds (véhicule)
    eyeHeight: 1.62,         // hauteur des yeux du joueur en FPS (mètres)
    lerpSpeed: 10,           // vitesse du suivi adouci (véhicule)
    mouseSensitivity: 0.0025, // radians par pixel
    keyTurnSpeed: 2.5,       // radians par seconde (flèches)
    padSensitivity: 500,     // manette : "px/s" à fond de stick droit (caméra, pour tourner vite)
    minPitch: -1.45,         // FPS : on peut regarder en haut/bas
    maxPitch: 1.45,
    vehicleYawFollowDelay: 1.5, // en véhicule : s après le dernier mouvement de vue avant de re-suivre l'axe du véhicule
    vehicleYawLerp: 8,          // vitesse de rattrapage de l'axe du véhicule (1/s)
    collisionRadius: 0.55,      // rayon caméra : anti-traversée murs/troncs + 20 cm de marge par rapport au visuel
  },
  weapon: {
    fist: {
      range: 1,       // portée de la frappe à main nue (m)
      damage: 1,      // dégâts par coup de poing
      cooldown: 0.4,  // secondes entre deux frappes
    },
    slots: ['revolver', 'bazooka', 'fist'], // armes du sélecteur (E maintenu + molette / D-pad) ; bazooka = achetée à la boutique
    revolver: {
      ammo: 6,               // balles dans le chargeur (revolver façon XIII)
      maxReserve: 30,        // stock de balles max du joueur (réserve)
      reloadTime: 1.8,       // rechargement automatique quand le chargeur est vide (s)
      cooldown: 0.5,         // secondes entre deux tirs
      kick: 0.09,            // recul du view model au tir (m)
      colors: {
        metal: 0x3a3f46,     // carcasse / canon
        metalDark: 0x23262b,  // barillet / chien
        wood: 0x7a5230,      // crosse
        outline: 0x101018,   // contour noir toon (style XIII)
      },
      viewPos: { x: 0.28, y: -0.26, z: -0.55 }, // position du view model dans la caméra
    },
    bazooka: {
      rockets: 5,            // roquettes reçues à l'achat du bazooka
      maxRockets: 10,        // stock max de roquettes
      damage: 15,            // dégâts par roquette
      cooldown: 1.2,         // secondes entre deux tirs
      speed: 32,             // vitesse de la roquette (m/s)
      range: 120,            // portée max (m) avant explosion dans le vide
      explosionRadius: 3.5,  // rayon des dégâts de l'explosion (m)
      kick: 0.22,            // recul du view model au tir (m)
      colors: {
        tube: 0x4a5d3a,      // tube vert kaki
        dark: 0x2c3524,      // embouts
        nose: 0xd8a020,      // ogive orange
        outline: 0x101018,
      },
      viewPos: { x: 0.3, y: -0.32, z: -0.75 }, // position du view model dans la caméra
    },
  },

  // --- Voiturette électrique ---
  // --- voitures en circulation (trafic) ---
  traffic: {
    count: 2,                // nombre de voitures en circulation
    speed: 9,                // vitesse (m/s)
    minRoadLength: 100,      // seules les grosses routes de l'île (m)
    kinds: ['asphalt'], // routes bitume IGN BD TOPO (kind 'asphalt', paint:true)
    colors: [0xd84a2a, 0x2a6ad8], // rouge vif, bleu vif (style toon)
  },

  vehicle: {
    bodyColor: 0xf0c020,     // carrosserie jaune vif (pick-up façon XIII)
    cabinColor: 0x5a8fd0,    // vitres bleu soutenu
    chromeColor: 0xcccccc,   // calandre / pare-chocs
    headlightColor: 0xfff8c0, // phares
    driverEye: 2.5,          // hauteur des yeux du conducteur en FPV (m) — 1 m plus haut que le siège
    driverForward: 0.35,     // décalage vers l'avant du poste de conduite (m)
    wheelRadius: 0.35,
    radius: 1.8,             // rayon de collision de la voiture (4,2 m de long : cercle généreux pour ne pas traverser)
    maxSpeed: 20,            // m/s en avant
    maxReverseSpeed: 6,      // m/s en marche arrière
    acceleration: 8,         // m/s²
    brake: 12,               // frein / marche arrière
    friction: 3,             // ralentissement naturel (m/s²)
    turnSpeed: 2.2,          // rad/s (à pleine vitesse)
    padSteerGain: 0.75,      // sensibilité du stick manette (1 = comme le clavier) : virages moins nerveux
    cameraDistance: 8,       // distance de la caméra en mode voiture
    cameraHeight: 2,         // surhaussement : vue 3e personne un peu surélevée
    interactDistance: 3,     // distance max pour entrer avec E
    waterPanneTime: 3,        // secondes dans l'eau avant la panne (s)
    npcHitCooldown: 1,       // secondes entre deux pertes de PV (voiture vs PNJ)
    tiltSpeed: 10,           // vitesse de lissage de l'inclinaison sur le terrain
    // --- PV des véhicules ---
    maxHp: 15,               // PV de départ de chaque véhicule
    smokeWhiteBelow: 10,     // fumée blanche quand hp < 10
    smokeBlackBelow: 5,      // fumée noire quand hp < 5 (et feu à 0)
    collisionHitCooldown: 0.6, // idem entre deux pertes de PV par collision (s)
    burnDuration: 120,       // le feu s'éteint après 2 min (s)
    charTime: 30,            // temps pour noircir complètement un véhicule en feu (s)
    sinkSpeed: 0.15,         // vitesse de plongée d'un bateau à 0 PV (m/s)
    sinkDepth: -2.8,         // profondeur max de l'épave (m sous le niveau de la mer)
    burnDps: 3,              // dégâts/s pour un perso à bord d'un véhicule en feu (0 PV)
  },

  // --- Infernus : supercar façon GTA Vice City, garée devant la chapelle ---
  infernus: {
    speedScale: 1.5,         // 1,5x plus rapide que la voiturette (vitesse max, accélération, marche arrière)
    frontOffset: 7,          // distance devant la façade de la chapelle (m, le long de +z local)
    lateralOffset: 0,        // décalage latéral par rapport à l'axe de la chapelle (m)
    colors: {
      body: 0xc22020,       // carrosserie rouge vif
      glass: 0x2b3a4a,       // vitres sombres
      dark: 0x1c1c22,        // aileron, prises d'air, lame avant
      light: 0xfff8c0,       // phares escamotables
      tail: 0xff2a2a,        // bande de feux arrière
    },
  },

  // --- Hélicoptère civil pilotable (posé en haut d'une colline) ---
  heli: {
    parkMinDistance: 300,  // posé sur la colline la plus haute entre 300 et 700 m du spawn
    parkMaxDistance: 700,
    maxSpeed: 25,          // m/s en avant
    maxReverseSpeed: 6,
    acceleration: 10,
    brake: 8,
    friction: 2,
    turnSpeed: 1.6,        // rad/s (A/D)
    climbSpeed: 8,         // m/s vertical max (Shift = monter, Space = descendre)
    climbAccel: 14,
    climbFriction: 6,      // retour au vol stationnaire sans input
    maxAltitude: 150,      // plafond de vol (m)
    fallGravity: 12,       // gravité de la chute quand on sort de l'hélico en l'air (m/s²)
    radius: 3,             // rayon de collision
    cameraDistance: 16,    // caméra 3e personne
    interactDistance: 4,   // E pour monter à bord
    colors: { body: 0xe8e8e8, dark: 0x8a2a2a, glass: 0x9fc8e8, stripe: 0xd84a2a, rotor: 0x222228, skid: 0x333338 },
  },

  // --- Bateaux du port (voilier, moteur, jetski) ---
  boat: {
    // Amarrage à cul : décalage latéral ponton -> axe du bateau (m) et
    // demi-longueur (m) pour poser la poupe contre le ponton, proue au large
    sternTo: {
      voilier: { offset: 2.8, halfLen: 4.2 },
      moteur: { offset: 2.4, halfLen: 3.0 },
      jetski: { offset: 1.8, halfLen: 1.3 },
    },
    smallPierLen: 30,       // pontons plus courts que ça : jetskis uniquement
    // Liserés des coques : une couleur différente par bateau (palette)
    liserePalette: [0x1f6fb8, 0x2fa84a, 0xd84a2a, 0xf0c020, 0x8a2fa8, 0xe87a2a, 0x2ab8a4, 0xc22060, 0x4a5ad8, 0x6a8a20],
    dockFixed: [            // Hans 350 amarré dans le bassin à l'entrée du port (NNE du spawn)
      { type: 'hans350', x: 68, z: -486, yaw: Math.PI }, // coque face au large (nord)
    ],

    maxSpeed: { voilier: 10, hans350: 11, moteur: 15, jetski: 24 }, // m/s en avant (jetski > moteur > voilier)
    maxReverseSpeed: { voilier: 2.5, hans350: 3, moteur: 4, jetski: 6 }, // m/s en marche arrière
    acceleration: 6,
    brake: 10,
    friction: 2.5,
    turnSpeed: { voilier: 1.0, hans350: 1.0, moteur: 1.7, jetski: 2.6 }, // rad/s (jetski très maniable)
    padSteerGain: 0.85,      // sensibilité du stick manette : bateaux un peu moins nerveux
    interactDistance: { voilier: 5, hans350: 8, moteur: 4.5, jetski: 3.5 }, // E pour monter (hans350 : rayon 5.5 + marge, sinon la collision bloque avant dêtre assez proche)
    cameraDistance: { voilier: 19, hans350: 21, moteur: 16, jetski: 12 }, // caméra 3e personne
    floatHeight: 0.35,       // hauteur de flottaison de base
    floatOffset: { voilier: 0, hans350: -0.05, moteur: -0.2, jetski: -0.55 }, // jetski et moteur s'enfoncent : la coque ne survole plus l'eau
    jetskiPitch: 0.09,      // cabrage max (rad) quand le jetski accélère
    radius: { voilier: 4.2, hans350: 5.5, moteur: 3.2, jetski: 1.6 }, // rayons de collision (cercle englobant : amarrage, sortie du véhicule)
    // Coque OBB (m) : w = bau, d = longueur, avant = +z local — la collision
    // "serre" la vraie coque au lieu du cercle englobant (qui flottait à ~4 m des flancs)
    hull: {
      voilier: { w: 2.4, d: 8.2 },
      hans350: { w: 3.5, d: 10.6 },
      moteur: { w: 2.1, d: 5.8 },
      jetski: { w: 1.2, d: 3.4 },
    },
    colors: {
      coque: 0xf5f2ea,       // coque du voilier (blanc cassé)
      pont: 0xb08a5e,        // pont en bois
      coqueMoteur: 0xf2f4f6, // coque du bateau à moteur (blanc)
      lisere: 0x1f6fb8,      // liseré bleu
      verre: 0x9fc8e8,       // vitres (bleu gris)
      jetski: 0xe83a2a,      // liseré du jetski (rouge)
      jetskiLisere: 0xd84a2a, // liseré rouge du jetski (coque blanche)
      selle: 0x26262c,       // selle / sièges (noir)
      noir: 0x1c1c22,
      voile: 0xfff8e0,
      mat: 0x8a6a4a,         // mât en bois
      antifouling: 0x14355e, // bas de coque du voilier (bleu nuit)
      alu: 0xc9d1d8,         // accastillage / mât alu du voilier
    },
  },

  // --- Combat (pistolet, points de vie) ---
  fishing: {                 // mini-jeu pêche à bord du bateau à moteur
    biteMin: 4,              // délai min avant que ça morde (s)
    biteMax: 9,              // délai max avant que ça morde (s)
    firstWindow: 0.55,       // temps pour le 1er appui quand ça morde (s)
    chainWindow: 0.45,        // temps entre deux appuis suivants (s)
    requiredPresses: 3,      // appuis sur TIR pour ferrer le poisson
    rewardPerFish: 30,       // € par poisson, payés à la sortie du bateau
  },
  train: {                   // petit train touristique (boucle de routes, sans rails)
    speed: 3.5,              // vitesse en circuit automatique (m/s)
    maxSpeed: 9,             // vitesse max quand le joueur conduit (m/s)
    maxReverseSpeed: 2,      // marche arrière (m/s)
    acceleration: 5,
    brake: 8,
    friction: 2,
    turnSpeed: 1.1,          // rad/s (train long : rotation lente)
    wagons: 2,               // wagons tractés
    wagonGap: 4.6,           // distance entre véhicules le long du circuit (m)
    wheelRadius: 0.35,       // roues (m)
    cameraDistance: 31,      // caméra 3e personne (loin : c'est long, un train)
    cameraHeight: 8,         // surhaussement : vue plongeante agréable en conduite
  },
  combat: {
    playerHp: 10,            // points de vie du joueur
    npcHp: 3,                // points de vie d'un PNJ
    policeHp: 5,             // points de vie du PNJ policier
    policeCount: 5,          // nombre de policiers (placés près du village)
    damagePerShot: 1,        // dégâts d'une balle
    playerFireRange: 120,    // portée du tir joueur (m)
    playerFireCooldown: 0.5, // secondes entre deux tirs du revolver (voir weapon.revolver.cooldown)
    targetRadius: 0.7,       // rayon de détection d'une cible (m)
    policeSpeed: 4.5,        // vitesse de poursuite du policier (m/s)
    policeStopDistance: 10,  // distance à laquelle il s'arrête pour tirer (m)
    policeRange: 25,         // portée de tir du policier (m)
    policeHitChance: 0.7,    // probabilité de toucher par balle
    policeFireInterval: 1.2, // secondes entre deux tirs du policier
    wantedDuration: 120,   // durée MAX de la recherche (s) : après 2 min sans toucher de PNJ, la police abandonne
    fleeSpeed: 5,            // vitesse de fuite d'un PNJ touché (m/s)
    fleeDistance: 50,        // distance à partir de laquelle le PNJ se calme (m)
    gunColor: 0x222222,
  },

  // --- Hélicoptère de police (arrive quand le joueur est recherché) ---
  policeHeli: {
    hp: 15,                 // points de vie de l'hélicoptère
    spawnDistance: 260,     // distance d'apparition par rapport au joueur (m)
    spawnAltitude: 70,      // altitude de départ au-dessus du sol (m)
    hoverAltitude: 28,      // hauteur de vol au-dessus du sol (m)
    speed: 22,              // vitesse horizontale vers le joueur (m/s)
    orbitRadius: 7,         // rayon de l'orbite autour du joueur (m)
    orbitSpeed: 0.45,       // vitesse angulaire de l'orbite (rad/s)
    fireInterval: 1.0,      // secondes entre deux rafales
    range: 160,             // portée de tir (m)
    hitChance: 0.35,        // probabilité de toucher le joueur par rafale
    damage: 1,              // dégâts d'une rafale sur le joueur
    targetRadius: 2.6,      // rayon de la cible pour le tir du joueur (m)
    fallGravity: 12,        // gravité pendant la chute (m/s²)
    burnDuration: 20,       // durée du feu au sol avant disparition (s)
    redeployDelay: 45,      // délai avant un nouvel hélicoptère si toujours recherché (s)
    searchlightIntensity: 400, // projecteur de recherche la nuit (candela)
    colors: {
      body: 0x2a4a8a,       // fuselage bleu police
      dark: 0x1a2a4a,       // queue / dérive
      glass: 0x9fc8e8,      // vitres
      stripe: 0xffffff,     // bande blanche
      rotor: 0x222228,      // pales du rotor
      skid: 0x333338,       // patins
      beacon: 0xff2a2a,     // gyrophare
    },
  },

  // --- Mission "Livraison de pastis" (déclenchée en prenant la voiturette) ---
  missionHeli: {
    duration: 60,          // 1 minute pour livrer le pastis en hélicoptère
    reward: 10000,         // $ gagnés si la mission est réussie (player.money)
    deliverDistance: 12,   // distance 3D max hélico <-> client (m)
    islandMinDistance: 400, // le PNJ client attend sur une petite île entre 400 et 1000 m de l'hélico
    islandMaxDistance: 1000,
    islandMaxSize: 120,    // "petite" île : largeur max (m)
    clearRadius: 6,        // rayon autour du client île où on enlève un rocher (m)
    markerColor: 0x40e0d0, // cylindre TURQUOISE (différent du doré de la mission voiture)
    markerRadius: 12,
    markerHeight: 12,
    markerOpacity: 0.3,
  },
  // --- Mission 1 "Le bar du port" : filer le docker de nuit, sans se faire repérer ---
  mission1: {
    reward: 500,           // € gagnés quand le docker arrive au hangar
    talkDistance: 3.5,     // E près de Fernand = lui parler (m)
    fernandPos: { x: 2, z: -357 }, // Fernand, devant le bar du port (à ~10 m du spawn)
    fernandColors: { body: 0x28508f, head: 0xd8a880, legs: 0x20242e, arms: 0x28508f, hair: 0x4a4438 }, // marinière bleu marine
    dockerColors: { body: 0xe0a020, head: 0xd8a880, legs: 0x3a3a42, arms: 0xe0a020, hair: 0x1a1a1a }, // gilet jaune : visible de nuit
    dockerSeed: 777,       // seed du docker (rendu procédural reproductible)
    startBack: 45,         // départ du docker ~45 m EN AMONT sur le quai (il longe le bar avant d'être filé)
    hangarMaxDistance: 150, // le hangar est un GROS bâtiment à < 150 m du spawn (hors boutique/maison)
    hangarMinArea: 400,    // surface min du hangar (m²)
    markerColor: 0x5090ff, // cylindre BLEU autour de Fernand (à parler)
    markerRadius: 1.6,
    markerHeight: 2.6,
    markerOpacity: 0.35,
    nightTime: 0.92,       // timeOfDay imposé au début de la filature (22h)
    minDistance: 10,       // distance mini à garder du docker (m) : plus près, il te remarque même dans son dos
    spotDistance: 20,      // portée du regard du docker dans son cône de vision (m)
    spotAngle: 75,         // demi-angle du cône de vision (degrés) : derrière lui = invisible
    suspicionRate: 0.5,    // remplissage de la jauge /s quand on est vu (de près : x1.4)
    suspicionDecay: 0.35,  // décroissance de la jauge /s quand on est caché
    loseDistance: 35,      // au-delà de cette distance, le fil se perd progressivement
    loseTime: 6,           // secondes cumulées au-delà de loseDistance -> échec
    targetMarkerColor: 0xffc020, // losange doré flottant au-dessus du docker
    targetMarkerSize: 0.38,      // taille du losange
    targetMarkerHeight: 2.4,     // hauteur au-dessus de la tête du docker
  },
  // --- Mission 2 "La caisse sens dessus dessous" (après la mission 1) ---
  mission2: {
    reward: 750,           // € gagnés en rapportant les 5 caisses au dépôt
    crateCount: 5,         // caisses de pastis à retrouver
    cratePickupRadius: 1.8, // distance de ramassage d'une caisse (m)
    seed: 4242,            // placement de la cache (reproductible)
    southZMin: 60,         // la cache est côté SUD (z > southZMin)
    southZMax: 700,        // ... et loin des bords de la grille terrain (marge ~100 m)
    westXMin: -850,        // idem côté ouest (l'île est rognée à x=-1000)
    maxElevation: 8,       // cache sur la côte : terrain bas
    coastElevation: 4,     // privilégie les spots vraiment près de l'eau (h < coastElevation)
    cacheMinRadius: 12,    // caisses dispersées entre 12 et cacheMaxRadius autour du centre
    cacheMaxRadius: 40,
    cacheAlertRadius: 45,  // entrer dans la zone de la cache alerte les gardes (m)
    awayFromBuildings: 10, // marge autour des bâtiments (m)
    awayFromRoads: 8,      // marge autour des routes/chemins (m)
    crateSpacing: 8,       // espacement min entre deux caisses (m)
    crateColor: 0x8a5a2a,  // caisse en bois
    crateLidColor: 0x6a4420,
    markerColor: 0xffc020, // losange doré au-dessus de chaque caisse (comme le docker)
    markerSize: 0.3,
    markerHeight: 1.6,
    dropZoneColor: 0xffc040, // cylindre doré du dépôt (au port, près de Fernand)
    dropZoneRadius: 2.5,
    dropZoneHeight: 3,
    dropZoneOpacity: 0.3,
    guardCount: 2,         // contrebandiers armés qui patrouillent dans la cache
    guardSeed: 900,        // seed des gardes (reproductible)
    guardAlertRadius: 30,  // le garde repère le joueur à moins de ça de lui (m)
    guardCalmRadius: 90,   // au-delà, le garde se calme et reprend sa ronde
    guardPatrolRadius: 22, // rayon de la ronde du 1er garde (2e : x1.4) — au milieu des caisses
    guardColors: { body: 0x4a3a2a, head: 0xd8a880, legs: 0x2a2a2a, arms: 0x4a3a2a, hair: 0x1a1a1a }, // layout sombre
  },
  // --- Mission 3 "Course-poursuite au petit jour" (après la mission 2) ---
  mission3: {
    reward: 1000,          // € gagnés si le camion tombe en panne avant la jetée
    minRouteLength: 250,   // route bitume (>= 250 m) dont une extrémité est la plus proche du port
    truckColor: 0xc22060,  // camionnette framboise (repérable)
    truckSeed: 314,        // seed du camion (reproductible)
    markerHeight: 2.8,     // losange doré au-dessus du camion (m)
    morningTime: 0.345,    // timeOfDay imposé au départ (~8h20 : "petit jour")
    jettyRadius: 5,        // le camion est à moins de ça de la jetée -> cargaison embarquée (échec)
    warnRemaining: 80,     // alerte HUD quand il reste moins que ça avant la jetée (m)
    truckLeaveTimer: 12,   // le camion cramé reste visible puis disparaît (s)
  },
  // --- Mission 4 "Interception en mer" (après la mission 3) ---
  mission4: {
    reward: 1500,          // € gagnés quand le bateau de contrebande coule
    boatType: 'moteur',    // type du bateau de contrebande (rapide)
    boatLisere: 0x1a1a1f,  // liseré noir : coque sombre repérable
    markerColor: 0xffc020, // losange doré au-dessus du bateau (comme les autres missions)
    markerHeight: 3.2,     // hauteur du losange au-dessus de la coque (m)
    dayTime: 0.5,          // timeOfDay imposé au départ (plein midi)
    anchorOffshore: 140,   // le bateau attend à cette distance au large de la côte (m) : hors de portée du revolver (120)
    waitRadius: 260,       // il appareille quand le joueur approche à moins de ça (m)
    graceTime: 150,        // ... ou au bout de ce délai même si le joueur traîne (s)
    speed: 12,             // vitesse de fuite (m/s) : plus lent qu'un jetski (24), plus vite qu'un voilier (10)
    boatHp: 24,            // PV du bateau de contrebande (12 éperonnages : le chasseur survit juste)
    ramDamage: 2,          // dégâts d'éperon infligés au bateau de contrebande par collision
    ramMinSpeed: 3,        // vitesse min du bateau du joueur pour que l'éperon compte (m/s) : le grattage ne fait rien
    escapeLeg: 250,        // cap final au large : longueur du dernier segment (m)
    escapeWarn: 300,       // alerte HUD quand il reste moins que ça avant le large (m)
    wreckTimer: 25,        // l'épave coule puis disparaît (s)
    ringStep: Math.PI / 12, // 15° entre deux points de l'arc côtier
    arc: Math.PI / 2,      // 90° de côte à longer avant le cap au large
    offshorePath: 18,      // la route longe le trait de côte à cette distance (m)
    gunnerFireInterval: 1.5, // cadence de tir du contrebandier embarqué (s)
    gunnerRange: 60,       // portée de tir du contrebandier embarqué (m)
    gunnerHitChance: 0.3,  // probabilité de toucher le joueur par tir
    gunnerDamage: 1,       // dégâts d'un tir (véhicule du joueur prioritaire)
    gunnerColors: { body: 0x4a3a2a, head: 0xd8a880, legs: 0x2a2a2a, arms: 0x4a3a2a, hair: 0x1a1a1a }, // like contrebandier (mission 2)
  },
  // --- Mission 5 « Le Maquis de la Tour » (épilogue, après la mission 4) ---
  mission5: {
    reward: 2500,          // € gagnés quand Marius le Maquis tombe
    bossHp: 50,            // PV du boss (beaucoup plus résistant qu'un policier : 5)
    bossSeed: 777,         // seed du boss (reproductible)
    bossColors: { body: 0x1a1a1f, head: 0xd8a880, legs: 0x1a1a1f, arms: 0x1a1a1f, hair: 0x1a1a1a }, // tout de noir vêtu
    guardCount: 2,         // gardes du Maquis autour de la tour
    guardSeed: 778,        // seed des gardes
    guardColors: { body: 0x3a2a1a, head: 0xd8a880, legs: 0x2a2a2a, arms: 0x3a2a1a, hair: 0x1a1a1a }, // like des gardes mission 2
    bossPatrolRadius: 7,   // ronde du boss autour de la tour (m, hors colliders)
    guardPatrolRadius: 11, // ronde des gardes, rayon plus grand (m)
    aggroRadius: 28,       // le boss/gardes attaquent quand le joueur approche à moins de ça (m)
    calmRadius: 80,        // au-delà, ils se calment et reprennent leur ronde (m)
    markerColor: 0xff4040, // losange ROUGE au-dessus du boss (final : pas doré)
    markerHeight: 2.7,     // hauteur du losange au-dessus du boss (m)
    duskTime: 0.82,        // timeOfDay imposé au départ (crépuscule : finale dramatique)
    heliTriggerDist: 150,  // l'hélico de contrebande décolle quand le joueur approche de la tour (m)
    heliColors: {          // livrée contrebande : fuselage rouge sang, bande noire
      body: 0x8a1a1a,
      dark: 0x1a1a1f,
      glass: 0x9fc8e8,
      stripe: 0x1a1a1f,
      rotor: 0x222228,
      skid: 0x333338,
      beacon: 0xffa020,
    },
    doneTimer: 12,         // durée du bandeau de succès final (s)
  },
  house: {
    price: 10000,          // prix de la maison achetable (€)
    minDistance: 25,       // petite maison entre 25 et 140 m du spawn (hors boutique)
    maxDistance: 140,
    maxArea: 800,          // "petite" maison : surface max (m²)
    interactDistance: 4,   // E près de l'icône = acheter la maison
    iconColor: 0x2fa84a,   // petite maison VERTE dessinée sur l'icône devant la maison
    iconHeight: 1.7,       // hauteur de l'icône au-dessus du sol (m)
    doorWidth: 1.2,
    doorHeight: 2.2,
    wallThickness: 0.35,
    doorColor: 0x6a4a2a,
    doorOffset: 0,
    ceilColor: 0xf2e3c2,   // plafond beige à l'intérieur (comme la boutique)
    parquetBase: 0x9a7040, // sol intérieur : ton bois principal du parquet (comme la boutique)
    parquetJoint: 0x5a3e20, // joints des lattes de parquet
    interior: {            // mobilier posé dans la maison achetable
      bedFrame: 0x6a4a2a,  // cadre du lit (bois)
      mattress: 0xf2efe6,  // matelas
      pillow: 0xffffff,    // oreiller
      blanket: 0x3a6a8a,   // couverture
      ceramic: 0xf4f4f4,   // lavabo (céramique blanche)
      tray: 0xd8d8d8,      // receveur de douche
      glass: 0xbfe0ea,     // parois vitrées de la douche
      chrome: 0xb8bcc2,    // robinetterie / pommeau
    },
  },
  animals: {
    count: 3,          // chevaux dans le champ
    fieldMinDist: 250, // le champ est entre 250 et 700 m du spawn (au milieu de l'île)
    fieldMaxDist: 700,
    fieldRadius: 18,   // rayon du circuit en 8 (m)
    speed: 2,          // vitesse de balade (m/s)
  },

  // --- Oiseaux (goélands, pigeons, cormorans) ---
  birds: {
    gulls: 7,             // goélands qui tournent au-dessus du port et de la côte
    pigeons: 9,           // pigeons qui picorent près des maisons
    pigeonsFleeDist: 7,   // s'envolent si le joueur est à moins de ça (m)
    cormorants: 5,        // cormorans qui font sécher leurs ailes sur les rochers
  },

  // --- Animaux de compagnie (chats et chiens) ---
  pets: {
    cats: 6,             // chats qui rôdent près des maisons
    dogs: 4,             // chiens qui se baladent dans le village
    catFleeDist: 4,      // le chat s'éloigne si le joueur approche à moins de ça (m)
    dogFriendDist: 12,   // le chien remue la queue et regarde le joueur (m)
  },

  // --- Dauphins au large du port ---
  dolphins: {
    count: 12,          // dauphins dans le banc
    minOffshore: 45,    // distance mini de passage à la côte (m)
    maxOffshore: 65,    // distance maxi de passage à la côte (m)
    speed: 6.5,         // vitesse de traversée (m/s)
    minDelay: 90,       // attente mini entre deux passes (s)
    maxDelay: 150,      // attente maxi (≈ une fois toutes les 2 minutes)
  },

  // --- Boutique du port (grande maison avec porte + PNJ vendeur) ---
  shop: {
    houseMaxDistance: 150, // la boutique = la plus grande maison à moins de ça du spawn (m)
    doorWidth: 1.2,        // largeur de l'ouverture (m) — la voiture (rayon 1.3 m) ne passe pas
    doorHeight: 2.2,
    wallThickness: 0.35,   // épaisseur des murs de la boutique (collision)
    doorColor: 0x6a4a2a,   // porte en bois marron, DANS l'axe du mur
    doorOffset: -1.3,      // décalage de la porte le long du mur : 1,30 m vers la DROITE vu de l'extérieur (niveau fenêtre)
    interiorCeilColor: 0xf2e3c2,  // plafond beige à l'intérieur (sous le toit, au-dessus du joueur)
    parquetBase: 0x9a7040, // sol intérieur : ton bois principal du parquet
    parquetJoint: 0x5a3e20, // joints des lattes de parquet
    keeperBackOffset: 1.15, // le vendeur est collé au mur du FOND (m du mur)
    counterOffset: 2.2,    // comptoir : distance du mur du fond (m) : le vendeur est derrière, inatteignable
    counterMaxLen: 4.5,    // longueur max du comptoir (m)
    barrierHeight: 0.55,   // cloisons latérales fermant la zone vendeur (m) : basses mais bloquantes
    counterColor: 0x6a4a2a, // bois du comptoir (comme la porte)
    counterTopColor: 0x8a6a3a, // plateau du comptoir (bois plus clair)
    vestColor: 0x2c3e50,   // gilet pare-balles exposé au mur (kevlar bleu nuit)
    vestPlateColor: 0x44586e, // plaque frontale du gilet exposé
    bazookaWallColor: 0x2f4a2f, // tube du bazooka exposé (vert militaire)
    roofColor: 0xffd23a,   // toit JAUNE PASTIS de la boutique (repérable de loin)
    price: 100,            // prix du gilet pare-balles (€)
    armor: 10,             // points de bouclier donnés par le gilet (prioritaires sur les PV)
    bazookaPrice: 1000,    // prix du bazooka (€) — touche B près du vendeur
    rocketPrice: 100,      // prix d'une roquette (€) — touche T près du vendeur
    interactDistance: 3.5, // distance max au vendeur pour acheter avec E (m) : de l'autre côté du comptoir
    keeperColors: { body: 0x2a8a5a, head: 0xd8a880, legs: 0x2a2a2a, arms: 0x2a8a5a }, // look vendeur (vert)
  },

  // --- PNJ (touristes qui marchent sur les routes OSM) ---
  npc: {
    count: 200,              // nombre de PNJ (chacun sur un chemin OSM ; ~20 meshes/PNJ, max raisonnable avant instancing)
    roadMinSpacing: 30,      // espacement min entre les chemins des PNJ (m) : plus petit = plus de trajets différents, moins de croisements
    walkSpeed: 2,            // mètres par seconde
    radius: 0.35,            // rayon de collision
    // 3 variations de civils (style XIII : couleurs vives + outline noir),
    // la n°2 est une femme (cheveux longs + jupe)
    variants: [
      { style: 'man',   hair: 0x1a1a1a, skin: 0xd8a880, top: 0xe8a03a, legs: 0x3a3a3a },
      { style: 'man',   hair: 0xc8a040, skin: 0xe0b090, top: 0x3a9a5a, legs: 0x4a3a2a },
      { style: 'woman', hair: 0x5a3a1a, skin: 0xd8a880, top: 0xd84a8a, legs: 0xd8c8b8, skirt: 0x8a2a5a },
    ],
    policeColors: {          // look du policier : bleu foncé
      body: 0x1a2a6a,
      head: 0xd8a880,
      legs: 0x14142a,
      arms: 0x1a2a6a,
    },
  },

  // --- Cycle jour/nuit : 12 min de soleil + 12 min de lune ---
  dayNight: {
    dayMinutes: 12,
    nightMinutes: 12,
    dayStartHour: 8,         // le soleil se lève à 8h (horizon Est)
    sunArcPower: 0.63,       // arc Est->Ouest tel qu'à 12h le soleil est au zénith, à 20h à l'Ouest
    skyDay: 0x55b8ff,        // ciel jour (bleu vif, actuel)
    skyNight: 0x0a1230,      // ciel nuit
    seaNight: 0x0a2a4a,      // mer la nuit
    sunDay: 0xfff2d8,        // soleil (chaud)
    sunNight: 0x8899ff,      // lune (froid)
    sunDayIntensity: 1.0,
    sunNightIntensity: 0.35,
    ambientDay: 0.8,
    ambientNight: 0.25,
    headlightIntensity: 120, // phares de voiture (SpotLight, candela)
  },

  // --- Météo : 1 jour sur N est un jour d'orage (src/world/Weather.js) ---
  weather: {
    stormEvery: 4,          // 1 jour d'orage tous les 4 jours (dayIndex % 4 === 3)
    sky: 0x3a4148,          // ciel d'orage (gris plomb)
    sea: 0x14303e,          // mer d'orage
    fogNear: 60,            // brouillard dense pendant l'orage (m)
    fogFar: 800,
    sunDim: 0.3,            // soleil voilé pendant l'orage
    ambientDim: 0.6,        // ambiance assombrie
    cloudColor: 0x23262b,   // nuages quasi noirs
    rainCount: 2200,         // nombre de gouttes (traînées) autour de la caméra
    rainHalf: 35,           // demi-largeur du volume de pluie autour de la caméra (m)
    rainTop: 26,            // hauteur max de pluie au-dessus de la caméra (m)
    rainBottom: -18,       // hauteur min sous la caméra (m)
    rainSpeed: 20,           // vitesse de chute (m/s)
    rainWind: 7,            // vent latéral (m/s) : la pluie tombe en biais
    rainLen: 0.7,           // longueur des traînées de gouttes (m)
    rainColor: 0x9fb8cc,
    rainOpacity: 0.45,
    boltEveryMin: 3,        // délai mini entre deux éclairs (s)
    boltEveryMax: 9,        // délai maxi entre deux éclairs (s)
    boltBoost: 5,           // intensité ajoutée aux lumières pendant l'éclair
    thunderDelayMin: 0.5,  // délai du tonnerre après l'éclair (s, simule la distance)
    thunderDelayMax: 2.8,
  },

  // --- Codes de triche (tapés au clavier) ---
  cheat: {
    moulaAmount: 200000,   // € ajoutés à la bourse en tapant "moula"
  },

  // --- Pickups (munitions + pastis) ---
  pickups: {
    ammoCount: 10,           // boîtes de munitions sur la map (rechargent le revolver)
    healCount: 10,           // bouteilles de pastis sur la map (soignent le joueur)
    pickupDistance: 1.4,     // distance de ramassage (m)
    respawnTime: 30,         // réapparition après ramassage (s)
    healAmount: 3,           // PV rendus par une bouteille de pastis
    ammoBoxAmount: 12,       // balles ajoutées au stock par une boîte de munitions
    ammoColor: 0x5a6a3a,     // boîte de munitions kaki
    ammoTrim: 0xd8c832,      // couvercle jaune
    bottleGlass: 0x4a8a5a,   // verre vert de la bouteille
    bottleColor: 0xd8a83a,   // liquide ambré (pastis)
    // pickups fixes placés près du spawn (dx/dz en mètres) pour tester facilement
    nearSpawn: [
      { kind: 'ammo', dx: 4, dz: 3 },
      { kind: 'heal', dx: -4, dz: -4 }, // de l'autre côté du spawn, loin de la voiturette garée
    ],
  },

  // --- Décor (données OpenStreetMap, voir scripts/build-embiez-osm.mjs) ---
  props: {
    roadWidth: { asphalt: 4.5, secondary: 6, residential: 5, unclassified: 5, service: 3.5, pedestrian: 4, footway: 1.8, path: 1.8, steps: 1.8 },
    roadColor: 0x4a4a4a,       // routes goudronnées
    // Marquage des routes bitumées : rubans 3D fins posés sur le terrain
    // (lignes de bord continues + axe pointillé), épaisseurs en mètres
    roadMarking: {
      on: true,
      color: 0xf2efe6,   // blanc cassé
      edgeInset: 0.35,   // marge entre le bord de la chaussée et la ligne de bord (m)
      edgeWidth: 0.15,   // épaisseur des lignes de bord (m)
      dashWidth: 0.18,   // épaisseur des tirets de l'axe (m)
      dashLen: 3,        // longueur d'un tiret (m)
      gapLen: 3,         // espace entre tirets (m)
      lift: 0.08,        // hauteur au-dessus du sol (anti z-fighting)
    },
    pathColor: 0x9a8f7a,       // petites allées
    pierColor: 0x8a6a4a,       // pontons en bois
    pierWidth: 3,
    buildingColors: { default: 0xfff2d8, church: 0xffffff, hotel: 0xffd9a0, retail: 0xcfe8ff }, // murs crème vif (style Wind Waker)
    roofColor: 0xd84a2a,       // toit rouge vif
    roofHeightFactor: 0.5,     // hauteur du toit = min(w, d) * ce facteur
    outlineColor: 0x101018,    // contour noir "toon"
    outlineScale: 1.06,        // la coquille noire dépasse de 6 %
    foundationMargin: 0.6,     // les murs des bâtiments s'enfoncent de 0.6 m sous le point le plus bas (pentes)
    rockColor: 0x8a8a8a,
    trunkColliderSize: 0.5,  // boîte de collision carrée autour de chaque tronc de pin (m)
    surfaceColors: { default: 0x777777, pitch: 0x4a7c3a, parking: 0x666666, swimming_pool: 0x3aa0c8, beach: 0xc2b280, vineyard: 0x8a7a4a /* terre labourée des vignes */, marina: 0x2fa8e8 /* bassin du port en bleu mer, pas gris */ },
    treeDensity: 1 / 75,       // pins par m² dans les forêts OSM (forêt de pins dense)
    treeMax: 6000,             // plafond de pins procéduraux (tous les troncs ont une collision)
    vine: {                    // rangs de vignes 3D dans les polygones OSM landuse=vineyard
      rowSpacing: 3,           // écart entre deux rangs (m)
      plantSpacing: 2,         // écart entre deux pieds de vigne sur un rang (m)
      bushColor: 0x3f6a24,     // feuillage
      trunkColor: 0x5a4028,    // sarment
      bushR: 0.42, bushH: 0.85,
      maxPerVineyard: 9000,    // plafond de pieds par polygone (perf)
    },
    trunkColor: 0x6a4a2a,
    pineColor: 0x2d5a2d,       // vert pin
  },

  chapel: {                 // chapelle Sainte-Cécile des Ambiés (OSM way/143014203, près du port)
    x: -50.5, z: -297.8,    // centre = centroïde OSM way/143014203, reculé de ~4,5 m pour ne pas mordre sur la route
    yaw: 2.96,              // façade (+z local) perpendiculaire à la route devant, tournée vers elle
    w: 12, d: 14, wallH: 5.5, // murs de 5,5 m au-dessus du dallage
    floorRise: 1.0,         // surélévation de la terrasse (perron + nef) au-dessus de l'esplanade
    porchDepth: 1.8,        // profondeur du portique devant la façade
    porch: { colX: 3.2, pedW: 7.8, pedH: 1.8, apexRise: 0.5 }, // 2 colonnes + fronton montant jusqu'au toit
    midPed: { w: 4.0, h: 0.9 },  // premier pignon au-dessus du fronton (≈4 m), avec l'oculus
    // le petit pignon au sommet (qui porte le clocheton) est dérivé : son sommet = l'arête du toit
    sideDoors: { x: 4.5, w: 1.0, h: 2.2 },       // 2 petites portes de façade sous les oculi
    oculusX: 4.5,           // oculi ronds au-dessus des petites portes
    roofPitch: 0.52,        // pente du toit à 2 pans (rad, ~30°)
    roofOverhang: 0.6,      // débord des pans de toit et des rives
    stairs: { width: 4.6, stepH: 0.17, stepD: 0.35 }, // escalier + murets descendant vers l'esplanade
    colors: {
      ocre: 0xd9b265,       // murs ocre jaune (photos)
      pierre: 0xd9cfc0,     // pierre claire (colonnes, encadrements, perron, escalier, murets)
      tuile: 0xb26a45,      // tuiles canal terracotta
      bois: 0x4a3626,       // porte (2 vantaux ouverts)
      boisClair: 0x8a6a4a,  // bancs
      verre: 0x3f5a70,      // oculi + grilles des fenêtres latérales (sombres sur les photos)
      creme: 0xf2ead8,      // intérieur (sol, plafond, autel)
      dorure: 0xd8b23a,     // croix
      statue: 0xe8e4da,     // statue blanche près de l'escalier
    },
  },

  tower: {                  // tour de la Marine — point culminant de l'île (~64 m, près du sommet)
    x: -137.3, z: 458.7,    // centroïde de l'empreinte OSM de la tour (petit bâtiment rond de 4,4 m)
    yaw: -0.79,             // porte (+z local) tournée vers le sud-ouest, côté sentier qui monte au sommet
    r: 2.5,                 // rayon du fût à la base (m) — empreinte OSM ~4,4 m
    taper: 0.95,            // rayon au sommet = r * taper (léger fruit du mur, comme sur les photos)
    shaftH: 9.0,            // hauteur du fût au-dessus du socle (m) — tour d'environ 10,5 m avec la couronne
    baseRise: 0.55,         // dessus du socle en pierre au-dessus du sol (m)
    socle: { rTop: 2.95, rBottom: 3.55 },          // talus de pierre qui rattrape la pente du sommet
    cornice: { h: 0.26, out: 0.24 },               // anneau de pierre en saillie sous les créneaux
    parapet: { sillH: 0.3, merlons: 10, merlonH: 0.86, merlonW: 0.82, merlonT: 0.34 }, // couronne crénelée
    door: { w: 1.15, h: 2.05, frame: 0.24 },       // porte en bois sous encadrement de pierre
    window: { w: 0.5, h: 0.7, y: 5.3, angle: 1.9 }, // petite fenêtre côté mer (secteur sud-est)
    steps: { count: 4, w: 2.0, rise: 0.3, run: 0.45 }, // marches devant la porte (pente du sommet)
    collision: { segments: 8, radius: 2.7, thickness: 1.9, length: 2.5 }, // octogone de colliders autour du socle
    rocks: [[0.9, 4.1, 0.9], [1.6, 3.9, 0.6], [2.6, 4.3, 1.1], [3.5, 4.0, 0.7], [5.1, 4.2, 0.8]], // rochers au pied [angle, rayon, taille]
    colors: {
      mur: 0xe6d8be,          // crépi crème de la tour (photos)
      pierre: 0xd2c7b1,       // encadrement, corniche, marches, chaperons
      pierreSombre: 0xbcb19b, // socle en talus, patiné
      bois: 0x5a3e2b,         // vantail de la porte
      fer: 0x35353c,          // pentures / poignée
      verre: 0x2b3038,        // fenêtre (intérieur sombre)
      sol: 0x8a8272,          // dallage de la terrasse sommitale
      rocher: 0x9a938a,       // rochers au pied de la tour
    },
  },

  lighthouse: {             // phare du Grand Rouveau — îlot à ~1,4 km à l'ouest de l'île (hors fenêtre MNT, îlot procédural)
    x: -1276, z: -555,      // position réelle de l'îlot (WGS84 43.080278 N, 5.7675 E -> repère île)
    islet: { rTop: 42, rBottom: 95, top: 28, bottom: -7, flat: 3, noise: 5, rocks: 7 }, // îlot rocheux aplati au sommet
    tower: { w: 5.5, h: 13.2, base: 1.2 },        // tour carrée de 13,20 m (plan d'exécution 1866) + soubassement
    gallery: { over: 1.1, h: 1.3 },              // galerie à encorbellement au sommet de la tour
    lantern: { r: 1.7, h: 2.7, dome: 1.15 },     // lanterne vitrée + coupole sombre + girouette
    wings: { w: 9.5, d: 5.5, h: 4.6, roofH: 1.7, gap: 0.8 }, // 2 ailes (logements) de part et d'autre de la tour
    wall: { h: 1.3, t: 0.5, margin: 7.5, gate: 3 }, // mur de clôture du plateau, ouverture à l'est (côté île)
    pier: { len: 16, w: 3.4, side: 1 },          // petit ponton en béton côté île (est), comme sur les photos
    beam: { len: 300, r: 10, rev: 9, period: 6, flashes: [[0, 1], [1.5, 2.5]], glow: 0.9 }, // feu blanc à 2 occultations/6 s
    colors: {
      tower: 0xead9c4,       // tour crème rosé (photos)
      pierre: 0xc9b8a2,      // soubassement, bandeaux, galerie
      aile: 0xf2ead8,        // murs des ailes
      tuile: 0xb26a45,       // toits des ailes (tuiles terracotta)
      lanterne: 0x2e3138,    // montants de la lanterne + coupole
      verreNuit: 0xfff6c8,   // lanterne allumée la nuit
      fenetre: 0x2b3038,     // fenêtres (sombres)
      porte: 0x5a3e2b,       // porte de la tour
      isletRock: 0x9a938a,   // falaise de l'îlot
      isletGrass: 0x6fae4a,  // végétation du sommet de l'îlot
      isletSand: 0xecd9a0,   // pied de l'îlot (laisse)
      beam: 0xfff2b0,        // faisceau du feu
    },
  },

  tennis: {                  // terrains du Racket Club Île-des-Embiez (OSM sport=tennis)
    surround: 0x6fae5e,      // pourtour de la dalle, hors court (vert clair)
    court: 0x1d5c33,         // surface du court lui-même (vert foncé)
    line: 0xf5f5f0,          // lignes blanches
    net: 0x222228,           // corde du filet
    netMesh: 0.05,           // taille d'une maille du filet (m)
    soundRange: 24,          // rayon (m) où un son de balle reste audible : plein volume sur le court, silence hors du terrain
    pole: 0x2a8a3a,          // poteaux de filet (vert)
    fence: 0x3a3a42,         // poteaux de clôture
    fenceHeight: 2.5,        // hauteur de la clôture (m)
    gateWidth: 2.2,          // largeur de la porte dans la clôture (m)
    ballColor: 0xd8f235,      // balle de tennis (jaune-vert)
    ballRadius: 0.067,
    ballSpeed: 18,           // vitesse de la balle lancée par le joueur (m/s)
    npcBallSpeed: 15,        // vitesse de la balle renvoyée par le PNJ
    ballGravity: 9.8,        // gravité des balles (m/s²)
    ballBounceDamping: 0.7071, // restitution verticale au sol : √0,5 => chaque rebond est 2 fois moins haut que le précédent
    ballMaxBounces: 4,       // nombre de rebonds avant que la balle arrête de rebondir
    ballGroundFriction: 0.78, // vitesse horizontale conservée à chaque rebond
    ballMinBounce: 0.6,      // vitesse verticale mini (m/s) : en dessous, la balle ne rebondit plus
    ballRestTime: 1.6,       // temps (s) où la balle immobile reste au sol avant de disparaître
    ballMaxBounceHeight: 1.2, // hauteur max du 1er rebond (m) : jamais plus haut que l'émission
    swingTime: 0.34,         // durée du coup de raquette (s) : joueur et PNJ
    pairStandDist: 8,        // 2 joueurs du terrain isolé : distance au filet (m)
    pairSway: 0.9,           // amplitude de leur déplacement latéral (m)
    pairHitDist: 1.4,        // rayon (m) dans lequel le receveur frappe la balle
    pairColors: [            // tenues des 2 joueurs qui s'échangent la balle
      { body: 0xf4f4ee, head: 0xe0b090, legs: 0x2a3a6a, arms: 0xf4f4ee, hair: 0x1a1a1a },
      { body: 0xf4f4ee, head: 0xc89070, legs: 0x8a2a2a, arms: 0xf4f4ee, hair: 0x2a2018 },
    ],
    rallyTarget: 10,         // échanges de suite pour gagner la récompense
    rallyReward: 100,        // récompense (€)
    racketColor: 0xd84a2a,   // cadre de la raquette
    courtL: 23.77,           // longueur d'un court de double (m)
    courtW: 10.97,           // largeur d'un court de double (m)
    cellL: 24.5,             // cellule = court + marge, dans la longueur du plateau
    cellW: 12.2,             // cellule = court + marge, dans la largeur du plateau
  },

  // --- Terrain (île des Embiez, données RGE ALTI 5 m IGN) ---
  // Les données (src/world/data/embiez.json) sont générées par
  // scripts/build-embiez-data.mjs à partir des dalles ASC de resources/rgealti/
  terrain: {
    size: 2000,              // plan carré centré sur l'île (mètres)
    segments: 200,           // subdivisions du mesh (résolution 10 m)
    paintResolution: 4096,   // texture du sol (fond recopié + routes peintes) : 1 px ~ 0.5 m
    beachHeight: 3,          // altitude max considérée comme plage (mètres) : sable dès le bord de mer
    rockHeight: 100,         // au-dessus du max de l'île (57 m) : jamais de zone vert foncé, herbe partout
    colorBlendWidth: 8,      // largeur du dégradé entre deux zones de couleur du sol (m)
    waterDepth: 6,           // profondeur des fonds marins hors données (mètres)
    colors: {
      sand: 0xecd9a0,        // plage (sable clair, façon Wind Waker) — aussi sous l'eau (caché par la mer opaque)
      grass: 0x7cc24f,       // herbe vert clair vif
      rock: 0x4e9e3e,        // hauteurs = vert soutenu (PAS de gris hors routes)
      seabed: 0x4fb0d8,      // fonds marins (sous la mer opaque, donc jamais visible)
    },
  },
};
