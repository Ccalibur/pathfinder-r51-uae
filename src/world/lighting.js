import * as THREE from 'three';

/**
 * PS1-Era Balanced UAE Atmospheric Lighting System (GT2 / Ridge Racer Type 4 / NFS High Stakes)
 * - Vivid banded + Bayer-dithered PS1 sky gradients & chunky pixel-art clouds/stars
 * - Day (Default): Bright Arabian cobalt sky & golden sunlight so the red Pathfinder R51 pops
 * - Sunset: Iconic Ridge Racer Type 4 violet-amber Dubai dusk with crisp cool rim fill
 * - Night: Deep sapphire PS1 night sky + dynamic 4-lamp PointLight rig snapping to nearest streetlamps
 *   so real warm light pools wash over the SUV & asphalt!
 */

const SKY_VERT = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SKY_FRAG = /* glsl */ `
  uniform vec3 uZenith;
  uniform vec3 uMidSky;
  uniform vec3 uHorizon;
  uniform vec3 uGround;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform float uSunIntensity;
  uniform float uCloudOpacity;
  uniform float uStarIntensity;
  uniform float uTime;

  varying vec3 vWorldDir;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p *= 2.04;
      a *= 0.5;
    }
    return v;
  }

  // 4x4 Bayer ordered dither in spherical sky space for iconic PS1 sky gradient bands
  float bayer4(vec2 p) {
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

  void main() {
    vec3 dir = normalize(vWorldDir);
    float h = dir.y;

    // Spherical pixel coordinate for sky dithering so bands stay stable as camera turns
    float az = atan(dir.z, dir.x);
    vec2 skyPix = floor(vec2(az * 140.0, h * 180.0));
    float dither = bayer4(skyPix);

    // Classic PS1 stepped-band sky gradient with subtle ordered dithering
    float hDithered = h + dither * 0.022;
    vec3 col;
    if (h >= 0.0) {
      float t1 = floor(smoothstep(0.0, 0.25, hDithered) * 14.0 + 0.5) / 14.0;
      float t2 = floor(smoothstep(0.18, 0.78, hDithered) * 14.0 + 0.5) / 14.0;
      col = mix(uHorizon, uMidSky, t1);
      col = mix(col, uZenith, t2);
    } else {
      col = mix(uHorizon, uGround, smoothstep(0.0, -0.35, h));
    }

    // Crisp retro sun glow & disc
    float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
    float mieWide = pow(sunDot, 5.5) * 0.34 * uSunIntensity;
    float mieTight = pow(sunDot, 42.0) * 0.85 * uSunIntensity;
    float sunDisc = step(0.9987, sunDot) * 2.2 * uSunIntensity;
    col += uSunColor * (mieWide + mieTight + sunDisc);

    // Retro pixel-stepped PS1 skybox clouds
    if (h > 0.02 && uCloudOpacity > 0.01) {
      vec2 uv = dir.xz / (h + 0.14) * 0.55 + vec2(uTime * 0.004, -uTime * 0.002);
      vec2 pixUv = floor(uv * 34.0) / 34.0;
      float c = fbm(pixUv * 2.1);
      float mask = smoothstep(0.47, 0.76, c + dither * 0.08)
                 * smoothstep(0.02, 0.16, h)
                 * smoothstep(0.92, 0.36, h);
      mask = floor(mask * 4.0 + 0.5) / 4.0;
      vec3 cloudBase = mix(uMidSky * 0.88, uHorizon * 1.12, 0.48);
      vec3 cloudLit = mix(cloudBase, uSunColor * 1.16, pow(sunDot, 2.4) * 0.78);
      col = mix(col, cloudLit, mask * uCloudOpacity);
    }

    // Crisp pixel stars at night
    if (h > 0.08 && uStarIntensity > 0.01) {
      vec2 sp = floor((dir.xz / (h + 0.2)) * 165.0);
      float s = hash(sp);
      if (s > 0.992) {
        float twinkle = 0.65 + 0.35 * sin(uTime * 2.5 + s * 90.0);
        col += vec3(0.92, 0.96, 1.0) * uStarIntensity * twinkle * smoothstep(0.08, 0.32, h);
      }
    }

    gl_FragColor = vec4(col, 1.0);
  }
`;

