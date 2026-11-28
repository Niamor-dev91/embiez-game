import * as THREE from 'three';

import { CONFIG } from '../config.js';

import { addOutline } from '../utils/Outline.js';

// Revolver du joueur en view model FPS (attaché à la caméra), style XIII :
// low-poly + couleurs vives + outline noir toon. 6 balles, rechargement
// automatique quand le chargeur est vide.

// Raquette de tennis en view model FPS (quand le joueur est sur un court de
// tennis, elle remplace le revolver). Même position que le revolver.
export function buildRacketViewModel() {
  const c = CONFIG.weapon.revolver.colors;
  const vp = CONFIG.weapon.revolver.viewPos;
  const g = new THREE.Group();
  const frame = new THREE.MeshLambertMaterial({ color: CONFIG.tennis.racketColor });
  const cord = new THREE.MeshLambertMaterial({ color: 0xf0eeda });
  const manche = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.32, 0.035), frame);
  manche.position.set(0, -0.18, 0);
  const tete = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.028, 8, 20), frame);
  tete.position.set(0, 0.05, 0);
  g.add(manche, tete);
  for (const oy of [-0.06, 0, 0.06]) {
    const s = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.008, 0.004), cord);
    s.position.set(0, 0.05 + oy, 0);
    g.add(s);
  }
  for (const ox of [-0.06, 0, 0.06]) {
    const s = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.2, 0.004), cord);
    s.position.set(ox, 0.05, 0);
    g.add(s);
  }
  addOutline(g, 1.08, c.outline);
  g.position.set(vp.x, vp.y, vp.z);
  g.rotation.x = -0.12;
  return g;
}

export class Revolver {

  constructor(scene, camera) {
    this.camera = camera;
    this.cfg = CONFIG.weapon.revolver;
    this.ammo = this.cfg.ammo;          // chargeur
    this.maxAmmo = this.cfg.ammo;
    this.reserve = this.cfg.maxReserve; // stock de balles (max maxReserve)
    this.maxReserve = this.cfg.maxReserve;
    this.reloading = 0; // temps de rechargement restant (s), 0 = prêt
    this.recoil = 0;    // 1 juste après un tir, redescend à 0
    this.group = this.buildMesh();
    camera.add(this.group);
    scene.add(camera); // la caméra doit être dans la scène pour voir le view model
  }

  // Construit le revolver low-poly (le canon pointe vers -Z, comme la caméra)
  buildMesh() {
    const c = this.cfg.colors;
    const g = new THREE.Group();
    const metal = new THREE.MeshLambertMaterial({ color: c.metal });
    const metalDark = new THREE.MeshLambertMaterial({ color: c.metalDark });
    const wood = new THREE.MeshLambertMaterial({ color: c.wood });

    const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, rz);
      g.add(m);
      return m;
    };

    // Carcasse (boîte centrale)
    add(new THREE.BoxGeometry(0.05, 0.09, 0.22), metal, 0, 0.01, -0.02);
    // Canon long (XIII : canon bien visible) + bouche
    add(new THREE.CylinderGeometry(0.016, 0.016, 0.26, 10), metal, 0, 0.035, -0.24, Math.PI / 2);
    add(new THREE.CylinderGeometry(0.02, 0.02, 0.02, 10), metalDark, 0, 0.035, -0.37, Math.PI / 2);
    // Barillet (cylindre épais au milieu)
    this.barillet = add(new THREE.CylinderGeometry(0.032, 0.032, 0.05, 10), metalDark, 0, 0.01, -0.06, Math.PI / 2);
    // Guidon (petite pointe à l'avant du canon)
    add(new THREE.BoxGeometry(0.008, 0.02, 0.01), metalDark, 0, 0.062, -0.34);
    // Chien (petite pièce à l'arrière qui arme)
    add(new THREE.BoxGeometry(0.012, 0.03, 0.02), metalDark, 0, 0.045, 0.11);
    // Crosse en bois (inclinée vers le bas/arrière)
    add(new THREE.BoxGeometry(0.045, 0.13, 0.06), wood, 0, -0.07, 0.1, 0.35);
    // Détente (petite garde)
    add(new THREE.BoxGeometry(0.01, 0.03, 0.04), metalDark, 0, -0.045, 0.01);

    // Outline noir toon sur l'ensemble (style XIII)
    addOutline(g, 1.08, c.outline);

    // Position dans la vue (bas droite de l'écran)
    g.position.set(this.cfg.viewPos.x, this.cfg.viewPos.y, this.cfg.viewPos.z);
    g.rotation.y = -0.06;
    return g;
  }

  // Essaie de tirer : renvoie true si une balle part
  tryShoot() {
    if (this.reloading > 0) return false;
    if (this.ammo <= 0) {
      this.tryReload(); // chargeur vide -> recharge depuis le stock si possible
      return false;
    }
    this.ammo--;
    this.recoil = 1;
    if (this.ammo === 0) this.tryReload();
    return true;
  }

  // Recharge le chargeur depuis le stock (maxAmmo balles). Renvoie false si
  // le stock est vide -> plus de rechargement possible.
  tryReload() {
    if (this.reserve <= 0) return false;
    const n = Math.min(this.maxAmmo, this.reserve);
    this.ammo = n;
    this.reserve -= n;
    this.reloading = this.cfg.reloadTime;
    return true;
  }

  get isReloading() {
    return this.reloading > 0;
  }

  // Remise à zéro de l'arme (restart de la partie après un KO)
  reset() {
    this.ammo = this.maxAmmo;
    this.reserve = this.maxReserve;
    this.reloading = 0;
    this.recoil = 0;
    this.group.position.z = this.cfg.viewPos.z;
    this.group.rotation.x = 0;
  }

  update(delta) {
    // Recul du tir (ressort)
    this.recoil = Math.max(0, this.recoil - delta * 5);
    const r = this.recoil * this.recoil;
    this.group.position.z = this.cfg.viewPos.z + r * this.cfg.kick;
    this.group.rotation.x = r * 0.14;

    // Rechargement : l'arme plonge et le barillet tourne
    if (this.reloading > 0) {
      this.reloading -= delta;
      const t = 1 - Math.max(0, this.reloading) / this.cfg.reloadTime; // 0 -> 1
      this.group.rotation.x += Math.sin(t * Math.PI) * 0.55;
      if (this.barillet) this.barillet.rotation.x += delta * 14;
      if (this.reloading <= 0) {
        this.reloading = 0; // le chargeur a déjà été rempli dans tryReload()
      }
    }
  }
}
