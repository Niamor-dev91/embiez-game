import * as THREE from 'three';

import { CONFIG } from '../config.js';
import { Npc, pickClientRoad } from '../npc/Npc.js';

// Mission "Livraison de pastis" : déclenchée en prenant la voiturette.
// Amener la voiture à moins de mission.deliverDistance du PNJ client (de
// l'autre côté de l'île) en moins de mission.duration secondes. Le client est
// matérialisé par un cylindre doré translucide. Succès : +mission.reward €.

export class MissionLivraison {
  constructor(game) {
    this.game = game;
    this.state = { active: false, timeLeft: 0, done: false };
    this.client = null; // PNJ client (attend immobile)
    // Cylindre lumineux translucide autour du client (visible pendant la mission)
    const mi = CONFIG.mission;
    this.marker = new THREE.Mesh(
      new THREE.CylinderGeometry(mi.markerRadius, mi.markerRadius, mi.markerHeight, 24, 1, true),
      new THREE.MeshBasicMaterial({
        color: mi.markerColor, transparent: true, opacity: mi.markerOpacity,
        side: THREE.DoubleSide, depthWrite: false, fog: false, // visible de loin
      })
    );
    this.marker.visible = false;
    game.scene.add(this.marker);
    this.spawnClient();
  }

  // (Re)crée le PNJ client de la mission, sur la route la plus loin du spawn
  spawnClient() {
    const game = this.game;
    if (this.client) game.scene.remove(this.client.group);
    const s = CONFIG.player.spawn;
    this.client = new Npc(game.scene, game.ground, game.colliders, pickClientRoad(s.x, s.z, game.ground), 779, false);
    this.client.state = 'wait'; // il attend sa livraison : immobile
    // Un NOUVEAU PNJ client est défini : la mission peut se relancer
    // (re-entrer dans la voiture la redéclenche vers ce nouveau client)
    this.state.done = false;
  }

  start() {
    this.state.active = true;
    this.state.done = true; // la mission ne se relance pas à la prochaine entrée
    this.state.timeLeft = CONFIG.mission.duration;
    this.marker.visible = true;
    const game = this.game;
    game.notice = 'MISSION : livre le pastis au cylindre doré, de l\'autre côté de l\'île !';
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
      game.ground.heightAt(c.x, c.z) + CONFIG.mission.markerHeight / 2,
      c.z
    );
    const d = Math.hypot(game.car.pos.x - c.x, game.car.pos.z - c.z);
    if (d < CONFIG.mission.deliverDistance) {
      this.state.active = false;
      this.marker.visible = false;
      game.player.money += CONFIG.mission.reward; // la mission rapporte 100 €
      game.notice = 'Livraison réussie ! 🍾 +' + CONFIG.mission.reward + ' €';
      game.noticeTimer = 6;
    } else if (this.state.timeLeft <= 0) {
      this.state.active = false;
      this.marker.visible = false;
      game.notice = 'Mission échouée : temps écoulé !';
      game.noticeTimer = 6;
    }
  }

  // R (restart) : nouveau client, mission réarmée, cylindre caché
  reset() {
    this.spawnClient();
    this.state = { active: false, timeLeft: 0, done: false };
    this.marker.visible = false;
  }

  // Indique la direction du client (la "dame") depuis le spawn — 8 secteurs
  clientDirectionHint() {
    const c = this.client.group.position;
    const sp = CONFIG.player.spawn;
    let a = Math.atan2(c.z - sp.z, c.x - sp.x); // 0 = est, croissant vers le sud
    if (a < 0) a += Math.PI * 2;
    const dirs = ['est', 'sud-est', 'sud', 'sud-ouest', 'ouest', 'nord-ouest', 'nord', 'nord-est'];
    return dirs[Math.round(a / (Math.PI / 4)) % 8];
  }
}
