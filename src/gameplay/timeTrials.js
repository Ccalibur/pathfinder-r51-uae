import * as THREE from 'three';
import * as cityData from '../world/cityData.js';
import * as mountainRegion from '../world/mountainRegion.js';
import { AED_REWARDS, calculateRaceReward } from './upgrades.js';

/**
 * Pathfinder R51 UAE — Race Modes, Time Trials & Fair FSM Racing AI
 *
 * Features:
 *  - Supports ALL Dubai Street Races, Al Hajar Mountain Touge Races (Uphill / Downhill / Reverse / Full Pass),
 *    Grand Runs, and Solo Time Trials seamlessly.
 *  - Clean 5-State Finite State Machine per rival:
 *      LAUNCH -> RACE <-> CORNER_BRAKE / OVERTAKE / RECOVER
 *  - 3 Selectable Race Difficulties ('easy' | 'medium' | 'hard', default 'medium'):
 *      * Physics-based kinematic look-ahead braking envelope (v_safe = sqrt(v_corner^2 + 2*a_brake*d))
 *        so AI genuinely brakes into 90° city corners and Jebel Jais hairpins with glowing brake lights.
 *      * Realistic power-tapered acceleration + mountain grade gravity (no impossible F1 acceleration!).
 *      * Fair player-friendly rubberbanding: eases gently (0.80–0.92x) when far ahead on Easy/Medium so a
 *        single crash never ruins a race; NEVER slingshots above natural pace when behind a clean fast player!
 *  - 4 Distinct UAE Rival Personalities (Apex Technician, Street Charger, Touge Drifter, Gulf Cruiser)
 *    for staggered, authentic pack battles.
 *  - Pure deterministic math exports (buildCoursePath, simulateRaceStep, computeCornerSpeedLimit,
 *    computeRubberbandMultiplier, calculateRacePayout, etc.) runnable headlessly in Node.js benchmarks.
 *  - Crisp PS1-styled low-poly rival cars with THREE.NearestFilter pixel-art liveries, racing numbers,
 *    round 12-segment spinning alloy wheels, dynamic glowing brake lights, spoilers, and Dubai plates.
 *  - Structured AED Dirham payout system returned on race/time-trial completion.
 */

const STORAGE_KEY = 'pathfinder_uae_race_records_v3';
const DIFFICULTY_STORAGE_KEY = 'pathfinder_uae_race_difficulty_v1';

// =========================================================================
// SAFE WORLD / TERRAIN ADAPTERS (Works in Browser & Headless Node.js)
// =========================================================================
function queryGroundHeight(x, z) {
  if (typeof mountainRegion.getGroundHeight === 'function') {
    return mountainRegion.getGroundHeight(x, z);
  }
  if (typeof mountainRegion.getTerrainHeight === 'function') {
    return mountainRegion.getTerrainHeight(x, z);
  }
  return 0;
}

const _terrainScratch = { y: 0, nx: 0, ny: 1, nz: 0, onMountainRoad: false, inMountainRegion: false, road: null };

function queryTerrainData(x, z) {
  if (typeof mountainRegion.getTerrainData === 'function') {
    return mountainRegion.getTerrainData(x, z, _terrainScratch);
  }
  if (typeof mountainRegion.getSurfaceInfo === 'function') {
    const info = mountainRegion.getSurfaceInfo(x, z, _terrainScratch);
    if (info) {
      _terrainScratch.y = info.y ?? info.height ?? 0;
      _terrainScratch.nx = info.nx ?? 0;
      _terrainScratch.ny = info.ny ?? 1;
      _terrainScratch.nz = info.nz ?? 0;
      return _terrainScratch;
    }
  }
  _terrainScratch.y = queryGroundHeight(x, z);
  _terrainScratch.nx = 0;
  _terrainScratch.ny = 1;
  _terrainScratch.nz = 0;
  return _terrainScratch;
}

export function getAllCourses() {
  const seen = new Map();
  const sources = [cityData.RACES, cityData.TIME_TRIALS];
  for (const list of sources) {
    if (!Array.isArray(list)) continue;
    for (const c of list) {
      if (c && c.id && !seen.has(c.id)) {
        seen.set(c.id, c);
      }
    }
  }
  return Array.from(seen.values());
}

function safeStorageGet(key) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeStorageSet(key, value) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota / private mode errors
  }
}

