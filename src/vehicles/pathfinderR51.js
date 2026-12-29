import * as THREE from 'three';
import { createDubaiPlateTexture, createGlowSpriteTexture } from '../world/textures.js';

/**
 * Detailed PS1-Era Flagship 3D Model — 2007 Nissan Pathfinder R51 SE (4.0L V6 4x4)
 * Inspired by Gran Turismo 2 / Need for Speed: High Stakes / Underground 2 hero vehicle artistry:
 * - Sculpted faceted low-poly geometry (clean 10–16 segment curves & crisp 2-segment chamfers)
 * - Handcrafted THREE.NearestFilter pixel-art detail textures (multi-reflector headlamps,
 *   jewel tail lamps, honeycomb chrome V-grille, door shut-lines & fuel door, 4 distinct PS1
 *   alloy wheel designs + A/T tire tread & sidewall, backlit amber analog gauges & bronze center stack)
 * - Full 3D Visual Customization (`applyCustomization(config)`): 10 paint colors + 3 finishes,
 *   4 front bumpers (including desert bullbar & widebody aero), 3 hoods (including carbon scoop),
 *   4 spoilers (up to carbon GT wing), 3 roof setups (including expedition rack + glowing LED bar),
 *   4 wheel designs × 5 wheel finishes × 5 caliper colors, 3 window tints, 6 neon underglow colors,
 *   3 exhaust configs (single/dual/quad) with live flickering blue N2O exhaust flames, ride-height
 *   lowering (`setRideHeight(offsetM)`), and live custom Dubai license plates!
 * - Zero per-frame GC allocations & 100% unobstructed Cockpit View over the Red Brawn hood!
 */

export const R51_PAINT_SWATCHES = [
  { id: 'red-brawn', name: 'Red Brawn SE', hex: '#941a24', metalness: 0.46, clearcoat: 1.0 },
  { id: 'pearl-white', name: 'Pearl White', hex: '#eeece6', metalness: 0.34, clearcoat: 1.0 },
  { id: 'desert-sand', name: 'Desert Sand', hex: '#c7b293', metalness: 0.46, clearcoat: 0.96 },
  { id: 'super-black', name: 'Super Black', hex: '#181a20', metalness: 0.48, clearcoat: 1.0 },
  { id: 'storm-gray', name: 'Storm Gray', hex: '#505863', metalness: 0.56, clearcoat: 0.96 },
  { id: 'canteen-blue', name: 'Canteen Blue', hex: '#203f68', metalness: 0.52, clearcoat: 0.98 },
  { id: 'bayside-blue', name: 'Bayside Blue', hex: '#1355c4', metalness: 0.58, clearcoat: 1.0 },
  { id: 'emirati-gold', name: 'Emirati Gold', hex: '#cfa036', metalness: 0.68, clearcoat: 1.0 },
  { id: 'sunset-orange', name: 'Sunset Orange', hex: '#e3531a', metalness: 0.50, clearcoat: 1.0 },
  { id: 'emerald-metallic', name: 'Emerald Metallic', hex: '#0d6b47', metalness: 0.62, clearcoat: 1.0 }
];

const WHEEL_FINISH_HEX = {
  silver: 0xcfd6df,
  gunmetal: 0x4b535e,
  bronze: 0x966e3b,
  black: 0x181b20,
  gold: 0xd4a638
};

const CALIPER_HEX = {
  silver: 0x9ca5b0,
  red: 0xd92323,
  gold: 0xd9a326,
  blue: 0x1e6be6,
  lime: 0x76e61e
};

const UNDERGLOW_HEX = {
  off: 0x000000,
  amber: 0xff9d1c,
  cyan: 0x1ce8ff,
  red: 0xff2438,
  green: 0x22ff6e,
  purple: 0xb03cff
};

const WINDOW_TINT_LEVELS = {
  light: { front: 0.56, rear: 0.72, colorFront: 0xffffff, colorRear: 0xe6edf5 },
  medium: { front: 0.78, rear: 0.88, colorFront: 0xffffff, colorRear: 0xd4dde6 },
  limo: { front: 0.92, rear: 0.97, colorFront: 0x6e7b88, colorRear: 0x454e58 }
};

// =========================================================================
// PS1 PIXEL-ART CANVAS TEXTURE FACTORIES (THREE.NearestFilter, NO MIPMAPS)
// =========================================================================

function makePixelCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  return { c, ctx };
}

