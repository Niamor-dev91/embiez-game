import * as THREE from 'three';

import { CONFIG } from '../config.js';
import { addOutline } from '../utils/Outline.js';
import { mulberry32 } from '../utils/random.js';

// Phare du Grand Rouveau — îlot à ~1,4 km à l'ouest de l'île des Embiez, hors de
// la fenêtre MNT du terrain : l'îlot est donc reconstruit en procédural, à sa
// position réelle (WGS84 43.080278 N, 5.7675 E).
// D'après les photos (Wikimedia Commons, CC BY-SA) et le plan d'exécution de
// 1866 (POP Culture) :
// - îlot rocheux aplati au sommet, végétalisé, avec quelques rochers au pied
// - tour centrale CARRÉE de 13,20 m, galerie à encorbellement, lanterne vitrée
//   à coupole sombre, encadrée de 2 ailes basses (logements) à toit de tuiles
// - mur de clôture autour du plateau, petit ponton en béton côté île (est)
// - feu blanc à 2 occultations toutes les 6 s : la nuit, faisceau tournant
// L'îlot est enregistré comme disque de sol (Ground.addDisc) : on ne peut pas
// débarquer (comme en réalité, îlot protégé) mais il bloque les bateaux.

export class Lighthouse {

  constructor(scene, ground, dayNight) {
    this.scene = scene;
    this.ground = ground;
    this.dayNight = dayNight;
    this.group = new THREE.Group();
    this.t = 0;
    this.colliders = [];
    this.build();
    scene.add(this.group);
    console.log('[Lighthouse] phare du Grand Rouveau posé à (' + CONFIG.lighthouse.x.toFixed(0) + ',' + CONFIG.lighthouse.z.toFixed(0) + ')');
  }

