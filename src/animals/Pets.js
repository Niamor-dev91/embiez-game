import * as THREE from 'three';

import { CONFIG } from '../config.js';
import { mulberry32 } from '../utils/random.js';
import { resolveCollisions, pointBlocked } from '../utils/Collisions.js';
import { Pigeon, Gull } from './Birds.js';
import osmData from '../world/data/embiez-osm.js';

// Animaux de compagnie de l'île, mêmes codes visuels que le reste du jeu
// (formes lisses + outline toon noir) :
//   - Cat : chats qui rôdent près des maisons — trot, pauses assises,
//     toilettage, et ils s'éloignent d'un pas rapide si le joueur
//     s'approche trop (ils ne paniquent pas, ce sont des chats)
//   - Dog : chiens qui se baladent dans le village — reniflent par terre,
//     s'assoient de temps en temps, et remuent la queue quand le joueur
//     est proche (assis et grande queue joyeuse s'il est tout près)
// createPets(scene, ground) construit chats et chiens.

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

// un oiseau "posable" : pigeon au sol (picorage/balade) ou goéland posé
// hors de l'eau. Les chats et les chiens courent après.
function groundedBird(b) {
  if (b instanceof Pigeon) return b.state === 'wait' || b.state === 'walk';
  if (b instanceof Gull) return b.state === 'float' && !b.spot.water;
  return false;
}

// l'oiseau posé le plus proche dans un rayon donné (ou null)
function findChaseTarget(pos, birds, maxDist) {
  let best = null;
  let bd = maxDist;
  for (const b of birds || []) {
    if (!groundedBird(b)) continue;
    const p = b.group.position;
    const d = Math.hypot(p.x - pos.x, p.z - pos.z);
    if (d < bd) { bd = d; best = b; }
  }
  return best;
}

// ====================================================================
// Chat : trot, assis, toilettage, fuite tranquille, chasse aux oiseaux
// ====================================================================
const CAT_COATS = [
  { body: 0x2a2a2a, chin: 0x404040, eyes: 0x8ac84a }, // noir, yeux verts
  { body: 0xc87a30, chin: 0xe0a060, eyes: 0x8ac84a }, // roux
  { body: 0x8a8a92, chin: 0xa8a8b0, eyes: 0x6ac8d8 }, // gris, yeux bleus
  { body: 0xe8e4dc, chin: 0xf4f0e8, eyes: 0x4a8ac8 }, // blanc
];

export class Cat {
  constructor(scene, ground, home, rand, idx, colliders = []) {
    this.ground = ground;
    this.home = home;
    this.rand = rand;
    this.colliders = colliders; // boîtes des bâtiments : il ne traverse pas les murs
    this.radius = 0.16;
    this.coat = CAT_COATS[idx % CAT_COATS.length];
    this.speed = 0.7 + rand() * 0.25;
    this.state = 'walk'; // walk | pause | flee | chase
    this.wp = this.pickWp();
    this.sitT = 0;
    this.bob = rand() * 10;
    this.sit = 0; // 0 = debout, 1 = assis
    this.groom = rand() < 0.5;
    this.birds = null; // renseigné par Game : la liste des oiseaux (chasse)
    this.chaseT = 0; // temps de chasse restant
    this.chaseCd = 5 + rand() * 8; // délai avant la prochaine chasse
    this.target = null;
    this.build();
    this.group = this.mesh.group;
    this.group.position.set(this.wp.x, ground.heightAt(this.wp.x, this.wp.z), this.wp.z);
    scene.add(this.group);
  }

