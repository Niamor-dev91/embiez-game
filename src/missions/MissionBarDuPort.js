import * as THREE from 'three';

import { CONFIG } from '../config.js';
import { Npc } from '../npc/Npc.js';
import { addOutline } from '../utils/Outline.js';
import { Input } from '../utils/Input.js';
import osmData from '../world/data/embiez-osm.js';

// Mission 1 "Le bar du port" : Fernand, le patron du bar du port, demande au
// joueur de FILER un docker (gilet jaune) qui décharge un cargo de pastis de
// contrebande. Le docker part du quai et rejoint un hangar du port : le joueur
// doit le suivre en restant dans son dos (cône de vision) et à distance
// (compteur de distance) sans remplir la jauge de détection. Nuit imposée au
// départ de la filature. Succès : +500 €. Échec : on reparle à Fernand pour
// réessayer.
//
// - Le hangar est choisi au lancement : le plus GROS bâtiment à moins de
//   hangarMaxDistance du spawn, hors boutique et maison achetable.
// - Le trajet du docker = points du quai (route la plus proche du spawn,
//   >= 80 m) dans le sens du hangar + dernière jambe jusqu'au pied du hangar.
//   Trajet à sens unique (road.oneWay) : le docker s'arrête à l'arrivée.

// Longueur d'une polyligne (m)
function polyLength(pts) {
  let len = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    len += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
  }
  return len;
}

export class MissionBarDuPort {
  constructor(game) {
    this.game = game;
    this.cfg = CONFIG.mission1;
    this.state = 'available'; // 'available' | 'follow' | 'done'
    this.suspicion = 0;       // jauge de détection 0..1
    this.lostTimer = 0;       // temps cumulé hors de loseDistance (échec à loseTime)
    this.contact = false;     // le joueur a une fois rattrapé le docker (fil établi)
    this.spotted = false;     // répéré : le docker fuit, échec après spotGrace
    this.spotTimer = 0;
    this.doneTimer = 0;       // affichage du bandeau de succès
    this.docker = null;
    this.fernand = null;
    this.marker = null;
    this.path = null;
    this.hangar = null;
    this.el = null; // UI #mission1 (lazy)

    this.setupFernand();
    this.setupHangarAndPath();
    console.log('[Mission1] Fernand au bar (' + this.cfg.fernandPos.x + ', ' + this.cfg.fernandPos.z
      + ') | hangar à (' + (this.hangar ? this.hangar.cx.toFixed(0) : '?') + ', '
      + (this.hangar ? this.hangar.cz.toFixed(0) : '?') + ') | trajet docker '
      + (this.path ? polyLength(this.path).toFixed(0) : '?') + ' m');
  }

  // Fernand, devant le bar du port : PNJ immobile + cylindre bleu "parle-moi"
  setupFernand() {
    const g = this.game;
    const cfg = this.cfg;
    this.fernand = new Npc(g.scene, g.ground, g.colliders, null, 888, false, cfg.fernandColors);
    const p = cfg.fernandPos;
    this.fernand.group.position.set(p.x, g.ground.heightAt(p.x, p.z), p.z);
    this.fernand.state = 'wait';
    // Il regarde vers le spawn (le joueur arrive de là)
    const sp = CONFIG.player.spawn;
    this.fernand.group.rotation.y = Math.atan2(sp.x - p.x, sp.z - p.z);
    this.marker = new THREE.Mesh(
      new THREE.CylinderGeometry(cfg.markerRadius, cfg.markerRadius, cfg.markerHeight, 20, 1, true),
      new THREE.MeshBasicMaterial({
        color: cfg.markerColor, transparent: true, opacity: cfg.markerOpacity,
        side: THREE.DoubleSide, depthWrite: false, fog: false,
      })
    );
    this.marker.position.set(p.x, g.ground.heightAt(p.x, p.z) + cfg.markerHeight / 2, p.z);
    g.scene.add(this.marker);
    // Losange doré flottant au-dessus du docker pendant la filature (repérable
    // de loin, visible à travers le brouillard)
    this.targetMarker = new THREE.Mesh(
      new THREE.OctahedronGeometry(cfg.targetMarkerSize),
      new THREE.MeshBasicMaterial({ color: cfg.targetMarkerColor, fog: false })
    );
    addOutline(this.targetMarker, 1.25, CONFIG.props.outlineColor);
    this.targetMarker.visible = false;
    g.scene.add(this.targetMarker);
  }

