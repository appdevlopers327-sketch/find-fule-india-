export type FuelFilter = 'all' | 'petrol' | 'diesel' | 'cng' | 'ev';

export type FuelCategory = 'petrol' | 'diesel' | 'cng' | 'ev';

export interface LatLngPoint {
  lat: number;
  lng: number;
}

export interface PlaceSuggestion {
  placeId: string;
  mainText: string;
  secondaryText: string;
  fullText: string;
}

export interface LocationInput {
  text: string;
  placeId?: string;
  coordinates?: LatLngPoint;
}

export interface FuelStation {
  id: string;
  name: string;
  address: string;
  fuelTypeLabel: string;
  fuelCategories: FuelCategory[];
  location: LatLngPoint;
  googleMapsUri: string;
  directionsUri: string;
  openNow?: boolean;
  businessStatus?: string;
  evSummary?: string;
  fuelPriceNotes?: string[];
  routeOrderIndex: number;
}

export interface RouteSummary {
  encodedPolyline: string;
  path: LatLngPoint[];
  distanceMeters: number;
  durationSeconds: number;
  origin: LatLngPoint;
  destination: LatLngPoint;
  viewport?: {
    low: LatLngPoint;
    high: LatLngPoint;
  };
}

export interface RouteSearchResponse {
  route: RouteSummary;
  stations: FuelStation[];
  fuelFilter: FuelFilter;
}
