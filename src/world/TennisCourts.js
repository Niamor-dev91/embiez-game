import * as THREE from 'three';

import { CONFIG } from '../config.js';
import osmData from './data/embiez-osm.js';
import { addOutline } from '../utils/Outline.js';

// Terrains de tennis du Racket Club Île-des-Embiez (OSM : leisure=pitch + sport=tennis).
// Chaque polygone OSM = un plateau en acrylique ; on y trace une grille de courts
// (lignes blanches + filet + poteaux) et on entoure le plateau d'une clôture grillagée.

let fenceTexBase = null;
function fenceTexture(repeatX, repeatY) {
  if (!fenceTexBase) {
    const cv = document.createElement('canvas');
    cv.width = 64; cv.height = 64;
    const ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, 64, 64);
    ctx.strokeStyle = '#2c2c34';
    ctx.lineWidth = 2;
    for (let i = 0; i <= 64; i += 16) {
      ctx.beginPath(); ctx.moveTo(i + 0.5, 0); ctx.lineTo(i + 0.5, 64); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i + 0.5); ctx.lineTo(64, i + 0.5); ctx.stroke();
    }
    fenceTexBase = new THREE.CanvasTexture(cv);
    fenceTexBase.wrapS = fenceTexBase.wrapT = THREE.RepeatWrapping;
  }
  const t = fenceTexBase.clone();
  t.needsUpdate = true;
  t.repeat.set(repeatX, repeatY);
  return t;
}

// Maillage carré du filet (transparent entre les cordes : c'est un vrai filet)
let netTexBase = null;
function netTexture(repeatX, repeatY) {
  if (!netTexBase) {
    const cv = document.createElement('canvas');
    cv.width = 16; cv.height = 16;
    const ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, 16, 16);
    ctx.strokeStyle = '#1b1b22';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(1, 1, 14, 14); // maille : les bords se raccordent d'un carreau à l'autre
    netTexBase = new THREE.CanvasTexture(cv);
    netTexBase.wrapS = netTexBase.wrapT = THREE.RepeatWrapping;
  }
  const t = netTexBase.clone();
  t.needsUpdate = true;
  t.repeat.set(repeatX, repeatY);
  return t;
}

// Panneau de grillage (clôture) ou de filet, transparent entre les mailles
function meshPane(w, h, tex) {
  return new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshLambertMaterial({ map: tex, transparent: true, alphaTest: 0.35, side: THREE.DoubleSide, color: 0xbfc4cc })
  );
}

export class TennisCourts {

  constructor(scene, terrain) {
    this.scene = scene;
    this.terrain = terrain;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.rects = []; // {cx, cz, yaw, W, L} des plateaux (pour contains)
    this.colliders = []; // OBB des grillages (porte exclue) -> resolveCollisions (joueur + PNJ)
    this.plateaux = []; // {x, z, r} : zones de tennis à éviter (champ des chevaux)
    const plateaux = (osmData.surfaces || []).filter((s) => s.kind === 'pitch' && s.sport === 'tennis');
    let n = 0;
    for (const p of plateaux) n += this.buildPlateau(p.points);
    console.log('[Tennis] plateaux posés : ' + plateaux.length + ' | courts tracés : ' + n);
  }

