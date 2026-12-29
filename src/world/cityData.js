/**
 * Deterministic UAE / Dubai road network, intersections, landmarks,
 * traffic-light phases, building zones, and Race / Time Trial courses
 * (covering both expanded Dubai AND the Al Hajar / Jebel Jais Mountain Touge Pass).
 *
 * Coordinate system:
 *  - X: West (-X, Arabian Gulf & Jumeirah Beach) to East (+X, Downtown & Al Hajar Mountains)
 *  - Z: North (-Z, Al Garhoud Creek / Emirates Towers) to South (+Z, Dubai Marina / Palm Parkway)
 *  - Right-hand driving (UAE standard):
 *      Heading North (-Z) drives on +X side of road center
 *      Heading South (+Z) drives on -X side of road center
 *      Heading East  (+X) drives on +Z side of road center
 *      Heading West  (-X) drives on -Z side of road center
 */

import {
  MOUNTAIN_SAMPLES,
  SUMMIT_SAMPLE_IDX,
  SUMMIT_POINT,
  findClosestMountainRoad,
  getMountainRouteSlice,
  getGroundHeight,
  getTerrainHeight,
  getTerrainData,
  getSurfaceInfo
} from './mountainRegion.js';

export { getGroundHeight, getTerrainHeight, getTerrainData, getSurfaceInfo };

export const WORLD_BOUNDS = {
  minX: -540,
  maxX: 1800,
  minZ: -960,
  maxZ: 960,
  coastX: -468 // West of this is Jumeirah Beach & Arabian Gulf
};

// North-South avenues (fixed X) — expanded North to Creek Parkway (-840) & South to Palm Gateway (+840)
export const NS_ROADS = [
  {
    id: 'jumeirah-beach-rd',
    name: 'Jumeirah Beach Road',
    arabic: 'شارع شاطئ جميرا',
    x: -420,
    zMin: -840,
    zMax: 840,
    lanesPerDir: 2,
    laneWidth: 3.8,
    medianWidth: 2.2,
    speedLimit: 80,
    type: 'coastal'
  },
  {
    id: 'al-wasl-rd',
    name: 'Al Wasl Road',
    arabic: 'شارع الوصل',
    x: -210,
    zMin: -840,
    zMax: 840,
    lanesPerDir: 2,
    laneWidth: 3.7,
    medianWidth: 1.8,
    speedLimit: 80,
    type: 'avenue'
  },
  {
    id: 'sheikh-zayed-rd',
    name: 'Sheikh Zayed Road (E11)',
    arabic: 'شارع الشيخ زايد',
    x: 0,
    zMin: -900,
    zMax: 900,
    lanesPerDir: 3,
    laneWidth: 4.0,
    medianWidth: 4.4,
    speedLimit: 100,
    type: 'highway'
  },
  {
    id: 'mbr-blvd',
    name: 'Mohammed Bin Rashid Blvd',
    arabic: 'بوليفارد محمد بن راشد',
    x: 210,
    zMin: -840,
    zMax: 840,
    lanesPerDir: 2,
    laneWidth: 3.8,
    medianWidth: 2.6,
    speedLimit: 60,
    type: 'boulevard'
  },
  {
    id: 'al-asayel-st',
    name: 'Al Asayel Street',
    arabic: 'شارع الأصايل',
    x: 420,
    zMin: -840,
    zMax: 840,
    lanesPerDir: 2,
    laneWidth: 3.7,
    medianWidth: 1.8,
    speedLimit: 80,
    type: 'avenue'
  }
];

