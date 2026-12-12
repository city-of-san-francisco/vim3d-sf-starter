import district from '../../districts/sutro-tower.json' with { type: 'json' };

/**
 * Places to stand in the explorer, each at its own hour of a late-July day. `from` and `to` are latitude, longitude and
 * metres above the ground, or above the water where there is water, for the eye and for what it looks at. The explorer
 * finds the ground under each from the terrain, so a place can never put the eye underground. `fog` is `hour` for the
 * fog as it comes in on an ordinary evening, `late` for an evening when it stays out at sea until after sunset, or a
 * number to hold the front there (0 is a clear city, 0.46 is through the Golden Gate and over the western avenues, 1 is
 * fog everywhere).
 */
const day = (time) => `2026-07-25T${time}:00-07:00`;
const [sutroLon, sutroLat] = district.origin;

/** The scene `pnpm scene` writes for the explorer: the city's origin and a camera to start from. */
export const exploreName = 'sf-explore';

export const exploreScenes = [
  { id: 'ocean-beach-surf', title: 'Ocean Beach surf', from: [37.7682, -122.5070, 110], to: [37.7694, -122.5140, 0], time: day('18:50'), fog: 'late' },
  { id: 'ocean-beach-sunset', title: 'Ocean Beach sunset', from: [37.7652, -122.5128, 1.7], to: [37.7668, -122.5300, 2], time: day('20:16'), fog: 0 },
  { id: 'outer-break', title: 'The outer break', from: [37.7604, -122.5138, 3.5], to: [37.7618, -122.5190, 1], time: day('17:40'), fog: 'late' },
  { id: 'shoreline', title: 'The shoreline', from: [37.7560, -122.5092, 50], to: [37.7660, -122.5122, 0], time: day('18:30'), fog: 'late' },
  { id: 'golden-gate', title: 'Golden Gate from the Presidio', from: [37.8040, -122.4693, 45], to: [37.8108, -122.4777, 100], time: day('18:10'), fog: 'late' },
  { id: 'gate-over-karl', title: 'The towers over Karl', from: [37.8086, -122.4625, 300], to: [37.8257, -122.4790, 205], time: day('20:18'), fog: 'hour' },
  { id: 'hawk-hill', title: 'Karl from Hawk Hill', from: [37.8255, -122.4995, 150], to: [37.7930, -122.4400, 0], time: day('19:50'), fog: 0.32 },
  { id: 'fog-over-the-park', title: 'Fog over Golden Gate Park', from: [37.7702, -122.4565, 160], to: [37.7690, -122.5000, 10], time: day('20:10'), fog: 'hour' },
  { id: 'stow-lake', title: 'Stow Lake', from: [37.77045, -122.47700, 1.6], to: [37.76950, -122.47850, 10], time: day('17:20'), fog: 'late' },
  { id: 'palace-of-fine-arts', title: 'Palace of Fine Arts', from: [37.8008, -122.4464, 45], to: [37.8029, -122.4484, 15], time: day('14:00'), fog: 0 },
  { id: 'painted-ladies', title: 'Painted Ladies', from: [37.7757, -122.4335, 2], to: [37.7775, -122.4324, 7], time: day('16:40'), fog: 0 },
  { id: 'alamo-square-lawn', title: 'Alamo Square at golden hour', from: [37.7771, -122.4344, 1.7], to: [37.7774, -122.4370, 4], time: day('19:50'), fog: 'late' },
  { id: 'downtown', title: 'Downtown from above', from: [37.7992, -122.3996, 335], to: [37.7951, -122.4029, 80], time: day('15:00'), fog: 0 },
  { id: 'bay-calm', title: 'The bay toward Alcatraz', from: [37.8086, -122.4236, 22], to: [37.8360, -122.4285, 18], time: day('18:00'), fog: 'late' },
  { id: 'bay-bridge-dusk', title: 'Bay Bridge at dusk', from: [37.7914, -122.3887, 2.5], to: [37.7962, -122.3792, 60], time: day('21:05'), fog: 0 },
  { id: 'sutro-tower-dusk', title: 'Sutro Tower above Karl', from: [37.7522, -122.4493, 175], to: [sutroLat, sutroLon, 151], time: day('20:18'), fog: 'hour' },
  { id: 'twin-peaks-night', title: 'The city from Twin Peaks', from: [37.7534, -122.4471, 25], to: [37.7880, -122.4000, 0], time: day('21:20'), fog: 0 },
  { id: 'haight-at-night', title: 'Haight Street at night', from: [37.7697, -122.4472, 1.7], to: [37.7699, -122.4436, 3], time: day('22:10'), fog: 0 },
  { id: 'haight-by-day', title: 'Haight Street by day', from: [37.7699, -122.4478, 1.7], to: [37.7702, -122.4446, 4], time: day('11:00'), fog: 0 },
];
