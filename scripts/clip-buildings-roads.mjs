// Découpe les bâtiments qui empiètent sur les routes bitume :
// pour chaque bâtiment (OBB cx/cz/w/d/yaw), on le recoupe contre chaque couloir de
// route asphalt (segment + demi-largeur + 1 m de marge), en gardant le côté où se
// trouve le bâtiment. L'OBB du polygone résultant est recalculé (même yaw).
// -> les bâtiments restent à au moins 1 m de la route, rendu et collisions suivent
//    automatiquement (Buildings.js lit cx/cz/w/d/yaw).
//
// Usage : node scripts/clip-buildings-roads.mjs  (après build-embiez-roads-osm.mjs)

import { writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT_FILE = join(root, 'src', 'world', 'data', 'embiez-osm.js');
const MARGIN = 1; // m : distance minimale bâtiment <-> route

const mod = await import(pathToFileURL(OUT_FILE).href);
const data = mod.default;
const roads = data.roads.filter((r) => r.kind === 'asphalt' && r.paint === true);
console.log('routes bitume :', roads.length, '| bâtiments :', data.buildings.length);

function cornersOf(b) {
  const c = Math.cos(b.yaw), s = Math.sin(b.yaw);
  return [[-b.w / 2, -b.d / 2], [b.w / 2, -b.d / 2], [b.w / 2, b.d / 2], [-b.w / 2, b.d / 2]]
    .map(([lx, lz]) => [b.cx + lx * c + lz * s, b.cz - lx * s + lz * c]);
}
function distToSeg(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const L2 = dx * dx + dz * dz;
  let t = L2 > 0 ? ((px - ax) * dx + (pz - az) * dz) / L2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
}
// clip du polygone (liste [x,z]) par le demi-plan "v >= r" (repère segment : u le long, v perpendiculaire)
function clipHalfPlane(pts, a, dir, n, r, keepAbove) {
  const f = (p) => (p[0] - a[0]) * n[0] + (p[1] - a[1]) * n[1]; // v du point
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    const fp = f(p), fq = f(q);
    const pin = keepAbove ? fp >= r : fp <= r;
    const qin = keepAbove ? fq >= r : fq <= r;
    if (pin) out.push(p);
    if (pin !== qin) {
      const t = (r - fp) / (fq - fp);
      out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
    }
  }
  return out;
}

let clippedCount = 0, dropped = 0;
const newBuildings = [];
for (const b of data.buildings) {
  // rectangle du bâtiment dans SON repère local (x = largeur, z = profondeur)
  let lx0 = -b.w / 2, lx1 = b.w / 2, lz0 = -b.d / 2, lz1 = b.d / 2;
  const c0 = Math.cos(b.yaw), s0 = Math.sin(b.yaw);
  const toLocal = (wx, wz) => [ (wx - b.cx) * c0 - (wz - b.cz) * s0, (wx - b.cx) * s0 + (wz - b.cz) * c0 ];
  const toWorld = (lx, lz) => [ b.cx + lx * c0 + lz * s0, b.cz - lx * s0 + lz * c0 ];
  let dead = false;
  for (const road of roads) {
    const r = (road.width || 4.5) / 2 + MARGIN;
    const rp = road.points;
    for (let i = 0; i < rp.length - 1 && !dead; i++) {
      const [ax, az] = rp[i], [bx, bz] = rp[i + 1];
      // segment en local
      const [lax, laz] = toLocal(ax, az);
      const [lbx, lbz] = toLocal(bx, bz);
      const L = Math.hypot(lbx - lax, lbz - laz);
      if (L < 0.01) continue;
      const dx = (lbx - lax) / L, dz = (lbz - laz) / L;
      const nx = -dz, nz = dx; // normale du couloir en local
      const corners = [[lx0, lz0], [lx1, lz0], [lx1, lz1], [lx0, lz1]];
      const vs = corners.map(([px, pz]) => (px - lax) * nx + (pz - laz) * nz);
      const us = corners.map(([px, pz]) => (px - lax) * dx + (pz - laz) * dz);
      const minV = Math.min(...vs), maxV = Math.max(...vs);
      const minU = Math.min(...us), maxU = Math.max(...us);
      if (maxU < -r || minU > L + r) continue; // hors des extrémités (capuchons)
      const cv = -lax * nx - laz * nz; // v du centre local (origine)
      let delta;
      if (cv >= 0) { delta = r - minV; if (delta <= 0) continue; } // garder v >= r
      else { delta = maxV + r; if (delta <= 0) continue; }           // garder v <= -r (maxV ramené à -r)
      // coupe selon l'axe dominant de la normale, côté route
      const axisX = Math.abs(nx) >= Math.abs(nz);
      const d = axisX ? delta / Math.abs(nx) : delta / Math.abs(nz);
      const px0 = lx0, px1 = lx1, pz0 = lz0, pz1 = lz1; // avant coupe
      if (axisX) { if (nx > 0) lx0 += d; else lx1 -= d; }
      else { if (nz > 0) lz0 += d; else lz1 -= d; }
      if (lx1 - lx0 < 1.5 || lz1 - lz0 < 1.5) {
        // grand bâtiment (ex. grosse maison) : on le DÉCALE plutôt que de le supprimer
        if (px1 - px0 > 0 && pz1 - pz0 > 0 && (px1 - px0) * (pz1 - pz0) > 100) {
          lx0 = px0; lx1 = px1; lz0 = pz0; lz1 = pz1; // annule la coupe
          if (axisX) { const sh = d * Math.sign(nx); lx0 += sh; lx1 += sh; }
          else { const sh = d * Math.sign(nz); lz0 += sh; lz1 += sh; }
        }
        if (lx1 - lx0 < 1.5 || lz1 - lz0 < 1.5) { dead = true; break; }
      }
    }
  }
  if (dead) { dropped++; continue; }
  const w2 = lx1 - lx0, d2 = lz1 - lz0;
  const [ncx, ncz] = toWorld((lx0 + lx1) / 2, (lz0 + lz1) / 2);
  if (Math.abs(ncx - b.cx) > 0.01 || Math.abs(ncz - b.cz) > 0.01 || Math.abs(w2 - b.w) > 0.01 || Math.abs(d2 - b.d) > 0.01) clippedCount++;
  const corners = [[lx0, lz0], [lx1, lz0], [lx1, lz1], [lx0, lz1]].map(([lx, lz]) => toWorld(lx, lz));
  newBuildings.push({ ...b, cx: ncx, cz: ncz, w: w2, d: d2, points: corners });
}
data.buildings = newBuildings;
writeFileSync(
  OUT_FILE,
  '// Généré par scripts/build-embiez-osm.mjs + scripts/build-embiez-roads-osm.mjs + scripts/clip-buildings-roads.mjs — ne pas éditer.\n' +
    '// roads : kind "asphalt" (paint:true) = routes bitume OSM, peintes et conduisables ; autres kinds = chemins PNJ non peints.\n' +
    '// buildings : recoupés au trait des routes bitume (marge 1 m).\n' +
    'export default ' +
    JSON.stringify(data) +
    ';\n'
);
console.log('bâtiments recoupés :', clippedCount, '| supprimés (tout sur la route) :', dropped, '| total :', newBuildings.length);
