// Gestion centralisée des entrées : clavier + souris + manette (Gamepad API,
// ex. Xbox 360/One) — on track les codes physiques (event.code), jamais
// event.key, pour que ça marche quel que soit le layout (AZERTY/QWERTY) :
// KeyW = Z, KeyA = Q, KeyS = S, KeyD = D sur un clavier AZERTY.
//
// Manette (mapping standard W3C "Xbox"), relue chaque frame par pollGamepad() :
//   stick gauche = ZQSD (déplacement à pied / conduite ANALOGIQUE, cf. steerAxis)
//   stick droit  = caméra (Input.lookX / lookY, consommé par PlayerCamera)
//   A (0) = saut (Space) + acheter le gilet près du vendeur (Game),
//   X (2) = E (interagir : parler, monter, acheter), B (1) = B (bazooka),
//   Y (3) = T (roquette), LT (6) ou LB (4) = courir (Shift),
//   View/Back (8) = R (respawn), RT (7) ou RB (5) = tir (clic souris)
//
// keyLabel(code) : libellé pour l'UI — quand le joueur joue à la manette
// (usesGamepad : manette connectée ET manipulée depuis moins de 5 s), les
// mentions clavier deviennent les boutons Xbox équivalents (E->X, T->Y...).

const keys = {};
let mouseDown = false;
let wheelAcc = 0; // deltaY de la molette, accumulé entre deux lectures
let pad = null; // première manette connectée, relue à chaque frame
let lastPadUse = 0; // Date.now() du dernier input manette (bouton ou stick)

// À appeler à chaque frame (Game.update) : lit les manettes connectées
export function pollGamepad() {
  pad = null;
  if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return;
  for (const g of navigator.getGamepads()) {
    if (g && g.connected) { pad = g; break; }
  }
  // Manette "active" = un bouton pressé ou un stick incliné (pour l'UI)
  if (pad) {
    let active = false;
    for (const b of pad.buttons) if (b && b.pressed) { active = true; break; }
    if (!active) for (const a of pad.axes) if (Math.abs(a || 0) > PAD_DEADZONE) { active = true; break; }
    if (active) lastPadUse = Date.now();
  }
}

const PAD_DEADZONE = 0.18; // zone morte des sticks
const STEER_CURVE = 1.5;   // courbe de direction : |x|^1.5 (progressif, moins nerveux)

export const Input = {
  isDown(code) {
    if (keys[code] === true) return true;
    if (pad) {
      const b = pad.buttons;
      const ax = pad.axes;
      switch (code) {
        case 'KeyW': return ax[1] < -PAD_DEADZONE;
        case 'KeyS': return ax[1] > PAD_DEADZONE;
        case 'KeyA': return ax[0] < -PAD_DEADZONE;
        case 'KeyD': return ax[0] > PAD_DEADZONE;
        case 'Space': return !!(b[0] && b[0].pressed);     // A = saut
        case 'ShiftLeft':
        case 'ShiftRight': return !!((b[6] && b[6].pressed)  // LT = courir
          || (b[4] && b[4].pressed));                          // LB = courir
        case 'KeyE': return !!(b[2] && b[2].pressed);       // X = interagir
        case 'KeyB': return !!(b[1] && b[1].pressed);       // B = acheter le bazooka
        case 'KeyT': return !!(b[3] && b[3].pressed);       // Y = acheter une roquette
        case 'KeyR': return !!(b[8] && b[8].pressed);       // View = respawn
        case 'KeyF': return !!(b[5] && b[5].pressed);       // RB = tirer
        case 'DPadUp': return !!(b[12] && b[12].pressed);    // croix directionnelle haut
        case 'DPadDown': return !!(b[13] && b[13].pressed);  // bas
        case 'DPadLeft': return !!(b[14] && b[14].pressed);  // gauche
        case 'DPadRight': return !!(b[15] && b[15].pressed); // droite
      }
    }
    return false;
  },
  // Bouton brut de la manette (0 = A, 1 = B, 2 = X, 3 = Y, 4 = LB, 5 = RB...)
  padButton(i) {
    return !!(pad && pad.buttons[i] && pad.buttons[i].pressed);
  },
  // Valeur ANALOGIQUE de direction [-1, 1] (positif = gauche, comme KeyA) :
  // clavier = tout ou rien (±1, inchangé) ; manette = axe X du stick gauche,
  // zone morte puis courbe progressive |x|^1.5 -> un stick à moitié penché
  // tourne à ~35 % au lieu de 100 % : les virages sont moins sensibles.
  get steerAxis() {
    let k = 0;
    if (keys['KeyA']) k += 1;
    if (keys['KeyD']) k -= 1;
    if (k !== 0 || !pad) return k; // clavier prioritaire
    const x = pad.axes[0] || 0;
    if (Math.abs(x) < PAD_DEADZONE) return 0;
    const norm = (Math.abs(x) - PAD_DEADZONE) / (1 - PAD_DEADZONE); // 0..1 renormalisé
    return -Math.sign(x) * Math.pow(norm, STEER_CURVE); // stick à gauche (x<0) -> +1
  },
  // true si la direction vient du stick (et pas du clavier) : les véhicules
  // appliquent alors leur gain de sensibilité (padSteerGain en config)
  get steerAnalog() {
    if (keys['KeyA'] || keys['KeyD']) return false;
    return !!pad && Math.abs(pad.axes[0] || 0) >= PAD_DEADZONE;
  },
  // Le joueur joue actuellement à la manette (connectée + manipulée < 5 s) :
  // l'UI affiche alors les boutons Xbox au lieu des touches clavier
  usesGamepad() {
    return !!pad && (Date.now() - lastPadUse) < 5000;
  },
  // Libellé d'une touche pour l'UI ("E" au clavier -> "X" à la manette...)
  keyLabel(code) {
    if (!this.usesGamepad()) {
      return { Space: 'ESPACE' }[code] || code.replace('Key', '');
    }
    return {
      KeyE: 'X', KeyT: 'Y', KeyB: 'B', KeyF: 'RB',
      KeyR: '☰', Space: 'A',
    }[code] || code.replace('Key', '');
  },
  // Molette souris : deltaY accumulé, remis à zéro à la lecture
  get wheel() { const w = wheelAcc; wheelAcc = 0; return w; },

  get mouseDown() {
    if (mouseDown) return true;
    if (pad) {
      return !!((pad.buttons[7] && pad.buttons[7].pressed)  // RT = tir
        || (pad.buttons[5] && pad.buttons[5].pressed));     // RB = tir
    }
    return false;
  },
  // Stick droit (caméra), -1..1 avec zone morte
  get lookX() {
    if (!pad) return 0;
    return Math.abs(pad.axes[2]) > PAD_DEADZONE ? pad.axes[2] : 0;
  },
  get lookY() {
    if (!pad) return 0;
    return Math.abs(pad.axes[3]) > PAD_DEADZONE ? pad.axes[3] : 0;
  },
};

window.addEventListener('keydown', (e) => { keys[e.code] = true; });
window.addEventListener('keyup', (e) => { keys[e.code] = false; });
window.addEventListener('mousedown', () => { mouseDown = true; });
window.addEventListener('mouseup', () => { mouseDown = false; });
window.addEventListener('wheel', (e) => { wheelAcc += e.deltaY; }, { passive: true });
