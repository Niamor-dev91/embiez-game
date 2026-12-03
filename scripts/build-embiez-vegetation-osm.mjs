// Régénération de la VÉGÉTATION de l'île des Embiez à partir de l'export OSM
// (resources/osm/map.osm) :
//
//   - forêts : ways fermées landuse=forest OU natural=wood
//              + relations type=multipolygon ayant landuse=forest / natural=wood
//                (anneaux "outer" chaînés ; les trous "inner" sont ignorés)
//   - arbres individuels : nodes natural=tree -> { x, z }
//   - alignements : ways natural=tree_row -> un arbre tous les ~8 m
//   - vignes : ways fermées landuse=vineyard -> surfaces kind 'vineyard'
//
// Remplace UNIQUEMENT les tableaux `forests` et `trees` de
// src/world/data/embiez-osm.js, plus les surfaces kind 'vineyard'
// (routes, bâtiments, etc. inchangés).
// Le filtrage fin (pas d'arbre sur une route / dans un bâtiment / dans l'eau)
// est fait au placement dans src/world/Vegetation.js.
//
// Usage : node scripts/build-embiez-vegetation-osm.mjs [chemin-map.osm]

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

// --- parsing OSM XML (nodes, ways, relations) ---
const xml = readFileSync(IN_FILE, 'utf8');
const nodes = new Map(); // id -> { lon, lat, tags }
for (const m of xml.matchAll(/<node id="(\d+)"[^>]*lat="([\d.-]+)" lon="([\d.-]+)"[^>]*>([\s\S]*?)<\/node>/g)) {
  const tags = {};
  for (const tm of m[4].matchAll(/<tag k="([^"]+)" v="([^"]+)"\/>/g)) tags[tm[1]] = tm[2];
  nodes.set(m[1], { lon: parseFloat(m[3]), lat: parseFloat(m[2]), tags });
}
for (const m of xml.matchAll(/<node id="(\d+)"[^>]*lat="([\d.-]+)" lon="([\d.-]+)"\s*\/>/g)) {
  if (!nodes.has(m[1])) nodes.set(m[1], { lon: parseFloat(m[3]), lat: parseFloat(m[2]), tags: {} });
}
const ways = new Map(); // id -> { refs, tags }
for (const wm of xml.matchAll(/<way id="(\d+)"[^>]*>([\s\S]*?)<\/way>/g)) {
  const body = wm[2];
  const refs = [...body.matchAll(/<nd ref="(\d+)"\/>/g)].map((m) => m[1]);
  const tags = {};
  for (const tm of body.matchAll(/<tag k="([^"]+)" v="([^"]+)"\/>/g)) tags[tm[1]] = tm[2];
  ways.set(wm[1], { refs, tags });
}
const relations = [];
for (const rm of xml.matchAll(/<relation id="(\d+)"[^>]*>([\s\S]*?)<\/relation>/g)) {
  const body = rm[2];
  const members = [...body.matchAll(/<member type="way" ref="(\d+)" role="([^"]*)"\/>/g)]
    .map((m) => ({ ref: m[1], role: m[2] }));
  const tags = {};
  for (const tm of body.matchAll(/<tag k="([^"]+)" v="([^"]+)"\/>/g)) tags[tm[1]] = tm[2];
  relations.push({ id: rm[1], members, tags });
}
console.log('map.osm :', nodes.size, 'nodes,', ways.size, 'ways,', relations.length, 'relations');

function toLocal(node) {
  const p = latLonToLocal(node.lat, node.lon, origin);
  return Math.abs(p.x) <= HALF && Math.abs(p.z) <= HALF ? [p.x, p.z] : null;
}
function wayPoints(w) {
  const pts = [];
  for (const r of w.refs) {
    const n = nodes.get(r);
    if (!n) continue;
    const p = toLocal(n);
    if (p) pts.push(p);
  }
  return pts;
}

const isForestTag = (tags) => tags.landuse === 'forest' || tags.natural === 'wood';

// --- forêts : ways fermées ---
const forests = [];
for (const w of ways.values()) {
  if (!isForestTag(w.tags)) continue;
  if (w.refs[0] !== w.refs[w.refs.length - 1]) continue; // way ouverte = pas un polygone
  const pts = wayPoints(w);
  if (pts.length >= 4) forests.push({ points: pts });
}
console.log('forêts (ways fermées) :', forests.length);

