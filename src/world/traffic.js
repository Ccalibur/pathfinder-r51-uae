import * as THREE from 'three';
import {
  NS_ROADS,
  EW_ROADS,
  INTERSECTIONS,
  getSignalState,
  getRoadHalfWidth
} from './cityData.js';
import { createParticleTexture } from './textures.js';
import { getGroundHeight } from './mountainRegion.js';

/**
 * Detailed PS1-Era UAE AI Traffic Fleet + Pedestrians + Tire Smoke/Burnout Particle System
 *
 * 5 Distinct Sculpted Low-Poly PS1 UAE Archetypes with crisp THREE.NearestFilter pixel-art
 * textures, distinct grilles, multi-element headlights & taillights, UAE liveries, and round
 * spinning 12-segment wheels with pixel alloy rims:
 *  1. Executive Sedan (sleek fastback hood/trunk, chrome slat grille, painted door seams)
 *  2. Gulf Full-Size SUV (tall muscular silhouette, roof rails, wide 4x4 chrome grille)
 *  3. Dubai RTA Taxi (cream sedan + red roof + checkered RTA side stripe + glowing Arabic/English TAXI sign)
 *  4. Dubai RTA City Bus (red/white RTA livery + pixel panoramic windows + amber LED route header + roof A/C)
 *  5. UAE Crew-Cab Pickup (open ribbed cargo bed + rollbar + stamped tailgate + 4x4 side decals)
 */

const ARCHETYPES = [
  { kind: 'taxi', name: 'Dubai RTA Taxi', w: 1.80, l: 4.65, color: 0xeadec6, roofColor: 0xc22222, maxSpeed: 22, wheelR: 0.33, axles: [1.38, -1.36] },
  { kind: 'suv', name: 'Gulf SUV White', w: 1.94, l: 4.92, color: 0xf0efeb, roofColor: 0xf0efeb, maxSpeed: 24, wheelR: 0.39, axles: [1.44, -1.42] },
  { kind: 'sedan', name: 'Silver Sedan', w: 1.80, l: 4.66, color: 0xbcc4ce, roofColor: 0xbcc4ce, maxSpeed: 23, wheelR: 0.33, axles: [1.38, -1.36] },
  { kind: 'pickup', name: 'UAE Pickup', w: 1.86, l: 5.15, color: 0xf1f3f5, roofColor: 0xf1f3f5, maxSpeed: 21, wheelR: 0.38, axles: [1.56, -1.48] },
  { kind: 'bus', name: 'Dubai RTA Bus', w: 2.48, l: 10.6, color: 0xf2f4f7, roofColor: 0xcc2026, maxSpeed: 16, wheelR: 0.48, axles: [3.2, -2.9] },
  { kind: 'sedan', name: 'Midnight Sedan', w: 1.82, l: 4.70, color: 0x1d2330, roofColor: 0x1d2330, maxSpeed: 25, wheelR: 0.33, axles: [1.38, -1.36] },
  { kind: 'suv', name: 'Desert Sand SUV', w: 1.94, l: 4.92, color: 0xc5b296, roofColor: 0xc5b296, maxSpeed: 23, wheelR: 0.39, axles: [1.44, -1.42] },
  { kind: 'pickup', name: 'Dark Gray Pickup', w: 1.86, l: 5.15, color: 0x454d58, roofColor: 0x454d58, maxSpeed: 22, wheelR: 0.38, axles: [1.56, -1.48] }
];

// =========================================================================
// PS1 PIXEL-ART TRAFFIC TEXTURE FACTORIES (CACHED PER ARCHETYPE)
// =========================================================================

function makePixelCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  return { c, ctx };
}