  build() {
    const c = CONFIG.lighthouse;
    const g = this.group;
    g.position.set(c.x, 0, c.z);
    const mat = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide, ...extra });
    const add = (mesh, x, y, z, rx = 0, ry = 0, rz = 0) => {
      mesh.position.set(x, y, z);
      mesh.rotation.set(rx, ry, rz);
      g.add(mesh);
      return mesh;
    };
    const box = (w, h, d, m) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);

    this.buildIslet();
    const yTop = c.islet.top; // sommet plat de l'îlot (repère monde = repère local, y identique)

    // --- Complexe du phare, posé sur le plateau ---
    const ext = new THREE.Group(); // sous-groupe avec outline toon
    g.add(ext);
    const E = (mesh, x, y, z, rx = 0, ry = 0, rz = 0) => {
      mesh.position.set(x, y, z);
      mesh.rotation.set(rx, ry, rz);
      ext.add(mesh);
      return mesh;
    };
    const tower = mat(c.colors.tower);
    const pierre = mat(c.colors.pierre);
    const aile = mat(c.colors.aile);
    const tuile = mat(c.colors.tuile);
    const lanterne = mat(c.colors.lanterne);
    const fenetre = mat(c.colors.fenetre);
    const porte = mat(c.colors.porte);

    const tw = c.tower;
    // tour carrée + soubassement + 2 bandeaux de pierre
    E(box(tw.w + 0.7, tw.base, tw.w + 0.7, pierre), 0, yTop + tw.base / 2, 0);
    E(box(tw.w, tw.h, tw.w, tower), 0, yTop + tw.base + tw.h / 2, 0);
    for (const f of [0.35, 0.7]) {
      E(box(tw.w + 0.18, 0.28, tw.w + 0.18, pierre), 0, yTop + tw.base + tw.h * f, 0);
    }
    // porte (face est, côté île) + 2 fenêtres étroites
    E(box(1.3, 2.4, 0.3, pierre), 0, yTop + tw.base + 1.35, tw.w / 2 - 0.02);
    E(box(1.0, 2.1, 0.34, porte), 0, yTop + tw.base + 1.2, tw.w / 2 - 0.05);
    for (const f of [0.45, 0.75]) {
      E(box(0.6, 1.1, 0.12, fenetre), -tw.w / 4, yTop + tw.base + tw.h * f, tw.w / 2 + 0.02);
      E(box(0.6, 1.1, 0.12, fenetre), tw.w / 4, yTop + tw.base + tw.h * f, tw.w / 2 + 0.02);
    }
    // galerie à encorbellement au sommet
    const ga = c.gallery;
    E(box(tw.w + ga.over, ga.h, tw.w + ga.over, pierre), 0, yTop + tw.base + tw.h + ga.h / 2, 0);
    // lanterne vitrée + montants + coupole + girouette
    const la = c.lantern;
    const yLan = yTop + tw.base + tw.h + ga.h;
    this.lanternY = yLan + la.h / 2; // hauteur du feu (repère monde)
    E(new THREE.Mesh(new THREE.CylinderGeometry(la.r, la.r, la.h, 12), this.glassMat = mat(c.colors.verreNuit, { emissive: c.colors.verreNuit, emissiveIntensity: 0 })), 0, this.lanternY, 0);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      E(box(0.09, la.h, 0.09, lanterne), Math.sin(a) * la.r, this.lanternY, Math.cos(a) * la.r, 0, a, 0);
    }
    E(new THREE.Mesh(new THREE.CylinderGeometry(la.r + 0.15, la.r + 0.15, 0.18, 12), lanterne), 0, yLan + 0.09, 0); // socle de la lanterne
    E(new THREE.Mesh(new THREE.SphereGeometry(la.r * la.dome, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), lanterne), 0, yLan + la.h, 0); // coupole
    E(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.9, 6), lanterne), 0, yLan + la.h + la.r * la.dome + 0.45, 0); // girouette
    // 2 ailes de part et d'autre de la tour (axe x), toits à 2 pans de tuiles
    const wg = c.wings;
    for (const s of [-1, 1]) {
      const wx = s * (tw.w / 2 + wg.gap + wg.w / 2);
      E(box(wg.w, wg.h, wg.d, aile), wx, yTop + wg.h / 2, 0);
      // toit à 2 pans (prisme triangulaire) le long de l'aile : la forme est dans le
      // plan XY (x = profondeur du toit, y = hauteur), extrudée selon Z qui devient
      // l'axe X monde après rotation y = PI/2 ; le x local se projette en -Z monde,
      // donc le prisme se centre en z = 0 (et non décalé d'une demi-profondeur)
      const tri = new THREE.Shape();
      tri.moveTo(-wg.d / 2 - 0.4, 0); tri.lineTo(wg.d / 2 + 0.4, 0); tri.lineTo(0, wg.roofH); tri.closePath();
      E(new THREE.Mesh(new THREE.ExtrudeGeometry(tri, { depth: wg.w + 0.5, bevelEnabled: false }), tuile), wx - (wg.w + 0.5) / 2, yTop + wg.h, 0, 0, Math.PI / 2, 0);
      // fenêtres sur la façade est des ailes
      for (const f of [-0.3, 0.3]) {
        E(box(0.8, 1.2, 0.12, fenetre), wx + s * (wg.w / 2 + 0.02), yTop + 2.4, wg.d * f);
      }
      E(box(0.9, 1.9, 0.12, porte), wx - s * (wg.w / 2 - 0.02), yTop + 0.95, 0); // porte de l'aile (face tour)
    }
    // mur de clôture autour du plateau, avec une ouverture à l'est
    const wa = c.wall;
    const mx = tw.w / 2 + wg.gap + wg.w + wa.margin; // demi-largeur du complexe
    const mz = wg.d / 2 + wa.margin;
    E(box(2 * mx, wa.h, wa.t, pierre), 0, yTop + wa.h / 2, -mz);                       // mur nord
    E(box(wa.t, wa.h, 2 * mz, pierre), -mx, yTop + wa.h / 2, 0);                        // mur ouest
    E(box(wa.t, wa.h, 2 * mz, pierre), mx, yTop + wa.h / 2, 0);                         // mur est
    E(box(2 * mx - wa.gate, wa.h, wa.t, pierre), -wa.gate / 2, yTop + wa.h / 2, mz);    // mur sud, côté ouest
    E(box(2 * mx - wa.gate, wa.h, wa.t, pierre), wa.gate / 2, yTop + wa.h / 2, mz);      // mur sud, côté est (ouverture à l'est)
    // petit ponton en béton côté île (est), au niveau de la mer
    const pr = c.pier;
    const pier = mat(0xb8b2a4);
    add(box(pr.len, 0.4, pr.w, pier), pr.side * (c.islet.rBottom * 0.8 + pr.len / 2), 0.35, 0);
    for (const dx of [1.5, pr.len - 1.5]) {
      for (const dz of [-pr.w / 2 + 0.2, pr.w / 2 - 0.2]) {
        add(new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 2.2, 8), pier), pr.side * (c.islet.rBottom * 0.8 + dx), -0.6, dz);
      }
    }

    addOutline(ext, CONFIG.props.outlineScale, CONFIG.props.outlineColor);

    // --- Faisceau du feu (nuit) : 2 cônes opposés, pivot tournant à la lanterne ---
    const bm = c.beam;
    this.beamPivot = new THREE.Group();
    this.beamPivot.position.set(0, this.lanternY, 0);
    g.add(this.beamPivot);
    const beamMat = new THREE.MeshBasicMaterial({
      color: c.colors.beam, transparent: true, opacity: 0.32,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false,
    });
    this.beams = [];
    for (const s of [-1, 1]) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(bm.r, bm.len, 14, 1, true), beamMat);
      cone.rotation.z = s * Math.PI / 2; // sommet du cône sur la lanterne, base loin
      cone.position.set(s * bm.len / 2, 0, 0);
      this.beamPivot.add(cone);
      this.beams.push(cone);
    }
    // lueur dans la lanterne + point light
    this.glow = new THREE.Mesh(new THREE.SphereGeometry(la.r * 0.85, 12, 8), new THREE.MeshBasicMaterial({ color: c.colors.verreNuit, transparent: true, opacity: 0, fog: false }));
    this.glow.position.set(0, this.lanternY, 0);
    g.add(this.glow);
    this.lamp = new THREE.PointLight(0xfff2c8, 0, 160, 1.6);
    this.lamp.position.set(0, this.lanternY, 0);
    g.add(this.lamp);
    this.beamPivot.visible = false;
    this.glow.visible = false;

    // sol de l'îlot enregistré (bloque bateaux et joueur, même hors fenêtre MNT)
    if (this.ground) this.ground.addDisc(c.x, c.z, c.islet.rBottom * 0.82, c.islet.top);
  }

  // Îlot rocheux procédural : cône aplati au sommet, couleurs par altitude
  buildIslet() {
    const c = CONFIG.lighthouse;
    const il = c.islet;
    const h = il.top - il.bottom;
    const geo = new THREE.CylinderGeometry(il.rTop, il.rBottom, h, 36, 7, false);
    const pos = geo.attributes.position;
    const rand = mulberry32(20260608);
    const harm = []; // harmoniques d'angle pour un relief régulier
    for (let k = 0; k < 5; k++) harm.push({ a: rand() * Math.PI * 2, f: 2 + k * 2, p: (rand() - 0.5) * il.noise });
    const rock = new THREE.Color(c.colors.isletRock);
    const grass = new THREE.Color(c.colors.isletGrass);
    const sand = new THREE.Color(c.colors.isletSand);
    const colAttr = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const r = Math.hypot(x, z);
      const ang = Math.atan2(z, x);
      let n = 0;
      for (const hh of harm) n += Math.sin(ang * hh.f + hh.a) * hh.p;
      // sommet aplati (plateau) pour poser le phare
      if (y > h / 2 - il.flat) {
        y = h / 2;
        const k = 1 + n * 0.012;
        x *= k; z *= k;
      } else {
        const t = (y + h / 2) / h; // 0 en bas, 1 en haut
        const k = 1 + n * 0.02 * (1 - t * 0.5);
        x *= k; z *= k;
      }
      pos.setXYZ(i, x, y, z);
      // couleur selon l'altitude monde
      const yw = y + (il.top + il.bottom) / 2;
      const col = yw > 16 ? grass.clone() : (yw > 2.5 ? rock.clone().lerp(grass, (yw - 2.5) / 13.5) : (yw > -1 ? rock.clone().lerp(sand, (yw + 1) / 3.5) : sand.clone()));
      colAttr[i * 3] = col.r; colAttr[i * 3 + 1] = col.g; colAttr[i * 3 + 2] = col.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colAttr, 3));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    mesh.position.set(c.x, (il.top + il.bottom) / 2, c.z);
    this.scene.add(mesh);
    this.isletMesh = mesh;

    // rochers au pied de l'îlot (écueils)
    const rockMat = new THREE.MeshLambertMaterial({ color: c.colors.isletRock });
    const rrand = mulberry32(11);
    for (let i = 0; i < il.rocks; i++) {
      const a = (i / il.rocks) * Math.PI * 2 + rrand() * 0.8;
      const rr = il.rBottom * (0.95 + rrand() * 0.35);
      const size = 2 + rrand() * 3.5;
      const rock = new THREE.Mesh(new THREE.IcosahedronGeometry(size, 0), rockMat);
      rock.position.set(c.x + Math.cos(a) * rr, 0.4 + rrand() * 0.8, c.z + Math.sin(a) * rr);
      rock.scale.set(1, 0.55 + rrand() * 0.3, 0.8 + rrand() * 0.4);
      rock.rotation.y = rrand() * Math.PI;
      this.scene.add(rock);
    }

    // quelques buissons sur le plateau (l'îlot est végétalisé sur les photos)
    const bushMat = new THREE.MeshLambertMaterial({ color: c.colors.isletGrass });
    const brand = mulberry32(31);
    for (let i = 0; i < 7; i++) {
      const a = brand() * Math.PI * 2;
      const rr = 8 + brand() * (il.rTop - 12);
      const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(1.6 + brand() * 1.8, 1), bushMat);
      bush.position.set(c.x + Math.cos(a) * rr, il.top + 0.9, c.z + Math.sin(a) * rr);
      bush.scale.y = 0.7;
      this.scene.add(bush);
    }
  }

  // Faisceau tournant + feu à occultations, la nuit seulement
  update(delta) {
    const c = CONFIG.lighthouse;
    const bm = c.beam;
    this.t += delta;
    this.beamPivot.rotation.y += (Math.PI * 2 / bm.rev) * delta;
    const night = this.dayNight ? this.dayNight.isNight : false;
    // 2 occultations toutes les 6 s : feu allumé sur les intervalles, éteint sinon
    const t = this.t % bm.period;
    let on = false;
    for (const [a, b] of bm.flashes) if (t >= a && t <= b) on = true;
    const vis = night && on;
    this.beamPivot.visible = vis;
    this.glow.visible = vis;
    if (this.glassMat) this.glassMat.emissiveIntensity = vis ? 1.6 : 0;
    if (this.glow.visible) this.glow.material.opacity = bm.glow;
    this.lamp.intensity = vis ? 700 : 0;
  }
}
