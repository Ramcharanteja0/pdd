/**
 * supabaseService.js
 * Reusable helpers for all Supabase DB operations in CrowdIQ
 */
import { supabase } from './supabase';
import { computeEventPulse, getSocialBuzzData } from './eventOperationsService';
import { buildBackendError, fetchBackend, normalizeListResponse } from './backendFetch';

async function apiTableGet(table, query = '') {
  const response = await fetchBackend(`/api/postgrest/${encodeURIComponent(table)}${query}`);
  if (!response.ok) throw await buildBackendError(response, 'read', table);
  return normalizeListResponse(await response.json());
}

async function apiTablePost(table, row) {
  const response = await fetchBackend(`/api/postgrest/${encodeURIComponent(table)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify(row),
  });
  if (!response.ok) throw await buildBackendError(response, 'create', table);
  const data = await response.json();
  return Array.isArray(data) ? data[0] : data;
}

async function apiTablePatch(table, id, values) {
  const response = await fetchBackend(
    `/api/postgrest/${encodeURIComponent(table)}?id=eq.${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
      body: JSON.stringify(values),
    },
  );
  if (!response.ok) throw await buildBackendError(response, 'update', table);
  const data = await response.json();
  return Array.isArray(data) ? data[0] : data;
}

async function apiTableDelete(table, id) {
  const response = await fetchBackend(
    `/api/postgrest/${encodeURIComponent(table)}?id=eq.${encodeURIComponent(id)}`,
    { method: 'DELETE' },
  );
  if (!response.ok) throw await buildBackendError(response, 'delete', table);
}

// ── ZONES ──────────────────────────────────────────────────
export async function fetchZones() {
  return await apiTableGet('zones', '?select=*&order=id.asc');
}

export async function updateZoneDensity(id, density) {
  return await apiTablePatch('zones', id, { density });
}

// ── AUTOMATED ACTIONS ──────────────────────────────────────
export async function fetchAutomatedActions() {
  return await apiTableGet('automated_actions', '?select=*&order=created_at.desc');
}

export async function logAutomatedAction({ zone, title, description, triggered_by = 'system' }) {
  return await apiTablePost('automated_actions', { zone, title, description, triggered_by });
}

// ── ATTENDEE TRACKING (Real GPS) ──────────────────────────
export async function upsertAttendeeLocation({ deviceId, latitude, longitude, accuracy, zoneId, zoneName }) {
  const rows = await apiTableGet(
    'attendee_locations',
    `?select=id&device_id=eq.${encodeURIComponent(deviceId)}&event_id=eq.current&limit=1`,
  );
  const existing = rows?.[0];

  if (existing) {
    return await apiTablePatch('attendee_locations', existing.id, {
      latitude,
      longitude,
      accuracy,
      zone_id: zoneId,
      zone_name: zoneName,
      updated_at: new Date().toISOString(),
    });
  }
  return await apiTablePost('attendee_locations', {
    device_id: deviceId,
    latitude,
    longitude,
    accuracy,
    zone_id: zoneId,
    zone_name: zoneName,
    event_id: 'current',
  });
}

export async function fetchAttendeeLocations() {
  const tenMinAgo = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  return await apiTableGet(
    'attendee_locations',
    `?select=*&updated_at=gte.${encodeURIComponent(tenMinAgo)}&event_id=eq.current`,
  );
}

export async function countAttendeesByZone() {
  const tenMinAgo = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  const data = await apiTableGet(
    'attendee_locations',
    `?select=zone_id,zone_name&updated_at=gte.${encodeURIComponent(tenMinAgo)}&event_id=eq.current`,
  );

  const counts = {};
  (data || []).forEach(row => {
    const key = row.zone_id || 'unknown';
    if (!counts[key]) counts[key] = { zone_id: row.zone_id, zone_name: row.zone_name, count: 0 };
    counts[key].count++;
  });
  return Object.values(counts);
}

export async function removeAttendeeLocation(deviceId) {
  const response = await fetchBackend(
    `/api/postgrest/attendee_locations?device_id=eq.${encodeURIComponent(deviceId)}&event_id=eq.current`,
    { method: 'DELETE' },
  );
  if (!response.ok) throw new Error('Failed to delete attendee_locations');
}

