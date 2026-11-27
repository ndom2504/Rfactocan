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

function encodeNumber(value: number) {
  let n = value < 0 ? ~(value << 1) : value << 1;
  let out = "";
  while (n >= 0x20) {
    out += String.fromCharCode((0x20 | (n & 0x1f)) + 63);
    n >>= 5;
  }
  out += String.fromCharCode(n + 63);
  return out;
}

/** Google encoded polyline from GeoJSON [lng, lat] points. */
export function encodePolyline(coords: [number, number][]) {
  let lat = 0;
  let lng = 0;
  let out = "";
  for (const [pointLng, pointLat] of coords) {
    const nextLat = Math.round(pointLat * 1e5);
    const nextLng = Math.round(pointLng * 1e5);
    out += encodeNumber(nextLat - lat);
    out += encodeNumber(nextLng - lng);
    lat = nextLat;
    lng = nextLng;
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
  const fallback: [number, number][] = [
    [fromLng, fromLat],
    [toLng, toLat],
  ];
  const points = line.length >= 2 ? line : fallback;
  const encoded = encodePolyline(points);
  return [
    `path-5+28541d-0.95(enc:${encoded})`,
    `pin-s-a+28541d(${fromLng},${fromLat})`,
    `pin-s-b+d8b24c(${toLng},${toLat})`,
  ].join(",");
}

export function staticBbox(
  fromLng: number,
  fromLat: number,
  toLng: number,
  toLat: number
) {
  const minLon = Math.min(fromLng, toLng);
  const maxLon = Math.max(fromLng, toLng);
  const minLat = Math.min(fromLat, toLat);
  const maxLat = Math.max(fromLat, toLat);
  const padLon = Math.max(0.045, (maxLon - minLon) * 0.28 || 0.06);
  const padLat = Math.max(0.035, (maxLat - minLat) * 0.28 || 0.05);
  return `[${(minLon - padLon).toFixed(5)},${(minLat - padLat).toFixed(5)},${(maxLon + padLon).toFixed(5)},${(maxLat + padLat).toFixed(5)}]`;
}

export function mapboxStaticImageUrl(
  token: string,
  overlay: string,
  bbox: string
) {
  return `https://api.mapbox.com/styles/v1/mapbox/streets-v12/static/${encodeURIComponent(overlay)}/${bbox}/800x400@2x?access_token=${encodeURIComponent(token)}&padding=48`;
}
