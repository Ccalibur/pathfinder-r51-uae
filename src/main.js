import * as THREE from 'three';
import './styles/main.css';

import {
  DEFAULT_SPAWN,
  LANDMARKS,
  RACES,
  findNearestRoadSnap,
  getStreetInfo
} from './world/cityData.js';
import { getGroundHeight } from './world/mountainRegion.js';
import { LightingSystem } from './world/lighting.js';
import { PostProcessingPipeline } from './world/postProcessing.js';
import { buildUAECity } from './world/cityBuilder.js';
import { createPathfinderR51 } from './vehicles/pathfinderR51.js';
import { PathfinderPhysics } from './physics/vehiclePhysics.js';
import { SoundEngine } from './audio/soundEngine.js';
import { TrafficSystem, VehicleParticleSystem } from './world/traffic.js';
import {
  TimeTrialManager,
  formatTime,
  ordinal,
  getCoursePayoutPreview
} from './gameplay/timeTrials.js';
import {
  UpgradeSystem,
  UPGRADE_CATEGORIES,
  UPGRADE_CATALOG,
  VISUAL_CATALOG,
  AED_REWARDS,
  getDisplayStats,
  formatAED,
  sanitizePlateCode,
  sanitizePlateNumber
} from './gameplay/upgrades.js';
import { DubaiMapController } from './ui/mapUI.js';

// =========================================================================
// DOM REFERENCES
// =========================================================================
const canvas = document.getElementById('game-canvas');
const loadingScreen = document.getElementById('loading-screen');
const loadingFill = document.getElementById('loading-bar-fill');
const loadingStatus = document.getElementById('loading-status');

const titleOverlay = document.getElementById('title-overlay');
const hudEl = document.getElementById('hud');
const garageOverlay = document.getElementById('garage-overlay');
const photoOverlay = document.getElementById('photo-overlay');
const photoToolsBar = document.getElementById('photo-tools-bar');

const pauseModal = document.getElementById('pause-modal');
const settingsModal = document.getElementById('settings-modal');
const timeTrialsModal = document.getElementById('timetrials-modal');
const controlsModal = document.getElementById('controls-modal');
const mapModal = document.getElementById('map-modal');

const hudWalletWrap = document.getElementById('hud-wallet-wrap');
const hudWalletChip = document.getElementById('hud-wallet-chip');
const hudWalletVal = document.getElementById('hud-wallet-val');
const garageWalletVal = document.getElementById('garage-wallet-val');
const aedPopupStack = document.getElementById('aed-popup-stack');

const hudSpeed = document.getElementById('hud-speed');
const hudGear = document.getElementById('hud-gear');
const hudOdo = document.getElementById('hud-odo');
const hudCamPill = document.getElementById('hud-cam-pill');
const hudStreet = document.getElementById('hud-street-name');
const hudGpsSub = document.getElementById('hud-gps-sub');
const minimapCanvas = document.getElementById('minimap-canvas');
const minimapNorth = document.getElementById('minimap-north');
const rpmBarEl = document.getElementById('rpm-bar');

const ttHud = document.getElementById('tt-hud');
const ttCourseLine = document.getElementById('tt-course-line');
const ttTimer = document.getElementById('tt-timer');
const racePosBadge = document.getElementById('race-pos-badge');
const raceGapPill = document.getElementById('race-gap-pill');
const raceCornerHint = document.getElementById('race-corner-hint');
const raceCountdownEl = document.getElementById('race-countdown');
const raceQuitBtn = document.getElementById('race-quit-btn');

const enterCarPrompt = document.getElementById('enter-car-prompt');
const toastBanner = document.getElementById('toast-banner');
const radarFlashOverlay = document.getElementById('radar-flash-overlay');
const touchControls = document.getElementById('touch-controls');

const hudTcsBtn = document.getElementById('hud-tcs-btn');
const hudIndLeft = document.getElementById('hud-ind-left');
const hudIndRight = document.getElementById('hud-ind-right');
const hudNitroWrap = document.getElementById('hud-nitro-wrap');
const hudNitroFill = document.getElementById('hud-nitro-fill');
const hudDriftPill = document.getElementById('hud-drift-pill');
const touchDriveModeBtn = document.getElementById('touch-drive-mode');
const touchTcsBtn = document.getElementById('touch-tcs');
const touchNitroBtn = document.getElementById('touch-nitro');

// Garage DOM
const garagePiBadge = document.getElementById('garage-pi-badge');
const garageHpLine = document.getElementById('garage-hp-line');
const garageSwatchesEl = document.getElementById('garage-swatches');
const garagePaintNameEl = document.getElementById('garage-paint-name');
const garageFinishGroupEl = document.getElementById('garage-finish-group');
const plateCodeInput = document.getElementById('plate-code-input');
const plateNumberInput = document.getElementById('plate-number-input');
const platePreviewCode = document.getElementById('plate-preview-code');
const platePreviewNum = document.getElementById('plate-preview-num');
const plateApplyBtn = document.getElementById('plate-apply-btn');

const garagePanes = {
  paint: document.getElementById('garage-pane-paint'),
  body: document.getElementById('garage-pane-body'),
  wheels: document.getElementById('garage-pane-wheels'),
  performance: document.getElementById('garage-pane-performance')
};

const statDom = {
  topSpeed: {
    bar: document.getElementById('stat-speed-bar'),
    preview: document.getElementById('stat-speed-preview'),
    val: document.getElementById('stat-speed-val')
  },
  acceleration: {
    bar: document.getElementById('stat-accel-bar'),
    preview: document.getElementById('stat-accel-preview'),
    val: document.getElementById('stat-accel-val')
  },
  handling: {
    bar: document.getElementById('stat-handling-bar'),
    preview: document.getElementById('stat-handling-preview'),
    val: document.getElementById('stat-handling-val')
  },
  braking: {
    bar: document.getElementById('stat-braking-bar'),
    preview: document.getElementById('stat-braking-preview'),
    val: document.getElementById('stat-braking-val')
  },
  nitrous: {
    bar: document.getElementById('stat-nitrous-bar'),
    preview: document.getElementById('stat-nitrous-preview'),
    val: document.getElementById('stat-nitrous-val')
  }
};

// Build 24-segment RPM tachometer bar (last 5 segments redline)
const rpmSegments = [];
for (let i = 0; i < 24; i++) {
  const seg = document.createElement('div');
  seg.className = 'rpm-seg' + (i >= 19 ? ' redline' : '');
  rpmBarEl.appendChild(seg);
  rpmSegments.push(seg);
}

// =========================================================================
// RENDERER, SCENE, CAMERA & WORLD BOOTSTRAP
// =========================================================================
const setProgress = (pct, msg) => {
  loadingFill.style.width = `${pct}%`;
  if (msg) loadingStatus.textContent = msg;
};

setProgress(18, 'Initializing PS1 retro WebGL pipeline...');

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: false,
  powerPreference: 'high-performance',
  preserveDrawingBuffer: true // enables instant Photo Mode PNG save
});
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
// Far plane >= 3600 so distant Al Hajar / Jebel Jais peaks render cleanly from Dubai!
const camera = new THREE.PerspectiveCamera(56, window.innerWidth / window.innerHeight, 0.15, 3600);

const lighting = new LightingSystem(scene, renderer);
const postFX = new PostProcessingPipeline(renderer, scene, camera);

setProgress(44, 'Constructing Dubai skyline & Al Hajar Mountain Pass...');
const city = buildUAECity(scene);
const initPreset = lighting.applyPreset('day');
city.applyLightingLevel(initPreset);
postFX.setLightingMode('day');
lighting.setGraphicsQuality('medium');
postFX.setQuality('medium');

setProgress(68, 'Assembling 2007 Nissan Pathfinder R51 SE & Garage...');
const upgradeSys = new UpgradeSystem({ persist: true });
const initVis = upgradeSys.getVisualConfig();
const pathfinder = createPathfinderR51(initVis.paintMeta);
scene.add(pathfinder.root);

const physics = new PathfinderPhysics(DEFAULT_SPAWN);
const sound = new SoundEngine();

function applyActiveBuild({ previewOnly = false } = {}) {
  const vis = upgradeSys.getVisualConfig();
  const mods = upgradeSys.getPhysicsModifiers();
  pathfinder.applyCustomization(vis);
  pathfinder.setRideHeight(mods.rideHeightOffsetM);

  if (!previewOnly) {
    physics.applyUpgrades(mods);
    sound.setSupercharger(mods.hasSupercharger);
    syncNitrousHudVisibility();
  }
}

function syncNitrousHudVisibility() {
  const showNos = Boolean(physics.hasNitrous);
  if (hudNitroWrap) hudNitroWrap.classList.toggle('hidden', !showNos);
  if (touchNitroBtn) touchNitroBtn.classList.toggle('hidden', !showNos);
}

applyActiveBuild({ previewOnly: false });
pathfinder.root.position.set(physics.x, physics.y || 0, physics.z);
pathfinder.root.rotation.y = physics.yaw;

setProgress(86, 'Spawning UAE traffic, AI rivals & VQ40DE V6 audio...');
const traffic = new TrafficSystem(scene, city.glowTex, 40);
traffic.setLightingMode('day');
const particles = new VehicleParticleSystem(scene, 130);
const timeTrials = new TimeTrialManager(scene);

// On-Foot 3D Driver Avatar (activated when pressing F)
function createDriverAvatar() {
  const g = new THREE.Group();
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xc99c7b, roughness: 0.72 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: 0x202736, roughness: 0.8 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x161920, roughness: 0.85 });

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.145, 10, 10), skinMat);
  head.position.y = 1.64;
  head.castShadow = true;
  g.add(head);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.62, 0.22), shirtMat);
  torso.position.y = 1.19;
  torso.castShadow = true;
  g.add(torso);

  const legL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.76, 0.16), pantsMat);
  legL.position.set(0.1, 0.48, 0);
  const legR = legL.clone();
  legR.position.x = -0.1;
  g.add(legL, legR);

  g.visible = false;
  scene.add(g);
  return { group: g, legL, legR, x: 0, z: 0, yaw: 0, walkPhase: 0 };
}
const avatar = createDriverAvatar();

// =========================================================================
// GAME STATE, SETTINGS & WALLET POPUPS
// =========================================================================
const state = {
  mode: 'title', // 'title' | 'drive' | 'garage' | 'photo' | 'paused'
  previousMode: 'title',
  onFoot: false,
  hudVisible: true,
  indicatorLeft: false,
  indicatorRight: false,
  hazards: false,
  cameraMode: 0, // 0: Chase, 1: Far Chase, 2: Hood Cam, 3: Cockpit View
  cameraLabels: ['Chase', 'Far Chase', 'Hood Cam', 'Cockpit'],
  gpsDestination: null,
  selectedMapLandmarkId: null,
  raceDifficulty: 'medium',
  raceCategory: 'all',
  // Camera orbit state
  orbitYaw: 0,
  orbitPitch: 0.22,
  orbitDragging: false,
  orbitLastX: 0,
  orbitLastY: 0,
  photoDist: 6.2,
  photoHeight: 1.6,
  photoFov: 44,
  photoHideTools: false,
  titleOrbitAngle: 0.55,
  // Garage camera state
  garageTab: 'paint',
  garageCamPreset: 'front', // 'front' | 'side' | 'rear' | 'orbit' | 'manual'
  garageOrbitAngle: 0.62,
  garageTargetAngle: 0.62,
  garageCamDist: 6.1,
  garageCamHeight: 1.62
};

// Toast notification helper
let toastTimer = 0;
function showToast(msg, duration = 2.8) {
  toastBanner.textContent = msg;
  toastBanner.classList.remove('hidden');
  toastBanner.style.opacity = '1';
  toastTimer = duration;
}

// Floating Live AED Earnings Popup Helper
function showAedPopup(amount, label = 'BONUS') {
  if (!aedPopupStack || amount <= 0) return;
  const el = document.createElement('div');
  el.className = 'aed-popup';
  el.textContent = `+${Math.round(amount).toLocaleString('en-US')} AED · ${label}`;
  aedPopupStack.appendChild(el);
  while (aedPopupStack.children.length > 4) {
    aedPopupStack.removeChild(aedPopupStack.firstChild);
  }
  setTimeout(() => el.classList.add('fade-out'), 1900);
  setTimeout(() => {
    if (el.parentNode) el.parentNode.removeChild(el);
  }, 2400);
}

