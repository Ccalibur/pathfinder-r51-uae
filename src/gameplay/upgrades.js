/**
 * Performance Upgrades, AED Economy & Visual Customization System
 * 2007 Nissan Pathfinder R51 SE — Black Box NFS-Style Garage & Tuning Architecture
 *
 * Pure ES module with zero DOM/Three.js dependencies so it runs identically
 * in browser runtime (Vite/Three.js) AND headless Node.js physics/AI benchmarks.
 */

export const STORAGE_KEY = 'pathfinder_uae_garage_v1';
export const STARTING_BALANCE = 25000;
export const MAX_HISTORY_ENTRIES = 60;

// =========================================================================
// AED DIRHAM ECONOMY REWARD CONSTANTS (shared by @race-ai & @integrator)
// =========================================================================

export const AED_REWARDS = Object.freeze({
  race: Object.freeze({
    easy: Object.freeze({ 1: 12000, 2: 7500, 3: 4500, 4: 2500 }),
    medium: Object.freeze({ 1: 18000, 2: 11000, 3: 6500, 4: 3500 }),
    hard: Object.freeze({ 1: 25000, 2: 15000, 3: 9000, 4: 5000 })
  }),
  timeTrial: Object.freeze({
    completion: 6500,
    newRecordBonus: 4000
  }),
  raceNewRecordBonus: 4000,
  drift: Object.freeze({
    minDurationSec: 0.85,
    minSpeedKmh: 38,
    minAngleDeg: 14,
    baseBonus: 250,
    perSecond: 420,
    maxComboMult: 4,
    maxSinglePayout: 3500,
    cooldownSec: 1.5
  }),
  nearMiss: Object.freeze({
    minSpeedKmh: 85,
    highSpeedKmh: 160,
    maxDistanceM: 4.4,
    baseBonus: 300,
    highSpeedBonus: 650,
    comboWindowSec: 4.5,
    maxComboMult: 5
  }),
  topSpeedBurst: Object.freeze({
    thresholdKmh: 215,
    bonus: 500,
    cooldownSec: 20
  })
});

// Alias for convenient importing
export const REWARD_CONFIG = AED_REWARDS;

/**
 * Pure helper to compute deterministic AED payouts for Races and Time Trials.
 * @param {object} opts
 * @param {'race'|'timeTrial'} [opts.mode='race']
 * @param {'easy'|'medium'|'hard'} [opts.difficulty='medium']
 * @param {number} [opts.placement=1] 1-based finish position (for races)
 * @param {boolean} [opts.isNewBest=false]
 * @returns {{ baseReward: number, recordBonus: number, totalReward: number, breakdown: string }}
 */
export function calculateRaceReward({
  mode = 'race',
  difficulty = 'medium',
  placement = 1,
  isNewBest = false
} = {}) {
  const diffKey = AED_REWARDS.race[difficulty] ? difficulty : 'medium';
  let baseReward = 0;
  let recordBonus = 0;

  if (mode === 'timeTrial') {
    baseReward = AED_REWARDS.timeTrial.completion;
    recordBonus = isNewBest ? AED_REWARDS.timeTrial.newRecordBonus : 0;
  } else {
    const table = AED_REWARDS.race[diffKey];
    const pos = Math.max(1, Math.min(4, Math.floor(Number(placement) || 4)));
    baseReward = table[pos] ?? table[4];
    recordBonus = isNewBest ? AED_REWARDS.raceNewRecordBonus : 0;
  }

  const totalReward = baseReward + recordBonus;
  const breakdown =
    recordBonus > 0
      ? `${formatAED(baseReward)} + ${formatAED(recordBonus)} Record Bonus`
      : formatAED(baseReward);

  return { baseReward, recordBonus, totalReward, breakdown };
}

/**
 * Format numeric Dirham values cleanly (e.g. 25000 -> "25,000 AED").
 */
export function formatAED(amount) {
  const n = Math.round(Number(amount) || 0);
  return `${n.toLocaleString('en-US')} AED`;
}

// =========================================================================
// PERFORMANCE UPGRADE CATALOG (6 Categories x 4 Tiers: 0=Stock .. 3=Pro)
// =========================================================================

export const UPGRADE_CATEGORIES = Object.freeze([
  'engine',
  'tires',
  'suspension',
  'brakes',
  'transmission',
  'nitrous'
]);

