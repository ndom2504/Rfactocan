/** Downsample a GeoJSON line so a fallback overlay stays short. */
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

function decodeNumber(str: string, index: { i: number }) {
  let result = 0;
  let shift = 0;
  let b: number;
  do {
    b = str.charCodeAt(index.i++) - 63;
    result |= (b & 0x1f) << shift;
    shift += 5;
  } while (b >= 0x20);
  return result & 1 ? ~(result >> 1) : result >> 1;
}

/** Decode a precision-5 polyline into GeoJSON [lng, lat] points. */
export function decodePolyline(encoded: string): [number, number][] {
  const coords: [number, number][] = [];
  const index = { i: 0 };
  let lat = 0;
  let lng = 0;
  while (index.i < encoded.length) {
    lat += decodeNumber(encoded, index);
    lng += decodeNumber(encoded, index);
    coords.push([lng / 1e5, lat / 1e5]);
  }
  return coords;
}

/** Google encoded polyline (precision 5) from GeoJSON [lng, lat] points. */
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

/**
 * Static Images overlay: encode the polyline once as a URI component.
 * Do not prefix `enc:` (styles/v1 path overlay) and do not encode the
 * whole overlay string — that drops the line while pins still render.
 */
export function staticPathOverlay(
  fromLng: number,
  fromLat: number,
  toLng: number,
  toLat: number,
  polyline: string,
  live?: { lng: number; lat: number } | null
) {
  const line = polyline.trim();
  if (!line) {
    throw new Error("empty_polyline");
  }
  const path = `path-6+2563EB-1.0(${encodeURIComponent(line)})`;
  const start = `pin-s-a+28541d(${fromLng},${fromLat})`;
  const end = `pin-s-b+d8b24c(${toLng},${toLat})`;
  const vehicle =
    live && Number.isFinite(live.lng) && Number.isFinite(live.lat)
      ? `pin-s-car+e11d48(${live.lng},${live.lat})`
      : "";
  return [path, start, end, vehicle].filter(Boolean).join(",");
}

/**
 * Explicit Static Images viewport. `auto` + padding on a 1–2 km route
 * zooms Mapbox out to the whole world; a bbox sized to the trip does not.
 * west,south,east,north — GeoJSON order, not lat/lng swapped.
 */
/** Static Images size used in mapboxStaticImageUrl — keep bbox aspect in sync. */
export const STATIC_IMAGE_ASPECT = 800 / 400;

export function routeViewportBbox(
  points: [number, number][],
  minSpanDeg = 0.018,
  aspect = STATIC_IMAGE_ASPECT
): [number, number, number, number] {
  if (!points.length) {
    throw new Error("empty_bbox");
  }
  let minLng = points[0]![0];
  let maxLng = points[0]![0];
  let minLat = points[0]![1];
  let maxLat = points[0]![1];
  for (const [lng, lat] of points) {
    minLng = Math.min(minLng, lng);
    maxLng = Math.max(maxLng, lng);
    minLat = Math.min(minLat, lat);
    maxLat = Math.max(maxLat, lat);
  }
  const midLng = (minLng + maxLng) / 2;
  const midLat = (minLat + maxLat) / 2;
  let spanLng = Math.max(maxLng - minLng, minSpanDeg);
  let spanLat = Math.max(maxLat - minLat, minSpanDeg);
  spanLng += spanLng * 0.36;
  spanLat += spanLat * 0.36;
  const geoAspect = spanLng / spanLat;
  if (geoAspect > aspect) {
    spanLat = spanLng / aspect;
  } else {
    spanLng = spanLat * aspect;
  }
  const west = Math.max(-180, midLng - spanLng / 2);
  const east = Math.min(180, midLng + spanLng / 2);
  const south = Math.max(-85, midLat - spanLat / 2);
  const north = Math.min(85, midLat + spanLat / 2);
  return [west, south, east, north];
}

/** Four-number positions without brackets are lon,lat,zoom,bearing — not a bbox. */
export function mapboxStaticPosition(
  bbox?: [number, number, number, number]
) {
  if (!bbox) return "auto";
  const [west, south, east, north] = bbox.map((n) => Number(n.toFixed(5))) as [
    number,
    number,
    number,
    number,
  ];
  return `[${west},${south},${east},${north}]`;
}

export function mapboxStaticImageUrl(
  token: string,
  overlay: string,
  bbox?: [number, number, number, number]
) {
  const position = mapboxStaticPosition(bbox);
  return `https://api.mapbox.com/styles/v1/mapbox/streets-v12/static/${overlay}/${position}/800x400@2x?access_token=${encodeURIComponent(token)}`;
}

const STATIC_URL_MAX = 7800;

/** Prefer the full route; shrink until the Static Images URL fits. */
export function fitStaticPolyline(
  polyline: string,
  fromLng: number,
  fromLat: number,
  toLng: number,
  toLat: number,
  token: string,
  live?: { lng: number; lat: number } | null
) {
  const pinPoints: [number, number][] = [
    [fromLng, fromLat],
    [toLng, toLat],
  ];
  if (live && Number.isFinite(live.lng) && Number.isFinite(live.lat)) {
    pinPoints.push([live.lng, live.lat]);
  }
  const candidates = [polyline];
  const decoded = decodePolyline(polyline);
  if (decoded.length > 80) {
    candidates.push(encodePolyline(simplifyLine(decoded, 80)));
  }
  if (decoded.length > 40) {
    candidates.push(encodePolyline(simplifyLine(decoded, 40)));
  }
  candidates.push(
    encodePolyline([
      [fromLng, fromLat],
      [toLng, toLat],
    ])
  );
  for (const line of candidates) {
    if (!line) continue;
    const overlay = staticPathOverlay(
      fromLng,
      fromLat,
      toLng,
      toLat,
      line,
      live
    );
    const linePts = decodePolyline(line);
    const bbox = routeViewportBbox(
      linePts.length ? [...pinPoints, ...linePts] : pinPoints
    );
    const url = mapboxStaticImageUrl(token, overlay, bbox);
    if (url.length <= STATIC_URL_MAX) {
      return { overlay, url, polyline: line, bbox };
    }
  }
  return null;
}