function syncWalletDisplays() {
  const formatted = upgradeSys.getBalance().toLocaleString('en-US');
  if (hudWalletVal) hudWalletVal.textContent = formatted;
  if (garageWalletVal) garageWalletVal.textContent = formatted;
}
syncWalletDisplays();

// Persistent settings (ToD, PS1 graphics preset, audio, traffic, HUD, difficulty)
const SETTINGS_KEY = 'pathfinder_uae_settings_v1';
function loadSettings() {
  try {
    return JSON.parse(localStorage.getItem(SETTINGS_KEY)) || {};
  } catch {
    return {};
  }
}
function saveSettings(patch) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...loadSettings(), ...patch }));
  } catch {
    // Ignore restricted/quota storage errors
  }
}

function syncMuteButton() {
  const btn = document.getElementById('title-mute-btn');
  if (btn) btn.textContent = sound.muted ? 'Muted' : 'Audio On';
}

function applyTimeOfDay(presetName, persist = true) {
  const p = lighting.applyPreset(presetName);
  city.applyLightingLevel(p);
  postFX.setLightingMode(presetName);
  traffic.setLightingMode(presetName);
  pathfinder.setLightsEnabled(p.autoHeadlights);
  document.getElementById('garage-lights-btn').textContent = `Headlights: ${p.autoHeadlights ? 'On' : 'Off'}`;
  document.querySelectorAll('#setting-tod .seg-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.value === presetName);
  });
  if (persist) saveSettings({ tod: presetName });
}

function applyGraphicsQuality(q, persist = true) {
  lighting.setGraphicsQuality(q);
  postFX.setQuality(q);
  document.querySelectorAll('#setting-graphics .seg-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.value === q);
  });
  if (persist) saveSettings({ graphics: q });
}

function applyRaceDifficulty(diff, persist = true) {
  const valid = diff === 'easy' || diff === 'hard' ? diff : 'medium';
  state.raceDifficulty = valid;
  timeTrials.setDifficulty(valid);
  document.querySelectorAll('#race-difficulty-tabs .seg-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.difficulty === valid);
  });
  if (persist) saveSettings({ difficulty: valid });
}

// =========================================================================
// FIXED-TIMESTEP INTERPOLATION STATE (30 / 60 / 120 / 144 Hz Determinism)
// =========================================================================
const FIXED_DT = 1 / 60;
const MAX_FRAME_DT = 0.05;
const MAX_SUBSTEPS = 4;
let physicsAccumulator = 0;

function makePoseFromPhysics() {
  return {
    x: physics.x,
    y: physics.y || 0,
    z: physics.z,
    yaw: physics.yaw,
    pitch: physics.pitch || 0,
    roll: physics.roll || 0,
    heave: physics.heave || 0,
    groundPitch: physics.groundPitch || 0,
    groundRoll: physics.groundRoll || 0
  };
}

function copyPose(dst, src) {
  dst.x = src.x;
  dst.y = src.y || 0;
  dst.z = src.z;
  dst.yaw = src.yaw;
  dst.pitch = src.pitch || 0;
  dst.roll = src.roll || 0;
  dst.heave = src.heave || 0;
  dst.groundPitch = src.groundPitch || 0;
  dst.groundRoll = src.groundRoll || 0;
}

const prevPose = makePoseFromPhysics();
const currPose = makePoseFromPhysics();
const renderPose = makePoseFromPhysics();

function snapRenderPoseToPhysics() {
  copyPose(prevPose, physics);
  copyPose(currPose, physics);
  copyPose(renderPose, physics);
  physicsAccumulator = 0;
}

function wrapAngle(a) {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

function interpolateRenderPose(alpha) {
  const t = alpha < 0 ? 0 : alpha > 1 ? 1 : alpha;
  renderPose.x = prevPose.x + (currPose.x - prevPose.x) * t;
  renderPose.y = prevPose.y + (currPose.y - prevPose.y) * t;
  renderPose.z = prevPose.z + (currPose.z - prevPose.z) * t;
  renderPose.yaw = prevPose.yaw + wrapAngle(currPose.yaw - prevPose.yaw) * t;
  renderPose.pitch = prevPose.pitch + (currPose.pitch - prevPose.pitch) * t;
  renderPose.roll = prevPose.roll + (currPose.roll - prevPose.roll) * t;
  renderPose.heave = prevPose.heave + (currPose.heave - prevPose.heave) * t;
  renderPose.groundPitch = prevPose.groundPitch + (currPose.groundPitch - prevPose.groundPitch) * t;
  renderPose.groundRoll = prevPose.groundRoll + (currPose.groundRoll - prevPose.groundRoll) * t;
}

// =========================================================================
// INPUT SYSTEM (Keyboard + Mouse Orbit + Gamepad + Touch)
// =========================================================================
const keys = {};
const touchState = { left: false, right: false, gas: false, brake: false, handbrake: false, nitro: false };
const idleInput = {
  throttle: 0,
  brake: 0,
  steer: 0,
  handbrake: false,
  horn: false,
  rearView: false,
  nitrous: false,
  nitro: false,
  launchHold: false
};
const activeInput = { ...idleInput };

function syncDrivetrainHud() {
  document.querySelectorAll('.dm-pill').forEach((b) => {
    b.classList.toggle('active', b.dataset.driveMode === physics.driveMode);
  });
  touchDriveModeBtn.textContent = physics.driveMode;
  if (!physics.tcsEnabled) {
    hudTcsBtn.textContent = '⚠ TCS OFF';
    hudTcsBtn.classList.add('tcs-off');
    hudTcsBtn.classList.remove('tcs-slip');
    touchTcsBtn.textContent = 'TCS OFF';
  } else {
    hudTcsBtn.textContent = 'TCS ON';
    hudTcsBtn.classList.remove('tcs-off');
    touchTcsBtn.textContent = 'TCS ON';
  }
}

function requestDriveMode(mode) {
  const res = physics.setDriveMode(mode);
  if (!res.ok) {
    showToast(res.reason, 2.4);
    return;
  }
  syncDrivetrainHud();
  const desc =
    mode === '2WD'
      ? '2WD Rear-Wheel Drive · Playful RWD tail & drifts'
      : mode === '4H'
      ? '4H All-Wheel Drive · High-speed traction & stability'
      : '4LO Low Range (2.62:1) · Maximum low-end crawl torque';
  showToast(desc, 2.2);
}

function cycleDriveMode() {
  const order = ['2WD', '4H', '4LO'];
  const idx = order.indexOf(physics.driveMode);
  const next = order[(idx + 1) % order.length];
  if (next === '4LO' && physics.speedKmh >= 6.0) {
    requestDriveMode(physics.driveMode === '2WD' ? '4H' : '2WD');
    showToast('Switched 2WD/4H · Stop (< 6 km/h) for 4LO', 2.0);
  } else {
    requestDriveMode(next);
  }
}

function toggleTcs() {
  physics.setTcsEnabled(!physics.tcsEnabled);
  syncDrivetrainHud();
  showToast(
    physics.tcsEnabled
      ? 'Traction Control ON · Wheelspin & slides stabilized'
      : '⚠ Traction Control OFF · Burnouts & drifting unlocked!',
    2.2
  );
}

document.querySelectorAll('.dm-pill').forEach((btn) => {
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    requestDriveMode(btn.dataset.driveMode);
  });
});
hudTcsBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  toggleTcs();
});
touchDriveModeBtn.addEventListener('click', cycleDriveMode);
touchTcsBtn.addEventListener('click', toggleTcs);
document.getElementById('touch-cam').addEventListener('click', () => {
  state.cameraMode = (state.cameraMode + 1) % state.cameraLabels.length;
  state.orbitYaw = 0;
  hudCamPill.textContent = `${state.cameraLabels[state.cameraMode]} · C`;
});
syncDrivetrainHud();

function unlockAudio() {
  sound.init();
}

window.addEventListener('pointerdown', unlockAudio, { passive: true });
window.addEventListener('keydown', (e) => {
  unlockAudio();
  const code = e.code;

  // Ignore driving/global hotkeys while typing in Map search or Custom Dubai Plate inputs
  const activeTag = document.activeElement?.tagName;
  if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') {
    if (code === 'Escape') {
      document.activeElement.blur();
      if (isAnyModalOpen()) closeAllModals();
    }
    return;
  }

  keys[code] = true;

  if (code === 'Escape') {
    if (isAnyModalOpen()) {
      closeAllModals();
    } else if (state.mode === 'drive') {
      openPauseMenu();
    } else if (state.mode === 'paused') {
      resumeDrive();
    } else if (state.mode === 'photo') {
      exitPhotoMode();
    } else if (state.mode === 'garage') {
      setMode(state.previousMode === 'title' ? 'title' : 'drive');
    }
    return;
  }

  if (isAnyModalOpen()) return;

  if (state.mode === 'drive') {
    if (code === 'KeyC') {
      state.cameraMode = (state.cameraMode + 1) % state.cameraLabels.length;
      state.orbitYaw = 0;
      hudCamPill.textContent = `${state.cameraLabels[state.cameraMode]} · C`;
    } else if (code === 'Digit1') {
      requestDriveMode('2WD');
    } else if (code === 'Digit2') {
      requestDriveMode('4H');
    } else if (code === 'Digit3') {
      requestDriveMode('4LO');
    } else if (code === 'KeyB') {
      cycleDriveMode();
    } else if (code === 'KeyN') {
      toggleTcs();
    } else if (code === 'KeyL') {
      const next = !pathfinder.isLightsEnabled();
      pathfinder.setLightsEnabled(next);
      showToast(next ? 'Headlights On' : 'Headlights Off', 1.4);
    } else if (code === 'KeyZ') {
      state.indicatorLeft = !state.indicatorLeft;
      if (state.indicatorLeft) {
        state.indicatorRight = false;
        state.hazards = false;
      }
      showToast(state.indicatorLeft ? 'Left Indicator On' : 'Indicators Off', 1.2);
    } else if (code === 'KeyX') {
      state.indicatorRight = !state.indicatorRight;
      if (state.indicatorRight) {
        state.indicatorLeft = false;
        state.hazards = false;
      }
      showToast(state.indicatorRight ? 'Right Indicator On' : 'Indicators Off', 1.2);
    } else if (code === 'KeyE') {
      state.hazards = !state.hazards;
      if (state.hazards) {
        state.indicatorLeft = false;
        state.indicatorRight = false;
      }
      showToast(state.hazards ? 'Hazard Lights On' : 'Hazard Lights Off', 1.2);
    } else if (code === 'KeyR') {
      if (state.onFoot) {
        state.onFoot = false;
        avatar.group.visible = false;
      }
      physics.resetToNearestRoad();
      snapRenderPoseToPhysics();
      resetCameraDynamics();
      camInitialized = false;
      showToast('Pathfinder R51 reset to nearest UAE lane', 1.8);
    } else if (code === 'KeyF') {
      toggleOnFoot();
    } else if (code === 'KeyU') {
      state.hudVisible = !state.hudVisible;
      document.getElementById('setting-hud').checked = state.hudVisible;
      syncHudVisibility();
    } else if (code === 'KeyM') {
      openMapModal();
    } else if (code === 'KeyG') {
      setMode('garage');
    } else if (code === 'KeyT') {
      openTimeTrialsModal();
    } else if (code === 'KeyV') {
      setMode('photo');
    }
  } else if (state.mode === 'photo' && code === 'KeyV') {
    exitPhotoMode();
  } else if (state.mode === 'garage' && code === 'KeyG') {
    setMode(state.previousMode === 'title' ? 'title' : 'drive');
  }
});

window.addEventListener('keyup', (e) => {
  keys[e.code] = false;
});

// Mouse drag orbit & wheel zoom
canvas.addEventListener('pointerdown', (e) => {
  if (state.mode === 'drive' || state.mode === 'photo' || state.mode === 'garage') {
    state.orbitDragging = true;
    state.orbitLastX = e.clientX;
    state.orbitLastY = e.clientY;
    if (state.mode === 'garage') {
      setGarageCamPreset('manual', false);
    }
  }
});
window.addEventListener('pointermove', (e) => {
  if (!state.orbitDragging) return;
  const dx = e.clientX - state.orbitLastX;
  const dy = e.clientY - state.orbitLastY;
  state.orbitLastX = e.clientX;
  state.orbitLastY = e.clientY;

  if (state.mode === 'garage') {
    state.garageOrbitAngle -= dx * 0.007;
    state.garageTargetAngle = state.garageOrbitAngle;
    state.garageCamHeight = Math.max(0.85, Math.min(3.2, state.garageCamHeight + dy * 0.006));
  } else {
    state.orbitYaw -= dx * 0.0065;
    state.orbitPitch = Math.max(-0.1, Math.min(1.05, state.orbitPitch + dy * 0.005));
  }
});
window.addEventListener('pointerup', () => {
  state.orbitDragging = false;
});
canvas.addEventListener(
  'wheel',
  (e) => {
    if (state.mode === 'photo') {
      e.preventDefault();
      state.photoDist = Math.max(3.2, Math.min(22, state.photoDist + e.deltaY * 0.008));
    } else if (state.mode === 'garage') {
      e.preventDefault();
      state.garageCamDist = Math.max(4.4, Math.min(9.5, state.garageCamDist + e.deltaY * 0.004));
    }
  },
  { passive: false }
);

