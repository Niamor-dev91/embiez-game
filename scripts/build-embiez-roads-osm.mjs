// Régénération des ROUTES de l'île des Embiez à partir d'un export OSM XML brut
// (resources/osm/map.osm, export openstreetmap.org de la zone de l'île) :
//
//   - toutes les ways `highway` de la fenêtre 2000 m deviennent des routes du jeu
//   - seules les routes BITUME sont peintes en gris au sol et conduisables :
//       highway ni footway/path/steps/pedestrian  ET  surface asphalt|paved|concrete
//     -> kind 'asphalt', paint: true, chaînées par nom puis découpées au trait de côte
//   - le reste (chemins, sentiers, allées) : paint: false -> texture neutre (herbe/sable),
//     mais reste dans les données pour les déplacements des PNJ
//
// Remplace entièrement le tableau `roads` de src/world/data/embiez-osm.js.
//
// Usage : node scripts/build-embiez-roads-osm.mjs [chemin-map.osm]

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

import { isleOrigin, latLonToLocal } from './geo.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const IN_FILE = process.argv[2] || join(root, 'resources', 'osm', 'map.osm');
const OUT_FILE = join(root, 'src', 'world', 'data', 'embiez-osm.js');

const WINDOW = 2000;
const HALF = WINDOW / 2;
const origin = isleOrigin();

// --- parsing OSM XML (nodes + ways) ---
const xml = readFileSync(IN_FILE, 'utf8');
const nodes = new Map();
for (const m of xml.matchAll(/<node id="(\d+)"[^>]*lat="([\d.-]+)" lon="([\d.-]+)"/g)) {
  nodes.set(m[1], [parseFloat(m[3]), parseFloat(m[2])]); // [lon, lat]
}
const ways = [];
for (const wm of xml.matchAll(/<way id="(\d+)"[^>]*>([\s\S]*?)<\/way>/g)) {
  const body = wm[2];
  const refs = [...body.matchAll(/<nd ref="(\d+)"\/>/g)].map((m) => m[1]);
  const tags = {};
  for (const tm of body.matchAll(/<tag k="([^"]+)" v="([^"]+)"\/>/g)) tags[tm[1]] = tm[2];
  ways.push({ refs, tags });
}
console.log('map.osm :', nodes.size, 'nodes,', ways.length, 'ways');

function toLocalPts(w) {
  const pts = [];
  for (const r of w.refs) {
    const n = nodes.get(r);
    if (!n) continue;
    const p = latLonToLocal(n[1], n[0], origin);
    if (Math.abs(p.x) <= HALF && Math.abs(p.z) <= HALF) pts.push([p.x, p.z]);
  }
  return pts;
}

// --- masque terre/eau (grille RGE ALTI, même interpolation que Terrain.heightAt) ---
const emb = (await import(pathToFileURL(join(root, 'src', 'world', 'data', 'embiez.js')).href)).default;
const bin = atob(emb.heightsB64);
const buf = new Uint8Array(bin.length);
for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
const H = new Float32Array(buf.buffer);
function heightAt(x, z) {
  const col = (x + emb.size / 2) / emb.cellSize;
  const row = (z + emb.size / 2) / emb.cellSize;
  if (col < 0 || col > emb.cols - 1 || row < 0 || row > emb.rows - 1) return -6;
  const c0 = Math.floor(col), r0 = Math.floor(row);
  const c1 = Math.min(c0 + 1, emb.cols - 1), r1 = Math.min(r0 + 1, emb.rows - 1);
  const fc = col - c0, fr = row - r0;
  return H[r0 * emb.cols + c0] * (1 - fc) * (1 - fr) + H[r0 * emb.cols + c1] * fc * (1 - fr)
    + H[r1 * emb.cols + c0] * (1 - fc) * fr + H[r1 * emb.cols + c1] * fc * fr;
}

// --- routes ---
const PED = new Set(['footway', 'path', 'steps', 'pedestrian']);
const BITUME = new Set(['asphalt', 'paved', 'concrete']);
const all = [];   // { kind, name, points, paint }
const paintedSegs = []; // segments bitume à chaîeper
for (const w of ways) {
  if (!w.tags.highway) continue;
  const pts = toLocalPts(w);
  if (pts.length < 2) continue;
  const isBitume = !PED.has(w.tags.highway) && BITUME.has(w.tags.surface || '');
  const road = { kind: w.tags.highway, name: w.tags.name || null, points: pts, paint: isBitume };
  all.push(road);
  if (isBitume) paintedSegs.push({ points: pts, name: w.tags.name || null });
}
console.log('routes OSM :', all.length, '| bitume :', paintedSegs.length, 'segments');