// =========================================================================
// TIME & PLACEMENT FORMATTERS
// =========================================================================
export function formatTime(sec) {
  if (sec == null || !isFinite(sec)) return '—';
  const clamped = Math.max(0, sec);
  const mins = Math.floor(clamped / 60);
  const rem = clamped - mins * 60;
  const whole = Math.floor(rem);
  const hundredths = Math.floor((rem - whole) * 100);
  return `${String(mins).padStart(2, '0')}:${String(whole).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}

export function ordinal(n) {
  if (n === 1) return '1ST';
  if (n === 2) return '2ND';
  if (n === 3) return '3RD';
  return `${n}TH`;
}

export function ordinalLower(n) {
  if (n === 1) return '1st';
  if (n === 2) return '2nd';
  if (n === 3) return '3rd';
  return `${n}th`;
}

// =========================================================================
// FINITE STATE MACHINE STATES, DIFFICULTY PRESETS & RIVAL PERSONALITIES
// =========================================================================
export const AI_STATES = Object.freeze({
  LAUNCH: 'LAUNCH',
  RACE: 'RACE',
  CORNER_BRAKE: 'CORNER_BRAKE',
  OVERTAKE: 'OVERTAKE',
  RECOVER: 'RECOVER'
});

export const DEFAULT_DIFFICULTY = 'medium';
export const DIFFICULTY_ORDER = Object.freeze(['easy', 'medium', 'hard']);

/**
 * Calibrated against the 2007 Nissan Pathfinder R51 SE (400 HP stock -> 590 HP Stage 3):
 *  - Easy:   Casual / normal driver wins comfortably (~85%+ win rate), forgiving spacing.
 *  - Medium: Exciting wheel-to-wheel pack battle for a clean stock driver (~60–75% win rate),
 *            fair easing when AI pulls > 90m ahead so one mistake never ruins the race.
 *  - Hard:   Demanding, fast, clean lines — tough in stock R51, very beatable with skill or upgrades!
 *
 * CRITICAL FAIRNESS GUARANTEE:
 *  rubberbandBehindMaxBoost === 1.00 across ALL difficulties -> AI NEVER slingshots past a clean fast player!
 */
export const DIFFICULTY_PRESETS = Object.freeze({
  easy: Object.freeze({
    id: 'easy',
    label: 'Easy',
    description: 'Relaxed rivals with early corner braking and generous recovery margin',
    paceMult: 0.86,
    accelMult: 0.84,
    cornerLatG: 0.78,         // broad sweepers smooth, sharp corners strictly capped
    sharpCornerCapMs: 20.6,   // ~74 km/h max in sharp bends (|curv| >= 0.011)
    brakeDecel: 10.6,         // m/s^2 safe braking decel (brakes earlier!)
    brakeSafetyFactor: 0.74,  // starts braking well ahead of apex
    launchDelayMin: 0.28,
    launchDelayMax: 0.48,
    rubberbandMidStartM: 45,
    rubberbandMidMult: 0.92,
    rubberbandAheadThresholdM: 85,
    rubberbandAheadMaxM: 160,
    rubberbandAheadMinMult: 0.82, // eases down to 0.82x when well ahead
    rubberbandBehindMaxBoost: 1.0, // NEVER slingshot!
    mistakeChancePerSec: 0.038,
    overtakeAggression: 0.55,
    payouts: AED_REWARDS.race.easy,
    timeTrialPayout: AED_REWARDS.timeTrial.completion,
    newBestBonus: AED_REWARDS.raceNewRecordBonus
  }),
  medium: Object.freeze({
    id: 'medium',
    label: 'Medium',
    description: 'Balanced, exciting UAE street & touge pack racing',
    paceMult: 0.965,
    accelMult: 0.97,
    cornerLatG: 0.93,         // fast sweepers, genuine heavy braking for hairpins & 90° corners
    sharpCornerCapMs: 22.8,   // ~82 km/h max in sharp bends (strictly <= 88 km/h!)
    brakeDecel: 12.2,         // m/s^2
    brakeSafetyFactor: 0.78,
    launchDelayMin: 0.17,
    launchDelayMax: 0.31,
    rubberbandMidStartM: 55,
    rubberbandMidMult: 0.92,
    rubberbandAheadThresholdM: 90,
    rubberbandAheadMaxM: 155,
    rubberbandAheadMinMult: 0.84, // 0.84–0.92x gentle easing past 90m ahead
    rubberbandBehindMaxBoost: 1.0, // NEVER slingshot!
    mistakeChancePerSec: 0.015,
    overtakeAggression: 0.78,
    payouts: AED_REWARDS.race.medium,
    timeTrialPayout: AED_REWARDS.timeTrial.completion,
    newBestBonus: AED_REWARDS.raceNewRecordBonus
  }),
  hard: Object.freeze({
    id: 'hard',
    label: 'Hard',
    description: 'Sharp late-braking rivals — clean lines or Garage upgrades recommended',
    paceMult: 1.08,
    accelMult: 1.18,
    cornerLatG: 1.08,         // committed racing pace, still genuinely brakes for tight corners!
    sharpCornerCapMs: 24.4,   // ~88 km/h max in sharp bends
    brakeDecel: 13.8,         // m/s^2
    brakeSafetyFactor: 0.83,
    launchDelayMin: 0.07,
    launchDelayMax: 0.18,
    rubberbandMidStartM: 125,
    rubberbandMidMult: 0.98,
    rubberbandAheadThresholdM: 165,
    rubberbandAheadMaxM: 290,
    rubberbandAheadMinMult: 0.94, // minimal easing only on huge crash gap
    rubberbandBehindMaxBoost: 1.0, // NEVER slingshot!
    mistakeChancePerSec: 0.004,
    overtakeAggression: 0.95,
    payouts: AED_REWARDS.race.hard,
    timeTrialPayout: AED_REWARDS.timeTrial.completion,
    newBestBonus: AED_REWARDS.raceNewRecordBonus
  })
});

export function normalizeDifficulty(level) {
  if (typeof level === 'string') {
    const k = level.trim().toLowerCase();
    if (DIFFICULTY_PRESETS[k]) return k;
  }
  return DEFAULT_DIFFICULTY;
}

export function getDifficultyPreset(level) {
  if (level && typeof level === 'object' && typeof level.paceMult === 'number') {
    return level;
  }
  return DIFFICULTY_PRESETS[normalizeDifficulty(level)];
}

/**
 * 4 Distinct UAE Rival Personalities for exciting, varied pack battles!
 * Staggered pace, cornering courage, braking margin, overtaking style, and visual flair.
 */
export const RIVAL_PERSONALITIES = Object.freeze([
  Object.freeze({
    id: 'street-charger',
    label: 'Street Charger',
    paceOffset: 1.02,       // quickest on long straights
    cornerCourage: 0.98,    // slightly aggressive entry
    brakeMargin: 1.04,      // brakes slightly later
    accelOffset: 1.03,
    launchDelayBias: -0.04,
    preferredLaneBias: -1.1,
    overtakeTendency: 1.0,
    driftStyle: 0.35,
    wingStyle: 'gt-high',
    liveryStyle: 'twin-stripe',
    raceNumber: '07',
    rimStyle: 'te37',
    rimColor: 0xd4a448,
    caliperColor: 0xe62828,
    plateCode: 'A',
    plateNumber: '7070'
  }),
  Object.freeze({
    id: 'apex-tech',
    label: 'Apex Technician',
    paceOffset: 0.99,       // smooth & consistent
    cornerCourage: 1.04,    // hugs the inside apex cleanly
    brakeMargin: 0.96,      // tidy early-smooth braking
    accelOffset: 0.99,
    launchDelayBias: 0.0,
    preferredLaneBias: 0.2,
    overtakeTendency: 0.8,
    driftStyle: 0.18,
    wingStyle: 'sport-wing',
    liveryStyle: 'side-blade',
    raceNumber: '21',
    rimStyle: '5spoke',
    rimColor: 0xcbd4df,
    caliperColor: 0xffa820,
    plateCode: 'R',
    plateNumber: '2188'
  }),
  Object.freeze({
    id: 'touge-drifter',
    label: 'Touge Drift Specialist',
    paceOffset: 0.96,       // mid-pack fighter with great corner exit
    cornerCourage: 1.01,
    brakeMargin: 0.99,
    accelOffset: 0.98,
    launchDelayBias: 0.04,
    preferredLaneBias: 1.25,
    overtakeTendency: 0.88,
    driftStyle: 0.82,       // expressive tail-out mountain cornering!
    wingStyle: 'gt-high',
    liveryStyle: 'touge-slash',
    raceNumber: '86',
    rimStyle: '6spoke',
    rimColor: 0x383e48,
    caliperColor: 0x22d68a,
    plateCode: 'D',
    plateNumber: '8600'
  }),
  Object.freeze({
    id: 'gulf-cruiser',
    label: 'Gulf Super-SUV',
    paceOffset: 0.92,       // muscular mid/rear pack brawler
    cornerCourage: 0.93,    // heavier SUV slows more in tight turns
    brakeMargin: 0.90,
    accelOffset: 0.95,
    launchDelayBias: 0.09,
    preferredLaneBias: -0.35,
    overtakeTendency: 0.65,
    driftStyle: 0.28,
    wingStyle: 'roof-lip',
    liveryStyle: 'gulf-band',
    raceNumber: '44',
    rimStyle: '6spoke',
    rimColor: 0xb8c2ce,
    caliperColor: 0xe62828,
    plateCode: 'M',
    plateNumber: '4404'
  })
]);

export function resolveRivalPersonality(spec, index = 0) {
  if (spec && spec.personality) {
    const found = RIVAL_PERSONALITIES.find((p) => p.id === spec.personality);
    if (found) return found;
  }
  if (spec && spec.kind === 'suv') {
    return RIVAL_PERSONALITIES[3]; // Gulf Super-SUV
  }
  const nameUpper = String(spec?.name || '').toUpperCase();
  if (nameUpper.includes('DRIFT') || nameUpper.includes('TOUGE')) return RIVAL_PERSONALITIES[2];
  if (nameUpper.includes('APEX') || nameUpper.includes('PEARL')) return RIVAL_PERSONALITIES[1];
  if (nameUpper.includes('SUPER') || nameUpper.includes('R35') || nameUpper.includes('DESERT')) {
    return RIVAL_PERSONALITIES[0];
  }
  return RIVAL_PERSONALITIES[index % RIVAL_PERSONALITIES.length];
}

// =========================================================================
// DETERMINISTIC PRNG (For Reproducible Benchmarks & Mistake Rollers)
// =========================================================================
function createSeededRng(seed = 2007051) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// =========================================================================
// PURE DETERMINISTIC COURSE PATH BUILDER & SAMPLER
// =========================================================================

/**
 * Builds a smooth, densely sampled 3D racing path from either a mountain `aiPath`
 * or city road checkpoint anchors.
 *
 * For city 90° street intersections (no `aiPath`), sharp vertices are filleted with
 * realistic ~24m circular/quadratic corner arcs so:
 *  1) AI cars stay cleanly on the UAE boulevard asphalt instead of cutting through skyscrapers.
 *  2) Curvature at 90° corners reflects real urban turning radius (~0.042 rad/m) rather than
 *     being smeared out over 100m, ensuring genuine heavy corner braking!
 */
export function buildCoursePath(course, getGroundHeightFn = queryGroundHeight) {
  const heightAt = typeof getGroundHeightFn === 'function' ? getGroundHeightFn : () => 0;
  let rawPts = [];

  if (course && Array.isArray(course.aiPath) && course.aiPath.length >= 4) {
    rawPts = course.aiPath.map((p) => ({
      x: p.x,
      y: p.y !== undefined ? p.y : heightAt(p.x, p.z),
      z: p.z
    }));
  } else if (course && course.startPos && Array.isArray(course.checkpoints)) {
    const anchors = [
      { x: course.startPos.x, z: course.startPos.z },
      ...course.checkpoints.map((cp) => ({ x: cp.x, z: cp.z }))
    ];

    // Fillet sharp city intersection turns (> 18 deg) with realistic urban corner radius
    const smoothAnchors = [];
    for (let i = 0; i < anchors.length; i++) {
      const curr = anchors[i];
      if (i === 0 || i === anchors.length - 1) {
        smoothAnchors.push(curr);
        continue;
      }
      const prev = anchors[i - 1];
      const next = anchors[i + 1];
      const v1x = curr.x - prev.x;
      const v1z = curr.z - prev.z;
      const v2x = next.x - curr.x;
      const v2z = next.z - curr.z;
      const len1 = Math.hypot(v1x, v1z);
      const len2 = Math.hypot(v2x, v2z);
      if (len1 < 8 || len2 < 8) {
        smoothAnchors.push(curr);
        continue;
      }
      const u1x = v1x / len1;
      const u1z = v1z / len1;
      const u2x = v2x / len2;
      const u2z = v2z / len2;
      const dot = Math.max(-1, Math.min(1, u1x * u2x + u1z * u2z));
      const turnAngle = Math.acos(dot);

      if (turnAngle > 0.32) {
        // Realistic urban boulevard corner fillet (R ~ 24m)
        const filletDist = Math.min(26, len1 * 0.34, len2 * 0.34);
        const pIn = { x: curr.x - u1x * filletDist, z: curr.z - u1z * filletDist };
        const pOut = { x: curr.x + u2x * filletDist, z: curr.z + u2z * filletDist };
        const arcSteps = 7;
        for (let k = 0; k <= arcSteps; k++) {
          const t = k / arcSteps;
          const omt = 1 - t;
          // Quadratic Bezier tangent to both roads at pIn & pOut
          const bx = omt * omt * pIn.x + 2 * omt * t * curr.x + t * t * pOut.x;
          const bz = omt * omt * pIn.z + 2 * omt * t * curr.z + t * t * pOut.z;
          smoothAnchors.push({ x: bx, z: bz });
        }
      } else {
        smoothAnchors.push(curr);
      }
    }

    // Uniformly resample segments at ~8m intervals for accurate curvature & smooth AI steering
    for (let i = 0; i < smoothAnchors.length - 1; i++) {
      const a = smoothAnchors[i];
      const b = smoothAnchors[i + 1];
      const dist = Math.hypot(b.x - a.x, b.z - a.z);
      if (dist < 0.25) continue;
      const steps = Math.max(1, Math.round(dist / 8));
      for (let k = 0; k < steps; k++) {
        const t = k / steps;
        const x = a.x + (b.x - a.x) * t;
        const z = a.z + (b.z - a.z) * t;
        rawPts.push({ x, y: heightAt(x, z), z });
      }
    }
    const last = smoothAnchors[smoothAnchors.length - 1];
    rawPts.push({ x: last.x, y: heightAt(last.x, last.z), z: last.z });
  }

  if (rawPts.length === 0) {
    return { path: [], totalLen: 1 };
  }

  const path = [];
  let s = 0;
  for (let i = 0; i < rawPts.length; i++) {
    const p = rawPts[i];
    const prev = rawPts[Math.max(0, i - 1)];
    const next = rawPts[Math.min(rawPts.length - 1, i + 1)];
    if (i > 0) s += Math.hypot(p.x - prev.x, p.z - prev.z);

    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const dz = next.z - prev.z;
    const lenH = Math.hypot(dx, dz) || 1;
    const tx = dx / lenH;
    const tz = dz / lenH;

    path.push({
      x: p.x,
      y: p.y,
      z: p.z,
      s,
      tx,
      tz,
      rx: -tz,
      rz: tx,
      yaw: Math.atan2(tx, tz),
      slopeY: dy / lenH,
      curv: 0
    });
  }

  // Compute local signed curvature over a short ~18-24m chord window so sharp 90° corners
  // and mountain hairpins preserve their true peak curvature!
  for (let i = 0; i < path.length; i++) {
    const aIdx = Math.max(0, i - 2);
    const bIdx = Math.min(path.length - 1, i + 2);
    const a = path[aIdx];
    const b = path[bIdx];
    const dYaw = Math.atan2(Math.sin(b.yaw - a.yaw), Math.cos(b.yaw - a.yaw));
    const ds = Math.max(1.0, b.s - a.s);
    path[i].curv = dYaw / ds;
  }

  return { path, totalLen: Math.max(1, s) };
}

/**
 * O(log N) arc-length path sampler. Accepts optional `out` object for zero-GC hot loops!
 */
export function sampleCoursePathAtS(path, totalLen, targetS, out = null) {
  const res = out || { x: 0, y: 0, z: 0, yaw: 0, rx: 1, rz: 0, tx: 0, tz: 1, curv: 0, slopeY: 0, s: 0 };
  if (!path || path.length === 0) {
    res.x = 0; res.y = 0; res.z = 0; res.yaw = 0;
    res.rx = 1; res.rz = 0; res.tx = 0; res.tz = 1;
    res.curv = 0; res.slopeY = 0; res.s = 0;
    return res;
  }
  const clamped = Math.max(0, Math.min(totalLen, targetS));
  let lo = 0;
  let hi = path.length - 1;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (path[mid].s <= clamped) lo = mid;
    else hi = mid;
  }
  const a = path[lo];
  const b = path[hi];
  const seg = Math.max(0.001, b.s - a.s);
  const t = Math.max(0, Math.min(1, (clamped - a.s) / seg));

  const tx = a.tx + (b.tx - a.tx) * t;
  const tz = a.tz + (b.tz - a.tz) * t;
  const tLen = Math.hypot(tx, tz) || 1;
  const ntx = tx / tLen;
  const ntz = tz / tLen;

  res.x = a.x + (b.x - a.x) * t;
  res.y = a.y + (b.y - a.y) * t;
  res.z = a.z + (b.z - a.z) * t;
  res.tx = ntx;
  res.tz = ntz;
  res.rx = -ntz;
  res.rz = ntx;
  res.yaw = Math.atan2(ntx, ntz);
  res.curv = a.curv + (b.curv - a.curv) * t;
  res.slopeY = (a.slopeY || 0) + ((b.slopeY || 0) - (a.slopeY || 0)) * t;
  res.s = clamped;
  return res;
}

// =========================================================================
// PURE DETERMINISTIC AI MATH HELPERS (Testable in Node.js Benchmarks!)
// =========================================================================

/**
 * Pure physics corner speed cap: v = sqrt(a_lat_max / |curv|),
 * with progressive sharp-turn / hairpin caution when |curv| >= 0.0095 so AI genuinely brakes
 * deeply for 90° Dubai intersections and blind Jebel Jais hairpins (never cheating turns!).
 */
export function computeCornerSpeedLimit(
  curvAbs,
  latAccelMax,
  minCornerSpeed = 11.5,
  sharpCornerCapMs = 23.2
) {
  if (curvAbs <= 0.0020) return Infinity;
  let vLimit = Math.sqrt(Math.max(2.0, latAccelMax) / curvAbs);
  // Smooth sharp-corner / hairpin caution cap (engages cleanly approaching |curv| >= 0.011)
  if (curvAbs > 0.0100) {
    const tightFrac = Math.min(1, (curvAbs - 0.0100) / 0.0012);
    // Further scales down for ultra-tight 90° urban turns (curv ~ 0.035..0.05)
    const ultraScale = curvAbs > 0.0145 ? Math.sqrt(0.0145 / curvAbs) : 1.0;
    const capAtCurv = sharpCornerCapMs * ultraScale;
    vLimit = vLimit * (1 - tightFrac) + Math.min(vLimit, capAtCurv) * tightFrac;
  }
  return Math.max(minCornerSpeed, vLimit);
}

const _lookScratch = { x: 0, y: 0, z: 0, yaw: 0, rx: 1, rz: 0, tx: 0, tz: 1, curv: 0, slopeY: 0, s: 0 };

/**
 * Physics-based kinematic look-ahead braking envelope:
 * Scans current position (d = 0) through `lookAheadMax` (default 152m) and computes the exact
 * maximum safe speed right now to smoothly decelerate down to each upcoming corner's speed limit:
 *   v_safe(d) = sqrt(v_corner(d)^2 + 2 * a_brake_safe * d)
 */
export function computeLookAheadSpeedLimit(
  path,
  totalLen,
  s,
  latAccelMax,
  brakeDecel,
  lookAheadMax = 152,
  brakeSafetyFactor = 0.80,
  sharpCornerCapMs = 23.2
) {
  let safeSpeed = Infinity;
  let peakCurv = 0;
  let nearestCornerDist = Infinity;

  // Dense near-field + far-field look-ahead (includes d = 0 so car never enters a hairpin hot!)
  const distances = [0, 4, 9, 15, 22, 30, 40, 52, 66, 82, 100, 122, 148];
  for (let k = 0; k < distances.length; k++) {
    const d = distances[k];
    if (d > lookAheadMax) break;
    if (s + d > totalLen) break;

    sampleCoursePathAtS(path, totalLen, s + d, _lookScratch);
    const c = Math.abs(_lookScratch.curv);
    if (c > peakCurv) peakCurv = c;
    if (c <= 0.0020) continue;

    const vCorner = computeCornerSpeedLimit(c, latAccelMax, 11.5, sharpCornerCapMs);
    if (d === 0) {
      if (vCorner < safeSpeed) {
        safeSpeed = vCorner;
        nearestCornerDist = 0;
      }
      continue;
    }

    // Downhill slopes modestly reduce net braking deceleration -> brake slightly earlier
    const downhillPenalty = Math.max(0, -_lookScratch.slopeY) * 9.81 * 0.25;
    const effectiveBrake = Math.max(5.5, brakeDecel * brakeSafetyFactor - downhillPenalty);
    // Start braking 2.5m early as a buffer so speed is ALREADY settled upon entering sharp bends!
    const brakingDist = Math.max(0, d - 2.5);
    const vEntry = Math.sqrt(vCorner * vCorner + 2.0 * effectiveBrake * brakingDist);
    if (vEntry < safeSpeed) {
      safeSpeed = vEntry;
      nearestCornerDist = d;
    }
  }

  return { safeSpeed, peakCurv, nearestCornerDist };
}

/**
 * Fair player-friendly rubberbanding multiplier:
 *  - gapM = rivalS - playerS (> 0 means AI is AHEAD of player, < 0 means AI is BEHIND).
 *  - When AI pulls far ahead (e.g. > 90m on Easy/Medium), gently eases throttle down to 0.82–0.92x
 *    so a single crash doesn't ruin the race.
 *  - When AI is behind a clean fast player (gapM <= 0), NEVER boosts past 1.0x!
 */
export function computeRubberbandMultiplier(gapM, difficulty = DEFAULT_DIFFICULTY) {
  const cfg = getDifficultyPreset(difficulty);

  // Strictly NO unfair slingshot when AI is behind the player!
  if (gapM <= 0) {
    return Math.min(1.0, cfg.rubberbandBehindMaxBoost ?? 1.0);
  }

  // Gentle mid-lead ease before main threshold
  if (gapM < cfg.rubberbandAheadThresholdM) {
    if (gapM <= cfg.rubberbandMidStartM) return 1.0;
    const t =
      (gapM - cfg.rubberbandMidStartM) /
      Math.max(1, cfg.rubberbandAheadThresholdM - cfg.rubberbandMidStartM);
    return 1.0 - t * (1.0 - cfg.rubberbandMidMult);
  }

  // Beyond threshold (e.g. > 90m ahead on Medium): ease cleanly down to rubberbandAheadMinMult
  const t = Math.min(
    1,
    (gapM - cfg.rubberbandAheadThresholdM) /
      Math.max(1, cfg.rubberbandAheadMaxM - cfg.rubberbandAheadThresholdM)
  );
  return cfg.rubberbandMidMult + (cfg.rubberbandAheadMinMult - cfg.rubberbandMidMult) * t;
}

/**
 * Realistic speed-tapered acceleration & mountain slope gravity model for AI rivals.
 * Mirrors the real power-to-weight envelope of tuned UAE street coupes & super-SUVs
 * instead of the old impossible 12 m/s^2 F1 acceleration!
 */
export function computeRivalAcceleration(
  speedMs,
  targetSpeedMs,
  slopeY = 0,
  difficulty = DEFAULT_DIFFICULTY,
  rivalSpec = null,
  aiState = AI_STATES.RACE
) {
  const cfg = getDifficultyPreset(difficulty);
  const isSuv = rivalSpec?.kind === 'suv';
  const skill = rivalSpec?.skill ?? 0.92;
  const personality = rivalSpec?.personalityObj || resolveRivalPersonality(rivalSpec, 0);

  // Braking path
  if (targetSpeedMs < speedMs - 0.15) {
    const brakeRate = cfg.brakeDecel * (isSuv ? 0.92 : 1.0) * (personality.brakeMargin || 1.0);
    // Downhill slightly reduces net braking deceleration; uphill helps slow down
    const slopeAssist = Math.max(-0.20, Math.min(0.20, slopeY)) * 9.81 * 0.55;
    return -Math.max(5.0, brakeRate + slopeAssist);
  }

  // Realistic launch & power-curve acceleration (tapers smoothly with speed like real HP = F * v!)
  // Calibrated for ~4.8-5.3s 0-100 on Medium, ~3.9-4.3s on Hard, ~5.8-6.4s on Easy!
  const baseLaunchAccel =
    (isSuv ? 6.05 : 6.75) *
    cfg.accelMult *
    (0.72 + 0.28 * skill) *
    (personality.accelOffset || 1.0);
  const powerTaper = 1.0 / (1.0 + Math.max(0, speedMs - 17.5) * 0.024);
  let accel = baseLaunchAccel * powerTaper;

  // Real mountain grade gravity effect (rivals work harder climbing 148m to Jebel Jais!)
  const gradeGravity = -9.81 * Math.max(-0.20, Math.min(0.20, slopeY)) * 0.68;
  accel += gradeGravity;

  if (aiState === AI_STATES.LAUNCH) {
    // Realistic traction modulation off the line (no instant launch warp!)
    accel *= 0.90;
  } else if (aiState === AI_STATES.RECOVER) {
    accel *= 0.66;
  }

  // Ensure rival can always climb steep slopes at low speed
  return Math.max(1.35, accel);
}

/**
 * Pure factory creating a deterministic headless AI rival state object.
 * Used both in live 3D races (paired with `rig`) and in headless Node.js benchmarks.
 */
export function createRivalState(
  spec,
  index,
  totalRivals,
  path,
  totalLen,
  difficulty = DEFAULT_DIFFICULTY,
  rng = null
) {
  const cfg = getDifficultyPreset(difficulty);
  const personality = resolveRivalPersonality(spec, index);
  const rand = typeof rng === 'function' ? rng : createSeededRng(1009 + index * 7919);

  const isDuel = totalRivals === 1;
  // Fair, clean open-lane starting grid (NEVER blocks player's launch lane at s=0..+2.8m!):
  //  - 1v1 Touge Duel: side-by-side at s = 0.5m (rival left -2.7m, player right +2.7m)
  //  - 4-car Pack:     Player has a clean launch corridor on the right (+2.8m, s = 0.0m)!
  //                    Rival 0: left-front   (-2.8m, s = 4.5m)
  //                    Rival 1: left-ahead   (-0.5m, s = 11.0m) -> clear of player's +2.8m lane!
  //                    Rival 2: left-beside  (-2.8m, s = -1.5m) -> clean side-by-side pack launch!
  let gridS = 0.5;
  let laneOff = -2.7;
  if (!isDuel) {
    if (index === 0) {
      gridS = 4.5;
      laneOff = -2.8;
    } else if (index === 1) {
      gridS = 11.0;
      laneOff = -1.0;
    } else if (index === 2) {
      gridS = -1.0;
      laneOff = -2.8;
    } else {
      gridS = 5.0 + index * 5.5;
      laneOff = index % 2 === 0 ? -2.8 : -0.6;
    }
  }

  const sp = sampleCoursePathAtS(path, totalLen, gridS);
  const rx = sp.x + sp.rx * laneOff;
  const rz = sp.z + sp.rz * laneOff;
  const ry = sp.y;

  const launchJitter = cfg.launchDelayMin + rand() * (cfg.launchDelayMax - cfg.launchDelayMin);
  const launchDelay = Math.max(0.06, launchJitter + (personality.launchDelayBias || 0));

  const enrichedSpec = {
    ...spec,
    baseSpeed: spec?.baseSpeed ?? 44,
    skill: spec?.skill ?? 0.92,
    kind: spec?.kind || 'coupe',
    personality: personality.id,
    personalityObj: personality
  };

  return {
    id: `rival_${index}`,
    index,
    spec: enrichedSpec,
    personality,
    rig: null,

    // Finite State Machine
    aiState: AI_STATES.LAUNCH,
    stateTimer: 0,
    launchDelay,
    recoverTimer: 0,
    overtakeTimer: 0,
    overtakeDir: 0,
    mistakeCooldown: 4.0 + rand() * 5.0,

    // Kinematics along path & world coordinates
    s: gridS,
    startLaneOffset: laneOff,
    speed: 0,
    targetSpeed: 0,
    rubberbandMult: 1.0,
    laneOffset: laneOff,
    targetLaneOffset: laneOff,
    x: rx,
    y: ry,
    z: rz,
    vx: 0,
    vz: 0,
    yaw: sp.yaw,
    driftVisualYaw: 0,
    pitch: 0,
    roll: 0,
    braking: false,
    finished: false,
    finishTime: null
  };
}

const _stepSample = { x: 0, y: 0, z: 0, yaw: 0, rx: 1, rz: 0, tx: 0, tz: 1, curv: 0, slopeY: 0, s: 0 };

/**
 * Pure deterministic single-step FSM update for ALL rivals in a race.
 * Callable directly in Node.js benchmarks (`tests/aiRaceBenchmark.mjs`) and by `TimeTrialManager.update()`.
 *
 * @param {Array} rivals - Array of rival state objects created via createRivalState()
 * @param {Object} playerState - { s, speed, laneOffset?, x?, z? }
 * @param {Array} path - Polyline from buildCoursePath()
 * @param {number} totalLen - Total course length in meters
 * @param {number} dt - Fixed timestep in seconds (e.g. 1/60)
 * @param {string|Object} difficulty - 'easy' | 'medium' | 'hard' or preset object
 * @param {Object} [opts] - { elapsed, enableMistakes, rng, getTerrainDataFn, roadHalfWidth }
 */
export function simulateRaceStep(
  rivals,
  playerState,
  path,
  totalLen,
  dt,
  difficulty = DEFAULT_DIFFICULTY,
  opts = {}
) {
  const clampedDt = Math.max(0.0001, Math.min(0.05, dt));
  const cfg = getDifficultyPreset(difficulty);
  const playerS = playerState?.s ?? 0;
  const playerSpeed = playerState?.speed ?? 0;
  const playerLane = playerState?.laneOffset ?? 0;
  const elapsed = opts.elapsed ?? 0;
  const enableMistakes = opts.enableMistakes !== false;
  const maxLane = opts.roadHalfWidth ? Math.max(2.6, opts.roadHalfWidth - 2.3) : 4.3;
  const rand = typeof opts.rng === 'function' ? opts.rng : null;

  let maxRubberbandApplied = 0;

  for (let i = 0; i < rivals.length; i++) {
    const rv = rivals[i];
    const p = rv.personality || resolveRivalPersonality(rv.spec, i);
    rv.stateTimer += clampedDt;

    if (rv.finished) {
      rv.aiState = AI_STATES.RACE;
      rv.braking = rv.speed > 2.0;
      rv.speed = Math.max(0, rv.speed - clampedDt * 12.5);
      rv.targetSpeed = 0;
      rv.rubberbandMult = 1.0;
    } else {
      sampleCoursePathAtS(path, totalLen, rv.s, _stepSample);
      const curSlopeY = _stepSample.slopeY || 0;
      const curCurv = _stepSample.curv || 0;

      // 1. Compute base natural straight-line speed cap (NEVER inflated by slingshot!)
      const naturalBaseSpeed =
        rv.spec.baseSpeed * cfg.paceMult * (p.paceOffset || 1.0);

      // 2. Compute look-ahead kinematic corner speed envelope
      const latAccelMax =
        cfg.cornerLatG * 9.81 * (p.cornerCourage || 1.0) * (rv.spec.kind === 'suv' ? 0.94 : 1.0);
      const sharpCap =
        (cfg.sharpCornerCapMs || 22.8) * (rv.spec.kind === 'suv' ? 0.95 : 1.0);
      const look = computeLookAheadSpeedLimit(
        path,
        totalLen,
        rv.s,
        latAccelMax,
        cfg.brakeDecel * (p.brakeMargin || 1.0),
        152,
        cfg.brakeSafetyFactor,
        sharpCap
      );

      // 3. Fair player-friendly rubberbanding (eases gently when far ahead, NEVER > 1.0 when behind!)
      const gapM = rv.s - playerS;
      const rbMult = computeRubberbandMultiplier(gapM, cfg);
      rv.rubberbandMult = rbMult;
      if (rbMult > maxRubberbandApplied) maxRubberbandApplied = rbMult;

      // 4. Detect blocking vehicle directly ahead (another rival OR player) for clean OVERTAKE state
      let blockedAhead = false;
      let blockerLane = 0;
      let blockerSpeed = Infinity;

      // Check player ahead
      const distToPlayer = playerS - rv.s;
      if (distToPlayer > 3.5 && distToPlayer < 26 && Math.abs(playerLane - rv.laneOffset) < 2.85) {
        if (rv.speed > playerSpeed + 0.8) {
          blockedAhead = true;
          blockerLane = playerLane;
          blockerSpeed = Math.min(blockerSpeed, playerSpeed);
        }
      }
      // Check other rivals ahead
      for (let j = 0; j < rivals.length; j++) {
        if (j === i || rivals[j].finished) continue;
        const other = rivals[j];
        const distOther = other.s - rv.s;
        if (distOther > 3.5 && distOther < 24 && Math.abs(other.laneOffset - rv.laneOffset) < 2.75) {
          if (rv.speed > other.speed + 0.6) {
            blockedAhead = true;
            blockerLane = other.laneOffset;
            blockerSpeed = Math.min(blockerSpeed, other.speed);
          }
        }
      }

      // 5. Occasional natural human-like micro-mistake (small wide exit / brief hesitation on Easy/Medium)
      if (enableMistakes && rv.aiState === AI_STATES.RACE && rv.mistakeCooldown > 0) {
        rv.mistakeCooldown -= clampedDt;
      }
      if (
        enableMistakes &&
        rv.aiState === AI_STATES.RACE &&
        rv.mistakeCooldown <= 0 &&
        rv.speed > 18 &&
        Math.abs(curCurv) > 0.0055
      ) {
        const roll = rand ? rand() : ((Math.sin(elapsed * 13.7 + i * 4.3) + 1) * 0.5);
        if (roll < cfg.mistakeChancePerSec * clampedDt * 8.0) {
          rv.aiState = AI_STATES.RECOVER;
          rv.stateTimer = 0;
          rv.recoverTimer = 0.75 + (cfg.id === 'easy' ? 0.55 : 0.25);
          rv.mistakeCooldown = 7.5;
          // Slightly drifts wide on exit
          rv.targetLaneOffset = Math.max(-maxLane, Math.min(maxLane, rv.laneOffset + (curCurv > 0 ? 1.5 : -1.5)));
        }
      }

      // 6. Finite State Machine Transitions & State Behaviors
      // When AI eases gently ahead of a crashed player (rbMult < 1), ease corner exit speed proportionally too
      const cornerEaseMult = rbMult < 1.0 ? 0.55 + 0.45 * rbMult : 1.0;
      const cornerTarget = look.safeSpeed * cornerEaseMult;
      const straightTarget = naturalBaseSpeed * rbMult;
      let targetSpeed = Math.min(straightTarget, cornerTarget);
      const activelyCornerBraking =
        cornerTarget < rv.speed - 0.08 && cornerTarget < straightTarget - 0.4 && rv.speed > 10.5;

      if (rv.recoverTimer > 0) {
        rv.aiState = AI_STATES.RECOVER;
      }

      switch (rv.aiState) {
        case AI_STATES.LAUNCH: {
          if (rv.launchDelay > 0) {
            rv.launchDelay = Math.max(0, rv.launchDelay - clampedDt);
            targetSpeed = 0;
          } else if (rv.stateTimer > 1.55 || rv.speed > 15.0) {
            rv.aiState = AI_STATES.RACE;
            rv.stateTimer = 0;
          }
          break;
        }

        case AI_STATES.RECOVER: {
          rv.recoverTimer = Math.max(0, rv.recoverTimer - clampedDt);
          // Ease pace smoothly while recovering line
          targetSpeed = Math.min(targetSpeed, naturalBaseSpeed * 0.70);
          if (rv.recoverTimer <= 0 && Math.abs(rv.laneOffset) <= maxLane + 0.15) {
            rv.aiState = AI_STATES.RACE;
            rv.stateTimer = 0;
          }
          break;
        }

        case AI_STATES.CORNER_BRAKE: {
          const stillBraking = activelyCornerBraking || (Math.abs(curCurv) > 0.010 && cornerTarget < rv.speed + 0.4);
          if (!stillBraking && rv.stateTimer > 0.18) {
            rv.aiState = AI_STATES.RACE;
            rv.stateTimer = 0;
          }
          break;
        }

        case AI_STATES.OVERTAKE: {
          rv.overtakeTimer = Math.max(0, rv.overtakeTimer - clampedDt);
          // Politely abort overtake and brake if a tight corner arrives!
          if (activelyCornerBraking || look.peakCurv > 0.011) {
            rv.aiState = AI_STATES.CORNER_BRAKE;
            rv.stateTimer = 0;
            rv.overtakeTimer = 0;
          } else if (rv.overtakeTimer <= 0 && !blockedAhead) {
            rv.aiState = AI_STATES.RACE;
            rv.stateTimer = 0;
          } else {
            // Clean committed overtake strictly within natural pace (NEVER exceeding naturalBaseSpeed!)
            targetSpeed = Math.min(naturalBaseSpeed * Math.min(1.0, rbMult + 0.02), cornerTarget);
          }
          break;
        }

        case AI_STATES.RACE:
        default: {
          if (activelyCornerBraking) {
            rv.aiState = AI_STATES.CORNER_BRAKE;
            rv.stateTimer = 0;
          } else if (blockedAhead && look.peakCurv < 0.0095) {
            rv.aiState = AI_STATES.OVERTAKE;
            rv.stateTimer = 0;
            rv.overtakeTimer = 1.65;
            // Pick the wider open side of the asphalt to pass cleanly
            const spaceRight = maxLane - blockerLane;
            const spaceLeft = blockerLane - -maxLane;
            rv.overtakeDir = spaceRight >= spaceLeft ? 1 : -1;
          }
          break;
        }
      }

      // If blocked and unable to overtake (e.g. inside a hairpin), gently match blocker speed instead of ghosting through!
      if (blockedAhead && rv.aiState === AI_STATES.CORNER_BRAKE) {
        targetSpeed = Math.min(targetSpeed, Math.max(8, blockerSpeed + 1.0));
      }

      rv.targetSpeed = targetSpeed;
      rv.braking = rv.aiState === AI_STATES.CORNER_BRAKE || targetSpeed < rv.speed - 0.15;

      // 7. Integrate longitudinal speed with realistic acceleration / braking
      let accel = computeRivalAcceleration(rv.speed, targetSpeed, curSlopeY, cfg, rv.spec, rv.aiState);
      if (accel > 0 && rbMult < 1.0) {
        // Gentle throttle lift when easing ahead of a crashed player (never affects braking!)
        accel *= rbMult;
      }
      if (accel >= 0) {
        rv.speed = Math.min(targetSpeed, rv.speed + accel * clampedDt);
      } else {
        rv.speed = Math.max(targetSpeed, Math.max(0, rv.speed + accel * clampedDt));
      }

      // 8. Advance arc-length s & check finish
      rv.s += rv.speed * clampedDt;
      if (!rv.finished && rv.s >= totalLen - 6) {
        rv.finished = true;
        rv.finishTime = elapsed;
      }

      // 9. Compute smooth lateral racing line (launch discipline, apex seeking, overtaking, clean player avoidance!)
      sampleCoursePathAtS(path, totalLen, rv.s, _stepSample);
      const apexBias = Math.max(-2.4, Math.min(2.4, -_stepSample.curv * 145));
      const packSpread = (i - (rivals.length - 1) * 0.5) * 1.25 + (p.preferredLaneBias || 0) * 0.40;

      if (elapsed < 3.2 || rv.aiState === AI_STATES.LAUNCH) {
        // Hold clean starting lane off the line so rivals NEVER swerve sideways into the player!
        rv.targetLaneOffset = rv.startLaneOffset ?? rv.laneOffset;
      } else if (rv.aiState === AI_STATES.OVERTAKE) {
        const passTarget = blockerLane + rv.overtakeDir * 3.2;
        rv.targetLaneOffset = Math.max(-maxLane, Math.min(maxLane, passTarget));
      } else if (rv.aiState === AI_STATES.RECOVER) {
        rv.targetLaneOffset = Math.max(-maxLane, Math.min(maxLane, packSpread * 0.5));
      } else {
        rv.targetLaneOffset = Math.max(-maxLane, Math.min(maxLane, apexBias + packSpread));
      }

      // Clean racing etiquette: when wheel-to-wheel alongside the player, leave >= 3.4m lateral space!
      if (Math.abs(rv.s - playerS) < 9.5) {
        const latDiff = rv.targetLaneOffset - playerLane;
        const minClearance = 3.4;
        if (Math.abs(latDiff) < minClearance) {
          const pushSign = (rv.laneOffset - playerLane) >= 0 ? 1 : -1;
          rv.targetLaneOffset = Math.max(-maxLane, Math.min(maxLane, playerLane + pushSign * minClearance));
        }
      }

      const latShiftRate = rv.aiState === AI_STATES.OVERTAKE ? 3.4 : rv.aiState === AI_STATES.RECOVER ? 2.0 : 2.3;
      rv.laneOffset += (rv.targetLaneOffset - rv.laneOffset) * Math.min(1, clampedDt * latShiftRate);
      rv.laneOffset = Math.max(-maxLane, Math.min(maxLane, rv.laneOffset));
    }

    // 10. Update world coordinates, velocity, heading & optional terrain elevation
    const prevX = rv.x;
    const prevZ = rv.z;
    sampleCoursePathAtS(path, totalLen, rv.s, _stepSample);
    rv.x = _stepSample.x + _stepSample.rx * rv.laneOffset;
    rv.z = _stepSample.z + _stepSample.rz * rv.laneOffset;

    let nx = 0;
    let ny = 1;
    let nz = 0;
    if (typeof opts.getTerrainDataFn === 'function') {
      const td = opts.getTerrainDataFn(rv.x, rv.z);
      rv.y = td ? td.y : _stepSample.y;
      nx = td?.nx ?? 0;
      ny = td?.ny ?? 1;
      nz = td?.nz ?? 0;
    } else {
      rv.y = _stepSample.y;
    }

    rv.vx = clampedDt > 0.0005 ? (rv.x - prevX) / clampedDt : 0;
    rv.vz = clampedDt > 0.0005 ? (rv.z - prevZ) / clampedDt : 0;

    // Expressive slight tail-out drift visual yaw for touge specialists in sharp bends!
    const targetDriftYaw =
      !rv.finished && rv.speed > 14 && Math.abs(_stepSample.curv) > 0.006
        ? Math.max(-0.22, Math.min(0.22, _stepSample.curv * rv.speed * 0.22 * (p.driftStyle || 0.25)))
        : 0;
    rv.driftVisualYaw += (targetDriftYaw - rv.driftVisualYaw) * Math.min(1, clampedDt * 6);

    const desiredYaw = _stepSample.yaw + rv.driftVisualYaw;
    const dYaw = Math.atan2(Math.sin(desiredYaw - rv.yaw), Math.cos(desiredYaw - rv.yaw));
    rv.yaw += dYaw * Math.min(1, clampedDt * 10);

    const fX = Math.sin(rv.yaw);
    const fZ = Math.cos(rv.yaw);
    const lX = Math.cos(rv.yaw);
    const lZ = -Math.sin(rv.yaw);
    const slopeUp = -(fX * nx + fZ * nz) / Math.max(0.25, ny);
    const slopeLeft = -(lX * nx + lZ * nz) / Math.max(0.25, ny);
    const brakeNoseDive = rv.braking ? 0.036 : rv.speed > 2 && rv.targetSpeed > rv.speed + 2 ? -0.022 : 0;
    const targetPitch = -Math.atan(Math.max(-0.4, Math.min(0.4, slopeUp))) + brakeNoseDive;
    const targetRoll =
      Math.atan(Math.max(-0.4, Math.min(0.4, slopeLeft))) - _stepSample.curv * rv.speed * 0.075;
    rv.pitch += (targetPitch - rv.pitch) * Math.min(1, clampedDt * 10);
    rv.roll += (targetRoll - rv.roll) * Math.min(1, clampedDt * 10);
  }

  if (opts.returnTelemetry) {
    let playerPosition = 1;
    const activeStates = [];
    for (let i = 0; i < rivals.length; i++) {
      if (rivals[i].finished || rivals[i].s > playerS) playerPosition++;
      activeStates.push(rivals[i].aiState);
    }
    return {
      playerPosition,
      maxRubberbandApplied,
      activeStates
    };
  }
  return null;
}

// =========================================================================
// AED CURRENCY PAYOUT CALCULATOR (Aligned with Upgrades Economy!)
// =========================================================================

/**
 * Computes structured AED race/time-trial rewards based on placement, difficulty,
 * course length, and new record bonus.
 */
export function calculateRacePayout({
  course = null,
  position = 1,
  totalRacers = 4,
  difficulty = DEFAULT_DIFFICULTY,
  isNewBest = false,
  isTimeTrial = false
} = {}) {
  const diffKey = normalizeDifficulty(difficulty);
  const clampedPos = Math.max(1, Math.min(4, Math.round(position || 1)));
  const solo = isTimeTrial || totalRacers <= 1;

  // Delegate directly to upgrades.js single source of truth!
  const econ = calculateRaceReward({
    mode: solo ? 'timeTrial' : 'race',
    difficulty: diffKey,
    placement: clampedPos,
    isNewBest: !!isNewBest
  });

  // Modest endurance bonus (+15%) for full-mountain multi-sector events (>= 12 checkpoints)
  const cpCount = course?.checkpoints?.length || 0;
  const lengthBonus = cpCount >= 12 ? Math.round((econ.baseReward * 0.15) / 100) * 100 : 0;
  const baseReward = econ.baseReward + lengthBonus;
  const newBestBonus = econ.recordBonus;
  const aedReward = baseReward + newBestBonus;

  return {
    aedReward,
    baseReward,
    newBestBonus,
    lengthBonus,
    position: clampedPos,
    placement: ordinalLower(clampedPos),
    difficulty: diffKey,
    isNewBest: !!isNewBest,
    isTimeTrial: solo,
    breakdown: econ.breakdown
  };
}

export function getCoursePayoutPreview(course, difficulty = DEFAULT_DIFFICULTY, position = 1) {
  const totalRacers = (course?.rivals?.length || 0) + 1;
  return calculateRacePayout({
    course,
    position,
    totalRacers,
    difficulty,
    isNewBest: false,
    isTimeTrial: totalRacers <= 1
  });
}

// =========================================================================
// PS1-STYLED PROCEDURAL PIXEL-ART RIVAL TEXTURES (THREE.NearestFilter)
// =========================================================================
const RIVAL_TEX_CACHE = {};

function hasCanvasDOM() {
  return typeof document !== 'undefined' && typeof document.createElement === 'function';
}

function makePixelCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (ctx) ctx.imageSmoothingEnabled = false;
  return { c, ctx };
}

function finalizePS1Texture(canvas, { repeatX = 1, repeatY = 1, clamp = true } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.anisotropy = 1;
  tex.colorSpace = THREE.SRGBColorSpace;
  if (clamp) {
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
  } else {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  tex.needsUpdate = true;
  return tex;
}

function getCachedRivalTex(key, builder) {
  if (!hasCanvasDOM()) return null;
  if (!RIVAL_TEX_CACHE[key]) {
    RIVAL_TEX_CACHE[key] = builder();
  }
  return RIVAL_TEX_CACHE[key];
}

function hexToCss(hex) {
  if (typeof hex === 'string') return hex;
  return '#' + (hex & 0xffffff).toString(16).padStart(6, '0');
}

function getRivalHeadlampTex(kind) {
  return getCachedRivalTex(`r_hl_${kind}`, () => {
    const { c, ctx } = makePixelCanvas(48, 24);
    ctx.fillStyle = '#12161c';
    ctx.fillRect(0, 0, 48, 24);
    ctx.fillStyle = '#252c36';
    ctx.fillRect(2, 2, 44, 20);

    if (kind === 'suv') {
      // Aggressive Gulf Super-SUV amber DRL strip + twin xenon projectors
      ctx.fillStyle = '#f29c24';
      ctx.fillRect(3, 3, 42, 4);
      ctx.fillStyle = '#dce6f2';
      ctx.fillRect(4, 9, 17, 11);
      ctx.fillRect(27, 9, 17, 11);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(8, 12, 9, 5);
      ctx.fillRect(31, 12, 9, 5);
    } else {
      // Sleek GT Touge Coupe dual HID projectors + crisp LED brow
      ctx.fillStyle = '#e8f4ff';
      ctx.fillRect(3, 3, 42, 3);
      for (const cx of [14, 34]) {
        ctx.fillStyle = '#6a7888';
        ctx.fillRect(cx - 7, 7, 14, 13);
        ctx.fillStyle = '#d4ecff';
        ctx.fillRect(cx - 5, 9, 10, 9);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(cx - 2, 11, 4, 5);
      }
    }
    return finalizePS1Texture(c);
  });
}

function getRivalTaillampTex(kind) {
  return getCachedRivalTex(`r_tl_${kind}`, () => {
    const { c, ctx } = makePixelCanvas(48, 24);
    ctx.fillStyle = '#160507';
    ctx.fillRect(0, 0, 48, 24);

    if (kind === 'suv') {
      // Bold Gulf performance SUV segmented ruby LED bar
      ctx.fillStyle = '#991016';
      ctx.fillRect(2, 2, 44, 14);
      for (let x = 4; x < 44; x += 6) {
        ctx.fillStyle = '#ff3030';
        ctx.fillRect(x, 4, 4, 10);
        ctx.fillStyle = '#ff9898';
        ctx.fillRect(x + 1, 7, 2, 4);
      }
      ctx.fillStyle = '#e08a1a';
      ctx.fillRect(2, 17, 22, 5);
      ctx.fillStyle = '#e6eef5';
      ctx.fillRect(26, 17, 20, 5);
    } else {
      // Iconic GT-R / PS1 GT Coupe twin round afterburner halo rings!
      for (const cx of [14, 34]) {
        for (let y = 2; y < 22; y++) {
          for (let x = cx - 9; x <= cx + 9; x++) {
            const d = Math.hypot(x - cx, y - 12);
            if (d <= 8.5 && d >= 4.2) {
              ctx.fillStyle = d < 6.8 && d > 5.4 ? '#ff8888' : '#e01820';
              ctx.fillRect(x, y, 1, 1);
            } else if (d < 4.2) {
              ctx.fillStyle = '#5a090d';
              ctx.fillRect(x, y, 1, 1);
            }
          }
        }
      }
    }
    return finalizePS1Texture(c);
  });
}

function getRivalGrilleTex(kind, accentHex) {
  const key = `r_gr_${kind}_${accentHex}`;
  return getCachedRivalTex(key, () => {
    const { c, ctx } = makePixelCanvas(96, 32);
    ctx.fillStyle = '#0e1116';
    ctx.fillRect(0, 0, 96, 32);

    if (kind === 'suv') {
      // Blacked-out sport 4x4 grille with accent pin-stripe
      ctx.fillStyle = '#242a34';
      ctx.fillRect(2, 2, 92, 28);
      for (const y of [7, 15, 23]) {
        ctx.fillStyle = '#404a58';
        ctx.fillRect(4, y, 88, 3);
        ctx.fillStyle = '#9aa6b5';
        ctx.fillRect(4, y, 88, 1);
      }
      ctx.fillStyle = hexToCss(accentHex);
      ctx.fillRect(2, 2, 92, 2);
      ctx.fillRect(41, 10, 14, 12);
    } else {
      // Wide GT intercooler core + diagonal pixel mesh + red racing tow hook
      ctx.fillStyle = '#181c24';
      ctx.fillRect(4, 4, 88, 24);
      // Intercooler aluminum fins in center
      ctx.fillStyle = '#8b96a4';
      ctx.fillRect(16, 12, 64, 14);
      for (let y = 13; y < 26; y += 2) {
        ctx.fillStyle = '#56606d';
        ctx.fillRect(16, y, 64, 1);
      }
      // Pixel honeycomb bars over upper grille
      for (let x = 6; x < 90; x += 6) {
        ctx.fillStyle = '#2c3340';
        ctx.fillRect(x, 4, 2, 8);
      }
      // Accent racing splitter lip & red tow strap
      ctx.fillStyle = hexToCss(accentHex);
      ctx.fillRect(2, 28, 92, 3);
      ctx.fillStyle = '#ff2828';
      ctx.fillRect(74, 18, 6, 6);
    }
    return finalizePS1Texture(c);
  });
}

function getRivalSideLiveryTex(liveryStyle, accentHex, raceNumber, side) {
  const key = `r_side_${liveryStyle}_${accentHex}_${raceNumber}_${side}`;
  return getCachedRivalTex(key, () => {
    const W = 128;
    const H = 64;
    const { c, ctx } = makePixelCanvas(W, H);
    ctx.clearRect(0, 0, W, H);

    const fx = (t) => (side === 1 ? Math.round(t * W) : Math.round((1 - t) * W));
    const drawRectFR = (t0, t1, y, h, col) => {
      const x0 = Math.min(fx(t0), fx(t1));
      const x1 = Math.max(fx(t0), fx(t1));
      ctx.fillStyle = col;
      ctx.fillRect(x0, y, Math.max(1, x1 - x0), h);
    };

    const acc = hexToCss(accentHex);

    // Subtle PS1 shoulder specular highlight & lower carbon skirt shadow
    ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.fillRect(0, 6, W, 2);
    ctx.fillStyle = 'rgba(12, 14, 18, 0.72)';
    ctx.fillRect(0, H - 10, W, 10);

    // Crisp livery graphic by personality style
    if (liveryStyle === 'twin-stripe') {
      drawRectFR(0.06, 0.94, 34, 6, acc);
      drawRectFR(0.06, 0.94, 42, 3, '#f4f6fa');
    } else if (liveryStyle === 'touge-slash') {
      // Diagonal drift-team pixel slashes along flank
      for (let k = 0; k < 4; k++) {
        for (let row = 0; row < 28; row += 2) {
          const t = 0.22 + k * 0.14 + row * 0.005;
          drawRectFR(t, t + 0.065, 16 + row, 2, k % 2 === 0 ? acc : '#f4f6fa');
        }
      }
    } else if (liveryStyle === 'gulf-band') {
      drawRectFR(0.05, 0.95, 28, 10, acc);
      drawRectFR(0.05, 0.95, 26, 2, '#14171e');
      drawRectFR(0.05, 0.95, 38, 2, '#14171e');
    } else {
      // 'side-blade' — sharp GT side vent + lower spear
      drawRectFR(0.18, 0.82, 38, 5, acc);
      drawRectFR(0.24, 0.30, 14, 24, '#141820');
    }

    // Crisp door shut-lines & pixel door handle
    for (const sf of [0.28, 0.68]) {
      const sx = fx(sf);
      ctx.fillStyle = 'rgba(8, 10, 14, 0.78)';
      ctx.fillRect(sx, 2, 1, H - 12);
    }
    const hx = fx(0.58);
    ctx.fillStyle = '#14171d';
    ctx.fillRect(hx - 4, 15, 8, 4);
    ctx.fillStyle = '#dce4ec';
    ctx.fillRect(hx - 3, 16, 6, 2);

    // Classic PS1 GT racing number roundel on door!
    const nx = fx(0.46);
    ctx.fillStyle = '#f4f6fa';
    ctx.fillRect(nx - 11, 17, 22, 18);
    ctx.fillStyle = '#14171e';
    ctx.fillRect(nx - 11, 17, 22, 2);
    ctx.fillRect(nx - 11, 33, 22, 2);
    ctx.fillStyle = '#12151c';
    ctx.font = 'bold 12px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(raceNumber || '07'), nx, 27);

    return finalizePS1Texture(c);
  });
}

function getRivalHoodTex(accentHex, kind) {
  const key = `r_hood_${accentHex}_${kind}`;
  return getCachedRivalTex(key, () => {
    const { c, ctx } = makePixelCanvas(64, 64);
    ctx.clearRect(0, 0, 64, 64);
    const acc = hexToCss(accentHex);

    // Twin PS1 racing stripes down the hood
    ctx.fillStyle = acc;
    ctx.fillRect(20, 0, 9, 64);
    ctx.fillRect(35, 0, 9, 64);

    // Crisp dark carbon hood louvers / vents
    ctx.fillStyle = '#141820';
    for (let y = 16; y <= 34; y += 6) {
      ctx.fillRect(7, y, 10, 3);
      ctx.fillRect(47, y, 10, 3);
    }
    return finalizePS1Texture(c);
  });
}

function getRivalWheelFaceTex(rimStyle, rimColorHex, caliperColorHex) {
  const key = `r_whl_${rimStyle}_${rimColorHex}_${caliperColorHex}`;
  return getCachedRivalTex(key, () => {
    const S = 64;
    const cx = 32;
    const cy = 32;
    const { c, ctx } = makePixelCanvas(S, S);
    ctx.clearRect(0, 0, S, S);

    const rimCss = hexToCss(rimColorHex);
    const calCss = hexToCss(caliperColorHex);

    // Outer polished lip + dark brake rotor cavity
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const d = Math.hypot(x - cx, y - cy);
        if (d > 30) continue;
        if (d > 27) ctx.fillStyle = '#e6ecf2';
        else if (d > 24) ctx.fillStyle = rimCss;
        else if (d > 14) ctx.fillStyle = '#2a303a'; // slotted brake rotor disc
        else ctx.fillStyle = '#181c22';
        ctx.fillRect(x, y, 1, 1);
      }
    }

    // Colored performance brake caliper behind spokes!
    ctx.fillStyle = calCss;
    ctx.fillRect(cx + 9, cy - 8, 8, 16);

    // Spokes (5-spoke, 6-spoke, or TE37 chunky racing spokes)
    const spokeCount = rimStyle === '5spoke' ? 5 : 6;
    const spokeHalfW = rimStyle === 'te37' ? 3.4 : 2.5;
    for (let s = 0; s < spokeCount; s++) {
      const ang = (s * Math.PI * 2) / spokeCount;
      const cos = Math.cos(ang);
      const sin = Math.sin(ang);
      for (let r = 6; r <= 27; r++) {
        const hw = spokeHalfW + (r / 27) * 1.4;
        for (let t = -Math.ceil(hw); t <= Math.ceil(hw); t++) {
          const px = Math.round(cx + cos * r - sin * t);
          const py = Math.round(cy + sin * r + cos * t);
          ctx.fillStyle = t < 0 ? '#f2f6fa' : rimCss;
          ctx.fillRect(px, py, 1, 1);
        }
      }
    }

    // Center hub + lug nuts
    ctx.fillStyle = '#1e242c';
    ctx.fillRect(cx - 6, cy - 6, 12, 12);
    ctx.fillStyle = '#e6ecf2';
    ctx.fillRect(cx - 3, cy - 3, 6, 6);

    return finalizePS1Texture(c);
  });
}

function getRivalTireTreadTex() {
  return getCachedRivalTex('r_tire_tread', () => {
    const { c, ctx } = makePixelCanvas(32, 32);
    ctx.fillStyle = '#17191e';
    ctx.fillRect(0, 0, 32, 32);
    ctx.fillStyle = '#0c0d11';
    ctx.fillRect(0, 9, 32, 3);
    ctx.fillRect(0, 20, 32, 3);
    for (let x = 0; x < 32; x += 6) {
      ctx.fillStyle = '#292e38';
      ctx.fillRect(x, 2, 4, 6);
      ctx.fillRect((x + 3) % 32, 13, 4, 6);
      ctx.fillRect(x, 24, 4, 6);
    }
    return finalizePS1Texture(c, { repeatX: 5, repeatY: 1, clamp: false });
  });
}

function getRivalGlassTex() {
  return getCachedRivalTex('r_glass', () => {
    const { c, ctx } = makePixelCanvas(64, 64);
    ctx.fillStyle = '#0d1722';
    ctx.fillRect(0, 0, 64, 64);
    for (let y = 0; y < 28; y++) {
      for (let x = 0; x < 64; x++) {
        if ((x + y) % 2 === 0) {
          ctx.fillStyle = '#1b2e42';
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }
    ctx.fillStyle = 'rgba(195, 228, 255, 0.24)';
    for (let i = 0; i < 64; i++) ctx.fillRect(i, 63 - i, 7, 2);
    return finalizePS1Texture(c);
  });
}

function getRivalPlateTex(code, number) {
  const key = `r_plate_${code}_${number}`;
  return getCachedRivalTex(key, () => {
    const { c, ctx } = makePixelCanvas(64, 18);
    ctx.fillStyle = '#f4f5f2';
    ctx.fillRect(0, 0, 64, 18);
    ctx.fillStyle = '#14171d';
    ctx.fillRect(0, 0, 64, 2);
    ctx.fillRect(0, 16, 64, 2);
    ctx.fillRect(0, 0, 2, 18);
    ctx.fillRect(62, 0, 2, 18);
    ctx.fillStyle = '#cc2026';
    ctx.fillRect(4, 3, 14, 4);
    ctx.fillStyle = '#12151c';
    ctx.font = 'bold 9px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(String(code || 'R'), 7, 14);
    ctx.font = 'bold 10px monospace';
    ctx.fillText(String(number || '7070'), 22, 13);
    return finalizePS1Texture(c);
  });
}

// =========================================================================
// PS1-STYLED SCULPTED LOW-POLY 3D AI RIVAL RACER BUILDER
// =========================================================================
function extrudeRivalProfile(shape, width, bevel = 0.05) {
  const depth = Math.max(0.05, width - bevel * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelSegments: 2, // Authentic crisp PS1 faceted bevels
    steps: 1,
    bevelSize: bevel,
    bevelThickness: bevel,
    curveSegments: 8 // Crisp Gran Turismo 2 / R4 low-poly silhouette!
  });
  geo.translate(0, 0, -depth * 0.5);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

const RIVAL_GEO_CACHE = {};
function getRivalGeometries(kind) {
  if (RIVAL_GEO_CACHE[kind]) return RIVAL_GEO_CACHE[kind];
  const lower = new THREE.Shape();
  const upper = new THREE.Shape();

  if (kind === 'suv') {
    lower.moveTo(-2.36, 0.38);
    lower.quadraticCurveTo(-2.44, 0.72, -2.35, 1.18);
    lower.lineTo(1.16, 1.18);
    lower.quadraticCurveTo(2.04, 1.15, 2.38, 0.96);
    lower.quadraticCurveTo(2.44, 0.62, 2.34, 0.38);
    lower.closePath();

    upper.moveTo(-2.20, 1.14);
    upper.quadraticCurveTo(-2.08, 1.76, -1.86, 1.84);
    upper.lineTo(0.42, 1.84);
    upper.quadraticCurveTo(0.68, 1.74, 1.10, 1.14);
    upper.closePath();

    const wheelR = 0.39;
    const tireGeo = new THREE.CylinderGeometry(wheelR, wheelR, 0.28, 12);
    tireGeo.rotateZ(Math.PI / 2);
    const rimDiscGeo = new THREE.CircleGeometry(wheelR * 0.76, 12);

    RIVAL_GEO_CACHE[kind] = {
      lower: extrudeRivalProfile(lower, 1.94, 0.055),
      upper: extrudeRivalProfile(upper, 1.66, 0.045),
      tireGeo,
      rimDiscGeo,
      bodyW: 1.94,
      bodyL: 4.78,
      wheelR,
      axles: [1.44, -1.40],
      halfTrack: 0.94,
      spoilerY: 1.85,
      spoilerZ: -2.14,
      tailY: 0.94,
      tailZ: -2.47,
      headY: 0.90,
      headZ: 2.45,
      sideY: 0.78,
      sideH: 0.76,
      hoodY: 1.19
    };
  } else {
    // Low-slung Japanese/UAE widebody GT Touge Coupe!
    lower.moveTo(-2.22, 0.24);
    lower.quadraticCurveTo(-2.30, 0.56, -2.18, 0.88);
    lower.lineTo(1.18, 0.88);
    lower.quadraticCurveTo(1.94, 0.84, 2.26, 0.58);
    lower.quadraticCurveTo(2.30, 0.36, 2.18, 0.24);
    lower.closePath();

    upper.moveTo(-1.52, 0.84);
    upper.quadraticCurveTo(-1.02, 1.28, -0.58, 1.31);
    upper.lineTo(0.32, 1.31);
    upper.quadraticCurveTo(0.68, 1.24, 1.16, 0.84);
    upper.closePath();

    const wheelR = 0.33;
    const tireGeo = new THREE.CylinderGeometry(wheelR, wheelR, 0.27, 12);
    tireGeo.rotateZ(Math.PI / 2);
    const rimDiscGeo = new THREE.CircleGeometry(wheelR * 0.78, 12);

    RIVAL_GEO_CACHE[kind] = {
      lower: extrudeRivalProfile(lower, 1.90, 0.05),
      upper: extrudeRivalProfile(upper, 1.50, 0.04),
      tireGeo,
      rimDiscGeo,
      bodyW: 1.90,
      bodyL: 4.54,
      wheelR,
      axles: [1.38, -1.34],
      halfTrack: 0.92,
      spoilerY: 1.10,
      spoilerZ: -2.06,
      tailY: 0.70,
      tailZ: -2.33,
      headY: 0.64,
      headZ: 2.31,
      sideY: 0.58,
      sideH: 0.62,
      hoodY: 0.89
    };
  }
  return RIVAL_GEO_CACHE[kind];
}

const SHARED_CARBON_MAT = new THREE.MeshStandardMaterial({ color: 0x181b22, roughness: 0.55, metalness: 0.25 });
const SHARED_CHROME_MAT = new THREE.MeshStandardMaterial({ color: 0xdde5ee, roughness: 0.18, metalness: 0.92 });

export function createRivalMesh(spec, idx = 0) {
  const g = new THREE.Group();
  const bodyGroup = new THREE.Group();
  g.add(bodyGroup);

  const kind = spec?.kind || 'coupe';
  const personality = spec?.personalityObj || resolveRivalPersonality(spec, idx);
  const dims = getRivalGeometries(kind);
  const bodyColor = spec?.color ?? 0xf4f5f7;
  const accentColor = spec?.accent ?? 0xd82028;

  // Authentic PS1 metallic/gloss body paint (crisp shading without blurry PBR clearcoat haze)
  const paintMat = new THREE.MeshStandardMaterial({
    color: bodyColor,
    metalness: 0.36,
    roughness: 0.28,
    envMapIntensity: 1.35
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    metalness: 0.32,
    roughness: 0.34
  });
  const glassTex = getRivalGlassTex();
  const glassMat = new THREE.MeshStandardMaterial({
    map: glassTex,
    color: 0xffffff,
    roughness: 0.12,
    metalness: 0.24,
    envMapIntensity: 1.65
  });

  const hlTex = getRivalHeadlampTex(kind);
  const headMat = new THREE.MeshStandardMaterial({
    map: hlTex,
    color: 0xffffff,
    emissive: 0xfff0cc,
    emissiveMap: hlTex,
    emissiveIntensity: 1.6,
    roughness: 0.15
  });

  const tlTex = getRivalTaillampTex(kind);
  const tailMat = new THREE.MeshStandardMaterial({
    map: tlTex,
    color: 0xffffff,
    emissive: 0xff2218,
    emissiveMap: tlTex,
    emissiveIntensity: 1.1,
    roughness: 0.15
  });

  const lowerMesh = new THREE.Mesh(dims.lower, paintMat);
  lowerMesh.castShadow = true;
  lowerMesh.receiveShadow = true;
  const upperMesh = new THREE.Mesh(dims.upper, glassMat);
  upperMesh.castShadow = true;
  bodyGroup.add(lowerMesh, upperMesh);

  // PS1 Pixel-Art Racing Livery Panels along Left & Right flanks (zero Z-fighting via polygonOffset!)
  for (const side of [-1, 1]) {
    const sideTex = getRivalSideLiveryTex(
      personality.liveryStyle,
      accentColor,
      personality.raceNumber,
      side
    );
    if (sideTex) {
      const sideMat = new THREE.MeshStandardMaterial({
        map: sideTex,
        transparent: true,
        alphaTest: 0.12,
        roughness: 0.32,
        metalness: 0.18,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2
      });
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(dims.bodyL * 0.88, dims.sideH), sideMat);
      panel.position.set(side * (dims.bodyW * 0.5 + 0.012), dims.sideY, 0);
      panel.rotation.y = side * (Math.PI / 2);
      bodyGroup.add(panel);
    }

    // Crisp sporty side mirrors
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.11, 0.14), accentMat);
    mirror.position.set(side * (dims.bodyW * 0.48), kind === 'suv' ? 1.28 : 0.96, 0.58);
    bodyGroup.add(mirror);
  }

  // Hood racing stripes & carbon hood vents decal
  const hoodTex = getRivalHoodTex(accentColor, kind);
  if (hoodTex) {
    const hoodMat = new THREE.MeshStandardMaterial({
      map: hoodTex,
      transparent: true,
      alphaTest: 0.1,
      roughness: 0.3,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2
    });
    const hoodDecal = new THREE.Mesh(new THREE.PlaneGeometry(1.38, 1.32), hoodMat);
    hoodDecal.rotation.x = -Math.PI / 2;
    hoodDecal.position.set(0, dims.hoodY + 0.015, 1.38);
    bodyGroup.add(hoodDecal);
  } else {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.02, 1.35), accentMat);
    stripe.position.set(0, dims.hoodY, 1.42);
    bodyGroup.add(stripe);
  }

  // Front GT Mesh Intercooler Grille + Carbon Front Splitter Lip
  const grilleTex = getRivalGrilleTex(kind, accentColor);
  const grilleMat = new THREE.MeshStandardMaterial({
    map: grilleTex,
    color: grilleTex ? 0xffffff : 0x161a20,
    roughness: 0.45,
    metalness: 0.3,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2
  });
  const grille = new THREE.Mesh(
    new THREE.PlaneGeometry(dims.bodyW * 0.66, kind === 'suv' ? 0.34 : 0.26),
    grilleMat
  );
  grille.position.set(0, kind === 'suv' ? 0.72 : 0.46, dims.headZ + 0.01);
  bodyGroup.add(grille);

  const splitter = new THREE.Mesh(new THREE.BoxGeometry(dims.bodyW + 0.06, 0.06, 0.34), SHARED_CARBON_MAT);
  splitter.position.set(0, kind === 'suv' ? 0.38 : 0.24, dims.headZ - 0.08);
  bodyGroup.add(splitter);

  // Rear Carbon Diffuser + Twin Chrome Racing Exhausts + Custom Dubai Racing Plate
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(dims.bodyW * 0.88, 0.16, 0.22), SHARED_CARBON_MAT);
  diffuser.position.set(0, kind === 'suv' ? 0.42 : 0.28, dims.tailZ + 0.08);
  bodyGroup.add(diffuser);

  const exhaustGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.18, 8);
  exhaustGeo.rotateX(Math.PI / 2);
  for (const ex of [-0.52, -0.36, 0.36, 0.52]) {
    if (kind === 'suv' && Math.abs(ex) < 0.45) continue;
    const tip = new THREE.Mesh(exhaustGeo, SHARED_CHROME_MAT);
    tip.position.set(ex, kind === 'suv' ? 0.38 : 0.26, dims.tailZ - 0.01);
    bodyGroup.add(tip);
  }

  const plateTex = getRivalPlateTex(personality.plateCode, personality.plateNumber);
  if (plateTex) {
    const plateMat = new THREE.MeshStandardMaterial({
      map: plateTex,
      roughness: 0.35,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2
    });
    const rearPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.14), plateMat);
    rearPlate.position.set(0, kind === 'suv' ? 0.68 : 0.50, dims.tailZ - 0.012);
    rearPlate.rotation.y = Math.PI;
    bodyGroup.add(rearPlate);
  }

  // Distinct Racing Spoilers (GT Carbon High Wing + Endplates / Sport Wing / SUV Roof Lip)
  if (kind === 'suv') {
    const roofLip = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.07, 0.28), accentMat);
    roofLip.position.set(0, dims.spoilerY, dims.spoilerZ);
    roofLip.rotation.x = -0.10;
    bodyGroup.add(roofLip);
  } else if (personality.wingStyle === 'sport-wing') {
    const wingBlade = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.05, 0.24), paintMat);
    wingBlade.position.set(0, dims.spoilerY - 0.06, dims.spoilerZ);
    wingBlade.rotation.x = 0.06;
    const strutL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, 0.18), paintMat);
    strutL.position.set(0.66, dims.spoilerY - 0.14, dims.spoilerZ + 0.02);
    const strutR = strutL.clone();
    strutR.position.x = -0.66;
    bodyGroup.add(wingBlade, strutL, strutR);
  } else {
    // High Carbon GT Wing with sculpted endplates!
    const wingBlade = new THREE.Mesh(new THREE.BoxGeometry(1.80, 0.045, 0.28), SHARED_CARBON_MAT);
    wingBlade.position.set(0, dims.spoilerY + 0.06, dims.spoilerZ);
    wingBlade.rotation.x = 0.10;
    const strutL = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.26, 0.14), SHARED_CARBON_MAT);
    strutL.position.set(0.48, dims.spoilerY - 0.07, dims.spoilerZ + 0.02);
    const strutR = strutL.clone();
    strutR.position.x = -0.48;
    const endL = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.18, 0.34), accentMat);
    endL.position.set(0.91, dims.spoilerY + 0.05, dims.spoilerZ);
    const endR = endL.clone();
    endR.position.x = -0.91;
    bodyGroup.add(wingBlade, strutL, strutR, endL, endR);
  }

  // Multi-element Pixel Headlights & Glowing Dynamic Brake/Tail Lamps
  for (const side of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.17), headMat);
    hl.position.set(side * 0.62, dims.headY, dims.headZ + 0.014);
    const tl = new THREE.Mesh(new THREE.PlaneGeometry(0.48, 0.18), tailMat);
    tl.position.set(side * 0.58, dims.tailY, dims.tailZ - 0.014);
    tl.rotation.y = Math.PI;
    bodyGroup.add(hl, tl);
  }

  // Center high-mounted 3rd brake light strip (flares bright on braking!)
  const brakeBar = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.04, 0.04), tailMat);
  brakeBar.position.set(0, kind === 'suv' ? 1.78 : 1.24, kind === 'suv' ? -2.02 : -1.24);
  bodyGroup.add(brakeBar);

  // 4 Round Spinning 12-Segment PS1 Alloy Racing Wheels with Pixel Tread & Brake Calipers!
  const treadTex = getRivalTireTreadTex();
  const tireMat = new THREE.MeshStandardMaterial({
    map: treadTex,
    color: treadTex ? 0xffffff : 0x16191e,
    roughness: 0.86,
    metalness: 0.06
  });
  const wheelFaceTex = getRivalWheelFaceTex(
    personality.rimStyle,
    personality.rimColor,
    personality.caliperColor
  );
  const rimFaceMat = new THREE.MeshStandardMaterial({
    map: wheelFaceTex,
    color: wheelFaceTex ? 0xffffff : personality.rimColor,
    transparent: !!wheelFaceTex,
    alphaTest: 0.15,
    roughness: 0.28,
    metalness: 0.72
  });

  const wheelMeshes = [];
  for (const az of dims.axles) {
    for (const side of [-1, 1]) {
      const wg = new THREE.Group();
      wg.position.set(side * dims.halfTrack, dims.wheelR, az);

      const tire = new THREE.Mesh(dims.tireGeo, tireMat);
      wg.add(tire);

      const rimFace = new THREE.Mesh(dims.rimDiscGeo, rimFaceMat);
      rimFace.position.x = side * 0.142;
      rimFace.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
      wg.add(rimFace);

      g.add(wg);
      wheelMeshes.push(wg);
    }
  }

  // Floating crisp PS1 rival marker diamond above the car so you can spot opponents around hairpins!
  const darkAccent =
    accentColor === 0x181a20 || accentColor === 0x14171f || accentColor === 0x0d121a || accentColor === 0x11151d;
  const markerColor = darkAccent ? 0xffa838 : accentColor || 0xff4838;
  const marker = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.46, 0),
    new THREE.MeshBasicMaterial({ color: markerColor })
  );
  marker.position.set(0, 2.75, 0);
  g.add(marker);

  return { group: g, bodyGroup, wheelMeshes, tailMat, marker, wheelR: dims.wheelR };
}

// =========================================================================
// RACE, MOUNTAIN TOUGE & TIME TRIAL MANAGER
// =========================================================================
export class TimeTrialManager {
  constructor(scene) {
    this.scene = scene;
    this.activeCourse = null;
    this.checkpointIndex = 0;
    this.elapsed = 0;
    this.finished = false;
    this.records = this._loadRecords();
    this.difficulty = this._loadDifficulty();

    // Active race state
    this.countdown = 0;
    this.lastCountdownStage = -1;
    this.goBannerTimer = 0;
    this.coursePath = [];
    this.courseTotalLen = 1;
    this.playerProgressS = 0;
    this.playerLaneOffset = 0;
    this.playerLastSpeed = 0;
    this.rivals = [];
    this._rng = createSeededRng(2025051);
    this._sampleScratch = { x: 0, y: 0, z: 0, yaw: 0, rx: 1, rz: 0, tx: 0, tz: 1, curv: 0, slopeY: 0, s: 0 };

    this.rivalGroup = new THREE.Group();
    if (scene) scene.add(this.rivalGroup);

    // 3D glowing checkpoint gate (elevated cleanly to exact mountain/city ground height!)
    this.beaconGroup = new THREE.Group();
    this.beaconGroup.visible = false;
    if (scene) scene.add(this.beaconGroup);

    const ringGeo = new THREE.RingGeometry(5.2, 6.5, 24);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffa83c,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92
    });
    this.ringMesh = new THREE.Mesh(ringGeo, ringMat);
    this.ringMesh.rotation.x = -Math.PI / 2;
    this.ringMesh.position.y = 0.14;
    this.beaconGroup.add(this.ringMesh);

    const colGeo = new THREE.CylinderGeometry(5.3, 5.3, 30, 16, 1, true);
    const colMat = new THREE.MeshBasicMaterial({
      color: 0xff9f38,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this.columnMesh = new THREE.Mesh(colGeo, colMat);
    this.columnMesh.position.y = 15;
    this.beaconGroup.add(this.columnMesh);

    const chevGeo = new THREE.OctahedronGeometry(1.45, 0);
    const chevMat = new THREE.MeshBasicMaterial({ color: 0xffe4a8 });
    this.chevronMesh = new THREE.Mesh(chevGeo, chevMat);
    this.chevronMesh.position.y = 9.5;
    this.beaconGroup.add(this.chevronMesh);
  }

  _loadRecords() {
    try {
      const raw = safeStorageGet(STORAGE_KEY);
      if (raw) return JSON.parse(raw);
      // Migrate legacy v2/v1 records seamlessly if present
      const legacyV2 = safeStorageGet('pathfinder_uae_race_records_v2');
      if (legacyV2) return JSON.parse(legacyV2);
      const legacyV1 = safeStorageGet('pathfinder_uae_best_times_v1');
      if (legacyV1) {
        const parsed = JSON.parse(legacyV1);
        const migrated = {};
        for (const [k, v] of Object.entries(parsed)) {
          if (typeof v === 'number') migrated[k] = { bestTime: v, bestPos: 1 };
        }
        return migrated;
      }
      return {};
    } catch {
      return {};
    }
  }

  _saveRecords() {
    try {
      safeStorageSet(STORAGE_KEY, JSON.stringify(this.records));
    } catch {
      // Ignore storage errors
    }
  }

  _loadDifficulty() {
    const saved = safeStorageGet(DIFFICULTY_STORAGE_KEY);
    return normalizeDifficulty(saved || DEFAULT_DIFFICULTY);
  }

  setDifficulty(level) {
    const normalized = normalizeDifficulty(level);
    this.difficulty = normalized;
    safeStorageSet(DIFFICULTY_STORAGE_KEY, normalized);
    return normalized;
  }

  getDifficulty() {
    return this.difficulty;
  }

  getDifficultyConfig() {
    return DIFFICULTY_PRESETS[this.difficulty] || DIFFICULTY_PRESETS[DEFAULT_DIFFICULTY];
  }

  getBestTime(courseId) {
    const rec = this.records[courseId];
    return rec ? rec.bestTime ?? null : null;
  }

  getBestPos(courseId) {
    const rec = this.records[courseId];
    return rec ? rec.bestPos ?? null : null;
  }

  getCourseReward(courseOrId, position = 1, difficulty = this.difficulty) {
    const course =
      typeof courseOrId === 'string'
        ? getAllCourses().find((c) => c.id === courseOrId)
        : courseOrId;
    return getCoursePayoutPreview(course, difficulty, position);
  }

  _clearRivals() {
    while (this.rivalGroup.children.length > 0) {
      this.rivalGroup.remove(this.rivalGroup.children[0]);
    }
    this.rivals = [];
  }

  _buildCoursePath(course) {
    const built = buildCoursePath(course, queryGroundHeight);
    this.coursePath = built.path;
    this.courseTotalLen = built.totalLen;
  }

  _samplePathAtS(targetS, out = null) {
    return sampleCoursePathAtS(this.coursePath, this.courseTotalLen, targetS, out);
  }

  _estimatePlayerProgressS(px, pz) {
    let bestS = this.playerProgressS;
    let bestLat = this.playerLaneOffset;
    let bestDistSq = Infinity;
    for (let i = 0; i < this.coursePath.length; i++) {
      const p = this.coursePath[i];
      if (Math.abs(p.s - this.playerProgressS) > 260 && this.playerProgressS > 20) continue;
      const dx = px - p.x;
      const dz = pz - p.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestS = p.s;
        bestLat = dx * p.rx + dz * p.rz;
      }
    }
    this.playerProgressS = bestS;
    this.playerLaneOffset = bestLat;
    return bestS;
  }

  /**
   * Notify AI when player makes hard paint-trading contact with a rival so it enters RECOVER cleanly.
   */
  notifyRivalImpact(rival, impactStrength = 6) {
    if (!rival || rival.finished) return;
    if (impactStrength > 3.0) {
      rival.aiState = AI_STATES.RECOVER;
      rival.stateTimer = 0;
      rival.recoverTimer = Math.max(rival.recoverTimer || 0, Math.min(1.5, 0.5 + impactStrength * 0.06));
      rival.speed = Math.max(4, rival.speed * 0.82);
    }
  }

  startCourse(courseId, physics, options = {}) {
    const allCourses = getAllCourses();
    const course = allCourses.find((c) => c.id === courseId);
    if (!course) return null;

    if (options && options.difficulty) {
      this.setDifficulty(options.difficulty);
    }

    this._clearRivals();
    this.activeCourse = course;
    this.checkpointIndex = 0;
    this.elapsed = 0;
    this.finished = false;

    const soloTimeTrial =
      options.solo === true ||
      options.mode === 'time-trial' ||
      !Array.isArray(course.rivals) ||
      course.rivals.length === 0;

    // 3-2-1-GO countdown for AI races; crisp 1.5s ready hold or instant start for Time Trials
    this.countdown = soloTimeTrial ? 1.6 : 3.1;
    this.lastCountdownStage = Math.ceil(this.countdown) + 1;
    this.goBannerTimer = 0;
    this.playerProgressS = 0;
    this.playerLaneOffset = 0;
    this.playerLastSpeed = 0;

    // Deterministic seed per course + difficulty for fair repeatable behavior
    let seed = 51074;
    for (let i = 0; i < course.id.length; i++) seed = (seed * 31 + course.id.charCodeAt(i)) >>> 0;
    this._rng = createSeededRng(seed);

    this._buildCoursePath(course);

    // Position player cleanly on right-hand side of starting grid (or centerline for solo Time Trials)
    const startPt = this._samplePathAtS(0);
    const rivalSpecs = soloTimeTrial ? [] : course.rivals;
    const isDuel = rivalSpecs.length === 1;
    const playerLat = soloTimeTrial ? 0 : isDuel ? 2.7 : 2.8;
    const px = startPt.x + startPt.rx * playerLat;
    const pz = startPt.z + startPt.rz * playerLat;

    if (physics && typeof physics.teleport === 'function') {
      physics.teleport(px, pz, course.startPos.yaw);
    }
    if (physics) {
      if (typeof physics.refillNitrous === 'function') {
        physics.refillNitrous();
      } else if (typeof physics.nitro === 'number') {
        physics.nitro = 1.0;
      }
    }

    // Spawn PS1-styled AI Rivals on fair staggered starting grid
    rivalSpecs.forEach((spec, i) => {
      const rv = createRivalState(
        spec,
        i,
        rivalSpecs.length,
        this.coursePath,
        this.courseTotalLen,
        this.difficulty,
        this._rng
      );
      const rig = createRivalMesh(rv.spec, i);
      this.rivalGroup.add(rig.group);
      const ry = queryGroundHeight(rv.x, rv.z);
      rv.y = ry;
      rv.rig = rig;
      rig.group.position.set(rv.x, ry, rv.z);
      rig.group.rotation.y = rv.yaw;

      this.rivals.push(rv);
    });

    this._placeBeacon();
    this.beaconGroup.visible = true;
    return course;
  }

  cancel() {
    this.activeCourse = null;
    this.finished = false;
    this.countdown = 0;
    this.goBannerTimer = 0;
    this.beaconGroup.visible = false;
    this._clearRivals();
  }

  isLaunchHold() {
    return !!(this.activeCourse && !this.finished && this.countdown > 0);
  }

  getCurrentTarget() {
    if (!this.activeCourse || this.finished) return null;
    return this.activeCourse.checkpoints[this.checkpointIndex];
  }

  _placeBeacon() {
    const cp = this.getCurrentTarget();
    if (!cp) {
      this.beaconGroup.visible = false;
      return;
    }
    const isFinal = this.checkpointIndex === this.activeCourse.checkpoints.length - 1;
    const col = isFinal ? 0x3ae884 : 0xffa438;
    this.ringMesh.material.color.setHex(col);
    this.columnMesh.material.color.setHex(col);
    const groundY = cp.y !== undefined ? cp.y : queryGroundHeight(cp.x, cp.z);
    this.beaconGroup.position.set(cp.x, groundY, cp.z);
  }

  /**
   * Computes upcoming mountain / technical corner callout (~45-115m ahead)!
   */
  _computeCornerHint() {
    if (!this.activeCourse) return '';
    const isTouge = this.activeCourse.category === 'touge';
    let peakCurv = 0;
    for (let ahead = 40; ahead <= 115; ahead += 15) {
      const sp = this._samplePathAtS(this.playerProgressS + ahead, this._sampleScratch);
      if (Math.abs(sp.curv) > Math.abs(peakCurv)) peakCurv = sp.curv;
    }
    const absC = Math.abs(peakCurv);
    const threshold = isTouge ? 0.0068 : 0.018;
    if (absC < threshold) return '';
    const isLeft = peakCurv > 0;
    if (absC > (isTouge ? 0.0135 : 0.032)) {
      return isLeft ? '◀ HAIRPIN LEFT' : 'HAIRPIN RIGHT ▶';
    }
    return isLeft ? '◀ SHARP LEFT' : 'SHARP RIGHT ▶';
  }

  getRaceHudState() {
    if (!this.activeCourse) return null;

    let pos = 1;
    let nearestAheadGap = null;
    let nearestBehindGap = null;

    for (const rv of this.rivals) {
      const rivalAhead = rv.finished || rv.s > this.playerProgressS;
      if (rivalAhead) {
        pos++;
        const distDiff = rv.s - this.playerProgressS;
        const sec = distDiff / Math.max(16, rv.speed || 26);
        if (nearestAheadGap === null || sec < nearestAheadGap) nearestAheadGap = sec;
      } else {
        const distDiff = this.playerProgressS - rv.s;
        const sec = distDiff / Math.max(16, rv.speed || 26);
        if (nearestBehindGap === null || sec < nearestBehindGap) nearestBehindGap = sec;
      }
    }

    let countdownText = '';
    if (this.countdown > 0) {
      countdownText = String(Math.ceil(this.countdown));
    } else if (this.goBannerTimer > 0) {
      countdownText = 'GO!';
    }

    let gapText = '';
    if (this.rivals.length > 0 && this.countdown <= 0) {
      if (pos === 1 && nearestBehindGap !== null) {
        gapText = `-${nearestBehindGap.toFixed(1)}s AHEAD`;
      } else if (nearestAheadGap !== null) {
        gapText = `+${nearestAheadGap.toFixed(1)}s BEHIND`;
      }
    }

    return {
      position: pos,
      placement: ordinalLower(pos),
      totalRacers: this.rivals.length + 1,
      countdownText,
      gapText,
      cornerHint: this._computeCornerHint(),
      isTouge: this.activeCourse.category === 'touge',
      isTimeTrial: this.rivals.length === 0,
      difficulty: this.difficulty
    };
  }

  update(dt, timeSec, playerX, playerZ, onCheckpoint, onFinish, onCountdownTick = null) {
    if (!this.activeCourse || this.finished) return;

    const pulse = 1 + Math.sin(timeSec * 4.5) * 0.06;
    this.ringMesh.scale.set(pulse, pulse, 1);
    this.chevronMesh.position.y = 8.5 + Math.sin(timeSec * 3.5) * 1.1;
    this.chevronMesh.rotation.y = timeSec * 2.2;

    if (this.countdown > 0) {
      this.countdown -= dt;
      const stage = Math.max(0, Math.ceil(this.countdown));
      if (stage !== this.lastCountdownStage) {
        this.lastCountdownStage = stage;
        if (onCountdownTick) onCountdownTick(stage);
      }
      if (this.countdown <= 0) {
        this.countdown = 0;
        this.goBannerTimer = 1.1;
      }
      for (const rv of this.rivals) {
        if (rv.rig) {
          rv.rig.marker.rotation.y = timeSec * 2.8;
          rv.rig.tailMat.emissiveIntensity = 3.0; // Holding brakes on launch line!
        }
      }
      return;
    }

    if (this.goBannerTimer > 0) this.goBannerTimer = Math.max(0, this.goBannerTimer - dt);
    this.elapsed += dt;

    const prevPlayerS = this.playerProgressS;
    this._estimatePlayerProgressS(playerX, playerZ);
    const estPlayerSpeed = dt > 0.001 ? Math.max(0, (this.playerProgressS - prevPlayerS) / dt) : this.playerLastSpeed;
    this.playerLastSpeed += (estPlayerSpeed - this.playerLastSpeed) * Math.min(1, dt * 8);

    // Detect close player-rival contact so bumped rivals transition smoothly into RECOVER
    for (let i = 0; i < this.rivals.length; i++) {
      const rv = this.rivals[i];
      if (rv.finished) continue;
      const dx = playerX - rv.x;
      const dz = playerZ - rv.z;
      if (dx * dx + dz * dz < 2.85 * 2.85) {
        if (rv.aiState !== AI_STATES.RECOVER) {
          this.notifyRivalImpact(rv, 5.0);
        }
      }
    }

    // Run deterministic Fair FSM AI step for all rivals
    const roadHalfWidth = this.activeCourse.category === 'touge' ? 6.6 : 7.0;
    simulateRaceStep(
      this.rivals,
      {
        s: this.playerProgressS,
        speed: this.playerLastSpeed,
        laneOffset: this.playerLaneOffset,
        x: playerX,
        z: playerZ
      },
      this.coursePath,
      this.courseTotalLen,
      dt,
      this.difficulty,
      {
        elapsed: this.elapsed,
        enableMistakes: true,
        rng: this._rng,
        getTerrainDataFn: queryTerrainData,
        roadHalfWidth
      }
    );

    // Sync 3D PS1 Rival Meshes, spinning alloy wheels, brake lights & floating marker
    for (let i = 0; i < this.rivals.length; i++) {
      const rv = this.rivals[i];
      const rig = rv.rig;
      if (!rig) continue;

      rig.group.position.set(rv.x, rv.y, rv.z);
      rig.group.rotation.y = rv.yaw;
      rig.bodyGroup.rotation.x = rv.pitch;
      rig.bodyGroup.rotation.z = rv.roll;
      rig.tailMat.emissiveIntensity = rv.braking ? 3.8 : 1.05;
      rig.marker.rotation.y = timeSec * 3.0;
      rig.marker.position.y = 2.65 + Math.sin(timeSec * 4 + i) * 0.22;

      const spinDelta = (rv.speed / rig.wheelR) * dt;
      for (let w = 0; w < rig.wheelMeshes.length; w++) {
        rig.wheelMeshes[w].rotation.x += spinDelta;
      }
    }

    // Checkpoint & Finish Line detection
    const cp = this.getCurrentTarget();
    if (!cp) return;

    const dist = Math.hypot(playerX - cp.x, playerZ - cp.z);
    if (dist < 14.5) {
      this.checkpointIndex++;
      if (this.checkpointIndex >= this.activeCourse.checkpoints.length) {
        this.finished = true;
        this.beaconGroup.visible = false;

        let finishPos = 1;
        for (const rv of this.rivals) {
          if (rv.finished) finishPos++;
        }

        const prev = this.records[this.activeCourse.id] || {};
        const isNewBest = prev.bestTime == null || this.elapsed < prev.bestTime;
        const bestPos = prev.bestPos == null ? finishPos : Math.min(prev.bestPos, finishPos);
        this.records[this.activeCourse.id] = {
          bestTime: isNewBest ? this.elapsed : prev.bestTime,
          bestPos,
          bestDifficulty:
            prev.bestPos == null || finishPos < prev.bestPos ? this.difficulty : prev.bestDifficulty || this.difficulty
        };
        this._saveRecords();

        const totalRacers = this.rivals.length + 1;
        const payout = calculateRacePayout({
          course: this.activeCourse,
          position: finishPos,
          totalRacers,
          difficulty: this.difficulty,
          isNewBest,
          isTimeTrial: this.rivals.length === 0
        });

        if (onFinish) {
          onFinish({
            course: this.activeCourse,
            time: this.elapsed,
            position: finishPos,
            placement: payout.placement,
            totalRacers,
            difficulty: this.difficulty,
            isNewBest,
            bestTime: this.records[this.activeCourse.id].bestTime,
            bestPos,
            isTimeTrial: payout.isTimeTrial,
            aedReward: payout.aedReward,
            baseReward: payout.baseReward,
            newBestBonus: payout.newBestBonus,
            payout
          });
        }
      } else {
        this._placeBeacon();
        if (onCheckpoint) onCheckpoint(this.checkpointIndex, this.activeCourse.checkpoints.length);
      }
    }
  }
}
