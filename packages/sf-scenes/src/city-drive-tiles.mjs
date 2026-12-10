export const driveTileSize = 320;
export const driveTileKey = (x, z) => `${Math.floor(x / driveTileSize)}/${Math.floor(z / driveTileSize)}`;

export function driveTilesAt(x, z, radius, [west, south, east, north]) {
  const size = driveTileSize;
  const cells = [];
  const first = value => Math.floor(value / size);
  for (let col = first(Math.max(west, x - radius)); col <= first(Math.min(east, x + radius)); col++) {
    for (let row = first(Math.max(south, z - radius)); row <= first(Math.min(north, z + radius)); row++) {
      const left = Math.max(west, col * size), right = Math.min(east, (col + 1) * size);
      const top = Math.max(south, row * size), bottom = Math.min(north, (row + 1) * size);
      if (left >= right || top >= bottom) continue;
      const distance = Math.hypot(Math.max(left - x, x - right, 0), Math.max(top - z, z - bottom, 0));
      if (distance <= radius) cells.push({ key: `${col}/${row}`, bounds: [left, top, right, bottom], distance });
    }
  }
  return cells.sort((a, b) => a.distance - b.distance);
}

export function streamDriveTiles({ bounds, radius, hysteresis = 90, maxConcurrent = 3,
  load, remove, onChange, onError }) {
  const ready = new Map();
  const active = new Map();
  const failed = new Set();
  let wanted = [];
  let disposed = false;

  function pump() {
    for (const cell of wanted) {
      if (active.size >= maxConcurrent) break;
      if (ready.has(cell.key) || active.has(cell.key) || failed.has(cell.key)) continue;
      const controller = new AbortController();
      active.set(cell.key, controller);
      Promise.resolve().then(() => load(cell, controller.signal)).then(value => {
        if (controller.signal.aborted) remove(value);
        else ready.set(cell.key, value);
      }, error => {
        if (!controller.signal.aborted) {
          failed.add(cell.key);
          onError?.(error);
        }
      }).finally(() => {
        active.delete(cell.key);
        if (disposed) return;
        pump();
        onChange?.();
      });
    }
  }

  return {
    get size() { return ready.size; },
    get pending() { return active.size; },
    get(key) { return ready.get(key); },
    values() { return ready.values(); },
    update(x, z) {
      if (disposed || !Number.isFinite(x) || !Number.isFinite(z)) return;
      const retained = new Set(driveTilesAt(x, z, radius + hysteresis, bounds).map(({ key }) => key));
      wanted = driveTilesAt(x, z, radius, bounds);
      for (const [key, tile] of ready) if (!retained.has(key)) {
        ready.delete(key);
        remove(tile);
      }
      for (const [key, controller] of active) if (!retained.has(key)) controller.abort();
      for (const key of failed) if (!retained.has(key)) failed.delete(key);
      pump();
    },
    dispose() {
      disposed = true;
      for (const controller of active.values()) controller.abort();
      for (const tile of ready.values()) remove(tile);
      ready.clear();
    },
  };
}
