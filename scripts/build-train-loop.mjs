// Génère le circuit du petit train touristique : cherche le plus long cycle
// fermé du réseau routier OSM (routes découpées à leurs croisements, puis DFS
// maximisant la longueur), le ré-échantillonne tous les 5 m et écrit
// src/world/data/train-loop.js.
// Usage : node scripts/build-train-loop.mjs (depuis la racine du projet)
import { writeFileSync } from 'fs';

import d from '../src/world/data/embiez-osm.js';

const SNAP = 8; // distance d'un croisement (m)
const R = d.roads
  .filter(r => ['asphalt', 'secondary', 'residential', 'unclassified', 'service'].includes(r.kind))
  .map((r, i) => {
    const pts = r.points;
    let len = 0;
    for (let k = 0; k < pts.length - 1; k++) len += Math.hypot(pts[k + 1][0] - pts[k][0], pts[k + 1][1] - pts[k][1]);
    return { i, pts, len };
  }).filter(r => r.len > 50);

// Découpe chaque route aux points où elle croise une autre route (< SNAP)
const edges = [];
for (const r of R) {
  const cuts = [{ d: 0, v: r.pts[0] }, { d: r.len, v: r.pts[r.pts.length - 1] }];
  let acc = 0;
  for (let k = 0; k < r.pts.length - 1; k++) {
    const [ax, az] = r.pts[k], [bx, bz] = r.pts[k + 1];
    const seg = Math.hypot(bx - ax, bz - az);
    for (const o of R) {
      if (o.i === r.i) continue;
      for (let m = 0; m < o.pts.length - 1; m++) {
        const [cx, cz] = o.pts[m], [dx, dz] = o.pts[m + 1];
        const L2 = (dx - cx) ** 2 + (dz - cz) ** 2;
        if (L2 < 1e-9) continue;
        const t = Math.max(0, Math.min(1, ((ax - cx) * (dx - cx) + (az - cz) * (dz - cz)) / L2));
        const px = cx + t * (dx - cx), pz = cz + t * (dz - cz);
        const dd = Math.hypot(ax - px, az - pz);
        if (dd < SNAP && seg > 1) {
          const tt = dd / seg;
          if (tt > 0.03 && tt < 0.97) cuts.push({ d: acc + tt * seg, v: [px, pz] });
        }
      }
    }
    acc += seg;
  }
  cuts.sort((a, b) => a.d - b.d);
  for (let k = 0; k < cuts.length - 1; k++) {
    const L = cuts[k + 1].d - cuts[k].d;
    if (L < 15) continue;
    // géométrie complète de la route entre les deux coupes
    const sub = [];
    let acc2 = 0;
    for (let m = 0; m < r.pts.length; m++) {
      if (m > 0) acc2 += Math.hypot(r.pts[m][0] - r.pts[m - 1][0], r.pts[m][1] - r.pts[m - 1][1]);
      if (acc2 >= cuts[k].d - 0.01 && acc2 <= cuts[k + 1].d + 0.01) sub.push(r.pts[m]);
    }
    if (sub.length < 2) sub.push(cuts[k].v, cuts[k + 1].v);
    else { sub[0] = cuts[k].v; sub[sub.length - 1] = cuts[k + 1].v; }
    edges.push({ a: cuts[k].v, b: cuts[k + 1].v, len: L, pts: sub });
  }
}
// Noeuds = clustering des extrémités (union-find)
const ends = [];
edges.forEach(e => { ends.push({ e, p: e.a }, { e, p: e.b }); });
const parent = ends.map((_, i) => i);
const find = (x) => (parent[x] === x ? x : (parent[x] = find(parent[x])));
for (let i = 0; i < ends.length; i++) for (let j = i + 1; j < ends.length; j++)
  if (Math.hypot(ends[i].p[0] - ends[j].p[0], ends[i].p[1] - ends[j].p[1]) < SNAP * 1.5) parent[find(i)] = find(j);
