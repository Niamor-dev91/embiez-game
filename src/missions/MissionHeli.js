import * as THREE from 'three';

import { CONFIG } from '../config.js';
import { Npc, findSmallIsland } from '../npc/Npc.js';

// Mission hélicoptère : livraison de pastis sur une petite île. Déclenchée en
// prenant l'hélicoptère civil : amener l'hélico à moins de missionHeli.
// deliverDistance (3D) du client en moins de missionHeli.duration secondes.
// Client matérialisé par un cylindre turquoise. Succès : +missionHeli.reward $.

export class MissionHeli {
  constructor(game) {
    this.game = game;
    this.state = { active: false, timeLeft: 0, done: false };
    this.client = null; // PNJ client sur sa petite île
    // Cylindre turquoise translucide autour du client (visible pendant la mission)
    const mh = CONFIG.missionHeli;
    this.marker = new THREE.Mesh(
      new THREE.CylinderGeometry(mh.markerRadius, mh.markerRadius, mh.markerHeight, 24, 1, true),
      new THREE.MeshBasicMaterial({
        color: mh.markerColor, transparent: true, opacity: mh.markerOpacity,
        side: THREE.DoubleSide, depthWrite: false, fog: false,
      })
    );
    this.marker.visible = false;
    game.scene.add(this.marker);
    this.spawnClient();
  }

  // (Re)crée le PNJ client sur une petite île à 400-1000 m de l'hélicoptère
  spawnClient() {
    const game = this.game;
    if (this.client) game.scene.remove(this.client.group);
    const h = game.heliVehicle.pos;
    const m = CONFIG.missionHeli;
    const spot = findSmallIsland(game.ground, h.x, h.z, m.islandMinDistance, m.islandMaxDistance, m.islandMaxSize)
      || { x: h.x + m.islandMinDistance, z: h.z };
    this.client = new Npc(game.scene, game.ground, game.colliders, null, 780, false);
    this.client.group.position.set(spot.x, game.ground.heightAt(spot.x, spot.z), spot.z);
    this.client.state = 'wait'; // il attend sa livraison : immobile
    if (game.buildings && game.buildings.removeRockNear) game.buildings.removeRockNear(spot.x, spot.z, m.clearRadius); // enlève le rocher sur la zone du client
    this.state.done = false;
    console.log('[MissionHeli] client sur petite île à (' + spot.x.toFixed(0) + ', ' + spot.z.toFixed(0) + ') | '
      + Math.hypot(spot.x - h.x, spot.z - h.z).toFixed(0) + ' m de l\'hélico');
  }

  start() {
    this.state.active = true;
    this.state.done = true; // une seule fois par PNJ client
    this.state.timeLeft = CONFIG.missionHeli.duration;
    this.marker.visible = true;
    const game = this.game;
    game.notice = 'MISSION : livre le pastis en hélico au cylindre turquoise sur la petite île ! 1 min !';
    game.noticeTimer = 5;
  }

  update(delta) {
    if (!this.state.active) return;
    this.state.timeLeft -= delta;
    const game = this.game;
    const c = this.client.group.position;
    // Le cylindre lumineux suit le client
    this.marker.position.set(
      c.x,
      game.ground.heightAt(c.x, c.z) + CONFIG.missionHeli.markerHeight / 2,
      c.z
    );
    const p = game.heliVehicle.pos;
    const d = Math.hypot(p.x - c.x, p.y - (c.y + 1), p.z - c.z); // distance 3D hélico <-> client
    if (d < CONFIG.missionHeli.deliverDistance) {
      this.state.active = false;
      this.marker.visible = false;
      game.player.money += CONFIG.missionHeli.reward; // +10 000 $
      game.notice = 'Livraison réussie ! 🍾 +' + CONFIG.missionHeli.reward + ' $';
      game.noticeTimer = 6;
    } else if (this.state.timeLeft <= 0) {
      this.state.active = false;
      this.marker.visible = false;
      game.notice = 'Mission échouée : temps écoulé !';
      game.noticeTimer = 6;
    }
  }

  // R (restart) : nouveau client île, mission réarmée, cylindre caché
  reset() {
    this.spawnClient();
    this.state = { active: false, timeLeft: 0, done: false };
    this.marker.visible = false;
  }
}
