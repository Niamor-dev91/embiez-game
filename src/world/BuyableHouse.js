import * as THREE from 'three';

import { CONFIG } from '../config.js';
import { addOutline } from '../utils/Outline.js';
import { attachSpatialIndex } from '../utils/Collisions.js';
import { parquetTexture } from './Shop.js';

// Maison achetable près du spawn. Petite maison (hors boutique) avec une
// icône "maison verte" devant : E près de l'icône = acheter (10 000 €) ->
// la porte s'ouvre, on peut rentrer. Intérieur aménagé : parquet + lit +
// lavabo + petite douche. La maison est posée sur un PLINTH qui monte
// au-dessus du point le plus haut de son emprise (recette chapelle :
// perron + marches, plateformes Ground franchissables par le haut) :
// le sol intérieur est donc parfaitement PLAT sans toucher au terrain
// (routes, arbres et chapelle voisins restent en place). La porte est
// VERROUILLÉE tant que la maison n'est pas achetée (collider).

export class BuyableHouse {
  constructor(game) {
    this.game = game;
    this.idx = -1;        // index du bâtiment dans buildings.colliders
    this.house = null;    // collider (cx, cz, w, d, yaw)
    this.doorFace = null;
    this.doorLock = null; // collider "porte fermée" (retiré à l'achat)
    this.door = null;     // porte visuelle
    this.icon = null;     // icône "maison verte" devant la façade
    this.parquet = null;  // sol intérieur (parquet)
    this.furniture = null; // mobilier (lit + lavabo + douche)
    this.floorTop = 0;    // niveau du sol intérieur (dessus du parquet)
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
    // Références posées TÔT : les méthodes ci-dessous lisent this.house/this.doorFace
    this.idx = idx;
    this.house = house;
    this.doorFace = doorFace;

    // --- Niveau du sol intérieur : au-dessus du point le plus haut du sol ---
    // (échantillonnage de l'emprise) : le terrain ne dépasse JAMAIS le parquet,
    // sans aplatir le terrain (routes/arbres/chapelle voisins intacts)
    let maxH = -Infinity, minH = Infinity;
    for (let ix = 0; ix <= 12; ix++) {
      for (let iz = 0; iz <= 12; iz++) {
        const p = toWorld((ix / 12 - 0.5) * w, (iz / 12 - 0.5) * d);
        const y = game.ground.heightAt(p.x, p.z);
        if (y > maxH) maxH = y;
        if (y < minH) minH = y;
      }
    }
    const floorTop = maxH + 0.15; // dessus du parquet (le joueur marche là)
    this.floorTop = floorTop;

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

    // --- Plinthe : de sous le terrain jusqu'au-dessus du parquet, à la couleur
    // EXACTE des murs (palette OSM par type) : tout le soubassement se fond
    // dans la façade, sans différence de teinte avec les marches ---
    const wallColor = CONFIG.props.buildingColors[bOSM.kind] ?? CONFIG.props.buildingColors.default;
    const matBase = new THREE.MeshLambertMaterial({ color: wallColor });
    const plinthBottom = minH - 0.4;
    const plinth = new THREE.Mesh(
      new THREE.BoxGeometry(w, floorTop - 0.08 - plinthBottom, d),
      matBase
    );
    plinth.position.set(house.cx, (plinthBottom + floorTop - 0.08) / 2, house.cz);
    plinth.rotation.y = house.yaw;
    addOutline(plinth, 1.03, CONFIG.props.outlineColor);
    game.scene.add(plinth);
    // Sol intérieur : parquet (même texture que la boutique), dessus à floorTop
    const tex = parquetTexture(h);
    tex.repeat.set(w / 3, d / 3); // une tuile ~3 m (8 lattes de ~37 cm)
    const parquet = new THREE.Mesh(
      new THREE.BoxGeometry(w - 0.3, 0.08, d - 0.3),
      new THREE.MeshLambertMaterial({ map: tex })
    );
    parquet.position.set(house.cx, floorTop - 0.04, house.cz);
    parquet.rotation.y = house.yaw;
    game.scene.add(parquet);
    // Plateforme intérieure : le joueur marche SUR le parquet (recette chapelle)
    game.ground.addPlatform(house.cx, house.cz, w, d, floorTop, house.yaw);

    // --- Porte visuelle (fermée), posée sur le parquet, dans le trou ---
    const door = new THREE.Mesh(
      new THREE.BoxGeometry(dw, h.doorHeight, 0.12),
      new THREE.MeshLambertMaterial({ color: h.doorColor })
    );
    door.position.set(dpw.x, floorTop + h.doorHeight / 2, dpw.z);
    door.rotation.y = house.yaw + (doorFace.axis === 'z' ? Math.PI / 2 : 0);
    addOutline(door, 1.06, CONFIG.props.outlineColor);
    game.scene.add(door);

    // --- Marches devant la porte (descendent jusqu'au terrain naturel) ---
    // même matériau que la plinthe : couleur EXACTE des murs
    this.buildSteps(floorTop, matBase);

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

    this.doorLock = doorLock;
    this.door = door;
    this.icon = icon;
    this.parquet = parquet;
    this.buildFurniture(floorTop);
    console.log('[House] maison achetable à (' + house.cx.toFixed(0) + ', ' + house.cz.toFixed(0) + ') | '
      + Math.hypot(house.cx - sp.x, house.cz - sp.z).toFixed(0) + ' m du spawn | prix ' + h.price
      + ' € | sol intérieur à ' + floorTop.toFixed(2) + ' m (terrain ' + minH.toFixed(2) + '-' + maxH.toFixed(2) + ')');
  }

