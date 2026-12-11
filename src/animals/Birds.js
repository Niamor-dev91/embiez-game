import * as THREE from 'three';

import { CONFIG } from '../config.js';
import { mulberry32 } from '../utils/random.js';
import { resolveCollisions, pointBlocked } from '../utils/Collisions.js';
import osmData from '../world/data/embiez-osm.js';

// Oiseaux de l'île, mêmes codes visuels que le reste du jeu (formes lisses
// + outline toon noir) :
//   - Gull       : goélands qui errrent au-dessus du port et de la côte
//                  (waypoints aléatoires, battements et planés) et qui se
//                  posent de temps en temps sur l'eau, un ponton ou la plage
//   - Pigeon     : pigeons qui picorent près des maisons, s'envolent quand
//                  le joueur approche et font parfois un petit vol spontané
//   - Cormorant  : cormorans perchés sur les rochers qui font sécher leurs
//                  ailes, et qui partent parfois voler au-dessus de la mer
//                  avant de revenir se poser sur leur rocher
// createBirds(scene, ground) construit tout le petit monde ailé.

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

// Petit oiseau générique : corps capsule le long de +Z, tête (pivot), bec,
// yeux, ailes pivotantes (battement en rotation.z), queue, pattes optionnelles.
// Renvoie { group, head, wingL, wingR }.
function buildBird(o) {
  const g = new THREE.Group();

  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.24, 4, 10), mat(o.body));
  body.rotation.x = Math.PI / 2;
  add(g, body, 1.14);

  // tête (pivot pour picorer / regarder autour) + cou optionnel (cormoran)
  const neckLen = o.neck || 0;
  if (neckLen > 0) {
    const neck = new THREE.Mesh(new THREE.CapsuleGeometry(0.026, neckLen, 4, 8), mat(o.body));
    neck.rotation.x = -0.35;
    neck.position.set(0, 0.04 + neckLen * 0.45, 0.18);
    add(g, neck, 1.14);
  }
  const head = new THREE.Group();
  head.position.set(0, 0.05 + neckLen * 0.85, 0.21 + neckLen * 0.5);
  g.add(head);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 8), mat(o.head));
  add(head, skull, 1.14);
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.018, o.beakLen, 8), mat(o.beak));
  beak.rotation.x = Math.PI / 2; // pointe vers +Z
  beak.position.set(0, -0.005, 0.06 + o.beakLen / 2);
  add(head, beak, 1.16);
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x101018 });
  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.011, 6, 6), eyeMat);
    eye.position.set(sx * 0.04, 0.02, 0.045);
    head.add(eye);
  }
  if (o.cheeks) {
    // joues blanches (cormorans adultes)
    for (const sx of [-1, 1]) {
      const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 8), mat(o.cheeks));
      cheek.scale.set(0.5, 0.8, 1);
      cheek.position.set(sx * 0.048, 0.005, 0.02);
      head.add(cheek);
    }
  }

  // ailes : pivot à l'épaule, capsule aplatie le long de X + extrémité colorée
  const mkWing = (side) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.055, 0.04, -0.02);
    const wing = new THREE.Mesh(new THREE.CapsuleGeometry(0.03, o.wingLen - 0.06, 4, 10), mat(o.wing));
    wing.rotation.z = Math.PI / 2; // couchée le long de X
    wing.scale.set(0.4, 1, 1); // aplatie à la verticale (local x -> monde y)
    wing.position.x = side * o.wingLen / 2;
    add(pivot, wing, 1.14);
    if (o.tip) {
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.038, 8, 8), mat(o.tip));
      tip.scale.set(0.4, 0.32, 1.1);
      tip.position.x = side * (o.wingLen - 0.05);
      add(pivot, tip, 1.16);
    }
    g.add(pivot);
    return pivot;
  };
  const wingL = mkWing(-1);
  const wingR = mkWing(1);

  // queue aplatie + pattes optionnelles
  const tail = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), mat(o.tail || o.body));
  tail.scale.set(0.7, 0.35, 2.2);
  tail.position.set(0, 0.02, -0.24);
  add(g, tail, 1.14);
  if (o.legs) {
    for (const sx of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.09, 6), mat(o.legs));
      leg.position.set(sx * 0.03, -0.09, -0.03);
      g.add(leg);
      const foot = new THREE.Mesh(new THREE.SphereGeometry(0.02, 6, 6), mat(o.legs));
      foot.scale.set(0.6, 0.3, 1.4);
      foot.position.set(sx * 0.03, -0.135, 0);
      g.add(foot);
    }
  }
  if (o.neckPatch) {
    // reflet vert du cou du pigeon
    const patch = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), mat(o.neckPatch));
    patch.scale.set(0.9, 0.8, 0.8);
    patch.position.set(0, 0.03, 0.12);
    add(g, patch, 1.12);
  }

  g.scale.setScalar(o.size);
  return { group: g, head, wingL, wingR };
}

