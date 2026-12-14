/**
 * Supabase-compatible client with an automatic offline fallback.
 *
 * Supabase Auth remains the identity provider. Database requests are routed
 * through the authenticated Python API; development can still use the local
 * seeded store when that backend is unavailable.
 */
import { createClient } from '@supabase/supabase-js';
import { io } from 'socket.io-client';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || (
  import.meta.env.DEV ? 'https://hpdnuczygunkndzklaik.supabase.co' : ''
);
const supabaseKey = import.meta.env.VITE_SUPABASE_KEY || (
  import.meta.env.DEV ? 'sb_publishable_Wlvq-QD7k68Vi_LNEi9mWA_UiarPpgX' : ''
);
const backendUrl = import.meta.env.VITE_BACKEND_URL || (import.meta.env.DEV ? 'http://localhost:4000' : '');
const offlineDemoEnabled = import.meta.env.DEV;

if (!supabaseUrl || !supabaseKey) {
  throw new Error('Production Supabase config is missing. Set VITE_SUPABASE_URL and VITE_SUPABASE_KEY.');
}

if (!backendUrl) {
  throw new Error('Production backend config is missing. Set VITE_BACKEND_URL.');
}

function routeDatabaseRequests(input, init) {
  const sourceUrl = typeof input === 'string' ? input : input?.url;
  if (!sourceUrl) return fetch(input, init);

  const requestUrl = new URL(sourceUrl);
  const restMarker = '/rest/v1/';
  const projectOrigin = new URL(supabaseUrl).origin;
  const isDatabaseRequest = requestUrl.origin === projectOrigin
    && (requestUrl.pathname === '/rest/v1' || requestUrl.pathname.startsWith('/rest/v1/'));
  if (!isDatabaseRequest) {
    return fetch(input, init);
  }

  const restIndex = requestUrl.pathname.indexOf(restMarker);
  if (restIndex < 0) throw new Error('Direct Supabase database access is disabled.');
  const tablePath = requestUrl.pathname.slice(restIndex + restMarker.length);
  if (!tablePath || tablePath.includes('/')) {
    throw new Error('Unsupported Supabase database operation; use the application backend.');
  }
  const options = init ? { ...init } : {};
  if (input && typeof input === 'object') {
    options.method = options.method || input.method;
    options.headers = options.headers || input.headers;
    if (options.body === undefined && input.body) options.body = input.body;
    options.signal = options.signal || input.signal;
  }
  return fetch(
    `${backendUrl.replace(/\/$/, '')}/api/postgrest/${tablePath}${requestUrl.search}`,
    options
  );
}

const real = createClient(supabaseUrl, supabaseKey, {
  global: { fetch: routeDatabaseRequests },
});
const PROBE_KEY = 'crowdiq_supabase_probe_v1';
let remoteAvailable = false;

export const getSupabaseConnectionMode = () => (
  remoteAvailable ? 'connected' : offlineDemoEnabled ? 'demo' : 'offline'
);

