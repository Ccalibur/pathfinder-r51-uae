import * as THREE from 'three';

/**
 * PlayStation 1 (PS1) Pixel-Art Procedural Textures
 * - ALL textures use THREE.NearestFilter (min & mag) with generateMipmaps = false
 * - Crisp low-resolution pixel dimensions (64x64, 128x128, 256x64, 512x128) inspired by
 *   Gran Turismo 2 / Ridge Racer Type 4 / NFS High Stakes
 * - Proper Right-to-Left (RTL) joined Arabic shaping using Cairo / Noto Sans Arabic webfont
 *   on UAE highway gantry signs, Salik toll banners, and Dubai plates
 */

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (ctx) ctx.imageSmoothingEnabled = false;
  return c;
}

function finalizeTexture(canvas, { repeatX = 1, repeatY = 1, srgb = true, clamp = false } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.wrapT = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.anisotropy = 1;
  tex.needsUpdate = true;
  return tex;
}

// 4x4 Bayer threshold helper for crisp baked pixel-art dithering on procedural textures
const BAYER_4 = [
  0, 8, 2, 10,
  12, 4, 14, 6,
  3, 11, 1, 9,
  15, 7, 13, 5
];
function bayerNorm(x, y) {
  return (BAYER_4[((y & 3) << 2) | (x & 3)] + 0.5) / 16.0;
}

/**
 * Crisp 128x128 PS1 pixel-art UAE highway asphalt with dithered dual tire-wear tracks,
 * coarse mineral aggregate pixels, tar cracks, and balanced matte roughness (never mirror-blue).
 */
export function createAsphaltTextures() {
  const size = 128;
  const albedo = makeCanvas(size, size);
  const actx = albedo.getContext('2d');

  const rough = makeCanvas(size, size);
  const rctx = rough.getContext('2d');

  const bump = makeCanvas(size, size);
  const bctx = bump.getContext('2d');

  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Base sun-baked UAE charcoal-gray asphalt with pixel aggregate & dithered tire wear tracks
  const tracks = [24, 44, 84, 104];
  const oilCenters = [34, 94];

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let lum = 56 + Math.floor((rand() - 0.5) * 20);
      let rVal = 216;
      let bVal = 112 + Math.floor(rand() * 48);

      // Subtle warm desert dust pixel specks
      const dustRoll = rand();
      const warmShift = dustRoll < 0.18 ? 7 : dustRoll < 0.34 ? 3 : 0;

      // Dual tire-track wear bands using PS1 Bayer pixel dithering
      for (let t = 0; t < tracks.length; t++) {
        const d = Math.abs(x - tracks[t]);
        if (d < 9) {
          const wear = (1.0 - d / 9.0) * 0.85;
          if (wear > bayerNorm(x, y)) {
            lum += 13;
            rVal -= 36;
          }
        }
      }

      // Subtle darker center-of-lane oil strip
      for (let o = 0; o < oilCenters.length; o++) {
        const d = Math.abs(x - oilCenters[o]);
        if (d < 6) {
          const oil = (1.0 - d / 6.0) * 0.65;
          if (oil > bayerNorm(x, y)) {
            lum -= 10;
          }
        }
      }

      // Quantize pixel color to crisp retro steps
      const cr = Math.max(24, Math.min(118, lum + warmShift));
      const cg = Math.max(24, Math.min(118, lum + Math.floor(warmShift * 0.65)));
      const cb = Math.max(26, Math.min(122, lum + 2));

      actx.fillStyle = `rgb(${cr},${cg},${cb})`;
      actx.fillRect(x, y, 1, 1);

      rctx.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
      rctx.fillRect(x, y, 1, 1);

      bctx.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
      bctx.fillRect(x, y, 1, 1);
    }
  }

  // Crisp 1px jagged tar-sealed asphalt cracks
  actx.fillStyle = '#1b1d22';
  rctx.fillStyle = 'rgb(132,132,132)';
  for (let i = 0; i < 4; i++) {
    let cx = Math.floor(rand() * size);
    let cy = Math.floor(rand() * size);
    const steps = 18 + Math.floor(rand() * 20);
    for (let s = 0; s < steps; s++) {
      actx.fillRect(cx & 127, cy & 127, 1, 1);
      rctx.fillRect(cx & 127, cy & 127, 1, 1);
      cy += 1;
      if (rand() < 0.45) cx += rand() < 0.5 ? -1 : 1;
    }
  }

  return {
    map: finalizeTexture(albedo, { repeatX: 2, repeatY: 16, srgb: true }),
    roughnessMap: finalizeTexture(rough, { repeatX: 2, repeatY: 16, srgb: false }),
    bumpMap: finalizeTexture(bump, { repeatX: 2, repeatY: 16, srgb: false })
  };
}