// pose d'ailes : f > 0 = ailes levées (battement), ~0.12 = repliées/plané
function setWings(bird, f) {
  bird.wingL.rotation.z = -f;
  bird.wingR.rotation.z = f;
}

// pilotage : tourne progressivement vers la cible et avance tout droit.
// Renvoie la distance horizontale restante.
function steer(group, target, speed, turn, delta) {
  const pos = group.position;
  const dx = target.x - pos.x;
  const dz = target.z - pos.z;
  const dist = Math.hypot(dx, dz);
  const targetYaw = Math.atan2(dx, dz);
  let diff = targetYaw - group.rotation.y;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  const step = Math.max(-turn * delta, Math.min(turn * delta, diff));
  group.rotation.y += step;
  pos.x += Math.sin(group.rotation.y) * speed * delta;
  pos.z += Math.cos(group.rotation.y) * speed * delta;
  return { dist, turn: diff };
}

// ====================================================================
// Goélands : errance aléatoire au-dessus du port et de la côte, avec
// posés occasionnels sur l'eau, les pontons ou la plage
// ====================================================================
export class Gull {
  constructor(scene, ground, center, rand, colliders = []) {
    this.ground = ground;
    this.rand = rand;
    this.home = center;
    this.colliders = colliders; // les posés évitent l'intérieur des bâtiments
    this.cruise = 10 + rand() * 18; // altitude de croisière (m)
    this.speed = 6.5 + rand() * 2.5;
    this.phase = rand() * 10;
    this.flapDur = 0.8 + rand() * 0.6;
    this.glideDur = 1.4 + rand() * 2;
    this.flapPhase = rand() * 10;
    this.flap = 0.2;
    this.pets = null; // renseigné par Game : les chats/chiens qui l'effraient
    this.bird = buildBird({
      body: 0xf2f2ee, head: 0xf2f2ee, beak: 0xe8b820, beakLen: 0.09,
      wing: 0xc8ccd0, tip: 0x3a3e44, tail: 0xd8dce0, size: 1,
      wingLen: 0.5,
    });
    this.group = this.bird.group;
    // états : fly (errance) > land (approche du posé) > float (posé) > up (remontée)
    this.state = 'fly';
    this.stuckT = 0;      // temps passé collée à un mur (-> nouveau cap)
    this.landTimer = 8 + rand() * 22; // première pause un peu anticipée
    this.group.position.set(center.x, this.cruise, center.z);
    this.wp = this.pickWp();
    scene.add(this.group);
  }

  // waypoint de vol : autour du port/côte, altitude variée.
  // JAMAIS dans un bâtiment (sinon la mouette fonce dans le mur et s'y bloque).
  pickWp() {
    for (let i = 0; i < 10; i++) {
      const a = this.rand() * Math.PI * 2;
      const d = 12 + this.rand() * 55;
      const near = this.rand() < 0.35; // parfois près de la maison
      const x = this.home.x + Math.cos(a) * (near ? d * 0.4 : d);
      const z = this.home.z + Math.sin(a) * (near ? d * 0.4 : d);
      if (pointBlocked(x, z, this.colliders, 0.6)) continue;
      return { x, z, y: this.cruise + (this.rand() * 2 - 1) * 4 };
    }
    return { x: this.home.x, z: this.home.z, y: this.cruise + 6 }; // repli dégagé
  }

