import * as THREE from 'three';

import { CONFIG } from '../config.js';
import { Npc } from '../npc/Npc.js';
import { addGun } from '../utils/Humanoid.js';
import { addOutline } from '../utils/Outline.js';
import { mulberry32 } from '../utils/random.js';
import { Input } from '../utils/Input.js';
import osmData from '../world/data/embiez-osm.js';

// Mission 2 "La caisse sens dessus dessous" : après la mission 1, Fernand
// révèle une cache de pastis de contrebande sur la côte SUD de l'île. Le
// joueur doit retrouver 5 caisses (losanges dorés au-dessus, visibles de
// loin), ramassées au contact, gardées par 2 contrebandiers armés qui
// patrouillent (ils poursuivent et tirent si le joueur s'approche). Une fois
// les 5 caisses récupérées, il faut les RAPPORTER au dépôt du port (cylindre
// doré près de Fernand). Succès : +mission2.reward €. Pas de chrono.
//
// - La cache est un COMPACT de 5 caisses autour d'un centre choisi dès l'init
//   (seed fixe) sur la côte sud : terrain bas, à l'écart des bâtiments et des
//   chemins, loin des bords de la grille terrain (l'île est rognée au nord et
//   à l'ouest) ; invisibles tant que la mission n'est pas lancée.
// - Les gardes sont des Npc "policier" (poursuite + tir) recolorés, intégrés
//   à game.npcs (donc tirables, séparés des autres PNJ, mis à jour par la
//   boucle) ; l'aggro est gérée ici : alerte < guardAlertRadius, retour au
//   calme > guardCalmRadius. Tirer sur un garde ne rend PAS "recherché".

// Losange doré au-dessus d'une cible (même look que le docker de la mission 1)
function goldDiamond(size) {
  const m = new THREE.Mesh(
    new THREE.OctahedronGeometry(size),
    new THREE.MeshBasicMaterial({ color: CONFIG.mission2.markerColor, fog: false })
  );
  addOutline(m, 1.25, CONFIG.props.outlineColor);
  return m;
}

export class MissionCaisse {
  constructor(game) {
    this.game = game;
    this.cfg = CONFIG.mission2;
    this.state = 'available'; // 'available' | 'active' | 'done'
    this.doneTimer = 0;
    this.collected = 0;
    this.crates = [];  // [{ group, marker, x, z, taken }]
    this.guards = [];  // contrebandiers (dans game.npcs)
    this.markT = 0;
    this.dropZone = null;
    this.el = null; // bandeau #mission (partagé avec la mission 1)

    this.placeCrates();
    this.setupDropZone();
    console.log('[Mission2] cache prête : ' + this.crates.length + ' caisses (centre '
      + (this.center ? this.center.x.toFixed(0) + ', ' + this.center.z.toFixed(0) : '?') + ')');
  }

  // La mission 2 est jouable quand la mission 1 est terminée
  canStart() {
    return this.state === 'available' && this.prev && this.prev.state === 'done';
  }

  wantsBanner() {
    return this.canStart() || this.state === 'active'
      || (this.state === 'done' && this.doneTimer > 0);
  }

  start() {
    const g = this.game;
    this.state = 'active';
    this.collected = 0;
    for (const c of this.crates) { c.group.visible = true; c.marker.visible = true; c.taken = false; }
    this.spawnGuards();
    g.notice = 'Fernand : "Le stock est planqué dans les rochers de la côte sud, gardé par des contrebandiers. Rapporte-moi les 5 caisses ! Rivière au sud, suis les losanges." 📦';
    g.noticeTimer = 10;
    console.log('[Mission2] fouille lancée : ' + this.crates.length + ' caisses, ' + this.cfg.guardCount + ' gardes');
  }