// Touch button bindings
function bindTouchBtn(id, prop) {
  const el = document.getElementById(id);
  if (!el) return;
  const set = (v) => (e) => {
    e.preventDefault();
    unlockAudio();
    touchState[prop] = v;
  };
  el.addEventListener('pointerdown', set(true));
  el.addEventListener('pointerup', set(false));
  el.addEventListener('pointercancel', set(false));
  el.addEventListener('pointerleave', set(false));
}
bindTouchBtn('touch-left', 'left');
bindTouchBtn('touch-right', 'right');
bindTouchBtn('touch-gas', 'gas');
bindTouchBtn('touch-brake', 'brake');
bindTouchBtn('touch-handbrake', 'handbrake');
bindTouchBtn('touch-nitro', 'nitro');

const gpPrevButtons = {};

function readDrivingInput(out) {
  let throttle = keys['KeyW'] || keys['ArrowUp'] || touchState.gas ? 1 : 0;
  let brake = keys['KeyS'] || keys['ArrowDown'] || touchState.brake ? 1 : 0;
  let steer = 0;
  if (keys['KeyA'] || keys['ArrowLeft'] || touchState.left) steer += 1;
  if (keys['KeyD'] || keys['ArrowRight'] || touchState.right) steer -= 1;
  let handbrake = Boolean(keys['Space'] || touchState.handbrake);
  let nitrous = Boolean(keys['ShiftLeft'] || keys['ShiftRight'] || touchState.nitro);
  let horn = Boolean(keys['KeyH']);
  let rearView = Boolean(keys['KeyQ']);

  // Standard Gamepad API polling (RT/LT gas/brake, A/X N2O, B handbrake, Y cam, D-pad 4WD/TCS)
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  const gp = pads && pads[0];
  if (gp) {
    if (gp.buttons[7] && gp.buttons[7].value > 0.05) throttle = Math.max(throttle, gp.buttons[7].value);
    if (gp.buttons[6] && gp.buttons[6].value > 0.05) brake = Math.max(brake, gp.buttons[6].value);
    if (Math.abs(gp.axes[0]) > 0.12) steer = -gp.axes[0];
    if (gp.buttons[1]?.pressed) handbrake = true;
    if (gp.buttons[0]?.pressed || gp.buttons[2]?.pressed) nitrous = true; // A / X
    if (gp.buttons[5]?.pressed) horn = true;
    if (gp.buttons[4]?.pressed) rearView = true;

    const pressedOnce = (idx) => {
      const cur = Boolean(gp.buttons[idx]?.pressed);
      const was = Boolean(gpPrevButtons[idx]);
      gpPrevButtons[idx] = cur;
      return cur && !was;
    };
    if (pressedOnce(3)) {
      state.cameraMode = (state.cameraMode + 1) % state.cameraLabels.length;
      hudCamPill.textContent = `${state.cameraLabels[state.cameraMode]} · C`;
    }
    if (pressedOnce(14) || pressedOnce(15)) cycleDriveMode();
    if (pressedOnce(13)) toggleTcs();
  }

  out.throttle = throttle;
  out.brake = brake;
  out.steer = steer;
  out.handbrake = handbrake;
  out.horn = horn;
  out.rearView = rearView;
  out.nitrous = nitrous;
  out.nitro = nitrous;
  out.launchHold = false;
  return out;
}

function toggleOnFoot() {
  if (!state.onFoot) {
    if (physics.speedKmh > 12) {
      showToast('Slow down to step out of the Pathfinder', 1.8);
      return;
    }
    state.onFoot = true;
    // Step out from UAE left-hand driver door (+X in car local frame)
    const leftX = Math.cos(physics.yaw);
    const leftZ = -Math.sin(physics.yaw);
    avatar.x = physics.x + leftX * 1.95;
    avatar.z = physics.z + leftZ * 1.95;
    avatar.yaw = physics.yaw;
    avatar.group.position.set(avatar.x, getGroundHeight(avatar.x, avatar.z), avatar.z);
    avatar.group.rotation.y = avatar.yaw;
    avatar.group.visible = true;
    state.orbitYaw = 0;
    showToast('Exploring UAE on foot · Press F near the R51 to re-enter', 2.4);
  } else {
    const dist = Math.hypot(avatar.x - physics.x, avatar.z - physics.z);
    if (dist < 4.5) {
      state.onFoot = false;
      avatar.group.visible = false;
      enterCarPrompt.classList.add('hidden');
      state.orbitYaw = 0;
    } else {
      showToast('Walk closer to your Pathfinder R51 to get in', 1.8);
    }
  }
}

// =========================================================================
// TABBED BLACK BOX NFS / PS1 GARAGE SHOP & VISUAL CUSTOMIZATION UI
// =========================================================================
const GARAGE_CAM_PRESETS = {
  front: { angle: 0.62, dist: 6.0, height: 1.62 },
  side: { angle: Math.PI * 0.5, dist: 6.35, height: 1.44 },
  rear: { angle: Math.PI - 0.56, dist: 5.95, height: 1.62 },
  orbit: { angle: null, dist: 6.2, height: 1.66 }
};

function setGarageCamPreset(preset, snapUI = true) {
  state.garageCamPreset = preset;
  const spec = GARAGE_CAM_PRESETS[preset];
  if (spec) {
    if (spec.angle !== null) state.garageTargetAngle = spec.angle;
    state.garageCamDist = spec.dist;
    state.garageCamHeight = spec.height;
  }
  if (snapUI) {
    document.querySelectorAll('.garage-cam-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.garageCam === preset);
    });
  } else if (preset === 'manual') {
    document.querySelectorAll('.garage-cam-btn').forEach((b) => b.classList.remove('active'));
  }
}

document.querySelectorAll('.garage-cam-btn').forEach((btn) => {
  btn.addEventListener('click', () => setGarageCamPreset(btn.dataset.garageCam, true));
});

function clearGaragePreview() {
  upgradeSys.clearPreview();
  applyActiveBuild({ previewOnly: true });
  updateGarageStatsUI(null);
  syncPlateEditorFromState();
}

function updateGarageStatsUI(previewUpgrades = null) {
  const baseStats = getDisplayStats(upgradeSys.getState());
  const previewStats = previewUpgrades ? upgradeSys.getDisplayStats(previewUpgrades) : baseStats;

  garagePiBadge.textContent = `PI ${previewStats.pi} · ${previewStats.classTier}`;
  garagePiBadge.style.borderColor = previewStats.classColor;
  const scTag = upgradeSys.getUpgradeTier('engine') >= 3 || (previewUpgrades && previewUpgrades.engine >= 3)
    ? 'Supercharged'
    : '4.0L VQ40DE V6';
  garageHpLine.textContent = `${previewStats.hp} HP · ~${previewStats.estimatedTopSpeedKmh} KM/H · ${scTag}`;

  for (const key of Object.keys(statDom)) {
    const dom = statDom[key];
    const baseVal = baseStats[key] ?? 0;
    const prevVal = previewStats[key] ?? baseVal;
    dom.bar.style.width = `${baseVal}%`;
    dom.val.textContent = String(prevVal);

    dom.preview.classList.remove('gain', 'loss');
    dom.val.style.color = '';

    if (prevVal > baseVal) {
      dom.preview.classList.add('gain');
      dom.preview.style.left = '0%';
      dom.preview.style.width = `${prevVal}%`;
      dom.val.style.color = '#44f295';
    } else if (prevVal < baseVal) {
      dom.preview.classList.add('loss');
      dom.preview.style.left = `${prevVal}%`;
      dom.preview.style.width = `${baseVal - prevVal}%`;
      dom.val.style.color = '#ff6b61';
    } else {
      dom.preview.style.left = '0%';
      dom.preview.style.width = '0%';
    }
  }
}

function syncPlateEditorFromState() {
  const vis = upgradeSys.getVisualConfig();
  if (document.activeElement !== plateCodeInput) plateCodeInput.value = vis.plateCode;
  if (document.activeElement !== plateNumberInput) plateNumberInput.value = vis.plateNumber;
  platePreviewCode.textContent = vis.plateCode;
  platePreviewNum.textContent = vis.plateNumber;
}

function previewPlateLive() {
  const rawCode = plateCodeInput.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 1);
  const rawNum = plateNumberInput.value.replace(/[^0-9]/g, '').slice(0, 5);
  plateCodeInput.value = rawCode;
  plateNumberInput.value = rawNum;
  const code = sanitizePlateCode(rawCode || upgradeSys.getVisual('plateCode'));
  const num = sanitizePlateNumber(rawNum || upgradeSys.getVisual('plateNumber'));
  platePreviewCode.textContent = code;
  platePreviewNum.textContent = num;
  if (rawCode.length > 0 && rawNum.length > 0) {
    upgradeSys.setLicensePlate(code, num);
  }
  pathfinder.applyCustomization({
    ...upgradeSys.getVisualConfig(),
    plateCode: code,
    plateNumber: num
  });
}

plateCodeInput.addEventListener('input', previewPlateLive);
plateNumberInput.addEventListener('input', previewPlateLive);
const commitCustomPlate = () => {
  const res = upgradeSys.setLicensePlate(plateCodeInput.value, plateNumberInput.value);
  if (res.ok) {
    plateCodeInput.value = res.plateCode;
    plateNumberInput.value = res.plateNumber;
    platePreviewCode.textContent = res.plateCode;
    platePreviewNum.textContent = res.plateNumber;
    applyActiveBuild({ previewOnly: false });
    sound.playCheckpoint(false);
    showToast(`Dubai Plate updated: DUBAI ${res.plateCode} ${res.plateNumber}`, 2.2);
  }
};
plateApplyBtn.addEventListener('click', commitCustomPlate);
plateCodeInput.addEventListener('keydown', (e) => {
  if (e.code === 'Enter') commitCustomPlate();
});
plateNumberInput.addEventListener('keydown', (e) => {
  if (e.code === 'Enter') commitCustomPlate();
});

function renderPaintTab() {
  const currentPaintId = upgradeSys.getVisual('paintId');
  const currentFinishId = upgradeSys.getVisual('paintFinish');
  const currentPaintObj = VISUAL_CATALOG.paintId.find((p) => p.id === currentPaintId) || VISUAL_CATALOG.paintId[0];
  garagePaintNameEl.textContent = currentPaintObj.name;

  garageSwatchesEl.innerHTML = '';
  for (const sw of VISUAL_CATALOG.paintId) {
    const owned = upgradeSys.isVisualOwned('paintId', sw.id);
    const equipped = currentPaintId === sw.id;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'swatch-btn' + (equipped ? ' active' : '');
    btn.style.background = sw.hex;
    btn.title = `${sw.name} (${equipped ? 'Equipped' : owned ? 'Owned' : formatAED(sw.price)})`;
    btn.setAttribute('aria-label', sw.name);

    btn.addEventListener('pointerenter', () => {
      garagePaintNameEl.textContent = equipped
        ? sw.name
        : owned
        ? `${sw.name} · Owned`
        : `${sw.name} · ${formatAED(sw.price)}`;
      upgradeSys.setPreview({ visual: { paintId: sw.id } });
      applyActiveBuild({ previewOnly: true });
    });
    btn.addEventListener('pointerleave', () => {
      garagePaintNameEl.textContent = currentPaintObj.name;
      clearGaragePreview();
    });
    btn.addEventListener('click', () => {
      const res = upgradeSys.buyOrEquipVisual('paintId', sw.id);
      if (!res.ok) {
        showToast(`${res.reason} — Win races or drift to earn AED!`, 2.4);
        return;
      }
      upgradeSys.clearPreview();
      applyActiveBuild({ previewOnly: false });
      if (res.cost > 0) sound.playCheckpoint(false);
      showToast(
        res.cost > 0 ? `Painted ${sw.name} (-${formatAED(res.cost)})` : `Paint equipped: ${sw.name}`,
        2.0
      );
      renderPaintTab();
    });
    garageSwatchesEl.appendChild(btn);
  }

  garageFinishGroupEl.innerHTML = '';
  for (const fin of VISUAL_CATALOG.paintFinish) {
    const owned = upgradeSys.isVisualOwned('paintFinish', fin.id);
    const equipped = currentFinishId === fin.id;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'seg-btn' + (equipped ? ' active' : '');
    btn.textContent = equipped || owned ? fin.name : `${fin.name} · ${(fin.price / 1000).toFixed(1)}K`;
    btn.title = equipped ? 'Equipped' : owned ? 'Owned' : formatAED(fin.price);

    btn.addEventListener('pointerenter', () => {
      upgradeSys.setPreview({ visual: { paintFinish: fin.id } });
      applyActiveBuild({ previewOnly: true });
    });
    btn.addEventListener('pointerleave', () => clearGaragePreview());
    btn.addEventListener('click', () => {
      const res = upgradeSys.buyOrEquipVisual('paintFinish', fin.id);
      if (!res.ok) {
        showToast(`${res.reason} — Win races or drift to earn AED!`, 2.4);
        return;
      }
      upgradeSys.clearPreview();
      applyActiveBuild({ previewOnly: false });
      if (res.cost > 0) sound.playCheckpoint(false);
      showToast(
        res.cost > 0 ? `Applied ${fin.name} finish (-${formatAED(res.cost)})` : `${fin.name} finish equipped`,
        2.0
      );
      renderPaintTab();
    });
    garageFinishGroupEl.appendChild(btn);
  }

  syncPlateEditorFromState();
}