  // spot où se poser : l'eau (il flotte), un ponton ou la plage, jamais
  // dans un bâtiment ni un grillage
  pickLandingSpot() {
    const pos = this.group.position;
    for (let i = 0; i < 12; i++) {
      const a = this.rand() * Math.PI * 2;
      const d = 15 + this.rand() * 55;
      const x = pos.x + Math.cos(a) * d;
      const z = pos.z + Math.sin(a) * d;
      if (pointBlocked(x, z, this.colliders, 0.4)) continue;
      const h = this.ground.heightAt(x, z);
      if (h <= 0.1) return { x, z, y: 0.16, water: true }; // flotte sur la mer
      if (h < 2) return { x, z, y: h + 0.09, water: false }; // ponton / plage / rocher bas
    }
    return null;
  }

  // remonte en altitude (fin d'un posé, ou peur d'un chat/du chien)
  takeoff() {
    this.state = 'up';
    this.wp = this.pickWp();
    this.wp.y = Math.max(this.wp.y, this.cruise);
  }

  reset() {
    this.state = 'fly';
    this.landTimer = 8 + this.rand() * 22;
    this.wp = this.pickWp();
    this.group.position.set(this.wp.x, this.cruise, this.wp.z);
  }

  update(delta) {
    this.phase += delta;
    const pos = this.group.position;

    if (this.state === 'float') {
      // posé : flotte/se repose, ailes repliées, regarde autour
      this.floatT -= delta;
      // un chat ou un chien approche du ponton : il décolle
      if (this.pets && !this.spot.water) {
        for (const pet of this.pets) {
          const p = pet.group.position;
          if (Math.hypot(pos.x - p.x, pos.z - p.z) < 6) {
            this.takeoff();
            return;
          }
        }
      }
      pos.y = this.spot.y + Math.sin(this.phase * 1.4) * (this.spot.water ? 0.05 : 0);
      this.group.rotation.z = Math.sin(this.phase * 0.9) * 0.08; // tangage
      this.bird.head.rotation.y = Math.sin(this.phase * 0.7) * 0.7;
      this.bird.head.rotation.x = Math.sin(this.phase * 0.4) * 0.2;
      setWings(this.bird, 0.06);
      if (this.floatT <= 0) this.takeoff();
      return;
    }

    if (this.state === 'land') {
      // descente vers le spot : battements réguliers, léger piqué
      const s = steer(this.group, this.spot, 3.2, 1.4, delta);
      pos.y += (this.spot.y - pos.y) * Math.min(1, 1.1 * delta);
      this.group.rotation.z = Math.max(-0.5, Math.min(0.5, -s.turn * 0.5));
      this.group.rotation.x = 0.15;
      this.flapPhase += delta * 14;
      setWings(this.bird, 0.4 + Math.sin(this.flapPhase) * 0.45);
      // il contourne les bâtiments au lieu de les traverser (toute altitude)
      resolveCollisions(pos, 0.25, this.colliders);
      if (s.dist < 1.6 && Math.abs(pos.y - this.spot.y) < 0.25) {
        this.state = 'float';
        this.floatT = 5 + this.rand() * 9;
        this.group.rotation.x = 0;
        this.bird.head.rotation.x = 0;
      }
      return;
    }

    if (this.state === 'up') {
      // remontée en altitude après le posé
      const s = steer(this.group, this.wp, this.speed, 1.2, delta);
      resolveCollisions(pos, 0.3, this.colliders); // jamais dans un mur
      pos.y = Math.min(this.wp.y, pos.y + 2.6 * delta);
      this.group.rotation.z = Math.max(-0.5, Math.min(0.5, -s.turn * 0.5));
      this.group.rotation.x = -0.12;
      this.flapPhase += delta * 18;
      setWings(this.bird, 0.35 + Math.sin(this.flapPhase) * 0.55);
      if (pos.y >= this.wp.y - 1) {
        this.state = 'fly';
        this.group.rotation.x = 0;
      }
      return;
    }

    // errance : virages bancaires, battements entrecoupés de planés
    const s = steer(this.group, this.wp, this.speed, 0.9, delta);
    // jamais dans un mur : on glisse le long des façades ; si on reste
    // coincée contre un bâtiment, on prend un nouveau waypoint
    if (resolveCollisions(pos, 0.3, this.colliders)) {
      this.stuckT += delta;
      if (this.stuckT > 1.5) { this.wp = this.pickWp(); this.stuckT = 0; }
    } else this.stuckT = 0;
    pos.y += (this.wp.y - pos.y) * Math.min(1, 0.8 * delta);
    this.group.rotation.z = Math.max(-0.45, Math.min(0.45, -s.turn * 0.6));
    const cycle = this.flapDur + this.glideDur;
    const t = this.phase % cycle;
    let target;
    if (t < this.flapDur) {
      this.flapPhase += delta * 20;
      target = 0.35 + Math.sin(this.flapPhase) * 0.55;
    } else {
      target = 0.16; // plané, ailes en légère dièdre
    }
    this.flap += (target - this.flap) * Math.min(1, 8 * delta);
    setWings(this.bird, this.flap);
    // nouveau cap quand le waypoint est atteint, atterrissage de temps en temps
    if (s.dist < 4) this.wp = this.pickWp();
    this.landTimer -= delta;
    if (this.landTimer <= 0) {
      const spot = this.pickLandingSpot();
      if (spot) {
        this.spot = spot;
        this.state = 'land';
      } else {
        this.landTimer = 6 + this.rand() * 10; // réessaie plus tard
      }
    }
  }
}