function finalizePixelTex(canvas, { repeatX = 1, repeatY = 1, clamp = true } = {}) {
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

const TRAFFIC_TEX_CACHE = {};

function getCachedTex(key, builder) {
  if (!TRAFFIC_TEX_CACHE[key]) TRAFFIC_TEX_CACHE[key] = builder();
  return TRAFFIC_TEX_CACHE[key];
}

function getTrafficHeadlampTex(kind) {
  return getCachedTex(`hl_${kind}`, () => {
    const { c, ctx } = makePixelCanvas(48, 24);
    ctx.fillStyle = '#1b1f26';
    ctx.fillRect(0, 0, 48, 24);
    ctx.fillStyle = '#aeb8c4';
    ctx.fillRect(2, 2, 44, 20);

    if (kind === 'bus') {
      // Modern RTA transit dual round projector pods in dark housing
      ctx.fillStyle = '#242932';
      ctx.fillRect(2, 2, 44, 20);
      for (const cx of [14, 34]) {
        ctx.fillStyle = '#8b95a2';
        ctx.fillRect(cx - 7, 5, 14, 14);
        ctx.fillStyle = '#eef5ff';
        ctx.fillRect(cx - 5, 7, 10, 10);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(cx - 2, 10, 4, 4);
      }
    } else if (kind === 'pickup') {
      // Rugged fluted work-truck halogen block
      ctx.fillStyle = '#cfd8e2';
      ctx.fillRect(3, 3, 42, 18);
      for (let x = 5; x < 43; x += 4) {
        ctx.fillStyle = '#8d97a4';
        ctx.fillRect(x, 3, 1, 18);
      }
      ctx.fillStyle = '#fff6d8';
      ctx.fillRect(14, 6, 20, 12);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(20, 9, 8, 6);
    } else if (kind === 'suv') {
      // Tall stacked Gulf 4x4 dual chrome reflector + upper amber park strip
      ctx.fillStyle = '#d9881c';
      ctx.fillRect(3, 3, 42, 4);
      ctx.fillStyle = '#dfe6ee';
      ctx.fillRect(3, 8, 42, 13);
      for (const cx of [15, 33]) {
        ctx.fillStyle = '#7c8795';
        ctx.fillRect(cx - 6, 9, 12, 11);
        ctx.fillStyle = '#fff8e2';
        ctx.fillRect(cx - 4, 11, 8, 7);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(cx - 2, 13, 4, 3);
      }
    } else {
      // Sleek sedan / taxi swept multi-reflector
      ctx.fillStyle = '#d6dfe8';
      ctx.fillRect(3, 3, 42, 18);
      ctx.fillStyle = '#7b8694';
      ctx.fillRect(8, 5, 14, 14);
      ctx.fillRect(26, 6, 14, 12);
      ctx.fillStyle = '#fff9e6';
      ctx.fillRect(10, 7, 10, 10);
      ctx.fillRect(28, 8, 10, 8);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(13, 10, 4, 4);
      ctx.fillRect(31, 10, 4, 4);
    }
    return finalizePixelTex(c);
  });
}

function getTrafficTaillampTex(kind) {
  return getCachedTex(`tl_${kind}`, () => {
    const vertical = kind === 'suv' || kind === 'pickup' || kind === 'bus';
    const w = vertical ? 24 : 48;
    const h = vertical ? 48 : 24;
    const { c, ctx } = makePixelCanvas(w, h);
    ctx.fillStyle = '#1c080a';
    ctx.fillRect(0, 0, w, h);

    if (vertical) {
      // Tall stacked red brake + amber blinker + clear reverse
      for (let y = 2; y < 28; y += 3) {
        for (let x = 2; x < 22; x += 3) {
          ctx.fillStyle = (x + y) % 2 === 0 ? '#c41820' : '#920e16';
          ctx.fillRect(x, y, 2, 2);
        }
      }
      ctx.fillStyle = '#ff5252';
      ctx.fillRect(8, 10, 8, 8);
      ctx.fillStyle = '#d98016';
      ctx.fillRect(2, 29, 20, 8);
      ctx.fillStyle = '#ffd268';
      ctx.fillRect(6, 31, 12, 4);
      ctx.fillStyle = '#d4dce4';
      ctx.fillRect(2, 38, 20, 8);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(7, 40, 10, 4);
    } else {
      // Horizontal sedan/taxi jewel bar (upper ruby red + lower clear/amber band)
      for (let y = 2; y < 14; y += 2) {
        for (let x = 2; x < 46; x += 3) {
          ctx.fillStyle = (x + y) % 2 === 0 ? '#c81820' : '#961018';
          ctx.fillRect(x, y, 2, 2);
        }
      }
      ctx.fillStyle = '#ff5a5a';
      ctx.fillRect(10, 5, 10, 6);
      ctx.fillRect(28, 5, 10, 6);
      ctx.fillStyle = '#d4dce4';
      ctx.fillRect(2, 15, 24, 7);
      ctx.fillStyle = '#e08418';
      ctx.fillRect(27, 15, 19, 7);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(8, 17, 12, 3);
    }
    return finalizePixelTex(c);
  });
}

function getTrafficGrilleTex(kind) {
  return getCachedTex(`gr_${kind}`, () => {
    const { c, ctx } = makePixelCanvas(96, 32);
    ctx.fillStyle = '#0d1015';
    ctx.fillRect(0, 0, 96, 32);

    if (kind === 'suv') {
      // Bold Gulf 4x4 wide chrome horizontal slats + chrome outer surround
      ctx.fillStyle = '#dce4ec';
      ctx.fillRect(1, 1, 94, 3);
      ctx.fillRect(1, 28, 94, 3);
      ctx.fillRect(1, 1, 3, 30);
      ctx.fillRect(92, 1, 3, 30);
      for (const y of [8, 15, 22]) {
        ctx.fillStyle = '#cfd7e0';
        ctx.fillRect(5, y, 86, 3);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(5, y, 86, 1);
      }
      // Center badge
      ctx.fillStyle = '#1c2028';
      ctx.fillRect(40, 8, 16, 16);
      ctx.fillStyle = '#f2f6fa';
      ctx.fillRect(42, 10, 12, 12);
      ctx.fillStyle = '#5d6673';
      ctx.fillRect(44, 12, 8, 8);
    } else if (kind === 'pickup') {
      // Rugged black honeycomb + twin chunky chrome crossbars
      for (let y = 3; y < 29; y += 4) {
        for (let x = 4; x < 92; x += 6) {
          ctx.fillStyle = '#2b303a';
          ctx.fillRect(x, y, 4, 2);
        }
      }
      ctx.fillStyle = '#bcc6d0';
      ctx.fillRect(3, 9, 90, 4);
      ctx.fillRect(3, 19, 90, 4);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(3, 9, 90, 1);
      ctx.fillRect(3, 19, 90, 1);
      ctx.fillStyle = '#eef4fa';
      ctx.fillRect(38, 11, 20, 10);
    } else if (kind === 'bus') {
      // Sleek RTA transit lower front vent + red RTA nose stripe
      ctx.fillStyle = '#c81e24';
      ctx.fillRect(0, 0, 96, 8);
      ctx.fillStyle = '#181b22';
      ctx.fillRect(4, 10, 88, 18);
      for (let y = 12; y < 26; y += 3) {
        ctx.fillStyle = '#38404c';
        ctx.fillRect(6, y, 84, 1);
      }
      ctx.fillStyle = '#f2f5f8';
      ctx.fillRect(40, 2, 16, 4);
    } else {
      // Executive Sedan / Dubai Taxi chrome bar grille
      ctx.fillStyle = '#c2ccd6';
      ctx.fillRect(2, 2, 92, 2);
      ctx.fillRect(2, 28, 92, 2);
      for (let y = 7; y < 26; y += 4) {
        ctx.fillStyle = '#626c7a';
        ctx.fillRect(5, y, 86, 2);
        ctx.fillStyle = '#d4dde6';
        ctx.fillRect(5, y, 86, 1);
      }
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(43, 11, 10, 10);
      ctx.fillStyle = '#202630';
      ctx.fillRect(45, 13, 6, 6);
    }
    return finalizePixelTex(c);
  });
}

/**
 * Side body pixel-art overlays (door seams, handles, rub strips, RTA Taxi checkered stripe,
 * RTA Bus panoramic windows & red livery, UAE Pickup 4x4 decals).
 * Mirrors horizontally cleanly based on `side` (+1 left, -1 right).
 */
function getTrafficSideTex(kind, side) {
  return getCachedTex(`side_${kind}_${side}`, () => {
    const W = kind === 'bus' ? 256 : 192;
    const H = kind === 'bus' ? 96 : 64;
    const { c, ctx } = makePixelCanvas(W, H);

    // Helper maps normalized front-to-rear fraction t in [0=front, 1=rear] to canvas X
    const fx = (t) => (side === 1 ? Math.round(t * W) : Math.round((1 - t) * W));
    const drawRectFR = (t0, t1, y, h, col) => {
      const x0 = Math.min(fx(t0), fx(t1));
      const x1 = Math.max(fx(t0), fx(t1));
      ctx.fillStyle = col;
      ctx.fillRect(x0, y, Math.max(1, x1 - x0), h);
    };

    if (kind === 'bus') {
      // Opaque Dubai RTA City Bus side livery + panoramic pixel windows with mullions!
      ctx.fillStyle = '#f0f2f5';
      ctx.fillRect(0, 0, W, H);

      // Iconic RTA red sweeping lower body stripe + thin gold/gray pin accent
      ctx.fillStyle = '#c81e24';
      ctx.fillRect(0, 56, W, 18);
      ctx.fillStyle = '#a0161c';
      ctx.fillRect(0, 74, W, 3);
      ctx.fillStyle = '#242932';
      ctx.fillRect(0, 82, W, 14);

      // Panoramic tinted passenger window belt with crisp vertical mullions & reflections
      ctx.fillStyle = '#111922';
      ctx.fillRect(6, 10, W - 12, 42);
      for (let i = 0; i < 8; i++) {
        const wx = 10 + i * 30;
        ctx.fillStyle = '#1e3042';
        ctx.fillRect(wx, 13, 25, 36);
        // Diagonal GT2 pixel glass reflection streak
        ctx.fillStyle = 'rgba(180, 220, 250, 0.25)';
        ctx.fillRect(wx + 3, 15, 7, 10);
        ctx.fillRect(wx + 12, 26, 6, 12);
        // Window mullion divider
        ctx.fillStyle = '#0c1016';
        ctx.fillRect(wx + 25, 10, 5, 42);
      }

      // Transit double folding doors near front & middle with yellow grab rails
      for (const dt of [0.10, 0.50]) {
        drawRectFR(dt, dt + 0.08, 12, 72, '#18222e');
        drawRectFR(dt + 0.038, dt + 0.042, 12, 72, '#0a0d12');
        drawRectFR(dt + 0.014, dt + 0.022, 40, 24, '#f0b828');
        drawRectFR(dt + 0.058, dt + 0.066, 40, 24, '#f0b828');
      }

      // Crisp RTA DUBAI side branding on white upper band
      ctx.fillStyle = '#c81e24';
      ctx.font = 'bold 9px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('RTA  DUBAI  TRANSIT', W * 0.5, 68);
      return finalizePixelTex(c);
    }

    // Transparent alpha overlay for Sedan, Taxi, SUV, Pickup (works on any body color!)
    ctx.clearRect(0, 0, W, H);

    // Subtle PS1 shoulder specular highlight & rocker shadow
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.fillRect(0, 8, W, 3);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
    ctx.fillRect(0, H - 12, W, 12);

    // Door vertical shut-lines & handles
    const seamFracs = kind === 'pickup' ? [0.27, 0.44, 0.61] : [0.28, 0.50, 0.72];
    for (const sf of seamFracs) {
      const sx = fx(sf);
      ctx.fillStyle = 'rgba(10, 12, 16, 0.72)';
      ctx.fillRect(sx, 2, 1, H - 6);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.fillRect(sx + 1, 2, 1, H - 6);
    }

    // Horizontal lower body molding line
    drawRectFR(0.27, 0.74, 38, 3, 'rgba(14, 16, 20, 0.45)');
    drawRectFR(0.27, 0.74, 37, 1, 'rgba(255, 255, 255, 0.25)');

    // Crisp pixel door handles
    const handleFracs = kind === 'pickup' ? [0.40, 0.56] : [0.45, 0.67];
    for (const hf of handleFracs) {
      const hx = fx(hf);
      ctx.fillStyle = 'rgba(12, 14, 18, 0.75)';
      ctx.fillRect(hx - 4, 16, 8, 4);
      ctx.fillStyle = '#dce4ec';
      ctx.fillRect(hx - 3, 17, 6, 2);
    }

    if (kind === 'taxi') {
      // Iconic Dubai RTA Taxi checkered red/white side stripe + door logo!
      for (let i = 0; i < 24; i++) {
        const t0 = 0.14 + i * 0.03;
        const x = fx(t0);
        ctx.fillStyle = i % 2 === 0 ? '#c81e24' : '#f4f0e4';
        ctx.fillRect(x - 2, 28, 5, 4);
        ctx.fillStyle = i % 2 === 0 ? '#f4f0e4' : '#c81e24';
        ctx.fillRect(x - 2, 32, 5, 4);
      }
      // Door crest badge
      const dx = fx(0.39);
      ctx.fillStyle = '#c81e24';
      ctx.fillRect(dx - 11, 20, 22, 7);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 6px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('TAXI', dx, 26);
    } else if (kind === 'pickup') {
      // Rugged UAE 4x4 pixel graphic decal on rear cargo bed flank
      const bx = fx(0.82);
      ctx.fillStyle = 'rgba(20, 24, 30, 0.72)';
      ctx.fillRect(bx - 13, 20, 26, 12);
      ctx.fillStyle = '#d9382c';
      ctx.fillRect(bx - 12, 21, 24, 2);
      ctx.fillStyle = '#f2f5f8';
      ctx.font = 'bold 9px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('4x4', bx, 30);
    } else if (kind === 'suv') {
      // Lower silver side-cladding trim highlight
      drawRectFR(0.28, 0.72, 46, 5, 'rgba(215, 224, 232, 0.42)');
    }

    return finalizePixelTex(c);
  });
}

function getTaxiRoofSignTex() {
  return getCachedTex('taxi_roof_sign', () => {
    const { c, ctx } = makePixelCanvas(96, 32);
    ctx.fillStyle = '#ffdf7e';
    ctx.fillRect(0, 0, 96, 32);
    ctx.fillStyle = '#c81e24';
    ctx.fillRect(0, 0, 96, 5);
    ctx.fillRect(0, 27, 96, 5);
    ctx.fillStyle = '#18181c';
    ctx.font = 'bold 12px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('TAXI', 28, 17);
    // Joined RTL Arabic "أجرة"
    ctx.direction = 'rtl';
    ctx.font = 'bold 13px "Cairo", "Noto Sans Arabic", Tahoma, sans-serif';
    ctx.fillText('أجرة', 70, 17);
    ctx.direction = 'ltr';
    return finalizePixelTex(c);
  });
}

function getBusLedHeaderTex() {
  return getCachedTex('bus_led_header', () => {
    const { c, ctx } = makePixelCanvas(128, 24);
    ctx.fillStyle = '#0c0d10';
    ctx.fillRect(0, 0, 128, 24);
    ctx.fillStyle = '#1a1408';
    ctx.fillRect(2, 2, 124, 20);
    ctx.fillStyle = '#ffb82e';
    ctx.font = 'bold 12px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('8  DUBAI MARINA', 64, 13);
    // Pixel LED dot-matrix scanlines
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    for (let y = 2; y < 22; y += 2) ctx.fillRect(2, y, 124, 1);
    return finalizePixelTex(c);
  });
}

function getPickupBedRibTex() {
  return getCachedTex('pickup_bed_rib', () => {
    const { c, ctx } = makePixelCanvas(64, 64);
    ctx.fillStyle = '#181b20';
    ctx.fillRect(0, 0, 64, 64);
    for (let x = 2; x < 64; x += 6) {
      ctx.fillStyle = '#2b303a';
      ctx.fillRect(x, 0, 3, 64);
      ctx.fillStyle = '#39404d';
      ctx.fillRect(x, 0, 1, 64);
    }
    return finalizePixelTex(c, { repeatX: 2, repeatY: 2, clamp: false });
  });
}

function getPickupTailgateTex() {
  return getCachedTex('pickup_tailgate', () => {
    const { c, ctx } = makePixelCanvas(96, 36);
    ctx.clearRect(0, 0, 96, 36);
    // Tailgate latch recess + chrome handle
    ctx.fillStyle = 'rgba(14, 16, 20, 0.8)';
    ctx.fillRect(38, 4, 20, 7);
    ctx.fillStyle = '#d4dde6';
    ctx.fillRect(40, 6, 16, 3);
    // Stamped horizontal ribs + crisp pixel UAE 4x4 badge
    ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
    ctx.fillRect(8, 15, 80, 2);
    ctx.fillRect(8, 28, 80, 2);
    ctx.fillStyle = '#f2f5f8';
    ctx.font = 'bold 10px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('4x4  PICKUP', 48, 25);
    return finalizePixelTex(c);
  });
}

function getTrafficPlateTex(variantIdx) {
  return getCachedTex(`plate_${variantIdx % 8}`, () => {
    const { c, ctx } = makePixelCanvas(64, 18);
    ctx.fillStyle = '#f4f4f0';
    ctx.fillRect(0, 0, 64, 18);
    ctx.fillStyle = '#181b20';
    ctx.fillRect(0, 0, 64, 2);
    ctx.fillRect(0, 16, 64, 2);
    ctx.fillRect(0, 0, 2, 18);
    ctx.fillRect(62, 0, 2, 18);
    const codes = ['A', 'C', 'D', 'H', 'J', 'M', 'P', 'T'];
    const nums = ['41820', '77291', '19304', '88412', '50219', '63904', '24178', '91053'];
    const idx = variantIdx % 8;
    ctx.fillStyle = '#c81e24';
    ctx.fillRect(4, 3, 14, 4);
    ctx.fillStyle = '#14171c';
    ctx.font = 'bold 9px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(codes[idx], 7, 14);
    ctx.font = 'bold 10px monospace';
    ctx.fillText(nums[idx], 22, 13);
    return finalizePixelTex(c);
  });
}

function getTrafficWheelFaceTex(kind) {
  return getCachedTex(`wheel_${kind}`, () => {
    const S = 64;
    const cx = 32;
    const cy = 32;
    const { c, ctx } = makePixelCanvas(S, S);
    ctx.clearRect(0, 0, S, S);

    // Outer rim ring & dark cavity
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const d = Math.hypot(x - cx, y - cy);
        if (d > 30) continue;
        if (d > 27) ctx.fillStyle = '#e2e8f0';
        else if (d > 24) ctx.fillStyle = '#737d8a';
        else ctx.fillStyle = '#1a1e24';
        ctx.fillRect(x, y, 1, 1);
      }
    }

    if (kind === 'bus') {
      // Heavy-duty multi-lug steel transit wheel with vent slots
      for (let y = 0; y < S; y++) {
        for (let x = 0; x < S; x++) {
          const d = Math.hypot(x - cx, y - cy);
          if (d <= 25 && d > 8) {
            ctx.fillStyle = d > 19 ? '#b4bec9' : '#c9d2dc';
            ctx.fillRect(x, y, 1, 1);
          }
        }
      }
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        ctx.fillStyle = '#1c2026';
        ctx.fillRect(Math.round(cx + Math.cos(a) * 19) - 2, Math.round(cy + Math.sin(a) * 19) - 2, 5, 5);
        ctx.fillStyle = '#eef4fa';
        ctx.fillRect(Math.round(cx + Math.cos(a) * 11) - 1, Math.round(cy + Math.sin(a) * 11) - 1, 3, 3);
      }
    } else {
      // 5-spoke (Sedan/Taxi) or 6-spoke (SUV/Pickup) pixel alloy face
      const spokeCount = kind === 'suv' || kind === 'pickup' ? 6 : 5;
      for (let s = 0; s < spokeCount; s++) {
        const ang = (s * Math.PI * 2) / spokeCount;
        const cos = Math.cos(ang);
        const sin = Math.sin(ang);
        for (let r = 6; r <= 27; r++) {
          const hw = 2.6 + (r / 27) * 2.0;
          for (let t = -Math.ceil(hw); t <= Math.ceil(hw); t++) {
            const px = Math.round(cx + cos * r - sin * t);
            const py = Math.round(cy + sin * r + cos * t);
            ctx.fillStyle = t < 0 ? '#eef4fa' : '#a8b3c0';
            ctx.fillRect(px, py, 1, 1);
          }
        }
      }
    }

    // Center hub cap
    ctx.fillStyle = '#6c7684';
    ctx.fillRect(cx - 6, cy - 6, 12, 12);
    ctx.fillStyle = '#dce4ec';
    ctx.fillRect(cx - 4, cy - 4, 8, 8);
    ctx.fillStyle = '#323842';
    ctx.fillRect(cx - 2, cy - 2, 4, 4);

    return finalizePixelTex(c);
  });
}

