import type { SolarResource } from '../src/utils/solarScenario.js';

const parameter = 'ALLSKY_SFC_SW_DWN';
const endpoint = 'https://power.larc.nasa.gov/api/temporal/climatology/point';

export function resourceCoordinates(latitude: unknown, longitude: unknown) {
  function coordinate(value: unknown, max: number) {
    if (typeof value !== 'string' || !value.trim() || !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value.trim())) return null;
    const n = Number(value);
    return Number.isFinite(n) && Math.abs(n) <= max ? Math.round(n * 2) / 2 : null;
  }
  const lat = coordinate(latitude, 90);
  const lon = coordinate(longitude, 180);
  return lat === null || lon === null ? null : { latitude: lat, longitude: lon };
}

export function createSolarResourceLookup(fetcher: typeof fetch = fetch, now = Date.now) {
  const cache = new Map<string, { expires: number; resource: SolarResource }>();
  const pending = new Map<string, Promise<SolarResource>>();
  let windowStart = 0;
  let calls = 0;

  return async ({ latitude, longitude }: { latitude: number; longitude: number }): Promise<SolarResource> => {
    const key = `${latitude},${longitude}`;
    const current = now();
    const cached = cache.get(key);
    if (cached && cached.expires > current) return cached.resource;
    const existing = pending.get(key);
    if (existing) return existing;
    if (current - windowStart >= 60_000) {
      windowStart = current;
      calls = 0;
    }
    if (calls >= 20 || pending.size >= 4) throw new Error('Solar resource lookup limit reached.');
    calls++;

    const lookup = (async () => {
      const query = new URLSearchParams({
        parameters: parameter, community: 'RE', format: 'JSON',
        latitude: String(latitude), longitude: String(longitude)
      });
      const response = await fetcher(`${endpoint}?${query}`, { signal: AbortSignal.timeout(5500), redirect: 'error' });
      if (!response.ok) throw new Error('NASA POWER request failed.');
      const data = await response.json();
      const daily = data?.properties?.parameter?.[parameter]?.ANN;
      const units = data?.parameters?.[parameter]?.units;
      if (typeof daily !== 'number' || !Number.isFinite(daily) || daily < 0.01 || daily > 15
        || typeof units !== 'string' || !/^kW(?:h|-hr)\s*\/\s*m(?:\^?2|²)\s*\/\s*day$/i.test(units.trim())) {
        throw new Error('NASA POWER returned an invalid solar value or unit.');
      }
      const resource: SolarResource = {
        latitude, longitude, dailyIrradiationKwhM2: daily, source: 'NASA POWER',
        fetchedAt: new Date(now()).toISOString()
      };
      if (cache.size >= 128) cache.delete(cache.keys().next().value!);
      cache.set(key, { expires: now() + 86_400_000, resource });
      return resource;
    })();
    pending.set(key, lookup);
    try {
      return await lookup;
    } finally {
      pending.delete(key);
    }
  };
}
