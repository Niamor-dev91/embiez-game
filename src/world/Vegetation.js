import * as THREE from 'three';

import { CONFIG } from '../config.js';
import { mulberry32 } from '../utils/random.js';
import osmData from './data/embiez-osm.js';

// Végétation de l'île : des pins (tronc + deux cônes) plantés dans les
// polygones de forêt OSM (landuse=forest + natural=wood, ways et relations)
// et sur les arbres individuels OSM (natural=tree / tree_row).
// Rendu en InstancedMesh (un tronc + deux cônes pour tous les pins).
//
// CONTRAINTE : aucun arbre sur une route, dans un bâtiment (ou la chapelle,
// un parking/une plage/un terrain de sport) ni dans l'eau. Une grille
// d'exclusion (cellules de 4 m) est calculée une fois au chargement.

// Test point-dans-polygone (ray casting)
function pointInPolygon(x, z, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, zi] = pts[i];
    const [xj, zj] = pts[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

// Aire d'un polygone (formule du shoelace)
function polygonArea(pts) {
  let a = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    a += pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1];
  }
  return Math.abs(a / 2);
}

// Distance point -> polyligne (0 si le point est sur la ligne)
function distToPolyline(x, z, pts) {
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const ax = pts[i][0], az = pts[i][1], bx = pts[i + 1][0], bz = pts[i + 1][1];
    const abx = bx - ax, abz = bz - az;
    const L2 = abx * abx + abz * abz;
    let t = L2 > 0 ? ((x - ax) * abx + (z - az) * abz) / L2 : 0;
    t = Math.max(0, Math.min(1, t));
    best = Math.min(best, Math.hypot(x - (ax + abx * t), z - (az + abz * t)));
  }
  return best;
}

// Distance point -> contour du polygone (négative si le point est dedans)
function distToPolygon(x, z, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, zi] = pts[i], [xj, zj] = pts[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  if (inside) return -1;
  return distToPolyline(x, z, pts);
}

export class Vegetation {

  constructor(scene, terrain) {
    this.scene = scene;
    this.terrain = terrain;
    this.pins = [];
    this.colliders = []; // boîtes de collision des troncs (joueur/PNJ/véhicules)
    this.buildExclusionGrid();
    this.collectPins();
    this.createMeshes();
    this.createVines();
  }