/* ── remote availability probe (does not block app startup) ─────── */
(async () => {
  try {
    const cached = sessionStorage.getItem(PROBE_KEY);
    if (cached === 'true') {
      remoteAvailable = true;
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    const [authResponse, backendResponse] = await Promise.all([
      fetch(`${supabaseUrl}/auth/v1/settings`, {
        headers: { apikey: supabaseKey },
        signal: controller.signal,
      }),
      fetch(`${backendUrl.replace(/\/$/, '')}/api/health`, {
        signal: controller.signal,
      }),
    ]);
    clearTimeout(timer);
    remoteAvailable = authResponse.ok && backendResponse.ok;
    if (remoteAvailable) {
      sessionStorage.setItem(PROBE_KEY, 'true');
    } else {
      sessionStorage.removeItem(PROBE_KEY);
    }
  } catch {
    remoteAvailable = false;
    sessionStorage.removeItem(PROBE_KEY);
  }
})();

/* ── local store ─────────────────────────────────────────────────── */
const DB_KEY = 'crowdiq_offline_db_v1';
const USERS_KEY = 'crowdiq_offline_users_v1';
const SESSION_KEY = 'crowdiq_offline_session_v1';
const CHANGE_EVENT = 'crowdiq:table-change';

const uid = () => (globalThis.crypto?.randomUUID?.() || `id-${Date.now()}-${Math.random()}`);
const nowIso = () => new Date().toISOString();
const ago = (minutes) => new Date(Date.now() - minutes * 60000).toISOString();
const clone = (value) => (value == null ? value : JSON.parse(JSON.stringify(value)));

const VENUE_LAT = 28.6139;
const VENUE_LNG = 77.2090;
const ZONE_SEEDS = [
  ['Z1', 'Main Stage', 2000, 94],
  ['Z2', 'North Entrance', 800, 68],
  ['Z3', 'Food Court A', 600, 89],
  ['Z4', 'Tech Expo Hall', 1200, 62],
  ['Z5', 'Workshop Zone', 400, 28],
  ['Z6', 'South Exit', 600, 18],
  ['Z7', 'VIP Lounge', 300, 35],
  ['Z8', 'Parking A', 500, 22],
  ['Z9', 'First Aid', 100, 12],
  ['Z10', 'Media Centre', 200, 55],
  ['Z11', 'Food Court B', 600, 64],
  ['Z12', 'Emergency Gate', 400, 15],
];

function zonePoint(index, spread = 0.0014) {
  const angle = index * 2.39996;
  const radius = spread * (0.35 + Math.sqrt(index) * 0.22);
  return [VENUE_LAT + Math.sin(angle) * radius, VENUE_LNG + Math.cos(angle) * radius];
}

function seedDatabase() {
  const zones = ZONE_SEEDS.map(([id, name, capacity, density], i) => {
    const [latitude, longitude] = zonePoint(i);
    return {
      id, name, capacity, density, lat: latitude, lng: longitude,
      radius_meters: 55 + (i % 4) * 15, created_at: ago(600), updated_at: ago(1),
    };
  });

  const attendees = Array.from({ length: 180 }, (_, i) => {
    const idx = i % ZONE_SEEDS.length;
    const [latitude, longitude] = zonePoint(idx);
    return {
      id: uid(),
      device_id: `sim-device-${String(i + 1).padStart(3, '0')}`,
      latitude: latitude + (Math.random() - 0.5) * 0.0005,
      longitude: longitude + (Math.random() - 0.5) * 0.0006,
      accuracy: 4 + Math.floor(Math.random() * 18),
      zone_id: ZONE_SEEDS[idx][0],
      zone_name: ZONE_SEEDS[idx][1],
      event_id: 'current',
      created_at: ago(30 + (i % 390)),
      updated_at: ago(0.1 + (i % 8)),
    };
  });

  return {
    zones,
    attendee_locations: attendees,
    event_tasks: [],
    automated_actions: [
      { id: uid(), zone: 'Main Stage', title: 'Hydration announcement', description: 'Announced water stations on left flank', triggered_by: 'system', created_at: ago(7) },
    ],
    events: [{
      id: 'current', name: 'CrowdIQ Live Fest 2026', venue: 'Central Grounds', city: 'New Delhi',
      date: new Date().toISOString().slice(0, 10), total_capacity: 7600,
      venue_lat: VENUE_LAT, venue_lng: VENUE_LNG, created_at: ago(900), updated_at: ago(2),
    }],
    sponsor_booths: [
      ['sp-1', 'Energy Lounge & Sampling', 'Red Bull', 'title', 6840, 14.2, 7500, 'Z3'],
      ['sp-2', 'Silent Disco Arena', 'Spotify', 'platinum', 5120, 22.5, 5000, 'Z4'],
      ['sp-3', 'Electrolyte Station & Chill Zone', 'Monster Energy', 'gold', 3890, 8.4, 4000, 'Z11'],
      ['sp-4', 'Fast Sneaker Drop Pop-Up', 'Nike Run Club', 'silver', 2940, 11.8, 3500, 'Z8'],
    ].map(([id, name, brand_name, tier, impressions_count, avg_dwell_minutes, target_impressions, zone_id]) => ({
      id, name, brand_name, tier, impressions_count, avg_dwell_minutes, target_impressions, zone_id,
      created_at: ago(600), updated_at: ago(2),
    })),
    event_pulse: [{
      id: uid(), event_id: 'current', hype_score: 88, sentiment_positive_pct: 91,
      trending_topic: '#MainStageDrop / @EDM_Night', social_mentions_count: 1420,
      active_complaints_count: 3, recorded_at: ago(1),
    }],
  };
}

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or unavailable — in-memory copy still works */
  }
}

