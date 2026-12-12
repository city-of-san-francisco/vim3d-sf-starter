/**
 * Body templates in metres. Vehicle local frame: +Z forward, +Y up, +X vehicle-left.
 * `cabin` values are fractions of the body length measured from the rear bumper.
 */
export const BODY_STYLES = {
  convertible: {
    kind: 'car',
    lengthM: 5.25, widthM: 1.98, heightM: 1.43,
    wheelbaseM: 3.03, wheelRadiusM: 0.32, wheelWidthM: 0.23, clearanceM: 0.18,
    hoodM: 0.87, beltM: 0.92, deckM: 0.94,
    cabin: { rearBase: 0.28, rearTop: 0.36, frontTop: 0.59, frontBase: 0.67 },
    noseTaper: 0.94, tailTaper: 0.97, roofInset: 0.88, windows: 'open',
  },
  sedan: {
    kind: 'car',
    lengthM: 4.7, widthM: 1.82, heightM: 1.42,
    wheelbaseM: 2.75, wheelRadiusM: 0.33, wheelWidthM: 0.23, clearanceM: 0.2,
    hoodM: 0.92, beltM: 0.98, deckM: 0.96,
    cabin: { rearBase: 0.2, rearTop: 0.31, frontTop: 0.6, frontBase: 0.71 },
    noseTaper: 0.9, tailTaper: 0.92, roofInset: 0.8, windows: 'full',
  },
  lowrider: {
    kind: 'car',
    lengthM: 5.45, widthM: 1.98, heightM: 1.3,
    wheelbaseM: 3.02, wheelRadiusM: 0.3, wheelWidthM: 0.2, clearanceM: 0.11,
    hoodM: 0.84, beltM: 0.88, deckM: 0.86,
    cabin: { rearBase: 0.27, rearTop: 0.35, frontTop: 0.56, frontBase: 0.64 },
    noseTaper: 0.96, tailTaper: 0.97, roofInset: 0.8, windows: 'full',
  },
  muscle: {
    kind: 'car',
    lengthM: 4.85, widthM: 1.94, heightM: 1.31,
    wheelbaseM: 2.8, wheelRadiusM: 0.35, wheelWidthM: 0.28, clearanceM: 0.19, rearWheelScale: 1.07,
    hoodM: 0.88, beltM: 0.95, deckM: 0.99,
    cabin: { rearBase: 0.13, rearTop: 0.3, frontTop: 0.5, frontBase: 0.61 },
    noseTaper: 0.93, tailTaper: 0.95, roofInset: 0.78, windows: 'coupe',
  },
  'delorean-dmc-12': {
    kind: 'car',
    lengthM: 4.27, widthM: 1.85, heightM: 1.14,
    wheelbaseM: 2.41, wheelRadiusM: 0.302, wheelWidthM: 0.20, clearanceM: 0.15,
    hoodM: 0.625, beltM: 0.79, deckM: 0.765,
    cabin: { rearBase: 0.11, rearTop: 0.46, frontTop: 0.60, frontBase: 0.77 },
    noseTaper: 0.93, tailTaper: 0.95, roofInset: 0.82, windows: 'coupe',
    wheelOutsetM: -0.037, rearWheelScale: 1.045,
    driverEye: [0.36, 1.04, 0.38], fascia: 'delorean',
  },
  van: {
    kind: 'car',
    lengthM: 4.95, widthM: 1.96, heightM: 2.0,
    wheelbaseM: 3.0, wheelRadiusM: 0.35, wheelWidthM: 0.24, clearanceM: 0.26,
    hoodM: 1.08, beltM: 1.18, deckM: 1.18,
    cabin: { rearBase: 0.012, rearTop: 0.03, frontTop: 0.74, frontBase: 0.86 },
    noseTaper: 0.93, tailTaper: 0.97, roofInset: 0.9, windows: 'panel',
  },
  'high-roof-cargo-van': {
    kind: 'car',
    lengthM: 6.95, widthM: 2.05, heightM: 2.65,
    wheelbaseM: 4.32, wheelRadiusM: 0.36, wheelWidthM: 0.24, clearanceM: 0.25,
    hoodM: 1.2, beltM: 1.25, deckM: 1.25,
    cabin: { rearBase: 0.01, rearTop: 0.025, frontTop: 0.77, frontBase: 0.88 },
    noseTaper: 0.89, tailTaper: 0.98, roofInset: 0.94, windows: 'cargo',
  },
  'electric-crossover': {
    kind: 'car',
    lengthM: 4.75, widthM: 1.93, heightM: 1.66,
    wheelbaseM: 2.90, wheelRadiusM: 0.43, wheelWidthM: 0.29, clearanceM: 0.27,
    hoodM: 1.00, beltM: 0.95, deckM: 1.12,
    cabin: { rearBase: 0.025, rearTop: 0.203, frontTop: 0.59, frontBase: 0.81,
      fastback: [[0.203, 0.59, 0.88], [0.38, 0.92, 0.99], [0.59, 1, 1]] },
    driverEye: [0.34, 1.31, -0.33],
    driverFovy: 74,
    rimRadiusM: 0.2794,
    noseTaper: 0.93, tailTaper: 0.96, roofInset: 0.84, windows: 'full',
    fascia: 'ev-fastback',
  },
  'robotaxi-shuttle': {
    kind: 'car',
    lengthM: 3.63, widthM: 1.91, heightM: 1.94,
    wheelbaseM: 2.52, wheelRadiusM: 0.31, wheelWidthM: 0.24, clearanceM: 0.18,
    hoodM: 0.99, beltM: 1.01, deckM: 0.99,
    cabin: { rearBase: 0.025, rearTop: 0.10, frontTop: 0.90, frontBase: 0.975 },
    noseTaper: 0.93, tailTaper: 0.93, roofInset: 0.94, windows: 'full',
  },
  'electric-hatchback': {
    kind: 'car',
    lengthM: 4.16, widthM: 1.78, heightM: 1.59,
    wheelbaseM: 2.60, wheelRadiusM: 0.32, wheelWidthM: 0.23, clearanceM: 0.19,
    hoodM: 0.89, beltM: 1.01, deckM: 1.02,
    cabin: { rearBase: 0.055, rearTop: 0.18, frontTop: 0.64, frontBase: 0.79 },
    noseTaper: 0.90, tailTaper: 0.94, roofInset: 0.80, windows: 'full',
  },
  motorcycle: {
    kind: 'bike',
    lengthM: 2.3, widthM: 0.82, heightM: 1.16,
    wheelbaseM: 1.62, wheelRadiusM: 0.32, wheelWidthM: 0.13, clearanceM: 0.16,
    rakeDeg: 34, seatM: 0.7, barRiseM: 0.2,
  },
};