// ====================================================================
// Pigeons : picorent près des maisons, s'envolent quand on approche,
// et font parfois un petit vol spontané
// ====================================================================
export class Pigeon {
  constructor(scene, ground, center, rand, colliders = []) {
    this.ground = ground;
    this.center = center;
    this.rand = rand;
    this.colliders = colliders; // ne picore pas dans un salon, ne fuit pas dans un mur
    this.radius = 0.12;
    this.speed = 0.5 + rand() * 0.3;
    this.state = 'walk'; // walk | wait | fly
    this.wp = this.pickWp();
    this.waitT = rand() * 2;
    this.bob = rand() * 10;
    this.joyT = 15 + rand() * 30; // prochain petit vol spontané
    this.flySpeed = 5;
    this.pets = null; // renseigné par Game : les chats/chiens qui le chassent
    this.bird = buildBird({
      body: 0x8a8a92, head: 0x5a5a66, beak: 0x4a4a52, beakLen: 0.05,
      wing: 0x6a6a74, tip: 0x3a3a44, tail: 0x4a4a52, size: 0.45,
      wingLen: 0.42, legs: 0xc86a50, neckPatch: 0x3a6a4a,
    });
    this.group = this.bird.group;
    const p0 = this.wp;
    this.group.position.set(p0.x, ground.heightAt(p0.x, p0.z) + 0.06, p0.z);
    scene.add(this.group);
  }

  // point au sol (terre, hors bâtiments) autour du centre du petit groupe
  pickWp() {
    for (let i = 0; i < 10; i++) {
      const a = this.rand() * Math.PI * 2;
      const r = 2 + this.rand() * 7;
      const x = this.center.x + Math.cos(a) * r;
      const z = this.center.z + Math.sin(a) * r;
      if (this.ground.heightAt(x, z) > 0.5 && !pointBlocked(x, z, this.colliders, this.radius)) {
        return { x, z };
      }
    }
    return { x: this.center.x, z: this.center.z };
  }

  reset() {
    this.state = 'walk';
    this.wp = this.pickWp();
    const p0 = this.wp;
    this.group.position.set(p0.x, this.ground.heightAt(p0.x, p0.z) + 0.06, p0.z);
  }

  // décolle vers un point (fuite du joueur ou vol spontané)
  startFlight(to) {
    const pos = this.group.position;
    this.from = { x: pos.x, z: pos.z };
    this.to = to;
    const d = Math.hypot(this.to.x - this.from.x, this.to.z - this.from.z);
    this.flyT = 0;
    this.flyDur = Math.max(0.6, d / this.flySpeed);
    this.state = 'fly';
    this.fleeYaw = Math.atan2(this.to.x - this.from.x, this.to.z - this.from.z);
  }

