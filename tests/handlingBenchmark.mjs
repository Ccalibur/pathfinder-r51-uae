#!/usr/bin/env node
/**
 * Pathfinder R51 UAE — Racing Game Handling Cross-Reference Benchmark Suite
 *
 * Rigorously benchmarks vehicle dynamics against acclaimed racing game standards:
 *  - NFS Most Wanted (2005)   : Instant turn-in, 1.3–1.65G planted grip, barrier glide, 180+ km/h highway poise
 *  - NFS Underground 2 (2004) : Smooth RWD 25–42° drift hold (>=65% speed retention), real upgrade progression
 *  - Midnight Club 3 (2005)   : Heavy-SUV urban 90° intersection agility at 80–115 km/h, zero wall-sticking
 *  - Forza Horizon 4/5        : Progressive front/rear slip-angle grip, weight transfer, RWD vs AWD vs 4LO clarity
 *  - Burnout Paradise (2008)  : High-speed slalom flow, zero fishtail wobble, smooth wall-scrape gliding
 *  - Gran Turismo 2 (1999)    : Believable 2150 kg 400 hp SUV numbers (0-100, 0-200, 100-0, 4LO gearing, slope gravity)
 *
 * Usage:
 *   node tests/handlingBenchmark.mjs                      (tests pathfinder-uae/src/physics/vehiclePhysics.js)
 *   node tests/handlingBenchmark.mjs --target=projects-import  (audits projects-import reference physics)
 *   node tests/handlingBenchmark.mjs --json               (prints machine-readable summary)
 */

import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { existsSync } from 'node:fs';
import module from 'node:module';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');

const args = process.argv.slice(2);
const targetArg = args.find((a) => a.startsWith('--target='))?.split('=')[1] || 'current';
const jsonOutput = args.includes('--json');

// Allow importing modules from ../projects-import that import 'three' by resolving to pathfinder-uae's node_modules
if (targetArg === 'projects-import' && typeof module.registerHooks === 'function') {
  const threeEntry = pathToFileURL(path.resolve(PROJECT_ROOT, 'node_modules/three/build/three.module.js')).href;
  module.registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier === 'three') {
        return { url: threeEntry, shortCircuit: true };
      }
      return nextResolve(specifier, context);
    }
  });
}

const targetBase =
  targetArg === 'projects-import'
    ? path.resolve(PROJECT_ROOT, '../projects-import')
    : PROJECT_ROOT;

const physicsPath = path.join(targetBase, 'src/physics/vehiclePhysics.js');
const mountainPath = path.join(targetBase, 'src/world/mountainRegion.js');
const upgradesPath = path.join(targetBase, 'src/gameplay/upgrades.js');

const { PathfinderPhysics } = await import(pathToFileURL(physicsPath).href);
const mountainMod = existsSync(mountainPath) ? await import(pathToFileURL(mountainPath).href) : null;
const upgradesMod = existsSync(upgradesPath) ? await import(pathToFileURL(upgradesPath).href) : null;

// =============================================================================
// UTILITIES & GROUND-TRUTH TELEMETRY
// =============================================================================

const RAD2DEG = 180 / Math.PI;
const DEG2RAD = Math.PI / 180;

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function createCar(spawn = { x: 0, z: 0, yaw: 0 }) {
  return new PathfinderPhysics(spawn);
}

/**
 * Builds Stage 3 (Pro/Race) upgrade mods using real upgrades.js if available,
 * or canonical fallback schema matching @upgrades-sys's getPhysicsModifiers() contract.
 */
function getStage3Mods() {
  if (upgradesMod) {
    const maxLevels = {
      engine: 3,
      tires: 3,
      suspension: 3,
      brakes: 3,
      transmission: 3,
      nitrous: 3
    };
    if (typeof upgradesMod.getPhysicsModifiers === 'function') {
      return upgradesMod.getPhysicsModifiers({ upgrades: maxLevels });
    }
    if (typeof upgradesMod.computePhysicsMods === 'function') {
      return upgradesMod.computePhysicsMods(maxLevels);
    }
  }
  return {
    powerMult: 1.475,
    torqueMult: 1.48,
    gripMult: 1.36,
    driftControlMult: 1.41,
    brakeMult: 1.56,
    rollStiffMult: 1.72,
    steerRespMult: 1.25,
    shiftSpeedMult: 2.05,
    topSpeedBonusMs: 19.5,
    rideHeightOffsetM: -0.038,
    nitrousPowerMult: 1.52,
    nitrousCapacitySec: 11.0,
    nitrousRechargeRate: 0.16,
    nitrousTopSpeedBonusMs: 12.5,
    performanceIndex: 876,
    estimatedHp: 590,
    engineStage: 3,
    tiresStage: 3,
    suspensionStage: 3,
    brakesStage: 3,
    transmissionStage: 3,
    nitrousStage: 3,
    hasSupercharger: true,
    hasNitrous: true
  };
}

function getStockMods() {
  if (upgradesMod && typeof upgradesMod.getPhysicsModifiers === 'function') {
    return upgradesMod.getPhysicsModifiers({
      upgrades: { engine: 0, tires: 0, suspension: 0, brakes: 0, transmission: 0, nitrous: 0 }
    });
  }
  return null;
}

function readNitroLevel(car) {
  if (typeof car.nitrous === 'number') return car.nitrous;
  if (typeof car.nitrousTank === 'number') return car.nitrousTank;
  if (typeof car.nitro === 'number') return car.nitro;
  return null;
}

/**
 * Sets car to an initial steady-state forward speed (m/s) along its current yaw.
 */
function primeCarAtSpeed(car, speedKmh, dt = 1 / 60) {
  const targetMs = speedKmh / 3.6;
  const fwdX = Math.sin(car.yaw);
  const fwdZ = Math.cos(car.yaw);
  car.vx = fwdX * targetMs;
  car.vz = fwdZ * targetMs;
  car.forwardSpeed = targetMs;
  car.lateralSpeed = 0;
  car.speedKmh = speedKmh;
  car.yawRate = 0;
  // Set plausible gear for speed
  if (car.driveMode === '4LO') {
    car.gear = speedKmh > 55 ? 5 : speedKmh > 38 ? 4 : speedKmh > 25 ? 3 : speedKmh > 14 ? 2 : 1;
  } else {
    car.gear = speedKmh > 170 ? 5 : speedKmh > 125 ? 4 : speedKmh > 85 ? 3 : speedKmh > 48 ? 2 : 1;
  }
  // Warm up 2 frames straight so internal filters settle cleanly
  for (let i = 0; i < 2; i++) {
    car.step(dt, { throttle: 0.35, brake: 0, steer: 0, handbrake: false, nitrous: false, nitro: false }, [], []);
    const s = Math.hypot(car.vx, car.vz) || 1;
    car.vx = (car.vx / s) * targetMs;
    car.vz = (car.vz / s) * targetMs;
    car.forwardSpeed = targetMs;
    car.speedKmh = speedKmh;
  }
}

/**
 * Runs a deterministic simulation loop and returns ground-truth telemetry samples.
 * Ground-truth slip angle & centripetal Lat G are derived directly from world (vx, vz, yaw)
 * so telemetry cannot be spoofed by internal HUD fields.
 */
