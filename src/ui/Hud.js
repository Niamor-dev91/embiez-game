import * as THREE from 'three';

import { CONFIG } from '../config.js';

// HUD : texte d'état (PV, argent, arme, missions, interactifs proches),
// mini-carte bas gauche (peinture du terrain + masque eau + flèche joueur),
// boussole bas droite (cap caméra), overlay GAME OVER, voile "sous l'eau"
// et crédits de fin (maison achetée). Lit l'état du jeu via la réf game.

export class Hud {
  constructor(game) {
    this.game = game;
    this.el = document.getElementById('hud');
    this.gameOverEl = document.getElementById('gameover'); // overlay "GAME OVER" au KO
    this.underwaterEl = document.getElementById('underwater'); // voile bleu flouté (tête sous l'eau)
    this.compassNeedle = document.getElementById('compass-needle'); // boussole bas droite
    this.compassCap = document.getElementById('compass-cap');
    this.minimap = document.getElementById('minimap'); // mini-carte bas gauche
    this.minimapCtx = this.minimap ? this.minimap.getContext('2d') : null;
    this.minimapTick = 0;
    this.minimapWater = null; // masque eau (cache)
    this.creditsEl = document.getElementById('credits'); // générique de fin (épilogue mission 5)
    this.lastHud = '';
  }