  startFlee(playerPos) {
    const pos = this.group.position;
    for (let i = 0; i < 10; i++) {
      const a = Math.atan2(pos.z - playerPos.z, pos.x - playerPos.x) + (this.rand() - 0.5) * 1.6;
      const d = 14 + this.rand() * 8;
      const x = pos.x + Math.cos(a) * d;
      const z = pos.z + Math.sin(a) * d;
      if (this.ground.heightAt(x, z) > 0.5 && !pointBlocked(x, z, this.colliders, this.radius)) {
        this.startFlight({ x, z });
        return;
      }
    }
    this.startFlight(this.pickWp()); // reste sur place si l'île est finie là
  }

  update(delta, playerPos) {
    const pos = this.group.position;
    this.bob += delta;

    if (this.state === 'fly') {
      this.flyT += delta;
      const p = Math.min(1, this.flyT / this.flyDur);
      pos.x = this.from.x + (this.to.x - this.from.x) * p;
      pos.z = this.from.z + (this.to.z - this.from.z) * p;
      pos.y = this.ground.heightAt(pos.x, pos.z) + 0.06 + Math.sin(p * Math.PI) * 2.5;
      this.group.rotation.y = this.fleeYaw;
      setWings(this.bird, 0.35 + Math.sin(this.bob * 30) * 0.6); // battement rapide
      this.bird.head.rotation.x = -0.2; // tête relevée en vol
      // vol rasant : il contourne les maisons au lieu de les traverser
      resolveCollisions(pos, this.radius, this.colliders);
      if (p >= 1) {
        this.state = 'wait';
        this.waitT = 0.8 + this.rand() * 2;
        this.wp = this.pickWp();
      }
      return;
    }

    // fuit si le joueur approche
    if (playerPos && CONFIG.birds.pigeonsFleeDist > 0) {
      const dx = pos.x - playerPos.x;
      const dz = pos.z - playerPos.z;
      if (dx * dx + dz * dz < CONFIG.birds.pigeonsFleeDist * CONFIG.birds.pigeonsFleeDist) {
        this.startFlee(playerPos);
        return;
      }
    }
    // fuit aussi les chats et les chiens qui approchent (ils le chassent)
    if (this.pets) {
      for (const pet of this.pets) {
        const p = pet.group.position;
        const dx = pos.x - p.x;
        const dz = pos.z - p.z;
        if (dx * dx + dz * dz < 20.25) { // 4,5 m
          this.startFlee(p);
          return;
        }
      }
    }

    if (this.state === 'wait') {
      this.waitT -= delta;
      this.joyT -= delta;
      // picore par petits coups
      this.bird.head.rotation.x = Math.max(0, Math.sin(this.bob * 7)) * 0.85;
      setWings(this.bird, 0.12);
      if (this.waitT <= 0) this.state = 'walk';
      // petit vol spontané de temps en temps (change de coin de rue)
      if (this.joyT <= 0 && this.rand() < 0.6) {
        this.joyT = 18 + this.rand() * 35;
        const a = this.rand() * Math.PI * 2;
        const x = this.center.x + Math.cos(a) * (2 + this.rand() * 12);
        const z = this.center.z + Math.sin(a) * (2 + this.rand() * 12);
        if (this.ground.heightAt(x, z) > 0.5 && !pointBlocked(x, z, this.colliders, this.radius)) {
          this.startFlight({ x, z });
        }
        return;
      }
    } else {
      const dx = this.wp.x - pos.x;
      const dz = this.wp.z - pos.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.25) {
        this.state = 'wait';
        this.waitT = 1 + this.rand() * 3.5;
        this.wp = this.pickWp();
      } else {
        pos.x += (dx / d) * this.speed * delta;
        pos.z += (dz / d) * this.speed * delta;
        const targetYaw = Math.atan2(dx, dz);
        let diff = targetYaw - this.group.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.group.rotation.y += diff * Math.min(1, 8 * delta);
        this.bird.head.rotation.x = 0.1 + Math.sin(this.bob * 10) * 0.12; // hochement
        setWings(this.bird, 0.12); // ailes repliées
      }
    }
    pos.y = this.ground.heightAt(pos.x, pos.z) + 0.06 + Math.abs(Math.sin(this.bob * 9)) * 0.02; // petit dandinement
    // au sol, il contourne les murs et les troncs
    resolveCollisions(pos, this.radius, this.colliders);
  }
}

