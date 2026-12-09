import * as THREE from 'three';

import { CONFIG } from '../config.js';
import { Npc } from '../npc/Npc.js';
import { PoliceHelicopter } from '../vehicles/PoliceHelicopter.js';
import { addOutline } from '../utils/Outline.js';
import { addGun } from '../utils/Humanoid.js';
import { Input } from '../utils/Input.js';

// Mission 5 « Le Maquis de la Tour » (ÉPILOGUE, après la mission 4) : Fernand
// révèle le dernier nom du réseau — Marius le Maquis, le patron de la
// contrebande, retranché avec ses gardes à la Tour de la Marine, au sommet de
// l'île. Le joueur monte l'assaut au crépuscule : gardes et boss patrouillent
// autour de la tour (IA poursuite + tir dès qu'on approche), et quand le joueur
// s'approche de la tour, un HÉLICOPTÈRE DE CONTREBANDE (livrée rouge/noir,
// même IA que l'hélico de police) décolle et l'attaque ; tant que Marius tient,
// un nouvel hélico repart après le délai de redéploiement. Succès (le boss
// tombe) : +reward €, épilogue — le réseau est démantelé.
//
// - Le boss et les gardes sont des Npc isPolice (IA combat) + isBandit (pas de
//   "recherché" quand on leur tire dessus), intégrés à g.npcs (tir, séparations,
//   collisions) comme les gardes de la mission 2.
// - L'hélico de contrebande est une PoliceHelicopter avec livrée personnalisée,
//   pilotée PAR LA MISSION (pas g.heli) : il n'attaque qu'une fois déclenché
//   (joueur à heliTriggerDist de la tour). Le joueur peut l'abattre au revolver
//   (cible "heli" du tir) et à la roquette (Rockets.js le vise aussi).
// - Losange ROUGE au-dessus du boss pour l'identifier au loin.

function bossDiamond(size, color) {
  const m = new THREE.Mesh(
    new THREE.OctahedronGeometry(size),
    new THREE.MeshBasicMaterial({ color, fog: false })
  );
  addOutline(m, 1.25, CONFIG.props.outlineColor);
  return m;
}

export class MissionFinale {
  constructor(game) {
    this.game = game;
    this.cfg = CONFIG.mission5;
    this.state = 'available'; // 'available' | 'active' | 'done'
    this.prev = null;
    this.next = null;
    this.doneTimer = 0;   // affichage du bandeau de succès (épilogue)
    this.leaveTimer = 0;  // le boss/gardes au sol restent visibles puis disparaissent
    this.boss = null;     // Marius le Maquis
    this.guards = [];     // gardes du Maquis
    this.heli = null;     // hélicoptère de contrebande (décolle à l'approche)
    this.heliOut = false; // l'hélico a été déclenché
    this.marker = null;   // losange rouge au-dessus du boss
    this.markT = 0;
    this.el = null;       // bandeau #mission (partagé)
    console.log('[Mission5] épilogue prêt : boss + gardes à la Tour de la Marine ('
      + CONFIG.tower.x.toFixed(0) + ', ' + CONFIG.tower.z.toFixed(0) + ')');
  }

  canStart() {
    return this.state === 'available' && this.prev && this.prev.state === 'done';
  }

  wantsBanner() {
    return this.canStart() || this.state === 'active'
      || (this.state === 'done' && this.doneTimer > 0);
  }

