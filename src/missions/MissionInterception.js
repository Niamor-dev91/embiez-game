import * as THREE from 'three';

import { CONFIG } from '../config.js';
import { Boat } from '../vehicles/Boat.js';
import { damageVehicle, updateVehicleFx } from '../vehicles/VehicleHealth.js';
import { resolveCircleVsCircle } from '../utils/Collisions.js';
import { addOutline } from '../utils/Outline.js';
import { createHumanoid, setWalkAnimation, addGun } from '../utils/Humanoid.js';
import { Input } from '../utils/Input.js';

// Mission 4 "Interception en mer" : après la mission 3, Fernand apprend qu'un
// bateau de contrebande charge au large de la côte sud avant de livrer sa
// cargaison en haute mer. Le joueur doit prendre un bateau (le jetski est le
// plus rapide, et le seul en vue FPS d'où l'on peut tirer), l'intercepter et le
// COULER (éperonnage en fonçant, balles/roquettes en drive-by) avant qu'il
// n'ait fini de longer la côte et ne s'échappe au large. Succès : +reward €.
// Échec : le bateau s'échappe -> retour chez Fernand pour réessayer.
//
// - Le bateau de contrebande est un Boat piloté PAR LA MISSION (pas dans
//   g.boats : il n'obéit pas au clavier). Il est ajouté aux cibles "vehicles"
//   de Game (balles/roquettes) et updateVehicleFx est appelé ici (fumée, feu,
//   naufrage automatiques à 0 PV). noBoard : on ne peut pas l'embarquer.
// - Un contrebandier ARMÉ est posté à la poupe (humanoïde enfant du groupe du
//   bateau : il suit la coque sans physique) : il pivote vers le joueur et
//   tire dès qu'il est à portée (le véhicule du joueur encaisse les balles,
//   le personnage est protégé à bord). Non ciblable individuellement : il
//   coule avec le bateau.
// - Phase "attente" : il flotte à anchorOffshore au large de la côte sud et
//   appareille quand le joueur approche à moins de waitRadius (ou après
//   graceTime, pour ne jamais bloquer un joueur lent).
// - Phase "fuite" : il suit une route côtière (polyligne recalée sur le trait
//   de côte réel via heightAt), puis met le cap au large ; échec au dernier
//   point. L'éperonnage (bateau du joueur contre lui) lui inflige ramDamage
//   PV et -1 PV au bateau du joueur (cooldown CONFIG.vehicle.collisionHitCooldown).
// - "Plein midi" : timeOfDay imposé au départ (mer bien visible).

// Losange doré au-dessus d'une cible (même look que les autres missions)
function goldDiamond(size, color) {
  const m = new THREE.Mesh(
    new THREE.OctahedronGeometry(size),
    new THREE.MeshBasicMaterial({ color, fog: false })
  );
  addOutline(m, 1.25, CONFIG.props.outlineColor);
  return m;
}

export class MissionInterception {
  constructor(game) {
    this.game = game;
    this.cfg = CONFIG.mission4;
    this.state = 'available'; // 'available' | 'active' | 'done'
    this.prev = null;
    this.next = null;
    this.doneTimer = 0;   // affichage du bandeau de succès
    this.wreckTimer = 0;  // l'épave coule puis disparaît
    this.departed = false; // phase attente (false) / fuite (true)
    this.waitTimer = 0;   // départ forcé après graceTime
    this.boat = null;
    this.marker = null;
    this.markT = 0;
    this.anchor = null;   // { x, z } point d'attente au large
    this.path = null;     // route côtière -> cap au large
    this.pathLen = 0;
    this.pathIndex = 0;
    this.traveled = 0;    // distance parcourue depuis le départ (m)
    this.gunner = null;   // contrebandier armé à la poupe (humanoïde enfant du bateau)
    this.gunTracer = null;  // trace de tir du contrebandier (ligne, scène)
    this.gunTimer = 0;    // cadence de tir du contrebandier
    this.tracerTimer = 0; // durée d'affichage de la trace
    this.gunnerShots = 0; // nb de tirs tirés (test e2e)
    this.el = null;       // bandeau #mission (partagé)

    this.buildRoute();
    console.log('[Mission4] ancre à (' + (this.anchor ? this.anchor.x.toFixed(0) : '?') + ', '
      + (this.anchor ? this.anchor.z.toFixed(0) : '?') + ') | route côtière '
      + this.pathLen.toFixed(0) + ' m');
  }

