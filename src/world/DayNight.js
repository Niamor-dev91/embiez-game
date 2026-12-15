import * as THREE from 'three';

import { CONFIG } from '../config.js';
import { mulberry32 } from '../utils/random.js';

// Cycle jour/nuit : 12 min de soleil puis 12 min de lune (progressif).
// Possède les corps célestes (soleil, lune, étoiles) et les lumières globales
// (ambiance + directionnelle) ; timeOfDay 0..1 (0.25 = midi), isNight = nuit.

export class DayNight {
  constructor(game) {
    this.game = game;
    this.timeOfDay = 0.3; // 0..1, 0.25 = midi ; on démarre en journée
    this.isNight = false;
    this.totalTime = 0;    // secondes écoulées depuis le début (pour compter les JOURS)
    this.dayIndex = 0;      // n° du jour en cours (0 = 1er jour)
  }

  // Un jour sur CONFIG.weather.stormEvery est un jour d'orage (le dernier du bloc)
  isStormDay() {
    const n = CONFIG.weather.stormEvery;
    return this.dayIndex % n === n - 1;
  }

  // Lumières + corps célestes (appelé depuis Game.initScene : la scène existe)
  setup(scene) {
    // Lumières simples (réfs gardées pour le cycle jour/nuit)
    this.ambient = new THREE.AmbientLight(0xffffff, 0.8);
    this.sun = new THREE.DirectionalLight(0xffffff, 1.0);
    this.sun.position.set(50, 100, 30);
    scene.add(this.ambient, this.sun);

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
    scene.add(this.sunMesh, this.moonMesh);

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
    scene.add(this.stars);
  }

  update(delta) {
    const game = this.game;
    const d = CONFIG.dayNight;
    const cycle = (d.dayMinutes + d.nightMinutes) * 60; // 24 min
    this.timeOfDay = (this.timeOfDay + delta / cycle) % 1;
    this.totalTime += delta;
    this.dayIndex = Math.floor(this.totalTime / cycle);
    // Le jour va de dayStartHour (8h, lever à l'Est) à +12h (20h, coucher à l'Ouest)
    const dayStart = d.dayStartHour / 24;
    const a = ((((this.timeOfDay - dayStart) % 1) + 1) % 1) * Math.PI * 2; // 0 au lever, π au coucher
    const sunH = Math.sin(a); // > 0 le jour (8h..20h), < 0 la nuit
    // facteur jour 0..1, PROGRESSIF au lever/coucher (smoothstep)
    const tf = Math.max(0, Math.min(1, (sunH + 0.2) / 0.5));
    const dayF = tf * tf * (3 - 2 * tf);
    this.isNight = sunH < 0;

    // Ciel + brouillard
    const sky = new THREE.Color(d.skyNight).lerp(new THREE.Color(d.skyDay), dayF);
    game.scene.background = sky;
    game.scene.fog.color.copy(sky);
    // Mer
    game.sea.mesh.material.color.set(d.seaNight).lerp(new THREE.Color(CONFIG.sea.color), dayF);
    // Soleil VISIBLE le jour : parcours Est (+X) -> Ouest (-X) via le sud (+Z).
    // Arc tel que : 8h = horizon Est, 12h = zénith, 20h = horizon Ouest.
    const R = 800;
    const p = d.sunArcPower;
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
    if (game.car.setHeadlights) game.car.setHeadlights(this.isNight);
    if (game.infernus && game.infernus.setHeadlights) game.infernus.setHeadlights(this.isNight);
    for (const tc of game.traffic) if (tc.setHeadlights) tc.setHeadlights(this.isNight);
    if (game.heli.setSearchlight) game.heli.setSearchlight(this.isNight && game.heli.state === 'active');
    game.buildings.setWindowsLit(this.isNight);
  }
}