let db = readJson(DB_KEY, null) || seedDatabase();
writeJson(DB_KEY, db);

function commit(table, changes) {
  changes.forEach(({ eventType, new: newRow, old: oldRow }) => {
    window.dispatchEvent(new CustomEvent(CHANGE_EVENT, {
      detail: { table, eventType, new: newRow, old: oldRow },
    }));
  });
  writeJson(DB_KEY, db);
}

/* ── local realtime channels ─────────────────────────────────────── */
const channels = new Set();

class LocalChannel {
  constructor(name) {
    this.name = name;
    this.topic = name;
    this.handlers = [];
    this._local = true;
    this._statusCb = null;
  }

  on(type, filter, callback) {
    if (type === 'postgres_changes') this.handlers.push({ filter: filter || {}, callback });
    return this;
  }

  subscribe(callback) {
    this._statusCb = callback;
    channels.add(this);
    setTimeout(() => callback?.('SUBSCRIBED'), 0);
    return this;
  }

  unsubscribe() {
    channels.delete(this);
  }

  deliver(detail) {
    for (const { filter, callback } of this.handlers) {
      if (filter.table && filter.table !== detail.table) continue;
      if (filter.event && filter.event !== '*' && filter.event !== detail.eventType) continue;
      callback({
        eventType: detail.eventType,
        new: detail.new,
        old: detail.old,
        table: detail.table,
        schema: 'public',
      });
    }
  }
}

window.addEventListener(CHANGE_EVENT, (event) => {
  channels.forEach((channel) => channel.deliver(event.detail));
});

/* ── local auth ──────────────────────────────────────────────────── */
function seedUsers() {
  return [];
}

let users = readJson(USERS_KEY, null) || seedUsers();
writeJson(USERS_KEY, users);
const authListeners = new Set();

const publicUser = (user) => ({
  id: user.id,
  email: user.email,
  user_metadata: user.user_metadata || {},
  app_metadata: {},
  aud: 'authenticated',
  role: 'authenticated',
  created_at: user.created_at,
});

function currentSession() {
  return readJson(SESSION_KEY, null);
}

function setSession(user) {
  const session = {
    access_token: uid(),
    refresh_token: uid(),
    token_type: 'bearer',
    expires_in: 86400,
    user: publicUser(user),
  };
  writeJson(SESSION_KEY, session);
  return session;
}

function emitAuth(event, session) {
  authListeners.forEach((listener) => {
    try { listener(event, session); } catch { /* listener errors must not break auth */ }
  });
}

