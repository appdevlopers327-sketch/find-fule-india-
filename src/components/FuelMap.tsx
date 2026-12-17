import { useCallback, useEffect, useRef } from 'react';
import {
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  useAdvancedMarkerRef,
  useApiIsLoaded,
  useApiLoadingStatus,
  APILoadingStatus,
  useMap,
} from '@vis.gl/react-google-maps';
import { LocateFixed, Navigation } from 'lucide-react';
import type { FuelStation, RouteSummary } from '../types/fuel.ts';

interface FuelMapProps {
  route: RouteSummary | null;
  stations: FuelStation[];
  selectedStation: FuelStation | null;
  onSelectStation: (station: FuelStation | null) => void;
}

const INDIA_DEFAULT_CENTER = { lat: 21.1458, lng: 79.0882 };
const INDIA_DEFAULT_ZOOM = 5;

function getCategoryStyle(station: FuelStation): {
  bg: string;
  border: string;
  shortLabel: string;
} {
  const cats = station.fuelCategories;
  if (cats.includes('ev') && cats.length === 1) {
    return { bg: '#0284C7', border: '#0369A1', shortLabel: 'EV' };
  }
  if (cats.includes('cng') && !cats.includes('petrol') && !cats.includes('diesel')) {
    return { bg: '#047857', border: '#065F46', shortLabel: 'CNG' };
  }
  if (cats.includes('diesel') && !cats.includes('petrol')) {
    return { bg: '#0F172A', border: '#020617', shortLabel: 'D' };
  }
  return { bg: '#1D4ED8', border: '#1E40AF', shortLabel: 'F' };
}

interface StationMarkerProps {
  station: FuelStation;
  isSelected: boolean;
  onSelect: (station: FuelStation) => void;
  onCloseInfoWindow: () => void;
}

