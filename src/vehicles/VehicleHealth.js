import * as THREE from 'three';

import { CONFIG } from '../config.js';

// --- Points de vie des véhicules -------------------------------------------
// Chaque véhicule démarre avec CONFIG.vehicle.maxHp PV (15).
// -1 PV par collision (voiture<->voiture, voiture<->PNJ) et par balle.
// hp < 10 : fumée blanche ; hp < 5 : fumée noire ; hp = 0 : le véhicule prend
// feu et tombe en panne. Un personnage à bord est protégé des balles (elles
// touchent le véhicule), mais il brûle : CONFIG.vehicle.burnDps PV/s tant
// qu'il reste dans le véhicule en feu (géré dans Game.update).

const MAX_PARTICLES = 24; // sprites de fumée/feu par véhicule (pool)

let smokeTexture = null;
export function getSmokeTexture() {
  if (smokeTexture) return smokeTexture;
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const ctx = cv.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.55, 'rgba(255,255,255,0.55)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  smokeTexture = new THREE.CanvasTexture(cv);
  return smokeTexture;
}

// À appeler dans le constructeur (et le reset) de chaque véhicule :
// Car, TrafficCar, Boat, Helicopter (Hans 350 civil).
export function initVehicleHealth(v) {
  // restaure les couleurs originales si le véhicule était noirci par le feu
  if (v.fx && v.fx.charring) {
    for (const m of v.fx.charring.mats) m.mat.color.copy(m.orig);
  }
  v.hp = CONFIG.vehicle.maxHp;
  v.dead = false;      // en feu / en panne (hp = 0)
  v.hitCooldown = 0;   // anti double compte pendant un contact soutenu
  v.hitRadius = v.hitRadius || 2.2; // rayon de la cible "balle"
  v.fx = null;         // pool de particules créé à la volée
}

// Inflige `n` dégâts au véhicule. Retourne true s'il vient de passer à 0 PV
// (prend feu + panne). Le personnage à bord n'est PAS tué sur le coup : il
// reste protégé des balles et perd CONFIG.vehicle.burnDps PV/s tant qu'il
// reste dans le véhicule en feu (brûlure gérée dans Game.update).
// `game` est conservé pour l'API des appels existants.
export function damageVehicle(v, n = 1, game = null) {
  if (!v || v.hp === undefined || v.dead) return false;
  v.hp = Math.max(0, v.hp - n);
  if (v.hp > 0) return false;
  v.dead = true;
  v.speed = 0;
  if (v.vy !== undefined) v.vy = 0;
  if (v.startFall) v.startFall(); // hélico en l'air : chute libre
  return true;
}

function spawnParticle(fx, mode) {
  const p = fx.sprites.find((s) => s.life <= 0);
  if (!p) return;
  const fire = mode === 'fire';
  p.life = p.maxLife = fire ? 0.7 + Math.random() * 0.5 : 1.6 + Math.random() * 1.4;
  p.s.position.set((Math.random() - 0.5) * 0.7, 1.25 + Math.random() * 0.3, (Math.random() - 0.5) * 1.2);
  p.vx = (Math.random() - 0.5) * 0.5;
  p.vz = (Math.random() - 0.5) * 0.5;
  p.vy = fire ? 2.2 + Math.random() * 1.6 : 1.1 + Math.random() * 0.9;
  p.size = fire ? 0.5 + Math.random() * 0.4 : 0.7 + Math.random() * 0.5;
  p.grow = fire ? 1.6 : 2.4;
  p.baseOpacity = fire ? 0.85 : mode === 'black' ? 0.6 : 0.45;
  if (fire) {
    const c = Math.random();
    p.s.material.color.setHex(c < 0.4 ? 0xffcc33 : c < 0.75 ? 0xff7722 : 0xdd2200);
    p.s.material.blending = THREE.AdditiveBlending;
  } else {
    p.s.material.color.setHex(mode === 'black' ? 0x181818 : 0xf2f2f2);
    p.s.material.blending = THREE.NormalBlending;
  }
  p.s.visible = true;
}

