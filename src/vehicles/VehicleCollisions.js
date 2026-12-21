import { CONFIG } from '../config.js';
import { resolveCircleVsCircle, resolveCollisions, vehicleObb, circleHitsObb } from '../utils/Collisions.js';
import { damageVehicle } from './VehicleHealth.js';

// --- Passes génériques de collisions entre véhicules ------------------------
// Complète les passes spécifiques de Game.update (voiture du joueur, trafic,
// PNJ) : les paires qu'elles ne couvrent pas (bateaux entre eux, bateaux vs
// voiture/hélico, wagons...) se repoussent SANS dégâts (les dégâts restent
// gérés par les passes spécifiques, pour ne rien changer à l'équilibrage).
// Le bateau de contrebande de la mission 4 n'est pas dans game.vehicles :
// il est géré par sa mission (éperonnage).

// Deux éléments du MÊME train (locomotive <-> ses wagons) : rigides, liés
// par la traîne — on ne les sépare pas.
function sameTrain(a, b) {
  if (a.isWagon && b.isWagon) return a.train === b.train;
  if (a.isWagon) return b === a.train;
  if (b.isWagon) return a === b.train;
  return false;
}

// --- Forme de collision véhicules : coque OBB (bateaux) ou cercle ----------

// Test PUR : les deux véhicules se touchent-ils ?
export function vehiclesOverlap(a, b) {
  const oa = vehicleObb(a), ob = vehicleObb(b);
  if (oa && ob) return obbOverlap(oa, ob);
  if (oa) return circleHitsObb(b.pos.x, b.pos.z, b.radius || 2, oa);
  if (ob) return circleHitsObb(a.pos.x, a.pos.z, a.radius || 2, ob);
  return Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z) < (a.radius || 2) + (b.radius || 2);
}

// SAT 2 boîtes orientées (axes des deux boîtes) : true si chevauchement.
function obbOverlap(oa, ob) {
  const axes = [];
  for (const o of [oa, ob]) {
    const c = Math.cos(o.yaw || 0), s = Math.sin(o.yaw || 0);
    axes.push([c, s], [-s, c]);
  }
  for (const [ux, uz] of axes) {
    const proj = (o) => {
      const c = Math.cos(o.yaw || 0), s = Math.sin(o.yaw || 0);
      const mid = o.cx * ux + o.cz * uz;
      const r = Math.abs(c * ux + s * uz) * o.w / 2 + Math.abs(-s * ux + c * uz) * o.d / 2;
      return [mid - r, mid + r];
    };
    const [a0, a1] = proj(oa), [b0, b1] = proj(ob);
    if (a1 < b0 || b1 < a0) return false;
  }
  return true;
}

// Sépare deux véhicules qui se touchent (repousse les DEUX, comme avant) :
// coque OBB pour les bateaux, cercle pour les autres. Renvoie true si collision.
export function separateVehicles(a, b) {
  const oa = vehicleObb(a), ob = vehicleObb(b);
  if (oa && ob) {
    // deux coques : poussée sur l'axe de pénétration minimale (SAT)
    if (!obbOverlap(oa, ob)) return false;
    let best = null;
    for (const o of [oa, ob]) {
      const c = Math.cos(o.yaw || 0), s = Math.sin(o.yaw || 0);
      for (const [ux, uz] of [[c, s], [-s, c]]) {
        const proj = (p) => {
          const co = Math.cos(p.yaw || 0), so = Math.sin(p.yaw || 0);
          const mid = p.cx * ux + p.cz * uz;
          const r = Math.abs(co * ux + so * uz) * p.w / 2 + Math.abs(-so * ux + co * uz) * p.d / 2;
          return [mid - r, mid + r];
        };
        const [a0, a1] = proj(oa), [b0, b1] = proj(ob);
        const overlap = Math.min(a1, b1) - Math.max(a0, b0);
        if (overlap > 0 && (!best || overlap < best.depth)) {
          const dir = (oa.cx * ux + oa.cz * uz <= ob.cx * ux + ob.cz * uz) ? 1 : -1;
          best = { ux: ux * dir, uz: uz * dir, depth: overlap };
        }
      }
    }
    if (!best) return false;
    a.pos.x -= best.ux * best.depth / 2; a.pos.z -= best.uz * best.depth / 2;
    b.pos.x += best.ux * best.depth / 2; b.pos.z += best.uz * best.depth / 2;
    return true;
  }
  if (oa || ob) {
    // une coque vs un cercle : on pousse le cercle hors de la coque, la coque
    // recule de moitié (elle est lourde)
    const obb = oa || ob;
    const circ = oa ? b : a, boat = oa ? a : b;
    const t = { x: circ.pos.x, z: circ.pos.z };
    if (!resolveCollisions(t, circ.radius || 2, [obb])) return false;
    const px = t.x - circ.pos.x, pz = t.z - circ.pos.z;
    circ.pos.x = t.x; circ.pos.z = t.z;
    boat.pos.x -= px * 0.5; boat.pos.z -= pz * 0.5;
    return true;
  }
  const hit = resolveCircleVsCircle(a.pos, a.radius || 2, b.pos, b.radius || 2);
  if (hit) resolveCircleVsCircle(b.pos, b.radius || 2, a.pos, a.radius || 2);
  return hit;
}

