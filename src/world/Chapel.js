import * as THREE from 'three';

import { CONFIG } from '../config.js';
import { addOutline } from '../utils/Outline.js';

// Chapelle Sainte-Cécile des Ambiés (île des Embiez, près du port) — modèle
// fidèle d'après les photos de la chapelle réelle (Wikimedia Commons CC BY-SA
// + photos tourisme du Var) :
// - murs ocre jaune, pierre claire, toit à 2 pans de tuiles canal terracotta
//   avec débords, rives de pignon et faîtage
// - façade : portique à 2 hautes colonnes + entablement + grand fronton triangulaire
//   dont le sommet monte jusqu'à la base du clocheton (oculus dans le fronton),
//   porte principale encadrée de 2 pilastres + arc en plein cintre + plaque,
//   2 oculi ronds + 2 petites portes latérales sous les oculi
// - clocheton sur le faîte avec cloche visible et chapeau en bâtière
// - terrasse (perron) sur toute la largeur du bâtiment, grand escalier avec murets,
//   2 grands piliers blancs aux angles + 2 piliers en bas de l'escalier, statue blanche
// - fenêtres latérales en arc plein cintre à grille (3 par côté)
// - porte double OUVERTE + intérieur : nef dallée, bancs, autel avec croix
// Remplace le bâtiment OSM généré à cet endroit (voir Buildings.js).

export class Chapel {

  constructor(scene, terrain, ground) {
    this.scene = scene;
    this.terrain = terrain;
    this.ground = ground;
    this.group = new THREE.Group();
    this.colliders = []; // murs/obstacles en OBB (portes exclues) pour joueur/PNJ
    this.build();
    scene.add(this.group);
    console.log('[Chapel] chapelle Sainte-Cécile posée à (' + CONFIG.chapel.x.toFixed(0) + ',' + CONFIG.chapel.z.toFixed(0) + ')');
  }

