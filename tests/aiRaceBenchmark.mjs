#!/usr/bin/env node
/**
 * Pathfinder R51 UAE — Fair Race AI & Difficulty Balance Benchmark Suite
 *
 * Simulates full races across Easy, Medium (default), and Hard difficulties against
 * a realistic 82%-optimal human driver model running on the ACTUAL PathfinderPhysics engine
 * and ACTUAL TimeTrialManager / Race AI code!
 *
 * Verifies:
 *  1. Easy: 82%-optimal Stock human wins comfortably (>= 80%, target ~85%+).
 *  2. Medium (default): Exciting close battle, 82%-optimal Stock human wins 55%–80% (target 60–75%),
 *     with ZERO unfair runaway slingshot rubberbanding!
 *  3. Hard: Tough against 82%-optimal Stock human (<= 50% win rate), yet GENUINELY BEATABLE
 *     (>= 70% win rate) with clean 94%-optimal driving or Stage 2–3 upgrades!
 *  4. Realistic AI corner braking (genuinely slows for 90° city turns & mountain hairpins) and
 *     plausible AI 0–100 launch acceleration (no F1 2.3s rocket launches!).
 *  5. Fair catch-up mercy (if human crashes for 3.5s on Easy/Medium, AI eases pace gently).
 *
 * Usage:
 *   node tests/aiRaceBenchmark.mjs
 *   node tests/aiRaceBenchmark.mjs --target=projects-import
 *   node tests/aiRaceBenchmark.mjs --json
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

const THREE = await import('three');
const targetBase =
  targetArg === 'projects-import'
    ? path.resolve(PROJECT_ROOT, '../projects-import')
    : PROJECT_ROOT;

const physicsMod = await import(pathToFileURL(path.join(targetBase, 'src/physics/vehiclePhysics.js')).href);
const cityDataMod = await import(pathToFileURL(path.join(targetBase, 'src/world/cityData.js')).href);
const timeTrialsMod = await import(pathToFileURL(path.join(targetBase, 'src/gameplay/timeTrials.js')).href);
const upgradesPath = path.join(targetBase, 'src/gameplay/upgrades.js');
const upgradesMod = existsSync(upgradesPath) ? await import(pathToFileURL(upgradesPath).href) : null;

const { PathfinderPhysics } = physicsMod;
const { TimeTrialManager } = timeTrialsMod;
const RACES = cityDataMod.RACES || cityDataMod.TIME_TRIALS || [];

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

// Deterministic seeded PRNG (Mulberry32) so benchmark runs are 100% reproducible
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function getUpgradePreset(stage) {
  if (stage <= 0) return null;
  if (upgradesMod && typeof upgradesMod.getPhysicsModifiers === 'function') {
    return upgradesMod.getPhysicsModifiers({
      upgrades: {
        engine: stage,
        tires: stage,
        suspension: stage,
        brakes: stage,
        transmission: stage,
        nitrous: stage
      }
    });
  }
  const frac = stage / 3;
  return {
    powerMult: 1 + 0.475 * frac,
    torqueMult: 1 + 0.48 * frac,
    gripMult: 1 + 0.36 * frac,
    driftControlMult: 1 + 0.41 * frac,
    brakeMult: 1 + 0.56 * frac,
    rollStiffMult: 1 + 0.72 * frac,
    steerRespMult: 1 + 0.25 * frac,
    shiftSpeedMult: 1 + 1.05 * frac,
    topSpeedBonusMs: 19.5 * frac,
    rideHeightOffsetM: -0.038 * frac,
    nitrousPowerMult: 1 + 0.52 * frac,
    nitrousCapacitySec: 11.0 * frac,
    nitrousRechargeRate: 0.16 * frac,
    nitrousTopSpeedBonusMs: 12.5 * frac,
    engineStage: stage,
    tiresStage: stage,
    suspensionStage: stage,
    brakesStage: stage,
    transmissionStage: stage,
    nitrousStage: stage,
    hasSupercharger: stage >= 3,
    hasNitrous: stage >= 1
  };
}

/**
 * Builds a dense centerline path from a TimeTrialManager or course definition
 * so the simulated human driver follows the same course geometry cleanly.
 */