// ── EVENT CONFIG ──────────────────────────────────────────
export async function fetchEventInfo() {
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError) throw authError;
  if (!authData.user) throw new Error('Sign in before loading event settings.');
  const id = `${authData.user.id}:current`;
  const rows = await apiTableGet(
    'user_events',
    `?select=*&id=eq.${encodeURIComponent(id)}&limit=1`,
  );
  const data = rows?.[0] || null;
  return data ? { ...data, ...(data.metadata || {}), id: 'current', date: data.event_date || '' } : null;
}

export async function saveEventInfo(event) {
  if (!event.name?.trim()) throw new Error('Event name is required.');
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError) throw authError;
  if (!authData.user) throw new Error('Sign in before saving event settings.');
  const knownFields = new Set([
    'id', 'name', 'venue', 'city', 'date', 'event_date', 'total_capacity',
    'latitude', 'longitude', 'metadata',
  ]);
  const metadata = { ...(event.metadata || {}) };
  Object.entries(event).forEach(([key, value]) => {
    if (!knownFields.has(key)) metadata[key] = value;
  });
  const row = {
    id: `${authData.user.id}:current`,
    name: event.name.trim(),
    venue: event.venue || null,
    city: event.city || null,
    event_date: event.event_date ?? event.date ?? null,
    total_capacity: Number(event.total_capacity) || 0,
    latitude: event.latitude ?? null,
    longitude: event.longitude ?? null,
    metadata,
    updated_at: new Date().toISOString(),
  };
  const response = await fetchBackend('/api/postgrest/user_events?on_conflict=id', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=representation' },
    body: JSON.stringify(row),
  });
  if (!response.ok) throw await buildBackendError(response, 'save', 'user_events');
  const saved = await response.json();
  const data = Array.isArray(saved) ? saved[0] : saved;
  return { ...data, ...(data.metadata || {}), id: 'current', date: data.event_date || '' };
}

export async function fetchUserPreference(key, fallback = null) {
  const rows = await apiTableGet(
    'user_preferences',
    `?select=value&preference_key=eq.${encodeURIComponent(key)}&limit=1`,
  );
  const data = rows?.[0] || null;
  return data ? data.value : fallback;
}

export async function saveUserPreference(key, value) {
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError) throw authError;
  if (!authData.user) throw new Error('Sign in before saving preferences.');
  const response = await fetchBackend('/api/postgrest/user_preferences?on_conflict=id', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=representation' },
    body: JSON.stringify({
      id: `${authData.user.id}:${key}`,
      preference_key: key,
      value,
      updated_at: new Date().toISOString(),
    }),
  });
  if (!response.ok) throw await buildBackendError(response, 'save', 'user_preferences');
  const saved = await response.json();
  const data = Array.isArray(saved) ? saved[0] : saved;
  return data.value;
}

// ── CROWD TIMELINE (built from real GPS data) ─────────────
// Uses BOTH created_at (first check-in) AND updated_at (last ping) to build
// a richer timeline. Also fills in zero-count hours for a proper line graph.
export async function buildCrowdTimeline() {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayIso = today.toISOString();

  let data;
  try {
    const [createdRows, updatedRows] = await Promise.all([
      apiTableGet(
        'attendee_locations',
        `?select=id,created_at,updated_at,zone_id,zone_name&created_at=gte.${encodeURIComponent(todayIso)}&event_id=eq.current`,
      ),
      apiTableGet(
        'attendee_locations',
        `?select=id,created_at,updated_at,zone_id,zone_name&updated_at=gte.${encodeURIComponent(todayIso)}&event_id=eq.current`,
      ),
    ]);
    const byId = new Map();
    [...(createdRows || []), ...(updatedRows || [])].forEach((row) => {
      byId.set(row.id || `${row.created_at}:${row.zone_id}`, row);
    });
    data = Array.from(byId.values());
  } catch {
    data = [];
  }

  // Build hourly bins from 08:00 to 22:00 (10 PM) for a fixed full-day view
  const startHour = 8;
  const endHour = 22;
  const hourMap = {};
  for (let h = startHour; h <= endHour; h++) {
    const key = `${String(h).padStart(2, '0')}:00`;
    hourMap[key] = { time: key, attendees: 0, checkins: 0, active: 0 };
  }

  if (data && data.length > 0) {
    data.forEach(row => {
      // Count check-in hour (created_at)
      const createdHour = new Date(row.created_at).getHours();
      const createdKey = `${String(createdHour).padStart(2, '0')}:00`;
      if (hourMap[createdKey]) {
        hourMap[createdKey].checkins++;
        hourMap[createdKey].attendees++;
      }

      // Count active hour (updated_at — last GPS ping)
      if (row.updated_at) {
        const updatedHour = new Date(row.updated_at).getHours();
        const updatedKey = `${String(updatedHour).padStart(2, '0')}:00`;
        if (hourMap[updatedKey] && updatedKey !== createdKey) {
          hourMap[updatedKey].active++;
          hourMap[updatedKey].attendees++;
        }
      }
    });
  }

  return Object.values(hourMap).sort((a, b) => a.time.localeCompare(b.time));
}

