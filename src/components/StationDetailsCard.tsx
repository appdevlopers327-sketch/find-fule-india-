import { useState } from 'react';
import {
  Check,
  Copy,
  Fuel,
  MapPin,
  Navigation,
  X,
  Zap,
} from 'lucide-react';
import type { FuelStation } from '../types/fuel.ts';

interface StationDetailsCardProps {
  station: FuelStation;
  onClose?: () => void;
  compact?: boolean;
}

export function StationDetailsCard({
  station,
  onClose,
  compact = false,
}: StationDetailsCardProps) {
  const [copied, setCopied] = useState(false);

  const coordText = `${station.location.lat.toFixed(5)}, ${station.location.lng.toFixed(5)}`;
  const isEvPrimary =
    station.fuelCategories.length === 1 && station.fuelCategories[0] === 'ev';

  const handleCopyCoords = async () => {
    try {
      await navigator.clipboard.writeText(coordText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API unavailable; ignore gracefully
    }
  };

  return (
    <section
      aria-label="Selected station details"
      className={`bg-white border border-slate-200 rounded-2xl ${
        compact ? 'p-4' : 'p-5'
      } shadow-sm`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-medium text-[#1D4ED8] mb-1">
            {isEvPrimary ? (
              <Zap className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <Fuel className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            )}
            <span className="truncate">{station.fuelTypeLabel}</span>
            {station.openNow !== undefined && (
              <>
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <span
                  className={
                    station.openNow ? 'text-emerald-700 font-semibold' : 'text-slate-500'
                  }
                >
                  {station.openNow ? 'Open now' : 'Closed'}
                </span>
              </>
            )}
          </div>
          <h2 className="text-base font-bold text-[#0A2540] leading-snug">
            {station.name}
          </h2>
        </div>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close station details"
            className="min-w-[40px] min-h-[40px] -mt-1 -mr-1 flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <dl className="mt-4 space-y-3 text-sm">
        <div className="flex items-start gap-2.5">
          <MapPin
            className="w-4 h-4 text-slate-400 mt-0.5 shrink-0"
            aria-hidden="true"
          />
          <div className="min-w-0">
            <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              Address
            </dt>
            <dd className="text-slate-700 leading-relaxed mt-0.5">
              {station.address}
            </dd>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
          <div>
            <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              Fuel Type
            </dt>
            <dd className="text-slate-900 font-medium mt-0.5">
              {station.fuelTypeLabel}
            </dd>
            {station.evSummary && (
              <dd className="text-xs text-slate-500 mt-0.5">{station.evSummary}</dd>
            )}
            {station.fuelPriceNotes && station.fuelPriceNotes.length > 0 && (
              <dd className="text-xs text-slate-500 mt-0.5">
                {station.fuelPriceNotes.join(' · ')}
              </dd>
            )}
          </div>

          <div>
            <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              Coordinates
            </dt>
            <dd className="mt-0.5 flex items-center gap-1.5">
              <span className="font-mono-tabular text-xs text-slate-800">
                {coordText}
              </span>
              <button
                type="button"
                onClick={handleCopyCoords}
                title="Copy coordinates"
                aria-label="Copy station coordinates"
                className="min-w-[28px] min-h-[28px] inline-flex items-center justify-center rounded-md text-slate-400 hover:text-[#0A2540] hover:bg-slate-100 transition-colors"
              >
                {copied ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
            </dd>
          </div>
        </div>
      </dl>

      <div className="mt-4 pt-3 border-t border-slate-100 flex items-center gap-2.5">
        <a
          href={station.directionsUri}
          target="_blank"
          rel="noopener noreferrer"
          className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-[#0A2540] hover:bg-[#133863] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
        >
          <Navigation className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Navigate with Google Maps</span>
        </a>
      </div>
    </section>
  );
}
