import * as THREE from 'three';

/**
 * Al Hajar / Jebel Jais Mountain Region & Winding Touge Pass (PS1 Retro Styled)
 *
 * Connects seamlessly to eastern Dubai:
 *  - South Entrance: Al Asayel St & Burj Khalifa Blvd (x = 420, z = 120, y = 0)
 *  - Climbs 148m across 7 wide drifting hairpins & canyon switchbacks to Jebel Jais Summit Overlook
 *  - Descends through the North Canyon Touge back to Emirates Towers Blvd (x = 420, z = -360, y = 0)
 *
 * Provides zero-allocation O(1) spatial-grid terrain elevation, surface classification,
 * road-carving, slope normals, guardrail boundaries, and 3D race-spline sampling for
 * physics, camera, traffic, and AI rivals.
 *
 * Visual styling matches our authentic PlayStation 1 (GT2 / Ridge Racer Type 4 / NFS High Stakes)
 * aesthetic: THREE.NearestFilter (no mipmaps), 4x4 Bayer ordered dithering on low-res procedural
 * rock/sand/asphalt/stone textures, instanced chevrons/lamps/boulders, and subtle GTE vertex snap
 * on roadside props while keeping continuous road/terrain/guardrails warp-free.
 */

export const MOUNTAIN_ROAD_HALF_WIDTH = 7.4; // 14.8m wide 2-lane touge asphalt + narrow shoulder
export const MOUNTAIN_GUARDRAIL_OFFSET = 7.85; // Steel guardrail wall distance from centerline
export const MOUNTAIN_START_X = 455; // Terrain elevation starts smoothly east of city edge

// Carefully spaced non-overlapping serpentine mountain pass (~5.4 km total loop)
const CONTROL_PTS = [
  [420, 0.0, 120],     // 0: South City Junction (Burj Khalifa Blvd)
  [520, 0.0, 120],     // 1: Flat city-edge connector
  [640, 6.0, 150],     // 2: South Foothills Arch
  [760, 16.0, 260],    // 3: Canyon Entry Sweeper
  [820, 26.0, 440],    // 4: South Canyon Climb
  [740, 38.0, 630],    // 5: Hairpin 1 Entry
  [840, 48.0, 790],    // 6: Hairpin 1 Apex (South-West Bend)
  [1060, 60.0, 790],   // 7: South Rim Fast Straight
  [1260, 72.0, 710],   // 8: Hairpin 2 Entry
  [1310, 82.0, 550],   // 9: Hairpin 2 Apex (East Cliff)
  [1120, 92.0, 470],   // 10: Mid-Canyon Terrace
  [1030, 102.0, 320],  // 11: Hairpin 3 Apex (Eagle's Turn)
  [1220, 114.0, 240],  // 12: Eagle's Ridge S-Bend
  [1460, 128.0, 300],  // 13: High Cliff Sweeper
  [1620, 140.0, 160],  // 14: Final Summit Climb
  [1630, 148.0, -30],  // 15: JEBEL JAIS SUMMIT OVERLOOK (148m)
  [1540, 145.0, -210], // 16: North Ridge Descent Entry
  [1340, 133.0, -260], // 17: High Canyon Kink
  [1220, 120.0, -120], // 18: Hairpin 4 Apex (Inward Gorge)
  [1040, 106.0, -200], // 19: Gorge Plunge S-Bend
  [1050, 94.0, -400],  // 20: Hairpin 5 (North Switchback)
  [1270, 82.0, -520],  // 21: North Canyon Straight
  [1360, 70.0, -690],  // 22: Hairpin 6 Apex (Far North Bend)
  [1140, 56.0, -780],  // 23: North Rim High-Speed Blast
  [900, 42.0, -730],   // 24: Hairpin 7 Sweeper
  [800, 30.0, -560],   // 25: Lower Canyon Esses
  [840, 20.0, -380],   // 26: Final Fast Bend
  [660, 8.0, -360],    // 27: North Foothills Arch
  [520, 0.0, -360],    // 28: Flat city-edge connector
  [420, 0.0, -360]     // 29: North City Junction (Emirates Towers Blvd)
];

const mountainCurve = new THREE.CatmullRomCurve3(
  CONTROL_PTS.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
  false,
  'centripetal',
  0.5
);

const SAMPLE_COUNT = 720;
export const MOUNTAIN_SAMPLES = [];
export const MOUNTAIN_TOTAL_LENGTH = mountainCurve.getLength();

// Pre-sample the spline at uniform arc-length intervals
{
  const spaced = mountainCurve.getSpacedPoints(SAMPLE_COUNT);
  let accumS = 0;
  for (let i = 0; i <= SAMPLE_COUNT; i++) {
    const p = spaced[i];
    const pPrev = spaced[Math.max(0, i - 1)];
    const pNext = spaced[Math.min(SAMPLE_COUNT, i + 1)];
    if (i > 0) accumS += p.distanceTo(pPrev);

    const dx = pNext.x - pPrev.x;
    const dy = pNext.y - pPrev.y;
    const dz = pNext.z - pPrev.z;
    const len3 = Math.hypot(dx, dy, dz) || 1;
    const lenH = Math.hypot(dx, dz) || 1;
    const tx = dx / lenH;
    const tz = dz / lenH;
    // Right-hand perpendicular vector in XZ plane (when walking along +tangent)
    const rx = -tz;
    const rz = tx;
    const yaw = Math.atan2(tx, tz);
    const slopeY = dy / lenH; // dy per horizontal meter

    MOUNTAIN_SAMPLES.push({
      idx: i,
      s: accumS,
      t: i / SAMPLE_COUNT,
      x: p.x,
      y: p.y,
      z: p.z,
      tx,
      ty: dy / len3,
      tz,
      rx,
      rz,
      yaw,
      slopeY,
      curv: 0
    });
  }

  // Compute smoothed signed horizontal curvature (rad/m) for hairpin chevrons & corner callouts
  for (let i = 0; i < MOUNTAIN_SAMPLES.length; i++) {
    const a = MOUNTAIN_SAMPLES[Math.max(0, i - 4)];
    const b = MOUNTAIN_SAMPLES[Math.min(MOUNTAIN_SAMPLES.length - 1, i + 4)];
    const dYaw = Math.atan2(Math.sin(b.yaw - a.yaw), Math.cos(b.yaw - a.yaw));
    const ds = Math.max(1, b.s - a.s);
    MOUNTAIN_SAMPLES[i].curv = dYaw / ds;
  }
}

// Find index of the Jebel Jais Summit (highest point along spline)
export const SUMMIT_SAMPLE_IDX = MOUNTAIN_SAMPLES.reduce(
  (bestIdx, s, idx) => (s.y > MOUNTAIN_SAMPLES[bestIdx].y ? idx : bestIdx),
  0
);
export const SUMMIT_POINT = MOUNTAIN_SAMPLES[SUMMIT_SAMPLE_IDX];

