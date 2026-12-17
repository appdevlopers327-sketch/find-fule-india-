import { FormEvent, useEffect, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import {
  AlertCircle,
  ArrowUpDown,
  ChevronRight,
  Edit3,
  Fuel,
  List,
  Loader2,
  Map as MapIcon,
  RotateCcw,
  Search,
  Zap,
} from 'lucide-react';
import { FuelMap } from './components/FuelMap.tsx';
import { LocationAutocompleteInput } from './components/LocationAutocompleteInput.tsx';
import { StationDetailsCard } from './components/StationDetailsCard.tsx';
import { searchRouteFuelStations } from './lib/api.ts';
import type {
  FuelFilter,
  FuelStation,
  LocationInput,
  RouteSearchResponse,
} from './types/fuel.ts';

const FUEL_OPTIONS: { id: FuelFilter; label: string }[] = [
  { id: 'all', label: 'All fuel types' },
  { id: 'petrol', label: 'Petrol' },
  { id: 'diesel', label: 'Diesel' },
  { id: 'cng', label: 'CNG' },
  { id: 'ev', label: 'EV Charging' },
];

const POPULAR_INDIA_CORRIDORS: {
  label: string;
  origin: string;
  destination: string;
}[] = [
  { label: 'Mumbai → Pune', origin: 'Mumbai, Maharashtra', destination: 'Pune, Maharashtra' },
  { label: 'New Delhi → Jaipur', origin: 'New Delhi, Delhi', destination: 'Jaipur, Rajasthan' },
  { label: 'Bengaluru → Mysuru', origin: 'Bengaluru, Karnataka', destination: 'Mysuru, Karnataka' },
];

function formatDistance(meters: number): string {
  if (meters < 1000) return `${meters} m`;
  const km = meters / 1000;
  return km >= 100 ? `${Math.round(km)} km` : `${km.toFixed(1)} km`;
}

function formatDuration(seconds: number): string {
  const mins = Math.round(seconds / 60);
  if (mins < 60) return `${mins} min`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${hrs} hr ${rem} min` : `${hrs} hr`;
}

export default function App() {
  const mapsApiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';

  const [quotaExceeded, setQuotaExceeded] = useState(false);
  const [origin, setOrigin] = useState<LocationInput>({ text: '' });
  const [destination, setDestination] = useState<LocationInput>({ text: '' });
  const [fuelFilter, setFuelFilter] = useState<FuelFilter>('all');

  const [routeData, setRouteData] = useState<RouteSearchResponse | null>(null);
  const [selectedStation, setSelectedStation] = useState<FuelStation | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Mobile responsive UI controls
  const [mobileView, setMobileView] = useState<'map' | 'list'>('map');
  const [mobileFormCollapsed, setMobileFormCollapsed] = useState(false);

  useEffect(() => {
    const handleQuotaExceeded = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handleQuotaExceeded);
    return () => {
      window.removeEventListener('gmp-quota-exceeded', handleQuotaExceeded);
    };
  }, []);

  const executeRouteSearch = async (
    nextOrigin: LocationInput,
    nextDestination: LocationInput,
    nextFuelFilter: FuelFilter
  ) => {
    if (!nextOrigin.text.trim() || !nextDestination.text.trim()) {
      setErrorMessage('Please enter both a starting location and a destination.');
      return;
    }

    setIsSearching(true);
    setErrorMessage(null);
    setSelectedStation(null);

    try {
      const response = await searchRouteFuelStations(
        nextOrigin,
        nextDestination,
        nextFuelFilter
      );
      setRouteData(response);
      setMobileFormCollapsed(true);
      setMobileView('map');
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Unable to find route or fuel stations. Please try again.'
      );
    } finally {
      setIsSearching(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void executeRouteSearch(origin, destination, fuelFilter);
  };

  const handleSwapLocations = () => {
    setOrigin(destination);
    setDestination(origin);
    setErrorMessage(null);
  };

  const handleFuelTypeChange = (nextFuel: FuelFilter) => {
    setFuelFilter(nextFuel);
    if (routeData && origin.text.trim() && destination.text.trim() && !isSearching) {
      void executeRouteSearch(origin, destination, nextFuel);
    }
  };

  const handleSelectCorridor = (corridor: { origin: string; destination: string }) => {
    const nextOrigin: LocationInput = { text: corridor.origin };
    const nextDest: LocationInput = { text: corridor.destination };
    setOrigin(nextOrigin);
    setDestination(nextDest);
    void executeRouteSearch(nextOrigin, nextDest, fuelFilter);
  };

  const handleReset = () => {
    setOrigin({ text: '' });
    setDestination({ text: '' });
    setFuelFilter('all');
    setRouteData(null);
    setSelectedStation(null);
    setErrorMessage(null);
    setMobileFormCollapsed(false);
    setMobileView('map');
  };

  const stations = routeData?.stations ?? [];

  return (
    <APIProvider
      apiKey={mapsApiKey}
      language="en"
      region="IN"
      libraries={['marker']}
    >
      <div
        className={`flex flex-col bg-slate-50 text-slate-900 ${
          routeData ? 'h-dvh overflow-hidden' : 'min-h-dvh lg:h-dvh lg:overflow-hidden'
        }`}
      >
        {quotaExceeded && (
          <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
            <span>
              Google Maps Platform quota reached. If you are the app owner, visit{' '}
              <a
                href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                target="_blank"
                rel="noopener noreferrer"
                className="underline font-semibold text-amber-950 hover:text-amber-800"
              >
                maps developer site
              </a>{' '}
              for instructions to update your account.
            </span>
          </div>
        )}

        {/* Top Bar Contract */}
        <header className="h-14 shrink-0 bg-[#0A2540] text-white px-4 lg:px-6 flex items-center justify-between gap-8 border-b border-[#133863]">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              handleReset();
            }}
            className="flex items-center gap-2.5 text-base lg:text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            <span className="w-7 h-7 rounded-lg bg-[#1D4ED8] flex items-center justify-center shrink-0">
              <Fuel className="w-4 h-4 text-white" aria-hidden="true" />
            </span>
            <span>Fuel Finder India</span>
          </a>

          <div className="hidden md:flex items-center gap-6 text-xs font-medium text-blue-100">
            <span className="whitespace-nowrap shrink-0">
              Route Fuel &amp; EV Planner
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {routeData ? (
              <button
                type="button"
                onClick={handleReset}
                className="min-h-[36px] px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold text-white inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>New Search</span>
              </button>
            ) : (
              <span className="text-xs font-medium text-blue-200 whitespace-nowrap shrink-0">
                India Highways &amp; Cities
              </span>
            )}
          </div>
        </header>

        {/* Main Responsive Workspace */}
        <main className="flex-1 min-h-0 flex flex-col lg:flex-row">
          {/* Left Panel (Desktop Sidebar / Mobile Controls & List) */}
          <aside className="w-full lg:w-[430px] xl:w-[450px] shrink-0 bg-white border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col min-h-0">
            {/* Mobile Compact Summary Bar when form is collapsed */}
            {routeData && mobileFormCollapsed && (
              <div className="lg:hidden px-4 py-2.5 bg-white border-b border-slate-200 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#0A2540] truncate">
                    {origin.text} → {destination.text}
                  </p>
                  <p className="text-[11px] text-slate-500 tabular-nums-clean mt-0.5">
                    {formatDistance(routeData.route.distanceMeters)} ·{' '}
                    {formatDuration(routeData.route.durationSeconds)} ·{' '}
                    {stations.length} {stations.length === 1 ? 'station' : 'stations'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileFormCollapsed(false)}
                  className="min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-[#0A2540] hover:bg-slate-50 inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap"
                >
                  <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Edit</span>
                </button>
              </div>
            )}

            {/* Route & Fuel Search Form */}
            <form
              onSubmit={handleSubmit}
              className={`p-4 lg:p-5 border-b border-slate-200 space-y-3.5 ${
                routeData && mobileFormCollapsed ? 'hidden lg:block' : 'block'
              }`}
            >
              <div className="space-y-3 relative">
                <LocationAutocompleteInput
                  label="Starting location"
                  placeholder="Enter starting city, highway, or address"
                  value={origin}
                  onChange={(next) => {
                    setOrigin(next);
                    setErrorMessage(null);
                  }}
                  allowCurrentLocation
                  markerBadge="A"
                  onSubmitSearch={() =>
                    void executeRouteSearch(origin, destination, fuelFilter)
                  }
                />

                <div className="flex items-center justify-end -my-1.5 relative z-10 pr-1">
                  <button
                    type="button"
                    onClick={handleSwapLocations}
                    title="Swap starting location and destination"
                    aria-label="Swap starting location and destination"
                    className="min-h-[36px] px-2.5 py-1 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs font-medium text-slate-600 inline-flex items-center gap-1.5 transition-colors"
                  >
                    <ArrowUpDown className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Swap</span>
                  </button>
                </div>

                <LocationAutocompleteInput
                  label="Destination"
                  placeholder="Enter destination city or address"
                  value={destination}
                  onChange={(next) => {
                    setDestination(next);
                    setErrorMessage(null);
                  }}
                  markerBadge="B"
                  onSubmitSearch={() =>
                    void executeRouteSearch(origin, destination, fuelFilter)
                  }
                />
              </div>

              {/* Fuel Type Selection */}
              <div>
                <span className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Fuel type
                </span>
                <div
                  role="group"
                  aria-label="Select fuel type"
                  className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-3 gap-1.5"
                >
                  {FUEL_OPTIONS.map((opt) => {
                    const active = fuelFilter === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => handleFuelTypeChange(opt.id)}
                        disabled={isSearching}
                        aria-pressed={active}
                        className={`min-h-[40px] px-2.5 py-2 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap truncate ${
                          active
                            ? 'bg-[#0A2540] border-[#0A2540] text-white'
                            : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {errorMessage && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <span>{errorMessage}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={isSearching}
                className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-sm transition-colors"
              >
                {isSearching ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    <span>Finding Route &amp; Stations...</span>
                  </>
                ) : (
                  <>
                    <Search className="w-4 h-4" aria-hidden="true" />
                    <span>Search Route</span>
                  </>
                )}
              </button>
            </form>

            {/* Mobile Map/List View Switcher */}
            {routeData && (
              <div className="lg:hidden px-4 py-2 bg-slate-50 border-b border-slate-200 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setMobileView('map')}
                  className={`min-h-[40px] rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                    mobileView === 'map'
                      ? 'bg-[#0A2540] text-white'
                      : 'bg-white border border-slate-200 text-slate-700'
                  }`}
                >
                  <MapIcon className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Map View</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMobileView('list')}
                  className={`min-h-[40px] rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                    mobileView === 'list'
                      ? 'bg-[#0A2540] text-white'
                      : 'bg-white border border-slate-200 text-slate-700'
                  }`}
                >
                  <List className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Stations ({stations.length})</span>
                </button>
              </div>
            )}

            {/* Desktop Results + Mobile List Container */}
            <div
              className={`flex-1 min-h-0 overflow-y-auto ${
                routeData && mobileView === 'map' ? 'hidden lg:block' : 'block'
              }`}
            >
              {/* Loading Skeletons */}
              {isSearching && (
                <div className="p-4 lg:p-5 space-y-3" aria-busy="true">
                  <div className="h-4 w-44 bg-slate-200 rounded animate-pulse" />
                  {[1, 2, 3, 4].map((idx) => (
                    <div
                      key={idx}
                      className="p-3.5 rounded-xl border border-slate-200 space-y-2"
                    >
                      <div className="h-4 w-3/4 bg-slate-200 rounded animate-pulse" />
                      <div className="h-3 w-full bg-slate-100 rounded animate-pulse" />
                      <div className="h-3 w-1/3 bg-slate-100 rounded animate-pulse" />
                    </div>
                  ))}
                </div>
              )}

              {/* Empty Welcome State (No Route Searched Yet) */}
              {!isSearching && !routeData && (
                <div className="p-4 lg:p-5 space-y-5">
                  <div>
                    <h1 className="text-base font-bold text-[#0A2540]">
                      Plan your fuel stops along the route
                    </h1>
                    <p className="text-xs text-slate-600 leading-relaxed mt-1.5">
                      Enter your starting point and destination anywhere in India to see
                      your complete driving route with petrol pumps, diesel pumps, CNG
                      stations, and EV chargers along highways, exits, and connecting
                      towns.
                    </p>
                  </div>

                  <div>
                    <p className="text-xs font-semibold text-slate-700 mb-2">
                      Quick-start Indian highway routes
                    </p>
                    <div className="space-y-2">
                      {POPULAR_INDIA_CORRIDORS.map((corridor) => (
                        <button
                          key={corridor.label}
                          type="button"
                          onClick={() => handleSelectCorridor(corridor)}
                          className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:border-[#1D4ED8] hover:bg-blue-50/40 text-left flex items-center justify-between gap-2 transition-colors"
                        >
                          <span className="text-xs font-semibold text-[#0A2540]">
                            {corridor.label}
                          </span>
                          <ChevronRight
                            className="w-4 h-4 text-slate-400 shrink-0"
                            aria-hidden="true"
                          />
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Route Summary + Selected Station + Station List */}
              {!isSearching && routeData && (
                <div className="p-4 lg:p-5 space-y-4">
                  {/* Route Overview Metadata */}
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600 pb-3 border-b border-slate-200">
                    <span className="font-bold text-[#0A2540] tabular-nums-clean">
                      {formatDistance(routeData.route.distanceMeters)}
                    </span>
                    <span aria-hidden="true" className="text-slate-300">
                      ·
                    </span>
                    <span className="tabular-nums-clean">
                      {formatDuration(routeData.route.durationSeconds)} drive
                    </span>
                    <span aria-hidden="true" className="text-slate-300">
                      ·
                    </span>
                    <span className="font-semibold text-[#1D4ED8] tabular-nums-clean">
                      {stations.length}{' '}
                      {stations.length === 1 ? 'station found' : 'stations found'}
                    </span>
                  </div>

                  {/* Selected Station Details */}
                  {selectedStation && (
                    <StationDetailsCard
                      station={selectedStation}
                      onClose={() => setSelectedStation(null)}
                    />
                  )}

                  {/* Station List */}
                  {stations.length === 0 ? (
                    <div className="p-5 rounded-2xl border border-slate-200 bg-slate-50 text-center">
                      <p className="text-sm font-semibold text-[#0A2540]">
                        No matching stations found along this route
                      </p>
                      <p className="text-xs text-slate-600 mt-1">
                        Try switching the fuel type filter to &ldquo;All fuel types&rdquo;
                        to see all available pumps and charging stations.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <h2 className="text-xs font-semibold text-slate-500">
                          Stations along route (start to destination)
                        </h2>
                      </div>

                      <ul className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden bg-white">
                        {stations.map((station, idx) => {
                          const isSelected = selectedStation?.id === station.id;
                          const isEvOnly =
                            station.fuelCategories.length === 1 &&
                            station.fuelCategories[0] === 'ev';

                          return (
                            <li key={station.id}>
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedStation(station);
                                  setMobileView('map');
                                }}
                                className={`w-full text-left px-4 py-3.5 min-h-[60px] flex items-start gap-3 transition-colors ${
                                  isSelected
                                    ? 'bg-blue-50/70'
                                    : 'hover:bg-slate-50'
                                }`}
                              >
                                <span
                                  className={`w-7 h-7 rounded-full text-xs font-bold flex items-center justify-center shrink-0 mt-0.5 tabular-nums-clean ${
                                    isSelected
                                      ? 'bg-[#0A2540] text-white'
                                      : 'bg-slate-100 text-[#0A2540]'
                                  }`}
                                >
                                  {idx + 1}
                                </span>

                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5 text-xs font-medium text-[#1D4ED8]">
                                    {isEvOnly ? (
                                      <Zap
                                        className="w-3.5 h-3.5 shrink-0"
                                        aria-hidden="true"
                                      />
                                    ) : (
                                      <Fuel
                                        className="w-3.5 h-3.5 shrink-0"
                                        aria-hidden="true"
                                      />
                                    )}
                                    <span className="truncate">
                                      {station.fuelTypeLabel}
                                    </span>
                                    {station.openNow !== undefined && (
                                      <>
                                        <span aria-hidden="true" className="text-slate-300">
                                          ·
                                        </span>
                                        <span
                                          className={
                                            station.openNow
                                              ? 'text-emerald-700'
                                              : 'text-slate-500'
                                          }
                                        >
                                          {station.openNow ? 'Open' : 'Closed'}
                                        </span>
                                      </>
                                    )}
                                  </div>

                                  <div className="text-sm font-semibold text-[#0A2540] truncate mt-0.5">
                                    {station.name}
                                  </div>

                                  <div className="text-xs text-slate-500 line-clamp-2 mt-0.5">
                                    {station.address}
                                  </div>
                                </div>

                                <ChevronRight
                                  className="w-4 h-4 text-slate-400 shrink-0 mt-2"
                                  aria-hidden="true"
                                />
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </div>
          </aside>

          {/* Right Map Viewport */}
          <section
            aria-label="Interactive route map"
            className={`relative ${
              routeData
                ? mobileView === 'list'
                  ? 'hidden lg:block lg:flex-1'
                  : 'flex-1 min-h-[340px]'
                : 'h-[360px] lg:h-auto lg:flex-1'
            }`}
          >
            <FuelMap
              route={routeData?.route ?? null}
              stations={stations}
              selectedStation={selectedStation}
              onSelectStation={(station) => setSelectedStation(station)}
            />

            {/* Mobile Selected Station Bottom Sheet */}
            {selectedStation && (
              <div className="lg:hidden fixed inset-x-0 bottom-0 z-30 p-3 bg-gradient-to-t from-slate-900/20 to-transparent pointer-events-none">
                <div className="pointer-events-auto max-h-[60dvh] overflow-y-auto rounded-2xl shadow-xl">
                  <StationDetailsCard
                    station={selectedStation}
                    onClose={() => setSelectedStation(null)}
                    compact
                  />
                </div>
              </div>
            )}
          </section>
        </main>
      </div>
    </APIProvider>
  );
}