  build() {
    const c = this.coat;
    const g = new THREE.Group();
    // corps et tête
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.24, 4, 10), mat(c.body));
    body.rotation.x = Math.PI / 2;
    body.position.y = 0.24;
    add(g, body, 1.13);
    const head = new THREE.Group();
    head.position.set(0, 0.3, 0.17);
    g.add(head);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), mat(c.body));
    add(head, skull, 1.13);
    const chin = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 8), mat(c.chin));
    chin.scale.set(1, 0.8, 1);
    chin.position.set(0, -0.025, 0.055);
    add(head, chin, 1.14);
    for (const sx of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.07, 5), mat(c.body));
      ear.position.set(sx * 0.042, 0.075, -0.01);
      ear.rotation.z = sx * 0.22;
      add(head, ear, 1.18);
    }
    const eyeMat = new THREE.MeshBasicMaterial({ color: c.eyes });
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 8), eyeMat);
      eye.position.set(sx * 0.03, 0.012, 0.056);
      head.add(eye);
    }
    // queue : pivot à l'arrière, ondule
    this.tail = new THREE.Group();
    this.tail.position.set(0, 0.28, -0.18);
    const tailMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.013, 0.2, 4, 8), mat(c.body));
    tailMesh.rotation.x = -0.9; // relevée vers l'arrière
    tailMesh.position.set(0, 0.05, -0.09);
    add(this.tail, tailMesh, 1.16);
    g.add(this.tail);
    // 4 pattes : pivot à l'épaule / la hanche
    this.legs = [];
    const legPos = [[-0.045, 0.1], [0.045, 0.1], [-0.045, -0.1], [0.045, -0.1]];
    for (const [lx, lz] of legPos) {
      const hip = new THREE.Group();
      hip.position.set(lx, 0.24, lz);
      const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.02, 0.18, 4, 8), mat(c.body));
      leg.position.y = -0.12;
      add(hip, leg, 1.18);
      g.add(hip);
      this.legs.push(hip);
    }
    this.mesh = { group: g, head };
  }

  pickWp() {
    for (let i = 0; i < 10; i++) {
      const a = this.rand() * Math.PI * 2;
      const d = 3 + this.rand() * 10;
      const x = this.home.x + Math.cos(a) * d;
      const z = this.home.z + Math.sin(a) * d;
      if (this.ground.heightAt(x, z) > 0.5 && !pointBlocked(x, z, this.colliders, this.radius)) {
        return { x, z };
      }
    }
    return { x: this.home.x, z: this.home.z };
  }

  reset() {
    this.state = 'walk';
    this.sit = 0;
    this.target = null;
    this.chaseCd = 5 + this.rand() * 8;
    this.wp = this.pickWp();
    this.group.position.set(this.wp.x, this.ground.heightAt(this.wp.x, this.wp.z), this.wp.z);
  }

  // s'éloigne d'un pas rapide (pas de panique, c'est un chat)
  startFlee(playerPos) {
    const pos = this.group.position;
    for (let i = 0; i < 10; i++) {
      const a = Math.atan2(pos.z - playerPos.z, pos.x - playerPos.x) + (this.rand() - 0.5) * 1.5;
      const d = 6 + this.rand() * 6;
      const x = pos.x + Math.cos(a) * d;
      const z = pos.z + Math.sin(a) * d;
      if (this.ground.heightAt(x, z) > 0.5 && !pointBlocked(x, z, this.colliders, this.radius)) {
        this.wp = { x, z };
        break;
      }
    }
    this.state = 'flee';
  }

  update(delta, playerPos) {
    const pos = this.group.position;
    this.bob += delta;
    const f = CONFIG.pets;

    // fuite tranquille si le joueur colle trop (prioritaire sur tout)
    const dx = pos.x - playerPos.x;
    const dz = pos.z - playerPos.z;
    const pd = Math.hypot(dx, dz);
    if (this.state !== 'flee' && pd < f.catFleeDist) this.startFlee(playerPos);

    // une chasse se déclenche quand un oiseau se pose assez près
    this.chaseCd -= delta;
    if (this.chaseCd <= 0 && (this.state === 'walk' || this.state === 'pause')) {
      const t = findChaseTarget(pos, this.birds, 9);
      if (t) {
        this.state = 'chase';
        this.target = t;
        this.chaseT = 4 + this.rand() * 4;
        this.chaseCd = 1e9; // une seule chasse à la fois
      }
    }

    let moving = false;
    let speed = this.speed;
    if (this.state === 'chase') {
      this.chaseT -= delta;
      this.sit = Math.max(0, this.sit - delta * 4);
      if (!this.target || !groundedBird(this.target) || this.chaseT <= 0) {
        // l'oiseau s'est envolé (ou abandon) : le chat se recale et observe
        this.state = 'pause';
        this.sitT = 1.5 + this.rand() * 2;
        this.chaseCd = 6 + this.rand() * 10;
      } else {
        speed = 3.4; // course
        moving = this.moveTo(delta, speed, this.target.group.position);
        this.mesh.head.rotation.x = 0.12; // tête basse, il guette
        this.mesh.head.rotation.y = 0;
        if (!moving) { // arrivé dessus : l'oiseau s'envole au contact
          this.state = 'pause';
          this.sitT = 1.5 + this.rand() * 2;
          this.chaseCd = 6 + this.rand() * 10;
        }
      }
    } else if (this.state === 'flee') {
      speed = 2.8;
      moving = this.moveTo(delta, speed);
      if (!moving) { // arrivé : repart d'un pas lent
        this.state = 'pause';
        this.sitT = 1 + this.rand() * 2;
      }
    } else if (this.state === 'pause') {
      this.sitT -= delta;
      // assis, parfois en train de faire sa toilette
      this.sit = Math.min(1, this.sit + delta * 2.5);
      if (this.groom) {
        this.mesh.head.rotation.x = 0.55 + Math.sin(this.bob * 7) * 0.12; // lèche son flanc
        this.mesh.head.rotation.y = 0.5;
      } else {
        this.mesh.head.rotation.y = Math.sin(this.bob * 0.8) * 0.5; // regarde autour
        this.mesh.head.rotation.x = Math.sin(this.bob * 0.3) * 0.1;
      }
      if (this.sitT <= 0) {
        this.state = 'walk';
        this.wp = this.pickWp();
        this.groom = this.rand() < 0.5;
      }
    } else {
      // trot vers le waypoint
      this.sit = Math.max(0, this.sit - delta * 3);
      this.mesh.head.rotation.x = Math.sin(this.bob * 6) * 0.05;
      this.mesh.head.rotation.y = Math.sin(this.bob * 0.5) * 0.15;
      moving = this.moveTo(delta, speed);
      if (!moving) {
        this.state = 'pause';
        this.sitT = 2 + this.rand() * 5;
      }
    }

    // pattes : trot en diagonales quand il marche, assis bien calme sur place
    // (postérieures moins marquées que les antérieures, c'est le trot du chat)
    this.walkPhase = (this.walkPhase || 0) + (moving ? speed * delta * 9 : 0);
    const sw = Math.sin(this.walkPhase) * (moving ? 0.55 : 0);
    const rear = -0.9 * this.sit; // arrière repli doucement quand il est assis
    this.legs[0].rotation.x = sw * (1 - this.sit);
    this.legs[1].rotation.x = -sw * (1 - this.sit);
    this.legs[2].rotation.x = sw * 0.55 + rear;
    this.legs[3].rotation.x = -sw * 0.55 + rear;
    // queue : ondule, et s'enroule sur le côté quand il est assis
    this.tail.rotation.y = Math.sin(this.bob * (moving ? 4 : 1.2)) * 0.35 + this.sit * 0.9;
    // assis : léger redressement, pas trop marqué
    this.group.rotation.x = -0.13 * this.sit;
    pos.y = this.ground.heightAt(pos.x, pos.z) - 0.02 * this.sit
      + (moving ? Math.abs(Math.sin(this.walkPhase)) * 0.015 : 0);
    // ne traverse pas les murs / troncs / grillages
    resolveCollisions(pos, this.radius, this.colliders);
  }

  // avance vers le waypoint (ou une proie), renvoie false si arrivé
  moveTo(delta, speed, target) {
    const wp = target || this.wp;
    const pos = this.group.position;
    const dx = wp.x - pos.x;
    const dz = wp.z - pos.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.3) return false;
    pos.x += (dx / d) * speed * delta;
    pos.z += (dz / d) * speed * delta;
    const targetYaw = Math.atan2(dx, dz);
    let diff = targetYaw - this.group.rotation.y;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.group.rotation.y += diff * Math.min(1, 6 * delta);
    return true;
  }
}