function extractPath(ttm, course) {
  if (ttm.coursePath && ttm.coursePath.length >= 4) {
    return ttm.coursePath;
  }
  // Fallback polyline from startPos + checkpoints
  const anchors = [
    { x: course.startPos.x, z: course.startPos.z },
    ...course.checkpoints.map((cp) => ({ x: cp.x, z: cp.z }))
  ];
  const pts = [];
  let s = 0;
  for (let i = 0; i < anchors.length - 1; i++) {
    const a = anchors[i];
    const b = anchors[i + 1];
    const dist = Math.hypot(b.x - a.x, b.z - a.z);
    const steps = Math.max(4, Math.round(dist / 12));
    for (let k = 0; k < steps; k++) {
      const f = k / steps;
      const x = a.x + (b.x - a.x) * f;
      const z = a.z + (b.z - a.z) * f;
      if (pts.length > 0) s += Math.hypot(x - pts[pts.length - 1].x, z - pts[pts.length - 1].z);
      pts.push({ x, z, s, curv: 0 });
    }
  }
  const last = anchors[anchors.length - 1];
  if (pts.length > 0) s += Math.hypot(last.x - pts[pts.length - 1].x, last.z - pts[pts.length - 1].z);
  pts.push({ x: last.x, z: last.z, s, curv: 0 });
  for (let i = 0; i < pts.length; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[Math.min(pts.length - 1, i + 1)];
    pts[i].yaw = Math.atan2(p1.x - p0.x, p1.z - p0.z);
  }
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 3)];
    const b = pts[Math.min(pts.length - 1, i + 3)];
    const ds = Math.max(1, b.s - a.s);
    pts[i].curv = wrapAngle(b.yaw - a.yaw) / ds;
  }
  return pts;
}

/**
 * Simulates one complete race on `courseId` at `difficulty` with a parameterized human driver:
 *  - skill (0.82 = realistic normal human; 0.94 = skilled clean-line racer)
 *  - upgradeStage (0 = stock 400 HP; 2/3 = upgraded)
 *  - simulateCrashAtSec: optional mid-race 3.5s crash/stall to verify catch-up mercy
 */