// East-West cross-streets (fixed Z) — expanded to 8 avenues across the city
export const EW_ROADS = [
  {
    id: 'creek-parkway',
    name: 'Al Garhoud Creek Parkway',
    arabic: 'شارع القرهود',
    z: -840,
    xMin: -420,
    xMax: 420,
    lanesPerDir: 2,
    laneWidth: 3.8,
    medianWidth: 2.2,
    speedLimit: 80,
    type: 'avenue'
  },
  {
    id: 'trade-centre-rd',
    name: 'Trade Centre Road',
    arabic: 'شارع المركز التجاري',
    z: -600,
    xMin: -420,
    xMax: 420,
    lanesPerDir: 2,
    laneWidth: 3.8,
    medianWidth: 2.0,
    speedLimit: 80,
    type: 'avenue'
  },
  {
    id: 'emirates-blvd',
    name: 'Emirates Towers Blvd',
    arabic: 'بوليفارد أبراج الإمارات',
    z: -360,
    xMin: -420,
    xMax: 420,
    lanesPerDir: 2,
    laneWidth: 3.8,
    medianWidth: 2.2,
    speedLimit: 80,
    type: 'boulevard'
  },
  {
    id: 'financial-centre-rd',
    name: 'Financial Centre Road',
    arabic: 'شارع المركز المالي',
    z: -120,
    xMin: -420,
    xMax: 420,
    lanesPerDir: 2,
    laneWidth: 3.8,
    medianWidth: 2.4,
    speedLimit: 80,
    type: 'boulevard'
  },
  {
    id: 'burj-plaza-ave',
    name: 'Burj Khalifa Boulevard',
    arabic: 'بوليفارد برج خليفة',
    z: 120,
    xMin: -420,
    xMax: 420,
    lanesPerDir: 2,
    laneWidth: 3.8,
    medianWidth: 2.2,
    speedLimit: 60,
    type: 'boulevard'
  },
  {
    id: 'al-safa-st',
    name: 'Al Safa Street',
    arabic: 'شارع الصفا',
    z: 360,
    xMin: -420,
    xMax: 420,
    lanesPerDir: 2,
    laneWidth: 3.7,
    medianWidth: 1.8,
    speedLimit: 80,
    type: 'avenue'
  },
  {
    id: 'marina-promenade',
    name: 'Dubai Marina Promenade',
    arabic: 'ممشى دبي مارينا',
    z: 600,
    xMin: -420,
    xMax: 420,
    lanesPerDir: 2,
    laneWidth: 3.8,
    medianWidth: 2.2,
    speedLimit: 60,
    type: 'coastal'
  },
  {
    id: 'palm-gateway-rd',
    name: 'Palm Jumeirah Parkway',
    arabic: 'طريق نخلة جميرا',
    z: 840,
    xMin: -420,
    xMax: 420,
    lanesPerDir: 2,
    laneWidth: 3.8,
    medianWidth: 2.2,
    speedLimit: 80,
    type: 'coastal'
  }
];

export function getRoadHalfWidth(road) {
  return road.lanesPerDir * road.laneWidth + road.medianWidth * 0.5;
}

// Compute all 40 intersections from NS x EW grid
export const INTERSECTIONS = [];
for (const ns of NS_ROADS) {
  for (const ew of EW_ROADS) {
    INTERSECTIONS.push({
      id: `${ns.id}__${ew.id}`,
      x: ns.x,
      z: ew.z,
      nsRoad: ns,
      ewRoad: ew,
      halfW: getRoadHalfWidth(ns),
      halfD: getRoadHalfWidth(ew),
      // Offset phase slightly per intersection so waves of green lights feel natural
      phaseOffset: ((Math.abs(ns.x) + Math.abs(ew.z)) / 210) * 3.5
    });
  }
}

/**
 * Traffic light cycle:
 * 0..10s: NS Green, EW Red
 * 10..12.5s: NS Amber, EW Red
 * 12.5..13.5s: All Red clearance
 * 13.5..23.5s: EW Green, NS Red
 * 23.5..26s: EW Amber, NS Red
 * 26..27s: All Red clearance
 */
export const SIGNAL_CYCLE = 27.0;

export function getSignalState(intersection, timeSec) {
  const t = ((timeSec + intersection.phaseOffset) % SIGNAL_CYCLE + SIGNAL_CYCLE) % SIGNAL_CYCLE;
  if (t < 10.0) return { ns: 'green', ew: 'red' };
  if (t < 12.5) return { ns: 'amber', ew: 'red' };
  if (t < 13.5) return { ns: 'red', ew: 'red' };
  if (t < 23.5) return { ns: 'red', ew: 'green' };
  if (t < 26.0) return { ns: 'red', ew: 'amber' };
  return { ns: 'red', ew: 'red' };
}

