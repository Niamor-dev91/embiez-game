// Sol solide du jeu : le terrain (MNT IGN) + les pontons du port, qui
// flottent à 0.35 m au-dessus de l'eau + les plateformes enregistrées
// (ex. perron et marches de la chapelle Sainte-Cécile). Le joueur, la
// voiture et les PNJ marchent/roulent DESSUS au lieu de passer à travers.
// Même interface que Terrain (heightAt + size).

export class Ground {

  constructor(terrain, roads) {
    this.terrain = terrain;
    this.roads = roads;
    this.platforms = []; // rectangles orientés {cx, cz, w, d, y, yaw} franchissables par le haut
    this.discs = [];    // disques {cx, cz, r, y} : îlots hors fenêtre MNT (ex. Grand Rouveau)
  }

  get size() {
    return this.terrain.size;
  }

  // Enregistre une plateforme horizontale (le sol y est au niveau y si plus haut)
  addPlatform(cx, cz, w, d, y, yaw = 0) {
    this.platforms.push({ cx, cz, w, d, y, yaw });
  }

  // Enregistre un disque de sol (îlot hors données MNT) : le sol y est au niveau y à l'intérieur
  addDisc(cx, cz, r, y) {
    this.discs.push({ cx, cz, r, y });
  }

  heightAt(x, z) {
    let h = this.terrain.heightAt(x, z);
    const pier = this.roads.pierHeightAt(x, z);
    if (pier !== null && pier > h) h = pier;
    for (const p of this.platforms) {
      const cosY = Math.cos(p.yaw), sinY = Math.sin(p.yaw);
      const dx = x - p.cx, dz = z - p.cz;
      const lx = dx * cosY - dz * sinY;
      const lz = dx * sinY + dz * cosY;
      if (Math.abs(lx) <= p.w / 2 && Math.abs(lz) <= p.d / 2 && p.y > h) h = p.y;
    }
    for (const d of this.discs) {
      if (Math.hypot(x - d.cx, z - d.cz) <= d.r && d.y > h) h = d.y;
    }
    return h;
  }
}