export const LIGHTING_PRESETS = {
  day: {
    label: 'Dubai Day',
    zenith: new THREE.Color('#1f68c9'),
    midSky: new THREE.Color('#6db2ec'),
    horizon: new THREE.Color('#eae1d0'),
    ground: new THREE.Color('#b4a288'),
    sunDir: new THREE.Vector3(-0.46, 0.74, -0.48).normalize(),
    sunColor: new THREE.Color('#fff9ed'),
    sunIntensity: 1.15,
    dirLightColor: new THREE.Color('#fff7e8'),
    dirLightIntensity: 3.15,
    hemiSky: new THREE.Color('#c2e2ff'),
    hemiGround: new THREE.Color('#a0917c'),
    hemiIntensity: 1.48,
    rimColor: new THREE.Color('#b8d8ff'),
    rimIntensity: 0.68,
    fogColor: new THREE.Color('#e2dacb'),
    fogDensity: 0.00070,
    cloudOpacity: 0.32,
    starIntensity: 0.0,
    exposure: 1.06,
    emissiveBoost: 0.0, // Windows & signs stay crisp and natural in bright UAE daylight
    streetLightIntensity: 0.0,
    pointLampIntensity: 0.0,
    autoHeadlights: false
  },
  sunset: {
    label: 'Dubai Sunset',
    // Iconic Ridge Racer Type 4 / GT2 golden-violet sunset (vivid, never muddy orange!)
    zenith: new THREE.Color('#232c68'),
    midSky: new THREE.Color('#865c8e'),
    horizon: new THREE.Color('#f4a562'),
    ground: new THREE.Color('#423846'),
    sunDir: new THREE.Vector3(-0.66, 0.24, -0.71).normalize(),
    sunColor: new THREE.Color('#ffd096'),
    sunIntensity: 1.0,
    dirLightColor: new THREE.Color('#ffd3a0'),
    dirLightIntensity: 2.9,
    hemiSky: new THREE.Color('#a8b8eb'),
    hemiGround: new THREE.Color('#6e5c53'),
    hemiIntensity: 1.42,
    rimColor: new THREE.Color('#92b8ff'),
    rimIntensity: 0.88,
    fogColor: new THREE.Color('#947b8e'),
    fogDensity: 0.00095,
    cloudOpacity: 0.58,
    starIntensity: 0.0,
    exposure: 1.12,
    emissiveBoost: 0.92,
    streetLightIntensity: 0.82,
    pointLampIntensity: 20.0,
    autoHeadlights: true
  },
  night: {
    label: 'Dubai Night',
    // Deep sapphire PS1 night sky + strong warm sodium-vapor streetlamp pools
    zenith: new THREE.Color('#060e24'),
    midSky: new THREE.Color('#142752'),
    horizon: new THREE.Color('#2e4574'),
    ground: new THREE.Color('#101624'),
    sunDir: new THREE.Vector3(-0.42, 0.48, -0.76).normalize(),
    sunColor: new THREE.Color('#a8c8ff'),
    sunIntensity: 0.28,
    dirLightColor: new THREE.Color('#92b8f4'),
    dirLightIntensity: 0.88,
    hemiSky: new THREE.Color('#3e5b96'),
    hemiGround: new THREE.Color('#2c2624'),
    hemiIntensity: 0.96,
    rimColor: new THREE.Color('#7ea8ee'),
    rimIntensity: 0.58,
    fogColor: new THREE.Color('#16233e'),
    fogDensity: 0.00112,
    cloudOpacity: 0.20,
    starIntensity: 0.95,
    exposure: 1.16,
    emissiveBoost: 1.60,
    streetLightIntensity: 1.50,
    pointLampIntensity: 52.0,
    autoHeadlights: true
  }
};

export class LightingSystem {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;
    this.currentPreset = 'day';
    this.baseExposure = 1.06;
    this.exposureOffset = 0;

    // Sky dome
    this.skyUniforms = {
      uZenith: { value: new THREE.Color() },
      uMidSky: { value: new THREE.Color() },
      uHorizon: { value: new THREE.Color() },
      uGround: { value: new THREE.Color() },
      uSunDir: { value: new THREE.Vector3() },
      uSunColor: { value: new THREE.Color() },
      uSunIntensity: { value: 1.0 },
      uCloudOpacity: { value: 0.3 },
      uStarIntensity: { value: 0.0 },
      uTime: { value: 0.0 }
    };

