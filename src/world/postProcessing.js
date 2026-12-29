import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

/**
 * PlayStation 1 (PS1) Retro Post-Processing Pipeline (GT2 / Ridge Racer Type 4 / NFS High Stakes)
 * - Renders 3D scene to a crisp low-resolution WebGLRenderTarget (NearestFilter, no mipmaps, no MSAA)
 *   - Low:    320px internal height (chunky classic 240p/320p PS1)
 *   - Medium: 360px internal height (sharp PS1 / GT2 default)
 *   - High:   480px internal height (crisp high-res PS1 / Dreamcast mode)
 * - Subtle UnrealBloomPass at low-res so headlights, brake lamps, indicators & night streetlamps pop
 * - OutputPass preserves ACES Filmic tone mapping + exposure + exact sRGB transfer
 * - Final PS1DisplayPass:
 *   - Exact nearest-neighbor low-res pixel snapping
 *   - Pixel-locked radial speed streaks / motion blur above 85 km/h
 *   - Authentic PS1 4x4 Bayer ordered dithering + 15-bit RGB555 color quantization (32 levels/channel)
 *   - Subtle Trinitron CRT scanline raster texture + gentle atmospheric vignette
 */

const PS1_PRESET_HEIGHTS = {
  low: 320,
  medium: 360,
  high: 480
};