function finalizePixelTex(canvas, { repeatX = 1, repeatY = 1, srgb = true, clamp = true } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.anisotropy = 1;
  if (clamp) {
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
  } else {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function enforcePixelFilter(tex) {
  if (!tex) return tex;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.anisotropy = 1;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Crisp pixel-art carbon-fiber weave texture (32x32, repeating) for hoods, wings & aero splitters
 */
function createPixelCarbonTexture() {
  const { c, ctx } = makePixelCanvas(32, 32);
  ctx.fillStyle = '#15181e';
  ctx.fillRect(0, 0, 32, 32);
  for (let y = 0; y < 32; y += 4) {
    for (let x = 0; x < 32; x += 4) {
      const diag = ((x + y) / 4) % 2 === 0;
      ctx.fillStyle = diag ? '#2b303a' : '#1b1f26';
      ctx.fillRect(x, y, 4, 2);
      ctx.fillStyle = diag ? '#3c4350' : '#12151a';
      ctx.fillRect(x + 1, y, 2, 1);
      ctx.fillStyle = diag ? '#1a1e25' : '#2f3540';
      ctx.fillRect(x, y + 2, 4, 2);
    }
  }
  return finalizePixelTex(c, { repeatX: 5, repeatY: 5, srgb: true, clamp: false });
}

/**
 * Crisp pixel-art hood louver vent mesh texture (64x32)
 */
function createPixelHoodVentTexture() {
  const { c, ctx } = makePixelCanvas(64, 32);
  ctx.fillStyle = '#0e1015';
  ctx.fillRect(0, 0, 64, 32);
  ctx.fillStyle = '#242932';
  ctx.fillRect(2, 2, 60, 28);
  for (let y = 5; y < 28; y += 5) {
    ctx.fillStyle = '#080a0d';
    ctx.fillRect(5, y, 54, 3);
    ctx.fillStyle = '#424a56';
    ctx.fillRect(5, y - 1, 54, 1);
  }
  return finalizePixelTex(c, { srgb: true, clamp: true });
}

/**
 * Crisp pixel-art multi-cell roof LED lightbar texture (96x16)
 */
function createPixelLedBarTexture() {
  const { c, ctx } = makePixelCanvas(96, 16);
  ctx.fillStyle = '#14171d';
  ctx.fillRect(0, 0, 96, 16);
  for (let i = 0; i < 12; i++) {
    const x = 3 + i * 7.6;
    ctx.fillStyle = '#5a6472';
    ctx.fillRect(Math.round(x), 2, 6, 12);
    ctx.fillStyle = '#eef7ff';
    ctx.fillRect(Math.round(x) + 1, 3, 4, 10);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(Math.round(x) + 2, 5, 2, 6);
  }
  return finalizePixelTex(c, { srgb: true, clamp: true });
}

/**
 * Crisp pixel-art multi-reflector headlamp texture (96x64)
 */
function createPixelHeadlampTexture(side = 1) {
  const w = 96;
  const h = 64;
  const { c, ctx } = makePixelCanvas(w, h);

  ctx.fillStyle = '#181c22';
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#8b95a2';
  ctx.fillRect(3, 3, w - 6, h - 6);
  ctx.fillStyle = '#b9c3ce';
  ctx.fillRect(5, 5, w - 10, h - 10);

  ctx.fillStyle = '#525b67';
  ctx.fillRect(5, 5, w - 10, 6);
  ctx.fillStyle = '#e7edf3';
  ctx.fillRect(5, h - 10, w - 10, 4);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
  for (let y = 12; y < h - 10; y += 4) {
    ctx.fillRect(6, y, w - 12, 1);
  }

  const drawBowl = (cx, cy, r, warmCore) => {
    for (let dy = -r - 2; dy <= r + 2; dy++) {
      for (let dx = -r - 2; dx <= r + 2; dx++) {
        const d = Math.hypot(dx, dy);
        const px = Math.round(cx + dx);
        const py = Math.round(cy + dy);
        if (px < 4 || px >= w - 4 || py < 4 || py >= h - 4) continue;
        if (d <= r + 2 && d > r) {
          ctx.fillStyle = '#3b434e';
          ctx.fillRect(px, py, 1, 1);
        } else if (d <= r) {
          const ang = Math.atan2(dy, dx);
          const facet = Math.floor(((ang + Math.PI) / (Math.PI * 2)) * 8);
          let col;
          if (d < r * 0.24) col = warmCore ? '#fffdf0' : '#ffffff';
          else if (d < r * 0.45) col = warmCore ? '#fff0c2' : '#eef5ff';
          else if (d < r * 0.72) col = facet % 2 === 0 ? '#dce4ed' : '#9aa6b5';
          else col = facet % 2 === 0 ? '#bac5d2' : '#6c7785';
          ctx.fillStyle = col;
          ctx.fillRect(px, py, 1, 1);
        }
      }
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(Math.round(cx) - 4, Math.round(cy), 9, 1);
    ctx.fillRect(Math.round(cx), Math.round(cy) - 4, 1, 9);
  };

  const outerCx = side === 1 ? 66 : 30;
  const innerCx = side === 1 ? 29 : 67;
  drawBowl(outerCx, 33, 18, true);
  drawBowl(innerCx, 34, 15, false);

  const cornerX = side === 1 ? w - 15 : 5;
  ctx.fillStyle = '#d98218';
  ctx.fillRect(cornerX, 7, 10, 14);
  ctx.fillStyle = '#ffbe48';
  ctx.fillRect(cornerX + 2, 9, 6, 8);
  ctx.fillStyle = '#fff0b8';
  ctx.fillRect(cornerX + 3, 10, 3, 3);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
  for (let i = 0; i < 42; i++) {
    const x = 14 + i;
    const y = 10 + Math.floor(i * 0.9);
    if (x < w - 6 && y < h - 6) ctx.fillRect(x, y, 5, 2);
  }
  ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
  for (let i = 0; i < 30; i++) {
    const x = 44 + i;
    const y = 8 + Math.floor(i * 0.9);
    if (x < w - 6 && y < h - 6) ctx.fillRect(x, y, 3, 1);
  }

  return finalizePixelTex(c, { srgb: true, clamp: true });
}

function createPixelAmberLensTexture() {
  const { c, ctx } = makePixelCanvas(32, 32);
  ctx.fillStyle = '#994c08';
  ctx.fillRect(0, 0, 32, 32);
  ctx.fillStyle = '#d97a14';
  ctx.fillRect(2, 2, 28, 28);
  for (let y = 3; y < 29; y += 3) {
    ctx.fillStyle = '#f29b26';
    ctx.fillRect(3, y, 26, 2);
    ctx.fillStyle = '#a8570c';
    ctx.fillRect(3, y + 2, 26, 1);
  }
  for (let x = 4; x < 28; x += 4) {
    ctx.fillStyle = 'rgba(255, 232, 160, 0.35)';
    ctx.fillRect(x, 3, 1, 26);
  }
  ctx.fillStyle = '#ffd670';
  ctx.fillRect(11, 11, 10, 10);
  ctx.fillStyle = '#fff2c2';
  ctx.fillRect(14, 14, 4, 4);
  return finalizePixelTex(c, { srgb: true, clamp: true });
}

function createPixelFogLampTexture() {
  const { c, ctx } = makePixelCanvas(32, 32);
  ctx.fillStyle = '#1d2026';
  ctx.fillRect(0, 0, 32, 32);
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const d = Math.hypot(x - 15.5, y - 15.5);
      if (d > 14.5) continue;
      if (d > 12.5) ctx.fillStyle = '#535c68';
      else if (d > 8.5) ctx.fillStyle = (x + y) % 2 === 0 ? '#bcc6d0' : '#96a1ad';
      else if (d > 4.2) ctx.fillStyle = '#ebe6d8';
      else ctx.fillStyle = '#fff9e6';
      ctx.fillRect(x, y, 1, 1);
    }
  }
  ctx.fillStyle = 'rgba(60, 68, 78, 0.25)';
  for (let y = 6; y <= 26; y += 4) ctx.fillRect(4, y, 24, 1);
  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.fillRect(9, 7, 4, 2);
  ctx.fillRect(11, 9, 3, 2);
  return finalizePixelTex(c, { srgb: true, clamp: true });
}

function createPixelTailLampTexture(zone = 'red') {
  const w = 48;
  const h = zone === 'red' ? 64 : 28;
  const { c, ctx } = makePixelCanvas(w, h);

  ctx.fillStyle = '#1a0a0c';
  ctx.fillRect(0, 0, w, h);

  if (zone === 'red') {
    ctx.fillStyle = '#7e0c14';
    ctx.fillRect(2, 2, w - 4, h - 4);
    for (let y = 4; y < h - 4; y += 4) {
      for (let x = 4; x < w - 4; x += 4) {
        const checker = ((x + y) / 4) % 2 === 0;
        ctx.fillStyle = checker ? '#b81620' : '#961018';
        ctx.fillRect(x, y, 3, 3);
        ctx.fillStyle = '#d82b34';
        ctx.fillRect(x, y, 1, 1);
      }
    }
    for (const cy of [20, 44]) {
      for (let dy = -10; dy <= 10; dy++) {
        for (let dx = -10; dx <= 10; dx++) {
          const d = Math.hypot(dx, dy);
          if (d <= 10) {
            ctx.fillStyle = d < 3.5 ? '#ff7c7c' : d < 7 ? '#ea242c' : '#b8121a';
            ctx.fillRect(24 + dx, cy + dy, 1, 1);
          }
        }
      }
    }
    ctx.fillStyle = 'rgba(255, 220, 220, 0.35)';
    ctx.fillRect(5, 5, w - 10, 2);
    ctx.fillRect(7, 9, 10, 2);
  } else if (zone === 'amber') {
    ctx.fillStyle = '#8e450a';
    ctx.fillRect(2, 2, w - 4, h - 4);
    for (let y = 3; y < h - 3; y += 3) {
      ctx.fillStyle = '#e58616';
      ctx.fillRect(3, y, w - 6, 2);
      ctx.fillStyle = '#a8550c';
      ctx.fillRect(3, y + 2, w - 6, 1);
    }
    for (let x = 6; x < w - 6; x += 5) {
      ctx.fillStyle = 'rgba(255, 236, 175, 0.36)';
      ctx.fillRect(x, 3, 1, h - 6);
    }
    ctx.fillStyle = '#ffd166';
    ctx.fillRect(16, 8, 16, 10);
    ctx.fillStyle = '#fff0b8';
    ctx.fillRect(21, 11, 6, 4);
  } else {
    ctx.fillStyle = '#757e88';
    ctx.fillRect(2, 2, w - 4, h - 4);
    for (let y = 3; y < h - 3; y += 3) {
      for (let x = 3; x < w - 3; x += 3) {
        const bright = ((x + y) / 3) % 2 === 0;
        ctx.fillStyle = bright ? '#e6ecf2' : '#bcc6d0';
        ctx.fillRect(x, y, 2, 2);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(x, y, 1, 1);
      }
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(18, 9, 12, 10);
    ctx.fillStyle = '#cfd8e2';
    ctx.fillRect(17, 8, 14, 1);
  }

  return finalizePixelTex(c, { srgb: true, clamp: true });
}

function createPixelFrontGrilleTexture() {
  const w = 128;
  const h = 48;
  const { c, ctx } = makePixelCanvas(w, h);

  ctx.fillStyle = '#090b0e';
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#12151a';
  for (let y = 4; y < h; y += 6) {
    ctx.fillRect(2, y, w - 4, 2);
  }

  for (let row = 0; row < 12; row++) {
    const cy = row * 4 + 2;
    const shift = (row % 2) * 3;
    for (let col = 0; col < 22; col++) {
      const cx = col * 6 + shift;
      ctx.fillStyle = '#07090c';
      ctx.fillRect(cx + 1, cy, 3, 2);
      ctx.fillStyle = '#3a414d';
      ctx.fillRect(cx, cy - 1, 5, 1);
      ctx.fillRect(cx, cy, 1, 2);
      ctx.fillRect(cx + 4, cy, 1, 2);
      ctx.fillStyle = '#5c6675';
      ctx.fillRect(cx + 1, cy - 1, 2, 1);
    }
  }

  ctx.fillStyle = 'rgba(0, 0, 0, 0.52)';
  ctx.fillRect(0, 0, w, 5);
  ctx.fillRect(0, h - 4, w, 4);

  return finalizePixelTex(c, { srgb: true, clamp: true });
}

function createPixelNissanLogoTexture() {
  const { c, ctx } = makePixelCanvas(64, 24);
  ctx.clearRect(0, 0, 64, 24);
  ctx.fillStyle = '#dce3eb';
  ctx.fillRect(2, 4, 60, 16);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(3, 5, 58, 3);
  ctx.fillStyle = '#6f7986';
  ctx.fillRect(2, 18, 60, 2);
  ctx.fillStyle = '#181c22';
  ctx.font = 'bold 11px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('NISSAN', 32, 13);
  return finalizePixelTex(c, { srgb: true, clamp: true });
}

function createPixelSideBodyTexture(side = 1) {
  const W = 256;
  const H = 80;
  const { c, ctx } = makePixelCanvas(W, H);
  ctx.clearRect(0, 0, W, H);

  const zToX = (z) =>
    side === 1 ? Math.round(((2.18 - z) / 4.36) * W) : Math.round(((z + 2.18) / 4.36) * W);
  const yToY = (y) => Math.round(((1.22 - y) / 0.78) * H);

  const drawSeamLine = (z0, y0, z1, y1, thick = 1) => {
    const x0 = zToX(z0);
    const py0 = yToY(y0);
    const x1 = zToX(z1);
    const py1 = yToY(y1);
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(py1 - py0), 1);
    for (let i = 0; i <= steps; i++) {
      const px = Math.round(x0 + ((x1 - x0) * i) / steps);
      const py = Math.round(py0 + ((py1 - py0) * i) / steps);
      ctx.fillStyle = 'rgba(12, 8, 10, 0.72)';
      ctx.fillRect(px, py, thick, thick);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.fillRect(px + (side === 1 ? 1 : -1), py, 1, 1);
    }
  };

  const shoulderY = yToY(1.13);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.fillRect(0, shoulderY, W, 3);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.07)';
  ctx.fillRect(0, shoulderY + 3, W, 3);

  const sillY = yToY(0.55);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.20)';
  ctx.fillRect(0, sillY, W, H - sillY);

  const mX0 = Math.min(zToX(0.94), zToX(-0.94));
  const mX1 = Math.max(zToX(0.94), zToX(-0.94));
  const mY = yToY(0.73);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
  ctx.fillRect(mX0, mY - 1, mX1 - mX0, 1);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.16)';
  ctx.fillRect(mX0, mY, mX1 - mX0, 5);
  ctx.fillStyle = 'rgba(10, 8, 10, 0.56)';
  ctx.fillRect(mX0, mY + 5, mX1 - mX0, 1);

  drawSeamLine(0.78, 1.21, 0.79, 0.72, 1);
  drawSeamLine(0.79, 0.72, 0.85, 0.46, 1);
  drawSeamLine(-0.15, 1.21, -0.15, 0.46, 1);
  drawSeamLine(-1.04, 1.21, -1.04, 0.90, 1);
  drawSeamLine(-1.04, 0.90, -0.96, 0.66, 1);
  drawSeamLine(-0.96, 0.66, -0.92, 0.46, 1);
  drawSeamLine(0.84, 0.48, -0.92, 0.48, 1);
  drawSeamLine(1.94, 0.86, 1.88, 0.50, 1);
  drawSeamLine(-1.92, 0.74, -1.86, 0.48, 1);

  const fx = zToX(0.92);
  const fy = yToY(1.03);
  ctx.fillStyle = 'rgba(20, 22, 26, 0.65)';
  ctx.fillRect(fx - 5, fy - 2, 11, 5);
  ctx.fillStyle = '#e8eef5';
  ctx.fillRect(fx - 4, fy - 1, 9, 3);
  ctx.fillStyle = '#8b95a2';
  ctx.fillRect(fx - 4, fy + 1, 9, 1);

  if (side === 1) {
    const fdX = zToX(-1.56);
    const fdY = yToY(1.04);
    const fw = 12;
    const fh = 11;
    ctx.fillStyle = 'rgba(10, 8, 10, 0.78)';
    ctx.fillRect(fdX - 6, fdY - 5, fw, 1);
    ctx.fillRect(fdX - 6, fdY + 5, fw, 1);
    ctx.fillRect(fdX - 6, fdY - 5, 1, fh);
    ctx.fillRect(fdX + 5, fdY - 5, 1, fh);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.fillRect(fdX - 5, fdY - 4, fw - 2, 1);
    ctx.fillStyle = 'rgba(10, 8, 10, 0.65)';
    ctx.fillRect(fdX + 3, fdY - 1, 2, 3);
  }

  ctx.globalCompositeOperation = 'destination-out';
  for (const az of [1.42, -1.43]) {
    const wx = zToX(az);
    const wy = yToY(0.43);
    const rx = Math.round((0.49 / 4.36) * W);
    const ry = Math.round((0.49 / 0.78) * H);
    ctx.beginPath();
    ctx.ellipse(wx, wy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';

  return finalizePixelTex(c, { srgb: true, clamp: true });
}

/**
 * 4 Distinct Crisp PS1 Pixel-Art Wheel Face Textures (96x96, neutral bright tones so
 * `wheelColor` material tinting works across silver/gunmetal/bronze/black/gold!):
 *  - 'stock-6spoke': OEM 2007 R51 SE 6-spoke alloy
 *  - 'deep-5spoke': Deep-dish 5-spoke street/drift star wheel
 *  - 'rally-mesh': Classic multi-spoke BBS / desert rally basketweave mesh
 *  - 'te37-6spoke': Iconic JDM/NFS 6-spoke concave racing wheel
 */
function createPixelWheelFaceTexture(style = 'stock-6spoke') {
  const S = 96;
  const cx = S / 2;
  const cy = S / 2;
  const { c, ctx } = makePixelCanvas(S, S);
  ctx.clearRect(0, 0, S, S);

  // Outer lip & recessed brake drum cavity
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const d = Math.hypot(x - cx, y - cy);
      if (d > 46) continue;
      if (d > 42) {
        ctx.fillStyle = (x + y) % 3 === 0 ? '#ffffff' : '#d8e0e8';
      } else if (d > 38) {
        ctx.fillStyle = style === 'deep-5spoke' ? '#bcc6d2' : '#788290';
      } else if (d > 33) {
        ctx.fillStyle = '#181c22';
      } else if (d > 16) {
        ctx.fillStyle = Math.floor(d) % 3 === 0 ? '#505864' : '#383e48';
      } else {
        ctx.fillStyle = '#22272f';
      }
      ctx.fillRect(x, y, 1, 1);
    }
  }

  if (style === 'stock-6spoke' || style === 'te37-6spoke') {
    const isTe37 = style === 'te37-6spoke';
    for (let s = 0; s < 6; s++) {
      const ang = (s * Math.PI) / 3;
      const cos = Math.cos(ang);
      const sin = Math.sin(ang);
      for (let r = 11; r <= 42; r++) {
        const halfW = isTe37 ? 5.2 + (r / 42) * 1.4 : 4.2 + (r / 42) * 3.8;
        for (let t = -Math.ceil(halfW); t <= Math.ceil(halfW); t++) {
          const px = Math.round(cx + cos * r - sin * t);
          const py = Math.round(cy + sin * r + cos * t);
          if (px < 0 || px >= S || py < 0 || py >= S) continue;
          let col;
          if (Math.abs(t) > halfW - 1.2) col = '#6f7986';
          else if (t < -0.5) col = '#f6f9fc';
          else if (t < 1.5) col = '#dce4ec';
          else col = '#b2bcc8';
          ctx.fillStyle = col;
          ctx.fillRect(px, py, 1, 1);
        }
      }
    }
    // TE37 racing lip accent stripe
    if (isTe37) {
      for (let a = 0; a < 90; a++) {
        const rad = (a / 90) * Math.PI * 2;
        if (a % 30 < 6) {
          ctx.fillStyle = '#ff3630';
          ctx.fillRect(Math.round(cx + Math.cos(rad) * 43), Math.round(cy + Math.sin(rad) * 43), 2, 2);
        }
      }
    }
  } else if (style === 'deep-5spoke') {
    // Bold deep-dish 5-spoke star with polished step lip
    for (let s = 0; s < 5; s++) {
      const ang = (s * Math.PI * 2) / 5 - Math.PI / 2;
      const cos = Math.cos(ang);
      const sin = Math.sin(ang);
      for (let r = 10; r <= 39; r++) {
        const halfW = 6.2 - (r / 39) * 1.4;
        for (let t = -Math.ceil(halfW); t <= Math.ceil(halfW); t++) {
          const px = Math.round(cx + cos * r - sin * t);
          const py = Math.round(cy + sin * r + cos * t);
          if (px < 0 || px >= S || py < 0 || py >= S) continue;
          ctx.fillStyle = Math.abs(t) > halfW - 1.2 ? '#606a78' : t < 0 ? '#ffffff' : '#cfd8e2';
          ctx.fillRect(px, py, 1, 1);
        }
      }
    }
  } else {
    // Classic Rally / BBS cross-mesh basketweave (10 Y-pairs)
    for (let s = 0; s < 10; s++) {
      const baseA = (s * Math.PI * 2) / 10;
      for (const spread of [-0.15, 0.15]) {
        const ang = baseA + spread;
        const cos = Math.cos(ang);
        const sin = Math.sin(ang);
        for (let r = 13; r <= 41; r++) {
          const px = Math.round(cx + cos * r);
          const py = Math.round(cy + sin * r);
          ctx.fillStyle = '#eef4fa';
          ctx.fillRect(px - 1, py - 1, 3, 3);
          ctx.fillStyle = '#9aa6b4';
          ctx.fillRect(px + 1, py + 1, 1, 1);
        }
      }
    }
    // Cross-web inner ring
    for (let a = 0; a < 96; a++) {
      const rad = (a / 96) * Math.PI * 2;
      ctx.fillStyle = '#cfd8e2';
      ctx.fillRect(Math.round(cx + Math.cos(rad) * 26) - 1, Math.round(cy + Math.sin(rad) * 26) - 1, 3, 3);
    }
  }

  // Center hub bowl & 6 chrome lug nuts
  for (let y = cy - 15; y <= cy + 15; y++) {
    for (let x = cx - 15; x <= cx + 15; x++) {
      const d = Math.hypot(x - cx, y - cy);
      if (d <= 14.5) {
        ctx.fillStyle = d > 12.5 ? '#808a98' : d > 8.5 ? '#cfd7e0' : '#eef4fa';
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  for (let s = 0; s < 6; s++) {
    const ang = (s * Math.PI) / 3 + Math.PI / 6;
    const lx = Math.round(cx + Math.cos(ang) * 11);
    const ly = Math.round(cy + Math.sin(ang) * 11);
    ctx.fillStyle = '#323842';
    ctx.fillRect(lx - 2, ly - 2, 4, 4);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(lx - 1, ly - 1, 2, 2);
  }

  // Center cap emblem
  ctx.fillStyle = '#4a5260';
  ctx.fillRect(cx - 5, cy - 5, 10, 10);
  ctx.fillStyle = '#e6edf4';
  ctx.fillRect(cx - 4, cy - 4, 8, 8);
  ctx.fillStyle = style === 'rally-mesh' ? '#c82026' : '#586270';
  ctx.fillRect(cx - 3, cy - 3, 6, 6);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(cx - 4, cy - 1, 8, 2);

  return finalizePixelTex(c, { srgb: true, clamp: true });
}

function createPixelTireTreadTexture() {
  const { c, ctx } = makePixelCanvas(64, 64);
  ctx.fillStyle = '#181a1f';
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = '#0d0e12';
  ctx.fillRect(0, 14, 64, 4);
  ctx.fillRect(0, 30, 64, 4);
  ctx.fillRect(0, 46, 64, 4);
  for (let x = 0; x < 64; x += 8) {
    ctx.fillStyle = '#282c34';
    ctx.fillRect(x + 1, 2, 6, 11);
    ctx.fillRect((x + 4) % 64, 51, 6, 11);
    ctx.fillStyle = '#333842';
    ctx.fillRect(x + 1, 2, 6, 2);
    ctx.fillRect((x + 4) % 64, 51, 6, 2);
    ctx.fillStyle = '#252830';
    ctx.fillRect((x + 2) % 64, 19, 5, 10);
    ctx.fillRect((x + 5) % 64, 35, 5, 10);
    ctx.fillStyle = '#30353f';
    ctx.fillRect((x + 2) % 64, 19, 5, 2);
    ctx.fillRect((x + 5) % 64, 35, 5, 2);
  }
  return finalizePixelTex(c, { repeatX: 6, repeatY: 1, srgb: true, clamp: false });
}

function createPixelTireSidewallTexture() {
  const S = 96;
  const cx = S / 2;
  const cy = S / 2;
  const { c, ctx } = makePixelCanvas(S, S);
  ctx.clearRect(0, 0, S, S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const d = Math.hypot(x - cx, y - cy);
      if (d < 29 || d > 47) continue;
      const ang = Math.atan2(y - cy, x - cx);
      if (d > 42.5) {
        const lug = Math.floor(((ang + Math.PI) / (Math.PI * 2)) * 24) % 2 === 0;
        ctx.fillStyle = lug ? '#2b3038' : '#15171c';
      } else if (Math.abs(d - 38.5) < 0.9 || Math.abs(d - 32.5) < 0.8) {
        ctx.fillStyle = '#2c313a';
      } else {
        ctx.fillStyle = '#1b1e24';
      }
      ctx.fillRect(x, y, 1, 1);
    }
  }
  ctx.fillStyle = '#9aa3af';
  ctx.font = 'bold 6px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const labels = ['ALL-TERRAIN', '265/65R17', 'NISSAN A/T', '4X4 RADIAL'];
  for (let i = 0; i < 4; i++) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((i * Math.PI) / 2);
    ctx.fillText(labels[i], 0, -35.5);
    ctx.restore();
  }
  return finalizePixelTex(c, { srgb: true, clamp: true });
}

