import * as THREE from 'three';

import { CONFIG } from '../config.js';
import { TrafficCar } from '../vehicles/TrafficCar.js';
import { addOutline } from '../utils/Outline.js';
import { Input } from '../utils/Input.js';
import osmData from '../world/data/embiez-osm.js';

// Mission 3 "Course-poursuite au petit jour" : après la mission 2, Fernand
// apprend qu'un camion chargé de pastis file vers la jetée du port. Le joueur
// doit le poursuivre (voiturette, roquettes, tampons...) et le faire tomber en
// panne (0 PV) AVANT qu'il n'atteigne la jetée. Succès : +mission3.reward €.
// Échec : le camion atteint la jetée -> retour chez Fernand pour réessayer.
//
// - Le camion est une TrafficCar (route bitume réelle) dont l'extrémité la
//   plus proche du port sert de jetée ; il part de l'autre extrémité en sens
//   unique et est intégré à game.traffic : shootable, tamponnable, piratable
//   (E), fumée/feu automatiques.
// - Losange doré au-dessus du camion + repères mini-carte (camion + jetée).
// - "Petit jour" : timeOfDay imposé juste après le lever du soleil.

function roadLength(pts) {
  let len = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    len += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
  }
  return len;
}

// Losange doré au-dessus d'une cible (même look que les autres missions)
function goldDiamond(size, color) {
  const m = new THREE.Mesh(
    new THREE.OctahedronGeometry(size),
    new THREE.MeshBasicMaterial({ color, fog: false })
  );
  addOutline(m, 1.25, CONFIG.props.outlineColor);
  return m;
}

export class MissionPoursuite {
  constructor(game) {
    this.game = game;
    this.cfg = CONFIG.mission3;
    this.state = 'available'; // 'available' | 'active' | 'done'
    this.doneTimer = 0;
    this.truckLeaveTimer = 0;
    this.truck = null;
    this.marker = null;
    this.markT = 0;
    this.road = null;  // itinéraire far -> jetée (proche du port)
    this.jetty = null; // { x, z }
    this.routeLength = 0;
    this.el = null; // bandeau #mission (partagé)

    this.pickRoute();
    console.log('[Mission3] jetée à (' + (this.jetty ? this.jetty.x.toFixed(0) : '?') + ', '
      + (this.jetty ? this.jetty.z.toFixed(0) : '?') + ') | trajet camion '
      + this.routeLength.toFixed(0) + ' m');
  }

  canStart() {
    return this.state === 'available' && this.prev && this.prev.state === 'done';
  }

  wantsBanner() {
    return this.canStart() || this.state === 'active'
      || (this.state === 'done' && this.doneTimer > 0);
  }

  // Route = la route bitume (>= minRouteLength, pas déjà une voiture de
  // trafic) dont une extrémité est la plus proche du port : cette extrémité
  // est la jetée, le camion part de l'autre bout.
  pickRoute() {
    const sp = CONFIG.player.spawn;
    const taken = new Set((this.game.traffic || []).map((t) => t.road));
    let best = null, bestD = Infinity;
    for (const r of osmData.roads) {
      if (r.kind !== 'asphalt' || r.points.length < 10) continue;
      if (taken.has(r)) continue;
      if (roadLength(r.points) < this.cfg.minRouteLength) continue;
      for (const end of [r.points[0], r.points[r.points.length - 1]]) {
        const d = Math.hypot(end[0] - sp.x, end[1] - sp.z);
        if (d < bestD) { bestD = d; best = r; }
      }
    }
    if (!best) return;
    const d0 = Math.hypot(best.points[0][0] - sp.x, best.points[0][1] - sp.z);
    const d1 = Math.hypot(best.points[best.points.length - 1][0] - sp.x, best.points[best.points.length - 1][1] - sp.z);
    const pts = d0 < d1 ? [...best.points].reverse() : [...best.points]; // far -> proche du port
    this.road = { kind: best.kind, paint: best.paint, width: best.width, name: best.name, points: pts };
    const j = pts[pts.length - 1];
    this.jetty = { x: j[0], z: j[1] };
    this.routeLength = roadLength(pts);
  }

  start() {
    const g = this.game;
    if (!this.road) this.pickRoute();
    if (!this.road) { g.notice = 'Pas de route disponible pour la course-poursuite !'; g.noticeTimer = 5; return; }
    this.state = 'active';
    this.doneTimer = 0;
    // Le camion surgit au départ de la route, direction la jetée
    this.truck = new TrafficCar(g.scene, g.ground, g.colliders, this.road, this.cfg.truckColor, this.cfg.truckSeed);
    this.truck.s = 0;
    this.truck.dir = 1;
    this.truck.segIndex = 0;
    const a = this.road.points[0];
    this.truck.pos.x = a[0]; this.truck.pos.z = a[1];
    this.truck.group.position.set(a[0], g.ground.heightAt(a[0], a[1]), a[1]);
    g.traffic.push(this.truck); // shootable / tamponnable / piratable
    // Losange doré au-dessus du camion
    this.marker = goldDiamond(0.38, CONFIG.mission2.markerColor);
    this.marker.visible = true;
    g.scene.add(this.marker);
    // Petit jour : on saute juste après le lever du soleil
    g.timeOfDay = this.cfg.morningTime;
    g.notice = 'MISSION : un camion de pastis file vers la jetée du port ! Poursuis-le et détruis-le (balles, roquettes, tampons) avant qu\'il ne charge !';
    g.noticeTimer = 9;
    console.log('[Mission3] camion parti de (' + a[0].toFixed(0) + ', ' + a[1].toFixed(0) + ') -> jetée ('
      + this.jetty.x.toFixed(0) + ', ' + this.jetty.z.toFixed(0) + ')');
  }

