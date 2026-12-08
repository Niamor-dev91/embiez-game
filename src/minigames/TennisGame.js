import * as THREE from 'three';

import { CONFIG } from '../config.js';
import { Npc } from '../npc/Npc.js';
import { addRacket } from '../utils/Humanoid.js';

// Mini-jeu tennis (Racket Club Île-des-Embiez) : un PNJ qui renvoie les
// échanges sur le plus grand court (le joueur tape la balle avec la raquette),
// deux joueurs qui s'échangent la balle en continu sur le court isolé, sons,
// récompense de rallye. Les terrains (géométrie) restent dans TennisCourts.

export class TennisGame {
  constructor(game) {
    this.game = game;
    this.balls = []; this.rally = 0; this.tennisNpc = null; // PNJ + balles du mini-jeu
    this.tennisNpcBase = null; this.tennisNpcT = 0; this.tennisNet = null;
    this.npcRacket = null; this.npcRacketBase = null; this.npcSwing = 0;
    this.tennisPair = []; this.pairCourt = null; this.pairBall = null; this.pairT = 0;
    this.ballMat = new THREE.MeshLambertMaterial({ color: CONFIG.tennis.ballColor });
    this.playerSwing = 0; // temps restant du coup de raquette du joueur (s), 0 = repos
  }

  // --- Mini-jeu tennis (Racket Club Île-des-Embiez) ---

  // PNJ joueur de tennis : immobile sur la ligne de fond du plus grand court
  setupNpc() {
    if (this.tennisNpc) {
      this.game.scene.remove(this.tennisNpc.group);
      this.game.npcs = this.game.npcs.filter((n) => n !== this.tennisNpc);
    }
    this.balls = [];
    this.rally = 0;
    const pl = this.game.tennis.rects.reduce((a, b) => (b.L * b.W > a.L * a.W ? b : a));
    const cosY = Math.cos(pl.yaw), sinY = Math.sin(pl.yaw);
    // cellule de court la plus au nord du plateau (son filet est au centre de la cellule)
    const nx = Math.max(1, Math.floor((pl.L + 1) / CONFIG.tennis.cellL));
    const lzNet = -((nx - 1) * CONFIG.tennis.cellL) / 2; // filet de la cellule nord
    // PNJ dans le PETIT CARRE DE SERVICE, à 3 m au nord du filet
    const lx = CONFIG.tennis.courtW / 4;
    const lz = lzNet - 3;
    const px = pl.cx + lx * cosY + lz * sinY;
    const pz = pl.cz - lx * sinY + lz * cosY;
    const npc = new Npc(this.game.scene, this.game.ground, this.game.colliders, { points: [[px, pz], [px, pz]] }, 777, false, null);
    npc.state = 'wait'; // immobile
    npc.group.position.set(px, this.game.ground.heightAt(px, pz), pz);
    npc.group.rotation.y = pl.yaw; // fait face au filet (et au joueur)
    this.tennisNpcBase = { x: px, z: pz }; // position de base (oscillation latérale)
    this.tennisNpcT = 0;
    // filet de la cellule du PNJ : un échange n'est validé que si la balle passe AU-DESSUS
    this.tennisNet = { cx: pl.cx, cz: pl.cz, yaw: pl.yaw, y: pl.y, lzNet, halfW: (CONFIG.tennis.courtW + 2 * 0.914) / 2 + 0.1 };
    // raquette à la main droite + pose de repos pour l'animation du renvoi
    this.npcRacket = addRacket(npc.humanoid, CONFIG.tennis.racketColor);
    this.npcRacketBase = { pos: this.npcRacket.position.clone(), rot: this.npcRacket.rotation.clone() };
    this.npcSwing = 0; // temps restant du coup de raquette du PNJ (s), 0 = repos
    npc.sound = this.game.sound;
    this.game.npcs.push(npc);
    this.tennisNpc = npc;
    console.log('[Tennis] PNJ joueur posé à (' + px.toFixed(0) + ',' + pz.toFixed(0) + ')');
  }