  // Hangar = plus gros bâtiment proche du spawn (hors boutique + maison) ;
  // trajet du docker = quai -> pied du hangar (façade côté quai)
  setupHangarAndPath() {
    const g = this.game;
    const cfg = this.cfg;
    const sp = CONFIG.player.spawn;
    const excluded = new Set();
    if (g.shop) excluded.add(g.shop.idx);
    if (g.house) excluded.add(g.house.idx);
    let best = -1, bestArea = -1;
    for (let i = 0; i < g.buildings.colliders.length; i++) {
      if (excluded.has(i)) continue;
      const c = g.buildings.colliders[i];
      const area = c.w * c.d;
      if (area < cfg.hangarMinArea || area <= bestArea) continue;
      if (Math.hypot(c.cx - sp.x, c.cz - sp.z) > cfg.hangarMaxDistance) continue;
      bestArea = area; best = i;
    }
    if (best < 0) { this.hangar = null; this.path = null; return; }
    this.hangar = g.buildings.colliders[best];
    this.hangarIdx = best;

    // Le quai : la route (>= 80 m, >= 8 points) dont un point est le plus
    // proche du spawn
    let quay = null, qd = Infinity;
    for (const r of osmData.roads) {
      if (r.points.length < 8 || polyLength(r.points) < 80) continue;
      for (const p of r.points) {
        const d = Math.hypot(p[0] - sp.x, p[1] - sp.z);
        if (d < qd) { qd = d; quay = r; }
      }
    }
    if (!quay) { this.path = null; return; }
    const pts = quay.points;
    // Départ du docker : point du quai le plus proche du spawn
    let i0 = 0, d0 = Infinity;
    for (let i = 0; i < pts.length; i++) {
      const d = Math.hypot(pts[i][0] - sp.x, pts[i][1] - sp.z);
      if (d < d0) { d0 = d; i0 = i; }
    }
    // Sens de marche : vers l'extrémité du quai la plus proche du hangar
    const h = this.hangar;
    const dhFirst = Math.hypot(pts[0][0] - h.cx, pts[0][1] - h.cz);
    const dhLast = Math.hypot(pts[pts.length - 1][0] - h.cx, pts[pts.length - 1][1] - h.cz);
    // Recul du départ de ~startBack m EN AMONT de la marche (le docker longe
    // le quai devant le bar avant d'être filé), puis découpe dans le sens
    // de la marche.
    let seq;
    if (dhLast < dhFirst) {
      let iStart = i0, acc = 0;
      for (let i = i0; i > 0; i--) {
        const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
        if (acc + d >= cfg.startBack) break;
        acc += d; iStart = i - 1;
      }
      seq = pts.slice(iStart);
    } else {
      let iEnd = i0, acc = 0;
      for (let i = i0; i < pts.length - 1; i++) {
        const d = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
        if (acc + d >= cfg.startBack) break;
        acc += d; iEnd = i + 1;
      }
      seq = pts.slice(0, iEnd + 1).reverse();
    }
    const path = seq.map((p) => [p[0], p[1]]);
    const front = this.hangarFront(h, path[path.length - 1]);
    path.push([front.x, front.z]);
    this.path = path;
  }

  // Point à 1,2 m devant le bâtiment orienté, dans la direction de `from`
  // (même convention de rotation que Game.toWorld)
  hangarFront(h, from) {
    const dx = from[0] - h.cx, dz = from[1] - h.cz;
    const len = Math.hypot(dx, dz) || 1;
    const ux = dx / len, uz = dz / len;
    const cos = Math.cos(h.yaw), sin = Math.sin(h.yaw);
    const exX = cos, exZ = -sin, ezX = sin, ezZ = cos; // axes locaux -> monde
    const support = Math.abs(ux * exX + uz * exZ) * h.w / 2
      + Math.abs(ux * ezX + uz * ezZ) * h.d / 2;
    const dist = support + 1.2;
    return { x: h.cx + ux * dist, z: h.cz + uz * dist };
  }

