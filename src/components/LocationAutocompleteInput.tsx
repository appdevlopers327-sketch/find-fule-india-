import { useEffect, useId, useRef, useState } from 'react';
import { Crosshair, Loader2, MapPin, X } from 'lucide-react';
import { fetchAutocompleteSuggestions, reverseGeocodeCoords } from '../lib/api.ts';
import type { LocationInput, PlaceSuggestion } from '../types/fuel.ts';

interface LocationAutocompleteInputProps {
  label: string;
  placeholder: string;
  value: LocationInput;
  onChange: (next: LocationInput) => void;
  allowCurrentLocation?: boolean;
  markerBadge: 'A' | 'B';
  onSubmitSearch?: () => void;
}

function generateSessionToken(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function LocationAutocompleteInput({
  label,
  placeholder,
  value,
  onChange,
  allowCurrentLocation = false,
  markerBadge,
  onSubmitSearch,
}: LocationAutocompleteInputProps) {
  const inputId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const sessionTokenRef = useRef<string>(generateSessionToken());
  const skipNextFetchRef = useRef<boolean>(false);

  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [isFetching, setIsFetching] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(-1);

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  useEffect(() => {
    if (skipNextFetchRef.current) {
      skipNextFetchRef.current = false;
      return;
    }

    const query = value.text.trim();
    if (query.length < 2 || value.placeId || value.coordinates) {
      setSuggestions([]);
      setIsFetching(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setIsFetching(true);
      try {
        const results = await fetchAutocompleteSuggestions(
          query,
          sessionTokenRef.current,
          undefined,
          controller.signal
        );
        if (!controller.signal.aborted) {
          setSuggestions(results);
          setActiveIndex(-1);
          setIsOpen(results.length > 0);
        }
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          setSuggestions([]);
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsFetching(false);
        }
      }
    }, 300);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [value.text, value.placeId, value.coordinates]);

  const handleSelectSuggestion = (item: PlaceSuggestion) => {
    skipNextFetchRef.current = true;
    sessionTokenRef.current = generateSessionToken();
    setSuggestions([]);
    setIsOpen(false);
    setActiveIndex(-1);
    setGpsError(null);
    onChange({
      text: item.fullText,
      placeId: item.placeId,
    });
  };

  const handleUseCurrentLocation = () => {
    if (!navigator.geolocation) {
      setGpsError('Location services are not supported by this browser.');
      return;
    }
    setGpsError(null);
    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { latitude, longitude } = pos.coords;
        try {
          const resolved = await reverseGeocodeCoords(latitude, longitude);
          skipNextFetchRef.current = true;
          setSuggestions([]);
          setIsOpen(false);
          onChange({
            text: resolved.address,
            placeId: resolved.placeId,
            coordinates: resolved.location,
          });
        } catch {
          skipNextFetchRef.current = true;
          onChange({
            text: `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`,
            coordinates: { lat: latitude, lng: longitude },
          });
        } finally {
          setIsLocating(false);
        }
      },
      (err) => {
        setIsLocating(false);
        if (err.code === err.PERMISSION_DENIED) {
          setGpsError('Location permission denied. Type your starting city or address.');
        } else {
          setGpsError('Unable to detect GPS location. Please type your starting location.');
        }
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  return (
    <div ref={containerRef} className="relative">
      <label
        htmlFor={inputId}
        className="block text-xs font-semibold text-slate-700 mb-1.5"
      >
        {label}
      </label>

      <div className="relative flex items-center">
        <span
          aria-hidden="true"
          className={`absolute left-3 w-5 h-5 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 ${
            markerBadge === 'A'
              ? 'bg-[#0A2540] text-white'
              : 'bg-[#1D4ED8] text-white'
          }`}
        >
          {markerBadge}
        </span>

        <input
          id={inputId}
          type="text"
          value={value.text}
          onChange={(e) => {
            setGpsError(null);
            onChange({ text: e.target.value });
          }}
          onFocus={() => {
            if (suggestions.length > 0 && !value.placeId) {
              setIsOpen(true);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' && suggestions.length > 0) {
              e.preventDefault();
              setIsOpen(true);
              setActiveIndex((prev) => (prev + 1) % suggestions.length);
            } else if (e.key === 'ArrowUp' && suggestions.length > 0) {
              e.preventDefault();
              setActiveIndex((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
            } else if (e.key === 'Enter') {
              if (isOpen && activeIndex >= 0 && suggestions[activeIndex]) {
                e.preventDefault();
                handleSelectSuggestion(suggestions[activeIndex]);
              } else if (onSubmitSearch) {
                setIsOpen(false);
                onSubmitSearch();
              }
            } else if (e.key === 'Escape') {
              setIsOpen(false);
            }
          }}
          placeholder={placeholder}
          autoComplete="off"
          aria-expanded={isOpen}
          aria-autocomplete="list"
          className={`w-full min-h-[44px] pl-10 ${
            allowCurrentLocation ? 'pr-20' : 'pr-10'
          } py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-xl placeholder:text-slate-400 focus:outline-none focus:border-[#1D4ED8] focus:ring-2 focus:ring-[#1D4ED8]/15 transition-colors`}
        />

        <div className="absolute right-1.5 flex items-center gap-0.5">
          {isFetching && (
            <Loader2
              className="w-4 h-4 text-slate-400 animate-spin mr-1.5"
              aria-hidden="true"
            />
          )}

          {value.text.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setSuggestions([]);
                setIsOpen(false);
                setGpsError(null);
                onChange({ text: '' });
              }}
              aria-label={`Clear ${label}`}
              className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          )}

          {allowCurrentLocation && (
            <button
              type="button"
              onClick={handleUseCurrentLocation}
              disabled={isLocating}
              title="Use current GPS location"
              aria-label="Use current GPS location"
              className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-[#0A2540] hover:bg-blue-50 disabled:opacity-50 transition-colors"
            >
              {isLocating ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Crosshair className="w-4 h-4" />
              )}
            </button>
          )}
        </div>
      </div>

      {gpsError && (
        <p className="mt-1 text-xs text-red-600" role="alert">
          {gpsError}
        </p>
      )}

      {isOpen && suggestions.length > 0 && (
        <ul
          role="listbox"
          aria-label={`${label} suggestions`}
          className="absolute z-40 left-0 right-0 mt-1.5 bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden max-h-64 overflow-y-auto divide-y divide-slate-100"
        >
          {suggestions.map((item, idx) => (
            <li key={item.placeId} role="option" aria-selected={idx === activeIndex}>
              <button
                type="button"
                onClick={() => handleSelectSuggestion(item)}
                className={`w-full text-left px-3.5 py-2.5 min-h-[44px] flex items-start gap-2.5 transition-colors ${
                  idx === activeIndex ? 'bg-blue-50' : 'hover:bg-slate-50'
                }`}
              >
                <MapPin className="w-4 h-4 text-[#1D4ED8] mt-0.5 shrink-0" />
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-900 truncate">
                    {item.mainText}
                  </div>
                  {item.secondaryText && (
                    <div className="text-xs text-slate-500 truncate">
                      {item.secondaryText}
                    </div>
                  )}
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