// ====================================================================
// Cormorans : perchés sur les rochers, ailes écartées pour sécher,
// et vols de temps en temps au-dessus de la mer avant de revenir
// ====================================================================
export class Cormorant {
  constructor(scene, ground, rock, rand) {
    this.rand = rand;
    this.rock = rock;
    this.ground = ground;
    this.sway = rand() * 10;
    this.spread = rand() < 0.5; // commence replié ou ailes sèches
    this.timer = 3 + rand() * 6;
    this.flyTimer = 10 + rand() * 25; // prochain départ en vol
    this.wing = 0.12;
    this.bird = buildBird({
      body: 0x1e1a18, head: 0x1e1a18, beak: 0x3a3028, beakLen: 0.11,
      wing: 0x26221f, tip: 0x151210, tail: 0x26221f, size: 0.9,
      wingLen: 0.52, neck: 0.14, cheeks: 0xe8e4dc, legs: 0x3a3028,
    });
    this.group = this.bird.group;
    // perché bien droit sur le haut du rocher (le rocher culmine à h + ~5.4)
    const y = ground.heightAt(rock.x, rock.z);
    const ox = (rand() * 2 - 1) * rock.r * 0.3;
    const oz = (rand() * 2 - 1) * rock.r * 0.3;
    this.perch = { x: rock.x + ox, z: rock.z + oz, y: y + rock.r * 1.05 };
    this.group.position.set(this.perch.x, this.perch.y, this.perch.z);
    this.group.rotation.y = rand() * Math.PI * 2;
    this.perchedYaw = this.group.rotation.y;
    this.group.rotation.x = -0.42; // poitrail relevé, queue vers le bas
    this.state = 'perch'; // perch | fly
    this.wp = null;
    scene.add(this.group);
  }

  reset() {
    this.state = 'perch';
    this.timer = 3 + this.rand() * 6;
    this.flyTimer = 10 + this.rand() * 25;
    this.group.position.set(this.perch.x, this.perch.y, this.perch.z);
    this.group.rotation.y = this.perchedYaw;
    this.group.rotation.x = -0.42;
    this.group.rotation.z = 0;
  }

  // waypoint en mer autour du rocher, ou le retour au perchoir
  pickWp() {
    const a = this.rand() * Math.PI * 2;
    const d = 20 + this.rand() * 50;
    const x = this.perch.x + Math.cos(a) * d;
    const z = this.perch.z + Math.sin(a) * d;
    return { x, z, y: 6 + this.rand() * 8 };
  }

  update(delta) {
    this.sway += delta;

    if (this.state === 'fly') {
      // battements lents et réguliers, retour vers le rocher à la fin
      const s = steer(this.group, this.wp, 7, 1.1, delta);
      const pos = this.group.position;
      pos.y += (this.wp.y - pos.y) * Math.min(1, 0.9 * delta);
      this.group.rotation.z = Math.max(-0.4, Math.min(0.4, -s.turn * 0.5));
      this.wing = 0.35 + Math.sin(this.sway * 13) * 0.5;
      setWings(this.bird, this.wing);
      this.bird.head.rotation.x = -0.15;
      if (s.dist < 3) {
        if (this.wp === this.perchTarget) {
          // se pose sur le rocher, reprend sa pose droite
          this.state = 'perch';
          this.timer = 3 + this.rand() * 6;
          this.flyTimer = 14 + this.rand() * 30;
          this.group.position.set(this.perch.x, this.perch.y, this.perch.z);
          this.group.rotation.y = this.rand() * Math.PI * 2;
          this.perchedYaw = this.group.rotation.y;
          this.group.rotation.x = -0.42;
          this.group.rotation.z = 0;
          this.bird.head.rotation.x = 0;
        } else {
          // encore un tour au-dessus de la mer puis retour au rocher
          this.wp = this.rand() < 0.35 ? this.pickWp() : this.perchTarget;
        }
      }
      return;
    }

    // perché : alterne ailes écartées (séchage) et repliées
    this.timer -= delta;
    if (this.timer <= 0) {
      this.spread = !this.spread;
      this.timer = 4 + this.rand() * 7;
    }
    const target = this.spread ? 1.25 : 0.12;
    this.wing += (target - this.wing) * Math.min(1, 2.5 * delta);
    setWings(this.bird, this.wing);
    // regarde autour de lui, cou qui ondule un peu
    this.bird.head.rotation.y = Math.sin(this.sway * 0.6) * 0.6;
    this.bird.head.rotation.x = Math.sin(this.sway * 0.23) * 0.15 - 0.1;
    // départ en vol de temps en temps
    this.flyTimer -= delta;
    if (this.flyTimer <= 0) {
      this.state = 'fly';
      this.group.rotation.x = -0.1;
      // tour au-dessus de la mer, puis cible du retour : 2 m au-dessus du rocher
      this.wp = this.pickWp();
      this.perchTarget = { x: this.perch.x, z: this.perch.z, y: this.perch.y + 1.2 };
    }
  }
}

