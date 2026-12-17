import type {
  FuelCategory,
  FuelFilter,
  FuelStation,
  LatLngPoint,
  LocationInput,
  PlaceSuggestion,
  RouteSearchResponse,
} from '../src/types/fuel.ts';
import {
  buildCorridorPolylines,
  decodePolyline,
  findNearestRouteIndex,
} from './polyline.ts';

const SOLUTION_ID = 'gmp_mcp_codeassist_v1_aistudio';

export class GoogleMapsApiError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 500, code = 'API_ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function getApiKey(): string {
  const key = process.env.GOOGLE_MAPS_API_KEY || process.env.VITE_GOOGLE_MAPS_API_KEY || '';
  if (!key.trim()) {
    throw new GoogleMapsApiError(
      'Google Maps API key is not configured on the server.',
      503,
      'MISSING_API_KEY'
    );
  }
  return key.trim();
}

function parseGoogleError(status: number, bodyText: string): GoogleMapsApiError {
  try {
    const parsed = JSON.parse(bodyText) as {
      error?: { message?: string; status?: string; code?: number };
    };
    const errStatus = parsed?.error?.status || '';
    const errMsg = parsed?.error?.message || bodyText || 'Google Maps API request failed.';

    if (status === 429 || errStatus === 'RESOURCE_EXHAUSTED') {
      return new GoogleMapsApiError(
        'Google Maps Platform quota reached. Please try again later.',
        429,
        'RESOURCE_EXHAUSTED'
      );
    }
    if (status === 403 || errStatus === 'PERMISSION_DENIED') {
      return new GoogleMapsApiError(
        `Google Maps API permission error: ${errMsg}`,
        403,
        'PERMISSION_DENIED'
      );
    }
    if (status === 400 || errStatus === 'INVALID_ARGUMENT') {
      return new GoogleMapsApiError(
        errMsg || 'Invalid location or route parameters.',
        400,
        'INVALID_ARGUMENT'
      );
    }
    return new GoogleMapsApiError(errMsg, status >= 400 ? status : 500, errStatus || 'API_ERROR');
  } catch {
    return new GoogleMapsApiError(
      bodyText || 'Google Maps API request failed.',
      status >= 400 ? status : 500,
      'API_ERROR'
    );
  }
}

export async function autocompletePlaces(
  input: string,
  sessionToken?: string,
  bias?: LatLngPoint
): Promise<PlaceSuggestion[]> {
  const apiKey = getApiKey();

  const body: Record<string, unknown> = {
    input,
    includedRegionCodes: ['in'],
    regionCode: 'in',
    languageCode: 'en',
  };

  if (sessionToken) {
    body.sessionToken = sessionToken;
  }

  if (bias) {
    body.locationBias = {
      circle: {
        center: { latitude: bias.lat, longitude: bias.lng },
        radius: 50000,
      },
    };
  }

  const res = await fetch('https://places.googleapis.com/v1/places:autocomplete', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': apiKey,
      'X-Goog-FieldMask':
        'suggestions.placePrediction.placeId,suggestions.placePrediction.text.text,suggestions.placePrediction.structuredFormat',
      'X-Goog-Maps-Solution-ID': SOLUTION_ID,
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    throw parseGoogleError(res.status, await res.text());
  }

  const data = (await res.json()) as {
    suggestions?: Array<{
      placePrediction?: {
        placeId?: string;
        text?: { text?: string };
        structuredFormat?: {
          mainText?: { text?: string };
          secondaryText?: { text?: string };
        };
      };
    }>;
  };

  const results: PlaceSuggestion[] = [];
  for (const item of data.suggestions ?? []) {
    const pred = item.placePrediction;
    if (!pred?.placeId || !pred?.text?.text) continue;
    results.push({
      placeId: pred.placeId,
      mainText: pred.structuredFormat?.mainText?.text || pred.text.text,
      secondaryText: pred.structuredFormat?.secondaryText?.text || '',
      fullText: pred.text.text,
    });
  }

  return results;
}