  canStart() {
    return this.state === 'available' && this.prev && this.prev.state === 'done';
  }

  wantsBanner() {
    return this.canStart() || this.state === 'active'
      || (this.state === 'done' && this.doneTimer > 0);
  }

  // Trait de côte réel pour un cap donné (depuis le centre 0,0) : dernier point
  // d'eau (heightAt < -1) avant la terre, en scannant depuis le large.
  coastRadius(yaw) {
    const H = (x, z) => this.game.ground.heightAt(x, z);
    const dx = Math.sin(yaw), dz = Math.cos(yaw);
    for (let r = 950; r > 100; r -= 4) {
      if (H(dx * r, dz * r) >= -1) return r + 4; // terre touchée : côte juste avant
    }
    return -1;
  }

  // Route = arc de côte (sud -> est) à offshorePath du trait de côte, puis cap
  // au large ; l'ancre flotte à anchorOffshore au large du point de départ.
  buildRoute() {
    const g = this.game, cfg = this.cfg;
    const H = (x, z) => g.ground.heightAt(x, z);
    for (let yaw = 0; yaw <= Math.PI / 2 + 1e-6; yaw += Math.PI / 24) {
      // points de l'arc tous les ringStep, recalés sur le trait de côte réel
      const ring = [];
      for (let k = 0; k * cfg.ringStep <= cfg.arc + 1e-6; k++) {
        const y2 = yaw + k * cfg.ringStep;
        const cR = this.coastRadius(y2);
        if (cR < 0 || cR + cfg.offshorePath > 940) break; // hors grille : stop
        ring.push({ x: Math.sin(y2) * (cR + cfg.offshorePath), z: Math.cos(y2) * (cR + cfg.offshorePath) });
      }
      if (ring.length < 4) continue; // il faut au moins ~60° de côte praticable
      // ancre au large du point de départ
      const a = ring[0], ar = Math.hypot(a.x, a.z) || 1;
      const ax = a.x * (1 + cfg.anchorOffshore / ar), az = a.z * (1 + cfg.anchorOffshore / ar);
      if (H(ax, az) >= -1) continue; // l'ancre doit être en eau libre
      // cap final au large (dernier point + escapeLeg en radial) si c'est de l'eau
      const last = ring[ring.length - 1], lr = Math.hypot(last.x, last.z) || 1;
      const pts = [...ring];
      const esc = { x: last.x * (1 + cfg.escapeLeg / lr), z: last.z * (1 + cfg.escapeLeg / lr) };
      if (H(esc.x, esc.z) < -1) pts.push(esc);
      // sous-échantillonnage tous les ~25 m, corrigé vers le large si terre
      const dense = [];
      for (let i = 0; i < pts.length - 1; i++) {
        const p = pts[i], q = pts[i + 1];
        const d = Math.hypot(q.x - p.x, q.z - p.z);
        const n = Math.max(1, Math.round(d / 25));
        for (let j = 0; j < n; j++) {
          let x = p.x + (q.x - p.x) * j / n, z = p.z + (q.z - p.z) * j / n;
          const r = Math.hypot(x, z) || 1;
          for (let t = 0; t < 8 && H(x, z) >= -0.8; t++) { x += (x / r) * 10; z += (z / r) * 10; }
          dense.push({ x, z });
        }
      }
      dense.push(pts[pts.length - 1]);
      this.anchor = { x: ax, z: az };
      this.path = dense;
      this.pathLen = 0;
      for (let i = 0; i < dense.length - 1; i++) {
        this.pathLen += Math.hypot(dense[i + 1].x - dense[i].x, dense[i + 1].z - dense[i].z);
      }
      return;
    }
    this.path = null;
  }