function StationMarker({
  station,
  isSelected,
  onSelect,
  onCloseInfoWindow,
}: StationMarkerProps) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const style = getCategoryStyle(station);

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={station.location}
        title={`${station.name} (${station.fuelTypeLabel})`}
        zIndex={isSelected ? 50 : 10}
        onClick={() => onSelect(station)}
      >
        <div
          className={`flex items-center justify-center rounded-full text-white font-bold shadow-md transition-transform cursor-pointer ${
            isSelected
              ? 'w-9 h-9 text-xs ring-4 ring-[#0A2540]/30 scale-110'
              : 'w-7 h-7 text-[10px] hover:scale-110'
          }`}
          style={{
            backgroundColor: isSelected ? '#0A2540' : style.bg,
            border: `2px solid #FFFFFF`,
          }}
        >
          {style.shortLabel}
        </div>
      </AdvancedMarker>

      {isSelected && marker && (
        <InfoWindow
          anchor={marker}
          maxWidth={260}
          onCloseClick={onCloseInfoWindow}
        >
          <div className="p-1 text-slate-900">
            <p className="text-[11px] font-semibold text-[#1D4ED8]">
              {station.fuelTypeLabel}
            </p>
            <p className="text-sm font-bold text-[#0A2540] leading-snug mt-0.5">
              {station.name}
            </p>
            <p className="text-xs text-slate-600 mt-1 line-clamp-2">
              {station.address}
            </p>
            <a
              href={station.directionsUri}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2.5 inline-flex items-center gap-1.5 text-xs font-semibold text-[#0A2540] hover:text-[#1D4ED8] underline underline-offset-2"
            >
              <Navigation className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Navigate with Google Maps</span>
            </a>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

interface RouteOverlayProps {
  route: RouteSummary | null;
  selectedStation: FuelStation | null;
}

function RouteOverlay({ route, selectedStation }: RouteOverlayProps) {
  const map = useMap();
  const outerPolylineRef = useRef<google.maps.Polyline | null>(null);
  const innerPolylineRef = useRef<google.maps.Polyline | null>(null);

  const fitRouteBounds = useCallback(() => {
    if (!map || !route || typeof google === 'undefined') return;
    const bounds = new google.maps.LatLngBounds();
    for (const pt of route.path) {
      bounds.extend(pt);
    }
    bounds.extend(route.origin);
    bounds.extend(route.destination);
    map.fitBounds(bounds, { top: 48, right: 48, bottom: 48, left: 48 });
  }, [map, route]);

  useEffect(() => {
    if (!map || typeof google === 'undefined') return;

    if (outerPolylineRef.current) {
      outerPolylineRef.current.setMap(null);
      outerPolylineRef.current = null;
    }
    if (innerPolylineRef.current) {
      innerPolylineRef.current.setMap(null);
      innerPolylineRef.current = null;
    }

    if (!route || route.path.length === 0) {
      return;
    }

    const outer = new google.maps.Polyline({
      path: route.path,
      geodesic: true,
      strokeColor: '#0A2540',
      strokeOpacity: 0.9,
      strokeWeight: 7,
      zIndex: 1,
      map,
    });

    const inner = new google.maps.Polyline({
      path: route.path,
      geodesic: true,
      strokeColor: '#3B82F6',
      strokeOpacity: 1,
      strokeWeight: 4,
      zIndex: 2,
      map,
    });

    outerPolylineRef.current = outer;
    innerPolylineRef.current = inner;

    fitRouteBounds();

    return () => {
      outer.setMap(null);
      inner.setMap(null);
    };
  }, [map, route, fitRouteBounds]);

  useEffect(() => {
    if (!map || !selectedStation) return;
    map.panTo(selectedStation.location);
    const currentZoom = map.getZoom();
    if (currentZoom !== undefined && currentZoom < 12) {
      map.setZoom(13);
    }
  }, [map, selectedStation]);

  if (!route) return null;

  return (
    <button
      type="button"
      onClick={fitRouteBounds}
      title="Fit entire route in view"
      aria-label="Fit entire route in view"
      className="absolute top-3 right-3 z-20 min-h-[40px] px-3 py-2 rounded-xl bg-white/95 backdrop-blur-sm border border-slate-200 shadow-sm text-xs font-semibold text-[#0A2540] hover:bg-slate-50 inline-flex items-center gap-1.5 transition-colors"
    >
      <LocateFixed className="w-4 h-4 text-[#1D4ED8]" aria-hidden="true" />
      <span>Fit Route</span>
    </button>
  );
}

export function FuelMap({
  route,
  stations,
  selectedStation,
  onSelectStation,
}: FuelMapProps) {
  const isLoaded = useApiIsLoaded();
  const loadingStatus = useApiLoadingStatus();

  if (
    loadingStatus === APILoadingStatus.FAILED ||
    loadingStatus === APILoadingStatus.AUTH_FAILURE
  ) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center bg-slate-100 p-6 text-center">
        <p className="text-sm font-semibold text-[#0A2540]">
          Google Maps could not be loaded
        </p>
        <p className="text-xs text-slate-600 mt-1 max-w-sm">
          Please check your network connection or API key configuration in AI Studio
          Secrets.
        </p>
      </div>
    );
  }

  return (
    <div className="relative w-full h-full min-h-[340px] bg-slate-100">
      {!isLoaded && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-slate-50/80">
          <div className="text-xs font-medium text-slate-600">
            Loading Google Maps...
          </div>
        </div>
      )}

      <GoogleMap
        mapId="DEMO_MAP_ID"
        defaultCenter={INDIA_DEFAULT_CENTER}
        defaultZoom={INDIA_DEFAULT_ZOOM}
        gestureHandling="greedy"
        mapTypeControl={false}
        streetViewControl={false}
        fullscreenControl={false}
        internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
        style={{ width: '100%', height: '100%' }}
      >
        <RouteOverlay route={route} selectedStation={selectedStation} />

        {route && (
          <>
            <AdvancedMarker position={route.origin} title="Starting location" zIndex={30}>
              <div className="w-7 h-7 rounded-full bg-[#0A2540] border-2 border-white text-white text-xs font-bold flex items-center justify-center shadow-md">
                A
              </div>
            </AdvancedMarker>

            <AdvancedMarker position={route.destination} title="Destination" zIndex={30}>
              <div className="w-7 h-7 rounded-full bg-[#1D4ED8] border-2 border-white text-white text-xs font-bold flex items-center justify-center shadow-md">
                B
              </div>
            </AdvancedMarker>
          </>
        )}

        {stations.map((station) => (
          <StationMarker
            key={station.id}
            station={station}
            isSelected={selectedStation?.id === station.id}
            onSelect={(st) => onSelectStation(st)}
            onCloseInfoWindow={() => onSelectStation(null)}
          />
        ))}
      </GoogleMap>

      {route && (
        <div className="hidden sm:flex items-center gap-3 absolute bottom-3 left-3 z-20 px-3 py-2 rounded-xl bg-white/95 backdrop-blur-sm border border-slate-200 shadow-sm text-[11px] font-medium text-slate-700">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#1D4ED8]" />
            Fuel
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#0F172A]" />
            Diesel
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#047857]" />
            CNG
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#0284C7]" />
            EV
          </span>
        </div>
      )}
    </div>
  );
}
