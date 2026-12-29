import * as THREE from 'three';
import {
  NS_ROADS,
  EW_ROADS,
  INTERSECTIONS,
  getRoadHalfWidth,
  getSignalState
} from './cityData.js';
import {
  createAsphaltTextures,
  createSidewalkTexture,
  createCurbTexture,
  createBuildingFacadeTextures,
  createUAEHighwaySignTexture,
  createSalikBannerTexture,
  createGlowSpriteTexture
} from './textures.js';
import { buildMountainRegion } from './mountainRegion.js';

/**
 * Enhanced UAE / Dubai Open-City Scenery (Phase 1 Models + Phase 2/3 Lighting Hooks)
 * - Sheikh Zayed Road (E11) with sculpted concrete Jersey median barriers, overhead bilingual signs,
 *   detailed multi-lane Salik Toll Gate, and silver UAE speed radar cameras
 * - Elevated Dubai Metro Red Line viaduct with Y-piers, futuristic shell Metro Station,
 *   and an animated multi-car silver/blue Dubai Metro train!
 * - Varied glass Dubai skyscrapers (cylindrical, octagonal, stepped setback, angled crown)
 * - Landmarks: Burj Khalifa, Emirates Towers, Museum of the Future, Dubai Frame
 * - Proper multi-frond arched UAE Date Palms with strict zero-clipping clearance
 * - Streetlamp ground light pools + dynamic Night lighting intensity hooks
 */

/**
 * PlayStation 1 (PS1) GTE clip-space vertex snapping shader hook.
 * Snaps screen-space X/Y vertices to a coarse retro grid (e.g. 240x180) while keeping Z
 * intact to avoid depth Z-fighting and guarding near-plane & off-frustum vertices (w > 2.0, |ndc| < 1.25).
 */
export function applyPS1VertexSnap(material, gridX = 240, gridY = 180) {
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
  material.customProgramCacheKey = () => `ps1-snap-${gx}x${gy}`;
  return material;
}