export const UPGRADE_CATALOG = Object.freeze({
  engine: Object.freeze({
    id: 'engine',
    name: 'Engine & Forced Induction',
    shortName: 'Engine',
    description: 'Boost 4.0L VQ40DE output from 400 hp NA up to a screaming 590 hp Twin-Screw Supercharger.',
    tiers: Object.freeze([
      Object.freeze({
        tier: 0,
        stage: 'Stock',
        name: 'Stock 4.0L VQ40DE',
        price: 0,
        description: 'Factory tuned 400 hp naturally aspirated V6.',
        hp: 400,
        powerMult: 1.0,
        torqueMult: 1.0,
        topSpeedBonusMs: 0,
        piBonus: 0,
        supercharger: false
      }),
      Object.freeze({
        tier: 1,
        stage: 'Street',
        name: 'Street Intake & Headers',
        price: 6000,
        description: 'High-flow cold-air intake & stainless equal-length headers (445 hp).',
        hp: 445,
        powerMult: 1.1125,
        torqueMult: 1.09,
        topSpeedBonusMs: 3.5,
        piBonus: 42,
        supercharger: false
      }),
      Object.freeze({
        tier: 2,
        stage: 'Sport',
        name: 'Sport Cams & ECU Tune',
        price: 14500,
        description: 'High-lift camshafts, ported plenum & custom Dubai dyno remap (505 hp).',
        hp: 505,
        powerMult: 1.2625,
        torqueMult: 1.21,
        topSpeedBonusMs: 7.5,
        piBonus: 92,
        supercharger: false
      }),
      Object.freeze({
        tier: 3,
        stage: 'Pro',
        name: 'Pro Twin-Screw Supercharger',
        price: 28000,
        description: 'Forced-induction twin-screw supercharger with signature whine (590 hp!).',
        hp: 590,
        powerMult: 1.475,
        torqueMult: 1.38,
        topSpeedBonusMs: 13.0,
        piBonus: 150,
        supercharger: true
      })
    ])
  }),

  tires: Object.freeze({
    id: 'tires',
    name: 'Tires & Compound',
    shortName: 'Tires',
    description: 'Increase lateral cornering grip, launch traction, braking bite & drift predictability.',
    tiers: Object.freeze([
      Object.freeze({
        tier: 0,
        stage: 'Stock',
        name: 'Stock All-Terrain',
        price: 0,
        description: 'Factory Dubai highway & desert A/T compound.',
        gripMult: 1.0,
        driftControlMult: 1.0,
        brakeBonus: 0,
        piBonus: 0
      }),
      Object.freeze({
        tier: 1,
        stage: 'Street',
        name: 'Street Performance',
        price: 4500,
        description: 'High-silica asymmetric street rubber for cleaner apexes.',
        gripMult: 1.09,
        driftControlMult: 1.08,
        brakeBonus: 0.04,
        piBonus: 24
      }),
      Object.freeze({
        tier: 2,
        stage: 'Sport',
        name: 'Semi-Slick Sport',
        price: 11500,
        description: 'Directional semi-slick compound built for Jebel Jais mountain hairpins.',
        gripMult: 1.18,
        driftControlMult: 1.16,
        brakeBonus: 0.08,
        piBonus: 52
      }),
      Object.freeze({
        tier: 3,
        stage: 'Pro',
        name: 'Pro Track / Drift Compound',
        price: 22000,
        description: 'Motorsport R-compound delivering razor bite & buttery sustained powerslides.',
        gripMult: 1.27,
        driftControlMult: 1.26,
        brakeBonus: 0.12,
        piBonus: 84
      })
    ])
  }),

  suspension: Object.freeze({
    id: 'suspension',
    name: 'Suspension & Stance',
    shortName: 'Suspension',
    description: 'Lower the R51 ride height visually & physically while sharpening body roll and steering response.',
    tiers: Object.freeze([
      Object.freeze({
        tier: 0,
        stage: 'Stock',
        name: 'Stock 4x4 Suspension',
        price: 0,
        description: 'Factory 4x4 ride height (0 mm) with plush SUV travel.',
        rideHeightOffsetM: 0.0,
        rollStiffMult: 1.0,
        steerRespMult: 1.0,
        gripBonus: 0,
        piBonus: 0
      }),
      Object.freeze({
        tier: 1,
        stage: 'Street',
        name: 'Sport Lowering Springs',
        price: 5000,
        description: 'Progressive street lowering springs (-28 mm stance) cut body roll.',
        rideHeightOffsetM: -0.028,
        rollStiffMult: 1.24,
        steerRespMult: 1.08,
        gripBonus: 0.03,
        piBonus: 18
      }),
      Object.freeze({
        tier: 2,
        stage: 'Sport',
        name: 'Track Coilovers',
        price: 12500,
        description: 'Slammed street-track coilover stance (-48 mm) with aggressive turn-in.',
        rideHeightOffsetM: -0.048,
        rollStiffMult: 1.52,
        steerRespMult: 1.17,
        gripBonus: 0.06,
        piBonus: 40
      }),
      Object.freeze({
        tier: 3,
        stage: 'Pro',
        name: 'Pro Active Rally / Street',
        price: 24000,
        description: 'Active adaptive dampers (-38 mm) — crispest roll damping on city tarmac & mountain roads.',
        rideHeightOffsetM: -0.038,
        rollStiffMult: 1.72,
        steerRespMult: 1.25,
        gripBonus: 0.09,
        piBonus: 64
      })
    ])
  }),

  brakes: Object.freeze({
    id: 'brakes',
    name: 'Braking System',
    shortName: 'Brakes',
    description: 'Shorten 100-0 km/h stopping distances for late hairpin entries.',
    tiers: Object.freeze([
      Object.freeze({
        tier: 0,
        stage: 'Stock',
        name: 'Stock Vented Discs',
        price: 0,
        description: 'Factory R51 twin-piston ventilated brake rotors.',
        brakeMult: 1.0,
        piBonus: 0
      }),
      Object.freeze({
        tier: 1,
        stage: 'Street',
        name: 'Slotted Sport Rotors',
        price: 4000,
        description: 'Slotted heat-shedding discs & street-sport ceramic pads.',
        brakeMult: 1.14,
        piBonus: 14
      }),
      Object.freeze({
        tier: 2,
        stage: 'Sport',
        name: '6-Pot Big Brake Kit',
        price: 10500,
        description: 'Forged 6-piston monoblock calipers with oversized cross-drilled rotors.',
        brakeMult: 1.28,
        piBonus: 30
      }),
      Object.freeze({
        tier: 3,
        stage: 'Pro',
        name: 'Carbon-Ceramic Pro',
        price: 21000,
        description: 'Zero-fade motorsport carbon-ceramic discs for extreme stopping power.',
        brakeMult: 1.44,
        piBonus: 48
      })
    ])
  }),

  transmission: Object.freeze({
    id: 'transmission',
    name: 'Transmission & Diff',
    shortName: 'Gearbox',
    description: 'Faster shifts, stronger wheel torque delivery, higher top speed & LSD drift stability.',
    tiers: Object.freeze([
      Object.freeze({
        tier: 0,
        stage: 'Stock',
        name: 'Stock 5AT Gearbox',
        price: 0,
        description: 'Factory RE5R05A 5-speed automatic transmission.',
        shiftSpeedMult: 1.0,
        torqueBonus: 0,
        topSpeedBonusMs: 0,
        driftControlBonus: 0,
        piBonus: 0
      }),
      Object.freeze({
        tier: 1,
        stage: 'Street',
        name: 'Sport Valve Body',
        price: 5500,
        description: 'Upgraded hydraulic valve body for crisp shifts & tighter converter lockup.',
        shiftSpeedMult: 1.28,
        torqueBonus: 0.03,
        topSpeedBonusMs: 1.5,
        driftControlBonus: 0.03,
        piBonus: 18
      }),
      Object.freeze({
        tier: 2,
        stage: 'Sport',
        name: 'Quick-Shift 5AT + LSD',
        price: 13000,
        description: 'Quick-shift TCU calibration paired with a mechanical 1.5-way limited-slip diff.',
        shiftSpeedMult: 1.6,
        torqueBonus: 0.06,
        topSpeedBonusMs: 3.5,
        driftControlBonus: 0.09,
        piBonus: 40
      }),
      Object.freeze({
        tier: 3,
        stage: 'Pro',
        name: 'Pro Race Gearbox + Twin-Plate',
        price: 25000,
        description: 'Instant motorsport shifts, tall highway overdrive & 2-way race LSD.',
        shiftSpeedMult: 2.05,
        torqueBonus: 0.1,
        topSpeedBonusMs: 6.5,
        driftControlBonus: 0.15,
        piBonus: 66
      })
    ])
  }),

  nitrous: Object.freeze({
    id: 'nitrous',
    name: 'Nitrous Oxide (N2O)',
    shortName: 'Nitrous',
    description: 'Hold Shift / N2O for explosive blue-flame acceleration boosts that recharge as you drive & drift.',
    tiers: Object.freeze([
      Object.freeze({
        tier: 0,
        stage: 'None',
        name: 'No Nitrous',
        price: 0,
        description: 'No N2O system installed.',
        nitrousPowerMult: 1.0,
        nitrousCapacitySec: 0,
        nitrousRechargeRate: 0,
        nitrousTopSpeedBonusMs: 0,
        piBonus: 0
      }),
      Object.freeze({
        tier: 1,
        stage: 'Street',
        name: 'Dry Shot 50 (1 Bottle)',
        price: 6500,
        description: 'Single trunk N2O bottle delivering +22% thrust for 4.5s straight-line bursts.',
        nitrousPowerMult: 1.22,
        nitrousCapacitySec: 4.5,
        nitrousRechargeRate: 0.08,
        nitrousTopSpeedBonusMs: 5.0,
        piBonus: 12
      }),
      Object.freeze({
        tier: 2,
        stage: 'Sport',
        name: 'Wet Shot 100 (2 Bottles)',
        price: 15000,
        description: 'Twin-bottle direct-port wet system (+36% thrust, 7.5s tank & quicker recharge).',
        nitrousPowerMult: 1.36,
        nitrousCapacitySec: 7.5,
        nitrousRechargeRate: 0.11,
        nitrousTopSpeedBonusMs: 8.5,
        piBonus: 26
      }),
      Object.freeze({
        tier: 3,
        stage: 'Pro',
        name: 'Pro Twin-Bottle N2O',
        price: 26000,
        description: 'High-pressure dual-stage N2O (+52% thrust, 11s capacity & rapid auto-recharge!).',
        nitrousPowerMult: 1.52,
        nitrousCapacitySec: 11.0,
        nitrousRechargeRate: 0.16,
        nitrousTopSpeedBonusMs: 12.5,
        piBonus: 44
      })
    ])
  })
});