// Iconic UAE landmarks & GPS destinations (Dubai + Al Hajar Mountain Region)
export const LANDMARKS = [
  {
    id: 'burj-khalifa',
    name: 'Burj Khalifa',
    district: 'Downtown Dubai',
    x: 315,
    z: 0,
    driveX: 210,
    driveZ: 0,
    type: 'landmark',
    description: '828 m supertall spire dominating Downtown Dubai'
  },
  {
    id: 'sheikh-zayed-salik',
    name: 'Salik Toll Gate — Al Safa',
    district: 'Sheikh Zayed Road (E11)',
    x: 0,
    z: 240,
    driveX: 0,
    driveZ: 240,
    type: 'highway',
    description: 'Iconic electronic toll gantry on Sheikh Zayed Road'
  },
  {
    id: 'museum-future',
    name: 'Museum of the Future',
    district: 'Trade Centre',
    x: -105,
    z: -480,
    driveX: 0,
    driveZ: -480,
    type: 'landmark',
    description: 'Sculptural silver calligraphy torus overlooking E11'
  },
  {
    id: 'emirates-towers',
    name: 'Emirates Towers',
    district: 'DIFC',
    x: 105,
    z: -480,
    driveX: 0,
    driveZ: -360,
    type: 'landmark',
    description: 'Twin triangular skyscraper icons of Dubai'
  },
  {
    id: 'jumeirah-corniche',
    name: 'Jumeirah Corniche',
    district: 'Jumeirah Beach',
    x: -445,
    z: 0,
    driveX: -420,
    driveZ: 0,
    type: 'waterfront',
    description: 'Palm-lined Arabian Gulf sunset promenade'
  },
  {
    id: 'kite-beach',
    name: 'Kite Beach Shoreline',
    district: 'Umm Suqeim',
    x: -445,
    z: 360,
    driveX: -420,
    driveZ: 360,
    type: 'waterfront',
    description: 'Golden sand waterfront and coastal boulevard'
  },
  {
    id: 'la-mer',
    name: 'La Mer Waterfront',
    district: 'Jumeirah 1',
    x: -445,
    z: -360,
    driveX: -420,
    driveZ: -360,
    type: 'waterfront',
    description: 'Beachside dining and northern palm corniche'
  },
  {
    id: 'dubai-marina',
    name: 'Dubai Marina Promenade',
    district: 'Dubai Marina',
    x: -210,
    z: 600,
    driveX: -210,
    driveZ: 600,
    type: 'district',
    description: 'High-rise waterfront strip in southern Dubai'
  },
  {
    id: 'difc-gate',
    name: 'DIFC Financial Plaza',
    district: 'DIFC',
    x: 105,
    z: -240,
    driveX: 210,
    driveZ: -120,
    type: 'district',
    description: 'Glass-tower financial corridor along Financial Centre Rd'
  },
  {
    id: 'downtown-fountain',
    name: 'Downtown Boulevard Plaza',
    district: 'Downtown Dubai',
    x: 210,
    z: 120,
    driveX: 210,
    driveZ: 120,
    type: 'district',
    description: 'Palm-fringed luxury boulevard beneath Burj Khalifa'
  },
  {
    id: 'al-wasl-square',
    name: 'Al Wasl Square',
    district: 'Al Wasl',
    x: -210,
    z: -120,
    driveX: -210,
    driveZ: -120,
    type: 'district',
    description: 'Modern urban intersection between Jumeirah and E11'
  },
  {
    id: 'city-walk',
    name: 'City Walk Quarter',
    district: 'Al Wasl',
    x: -105,
    z: 0,
    driveX: -210,
    driveZ: 120,
    type: 'district',
    description: 'Open-air contemporary retail & café avenue'
  },
  {
    id: 'business-bay',
    name: 'Business Bay Towers',
    district: 'Business Bay',
    x: 315,
    z: 360,
    driveX: 210,
    driveZ: 360,
    type: 'district',
    description: 'Dense illuminated skyscraper cluster south of Downtown'
  },
  {
    id: 'world-trade-centre',
    name: 'World Trade Centre Roundabout',
    district: 'Trade Centre',
    x: 0,
    z: -600,
    driveX: 0,
    driveZ: -600,
    type: 'highway',
    description: 'Northern gateway to Sheikh Zayed Road'
  },
  {
    id: 'al-safa-park',
    name: 'Safa Oasis Promenade',
    district: 'Al Safa',
    x: -105,
    z: 240,
    driveX: -210,
    driveZ: 360,
    type: 'district',
    description: 'Leafy palm parklands adjacent to Al Safa Street'
  },
  {
    id: 'jebel-ali-gateway',
    name: 'E11 South Gateway',
    district: 'Marina / Jebel Ali',
    x: 0,
    z: 840,
    driveX: 6.2,
    driveZ: 840,
    type: 'highway',
    description: 'Southern 6-lane Sheikh Zayed Road interchange'
  },
  {
    id: 'creek-harbour',
    name: 'Dubai Creek Parkway',
    district: 'Al Garhoud North',
    x: 210,
    z: -840,
    driveX: 210,
    driveZ: -840,
    type: 'district',
    description: 'Northern gateway avenue overlooking the skyline'
  },
  {
    id: 'palm-gateway',
    name: 'Palm Jumeirah Coast',
    district: 'Jumeirah South',
    x: -445,
    z: 840,
    driveX: -420,
    driveZ: 840,
    type: 'waterfront',
    description: 'Southern palm-lined Arabian Gulf promenade'
  },
  {
    id: 'jebel-jais-foothills',
    name: 'Jebel Jais Foothills Gate',
    district: 'Al Hajar Mountains',
    x: 640,
    z: 150,
    driveX: 640,
    driveZ: 150,
    type: 'mountain',
    description: 'Southern entrance to the winding Al Hajar Mountain Touge Pass'
  },
  {
    id: 'south-canyon-hairpins',
    name: 'South Canyon Hairpins',
    district: 'Al Hajar Touge',
    x: 840,
    z: 790,
    driveX: 840,
    driveZ: 790,
    type: 'mountain',
    description: 'Wide sweeping canyon switchbacks ideal for drifting'
  },
  {
    id: 'eagles-ridge',
    name: "Eagle's Ridge Switchbacks",
    district: 'Al Hajar Touge',
    x: 1030,
    z: 320,
    driveX: 1030,
    driveZ: 320,
    type: 'mountain',
    description: 'High-elevation cliffside hairpins above the rocky gorge'
  },
  {
    id: 'jebel-jais-summit',
    name: 'Jebel Jais Summit (148m)',
    district: 'Al Hajar Summit',
    x: Math.round(SUMMIT_POINT.x),
    z: Math.round(SUMMIT_POINT.z),
    driveX: SUMMIT_POINT.x,
    driveZ: SUMMIT_POINT.z,
    type: 'mountain',
    description: 'Highest peak overlook with panoramic views of Dubai & Burj Khalifa'
  },
  {
    id: 'north-canyon-touge',
    name: 'North Canyon Downhill',
    district: 'Al Hajar Touge',
    x: 1360,
    z: -690,
    driveX: 1360,
    driveZ: -690,
    type: 'mountain',
    description: 'Fast technical downhill touge gorge returning to Emirates Towers'
  }
];

