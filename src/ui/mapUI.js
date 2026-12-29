import {
  NS_ROADS,
  EW_ROADS,
  LANDMARKS,
  WORLD_BOUNDS,
  getRoadHalfWidth,
  computeGPSRoute
} from '../world/cityData.js';
import {
  MOUNTAIN_SAMPLES,
  MOUNTAIN_ROAD_HALF_WIDTH,
  SUMMIT_POINT
} from '../world/mountainRegion.js';

/**
 * Renders both:
 *  1. The live circular rotated HUD minimap (bottom-left) with N compass, GPS route,
 *     building silhouettes, Arabian Gulf coastline, Al Hajar mountain touge pass,
 *     active race AI rivals, and player heading arrow.
 *  2. The full interactive Dubai + Al Hajar Vector Map modal (pan, zoom, center,
 *     whole-world & mountain views, click-to-select landmark pins, searchable
 *     destinations with live distance & click-to-navigate GPS).
 */

export class DubaiMapController {
  constructor({ miniCanvas, fullCanvas, mapBuildings, onSelectDestination }) {
    this.miniCanvas = miniCanvas;
    this.miniCtx = miniCanvas.getContext('2d');
    this.fullCanvas = fullCanvas;
    this.fullCtx = fullCanvas.getContext('2d');
    this.mapBuildings = mapBuildings || [];
    this.onSelectDestination = onSelectDestination;

    // Interactive full-map camera state
    this.panX = 0;
    this.panZ = 0;
    this.zoom = 0.52; // px per meter
    this.isDragging = false;
    this.dragMoved = false;
    this.dragStart = { x: 0, y: 0, panX: 0, panZ: 0 };

    this._bindFullMapInteraction();
  }

