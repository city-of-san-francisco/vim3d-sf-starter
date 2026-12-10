const mapSpan = 480;
const gridStep = 50;
const scaleMeters = 100;
const trailLimit = 64;
const trailSpacing = 4;

export function projectMinimap([x, z], center, width, height, scale) {
  return [width / 2 + (x - center.x) * scale, height / 2 + (z - center.z) * scale];
}

export const minimapHeading = yaw => [Math.sin(yaw), Math.cos(yaw)];

function tilePaths({ buildings, streets }) {
  const footprints = new Path2D();
  const centerlines = new Path2D();
  function trace(path, [first, ...rest]) {
    path.moveTo(...first);
    for (const point of rest) path.lineTo(...point);
  }
  for (const polygon of buildings) for (const ring of polygon) {
    trace(footprints, ring);
    footprints.closePath();
  }
  for (const road of streets) trace(centerlines, road);
  return { footprints, centerlines };
}

export function createMinimap(canvas, { span = mapSpan } = {}) {
  const ctx = canvas.getContext('2d');
  const paths = new WeakMap();
  const trail = [];
  let previous;

  return {
    resetTrail() {
      trail.length = 0;
      previous = undefined;
    },
    draw(pose, spawn, tiles = [], pixelRatio = 1) {
      const width = canvas.clientWidth, height = canvas.clientHeight;
      if (!ctx || !width || !height || ![pose.x, pose.z, pose.yaw].every(Number.isFinite)) return;
      const pixelWidth = Math.max(1, Math.round(width * pixelRatio));
      const pixelHeight = Math.max(1, Math.round(height * pixelRatio));
      const resized = canvas.width !== pixelWidth || canvas.height !== pixelHeight;
      if (resized) {
        canvas.width = pixelWidth;
        canvas.height = pixelHeight;
      }
      const currentTiles = [...tiles];
      if (!resized && previous && pose.x === previous.x && pose.z === previous.z && pose.yaw === previous.yaw
        && width === previous.width && height === previous.height && currentTiles.length === previous.tiles.length
        && currentTiles.every((tile, i) => tile === previous.tiles[i])) return;
      previous = { ...pose, width, height, tiles: currentTiles };

      const last = trail.at(-1);
      if (!last || Math.hypot(pose.x - last[0], pose.z - last[1]) >= trailSpacing) {
        trail.push([pose.x, pose.z]);
        if (trail.length > trailLimit) trail.shift();
      }
      const scale = Math.min(width, height) / span;
      const project = point => projectMinimap(point, pose, width, height, scale);
      ctx.setTransform(pixelWidth / width, 0, 0, pixelHeight / height, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 1;
      ctx.strokeStyle = '#747b8338';
      const minX = pose.x - width / (2 * scale), minZ = pose.z - height / (2 * scale);
      ctx.beginPath();
      for (let x = Math.ceil(minX / gridStep) * gridStep; x <= 2 * pose.x - minX; x += gridStep) {
        const [px] = project([x, pose.z]);
        ctx.moveTo(px, 0);
        ctx.lineTo(px, height);
      }
      for (let z = Math.ceil(minZ / gridStep) * gridStep; z <= 2 * pose.z - minZ; z += gridStep) {
        const [, py] = project([pose.x, z]);
        ctx.moveTo(0, py);
        ctx.lineTo(width, py);
      }
      ctx.stroke();

      ctx.save();
      ctx.translate(...project([0, 0]));
      ctx.scale(scale, scale);
      ctx.fillStyle = '#3e4b56';
      ctx.strokeStyle = '#c4ccd2';
      ctx.lineWidth = 1.35 / scale;
      for (const tile of currentTiles) {
        if (!paths.has(tile)) paths.set(tile, tilePaths(tile));
        ctx.fill(paths.get(tile).footprints, 'evenodd');
      }
      for (const tile of currentTiles) ctx.stroke(paths.get(tile).centerlines);
      ctx.restore();

      ctx.strokeStyle = '#f6cd77';
      ctx.lineWidth = 1.5;
      if (spawn) {
        ctx.beginPath();
        ctx.arc(...project([spawn.x, spawn.z]), 4, 0, 2 * Math.PI);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(...project(trail[0]));
      for (let i = 1; i < trail.length; i++) ctx.lineTo(...project(trail[i]));
      ctx.lineTo(width / 2, height / 2);
      ctx.stroke();

      const [dx, dy] = minimapHeading(pose.yaw);
      const marker = (ahead, side) => [width / 2 + ahead * dx - side * dy, height / 2 + ahead * dy + side * dx];
      ctx.beginPath();
      ctx.moveTo(...marker(10, 0));
      ctx.lineTo(...marker(-7, 6));
      ctx.lineTo(...marker(-4, 0));
      ctx.lineTo(...marker(-7, -6));
      ctx.closePath();
      ctx.fillStyle = '#f6cd77';
      ctx.fill();
      ctx.strokeStyle = '#191e26';
      ctx.stroke();

      ctx.font = 'bold 10px ui-monospace, monospace';
      ctx.fillStyle = ctx.strokeStyle = '#c4ccd2';
      ctx.fillText('N', 10, 16);
      ctx.fillText(`${scaleMeters} m`, 10, height - 15);
      const end = 10 + scaleMeters * scale;
      ctx.beginPath();
      ctx.moveTo(10, height - 11);
      ctx.lineTo(10, height - 8);
      ctx.lineTo(end, height - 8);
      ctx.lineTo(end, height - 11);
      ctx.stroke();
    },
  };
}