// Helper to sample checkpoints evenly along a mountain spline slice
function buildMountainCheckpoints(startIdx, endIdx, count, labels = []) {
  const cps = [];
  for (let i = 1; i <= count; i++) {
    const frac = i / count;
    const sIdx = Math.round(startIdx + (endIdx - startIdx) * frac);
    const s = MOUNTAIN_SAMPLES[Math.max(0, Math.min(MOUNTAIN_SAMPLES.length - 1, sIdx))];
    cps.push({
      x: s.x,
      y: s.y,
      z: s.z,
      label: labels[i - 1] || (i === count ? 'Finish' : `Sector ${i}`)
    });
  }
  return cps;
}

const UPHILL_START_IDX = 22; // Foothills Arch Gate
const DOWNHILL_END_IDX = MOUNTAIN_SAMPLES.length - 24; // North Foothills Exit

// Full Race & Touge Championship Catalog (Mountain Touge + Dubai Street Races with AI Rivals!)
export const RACES = [
  {
    id: 'touge-uphill',
    category: 'touge',
    badge: 'TOUGE UPHILL · 1v1',
    name: 'Jebel Jais Uphill Touge',
    subtitle: 'Climb 148m through South Canyon switchbacks to the Summit',
    rivals: [
      { name: 'RASHID · R35 GT', color: 0xf4f5f7, accent: 0xd82028, kind: 'coupe', baseSpeed: 42, skill: 0.94 }
    ],
    startPos: {
      x: MOUNTAIN_SAMPLES[UPHILL_START_IDX].x,
      y: MOUNTAIN_SAMPLES[UPHILL_START_IDX].y,
      z: MOUNTAIN_SAMPLES[UPHILL_START_IDX].z,
      yaw: MOUNTAIN_SAMPLES[UPHILL_START_IDX].yaw
    },
    checkpoints: buildMountainCheckpoints(UPHILL_START_IDX, SUMMIT_SAMPLE_IDX, 10, [
      'Canyon Sweeper',
      'Hairpin 1 Entry',
      'South Rim Bend',
      'South Straight',
      'East Cliff Hairpin',
      'Mid-Canyon Terrace',
      "Eagle's Turn",
      "Eagle's Ridge",
      'Summit Approach',
      'Jebel Jais Summit Finish'
    ]),
    aiPath: getMountainRouteSlice(UPHILL_START_IDX, SUMMIT_SAMPLE_IDX + 4, 2)
  },
  {
    id: 'touge-downhill',
    category: 'touge',
    badge: 'TOUGE DOWNHILL · 1v1',
    name: 'Al Hajar Downhill Touge',
    subtitle: 'High-speed gravity plunge from the 148m Summit through North Gorge',
    rivals: [
      { name: 'TARIQ · TOUGE SPEC', color: 0xffd028, accent: 0x181a20, kind: 'coupe', baseSpeed: 45, skill: 0.96 }
    ],
    startPos: {
      x: MOUNTAIN_SAMPLES[SUMMIT_SAMPLE_IDX].x,
      y: MOUNTAIN_SAMPLES[SUMMIT_SAMPLE_IDX].y,
      z: MOUNTAIN_SAMPLES[SUMMIT_SAMPLE_IDX].z,
      yaw: MOUNTAIN_SAMPLES[SUMMIT_SAMPLE_IDX].yaw
    },
    checkpoints: buildMountainCheckpoints(SUMMIT_SAMPLE_IDX, DOWNHILL_END_IDX, 10, [
      'North Ridge Plunge',
      'High Canyon Kink',
      'Inward Gorge Hairpin',
      'Gorge S-Bend',
      'North Switchback',
      'Canyon Straight',
      'Far North Hairpin',
      'North Rim Blast',
      'Lower Canyon Esses',
      'North Foothills Finish'
    ]),
    aiPath: getMountainRouteSlice(SUMMIT_SAMPLE_IDX, DOWNHILL_END_IDX + 4, 2)
  },
  {
    id: 'touge-reverse-downhill',
    category: 'touge',
    badge: 'TOUGE REVERSE · 1v1',
    name: 'South Canyon Reverse Downhill',
    subtitle: 'Reverse downhill drift duel from Summit down the South switchbacks',
    rivals: [
      { name: 'KHALID · DRIFT KING', color: 0x1a9cff, accent: 0x0d121a, kind: 'coupe', baseSpeed: 44, skill: 0.95 }
    ],
    startPos: {
      x: MOUNTAIN_SAMPLES[SUMMIT_SAMPLE_IDX].x,
      y: MOUNTAIN_SAMPLES[SUMMIT_SAMPLE_IDX].y,
      z: MOUNTAIN_SAMPLES[SUMMIT_SAMPLE_IDX].z,
      yaw: Math.atan2(-MOUNTAIN_SAMPLES[SUMMIT_SAMPLE_IDX].tx, -MOUNTAIN_SAMPLES[SUMMIT_SAMPLE_IDX].tz)
    },
    checkpoints: buildMountainCheckpoints(SUMMIT_SAMPLE_IDX, UPHILL_START_IDX, 10, [
      'Summit Drop',
      'High Cliff Dive',
      "Eagle's Ridge",
      "Eagle's Hairpin",
      'Canyon Terrace',
      'East Cliff Plunge',
      'South Rim Blast',
      'South Hairpin',
      'Foothills Sweeper',
      'Foothills Gate Finish'
    ]),
    aiPath: getMountainRouteSlice(SUMMIT_SAMPLE_IDX, UPHILL_START_IDX - 4, 2)
  },
  {
    id: 'touge-championship',
    category: 'touge',
    badge: 'FULL MOUNTAIN · 4 CARS',
    name: 'Al Hajar Full Pass Championship',
    subtitle: 'Complete 5.6 km Uphill + Summit + Downhill mountain pass battle',
    rivals: [
      { name: 'RASHID · R35 GT', color: 0xf4f5f7, accent: 0xd82028, kind: 'coupe', baseSpeed: 44, skill: 0.96 },
      { name: 'OMAR · PATROL V8', color: 0x1d2330, accent: 0xf0a147, kind: 'suv', baseSpeed: 41, skill: 0.90 },
      { name: 'LAYLA · APEX GT', color: 0x22c87a, accent: 0x11151d, kind: 'coupe', baseSpeed: 43, skill: 0.93 }
    ],
    startPos: {
      x: MOUNTAIN_SAMPLES[UPHILL_START_IDX].x,
      y: MOUNTAIN_SAMPLES[UPHILL_START_IDX].y,
      z: MOUNTAIN_SAMPLES[UPHILL_START_IDX].z,
      yaw: MOUNTAIN_SAMPLES[UPHILL_START_IDX].yaw
    },
    checkpoints: buildMountainCheckpoints(UPHILL_START_IDX, DOWNHILL_END_IDX, 16, [
      'Canyon Entry',
      'Hairpin 1',
      'South Rim',
      'Hairpin 2',
      "Eagle's Turn",
      "Eagle's Ridge",
      'Final Climb',
      'Jebel Jais Summit (148m)',
      'North Ridge',
      'Inward Gorge',
      'North Switchback',
      'Canyon Straight',
      'Far North Hairpin',
      'North Rim',
      'Lower Esses',
      'North Gate Finish'
    ]),
    aiPath: getMountainRouteSlice(UPHILL_START_IDX, DOWNHILL_END_IDX + 4, 2)
  },
  {
    id: 'city-to-summit',
    category: 'touge',
    badge: 'GRAND RUN · 4 CARS',
    name: 'Dubai to Jebel Jais Grand Run',
    subtitle: 'From Burj Khalifa Boulevard out into the desert & up to the 148m Summit',
    rivals: [
      { name: 'SAEED · DESERT GT', color: 0xe68a2e, accent: 0x14171f, kind: 'coupe', baseSpeed: 45, skill: 0.95 },
      { name: 'ZAYED · BLACK SPEC', color: 0x161922, accent: 0x38c2ff, kind: 'suv', baseSpeed: 42, skill: 0.90 },
      { name: 'NOUR · PEARL GT', color: 0xebe8e0, accent: 0xb01b22, kind: 'coupe', baseSpeed: 43, skill: 0.92 }
    ],
    startPos: { x: 60, y: 0, z: 124, yaw: Math.PI * 0.5 },
    checkpoints: [
      { x: 210, y: 0, z: 124, label: 'Burj Plaza' },
      { x: 420, y: 0, z: 120, label: 'Al Asayel Gate' },
      ...buildMountainCheckpoints(UPHILL_START_IDX, SUMMIT_SAMPLE_IDX, 9, [
        'Foothills Arch',
        'Hairpin 1',
        'South Rim',
        'Hairpin 2',
        'Mid Terrace',
        "Eagle's Turn",
        "Eagle's Ridge",
        'Final Ascent',
        'Jebel Jais Summit Finish'
      ])
    ],
    aiPath: [
      { x: 60, y: 0, z: 124, yaw: Math.PI * 0.5 },
      { x: 210, y: 0, z: 124, yaw: Math.PI * 0.5 },
      { x: 340, y: 0, z: 122, yaw: Math.PI * 0.5 },
      ...getMountainRouteSlice(0, SUMMIT_SAMPLE_IDX + 4, 2)
    ]
  },
  {
    id: 'sheikh-zayed-sprint',
    category: 'street',
    badge: 'HIGHWAY · 4 CARS',
    name: 'Sheikh Zayed Expressway Race',
    subtitle: '250 km/h E11 highway blast from Marina through Salik to Creek Parkway',
    rivals: [
      { name: 'HAMDAN · SUPER GT', color: 0xf0f2f5, accent: 0x2088ff, kind: 'coupe', baseSpeed: 54, skill: 0.95 },
      { name: 'FAISAL · E11 SPEC', color: 0x20242c, accent: 0xff3b2f, kind: 'coupe', baseSpeed: 51, skill: 0.91 },
      { name: 'MAJID · GULF SUV', color: 0xc5b296, accent: 0x161920, kind: 'suv', baseSpeed: 48, skill: 0.88 }
    ],
    startPos: { x: 6.2, y: 0, z: 760, yaw: Math.PI },
    checkpoints: [
      { x: 6.2, y: 0, z: 480, label: 'Marina Exit' },
      { x: 6.2, y: 0, z: 240, label: 'Salik Toll Gate' },
      { x: 6.2, y: 0, z: -120, label: 'Financial Centre' },
      { x: 6.2, y: 0, z: -480, label: 'Emirates Towers' },
      { x: 6.2, y: 0, z: -840, label: 'Creek Turn' },
      { x: 214, y: 0, z: -840, label: 'Creek Parkway Finish' }
    ]
  },
  {
    id: 'downtown-circuit',
    category: 'street',
    badge: 'STREET · 4 CARS',
    name: 'Downtown Burj Circuit',
    subtitle: 'Fast technical 90° street corners around Burj Khalifa & DIFC',
    rivals: [
      { name: 'LAYLA · APEX GT', color: 0x22c87a, accent: 0x11151d, kind: 'coupe', baseSpeed: 45, skill: 0.94 },
      { name: 'OMAR · PATROL V8', color: 0x1d2330, accent: 0xf0a147, kind: 'suv', baseSpeed: 42, skill: 0.89 },
      { name: 'TARIQ · YELLOW GT', color: 0xffd028, accent: 0x14171d, kind: 'coupe', baseSpeed: 44, skill: 0.92 }
    ],
    startPos: { x: 214, y: 0, z: 320, yaw: Math.PI },
    checkpoints: [
      { x: 214, y: 0, z: 0, label: 'Burj Khalifa Plaza' },
      { x: 214, y: 0, z: -360, label: 'Emirates Blvd' },
      { x: 420, y: 0, z: -360, label: 'Al Asayel Corner' },
      { x: 414, y: 0, z: 120, label: 'Mountain Gateway' },
      { x: 210, y: 0, z: 120, label: 'Downtown Finish' }
    ]
  },
  {
    id: 'jumeirah-corniche',
    category: 'street',
    badge: 'COASTAL · 4 CARS',
    name: 'Jumeirah Corniche Run',
    subtitle: 'Full-length Arabian Gulf coastal race from Palm Parkway to Creek',
    rivals: [
      { name: 'KHALID · BLUE GT', color: 0x1a9cff, accent: 0xffffff, kind: 'coupe', baseSpeed: 47, skill: 0.93 },
      { name: 'NOUR · PEARL GT', color: 0xebe8e0, accent: 0xb01b22, kind: 'coupe', baseSpeed: 45, skill: 0.90 },
      { name: 'MAJID · GULF SUV', color: 0xc5b296, accent: 0x161920, kind: 'suv', baseSpeed: 43, skill: 0.87 }
    ],
    startPos: { x: -414, y: 0, z: 780, yaw: Math.PI },
    checkpoints: [
      { x: -414, y: 0, z: 360, label: 'Kite Beach' },
      { x: -414, y: 0, z: 0, label: 'Jumeirah Corniche' },
      { x: -414, y: 0, z: -360, label: 'La Mer' },
      { x: -414, y: 0, z: -840, label: 'North Coast Bend' },
      { x: -210, y: 0, z: -840, label: 'Creek Coast Finish' }
    ]
  }
];