  start() {
    const g = this.game, cfg = this.cfg;
    if (!this.path) this.buildRoute();
    if (!this.path) { g.notice = 'Pas de côte praticable pour l\'interception !'; g.noticeTimer = 5; return; }
    this.state = 'active';
    this.doneTimer = 0;
    this.departed = false;
    this.waitTimer = cfg.graceTime;
    this.pathIndex = 0;
    this.traveled = 0;
    // Le bateau de contrebande attend au large (piloté par la mission)
    this.boat = new Boat(g.scene, g.ground, {
      x: this.anchor.x, z: this.anchor.z, yaw: 0, type: cfg.boatType, lisere: cfg.boatLisere,
    });
    this.boat.noBoard = true; // cible de mission : pas d'embarquement
    this.boat.hp = cfg.boatHp; // plus de PV qu'un véhicule normal (24 : il encaisse)
    const t = this.path[0];
    this.boat.group.rotation.y = Math.atan2(t.x - this.anchor.x, t.z - this.anchor.z);
    this.spawnGunner();
    this.marker = goldDiamond(0.38, cfg.markerColor);
    this.marker.visible = true;
    g.scene.add(this.marker);
    // Plein midi : mer bien visible
    g.timeOfDay = cfg.dayTime;
    g.notice = 'MISSION : un bateau de contrebande charge au large de la côte sud ! '
      + 'Prends un bateau rapide (le jetski) et coule-le avant qu\'il ne s\'échappe au large. 🌊';
    g.noticeTimer = 9;
    console.log('[Mission4] bateau de contrebande en attente à ('
      + this.anchor.x.toFixed(0) + ', ' + this.anchor.z.toFixed(0) + ')');
  }

  // Le bateau fuit le long de la route côtière (cap au large au dernier point)
  sail(delta) {
    const b = this.boat, g = this.game;
    if (this.pathIndex >= this.path.length) return; // échappé (géré dans update)
    const t = this.path[this.pathIndex];
    const dx = t.x - b.pos.x, dz = t.z - b.pos.z;
    const d = Math.hypot(dx, dz);
    if (d < 12) { this.pathIndex++; return; } // waypoint atteint
    const yaw = Math.atan2(dx, dz);
    b.group.rotation.y = yaw; // face à sa route
    const nx = b.pos.x + Math.sin(yaw) * this.cfg.speed * delta;
    const nz = b.pos.z + Math.cos(yaw) * this.cfg.speed * delta;
    if (g.ground.heightAt(nx, nz) < -0.4) { // la côte bloque sinon
      b.pos.x = nx; b.pos.z = nz;
      this.traveled += this.cfg.speed * delta;
    }
    b.pos.y = b.floatY;
  }

  // Éperonnage : le bateau piloté par le joueur frappe le contrebande. Les
  // dégâts ne comptent que sur un VRAI impact (vitesse du chasseur > ramMinSpeed) :
  // rester collé à le gratter ne vide plus ses PV.
  ramCheck() {
    const g = this.game, b = this.boat, v = g.vehicle;
    if (!v || v === b || v.floatY === undefined) return; // il faut piloter un bateau
    const vr = v.radius || 3;
    if (Math.hypot(v.pos.x - b.pos.x, v.pos.z - b.pos.z) < vr + b.radius) {
      if (b.hitCooldown <= 0 && v.hitCooldown <= 0 && Math.abs(v.speed) > this.cfg.ramMinSpeed) {
        damageVehicle(b, this.cfg.ramDamage, g); // éperon : -ramDamage PV au contrebande
        damageVehicle(v, 1, g);                  // le bateau du joueur encaisse aussi
        b.hitCooldown = v.hitCooldown = CONFIG.vehicle.collisionHitCooldown;
      }
      resolveCircleVsCircle(v.pos, vr, b.pos, b.radius); // repousse les deux coques
      resolveCircleVsCircle(b.pos, b.radius, v.pos, vr);
    }
  }

  // Contrebandier armé posté à la poupe, entre les 2 sièges (enfant du groupe
  // du bateau : il suit la coque sans physique). Il pivote vers le joueur dans
  // updateGunner. Le pont teck est à y ≈ 0,95 au niveau de la poupe (yDeck).
  spawnGunner() {
    const g = this.game, cfg = this.cfg;
    const hum = createHumanoid(cfg.gunnerColors);
    setWalkAnimation(hum, 0, 0); // debout, immobile
    addGun(hum, CONFIG.combat.gunColor);
    hum.group.position.set(0, 0.98, -2.3); // pont de la poupe, entre les sièges
    this.boat.group.add(hum.group);
    this.gunner = hum;
    this.gunTimer = 2; // petite latence avant la première rafale
  }

