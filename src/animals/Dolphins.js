import * as THREE from 'three';

import { CONFIG } from '../config.js';
import { mulberry32 } from '../utils/random.js';

// Dauphins au large du port : toutes les ~2 minutes, un banc de 5 dauphins
// traverse la mer à 45-65 m de la côte (côté large du port), en formation
// lâche. Chaque dauphin saute 2-3 fois en arcs balistiques pendant la
// traversée (une cinquantaine de mètres), aileron dorsal qui émerge entre
// deux sauts, puis le banc disparaît et reviendra plus tard.
// Mêmes codes visuels que le reste du jeu (formes lisses + outline toon).

const shellMat = new THREE.MeshBasicMaterial({
  color: CONFIG.props.outlineColor,
  side: THREE.BackSide,
});
const mats = new Map();
const mat = (color) => {
  if (!mats.has(color)) mats.set(color, new THREE.MeshLambertMaterial({ color }));
  return mats.get(color);
};
// ajoute le mesh + sa coque outline toon au parent
const add = (parent, mesh, k = 1.12) => {
  const shell = new THREE.Mesh(mesh.geometry, shellMat);
  shell.position.copy(mesh.position);
  shell.rotation.copy(mesh.rotation);
  shell.scale.copy(mesh.scale).multiplyScalar(k);
  parent.add(mesh, shell);
  return mesh;
};

// Corps d'un dauphin : capsule hydrodynamique, rostre, ventre clair,
// aileron dorsal, pectorales, queue aplatie. Avant vers +Z.
function buildDolphin(rand) {
  const BODY = 0x607d92; // gris-bleu
  const FIN = 0x4e6a80; // nageoires plus sombres
  const BELLY = 0xd6dee2; // ventre clair
  const g = new THREE.Group();
  g.rotation.order = 'YXZ'; // lacet d'abord, then tangage local (sauts)

  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.45, 6, 12), mat(BODY));
  body.rotation.x = Math.PI / 2;
  add(g, body, 1.12);
  // rostre (museau allongé)
  const snout = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.2, 10), mat(BODY));
  snout.rotation.x = Math.PI / 2;
  snout.position.set(0, -0.01, 0.4);
  add(g, snout, 1.14);
  // ventre clair
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 10), mat(BELLY));
  belly.scale.set(1.05, 0.6, 3);
  belly.position.set(0, -0.03, 0.02);
  add(g, belly, 1.08);
  // aileron dorsal incliné vers l'arrière
  const dorsal = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.17, 6), mat(FIN));
  dorsal.scale.set(0.35, 1, 1);
  dorsal.rotation.x = -0.35;
  dorsal.position.set(0, 0.16, 0.02);
  add(g, dorsal, 1.14);
  // pectorales
  for (const sx of [-1, 1]) {
    const fin = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.13, 6), mat(FIN));
    fin.scale.set(1, 1, 0.35);
    fin.rotation.z = sx * 1.1;
    fin.rotation.x = 0.4;
    fin.position.set(sx * 0.09, -0.03, 0.12);
    add(g, fin, 1.14);
  }
  // queue (fluke) aplatie
  const tail = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), mat(FIN));
  tail.scale.set(1.9, 0.25, 1.1);
  tail.position.set(0, 0.01, -0.34);
  add(g, tail, 1.14);
  // yeux
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x101018 });
  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 8), eyeMat);
    eye.position.set(sx * 0.055, 0.03, 0.22);
    g.add(eye);
  }
  g.scale.setScalar(1.1 + rand() * 0.15);
  return g;
}

export class DolphinPod {
  constructor(scene, ground) {
    this.ground = ground;
    this.rand = mulberry32(20250701);
    this.group = new THREE.Group();
    this.group.visible = false;
    this.dolphins = [];
    const c = CONFIG.dolphins;
    // formation lâche : le meneur devant, les autres en V derrière
    const lateral = [0, 2.6, -2.6, 5.2, -5.2];
    const delay = [0, 0.7, 1.4, 1.0, 1.8];
    for (let i = 0; i < c.count; i++) {
      const d = { group: buildDolphin(this.rand), phase: this.rand() * 10 };
      d.group.visible = false;
      d.lat = lateral[i % lateral.length] + (this.rand() - 0.5);
      d.delay = delay[i % delay.length] + this.rand() * 0.4;
      this.dolphins.push(d);
      this.group.add(d.group);
    }
    scene.add(this.group);
    this.state = 'wait';
    this.timer = c.minDelay * (0.1 + this.rand() * 0.2); // première passe rapide
  }

  reset() {
    this.state = 'wait';
    const c = CONFIG.dolphins;
    this.timer = c.minDelay * (0.1 + this.rand() * 0.2);
    this.group.visible = false;
    for (const d of this.dolphins) d.group.visible = false;
  }