function createPixelStepPadTexture() {
  const { c, ctx } = makePixelCanvas(128, 32);
  ctx.fillStyle = '#16181d';
  ctx.fillRect(0, 0, 128, 32);
  for (let y = 2; y < 30; y += 6) {
    for (let x = 2; x < 126; x += 8) {
      const sh = ((y / 6) % 2) * 4;
      ctx.fillStyle = '#2d323c';
      ctx.fillRect((x + sh) % 124, y, 4, 2);
      ctx.fillStyle = '#3f4654';
      ctx.fillRect((x + sh) % 124, y, 2, 1);
    }
  }
  return finalizePixelTex(c, { repeatX: 3, repeatY: 1, srgb: true, clamp: false });
}

function createPixelTextDecalTexture(text, width = 160, height = 32, fontSize = 18) {
  const { c, ctx } = makePixelCanvas(width, height);
  ctx.clearRect(0, 0, width, height);
  ctx.font = `bold ${fontSize}px monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#14080a';
  ctx.fillText(text, width / 2 + 1, height / 2 + 2);
  ctx.fillStyle = '#cfd7e0';
  ctx.fillText(text, width / 2, height / 2 + 1);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(text, width / 2, height / 2);
  return finalizePixelTex(c, { srgb: true, clamp: true });
}

function createPixelReflectorTexture() {
  const { c, ctx } = makePixelCanvas(32, 12);
  ctx.fillStyle = '#2a080c';
  ctx.fillRect(0, 0, 32, 12);
  for (let y = 2; y < 10; y += 2) {
    for (let x = 2; x < 30; x += 2) {
      ctx.fillStyle = (x + y) % 4 === 0 ? '#e0242c' : '#a8121a';
      ctx.fillRect(x, y, 2, 2);
    }
  }
  ctx.fillStyle = '#ff7b7b';
  ctx.fillRect(3, 2, 26, 1);
  return finalizePixelTex(c, { srgb: true, clamp: true });
}

function createPixelUnderglowTexture() {
  const { c, ctx } = makePixelCanvas(64, 128);
  ctx.clearRect(0, 0, 64, 128);
  for (let y = 0; y < 128; y++) {
    for (let x = 0; x < 64; x++) {
      const nx = (x - 32) / 30;
      const ny = (y - 64) / 60;
      const d = Math.hypot(nx, ny);
      if (d > 1.0) continue;
      // Bright halo around underbody perimeter + subtle Bayer dither falloff
      const ring = Math.exp(-Math.pow((d - 0.56) * 2.5, 2)) * 0.92 + Math.max(0, 1 - d) * 0.35;
      const bayer = ((x & 1) * 2 + (y & 1)) * 0.05;
      const alpha = Math.max(0, Math.min(1, ring - bayer));
      if (alpha > 0.04) {
        ctx.fillStyle = `rgba(255,255,255,${alpha.toFixed(2)})`;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  return finalizePixelTex(c, { srgb: false, clamp: true });
}

function createPixelGaugeClusterTexture() {
  const w = 256;
  const h = 128;
  const { c, ctx } = makePixelCanvas(w, h);
  ctx.fillStyle = '#0b0d11';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#12151c';
  for (let y = 0; y < h; y += 3) ctx.fillRect(0, y, w, 1);

  const drawPixelDial = (cx, cy, r, stepCount, isTach) => {
    for (let dy = -r - 3; dy <= r + 3; dy++) {
      for (let dx = -r - 3; dx <= r + 3; dx++) {
        const d = Math.hypot(dx, dy);
        if (d > r + 3) continue;
        if (d > r + 1) ctx.fillStyle = dy < 0 ? '#cfd7e0' : '#646e7a';
        else if (d > r - 1) ctx.fillStyle = '#2c323b';
        else ctx.fillStyle = '#11141b';
        ctx.fillRect(Math.round(cx + dx), Math.round(cy + dy), 1, 1);
      }
    }
    for (let i = 0; i <= stepCount; i++) {
      const a = Math.PI * 0.78 + (i / stepCount) * Math.PI * 1.44;
      const isRed = isTach && i >= stepCount - 3;
      const major = i % 2 === 0;
      const rIn = major ? r - 9 : r - 6;
      const rOut = r - 2;
      ctx.fillStyle = isRed ? '#ff3b2f' : major ? '#ff9d3b' : '#d8dee6';
      for (let t = rIn; t <= rOut; t += 1) {
        const px = Math.round(cx + Math.cos(a) * t);
        const py = Math.round(cy + Math.sin(a) * t);
        ctx.fillRect(px, py, major ? 2 : 1, major ? 2 : 1);
      }
    }
    ctx.fillStyle = '#48505c';
    ctx.fillRect(cx - 4, cy - 4, 8, 8);
    ctx.fillStyle = '#9aa4b2';
    ctx.fillRect(cx - 2, cy - 2, 4, 4);
  };

  drawPixelDial(84, 65, 42, 16, true);
  drawPixelDial(172, 65, 42, 22, false);
  drawPixelDial(24, 82, 17, 6, false);

  ctx.font = 'bold 8px monospace';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffad4d';
  ctx.fillText('RPM', 84, 49);
  ctx.fillText('km/h', 172, 49);
  ctx.fillStyle = '#9aa6b4';
  ctx.fillText('x1000', 84, 58);
  ctx.fillText('220', 172, 58);

  ctx.fillStyle = '#241406';
  ctx.fillRect(108, 92, 40, 18);
  ctx.fillStyle = '#ff9824';
  ctx.fillRect(109, 93, 38, 1);
  ctx.font = 'bold 8px monospace';
  ctx.fillText('051074', 128, 103);

  ctx.fillStyle = '#24d16c';
  ctx.fillRect(114, 24, 5, 4);
  ctx.fillRect(137, 24, 5, 4);
  ctx.fillStyle = '#ffaa28';
  ctx.fillRect(123, 24, 10, 4);

  return finalizePixelTex(c, { srgb: true, clamp: true });
}

function createPixelCenterStackTexture() {
  const w = 128;
  const h = 160;
  const { c, ctx } = makePixelCanvas(w, h);

  ctx.fillStyle = '#8b4e2b';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#a8643c';
  ctx.fillRect(3, 3, w - 6, h - 6);
  ctx.fillStyle = 'rgba(255, 225, 195, 0.16)';
  ctx.fillRect(4, 5, w - 8, 8);
  ctx.fillRect(4, 80, w - 8, 4);

  ctx.fillStyle = '#181a1f';
  ctx.fillRect(12, 14, 104, 52);
  ctx.fillStyle = '#132436';
  ctx.fillRect(16, 18, 96, 44);
  ctx.fillStyle = '#1f3e5c';
  for (let gx = 20; gx < 110; gx += 12) ctx.fillRect(gx, 18, 1, 44);
  for (let gy = 22; gy < 60; gy += 10) ctx.fillRect(16, gy, 96, 1);
  ctx.fillStyle = '#ff9d2e';
  ctx.fillRect(58, 22, 4, 34);
  ctx.fillRect(58, 36, 26, 4);
  ctx.fillStyle = '#6ce0ff';
  ctx.font = 'bold 8px monospace';
  ctx.textAlign = 'left';
  ctx.fillText('E11 DUBAI', 20, 29);
  ctx.fillStyle = '#ffb74d';
  ctx.fillText('FM 104.8', 20, 56);

  ctx.fillStyle = '#1f2228';
  ctx.fillRect(14, 72, 100, 22);
  ctx.fillStyle = '#090a0d';
  ctx.fillRect(24, 76, 80, 4);
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = '#484f5c';
    ctx.fillRect(20 + i * 15, 84, 11, 6);
    ctx.fillStyle = '#ff9b30';
    ctx.fillRect(22 + i * 15, 86, 7, 2);
  }

  const drawKnob = (kx, ky, kr, accent) => {
    ctx.fillStyle = '#16181e';
    ctx.fillRect(kx - kr - 1, ky - kr - 1, kr * 2 + 2, kr * 2 + 2);
    ctx.fillStyle = '#3c434f';
    ctx.fillRect(kx - kr, ky - kr, kr * 2, kr * 2);
    ctx.fillStyle = '#6c7685';
    ctx.fillRect(kx - kr + 2, ky - kr + 2, kr * 2 - 4, 3);
    ctx.fillStyle = accent;
    ctx.fillRect(kx - 1, ky - kr + 2, 2, 5);
  };
  drawKnob(32, 116, 11, '#58c4ff');
  drawKnob(64, 116, 11, '#ff9d2e');
  drawKnob(96, 116, 11, '#ff5c42');

  ctx.fillStyle = '#b81c22';
  ctx.fillRect(20, 138, 16, 12);
  ctx.fillStyle = '#ff8a8a';
  ctx.fillRect(26, 141, 4, 6);

  drawKnob(88, 144, 9, '#ffaa28');
  ctx.fillStyle = '#ffe2b8';
  ctx.font = 'bold 7px monospace';
  ctx.fillText('4WD', 50, 146);

  return finalizePixelTex(c, { srgb: true, clamp: true });
}

function createPixelGlassTexture(darkPrivacy = false, defroster = false) {
  const { c, ctx } = makePixelCanvas(64, 64);
  ctx.fillStyle = darkPrivacy ? '#0b141c' : '#142430';
  ctx.fillRect(0, 0, 64, 64);

  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 64; x++) {
      if ((x + y) % 2 === 0 && y < 22) {
        ctx.fillStyle = darkPrivacy ? '#152432' : '#243c4f';
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  ctx.fillStyle = darkPrivacy ? 'rgba(160, 200, 230, 0.14)' : 'rgba(195, 228, 250, 0.22)';
  for (let i = 0; i < 64; i++) {
    ctx.fillRect(i, 63 - i, 7, 2);
    if (i < 44) ctx.fillRect(i + 18, 63 - i, 3, 1);
  }
  if (defroster) {
    ctx.fillStyle = 'rgba(110, 88, 72, 0.32)';
    for (let y = 14; y < 56; y += 6) ctx.fillRect(6, y, 52, 1);
  }
  return finalizePixelTex(c, { srgb: true, clamp: true });
}

// =========================================================================
// CRISP FACETED LOW-POLY PS1 GEOMETRY HELPERS
// =========================================================================

function extrudeSideProfile(shape, totalWidth, bevelSize = 0.045, bevelThickness = 0.055) {
  const depth = Math.max(0.02, totalWidth - bevelThickness * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevelSize > 0,
    bevelSegments: 2,
    steps: 1,
    bevelSize,
    bevelThickness,
    curveSegments: 10
  });
  geo.translate(0, 0, -depth * 0.5);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function createWheelArchFlareGeo(innerR = 0.435, outerR = 0.565, thickness = 0.105) {
  const shape = new THREE.Shape();
  const startA = -0.14;
  const endA = Math.PI + 0.14;
  shape.absarc(0, 0, outerR, startA, endA, false);
  shape.absarc(0, 0, innerR, endA, startA, true);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelSegments: 1,
    bevelSize: 0.018,
    bevelThickness: 0.022,
    curveSegments: 12
  });
  geo.translate(0, 0, -thickness * 0.5);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function createContouredTireGeo(radius = 0.395, width = 0.275) {
  const hw = width * 0.5;
  const rimR = 0.235;
  const pts = [
    new THREE.Vector2(rimR, -hw * 0.88),
    new THREE.Vector2(rimR + 0.06, -hw),
    new THREE.Vector2(radius - 0.032, -hw),
    new THREE.Vector2(radius, -hw * 0.78),
    new THREE.Vector2(radius + 0.004, 0),
    new THREE.Vector2(radius, hw * 0.78),
    new THREE.Vector2(radius - 0.032, hw),
    new THREE.Vector2(rimR + 0.06, hw),
    new THREE.Vector2(rimR, hw * 0.88)
  ];
  const geo = new THREE.LatheGeometry(pts, 16);
  geo.rotateZ(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

export function createPathfinderR51(initialColor = R51_PAINT_SWATCHES[0]) {
  const root = new THREE.Group();
  root.name = 'NissanPathfinderR51';

  const body = new THREE.Group();
  root.add(body);

  // Pixel-Art & Shared Textures (all crisp NearestFilter, no mipmaps!)
  const glowTex = createGlowSpriteTexture();
  let currentPlateCode = 'R';
  let currentPlateNumber = '51074';
  let plateTex = enforcePixelFilter(createDubaiPlateTexture(currentPlateCode, currentPlateNumber));
  const grilleTex = createPixelFrontGrilleTexture();
  const nissanLogoTex = createPixelNissanLogoTexture();
  const stepPadTex = createPixelStepPadTexture();
  const pathfinderDecalTex = createPixelTextDecalTexture('PATHFINDER', 160, 28, 17);
  const seDecalTex = createPixelTextDecalTexture('SE', 64, 28, 20);
  const reflectorTex = createPixelReflectorTexture();
  const gaugeTex = createPixelGaugeClusterTexture();
  const centerStackTex = createPixelCenterStackTexture();
  const glassTex = createPixelGlassTexture(false, false);
  const privacyGlassTex = createPixelGlassTexture(true, false);
  const rearDefrostGlassTex = createPixelGlassTexture(true, true);
  const headlampTexL = createPixelHeadlampTexture(1);
  const headlampTexR = createPixelHeadlampTexture(-1);
  const amberLensTex = createPixelAmberLensTexture();
  const fogLampTex = createPixelFogLampTexture();
  const tailRedTex = createPixelTailLampTexture('red');
  const tailAmberTex = createPixelTailLampTexture('amber');
  const tailClearTex = createPixelTailLampTexture('clear');
  const sideBodyTexL = createPixelSideBodyTexture(1);
  const sideBodyTexR = createPixelSideBodyTexture(-1);
  const tireTreadTex = createPixelTireTreadTexture();
  const tireSidewallTex = createPixelTireSidewallTexture();
  const carbonTex = createPixelCarbonTexture();
  const hoodVentTex = createPixelHoodVentTexture();
  const ledBarTex = createPixelLedBarTexture();
  const underglowTex = createPixelUnderglowTexture();

  const wheelFaceTextures = {
    'stock-6spoke': createPixelWheelFaceTexture('stock-6spoke'),
    'deep-5spoke': createPixelWheelFaceTexture('deep-5spoke'),
    'rally-mesh': createPixelWheelFaceTexture('rally-mesh'),
    'te37-6spoke': createPixelWheelFaceTexture('te37-6spoke')
  };

  // =========================================================================
  // MATERIALS (Crisp PS1 Metallic Specular + Pixel-Art Detail Textures)
  // =========================================================================
  let basePaintSwatch = initialColor || R51_PAINT_SWATCHES[0];
  let currentPaintFinish = 'metallic';

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(basePaintSwatch.hex),
    metalness: basePaintSwatch.metalness,
    roughness: 0.25,
    clearcoat: basePaintSwatch.clearcoat,
    clearcoatRoughness: 0.12,
    envMapIntensity: 1.2
  });

  const darkTrimMat = new THREE.MeshStandardMaterial({ color: 0x1a1d23, roughness: 0.68, metalness: 0.14 });
  const bullbarSteelMat = new THREE.MeshStandardMaterial({ color: 0x1e222a, roughness: 0.48, metalness: 0.55 });
  const towHookRedMat = new THREE.MeshStandardMaterial({ color: 0xd61e24, roughness: 0.34, metalness: 0.35 });
  const orangeBoardMat = new THREE.MeshStandardMaterial({ color: 0xe86416, roughness: 0.58, metalness: 0.1 });
  const skidMat = new THREE.MeshStandardMaterial({ color: 0x525a66, roughness: 0.44, metalness: 0.62 });
  const carbonMat = new THREE.MeshStandardMaterial({
    map: carbonTex,
    roughness: 0.32,
    metalness: 0.35,
    envMapIntensity: 1.35
  });
  const hoodVentMat = new THREE.MeshStandardMaterial({ map: hoodVentTex, roughness: 0.62, metalness: 0.22 });
  const glossBlackMat = new THREE.MeshStandardMaterial({
    color: 0x101319,
    roughness: 0.18,
    metalness: 0.28,
    envMapIntensity: 1.4
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xf0f5fa,
    roughness: 0.10,
    metalness: 0.96,
    envMapIntensity: 2.1
  });
  const burntTipMat = new THREE.MeshStandardMaterial({
    color: 0xb8d4f2,
    roughness: 0.12,
    metalness: 0.96,
    envMapIntensity: 2.2
  });
  const grilleMat = new THREE.MeshStandardMaterial({ map: grilleTex, roughness: 0.55, metalness: 0.35 });
  const stepPadMat = new THREE.MeshStandardMaterial({ map: stepPadTex, roughness: 0.80, metalness: 0.08 });

  const glassMat = new THREE.MeshPhysicalMaterial({
    map: glassTex,
    color: 0xffffff,
    roughness: 0.08,
    metalness: 0.18,
    opacity: 0.78,
    transparent: true,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    envMapIntensity: 2.0
  });
  const rearPrivacyGlassMat = new THREE.MeshPhysicalMaterial({
    map: privacyGlassTex,
    color: 0xd4dde6,
    roughness: 0.08,
    metalness: 0.20,
    opacity: 0.88,
    transparent: true,
    clearcoat: 1.0,
    envMapIntensity: 2.0
  });
  const rearDefrostGlassMat = new THREE.MeshPhysicalMaterial({
    map: rearDefrostGlassTex,
    color: 0xd4dde6,
    roughness: 0.08,
    metalness: 0.20,
    opacity: 0.88,
    transparent: true,
    clearcoat: 1.0,
    envMapIntensity: 2.0
  });

  const beigeInteriorMat = new THREE.MeshStandardMaterial({ color: 0xbaa286, roughness: 0.86 });
  const darkDashMat = new THREE.MeshStandardMaterial({ color: 0x2e2925, roughness: 0.78 });
  const bronzeTrimMat = new THREE.MeshStandardMaterial({
    color: 0x9b5a34,
    metalness: 0.40,
    roughness: 0.28
  });
  const seatMat = new THREE.MeshStandardMaterial({ color: 0xc2b299, roughness: 0.84 });

  const headlightSideMat = new THREE.MeshStandardMaterial({
    color: 0xcfd6de,
    emissive: new THREE.Color(0xfff1d4),
    emissiveIntensity: 0.05,
    roughness: 0.14,
    metalness: 0.35
  });
  const headlightFaceMatL = new THREE.MeshStandardMaterial({
    map: headlampTexL,
    emissiveMap: headlampTexL,
    emissive: new THREE.Color(0xfff1d4),
    emissiveIntensity: 0.06,
    roughness: 0.10,
    metalness: 0.18
  });
  const headlightFaceMatR = new THREE.MeshStandardMaterial({
    map: headlampTexR,
    emissiveMap: headlampTexR,
    emissive: new THREE.Color(0xfff1d4),
    emissiveIntensity: 0.06,
    roughness: 0.10,
    metalness: 0.18
  });

  const fogLightMat = new THREE.MeshStandardMaterial({
    map: fogLampTex,
    emissiveMap: fogLampTex,
    emissive: new THREE.Color(0xffdf9e),
    emissiveIntensity: 0.0,
    roughness: 0.14
  });

  const auxLedBarMat = new THREE.MeshStandardMaterial({
    map: ledBarTex,
    emissiveMap: ledBarTex,
    emissive: new THREE.Color(0xeef8ff),
    emissiveIntensity: 0.15,
    roughness: 0.16
  });

  const tailRedMat = new THREE.MeshStandardMaterial({
    map: tailRedTex,
    emissiveMap: tailRedTex,
    emissive: new THREE.Color(0xff2020),
    emissiveIntensity: 0.0,
    roughness: 0.14
  });
  const chmslMat = new THREE.MeshStandardMaterial({
    color: 0x8a1016,
    emissive: new THREE.Color(0xff1818),
    emissiveIntensity: 0.0,
    roughness: 0.18
  });
  const reverseMat = new THREE.MeshStandardMaterial({
    map: tailClearTex,
    emissiveMap: tailClearTex,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.0,
    roughness: 0.14
  });
  const indLeftMat = new THREE.MeshStandardMaterial({
    map: amberLensTex,
    emissiveMap: amberLensTex,
    emissive: new THREE.Color(0xff9414),
    emissiveIntensity: 0.0,
    roughness: 0.16
  });
  const indRightMat = new THREE.MeshStandardMaterial({
    map: amberLensTex,
    emissiveMap: amberLensTex,
    emissive: new THREE.Color(0xff9414),
    emissiveIntensity: 0.0,
    roughness: 0.16
  });
  const tailIndLeftMat = new THREE.MeshStandardMaterial({
    map: tailAmberTex,
    emissiveMap: tailAmberTex,
    emissive: new THREE.Color(0xff9414),
    emissiveIntensity: 0.0,
    roughness: 0.16
  });
  const tailIndRightMat = new THREE.MeshStandardMaterial({
    map: tailAmberTex,
    emissiveMap: tailAmberTex,
    emissive: new THREE.Color(0xff9414),
    emissiveIntensity: 0.0,
    roughness: 0.16
  });

  // =========================================================================
  // 1. SCULPTED FACETED LOWER BODY SHELL + UNDERBODY CHASSIS FLOOR
  // =========================================================================
  const lowerShape = new THREE.Shape();
  lowerShape.moveTo(-2.32, 0.45);
  lowerShape.quadraticCurveTo(-2.38, 0.50, -2.37, 0.67);
  lowerShape.lineTo(-2.23, 0.72);
  lowerShape.lineTo(-2.23, 1.19);
  lowerShape.lineTo(0.84, 1.19);
  lowerShape.quadraticCurveTo(1.56, 1.18, 2.20, 1.07);
  lowerShape.quadraticCurveTo(2.29, 1.01, 2.29, 0.80);
  lowerShape.quadraticCurveTo(2.35, 0.58, 2.28, 0.44);
  lowerShape.lineTo(1.88, 0.42);
  lowerShape.absarc(1.42, 0.43, 0.44, 0.08, Math.PI - 0.08, false);
  lowerShape.lineTo(0.96, 0.43);
  lowerShape.lineTo(-0.97, 0.43);
  lowerShape.absarc(-1.43, 0.43, 0.44, 0.08, Math.PI - 0.08, false);
  lowerShape.lineTo(-1.89, 0.43);
  lowerShape.closePath();

  const lowerBodyMesh = new THREE.Mesh(extrudeSideProfile(lowerShape, 1.82, 0.045, 0.055), paintMat);
  lowerBodyMesh.castShadow = true;
  lowerBodyMesh.receiveShadow = true;
  body.add(lowerBodyMesh);

  // Dark underbody chassis floor pan so daylight never peeks under arches
  const underbody = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.10, 4.10), darkTrimMat);
  underbody.position.set(0, 0.42, 0.05);
  body.add(underbody);

  // Crisp Pixel-Art Side Panel Seam, Lower Molding & Fuel Door Overlays
  for (const side of [-1, 1]) {
    const sideMat = new THREE.MeshStandardMaterial({
      map: side === 1 ? sideBodyTexL : sideBodyTexR,
      transparent: true,
      depthWrite: false,
      roughness: 0.42,
      metalness: 0.15,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2
    });
    const sideOverlay = new THREE.Mesh(new THREE.PlaneGeometry(4.36, 0.78), sideMat);
    sideOverlay.position.set(side * 0.913, 0.83, 0.0);
    sideOverlay.rotation.y = side * (Math.PI / 2);
    body.add(sideOverlay);
  }

  // Sculpted hood center power-dome contour (stock / vented / carbon-scoop variants!)
  const hoodShape = new THREE.Shape();
  hoodShape.moveTo(0.86, 1.21);
  hoodShape.quadraticCurveTo(1.54, 1.26, 2.18, 1.13);
  hoodShape.lineTo(2.14, 1.09);
  hoodShape.lineTo(0.86, 1.18);
  hoodShape.closePath();
  const hoodBulgeGeo = extrudeSideProfile(hoodShape, 1.04, 0.025, 0.04);
  const hoodBulge = new THREE.Mesh(hoodBulgeGeo, paintMat);
  hoodBulge.castShadow = true;
  body.add(hoodBulge);

  // Hood Variant: Vented Heat-Extractor Louvers
  const hoodVentedGroup = new THREE.Group();
  hoodVentedGroup.visible = false;
  for (const sx of [-0.36, 0.36]) {
    const ventBezel = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.022, 0.46), darkTrimMat);
    ventBezel.position.set(sx, 1.225, 1.52);
    ventBezel.rotation.x = 0.085;
    const ventMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.42), hoodVentMat);
    ventMesh.rotation.x = -Math.PI / 2 + 0.085;
    ventMesh.position.set(sx, 1.238, 1.52);
    hoodVentedGroup.add(ventBezel, ventMesh);
  }
  body.add(hoodVentedGroup);

  // Hood Variant: Carbon-Fiber Hood + Raised Rally / Supercharger Intake Scoop
  const hoodCarbonGroup = new THREE.Group();
  hoodCarbonGroup.visible = false;
  const carbonHoodOverlay = new THREE.Mesh(hoodBulgeGeo, carbonMat);
  carbonHoodOverlay.position.y = 0.004;
  carbonHoodOverlay.scale.set(1.16, 1.0, 1.0);
  carbonHoodOverlay.castShadow = true;
  hoodCarbonGroup.add(carbonHoodOverlay);

  const scoopBody = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.088, 0.66), carbonMat);
  scoopBody.position.set(0, 1.268, 1.46);
  scoopBody.rotation.x = 0.06;
  scoopBody.castShadow = true;
  const scoopMouth = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.058, 0.04), grilleMat);
  scoopMouth.position.set(0, 1.258, 1.785);
  const scoopLip = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.018, 0.06), darkTrimMat);
  scoopLip.position.set(0, 1.298, 1.775);
  hoodCarbonGroup.add(scoopBody, scoopMouth, scoopLip);
  body.add(hoodCarbonGroup);

  // =========================================================================
  // 2. TAPERED SCULPTED UPPER GREENHOUSE (Zero Glass Burying, Unobstructed Cockpit!)
  // =========================================================================
  const cabinShape = new THREE.Shape();
  cabinShape.moveTo(-2.19, 1.19);
  cabinShape.quadraticCurveTo(-2.15, 1.69, -1.96, 1.77);
  cabinShape.quadraticCurveTo(-0.74, 1.81, 0.25, 1.78);
  cabinShape.quadraticCurveTo(0.41, 1.74, 0.80, 1.19);
  cabinShape.closePath();

  const cabinMesh = new THREE.Mesh(extrudeSideProfile(cabinShape, 1.52, 0.05, 0.08), paintMat);
  cabinMesh.castShadow = true;
  cabinMesh.receiveShadow = true;
  body.add(cabinMesh);

  const makeSideGlassPanel = (points, mat, xPos, thick = 0.022) => {
    const sh = new THREE.Shape();
    sh.moveTo(points[0][0], points[0][1]);
    for (let i = 1; i < points.length; i++) sh.lineTo(points[i][0], points[i][1]);
    sh.closePath();
    const g = extrudeSideProfile(sh, thick, 0.005, 0.005);
    const m = new THREE.Mesh(g, mat);
    m.position.x = xPos;
    body.add(m);
    return m;
  };

  for (const side of [-1, 1]) {
    const gx = side * 0.768;
    makeSideGlassPanel(
      [
        [-0.10, 1.27],
        [0.72, 1.27],
        [0.32, 1.73],
        [-0.10, 1.73]
      ],
      glassMat,
      gx,
      0.026
    );
    const bTrim = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.47, 0.09), darkTrimMat);
    bTrim.position.set(side * 0.765, 1.50, -0.15);
    body.add(bTrim);

    makeSideGlassPanel(
      [
        [-0.98, 1.27],
        [-0.20, 1.27],
        [-0.20, 1.73],
        [-0.98, 1.73]
      ],
      glassMat,
      gx,
      0.026
    );

    makeSideGlassPanel(
      [
        [-2.10, 1.25],
        [-1.22, 1.25],
        [-1.22, 1.75],
        [-1.98, 1.75]
      ],
      glossBlackMat,
      side * 0.764,
      0.026
    );
    makeSideGlassPanel(
      [
        [-2.04, 1.30],
        [-1.28, 1.30],
        [-1.28, 1.70],
        [-1.94, 1.70]
      ],
      rearPrivacyGlassMat,
      side * 0.776,
      0.02
    );

    // ICONIC R51 VERTICAL HIDDEN REAR DOOR HANDLE on C-Pillar
    const handleRecess = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.19, 0.068), darkTrimMat);
    handleRecess.position.set(side * 0.768, 1.42, -1.10);
    body.add(handleRecess);
    const handleBar = new THREE.Mesh(new THREE.CapsuleGeometry(0.017, 0.12, 3, 6), paintMat);
    handleBar.position.set(side * 0.785, 1.42, -1.10);
    body.add(handleBar);

    // Body-colored Front Door Handle on beltline
    const fHandlePocket = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.055, 0.16), darkTrimMat);
    fHandlePocket.position.set(side * 0.914, 1.07, -0.02);
    const fHandle = new THREE.Mesh(new THREE.CapsuleGeometry(0.018, 0.13, 3, 6), paintMat);
    fHandle.rotation.x = Math.PI / 2;
    fHandle.position.set(side * 0.934, 1.07, -0.02);
    body.add(fHandlePocket, fHandle);

    // Chrome fender side badge
    const sideBadge = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.032, 0.14), chromeMat);
    sideBadge.position.set(side * 0.920, 1.04, 0.86);
    body.add(sideBadge);
  }

  // Flush Raked Front Windshield (outward FrontSide planes -> 100% unobstructed Cockpit View!)
  const wsBezel = new THREE.Mesh(new THREE.PlaneGeometry(1.40, 0.74), glossBlackMat);
  wsBezel.position.set(0, 1.53, 0.632);
  wsBezel.rotation.x = -0.71;
  body.add(wsBezel);

  const wsGlass = new THREE.Mesh(new THREE.PlaneGeometry(1.32, 0.66), glassMat);
  wsGlass.position.set(0, 1.535, 0.642);
  wsGlass.rotation.x = -0.71;
  body.add(wsGlass);

  // Black windshield wiper cowl + twin parked wiper blades
  const cowl = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.48, 8), darkTrimMat);
  cowl.rotation.z = Math.PI / 2;
  cowl.position.set(0, 1.245, 0.86);
  body.add(cowl);

  for (const wx of [0.24, -0.26]) {
    const wiper = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.016, 0.018), darkTrimMat);
    wiper.position.set(wx, 1.29, 0.82);
    wiper.rotation.z = -0.06;
    wiper.rotation.x = -0.71;
    body.add(wiper);
  }

  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.011, 0.24, 6), darkTrimMat);
  antenna.position.set(-0.34, 1.93, -1.86);
  antenna.rotation.x = -0.35;
  body.add(antenna);

  // =========================================================================
  // 3. SMOOTH SEMICIRCULAR FLARED WHEEL ARCHES, RUNNING BOARDS & MUD FLAPS
  // =========================================================================
  const archFlareGeo = createWheelArchFlareGeo(0.435, 0.565, 0.105);
  const wideArchFlareGeo = createWheelArchFlareGeo(0.445, 0.605, 0.155);
  const mudFlapGeo = new THREE.BoxGeometry(0.24, 0.22, 0.03);
  const widebodyFenderGroup = new THREE.Group();
  widebodyFenderGroup.visible = false;
  body.add(widebodyFenderGroup);

  for (const side of [-1, 1]) {
    for (const az of [1.42, -1.43]) {
      const flare = new THREE.Mesh(archFlareGeo, paintMat);
      flare.position.set(side * 0.895, 0.43, az);
      flare.castShadow = true;
      flare.receiveShadow = true;
      body.add(flare);

      // Bolt-on widebody matte-black fender flare extensions (active with widebody-aero!)
      const wbFlare = new THREE.Mesh(wideArchFlareGeo, darkTrimMat);
      wbFlare.position.set(side * 0.925, 0.43, az);
      wbFlare.castShadow = true;
      widebodyFenderGroup.add(wbFlare);

      const liner = new THREE.Mesh(
        new THREE.CylinderGeometry(0.44, 0.44, 0.34, 12, 1, false, 0, Math.PI),
        darkTrimMat
      );
      liner.rotation.z = Math.PI / 2;
      liner.position.set(side * 0.74, 0.43, az);
      body.add(liner);

      const flap = new THREE.Mesh(mudFlapGeo, darkTrimMat);
      flap.position.set(side * 0.84, 0.32, az - 0.46);
      body.add(flap);
    }

    const rbShape = new THREE.Shape();
    rbShape.moveTo(-0.92, -0.075);
    rbShape.lineTo(0.92, -0.075);
    rbShape.quadraticCurveTo(0.98, 0, 0.92, 0.075);
    rbShape.lineTo(-0.92, 0.075);
    rbShape.quadraticCurveTo(-0.98, 0, -0.92, -0.075);
    const rbGeo = new THREE.ExtrudeGeometry(rbShape, {
      depth: 0.045,
      bevelEnabled: true,
      bevelSegments: 1,
      bevelSize: 0.015,
      bevelThickness: 0.015,
      curveSegments: 8
    });
    rbGeo.rotateX(Math.PI / 2);
    rbGeo.rotateY(Math.PI / 2);
    const rbMesh = new THREE.Mesh(rbGeo, stepPadMat);
    rbMesh.position.set(side * 0.96, 0.37, 0.0);
    rbMesh.castShadow = true;
    body.add(rbMesh);

    // Widebody lower side-skirt aero blades
    const sideSkirt = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.045, 1.92), carbonMat);
    sideSkirt.position.set(side * 1.00, 0.325, 0.0);
    widebodyFenderGroup.add(sideSkirt);
  }

  // =========================================================================
  // 4. CHROME-CAPPED SIDE MIRRORS (WITH REPEATERS) & MODULAR ROOF SETUPS
  // =========================================================================
  for (const side of [-1, 1]) {
    const mg = new THREE.Group();
    mg.position.set(side * 0.85, 1.24, 0.42);
    const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.038, 0.15, 6), darkTrimMat);
    stalk.rotation.z = side * -1.2;
    stalk.position.set(side * 0.06, 0.0, 0);
    mg.add(stalk);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.115, 8, 6), chromeMat);
    cap.scale.set(1.15, 0.85, 0.65);
    cap.position.set(side * 0.17, 0.04, -0.02);
    cap.castShadow = true;
    mg.add(cap);
    const mirrorFace = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.115), glassMat);
    mirrorFace.rotation.y = Math.PI;
    mirrorFace.position.set(side * 0.17, 0.04, -0.098);
    mg.add(mirrorFace);
    // Amber LED mirror turn repeater (from projects-import refinement!)
    const repeater = new THREE.Mesh(
      new THREE.BoxGeometry(0.018, 0.022, 0.075),
      side === 1 ? indLeftMat : indRightMat
    );
    repeater.position.set(side * 0.295, 0.04, -0.015);
    mg.add(repeater);
    body.add(mg);
  }

  // Roof Variant 1: Stock OEM Arched Black Roof Rails
  const roofRailsGroup = new THREE.Group();
  for (const side of [-0.58, 0.58]) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side, 1.82, 0.22),
      new THREE.Vector3(side, 1.92, -0.02),
      new THREE.Vector3(side, 1.93, -0.95),
      new THREE.Vector3(side, 1.915, -1.82),
      new THREE.Vector3(side, 1.81, -2.00)
    ]);
    const railTube = new THREE.Mesh(new THREE.TubeGeometry(curve, 14, 0.036, 6, false), darkTrimMat);
    railTube.castShadow = true;
    roofRailsGroup.add(railTube);

    const midFoot = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.11, 0.16), darkTrimMat);
    midFoot.position.set(side, 1.86, -0.95);
    roofRailsGroup.add(midFoot);
  }
  body.add(roofRailsGroup);

  // Roof Variant 2: Overland Expedition Rack Basket + Desert Traction Boards + Glowing LED Lightbar!
  const expeditionRackGroup = new THREE.Group();
  expeditionRackGroup.visible = false;
  {
    const rackY = 1.94;
    // Perimeter tubular basket frame
    for (const sx of [-0.62, 0.62]) {
      const sideBar = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.09, 2.04), bullbarSteelMat);
      sideBar.position.set(sx, rackY, -0.92);
      sideBar.castShadow = true;
      expeditionRackGroup.add(sideBar);
      for (const fz of [0.02, -0.92, -1.84]) {
        const foot = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.12, 0.12), darkTrimMat);
        foot.position.set(sx, 1.86, fz);
        expeditionRackGroup.add(foot);
      }
    }
    for (const bz of [0.10, -1.94]) {
      const endBar = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.09, 0.045), bullbarSteelMat);
      endBar.position.set(0, rackY, bz);
      expeditionRackGroup.add(endBar);
    }
    for (let i = 0; i < 5; i++) {
      const zPos = -0.14 - i * 0.40;
      const cross = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.028, 0.04), darkTrimMat);
      cross.position.set(0, rackY - 0.032, zPos);
      expeditionRackGroup.add(cross);
    }
    // Pair of bright orange UAE desert sand-recovery traction boards strapped on top!
    for (const bx of [-0.26, 0.26]) {
      const board = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.032, 1.05), orangeBoardMat);
      board.position.set(bx, rackY + 0.005, -1.20);
      expeditionRackGroup.add(board);
    }
    // Front 42" Off-Road Multi-Cell LED Lightbar
    const ledHousing = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.082, 0.085), darkTrimMat);
    ledHousing.position.set(0, rackY + 0.01, 0.16);
    const ledFace = new THREE.Mesh(new THREE.PlaneGeometry(1.12, 0.062), auxLedBarMat);
    ledFace.position.set(0, rackY + 0.01, 0.206);
    expeditionRackGroup.add(ledHousing, ledFace);
  }
  const roofLedSprites = [];
  for (const sx of [-0.36, 0, 0.36]) {
    const lsp = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTex,
        color: 0xe8f6ff,
        transparent: true,
        opacity: 0.0,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    lsp.position.set(sx, 1.95, 0.28);
    lsp.scale.set(1.1, 0.8, 1);
    expeditionRackGroup.add(lsp);
    roofLedSprites.push(lsp);
  }
  body.add(expeditionRackGroup);

  // =========================================================================
  // 5. AUTHENTIC 2007 R51 FRONT FASCIA + 4 FRONT BUMPER VARIANTS
  // =========================================================================
  const grilleGroup = new THREE.Group();
  grilleGroup.position.set(0, 0.92, 2.34);
  body.add(grilleGroup);

  const grilleBack = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.29, 0.04), grilleMat);
  grilleGroup.add(grilleBack);

  const gTop = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.032, 0.055), chromeMat);
  gTop.position.set(0, 0.145, 0.015);
  const gBot = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.034, 0.055), chromeMat);
  gBot.position.set(0, -0.142, 0.015);
  grilleGroup.add(gTop, gBot);

  for (const s of [-1, 1]) {
    const vStrut = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.31, 0.06), chromeMat);
    vStrut.position.set(s * 0.215, 0, 0.028);
    vStrut.rotation.z = s * -0.25;
    grilleGroup.add(vStrut);

    const oStrut = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.295, 0.055), chromeMat);
    oStrut.position.set(s * 0.495, 0, 0.015);
    oStrut.rotation.z = s * -0.14;
    grilleGroup.add(oStrut);
  }

  const nissanCircle = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.018, 6, 14), chromeMat);
  nissanCircle.position.set(0, 0.005, 0.048);
  const nissanBar = new THREE.Mesh(new THREE.BoxGeometry(0.205, 0.042, 0.025), chromeMat);
  nissanBar.position.set(0, 0.005, 0.052);
  const nissanFace = new THREE.Mesh(
    new THREE.PlaneGeometry(0.19, 0.056),
    new THREE.MeshBasicMaterial({ map: nissanLogoTex, transparent: true })
  );
  nissanFace.position.set(0, 0.005, 0.068);
  grilleGroup.add(nissanCircle, nissanBar, nissanFace);

  // Wrap-around Pixel Multi-Reflector Headlamps + Amber Corners + Round Fog Lamps
  const headLightSprites = [];
  const frontIndSprites = { left: null, right: null };
  for (const side of [-1, 1]) {
    const hg = new THREE.Group();
    hg.position.set(side * 0.69, 0.94, 2.315);
    hg.rotation.y = side * 0.16;

    const frontFaceMat = side === 1 ? headlightFaceMatL : headlightFaceMatR;
    const lampMats = [
      headlightSideMat,
      headlightSideMat,
      headlightSideMat,
      headlightSideMat,
      frontFaceMat,
      darkTrimMat
    ];
    const lampMesh = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.25, 0.12), lampMats);
    hg.add(lampMesh);

    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.39, 0.018, 0.125), darkTrimMat);
    brow.position.set(0, 0.128, 0.002);
    hg.add(brow);

    const indMat = side === 1 ? indLeftMat : indRightMat;
    const corner = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.15, 0.15), indMat);
    corner.position.set(side * 0.19, 0.045, -0.02);
    corner.rotation.y = side * 0.45;
    hg.add(corner);
    body.add(hg);

    const fogHousing = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.092, 0.06, 12), darkTrimMat);
    fogHousing.rotation.x = Math.PI / 2;
    fogHousing.position.set(side * 0.72, 0.56, 2.355);
    body.add(fogHousing);
    const fogLens = new THREE.Mesh(new THREE.CircleGeometry(0.066, 12), fogLightMat);
    fogLens.position.set(side * 0.72, 0.56, 2.388);
    body.add(fogLens);

    const hsp = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTex,
        color: 0xfff0cc,
        transparent: true,
        opacity: 0.0,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    hsp.position.set(side * 0.68, 0.93, 2.45);
    hsp.scale.set(2.2, 1.7, 1);
    body.add(hsp);
    headLightSprites.push(hsp);

    const isp = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTex,
        color: 0xff9918,
        transparent: true,
        opacity: 0.0,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    isp.position.set(side * 0.89, 0.96, 2.30);
    isp.scale.set(1.4, 1.4, 1);
    body.add(isp);
    if (side === 1) frontIndSprites.left = isp;
    else frontIndSprites.right = isp;
  }

  // Front Lower Air Dam, Skid Valance & Framed Dubai Front Plate
  const airDam = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.14, 0.06), grilleMat);
  airDam.position.set(0, 0.53, 2.365);
  body.add(airDam);

  const frontSkid = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.05, 0.14), skidMat);
  frontSkid.position.set(0, 0.435, 2.31);
  body.add(frontSkid);

  const plateMat = new THREE.MeshStandardMaterial({ map: plateTex, roughness: 0.34, metalness: 0.1 });
  const frontPlateFrame = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.15, 0.018), darkTrimMat);
  frontPlateFrame.position.set(0, 0.60, 2.398);
  const frontPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.13), plateMat);
  frontPlate.position.set(0, 0.60, 2.410);
  body.add(frontPlateFrame, frontPlate);

  // Front Bumper Upgrade Variants (sport-lip | desert-bullbar | widebody-aero)
  const bumperSportLipGroup = new THREE.Group();
  bumperSportLipGroup.visible = false;
  {
    const splitter = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.044, 0.22), carbonMat);
    splitter.position.set(0, 0.408, 2.395);
    splitter.castShadow = true;
    const chinTrim = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.055, 0.09), paintMat);
    chinTrim.position.set(0, 0.445, 2.375);
    bumperSportLipGroup.add(splitter, chinTrim);
    for (const sx of [-0.93, 0.93]) {
      const winglet = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.12, 0.18), carbonMat);
      winglet.position.set(sx, 0.46, 2.36);
      bumperSportLipGroup.add(winglet);
    }
  }
  body.add(bumperSportLipGroup);

  const bumperBullbarGroup = new THREE.Group();
  bumperBullbarGroup.visible = false;
  {
    // Heavy-duty UAE Desert Steel Brush Guard + Twin Red Tow Hooks + Aux Rally Pods!
    for (const sx of [-0.34, 0.34]) {
      const upright = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.62, 0.085), bullbarSteelMat);
      upright.position.set(sx, 0.76, 2.465);
      upright.rotation.x = -0.10;
      upright.castShadow = true;
      bumperBullbarGroup.add(upright);
    }
    const topBar = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 1.38, 8), bullbarSteelMat);
    topBar.rotation.z = Math.PI / 2;
    topBar.position.set(0, 1.045, 2.46);
    const midBar = new THREE.Mesh(new THREE.CylinderGeometry(0.030, 0.030, 1.56, 8), bullbarSteelMat);
    midBar.rotation.z = Math.PI / 2;
    midBar.position.set(0, 0.785, 2.485);
    const lowBar = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 1.48, 8), bullbarSteelMat);
    lowBar.rotation.z = Math.PI / 2;
    lowBar.position.set(0, 0.50, 2.465);
    bumperBullbarGroup.add(topBar, midBar, lowBar);

    // Outer wrap-around headlamp guard loops + Red recovery tow hooks
    for (const sx of [-1, 1]) {
      const outerGuard = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.30, 0.12), bullbarSteelMat);
      outerGuard.position.set(sx * 0.78, 0.90, 2.42);
      const hook = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.015, 6, 10), towHookRedMat);
      hook.rotation.y = Math.PI / 2;
      hook.position.set(sx * 0.46, 0.465, 2.505);
      bumperBullbarGroup.add(outerGuard, hook);
    }
    // Reinforced aluminum desert bash skid plate
    const bashPlate = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.036, 0.32), skidMat);
    bashPlate.position.set(0, 0.42, 2.38);
    bashPlate.rotation.x = 0.42;
    bumperBullbarGroup.add(bashPlate);

    // Twin round off-road rally auxiliary LED pods on crossbar
    for (const sx of [-0.21, 0.21]) {
      const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.070, 0.07, 10), darkTrimMat);
      pod.rotation.x = Math.PI / 2;
      pod.position.set(sx, 0.895, 2.495);
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.066, 10), fogLightMat);
      lens.position.set(sx, 0.895, 2.532);
      bumperBullbarGroup.add(pod, lens);
    }
  }
  body.add(bumperBullbarGroup);

  const bumperWidebodyGroup = new THREE.Group();
  bumperWidebodyGroup.visible = false;
  {
    // Widebody aero front splitter + twin carbon dive-plane canards + rear diffuser fins!
    const wideSplitter = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.048, 0.28), carbonMat);
    wideSplitter.position.set(0, 0.402, 2.41);
    wideSplitter.castShadow = true;
    const splitterStrutsL = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.14, 6), chromeMat);
    splitterStrutsL.position.set(0.36, 0.47, 2.47);
    const splitterStrutsR = splitterStrutsL.clone();
    splitterStrutsR.position.x = -0.36;
    bumperWidebodyGroup.add(wideSplitter, splitterStrutsL, splitterStrutsR);

    for (const sx of [-1, 1]) {
      for (const cy of [0.55, 0.67]) {
        const canard = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.022, 0.24), carbonMat);
        canard.position.set(sx * 0.94, cy, 2.24);
        canard.rotation.z = sx * 0.18;
        bumperWidebodyGroup.add(canard);
      }
    }

    // Aggressive carbon rear diffuser under lower rear bumper
    const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.08, 0.14), carbonMat);
    diffuser.position.set(0, 0.425, -2.41);
    bumperWidebodyGroup.add(diffuser);
    for (const fx of [-0.42, -0.14, 0.14, 0.42]) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.10, 0.18), darkTrimMat);
      fin.position.set(fx, 0.41, -2.43);
      bumperWidebodyGroup.add(fin);
    }
  }
  body.add(bumperWidebodyGroup);

  // Dual Headlight SpotLights
  const headSpotL = new THREE.SpotLight(0xfff1d4, 0, 90, Math.PI * 0.25, 0.55, 1.35);
  headSpotL.position.set(0.68, 0.94, 2.42);
  headSpotL.target.position.set(0.5, 0.0, 28);
  body.add(headSpotL, headSpotL.target);

  const headSpotR = new THREE.SpotLight(0xfff1d4, 0, 90, Math.PI * 0.25, 0.55, 1.35);
  headSpotR.position.set(-0.68, 0.94, 2.42);
  headSpotR.target.position.set(-0.5, 0.0, 28);
  body.add(headSpotR, headSpotR.target);

  // =========================================================================
  // 6. REAR TAILGATE, 4 SPOILERS, 3 EXHAUST CONFIGS & LIVE N2O FLAMES
  // =========================================================================
  const rgFrameShape = new THREE.Shape();
  rgFrameShape.moveTo(-0.52, 1.25);
  rgFrameShape.lineTo(0.52, 1.25);
  rgFrameShape.quadraticCurveTo(0.66, 1.28, 0.70, 1.40);
  rgFrameShape.quadraticCurveTo(0.70, 1.65, 0.54, 1.74);
  rgFrameShape.lineTo(-0.54, 1.74);
  rgFrameShape.quadraticCurveTo(-0.70, 1.65, -0.70, 1.40);
  rgFrameShape.quadraticCurveTo(-0.66, 1.28, -0.52, 1.25);
  rgFrameShape.closePath();

  const rgFrameGeo = new THREE.ShapeGeometry(rgFrameShape, 10);
  const rgFrame = new THREE.Mesh(rgFrameGeo, glossBlackMat);
  rgFrame.rotation.y = Math.PI;
  rgFrame.position.set(0, 0, -2.265);
  body.add(rgFrame);

  const rgGlass = new THREE.Mesh(rgFrameGeo, rearDefrostGlassMat);
  rgGlass.rotation.y = Math.PI;
  rgGlass.scale.set(0.88, 0.80, 1.0);
  rgGlass.position.set(0, 0.30, -2.274);
  body.add(rgGlass);

  for (const hx of [-0.38, 0.38]) {
    const hinge = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.09, 0.028), darkTrimMat);
    hinge.position.set(hx, 1.72, -2.255);
    body.add(hinge);
  }
  const chmsl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.036, 0.025), chmslMat);
  chmsl.position.set(0, 1.78, -2.20);
  body.add(chmsl);

  // Rear Spoiler Variants (none | roof-lip | sport-wing | gt-carbon)
  const spoilerLipGroup = new THREE.Group();
  spoilerLipGroup.visible = false;
  {
    const lip = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.055, 0.22), paintMat);
    lip.position.set(0, 1.805, -2.14);
    lip.rotation.x = -0.12;
    lip.castShadow = true;
    spoilerLipGroup.add(lip);
  }
  body.add(spoilerLipGroup);

  const spoilerSportGroup = new THREE.Group();
  spoilerSportGroup.visible = false;
  {
    for (const sx of [-0.52, 0.52]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.14, 0.14), darkTrimMat);
      post.position.set(sx, 1.86, -2.06);
      spoilerSportGroup.add(post);
    }
    const blade = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.044, 0.24), paintMat);
    blade.position.set(0, 1.935, -2.12);
    blade.rotation.x = 0.08;
    blade.castShadow = true;
    spoilerSportGroup.add(blade);
    for (const sx of [-0.79, 0.79]) {
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.12, 0.26), carbonMat);
      plate.position.set(sx, 1.935, -2.12);
      spoilerSportGroup.add(plate);
    }
  }
  body.add(spoilerSportGroup);

  const spoilerGtGroup = new THREE.Group();
  spoilerGtGroup.visible = false;
  {
    for (const sx of [-0.46, 0.46]) {
      const stanchion = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.28, 0.14), darkTrimMat);
      stanchion.position.set(sx, 1.94, -2.06);
      stanchion.rotation.x = -0.14;
      stanchion.castShadow = true;
      spoilerGtGroup.add(stanchion);
    }
    const mainBlade = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.038, 0.28), carbonMat);
    mainBlade.position.set(0, 2.085, -2.14);
    mainBlade.rotation.x = 0.14;
    mainBlade.castShadow = true;
    const gurney = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.024, 0.022), darkTrimMat);
    gurney.position.set(0, 2.115, -2.275);
    spoilerGtGroup.add(mainBlade, gurney);
    for (const sx of [-0.90, 0.90]) {
      const endPlate = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.22, 0.34), carbonMat);
      endPlate.position.set(sx, 2.075, -2.14);
      spoilerGtGroup.add(endPlate);
    }
  }
  body.add(spoilerGtGroup);

  // Rear wiper
  const wiperPivot = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.025, 0.032, 8), darkTrimMat);
  wiperPivot.rotation.x = Math.PI / 2;
  wiperPivot.position.set(0.0, 1.32, -2.285);
  const wiperBlade = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.022, 0.02), darkTrimMat);
  wiperBlade.position.set(-0.17, 1.315, -2.295);
  wiperBlade.rotation.z = -0.04;
  body.add(wiperPivot, wiperBlade);

  const rearBadgeRing = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.015, 6, 14), chromeMat);
  rearBadgeRing.position.set(0, 1.15, -2.295);
  const rearBadgeBar = new THREE.Mesh(new THREE.BoxGeometry(0.155, 0.028, 0.022), chromeMat);
  rearBadgeBar.position.set(0, 1.15, -2.298);
  body.add(rearBadgeRing, rearBadgeBar);

  const liftHandle = new THREE.Mesh(new THREE.CapsuleGeometry(0.036, 0.60, 4, 8), chromeMat);
  liftHandle.rotation.z = Math.PI / 2;
  liftHandle.position.set(0, 1.00, -2.312);
  body.add(liftHandle);

  // Illuminated Rear Dubai License Plate + dark frame
  const rearPlateMat = new THREE.MeshStandardMaterial({
    map: plateTex,
    emissiveMap: plateTex,
    emissive: new THREE.Color(0xfff4e0),
    emissiveIntensity: 0.0,
    roughness: 0.34,
    metalness: 0.08
  });
  const rearPlateFrame = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.158, 0.016), darkTrimMat);
  rearPlateFrame.position.set(0, 0.855, -2.284);
  const rearPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.138), rearPlateMat);
  rearPlate.rotation.y = Math.PI;
  rearPlate.position.set(0, 0.855, -2.295);
  body.add(rearPlateFrame, rearPlate);

  const pfDecal = new THREE.Mesh(
    new THREE.PlaneGeometry(0.33, 0.06),
    new THREE.MeshBasicMaterial({ map: pathfinderDecalTex, transparent: true })
  );
  pfDecal.rotation.y = Math.PI;
  pfDecal.position.set(0.54, 0.96, -2.292);
  body.add(pfDecal);

  const seDecal = new THREE.Mesh(
    new THREE.PlaneGeometry(0.15, 0.056),
    new THREE.MeshBasicMaterial({ map: seDecalTex, transparent: true })
  );
  seDecal.rotation.y = Math.PI;
  seDecal.position.set(-0.56, 0.94, -2.292);
  body.add(seDecal);

  const rearStepPad = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.042, 0.17), stepPadMat);
  rearStepPad.position.set(0, 0.745, -2.345);
  body.add(rearStepPad);

  const reflectorMat = new THREE.MeshStandardMaterial({ map: reflectorTex, roughness: 0.22, metalness: 0.12 });
  for (const side of [-1, 1]) {
    const refStrip = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.055), reflectorMat);
    refStrip.rotation.y = Math.PI;
    refStrip.position.set(side * 0.64, 0.57, -2.419);
    body.add(refStrip);
  }

  const hitchCover = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.16, 0.055), paintMat);
  hitchCover.position.set(0, 0.53, -2.425);
  body.add(hitchCover);

  // Modular Exhaust Tips (single | dual | quad) + Animated Blue N2O Exhaust Flames!
  const flameOuterGeo = new THREE.ConeGeometry(0.054, 0.74, 10, 1, true);
  flameOuterGeo.rotateX(-Math.PI / 2);
  flameOuterGeo.translate(0, 0, -0.37);
  const flameOuterMat = new THREE.MeshBasicMaterial({
    color: 0x1ca8ff,
    transparent: true,
    opacity: 0.80,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide
  });

  const flameCoreGeo = new THREE.ConeGeometry(0.028, 0.46, 8, 1, true);
  flameCoreGeo.rotateX(-Math.PI / 2);
  flameCoreGeo.translate(0, 0, -0.23);
  const flameCoreMat = new THREE.MeshBasicMaterial({
    color: 0xfff4dd,
    transparent: true,
    opacity: 0.96,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide
  });

  const allFlameJets = [];
  const buildExhaustTip = (xPos, radius, mat, parentGroup) => {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 1.06, 0.34, 10), mat);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(xPos, 0.40, -2.30);
    const hole = new THREE.Mesh(
      new THREE.CircleGeometry(radius * 0.82, 10),
      new THREE.MeshBasicMaterial({ color: 0x060709 })
    );
    hole.rotation.y = Math.PI;
    hole.position.set(xPos, 0.40, -2.472);
    parentGroup.add(pipe, hole);

    const flameGrp = new THREE.Group();
    flameGrp.position.set(xPos, 0.40, -2.475);
    flameGrp.visible = false;
    const outer = new THREE.Mesh(flameOuterGeo, flameOuterMat);
    const core = new THREE.Mesh(flameCoreGeo, flameCoreMat);
    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTex,
        color: 0x38baff,
        transparent: true,
        opacity: 0.68,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    glow.position.set(0, 0, -0.14);
    glow.scale.set(0.68, 0.56, 1);
    flameGrp.add(outer, core, glow);
    parentGroup.add(flameGrp);
    allFlameJets.push({ group: flameGrp, outer, core, glow, parent: parentGroup });
  };

  const exhaustSingleGroup = new THREE.Group();
  buildExhaustTip(-0.60, 0.044, chromeMat, exhaustSingleGroup);
  body.add(exhaustSingleGroup);

  const exhaustDualGroup = new THREE.Group();
  exhaustDualGroup.visible = false;
  buildExhaustTip(-0.60, 0.052, chromeMat, exhaustDualGroup);
  buildExhaustTip(0.60, 0.052, chromeMat, exhaustDualGroup);
  body.add(exhaustDualGroup);

  const exhaustQuadGroup = new THREE.Group();
  exhaustQuadGroup.visible = false;
  for (const qx of [-0.67, -0.52, 0.52, 0.67]) {
    buildExhaustTip(qx, 0.042, burntTipMat, exhaustQuadGroup);
  }
  body.add(exhaustQuadGroup);

  const nitroLight = new THREE.PointLight(0x28b8ff, 0, 12, 1.8);
  nitroLight.position.set(0, 0.45, -2.75);
  body.add(nitroLight);

  // Tall Vertical Wrap-Around 2007 R51 Pixel Tail Lamps
  const tailSprites = [];
  const rearIndSprites = { left: null, right: null };
  for (const side of [-1, 1]) {
    const tg = new THREE.Group();
    tg.position.set(side * 0.825, 0.98, -2.24);
    tg.rotation.y = side * -0.14;

    const redPart = new THREE.Mesh(new THREE.BoxGeometry(0.185, 0.24, 0.16), tailRedMat);
    redPart.position.set(0, 0.095, 0);
    tg.add(redPart);

    const tIndMat = side === 1 ? tailIndLeftMat : tailIndRightMat;
    const amberPart = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.072, 0.155), tIndMat);
    amberPart.position.set(0, -0.068, 0);
    tg.add(amberPart);

    const revPart = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.092, 0.155), reverseMat);
    revPart.position.set(0, -0.152, 0);
    tg.add(revPart);
    body.add(tg);

    const tsp = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTex,
        color: 0xff2218,
        transparent: true,
        opacity: 0.0,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    tsp.position.set(side * 0.825, 1.07, -2.38);
    tsp.scale.set(1.6, 1.4, 1);
    body.add(tsp);
    tailSprites.push(tsp);

    const risp = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTex,
        color: 0xff9414,
        transparent: true,
        opacity: 0.0,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    risp.position.set(side * 0.835, 0.91, -2.38);
    risp.scale.set(1.2, 1.1, 1);
    body.add(risp);
    if (side === 1) rearIndSprites.left = risp;
    else rearIndSprites.right = risp;
  }

  // Dynamic Red Asphalt Brake / Tail Light Spill behind SUV (from projects-import!)
  const brakeSpillMat = new THREE.MeshBasicMaterial({
    map: glowTex,
    color: 0xff2018,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const brakeSpill = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.0), brakeSpillMat);
  brakeSpill.rotation.x = -Math.PI / 2;
  brakeSpill.position.set(0, 0.036, -3.15);
  brakeSpill.visible = false;
  root.add(brakeSpill);

  // =========================================================================
  // 7. DETAILED PS1 COCKPIT INTERIOR (Beige + Bronze Pixel Stack + Live Gauges!)
  // =========================================================================
  const interior = new THREE.Group();
  body.add(interior);

  const dashUpper = new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.28, 0.56), beigeInteriorMat);
  dashUpper.position.set(0, 1.15, 0.52);
  interior.add(dashUpper);

  const dashVisorTop = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.032, 0.24), darkDashMat);
  dashVisorTop.position.set(0.38, 1.41, 0.44);
  const dashVisorL = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.22, 0.24), darkDashMat);
  dashVisorL.position.set(0.61, 1.31, 0.44);
  const dashVisorR = dashVisorL.clone();
  dashVisorR.position.x = 0.15;
  interior.add(dashVisorTop, dashVisorL, dashVisorR);

  for (const sx of [-0.67, 0.67]) {
    const aPillarIn = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.72, 0.06), beigeInteriorMat);
    aPillarIn.position.set(sx, 1.54, 0.58);
    aPillarIn.rotation.x = -0.71;
    interior.add(aPillarIn);
  }

  const centerStack = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.42, 0.14), bronzeTrimMat);
  centerStack.position.set(-0.04, 1.12, 0.42);
  centerStack.rotation.x = -0.18;
  interior.add(centerStack);

  const stackFace = new THREE.Mesh(
    new THREE.PlaneGeometry(0.33, 0.39),
    new THREE.MeshBasicMaterial({ map: centerStackTex })
  );
  stackFace.rotation.y = Math.PI;
  stackFace.rotation.x = 0.18;
  stackFace.position.set(-0.04, 1.12, 0.346);
  interior.add(stackFace);

  const gaugePanel = new THREE.Mesh(
    new THREE.PlaneGeometry(0.42, 0.19),
    new THREE.MeshBasicMaterial({ map: gaugeTex })
  );
  gaugePanel.rotation.y = Math.PI;
  gaugePanel.position.set(0.38, 1.31, 0.42);
  interior.add(gaugePanel);

  const makeNeedle = (x) => {
    const piv = new THREE.Group();
    piv.position.set(x, 1.307, 0.414);
    const bar = new THREE.Mesh(
      new THREE.BoxGeometry(0.006, 0.054, 0.004),
      new THREE.MeshBasicMaterial({ color: 0xff3b2f })
    );
    bar.position.y = 0.023;
    piv.add(bar);
    interior.add(piv);
    return piv;
  };
  const tachNeedle = makeNeedle(0.452);
  const speedoNeedle = makeNeedle(0.308);

  const steeringPivot = new THREE.Group();
  steeringPivot.position.set(0.38, 1.15, 0.22);
  steeringPivot.rotation.x = 0.30;
  interior.add(steeringPivot);

  const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.019, 6, 16), darkTrimMat);
  steeringPivot.add(wheelRim);
  const wheelHub = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.066, 0.032, 12), bronzeTrimMat);
  wheelHub.rotation.x = Math.PI / 2;
  steeringPivot.add(wheelHub);
  for (const ang of [-0.58, 0.58, Math.PI]) {
    const sp = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.135, 0.02), bronzeTrimMat);
    sp.position.set(Math.sin(ang) * 0.075, Math.cos(ang) * 0.075, 0);
    sp.rotation.z = -ang;
    steeringPivot.add(sp);
  }
  const steerLogo = new THREE.Mesh(new THREE.TorusGeometry(0.021, 0.005, 6, 12), chromeMat);
  steerLogo.position.z = -0.02;
  steeringPivot.add(steerLogo);

  const rvMirror = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.055, 0.035), darkTrimMat);
  rvMirror.position.set(0, 1.71, 0.44);
  interior.add(rvMirror);

  // Center console & gear selector lever (from projects-import refinement!)
  const consoleBody = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.26, 0.95), beigeInteriorMat);
  consoleBody.position.set(0, 0.80, -0.20);
  const shifterCol = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.15, 8), darkDashMat);
  shifterCol.position.set(0, 0.98, 0.05);
  shifterCol.rotation.x = -0.18;
  const shifterKnob = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.052, 0.052), bronzeTrimMat);
  shifterKnob.position.set(0, 1.06, 0.025);
  interior.add(consoleBody, shifterCol, shifterKnob);

  for (const sx of [-0.38, 0.38]) {
    const fSeat = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.46, 0.16), seatMat);
    fSeat.position.set(sx, 1.18, -0.28);
    fSeat.rotation.x = -0.18;
    const fHead = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.18, 0.11), seatMat);
    fHead.position.set(sx, 1.52, -0.34);
    const rSeat = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.44, 0.16), seatMat);
    rSeat.position.set(sx, 1.18, -1.06);
    const rHead = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.17, 0.11), seatMat);
    rHead.position.set(sx, 1.50, -1.10);
    interior.add(fSeat, fHead, rSeat, rHead);
  }

  // =========================================================================
  // 8. 4 DISTINCT PS1 WHEEL DESIGNS × 5 FINISHES × 5 CALIPER COLORS
  // =========================================================================
  const tireMat = new THREE.MeshStandardMaterial({
    map: tireTreadTex,
    roughness: 0.86,
    metalness: 0.06
  });
  const sidewallMat = new THREE.MeshStandardMaterial({
    map: tireSidewallTex,
    transparent: true,
    roughness: 0.84,
    metalness: 0.05,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1
  });
  const alloyMat = new THREE.MeshStandardMaterial({
    color: WHEEL_FINISH_HEX.silver,
    roughness: 0.20,
    metalness: 0.86,
    envMapIntensity: 1.6
  });
  const wheelFaceMats = {};
  for (const key of Object.keys(wheelFaceTextures)) {
    wheelFaceMats[key] = new THREE.MeshStandardMaterial({
      map: wheelFaceTextures[key],
      color: WHEEL_FINISH_HEX.silver,
      transparent: true,
      roughness: 0.24,
      metalness: 0.72,
      envMapIntensity: 1.4
    });
  }
  const rotorMat = new THREE.MeshStandardMaterial({ color: 0x8f96a0, roughness: 0.36, metalness: 0.8 });
  const caliperMat = new THREE.MeshStandardMaterial({
    color: CALIPER_HEX.silver,
    roughness: 0.38,
    metalness: 0.55
  });

  const wheelRadius = 0.395;
  const tireGeo = createContouredTireGeo(wheelRadius, 0.275);
  const rimBarrelGeo = new THREE.CylinderGeometry(0.242, 0.242, 0.24, 14);
  rimBarrelGeo.rotateZ(Math.PI / 2);
  const wheelFaceDiscGeo = new THREE.CircleGeometry(0.242, 14);
  const sidewallRingGeo = new THREE.RingGeometry(0.240, 0.382, 16);

  // Spoke geometries for each wheel design
  const makeSpokeGeo = (wBot, wTop, len = 0.232, depth = 0.020) => {
    const sh = new THREE.Shape();
    sh.moveTo(-wBot, 0.048);
    sh.lineTo(wBot, 0.048);
    sh.lineTo(wTop, len);
    sh.lineTo(-wTop, len);
    sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, {
      depth,
      bevelEnabled: true,
      bevelSegments: 1,
      bevelSize: 0.004,
      bevelThickness: 0.005
    });
    g.rotateY(Math.PI / 2);
    return g;
  };
  const stockSpokeGeo = makeSpokeGeo(0.028, 0.044, 0.232, 0.020);
  const deep5SpokeGeo = makeSpokeGeo(0.040, 0.030, 0.215, 0.024);
  const te37SpokeGeo = makeSpokeGeo(0.036, 0.038, 0.228, 0.022);
  const meshSpokeGeo = makeSpokeGeo(0.014, 0.014, 0.228, 0.014);

  const wheels = [];
  const wheelVariantLists = {
    'stock-6spoke': [],
    'deep-5spoke': [],
    'rally-mesh': [],
    'te37-6spoke': []
  };

  const wheelCoords = [
    { name: 'FL', x: 0.84, z: 1.42, front: true },
    { name: 'FR', x: -0.84, z: 1.42, front: true },
    { name: 'RL', x: 0.84, z: -1.43, front: false },
    { name: 'RR', x: -0.84, z: -1.43, front: false }
  ];

  for (const wc of wheelCoords) {
    const sgn = Math.sign(wc.x);
    const steerPivot = new THREE.Group();
    steerPivot.position.set(wc.x, wheelRadius, wc.z);
    root.add(steerPivot);

    const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.145, 0.115), caliperMat);
    caliper.position.set(-sgn * 0.045, 0.03, -0.14);
    steerPivot.add(caliper);

    const spinGroup = new THREE.Group();
    steerPivot.add(spinGroup);

    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.castShadow = true;
    spinGroup.add(tire);

    const sidewall = new THREE.Mesh(sidewallRingGeo, sidewallMat);
    sidewall.rotation.y = sgn * (Math.PI / 2);
    sidewall.position.x = sgn * 0.139;
    spinGroup.add(sidewall);

    const rim = new THREE.Mesh(rimBarrelGeo, darkTrimMat);
    spinGroup.add(rim);

    const rotor = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.185, 0.032, 12), rotorMat);
    rotor.rotation.z = Math.PI / 2;
    rotor.position.x = -sgn * 0.045;
    spinGroup.add(rotor);

    const faceX = sgn * 0.115;

    // Helper to build one switchable wheel style group inside spinGroup
    const buildWheelStyle = (styleId, spokeGeo, count, deepOffset = 0, polishedLip = false) => {
      const grp = new THREE.Group();
      grp.visible = styleId === 'stock-6spoke';

      const wFace = new THREE.Mesh(wheelFaceDiscGeo, wheelFaceMats[styleId]);
      wFace.rotation.y = sgn * (Math.PI / 2);
      wFace.position.x = sgn * (0.106 - deepOffset);
      grp.add(wFace);

      const lipRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.236, polishedLip ? 0.022 : 0.016, 6, 14),
        polishedLip ? chromeMat : alloyMat
      );
      lipRing.rotation.y = Math.PI / 2;
      lipRing.position.x = sgn * 0.124;
      grp.add(lipRing);

      for (let s = 0; s < count; s++) {
        const ang = (s * Math.PI * 2) / count;
        const sp = new THREE.Mesh(spokeGeo, alloyMat);
        sp.position.x = faceX - sgn * deepOffset - (wc.x > 0 ? 0.008 : 0.012);
        sp.rotation.x = ang;
        grp.add(sp);
      }
      for (let s = 0; s < 6; s++) {
        const ang = (s * Math.PI) / 3;
        const lug = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.024, 6), chromeMat);
        lug.rotation.z = Math.PI / 2;
        lug.position.set(
          faceX - sgn * deepOffset + sgn * 0.009,
          Math.cos(ang + 0.52) * 0.068,
          Math.sin(ang + 0.52) * 0.068
        );
        grp.add(lug);
      }

      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.056, 0.026, 12), alloyMat);
      hub.rotation.z = Math.PI / 2;
      hub.position.x = faceX - sgn * deepOffset + sgn * 0.013;
      grp.add(hub);

      spinGroup.add(grp);
      wheelVariantLists[styleId].push(grp);
    };

    buildWheelStyle('stock-6spoke', stockSpokeGeo, 6, 0.0, false);
    buildWheelStyle('deep-5spoke', deep5SpokeGeo, 5, 0.026, true);
    buildWheelStyle('rally-mesh', meshSpokeGeo, 10, 0.010, false);
    buildWheelStyle('te37-6spoke', te37SpokeGeo, 6, 0.018, false);

    wheels.push({ steerPivot, spinGroup, baseY: wheelRadius, front: wc.front });
  }

  // =========================================================================
  // 9. CONTACT SHADOW + LIVE UNDERGLOW NEON SYSTEM
  // =========================================================================
  const aoCanvas = document.createElement('canvas');
  aoCanvas.width = 64;
  aoCanvas.height = 128;
  const aoCtx = aoCanvas.getContext('2d');
  const aoGrad = aoCtx.createRadialGradient(32, 64, 7, 32, 64, 31);
  aoGrad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  aoGrad.addColorStop(0.55, 'rgba(0, 0, 0, 0.36)');
  aoGrad.addColorStop(1, 'rgba(0, 0, 0, 0.0)');
  aoCtx.save();
  aoCtx.scale(1, 2.0);
  aoCtx.fillStyle = aoGrad;
  aoCtx.fillRect(0, 0, 64, 64);
  aoCtx.restore();
  const aoTex = finalizePixelTex(aoCanvas, { srgb: false, clamp: true });

  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(2.6, 5.6),
    new THREE.MeshBasicMaterial({ map: aoTex, transparent: true, depthWrite: false })
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.028;
  root.add(shadowPlane);

  // Live Underglow Neon (Ground halo + under-sill neon tubes + lightweight point light)
  const underglowGroup = new THREE.Group();
  underglowGroup.visible = false;
  const underglowMat = new THREE.MeshBasicMaterial({
    map: underglowTex,
    color: 0x18e0ff,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const underglowPlane = new THREE.Mesh(new THREE.PlaneGeometry(2.75, 5.35), underglowMat);
  underglowPlane.rotation.x = -Math.PI / 2;
  underglowPlane.position.y = 0.034;
  underglowGroup.add(underglowPlane);

  const underglowTubeMat = new THREE.MeshBasicMaterial({ color: 0x18e0ff });
  for (const sx of [-0.88, 0.88]) {
    const tube = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.025, 2.3), underglowTubeMat);
    tube.position.set(sx, 0.34, 0);
    underglowGroup.add(tube);
  }
  const underglowLight = new THREE.PointLight(0x18e0ff, 0, 7.5, 1.8);
  underglowLight.position.set(0, 0.30, 0);
  underglowGroup.add(underglowLight);
  root.add(underglowGroup);

  // =========================================================================
  // DYNAMIC VISUALS, CUSTOMIZATION, RIDE HEIGHT & LIGHTS API
  // =========================================================================
  let lightsOn = false;
  let rideHeightOffset = 0; // meters (negative = lowered suspension!)
  let activeUnderglow = 'off';
  let activeRoof = 'stock-rails';

  const applyPaintFinish = () => {
    paintMat.color.set(basePaintSwatch.hex);
    const baseM = basePaintSwatch.metalness ?? 0.46;
    if (currentPaintFinish === 'matte') {
      paintMat.metalness = 0.14;
      paintMat.roughness = 0.78;
      paintMat.clearcoat = 0.0;
      paintMat.clearcoatRoughness = 0.85;
      paintMat.envMapIntensity = 0.65;
    } else if (currentPaintFinish === 'gloss') {
      paintMat.metalness = Math.min(0.24, baseM * 0.55);
      paintMat.roughness = 0.17;
      paintMat.clearcoat = 1.0;
      paintMat.clearcoatRoughness = 0.06;
      paintMat.envMapIntensity = 1.35;
    } else {
      // 'metallic' (default)
      paintMat.metalness = Math.min(0.75, Math.max(0.46, baseM * 1.12));
      paintMat.roughness = 0.24;
      paintMat.clearcoat = basePaintSwatch.clearcoat ?? 1.0;
      paintMat.clearcoatRoughness = 0.11;
      paintMat.envMapIntensity = 1.25;
    }
  };

  const setPaint = (swatch) => {
    if (!swatch) return;
    if (typeof swatch === 'string') {
      const found = R51_PAINT_SWATCHES.find((s) => s.id === swatch);
      if (found) basePaintSwatch = found;
      else if (swatch.startsWith('#')) basePaintSwatch = { ...basePaintSwatch, hex: swatch };
    } else if (swatch.hex) {
      basePaintSwatch = swatch;
    }
    applyPaintFinish();
  };

  const setRideHeight = (offsetM = 0) => {
    const val = Number(offsetM);
    if (!Number.isFinite(val)) return;
    // Accept either meters (-0.06..+0.06) or millimeters (-60..+60) cleanly!
    const meters = Math.abs(val) > 1.0 ? val / 1000 : val;
    rideHeightOffset = Math.max(-0.075, Math.min(0.075, meters));
    body.position.y = rideHeightOffset;
  };

  const applyCustomization = (config = {}) => {
    if (!config || typeof config !== 'object') return;

    // 1. Paint color & finish
    if (config.paintFinish) {
      currentPaintFinish = config.paintFinish;
    }
    if (config.paintId) {
      const sw = R51_PAINT_SWATCHES.find((s) => s.id === config.paintId);
      if (sw) basePaintSwatch = sw;
    } else if (config.paintHex) {
      basePaintSwatch = { ...basePaintSwatch, hex: config.paintHex };
    }
    applyPaintFinish();

    // 2. Front bumper + widebody fenders
    if (config.frontBumper) {
      const fb = config.frontBumper;
      bumperSportLipGroup.visible = fb === 'sport-lip';
      bumperBullbarGroup.visible = fb === 'desert-bullbar';
      bumperWidebodyGroup.visible = fb === 'widebody-aero';
      widebodyFenderGroup.visible = fb === 'widebody-aero';
      frontSkid.visible = fb === 'stock' || fb === 'desert-bullbar';
    }

    // 3. Hood
    if (config.hood) {
      const h = config.hood;
      hoodBulge.visible = h !== 'carbon-scoop';
      hoodVentedGroup.visible = h === 'vented';
      hoodCarbonGroup.visible = h === 'carbon-scoop';
    }

    // 4. Rear spoiler
    if (config.spoiler) {
      const sp = config.spoiler;
      spoilerLipGroup.visible = sp === 'roof-lip';
      spoilerSportGroup.visible = sp === 'sport-wing';
      spoilerGtGroup.visible = sp === 'gt-carbon';
    }

    // 5. Roof rails / expedition rack / clean delete
    if (config.roof) {
      activeRoof = config.roof;
      roofRailsGroup.visible = activeRoof === 'stock-rails';
      expeditionRackGroup.visible = activeRoof === 'expedition-rack';
    }

    // 6. Wheel design, finish & brake caliper color
    if (config.wheels && wheelVariantLists[config.wheels]) {
      for (const [key, list] of Object.entries(wheelVariantLists)) {
        const show = key === config.wheels;
        for (const grp of list) grp.visible = show;
      }
    }
    if (config.wheelColor && WHEEL_FINISH_HEX[config.wheelColor] !== undefined) {
      const hex = WHEEL_FINISH_HEX[config.wheelColor];
      alloyMat.color.setHex(hex);
      alloyMat.roughness = config.wheelColor === 'black' ? 0.34 : 0.20;
      for (const fm of Object.values(wheelFaceMats)) fm.color.setHex(hex);
    }
    if (config.caliperColor && CALIPER_HEX[config.caliperColor] !== undefined) {
      caliperMat.color.setHex(CALIPER_HEX[config.caliperColor]);
    }

    // 7. Window tint (Front windshield remains FrontSide only -> Cockpit always clear!)
    if (config.windowTint && WINDOW_TINT_LEVELS[config.windowTint]) {
      const lvl = WINDOW_TINT_LEVELS[config.windowTint];
      glassMat.opacity = lvl.front;
      glassMat.color.setHex(lvl.colorFront);
      rearPrivacyGlassMat.opacity = lvl.rear;
      rearPrivacyGlassMat.color.setHex(lvl.colorRear);
      rearDefrostGlassMat.opacity = lvl.rear;
      rearDefrostGlassMat.color.setHex(lvl.colorRear);
    }

    // 8. Live Underglow Neon
    if (config.underglow !== undefined) {
      activeUnderglow = UNDERGLOW_HEX[config.underglow] !== undefined ? config.underglow : 'off';
      const enabled = activeUnderglow !== 'off';
      underglowGroup.visible = enabled;
      if (enabled) {
        const hex = UNDERGLOW_HEX[activeUnderglow];
        underglowMat.color.setHex(hex);
        underglowTubeMat.color.setHex(hex);
        underglowLight.color.setHex(hex);
        underglowLight.intensity = 6.5;
      } else {
        underglowLight.intensity = 0;
      }
    }

    // 9. Exhaust tips (single | dual | quad)
    if (config.exhaust) {
      exhaustSingleGroup.visible = config.exhaust === 'single';
      exhaustDualGroup.visible = config.exhaust === 'dual';
      exhaustQuadGroup.visible = config.exhaust === 'quad';
    }

    // 10. Live Custom Dubai License Plate (dirty-flagged!)
    if (config.plateCode !== undefined || config.plateNumber !== undefined) {
      const rawCode = String(config.plateCode ?? currentPlateCode)
        .toUpperCase()
        .replace(/[^A-Z]/g, '')
        .slice(0, 1) || 'R';
      const rawNum = String(config.plateNumber ?? currentPlateNumber)
        .replace(/[^0-9]/g, '')
        .slice(0, 5) || '51074';
      if (rawCode !== currentPlateCode || rawNum !== currentPlateNumber) {
        currentPlateCode = rawCode;
        currentPlateNumber = rawNum;
        const oldTex = plateTex;
        plateTex = enforcePixelFilter(createDubaiPlateTexture(currentPlateCode, currentPlateNumber));
        plateMat.map = plateTex;
        plateMat.needsUpdate = true;
        rearPlateMat.map = plateTex;
        rearPlateMat.emissiveMap = plateTex;
        rearPlateMat.needsUpdate = true;
        if (oldTex && oldTex.dispose) oldTex.dispose();
      }
    }

    // Optional rideHeight pass-through if bundled in config
    if (config.rideHeight !== undefined) {
      setRideHeight(config.rideHeight);
    }
  };

  const setLightsEnabled = (enabled) => {
    lightsOn = enabled;
  };

  let flameClock = 0;

  const updateVisuals = ({
    dt = 0,
    speedMs = 0,
    speedKmh = 0,
    rpm = 760,
    steerAngle = 0,
    braking = false,
    reversing = false,
    pitch = 0,
    roll = 0,
    heave = 0,
    isNight = false,
    isSunset = false,
    indicatorLeft = false,
    indicatorRight = false,
    blinkOn = false,
    nitroActive = false,
    nitrousActive = false,
    time = 0
  }) => {
    flameClock += dt || 0.016;
    const tNow = time || flameClock;

    body.position.y = rideHeightOffset + heave;
    body.rotation.x = pitch;
    body.rotation.z = roll;

    const angularDelta = (speedMs / wheelRadius) * dt;
    for (const w of wheels) {
      w.spinGroup.rotation.x += angularDelta;
      if (w.front) w.steerPivot.rotation.y = steerAngle;
      w.steerPivot.position.y = w.baseY - heave * 0.35;
    }
    steeringPivot.rotation.z = -steerAngle * 2.2;

    const rpmFrac = Math.max(0, Math.min(1, rpm / 7500));
    tachNeedle.rotation.z = 2.1 - rpmFrac * 4.2;
    const spdFrac = Math.max(0, Math.min(1, speedKmh / 220));
    speedoNeedle.rotation.z = 2.1 - spdFrac * 4.2;

    // Headlights, Fog Lamps & Expedition Roof LED Lightbar
    const hlEmit = lightsOn ? (isNight ? 2.6 : 1.55) : 0.05;
    headlightFaceMatL.emissiveIntensity = hlEmit;
    headlightFaceMatR.emissiveIntensity = hlEmit;
    headlightSideMat.emissiveIntensity = hlEmit * 0.7;
    fogLightMat.emissiveIntensity = lightsOn ? (isNight ? 2.2 : 1.25) : 0.0;
    auxLedBarMat.emissiveIntensity = lightsOn ? (isNight ? 3.2 : 1.8) : 0.12;

    const spotPower = lightsOn ? (isNight ? 68 : isSunset ? 30 : 0) : 0;
    headSpotL.intensity = spotPower;
    headSpotR.intensity = spotPower;
    for (const sp of headLightSprites) {
      sp.visible = lightsOn && (isNight || isSunset);
      sp.material.opacity = isNight ? 0.55 : 0.28;
      sp.scale.set(1.25, 1.0, 1);
    }
    const showRoofLedGlow = activeRoof === 'expedition-rack' && lightsOn;
    for (const lsp of roofLedSprites) {
      lsp.visible = showRoofLedGlow;
      lsp.material.opacity = isNight ? 0.58 : 0.32;
    }

    // Brake Lights, 3rd Brake Light (CHMSL), Rear Plate LEDs & Red Asphalt Brake Spill
    const runningGlow = lightsOn ? (isNight ? 1.15 : 0.6) : 0.0;
    rearPlateMat.emissiveIntensity = lightsOn ? (isNight ? 0.55 : isSunset ? 0.24 : 0.0) : 0.0;
    tailRedMat.emissiveIntensity = braking ? 3.0 : runningGlow;
    chmslMat.emissiveIntensity = braking ? 3.1 : 0.0;
    for (const tsp of tailSprites) {
      const show = braking || (lightsOn && (isNight || isSunset));
      tsp.visible = show;
      tsp.material.opacity = braking ? 0.62 : lightsOn ? (isNight ? 0.3 : 0.18) : 0;
      const sc = braking ? 1.1 : 0.72;
      tsp.scale.set(sc, sc * 0.9, 1);
    }
    const spillTarget = braking
      ? isNight
        ? 0.50
        : isSunset
        ? 0.28
        : 0.13
      : lightsOn
      ? isNight
        ? 0.22
        : isSunset
        ? 0.10
        : 0.0
      : 0.0;
    brakeSpillMat.opacity = spillTarget;
    brakeSpill.visible = spillTarget > 0.01;

    // Live Underglow Neon brightness adapts to Day/Sunset/Night
    if (activeUnderglow !== 'off') {
      underglowMat.opacity = isNight ? 0.88 : isSunset ? 0.68 : 0.45;
      underglowLight.intensity = isNight ? 11.5 : isSunset ? 6.5 : 3.0;
    }

    // Live N2O Blue Exhaust Flames across ALL active tips (single / dual / quad)!
    const n2oOn = Boolean(nitroActive || nitrousActive);
    if (n2oOn) {
      const flick = 0.84 + 0.34 * Math.sin(tNow * 62.0) * Math.cos(tNow * 37.0);
      for (const jet of allFlameJets) {
        const show = jet.parent.visible;
        jet.group.visible = show;
        if (show) {
          jet.outer.scale.set(0.92 + 0.14 * flick, 0.92 + 0.14 * flick, 0.85 + 0.46 * flick);
          jet.core.scale.set(0.90 + 0.14 * flick, 0.90 + 0.14 * flick, 0.80 + 0.48 * flick);
          jet.glow.scale.set(0.62 + 0.22 * flick, 0.50 + 0.18 * flick, 1);
        }
      }
      nitroLight.intensity = (isNight ? 28 : 12) * flick;
    } else {
      for (const jet of allFlameJets) jet.group.visible = false;
      nitroLight.intensity = 0;
    }

    // White Reverse Lamps
    reverseMat.emissiveIntensity = reversing ? 2.6 : 0.0;

    // Left / Right Amber Turn Indicators (Front, Rear & Mirror Repeaters)
    const leftLit = indicatorLeft && blinkOn;
    const rightLit = indicatorRight && blinkOn;
    indLeftMat.emissiveIntensity = leftLit ? 3.0 : 0.0;
    indRightMat.emissiveIntensity = rightLit ? 3.0 : 0.0;
    tailIndLeftMat.emissiveIntensity = leftLit ? 3.0 : 0.0;
    tailIndRightMat.emissiveIntensity = rightLit ? 3.0 : 0.0;
    frontIndSprites.left.visible = leftLit;
    frontIndSprites.left.material.opacity = leftLit ? 0.58 : 0;
    frontIndSprites.left.scale.set(0.85, 0.85, 1);
    rearIndSprites.left.visible = leftLit;
    rearIndSprites.left.material.opacity = leftLit ? 0.58 : 0;
    rearIndSprites.left.scale.set(0.75, 0.75, 1);
    frontIndSprites.right.visible = rightLit;
    frontIndSprites.right.material.opacity = rightLit ? 0.58 : 0;
    frontIndSprites.right.scale.set(0.85, 0.85, 1);
    rearIndSprites.right.visible = rightLit;
    rearIndSprites.right.material.opacity = rightLit ? 0.58 : 0;
    rearIndSprites.right.scale.set(0.75, 0.75, 1);
  };

  return {
    root,
    body,
    wheels,
    wheelRadius,
    setPaint,
    setRideHeight,
    applyCustomization,
    setLightsEnabled,
    isLightsEnabled: () => lightsOn,
    updateVisuals
  };
}
