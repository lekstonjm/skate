import * as THREE from 'three';
import { Board, BOARD_LENGTH } from './board.js';
import { Input } from './input.js';
import { Score } from './score.js';

const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8d939a);

// caméra orthographique vue du dessus : l'avant de la planche (-z) en haut de l'écran
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 50);
camera.position.set(0, 20, 0);
camera.up.set(0, 0, -1);
camera.lookAt(0, 0, 0);

scene.add(new THREE.HemisphereLight(0xffffff, 0x606870, 1.4));
const sun = new THREE.DirectionalLight(0xffffff, 1.8);
sun.position.set(-3, 10, -2);
scene.add(sun);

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
const GROUND = 40;
const groundTex = groundTexture();
groundTex.repeat.set(GROUND / TILE, GROUND / TILE);
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(GROUND, GROUND),
  new THREE.MeshStandardMaterial({ map: groundTex, roughness: 0.95 })
);
ground.rotation.x = -Math.PI / 2;
scene.add(ground);

const score = new Score();
const padEl = document.getElementById('pad');
const input = new Input(padEl);
const board = new Board(scene, score);

// ------------------------------------------------------------------ cadrage
// La planche 3D est calée exactement sur la zone tactile #pad.
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  const r = padEl.getBoundingClientRect();
  const metersPerPx = BOARD_LENGTH / (r.height * 0.9);
  const halfW = (w / 2) * metersPerPx, halfH = (h / 2) * metersPerPx;
  // décalage pour que le centre de la planche tombe au centre de #pad
  const ox = (r.left + r.width / 2 - w / 2) * metersPerPx;
  const oy = (r.top + r.height / 2 - h / 2) * metersPerPx;
  camera.left = -halfW - ox; camera.right = halfW - ox;
  camera.top = halfH + oy; camera.bottom = -halfH + oy;
  camera.updateProjectionMatrix();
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
  if (running) board.update(dt, input, events);
  // le sol défile vers le bas de l'écran
  groundTex.offset.y = (board.dist / TILE) % 1;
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
window.__skate = { board, score, input, renderer };

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
