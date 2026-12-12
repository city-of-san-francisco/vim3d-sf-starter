export function viewportFov(fov, aspect) {
  const minimumLandscapeAspect = 1.9;
  const halfHeight = Math.tan(fov * Math.PI / 360);
  return Math.atan(halfHeight * Math.max(1, minimumLandscapeAspect / aspect)) * 360 / Math.PI;
}
