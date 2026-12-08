import * as THREE from 'three';

import { CONFIG } from '../config.js';
import { addOutline } from '../utils/Outline.js';

// Tour de la Marine — point culminant de l'île des Embiez (~64 m), d'après les
// photos de la tour réelle (Wikimedia Commons, CC BY-SA : « Tour de la marine »
// et « Île des Embiez, tombe Paul Ricard et tour de la Marine ») :
// - fût cylindrique au léger fruit, crépi crème patiné, debout sur un socle
//   en talus de pierre qui rattrape la pente du sommet
// - couronne crénelée : anneau de pierre en saillie (corniche), chemin de
//   ronde bas, 10 merlons à chaperon et terrasse ouverte (pas de toit)
// - porte en bois à pentures sous un encadrement de pierre, 4 marches d'accès
//   tournées vers le sentier (sud-ouest), petite fenêtre côté mer
// Remplace le bâtiment OSM posé à cet endroit (voir Buildings.js).
// Le joueur ne rentre pas : la porte reste fermée, les colliders bloquent.

export class Tower {

  constructor(scene, terrain) {
    this.scene = scene;
    this.terrain = terrain;
    this.group = new THREE.Group();
    this.colliders = []; // octogone de boîtes autour du socle (joueur/PNJ/véhicules)
    this.build();
    scene.add(this.group);
    console.log('[Tower] tour de la Marine posée à (' + CONFIG.tower.x.toFixed(1) + ',' + CONFIG.tower.z.toFixed(1) + ')');
  }