function getTrafficTireTreadTex() {
  return getCachedTex('tire_tread', () => {
    const { c, ctx } = makePixelCanvas(32, 32);
    ctx.fillStyle = '#181a1f';
    ctx.fillRect(0, 0, 32, 32);
    ctx.fillStyle = '#0d0e12';
    ctx.fillRect(0, 10, 32, 3);
    ctx.fillRect(0, 19, 32, 3);
    for (let x = 0; x < 32; x += 6) {
      ctx.fillStyle = '#292d36';
      ctx.fillRect(x, 2, 4, 7);
      ctx.fillRect((x + 3) % 32, 14, 4, 4);
      ctx.fillRect(x, 23, 4, 7);
    }
    return finalizePixelTex(c, { repeatX: 5, repeatY: 1, clamp: false });
  });
}

function getTrafficGlassTex() {
  return getCachedTex('traffic_glass', () => {
    const { c, ctx } = makePixelCanvas(64, 64);
    ctx.fillStyle = '#111c26';
    ctx.fillRect(0, 0, 64, 64);
    for (let y = 0; y < 26; y++) {
      for (let x = 0; x < 64; x++) {
        if ((x + y) % 2 === 0) {
          ctx.fillStyle = '#1c2f40';
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }
    ctx.fillStyle = 'rgba(185, 222, 248, 0.20)';
    for (let i = 0; i < 64; i++) ctx.fillRect(i, 63 - i, 6, 2);
    return finalizePixelTex(c);
  });
}

// =========================================================================
// LOW-POLY PS1 FACETED TRAFFIC BODY GEOMETRY BUILDERS
// =========================================================================

function extrudeProfile(shape, width, bevel = 0.05) {
  const depth = Math.max(0.05, width - bevel * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelSegments: 2, // Clean faceted PS1 bevels
    steps: 1,
    bevelSize: bevel,
    bevelThickness: bevel,
    curveSegments: 8 // Authentic crisp PS1 low-poly silhouettes
  });
  geo.translate(0, 0, -depth * 0.5);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

const BODY_GEO_CACHE = {};

function getBodyGeometries(arch) {
  if (BODY_GEO_CACHE[arch.kind]) return BODY_GEO_CACHE[arch.kind];

  const lower = new THREE.Shape();
  const upper = new THREE.Shape();
  let upperWidth = arch.w * 0.86;
  let extra = null;

  if (arch.kind === 'sedan' || arch.kind === 'taxi') {
    lower.moveTo(-2.28, 0.34);
    lower.quadraticCurveTo(-2.34, 0.62, -2.22, 0.94);
    lower.lineTo(1.22, 0.96);
    lower.quadraticCurveTo(1.98, 0.94, 2.28, 0.72);
    lower.quadraticCurveTo(2.34, 0.50, 2.22, 0.34);
    lower.closePath();

    upper.moveTo(-1.55, 0.92);
    upper.quadraticCurveTo(-1.18, 1.38, -0.82, 1.42);
    upper.lineTo(0.45, 1.42);
    upper.quadraticCurveTo(0.75, 1.36, 1.24, 0.92);
    upper.closePath();
    upperWidth = arch.w * 0.84;
  } else if (arch.kind === 'suv') {
    lower.moveTo(-2.38, 0.40);
    lower.quadraticCurveTo(-2.46, 0.72, -2.38, 1.18);
    lower.lineTo(1.18, 1.18);
    lower.quadraticCurveTo(2.05, 1.16, 2.38, 0.98);
    lower.quadraticCurveTo(2.46, 0.65, 2.36, 0.40);
    lower.closePath();

    upper.moveTo(-2.24, 1.14);
    upper.quadraticCurveTo(-2.14, 1.76, -1.92, 1.84);
    upper.lineTo(0.42, 1.84);
    upper.quadraticCurveTo(0.68, 1.76, 1.12, 1.14);
    upper.closePath();
    upperWidth = arch.w * 0.87;
  } else if (arch.kind === 'pickup') {
    lower.moveTo(-2.52, 0.42);
    lower.lineTo(-2.54, 1.12);
    lower.lineTo(-0.78, 1.12);
    lower.lineTo(-0.78, 0.74);
    lower.lineTo(-2.38, 0.74);
    lower.lineTo(-2.38, 1.12);
    lower.lineTo(1.38, 1.14);
    lower.quadraticCurveTo(2.15, 1.12, 2.50, 0.92);
    lower.quadraticCurveTo(2.58, 0.64, 2.46, 0.42);
    lower.closePath();

    upper.moveTo(-0.74, 1.10);
    upper.lineTo(-0.68, 1.76);
    upper.lineTo(0.56, 1.76);
    upper.quadraticCurveTo(0.84, 1.66, 1.28, 1.10);
    upper.closePath();
    upperWidth = arch.w * 0.86;
    extra = 'pickup-bed';
  } else {
    lower.moveTo(-5.20, 0.42);
    lower.quadraticCurveTo(-5.32, 0.78, -5.28, 2.86);
    lower.quadraticCurveTo(-5.24, 3.04, -4.96, 3.06);
    lower.lineTo(4.88, 3.06);
    lower.quadraticCurveTo(5.26, 3.02, 5.30, 2.52);
    lower.lineTo(5.32, 0.82);
    lower.quadraticCurveTo(5.30, 0.48, 5.10, 0.42);
    lower.closePath();

    upper.moveTo(-4.85, 1.48);
    upper.lineTo(4.95, 1.48);
    upper.lineTo(4.95, 2.66);
    upper.lineTo(-4.85, 2.66);
    upper.closePath();
    upperWidth = arch.w + 0.03;
    extra = 'bus-livery';
  }

  const res = {
    lowerGeo: extrudeProfile(lower, arch.w, arch.kind === 'bus' ? 0.08 : 0.055),
    upperGeo: extrudeProfile(upper, upperWidth, arch.kind === 'bus' ? 0.01 : 0.045),
    extra
  };
  BODY_GEO_CACHE[arch.kind] = res;
  return res;
}

const SHARED_DARK_TRIM_MAT = new THREE.MeshStandardMaterial({ color: 0x1a1e24, roughness: 0.72, metalness: 0.14 });
const SHARED_CHROME_MAT = new THREE.MeshStandardMaterial({ color: 0xe6edf4, roughness: 0.16, metalness: 0.92 });

let SHARED_TIRE_MAT = null;
let SHARED_GLASS_MAT = null;

function ensureSharedTrafficMats() {
  if (!SHARED_TIRE_MAT) {
    SHARED_TIRE_MAT = new THREE.MeshStandardMaterial({
      map: getTrafficTireTreadTex(),
      roughness: 0.86,
      metalness: 0.06
    });
  }
  if (!SHARED_GLASS_MAT) {
    SHARED_GLASS_MAT = new THREE.MeshStandardMaterial({
      map: getTrafficGlassTex(),
      color: 0xffffff,
      roughness: 0.12,
      metalness: 0.24,
      envMapIntensity: 1.7
    });
  }
}

function buildTrafficCarMesh(arch, glowTex, seedIdx = 0) {
  ensureSharedTrafficMats();
  const g = new THREE.Group();
  const geos = getBodyGeometries(arch);

  const bodyMat = new THREE.MeshStandardMaterial({
    color: arch.color,
    metalness: 0.34,
    roughness: 0.28,
    envMapIntensity: 1.35
  });

  const lowerMesh = new THREE.Mesh(geos.lowerGeo, bodyMat);
  lowerMesh.castShadow = true;
  lowerMesh.receiveShadow = true;
  g.add(lowerMesh);

  // Exact proud front/rear surface Z clearances accounting for ExtrudeGeometry bevels!
  const frontZ =
    arch.kind === 'bus' ? 5.42 : arch.kind === 'pickup' ? 2.61 : arch.kind === 'suv' ? 2.49 : 2.38;
  const rearZ =
    arch.kind === 'bus' ? -5.41 : arch.kind === 'pickup' ? -2.61 : arch.kind === 'suv' ? -2.49 : -2.38;
  const lampY = arch.kind === 'bus' ? 0.92 : arch.kind === 'suv' || arch.kind === 'pickup' ? 0.86 : 0.72;

  // Pixel-Art Side Detail / Livery Panels (zero Z-fighting via polygonOffset!)
  if (arch.kind === 'bus') {
    const redMat = new THREE.MeshStandardMaterial({ color: 0xc91e24, roughness: 0.32, metalness: 0.2 });

    // Detailed Dubai RTA red/white livery + panoramic pixel windows with mullions on both flanks!
    for (const side of [-1, 1]) {
      const sideBusMat = new THREE.MeshStandardMaterial({
        map: getTrafficSideTex('bus', side),
        roughness: 0.26,
        metalness: 0.18,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2
      });
      const sidePanel = new THREE.Mesh(new THREE.PlaneGeometry(arch.l * 0.95, 2.46), sideBusMat);
      sidePanel.position.set(side * (arch.w * 0.5 + 0.012), 1.74, 0);
      sidePanel.rotation.y = side * (Math.PI / 2);
      g.add(sidePanel);

      // Extended bus side mirrors
      const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.34, 0.14), SHARED_DARK_TRIM_MAT);
      mirror.position.set(side * (arch.w * 0.5 + 0.12), 2.15, frontZ - 0.15);
      g.add(mirror);
    }

    // Front panoramic windshield & rear window glass
    const frontGlass = new THREE.Mesh(new THREE.PlaneGeometry(arch.w * 0.88, 1.18), SHARED_GLASS_MAT);
    frontGlass.position.set(0, 2.02, frontZ + 0.005);
    g.add(frontGlass);

    // Red RTA roof accent & rooftop A/C pod unit
    const roofCap = new THREE.Mesh(new THREE.BoxGeometry(arch.w * 0.92, 0.14, arch.l * 0.94), redMat);
    roofCap.position.set(0, 3.08, 0);
    g.add(roofCap);
    const acPod = new THREE.Mesh(new THREE.BoxGeometry(arch.w * 0.58, 0.24, 3.2), bodyMat);
    acPod.position.set(0, 3.24, -0.4);
    g.add(acPod);

    // Crisp Pixel Amber Dot-Matrix LED Route Destination Header!
    const ledSign = new THREE.Mesh(
      new THREE.PlaneGeometry(1.65, 0.28),
      new THREE.MeshBasicMaterial({ map: getBusLedHeaderTex() })
    );
    ledSign.position.set(0, 2.74, frontZ - 0.02);
    g.add(ledSign);

    // Red RTA rear stripe
    const rearStripe = new THREE.Mesh(new THREE.BoxGeometry(arch.w * 0.96, 0.36, 0.06), redMat);
    rearStripe.position.set(0, 1.32, rearZ - 0.01);
    g.add(rearStripe);
  } else {
    const cabMesh = new THREE.Mesh(geos.upperGeo, SHARED_GLASS_MAT);
    cabMesh.castShadow = true;
    g.add(cabMesh);

    // Painted roof cap matching car/taxi livery
    const roofMat = new THREE.MeshStandardMaterial({
      color: arch.roofColor,
      metalness: 0.30,
      roughness: 0.26
    });
    const roofL = arch.kind === 'suv' ? 2.25 : arch.kind === 'pickup' ? 1.24 : 1.32;
    const roofY = arch.kind === 'suv' ? 1.845 : arch.kind === 'pickup' ? 1.765 : 1.425;
    const roofZ = arch.kind === 'suv' ? -0.72 : arch.kind === 'pickup' ? -0.06 : -0.18;
    const roofMesh = new THREE.Mesh(new THREE.BoxGeometry(arch.w * 0.78, 0.055, roofL), roofMat);
    roofMesh.position.set(0, roofY, roofZ);
    g.add(roofMesh);

    // Side door seams, handles, moldings & livery overlays + low-poly side mirrors + window mullions
    const sideLen = arch.l * 0.88;
    const sideH = arch.kind === 'suv' || arch.kind === 'pickup' ? 0.72 : 0.58;
    const sideY = arch.kind === 'suv' || arch.kind === 'pickup' ? 0.80 : 0.66;
    for (const side of [-1, 1]) {
      const sideMat = new THREE.MeshStandardMaterial({
        map: getTrafficSideTex(arch.kind, side),
        transparent: true,
        depthWrite: false,
        roughness: 0.44,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2
      });
      const sidePlane = new THREE.Mesh(new THREE.PlaneGeometry(sideLen, sideH), sideMat);
      sidePlane.position.set(side * (arch.w * 0.5 + 0.009), sideY, 0);
      sidePlane.rotation.y = side * (Math.PI / 2);
      g.add(sidePlane);

      // Low-poly side mirrors
      const mirrorY = arch.kind === 'suv' || arch.kind === 'pickup' ? 1.20 : 1.00;
      const mirrorZ = arch.kind === 'pickup' ? 0.72 : 0.56;
      const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.085, 0.11), bodyMat);
      mirror.position.set(side * (arch.w * 0.5 + 0.05), mirrorY, mirrorZ);
      g.add(mirror);

      // Dark B-pillar window mullion bar
      const bPillar = new THREE.Mesh(
        new THREE.BoxGeometry(0.03, arch.kind === 'sedan' || arch.kind === 'taxi' ? 0.42 : 0.58, 0.09),
        SHARED_DARK_TRIM_MAT
      );
      bPillar.position.set(
        side * (arch.w * 0.435),
        arch.kind === 'sedan' || arch.kind === 'taxi' ? 1.18 : 1.46,
        arch.kind === 'pickup' ? 0.04 : -0.10
      );
      g.add(bPillar);
    }

    if (arch.kind === 'taxi') {
      // Illuminated Dubai RTA Taxi roof beacon with Arabic/English pixel texture!
      const signTex = getTaxiRoofSignTex();
      const signMat = new THREE.MeshStandardMaterial({
        map: signTex,
        emissiveMap: signTex,
        emissive: 0xffc858,
        emissiveIntensity: 1.25,
        roughness: 0.25
      });
      const sign = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.17, 0.22), signMat);
      sign.position.set(0, 1.545, 0.05);
      g.add(sign);
    }

    if (arch.kind === 'suv') {
      // Sculpted Gulf SUV roof rails & rear chrome tailgate trim bar
      for (const sx of [-0.62, 0.62]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.06, 2.05), SHARED_DARK_TRIM_MAT);
        rail.position.set(sx, 1.90, -0.72);
        g.add(rail);
      }
      const rearChrome = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.06, 0.04), SHARED_CHROME_MAT);
      rearChrome.position.set(0, 0.98, rearZ - 0.01);
      g.add(rearChrome);
    }

    if (arch.kind === 'sedan') {
      // Subtle chrome trunk lip trim
      const trunkTrim = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.035, 0.03), SHARED_CHROME_MAT);
      trunkTrim.position.set(0, 0.84, rearZ - 0.01);
      g.add(trunkTrim);
    }

    if (arch.kind === 'pickup') {
      // Ribbed pixel dark cargo bed liner, tubular sport rollbar & stamped tailgate detail!
      const linerMat = new THREE.MeshStandardMaterial({ map: getPickupBedRibTex(), roughness: 0.9 });
      const liner = new THREE.Mesh(new THREE.BoxGeometry(arch.w * 0.84, 0.08, 1.62), linerMat);
      liner.position.set(0, 0.78, -1.62);
      g.add(liner);

      const rollBar = new THREE.Mesh(
        new THREE.TorusGeometry(0.68, 0.04, 6, 12, Math.PI),
        SHARED_DARK_TRIM_MAT
      );
      rollBar.position.set(0, 1.12, -0.82);
      g.add(rollBar);

      const tailgateDecal = new THREE.Mesh(
        new THREE.PlaneGeometry(1.36, 0.52),
        new THREE.MeshBasicMaterial({ map: getPickupTailgateTex(), transparent: true })
      );
      tailgateDecal.rotation.y = Math.PI;
      tailgateDecal.position.set(0, 0.86, rearZ - 0.025);
      g.add(tailgateDecal);

      const stepBumper = new THREE.Mesh(new THREE.BoxGeometry(arch.w * 0.96, 0.14, 0.12), SHARED_CHROME_MAT);
      stepBumper.position.set(0, 0.50, rearZ - 0.04);
      g.add(stepBumper);
    }
  }

  // Distinct Pixel Front Grille & Miniature Dubai Front/Rear License Plates
  const grilleW = arch.kind === 'bus' ? arch.w * 0.62 : arch.w * 0.44;
  const grilleH = arch.kind === 'bus' ? 0.34 : arch.kind === 'suv' || arch.kind === 'pickup' ? 0.26 : 0.17;
  const grilleMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(grilleW, grilleH),
    new THREE.MeshStandardMaterial({ map: getTrafficGrilleTex(arch.kind), roughness: 0.35, metalness: 0.4 })
  );
  grilleMesh.position.set(0, lampY - (arch.kind === 'bus' ? 0.10 : 0.02), frontZ + 0.025);
  g.add(grilleMesh);

  const plateMat = new THREE.MeshStandardMaterial({ map: getTrafficPlateTex(seedIdx), roughness: 0.38 });
  const fPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.12), plateMat);
  fPlate.position.set(0, lampY - (arch.kind === 'bus' ? 0.36 : 0.21), frontZ + 0.03);
  const rPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.12), plateMat);
  rPlate.rotation.y = Math.PI;
  rPlate.position.set(0, lampY - (arch.kind === 'bus' ? 0.24 : 0.14), rearZ - 0.03);
  g.add(fPlate, rPlate);

  // Pixel Multi-Element Headlights, Brake/Tail Lights, and Left/Right Amber Turn Signals
  const hlTex = getTrafficHeadlampTex(arch.kind);
  const tlTex = getTrafficTaillampTex(arch.kind);
  const hlMat = new THREE.MeshStandardMaterial({
    map: hlTex,
    emissiveMap: hlTex,
    emissive: 0xfff1cc,
    emissiveIntensity: 0.25,
    roughness: 0.18
  });
  const tlMat = new THREE.MeshStandardMaterial({
    map: tlTex,
    emissiveMap: tlTex,
    emissive: 0xff2020,
    emissiveIntensity: 0.0,
    roughness: 0.18
  });
  const indLMat = new THREE.MeshStandardMaterial({
    color: 0xd47c14,
    emissive: 0xff9414,
    emissiveIntensity: 0.0
  });
  const indRMat = new THREE.MeshStandardMaterial({
    color: 0xd47c14,
    emissive: 0xff9414,
    emissiveIntensity: 0.0
  });

  const brakeSprites = [];
  const tallTail = arch.kind === 'suv' || arch.kind === 'pickup' || arch.kind === 'bus';
  const tlW = tallTail ? 0.18 : 0.38;
  const tlH = tallTail ? 0.34 : 0.17;

  for (const sx of [-1, 1]) {
    const lx = sx * (arch.w * 0.35);
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.17, 0.06), hlMat);
    hl.position.set(lx, lampY, frontZ);
    g.add(hl);

    const tl = new THREE.Mesh(new THREE.BoxGeometry(tlW, tlH, 0.06), tlMat);
    tl.position.set(sx * (arch.w * (tallTail ? 0.40 : 0.35)), lampY + (tallTail ? 0.08 : 0.04), rearZ);
    g.add(tl);

    const indMat = sx === 1 ? indLMat : indRMat;
    const fInd = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.13, 0.08), indMat);
    fInd.position.set(sx * (arch.w * 0.46), lampY, frontZ - 0.08);
    const rInd = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.13, 0.08), indMat);
    rInd.position.set(sx * (arch.w * 0.46), lampY + 0.02, rearZ + 0.06);
    g.add(fInd, rInd);

    const bsp = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTex,
        color: 0xff2218,
        transparent: true,
        opacity: 0.0,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    bsp.position.set(lx, lampY + 0.04, rearZ - 0.14);
    bsp.scale.set(1.3, 1.1, 1);
    g.add(bsp);
    brakeSprites.push(bsp);
  }

  // Round Spinning Low-Poly PS1 Wheels (12 segments) with Crisp Pixel Alloy Rims!
  const wr = arch.wheelR;
  const wheelMeshes = [];
  const wheelGeo = new THREE.CylinderGeometry(wr, wr, 0.25, 12);
  wheelGeo.rotateZ(Math.PI / 2);
  const rimDiscGeo = new THREE.CircleGeometry(wr * 0.68, 12);
  const wheelFaceMat = new THREE.MeshStandardMaterial({
    map: getTrafficWheelFaceTex(arch.kind),
    transparent: true,
    roughness: 0.28,
    metalness: 0.72
  });

  for (const az of arch.axles) {
    for (const sx of [-1, 1]) {
      const wg = new THREE.Group();
      wg.position.set(sx * (arch.w * 0.46), wr, az);
      const t = new THREE.Mesh(wheelGeo, SHARED_TIRE_MAT);
      t.castShadow = true;

      // Crisp pixel alloy rim disc cleanly proud on outer wheel face
      const rimFace = new THREE.Mesh(rimDiscGeo, wheelFaceMat);
      rimFace.rotation.y = sx * (Math.PI / 2);
      rimFace.position.x = sx * 0.132;

      wg.add(t, rimFace);
      g.add(wg);
      wheelMeshes.push(wg);
    }
  }

  return {
    group: g,
    wheelMeshes,
    hlMat,
    tlMat,
    indLMat,
    indRMat,
    brakeSprites,
    wheelRadius: wr,
    halfLength: arch.l * 0.5,
    halfWidth: arch.w * 0.5
  };
}