// ====================================================================
// Chien : balade, reniflage, assis, queue qui remue pour le joueur
// ====================================================================
const DOG_COATS = [
  { body: 0xc89a4a, muzzle: 0xd8b070, floppy: true },  // labrador doré
  { body: 0x7a5230, muzzle: 0x8a6240, floppy: true },  // brun
  { body: 0x2a2422, muzzle: 0x3a302a, floppy: false }, // noir, oreilles droites
  { body: 0xe0d8c8, muzzle: 0xece4d4, floppy: false }, // blanc
];

export class Dog {
  constructor(scene, ground, home, rand, idx, colliders = []) {
    this.ground = ground;
    this.home = home;
    this.rand = rand;
    this.colliders = colliders; // boîtes des bâtiments : il ne traverse pas les murs
    this.radius = 0.28;
    this.coat = DOG_COATS[idx % DOG_COATS.length];
    this.speed = 1 + rand() * 0.4;
    this.state = 'walk'; // walk | sniff | sit | chase
    this.wp = this.pickWp();
    this.sitT = 0;
    this.bob = rand() * 10;
    this.sit = 0;
    this.birds = null; // renseigné par Game : la liste des oiseaux (chasse)
    this.chaseT = 0;
    this.chaseCd = 6 + rand() * 9;
    this.target = null;
    this.build();
    this.group = this.mesh.group;
    this.group.position.set(this.wp.x, ground.heightAt(this.wp.x, this.wp.z), this.wp.z);
    scene.add(this.group);
  }