function simulate(car, durationSec, dt, inputFn, colliders = [], traffic = []) {
  const steps = Math.round(durationSec / dt);
  const samples = [];
  let prevVelAngle = Math.hypot(car.vx, car.vz) > 0.5 ? Math.atan2(car.vx, car.vz) : car.yaw;
  let totalYawSwept = 0;
  let prevYaw = car.yaw;

  for (let i = 0; i < steps; i++) {
    const t = i * dt;
    const rawIn = inputFn(t, car, i) || {};
    const input = {
      throttle: rawIn.throttle ?? 0,
      brake: rawIn.brake ?? 0,
      steer: rawIn.steer ?? 0,
      handbrake: !!rawIn.handbrake,
      nitrous: !!(rawIn.nitrous || rawIn.nitro),
      nitro: !!(rawIn.nitro || rawIn.nitrous),
      launchHold: !!rawIn.launchHold
    };

    const prevSpd = Math.hypot(car.vx, car.vz);
    car.step(dt, input, colliders, traffic);

    const vWorld = Math.hypot(car.vx, car.vz);
    const fwdX = Math.sin(car.yaw);
    const fwdZ = Math.cos(car.yaw);
    const leftX = Math.cos(car.yaw);
    const leftZ = -Math.sin(car.yaw);

    const vFwdTrue = car.vx * fwdX + car.vz * fwdZ;
    const vLatTrue = car.vx * leftX + car.vz * leftZ;

    // Ground-truth signed chassis slip angle (rad): in a left turn (+yawRate), tail swings right (-left), so vLatTrue < 0
    const slipRadSigned = vWorld > 2.0 ? Math.atan2(vLatTrue, Math.max(0.5, Math.abs(vFwdTrue))) : 0;
    const slipDeg = Math.abs(slipRadSigned) * RAD2DEG;

    // Ground-truth world-space centripetal acceleration G (catches telekinetic/rail turning!)
    const velAngle = vWorld > 1.0 ? Math.atan2(car.vx, car.vz) : car.yaw;
    const dVelAngle = prevSpd > 1.5 && vWorld > 1.5 ? wrapAngle(velAngle - prevVelAngle) : 0;
    const latGTrue = vWorld > 2.0 ? (vWorld * Math.abs(dVelAngle / dt)) / 9.81 : 0;
    const latGYaw = Math.abs(vFwdTrue * car.yawRate) / 9.81;
    const longAccelTrue = (vWorld - prevSpd) / dt;

    totalYawSwept += Math.abs(wrapAngle(car.yaw - prevYaw));
    prevVelAngle = velAngle;
    prevYaw = car.yaw;

    samples.push({
      t: (i + 1) * dt,
      x: car.x,
      y: typeof car.y === 'number' ? car.y : 0,
      z: car.z,
      yaw: car.yaw,
      yawDeg: car.yaw * RAD2DEG,
      yawRate: car.yawRate,
      vWorld,
      speedKmh: vWorld * 3.6,
      vFwdTrue,
      vLatTrue,
      slipRadSigned,
      slipDeg,
      latGTrue,
      latGYaw,
      longAccelTrue,
      gear: car.gear,
      rpm: car.rpm,
      wheelSpin: car.wheelSpin || 0,
      tcsIntervening: !!car.tcsIntervening,
      groundPitch: typeof car.groundPitch === 'number' ? car.groundPitch : 0,
      wallScrapeIntensity: car.wallScrapeIntensity || 0,
      nitro: readNitroLevel(car)
    });
  }

  return { samples, totalYawSwept };
}

// Result tracking
const checks = [];
const metrics = {};

function record(suite, name, pass, actualStr, targetStr, detail = '') {
  checks.push({ suite, name, pass: !!pass, actualStr, targetStr, detail });
}