// ====================================================================
// Fabrique : place goélands au-dessus de la mer près du port, pigeons
// près des maisons, cormorans sur les rochers de la côte
// ====================================================================
export function createBirds(scene, ground, colliders = []) {
  const c = CONFIG.birds;
  const rand = mulberry32(20250607);
  const birds = [];
  const sp = CONFIG.player.spawn;

  // centres de vol en mer : on suit des rayons depuis le port jusqu'à l'eau
  const centers = [];
  for (let a = 0; a < Math.PI * 2 - 0.01; a += Math.PI / 10) {
    for (let d = 30; d <= 350; d += 25) {
      const x = sp.x + Math.cos(a) * d;
      const z = sp.z + Math.sin(a) * d;
      if (ground.heightAt(x, z) < 0.5) { centers.push({ x, z }); break; }
    }
  }
  if (centers.length === 0) centers.push({ x: sp.x, z: sp.z - 100 });
  for (let i = 0; i < c.gulls; i++) {
    birds.push(new Gull(scene, ground, centers[Math.floor(rand() * centers.length)], rand, colliders));
  }

  // pigeons : à côté des bâtiments du village / du port (pas dedans)
  const spots = [];
  for (const b of osmData.buildings) {
    let cx = 0, cz = 0;
    for (const p of b.points) { cx += p[0]; cz += p[1]; }
    cx /= b.points.length;
    cz /= b.points.length;
    if (Math.hypot(cx - sp.x, cz - sp.z) > 300) continue;
    // point juste à l'extérieur du bâtiment
    let mnX = Infinity, mxX = -Infinity, mnZ = Infinity, mxZ = -Infinity;
    for (const p of b.points) {
      mnX = Math.min(mnX, p[0]); mxX = Math.max(mxX, p[0]);
      mnZ = Math.min(mnZ, p[1]); mxZ = Math.max(mxZ, p[1]);
    }
    const w = (mxX - mnX) / 2, d = (mxZ - mnZ) / 2;
    const a = Math.floor(rand() * 4) * Math.PI / 2;
    const px = cx + Math.cos(a) * (w + 4);
    const pz = cz + Math.sin(a) * (d + 4);
    if (ground.heightAt(px, pz) > 0.5 && !pointBlocked(px, pz, colliders, 1)) {
      spots.push({ x: px, z: pz });
    }
  }
  if (spots.length === 0) spots.push({ x: sp.x + 20, z: sp.z + 20 });
  for (let i = 0; i < c.pigeons; i++) {
    birds.push(new Pigeon(scene, ground, spots[Math.floor(rand() * spots.length)], rand, colliders));
  }

  // cormorans : rochers dont le pied est dans l'eau, répartis sur la côte
  const rocks = osmData.rocks.filter((r) => ground.heightAt(r.x, r.z) < 0.5);
  const n = Math.min(c.cormorants, rocks.length);
  for (let i = 0; i < n; i++) {
    const rock = rocks[Math.floor((i + 0.5) * rocks.length / n)];
    birds.push(new Cormorant(scene, ground, rock, rand));
  }

  return birds;
}