  build() {
    const c = CONFIG.chapel;
    const g = this.group;
    const ext = new THREE.Group(); // sous-groupe avec outline (sans les vantaux ouverts)
    g.add(ext);
    g.position.set(c.x, 0, c.z);
    g.rotation.y = c.yaw; // façade (+z local) tournée vers le spawn/port
    const y0 = this.terrain.heightAt(c.x, c.z); // esplanade devant la chapelle (aplatie)
    const yF = y0 + c.floorRise;                // dallage de la terrasse et de la nef
    const cosY = Math.cos(c.yaw), sinY = Math.sin(c.yaw);
    const toWorld = (lx, lz) => [c.x + lx * cosY + lz * sinY, c.z - lx * sinY + lz * cosY];
    const W = c.w, D = c.d, H = c.wallH;         // 12 x 14 m, murs de 5,5 m au-dessus du dallage
    const T = 0.4;                               // épaisseur des murs
    const wallBase = y0 - 0.6;                   // base des murs enfoncée dans le sol
    const wallTop = yF + H;                      // haut des murs rectangulaires
    const rise = (W / 2) * Math.tan(c.roofPitch); // hauteur du pignon
    const ov = c.roofOverhang;                   // débord du toit
    const mat = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide, ...extra });
    const ocre = mat(c.colors.ocre);
    const pierre = mat(c.colors.pierre);
    const tuile = mat(c.colors.tuile);
    const bois = mat(c.colors.bois);
    const boisClair = mat(c.colors.boisClair);
    const verre = mat(c.colors.verre);
    const creme = mat(c.colors.creme);
    const dorure = mat(c.colors.dorure);
    const statueMat = mat(c.colors.statue);

    const add = (mesh, x, y, z, rx = 0, ry = 0, rz = 0) => {
      mesh.position.set(x, y, z);
      mesh.rotation.set(rx, ry, rz);
      ext.add(mesh);
      return mesh;
    };
    const box = (w, h, d, m) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);

    // --- Murs rectangulaires + pignons triangulaires (façade avant et arrière) ---
    const wallH = wallTop - wallBase;
    const wallY = wallBase + wallH / 2;
    const doorW = 2.0, doorH = 2.6; // porte principale
    const sd = c.sideDoors;         // petites portes latérales
    // façade avant (z = +D/2) découpée pour les 3 ouvertures (portes latérales fermées)
    const openings = [
      { x0: -sd.x - sd.w / 2, x1: -sd.x + sd.w / 2, h: sd.h },
      { x0: -doorW / 2, x1: doorW / 2, h: doorH },
      { x0: sd.x - sd.w / 2, x1: sd.x + sd.w / 2, h: sd.h },
    ];
    let cursor = -W / 2;
    for (const o of openings) {
      if (o.x0 > cursor) add(box(o.x0 - cursor, wallH, T, ocre), (cursor + o.x0) / 2, wallY, D / 2 - T / 2);
      add(box(o.x1 - o.x0, wallTop - (yF + o.h), T, ocre), (o.x0 + o.x1) / 2, (yF + o.h + wallTop) / 2, D / 2 - T / 2); // linteau
      add(box(o.x1 - o.x0, yF - wallBase, T, ocre), (o.x0 + o.x1) / 2, (wallBase + yF) / 2, D / 2 - T / 2);             // seuil
      cursor = o.x1;
    }
    if (cursor < W / 2) add(box(W / 2 - cursor, wallH, T, ocre), (cursor + W / 2) / 2, wallY, D / 2 - T / 2);
    // arrière + latéraux pleins
    add(box(W, wallH, T, ocre), 0, wallY, -D / 2 + T / 2);
    add(box(T, wallH, D, ocre), -W / 2 + T / 2, wallY, 0);
    add(box(T, wallH, D, ocre), W / 2 - T / 2, wallY, 0);
    // pignons (triangles pleins) au-dessus des façades avant et arrière
    const triG = new THREE.Shape();
    triG.moveTo(-W / 2, 0); triG.lineTo(W / 2, 0); triG.lineTo(0, rise); triG.closePath();
    add(new THREE.Mesh(new THREE.ExtrudeGeometry(triG, { depth: T, bevelEnabled: false }), ocre), 0, wallTop, D / 2 - T / 2);
    add(new THREE.Mesh(new THREE.ExtrudeGeometry(triG, { depth: T, bevelEnabled: false }), ocre), 0, wallTop, -D / 2 + T / 2, 0, Math.PI, 0);
    // (l'oculus rond est dans le pignon intermédiaire, voir plus bas)

    // --- Toit à 2 pans (tuiles canal) avec débords, rives de pignon et faîtage ---
    const halfSpan = W / 2 + ov;
    const slopeLen = Math.hypot(halfSpan, rise);
    const slopeA = Math.atan2(rise, halfSpan);
    for (const s of [-1, 1]) {
      add(box(slopeLen, 0.12, D + 2 * ov, tuile), s * halfSpan / 2, wallTop + rise / 2, 0, 0, 0, -s * slopeA); // pan
      for (const zz of [D / 2 + ov / 2, -D / 2 - ov / 2]) {
        add(box(slopeLen, 0.1, 0.16, tuile), s * halfSpan / 2, wallTop + rise / 2, zz, 0, 0, -s * slopeA); // rive
      }
      add(box(0.28, 0.2, D + 2 * ov, pierre), s * (halfSpan + 0.05), wallTop - 0.06, 0); // gouttière à l'égout
      // plafond intérieur (plâtre crème) sous le pan
      add(box(slopeLen - 0.3, 0.06, D - 0.6, creme), s * halfSpan / 2, wallTop + rise / 2 - 0.2, 0, 0, 0, -s * slopeA);
    }
    add(box(0.34, 0.2, D + 2 * ov, tuile), 0, wallTop + rise + 0.06, 0); // faîtage

    // --- Clocheton sur le faîte près de la façade, porté par le petit pignon sommital ---
    // Sommets des 3 niveaux empilés : fronton du portique, pignon intermédiaire (oculus), petit pignon
    const apexPorch = wallTop + rise * c.porch.apexRise;        // sommet du fronton sur les colonnes
    const apexMid = apexPorch + c.midPed.h;                      // sommet du pignon à oculus
    const zc = D / 2 - 0.8;
    const clBase = apexMid + 0.2; // le clocheton repose sur le petit pignon sommital
    const clH = 2.0, clW = 1.7;
    add(box(0.28, clH, clW, ocre), -clW / 2 + 0.14, clBase + clH / 2, zc);  // montant G
    add(box(0.28, clH, clW, ocre), clW / 2 - 0.14, clBase + clH / 2, zc);   // montant D
    add(box(clW, clH, 0.28, ocre), 0, clBase + clH / 2, zc - clW / 2 + 0.14);          // fond
    add(box(clW, 0.35, 0.28, ocre), 0, clBase + clH - 0.175, zc + clW / 2 - 0.14);     // linteau avant
    add(new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.14, 8, 12, Math.PI), ocre), 0, clBase + clH - 0.6, zc + clW / 2 - 0.14); // arc de la baie
    add(new THREE.Mesh(new THREE.CircleGeometry(0.5, 16, 0, Math.PI), ocre), 0, clBase + clH - 0.6, zc + 0.2); // tympan
    add(new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.28, 0.45, 10), mat(0x8a6a2a)), 0, clBase + clH - 0.85, zc + 0.1); // cloche
    const capHalf = clW / 2 + 0.15, capRise = 0.5;
    const capLen = Math.hypot(capHalf, capRise), capA = Math.atan2(capRise, capHalf);
    for (const s of [-1, 1]) {
      add(box(capLen, 0.09, clW + 0.3, tuile), s * capHalf / 2, clBase + clH + capRise / 2, zc, 0, 0, -s * capA); // pan du chapeau
    }
    const triC = new THREE.Shape();
    triC.moveTo(-capHalf, 0); triC.lineTo(capHalf, 0); triC.lineTo(0, capRise); triC.closePath();
    add(new THREE.Mesh(new THREE.ExtrudeGeometry(triC, { depth: 0.09, bevelEnabled: false }), ocre), 0, clBase + clH, zc + clW / 2 + 0.06);
    add(new THREE.Mesh(new THREE.ExtrudeGeometry(triC, { depth: 0.09, bevelEnabled: false }), ocre), 0, clBase + clH, zc - clW / 2 - 0.15, 0, Math.PI, 0);

    // --- Porte principale double vantail OUVERTE (seuil à yF) ---
    const vG = box(0.95, doorH, 0.08, bois); // vantaux OUVERTS : ajoutés à g, PAS à ext (pas d'outline noir)
    vG.position.set(-doorW / 4, yF + doorH / 2, D / 2 - T / 2 - 0.05);
    vG.rotation.y = 1.25;
    g.add(vG);
    const vD = box(0.95, doorH, 0.08, bois);
    vD.position.set(doorW / 4, yF + doorH / 2, D / 2 - T / 2 - 0.05);
    vD.rotation.y = -1.25;
    g.add(vD);
    // encadrement : 2 pilastres + arc en plein cintre + tympan + plaque
    for (const s of [-1, 1]) {
      add(box(0.32, doorH + 0.8, 0.28, pierre), s * (doorW / 2 + 0.16), yF + (doorH + 0.8) / 2, D / 2 + 0.02);
    }
    add(new THREE.Mesh(new THREE.TorusGeometry(doorW / 2 + 0.16, 0.13, 8, 16, Math.PI), pierre), 0, yF + doorH, D / 2 + 0.02);
    add(new THREE.Mesh(new THREE.CircleGeometry(doorW / 2 + 0.16, 20, 0, Math.PI), ocre), 0, yF + doorH, D / 2 - 0.05);
    add(box(1.3, 0.36, 0.08, pierre), 0, yF + doorH + 0.42, D / 2 + 0.05); // plaque « CHAPELLE SAINTE CÉCILE »

    // --- 2 petites portes latérales fermées, sous les oculi ---
    for (const s of [-1, 1]) {
      const dx = s * sd.x;
      add(box(sd.w, sd.h, 0.07, bois), dx, yF + sd.h / 2, D / 2 + 0.03); // vantail fermé
      add(box(0.16, sd.h + 0.2, 0.2, pierre), dx - (sd.w / 2 + 0.08), yF + (sd.h + 0.2) / 2, D / 2 + 0.02); // montant G
      add(box(0.16, sd.h + 0.2, 0.2, pierre), dx + (sd.w / 2 + 0.08), yF + (sd.h + 0.2) / 2, D / 2 + 0.02); // montant D
      add(box(sd.w + 0.5, 0.2, 0.2, pierre), dx, yF + sd.h + 0.1, D / 2 + 0.02); // linteau
    }
    // --- 2 oculi ronds au-dessus des petites portes ---
    for (const s of [-1, 1]) {
      add(new THREE.Mesh(new THREE.CircleGeometry(0.55, 20), verre), s * c.oculusX, yF + 3.4, D / 2 + 0.01);
      add(new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.07, 6, 20), pierre), s * c.oculusX, yF + 3.4, D / 2 + 0.02);
    }

    // --- Portique : terrasse pleine largeur, 2 hautes colonnes + entablement + grand fronton ---
    const pd = c.porchDepth;
    const perronW = W; // la terrasse fait toute la largeur du bâtiment
    const yP = yF + 0.12; // dessus de la terrasse
    add(box(perronW, yP - wallBase, pd + 0.5, pierre), 0, (wallBase + yP) / 2, D / 2 + pd / 2 - 0.2);
    for (const s of [-1, 1]) {
      add(box(0.35, 0.75, pd + 0.5, pierre), s * (perronW / 2 - 0.175), yP + 0.375, D / 2 + pd / 2 - 0.2); // balustrade de rive
    }
    // colonnes hautes : de la terrasse jusqu'à l'entablement, fronton triangulaire
    // dont le sommet monte jusqu'au toit (apexPorch)
    const pedW = c.porch.pedW, pedH = c.porch.pedH;
    const apexY = apexPorch;       // sommet du fronton sur les 2 colonnes
    const pedBaseY = apexY - pedH; // base du triangle
    const entH = 0.4;
    const entY = pedBaseY - entH;  // dessus de l'entablement
    const colH = entY - yP;
    const colZ = D / 2 + pd - 0.6;
    for (const s of [-1, 1]) {
      const colX = s * c.porch.colX;
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, colH, 12), pierre), colX, yP + colH / 2, colZ);
      add(box(0.66, 0.18, 0.66, pierre), colX, yP + 0.09, colZ);          // base
      add(box(0.66, 0.18, 0.66, pierre), colX, yP + colH - 0.09, colZ);   // chapiteau
    }
    add(box(pedW + 0.4, entH, 1.2, pierre), 0, entY + entH / 2, colZ); // entablement
    const triP = new THREE.Shape();
    triP.moveTo(-pedW / 2, 0); triP.lineTo(pedW / 2, 0); triP.lineTo(0, pedH); triP.closePath();
    const pedZ = colZ - 0.55;
    add(new THREE.Mesh(new THREE.ExtrudeGeometry(triP, { depth: 1.1, bevelEnabled: false }), ocre), 0, entY + entH, pedZ); // fronton
    const rakeLen = Math.hypot(pedW / 2, pedH), rakeA = Math.atan2(pedH, pedW / 2);
    for (const s of [-1, 1]) {
      add(box(rakeLen + 0.15, 0.07, 1.15, tuile), s * pedW / 4, entY + entH + pedH / 2, pedZ + 0.55, 0, 0, -s * rakeA); // rives du fronton
    }
    // --- Premier pignon au-dessus du fronton (≈4 m de large) avec l'oculus rond ---
    const mp = c.midPed;
    const triM = new THREE.Shape();
    triM.moveTo(-mp.w / 2, 0); triM.lineTo(mp.w / 2, 0); triM.lineTo(0, mp.h); triM.closePath();
    add(new THREE.Mesh(new THREE.ExtrudeGeometry(triM, { depth: 0.25, bevelEnabled: false }), ocre), 0, apexY, D / 2 + 0.02); // pignon intermédiaire
    const rakeM = Math.hypot(mp.w / 2, mp.h), rakeMA = Math.atan2(mp.h, mp.w / 2);
    for (const s of [-1, 1]) {
      add(box(rakeM + 0.12, 0.07, 0.3, tuile), s * mp.w / 4, apexY + mp.h / 2, D / 2 + 0.15, 0, 0, -s * rakeMA); // rives
    }
    const ocY = apexY + mp.h * 0.5; // oculus dans ce pignon
    add(new THREE.Mesh(new THREE.CircleGeometry(0.5, 16), verre), 0, ocY, D / 2 + 0.28);
    add(new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.07, 6, 16), pierre), 0, ocY, D / 2 + 0.29);
    // --- Petit pignon sommital (son sommet = l'arête du toit), qui porte le clocheton ---
    const bpW = 2.4, bpH = wallTop + rise - apexMid; // sommet sur l'arête
    const triB = new THREE.Shape();
    triB.moveTo(-bpW / 2, 0); triB.lineTo(bpW / 2, 0); triB.lineTo(0, bpH); triB.closePath();
    add(new THREE.Mesh(new THREE.ExtrudeGeometry(triB, { depth: 0.25, bevelEnabled: false }), ocre), 0, apexMid, D / 2 + 0.02);
    const rakeB = Math.hypot(bpW / 2, bpH), rakeBA = Math.atan2(bpH, bpW / 2);
    for (const s of [-1, 1]) {
      add(box(rakeB + 0.12, 0.07, 0.3, tuile), s * bpW / 4, apexMid + bpH / 2, D / 2 + 0.15, 0, 0, -s * rakeBA); // rives
    }

    // --- Fenêtres latérales : 3 par côté, arc en plein cintre à grille ---
    const winShape = (k) => {
      const w = 0.5 * k, sh = new THREE.Shape();
      sh.moveTo(-w, -1.05 * k);
      sh.lineTo(-w, 0);
      sh.absarc(0, 0, w, Math.PI, 0, true);
      sh.lineTo(w, -1.05 * k);
      sh.closePath();
      return sh;
    };
    for (const s of [-1, 1]) {
      for (const zz of [-D / 2 + 3, 0, D / 2 - 3]) {
        add(new THREE.Mesh(new THREE.ExtrudeGeometry(winShape(1.28), { depth: 0.12, bevelEnabled: false }), pierre), s * (W / 2 + 0.02), yF + 3.1, zz, 0, s * Math.PI / 2, 0);
        add(new THREE.Mesh(new THREE.ExtrudeGeometry(winShape(1.0), { depth: 0.06, bevelEnabled: false }), verre), s * (W / 2 - 0.02), yF + 3.1, zz, 0, s * Math.PI / 2, 0);
      }
    }

    // --- Escalier + murets vers l'esplanade, piliers, statue ---
    const st = c.stairs;
    const n = Math.max(1, Math.round(c.floorRise / st.stepH));
    const stepH = c.floorRise / n;
    const z1 = D / 2 + pd; // bord avant de la terrasse
    for (let i = 1; i <= n; i++) {
      const topY = yP - i * stepH;
      add(box(st.width, topY - (y0 - 0.3), st.stepD, pierre), 0, (topY + y0 - 0.3) / 2, z1 + st.stepD * (i - 0.5));
    }
    const run = n * st.stepD, drop = yP - y0;
    const murLen = Math.hypot(run, drop), murA = Math.atan2(drop, run);
    for (const s of [-1, 1]) {
      add(box(0.35, 0.8, murLen + 0.3, pierre), s * (st.width / 2 + 0.175), (yP + y0) / 2 + 0.4, z1 + run / 2, murA, 0, 0); // muret incliné
      // pilier en bas de l'escalier (base posée sur le vrai sol, même si le replat aplati déborde)
      const px = s * (st.width / 2 + 1.0), pz = z1 + run + 0.9;
      const pb = this.terrain.heightAt(...toWorld(px, pz));
      add(box(0.75, 0.5, 0.75, pierre), px, pb + 0.25, pz);
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 1.7, 10), pierre), px, pb + 1.35, pz);
      add(box(0.55, 0.12, 0.55, pierre), px, pb + 2.2, pz);
      // grand pilier blanc à l'angle avant de la terrasse
      const gx = s * (perronW / 2 - 0.5), gz = z1 - 0.4;
      add(box(1.0, 0.9, 1.0, pierre), gx, yP + 0.45, gz); // plinthe
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.27, 2.6, 10), pierre), gx, yP + 0.9 + 1.3, gz);
      add(box(0.62, 0.16, 0.62, pierre), gx, yP + 0.9 + 2.6, gz); // chapiteau
    }
    // statue blanche sur la terrasse, à droite de l'escalier
    const sx = st.width / 2 + 1.3, sz = z1 - 0.7;
    add(box(0.7, 1.0, 0.7, pierre), sx, yP + 0.5, sz);
    add(new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 0.95, 8), statueMat), sx, yP + 1.475, sz);
    add(new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 6), statueMat), sx, yP + 2.1, sz);

    // --- Intérieur (au niveau du dallage yF) : bancs, autel avec croix, cierges ---
    add(box(W - 0.8, 0.12, D - 0.8, creme), 0, yF + 0.06, 0); // dallage de la nef
    for (const s of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const bz = -D / 2 + 3.2 + i * 2.2;
        const bx = s * 2.6;
        add(box(1.6, 0.08, 0.45, boisClair), bx, yF + 0.45, bz);            // assise
        add(box(1.6, 0.55, 0.08, boisClair), bx, yF + 0.75, bz + 0.24, -0.15); // dossier
        add(box(1.6, 0.45, 0.5, bois), bx, yF + 0.22, bz);                    // pieds/base
      }
    }
    add(box(3.0, 0.25, 1.4, pierre), 0, yF + 0.12, -D / 2 + 1.1);   // estrade
    add(box(1.7, 0.9, 0.8, creme), 0, yF + 0.7, -D / 2 + 1.1);       // table d'autel
    add(box(2.0, 1.7, 0.15, pierre), 0, yF + 1.6, -D / 2 + 0.45);    // retable
    add(box(0.07, 0.6, 0.07, dorure), 0, yF + 2.9, -D / 2 + 0.42);   // croix
    add(box(0.4, 0.07, 0.07, dorure), 0, yF + 2.85, -D / 2 + 0.42);
    for (const s of [-1, 1]) {
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.3, 6), creme), s * 0.5, yF + 1.3, -D / 2 + 0.7); // cierges
    }

    // outline toon sur l'extérieur
    addOutline(ext, CONFIG.props.outlineScale, CONFIG.props.outlineColor);

    // --- Colliders (murs, obstacles en OBB monde ; portes exclues) + plateformes franchissables ---
    const addC = (lx, lz, w, d) => {
      this.colliders.push({
        cx: c.x + lx * cosY + lz * sinY,
        cz: c.z - lx * sinY + lz * cosY,
        w, d, yaw: c.yaw,
      });
    };
    const addP = (lx, lz, w, d, y) => {
      if (this.ground) {
        this.ground.addPlatform(c.x + lx * cosY + lz * sinY, c.z - lx * sinY + lz * cosY, w, d, y, c.yaw);
      }
    };
    // façade : 2 grands segments (les petites portes latérales sont fermées)
    const segW = (W - doorW) / 2;
    addC(-(doorW / 2 + segW / 2), D / 2 - T / 2, segW, T);
    addC(doorW / 2 + segW / 2, D / 2 - T / 2, segW, T);
    addC(0, -D / 2 + T / 2, W, T);                        // arrière
    addC(-W / 2 + T / 2, 0, T, D);                        // latéral G
    addC(W / 2 - T / 2, 0, T, D);                         // latéral D
    const segFront = (perronW - st.width) / 2;            // façade de la terrasse de part et d'autre de l'escalier
    addC(-(st.width / 2 + segFront / 2), z1, segFront, 0.4);
    addC(st.width / 2 + segFront / 2, z1, segFront, 0.4);
    for (const s of [-1, 1]) {
      addC(s * c.porch.colX, colZ, 0.65, 0.65);                           // colonnes hautes du portique
      addC(s * (perronW / 2 - 0.175), D / 2 + pd / 2 - 0.2, 0.35, pd + 0.5); // balustrades de rive
      addC(s * (st.width / 2 + 0.175), z1 + run / 2, 0.4, run);           // murets de l'escalier
      addC(s * (st.width / 2 + 1.0), z1 + run + 0.9, 0.75, 0.75);         // piliers en bas de l'escalier
      addC(s * (perronW / 2 - 0.5), z1 - 0.4, 1.0, 1.0);                  // grands piliers d'angle
    }
    addC(st.width / 2 + 1.3, z1 - 0.7, 0.7, 0.7);                         // statue
    // plateformes : nef, terrasse et chaque marche (le joueur monte l'escalier marche par marche)
    addP(0, 0, W - 0.8, D - 0.8, yF + 0.12);
    addP(0, D / 2 + pd / 2 - 0.2, perronW, pd + 0.5, yP);
    for (let i = 1; i <= n; i++) {
      addP(0, z1 + st.stepD * (i - 0.5), st.width, st.stepD, yP - i * stepH + 0.02);
    }
  }
}