// =========================================================================
// VISUAL CUSTOMIZATION CATALOG (Stock free, fair AED prices, live preview)
// =========================================================================

export const PAINT_SWATCHES = Object.freeze([
  Object.freeze({ id: 'red-brawn', name: 'Red Brawn SE', hex: '#941a24', metalness: 0.46, clearcoat: 1.0, price: 0 }),
  Object.freeze({ id: 'pearl-white', name: 'Pearl White', hex: '#eeece6', metalness: 0.34, clearcoat: 1.0, price: 1200 }),
  Object.freeze({ id: 'desert-sand', name: 'Desert Sand', hex: '#c7b293', metalness: 0.46, clearcoat: 0.96, price: 1200 }),
  Object.freeze({ id: 'super-black', name: 'Super Black', hex: '#181a20', metalness: 0.48, clearcoat: 1.0, price: 1500 }),
  Object.freeze({ id: 'storm-gray', name: 'Storm Gray', hex: '#505863', metalness: 0.56, clearcoat: 0.96, price: 1500 }),
  Object.freeze({ id: 'canteen-blue', name: 'Canteen Blue', hex: '#203f68', metalness: 0.52, clearcoat: 0.98, price: 1500 }),
  Object.freeze({ id: 'bayside-blue', name: 'Bayside Blue', hex: '#1355c4', metalness: 0.58, clearcoat: 1.0, price: 2500 }),
  Object.freeze({ id: 'emirati-gold', name: 'Emirati Gold', hex: '#cfa036', metalness: 0.68, clearcoat: 1.0, price: 3500 }),
  Object.freeze({ id: 'sunset-orange', name: 'Sunset Orange', hex: '#e3531a', metalness: 0.50, clearcoat: 1.0, price: 2500 }),
  Object.freeze({ id: 'emerald-metallic', name: 'Emerald Metallic', hex: '#0d6b47', metalness: 0.62, clearcoat: 1.0, price: 2800 })
]);