/**
 * Crisp 128x128 PS1 pixel-art UAE interlocking sandstone sidewalk pavers with 1px bevel shading.
 */
export function createSidewalkTexture() {
  const size = 128;
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#7e786e';
  ctx.fillRect(0, 0, size, size);

  const step = 16;
  for (let y = 0; y < size; y += step) {
    const rowShift = ((y / step) % 2) * (step / 2);
    for (let x = -step; x < size + step; x += step) {
      const px = x + rowShift;
      const hash = Math.abs((x * 13 + y * 29) % 18) - 9;
      const baseR = 172 + hash;
      const baseG = 165 + hash;
      const baseB = 152 + hash;

      // Main sandstone tile face
      ctx.fillStyle = `rgb(${baseR},${baseG},${baseB})`;
      ctx.fillRect(px + 1, y + 1, step - 2, step - 2);

      // Crisp 1px top/left sunlit pixel highlight
      ctx.fillStyle = `rgb(${Math.min(220, baseR + 18)},${Math.min(214, baseG + 16)},${Math.min(200, baseB + 14)})`;
      ctx.fillRect(px + 1, y + 1, step - 2, 1);
      ctx.fillRect(px + 1, y + 1, 1, step - 2);

      // Crisp 1px bottom/right recessed shadow
      ctx.fillStyle = `rgb(${baseR - 22},${baseG - 22},${baseB - 20})`;
      ctx.fillRect(px + 1, y + step - 2, step - 2, 1);
      ctx.fillRect(px + step - 2, y + 1, 1, step - 2);

      // Tiny retro speckle pixel in center
      ctx.fillStyle = 'rgba(72, 64, 54, 0.25)';
      ctx.fillRect(px + 5 + ((x + y) & 3), y + 6 + ((x * 3) & 3), 1, 1);
    }
  }

  return finalizeTexture(c, { repeatX: 14, repeatY: 14, srgb: true });
}

/**
 * Crisp 128x16 PS1 pixel-art UAE painted kerbs (yellow/black or red/white) with concrete seams & dithered grime.
 */
export function createCurbTexture(style = 'uae-yellow') {
  const c = makeCanvas(128, 16);
  const ctx = c.getContext('2d');
  const colA = style === 'uae-red' ? '#c9332b' : '#e6b629';
  const colB = style === 'uae-red' ? '#eee9de' : '#252930';

  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = i % 2 === 0 ? colA : colB;
    ctx.fillRect(i * 32, 0, 32, 16);
  }

  // Crisp top highlight strip
  ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.fillRect(0, 0, 128, 2);

  // Pixel concrete joints
  ctx.fillStyle = 'rgba(10, 12, 16, 0.52)';
  for (let i = 1; i < 4; i++) {
    ctx.fillRect(i * 32, 0, 1, 16);
  }

  // Bayer-dithered bottom road-edge grime
  ctx.fillStyle = 'rgba(12, 14, 18, 0.42)';
  for (let y = 10; y < 16; y++) {
    const t = (y - 9) / 6.0;
    for (let x = 0; x < 128; x++) {
      if (t > bayerNorm(x, y)) ctx.fillRect(x, y, 1, 1);
    }
  }

  return finalizeTexture(c, { repeatX: 14, repeatY: 1, srgb: true });
}

/**
 * Crisp 128x128 PS1 pixel-art Dubai Skyscraper & UAE Sandstone Building Facades (albedo + emissive).
 */