// =============================================================================
// SUITE 1: LONGITUDINAL ACCELERATION, TOP SPEED & UPGRADES
// =============================================================================
function runSuite1() {
  const suite = '1. Acceleration & Upgrades';
  const dt = 1 / 60;

  function accelTest(mode, tcs, upgraded = false) {
    const car = createCar({ x: 0, z: -400, yaw: 0 });
    car.setDriveMode(mode);
    car.setTcsEnabled(tcs);
    if (upgraded && typeof car.applyUpgrades === 'function') {
      car.applyUpgrades(getStage3Mods());
    } else if (!upgraded && typeof car.applyUpgrades === 'function') {
      const stock = getStockMods();
      if (stock) car.applyUpgrades(stock);
    }

    let t40 = null;
    let t100 = null;
    let t200 = null;
    let maxKmh = 0;
    let maxGear = 1;
    let maxWheelSpin = 0;
    let tcsTriggered = false;

    const { samples } = simulate(car, 35.0, dt, () => ({ throttle: 1, brake: 0, steer: 0 }));
    for (const s of samples) {
      if (t40 === null && s.speedKmh >= 40) t40 = s.t;
      if (t100 === null && s.speedKmh >= 100) t100 = s.t;
      if (t200 === null && s.speedKmh >= 200) t200 = s.t;
      if (s.speedKmh > maxKmh) maxKmh = s.speedKmh;
      if (s.gear > maxGear) maxGear = s.gear;
      if (s.wheelSpin > maxWheelSpin) maxWheelSpin = s.wheelSpin;
      if (s.tcsIntervening) tcsTriggered = true;
    }
    return { t40, t100, t200, maxKmh, maxGear, maxWheelSpin, tcsTriggered };
  }

  const stock4H = accelTest('4H', true, false);
  const stock2WD = accelTest('2WD', true, false);
  const stock2WDOff = accelTest('2WD', false, false);
  const stock4LO = accelTest('4LO', true, false);

  metrics.accel = { stock4H, stock2WD, stock2WDOff, stock4LO };

  record(
    suite,
    'Stock 4H+TCS 0-100 km/h',
    stock4H.t100 !== null && stock4H.t100 >= 4.4 && stock4H.t100 <= 6.5,
    stock4H.t100 ? `${stock4H.t100.toFixed(2)}s` : 'DNF',
    '4.40s – 6.50s',
    '2150 kg 400 HP AWD SUV benchmark (GT2 / FH / MW05)'
  );
  record(
    suite,
    'Stock 4H+TCS 0-200 km/h',
    stock4H.t200 !== null && stock4H.t200 >= 15.0 && stock4H.t200 <= 25.0,
    stock4H.t200 ? `${stock4H.t200.toFixed(2)}s` : 'DNF',
    '15.0s – 25.0s',
    '400 HP V6 top-end pull'
  );
  record(
    suite,
    'Stock 4H Top Speed',
    stock4H.maxKmh >= 218 && stock4H.maxKmh <= 248,
    `${stock4H.maxKmh.toFixed(1)} km/h`,
    '218 – 248 km/h',
    'Realistic tuned 400 HP R51 top speed'
  );
  record(
    suite,
    'Stock 2WD+TCS 0-100 km/h (slower launch than 4H)',
    stock2WD.t100 !== null &&
      stock2WD.t100 >= 4.9 &&
      stock2WD.t100 <= 7.8 &&
      stock4H.t100 !== null &&
      stock2WD.t100 - stock4H.t100 >= 0.2,
    stock2WD.t100 ? `${stock2WD.t100.toFixed(2)}s (Δ+${(stock2WD.t100 - (stock4H.t100 || 0)).toFixed(2)}s)` : 'DNF',
    '4.9s – 7.8s & >= +0.20s slower than 4H',
    'Authentic RWD vs AWD launch traction separation'
  );
  record(
    suite,
    'Stock 4LO Low-Range Crawl & Speed Cap',
    stock4LO.t100 === null &&
      stock4LO.maxKmh >= 68 &&
      stock4LO.maxKmh <= 78 &&
      stock4LO.t40 !== null &&
      stock4LO.t40 <= 2.3 &&
      stock4LO.maxGear >= 4,
    `cap=${stock4LO.maxKmh.toFixed(1)} km/h, 0-40=${stock4LO.t40?.toFixed(2) ?? 'DNF'}s, gear=${stock4LO.maxGear}`,
    'cap 68–78 km/h, 0-40 <=2.3s, gear >=4',
    '2.62:1 R51 transfer case reduction'
  );

  // Upgraded Stage 3 checks
  const hasUpgrades = typeof createCar().applyUpgrades === 'function';
  if (!hasUpgrades) {
    record(suite, 'Upgraded Stage 3 (590 HP) Acceleration', false, 'NOT IMPLEMENTED (no applyUpgrades)', '0-100 <=4.5s, 0-200 <=15.5s', 'Requires applyUpgrades(mods) integration');
    record(suite, 'Nitrous N2O Boost & Tank Dynamics', false, 'NOT IMPLEMENTED (no applyUpgrades/nitrous)', '+2.2 m/s² boost, +18 km/h top speed', 'Requires N2O boost support');
  } else {
    const upg4H = accelTest('4H', true, true);
    metrics.accel.upg4H = upg4H;
    const d100 = (stock4H.t100 ?? 99) - (upg4H.t100 ?? 99);
    const d200 = (stock4H.t200 ?? 99) - (upg4H.t200 ?? 99);
    record(
      suite,
      'Upgraded Stage 3 (590 HP) 0-100 & 0-200',
      upg4H.t100 !== null && upg4H.t100 <= 4.5 && d100 >= 0.7 && upg4H.t200 !== null && upg4H.t200 <= 15.5 && d200 >= 3.0,
      `0-100=${upg4H.t100?.toFixed(2)}s (-${d100.toFixed(2)}s), 0-200=${upg4H.t200?.toFixed(2)}s (-${d200.toFixed(2)}s)`,
      '0-100 <=4.5s (-0.7s+), 0-200 <=15.5s (-3.0s+)',
      'NFS UG2 / MW05 Stage 3 twin-screw supercharger feel'
    );

    // Nitrous N2O Boost test at 120 km/h
    const carNoN2O = createCar({ x: 0, z: -400, yaw: 0 });
    carNoN2O.setDriveMode('4H');
    carNoN2O.applyUpgrades(getStage3Mods());
    primeCarAtSpeed(carNoN2O, 120, dt);
    const simBase = simulate(carNoN2O, 3.0, dt, () => ({ throttle: 1, nitrous: false }));

    const carN2O = createCar({ x: 0, z: -400, yaw: 0 });
    carN2O.setDriveMode('4H');
    carN2O.applyUpgrades(getStage3Mods());
    primeCarAtSpeed(carN2O, 120, dt);
    const tankStart = readNitroLevel(carN2O);
    const simBoost = simulate(carN2O, 3.0, dt, (t) => ({ throttle: 1, nitrous: t < 2.0 }));
    const tankAfterBoost = simBoost.samples[Math.floor(1.9 / dt)]?.nitro;
    const tankAfterRecharge = simBoost.samples[simBoost.samples.length - 1]?.nitro;

    // Average accel during first 1.5s of boost
    const idx15 = Math.floor(1.5 / dt);
    const aBase = (simBase.samples[idx15].vWorld - 120 / 3.6) / 1.5;
    const aBoost = (simBoost.samples[idx15].vWorld - 120 / 3.6) / 1.5;
    const boostDeltaAccel = aBoost - aBase;

    // N2O top speed burst from 220 km/h
    const carTop = createCar({ x: 0, z: -400, yaw: 0 });
    carTop.setDriveMode('4H');
    carTop.applyUpgrades(getStage3Mods());
    primeCarAtSpeed(carTop, 220, dt);
    const simTopN2O = simulate(carTop, 6.0, dt, () => ({ throttle: 1, nitrous: true }));
    const n2oPeakKmh = Math.max(...simTopN2O.samples.map((s) => s.speedKmh));
    const topBonus = n2oPeakKmh - stock4H.maxKmh;

    const tankWorks =
      tankStart !== null &&
      tankAfterBoost !== null &&
      tankAfterRecharge !== null &&
      tankAfterBoost < tankStart - 0.15 &&
      tankAfterRecharge > tankAfterBoost + 0.01;

    metrics.nitrous = { boostDeltaAccel, n2oPeakKmh, topBonus, tankStart, tankAfterBoost, tankAfterRecharge };
    record(
      suite,
      'Nitrous N2O Boost & Tank Dynamics',
      boostDeltaAccel >= 2.2 && topBonus >= 18 && tankWorks,
      `Δa=+${boostDeltaAccel.toFixed(2)} m/s², peak=${n2oPeakKmh.toFixed(1)} km/h (+${topBonus.toFixed(1)}), tank ${tankStart?.toFixed(2)}->${tankAfterBoost?.toFixed(2)}->${tankAfterRecharge?.toFixed(2)}`,
      'Δa >=+2.2 m/s², peak >=+18 km/h over stock, drains & recharges',
      'Burnout / NFS N2O kick'
    );
  }
}