function buildVisualSection(title, category, { showColorDot = false, camHint = null } = {}) {
  const section = document.createElement('div');
  section.className = 'garage-section';

  const head = document.createElement('div');
  head.className = 'garage-section-head';
  const titleEl = document.createElement('span');
  titleEl.className = 'garage-section-title';
  titleEl.textContent = title;
  head.appendChild(titleEl);
  section.appendChild(head);

  const grid = document.createElement('div');
  grid.className = 'garage-options-grid';

  const equippedId = upgradeSys.getVisual(category);
  const items = VISUAL_CATALOG[category] || [];

  for (const item of items) {
    const owned = upgradeSys.isVisualOwned(category, item.id);
    const equipped = equippedId === item.id;
    const canAfford = owned || upgradeSys.canAfford(item.price);

    const card = document.createElement('button');
    card.type = 'button';
    card.className =
      'garage-card' +
      (equipped ? ' equipped' : owned ? ' owned' : '') +
      (!canAfford ? ' locked' : '');

    const top = document.createElement('div');
    top.className = 'garage-card-top';
    const nameSpan = document.createElement('span');
    nameSpan.className = 'garage-card-title';
    nameSpan.textContent = item.name;
    top.appendChild(nameSpan);

    if (showColorDot) {
      const dot = document.createElement('span');
      dot.className = 'garage-color-dot';
      if (item.hex) {
        dot.style.background = item.hex;
        if (category === 'underglow') {
          dot.style.boxShadow = `0 0 8px ${item.hex}`;
        }
      } else {
        dot.style.background = 'linear-gradient(135deg, #222 45%, #e84135 45%, #e84135 55%, #222 55%)';
      }
      top.appendChild(dot);
    }
    card.appendChild(top);

    if (item.description) {
      const desc = document.createElement('div');
      desc.className = 'garage-card-desc';
      desc.textContent = item.description;
      card.appendChild(desc);
    }

    const foot = document.createElement('div');
    foot.className = 'garage-card-footer';
    if (equipped) {
      const badge = document.createElement('span');
      badge.className = 'garage-card-badge badge-equipped';
      badge.textContent = 'Equipped';
      foot.appendChild(badge);
    } else if (owned) {
      const badge = document.createElement('span');
      badge.className = 'garage-card-badge badge-owned';
      badge.textContent = 'Owned';
      foot.appendChild(badge);
    } else {
      const price = document.createElement('span');
      price.className = 'garage-card-price';
      price.textContent = formatAED(item.price);
      foot.appendChild(price);
    }
    card.appendChild(foot);

    card.addEventListener('pointerenter', () => {
      upgradeSys.setPreview({ visual: { [category]: item.id } });
      applyActiveBuild({ previewOnly: true });
    });
    card.addEventListener('pointerleave', () => clearGaragePreview());
    card.addEventListener('click', () => {
      if (camHint && state.garageCamPreset !== 'manual') {
        setGarageCamPreset(camHint, true);
      }
      const res = upgradeSys.buyOrEquipVisual(category, item.id);
      if (!res.ok) {
        showToast(`${res.reason} — Win races or drift to earn AED!`, 2.4);
        return;
      }
      upgradeSys.clearPreview();
      applyActiveBuild({ previewOnly: false });
      if (res.cost > 0) sound.playCheckpoint(false);
      showToast(
        res.cost > 0 ? `Installed ${item.name} (-${formatAED(res.cost)})` : `Equipped ${item.name}`,
        2.0
      );
      renderActiveGarageTab();
    });

    grid.appendChild(card);
  }

  section.appendChild(grid);
  return section;
}

function renderBodyTab() {
  const pane = garagePanes.body;
  pane.innerHTML = '';
  pane.appendChild(buildVisualSection('Front Bumper & Bullbar', 'frontBumper', { camHint: 'front' }));
  pane.appendChild(buildVisualSection('Hood', 'hood', { camHint: 'front' }));
  pane.appendChild(buildVisualSection('Rear Spoiler & Wing', 'spoiler', { camHint: 'rear' }));
  pane.appendChild(buildVisualSection('Roof Rack & LED Lightbar', 'roof', { camHint: 'front' }));
  pane.appendChild(buildVisualSection('Exhaust Tips', 'exhaust', { camHint: 'rear' }));
}

function renderWheelsTab() {
  const pane = garagePanes.wheels;
  pane.innerHTML = '';
  pane.appendChild(buildVisualSection('Alloy Rim Style', 'wheels', { camHint: 'side' }));
  pane.appendChild(buildVisualSection('Rim Finish', 'wheelColor', { showColorDot: true, camHint: 'side' }));
  pane.appendChild(buildVisualSection('Brake Calipers', 'caliperColor', { showColorDot: true, camHint: 'side' }));
  pane.appendChild(buildVisualSection('Window Tint', 'windowTint', { showColorDot: true }));
  pane.appendChild(buildVisualSection('Underglow Neon', 'underglow', { showColorDot: true }));
}

function renderPerformanceTab() {
  const pane = garagePanes.performance;
  pane.innerHTML = '';

  for (const catId of UPGRADE_CATEGORIES) {
    const cat = UPGRADE_CATALOG[catId];
    const equippedTier = upgradeSys.getUpgradeTier(catId);
    const equippedSpec = cat.tiers[equippedTier];

    const block = document.createElement('div');
    block.className = 'perf-cat-block';

    const head = document.createElement('div');
    head.className = 'perf-cat-head';
    const nameEl = document.createElement('span');
    nameEl.className = 'perf-cat-name';
    nameEl.textContent = cat.name;
    const curEl = document.createElement('span');
    curEl.className = 'perf-cat-current';
    curEl.textContent =
      catId === 'engine' ? `${equippedSpec.stage} · ${equippedSpec.hp} HP` : `${equippedSpec.stage} · ${equippedSpec.name}`;
    head.append(nameEl, curEl);
    block.appendChild(head);

    const stageRow = document.createElement('div');
    stageRow.className = 'garage-stage-row';

    const detailEl = document.createElement('div');
    detailEl.className = 'perf-stage-detail';
    const setDetail = (spec, isOwned, isEquipped) => {
      const priceTag = isEquipped ? 'EQUIPPED' : isOwned ? 'OWNED' : formatAED(spec.price);
      detailEl.innerHTML = `<span>${spec.description}</span><strong class="garage-card-price">${priceTag}</strong>`;
    };
    setDetail(equippedSpec, true, true);

    for (const spec of cat.tiers) {
      const owned = upgradeSys.isUpgradeOwned(catId, spec.tier);
      const equipped = equippedTier === spec.tier;
      const canAfford = owned || upgradeSys.canAfford(spec.price);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className =
        'garage-stage-btn' +
        (equipped ? ' equipped' : owned ? ' owned' : '') +
        (!canAfford ? ' cant-afford' : '');

      const shortPrice = equipped
        ? 'EQ'
        : owned
        ? 'OWN'
        : spec.price >= 1000
        ? `${(spec.price / 1000).toFixed(spec.price % 1000 === 0 ? 0 : 1)}K`
        : String(spec.price);
      btn.innerHTML = `<span>${spec.stage}</span><span>${shortPrice}</span>`;
      btn.title = `${spec.name} — ${spec.description}`;

      btn.addEventListener('pointerenter', () => {
        setDetail(spec, owned, equipped);
        const override = { [catId]: spec.tier };
        upgradeSys.setPreview({ upgrades: override });
        updateGarageStatsUI(override);
        if (catId === 'suspension') {
          pathfinder.setRideHeight(spec.rideHeightOffsetM);
        }
      });

      btn.addEventListener('pointerleave', () => {
        setDetail(equippedSpec, true, true);
        clearGaragePreview();
      });

      btn.addEventListener('click', () => {
        const res = upgradeSys.buyOrEquipUpgrade(catId, spec.tier);
        if (!res.ok) {
          showToast(`${res.reason} — Win races or drift to earn AED!`, 2.4);
          return;
        }
        upgradeSys.clearPreview();
        applyActiveBuild({ previewOnly: false });
        updateGarageStatsUI(null);
        if (res.cost > 0) sound.playCheckpoint(true);
        const extra =
          catId === 'engine' && spec.tier === 3
            ? ' · Supercharger Whine Unlocked!'
            : catId === 'nitrous' && spec.tier >= 1
            ? ' · Hold SHIFT / N2O to Boost!'
            : '';
        showToast(
          res.cost > 0
            ? `Upgraded: ${spec.name} (-${formatAED(res.cost)})${extra}`
            : `Equipped: ${spec.name}${extra}`,
          2.6
        );
        renderPerformanceTab();
      });

      stageRow.appendChild(btn);
    }

    block.append(stageRow, detailEl);
    pane.appendChild(block);
  }
}

function renderActiveGarageTab() {
  for (const [tab, pane] of Object.entries(garagePanes)) {
    pane.classList.toggle('hidden', tab !== state.garageTab);
  }
  document.querySelectorAll('.garage-tab-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.garageTab === state.garageTab);
  });

  if (state.garageTab === 'paint') renderPaintTab();
  else if (state.garageTab === 'body') renderBodyTab();
  else if (state.garageTab === 'wheels') renderWheelsTab();
  else if (state.garageTab === 'performance') renderPerformanceTab();

  updateGarageStatsUI(null);
}

document.querySelectorAll('.garage-tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    clearGaragePreview();
    state.garageTab = btn.dataset.garageTab;
    if (state.garageTab === 'wheels') setGarageCamPreset('side', true);
    else if (state.garageTab === 'performance') setGarageCamPreset('orbit', true);
    else setGarageCamPreset('front', true);
    renderActiveGarageTab();
  });
});

upgradeSys.subscribe((ev) => {
  syncWalletDisplays();
  if (ev.type === 'cash' && ev.delta > 0 && state.mode === 'garage') {
    renderActiveGarageTab();
  }
});

// Garage header actions
document.getElementById('garage-back-btn').addEventListener('click', () => {
  setMode(state.previousMode === 'title' ? 'title' : 'drive');
});
document.getElementById('garage-drive-btn').addEventListener('click', () => setMode('drive'));
document.getElementById('garage-lights-btn').addEventListener('click', (e) => {
  const next = !pathfinder.isLightsEnabled();
  pathfinder.setLightsEnabled(next);
  e.currentTarget.textContent = `Headlights: ${next ? 'On' : 'Off'}`;
});
hudWalletChip.addEventListener('click', () => {
  if (state.mode === 'drive') setMode('garage');
});

// =========================================================================
// MAP CONTROLLER, MODALS & MODE SWITCHING
// =========================================================================
const mapSearchInput = document.getElementById('map-search-input');
const mapDestList = document.getElementById('map-destinations-list');
const mapClearGpsBtn = document.getElementById('map-clear-gps-btn');
const mapTeleportBtn = document.getElementById('map-teleport-btn');
const mapFastTravelBtn = document.getElementById('map-fasttravel-btn');