export function createBuildingFacadeTextures(style = 'glass-tower', variant = 0) {
  const w = 128;
  const h = 128;
  const albedo = makeCanvas(w, h);
  const actx = albedo.getContext('2d');
  const emissive = makeCanvas(w, h);
  const ectx = emissive.getContext('2d');

  let seed = 9001 + variant * 7919 + style.length * 131;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, w, h);

  if (style === 'glass-tower') {
    const palettes = [
      ['#1e3044', '#314c69', '#4f7ba6', '#7ba8d1'], // Dubai cobalt curtain glass
      ['#29323e', '#404d5e', '#65778c', '#93a8bd'], // Silver-steel glass tower
      ['#362e27', '#52453a', '#7c6b5a', '#a8957e']  // Bronze luxury hotel glass
    ];
    const [base, mullion, glassMid, glassHi] = palettes[variant % palettes.length];
    actx.fillStyle = base;
    actx.fillRect(0, 0, w, h);

    const cols = 8;
    const rows = 16;
    const cw = w / cols; // 16px
    const rh = h / rows; // 8px

    for (let r = 0; r < rows; r++) {
      // Crisp horizontal floor slab mullion
      actx.fillStyle = mullion;
      actx.fillRect(0, r * rh, w, 2);

      const floorLitBias = rand() < 0.36 ? 0.56 : 0.22;
      for (let c = 0; c < cols; c++) {
        const px = c * cw + 1;
        const py = r * rh + 2;
        const pw = cw - 2;
        const ph = rh - 3;

        // Stepped PS1 pre-baked diagonal sky reflection across glass pane
        actx.fillStyle = glassMid;
        actx.fillRect(px, py, pw, ph);
        actx.fillStyle = glassHi;
        actx.fillRect(px, py, pw, 2);
        if ((r + c) % 4 === 0) {
          actx.fillStyle = glassHi;
          actx.fillRect(px + 2, py + 2, pw - 4, 1);
        }
        actx.fillStyle = base;
        actx.fillRect(px, py + ph - 1, pw, 1);

        if (rand() < floorLitBias) {
          const warm = rand();
          const winCol =
            warm < 0.62
              ? '#ffd285'
              : warm < 0.86
              ? '#d4eeff'
              : '#ffb35c';
          ectx.fillStyle = winCol;
          ectx.fillRect(px + 1, py + 1, pw - 2, ph - 1);
        }
      }
    }
  } else if (style === 'warm-residential') {
    const walls = ['#8e8376', '#9e907e', '#767b86'];
    const trim = ['#544d46', '#61574b', '#494e58'];
    actx.fillStyle = walls[variant % walls.length];
    actx.fillRect(0, 0, w, h);

    const cols = 8;
    const rows = 8;
    const cw = w / cols; // 16px
    const rh = h / rows; // 16px

    for (let r = 0; r < rows; r++) {
      // Pixel balcony ledge & sunlit top trim
      actx.fillStyle = trim[variant % trim.length];
      actx.fillRect(0, r * rh + rh - 3, w, 3);
      actx.fillStyle = 'rgba(255, 245, 232, 0.28)';
      actx.fillRect(0, r * rh + rh - 4, w, 1);

      for (let c = 0; c < cols; c++) {
        const px = c * cw + 2;
        const py = r * rh + 2;
        const pw = cw - 4;
        const ph = rh - 7;

        actx.fillStyle = '#222d3d';
        actx.fillRect(px, py, pw, ph);
        // Pixel window frame crossbar
        actx.fillStyle = '#47566b';
        actx.fillRect(px + Math.floor(pw / 2), py, 1, ph);

        if (rand() < 0.38) {
          ectx.fillStyle = rand() < 0.78 ? '#ffd088' : '#d8ecff';
          ectx.fillRect(px + 1, py + 1, pw - 2, ph - 2);
        }
      }
    }
  } else {
    // Arabesque UAE sandstone mid-rise
    actx.fillStyle = variant % 2 === 0 ? '#ceb99a' : '#dbc9ad';
    actx.fillRect(0, 0, w, h);

    const cols = 4;
    const rows = 4;
    const cw = w / cols; // 32px
    const rh = h / rows; // 32px

    for (let r = 0; r < rows; r++) {
      actx.fillStyle = '#9c8669';
      actx.fillRect(0, r * rh, w, 2);
      actx.fillStyle = '#e7d8be';
      actx.fillRect(0, r * rh + 2, w, 1);

      for (let c = 0; c < cols; c++) {
        const px = c * cw + 7;
        const py = r * rh + 7;
        const pw = cw - 14; // 18px
        const ph = rh - 12; // 20px

        // Pixel-stepped Arabesque pointed arch recess
        actx.fillStyle = '#262b33';
        actx.fillRect(px + 4, py, pw - 8, 2);
        actx.fillRect(px + 2, py + 2, pw - 4, 2);
        actx.fillRect(px, py + 4, pw, ph - 4);

        // Ornamental pixel lattice sill
        actx.fillStyle = '#b49e7e';
        actx.fillRect(px - 1, py + ph, pw + 2, 2);

        if (rand() < 0.44) {
          ectx.fillStyle = '#ffc97a';
          ectx.fillRect(px + 4, py + 2, pw - 8, 2);
          ectx.fillRect(px + 2, py + 4, pw - 4, ph - 5);
        }
      }
    }
  }

  return {
    map: finalizeTexture(albedo, { repeatX: 1, repeatY: 1, srgb: true }),
    emissiveMap: finalizeTexture(emissive, { repeatX: 1, repeatY: 1, srgb: true })
  };
}