// Spatial hash grid (64m cells) with allocation-free integer keys for ultra-fast O(1) queries
const GRID_CELL = 64;
const roadGrid = new Map();
const gridKey = (gx, gz) => ((gx + 1024) << 12) | ((gz + 1024) & 0xfff);

for (let i = 0; i < MOUNTAIN_SAMPLES.length - 1; i++) {
  const a = MOUNTAIN_SAMPLES[i];
  const b = MOUNTAIN_SAMPLES[i + 1];
  const mx = (a.x + b.x) * 0.5;
  const mz = (a.z + b.z) * 0.5;
  const gx0 = Math.floor((mx - 72) / GRID_CELL);
  const gx1 = Math.floor((mx + 72) / GRID_CELL);
  const gz0 = Math.floor((mz - 72) / GRID_CELL);
  const gz1 = Math.floor((mz + 72) / GRID_CELL);
  for (let gx = gx0; gx <= gx1; gx++) {
    for (let gz = gz0; gz <= gz1; gz++) {
      const k = gridKey(gx, gz);
      let arr = roadGrid.get(k);
      if (!arr) {
        arr = [];
        roadGrid.set(k, arr);
      }
      arr.push(i);
    }
  }
}

// Reusable scratch object for internal allocation-free heightfield queries
const _internalRoadScratch = {
  dist: 0,
  signedOffset: 0,
  x: 0,
  y: 0,
  z: 0,
  tx: 0,
  tz: 1,
  rx: -1,
  rz: 0,
  slopeY: 0,
  yaw: 0,
  s: 0,
  idx: 0,
  curv: 0
};

/**
 * Find the exact closest point on the mountain road polyline to (x, z).
 * Pass an optional `out` object to avoid per-frame allocations in hot physics loops.
 */
export function findClosestMountainRoad(x, z, out = null) {
  if (x < 405) return null;
  const gx = Math.floor(x / GRID_CELL);
  const gz = Math.floor(z / GRID_CELL);
  const segs = roadGrid.get(gridKey(gx, gz));
  if (!segs || segs.length === 0) return null;

  let bestDistSq = Infinity;
  let bestIdx = -1;
  let bestProj = 0;
  let bestPx = 0;
  let bestPz = 0;

  for (let k = 0; k < segs.length; k++) {
    const i = segs[k];
    const a = MOUNTAIN_SAMPLES[i];
    const b = MOUNTAIN_SAMPLES[i + 1];
    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const abLenSq = abx * abx + abz * abz || 1;
    let proj = ((x - a.x) * abx + (z - a.z) * abz) / abLenSq;
    if (proj < 0) proj = 0;
    else if (proj > 1) proj = 1;
    const px = a.x + abx * proj;
    const pz = a.z + abz * proj;
    const dx = x - px;
    const dz = z - pz;
    const dSq = dx * dx + dz * dz;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestIdx = i;
      bestProj = proj;
      bestPx = px;
      bestPz = pz;
    }
  }

  if (bestIdx < 0) return null;

  const a = MOUNTAIN_SAMPLES[bestIdx];
  const b = MOUNTAIN_SAMPLES[bestIdx + 1];
  const py = a.y + (b.y - a.y) * bestProj;
  const tx = a.tx + (b.tx - a.tx) * bestProj;
  const tz = a.tz + (b.tz - a.tz) * bestProj;
  const tLen = Math.hypot(tx, tz) || 1;
  const ntx = tx / tLen;
  const ntz = tz / tLen;
  const rx = -ntz;
  const rz = ntx;
  const signedOffset = (x - bestPx) * rx + (z - bestPz) * rz;
  const slopeY = a.slopeY + (b.slopeY - a.slopeY) * bestProj;

  const res = out || {};
  res.dist = Math.sqrt(bestDistSq);
  res.signedOffset = signedOffset;
  res.x = bestPx;
  res.y = py;
  res.z = bestPz;
  res.tx = ntx;
  res.tz = ntz;
  res.rx = rx;
  res.rz = rz;
  res.slopeY = slopeY;
  res.yaw = Math.atan2(ntx, ntz);
  res.s = a.s + (b.s - a.s) * bestProj;
  res.idx = bestIdx;
  res.curv = a.curv + (b.curv - a.curv) * bestProj;
  return res;
}

/**
 * Natural rugged Al Hajar rocky mountain heightfield (smoothly rises from 0 at x = MOUNTAIN_START_X).
 */
function mountainRawHeight(x, z) {
  if (x <= MOUNTAIN_START_X) return 0;
  const u = Math.max(0, Math.min(1, (x - MOUNTAIN_START_X) / 1180));
  const ramp = u * u * (3 - 2 * u); // smooth S-curve from foothills to peaks

  // Broad Al Hajar massif rising toward the east (~185m peaks)
  let h = ramp * 168;

  // Dramatic rocky canyon ridges & crags (multi-frequency deterministic trig ridges)
  const r1 = Math.sin(x * 0.0048 + z * 0.0031) * Math.cos(z * 0.0042 - x * 0.0021);
  const r2 = Math.abs(Math.sin(x * 0.0095 - z * 0.0072 + 1.2)); // sharp mountain ridge crests!
  const r3 = Math.sin(x * 0.021 + z * 0.018) * 0.5 + Math.cos(x * 0.015 - z * 0.024) * 0.5;
  const r4 = Math.sin(x * 0.045 + z * 0.039);

  h += ramp * (r1 * 48 + (1 - r2) * 52 + r3 * 16 + r4 * 4.5);

  // Towering flanking Al Hajar backdrop peaks around the eastern/northern/southern rim
  const rimEast = Math.max(0, (x - 1540) / 260);
  h += rimEast * rimEast * 92;
  const rimNS = Math.max(0, (Math.abs(z) - 790) / 220);
  h += rimNS * rimNS * ramp * 75;

  // Soft valley basin between city and foothills
  const foothillBlend = Math.max(0, Math.min(1, (x - MOUNTAIN_START_X) / 140));
  return Math.max(0, h * foothillBlend);
}

/**
 * Exact ground elevation at ANY world coordinate (x, z).
 * Smoothly blends the carved touge road bed into the surrounding Al Hajar mountain cliffs.
 * Zero allocations — safe in hot fixed-timestep physics loops!
 */
export function getGroundHeight(x, z) {
  if (x <= MOUNTAIN_START_X) return 0;

  const rawH = mountainRawHeight(x, z);
  const near = findClosestMountainRoad(x, z, _internalRoadScratch);
  if (!near) return rawH;

  const shoulderW = MOUNTAIN_ROAD_HALF_WIDTH + 2.8;
  const blendOuter = 54.0;
  if (near.dist <= shoulderW) {
    return near.y;
  }
  if (near.dist < blendOuter) {
    const t = (near.dist - shoulderW) / (blendOuter - shoulderW);
    const s = t * t * (3 - 2 * t);
    return near.y + (rawH - near.y) * s;
  }
  return rawH;
}

