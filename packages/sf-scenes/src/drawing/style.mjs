import {
  composeRenderPlugins,
  createFrameRenderer,
  createOutlinePlugin,
  createSectionCutPlugin,
  createStudioLightingPlugin,
} from '@constructive-3d/threejs';
import { Color, DoubleSide, Mesh, MeshLambertMaterial, Plane, Vector3 } from 'three';

/** Built-in architectural drawing presets. */
export const DRAWING_PRESETS = Object.freeze({
  architectural: Object.freeze({
    id: 'architectural',
    label: 'Architectural',
    background: 0xf7f5f0,
    capColor: 0x2b2e33,
    secondaryCapColor: 0xd9d4cb,
    outlineColor: 0x1b1d20,
    outlineOpacity: 0.84,
    lineWidth: 1.25,
    skyColor: 0xf8f9fc,
    groundColor: 0xc9c2b8,
    hemisphereIntensity: 0.96,
    directionalLights: Object.freeze([
      Object.freeze({ color: 0xfffcf5, intensity: 0.85, position: Object.freeze([14, 28, 18]) }),
      Object.freeze({ color: 0xdbe6f7, intensity: 0.36, position: Object.freeze([-18, 16, -14]) }),
    ]),
    paperTones: Object.freeze({
      wall: 0xf4f1ea,
      roof: 0xded9cf,
      ground: 0xebe6dc,
      road: 0xe3dfd6,
      park: 0xdce5d4,
      water: 0xd6e3ec,
    }),
  }),
  blueprint: Object.freeze({
    id: 'blueprint',
    label: 'Blueprint',
    background: 0x10233d,
    capColor: 0x24528a,
    secondaryCapColor: 0x183963,
    outlineColor: 0xd8e8ff,
    outlineOpacity: 0.88,
    lineWidth: 1.2,
    skyColor: 0x8bb8f0,
    groundColor: 0x1a3860,
    hemisphereIntensity: 1.05,
    directionalLights: Object.freeze([
      Object.freeze({ color: 0xcce0ff, intensity: 0.8, position: Object.freeze([14, 28, 18]) }),
      Object.freeze({ color: 0x6ea0e0, intensity: 0.4, position: Object.freeze([-18, 16, -14]) }),
    ]),
    paperTones: Object.freeze({
      wall: 0x18365c,
      roof: 0x204775,
      ground: 0x122a4a,
      road: 0x1a3b66,
      park: 0x163d5c,
      water: 0x0c1c33,
    }),
  }),
  ink: Object.freeze({
    id: 'ink',
    label: 'Ink & Graphite',
    background: 0xffffff,
    capColor: 0x1d1f22,
    secondaryCapColor: 0xe2e4e8,
    outlineColor: 0x121315,
    outlineOpacity: 0.9,
    lineWidth: 1.3,
    skyColor: 0xffffff,
    groundColor: 0xc8c8c8,
    hemisphereIntensity: 0.98,
    directionalLights: Object.freeze([
      Object.freeze({ color: 0xffffff, intensity: 0.8, position: Object.freeze([14, 28, 18]) }),
      Object.freeze({ color: 0xe8ecf2, intensity: 0.35, position: Object.freeze([-18, 16, -14]) }),
    ]),
    paperTones: Object.freeze({
      wall: 0xfafaf8,
      roof: 0xe8e8e4,
      ground: 0xf2f2ef,
      road: 0xeaeae6,
      park: 0xeef2ea,
      water: 0xe6edf2,
    }),
  }),
});

export const DRAWING_PRESET_NAMES = Object.freeze(Object.keys(DRAWING_PRESETS));