// =============================================================================
// SUITE 2: BRAKING 100-0 KM/H & STRAIGHT-LINE STABILITY
// =============================================================================
function runSuite2() {
  const suite = '2. Braking 100-0 km/h';
  const dt = 1 / 60;

  function brakeTest(upgraded = false) {
    const car = createCar({ x: 0, z: 0, yaw: 0 });
    car.setDriveMode('2WD');
    car.setTcsEnabled(true);
    if (upgraded && typeof car.applyUpgrades === 'function') {
      car.applyUpgrades(getStage3Mods());
    }
    primeCarAtSpeed(car, 100, dt);
    const startX = car.x;
    const startZ = car.z;
    const startYaw = car.yaw;

    const { samples } = simulate(car, 4.5, dt, (t, c) => ({
      throttle: 0,
      brake: c.forwardSpeed > 0.35 ? 1 : 0,
      steer: 0
    }));

    let stopSample = samples.find((s) => s.speedKmh <= 0.8) || samples[samples.length - 1];
    const dist = Math.hypot(stopSample.x - startX, stopSample.z - startZ);
    const maxLatDev = Math.max(...samples.slice(0, samples.indexOf(stopSample) + 1).map((s) => Math.abs(s.x - startX)));
    const maxYawDriftDeg = Math.max(
      ...samples.slice(0, samples.indexOf(stopSample) + 1).map((s) => Math.abs(wrapAngle(s.yaw - startYaw)) * RAD2DEG)
    );
    const reversedWhileFast = samples.some((s) => s.vFwdTrue > 2.0 && s.gear === -1);
    return { dist, stopTime: stopSample.t, endKmh: stopSample.speedKmh, maxLatDev, maxYawDriftDeg, reversedWhileFast };
  }

  const stockBrake = brakeTest(false);
  metrics.braking = { stock: stockBrake };

  record(
    suite,
    'Stock 100-0 km/h Stopping Distance',
    stockBrake.dist >= 25 && stockBrake.dist <= 42 && stockBrake.endKmh <= 1.0,
    `${stockBrake.dist.toFixed(1)}m (${stockBrake.stopTime.toFixed(2)}s)`,
    '25.0m – 42.0m',
    'GT2 / FH / MW05 sport SUV braking envelope'
  );
  record(
    suite,
    'Straight-Line Braking Stability',
    stockBrake.maxLatDev < 0.25 && stockBrake.maxYawDriftDeg < 1.0 && !stockBrake.reversedWhileFast,
    `latDev=${stockBrake.maxLatDev.toFixed(3)}m, yawDrift=${stockBrake.maxYawDriftDeg.toFixed(2)}°, revBug=${stockBrake.reversedWhileFast}`,
    'latDev <0.25m, yaw <1.0°, no premature Reverse',
    'Rock-solid straight hard braking'
  );

  if (typeof createCar().applyUpgrades === 'function') {
    const upgBrake = brakeTest(true);
    metrics.braking.upgraded = upgBrake;
    const pctShorter = ((stockBrake.dist - upgBrake.dist) / stockBrake.dist) * 100;
    record(
      suite,
      'Stage 3 Carbon-Ceramic Brake Upgrade',
      upgBrake.dist >= 19 && upgBrake.dist <= 34 && pctShorter >= 10,
      `${upgBrake.dist.toFixed(1)}m (-${pctShorter.toFixed(1)}%)`,
      '19–34m & >=10% shorter than stock',
      'Meaningful brake upgrade feel'
    );
  } else {
    record(suite, 'Stage 3 Carbon-Ceramic Brake Upgrade', false, 'NOT IMPLEMENTED (no applyUpgrades)', '>=10% shorter stopping distance', '');
  }
}

// =============================================================================
// SUITE 3: 90° CITY CORNERING AT 80 KM/H & 115 KM/H (DUBAI INTERSECTION)
// =============================================================================
function runSuite3() {
  const suite = '3. 90° City Cornering';
  const dt = 1 / 60;

  /**
   * Builds a smooth 90° left-turn Dubai boulevard racing path:
   * Straight along x=0 from z=0..30, circular arc of radius R turning onto +X (z = 30+R),
   * then straight east along z = 30+R to x = 160.
   */
  function build90DegPath(R) {
    const pts = [];
    for (let z = 0; z <= 30; z += 2) pts.push({ x: 0, z, yaw: 0 });
    const steps = 32;
    for (let i = 1; i <= steps; i++) {
      const th = (i / steps) * (Math.PI / 2);
      pts.push({
        x: R * (1 - Math.cos(th)),
        z: 30 + R * Math.sin(th),
        yaw: th
      });
    }
    for (let x = R + 2; x <= 180; x += 2) pts.push({ x, z: 30 + R, yaw: Math.PI / 2 });
    return pts;
  }

  function runCorner(entryKmh, mode, radius, apexTargetKmh) {
    const pathPts = build90DegPath(radius);
    const car = createCar({ x: 0, z: 0, yaw: 0 });
    car.setDriveMode(mode);
    car.setTcsEnabled(true);
    primeCarAtSpeed(car, entryKmh, dt);

    let maxLatGTrue = 0;
    let maxSlipDeg = 0;
    let maxYawDeg = 0;
    let maxCrossTrack = 0;
    let exitSpeedKmh = 0;
    let reachedExit = false;

    const { samples } = simulate(car, 7.0, dt, (t, c) => {
      // Find closest path point & lookahead target (14m ahead)
      let bestI = 0;
      let bestD = Infinity;
      for (let i = 0; i < pathPts.length; i++) {
        const d = Math.hypot(pathPts[i].x - c.x, pathPts[i].z - c.z);
        if (d < bestD) {
          bestD = d;
          bestI = i;
        }
      }
      if (c.z > 20 && c.x < radius + 55) {
        maxCrossTrack = Math.max(maxCrossTrack, bestD);
      }

      const lookI = Math.min(pathPts.length - 1, bestI + 7);
      const target = pathPts[lookI];
      const desiredYaw = Math.atan2(target.x - c.x, target.z - c.z);
      const yawErr = wrapAngle(desiredYaw - c.yaw);
      const steer = clamp(yawErr * 2.1, -1, 1);

      // Realistic speed management:
      // 1) Maintain exact entryKmh on approach until braking distance for the 90° corner
      // 2) Trail-brake smoothly to apexTargetKmh (physically achievable at ~1.35G!)
      // 3) Roll onto full throttle past mid-corner (yaw > 1.05 rad)
      const vNowKmh = Math.hypot(c.vx, c.vz) * 3.6;
      const distToTurnStart = Math.max(0, 30 - c.z);
      const inTurn = c.z >= 26 && c.yaw < 1.12;
      const pastApex = c.yaw >= 1.12;

      let brake = 0;
      let throttle = 0;
      if (pastApex) {
        throttle = 1.0;
      } else if (inTurn) {
        if (vNowKmh > apexTargetKmh + 3) {
          brake = clamp((vNowKmh - apexTargetKmh) / 35, 0.15, 0.75);
        } else if (vNowKmh < apexTargetKmh - 2) {
          throttle = 0.55;
        } else {
          throttle = 0.25;
        }
      } else {
        // Approach straight: compute required braking distance from entryKmh to apexTargetKmh at ~0.85G
        const vEntry = vNowKmh / 3.6;
        const vApex = apexTargetKmh / 3.6;
        const brakeDistNeeded = Math.max(0, (vEntry * vEntry - vApex * vApex) / (2 * 8.2));
        if (distToTurnStart <= brakeDistNeeded + 4 && vNowKmh > apexTargetKmh + 2) {
          brake = clamp((vNowKmh - apexTargetKmh) / 42, 0.22, 0.88);
        } else if (vNowKmh < entryKmh - 1) {
          throttle = 0.45;
        } else {
          throttle = 0.08;
        }
      }

      return { throttle, brake, steer };
    });

    for (const s of samples) {
      if (s.latGTrue > maxLatGTrue) maxLatGTrue = s.latGTrue;
      if (s.slipDeg > maxSlipDeg) maxSlipDeg = s.slipDeg;
      if (s.yawDeg > maxYawDeg) maxYawDeg = s.yawDeg;
      if (!reachedExit && s.x >= radius + 28) {
        reachedExit = true;
        exitSpeedKmh = s.speedKmh;
      }
    }
    const endYawDeg = samples[samples.length - 1].yawDeg;
    return { maxLatGTrue, maxSlipDeg, maxYawDeg, endYawDeg, maxCrossTrack, exitSpeedKmh, reachedExit };
  }

  // At 80 km/h into a 24m-radius Dubai intersection: gentle lift/trail-brake to ~66 km/h apex (~1.42G needed)
  const c80 = runCorner(80, '2WD', 24, 66);
  // At 115 km/h into a 28m-radius Dubai boulevard corner: firm trail-braking to ~74 km/h apex (~1.53G needed)
  const c115 = runCorner(115, '4H', 28, 74);
  metrics.corner90 = { kmh80: c80, kmh115: c115 };

  // Also run a raw full-lock steady-turn G check at 115 km/h to catch uncapped UFO lateral G directly!
  const carG = createCar({ x: 0, z: 0, yaw: 0 });
  carG.setDriveMode('2WD');
  carG.setTcsEnabled(true);
  primeCarAtSpeed(carG, 115, dt);
  const simG = simulate(carG, 1.8, dt, () => ({ throttle: 0.7, brake: 0, steer: 1.0 }));
  const rawFullLockPeakG = Math.max(...simG.samples.map((s) => s.latGTrue));
  const rawFullLockYawG = Math.max(...simG.samples.map((s) => s.latGYaw));
  metrics.corner90.rawFullLock115G = { trueG: rawFullLockPeakG, yawG: rawFullLockYawG };

  record(
    suite,
    'Realistic Peak Lateral G Envelope (115 km/h Full Lock)',
    rawFullLockPeakG >= 0.95 && rawFullLockPeakG <= 2.05 && rawFullLockYawG <= 2.2,
    `trueLatG=${rawFullLockPeakG.toFixed(2)}G, yawG=${rawFullLockYawG.toFixed(2)}G`,
    '0.95G – 2.05G (NO UFO >2.2G rail turning!)',
    'Cross-ref: GT2 ~1.1G, FH ~1.35G, NFS MW05 ~1.55G, F1 ~5.0G'
  );
  record(
    suite,
    '80 km/h 90° City Corner (2WD+TCS)',
    c80.reachedExit &&
      c80.maxLatGTrue <= 2.0 &&
      c80.maxSlipDeg < 22 &&
      c80.maxYawDeg <= 108 &&
      c80.maxCrossTrack < 7.0 &&
      c80.exitSpeedKmh >= 50,
    `G=${c80.maxLatGTrue.toFixed(2)}G, slip=${c80.maxSlipDeg.toFixed(1)}°, maxYaw=${c80.maxYawDeg.toFixed(1)}°, err=${c80.maxCrossTrack.toFixed(1)}m, exit=${c80.exitSpeedKmh.toFixed(0)} km/h`,
    'G<=2.0, slip<22°, yaw<=108°, err<7m, exit>=50 km/h',
    'Crisp Midnight Club 3 / MW05 downtown cornering'
  );
  record(
    suite,
    '115 km/h 90° City Corner w/ Trail-Brake (4H+TCS)',
    c115.reachedExit &&
      c115.maxLatGTrue <= 2.05 &&
      c115.maxSlipDeg < 26 &&
      c115.maxYawDeg <= 108 &&
      c115.maxCrossTrack < 9.5 &&
      c115.exitSpeedKmh >= 56,
    `G=${c115.maxLatGTrue.toFixed(2)}G, slip=${c115.maxSlipDeg.toFixed(1)}°, maxYaw=${c115.maxYawDeg.toFixed(1)}°, err=${c115.maxCrossTrack.toFixed(1)}m, exit=${c115.exitSpeedKmh.toFixed(0)} km/h`,
    'G<=2.05, slip<26°, yaw<=108°, err<9.5m, exit>=56 km/h',
    'Controlled high-entry trail-braking without snap spin'
  );
}