/**
 * Alias for `getGroundHeight(x, z)` so callers using either name work seamlessly.
 */
export function getTerrainHeight(x, z) {
  return getGroundHeight(x, z);
}

// Surface physics properties table (asphalt / gravel / desert / sand)
export const SURFACE_PROPS = {
  asphalt: { surface: 'asphalt', gripMultiplier: 1.0, rollingResistMultiplier: 1.0 },
  gravel: { surface: 'gravel', gripMultiplier: 0.78, rollingResistMultiplier: 1.55 },
  desert: { surface: 'desert', gripMultiplier: 0.72, rollingResistMultiplier: 1.85 },
  sand: { surface: 'sand', gripMultiplier: 0.68, rollingResistMultiplier: 2.0 }
};

function classifySurface(x, z, near) {
  if (x < -450) return SURFACE_PROPS.sand;
  if (x > MOUNTAIN_START_X) {
    if (near && near.dist <= MOUNTAIN_ROAD_HALF_WIDTH + 0.6) {
      return SURFACE_PROPS.asphalt;
    }
    return SURFACE_PROPS.gravel;
  }
  // City corridor (-450..455, -875..875): asphalt / urban pavement; outskirts -> desert
  if (z < -875 || z > 875 || x > 445) {
    if (near && near.dist <= MOUNTAIN_ROAD_HALF_WIDTH + 0.6) {
      return SURFACE_PROPS.asphalt;
    }
    return SURFACE_PROPS.desert;
  }
  return SURFACE_PROPS.asphalt;
}

/**
 * Returns full ground height, surface normal, surface material grip/drag, and road proximity
 * metadata at (x, z).
 * Pass an optional `out` object (and optional `out._roadScratch`) for zero allocations per frame!
 */
export function getTerrainData(x, z, out = null) {
  const res = out || {};

  if (x <= MOUNTAIN_START_X) {
    // Still check mountain connector road between x = 405..455 so transitions are seamless
    let near = null;
    if (x >= 405) {
      const roadTarget = out ? (out._roadScratch || (out._roadScratch = {})) : null;
      near = findClosestMountainRoad(x, z, roadTarget);
    }
    const surf = classifySurface(x, z, near);
    res.y = 0;
    res.nx = 0;
    res.ny = 1;
    res.nz = 0;
    res.onMountainRoad = !!(near && near.dist <= MOUNTAIN_ROAD_HALF_WIDTH + 1.5);
    res.inMountainRegion = false;
    res.surface = surf.surface;
    res.gripMultiplier = surf.gripMultiplier;
    res.rollingResistMultiplier = surf.rollingResistMultiplier;
    res.road = near;
    return res;
  }

  const roadTarget = out ? (out._roadScratch || (out._roadScratch = {})) : null;
  const near = findClosestMountainRoad(x, z, roadTarget);
  const onRoad = !!(near && near.dist <= MOUNTAIN_ROAD_HALF_WIDTH + 1.5);
  const y = getGroundHeight(x, z);

  // Finite-difference surface normal (fast, allocation-free & exact for both road & slopes)
  const eps = 1.1;
  const hL = getGroundHeight(x - eps, z);
  const hR = getGroundHeight(x + eps, z);
  const hD = getGroundHeight(x, z - eps);
  const hU = getGroundHeight(x, z + eps);
  const nx = hL - hR;
  const ny = 2 * eps;
  const nz = hD - hU;
  const nLen = Math.hypot(nx, ny, nz) || 1;
  const surf = classifySurface(x, z, near);

  res.y = y;
  res.nx = nx / nLen;
  res.ny = ny / nLen;
  res.nz = nz / nLen;
  res.onMountainRoad = onRoad;
  res.inMountainRegion = x > MOUNTAIN_START_X + 10;
  res.surface = surf.surface;
  res.gripMultiplier = surf.gripMultiplier;
  res.rollingResistMultiplier = surf.rollingResistMultiplier;
  res.road = near;
  return res;
}

/**
 * Convenience surface & elevation query returning `{ surface, gripMultiplier,
 * rollingResistMultiplier, y, nx, ny, nz, onMountainRoad, inMountainRegion, road }`.
 * Supports optional `out` object for zero-GC physics loops.
 */
export function getSurfaceInfo(x, z, out = null) {
  return getTerrainData(x, z, out);
}

/**
 * Samples a slice of the mountain spline for Uphill Touge, Downhill Touge, or Full Mountain Loop races.
 */
export function getMountainRouteSlice(startIdx, endIdx, step = 1) {
  const pts = [];
  if (startIdx <= endIdx) {
    for (let i = startIdx; i <= endIdx; i += step) {
      const s = MOUNTAIN_SAMPLES[Math.min(MOUNTAIN_SAMPLES.length - 1, i)];
      pts.push({ x: s.x, y: s.y, z: s.z, yaw: s.yaw, curv: s.curv });
    }
  } else {
    for (let i = startIdx; i >= endIdx; i -= step) {
      const s = MOUNTAIN_SAMPLES[Math.max(0, i)];
      pts.push({
        x: s.x,
        y: s.y,
        z: s.z,
        yaw: Math.atan2(-s.tx, -s.tz),
        curv: -s.curv
      });
    }
  }
  return pts;
}

// =========================================================================
// PS1 RETRO PIXEL-ART TEXTURE & GTE VERTEX-SNAP HELPERS
// =========================================================================
const BAYER_4 = [
  0, 8, 2, 10,
  12, 4, 14, 6,
  3, 11, 1, 9,
  15, 7, 13, 5
];
function bayerNorm(x, y) {
  return (BAYER_4[((y & 3) << 2) | (x & 3)] + 0.5) / 16.0;
}

function makePixelCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (ctx) ctx.imageSmoothingEnabled = false;
  return { c, ctx };
}

function finalizePS1Texture(canvas, { wrapS = THREE.RepeatWrapping, wrapT = THREE.RepeatWrapping, repeatX = 1, repeatY = 1, srgb = true } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = wrapS;
  tex.wrapT = wrapT;
  tex.repeat.set(repeatX, repeatY);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.anisotropy = 1;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Lightweight PS1 GTE clip-space vertex snap for roadside props/gantries/boulders.
 * Continuous road, terrain & guardrail ribbons remain unsnapped for clean sightlines.
 */
function applyMountainPS1Snap(material, gridX = 240, gridY = 180) {
  if (!material || material.userData?.ps1SnapApplied) return material;
  material.userData = material.userData || {};
  material.userData.ps1SnapApplied = true;
  const gx = Number(gridX).toFixed(1);
  const gy = Number(gridY).toFixed(1);
  const prevCompile = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    if (prevCompile) prevCompile(shader, renderer);
    shader.vertexShader = shader.vertexShader.replace(
      '#include <project_vertex>',
      /* glsl */ `
      #include <project_vertex>
      if (gl_Position.w > 2.0) {
        vec2 ps1Ndc = gl_Position.xy / gl_Position.w;
        if (abs(ps1Ndc.x) < 1.25 && abs(ps1Ndc.y) < 1.25) {
          vec2 ps1Grid = vec2(${gx}, ${gy});
          ps1Ndc = floor(ps1Ndc * ps1Grid + 0.5) / ps1Grid;
          gl_Position.xy = ps1Ndc * gl_Position.w;
        }
      }
      `
    );
  };
  material.customProgramCacheKey = () => `ps1-mtn-snap-${gx}x${gy}`;
  return material;
}

