/**
 * Supabase Auth client for Expo. Database requests are routed through the
 * authenticated Python API; development can use a seeded local fallback.
 */
import { createClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL || (
  __DEV__ ? 'https://hpdnuczygunkndzklaik.supabase.co' : ''
);
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_KEY || (
  __DEV__ ? 'sb_publishable_Wlvq-QD7k68Vi_LNEi9mWA_UiarPpgX' : ''
);
const offlineDemoEnabled = __DEV__;
const authStorage = Platform.OS === 'web'
  ? {
      getItem: async (key) => globalThis.localStorage.getItem(key),
      setItem: async (key, value) => globalThis.localStorage.setItem(key, value),
      removeItem: async (key) => globalThis.localStorage.removeItem(key),
    }
  : {
      getItem: SecureStore.getItemAsync,
      setItem: SecureStore.setItemAsync,
      removeItem: SecureStore.deleteItemAsync,
    };

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  throw new Error('Production Supabase config is missing. Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_KEY.');
}

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL || (
  __DEV__ ? 'http://localhost:4000' : ''
);
if (!BACKEND_URL) {
  throw new Error('Production backend config is missing. Set EXPO_PUBLIC_BACKEND_URL.');
}

function routeDatabaseRequests(input, init) {
  const sourceUrl = typeof input === 'string' ? input : input?.url;
  if (!sourceUrl) return fetch(input, init);

  const requestUrl = new URL(sourceUrl);
  const restMarker = '/rest/v1/';
  const projectOrigin = new URL(SUPABASE_URL).origin;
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
    `${BACKEND_URL.replace(/\/$/, '')}/api/postgrest/${tablePath}${requestUrl.search}`,
    options
  );
}

const real = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  global: { fetch: routeDatabaseRequests },
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
    storage: authStorage,
  },
});

let remoteAvailable = false;
const PROBE_KEY = 'crowdiq_mobile_supabase_probe_v1';
const memory = new Map();

export const getSupabaseConnectionMode = () => (
  remoteAvailable ? 'connected' : offlineDemoEnabled ? 'demo' : 'offline'
);

const storage = {
  get(key) { return memory.has(key) ? memory.get(key) : null; },
  set(key, value) { memory.set(key, value); },
};

