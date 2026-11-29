import * as THREE from 'three';

import { CONFIG } from '../config.js';
import { addOutline } from '../utils/Outline.js';

// Chapelle Sainte-Cécile des Ambiés (île des Embiez, près du port) — modèle
// fidèle d'après les photos (Wikimedia Commons, CC BY-SA) :
// façade ocre à portique de 2 colonnes + entablement + fronton, arc en plein
// cintre au-dessus de la porte, 2 oculi, clocheton à cloche + croix, toit de
// tuiles à 2 pans, escalier avec murets. Porte double OUVERTE + intérieur
// modélisé : nef voûtée en berceau, bancs, autel avec croix.
// Remplace le bâtiment OSM généré à cet endroit (voir Buildings.js).

export class Chapel {

  constructor(scene, terrain) {
    this.scene = scene;
    this.terrain = terrain;
    this.group = new THREE.Group();
    this.colliders = []; // murs en OBB (porte exclue) pour joueur/PNJ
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
    const y0 = this.terrain.heightAt(c.x, c.z); // sol au centre
    const W = c.w, D = c.d, H = c.wallH;         // 12 x 14 m, murs 5,5 m
    const T = 0.4;                               // épaisseur des murs
    const mat = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide, ...extra });
    const ocre = mat(c.colors.ocre);
    const pierre = mat(c.colors.pierre);
    const tuile = mat(c.colors.tuile);
    const bois = mat(c.colors.bois);
    const boisClair = mat(c.colors.boisClair);
    const verre = mat(c.colors.verre, { transparent: true, opacity: 0.8 });
    const creme = mat(c.colors.creme);
    const dorure = mat(c.colors.dorure);

    const add = (mesh, x, y, z, rx = 0, ry = 0, rz = 0) => {
      mesh.position.set(x, y, z);
      mesh.rotation.set(rx, ry, rz);
      ext.add(mesh);
      return mesh;
    };
    const box = (w, h, d, m) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);

    // --- Murs (base enfoncée dans le sol, haut à y0 + H) ---
    const wallBase = y0 - 0.6;
    const wallH = H + 0.6;
    const wallY = wallBase + wallH / 2;
    // façade avant (z = +D/2) découpée pour la porte (2,0 m x 2,6 m, ouverte)
    const doorW = 2.0, doorH = 2.6;
    const segW = (W - doorW) / 2;
    add(box(segW, wallH, T, ocre), -(doorW / 2 + segW / 2), wallY, D / 2 - T / 2);
    add(box(segW, wallH, T, ocre), (doorW / 2 + segW / 2), wallY, D / 2 - T / 2);
    add(box(doorW, wallH - doorH, T, ocre), 0, y0 + doorH + (wallH - doorH) / 2, D / 2 - T / 2); // linteau
    // façade avant qui épouse la voûte aussi : demi-cylindre PLEIN (même rayon/centre) — le clocheton dépasse au sommet
    const murArcAv = new THREE.Mesh(
      new THREE.CylinderGeometry(W / 2 - 0.2, W / 2 - 0.2, T, 20, 1, false, Math.PI / 2, Math.PI),
      ocre
    );
    add(murArcAv, 0, y0 + H - 0.1, D / 2 - T / 2, Math.PI / 2, 0, 0);
    // arrière + latéraux pleins
    add(box(W, wallH, T, ocre), 0, wallY, -D / 2 + T / 2);
    // mur arrière qui épouse la voûte : demi-cylindre PLEIN (même rayon/centre que la voûte) -> plus de trou sous la voûte
    const murArc = new THREE.Mesh(
      new THREE.CylinderGeometry(W / 2 - 0.2, W / 2 - 0.2, T, 20, 1, false, Math.PI / 2, Math.PI),
      ocre
    );
    add(murArc, 0, y0 + H - 0.1, -D / 2 + T / 2, Math.PI / 2, 0, 0);
    add(box(T, wallH, D, ocre), -W / 2 + T / 2, wallY, 0);
    add(box(T, wallH, D, ocre), W / 2 - T / 2, wallY, 0);

    // --- Porte double vantail OUVERTE (vers l'intérieur) ---
    const vG = box(0.95, doorH, 0.08, bois); // vantaux OUVERTS : ajoutés à g, PAS à ext (pas d'outline noir)
    vG.position.set(-doorW / 4, y0 + doorH / 2, D / 2 - T / 2 - 0.05);
    vG.rotation.y = 1.25;
    g.add(vG);
    const vD = box(0.95, doorH, 0.08, bois);
    vD.position.set(doorW / 4, y0 + doorH / 2, D / 2 - T / 2 - 0.05);
    vD.rotation.y = -1.25;
    g.add(vD);
    // arc en plein cintre au-dessus de la porte + plaque
    const arc = new THREE.Mesh(new THREE.TorusGeometry(doorW / 2, 0.12, 8, 16, Math.PI), pierre);
    add(arc, 0, y0 + doorH, D / 2 - T / 2 + 0.02, 0, 0, 0);
    const plaque = add(box(1.1, 0.3, 0.06, pierre), 0, y0 + doorH + 0.25, D / 2 + 0.02);
    // tympan : demi-disque plein au-dessus de la porte, jusqu'en haut de l'arc
    const tympan = new THREE.Mesh(new THREE.CircleGeometry(doorW / 2, 20, 0, Math.PI), ocre);
    add(tympan, 0, y0 + doorH, D / 2 - T / 2 + 0.03);

    // --- Oculi (2 fenêtres rondes) sur la façade ---
    for (const s of [-1, 1]) {
      const oculus = new THREE.Mesh(new THREE.CircleGeometry(0.55, 20), verre);
      add(oculus, s * 3.4, y0 + 3.3, D / 2 + 0.01, 0, 0, 0);
      const cadre = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.06, 6, 20), pierre);
      add(cadre, s * 3.4, y0 + 3.3, D / 2 + 0.02);
    }

    // --- Portique : 2 colonnes + entablement + fronton ---
    for (const s of [-1, 1]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 3.4, 10), pierre);
      add(col, s * 1.8, y0 + 1.7, D / 2 + 0.55);
      add(box(0.6, 0.15, 0.6, pierre), s * 1.8, y0 + 0.08, D / 2 + 0.55); // base
      add(box(0.6, 0.15, 0.6, pierre), s * 1.8, y0 + 3.4, D / 2 + 0.55);  // chapiteau
    }
    add(box(4.4, 0.35, 1.0, pierre), 0, y0 + 3.75, D / 2 + 0.45); // entablement
    // fronton du porche (prisme triangulaire)
    const tri = new THREE.Shape();
    tri.moveTo(-2.2, 0); tri.lineTo(2.2, 0); tri.lineTo(0, 1.0); tri.closePath();
    const frontonPorche = new THREE.Mesh(new THREE.ExtrudeGeometry(tri, { depth: 0.8, bevelEnabled: false }), pierre);
    add(frontonPorche, 0, y0 + 3.9, D / 2 + 0.05);

    // (hauts des façades en arc de cercle = murs arc, voir ci-dessus)

    // clocheton (2 montants + arc + cloche)
    const clH = 2.2;
    add(box(0.35, clH, T, ocre), -0.55, y0 + H + 3.8 + clH / 2, D / 2 + 0.15);
    add(box(0.35, clH, T, ocre), 0.55, y0 + H + 3.8 + clH / 2, D / 2 + 0.15);
    const arcCl = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.17, 8, 12, Math.PI), ocre);
    add(arcCl, 0, y0 + H + 3.8 + clH, D / 2 + 0.15);
    // tympan du clocheton : bouche l'arc (plein jusqu'en haut de l'arche, vu des 2 côtés)
    const tymCl = new THREE.Mesh(new THREE.CircleGeometry(0.55, 16, 0, Math.PI), ocre);
    add(tymCl, 0, y0 + H + 3.8 + clH, D / 2 + 0.07);
    // cloche (dans le clocheton)
    const cloche = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.26, 0.4, 10), mat(0x8a6a2a));
    add(cloche, 0, y0 + H + 3.8 + clH - 0.35, D / 2 + 0.15);
    // croix au sommet
    add(box(0.08, 0.7, 0.08, pierre), 0, y0 + H + 3.8 + clH + 0.45, D / 2 + 0.15);
    add(box(0.45, 0.08, 0.08, pierre), 0, y0 + H + 3.8 + clH + 0.55, D / 2 + 0.15);

    // (pas de pans de toit : la voûte en berceau fait le dessus, visible de l'intérieur)

    // --- Fenêtres latérales (2 par côté, vitrées) ---
    for (const s of [-1, 1]) {
      for (const zz of [-D / 4, D / 4]) {
        const vitre = add(box(1.0, 1.6, 0.05, verre), s * (W / 2 + 0.01), y0 + 3.2, zz);
        const cadreF = add(box(1.2, 1.8, 0.08, pierre), s * (W / 2 + 0.03), y0 + 3.2, zz);
      }
    }

    // --- Intérieur : sol, voûte en berceau, bancs, autel ---
    add(box(W - 0.8, 0.1, D - 0.8, creme), 0, y0 + 0.05, 0); // sol nef
    // voûte en berceau (demi-cylindre, axe selon z) — visible de l'intérieur
    const voute = new THREE.Mesh(
      new THREE.CylinderGeometry(W / 2 - 0.2, W / 2 - 0.2, D - 0.8, 16, 1, true, Math.PI / 2, Math.PI), // thetaStart=PI/2 : couvre le HAUT après rotation.x=PI/2
      creme
    );
    add(voute, 0, y0 + H - 0.1, 0, Math.PI / 2, 0, 0);
    // bancs : 2 rangées de 3 de chaque côté de l'allée centrale
    for (const s of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const bz = -D / 2 + 3.2 + i * 2.2;
        const bx = s * 2.6;
        add(box(1.6, 0.08, 0.45, boisClair), bx, y0 + 0.45, bz);            // assise
        add(box(1.6, 0.55, 0.08, boisClair), bx, y0 + 0.75, bz + 0.24, -0.15); // dossier
        add(box(1.6, 0.45, 0.5, bois), bx, y0 + 0.22, bz);                    // pieds/base
      }
    }
    // autel au fond (mur arrière) : estrade + table + retable + croix + cierges
    add(box(3.0, 0.25, 1.4, pierre), 0, y0 + 0.12, -D / 2 + 1.1);
    add(box(1.7, 0.9, 0.8, creme), 0, y0 + 0.7, -D / 2 + 1.1);   // table d'autel
    add(box(2.0, 1.7, 0.15, pierre), 0, y0 + 1.6, -D / 2 + 0.45); // retable
    add(box(0.07, 0.6, 0.07, dorure), 0, y0 + 2.9, -D / 2 + 0.42); // croix
    add(box(0.4, 0.07, 0.07, dorure), 0, y0 + 2.85, -D / 2 + 0.42);
    for (const s of [-1, 1]) {
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.3, 6), creme), s * 0.5, y0 + 1.3, -D / 2 + 0.7); // cierges
    }

    // outline toon sur l'extérieur
    addOutline(ext, CONFIG.props.outlineScale, CONFIG.props.outlineColor);

    // --- Colliders (murs, OBB monde ; porte exclue) ---
    const cosY = Math.cos(c.yaw), sinY = Math.sin(c.yaw);
    const addC = (lx, lz, w, d) => {
      this.colliders.push({
        cx: c.x + lx * cosY + lz * sinY,
        cz: c.z - lx * sinY + lz * cosY,
        w, d, yaw: c.yaw,
      });
    };
    addC(-(doorW / 2 + segW / 2), D / 2 - T / 2, segW, T); // façade gauche
    addC(doorW / 2 + segW / 2, D / 2 - T / 2, segW, T);   // façade droite
    addC(0, -D / 2 + T / 2, W, T);                        // arrière
    addC(-W / 2 + T / 2, 0, T, D);                        // latéral G
    addC(W / 2 - T / 2, 0, T, D);                         // latéral D
  }
}
