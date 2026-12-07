const epsilon = 1e-8;
export function boundsTree(items) {
  const bounds = [Infinity, -Infinity, Infinity, -Infinity];
  for (const { bounds: b } of items) for (let i = 0; i < 4; i++) {
    bounds[i] = i % 2 ? Math.max(bounds[i], b[i]) : Math.min(bounds[i], b[i]);
  }
  if (items.length <= 8) return { bounds, items };
  const axis = bounds[1] - bounds[0] >= bounds[3] - bounds[2] ? 0 : 2;
  const sorted = [...items].sort((a, b) => a.bounds[axis] - b.bounds[axis]);
  const middle = sorted.length >> 1;
  return { bounds, children: [boundsTree(sorted.slice(0, middle)), boundsTree(sorted.slice(middle))] };
}

export function* boundsQuery(node, bounds) {
  const [x0, x1, y0, y1] = node.bounds;
  if (x0 > bounds[1] + epsilon || x1 < bounds[0] - epsilon || y0 > bounds[3] + epsilon || y1 < bounds[2] - epsilon) return;
  if (node.items) yield* node.items;
  else for (const child of node.children) yield* boundsQuery(child, bounds);
}
