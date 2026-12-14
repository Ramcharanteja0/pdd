import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { fetchBackend } from './backendFetch';

export const IMPORTED_IDS_KEY = 'crowdiq_mobile_imported_local_ids_v1';
const OFFLINE_DB_KEY = 'crowdiq_mobile_offline_db_v1';

const SEEDED_IDS_BY_TYPE = {
  quote: new Set(['Q-2026-0142']),
};

const OWNER_FIELDS = new Set(['owner_id', 'user_id', 'org_id', 'created_by']);

function canonicalString(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalString).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${canonicalString(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

function deterministicHash(text) {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (code + i), 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

function stripOwnerFields(record) {
  const clean = {};
  if (!record || typeof record !== 'object') return clean;
  for (const [key, value] of Object.entries(record)) {
    if (!OWNER_FIELDS.has(key)) clean[key] = value;
  }
  return clean;
}

function computeStableId(recordType, cleanPayload) {
  if (cleanPayload?.id != null && String(cleanPayload.id).trim()) {
    return `${recordType}:${String(cleanPayload.id).trim()}`;
  }
  return `${recordType}:${deterministicHash(canonicalString(cleanPayload))}`;
}

export function isMobileSeededRecord(recordType, record) {
  if (!record || typeof record !== 'object') return true;
  if (record.seeded === true || record.isSeeded === true) return true;
  const id = record.id != null ? String(record.id) : '';
  if (id && SEEDED_IDS_BY_TYPE[recordType]?.has(id)) return true;
  return false;
}

async function readMarkerStore(markerStore) {
  if (markerStore) {
    return await markerStore.getItem(IMPORTED_IDS_KEY);
  }
  if (Platform.OS === 'web') {
    return globalThis.sessionStorage?.getItem(IMPORTED_IDS_KEY) ?? null;
  }
  return await SecureStore.getItemAsync(IMPORTED_IDS_KEY);
}

async function writeMarkerStore(value, markerStore) {
  if (markerStore) {
    await markerStore.setItem(IMPORTED_IDS_KEY, value);
    return;
  }
  if (Platform.OS === 'web') {
    globalThis.sessionStorage?.setItem(IMPORTED_IDS_KEY, value);
    return;
  }
  await SecureStore.setItemAsync(IMPORTED_IDS_KEY, value);
}

async function getImportedIdSet(markerStore) {
  try {
    const raw = await readMarkerStore(markerStore);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return new Set(Array.isArray(parsed) ? parsed : []);
  } catch {
    return new Set();
  }
}

export async function scanMobileLocalImportCandidates({
  storage = globalThis.localStorage,
  markerStore = null,
} = {}) {
  const countsByType = {};
  const records = [];
  let skippedSeededCount = 0;
  let alreadyImportedCount = 0;

  if (!storage) {
    return { records, countsByType, totalCount: 0, skippedSeededCount, alreadyImportedCount };
  }

  const importedIds = await getImportedIdSet(markerStore);

  try {
    const rawDb = storage.getItem(OFFLINE_DB_KEY);
    if (rawDb) {
      const db = JSON.parse(rawDb);
      const tableMap = [
        ['quotes', 'quote'],
        ['catalog_items', 'catalog_item'],
        ['portfolio_events', 'portfolio_event'],
        ['gallery_media', 'gallery_item'],
        ['social_posts', 'social_post'],
        ['reports', 'saved_report'],
        ['event_sessions', 'schedule_session'],
      ];
      for (const [table, recordType] of tableMap) {
        const rows = Array.isArray(db?.[table]) ? db[table] : [];
        for (const row of rows) {
          if (isMobileSeededRecord(recordType, row)) {
            skippedSeededCount += 1;
            continue;
          }
          const cleanPayload = stripOwnerFields(row);
          const stableId = computeStableId(recordType, cleanPayload);
          if (importedIds.has(stableId)) {
            alreadyImportedCount += 1;
            continue;
          }
          records.push({
            record_type: recordType,
            stable_id: stableId,
            seeded: false,
            payload: cleanPayload,
          });
          countsByType[recordType] = (countsByType[recordType] || 0) + 1;
        }
      }
    }
  } catch { /* ignore malformed offline cache */ }

  for (let i = 0; i < (storage.length || 0); i++) {
    const key = storage.key?.(i);
    if (!key || !key.startsWith('crowdiq_pref_')) continue;
    try {
      const val = JSON.parse(storage.getItem(key) || 'null');
      const cleanPayload = { preference_key: key.slice('crowdiq_pref_'.length), value: val };
      const stableId = `preference:${cleanPayload.preference_key}`;
      if (importedIds.has(stableId)) {
        alreadyImportedCount += 1;
        continue;
      }
      records.push({
        record_type: 'preference',
        stable_id: stableId,
        seeded: false,
        payload: cleanPayload,
      });
      countsByType.preference = (countsByType.preference || 0) + 1;
    } catch { /* ignore */ }
  }

  return {
    records,
    countsByType,
    totalCount: records.length,
    skippedSeededCount,
    alreadyImportedCount,
  };
}

export async function confirmAndImportMobileLocalRecords({
  storage = globalThis.localStorage,
  markerStore = null,
  fetchImpl = fetchBackend,
} = {}) {
  const scan = await scanMobileLocalImportCandidates({ storage, markerStore });
  if (scan.totalCount === 0) {
    return {
      ok: true,
      imported: 0,
      duplicates: 0,
      received: 0,
      countsByType: {},
      skippedSeededCount: scan.skippedSeededCount,
    };
  }

  const response = await fetchImpl('/api/import/local', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      source: 'mobile',
      records: scan.records,
    }),
  });
  if (!response.ok) {
    let detail = `Import failed with HTTP ${response.status}`;
    try {
      const errBody = await response.json();
      if (errBody?.detail) detail = errBody.detail;
    } catch { /* ignore */ }
    throw new Error(detail);
  }

  const body = await response.json();
  if (!body?.ok) {
    throw new Error('Server did not confirm mobile local data import.');
  }

  const merged = await getImportedIdSet(markerStore);
  scan.records.forEach((r) => merged.add(r.stable_id));
  await writeMarkerStore(JSON.stringify(Array.from(merged)), markerStore);

  return {
    ...body,
    countsByType: scan.countsByType,
    skippedSeededCount: scan.skippedSeededCount,
  };
}