const PS1DisplayShader = {
  uniforms: {
    tDiffuse: { value: null },
    uLowRes: { value: new THREE.Vector2(640, 360) },
    uBlurStrength: { value: 0.0 },
    uChromatic: { value: 0.0 },
    uVignette: { value: 0.12 },
    uColorSteps: { value: 31.0 },
    uDitherStrength: { value: 0.88 },
    uScanlineStrength: { value: 0.032 },
    uContrastBoost: { value: 1.04 }
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uLowRes;
    uniform float uBlurStrength;
    uniform float uChromatic;
    uniform float uVignette;
    uniform float uColorSteps;
    uniform float uDitherStrength;
    uniform float uScanlineStrength;
    uniform float uContrastBoost;
    varying vec2 vUv;

    // Authentic PlayStation 1 GPU 4x4 ordered Bayer dithering matrix normalized to [-0.5, +0.5)
    float bayer4x4(vec2 p) {
      int x = int(mod(p.x, 4.0));
      int y = int(mod(p.y, 4.0));
      int idx = y * 4 + x;
      float v = 0.0;
      if (idx == 0) v = 0.0;
      else if (idx == 1) v = 8.0;
      else if (idx == 2) v = 2.0;
      else if (idx == 3) v = 10.0;
      else if (idx == 4) v = 12.0;
      else if (idx == 5) v = 4.0;
      else if (idx == 6) v = 14.0;
      else if (idx == 7) v = 6.0;
      else if (idx == 8) v = 3.0;
      else if (idx == 9) v = 11.0;
      else if (idx == 10) v = 1.0;
      else if (idx == 11) v = 9.0;
      else if (idx == 12) v = 15.0;
      else if (idx == 13) v = 7.0;
      else if (idx == 14) v = 13.0;
      else v = 5.0;
      return (v + 0.5) / 16.0 - 0.5;
    }

    vec2 snapToLowRes(vec2 uv) {
      return (floor(uv * uLowRes) + 0.5) / uLowRes;
    }

    void main() {
      // Lock sampling to exact low-res PS1 pixel centers for razor-sharp nearest-neighbor upscaling
      vec2 pixelCoord = floor(vUv * uLowRes);
      vec2 snappedUv = (pixelCoord + 0.5) / uLowRes;

      vec2 center = vec2(0.5, 0.52);
      vec2 dir = snappedUv - center;
      float dist = length(dir);
      float edgeMask = smoothstep(0.18, 0.74, dist);

      vec4 col = texture2D(tDiffuse, snappedUv);

      // High-speed radial speed-streaks / motion blur locked to PS1 pixel grid (> 85 km/h or N2O boost)
      if (uBlurStrength > 0.0005) {
        vec2 stepVec = dir * uBlurStrength * edgeMask;
        vec4 acc = col * 0.42;
        acc += texture2D(tDiffuse, snapToLowRes(snappedUv - stepVec * 0.40)) * 0.25;
        acc += texture2D(tDiffuse, snapToLowRes(snappedUv - stepVec * 0.85)) * 0.20;
        acc += texture2D(tDiffuse, snapToLowRes(snappedUv - stepVec * 1.35)) * 0.13;
        col = acc;
      }

      // Subtle pixel-snapped radial RGB split pulse during high speed / Nitrous N2O boost
      if (uChromatic > 0.0004) {
        vec2 cOff = dir * uChromatic * edgeMask;
        col.r = texture2D(tDiffuse, snapToLowRes(snappedUv + cOff)).r * 0.45 + col.r * 0.55;
        col.b = texture2D(tDiffuse, snapToLowRes(snappedUv - cOff)).b * 0.45 + col.b * 0.55;
      }

      // Subtle late-90s arcade color punch & gentle edge vignette
      col.rgb = clamp((col.rgb - 0.5) * uContrastBoost + 0.5, 0.0, 1.0);
      float vig = 1.0 - smoothstep(0.56, 1.18, dist) * uVignette;
      col.rgb *= vig;

      // Authentic PS1 4x4 Bayer ordered dithering + 15-bit RGB555 color quantization (32 levels/channel)
      float dither = bayer4x4(pixelCoord) * (uDitherStrength / uColorSteps);
      vec3 quant = floor(clamp(col.rgb + dither, 0.0, 1.0) * uColorSteps + 0.5) / uColorSteps;

      // Subtle Trinitron CRT scanline raster texture (crisp, never darkens or muddies readability)
      float scanWave = 0.5 + 0.5 * cos(vUv.y * uLowRes.y * 6.2831853);
      float scanMask = 1.0 - uScanlineStrength * (1.0 - scanWave);
      quant *= scanMask;

      gl_FragColor = vec4(quant, 1.0);
    }
  `
};

export class PostProcessingPipeline {
  constructor(renderer, scene, camera) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.quality = 'medium'; // 'low' | 'medium' | 'high'
    this.enabled = true;

    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    const initH = PS1_PRESET_HEIGHTS.medium;
    const initW = Math.max(160, Math.round(initH * (w / h)));

    this.lowResW = initW;
    this.lowResH = initH;

    // Crisp low-resolution PS1 WebGLRenderTarget: NearestFilter, NO mipmaps, NO MSAA!
    const rt = new THREE.WebGLRenderTarget(initW, initH, {
      type: THREE.HalfFloatType,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      generateMipmaps: false,
      samples: 0
    });

    this.composer = new EffectComposer(renderer, rt);
    this.composer.setPixelRatio(1);

    this.renderPass = new RenderPass(scene, camera);
    this.composer.addPass(this.renderPass);

    // Subtle low-res arcade bloom for headlights, brake lamps, indicators & night streetlamps
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(initW, initH), 0.24, 0.36, 0.98);
    this.composer.addPass(this.bloomPass);

    // ACES Filmic tone mapping + exposure + exact sRGB transfer into the low-res buffer
    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);

    // Final fullscreen PS1 nearest-upscale + 4x4 Bayer dithering + RGB555 + speed streaks + subtle scanlines
    this.ps1Pass = new ShaderPass(PS1DisplayShader);
    this.composer.addPass(this.ps1Pass);

    this.setQuality('medium');
    this.setLightingMode('day');
  }

  _getPresetHeight(quality) {
    return PS1_PRESET_HEIGHTS[quality] || PS1_PRESET_HEIGHTS.medium;
  }

  setQuality(quality) {
    this.quality = quality;
    const dpr = window.devicePixelRatio || 1;
    this.enabled = true;
    this.bloomPass.enabled = true;
    this.ps1Pass.enabled = true;

    if (quality === 'low') {
      // Classic chunky 320p PS1
      this.renderer.setPixelRatio(1.0);
      this.ps1Pass.uniforms.uColorSteps.value = 31.0; // 15-bit RGB555
      this.ps1Pass.uniforms.uDitherStrength.value = 0.96;
      this.ps1Pass.uniforms.uScanlineStrength.value = 0.045;
    } else if (quality === 'high') {
      // Crisp high-res 480p PS1 / Dreamcast mode
      this.renderer.setPixelRatio(Math.min(dpr, 2.0));
      this.ps1Pass.uniforms.uColorSteps.value = 31.0; // Authentic 15-bit RGB555
      this.ps1Pass.uniforms.uDitherStrength.value = 0.72;
      this.ps1Pass.uniforms.uScanlineStrength.value = 0.022;
    } else {
      // Sharp 360p PS1 / GT2 default
      this.renderer.setPixelRatio(Math.min(dpr, 1.5));
      this.ps1Pass.uniforms.uColorSteps.value = 31.0; // Authentic 15-bit RGB555
      this.ps1Pass.uniforms.uDitherStrength.value = 0.88;
      this.ps1Pass.uniforms.uScanlineStrength.value = 0.032;
    }

    this.resize(window.innerWidth, window.innerHeight);
  }

  setLightingMode(mode) {
    if (mode === 'night') {
      this.bloomPass.strength = 0.44;
      this.bloomPass.threshold = 0.84;
      this.bloomPass.radius = 0.46;
      this.ps1Pass.uniforms.uVignette.value = 0.18;
      this.ps1Pass.uniforms.uContrastBoost.value = 1.05;
    } else if (mode === 'sunset') {
      this.bloomPass.strength = 0.28;
      this.bloomPass.threshold = 0.94;
      this.bloomPass.radius = 0.40;
      this.ps1Pass.uniforms.uVignette.value = 0.13;
      this.ps1Pass.uniforms.uContrastBoost.value = 1.05;
    } else {
      // Crisp bright UAE day: subtle bloom strictly on active lamps & bright highlights
      this.bloomPass.strength = 0.16;
      this.bloomPass.threshold = 1.06;
      this.bloomPass.radius = 0.30;
      this.ps1Pass.uniforms.uVignette.value = 0.07;
      this.ps1Pass.uniforms.uContrastBoost.value = 1.03;
    }
  }

  resize(width, height) {
    const safeW = Math.max(1, Math.floor(width));
    const safeH = Math.max(1, Math.floor(height));
    const targetH = this._getPresetHeight(this.quality);
    const aspect = safeW / safeH;
    const lowH = targetH;
    const lowW = Math.max(160, Math.round(targetH * aspect));

    this.lowResW = lowW;
    this.lowResH = lowH;

    // Keep full viewport canvas crisp while rendering 3D world into exact low-res PS1 target
    this.renderer.setSize(safeW, safeH);
    this.composer.setPixelRatio(1);
    this.composer.setSize(lowW, lowH);
    this.bloomPass.resolution.set(lowW, lowH);

    // Ensure nearest-neighbor filtering persists across resizes
    this.composer.renderTarget1.texture.minFilter = THREE.NearestFilter;
    this.composer.renderTarget1.texture.magFilter = THREE.NearestFilter;
    this.composer.renderTarget1.texture.generateMipmaps = false;
    this.composer.renderTarget2.texture.minFilter = THREE.NearestFilter;
    this.composer.renderTarget2.texture.magFilter = THREE.NearestFilter;
    this.composer.renderTarget2.texture.generateMipmaps = false;

    this.ps1Pass.uniforms.uLowRes.value.set(lowW, lowH);
  }

  render(speedKmh = 0, nitroActive = false) {
    // Smooth pixel-snapped radial speed streaks above 85 km/h + crisp N2O boost kick
    const speedFactor = Math.max(0, Math.min(1, (speedKmh - 85) / 135));
    const nitroBoost = nitroActive ? 1.0 : 0.0;
    const targetBlur = speedFactor * speedFactor * 0.016 + nitroBoost * 0.014;
    const targetChroma = speedFactor * speedFactor * 0.0035 + nitroBoost * 0.0075;
    this.ps1Pass.uniforms.uBlurStrength.value += (targetBlur - this.ps1Pass.uniforms.uBlurStrength.value) * 0.2;
    this.ps1Pass.uniforms.uChromatic.value += (targetChroma - this.ps1Pass.uniforms.uChromatic.value) * 0.2;

    if (this.enabled) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }
}
