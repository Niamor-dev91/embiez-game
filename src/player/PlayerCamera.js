import * as THREE from 'three';

import { CONFIG } from '../config.js';
import { Input } from '../utils/Input.js';

// Caméra du joueur :
// - à pied = FPS : la caméra est aux yeux du joueur (eyeHeight), rotation
//   yaw/pitch à la souris (pointer lock) ou aux flèches
// - en véhicule = 3e personne : orbite derrière la cible, suivi adouci (lerp),
//   sans jamais traverser le sol.

export class PlayerCamera {

  constructor(canvas, camera, player, ground) {
    this.canvas = canvas;
    this.camera = camera;
    this.player = player;
    this.ground = ground; // sol solide (terrain + pontons)
    this.target = player.group; // cible suivie : joueur, ou véhicule (Game switch)
    this.driverView = false;    // true = FPV au poste de conduite (voiture)
    this.heightOffset = 0;      // surhaussement du point visé (par véhicule, ex. train)
    this.yaw = 0;
    this.pitch = 0.35;
    this.enabled = true;
    this.clock = 0;      // horloge interne (s) pour savoir quand la vue a bougé
    this.lastLook = -10; // dernier moment où l'utilisateur a bougé la vue
    this.attach();
  }

  attach() {
    // Clic sur le canvas = capture de la souris (pointer lock)
    this.canvas.addEventListener('click', () => {
      this.canvas.requestPointerLock();
    });

    document.addEventListener('mousemove', (e) => {
      if (!this.enabled) return;
      if (document.pointerLockElement !== this.canvas) return;
      this.look(e.movementX, e.movementY);
    });
  }

  // Rotation caméra (souris en pointer lock, ou doigt sur écran tactile)
  look(dx, dy) {
    this.yaw -= dx * CONFIG.playerCamera.mouseSensitivity;
    this.pitch -= dy * CONFIG.playerCamera.mouseSensitivity;
    this.lastLook = this.clock; // la vue a bougé : priorité au manuel
    this.clampPitch();
  }

  clampPitch() {
    const c = CONFIG.playerCamera;
    this.pitch = Math.max(c.minPitch, Math.min(c.maxPitch, this.pitch));
  }

  update(delta) {
    if (!this.enabled) return;
    const c = CONFIG.playerCamera;
    this.clock += delta;

    // Rotation au clavier (flèches)
    if (Input.isDown('ArrowLeft')) { this.yaw += c.keyTurnSpeed * delta; this.lastLook = this.clock; }
    if (Input.isDown('ArrowRight')) { this.yaw -= c.keyTurnSpeed * delta; this.lastLook = this.clock; }
    if (Input.isDown('ArrowUp')) this.pitch += c.keyTurnSpeed * delta;
    if (Input.isDown('ArrowDown')) this.pitch -= c.keyTurnSpeed * delta;
    // Stick droit de la manette = regarder autour
    if (Input.lookX !== 0 || Input.lookY !== 0) {
      this.look(Input.lookX * c.padSensitivity * delta, Input.lookY * c.padSensitivity * delta);
    }
    this.clampPitch();

    // En véhicule : la caméra revient progressivement sur l'axe du véhicule,
    // SAUF si l'utilisateur a bougé la vue récemment (souris/flèches/toucher)
    if (this.target !== this.player.group) {
      const vehYaw = this.target.rotation.y + Math.PI; // derrière/en ligne avec le véhicule
      if (this.clock - this.lastLook > c.vehicleYawFollowDelay) {
        let dy = vehYaw - this.yaw;
        while (dy > Math.PI) dy -= 2 * Math.PI;
        while (dy < -Math.PI) dy += 2 * Math.PI;
        this.yaw += dy * Math.min(1, c.vehicleYawLerp * delta);
      }
    }

    if (this.target === this.player.group) {
      // --- FPS : caméra aux yeux du joueur ---
      const p = this.player.group.position;
      this.camera.position.set(p.x, p.y + c.eyeHeight, p.z);
      this.camera.rotation.set(this.pitch, this.yaw, 0); // ordre YXZ (initCamera)
      return;
    }

    if (this.driverView) {
      // --- FPV conducteur : caméra au poste de conduite de la voiture ---
      const v = CONFIG.vehicle;
      const t = this.target;
      const yaw = t.rotation.y;
      this.camera.position.set(
        t.position.x + Math.sin(yaw) * v.driverForward,
        t.position.y + v.driverEye,
        t.position.z + Math.cos(yaw) * v.driverForward
      );
      this.camera.rotation.set(this.pitch, this.yaw, 0);
      return;
    }

    // --- 3e personne (véhicule) : position souhaitée derrière la cible ---
    const target = this.target.position;
    const cp = Math.cos(this.pitch);
    const desired = new THREE.Vector3(
      target.x + Math.sin(this.yaw) * cp * c.distance,
      target.y + c.height + this.heightOffset + Math.sin(this.pitch) * c.distance,
      target.z + Math.cos(this.yaw) * cp * c.distance
    );
    // Suivi adouci
    this.camera.position.lerp(desired, 1 - Math.exp(-c.lerpSpeed * delta));
    // La caméra ne traverse pas le sol
    const groundY = this.ground.heightAt(this.camera.position.x, this.camera.position.z);
    if (this.camera.position.y < groundY + 0.3) this.camera.position.y = groundY + 0.3;
    this.camera.lookAt(target.x, target.y + c.height + this.heightOffset, target.z);
  }
}