/**
 * Crisp 128x128 PS1 Bayer-dithered Mountain Touge Asphalt with dusty terracotta shoulders,
 * dual lane racing tire tracks, tar cracks, white edge lines, and iconic double-yellow centerline.
 */
function createTougeAsphaltTexture() {
  const w = 128;
  const h = 128;
  const { c, ctx } = makePixelCanvas(w, h);

  let seed = 7711;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const b = bayerNorm(x, y);
      let lum = 52 + Math.floor((rand() - 0.5) * 18);
      let r = lum + 2;
      let g = lum + 1;
      let bl = lum + 6;

      // Dusty Al Hajar terracotta shoulder blending with 4x4 Bayer dithering
      const edgeDist = Math.min(x, w - 1 - x);
      if (edgeDist < 14) {
        const dust = (1 - edgeDist / 14) * 0.92;
        if (dust > b) {
          const dTone = 148 + Math.floor((rand() - 0.5) * 20);
          r = dTone + 18;
          g = dTone - 14;
          bl = dTone - 44;
        }
      } else {
        // Darker racing-line tire tracks in both touge lanes (x ~ 36 and x ~ 92)
        const dL = Math.abs(x - 36);
        const dR = Math.abs(x - 92);
        const minTrack = Math.min(dL, dR);
        if (minTrack < 11) {
          const wear = (1 - minTrack / 11) * 0.72;
          if (wear > b) {
            r -= 11;
            g -= 11;
            bl -= 10;
          }
        }
        // Subtle warm desert grit pixels blown across canyon road
        if (rand() < 0.10) {
          r += 16;
          g += 10;
          bl += 2;
        }
      }

      // Quantize slightly for crisp PS1 RGB555 texture feel
      r = Math.max(18, Math.min(220, Math.round(r / 4) * 4));
      g = Math.max(18, Math.min(200, Math.round(g / 4) * 4));
      bl = Math.max(20, Math.min(190, Math.round(bl / 4) * 4));
      ctx.fillStyle = `rgb(${r},${g},${bl})`;
      ctx.fillRect(x, y, 1, 1);
    }
  }

  // Crisp 1px jagged mountain tar-sealed cracks
  ctx.fillStyle = '#1b1d22';
  for (let i = 0; i < 3; i++) {
    let cx = 20 + Math.floor(rand() * 88);
    let cy = Math.floor(rand() * h);
    const steps = 16 + Math.floor(rand() * 20);
    for (let s = 0; s < steps; s++) {
      ctx.fillRect(cx & 127, cy & 127, 1, 1);
      cy += 1;
      if (rand() < 0.45) cx += rand() < 0.5 ? -1 : 1;
    }
  }

  // Crisp pixel white outer edge lines
  ctx.fillStyle = '#e8ecf0';
  ctx.fillRect(7, 0, 2, h);
  ctx.fillRect(w - 9, 0, 2, h);

  // Iconic double-yellow Touge no-passing center line
  ctx.fillStyle = '#eab326';
  ctx.fillRect(61, 0, 2, h);
  ctx.fillRect(65, 0, 2, h);

  return finalizePS1Texture(c, {
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.RepeatWrapping,
    srgb: true
  });
}

/**
 * Crisp 128x128 PS1 Bayer-dithered Al Hajar sandstone & desert rock strata texture.
 */
function createMountainRockTexture() {
  const size = 128;
  const { c, ctx } = makePixelCanvas(size, size);

  let seed = 31337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Precompute subtle seamless tileable blotches
  const blotches = [];
  for (let i = 0; i < 28; i++) {
    blotches.push({
      x: rand() * size,
      y: rand() * size,
      r: 8 + rand() * 18,
      sign: rand() < 0.5 ? -1 : 1
    });
  }

  // 5-tone retro sandstone/rock palette (multiplied by vertex colors in material!)
  const palette = [
    [146, 134, 122],
    [172, 160, 146],
    [194, 182, 168],
    [212, 202, 188],
    [228, 220, 208]
  ];

  for (let y = 0; y < size; y++) {
    const strata = Math.sin((y / size) * Math.PI * 6) * 0.22 + Math.sin((y / size) * Math.PI * 14) * 0.10;
    for (let x = 0; x < size; x++) {
      let val = 0.52 + strata + (rand() - 0.5) * 0.22;

      // Seamlessly wrapped mineral variation
      for (let k = 0; k < blotches.length; k++) {
        const bl = blotches[k];
        let dx = Math.abs(x - bl.x);
        let dy = Math.abs(y - bl.y);
        if (dx > size * 0.5) dx = size - dx;
        if (dy > size * 0.5) dy = size - dy;
        const d = Math.hypot(dx, dy);
        if (d < bl.r) {
          val += bl.sign * (1 - d / bl.r) * 0.22;
        }
      }

      // 4x4 Bayer ordered dithering across quantized rock palette steps
      const clamped = Math.max(0, Math.min(0.999, val));
      const scaled = clamped * (palette.length - 1);
      const baseIdx = Math.floor(scaled);
      const frac = scaled - baseIdx;
      const idx = Math.min(palette.length - 1, baseIdx + (frac > bayerNorm(x, y) ? 1 : 0));
      const col = palette[idx];
      ctx.fillStyle = `rgb(${col[0]},${col[1]},${col[2]})`;
      ctx.fillRect(x, y, 1, 1);
    }
  }

  return finalizePS1Texture(c, {
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    repeatX: 32,
    repeatY: 36,
    srgb: true
  });
}

/**
 * Crisp 64x64 PS1 coursed stone retaining embankment texture for cliffside road skirts.
 */
function createRetainingStoneTexture() {
  const size = 64;
  const { c, ctx } = makePixelCanvas(size, size);
  ctx.fillStyle = '#473c33';
  ctx.fillRect(0, 0, size, size);

  const rowH = 8;
  const blockW = 16;
  for (let row = 0; row < size / rowH; row++) {
    const y = row * rowH;
    const shift = (row % 2) * (blockW / 2);
    for (let x = -blockW; x < size + blockW; x += blockW) {
      const bx = x + shift;
      const h = ((row * 31 + x * 17) & 15) - 7;
      const r = 122 + h;
      const g = 104 + h;
      const b = 88 + h;
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(bx + 1, y + 1, blockW - 2, rowH - 2);
      ctx.fillStyle = `rgb(${r + 22},${g + 18},${b + 14})`;
      ctx.fillRect(bx + 1, y + 1, blockW - 2, 1);
      ctx.fillStyle = `rgb(${r - 22},${g - 20},${b - 18})`;
      ctx.fillRect(bx + 1, y + rowH - 2, blockW - 2, 1);
    }
  }

  return finalizePS1Texture(c, {
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    srgb: true
  });
}