  // --- Filature ---

  start() {
    const g = this.game;
    const cfg = this.cfg;
    this.state = 'follow';
    this.suspicion = 0;
    this.lostTimer = 0;
    this.contact = false;
    this.spotted = false;
    this.marker.visible = false;
    // Le docker apparaît au départ du quai et marche jusqu'au hangar (oneWay)
    const road = { kind: 'pedestrian', paint: false, points: this.path, oneWay: true };
    const d = new Npc(g.scene, g.ground, g.colliders, road, cfg.dockerSeed, false, cfg.dockerColors);
    d.segIndex = 0; d.t = 0; d.dir = 1;
    const [sx, sz] = this.path[0];
    d.group.position.set(sx, g.ground.heightAt(sx, sz), sz);
    d.onArrive = () => this.arrive();
    this.docker = d;
    // La filature se fait DE NUIT : on saute directement à 22h
    g.timeOfDay = cfg.nightTime;
    g.notice = 'Fernand : "Ce docker vidange un cargo louche… Suis-le jusqu\'au hangar, SANS te faire repérer ! Garde au moins 10 m et reste dans son dos. Récompense : +' + cfg.reward + ' € et 🔫 TON RÉVOLVER." 🌙';
    g.noticeTimer = 9;
    console.log('[Mission1] filature lancée : docker parti de (' + sx.toFixed(0) + ', ' + sz.toFixed(0) + ')');
  }

  // Le docker est arrivé au hangar : succès UNIQUEMENT si le joueur l'a suivi
  // (contact au moins une fois) — sinon il est rentré sans être filé.
  arrive() {
    if (this.state !== 'follow') return; // sécurité (arrivée après un échec)
    if (!this.contact) {
      this.state = 'available';
      if (this.docker) { this.game.scene.remove(this.docker.group); this.docker = null; }
      this.marker.visible = true;
      this.game.notice = 'Le docker est rentré au hangar sans que tu le suives… Retourne voir Fernand.';
      this.game.noticeTimer = 7;
      return;
    }
    this.succeed();
  }

  succeed() {
    const g = this.game;
    this.state = 'done';
    this.doneTimer = 8;
    this.dockerLeaveTimer = 6; // le docker "entre" dans le hangar : effacé après
    g.player.money += this.cfg.reward;
    g.unlockRevolver(); // récompense : le révolver
    g.notice = 'MISSION RÉUSSIE ! 🕵️ +' + this.cfg.reward + ' € + 🔫 RÉVOLVER gagné — le docker est rentré dans le hangar du port.';
    g.noticeTimer = 10;
    console.log('[Mission1] succès : +' + this.cfg.reward + ' € + révolver');
  }

  fail(msg) {
    const g = this.game;
    this.state = 'available';
    this.suspicion = 0;
    this.lostTimer = 0;
    this.contact = false;
    this.spotted = false;
    this.marker.visible = true;
    if (this.docker) { g.scene.remove(this.docker.group); this.docker = null; }
    g.notice = msg + ' Retourne voir Fernand pour réessayer.';
    g.noticeTimer = 8;
  }

  // R (restart) : retour à l'état initial (Fernand re-disponible, docker effacé)
  reset() {
    if (this.docker) { this.game.scene.remove(this.docker.group); this.docker = null; }
    this.state = 'available';
    this.suspicion = 0;
    this.lostTimer = 0;
    this.contact = false;
    this.spotted = false;
    this.doneTimer = 0;
    if (this.marker) this.marker.visible = true;
  }

  // Forcé par le cheat "filature" (test rapide des missions suivantes)
  forceDone() {
    if (this.docker) { this.game.scene.remove(this.docker.group); this.docker = null; }
    this.state = 'done';
    this.doneTimer = 0;
    this.suspicion = 0;
    this.lostTimer = 0;
    this.contact = false;
    this.spotted = false;
    if (this.marker) this.marker.visible = false;
  }