  // Ronde circulaire autour de la tour : les points sont sur le sommet (le
  // rayon est hors des colliders octogonaux de la tour), recalés sur heightAt
  // par le Npc lui-même (il suit le terrain).
  ringRoad(radius, offset) {
    const pts = [];
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2 + offset;
      pts.push([CONFIG.tower.x + Math.cos(a) * radius, CONFIG.tower.z + Math.sin(a) * radius]);
    }
    return { kind: 'pedestrian', paint: false, points: pts };
  }

  start() {
    const g = this.game, cfg = this.cfg;
    this.state = 'active';
    this.doneTimer = 0;
    this.leaveTimer = 0;
    this.heliOut = false;
    // Crépuscule : finale dramatique
    g.timeOfDay = cfg.duskTime;
    // Boss : ronde au pied de la tour, côté porte (sud-ouest)
    const bossRoad = this.ringRoad(cfg.bossPatrolRadius, -Math.PI * 0.25);
    this.boss = new Npc(g.scene, g.ground, g.colliders, bossRoad, cfg.bossSeed, false, cfg.bossColors);
    addGun(this.boss.humanoid, CONFIG.combat.gunColor);
    this.boss.isPolice = true;  // IA poursuite + tir
    this.boss.isBandit = true;  // tirer sur lui ne rend pas "recherché"
    this.boss.hp = cfg.bossHp;
    this.boss.sound = g.sound;
    g.npcs.push(this.boss);
    // Gardes : rondes plus larges autour de la tour
    for (let i = 0; i < cfg.guardCount; i++) {
      const road = this.ringRoad(cfg.guardPatrolRadius * (1 + i * 0.35), i * 0.9);
      const guard = new Npc(g.scene, g.ground, g.colliders, road, cfg.guardSeed + i, false, cfg.guardColors);
      addGun(guard.humanoid, CONFIG.combat.gunColor);
      guard.isPolice = true;
      guard.isBandit = true;
      guard.hp = CONFIG.combat.policeHp;
      guard.sound = g.sound;
      guard.segIndex = i * 4; guard.t = 0; guard.dir = 1; // départs répartis sur la ronde
      g.npcs.push(guard);
      this.guards.push(guard);
    }
    // Hélicoptère de contrebande : caché jusqu'à l'approche du joueur
    this.heli = new PoliceHelicopter(g.scene, g.ground, cfg.heliColors);
    this.heli.sound = g.sound;
    // Losange rouge au-dessus du boss
    this.marker = bossDiamond(0.45, cfg.markerColor);
    this.marker.visible = true;
    g.scene.add(this.marker);
    g.notice = 'MISSION FINALE : Marius le Maquis tient la Tour de la Marine, au sommet de l\'île. '
      + 'Monte l\'assaut — et méfie-toi du ciel. 🗼👑';
    g.noticeTimer = 9;
    console.log('[Mission5] boss et gardes en place autour de la tour');
  }

  // Aggro commune boss/gardes : alerte de près, calme de loin
  aggro(n, cfg) {
    const pp = this.game.player.group.position;
    const d = Math.hypot(pp.x - n.group.position.x, pp.z - n.group.position.z);
    if (d < cfg.aggroRadius) n.alerted = true;
    else if (d > cfg.calmRadius) n.alerted = false;
  }

  succeed() {
    const g = this.game, cfg = this.cfg;
    this.state = 'done';
    this.doneTimer = cfg.doneTimer;
    this.leaveTimer = 10; // boss/gardes au sol restent un moment puis disparaissent
    if (this.marker) this.marker.visible = false;
    // L'hélico actif se replie (les chutes/feux en cours s'achèvent seuls)
    if (this.heli && this.heli.state === 'active') this.heli.despawn();
    g.player.money += cfg.reward;
    g.notice = 'ÉPILOGUE ! 👑🎉 Marius le Maquis est tombé : le réseau de contrebande est démantelé. '
      + '+' + cfg.reward + ' € — l\'île des Embiez respire enfin.';
    g.noticeTimer = 14;
    console.log('[Mission5] épilogue : boss à terre, +' + cfg.reward + ' €');
  }

  removeCast() {
    const g = this.game;
    if (this.boss) {
      g.scene.remove(this.boss.group);
      const i = g.npcs.indexOf(this.boss);
      if (i >= 0) g.npcs.splice(i, 1);
      this.boss = null;
    }
    for (const gu of this.guards) {
      g.scene.remove(gu.group);
      const i = g.npcs.indexOf(gu);
      if (i >= 0) g.npcs.splice(i, 1);
    }
    this.guards = [];
    if (this.heli) { g.scene.remove(this.heli.group); this.heli = null; }
    this.heliOut = false;
    if (this.marker) { g.scene.remove(this.marker); this.marker = null; }
  }

  // R (restart) : distribution retirée, épilogue réarmé
  reset() {
    this.removeCast();
    this.state = 'available';
    this.doneTimer = 0;
    this.leaveTimer = 0;
  }

  // Forcé par le cheat "marius" (voir tout de suite la fin de l'histoire)
  forceDone() {
    this.removeCast();
    this.state = 'done';
    this.doneTimer = 0;
  }

  update(delta) {
    const g = this.game, cfg = this.cfg;
    this.markT += delta;
    if (this.state === 'active') {
      const bossAlive = this.boss && this.boss.hp > 0;
      // --- Aggro boss + gardes ---
      if (this.boss && this.boss.hp > 0) this.aggro(this.boss, cfg);
      for (const gu of this.guards) if (gu.hp > 0) this.aggro(gu, cfg);
      // --- Hélicoptère de contrebande ---
      if (this.heli) {
        const pp = g.player.group.position;
        const dTower = Math.hypot(pp.x - CONFIG.tower.x, pp.z - CONFIG.tower.z);
        if (!this.heliOut && bossAlive && dTower < cfg.heliTriggerDist) {
          this.heliOut = true;
          this.heli.callIn(pp);
          g.notice = '🚁 Un hélicoptère de contrebande décolle de la tour ! Abats-le !';
          g.noticeTimer = 6;
          console.log('[Mission5] hélico de contrebande engagé');
        }
        // "wanted" = hélico déclenché ET boss encore debout : tant que Marius
        // tient, un nouvel hélico repart après le délai de redéploiement.
        this.heli.update(delta, g.player, this.heliOut && bossAlive && this.state === 'active');
      }
      // --- Losange rouge au-dessus du boss ---
      if (this.marker) {
        if (this.boss && this.boss.hp > 0) {
          const bp = this.boss.group.position;
          this.marker.visible = true;
          this.marker.position.set(
            bp.x, bp.y + cfg.markerHeight + Math.sin(this.markT * 3) * 0.12, bp.z
          );
          this.marker.rotation.y += delta * 2;
        } else {
          this.marker.visible = false;
        }
      }
      // --- Succès : Marius est tombé ---
      if (this.boss && this.boss.hp <= 0) this.succeed();
    } else if (this.state === 'done') {
      this.doneTimer -= delta;
      // L'hélico (s'il tombait encore) finit de brûler
      if (this.heli) this.heli.update(delta, g.player, false);
      if (this.leaveTimer > 0) {
        this.leaveTimer -= delta;
        if (this.leaveTimer <= 0) { // la scène se vide (boss/gardes/hélico/losange)
          const boss = this.boss, guards = this.guards, heli = this.heli, marker = this.marker;
          this.boss = null; this.guards = []; this.heli = null; this.marker = null;
          if (boss) { g.scene.remove(boss.group); const i = g.npcs.indexOf(boss); if (i >= 0) g.npcs.splice(i, 1); }
          for (const gu of guards) { g.scene.remove(gu.group); const i = g.npcs.indexOf(gu); if (i >= 0) g.npcs.splice(i, 1); }
          if (heli) g.scene.remove(heli.group);
          if (marker) g.scene.remove(marker);
        }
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
    if (this.prev && this.prev.doneTimer > 0) return; // bandeau de succès de la mission 4 prioritaire
    const el = this.ui();
    if (!el) return;
    if (this.canStart()) {
      el.classList.add('on');
      if (this.follow) this.follow.style.display = 'none';
      if (this.obj) this.obj.textContent = '👑 MISSION 5 (ÉPILOGUE) — Parle à Fernand au bar du port (' + Input.keyLabel('KeyE') + ')';
    } else if (this.state === 'active') {
      el.classList.add('on');
      if (this.follow) this.follow.style.display = 'block';
      if (this.obj) this.obj.textContent = '👑 ÉPILOGUE — Élimine Marius le Maquis à la Tour de la Marine !';
      const pp = this.game.player.group.position;
      if (this.dist) {
        const dTower = Math.hypot(CONFIG.tower.x - pp.x, CONFIG.tower.z - pp.z);
        this.dist.textContent = '🗼 tour à ' + Math.round(dTower) + ' m'
          + (this.boss ? ' | boss à ' + Math.round(Math.hypot(this.boss.group.position.x - pp.x, this.boss.group.position.z - pp.z)) + ' m' : '');
      }
      if (this.fill) this.fill.style.width = '100%';
      if (this.warn) {
        const heliOn = this.heli && this.heliOut && this.heli.state === 'active';
        this.warn.textContent = heliOn ? '🚁 Hélicoptère de contrebande en approche !' : '';
      }
    } else if (this.state === 'done') {
      if (this.doneTimer > 0) {
        el.classList.add('on');
        if (this.obj) this.obj.textContent = '🎉 ÉPILOGUE ! Le réseau de contrebande est démantelé ! +' + this.cfg.reward + ' €';
        if (this.follow) this.follow.style.display = 'none';
      } else {
        el.classList.remove('on');
      }
    }
  }
}
