import * as THREE from 'three';

// Modèle 3D autonome du Hans 350 (voilier réel, Hans Yachts ~2000) :
// monocoque rapide de plaisance ~10,7 m, bau 3,55 m, coque blanche avec
// liseré gris + antifouling bleu nuit, pont teck, roof long très vitré,
// cockpit profond avec barre à roue, mât alu en tête, génois sur enrouleur.
// Inspiré du vrai bateau, simplifié façon low-poly toon (textures canvas).
//
// Ce module ne s'intègre PAS au jeu tout seul : il exporte buildHans350(),
// à appeler avec un THREE.Group (voir les instructions d'intégration en
// bas de fichier).

// --- Helpers (identiques à ceux de Boat.js) --------------------------------

// Texture de pont en teck (lattes + calfatage noir) générée en canvas
function teckTexture(baseHex) {
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 256;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#' + baseHex.toString(16).padStart(6, '0');
  ctx.fillRect(0, 0, 256, 256);
  const lat = 256 / 8;
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i % 2 ? 'rgba(120, 85, 45, 0.35)' : 'rgba(220, 180, 130, 0.18)';
    ctx.fillRect(0, i * lat, 256, lat);
    ctx.fillStyle = 'rgba(30, 20, 10, 0.85)';
    ctx.fillRect(0, i * lat, 256, 2);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Texture de coque : blanc, liseré, antifouling (axe u = tour de la section)
function hullTexture(c) {
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 128;
  const ctx = cv.getContext('2d');
  const hex = (n) => '#' + n.toString(16).padStart(6, '0');
  ctx.fillStyle = hex(c.coque);
  ctx.fillRect(0, 0, 256, 128);
  ctx.fillStyle = hex(c.antifouling);
  ctx.fillRect(256 * 0.3, 0, 256 * 0.4, 128);
  ctx.fillStyle = hex(c.lisere);
  ctx.fillRect(0, 0, 256 * 0.045, 128);
  ctx.fillRect(256 * 0.955, 0, 256 * 0.045, 128);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Surface "loftée" : sections = listes de Vector3 (même longueur) reliées en quads
function loftGeometry(sections, uvAt) {
  const pos = [], uvs = [], idx = [];
  const K = sections[0].length;
  for (const row of sections) for (const p of row) pos.push(p.x, p.y, p.z);
  for (let i = 0; i < sections.length; i++)
    for (let j = 0; j < K; j++) uvs.push(...uvAt(i, j));
  for (let i = 0; i < sections.length - 1; i++)
    for (let j = 0; j < K - 1; j++) {
      const a = i * K + j, b = a + 1, c2 = a + K, d = c2 + 1;
      idx.push(a, c2, b, b, c2, d);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Cylindre fin tendu entre deux points (étai, hauban, filin...)
function stayBetween(a, b, r, material) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const cyl = new THREE.Mesh(new THREE.CylinderGeometry(r, r, dir.length(), 6), material);
  cyl.position.copy(a).addScaledVector(dir, 0.5);
  cyl.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
  return cyl;
}

// --- Modèle du Hans 350 -----------------------------------------------------

// Couleurs par défaut (surchposables via opts.colors)
const DEFAULT_COLORS = {
  coque: 0xf5f2ea,       // coque blanc cassé
  lisere: 0x3a4a58,      // liseré gris ardoise (bande de coque Hans)
  antifouling: 0x14355e, // antifouling bleu nuit
  pont: 0xb08a5e,        // teck
  verre: 0x2a3138,       // vitrages du roof (gris fumé, style Hans)
  alu: 0xc9d1d8,         // mât / accastillage
  voile: 0xf7f5ee,       // voiles blanches
  cuir: 0x4a3428,        // barre à roue gainée cuir
  noir: 0x1c1c20
};

// Construit le Hans 350 dans `group` (THREE.Group). Retourne les meshes ajoutés.
// opts.colors : remplacement partiel de DEFAULT_COLORS (mêmes clés).
export function buildHans350(group, opts = {}) {
  const c = { ...DEFAULT_COLORS, ...(opts.colors || {}) };
  const mat = (color) => new THREE.MeshLambertMaterial({ color });

  // Matériaux texturés
  const teckTex = teckTexture(c.pont);
  teckTex.repeat.set(1, 4);
  const teckMat = new THREE.MeshLambertMaterial({ map: teckTex, side: THREE.DoubleSide });
  const coqueMat = new THREE.MeshLambertMaterial({ map: hullTexture(c), side: THREE.DoubleSide });
  const alu = mat(c.alu);

  // Dimensions réelles du Hans 350 (échelle 1 unité = 1 m)
  const halfL = 5.35;  // LOA 10,7 m
  const beamMax = 1.78; // demi-bau max (bau 3,55 m)

  // t : 0 à l'arrière, 1 à la proue ; étrave presque droite (proue moderne)
  const t = (z) => (z + halfL) / (2 * halfL);
  // bau large aux 2/3 avant, transom assez large (1,55 m), proue fine
  const halfW = (z) => {
    const u = t(z);
    if (u >= 0.82) return beamMax * Math.cos(((u - 0.82) / 0.18) * Math.PI / 2);
    return 1.5 + (beamMax - 1.5) * Math.sin(Math.min(1, u / 0.6) * Math.PI / 2)
      - (u > 0.6 ? 0.12 * (u - 0.6) / 0.22 : 0);
  };
  // ligne de pont qui remonte vers la proue
  const yDeck = (z) => 1.15 + 0.4 * Math.pow(t(z), 2.2);
  // creux important (carène Judel/Vrolijk profonde)
  const depth = (z) => 0.95 + 0.4 * (1 - t(z));

  // --- Coque loftée
  const N = 22, K = 13;
  const hullSections = [];
  for (let i = 0; i < N; i++) {
    const z = -halfL + (2 * halfL * i) / (N - 1);
    const w = Math.max(0.02, halfW(z)), d = depth(z), y0 = yDeck(z);
    const row = [];
    for (let j = 0; j < K; j++) {
      const a = (j / (K - 1)) * Math.PI;
      row.push(new THREE.Vector3(w * Math.cos(a), y0 - d * Math.sin(a), z));
    }
    hullSections.push(row);
  }
  const coque = new THREE.Mesh(loftGeometry(hullSections, (i, j) => [j / (K - 1), i / (N - 1)]), coqueMat);

  // Transom arrière + plateforme de bain teck
  const zs = -halfL + 0.02;
  const wT = halfW(zs), yT = yDeck(zs), dT = depth(zs);
  const shape = new THREE.Shape();
  for (let j = 0; j < K; j++) {
    const a = (j / (K - 1)) * Math.PI;
    const x = wT * Math.cos(a), y = yT - dT * Math.sin(a);
    if (j === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
  }
  const transom = new THREE.Mesh(new THREE.ShapeGeometry(shape), coqueMat);
  transom.position.z = zs;
  transom.rotation.y = Math.PI;
  const bain = new THREE.Mesh(new THREE.BoxGeometry(2 * wT - 0.3, 0.08, 0.55), teckMat);
  bain.position.set(0, yT + 0.04, zs - 0.3);

  // --- Pont teck bombé
  const M = 9;
  const deckSections = [];
  for (let i = 0; i < N; i++) {
    const z = -halfL + (2 * halfL * i) / (N - 1);
    const w = halfW(z) * 0.995, y0 = yDeck(z);
    const row = [];
    for (let j = 0; j < M; j++) {
      const xr = (j / (M - 1)) * 2 - 1;
      row.push(new THREE.Vector3(xr * w, y0 + 0.07 * (1 - xr * xr), z));
    }
    deckSections.push(row);
  }
  const pont = new THREE.Mesh(loftGeometry(deckSections, (i, j) => [j / (M - 1), (i / (N - 1)) * 4]), teckMat);

  // --- Roof long très vitré (signature du Hans 350) : 4 grands vitrages
  //     latéraux inclinés + vitrage avant, toit légèrement galbé
  const roofL = 4.4, roofZ = 0.9; // de z=-1.3 à z=3.1
  const yR = yDeck(roofZ);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.62, roofL), mat(c.coque));
  roof.position.set(0, yR + 0.31, roofZ);
  const toit = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.09, roofL + 0.3), teckMat);
  toit.position.set(0, yR + 0.64, roofZ);
  const vitrages = [];
  for (const sgn of [-1, 1]) for (let k = 0; k < 4; k++) {
    const v = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.34, 0.85), mat(c.verre));
    v.position.set(sgn * 1.16, yR + 0.36, roofZ + roofL / 2 - 0.55 - k * 1.0);
    vitrages.push(v);
  }
  const vitreAvant = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.4, 0.05), mat(c.verre));
  vitreAvant.position.set(0, yR + 0.5, roofZ + roofL / 2 + 0.06);
  vitreAvant.rotation.x = -0.28;
  // atterrage (compagnon) teck à l'arrière du roof
  const atterr = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.52, 0.06), teckMat);
  atterr.position.set(0, yR + 0.3, roofZ - roofL / 2 - 0.03);
  // 2 mains courantes teck sur le toit
  for (const sgn of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.6, 6), teckMat);
    rail.rotation.x = Math.PI / 2;
    rail.position.set(sgn * 0.75, yR + 0.72, roofZ);
    group.add(rail);
  }

  // --- Cockpit profond : bancs teck, table à cartes, barre à roue gainée
  const yC = yDeck(-2.8);
  for (const sgn of [-1, 1]) {
    const banc = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.2, 2.4), teckMat);
    banc.position.set(sgn * 0.62, yC + 0.14, -2.8);
    group.add(banc);
  }
  const table = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.08, 0.9), teckMat);
  table.position.set(0, yC + 0.3, -2.6);
  const piedTable = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.28, 6), alu);
  piedTable.position.set(0, yC + 0.14, -2.6);
  const piedRoue = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 0.8, 8), alu);
  piedRoue.position.set(0, yC + 0.4, -4.0);
  const roue = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.035, 6, 18), mat(c.cuir));
  roue.position.set(0, yC + 0.88, -4.0);

  // --- Gréement : mât alu 15,5 m, bôme, grande voile blanche, génois enroulé
  const zMat = 1.6;
  const hMat = 15.5;
  const matM = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, hMat, 8), alu);
  matM.position.set(0, yDeck(zMat) + hMat / 2, zMat);
  const bome = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 4.2, 6), alu);
  bome.rotation.x = Math.PI / 2;
  bome.position.set(0, 2.3, zMat - 2.0);
  // grande voile : bord de chute incurvé (fond de bôme au niveau de la bôme)
  const s = new THREE.Shape();
  s.moveTo(0, 0); s.lineTo(0, 10.4);
  s.quadraticCurveTo(3.2, 5.0, 4.1, 0);
  s.closePath();
  const voileGeo = new THREE.ExtrudeGeometry(s, { depth: 0.07, bevelEnabled: false });
  voileGeo.rotateY(Math.PI / 2);
  const voile = new THREE.Mesh(voileGeo, mat(c.voile));
  voile.position.set(0.035, 2.3, zMat);
  // génois enroulé sur l'étai + haubans/pataras
  const tetMat = new THREE.Vector3(0, yDeck(zMat) + hMat - 0.2, zMat);
  const geno = stayBetween(tetMat, new THREE.Vector3(0, 1.6, halfL - 0.15), 0.12, mat(c.voile));
  const etai = stayBetween(tetMat, new THREE.Vector3(0, 1.6, halfL - 0.15), 0.015, alu);
  const haubanG = stayBetween(tetMat, new THREE.Vector3(-halfW(0.5) * 0.95, yDeck(0.5), 0.5), 0.022, alu);
  const haubanD = stayBetween(tetMat, new THREE.Vector3(halfW(0.5) * 0.95, yDeck(0.5), 0.5), 0.022, alu);
  const pataras = stayBetween(tetMat, new THREE.Vector3(0, yT, -4.9), 0.022, alu);

  // --- Garde-corps : 6 chandeliers + filins par bord
  for (const sgn of [-1, 1]) {
    let prev = null;
    for (let z = 3.6; z >= -4.6; z -= 1.4) {
      const x = sgn * (Math.max(0.05, halfW(z)) * 0.97 - 0.03);
      const top = new THREE.Vector3(x, yDeck(z) + 0.68, z);
      group.add(stayBetween(new THREE.Vector3(x, yDeck(z) + 0.05, z), top, 0.018, alu));
      if (prev) group.add(stayBetween(prev, top, 0.015, alu));
      prev = top;
    }
  }

  // --- Détails : guindeau + davier à la proue, échelle de bain, pavillon
  const guindeau = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.1, 0.3), alu);
  guindeau.position.set(0, yDeck(halfL - 0.3) + 0.1, halfL - 0.35);
  const capot = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.12, 1.2), teckMat);
  capot.position.set(0, yDeck(3.8) + 0.06, 3.8); // capot de mouillage teck
  const echelle = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.05), teckMat);
  echelle.position.set(0, yT - 0.2, zs - 0.05);
  const drapeauColors = [0x0055a4, 0xf5f2ea, 0xef4135];
  drapeauColors.forEach((col, i) => {
    const bande = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.42, 0.02), mat(col));
    bande.position.set(0.02 - i * 0.2, 2.6, -5.2);
    group.add(bande);
  });

  group.add(coque, transom, bain, pont, roof, toit, atterr, table, piedTable,
    piedRoue, roue, matM, bome, voile, geno, etai, haubanG, haubanD, pataras,
    guindeau, capot, echelle, vitreAvant, ...vitrages);
  return group;
}

