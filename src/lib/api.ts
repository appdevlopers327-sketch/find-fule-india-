import type {
  FuelFilter,
  LatLngPoint,
  LocationInput,
  PlaceSuggestion,
  RouteSearchResponse,
} from '../types/fuel.ts';

export class ApiRequestError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function postJson<T>(url: string, body: unknown, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });

  const payload = (await res.json().catch(() => ({}))) as {
    error?: string;
    code?: string;
  };

  if (res.status === 429 || payload?.code === 'RESOURCE_EXHAUSTED') {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  }

  if (!res.ok) {
    throw new ApiRequestError(
      payload?.error || `Request failed with status ${res.status}`,
      res.status,
      payload?.code
    );
  }

  return payload as T;
}

export async function fetchAutocompleteSuggestions(
  input: string,
  sessionToken: string,
  bias?: LatLngPoint,
  signal?: AbortSignal
): Promise<PlaceSuggestion[]> {
  const data = await postJson<{ suggestions: PlaceSuggestion[] }>(
    '/api/places/autocomplete',
    { input, sessionToken, bias },
    signal
  );
  return data.suggestions ?? [];
}

export async function reverseGeocodeCoords(
  lat: number,
  lng: number
): Promise<{ address: string; location: LatLngPoint; placeId?: string }> {
  return postJson('/api/geocode/reverse', { lat, lng });
}

export async function searchRouteFuelStations(
  origin: LocationInput,
  destination: LocationInput,
  fuelFilter: FuelFilter,
  signal?: AbortSignal
): Promise<RouteSearchResponse> {
  return postJson<RouteSearchResponse>(
    '/api/routes/fuel-stations',
    { origin, destination, fuelFilter },
    signal
  );
}