// ── SYNC ZONE DENSITY FROM GPS ────────────────────────────
// Writes real GPS attendee counts back to zones.density so dashboard/analytics
// zone bars and pie charts show actual data instead of 0%.
export async function syncZoneDensityFromGPS() {
  try {
    const tenMinAgo = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const [locations, zones] = await Promise.all([
      apiTableGet('attendee_locations', `?select=zone_id&updated_at=gte.${encodeURIComponent(tenMinAgo)}&event_id=eq.current`),
      apiTableGet('zones', '?select=id,capacity'),
    ]);
    if (!zones || zones.length === 0) return;

    // Count attendees per zone
    const counts = {};
    (locations || []).forEach(loc => {
      if (loc.zone_id) counts[loc.zone_id] = (counts[loc.zone_id] || 0) + 1;
    });

    // Update each zone's density as percentage of capacity
    const updates = zones.map(z => {
      const count = counts[z.id] || 0;
      const density = z.capacity > 0 ? Math.min(100, Math.round((count / z.capacity) * 100)) : 0;
      return apiTablePatch('zones', z.id, { density });
    });
    await Promise.all(updates);
  } catch (err) {
    console.warn('syncZoneDensityFromGPS error:', err.message);
  }
}

// ── ZONE DENSITY SNAPSHOT (for radar/analytics) ───────────
// First syncs GPS data → zone density, then returns snapshot
export async function fetchZoneDensitySnapshot() {
  // Sync real GPS counts to zones.density first
  await syncZoneDensityFromGPS();

  const zones = await apiTableGet('zones', '?select=id,name,density,capacity');
  return (zones || []).map(z => ({
    zone: z.name,
    density: z.density || 0,
    capacity: z.capacity || 0,
    occupancy: Math.round((z.capacity || 0) * (z.density || 0) / 100),
  }));
}

// ── H3 DENSITY GRID (raw GPS → hex cells) ─────────────────
export async function fetchGPSForH3() {
  const tenMinAgo = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  const data = await apiTableGet(
    'attendee_locations',
    `?select=device_id,latitude,longitude,accuracy,zone_name,updated_at&updated_at=gte.${encodeURIComponent(tenMinAgo)}&event_id=eq.current`,
  );
  return (data || []).map(r => ({
    lat: r.latitude,
    lng: r.longitude,
    anon_token: r.device_id,
    accuracy: r.accuracy,
    zone_name: r.zone_name,
    updated_at: r.updated_at,
  }));
}

// ── PREVIOUS POSITIONS (for flow vectors) ──────────────────
export async function fetchPreviousPositions(secondsAgo = 30) {
  const cutoff = new Date(Date.now() - secondsAgo * 1000).toISOString();
  try {
    const data = await apiTableGet(
      'attendee_locations',
      `?select=device_id,latitude,longitude&updated_at=lt.${encodeURIComponent(cutoff)}&event_id=eq.current`,
    );
    return (data || []).map(r => ({
      anon_token: r.device_id,
      lat: r.latitude,
      lng: r.longitude,
    }));
  } catch {
    return [];
  }
}

