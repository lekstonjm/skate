import * as THREE from 'three';
import { World } from './world.js';
import { Skater } from './skater.js';
import { Input } from './input.js';
import { Score } from './score.js';

const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87b7d8);
scene.fog = new THREE.Fog(0x87b7d8, 60, 140);

const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 300);

scene.add(new THREE.HemisphereLight(0xdfefff, 0x5a6b4a, 1.1));
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
const sc = sun.shadow.camera;
sc.left = sc.bottom = -22; sc.right = sc.top = 22; sc.near = 1; sc.far = 80;
sun.shadow.bias = -0.0005;
scene.add(sun, sun.target);

const world = new World(scene);
const score = new Score();
const input = new Input(document.getElementById('pad'));
const skater = new Skater(scene, world, score);

// ------------------------------------------------------------------ caméra
let camYaw = skater.yaw;
const camPos = new THREE.Vector3();
let camY = 0;
function updateCamera(dt, snap = false) {
  // la caméra suit l'orientation de la planche : l'avant est toujours en haut de l'écran
  const rate = skater.state === 'air' ? 1.2 : 5;
  let d = skater.yaw - camYaw;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  camYaw += snap ? d : d * Math.min(1, rate * dt);

  const fx = Math.sin(camYaw), fz = Math.cos(camYaw);
  camY += (skater.p.y - camY) * Math.min(1, (snap ? 1 : 3 * dt));
  const portrait = window.innerHeight > window.innerWidth;
  // en portrait la planche de contrôle occupe le bas de l'écran :
  // on vise derrière le skateur pour le placer dans la moitié haute
  const height = portrait ? 12.5 : 10;
  const back = portrait ? 2.6 : 5;
  const ahead = portrait ? -2.4 : -1;
  const target = new THREE.Vector3(skater.p.x + fx * ahead, camY * 0.6, skater.p.z + fz * ahead);
  const want = new THREE.Vector3(skater.p.x - fx * back, camY * 0.6 + height, skater.p.z - fz * back);
  if (snap) camPos.copy(want); else camPos.lerp(want, Math.min(1, 8 * dt));
  camera.position.copy(camPos);
  camera.lookAt(target);

  sun.position.set(skater.p.x + 12, 30, skater.p.z + 8);
  sun.target.position.set(skater.p.x, 0, skater.p.z);
}

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();
updateCamera(0, true);

// ------------------------------------------------------------------ boucle
let running = false;
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const events = input.update();
  if (running) skater.update(dt, input, events);
  updateCamera(dt);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ------------------------------------------------------------------ UI
const overlay = document.getElementById('help');
document.getElementById('play').addEventListener('click', async () => {
  overlay.classList.add('hidden');
  running = true;
  last = performance.now();
  try {
    if (matchMedia('(pointer: coarse)').matches && document.documentElement.requestFullscreen) {
      await document.documentElement.requestFullscreen();
      await screen.orientation?.lock?.('portrait');
    }
  } catch { /* pas grave */ }
});
document.getElementById('helpBtn').addEventListener('click', () => {
  overlay.classList.remove('hidden');
  running = false;
});
document.getElementById('resetBtn').addEventListener('click', () => {
  skater.reset(0, 22, Math.PI);
  updateCamera(0, true);
});
window.addEventListener('keydown', (e) => {
  if (e.code === 'Enter' && !running) document.getElementById('play').click();
});

// debug / tests
window.__skate = { skater, world, score, input, renderer };

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