  succeed() {
    const g = this.game;
    this.state = 'done';
    this.doneTimer = 8;
    this.truckLeaveTimer = this.cfg.truckLeaveTimer; // le camion cramé reste un peu
    if (this.marker) this.marker.visible = false;    // plus besoin de le pointer
    g.player.money += this.cfg.reward;
    g.notice = 'MISSION RÉUSSIE ! 🚚💥 +' + this.cfg.reward + ' € — le camion est en flammes, le pastis est saisi.';
    g.noticeTimer = 10;
    console.log('[Mission3] succès : +' + this.cfg.reward + ' €');
  }

  fail() {
    const g = this.game;
    this.state = 'available';
    this.removeTruck();
    g.notice = 'Le camion a atteint la jetée : la cargaison est partie sur l\'eau… Retourne voir Fernand.';
    g.noticeTimer = 8;
  }

  removeTruck() {
    const g = this.game;
    if (this.truck) {
      g.scene.remove(this.truck.group);
      const i = g.traffic.indexOf(this.truck);
      if (i >= 0) g.traffic.splice(i, 1);
      this.truck = null;
    }
    if (this.marker) { g.scene.remove(this.marker); this.marker = null; }
  }

  // R (restart) : camion retiré, mission réarmée
  reset() {
    this.removeTruck();
    this.state = 'available';
    this.doneTimer = 0;
    this.truckLeaveTimer = 0;
  }

  // Forcé par le cheat "caisses" (test rapide de la mission 3)
  forceDone() {
    this.removeTruck();
    this.state = 'done';
    this.doneTimer = 0;
  }

  update(delta) {
    const g = this.game;
    const cfg = this.cfg;
    this.markT += delta;
    if (this.state === 'active') {
      if (!this.truck) { this.fail(); return; } // sécurité (ne doit pas arriver)
      const t = this.truck;
      // Le losange suit le camion (il fonce)
      this.marker.position.set(
        t.pos.x,
        t.pos.y + cfg.markerHeight + Math.sin(this.markT * 3) * 0.12,
        t.pos.z
      );
      this.marker.rotation.y += delta * 2;
      // Succès : le camion tombe en panne (0 PV, fumée puis flammes)
      if (t.hp <= 0 || t.dead) {
        this.succeed();
      } else if (Math.hypot(t.pos.x - this.jetty.x, t.pos.z - this.jetty.z) < cfg.jettyRadius) {
        this.fail(); // il a atteint la jetée : cargaison embarquée
      }
    } else if (this.state === 'done') {
      this.doneTimer -= delta;
      if (this.truck) {
        this.truckLeaveTimer -= delta;
        if (this.truckLeaveTimer <= 0) this.removeTruck(); // le camion cramé disparaît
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
    if (this.prev && this.prev.doneTimer > 0) return; // bandeau de succès de la mission 2 prioritaire
    const el = this.ui();
    if (!el) return;
    if (this.canStart()) {
      el.classList.add('on');
      if (this.follow) this.follow.style.display = 'none';
      if (this.obj) this.obj.textContent = '🚚 MISSION 3 — Parle à Fernand au bar du port (' + Input.keyLabel('KeyE') + ')';
    } else if (this.state === 'active') {
      el.classList.add('on');
      if (this.obj) this.obj.textContent = '🚚 Détruis le camion avant la jetée !';
      if (this.follow) this.follow.style.display = 'block';
      if (this.dist && this.truck) {
        const t = this.truck;
        const remaining = Math.hypot(t.pos.x - this.jetty.x, t.pos.z - this.jetty.z);
        const dPlayer = Math.hypot(t.pos.x - this.game.player.group.position.x, t.pos.z - this.game.player.group.position.z);
        this.dist.textContent = '🚚 ' + Math.round(remaining) + ' m avant la jetée | tu es à ' + Math.round(dPlayer) + ' m';
      }
      if (this.fill && this.truck && this.routeLength > 0) {
        const progress = Math.max(0, Math.min(1, 1 - this.truck.s / this.routeLength));
        this.fill.style.width = (progress * 100).toFixed(0) + '%'; // ce qui reste avant la jetée
        this.fill.style.background = '#e8a020';
      }
      if (this.warn && this.truck) {
        const remaining = Math.hypot(this.truck.pos.x - this.jetty.x, this.truck.pos.z - this.jetty.z);
        this.warn.textContent = remaining < this.cfg.warnRemaining ? '⚠ Il est presque à la jetée !' : '';
      }
    } else if (this.state === 'done') {
      if (this.doneTimer > 0) {
        el.classList.add('on');
        if (this.obj) this.obj.textContent = '✅ Mission 3 réussie ! +' + this.cfg.reward + ' €';
        if (this.follow) this.follow.style.display = 'none';
      } else if (this.next && this.next.wantsBanner()) {
        this.next.updateUi(); // la mission suivante prend le bandeau (chaîne)
      } else {
        el.classList.remove('on');
      }
    }
  }
}