export async function reverseGeocode(
  lat: number,
  lng: number
): Promise<{ address: string; location: LatLngPoint; placeId?: string }> {
  const apiKey = getApiKey();
  const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
  url.searchParams.set('latlng', `${lat},${lng}`);
  url.searchParams.set('language', 'en');
  url.searchParams.set('region', 'in');
  url.searchParams.set('key', apiKey);

  const res = await fetch(url.toString());
  if (!res.ok) {
    throw parseGoogleError(res.status, await res.text());
  }

  const data = (await res.json()) as {
    status: string;
    error_message?: string;
    results?: Array<{
      formatted_address?: string;
      place_id?: string;
      geometry?: { location?: { lat?: number; lng?: number } };
    }>;
  };

  if (data.status === 'OVER_QUERY_LIMIT') {
    throw new GoogleMapsApiError(
      'Google Maps Platform quota reached. Please try again later.',
      429,
      'RESOURCE_EXHAUSTED'
    );
  }
  if (data.status === 'REQUEST_DENIED') {
    throw new GoogleMapsApiError(
      data.error_message || 'Geocoding request denied.',
      403,
      'PERMISSION_DENIED'
    );
  }
  if (data.status !== 'OK' || !data.results?.[0]) {
    return {
      address: `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
      location: { lat, lng },
    };
  }

  const top = data.results[0];
  return {
    address: top.formatted_address || `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
    location: {
      lat: top.geometry?.location?.lat ?? lat,
      lng: top.geometry?.location?.lng ?? lng,
    },
    placeId: top.place_id,
  };
}

function toWaypoint(loc: LocationInput): Record<string, unknown> {
  if (loc.placeId) {
    return { placeId: loc.placeId };
  }
  if (loc.coordinates) {
    return {
      location: {
        latLng: {
          latitude: loc.coordinates.lat,
          longitude: loc.coordinates.lng,
        },
      },
    };
  }
  return { address: loc.text };
}

function parseDurationSeconds(durationStr?: string): number {
  if (!durationStr) return 0;
  const match = durationStr.match(/^(\d+(?:\.\d+)?)s$/);
  return match ? Math.round(Number(match[1])) : 0;
}

interface RawPlace {
  id?: string;
  displayName?: { text?: string };
  formattedAddress?: string;
  shortFormattedAddress?: string;
  location?: { latitude?: number; longitude?: number };
  types?: string[];
  primaryType?: string;
  primaryTypeDisplayName?: { text?: string };
  googleMapsUri?: string;
  googleMapsLinks?: { directionsUri?: string };
  businessStatus?: string;
  currentOpeningHours?: { openNow?: boolean };
  fuelOptions?: {
    fuelPrices?: Array<{
      type?: string;
      price?: { currencyCode?: string; units?: string; nanos?: number };
    }>;
  };
  evChargeOptions?: {
    connectorCount?: number;
    connectorAggregation?: Array<{
      type?: string;
      maxChargeRateKw?: number;
      count?: number;
    }>;
  };
}

function formatFuelEnum(rawType: string): string {
  const map: Record<string, string> = {
    DIESEL: 'Diesel',
    BIO_DIESEL: 'Biodiesel',
    REGULAR_UNLEADED: 'Petrol',
    MIDGRADE: 'Petrol (Midgrade)',
    PREMIUM: 'Petrol (Premium)',
    SP91: 'Petrol (91)',
    SP91_E10: 'Petrol (E10)',
    SP92: 'Petrol (92)',
    SP95: 'Petrol (95)',
    SP95_E10: 'Petrol (95)',
    SP98: 'Petrol (98)',
    SP99: 'Petrol (99)',
    SP100: 'Petrol (100)',
    LPG: 'LPG',
    CNG: 'CNG',
    E80: 'E80',
    E85: 'E85',
    TRUCK_DIESEL: 'Diesel',
  };
  return map[rawType] || rawType.replace(/_/g, ' ');
}

function formatConnectorType(rawType?: string): string {
  if (!rawType) return 'EV Connector';
  return rawType
    .replace(/^EV_CONNECTOR_TYPE_/, '')
    .replace(/_/g, ' ');
}

function classifyStation(place: RawPlace, queryHint: FuelFilter): {
  fuelTypeLabel: string;
  fuelCategories: FuelCategory[];
  evSummary?: string;
  fuelPriceNotes?: string[];
} {
  const categories = new Set<FuelCategory>();
  const nameLower = (place.displayName?.text || '').toLowerCase();
  const types = place.types || [];
  const isEvType =
    place.primaryType === 'electric_vehicle_charging_station' ||
    types.includes('electric_vehicle_charging_station') ||
    Boolean(place.evChargeOptions);
  const isGasType =
    place.primaryType === 'gas_station' || types.includes('gas_station');

  const fuelPriceNotes: string[] = [];
  if (place.fuelOptions?.fuelPrices?.length) {
    for (const fp of place.fuelOptions.fuelPrices) {
      if (!fp.type) continue;
      const upper = fp.type.toUpperCase();
      if (upper.includes('DIESEL')) categories.add('diesel');
      else if (upper.includes('CNG')) categories.add('cng');
      else if (
        upper.includes('UNLEADED') ||
        upper.includes('SP') ||
        upper.includes('MIDGRADE') ||
        upper.includes('PREMIUM')
      ) {
        categories.add('petrol');
      }

      const label = formatFuelEnum(upper);
      if (fp.price?.units && fp.price?.currencyCode) {
        const cents = fp.price.nanos ? Math.round(fp.price.nanos / 1e7) : 0;
        const priceStr =
          cents > 0
            ? `${fp.price.currencyCode} ${fp.price.units}.${String(cents).padStart(2, '0')}`
            : `${fp.price.currencyCode} ${fp.price.units}`;
        fuelPriceNotes.push(`${label}: ${priceStr}`);
      } else {
        fuelPriceNotes.push(label);
      }
    }
  }

  let evSummary: string | undefined;
  if (isEvType) {
    categories.add('ev');
    const ev = place.evChargeOptions;
    if (ev) {
      const parts: string[] = [];
      if (typeof ev.connectorCount === 'number' && ev.connectorCount > 0) {
        parts.push(`${ev.connectorCount} ${ev.connectorCount === 1 ? 'port' : 'ports'}`);
      }
      if (ev.connectorAggregation?.length) {
        const top = ev.connectorAggregation
          .slice(0, 2)
          .map((c) => {
            const label = formatConnectorType(c.type);
            return c.maxChargeRateKw ? `${label} (${Math.round(c.maxChargeRateKw)} kW)` : label;
          })
          .join(', ');
        if (top) parts.push(top);
      }
      if (parts.length > 0) {
        evSummary = parts.join(' · ');
      }
    }
  }

  if (/\bcng\b/i.test(nameLower)) {
    categories.add('cng');
  }

  if (isGasType && categories.size === 0) {
    if (queryHint === 'cng') {
      categories.add('cng');
    } else if (queryHint === 'diesel') {
      categories.add('diesel');
    } else if (queryHint === 'petrol') {
      categories.add('petrol');
    } else {
      categories.add('petrol');
      categories.add('diesel');
    }
  }

  if (categories.size === 0) {
    if (queryHint === 'ev') categories.add('ev');
    else if (queryHint === 'cng') categories.add('cng');
    else if (queryHint === 'diesel') categories.add('diesel');
    else categories.add('petrol');
  }

  const labelParts: string[] = [];
  if (categories.has('petrol') && categories.has('diesel')) {
    labelParts.push('Petrol & Diesel');
  } else {
    if (categories.has('petrol')) labelParts.push('Petrol');
    if (categories.has('diesel')) labelParts.push('Diesel');
  }
  if (categories.has('cng')) labelParts.push('CNG');
  if (categories.has('ev')) labelParts.push('EV Charging');

  const fuelTypeLabel =
    labelParts.length > 0
      ? labelParts.join(' · ')
      : place.primaryTypeDisplayName?.text || 'Fuel Station';

  return {
    fuelTypeLabel,
    fuelCategories: Array.from(categories),
    evSummary,
    fuelPriceNotes: fuelPriceNotes.length > 0 ? Array.from(new Set(fuelPriceNotes)) : undefined,
  };
}

async function searchAlongPolyline(
  apiKey: string,
  textQuery: string,
  encodedPolyline: string,
  includedType?: string
): Promise<RawPlace[]> {
  const fieldMask = [
    'places.id',
    'places.displayName',
    'places.formattedAddress',
    'places.shortFormattedAddress',
    'places.location',
    'places.types',
    'places.primaryType',
    'places.primaryTypeDisplayName',
    'places.fuelOptions',
    'places.evChargeOptions',
    'places.googleMapsUri',
    'places.googleMapsLinks',
    'places.businessStatus',
    'places.currentOpeningHours.openNow',
  ].join(',');

  const body: Record<string, unknown> = {
    textQuery,
    pageSize: 20,
    regionCode: 'in',
    languageCode: 'en',
    searchAlongRouteParameters: {
      polyline: {
        encodedPolyline,
      },
    },
  };

  if (includedType) {
    body.includedType = includedType;
  }

  const res = await fetch('https://places.googleapis.com/v1/places:searchText', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': apiKey,
      'X-Goog-FieldMask': fieldMask,
      'X-Goog-Maps-Solution-ID': SOLUTION_ID,
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    throw parseGoogleError(res.status, await res.text());
  }

  const data = (await res.json()) as { places?: RawPlace[] };
  return data.places ?? [];
}

interface CacheEntry {
  expiresAt: number;
  data: RouteSearchResponse;
}

const routeCache = new Map<string, CacheEntry>();
const CACHE_TTL_MS = 5 * 60 * 1000;

function makeCacheKey(
  origin: LocationInput,
  destination: LocationInput,
  fuelFilter: FuelFilter
): string {
  const o = origin.placeId
    ? `pid:${origin.placeId}`
    : origin.coordinates
      ? `ll:${origin.coordinates.lat.toFixed(4)},${origin.coordinates.lng.toFixed(4)}`
      : `txt:${origin.text.trim().toLowerCase()}`;
  const d = destination.placeId
    ? `pid:${destination.placeId}`
    : destination.coordinates
      ? `ll:${destination.coordinates.lat.toFixed(4)},${destination.coordinates.lng.toFixed(4)}`
      : `txt:${destination.text.trim().toLowerCase()}`;
  return `${o}::${d}::${fuelFilter}`;
}

export async function searchRouteAndFuelStations(
  origin: LocationInput,
  destination: LocationInput,
  fuelFilter: FuelFilter
): Promise<RouteSearchResponse> {
  const cacheKey = makeCacheKey(origin, destination, fuelFilter);
  const cached = routeCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const apiKey = getApiKey();

  const routeRequestBody = {
    origin: toWaypoint(origin),
    destination: toWaypoint(destination),
    travelMode: 'DRIVE',
    routingPreference: 'TRAFFIC_AWARE',
    polylineQuality: 'OVERVIEW',
    computeAlternativeRoutes: false,
    languageCode: 'en',
    regionCode: 'in',
    units: 'METRIC',
  };

  const routeRes = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': apiKey,
      'X-Goog-FieldMask':
        'routes.duration,routes.distanceMeters,routes.polyline.encodedPolyline,routes.viewport,routes.legs.startLocation,routes.legs.endLocation',
      'X-Goog-Maps-Solution-ID': SOLUTION_ID,
    },
    body: JSON.stringify(routeRequestBody),
  });

  if (!routeRes.ok) {
    throw parseGoogleError(routeRes.status, await routeRes.text());
  }

  const routeJson = (await routeRes.json()) as {
    routes?: Array<{
      distanceMeters?: number;
      duration?: string;
      polyline?: { encodedPolyline?: string };
      viewport?: {
        low?: { latitude?: number; longitude?: number };
        high?: { latitude?: number; longitude?: number };
      };
      legs?: Array<{
        startLocation?: { latLng?: { latitude?: number; longitude?: number } };
        endLocation?: { latLng?: { latitude?: number; longitude?: number } };
      }>;
    }>;
  };

  const primaryRoute = routeJson.routes?.[0];
  const encodedPolyline = primaryRoute?.polyline?.encodedPolyline;
  if (!primaryRoute || !encodedPolyline) {
    throw new GoogleMapsApiError(
      'No driving route could be found between these locations. Try selecting a suggestion from the dropdown.',
      404,
      'ROUTE_NOT_FOUND'
    );
  }

  const decodedPath = decodePolyline(encodedPolyline);
  if (decodedPath.length === 0) {
    throw new GoogleMapsApiError('Route path was empty.', 404, 'ROUTE_NOT_FOUND');
  }

  const distanceMeters = primaryRoute.distanceMeters ?? 0;
  const durationSeconds = parseDurationSeconds(primaryRoute.duration);

  const firstLeg = primaryRoute.legs?.[0];
  const lastLeg = primaryRoute.legs?.[primaryRoute.legs.length - 1];
  const routeOrigin: LatLngPoint = {
    lat: firstLeg?.startLocation?.latLng?.latitude ?? decodedPath[0].lat,
    lng: firstLeg?.startLocation?.latLng?.longitude ?? decodedPath[0].lng,
  };
  const routeDestination: LatLngPoint = {
    lat: lastLeg?.endLocation?.latLng?.latitude ?? decodedPath[decodedPath.length - 1].lat,
    lng: lastLeg?.endLocation?.latLng?.longitude ?? decodedPath[decodedPath.length - 1].lng,
  };

  const corridorSegments = buildCorridorPolylines(encodedPolyline, decodedPath, distanceMeters);

  interface SearchTask {
    query: string;
    includedType?: string;
    polyline: string;
    hint: FuelFilter;
  }

  const tasks: SearchTask[] = [];

  if (fuelFilter === 'all') {
    for (const seg of corridorSegments) {
      tasks.push({
        query: 'petrol diesel CNG pump fuel station',
        includedType: 'gas_station',
        polyline: seg,
        hint: 'all',
      });
    }
    // Search EV stations across the full route (and second half if very long)
    tasks.push({
      query: 'EV charging station',
      includedType: 'electric_vehicle_charging_station',
      polyline: encodedPolyline,
      hint: 'ev',
    });
    if (corridorSegments.length > 1) {
      tasks.push({
        query: 'CNG station',
        polyline: encodedPolyline,
        hint: 'cng',
      });
    }
  } else if (fuelFilter === 'petrol') {
    for (const seg of corridorSegments) {
      tasks.push({
        query: 'petrol pump',
        includedType: 'gas_station',
        polyline: seg,
        hint: 'petrol',
      });
    }
  } else if (fuelFilter === 'diesel') {
    for (const seg of corridorSegments) {
      tasks.push({
        query: 'diesel petrol pump',
        includedType: 'gas_station',
        polyline: seg,
        hint: 'diesel',
      });
    }
  } else if (fuelFilter === 'cng') {
    for (const seg of corridorSegments) {
      tasks.push({
        query: 'CNG station pump',
        polyline: seg,
        hint: 'cng',
      });
    }
  } else if (fuelFilter === 'ev') {
    for (const seg of corridorSegments) {
      tasks.push({
        query: 'EV charging station',
        includedType: 'electric_vehicle_charging_station',
        polyline: seg,
        hint: 'ev',
      });
    }
  }

  const settled = await Promise.all(
    tasks.map(async (t) => ({
      hint: t.hint,
      places: await searchAlongPolyline(apiKey, t.query, t.polyline, t.includedType),
    }))
  );

  const stationMap = new Map<string, FuelStation>();

  for (const batch of settled) {
    for (const place of batch.places) {
      if (!place.id || !place.location?.latitude || !place.location?.longitude) continue;
      if (place.businessStatus === 'CLOSED_PERMANENTLY') continue;

      const lat = place.location.latitude;
      const lng = place.location.longitude;
      const name = place.displayName?.text?.trim();
      if (!name) continue;

      const address =
        place.formattedAddress?.trim() ||
        place.shortFormattedAddress?.trim() ||
        `${lat.toFixed(5)}, ${lng.toFixed(5)}`;

      const classified = classifyStation(place, batch.hint);
      const googleMapsUri =
        place.googleMapsUri ||
        `https://www.google.com/maps/place/?q=place_id:${encodeURIComponent(place.id)}`;
      const directionsUri =
        place.googleMapsLinks?.directionsUri ||
        `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&destination_place_id=${encodeURIComponent(
          place.id
        )}&travelmode=driving`;

      const existing = stationMap.get(place.id);
      if (existing) {
        // Merge categories if discovered by multiple fuel queries (e.g. EV + Fuel)
        const mergedCats = Array.from(
          new Set([...existing.fuelCategories, ...classified.fuelCategories])
        );
        existing.fuelCategories = mergedCats;
        const labels: string[] = [];
        if (mergedCats.includes('petrol') && mergedCats.includes('diesel')) {
          labels.push('Petrol & Diesel');
        } else {
          if (mergedCats.includes('petrol')) labels.push('Petrol');
          if (mergedCats.includes('diesel')) labels.push('Diesel');
        }
        if (mergedCats.includes('cng')) labels.push('CNG');
        if (mergedCats.includes('ev')) labels.push('EV Charging');
        existing.fuelTypeLabel = labels.join(' · ') || existing.fuelTypeLabel;
        if (!existing.evSummary && classified.evSummary) {
          existing.evSummary = classified.evSummary;
        }
        continue;
      }

      stationMap.set(place.id, {
        id: place.id,
        name,
        address,
        fuelTypeLabel: classified.fuelTypeLabel,
        fuelCategories: classified.fuelCategories,
        location: { lat, lng },
        googleMapsUri,
        directionsUri,
        openNow: place.currentOpeningHours?.openNow,
        businessStatus: place.businessStatus,
        evSummary: classified.evSummary,
        fuelPriceNotes: classified.fuelPriceNotes,
        routeOrderIndex: findNearestRouteIndex({ lat, lng }, decodedPath),
      });
    }
  }

  const stations = Array.from(stationMap.values()).sort(
    (a, b) => a.routeOrderIndex - b.routeOrderIndex
  );

  const viewport =
    primaryRoute.viewport?.low?.latitude !== undefined &&
    primaryRoute.viewport?.low?.longitude !== undefined &&
    primaryRoute.viewport?.high?.latitude !== undefined &&
    primaryRoute.viewport?.high?.longitude !== undefined
      ? {
          low: {
            lat: primaryRoute.viewport.low.latitude,
            lng: primaryRoute.viewport.low.longitude,
          },
          high: {
            lat: primaryRoute.viewport.high.latitude,
            lng: primaryRoute.viewport.high.longitude,
          },
        }
      : undefined;

  const response: RouteSearchResponse = {
    route: {
      encodedPolyline,
      path: decodedPath,
      distanceMeters,
      durationSeconds,
      origin: routeOrigin,
      destination: routeDestination,
      viewport,
    },
    stations,
    fuelFilter,
  };

  if (routeCache.size > 40) {
    const oldestKey = routeCache.keys().next().value;
    if (oldestKey) routeCache.delete(oldestKey);
  }
  routeCache.set(cacheKey, {
    expiresAt: Date.now() + CACHE_TTL_MS,
    data: response,
  });

  return response;
}