  spawnBall(from, dir, speed, up, owner) {
    while (this.balls.length) { this.game.scene.remove(this.balls[0].mesh); this.balls.shift(); } // UNE seule balle en jeu
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(CONFIG.tennis.ballRadius, 10, 8), this.ballMat);
    mesh.position.copy(from);
    this.game.scene.add(mesh);
    this.balls.push({
      mesh,
      vel: dir.clone().multiplyScalar(speed).add(new THREE.Vector3(0, up, 0)),
      owner,
      age: 0,
      bounces: 0,       // nombre de rebonds déjà faits
      out: false,       // balle tombée au sol / dans le filet : plus renvoyable
      resting: false,   // balle immobile au sol (après le 4e rebond)
      restT: 0,         // temps passé immobile au sol
      bounceCap: this.bounceCapAt(from.x, from.y, from.z), // hauteur max du 1er rebond
    });
  }

  launchTennisBall() { // tir du joueur sur un court : la raquette envoie une balle
    const t = CONFIG.tennis;
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.game.camera.quaternion);
    const from = this.game.camera.position.clone().addScaledVector(dir, 1.0);
    from.y -= 0.15;
    this.spawnBall(from, dir, t.ballSpeed, 3.6, 'player'); // lob : passe au-dessus du filet et retombe sur le PNJ
    this.swingRacket(); // coup de raquette du joueur
    this.game.sound.shoot(0.25, 0); // "paf" de la balle
  }

  // --- Animation de la raquette (coup du joueur, renvoi du PNJ) ---

  // Courbe du coup : t = 0 -> 1 sur la durée du swing, renvoie l'avancement p
  // (< 0 = armé, la raquette part derrière ; 0 = repos ; 1 = fin de la frappe)
  racketSwingCurve(t) {
    const ease = (u) => u * u * (3 - 2 * u); // smoothstep
    if (t < 0.22) return -0.35 * ease(t / 0.22);                 // armé (court)
    if (t < 0.5) return -0.35 + 1.35 * ease((t - 0.22) / 0.28);  // frappe (rapide)
    return 1 - ease((t - 0.5) / 0.5);                            // retour au repos
  }

  // Applique l'avancement p à une raquette, autour de sa pose de repos `base`
  poseRacket(racket, base, p, amp = 1) {
    racket.position.set(
      base.pos.x - 0.30 * amp * p,                                          // balaie de droite à gauche
      base.pos.y + amp * (0.06 * Math.max(0, -p) - 0.05 * Math.max(0, p)),  // monte à l'armé, descend à la frappe
      base.pos.z + amp * (0.04 * Math.max(0, -p) - 0.13 * Math.max(0, p)),  // part derrière puis pousse devant
    );
    racket.rotation.set(
      base.rot.x + 0.35 * amp * p, // la tête descend vers l'avant
      base.rot.y - 0.45 * amp * p, // le tamis se ferme vers la balle
      base.rot.z + 1.10 * amp * p, // balayage
    );
  }

  swingRacket() { this.playerSwing = CONFIG.tennis.swingTime; } // le joueur frappe la balle
  swingNpcRacket() { this.npcSwing = CONFIG.tennis.swingTime; } // le PNJ renvoie la balle

  // Coup du joueur (raquette view model) : appelé à chaque frame
  updatePlayerSwing(delta) {
    const dur = CONFIG.tennis.swingTime;
    if (this.playerSwing > 0) this.playerSwing = Math.max(0, this.playerSwing - delta);
    const t = this.playerSwing > 0 ? 1 - this.playerSwing / dur : 1; // 0 -> 1 (1 = repos)
    this.poseRacket(this.game.racket, this.game.racketBase, this.racketSwingCurve(t));
  }

  // Coup du PNJ : sa raquette balaie et son bras droit accompagne le mouvement
  updateNpcSwing(delta) {
    if (!this.npcRacket || !this.npcRacketBase) return;
    const dur = CONFIG.tennis.swingTime;
    if (this.npcSwing > 0) this.npcSwing = Math.max(0, this.npcSwing - delta);
    const t = this.npcSwing > 0 ? 1 - this.npcSwing / dur : 1;
    const p = this.racketSwingCurve(t);
    this.poseRacket(this.npcRacket, this.npcRacketBase, p, 0.75);
    this.poseRacketArm(this.tennisNpc && this.tennisNpc.humanoid, p);
  }

  // Le PNJ tennis oscille lentement d'un mètre à droite/gauche (perpendiculaire au filet)
  updateNpc(delta) {
    const npc = this.tennisNpc;
    if (!npc || !this.tennisNpcBase || npc.state === 'dead') return;
    this.tennisNpcT += delta;
    const net = this.tennisNet;
    const lat = Math.sin(this.tennisNpcT * (Math.PI * 2 / 6)) * 1.0; // ±1 m, période 6 s
    const cosY = Math.cos(net.yaw), sinY = Math.sin(net.yaw);
    npc.group.position.x = this.tennisNpcBase.x + cosY * lat;
    npc.group.position.z = this.tennisNpcBase.z - sinY * lat;
    npc.group.position.y = this.game.ground.heightAt(npc.group.position.x, npc.group.position.z);
  }

  // Bras droit d'un humanoïde qui accompagne un coup de raquette (outline synchronisé)
  poseRacketArm(h, p) {
    if (!h || !h.armR || !h.links) return;
    h.armR.rotation.x = -0.85 * p; // en arrière à l'armé, vers l'avant à la frappe
    h.armR.rotation.z = -0.5 * p;
    for (const [part, shell] of h.links) shell.rotation.copy(part.rotation);
  }

  // --- 2 joueurs de tennis qui jouent ensemble (terrain isolé) ---

  // Plateau de tennis ISOLÉ le plus au nord-ouest : en repère du jeu le nord
  // vaut -z et l'ouest -x, donc on cherche le plus petit (cx + cz) parmi les
  // plateaux éloignés de tous les autres (> 120 m).
  tennisPairCourt() {
    const rects = this.game.tennis.rects;
    if (!rects.length) return null;
    const gap = (a) => Math.min(...rects.filter((b) => b !== a)
      .map((b) => Math.hypot(a.cx - b.cx, a.cz - b.cz)));
    const isolated = rects.length > 1 ? rects.filter((a) => gap(a) > 120) : rects;
    const pool = isolated.length ? isolated : rects;
    return pool.reduce((a, b) => (b.cx + b.cz < a.cx + a.cz ? b : a));
  }

  // Deux PNJ face à face sur le court isolé, chacun avec sa raquette, et une
  // balle qu'ils s'échangent en continu (voir updatePair).
  setupPair() {
    for (const p of this.tennisPair) { // anciens joueurs (restart)
      this.game.scene.remove(p.npc.group);
      this.game.npcs = this.game.npcs.filter((n) => n !== p.npc);
    }
    if (this.pairBall) { // balle de l'échange (restart)
      this.game.scene.remove(this.pairBall.mesh);
      this.pairBall.mesh.geometry.dispose();
      this.pairBall = null;
    }
    this.tennisPair = [];
    this.pairT = 0;
    const pl = this.tennisPairCourt();
    if (!pl) return;
    this.pairCourt = pl;
    const t = CONFIG.tennis;
    const cosY = Math.cos(pl.yaw), sinY = Math.sin(pl.yaw);
    for (const side of [-1, 1]) {
      const lz = side * t.pairStandDist; // de part et d'autre du filet
      const px = pl.cx + lz * sinY, pz = pl.cz + lz * cosY;
      const npc = new Npc(this.game.scene, this.game.ground, this.game.colliders, { points: [[px, pz], [px, pz]] },
        1000 + (side > 0 ? 1 : 0), false, t.pairColors[side > 0 ? 1 : 0]);
      npc.state = 'wait'; // il reste sur place : c'est updatePair qui le fait jouer
      npc.group.position.set(px, this.game.ground.heightAt(px, pz), pz);
      npc.group.rotation.y = side > 0 ? pl.yaw + Math.PI : pl.yaw; // face au filet
      const racket = addRacket(npc.humanoid, t.racketColor);
      npc.sound = this.game.sound;
      this.game.npcs.push(npc);
      this.tennisPair.push({
        npc,
        racket,
        base: { pos: racket.position.clone(), rot: racket.rotation.clone() }, // pose de repos
        side,
        swing: 0, // temps restant de son coup de raquette (s)
      });
    }
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(t.ballRadius, 10, 8), this.ballMat);
    mesh.visible = false; // sortie du temps mort avant le 1er service
    this.game.scene.add(mesh);
    this.pairBall = {
      mesh, vel: new THREE.Vector3(), inPlay: false, bounces: 0, life: 0,
      hold: 1.5, lastHit: null,
    };
    console.log('[Tennis] 2 joueurs sur le terrain isolé à ('
      + pl.cx.toFixed(0) + ',' + pl.cz.toFixed(0) + ')');
  }

  // `p` frappe la balle vers son adversaire : la trajectoire est calculée pour
  // que le premier rebond tombe ~1,6 m devant lui (il la renvoie après le rebond).
  pairHit(p) {
    const t = CONFIG.tennis, r = t.ballRadius, b = this.pairBall;
    const other = this.tennisPair.find((o) => o !== p);
    if (!b || !other) return;
    const a = p.npc.group.position, o = other.npc.group.position;
    const from = new THREE.Vector3(a.x, a.y + 1.05, a.z); // hauteur de raquette
    const dx = o.x - from.x, dz = o.z - from.z;
    const D = Math.hypot(dx, dz) || 1;
    const T = Math.min(1.25, Math.max(0.8, D / 14)); // temps de vol jusqu'au rebond
    const vx = Math.max(2, D - 1.6) / T;             // rebond 1,6 m devant l'adversaire
    const vy = (o.y + r - from.y + 0.5 * t.ballGravity * T * T) / T; // au sol à t = T
    b.mesh.position.copy(from);
    b.mesh.visible = true;
    b.vel.set((dx / D) * vx, vy, (dz / D) * vx);
    b.bounces = 0;
    b.life = 0;
    b.inPlay = true;
    b.lastHit = p;
    p.swing = t.swingTime; // animation de la raquette (et du bras)
    this.tennisBounce(0.35, from); // "poc" de raquette (seulement près du court)
  }

  // Échange entre les 2 joueurs : déplacement latéral, coups de raquette, balle
  // (même gravité et mêmes rebonds que la balle du mini-jeu).
  updatePair(delta) {
    const P = this.tennisPair, c = this.pairCourt, b = this.pairBall;
    if (!P || P.length < 2 || !c || !b) return;
    const t = CONFIG.tennis, g = t.ballGravity, r = t.ballRadius;
    const cosY = Math.cos(c.yaw), sinY = Math.sin(c.yaw);
    this.pairT += delta;
    // --- joueurs : petit déplacement latéral le long de la ligne de fond + coup ---
    for (const p of P) {
      const lat = Math.sin(this.pairT * (Math.PI * 2 / 7) + (p.side > 0 ? Math.PI : 0)) * t.pairSway;
      const lz = p.side * t.pairStandDist;
      const x = c.cx + lat * cosY + lz * sinY;
      const z = c.cz - lat * sinY + lz * cosY;
      p.npc.group.position.set(x, this.game.ground.heightAt(x, z), z);
      if (p.swing > 0) p.swing = Math.max(0, p.swing - delta);
      const tt = p.swing > 0 ? 1 - p.swing / t.swingTime : 1;
      const pose = this.racketSwingCurve(tt);
      this.poseRacket(p.racket, p.base, pose, 0.75);
      this.poseRacketArm(p.npc.humanoid, pose);
    }
    if (P.some((p) => p.npc.state === 'dead' || p.npc.hp <= 0)) { // un joueur est tombé
      b.inPlay = false;
      b.mesh.visible = false;
      return;
    }
    if (!b.inPlay) { // temps mort (avant le service, ou ballon perdu) puis on relance
      b.hold -= delta;
      if (b.hold <= 0) this.pairHit(P[0]);
      return;
    }
    b.life += delta;
    b.mesh.visible = true;
    const steps = Math.max(1, Math.ceil(delta / 0.008)); // pas courts : rebonds stables
    const dt = delta / steps;
    for (let s = 0; s < steps && b.inPlay; s++) {
      const pos = b.mesh.position;
      b.vel.y -= g * dt;
      pos.addScaledVector(b.vel, dt);
      // --- rebond sur le sol ---
      const gy = this.game.ground.heightAt(pos.x, pos.z);
      if (pos.y - r <= gy && b.vel.y <= 0) {
        pos.y = gy + r;
        const vyNext = -b.vel.y * t.ballBounceDamping;
        if (b.bounces < t.ballMaxBounces && vyNext >= t.ballMinBounce) {
          b.bounces++;
          b.vel.y = vyNext;
          b.vel.x *= t.ballGroundFriction;
          b.vel.z *= t.ballGroundFriction;
        } else { // balle morte (sortie du court) : temps mort puis nouveau service
          b.vel.set(0, 0, 0);
          b.inPlay = false;
          b.hold = 1.2;
          break;
        }
      }
      // --- le receveur frappe la balle après le rebond ---
      const rec = b.lastHit === P[0] ? P[1] : P[0];
      const rn = rec.npc.group.position;
      const hy = pos.y - rn.y;
      if (b.bounces >= 1 && hy > 0.15 && hy < 2.1
        && Math.hypot(pos.x - rn.x, pos.z - rn.z) < t.pairHitDist) {
        this.pairHit(rec);
      }
    }
    if (b.inPlay && b.life > 4) { // balle qui traîne : on relance l'échange
      b.inPlay = false;
      b.hold = 1;
    }
  }

  // Volume d'un son de balle de tennis : on ne l'entend que sur le terrain
  // concerné — plein volume tant qu'on est sur le court, fondu en s'éloignant,
  // silence au-delà de CONFIG.tennis.soundRange.
  tennisSoundVolume(from) {
    const range = CONFIG.tennis.soundRange;
    const d = this.game.player.group.position.distanceTo(from);
    if (d >= range) return 0;
    return Math.min(1, (range - d) / (0.4 * range));
  }

  // "poc" d'une balle de tennis, joué seulement si le joueur est sur le terrain
  tennisBounce(volume, from) {
    const v = this.tennisSoundVolume(from);
    if (v > 0.001) this.game.sound.bounce(volume * v, 0);
  }

  checkRallyReward() {
    const t = CONFIG.tennis;
    if (this.rally >= t.rallyTarget) {
      this.rally = 0;
      this.game.player.money += t.rallyReward;
      this.game.notice = '🎾 ' + t.rallyTarget + ' échanges de suite ! +' + t.rallyReward + ' €';
      this.game.noticeTimer = 4;
    }
  }

  // Balles en vol : gravité, rebonds sur le sol, renvois PNJ <-> joueur.
  // Rebond réaliste : le 1er rebond ne monte jamais plus haut que la hauteur à
  // laquelle la balle a été émise, chaque rebond suivant est deux fois moins haut
  // que le précédent (restitution √0,5), et après 4 rebonds la balle s'immobilise
  // au sol puis disparaît.
  updateBalls(delta) {
    const t = CONFIG.tennis;
    const r = t.ballRadius;
    // intégration en pas de temps courts : rebond stable même à basse fréquence d'images
    const steps = Math.max(1, Math.ceil(delta / 0.008));
    const dt = delta / steps;
    for (let i = this.balls.length - 1; i >= 0; i--) {
      const b = this.balls[i];
      b.age += delta;
      const p = b.mesh.position;
      let dead = false;
      for (let s = 0; s < steps && !dead; s++) {
        if (b.resting) break; // balle arrêtée au sol : plus rien ne bouge
        const xPrev = p.x, yPrev = p.y, zPrev = p.z;
        b.vel.y -= t.ballGravity * dt; // gravité
        p.addScaledVector(b.vel, dt);
        // franchissement du filet du court : la balle doit passer AU-DESSUS (sinon "dans le filet")
        const net = this.tennisNet;
        if (net && b.owner === 'player' && !b.out) { // seul le coup du joueur doit passer au-dessus du filet
          const cosN = Math.cos(net.yaw), sinN = Math.sin(net.yaw);
          const lzPrev = (xPrev - net.cx) * sinN + (zPrev - net.cz) * cosN - net.lzNet;
          const lzNow = (p.x - net.cx) * sinN + (p.z - net.cz) * cosN - net.lzNet;
          if (lzPrev !== lzNow && lzPrev * lzNow <= 0) { // le plan du filet est franchi
            const f = lzPrev / (lzPrev - lzNow);
            const xC = xPrev + (p.x - xPrev) * f, zC = zPrev + (p.z - zPrev) * f, yC = yPrev + (p.y - yPrev) * f;
            const lxC = (xC - net.cx) * cosN - (zC - net.cz) * sinN;
            if (Math.abs(lxC) <= net.halfW && yC < net.y + 1.0) { // sous le filet = dans le filet
              if (!b.out) { b.out = true; this.rally = 0; }
              this.game.notice = '🎾 dans le filet !';
              this.game.noticeTimer = 2;
              // le filet absorbe la balle : elle retombe presque à la verticale
              p.set(xC, yC, zC);
              b.vel.multiplyScalar(0.15);
              b.vel.y = -Math.abs(b.vel.y);
              this.tennisBounce(0.12, p);
            }
          }
        }
        // --- sol : la balle rebondit (au lieu de disparaître) ---
        const gy = this.game.ground.heightAt(p.x, p.z);
        if (p.y - r <= gy && b.vel.y <= 0) {
          p.y = gy + r; // la balle repose sur le sol (aucune pénétration)
          const impact = -b.vel.y;                     // vitesse d'impact (m/s)
          const vyNext = impact * t.ballBounceDamping;  // vitesse verticale du rebond
          // hauteur (centre de la balle) qu'atteindrait ce rebond au-dessus du sol
          const apex = r + (vyNext * vyNext) / (2 * t.ballGravity);
          const bounces = b.bounces < t.ballMaxBounces
            && vyNext >= t.ballMinBounce
            && apex <= b.bounceCap; // jamais plus haut que la hauteur d'émission de la balle
          if (!b.out) { b.out = true; this.rally = 0; } // balle au sol = échange perdu
          if (bounces) {
            b.bounces++;
            b.vel.y = vyNext;
            b.vel.x *= t.ballGroundFriction; // frottement au contact du sol
            b.vel.z *= t.ballGroundFriction;
            this.tennisBounce(0.05 + 0.16 * Math.min(1, impact / 6), p); // "poc" du rebond
          } else { // 4 rebonds atteints (ou rebond trop faible) : elle arrête de rebondir
            b.vel.set(0, 0, 0);
            b.resting = true;
            this.tennisBounce(0.05 + 0.1 * Math.min(1, impact / 6), p);
            break;
          }
        }
        if (b.out) continue; // balle tombée au sol : plus renvoyable
        if (b.owner === 'player' && this.tennisNpc && this.tennisNpc.hp > 0) {
          const np = this.tennisNpc.group.position;
          if (Math.hypot(p.x - np.x, p.z - np.z) < 1.2 && p.y > np.y - 0.5 && p.y < np.y + 2.1) {
            this.rally++; // touché : le PNJ renvoie LA MEME balle vers le joueur
            this.checkRallyReward();
            const from = np.clone(); from.y += 1.4;
            const target = this.game.player.group.position.clone(); target.y += 1.2;
            // relance à droite ou à gauche du joueur (±50 cm) : il doit se déplacer pour la récupérer
            const dx = target.x - from.x, dz = target.z - from.z;
            const len = Math.hypot(dx, dz) || 1;
            const off = (Math.random() * 2 - 1) * 1.5; // ±1,50 m : le joueur doit se déplacer
            target.x += (-dz / len) * off;
            target.z += (dx / len) * off;
            b.vel.copy(target.sub(from).normalize()).multiplyScalar(t.npcBallSpeed);
            b.vel.y += 3.0;
            b.owner = 'pnj';
            b.age = 0;
            b.bounces = 0; // nouveau coup : les rebonds repartent de zéro
            b.mesh.position.copy(np); b.mesh.position.y += 1.2; // repart de la raquette du PNJ
            b.bounceCap = this.bounceCapAt(p.x, p.y, p.z);
            this.swingNpcRacket(); // coup de raquette du PNJ
          }
        } else if (b.owner === 'pnj' && this.game.player.alive) {
          const pp = this.game.player.group.position;
          if (Math.hypot(p.x - pp.x, p.z - pp.z) < 0.9 && p.y > pp.y - 0.5 && p.y < pp.y + 2) {
            this.rally++; // le joueur renvoie automatiquement LA MEME balle vers le PNJ
            this.checkRallyReward();
            const target = this.tennisNpc.group.position.clone(); target.y += 1.3;
            b.vel.copy(target.sub(this.game.camera.position).normalize()).multiplyScalar(t.ballSpeed);
            b.vel.y += 2.6; // lob : repasse au-dessus du filet et retombe sur le PNJ
            b.owner = 'player';
            b.age = 0;
            b.bounces = 0;
            b.mesh.position.copy(this.game.camera.position);
            b.bounceCap = this.bounceCapAt(p.x, p.y, p.z);
            this.swingRacket(); // le joueur renvoie la balle d'un coup de raquette
          }
        }
      }
      if (!dead && b.resting) { // balle immobile : elle reste un instant au sol puis disparaît
        b.restT += delta;
        if (b.restT > t.ballRestTime) dead = true;
      }
      if (!dead && b.age > 8) dead = true;
      if (dead) {
        this.game.scene.remove(b.mesh);
        b.mesh.geometry.dispose(); // la balle ne revient pas : on libère sa géométrie
        this.balls.splice(i, 1);
      }
    }
  }

  // Hauteur maximale du 1er rebond d'une balle émise à (x, y, z) : la hauteur de
  // son point d'émission au-dessus du sol (plafonnée par CONFIG.tennis.ballMaxBounceHeight)
  bounceCapAt(x, y, z) {
    const t = CONFIG.tennis;
    return Math.min(t.ballMaxBounceHeight, Math.max(0.1, y - this.game.ground.heightAt(x, z)));
  }
}