  // Trouve un trajet au large du port : on s'éloigne du quai jusqu'à l'eau
  // puis 45-65 m de plus ; le trajet longe la côte à cette distance.
  planRun() {
    const c = CONFIG.dolphins;
    const sp = CONFIG.player.spawn;
    // direction centre de l'île -> port, prolongée vers le large
    let dx = sp.x, dz = sp.z;
    const n = Math.hypot(dx, dz) || 1;
    dx /= n; dz /= n;
    // distance du quai à l'eau libre (on saute les pontons, ~25 m)
    let coast = null;
    for (let d = 25; d <= 250; d += 5) {
      if (this.ground.heightAt(sp.x + dx * d, sp.z + dz * d) < 0.5) { coast = d; break; }
    }
    if (coast === null) coast = 60;
    const water = (x, z) => this.ground.heightAt(x, z) < 0.5;
    for (let attempt = 0; attempt < 10; attempt++) {
      const off = coast + c.minOffshore + this.rand() * (c.maxOffshore - c.minOffshore);
      const along = (this.rand() * 2 - 1) * 35; // décalage le long de la côte
      const L = 45 + this.rand() * 20; // longueur de la traversée (m)
      // perpendiculaire = le long de la côte ; sens de passage aléatoire
      const side = this.rand() < 0.5 ? 1 : -1;
      const px = -dz * side;
      const pz = dx * side;
      const cx = sp.x + dx * off - dz * along;
      const cz = sp.z + dz * off + dx * along;
      const sx = cx - px * L / 2;
      const sz = cz - pz * L / 2;
      const ex = cx + px * L / 2;
      const ez = cz + pz * L / 2;
      // le trajet doit rester en mer (départ, milieu, arrivée)
      if (!water(sx, sz) || !water(ex, ez) || !water((sx + ex) / 2, (sz + ez) / 2)) continue;
      this.start = { x: sx, z: sz };
      this.dirVec = { x: px, z: pz };
      this.L = L;
      this.speed = c.speed * (0.9 + this.rand() * 0.2);
      this.t = 0;
      // chaque dauphin saute 2-3 fois, répartis sur la traversée
      for (const d of this.dolphins) {
        const nj = 2 + (this.rand() < 0.5 ? 1 : 0);
        d.jumps = [];
        for (let j = 0; j < nj; j++) {
          const s0 = this.L * (0.15 + (0.65 * j) / Math.max(1, nj - 1)) + (this.rand() * 2 - 1) * 3;
          const len = 5 + this.rand() * 3;
          d.jumps.push({
            s0: Math.max(2, Math.min(this.L - len - 2, s0)),
            s1: Math.max(2, Math.min(this.L - len - 2, s0)) + len,
            peak: 1.6 + this.rand() * 0.9,
          });
        }
      }
      // durée totale : le dernier dauphin (le plus retardé) doit finir
      let maxDelay = 0;
      for (const d of this.dolphins) maxDelay = Math.max(maxDelay, d.delay);
      this.totalT = maxDelay + L / this.speed + 1;
      this.state = 'run';
      this.group.visible = true;
      return true;
    }
    return false;
  }

  update(delta) {
    if (this.state === 'wait') {
      this.timer -= delta;
      if (this.timer <= 0) {
        if (!this.planRun()) this.timer = 10; // réessaie dans 10 s
      }
      return;
    }

    // traversée du banc
    this.t += delta;
    const yaw = Math.atan2(this.dirVec.x, this.dirVec.z);
    for (const d of this.dolphins) {
      const s = this.speed * (this.t - d.delay);
      if (s < -0.5 || s > this.L + 0.5) {
        d.group.visible = false;
        continue;
      }
      // position le long du trajet + écart latéral de la formation
      const x = this.start.x + this.dirVec.x * s - this.dirVec.z * d.lat;
      const z = this.start.z + this.dirVec.z * s + this.dirVec.x * d.lat;
      // saut en cours ? sinon nage en surface (aileron qui émerge)
      let jump = null;
      for (const jp of d.jumps) {
        if (s >= jp.s0 && s <= jp.s1) { jump = jp; break; }
      }
      let y, pitch;
      if (jump) {
        const p = (s - jump.s0) / (jump.s1 - jump.s0);
        y = -0.24 + 4 * jump.peak * p * (1 - p); // arc balistique
        const slope = (4 * jump.peak * (1 - 2 * p)) / (jump.s1 - jump.s0);
        pitch = -Math.atan(slope); // monte : nez en l'air ; retombe : piqué
      } else {
        y = -0.24 + Math.sin(this.t * 2.5 + d.phase) * 0.06;
        pitch = Math.sin(this.t * 2 + d.phase) * 0.07;
      }
      d.group.visible = true;
      d.group.position.set(x, y, z);
      d.group.rotation.set(pitch, yaw, 0);
    }

    // le dernier dauphin est arrivé : le banc s'efface, reviendra dans ~2 min
    if (this.t >= this.totalT) {
      this.state = 'wait';
      this.group.visible = false;
      for (const d of this.dolphins) d.group.visible = false;
      const c = CONFIG.dolphins;
      this.timer = c.minDelay + this.rand() * (c.maxDelay - c.minDelay);
    }
  }
}
