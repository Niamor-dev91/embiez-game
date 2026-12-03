import * as THREE from 'three';

import { CONFIG } from '../config.js';

import { addOutline } from '../utils/Outline.js';

// Bazooka du joueur en view model FPS (attaché à la caméra), style XIII :
// long tube kaki + ogive orange + poignée. Acheté à la boutique (1000 €),
// 5 roquettes offertes, roquettes rechargeables à 100 € l'unité (touche T).

export class Bazooka {

  constructor(scene, camera) {
    this.camera = camera;
    this.cfg = CONFIG.weapon.bazooka;
    this.rockets = 0;   // roquettes en stock (0 tant que le bazooka n'est pas acheté)
    this.recoil = 0;    // 1 juste après un tir, redescend à 0
    this.group = this.buildMesh();
    camera.add(this.group);
    scene.add(camera); // la caméra doit être dans la scène pour voir le view model
  }

  buildMesh() {
    const c = this.cfg.colors;
    const g = new THREE.Group();
    const tube = new THREE.MeshLambertMaterial({ color: c.tube });
    const dark = new THREE.MeshLambertMaterial({ color: c.dark });
    const nose = new THREE.MeshLambertMaterial({ color: c.nose });
    const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, rz);
      g.add(m);
      return m;
    };
    // Tube long (axe Z, la bouche pointe vers -Z comme la caméra)
    add(new THREE.CylinderGeometry(0.055, 0.055, 0.85, 12), tube, 0, 0, -0.1, Math.PI / 2);
    // Embouts arrière (culasse) et bouche
    add(new THREE.CylinderGeometry(0.07, 0.07, 0.06, 12), dark, 0, 0, 0.33, Math.PI / 2);
    add(new THREE.CylinderGeometry(0.062, 0.055, 0.05, 12), dark, 0, 0, -0.45, Math.PI / 2);
    // Ogive orange à l'avant
    add(new THREE.ConeGeometry(0.055, 0.14, 12), nose, 0, 0, -0.59, -Math.PI / 2);
    // 4 ailerons à l'arrière
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      add(new THREE.BoxGeometry(0.012, 0.09, 0.09), dark,
        Math.cos(a) * 0.075, Math.sin(a) * 0.075, 0.3, 0, 0, -a);
    }
    // Poignée + détente sous le tube
    add(new THREE.BoxGeometry(0.035, 0.1, 0.05), dark, 0, -0.09, 0.05, 0.25);
    // Viseur simple au-dessus
    add(new THREE.BoxGeometry(0.015, 0.04, 0.03), dark, 0, 0.075, -0.15);
    addOutline(g, 1.07, c.outline);
    g.position.set(this.cfg.viewPos.x, this.cfg.viewPos.y, this.cfg.viewPos.z);
    g.rotation.y = -0.05;
    return g;
  }

  // Essaie de tirer : renvoie true si une roquette part (décrémentée ici)
  tryShoot() {
    if (this.rockets <= 0) return false;
    this.rockets--;
    this.recoil = 1;
    return true;
  }

  // Achat d'une roquette à la boutique (100 €) : +1 roquette, max maxRockets
  addRocket() {
    this.rockets = Math.min(this.rockets + 1, this.cfg.maxRockets);
    return this.rockets;
  }

  // Remise à zéro (restart après un KO : le bazooka n'est plus possédé)
  reset() {
    this.rockets = 0;
    this.recoil = 0;
    this.group.position.z = this.cfg.viewPos.z;
    this.group.rotation.x = 0;
  }

  update(delta) {
    // Recul du tir (ressort), comme le revolver mais plus violent
    this.recoil = Math.max(0, this.recoil - delta * 3.5);
    const r = this.recoil * this.recoil;
    this.group.position.z = this.cfg.viewPos.z + r * this.cfg.kick;
    this.group.rotation.x = r * 0.3;
  }
}