const localAuth = {
  async getSession() {
    return { data: { session: currentSession() }, error: null };
  },
  onAuthStateChange(callback) {
    authListeners.add(callback);
    return {
      data: {
        subscription: {
          id: uid(),
          unsubscribe: () => authListeners.delete(callback),
        },
      },
      error: null,
    };
  },
  async signUp({ email, password, options = {} }) {
    let user = users.find((u) => u.email.toLowerCase() === String(email).toLowerCase());
    if (!user) {
      user = {
        id: uid(), email, password,
        user_metadata: options.data || {},
        created_at: nowIso(),
      };
      users.push(user);
      writeJson(USERS_KEY, users);
    }
    const session = setSession(user);
    emitAuth('SIGNED_IN', session);
    return { data: { user: publicUser(user), session }, error: null };
  },
  async signInWithPassword({ email, password }) {
    const user = users.find(
      (u) => u.email.toLowerCase() === String(email).toLowerCase() && u.password === password,
    );
    if (!user) return { data: { user: null, session: null }, error: { message: 'Invalid login credentials' } };
    const session = setSession(user);
    emitAuth('SIGNED_IN', session);
    return { data: { user: publicUser(user), session }, error: null };
  },
  async signOut() {
    writeJson(SESSION_KEY, null);
    emitAuth('SIGNED_OUT', null);
    return { error: null };
  },
  async resetPasswordForEmail() {
    return {
      data: {},
      error: {
        message: 'Password reset needs a live Supabase connection. Use the demo login for offline access.',
      },
    };
  },
  async getUser() {
    return { data: { user: currentSession()?.user || null }, error: null };
  },
  async updateUser({ password } = {}) {
    const session = currentSession();
    if (!session) return { data: { user: null }, error: { message: 'No active session' } };
    const user = users.find((u) => u.id === session.user.id);
    if (user && password) {
      user.password = password;
      writeJson(USERS_KEY, users);
    }
    return { data: { user: session.user }, error: null };
  },
};

/* ── local query builder ─────────────────────────────────────────── */
function matches(row, column, operator, value) {
  const actual = row[column];
  if (operator === 'eq') return String(actual) === String(value);
  if (operator === 'neq') return String(actual) !== String(value);
  if (operator === 'in') {
    const values = Array.isArray(value) ? value : String(value).replace(/^\(|\)$/g, '').split(',');
    return values.map((v) => String(v).trim().replace(/^"|"$/g, '')).includes(String(actual));
  }
  if (actual == null) return false;
  if (operator === 'gte') return actual >= value;
  if (operator === 'gt') return actual > value;
  if (operator === 'lte') return actual <= value;
  if (operator === 'lt') return actual < value;
  if (operator === 'like') return String(actual).includes(String(value).replace(/%/g, ''));
  return false;
}

class _LocalQuery {
  constructor(table, operation = 'select', payload = null, options = {}) {
    this.table = table;
    this.op = operation;
    this.payload = payload;
    this.options = options;
    this.filters = [];
    this.orFilters = null;
    this.orderBy = null;
    this.limitCount = null;
    this.columns = '*';
    this.returning = operation === 'select';
    this.resultMode = 'list';
  }

  select(columns = '*') {
    this.columns = columns;
    this.returning = true;
    return this;
  }

  insert(rows) {
    this.op = 'insert';
    this.payload = rows;
    return this;
  }

  upsert(rows, options = {}) {
    this.op = 'upsert';
    this.payload = rows;
    this.options = options;
    return this;
  }

  update(values) {
    this.op = 'update';
    this.payload = values;
    return this;
  }

  delete() {
    this.op = 'delete';
    this.payload = null;
    return this;
  }

  eq(column, value) { this.filters.push({ column, operator: 'eq', value }); return this; }
  neq(column, value) { this.filters.push({ column, operator: 'neq', value }); return this; }
  gt(column, value) { this.filters.push({ column, operator: 'gt', value }); return this; }
  gte(column, value) { this.filters.push({ column, operator: 'gte', value }); return this; }
  lt(column, value) { this.filters.push({ column, operator: 'lt', value }); return this; }
  lte(column, value) { this.filters.push({ column, operator: 'lte', value }); return this; }
  like(column, value) { this.filters.push({ column, operator: 'like', value }); return this; }

  not(column, operator, value) {
    this.filters.push({ column, operator: 'not', value: { operator, value } });
    return this;
  }

