// Script de régénération des ROUTES de l'île des Embiez à partir de l'IGN BD TOPO®
// (WFS officiel data.geopf.fr, licence ouverte Etalab) — étape complémentaire de
// build-embiez-osm.mjs :
//
//   - interroge BDTOPO_V3:troncon_de_route dans la fenêtre de l'île (2000 m)
//   - ne garde que les vraies routes goudronnées : nature "Route à N chaussée(s)"
//     ou "Bretelle" (les chemins, sentiers, routes empierrées, escaliers restent
//     en texture neutre : herbe/sable)
//   - chaîne les tronçons de même nom en polylignes continues
//   - les ajoute dans src/world/data/embiez-osm.js avec kind 'asphalt', paint: true
//     et leur vraie largeur (largeur_de_chaussee)
//   - marque paint: false sur toutes les anciennes routes OSM : elles restent dans
//     les données (les PNJ continuent de les emprunter, mouvement inchangé) mais
//     ne sont PLUS peintes sur le terrain
//
// Usage : node scripts/build-embiez-roads-ign.mjs

import { writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

import { ISLE, isleOrigin, latLonToLocal } from './geo.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT_FILE = join(root, 'src', 'world', 'data', 'embiez-osm.js');

const WINDOW = 2000;
const HALF = WINDOW / 2;
const origin = isleOrigin();

// Fenêtre de l'île en WGS84 (la fenêtre de jeu = 2000 m autour du centre)
const dLat = 1100 / 111320;
const dLon = 1100 / (111320 * Math.cos((ISLE.lat * Math.PI) / 180));
const BBOX = `${ISLE.lon - dLon},${ISLE.lat - dLat},${ISLE.lon + dLon},${ISLE.lat + dLat}`;

const WFS =
  'https://data.geopf.fr/wfs/ows?service=WFS&version=2.0.0&request=GetFeature' +
  '&typenames=BDTOPO_V3:troncon_de_route&count=2000&outputFormat=application/json' +
  `&srsName=EPSG:4326&BBOX=${BBOX},EPSG:4326`;

console.log('WFS IGN :', WFS);
const res = await fetch(WFS);
if (!res.ok) throw new Error('WFS HTTP ' + res.status);
const geo = await res.json();
if (geo.exception) throw new Error('WFS exception: ' + JSON.stringify(geo.exception));
const features = geo.features || [];
console.log('tronçons reçus :', features.length);

// --- ne garder que les routes goudronnées ---
const ASPHALT = /^Route à \d+ chaussée/; // "Route à 1 chaussée", "Route à 2 chaussées"…
const segs = [];
for (const f of features) {
  const p = f.properties || {};
  if (!p.nature || !(ASPHALT.test(p.nature) || p.nature === 'Bretelle')) continue;
  if (p.etat_de_l_objet && p.etat_de_l_objet !== 'En service') continue;
  if (f.geometry?.type !== 'LineString') continue;
  const pts = f.geometry.coordinates
    .map(([lon, lat]) => {
      const q = latLonToLocal(lat, lon, origin);
      return [q.x, q.z];
    })
    .filter(([x, z]) => Math.abs(x) <= HALF && Math.abs(z) <= HALF);
  if (pts.length < 2) continue;
  segs.push({
    points: pts,
    name: p.nom_collaboratif_gauche || p.nom_collaboratif_droite || null,
    width: Number(p.largeur_de_chaussee) || 4,
  });
}
console.log('tronçons bitume gardés :', segs.length);

// --- chaînage des tronçons qui se touchent (même nom si nommés) ---
const key = (p) => p[0].toFixed(5) + ',' + p[1].toFixed(5);
const used = new Array(segs.length).fill(false);
const roads = [];
for (let i = 0; i < segs.length; i++) {
  if (used[i]) continue;
  used[i] = true;
  const chain = [...segs[i].points];
  const name = segs[i].name;
  const width = segs[i].width;
  let grew = true;
  while (grew) {
    grew = false;
    const head = key(chain[0]);
    const tail = key(chain[chain.length - 1]);
    for (let j = 0; j < segs.length; j++) {
      if (used[j]) continue;
      if (name && segs[j].name !== name) continue; // on ne chaîne que les tronçons de la même voie
      const s = segs[j].points;
      const a = key(s[0]);
      const b = key(s[s.length - 1]);
      if (a === tail) { chain.push(...s.slice(1)); used[j] = true; grew = true; }
      else if (b === tail) { chain.push(...s.slice(0, -1).reverse()); used[j] = true; grew = true; }
      else if (a === head) { chain.unshift(...s.slice(1)); used[j] = true; grew = true; }
      else if (b === head) { chain.unshift(...s.slice(0, -1).reverse()); used[j] = true; grew = true; }
    }
  }
  const pts = chain.filter((p, k) => k === 0 || key(p) !== key(chain[k - 1]));
  if (pts.length >= 2) {
    roads.push({ kind: 'asphalt', area: false, paint: true, width, name, points: pts });
  }
}
console.log('routes bitume chaînées :', roads.length,
  '| longueurs :', roads.map((r) => r.points.reduce((a, p, k) => k ? a + Math.hypot(p[0] - r.points[k - 1][0], p[1] - r.points[k - 1][1]) : 0, 0).toFixed(0)).join(', '));

// --- masque terre/eau depuis la grille RGE ALTI (même interpolation que Terrain.heightAt) ---
const embiezData = (await import(pathToFileURL(join(root, 'src', 'world', 'data', 'embiez.js')).href)).default;
const bin = atob(embiezData.heightsB64);
const hbuf = new Uint8Array(bin.length);
for (let i = 0; i < bin.length; i++) hbuf[i] = bin.charCodeAt(i);
const H = new Float32Array(hbuf.buffer);
const HCOLS = embiezData.cols, HROWS = embiezData.rows, HCELL = embiezData.cellSize, HSIZE = embiezData.size;
function heightAt(x, z) {
  const col = (x + HSIZE / 2) / HCELL;
  const row = (z + HSIZE / 2) / HCELL;
  if (col < 0 || col > HCOLS - 1 || row < 0 || row > HROWS - 1) return -6;
  const c0 = Math.floor(col), r0 = Math.floor(row);
  const c1 = Math.min(c0 + 1, HCOLS - 1), r1 = Math.min(r0 + 1, HROWS - 1);
  const fc = col - c0, fr = row - r0;
  const h00 = H[r0 * HCOLS + c0], h10 = H[r0 * HCOLS + c1];
  const h01 = H[r1 * HCOLS + c0], h11 = H[r1 * HCOLS + c1];
  return h00 * (1 - fc) * (1 - fr) + h10 * fc * (1 - fr) + h01 * (1 - fc) * fr + h11 * fc * fr;
}

// --- découpage des routes au trait de côte : jamais de bitume peint/conduit sur l'eau ---
// (les routes côtières IGN longent la falaise ; avec la maille 10 m du terrain, leur tracé
//  précis tombait sinon "dans la mer" visuellement)
const LAND = 0.2; // m : au-dessus du niveau de la mer
const clipped = [];
for (const r of roads) {
  let run = [];
  const flush = () => {
    if (run.length >= 2) {
      let len = 0;
      for (let i = 1; i < run.length; i++) len += Math.hypot(run[i][0] - run[i-1][0], run[i][1] - run[i-1][1]);
      if (len >= 10) clipped.push({ kind: 'asphalt', area: false, paint: true, width: r.width, name: r.name, points: run });
    }
    run = [];
  };
  for (const p of r.points) {
    const h = heightAt(p[0], p[1]);
    if (h >= LAND) {
      if (run.length && heightAt(run[run.length-1][0], run[run.length-1][1]) < LAND) {
        // point de croisement du trait de côte : interpolation linéaire
        const q = run[run.length - 1];
        const hq = heightAt(q[0], q[1]);
        const t = (LAND - hq) / (h - hq);
        run.push([q[0] + (p[0] - q[0]) * t, q[1] + (p[1] - q[1]) * t]);
      }
      run.push(p);
    } else {
      if (run.length) {
        const q = run[run.length - 1];
        const hq = heightAt(q[0], q[1]);
        const t = (LAND - hq) / (h - hq);
        run.push([q[0] + (p[0] - q[0]) * t, q[1] + (p[1] - q[1]) * t]);
        flush();
      }
    }
  }
  flush();
}
console.log('après découpage au trait de côte :', clipped.length, 'tronçons asphalt (', roads.length, 'avant)');

// --- fusion dans embiez-osm.js (idempotent) : anciennes routes OSM gardées pour les PNJ, non peintes ---
const mod = await import(pathToFileURL(OUT_FILE).href);
const data = mod.default;
data.roads = data.roads
  .filter((r) => r.kind !== 'asphalt') // régénération : on enlève les anciennes routes IGN
  .map((r) => (r.paint === undefined ? { ...r, paint: false } : r)); // chemins OSM : plus peints
data.roads.push(...clipped);

writeFileSync(
  OUT_FILE,
  '// Généré par scripts/build-embiez-osm.mjs + scripts/build-embiez-roads-ign.mjs — ne pas éditer.\n' +
    '// routes : kind "asphalt" (paint:true) = vraies routes bitume IGN BD TOPO, peintes et conduisables ;\n' +
    '//           autres kinds (paint:false) = chemins OSM, empruntés par les PNJ mais non peints (texture neutre).\n' +
    'export default ' +
    JSON.stringify(data) +
    ';\n'
);
console.log('Écrit :', OUT_FILE, '| roads :', data.roads.length, '(asphalt :', clipped.length + ')');