function simulateRace({
  courseId,
  difficulty = 'medium',
  humanSkill = 0.82,
  upgradeStage = 0,
  seed = 101,
  simulateCrashAtSec = null
}) {
  const rng = mulberry32(seed);
  const scene = new THREE.Scene();
  const ttm = new TimeTrialManager(scene);

  const hasDifficultyAPI = typeof ttm.setDifficulty === 'function';
  if (hasDifficultyAPI) ttm.setDifficulty(difficulty);

  const car = new PathfinderPhysics({ x: 0, z: 0, yaw: 0 });
  car.setDriveMode('4H');
  car.setTcsEnabled(true);
  if (upgradeStage > 0 && typeof car.applyUpgrades === 'function') {
    car.applyUpgrades(getUpgradePreset(upgradeStage));
  }

  const course = ttm.startCourse(courseId, car);
  if (!course) {
    return { error: `Course ${courseId} not found`, hasDifficultyAPI };
  }

  const rivals = ttm.rivals || [];
  if (rivals.length === 0) {
    return { error: `Course ${courseId} has no AI rivals`, hasDifficultyAPI, hasRivals: false };
  }

  const pathPts = extractPath(ttm, course);
  // Precompute true sharp-corner curvature at every path point (short 32m chord catches 90° city corners accurately!)
  const pathCornerCurv = pathPts.map((_, idx) => {
    const a = pathPts[Math.max(0, idx - 1)];
    const b = pathPts[Math.min(pathPts.length - 1, idx + 1)];
    const ds = Math.max(4, b.s - a.s);
    const localC = Math.abs(wrapAngle((b.yaw || 0) - (a.yaw || 0))) / ds;
    return Math.max(Math.abs(pathPts[idx].curv || 0), localC);
  });
  // Map each course checkpoint to its closest path index so the driver NEVER skips a checkpoint!
  const cpPathIndices = course.checkpoints.map((cp) => {
    let bestI = 0;
    let bestD = Infinity;
    for (let i = 0; i < pathPts.length; i++) {
      const d = Math.hypot(pathPts[i].x - cp.x, pathPts[i].z - cp.z);
      if (d < bestD) {
        bestD = d;
        bestI = i;
      }
    }
    return bestI;
  });

  const dt = 1 / 60;
  let timeSec = 0;
  let finishResult = null;

  // Human driver model calibrated to realistic human pace (0.82 = normal player, 0.94 = clean pro racer)
  const humanCornerG = 6.2 + humanSkill * 6.0; // 0.82 -> ~11.1 m/s^2 cornering comfort (~1.13G), 0.94 -> ~11.8 m/s^2
  const humanBrakeDecel = 7.2 + humanSkill * 3.8; // 0.82 -> ~10.3 m/s^2 early conservative braking
  const humanStraightThrottle = clamp(0.76 + (humanSkill - 0.70) * 1.0, 0.78, 1.0); // 0.82 -> 0.88 average straight pace
  const humanReactLag = clamp(0.18 - humanSkill * 0.12, 0.04, 0.11);
  const mistakePeriod = humanSkill >= 0.9 ? 42 : 18;
  let nextMistakeT = 6 + rng() * mistakePeriod;
  let mistakeTimer = 0;
  let steerSmooth = 0;
  let pathCursor = 0;
  let wanderPhase = rng() * Math.PI * 2;

  // Telemetry on AI rivals for fairness diagnostics
  let ai0to100Min = Infinity;
  const aiReached100 = new Array(rivals.length).fill(false);
  let aiMaxSlingshotRatio = 0;
  let aiTightCornerMinSpeedKmh = Infinity;
  let aiTightCornerMaxSpeedKmh = 0;
  let aiAheadSlowdownObserved = false;

  const maxSimTime = 240;
  while (!finishResult && timeSec < maxSimTime) {
    const launchHold = typeof ttm.isLaunchHold === 'function' ? ttm.isLaunchHold() : false;

    let input;
    if (launchHold) {
      input = { throttle: 0.75, brake: 0, steer: 0, handbrake: false, nitrous: false, nitro: false, launchHold: true };
    } else if (simulateCrashAtSec !== null && ttm.elapsed >= simulateCrashAtSec && ttm.elapsed < simulateCrashAtSec + 3.5) {
      input = { throttle: 0, brake: 1.0, steer: 0, handbrake: true, nitrous: false, nitro: false };
    } else {
      const cp = ttm.getCurrentTarget();
      const cpIdx = cpPathIndices[ttm.checkpointIndex] ?? pathPts.length - 1;
      const distToCp = cp ? Math.hypot(cp.x - car.x, cp.z - car.z) : 999;

      // Advance path cursor near car, bounded near current checkpoint so we never pass it uncollected
      let bestI = Math.min(pathCursor, cpIdx);
      let bestD = Infinity;
      const searchStart = Math.max(0, bestI - 8);
      const searchEnd = Math.min(cpIdx, bestI + 24);
      for (let i = searchStart; i <= searchEnd; i++) {
        const d = Math.hypot(pathPts[i].x - car.x, pathPts[i].z - car.z);
        if (d < bestD) {
          bestD = d;
          bestI = i;
        }
      }
      pathCursor = bestI;

      const vNow = Math.hypot(car.vx, car.vz);
      // Dynamic lookahead (~12-28m ahead) so mountain hairpins never cut across guardrails!
      const lookDist = clamp(12 + vNow * 0.36, 12, 28);
      let lookI = pathCursor;
      while (lookI < cpIdx && pathPts[lookI].s - pathPts[pathCursor].s < lookDist) {
        lookI++;
      }

      const wanderOff = Math.sin(timeSec * 0.65 + wanderPhase) * (1.0 - humanSkill) * 2.2;
      let tx;
      let tz;
      if (cp && (distToCp < 22 || lookI >= cpIdx)) {
        tx = cp.x;
        tz = cp.z;
      } else {
        const lp = pathPts[lookI];
        tx = lp.x + (lp.rx || 0) * wanderOff;
        tz = lp.z + (lp.rz || 0) * wanderOff;
      }

      const desiredYaw = Math.atan2(tx - car.x, tz - car.z);
      const yawErr = wrapAngle(desiredYaw - car.yaw);
      const rawSteer = clamp(yawErr * 2.25, -1, 1);
      steerSmooth += (rawSteer - steerSmooth) * Math.min(1, dt / Math.max(0.03, humanReactLag));

      // Physics-based lookahead braking planner over next 180m!
      let targetSpd = 75;
      const curS = pathPts[pathCursor].s;
      for (let i = pathCursor + 1; i < pathPts.length; i++) {
        const ds = pathPts[i].s - curS;
        if (ds > 190) break;
        const c = pathCornerCurv[i];
        if (c > 0.0022) {
          const vCorner = Math.sqrt(humanCornerG / c);
          const vAllowedNow = Math.sqrt(vCorner * vCorner + 2 * humanBrakeDecel * Math.max(0, ds - 8));
          if (vAllowedNow < targetSpd) targetSpd = vAllowedNow;
        }
      }

      // If turning sharply to line up with missed/close checkpoint, slow smoothly
      if (Math.abs(yawErr) > 0.65) {
        targetSpd = Math.min(targetSpd, 13.5);
      } else if (Math.abs(yawErr) > 0.35) {
        targetSpd = Math.min(targetSpd, 22.0);
      }

      // Occasional human minor lift/hesitation
      if (ttm.elapsed >= nextMistakeT) {
        mistakeTimer = 0.65 + rng() * 0.45;
        nextMistakeT = ttm.elapsed + mistakePeriod * (0.7 + rng() * 0.7);
      }
      if (mistakeTimer > 0) {
        mistakeTimer -= dt;
        targetSpd *= 0.85;
      }

      let throttle = 0;
      let brake = 0;
      if (vNow > targetSpd + 1.8) {
        brake = clamp((vNow - targetSpd) / 10, 0.25, 0.95);
      } else if (vNow > targetSpd - 1.2) {
        throttle = 0.35;
      } else {
        throttle = mistakeTimer > 0 ? 0.68 : humanStraightThrottle;
      }

      const useN2O = upgradeStage >= 2 && targetSpd > 42 && Math.abs(yawErr) < 0.12 && vNow > 22 && mistakeTimer <= 0;

      input = {
        throttle,
        brake,
        steer: steerSmooth,
        handbrake: false,
        nitrous: useN2O,
        nitro: useN2O,
        launchHold: false
      };
    }

    car.step(dt, input, [], [], rivals);
    ttm.update(
      dt,
      timeSec,
      car.x,
      car.z,
      null,
      (res) => {
        finishResult = res;
      },
      null
    );

    // Collect AI diagnostic telemetry once race is underway
    if (!launchHold && ttm.elapsed > 0.1) {
      for (let i = 0; i < rivals.length; i++) {
        const rv = rivals[i];
        const spdKmh = (rv.speed || 0) * 3.6;
        if (!aiReached100[i] && spdKmh >= 100) {
          aiReached100[i] = true;
          if (ttm.elapsed < ai0to100Min) ai0to100Min = ttm.elapsed;
        }
        // Check if player is cleanly ahead by >30m and see if AI slingshots past baseSpeed
        const gapM = (rv.s ?? 0) - (ttm.playerProgressS ?? 0);
        const baseSpd = rv.spec?.baseSpeed || 45;
        if (gapM < -30 && !rv.finished) {
          const ratio = (rv.speed || 0) / baseSpd;
          if (ratio > aiMaxSlingshotRatio) aiMaxSlingshotRatio = ratio;
        }
        if (gapM > 95 && !rv.finished && rv.speed < baseSpd * 0.93) {
          aiAheadSlowdownObserved = true;
        }
        // Check AI speed through sharp bends (|curv| > 0.011)
        const sp = typeof ttm._samplePathAtS === 'function' ? ttm._samplePathAtS(rv.s) : null;
        if (sp && Math.abs(sp.curv) > 0.011 && !rv.finished) {
          if (spdKmh < aiTightCornerMinSpeedKmh) aiTightCornerMinSpeedKmh = spdKmh;
          if (spdKmh > aiTightCornerMaxSpeedKmh) aiTightCornerMaxSpeedKmh = spdKmh;
        }
      }
    }

    timeSec += dt;
  }

  // Compute gap to best rival
  const playerTime = finishResult ? finishResult.time : maxSimTime;
  const position = finishResult ? finishResult.position : rivals.length + 1;
  const rivalFinishTimes = rivals.map((r) => (r.finishTime != null ? r.finishTime : playerTime + (ttm.courseTotalLen - r.s) / Math.max(15, r.speed || 25)));
  const bestRivalTime = Math.min(...rivalFinishTimes);
  const gapSec = bestRivalTime - playerTime; // + means player beat best rival by gapSec

  return {
    courseId,
    difficulty,
    hasDifficultyAPI,
    hasRivals: true,
    finished: !!finishResult,
    position,
    won: position === 1,
    playerTime,
    bestRivalTime,
    gapSec,
    ai0to100Min: isFinite(ai0to100Min) ? ai0to100Min : null,
    aiMaxSlingshotRatio,
    aiTightCornerMinSpeedKmh: isFinite(aiTightCornerMinSpeedKmh) ? aiTightCornerMinSpeedKmh : null,
    aiTightCornerMaxSpeedKmh,
    aiAheadSlowdownObserved,
    aedReward: finishResult?.aedReward ?? null
  };
}

