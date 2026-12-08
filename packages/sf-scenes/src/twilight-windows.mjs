import { mergedGeometry } from './landmark-shapes.mjs';

function ringAreaXZ(ring) {
  let area = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, z1] = ring[i];
    const [x2, z2] = ring[(i + 1) % ring.length];
    area += x1 * z2 - x2 * z1;
  }
  return area / 2;
}

function ensureCCW(ring) {
  return ringAreaXZ(ring) > 0 ? [...ring].reverse() : ring;
}

function mergeCollinearRing(ring, maxDeviationM = 0.05) {
  if (ring.length <= 3) return ring;
  const pts = ring.filter((p, i) => {
    const prev = ring[(i - 1 + ring.length) % ring.length];
    return Math.hypot(p[0] - prev[0], p[1] - prev[1]) > 1e-4;
  });
  if (pts.length <= 3) return pts.length >= 3 ? pts : ring;
  let start = 0;
  for (let i = 0; i < pts.length; i++) {
    const prev = pts[(i - 1 + pts.length) % pts.length];
    const curr = pts[i];
    const next = pts[(i + 1) % pts.length];
    const ax = curr[0] - prev[0], az = curr[1] - prev[1];
    const bx = next[0] - curr[0], bz = next[1] - curr[1];
    const la = Math.hypot(ax, az), lb = Math.hypot(bx, bz);
    if (la > 1e-6 && lb > 1e-6 && (ax * bx + az * bz) / (la * lb) < 0.999) {
      start = i;
      break;
    }
  }
  const ordered = [...pts.slice(start), ...pts.slice(0, start)];
  const out = [ordered[0]];
  let skipped = [];
  for (let i = 1; i < ordered.length; i++) {
    const anchor = out[out.length - 1];
    const candidate = ordered[i];
    const next = ordered[(i + 1) % ordered.length];
    const dx = next[0] - anchor[0], dz = next[1] - anchor[1];
    const chordLen = Math.hypot(dx, dz);
    const dotAlong = (candidate[0] - anchor[0]) * dx + (candidate[1] - anchor[1]) * dz;
    const fits = chordLen > 1e-6
      && dotAlong > 0
      && dotAlong < chordLen * chordLen
      && [...skipped, candidate].every(p => {
        const cross = Math.abs((p[0] - anchor[0]) * dz - (p[1] - anchor[1]) * dx);
        return cross / chordLen <= maxDeviationM;
      });
    if (fits) {
      skipped.push(candidate);
    } else {
      out.push(candidate);
      skipped = [];
    }
  }
  return out.length >= 3 ? out : ring;
}

