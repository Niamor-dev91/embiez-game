import * as THREE from 'three';

import { CONFIG } from '../config.js';
import { addOutline } from '../utils/Outline.js';
import { resolveCollisions } from '../utils/Collisions.js';

import { TrafficCar } from './TrafficCar.js';
import loopData from '../world/data/train-loop.js';

// Petit train touristique "Le Train des Embiez" (comme sur la photo) :
// une locomotive blanche à capot arrondi, grille ronde, cheminée et gyrophare
// orange, qui tracte 2 wagons ouverts à balustrades, bancs et tonnelle.
// Pas de rails : c'est un véhicule routier qui suit en boucle fermée le
// circuit des routes de l'île (src/world/data/train-loop.js, généré d'après
// OSM par scripts/build-train-loop.mjs).
//
// Hérite de TrafficCar pour récupérer TOUTE la logique de collision de Game.js
// (PNJ renversés/poussés, voiture du joueur, voitures de trafic qui cèdent,
// bâtiments/arbres) : le train est ajouté dans this.traffic.
// E pour monter à bord (comme les autres véhicules) : le train continue son
// tour, le joueur est assis dans le 1er wagon (visible), E pour descendre.

const W = 0xf5f2ea;   // blanc cassé (carrosserie)
const WOOD = 0xb08a5e; // bois des bancs
const BLACK = 0x1c1c22;

export class TourTrain extends TrafficCar {

  constructor(scene, ground, colliders) {
    super(scene, ground, colliders, { points: loopData, kind: 'asphalt', paint: false }, W, 7);
    this.isTrafficCar = false; // non piratable : E = monter à bord du train
    this.type = 'train';
    this.label = 'le petit train';
    this.radius = 2.6; // locomotive (pour les collisions)
    this.interactDistance = 8; // généreux : on embarque depuis le trottoir
    this.cameraDistance = CONFIG.train.cameraDistance;
    this.driverView = false; // vue 3e personne derrière le train

    // Remplace la carrosserie voiture par locomotive + wagons
    this.group.clear();
    this.wagons = [];
    this.wagonOffsets = [];
    this.buildLoco();
    for (let i = 0; i < CONFIG.train.wagons; i++) this.buildWagon(i);
    // Départ au point du circuit le plus proche du port (facile à trouver)
    const sp = CONFIG.player.spawn;
    let best = 0, bd = Infinity;
    for (let i = 0; i < loopData.length; i++) {
      const d = Math.hypot(loopData[i][0] - sp.x, loopData[i][1] - sp.z);
      if (d < bd) { bd = d; best = i; }
    }
    this.s = this.cum[best];
    console.log('[Train] petit train en circuit à', Math.round(this.posAt(this.s).x) + ',', Math.round(this.posAt(this.s).z), '(' + Math.round(bd) + ' m du spawn)');
  }

  // Position du siège du joueur (1er wagon), pour la vue embarquée
  seatPos() {
    const w = this.wagons[0];
    return { x: w.position.x, y: w.position.y + 0.55, z: w.position.z };
  }

