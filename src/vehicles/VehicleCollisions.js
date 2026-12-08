import { CONFIG } from '../config.js';
import { resolveCircleVsCircle } from '../utils/Collisions.js';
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
      const ra = a.radius || 2, rb = b.radius || 2;
      if (resolveCircleVsCircle(a.pos, ra, b.pos, rb)) {
        resolveCircleVsCircle(b.pos, rb, a.pos, ra);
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
    const vr = v.radius ?? CONFIG.vehicle.radius;
    for (const npc of game.npcs) {
      if (npc.hp <= 0) continue;
      const np = npc.group.position;
      const dx = np.x - v.pos.x, dz = np.z - v.pos.z;
      const d = Math.hypot(dx, dz);
      if (d >= vr + CONFIG.npc.radius) continue;
      if (npc.carHitCooldown <= 0) {
        npc.takeDamage(CONFIG.combat.damagePerShot, v.pos);
        npc.carHitCooldown = CONFIG.vehicle.npcHitCooldown;
        if (v.hp !== undefined) damageVehicle(v, 1, game); // le véhicule encaisse aussi
      }
      const minD = vr + CONFIG.npc.radius;
      if (d < minD && d > 1e-4) npc.addPush(dx * ((minD - d) / d), dz * ((minD - d) / d));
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
      const ra = a.radius || 2, rb = b.radius || 2;
      if (Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z) >= ra + rb) continue;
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
  const vr = v.radius ?? CONFIG.vehicle.radius;
  for (const npc of game.npcs) {
    if (npc.hp <= 0) continue;
    const np = npc.group.position;
    const dx = np.x - v.pos.x, dz = np.z - v.pos.z;
    const d = Math.hypot(dx, dz);
    if (d >= vr + CONFIG.npc.radius) continue;
    if (npc.carHitCooldown <= 0) {
      npc.takeDamage(CONFIG.combat.damagePerShot, v.pos);
      npc.carHitCooldown = CONFIG.vehicle.npcHitCooldown;
      if (v.hp !== undefined) damageVehicle(v, 1, game);
    }
    const minD = vr + CONFIG.npc.radius;
    if (d < minD && d > 1e-4) npc.addPush(dx * ((minD - d) / d), dz * ((minD - d) / d));
  }
}