  build() {
    const c = this.coat;
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.3, 4, 10), mat(c.body));
    body.rotation.x = Math.PI / 2;
    body.position.y = 0.42;
    add(g, body, 1.13);
    // tête : crâne + museau + truffe + oreilles tombantes ou droites
    const head = new THREE.Group();
    head.position.set(0, 0.53, 0.24);
    g.add(head);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), mat(c.body));
    add(head, skull, 1.13);
    const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), mat(c.muzzle));
    muzzle.scale.set(0.9, 0.75, 1.5);
    muzzle.position.set(0, -0.03, 0.09);
    add(head, muzzle, 1.14);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.015, 8, 8), mat(0x141414));
    nose.position.set(0, -0.008, 0.165);
    head.add(nose);
    for (const sx of [-1, 1]) {
      if (c.floppy) {
        const ear = new THREE.Mesh(new THREE.CapsuleGeometry(0.02, 0.08, 4, 8), mat(c.body));
        ear.position.set(sx * 0.07, 0.045, -0.02);
        ear.rotation.z = sx * 0.55; // tombante le long de la tête
        add(head, ear, 1.16);
      } else {
        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.08, 5), mat(c.body));
        ear.position.set(sx * 0.05, 0.105, 0);
        ear.rotation.z = sx * 0.18;
        add(head, ear, 1.18);
      }
    }
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x101018 });
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.013, 8, 8), eyeMat);
      eye.position.set(sx * 0.036, 0.02, 0.066);
      head.add(eye);
    }
    // queue : pivot, relevée quand il remue
    this.tail = new THREE.Group();
    this.tail.position.set(0, 0.5, -0.22);
    const tailMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.016, 0.17, 4, 8), mat(c.body));
    tailMesh.rotation.x = -0.7;
    tailMesh.position.set(0, 0.045, -0.075);
    add(this.tail, tailMesh, 1.16);
    g.add(this.tail);
    // 4 pattes
    this.legs = [];
    const legPos = [[-0.068, 0.14], [0.068, 0.14], [-0.068, -0.14], [0.068, -0.14]];
    for (const [lx, lz] of legPos) {
      const hip = new THREE.Group();
      hip.position.set(lx, 0.42, lz);
      const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.03, 0.35, 4, 8), mat(c.body));
      leg.position.y = -0.205;
      add(hip, leg, 1.14);
      g.add(hip);
      this.legs.push(hip);
    }
    this.mesh = { group: g, head };
  }

  pickWp() {
    for (let i = 0; i < 10; i++) {
      const a = this.rand() * Math.PI * 2;
      const d = 4 + this.rand() * 14;
      const x = this.home.x + Math.cos(a) * d;
      const z = this.home.z + Math.sin(a) * d;
      if (this.ground.heightAt(x, z) > 0.5 && !pointBlocked(x, z, this.colliders, this.radius)) {
        return { x, z };
      }
    }
    return { x: this.home.x, z: this.home.z };
  }

  reset() {
    this.state = 'walk';
    this.sit = 0;
    this.target = null;
    this.chaseCd = 6 + this.rand() * 9;
    this.wp = this.pickWp();
    this.group.position.set(this.wp.x, this.ground.heightAt(this.wp.x, this.wp.z), this.wp.z);
  }

  update(delta, playerPos) {
    const pos = this.group.position;
    this.bob += delta;
    const f = CONFIG.pets;

    // le chien adore le joueur : le suit des yeux et remue la queue
    const dx = playerPos.x - pos.x;
    const dz = playerPos.z - pos.z;
    const pd = Math.hypot(dx, dz);
    const near = pd < f.dogFriendDist;
    this.wag = near ? 9 : 1.5; // vitesse de queue

    // une chasse se déclenche quand un oiseau se pose assez près...
    this.chaseCd -= delta;
    if (this.chaseCd <= 0 && (this.state === 'walk' || this.state === 'sniff')) {
      const t = findChaseTarget(pos, this.birds, 12);
      if (t) {
        this.state = 'chase';
        this.target = t;
        this.chaseT = 5 + this.rand() * 4;
        this.chaseCd = 1e9;
      }
    }

    let moving = false;
    if (this.state === 'chase') {
      this.chaseT -= delta;
      this.sit = Math.max(0, this.sit - delta * 4);
      // ...mais le joueur passe avant les pigeons
      if (pd < f.dogFriendDist * 0.6 || !this.target || !groundedBird(this.target) || this.chaseT <= 0) {
        this.state = 'sniff'; // renifle là où l'oiseau était
        this.sitT = 1.5 + this.rand() * 2;
        this.chaseCd = 8 + this.rand() * 12;
      } else {
        moving = this.moveTo(delta, 4, this.target.group.position); // course
        this.mesh.head.rotation.x = 0.1;
        this.mesh.head.rotation.y = 0;
        if (!moving) { // dessus : l'oiseau s'envole au contact
          this.state = 'sniff';
          this.sitT = 1.5 + this.rand() * 2;
          this.chaseCd = 8 + this.rand() * 12;
        }
      }
    } else if (this.state === 'sit' || (near && pd < f.dogFriendDist * 0.35)) {
      // assis, bien droit, grande queue joyeuse vers le joueur
      this.sit = Math.min(1, this.sit + delta * 2.2);
      if (this.state === 'sit') {
        this.sitT -= delta;
        if (this.sitT <= 0) { this.state = 'walk'; this.wp = this.pickWp(); }
      }
      const targetYaw = Math.atan2(dx, dz);
      let diff = targetYaw - this.group.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.group.rotation.y += diff * Math.min(1, 3 * delta);
      this.mesh.head.rotation.x = Math.sin(this.bob * 0.7) * 0.1 - 0.05;
      this.mesh.head.rotation.y = 0;
    } else if (this.state === 'sniff') {
      // truffe au sol, petit pas de côté
      this.sit = Math.max(0, this.sit - delta * 3);
      this.mesh.head.rotation.x = 0.75;
      this.sitT -= delta;
      if (this.sitT <= 0) { this.state = 'walk'; this.wp = this.pickWp(); }
    } else {
      // balade joyeuse
      this.sit = Math.max(0, this.sit - delta * 3);
      this.mesh.head.rotation.x = Math.sin(this.bob * 5) * 0.06;
      this.mesh.head.rotation.y = Math.sin(this.bob * 0.6) * 0.2;
      moving = this.moveTo(delta, this.speed);
      if (!moving) {
        if (this.rand() < 0.45) {
          this.state = 'sniff';
          this.sitT = 1.5 + this.rand() * 3;
        } else {
          this.state = 'sit';
          this.sitT = 3 + this.rand() * 5;
        }
      }
    }

    // pattes : trot en diagonales, arrière replié quand assis
    this.walkPhase = (this.walkPhase || 0) + (moving ? this.speed * delta * 7 : 0);
    const sw = Math.sin(this.walkPhase) * (moving ? 0.5 : 0);
    const rear = -1.35 * this.sit;
    this.legs[0].rotation.x = sw * (1 - this.sit);
    this.legs[1].rotation.x = -sw * (1 - this.sit);
    this.legs[2].rotation.x = sw * 0.7 + rear;
    this.legs[3].rotation.x = -sw * 0.7 + rear;
    // queue : battement joyeux (vers le haut quand content)
    this.tail.rotation.y = Math.sin(this.bob * this.wag) * (near ? 0.55 : 0.25);
    this.tail.rotation.x = this.sit * -0.3 + (near ? -0.25 : 0);
    this.group.rotation.x = -0.26 * this.sit;
    pos.y = this.ground.heightAt(pos.x, pos.z) - 0.05 * this.sit
      + (moving ? Math.abs(Math.sin(this.walkPhase)) * 0.02 : 0);
    // ne traverse pas les murs / troncs / grillages
    resolveCollisions(pos, this.radius, this.colliders);
  }

  moveTo(delta, speed, target) {
    const wp = target || this.wp;
    const pos = this.group.position;
    const dx = wp.x - pos.x;
    const dz = wp.z - pos.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.35) return false;
    pos.x += (dx / d) * speed * delta;
    pos.z += (dz / d) * speed * delta;
    const targetYaw = Math.atan2(dx, dz);
    let diff = targetYaw - this.group.rotation.y;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.group.rotation.y += diff * Math.min(1, 5 * delta);
    return true;
  }
}

