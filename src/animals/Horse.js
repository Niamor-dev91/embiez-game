import * as THREE from 'three';

import { CONFIG } from '../config.js';
import { mulberry32 } from '../utils/random.js';
import { resolveCollisions } from '../utils/Collisions.js';
import osmData from '../world/data/embiez-osm.js';

// Chevaux qui se baladent dans un champ (zone verte sans arbres) au milieu
// de l'île, sur un petit circuit en forme de 8 (lemniscate de Bernoulli) avec
// un peu de bruit aléatoire : pattern répétitif mais pas parfaitement régulier.

// point dans un polygone (ray casting)
function pointInPoly(x, z, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0], zi = pts[i][1], xj = pts[j][0], zj = pts[j][1];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

// distance point -> polyligne
function distToPolyline(x, z, pts) {
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const ax = pts[i][0], az = pts[i][1], bx = pts[i + 1][0], bz = pts[i + 1][1];
    const abx = bx - ax, abz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * abx + (z - az) * abz) / (abx * abx + abz * abz || 1)));
    best = Math.min(best, Math.hypot(x - (ax + abx * t), z - (az + abz * t)));
  }
  return best;
}

// Cherche un champ : terre, plat, hors forêt/arbre/bâtiment/route, à
// fieldMinDist..fieldMaxDist du spawn ("au milieu de l'île"). Renvoie {x, z, r}.
export function findField(ground, avoid = []) { // avoid = [{x, z, r}] zones à éviter (terrains de tennis)
  const sp = CONFIG.player.spawn;
  const f = CONFIG.animals;
  const bCenters = osmData.buildings.map(b => {
    let cx = 0, cz = 0;
    for (const p of b.points) { cx += p[0]; cz += p[1]; }
    return { x: cx / b.points.length, z: cz / b.points.length };
  });
  let best = null, bestScore = -1;
  for (let x = -700; x <= 700; x += 20) {
    for (let z = -700; z <= 700; z += 20) {
      const d = Math.hypot(x - sp.x, z - sp.z);
      if (d < f.fieldMinDist || d > f.fieldMaxDist) continue;
      const h = ground.heightAt(x, z);
      if (h < 1) continue; // que de la terre
      // pente faible dans un rayon de 20 m
      let mn = h, mx = h;
      for (let a = 0; a < Math.PI * 2; a += 0.6) {
        const hh = ground.heightAt(x + Math.cos(a) * 20, z + Math.sin(a) * 20);
        if (hh > 0.5) { if (hh < mn) mn = hh; if (hh > mx) mx = hh; }
      }
      if (mx - mn > 2.5) continue; // trop en pente
      if (osmData.forests.some(poly => pointInPoly(x, z, poly.points))) continue;
      if (osmData.trees.some(t => Math.hypot(t.x - x, t.z - z) < 15)) continue;
      if ((osmData.surfaces || []).some(s => s.kind === 'vineyard' && pointInPoly(x, z, s.points))) continue; // pas dans les vignes
      if (bCenters.some(b => Math.hypot(b.x - x, b.z - z) < 20)) continue;
      if (osmData.roads.some(r => distToPolyline(x, z, r.points) < 12)) continue;
      if (avoid.some(v => Math.hypot(v.x - x, v.z - z) < v.r + f.fieldRadius + 10)) continue; // pas sur les courts de tennis
      // score : plat + proche du milieu de l'anneau
      const score = (2.5 - (mx - mn)) * 10 - Math.abs(d - (f.fieldMinDist + f.fieldMaxDist) / 2) / 50;
      if (score > bestScore) { bestScore = score; best = { x, z, r: f.fieldRadius }; }
    }
  }
  return best;
}

export class Horse {