export const VISUAL_CATALOG = Object.freeze({
  paintId: PAINT_SWATCHES,

  paintFinish: Object.freeze([
    Object.freeze({
      id: 'gloss',
      name: 'Gloss',
      price: 0,
      roughness: 0.2,
      metalnessScale: 0.85,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05
    }),
    Object.freeze({
      id: 'metallic',
      name: 'Metallic',
      price: 1800,
      roughness: 0.24,
      metalnessScale: 1.35,
      clearcoat: 0.95,
      clearcoatRoughness: 0.08
    }),
    Object.freeze({
      id: 'matte',
      name: 'Matte',
      price: 2400,
      roughness: 0.72,
      metalnessScale: 0.28,
      clearcoat: 0.0,
      clearcoatRoughness: 0.88
    })
  ]),

  frontBumper: Object.freeze([
    Object.freeze({ id: 'stock', name: 'Stock SE Bumper', price: 0, description: 'Factory 2007 R51 SE front fascia.' }),
    Object.freeze({ id: 'sport-lip', name: 'Street Sport Lip', price: 2200, description: 'Color-keyed chin spoiler & lower air dam.' }),
    Object.freeze({ id: 'desert-bullbar', name: 'Desert Bullbar', price: 3600, description: 'Heavy steel UAE dune brush guard with red tow hooks.' }),
    Object.freeze({ id: 'widebody-aero', name: 'Widebody Aero', price: 4800, description: 'Aggressive track splitter, canards & flared front intake.' })
  ]),

  hood: Object.freeze([
    Object.freeze({ id: 'stock', name: 'Stock Hood', price: 0, description: 'Factory sculpted R51 hood.' }),
    Object.freeze({ id: 'vented', name: 'Vented Sport Hood', price: 2400, description: 'Dual heat-extractor hood louvers.' }),
    Object.freeze({ id: 'carbon-scoop', name: 'Carbon Scoop Hood', price: 4200, description: 'Exposed weave carbon hood with center ram-air scoop.' })
  ]),

  spoiler: Object.freeze([
    Object.freeze({ id: 'none', name: 'None (Clean)', price: 0, description: 'Clean factory tailgate roofline.' }),
    Object.freeze({ id: 'roof-lip', name: 'OEM Roof Lip', price: 1400, description: 'Subtle color-matched upper tailgate spoiler.' }),
    Object.freeze({ id: 'sport-wing', name: 'Street Sport Wing', price: 2800, description: 'Elevated street-tuner twin-strut rear wing.' }),
    Object.freeze({ id: 'gt-carbon', name: 'GT Carbon Wing', price: 4600, description: 'Motorsport carbon-fiber GT wing with endplates.' })
  ]),

  roof: Object.freeze([
    Object.freeze({ id: 'stock-rails', name: 'Stock Roof Rails', price: 0, description: 'Factory R51 tubular roof rack rails.' }),
    Object.freeze({ id: 'expedition-rack', name: 'Expedition Rack + LED', price: 3800, description: 'Overland roof basket with glowing LED lightbar.' }),
    Object.freeze({ id: 'clean-delete', name: 'Clean Roof Delete', price: 1500, description: 'Shaved slicktop roofline for street builds.' })
  ]),

  wheels: Object.freeze([
    Object.freeze({ id: 'stock-6spoke', name: 'Stock R51 6-Spoke', price: 0, description: 'OEM 17-inch Nissan SE 6-spoke alloys.' }),
    Object.freeze({ id: 'deep-5spoke', name: 'Deep-Dish 5-Spoke', price: 2800, description: 'Classic NFS deep-lip concave 5-spoke street wheels.' }),
    Object.freeze({ id: 'rally-mesh', name: 'Desert Rally Mesh', price: 3200, description: 'Multi-spoke motorsport gravel & tarmac mesh rims.' }),
    Object.freeze({ id: 'te37-6spoke', name: 'Forged TE37 6-Spoke', price: 4400, description: 'Iconic lightweight JDM 6-spoke forged race wheels.' })
  ]),

  wheelColor: Object.freeze([
    Object.freeze({ id: 'silver', name: 'Alloy Silver', hex: '#cfd6df', metalness: 0.78, roughness: 0.28, price: 0 }),
    Object.freeze({ id: 'gunmetal', name: 'Gunmetal', hex: '#4b535e', metalness: 0.72, roughness: 0.34, price: 900 }),
    Object.freeze({ id: 'bronze', name: 'Forged Bronze', hex: '#966e3b', metalness: 0.74, roughness: 0.32, price: 1200 }),
    Object.freeze({ id: 'black', name: 'Gloss Black', hex: '#181b20', metalness: 0.55, roughness: 0.24, price: 1100 }),
    Object.freeze({ id: 'gold', name: 'Rally Gold', hex: '#d4a638', metalness: 0.8, roughness: 0.26, price: 1500 })
  ]),

  caliperColor: Object.freeze([
    Object.freeze({ id: 'silver', name: 'Stock Silver', hex: '#9ca5b0', price: 0 }),
    Object.freeze({ id: 'red', name: 'Brembo Red', hex: '#d92323', price: 750 }),
    Object.freeze({ id: 'gold', name: 'Track Gold', hex: '#d9a326', price: 850 }),
    Object.freeze({ id: 'blue', name: 'Nismo Blue', hex: '#1e6be6', price: 850 }),
    Object.freeze({ id: 'lime', name: 'Acid Lime', hex: '#76e61e', price: 950 })
  ]),

  windowTint: Object.freeze([
    Object.freeze({ id: 'light', name: 'Light Factory', opacity: 0.42, hex: '#1c2b3a', price: 0 }),
    Object.freeze({ id: 'medium', name: 'Medium 50%', opacity: 0.68, hex: '#101822', price: 800 }),
    Object.freeze({ id: 'limo', name: 'Limo 85%', opacity: 0.9, hex: '#070a0f', price: 1600 })
  ]),

  underglow: Object.freeze([
    Object.freeze({ id: 'off', name: 'Off', hex: null, intensity: 0, price: 0 }),
    Object.freeze({ id: 'amber', name: 'Desert Amber', hex: '#ff9d1c', intensity: 1.0, price: 1800 }),
    Object.freeze({ id: 'cyan', name: 'Marina Cyan', hex: '#1ce8ff', intensity: 1.0, price: 1800 }),
    Object.freeze({ id: 'red', name: 'Crimson Red', hex: '#ff2438', intensity: 1.0, price: 1800 }),
    Object.freeze({ id: 'green', name: 'Emerald Neon', hex: '#22ff6e', intensity: 1.0, price: 1800 }),
    Object.freeze({ id: 'purple', name: 'Midnight Purple', hex: '#b03cff', intensity: 1.0, price: 2200 })
  ]),

  exhaust: Object.freeze([
    Object.freeze({ id: 'single', name: 'Stock Single', price: 0, description: 'Factory passenger-side single exhaust.' }),
    Object.freeze({ id: 'dual', name: 'Sport Dual', price: 1900, description: 'Balanced left/right polished chrome dual tips.' }),
    Object.freeze({ id: 'quad', name: 'Titanium Quad', price: 3600, description: 'Burnt-tip motorsport quad exhaust exits.' })
  ])
});

export const VISUAL_CATEGORIES = Object.freeze(Object.keys(VISUAL_CATALOG));

// =========================================================================
// SANITIZATION, LOOKUPS & PURE CALCULATORS
// =========================================================================

export function sanitizePlateCode(code) {
  const cleaned = String(code ?? '')
    .toUpperCase()
    .replace(/[^A-Z]/g, '');
  return cleaned.length > 0 ? cleaned[0] : 'R';
}

export function sanitizePlateNumber(num) {
  const cleaned = String(num ?? '')
    .replace(/[^0-9]/g, '')
    .slice(0, 5);
  return cleaned.length > 0 ? cleaned : '51074';
}

export function getVisualItem(category, id) {
  const list = VISUAL_CATALOG[category];
  if (!list) return null;
  return list.find((item) => item.id === id) || list[0];
}