  updateMinimap() {
    if (!this.minimapCtx || !this.game.terrain.paintCanvas) return;
    if (++this.minimapTick % 6 !== 0) return; // ~10 fois par seconde
    const ctx = this.minimapCtx;
    const S = this.minimap.width;
    const size = this.game.terrain.size;
    ctx.clearRect(0, 0, S, S);
    // ligne 0 du canvas de peinture = nord (z=-size/2) : on dessine tel quel, nord en haut
    ctx.drawImage(this.game.terrain.paintCanvas, 0, 0, S, S);
    // masque EAU en bleu (la peinture du sol colore le fond marin en sable) : mis en cache une fois
    if (!this.minimapWater) {
      const wc = document.createElement('canvas');
      wc.width = wc.height = S;
      const wctx = wc.getContext('2d');
      const img = wctx.createImageData(S, S);
      const sea = new THREE.Color(CONFIG.sea.color);
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        const wx = (x / S) * size - size / 2;
        const wz = (y / S) * size - size / 2; // mini-carte : nord (-z) en haut
        if (this.game.terrain.heightAt(wx, wz) < 0) {
          const k = (y * S + x) * 4;
          img.data[k] = sea.r * 255; img.data[k + 1] = sea.g * 255; img.data[k + 2] = sea.b * 255; img.data[k + 3] = 235;
        }
      }
      wctx.putImageData(img, 0, 0);
      this.minimapWater = wc;
    }
    ctx.drawImage(this.minimapWater, 0, 0);
    // Repères de mission (fournis par game.minimapPins()) : caisses de la
    // mission 2 (points dorés), dépôt (cercle) — dessinés sous la flèche joueur
    const pins = this.game.minimapPins ? this.game.minimapPins() : [];
    for (const pin of pins) {
      const qx = ((pin.x + size / 2) / size) * S;
      const qy = ((pin.z + size / 2) / size) * S; // nord (-z) en haut
      ctx.beginPath();
      ctx.arc(qx, qy, pin.ring ? 4.5 : 3, 0, Math.PI * 2);
      if (pin.ring) {
        ctx.strokeStyle = pin.color;
        ctx.lineWidth = 2;
        ctx.stroke();
      } else {
        ctx.fillStyle = pin.color;
        ctx.fill();
        ctx.strokeStyle = '#101018';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
    const p = this.game.player.group.position;
    const px = ((p.x + size / 2) / size) * S;
    const py = ((p.z + size / 2) / size) * S; // nord (-z) en haut
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.game.camera.quaternion);
    const ang = Math.atan2(dir.x, -dir.z); // 0 = nord (haut), croissant vers l'est (droite)
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(ang);
    ctx.fillStyle = '#ff4a2a';
    ctx.strokeStyle = '#101018';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -7); ctx.lineTo(5, 6); ctx.lineTo(0, 3); ctx.lineTo(-5, 6); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  updateCompass() {
    if (!this.compassNeedle) return;
    const yaw = this.game.mode === 'debug' ? this.game.debugCamera.yaw : this.game.playerCamera.yaw;
    const cap = (((-yaw) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2); // 0..2π, 0 = Nord
    const deg = (cap * 180) / Math.PI;
    this.compassNeedle.style.transform = 'rotate(' + deg.toFixed(1) + 'deg)';
    if (this.compassCap) {
      const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
      this.compassCap.textContent = dirs[Math.round(deg / 45) % 8] + ' ' + Math.round(deg) + '°';
    }
  }

  update() {
    this.updateCompass(); // la boussole tourne même si le texte HUD ne change pas
    this.updateMinimap(); // mini-carte bas gauche
    let txt;
    if (this.game.touch && this.game.touch.setRespawnVisible) this.game.touch.setRespawnVisible(!this.game.player.alive);
    if (this.gameOverEl) this.gameOverEl.style.display = this.game.player.alive ? 'none' : 'flex'; // overlay GAME OVER
    // Partie de l'écran sous l'eau : bande bleue floutée ancrée en bas, dont la
    // hauteur = fraction de l'écran sous la ligne d'eau. La ligne d'eau (horizon)
    // dépend du pitch ; la profondeur de la caméra fait monter la bande jusqu'à
    // couvrir tout l'écran quand la tête est bien sous la surface.
    if (this.underwaterEl) {
      const cp = this.game.camera.position;
      const surface = this.game.sea ? this.game.sea.surfaceYAt(cp.x, cp.z) : 0; // surface ondulée
      const pitch = this.game.camera.rotation.x;
      const tanHalfFov = Math.tan((this.game.camera.fov * Math.PI / 180) / 2);
      const horizon = -Math.tan(pitch) / tanHalfFov; // NDC y de la ligne d'eau (+1 = haut)
      const f = Math.max(0, Math.min(1, (horizon + 1) / 2 + (surface - cp.y) * 0.8));
      if (f <= 0.001) this.underwaterEl.classList.remove('on');
      else {
        this.underwaterEl.classList.add('on');
        this.underwaterEl.style.height = (f * 100).toFixed(1) + '%';
      }
    }
    if (!this.game.player.alive) {
      txt = this.game.touch && this.game.touch.active
        ? 'KO ! Touche le bouton R pour réapparaître'
        : 'KO ! Appuie sur R pour réapparaître';
    } else {
      const ammoTxt = this.game.weapon === 'fist'
        ? '✊ Mains nues'
        : this.game.weapon === 'bazooka'
          ? '🚀 Bazooka : ' + this.game.bazooka.rockets + '/' + CONFIG.weapon.bazooka.maxRockets + ' roquettes'
            + (this.game.bazooka.rockets === 0 ? ' VIDE !' : '')
          : (this.game.revolver.isReloading
          ? 'RECHARGEMENT…'
          : 'Revolver : ' + this.game.revolver.ammo + '/' + this.game.revolver.maxAmmo
            + ' | stock ' + this.game.revolver.reserve + '/' + this.game.revolver.maxReserve
            + (this.game.revolver.ammo === 0 && this.game.revolver.reserve === 0 ? ' VIDE !' : ''));
      txt = 'PV : ' + this.game.player.hp + '/' + CONFIG.combat.playerHp
        + (this.game.player.armor > 0 ? ' 🛡' + this.game.player.armor : '')
        + '   |   💰 ' + this.game.player.money + ' €   |   ' + ammoTxt + '   |   clic ou F = tirer';
      if (this.game.wanted) txt += '   |   ⚠ RECHERCHÉ ' + Math.ceil(this.game.wantedTimer) + ' s';
      if (this.game.heli.state === 'active') txt += '   |   hélico ' + this.game.heli.hp + '/' + this.game.heli.maxHp + ' PV';
      if (this.game.missionHeli && this.game.missionHeli.active) txt += '   |   🚁 MISSION pastis (île) : ' + Math.ceil(this.game.missionHeli.timeLeft) + ' s';
      if (this.game.vehicle) {
        const pan = this.game.vehicle === this.game.car && this.game.car.broken
          ? "   |   PANNE ! (trop longtemps dans l'eau)"
          : '';
        txt += '   |   ZQSD = conduire ' + this.game.vehicleLabel(this.game.vehicle) + ', E = sortir' + pan;
      } else {
        // Véhicule le plus proche, s'il est assez près
        let best = null;
        let bd = Infinity;
        for (const v of this.game.vehicles) {
          const d = Math.hypot(
            this.game.player.group.position.x - v.pos.x,
            this.game.player.group.position.z - v.pos.z
          );
          if (d < bd) { bd = d; best = v; }
        }
        if (best && bd < this.game.vehicleInteractDistance(best)) {
          txt += '   |   E : prendre ' + this.game.vehicleLabel(best);
        }
        if (this.game.shop) {
          const kp = this.game.shop.keeper.group.position;
          const pd = Math.hypot(this.game.player.group.position.x - kp.x, this.game.player.group.position.z - kp.z);
          if (pd < CONFIG.shop.interactDistance) {
            txt += '   |   E : gilet pare-balles 🛡' + CONFIG.shop.armor + ' (' + CONFIG.shop.price + ' €)';
            txt += '   |   B : bazooka 🚀 (' + CONFIG.shop.bazookaPrice + ' €' + (this.game.player.hasBazooka ? ', acheté' : '') + ')';
            if (this.game.player.hasBazooka) txt += '   |   T : roquette (' + CONFIG.shop.rocketPrice + ' €)';
          }
        }
        if (this.game.house) {
          const ip = this.game.house.icon.position;
          const idd = Math.hypot(this.game.player.group.position.x - ip.x, this.game.player.group.position.z - ip.z);
          if (idd < CONFIG.house.interactDistance && !this.game.house.owned) {
            txt += '   |   E : acheter la maison 🏠 (' + CONFIG.house.price + ' €)';
          }
          const np = this.game.house.neighbor.group.position;
          const ndd = Math.hypot(this.game.player.group.position.x - np.x, this.game.player.group.position.z - np.z);
          if (ndd < CONFIG.house.interactDistance) {
            txt += '   |   E : parler au voisin 🗣';
          }
        }
        if (this.game.mission1) {
          const p = this.game.mission1.hudPrompt(); // E : parler à Fernand (à côté de lui)
          if (p) txt += '   |   ' + p;
        }
      }
    }
    if (!this.game.vehicle && this.game.tennis && this.game.tennis.contains(this.game.player.group.position.x, this.game.player.group.position.z)) txt += '   |   🎾 échanges ' + this.game.rally + '/' + CONFIG.tennis.rallyTarget;
    if (this.game.noticeTimer > 0 && this.game.player.alive) txt += '   |   ' + this.game.notice;
    // indicateur jour/nuit + heure
    const heure = Math.floor(this.game.timeOfDay * 24);
    txt += '   |   ' + (this.game.isNight ? '☾' : '☀') + ' ' + heure + 'h';
    // Générique de fin : affiché une fois l'épilogue (mission 5) terminé et son
    // bandeau de victoire retombé — aucun lien avec la maison achetée.
    if (!this.creditsEl) this.creditsEl = document.getElementById('credits'); // au cas où le DOM n'était pas prêt au constructeur
    if (this.creditsEl) {
      const m5 = this.game.mission5;
      const epilogueDone = !!(m5 && m5.state === 'done' && m5.doneTimer <= 0);
      this.creditsEl.style.display = epilogueDone ? 'flex' : 'none';
    }
    if (txt !== this.lastHud) {
      this.el.textContent = txt;
      this.lastHud = txt;
    }
  }
}