  // Un polygone OSM (rectangle orienté) -> dalle + courts + filets + clôture.
  // Renvoie le nombre de courts tracés.
  buildPlateau(rawPts) {
    const t = CONFIG.tennis;
    const pts = rawPts.slice(0, -1); // le dernier point répète le premier
    let cx = 0, cz = 0;
    for (const [x, z] of pts) { cx += x; cz += z; }
    cx /= pts.length; cz /= pts.length;
    // plus long côté = longueur L du plateau, son orientation = yaw
    let L = 0, bi = 0;
    for (let i = 0; i < pts.length; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[(i + 1) % pts.length];
      const d = Math.hypot(bx - ax, bz - az);
      if (d > L) { L = d; bi = i; }
    }
    const [ax, az] = pts[bi], [bx, bz] = pts[(bi + 1) % pts.length];
    const yaw = Math.atan2(bx - ax, bz - az);
    // largeur = aire (shoelace) / L
    let area = 0;
    for (let i = 0; i < pts.length; i++) {
      const [x1, z1] = pts[i], [x2, z2] = pts[(i + 1) % pts.length];
      area += x1 * z2 - x2 * z1;
    }
    const W = Math.abs(area) / 2 / L;
    // dalle posée à la hauteur moyenne du sol aux coins
    let y = 0;
    for (const [x, z] of pts) y += this.terrain.heightAt(x, z);
    y = y / pts.length + 0.12;
    this.rects.push({ cx, cz, yaw, W, L, y }); // y = dessus de la dalle (hauteur du filet)

    const g = new THREE.Group();
    g.position.set(cx, y, cz);
    g.rotation.y = yaw;
    this.group.add(g);
    const mat = (c) => new THREE.MeshLambertMaterial({ color: c });

    // --- dalle autour du court : vert clair ---
    const dalle = new THREE.Mesh(new THREE.BoxGeometry(W + 0.8, 0.12, L + 0.8), mat(t.surround)); // marge : couvre le vert OSM peint dessous
    dalle.position.y = -0.06; // dessus de la dalle = y local 0
    g.add(dalle);
    addOutline(dalle, CONFIG.props.outlineScale, CONFIG.props.outlineColor);

    // --- grille de courts (cellules centrées dans le plateau) ---
    const nx = Math.max(1, Math.floor((L + 1) / t.cellL)); // le long de z
    const ny = Math.max(1, Math.floor((W + 1) / t.cellW)); // le long de x
    const cl = t.courtL, cw = t.courtW; // 23,77 x 10,97 m (double)
    const svc = 6.4; // ligne de service à 6,40 m du fond
    let n = 0;
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < ny; j++) {
        const lx = -((ny - 1) * t.cellW) / 2 + j * t.cellW;
        const lz = -((nx - 1) * t.cellL) / 2 + i * t.cellL;
        const cg = new THREE.Group();
        cg.position.set(lx, 0, lz);
        g.add(cg);
        // surface du court : vert foncé (le pourtour de la dalle reste vert clair)
        const court = new THREE.Mesh(new THREE.BoxGeometry(cw + 1, 0.012, cl + 1), mat(t.court));
        court.position.y = 0.004; // dessous sous la dalle, dessus juste sous les lignes
        cg.add(court);
        const line = mat(t.line);
        const mk = (w, d, x, z) => {
          const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.012, d), line);
          m.position.set(x, 0.006, z);
          cg.add(m);
        };
        mk(cw, 0.12, 0, -cl / 2); // lignes de fond
        mk(cw, 0.12, 0, cl / 2);
        mk(0.12, cl, -cw / 2, 0); // lignes de côté (double)
        mk(0.12, cl, cw / 2, 0);
        mk(cw, 0.12, 0, -cl / 2 + svc); // lignes de service
        mk(cw, 0.12, 0, cl / 2 - svc);
        mk(0.12, cl - 2 * svc, 0, 0); // ligne centrale de service
        // filet + poteaux (poteaux à 0,914 m à l'extérieur des lignes de double)
        const netW = cw + 2 * 0.914;
        for (const s of [-1, 1]) {
          const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.07, 8), mat(t.pole));
          pole.position.set(s * (cw / 2 + 0.914), 0.535, 0);
          cg.add(pole);
        }
        // filet : un vrai maillage (transparent entre les cordes) sous la bande blanche
        const netH = 0.914 - 0.08;
        const net = meshPane(netW, netH, netTexture(netW / t.netMesh, netH / t.netMesh));
        net.material.color.setHex(0xffffff); // le filet garde la couleur de ses cordes
        net.position.set(0, netH / 2, 0);
        cg.add(net);
        const tape = new THREE.Mesh(new THREE.BoxGeometry(netW, 0.08, 0.04), line); // bande blanche en haut
        tape.position.set(0, 0.874, 0);
        cg.add(tape);
        n++;
      }
    }

    // --- clôture grillagée autour du plateau (marge 1,5 m) + PORTE ---
    const m = 1.5, fh = t.fenceHeight;
    const fw = W + 2 * m, fd = L + 2 * m;
    const gp = t.gateWidth; // largeur de la porte (m)
    // Côté de la porte : le milieu de côté le plus proche d'un chemin OSM
    const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
    const toWorld = (lx, lz) => ({ x: cx + lx * cosY + lz * sinY, z: cz - lx * sinY + lz * cosY });
    const sideMids = [
      { lx: 0, lz: -fd / 2 }, { lx: 0, lz: fd / 2 },
      { lx: -fw / 2, lz: 0 }, { lx: fw / 2, lz: 0 },
    ];
    let gateSide = sideMids[0], gateD = 1e9;
    for (const s of sideMids) {
      const wpt = toWorld(s.lx, s.lz);
      for (const r of osmData.roads) {
        for (const [rx, rz] of r.points) {
          const d = Math.hypot(wpt.x - rx, wpt.z - rz);
          if (d < gateD) { gateD = d; gateSide = s; }
        }
      }
    }
    const fencePane = (len, lx, lz, alongX) => {
      const pane = meshPane(len, fh, fenceTexture(len / 2, fh / 2));
      pane.position.set(lx, fh / 2, lz);
      if (!alongX) pane.rotation.y = Math.PI / 2;
      g.add(pane);
    };
    // Collider OBB (monde) pour un segment de grillage — resolveCollisions gère les yaw
    const addCollider = (lx, lz, segLen, alongX) => {
      const wpt = toWorld(lx, lz);
      this.colliders.push({ cx: wpt.x, cz: wpt.z, w: alongX ? segLen : 0.3, d: alongX ? 0.3 : segLen, yaw });
    };
    const sides = [
      { lx: 0, lz: -fd / 2, len: fw, alongX: true },
      { lx: 0, lz: fd / 2, len: fw, alongX: true },
      { lx: -fw / 2, lz: 0, len: fd, alongX: false },
      { lx: fw / 2, lz: 0, len: fd, alongX: false },
    ];
    for (const s of sides) {
      const isGate = s.lx === gateSide.lx && s.lz === gateSide.lz;
      if (!isGate) {
        fencePane(s.len, s.lx, s.lz, s.alongX);
        addCollider(s.lx, s.lz, s.len, s.alongX);
      } else {
        // porte au milieu du côté : 2 panneaux + 2 colliders de part et d'autre
        const seg = (s.len - gp) / 2;
        const off = gp / 2 + seg / 2;
        if (s.alongX) {
          fencePane(seg, s.lx - off, s.lz, true);
          fencePane(seg, s.lx + off, s.lz, true);
          addCollider(s.lx - off, s.lz, seg, true);
          addCollider(s.lx + off, s.lz, seg, true);
        } else {
          fencePane(seg, s.lx, s.lz - off, false);
          fencePane(seg, s.lx, s.lz + off, false);
          addCollider(s.lx, s.lz - off, seg, false);
          addCollider(s.lx, s.lz + off, seg, false);
        }
        // PORTE : 2 battants ouverts vers l'extérieur (aucun panneau en travers de
        // l'ouverture) => l'accès est visuellement libre, on ne traverse plus le grillage
        const outX = s.alongX ? 0 : Math.sign(s.lx); // normale extérieure du côté
        const outZ = s.alongX ? Math.sign(s.lz) : 0;
        const openAngle = 1.75; // ~100° : battant rabattu contre l'extérieur
        for (const sgn of [-1, 1]) {
          const hx = s.alongX ? s.lx + sgn * gp / 2 : s.lx; // poteau charnière
          const hz = s.alongX ? s.lz : s.lz + sgn * gp / 2;
          const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, fh + 0.1, 8), mat(t.fence));
          pole.position.set(hx, (fh + 0.1) / 2, hz);
          g.add(pole);
          // direction du battant fermé (du poteau vers le milieu de l'ouverture), puis ouverte
          const clx = s.alongX ? -sgn : 0, clz = s.alongX ? 0 : -sgn;
          let dx = clx * Math.cos(openAngle) + outX * Math.sin(openAngle);
          let dz = clz * Math.cos(openAngle) + outZ * Math.sin(openAngle);
          const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
          const leafW = gp / 2;
          const leaf = meshPane(leafW, fh, fenceTexture(leafW / 2, fh / 2));
          leaf.position.set(hx + dx * leafW / 2, fh / 2, hz + dz * leafW / 2);
          leaf.rotation.y = Math.atan2(-dz, dx); // largeur du panneau le long de (dx, dz)
          g.add(leaf);
        }
      }
    }
    // poteaux de clôture aux coins et milieux de côtés
    const poleMat = mat(t.fence);
    for (const [px, pz] of [
      [-fw / 2, -fd / 2], [fw / 2, -fd / 2], [-fw / 2, fd / 2], [fw / 2, fd / 2],
      [0, -fd / 2], [0, fd / 2], [-fw / 2, 0], [fw / 2, 0],
    ]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, fh, 6), poleMat);
      pole.position.set(px, fh / 2, pz);
      g.add(pole);
    }
    this.plateaux.push({ x: cx, z: cz, r: Math.max(L, W) / 2 + 6 }); // zone à éviter (chevaux)
    return n;
  }

  // true si (x, z) est dans un des plateaux (clôture comprise, marge 1,5 m)
  contains(x, z) {
    for (const r of this.rects) {
      const cosY = Math.cos(r.yaw), sinY = Math.sin(r.yaw);
      const dx = x - r.cx, dz = z - r.cz;
      const lx = dx * cosY - dz * sinY;
      const lz = dx * sinY + dz * cosY;
      if (Math.abs(lx) <= r.W / 2 + 1.5 && Math.abs(lz) <= r.L / 2 + 1.5) return true;
    }
    return false;
  }
}