export function getUpgradeTierSpec(category, tier) {
  const cat = UPGRADE_CATALOG[category];
  if (!cat) return null;
  const clamped = Math.max(0, Math.min(cat.tiers.length - 1, Math.floor(Number(tier) || 0)));
  return cat.tiers[clamped];
}

export function createDefaultState() {
  const ownedUpgrades = {};
  const upgrades = {};
  for (const cat of UPGRADE_CATEGORIES) {
    upgrades[cat] = 0;
    ownedUpgrades[cat] = [0];
  }

  const visual = {
    paintId: 'red-brawn',
    paintFinish: 'gloss',
    frontBumper: 'stock',
    hood: 'stock',
    spoiler: 'none',
    roof: 'stock-rails',
    wheels: 'stock-6spoke',
    wheelColor: 'silver',
    caliperColor: 'silver',
    windowTint: 'light',
    underglow: 'off',
    exhaust: 'single',
    plateCode: 'R',
    plateNumber: '51074'
  };

  const ownedVisuals = {};
  for (const cat of VISUAL_CATEGORIES) {
    ownedVisuals[cat] = VISUAL_CATALOG[cat].filter((item) => item.price === 0).map((item) => item.id);
  }

  return {
    version: 1,
    balance: STARTING_BALANCE,
    upgrades,
    ownedUpgrades,
    visual,
    ownedVisuals,
    earnedHistory: []
  };
}

function extractUpgrades(stateOrUpgrades) {
  const src = stateOrUpgrades && stateOrUpgrades.upgrades ? stateOrUpgrades.upgrades : stateOrUpgrades || {};
  return {
    engine: Math.max(0, Math.min(3, Math.floor(Number(src.engine) || 0))),
    tires: Math.max(0, Math.min(3, Math.floor(Number(src.tires) || 0))),
    suspension: Math.max(0, Math.min(3, Math.floor(Number(src.suspension) || 0))),
    brakes: Math.max(0, Math.min(3, Math.floor(Number(src.brakes) || 0))),
    transmission: Math.max(0, Math.min(3, Math.floor(Number(src.transmission) || 0))),
    nitrous: Math.max(0, Math.min(3, Math.floor(Number(src.nitrous) || 0)))
  };
}

function extractVisual(stateOrVisual) {
  const defaults = createDefaultState().visual;
  const src = stateOrVisual && stateOrVisual.visual ? stateOrVisual.visual : stateOrVisual || {};
  const merged = { ...defaults };
  for (const cat of VISUAL_CATEGORIES) {
    if (src[cat] != null && VISUAL_CATALOG[cat].some((item) => item.id === src[cat])) {
      merged[cat] = src[cat];
    }
  }
  merged.plateCode = sanitizePlateCode(src.plateCode ?? defaults.plateCode);
  merged.plateNumber = sanitizePlateNumber(src.plateNumber ?? defaults.plateNumber);
  return merged;
}

/**
 * Maps numeric Performance Index (PI) to NFS/Forza-style class tier.
 */
export function getPerformanceClass(pi) {
  const v = Number(pi) || 420;
  if (v >= 800) return { tier: 'S', label: 'Pro Motorsport', color: '#ff3e56' };
  if (v >= 650) return { tier: 'A', label: 'Dubai Street Spec', color: '#f5a623' };
  if (v >= 500) return { tier: 'B', label: 'Tuned SUV', color: '#3bc77f' };
  return { tier: 'C', label: 'Street 4x4', color: '#8fa4bf' };
}

/**
 * Pure physics modifier calculator consumed by @nfs-handling (`PathfinderPhysics.applyUpgrades(mods)`).
 * Accepts either full garage state (`{ upgrades: {...} }`) or a raw upgrades map (`{ engine: 2, ... }`).
 *
 * Units:
 *  - rideHeightOffsetM: vertical chassis drop in meters (0, -0.028, -0.048, -0.038)
 *  - topSpeedBonusMs: non-N2O top speed increase in m/s (0..19.5 m/s)
 *  - nitrousTopSpeedBonusMs: additional temporary top speed bonus while N2O is firing (0..12.5 m/s)
 *  - nitrousCapacitySec: continuous N2O burn duration in seconds (0, 4.5, 7.5, 11.0)
 *  - nitrousRechargeRate: normalized tank fraction (0..1) regenerated per second while off-boost (0, 0.08, 0.11, 0.16)
 */
export function getPhysicsModifiers(state) {
  const u = extractUpgrades(state);

  const eng = getUpgradeTierSpec('engine', u.engine);
  const tir = getUpgradeTierSpec('tires', u.tires);
  const sus = getUpgradeTierSpec('suspension', u.suspension);
  const brk = getUpgradeTierSpec('brakes', u.brakes);
  const trn = getUpgradeTierSpec('transmission', u.transmission);
  const nos = getUpgradeTierSpec('nitrous', u.nitrous);

  const powerMult = Number(eng.powerMult.toFixed(4));
  const torqueMult = Number((eng.torqueMult + trn.torqueBonus).toFixed(4));
  const gripMult = Number((tir.gripMult + sus.gripBonus).toFixed(4));
  const driftControlMult = Number((tir.driftControlMult + trn.driftControlBonus).toFixed(4));
  const brakeMult = Number((brk.brakeMult + tir.brakeBonus).toFixed(4));
  const rollStiffMult = Number(sus.rollStiffMult.toFixed(4));
  const steerRespMult = Number(sus.steerRespMult.toFixed(4));
  const shiftSpeedMult = Number(trn.shiftSpeedMult.toFixed(4));
  const topSpeedBonusMs = Number((eng.topSpeedBonusMs + trn.topSpeedBonusMs).toFixed(2));
  const rideHeightOffsetM = sus.rideHeightOffsetM;

  const nitrousPowerMult = nos.nitrousPowerMult;
  const nitrousCapacitySec = nos.nitrousCapacitySec;
  const nitrousRechargeRate = nos.nitrousRechargeRate;
  const nitrousTopSpeedBonusMs = nos.nitrousTopSpeedBonusMs;

  const performanceIndex =
    420 + eng.piBonus + tir.piBonus + sus.piBonus + brk.piBonus + trn.piBonus + nos.piBonus;
  const estimatedHp = eng.hp;

  return {
    powerMult,
    torqueMult,
    gripMult,
    driftControlMult,
    brakeMult,
    rollStiffMult,
    steerRespMult,
    shiftSpeedMult,
    topSpeedBonusMs,
    rideHeightOffsetM,
    nitrousPowerMult,
    nitrousCapacitySec,
    nitrousRechargeRate,
    performanceIndex,
    estimatedHp,
    // Helpful additive fields for audio, HUD & physics convenience
    nitrousTopSpeedBonusMs,
    engineStage: u.engine,
    tiresStage: u.tires,
    suspensionStage: u.suspension,
    brakesStage: u.brakes,
    transmissionStage: u.transmission,
    nitrousStage: u.nitrous,
    hasSupercharger: eng.supercharger,
    hasNitrous: u.nitrous >= 1
  };
}

