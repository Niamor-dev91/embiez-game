import * as THREE from 'three';

import { CONFIG } from '../config.js';
import { Npc } from '../npc/Npc.js';
import { addOutline } from '../utils/Outline.js';

// Boutique du port : la plus grande maison près du spawn reçoit une porte
// (trou dans le mur : 4 colliders de murs au lieu de la boîte pleine), un
// plafond intérieur et un PNJ vendeur. Ventes : gilet pare-balles (E),
// bazooka (B) et roquettes (T) près du vendeur, fiche d'achat tactile.
// Si pas assez d'€, le vendeur oriente vers la mission pastis (direction du
// client en 8 points cardinaux).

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
    // joueur, pour ne pas voir le toit jaune de dessous). Sol = terrain tel quel.
    const ceil = new THREE.Mesh(
      new THREE.BoxGeometry(w - 0.4, 0.12, d - 0.4),
      new THREE.MeshLambertMaterial({ color: s.interiorCeilColor })
    );
    ceil.position.set(house.cx, wallTopY - 0.06, house.cz);
    ceil.rotation.y = house.yaw;
    game.scene.add(ceil);

    // PNJ vendeur à l'intérieur (immobile, look vert)
    const keeper = new Npc(game.scene, game.ground, colliders, null, 555, false, s.keeperColors);
    keeper.group.position.set(house.cx, game.ground.heightAt(house.cx, house.cz), house.cz);
    keeper.state = 'wait';
    this.house = house;
    this.door = door;
    this.keeper = keeper;
    this.idx = idx;
    console.log('[Shop] boutique : maison ' + w.toFixed(1) + 'x' + d.toFixed(1) + ' m à '
      + Math.hypot(house.cx - sp.x, house.cz - sp.z).toFixed(0) + ' m du spawn, '
      + walls.length + ' murs + porte, vendeur posé');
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
      // Le vendeur oriente le joueur vers la mission pastis : direction de la
      // dame (client) par rapport au spawn, en 8 points cardinaux.
      const dir = game.missionLivraison.clientDirectionHint();
      game.notice = 'Pas assez d\'€ ! (' + game.player.money + ' € / ' + s.price + ' €) — la dame qui veut le pastis est au ' + dir + ' ! 🍾';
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
      game.notice = 'Pas assez d\'€ pour le bazooka ! (' + game.player.money + ' € / ' + s.bazookaPrice + ' €) — la dame qui veut le pastis est au '
        + game.missionLivraison.clientDirectionHint() + ' ! 🍾';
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
      game.notice = 'Pas assez d\'€ pour une roquette ! (' + game.player.money + ' € / ' + s.rocketPrice + ' €) — la dame qui veut le pastis est au '
        + game.missionLivraison.clientDirectionHint() + ' ! 🍾';
      game.noticeTimer = 5;
      return;
    }
    game.player.money -= s.rocketPrice;
    game.bazooka.addRocket();
    game.notice = 'Roquette achetée ! 🚀 ' + game.bazooka.rockets + ' en stock (' + game.player.money + ' € restants)';
    game.noticeTimer = 3;
  }
}