// =============================================================================
// SUITE 4: HIGH-SPEED SHEIKH ZAYED RD SLALOM AT 180 KM/H
// =============================================================================
function runSuite4() {
  const suite = '4. 180 km/h E11 Slalom';
  const dt = 1 / 60;

  function runSlalom(mode) {
    const car = createCar({ x: 0, z: 0, yaw: 0 });
    car.setDriveMode(mode);
    car.setTcsEnabled(true);
    primeCarAtSpeed(car, 180, dt);

    // Rapid lane-change slalom + 2.0s hands-off straight stabilization check
    const { samples } = simulate(car, 3.5, dt, (t) => {
      let steer = 0;
      if (t < 0.42) steer = 0.55;
      else if (t < 1.10) steer = -0.55;
      else if (t < 1.42) steer = 0.38;
      else steer = 0;
      return { throttle: 0.72, brake: 0, steer };
    });

    const xs = samples.map((s) => s.x);
    const laneSpan = Math.max(...xs) - Math.min(...xs);
    const maxLatGTrue = Math.max(...samples.map((s) => s.latGTrue));
    const maxSlipDeg = Math.max(...samples.map((s) => s.slipDeg));

    // Stabilization check after t = 1.42s (release)
    const postRelease = samples.filter((s) => s.t >= 1.42);
    const afterSettle = samples.filter((s) => s.t >= 2.22); // 0.8s after release
    const settledMaxYawRate = Math.max(...afterSettle.map((s) => Math.abs(s.yawRate)));
    const settledMaxSlip = Math.max(...afterSettle.map((s) => s.slipDeg));

    // Count significant yaw-rate sign reversals after release (>0.05 rad/s) — detects fishtail oscillation
    let reversals = 0;
    let lastSign = 0;
    for (const s of postRelease) {
      if (Math.abs(s.yawRate) > 0.06) {
        const sgn = Math.sign(s.yawRate);
        if (lastSign !== 0 && sgn !== lastSign) reversals++;
        lastSign = sgn;
      }
    }

    return { laneSpan, maxLatGTrue, maxSlipDeg, settledMaxYawRate, settledMaxSlip, reversals };
  }

  const s2WD = runSlalom('2WD');
  const s4H = runSlalom('4H');
  metrics.slalom180 = { '2WD': s2WD, '4H': s4H };

  for (const [label, res] of [
    ['2WD+TCS', s2WD],
    ['4H+TCS', s4H]
  ]) {
    const pass =
      res.laneSpan >= 3.0 &&
      res.maxLatGTrue <= 2.05 &&
      res.maxSlipDeg < 16 &&
      res.settledMaxYawRate < 0.08 &&
      res.settledMaxSlip < 2.5 &&
      res.reversals <= 1;
    record(
      suite,
      `180 km/h Slalom (${label})`,
      pass,
      `shift=${res.laneSpan.toFixed(1)}m, G=${res.maxLatGTrue.toFixed(2)}G, maxSlip=${res.maxSlipDeg.toFixed(1)}°, settleYaw=${res.settledMaxYawRate.toFixed(3)}, rev=${res.reversals}`,
      'shift>=3m, G<=2.05, slip<16°, settleYaw<0.08, reversals<=1',
      'Burnout / MW05 highway stability with zero fishtail'
    );
  }
}

