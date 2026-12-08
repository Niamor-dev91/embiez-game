import * as THREE from 'three';

import { CONFIG } from '../config.js';
import { Npc } from '../npc/Npc.js';
import { addOutline } from '../utils/Outline.js';

// Boutique du port : la plus grande maison près du spawn reçoit une porte
// (trou dans le mur : 4 colliders de murs au lieu de la boîte pleine), un
// plafond intérieur, un sol aplani + parquet, un comptoir, des articles
// exposés au mur du fond (gilet pare-balles, bazooka) et un PNJ vendeur au
// fond, face à l'entrée. Ventes : gilet pare-balles (E), bazooka (B) et
// roquettes (T) près du vendeur, fiche d'achat tactile. Si pas assez d'€,
// le vendeur renvoie vers les missions de Fernand (au bar du port).

// Texture de parquet (lattes + joints) générée en canvas (partagée avec la
// maison achetable, cf. BuyableHouse.js)
export function parquetTexture(s) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 256;
  const ctx = cv.getContext('2d');
  const hex = (n) => '#' + n.toString(16).padStart(6, '0');
  ctx.fillStyle = hex(s.parquetBase);
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 8; i++) {
    if (i % 2) { ctx.fillStyle = 'rgba(255,255,255,0.10)'; ctx.fillRect(i * 32, 0, 32, 256); } // latte éclaircie
    ctx.fillStyle = hex(s.parquetJoint);
    ctx.fillRect(i * 32, 0, 2, 256); // joint entre les lattes
    ctx.fillRect(i * 32, (i * 67) % 256, 32, 2); // joint de bout décalé par latte
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class Shop {
  constructor(game) {
    this.game = game;
    this.house = null;  // collider du bâtiment boutique
    this.door = null;   // porte visuelle
    this.keeper = null; // PNJ vendeur
    this.idx = -1;      // index du bâtiment dans buildings.colliders
    this.uiOpen = false; // fiche vendeur (tactile) ouverte ou non
    this.uiEl = null;
    this.setup();
  }

  get valid() { return this.idx >= 0; }

  setup() {
    const game = this.game;
    const s = CONFIG.shop;
    const sp = CONFIG.player.spawn;
    const idx = game.buildings.biggestNear(sp.x, sp.z, s.houseMaxDistance);
    if (idx < 0) return; // pas de boutique (Game laisse this.shop = null)
    const house = game.buildings.colliders[idx];
    game.buildings.paintRoof(idx, s.roofColor); // toit jaune pastis : repérable de loin
    const colliders = game.colliders;
    colliders.splice(colliders.indexOf(house), 1); // la boîte pleine part
    const cosY = Math.cos(house.yaw);
    const sinY = Math.sin(house.yaw);
    const toWorld = (lx, lz) => ({
      x: house.cx + lx * cosY + lz * sinY,
      z: house.cz - lx * sinY + lz * cosY,
    });
    const w = house.w, d = house.d, t = s.wallThickness, dw = s.doorWidth;
    // Façades locales : normale locale, longueur, axe le long du mur
    const facades = [
      { n: [0, 1], len: w, axis: 'x' },
      { n: [0, -1], len: w, axis: 'x' },
      { n: [1, 0], len: d, axis: 'z' },
      { n: [-1, 0], len: d, axis: 'z' },
    ];
    // La porte va sur la façade la plus proche du spawn
    let doorFace = facades[0];
    let bd = Infinity;
    for (const f of facades) {
      const mid = f.axis === 'x' ? toWorld(0, f.n[1] * d / 2) : toWorld(f.n[0] * w / 2, 0);
      const dist = Math.hypot(mid.x - sp.x, mid.z - sp.z);
      if (dist < bd) { bd = dist; doorFace = f; }
    }
    // 4 murs ; la façade de la porte est coupée en deux autour du trou central
    const walls = [];
    const bOSM = game.buildings.list[idx];
    const wallTopY = game.ground.heightAt(house.cx, house.cz) + (bOSM.height || 6);
    for (const f of facades) {
      const push = (lx, lz, alongLen) => {
        const p = toWorld(lx, lz);
        walls.push(f.axis === 'x'
          ? { cx: p.x, cz: p.z, w: alongLen, d: t, yaw: house.yaw, maxY: wallTopY }
          : { cx: p.x, cz: p.z, w: t, d: alongLen, yaw: house.yaw, maxY: wallTopY });
      };
      if (f === doorFace) {
        // Trou décalé de doorOffset (0.5 m) le long du mur : la porte ne tombe
        // pas sur une fenêtre (les fenêtres sont centrées sur la façade)
        const off = s.doorOffset;
        const segL = f.len / 2 + off - dw / 2; // morceau avant le trou
        const segR = f.len / 2 - off - dw / 2; // morceau après le trou
        if (segL > 0.01) {
          const cL = (-f.len / 2 + off - dw / 2) / 2;
          if (f.axis === 'x') push(cL, f.n[1] * d / 2, segL);
          else push(f.n[0] * w / 2, cL, segL);
        }
        if (segR > 0.01) {
          const cR = (off + dw / 2 + f.len / 2) / 2;
          if (f.axis === 'x') push(cR, f.n[1] * d / 2, segR);
          else push(f.n[0] * w / 2, cR, segR);
        }
      } else if (f.axis === 'x') push(0, f.n[1] * d / 2, f.len);
      else push(f.n[0] * w / 2, 0, f.len);
    }
    colliders.push(...walls);

    // Porte visuelle en bois, entrouverte, dans le trou de la façade
    const dl = doorFace.axis === 'x'
      ? [s.doorOffset, doorFace.n[1] * (d / 2 + 0.08)]
      : [doorFace.n[0] * (w / 2 + 0.08), s.doorOffset];
    const dp = toWorld(dl[0], dl[1]);
    const door = new THREE.Mesh(
      new THREE.BoxGeometry(s.doorWidth, s.doorHeight, 0.12),
      new THREE.MeshLambertMaterial({ color: s.doorColor })
    );
    door.position.set(dp.x, game.ground.heightAt(dp.x, dp.z) + s.doorHeight / 2, dp.z);
    // Dans l'AXE du mur (à peine entreouverte), décalée de doorOffset
    door.rotation.y = house.yaw + (doorFace.axis === 'z' ? Math.PI / 2 : 0) + 0.12; // entrouverte
    addOutline(door, 1.06, CONFIG.props.outlineColor);
    game.scene.add(door);

    // Intérieur de la boutique : plafond beige sous le toit (au-dessus du
    // joueur, pour ne pas voir le toit jaune de dessous).
    const ceil = new THREE.Mesh(
      new THREE.BoxGeometry(w - 0.4, 0.12, d - 0.4),
      new THREE.MeshLambertMaterial({ color: s.interiorCeilColor })
    );
    ceil.position.set(house.cx, wallTopY - 0.06, house.cz);
    ceil.rotation.y = house.yaw;
    game.scene.add(ceil);

    // --- Sol intérieur : terrain aplani au niveau du BAS DE LA PORTE + parquet ---
    // La maison est sur une pente : le centre est plus haut que l'entrée. On
    // aplatit TOUT le rectangle (marge +20 m, comme la chapelle : la grille fait
    // 10 m, un rect exact ne couvrirait que ~4x2 cellules) au niveau du seuil,
    // sinon le parquet passe au-dessus de la porte. Les murs descendent déjà
    // jusqu'au coin le plus bas (Buildings) : aucun jour sous eux.
    const floorY = game.ground.heightAt(dp.x, dp.z); // seuil de la porte
    game.terrain.flattenRect(house.cx, house.cz, w + 20, d + 20, house.yaw, floorY);
    const tex = parquetTexture(s);
    tex.repeat.set(w / 3, d / 3); // une tuile ~3 m (8 lattes de ~37 cm)
    const parquet = new THREE.Mesh(
      new THREE.BoxGeometry(w - 0.5, 0.08, d - 0.5),
      new THREE.MeshLambertMaterial({ map: tex })
    );
    parquet.position.set(house.cx, floorY + 0.06, house.cz); // dessus à floorY + 0.10
    parquet.rotation.y = house.yaw;
    game.scene.add(parquet);

    // --- Vendeur : au FOND de la maison, contre le mur, face à la porte ---
    const n = doorFace.n;
    const keeperYaw = house.yaw
      + (n[0] ? (n[0] > 0 ? Math.PI / 2 : -Math.PI / 2) : (n[1] > 0 ? 0 : Math.PI));
    const bx = -n[0] * (w / 2 - s.keeperBackOffset);
    const bz = -n[1] * (d / 2 - s.keeperBackOffset);
    const bp = toWorld(bx, bz);
    const keeper = new Npc(game.scene, game.ground, colliders, null, 555, false, s.keeperColors);
    keeper.group.position.set(bp.x, floorY + 0.1, bp.z); // sur le parquet
    keeper.state = 'wait';
    keeper.group.rotation.y = keeperYaw; // face à l'entrée

    // --- Comptoir devant le vendeur (collider : on ne le traverse pas) ---
    const cLen = Math.min(s.counterMaxLen, (doorFace.axis === 'x' ? w : d) - 3);
    const cp = toWorld(bx + n[0] * s.counterOffset, bz + n[1] * s.counterOffset);
    const comptoir = new THREE.Group();
    const corps = new THREE.Mesh(
      new THREE.BoxGeometry(doorFace.axis === 'x' ? cLen : 0.7, 1.0, doorFace.axis === 'x' ? 0.7 : cLen),
      new THREE.MeshLambertMaterial({ color: s.counterColor })
    );
    corps.position.y = 0.5;
    const plateau = new THREE.Mesh(
      new THREE.BoxGeometry(doorFace.axis === 'x' ? cLen + 0.25 : 0.95, 0.07, doorFace.axis === 'x' ? 0.95 : cLen + 0.25),
      new THREE.MeshLambertMaterial({ color: s.counterTopColor })
    );
    plateau.position.y = 1.05;
    comptoir.add(corps, plateau);
    addOutline(comptoir, 1.05, CONFIG.props.outlineColor);
    comptoir.position.set(cp.x, floorY + 0.1, cp.z);
    comptoir.rotation.y = house.yaw;
    game.scene.add(comptoir);
    colliders.push({ cx: cp.x, cz: cp.z, w: doorFace.axis === 'x' ? cLen : 0.7, d: doorFace.axis === 'x' ? 0.7 : cLen, yaw: house.yaw, maxY: floorY + 1.1 });

    // --- Cloisons latérales : du comptoir au mur du fond, des deux côtés ---
    // Elles ferment la zone vendeur : le joueur ne peut plus l'atteindre, il
    // reste de l'autre côté du comptoir pour lui parler.
    const perp = [n[1], -n[0]]; // axe le long du mur du fond
    const bLen = s.counterOffset - s.wallThickness / 2 - 0.35 + 0.25; // du mur au coeur du comptoir (+recouvrement)
    const bCenter = [bx + n[0] * (s.counterOffset - bLen / 2 - 0.1), bz + n[1] * (s.counterOffset - bLen / 2 - 0.1)];
    for (const side of [-1, 1]) {
      const bl = [bCenter[0] + perp[0] * side * (cLen / 2 + 0.06), bCenter[1] + perp[1] * side * (cLen / 2 + 0.06)];
      const bw = toWorld(bl[0], bl[1]);
      const cloison = new THREE.Mesh(
        new THREE.BoxGeometry(n[0] ? bLen : 0.12, s.barrierHeight, n[1] ? bLen : 0.12),
        new THREE.MeshLambertMaterial({ color: s.counterColor })
      );
      cloison.position.set(bw.x, floorY + 0.1 + s.barrierHeight / 2, bw.z);
      cloison.rotation.y = house.yaw;
      addOutline(cloison, 1.05, CONFIG.props.outlineColor);
      game.scene.add(cloison);
      colliders.push({
        cx: bw.x, cz: bw.z,
        w: n[0] ? bLen : 0.12, d: n[1] ? bLen : 0.12,
        yaw: house.yaw, maxY: floorY + 0.1 + s.barrierHeight,
      });
    }

    // --- Articles exposés au mur du fond : gilet pare-balles + bazooka ---
    const items = new THREE.Group(); // repère : +z = vers la salle (face au comptoir)
    items.rotation.y = keeperYaw;
    items.position.set(bp.x, floorY + 0.1, bp.z);
    const wood = new THREE.MeshLambertMaterial({ color: s.counterColor });
    const zMur = -s.keeperBackOffset + 0.22; // juste devant la face intérieure du mur
    // étagère + gilet (à gauche)
    const etagV = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.05, 0.3), wood);
    etagV.position.set(-1.6, 1.25, zMur);
    const gilet = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 0.7, 0.16),
      new THREE.MeshLambertMaterial({ color: s.vestColor })
    );
    gilet.position.set(-1.6, 1.68, zMur);
    const plq = new THREE.Mesh(
      new THREE.BoxGeometry(0.4, 0.42, 0.05),
      new THREE.MeshLambertMaterial({ color: s.vestPlateColor })
    );
    plq.position.set(-1.6, 1.62, zMur + 0.09);
    // étagère + bazooka DRESSÉ à la verticale (à droite) + roquette couchée à côté
    const etagB = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.05, 0.3), wood);
    etagB.position.set(1.5, 1.42, zMur);
    const tube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.07, 0.07, 1.15, 10),
      new THREE.MeshLambertMaterial({ color: s.bazookaWallColor })
    );
    tube.position.set(1.5, 1.45 + 0.575, zMur + 0.02); // dressé sur l'étagère (axe vertical)
    const ogive = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.18, 10), new THREE.MeshLambertMaterial({ color: 0x1a1a1a }));
    ogive.position.set(1.5, 1.45 + 1.15 + 0.09, zMur + 0.02); // pointe en haut, au bout du tube
    const rk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.045, 0.55, 8),
      new THREE.MeshLambertMaterial({ color: 0x8a8a92 })
    );
    rk.rotation.z = Math.PI / 2; // couchée sur l'étagère, à côté du tube
    rk.position.set(1.5 - 0.45, 1.45 + 0.045, zMur + 0.02);
    items.add(etagV, gilet, plq, etagB, tube, ogive, rk);
    game.scene.add(items);

    this.house = house;
    this.door = door;
    this.keeper = keeper;
    this.idx = idx;
    console.log('[Shop] boutique : maison ' + w.toFixed(1) + 'x' + d.toFixed(1) + ' m à '
      + Math.hypot(house.cx - sp.x, house.cz - sp.z).toFixed(0) + ' m du spawn, '
      + walls.length + ' murs + porte, sol aplani + parquet, comptoir, articles au mur, '
      + 'vendeur au fond face à la porte');
  }

  // Achat au vendeur (E à moins de shop.interactDistance) : gilet pare-balles
  buyArmor() {
    const game = this.game;
    const s = CONFIG.shop;
    if (game.player.armor >= s.armor) {
      game.notice = 'Gilet pare-balles déjà au max (🛡 ' + s.armor + ')';
      game.noticeTimer = 3;
      return;
    }
    if (game.player.money < s.price) {
      game.notice = 'Pas assez d\'€ ! (' + game.player.money + ' € / ' + s.price + ' €) — les missions de Fernand rapportent bien, va le voir au bar ! 🍺';
      game.noticeTimer = 5;
      return;
    }
    game.player.money -= s.price;
    game.player.armor = s.armor;
    game.notice = 'Gilet pare-balles acheté ! 🛡 ' + s.armor + ' (' + game.player.money + ' € restants)';
    game.noticeTimer = 4;
  }

  // Le joueur est assez proche du vendeur pour acheter (E / B / T)
  near() {
    if (!this.keeper) return false;
    const kp = this.keeper.group.position;
    const pp = this.game.player.group.position;
    return Math.hypot(pp.x - kp.x, pp.z - kp.z) < CONFIG.shop.interactDistance;
  }

  // --- Fiche vendeur (UI tactile en bas d'écran) ---
  openUi() { this.uiOpen = true; this.renderUi(); }
  closeUi() { this.uiOpen = false; this.renderUi(); }

  renderUi() {
    if (!this.uiEl) this.uiEl = document.getElementById('shop-ui');
    const el = this.uiEl;
    if (!el) return;
    if (!this.uiOpen) { el.classList.remove('open'); return; }
    el.classList.add('open');
    const game = this.game;
    const s = CONFIG.shop, p = game.player, bz = game.bazooka;
    const rows = [];
    const armorMaxed = p.armor >= s.armor;
    rows.push({
      label: '🛡 Gilet pare-balles ' + s.armor + ' PV bouclier',
      price: s.price, done: armorMaxed, fn: () => this.buyArmor(),
    });
    rows.push({
      label: '🚀 Bazooka (5 roquettes offertes)',
      price: s.bazookaPrice, done: p.hasBazooka, fn: () => this.buyBazooka(),
    });
    if (p.hasBazooka) {
      const rocketsMaxed = bz.rockets >= CONFIG.weapon.bazooka.maxRockets;
      rows.push({
        label: '🎆 Roquette (' + bz.rockets + '/' + CONFIG.weapon.bazooka.maxRockets + ' en stock)',
        price: s.rocketPrice, done: rocketsMaxed, fn: () => this.buyRocket(),
      });
    }
    el.innerHTML = '<div class="shop-title">🛒 Boutique du port <span id="shop-close">✖</span></div>'
      + rows.map((r, i) =>
        '<div class="shop-row' + (r.done ? ' off' : '') + '" data-i="' + i + '">'
        + '<span>' + r.label + '</span>'
        + '<span class="shop-price">' + (r.done ? '✓ possédé' : r.price + ' €') + '</span></div>').join('');
    el.querySelectorAll('.shop-row').forEach((row) => {
      const buy = (e) => {
        e.preventDefault();
        const r = rows[+row.dataset.i];
        if (!r.done) { r.fn(); this.renderUi(); } // re-render : prix soldés, états à jour
      };
      row.addEventListener('touchstart', buy, { passive: false });
      row.addEventListener('click', buy);
    });
    const close = document.getElementById('shop-close');
    if (close) {
      const shut = (e) => { e.preventDefault(); this.closeUi(); };
      close.addEventListener('touchstart', shut, { passive: false });
      close.addEventListener('click', shut);
    }
  }

  // Achat du bazooka (touche B près du vendeur) : 1000 €, 5 roquettes offertes
  buyBazooka() {
    const game = this.game;
    const s = CONFIG.shop;
    if (game.player.hasBazooka) {
      game.notice = 'Bazooka déjà acheté ! 🚀 (' + game.bazooka.rockets + ' roquettes restantes — T pour en racheter)';
      game.noticeTimer = 4;
      return;
    }
    if (game.player.money < s.bazookaPrice) {
      game.notice = 'Pas assez d\'€ pour le bazooka ! (' + game.player.money + ' € / ' + s.bazookaPrice + ' €) — les missions de Fernand rapportent bien ! 🍺';
      game.noticeTimer = 5;
      return;
    }
    game.player.money -= s.bazookaPrice;
    game.player.hasBazooka = true;
    game.bazooka.rockets = CONFIG.weapon.bazooka.rockets; // 5 roquettes offertes
    game.notice = 'Bazooka acheté ! 🚀 ' + game.bazooka.rockets + ' roquettes (' + game.player.money + ' € restants)';
    game.noticeTimer = 4;
  }

  // Achat d'une roquette (touche T près du vendeur) : 100 € l'unité
  buyRocket() {
    const game = this.game;
    const s = CONFIG.shop;
    if (!game.player.hasBazooka) {
      game.notice = 'Il te faut d\'abord le bazooka ! (touche B, ' + s.bazookaPrice + ' €) 🚀';
      game.noticeTimer = 4;
      return;
    }
    if (game.bazooka.rockets >= CONFIG.weapon.bazooka.maxRockets) {
      game.notice = 'Stock de roquettes au max (' + CONFIG.weapon.bazooka.maxRockets + ') 🚀';
      game.noticeTimer = 3;
      return;
    }
    if (game.player.money < s.rocketPrice) {
      game.notice = 'Pas assez d\'€ pour une roquette ! (' + game.player.money + ' € / ' + s.rocketPrice + ' €) — les missions de Fernand rapportent bien ! 🍺';
      game.noticeTimer = 5;
      return;
    }
    game.player.money -= s.rocketPrice;
    game.bazooka.addRocket();
    game.notice = 'Roquette achetée ! 🚀 ' + game.bazooka.rockets + ' en stock (' + game.player.money + ' € restants)';
    game.noticeTimer = 3;
  }
}