function selectMapLandmark(lm) {
  if (!lm) return;
  state.selectedMapLandmarkId = lm.id;
  state.gpsDestination = lm;
  mapController.centerOn(lm.x, lm.z);
  mapClearGpsBtn.classList.remove('hidden');
  mapTeleportBtn.classList.remove('hidden');
  if (mapFastTravelBtn) mapFastTravelBtn.classList.remove('hidden');
  renderMapDestinations(mapSearchInput.value);
}

const mapController = new DubaiMapController({
  miniCanvas: minimapCanvas,
  fullCanvas: document.getElementById('full-map-canvas'),
  mapBuildings: city.mapBuildings,
  onSelectDestination: selectMapLandmark
});

function isAnyModalOpen() {
  return (
    !settingsModal.classList.contains('hidden') ||
    !timeTrialsModal.classList.contains('hidden') ||
    !controlsModal.classList.contains('hidden') ||
    !mapModal.classList.contains('hidden')
  );
}

function closeAllModals() {
  settingsModal.classList.add('hidden');
  timeTrialsModal.classList.add('hidden');
  controlsModal.classList.add('hidden');
  mapModal.classList.add('hidden');
}

function syncHudVisibility() {
  const show = state.mode === 'drive' && state.hudVisible;
  document.getElementById('minimap-wrap').classList.toggle('hidden', !show);
  document.getElementById('speedo-wrap').classList.toggle('hidden', !show);
  if (hudWalletWrap) hudWalletWrap.classList.toggle('hidden', !show);
}

function setMode(newMode) {
  if (state.mode === 'garage' && newMode !== 'garage') {
    clearGaragePreview();
  }
  if (state.mode !== newMode && state.mode !== 'paused') {
    state.previousMode = state.mode;
  }
  state.mode = newMode;
  closeAllModals();
  pauseModal.classList.add('hidden');

  titleOverlay.classList.toggle('hidden', newMode !== 'title');
  hudEl.classList.toggle('hidden', newMode !== 'drive');
  garageOverlay.classList.toggle('hidden', newMode !== 'garage');
  photoOverlay.classList.toggle('hidden', newMode !== 'photo');
  touchControls.classList.toggle('active', newMode === 'drive');

  if (newMode === 'garage') {
    setGarageCamPreset('front', true);
    renderActiveGarageTab();
    syncWalletDisplays();
  }

  if (newMode !== 'photo') {
    camera.fov = 56;
    camera.updateProjectionMatrix();
    lighting.setExposureOffset(0);
  } else {
    state.orbitYaw = 0.72;
    state.photoHeight = 1.6;
    state.photoDist = 6.2;
    document.getElementById('photo-height').value = '1.6';
    document.getElementById('photo-height-val').textContent = '1.6 m';
    applyPhotoFov(Number(document.getElementById('photo-fov').value));
  }

  if (newMode === 'drive') {
    state.orbitYaw = 0;
    state.orbitPitch = 0.22;
    snapRenderPoseToPhysics();
    syncHudVisibility();
    syncDrivetrainHud();
    syncNitrousHudVisibility();
    syncWalletDisplays();
  }
}

function exitPhotoMode() {
  setMode(state.previousMode === 'title' ? 'title' : 'drive');
}

function openPauseMenu() {
  if (state.mode === 'drive') state.previousMode = 'drive';
  state.mode = 'paused';
  const street = getStreetInfo(physics.x, physics.z);
  document.getElementById('pause-street-label').textContent = street.name.toUpperCase();
  pauseModal.classList.remove('hidden');
  sound.setHorn(false);
}

function resumeDrive() {
  pauseModal.classList.add('hidden');
  closeAllModals();
  setMode('drive');
}

// Title & Pause buttons
document.getElementById('btn-drive').addEventListener('click', () => setMode('drive'));
document.getElementById('btn-garage').addEventListener('click', () => setMode('garage'));
document.getElementById('btn-map').addEventListener('click', () => openMapModal());
document.getElementById('btn-timetrials').addEventListener('click', () => openTimeTrialsModal());

document.getElementById('title-controls-btn').addEventListener('click', () => controlsModal.classList.remove('hidden'));
document.getElementById('title-settings-btn').addEventListener('click', () => settingsModal.classList.remove('hidden'));
document.getElementById('title-mute-btn').addEventListener('click', () => {
  sound.init();
  sound.setMuted(!sound.muted);
  syncMuteButton();
  saveSettings({ muted: sound.muted });
  showToast(sound.muted ? 'Audio muted' : 'Audio on', 1.3);
});
document.getElementById('title-fullscreen-btn').addEventListener('click', () => {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen?.().catch(() => {});
  } else {
    document.exitFullscreen?.().catch(() => {});
  }
});

document.getElementById('hud-pause-btn').addEventListener('click', openPauseMenu);
document.getElementById('minimap-wrap').addEventListener('click', openMapModal);

document.getElementById('pause-resume-btn').addEventListener('click', resumeDrive);
document.getElementById('pause-garage-btn').addEventListener('click', () => setMode('garage'));
document.getElementById('pause-map-btn').addEventListener('click', () => {
  pauseModal.classList.add('hidden');
  openMapModal();
});
document.getElementById('pause-photo-btn').addEventListener('click', () => setMode('photo'));
document.getElementById('pause-tt-btn').addEventListener('click', () => {
  pauseModal.classList.add('hidden');
  openTimeTrialsModal();
});
document.getElementById('pause-settings-btn').addEventListener('click', () => settingsModal.classList.remove('hidden'));
document.getElementById('pause-controls-btn').addEventListener('click', () => controlsModal.classList.remove('hidden'));
document.getElementById('pause-title-btn').addEventListener('click', () => {
  cancelActiveRace(false);
  setMode('title');
});

document.querySelectorAll('[data-close-modal]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const id = btn.getAttribute('data-close-modal');
    document.getElementById(id).classList.add('hidden');
    if (state.mode === 'paused' && !isAnyModalOpen()) {
      pauseModal.classList.remove('hidden');
    }
  });
});

// Settings Controls
document.querySelectorAll('#setting-tod .seg-btn').forEach((btn) => {
  btn.addEventListener('click', () => applyTimeOfDay(btn.dataset.value));
});
document.querySelectorAll('#setting-graphics .seg-btn').forEach((btn) => {
  btn.addEventListener('click', () => applyGraphicsQuality(btn.dataset.value));
});
document.getElementById('setting-volume').addEventListener('input', (e) => {
  sound.init();
  const vol = Number(e.target.value) / 100;
  sound.setVolume(vol);
  saveSettings({ volume: vol });
});
document.getElementById('setting-traffic').addEventListener('change', (e) => {
  traffic.setEnabled(e.target.checked);
  saveSettings({ traffic: e.target.checked });
});
document.getElementById('setting-hud').addEventListener('change', (e) => {
  state.hudVisible = e.target.checked;
  syncHudVisibility();
  saveSettings({ hud: e.target.checked });
});

// Photo Mode Controls (uses postFX.render(0) so PS1 pixelation & dithering are captured!)
function applyPhotoFov(mm) {
  const vFov = (2 * Math.atan(24 / (2 * mm)) * 180) / Math.PI;
  state.photoFov = vFov;
  camera.fov = vFov;
  camera.updateProjectionMatrix();
  document.getElementById('photo-fov-val').textContent = `${mm} mm`;
}
document.getElementById('photo-fov').addEventListener('input', (e) => applyPhotoFov(Number(e.target.value)));
document.getElementById('photo-height').addEventListener('input', (e) => {
  state.photoHeight = Number(e.target.value);
  document.getElementById('photo-height-val').textContent = `${state.photoHeight.toFixed(1)} m`;
});
document.getElementById('photo-exp').addEventListener('input', (e) => {
  const ev = Number(e.target.value);
  lighting.setExposureOffset(ev);
  document.getElementById('photo-exp-val').textContent = `${ev >= 0 ? '+' : ''}${ev.toFixed(1)} EV`;
});
document.getElementById('photo-exit-btn').addEventListener('click', () => exitPhotoMode());
document.getElementById('photo-hide-btn').addEventListener('click', (e) => {
  state.photoHideTools = !state.photoHideTools;
  photoToolsBar.classList.toggle('hidden', state.photoHideTools);
  e.currentTarget.textContent = state.photoHideTools ? 'Show tools' : 'Hide tools';
});
document.getElementById('photo-save-btn').addEventListener('click', () => {
  postFX.render(0, false);
  const a = document.createElement('a');
  a.download = `pathfinder-r51-uae-${Date.now()}.png`;
  a.href = canvas.toDataURL('image/png');
  a.click();
  showToast('PS1 Photo saved!', 1.8);
});

// =========================================================================
// RACES & MOUNTAIN TOUGE MODAL (Category Filter + Difficulty + AED Payouts)
// =========================================================================
function cancelActiveRace(showMsg = true) {
  timeTrials.cancel();
  ttHud.classList.add('hidden');
  raceCountdownEl.classList.add('hidden');
  raceCornerHint.classList.add('hidden');
  if (showMsg) showToast('Exited race — Free Roam active', 1.8);
}

if (raceQuitBtn) {
  raceQuitBtn.addEventListener('click', () => cancelActiveRace(true));
}

function renderRacesList(cat = state.raceCategory) {
  state.raceCategory = cat;
  document.querySelectorAll('#race-filter-tabs .seg-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.raceCat === cat);
  });
  document.querySelectorAll('#race-difficulty-tabs .seg-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.difficulty === state.raceDifficulty);
  });

  const list = document.getElementById('tt-course-list');
  list.innerHTML = '';
  const filtered = cat === 'all' ? RACES : RACES.filter((c) => c.category === cat);

  for (const c of filtered) {
    const best = timeTrials.getBestTime(c.id);
    const bestPos = timeTrials.getBestPos(c.id);
    const payout = getCoursePayoutPreview(c, state.raceDifficulty, 1);
    const firstPrize = payout?.aedReward ?? payout?.baseReward ?? 0;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tt-item';
    btn.innerHTML = `
      <div>
        <span class="race-badge ${c.category}">${c.badge || 'RACE'}</span>
        <div class="tt-item-name">${c.name}</div>
        <div class="tt-item-sub">${c.subtitle} · ${c.checkpoints.length} checkpoints</div>
      </div>
      <div class="tt-item-right">
        <div class="tt-item-best">${best ? `${bestPos ? ordinal(bestPos) + ' · ' : ''}${formatTime(best)}` : 'NEW'}</div>
        <div class="tt-item-reward">1ST: ${formatAED(firstPrize)}</div>
      </div>
    `;
    btn.addEventListener('click', () => {
      unlockAudio();
      state.onFoot = false;
      avatar.group.visible = false;
      state.gpsDestination = null;
      timeTrials.startCourse(c.id, physics, { difficulty: state.raceDifficulty });
      snapRenderPoseToPhysics();
      resetCameraDynamics();
      camInitialized = false;
      ttHud.classList.remove('hidden');
      ttCourseLine.textContent = `${c.name.toUpperCase()} · 1 / ${c.checkpoints.length}`;
      setMode('drive');
      const diffCap = state.raceDifficulty.toUpperCase();
      showToast(`${c.category === 'touge' ? 'Touge Race' : 'Street Race'} (${diffCap}): ${c.name}`, 2.6);
    });
    list.appendChild(btn);
  }
}

document.querySelectorAll('#race-filter-tabs .seg-btn').forEach((b) => {
  b.addEventListener('click', () => renderRacesList(b.dataset.raceCat));
});
document.querySelectorAll('#race-difficulty-tabs .seg-btn').forEach((b) => {
  b.addEventListener('click', () => {
    applyRaceDifficulty(b.dataset.difficulty);
    renderRacesList(state.raceCategory);
  });
});

function openTimeTrialsModal() {
  renderRacesList(state.raceCategory);
  timeTrialsModal.classList.remove('hidden');
}