  // --- Locomotive (this.group, suit exactement le circuit) ---
  buildLoco() {
    const g = this.group;
    g.rotation.order = 'YXZ';
    const m = (color) => new THREE.MeshLambertMaterial({ color });
    const add = (mesh, x, y, z) => { mesh.position.set(x, y, z); g.add(mesh); return mesh; };

    // châssis + caisse arrière (cabine conducteur ouverte derrière)
    add(new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.35, 3.8), m(BLACK)), 0, 0.5, 0);
    add(new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.85, 1.5), m(W)), 0, 1.1, -1.0);
    // capot avant arrondi (demi-cylindre couché)
    const capot = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 1.6, 12, 1, false, 0, Math.PI), m(W));
    capot.rotation.x = Math.PI / 2;
    capot.rotation.z = Math.PI; // demi-tambour bombé vers le haut
    add(capot, 0, 0.85, 0.9);
    // grille ronde à l'avant (cœur du train, comme sur la photo)
    const grille = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.52, 0.12, 16), m(BLACK));
    grille.rotation.x = Math.PI / 2;
    add(grille, 0, 0.85, 1.72);
    const coeur = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.16, 12), m(0xb9c2cc));
    coeur.rotation.x = Math.PI / 2;
    add(coeur, 0, 0.85, 1.74);
    // cheminée + gyrophare orange
    add(new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.16, 0.55, 8), m(BLACK)), 0, 1.95, 1.1);
    add(new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.3, 8), m(0xff8800)), 0, 1.72, -1.0);
    // pare-brise (2 montants + vitre) devant la cabine
    add(new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.55, 0.05), m(0x9fc8e8)), 0, 1.75, -0.22);
    // balustrade arrière
    add(new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.06, 0.06), m(BLACK)), 0, 1.35, -1.75);
    // phares ronds
    for (const s of [-1, 1]) {
      const ph = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.08, 10), m(0xfff8c0));
      ph.rotation.x = Math.PI / 2;
      add(ph, s * 0.55, 0.85, 1.76);
    }
    // roues
    this.wheels = [];
    const wg = new THREE.CylinderGeometry(CONFIG.train.wheelRadius, CONFIG.train.wheelRadius, 0.18, 10);
    const wm = m(BLACK);
    for (const [x, z] of [[-0.95, 1.3], [0.95, 1.3], [-0.95, -0.6], [0.95, -0.6]]) {
      const w = new THREE.Mesh(wg, wm);
      w.rotation.z = Math.PI / 2;
      w.position.set(x, CONFIG.train.wheelRadius, z);
      g.add(w);
      this.wheels.push(w);
    }
    addOutline(g, 1.06, CONFIG.props.outlineColor);
  }

  // --- Wagon ouvert : plancher, 2 bancs bois, balustrades, tonnelle sur 4 poteaux
  buildWagon(i) {
    const g = new THREE.Group();
    g.rotation.order = 'YXZ';
    const m = (color) => new THREE.MeshLambertMaterial({ color });
    const add = (mesh, x, y, z) => { mesh.position.set(x, y, z); g.add(mesh); return mesh; };

    add(new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.25, 3.4), m(BLACK)), 0, 0.45, 0); // châssis
    add(new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.08, 3.2), m(WOOD)), 0, 0.62, 0);  // plancher
    // 2 bancs face à face
    for (const s of [-1, 1]) {
      add(new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.08, 2.2), m(WOOD)), s * 0.55, 0.85, 0);
      add(new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.5, 2.2), m(WOOD)), s * 0.78, 1.1, 0); // dossiers
    }
    // balustrades latérales (2 lisses par côté)
    for (const s of [-1, 1]) for (const h of [0.85, 1.15]) {
      add(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 3.3), m(BLACK)), s * 0.95, h, 0);
    }
    // 4 poteaux + tonnelle crème
    for (const [x, z] of [[-0.9, -1.5], [0.9, -1.5], [-0.9, 1.5], [0.9, 1.5]]) {
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.7, 6), m(BLACK)), x, 1.4, z);
    }
    add(new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.1, 3.6), m(W)), 0, 2.3, 0);
    // roues
    const wg = new THREE.CylinderGeometry(CONFIG.train.wheelRadius, CONFIG.train.wheelRadius, 0.16, 10);
    const wm = m(BLACK);
    for (const [x, z] of [[-0.95, 1.2], [0.95, 1.2], [-0.95, -1.2], [0.95, -1.2]]) {
      const w = new THREE.Mesh(wg, wm);
      w.rotation.z = Math.PI / 2;
      w.position.set(x, CONFIG.train.wheelRadius, z);
      g.add(w);
      this.wheels.push(w);
    }
    addOutline(g, 1.06, CONFIG.props.outlineColor);
    this.scene.add(g);
    this.wagons.push(g);
    this.wagonOffsets.push(CONFIG.train.wagonGap * (i + 1));
  }

  // Position/cap à l'abscisse s sur la boucle fermée (s modulo la longueur)
  posAt(s) {
    const pts = this.road.points;
    s = ((s % this.total) + this.total) % this.total;
    let lo = 0, hi = this.cum.length - 2;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.cum[mid] <= s) lo = mid; else hi = mid - 1;
    }
    const a = pts[lo], b = pts[Math.min(lo + 1, pts.length - 1)];
    const segLen = Math.max(0.01, this.cum[lo + 1] - this.cum[lo]);
    const t = Math.max(0, Math.min(1, (s - this.cum[lo]) / segLen));
    return {
      x: a[0] + (b[0] - a[0]) * t,
      z: a[1] + (b[1] - a[1]) * t,
      yaw: Math.atan2(b[0] - a[0], b[1] - a[1]),
    };
  }

  // Pose un véhicule (loco ou wagon) sur le terrain avec pitch/roll lissés
  place(group, p, delta, first) {
    const ground = this.ground;
    group.rotation.y = p.yaw;
    const y = ground.heightAt(p.x, p.z);
    group.position.set(p.x, y, p.z);
    const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
    const yF = ground.heightAt(p.x + fx * 1.5, p.z + fz * 1.5);
    const yB = ground.heightAt(p.x - fx * 1.5, p.z - fz * 1.5);
    const targetPitch = Math.atan2(yB - yF, 3.0);
    const k = Math.min(1, 4 * delta);
    if (first) {
      this.pitch += (targetPitch - this.pitch) * k;
      group.rotation.x = this.pitch;
    } else {
      group.rotation.x = targetPitch; // wagons : direct, pas de memoire d'etat
    }
  }

  // Le train avance toujours sur son circuit (même sans joueur à bord) ;
  // en panne (0 PV) il s'arrête. Overrides TrafficCar.update (pas de conduite).
  update(delta) {
    const t = CONFIG.train;
    if (!this.dead) this.s = (this.s + t.speed * delta) % this.total;
    this.dir = 1;

    // locomotive (this.pos / this.group : collisions Game.js)
    const p0 = this.posAt(this.s);
    this.pos.x = p0.x;
    this.pos.z = p0.z;
    this.place(this.group, p0, delta, true);
    resolveCollisions(this.pos, this.radius, this.colliders); // bâtiments/arbres

    // wagons qui suivent la même boucle, en retrait sur l'arc
    for (let i = 0; i < this.wagons.length; i++) {
      const pw = this.posAt(this.s - this.wagonOffsets[i]);
      this.place(this.wagons[i], pw, delta, false);
    }

    this.speed = this.dead ? 0 : t.speed; // pour la rotation des roues
    for (const w of this.wheels) w.rotation.x += (this.speed * delta) / t.wheelRadius;
  }

  // Remise à zéro du restart : le train repart du début du circuit
  relocateOnRoad() {
    this.s = 0;
    this.dir = 1;
  }
}