function createGroundLightPoolTexture() {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  const bayer = [
    0, 8, 2, 10,
    12, 4, 14, 6,
    3, 11, 1, 9,
    15, 7, 13, 5
  ];
  const half = size * 0.5;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const r = Math.hypot((x + 0.5 - half) / half, (y + 0.5 - half) / half);
      if (r >= 0.98) continue;
      const falloff = Math.pow(1.0 - r, 1.85) * 0.88;
      const thr = (bayer[((y & 3) << 2) | (x & 3)] + 0.5) / 16.0;
      if (falloff > thr * 0.45) {
        const a = Math.min(0.85, Math.floor(falloff * 7.0) / 7.0);
        if (a > 0.05) {
          ctx.fillStyle = `rgba(255, 212, 142, ${a.toFixed(2)})`;
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.anisotropy = 1;
  return tex;
}

/**
 * Creates a sloped concrete Jersey barrier geometry along Z of length `len`.
 */
function createJerseyBarrierGeo(len) {
  const sh = new THREE.Shape();
  sh.moveTo(-0.34, 0);
  sh.lineTo(0.34, 0);
  sh.lineTo(0.24, 0.28);
  sh.lineTo(0.11, 0.88);
  sh.lineTo(-0.11, 0.88);
  sh.lineTo(-0.24, 0.28);
  sh.closePath();
  const geo = new THREE.ExtrudeGeometry(sh, { depth: len, bevelEnabled: false });
  geo.translate(0, 0, -len * 0.5);
  geo.computeVertexNormals();
  return geo;
}

export function buildUAECity(scene) {
  const cityGroup = new THREE.Group();
  cityGroup.name = 'UAECity';
  scene.add(cityGroup);

  const colliders = [];
  const mapBuildings = [];
  const emissiveMaterials = [];
  const streetLampHalos = [];
  const groundLightPools = [];
  const lampWorldPositions = [];
  const trafficLightNodes = [];
  const speedRadars = [];

  const glowTex = createGlowSpriteTexture();
  const poolTex = createGroundLightPoolTexture();
  const asphaltTex = createAsphaltTextures();
  const sidewalkTex = createSidewalkTexture();
  const curbYellowTex = createCurbTexture('uae-yellow');
  const curbRedTex = createCurbTexture('uae-red');

  // PBR Road & Concrete Materials (realistic rough UAE asphalt — crisp aggregate, never blue-mirror!)
  const roadMat = new THREE.MeshStandardMaterial({
    color: 0xc2c6cc,
    map: asphaltTex.map,
    roughnessMap: asphaltTex.roughnessMap,
    bumpMap: asphaltTex.bumpMap,
    bumpScale: 0.06,
    roughness: 0.86,
    metalness: 0.04,
    envMapIntensity: 0.55
  });

  const intersectionMat = new THREE.MeshStandardMaterial({
    color: 0x3b3e44,
    roughnessMap: asphaltTex.roughnessMap,
    roughness: 0.84,
    metalness: 0.05,
    envMapIntensity: 0.55
  });

  const sidewalkMat = new THREE.MeshStandardMaterial({
    map: sidewalkTex,
    roughness: 0.84,
    metalness: 0.04
  });

  // Keep long continuous road-edge, curb & viaduct materials unsnapped so large spans never warp across the road
  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0xb4b0a8,
    roughness: 0.88,
    metalness: 0.05
  });

  const curbYellowMat = new THREE.MeshStandardMaterial({ map: curbYellowTex, roughness: 0.72, metalness: 0.04 });
  const curbRedMat = new THREE.MeshStandardMaterial({ map: curbRedTex, roughness: 0.72, metalness: 0.04 });
  const medianMats = [curbYellowMat, curbYellowMat, concreteMat, concreteMat, curbYellowMat, curbYellowMat];
  const lineWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf0f3f7, roughness: 0.52, metalness: 0.04 });
  const lineYellowMat = new THREE.MeshStandardMaterial({ color: 0xe6b42c, roughness: 0.54, metalness: 0.04 });

  // 1. Desert Ground, City Plaza (stops cleanly at x = 456 before Al Hajar Mountains!), Jumeirah Beach & Gulf
  const desertGround = new THREE.Mesh(
    new THREE.PlaneGeometry(5200, 5200),
    new THREE.MeshStandardMaterial({ color: 0xc2aa88, roughness: 0.94, metalness: 0.02 })
  );
  desertGround.rotation.x = -Math.PI / 2;
  desertGround.position.set(600, -0.45, 0);
  desertGround.receiveShadow = true;
  cityGroup.add(desertGround);

  // City sidewalk base spans strictly from coastline (-468) to eastern city edge (+456) across expanded Z (-960..960)
  const cityBase = new THREE.Mesh(new THREE.PlaneGeometry(924, 1960), sidewalkMat);
  cityBase.rotation.x = -Math.PI / 2;
  cityBase.position.set(-6, -0.05, 0);
  cityBase.receiveShadow = true;
  cityGroup.add(cityBase);

  const beachMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(92, 3400),
    new THREE.MeshStandardMaterial({ color: 0xd9bf94, roughness: 0.94 })
  );
  beachMesh.rotation.x = -Math.PI / 2;
  beachMesh.position.set(-496, -0.12, 0);
  beachMesh.receiveShadow = true;
  cityGroup.add(beachMesh);

  const cornicheWall = new THREE.Mesh(
    new THREE.BoxGeometry(2.0, 0.55, 1860),
    new THREE.MeshStandardMaterial({ color: 0xc6bba8, roughness: 0.8 })
  );
  cornicheWall.position.set(-450, 0.27, 0);
  cornicheWall.receiveShadow = true;
  cityGroup.add(cornicheWall);

  const waterMat = new THREE.MeshPhysicalMaterial({
    color: 0x11526e,
    roughness: 0.14,
    metalness: 0.28,
    clearcoat: 1.0,
    clearcoatRoughness: 0.1,
    envMapIntensity: 1.85
  });
  const waterMesh = new THREE.Mesh(new THREE.PlaneGeometry(2000, 4600, 20, 20), waterMat);
  waterMesh.rotation.x = -Math.PI / 2;
  waterMesh.position.set(-1512, -0.45, 0);
  cityGroup.add(waterMesh);

  // 2. Road Surfaces, Markings, Concrete Jersey Median Barriers & Kerbs
  const buildRoadSurface = (road, isNS) => {
    const hw = getRoadHalfWidth(road);
    const width = hw * 2;
    const length = isNS ? road.zMax - road.zMin + 40 : road.xMax - road.xMin + 40;
    const cx = isNS ? road.x : (road.xMin + road.xMax) * 0.5;
    const cz = isNS ? (road.zMin + road.zMax) * 0.5 : road.z;

    const geo = new THREE.PlaneGeometry(width, length);
    const rMat = roadMat.clone();
    rMat.map = asphaltTex.map.clone();
    rMat.map.repeat.set(width / 10, length / 16);
    rMat.map.needsUpdate = true;
    rMat.roughnessMap = asphaltTex.roughnessMap.clone();
    rMat.roughnessMap.repeat.set(width / 10, length / 16);
    rMat.roughnessMap.needsUpdate = true;
    rMat.bumpMap = asphaltTex.bumpMap.clone();
    rMat.bumpMap.repeat.set(width / 10, length / 16);
    rMat.bumpMap.needsUpdate = true;

    const mesh = new THREE.Mesh(geo, rMat);
    mesh.rotation.x = -Math.PI / 2;
    if (!isNS) mesh.rotation.z = Math.PI / 2;
    mesh.position.set(cx, 0.0, cz);
    mesh.receiveShadow = true;
    cityGroup.add(mesh);

    const crossCoords = isNS ? EW_ROADS.map((r) => r.z) : NS_ROADS.map((r) => r.x);
    const minC = isNS ? road.zMin : road.xMin;
    const maxC = isNS ? road.zMax : road.xMax;
    const stops = [minC - 20, ...crossCoords, maxC + 20].sort((a, b) => a - b);

    for (let i = 0; i < stops.length - 1; i++) {
      const a = stops[i];
      const b = stops[i + 1];
      const crossA = isNS ? EW_ROADS.find((r) => r.z === a) : NS_ROADS.find((r) => r.x === a);
      const crossB = isNS ? EW_ROADS.find((r) => r.z === b) : NS_ROADS.find((r) => r.x === b);
      const padA = crossA ? getRoadHalfWidth(crossA) + 4.5 : 4.5;
      const padB = crossB ? getRoadHalfWidth(crossB) + 4.5 : 4.5;
      const segStart = a + padA;
      const segEnd = b - padB;
      const segLen = segEnd - segStart;
      if (segLen < 12) continue;
      const segMid = (segStart + segEnd) * 0.5;

      // Central raised median island (yellow/black painted vertical curbs, clean concrete top)
      const medW = road.medianWidth;
      const medGeo = isNS ? new THREE.BoxGeometry(medW, 0.24, segLen) : new THREE.BoxGeometry(segLen, 0.24, medW);
      const medMesh = new THREE.Mesh(medGeo, medianMats);
      medMesh.position.set(isNS ? road.x : segMid, 0.12, isNS ? segMid : road.z);
      medMesh.receiveShadow = true;
      medMesh.castShadow = true;
      cityGroup.add(medMesh);

      // Authentic Concrete Jersey Median Barriers along Sheikh Zayed Road (E11) + solid collision!
      if (road.type === 'highway' && isNS) {
        const jbGeo = createJerseyBarrierGeo(segLen - 2);
        for (const side of [-1, 1]) {
          const jb = new THREE.Mesh(jbGeo, concreteMat);
          jb.position.set(road.x + side * (medW * 0.5 - 0.36), 0.22, segMid);
          jb.castShadow = true;
          jb.receiveShadow = true;
          cityGroup.add(jb);
        }
        colliders.push({
          minX: road.x - medW * 0.5,
          maxX: road.x + medW * 0.5,
          minZ: segStart + 1,
          maxZ: segEnd - 1
        });
      }

      // UAE Yellow edge lines
      const edgeOffsets = [-(hw - 0.35), -(medW * 0.5 + 0.35), medW * 0.5 + 0.35, hw - 0.35];
      for (const off of edgeOffsets) {
        const lGeo = isNS ? new THREE.PlaneGeometry(0.18, segLen) : new THREE.PlaneGeometry(segLen, 0.18);
        const lMesh = new THREE.Mesh(lGeo, lineYellowMat);
        lMesh.rotation.x = -Math.PI / 2;
        lMesh.position.set(isNS ? road.x + off : segMid, 0.02, isNS ? segMid : road.z + off);
        cityGroup.add(lMesh);
      }

      // Dashed white lane dividers
      for (const side of [-1, 1]) {
        for (let lane = 1; lane < road.lanesPerDir; lane++) {
          const off = side * (medW * 0.5 + lane * road.laneWidth);
          const dashStep = 10;
          const dashCount = Math.floor(segLen / dashStep);
          for (let d = 0; d < dashCount; d++) {
            const p = segStart + d * dashStep + 5;
            const dGeo = isNS ? new THREE.PlaneGeometry(0.18, 4.2) : new THREE.PlaneGeometry(4.2, 0.18);
            const dMesh = new THREE.Mesh(dGeo, lineWhiteMat);
            dMesh.rotation.x = -Math.PI / 2;
            dMesh.position.set(isNS ? road.x + off : p, 0.022, isNS ? p : road.z + off);
            cityGroup.add(dMesh);
          }
        }
      }

      // Outer red/white UAE painted kerbs
      for (const side of [-1, 1]) {
        const cOff = side * (hw + 0.35);
        const cGeo = isNS ? new THREE.BoxGeometry(0.7, 0.22, segLen) : new THREE.BoxGeometry(segLen, 0.22, 0.7);
        const cMesh = new THREE.Mesh(cGeo, curbRedMat);
        cMesh.position.set(isNS ? road.x + cOff : segMid, 0.11, isNS ? segMid : road.z + cOff);
        cMesh.receiveShadow = true;
        cityGroup.add(cMesh);
      }
    }
  };

  for (const r of NS_ROADS) buildRoadSurface(r, true);
  for (const r of EW_ROADS) buildRoadSurface(r, false);

  // Intersections, Crosswalks & Cycling Traffic Signals
  const poleMat = applyPS1VertexSnap(
    new THREE.MeshStandardMaterial({ color: 0x333942, roughness: 0.38, metalness: 0.78 })
  );
  const signalBoxMat = applyPS1VertexSnap(
    new THREE.MeshStandardMaterial({ color: 0x15181d, roughness: 0.5, metalness: 0.35 })
  );

  const makeSignalLamp = (colorHex) => {
    const mat = new THREE.MeshBasicMaterial({ color: colorHex });
    const mesh = new THREE.Mesh(new THREE.CircleGeometry(0.22, 12), mat);
    const halo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTex,
        color: colorHex,
        transparent: true,
        opacity: 0.82,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    halo.scale.set(2.5, 2.5, 1);
    halo.position.z = 0.06;
    mesh.add(halo);
    return { mesh, mat, halo, colorHex };
  };

  const addTrafficLightGantry = (x, z, rotY, groupStore) => {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rotY;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 6.4, 8), poleMat);
    post.position.y = 3.2;
    g.add(post);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 5.4, 8), poleMat);
    arm.rotation.z = Math.PI / 2;
    arm.position.set(-2.5, 6.1, 0);
    g.add(arm);
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.66, 1.85, 0.42), signalBoxMat);
    housing.position.set(-3.4, 5.7, 0);
    g.add(housing);

    const red = makeSignalLamp(0xff2a2a);
    red.mesh.position.set(-3.4, 6.24, 0.22);
    const amber = makeSignalLamp(0xffaa18);
    amber.mesh.position.set(-3.4, 5.7, 0.22);
    const green = makeSignalLamp(0x22eb6e);
    green.mesh.position.set(-3.4, 5.16, 0.22);
    g.add(red.mesh, amber.mesh, green.mesh);

    cityGroup.add(g);
    groupStore.push({ red, amber, green });
  };

  for (const inter of INTERSECTIONS) {
    const w = inter.halfW * 2 + 2;
    const d = inter.halfD * 2 + 2;
    const patch = new THREE.Mesh(new THREE.PlaneGeometry(w, d), intersectionMat);
    patch.rotation.x = -Math.PI / 2;
    patch.position.set(inter.x, 0.012, inter.z);
    patch.receiveShadow = true;
    cityGroup.add(patch);

    const addCrosswalk = (cx, cz, span, isHorizontal) => {
      const count = Math.floor(span / 1.4);
      for (let i = 0; i < count; i++) {
        const offset = -span * 0.5 + i * 1.4 + 0.7;
        const sg = isHorizontal ? new THREE.PlaneGeometry(0.6, 2.8) : new THREE.PlaneGeometry(2.8, 0.6);
        const sm = new THREE.Mesh(sg, lineWhiteMat);
        sm.rotation.x = -Math.PI / 2;
        sm.position.set(isHorizontal ? cx + offset : cx, 0.024, isHorizontal ? cz : cz + offset);
        cityGroup.add(sm);
      }
    };
    addCrosswalk(inter.x, inter.z - inter.halfD - 2.2, inter.halfW * 1.85, true);
    addCrosswalk(inter.x, inter.z + inter.halfD + 2.2, inter.halfW * 1.85, true);
    addCrosswalk(inter.x - inter.halfW - 2.2, inter.z, inter.halfD * 1.85, false);
    addCrosswalk(inter.x + inter.halfW + 2.2, inter.z, inter.halfD * 1.85, false);

    const nsHeads = [];
    const ewHeads = [];
    const ox = inter.halfW + 1.5;
    const oz = inter.halfD + 1.5;
    addTrafficLightGantry(inter.x + ox, inter.z - oz, 0, nsHeads);
    addTrafficLightGantry(inter.x - ox, inter.z + oz, Math.PI, nsHeads);
    addTrafficLightGantry(inter.x + ox, inter.z + oz, -Math.PI / 2, ewHeads);
    addTrafficLightGantry(inter.x - ox, inter.z - oz, Math.PI / 2, ewHeads);
    trafficLightNodes.push({ intersection: inter, nsHeads, ewHeads });
  }

  // 3. Dubai Streetlamps + Night Ground Light Pools (zero clipping with gantries/intersections!)
  const gantryZs = [-240, 40, 240, 460];
  const lampMetalMat = applyPS1VertexSnap(
    new THREE.MeshStandardMaterial({ color: 0x454c57, roughness: 0.32, metalness: 0.82 })
  );
  const lampBulbMat = applyPS1VertexSnap(
    new THREE.MeshStandardMaterial({
      color: 0xfff0d4,
      emissive: 0xffd594,
      emissiveIntensity: 0.5
    })
  );
  emissiveMaterials.push({ mat: lampBulbMat, base: 1.5 });

  const poleGeo = new THREE.CylinderGeometry(0.11, 0.18, 9.4, 8);
  const armGeo = new THREE.BoxGeometry(4.2, 0.14, 0.16);
  const lampHeadGeo = new THREE.BoxGeometry(0.9, 0.12, 0.34);

  const lampPositions = [];
  for (const r of NS_ROADS) {
    for (let z = r.zMin + 28; z <= r.zMax - 28; z += 48) {
      if (EW_ROADS.some((ew) => Math.abs(z - ew.z) < 26)) continue;
      if (r.type === 'highway' && gantryZs.some((gz) => Math.abs(z - gz) < 18)) continue;
      lampPositions.push({ x: r.x, z, rotY: 0 });
    }
  }
  for (const r of EW_ROADS) {
    for (let x = r.xMin + 28; x <= r.xMax - 28; x += 52) {
      if (NS_ROADS.some((ns) => Math.abs(x - ns.x) < 28)) continue;
      lampPositions.push({ x, z: r.z, rotY: Math.PI / 2 });
    }
  }

  const poleInst = new THREE.InstancedMesh(poleGeo, lampMetalMat, lampPositions.length);
  const armInst = new THREE.InstancedMesh(armGeo, lampMetalMat, lampPositions.length);
  const bulbInst = new THREE.InstancedMesh(lampHeadGeo, lampBulbMat, lampPositions.length * 2);
  const poolGeo = new THREE.PlaneGeometry(16, 16);
  const poolMat = new THREE.MeshBasicMaterial({
    map: poolTex,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const poolInst = new THREE.InstancedMesh(poolGeo, poolMat, lampPositions.length * 2);
  const dummy = new THREE.Object3D();

  lampPositions.forEach((lp, idx) => {
    dummy.position.set(lp.x, 4.7, lp.z);
    dummy.rotation.set(0, lp.rotY, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    poleInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(lp.x, 9.35, lp.z);
    dummy.updateMatrix();
    armInst.setMatrixAt(idx, dummy.matrix);

    lampWorldPositions.push({ x: lp.x, z: lp.z });

    for (let s = 0; s < 2; s++) {
      const side = s === 0 ? -2.05 : 2.05;
      const bx = lp.x + Math.cos(lp.rotY) * side;
      const bz = lp.z - Math.sin(lp.rotY) * side;
      dummy.position.set(bx, 9.25, bz);
      dummy.rotation.set(0, lp.rotY, 0);
      dummy.updateMatrix();
      bulbInst.setMatrixAt(idx * 2 + s, dummy.matrix);

      // Ground light pool projected onto the asphalt underneath each street lamp!
      const poolOff = s === 0 ? -4.8 : 4.8;
      const px = lp.x + Math.cos(lp.rotY) * poolOff;
      const pz = lp.z - Math.sin(lp.rotY) * poolOff;
      dummy.position.set(px, 0.036, pz);
      dummy.rotation.set(-Math.PI / 2, 0, 0);
      dummy.updateMatrix();
      poolInst.setMatrixAt(idx * 2 + s, dummy.matrix);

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
      halo.position.set(bx, 9.1, bz);
      halo.scale.set(6.4, 6.4, 1);
      cityGroup.add(halo);
      streetLampHalos.push(halo);
    }
  });
  cityGroup.add(poleInst, armInst, bulbInst, poolInst);
  groundLightPools.push(poolMat);

  // 4. ELEVATED DUBAI METRO RED LINE VIADUCT + SHELL STATION + 2 ANIMATED TRAINS!
  // Positioned cleanly at x = -32, y = 14.0 (generous clearance above Sheikh Zayed Rd & palms!)
  const metroX = -32.0;
  const metroY = 14.0;
  const metroGroup = new THREE.Group();
  cityGroup.add(metroGroup);

  const viaductDeck = new THREE.Mesh(
    new THREE.BoxGeometry(7.6, 1.35, 1860),
    concreteMat
  );
  viaductDeck.position.set(metroX, metroY, 0);
  viaductDeck.castShadow = true;
  viaductDeck.receiveShadow = true;
  metroGroup.add(viaductDeck);

  // Side concrete acoustic parapet walls along the viaduct
  for (const sx of [-3.65, 3.65]) {
    const parapet = new THREE.Mesh(new THREE.BoxGeometry(0.32, 1.05, 1860), concreteMat);
    parapet.position.set(metroX + sx, metroY + 1.05, 0);
    metroGroup.add(parapet);
  }
  // Twin steel guideway rails on deck
  const railMat = new THREE.MeshStandardMaterial({ color: 0x5d6570, roughness: 0.35, metalness: 0.85 });
  for (const rx of [-2.0, -0.7, 0.7, 2.0]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 1860), railMat);
    rail.position.set(metroX + rx, metroY + 0.74, 0);
    metroGroup.add(rail);
  }

  // Sculpted concrete Y-piers supporting the Dubai Metro viaduct (strictly clear of all EW cross-roads!)
  const pierGeo = new THREE.CylinderGeometry(0.85, 1.15, metroY - 0.5, 10);
  const capGeo = new THREE.BoxGeometry(7.2, 1.1, 2.2);
  for (let z = -880; z <= 880; z += 36) {
    if (EW_ROADS.some((ew) => Math.abs(z - ew.z) < 22)) continue;
    const pier = new THREE.Mesh(pierGeo, concreteMat);
    pier.position.set(metroX, (metroY - 0.5) * 0.5, z);
    pier.castShadow = true;
    const cap = new THREE.Mesh(capGeo, concreteMat);
    cap.position.set(metroX, metroY - 0.9, z);
    metroGroup.add(pier, cap);
    colliders.push({ minX: metroX - 1.3, maxX: metroX + 1.3, minZ: z - 1.3, maxZ: z + 1.3 });
  }

  // Iconic Futuristic Shell-Shaped Dubai Metro Station ("Burj Khalifa / Dubai Mall Station" at z = -10)
  {
    const stGroup = new THREE.Group();
    stGroup.position.set(metroX, metroY + 1.2, -10);
    const shellMat = applyPS1VertexSnap(
      new THREE.MeshPhysicalMaterial({
        color: 0xb8966e,
        roughness: 0.24,
        metalness: 0.78,
        clearcoat: 0.8,
        envMapIntensity: 1.6
      })
    );
    const shellGlass = applyPS1VertexSnap(
      new THREE.MeshPhysicalMaterial({
        color: 0x1a3852,
        roughness: 0.1,
        metalness: 0.4,
        emissive: 0x6ba8d6,
        emissiveIntensity: 0.35
      })
    );
    emissiveMaterials.push({ mat: shellGlass, base: 0.45 });

    // Curved clam-shell arch canopy
    const shell = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 7.6, 72, 20, 1, true, 0, Math.PI), shellMat);
    shell.rotation.x = Math.PI / 2;
    shell.rotation.z = Math.PI / 2;
    shell.scale.set(1.0, 1.0, 0.78);
    shell.position.y = 1.0;
    stGroup.add(shell);

    const glassBands = new THREE.Mesh(new THREE.BoxGeometry(12.6, 3.8, 66), shellGlass);
    glassBands.position.y = 2.6;
    stGroup.add(glassBands);

    // Pedestrian skybridge crossing cleanly high over Sheikh Zayed Road toward Downtown!
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(46, 3.2, 4.6), shellGlass);
    bridge.position.set(24, 2.2, 0);
    stGroup.add(bridge);
    const bridgeRoof = new THREE.Mesh(new THREE.BoxGeometry(47, 0.45, 5.2), shellMat);
    bridgeRoof.position.set(24, 3.95, 0);
    stGroup.add(bridgeRoof);

    metroGroup.add(stGroup);
  }

  // Two Animated 5-Car Dubai Metro Red Line Trains (northbound & southbound!)
  const makeMetroTrain = () => {
    const tGroup = new THREE.Group();
    const trainSilver = applyPS1VertexSnap(
      new THREE.MeshPhysicalMaterial({
        color: 0xd9e1e8,
        roughness: 0.18,
        metalness: 0.78,
        clearcoat: 0.9
      })
    );
    const trainBlue = applyPS1VertexSnap(
      new THREE.MeshStandardMaterial({ color: 0x16538c, roughness: 0.28, metalness: 0.4 })
    );
    const trainWinMat = applyPS1VertexSnap(
      new THREE.MeshStandardMaterial({
        color: 0x1d2b3a,
        emissive: 0xffe4b2,
        emissiveIntensity: 0.65,
        roughness: 0.15
      })
    );
    emissiveMaterials.push({ mat: trainWinMat, base: 0.7 });

    for (let c = 0; c < 5; c++) {
      const cz = (c - 2) * 14.8;
      const carBody = new THREE.Mesh(new THREE.BoxGeometry(2.65, 3.05, 14.2), trainSilver);
      carBody.position.set(0, 2.35, cz);
      const blueStripe = new THREE.Mesh(new THREE.BoxGeometry(2.70, 0.55, 14.25), trainBlue);
      blueStripe.position.set(0, 1.35, cz);
      const winBand = new THREE.Mesh(new THREE.BoxGeometry(2.69, 1.15, 13.6), trainWinMat);
      winBand.position.set(0, 2.55, cz);
      tGroup.add(carBody, blueStripe, winBand);
    }
    metroGroup.add(tGroup);
    return tGroup;
  };
  const metroTrainA = makeMetroTrain();
  const metroTrainB = makeMetroTrain();
  metroTrainA.position.set(metroX + 1.35, metroY, 210);
  metroTrainB.position.set(metroX - 1.35, metroY, -240);

  // 5. Overhead Bilingual UAE Highway Gantries & Detailed Multi-Lane SALIK Toll Gate
  const addHighwayGantry = (z, signOptions) => {
    const g = new THREE.Group();
    g.position.set(0, 0, z);
    const trussMat = applyPS1VertexSnap(
      new THREE.MeshStandardMaterial({ color: 0x9aa2ac, roughness: 0.38, metalness: 0.76 })
    );
    const span = 31.5;
    for (const sx of [-span * 0.5, span * 0.5]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.52, 9.8, 10), trussMat);
      leg.position.set(sx, 4.9, 0);
      leg.castShadow = true;
      g.add(leg);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(span + 1.2, 0.82, 0.82), trussMat);
    beam.position.set(0, 9.4, 0);
    g.add(beam);

    const signTex = createUAEHighwaySignTexture(signOptions);
    const signMat = applyPS1VertexSnap(
      new THREE.MeshStandardMaterial({
        map: signTex,
        emissiveMap: signTex,
        emissive: new THREE.Color(0xffffff),
        emissiveIntensity: 0.25,
        roughness: 0.32
      }),
      280,
      210
    );
    emissiveMaterials.push({ mat: signMat, base: 0.52 });

    const signFront = new THREE.Mesh(new THREE.PlaneGeometry(16.5, 4.1), signMat);
    signFront.position.set(0, 8.7, 0.50);
    const signBack = signFront.clone();
    signBack.rotation.y = Math.PI;
    signBack.position.z = -0.50;
    g.add(signFront, signBack);
    cityGroup.add(g);
  };

  addHighwayGantry(-240, {
    bg: '#0b5d3b',
    route: 'E 11',
    arabicTop: 'وسط مدينة دبي  •  برج خليفة  •  ديرة',
    englishTop: 'DOWNTOWN DUBAI  •  EMIRATES TOWERS',
    englishSub: 'WORLD TRADE CENTRE   |   DEIRA',
    speedLimit: '100'
  });
  addHighwayGantry(40, {
    bg: '#0b4b8c',
    route: 'E 11',
    arabicTop: 'شارع الشيخ زايد  •  جميرا',
    englishTop: 'SHEIKH ZAYED ROAD  •  JUMEIRAH',
    englishSub: 'FINANCIAL CENTRE   |   AL WASL',
    speedLimit: '100'
  });
  addHighwayGantry(460, {
    bg: '#0b5d3b',
    route: 'E 11',
    arabicTop: 'دبي مارينا  •  جبل علي  •  أبوظبي',
    englishTop: 'DUBAI MARINA  •  ABU DHABI',
    englishSub: 'JEBEL ALI   |   PALM JUMEIRAH',
    speedLimit: '100'
  });

  // Detailed Multi-Lane Dubai SALIK Toll Gate at z = 240 on Sheikh Zayed Road!
  {
    const sg = new THREE.Group();
    sg.position.set(0, 0, 240);
    const salikSteel = applyPS1VertexSnap(
      new THREE.MeshStandardMaterial({ color: 0xe2e6ec, roughness: 0.26, metalness: 0.72 })
    );
    const salikOrange = applyPS1VertexSnap(
      new THREE.MeshStandardMaterial({
        color: 0xf47920,
        emissive: 0xff7722,
        emissiveIntensity: 0.45,
        roughness: 0.3
      })
    );
    emissiveMaterials.push({ mat: salikOrange, base: 0.75 });

    const span = 32;
    for (const sx of [-span * 0.5, span * 0.5]) {
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(1.6, 10.2, 2.4), salikSteel);
      pylon.position.set(sx, 5.1, 0);
      pylon.castShadow = true;
      const accent = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.9, 2.46), salikOrange);
      accent.position.set(sx, 2.2, 0);
      sg.add(pylon, accent);
    }
    const archBody = new THREE.Mesh(new THREE.BoxGeometry(span + 2.2, 3.0, 2.5), salikSteel);
    archBody.position.set(0, 8.8, 0);
    sg.add(archBody);

    // Overhead RFID toll sensor pods over every single one of the 6 lanes!
    for (const lx of [-12, -8, -4, 4, 8, 12]) {
      const pod = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.55, 1.6), salikOrange);
      pod.position.set(lx, 7.05, 0);
      sg.add(pod);
    }

    const salikTex = createSalikBannerTexture();
    const salikMat = applyPS1VertexSnap(
      new THREE.MeshStandardMaterial({
        map: salikTex,
        emissiveMap: salikTex,
        emissive: new THREE.Color(0xff9944),
        emissiveIntensity: 0.45,
        roughness: 0.24
      }),
      280,
      210
    );
    emissiveMaterials.push({ mat: salikMat, base: 0.85 });

    const frontFace = new THREE.Mesh(new THREE.PlaneGeometry(span - 1.4, 2.7), salikMat);
    frontFace.position.set(0, 8.8, 1.28);
    const backFace = frontFace.clone();
    backFace.rotation.y = Math.PI;
    backFace.position.z = -1.28;
    sg.add(frontFace, backFace);
    cityGroup.add(sg);
  }

  // UAE Silver Speed Radar Cameras along Sheikh Zayed Road
  const radarMat = applyPS1VertexSnap(
    new THREE.MeshStandardMaterial({ color: 0xc2cad4, roughness: 0.3, metalness: 0.85 })
  );
  for (const rz of [-450, -60, 180, 400]) {
    const rg = new THREE.Group();
    rg.position.set(1.2, 0, rz);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 2.9, 12), radarMat);
    body.position.y = 1.45;
    const lens = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.38, 0.16), new THREE.MeshBasicMaterial({ color: 0x161920 }));
    lens.position.set(0, 2.3, 0.28);
    const flash = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTex,
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    flash.position.set(0, 2.3, 0.5);
    flash.scale.set(16, 16, 1);
    rg.add(body, lens, flash);
    cityGroup.add(rg);
    speedRadars.push({ x: 1.2, z: rz, flashSprite: flash, flashTimer: 0, cooldown: 0 });
  }

  // 6. ICONIC UAE LANDMARKS (Burj Khalifa, Emirates Towers, Museum of the Future, Dubai Frame)
  const buildBurjKhalifa = (cx, cz) => {
    const g = new THREE.Group();
    g.position.set(cx, 0, cz);
    const burjMat = applyPS1VertexSnap(
      new THREE.MeshPhysicalMaterial({
        color: 0x9ab7cc,
        roughness: 0.14,
        metalness: 0.82,
        clearcoat: 1.0,
        clearcoatRoughness: 0.1,
        envMapIntensity: 1.95
      })
    );
    const bandEmissiveMat = applyPS1VertexSnap(
      new THREE.MeshStandardMaterial({
        color: 0xfff0d4,
        emissive: 0xffd28a,
        emissiveIntensity: 0.7,
        roughness: 0.2
      })
    );
    emissiveMaterials.push({ mat: bandEmissiveMat, base: 1.15 });

    const tiers = [
      { r: 22, h: 48, y: 24 },
      { r: 18, h: 46, y: 71 },
      { r: 14.5, h: 46, y: 117 },
      { r: 11.2, h: 44, y: 162 },
      { r: 8.2, h: 42, y: 205 },
      { r: 5.4, h: 40, y: 246 },
      { r: 3.1, h: 36, y: 284 },
      { r: 1.1, h: 42, y: 323 }
    ];
    for (let i = 0; i < tiers.length; i++) {
      const t = tiers[i];
      const core = new THREE.Mesh(new THREE.CylinderGeometry(t.r * 0.65, t.r * 0.78, t.h, 14), burjMat);
      core.position.y = t.y;
      core.castShadow = i < 3;
      g.add(core);
      if (i < 6) {
        for (let w = 0; w < 3; w++) {
          const ang = (w * Math.PI * 2) / 3 + i * 0.08;
          const wingLen = t.r * 1.15;
          const wing = new THREE.Mesh(new THREE.CylinderGeometry(t.r * 0.34, t.r * 0.38, t.h * 0.92, 10), burjMat);
          wing.position.set(Math.cos(ang) * wingLen * 0.55, t.y - 2, Math.sin(ang) * wingLen * 0.55);
          g.add(wing);
        }
      }
      const ring = new THREE.Mesh(new THREE.TorusGeometry(t.r * 0.72, 0.34, 6, 20), bandEmissiveMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = t.y + t.h * 0.45;
      g.add(ring);
    }
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.9, 34, 8), burjMat);
    spire.position.y = 358;
    g.add(spire);

    const beacon = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTex,
        color: 0xff3b30,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    beacon.position.y = 376;
    beacon.scale.set(16, 16, 1);
    g.add(beacon);

    const pool = new THREE.Mesh(
      new THREE.CylinderGeometry(44, 46, 0.5, 28),
      new THREE.MeshPhysicalMaterial({ color: 0x125a7c, roughness: 0.1, metalness: 0.25, clearcoat: 1 })
    );
    pool.position.y = 0.25;
    g.add(pool);

    cityGroup.add(g);
    colliders.push({ minX: cx - 34, maxX: cx + 34, minZ: cz - 34, maxZ: cz + 34 });
    mapBuildings.push({ x: cx, z: cz, w: 68, d: 68, h: 360, isLandmark: true });
    return beacon;
  };

  const buildEmiratesTowers = (cx, cz) => {
    const g = new THREE.Group();
    g.position.set(cx, 0, cz);
    const silverGlass = applyPS1VertexSnap(
      new THREE.MeshPhysicalMaterial({
        color: 0xb7c6d4,
        roughness: 0.16,
        metalness: 0.84,
        clearcoat: 0.9,
        envMapIntensity: 1.8
      })
    );
    const makeTriTower = (ox, oz, height, radius, rotY) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.88, radius, height, 3), silverGlass);
      m.position.set(ox, height * 0.5, oz);
      m.rotation.y = rotY;
      m.castShadow = true;
      const crown = new THREE.Mesh(new THREE.ConeGeometry(radius * 0.9, 26, 3), silverGlass);
      crown.position.set(ox, height + 13, oz);
      crown.rotation.y = rotY;
      const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.5, 22, 6), silverGlass);
      spire.position.set(ox, height + 32, oz);
      g.add(m, crown, spire);
    };
    makeTriTower(-16, -8, 178, 16, 0.4);
    makeTriTower(18, 12, 148, 14, Math.PI + 0.4);
    cityGroup.add(g);
    colliders.push({ minX: cx - 36, maxX: cx + 36, minZ: cz - 30, maxZ: cz + 30 });
    mapBuildings.push({ x: cx, z: cz, w: 68, d: 56, h: 185, isLandmark: true });
  };

  const buildMuseumOfTheFuture = (cx, cz) => {
    const g = new THREE.Group();
    g.position.set(cx, 0, cz);
    const mound = new THREE.Mesh(
      new THREE.CylinderGeometry(30, 44, 12, 16),
      applyPS1VertexSnap(new THREE.MeshStandardMaterial({ color: 0x3e6b3b, roughness: 0.88 }))
    );
    mound.position.y = 6;
    const torusMat = applyPS1VertexSnap(
      new THREE.MeshPhysicalMaterial({
        color: 0xe2e8ee,
        roughness: 0.16,
        metalness: 0.9,
        clearcoat: 1.0,
        emissive: 0xffe4b8,
        emissiveIntensity: 0.2,
        envMapIntensity: 1.9
      })
    );
    emissiveMaterials.push({ mat: torusMat, base: 0.35 });
    const torus = new THREE.Mesh(new THREE.TorusGeometry(22, 9.2, 14, 24), torusMat);
    torus.position.y = 33;
    torus.scale.set(1.25, 0.92, 0.72);
    torus.rotation.y = Math.PI * 0.42;
    torus.castShadow = true;
    g.add(mound, torus);
    cityGroup.add(g);
    colliders.push({ minX: cx - 40, maxX: cx + 40, minZ: cz - 38, maxZ: cz + 38 });
    mapBuildings.push({ x: cx, z: cz, w: 74, d: 68, h: 65, isLandmark: true });
  };

  // Golden Dubai Frame Landmark on the Northern Skyline!
  const buildDubaiFrame = (cx, cz) => {
    const g = new THREE.Group();
    g.position.set(cx, 0, cz);
    const goldMat = applyPS1VertexSnap(
      new THREE.MeshPhysicalMaterial({
        color: 0xd9a84e,
        roughness: 0.22,
        metalness: 0.88,
        clearcoat: 0.9,
        envMapIntensity: 1.8
      })
    );
    const frameGlass = applyPS1VertexSnap(
      new THREE.MeshPhysicalMaterial({
        color: 0x1d405e,
        roughness: 0.12,
        metalness: 0.65
      })
    );
    for (const sx of [-28, 28]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(10, 125, 11), goldMat);
      leg.position.set(sx, 62.5, 0);
      leg.castShadow = true;
      g.add(leg);
    }
    const topBridge = new THREE.Mesh(new THREE.BoxGeometry(66, 12, 11.5), goldMat);
    topBridge.position.set(0, 125, 0);
    const skyGlass = new THREE.Mesh(new THREE.BoxGeometry(50, 7, 12), frameGlass);
    skyGlass.position.set(0, 125, 0);
    const basePodium = new THREE.Mesh(new THREE.BoxGeometry(72, 9, 18), concreteMat);
    basePodium.position.set(0, 4.5, 0);
    g.add(topBridge, skyGlass, basePodium);
    cityGroup.add(g);
    colliders.push({ minX: cx - 38, maxX: cx + 38, minZ: cz - 14, maxZ: cz + 14 });
    mapBuildings.push({ x: cx, z: cz, w: 72, d: 22, h: 132, isLandmark: true });
  };

  const burjBeacon = buildBurjKhalifa(315, 0);
  buildEmiratesTowers(105, -480);
  buildMuseumOfTheFuture(-105, -480);
  buildDubaiFrame(315, -480);

  // 7. VARIED DUBAI GLASS SKYSCRAPERS & ARABESQUE SANDSTONE MID-RISES
  const facadePools = {
    glass: [0, 1, 2].map((v) => {
      const t = createBuildingFacadeTextures('glass-tower', v);
      const m = applyPS1VertexSnap(
        new THREE.MeshStandardMaterial({
          map: t.map,
          emissiveMap: t.emissiveMap,
          emissive: new THREE.Color(0xffdfa8),
          emissiveIntensity: 0.25,
          roughness: 0.22,
          metalness: 0.64,
          envMapIntensity: 1.55
        })
      );
      emissiveMaterials.push({ mat: m, base: 1.1 });
      return m;
    }),
    residential: [0, 1, 2].map((v) => {
      const t = createBuildingFacadeTextures('warm-residential', v);
      const m = applyPS1VertexSnap(
        new THREE.MeshStandardMaterial({
          map: t.map,
          emissiveMap: t.emissiveMap,
          emissive: new THREE.Color(0xffd79a),
          emissiveIntensity: 0.2,
          roughness: 0.58,
          metalness: 0.16
        })
      );
      emissiveMaterials.push({ mat: m, base: 0.95 });
      return m;
    }),
    sandstone: [0, 1].map((v) => {
      const t = createBuildingFacadeTextures('sandstone-uae', v);
      const m = applyPS1VertexSnap(
        new THREE.MeshStandardMaterial({
          map: t.map,
          emissiveMap: t.emissiveMap,
          emissive: new THREE.Color(0xffca82),
          emissiveIntensity: 0.15,
          roughness: 0.78,
          metalness: 0.06
        })
      );
      emissiveMaterials.push({ mat: m, base: 0.85 });
      return m;
    })
  };
  const roofMat = applyPS1VertexSnap(new THREE.MeshStandardMaterial({ color: 0x454952, roughness: 0.82 }));

  let bSeed = 42069;
  const brand = () => {
    bSeed = (bSeed * 16807) % 2147483647;
    return (bSeed - 1) / 2147483646;
  };

  for (let ix = 0; ix < NS_ROADS.length - 1; ix++) {
    const rLeft = NS_ROADS[ix];
    const rRight = NS_ROADS[ix + 1];
    // Extra setback on Sheikh Zayed Road western edge so buildings NEVER clip the Dubai Metro viaduct!
    const extraRightPad = rRight.type === 'highway' ? 24 : 12;
    const x0 = rLeft.x + getRoadHalfWidth(rLeft) + 12;
    const x1 = rRight.x - getRoadHalfWidth(rRight) - extraRightPad;

    for (let iz = 0; iz < EW_ROADS.length - 1; iz++) {
      const rTop = EW_ROADS[iz];
      const rBot = EW_ROADS[iz + 1];
      const z0 = rTop.z + getRoadHalfWidth(rTop) + 12;
      const z1 = rBot.z - getRoadHalfWidth(rBot) - 12;
      const blockCX = (x0 + x1) * 0.5;
      const blockCZ = (z0 + z1) * 0.5;

      // Skip landmark-reserved blocks
      if (
        (Math.abs(blockCX - 315) < 42 && Math.abs(blockCZ - 0) < 60) ||
        (Math.abs(blockCX - 315) < 42 && Math.abs(blockCZ + 480) < 60) ||
        (Math.abs(blockCX - 105) < 42 && Math.abs(blockCZ + 480) < 60) ||
        (Math.abs(blockCX + 105) < 42 && Math.abs(blockCZ + 480) < 60)
      ) {
        continue;
      }

      const isCoastal = ix === 0;
      const isSheikhZayedEdge = ix === 1 || ix === 2;
      const cellW = (x1 - x0) / 2;
      const cellD = (z1 - z0) / 2;

      for (let sc = 0; sc < 2; sc++) {
        for (let sr = 0; sr < 2; sr++) {
          if (brand() < 0.08) continue;

          const padX = 7 + brand() * 7;
          const padZ = 8 + brand() * 9;
          const bw = Math.max(20, cellW - padX * 2);
          const bd = Math.max(22, cellD - padZ * 2);
          const bx = x0 + (sc + 0.5) * cellW;
          const bz = z0 + (sr + 0.5) * cellD;

          let bh;
          let mat;
          if (isCoastal) {
            bh = 14 + brand() * 22;
            mat = facadePools.sandstone[Math.floor(brand() * facadePools.sandstone.length)];
          } else if (isSheikhZayedEdge) {
            bh = 62 + brand() * 145;
            mat =
              brand() < 0.74
                ? facadePools.glass[Math.floor(brand() * facadePools.glass.length)]
                : facadePools.residential[Math.floor(brand() * facadePools.residential.length)];
          } else {
            bh = 36 + brand() * 92;
            mat =
              brand() < 0.58
                ? facadePools.glass[Math.floor(brand() * facadePools.glass.length)]
                : facadePools.residential[Math.floor(brand() * facadePools.residential.length)];
          }

          const shapeRoll = brand();
          let bMesh;
          if (!isCoastal && bh > 80 && shapeRoll < 0.28) {
            // Cylindrical or Octagonal Modern Dubai Glass Tower!
            const rad = Math.min(bw, bd) * 0.48;
            const segs = shapeRoll < 0.14 ? 20 : 8;
            const cGeo = new THREE.CylinderGeometry(rad * 0.92, rad, bh, segs);
            const uv = cGeo.attributes.uv;
            for (let v = 0; v < uv.count; v++) {
              uv.setXY(v, uv.getX(v) * 3, uv.getY(v) * (bh / 36));
            }
            uv.needsUpdate = true;
            bMesh = new THREE.Mesh(cGeo, [mat, roofMat, roofMat]);
            bMesh.position.set(bx, bh * 0.5, bz);
          } else {
            // Rectangular / Stepped Tower with true-scale architectural story UVs
            const bGeo = new THREE.BoxGeometry(bw, bh, bd);
            const uv = bGeo.attributes.uv;
            const pos = bGeo.attributes.position;
            const norm = bGeo.attributes.normal;
            const tileW = isCoastal ? 24 : 34;
            const tileH = isCoastal ? 18 : 38;
            for (let v = 0; v < uv.count; v++) {
              const nx = Math.abs(norm.getX(v));
              const nz = Math.abs(norm.getZ(v));
              if (nx > 0.5) uv.setXY(v, (pos.getZ(v) + bd * 0.5) / tileW, (pos.getY(v) + bh * 0.5) / tileH);
              else if (nz > 0.5) uv.setXY(v, (pos.getX(v) + bw * 0.5) / tileW, (pos.getY(v) + bh * 0.5) / tileH);
            }
            uv.needsUpdate = true;
            bMesh = new THREE.Mesh(bGeo, [mat, mat, roofMat, roofMat, mat, mat]);
            bMesh.position.set(bx, bh * 0.5, bz);

            // Architectural stepped crown + spire on tall Dubai towers
            if (bh > 80 && brand() < 0.68) {
              const cw = bw * 0.62;
              const cd = bd * 0.62;
              const ch = 14 + brand() * 24;
              const crown = new THREE.Mesh(new THREE.BoxGeometry(cw, ch, cd), [mat, mat, roofMat, roofMat, mat, mat]);
              crown.position.set(bx, bh + ch * 0.5, bz);
              cityGroup.add(crown);

              if (bh > 115) {
                const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.55, 22, 6), roofMat);
                spire.position.set(bx, bh + ch + 11, bz);
                cityGroup.add(spire);
              }
            }
          }

          bMesh.castShadow = true;
          bMesh.receiveShadow = true;
          cityGroup.add(bMesh);

          colliders.push({
            minX: bx - bw * 0.5,
            maxX: bx + bw * 0.5,
            minZ: bz - bd * 0.5,
            maxZ: bz + bd * 0.5
          });
          mapBuildings.push({ x: bx, z: bz, w: bw, d: bd, h: bh, isLandmark: false });
        }
      }
    }
  }

  // 8. PROPER MULTI-FROND ARCHED UAE DATE PALM TREES (14 Feathery Fronds per Palm!)
  const palmPositions = [];
  for (let z = -840; z <= 840; z += 24) {
    palmPositions.push({ x: -445, z, scale: 0.94 + (Math.abs(z * 13) % 10) * 0.03 });
  }
  for (let z = -840; z <= 840; z += 48) {
    const pz = z + 24; // Staggered cleanly halfway between E11 streetlamp poles (every 48m) so poles never clip fronds!
    if (EW_ROADS.some((ew) => Math.abs(pz - ew.z) < 28)) continue;
    if (gantryZs.some((gz) => Math.abs(pz - gz) < 42)) continue;
    if (Math.abs(pz + 10) < 48) continue; // Clear of Metro Station pedestrian skybridge
    palmPositions.push({ x: 0, z: pz, scale: 0.9 + (Math.abs(z * 7) % 10) * 0.024 });
  }
  for (let z = -820; z <= 820; z += 34) {
    const pz = z + 14;
    if (EW_ROADS.some((ew) => Math.abs(pz - ew.z) < 26)) continue;
    palmPositions.push({ x: 210, z: pz, scale: 0.94 });
  }

  // Sculpted feathery arched date-palm frond geometry
  const createFrondGeo = () => {
    const geo = new THREE.PlaneGeometry(0.76, 3.85, 3, 8);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i) + 1.925;
      const t = Math.max(0, y / 3.85);
      const widthScale = Math.sin(Math.pow(t, 0.7) * Math.PI) * 1.18;
      const reach = y * 0.92;
      const archY = Math.sin(t * Math.PI * 0.82) * 1.12 - t * t * 1.48;
      const vCrease = Math.abs(x) * 0.34;
      pos.setXYZ(i, x * widthScale, archY - vCrease, reach);
    }
    geo.computeVertexNormals();
    return geo;
  };

  // Segmented slightly curved palm trunk
  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.34, 8.0, 9, 5);
  const tPos = trunkGeo.attributes.position;
  for (let i = 0; i < tPos.count; i++) {
    const ty = (tPos.getY(i) + 4.0) / 8.0;
    const ringBump = 1 + Math.sin(ty * Math.PI * 16) * 0.05;
    tPos.setX(i, tPos.getX(i) * ringBump + Math.sin(ty * Math.PI) * 0.22);
    tPos.setZ(i, tPos.getZ(i) * ringBump);
  }
  trunkGeo.computeVertexNormals();

  const trunkMat = applyPS1VertexSnap(new THREE.MeshStandardMaterial({ color: 0x6f553c, roughness: 0.94 }));
  const frondGeo = createFrondGeo();
  const frondMat = applyPS1VertexSnap(
    new THREE.MeshStandardMaterial({
      color: 0x346a31,
      roughness: 0.74,
      side: THREE.DoubleSide
    })
  );

  const FRONDS_PER_PALM = 14;
  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, palmPositions.length);
  const frondInst = new THREE.InstancedMesh(frondGeo, frondMat, palmPositions.length * FRONDS_PER_PALM);
  trunkInst.castShadow = true;

  let frondCursor = 0;
  palmPositions.forEach((p, idx) => {
    const s = p.scale;
    dummy.position.set(p.x, 4.0 * s, p.z);
    dummy.rotation.set(0, idx * 1.35, 0);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(idx, dummy.matrix);

    for (let f = 0; f < FRONDS_PER_PALM; f++) {
      const tier = f < 5 ? 0 : f < 10 ? 1 : 2;
      const yaw = (f / FRONDS_PER_PALM) * Math.PI * 2 + idx * 0.55 + tier * 0.3;
      const pitch = tier === 0 ? -0.45 : tier === 1 ? -0.05 : 0.28;
      dummy.position.set(p.x, 7.85 * s, p.z);
      dummy.rotation.set(pitch, yaw, 0, 'YXZ');
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      frondInst.setMatrixAt(frondCursor++, dummy.matrix);
    }
  });
  cityGroup.add(trunkInst, frondInst);

  // 8b. UAE Reflective Cat's-Eye Road Studs along Sheikh Zayed Road + Landscaped Palm Planter Strips
  {
    const studGeo = new THREE.BoxGeometry(0.16, 0.035, 0.18);
    const studWhiteMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xd8f0ff,
      emissiveIntensity: 0.45,
      roughness: 0.18,
      metalness: 0.6
    });
    const studAmberMat = new THREE.MeshStandardMaterial({
      color: 0xffc038,
      emissive: 0xffa820,
      emissiveIntensity: 0.45,
      roughness: 0.18,
      metalness: 0.6
    });
    emissiveMaterials.push({ mat: studWhiteMat, base: 1.4 }, { mat: studAmberMat, base: 1.4 });

    const whiteStudPos = [];
    const amberStudPos = [];
    const e11 = NS_ROADS.find((r) => r.type === 'highway');
    if (e11) {
      for (let z = e11.zMin + 12; z <= e11.zMax - 12; z += 16) {
        if (EW_ROADS.some((ew) => Math.abs(z - ew.z) < 22)) continue;
        for (const ox of [-9.4, -5.6, 5.6, 9.4]) whiteStudPos.push({ x: e11.x + ox, z });
        for (const ox of [-2.2, 2.2]) amberStudPos.push({ x: e11.x + ox, z });
      }
    }
    const wInst = new THREE.InstancedMesh(studGeo, studWhiteMat, whiteStudPos.length);
    const aInst = new THREE.InstancedMesh(studGeo, studAmberMat, amberStudPos.length);
    whiteStudPos.forEach((p, idx) => {
      dummy.position.set(p.x, 0.024, p.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      wInst.setMatrixAt(idx, dummy.matrix);
    });
    amberStudPos.forEach((p, idx) => {
      dummy.position.set(p.x, 0.024, p.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      aInst.setMatrixAt(idx, dummy.matrix);
    });
    cityGroup.add(wInst, aInst);

    // Landscaped greenery planter beds + low-poly shrubs lining Sheikh Zayed Road edges
    const grassMat = new THREE.MeshStandardMaterial({ color: 0x366630, roughness: 0.92, metalness: 0.0 });
    const shrubMat = applyPS1VertexSnap(new THREE.MeshStandardMaterial({ color: 0x2a5c28, roughness: 0.88, metalness: 0.0 }));
    const planterCurbMat = new THREE.MeshStandardMaterial({ color: 0xd4cbb8, roughness: 0.82 });
    const planterPos = [];
    for (let z = -820; z <= 820; z += 44) {
      if (EW_ROADS.some((ew) => Math.abs(z - ew.z) < 28)) continue;
      planterPos.push({ x: 18.2, z });
      planterPos.push({ x: -18.2, z });
    }
    const bedGeo = new THREE.BoxGeometry(3.4, 0.24, 18.0);
    const curbGeo = new THREE.BoxGeometry(3.75, 0.18, 18.4);
    const bushGeo = new THREE.IcosahedronGeometry(0.82, 1);
    {
      const bp = bushGeo.attributes.position;
      for (let i = 0; i < bp.count; i++) {
        const vx = bp.getX(i), vy = bp.getY(i), vz = bp.getZ(i);
        const n = 0.84 + 0.28 * Math.sin(vx * 7.1 + vy * 5.3) * Math.cos(vz * 6.7);
        bp.setXYZ(i, vx * n, Math.max(-0.2, vy * n), vz * n);
      }
      bp.needsUpdate = true;
      bushGeo.computeVertexNormals();
    }
    const bedInst = new THREE.InstancedMesh(bedGeo, grassMat, planterPos.length);
    const curbInst = new THREE.InstancedMesh(curbGeo, planterCurbMat, planterPos.length);
    const bushInst = new THREE.InstancedMesh(bushGeo, shrubMat, planterPos.length * 4);
    bedInst.receiveShadow = true;
    bushInst.castShadow = true;

    let bCur = 0;
    planterPos.forEach((p, idx) => {
      dummy.position.set(p.x, 0.12, p.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      bedInst.setMatrixAt(idx, dummy.matrix);
      dummy.position.set(p.x, 0.09, p.z);
      dummy.updateMatrix();
      curbInst.setMatrixAt(idx, dummy.matrix);

      for (let k = 0; k < 4; k++) {
        const bz = p.z - 6.6 + k * 4.4;
        const sc = 0.65 + ((idx * 17 + k * 7) % 10) * 0.042;
        dummy.position.set(p.x + ((k % 2) * 0.48 - 0.24), 0.42 * sc, bz);
        dummy.rotation.set(0, k * 1.4 + idx, 0);
        dummy.scale.set(sc * 1.15, sc * 0.62, sc * 1.25);
        dummy.updateMatrix();
        bushInst.setMatrixAt(bCur++, dummy.matrix);
      }
    });
    cityGroup.add(curbInst, bedInst, bushInst);
  }

  // 9. AL HAJAR / JEBEL JAIS MOUNTAIN REGION & TOUGE PASS (East of Dubai, rising to 148m!)
  buildMountainRegion(scene, glowTex, emissiveMaterials, streetLampHalos, lampWorldPositions);

  // Dynamic Signal, Metro Train, Speed Radar & Day/Sunset/Night Lighting Hooks
  const setHeadState = (head, activeColor) => {
    const apply = (lamp, on) => {
      lamp.mat.color.setHex(on ? lamp.colorHex : 0x1a1c20);
      lamp.halo.visible = on;
    };
    apply(head.red, activeColor === 'red');
    apply(head.amber, activeColor === 'amber');
    apply(head.green, activeColor === 'green');
  };

  const applyLightingLevel = (preset) => {
    for (const item of emissiveMaterials) {
      item.mat.emissiveIntensity = item.base * preset.emissiveBoost;
    }
    const haloOp = Math.min(0.92, 0.54 * preset.streetLightIntensity);
    for (const h of streetLampHalos) {
      h.material.opacity = haloOp;
      h.visible = haloOp > 0.05;
    }
    // Asphalt pools of light under street lamps (bright at Night, warm subtle glow at Sunset, off in Day!)
    const poolOp = preset.streetLightIntensity > 1.1 ? 0.52 : preset.streetLightIntensity > 0.4 ? 0.18 : 0.0;
    for (const pm of groundLightPools) {
      pm.opacity = poolOp;
    }
  };

  let lastSignalTick = -1;
  let metroZA = 210;
  let metroZB = -240;

  const update = (timeSec, dt, playerPos, playerSpeedKmh, onRadarFlash) => {
    const tick = Math.floor(timeSec * 4);
    if (tick !== lastSignalTick) {
      lastSignalTick = tick;
      for (const node of trafficLightNodes) {
        const st = getSignalState(node.intersection, timeSec);
        for (const h of node.nsHeads) setHeadState(h, st.ns);
        for (const h of node.ewHeads) setHeadState(h, st.ew);
      }
    }

    // Glide both Dubai Metro Red Line trains smoothly in opposite directions along elevated viaduct!
    metroZA -= 30 * dt;
    if (metroZA < -880) metroZA = 880;
    metroTrainA.position.z = metroZA;

    metroZB += 28 * dt;
    if (metroZB > 880) metroZB = -880;
    metroTrainB.position.z = metroZB;

    // Pulse Burj Khalifa spire beacon
    burjBeacon.material.opacity = 0.35 + 0.65 * Math.max(0, Math.sin(timeSec * 2.8));

    // UAE Speed Radar Traps (> 122 km/h on Sheikh Zayed Road)
    for (const radar of speedRadars) {
      if (radar.cooldown > 0) radar.cooldown -= dt;
      if (radar.flashTimer > 0) {
        radar.flashTimer -= dt;
        radar.flashSprite.material.opacity = Math.max(0, radar.flashTimer * 4.0);
      }
      if (radar.cooldown <= 0 && playerSpeedKmh > 122) {
        const dist = Math.hypot(playerPos.x - radar.x, playerPos.z - radar.z);
        if (dist < 18) {
          radar.flashTimer = 0.25;
          radar.cooldown = 6.0;
          radar.flashSprite.material.opacity = 1.0;
          if (onRadarFlash) onRadarFlash(Math.round(playerSpeedKmh));
        }
      }
    }
  };

  return {
    group: cityGroup,
    colliders,
    mapBuildings,
    lampWorldPositions,
    glowTex,
    applyLightingLevel,
    update
  };
}