  // Le contrebandier vise le joueur et tire s'il est à portée. À bord d'un
  // véhicule, c'est le véhicule qui encaisse (comme pour la police).
  updateGunner(delta) {
    const g = this.game, cfg = this.cfg, gr = this.gunner;
    if (!gr || !g.player.alive) return;
    const bp = this.boat.pos;
    const pp = g.player.group.position;
    const d = Math.hypot(pp.x - bp.x, pp.z - bp.z);
    // pivot vers le joueur, dans le repère local du bateau
    gr.group.rotation.y = Math.atan2(pp.x - bp.x, pp.z - bp.z) - this.boat.group.rotation.y;
    this.gunTimer -= delta;
    if (this.gunTimer > 0 || d >= cfg.gunnerRange) return;
    this.gunTimer = cfg.gunnerFireInterval;
    this.gunnerShots++;
    if (g.sound) g.sound.shoot(0.6, d);
    if (Math.random() < cfg.gunnerHitChance) {
      const veh = g.player.vehicle;
      if (veh) damageVehicle(veh, cfg.gunnerDamage);
      else g.player.takeDamage(cfg.gunnerDamage);
      this.showGunnerTracer(pp.x, pp.y + 1.0, pp.z);
    } else {
      // la balle tombe dans l'eau à côté
      const ox = pp.x + (Math.random() - 0.5) * 8;
      const oz = pp.z + (Math.random() - 0.5) * 8;
      this.showGunnerTracer(ox, 0.2, oz);
    }
  }

