import { buildBackendError, fetchBackend, normalizeListResponse } from './backendFetch';
import { supabase } from './supabase';

const offlineDemoEnabled = __DEV__;

async function apiTableGet(table, query = '') {
  const response = await fetchBackend(`/api/postgrest/${encodeURIComponent(table)}${query}`);
  if (!response.ok) throw await buildBackendError(response, 'read', table);
  return normalizeListResponse(await response.json());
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

async function apiTableDelete(table, id) {
  const response = await fetchBackend(
    `/api/postgrest/${encodeURIComponent(table)}?id=eq.${encodeURIComponent(id)}`,
    { method: 'DELETE' },
  );
  if (!response.ok) throw await buildBackendError(response, 'delete', table);
}

function fallbackOrThrow(error, fallback) {
  if (offlineDemoEnabled) return fallback;
  throw error;
}

// ── ZONES ──────────────────────────────────────────────────
export async function fetchZones() {
  try {
    const data = await apiTableGet('zones', '?select=*&order=id.asc');
    if (data && data.length > 0) {
      return data.map(z => ({
        ...z,
        max_capacity: z.capacity,
        current_count: z.density != null && z.capacity ? Math.round((z.capacity * z.density) / 100) : (z.current_count || 0),
        density_percent: z.density != null ? z.density : (z.density_percent || 0),
        latitude: z.lat,
        longitude: z.lng,
        radius_meters: z.radius_meters,
      }));
    }
    return offlineDemoEnabled ? fallbackZones() : [];
  } catch (err) {
    return fallbackOrThrow(err, fallbackZones());
  }
}

function fallbackZones() {
  return [
    { id: '1', name: 'Main Stage Arena', current_count: 8500, max_capacity: 10000, density_level: 'critical', trend: 'increasing', latitude: 13.1945, longitude: 80.2425, density_percent: 85, latency: 0 },
    { id: '2', name: 'Food Court & Plaza', current_count: 3200, max_capacity: 6000, density_level: 'moderate', trend: 'stable', latitude: 13.1935, longitude: 80.2435, density_percent: 53, latency: 0 },
    { id: '3', name: 'North Gate Entrance', current_count: 1400, max_capacity: 4000, density_level: 'safe', trend: 'decreasing', latitude: 13.1925, longitude: 80.2415, density_percent: 35, latency: 0 },
    { id: '4', name: 'VIP Pavilion', current_count: 950, max_capacity: 1500, density_level: 'moderate', trend: 'increasing', latitude: 13.1955, longitude: 80.2445, density_percent: 63, latency: 0 },
  ];
}

export async function updateZoneDensity(id, density) {
  if (!id) return false;
  try {
    await apiTablePatch('zones', id, { density });
    return true;
  } catch (_err) {
    return false;
  }
}

// ── AUTOMATED ACTIONS ──────────────────────────────────────
export async function fetchAutomatedActions() {
  try {
    const data = await apiTableGet('automated_actions', '?select=*&order=created_at.desc');
    return data || [];
  } catch (_err) {
    return [];
  }
}

export async function logAutomatedAction({ zone, title, description, triggered_by = 'system' }) {
  try {
    return await apiTablePost('automated_actions', { zone, title, description, triggered_by });
  } catch (_err) {
    return null;
  }
}

// ── ATTENDEE TRACKING (Real GPS) ──────────────────────────
export async function upsertAttendeeLocation({ deviceId, latitude, longitude, accuracy, zoneId, zoneName }) {
  try {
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
  } catch (_err) {
    return null;
  }
}

export async function fetchAttendeeLocations() {
  try {
    const tenMinAgo = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const data = await apiTableGet(
      'attendee_locations',
      `?select=*&updated_at=gte.${encodeURIComponent(tenMinAgo)}&event_id=eq.current`,
    );
    return data || [];
  } catch (_err) {
    return [];
  }
}

export async function removeAttendeeLocation(deviceId) {
  try {
    const response = await fetchBackend(
      `/api/postgrest/attendee_locations?device_id=eq.${encodeURIComponent(deviceId)}&event_id=eq.current`,
      { method: 'DELETE' },
    );
    return response.ok;
  } catch (_err) {
    return false;
  }
}

export async function countAttendeesByZone() {
  try {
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
  } catch (_err) {
    return [];
  }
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
  return data ? {
    ...data,
    ...(data.metadata || {}),
    id: 'current',
    date: data.event_date || '',
  } : null;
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
    name: event.name?.trim(),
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

export async function saveZone(zone) {
  try {
    const response = await fetchBackend('/api/postgrest/zones?on_conflict=id', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=representation' },
      body: JSON.stringify(zone),
    });
    if (!response.ok) return null;
    const saved = await response.json();
    return Array.isArray(saved) ? saved[0] : saved;
  } catch (_err) {
    return null;
  }
}

export async function deleteZone(id) {
  try {
    await apiTableDelete('zones', id);
    return true;
  } catch (_err) {
    return false;
  }
}

// ── CROWD TIMELINE ────────────────────────────────────────
export async function fetchCrowdTimeline() {
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayIso = today.toISOString();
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
    const data = Array.from(byId.values());

    const startHour = 8;
    const endHour = 22;
    const hourMap = {};
    for (let h = startHour; h <= endHour; h++) {
      const key = `${String(h).padStart(2, '0')}:00`;
      hourMap[key] = { time: key, attendees: 0, checkins: 0, active: 0 };
    }

    if (data && data.length > 0) {
      data.forEach(row => {
        const createdHour = new Date(row.created_at).getHours();
        const createdKey = `${String(createdHour).padStart(2, '0')}:00`;
        if (hourMap[createdKey]) {
          hourMap[createdKey].checkins++;
          hourMap[createdKey].attendees++;
        }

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

    return Object.values(hourMap).sort((a, b) => a.time.localeCompare(b.time)).filter(t => t.attendees > 0);
  } catch (_err) {
    return [];
  }
}

// ── ZONE DENSITY SNAPSHOT / SYNC ──────────────────────────
export async function syncZoneDensityFromGPS() {
  try {
    const tenMinAgo = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const [locations, zones] = await Promise.all([
      apiTableGet('attendee_locations', `?select=zone_id&updated_at=gte.${encodeURIComponent(tenMinAgo)}&event_id=eq.current`),
      apiTableGet('zones', '?select=id,capacity'),
    ]);
    if (!zones || zones.length === 0) return;

    const counts = {};
    (locations || []).forEach(loc => {
      if (loc.zone_id) counts[loc.zone_id] = (counts[loc.zone_id] || 0) + 1;
    });

    const updates = zones.map(z => {
      const count = counts[z.id] || 0;
      const density = z.capacity > 0 ? Math.min(100, Math.round((count / z.capacity) * 100)) : 0;
      return apiTablePatch('zones', z.id, { density });
    });
    await Promise.all(updates);
  } catch (_err) {
    // ignore
  }
}

export async function fetchZoneDensitySnapshot() {
  try {
    await syncZoneDensityFromGPS();
    const zones = await apiTableGet('zones', '?select=id,name,density,capacity');
    return (zones || []).map(z => ({
      zone: z.name,
      density: z.density || 0,
      capacity: z.capacity || 0,
      occupancy: Math.round((z.capacity || 0) * (z.density || 0) / 100),
    }));
  } catch (_err) {
    return [];
  }
}