// =============================================================================
// SUITE 5: CONTROLLED DRIFT HOLD IN 2WD + TCS OFF
// =============================================================================
function runSuite5() {
  const suite = '5. 2WD+TCS OFF Drift';
  const dt = 1 / 60;
  const entryKmh = 95;

  const car = createCar({ x: 0, z: 0, yaw: 0 });
  car.setDriveMode('2WD');
  car.setTcsEnabled(false);
  primeCarAtSpeed(car, entryKmh, dt);

  // Target a heroic left drift (+yawRate -> negative signed slip angle of -33 deg)
  const targetSlipRad = -33 * DEG2RAD;
  const { samples } = simulate(car, 4.8, dt, (t, c) => {
    const fwdX = Math.sin(c.yaw);
    const fwdZ = Math.cos(c.yaw);
    const leftX = Math.cos(c.yaw);
    const leftZ = -Math.sin(c.yaw);
    const vFwd = c.vx * fwdX + c.vz * fwdZ;
    const vLat = c.vx * leftX + c.vz * leftZ;
    const slipRad = Math.atan2(vLat, Math.max(1.5, Math.abs(vFwd))); // negative for left drift

    if (t < 0.28) {
      // Crisp entry flick + brief handbrake tap
      return { throttle: 1.0, brake: 0, steer: 0.95, handbrake: t < 0.22 };
    }
    if (t < 3.1) {
      // Realistic human drift modulation: steer into slide when shallow, counter-steer when deeper than target
      // Note: slipRad is negative; if slipRad < targetSlipRad (e.g. -40° vs -33°), slipErr < 0 -> counter-steer RIGHT (steer < 0)
      const slipErr = slipRad - targetSlipRad;
      const steer = clamp(0.18 + slipErr * 2.6 - c.yawRate * 0.14, -0.9, 0.9);
      return { throttle: 0.92, brake: 0, steer, handbrake: false };
    }
    // Recovery phase (3.1s .. 4.8s): smooth counter-steer toward travel vector & modulate throttle
    const counterSteer = clamp(slipRad * 2.2 - c.yawRate * 0.35, -0.85, 0.85);
    return { throttle: t < 3.5 ? 0.25 : 0.6, brake: 0, steer: Math.abs(slipRad) > 0.04 ? counterSteer : 0, handbrake: false };
  });

  const entrySamples = samples.filter((s) => s.t <= 1.0);
  const holdSamples = samples.filter((s) => s.t >= 0.9 && s.t <= 3.0);
  const recoveryEnd = samples.filter((s) => s.t >= 4.2);

  const entryPeakSlip = Math.max(...entrySamples.map((s) => s.slipDeg));
  const maxSlipOverall = Math.max(...samples.map((s) => s.slipDeg));
  const maxLatGDrift = Math.max(...holdSamples.map((s) => s.latGTrue));
  const meanHoldSlip = holdSamples.reduce((a, s) => a + s.slipDeg, 0) / holdSamples.length;
  const meanHoldKmh = holdSamples.reduce((a, s) => a + s.speedKmh, 0) / holdSamples.length;
  const speedRetentionPct = (meanHoldKmh / entryKmh) * 100;

  // Longest continuous streak in the [20°..48°] drift envelope
  let curStreak = 0;
  let bestStreakSec = 0;
  for (const s of holdSamples) {
    if (s.slipDeg >= 20 && s.slipDeg <= 48) {
      curStreak += dt;
      if (curStreak > bestStreakSec) bestStreakSec = curStreak;
    } else {
      curStreak = 0;
    }
  }

  const endSlip = Math.max(...recoveryEnd.map((s) => s.slipDeg));
  const endYawRate = Math.max(...recoveryEnd.map((s) => Math.abs(s.yawRate)));

  metrics.drift = {
    entryPeakSlip,
    meanHoldSlip,
    bestStreakSec,
    maxSlipOverall,
    maxLatGDrift,
    meanHoldKmh,
    speedRetentionPct,
    endSlip,
    endYawRate
  };

  record(
    suite,
    'Smooth Drift Entry & No Spinout',
    entryPeakSlip >= 18 && maxSlipOverall <= 55 && maxLatGDrift <= 2.1,
    `entryPeak=${entryPeakSlip.toFixed(1)}°, maxOverall=${maxSlipOverall.toFixed(1)}°, holdG=${maxLatGDrift.toFixed(2)}G`,
    'entry>=18°, maxOverall<=55°, holdG<=2.1G',
    'Smooth flick initiation without snap spin or UFO G-force'
  );
  record(
    suite,
    'Sustained 25°–42° Drift Hold',
    meanHoldSlip >= 25 && meanHoldSlip <= 42 && bestStreakSec >= 1.5,
    `meanSlip=${meanHoldSlip.toFixed(1)}°, continuousHold=${bestStreakSec.toFixed(2)}s`,
    'mean 25°–42°, hold >=1.50s',
    'NFS UG2 / Carbon / Forza Horizon heroic powerslide envelope'
  );
  record(
    suite,
    'Drift Corner Speed Retention (>=65%)',
    speedRetentionPct >= 65,
    `${meanHoldKmh.toFixed(1)} km/h (${speedRetentionPct.toFixed(1)}% of ${entryKmh} km/h)`,
    '>=65.0% speed retained',
    'Maintains exhilarating forward momentum through slides'
  );
  record(
    suite,
    'Clean Counter-Steer Recovery',
    endSlip < 6.0 && endYawRate < 0.22,
    `endSlip=${endSlip.toFixed(2)}°, endYawRate=${endYawRate.toFixed(3)} rad/s`,
    'endSlip <6.0°, endYawRate <0.22 rad/s',
    'Exits drift cleanly straight without tank-slapper'
  );
}

