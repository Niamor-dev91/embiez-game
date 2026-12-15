import * as THREE from 'three';

import { CONFIG } from '../config.js';
import { addOutline } from '../utils/Outline.js';
import { Car } from './Car.js';

// Infernus : supercar façon GTA Vice City (carrosserie basse en coin, capot
// plongeant, aileron arrière, prises d'air latérales, phares escamotables),
// garée devant la chapelle Sainte-Cécile. Pilotable comme la voiturette (E),
// mais 1,5x plus rapide (speedScale appliqué dans Car.update).
// L'avant de la voiture est +Z, comme pour Car.

export class Infernus extends Car {

  constructor(scene, ground, colliders, park) {
    super(scene, ground, colliders, park);
    this.label = "l'Infernus";
    this.type = 'car';
    this.speedScale = CONFIG.infernus.speedScale;
    this.interactDistance = CONFIG.vehicle.interactDistance;
    this.cameraDistance = CONFIG.vehicle.cameraDistance;
    this.cameraHeight = CONFIG.vehicle.cameraHeight;
  }

  createMesh() {
    const v = CONFIG.vehicle;
    const c = CONFIG.infernus.colors;
    this.hull = new THREE.Group();
    const bodyMat = new THREE.MeshLambertMaterial({ color: c.body });
    const glassMat = new THREE.MeshLambertMaterial({ color: c.glass });
    const darkMat = new THREE.MeshLambertMaterial({ color: c.dark });
    const box = (w, h, d, mat, x, y, z, rx = 0) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      m.rotation.x = rx;
      this.hull.add(m);
      return m;
    };

    // Châssis bas et large
    box(2.0, 0.4, 4.6, bodyMat, 0, 0.5, 0);
    // Capot en coin : nez plongeant vers l'avant
    box(1.9, 0.16, 1.7, bodyMat, 0, 0.78, 1.55, -0.28);
    // Lame avant basse
    box(2.0, 0.18, 0.35, darkMat, 0, 0.32, 2.32);
    // Aileron arrière sur 2 pieds
    box(0.12, 0.35, 0.3, darkMat, -0.7, 0.95, -2.05);
    box(0.12, 0.35, 0.3, darkMat, 0.7, 0.95, -2.05);
    box(2.1, 0.07, 0.55, bodyMat, 0, 1.15, -2.1);
    // Prises d'air latérales à l'arrière
    box(0.08, 0.22, 0.9, darkMat, -1.0, 0.62, -1.2);
    box(0.08, 0.22, 0.9, darkMat, 1.0, 0.62, -1.2);
    // Bande de feux arrière
    box(1.6, 0.12, 0.06, new THREE.MeshLambertMaterial({ color: c.tail }), 0, 0.68, -2.32);

    // Cabine vitrée basse + toit (cachés en vue conducteur FPV)
    this.cabinTop = new THREE.Group();
    const cabin = box(1.5, 0.42, 1.7, glassMat, 0, 1.0, -0.35);
    const roof = box(1.5, 0.08, 1.5, bodyMat, 0, 1.24, -0.35);
    for (const x of [-0.78, 0.78]) {
      this.cabinTop.add(box(0.06, 0.3, 1.5, bodyMat, x, 0.85, -0.35)); // bas : carrosserie
      this.cabinTop.add(box(0.06, 0.3, 1.5, glassMat, x, 1.12, -0.35)); // haut : vitre
    }
    this.cabinTop.add(cabin, roof);
    this.group.add(this.cabinTop);
    addOutline(this.cabinTop, 1.06, CONFIG.props.outlineColor);

    // Phares escamotables + Spot réel (allumé la nuit)
    this.headlights = [];
    const lightMat = new THREE.MeshLambertMaterial({ color: c.light });
    for (const x of [-0.62, 0.62]) {
      box(0.34, 0.1, 0.06, lightMat, x, 0.82, 2.38);
      const spot = new THREE.SpotLight(c.light, 0, 45, 0.5, 0.45, 1.4);
      spot.position.set(x, 0.85, 2.3);
      spot.target.position.set(x, 0.2, 14);
      this.group.add(spot, spot.target);
      this.headlights.push(spot);
    }

    addOutline(this.hull, 1.06, CONFIG.props.outlineColor);
    this.group.add(this.hull);

    // 4 roues (arrière plus larges)
    this.wheels = [];
    const wheelMat = new THREE.MeshLambertMaterial({ color: 0x181818 });
    for (const [x, z, w] of [[-0.95, 1.5, 0.32], [0.95, 1.5, 0.32], [-1.0, -1.5, 0.42], [1.0, -1.5, 0.42]]) {
      const wheelGeo = new THREE.CylinderGeometry(v.wheelRadius, v.wheelRadius, w, 10);
      wheelGeo.rotateZ(Math.PI / 2);
      const wh = new THREE.Mesh(wheelGeo, wheelMat);
      wh.position.set(x, v.wheelRadius, z);
      this.group.add(wh);
      this.wheels.push(wh);
    }

    // Volant au poste de conduite (reste visible en FPV, tourne avec la direction)
    this.steering = new THREE.Group();
    const steerMat = new THREE.MeshLambertMaterial({ color: c.dark });
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.032, 8, 20), steerMat);
    rim.rotation.x = Math.PI / 2 - 0.4;
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.09, 8), steerMat);
    const column = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.42, 8), steerMat);
    column.position.set(0, -0.16, -0.12);
    column.rotation.x = 0.4;
    this.steering.add(rim, hub, column);
    this.steering.position.set(0, 1.0, 0.35);
    addOutline(this.steering, 1.08, CONFIG.props.outlineColor);
    this.group.add(this.steering);
  }
}