/**
 * Crisp 64x32 PS1 corrugated W-beam steel guardrail texture with periodic reflective markers.
 */
function createGuardrailTexture() {
  const w = 64;
  const h = 32;
  const { c, ctx } = makePixelCanvas(w, h);

  // Horizontal galvanized steel W-beam shading bands
  const bands = [
    '#e4eaef', '#c8d1da', '#9aa4b0', '#7e8894',
    '#cfd7df', '#eef3f7', '#b4bec9', '#6e7782'
  ];
  const bh = h / bands.length;
  for (let i = 0; i < bands.length; i++) {
    ctx.fillStyle = bands[i];
    ctx.fillRect(0, i * bh, w, bh);
  }
  // Vertical seam & bolt pixels
  ctx.fillStyle = '#4e5660';
  ctx.fillRect(0, 0, 2, h);
  ctx.fillRect(3, 6, 2, 2);
  ctx.fillRect(3, 22, 2, 2);
  // Crisp amber/red roadside safety reflector tab
  ctx.fillStyle = '#f2f4f7';
  ctx.fillRect(28, 11, 8, 10);
  ctx.fillStyle = '#e02820';
  ctx.fillRect(29, 12, 6, 8);

  return finalizePS1Texture(c, {
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
    srgb: true
  });
}

/**
 * Crisp 128x64 PS1 pixel-art UAE red/white hairpin warning chevron sign.
 */
function createChevronSignTexture() {
  const { c, ctx } = makePixelCanvas(128, 64);
  ctx.fillStyle = '#f0f3f7';
  ctx.fillRect(0, 0, 128, 64);
  ctx.strokeStyle = '#14171d';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 124, 60);

  // Bold UAE red warning chevrons
  ctx.fillStyle = '#d42020';
  for (let i = 0; i < 3; i++) {
    const ox = 14 + i * 37;
    ctx.beginPath();
    ctx.moveTo(ox, 8);
    ctx.lineTo(ox + 18, 8);
    ctx.lineTo(ox + 34, 32);
    ctx.lineTo(ox + 18, 56);
    ctx.lineTo(ox, 56);
    ctx.lineTo(ox + 16, 32);
    ctx.closePath();
    ctx.fill();
  }

  return finalizePS1Texture(c, {
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
    srgb: true
  });
}

/**
 * Crisp 512x112 PS1 pixel-art UAE Mountain Arch Gantry banner with joined RTL Arabic.
 */
function createMountainArchTexture(title, arabic, sub) {
  const { c, ctx } = makePixelCanvas(512, 112);
  const tex = finalizePS1Texture(c, {
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
    srgb: true
  });

  const draw = () => {
    ctx.imageSmoothingEnabled = false;
    // Stepped PS1 desert-terracotta horizontal gradient bands
    const bands = ['#562916', '#6b341b', '#844120', '#964c24', '#844120', '#6b341b', '#562916'];
    const bw = Math.ceil(512 / bands.length);
    for (let i = 0; i < bands.length; i++) {
      ctx.fillStyle = bands[i];
      ctx.fillRect(i * bw, 0, bw, 112);
    }

    // Subtle Bayer dither sheen along top strip
    ctx.fillStyle = 'rgba(255, 224, 168, 0.10)';
    for (let y = 6; y < 22; y++) {
      for (let x = 6; x < 506; x += 2) {
        if ((x + y) % 4 === 0) ctx.fillRect(x, y, 1, 1);
      }
    }

    ctx.strokeStyle = '#f6c878';
    ctx.lineWidth = 4;
    ctx.strokeRect(5, 5, 502, 102);

    ctx.save();
    ctx.direction = 'rtl';
    ctx.fillStyle = '#ffdf9e';
    ctx.font = '700 22px "Cairo", "Noto Sans Arabic", Tahoma, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(arabic, 256, 31);
    ctx.restore();

    ctx.direction = 'ltr';
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 23px "Space Grotesk", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, 256, 64);

    ctx.fillStyle = '#f6d298';
    ctx.font = '600 13px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(sub, 256, 90);
    tex.needsUpdate = true;
  };
  draw();
  if (typeof document !== 'undefined' && document.fonts && document.fonts.ready) {
    document.fonts.ready.then(draw);
  }
  return tex;
}