// =========================================================================
// INTERACTIVE DUBAI & AL HAJAR MAP MODAL
// =========================================================================
function renderMapDestinations(filter = '') {
  const q = filter.trim().toLowerCase();
  mapDestList.innerHTML = '';

  const sorted = [...LANDMARKS]
    .filter((l) => !q || l.name.toLowerCase().includes(q) || l.district.toLowerCase().includes(q))
    .map((l) => ({ ...l, dist: Math.hypot(l.x - physics.x, l.z - physics.z) }))
    .sort((a, b) => a.dist - b.dist);

  for (const lm of sorted) {
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'dest-row' + (state.selectedMapLandmarkId === lm.id ? ' active' : '');
    const distStr = lm.dist >= 1000 ? `${(lm.dist / 1000).toFixed(2)} km` : `${Math.round(lm.dist)} m`;
    row.innerHTML = `
      <div>
        <div class="dest-name">${lm.name}</div>
        <div class="dest-district">${lm.district}</div>
      </div>
      <span class="dest-dist">${distStr}</span>
    `;
    row.addEventListener('click', () => selectMapLandmark(lm));
    mapDestList.appendChild(row);
  }
}

function openMapModal() {
  mapController.centerOn(physics.x, physics.z);
  mapSearchInput.value = '';
  mapClearGpsBtn.classList.toggle('hidden', !state.gpsDestination);
  mapTeleportBtn.classList.toggle('hidden', !state.gpsDestination);
  if (mapFastTravelBtn) mapFastTravelBtn.classList.toggle('hidden', !state.gpsDestination);
  renderMapDestinations('');
  mapModal.classList.remove('hidden');
}

mapSearchInput.addEventListener('input', (e) => renderMapDestinations(e.target.value));
document.getElementById('map-zoom-in').addEventListener('click', () => mapController.zoomIn());
document.getElementById('map-zoom-out').addEventListener('click', () => mapController.zoomOut());
document.getElementById('map-center-btn').addEventListener('click', () => mapController.centerOn(physics.x, physics.z));
const mapMountainsBtn = document.getElementById('map-mountains-btn');
if (mapMountainsBtn) {
  mapMountainsBtn.addEventListener('click', () => mapController.fitMountains());
}
document.getElementById('map-fit-btn').addEventListener('click', () => mapController.fitWholeCity());
mapClearGpsBtn.addEventListener('click', () => {
  state.gpsDestination = null;
  state.selectedMapLandmarkId = null;
  mapClearGpsBtn.classList.add('hidden');
  mapTeleportBtn.classList.add('hidden');
  if (mapFastTravelBtn) mapFastTravelBtn.classList.add('hidden');
  renderMapDestinations(mapSearchInput.value);
});
if (mapFastTravelBtn) {
  mapFastTravelBtn.addEventListener('click', () => {
    if (state.gpsDestination) {
      const lm = state.gpsDestination;
      const snap = findNearestRoadSnap(lm.driveX ?? lm.x, lm.driveZ ?? lm.z);
      state.onFoot = false;
      avatar.group.visible = false;
      cancelActiveRace(false);
      physics.teleport(snap.x, snap.z, snap.yaw);
      snapRenderPoseToPhysics();
      resetCameraDynamics();
      camInitialized = false;
      closeAllModals();
      setMode('drive');
      showToast(`Fast Traveled to ${lm.name}`, 2.4);
    }
  });
}
mapTeleportBtn.addEventListener('click', () => {
  if (state.gpsDestination) {
    closeAllModals();
    setMode('drive');
    showToast(`GPS Route set to ${state.gpsDestination.name}`, 2.2);
  }
});

// =========================================================================
// LIVE DRIVING AED EARNINGS (DRIFT COMBOS + NEAR-MISSES + TOP SPEED BURST)
// =========================================================================
const earnings = {
  driftDuration: 0,
  driftGrace: 0,
  driftCombo: 0,
  driftCooldown: 0,
  nearMissCombo: 0,
  nearMissComboTimer: 0,
  recentImpactCooldown: 0,
  topSpeedCooldown: 0
};

function updateLiveEarnings(dt, simTime, frameMaxImpact) {
  if (earnings.driftCooldown > 0) earnings.driftCooldown = Math.max(0, earnings.driftCooldown - dt);
  if (earnings.nearMissComboTimer > 0) {
    earnings.nearMissComboTimer -= dt;
    if (earnings.nearMissComboTimer <= 0) earnings.nearMissCombo = 0;
  }
  if (earnings.recentImpactCooldown > 0) {
    earnings.recentImpactCooldown = Math.max(0, earnings.recentImpactCooldown - dt);
  }
  if (earnings.topSpeedCooldown > 0) {
    earnings.topSpeedCooldown = Math.max(0, earnings.topSpeedCooldown - dt);
  }

  if (frameMaxImpact >= 3.2) {
    earnings.recentImpactCooldown = 0.65;
    // Heavy crash cancels unbanked drift streak
    earnings.driftDuration = 0;
    earnings.driftGrace = 0;
    earnings.driftCombo = 0;
    return;
  }

  if (timeTrials.isLaunchHold()) return;

  // 1. Sustained Drift Combo Bonus
  const driftCfg = AED_REWARDS.drift;
  const slipDeg = Math.abs((physics.driftAngle || 0) * (180 / Math.PI));
  const isDriftingNow =
    physics.speedKmh >= driftCfg.minSpeedKmh &&
    (slipDeg >= driftCfg.minAngleDeg || (physics.driftIntensity || 0) >= 0.28);

  if (isDriftingNow) {
    earnings.driftDuration += dt;
    earnings.driftGrace = 0.48;
  } else if (earnings.driftGrace > 0) {
    earnings.driftGrace -= dt;
    if (earnings.driftGrace <= 0) {
      if (earnings.driftDuration >= driftCfg.minDurationSec && earnings.driftCooldown <= 0) {
        earnings.driftCombo = Math.min(driftCfg.maxComboMult, earnings.driftCombo + 1);
        const mult = 1 + (earnings.driftCombo - 1) * 0.45;
        const raw = (driftCfg.baseBonus + earnings.driftDuration * driftCfg.perSecond) * mult;
        const payout = Math.min(driftCfg.maxSinglePayout, Math.round(raw / 50) * 50);
        upgradeSys.addCash(payout, 'Drift Bonus');
        showAedPopup(payout, earnings.driftCombo > 1 ? `DRIFT COMBO ×${earnings.driftCombo}` : 'DRIFT BONUS');
        earnings.driftCooldown = driftCfg.cooldownSec;
      }
      earnings.driftDuration = 0;
    }
  } else if (earnings.driftCombo > 0 && earnings.driftCooldown <= 0) {
    earnings.driftCombo = 0;
  }

  // 2. High-Speed Traffic Near-Miss Bonus (zero allocations!)
  const nmCfg = AED_REWARDS.nearMiss;
  if (
    traffic.enabled &&
    traffic.vehicles &&
    physics.speedKmh >= nmCfg.minSpeedKmh &&
    earnings.recentImpactCooldown <= 0
  ) {
    const maxDistSq = nmCfg.maxDistanceM * nmCfg.maxDistanceM;
    const minDistSq = 1.85 * 1.85;
    const list = traffic.vehicles;
    for (let i = 0; i < list.length; i++) {
      const tv = list[i];
      if (tv._lastNearMissTime && simTime - tv._lastNearMissTime < 6.5) continue;
      const dx = physics.x - tv.x;
      const dz = physics.z - tv.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < maxDistSq && dSq > minDistSq) {
        tv._lastNearMissTime = simTime;
        earnings.nearMissCombo = Math.min(nmCfg.maxComboMult, earnings.nearMissCombo + 1);
        earnings.nearMissComboTimer = nmCfg.comboWindowSec;
        const isHigh = physics.speedKmh >= nmCfg.highSpeedKmh;
        const base = isHigh ? nmCfg.highSpeedBonus : nmCfg.baseBonus;
        const payout = Math.round((base * (1 + (earnings.nearMissCombo - 1) * 0.35)) / 25) * 25;
        upgradeSys.addCash(payout, isHigh ? 'High-Speed Near Miss' : 'Near Miss');
        const label = isHigh
          ? `SUPER NEAR MISS${earnings.nearMissCombo > 1 ? ` ×${earnings.nearMissCombo}` : ''}`
          : `NEAR MISS${earnings.nearMissCombo > 1 ? ` ×${earnings.nearMissCombo}` : ''}`;
        showAedPopup(payout, label);
        break;
      }
    }
  }

  // 3. Top-Speed Highway Burst Bonus
  const tsCfg = AED_REWARDS.topSpeedBurst;
  if (physics.speedKmh >= tsCfg.thresholdKmh && earnings.topSpeedCooldown <= 0) {
    earnings.topSpeedCooldown = tsCfg.cooldownSec;
    upgradeSys.addCash(tsCfg.bonus, 'Top Speed Burst');
    showAedPopup(tsCfg.bonus, `SPEED DEMON · ${Math.round(physics.speedKmh)} KM/H`);
  }
}

// =========================================================================
// BLACK BOX NFS + MOUNTAIN ELEVATION CAMERA DIRECTOR (Zero-GC Vectors)
// =========================================================================
const camSmoothPos = new THREE.Vector3();
const camSmoothLook = new THREE.Vector3();
const _camDesiredPos = new THREE.Vector3();
const _camDesiredLook = new THREE.Vector3();
let camInitialized = false;
let camDriftSwing = 0;
let camDriftSwingVel = 0;
let camAccelPull = 0;
let camShake = 0;
let camShakePhase = 0;
let camRoll = 0;

function resetCameraDynamics() {
  camDriftSwing = 0;
  camDriftSwingVel = 0;
  camAccelPull = 0;
  camShake = 0;
  camRoll = 0;
}