  // Trace jaune du fusil du contrebandier (comme l'hélicoptère de police)
  showGunnerTracer(x, y, z) {
    if (!this.gunTracer) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0], 3));
      this.gunTracer = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xffe08a }));
      this.gunTracer.visible = false;
      this.gunTracer.frustumCulled = false;
      this.game.scene.add(this.gunTracer);
    }
    const from = this.gunner.group.getWorldPosition(new THREE.Vector3());
    const p = this.gunTracer.geometry.attributes.position;
    p.setXYZ(0, from.x, from.y + 1.2, from.z);
    p.setXYZ(1, x, y, z);
    p.needsUpdate = true;
    this.gunTracer.visible = true;
    this.tracerTimer = 0.09;
  }

  succeed() {
    const g = this.game;
    this.state = 'done';
    this.doneTimer = 8;
    this.wreckTimer = this.cfg.wreckTimer; // l'épave coule puis disparaît
    if (this.marker) this.marker.visible = false; // plus besoin de la pointer
    g.player.money += this.cfg.reward;
    g.notice = 'MISSION RÉUSSIE ! 🌊🚤 +' + this.cfg.reward + ' € — le bateau a sombré, la cargaison est perdue.';
    g.noticeTimer = 10;
    console.log('[Mission4] succès : +' + this.cfg.reward + ' €');
  }

  fail() {
    const g = this.game;
    this.state = 'available';
    this.removeBoat();
    g.notice = 'Le bateau s\'est échappé au large : la cargaison est livrée… Retourne voir Fernand.';
    g.noticeTimer = 8;
  }

  removeBoat() {
    const g = this.game;
    if (this.boat) { g.scene.remove(this.boat.group); this.boat = null; } // le contrebandier coule avec le bateau
    this.gunner = null;
    if (this.gunTracer) { g.scene.remove(this.gunTracer); this.gunTracer = null; }
    if (this.marker) { g.scene.remove(this.marker); this.marker = null; }
  }

  // R (restart) : bateau retiré, mission réarmée
  reset() {
    this.removeBoat();
    this.state = 'available';
    this.doneTimer = 0;
    this.wreckTimer = 0;
    this.departed = false;
    this.pathIndex = 0;
    this.traveled = 0;
  }

  // Forcé par le cheat "poursuite" (test rapide de la mission 4)
  forceDone() {
    this.removeBoat();
    this.state = 'done';
    this.doneTimer = 0;
  }

  // Distance du joueur (ou de son bateau piloté) au bateau de contrebande
  playerDist() {
    const g = this.game, b = this.boat;
    const pp = g.player.group.position;
    let d = Math.hypot(pp.x - b.pos.x, pp.z - b.pos.z);
    if (g.vehicle && g.vehicle.floatY !== undefined) {
      d = Math.min(d, Math.hypot(g.vehicle.pos.x - b.pos.x, g.vehicle.pos.z - b.pos.z));
    }
    return d;
  }

  update(delta) {
    const g = this.game, cfg = this.cfg;
    this.markT += delta;
    // La trace de tir du contrebandier s'efface très vite
    if (this.tracerTimer > 0) {
      this.tracerTimer -= delta;
      if (this.tracerTimer <= 0 && this.gunTracer) this.gunTracer.visible = false;
    }
    if (this.state === 'active') {
      if (!this.boat) { this.fail(); return; } // sécurité (ne doit pas arriver)
      const b = this.boat;
      if (!b.dead) {
        this.updateGunner(delta); // le contrebandier riposte tant que le bateau flotte
        if (!this.departed) {
          // En attente : il "charge" au large ; appareille si le joueur approche
          this.waitTimer -= delta;
          if (this.playerDist() < cfg.waitRadius || this.waitTimer <= 0) {
            this.departed = true;
            g.notice = 'Le bateau de contrebande appareille ! Rattrape-le et coule-le ! 🚤';
            g.noticeTimer = 5;
          }
        } else {
          this.sail(delta);
          if (this.pathIndex >= this.path.length) { this.fail(); return; } // échappé
          this.ramCheck();
        }
      }
      // Le losange suit le bateau
      this.marker.position.set(
        b.pos.x,
        b.pos.y + cfg.markerHeight + Math.sin(this.markT * 3) * 0.12,
        b.pos.z
      );
      this.marker.rotation.y += delta * 2;
      updateVehicleFx(b, delta, g.fireLight); // fumée/feu/naufrage (bateau hors g.boats)
      // Succès : le bateau coule (0 PV : feu + naufrage lent)
      if (b.hp <= 0 || b.dead) this.succeed();
    } else if (this.state === 'done') {
      this.doneTimer -= delta;
      if (this.boat) {
        this.wreckTimer -= delta;
        updateVehicleFx(this.boat, delta, g.fireLight); // il continue de couler
        if (this.wreckTimer <= 0) this.removeBoat(); // l'épave disparaît
      }
    }
    this.updateUi();
  }

  // --- Bandeau partagé (#mission, cf. index.html) ---

  ui() {
    if (!this.el) {
      this.el = document.getElementById('mission');
      this.obj = document.getElementById('mission-obj');
      this.follow = document.getElementById('mission-follow');
      this.dist = document.getElementById('mission-dist');
      this.fill = document.getElementById('mission-fill');
      this.warn = document.getElementById('mission-warn');
    }
    return this.el;
  }

  updateUi() {
    if (this.prev && this.prev.doneTimer > 0) return; // bandeau de succès de la mission 3 prioritaire
    const el = this.ui();
    if (!el) return;
    if (this.canStart()) {
      el.classList.add('on');
      if (this.follow) this.follow.style.display = 'none';
      if (this.obj) this.obj.textContent = '🚤 MISSION 4 — Parle à Fernand au bar du port (' + Input.keyLabel('KeyE') + ')';
    } else if (this.state === 'active') {
      el.classList.add('on');
      if (this.follow) this.follow.style.display = 'block';
      const b = this.boat;
      if (!this.departed) {
        if (this.obj) this.obj.textContent = '🚤 Un bateau de contrebande charge au large de la côte sud — approche !';
        if (this.dist && b) this.dist.textContent = '🎯 bateau à ' + Math.round(this.playerDist()) + ' m (il appareille si tu approches)';
        if (this.fill) this.fill.style.width = '100%';
        if (this.warn) this.warn.textContent = '';
      } else {
        if (this.obj) this.obj.textContent = '🚤 Coule le bateau de contrebande avant le large !';
        const remaining = Math.max(0, this.pathLen - this.traveled);
        if (this.dist && b) {
          const g = this.game;
          const dp = (g.vehicle && g.vehicle.floatY !== undefined)
            ? Math.hypot(g.vehicle.pos.x - b.pos.x, g.vehicle.pos.z - b.pos.z)
            : Math.hypot(g.player.group.position.x - b.pos.x, g.player.group.position.z - b.pos.z);
          this.dist.textContent = '🚤 ' + Math.round(remaining) + ' m avant le large | tu es à ' + Math.round(dp) + ' m';
        }
        if (this.fill && this.pathLen > 0) {
          const progress = Math.max(0, Math.min(1, 1 - this.traveled / this.pathLen));
          this.fill.style.width = (progress * 100).toFixed(0) + '%'; // ce qui reste avant le large
          this.fill.style.background = '#e8a020';
        }
        if (this.warn) {
          this.warn.textContent = remaining < this.cfg.escapeWarn ? '⚠ Il est presque au large !' : '';
        }
      }
    } else if (this.state === 'done') {
      if (this.doneTimer > 0) {
        el.classList.add('on');
        if (this.obj) this.obj.textContent = '✅ Mission 4 réussie ! +' + this.cfg.reward + ' €';
        if (this.follow) this.follow.style.display = 'none';
      } else if (this.next && this.next.wantsBanner()) {
        this.next.updateUi(); // la mission suivante prend le bandeau (chaîne)
      } else {
        el.classList.remove('on');
      }
    }
  }
}