/**
 * Crisp 256x64 PS1 pixel-art Dubai white license plate ("DUBAI R 51074") with joined RTL Arabic "دبي".
 */
export function createDubaiPlateTexture(code = 'R', number = '51074') {
  const safeCode = String(code ?? 'R').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 2) || 'R';
  const safeNum = String(number ?? '51074').replace(/[^0-9A-Z]/gi, '').slice(0, 5) || '51074';
  const c = makeCanvas(256, 64);
  const ctx = c.getContext('2d');
  const tex = finalizeTexture(c, { srgb: true, clamp: true });

  const draw = () => {
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#f4f6f8';
    ctx.fillRect(0, 0, 256, 64);

    // Crisp 4px black border + 1px inner highlight
    ctx.strokeStyle = '#181c22';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, 252, 60);

    ctx.direction = 'ltr';
    ctx.fillStyle = '#141820';
    ctx.font = '900 17px "Space Grotesk", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('DUBAI', 12, 21);

    ctx.fillStyle = '#cc2929';
    ctx.fillRect(12, 32, 48, 2);

    // Properly shaped RTL Arabic "دبي"
    ctx.save();
    ctx.direction = 'rtl';
    ctx.fillStyle = '#1e242d';
    ctx.font = '700 16px "Cairo", "Noto Sans Arabic", Tahoma, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('دبي', 36, 47);
    ctx.restore();

    ctx.direction = 'ltr';
    ctx.fillStyle = '#101318';
    ctx.font = safeCode.length > 1 ? '900 28px "Space Grotesk", system-ui, sans-serif' : '900 34px "Space Grotesk", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(safeCode, 84, 35);

    ctx.fillStyle = '#c4cbd4';
    ctx.fillRect(104, 11, 2, 42);

    ctx.fillStyle = '#0d1015';
    ctx.font = '900 38px "Space Grotesk", system-ui, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(safeNum, 178, 35);

    tex.needsUpdate = true;
  };

  draw();
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(draw);
  }
  return tex;
}

/**
 * Crisp 512x128 PS1 pixel-art Bilingual UAE Highway Gantry Sign with joined RTL Arabic.
 * Re-draws automatically once Google Fonts ("Cairo") finishes loading so Arabic letters join seamlessly!
 */
export function createUAEHighwaySignTexture(opts) {
  const {
    bg = '#0b5d3b',
    route = 'E 11',
    arabicTop = 'وسط مدينة دبي  •  برج خليفة',
    englishTop = 'DOWNTOWN DUBAI  •  BURJ KHALIFA',
    englishSub = 'DUBAI MARINA   |   JEBEL ALI',
    speedLimit = '100'
  } = opts;

  const c = makeCanvas(512, 128);
  const ctx = c.getContext('2d');
  const tex = finalizeTexture(c, { srgb: true, clamp: true });

  const draw = () => {
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 512, 128);

    // Subtle PS1 dithered reflective sign sheen along top edge
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    for (let y = 6; y < 22; y++) {
      for (let x = 6; x < 506; x += 2) {
        if ((x + y) % 4 === 0) ctx.fillRect(x, y, 1, 1);
      }
    }

    ctx.strokeStyle = '#eef2f5';
    ctx.lineWidth = 5;
    ctx.strokeRect(6, 6, 500, 116);

    // Blue UAE Route Shield
    ctx.direction = 'ltr';
    ctx.fillStyle = '#0b4b8c';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.fillRect(19, 21, 66, 48);
    ctx.strokeRect(19, 21, 66, 48);

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 22px "Space Grotesk", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(route, 52, 46);

    // Properly joined RTL Arabic text line (Cairo Arabic webfont + explicit RTL direction!)
    ctx.save();
    ctx.direction = 'rtl';
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 22px "Cairo", "Noto Sans Arabic", Tahoma, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(arabicTop, 270, 36);
    ctx.restore();

    // English main destination
    ctx.direction = 'ltr';
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 16px "Space Grotesk", system-ui, sans-serif';
    ctx.fillText(englishTop, 270, 68);

    ctx.fillStyle = '#dbe7e1';
    ctx.font = '700 12px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(englishSub, 270, 92);

    // Downward crisp lane arrows
    ctx.fillStyle = '#ffffff';
    for (const ax of [150, 270, 380]) {
      ctx.beginPath();
      ctx.moveTo(ax, 114);
      ctx.lineTo(ax - 8, 103);
      ctx.lineTo(ax + 8, 103);
      ctx.closePath();
      ctx.fill();
    }

    // UAE red-ring speed limit roundel
    ctx.beginPath();
    ctx.arc(460, 64, 31, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 7;
    ctx.strokeStyle = '#d32323';
    ctx.stroke();

    ctx.fillStyle = '#111111';
    ctx.font = '900 24px "Space Grotesk", system-ui, sans-serif';
    ctx.fillText(speedLimit, 460, 66);

    tex.needsUpdate = true;
  };

  draw();
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(draw);
  }
  return tex;
}