function updateCamera(dt, simTime, input) {
  const px = renderPose.x;
  const py = renderPose.y;
  const pz = renderPose.z;
  const pyaw = renderPose.yaw;
  const fwdX = Math.sin(pyaw);
  const fwdZ = Math.cos(pyaw);
  const leftX = Math.cos(pyaw);
  const leftZ = -Math.sin(pyaw);

  // Decay collision shake smoothly
  if (camShake > 0) {
    camShake = Math.max(0, camShake - dt * 2.8);
    camShakePhase += dt * 56;
  }

  if (state.mode === 'title') {
    state.titleOrbitAngle += dt * 0.14;
    const rad = 7.4;
    const cx = px + Math.sin(state.titleOrbitAngle) * rad;
    const cz = pz + Math.cos(state.titleOrbitAngle) * rad;
    const safeY = Math.max(py + 2.05, getGroundHeight(cx, cz) + 1.2);
    camera.position.set(cx, safeY, cz);
    camera.lookAt(px, py + 1.05, pz);
    camInitialized = false;
    resetCameraDynamics();
    return;
  }

  if (state.mode === 'garage') {
    if (state.garageCamPreset === 'orbit' && !state.orbitDragging) {
      state.garageOrbitAngle += dt * 0.24;
      state.garageTargetAngle = state.garageOrbitAngle;
    } else if (!state.orbitDragging && state.garageCamPreset !== 'manual') {
      const diff = wrapAngle(state.garageTargetAngle - state.garageOrbitAngle);
      state.garageOrbitAngle += diff * Math.min(1, dt * 6.5);
    }

    const ang = pyaw + state.garageOrbitAngle;
    const rad = state.garageCamDist;
    const camX = px + Math.sin(ang) * rad;
    const camZ = pz + Math.cos(ang) * rad;
    const camY = Math.max(py + state.garageCamHeight, getGroundHeight(camX, camZ) + 0.75);
    camera.position.set(camX, camY, camZ);

    // Frame the Pathfinder heroically in the open viewport area beside the right-hand Garage drawer!
    const isDesktopDrawer = window.innerWidth > 860;
    const viewDirX = px - camX;
    const viewDirZ = pz - camZ;
    const viewLen = Math.hypot(viewDirX, viewDirZ) || 1;
    // Screen-right unit vector in world XZ: (-viewDirZ, viewDirX) / viewLen
    const screenRightX = -viewDirZ / viewLen;
    const screenRightZ = viewDirX / viewLen;
    const shiftRight = isDesktopDrawer ? 1.15 : 0.0;
    const shiftY = isDesktopDrawer ? 1.02 : 0.48;

    camera.lookAt(px + screenRightX * shiftRight, py + shiftY, pz + screenRightZ * shiftRight);
    camInitialized = false;
    resetCameraDynamics();
    return;
  }

  if (state.mode === 'photo') {
    const ang = pyaw + state.orbitYaw;
    const cx = px + Math.sin(ang) * state.photoDist;
    const cz = pz + Math.cos(ang) * state.photoDist;
    const cy = Math.max(py + state.photoHeight, getGroundHeight(cx, cz) + 0.45);
    camera.position.set(cx, cy, cz);
    camera.lookAt(px, py + 1.02, pz);
    return;
  }

  if (state.onFoot) {
    const ay = getGroundHeight(avatar.x, avatar.z);
    const ang = avatar.yaw + Math.PI + state.orbitYaw;
    const cx = avatar.x + Math.sin(ang) * 4.4;
    const cz = avatar.z + Math.cos(ang) * 4.4;
    const cy = Math.max(ay + 2.3 + state.orbitPitch * 2.0, getGroundHeight(cx, cz) + 1.0);
    _camDesiredPos.set(cx, cy, cz);
    _camDesiredLook.set(avatar.x, ay + 1.35, avatar.z);
    if (!camInitialized) {
      camSmoothPos.copy(_camDesiredPos);
      camSmoothLook.copy(_camDesiredLook);
      camInitialized = true;
    } else {
      camSmoothPos.lerp(_camDesiredPos, Math.min(1, dt * 8));
      camSmoothLook.lerp(_camDesiredLook, Math.min(1, dt * 10));
    }
    camera.position.copy(camSmoothPos);
    camera.lookAt(camSmoothLook);
    return;
  }

  // Driving Camera Modes
  if (!state.orbitDragging && Math.abs(physics.forwardSpeed) > 2.5) {
    state.orbitYaw *= Math.max(0, 1 - dt * 3.6);
  }

  const shakeEnv = camShake * camShake;
  const totalPitch = renderPose.pitch + renderPose.groundPitch;
  const n2oOn = Boolean(physics.nitrousActive || physics.nitroActive);

  if (input.rearView) {
    _camDesiredPos.set(px + fwdX * 1.4, py + 1.75, pz + fwdZ * 1.4);
    _camDesiredLook.set(px - fwdX * 22, py + 1.15 + totalPitch * 14, pz - fwdZ * 22);
    camera.position.copy(_camDesiredPos);
    camera.lookAt(_camDesiredLook);
    return;
  }

  if (state.cameraMode === 2) {
    // Hood / Bonnet Cam (rock-solid over the sculpted hood + elevation & N2O speed sense!)
    const hoodShakeX = Math.sin(camShakePhase * 1.3) * shakeEnv * 0.045;
    const hoodShakeY = Math.cos(camShakePhase * 1.7) * shakeEnv * 0.035;
    _camDesiredPos.set(
      px + fwdX * 0.96 + leftX * hoodShakeX,
      py + 1.48 + renderPose.heave - renderPose.groundPitch * 1.1 + hoodShakeY,
      pz + fwdZ * 0.96 + leftZ * hoodShakeX
    );
    _camDesiredLook.set(px + fwdX * 26, py + 1.24 - totalPitch * 18, pz + fwdZ * 26);
    const hoodFov = 58 + Math.min(7.5, (physics.speedKmh / 240) * 7.5) + (n2oOn ? 5.5 : 0);
    if (Math.abs(camera.fov - hoodFov) > 0.05) {
      camera.fov += (hoodFov - camera.fov) * Math.min(1, dt * 6);
      camera.updateProjectionMatrix();
    }
    camera.position.copy(_camDesiredPos);
    camera.lookAt(_camDesiredLook);
    camSmoothPos.copy(_camDesiredPos);
    camSmoothLook.copy(_camDesiredLook);
    return;
  }

  if (state.cameraMode === 3) {
    // Authentic 2007 R51 SE Cockpit View (unobstructed clear windshield + backlit pixel gauges!)
    const cockShakeX = Math.sin(camShakePhase * 1.3) * shakeEnv * 0.028;
    const cockShakeY = Math.cos(camShakePhase * 1.7) * shakeEnv * 0.022;
    const eyeX = px + leftX * (0.38 + cockShakeX) - fwdX * 0.14;
    const eyeY = py + 1.50 + renderPose.heave + cockShakeY;
    const eyeZ = pz + leftZ * (0.38 + cockShakeX) - fwdZ * 0.14;
    _camDesiredPos.set(eyeX, eyeY, eyeZ);
    _camDesiredLook.set(
      eyeX + fwdX * 24 + leftX * Math.sin(state.orbitYaw) * 10,
      py + 1.38 - totalPitch * 16,
      eyeZ + fwdZ * 24 + leftZ * Math.sin(state.orbitYaw) * 10
    );
    const cockFov = 68 + (n2oOn ? 4.0 : 0);
    if (Math.abs(camera.fov - cockFov) > 0.05) {
      camera.fov += (cockFov - camera.fov) * Math.min(1, dt * 6);
      camera.updateProjectionMatrix();
    }
    camera.position.copy(_camDesiredPos);
    camera.lookAt(_camDesiredLook);
    camSmoothPos.copy(_camDesiredPos);
    camSmoothLook.copy(_camDesiredLook);
    return;
  }

  // Close Chase (0) & Far Chase (1) — Black Box NFS Dynamic Chase Cam + Al Hajar Cliff Clearance!
  const speedRatio = Math.min(1.15, physics.speedKmh / 225);
  const driftSwingTarget = Math.max(
    -0.44,
    Math.min(
      0.44,
      (physics.driftAngle || 0) * 0.62 - physics.steerAngle * 0.08 * Math.min(1, physics.speedKmh / 90)
    )
  );
  camDriftSwingVel += ((driftSwingTarget - camDriftSwing) * 24 - camDriftSwingVel * 7.8) * dt;
  camDriftSwing += camDriftSwingVel * dt;

  // Dynamic acceleration pull-back, upshift kick & Nitrous N2O surge
  const rawAccelPull = Math.max(
    -0.55,
    Math.min(1.45, (physics.longAccel || 0) * 0.11 + (physics.shiftKick || 0) * 0.44 + (n2oOn ? 0.52 : 0))
  );
  camAccelPull += (rawAccelPull - camAccelPull) * Math.min(1, dt * 6.5);

  const baseDist = state.cameraMode === 0 ? 6.25 : 8.85;
  const dist = baseDist + speedRatio * 1.05 + camAccelPull * 0.65;
  const baseHeight = state.cameraMode === 0 ? 2.28 : 3.08;
  const slopeCamLift = renderPose.groundPitch * -2.6;
  const rawHeight =
    py +
    baseHeight +
    slopeCamLift -
    speedRatio * 0.16 +
    Math.max(0, state.orbitPitch - 0.2) * 3.0 +
    renderPose.heave * 0.45;

  const viewYaw = pyaw + Math.PI + state.orbitYaw + camDriftSwing;
  const driftLatShift = Math.sin(camDriftSwing) * (state.cameraMode === 0 ? 0.65 : 0.85);

  const camX = px + Math.sin(viewYaw) * dist + leftX * driftLatShift;
  const camZ = pz + Math.cos(viewYaw) * dist + leftZ * driftLatShift;
  const minSafeCamY = getGroundHeight(camX, camZ) + 1.35;

  _camDesiredPos.set(camX, Math.max(rawHeight, minSafeCamY), camZ);

  const lookYaw = pyaw + (physics.driftAngle || 0) * 0.36;
  _camDesiredLook.set(
    px + Math.sin(lookYaw) * 5.4,
    py + 1.22 - renderPose.groundPitch * 4.5,
    pz + Math.cos(lookYaw) * 5.4
  );

  // Visceral Black Box dynamic FOV boost + Nitrous N2O punch!
  const targetFov = Math.min(
    79,
    55 + Math.pow(Math.min(1.15, speedRatio), 1.15) * 15.5 + Math.max(0, camAccelPull) * 2.2 + (n2oOn ? 6.5 : 0)
  );
  if (Math.abs(camera.fov - targetFov) > 0.04) {
    camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 6.5);
    camera.updateProjectionMatrix();
  }

  if (!camInitialized) {
    camSmoothPos.copy(_camDesiredPos);
    camSmoothLook.copy(_camDesiredLook);
    camInitialized = true;
  } else {
    camSmoothPos.lerp(_camDesiredPos, Math.min(1, dt * 12.0));
    camSmoothLook.lerp(_camDesiredLook, Math.min(1, dt * 14.5));
  }

  // Collision impact shake + high-speed highway buzz + N2O rumble
  const highSpeedBuzz = Math.max(0, (physics.speedKmh - 160) / 70) * 0.018 + (n2oOn ? 0.024 : 0);
  const buzzX = highSpeedBuzz > 0 ? Math.sin(simTime * 48) * highSpeedBuzz : 0;
  const buzzY = highSpeedBuzz > 0 ? Math.cos(simTime * 61) * highSpeedBuzz * 0.75 : 0;
  const shakeX = Math.sin(camShakePhase * 1.25) * shakeEnv * 0.32 + buzzX;
  const shakeY = Math.cos(camShakePhase * 1.65) * shakeEnv * 0.24 + buzzY;

  const finalY = Math.max(getGroundHeight(camSmoothPos.x, camSmoothPos.z) + 0.9, camSmoothPos.y + shakeY);
  camera.position.set(camSmoothPos.x + leftX * shakeX, finalY, camSmoothPos.z + leftZ * shakeX);
  camera.lookAt(camSmoothLook);

  // Subtle roll into high-speed corners & drifts
  const targetRoll = Math.max(-0.045, Math.min(0.045, -physics.yawRate * physics.speedKmh * 0.00024));
  camRoll += (targetRoll - camRoll) * Math.min(1, dt * 4.5);
  camera.rotateZ(camRoll);
}

// =========================================================================
// MAIN ANIMATION LOOP (Fixed 60Hz Physics + Smooth Visual Interpolation)
// =========================================================================
const clock = new THREE.Clock();
let simTime = 0;