// Sépare tous les véhicules (+ les wagons des trains de trafic) qui se
// chevauchent. Sans dégâts : repoussement mutuel des coques/caisses.
// Le bateau de contrebande (mission 4) en est exclu : sa collision avec le
// véhicule piloté est l'éperonnage, géré par la mission (dégâts + rebond).
// Le véhicule piloté, en plus d'être repoussé, voit sa vitesse cassée sur le
// choc (rebond) : il ne glisse pas le long de l'obstacle en maintenant Z.
export function resolveVehicleCollisions(game, delta = 0.016) {
  const all = [...game.vehicles];
  const m4 = game.mission4;
  if (m4 && m4.boat) {
    const i = all.indexOf(m4.boat);
    if (i >= 0) all.splice(i, 1);
  }
  for (const tr of game.traffic) {
    for (const w of (tr.wagons || [])) if (w.isWagon && !all.includes(w)) all.push(w);
  }
  for (let i = 0; i < all.length; i++) {
    const a = all[i];
    for (let j = 0; j < i; j++) {
      const b = all[j];
      if (sameTrain(a, b)) continue;
      // répulsion MUTUELLE : chaque corps est repoussé hors de l'autre (comme
      // entre PNJ). Un corps "sur rails" (trafic, wagon) reprend sa position
      // à la frame suivante : il encaisse la poussée sans bouger durablement,
      // l'autre véhicule, lui, est bien bloqué/repoussé.
      // Coque OBB pour les bateaux : la collision colle à la structure du bateau.
      if (separateVehicles(a, b)) {
        if (a === game.vehicle) a.speed *= Math.max(0, 1 - 6 * delta);
        if (b === game.vehicle) b.speed *= Math.max(0, 1 - 6 * delta);
      }
    }
  }
}

// Repousse ET renverse : les PNJ vs tous les véhicules sauf celui piloté
// (voiturette garée, bateaux, hélico, voitures de trafic, wagons du train).
// Le PNJ est écarté via addPush (offset lissé) : un push direct sur
// group.position serait écrasé par la réécriture de sa route à la frame suivante.
export function resolveVehiclesVsNpcs(game) {
  const vs = game.vehicles;
  for (const v of vs) {
    if (!v || v === game.vehicle) continue; // véhicule piloté : passe spécifique
    for (const npc of game.npcs) {
      if (npc.hp <= 0) continue;
      const push = npcPushVsVehicle(npc, v);
      if (!push) continue;
      if (npc.carHitCooldown <= 0) {
        npc.takeDamage(CONFIG.combat.damagePerShot, v.pos);
        npc.carHitCooldown = CONFIG.vehicle.npcHitCooldown;
        if (v.hp !== undefined) damageVehicle(v, 1, game); // le véhicule encaisse aussi
      }
      npc.addPush(push[0], push[1]);
    }
  }
}

// --- Dégâts des chocs (complément des passes push sans dégâts ci-dessus) ---

// Choc sec véhicule <-> véhicule : -1 PV de part et d'autre (cooldown).
// S'applique à toutes les paires en contact de game.vehicles (y compris le
// véhicule piloté : jetski, bateau...), même train exclu.
export function resolveVehicleImpactDamage(game) {
  const all = game.vehicles;
  for (let i = 0; i < all.length; i++) {
    const a = all[i];
    for (let j = i + 1; j < all.length; j++) {
      const b = all[j];
      if (sameTrain(a, b)) continue;
      if (!vehiclesOverlap(a, b)) continue; // coque OBB pour les bateaux
      if ((a.hitCooldown ?? 0) > 0 || (b.hitCooldown ?? 0) > 0) continue;
      if (a.hp !== undefined) damageVehicle(a, 1, game);
      if (b.hp !== undefined) damageVehicle(b, 1, game);
      a.hitCooldown = b.hitCooldown = CONFIG.vehicle.collisionHitCooldown;
    }
  }
}

// Véhicule piloté (n'importe lequel : voiture, trafic piraté, train, jetski,
// bateau...) vs PNJ : -1 PV au PNJ (cooldown), -1 PV au véhicule, et le PNJ
// est écarté via addPush.
export function resolveDrivenVehicleVsNpcs(game) {
  const v = game.vehicle;
  if (!v) return;
  for (const npc of game.npcs) {
    if (npc.hp <= 0) continue;
    const push = npcPushVsVehicle(npc, v);
    if (!push) continue;
    if (npc.carHitCooldown <= 0) {
      npc.takeDamage(CONFIG.combat.damagePerShot, v.pos);
      npc.carHitCooldown = CONFIG.vehicle.npcHitCooldown;
      if (v.hp !== undefined) damageVehicle(v, 1, game);
    }
    npc.addPush(push[0], push[1]);
  }
}

// Vecteur de poussée du PNJ hors du véhicule (coque OBB pour les bateaux,
// cercle sinon), ou null s'il n'y a pas collision.
function npcPushVsVehicle(npc, v) {
  const np = npc.group.position;
  const obb = vehicleObb(v);
  if (obb) {
    if (!circleHitsObb(np.x, np.z, CONFIG.npc.radius, obb)) return null;
    const t = { x: np.x, z: np.z };
    resolveCollisions(t, CONFIG.npc.radius, [obb]); // pousse le PNJ hors de la coque
    return [t.x - np.x, t.z - np.z];
  }
  const vr = v.radius ?? CONFIG.vehicle.radius;
  const dx = np.x - v.pos.x, dz = np.z - v.pos.z;
  const d = Math.hypot(dx, dz);
  const minD = vr + CONFIG.npc.radius;
  if (d >= minD) return null;
  if (d <= 1e-4) return [minD, 0];
  return [dx * ((minD - d) / d), dz * ((minD - d) / d)];
}
