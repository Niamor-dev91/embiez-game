import { CONFIG } from '../config.js';
import { Input } from './Input.js';

// Mini-jeu pêche, à bord du bateau à moteur : pendant qu'on est à bord, ça
// mord de temps en temps ; il faut alors appuyer sur TIR (clic gauche, RT...)
// 3 fois de suite EN RYTHME (chaque appui dans la fenêtre de temps, indicateur
// à l'écran) pour ferrer le poisson. À la sortie du bateau : 30 € par poisson.
// UI : div #fishing-ui (index.html), gérée ici entièrement.

export class Fishing {

  constructor() {
    this.ui = document.getElementById('fishing-ui');
    this.label = document.getElementById('fishing-label');
    this.dots = document.getElementById('fishing-dots');
    this.bar = document.getElementById('fishing-bar-fill');
    this.active = false;  // le joueur est à bord du bateau à moteur
    this.state = 'idle';  // idle | attente | mordu
    this.timer = 0;       // compte à rebours de l'état courant (s)
    this.stage = 0;       // appuis validés du ferrage en cours (0..3)
    this.caught = 0;      // poissons ferrés (payés à la sortie du bateau)
    this.flash = '';      // message temporaire (poisson ferré / échappé)
    this.flashT = 0;      // temps restant d'affichage du message (s)
    this.prevDown = false; // front montant du tir (1 appui = 1 ferrage)
  }

  // Le joueur monte à bord : la pêche commence
  start() {
    this.active = true;
    this.caught = 0;
    this.state = 'attente';
    this.timer = this._biteDelay();
    this.flash = ''; this.flashT = 0;
    this._show('🎣 Pêche : en attente d\'une touche...');
  }

  // Le joueur sort du bateau : on paie les poissons ferrés
  stop() {
    const n = this.caught;
    this.active = false;
    this.state = 'idle';
    this.ui.classList.remove('open');
    return { fish: n, gain: n * CONFIG.fishing.rewardPerFish };
  }

  _biteDelay() {
    const f = CONFIG.fishing;
    return f.biteMin + Math.random() * (f.biteMax - f.biteMin);
  }

  update(delta) {
    if (!this.active) return;
    const f = CONFIG.fishing;

    if (this.flashT > 0) this.flashT -= delta;

    if (this.state === 'attente') {
      this.timer -= delta;
      if (this.timer <= 0) { // ça morde !
        this.state = 'mordu';
        this.stage = 0;
        this.timer = f.firstWindow;
      }
      this._show(this.flashT > 0 ? this.flash : '🎣 Pêche : en attente d\'une touche...', 0);
      return;
    }

    // --- état 'mordu' : ferrage en 3 appuis rythmés ---
    const down = Input.mouseDown || Input.isDown('KeyF');
    const pressed = down && !this.prevDown; // front montant = 1 appui
    this.prevDown = down;
    this.timer -= delta;

    if (pressed) {
      this.stage++;
      this.timer = f.chainWindow;
      if (this.stage >= f.requiredPresses) {
        this.caught++;
        this.state = 'attente';
        this.timer = this._biteDelay();
        this.flash = '🐟 Poisson ferré ! (' + this.caught + ')';
        this.flashT = 2;
      }
    } else if (this.timer <= 0) {
      this.state = 'attente';
      this.timer = this._biteDelay();
      this.flash = '💨 Trop lent, le poisson s\'est échappé...';
      this.flashT = 2;
    }

    if (this.state === 'mordu') {
      // indicateur : points d'avancement + barre de temps qui se vide
      const dots = [];
      for (let i = 0; i < f.requiredPresses; i++) dots.push(i < this.stage ? '●' : '○');
      this._show('🎣 ÇA MORD ! TIR ×' + f.requiredPresses + ' — ' + dots.join(' '), Math.max(0, this.timer / f.firstWindow));
    } else {
      this._show(this.flashT > 0 ? this.flash : '🎣 Pêche : en attente d\'une touche...', 0);
    }
  }

  // Met à jour la div HUD ; fill = largeur de la barre de temps (0..1, 0 = cachée)
  _show(text, fill) {
    this.ui.classList.add('open');
    this.label.textContent = text;
    this.bar.style.width = (fill * 100).toFixed(0) + '%';
    this.bar.style.opacity = fill > 0 ? '1' : '0';
  }
}
