import * as THREE from 'three';

import { CONFIG } from '../config.js';
import osmData from './data/embiez-osm.js';

// Routes, pontons et surfaces au sol (parkings, plages, terrains de sport...) :
// - ROUTES : peintes directement dans la texture du terrain (terrain.paintStroke)
//   -> plus de ruban 3D au-dessus du sol, collées au sol par construction
// - PONTONS et SURFACES : objets 3D plats posés sur le terrain via heightAt

export class Roads {

  constructor(scene, terrain) {
    this.scene = scene;
    this.terrain = terrain;
    this.piers = osmData.piers; // polylignes des pontons (solides, voir pierHeightAt)
    this.createRoads();
    this.createPiers();
    this.createSurfaces();
    // Vignes aussi peintes dans la texture du terrain (visibles sur la minimap)
    for (const s of osmData.surfaces) {
      if (s.kind === 'vineyard') this.terrain.paintPolygon(s.points, CONFIG.props.surfaceColors.vineyard);
    }
  }

  // Hauteur d'un ponton au point (x, z), ou null si le point n'est pas dessus
  pierHeightAt(x, z) {
    const w = CONFIG.props.pierWidth / 2 + 0.3; // demi-largeur + marge
    for (const pier of this.piers) {
      const pts = pier.points;
      for (let i = 0; i < pts.length - 1; i++) {
        const [ax, az] = pts[i];
        const [bx, bz] = pts[i + 1];
        const dx = bx - ax;
        const dz = bz - az;
        const L2 = dx * dx + dz * dz;
        let t = L2 > 0 ? ((x - ax) * dx + (z - az) * dz) / L2 : 0;
        t = Math.max(0, Math.min(1, t));
        const px = ax + t * dx;
        const pz = az + t * dz;
        if (Math.hypot(x - px, z - pz) < w) return 0.35; // pontons à 0.35 m
      }
    }
    return null;
  }

  // Ajoute un quad (tronçon de ruban) entre p0 et p1 dans les buffers
  addSegment(positions, colors, indices, p0, p1, width, color, y0, y1) {
    const [x0, z0] = p0;
    const [x1, z1] = p1;
    const dx = x1 - x0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    if (len < 0.3) return;
    const nx = (-dz / len) * (width / 2);
    const nz = (dx / len) * (width / 2);
    const base = positions.length / 3;
    positions.push(
      x0 + nx, y0, z0 + nz,
      x0 - nx, y0, z0 - nz,
      x1 + nx, y1, z1 + nz,
      x1 - nx, y1, z1 - nz
    );
    for (let k = 0; k < 4; k++) colors.push(color.r, color.g, color.b);
    indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
  }

  // Construit un mesh à partir de buffers remplis par addSegment
  buildMesh(positions, colors, indices) {
    if (positions.length === 0) return;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setIndex(indices);
    const material = new THREE.MeshLambertMaterial({
      vertexColors: true,
      side: THREE.DoubleSide,
    });
    this.scene.add(new THREE.Mesh(geometry, material));
  }

  createRoads() {
    // Seules les routes bitume (kind 'asphalt', paint:true, OSM surface=asphalt) sont peintes en gris.
    // Le reste (chemins/sentiers, paint:false) reste en texture neutre ; les polylignes servent
    // toujours aux déplacements des PNJ et des voitures.
    const p = CONFIG.props;
    // Buffers du marquage routier (un seul mesh pour toutes les routes)
    const mPos = [], mCol = [], mIdx = [];
    for (const road of osmData.roads) {
      if (road.paint !== true) continue;
      const width = road.width ?? p.roadWidth[road.kind] ?? 3;
      this.terrain.paintStroke(road.points, width, p.roadColor);
      if (p.roadMarking.on) this.paintMarkings(road.points, width, mPos, mCol, mIdx);
    }
    this.buildMesh(mPos, mCol, mIdx);
  }

