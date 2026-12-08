import * as THREE from 'three';

import { CONFIG } from './config.js';
import { Sea } from './world/Sea.js';
import { Terrain } from './world/Terrain.js';
import { Roads } from './world/Roads.js';
import { Ground } from './world/Ground.js';
import { Buildings } from './world/Buildings.js';
import { Chapel } from './world/Chapel.js';
import { Vegetation } from './world/Vegetation.js';
import { TennisCourts } from './world/TennisCourts.js';
import { Player } from './player/Player.js';
import { PlayerCamera } from './player/PlayerCamera.js';
import { Revolver, buildRacketViewModel } from './player/Revolver.js';
import { Bazooka } from './player/Bazooka.js';
import { Npc, pickRoads, pickPoliceRoads, pickClientRoad, nearestRoadPoint, findSmallIsland } from './npc/Npc.js';
import { loadPnjModels } from './npc/GltfModels.js';
import { Car } from './vehicles/Car.js';
import { TrafficCar, pickTrafficRoads } from './vehicles/TrafficCar.js';
import { initVehicleHealth, damageVehicle, updateVehicleFx, getSmokeTexture } from './vehicles/VehicleHealth.js';
import { Boat, dockSpots } from './vehicles/Boat.js';
import { TourTrain } from './vehicles/TourTrain.js';
import { findField, Horse } from './world/Animals.js';
import { createBirds } from './world/Birds.js';
import { createPets } from './world/Pets.js';
import { DolphinPod } from './world/Dolphins.js';

import { PoliceHelicopter } from './vehicles/PoliceHelicopter.js';
import { MissionBarDuPort } from './missions/MissionBarDuPort.js';

import { Helicopter, findHilltop } from './vehicles/Helicopter.js';
import { DebugCamera } from './utils/DebugCamera.js';
import { Input, pollGamepad } from './utils/Input.js';
import { Fishing } from './utils/Fishing.js';
import { resolveCircleVsCircle, attachSpatialIndex, resolveCollisions } from './utils/Collisions.js';
import { setJetskiPose, addRacket } from './utils/Humanoid.js';

import { addOutline } from './utils/Outline.js';
import { Pickups } from './world/Pickups.js';
import { TouchControls } from './utils/TouchControls.js';
import { mulberry32 } from './utils/random.js';

import { Sound } from './utils/Sound.js';

// Classe principale : renderer, scène, caméra, boucle d'animation.

export class Game {

  constructor(canvas) {
    this.canvas = canvas;
    this.clock = new THREE.Clock();
    this.hud = document.getElementById('hud');
    this.gameOverEl = document.getElementById('gameover'); // overlay "GAME OVER" au KO
    this.underwaterEl = document.getElementById('underwater'); // voile bleu flouté (tête sous l'eau)
    this.compassNeedle = document.getElementById('compass-needle'); // boussole bas droite
    this.minimap = document.getElementById('minimap'); // mini-carte bas gauche
    this.minimapCtx = this.minimap ? this.minimap.getContext('2d') : null;
    this.minimapTick = 0;
    this.compassCap = document.getElementById('compass-cap');
    this.creditsEl = document.getElementById('credits'); // crédits de fin (dans la maison achetée)
    this.sound = new Sound(); // sons procéduraux (WebAudio)
    this.fireCooldown = 0;
    this.lastHud = '';
    this.vehicle = null; // véhicule actif (car ou boat), null = à pied
    this.burnAcc = 0;    // accumulateur de brûlure (joueur à bord d'un véhicule en feu à 0 PV)
    this.eHeld = false;  // détection de front montant pour la touche E
    this.bHeld = false;  // idem touche B (achat bazooka chez le vendeur)
    this.tHeld = false;  // idem touche T (achat roquette chez le vendeur)
    // Cheat "moula" : taper m-o-u-l-a au clavier (dans le jeu) ajoute 200 000 €.
    // aussi appelable depuis la console devtools avec moula()
    this.cheatBuffer = '';
    window.addEventListener('keydown', (e) => {
      // e.key (et pas e.code) : sur AZERTY, e.code suit la position physique
      // (m = "Semicolon", a = "KeyQ"...), e.key donne la vraie lettre tapée
      if (e.repeat || !e.key || e.key.length !== 1) return;
      const ch = e.key.toLowerCase();
      if (ch < 'a' || ch > 'z') return;
      this.cheatBuffer = (this.cheatBuffer + ch).slice(-5);
      if (this.cheatBuffer === 'moula') {
        this.applyMoulaCheat();
        this.cheatBuffer = '';
      }
    });
    window.moula = () => this.applyMoulaCheat(); // console : moula()
    window.pos = () => this.pos(); // console : pos() -> position courante {x, y, z, yaw, vehicle}
    this.inChapel = false;    // joueur dans la chapelle Sainte-Cécile
    this.wasInChapel = false; // pour détecter l'entrée (soin des PV)
    this.wasSwimming = false; // pour détecter l'entrée dans l'eau (indice plongée)
    this.weapon = 'fist';         // arme courante au depart : mains nues ('revolver' | 'fist')
    this.weaponUiOpen = false;    // sélecteur d'armes affiché
    this.weaponUiSel = 0;         // index de l'arme surlignée dans le sélecteur
    this.weaponUiTimer = 0;       // fermeture auto de l'UI
    this.eHoldTime = 0;           // durée d'appui sur E
    this.weaponUiEl = null;
    this.notice = '';    // message temporaire (pickup ramassé...)
    this.noticeTimer = 0;
    this.fishing = new Fishing(); // mini-jeu pêche (bateau à moteur)
    this.timeOfDay = 0.3; // 0..1, 0.25 = midi ; on démarre en journée
    this.isNight = false;

    this.initRenderer();
    this.initScene();
    this.initCamera();
    // initWorld() est appelé dans start() après le chargement des modèles GLB

    // Contrôles tactiles (joystick + boutons) si écran tactile ; le glisser
    // sur le canvas fait tourner la caméra via playerCamera.look()
    this.touch = new TouchControls();
    this.shopUiOpen = false; // fiche vendeur (tactile) ouverte ou non
    this.touch.onLook = (dx, dy) => this.playerCamera.look(dx, dy);
    // Bouton 🔫 : tap = arme suivante, appui long = sélecteur d'armes tapable
    this.touch.onWeaponTap = () => { if (this.player.alive && !this.vehicle && !this.weaponUiOpen) this.cycleWeapon(); };
    this.touch.onWeaponHold = () => { if (this.player.alive && !this.vehicle && !this.weaponUiOpen) this.openWeaponUi(); };

    // Mode 'player' (3e personne) par défaut, F8 = bascule caméra de debug
    this.mode = 'player';
    // Le branchement F8 (playerCamera/debugCamera) est fait dans start()
    // après initWorld() : ces objets y sont créés.

    window.addEventListener('resize', () => this.onResize());
  }

  // --- Initialisation ---