// --- forêts : relations multipolygon (anneaux outer chaînés) ---
function chainRings(memberRefs) {
  const unused = new Set(memberRefs);
  const rings = [];
  while (unused.size) {
    const start = unused.values().next().value;
    unused.delete(start);
    const ring = wayPoints(ways.get(start));
    let grew = true;
    while (grew && ring.length) {
      grew = false;
      const tailKey = ring[ring.length - 1].map((v) => v.toFixed(4)).join(',');
      for (const id of [...unused]) {
        const w = ways.get(id);
        if (!w) continue;
        const pts = wayPoints(w);
        if (pts.length < 2) continue;
        const a = pts[0].map((v) => v.toFixed(4)).join(',');
        const b = pts[pts.length - 1].map((v) => v.toFixed(4)).join(',');
        if (a === tailKey) { ring.push(...pts.slice(1)); unused.delete(id); grew = true; }
        else if (b === tailKey) { ring.push(...pts.slice(0, -1).reverse()); unused.delete(id); grew = true; }
      }
    }
    if (ring.length >= 4) rings.push(ring);
  }
  return rings;
}
let relForests = 0;
for (const rel of relations) {
  if (rel.tags.type !== 'multipolygon' || !isForestTag(rel.tags)) continue;
  const outer = rel.members.filter((m) => m.role === 'outer' || m.role === '').map((m) => m.ref);
  for (const ring of chainRings(outer)) {
    forests.push({ points: ring });
    relForests++;
  }
}
console.log('forêts (relations multipolygon) :', relForests, '| total forêts :', forests.length);

// --- arbres individuels (nodes natural=tree) + alignements (ways tree_row) ---
const trees = [];
for (const n of nodes.values()) {
  if (n.tags.natural !== 'tree') continue;
  const p = toLocal(n);
  if (p) trees.push({ x: p[0], z: p[1] });
}
let rows = 0;
for (const w of ways.values()) {
  if (w.tags.natural !== 'tree_row') continue;
  const pts = wayPoints(w);
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, z0] = pts[i], [x1, z1] = pts[i + 1];
    const L = Math.hypot(x1 - x0, z1 - z0);
    const n = Math.max(1, Math.round(L / 8));
    for (let k = 0; k < n; k++) trees.push({ x: x0 + (x1 - x0) * (k / n), z: z0 + (z1 - z0) * (k / n) });
    rows++;
  }
}
console.log('arbres individuels OSM :', trees.length, '(dont alignements tree_row :', rows, 'ways)');

// --- vignes : ways fermées landuse=vineyard -> surfaces kind 'vineyard' ---
const vineyards = [];
for (const w of ways.values()) {
  if (w.tags.landuse !== 'vineyard') continue;
  if (w.refs[0] !== w.refs[w.refs.length - 1]) continue; // way ouverte = pas un polygone
  const pts = wayPoints(w);
  if (pts.length >= 4) vineyards.push({ kind: 'vineyard', points: pts, ...(w.tags.name ? { name: w.tags.name } : {}) });
}
console.log('vignes (ways landuse=vineyard) :', vineyards.length);

// --- écriture (remplace seulement forests + trees + surfaces vineyard) ---
const mod = await import(pathToFileURL(OUT_FILE).href);
const data = mod.default;
data.forests = forests;
data.trees = trees;
data.surfaces = [...(data.surfaces || []).filter((s) => s.kind !== 'vineyard'), ...vineyards];
writeFileSync(
  OUT_FILE,
  '// Généré par scripts/build-embiez-osm.mjs + scripts/build-embiez-roads-osm.mjs — ne pas éditer.\n' +
    '// roads : kind "asphalt" (paint:true) = routes bitume OSM (surface=asphalt/paved/concrete), peintes et conduisables ;\n' +
    '//           autres kinds (paint:false) = chemins/sentiers OSM, empruntés par les PNJ mais non peints (texture neutre).\n' +
    '// forests/trees/vineyards : végétation OSM (landuse=forest, natural=wood, natural=tree, tree_row, landuse=vineyard) — régénéré par scripts/build-embiez-vegetation-osm.mjs.\n' +
    'export default ' +
    JSON.stringify(data) +
    ';\n'
);
console.log('Écrit :', OUT_FILE, '| forests :', forests.length, '| trees :', trees.length);
