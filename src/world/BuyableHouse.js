import * as THREE from 'three';

import { CONFIG } from '../config.js';
import { Npc } from '../npc/Npc.js';
import { addOutline } from '../utils/Outline.js';
import { attachSpatialIndex } from '../utils/Collisions.js';

// Maison achetable près du spawn. Petite maison (hors boutique) avec une
// icône "maison verte" devant : E près de l'icône = acheter (10 000 €) ->
// la porte s'ouvre, on peut rentrer (les crédits de fin s'affichent dedans).
// Un PNJ voisin immobile (E pour parler) donne un indice sur l'hélicoptère.
// La porte est VERROUILLÉE tant que la maison n'est pas achetée (collider).

export class BuyableHouse {
  constructor(game) {
    this.game = game;
    this.idx = -1;        // index du bâtiment dans buildings.colliders
    this.house = null;    // collider (cx, cz, w, d, yaw)
    this.doorFace = null;
    this.doorLock = null; // collider "porte fermée" (retiré à l'achat)
    this.door = null;     // porte visuelle
    this.icon = null;     // icône "maison verte" devant la façade
    this.neighbor = null; // PNJ voisin
    this.owned = false;
    this.setup();
  }

  get valid() { return this.idx >= 0; }

  setup() {
    const game = this.game;
    const h = CONFIG.house;
    const sp = CONFIG.player.spawn;
    const shopIdx = game.shop ? game.shop.idx : -1;
    const idx = game.buildings.smallNear(sp.x, sp.z, h.minDistance, h.maxDistance, shopIdx, h.maxArea);
    if (idx < 0) { console.log('[House] aucune petite maison près du spawn'); return; }
    const house = game.buildings.colliders[idx];
    const w = house.w, d = house.d;
    const cosY = Math.cos(house.yaw), sinY = Math.sin(house.yaw);
    const toWorld = (lx, lz) => ({
      x: house.cx + lx * cosY + lz * sinY,
      z: house.cz - lx * sinY + lz * cosY,
    });
    // Façade de la porte = la plus proche du spawn (comme la boutique)
    const facades = [
      { n: [0, 1], len: w, axis: 'x' },
      { n: [0, -1], len: w, axis: 'x' },
      { n: [1, 0], len: d, axis: 'z' },
      { n: [-1, 0], len: d, axis: 'z' },
    ];
    let doorFace = facades[0], bd = Infinity;
    for (const f of facades) {
      const mid = f.axis === 'x' ? toWorld(0, f.n[1] * d / 2) : toWorld(f.n[0] * w / 2, 0);
      const dist = Math.hypot(mid.x - sp.x, mid.z - sp.z);
      if (dist < bd) { bd = dist; doorFace = f; }
    }
    // Trou dans le mur (comme la boutique), mais PORTE VERROUILLÉE tant que la
    // maison n'est pas achetée : un collider "porte" bouche le trou
    const colliders = game.colliders;
    colliders.splice(colliders.indexOf(house), 1);
    const t = h.wallThickness, dw = h.doorWidth, off = h.doorOffset;
    const bOSM = game.buildings.list[idx];
    const wallTopY = game.ground.heightAt(house.cx, house.cz) + (bOSM.height || 6);
    for (const f of facades) {
      const push = (lx, lz, alongLen) => {
        const p = toWorld(lx, lz);
        colliders.push(f.axis === 'x'
          ? { cx: p.x, cz: p.z, w: alongLen, d: t, yaw: house.yaw, maxY: wallTopY }
          : { cx: p.x, cz: p.z, w: t, d: alongLen, yaw: house.yaw, maxY: wallTopY });
      };
      if (f === doorFace) {
        const segL = f.len / 2 + off - dw / 2;
        const segR = f.len / 2 - off - dw / 2;
        if (segL > 0.01) {
          const cL = (-f.len / 2 + off - dw / 2) / 2;
          if (f.axis === 'x') push(cL, f.n[1] * d / 2, segL); else push(f.n[0] * w / 2, cL, segL);
        }
        if (segR > 0.01) {
          const cR = (off + dw / 2 + f.len / 2) / 2;
          if (f.axis === 'x') push(cR, f.n[1] * d / 2, segR); else push(f.n[0] * w / 2, cR, segR);
        }
      } else if (f.axis === 'x') push(0, f.n[1] * d / 2, f.len);
      else push(f.n[0] * w / 2, 0, f.len);
    }
    // Collider "porte fermée" dans le trou (retiré à l'achat -> on peut rentrer)
    const dl = doorFace.axis === 'x' ? [off, doorFace.n[1] * d / 2] : [doorFace.n[0] * w / 2, off];
    const dpw = toWorld(dl[0], dl[1]);
    const doorLock = { cx: dpw.x, cz: dpw.z, w: dw, d: t, yaw: house.yaw, maxY: wallTopY };
    if (doorFace.axis === 'z') { doorLock.w = t; doorLock.d = dw; }
    colliders.push(doorLock);
    // Porte visuelle (fermée) dans le trou
    const door = new THREE.Mesh(
      new THREE.BoxGeometry(dw, h.doorHeight, 0.12),
      new THREE.MeshLambertMaterial({ color: h.doorColor })
    );
    door.position.set(dpw.x, game.ground.heightAt(dpw.x, dpw.z) + h.doorHeight / 2, dpw.z);
    door.rotation.y = house.yaw + (doorFace.axis === 'z' ? Math.PI / 2 : 0);
    addOutline(door, 1.06, CONFIG.props.outlineColor);
    game.scene.add(door);
    // Icône "maison verte" devant la façade (poteau + mini maison verte)
    const icon = new THREE.Group();
    const matIcon = new THREE.MeshLambertMaterial({ color: h.iconColor });
    const matPole = new THREE.MeshLambertMaterial({ color: 0x8a8a8a });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, h.iconHeight, 6), matPole);
    pole.position.y = h.iconHeight / 2;
    const iBody = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.4, 0.45), matIcon);
    iBody.position.y = h.iconHeight + 0.2;
    const iRoof = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.32, 4), matIcon);
    iRoof.position.y = h.iconHeight + 0.56;
    iRoof.rotation.y = Math.PI / 4;
    icon.add(pole, iBody, iRoof);
    const out = doorFace.axis === 'x'
      ? toWorld(dl[0], dl[1] + doorFace.n[1] * 1.6)
      : toWorld(dl[0] + doorFace.n[0] * 1.6, dl[1]);
    icon.position.set(out.x, game.ground.heightAt(out.x, out.z), out.z);
    addOutline(icon, 1.08, CONFIG.props.outlineColor);
    game.scene.add(icon);
    // Plafond beige à l'intérieur (comme la boutique)
    const ceil = new THREE.Mesh(
      new THREE.BoxGeometry(w - 0.4, 0.12, d - 0.4),
      new THREE.MeshLambertMaterial({ color: h.ceilColor })
    );
    ceil.position.set(house.cx, wallTopY - 0.06, house.cz);
    ceil.rotation.y = house.yaw;
    game.scene.add(ceil);
    // PNJ voisin immobile, à npcDistance de la maison, côté spawn
    const nd = Math.hypot(sp.x - house.cx, sp.z - house.cz) || 1;
    const nx = house.cx + (sp.x - house.cx) / nd * h.npcDistance;
    const nz = house.cz + (sp.z - house.cz) / nd * h.npcDistance;
    const neighbor = new Npc(game.scene, game.ground, game.colliders, null, 781, false);
    neighbor.group.position.set(nx, game.ground.heightAt(nx, nz), nz);
    neighbor.state = 'wait';
    neighbor.sound = game.sound;
    this.idx = idx;
    this.house = house;
    this.doorFace = doorFace;
    this.doorLock = doorLock;
    this.door = door;
    this.icon = icon;
    this.neighbor = neighbor;
    console.log('[House] maison achetable à (' + house.cx.toFixed(0) + ', ' + house.cz.toFixed(0) + ') | '
      + Math.hypot(house.cx - sp.x, house.cz - sp.z).toFixed(0) + ' m du spawn | prix ' + h.price + ' €');
  }

  // Achat (E près de l'icône) : la porte s'ouvre (collider retiré)
  buy() {
    const game = this.game;
    const h = CONFIG.house;
    if (this.owned) {
      game.notice = 'Maison déjà à toi ! 🏠';
      game.noticeTimer = 3;
      return;
    }
    if (game.player.money < h.price) {
      game.notice = 'Pas assez d\'€ ! Maison : ' + h.price + ' € (tu as ' + game.player.money + ' €)';
      game.noticeTimer = 4;
      return;
    }
    game.player.money -= h.price;
    this.owned = true;
    const i = game.colliders.indexOf(this.doorLock);
    if (i >= 0) game.colliders.splice(i, 1); // la porte s'ouvre : on peut rentrer
    attachSpatialIndex(game.colliders); // l'index spatial est reconstruit
    this.door.rotation.y += 1.2; // la porte visuelle s'ouvre
    game.notice = 'Maison achetée ! 🏠 ' + h.price + ' € — tu peux y entrer.';
    game.noticeTimer = 5;
  }

  // R (restart) : maison reverrouillée (porte fermée)
  relock() {
    const game = this.game;
    this.owned = false;
    if (game.colliders.indexOf(this.doorLock) < 0) game.colliders.push(this.doorLock);
    attachSpatialIndex(game.colliders); // index spatial reconstruit après relock
  }

  // Le joueur est DANS sa maison achetée -> les crédits de fin s'affichent
  playerInside() {
    if (!this.owned) return false;
    const h = this.house;
    const pp = this.game.player.group.position;
    const dx = pp.x - h.cx;
    const dz = pp.z - h.cz;
    const cosY = Math.cos(h.yaw), sinY = Math.sin(h.yaw);
    const lx = dx * cosY - dz * sinY; // position dans le repère local de la maison
    const lz = dx * sinY + dz * cosY;
    // marge de 0,8 m : couvre le seuil de la porte et l'épaisseur des murs
    return Math.abs(lx) < h.w / 2 + 0.8 && Math.abs(lz) < h.d / 2 + 0.8;
  }
}
