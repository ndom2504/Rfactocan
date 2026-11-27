/** Downsample a GeoJSON line so the Static Images URL stays under the length cap. */
export function simplifyLine(
  coords: [number, number][],
  maxPoints = 70
): [number, number][] {
  if (coords.length <= maxPoints) return coords;
  const step = (coords.length - 1) / (maxPoints - 1);
  const out: [number, number][] = [];
  for (let i = 0; i < maxPoints; i++) {
    out.push(coords[Math.round(i * step)]!);
  }
  return out;
}

export function staticPathOverlay(
  fromLng: number,
  fromLat: number,
  toLng: number,
  toLat: number,
  line: [number, number][]
) {
  const points = (line.length >= 2 ? line : [[fromLng, fromLat], [toLng, toLat]])
    .map(([lng, lat]) => `${lng},${lat}`)
    .join(",");
  return [
    `path-6+28541d-0.95(${points})`,
    `pin-l-a+28541d(${fromLng},${fromLat})`,
    `pin-l-b+d8b24c(${toLng},${toLat})`,
  ].join(",");
}