// =========================================================================
// 3D MOUNTAIN WORLD BUILDER (PS1 RETRO STYLE + INSTANCED PROPS)
// =========================================================================
export function buildMountainRegion(
  scene,
  glowTex = null,
  emissiveMaterials = null,
  streetLampHalos = null,
  lampWorldPositions = null
) {
  const group = new THREE.Group();
  group.name = 'AlHajarMountainRegion';
  scene.add(group);

  const rockTex = createMountainRockTexture();
  let terrainMesh = null;
  let roadMesh = null;

  // 1. Displaced Al Hajar Mountain Terrain Mesh (x: 455..1840, z: -1040..1040)
  {
    const xMin = MOUNTAIN_START_X;
    const xMax = 1840;
    const zMin = -1040;
    const zMax = 1040;
    const segX = 148;
    const segZ = 160;
    const w = xMax - xMin;
    const d = zMax - zMin;

    const geo = new THREE.PlaneGeometry(w, d, segX, segZ);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);

    const colSand = new THREE.Color('#c8ae88');
    const colFoothill = new THREE.Color('#b0835c');
    const colCliff = new THREE.Color('#7f553c');
    const colPeak = new THREE.Color('#9a8572');
    const colRoadBed = new THREE.Color('#5a4e44');
    const tmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i) + (xMin + xMax) * 0.5;
      const wz = pos.getZ(i) + (zMin + zMax) * 0.5;
      const wy = getGroundHeight(wx, wz);
      pos.setXYZ(i, wx, wy - 0.16, wz); // cleanly below road ribbon to guarantee zero z-fighting!
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();

    const nor = geo.attributes.normal;
    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i);
      const wy = pos.getY(i);
      const wz = pos.getZ(i);
      const ny = Math.max(0, Math.min(1, nor.getY(i)));
      const steepness = 1 - ny; // 0 = flat, 1 = vertical cliff
      const elev = Math.max(0, Math.min(1, wy / 170));

      tmp.copy(colSand).lerp(colFoothill, Math.min(1, elev * 1.6));
      tmp.lerp(colPeak, Math.max(0, (elev - 0.55) / 0.45));
      tmp.lerp(colCliff, Math.min(1, steepness * 1.9));

      // Subtle darker rocky shoulder right next to the carved road bed
      const near = findClosestMountainRoad(wx, wz, _internalRoadScratch);
      if (near && near.dist < MOUNTAIN_ROAD_HALF_WIDTH + 6.5) {
        tmp.lerp(colRoadBed, 0.55);
      }

      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const terrainMat = new THREE.MeshStandardMaterial({
      map: rockTex,
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.02,
      envMapIntensity: 0.35
    });
    terrainMesh = new THREE.Mesh(geo, terrainMat);
    terrainMesh.receiveShadow = true;
    group.add(terrainMesh);
  }

  // 2. Smooth Mountain Touge Asphalt Ribbon + PS1 Coursed Stone Retaining Embankment Skirts
  {
    const n = MOUNTAIN_SAMPLES.length;
    const hw = MOUNTAIN_ROAD_HALF_WIDTH;
    const positions = [];
    const uvs = [];
    const indices = [];

    // Retaining wall embankment skirts with UVs for crisp PS1 stone block tiling
    const skirtPos = [];
    const skirtUvs = [];
    const skirtIdx = [];

    for (let i = 0; i < n; i++) {
      const s = MOUNTAIN_SAMPLES[i];
      const lx = s.x - s.rx * hw;
      const lz = s.z - s.rz * hw;
      const rx = s.x + s.rx * hw;
      const rz = s.z + s.rz * hw;

      // Tuck seamlessly under Al Asayel intersection patch (y = 0.012) at x <= 432,
      // then smoothly lift to +0.04 above mountain terrain east of x = 456!
      const cityBlend = Math.max(0, Math.min(1, (s.x - 432) / 24));
      const y = s.y + 0.008 + cityBlend * 0.032;

      positions.push(lx, y, lz, rx, y, rz);
      const v = s.s / 18.0;
      uvs.push(0, v, 1, v);

      if (i < n - 1) {
        const a = i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        // CCW from above (+Y normal)
        indices.push(a, b, c, b, d, c);
      }

      // Retaining wall embankment on both outer edges extending 14m downward into mountain terrain.
      // Recess skirt top beneath flat city sidewalk when x < 458 so zero stone pokes onto city streets!
      const skirtTopDrop = s.x < 458 ? 0.22 : 0.02;
      const syTop = y - skirtTopDrop;
      const slx = s.x - s.rx * (hw + 0.28);
      const slz = s.z - s.rz * (hw + 0.28);
      const srx = s.x + s.rx * (hw + 0.28);
      const srz = s.z + s.rz * (hw + 0.28);
      skirtPos.push(
        slx, syTop, slz, slx - s.rx * 3.8, syTop - 14, slz - s.rz * 3.8,
        srx, syTop, srz, srx + s.rx * 3.8, syTop - 14, srz + s.rz * 3.8
      );
      const su = s.s / 8.0;
      skirtUvs.push(su, 0, su, 2.2, su, 0, su, 2.2);

      if (i < n - 1) {
        const base = i * 4;
        const next = (i + 1) * 4;
        skirtIdx.push(base, base + 1, next, base + 1, next + 1, next);
        skirtIdx.push(base + 2, next + 2, base + 3, base + 3, next + 2, next + 3);
      }
    }

    const roadGeo = new THREE.BufferGeometry();
    roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    roadGeo.setIndex(indices);
    roadGeo.computeVertexNormals();

    const tougeTex = createTougeAsphaltTexture();
    const roadMat = new THREE.MeshStandardMaterial({
      map: tougeTex,
      roughness: 0.86,
      metalness: 0.04,
      envMapIntensity: 0.50
    });
    roadMesh = new THREE.Mesh(roadGeo, roadMat);
    roadMesh.receiveShadow = true;
    group.add(roadMesh);

    const skirtGeo = new THREE.BufferGeometry();
    skirtGeo.setAttribute('position', new THREE.Float32BufferAttribute(skirtPos, 3));
    skirtGeo.setAttribute('uv', new THREE.Float32BufferAttribute(skirtUvs, 2));
    skirtGeo.setIndex(skirtIdx);
    skirtGeo.computeVertexNormals();
    const stoneTex = createRetainingStoneTexture();
    const skirtMat = new THREE.MeshStandardMaterial({
      map: stoneTex,
      roughness: 0.94,
      metalness: 0.03,
      side: THREE.DoubleSide
    });
    const skirtMesh = new THREE.Mesh(skirtGeo, skirtMat);
    skirtMesh.receiveShadow = true;
    group.add(skirtMesh);
  }

  // 3. Continuous PS1 Galvanized Steel Touge Guardrails + Instanced Posts along both edges (x >= 505)
  {
    const railTex = createGuardrailTexture();
    const railMat = new THREE.MeshStandardMaterial({
      map: railTex,
      roughness: 0.38,
      metalness: 0.78,
      side: THREE.DoubleSide
    });
    const postMat = new THREE.MeshStandardMaterial({ color: 0x5d646e, roughness: 0.52, metalness: 0.68 });

    const rPos = [];
    const rUvs = [];
    const rIdx = [];
    const postTransforms = [];
    let vertCursor = 0;

    for (const side of [-1, 1]) {
      const off = side * MOUNTAIN_GUARDRAIL_OFFSET;
      let prevIdx = -1;
      for (let i = 0; i < MOUNTAIN_SAMPLES.length; i += 2) {
        const s = MOUNTAIN_SAMPLES[i];
        if (s.x < 505) {
          prevIdx = -1;
          continue;
        }
        const gx = s.x + s.rx * off;
        const gz = s.z + s.rz * off;
        const yBot = s.y + 0.50;
        const yTop = s.y + 0.88;
        const u = s.s / 6.0;
        rPos.push(gx, yBot, gz, gx, yTop, gz);
        rUvs.push(u, 0, u, 1);
        if (prevIdx >= 0) {
          rIdx.push(prevIdx, prevIdx + 1, vertCursor, prevIdx + 1, vertCursor + 1, vertCursor);
        }
        prevIdx = vertCursor;
        vertCursor += 2;

        if (i % 4 === 0) {
          postTransforms.push({ x: gx, y: s.y + 0.44, z: gz, yaw: s.yaw });
        }
      }
    }

    const railGeo = new THREE.BufferGeometry();
    railGeo.setAttribute('position', new THREE.Float32BufferAttribute(rPos, 3));
    railGeo.setAttribute('uv', new THREE.Float32BufferAttribute(rUvs, 2));
    railGeo.setIndex(rIdx);
    railGeo.computeVertexNormals();
    group.add(new THREE.Mesh(railGeo, railMat));

    const postGeo = new THREE.BoxGeometry(0.12, 0.88, 0.12);
    const postInst = new THREE.InstancedMesh(postGeo, postMat, postTransforms.length);
    const dummy = new THREE.Object3D();
    postTransforms.forEach((pt, idx) => {
      dummy.position.set(pt.x, pt.y, pt.z);
      dummy.rotation.set(0, pt.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      postInst.setMatrixAt(idx, dummy.matrix);
    });
    postInst.instanceMatrix.needsUpdate = true;
    group.add(postInst);
  }

  // 4. Instanced Reflective Red/White Hairpin Chevron Signs + Instanced Mountain Touge Streetlamps!
  {
    const chevTex = createChevronSignTexture();
    const chevMat = applyMountainPS1Snap(
      new THREE.MeshStandardMaterial({
        map: chevTex,
        emissiveMap: chevTex,
        emissive: new THREE.Color(0xffdfd4),
        emissiveIntensity: 0.2,
        roughness: 0.34,
        side: THREE.DoubleSide
      }),
      280,
      210
    );
    if (emissiveMaterials) emissiveMaterials.push({ mat: chevMat, base: 0.85 });

    const signGeo = new THREE.PlaneGeometry(2.1, 1.05);
    const poleGeo = new THREE.CylinderGeometry(0.06, 0.07, 2.2, 6);
    const poleMat = applyMountainPS1Snap(
      new THREE.MeshStandardMaterial({ color: 0x454b54, roughness: 0.48, metalness: 0.68 })
    );

    const lampMetalMat = applyMountainPS1Snap(
      new THREE.MeshStandardMaterial({ color: 0x3b424c, roughness: 0.38, metalness: 0.78 })
    );
    const lampHeadMat = applyMountainPS1Snap(
      new THREE.MeshStandardMaterial({
        color: 0xfff0d4,
        emissive: 0xffcf88,
        emissiveIntensity: 0.4
      })
    );
    if (emissiveMaterials) emissiveMaterials.push({ mat: lampHeadMat, base: 1.65 });

    const dummy = new THREE.Object3D();
    const chevronSigns = [];
    const lampPosts = [];

    for (let i = 16; i < MOUNTAIN_SAMPLES.length - 16; i += 4) {
      const s = MOUNTAIN_SAMPLES[i];
      if (s.x < 540) continue;

      // Place reflective chevron boards cleanly behind the guardrail on the OUTSIDE of sharp hairpins!
      if (Math.abs(s.curv) > 0.0052 && i % 8 === 0) {
        const outerSide = s.curv > 0 ? 1 : -1;
        const off = outerSide * (MOUNTAIN_GUARDRAIL_OFFSET + 0.95);
        const sx = s.x + s.rx * off;
        const sz = s.z + s.rz * off;
        const rotY = s.yaw + (outerSide > 0 ? Math.PI * 0.82 : -Math.PI * 0.82);
        chevronSigns.push({ x: sx, y: s.y, z: sz, rotY });
      }

      // Warm mountain solar streetlamps at hairpins & along summit ridge
      const isSummit = Math.abs(i - SUMMIT_SAMPLE_IDX) < 30;
      const lampStep = isSummit || Math.abs(s.curv) > 0.005 ? 12 : 24;
      if (i % lampStep === 0) {
        const side = (i / 4) % 2 === 0 ? 1 : -1;
        const off = side * (MOUNTAIN_GUARDRAIL_OFFSET + 0.65);
        const lx = s.x + s.rx * off;
        const lz = s.z + s.rz * off;
        lampPosts.push({ x: lx, y: s.y, z: lz, yaw: s.yaw, side });
      }
    }

    // Batch all chevron poles & boards into 2 InstancedMeshes (per game-dev batching principle!)
    if (chevronSigns.length > 0) {
      const chevPoleInst = new THREE.InstancedMesh(poleGeo, poleMat, chevronSigns.length);
      const chevBoardInst = new THREE.InstancedMesh(signGeo, chevMat, chevronSigns.length);
      chevronSigns.forEach((cs, idx) => {
        dummy.position.set(cs.x, cs.y + 1.1, cs.z);
        dummy.rotation.set(0, cs.rotY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        chevPoleInst.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(cs.x, cs.y + 1.75, cs.z);
        dummy.updateMatrix();
        chevBoardInst.setMatrixAt(idx, dummy.matrix);
      });
      chevPoleInst.instanceMatrix.needsUpdate = true;
      chevBoardInst.instanceMatrix.needsUpdate = true;
      group.add(chevPoleInst, chevBoardInst);
    }

    const lpGeo = new THREE.CylinderGeometry(0.10, 0.15, 8.2, 8);
    const armGeo = new THREE.BoxGeometry(2.4, 0.12, 0.14);
    const bulbGeo = new THREE.BoxGeometry(0.75, 0.12, 0.30);
    const lpInst = new THREE.InstancedMesh(lpGeo, lampMetalMat, lampPosts.length);
    const armInst = new THREE.InstancedMesh(armGeo, lampMetalMat, lampPosts.length);
    const bulbInst = new THREE.InstancedMesh(bulbGeo, lampHeadMat, lampPosts.length);

    lampPosts.forEach((lp, idx) => {
      dummy.position.set(lp.x, lp.y + 4.1, lp.z);
      dummy.rotation.set(0, lp.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      lpInst.setMatrixAt(idx, dummy.matrix);

      // Arm reaches inward over the mountain road
      const inward = -lp.side * 1.1;
      const rx = -Math.cos(lp.yaw);
      const rz = Math.sin(lp.yaw);
      const bx = lp.x + rx * inward * 1.6;
      const bz = lp.z + rz * inward * 1.6;
      dummy.position.set(lp.x + rx * inward, lp.y + 8.15, lp.z + rz * inward);
      dummy.updateMatrix();
      armInst.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(bx, lp.y + 8.05, bz);
      dummy.updateMatrix();
      bulbInst.setMatrixAt(idx, dummy.matrix);

      if (lampWorldPositions) {
        lampWorldPositions.push({ x: bx, y: lp.y + 8.0, z: bz });
      }

      if (glowTex && streetLampHalos) {
        const halo = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: glowTex,
            color: 0xffd28c,
            transparent: true,
            opacity: 0.0,
            blending: THREE.AdditiveBlending,
            depthWrite: false
          })
        );
        halo.position.set(bx, lp.y + 7.9, bz);
        halo.scale.set(5.6, 5.6, 1);
        group.add(halo);
        streetLampHalos.push(halo);
      }
    });
    lpInst.instanceMatrix.needsUpdate = true;
    armInst.instanceMatrix.needsUpdate = true;
    bulbInst.instanceMatrix.needsUpdate = true;
    group.add(lpInst, armInst, bulbInst);
  }

  // 5. Mountain Entrance Gantries & Jebel Jais Summit Overlook Platform!
  const archStoneMat = applyMountainPS1Snap(
    new THREE.MeshStandardMaterial({ color: 0xb79b78, roughness: 0.84, metalness: 0.05 })
  );
  const archSteelMat = applyMountainPS1Snap(
    new THREE.MeshStandardMaterial({ color: 0x3b4048, roughness: 0.36, metalness: 0.76 })
  );
  const archSpan = MOUNTAIN_ROAD_HALF_WIDTH * 2 + 2.8;
  const archColGeo = new THREE.BoxGeometry(1.4, 9.2, 1.6);
  const archBeamGeo = new THREE.BoxGeometry(archSpan + 1.6, 2.8, 1.3);
  const archFaceGeo = new THREE.PlaneGeometry(archSpan - 0.8, 2.5);

  const addMountainArch = (sampleIdx, title, arabic, sub) => {
    const s = MOUNTAIN_SAMPLES[sampleIdx];
    const ag = new THREE.Group();
    ag.position.set(s.x, s.y, s.z);
    ag.rotation.y = s.yaw;

    for (const sx of [-archSpan * 0.5, archSpan * 0.5]) {
      const col = new THREE.Mesh(archColGeo, archStoneMat);
      col.position.set(sx, 4.6, 0);
      col.castShadow = true;
      ag.add(col);
    }
    const beam = new THREE.Mesh(archBeamGeo, archSteelMat);
    beam.position.set(0, 8.6, 0);
    ag.add(beam);

    const tex = createMountainArchTexture(title, arabic, sub);
    const mat = applyMountainPS1Snap(
      new THREE.MeshStandardMaterial({
        map: tex,
        emissiveMap: tex,
        emissive: new THREE.Color(0xffe0b2),
        emissiveIntensity: 0.3,
        roughness: 0.32
      }),
      280,
      210
    );
    if (emissiveMaterials) emissiveMaterials.push({ mat, base: 0.72 });

    const front = new THREE.Mesh(archFaceGeo, mat);
    front.position.set(0, 8.6, 0.68);
    const back = front.clone();
    back.rotation.y = Math.PI;
    back.position.z = -0.68;
    ag.add(front, back);
    group.add(ag);
  };

  addMountainArch(24, 'JEBEL JAIS MOUNTAIN PASS', 'ممر جبل جيس الجبلي', 'AL HAJAR TOUGE  •  ELEVATION 148M');
  addMountainArch(SUMMIT_SAMPLE_IDX, 'JEBEL JAIS SUMMIT · 148M', 'قمة جبل جيس', 'DUBAI SKYLINE OVERLOOK  •  TOUGE APEX');
  addMountainArch(MOUNTAIN_SAMPLES.length - 26, 'NORTH CANYON TOUGE', 'وادي الشمال الجبلي', 'EMIRATES TOWERS  •  DOWNTOWN DUBAI');

  // Summit Viewing Deck cantilevered off the western rim overlooking Dubai (aligned cleanly outside guardrail!)
  const deckPos = { x: SUMMIT_POINT.x - 16.5, z: SUMMIT_POINT.z };
  {
    const sp = SUMMIT_POINT;
    // Place on the western (-X) side of the summit road with guaranteed > 1.5m clearance outside guardrail
    const westSide = sp.rx < 0 ? 1 : -1;
    const deckLat = MOUNTAIN_GUARDRAIL_OFFSET + 8.6; // 16.45m center from road -> inner edge at 9.45m (> 7.85m rail!)
    deckPos.x = sp.x + sp.rx * westSide * deckLat;
    deckPos.z = sp.z + sp.rz * westSide * deckLat;

    const deck = new THREE.Group();
    deck.position.set(deckPos.x, sp.y - 0.1, deckPos.z);
    deck.rotation.y = sp.yaw;

    const deckMat = applyMountainPS1Snap(
      new THREE.MeshStandardMaterial({ color: 0x9b8e7e, roughness: 0.84 })
    );
    const glassRail = applyMountainPS1Snap(
      new THREE.MeshPhysicalMaterial({
        color: 0x8cc4e8,
        roughness: 0.12,
        transparent: true,
        opacity: 0.42,
        clearcoat: 0.8
      })
    );
    const slab = new THREE.Mesh(new THREE.BoxGeometry(13.6, 0.8, 26), deckMat);
    slab.position.y = -0.2;
    slab.receiveShadow = true;
    // Outer cliff-edge glass rail faces away from the road
    const outerX = -westSide * 6.7;
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.1, 26), glassRail);
    rail.position.set(outerX, 0.75, 0);
    const support = new THREE.Mesh(new THREE.BoxGeometry(8, 26, 18), deckMat);
    support.position.set(-outerX * 0.25, -13, 0);
    deck.add(slab, rail, support);
    group.add(deck);
  }

  // 6. Instanced Faceted PS1 Al Hajar Boulders & Rock Outcrops (strictly outside road + guardrail + deck!)
  {
    const boulderGeo = new THREE.DodecahedronGeometry(1.0, 1);
    const bp = boulderGeo.attributes.position;
    for (let i = 0; i < bp.count; i++) {
      const vx = bp.getX(i);
      const vy = bp.getY(i);
      const vz = bp.getZ(i);
      const jitter = 0.78 + 0.36 * Math.sin(vx * 5.2 + vz * 4.1) * Math.cos(vy * 6.3);
      bp.setXYZ(i, vx * jitter, vy * jitter * 0.78, vz * jitter);
    }
    bp.needsUpdate = true;
    boulderGeo.computeVertexNormals();

    const boulderMat = applyMountainPS1Snap(
      new THREE.MeshStandardMaterial({
        color: 0x9c765a,
        map: rockTex,
        roughness: 0.95,
        metalness: 0.03,
        flatShading: true
      })
    );
    let rSeed = 5150;
    const rrand = () => {
      rSeed = (rSeed * 16807) % 2147483647;
      return (rSeed - 1) / 2147483646;
    };

    const rocks = [];
    for (let i = 0; i < 460; i++) {
      const rx = 500 + rrand() * 1240;
      const rz = -940 + rrand() * 1880;
      const sc = 1.6 + rrand() * 7.2;
      const sx = sc * (0.9 + rrand() * 0.55);
      const sy = sc * (0.65 + rrand() * 0.48);
      const sz = sc * (0.9 + rrand() * 0.55);
      const maxHorizRadius = Math.max(sx, sz) * 1.18;

      // Guarantee zero boulder clipping with road, guardrails, chevrons, or summit deck!
      const near = findClosestMountainRoad(rx, rz, _internalRoadScratch);
      if (near && near.dist < MOUNTAIN_GUARDRAIL_OFFSET + maxHorizRadius + 3.5) continue;
      if (Math.hypot(rx - deckPos.x, rz - deckPos.z) < 22 + maxHorizRadius) continue;

      const ry = getGroundHeight(rx, rz);
      rocks.push({ x: rx, y: ry - sy * 0.25, z: rz, sx, sy, sz, rot: rrand() * Math.PI * 2 });
    }

    const rockInst = new THREE.InstancedMesh(boulderGeo, boulderMat, rocks.length);
    const dummy = new THREE.Object3D();
    rocks.forEach((rk, idx) => {
      dummy.position.set(rk.x, rk.y, rk.z);
      dummy.rotation.set(0, rk.rot, 0);
      dummy.scale.set(rk.sx, rk.sy, rk.sz);
      dummy.updateMatrix();
      rockInst.setMatrixAt(idx, dummy.matrix);
    });
    rockInst.instanceMatrix.needsUpdate = true;
    group.add(rockInst);
  }

  return { group, terrainMesh, roadMesh, summitPoint: SUMMIT_POINT };
}