export class TrafficSystem {
  constructor(scene, glowTex, count = 40) {
    this.scene = scene;
    this.enabled = true;
    this.group = new THREE.Group();
    this.group.name = 'UAETraffic';
    scene.add(this.group);

    this.vehicles = [];
    this.isNightOrSunset = false;

    for (let i = 0; i < count; i++) {
      const arch = ARCHETYPES[i % ARCHETYPES.length];
      const visual = buildTrafficCarMesh(arch, glowTex, i);
      this.group.add(visual.group);

      const car = {
        ...visual,
        arch,
        axis: i % 2 === 0 ? 'ns' : 'ew',
        roadIndex: 0,
        dir: i % 4 < 2 ? -1 : 1,
        lane: 0,
        targetLane: 0,
        laneOffsetCurrent: 0,
        laneChangeTimer: 5 + (i % 9) * 1.8,
        indicatorDir: 0, // -1 right, +1 left, 0 off
        x: 0,
        z: 0,
        vx: 0,
        vz: 0,
        yaw: 0,
        baseYaw: 0,
        speed: arch.maxSpeed * 0.72,
        braking: false,
        stunTimer: 0
      };
      this._assignLaneSpawn(car, i);
      this.vehicles.push(car);
    }

    this.pedestrians = [];
    this._buildPedestrians();
  }