  // Marches devant la porte, du parquet jusqu'au terrain naturel
  // (recette tour/chapelle : une plateforme Ground par marche -> on monte)
  buildSteps(floorTop, matSteps) {
    const game = this.game, h = CONFIG.house;
    const house = this.house, f = this.doorFace;
    const w = house.w, d = house.d;
    const cosY = Math.cos(house.yaw), sinY = Math.sin(house.yaw);
    const toWorld = (lx, lz) => ({
      x: house.cx + lx * cosY + lz * sinY,
      z: house.cz - lx * sinY + lz * cosY,
    });
    // axe sortant (n) et axe porteur de la façade
    const outX = f.axis === 'x' ? 0 : f.n[0];
    const outZ = f.axis === 'x' ? f.n[1] : 0;
    const stepW = h.doorWidth + 1.0; // un peu plus large que la porte
    const run = 0.45;                // profondeur d'une marche
    const stepOut = f.axis === 'x'
      ? toWorld(h.doorOffset, f.n[1] * (d / 2 + run))
      : toWorld(f.n[0] * (w / 2 + run), h.doorOffset);
    const groundY = game.ground.heightAt(stepOut.x, stepOut.z);
    const rise = Math.max(0, floorTop - groundY);
    const count = Math.min(6, Math.max(1, Math.ceil(rise / 0.28)));
    const riseStep = rise / count;
    for (let i = 0; i < count; i++) {
      const top = floorTop - riseStep * (i + 1);
      const depth = (f.axis === 'x' ? d : w) / 2 + run * (i + 0.5);
      const lx = f.axis === 'x' ? h.doorOffset : outX * depth;
      const lz = f.axis === 'x' ? outZ * depth : h.doorOffset;
      const p = toWorld(lx, lz);
      const hh = Math.max(0.2, top - game.ground.heightAt(p.x, p.z) + 0.15);
      const step = new THREE.Mesh(new THREE.BoxGeometry(
        f.axis === 'x' ? stepW - i * 0.05 : run * 1.2,
        hh,
        f.axis === 'x' ? run * 1.2 : stepW - i * 0.05
      ), matSteps);
      step.position.set(p.x, top - hh / 2, p.z);
      step.rotation.y = house.yaw;
      addOutline(step, 1.05, CONFIG.props.outlineColor);
      game.scene.add(step);
      // plateforme franchissable (le joueur monte marche par marche)
      game.ground.addPlatform(p.x, p.z, f.axis === 'x' ? stepW : run * 1.4, f.axis === 'x' ? run * 1.4 : stepW, top, house.yaw);
    }
  }

