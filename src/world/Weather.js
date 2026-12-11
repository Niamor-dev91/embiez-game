import * as THREE from 'three';

import { CONFIG } from '../config.js';

import { pointBlocked } from '../utils/Collisions.js';

// Météo : un jour sur CONFIG.weather.stormEvery est un JOUR D'ORAGE
// (le jour porte le n° dayIndex du cycle jour/nuit, cf. DayNight).
// Pendant un jour d'orage : ciel plomb, brouillard dense, soleil voilé,
// nuages noirs, pluie autour de la caméra, éclairs + tonnerre.
// Appelé APRÈS DayNight.update (qui recalcule ciel/lumières à chaque frame) :
// Weather assombrit par-dessus. La pluie est masquée si la caméra est à
// couvert (bâtiment / arbre : pointBlocked sur les colliders).

export class Weather {

  constructor(game) {
    this.game = game;
    const w = CONFIG.weather;
    this.storm = false;
    this.flash = 0;          // intensité de l'éclair en cours (décroît vite)
    this.boltTimer = 2;    // attente avant le prochain éclair (s)
    this.rainSoundOn = false;

    // Pluie : un nuage de traînées (LineSegments) dans un volume qui suit la caméra
    const n = this.n = w.rainCount;
    this.drops = new Float32Array(n * 3); // x, y, z de chaque goutte
    for (let i = 0; i < n; i++) {
      this.drops[i * 3] = (Math.random() * 2 - 1) * w.rainHalf;
      this.drops[i * 3 + 1] = w.rainBottom + Math.random() * (w.rainTop - w.rainBottom);
      this.drops[i * 3 + 2] = (Math.random() * 2 - 1) * w.rainHalf;
    }
    const pos = new Float32Array(n * 6); // 2 sommets par goutte
    this.rainGeo = new THREE.BufferGeometry();
    this.rainGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.rain = new THREE.LineSegments(this.rainGeo, new THREE.LineBasicMaterial({
      color: w.rainColor, transparent: true, opacity: w.rainOpacity,
    }));
    this.rain.frustumCulled = false; // le volume suit la caméra
    this.rain.visible = false;
    game.scene.add(this.rain);
  }

  update(delta) {
    const game = this.game;
    const w = CONFIG.weather;
    const dn = game.dayNight;
    this.storm = dn.isStormDay();

    // --- Ciel / brouillard / lumières d'orage (par-dessus ceux de DayNight) ---
    if (this.storm) {
      const sky = game.scene.background; // Color posée par DayNight ce frame
      sky.lerp(new THREE.Color(w.sky), 0.9);
      game.scene.fog.color.copy(sky);
      game.scene.fog.near = w.fogNear;
      game.scene.fog.far = w.fogFar;
      game.sea.mesh.material.color.lerp(new THREE.Color(w.sea), 0.8);
      dn.sun.intensity *= w.sunDim;
      dn.ambient.intensity *= w.ambientDim;
      dn.stars.visible = false;
      game.clouds.setColor(w.cloudColor);
    } else {
      game.scene.fog.near = CONFIG.sky.fogNear;
      game.scene.fog.far = CONFIG.sky.fogFar;
      game.clouds.setColor(0xffffff);
    }

    // --- Éclairs + tonnerre ---
    if (this.storm) {
      this.boltTimer -= delta;
      if (this.boltTimer <= 0) {
        this.boltTimer = w.boltEveryMin + Math.random() * (w.boltEveryMax - w.boltEveryMin);
        this.flash = 1;
        // Tonnerre retardé (délai = distance simulée de l'orage)
        const delay = w.thunderDelayMin + Math.random() * (w.thunderDelayMax - w.thunderDelayMin);
        game.sound.thunder(delay, CONFIG.sound.thunderVolume);
      }
    }
    this.flash = Math.max(0, this.flash - delta * 4);
    if (this.flash > 0) {
      const f = this.flash;
      dn.sun.intensity += f * w.boltBoost;
      dn.ambient.intensity += f * 2.2;
      game.scene.background.lerp(new THREE.Color(0xffffff), f * 0.75); // flash du ciel
      game.scene.fog.color.copy(game.scene.background);
    }

    // --- Pluie autour de la caméra (masquée si la caméra est à couvert) ---
    const cam = game.camera;
    const px = cam ? cam.position.x : 0, pz = cam ? cam.position.z : 0;
    const covered = pointBlocked(px, pz, game.colliders, 0.5)
      || pointBlocked(px, pz, game.playerCamera.solidBoxes, 0.5); // bâtiments entrants = volume plein
    const showRain = this.storm && cam && !covered;
    this.rain.visible = showRain;
    if (showRain) {
      const cx = cam.position.x, cy = cam.position.y, cz = cam.position.z;
      const span = w.rainTop - w.rainBottom;
      const slant = w.rainWind / w.rainSpeed; // dérive latérale par mètre de chute
      const pos = this.rainGeo.attributes.position.array;
      for (let i = 0; i < this.n; i++) {
        let x = this.drops[i * 3], y = this.drops[i * 3 + 1], z = this.drops[i * 3 + 2];
        y -= w.rainSpeed * delta;
        x += w.rainWind * delta;
        if (y < cy + w.rainBottom) { // la goutte a touché le bas du volume : on la remonte en haut
          y += span;
          x = cx + (Math.random() * 2 - 1) * w.rainHalf;
          z = cz + (Math.random() * 2 - 1) * w.rainHalf;
        }
        this.drops[i * 3] = x; this.drops[i * 3 + 1] = y; this.drops[i * 3 + 2] = z;
        const j = i * 6;
        pos[j] = x; pos[j + 1] = y; pos[j + 2] = z;                       // tête de la traînée
        pos[j + 3] = x + slant * w.rainLen; pos[j + 4] = y - w.rainLen; pos[j + 5] = z; // queue (biais du vent)
      }
      this.rainGeo.attributes.position.needsUpdate = true;
    }

    // --- Boucle de pluie ---
    if (this.storm && !this.rainSoundOn) { game.sound.rainOn(); this.rainSoundOn = true; }
    if (!this.storm && this.rainSoundOn) { game.sound.rainOff(); this.rainSoundOn = false; }
  }
}