  _laneToOffset(road, lane, dir, isNS) {
    const dist = road.medianWidth * 0.5 + (lane + 0.5) * road.laneWidth;
    if (isNS) return dir === -1 ? dist : -dist;
    return dir === 1 ? dist : -dist;
  }

  _assignLaneSpawn(car, seed) {
    // Seed first 10 diverse vehicles (Taxi, SUV, Sedan, Pickup, RTA Bus!) along Sheikh Zayed Road!
    if (seed < 10) {
      car.axis = 'ns';
      car.roadIndex = 2; // Sheikh Zayed Road (E11)
      const r = NS_ROADS[2];
      car.dir = seed % 2 === 0 ? -1 : 1;
      car.lane = (seed + 1) % r.lanesPerDir;
      car.targetLane = car.lane;
      car.laneOffsetCurrent = this._laneToOffset(r, car.lane, car.dir, true);
      car.x = r.x + car.laneOffsetCurrent;
      car.z = 270 - seed * 56;
      car.baseYaw = car.dir === -1 ? Math.PI : 0;
      car.yaw = car.baseYaw;
      car.group.position.set(car.x, getGroundHeight(car.x, car.z), car.z);
      car.group.rotation.y = car.yaw;
      return;
    }

    if (car.axis === 'ns') {
      car.roadIndex = seed % NS_ROADS.length;
      const r = NS_ROADS[car.roadIndex];
      car.lane = seed % r.lanesPerDir;
      car.targetLane = car.lane;
      car.laneOffsetCurrent = this._laneToOffset(r, car.lane, car.dir, true);
      car.x = r.x + car.laneOffsetCurrent;
      car.z = r.zMin + 45 + ((seed * 137) % (r.zMax - r.zMin - 90));
      car.baseYaw = car.dir === -1 ? Math.PI : 0;
      car.yaw = car.baseYaw;
    } else {
      car.roadIndex = seed % EW_ROADS.length;
      const r = EW_ROADS[car.roadIndex];
      car.lane = seed % r.lanesPerDir;
      car.targetLane = car.lane;
      car.laneOffsetCurrent = this._laneToOffset(r, car.lane, car.dir, false);
      car.z = r.z + car.laneOffsetCurrent;
      car.x = r.xMin + 45 + ((seed * 149) % (r.xMax - r.xMin - 90));
      car.baseYaw = car.dir === 1 ? Math.PI * 0.5 : -Math.PI * 0.5;
      car.yaw = car.baseYaw;
    }
    car.group.position.set(car.x, getGroundHeight(car.x, car.z), car.z);
    car.group.rotation.y = car.yaw;
  }