// ── SPONSOR BOOTHS & ROI ANALYTICS ──────────────────────────
const FALLBACK_SPONSORS = [
  {
    id: 'sp-1',
    name: 'Energy Lounge & Sampling',
    brand_name: 'Red Bull',
    tier: 'title',
    impressions_count: 6840,
    avg_dwell_minutes: 14.2,
    target_impressions: 7500,
  },
  {
    id: 'sp-2',
    name: 'Silent Disco Arena',
    brand_name: 'Spotify',
    tier: 'platinum',
    impressions_count: 5120,
    avg_dwell_minutes: 22.5,
    target_impressions: 5000,
  },
  {
    id: 'sp-3',
    name: 'Electrolyte Station & Chill Zone',
    brand_name: 'Monster Energy',
    tier: 'gold',
    impressions_count: 3890,
    avg_dwell_minutes: 8.4,
    target_impressions: 4000,
  },
  {
    id: 'sp-4',
    name: 'Fast Sneaker Drop Pop-Up',
    brand_name: 'Nike Run Club',
    tier: 'silver',
    impressions_count: 2940,
    avg_dwell_minutes: 11.8,
    target_impressions: 3500,
  },
];

export async function fetchSponsorBooths() {
  try {
    const [data, zones] = await Promise.all([
      apiTableGet('sponsor_booths', '?select=*&order=impressions_count.desc'),
      apiTableGet('zones', '?select=id,name'),
    ]);
    if (data.length > 0) {
      const zoneNames = new Map((zones || []).map((zone) => [zone.id, zone.name]));
      return data.map(d => ({
        ...d,
        zone_name: zoneNames.get(d.zone_id) || 'Main Concourse',
      }));
    }
  } catch (err) {
    console.warn('fetchSponsorBooths fallback:', err.message);
  }

  // Attempt backend API
  try {
    const resp = await fetchBackend('/api/sponsors');
    if (resp.ok) return await resp.json();
  } catch(_) { /* intentionally ignored */ }

  if (import.meta.env.DEV) return FALLBACK_SPONSORS;
  throw new Error('Unable to load sponsor activations from the backend.');
}

export async function upsertSponsorBooth(booth) {
  try {
    const isExisting = booth.id && !String(booth.id).startsWith('sp-');
    const response = await fetchBackend(
      isExisting
        ? `/api/postgrest/sponsor_booths?id=eq.${encodeURIComponent(booth.id)}`
        : '/api/postgrest/sponsor_booths',
      {
        method: isExisting ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
        body: JSON.stringify({
          name: booth.name,
          brand_name: booth.brand_name,
          tier: booth.tier || 'gold',
          impressions_count: Number(booth.impressions_count) || 0,
          avg_dwell_minutes: Number(booth.avg_dwell_minutes) || 5.0,
          target_impressions: Number(booth.target_impressions) || 5000,
          zone_id: booth.zone_id || null,
          updated_at: new Date().toISOString(),
        }),
      },
    );
    if (response.ok) {
      const data = await response.json();
      return Array.isArray(data) ? data[0] : data;
    }
  } catch (err) {
    console.warn('upsertSponsorBooth API error:', err.message);
  }
  try {
    const resp = await fetchBackend('/api/sponsors', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(booth),
    });
    if (resp.ok) return await resp.json();
  } catch(_) { /* intentionally ignored */ }

  if (import.meta.env.DEV) return { ...booth, id: booth.id || `sp-${Date.now()}` };
  throw new Error('Unable to save sponsor activation.');
}

export async function deleteSponsorBooth(id) {
  await apiTableDelete('sponsor_booths', id);
}