export const TIME_TRIALS = RACES;

/**
 * Resolve current street or mountain pass name, Arabic label, speed limit, elevation & region
 * from any world (x, z) coordinate.
 */
export function getStreetInfo(x, z) {
  if (x > 460) {
    const near = findClosestMountainRoad(x, z);
    const elev = near ? Math.round(near.y) : Math.round(getGroundHeight(x, z));
    if (near && Math.abs(near.idx - SUMMIT_SAMPLE_IDX) < 35) {
      return {
        name: `Jebel Jais Summit (${elev}m)`,
        arabic: 'قمة جبل جيس',
        speedLimit: 80,
        distance: near.dist,
        elevation: elev,
        region: 'mountain'
      };
    }
    const isSouth = z >= -80;
    return {
      name: isSouth ? `Jebel Jais Uphill Touge (${elev}m)` : `Al Hajar Canyon Touge (${elev}m)`,
      arabic: 'ممر جبل جيس الجبلي',
      speedLimit: 80,
      distance: near ? near.dist : 99,
      elevation: elev,
      region: 'mountain'
    };
  }

  let bestDist = Infinity;
  let bestRoad = NS_ROADS[2]; // Sheikh Zayed Rd fallback

  for (const r of NS_ROADS) {
    if (z >= r.zMin - 40 && z <= r.zMax + 40) {
      const d = Math.abs(x - r.x);
      if (d < bestDist) {
        bestDist = d;
        bestRoad = r;
      }
    }
  }
  for (const r of EW_ROADS) {
    if (x >= r.xMin - 40 && x <= r.xMax + 40) {
      const d = Math.abs(z - r.z);
      if (d < bestDist) {
        bestDist = d;
        bestRoad = r;
      }
    }
  }
  return {
    name: bestRoad.name,
    arabic: bestRoad.arabic,
    speedLimit: bestRoad.speedLimit,
    distance: bestDist,
    elevation: 0,
    region: 'city'
  };
}