(async () => {
  try {
    const cached = storage.get(PROBE_KEY);
    if (cached !== null) {
      remoteAvailable = cached === true;
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    const [authResponse, backendResponse] = await Promise.all([
      fetch(`${SUPABASE_URL}/auth/v1/settings`, {
        headers: { apikey: SUPABASE_ANON_KEY },
        signal: controller.signal,
      }),
      fetch(`${BACKEND_URL.replace(/\/$/, '')}/api/health`, {
        signal: controller.signal,
      }),
    ]);
    clearTimeout(timer);
    remoteAvailable = authResponse.ok && backendResponse.ok;
  } catch {
    remoteAvailable = false;
  } finally {
    storage.set(PROBE_KEY, remoteAvailable);
  }
})();

const uid = () => (globalThis.crypto?.randomUUID?.() || `id-${Date.now()}-${Math.random()}`);
const nowIso = () => new Date().toISOString();
const ago = (minutes) => new Date(Date.now() - minutes * 60000).toISOString();
const clone = (value) => (value == null ? value : JSON.parse(JSON.stringify(value)));
const VENUE_LAT = 13.1945;
const VENUE_LNG = 80.2425;

const ZONE_SEEDS = [
  ['Z1', 'Main Stage', 10000, 85],
  ['Z2', 'Food Court & Plaza', 6000, 53],
  ['Z3', 'North Gate Entrance', 4000, 35],
  ['Z4', 'VIP Pavilion', 1500, 63],
  ['Z5', 'Tech Expo Hall', 2500, 42],
  ['Z6', 'South Exit', 2000, 28],
];

function seedDatabase() {
  const zones = ZONE_SEEDS.map(([id, name, capacity, density], i) => {
    const angle = i * 2.4;
    return {
      id, name, capacity, density,
      lat: VENUE_LAT + Math.sin(angle) * 0.0012,
      lng: VENUE_LNG + Math.cos(angle) * 0.0012,
      radius_meters: 60 + i * 10,
      created_at: ago(600), updated_at: nowIso(),
    };
  });

  const attendees = Array.from({ length: 120 }, (_, i) => {
    const zone = zones[i % zones.length];
    return {
      id: uid(),
      device_id: `mobile-device-${String(i + 1).padStart(3, '0')}`,
      latitude: zone.lat + (Math.random() - 0.5) * 0.0005,
      longitude: zone.lng + (Math.random() - 0.5) * 0.0005,
      accuracy: 5 + Math.floor(Math.random() * 15),
      zone_id: zone.id,
      zone_name: zone.name,
      event_id: 'current',
      created_at: ago(30 + (i % 300)),
      updated_at: ago(0.2 + (i % 8)),
    };
  });

  return {
    zones,
    attendee_locations: attendees,
    events: [{
      id: 'current', name: 'Evenbuzz Live Fest 2026', venue: 'Central Grounds', city: 'Chennai',
      date: nowIso().slice(0, 10), total_capacity: 26000,
      venue_lat: VENUE_LAT, venue_lng: VENUE_LNG,
      created_at: ago(900), updated_at: nowIso(),
    }],
    automated_actions: [],
    sponsor_booths: [],
    event_pulse: [],
    quotes: [
      {
        id: 'Q-2026-0142', client_name: 'Ananya Rao', company: 'Sunburn Events', email: 'ananya@sunburn.in',
        event_title: 'Sunburn Arena Night', event_date: '2026-12-18', valid_until: '2026-12-01', status: 'Accepted',
        items: [
          { name: 'Stage & Sound Production', category: 'Production', qty: 1, rate: 180000 },
          { name: 'LED Wall 12x8', category: 'Visuals', qty: 1, rate: 95000 },
          { name: 'Crowd Management Staff', category: 'Operations', qty: 20, rate: 4500 },
          { name: 'Safety & Medical Setup', category: 'Safety', qty: 1, rate: 60000 },
        ],
        discount_percent: 5, tax_percent: 18, payment_terms: '50% advance, 50% on event day',
        scope_of_work: 'End-to-end stage production, visual systems, crowd management and medical readiness for 5,000 attendees.',
        accepted_at: ago(1200), accepted_by: 'Ananya Rao', created_at: ago(2000),
      },
      {
        id: 'Q-2026-0139', client_name: 'Rohit Bhatia', company: 'Wavelength Productions', email: 'rohit@wavelength.in',
        event_title: 'Neon Music Festival', event_date: '2027-01-10', valid_until: '2026-12-15', status: 'Sent',
        items: [
          { name: 'Main Stage Rigging', category: 'Production', qty: 1, rate: 120000 },
          { name: 'Lighting Console', category: 'Visuals', qty: 1, rate: 48000 },
          { name: 'Entry Gates & Scanning', category: 'Operations', qty: 4, rate: 15000 },
        ],
        discount_percent: 0, tax_percent: 18, payment_terms: '40% advance, 60% before event',
        scope_of_work: 'Stage rigging, lighting and four staffed entry gates with QR scanning.',
        created_at: ago(800),
      },
      {
        id: 'Q-2026-0136', client_name: 'Meera Iyer', company: 'Blueprint Experiences', email: 'meera@blueprint.co',
        event_title: 'Tech Expo Summit', event_date: '2027-02-05', valid_until: '2027-01-05', status: 'Draft',
        items: [
          { name: 'Exhibition Stalls', category: 'Fabrication', qty: 12, rate: 22000 },
          { name: 'Visitor Analytics', category: 'Technology', qty: 1, rate: 75000 },
        ],
        discount_percent: 3, tax_percent: 18, payment_terms: 'Net 30',
        scope_of_work: 'Fabrication of exhibition stalls and real-time visitor analytics.',
        created_at: ago(300),
      },
    ],
    catalog_items: [
      { id: uid(), name: 'Stage & Sound Production', category: 'Production', unit: 'setup', rate: 180000, description: 'Full stage, PA and monitoring setup' },
      { id: uid(), name: 'LED Wall', category: 'Visuals', unit: 'sqm', rate: 1200, description: 'Indoor LED wall per square metre' },
      { id: uid(), name: 'Crowd Marshal', category: 'Operations', unit: 'staff', rate: 4500, description: 'Trained crowd management staff' },
      { id: uid(), name: 'Medical Setup', category: 'Safety', unit: 'setup', rate: 60000, description: 'First aid and ambulance readiness' },
      { id: uid(), name: 'QR Entry Gate', category: 'Operations', unit: 'gate', rate: 15000, description: 'Staffed entry gate with scanner' },
    ],
    portfolio_events: [
      { id: uid(), name: 'Sunburn Arena Night', date: '2026-12-18', location: 'Chennai', attendees: 5200, checkin_rate: 92, revenue: 450000, expenses: 298000, case_study: 'A sold-out arena show delivered with zero safety incidents and a 92% check-in rate.', coverImage: 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=800&auto=format&fit=crop&q=60' },
      { id: uid(), name: 'Neon Music Festival', date: '2026-10-12', location: 'Bengaluru', attendees: 11800, checkin_rate: 87, revenue: 920000, expenses: 640000, case_study: 'Three-day festival with peak ingress of 2,400 guests/hour managed through eight gates.', coverImage: 'https://images.unsplash.com/photo-1492684223066-81342ee5ff30?w=800&auto=format&fit=crop&q=60' },
      { id: uid(), name: 'Tech Expo Summit', date: '2026-08-30', location: 'Hyderabad', attendees: 3400, checkin_rate: 95, revenue: 380000, expenses: 210000, case_study: 'B2B summit with live visitor analytics and record sponsor satisfaction.', coverImage: 'https://images.unsplash.com/photo-1501281668745-f7f57925c3b4?w=800&auto=format&fit=crop&q=60' },
    ],
    gallery_media: [
      { id: uid(), title: 'Fireworks over the main stage', event: 'Sunburn Arena Night', category: 'Stage', type: 'photo', author: 'Karthik P', caption: 'Closing act pyro finale', hashtag: '#CrowdFest2026', url: 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=1200&auto=format&fit=crop&q=80', starred: true, in_report: true, created_at: ago(400) },
      { id: uid(), title: 'Sound console close-up', event: 'Neon Music Festival', category: 'Behind the Scenes', type: 'photo', author: 'Priya S', caption: 'Front of house mix', hashtag: '#NeonFest', url: 'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=1200&auto=format&fit=crop&q=80', starred: false, in_report: true, created_at: ago(320) },
      { id: uid(), title: 'Concourse at twilight', event: 'Sunburn Arena Night', category: 'Venue', type: 'photo', author: 'Arjun M', caption: 'Pre-show crowd flow', hashtag: '#CrowdFest2026', url: 'https://images.unsplash.com/photo-1492684223066-81342ee5ff30?w=1200&auto=format&fit=crop&q=80', starred: true, in_report: true, created_at: ago(220) },
      { id: uid(), title: 'Crowd from the arena floor', event: 'Tech Expo Summit', category: 'Crowd', type: 'reel', author: 'Sneha I', caption: 'Keynote entrance', hashtag: '#TechExpo', url: 'https://images.unsplash.com/photo-1501386761578-eac5c94b800a?w=1200&auto=format&fit=crop&q=80', starred: false, in_report: false, created_at: ago(120) },
    ],
    social_posts: [
      { id: uid(), author: 'Festival Fever', handle: '@festfever', platform: 'Instagram', content: 'The energy at #CrowdFest2026 last night was unreal 🔥 Crowd management was flawless.', sentiment: 'positive', likes: 4820, reposts: 610, comments: 184, hashtag: '#CrowdFest2026', media: 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=1200&auto=format&fit=crop&q=80', source: 'instagram', created_at: ago(45) },
      { id: uid(), author: 'Rahul Vlogs', handle: '@rahulvlogs', platform: 'Bluesky', content: 'Entry took 20 minutes at Gate 3. Everything else was great but the queue needs work.', sentiment: 'negative', likes: 240, reposts: 38, comments: 57, hashtag: '#CrowdFest2026', source: 'bluesky', created_at: ago(90) },
      { id: uid(), author: 'Mastodon Music', handle: '@music@mastodon.social', platform: 'Mastodon', content: 'Amazing sound and the staff were incredibly helpful all evening.', sentiment: 'positive', likes: 890, reposts: 120, comments: 44, hashtag: '#CrowdFest2026', source: 'mastodon', created_at: ago(160) },
      { id: uid(), author: 'City News', handle: '@citynews', platform: 'News', content: 'Record attendance at the city’s biggest music night, with no reported incidents.', sentiment: 'neutral', likes: 1200, reposts: 300, comments: 90, hashtag: '#CrowdFest2026', source: 'rss', created_at: ago(240) },
    ],
    reports: [],
    event_tasks: [],
    checkins: Array.from({ length: 15 }, (_, i) => ({
      id: uid(),
      name: ['Aarav Mehta', 'Diya Sharma', 'Vikram Singh', 'Ananya Nair', 'Rohan Gupta', 'Sneha Iyer', 'Kabir Rao', 'Isha Verma', 'Arjun Das', 'Meera Pillai', 'Dev Kapoor', 'Tara Menon', 'Nikhil Shah', 'Priya Bose', 'Yash Agarwal'][i],
      phone: `+91 98${String(100 + i * 7).slice(0, 3)} ${String(20000 + i * 131).slice(0, 5)}`,
      ticket_id: `TKT-${String(2041 + i)}`,
      pass_type: ['VIP', 'General', 'General', 'Staff', 'General'][i % 5],
      gate: ['Gate 1', 'Gate 2', 'Gate 3', 'Gate 4'][i % 4],
      checked_in: i < 9,
      check_in_time: i < 9 ? ago(220 - i * 12) : null,
      walk_in: i > 12,
      created_at: ago(500 - i * 10),
    })),
    event_sessions: [
      { id: uid(), title: 'Gates Open & Welcome', speaker: 'Operations Team', stage: 'Main Stage', date: nowIso().slice(0, 10), start_time: '16:00', end_time: '17:00', category: 'Operations', status: 'done', description: 'Doors open, wristband distribution and initial crowd flow.' },
      { id: uid(), title: 'Opening Keynote', speaker: 'Ananya Rao', stage: 'Main Stage', date: nowIso().slice(0, 10), start_time: '17:00', end_time: '18:00', category: 'Talk', status: 'live', description: 'Welcome address and event overview.' },
      { id: uid(), title: 'Live Performance — Neon Wave', speaker: 'Neon Wave', stage: 'Main Stage', date: nowIso().slice(0, 10), start_time: '18:30', end_time: '20:00', category: 'Music', status: 'upcoming', description: 'Headline live performance.' },
      { id: uid(), title: 'Closing Ceremony', speaker: 'Organising Committee', stage: 'Main Stage', date: nowIso().slice(0, 10), start_time: '20:30', end_time: '21:30', category: 'Ceremony', status: 'upcoming', description: 'Vote of thanks and fireworks.' },
    ],
  };
}

const DB_KEY = 'crowdiq_mobile_offline_db_v1';
let db = storage.get(DB_KEY) || seedDatabase();
storage.set(DB_KEY, db);

/* ── tiny event bus ──────────────────────────────────────────────── */
const listeners = new Set();

function commit(table, changes) {
  changes.forEach((change) => {
    listeners.forEach((listener) => {
      try { listener({ table, ...change }); } catch { /* ignore */ }
    });
  });
  storage.set(DB_KEY, db);
}

class LocalChannel {
  constructor(name) {
    this.name = name;
    this.topic = name;
    this.handlers = [];
    this._local = true;
    this._unsubscribers = [];
  }

  on(type, filter, callback) {
    if (type === 'postgres_changes') this.handlers.push({ filter: filter || {}, callback });
    return this;
  }

  subscribe(callback) {
    const listener = (detail) => {
      for (const { filter, callback: handler } of this.handlers) {
        if (filter.table && filter.table !== detail.table) continue;
        if (filter.event && filter.event !== '*' && filter.event !== detail.eventType) continue;
        handler({
          eventType: detail.eventType,
          new: detail.new,
          old: detail.old,
          table: detail.table,
          schema: 'public',
        });
      }
    };
    listeners.add(listener);
    this._unsubscribers.push(() => listeners.delete(listener));
    setTimeout(() => callback?.('SUBSCRIBED'), 0);
    return this;
  }

  unsubscribe() {
    this._unsubscribers.forEach((remove) => remove());
    this._unsubscribers = [];
  }
}

/* ── local auth ──────────────────────────────────────────────────── */
const USERS_KEY = 'crowdiq_mobile_users_v1';
const SESSION_KEY = 'crowdiq_mobile_session_v1';
const authListeners = new Set();

let users = storage.get(USERS_KEY) || [];
storage.set(USERS_KEY, users);

const publicUser = (user) => ({
  id: user.id, email: user.email, user_metadata: user.user_metadata || {},
  app_metadata: {}, aud: 'authenticated', role: 'authenticated', created_at: user.created_at,
});

function emitAuth(event, session) {
  authListeners.forEach((listener) => {
    try { listener(event, session); } catch { /* ignore */ }
  });
}

function setSession(user) {
  const session = { access_token: uid(), refresh_token: uid(), token_type: 'bearer', expires_in: 86400, user: publicUser(user) };
  storage.set(SESSION_KEY, session);
  return session;
}

const localAuth = {
  async getSession() { return { data: { session: storage.get(SESSION_KEY) }, error: null }; },
  onAuthStateChange(callback) {
    authListeners.add(callback);
    return { data: { subscription: { id: uid(), unsubscribe: () => authListeners.delete(callback) } }, error: null };
  },
  async signUp({ email, password, options = {} }) {
    let user = users.find((u) => u.email.toLowerCase() === String(email).toLowerCase());
    if (!user) {
      user = { id: uid(), email, password, user_metadata: options.data || {}, created_at: nowIso() };
      users.push(user);
      storage.set(USERS_KEY, users);
    }
    const session = setSession(user);
    emitAuth('SIGNED_IN', session);
    return { data: { user: publicUser(user), session }, error: null };
  },
  async signInWithPassword({ email, password }) {
    const user = users.find((u) => u.email.toLowerCase() === String(email).toLowerCase() && u.password === password);
    if (!user) return { data: { user: null, session: null }, error: { message: 'Invalid login credentials' } };
    const session = setSession(user);
    emitAuth('SIGNED_IN', session);
    return { data: { user: publicUser(user), session }, error: null };
  },
  async signOut() {
    storage.set(SESSION_KEY, null);
    emitAuth('SIGNED_OUT', null);
    return { error: null };
  },
  async resetPasswordForEmail() {
    const session = storage.get(SESSION_KEY);
    if (session) setTimeout(() => emitAuth('PASSWORD_RECOVERY', session), 0);
    return { data: {}, error: null };
  },
  async getUser() { return { data: { user: storage.get(SESSION_KEY)?.user || null }, error: null }; },
  async updateUser({ password } = {}) {
    const session = storage.get(SESSION_KEY);
    if (!session) return { data: { user: null }, error: { message: 'No active session' } };
    const user = users.find((u) => u.id === session.user.id);
    if (user && password) {
      user.password = password;
      storage.set(USERS_KEY, users);
    }
    return { data: { user: session.user }, error: null };
  },
};

/* ── query builder ───────────────────────────────────────────────── */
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
  return false;
}

class _LocalQuery {
  constructor(table) {
    this.table = table;
    this.op = 'select';
    this.filters = [];
    this.columns = '*';
    this.returning = true;
    this.resultMode = 'list';
  }

  select(columns = '*') { this.columns = columns; this.returning = true; return this; }
  insert(rows) { this.op = 'insert'; this.payload = rows; return this; }
  upsert(rows, options = {}) { this.op = 'upsert'; this.payload = rows; this.options = options; return this; }
  update(values) { this.op = 'update'; this.payload = values; return this; }
  delete() { this.op = 'delete'; this.payload = null; return this; }
  eq(c, v) { this.filters.push({ column: c, operator: 'eq', value: v }); return this; }
  neq(c, v) { this.filters.push({ column: c, operator: 'neq', value: v }); return this; }
  gte(c, v) { this.filters.push({ column: c, operator: 'gte', value: v }); return this; }
  gt(c, v) { this.filters.push({ column: c, operator: 'gt', value: v }); return this; }
  lt(c, v) { this.filters.push({ column: c, operator: 'lt', value: v }); return this; }
  lte(c, v) { this.filters.push({ column: c, operator: 'lte', value: v }); return this; }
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
  order(column, { ascending = true } = {}) { this.orderBy = { column, ascending }; return this; }
  limit(count) { this.limitCount = count; return this; }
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
      if (column && column in row) result[column] = clone(row[column]);
    }
    return result;
  }

  _matchingRows() {
    let rows = this._rows().slice().filter((row) => this.filters.every((f) => matches(row, f.column, f.operator, f.value)));
    if (this.orFilters) {
      rows = rows.filter((row) => this.orFilters.some((f) => matches(row, f.column, f.operator, f.value)));
    }
    if (this.orderBy) {
      const { column, ascending } = this.orderBy;
      rows.sort((a, b) => {
        if (a[column] == null || b[column] == null) return 0;
        if (a[column] === b[column]) return 0;
        return (a[column] > b[column] ? 1 : -1) * (ascending ? 1 : -1);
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
        const keys = this.op === 'upsert' ? String(this.options?.onConflict || 'id').split(',') : [];
        let target = keys.length
          ? rows.find((r) => keys.every((k) => String(r[k]) === String(item[k])))
          : null;
        if (target) {
          const previous = clone(target);
          Object.assign(target, clone(item));
          created.push(target);
          commit(table, [{ eventType: 'UPDATE', new: clone(target), old: previous }]);
        } else {
          const row = { id: uid(), created_at: nowIso(), updated_at: nowIso(), ...clone(item) };
          rows.push(row);
          created.push(row);
          commit(table, [{ eventType: 'INSERT', new: clone(row), old: null }]);
        }
      }
      return { data: this.returning ? created.map((r) => this._project(r)) : null, error: null };
    }

    if (this.op === 'update') {
      const rows = this._matchingRows();
      commit(table, rows.map((row) => {
        const previous = clone(row);
        Object.assign(row, clone(this.payload), { updated_at: nowIso() });
        return { eventType: 'UPDATE', new: clone(row), old: previous };
      }));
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

    const rows = this._matchingRows().map((row) => this._project(row));
    if (this.resultMode === 'single') {
      if (rows.length !== 1) {
        return { data: null, error: { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' } };
      }
      return { data: rows[0], error: null };
    }
    if (this.resultMode === 'maybeSingle') return { data: rows[0] || null, error: null };
    return { data: rows, error: null };
  }

  then(onFulfilled, onRejected) { return this.execute().then(onFulfilled, onRejected); }
  catch(onRejected) { return this.then(null, onRejected); }
}

/* ── live simulation ─────────────────────────────────────────────── */
setInterval(() => {
  if (remoteAvailable) return;
  const zoneChanges = [];
  (db.zones || []).forEach((zone) => {
    const previous = clone(zone);
    zone.density = Math.min(100, Math.max(5, zone.density + Math.round((Math.random() - 0.45) * 5)));
    zone.updated_at = nowIso();
    zoneChanges.push({ eventType: 'UPDATE', new: clone(zone), old: previous });
  });
  if (zoneChanges.length) commit('zones', zoneChanges);

  const devices = db.attendee_locations || [];
  const deviceChanges = [];
  for (let i = 0; i < Math.min(5, devices.length); i += 1) {
    const device = devices[Math.floor(Math.random() * devices.length)];
    const previous = clone(device);
    device.latitude += (Math.random() - 0.5) * 0.0003;
    device.longitude += (Math.random() - 0.5) * 0.0003;
    device.updated_at = nowIso();
    deviceChanges.push({ eventType: 'UPDATE', new: clone(device), old: previous });
  }
  if (deviceChanges.length) commit('attendee_locations', deviceChanges);
}, 4000);

/* ── public client ───────────────────────────────────────────────── */
export const supabase = {
  from(table) {
    throw new Error(`Direct Supabase data access is disabled: ${table}. Use the FastAPI backend.`);
  },
  channel(name) {
    if (!remoteAvailable && offlineDemoEnabled) return new LocalChannel(name);
    throw new Error('Realtime data must be consumed through the application backend.');
  },
  removeChannel(channel) { if (channel?._local) channel.unsubscribe(); },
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
