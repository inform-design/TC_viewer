/**
 * api.js — fetch helpers for the Flask backend (same origin as the page).
 *
 *   import { fetchStatus, fetchOptions, fetchData } from './components/api/api.js';
 *
 *   const { options } = await fetchOptions();            // {column: [values]}
 *   const { records } = await fetchData({ Zone: 'A' });  // filtered rows
 *
 * Add one function per endpoint you create in backend/routes/.
 */

const BASE_URL = window.location.origin.startsWith('http')
  ? window.location.origin
  : 'http://127.0.0.1:8000';

// ── Shared helper ─────────────────────────────────────────────────────────────

async function get(path, params = {}) {
  const url = new URL(path, BASE_URL);
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, v);
  });
  const res = await fetch(url.toString());
  if (!res.ok) throw new Error(`API ${path} → ${res.status} ${res.statusText}`);
  return res.json();
}

// ── Generic endpoints (backend/routes/data_routes.py) ────────────────────────

/** Is data loaded, and which sheets/columns exist? */
export function fetchStatus() {
  return get('/api/status');
}

/** Selector options: { status, sheet, options: { column: [values] } } */
export function fetchOptions({ sheet } = {}) {
  return get('/api/options', { sheet });
}

/**
 * Filtered records: { status, sheet, total, records: [...] }
 * @param {object} filters  column → value pairs, e.g. { Zone: 'A' }
 * @param {object} [opts]   { sheet, limit, offset }
 */
export function fetchData(filters = {}, { sheet, limit, offset } = {}) {
  return get('/api/data', { ...filters, sheet, limit, offset });
}

// ── Project-specific endpoints ────────────────────────────────────────────────
// export function fetchMyThing({ a, b } = {}) { return get('/api/my-thing', { a, b }); }

/** Sensor-point maps (data/tc_multiday_comfort.CSV): per sensor max temperature and % of occupied hours over the threshold. */
export function fetchSensorMap({ case: caseId, limit } = {}) {
  return get('/api/sensor-map', { case: caseId, limit });
}

/** The simulated cases: { default, cases: [{ case, dgu, frit: [bottom, middle, top], overhang }] } */
export function fetchCases() {
  return get('/api/cases');
}

/** Hourly operative temperature (hour 1..8760) of one sensor: { x, y, ix, iy, temps: [...] } */
export function fetchSensorSeries({ case: caseId, ix, iy, limit } = {}) {
  return get('/api/sensor-series', { case: caseId, ix, iy, limit });
}

/** One day (0 = 1 January), hour by hour: { temps: [24 arrays, one value per sensor in the order of fetchSensorMap] } */
export function fetchSensorDay({ case: caseId, day, limit } = {}) {
  return get('/api/sensor-day', { case: caseId, day, limit });
}

/** One hour of the day over the whole year: { days, over: [days above `limit`, one per sensor in the order of fetchSensorMap] }
 *  (a blinds case counts the days the blinds are down at that hour) */
export function fetchSensorHourYear({ case: caseId, hour, limit } = {}) {
  return get('/api/sensor-hour-year', { case: caseId, hour, limit });
}