export const DEFAULT_TONE_MATCHERS = Object.freeze([
  Object.freeze({ tone: 'water', pattern: /(?:^|[-_/])(water|bay|ocean|creek|sea|tide|flood|pond|lake|surge)\b/i }),
  Object.freeze({ tone: 'park', pattern: /(?:^|[-_/])(park|lawn|grass|tree|canopy|foliage|garden|plaza|planting|shrub|meadow)\b/i }),
  Object.freeze({ tone: 'road', pattern: /(?:^|[-_/])(road|street|highway|avenue|lane|bikeway|sidewalk|asphalt|track|rail|bridge|pier|wharf|paving)\b/i }),
  Object.freeze({ tone: 'ground', pattern: /(?:^|[-_/])(terrain|ground|apron|hill|horizon|parcel|base|shoreline)\b/i }),
  Object.freeze({ tone: 'roof', pattern: /(?:^|[-_/])(roof|dome|spire|tower|parapet|crown|deck)\b/i }),
]);

export function resolveDrawingPreset(preset = 'architectural') {
  if (typeof preset === 'string') {
    const found = DRAWING_PRESETS[preset];
    if (!found) {
      throw new Error(`Unknown drawing preset "${preset}". Expected one of: ${DRAWING_PRESET_NAMES.join(', ')}`);
    }
    return found;
  }
  if (preset && typeof preset === 'object') {
    const base = DRAWING_PRESETS[preset.base ?? 'architectural'] ?? DRAWING_PRESETS.architectural;
    return {
      ...base,
      ...preset,
      paperTones: { ...base.paperTones, ...(preset.paperTones ?? {}) },
    };
  }
  return DRAWING_PRESETS.architectural;
}

function isSceneFurniture(object) {
  for (let node = object; node; node = node.parent) {
    if (node.userData?.constructive3dHelper || node.userData?.constructive3dWorld) return true;
  }
  return false;
}

function objectPath(object) {
  for (let node = object; node; node = node.parent) {
    if (typeof node.name === 'string' && node.name.startsWith('/')) return node.name;
  }
  return object.name || '';
}

function matchesRule(matcher, path, mesh) {
  if (!matcher) return false;
  if (typeof matcher === 'function') return Boolean(matcher(path, mesh));
  if (matcher instanceof RegExp) return matcher.test(path);
  if (typeof matcher === 'string') return path.toLowerCase().includes(matcher.toLowerCase());
  if (Array.isArray(matcher)) return matcher.some(item => matchesRule(item, path, mesh));
  return false;
}

/**
 * Builds Three.js clipping planes from a horizontal cut height and optional vertical/arbitrary
 * cutaway specs (`{ normal: [nx, ny, nz], through: [x, y, z] }`).
 */
export function buildSectionPlanes({ cutY = null, clip = [] } = {}) {
  const planes = [];
  if (typeof cutY === 'number' && Number.isFinite(cutY)) {
    planes.push(new Plane(new Vector3(0, -1, 0), cutY));
  }
  for (const spec of clip ?? []) {
    if (spec instanceof Plane) {
      planes.push(spec);
      continue;
    }
    if (!spec?.normal || !spec?.through) continue;
    const normal = new Vector3(spec.normal[0], spec.normal[1], spec.normal[2]);
    if (normal.lengthSq() === 0) continue;
    normal.normalize();
    const through = new Vector3(spec.through[0], spec.through[1], spec.through[2]);
    planes.push(new Plane().setFromNormalAndCoplanarPoint(normal, through));
  }
  return planes;
}

/**
 * Native Constructive3DRenderPlugin that swaps visible scene meshes to matte paper-tone Lambert materials
 * during rendering and restores original materials in `afterScene`.
 */