export function hashUnit(seed) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  h ^= h >>> 13;
  h = Math.imul(h, 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function quadMesh(p0, p1, lowY, highY, nx, nz, offset = 0.18) {
  const ox = nx * offset;
  const oz = nz * offset;
  const ax = p0[0] + ox, az = p0[1] + oz;
  const bx = p1[0] + ox, bz = p1[1] + oz;
  return {
    primitive: 'mesh',
    positions: [
      ax, lowY, az,
      bx, lowY, bz,
      bx, highY, bz,
      ax, highY, az,
    ],
    indices: [0, 1, 2, 0, 2, 3],
  };
}

/**
 * Generates scattered warm and cool emissive office window strips on a polygon facade
 * without blowing out the twilight silhouette.
 */
export function buildPolygonTwilightWindows({
  id,
  ring,
  base,
  height,
  minHeightM = 28,
  floorHeightM = 4.2,
  windowHeightM = 1.55,
  bayWidthM = 3.8,
  warmColor = '#ffbe5c',
  coolColor = '#9ecbff',
  warmStrength = 1.5,
  coolStrength = 1.15,
} = {}) {
  if (!ring || ring.length < 3 || height < minHeightM) return [];
  const ccw = mergeCollinearRing(ensureCCW(ring));
  const startY = base + Math.min(10, height * 0.18);
  const endY = base + height - 3.2;
  if (endY <= startY + windowHeightM) return [];

  const warmQuads = [];
  const coolQuads = [];

  // Building-level occupancy and color temperature bias
  const bldgOccupancy = 0.26 + 0.30 * hashUnit(`${id}:occ`);
  const floorCount = Math.floor((endY - startY) / floorHeightM);

  for (let f = 0; f < floorCount; f++) {
    const floorSeed = `${id}:f${f}`;
    // Some floors are completely dark (mechanical / unoccupied), others have active office bands
    const floorActive = hashUnit(`${floorSeed}:act`);
    if (floorActive > bldgOccupancy + 0.22) continue;

    // Wide contiguous band on ~35% of active floors, scattered clusters on the rest
    const isBandFloor = hashUnit(`${floorSeed}:band`) < 0.35;
    const floorY0 = startY + f * floorHeightM;
    const floorY1 = floorY0 + windowHeightM;
    const floorCool = hashUnit(`${floorSeed}:temp`) < 0.24;

    for (let e = 0; e < ccw.length; e++) {
      const a = ccw[e];
      const b = ccw[(e + 1) % ccw.length];
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const len = Math.hypot(dx, dz);
      if (len < 1.6) continue;
      const nx = -dz / len;
      const nz = dx / len;
      const margin = Math.min(1.1, len * 0.12);
      const usable = len - 2 * margin;
      const bays = Math.max(1, Math.floor(usable / bayWidthM));
      const step = usable / bays;
      const inset = Math.min(0.22, step * 0.12);

      let runStart = -1;
      let runCool = floorCool;
      const flushRun = endIdx => {
        if (runStart < 0) return;
        const t0 = (margin + runStart * step + inset) / len;
        const t1 = (margin + endIdx * step - inset) / len;
        if (t1 > t0) {
          const p0 = [a[0] + dx * t0, a[1] + dz * t0];
          const p1 = [a[0] + dx * t1, a[1] + dz * t1];
          const q = quadMesh(p0, p1, floorY0, floorY1, nx, nz, 0.2);
          (runCool ? coolQuads : warmQuads).push(q);
        }
        runStart = -1;
      };

      for (let bay = 0; bay < bays; bay++) {
        const bayHash = hashUnit(`${floorSeed}:e${e}:b${bay}`);
        // Group adjacent bays into office clusters (2-4 bays)
        const clusterHash = hashUnit(`${floorSeed}:e${e}:c${Math.floor(bay / 3)}`);
        const lit = isBandFloor
          ? clusterHash < bldgOccupancy * 1.15 && bayHash < 0.82
          : clusterHash < bldgOccupancy * 0.85 && bayHash < 0.58;
        if (lit) {
          if (runStart < 0) {
            runStart = bay;
            runCool = floorCool ? hashUnit(`${floorSeed}:e${e}:t${bay}`) < 0.78
              : hashUnit(`${floorSeed}:e${e}:t${bay}`) < 0.16;
          }
        } else {
          flushRun(bay);
        }
      }
      flushRun(bays);
    }
  }

  const parts = [];
  if (warmQuads.length) {
    parts.push({
      suffix: 'windows-warm',
      geometry: mergedGeometry(warmQuads),
      color: warmColor,
      emission: { color: warmColor, strength: warmStrength },
      roughness: 0.2,
    });
  }
  if (coolQuads.length) {
    parts.push({
      suffix: 'windows-cool',
      geometry: mergedGeometry(coolQuads),
      color: coolColor,
      emission: { color: coolColor, strength: coolStrength },
      roughness: 0.2,
    });
  }
  return parts;
}

/**
 * Generates scattered warm and cool emissive office window quads along a lofted ring profile
 * (curved superellipse, tapered pyramid, or chamfered tower).
 */
export function buildLoftedTwilightWindows({
  id,
  ringAt,
  lowM,
  highM,
  y,
  floorStepM = 5.5,
  windowHeightM = 1.65,
  occupancy = 0.42,
  offset = 0.26,
  warmColor = '#ffbe5c',
  coolColor = '#9ecbff',
  warmStrength = 1.5,
  coolStrength = 1.15,
  skipFace = null,
}) {
  const warmQuads = [];
  const coolQuads = [];
  let floorIdx = 0;

  for (let h = lowM; h <= highM - windowHeightM; h += floorStepM, floorIdx++) {
    const floorSeed = `${id}:lf${floorIdx}`;
    const floorAct = hashUnit(`${floorSeed}:a`);
    if (floorAct > occupancy + 0.28) continue;

    const isBand = hashUnit(`${floorSeed}:b`) < 0.42;
    const floorCool = hashUnit(`${floorSeed}:c`) < 0.26;
    const ringBot = ensureCCW(ringAt(h));
    const ringTop = ensureCCW(ringAt(h + windowHeightM));
    const n = ringBot.length;

    for (let i = 0; i < n; i++) {
      if (skipFace && skipFace(i, n, h)) continue;
      const next = (i + 1) % n;
      const a0 = ringBot[i], b0 = ringBot[next];
      const a1 = ringTop[i], b1 = ringTop[next];
      const dx = b0[0] - a0[0], dz = b0[1] - a0[1];
      const len = Math.hypot(dx, dz);
      if (len < 1.2) continue;
      const nx = -dz / len, nz = dx / len;

      // Subdivide long flat edges (like pyramid or rectangular faces) into office bays
      const bays = len > 6 ? Math.max(2, Math.floor(len / 4.2)) : 1;
      for (let bay = 0; bay < bays; bay++) {
        const cluster = Math.floor((i * 4 + bay) / 3);
        const cHash = hashUnit(`${floorSeed}:cl${cluster}`);
        const bHash = hashUnit(`${floorSeed}:s${i}:b${bay}`);
        const lit = isBand ? cHash < occupancy * 1.2 && bHash < 0.78
          : cHash < occupancy * 0.9 && bHash < 0.56;
        if (!lit) continue;

        const pad = bays > 1 ? 0.08 : 0.1;
        const u0 = (bay + pad) / bays;
        const u1 = (bay + 1 - pad) / bays;
        const ox = nx * offset, oz = nz * offset;
        const p0x = a0[0] + (b0[0] - a0[0]) * u0 + ox;
        const p0z = a0[1] + (b0[1] - a0[1]) * u0 + oz;
        const p1x = a0[0] + (b0[0] - a0[0]) * u1 + ox;
        const p1z = a0[1] + (b0[1] - a0[1]) * u1 + oz;
        const p2x = a1[0] + (b1[0] - a1[0]) * u1 + ox;
        const p2z = a1[1] + (b1[1] - a1[1]) * u1 + oz;
        const p3x = a1[0] + (b1[0] - a1[0]) * u0 + ox;
        const p3z = a1[1] + (b1[1] - a1[1]) * u0 + oz;

        const quad = {
          primitive: 'mesh',
          positions: [
            p0x, y(h), p0z,
            p1x, y(h), p1z,
            p2x, y(h + windowHeightM), p2z,
            p3x, y(h + windowHeightM), p3z,
          ],
          indices: [0, 1, 2, 0, 2, 3],
        };
        const isCool = floorCool ? hashUnit(`${floorSeed}:t${i}:${bay}`) < 0.78
          : hashUnit(`${floorSeed}:t${i}:${bay}`) < 0.16;
        (isCool ? coolQuads : warmQuads).push(quad);
      }
    }
  }

  const parts = [];
  if (warmQuads.length) {
    parts.push({
      suffix: 'windows-warm',
      geometry: mergedGeometry(warmQuads),
      color: warmColor,
      emission: { color: warmColor, strength: warmStrength },
      roughness: 0.2,
    });
  }
  if (coolQuads.length) {
    parts.push({
      suffix: 'windows-cool',
      geometry: mergedGeometry(coolQuads),
      color: coolColor,
      emission: { color: coolColor, strength: coolStrength },
      roughness: 0.2,
    });
  }
  return parts;
}