/**
 * Pure 0-100 normalized stat bar calculator for the Garage Performance UI.
 * Returns `{ power, acceleration, handling, braking, topSpeed, pi, hp, ... }`.
 */
export function getDisplayStats(state) {
  const m = getPhysicsModifiers(state);
  const clampBar = (v) => Math.max(0, Math.min(100, Math.round(v)));

  const power = clampBar(54 + ((m.estimatedHp - 400) / 190) * 44);
  const acceleration = clampBar(
    50 +
      (m.torqueMult - 1) * 52 +
      (m.shiftSpeedMult - 1) * 11 +
      (m.gripMult - 1) * 18 +
      (m.nitrousPowerMult - 1) * 14
  );
  const handling = clampBar(
    46 +
      (m.gripMult - 1) * 62 +
      (m.rollStiffMult - 1) * 18 +
      (m.steerRespMult - 1) * 32 +
      (m.driftControlMult - 1) * 24
  );
  const braking = clampBar(45 + (m.brakeMult - 1) * 86 + (m.rollStiffMult - 1) * 6);
  const topSpeed = clampBar(
    50 + (m.topSpeedBonusMs / 19.5) * 38 + (m.nitrousTopSpeedBonusMs / 12.5) * 11
  );
  const nitrous = clampBar(
    m.nitrousStage === 0 ? 0 : m.nitrousStage === 1 ? 42 : m.nitrousStage === 2 ? 72 : 100
  );

  const perfClass = getPerformanceClass(m.performanceIndex);
  const estimatedTopSpeedKmh = Math.round(
    216 + m.topSpeedBonusMs * 3.6 + m.nitrousTopSpeedBonusMs * 1.8
  );

  return {
    power,
    acceleration,
    handling,
    braking,
    topSpeed,
    pi: m.performanceIndex,
    hp: m.estimatedHp,
    nitrous,
    classTier: perfClass.tier,
    classLabel: perfClass.label,
    classColor: perfClass.color,
    estimatedTopSpeedKmh
  };
}

/**
 * Pure resolved visual customization config consumed by @ps1-models (`pathfinder.applyCustomization(config)`).
 * Accepts either full garage state (`{ visual: {...} }`) or a raw visual map (`{ paintId: ..., ... }`).
 */
export function getVisualConfig(state) {
  const v = extractVisual(state);
  const paint = getVisualItem('paintId', v.paintId);
  const finish = getVisualItem('paintFinish', v.paintFinish);
  const wheelCol = getVisualItem('wheelColor', v.wheelColor);
  const caliper = getVisualItem('caliperColor', v.caliperColor);
  const tint = getVisualItem('windowTint', v.windowTint);
  const glow = getVisualItem('underglow', v.underglow);

  return {
    paintId: paint.id,
    paintName: paint.name,
    paintHex: paint.hex,
    paintMeta: {
      id: paint.id,
      name: paint.name,
      hex: paint.hex,
      metalness: paint.metalness,
      clearcoat: paint.clearcoat
    },
    paintFinish: finish.id,
    paintFinishProps: {
      roughness: finish.roughness,
      metalnessScale: finish.metalnessScale,
      clearcoat: finish.clearcoat,
      clearcoatRoughness: finish.clearcoatRoughness
    },
    frontBumper: v.frontBumper,
    hood: v.hood,
    spoiler: v.spoiler,
    roof: v.roof,
    wheels: v.wheels,
    wheelColor: wheelCol.id,
    wheelColorHex: wheelCol.hex,
    wheelColorProps: {
      hex: wheelCol.hex,
      metalness: wheelCol.metalness,
      roughness: wheelCol.roughness
    },
    caliperColor: caliper.id,
    caliperColorHex: caliper.hex,
    windowTint: tint.id,
    windowTintOpacity: tint.opacity,
    windowTintHex: tint.hex,
    underglow: glow.id,
    underglowHex: glow.hex,
    underglowIntensity: glow.intensity,
    exhaust: v.exhaust,
    plateCode: v.plateCode,
    plateNumber: v.plateNumber
  };
}

// =========================================================================
// UPGRADE SYSTEM STATE MANAGER + LOCALSTORAGE PERSISTENCE
// =========================================================================

function getSafeStorage(customStorage) {
  if (customStorage) return customStorage;
  try {
    if (typeof localStorage !== 'undefined' && localStorage !== null) {
      return localStorage;
    }
  } catch {
    // Ignore restricted/private-mode storage errors
  }
  return null;
}

export class UpgradeSystem {
  /**
   * @param {object} [options]
   * @param {boolean} [options.persist=true] Enable automatic localStorage persistence
   * @param {string} [options.storageKey=STORAGE_KEY]
   * @param {Storage|null} [options.storage=null] Optional mock storage for tests
   */
  constructor({ persist = true, storageKey = STORAGE_KEY, storage = null } = {}) {
    this._persist = Boolean(persist);
    this._storageKey = storageKey;
    this._storage = this._persist ? getSafeStorage(storage) : null;
    this._listeners = new Set();
    this._preview = null; // { upgrades?: {...}, visual?: {...} } | null
    this._state = this._load();
  }