  // Marquage routier : rubans 3D fins posés sur le terrain (nets, indépendants
  // de la résolution de texture) — 2 lignes de bord continues + axe pointillé
  paintMarkings(points, width, positions, colors, indices) {
    const m = CONFIG.props.roadMarking;
    const inset = Math.max(0.2, width / 2 - m.edgeInset); // distance axe -> ligne de bord

    // Ré-échantillonne la polyligne tous les `step` mètres (avec distance cumulée)
    const step = 1;
    const samples = [[...points[0]]];
    const dists = [0];
    let carry = 0;
    for (let i = 1; i < points.length; i++) {
      const [ax, az] = points[i - 1];
      const [bx, bz] = points[i];
      const seg = Math.hypot(bx - ax, bz - az);
      if (seg < 1e-6) continue;
      let d = step - carry;
      while (d < seg) {
        const t = d / seg;
        samples.push([ax + (bx - ax) * t, az + (bz - az) * t]);
        dists.push(dists[dists.length - 1] + step);
        d += step;
      }
      carry = (carry + seg) % step;
    }

    // Normale locale à chaque échantillon (pour décaler vers les bords)
    const normalAt = (i) => {
      const a = samples[Math.max(0, i - 1)];
      const b = samples[Math.min(samples.length - 1, i + 1)];
      const dx = b[0] - a[0], dz = b[1] - a[1];
      const l = Math.hypot(dx, dz) || 1;
      return [-dz / l, dx / l];
    };
    // Hauteur : posé sur le terrain (lift anti z-fighting)
    const y = (x, z) => this.terrain.heightAt(x, z) + m.lift;
    const color = new THREE.Color(m.color);
    // Ruban entre deux échantillons, décalé du côté `side`
    const ribbon = (i, side, w) => {
      const [nx0, nz0] = normalAt(i - 1), [nx1, nz1] = normalAt(i);
      const p0 = [samples[i - 1][0] + nx0 * inset * side, samples[i - 1][1] + nz0 * inset * side];
      const p1 = [samples[i][0] + nx1 * inset * side, samples[i][1] + nz1 * inset * side];
      this.addSegment(positions, colors, indices, p0, p1, w, color,
        y(p0[0], p0[1]), y(p1[0], p1[1]));
    };

    // Lignes de bord continues (2 rubans)
    for (let i = 1; i < samples.length; i++) { ribbon(i, 1, m.edgeWidth); ribbon(i, -1, m.edgeWidth); }

    // Axe central pointillé : on enchaîne les rubans en phase "tiret"
    for (let i = 1; i < samples.length; i++) {
      const inDash = (dists[i - 1] % (m.dashLen + m.gapLen)) < m.dashLen;
      if (inDash) ribbon(i, 0, m.dashWidth);
    }
  }

  createPiers() {
    // Les pontons flottent au niveau de l'eau
    const p = CONFIG.props;
    const positions = [];
    const colors = [];
    const indices = [];
    const color = new THREE.Color(p.pierColor);
    for (const pier of osmData.piers) {
      for (let i = 0; i < pier.points.length - 1; i++) {
        this.addSegment(positions, colors, indices, pier.points[i], pier.points[i + 1], p.pierWidth, color, 0.35, 0.35);
      }
    }
    this.buildMesh(positions, colors, indices);
  }

  createSurfaces() {
    const p = CONFIG.props;
    const positions = [];
    const colors = [];
    const indices = [];
    for (const surf of osmData.surfaces) {
      // marina ignorée : le bassin du port est couvert par le plan mer (bleu
      // uni partout) — un mesh par-dessus créait un port plus foncé (Lambert)
      // + une fine bande bleue au bord là où le plan mer ondule au-dessus.
      if (surf.kind === 'marina') continue;
      if (surf.kind === 'pitch' && surf.sport === 'tennis') continue; // dalle acrylique posée par TennisCourts (évite les artefacts verts en bord de dalle)
      // Vignes : PAS de mesh. Leur sol est peint dans la texture du terrain (voir
      // le constructeur) ; un mesh plat sur ces grands polygones (jusqu'à 370 m)
      // flottait au-dessus du relief comme une plaque brune traversable.
      if (surf.kind === 'vineyard') continue;
      const pts = surf.points;
      const { cx, cz } = centroid(pts);
      const color = new THREE.Color(p.surfaceColors[surf.kind] ?? p.surfaceColors.default);
      const base = positions.length / 3;
      const cy = surf.kind === 'beach'
        ? Math.max(this.terrain.heightAt(cx, cz), 0.3) + 0.05
        : this.terrain.heightAt(cx, cz) + 0.05;
      positions.push(cx, cy, cz);
      colors.push(color.r, color.g, color.b);
      for (const [x, z] of pts) {
        const y = surf.kind === 'beach'
          ? Math.max(this.terrain.heightAt(x, z), 0.3) + 0.05
          : this.terrain.heightAt(x, z) + 0.05;
        positions.push(x, y, z);
        colors.push(color.r, color.g, color.b);
      }
      // Fan de triangles depuis le centroïde
      for (let i = 1; i < pts.length - 1; i++) {
        indices.push(base, base + i + 1, base + i);
      }
    }
    this.buildMesh(positions, colors, indices);
  }
}

function centroid(pts) {
  let sx = 0, sz = 0;
  for (const [x, z] of pts) { sx += x; sz += z; }
  return { cx: sx / pts.length, cz: sz / pts.length };
}