  constructor(scene, ground, field, seed, colliders = []) {
    this.ground = ground;
    this.colliders = colliders; // ne traverse pas les bâtiments / grillages
    this.rand = mulberry32(seed);
    // robe selon le seed (bai, alezan brûlé, noir, gris) avec crins assortis
    const coats = [
      { body: 0x8a5424, mane: 0x1c130c, muzzle: 0x3a2a1e }, // bai : crins noirs
      { body: 0xa96a30, mane: 0x7a3c16, muzzle: 0x5a3014 }, // alezan brûlé
      { body: 0x2a2019, mane: 0x15100c, muzzle: 0x1e1712 }, // noir
      { body: 0xb6b0a4, mane: 0x6a6560, muzzle: 0x8c867c }, // gris
    ];
    const c = coats[seed % coats.length];
    const hoof = 0x1a1410;

    this.group = new THREE.Group();
    const mats = new Map();
    const mat = (color) => {
      if (!mats.has(color)) mats.set(color, new THREE.MeshLambertMaterial({ color }));
      return mats.get(color);
    };
    // outline toon (même style que les PNJ) : coque noire en BackSide
    const shellMat = new THREE.MeshBasicMaterial({
      color: CONFIG.props.outlineColor,
      side: THREE.BackSide,
    });
    const add = (parent, mesh, k = 1.08) => {
      const shell = new THREE.Mesh(mesh.geometry, shellMat);
      shell.position.copy(mesh.position);
      shell.rotation.copy(mesh.rotation);
      shell.scale.copy(mesh.scale).multiplyScalar(k);
      parent.add(mesh, shell);
      return mesh;
    };

    // corps : capsule allongée + poitrail et arrière-train rebondis (formes lisses)
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.36, 0.9, 6, 16), mat(c.body));
    body.rotation.x = Math.PI / 2;
    body.position.y = 1.06;
    add(this.group, body, 1.06);
    const chest = new THREE.Mesh(new THREE.SphereGeometry(0.34, 16, 12), mat(c.body));
    chest.position.set(0, 1.1, 0.55);
    add(this.group, chest, 1.07);
    const rump = new THREE.Mesh(new THREE.SphereGeometry(0.37, 16, 12), mat(c.body));
    rump.position.set(0, 1.07, -0.6);
    add(this.group, rump, 1.07);

    // cou : pivot à l'épaule (animé quand le cheval broute), penché vers l'avant
    this.neck = new THREE.Group();
    this.neck.position.set(0, 1.38, 0.62);
    this.neck.rotation.x = 0.55;
    this.group.add(this.neck);
    const neckMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.3, 0.9, 12), mat(c.body));
    neckMesh.position.y = 0.42;
    add(this.neck, neckMesh, 1.1);
    // crinière : mèches lisses (boules aplaties) le long du dessus du cou
    for (let i = 0; i < 7; i++) {
      const t = i / 6;
      const strand = new THREE.Mesh(new THREE.SphereGeometry(0.1 - t * 0.03, 12, 10), mat(c.mane));
      strand.scale.set(0.45, 1.2, 1);
      strand.position.set(0, 0.16 + t * 0.68, -0.24 + t * 0.12);
      add(this.neck, strand, 1.12);
    }

    // tête au bout du cou, tout en formes arrondies (style dessin animé) :
    // crâne, joues, chanfrein, museau, narines, liste blanche, yeux, oreilles
    this.head = new THREE.Group();
    this.head.position.set(0, 0.88, 0.02);
    this.neck.add(this.head);
    // crâne : boule allongée vers l'arrière
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.17, 14, 12), mat(c.body));
    skull.scale.set(0.85, 1.0, 1.35);
    skull.position.set(0, 0.03, -0.02);
    add(this.head, skull, 1.09);
    // joues (arcades jugales) : élargissent la tête sous les yeux
    for (const sx of [-1, 1]) {
      const jowl = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 10), mat(c.body));
      jowl.scale.set(0.6, 0.9, 1.2);
      jowl.position.set(sx * 0.13, -0.1, 0.0);
      add(this.head, jowl, 1.12);
    }
    // chanfrein : capsule lisse vers l'avant, légèrement busquée
    const face = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.18, 4, 10), mat(c.body));
    face.rotation.x = Math.PI / 2 + 0.06;
    face.position.set(0, -0.02, 0.26);
    add(this.head, face, 1.11);
    // museau : boule allongée descendante
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.095, 12, 10), mat(c.muzzle));
    nose.scale.set(0.85, 0.75, 1.35);
    nose.position.set(0, -0.08, 0.4);
    add(this.head, nose, 1.13);
    // narines (deux points sombres sur le devant du museau)
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x101018 });
    for (const sx of [-0.045, 0.045]) {
      const nostril = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 8), eyeMat);
      nostril.position.set(sx, -0.1, 0.52);
      this.head.add(nostril);
    }
    if (seed % 2 === 0) {
      // liste blanche : bande lisse qui dépasse du chanfrein (une robe sur deux)
      const blaze = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 10), mat(0xe8e2d8));
      blaze.scale.set(0.6, 1.3, 2.8);
      blaze.position.set(0, 0.03, 0.26);
      add(this.head, blaze, 1.18);
    }
    // yeux : hauts, reculés près des oreilles et SUR LES CÔTÉS du crâne
    // (bien saillants — un cheval ne voit pas du bout du nez)
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 10), eyeMat);
      eye.position.set(sx * 0.15, 0.13, -0.02);
      this.head.add(eye);
    }
    for (const sx of [-0.08, 0.08]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.18, 10), mat(c.body));
      ear.position.set(sx, 0.28, -0.08);
      ear.rotation.z = sx > 0 ? -0.15 : 0.15;
      add(this.head, ear, 1.2);
    }
    // toupet : boule aplatie sur le front
    const forelock = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 10), mat(c.mane));
    forelock.scale.set(0.8, 1.1, 0.8);
    forelock.position.set(0, 0.27, 0.08);
    add(this.head, forelock, 1.16);

    // queue : pivot au haut de la croupe, mèches qui retombent vers l'arrière
    this.tail = new THREE.Group();
    this.tail.position.set(0, 1.3, -0.88);
    this.tail.rotation.x = 0.45;
    this.group.add(this.tail);
    for (const [ox, rz] of [[-0.05, 0.16], [0, 0], [0.05, -0.16]]) {
      const strand = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.02, 0.78, 8), mat(c.mane));
      strand.position.set(ox, -0.36, ox * 1.5);
      strand.rotation.z = rz;
      add(this.tail, strand, 1.18);
    }

    // 4 pattes en 2 segments (pivot hanche + genou) avec sabot, pour la marche
    this.legs = [];
    const legPos = [[-0.24, 0.62], [0.24, 0.62], [-0.24, -0.6], [0.24, -0.6]];
    for (const [lx, lz] of legPos) {
      const hip = new THREE.Group();
      hip.position.set(lx, 1.02, lz);
      // cuisse : capsule lisse
      const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.33, 4, 10), mat(c.body));
      upper.position.y = -0.25;
      add(hip, upper, 1.1);
      const knee = new THREE.Group();
      knee.position.y = -0.5;
      hip.add(knee);
      // canon : cylindre effilé lisse
      const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 0.42, 10), mat(c.body));
      lower.position.y = -0.2;
      add(knee, lower, 1.14);
      const hoofMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.12, 10), mat(hoof));
      hoofMesh.position.y = -0.46;
      add(knee, hoofMesh, 1.22);
      if (seed % 2 === 1) {
        // balzanes blanches au-dessus du sabot (une robe sur deux)
        const sock = new THREE.Mesh(new THREE.CylinderGeometry(0.066, 0.07, 0.14, 10), mat(0xe8e2d8));
        sock.position.y = -0.34;
        add(knee, sock, 1.17);
      }
      this.legs.push({ hip, knee });
      this.group.add(hip);
    }
    // légère variation de taille d'un cheval à l'autre
    this.group.scale.setScalar(0.92 + this.rand() * 0.18);
    scene.add(this.group);

    // --- Circuit en 8 (lemniscate de Bernoulli) autour du champ + bruit seeded ---
    this.field = field;
    const a = field.r * 0.8;
    const n = 24;
    this.wps = [];
    for (let k = 0; k < n; k++) {
      const t = (k / n) * Math.PI * 2;
      const s2 = Math.sin(t) * Math.sin(t);
      const lx = (a * Math.cos(t)) / (1 + s2);
      const lz = (a * Math.sin(t) * Math.cos(t)) / (1 + s2);
      this.wps.push({
        x: field.x + lx + (this.rand() * 2 - 1) * 1.5, // bruit : pas un 8 parfait
        z: field.z + lz + (this.rand() * 2 - 1) * 1.5,
      });
    }
    this.wpIndex = Math.floor(this.rand() * n);
    this.speed = 0;
    this.walkPhase = this.rand() * 10;
    this.pauseTimer = 0; // le cheval s'arrête parfois (broute)
    this.pauseWait = 5 + this.rand() * 12;
    const p0 = this.wps[this.wpIndex];
    this.group.position.set(p0.x, ground.heightAt(p0.x, p0.z), p0.z);
    this.group.rotation.y = this.rand() * Math.PI * 2;
  }

  reset() {
    const p0 = this.wps[0];
    this.wpIndex = 0;
    this.group.position.set(p0.x, this.ground.heightAt(p0.x, p0.z), p0.z);
  }

  update(delta) {
    const f = CONFIG.animals;
    // pause aléatoire (broute) de temps en temps
    if (this.pauseTimer > 0) {
      this.pauseTimer -= delta;
      this.speed = Math.max(0, this.speed - 6 * delta);
    } else {
      this.pauseWait -= delta;
      if (this.pauseWait <= 0) {
        this.pauseTimer = 2 + this.rand() * 3;
        this.pauseWait = 6 + this.rand() * 14;
      }
      this.speed = Math.min(f.speed, this.speed + 3 * delta);
    }
    // avance vers le waypoint courant
    const wp = this.wps[this.wpIndex];
    const pos = this.group.position;
    const dx = wp.x - pos.x, dz = wp.z - pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 1.2) {
      this.wpIndex = (this.wpIndex + 1) % this.wps.length;
    } else if (this.speed > 0.05) {
      pos.x += (dx / dist) * this.speed * delta;
      pos.z += (dz / dist) * this.speed * delta;
      // le cheval tourne vers sa direction de déplacement
      const targetYaw = Math.atan2(dx, dz);
      let diff = targetYaw - this.group.rotation.y;
      while (diff > Math.PI) diff -= 2 * Math.PI;
      while (diff < -Math.PI) diff += 2 * Math.PI;
      this.group.rotation.y += diff * Math.min(1, 6 * delta);
    }
    pos.y = this.ground.heightAt(pos.x, pos.z);
    // ne traverse pas les bâtiments / grillages / troncs
    resolveCollisions(pos, 0.55, this.colliders);
    // animation de marche : diagonales en opposition, genou qui plie au
    // passage de la jambe, tête qui broute pendant les pauses, queue qui
    // chasse les mouches et léger cabotage du corps
    this.walkPhase += this.speed * delta * 3.2;
    const swing = Math.min(1, this.speed);
    const sw = Math.sin(this.walkPhase) * 0.42 * swing;
    for (let i = 0; i < 4; i++) {
      const leg = this.legs[i];
      const s = i === 0 || i === 3 ? sw : -sw; // diagonal (0,3) vs (1,2)
      leg.hip.rotation.x = s;
      leg.knee.rotation.x = Math.max(0, -s) * 0.85; // plie quand la jambe avance
    }
    // broute : le cou descend vers l'herbe pendant la pause (transition douce)
    this.graze = (this.graze || 0) + ((this.pauseTimer > 0 ? 1 : 0) - (this.graze || 0)) * Math.min(1, 4 * delta);
    this.neck.rotation.x = 0.55 + this.graze * 2.2 + Math.sin(this.walkPhase * 0.5) * 0.05;
    this.head.rotation.x = -this.graze * 0.8; // la tête se plie au niveau de la nuque
    this.tail.rotation.z = Math.sin(this.walkPhase * 0.7) * 0.3;
    this.tail.rotation.y = Math.sin(this.walkPhase * 0.9) * 0.12;
    // cabotage du corps au pas
    this.group.position.y = pos.y + Math.abs(Math.sin(this.walkPhase)) * 0.035 * swing;
  }
}