  // Rang de vignes 3D dans chaque polygone OSM landuse=vineyard :
  // direction des rangs = plus grand côté du polygone, pieds de vigne
  // espacés sur chaque rang. Jamais sur une route / un bâtiment / l'eau
  // (grille d'exclusion) ni dans une forêt.
  createVines() {
    const v = CONFIG.props.vine;
    const vineyards = (osmData.surfaces || []).filter((s) => s.kind === 'vineyard');
    if (!vineyards.length) return;

    const plants = []; // { x, z, y }
    for (const vy of vineyards) {
      const pts = vy.points;
      // centroïde + bbox
      let cx = 0, cz = 0, minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const [x, z] of pts) {
        cx += x; cz += z;
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
      }
      cx /= pts.length; cz /= pts.length;
      // direction des rangs = plus grand côté du polygone
      let best = null, bestL = -1;
      for (let i = 0; i < pts.length - 1; i++) {
        const L = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
        if (L > bestL) { bestL = L; best = [pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]]; }
      }
      const rl = Math.hypot(best[0], best[1]) || 1;
      const dir = [best[0] / rl, best[1] / rl];      // le long des rangs
      const perp = [-dir[1], dir[0]];                 // entre les rangs
      const R = Math.hypot(maxX - minX, maxZ - minZ) / 2 + v.rowSpacing;
      let count = 0;
      for (let t = -R; t <= R && count < v.maxPerVineyard; t += v.rowSpacing) {
        // ligne de rang : P = centre + perp * t, direction dir
        const px = cx + perp[0] * t, pz = cz + perp[1] * t;
        // intersections avec les arêtes du polygone -> paramètres s triés
        const ts = [];
        for (let i = 0; i < pts.length - 1; i++) {
          const ax = pts[i][0], az = pts[i][1], bx = pts[i + 1][0], bz = pts[i + 1][1];
          const ex = bx - ax, ez = bz - az;
          const denom = dir[0] * ez - dir[1] * ex;
          if (Math.abs(denom) < 1e-9) continue;
          const s = ((ax - px) * ez - (az - pz) * ex) / denom;
          const u = ((ax - px) * dir[1] - (az - pz) * dir[0]) / denom;
          if (u >= 0 && u <= 1 && Math.abs(s) <= R) ts.push(s);
        }
        ts.sort((a, b) => a - b);
        for (let k = 0; k + 1 < ts.length && count < v.maxPerVineyard; k += 2) {
          for (let s = ts[k]; s <= ts[k + 1] && count < v.maxPerVineyard; s += v.plantSpacing) {
            const x = px + dir[0] * s, z = pz + dir[1] * s;
            if (!pointInPolygon(x, z, pts)) continue;
            if (!this.allowedVine(x, z)) continue; // pas sur route/bâtiment/eau (mais OK dans la vigne)
            let inForest = false;
            for (const f of osmData.forests) if (pointInPolygon(x, z, f.points)) { inForest = true; break; }
            if (inForest) continue;
            plants.push({ x, z, y: this.terrain.heightAt(x, z) });
            count++;
          }
        }
      }
      console.log('[Vegetation] vigne à (' + cx.toFixed(0) + ',' + cz.toFixed(0) + ') :', count, 'pieds');
    }
    if (!plants.length) return;
    const n = plants.length;
    const trunkMesh = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.03, 0.05, 0.5, 5),
      new THREE.MeshLambertMaterial({ color: v.trunkColor }),
      n
    );
    const bushMesh = new THREE.InstancedMesh(
      new THREE.ConeGeometry(v.bushR, v.bushH, 6),
      new THREE.MeshLambertMaterial({ color: v.bushColor, flatShading: true }),
      n
    );
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const rand = mulberry32(777);
    const e = new THREE.Euler();
    const vv = new THREE.Vector3();
    const s = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      const p = plants[i];
      if (p.y <= 0.5) continue;
      const scale = 0.85 + rand() * 0.4;
      e.set(0, rand() * Math.PI * 2, 0);
      q.setFromEuler(e);
      s.set(scale, scale, scale);
      vv.set(p.x, p.y + 0.25 * scale, p.z);
      m.compose(vv, q, s);
      trunkMesh.setMatrixAt(i, m);
      vv.set(p.x, p.y + (0.5 + v.bushH / 2) * scale, p.z);
      m.compose(vv, q, s);
      bushMesh.setMatrixAt(i, m);
    }
    this.scene.add(trunkMesh, bushMesh);
    console.log('[Vegetation] vignes :', n, 'pieds au total');
  }

  // Grille d'exclusion (cellules de 4 m sur la fenêtre 2000 m) :
  // - this.blocked : interdit aux pins (eau, route, bâtiment, surface aménagée
  //   y compris vignes, chapelle)
  // - this.blockedNoSurf : interdit aux pieds de vigne (idem MAIS sans les
  //   surfaces : une vigne est une surface, ses pieds doivent pouvoir pousser)
  buildExclusionGrid() {
    const CELL = 4;
    const N = Math.ceil(2000 / CELL); // 500
    const half = 1000;
    this.gridCell = CELL;
    this.gridN = N;
    this.blocked = new Uint8Array(N * N);
    this.blockedNoSurf = new Uint8Array(N * N);
    const cellOf = (v) => Math.floor((v + half) / CELL);
    const idx = (cx, cz) => cx * N + cz;
    const mark = (x, z, radius, arr, bit) => {
      const cx = cellOf(x), cz = cellOf(z);
      const r = Math.ceil(radius / CELL);
      for (let i = Math.max(0, cx - r); i <= Math.min(N - 1, cx + r); i++) {
        for (let j = Math.max(0, cz - r); j <= Math.min(N - 1, cz + r); j++) {
          const px = -half + (i + 0.5) * CELL, pz = -half + (j + 0.5) * CELL;
          if (Math.hypot(px - x, pz - z) <= radius) arr[idx(i, j)] |= bit;
        }
      }
    };

    // marge de sécurité de la grille : un pin peut être à cette distance du
    // centre de sa cellule (demi-diagonale) -> on bloque toujours avec cette marge en plus
    const GRID_MARGIN = CELL * 0.75; // ~3 m > demi-diagonale (2,83 m)
    // eau : on bloque toute cellule dont un échantillon (centre + 3x3) est sous le niveau de la mer
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < N; j++) {
        let wet = false;
        for (let a = 0; a < 3 && !wet; a++) {
          for (let b = 0; b < 3 && !wet; b++) {
            const x = -half + i * CELL + a * CELL / 2, z = -half + j * CELL + b * CELL / 2;
            if (this.terrain.heightAt(x, z) <= 0.5) wet = true;
          }
        }
        if (wet) { this.blocked[idx(i, j)] |= 1; this.blockedNoSurf[idx(i, j)] |= 1; }
      }
    }
    // routes : interdit dans la demi-largeur + 2,5 m ; "proche" à moins de 22 m
    const markRoad = (points, width) => {
      for (let i = 0; i < points.length - 1; i++) {
        const [x0, z0] = points[i], [x1, z1] = points[i + 1];
        const L = Math.hypot(x1 - x0, z1 - z0);
        const n = Math.max(1, Math.ceil(L / 6)); // densifié à ~6 m
        for (let k = 0; k <= n; k++) {
          const x = x0 + (x1 - x0) * (k / n), z = z0 + (z1 - z0) * (k / n);
          mark(x, z, width / 2 + 2.5 + GRID_MARGIN, this.blocked, 1);      // interdit (pins)
          mark(x, z, width / 2 + 2.5 + GRID_MARGIN, this.blockedNoSurf, 1); // interdit (vignes)
        }
      }
    };
    for (const r of osmData.roads) markRoad(r.points, r.width || 3);

    // bâtiments + surfaces aménagées (parkings, plages, terrains, marina...) :
    // interdit à l'intérieur + 2 m, "proche" à moins de 15 m
    const markPoly = (pts, withSurf) => {
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const [x, z] of pts) {
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
      }
      const c0x = Math.max(0, cellOf(minX - 15)), c1x = Math.min(N - 1, cellOf(maxX + 15));
      const c0z = Math.max(0, cellOf(minZ - 15)), c1z = Math.min(N - 1, cellOf(maxZ + 15));
      for (let i = c0x; i <= c1x; i++) {
        for (let j = c0z; j <= c1z; j++) {
          const x = -half + (i + 0.5) * CELL, z = -half + (j + 0.5) * CELL;
          const d = distToPolygon(x, z, pts);
          if (d < 2 + GRID_MARGIN) {
            this.blocked[idx(i, j)] |= 1;
            if (withSurf) this.blockedNoSurf[idx(i, j)] |= 1;
          }
        }
      }
    };
    for (const b of osmData.buildings) if (b.points) markPoly(b.points, true);
    for (const s of osmData.surfaces) if (s.points) markPoly(s.points, s.kind !== 'vineyard'); // les vignes laissent pousser leurs pieds
    // chapelle Sainte-Cécile (posée en dur, hors données OSM bâtiments)
    {
      const c = CONFIG.chapel;
      const pts = [[-c.w / 2, -c.d / 2], [c.w / 2, -c.d / 2], [c.w / 2, c.d / 2], [-c.w / 2, c.d / 2]]
        .map(([lx, lz]) => [c.x + lx * Math.cos(c.yaw) + lz * Math.sin(c.yaw), c.z - lx * Math.sin(c.yaw) + lz * Math.cos(c.yaw)]);
      markPoly(pts, true); // la chapelle bloque aussi les vignes
    }
    // tour de la Marine (posée en dur, hors données OSM bâtiments) : disque dégagé
    {
      const t = CONFIG.tower;
      const pts = [];
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        pts.push([t.x + Math.sin(a) * (t.socle.rBottom + 2.5), t.z + Math.cos(a) * (t.socle.rBottom + 2.5)]);
      }
      markPoly(pts, true); // aucun arbre sur la tour
    }
    this.gridHalf = half;
  }

  // Un pin est autorisé ici si sa cellule n'est pas interdite
  // (ni eau, ni route, ni bâtiment/surface, ni chapelle) — plus un test
  // exact de hauteur au point même (l'eau n'est pas parfaitement capturée
  // par la grille près du trait de côte)
  allowed(x, z) {
    if (this.terrain.heightAt(x, z) <= 0.5) return false; // jamais dans l'eau
    const i = Math.floor((x + this.gridHalf) / this.gridCell);
    const j = Math.floor((z + this.gridHalf) / this.gridCell);
    if (i < 0 || j < 0 || i >= this.gridN || j >= this.gridN) return false;
    return (this.blocked[i * this.gridN + j] & 1) === 0;
  }

  // Idem pour les pieds de vigne, mais sans le blocage des surfaces
  // (une vigne est une surface aménagée)
  allowedVine(x, z) {
    if (this.terrain.heightAt(x, z) <= 0.5) return false; // jamais dans l'eau
    const i = Math.floor((x + this.gridHalf) / this.gridCell);
    const j = Math.floor((z + this.gridHalf) / this.gridCell);
    if (i < 0 || j < 0 || i >= this.gridN || j >= this.gridN) return false;
    return (this.blockedNoSurf[i * this.gridN + j] & 1) === 0;
  }

  // Arbres OSM + pins procéduraux dans les forêts (en évitant eau/routes/bâtiments)
  collectPins() {
    const p = CONFIG.props;
    for (const t of osmData.trees) {
      if (this.allowed(t.x, t.z)) this.pins.push({ x: t.x, z: t.z });
    }

    const rand = mulberry32(42);
    let remaining = p.treeMax;
    for (const forest of osmData.forests) {
      const pts = forest.points;
      const area = polygonArea(pts);
      let count = Math.min(Math.round(area * p.treeDensity), remaining);
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const [x, z] of pts) {
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
      }
      let attempts = 0;
      while (count > 0 && attempts < count * 30) {
        attempts++;
        const x = minX + rand() * (maxX - minX);
        const z = minZ + rand() * (maxZ - minZ);
        if (!pointInPolygon(x, z, pts)) continue;
        if (!this.allowed(x, z)) continue; // pas sur route / bâtiment / eau
        this.pins.push({ x, z });
        count--;
        remaining--;
      }
    }
    console.log('[Vegetation] pins :', this.pins.length,
      '(forêts OSM :', osmData.forests.length, ', arbres OSM :', osmData.trees.length + ')');
  }

  createMeshes() {
    const p = CONFIG.props;
    const n = this.pins.length;
    if (n === 0) return;

    const trunkMesh = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.12, 0.18, 1.6, 5),
      new THREE.MeshLambertMaterial({ color: p.trunkColor }),
      n
    );
    const cone1Mesh = new THREE.InstancedMesh(
      new THREE.ConeGeometry(1.7, 3.5, 6),
      new THREE.MeshLambertMaterial({ color: p.pineColor, flatShading: true }),
      n
    );
    const cone2Mesh = new THREE.InstancedMesh(
      new THREE.ConeGeometry(1.15, 2.8, 6),
      new THREE.MeshLambertMaterial({ color: p.pineColor, flatShading: true }),
      n
    );

    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const v = new THREE.Vector3();
    const s = new THREE.Vector3();
    const rand = mulberry32(1234);

    for (let i = 0; i < n; i++) {
      const pin = this.pins[i];
      const x = pin.x, z = pin.z;
      const y = this.terrain.heightAt(x, z);
      if (y < 0.5) continue; // pas de pin dans l'eau
      // le tronc est solide : petite boîte carrée (approximation du cylindre)
      // maxY = haut du pin (~7 m) : au-dessus, plus de collision (vol)
      this.colliders.push({ cx: x, cz: z, w: p.trunkColliderSize, d: p.trunkColliderSize, yaw: 0, maxY: y + 7 });
      const scale = 0.8 + rand() * 0.5;
      e.set(0, rand() * Math.PI * 2, 0);
      q.setFromEuler(e);
      s.set(scale, scale, scale);

      v.set(x, y + 0.8 * scale, z);
      m.compose(v, q, s);
      trunkMesh.setMatrixAt(i, m);

      v.set(x, y + (1.2 + 1.75) * scale, z);
      m.compose(v, q, s);
      cone1Mesh.setMatrixAt(i, m);

      v.set(x, y + (1.2 + 3.5 - 0.6 + 1.4) * scale, z);
      m.compose(v, q, s);
      cone2Mesh.setMatrixAt(i, m);
    }

    this.scene.add(trunkMesh, cone1Mesh, cone2Mesh);
  }
}