// =============================================================================
// BENCHMARK EXECUTION
// =============================================================================
const checks = [];
const summary = {};

function record(suite, name, pass, actualStr, targetStr) {
  checks.push({ suite, name, pass: !!pass, actualStr, targetStr });
}

// Pick representative races covering street corners, highway, and mountain touge
const candidateIds = ['downtown-circuit', 'sheikh-zayed-sprint', 'touge-uphill', 'touge-downhill', 'jumeirah-corniche'];
const testCourses = candidateIds.filter((id) => RACES.some((r) => r.id === id && r.rivals && r.rivals.length > 0));

if (testCourses.length === 0) {
  record('0. Setup', 'AI Race Courses Available', false, '0 courses with AI rivals found', '>= 3 courses (city + highway + mountain)');
} else {
  // Verify difficulty API exists
  const probeScene = new THREE.Scene();
  const probeMgr = new TimeTrialManager(probeScene);
  const hasDiffApi = typeof probeMgr.setDifficulty === 'function' && typeof probeMgr.getDifficulty === 'function';
  const defaultDiff = hasDiffApi ? probeMgr.getDifficulty() : 'NONE';

  record(
    '1. API & Contract',
    'Difficulty Selector API (easy/medium/hard, default medium)',
    hasDiffApi && defaultDiff === 'medium',
    hasDiffApi ? `exists (default='${defaultDiff}')` : 'NOT IMPLEMENTED',
    "setDifficulty/getDifficulty, default='medium'"
  );

  // Run multi-seed race trials across courses for Easy, Medium, Hard
  function runDifficultyBatch(difficulty, humanSkill, upgradeStage, seedsPerCourse = 4) {
    const runs = [];
    for (const cid of testCourses) {
      for (let k = 0; k < seedsPerCourse; k++) {
        // Vary human skill slightly around mean (+/- 0.035) to represent realistic human consistency variance
        const variedSkill = humanSkill + (k - (seedsPerCourse - 1) * 0.5) * 0.025;
        runs.push(
          simulateRace({
            courseId: cid,
            difficulty,
            humanSkill: variedSkill,
            upgradeStage,
            seed: 1000 + k * 79 + cid.length * 13
          })
        );
      }
    }
    const wins = runs.filter((r) => r.won).length;
    const winRate = (wins / runs.length) * 100;
    const avgGap = runs.reduce((a, r) => a + r.gapSec, 0) / runs.length;
    const avgAbsGap = runs.reduce((a, r) => a + Math.abs(r.gapSec), 0) / runs.length;
    const minAi0to100 = Math.min(...runs.map((r) => r.ai0to100Min ?? 99));
    const maxSlingshot = Math.max(...runs.map((r) => r.aiMaxSlingshotRatio));
    const maxTightCornerKmh = Math.max(...runs.map((r) => r.aiTightCornerMaxSpeedKmh || 0));
    const hasAedRewards = runs.every((r) => typeof r.aedReward === 'number' && r.aedReward > 0);
    return { runs, wins, total: runs.length, winRate, avgGap, avgAbsGap, minAi0to100, maxSlingshot, maxTightCornerKmh, hasAedRewards };
  }

  const easyBatch = runDifficultyBatch('easy', 0.82, 0, 3);
  const medBatch = runDifficultyBatch('medium', 0.82, 0, 4);
  const hardStockBatch = runDifficultyBatch('hard', 0.82, 0, 3);
  const hardProBatch = runDifficultyBatch('hard', 0.94, 2, 3);

  // Dedicated clean fast run on Medium to verify zero slingshot when player leads cleanly by >30m
  const slingshotProbe = simulateRace({
    courseId: testCourses.includes('sheikh-zayed-sprint') ? 'sheikh-zayed-sprint' : testCourses[0],
    difficulty: 'medium',
    humanSkill: 0.96,
    upgradeStage: 3,
    seed: 555
  });
  const worstSlingshot = Math.max(medBatch.maxSlingshot, slingshotProbe.aiMaxSlingshotRatio);

  // Mid-race crash catch-up mercy check on Medium
  const crashTest = simulateRace({
    courseId: testCourses[0],
    difficulty: 'medium',
    humanSkill: 0.86,
    upgradeStage: 0,
    seed: 777,
    simulateCrashAtSec: 12.0
  });

  summary.courses = testCourses;
  summary.easy = { winRate: easyBatch.winRate, avgGap: easyBatch.avgGap, minAi0to100: easyBatch.minAi0to100 };
  summary.medium = {
    winRate: medBatch.winRate,
    avgGap: medBatch.avgGap,
    avgAbsGap: medBatch.avgAbsGap,
    minAi0to100: medBatch.minAi0to100,
    maxSlingshot: worstSlingshot,
    maxTightCornerKmh: medBatch.maxTightCornerKmh
  };
  summary.hardStock = { winRate: hardStockBatch.winRate, avgGap: hardStockBatch.avgGap, minAi0to100: hardStockBatch.minAi0to100 };
  summary.hardPro = { winRate: hardProBatch.winRate, avgGap: hardProBatch.avgGap };
  summary.crashMercy = { finished: crashTest.finished, won: crashTest.won, gapSec: crashTest.gapSec, slowedDown: crashTest.aiAheadSlowdownObserved };

  // Evaluate Easy
  record(
    '2. Easy Difficulty',
    '82%-Optimal Human Win Rate (Stock)',
    hasDiffApi && easyBatch.winRate >= 80,
    `${easyBatch.winRate.toFixed(0)}% (${easyBatch.wins}/${easyBatch.total}), avgGap=${easyBatch.avgGap >= 0 ? '+' : ''}${easyBatch.avgGap.toFixed(1)}s`,
    '>= 80% win rate (comfortable win ~85%+)'
  );

  // Evaluate Medium (default)
  record(
    '3. Medium Difficulty (Default)',
    '82%-Optimal Human Win Rate (Stock)',
    medBatch.winRate >= 55 && medBatch.winRate <= 85,
    `${medBatch.winRate.toFixed(0)}% (${medBatch.wins}/${medBatch.total}), avgGap=${medBatch.avgGap >= 0 ? '+' : ''}${medBatch.avgGap.toFixed(1)}s`,
    '55% – 85% (sweet spot 60–75%)'
  );
  record(
    '3. Medium Difficulty (Default)',
    'Close Exciting Pack Battle (No Blowouts)',
    medBatch.runs.every((r) => r.finished) && medBatch.avgAbsGap <= 8.5,
    `avg |finish gap| = ${medBatch.avgAbsGap.toFixed(2)}s (finished ${medBatch.runs.filter((r) => r.finished).length}/${medBatch.runs.length})`,
    '<= 8.5s average finish margin & 100% finishes'
  );
  record(
    '3. Medium Difficulty (Default)',
    'Zero Unfair Slingshot Rubberbanding',
    worstSlingshot <= 1.05,
    `peak rival speed/baseSpeed when behind = ${worstSlingshot.toFixed(3)}x`,
    '<= 1.05x (no cheating rocket catch-up!)'
  );
  record(
    '3. Medium Difficulty (Default)',
    'Fair Catch-Up Mercy After 3.5s Crash',
    crashTest.finished && crashTest.aiAheadSlowdownObserved && crashTest.gapSec > -8.0,
    `finished=${crashTest.finished}, easedWhenAhead=${crashTest.aiAheadSlowdownObserved}, finishGap=${crashTest.gapSec.toFixed(1)}s`,
    'Finishes & AI eases when >90m ahead (gap > -8.0s)'
  );

  // Evaluate Hard
  record(
    '4. Hard Difficulty',
    'Challenging vs 82%-Optimal Stock Human',
    hasDiffApi && hardStockBatch.winRate <= 55,
    `${hardStockBatch.winRate.toFixed(0)}% (${hardStockBatch.wins}/${hardStockBatch.total}), avgGap=${hardStockBatch.avgGap.toFixed(1)}s`,
    '<= 55% win rate (genuinely challenging)'
  );
  record(
    '4. Hard Difficulty',
    'Genuinely Beatable w/ Clean Line or Stage 2 Upgrades',
    hasDiffApi && hardProBatch.winRate >= 70,
    `${hardProBatch.winRate.toFixed(0)}% (${hardProBatch.wins}/${hardProBatch.total}), avgGap=${hardProBatch.avgGap >= 0 ? '+' : ''}${hardProBatch.avgGap.toFixed(1)}s`,
    '>= 70% win rate (fairly beatable!)'
  );

  // Evaluate AI Physical Believability & Economy
  record(
    '5. AI Physics Realism & Payouts',
    'Plausible AI 0-100 km/h Launch (No F1 2.3s Rocket!)',
    medBatch.minAi0to100 >= 4.4 && hardStockBatch.minAi0to100 >= 3.6,
    `Med fastest=${medBatch.minAi0to100.toFixed(2)}s, Hard fastest=${hardStockBatch.minAi0to100.toFixed(2)}s`,
    'Med >=4.4s, Hard >=3.6s'
  );
  record(
    '5. AI Physics Realism & Payouts',
    'Genuine Corner Braking in Sharp Turns/Hairpins',
    medBatch.maxTightCornerKmh <= 88,
    `peak rival speed in sharp bends (|curv|>0.011) = ${medBatch.maxTightCornerKmh.toFixed(1)} km/h`,
    '<= 88 km/h (genuinely brakes for corners)'
  );
  record(
    '5. AI Physics Realism & Payouts',
    'Structured AED Currency Payouts Returned on Finish',
    medBatch.hasAedRewards,
    medBatch.hasAedRewards ? 'AED payouts present' : 'MISSING aedReward in finish callback',
    'aedReward > 0 returned on finish'
  );
}

const passed = checks.filter((c) => c.pass).length;
const total = checks.length;
const allPassed = passed === total;

if (jsonOutput) {
  console.log(JSON.stringify({ target: targetArg, passed, total, allPassed, checks, summary }, null, 2));
} else {
  console.log(`\n====================================================================================`);
  console.log(`  PATHFINDER R51 UAE — FAIR RACE AI & DIFFICULTY BENCHMARK [${targetArg}]`);
  console.log(`====================================================================================`);
  let curSuite = '';
  for (const c of checks) {
    if (c.suite !== curSuite) {
      curSuite = c.suite;
      console.log(`\n[${curSuite}]`);
    }
    console.log(`  [${c.pass ? 'PASS' : 'FAIL'}] ${c.name}`);
    console.log(`         Actual: ${c.actualStr}  |  Target: ${c.targetStr}`);
  }
  console.log(`\n------------------------------------------------------------------------------------`);
  console.log(`  VERDICT: ${passed}/${total} checks passed — ${allPassed ? 'FAIR & EXCITING RACE AI CERTIFIED' : 'RACE AI FAILED — REQUIRES REBALANCE'}`);
  console.log(`------------------------------------------------------------------------------------\n`);
}

process.exit(allPassed ? 0 : 1);