/**
 * Compute road-aligned GPS waypoints from (x1, z1) to (x2, z2) across BOTH Dubai & Mountain Pass!
 */
export function computeGPSRoute(x1, z1, x2, z2) {
  const inMtn1 = x1 > 460;
  const inMtn2 = x2 > 460;

  // Both points inside the mountain region -> trace the mountain touge spline directly!
  if (inMtn1 && inMtn2) {
    const n1 = findClosestMountainRoad(x1, z1);
    const n2 = findClosestMountainRoad(x2, z2);
    if (n1 && n2) {
      const slice = getMountainRouteSlice(n1.idx, n2.idx, 6);
      return [{ x: x1, z: z1 }, ...slice.map((p) => ({ x: p.x, z: p.z })), { x: x2, z: z2 }];
    }
  }

  const cityRoute = (ax, az, bx, bz) => {
    const nearestNS = (x) =>
      NS_ROADS.reduce((best, r) => (Math.abs(r.x - x) < Math.abs(best.x - x) ? r : best), NS_ROADS[0]).x;
    const nearestEW = (z) =>
      EW_ROADS.reduce((best, r) => (Math.abs(r.z - z) < Math.abs(best.z - z) ? r : best), EW_ROADS[0]).z;
    const sx = nearestNS(ax);
    const sz = nearestEW(az);
    const tx = nearestNS(bx);
    const tz = nearestEW(bz);
    const pts = [{ x: ax, z: az }];
    if (Math.abs(ax - sx) < Math.abs(az - sz)) {
      pts.push({ x: sx, z: az }, { x: sx, z: tz }, { x: tx, z: tz });
    } else {
      pts.push({ x: ax, z: sz }, { x: tx, z: sz }, { x: tx, z: tz });
    }
    pts.push({ x: bx, z: bz });
    return pts;
  };

  // City -> Mountain
  if (!inMtn1 && inMtn2) {
    const n2 = findClosestMountainRoad(x2, z2);
    if (n2) {
      const useSouth = n2.idx <= SUMMIT_SAMPLE_IDX + 40;
      const entryX = 420;
      const entryZ = useSouth ? 120 : -360;
      const entryIdx = useSouth ? 0 : MOUNTAIN_SAMPLES.length - 1;
      const mPts = getMountainRouteSlice(entryIdx, n2.idx, 6).map((p) => ({ x: p.x, z: p.z }));
      return [...cityRoute(x1, z1, entryX, entryZ), ...mPts, { x: x2, z: z2 }];
    }
  }

  // Mountain -> City
  if (inMtn1 && !inMtn2) {
    const n1 = findClosestMountainRoad(x1, z1);
    if (n1) {
      const useSouth = n1.idx <= SUMMIT_SAMPLE_IDX;
      const exitX = 420;
      const exitZ = useSouth ? 120 : -360;
      const exitIdx = useSouth ? 0 : MOUNTAIN_SAMPLES.length - 1;
      const mPts = getMountainRouteSlice(n1.idx, exitIdx, 6).map((p) => ({ x: p.x, z: p.z }));
      return [{ x: x1, z: z1 }, ...mPts, ...cityRoute(exitX, exitZ, x2, z2)];
    }
  }

  return cityRoute(x1, z1, x2, z2);
}

