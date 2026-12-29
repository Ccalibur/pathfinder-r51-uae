import * as THREE from 'three';
import { LightingSystem } from './world/lighting.js';
import { createPathfinderR51, R51_PAINT_SWATCHES } from './vehicles/pathfinderR51.js';

/**
 * Standalone 3D Turntable & Multi-Angle Inspection Viewer for the 2007 Nissan Pathfinder R51 SE.
 * Supports query parameters:
 *   ?view=front34|front34l|rear34|rear34l|side|side2|front|rear|top|wheel|wheelrear|grille|tail|interior|cabin|cockpit|roof
 *   ?tod=day|sunset|night  &paint=0..N  &lights=1  &brake=1  &rev=1  &ind=1
 *   Optional customization preview params (when supported by pathfinderR51):
 *   &bumper=... &hood=... &spoiler=... &roof=... &wheels=... &wheelColor=... &caliper=...
 *   &tint=... &underglow=... &exhaust=... &plateCode=... &plateNumber=... &rideHeight=... &nitrous=1
 *   &ps1=1 (render at authentic 360p NearestFilter PS1 resolution)
 */

const params = new URLSearchParams(location.search);
const view = params.get('view') || 'front34';
const tod = params.get('tod') || 'day';
const paintIdx = Number(params.get('paint') || 0);
const lightsOn = params.get('lights') === '1';
const ps1Mode = params.get('ps1') === '1';

const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: !ps1Mode,
  preserveDrawingBuffer: true
});
renderer.setPixelRatio(1);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.1, 400);

function applyViewportSize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (ps1Mode) {
    const internalH = 360;
    const internalW = Math.max(1, Math.round(internalH * (w / Math.max(1, h))));
    renderer.setSize(internalW, internalH, false);
  } else {
    renderer.setSize(w, h, false);
  }
  camera.aspect = w / Math.max(1, h);
  camera.updateProjectionMatrix();
}
applyViewportSize();
window.addEventListener('resize', applyViewportSize);

const lighting = new LightingSystem(scene, renderer);
lighting.applyPreset(tod);

// Crisp PS1 asphalt preview pad + parking bay lines
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(80, 80),
  new THREE.MeshStandardMaterial({ color: 0x5c5a57, roughness: 0.92 })
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

for (let i = -4; i <= 4; i++) {
  const line = new THREE.Mesh(
    new THREE.PlaneGeometry(0.12, 8),
    new THREE.MeshStandardMaterial({ color: 0xdedbd2, roughness: 0.8 })
  );
  line.rotation.x = -Math.PI / 2;
  line.position.set(i * 2.8, 0.01, 0);
  scene.add(line);
}

const car = createPathfinderR51(R51_PAINT_SWATCHES[paintIdx] || R51_PAINT_SWATCHES[0]);
scene.add(car.root);

if (params.get('hex')) {
  const sw = { ...(R51_PAINT_SWATCHES[paintIdx] || R51_PAINT_SWATCHES[0]) };
  sw.hex = '#' + params.get('hex');
  if (params.get('metal')) sw.metalness = Number(params.get('metal'));
  if (params.get('rough')) sw.roughness = Number(params.get('rough'));
  if (params.get('cc')) sw.clearcoat = Number(params.get('cc'));
  if (params.get('env')) sw.envMapIntensity = Number(params.get('env'));
  car.setPaint(sw);
}

// Optional visual customization preview via query params (guarded for version safety)
if (typeof car.applyCustomization === 'function') {
  const customCfg = {};
  const mapKeys = [
    ['paintId', 'paintId'],
    ['bumper', 'frontBumper'],
    ['hood', 'hood'],
    ['spoiler', 'spoiler'],
    ['roof', 'roof'],
    ['wheels', 'wheels'],
    ['wheelColor', 'wheelColor'],
    ['caliper', 'caliperColor'],
    ['tint', 'windowTint'],
    ['underglow', 'underglow'],
    ['exhaust', 'exhaust'],
    ['plateCode', 'plateCode'],
    ['plateNumber', 'plateNumber'],
    ['finish', 'paintFinish']
  ];
  let hasCustom = false;
  for (const [qKey, cfgKey] of mapKeys) {
    if (params.get(qKey)) {
      customCfg[cfgKey] = params.get(qKey);
      hasCustom = true;
    }
  }
  if (hasCustom) car.applyCustomization(customCfg);
}
if (params.get('rideHeight') && typeof car.setRideHeight === 'function') {
  car.setRideHeight(Number(params.get('rideHeight')));
}