// Mise à jour des particules de fumée/feu d'un véhicule (appelée chaque frame
// pour tous les véhicules). `fireLight` = PointLight partagée (owned by Game),
// placée sur le véhicule en feu.
export function updateVehicleFx(v, delta, fireLight = null) {
  if (v.hitCooldown > 0) v.hitCooldown -= delta;
  if (v.hp === undefined) return; // pas un véhicule à PV
  const cfg = CONFIG.vehicle;

  if (!v.fx) {
    const sprites = [];
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const mat = new THREE.SpriteMaterial({
        map: getSmokeTexture(), transparent: true, opacity: 0, depthWrite: false,
      });
      const s = new THREE.Sprite(mat);
      s.visible = false;
      v.group.add(s);
      sprites.push({ s, life: 0, maxLife: 1, vx: 0, vy: 0, vz: 0, size: 1, grow: 1, baseOpacity: 0 });
    }
    v.fx = { sprites, spawnAcc: 0, smokeAcc: 0 };
  }
  const fx = v.fx;
  const dead = v.dead;
  const black = !dead && v.hp < cfg.smokeBlackBelow;
  const white = !dead && v.hp < cfg.smokeWhiteBelow;

  // --- Spawn ---
  if (dead) {
    fx.burnTime = (fx.burnTime || 0) + delta;
    if (fx.burnTime < cfg.burnDuration) { // le feu s'éteint après 2 min
      fx.spawnAcc += 16 * delta; // feu
      while (fx.spawnAcc >= 1) { fx.spawnAcc -= 1; spawnParticle(fx, 'fire'); }
      fx.smokeAcc += 8 * delta; // + fumée noire
      while (fx.smokeAcc >= 1) { fx.smokeAcc -= 1; spawnParticle(fx, 'black'); }
    }
    // --- Noircissement progressif de la carrosserie ---
    if (!fx.charring) {
      const mats = [];
      const BLACK = new THREE.Color(0x0a0a0a);
      v.group.traverse((o) => {
        if (o.isSprite || !o.isMesh || !o.material || o.material.userData.noChar) return;
        if (Array.isArray(o.material)) return;
        o.material = o.material.clone(); // ne touche pas aux matériaux partagés
        mats.push({ mat: o.material, orig: o.material.color.clone() });
      });
      fx.charring = { t: 0, mats, black: BLACK };
    }
    fx.charring.t += delta;
    const k = Math.min(1, fx.charring.t / cfg.charTime); // noir complet en charTime s
    for (const m of fx.charring.mats) m.mat.color.copy(m.orig).lerp(fx.charring.black, k);
    // --- Bateau à 0 PV : coule lentement ---
    if (v.floatY !== undefined) {
      v.floatY = Math.max(v.floatY - cfg.sinkSpeed * delta, cfg.sinkDepth);
      if (v.pos) v.pos.y = v.floatY;
      const sub = Math.min(1, (v.baseFloatY - v.floatY) / Math.abs(cfg.sinkDepth));
      v.group.rotation.x = 0.22 * sub;
      v.group.rotation.z = 0.15 * sub;
    }
  } else if (black) {
    fx.smokeAcc += 11 * delta;
    while (fx.smokeAcc >= 1) { fx.smokeAcc -= 1; spawnParticle(fx, 'black'); }
  } else if (white) {
    fx.smokeAcc += 4.5 * delta;
    while (fx.smokeAcc >= 1) { fx.smokeAcc -= 1; spawnParticle(fx, 'white'); }
  }

  // --- Update des particules ---
  for (const p of fx.sprites) {
    if (p.life <= 0) continue;
    p.life -= delta;
    if (p.life <= 0) { p.s.visible = false; p.s.material.opacity = 0; continue; }
    const t = 1 - p.life / p.maxLife; // 0 = début, 1 = fin
    p.s.position.x += p.vx * delta;
    p.s.position.y += p.vy * delta;
    p.s.position.z += p.vz * delta;
    const size = p.size * (1 + p.grow * t);
    p.s.scale.set(size, size, 1);
    p.s.material.opacity = p.baseOpacity * (1 - t) * Math.min(1, t * 8 + 0.2);
  }

  // --- Lumière de feu (partagée) ---
  if (fireLight) {
    if (dead && (fx.burnTime || 0) < cfg.burnDuration) {
      const wp = v.group.getWorldPosition(new THREE.Vector3());
      fireLight.position.set(wp.x, wp.y + 1.6, wp.z);
      fireLight.intensity = 5 + Math.random() * 7;
    }
  }
}