/**
 * Snap an arbitrary position to the nearest valid right-hand driving lane & heading (city OR mountain!).
 */
export function findNearestRoadSnap(x, z) {
  if (x > 460) {
    const near = findClosestMountainRoad(x, z);
    if (near) {
      return {
        dist: near.dist,
        x: near.x,
        y: near.y,
        z: near.z,
        yaw: near.yaw
      };
    }
    // Off-road mountain fallback: scan spline so Reset (R) always puts player back on touge asphalt
    let bestSample = MOUNTAIN_SAMPLES[0];
    let bestDistSq = Infinity;
    for (let i = 0; i < MOUNTAIN_SAMPLES.length; i += 3) {
      const s = MOUNTAIN_SAMPLES[i];
      const dSq = (s.x - x) * (s.x - x) + (s.z - z) * (s.z - z);
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestSample = s;
      }
    }
    return {
      dist: Math.sqrt(bestDistSq),
      x: bestSample.x,
      y: bestSample.y,
      z: bestSample.z,
      yaw: bestSample.yaw
    };
  }

  let best = { dist: Infinity, x: 6.2, y: 0, z: 280, yaw: Math.PI };

  for (const r of NS_ROADS) {
    const cz = Math.max(r.zMin + 20, Math.min(r.zMax - 20, z));
    const d = Math.hypot(x - r.x, z - cz);
    if (d < best.dist) {
      const goNorth = x >= r.x;
      const laneOffset = r.medianWidth * 0.5 + r.laneWidth * 0.5;
      best = {
        dist: d,
        x: r.x + (goNorth ? laneOffset : -laneOffset),
        y: 0,
        z: cz,
        yaw: goNorth ? Math.PI : 0
      };
    }
  }
  for (const r of EW_ROADS) {
    const cx = Math.max(r.xMin + 20, Math.min(r.xMax - 20, x));
    const d = Math.hypot(x - cx, z - r.z);
    if (d < best.dist) {
      const goEast = z >= r.z;
      const laneOffset = r.medianWidth * 0.5 + r.laneWidth * 0.5;
      best = {
        dist: d,
        x: cx,
        y: 0,
        z: r.z + (goEast ? laneOffset : -laneOffset),
        yaw: goEast ? Math.PI * 0.5 : -Math.PI * 0.5
      };
    }
  }
  return best;
}

// Default starting spawn on Sheikh Zayed Road looking North toward Burj Khalifa & Emirates Towers!
export const DEFAULT_SPAWN = {
  x: 6.2,
  y: 0,
  z: 300,
  yaw: Math.PI // Facing North (-Z) straight down the Sheikh Zayed skyscraper canyon
};