  _sanitizeLoadedState(raw) {
    const def = createDefaultState();
    if (!raw || typeof raw !== 'object') return def;

    const balance =
      typeof raw.balance === 'number' && Number.isFinite(raw.balance) && raw.balance >= 0
        ? Math.round(raw.balance)
        : def.balance;

    const upgrades = extractUpgrades(raw.upgrades);
    const ownedUpgrades = {};
    for (const cat of UPGRADE_CATEGORIES) {
      const set = new Set([0, upgrades[cat]]);
      if (raw.ownedUpgrades && Array.isArray(raw.ownedUpgrades[cat])) {
        for (const t of raw.ownedUpgrades[cat]) {
          const n = Math.floor(Number(t));
          if (Number.isFinite(n) && n >= 0 && n <= 3) set.add(n);
        }
      }
      ownedUpgrades[cat] = Array.from(set).sort((a, b) => a - b);
    }

    const visual = extractVisual(raw.visual);
    const ownedVisuals = {};
    for (const cat of VISUAL_CATEGORIES) {
      const validIds = new Set(VISUAL_CATALOG[cat].map((item) => item.id));
      const freeIds = VISUAL_CATALOG[cat].filter((item) => item.price === 0).map((item) => item.id);
      const set = new Set([...freeIds, visual[cat]]);
      if (raw.ownedVisuals && Array.isArray(raw.ownedVisuals[cat])) {
        for (const id of raw.ownedVisuals[cat]) {
          if (validIds.has(id)) set.add(id);
        }
      }
      ownedVisuals[cat] = Array.from(set);
    }

    const earnedHistory = Array.isArray(raw.earnedHistory)
      ? raw.earnedHistory
          .filter((e) => e && typeof e.amount === 'number' && Number.isFinite(e.amount))
          .slice(-MAX_HISTORY_ENTRIES)
          .map((e) => ({
            amount: Math.round(e.amount),
            reason: String(e.reason || ''),
            timestamp: Number(e.timestamp) || Date.now(),
            balance: Math.round(Number(e.balance) || balance)
          }))
      : [];

    return {
      version: 1,
      balance,
      upgrades,
      ownedUpgrades,
      visual,
      ownedVisuals,
      earnedHistory
    };
  }

  _load() {
    if (!this._storage) return createDefaultState();
    try {
      const raw = this._storage.getItem(this._storageKey);
      if (!raw) return createDefaultState();
      return this._sanitizeLoadedState(JSON.parse(raw));
    } catch {
      return createDefaultState();
    }
  }

  save() {
    if (!this._storage) return false;
    try {
      this._storage.setItem(this._storageKey, JSON.stringify(this._state));
      return true;
    } catch {
      return false;
    }
  }

  subscribe(listener) {
    if (typeof listener !== 'function') return () => {};
    this._listeners.add(listener);
    return () => this._listeners.delete(listener);
  }

  _emit(type, detail = {}) {
    if (this._listeners.size === 0) return;
    const snapshot = this.getState();
    for (const fn of this._listeners) {
      try {
        fn({ type, ...detail }, snapshot);
      } catch {
        // Isolate subscriber exceptions
      }
    }
  }

  getState() {
    const s = this._state;
    const ownedUpgrades = {};
    for (const cat of UPGRADE_CATEGORIES) ownedUpgrades[cat] = [...s.ownedUpgrades[cat]];
    const ownedVisuals = {};
    for (const cat of VISUAL_CATEGORIES) ownedVisuals[cat] = [...s.ownedVisuals[cat]];
    return {
      version: s.version,
      balance: s.balance,
      upgrades: { ...s.upgrades },
      ownedUpgrades,
      visual: { ...s.visual },
      ownedVisuals,
      earnedHistory: s.earnedHistory.map((entry) => ({ ...entry }))
    };
  }

  // -----------------------------------------------------------------------
  // ECONOMY (AED DIRHAMS)
  // -----------------------------------------------------------------------

  getBalance() {
    return this._state.balance;
  }

  canAfford(amount) {
    const cost = Math.round(Number(amount));
    return Number.isFinite(cost) && cost >= 0 && this._state.balance >= cost;
  }

  addCash(amount, reason = 'Reward') {
    const credit = Math.round(Number(amount));
    if (!Number.isFinite(credit) || credit <= 0) {
      return { ok: false, amount: 0, balance: this._state.balance, reason: 'Invalid amount' };
    }
    this._state.balance += credit;
    const entry = {
      amount: credit,
      reason: String(reason || 'Reward'),
      timestamp: Date.now(),
      balance: this._state.balance
    };
    this._state.earnedHistory.push(entry);
    if (this._state.earnedHistory.length > MAX_HISTORY_ENTRIES) {
      this._state.earnedHistory.shift();
    }
    this.save();
    this._emit('cash', { delta: credit, reason: entry.reason, balance: this._state.balance });
    return { ok: true, amount: credit, balance: this._state.balance, reason: entry.reason };
  }

  spendCash(amount, reason = 'Purchase') {
    const cost = Math.round(Number(amount));
    if (!Number.isFinite(cost) || cost < 0) {
      return { ok: false, amount: 0, balance: this._state.balance, reason: 'Invalid amount' };
    }
    if (cost === 0) {
      return { ok: true, amount: 0, balance: this._state.balance, reason };
    }
    if (this._state.balance < cost) {
      return {
        ok: false,
        amount: cost,
        balance: this._state.balance,
        shortfall: cost - this._state.balance,
        reason: `Need ${formatAED(cost - this._state.balance)} more`
      };
    }
    this._state.balance -= cost;
    this._state.earnedHistory.push({
      amount: -cost,
      reason: String(reason || 'Purchase'),
      timestamp: Date.now(),
      balance: this._state.balance
    });
    if (this._state.earnedHistory.length > MAX_HISTORY_ENTRIES) {
      this._state.earnedHistory.shift();
    }
    this.save();
    this._emit('cash', { delta: -cost, reason, balance: this._state.balance });
    return { ok: true, amount: cost, balance: this._state.balance, reason };
  }

  getEarnedHistory() {
    return this._state.earnedHistory.map((entry) => ({ ...entry }));
  }

  resetProgress() {
    this._preview = null;
    this._state = createDefaultState();
    this.save();
    this._emit('reset', { balance: this._state.balance });
    return this.getState();
  }

  // -----------------------------------------------------------------------
  // PERFORMANCE UPGRADES
  // -----------------------------------------------------------------------

  getUpgradeTier(category) {
    return this._state.upgrades[category] ?? 0;
  }

  getUpgrades() {
    return { ...this._state.upgrades };
  }

  isUpgradeOwned(category, tier) {
    const owned = this._state.ownedUpgrades[category];
    if (!owned) return false;
    return owned.includes(Math.floor(Number(tier)));
  }