  // Le docker voit-il le joueur ? Trop près (même dans son dos) : oui ;
  // dans la portée du regard ET dans son cône de vision (il regarde devant
  // lui en marchant) : oui.
  isPlayerSeen(d) {
    const cfg = this.cfg;
    if (d < cfg.minDistance) return true;
    if (d > cfg.spotDistance) return false;
    const dp = this.docker.group.position;
    const pp = this.game.player.group.position;
    const fx = Math.sin(this.docker.group.rotation.y), fz = Math.cos(this.docker.group.rotation.y);
    const dx = (pp.x - dp.x) / d, dz = (pp.z - dp.z) / d;
    return fx * dx + fz * dz >= Math.cos(cfg.spotAngle * Math.PI / 180);
  }

  update(delta) {
    const g = this.game;
    const cfg = this.cfg;
    // Le cylindre bleu reste sur Fernand tant qu'il a une mission à donner
    if (this.marker) {
      const p = this.fernand.group.position;
      this.marker.position.set(p.x, p.y + cfg.markerHeight / 2, p.z);
      this.marker.visible = this.state === 'available';
    }
    // Le docker est mis à jour ici (il n'est pas dans this.npcs)
    if (this.docker) this.docker.update(delta, g.player);

    // Losange doré au-dessus de la cible : visible tant que le docker existe
    if (this.targetMarker) {
      if (this.docker) {
        const dp = this.docker.group.position;
        this.markT = (this.markT || 0) + delta;
        this.targetMarker.position.set(
          dp.x,
          dp.y + cfg.targetMarkerHeight + Math.sin(this.markT * 3) * 0.12, // flotte
          dp.z
        );
        this.targetMarker.rotation.y += delta * 2; // tourne lentement
        this.targetMarker.visible = true;
      } else {
        this.targetMarker.visible = false;
      }
    }

    if (this.state === 'follow') {
      if (!this.docker) { this.fail('Le docker a disparu !'); return; }
      if (!g.player.alive) { this.fail('K.O. : filature ratée !'); return; }
      const dp = this.docker.group.position;
      const pp = g.player.group.position;
      const d = Math.hypot(dp.x - pp.x, dp.z - pp.z);

      // Docker blessé ou tué : échec immédiat
      if (this.docker.hp <= 0) { this.fail('Le docker est mort ! Fernand est furieux. 😡'); return; }
      if (this.docker.state === 'flee' && !this.spotted) {
        this.spotted = true; // il a été blessé/effrayé : il file
        this.spotTimer = 2.5;
      }

      if (this.spotted) {
        // On laisse le docker fuir à l'écran 2,5 s avant l'échec
        this.spotTimer -= delta;
        if (this.spotTimer <= 0) this.fail('Repéré ! Le docker s\'est enfui…');
      } else {
        // Compteur de distance : trop loin = le fil se perd (6 s cumulées).
        // Rien tant que le joueur n'a pas une fois rattrapé le docker
        // (au lancement il démarre à ~50 m : c'est à lui d'aller l'accrocher).
        if (d > cfg.loseDistance) {
          if (this.contact) this.lostTimer += delta;
        } else {
          this.contact = true;
          this.lostTimer = Math.max(0, this.lostTimer - 2 * delta);
        }
        if (this.lostTimer >= cfg.loseTime) { this.fail('Tu l\'as perdu de vue !'); return; }

        // Jauge de détection : vu -> ça monte (plus vite de près), caché -> ça baisse
        if (this.isPlayerSeen(d)) {
          const proximity = Math.max(0, 1 - d / cfg.spotDistance);
          this.suspicion += delta * cfg.suspicionRate * (0.4 + 0.6 * proximity);
        } else {
          this.suspicion -= delta * cfg.suspicionDecay;
        }
        this.suspicion = Math.max(0, Math.min(1, this.suspicion));
        if (this.suspicion >= 1) {
          this.spotted = true;
          this.spotTimer = 2.5;
          this.docker.state = 'flee'; // il s'enfuit sous nos yeux
        }
      }
    } else if (this.state === 'done') {
      this.doneTimer -= delta;
      if (this.docker) {
        this.dockerLeaveTimer -= delta;
        if (this.dockerLeaveTimer <= 0) { g.scene.remove(this.docker.group); this.docker = null; }
      }
    }
    this.updateUi();
  }