  _buildPedestrians() {
    const clothes = [0xf2f2ef, 0x263448, 0x7c3b36, 0x3b5c49, 0xd8cbb8, 0x1b1d22];
    const headMat = new THREE.MeshStandardMaterial({ color: 0xc99c7b, roughness: 0.72 });
    const legMat = new THREE.MeshStandardMaterial({ color: 0x22262e, roughness: 0.86 });

    for (let i = 0; i < 24; i++) {
      const pg = new THREE.Group();
      const torsoMat = new THREE.MeshStandardMaterial({ color: clothes[i % clothes.length], roughness: 0.8 });

      const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 6, 6), headMat);
      head.position.y = 1.62;
      pg.add(head);

      const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.36, 3, 6), torsoMat);
      torso.position.y = 1.18;
      torso.castShadow = true;
      pg.add(torso);

      const legL = new THREE.Mesh(new THREE.CapsuleGeometry(0.065, 0.56, 3, 6), legMat);
      legL.position.set(0.09, 0.48, 0);
      const legR = legL.clone();
      legR.position.x = -0.09;
      pg.add(legL, legR);

      const road = i < 10 ? NS_ROADS[0] : i < 18 ? NS_ROADS[2] : NS_ROADS[3];
      const hw = getRoadHalfWidth(road);
      const side = i % 2 === 0 ? -1 : 1;
      const x = road.x + side * (hw + 4.8 + (i % 3) * 1.3);
      const z = -480 + ((i * 89) % 960);

      pg.position.set(x, 0.12, z);
      this.group.add(pg);

      this.pedestrians.push({
        group: pg,
        legL,
        legR,
        x,
        z,
        dir: i % 2 === 0 ? 1 : -1,
        speed: 1.25 + (i % 4) * 0.25,
        phase: i * 1.3
      });
    }
  }

  setEnabled(enabled) {
    this.enabled = enabled;
    this.group.visible = enabled;
  }

  setLightingMode(mode) {
    this.isNightOrSunset = mode === 'night' || mode === 'sunset';
    const hlEmit = mode === 'night' ? 2.6 : mode === 'sunset' ? 1.3 : 0.12;
    for (const c of this.vehicles) {
      c.hlMat.emissiveIntensity = hlEmit;
    }
  }

  update(dt, timeSec, playerX, playerZ) {
    if (!this.enabled) return;
    const clampedDt = Math.min(dt, 0.05);
    const blinkOn = Math.floor(timeSec * 2.5) % 2 === 0;

    for (let i = 0; i < this.vehicles.length; i++) {
      const c = this.vehicles[i];
      if (c.stunTimer > 0) c.stunTimer -= clampedDt;

      const isNS = c.axis === 'ns';
      const road = isNS ? NS_ROADS[c.roadIndex] : EW_ROADS[c.roadIndex];
      const roadLimitMs = (road.speedLimit / 3.6) * 0.88;
      let desiredSpeed = Math.min(c.arch.maxSpeed, roadLimitMs);
      if (c.stunTimer > 0) desiredSpeed = 0;

      const fx = Math.sin(c.baseYaw);
      const fz = Math.cos(c.baseYaw);

      // 1. Check upcoming red/amber traffic lights
      let nearIntersection = false;
      for (let k = 0; k < INTERSECTIONS.length; k++) {
        const inter = INTERSECTIONS[k];
        if (isNS && Math.abs(inter.x - road.x) > 1) continue;
        if (!isNS && Math.abs(inter.z - road.z) > 1) continue;

        const stopDist = (isNS ? inter.halfD : inter.halfW) + 6.5 + c.halfLength;
        const delta = isNS ? (inter.z - c.z) * c.dir : (inter.x - c.x) * c.dir;
        if (Math.abs(delta) < stopDist + 16) nearIntersection = true;
        if (delta > stopDist - 1.5 && delta < stopDist + 26) {
          const st = getSignalState(inter, timeSec);
          const mySignal = isNS ? st.ns : st.ew;
          if (mySignal !== 'green') {
            const distToStop = Math.max(0, delta - stopDist);
            desiredSpeed = Math.min(desiredSpeed, distToStop * 0.85);
            if (distToStop < 2.2) desiredSpeed = 0;
          }
        }
      }

      // 2. Safe headway behind player's Pathfinder R51
      const px = playerX - c.x;
      const pz = playerZ - c.z;
      const pFwd = px * fx + pz * fz;
      const pSide = Math.abs(px * fz - pz * fx);
      let blockedAhead = false;
      if (pFwd > c.halfLength && pFwd < 22 + c.halfLength && pSide < 2.6) {
        desiredSpeed = Math.min(desiredSpeed, Math.max(0, (pFwd - c.halfLength - 5.2) * 1.1));
        if (pFwd < 16 + c.halfLength) blockedAhead = true;
      }

      // 3. Safe headway behind other traffic cars
      for (let j = 0; j < this.vehicles.length; j++) {
        if (i === j) continue;
        const o = this.vehicles[j];
        const ox = o.x - c.x;
        const oz = o.z - c.z;
        const oFwd = ox * fx + oz * fz;
        const oSide = Math.abs(ox * fz - oz * fx);
        const safeGap = c.halfLength + o.halfLength + 4.2;
        if (oFwd > 1.0 && oFwd < safeGap + 15 && oSide < 2.2) {
          desiredSpeed = Math.min(desiredSpeed, Math.max(0, (oFwd - safeGap) * 1.2));
          if (oFwd < safeGap + 8 && o.speed < c.arch.maxSpeed * 0.85) blockedAhead = true;
        }
      }

      // 4. Smart Lane-Changing with Blinking Turn Indicators!
      c.laneChangeTimer -= clampedDt;
      const targetOff = this._laneToOffset(road, c.targetLane, c.dir, isNS);
      const laneErr = targetOff - c.laneOffsetCurrent;

      if (
        Math.abs(laneErr) < 0.08 &&
        !nearIntersection &&
        c.speed > 5 &&
        road.lanesPerDir > 1 &&
        (c.laneChangeTimer <= 0 || blockedAhead)
      ) {
        const candidateLane =
          c.lane === 0 ? 1 : c.lane === road.lanesPerDir - 1 ? c.lane - 1 : c.lane + (i % 2 === 0 ? 1 : -1);
        const candOff = this._laneToOffset(road, candidateLane, c.dir, isNS);
        let clear = true;
        const checkX = isNS ? road.x + candOff : c.x;
        const checkZ = isNS ? c.z : road.z + candOff;
        if (Math.hypot(playerX - checkX, playerZ - checkZ) < 16) clear = false;
        for (let j = 0; clear && j < this.vehicles.length; j++) {
          if (j === i) continue;
          const o = this.vehicles[j];
          if (Math.hypot(o.x - checkX, o.z - checkZ) < c.halfLength + o.halfLength + 7) clear = false;
        }
        if (clear) {
          const deltaLane = candidateLane - c.lane;
          c.indicatorDir = deltaLane > 0 ? -1 : 1;
          c.targetLane = candidateLane;
          c.laneChangeTimer = 9 + ((i * 7) % 10);
        } else {
          c.laneChangeTimer = 3.0;
        }
      }

      // Smoothly steer into target lane while blinking indicator
      let lateralSteerYaw = 0;
      if (Math.abs(laneErr) > 0.06) {
        const step = Math.sign(laneErr) * Math.min(Math.abs(laneErr), clampedDt * 2.1);
        c.laneOffsetCurrent += step;
        lateralSteerYaw = Math.max(-0.16, Math.min(0.16, -c.indicatorDir * 0.11 * Math.min(1, Math.abs(laneErr))));
      } else {
        c.lane = c.targetLane;
        c.indicatorDir = 0;
      }

      // Longitudinal acceleration / braking
      c.braking = desiredSpeed < c.speed - 0.5 || desiredSpeed < 0.25;
      c.speed += (desiredSpeed - c.speed) * Math.min(1, clampedDt * (c.braking ? 5.6 : 1.7));
      if (c.speed < 0.05 && desiredSpeed < 0.1) c.speed = 0;

      c.vx = fx * c.speed;
      c.vz = fz * c.speed;
      if (isNS) {
        c.z += c.vz * clampedDt;
        c.x = road.x + c.laneOffsetCurrent;
        if (c.dir === -1 && c.z < road.zMin + 18) c.z = road.zMax - 18;
        if (c.dir === 1 && c.z > road.zMax - 18) c.z = road.zMin + 18;
      } else {
        c.x += c.vx * clampedDt;
        c.z = road.z + c.laneOffsetCurrent;
        if (c.dir === 1 && c.x > road.xMax - 18) c.x = road.xMin + 18;
        if (c.dir === -1 && c.x < road.xMin + 18) c.x = road.xMax - 18;
      }

      c.yaw = c.baseYaw + lateralSteerYaw;
      const gy = getGroundHeight(c.x, c.z);
      c.group.position.set(c.x, gy, c.z);
      c.group.rotation.y = c.yaw;

      // Spin round wheels
      const spin = (c.speed / c.wheelRadius) * clampedDt;
      for (const w of c.wheelMeshes) w.rotation.x += spin;

      // Brake & running lights (glow brightly ONLY when braking!)
      const runningTail = this.isNightOrSunset ? 0.55 : 0.0;
      c.tlMat.emissiveIntensity = c.braking ? 3.2 : runningTail;
      for (const sp of c.brakeSprites) {
        const show = c.braking || this.isNightOrSunset;
        sp.visible = show;
        sp.material.opacity = c.braking ? 0.85 : this.isNightOrSunset ? 0.28 : 0;
        const sc = c.braking ? 1.7 : 1.05;
        sp.scale.set(sc, sc * 0.85, 1);
      }

      // Blinking amber indicators during lane changes (or hazards when stunned after collision!)
      const leftOn = (c.indicatorDir === 1 || c.stunTimer > 0) && blinkOn;
      const rightOn = (c.indicatorDir === -1 || c.stunTimer > 0) && blinkOn;
      c.indLMat.emissiveIntensity = leftOn ? 3.2 : 0.0;
      c.indRMat.emissiveIntensity = rightOn ? 3.2 : 0.0;
    }

    // Animate sidewalk pedestrians
    for (const p of this.pedestrians) {
      p.z += p.dir * p.speed * clampedDt;
      if (p.z > 540) p.dir = -1;
      if (p.z < -540) p.dir = 1;
      p.phase += clampedDt * p.speed * 5.2;
      p.group.position.z = p.z;
      p.group.rotation.y = p.dir > 0 ? 0 : Math.PI;
      p.legL.rotation.x = Math.sin(p.phase) * 0.55;
      p.legR.rotation.x = -Math.sin(p.phase) * 0.55;
    }
  }
}