  // Mobilier intérieur : lit, lavabo et petite douche, posés sur le parquet.
  // Disposition selon la façade de la porte (n = normale SORTANTE au niveau de
  // la porte, en coordonnées locales de la maison) :
  // - lit : tête contre le mur du FOND, le long du mur latéral gauche ;
  // - douche : cabine d'angle du FOND, côté droit (loin de la porte) ;
  // - lavabo : mur latéral gauche, côté porte.
  // Positions calculées en coordonnées LOCALES (lx, lz) puis converties en
  // monde pour les colliders ; les meshes sont enfants d'un groupe posé au
  // centre de la maison (rotation = yaw de la maison), dessus de parquet = 0.
  buildFurniture(floorTop) {
    const game = this.game;
    const h = CONFIG.house, it = h.interior;
    const house = this.house;
    const w = house.w, d = house.d;
    const n = this.doorFace.n;
    const doorOnZ = this.doorFace.axis === 'x'; // porte sur un mur ±z (n = [0, ±1])
    // backX / backZ : signes pointant vers le mur du FOND (opposé à la porte)
    const backX = doorOnZ ? 0 : -n[0];
    const backZ = doorOnZ ? -n[1] : 0;
    const mat = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, ...extra });
    const box = (bw, bh, bd2, m) => new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd2), m);

    const furn = new THREE.Group();
    furn.position.set(house.cx, floorTop, house.cz);
    furn.rotation.y = house.yaw;
    game.scene.add(furn);
    this.furniture = furn;
    const add = (group, lx, lz) => {
      group.position.set(lx, 0, lz);
      furn.add(group);
      return group;
    };
    // conversion local -> monde (même formule que le groupe : rotation.y = yaw)
    const cosY = Math.cos(house.yaw), sinY = Math.sin(house.yaw);
    const toWorld = (lx, lz) => ({
      x: house.cx + lx * cosY + lz * sinY,
      z: house.cz - lx * sinY + lz * cosY,
    });
    const pushCollider = (lx, lz, cw, cd2, maxYRel) => {
      const p = toWorld(lx, lz);
      game.colliders.push({
        cx: p.x, cz: p.z,
        w: doorOnZ ? cw : cd2, // porte sur un mur ±x : le lit est tourné, largeurs échangées
        d: doorOnZ ? cd2 : cw,
        yaw: house.yaw,
        maxY: floorTop + maxYRel,
      });
    };

    // placement selon l'orientation de la porte
    let bedPos, showerPos, sinkPos, bedYaw, corner, sinkWall;
    if (doorOnZ) {
      // porte sur un mur ±z : le fond est le mur z = backZ·d/2
      bedPos = [-w / 2 + 0.78, backZ * (d / 2 - 1.06)];   // tête au fond, mur -x
      showerPos = [w / 2 - 0.62, backZ * (d / 2 - 0.62)]; // coin fond × mur +x
      sinkPos = [-w / 2 + 0.5, -backZ * (d / 2 - 0.5)];   // mur -x, côté porte
      bedYaw = Math.atan2(0, -backZ); // tête du lit (-z local) vers le fond
      corner = [0.42, backZ * 0.42];  // coin entre mur +x et mur du fond
      sinkWall = [-1, 0];             // robinet monté sur le mur -x
    } else {
      // porte sur un mur ±x : le fond est le mur x = backX·w/2
      bedPos = [backX * (w / 2 - 1.06), -d / 2 + 0.78];   // tête au fond, mur -z
      showerPos = [backX * (w / 2 - 0.62), d / 2 - 0.62]; // coin fond × mur +z
      sinkPos = [-backX * (w / 2 - 0.5), d / 2 - 0.5];    // mur +z, côté porte
      bedYaw = Math.atan2(-backX, 0); // tête du lit (-z local) vers le fond
      corner = [backX * 0.42, 0.42];  // coin entre mur du fond et mur +z
      sinkWall = [0, 1];              // robinet monté sur le mur +z
    }

    // --- Lit (2 m × 1,4 m) ---
    const bed = new THREE.Group();
    add(bed, bedPos[0], bedPos[1]);
    bed.rotation.y = bedYaw;
    const frame = box(1.4, 0.35, 2.0, mat(it.bedFrame));
    frame.position.y = 0.175;
    const headboard = box(1.4, 0.7, 0.08, mat(it.bedFrame));
    headboard.position.set(0, 0.35, -0.96);
    const mattress = box(1.3, 0.18, 1.9, mat(it.mattress));
    mattress.position.y = 0.44;
    const pillow = box(0.55, 0.12, 0.35, mat(it.pillow));
    pillow.position.set(0, 0.58, -0.72);
    const blanket = box(1.32, 0.09, 1.05, mat(it.blanket));
    blanket.position.set(0, 0.55, 0.42);
    bed.add(frame, headboard, mattress, pillow, blanket);
    addOutline(bed, 1.05, CONFIG.props.outlineColor);
    pushCollider(bedPos[0], bedPos[1], 1.4, 2.0, 0.75);

    // --- Lavabo : pédestal + cuve + robinet ---
    const sink = new THREE.Group();
    add(sink, sinkPos[0], sinkPos[1]);
    const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 0.72, 10), mat(it.ceramic));
    pedestal.position.y = 0.36;
    const basin = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.2, 0.16, 12), mat(it.ceramic));
    basin.position.y = 0.8;
    const basinHole = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.02, 12), mat(0xc8d4dc));
    basinHole.position.y = 0.885;
    // robinet : col monté côté mur + bec qui avance vers la cuve
    const faucet = box(0.05, 0.2, 0.05, mat(it.chrome));
    faucet.position.set(sinkWall[0] * 0.14, 0.95, sinkWall[1] * 0.14);
    const spout = box(sinkWall[0] ? 0.18 : 0.04, 0.04, sinkWall[0] ? 0.04 : 0.18, mat(it.chrome));
    spout.position.set(sinkWall[0] * 0.06, 1.03, sinkWall[1] * 0.06);
    sink.add(pedestal, basin, basinHole, faucet, spout);
    addOutline(sink, 1.05, CONFIG.props.outlineColor);
    pushCollider(sinkPos[0], sinkPos[1], 0.45, 0.45, 1.0);

    // --- Douche : receveur + 2 parois vitrées + pommeau, cabine d'angle du fond ---
    const shower = new THREE.Group();
    add(shower, showerPos[0], showerPos[1]);
    const tray = box(1.0, 0.08, 1.0, mat(it.tray));
    tray.position.y = 0.04;
    // parois vitrées sur les 2 côtés OUVERTS (les 2 murs porteurs ferment les
    // 2 autres) : la paroi en x recule vers le centre, celle en z vers la porte
    const glassMat = mat(it.glass, { transparent: true, opacity: 0.35 });
    const glassH = 1.9;
    const pxOff = -(doorOnZ ? 1 : backX) * 0.48; // décalage de la paroi mince en x
    const pzOff = -(doorOnZ ? backZ : 1) * 0.48; // décalage de la paroi mince en z
    const g1 = box(doorOnZ ? 1.0 : 0.04, glassH, doorOnZ ? 0.04 : 1.0, glassMat);
    g1.position.set(pxOff, glassH / 2, 0);
    const g2 = box(doorOnZ ? 0.04 : 1.0, glassH, doorOnZ ? 1.0 : 0.04, glassMat);
    g2.position.set(0, glassH / 2, pzOff);
    // colonne + bras + pommeau dans le coin entre les 2 murs porteurs
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.7, 8), mat(it.chrome));
    pipe.position.set(corner[0], 0.85, corner[1]);
    const arm = box(0.34, 0.04, 0.04, mat(it.chrome));
    arm.rotation.y = Math.atan2(corner[1], -corner[0]); // bras en diagonale vers le centre du receveur
    arm.position.set(corner[0] * 0.7, 1.68, corner[1] * 0.7);
    const head = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.05, 0.06, 10), mat(it.chrome));
    head.position.set(corner[0] * 0.25, 1.62, corner[1] * 0.25);
    shower.add(tray, g1, g2, pipe, arm, head);
    addOutline(shower, 1.04, CONFIG.props.outlineColor);
    pushCollider(showerPos[0], showerPos[1], 1.0, 1.0, 2.0);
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
}