const nodes = new Map();
for (let i = 0; i < ends.length; i++) {
  const r = find(i);
  if (!nodes.has(r)) nodes.set(r, nodes.size);
  ends[i].n = nodes.get(r);
}
for (const e of edges) {
  e.na = ends.find(x => x.e === e && x.p === e.a).n;
  e.nb = ends.find(x => x.e === e && x.p === e.b).n;
}
const adj = new Map();
for (const e of edges) {
  (adj.get(e.na) ?? adj.set(e.na, []).get(e.na)).push(e);
  (adj.get(e.nb) ?? adj.set(e.nb, []).get(e.nb)).push(e);
}
// Composante connexe principale
let mainComp = null, bestSize = 0;
for (const n of nodes.values()) {
  const stack = [n]; const vis = new Set();
  while (stack.length) {
    const x = stack.pop();
    if (vis.has(x)) continue;
    vis.add(x);
    for (const e of (adj.get(x) || [])) stack.push(e.na === x ? e.nb : e.na);
  }
  if (vis.size > bestSize) { bestSize = vis.size; mainComp = vis; }
}
// Plus long cycle (DFS avec élagage : on n'explore que plus long que le record)
let best = null, bestLen = 0, iters = 0;
const CAP = 6_000_000;
function dfs(node, start, used, path, len, depth) {
  if (iters++ > CAP || depth > 12) return;
  for (const e of (adj.get(node) || [])) {
    if (!mainComp.has(e.na) || !mainComp.has(e.nb)) continue;
    if (used.has(e)) continue;
    const other = e.na === node ? e.nb : e.na;
    if (other === start && len + e.len > bestLen) { bestLen = len + e.len; best = [...path, e]; continue; }
    if (len + e.len < bestLen) continue;
    if (path.some(pe => pe.na === other || pe.nb === other)) continue;
    used.add(e);
    dfs(other, start, used, [...path, e], len + e.len, depth + 1);
    used.delete(e);
    if (iters > CAP) return;
  }
}
for (const n of mainComp) {
  dfs(n, n, new Set(), [], 0, 0);
  if (iters > CAP) break;
}
if (!best || bestLen < 200) { console.error('Pas de cycle assez long trouvé'); process.exit(1); }
console.log('cycle:', bestLen.toFixed(0), 'm,', best.length, 'tronçons');
// Polyline fermée complète
const pts = [];
let cur = best[0].na;
for (const e of best) {
  let pp = e.pts;
  if (e.nb === cur) pp = [...e.pts].reverse();
  for (let k = pts.length ? 1 : 0; k < pp.length; k++) pts.push([+pp[k][0].toFixed(1), +pp[k][1].toFixed(1)]);
  cur = e.na === cur ? e.nb : e.na;
}
pts.push(pts[0]);
// Ré-échantillonnage tous les 5 m
const res = [pts[0]];
let carry = 0;
for (let k = 1; k < pts.length; k++) {
  let ax = pts[k - 1][0], az = pts[k - 1][1];
  const bx = pts[k][0], bz = pts[k][1];
  let seg = Math.hypot(bx - ax, bz - az);
  while (carry + seg >= 5 && seg > 0) {
    const t = (5 - carry) / seg;
    ax = ax + (bx - ax) * t; az = az + (bz - az) * t;
    res.push([+ax.toFixed(1), +az.toFixed(1)]);
    seg = Math.hypot(bx - ax, bz - az); carry = 0;
  }
  carry += seg;
}
res.push(res[0]);
let total = 0;
for (let k = 1; k < res.length; k++) total += Math.hypot(res[k][0] - res[k - 1][0], res[k][1] - res[k - 1][1]);
console.log('boucle :', res.length, 'points,', total.toFixed(0), 'm');
const head = '// Circuit du petit train touristique : boucle fermée de ~650 m à l est du village,\n'
  + '// générée par scripts/build-train-loop.mjs (enchaînement de routes OSM).\n'
  + '// 1 point = [x, z] en mètres, ré-échantillonné tous les 5 m, dernier = premier.\n';
writeFileSync(new URL('../src/world/data/train-loop.js', import.meta.url),
  head + 'export default ' + JSON.stringify(res) + ';\n');
console.log('écrit src/world/data/train-loop.js');