// ====================================================================
// Fabrique : chats près des maisons, chiens près des routes du village
// ====================================================================
export function createPets(scene, ground, colliders = []) {
  const c = CONFIG.pets;
  const rand = mulberry32(20250608);
  const pets = [];
  const sp = CONFIG.player.spawn;

  // coins tranquilles à côté des bâtiments du village / du port
  const spots = [];
  for (const b of osmData.buildings) {
    let cx = 0, cz = 0;
    for (const p of b.points) { cx += p[0]; cz += p[1]; }
    cx /= b.points.length;
    cz /= b.points.length;
    if (Math.hypot(cx - sp.x, cz - sp.z) > 300) continue;
    let mnX = Infinity, mxX = -Infinity, mnZ = Infinity, mxZ = -Infinity;
    for (const p of b.points) {
      mnX = Math.min(mnX, p[0]); mxX = Math.max(mxX, p[0]);
      mnZ = Math.min(mnZ, p[1]); mxZ = Math.max(mxZ, p[1]);
    }
    const w = (mxX - mnX) / 2, d = (mxZ - mnZ) / 2;
    const a = rand() * Math.PI * 2;
    const px = cx + Math.cos(a) * (w + 3);
    const pz = cz + Math.sin(a) * (d + 3);
    if (ground.heightAt(px, pz) > 0.5 && !pointBlocked(px, pz, colliders, 1)) {
      spots.push({ x: px, z: pz });
    }
  }
  if (spots.length === 0) spots.push({ x: sp.x + 15, z: sp.z + 15 });

  for (let i = 0; i < c.cats; i++) {
    pets.push(new Cat(scene, ground, spots[Math.floor(rand() * spots.length)], rand, i, colliders));
  }

  // les chiens préfèrent les ruelles : un point au hasard d'une route proche du spawn
  const roadSpots = [];
  for (const r of osmData.roads) {
    for (const p of r.points) {
      if (Math.hypot(p[0] - sp.x, p[1] - sp.z) > 250) continue;
      if (ground.heightAt(p[0], p[1]) > 1 && !pointBlocked(p[0], p[1], colliders, 1) && roadSpots.length < 60) {
        roadSpots.push({ x: p[0], z: p[1] });
      }
    }
  }
  const dogHomes = roadSpots.length > 0 ? roadSpots : spots;
  for (let i = 0; i < c.dogs; i++) {
    pets.push(new Dog(scene, ground, dogHomes[Math.floor(rand() * dogHomes.length)], rand, i, colliders));
  }

  return pets;
}
