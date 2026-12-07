const turn = 2 * Math.PI;
const stone = '#c9b79f';
const trim = '#ddcbb0';
const shadow = '#807366';
const slate = '#41454a';
const clockInk = '#2e2a28';
const dialRadius = 6.7056 / 2;
const stoneLighting = {
  'tower-shaft': 0.15,
  'tower-belfry': 0.088,
  'tower-belfry-sill': 0.17,
  'tower-belfry-cornice': 0.22,
  'tower-upper-plinth': 0.18,
  'tower-upper-stage': 0.23,
  'tower-upper-cornice': 0.27,
  'tower-lantern-plinth': 0.24,
  'tower-lantern-drum': 0.20,
  'tower-lantern-deck': 0.28,
  'tower-cupola-drum': 0.23,
  'tower-cupola-eave': 0.28,
};

function mesh() {
  const geometry = { primitive: 'mesh', positions: [], indices: [] };
  function panel(points) {
    const start = geometry.positions.length / 3;
    geometry.positions.push(...points.flat());
    for (let i = 1; i < points.length - 1; i++) geometry.indices.push(start, start + i, start + i + 1);
  }
  return { geometry, panel };
}

export function ferryBuildingTowerParts({ frame, y, heightScale, lod, night = true }) {
  const { u, v, roofM, shaftWidthM } = frame.towerAnchor;
  const half = shaftWidthM / 2;
  const parts = [];
  const plan = (a, b) => frame.scene(u + a, v + b);
  const at = (a, h, b) => {
    const [x, z] = plan(a, b);
    return [x, y(h), z];
  };
  const face = (side, t, h, d) => {
    if (side === 0) return at(t, h, d);
    if (side === 1) return at(d, h, -t);
    if (side === 2) return at(-t, h, -d);
    return at(-d, h, t);
  };
  const sides = [0, 1, 2, 3];
  const add = (suffix, geometry, color, glow = stoneLighting[suffix] ?? (color === trim ? 0.17 : 0)) => {
    const floodlit = color === stone || color === trim;
    parts.push({ suffix, geometry, color, ...(night && glow && {
      emission: { strength: glow, ...(floodlit && { color: '#ffd99b' }) },
    }) });
  };
  const panels = (suffix, color, draw, glow) => {
    const { geometry, panel } = mesh();
    draw(panel);
    add(suffix, geometry, color, glow);
  };
  const extrude = (suffix, loop, low, high, color) => {
    add(suffix, { primitive: 'extrude', footprint: loop.map(([a, b]) => plan(a, b)),
      base: y(low), height: (high - low) * heightScale }, color);
  };
  const square = (suffix, radius, low, high, color = stone, a = 0, b = 0) => {
    extrude(suffix, [[a - radius, b - radius], [a + radius, b - radius],
      [a + radius, b + radius], [a - radius, b + radius]], low, high, color);
  };
  const circle = (radius, count, a = 0, b = 0) =>
    Array.from({ length: count }, (_, i) => [a + radius * Math.cos(i * turn / count), b + radius * Math.sin(i * turn / count)]);
  const round = (suffix, radius, low, high, color, count = 16, a = 0, b = 0) =>
    extrude(suffix, circle(radius, count, a, b), low, high, color);
  const profile = (suffix, levels, count, color) => {
    const rows = levels.map(([h, radius]) => circle(radius, count).map(([a, b]) => at(a, h, b)));
    panels(suffix, color, panel => {
      panel(rows[0]);
      for (let j = 1; j < rows.length; j++) {
        for (let i = 0; i < count; i++) {
          const next = (i + 1) % count;
          panel([rows[j - 1][i], rows[j][i], rows[j][next], rows[j - 1][next]]);
        }
      }
      panel([...rows.at(-1)].reverse());
    });
  };
  const rectangle = (panel, side, left, right, low, high, depth) => {
    panel([[left, low], [right, low], [right, high], [left, high]].map(([t, h]) => face(side, t, h, depth)));
  };

  square('tower-shaft', half, roofM - 1.2, 44.2);
  square('tower-belfry-sill', half + 0.38, 44.2, 45.35, trim);
  square('tower-belfry', half - 0.22, 45.35, 52.4);
  square('tower-belfry-cornice', half + 0.28, 52.4, 53.6, trim);
  square('tower-upper-plinth', half * 0.74, 53.6, 56.1);
  square('tower-upper-stage', half * 0.57, 56.1, 62.1);
  square('tower-upper-cornice', half * 0.63, 62.1, 62.75, trim);
  round('tower-lantern-plinth', 2.54, 62.75, 63.5, trim, 12);
  round('tower-lantern-drum', 2.1, 63.5, 67.05, stone, 12);
  round('tower-lantern-deck', 2.38, 67.05, 67.7, trim, 16);
  round('tower-cupola-drum', 1.48, 67.7, 71.6, stone, 16);
  round('tower-cupola-eave', 1.62, 71.6, 72.02, trim, 16);
  profile('tower-cupola-dome', [[72.02, 1.59], [72.7, 1.45], [73.4, 1.03], [74.15, 0.39], [74.7, 0.18]],
    lod < 2 ? 12 : 24, slate);
  round('tower-flagpole', 0.084, 74.68, 82.7, '#b5aa91', 8);

  const clockY = 36.75;
  const dialSegments = [16, 24, 36, 48][lod];
  const disk = (suffix, radius, depth, color, glow) => {
    panels(suffix, color, panel => {
      for (const side of sides) {
        panel(circle(radius, dialSegments).map(([a, b]) => face(side, a, clockY + b, depth)));
      }
    }, glow);
  };
  if (lod > 0) {
    disk('clock-bezels', dialRadius + 0.19, half + 0.025, clockInk);
    disk('clock-hour-rings', dialRadius, half + 0.062, '#e6d3b6', 0.12);
    disk('clock-inner-rims', 2.48, half + 0.079, clockInk);
  }
  disk('clock-dials', lod === 0 ? dialRadius : 2.36, half + 0.095, '#edc45f', 0.61);
  const markDepth = half + 0.115;
  const stroke = (panel, side, [x0, h0], [x1, h1], width, depth = markDepth) => {
    const length = Math.hypot(x1 - x0, h1 - h0);
    const dx = (h1 - h0) * width / (2 * length), dh = (x0 - x1) * width / (2 * length);
    panel([[x0 - dx, h0 - dh], [x0 + dx, h0 + dh], [x1 + dx, h1 + dh], [x1 - dx, h1 - dh]]
      .map(([x, h]) => face(side, x, h, depth)));
  };
  if (lod > 0) panels('clock-hands', clockInk, panel => {
    for (const side of sides) {
      // Fixed at 8:20; the scene time controls world lighting, not the hands.
      for (const [fraction, length, width] of [[25 / 36, 1.48, 0.22], [1 / 3, 2.13, 0.14]]) {
        const angle = fraction * turn;
        const dx = Math.sin(angle), dh = Math.cos(angle);
        stroke(panel, side, [-0.31 * dx, clockY - 0.31 * dh], [length * dx, clockY + length * dh], width);
      }
      panel(circle(0.19, 8).map(([a, b]) => face(side, a, clockY + b, markDepth + 0.013)));
    }
  });

  const belfryDepth = half - 0.22;
  const arch = (panel, side, center, width, low, spring, rise, depth) => {
    const points = [[center - width / 2, low], [center + width / 2, low]];
    const steps = lod === 3 ? 8 : 4;
    for (let i = 0; i <= steps; i++) {
      const angle = i * Math.PI / steps;
      points.push([center + width / 2 * Math.cos(angle), spring + rise * Math.sin(angle)]);
    }
    panel(points.map(([t, h]) => face(side, t, h, depth)));
  };
  const openings = (suffix, count, spacing, width, low, spring, rise, depth) => {
    panels(suffix, '#efbd6b', panel => {
      for (const side of sides) for (let i = 0; i < count; i++) {
        arch(panel, side, (i - (count - 1) / 2) * spacing, width, low, spring, rise, depth);
      }
    }, 0.54);
  };
  openings('tower-belfry-windows', 5, 1.98, 1.34, 46.25, 50.63, 0.49, belfryDepth + 0.013);
  openings('tower-upper-windows', 3, 1.68, 1.03, 56.65, 60.6, 0.6, half * 0.57 + 0.013);

  function lantern(suffix, radius, low, high, count) {
    const aperture = circle(radius, count);
    panels(suffix, '#ffd187', panel => {
      for (let i = 0; i < count; i++) {
        const [a, b] = aperture[i], [c, d] = aperture[(i + 1) % count];
        const point = (t, h) => at(a + (c - a) * t, h, b + (d - b) * t);
        panel([point(0.13, low), point(0.13, high), point(0.87, high), point(0.87, low)]);
      }
    }, 0.61);
  }
  lantern('tower-lantern-windows', 2.13, 63.66, 66.9, 12);
  lantern('tower-cupola-windows', 1.505, 67.83, 71.48, 16);
  if (lod === 0) return parts;

  panels('tower-flag', '#e5d6bd', panel => {
    const flag = [[0, 82.42, 0], [1.32, 82.13, 0.27], [2.68, 82.06, -0.13],
      [2.68, 80.49, -0.13], [1.32, 80.57, 0.27], [0, 80.86, 0]].map(args => at(...args));
    for (const indexes of [[0, 1, 4, 5], [1, 2, 3, 4]]) {
      const points = indexes.map(i => flag[i]);
      panel(points);
      panel([...points].reverse());
    }
  });
  if (lod === 1) return parts;

  for (const a of [-1, 1]) for (const b of [-1, 1]) {
    square(`tower-shaft-pilaster-${a > 0 ? 'e' : 'w'}${b > 0 ? 's' : 'n'}`, 0.43, roofM - 1.15, 43.85,
      trim, a * (half - 0.32), b * (half - 0.32));
  }
  square('tower-clock-cornice', half + 0.16, 42.6, 43.12, trim);
  square('tower-upper-sill', half * 0.6, 56.1, 56.55, trim);
  panels('tower-shaft-recesses', shadow, panel => {
    for (const side of sides) {
      for (const [a, h] of [[-2.73, 23.2], [2.73, 23.2], [0, 29.1]]) {
        arch(panel, side, a, 0.52, h, h + 1.23, 0.26, half + 0.012);
      }
      for (let i = -3; i <= 3; i++) rectangle(panel, side, i * 1.31 - 0.43, i * 1.31 + 0.43, 43.27, 44.05, half + 0.012);
    }
  });
  panels('clock-hour-markers', clockInk, panel => {
    for (const side of sides) for (let i = 0; i < 12; i++) {
      const angle = i * turn / 12;
      const rx = Math.sin(angle), rh = Math.cos(angle);
      const point = (a, b) => [rx * b + rh * a, clockY + rh * b - rx * a];
      const label = lod === 2 ? 'I' : ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'][i];
      [...label].forEach((letter, index) => {
        const x = (index - (label.length - 1) / 2) * 0.16;
        const lines = letter === 'X' ? [[-0.07, 2.65, 0.07, 3.18], [0.07, 2.65, -0.07, 3.18]]
          : letter === 'V' ? [[0, 2.65, 0.08, 3.18], [0, 2.65, -0.08, 3.18]]
            : [[0, 2.65, 0, 3.18]];
        for (const [a, b, c, d] of lines) stroke(panel, side, point(x + a, b), point(x + c, d), 0.06);
      });
    }
  });
  if (lod === 2) return parts;

  square('tower-belfry-stringcourse', half + 0.11, 51.83, 52.15, trim);
  square('tower-belfry-dentil-band', half + 0.45, 52.82, 53.1, trim);
  panels('tower-belfry-piers', trim, panel => {
    for (const side of sides) for (let pier = 0; pier < 6; pier++) {
      const center = (pier - 2.5) * 1.98;
      const left = center - 0.21, right = center + 0.21;
      const low = 45.6, high = 52.4, front = belfryDepth + 0.23;
      rectangle(panel, side, left, right, low, high, front);
      panel([face(side, left, low, belfryDepth), face(side, left, low, front),
        face(side, left, high, front), face(side, left, high, belfryDepth)]);
      panel([face(side, right, low, front), face(side, right, low, belfryDepth),
        face(side, right, high, belfryDepth), face(side, right, high, front)]);
    }
  }, 0.14);
  panels('tower-belfry-louvres', '#8e683f', panel => {
    for (const side of sides) for (let bay = -2; bay <= 2; bay++) for (let row = 0; row < 5; row++) {
      const h = 46.52 + row * 0.83;
      rectangle(panel, side, bay * 1.98 - 0.67, bay * 1.98 + 0.67, h, h + 0.105, belfryDepth + 0.022);
    }
  });
  for (const [suffix, radius, low, high, count, width] of [
    ['lantern', 2.13, 63.51, 67.06, 12, 0.1], ['cupola', 1.51, 67.7, 71.62, 16, 0.079],
  ]) {
    panels(`tower-${suffix}-columns`, trim, panel => {
      for (const [a, b] of circle(radius, count)) {
        const ring = circle(width, 6, a, b);
        for (let i = 0; i < ring.length; i++) {
          const [x, z] = ring[i], [nx, nz] = ring[(i + 1) % ring.length];
          panel([at(x, low, z), at(x, high, z), at(nx, high, nz), at(nx, low, nz)]);
        }
      }
    }, 0.21);
  }
  round('tower-finial', 0.25, 74.43, 74.72, '#827659', 10);
  return parts;
}
