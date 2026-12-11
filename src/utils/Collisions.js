// Collisions simples pour le personnage, les futurs PNJ et véhicules :
// un cercle (position + rayon) contre les boîtes orientées des bâtiments (OBB).

// Construit la liste des colliders depuis les bâtiments posés
export function buildColliders(buildings) {
  return buildings.map((b) => ({ cx: b.cx, cz: b.cz, w: b.w, d: b.d, yaw: b.yaw }));
}

// Renvoie true si le point (x, z) est dans un collider (avec une marge) :
// sert à refuser les waypoints des animaux au milieu d'un bâtiment.
// Pas de test vertical : conservateur, le point est bloqué à toute altitude.
export function pointBlocked(x, z, colliders, margin = 0) {
  if (!colliders || colliders.length === 0) return false;
  const list = colliders.queryNear ? colliders.queryNear(x, z, margin) : colliders;
  for (const c of list) {
    const yaw = c.yaw || 0;
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const dxm = x - c.cx;
    const dzm = z - c.cz;
    const lx = dxm * cosY - dzm * sinY;
    const lz = dxm * sinY + dzm * cosY;
    if (Math.abs(lx) < c.w / 2 + margin && Math.abs(lz) < c.d / 2 + margin) return true;
  }
  return false;
}

// Pousse le cercle A hors du cercle B (A cède, B a la priorité).
// Utilisé pour les collisions joueur <-> PNJ. Renvoie true si collision.
export function resolveCircleVsCircle(posA, radiusA, posB, radiusB) {
  let dx = posA.x - posB.x;
  let dz = posA.z - posB.z;
  let dist = Math.hypot(dx, dz);
  if (dist < 1e-6) { dx = 1; dz = 0; dist = 1; } // centres confondus
  const minDist = radiusA + radiusB;
  if (dist >= minDist) return false;
  const push = (minDist - dist) / dist;
  posA.x += dx * push;
  posA.z += dz * push;
  return true;
}

// Index spatial optionnel : attache à un tableau de colliders une fonction
// queryNear(x, z, r) qui ne renvoie que les boîtes des cellules voisines.
// resolveCollisions l'utilise automatiquement si elle est présente (sinon
// balayage complet). À réattacher après toute mutation du tableau
// (push/splice) : attachSpatialIndex(colliders).
export function attachSpatialIndex(colliders, cell = 16) {
  const grid = new Map();
  const key = (i, j) => (i + 2048) * 8192 + (j + 2048);
  for (const c of colliders) {
    // Demi-étendues MONDE de la boîte orientée (le yaw agrandit l'empreinte) :
    // sans ça, une boîte pivotée est enregistrée dans les cellules de son
    // empreinte non pivotée et des zones entières du mur n'ont AUCUNE
    // collision (le joueur et la caméra la traversent).
    const yaw = c.yaw || 0;
    const absCos = Math.abs(Math.cos(yaw));
    const absSin = Math.abs(Math.sin(yaw));
    const ew = absCos * ((c.w || 0) / 2) + absSin * ((c.d || 0) / 2);
    const ed = absSin * ((c.w || 0) / 2) + absCos * ((c.d || 0) / 2);
    const i0 = Math.floor((c.cx - ew) / cell), i1 = Math.floor((c.cx + ew) / cell);
    const j0 = Math.floor((c.cz - ed) / cell), j1 = Math.floor((c.cz + ed) / cell);
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        const k = key(i, j);
        let arr = grid.get(k);
        if (!arr) { arr = []; grid.set(k, arr); }
        arr.push(c);
      }
    }
  }
  colliders.queryNear = (x, z, r) => {
    const out = [];
    const i0 = Math.floor((x - r) / cell), i1 = Math.floor((x + r) / cell);
    const j0 = Math.floor((z - r) / cell), j1 = Math.floor((z + r) / cell);
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        const arr = grid.get(key(i, j));
        if (arr) for (const c of arr) out.push(c);
      }
    }
    return out;
  };
  return colliders;
}

// Pousse `pos` ({x, z}) hors des boîtes qui le contiennent.
// Les boîtes peuvent être orientées (c.yaw) : test OBB dans le repère local.
// Deux passes pour bien dégager les coins. Renvoie true si collision.
export function resolveCollisions(pos, radius, colliders) {
  let hit = false;
  // index spatial si présent, sinon balayage de tout le tableau
  const list = colliders.queryNear ? colliders.queryNear(pos.x, pos.z, radius) : colliders;
  for (let pass = 0; pass < 2; pass++) {
    for (const c of list) {
      // Collision verticale : au-dessus du haut du toit (c.maxY), on passe
      // (l'hélicoptère vole au-dessus des bâtiments sans être bloqué)
      if (c.maxY !== undefined && pos.y > c.maxY) continue;
      const yaw = c.yaw || 0;
      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);
      // point dans le repère local du bâtiment (rotation -yaw, convention three.js)
      const dxm = pos.x - c.cx;
      const dzm = pos.z - c.cz;
      const lx = dxm * cosY - dzm * sinY;
      const lz = dxm * sinY + dzm * cosY;
      const hw = c.w / 2 + radius;
      const hd = c.d / 2 + radius;
      if (Math.abs(lx) >= hw || Math.abs(lz) >= hd) continue;
      hit = true;
      // On pousse sur l'axe local de pénétration minimale
      const px = hw - Math.abs(lx);
      const pz = hd - Math.abs(lz);
      let pushX = 0;
      let pushZ = 0;
      if (px < pz) pushX = lx >= 0 ? px : -px;
      else pushZ = lz >= 0 ? pz : -pz;
      // retour dans le repère monde (rotation +yaw, convention three.js)
      pos.x += pushX * cosY + pushZ * sinY;
      pos.z += -pushX * sinY + pushZ * cosY;
    }
  }
  return hit;
}