/**
 * Flat, slightly sun-faded 2004 street paint with painted-in shade tones;
 * `paintShade` is the baked lower-body shadow band.
 */
export const PALETTES = {
  'coastal-blue': {
    paint: '#438cbb', paintShade: '#28597d', accent: '#739cb1', trim: '#2a3036',
    chrome: '#b4bbbe', tail: '#bc2f25', interior: '#a2a5a0',
  },
  'candy-lowrider': {
    paint: '#7a2a8c', paintShade: '#4f1b5c', accent: '#d9a441', trim: '#2a2530',
    chrome: '#b9bcc0', tire: '#18181b', hub: '#c9c4b4', whitewall: '#e8e2d2',
    light: '#f2e8b8', tail: '#b3261e', signal: '#e08a24', plate: '#e6e1d3', interior: '#c9b89a',
    sign: '#f0e3a0', shadow: '#1d1d21',
  },
  'fog-sedan': {
    paint: '#6f8291', paintShade: '#4c5b68', accent: '#3d4852', trim: '#2b2e33',
    chrome: '#a9adb2', tire: '#19191c', hub: '#9a9ea3', whitewall: '#d9d4c7',
    light: '#f0e9c4', tail: '#a8261f', signal: '#d98628', plate: '#e3dfd2', interior: '#4a4a4e',
    sign: '#f0e3a0', shadow: '#1d1d21',
  },
  'illuminate-gray': {
    paint: '#8b9196', paintShade: '#61676c', accent: '#2c3034', trim: '#1d2023',
    chrome: '#a9adb2', tire: '#19191c', hub: '#8a8e93', whitewall: '#d9d4c7',
    light: '#f0e9c4', tail: '#a8261f', signal: '#d98628', plate: '#e3dfd2', interior: '#3b3d41',
    sign: '#f0e3a0', shadow: '#1d1d21',
  },
  'bayshore-muscle': {
    paint: '#c2481f', paintShade: '#85300f', accent: '#1e1d1f', trim: '#222225',
    chrome: '#b4b7bb', tire: '#161618', hub: '#8d9197', whitewall: '#d9d4c7',
    light: '#f3ecc8', tail: '#b0241c', signal: '#dc8a2a', plate: '#e3dfd2', interior: '#2a2a2d',
    sign: '#f0e3a0', shadow: '#1d1d21',
  },
  'delorean-stainless': {
    paint: '#bfc2c3', paintShade: '#979da0', accent: '#cdd0d0', trim: '#24262b',
    chrome: '#d9d9d3', vinyl: '#393b41', hub: '#a1a3a3',
    light: '#f5edcf', tail: '#b83a30', signal: '#e68e2c',
    interior: '#39353a', seat: '#aa8568', seatLight: '#c4a184', cabinLight: '#fff2ce',
  },
  'fog-city-cab': {
    paint: '#e3ad1f', paintShade: '#a87a12', accent: '#1f1f22', trim: '#2a2a2e',
    chrome: '#a9adb2', tire: '#19191c', hub: '#8f9398', whitewall: '#e4dfd0',
    light: '#f0e9c4', tail: '#a8261f', signal: '#d98628', plate: '#e3dfd2', interior: '#3a3a3e',
    sign: '#f4ecd0', shadow: '#1d1d21',
  },
  'mission-van': {
    paint: '#d8d2c2', paintShade: '#9c9788', accent: '#2f6e6a', trim: '#33363b',
    chrome: '#9da1a6', tire: '#19191c', hub: '#b9bbb8', whitewall: '#d9d4c7',
    light: '#f0e9c4', tail: '#a8261f', signal: '#d98628', plate: '#e3dfd2', interior: '#55504a',
    sign: '#f0e3a0', shadow: '#1d1d21',
  },
  'twin-peaks-chopper': {
    paint: '#1f4f8a', paintShade: '#12335c', accent: '#d2a03a', trim: '#232428',
    chrome: '#b9bcc0', tire: '#161618', hub: '#a6aaaf', whitewall: '#d9d4c7',
    light: '#f3ecc8', tail: '#b0241c', signal: '#dc8a2a', plate: '#e3dfd2', interior: '#2b2622',
    sign: '#f0e3a0', shadow: '#1d1d21',
  },
  'waymo-pearl': {
    paint: '#efe6d6', paintShade: '#c7b19c', accent: '#35d1b5',
    trim: '#191a1c', vinyl: '#22252d', hub: '#626268', tail: '#ed4034', light: '#fff8e6',
    seat: '#805083', seatLight: '#a06e9c', cabinLight: '#fff2ce',
    sensorShell: '#252932', sensorLens: '#344d64', badge: '#32a5dd',
  },
  'zoox-mint': {
    paint: '#75cfc2', paintShade: '#396e75', accent: '#324855',
    sensorShell: '#2a3e47', sensorLens: '#b1f1df',
  },
  'cruise-coral': {
    paint: '#fc7546', paintShade: '#a74430', accent: '#eee4d5',
    sensorShell: '#efece7', sensorLens: '#363849',
  },
};