function tick() {
  requestAnimationFrame(tick);
  const frameDt = Math.min(clock.getDelta(), MAX_FRAME_DT);
  const paused = state.mode === 'paused' || state.mode === 'photo' || isAnyModalOpen();

  if (!paused) {
    simTime += frameDt;
  }

  const isDrivingActive = state.mode === 'drive' && !isAnyModalOpen();
  const input = isDrivingActive ? readDrivingInput(activeInput) : idleInput;

  let frameMaxImpact = 0;
  let frameShiftEvent = null;

  // 1. Update Physics (Fixed 1/60s Timestep Accumulator) or On-Foot Avatar
  if (isDrivingActive) {
    if (state.onFoot) {
      const speed = keys['Space'] ? 6.8 : 3.1;
      let moveFwd = 0;
      let moveTurn = 0;
      if (keys['KeyW'] || keys['ArrowUp']) moveFwd += 1;
      if (keys['KeyS'] || keys['ArrowDown']) moveFwd -= 1;
      if (keys['KeyA'] || keys['ArrowLeft']) moveTurn += 1;
      if (keys['KeyD'] || keys['ArrowRight']) moveTurn -= 1;

      avatar.yaw += moveTurn * frameDt * 2.8;
      avatar.x += Math.sin(avatar.yaw) * moveFwd * speed * frameDt;
      avatar.z += Math.cos(avatar.yaw) * moveFwd * speed * frameDt;
      avatar.group.position.set(avatar.x, getGroundHeight(avatar.x, avatar.z), avatar.z);
      avatar.group.rotation.y = avatar.yaw;

      if (Math.abs(moveFwd) > 0.05) {
        avatar.walkPhase += frameDt * speed * 3.4;
        avatar.legL.rotation.x = Math.sin(avatar.walkPhase) * 0.65;
        avatar.legR.rotation.x = -Math.sin(avatar.walkPhase) * 0.65;
      } else {
        avatar.legL.rotation.x *= 0.85;
        avatar.legR.rotation.x *= 0.85;
      }

      const distToCar = Math.hypot(avatar.x - physics.x, avatar.z - physics.z);
      enterCarPrompt.classList.toggle('hidden', distToCar > 4.2);
      sound.setHorn(false);
      snapRenderPoseToPhysics();
    } else {
      enterCarPrompt.classList.add('hidden');
      const trafficList = traffic.enabled ? traffic.vehicles : null;
      const rivalList = timeTrials.rivals && timeTrials.rivals.length > 0 ? timeTrials.rivals : null;

      physicsAccumulator = Math.min(physicsAccumulator + frameDt, FIXED_DT * MAX_SUBSTEPS);
      while (physicsAccumulator >= FIXED_DT) {
        copyPose(prevPose, currPose);
        input.launchHold = timeTrials.isLaunchHold();
        physics.step(FIXED_DT, input, city.colliders, trafficList, rivalList);
        if (physics.lastImpactStrength > frameMaxImpact) {
          frameMaxImpact = physics.lastImpactStrength;
        }
        if (physics.shiftEvent) {
          frameShiftEvent = physics.shiftEvent;
        }
        copyPose(currPose, physics);
        physicsAccumulator -= FIXED_DT;
      }
      interpolateRenderPose(physicsAccumulator / FIXED_DT);

      if (frameMaxImpact > 1.8) {
        camShake = Math.min(1.0, Math.max(camShake, frameMaxImpact / 15));
        sound.playImpact(frameMaxImpact);
        // Notify AI rival FSM if player bumped them heavily
        if (rivalList && frameMaxImpact > 2.2) {
          for (let i = 0; i < rivalList.length; i++) {
            const rv = rivalList[i];
            const dSq = (physics.x - rv.x) * (physics.x - rv.x) + (physics.z - rv.z) * (physics.z - rv.z);
            if (dSq < 10.5) {
              timeTrials.notifyRivalImpact(rv, frameMaxImpact);
            }
          }
        }
      }
      sound.setHorn(input.horn);
      updateLiveEarnings(frameDt, simTime, frameMaxImpact);
    }
  } else {
    if (state.mode === 'title' || state.mode === 'garage') {
      physics.rpm = 760;
      sound.setHorn(false);
    }
    snapRenderPoseToPhysics();
  }

  // 2. Sync Interpolated 3D Nissan Pathfinder R51 Mesh, Elevation, Slope & Visuals
  pathfinder.root.position.set(renderPose.x, renderPose.y, renderPose.z);
  pathfinder.root.rotation.y = renderPose.yaw;

  const blinkOn = Math.floor(simTime * 2.4) % 2 === 0;
  const n2oActive = Boolean(physics.nitrousActive || physics.nitroActive);
  pathfinder.updateVisuals({
    dt: paused ? 0 : frameDt,
    speedMs: physics.forwardSpeed,
    speedKmh: physics.speedKmh,
    rpm: physics.rpm,
    steerAngle: physics.visualSteer ?? physics.steerAngle,
    braking: physics.isBraking,
    reversing: physics.isReversing,
    pitch: renderPose.pitch + renderPose.groundPitch,
    roll: renderPose.roll + renderPose.groundRoll,
    heave: renderPose.heave,
    isNight: lighting.currentPreset === 'night',
    isSunset: lighting.currentPreset === 'sunset',
    indicatorLeft: state.indicatorLeft || state.hazards,
    indicatorRight: state.indicatorRight || state.hazards,
    blinkOn,
    nitroActive: n2oActive,
    nitrousActive: n2oActive,
    time: simTime
  });

  // 3. Update UAE City Signals, Speed Radars, Traffic, Particles, Lighting & Active Races
  if (!paused) {
    const focus = state.onFoot ? { x: avatar.x, z: avatar.z } : { x: renderPose.x, z: renderPose.z };
    city.update(simTime, frameDt, focus, physics.speedKmh, (kmh) => {
      sound.playRadarBeep();
      radarFlashOverlay.style.opacity = '0.52';
      setTimeout(() => {
        radarFlashOverlay.style.opacity = '0';
      }, 90);
      showToast(`Speed Radar Flashed · ${kmh} km/h on Sheikh Zayed Road`, 2.6);
    });
    traffic.update(frameDt, simTime, renderPose.x, renderPose.z);
    particles.update(frameDt, physics);
    lighting.update(frameDt, pathfinder.root.position, city.lampWorldPositions);

    // Active Race & Mountain Touge Progress, Fair AI Rivals, Countdown & AED Payouts
    if (timeTrials.activeCourse && !timeTrials.finished && state.mode === 'drive') {
      timeTrials.update(
        frameDt,
        simTime,
        physics.x,
        physics.z,
        (idx, total) => {
          sound.playCheckpoint(false);
          ttCourseLine.textContent = `${timeTrials.activeCourse.name.toUpperCase()} · ${idx + 1} / ${total}`;
        },
        (res) => {
          sound.playCheckpoint(true);
          const placeStr = ordinal(res.position);
          ttCourseLine.textContent = `${res.course.name.toUpperCase()} · FINISHED ${placeStr}!`;
          raceCornerHint.classList.add('hidden');

          const aedEarned = res.aedReward || 0;
          if (aedEarned > 0) {
            upgradeSys.addCash(aedEarned, `${res.course.name} (${placeStr})`);
            showAedPopup(
              aedEarned,
              res.isNewBest ? `${placeStr} + NEW RECORD` : `${placeStr} PLACE`
            );
          }

          showToast(
            `${placeStr} / ${res.totalRacers} · ${res.course.name}: ${formatTime(res.time)}${
              res.isNewBest ? ' (New Best!)' : ''
            }${aedEarned > 0 ? ` · +${formatAED(aedEarned)}` : ''}`,
            5.5
          );
          const finishedCourse = res.course;
          setTimeout(() => {
            if (timeTrials.finished && timeTrials.activeCourse === finishedCourse) {
              ttHud.classList.add('hidden');
            }
          }, 9000);
        },
        (stage) => {
          sound.playCountdownBeep(stage === 0);
        }
      );
      ttTimer.textContent = formatTime(timeTrials.elapsed);

      const rState = timeTrials.getRaceHudState();
      if (rState) {
        if (racePosBadge) {
          racePosBadge.textContent = rState.isTimeTrial
            ? 'TIME TRIAL'
            : `${ordinal(rState.position)} / ${rState.totalRacers}`;
        }
        if (raceGapPill) raceGapPill.textContent = rState.gapText;
        if (raceCornerHint) {
          raceCornerHint.textContent = rState.cornerHint;
          raceCornerHint.classList.toggle('hidden', !rState.cornerHint);
        }
        if (raceCountdownEl) {
          raceCountdownEl.textContent = rState.countdownText;
          raceCountdownEl.classList.toggle('hidden', !rState.countdownText);
          raceCountdownEl.classList.toggle('go', rState.countdownText === 'GO!');
        }
      }
    } else if (raceCountdownEl) {
      raceCountdownEl.classList.add('hidden');
    }
  }

  // 4. Update 400–590 HP V6 + Supercharger + N2O Web Audio Engine
  sound.update({
    rpm: physics.rpm,
    throttle: physics.throttle,
    speedKmh: physics.speedKmh,
    lateralSlip: physics.lateralSlip,
    wheelSpin: physics.wheelSpin,
    driftIntensity: physics.driftIntensity,
    wallScrapeIntensity: physics.wallScrapeIntensity,
    gear: physics.gear,
    shiftEvent: frameShiftEvent,
    nitroActive: n2oActive,
    nitrousActive: n2oActive,
    hasSupercharger: physics.hasSupercharger,
    driving: isDrivingActive && !state.onFoot
  });

  // 5. Update Camera
  updateCamera(frameDt, simTime, input);

  // 6. Update HUD Readouts, Nitrous N2O Bar, TCS Lamp, Indicators & Minimap
  if (state.mode === 'drive' && state.hudVisible) {
    hudSpeed.textContent = String(Math.round(physics.speedKmh));
    hudGear.textContent = physics.gear === -1 ? 'R' : `D${physics.gear}`;
    hudOdo.textContent = `${(physics.odometerMeters / 1000).toFixed(1)} KM`;

    if (physics.tcsEnabled) {
      const slipFlash = physics.tcsIntervening && Math.floor(simTime * 8) % 2 === 0;
      hudTcsBtn.classList.toggle('tcs-slip', slipFlash);
      hudTcsBtn.textContent = slipFlash ? '⚠ TCS' : 'TCS ON';
    }

    hudIndLeft.classList.toggle('lit', (state.indicatorLeft || state.hazards) && blinkOn);
    hudIndRight.classList.toggle('lit', (state.indicatorRight || state.hazards) && blinkOn);

    const litCount = Math.round(((physics.rpm - 600) / (6650 - 600)) * rpmSegments.length);
    for (let i = 0; i < rpmSegments.length; i++) {
      rpmSegments[i].classList.toggle('on', i < litCount);
    }

    if (hudNitroFill && physics.hasNitrous) {
      const nosPct = Math.max(0, Math.min(100, Math.round((physics.nitrous ?? physics.nitro ?? 0) * 100)));
      hudNitroFill.style.width = `${nosPct}%`;
      hudNitroFill.classList.toggle('active', n2oActive);
    }
    if (hudDriftPill) {
      hudDriftPill.classList.toggle('hidden', (physics.driftIntensity || physics.drift || 0) < 0.25);
    }

    const px = state.onFoot ? avatar.x : renderPose.x;
    const pz = state.onFoot ? avatar.z : renderPose.z;
    const pyaw = state.onFoot ? avatar.yaw : renderPose.yaw;
    const street = getStreetInfo(px, pz);
    hudStreet.textContent = street.name;

    const activeTarget = timeTrials.getCurrentTarget() || state.gpsDestination;
    if (activeTarget) {
      const d = Math.hypot(activeTarget.x - px, activeTarget.z - pz);
      const dStr = d >= 1000 ? `${(d / 1000).toFixed(2)} km` : `${Math.round(d)} m`;
      const label = activeTarget.label || activeTarget.name;
      hudGpsSub.textContent = `${dStr} · ${label}`;
      if (!timeTrials.activeCourse && state.gpsDestination && d < 24) {
        showToast(`Arrived at ${state.gpsDestination.name}`, 2.8);
        state.gpsDestination = null;
      }
    } else {
      const elevTag = street.elevation >= 6 ? ` · ${Math.round(street.elevation)}m` : '';
      hudGpsSub.innerHTML = `Limit ${street.speedLimit} km/h${elevTag} · <span dir="rtl" lang="ar" style="font-family:'Cairo','Noto Sans Arabic',sans-serif">${street.arabic}</span>`;
    }

    mapController.renderMiniMap({
      playerX: px,
      playerZ: pz,
      playerYaw: pyaw,
      targetPos: activeTarget,
      compassEl: minimapNorth,
      rivals: timeTrials.rivals
    });
  }

  // 7. Update Full Interactive Dubai & Al Hajar Map when open
  if (!mapModal.classList.contains('hidden')) {
    const activeTarget = timeTrials.getCurrentTarget() || state.gpsDestination;
    mapController.renderFullMap({
      playerX: renderPose.x,
      playerZ: renderPose.z,
      playerYaw: renderPose.yaw,
      targetPos: activeTarget,
      selectedLandmarkId: state.selectedMapLandmarkId,
      rivals: timeTrials.rivals
    });
  }

  // 8. Fade out active toast
  if (toastTimer > 0) {
    toastTimer -= frameDt;
    if (toastTimer <= 0) {
      toastBanner.style.opacity = '0';
      setTimeout(() => {
        if (toastTimer <= 0) toastBanner.classList.add('hidden');
      }, 250);
    }
  }

  // 9. Render through PS1 Retro Pipeline (with N2O radial blur & chroma pulse!)
  postFX.render(
    state.mode === 'drive' && !state.onFoot ? physics.speedKmh : 0,
    state.mode === 'drive' && !state.onFoot && n2oActive
  );
}

// Responsive viewport resize
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  postFX.resize(window.innerWidth, window.innerHeight);
});

// Restore saved preferences (ToD, PS1 quality, audio, traffic, HUD, difficulty)
{
  const saved = loadSettings();
  if (saved.tod === 'day' || saved.tod === 'sunset' || saved.tod === 'night') {
    applyTimeOfDay(saved.tod, false);
  }
  if (saved.graphics === 'low' || saved.graphics === 'medium' || saved.graphics === 'high') {
    applyGraphicsQuality(saved.graphics, false);
  }
  if (saved.difficulty === 'easy' || saved.difficulty === 'medium' || saved.difficulty === 'hard') {
    applyRaceDifficulty(saved.difficulty, false);
  } else {
    applyRaceDifficulty('medium', false);
  }
  if (typeof saved.volume === 'number' && Number.isFinite(saved.volume)) {
    const vol = Math.max(0, Math.min(1, saved.volume));
    document.getElementById('setting-volume').value = String(Math.round(vol * 100));
    sound.setVolume(vol);
  }
  if (saved.muted === true) sound.setMuted(true);
  syncMuteButton();
  if (saved.traffic === false) {
    traffic.setEnabled(false);
    document.getElementById('setting-traffic').checked = false;
  }
  if (saved.hud === false) {
    state.hudVisible = false;
    document.getElementById('setting-hud').checked = false;
  }
}

// Finish loading cleanly and enter Title Showcase
setProgress(100, 'Ready — Welcome to Dubai & Al Hajar');
setTimeout(() => {
  loadingScreen.classList.add('fade-out');
  setMode('title');
  setTimeout(() => loadingScreen.classList.add('hidden'), 560);
}, 380);

tick();