// =============================================================================
// SUITE 6: 5-MODE DRIVETRAIN & TCS SEPARATION MATRIX
// =============================================================================
function runSuite6() {
  const suite = '6. Mode & TCS Separation';
  const dt = 1 / 60;

  // 6a. 4LO < 6 km/h safety lockout
  const carLock = createCar({ x: 0, z: 0, yaw: 0 });
  primeCarAtSpeed(carLock, 25, dt);
  const resBlocked = carLock.setDriveMode('4LO');
  const stayedIn2WD = carLock.driveMode === '2WD';
  primeCarAtSpeed(carLock, 4.0, dt);
  const resAllowed = carLock.setDriveMode('4LO');
  const switchedTo4LO = carLock.driveMode === '4LO';

  record(
    suite,
    '4LO Safety Lockout (< 6 km/h)',
    resBlocked.ok === false && stayedIn2WD && resAllowed.ok === true && switchedTo4LO,
    `at25kmh=${resBlocked.ok ? 'ALLOWED(BAD)' : 'BLOCKED'}, at4kmh=${resAllowed.ok ? 'ALLOWED' : 'BLOCKED(BAD)'}`,
    'Blocked >=6 km/h, Allowed <6 km/h',
    'Authentic R51 transfer-case protection'
  );

  // 6b. Launch wheelspin: 2WD+TCS OFF vs 2WD+TCS ON
  function launchBurnout(mode, tcs) {
    const car = createCar({ x: 0, z: 0, yaw: 0 });
    car.setDriveMode(mode);
    car.setTcsEnabled(tcs);
    const { samples } = simulate(car, 2.5, dt, () => ({ throttle: 1, brake: 0, steer: 0 }));
    return {
      peakSpin: Math.max(...samples.map((s) => s.wheelSpin)),
      tcsEver: samples.some((s) => s.tcsIntervening),
      speedAt25: samples[samples.length - 1].speedKmh
    };
  }
  const l2Off = launchBurnout('2WD', false);
  const l2On = launchBurnout('2WD', true);

  record(
    suite,
    'Launch Burnout Separation (2WD TCS OFF vs ON)',
    l2Off.peakSpin >= 0.40 && l2On.peakSpin <= 0.25 && l2On.tcsEver,
    `TCS_OFF spin=${l2Off.peakSpin.toFixed(2)}, TCS_ON spin=${l2On.peakSpin.toFixed(2)} (intervened=${l2On.tcsEver})`,
    'OFF >=0.40, ON <=0.25 & TCS active',
    'Smoky 400 HP burnout vs crisp TCS launch'
  );

  // 6c. Power-on cornering slip across all 4 high-range modes (85 km/h, throttle 1.0, steer 0.72 for 1.6s)
  function cornerThrottleTest(mode, tcs) {
    const car = createCar({ x: 0, z: 0, yaw: 0 });
    car.setDriveMode(mode);
    car.setTcsEnabled(tcs);
    primeCarAtSpeed(car, 85, dt);
    const { samples } = simulate(car, 1.6, dt, () => ({ throttle: 1.0, brake: 0, steer: 0.72 }));
    const peakSlip = Math.max(...samples.map((s) => s.slipDeg));
    const meanSlip = samples.slice(20).reduce((a, s) => a + s.slipDeg, 0) / Math.max(1, samples.length - 20);
    const peakG = Math.max(...samples.map((s) => s.latGTrue));
    return { peakSlip, meanSlip, peakG };
  }

  const m2On = cornerThrottleTest('2WD', true);
  const m2Off = cornerThrottleTest('2WD', false);
  const m4On = cornerThrottleTest('4H', true);
  const m4Off = cornerThrottleTest('4H', false);
  metrics.modeMatrix = { '2WD+TCS_ON': m2On, '2WD+TCS_OFF': m2Off, '4H+TCS_ON': m4On, '4H+TCS_OFF': m4Off };

  const rwdTcsDelta = m2Off.peakSlip - m2On.peakSlip;
  record(
    suite,
    '2WD+TCS OFF vs 2WD+TCS ON Corner Oversteer',
    rwdTcsDelta >= 8.0 && m2Off.peakSlip >= 18.0 && m2On.peakSlip <= 18.0,
    `2WD_OFF=${m2Off.peakSlip.toFixed(1)}° vs 2WD_ON=${m2On.peakSlip.toFixed(1)}° (Δ+${rwdTcsDelta.toFixed(1)}°)`,
    'OFF >=18°, ON <=18°, Δ >= +8.0°',
    'Unmistakable power-oversteer when TCS is turned off'
  );

  const awdOrdering =
    m4On.peakSlip <= 13.0 &&
    m4Off.peakSlip >= m4On.peakSlip + 3.0 &&
    m2Off.peakSlip >= m4Off.peakSlip + 5.0;
  record(
    suite,
    '4H+TCS ON < 4H+TCS OFF < 2WD+TCS OFF Hierarchy',
    awdOrdering,
    `4H_ON=${m4On.peakSlip.toFixed(1)}° < 4H_OFF=${m4Off.peakSlip.toFixed(1)}° < 2WD_OFF=${m2Off.peakSlip.toFixed(1)}°`,
    '4H_ON<=13°, 4H_OFF >= 4H_ON+3°, 2WD_OFF >= 4H_OFF+5°',
    'Rail-gun AWD -> Rally AWD Slide -> RWD Drift hierarchy'
  );
}

// =============================================================================
// SUITE 7: FIXED-TIMESTEP DETERMINISM (30Hz vs 60Hz vs 144Hz < 2%)
// =============================================================================
function runSuite7() {
  const suite = '7. Fixed-Timestep Determinism';

  function runDeterministicScript(dt) {
    const car = createCar({ x: 0, z: -200, yaw: 0 });
    car.setDriveMode('2WD');
    car.setTcsEnabled(true);

    const { samples } = simulate(car, 8.0, dt, (t) => {
      if (t < 3.0) return { throttle: 1.0, brake: 0, steer: 0 };
      if (t < 5.0) return { throttle: 0.85, brake: 0, steer: 0.45 };
      if (t < 6.5) return { throttle: 0.25, brake: 0.55, steer: -0.35 };
      return { throttle: 0, brake: 1.0, steer: 0 };
    });
    const last = samples[samples.length - 1];
    const peakKmh = Math.max(...samples.map((s) => s.speedKmh));
    const t100 = samples.find((s) => s.speedKmh >= 100)?.t ?? null;
    return {
      x: last.x,
      z: last.z,
      dist: Math.hypot(last.x, last.z - -200),
      yawDeg: last.yawDeg,
      peakKmh,
      endKmh: last.speedKmh,
      t100
    };
  }

  const r30 = runDeterministicScript(1 / 30);
  const r60 = runDeterministicScript(1 / 60);
  const r144 = runDeterministicScript(1 / 144);

  const posDiff30_60 = (Math.hypot(r30.x - r60.x, r30.z - r60.z) / Math.max(1, r60.dist)) * 100;
  const posDiff144_60 = (Math.hypot(r144.x - r60.x, r144.z - r60.z) / Math.max(1, r60.dist)) * 100;
  const posDiff30_144 = (Math.hypot(r30.x - r144.x, r30.z - r144.z) / Math.max(1, r60.dist)) * 100;
  const maxPosPct = Math.max(posDiff30_60, posDiff144_60, posDiff30_144);

  const speedDiffPct =
    (Math.max(Math.abs(r30.peakKmh - r60.peakKmh), Math.abs(r144.peakKmh - r60.peakKmh), Math.abs(r30.peakKmh - r144.peakKmh)) /
      Math.max(1, r60.peakKmh)) *
    100;

  const yawDiffDeg = Math.max(
    Math.abs(wrapAngle((r30.yawDeg - r60.yawDeg) * DEG2RAD)) * RAD2DEG,
    Math.abs(wrapAngle((r144.yawDeg - r60.yawDeg) * DEG2RAD)) * RAD2DEG,
    Math.abs(wrapAngle((r30.yawDeg - r144.yawDeg) * DEG2RAD)) * RAD2DEG
  );

  metrics.determinism = { r30, r60, r144, maxPosPct, speedDiffPct, yawDiffDeg };

  record(
    suite,
    '30Hz vs 60Hz vs 144Hz Position & Speed Agreement (<2%)',
    maxPosPct < 2.0 && speedDiffPct < 2.0 && yawDiffDeg < 3.0,
    `posΔ=${maxPosPct.toFixed(2)}%, peakSpdΔ=${speedDiffPct.toFixed(2)}%, yawΔ=${yawDiffDeg.toFixed(2)}°`,
    'posΔ <2.0%, spdΔ <2.0%, yawΔ <3.0°',
    'skill-antigravity-gamedev.md fixed-timestep determinism'
  );
}