  build() {
    const c = CONFIG.tower;
    const g = this.group;
    const ext = new THREE.Group(); // sous-groupe avec outline toon
    g.add(ext);
    g.position.set(c.x, 0, c.z);
    g.rotation.y = c.yaw; // porte (+z local) vers le sentier
    const cosY = Math.cos(c.yaw), sinY = Math.sin(c.yaw);
    const toWorld = (lx, lz) => [c.x + lx * cosY + lz * sinY, c.z - lx * sinY + lz * cosY]; // local -> monde
    const y0 = this.terrain.heightAt(c.x, c.z); // sol au pied de la tour (sommet)
    const yS = y0 + c.baseRise;                 // dessus du socle = pied du fût
    const R = c.r, Rt = R * c.taper, H = c.shaftH;
    const yT = yS + H;                          // haut du fût

    const mat = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide, ...extra });
    const mur = mat(c.colors.mur);
    const pierre = mat(c.colors.pierre);
    const pierreSombre = mat(c.colors.pierreSombre);
    const bois = mat(c.colors.bois);
    const fer = mat(c.colors.fer);
    const verre = mat(c.colors.verre);
    const sol = mat(c.colors.sol);
    const rocher = mat(c.colors.rocher);

    const add = (mesh, x, y, z, rx = 0, ry = 0, rz = 0) => {
      mesh.position.set(x, y, z);
      mesh.rotation.set(rx, ry, rz);
      ext.add(mesh);
      return mesh;
    };
    const box = (w, h, d, m) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    const cyl = (rTop, rBottom, h, m, n = 28) => new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBottom, h, n), m);

    // --- Socle en talus : il descend jusqu'au terrain le plus bas de son emprise
    // (le sommet est en pente : le talus est enterré au nord et à découvert au sud)
    let lowGround = Infinity;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      lowGround = Math.min(lowGround, this.terrain.heightAt(...toWorld(Math.sin(a) * c.socle.rBottom, Math.cos(a) * c.socle.rBottom)));
    }
    const socleBottom = Math.min(lowGround, yS) - 0.6; // enfoncé sous le point le plus bas
    add(cyl(c.socle.rTop, c.socle.rBottom, yS - socleBottom, pierreSombre, 24), 0, (yS + socleBottom) / 2, 0);

    // --- Fût (léger fruit) + bandeau de pierre en pied de fût
    add(cyl(Rt, R, H, mur), 0, yS + H / 2, 0);
    add(cyl(R * 1.03, R * 1.05, 0.45, pierre), 0, yS + 0.225, 0);

    // --- Couronne : corniche en saillie, chemin de ronde, merlons et terrasse
    const co = c.cornice;
    const pp = c.parapet;
    add(cyl(Rt + 0.06, Rt + 0.06, 0.1, pierre), 0, yT - 0.05, 0);               // filet sous la corniche
    add(cyl(Rt + co.out, Rt + 0.02, co.h, pierre), 0, yT + co.h / 2, 0);        // corniche (chanfrein vers le haut)
    const yP = yT + co.h;                                                        // dessus de la corniche
    add(cyl(Rt * 0.95, Rt * 0.95, pp.sillH, mur), 0, yP + pp.sillH / 2, 0);      // chemin de ronde bas
    const ySill = yP + pp.sillH;
    const flr = new THREE.Mesh(new THREE.CircleGeometry(Rt * 0.95, 28), sol);    // dallage de la terrasse
    add(flr, 0, ySill + 0.01, 0, -Math.PI / 2, 0, 0);
    for (let i = 0; i < pp.merlons; i++) {
      const a = (i / pp.merlons) * Math.PI * 2;
      const rr = Rt * 0.95 - pp.merlonT / 2;
      const px = Math.sin(a) * rr, pz = Math.cos(a) * rr;
      add(box(pp.merlonW, pp.merlonH, pp.merlonT, mur), px, ySill + pp.merlonH / 2, pz, 0, a, 0);
      add(box(pp.merlonW + 0.1, 0.08, pp.merlonT + 0.08, pierre), px, ySill + pp.merlonH + 0.04, pz, 0, a, 0); // chaperon
    }

    // --- Porte : encadrement de pierre en saillie + vantail de bois à pentures
    const d = c.door;
    const fr = d.frame;
    add(box(fr, d.h + fr, 0.36, pierre), -(d.w / 2 + fr / 2), yS + (d.h + fr) / 2, R - 0.02); // piédroit gauche
    add(box(fr, d.h + fr, 0.36, pierre), (d.w / 2 + fr / 2), yS + (d.h + fr) / 2, R - 0.02);  // piédroit droit
    add(box(d.w + 2 * fr + 0.16, fr + 0.1, 0.4, pierre), 0, yS + d.h + fr / 2 + 0.05, R - 0.02); // linteau
    add(box(d.w, d.h, 0.34, bois), 0, yS + d.h / 2, R - 0.06);                               // vantail (épais : il entre dans le fruit du mur)
    add(box(0.46, 0.07, 0.07, fer), -0.26, yS + d.h * 0.74, R + 0.13);                       // penture haute
    add(box(0.46, 0.07, 0.07, fer), -0.26, yS + d.h * 0.26, R + 0.13);                       // penture basse
    add(new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), fer), 0.34, yS + d.h * 0.46, R + 0.13); // poignée

    // --- Marches devant la porte (leur hauteur s'adapte à la pente du terrain)
    const st = c.steps;
    for (let i = 0; i < st.count; i++) {
      const zz = c.socle.rTop + st.run * (i + 0.5);
      const top = yS - st.rise * (i + 1);
      const bottom = this.terrain.heightAt(...toWorld(0, zz)) - 0.35;
      const hh = Math.max(0.22, top - bottom);
      add(box(st.w - i * 0.08, hh, st.run * 1.06, pierre), 0, top - hh / 2, zz);
    }

    // --- Petite fenêtre côté mer : ouverture sombre affleurante + encadrement
    const wi = c.window;
    const rW = R - (wi.y / H) * (R - Rt);            // rayon du fût à cette hauteur
    const aW = wi.angle;
    const wx = Math.sin(aW) * (rW + 0.03), wz = Math.cos(aW) * (rW + 0.03);
    add(box(wi.w, wi.h, 0.06, verre), wx, yS + wi.y, wz, 0, aW, 0);                           // ouverture sombre
    add(box(wi.w + 0.2, 0.1, 0.14, pierre), wx, yS + wi.y - wi.h / 2 - 0.05, wz, 0, aW, 0);    // appui
    add(box(wi.w + 0.2, 0.1, 0.14, pierre), wx, yS + wi.y + wi.h / 2 + 0.05, wz, 0, aW, 0);    // linteau
    for (const s of [-1, 1]) {
      add(box(0.1, wi.h, 0.14, pierre), wx + Math.cos(aW) * s * (wi.w / 2 + 0.05), yS + wi.y, wz - Math.sin(aW) * s * (wi.w / 2 + 0.05), 0, aW, 0); // jambages
    }

    // --- Rochers au pied, pour fondre le socle dans le sommet rocheux
    for (const [a, rr, size] of c.rocks) {
      const lx = Math.sin(a) * rr, lz = Math.cos(a) * rr; // repère local du groupe
      const rock = new THREE.Mesh(new THREE.IcosahedronGeometry(size, 0), rocher);
      rock.position.set(lx, this.terrain.heightAt(...toWorld(lx, lz)) + size * 0.22, lz);
      rock.rotation.set(a * 0.9, a * 1.7, a * 0.4);
      rock.scale.set(1, 0.66, 0.86);
      ext.add(rock);
    }

    // outline toon sur tout l'extérieur
    addOutline(ext, CONFIG.props.outlineScale, CONFIG.props.outlineColor);

    // --- Colliders : octogone de boîtes autour du socle (porte fermée)
    const cl = c.collision;
    for (let i = 0; i < cl.segments; i++) {
      const a = (i / cl.segments) * Math.PI * 2 + Math.PI / cl.segments;
      const [cx, cz] = toWorld(Math.sin(a) * cl.radius, Math.cos(a) * cl.radius);
      this.colliders.push({
        cx, cz,
        w: cl.thickness, // épaisseur radiale
        d: cl.length,    // longueur tangentielle (les boîtes se chevauchent)
        yaw: c.yaw + a + Math.PI / 2,
      });
    }
  }
}