  _bindFullMapInteraction() {
    const c = this.fullCanvas;
    c.addEventListener('pointerdown', (e) => {
      this.isDragging = true;
      this.dragMoved = false;
      c.setPointerCapture(e.pointerId);
      this.dragStart = { x: e.clientX, y: e.clientY, panX: this.panX, panZ: this.panZ };
    });
    c.addEventListener('pointermove', (e) => {
      if (!this.isDragging) return;
      const movePx = Math.hypot(e.clientX - this.dragStart.x, e.clientY - this.dragStart.y);
      if (movePx > 5) this.dragMoved = true;
      const dx = (e.clientX - this.dragStart.x) / this.zoom;
      const dz = (e.clientY - this.dragStart.y) / this.zoom;
      this.panX = Math.max(WORLD_BOUNDS.minX, Math.min(WORLD_BOUNDS.maxX - 20, this.dragStart.panX - dx));
      this.panZ = Math.max(WORLD_BOUNDS.minZ, Math.min(WORLD_BOUNDS.maxZ, this.dragStart.panZ - dz));
    });
    c.addEventListener('pointerup', (e) => {
      const wasClick = this.isDragging && !this.dragMoved;
      this.isDragging = false;
      if (c.hasPointerCapture && c.hasPointerCapture(e.pointerId)) {
        c.releasePointerCapture(e.pointerId);
      }
      if (wasClick && typeof this.onSelectDestination === 'function') {
        const rect = c.getBoundingClientRect();
        const cx = e.clientX - rect.left;
        const cy = e.clientY - rect.top;
        const wx = this.panX + (cx - rect.width * 0.5) / this.zoom;
        const wz = this.panZ + (cy - rect.height * 0.5) / this.zoom;
        const hitRadiusWorld = 20 / this.zoom;
        let bestLm = null;
        let bestDist = hitRadiusWorld;
        for (const lm of LANDMARKS) {
          const d = Math.hypot(lm.x - wx, lm.z - wz);
          if (d < bestDist) {
            bestDist = d;
            bestLm = lm;
          }
        }
        if (bestLm) this.onSelectDestination(bestLm);
      }
    });
    c.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.15 : 0.87;
        this.zoom = Math.max(0.18, Math.min(2.2, this.zoom * factor));
      },
      { passive: false }
    );
  }

  zoomIn() {
    this.zoom = Math.min(2.2, this.zoom * 1.25);
  }

  zoomOut() {
    this.zoom = Math.max(0.18, this.zoom * 0.8);
  }

  centerOn(x, z) {
    this.panX = x;
    this.panZ = z;
    this.zoom = Math.max(0.58, this.zoom);
  }

  fitWholeCity() {
    this.panX = 560;
    this.panZ = 0;
    this.zoom = 0.28;
  }

  fitMountains() {
    this.panX = 1120;
    this.panZ = 0;
    this.zoom = 0.36;
  }

  /**
   * Shared city + Al Hajar Mountain vector renderer in world-centered coordinates (ctx already transformed).
   */
  _drawCityLayers(ctx, routePts, targetPos, isMini, rivals = null) {
    // Arabian Gulf water (West of coastX)
    ctx.fillStyle = '#0d2336';
    ctx.fillRect(-1600, -1600, 1600 + WORLD_BOUNDS.coastX, 3200);

    // Golden beach shore line
    ctx.fillStyle = '#2d2924';
    ctx.fillRect(WORLD_BOUNDS.coastX, -1600, 32, 3200);

    // Al Hajar / Jebel Jais Mountain Region topographic shading (East of x = 456)
    const mGrad = ctx.createLinearGradient(456, 0, 1800, 0);
    mGrad.addColorStop(0, '#181a20');
    mGrad.addColorStop(0.25, '#2b221c');
    mGrad.addColorStop(0.68, '#412c20');
    mGrad.addColorStop(1, '#543c2c');
    ctx.fillStyle = mGrad;
    ctx.fillRect(456, -1200, 1600, 2400);

    // Subtle elevation contour rings around Jebel Jais Summit
    ctx.save();
    ctx.strokeStyle = 'rgba(240, 186, 128, 0.16)';
    ctx.lineWidth = isMini ? 2.0 : 2.4;
    const scx = SUMMIT_POINT ? SUMMIT_POINT.x - 45 : 1580;
    const scz = SUMMIT_POINT ? SUMMIT_POINT.z - 20 : -50;
    for (const r of [140, 290, 460, 650, 860]) {
      ctx.beginPath();
      ctx.ellipse(scx, scz, r * 0.85, r * 1.15, 0.1, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();

    // Subtle PS1 tactical coordinate grid on full map
    if (!isMini) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.035)';
      ctx.lineWidth = 1.5;
      for (let gx = -600; gx <= 1800; gx += 200) {
        ctx.beginPath();
        ctx.moveTo(gx, -1100);
        ctx.lineTo(gx, 1100);
        ctx.stroke();
      }
      for (let gz = -1000; gz <= 1000; gz += 200) {
        ctx.beginPath();
        ctx.moveTo(-600, gz);
        ctx.lineTo(1900, gz);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Buildings
    for (let i = 0; i < this.mapBuildings.length; i++) {
      const b = this.mapBuildings[i];
      ctx.fillStyle = b.isLandmark ? 'rgba(240, 174, 86, 0.34)' : 'rgba(255, 255, 255, 0.08)';
      ctx.fillRect(b.x - b.w * 0.5, b.z - b.d * 0.5, b.w, b.d);
      if (b.isLandmark) {
        ctx.strokeStyle = 'rgba(240, 174, 86, 0.85)';
        ctx.lineWidth = isMini ? 2.2 : 1.8;
        ctx.strokeRect(b.x - b.w * 0.5, b.z - b.d * 0.5, b.w, b.d);
      }
    }

    // City Road Network
    ctx.lineCap = 'butt';
    for (const r of NS_ROADS) {
      const w = getRoadHalfWidth(r) * 2;
      ctx.fillStyle = r.type === 'highway' ? '#3d4654' : '#2c3340';
      ctx.fillRect(r.x - w * 0.5, r.zMin - 20, w, r.zMax - r.zMin + 40);
      if (r.type === 'highway') {
        ctx.strokeStyle = 'rgba(240, 176, 86, 0.35)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(r.x, r.zMin);
        ctx.lineTo(r.x, r.zMax);
        ctx.stroke();
      }
    }
    for (const r of EW_ROADS) {
      const w = getRoadHalfWidth(r) * 2;
      ctx.fillStyle = '#2c3340';
      ctx.fillRect(r.xMin - 20, r.z - w * 0.5, r.xMax - r.xMin + 40, w);
    }

    // Winding Al Hajar / Jebel Jais Mountain Touge Pass Road!
    if (MOUNTAIN_SAMPLES.length > 2) {
      ctx.save();
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#474f5c';
      ctx.lineWidth = MOUNTAIN_ROAD_HALF_WIDTH * 2 + 2;
      ctx.beginPath();
      ctx.moveTo(MOUNTAIN_SAMPLES[0].x, MOUNTAIN_SAMPLES[0].z);
      for (let i = 3; i < MOUNTAIN_SAMPLES.length; i += 3) {
        ctx.lineTo(MOUNTAIN_SAMPLES[i].x, MOUNTAIN_SAMPLES[i].z);
      }
      const lastSample = MOUNTAIN_SAMPLES[MOUNTAIN_SAMPLES.length - 1];
      ctx.lineTo(lastSample.x, lastSample.z);
      ctx.stroke();

      // Double-yellow Touge road centerline accent
      ctx.strokeStyle = 'rgba(240, 180, 62, 0.56)';
      ctx.lineWidth = isMini ? 2.0 : 2.2;
      ctx.stroke();
      ctx.restore();
    }

    // GPS Route Line
    if (routePts && routePts.length >= 2) {
      ctx.save();
      ctx.strokeStyle = '#f29f3d';
      ctx.lineWidth = isMini ? 5.2 : 4.6;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.shadowColor = 'rgba(242, 159, 61, 0.7)';
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.moveTo(routePts[0].x, routePts[0].z);
      for (let i = 1; i < routePts.length; i++) {
        ctx.lineTo(routePts[i].x, routePts[i].z);
      }
      ctx.stroke();
      ctx.restore();
    }

    // Active Race AI Rival Markers
    if (rivals && rivals.length > 0) {
      for (let i = 0; i < rivals.length; i++) {
        const rv = rivals[i];
        ctx.save();
        ctx.fillStyle = '#ff4438';
        ctx.beginPath();
        ctx.arc(rv.x, rv.z, isMini ? 6.2 : 7.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
      }
    }

    // Target / Checkpoint Pin
    if (targetPos) {
      ctx.save();
      ctx.fillStyle = '#f29f3d';
      ctx.beginPath();
      ctx.arc(targetPos.x, targetPos.z, isMini ? 7.5 : 8.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.restore();
    }
  }

  renderMiniMap({ playerX, playerZ, playerYaw, targetPos, compassEl, rivals = null }) {
    const ctx = this.miniCtx;
    const size = this.miniCanvas.width;
    const r = size * 0.5;
    const scale = 0.50; // slightly wider view for high-speed highway & mountain hairpins!

    ctx.clearRect(0, 0, size, size);
    ctx.save();

    // Circular mask
    ctx.beginPath();
    ctx.arc(r, r, r - 2, 0, Math.PI * 2);
    ctx.clip();

    // Dark map base
    ctx.fillStyle = 'rgba(14, 18, 26, 0.86)';
    ctx.fillRect(0, 0, size, size);

    const mapRot = playerYaw - Math.PI;
    ctx.translate(r, r);
    ctx.rotate(mapRot);
    ctx.scale(scale, scale);
    ctx.translate(-playerX, -playerZ);

    const routePts = targetPos ? computeGPSRoute(playerX, playerZ, targetPos.x, targetPos.z) : null;
    this._drawCityLayers(ctx, routePts, targetPos, true, rivals);
    ctx.restore();

    // Crisp player directional arrow pointing UP in center
    ctx.save();
    ctx.translate(r, r);
    ctx.fillStyle = '#f4a24c';
    ctx.strokeStyle = '#11151d';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(7.5, 8);
    ctx.lineTo(0, 4);
    ctx.lineTo(-7.5, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Outer subtle rim
    ctx.beginPath();
    ctx.arc(r, r, r - 1.5, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Position the rotating 'N' compass badge along the circle rim
    if (compassEl) {
      const northAngle = mapRot - Math.PI / 2; // North is -Y when mapRot = 0
      const rad = 64;
      const nx = Math.cos(northAngle) * rad;
      const ny = Math.sin(northAngle) * rad;
      compassEl.style.transform = `translate(${nx.toFixed(1)}px, ${ny.toFixed(1)}px)`;
    }
  }

  renderFullMap({ playerX, playerZ, playerYaw, targetPos, selectedLandmarkId, rivals = null }) {
    const c = this.fullCanvas;
    const rect = c.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(300, Math.floor(rect.width * dpr));
    const h = Math.max(300, Math.floor(rect.height * dpr));
    if (c.width !== w || c.height !== h) {
      c.width = w;
      c.height = h;
    }

    const ctx = this.fullCtx;
    ctx.save();
    ctx.fillStyle = '#0c1018';
    ctx.fillRect(0, 0, w, h);

    const z = this.zoom * dpr;
    ctx.translate(w * 0.5, h * 0.5);
    ctx.scale(z, z);
    ctx.translate(-this.panX, -this.panZ);

    const routePts = targetPos ? computeGPSRoute(playerX, playerZ, targetPos.x, targetPos.z) : null;
    this._drawCityLayers(ctx, routePts, targetPos, false, rivals);

    // Region & Street Name Labels
    ctx.fillStyle = 'rgba(220, 228, 240, 0.52)';
    ctx.font = `600 ${Math.round(13 / this.zoom)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    for (const r of EW_ROADS) {
      ctx.fillText(r.name, 0, r.z - 12);
    }
    ctx.fillStyle = 'rgba(246, 198, 134, 0.48)';
    ctx.font = `800 ${Math.round(18 / this.zoom)}px "Space Grotesk", system-ui, sans-serif`;
    ctx.fillText('AL HAJAR MOUNTAINS · JEBEL JAIS TOUGE', 1180, -30);

    // Landmark Pins + Screen-space De-overlapped Labels
    const placedLabels = [
      // Reserve top-right floating map controls area so labels never draw behind buttons
      { x0: w - 340 * dpr, y0: 0, x1: w, y1: 68 * dpr }
    ];
    const prioritized = [...LANDMARKS].sort((a, b) => {
      if (a.id === selectedLandmarkId) return -1;
      if (b.id === selectedLandmarkId) return 1;
      if (a.type === 'landmark' && b.type !== 'landmark') return -1;
      if (b.type === 'landmark' && a.type !== 'landmark') return 1;
      if (a.type === 'mountain' && b.type !== 'mountain') return -1;
      if (b.type === 'mountain' && a.type !== 'mountain') return 1;
      return 0;
    });

    for (const lm of prioritized) {
      const selected = lm.id === selectedLandmarkId;
      ctx.beginPath();
      ctx.arc(lm.x, lm.z, (selected ? 8 : lm.type === 'mountain' ? 6.5 : 5) / this.zoom, 0, Math.PI * 2);
      ctx.fillStyle = selected ? '#f5a642' : lm.type === 'mountain' ? '#ff9448' : '#d6deeb';
      ctx.fill();
      ctx.strokeStyle = '#0c1018';
      ctx.lineWidth = 2 / this.zoom;
      ctx.stroke();

      if (this.zoom > 0.40 || lm.type === 'landmark' || lm.type === 'mountain' || selected) {
        const sx = w * 0.5 + (lm.x - this.panX) * z;
        const sy = h * 0.5 + (lm.z - this.panZ) * z - 12 * dpr;
        const boxW = (lm.name.length * 6.8 + 14) * dpr;
        const boxH = 16 * dpr;
        const labelRect = { x0: sx - boxW * 0.5, y0: sy - boxH, x1: sx + boxW * 0.5, y1: sy + 4 * dpr };
        const overlaps =
          !selected &&
          placedLabels.some(
            (r) => !(labelRect.x1 < r.x0 || labelRect.x0 > r.x1 || labelRect.y1 < r.y0 || labelRect.y0 > r.y1)
          );
        if (!overlaps) {
          placedLabels.push(labelRect);
          ctx.fillStyle = selected ? '#ffd18c' : lm.type === 'mountain' ? '#ffe0b8' : 'rgba(240, 244, 250, 0.9)';
          ctx.font = `${selected ? 700 : 500} ${Math.round(11 / this.zoom)}px system-ui, sans-serif`;
          ctx.fillText(lm.name, lm.x, lm.z - 11 / this.zoom);
        }
      }
    }

    // Player Marker Arrow
    ctx.save();
    ctx.translate(playerX, playerZ);
    // Heading arrow: yaw = PI -> North (-Y), yaw = 0 -> South (+Y)
    ctx.rotate(Math.PI - playerYaw);
    const s = 1 / this.zoom;
    ctx.scale(s, s);
    ctx.fillStyle = '#f5a642';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -11);
    ctx.lineTo(8, 8);
    ctx.lineTo(0, 4);
    ctx.lineTo(-8, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }
}