  initRenderer() {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: CONFIG.render.antialias,
    });
    this.renderer.setPixelRatio(
      Math.min(window.devicePixelRatio, CONFIG.render.maxPixelRatio)
    );
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }

  initScene() {
    this.scene = new THREE.Scene();
    // Ciel : couleur unie + brouillard de même couleur (style GTA III)
    this.scene.background = new THREE.Color(CONFIG.sky.color);
    this.scene.fog = new THREE.Fog(
      CONFIG.sky.color,
      CONFIG.sky.fogNear,
      CONFIG.sky.fogFar
    );

    // Lumières simples (réfs gardées pour le cycle jour/nuit)
    this.ambient = new THREE.AmbientLight(0xffffff, 0.8);
    this.sun = new THREE.DirectionalLight(0xffffff, 1.0);
    this.sun.position.set(50, 100, 30);
    this.scene.add(this.ambient, this.sun);

    // Corps célestes visibles : soleil (jour) et lune (nuit) font un parcours
    // Est -> Ouest dans le ciel (x = est, le sud est +Z) ; étoiles la nuit.
    const R = 800;
    this.sunMesh = new THREE.Mesh(
      new THREE.SphereGeometry(40, 16, 16),
      new THREE.MeshBasicMaterial({ color: 0xffdd44, fog: false })
    );
    this.moonMesh = new THREE.Mesh(
      new THREE.SphereGeometry(26, 16, 16),
      new THREE.MeshBasicMaterial({ color: 0xd8e4ff, fog: false })
    );
    this.sunMesh.position.set(R, 0, 0.35 * R);
    this.moonMesh.position.set(-R, 0, 0.35 * R);
    this.scene.add(this.sunMesh, this.moonMesh);

    // Étoiles : points aléatoires sur la voûte céleste, visibles la nuit
    const rand = mulberry32(99);
    const starPos = [];
    for (let i = 0; i < 400; i++) {
      // direction aléatoire sur l'hémisphère supérieur
      const u = rand() * 2 - 1;
      const ph = rand() * Math.PI * 2;
      const r = Math.sqrt(1 - u * u);
      starPos.push(Math.cos(ph) * r * 900, Math.abs(u) * 900, Math.sin(ph) * r * 900);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
    this.stars = new THREE.Points(starGeo, new THREE.PointsMaterial({
      color: 0xffffff, size: 2.2, sizeAttenuation: false,
      transparent: true, opacity: 0, fog: false, depthWrite: false,
    }));
    this.scene.add(this.stars);
    this.initClouds(); // petits nuages animés dans le ciel
  }

  // --- Nuages : petits groupes de sphères aplaties blanches qui apparaissent,
  // grossissent, dérivent avec le vent, rétrécissent puis disparaissent ---
  initClouds() {
    const rand = mulberry32(1234);
    const c = CONFIG.sky.clouds;
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.92 });
    this.clouds = [];
    for (let i = 0; i < c.count; i++) {
      const g = new THREE.Group();
      const n = 3 + Math.floor(rand() * 3); // 3 à 5 "boules" par nuage
      for (let b = 0; b < n; b++) {
        const r = 8 + rand() * 10;
        const puff = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), mat);
        puff.position.set((b - (n - 1) / 2) * r * 0.9, rand() * 4, (rand() - 0.5) * r * 0.8);
        puff.scale.y = 0.55; // aplati en galette
        g.add(puff);
      }
      g.position.set(
        (rand() * 2 - 1) * c.spread,
        c.minAltitude + rand() * (c.maxAltitude - c.minAltitude),
        (rand() * 2 - 1) * c.spread
      );
      this.scene.add(g);
      this.clouds.push({
        group: g,
        rand,
        t: 0,
        delay: c.maxDelay * rand(), // attente avant l'apparition
        period: c.minPeriod + rand() * (c.maxPeriod - c.minPeriod), // durée du cycle
        maxScale: 0.7 + rand() * 0.7,
      });
    }
  }

  updateClouds(delta) {
    const c = CONFIG.sky.clouds;
    for (const cl of this.clouds) {
      cl.t += delta;
      let s = 0; // échelle courante (0 = disparu)
      if (cl.t > cl.delay) {
        const u = (cl.t - cl.delay) / cl.period; // 0..1 dans le cycle
        if (u >= 1) {
          // disparu : on le téléporte ailleurs et on relance un cycle après un délai
          cl.t = 0;
          cl.delay = c.maxDelay * cl.rand();
          cl.group.position.set(
            (cl.rand() * 2 - 1) * c.spread,
            c.minAltitude + cl.rand() * (c.maxAltitude - c.minAltitude),
            (cl.rand() * 2 - 1) * c.spread
          );
        } else if (u < 0.25) s = u / 0.25;      // grossit
        else if (u > 0.75) s = (1 - u) / 0.25;  // rétrécit
        else s = 1;                             // taille maxi
      }
      const sc = s * cl.maxScale;
      cl.group.visible = sc > 0.02;
      cl.group.scale.set(sc, sc, sc);
      cl.group.position.x += c.windSpeed * delta; // dérive lente
      if (cl.group.position.x > c.spread + 200) cl.group.position.x = -c.spread - 200; // reboucle
    }
  }

  initCamera() {
    const c = CONFIG.camera;
    this.camera = new THREE.PerspectiveCamera(
      c.fov,
      window.innerWidth / window.innerHeight,
      c.near,
      c.far
    );
    this.camera.position.set(
      c.startPosition.x,
      c.startPosition.y,
      c.startPosition.z
    );
    // Ordre YXZ : yaw d'abord, puis pitch (comportement FPS classique)
    this.camera.rotation.order = 'YXZ';
  }

  initWorld() {
    this.sea = new Sea(this.scene);
    this.terrain = new Terrain(this.scene);
    // Replat sous la chapelle Sainte-Cécile : sol aplati au niveau de sa porte
    {
      const ch = CONFIG.chapel;
      const sinY = Math.sin(ch.yaw), cosY = Math.cos(ch.yaw);
      const doorX = ch.x + (ch.d / 2) * sinY, doorZ = ch.z + (ch.d / 2) * cosY;
      this.terrain.flattenRect(ch.x, ch.z, ch.w + 16, ch.d + 20, ch.yaw, this.terrain.heightAt(doorX, doorZ));
    }
    this.roads = new Roads(this.scene, this.terrain);
    // Sol solide : terrain + pontons du port + plateformes (le perso marche DESSUS)
    this.ground = new Ground(this.terrain, this.roads);
    this.buildings = new Buildings(this.scene, this.terrain);
    this.chapel = new Chapel(this.scene, this.terrain, this.ground); // chapelle Sainte-Cécile (remplace le bâtiment OSM)
    this.vegetation = new Vegetation(this.scene, this.terrain);
    this.tennis = new TennisCourts(this.scene, this.terrain); // terrains du Racket Club
    // Aplanir le sol autour de chaque plateau de tennis : plus d’herbe ni de sable qui dépassent sous la dalle
    for (const r of this.tennis.rects) {
      // anneau d’une cellule de grille (10 m) autour : on ne fait que BAISSER les nœuds trop hauts
      const m = 0.8 + this.terrain.cellSize;
      this.terrain.flattenRect(r.cx, r.cz, r.W + 2 * m, r.L + 2 * m, r.yaw, r.y - 0.15, true);
    }
    for (const r of this.tennis.rects) {
      // sous la dalle elle-même : plat exact (pass final, les dalles ne se chevauchent pas)
      this.terrain.flattenRect(r.cx, r.cz, r.W + 0.8, r.L + 0.8, r.yaw, r.y - 0.15);
    }
    this.balls = []; this.rally = 0; this.tennisNpc = null; // mini-jeu tennis
    // 2 joueurs qui s'échangent la balle sur le terrain isolé le plus au nord-ouest
    this.tennisPair = []; this.pairCourt = null; this.pairBall = null; this.pairT = 0;
    this.ballMat = new THREE.MeshLambertMaterial({ color: CONFIG.tennis.ballColor });

    // Pickups : boîtes de munitions + bouteilles de pastis sur la map
    this.pickups = new Pickups(this.scene, this.ground);
    // Colliders solides : bâtiments + troncs des pins
    const colliders = [...this.buildings.colliders, ...this.vegetation.colliders, ...this.tennis.colliders, ...this.chapel.colliders]; // chapelle + grillages des courts
    this.colliders = colliders; // réutilisé au restart (recréation des PNJ)

    // Boutique du port : grande maison avec une porte + PNJ vendeur
    this.setupShop();
    this.setupHouse(); // maison achetable (icône verte) + PNJ voisin près du spawn
    // Mission 1 "Le bar du port" : Fernand au bar + hangar + trajet du docker
    this.mission1 = new MissionBarDuPort(this);
    // 2-3 chevaux qui se baladent dans un champ au milieu de l'île (circuit en 8)
    const field = findField(this.ground, this.tennis.plateaux); // champ hors des terrains de tennis
    this.horses = [];
    if (field) {
      for (let i = 0; i < CONFIG.animals.count; i++) {
        this.horses.push(new Horse(this.scene, this.ground, field, 9000 + i, colliders));
      }
      console.log('[Animals] champ à (' + field.x.toFixed(0) + ', ' + field.z.toFixed(0) + ') r=' + field.r + ' m | ' + this.horses.length + ' chevaux');
    }
    // Oiseaux : goélands au-dessus du port, pigeons près des maisons,
    // cormorans qui sèchent leurs ailes sur les rochers de la côte
    this.birds = createBirds(this.scene, this.ground, colliders);
    // Chats et chiens : chats qui rôdent près des maisons, chiens qui se
    // baladent dans le village et remuent la queue pour le joueur
    this.pets = createPets(this.scene, this.ground, colliders);
    // la faune se connaît : les chats et les chiens chassent les oiseaux
    // posés à terre, qui s'envolent quand ils approchent
    for (const p of this.pets) p.birds = this.birds;
    for (const b of this.birds) b.pets = this.pets;
    // dauphins : un banc de 5 passe au large du port toutes les ~2 minutes
    this.dolphins = new DolphinPod(this.scene, this.ground);
    this.player = new Player(this.scene, this.ground, colliders);
    this.player.group.visible = false; // FPS : le perso est caché, l'arme = view model revolver
    this.playerCamera = new PlayerCamera(this.canvas, this.camera, this.player, this.ground);
    this.revolver = new Revolver(this.scene, this.camera); // view model attaché à la caméra
    this.bazooka = new Bazooka(this.scene, this.camera);   // view model bazooka (acheté à la boutique)
    this.bazooka.group.visible = false;
    this.rockets = [];        // roquettes en vol [{ mesh, vel, life }]
    this.explosionFx = null;  // pool de particules d'explosion (créé à la volée)
    this.explosionLightT = 0; // temps restant de flash lumineux d'explosion
    this.racket = buildRacketViewModel(); // raquette view model (sur les courts de tennis)
    this.camera.add(this.racket);
    this.racket.visible = false;
    // Pose de repos de la raquette du joueur + animation du coup (swing)
    this.racketBase = { pos: this.racket.position.clone(), rot: this.racket.rotation.clone() };
    this.racketSwing = 0; // temps restant du coup de raquette du joueur (s), 0 = repos
    this.debugCamera = new DebugCamera(this.canvas, this.camera);

    // PNJ : répartis sur des chemins différents de l'île, départ aléatoire
    // + policiers (pistolet, look bleu) placés sur les chemins les plus
    // proches du centre de l'île (le village)
    const roads = pickRoads(CONFIG.npc.count, CONFIG.npc.roadMinSpacing);
    const policeRoads = pickPoliceRoads(CONFIG.combat.policeCount, roads);
    this.npcs = [];
    for (let i = 0; i < CONFIG.npc.count; i++) {
      this.npcs.push(new Npc(this.scene, this.ground, colliders, roads[i], i, false));
    }
    for (let i = 0; i < CONFIG.combat.policeCount; i++) {
      this.npcs.push(
        new Npc(this.scene, this.ground, colliders, policeRoads[i], 100 + i, true)
      );
    }
    for (const n of this.npcs) n.sound = this.sound; // coups de feu des policiers
    this.setupTennisNpc(); // PNJ joueur de tennis sur le plus grand court
    this.setupTennisPair(); // 2 joueurs qui s'échangent la balle sur le court isolé

    // Voiturette électrique garée sur la route la plus proche du spawn,
    // décalée de 6 m le long de la route pour ne pas être sur le joueur
    const s = CONFIG.player.spawn;
    const park = nearestRoadPoint(s.x, s.z, ['asphalt']) || nearestRoadPoint(s.x, s.z); // voiture garée sur une route bitume IGN
    park.x += Math.sin(park.yaw) * 6;
    park.z += Math.cos(park.yaw) * 6;
    this.car = new Car(this.scene, this.ground, colliders, park);

    // 2 voitures en circulation sur les plus grosses routes de l'île
    this.traffic = pickTrafficRoads(CONFIG.traffic.count).map((r, i) =>
      new TrafficCar(this.scene, this.ground, colliders, r, CONFIG.traffic.colors[i % CONFIG.traffic.colors.length], 500 + i)
    );

    // Lumière partagée pour les véhicules en feu (placée sur l'épave par updateVehicleFx)
    this.fireLight = new THREE.PointLight(0xff6622, 0, 16, 1.4);
    this.fireLight.position.set(0, 2, 0);
    this.scene.add(this.fireLight);

    // Bateaux amarrés à cul aux pontons : jetskis sur les petits pontons,
    // bateaux à moteur côté terre, voiliers au bout des pontons (côté large) ;
    // liseré différent pour chaque bateau (palette en config), Hans 350 à part.
    const spots = dockSpots(this.ground, s);
    const pal = CONFIG.boat.liserePalette;
    const docks = spots.map((sp, i) => ({
      ...sp,
      lisere: sp.type === 'jetski' ? CONFIG.boat.colors.jetskiLisere : pal[i % pal.length],
    }));
    for (const f of (CONFIG.boat.dockFixed || [])) docks.push({ x: f.x, z: f.z, yaw: f.yaw, type: f.type }); // Hans 350, bassin d'entrée du port
    this.boats = docks.map((d) => new Boat(this.scene, this.ground, d));
    // Petit train touristique : boucle fermée sur les routes de l'île
    // (ajouté dans this.traffic : il hérite de toutes les collisions)
    this.train = new TourTrain(this.scene, this.ground, colliders);
    this.traffic.push(this.train);
    console.log('[Boats] ' + this.boats.length + ' bateaux amarrés : '
      + this.boats.map((b) => b.type + (b.lisereColor !== CONFIG.boat.colors.lisere ? ' liseré #' + b.lisereColor.toString(16) : '')).join(', '));
    // Espacer les bateaux trop proches (ex. jetski et voilier vert au même quai) :
    // on écarte la paire l'une de l'autre, dans l'eau, pour que les coques ne se touchent pas
    for (let i = 0; i < this.boats.length; i++) {
      for (let j = 0; j < i; j++) {
        const a = this.boats[i], b = this.boats[j];
        let d = Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z) || 1;
        let tries = 0;
        while (d < a.radius + b.radius + 4 && tries++ < 10) {
          const nx = a.pos.x + ((a.pos.x - b.pos.x) / d) * 6;
          const nz = a.pos.z + ((a.pos.z - b.pos.z) / d) * 6;
          if (this.ground.heightAt(nx, nz) < -0.5) {
            a.pos.x = nx; a.pos.z = nz; a.dock.x = nx; a.dock.z = nz; // dock mis à jour (reset)
          } else break;
          d = Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z);
        }
      }
    }

    // Hélicoptère civil pilotable, posé en haut d'une colline (ni trop proche
    // ni trop loin du spawn)
    const hill = findHilltop(this.ground, s.x, s.z, CONFIG.heli.parkMinDistance, CONFIG.heli.parkMaxDistance);
    this.heliVehicle = new Helicopter(this.scene, this.ground, colliders, hill);
    console.log('[Heli] hélicoptère posé à (' + hill.x.toFixed(0) + ', ' + hill.z.toFixed(0) + ') | altitude '
      + this.ground.heightAt(hill.x, hill.z).toFixed(1) + ' m | dist spawn '
      + Math.hypot(hill.x - s.x, hill.z - s.z).toFixed(0) + ' m');

    // PNJ client de la mission "Livraison de pastis" : attend immobile sur la
    // route la plus éloignée du spawn (de l'autre côté de l'île)
    this.spawnClient();
    // Cylindre lumineux translucide autour du client (visible pendant la mission)
    const mi = CONFIG.mission;
    this.clientMarker = new THREE.Mesh(
      new THREE.CylinderGeometry(mi.markerRadius, mi.markerRadius, mi.markerHeight, 24, 1, true),
      new THREE.MeshBasicMaterial({
        color: mi.markerColor, transparent: true, opacity: mi.markerOpacity,
        side: THREE.DoubleSide, depthWrite: false, fog: false, // visible de loin
      })
    );
    this.clientMarker.visible = false;
    this.scene.add(this.clientMarker);
    this.mission = { active: false, timeLeft: 0, done: false };
    // Mission hélicoptère : PNJ client sur une petite île + cylindre turquoise
    this.spawnClientHeli();
    const mh = CONFIG.missionHeli;
    this.clientMarkerHeli = new THREE.Mesh(
      new THREE.CylinderGeometry(mh.markerRadius, mh.markerRadius, mh.markerHeight, 24, 1, true),
      new THREE.MeshBasicMaterial({
        color: mh.markerColor, transparent: true, opacity: mh.markerOpacity,
        side: THREE.DoubleSide, depthWrite: false, fog: false,
      })
    );
    this.clientMarkerHeli.visible = false;
    this.scene.add(this.clientMarkerHeli);
    this.missionHeli = { active: false, timeLeft: 0, done: false };

    // Hélicoptère de police : inactif au départ, appelé quand le joueur est
    // recherché (il a tiré sur un PNJ)
    this.wanted = false;
    this.wantedTimer = 0; // compte à rebours de la recherche (s)
    this.heli = new PoliceHelicopter(this.scene, this.ground);
    this.heli.sound = this.sound; // rafales de l'hélicoptère
    // Index spatial des colliders (tous les troncs y sont) : resolveCollisions
    // ne teste plus que les boîtes des cellules voisines
    attachSpatialIndex(this.colliders);
  }

  // (Re)crée le PNJ client de la mission, sur la route la plus loin du spawn
  spawnClient() {
    if (this.client) this.scene.remove(this.client.group);
    const s = CONFIG.player.spawn;
    this.client = new Npc(this.scene, this.ground, this.colliders, pickClientRoad(s.x, s.z, this.ground), 779, false);
    this.client.state = 'wait'; // il attend sa livraison : immobile
    // Un NOUVEAU PNJ client est défini : la mission peut se relancer
    // (re-entrer dans la voiture la redéclenche vers ce nouveau client)
    if (this.mission) this.mission.done = false;
  }

  // --- Véhicules (voiturette + bateaux) : entrer / sortir avec E ---

  get vehicles() {
    // voitures de circulation comprises : on peut les prendre avec E (piratage)
    return [this.car, this.heliVehicle, ...this.boats, ...this.traffic];
  }

  vehicleLabel(v) {
    return v === this.car ? 'la voiturette' : v.label;
  }

  vehicleInteractDistance(v) {
    return v.interactDistance
      || (v === this.car ? CONFIG.vehicle.interactDistance : CONFIG.boat.interactDistance);
  }

  // Collisions PNJ <-> PNJ : les PNJ se repoussent entre eux.
  // Grille spatiale (cellules de 3 m) pour ne tester que les voisins
  // (200+ PNJ -> O(n) au lieu de O(n²)).
  resolveNpcCollisions() {
    // tous les PNJ visibles, y compris ceux en attente (client, vendeur, voisin)
    const npcs = [...this.npcs];
    if (this.client) npcs.push(this.client);
    if (this.shop) npcs.push(this.shop.keeper);
    if (this.house) npcs.push(this.house.neighbor);
    if (this.mission1) {
      npcs.push(this.mission1.fernand); // Fernand ne traverse personne (et vice versa)
      if (this.mission1.docker) npcs.push(this.mission1.docker); // docker séparé des passants
    }
    const n = npcs.length;
    if (n < 2) return;
    for (const npc of npcs) npc.contact = false; // reset : decay des offsets si plus de contact
    const cell = 3;
    const r = CONFIG.npc.radius;
    const grid = new Map();
    for (let k = 0; k < n; k++) {
      const p = npcs[k].group.position;
      const key = Math.floor(p.x / cell) + ',' + Math.floor(p.z / cell);
      let a = grid.get(key);
      if (!a) { a = []; grid.set(key, a); }
      a.push(k);
    }
    // On ne pousse pas directement pos (la route la réécrit à chaque frame) :
    // on accumule un offset offX/offZ, appliqué dans Npc.update après le suivi
    // de route, avec decay pour revenir à la route quand ils se séparent.
    const addOff = (npc, x, z) => npc.addPush(x, z); // lissé (max 0,15 m/frame), plafond 2 m
    for (let k = 0; k < n; k++) {
      const p = npcs[k].group.position;
      if (npcs[k].hp <= 0) continue; // morts allongés : on ne les pousse pas
      const ci = Math.floor(p.x / cell), cj = Math.floor(p.z / cell);
      for (let i = ci - 1; i <= ci + 1; i++) {
        for (let j = cj - 1; j <= cj + 1; j++) {
          const a = grid.get(i + ',' + j);
          if (!a) continue;
          for (const o of a) {
            if (o <= k) continue; // paire testée une seule fois
            const pb = npcs[o].group.position;
            const dx = p.x - pb.x, dz = p.z - pb.z;
            const d = Math.hypot(dx, dz);
            const minD = r * 2;
            if (d >= minD) continue;
            // d ~ 0 (même point exact) : direction déterministe pour séparer quand même
            let ux, uz;
            if (d < 1e-6) {
              const ang = k * 2.399963; // angle d'or : répartit les directions
              ux = Math.cos(ang); uz = Math.sin(ang);
            } else {
              ux = dx / d; uz = dz / d;
            }
            const A = npcs[k], B = npcs[o];
            // 1) TOUJOURS une poussée latérale (perpendiculaire à la marche de A)
            //    + axiale : sépare en 2D quoi qu'il arrive (même route en hairpin,
            //    routes qui se croisent...)
            const perpX = -(A.dirZ || 1), perpZ = A.dirX || 0;
            const side = (k + o) % 2 === 0 ? 1 : -1;
            const pushLat = minD; // poussée pleine : séparation rapide
            const pushAx = (minD - Math.max(d, 0.01)) / 2;
            A.contact = true;
            B.contact = true;
            addOff(A, perpX * side * pushLat + ux * pushAx, perpZ * side * pushLat + uz * pushAx);
            addOff(B, -perpX * side * pushLat - ux * pushAx, -perpZ * side * pushLat - uz * pushAx);
            // 2) Même route ET proches en arc-length : séparation 1D le long de
            //    la route en ajustant t (persiste, car pos est recalculée depuis t)
            if (A.road === B.road && A.sArc !== undefined && B.sArc !== undefined) {
              const ds = A.sArc - B.sArc;
              if (Math.abs(ds) < minD * 2) {
                // poussée lissée : max 0,15 m par frame le long de la route
                let push = (minD - Math.abs(ds)) / 2 * (ds >= 0 ? 1 : -1);
                push = Math.max(-0.15, Math.min(0.15, push));
                if (A.segLen > 0.01) A.t = Math.max(0, Math.min(1, A.t + push / A.segLen));
                if (B.segLen > 0.01) B.t = Math.max(0, Math.min(1, B.t - push / B.segLen));
              }
            }
          }
        }
      }
    }
  }

  enterVehicle(v) {
    this.vehicle = v;
    // Voiture de trafic piratée : elle devient pilotable par le joueur
    if (v.isTrafficCar) { v.hijacked = true; v.speed = 0; }
    // Prendre la voiturette déclenche la mission "Livraison de pastis"
    // (une seule fois par partie : mission.done)
    if (v === this.car && !this.mission.active && !this.mission.done) this.startMission();
    if (v === this.heliVehicle && !this.missionHeli.active && !this.missionHeli.done) this.startMissionHeli(); // prendre l'hélico lance la mission île
    this.playerCamera.target = v.group;
    // À bord du bateau à moteur : mini-jeu pêche (les 2 cannes à l'arrière)
    if (v.type === 'moteur') this.fishing.start();
    // En voiture : vue FPV au poste de conduite (cabine cachée) ; hélico/bateaux : 3e personne
    this.playerCamera.driverView = v === this.car || v.driverView === true;
    if (v.setCabinVisible) v.setCabinVisible(false);
    this.playerCamera.distance = v.cameraDistance
      || (v === this.car ? CONFIG.vehicle.cameraDistance : CONFIG.boat.cameraDistance);
  }

  exitVehicle() {
    const v = this.vehicle;
    // Sortie du bateau à moteur : paie les poissons ferrés (30 € chacun)
    if (v && v.type === 'moteur' && this.fishing.active) {
      const { fish, gain } = this.fishing.stop();
      if (fish > 0) {
        this.player.money += gain;
        this.notice = '🎣 ' + fish + ' poisson' + (fish > 1 ? 's' : '') + ' vendu' + (fish > 1 ? 's' : '') + ' : +' + gain + ' € !';
        this.noticeTimer = 6;
      }
    }
    // Voiture de trafic relâchée : elle repart sur sa route toute seule
    if (v && v.isTrafficCar) { v.hijacked = false; v.relocateOnRoad(); }
    this.vehicle = null;
    this.playerCamera.target = this.player.group; // retour en FPS
    this.playerCamera.driverView = false;
    if (v.setCabinVisible) v.setCabinVisible(true);
    if (v === this.heliVehicle && v.startFall) v.startFall(); // lâché en l'air : chute libre
    this.playerCamera.distance = CONFIG.playerCamera.distance;
    // Le joueur réapparaît à côté du véhicule, sur le sol
    const p = v.pos;
    const yaw = v.group.rotation.y;
    const off = (v.radius || 2) + 1;
    const px = p.x + Math.cos(yaw) * off;
    const pz = p.z - Math.sin(yaw) * off;
    this.player.group.position.set(px, this.ground.heightAt(px, pz), pz);
    this.player.group.visible = false; // retour en FPS : le perso est caché
    this.player.group.scale.y = 1;
    this.player.group.rotation.x = 0;
    setJetskiPose(this.player.humanoid, false); // membres remis en position marche
  }

  // --- Restart complet après un KO (touche R) : le monde est remis à zéro ---
  restart() {
    if (this.vehicle) this.exitVehicle();
    this.burnAcc = 0;        // plus de brûlure (on sort du véhicule)
    this.player.respawn();   // retour au spawn, PV max
    this.revolver.reset();   // chargeur plein + stock de balles max
    this.bazooka.reset();    // bazooka plus possédé après un KO
    for (const r of this.rockets) this.scene.remove(r.mesh); // roquettes en vol effacées
    this.rockets = [];
    this.weapon = 'fist';      // arme de départ : mains nues
    this.closeWeaponUi(false);
    this.closeShopUi();
    this.wanted = false;
    this.wantedTimer = 0; // recherche levée au restart
    this.heli.despawn();
    // PNJ recréés aux positions initiales (mêmes seeds -> mêmes chemins)
    for (const n of this.npcs) this.scene.remove(n.group);
    const roads = pickRoads(CONFIG.npc.count, CONFIG.npc.roadMinSpacing);
    const policeRoads = pickPoliceRoads(CONFIG.combat.policeCount, roads);
    this.npcs = [];
    for (let i = 0; i < CONFIG.npc.count; i++) {
      this.npcs.push(new Npc(this.scene, this.ground, this.colliders, roads[i], i, false));
    }
    for (let i = 0; i < CONFIG.combat.policeCount; i++) {
      this.npcs.push(new Npc(this.scene, this.ground, this.colliders, policeRoads[i], 100 + i, true));
    }
    for (const n of this.npcs) n.sound = this.sound;
    this.setupTennisNpc(); // PNJ tennis remis en place
    this.setupTennisPair(); // les 2 joueurs du court isolé remis en place
    // Pickups, voiturette, bateaux et PNJ client remis en place
    this.pickups.reset();
    this.car.reset();
    this.heliVehicle.reset();
    for (const b of this.boats) b.reset();
    for (const tc of this.traffic) initVehicleHealth(tc); // PV des voitures de trafic remis à 15
    for (const h of this.horses) h.reset(); // chevaux remis au départ du circuit
    for (const b of this.birds) b.reset(); // oiseaux repositionnés
    for (const p of this.pets) p.reset(); // chats et chiens repositionnés
    this.dolphins.reset(); // le banc de dauphins reviendra bientôt
    this.spawnClient();
    this.mission = { active: false, timeLeft: 0, done: false };
    if (this.mission1) this.mission1.reset(); // mission 1 : Fernand re-disponible
    this.spawnClientHeli();
    // Maison reverrouillée (porte fermée) après un restart
    if (this.house) {
      this.house.owned = false;
      if (this.colliders.indexOf(this.house.doorLock) < 0) this.colliders.push(this.house.doorLock);
      attachSpatialIndex(this.colliders); // index spatial reconstruit après relock
    }
    this.missionHeli = { active: false, timeLeft: 0, done: false };
    this.clientMarkerHeli.visible = false;
    this.clientMarker.visible = false;
    this.timeOfDay = 0.3; // retour au matin
    this.notice = '';
    this.noticeTimer = 0;
  }

  // --- Boutique du port : la plus grande maison près du spawn reçoit une
  // porte (trou dans le mur : 4 colliders de murs au lieu de la boîte pleine)
  // et un PNJ vendeur à l'intérieur ---
  setupShop() {
    const s = CONFIG.shop;
    const sp = CONFIG.player.spawn;
    const idx = this.buildings.biggestNear(sp.x, sp.z, s.houseMaxDistance);
    if (idx < 0) { this.shop = null; return; }
    const house = this.buildings.colliders[idx];
    this.buildings.paintRoof(idx, s.roofColor); // toit jaune pastis : repérable de loin
    const colliders = this.colliders;
    colliders.splice(colliders.indexOf(house), 1); // la boîte pleine part
    const cosY = Math.cos(house.yaw);
    const sinY = Math.sin(house.yaw);
    const toWorld = (lx, lz) => ({
      x: house.cx + lx * cosY + lz * sinY,
      z: house.cz - lx * sinY + lz * cosY,
    });
    const w = house.w, d = house.d, t = s.wallThickness, dw = s.doorWidth;
    // Façades locales : normale locale, longueur, axe le long du mur
    const facades = [
      { n: [0, 1], len: w, axis: 'x' },
      { n: [0, -1], len: w, axis: 'x' },
      { n: [1, 0], len: d, axis: 'z' },
      { n: [-1, 0], len: d, axis: 'z' },
    ];
    // La porte va sur la façade la plus proche du spawn
    let doorFace = facades[0];
    let bd = Infinity;
    for (const f of facades) {
      const mid = f.axis === 'x' ? toWorld(0, f.n[1] * d / 2) : toWorld(f.n[0] * w / 2, 0);
      const dist = Math.hypot(mid.x - sp.x, mid.z - sp.z);
      if (dist < bd) { bd = dist; doorFace = f; }
    }
    // 4 murs ; la façade de la porte est coupée en deux autour du trou central
    const walls = [];
    const bOSM = this.buildings.list[idx];
    const wallTopY = this.ground.heightAt(house.cx, house.cz) + (bOSM.height || 6);
    for (const f of facades) {
      const push = (lx, lz, alongLen) => {
        const p = toWorld(lx, lz);
        walls.push(f.axis === 'x'
          ? { cx: p.x, cz: p.z, w: alongLen, d: t, yaw: house.yaw, maxY: wallTopY }
          : { cx: p.x, cz: p.z, w: t, d: alongLen, yaw: house.yaw, maxY: wallTopY });
      };
      if (f === doorFace) {
        // Trou décalé de doorOffset (0.5 m) le long du mur : la porte ne tombe
        // pas sur une fenêtre (les fenêtres sont centrées sur la façade)
        const off = s.doorOffset;
        const segL = f.len / 2 + off - dw / 2; // morceau avant le trou
        const segR = f.len / 2 - off - dw / 2; // morceau après le trou
        if (segL > 0.01) {
          const cL = (-f.len / 2 + off - dw / 2) / 2;
          if (f.axis === 'x') push(cL, f.n[1] * d / 2, segL);
          else push(f.n[0] * w / 2, cL, segL);
        }
        if (segR > 0.01) {
          const cR = (off + dw / 2 + f.len / 2) / 2;
          if (f.axis === 'x') push(cR, f.n[1] * d / 2, segR);
          else push(f.n[0] * w / 2, cR, segR);
        }
      } else if (f.axis === 'x') push(0, f.n[1] * d / 2, f.len);
      else push(f.n[0] * w / 2, 0, f.len);
    }
    colliders.push(...walls);

    // Porte visuelle en bois, entrouverte, dans le trou de la façade
    const dl = doorFace.axis === 'x'
      ? [s.doorOffset, doorFace.n[1] * (d / 2 + 0.08)]
      : [doorFace.n[0] * (w / 2 + 0.08), s.doorOffset];
    const dp = toWorld(dl[0], dl[1]);
    const door = new THREE.Mesh(
      new THREE.BoxGeometry(s.doorWidth, s.doorHeight, 0.12),
      new THREE.MeshLambertMaterial({ color: s.doorColor })
    );
    door.position.set(dp.x, this.ground.heightAt(dp.x, dp.z) + s.doorHeight / 2, dp.z);
    // Dans l'AXE du mur (à peine entreouverte), décalée de doorOffset
    door.rotation.y = house.yaw + (doorFace.axis === 'z' ? Math.PI / 2 : 0) + 0.12; // entrouverte
    addOutline(door, 1.06, CONFIG.props.outlineColor);
    this.scene.add(door);

    // Intérieur de la boutique : plafond beige sous le toit (au-dessus du
    // joueur, pour ne pas voir le toit jaune de dessous). Sol = terrain tel quel.
    // (bOSM et wallTopY déjà calculés plus haut pour les murs)
    const ceil = new THREE.Mesh(
      new THREE.BoxGeometry(w - 0.4, 0.12, d - 0.4),
      new THREE.MeshLambertMaterial({ color: s.interiorCeilColor })
    );
    ceil.position.set(house.cx, wallTopY - 0.06, house.cz);
    ceil.rotation.y = house.yaw;
    this.scene.add(ceil);

    // PNJ vendeur à l'intérieur (immobile, look vert)
    const keeper = new Npc(this.scene, this.ground, colliders, null, 555, false, s.keeperColors);
    keeper.group.position.set(house.cx, this.ground.heightAt(house.cx, house.cz), house.cz);
    keeper.state = 'wait';
    this.shop = { house, door, keeper, idx };
    console.log('[Shop] boutique : maison ' + w.toFixed(1) + 'x' + d.toFixed(1) + ' m à '
      + Math.hypot(house.cx - sp.x, house.cz - sp.z).toFixed(0) + ' m du spawn, '
      + walls.length + ' murs + porte, vendeur posé');
  }

  // Achat au vendeur (E à moins de shop.interactDistance) : gilet pare-balles
  buyArmor() {
    const s = CONFIG.shop;
    if (this.player.armor >= s.armor) {
      this.notice = 'Gilet pare-balles déjà au max (🛡 ' + s.armor + ')';
      this.noticeTimer = 3;
      return;
    }
    if (this.player.money < s.price) {
      // Le vendeur oriente le joueur vers la mission pastis : direction de la
      // dame (client) par rapport au spawn, en 8 points cardinaux.
      // Repère : +x = est, +z = sud (z = -nord)
      const c = this.client.group.position;
      const sp = CONFIG.player.spawn;
      let a = Math.atan2(c.z - sp.z, c.x - sp.x); // 0 = est, croissant vers le sud
      if (a < 0) a += Math.PI * 2;
      const dirs = ['est', 'sud-est', 'sud', 'sud-ouest', 'ouest', 'nord-ouest', 'nord', 'nord-est'];
      const dir = dirs[Math.round(a / (Math.PI / 4)) % 8];
      this.notice = 'Pas assez d\'€ ! (' + this.player.money + ' € / ' + s.price + ' €) — la dame qui veut le pastis est au ' + dir + ' ! 🍾';
      this.noticeTimer = 5;
      return;
    }
    this.player.money -= s.price;
    this.player.armor = s.armor;
    this.notice = 'Gilet pare-balles acheté ! 🛡 ' + s.armor + ' (' + this.player.money + ' € restants)';
    this.noticeTimer = 4;
  }

  // Cheat "moula" : +200 000 € à la bourse (taper "moula" dans le jeu, ou moula() en console)
  applyMoulaCheat() {
    this.player.money += CONFIG.cheat.moulaAmount;
    this.notice = '🤑 MOULA ! +' + CONFIG.cheat.moulaAmount.toLocaleString('fr-FR') + ' € (' + this.player.money.toLocaleString('fr-FR') + ' € au total)';
    this.noticeTimer = 4;
  }

  // --- Fiche vendeur (UI tactile en bas d'écran) ---
  openShopUi() { this.shopUiOpen = true; this.renderShopUi(); }
  closeShopUi() { this.shopUiOpen = false; this.renderShopUi(); }

  renderShopUi() {
    if (!this.shopUiEl) this.shopUiEl = document.getElementById('shop-ui');
    const el = this.shopUiEl;
    if (!el) return;
    if (!this.shopUiOpen) { el.classList.remove('open'); return; }
    el.classList.add('open');
    const s = CONFIG.shop, p = this.player, bz = this.bazooka;
    const rows = [];
    const armorMaxed = p.armor >= s.armor;
    rows.push({
      label: '🛡 Gilet pare-balles ' + s.armor + ' PV bouclier',
      price: s.price, done: armorMaxed, fn: () => this.buyArmor(),
    });
    rows.push({
      label: '🚀 Bazooka (5 roquettes offertes)',
      price: s.bazookaPrice, done: p.hasBazooka, fn: () => this.buyBazooka(),
    });
    if (p.hasBazooka) {
      const rocketsMaxed = bz.rockets >= CONFIG.weapon.bazooka.maxRockets;
      rows.push({
        label: '🎆 Roquette (' + bz.rockets + '/' + CONFIG.weapon.bazooka.maxRockets + ' en stock)',
        price: s.rocketPrice, done: rocketsMaxed, fn: () => this.buyRocket(),
      });
    }
    el.innerHTML = '<div class="shop-title">🛒 Boutique du port <span id="shop-close">✖</span></div>'
      + rows.map((r, i) =>
        '<div class="shop-row' + (r.done ? ' off' : '') + '" data-i="' + i + '">'
        + '<span>' + r.label + '</span>'
        + '<span class="shop-price">' + (r.done ? '✓ possédé' : r.price + ' €') + '</span></div>').join('');
    el.querySelectorAll('.shop-row').forEach((row) => {
      const buy = (e) => {
        e.preventDefault();
        const r = rows[+row.dataset.i];
        if (!r.done) { r.fn(); this.renderShopUi(); } // re-render : prix soldés, états à jour
      };
      row.addEventListener('touchstart', buy, { passive: false });
      row.addEventListener('click', buy);
    });
    const close = document.getElementById('shop-close');
    if (close) {
      const shut = (e) => { e.preventDefault(); this.closeShopUi(); };
      close.addEventListener('touchstart', shut, { passive: false });
      close.addEventListener('click', shut);
    }
  }

  // Le joueur est assez proche du vendeur pour acheter (E / B / T)
  nearShopKeeper() {
    if (!this.shop) return false;
    const kp = this.shop.keeper.group.position;
    return Math.hypot(this.player.group.position.x - kp.x, this.player.group.position.z - kp.z)
      < CONFIG.shop.interactDistance;
  }

  // Indique au joueur la direction de la dame (client mission pastis) — 8 secteurs
  clientDirectionHint() {
    const c = this.client.group.position;
    const sp = CONFIG.player.spawn;
    let a = Math.atan2(c.z - sp.z, c.x - sp.x); // 0 = est, croissant vers le sud
    if (a < 0) a += Math.PI * 2;
    const dirs = ['est', 'sud-est', 'sud', 'sud-ouest', 'ouest', 'nord-ouest', 'nord', 'nord-est'];
    return dirs[Math.round(a / (Math.PI / 4)) % 8];
  }

  // Achat du bazooka (touche B près du vendeur) : 1000 €, 5 roquettes offertes
  buyBazooka() {
    const s = CONFIG.shop;
    if (this.player.hasBazooka) {
      this.notice = 'Bazooka déjà acheté ! 🚀 (' + this.bazooka.rockets + ' roquettes restantes — T pour en racheter)';
      this.noticeTimer = 4;
      return;
    }
    if (this.player.money < s.bazookaPrice) {
      this.notice = 'Pas assez d\'€ pour le bazooka ! (' + this.player.money + ' € / ' + s.bazookaPrice + ' €) — la dame qui veut le pastis est au ' + this.clientDirectionHint() + ' ! 🍾';
      this.noticeTimer = 5;
      return;
    }
    this.player.money -= s.bazookaPrice;
    this.player.hasBazooka = true;
    this.bazooka.rockets = CONFIG.weapon.bazooka.rockets; // 5 roquettes offertes
    this.notice = 'Bazooka acheté ! 🚀 ' + this.bazooka.rockets + ' roquettes (' + this.player.money + ' € restants)';
    this.noticeTimer = 4;
  }

  // Achat d'une roquette (touche T près du vendeur) : 100 € l'unité
  buyRocket() {
    const s = CONFIG.shop;
    if (!this.player.hasBazooka) {
      this.notice = 'Il te faut d\'abord le bazooka ! (touche B, ' + s.bazookaPrice + ' €) 🚀';
      this.noticeTimer = 4;
      return;
    }
    if (this.bazooka.rockets >= CONFIG.weapon.bazooka.maxRockets) {
      this.notice = 'Stock de roquettes au max (' + CONFIG.weapon.bazooka.maxRockets + ') 🚀';
      this.noticeTimer = 3;
      return;
    }
    if (this.player.money < s.rocketPrice) {
      this.notice = 'Pas assez d\'€ pour une roquette ! (' + this.player.money + ' € / ' + s.rocketPrice + ' €) — la dame qui veut le pastis est au ' + this.clientDirectionHint() + ' ! 🍾';
      this.noticeTimer = 5;
      return;
    }
    this.player.money -= s.rocketPrice;
    this.bazooka.addRocket();
    this.notice = 'Roquette achetée ! 🚀 ' + this.bazooka.rockets + ' en stock (' + this.player.money + ' € restants)';
    this.noticeTimer = 3;
  }

  // --- Roquettes du bazooka ---

  // Lance une roquette depuis la caméra, dans la direction du tir
  fireRocket() {
    const b = CONFIG.weapon.bazooka;
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    const o = this.camera.position;
    const g = new THREE.Group();
    const tube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.06, 0.7, 10),
      new THREE.MeshLambertMaterial({ color: b.colors.tube })
    );
    tube.rotation.x = Math.PI / 2;
    const nose = new THREE.Mesh(
      new THREE.ConeGeometry(0.06, 0.16, 10),
      new THREE.MeshLambertMaterial({ color: b.colors.nose })
    );
    nose.rotation.x = -Math.PI / 2;
    nose.position.z = -0.43;
    g.add(tube, nose);
    addOutline(g, 1.15, b.colors.outline);
    g.position.set(o.x + dir.x * 0.6, o.y + dir.y * 0.6 - 0.1, o.z + dir.z * 0.6);
    this.scene.add(g);
    this.rockets.push({
      mesh: g,
      vel: { x: dir.x * b.speed, y: dir.y * b.speed, z: dir.z * b.speed },
      life: b.range / b.speed,
    });
  }

  // Avance les roquettes en vol, détecte les impacts, fait exploser
  updateRockets(delta) {
    const b = CONFIG.weapon.bazooka;
    const half = this.ground.size / 2;
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i];
      r.life -= delta;
      const p = r.mesh.position;
      p.x += r.vel.x * delta;
      p.y += r.vel.y * delta;
      p.z += r.vel.z * delta;
      r.mesh.lookAt(p.x + r.vel.x, p.y + r.vel.y, p.z + r.vel.z);
      let boom = r.life <= 0;
      if (!boom && this.ground.heightAt(p.x, p.z) >= p.y) boom = true; // sol / mer
      if (!boom && (Math.abs(p.x) > half || Math.abs(p.z) > half)) boom = true; // limites du monde
      if (!boom) { // bâtiments / arbres
        const tp = { x: p.x, y: p.y, z: p.z };
        resolveCollisions(tp, 0.25, this.colliders);
        if (Math.abs(tp.x - p.x) > 0.01 || Math.abs(tp.z - p.z) > 0.01) boom = true;
      }
      if (!boom) { // PNJ
        for (const n of this.npcs) {
          if (n.hp <= 0) continue;
          const np = n.group.position;
          if (Math.hypot(np.x - p.x, np.y + 1 - p.y, np.z - p.z) < 0.9) { boom = true; break; }
        }
      }
      if (!boom) { // véhicules
        for (const v of this.vehicles) {
          if (v.hp !== undefined && v.hp <= 0) continue;
          if (Math.hypot(v.pos.x - p.x, v.pos.y + 0.9 - p.y, v.pos.z - p.z) < (v.hitRadius || 2) + 0.3) { boom = true; break; }
        }
      }
      if (!boom && this.heli.state === 'active' && this.heli.hp > 0
        && Math.hypot(this.heli.pos.x - p.x, this.heli.pos.y - p.y, this.heli.pos.z - p.z) < CONFIG.policeHeli.targetRadius + 0.5) boom = true;
      if (boom) {
        this.explode(p.x, p.y, p.z);
        this.scene.remove(r.mesh);
        this.rockets.splice(i, 1);
      }
    }
  }

  // Explosion d'une roquette : 15 dégâts aux PNJ / véhicules / hélico de police
  // dans le rayon, alerte la police si un PNJ est touché, particules + flash
  explode(x, y, z) {
    const b = CONFIG.weapon.bazooka;
    this.sound.crash();
    let hitNpc = false;
    for (const n of this.npcs) {
      if (n.hp <= 0) continue;
      const np = n.group.position;
      if (Math.hypot(np.x - x, np.y + 1 - y, np.z - z) < b.explosionRadius) {
        n.takeDamage(b.damage, { x, y, z });
        hitNpc = true;
      }
    }
    for (const v of this.vehicles) {
      if (Math.hypot(v.pos.x - x, v.pos.y + 0.9 - y, v.pos.z - z) < b.explosionRadius + (v.hitRadius || 2)) {
        damageVehicle(v, b.damage, this); // -15 PV au véhicule
      }
    }
    if (this.heli.state === 'active' && this.heli.hp > 0
      && Math.hypot(this.heli.pos.x - x, this.heli.pos.y - y, this.heli.pos.z - z) < b.explosionRadius + CONFIG.policeHeli.targetRadius) {
      this.heli.takeDamage(b.damage);
      hitNpc = true;
    }
    if (hitNpc) { // toucher un PNJ alerte les policiers -> le joueur devient recherché
      for (const n of this.npcs) if (n.isPolice) n.alerted = true;
      this.wanted = true;
      this.wantedTimer = CONFIG.combat.wantedDuration;
    }
    // --- particules d'explosion (pool de sprites) ---
    if (!this.explosionFx) {
      const sprites = [];
      for (let i = 0; i < 30; i++) {
        const s = new THREE.Sprite(new THREE.SpriteMaterial({
          map: getSmokeTexture(), transparent: true, opacity: 0, depthWrite: false,
        }));
        s.visible = false;
        this.scene.add(s);
        sprites.push({ s, life: 0, maxLife: 1, vx: 0, vy: 0, vz: 0, size: 1, grow: 3, baseOpacity: 0.9 });
      }
      this.explosionFx = { sprites };
    }
    for (const p of this.explosionFx.sprites) {
      p.life = p.maxLife = 0.5 + Math.random() * 0.7;
      p.s.position.set(x, y, z);
      const a = Math.random() * Math.PI * 2;
      const e = (Math.random() - 0.3) * Math.PI;
      const sp = 4 + Math.random() * 7;
      p.vx = Math.cos(a) * Math.cos(e) * sp;
      p.vy = Math.sin(e) * sp + 3;
      p.vz = Math.sin(a) * Math.cos(e) * sp;
      p.size = 0.6 + Math.random() * 0.8;
      p.s.material.color.setHex(Math.random() < 0.5 ? 0xffaa22 : 0xdd3300);
      p.s.material.blending = THREE.AdditiveBlending;
      p.s.visible = true;
    }
    this.explosionLightT = 0.35;
    this.explosionPos = { x, y: y + 0.5, z };
  }

  // Particules + flash lumineux de la dernière explosion
  updateExplosionFx(delta) {
    if (this.explosionFx) {
      for (const p of this.explosionFx.sprites) {
        if (p.life <= 0) continue;
        p.life -= delta;
        if (p.life <= 0) { p.s.visible = false; p.s.material.opacity = 0; continue; }
        const t = 1 - p.life / p.maxLife;
        p.s.position.x += p.vx * delta;
        p.s.position.y += p.vy * delta;
        p.s.position.z += p.vz * delta;
        p.vy -= 6 * delta; // retombe
        const size = p.size * (1 + p.grow * t);
        p.s.scale.set(size, size, 1);
        p.s.material.opacity = p.baseOpacity * (1 - t);
      }
    }
    if (this.explosionLightT > 0) {
      this.explosionLightT -= delta;
      if (this.explosionPos) {
        this.fireLight.position.set(this.explosionPos.x, this.explosionPos.y, this.explosionPos.z);
        this.fireLight.intensity = 8 + Math.random() * 8;
      }
    }
  }

  // --- Maison achetable près du spawn ---
  // Petite maison (hors boutique) avec une icône "maison verte" devant :
  // E près de l'icône = acheter (10 000 €) -> la porte s'ouvre, on peut rentrer.
  // Un PNJ voisin immobile (E pour parler) donne un indice sur l'hélicoptère.
  setupHouse() {
    const h = CONFIG.house;
    const sp = CONFIG.player.spawn;
    const shopIdx = this.shop ? this.shop.idx : -1;
    const idx = this.buildings.smallNear(sp.x, sp.z, h.minDistance, h.maxDistance, shopIdx, h.maxArea);
    if (idx < 0) { this.house = null; console.log('[House] aucune petite maison près du spawn'); return; }
    const house = this.buildings.colliders[idx];
    const w = house.w, d = house.d;
    const cosY = Math.cos(house.yaw), sinY = Math.sin(house.yaw);
    const toWorld = (lx, lz) => ({
      x: house.cx + lx * cosY + lz * sinY,
      z: house.cz - lx * sinY + lz * cosY,
    });
    // Façade de la porte = la plus proche du spawn (comme la boutique)
    const facades = [
      { n: [0, 1], len: w, axis: 'x' },
      { n: [0, -1], len: w, axis: 'x' },
      { n: [1, 0], len: d, axis: 'z' },
      { n: [-1, 0], len: d, axis: 'z' },
    ];
    let doorFace = facades[0], bd = Infinity;
    for (const f of facades) {
      const mid = f.axis === 'x' ? toWorld(0, f.n[1] * d / 2) : toWorld(f.n[0] * w / 2, 0);
      const dist = Math.hypot(mid.x - sp.x, mid.z - sp.z);
      if (dist < bd) { bd = dist; doorFace = f; }
    }
    // Trou dans le mur (comme la boutique), mais PORTE VERROUILLÉE tant que la
    // maison n'est pas achetée : un collider "porte" bouche le trou
    const colliders = this.colliders;
    colliders.splice(colliders.indexOf(house), 1);
    const t = h.wallThickness, dw = h.doorWidth, off = h.doorOffset;
    const bOSM = this.buildings.list[idx];
    const wallTopY = this.ground.heightAt(house.cx, house.cz) + (bOSM.height || 6);
    for (const f of facades) {
      const push = (lx, lz, alongLen) => {
        const p = toWorld(lx, lz);
        colliders.push(f.axis === 'x'
          ? { cx: p.x, cz: p.z, w: alongLen, d: t, yaw: house.yaw, maxY: wallTopY }
          : { cx: p.x, cz: p.z, w: t, d: alongLen, yaw: house.yaw, maxY: wallTopY });
      };
      if (f === doorFace) {
        const segL = f.len / 2 + off - dw / 2;
        const segR = f.len / 2 - off - dw / 2;
        if (segL > 0.01) {
          const cL = (-f.len / 2 + off - dw / 2) / 2;
          if (f.axis === 'x') push(cL, f.n[1] * d / 2, segL); else push(f.n[0] * w / 2, cL, segL);
        }
        if (segR > 0.01) {
          const cR = (off + dw / 2 + f.len / 2) / 2;
          if (f.axis === 'x') push(cR, f.n[1] * d / 2, segR); else push(f.n[0] * w / 2, cR, segR);
        }
      } else if (f.axis === 'x') push(0, f.n[1] * d / 2, f.len);
      else push(f.n[0] * w / 2, 0, f.len);
    }
    // Collider "porte fermée" dans le trou (retiré à l'achat -> on peut rentrer)
    const dl = doorFace.axis === 'x' ? [off, doorFace.n[1] * d / 2] : [doorFace.n[0] * w / 2, off];
    const dpw = toWorld(dl[0], dl[1]);
    const doorLock = { cx: dpw.x, cz: dpw.z, w: dw, d: t, yaw: house.yaw, maxY: wallTopY };
    if (doorFace.axis === 'z') { doorLock.w = t; doorLock.d = dw; }
    colliders.push(doorLock);
    // Porte visuelle (fermée) dans le trou
    const door = new THREE.Mesh(
      new THREE.BoxGeometry(dw, h.doorHeight, 0.12),
      new THREE.MeshLambertMaterial({ color: h.doorColor })
    );
    door.position.set(dpw.x, this.ground.heightAt(dpw.x, dpw.z) + h.doorHeight / 2, dpw.z);
    door.rotation.y = house.yaw + (doorFace.axis === 'z' ? Math.PI / 2 : 0);
    addOutline(door, 1.06, CONFIG.props.outlineColor);
    this.scene.add(door);
    // Icône "maison verte" devant la façade (poteau + mini maison verte)
    const icon = new THREE.Group();
    const matIcon = new THREE.MeshLambertMaterial({ color: h.iconColor });
    const matPole = new THREE.MeshLambertMaterial({ color: 0x8a8a8a });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, h.iconHeight, 6), matPole);
    pole.position.y = h.iconHeight / 2;
    const iBody = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.4, 0.45), matIcon);
    iBody.position.y = h.iconHeight + 0.2;
    const iRoof = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.32, 4), matIcon);
    iRoof.position.y = h.iconHeight + 0.56;
    iRoof.rotation.y = Math.PI / 4;
    icon.add(pole, iBody, iRoof);
    const out = doorFace.axis === 'x'
      ? toWorld(dl[0], dl[1] + doorFace.n[1] * 1.6)
      : toWorld(dl[0] + doorFace.n[0] * 1.6, dl[1]);
    icon.position.set(out.x, this.ground.heightAt(out.x, out.z), out.z);
    addOutline(icon, 1.08, CONFIG.props.outlineColor);
    this.scene.add(icon);
    // Plafond beige à l'intérieur (comme la boutique)
    const ceil = new THREE.Mesh(
      new THREE.BoxGeometry(w - 0.4, 0.12, d - 0.4),
      new THREE.MeshLambertMaterial({ color: h.ceilColor })
    );
    ceil.position.set(house.cx, wallTopY - 0.06, house.cz);
    ceil.rotation.y = house.yaw;
    this.scene.add(ceil);
    // PNJ voisin immobile, à npcDistance de la maison, côté spawn
    const nd = Math.hypot(sp.x - house.cx, sp.z - house.cz) || 1;
    const nx = house.cx + (sp.x - house.cx) / nd * h.npcDistance;
    const nz = house.cz + (sp.z - house.cz) / nd * h.npcDistance;
    const neighbor = new Npc(this.scene, this.ground, this.colliders, null, 781, false);
    neighbor.group.position.set(nx, this.ground.heightAt(nx, nz), nz);
    neighbor.state = 'wait';
    neighbor.sound = this.sound;
    this.house = { idx, house, doorFace, doorLock, door, icon, neighbor, owned: false };
    console.log('[House] maison achetable à (' + house.cx.toFixed(0) + ', ' + house.cz.toFixed(0) + ') | '
      + Math.hypot(house.cx - sp.x, house.cz - sp.z).toFixed(0) + ' m du spawn | prix ' + h.price + ' €');
  }

  // Achat de la maison (E près de l'icône) : la porte s'ouvre (collider retiré)
  buyHouse() {
    const h = CONFIG.house;
    const hs = this.house;
    if (!hs) return;
    if (hs.owned) {
      this.notice = 'Maison déjà à toi ! 🏠';
      this.noticeTimer = 3;
      return;
    }
    if (this.player.money < h.price) {
      this.notice = 'Pas assez d\'€ ! Maison : ' + h.price + ' € (tu as ' + this.player.money + ' €)';
      this.noticeTimer = 4;
      return;
    }
    this.player.money -= h.price;
    hs.owned = true;
    const i = this.colliders.indexOf(hs.doorLock);
    if (i >= 0) this.colliders.splice(i, 1); // la porte s'ouvre : on peut rentrer
    attachSpatialIndex(this.colliders); // l'index spatial est reconstruit
    hs.door.rotation.y += 1.2; // la porte visuelle s'ouvre
    this.notice = 'Maison achetée ! 🏠 ' + h.price + ' € — tu peux y entrer.';
    this.noticeTimer = 5;
  }

  // --- Mission "Livraison de pastis" ---
  // Déclenchée en prenant la voiturette : amener la voiture à moins de
  // mission.deliverDistance du PNJ client (de l'autre côté de l'île) en
  // moins de mission.duration secondes.
  startMission() {
    this.mission.active = true;
    this.mission.done = true; // la mission ne se relance pas à la prochaine entrée
    this.mission.timeLeft = CONFIG.mission.duration;
    this.clientMarker.visible = true;
    this.notice = 'MISSION : livre le pastis au cylindre doré, de l\'autre côté de l\'île !';
    this.noticeTimer = 5;
  }

  updateMission(delta) {
    if (!this.mission.active) return;
    this.mission.timeLeft -= delta;
    const c = this.client.group.position;
    // Le cylindre lumineux suit le client
    this.clientMarker.position.set(
      c.x,
      this.ground.heightAt(c.x, c.z) + CONFIG.mission.markerHeight / 2,
      c.z
    );
    const d = Math.hypot(this.car.pos.x - c.x, this.car.pos.z - c.z);
    if (d < CONFIG.mission.deliverDistance) {
      this.mission.active = false;
      this.clientMarker.visible = false;
      this.player.money += CONFIG.mission.reward; // la mission rapporte 100 €
      this.notice = 'Livraison réussie ! 🍾 +' + CONFIG.mission.reward + ' €';
      this.noticeTimer = 6;
    } else if (this.mission.timeLeft <= 0) {
      this.mission.active = false;
      this.clientMarker.visible = false;
      this.notice = 'Mission échouée : temps écoulé !';
      this.noticeTimer = 6;
    }
  }

  // --- Mission hélicoptère : livraison de pastis sur une petite île ---
  // (Re)crée le PNJ client sur une petite île à 400-1000 m de l'hélicoptère
  spawnClientHeli() {
    if (this.clientHeli) this.scene.remove(this.clientHeli.group);
    const h = this.heliVehicle.pos;
    const m = CONFIG.missionHeli;
    const spot = findSmallIsland(this.ground, h.x, h.z, m.islandMinDistance, m.islandMaxDistance, m.islandMaxSize)
      || { x: h.x + m.islandMinDistance, z: h.z };
    this.clientHeli = new Npc(this.scene, this.ground, this.colliders, null, 780, false);
    this.clientHeli.group.position.set(spot.x, this.ground.heightAt(spot.x, spot.z), spot.z);
    this.clientHeli.state = 'wait'; // il attend sa livraison : immobile
    if (this.buildings && this.buildings.removeRockNear) this.buildings.removeRockNear(spot.x, spot.z, m.clearRadius); // enlève le rocher sur la zone du client
    if (this.missionHeli) this.missionHeli.done = false;
    console.log('[MissionHeli] client sur petite île à (' + spot.x.toFixed(0) + ', ' + spot.z.toFixed(0) + ') | '
      + Math.hypot(spot.x - h.x, spot.z - h.z).toFixed(0) + ' m de l\'hélico');
  }

  // Déclenchée en prenant l'hélicoptère : amener l'hélico à moins de
  // missionHeli.deliverDistance (3D) du client en moins de missionHeli.duration s
  startMissionHeli() {
    this.missionHeli.active = true;
    this.missionHeli.done = true; // une seule fois par PNJ client
    this.missionHeli.timeLeft = CONFIG.missionHeli.duration;
    this.clientMarkerHeli.visible = true;
    this.notice = 'MISSION : livre le pastis en hélico au cylindre turquoise sur la petite île ! 1 min !';
    this.noticeTimer = 5;
  }

  updateMissionHeli(delta) {
    if (!this.missionHeli.active) return;
    this.missionHeli.timeLeft -= delta;
    const c = this.clientHeli.group.position;
    // Le cylindre lumineux suit le client
    this.clientMarkerHeli.position.set(
      c.x,
      this.ground.heightAt(c.x, c.z) + CONFIG.missionHeli.markerHeight / 2,
      c.z
    );
    const p = this.heliVehicle.pos;
    const d = Math.hypot(p.x - c.x, p.y - (c.y + 1), p.z - c.z); // distance 3D hélico <-> client
    if (d < CONFIG.missionHeli.deliverDistance) {
      this.missionHeli.active = false;
      this.clientMarkerHeli.visible = false;
      this.player.money += CONFIG.missionHeli.reward; // +10 000 $
      this.notice = 'Livraison réussie ! 🍾 +' + CONFIG.missionHeli.reward + ' $';
      this.noticeTimer = 6;
    } else if (this.missionHeli.timeLeft <= 0) {
      this.missionHeli.active = false;
      this.clientMarkerHeli.visible = false;
      this.notice = 'Mission échouée : temps écoulé !';
      this.noticeTimer = 6;
    }
  }

  // --- Téléportation de test (console F12 : __game.tp(x, z) / __game.tpHeli()) ---
  tp(x, z) {
    if (this.vehicle) this.exitVehicle();
    this.player.vy = 0;
    this.player.group.position.set(x, Math.max(this.ground.heightAt(x, z), 0), z);
  }

  tpHeli() { // pop à côté de l'hélicoptère civil (test)
    const h = this.heliVehicle.pos;
    this.tp(h.x + 4, h.z);
  }

  // --- Position courante (console F12 : pos()) ---
  // Renvoie { x, y, z, yaw, vehicle } (position du véhicule si embarqué,
  // sinon celle du joueur) et l'affiche dans la console.
  pos() {
    const v = this.vehicle;
    const p = v ? v.pos : this.player.group.position;
    const yaw = v ? v.group.rotation.y : this.playerCamera.yaw;
    const out = {
      x: Math.round(p.x * 10) / 10,
      y: Math.round((p.y || 0) * 10) / 10,
      z: Math.round(p.z * 10) / 10,
      yaw: Math.round(yaw * 100) / 100,
      vehicle: v ? (v === this.heliVehicle ? 'l\'hélicoptère' : this.vehicleLabel(v) || v.type || 'véhicule') : null,
    };
    console.log('[pos]', JSON.stringify(out), '-> tp :', `__game.tp(${out.x}, ${out.z})`);
    return out;
  }

  // --- Cycle jour/nuit : 12 min de soleil puis 12 min de lune ---
  updateDayNight(delta) {
    const d = CONFIG.dayNight;
    const cycle = (d.dayMinutes + d.nightMinutes) * 60; // 24 min
    this.timeOfDay = (this.timeOfDay + delta / cycle) % 1;
    // Le jour va de dayStartHour (8h, lever à l'Est) à +12h (20h, coucher à l'Ouest)
    const dayStart = CONFIG.dayNight.dayStartHour / 24;
    const a = ((((this.timeOfDay - dayStart) % 1) + 1) % 1) * Math.PI * 2; // 0 au lever, π au coucher
    const sunH = Math.sin(a); // > 0 le jour (8h..20h), < 0 la nuit
    // facteur jour 0..1, PROGRESSIF au lever/coucher (smoothstep)
    const tf = Math.max(0, Math.min(1, (sunH + 0.2) / 0.5));
    const dayF = tf * tf * (3 - 2 * tf);
    this.isNight = sunH < 0;

    // Ciel + brouillard
    const sky = new THREE.Color(d.skyNight).lerp(new THREE.Color(d.skyDay), dayF);
    this.scene.background = sky;
    this.scene.fog.color.copy(sky);
    // Mer
    this.sea.mesh.material.color.set(d.seaNight).lerp(new THREE.Color(CONFIG.sea.color), dayF);
    // Soleil VISIBLE le jour : parcours Est (+X) -> Ouest (-X) via le sud (+Z).
    // Arc tel que : 8h = horizon Est, 12h = zénith, 20h = horizon Ouest.
    const R = 800;
    const p = CONFIG.dayNight.sunArcPower;
    const u = Math.max(0, Math.min(1, a / Math.PI)); // 0 au lever, 1 au coucher
    const thDay = Math.PI * Math.pow(u, p);
    this.sunMesh.position.set(Math.cos(thDay) * R, Math.sin(thDay) * R, 0.35 * R);
    this.sunMesh.visible = sunH > -0.05;
    // Lune VISIBLE la nuit : même parcours Est -> Ouest (nuit de 20h à 8h)
    const v = Math.max(0, Math.min(1, (a - Math.PI) / Math.PI));
    const thNight = Math.PI * Math.pow(v, p);
    this.moonMesh.position.set(Math.cos(thNight) * R, Math.sin(thNight) * R, 0.35 * R);
    // Même marge négative que le soleil (sunH > -0.05) : sinon, au lever/coucher,
    // la lune (position clampée à l'horizon pendant la journée, y=0) reste
    // visible un moment -> demi-disque blanc sur l'horizon.
    this.moonMesh.visible = sunH < -0.05;
    // Étoiles la nuit (opacité progressive)
    const starO = Math.max(0, Math.min(1, -sunH / 0.25));
    this.stars.material.opacity = starO;
    this.stars.visible = starO > 0.02;

    // Lumière directionnelle : suit le soleil le jour, la lune la nuit (progressif)
    if (sunH >= 0) {
      this.sun.position.copy(this.sunMesh.position).multiplyScalar(0.2);
      this.sun.color.set(d.sunDay);
      this.sun.intensity = d.sunDayIntensity * (0.15 + 0.85 * dayF);
    } else {
      this.sun.position.copy(this.moonMesh.position).multiplyScalar(0.2);
      this.sun.color.set(d.sunNight);
      this.sun.intensity = d.sunNightIntensity * (1 - dayF);
    }
    this.ambient.intensity = d.ambientNight + (d.ambientDay - d.ambientNight) * dayF;
    // Phares des voitures allumés la nuit + 1 fenêtre sur 5 allumée dans les bâtiments
    if (this.car.setHeadlights) this.car.setHeadlights(this.isNight);
    for (const tc of this.traffic) if (tc.setHeadlights) tc.setHeadlights(this.isNight);
    if (this.heli.setSearchlight) this.heli.setSearchlight(this.isNight && this.heli.state === 'active');
    this.buildings.setWindowsLit(this.isNight);
  }

  // --- Mises à jour ---

  update(delta) {
    this.updateDayNight(delta);
    this.updateClouds(delta); // cycle de vie des nuages
    for (const h of this.horses) h.update(delta); // chevaux dans le champ
    for (const b of this.birds) b.update(delta, this.player.group.position); // goélands, pigeons, cormorans
    for (const p of this.pets) p.update(delta, this.player.group.position); // chats et chiens
    this.dolphins.update(delta); // banc de dauphins au large du port
    this.sea.update(delta);
    const onTennis = !this.vehicle && this.tennis.contains(this.player.group.position.x, this.player.group.position.z);
    // Dans la chapelle Sainte-Cécile : mains nues, PV restaurés, personne ne tire sur le joueur
    const inChapel = !this.vehicle && this.playerInChapel();
    this.inChapel = inChapel;
    this.player.inChapel = inChapel; // lu par Npc (policiers) et PoliceHelicopter
    this.player.vehicle = this.vehicle || null; // lu par Npc/PoliceHelicopter : à bord, c'est le véhicule qui encaisse les balles
    if (inChapel && !this.wasInChapel && this.player.alive) {
      this.player.hp = CONFIG.combat.playerHp; // la chapelle remet les PV au max
      this.notice = 'La chapelle Sainte-Cécile vous apaise : PV restaurés.';
      this.noticeTimer = 3;
    }
    this.wasInChapel = inChapel;
    // Entrée dans l'eau profonde : indice "Espace = plonger"
    if (this.player.swimming && !this.wasSwimming && this.player.alive) {
      this.notice = '💧 Nage : maintiens ESPACE pour plonger (tête sous l\'eau)';
      this.noticeTimer = 4;
    }
    this.wasSwimming = this.player.swimming;
    this.updateTennisBalls(delta); // mini-jeu tennis : balles en vol
    this.updateTennisNpc(delta); // PNJ tennis : oscille latéralement (±1 m, lent)
    this.updateRacketSwing(delta); // coup de raquette du joueur (view model)
    this.updateNpcRacketSwing(delta); // coup de raquette du PNJ tennis
    this.updateTennisPair(delta); // les 2 joueurs du court isolé s'échangent la balle
    if (this.vehicle) {
      this.player.group.position.set(this.vehicle.pos.x, this.vehicle.pos.y, this.vehicle.pos.z);
      // Sur le jetski on voit le joueur assis sur la selle ; dans le petit train
      // assis dans le 1er wagon ; ailleurs il reste caché (FPS)
      const onJetski = this.vehicle.type === 'jetski';
      const onTrain = this.vehicle.type === 'train';
      this.player.group.visible = onJetski || onTrain;
      if (onTrain) {
        const seat = this.vehicle.seatPos();
        this.player.group.position.set(seat.x, seat.y, seat.z);
        this.player.group.rotation.order = 'YXZ';
        this.player.group.rotation.set(0, this.vehicle.group.rotation.y, 0);
        this.player.group.scale.y = 0.72;      // posture assise
        setJetskiPose(this.player.humanoid, false); // bras relâchés
      } else if (onJetski) {
        const vyaw = this.vehicle.group.rotation.y;
        this.player.group.position.x += Math.sin(vyaw) * -0.25; // assis derrière le guidon
        this.player.group.position.z += Math.cos(vyaw) * -0.25;
        this.player.group.position.y += 0.74;                  // hauteur de la selle
        this.player.group.rotation.order = 'YXZ';
        this.player.group.rotation.set(this.vehicle.group.rotation.x, vyaw, 0); // suit le cabrage
        this.player.group.scale.y = 0.72;                      // posture assise
        setJetskiPose(this.player.humanoid, true);             // bras tendus sur le guidon
      } else {
        this.player.group.scale.y = 1;
        this.player.group.rotation.x = 0;
        setJetskiPose(this.player.humanoid, false);
      }
    }
    for (const npc of this.npcs) npc.update(delta, this.player);
    this.resolveNpcCollisions(); // les PNJ se repoussent entre eux (grille spatiale)
    this.client.update(delta, this.player);
    if (this.shop) this.shop.keeper.update(delta, this.player);
    // Recherche limitée dans le temps : au bout de wantedDuration, la police abandonne
    if (this.wanted) {
      this.wantedTimer -= delta;
      if (this.wantedTimer <= 0) {
        this.wanted = false;
        this.heli.despawn();
        for (const n of this.npcs) if (n.isPolice) n.alerted = false; // les policiers à pied arrêtent aussi de tirer
        this.notice = 'La police a levé les recherches.';
        this.noticeTimer = 4;
      }
    }
    this.heli.update(delta, this.player, this.wanted);
    // Son continu : rotor d'hélicoptère (même son que la police). Piloté par le
    // joueur = plein volume ; hélicoptère de police actif = volume selon la distance.
    let heliVol = 0;
    if (this.vehicle === this.heliVehicle && this.player.alive) {
      heliVol = 1; // on est à bord de l'hélicoptère civil
    } else if (this.heli.state === 'active' && this.player.alive) {
      const hd = Math.hypot(
        this.heli.pos.x - this.player.group.position.x,
        this.heli.pos.z - this.player.group.position.z
      );
      heliVol = Math.max(0, 1 - hd / 220);
    }
    if (heliVol > 0) {
      this.sound.heliOn();
      this.sound.setHeli(heliVol);
    } else {
      this.sound.heliOff();
    }
    if (this.mode === 'debug') {
      this.debugCamera.update(delta);
    } else {
      // Mini-jeu pêche (actif seulement à bord du bateau à moteur)
      this.fishing.update(delta);
      // Tir du joueur (clic souris ou F) avec cooldown ; toucher un PNJ
      // alerte les policiers
      this.fireCooldown -= delta;
      if (this.player.alive && !this.vehicle && !this.inChapel && (Input.mouseDown || Input.isDown('KeyF')) && this.fireCooldown <= 0) {
        if (onTennis) { // sur un court : la raquette envoie une balle de tennis
          this.fireCooldown = 0.5;
          this.launchTennisBall();
        } else if (this.weapon === 'fist') { // frappe à main nue, portée 1 m
          this.fireCooldown = CONFIG.weapon.fist.cooldown;
          const target = this.player.punch(this.npcs, this.camera, this.heli);
          if (target && !target.isHelicopter) {
            for (const n of this.npcs) if (n.isPolice) n.alerted = true;
            this.wanted = true;
            this.wantedTimer = CONFIG.combat.wantedDuration;
          }
        } else if (this.weapon === 'bazooka') { // lance-roquette : 15 dégâts à l'explosion
          if (this.bazooka.tryShoot()) { // consomme une roquette
            this.sound.shoot(0.8);
            this.fireCooldown = CONFIG.weapon.bazooka.cooldown;
            this.fireRocket();
          } else {
            this.fireCooldown = 0.3;
            this.notice = 'Plus de roquettes ! (T près du vendeur, ' + CONFIG.shop.rocketPrice + ' €) 🚀';
            this.noticeTimer = 2;
          }
        } else if (this.revolver.tryShoot()) { // consomme une balle (6 max), rechargement auto si vide
          this.sound.shoot(); // coup de feu du joueur
          this.fireCooldown = CONFIG.weapon.revolver.cooldown;
          const target = this.player.shoot(this.npcs, this.camera, this.heli, this.vehicles,
            (v) => damageVehicle(v, 1, this)); // chaque balle = -1 PV au véhicule touché
          if (target && !target.isHelicopter) {
            // Toucher un PNJ alerte les policiers ET rend le joueur recherché
            // -> l'hélicoptère de police intervient
            for (const n of this.npcs) if (n.isPolice) n.alerted = true;
            this.wanted = true;
            this.wantedTimer = CONFIG.combat.wantedDuration; // la recherche dure 2 min max
          }
        }
      }
      this.revolver.group.visible = !this.vehicle && !onTennis && !this.inChapel && this.weapon === 'revolver';
      this.bazooka.group.visible = !this.vehicle && !onTennis && !this.inChapel && this.weapon === 'bazooka';
      this.racket.visible = !this.vehicle && onTennis; // raquette à la place du revolver sur les courts
      this.revolver.update(delta);
      this.bazooka.update(delta);

      // Ramassage des pickups (munitions / pastis) au contact
      const msg = this.pickups.update(delta, this.player.group.position, this.player, this.revolver);
      if (msg) {
        this.notice = msg;
        this.noticeTimer = 2.5;
      }
      if (this.noticeTimer > 0) this.noticeTimer -= delta;
      // R au KO : repartir du début (monde remis à zéro)
      if (!this.player.alive && Input.isDown('KeyR')) this.restart();

      // E : tap court = interagir / sortir du véhicule ; E maintenu = sélecteur d'armes
      const eDown = Input.isDown('KeyE');
      if (eDown && !this.eHeld) {
        this.eHoldTime = 0;
        if (this.weaponUiOpen) this.moveWeaponSel(1); // tap E pendant le sélecteur = arme suivante (tactile)
      }
      if (eDown) {
        this.eHoldTime += delta;
        if (!this.weaponUiOpen && this.player.alive && !this.vehicle && this.eHoldTime > 0.3) this.openWeaponUi();
      }
      if (!eDown && this.eHeld) { // front descendant de E
        if (this.weaponUiOpen) {
          if (this.eHoldTime >= 0.3) this.closeWeaponUi(true); // appui long relâché : on valide l'arme choisie
          else this.weaponUiTimer = 1.5; // tap court pendant le sélecteur : on continue de cycler
        } else if (!this.vehicle) {
          this.interact();
        } else {
          this.exitVehicle();
        }
      }
      this.eHeld = eDown;

      // B / T près du vendeur de la boutique : acheter le bazooka / une roquette
      const bDown = Input.isDown('KeyB');
      if (bDown && !this.bHeld && this.player.alive && !this.vehicle && this.nearShopKeeper()) this.buyBazooka();
      this.bHeld = bDown;
      const tDown = Input.isDown('KeyT');
      if (tDown && !this.tHeld && this.player.alive && !this.vehicle && this.nearShopKeeper()) this.buyRocket();
      this.tHeld = tDown;

      // Fiche vendeur : s'ouvre toute seule près du vendeur en tactile, se ferme en s'éloignant
      if (this.touch && this.touch.active && this.player.alive && !this.vehicle) {
        if (this.nearShopKeeper()) { if (!this.shopUiOpen) this.openShopUi(); }
        else if (this.shopUiOpen) this.closeShopUi();
      }

      // Molette souris + croix directionnelle (manette) : défilent les armes
      const wheel = Input.wheel;
      if (wheel !== 0 && this.player.alive && !this.vehicle) {
        if (!this.weaponUiOpen) this.openWeaponUi();
        this.moveWeaponSel(wheel > 0 ? 1 : -1);
      }
      for (const [pcode, pdir] of [['DPadLeft', -1], ['DPadUp', -1], ['DPadRight', 1], ['DPadDown', 1]]) {
        const pdown = Input.isDown(pcode);
        if (pdown && !this['pad' + pcode] && this.player.alive && !this.vehicle) {
          if (!this.weaponUiOpen) this.openWeaponUi();
          this.moveWeaponSel(pdir);
        }
        this['pad' + pcode] = pdown;
      }
      if (this.weaponUiOpen) {
        this.weaponUiTimer -= delta;
        if (this.weaponUiTimer <= 0 && !eDown) this.closeWeaponUi(true); // l'UI se referme toute seule
      }


      // Voiture conduite par le joueur (voiturette OU voiture de trafic piratée)
      const drivenCar = this.vehicle && (this.vehicle === this.car || this.vehicle.isTrafficCar)
        ? this.vehicle : null;
      if (this.vehicle) {
        this.vehicle.update(delta, this.player.alive); // joueur KO = on ne conduit plus
        // Véhicule en feu (0 PV) avec le joueur à bord : il brûle
        // (les balles, elles, continuent de toucher le véhicule, pas le joueur)
        if (this.vehicle.dead && this.player.alive) {
          this.burnAcc += CONFIG.vehicle.burnDps * delta;
          const burn = Math.floor(this.burnAcc);
          if (burn > 0) {
            this.burnAcc -= burn;
            this.player.takeDamage(burn);
          }
        }
        // En voiture : collisions avec les PNJ (-1 PV, cooldown, on les écarte)
        if (drivenCar) {
          for (const npc of this.npcs) {
            if (npc.hp <= 0) continue;
            const d = Math.hypot(
              npc.group.position.x - drivenCar.pos.x,
              npc.group.position.z - drivenCar.pos.z
            );
            if (d < drivenCar.radius + CONFIG.npc.radius) {
              if (npc.carHitCooldown <= 0) {
                npc.takeDamage(CONFIG.combat.damagePerShot, drivenCar.pos);
                npc.carHitCooldown = CONFIG.vehicle.npcHitCooldown;
                damageVehicle(drivenCar, 1, this); // la voiture encaisse aussi (-1 PV)
              }
              // Poussée via l'offset du PNJ (lisse) ; la voiture conduite, elle,
              // est poussée directement (sa position persiste, c'est le joueur qui conduit)
              resolveCircleVsCircle(drivenCar.pos, drivenCar.radius, npc.group.position, CONFIG.npc.radius);
              {
                const nx = npc.group.position.x - drivenCar.pos.x, nz = npc.group.position.z - drivenCar.pos.z;
                const nd = Math.hypot(nx, nz);
                const minD = drivenCar.radius + CONFIG.npc.radius;
                if (nd < minD && nd > 1e-4) {
                  npc.addPush(nx * ((minD - nd) / nd), nz * ((minD - nd) / nd));
                }
              }
            }
          }
        }
      } else if (this.player.alive) {
        this.player.update(delta, this.playerCamera.yaw);
        // Le joueur pousse le vendeur de la boutique (et inversement)
        if (this.shop) {
          resolveCircleVsCircle(
            this.player.group.position,
            CONFIG.player.radius,
            this.shop.keeper.group.position,
            CONFIG.npc.radius
          );
        }
        // Le joueur ne traverse aucun véhicule
        for (const v of this.vehicles) {
          resolveCircleVsCircle(
            this.player.group.position,
            CONFIG.player.radius,
            v.pos,
            v.radius || CONFIG.vehicle.radius
          );
        }
      }
      // Hélicoptère en chute libre : il tombe au sol tout seul (même avec le
      // joueur à bord : l'hélico est à 0 PV, le joueur brûle dedans)
      if (this.heliVehicle.falling && (!this.vehicle || this.vehicle === this.heliVehicle)) this.heliVehicle.updateFall(delta);
      // Voitures en circulation : le joueur, les PNJ, la voiturette garée et
      // les autres voitures les font dévier (elles cèdent) ; bloquées par
      // bâtiments/arbres. La voiture piratée par le joueur est exclue (c'est
      // this.vehicle, pilotée plus haut).
      for (let i = 0; i < this.traffic.length; i++) {
        const tc = this.traffic[i];
        if (tc === this.vehicle) continue;
        if (this.player.alive && !this.vehicle) {
          resolveCircleVsCircle(tc.pos, tc.radius, this.player.group.position, CONFIG.player.radius);
        }
        for (const npc of this.npcs) {
          if (npc.hp <= 0) continue;
          const d = Math.hypot(npc.group.position.x - tc.pos.x, npc.group.position.z - tc.pos.z);
          if (d < tc.radius + CONFIG.npc.radius) {
            // Collision voiture de trafic <-> PNJ : le PNJ perd 1 PV (cooldown)
            if (npc.carHitCooldown <= 0) {
              npc.takeDamage(CONFIG.combat.damagePerShot, tc.pos);
              npc.carHitCooldown = CONFIG.vehicle.npcHitCooldown;
              damageVehicle(tc, 1, this); // la voiture de trafic encaisse aussi (-1 PV)
            }
            // Le PNJ est poussé hors de la voiture via son offset offX/offZ
            // (lisse, puis decay) : pas de saut de position. La voiture de
            // trafic n'est pas poussée : sa position est recalculée depuis sa
            // route (s) à chaque frame, pousser tc.pos serait annulé.
            {
              const nx = npc.group.position.x - tc.pos.x, nz = npc.group.position.z - tc.pos.z;
              const nd = Math.hypot(nx, nz);
              const minD = tc.radius + CONFIG.npc.radius;
              if (nd < minD && nd > 1e-4) {
                npc.addPush(nx * ((minD - nd) / nd), nz * ((minD - nd) / nd));
              }
            }
          }
        }
        if (!this.vehicle
          && Math.hypot(tc.pos.x - this.car.pos.x, tc.pos.z - this.car.pos.z) < tc.radius + CONFIG.vehicle.radius) {
          resolveCircleVsCircle(tc.pos, tc.radius, this.car.pos, CONFIG.vehicle.radius);
          // --- Collision voiture de trafic <-> voiturette garée : -1 PV chacune ---
          if (tc.hitCooldown <= 0 && this.car.hitCooldown <= 0) {
            damageVehicle(tc, 1, this);
            damageVehicle(this.car, 1, this);
            tc.hitCooldown = this.car.hitCooldown = CONFIG.vehicle.collisionHitCooldown;
          }
        }
        // --- Collisions voiture de trafic <-> voiture de trafic ---
        for (let j = i + 1; j < this.traffic.length; j++) {
          const o = this.traffic[j];
          if (o === this.vehicle) continue;
          if (Math.hypot(tc.pos.x - o.pos.x, tc.pos.z - o.pos.z) < tc.radius + o.radius) {
            resolveCircleVsCircle(tc.pos, tc.radius, o.pos, o.radius);
            resolveCircleVsCircle(o.pos, o.radius, tc.pos, tc.radius);
            if (tc.hitCooldown <= 0 && o.hitCooldown <= 0) { // -1 PV chacune
              damageVehicle(tc, 1, this);
              damageVehicle(o, 1, this);
              tc.hitCooldown = o.hitCooldown = CONFIG.vehicle.collisionHitCooldown;
            }
          }
        }
        // --- Collision voiture de trafic <-> voiture conduite par le joueur ---
        if (drivenCar && Math.hypot(tc.pos.x - drivenCar.pos.x, tc.pos.z - drivenCar.pos.z) < tc.radius + drivenCar.radius) {
          resolveCircleVsCircle(tc.pos, tc.radius, drivenCar.pos, drivenCar.radius);
          resolveCircleVsCircle(drivenCar.pos, drivenCar.radius, tc.pos, tc.radius);
          if (tc.hitCooldown <= 0 && drivenCar.hitCooldown <= 0) { // -1 PV chacune
            damageVehicle(tc, 1, this);
            damageVehicle(drivenCar, 1, this);
            tc.hitCooldown = drivenCar.hitCooldown = CONFIG.vehicle.collisionHitCooldown;
          }
        }
      }
      // Son continu : moteur de la voiture quand on conduit (pitch = vitesse)
      // (désactivé par défaut : sound.engine = false)
      if (CONFIG.sound.engine && drivenCar && this.player.alive && !this.car.broken) {
        this.sound.engineOn();
        this.sound.setEngine(Math.abs(drivenCar.speed) / CONFIG.vehicle.maxSpeed);
      } else {
        this.sound.engineOff();
      }

      // Son continu : moteur de jet ski / bateau à moteur (même enregistrement CC0)
      if (this.vehicle && (this.vehicle.type === 'jetski' || this.vehicle.type === 'moteur') && this.player.alive) {
        this.sound.jetskiOn();
        const rpm = Math.abs(this.vehicle.speed) / CONFIG.boat.maxSpeed[this.vehicle.type];
        this.sound.setJetski(rpm, this.vehicle.type === 'moteur'); // bateau à moteur = régime plus grave
      } else {
        this.sound.jetskiOff();
      }

      // Mission "Livraison de pastis" : timer + succès si la voiture est assez proche du client
      this.updateMission(delta);
      this.updateMissionHeli(delta);
      this.mission1.update(delta); // mission 1 : filer le docker (bar du port)
      this.playerCamera.update(delta);
    }
    // Les voitures de circulation avancent dans TOUS les modes (même debug F8)
    for (const tc of this.traffic) if (tc !== this.vehicle) tc.update(delta); // la pilotée est mise à jour via this.vehicle
    // Fumée blanche (<10 PV) / noire (<5 PV) / feu (0 PV) de tous les véhicules
    this.fireLight.intensity = 0;
    for (const v of this.vehicles) updateVehicleFx(v, delta, this.fireLight);
    this.updateRockets(delta);      // roquettes en vol (même si le joueur est KO)
    this.updateExplosionFx(delta);  // particules + flash de la dernière explosion
    this.updateHud();
  }

  // Boussole en bas à droite : cap de la caméra active (0° = Nord, 90° = Est).
  // Repère monde : x = est, z = -nord ; yaw caméra 0 regarde -Z = Nord.
  // Mini-carte bas gauche : l'île vue du dessus (texture peinture du terrain, nord en haut)
  // + flèche du joueur à sa position, orientée selon la caméra.
  updateMinimap() {
    if (!this.minimapCtx || !this.terrain.paintCanvas) return;
    if (++this.minimapTick % 6 !== 0) return; // ~10 fois par seconde
    const ctx = this.minimapCtx;
    const S = this.minimap.width;
    const size = this.terrain.size;
    ctx.clearRect(0, 0, S, S);
    // ligne 0 du canvas de peinture = nord (z=-size/2) : on dessine tel quel, nord en haut
    ctx.drawImage(this.terrain.paintCanvas, 0, 0, S, S);
    // masque EAU en bleu (la peinture du sol colore le fond marin en sable) : mis en cache une fois
    if (!this.minimapWater) {
      const wc = document.createElement('canvas');
      wc.width = wc.height = S;
      const wctx = wc.getContext('2d');
      const img = wctx.createImageData(S, S);
      const sea = new THREE.Color(CONFIG.sea.color);
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        const wx = (x / S) * size - size / 2;
        const wz = (y / S) * size - size / 2; // mini-carte : nord (-z) en haut
        if (this.terrain.heightAt(wx, wz) < 0) {
          const k = (y * S + x) * 4;
          img.data[k] = sea.r * 255; img.data[k + 1] = sea.g * 255; img.data[k + 2] = sea.b * 255; img.data[k + 3] = 235;
        }
      }
      wctx.putImageData(img, 0, 0);
      this.minimapWater = wc;
    }
    ctx.drawImage(this.minimapWater, 0, 0);
    const p = this.player.group.position;
    const px = ((p.x + size / 2) / size) * S;
    const py = ((p.z + size / 2) / size) * S; // nord (-z) en haut
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    const ang = Math.atan2(dir.x, -dir.z); // 0 = nord (haut), croissant vers l'est (droite)
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(ang);
    ctx.fillStyle = '#ff4a2a';
    ctx.strokeStyle = '#101018';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -7); ctx.lineTo(5, 6); ctx.lineTo(0, 3); ctx.lineTo(-5, 6); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  updateCompass() {
    if (!this.compassNeedle) return;
    const yaw = this.mode === 'debug' ? this.debugCamera.yaw : this.playerCamera.yaw;
    const cap = (((-yaw) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2); // 0..2π, 0 = Nord
    const deg = (cap * 180) / Math.PI;
    this.compassNeedle.style.transform = 'rotate(' + deg.toFixed(1) + 'deg)';
    if (this.compassCap) {
      const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
      this.compassCap.textContent = dirs[Math.round(deg / 45) % 8] + ' ' + Math.round(deg) + '°';
    }
  }

  // HUD : points de vie du joueur + infos (en haut à gauche)
  // Le joueur est DANS sa maison achetée -> les crédits de fin s'affichent
  playerInOwnedHouse() {
    const hs = this.house;
    if (!hs || !hs.owned) return false;
    const h = hs.house;
    const dx = this.player.group.position.x - h.cx;
    const dz = this.player.group.position.z - h.cz;
    const cosY = Math.cos(h.yaw), sinY = Math.sin(h.yaw);
    const lx = dx * cosY - dz * sinY; // position dans le repère local de la maison
    const lz = dx * sinY + dz * cosY;
    // marge de 0,8 m : couvre le seuil de la porte et l'épaisseur des murs
    return Math.abs(lx) < h.w / 2 + 0.8 && Math.abs(lz) < h.d / 2 + 0.8; // marge 0,8 m (seuil de porte, épaisseur des murs)
  }

  // Interaction E (tap court) : mission 1 (Fernand), boutique, maison achetable, véhicule le plus proche
  interact() {
    if (this.vehicle) return;
    // Mission 1 : E près de Fernand = lui parler (lance / relance la filature)
    if (this.mission1 && this.mission1.tryTalk()) return;
    // Priorité à la boutique : E près du vendeur = acheter le gilet
    const kp = this.shop ? this.shop.keeper.group.position : null;
    const pd = kp ? Math.hypot(this.player.group.position.x - kp.x, this.player.group.position.z - kp.z) : Infinity;
    if (pd < CONFIG.shop.interactDistance) {
      // En tactile, E près du vendeur ouvre la fiche d'achat (gilet/bazooka/roquette)
      if (this.touch && this.touch.active) { this.openShopUi(); return; }
      this.buyArmor();
      return;
    }
    // Maison achetable : E près de l'icône = acheter ; près du voisin = parler
    if (this.house) {
      const ip = this.house.icon.position;
      const idd = Math.hypot(this.player.group.position.x - ip.x, this.player.group.position.z - ip.z);
      const np = this.house.neighbor.group.position;
      const ndd = Math.hypot(this.player.group.position.x - np.x, this.player.group.position.z - np.z);
      if (idd < CONFIG.house.interactDistance) { this.buyHouse(); return; }
      if (ndd < CONFIG.house.interactDistance) {
        this.notice = CONFIG.house.neighborText;
        this.noticeTimer = 6;
        return;
      }
    }
    // Véhicule le plus proche, s'il est assez proche
    let best = null, bd = Infinity;
    for (const v of this.vehicles) {
      const d = Math.hypot(this.player.group.position.x - v.pos.x, this.player.group.position.z - v.pos.z);
      if (d < bd) { bd = d; best = v; }
    }
    if (best && bd < this.vehicleInteractDistance(best)) this.enterVehicle(best);
  }

  // --- Sélecteur d'armes (E maintenu + molette / D-pad / tap E tactile) ---
  weaponSlots() { return CONFIG.weapon.slots.filter((w) => w !== 'bazooka' || this.player.hasBazooka); }

  // Passe à l'arme suivante dans le sélecteur (bouton 🔫 tactile, tap)
  cycleWeapon() {
    const slots = this.weaponSlots();
    const i = slots.indexOf(this.weapon);
    this.weapon = slots[(i + 1) % slots.length];
    this.notice = 'Arme : ' + this.weaponLabel(this.weapon);
    this.noticeTimer = 1.5;
  }
  weaponLabel(w) {
    return {
      fist: '✊ Mains nues',
      revolver: '🔫 Revolver',
      bazooka: '🚀 Bazooka (' + this.bazooka.rockets + ' roquettes)',
    }[w] || w;
  }
  openWeaponUi() {
    this.weaponUiOpen = true;
    this.weaponUiSel = Math.max(0, this.weaponSlots().indexOf(this.weapon));
    this.weaponUiTimer = 1.5;
    this.renderWeaponUi();
  }
  moveWeaponSel(dir) {
    const n = this.weaponSlots().length;
    this.weaponUiSel = (this.weaponUiSel + dir + n) % n;
    this.weaponUiTimer = 1.5;
    this.renderWeaponUi();
  }
  closeWeaponUi(equip) {
    if (equip) this.weapon = this.weaponSlots()[this.weaponUiSel] || 'revolver';
    this.weaponUiOpen = false;
    this.weaponUiTimer = 0;
    this.renderWeaponUi();
  }
  renderWeaponUi() {
    if (!this.weaponUiEl) this.weaponUiEl = document.getElementById('weapon-ui');
    const el = this.weaponUiEl;
    if (!el) return;
    if (!this.weaponUiOpen) { el.classList.remove('open'); return; }
    el.classList.add('open');
    el.innerHTML = this.weaponSlots().map((w, i) =>
      '<span class="wslot' + (i === this.weaponUiSel ? ' sel' : '') + '">' + this.weaponLabel(w) + '</span>').join('');
    // Cases tapables (tactile) / cliquables (souris) : tap = équiper directement
    el.querySelectorAll('.wslot').forEach((span, i) => {
      const pick = (e) => { e.preventDefault(); this.weaponUiSel = i; this.closeWeaponUi(true); };
      span.addEventListener('touchstart', pick, { passive: false });
      span.addEventListener('click', pick);
    });
  }

  // Joueur dans le rectangle de la chapelle (repère local, marge 0,8 m comme la maison)
  playerInChapel() {
    const c = CONFIG.chapel;
    const dx = this.player.group.position.x - c.x;
    const dz = this.player.group.position.z - c.z;
    const cosY = Math.cos(c.yaw), sinY = Math.sin(c.yaw);
    const lx = dx * cosY - dz * sinY;
    const lz = dx * sinY + dz * cosY;
    return Math.abs(lx) < c.w / 2 + 0.8 && Math.abs(lz) < c.d / 2 + 0.8;
  }

  updateHud() {
    this.updateCompass(); // la boussole tourne même si le texte HUD ne change pas
    this.updateMinimap(); // mini-carte bas gauche
    let txt;
    if (this.touch && this.touch.setRespawnVisible) this.touch.setRespawnVisible(!this.player.alive);
    if (this.gameOverEl) this.gameOverEl.style.display = this.player.alive ? 'none' : 'flex'; // overlay GAME OVER
    // Partie de l'écran sous l'eau : bande bleue floutée ancrée en bas, dont la
    // hauteur = fraction de l'écran sous la ligne d'eau. La ligne d'eau (horizon)
    // dépend du pitch ; la profondeur de la caméra fait monter la bande jusqu'à
    // couvrir tout l'écran quand la tête est bien sous la surface.
    if (this.underwaterEl) {
      const cp = this.camera.position;
      const surface = this.sea ? this.sea.surfaceYAt(cp.x, cp.z) : 0; // surface ondulée
      const pitch = this.camera.rotation.x;
      const tanHalfFov = Math.tan((this.camera.fov * Math.PI / 180) / 2);
      const horizon = -Math.tan(pitch) / tanHalfFov; // NDC y de la ligne d'eau (+1 = haut)
      const f = Math.max(0, Math.min(1, (horizon + 1) / 2 + (surface - cp.y) * 0.8));
      if (f <= 0.001) this.underwaterEl.classList.remove('on');
      else {
        this.underwaterEl.classList.add('on');
        this.underwaterEl.style.height = (f * 100).toFixed(1) + '%';
      }
    }
    if (!this.player.alive) {
      txt = this.touch && this.touch.active
        ? 'KO ! Touche le bouton R pour réapparaître'
        : 'KO ! Appuie sur R pour réapparaître';
    } else {
      const ammoTxt = this.weapon === 'fist'
        ? '✊ Mains nues'
        : this.weapon === 'bazooka'
          ? '🚀 Bazooka : ' + this.bazooka.rockets + '/' + CONFIG.weapon.bazooka.maxRockets + ' roquettes'
            + (this.bazooka.rockets === 0 ? ' VIDE !' : '')
          : (this.revolver.isReloading
          ? 'RECHARGEMENT…'
          : 'Revolver : ' + this.revolver.ammo + '/' + this.revolver.maxAmmo
            + ' | stock ' + this.revolver.reserve + '/' + this.revolver.maxReserve
            + (this.revolver.ammo === 0 && this.revolver.reserve === 0 ? ' VIDE !' : ''));
      txt = 'PV : ' + this.player.hp + '/' + CONFIG.combat.playerHp
        + (this.player.armor > 0 ? ' 🛡' + this.player.armor : '')
        + '   |   💰 ' + this.player.money + ' €   |   ' + ammoTxt + '   |   clic ou F = tirer';
      if (this.wanted) txt += '   |   ⚠ RECHERCHÉ ' + Math.ceil(this.wantedTimer) + ' s';
      if (this.heli.state === 'active') txt += '   |   hélico ' + this.heli.hp + '/' + this.heli.maxHp + ' PV';
      if (this.mission.active) txt += '   |   🍾 MISSION pastis : ' + Math.ceil(this.mission.timeLeft) + ' s';
      if (this.missionHeli && this.missionHeli.active) txt += '   |   🚁 MISSION pastis (île) : ' + Math.ceil(this.missionHeli.timeLeft) + ' s';
      if (this.vehicle) {
        const pan = this.vehicle === this.car && this.car.broken
          ? "   |   PANNE ! (trop longtemps dans l'eau)"
          : '';
        txt += '   |   ZQSD = conduire ' + this.vehicleLabel(this.vehicle) + ', E = sortir' + pan;
      } else {
        // Véhicule le plus proche, s'il est assez près
        let best = null;
        let bd = Infinity;
        for (const v of this.vehicles) {
          const d = Math.hypot(
            this.player.group.position.x - v.pos.x,
            this.player.group.position.z - v.pos.z
          );
          if (d < bd) { bd = d; best = v; }
        }
        if (best && bd < this.vehicleInteractDistance(best)) {
          txt += '   |   E : prendre ' + this.vehicleLabel(best);
        }
        if (this.shop) {
          const kp = this.shop.keeper.group.position;
          const pd = Math.hypot(this.player.group.position.x - kp.x, this.player.group.position.z - kp.z);
          if (pd < CONFIG.shop.interactDistance) {
            txt += '   |   E : gilet pare-balles 🛡' + CONFIG.shop.armor + ' (' + CONFIG.shop.price + ' €)';
            txt += '   |   B : bazooka 🚀 (' + CONFIG.shop.bazookaPrice + ' €' + (this.player.hasBazooka ? ', acheté' : '') + ')';
            if (this.player.hasBazooka) txt += '   |   T : roquette (' + CONFIG.shop.rocketPrice + ' €)';
          }
        }
        if (this.house) {
          const ip = this.house.icon.position;
          const idd = Math.hypot(this.player.group.position.x - ip.x, this.player.group.position.z - ip.z);
          if (idd < CONFIG.house.interactDistance && !this.house.owned) {
            txt += '   |   E : acheter la maison 🏠 (' + CONFIG.house.price + ' €)';
          }
          const np = this.house.neighbor.group.position;
          const ndd = Math.hypot(this.player.group.position.x - np.x, this.player.group.position.z - np.z);
          if (ndd < CONFIG.house.interactDistance) {
            txt += '   |   E : parler au voisin 🗣';
          }
        }
        if (this.mission1) {
          const p = this.mission1.hudPrompt(); // E : parler à Fernand (à côté de lui)
          if (p) txt += '   |   ' + p;
        }
      }
    }
    if (!this.vehicle && this.tennis && this.tennis.contains(this.player.group.position.x, this.player.group.position.z)) txt += '   |   🎾 échanges ' + this.rally + '/' + CONFIG.tennis.rallyTarget;
    if (this.noticeTimer > 0 && this.player.alive) txt += '   |   ' + this.notice;
    // indicateur jour/nuit + heure
    const heure = Math.floor(this.timeOfDay * 24);
    txt += '   |   ' + (this.isNight ? '☾' : '☀') + ' ' + heure + 'h';
    // Crédits de fin affichés quand on est dans sa maison achetée
    if (!this.creditsEl) this.creditsEl = document.getElementById('credits'); // au cas où le DOM n'était pas prêt au constructeur
    if (this.creditsEl) this.creditsEl.style.display = this.playerInOwnedHouse() ? 'flex' : 'none';
    if (txt !== this.lastHud) {
      this.hud.textContent = txt;
      this.lastHud = txt;
    }
  }

  // --- Mini-jeu tennis (Racket Club Île-des-Embiez) ---

  // PNJ joueur de tennis : immobile sur la ligne de fond du plus grand court
  setupTennisNpc() {
    if (this.tennisNpc) {
      this.scene.remove(this.tennisNpc.group);
      this.npcs = this.npcs.filter((n) => n !== this.tennisNpc);
    }
    this.balls = [];
    this.rally = 0;
    const pl = this.tennis.rects.reduce((a, b) => (b.L * b.W > a.L * a.W ? b : a));
    const cosY = Math.cos(pl.yaw), sinY = Math.sin(pl.yaw);
    // cellule de court la plus au nord du plateau (son filet est au centre de la cellule)
    const nx = Math.max(1, Math.floor((pl.L + 1) / CONFIG.tennis.cellL));
    const lzNet = -((nx - 1) * CONFIG.tennis.cellL) / 2; // filet de la cellule nord
    // PNJ dans le PETIT CARRE DE SERVICE, à 3 m au nord du filet
    const lx = CONFIG.tennis.courtW / 4;
    const lz = lzNet - 3;
    const px = pl.cx + lx * cosY + lz * sinY;
    const pz = pl.cz - lx * sinY + lz * cosY;
    const npc = new Npc(this.scene, this.ground, this.colliders, { points: [[px, pz], [px, pz]] }, 777, false, null);
    npc.state = 'wait'; // immobile
    npc.group.position.set(px, this.ground.heightAt(px, pz), pz);
    npc.group.rotation.y = pl.yaw; // fait face au filet (et au joueur)
    this.tennisNpcBase = { x: px, z: pz }; // position de base (oscillation latérale)
    this.tennisNpcT = 0;
    // filet de la cellule du PNJ : un échange n'est validé que si la balle passe AU-DESSUS
    this.tennisNet = { cx: pl.cx, cz: pl.cz, yaw: pl.yaw, y: pl.y, lzNet, halfW: (CONFIG.tennis.courtW + 2 * 0.914) / 2 + 0.1 };
    // raquette à la main droite + pose de repos pour l'animation du renvoi
    this.npcRacket = addRacket(npc.humanoid, CONFIG.tennis.racketColor);
    this.npcRacketBase = { pos: this.npcRacket.position.clone(), rot: this.npcRacket.rotation.clone() };
    this.npcSwing = 0; // temps restant du coup de raquette du PNJ (s), 0 = repos
    npc.sound = this.sound;
    this.npcs.push(npc);
    this.tennisNpc = npc;
    console.log('[Tennis] PNJ joueur posé à (' + px.toFixed(0) + ',' + pz.toFixed(0) + ')');
  }

  spawnBall(from, dir, speed, up, owner) {
    while (this.balls.length) { this.scene.remove(this.balls[0].mesh); this.balls.shift(); } // UNE seule balle en jeu
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(CONFIG.tennis.ballRadius, 10, 8), this.ballMat);
    mesh.position.copy(from);
    this.scene.add(mesh);
    this.balls.push({
      mesh,
      vel: dir.clone().multiplyScalar(speed).add(new THREE.Vector3(0, up, 0)),
      owner,
      age: 0,
      bounces: 0,       // nombre de rebonds déjà faits
      out: false,       // balle tombée au sol / dans le filet : plus renvoyable
      resting: false,   // balle immobile au sol (après le 4e rebond)
      restT: 0,         // temps passé immobile au sol
      bounceCap: this.bounceCapAt(from.x, from.y, from.z), // hauteur max du 1er rebond
    });
  }

  launchTennisBall() { // tir du joueur sur un court : la raquette envoie une balle
    const t = CONFIG.tennis;
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    const from = this.camera.position.clone().addScaledVector(dir, 1.0);
    from.y -= 0.15;
    this.spawnBall(from, dir, t.ballSpeed, 3.6, 'player'); // lob : passe au-dessus du filet et retombe sur le PNJ
    this.swingRacket(); // coup de raquette du joueur
    this.sound.shoot(0.25, 0); // "paf" de la balle
  }

  // --- Animation de la raquette (coup du joueur, renvoi du PNJ) ---

  // Courbe du coup : t = 0 -> 1 sur la durée du swing, renvoie l'avancement p
  // (< 0 = armé, la raquette part derrière ; 0 = repos ; 1 = fin de la frappe)
  racketSwingCurve(t) {
    const ease = (u) => u * u * (3 - 2 * u); // smoothstep
    if (t < 0.22) return -0.35 * ease(t / 0.22);                 // armé (court)
    if (t < 0.5) return -0.35 + 1.35 * ease((t - 0.22) / 0.28);  // frappe (rapide)
    return 1 - ease((t - 0.5) / 0.5);                            // retour au repos
  }

  // Applique l'avancement p à une raquette, autour de sa pose de repos `base`
  poseRacket(racket, base, p, amp = 1) {
    racket.position.set(
      base.pos.x - 0.30 * amp * p,                                          // balaie de droite à gauche
      base.pos.y + amp * (0.06 * Math.max(0, -p) - 0.05 * Math.max(0, p)),  // monte à l'armé, descend à la frappe
      base.pos.z + amp * (0.04 * Math.max(0, -p) - 0.13 * Math.max(0, p)),  // part derrière puis pousse devant
    );
    racket.rotation.set(
      base.rot.x + 0.35 * amp * p, // la tête descend vers l'avant
      base.rot.y - 0.45 * amp * p, // le tamis se ferme vers la balle
      base.rot.z + 1.10 * amp * p, // balayage
    );
  }

  swingRacket() { this.racketSwing = CONFIG.tennis.swingTime; } // le joueur frappe la balle
  swingNpcRacket() { this.npcSwing = CONFIG.tennis.swingTime; } // le PNJ renvoie la balle

  // Coup du joueur (raquette view model) : appelé à chaque frame
  updateRacketSwing(delta) {
    const dur = CONFIG.tennis.swingTime;
    if (this.racketSwing > 0) this.racketSwing = Math.max(0, this.racketSwing - delta);
    const t = this.racketSwing > 0 ? 1 - this.racketSwing / dur : 1; // 0 -> 1 (1 = repos)
    this.poseRacket(this.racket, this.racketBase, this.racketSwingCurve(t));
  }

  // Coup du PNJ : sa raquette balaie et son bras droit accompagne le mouvement
  updateNpcRacketSwing(delta) {
    if (!this.npcRacket || !this.npcRacketBase) return;
    const dur = CONFIG.tennis.swingTime;
    if (this.npcSwing > 0) this.npcSwing = Math.max(0, this.npcSwing - delta);
    const t = this.npcSwing > 0 ? 1 - this.npcSwing / dur : 1;
    const p = this.racketSwingCurve(t);
    this.poseRacket(this.npcRacket, this.npcRacketBase, p, 0.75);
    this.poseRacketArm(this.tennisNpc && this.tennisNpc.humanoid, p);
  }

  // Le PNJ tennis oscille lentement d'un mètre à droite/gauche (perpendiculaire au filet)
  updateTennisNpc(delta) {
    const npc = this.tennisNpc;
    if (!npc || !this.tennisNpcBase || npc.state === 'dead') return;
    this.tennisNpcT += delta;
    const net = this.tennisNet;
    const lat = Math.sin(this.tennisNpcT * (Math.PI * 2 / 6)) * 1.0; // ±1 m, période 6 s
    const cosY = Math.cos(net.yaw), sinY = Math.sin(net.yaw);
    npc.group.position.x = this.tennisNpcBase.x + cosY * lat;
    npc.group.position.z = this.tennisNpcBase.z - sinY * lat;
    npc.group.position.y = this.ground.heightAt(npc.group.position.x, npc.group.position.z);
  }

  // Bras droit d'un humanoïde qui accompagne un coup de raquette (outline synchronisé)
  poseRacketArm(h, p) {
    if (!h || !h.armR || !h.links) return;
    h.armR.rotation.x = -0.85 * p; // en arrière à l'armé, vers l'avant à la frappe
    h.armR.rotation.z = -0.5 * p;
    for (const [part, shell] of h.links) shell.rotation.copy(part.rotation);
  }

  // --- 2 joueurs de tennis qui jouent ensemble (terrain isolé) ---

  // Plateau de tennis ISOLÉ le plus au nord-ouest : en repère du jeu le nord
  // vaut -z et l'ouest -x, donc on cherche le plus petit (cx + cz) parmi les
  // plateaux éloignés de tous les autres (> 120 m).
  tennisPairCourt() {
    const rects = this.tennis.rects;
    if (!rects.length) return null;
    const gap = (a) => Math.min(...rects.filter((b) => b !== a)
      .map((b) => Math.hypot(a.cx - b.cx, a.cz - b.cz)));
    const isolated = rects.length > 1 ? rects.filter((a) => gap(a) > 120) : rects;
    const pool = isolated.length ? isolated : rects;
    return pool.reduce((a, b) => (b.cx + b.cz < a.cx + a.cz ? b : a));
  }

  // Deux PNJ face à face sur le court isolé, chacun avec sa raquette, et une
  // balle qu'ils s'échangent en continu (voir updateTennisPair).
  setupTennisPair() {
    for (const p of this.tennisPair) { // anciens joueurs (restart)
      this.scene.remove(p.npc.group);
      this.npcs = this.npcs.filter((n) => n !== p.npc);
    }
    if (this.pairBall) { // balle de l'échange (restart)
      this.scene.remove(this.pairBall.mesh);
      this.pairBall.mesh.geometry.dispose();
      this.pairBall = null;
    }
    this.tennisPair = [];
    this.pairT = 0;
    const pl = this.tennisPairCourt();
    if (!pl) return;
    this.pairCourt = pl;
    const t = CONFIG.tennis;
    const cosY = Math.cos(pl.yaw), sinY = Math.sin(pl.yaw);
    for (const side of [-1, 1]) {
      const lz = side * t.pairStandDist; // de part et d'autre du filet
      const px = pl.cx + lz * sinY, pz = pl.cz + lz * cosY;
      const npc = new Npc(this.scene, this.ground, this.colliders, { points: [[px, pz], [px, pz]] },
        1000 + (side > 0 ? 1 : 0), false, t.pairColors[side > 0 ? 1 : 0]);
      npc.state = 'wait'; // il reste sur place : c'est updateTennisPair qui le fait jouer
      npc.group.position.set(px, this.ground.heightAt(px, pz), pz);
      npc.group.rotation.y = side > 0 ? pl.yaw + Math.PI : pl.yaw; // face au filet
      const racket = addRacket(npc.humanoid, t.racketColor);
      npc.sound = this.sound;
      this.npcs.push(npc);
      this.tennisPair.push({
        npc,
        racket,
        base: { pos: racket.position.clone(), rot: racket.rotation.clone() }, // pose de repos
        side,
        swing: 0, // temps restant de son coup de raquette (s)
      });
    }
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(t.ballRadius, 10, 8), this.ballMat);
    mesh.visible = false; // sortie du temps mort avant le 1er service
    this.scene.add(mesh);
    this.pairBall = {
      mesh, vel: new THREE.Vector3(), inPlay: false, bounces: 0, life: 0,
      hold: 1.5, lastHit: null,
    };
    console.log('[Tennis] 2 joueurs sur le terrain isolé à ('
      + pl.cx.toFixed(0) + ',' + pl.cz.toFixed(0) + ')');
  }

  // `p` frappe la balle vers son adversaire : la trajectoire est calculée pour
  // que le premier rebond tombe ~1,6 m devant lui (il la renvoie après le rebond).
  pairHit(p) {
    const t = CONFIG.tennis, r = t.ballRadius, b = this.pairBall;
    const other = this.tennisPair.find((o) => o !== p);
    if (!b || !other) return;
    const a = p.npc.group.position, o = other.npc.group.position;
    const from = new THREE.Vector3(a.x, a.y + 1.05, a.z); // hauteur de raquette
    const dx = o.x - from.x, dz = o.z - from.z;
    const D = Math.hypot(dx, dz) || 1;
    const T = Math.min(1.25, Math.max(0.8, D / 14)); // temps de vol jusqu'au rebond
    const vx = Math.max(2, D - 1.6) / T;             // rebond 1,6 m devant l'adversaire
    const vy = (o.y + r - from.y + 0.5 * t.ballGravity * T * T) / T; // au sol à t = T
    b.mesh.position.copy(from);
    b.mesh.visible = true;
    b.vel.set((dx / D) * vx, vy, (dz / D) * vx);
    b.bounces = 0;
    b.life = 0;
    b.inPlay = true;
    b.lastHit = p;
    p.swing = t.swingTime; // animation de la raquette (et du bras)
    this.tennisBounce(0.35, from); // "poc" de raquette (seulement près du court)
  }

  // Échange entre les 2 joueurs : déplacement latéral, coups de raquette, balle
  // (même gravité et mêmes rebonds que la balle du mini-jeu).
  updateTennisPair(delta) {
    const P = this.tennisPair, c = this.pairCourt, b = this.pairBall;
    if (!P || P.length < 2 || !c || !b) return;
    const t = CONFIG.tennis, g = t.ballGravity, r = t.ballRadius;
    const cosY = Math.cos(c.yaw), sinY = Math.sin(c.yaw);
    this.pairT += delta;
    // --- joueurs : petit déplacement latéral le long de la ligne de fond + coup ---
    for (const p of P) {
      const lat = Math.sin(this.pairT * (Math.PI * 2 / 7) + (p.side > 0 ? Math.PI : 0)) * t.pairSway;
      const lz = p.side * t.pairStandDist;
      const x = c.cx + lat * cosY + lz * sinY;
      const z = c.cz - lat * sinY + lz * cosY;
      p.npc.group.position.set(x, this.ground.heightAt(x, z), z);
      if (p.swing > 0) p.swing = Math.max(0, p.swing - delta);
      const tt = p.swing > 0 ? 1 - p.swing / t.swingTime : 1;
      const pose = this.racketSwingCurve(tt);
      this.poseRacket(p.racket, p.base, pose, 0.75);
      this.poseRacketArm(p.npc.humanoid, pose);
    }
    if (P.some((p) => p.npc.state === 'dead' || p.npc.hp <= 0)) { // un joueur est tombé
      b.inPlay = false;
      b.mesh.visible = false;
      return;
    }
    if (!b.inPlay) { // temps mort (avant le service, ou ballon perdu) puis on relance
      b.hold -= delta;
      if (b.hold <= 0) this.pairHit(P[0]);
      return;
    }
    b.life += delta;
    b.mesh.visible = true;
    const steps = Math.max(1, Math.ceil(delta / 0.008)); // pas courts : rebonds stables
    const dt = delta / steps;
    for (let s = 0; s < steps && b.inPlay; s++) {
      const pos = b.mesh.position;
      b.vel.y -= g * dt;
      pos.addScaledVector(b.vel, dt);
      // --- rebond sur le sol ---
      const gy = this.ground.heightAt(pos.x, pos.z);
      if (pos.y - r <= gy && b.vel.y <= 0) {
        pos.y = gy + r;
        const vyNext = -b.vel.y * t.ballBounceDamping;
        if (b.bounces < t.ballMaxBounces && vyNext >= t.ballMinBounce) {
          b.bounces++;
          b.vel.y = vyNext;
          b.vel.x *= t.ballGroundFriction;
          b.vel.z *= t.ballGroundFriction;
        } else { // balle morte (sortie du court) : temps mort puis nouveau service
          b.vel.set(0, 0, 0);
          b.inPlay = false;
          b.hold = 1.2;
          break;
        }
      }
      // --- le receveur frappe la balle après le rebond ---
      const rec = b.lastHit === P[0] ? P[1] : P[0];
      const rn = rec.npc.group.position;
      const hy = pos.y - rn.y;
      if (b.bounces >= 1 && hy > 0.15 && hy < 2.1
        && Math.hypot(pos.x - rn.x, pos.z - rn.z) < t.pairHitDist) {
        this.pairHit(rec);
      }
    }
    if (b.inPlay && b.life > 4) { // balle qui traîne : on relance l'échange
      b.inPlay = false;
      b.hold = 1;
    }
  }

  // Volume d'un son de balle de tennis : on ne l'entend que sur le terrain
  // concerné — plein volume tant qu'on est sur le court, fondu en s'éloignant,
  // silence au-delà de CONFIG.tennis.soundRange.
  tennisSoundVolume(from) {
    const range = CONFIG.tennis.soundRange;
    const d = this.player.group.position.distanceTo(from);
    if (d >= range) return 0;
    return Math.min(1, (range - d) / (0.4 * range));
  }

  // "poc" d'une balle de tennis, joué seulement si le joueur est sur le terrain
  tennisBounce(volume, from) {
    const v = this.tennisSoundVolume(from);
    if (v > 0.001) this.sound.bounce(volume * v, 0);
  }

  checkRallyReward() {
    const t = CONFIG.tennis;
    if (this.rally >= t.rallyTarget) {
      this.rally = 0;
      this.player.money += t.rallyReward;
      this.notice = '🎾 ' + t.rallyTarget + ' échanges de suite ! +' + t.rallyReward + ' €';
      this.noticeTimer = 4;
    }
  }

  // Balles en vol : gravité, rebonds sur le sol, renvois PNJ <-> joueur.
  // Rebond réaliste : le 1er rebond ne monte jamais plus haut que la hauteur à
  // laquelle la balle a été émise, chaque rebond suivant est deux fois moins haut
  // que le précédent (restitution √0,5), et après 4 rebonds la balle s'immobilise
  // au sol puis disparaît.
  updateTennisBalls(delta) {
    const t = CONFIG.tennis;
    const r = t.ballRadius;
    // intégration en pas de temps courts : rebond stable même à basse fréquence d'images
    const steps = Math.max(1, Math.ceil(delta / 0.008));
    const dt = delta / steps;
    for (let i = this.balls.length - 1; i >= 0; i--) {
      const b = this.balls[i];
      b.age += delta;
      const p = b.mesh.position;
      let dead = false;
      for (let s = 0; s < steps && !dead; s++) {
        if (b.resting) break; // balle arrêtée au sol : plus rien ne bouge
        const xPrev = p.x, yPrev = p.y, zPrev = p.z;
        b.vel.y -= t.ballGravity * dt; // gravité
        p.addScaledVector(b.vel, dt);
        // franchissement du filet du court : la balle doit passer AU-DESSUS (sinon "dans le filet")
        const net = this.tennisNet;
        if (net && b.owner === 'player' && !b.out) { // seul le coup du joueur doit passer au-dessus du filet
          const cosN = Math.cos(net.yaw), sinN = Math.sin(net.yaw);
          const lzPrev = (xPrev - net.cx) * sinN + (zPrev - net.cz) * cosN - net.lzNet;
          const lzNow = (p.x - net.cx) * sinN + (p.z - net.cz) * cosN - net.lzNet;
          if (lzPrev !== lzNow && lzPrev * lzNow <= 0) { // le plan du filet est franchi
            const f = lzPrev / (lzPrev - lzNow);
            const xC = xPrev + (p.x - xPrev) * f, zC = zPrev + (p.z - zPrev) * f, yC = yPrev + (p.y - yPrev) * f;
            const lxC = (xC - net.cx) * cosN - (zC - net.cz) * sinN;
            if (Math.abs(lxC) <= net.halfW && yC < net.y + 1.0) { // sous le filet = dans le filet
              if (!b.out) { b.out = true; this.rally = 0; }
              this.notice = '🎾 dans le filet !';
              this.noticeTimer = 2;
              // le filet absorbe la balle : elle retombe presque à la verticale
              p.set(xC, yC, zC);
              b.vel.multiplyScalar(0.15);
              b.vel.y = -Math.abs(b.vel.y);
              this.tennisBounce(0.12, p);
            }
          }
        }
        // --- sol : la balle rebondit (au lieu de disparaître) ---
        const gy = this.ground.heightAt(p.x, p.z);
        if (p.y - r <= gy && b.vel.y <= 0) {
          p.y = gy + r; // la balle repose sur le sol (aucune pénétration)
          const impact = -b.vel.y;                     // vitesse d'impact (m/s)
          const vyNext = impact * t.ballBounceDamping;  // vitesse verticale du rebond
          // hauteur (centre de la balle) qu'atteindrait ce rebond au-dessus du sol
          const apex = r + (vyNext * vyNext) / (2 * t.ballGravity);
          const bounces = b.bounces < t.ballMaxBounces
            && vyNext >= t.ballMinBounce
            && apex <= b.bounceCap; // jamais plus haut que la hauteur d'émission de la balle
          if (!b.out) { b.out = true; this.rally = 0; } // balle au sol = échange perdu
          if (bounces) {
            b.bounces++;
            b.vel.y = vyNext;
            b.vel.x *= t.ballGroundFriction; // frottement au contact du sol
            b.vel.z *= t.ballGroundFriction;
            this.tennisBounce(0.05 + 0.16 * Math.min(1, impact / 6), p); // "poc" du rebond
          } else { // 4 rebonds atteints (ou rebond trop faible) : elle arrête de rebondir
            b.vel.set(0, 0, 0);
            b.resting = true;
            this.tennisBounce(0.05 + 0.1 * Math.min(1, impact / 6), p);
            break;
          }
        }
        if (b.out) continue; // balle tombée au sol : plus renvoyable
        if (b.owner === 'player' && this.tennisNpc && this.tennisNpc.hp > 0) {
          const np = this.tennisNpc.group.position;
          if (Math.hypot(p.x - np.x, p.z - np.z) < 1.2 && p.y > np.y - 0.5 && p.y < np.y + 2.1) {
            this.rally++; // touché : le PNJ renvoie LA MEME balle vers le joueur
            this.checkRallyReward();
            const from = np.clone(); from.y += 1.4;
            const target = this.player.group.position.clone(); target.y += 1.2;
            // relance à droite ou à gauche du joueur (±50 cm) : il doit se déplacer pour la récupérer
            const dx = target.x - from.x, dz = target.z - from.z;
            const len = Math.hypot(dx, dz) || 1;
            const off = (Math.random() * 2 - 1) * 1.5; // ±1,50 m : le joueur doit se déplacer
            target.x += (-dz / len) * off;
            target.z += (dx / len) * off;
            b.vel.copy(target.sub(from).normalize()).multiplyScalar(t.npcBallSpeed);
            b.vel.y += 3.0;
            b.owner = 'pnj';
            b.age = 0;
            b.bounces = 0; // nouveau coup : les rebonds repartent de zéro
            b.mesh.position.copy(np); b.mesh.position.y += 1.2; // repart de la raquette du PNJ
            b.bounceCap = this.bounceCapAt(p.x, p.y, p.z);
            this.swingNpcRacket(); // coup de raquette du PNJ
          }
        } else if (b.owner === 'pnj' && this.player.alive) {
          const pp = this.player.group.position;
          if (Math.hypot(p.x - pp.x, p.z - pp.z) < 0.9 && p.y > pp.y - 0.5 && p.y < pp.y + 2) {
            this.rally++; // le joueur renvoie automatiquement LA MEME balle vers le PNJ
            this.checkRallyReward();
            const target = this.tennisNpc.group.position.clone(); target.y += 1.3;
            b.vel.copy(target.sub(this.camera.position).normalize()).multiplyScalar(t.ballSpeed);
            b.vel.y += 2.6; // lob : repasse au-dessus du filet et retombe sur le PNJ
            b.owner = 'player';
            b.age = 0;
            b.bounces = 0;
            b.mesh.position.copy(this.camera.position);
            b.bounceCap = this.bounceCapAt(p.x, p.y, p.z);
            this.swingRacket(); // le joueur renvoie la balle d'un coup de raquette
          }
        }
      }
      if (!dead && b.resting) { // balle immobile : elle reste un instant au sol puis disparaît
        b.restT += delta;
        if (b.restT > t.ballRestTime) dead = true;
      }
      if (!dead && b.age > 8) dead = true;
      if (dead) {
        this.scene.remove(b.mesh);
        b.mesh.geometry.dispose(); // la balle ne revient pas : on libère sa géométrie
        this.balls.splice(i, 1);
      }
    }
  }

  // Hauteur maximale du 1er rebond d'une balle émise à (x, y, z) : la hauteur de
  // son point d'émission au-dessus du sol (plafonnée par CONFIG.tennis.ballMaxBounceHeight)
  bounceCapAt(x, y, z) {
    const t = CONFIG.tennis;
    return Math.min(t.ballMaxBounceHeight, Math.max(0.1, y - this.ground.heightAt(x, z)));
  }

  // --- Boucle principale ---

  async start() {
    // Charge les modèles GLB des PNJ (CC0, servis depuis public/models/pnj/)
    // avant de construire le monde (les PNJ en ont besoin à la création)
    this.notice = 'Chargement des personnages…';
    this.noticeTimer = 999;
    try {
      await loadPnjModels((done, total) => {
        this.notice = `Chargement des personnages… ${done}/${total}`;
      });
    } catch (e) {
      console.error('Échec du chargement des modèles PNJ :', e);
    }
    this.initWorld();
    // Mode 'player' (3e personne) par défaut, F8 = bascule caméra de debug
    // (playerCamera et debugCamera sont créés dans initWorld())
    this.debugCamera.enabled = false;
    window.addEventListener('keydown', (e) => {
      if (e.code === 'F8') {
        this.mode = this.mode === 'player' ? 'debug' : 'player';
        this.playerCamera.enabled = this.mode === 'player';
        this.debugCamera.enabled = this.mode === 'debug';
      }
    });
    this.notice = '';
    this.noticeTimer = 0;
    this.clock.start();
    this.loop();
  }

  loop() {
    requestAnimationFrame(() => this.loop());
    pollGamepad(); // manette (ex. Xbox) relue à chaque frame
    // On plafonne le delta pour éviter les gros sauts (onglet en arrière-plan)
    const delta = Math.min(this.clock.getDelta(), 0.1);
    this.update(delta);
    this.renderer.render(this.scene, this.camera);
  }

  // --- Redimensionnement ---

  onResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }
}