/*
INSTRUCTIONS D'INTÉGRATION (pour l'autre conversation) :

Le module exporte une seule fonction : buildHans350(group, opts).

1) L'ajouter comme 4e bateau du port, façon minimaliste :
   - Dans src/vehicles/Boat.js : importer buildHans350, et dans createMesh()
     ajouter la branche `else if (this.type === 'hans350') buildHans350(this.hull, { colors: c });`
     (les clés de CONFIG.boat.colors portent les mêmes noms que DEFAULT_COLORS :
     coque, lisere, antifouling, pont, verre, alu, voile ; il faudra ajouter
     cuir et noir, ou laisser les couleurs par défaut du module en ne passant
     pas opts.colors).
   - Dans src/config.js, section boat : ajouter 'hans350' dans types et dans
     chaque table (maxSpeed ~ 12, maxReverseSpeed ~ 3, turnSpeed ~ 0.9,
     interactDistance ~ 5.5, cameraDistance ~ 17, radius ~ 5.2).
   - Vérifier où les types sont attribués aux pontons (dock.type, probablement
     dans Game.js via CONFIG.boat.types) pour que l'un des pontons reçoive
     'hans350' ; ajouter 'le Hans 350' dans le getter label de Boat.
   - addOutline(this.hull, 1.06, ...) existant fonctionne tel quel (outline
     toon sur toutes les meshes ajoutées au groupe hull).

2) Test rapide hors jeu (console F12) :
   import('...').then(m => { const g = new THREE.Group(); m.buildHans350(g);
   window.__game.scene.add(g); g.position.set(x, 0.5, z); })
*/