export function createPaperTonePlugin(options = {}) {
  let tones = { ...DRAWING_PRESETS.architectural.paperTones, ...(options.tones ?? {}) };
  let enabled = options.enabled ?? true;
  const matchers = options.matchers ?? DEFAULT_TONE_MATCHERS;
  const preserve = options.preserve ?? [];
  const opacityThreshold = options.opacityThreshold ?? 0.2;

  const pool = new Map();
  const swapped = [];

  const getMaterial = toneKey => {
    let material = pool.get(toneKey);
    const hex = tones[toneKey] ?? tones.wall ?? 0xf4f1ea;
    if (!material) {
      material = new MeshLambertMaterial({ color: new Color(hex), side: DoubleSide });
      pool.set(toneKey, material);
    } else {
      material.color.set(hex);
    }
    return material;
  };

  const resolveToneKey = (path, mesh) => {
    for (const { tone, pattern } of matchers) {
      if (matchesRule(pattern, path, mesh)) return tone;
    }
    return 'wall';
  };

  const restoreSwaps = () => {
    for (const [mesh, original] of swapped) mesh.material = original;
    swapped.length = 0;
  };

  return {
    name: 'sf-drawing-paper-tone',
    isEnabled() {
      return enabled;
    },
    setEnabled(next) {
      enabled = Boolean(next);
    },
    setTones(nextTones) {
      tones = { ...tones, ...nextTones };
      for (const [key, material] of pool) {
        if (key in tones) material.color.set(tones[key]);
      }
    },
    beforeScene({ scene }) {
      restoreSwaps();
      if (!enabled) return;
      scene.traverseVisible(object => {
        if (!(object instanceof Mesh) || isSceneFurniture(object)) return;
        const primary = Array.isArray(object.material) ? object.material[0] : object.material;
        if (!primary || !primary.visible) return;
        if (primary.transparent && primary.opacity < opacityThreshold) return;
        const path = objectPath(object);
        if (matchesRule(preserve, path, object)) return;
        const paperMaterial = getMaterial(resolveToneKey(path, object));
        swapped.push([object, object.material]);
        object.material = paperMaterial;
      });
    },
    afterScene() {
      restoreSwaps();
    },
    dispose() {
      restoreSwaps();
      for (const material of pool.values()) material.dispose();
      pool.clear();
    },
  };
}

/**
 * Composes `@constructive-3d/threejs`'s native studio lighting, paper-tone override, section-cut, and
 * object-ID outline plugins into a single configurable architectural drawing style.
 */