  or(expression) {
    this.orFilters = String(expression)
      .replace(/^\(|\)$/g, '')
      .split(',')
      .map((part) => {
        const [column, operator, ...rest] = part.split('.');
        return { column, operator, value: rest.join('.') };
      });
    return this;
  }

  order(column, { ascending = true } = {}) {
    this.orderBy = { column, ascending };
    return this;
  }

  limit(count) {
    this.limitCount = count;
    return this;
  }

  single() { this.resultMode = 'single'; return this; }
  maybeSingle() { this.resultMode = 'maybeSingle'; return this; }

  _rows() {
    if (!db[this.table]) db[this.table] = [];
    return db[this.table];
  }

  _project(row) {
    if (this.columns === '*') return clone(row);
    const result = {};
    for (const raw of this.columns.split(',')) {
      const column = raw.trim();
      if (!column) continue;
      if (column.includes('(')) {
        const [aliasPart, joinPart] = column.includes(':') ? column.split(':') : [null, column];
        const table = aliasPart || joinPart.split('(')[0];
        const foreignKey = aliasPart ? joinPart.split('(')[0] : `${table.replace(/s$/, '')}_id`;
        const related = (db[table] || []).find((r) => String(r.id) === String(row[foreignKey]));
        result[aliasPart || table] = clone(related) || null;
      } else if (column in row) {
        result[column] = clone(row[column]);
      }
    }
    return result;
  }

  _matchingRows() {
    let rows = this._rows().slice();
    rows = rows.filter((row) => this.filters.every((f) => {
      if (f.operator === 'not') {
        return !matches(row, f.column, f.value.operator, f.value.value);
      }
      return matches(row, f.column, f.operator, f.value);
    }));
    if (this.orFilters) {
      rows = rows.filter((row) => this.orFilters.some((f) => matches(row, f.column, f.operator, f.value)));
    }
    if (this.orderBy) {
      const { column, ascending } = this.orderBy;
      rows.sort((a, b) => {
        const av = a[column];
        const bv = b[column];
        if (av == null && bv == null) return 0;
        if (av == null) return 1;
        if (bv == null) return -1;
        if (av === bv) return 0;
        return (av > bv ? 1 : -1) * (ascending ? 1 : -1);
      });
    }
    if (this.limitCount != null) rows = rows.slice(0, this.limitCount);
    return rows;
  }