/**
 * Tire smoke, N2O blue/amber exhaust embers & persistent asphalt skid marks (zero per-frame GC).
 */
export class VehicleParticleSystem {
  constructor(scene, maxCount = 120) {
    this.tex = createParticleTexture();
    if (this.tex) {
      this.tex.magFilter = THREE.NearestFilter;
      this.tex.minFilter = THREE.NearestFilter;
      this.tex.generateMipmaps = false;
    }
    this.particles = [];
    this.group = new THREE.Group();
    scene.add(this.group);

    for (let i = 0; i < maxCount; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.tex,
        color: 0xe6e2dc,
        transparent: true,
        opacity: 0,
        depthWrite: false
      });
      const sp = new THREE.Sprite(mat);
      sp.visible = false;
      this.group.add(sp);
      this.particles.push({ sprite: sp, life: 0, maxLife: 0.7, vx: 0, vy: 0, vz: 0, grow: 1.8, baseOpacity: 0.48 });
    }
    this.cursor = 0;
    this.emitAccum = 0;
    this.nitroAccum = 0;

    // Persistent pooled rubber skid marks on asphalt/mountain road behind both rear wheels
    this.maxSkids = 220;
    this.skids = [];
    this.skidCursor = 0;
    this.skidDistAccum = 0;
    this.lastSkidX = null;
    this.lastSkidZ = null;
    const skidGeo = new THREE.PlaneGeometry(0.28, 0.92);
    skidGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < this.maxSkids; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x0b0c0f,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1
      });
      const m = new THREE.Mesh(skidGeo, mat);
      m.visible = false;
      this.group.add(m);
      this.skids.push({ mesh: m, life: 0, maxLife: 14.0, baseOpacity: 0.5 });
    }
  }

  emit(x, y, z, vx, vy, vz, scale, colorHex, maxLife = 0.65, baseOpacity = 0.48, additive = false, growMult = 2.6) {
    const p = this.particles[this.cursor];
    this.cursor = (this.cursor + 1) % this.particles.length;
    p.sprite.position.set(x, y, z);
    p.sprite.scale.set(scale, scale, 1);
    p.sprite.material.color.setHex(colorHex);
    p.sprite.material.blending = additive ? THREE.AdditiveBlending : THREE.NormalBlending;
    p.sprite.material.opacity = baseOpacity;
    p.sprite.visible = true;
    p.life = maxLife;
    p.maxLife = maxLife;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.grow = scale * growMult;
    p.baseOpacity = baseOpacity;
  }

  stampSkid(x, z, yaw, opacity = 0.46) {
    const sk = this.skids[this.skidCursor];
    this.skidCursor = (this.skidCursor + 1) % this.maxSkids;
    const gy = getGroundHeight(x, z);
    sk.mesh.position.set(x, gy + 0.06, z);
    sk.mesh.rotation.y = yaw;
    sk.mesh.material.opacity = opacity;
    sk.mesh.visible = true;
    sk.life = 14.0;
    sk.maxLife = 14.0;
    sk.baseOpacity = opacity;
  }

  update(dt, physics) {
    const slip = Math.max(physics.lateralSlip || 0, physics.wheelSpin || 0, (physics.drift || 0) * 0.85);
    const fwdX = Math.sin(physics.yaw);
    const fwdZ = Math.cos(physics.yaw);
    const leftX = Math.cos(physics.yaw);
    const leftZ = -Math.sin(physics.yaw);
    const py = physics.y || 0;

    // 1. Billowing drift / burnout tire smoke + dark asphalt skid marks (elevation-aware!)
    if (slip > 0.22) {
      this.emitAccum += dt * Math.min(62, 24 + slip * 44);
      while (this.emitAccum >= 1) {
        this.emitAccum -= 1;
        for (const side of [-0.83, 0.83]) {
          const wx = physics.x - fwdX * 1.42 + leftX * side;
          const wz = physics.z - fwdZ * 1.42 + leftZ * side;
          this.emit(
            wx + (Math.random() - 0.5) * 0.22,
            py + 0.22,
            wz + (Math.random() - 0.5) * 0.22,
            -fwdX * (1.8 + Math.random()) + (Math.random() - 0.5) * 0.9,
            0.72 + Math.random() * 0.82,
            -fwdZ * (1.8 + Math.random()) + (Math.random() - 0.5) * 0.9,
            0.58 + slip * 0.42,
            0xece8e2,
            0.74 + slip * 0.30,
            0.44 + slip * 0.14,
            false,
            2.7
          );
        }
      }

      if (this.lastSkidX === null) {
        this.lastSkidX = physics.x;
        this.lastSkidZ = physics.z;
      }
      const moved = Math.hypot(physics.x - this.lastSkidX, physics.z - this.lastSkidZ);
      this.skidDistAccum += moved;
      this.lastSkidX = physics.x;
      this.lastSkidZ = physics.z;
      if (this.skidDistAccum >= 0.72) {
        this.skidDistAccum = 0;
        const travelYaw =
          Math.hypot(physics.vx || 0, physics.vz || 0) > 1.2
            ? Math.atan2(physics.vx, physics.vz)
            : physics.yaw;
        const op = Math.min(0.56, 0.24 + slip * 0.34);
        for (const side of [-0.83, 0.83]) {
          const wx = physics.x - fwdX * 1.39 + leftX * side;
          const wz = physics.z - fwdZ * 1.39 + leftZ * side;
          this.stampSkid(wx, wz, travelYaw, op);
        }
      }
    } else {
      this.lastSkidX = null;
      this.lastSkidZ = null;
      this.skidDistAccum = 0;
    }

    // 2. Electric cyan/amber Nitrous N2O boost exhaust trail embers!
    if (physics.nitroActive || physics.nitrousActive) {
      this.nitroAccum += dt * 48;
      while (this.nitroAccum >= 1) {
        this.nitroAccum -= 1;
        const ex = physics.x - fwdX * 2.48 - leftX * 0.58;
        const ez = physics.z - fwdZ * 2.48 - leftZ * 0.58;
        const col = Math.random() < 0.72 ? 0x3ac8ff : 0xffaa44;
        this.emit(
          ex + (Math.random() - 0.5) * 0.08,
          py + 0.42 + (Math.random() - 0.5) * 0.06,
          ez + (Math.random() - 0.5) * 0.08,
          -fwdX * (9 + Math.random() * 6) + (Math.random() - 0.5) * 1.1,
          0.18 + Math.random() * 0.35,
          -fwdZ * (9 + Math.random() * 6) + (Math.random() - 0.5) * 1.1,
          0.32 + Math.random() * 0.22,
          col,
          0.22 + Math.random() * 0.14,
          0.78,
          true,
          1.4
        );
      }
    }

    for (const p of this.particles) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.sprite.visible = false;
        continue;
      }
      const t = 1 - p.life / p.maxLife;
      p.sprite.position.x += p.vx * dt;
      p.sprite.position.y += p.vy * dt;
      p.sprite.position.z += p.vz * dt;
      const sc = p.sprite.scale.x + p.grow * dt;
      p.sprite.scale.set(sc, sc, 1);
      p.sprite.material.opacity = (1 - t) * p.baseOpacity;
    }

    for (const sk of this.skids) {
      if (sk.life <= 0) continue;
      sk.life -= dt;
      if (sk.life <= 0) {
        sk.mesh.visible = false;
        continue;
      }
      if (sk.life < 3.0) {
        sk.mesh.material.opacity = (sk.life / 3.0) * sk.baseOpacity;
      }
    }
  }
}
