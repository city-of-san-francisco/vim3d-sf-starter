export function buildingStyle({ id, height, style, landmark }) {
  if (!style) return {};
  const hash = [...id].reduce((value, char) => (31 * value + char.charCodeAt(0)) >>> 0, 0);
  return {
    material: landmark ? style.landmarkFacade : style.facades[hash % style.facades.length],
    roofMaterial: !landmark && height <= style.tileRoofMaxHeightM ? style.tileRoof : style.flatRoof,
  };
}