export async function generateSponsorReportAI({ brandName = null, eventName = 'CrowdIQ Live Fest' } = {}) {
  try {
    const resp = await fetchBackend('/api/ai/generate-sponsor-report', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ brand_name: brandName, event_name: eventName }),
    });
    if (resp.ok) return await resp.json();
  } catch (err) {
    console.warn('generateSponsorReportAI fetch failed:', err.message);
  }

  if (!import.meta.env.DEV) throw new Error('Sponsor report service is unavailable.');

  // Local deterministic fallback if backend offline
  const targetBrand = brandName || 'Full Sponsor Portfolio';
  return {
    report_text: `# Executive Sponsorship ROI & Activation Report
**Event:** ${eventName}  
**Focus Portfolio:** ${targetBrand}  
**Commercial Exposure Score:** A+ (Verified via Supabase Spatial Telemetry)

---

### 1. Executive Summary
Sponsored activations performed with stellar audience engagement across all monitored zones.
- **Total Verified Impressions:** 18,790 footfall contacts
- **Average Dwell Time:** 14.2 minutes per attendee
- **Conversion / Goal Attainment:** 94% of multi-stage engagement target
- **ROI Yield Multiplier:** 2.6x estimated media equivalence

### 2. Dwell Time & Engagement Depth
- **0–5 min (Passerby):** 16% of audience
- **5–15 min (Interactive engagement):** 56% of audience
- **15+ min (Deep brand immersion):** 28% of audience

### 3. Commercial Recommendations
1. Secure multi-year lock-in for Title & Platinum tiers prior to next festival cycle.
2. Expand physical lounge dimensions by 20% to alleviate barricade bottlenecking during headliner intervals.`,
    metrics: {
      total_impressions: 18790,
      target_impressions: 20000,
      attainment_pct: 94.0,
      avg_dwell_minutes: 14.2,
      booths_analyzed: 4,
    },
    engine: 'client_fallback',
    fallback: true,
  };
}

// ── EVENT PULSE & VIRALITY ENGINE ───────────────────────────
export async function fetchEventPulse() {
  const derived = { event_id: 'current', ...computeEventPulse() };
  try {
    const resp = await fetchBackend('/api/pulse');
    if (resp.ok) {
      const data = await resp.json();
      // Ignore the backend's seeded demo row (hype 88 / 1,420 mentions).
      if (data && data.hype_score != null && !(data.hype_score === 88 && data.social_mentions_count === 1420)) {
        return data;
      }
    }
  } catch (error) {
    if (!import.meta.env.DEV) throw error;
  }
  return derived;
}

export async function updateEventPulse(pulseData) {
  try {
    const data = await apiTablePost('event_pulse', {
      event_id: 'current',
      hype_score: pulseData.hype_score,
      sentiment_positive_pct: pulseData.sentiment_positive_pct,
      trending_topic: pulseData.trending_topic,
      social_mentions_count: pulseData.social_mentions_count,
      active_complaints_count: pulseData.active_complaints_count,
    });
    if (data) return data;
  } catch (err) {
    console.warn('updateEventPulse fallback:', err.message);
  }

  try {
    const resp = await fetchBackend('/api/pulse', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(pulseData),
    });
    if (resp.ok) return await resp.json();
  } catch (error) {
    if (!import.meta.env.DEV) throw error;
  }

  if (!import.meta.env.DEV) throw new Error('Unable to update event pulse.');
  return { ...pulseData, recorded_at: new Date().toISOString() };
}

export async function analyzeEventPulseAI(pulseData = null) {
  try {
    const resp = await fetchBackend('/api/ai/event-pulse/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(pulseData || {}),
    });
    if (resp.ok) return await resp.json();
  } catch (err) {
    console.warn('analyzeEventPulseAI error:', err.message);
  }

  if (!import.meta.env.DEV) throw new Error('Event pulse analysis service is unavailable.');

  const negativePosts = getSocialBuzzData().posts
    .filter(p => p.sentiment === 'negative' && p.content)
    .slice(0, 3)
    .map(p => `${p.content.slice(0, 140)} — ${p.handle || p.author}`);
  const score = Number(pulseData?.hype_score) || 0;
  return {
    summary: `Hype index is ${score}/100 with ${Number(pulseData?.sentiment_positive_pct) || 0}% positive sentiment across ${Number(pulseData?.social_mentions_count) || 0} public mentions from the latest fetch.`,
    hype_status: score >= 80 ? 'High Energy' : score >= 45 ? 'Steady' : 'Calm',
    pain_points: negativePosts,
    viral_drift_risk: score >= 80 ? 'Elevated' : score >= 45 ? 'Moderate' : 'Low',
    recommendations: negativePosts.length
      ? ['Review the negative mentions above and dispatch staff to the affected area.']
      : ['No negative public mentions in the latest fetch — keep monitoring.'],
    engine: 'client_rule_engine',
    fallback: true,
  };
}