  // La cache : UN centre sur la côte sud (terrain bas, loin des bâtiments et
  // des chemins, à bonne distance des bords de la grille terrain — l'île est
  // rognée au nord et à l'ouest), et les 5 caisses dispersées autour. Seed
  // fixe -> placement reproductible.
  placeCrates() {
    const g = this.game;
    const cfg = this.cfg;
    const rand = mulberry32(cfg.seed);
    const farFromRoads = (x, z, margin) => {
      for (const r of osmData.roads) {
        for (const p of r.points) {
          if (Math.hypot(p[0] - x, p[1] - z) < margin) return false;
        }
      }
      return true;
    };
    const farFromBuildings = (x, z, margin) => {
      for (const c of g.buildings.colliders) {
        if (Math.hypot(c.cx - x, c.cz - z) < Math.max(c.w, c.d) / 2 + margin) return false;
      }
      return true;
    };
    // 1) Centre de la cache (rejection sampling, seed fixe)
    let center = null;
    for (let pass = 0; pass < 2 && !center; pass++) {
      const hMax = pass === 0 ? cfg.coastElevation : cfg.maxElevation; // près de l'eau d'abord
      for (let t = 0; t < 4000 && !center; t++) {
        const x = cfg.westXMin + rand() * (900 - cfg.westXMin);
        const z = cfg.southZMin + rand() * (cfg.southZMax - cfg.southZMin);
        const h = g.ground.heightAt(x, z);
        if (h < 0.8 || h > hMax) continue;
        if (!farFromRoads(x, z, cfg.awayFromRoads)) continue;
        if (!farFromBuildings(x, z, cfg.awayFromBuildings)) continue;
        center = { x, z };
      }
    }
    if (!center) { console.log('[Mission2] aucun centre de cache trouvé'); return; }
    this.center = center;
    // 2) Les caisses autour du centre (sur terre, espacées, hors bâtiments)
    const spots = [];
    for (let t = 0; spots.length < cfg.crateCount && t < 4000; t++) {
      const a = rand() * Math.PI * 2;
      const r = cfg.cacheMinRadius + rand() * (cfg.cacheMaxRadius - cfg.cacheMinRadius);
      const x = center.x + Math.cos(a) * r;
      const z = center.z + Math.sin(a) * r;
      if (g.ground.heightAt(x, z) < 0.6) continue; // pas dans l'eau
      if (!farFromRoads(x, z, 4) || !farFromBuildings(x, z, 5)) continue;
      if (spots.some((s) => Math.hypot(s.x - x, s.z - z) < cfg.crateSpacing)) continue;
      spots.push({ x, z });
    }
    // 3) Meshes : caisse en bois + losange doré au-dessus
    for (const s of spots) {
      const group = new THREE.Group();
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(0.75, 0.55, 0.75),
        new THREE.MeshLambertMaterial({ color: cfg.crateColor })
      );
      box.position.y = 0.28;
      const lid = new THREE.Mesh(
        new THREE.BoxGeometry(0.8, 0.1, 0.8),
        new THREE.MeshLambertMaterial({ color: cfg.crateLidColor })
      );
      lid.position.y = 0.58;
      group.add(box, lid);
      addOutline(group, 1.08, CONFIG.props.outlineColor);
      group.position.set(s.x, g.ground.heightAt(s.x, s.z), s.z);
      group.visible = false; // visible seulement quand la mission est lancée
      g.scene.add(group);
      const marker = goldDiamond(cfg.markerSize);
      marker.position.set(s.x, g.ground.heightAt(s.x, s.z) + cfg.markerHeight, s.z);
      marker.visible = false;
      g.scene.add(marker);
      this.crates.push({ group, marker, x: s.x, z: s.z, taken: false });
    }
    console.log('[Mission2] cache à (' + center.x.toFixed(0) + ', ' + center.z.toFixed(0)
      + ') | ' + spots.length + ' caisses autour');
  }

  // Dépôt du port : cylindre doré à 6 m de Fernand, côté spawn
  setupDropZone() {
    const g = this.game;
    const cfg = this.cfg;
    const fp = g.mission1 ? g.mission1.fernand.group.position : { x: CONFIG.mission1.fernandPos.x, z: CONFIG.mission1.fernandPos.z };
    const sp = CONFIG.player.spawn;
    const dx = sp.x - fp.x, dz = sp.z - fp.z;
    const d = Math.hypot(dx, dz) || 1;
    const x = fp.x + (dx / d) * 6;
    const z = fp.z + (dz / d) * 6;
    const y = g.ground.heightAt(x, z);
    this.dropZone = new THREE.Mesh(
      new THREE.CylinderGeometry(cfg.dropZoneRadius, cfg.dropZoneRadius, cfg.dropZoneHeight, 24, 1, true),
      new THREE.MeshBasicMaterial({
        color: cfg.dropZoneColor, transparent: true, opacity: cfg.dropZoneOpacity,
        side: THREE.DoubleSide, depthWrite: false, fog: false,
      })
    );
    this.dropZone.position.set(x, y + cfg.dropZoneHeight / 2, z);
    this.dropZone.visible = false;
    g.scene.add(this.dropZone);
  }

  // Contrebandiers armés qui patrouillent AU MILIEU de la cache (rondes de
  // rayons différents autour du centre) : impossible de tout rafler sans
  // les croiser. Chaque point de ronde est recalé sur la terre ferme.
  spawnGuards() {
    const g = this.game;
    const cfg = this.cfg;
    this.despawnGuards();
    if (!this.crates.length || !this.center) return;
    for (let i = 0; i < cfg.guardCount; i++) {
      const r0 = cfg.guardPatrolRadius * (1 + i * 0.4); // rondes à rayons différents
      const pts = [];
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2 + i * 0.5;
        // le plus grand rayon qui reste sur la terre ferme pour cet angle
        let r = r0;
        for (const cand of [r0, r0 * 0.8, r0 * 0.6, r0 * 0.4, r0 * 0.25]) {
          const px = this.center.x + Math.cos(a) * cand;
          const pz = this.center.z + Math.sin(a) * cand;
          if (g.ground.heightAt(px, pz) > 0.6) { r = cand; break; }
        }
        pts.push([this.center.x + Math.cos(a) * r, this.center.z + Math.sin(a) * r]);
      }
      const road = { kind: 'pedestrian', paint: false, points: pts };
      const seed = cfg.guardSeed + i;
      const guard = new Npc(g.scene, g.ground, g.colliders, road, seed, false, cfg.guardColors);
      addGun(guard.humanoid, CONFIG.combat.gunColor);
      guard.isPolice = true; // IA poursuite + tir (mais look contrebandier)
      guard.isBandit = true; // tirer sur lui ne rend pas "recherché"
      guard.hp = CONFIG.combat.policeHp;
      guard.sound = g.sound;
      // départ réparti sur la ronde
      guard.segIndex = i * 3; guard.t = 0; guard.dir = 1;
      const [gx, gz] = pts[guard.segIndex];
      guard.group.position.set(gx, g.ground.heightAt(gx, gz), gz);
      g.npcs.push(guard);
      this.guards.push(guard);
    }
  }

  despawnGuards() {
    const g = this.game;
    if (!this.guards.length) return;
    for (const gu of this.guards) {
      g.scene.remove(gu.group);
      const i = g.npcs.indexOf(gu);
      if (i >= 0) g.npcs.splice(i, 1);
    }
    this.guards = [];
  }

  succeed() {
    const g = this.game;
    this.state = 'done';
    this.doneTimer = 8;
    this.dropZone.visible = false;
    g.player.money += this.cfg.reward;
    g.notice = 'MISSION RÉUSSIE ! 📦 +' + this.cfg.reward + ' € — Fernand verse la prime, le pastis est saisi.';
    g.noticeTimer = 10;
    console.log('[Mission2] succès : +' + this.cfg.reward + ' €');
  }

  // Forcé par le cheat "caisses" (test rapide de la mission 3)
  forceDone() {
    this.despawnGuards();
    for (const c of this.crates) { c.group.visible = false; c.marker.visible = false; c.taken = false; }
    if (this.dropZone) this.dropZone.visible = false;
    this.state = 'done';
    this.doneTimer = 0;
    this.collected = 0;
  }

  // R (restart) : caisses re-cachées, gardes retirés, mission réarmée
  reset() {
    this.despawnGuards();
    for (const c of this.crates) { c.group.visible = false; c.marker.visible = false; c.taken = false; }
    if (this.dropZone) this.dropZone.visible = false;
    this.state = 'available';
    this.collected = 0;
    this.doneTimer = 0;
  }

  update(delta) {
    const g = this.game;
    const cfg = this.cfg;
    this.markT += delta;
    if (this.state === 'active') {
      // Ramassage des caisses au contact + animation des losanges
      const pp = g.player.group.position;
      for (const c of this.crates) {
        if (c.taken) continue;
        c.marker.rotation.y += delta * 2;
        c.marker.visible = true; // cohérence (start/reset le gèrent aussi)
        c.marker.position.y = g.ground.heightAt(c.x, c.z) + cfg.markerHeight + Math.sin(this.markT * 3 + c.x) * 0.12;
        if (Math.hypot(pp.x - c.x, pp.z - c.z) < cfg.cratePickupRadius) {
          c.taken = true;
          c.group.visible = false;
          c.marker.visible = false;
          this.collected++;
          g.notice = '📦 Caisse de pastis récupérée (' + this.collected + '/' + this.crates.length + ')';
          g.noticeTimer = 4;
        }
      }
      // Aggro des gardes : alerte si le joueur s'approche d'un garde OU entre
      // dans la zone de la cache (il est vu parmi les caisses) ; retour au
      // calme quand il s'est éloigné longtemps
      const dCache = this.center ? Math.hypot(pp.x - this.center.x, pp.z - this.center.z) : Infinity;
      for (const gu of this.guards) {
        if (gu.hp <= 0) continue;
        const gp = gu.group.position;
        const d = Math.hypot(gp.x - pp.x, gp.z - pp.z);
        if (d < cfg.guardAlertRadius || dCache < cfg.cacheAlertRadius) gu.alerted = true;
        else if (d > cfg.guardCalmRadius) gu.alerted = false;
      }
      // Toutes les caisses -> le dépôt apparaît au port
      if (this.collected >= this.crates.length && this.crates.length > 0) {
        if (!this.dropZone.visible) {
          this.dropZone.visible = true;
          g.notice = '🚚 Toutes les caisses ! Rapporte-les au dépôt du port (cylindre doré, près de Fernand).';
          g.noticeTimer = 8;
        }
        const dz = this.dropZone.position;
        if (Math.hypot(pp.x - dz.x, pp.z - dz.z) < cfg.dropZoneRadius + 0.8) this.succeed();
      }
    } else if (this.state === 'done') {
      this.doneTimer -= delta;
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
      this.warn = document.getElementById('mission-warn');
    }
    return this.el;
  }

  updateUi() {
    if (this.prev && this.prev.doneTimer > 0) return; // le bandeau de succès de la mission 1 est prioritaire
    const el = this.ui();
    if (!el) return;
    if (this.canStart()) {
      el.classList.add('on');
      if (this.follow) this.follow.style.display = 'none';
      if (this.obj) this.obj.textContent = '📦 MISSION 2 — Parle à Fernand au bar du port (' + Input.keyLabel('KeyE') + ')';
    } else if (this.state === 'active') {
      el.classList.add('on');
      const all = this.collected >= this.crates.length && this.crates.length > 0;
      if (this.obj) this.obj.textContent = all
        ? '🚚 Rapporte les caisses au dépôt du port'
        : '📦 Caisses de pastis : ' + this.collected + '/' + this.crates.length + ' (côte sud)';
      if (this.follow) this.follow.style.display = 'none';
      if (this.warn) {
        const hostile = this.guards.some((gu) => gu.alerted && gu.hp > 0);
        this.warn.textContent = all ? '' : hostile ? '⚠ Contrebandiers alertés !' : '';
      }
    } else if (this.state === 'done') {
      if (this.doneTimer > 0) {
        el.classList.add('on');
        if (this.obj) this.obj.textContent = '✅ Mission 2 réussie ! +' + this.cfg.reward + ' €';
        if (this.follow) this.follow.style.display = 'none';
      } else if (this.next && this.next.wantsBanner()) {
        this.next.updateUi(); // la mission suivante prend le bandeau (chaîne)
      } else {
        el.classList.remove('on');
      }
    }
  }
}
