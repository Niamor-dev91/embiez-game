import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as skeletonClone } from 'three/examples/jsm/utils/SkeletonUtils.js';

// Personnages PNJ chargés depuis des modèles GLB CC0 servis tels quels
// (public/models/pnj/) :
// - blocky-a..r : Kenney "Blocky Characters" (18 variantes, animations
//   node-based : idle, walk, sprint, die, drive, ...) — utilisées pour
//   les 18 premiers civils uniquement, le reste reste en procédural XIII
// Un humanoïde GLB expose la même interface que createHumanoid :
// { group, mixer, setMotion(name) } — setWalkAnimation() détecte `mixer`
// et joue le clip adapté (walk / idle / die).

export const PNJ_MODELS = 'abcdefghijklmnopqr'.split('').map((l) => `blocky-${l}`);
// (les policiers restent en humanoïde procédural bleu : pas de modèle GLB soldier chargé)

// import.meta.env n'existe que sous Vite (undefined en Node/test) : fallback '/'
const BASE = ((import.meta.env && import.meta.env.BASE_URL) || '/') + 'models/pnj/';
const ALL_MODELS = [...PNJ_MODELS];

// cache : nom -> { scene, animations, skinned }
const cache = new Map();
let ready = null;

function loadOne(loader, name) {
  return new Promise((resolve, reject) => {
    loader.load(BASE + name + '.glb', (gltf) => {
      const skinned = !!gltf.scene.children.some(function hasSkin(o) {
        return o.isSkinnedMesh || o.children.some(hasSkin);
      });
      cache.set(name, { scene: gltf.scene, animations: gltf.animations, skinned });
      resolve(name);
    }, undefined, reject);
  });
}

// Charge tous les modèles une seule fois (à appeler avant initWorld).
export function loadPnjModels(onProgress) {
  if (ready) return ready;
  const loader = new GLTFLoader();
  let done = 0;
  ready = Promise.all(ALL_MODELS.map((n) =>
    loadOne(loader, n).then((name) => {
      done++;
      if (onProgress) onProgress(done, ALL_MODELS.length, name);
    })
  )).then(() => cache);
  return ready;
}

export function modelsReady() {
  return ready;
}

// true si au moins un modèle GLB est en cache (sinon fallback humanoïde procédural)
export function hasModels() {
  return cache.size > 0;
}

// Crée une instance d'un PNJ à partir du modèle GLB (clone), normalisée :
// hauteur cible ~1,75 m, pieds posés sur y=0, le perso fait face à +Z.
export function createGltfPnj(name, targetHeight = 1.75) {
  const tpl = cache.get(name);
  if (!tpl) throw new Error('modèle PNJ non chargé : ' + name);
  const inner = tpl.skinned ? skeletonClone(tpl.scene) : tpl.scene.clone(true);

  // normalisation : échelle pour atteindre la hauteur cible + pieds au sol
  const box = new THREE.Box3().setFromObject(inner);
  const size = box.getSize(new THREE.Vector3());
  const s = targetHeight / (size.y || 1);
  inner.scale.setScalar(s);
  inner.position.y = -box.min.y * s;

  const group = new THREE.Group();
  group.add(inner);

  const mixer = new THREE.AnimationMixer(inner);
  const actions = {};
  const byName = new Map(tpl.animations.map((c) => [c.name.toLowerCase(), c]));
  for (const key of ['idle', 'walk', 'sprint', 'run', 'die', 'death', 'drive', 'sit', 'static']) {
    const clip = byName.get(key);
    if (clip) actions[key] = mixer.clipAction(clip);
  }

  let current = null;
  const h = {
    group,
    inner,
    mixer,
    actions,
    isGltf: true,
    // joue un clip en fondu ; 'die'/'death' en lecture unique (clamp fin)
    setMotion(name, fade = 0.18) {
      const a = actions[name] || actions.walk || actions.idle || actions.static;
      if (!a || current === a) return;
      if (current) current.fadeOut(fade);
      a.reset();
      if (name === 'die' || name === 'death') {
        a.setLoop(THREE.LoopOnce);
        a.clampWhenFinished = true;
      } else {
        a.setLoop(THREE.LoopRepeat);
      }
      a.fadeIn(fade).play();
      current = a;
    },
  };
  h.setMotion('idle', 0);
  return h;
}