export const WHEEL_STYLES = ['steel', 'wire', 'mag', 'whitewall', 'turbine'];
export const LIVERY_STYLES = ['none', 'racing-stripes', 'pinstripe', 'two-tone', 'checker', 'side-band'];
export const LIVERY_VARIANTS = {
  'waymo-i-pace': {
    waymo: {},
    'waymo-blue': { sensorShell: '#274677', sensorLens: '#478dd1' },
  },
};
export const ROOF_STYLES = ['none', 'taxi-sign', 'rack', 'vinyl', 'laser-rack'];
export const SPOILER_STYLES = ['none', 'ducktail', 'wing'];

export const ARCHETYPES = {
  'coastal-convertible': {
    body: 'convertible', palette: 'coastal-blue', wheels: 'mag', livery: 'none',
    roof: 'none', spoiler: 'none',
  },
  'mission-lowrider': {
    body: 'lowrider', palette: 'candy-lowrider', wheels: 'wire', livery: 'pinstripe',
    roof: 'vinyl', spoiler: 'none', hoodScoop: false, rideHeightM: -0.03,
  },
  'sunset-sedan': {
    body: 'sedan', palette: 'fog-sedan', wheels: 'steel', livery: 'none',
    roof: 'none', spoiler: 'none', hoodScoop: false, rideHeightM: 0,
  },
  'bayshore-muscle': {
    body: 'muscle', palette: 'bayshore-muscle', wheels: 'mag', livery: 'racing-stripes',
    roof: 'none', spoiler: 'ducktail', hoodScoop: true, rideHeightM: 0,
  },
  'delorean-dmc-12': {
    body: 'delorean-dmc-12', palette: 'delorean-stainless', wheels: 'turbine',
    roof: 'none', livery: 'none', spoiler: 'none',
  },
  'fog-city-taxi': {
    body: 'sedan', palette: 'fog-city-cab', wheels: 'steel', livery: 'checker',
    roof: 'taxi-sign', spoiler: 'none', hoodScoop: false, rideHeightM: 0,
  },
  'mission-van': {
    body: 'van', palette: 'mission-van', wheels: 'steel', livery: 'side-band',
    roof: 'rack', spoiler: 'none', hoodScoop: false, rideHeightM: 0,
  },
  'high-roof-cargo-van': {
    body: 'high-roof-cargo-van', palette: 'fog-sedan', wheels: 'steel', livery: 'two-tone',
    roof: 'rack', spoiler: 'none', hoodScoop: false, rideHeightM: 0,
  },
  'illuminate-sprinter': {
    body: 'high-roof-cargo-van', palette: 'illuminate-gray', wheels: 'steel', livery: 'none',
    roof: 'laser-rack', spoiler: 'none', hoodScoop: false, rideHeightM: 0,
  },
  'twin-peaks-chopper': {
    body: 'motorcycle', palette: 'twin-peaks-chopper', wheels: 'wire', livery: 'pinstripe',
    roof: 'none', spoiler: 'none', hoodScoop: false, rideHeightM: 0,
  },
  'waymo-i-pace': {
    body: 'electric-crossover', palette: 'waymo-pearl', wheels: 'mag', livery: 'waymo',
    roof: 'vinyl', spoiler: 'none', sensors: 'lidar-dome',
  },
  'zoox-shuttle': {
    body: 'robotaxi-shuttle', palette: 'zoox-mint', wheels: 'steel', livery: 'two-tone',
    roof: 'none', spoiler: 'none', sensors: 'corner-pods',
  },
  'cruise-hatchback': {
    body: 'electric-hatchback', palette: 'cruise-coral', wheels: 'mag', livery: 'side-band',
    roof: 'none', spoiler: 'none', sensors: 'lidar-bar',
  },
};