  // --- UI dédiée (#mission dans index.html, bandeau partagé des missions) ---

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
    const el = this.ui();
    if (!el) return;
    if (this.state === 'available') {
      el.classList.add('on');
      if (this.follow) this.follow.style.display = 'none';
      if (this.obj) this.obj.textContent = '🍺 MISSION 1 — Parle à Fernand au bar du port (' + Input.keyLabel('KeyE') + ')';
    } else if (this.state === 'follow') {
      el.classList.add('on');
      if (this.obj) this.obj.textContent = '🕵️ File le docker (gilet jaune) jusqu\'au hangar';
      if (this.follow) this.follow.style.display = 'block';
      const g = this.game;
      if (this.dist && this.docker) {
        const dp = this.docker.group.position, pp = g.player.group.position;
        const d = Math.hypot(dp.x - pp.x, dp.z - pp.z);
        this.dist.textContent = '🎯 ' + Math.round(d) + ' m'
          + (d > this.cfg.loseDistance ? ' (trop loin !)' : '');
      }
      if (this.fill) {
        const s = this.suspicion;
        this.fill.style.width = (s * 100).toFixed(0) + '%';
        this.fill.style.background = s < 0.4 ? '#40c860' : s < 0.75 ? '#e8a020' : '#e04040';
      }
      if (this.warn) {
        this.warn.textContent = this.spotted
          ? '👀 REPÉRÉ !'
          : this.lostTimer > 0.5
            ? '⚠ Perdu de vue ! ' + Math.ceil(this.cfg.loseTime - this.lostTimer) + ' s'
            : this.suspicion > 0.6 ? '👁 Il commence à se douter… recule !' : '';
      }
    } else if (this.state === 'done') {
      if (this.doneTimer > 0) {
        el.classList.add('on');
        if (this.obj) this.obj.textContent = '✅ Mission 1 réussie ! +' + this.cfg.reward + ' € + 🔫 révolver';
        if (this.follow) this.follow.style.display = 'none';
      } else if (this.next && this.next.wantsBanner()) {
        this.next.updateUi(); // la mission suivante prend le bandeau (chaîne)
      } else {
        el.classList.remove('on');
      }
    }
  }

  // --- Interaction (E) ---

  playerNear() {
    const p = this.fernand.group.position;
    const pp = this.game.player.group.position;
    return Math.hypot(pp.x - p.x, pp.z - p.z) < this.cfg.talkDistance;
  }

  // Appelé par Game.interact() AVANT la boutique : true si E était pour Fernand
  tryTalk() {
    if (!this.playerNear()) return false;
    if (this.state === 'follow') {
      this.game.notice = 'Fernand : "Continue de le suivre, sans te faire repérer !" 🕵️';
      this.game.noticeTimer = 5;
      return true;
    }
    // Chaîne de missions : on saute les missions déjà terminées ou en cours
    // (les cheat codes terminent les missions en amont) et la première
    // disponible se lance — parler à Fernand lance DIRECTEMENT la bonne.
    for (let m = this; m; m = m.next) {
      if (m.state === 'done' || m.state === 'active' || m.state === 'follow') continue;
      const ready = m.canStart ? m.canStart() : m.state === 'available';
      if (ready) { m.start(); return true; }
      break; // la première mission non terminée verrouille la suite
    }
    this.game.notice = this.state === 'done'
      ? 'Fernand : "Beau boulot, môme !" 🍺'
      : 'Fernand : "Reviens me voir, j\'ai du travail pour toi." 🍺';
    this.game.noticeTimer = 5;
    return true;
  }

  // Ligne HUD "E : parler à Fernand" quand on est à côté de lui
  hudPrompt() {
    if (!this.playerNear()) return '';
    return this.state === 'available'
      ? Input.keyLabel('KeyE') + ' : parler à Fernand 🍺'
      : Input.keyLabel('KeyE') + ' : parler à Fernand 🗣';
  }
}
