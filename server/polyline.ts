import type { LatLngPoint } from '../src/types/fuel.ts';

/**
 * Decodes a Google Maps encoded polyline string into LatLngPoint coordinates.
 */
export function decodePolyline(encoded: string): LatLngPoint[] {
  const points: LatLngPoint[] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    let shift = 0;
    let result = 0;
    let byte = 0;

    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20 && index < encoded.length);

    const deltaLat = result & 1 ? ~(result >> 1) : result >> 1;
    lat += deltaLat;

    shift = 0;
    result = 0;

    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20 && index < encoded.length);

    const deltaLng = result & 1 ? ~(result >> 1) : result >> 1;
    lng += deltaLng;

    points.push({
      lat: lat / 1e5,
      lng: lng / 1e5,
    });
  }

  return points;
}

function encodeSignedNumber(num: number): string {
  let sgnNum = num << 1;
  if (num < 0) {
    sgnNum = ~sgnNum;
  }
  let encoded = '';
  while (sgnNum >= 0x20) {
    encoded += String.fromCharCode((0x20 | (sgnNum & 0x1f)) + 63);
    sgnNum >>= 5;
  }
  encoded += String.fromCharCode(sgnNum + 63);
  return encoded;
}

/**
 * Encodes an array of LatLngPoint coordinates into Google's polyline format.
 */
export function encodePolyline(points: LatLngPoint[]): string {
  let lastLat = 0;
  let lastLng = 0;
  let result = '';

  for (const point of points) {
    const latE5 = Math.round(point.lat * 1e5);
    const lngE5 = Math.round(point.lng * 1e5);

    result += encodeSignedNumber(latE5 - lastLat);
    result += encodeSignedNumber(lngE5 - lastLng);

    lastLat = latE5;
    lastLng = lngE5;
  }

  return result;
}

/**
 * Downsamples a polyline to at most maxPoints while preserving start and end.
 */
export function downsamplePath(points: LatLngPoint[], maxPoints: number): LatLngPoint[] {
  if (points.length <= maxPoints) return points;
  const sampled: LatLngPoint[] = [];
  const step = (points.length - 1) / (maxPoints - 1);
  for (let i = 0; i < maxPoints - 1; i++) {
    sampled.push(points[Math.round(i * step)]);
  }
  sampled.push(points[points.length - 1]);
  return sampled;
}

/**
 * Splits a route path into overlapping corridor polylines so searchAlongRouteParameters
 * covers the entire route including highway exits, nearby towns, and connecting roads.
 */
export function buildCorridorPolylines(
  fullEncoded: string,
  points: LatLngPoint[],
  distanceMeters: number
): string[] {
  if (points.length < 4 || distanceMeters < 60_000) {
    return [fullEncoded];
  }

  const segmentCount = distanceMeters > 240_000 ? 3 : 2;
  const segments: string[] = [];

  for (let i = 0; i < segmentCount; i++) {
    const startRatio = Math.max(0, i / segmentCount - 0.03);
    const endRatio = Math.min(1, (i + 1) / segmentCount + 0.03);

    const startIdx = Math.floor(startRatio * (points.length - 1));
    const endIdx = Math.ceil(endRatio * (points.length - 1));

    const slice = downsamplePath(points.slice(startIdx, endIdx + 1), 160);
    if (slice.length >= 2) {
      segments.push(encodePolyline(slice));
    }
  }

  return segments.length > 0 ? segments : [fullEncoded];
}

/**
 * Finds the nearest point index along the decoded route path to order stations
 * chronologically from origin to destination.
 */
export function findNearestRouteIndex(point: LatLngPoint, path: LatLngPoint[]): number {
  if (path.length === 0) return 0;
  let bestIdx = 0;
  let bestDistSq = Number.POSITIVE_INFINITY;
  const stride = path.length > 400 ? Math.ceil(path.length / 400) : 1;

  for (let i = 0; i < path.length; i += stride) {
    const dLat = point.lat - path[i].lat;
    const dLng = point.lng - path[i].lng;
    const distSq = dLat * dLat + dLng * dLng;
    if (distSq < bestDistSq) {
      bestDistSq = distSq;
      bestIdx = i;
    }
  }

  return bestIdx;
}