  equipUpgrade(category, tier) {
    const spec = getUpgradeTierSpec(category, tier);
    if (!spec) return { ok: false, reason: 'Unknown upgrade category' };
    if (!this.isUpgradeOwned(category, spec.tier)) {
      return { ok: false, reason: 'Upgrade not owned yet', category, tier: spec.tier };
    }
    this._state.upgrades[category] = spec.tier;
    this.save();
    this._emit('upgrade', { action: 'equip', category, tier: spec.tier, spec });
    return { ok: true, category, tier: spec.tier, equipped: true, cost: 0, balance: this._state.balance };
  }

  buyUpgrade(category, tier) {
    const spec = getUpgradeTierSpec(category, tier);
    if (!spec) return { ok: false, reason: 'Unknown upgrade category' };

    if (this.isUpgradeOwned(category, spec.tier)) {
      const res = this.equipUpgrade(category, spec.tier);
      return { ...res, alreadyOwned: true };
    }

    const spend = this.spendCash(spec.price, `Upgrade: ${spec.name}`);
    if (!spend.ok) {
      return {
        ok: false,
        alreadyOwned: false,
        equipped: false,
        cost: spec.price,
        balance: this._state.balance,
        shortfall: spend.shortfall,
        reason: spend.reason
      };
    }

    this._state.ownedUpgrades[category].push(spec.tier);
    this._state.ownedUpgrades[category].sort((a, b) => a - b);
    this._state.upgrades[category] = spec.tier;
    this.save();
    this._emit('upgrade', { action: 'buy', category, tier: spec.tier, cost: spec.price, spec });

    return {
      ok: true,
      alreadyOwned: false,
      equipped: true,
      cost: spec.price,
      balance: this._state.balance,
      category,
      tier: spec.tier,
      spec
    };
  }

  buyOrEquipUpgrade(category, tier) {
    return this.isUpgradeOwned(category, tier)
      ? this.equipUpgrade(category, tier)
      : this.buyUpgrade(category, tier);
  }

  getPhysicsModifiers(overrideUpgrades = null) {
    const base = this._preview?.upgrades
      ? { ...this._state.upgrades, ...this._preview.upgrades }
      : this._state.upgrades;
    const merged = overrideUpgrades ? { ...base, ...overrideUpgrades } : base;
    return getPhysicsModifiers(merged);
  }

  getDisplayStats(overrideUpgrades = null) {
    const base = this._preview?.upgrades
      ? { ...this._state.upgrades, ...this._preview.upgrades }
      : this._state.upgrades;
    const merged = overrideUpgrades ? { ...base, ...overrideUpgrades } : base;
    return getDisplayStats(merged);
  }

  // -----------------------------------------------------------------------
  // VISUAL CUSTOMIZATION & DUBAI LICENSE PLATE
  // -----------------------------------------------------------------------

  getVisual(category) {
    return this._state.visual[category];
  }

  isVisualOwned(category, itemId) {
    const owned = this._state.ownedVisuals[category];
    if (!owned) return false;
    return owned.includes(itemId);
  }

  equipVisual(category, itemId) {
    const list = VISUAL_CATALOG[category];
    if (!list) return { ok: false, reason: 'Unknown visual category' };
    const item = list.find((entry) => entry.id === itemId);
    if (!item) return { ok: false, reason: 'Unknown visual item' };
    if (!this.isVisualOwned(category, item.id)) {
      return { ok: false, reason: 'Part not owned yet', category, itemId: item.id };
    }
    this._state.visual[category] = item.id;
    this.save();
    this._emit('visual', { action: 'equip', category, itemId: item.id, item });
    return {
      ok: true,
      category,
      itemId: item.id,
      equipped: true,
      cost: 0,
      balance: this._state.balance
    };
  }

  buyVisual(category, itemId) {
    const list = VISUAL_CATALOG[category];
    if (!list) return { ok: false, reason: 'Unknown visual category' };
    const item = list.find((entry) => entry.id === itemId);
    if (!item) return { ok: false, reason: 'Unknown visual item' };

    if (this.isVisualOwned(category, item.id)) {
      const res = this.equipVisual(category, item.id);
      return { ...res, alreadyOwned: true };
    }

    const spend = this.spendCash(item.price, `Custom Part: ${item.name}`);
    if (!spend.ok) {
      return {
        ok: false,
        alreadyOwned: false,
        equipped: false,
        cost: item.price,
        balance: this._state.balance,
        shortfall: spend.shortfall,
        reason: spend.reason
      };
    }

    this._state.ownedVisuals[category].push(item.id);
    this._state.visual[category] = item.id;
    this.save();
    this._emit('visual', { action: 'buy', category, itemId: item.id, cost: item.price, item });

    return {
      ok: true,
      alreadyOwned: false,
      equipped: true,
      cost: item.price,
      balance: this._state.balance,
      category,
      itemId: item.id,
      item
    };
  }

  buyOrEquipVisual(category, itemId) {
    return this.isVisualOwned(category, itemId)
      ? this.equipVisual(category, itemId)
      : this.buyVisual(category, itemId);
  }

  setLicensePlate(plateCode, plateNumber) {
    const code = sanitizePlateCode(plateCode);
    const num = sanitizePlateNumber(plateNumber);
    this._state.visual.plateCode = code;
    this._state.visual.plateNumber = num;
    this.save();
    this._emit('plate', { plateCode: code, plateNumber: num });
    return { ok: true, plateCode: code, plateNumber: num };
  }

  getVisualConfig(overrideVisual = null) {
    const base = this._preview?.visual
      ? { ...this._state.visual, ...this._preview.visual }
      : this._state.visual;
    const merged = overrideVisual ? { ...base, ...overrideVisual } : base;
    return getVisualConfig(merged);
  }

  // -----------------------------------------------------------------------
  // LIVE GARAGE PREVIEW (non-destructive hover/inspect before purchase)
  // -----------------------------------------------------------------------

  setPreview(previewObj) {
    if (!previewObj) {
      this._preview = null;
    } else {
      this._preview = {
        upgrades: previewObj.upgrades ? { ...previewObj.upgrades } : undefined,
        visual: previewObj.visual ? { ...previewObj.visual } : undefined
      };
    }
    this._emit('preview', { preview: this._preview });
  }

  clearPreview() {
    if (this._preview !== null) {
      this._preview = null;
      this._emit('preview', { preview: null });
    }
  }
}

export default UpgradeSystem;
