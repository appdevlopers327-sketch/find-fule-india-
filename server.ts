import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FuelFilter, LatLngPoint, LocationInput } from './src/types/fuel.ts';
import {
  autocompletePlaces,
  GoogleMapsApiError,
  reverseGeocode,
  searchRouteAndFuelStations,
} from './server/mapsService.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const VALID_FUEL_FILTERS = new Set<FuelFilter>(['all', 'petrol', 'diesel', 'cng', 'ev']);

function isFiniteCoord(lat: unknown, lng: unknown): boolean {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

function sanitizeLocationInput(raw: unknown): LocationInput | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const text = typeof obj.text === 'string' ? obj.text.trim().slice(0, 220) : '';
  const placeId =
    typeof obj.placeId === 'string' && obj.placeId.trim().length > 0
      ? obj.placeId.trim().slice(0, 180)
      : undefined;

  let coordinates: LatLngPoint | undefined;
  if (obj.coordinates && typeof obj.coordinates === 'object') {
    const c = obj.coordinates as Record<string, unknown>;
    if (isFiniteCoord(c.lat, c.lng)) {
      coordinates = { lat: c.lat as number, lng: c.lng as number };
    }
  }

  if (!text && !placeId && !coordinates) return null;
  return { text: text || 'Selected Location', placeId, coordinates };
}

async function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    const hasKey = Boolean(
      (process.env.GOOGLE_MAPS_API_KEY || process.env.VITE_GOOGLE_MAPS_API_KEY || '').trim()
    );
    res.json({ ok: true, mapsConfigured: hasKey });
  });

  app.post('/api/places/autocomplete', async (req, res) => {
    try {
      const body = req.body as Record<string, unknown>;
      const input = typeof body?.input === 'string' ? body.input.trim() : '';
      if (input.length < 2 || input.length > 160) {
        return res.json({ suggestions: [] });
      }
      const sessionToken =
        typeof body?.sessionToken === 'string' ? body.sessionToken.slice(0, 128) : undefined;

      let bias: LatLngPoint | undefined;
      if (body?.bias && typeof body.bias === 'object') {
        const b = body.bias as Record<string, unknown>;
        if (isFiniteCoord(b.lat, b.lng)) {
          bias = { lat: b.lat as number, lng: b.lng as number };
        }
      }

      const suggestions = await autocompletePlaces(input, sessionToken, bias);
      return res.json({ suggestions });
    } catch (err) {
      if (err instanceof GoogleMapsApiError) {
        return res.status(err.status).json({ error: err.message, code: err.code });
      }
      console.error('Autocomplete error:', err);
      return res.status(500).json({ error: 'Unable to load location suggestions.' });
    }
  });

  app.post('/api/geocode/reverse', async (req, res) => {
    try {
      const body = req.body as Record<string, unknown>;
      if (!isFiniteCoord(body?.lat, body?.lng)) {
        return res.status(400).json({ error: 'Invalid coordinates provided.' });
      }
      const result = await reverseGeocode(body.lat as number, body.lng as number);
      return res.json(result);
    } catch (err) {
      if (err instanceof GoogleMapsApiError) {
        return res.status(err.status).json({ error: err.message, code: err.code });
      }
      console.error('Reverse geocode error:', err);
      return res.status(500).json({ error: 'Unable to resolve current location.' });
    }
  });

  app.post('/api/routes/fuel-stations', async (req, res) => {
    try {
      const body = req.body as Record<string, unknown>;
      const origin = sanitizeLocationInput(body?.origin);
      const destination = sanitizeLocationInput(body?.destination);
      const rawFuel = typeof body?.fuelFilter === 'string' ? body.fuelFilter : 'all';
      const fuelFilter: FuelFilter = VALID_FUEL_FILTERS.has(rawFuel as FuelFilter)
        ? (rawFuel as FuelFilter)
        : 'all';

      if (!origin || !destination) {
        return res.status(400).json({
          error: 'Please enter both a valid starting location and destination.',
        });
      }

      const result = await searchRouteAndFuelStations(origin, destination, fuelFilter);
      return res.json(result);
    } catch (err) {
      if (err instanceof GoogleMapsApiError) {
        return res.status(err.status).json({ error: err.message, code: err.code });
      }
      console.error('Route fuel search error:', err);
      return res.status(500).json({
        error: 'Unable to compute route and fuel stations right now. Please try again.',
      });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`Fuel Finder India server listening on http://0.0.0.0:${port}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