// --- chaînage des segments bitume de même nom ---
const key = (p) => p[0].toFixed(5) + ',' + p[1].toFixed(5);
const used = new Array(paintedSegs.length).fill(false);
const chains = [];
for (let i = 0; i < paintedSegs.length; i++) {
  if (used[i]) continue;
  used[i] = true;
  const chain = [...paintedSegs[i].points];
  const name = paintedSegs[i].name;
  let grew = true;
  while (grew) {
    grew = false;
    const head = key(chain[0]), tail = key(chain[chain.length - 1]);
    for (let j = 0; j < paintedSegs.length; j++) {
      if (used[j]) continue;
      if (name && paintedSegs[j].name !== name) continue;
      const s = paintedSegs[j].points;
      const a = key(s[0]), b = key(s[s.length - 1]);
      if (a === tail) { chain.push(...s.slice(1)); used[j] = true; grew = true; }
      else if (b === tail) { chain.push(...s.slice(0, -1).reverse()); used[j] = true; grew = true; }
      else if (a === head) { chain.unshift(...s.slice(1)); used[j] = true; grew = true; }
      else if (b === head) { chain.unshift(...s.slice(0, -1).reverse()); used[j] = true; grew = true; }
    }
  }
  chains.push({ points: chain.filter((p, k) => k === 0 || key(p) !== key(chain[k - 1])), name });
}

// --- découpage au trait de côte des routes peintes ---
// (on densifie d'abord à 5 m : le terrain entre deux sommets peut passer sous l'eau)
const LAND = 0.2;
function densify(points, step = 5) {
  const out = [];
  for (let i = 0; i < points.length - 1; i++) {
    const [x0, z0] = points[i], [x1, z1] = points[i + 1];
    const L = Math.hypot(x1 - x0, z1 - z0);
    const n = Math.max(1, Math.ceil(L / step));
    for (let k = 0; k < n; k++) out.push([x0 + (x1 - x0) * (k / n), z0 + (z1 - z0) * (k / n)]);
  }
  out.push(points[points.length - 1]);
  return out;
}
const asphaltRoads = [];
for (const ch of chains) {
  const pts = densify(ch.points);
  let run = [];
  const flush = () => {
    if (run.length >= 2) {
      let len = 0;
      for (let i = 1; i < run.length; i++) len += Math.hypot(run[i][0] - run[i-1][0], run[i][1] - run[i-1][1]);
      if (len >= 8) asphaltRoads.push({ kind: 'asphalt', area: false, paint: true, width: 4.5, name: ch.name, points: run });
    }
    run = [];
  };
  for (const p of pts) {
    const h = heightAt(p[0], p[1]);
    const prev = run[run.length - 1];
    if (h >= LAND) {
      if (prev && heightAt(prev[0], prev[1]) < LAND) {
        const hq = heightAt(prev[0], prev[1]);
        const t = (LAND - hq) / (h - hq);
        run.push([prev[0] + (p[0] - prev[0]) * t, prev[1] + (p[1] - prev[1]) * t]);
      }
      run.push(p);
    } else if (run.length) {
      const hq = heightAt(prev[0], prev[1]);
      const t = (LAND - hq) / (h - hq);
      run.push([prev[0] + (p[0] - prev[0]) * t, prev[1] + (p[1] - prev[1]) * t]);
      flush();
    }
  }
  flush();
}
console.log('routes bitume peintes (chaînées + découpées au trait de côte) :', asphaltRoads.length,
  '| longueur totale :', asphaltRoads.reduce((a, r) => a + r.points.reduce((s, p, i) => i ? s + Math.hypot(p[0]-r.points[i-1][0], p[1]-r.points[i-1][1]) : 0, 0), 0).toFixed(0), 'm');

// --- assemblage : routes bitume (paint:true) + autres chemins (paint:false, PNJ) ---
const roads = [
  ...asphaltRoads,
  ...all.filter((r) => !r.paint).map((r) => ({ kind: r.kind, area: false, paint: false, name: r.name, points: r.points })),
];

// --- écriture (remplace tout le tableau roads) ---
const mod = await import(pathToFileURL(OUT_FILE).href);
const data = mod.default;
data.roads = roads;
writeFileSync(
  OUT_FILE,
  '// Généré par scripts/build-embiez-osm.mjs + scripts/build-embiez-roads-osm.mjs — ne pas éditer.\n' +
    '// roads : kind "asphalt" (paint:true) = routes bitume OSM (surface=asphalt/paved/concrete), peintes et conduisables ;\n' +
    '//           autres kinds (paint:false) = chemins/sentiers OSM, empruntés par les PNJ mais non peints (texture neutre).\n' +
    'export default ' +
    JSON.stringify(data) +
    ';\n'
);
console.log('Écrit :', OUT_FILE, '| roads :', roads.length, '(asphalt :', asphaltRoads.length + ')');