car.setLightsEnabled(lightsOn);
car.updateVisuals({
  dt: 0,
  speedMs: 0,
  speedKmh: 0,
  rpm: 850,
  steerAngle: 0,
  braking: params.get('brake') === '1',
  reversing: params.get('rev') === '1',
  pitch: 0,
  roll: 0,
  heave: 0,
  isNight: tod === 'night',
  isSunset: tod === 'sunset',
  indicatorLeft: params.get('ind') === '1',
  indicatorRight: false,
  blinkOn: true,
  nitrousActive: params.get('nitrous') === '1'
});

const views = {
  front34: { p: [3.9, 1.75, 5.6], t: [0, 0.92, 0.25], fov: 36 },
  front34l: { p: [-3.9, 1.75, 5.6], t: [0, 0.92, 0.25], fov: 36 },
  rear34: { p: [-3.8, 1.8, -5.8], t: [0, 0.95, -0.1], fov: 36 },
  rear34l: { p: [3.8, 1.8, -5.8], t: [0, 0.95, -0.1], fov: 36 },
  side: { p: [8.4, 1.55, 0.1], t: [0, 1.0, 0.1], fov: 28 },
  side2: { p: [-8.4, 1.55, 0.1], t: [0, 1.0, 0.1], fov: 28 },
  front: { p: [0, 1.15, 8.2], t: [0, 0.95, 0], fov: 28 },
  rear: { p: [0, 1.25, -8.2], t: [0, 1.02, 0], fov: 28 },
  top: { p: [3.2, 7.6, 3.2], t: [0, 0.7, 0], fov: 36 },
  wheel: { p: [2.0, 0.62, 2.55], t: [0.82, 0.46, 1.42], fov: 28 },
  wheelrear: { p: [1.95, 0.62, -2.55], t: [0.82, 0.46, -1.43], fov: 28 },
  grille: { p: [1.0, 1.05, 4.6], t: [0, 0.95, 2.3], fov: 26 },
  tail: { p: [1.3, 1.15, -4.6], t: [0, 1.02, -2.3], fov: 26 },
  interior: { p: [0.38, 1.40, -0.25], t: [0.38, 1.12, 0.56], fov: 62 },
  cabin: { p: [-0.45, 1.36, -0.15], t: [0.15, 1.12, 0.8], fov: 70 },
  cockpit: { p: [0.38, 1.50, -0.14], t: [0.38, 1.36, 10], fov: 68 },
  roof: { p: [1.8, 3.6, 3.2], t: [0, 1.4, 0], fov: 34 }
};
const v = views[view] || views.front34;
const target = new THREE.Vector3(...v.t);
camera.fov = v.fov;
camera.position.set(...v.p);
camera.lookAt(target);
camera.updateProjectionMatrix();

// Optional interactive pointer-drag orbit & scroll zoom for human inspection
let dragging = false;
let lastX = 0;
let lastY = 0;
const offset = camera.position.clone().sub(target);
const spherical = new THREE.Spherical().setFromVector3(offset);

canvas.addEventListener('pointerdown', (e) => {
  dragging = true;
  lastX = e.clientX;
  lastY = e.clientY;
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  const dx = e.clientX - lastX;
  const dy = e.clientY - lastY;
  lastX = e.clientX;
  lastY = e.clientY;
  spherical.theta -= dx * 0.008;
  spherical.phi = Math.max(0.18, Math.min(Math.PI * 0.48, spherical.phi - dy * 0.006));
  offset.setFromSpherical(spherical);
  camera.position.copy(target).add(offset);
  camera.lookAt(target);
});
canvas.addEventListener('pointerup', (e) => {
  dragging = false;
  if (canvas.hasPointerCapture && canvas.hasPointerCapture(e.pointerId)) {
    canvas.releasePointerCapture(e.pointerId);
  }
});
canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    spherical.radius = Math.max(2.2, Math.min(18, spherical.radius * (e.deltaY > 0 ? 1.08 : 0.92)));
    offset.setFromSpherical(spherical);
    camera.position.copy(target).add(offset);
    camera.lookAt(target);
  },
  { passive: false }
);

const focusZero = new THREE.Vector3(0, 0, 0);
lighting.update(0.016, focusZero, null);

let frames = 0;
function loop() {
  requestAnimationFrame(loop);
  lighting.update(0.016, focusZero, null);
  renderer.render(scene, camera);
  frames++;
  if (frames === 8) document.title = 'ready';
}
loop();