  async execute() {
    const table = this.table;

    if (this.op === 'insert' || this.op === 'upsert') {
      const incoming = Array.isArray(this.payload) ? this.payload : [this.payload];
      const rows = this._rows();
      const created = [];
      for (const item of incoming) {
        const conflictKeys = this.op === 'upsert'
          ? String(this.options?.onConflict || 'id').split(',')
          : [];
        let target = null;
        if (conflictKeys.length) {
          target = rows.find((r) => conflictKeys.every((k) => String(r[k]) === String(item[k])));
        }
        if (target) {
          const previous = clone(target);
          Object.assign(target, clone(item));
          created.push(target);
          commit(table, [{ eventType: 'UPDATE', new: clone(target), old: previous }]);
        } else {
          const row = {
            id: uid(), created_at: nowIso(), updated_at: nowIso(), ...clone(item),
          };
          rows.push(row);
          created.push(row);
          commit(table, [{ eventType: 'INSERT', new: clone(row), old: null }]);
        }
      }
      return { data: this.returning ? created.map((r) => this._project(r)) : null, error: null };
    }

    if (this.op === 'update') {
      const rows = this._matchingRows();
      const changes = [];
      for (const row of rows) {
        const previous = clone(row);
        Object.assign(row, clone(this.payload), { updated_at: nowIso() });
        changes.push({ eventType: 'UPDATE', new: clone(row), old: previous });
      }
      commit(table, changes);
      return { data: this.returning ? rows.map((r) => this._project(r)) : null, error: null };
    }

    if (this.op === 'delete') {
      const rows = this._matchingRows();
      if (rows.length) {
        db[table] = this._rows().filter((row) => !rows.includes(row));
        commit(table, rows.map((row) => ({ eventType: 'DELETE', new: null, old: clone(row) })));
      }
      return { data: this.returning ? rows.map((r) => this._project(r)) : null, error: null };
    }

    let rows = this._matchingRows().map((row) => this._project(row));
    if (this.resultMode === 'single') {
      if (rows.length !== 1) {
        return {
          data: null,
          error: { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' },
        };
      }
      return { data: rows[0], error: null };
    }
    if (this.resultMode === 'maybeSingle') return { data: rows[0] || null, error: null };
    return { data: rows, error: null };
  }

  then(onFulfilled, onRejected) {
    return this.execute().then(onFulfilled, onRejected);
  }

  catch(onRejected) {
    return this.then(null, onRejected);
  }
}

/* ── mirror backend Socket.IO telemetry into the local store ────── */
try {
  const socket = io(backendUrl, { transports: ['websocket', 'polling'], timeout: 4000 });
  socket.on('crowd_update', (data) => {
    if (!data?.zones) return;
    const changes = [];
    for (const update of data.zones) {
      const row = (db.zones || []).find((z) => z.id === update.id);
      if (row && row.density !== update.density) {
        const previous = clone(row);
        row.density = update.density;
        row.updated_at = nowIso();
        changes.push({ eventType: 'UPDATE', new: clone(row), old: previous });
      }
    }
    if (changes.length) commit('zones', changes);
  });
  const applyDevices = (devices) => {
    if (!Array.isArray(devices)) return;
    const changes = [];
    for (const device of devices) {
      const row = (db.attendee_locations || []).find((d) => d.device_id === device.device_id);
      if (!row) continue;
      const previous = clone(row);
      Object.assign(row, device);
      changes.push({ eventType: 'UPDATE', new: clone(row), old: previous });
    }
    if (changes.length) commit('attendee_locations', changes);
  };
  socket.on('device_update', (data) => applyDevices(data?.devices));
  socket.on('device_positions', (data) => applyDevices(data?.devices));
} catch {
  /* backend is optional — the local store still works on its own */
}

/* ── public compatible client ───────────────────────────────────── */
export const supabase = {
  from(table) {
    throw new Error(`Direct Supabase data access is disabled: ${table}. Use the FastAPI backend.`);
  },
  channel(name) {
    if (!remoteAvailable && offlineDemoEnabled) return new LocalChannel(name);
    throw new Error('Realtime data must be consumed through the application backend.');
  },
  removeChannel(channel) {
    if (channel?._local) channel.unsubscribe();
  },
  auth: {
    getSession: (...args) => (remoteAvailable || !offlineDemoEnabled ? real.auth.getSession(...args) : localAuth.getSession(...args)),
    onAuthStateChange: (...args) => (remoteAvailable || !offlineDemoEnabled ? real.auth.onAuthStateChange(...args) : localAuth.onAuthStateChange(...args)),
    signUp: (...args) => (remoteAvailable || !offlineDemoEnabled ? real.auth.signUp(...args) : localAuth.signUp(...args)),
    signInWithPassword: (...args) => (remoteAvailable || !offlineDemoEnabled ? real.auth.signInWithPassword(...args) : localAuth.signInWithPassword(...args)),
    signOut: (...args) => (remoteAvailable || !offlineDemoEnabled ? real.auth.signOut(...args) : localAuth.signOut(...args)),
    resetPasswordForEmail: (...args) => (remoteAvailable || !offlineDemoEnabled ? real.auth.resetPasswordForEmail(...args) : localAuth.resetPasswordForEmail(...args)),
    getUser: (...args) => (remoteAvailable || !offlineDemoEnabled ? real.auth.getUser(...args) : localAuth.getUser(...args)),
    updateUser: (...args) => (remoteAvailable || !offlineDemoEnabled ? real.auth.updateUser(...args) : localAuth.updateUser(...args)),
  },
};

export default supabase;
