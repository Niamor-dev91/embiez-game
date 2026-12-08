import * as THREE from 'three';

import { CONFIG } from '../config.js';
import { addOutline } from '../utils/Outline.js';
import { getSmokeTexture } from '../vehicles/VehicleHealth.js';
import { resolveCollisions } from '../utils/Collisions.js';
import { damageVehicle } from '../vehicles/VehicleHealth.js';

// Roquettes du bazooka : tir depuis la caméra, vol, impacts et explosion
// (15 dégâts aux PNJ / véhicules / hélicos — police et contrebande — dans le
// rayon), particules + flash lumineux. Alerte la police si un PNJ est touché.

export class Rockets {
  constructor(game) {
    this.game = game;
    this.list = [];        // roquettes en vol [{ mesh, vel, life }]
    this.fx = null;        // pool de particules d'explosion (créé à la volée)
    this.lightT = 0;       // temps restant de flash lumineux d'explosion
    this.pos = null;       // position de la dernière explosion
  }

  // Hélicoptères ciblables par les roquettes : celui de police + celui de
  // contrebande de la mission 5 (déclenché), s'il existe
  targetHelis(game) {
    const list = [game.heli];
    if (game.mission5 && game.mission5.heli) list.push(game.mission5.heli);
    return list.filter(Boolean);
  }