export function createDrawingStyle(options = {}) {
  let preset = resolveDrawingPreset(options.preset);
  let cutY = options.cutY ?? null;
  let clip = [...(options.clip ?? [])];
  let overOffset = options.overOffset ?? null;
  const overheadMatch = options.overheadMatch ?? null;
  const dashMatch = options.dashMatch ?? null;
  const secondaryCapMatch = options.secondaryCapMatch ?? null;
  const preserveMaterials = options.preserveMaterials ?? [];
  let outlineLineWidth = options.lineWidth ?? preset.lineWidth;

  let mainPlanes = buildSectionPlanes({ cutY, clip });
  let overPlanes = typeof cutY === 'number' && typeof overOffset === 'number'
    ? buildSectionPlanes({ cutY: cutY + overOffset, clip })
    : mainPlanes;

  const rebuildPlanes = () => {
    mainPlanes = buildSectionPlanes({ cutY, clip });
    overPlanes = typeof cutY === 'number' && typeof overOffset === 'number'
      ? buildSectionPlanes({ cutY: cutY + overOffset, clip })
      : mainPlanes;
    section.setPlanes(mainPlanes);
  };

  const studio = createStudioLightingPlugin({
    background: options.background !== undefined ? options.background : preset.background,
    skyColor: options.skyColor ?? preset.skyColor,
    groundColor: options.groundColor ?? preset.groundColor,
    hemisphereIntensity: options.hemisphereIntensity ?? preset.hemisphereIntensity,
    directionalLights: options.directionalLights ?? preset.directionalLights,
    overrideSceneLighting: options.overrideSceneLighting ?? true,
  });

  const paper = createPaperTonePlugin({
    tones: { ...preset.paperTones, ...(options.paperTones ?? {}) },
    matchers: options.toneMatchers,
    preserve: preserveMaterials,
    enabled: options.paperMode ?? true,
  });

  const section = createSectionCutPlugin({
    planes: mainPlanes,
    capColor: options.capColor !== undefined ? options.capColor : preset.capColor,
    enabled: options.sectionEnabled ?? true,
    resolvePlanes: overheadMatch
      ? ({ mesh, path }) => (matchesRule(overheadMatch, path ?? mesh.name ?? '', mesh) ? overPlanes : undefined)
      : options.resolvePlanes,
    resolveCapColor: options.resolveCapColor ?? (secondaryCapMatch
      ? ({ mesh, path }) => (matchesRule(secondaryCapMatch, path ?? mesh.name ?? '', mesh)
        ? preset.secondaryCapColor
        : undefined)
      : undefined),
    resolveDash: options.resolveDash ?? (dashMatch
      ? ({ mesh, path }) => matchesRule(dashMatch, path ?? mesh.name ?? '', mesh)
      : undefined),
    filter: options.sectionFilter,
  });

  const outline = createOutlinePlugin({
    color: options.outlineColor ?? preset.outlineColor,
    opacity: options.outlineOpacity ?? preset.outlineOpacity,
    lineWidth: typeof outlineLineWidth === 'function'
      ? outlineLineWidth
      : (_w, h) => outlineLineWidth * Math.max(1, h / 900),
    opacityThreshold: options.outlineOpacityThreshold ?? 0.2,
    filter: options.outlineFilter,
    resolveId: options.resolveId,
    enabled: options.outlineEnabled ?? true,
  });

  const plugin = composeRenderPlugins(studio, paper, section, outline);

  return {
    plugin,
    studio,
    paper,
    section,
    outline,
    getState() {
      return {
        preset: preset.id,
        cutY,
        clip: [...clip],
        overOffset,
        paperMode: paper.isEnabled(),
        outlineEnabled: outline.isEnabled(),
        sectionEnabled: section.isEnabled(),
        lineWidth: outlineLineWidth,
      };
    },
    setPreset(nextPreset) {
      preset = resolveDrawingPreset(nextPreset);
      studio.setBackground(preset.background);
      paper.setTones(preset.paperTones);
      section.setCapColor(preset.capColor);
      outline.setColor(preset.outlineColor);
      outline.setOpacity(preset.outlineOpacity);
      outlineLineWidth = preset.lineWidth;
      outline.setLineWidth((_w, h) => outlineLineWidth * Math.max(1, h / 900));
    },
    setCutHeight(nextCutY) {
      cutY = typeof nextCutY === 'number' && Number.isFinite(nextCutY) ? nextCutY : null;
      rebuildPlanes();
    },
    setOverOffset(nextOverOffset) {
      overOffset = typeof nextOverOffset === 'number' && Number.isFinite(nextOverOffset) ? nextOverOffset : null;
      rebuildPlanes();
    },
    setClipPlanes(nextClip) {
      clip = [...(nextClip ?? [])];
      rebuildPlanes();
    },
    setPaperMode(enabled) {
      paper.setEnabled(enabled);
    },
    setOutlineEnabled(enabled) {
      outline.setEnabled(enabled);
    },
    setSectionEnabled(enabled) {
      section.setEnabled(enabled);
    },
    setLineWidth(width) {
      outlineLineWidth = width;
      outline.setLineWidth(typeof width === 'function'
        ? width
        : (_w, h) => outlineLineWidth * Math.max(1, h / 900));
    },
    dispose() {
      plugin.dispose?.();
    },
  };
}

/**
 * Creates a native `@constructive-3d/threejs` `ComposedFrameRenderer` configured with the section-cut
 * drawing style, ready to pass directly to `new Constructive3DPlayer(scene, { renderer })`.
 */
export function createDrawingRenderer(webglRenderer, options = {}) {
  const style = createDrawingStyle(options);
  const renderer = createFrameRenderer(webglRenderer, { plugins: [style.plugin] });
  return {
    renderer,
    style,
    dispose() {
      renderer.dispose();
    },
  };
}