export const STREET_CARS = Object.keys(ARCHETYPES).filter(id =>
  BODY_STYLES[ARCHETYPES[id].body].kind === 'car' && !ARCHETYPES[id].sensors);
export const SELF_DRIVING_CARS = Object.keys(ARCHETYPES).filter(id => ARCHETYPES[id].sensors);

export const SHOWCASE_LINEUP = [
  { id: 'mission-lowrider', archetype: 'mission-lowrider', position: [-8.6, 0], yawDeg: 28 },
  { id: 'sunset-sedan', archetype: 'sunset-sedan', position: [-5.1, 0], yawDeg: 28 },
  { id: 'bayshore-muscle', archetype: 'bayshore-muscle', position: [-1.6, 0], yawDeg: 28, steerDeg: 18 },
  { id: 'fog-city-taxi', archetype: 'fog-city-taxi', position: [1.9, 0], yawDeg: 28 },
  { id: 'mission-van', archetype: 'mission-van', position: [5.5, 0], yawDeg: 28 },
  { id: 'twin-peaks-chopper', archetype: 'twin-peaks-chopper', position: [8.6, 0.4], yawDeg: 28, steerDeg: 14 },
  { id: 'high-roof-cargo-van', archetype: 'high-roof-cargo-van', position: [12.25, 0], yawDeg: 28 },
  { id: 'coastal-convertible', archetype: 'coastal-convertible', position: [-12.4, 0], yawDeg: 28, occupants: true, surfboard: true },
  { id: 'delorean', archetype: 'delorean-dmc-12', position: [15.75, 0], yawDeg: 28, occupants: false },
];