    const skyGeo = new THREE.SphereGeometry(2800, 24, 16);
    const skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      uniforms: this.skyUniforms,
      side: THREE.BackSide,
      depthWrite: false
    });
    this.skyMesh = new THREE.Mesh(skyGeo, skyMat);
    this.skyMesh.frustumCulled = false;
    this.skyMesh.renderOrder = -10;
    scene.add(this.skyMesh);

    // Primary Sun / Moon directional light with shadows tightly tracking the player (city & mountain elevation!)
    this.sunLight = new THREE.DirectionalLight(0xfff7e8, 3.15);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1536, 1536);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 360;
    const s = 68;
    this.sunLight.shadow.camera.left = -s;
    this.sunLight.shadow.camera.right = s;
    this.sunLight.shadow.camera.top = s;
    this.sunLight.shadow.camera.bottom = -s;
    this.sunLight.shadow.bias = -0.00045;
    this.sunLight.shadow.normalBias = 0.035;
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);
    this._sunOffset = new THREE.Vector3();

    // Balanced sky/ground hemisphere fill
    this.hemiLight = new THREE.HemisphereLight(0xc2e2ff, 0xa0917c, 1.48);
    scene.add(this.hemiLight);

    // Subtle opposite cool rim light so vehicle curves & red paint stay sharp and distinct
    this.rimLight = new THREE.DirectionalLight(0xb8d8ff, 0.68);
    this.rimLight.position.set(60, 42, 75);
    scene.add(this.rimLight);

    // Dynamic 4-Light Streetlamp Pool Rig (follows the 4 nearest streetlamps at Night/Sunset!)
    this.streetPointLights = [];
    for (let i = 0; i < 4; i++) {
      const pl = new THREE.PointLight(0xffcf88, 0, 38, 1.6);
      pl.position.set(0, 8.8, 0);
      scene.add(pl);
      this.streetPointLights.push(pl);
    }

    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.pmrem.compileEquirectangularShader();
    this.envRT = null;

    this.applyPreset('day');
  }

  applyPreset(name) {
    const p = LIGHTING_PRESETS[name] || LIGHTING_PRESETS.day;
    this.currentPreset = name;

    this.skyUniforms.uZenith.value.copy(p.zenith);
    this.skyUniforms.uMidSky.value.copy(p.midSky);
    this.skyUniforms.uHorizon.value.copy(p.horizon);
    this.skyUniforms.uGround.value.copy(p.ground);
    this.skyUniforms.uSunDir.value.copy(p.sunDir);
    this.skyUniforms.uSunColor.value.copy(p.sunColor);
    this.skyUniforms.uSunIntensity.value = p.sunIntensity;
    this.skyUniforms.uCloudOpacity.value = p.cloudOpacity;
    this.skyUniforms.uStarIntensity.value = p.starIntensity;

    this.sunLight.color.copy(p.dirLightColor);
    this.sunLight.intensity = p.dirLightIntensity;
    this.hemiLight.color.copy(p.hemiSky);
    this.hemiLight.groundColor.copy(p.hemiGround);
    this.hemiLight.intensity = p.hemiIntensity;
    this.rimLight.color.copy(p.rimColor);
    this.rimLight.intensity = p.rimIntensity;

    for (const pl of this.streetPointLights) {
      pl.intensity = p.pointLampIntensity;
    }

    this.scene.fog = new THREE.FogExp2(p.fogColor, p.fogDensity);
    this.baseExposure = p.exposure;
    this.updateExposure();

    this._rebuildEnvironmentMap();
    return p;
  }

  _rebuildEnvironmentMap() {
    const p = LIGHTING_PRESETS[this.currentPreset] || LIGHTING_PRESETS.day;
    const isNight = this.currentPreset === 'night';
    const isSunset = this.currentPreset === 'sunset';

    const envScene = new THREE.Scene();
    const envSky = new THREE.Mesh(
      new THREE.SphereGeometry(50, 20, 14),
      this.skyMesh.material
    );
    envScene.add(envSky);

    // Crisp sun specular lobe + overhead sky reflection strips so car paint & chrome gleam in PS1 style
    const sunLobeColor = p.sunColor.clone().multiplyScalar(isNight ? 1.6 : isSunset ? 3.8 : 4.2);
    const sunLobe = new THREE.Mesh(
      new THREE.CircleGeometry(isSunset ? 9.0 : 6.8, 16),
      new THREE.MeshBasicMaterial({ color: sunLobeColor, side: THREE.DoubleSide })
    );
    sunLobe.position.copy(p.sunDir).multiplyScalar(38);
    sunLobe.lookAt(0, 0, 0);
    envScene.add(sunLobe);

    const skyStripCol = isNight
      ? new THREE.Color(0x4b74c4).multiplyScalar(1.3)
      : isSunset
      ? new THREE.Color(0xffc99e).multiplyScalar(1.75)
      : new THREE.Color(0xebf5ff).multiplyScalar(1.9);
    for (let i = 0; i < 4; i++) {
      const ang = (i * Math.PI) / 2 + 0.35;
      const strip = new THREE.Mesh(
        new THREE.PlaneGeometry(24, 3.2),
        new THREE.MeshBasicMaterial({ color: skyStripCol, side: THREE.DoubleSide })
      );
      strip.position.set(Math.cos(ang) * 28, 17, Math.sin(ang) * 28);
      strip.lookAt(0, 2, 0);
      envScene.add(strip);
    }

    if (this.envRT) this.envRT.dispose();
    this.envRT = this.pmrem.fromScene(envScene, 0.024);
    this.scene.environment = this.envRT.texture;
  }

  setExposureOffset(ev) {
    this.exposureOffset = ev;
    this.updateExposure();
  }

  updateExposure() {
    this.renderer.toneMappingExposure = this.baseExposure * Math.pow(2, this.exposureOffset);
  }

  setGraphicsQuality(quality) {
    this.sunLight.castShadow = true;
    if (quality === 'low') {
      this.sunLight.shadow.mapSize.set(1024, 1024);
    } else if (quality === 'high') {
      this.sunLight.shadow.mapSize.set(2048, 2048);
    } else {
      this.sunLight.shadow.mapSize.set(1536, 1536);
    }
    if (this.sunLight.shadow.map) {
      this.sunLight.shadow.map.dispose();
      this.sunLight.shadow.map = null;
    }
  }

  update(dt, focusPosition, lampPositions = null) {
    this.skyUniforms.uTime.value += dt;
    this.skyMesh.position.copy(focusPosition);

    const p = LIGHTING_PRESETS[this.currentPreset];
    this._sunOffset.copy(p.sunDir).multiplyScalar(130);
    const snap = 1.5;
    const sx = Math.round(focusPosition.x / snap) * snap;
    const sy = Math.round((focusPosition.y || 0) / snap) * snap;
    const sz = Math.round(focusPosition.z / snap) * snap;
    this.sunLight.target.position.set(sx, sy, sz);
    this.sunLight.position.set(sx + this._sunOffset.x, sy + this._sunOffset.y, sz + this._sunOffset.z);
    this.sunLight.target.updateMatrixWorld();

    // Snap the 4 real PointLights to the nearest streetlamps (city OR elevated mountain!) at Night/Sunset
    if (lampPositions && p.pointLampIntensity > 0.5) {
      const nearest = [];
      for (let i = 0; i < lampPositions.length; i++) {
        const lp = lampPositions[i];
        const dSq = (lp.x - focusPosition.x) ** 2 + (lp.z - focusPosition.z) ** 2;
        if (dSq < 6400) {
          nearest.push({ lp, dSq });
        }
      }
      nearest.sort((a, b) => a.dSq - b.dSq);
      for (let i = 0; i < this.streetPointLights.length; i++) {
        const pl = this.streetPointLights[i];
        if (i < nearest.length) {
          pl.position.set(nearest[i].lp.x, nearest[i].lp.y ?? 8.8, nearest[i].lp.z);
          pl.intensity = p.pointLampIntensity;
        } else {
          pl.intensity = 0;
        }
      }
    } else {
      for (let i = 0; i < this.streetPointLights.length; i++) {
        this.streetPointLights[i].intensity = 0;
      }
    }
  }
}