// =============================================================================
// SUITE 8: MOUNTAIN SLOPE CLIMB & WALL-SCRAPE GLIDING RECOVERY
// =============================================================================
function runSuite8() {
  const suite = '8. Slope Climb & Wall Glide';
  const dt = 1 / 60;

  // 8a. Wall-Scrape Gliding Recovery (NEVER STICKING!)
  const wallColliders = [{ minX: 15, maxX: 40, minZ: -50, maxZ: 600 }];
  const carWall = createCar({ x: 11.2, z: 0, yaw: 0.26 }); // ~15° glancing angle into wall at x=15
  carWall.setDriveMode('2WD');
  carWall.setTcsEnabled(true);
  primeCarAtSpeed(carWall, 110, dt);

  const { samples: wallSamples } = simulate(
    carWall,
    2.5,
    dt,
    (t) => ({
      throttle: 1.0,
      brake: 0,
      steer: t < 1.3 ? 0.22 : -0.35 // push gently along wall, then steer cleanly away
    }),
    wallColliders
  );

  const minScrapeKmh = Math.min(...wallSamples.map((s) => s.speedKmh));
  const forwardAdvance = wallSamples[wallSamples.length - 1].z - wallSamples[0].z;
  const maxPenX = Math.max(...wallSamples.map((s) => s.x));
  const endX = wallSamples[wallSamples.length - 1].x;
  const separatedCleanly = endX < 12.8;

  metrics.wallGlide = { minScrapeKmh, forwardAdvance, maxPenX, endX, separatedCleanly };

  record(
    suite,
    'Wall-Scrape Gliding Recovery (110 km/h @ 15°)',
    minScrapeKmh >= 58 && forwardAdvance >= 40 && maxPenX <= 13.6 && separatedCleanly,
    `minSpd=${minScrapeKmh.toFixed(1)} km/h, dist=${forwardAdvance.toFixed(1)}m, maxX=${maxPenX.toFixed(2)}m, endX=${endX.toFixed(2)}m`,
    'minSpd>=58 km/h, dist>=40m, no penetration (x<=13.6), clean exit',
    'Burnout Paradise / NFS MW05 barrier-glide feel (zero sticking)'
  );

  // 8b. Mountain Slope Climb & Grade Gravity
  if (!mountainMod || !mountainMod.MOUNTAIN_SAMPLES) {
    record(
      suite,
      'Mountain Slope Climb & Uphill Gravity',
      false,
      'NOT IMPLEMENTED (no mountainRegion.js integrated)',
      'y climbs >=3m, groundPitch tilts, grade affects accel, 4LO crawls uphill',
      'Requires mountainRegion terrain integration in vehiclePhysics.js'
    );
    return;
  }

  // Pick a clear straight-ish uphill stretch on Jebel Jais (find sample with positive slopeY >= 0.06)
  const samplesM = mountainMod.MOUNTAIN_SAMPLES;
  let climbIdx = 40;
  for (let i = 25; i < samplesM.length / 2; i++) {
    if (samplesM[i].slopeY >= 0.055 && Math.abs(samplesM[i].curv) < 0.005) {
      climbIdx = i;
      break;
    }
  }
  const sp = samplesM[climbIdx];

  // Compare 5-second uphill launch vs flat launch in 4H
  const carFlat = createCar({ x: 0, z: -200, yaw: 0 });
  carFlat.setDriveMode('4H');
  carFlat.setTcsEnabled(true);
  const simFlat = simulate(carFlat, 5.0, dt, () => ({ throttle: 1, steer: 0 }));
  const flatSpd5 = simFlat.samples[simFlat.samples.length - 1].speedKmh;

  const carHill = createCar({ x: sp.x, z: sp.z, yaw: sp.yaw });
  carHill.setDriveMode('4H');
  carHill.setTcsEnabled(true);
  const startY = typeof carHill.y === 'number' ? carHill.y : 0;
  const simHill = simulate(carHill, 5.0, dt, (t, c) => {
    // Keep car aligned to mountain centerline while climbing
    const near = mountainMod.findClosestMountainRoad ? mountainMod.findClosestMountainRoad(c.x, c.z) : null;
    if (!near) return { throttle: 1, steer: 0 };
    const err = wrapAngle(near.yaw - c.yaw);
    return { throttle: 1, steer: clamp(err * 1.5, -0.5, 0.5) };
  });
  const endHill = simHill.samples[simHill.samples.length - 1];
  const deltaY = endHill.y - startY;
  const peakPitchDeg = Math.max(...simHill.samples.map((s) => Math.abs(s.groundPitch) * RAD2DEG));
  const hillSpd5 = endHill.speedKmh;
  const gradeSlowdown = flatSpd5 - hillSpd5;

  // Also verify 4LO climbs uphill strongly without stalling
  const car4LO = createCar({ x: sp.x, z: sp.z, yaw: sp.yaw });
  car4LO.setDriveMode('4LO');
  car4LO.setTcsEnabled(true);
  const sim4LO = simulate(car4LO, 5.0, dt, (t, c) => {
    const near = mountainMod.findClosestMountainRoad ? mountainMod.findClosestMountainRoad(c.x, c.z) : null;
    const err = near ? wrapAngle(near.yaw - c.yaw) : 0;
    return { throttle: 1, steer: clamp(err * 1.5, -0.5, 0.5) };
  });
  const end4LO = sim4LO.samples[sim4LO.samples.length - 1];
  const climb4LOY = end4LO.y - startY;

  metrics.mountainClimb = {
    startY,
    deltaY,
    peakPitchDeg,
    flatSpd5,
    hillSpd5,
    gradeSlowdown,
    climb4LOY,
    end4LOKmh: end4LO.speedKmh
  };

  record(
    suite,
    'Mountain Slope Climb & Uphill Gravity',
    deltaY >= 3.0 && peakPitchDeg >= 2.0 && gradeSlowdown >= 2.0 && climb4LOY >= 2.5 && end4LO.speedKmh >= 58,
    `Δy=+${deltaY.toFixed(1)}m, pitch=${peakPitchDeg.toFixed(1)}°, hillVsFlat=-${gradeSlowdown.toFixed(1)} km/h, 4LO Δy=+${climb4LOY.toFixed(1)}m (${end4LO.speedKmh.toFixed(0)} km/h)`,
    'Δy>=3m, pitch>=2°, gradeSlowdown>=2 km/h, 4LO climbs cleanly',
    'GT2 / Forza Horizon authentic elevation & slope gravity'
  );
}

// =============================================================================
// EXECUTE ALL 8 SUITES & PRINT REPORT
// =============================================================================
runSuite1();
runSuite2();
runSuite3();
runSuite4();
runSuite5();
runSuite6();
runSuite7();
runSuite8();

const passed = checks.filter((c) => c.pass).length;
const total = checks.length;
const allPassed = passed === total;

if (jsonOutput) {
  console.log(JSON.stringify({ target: targetArg, passed, total, allPassed, checks, metrics }, null, 2));
} else {
  console.log(`\n====================================================================================`);
  console.log(`  PATHFINDER R51 UAE — RACING HANDLING CROSS-REFERENCE BENCHMARK [${targetArg}]`);
  console.log(`  Refs: NFS MW05 | NFS UG2 | Midnight Club 3 | Forza Horizon | Burnout | GT2`);
  console.log(`====================================================================================`);

  let curSuite = '';
  for (const c of checks) {
    if (c.suite !== curSuite) {
      curSuite = c.suite;
      console.log(`\n[${curSuite}]`);
    }
    const badge = c.pass ? 'PASS' : 'FAIL';
    console.log(`  [${badge}] ${c.name}`);
    console.log(`         Actual: ${c.actualStr}  |  Target: ${c.targetStr}`);
  }

  console.log(`\n------------------------------------------------------------------------------------`);
  console.log(`  VERDICT: ${passed}/${total} checks passed — ${allPassed ? 'AAA HANDLING CERTIFIED' : 'HANDLING FAILED — NEEDS OVERHAUL / FIRE THE HANDLING'}`);
  console.log(`------------------------------------------------------------------------------------\n`);
}

process.exit(allPassed ? 0 : 1);