  // Lance une roquette depuis la caméra, dans la direction du tir
  fire() {
    const game = this.game;
    const b = CONFIG.weapon.bazooka;
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(game.camera.quaternion);
    const o = game.camera.position;
    const g = new THREE.Group();
    const tube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.06, 0.7, 10),
      new THREE.MeshLambertMaterial({ color: b.colors.tube })
    );
    tube.rotation.x = Math.PI / 2;
    const nose = new THREE.Mesh(
      new THREE.ConeGeometry(0.06, 0.16, 10),
      new THREE.MeshLambertMaterial({ color: b.colors.nose })
    );
    nose.rotation.x = -Math.PI / 2;
    nose.position.z = -0.43;
    g.add(tube, nose);
    addOutline(g, 1.15, b.colors.outline);
    g.position.set(o.x + dir.x * 0.6, o.y + dir.y * 0.6 - 0.1, o.z + dir.z * 0.6);
    game.scene.add(g);
    this.list.push({
      mesh: g,
      vel: { x: dir.x * b.speed, y: dir.y * b.speed, z: dir.z * b.speed },
      life: b.range / b.speed,
    });
  }

  // Avance les roquettes en vol, détecte les impacts, fait exploser
  update(delta) {
    const game = this.game;
    const b = CONFIG.weapon.bazooka;
    const half = game.ground.size / 2;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const r = this.list[i];
      r.life -= delta;
      const p = r.mesh.position;
      p.x += r.vel.x * delta;
      p.y += r.vel.y * delta;
      p.z += r.vel.z * delta;
      r.mesh.lookAt(p.x + r.vel.x, p.y + r.vel.y, p.z + r.vel.z);
      let boom = r.life <= 0;
      if (!boom && game.ground.heightAt(p.x, p.z) >= p.y) boom = true; // sol / mer
      if (!boom && (Math.abs(p.x) > half || Math.abs(p.z) > half)) boom = true; // limites du monde
      if (!boom) { // bâtiments / arbres
        const tp = { x: p.x, y: p.y, z: p.z };
        resolveCollisions(tp, 0.25, game.colliders);
        if (Math.abs(tp.x - p.x) > 0.01 || Math.abs(tp.z - p.z) > 0.01) boom = true;
      }
      if (!boom) { // PNJ
        for (const n of game.npcs) {
          if (n.hp <= 0) continue;
          const np = n.group.position;
          if (Math.hypot(np.x - p.x, np.y + 1 - p.y, np.z - p.z) < 0.9) { boom = true; break; }
        }
      }
      if (!boom) { // véhicules (le véhicule du joueur est épargné : pas d'auto-destruction)
        for (const v of game.vehicles) {
          if (v === game.vehicle) continue;
          if (v.hp !== undefined && v.hp <= 0) continue;
          if (Math.hypot(v.pos.x - p.x, v.pos.y + 0.9 - p.y, v.pos.z - p.z) < (v.hitRadius || 2) + 0.3) { boom = true; break; }
        }
      }
      if (!boom) { // hélicoptères (police + contrebande de la mission 5)
        for (const h of this.targetHelis(game)) {
          if (h.state === 'active' && h.hp > 0
            && Math.hypot(h.pos.x - p.x, h.pos.y - p.y, h.pos.z - p.z) < CONFIG.policeHeli.targetRadius + 0.5) { boom = true; break; }
        }
      }
      if (boom) {
        this.explode(p.x, p.y, p.z);
        game.scene.remove(r.mesh);
        this.list.splice(i, 1);
      }
    }
  }

  // Explosion d'une roquette : dégâts de zone + particules + flash
  explode(x, y, z) {
    const game = this.game;
    const b = CONFIG.weapon.bazooka;
    game.sound.crash();
    let hitNpc = false;
    for (const n of game.npcs) {
      if (n.hp <= 0) continue;
      const np = n.group.position;
      if (Math.hypot(np.x - x, np.y + 1 - y, np.z - z) < b.explosionRadius) {
        n.takeDamage(b.damage, { x, y, z });
        if (!n.isBandit) hitNpc = true; // un contrebandier touché ne rend pas "recherché"
      }
    }
    for (const v of game.vehicles) {
      if (v === game.vehicle) continue; // pas d'auto-destruction (jetski du joueur épargné)
      if (Math.hypot(v.pos.x - x, v.pos.y + 0.9 - y, v.pos.z - z) < b.explosionRadius + (v.hitRadius || 2)) {
        damageVehicle(v, b.damage, game); // -15 PV au véhicule
      }
    }
    for (const h of this.targetHelis(game)) { // hélicos : police + contrebande (mission 5)
      if (h.state === 'active' && h.hp > 0
        && Math.hypot(h.pos.x - x, h.pos.y - y, h.pos.z - z) < b.explosionRadius + CONFIG.policeHeli.targetRadius) {
        h.takeDamage(b.damage);
        if (h === game.heli) hitNpc = true; // tirer sur l'hélico de POLICE : "recherché" (pas celui de contrebande)
      }
    }
    if (hitNpc) { // toucher un PNJ alerte les policiers -> le joueur devient recherché
      for (const n of game.npcs) if (n.isPolice) n.alerted = true;
      game.wanted = true;
      game.wantedTimer = CONFIG.combat.wantedDuration;
    }
    // --- particules d'explosion (pool de sprites) ---
    if (!this.fx) {
      const sprites = [];
      for (let i = 0; i < 30; i++) {
        const s = new THREE.Sprite(new THREE.SpriteMaterial({
          map: getSmokeTexture(), transparent: true, opacity: 0, depthWrite: false,
        }));
        s.visible = false;
        game.scene.add(s);
        sprites.push({ s, life: 0, maxLife: 1, vx: 0, vy: 0, vz: 0, size: 1, grow: 3, baseOpacity: 0.9 });
      }
      this.fx = { sprites };
    }
    for (const p of this.fx.sprites) {
      p.life = p.maxLife = 0.5 + Math.random() * 0.7;
      p.s.position.set(x, y, z);
      const a = Math.random() * Math.PI * 2;
      const e = (Math.random() - 0.3) * Math.PI;
      const sp = 4 + Math.random() * 7;
      p.vx = Math.cos(a) * Math.cos(e) * sp;
      p.vy = Math.sin(e) * sp + 3;
      p.vz = Math.sin(a) * Math.cos(e) * sp;
      p.size = 0.6 + Math.random() * 0.8;
      p.s.material.color.setHex(Math.random() < 0.5 ? 0xffaa22 : 0xdd3300);
      p.s.material.blending = THREE.AdditiveBlending;
      p.s.visible = true;
    }
    this.lightT = 0.35;
    this.pos = { x, y: y + 0.5, z };
  }

  // Particules + flash lumineux de la dernière explosion
  updateFx(delta) {
    const game = this.game;
    if (this.fx) {
      for (const p of this.fx.sprites) {
        if (p.life <= 0) continue;
        p.life -= delta;
        if (p.life <= 0) { p.s.visible = false; p.s.material.opacity = 0; continue; }
        const t = 1 - p.life / p.maxLife;
        p.s.position.x += p.vx * delta;
        p.s.position.y += p.vy * delta;
        p.s.position.z += p.vz * delta;
        p.vy -= 6 * delta; // retombe
        const size = p.size * (1 + p.grow * t);
        p.s.scale.set(size, size, 1);
        p.s.material.opacity = p.baseOpacity * (1 - t);
      }
    }
    if (this.lightT > 0) {
      this.lightT -= delta;
      if (this.pos) {
        game.fireLight.position.set(this.pos.x, this.pos.y, this.pos.z);
        game.fireLight.intensity = 8 + Math.random() * 8;
      }
    }
  }

  // R (restart) : roquettes en vol effacées
  clear() {
    for (const r of this.list) this.game.scene.remove(r.mesh);
    this.list = [];
  }
}