/**
 * Crisp 512x96 PS1 pixel-art Dubai SALIK Toll Gate banner with joined RTL Arabic "سالك".
 */
export function createSalikBannerTexture() {
  const c = makeCanvas(512, 96);
  const ctx = c.getContext('2d');
  const tex = finalizeTexture(c, { srgb: true, clamp: true });

  const draw = () => {
    ctx.imageSmoothingEnabled = false;
    // Pixel-stepped retro Salik orange gradient
    const bands = ['#d64d1a', '#e4621d', '#f47920', '#ff8b2b', '#f47920', '#e4621d', '#d64d1a'];
    const bw = Math.ceil(512 / bands.length);
    for (let i = 0; i < bands.length; i++) {
      ctx.fillStyle = bands[i];
      ctx.fillRect(i * bw, 0, bw, 96);
    }

    // Crisp stepped pixel ribbon waves
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    for (let i = 0; i < 3; i++) {
      const baseY = 22 + i * 24;
      for (let x = 0; x < 512; x += 4) {
        const wy = Math.round(baseY + Math.sin((x / 512) * Math.PI * 2) * 8);
        ctx.fillRect(x, wy, 4, 2);
      }
    }

    ctx.fillStyle = '#ffffff';
    ctx.textBaseline = 'middle';

    // Connected RTL Arabic "سالك" on right side
    ctx.save();
    ctx.direction = 'rtl';
    ctx.font = '800 38px "Cairo", "Noto Sans Arabic", Tahoma, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('سالك', 322, 43);
    ctx.restore();

    // English "SALIK" on left side
    ctx.direction = 'ltr';
    ctx.font = '900 36px "Space Grotesk", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('SALIK', 188, 44);

    ctx.font = '700 12px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
    ctx.fillText('AL SAFA TOLL GATE  •  DUBAI RTA', 256, 76);

    tex.needsUpdate = true;
  };

  draw();
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(draw);
  }
  return tex;
}

/**
 * Crisp 64x64 PS1 retro light corona / starburst flare sprite texture.
 */
export function createGlowSpriteTexture() {
  const size = 64;
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const cx = size * 0.5;
  const cy = size * 0.5;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x + 0.5 - cx) / (size * 0.5);
      const dy = (y + 0.5 - cy) / (size * 0.5);
      const r = Math.hypot(dx, dy);
      if (r >= 1.0) continue;

      // Subtle arcade cross-flare + stepped radial glow
      const cross = Math.exp(-Math.abs(dx) * 14.0) * Math.exp(-r * 2.2) +
                    Math.exp(-Math.abs(dy) * 14.0) * Math.exp(-r * 2.2);
      let a = Math.pow(1.0 - r, 2.2) * 0.95 + cross * 0.35;
      // Quantize alpha slightly for authentic PS1 sprite glow bands
      a = Math.min(1.0, Math.floor(a * 10.0) / 10.0);
      if (a > 0.04) {
        ctx.fillStyle = `rgba(255,255,255,${a.toFixed(2)})`;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }

  return finalizeTexture(c, { srgb: true, clamp: true });
}

/**
 * Crisp 32x32 PS1 dithered tire smoke / burnout puff sprite texture.
 */
export function createParticleTexture() {
  const size = 32;
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const half = size * 0.5;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const r = Math.hypot((x + 0.5 - half) / half, (y + 0.5 - half) / half);
      if (r >= 0.96) continue;
      const density = Math.pow(1.0 - r, 1.55) * 0.82;
      if (density > bayerNorm(x, y) * 0.65) {
        const a = Math.min(0.85, Math.floor(density * 6.0) / 6.0);
        if (a > 0.05) {
          ctx.fillStyle = `rgba(255,255,255,${a.toFixed(2)})`;
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }
  }

  return finalizeTexture(c, { srgb: true, clamp: true });
}
