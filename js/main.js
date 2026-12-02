import * as THREE from 'three';
import { Board, BOARD_LENGTH } from './board.js';
import { Course } from './course.js';
import { Input } from './input.js';
import { Score } from './score.js';

const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xa9c4d8);
scene.fog = new THREE.Fog(0xa9c4d8, 10, 28);

// caméra derrière et au-dessus de la planche, inclinée vers l'avant :
// la planche est grande en bas de l'écran et on voit arriver les modules
const camera = new THREE.PerspectiveCamera(55, 1, 0.05, 60);
const CAM_H = 1.4, CAM_BACK = 1.4, CAM_AHEAD = 1.0;

scene.add(new THREE.HemisphereLight(0xffffff, 0x606870, 1.4));
const sun = new THREE.DirectionalLight(0xffffff, 1.8);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 30 });
scene.add(sun, sun.target);

// ------------------------------------------------------------------ sol qui défile
const TILE = 1.6; // taille d'une dalle (m)
function groundTexture() {
  const size = 512;
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#9ea4aa';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 5000; i++) {
    const g = 120 + Math.random() * 80;
    ctx.fillStyle = `rgba(${g},${g},${g + 4},0.4)`;
    ctx.fillRect(Math.random() * size, Math.random() * size, 2, 2);
  }
  // taches et fissure pour bien sentir le défilement
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = 'rgba(70,74,80,0.12)';
    ctx.beginPath();
    ctx.ellipse(Math.random() * size, Math.random() * size, 20 + Math.random() * 40, 10 + Math.random() * 25, Math.random() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(55,58,62,0.5)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  let x = Math.random() * size, y = 0;
  ctx.moveTo(x, y);
  for (let i = 0; i < 8; i++) { x += (Math.random() - 0.5) * 60; y += 15 + Math.random() * 20; ctx.lineTo(x, y); }
  ctx.stroke();
  // joints de dalle
  ctx.strokeStyle = 'rgba(50,54,60,0.75)';
  ctx.lineWidth = 6;
  ctx.strokeRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}
const GROUND = 64;
const groundTex = groundTexture();
groundTex.repeat.set(GROUND / TILE, GROUND / TILE);
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(GROUND, GROUND),
  new THREE.MeshStandardMaterial({ map: groundTex, roughness: 0.95 })
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

const score = new Score();
const padEl = document.getElementById('pad');
const input = new Input(padEl);
const course = new Course(scene);
const board = new Board(scene, score, course);

// ------------------------------------------------------------------ caméra
let camY = 0;
function placeCamera(dt) {
  camY += (board.groundY - camY) * Math.min(1, dt * 4);
  camera.position.set(board.x, camY + CAM_H, -board.d + CAM_BACK);
  camera.lookAt(board.x, camY, -board.d - CAM_AHEAD);
  sun.position.set(board.x - 3, 10, -board.d - 2);
  sun.target.position.set(board.x, 0, -board.d - 3);
  // le sol suit la planche (texture alignée sur le monde)
  ground.position.set(Math.round(board.x / TILE) * TILE, 0, Math.round(-board.d / TILE) * TILE);
}

// La zone tactile #pad est calée sur la projection de la planche à l'écran.
function fitPad() {
  const w = window.innerWidth, h = window.innerHeight;
  camera.updateMatrixWorld();
  const v = new THREE.Vector3();
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const sx of [-0.13, 0.13]) for (const sz of [-BOARD_LENGTH / 2, BOARD_LENGTH / 2]) {
    v.set(board.x + sx, camY + 0.12, -board.d + sz).project(camera);
    const px = (v.x + 1) / 2 * w, py = (1 - v.y) / 2 * h;
    x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
  }
  // un peu plus large que la planche pour être tolérant
  const cx = (x0 + x1) / 2, pw = Math.max(x1 - x0 + 40, w * 0.36);
  Object.assign(padEl.style, {
    left: `${cx - pw / 2}px`, top: `${y0 - 10}px`, width: `${pw}px`, height: `${y1 - y0 + 20}px`, transform: 'none',
  });
}

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  // en paysage, on élargit moins le champ vertical
  camera.fov = w > h ? 45 : 55;
  camera.updateProjectionMatrix();
  placeCamera(1);
  fitPad();
}
window.addEventListener('resize', resize);
resize();

// ------------------------------------------------------------------ boucle
let running = false;
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const events = input.update();
  if (running) {
    board.update(dt, input, events);
    course.update(board.x, board.d);
  }
  placeCamera(dt);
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
  resize();
});
document.getElementById('helpBtn').addEventListener('click', () => {
  overlay.classList.remove('hidden');
  running = false;
});
window.addEventListener('keydown', (e) => {
  if (e.code === 'Enter' && !running) document.getElementById('play').click();
});

// debug / tests
window.__skate = { board, course, score, input, renderer };

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
