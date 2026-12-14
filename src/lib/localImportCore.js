export const IMPORTED_IDS_KEY = 'crowdiq_imported_local_ids_v1';

const SEEDED_IDS_BY_TYPE = {
  quote: new Set(['QT-2026-081', 'QT-2026-082', 'QT-2026-083']),
  catalog_item: new Set(Array.from({ length: 12 }, (_, i) => `li-${i + 1}`)),
  portfolio_event: new Set(['evt-2026-01', 'evt-2025-02', 'evt-2025-01']),
};

const STORAGE_SOURCES = [
  { key: 'crowdiq_quotes_data', recordType: 'quote' },
  { key: 'crowdiq_saved_reports', recordType: 'saved_report' },
  { key: 'crowdiq_event_schedule_v1', recordType: 'schedule_session' },
  { key: 'crowdiq_line_items_lib', recordType: 'catalog_item' },
  { key: 'crowdiq_portfolio_events', recordType: 'portfolio_event' },
  { key: 'crowdiq_event_gallery_v1', recordType: 'gallery_item' },
  { key: 'crowdiq_social_buzz_data', recordType: 'social_post', nestedField: 'posts' },
];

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

export function stripOwnerFields(record) {
  const clean = {};
  if (!record || typeof record !== 'object') return clean;
  for (const [key, value] of Object.entries(record)) {
    if (!OWNER_FIELDS.has(key)) clean[key] = value;
  }
  return clean;
}

export function isSeededRecord(recordType, record) {
  if (!record || typeof record !== 'object') return true;
  if (record.seeded === true || record.isSeeded === true) return true;
  const id = record.id != null ? String(record.id) : '';
  if (id && SEEDED_IDS_BY_TYPE[recordType]?.has(id)) return true;
  if (recordType === 'schedule_session' && id.startsWith('sch-demo-')) return true;
  return false;
}

export function computeStableId(recordType, cleanPayload) {
  if (cleanPayload?.id != null && String(cleanPayload.id).trim()) {
    return `${recordType}:${String(cleanPayload.id).trim()}`;
  }
  return `${recordType}:${deterministicHash(canonicalString(cleanPayload))}`;
}

function getImportedIdSet(storage) {
  try {
    const raw = storage?.getItem(IMPORTED_IDS_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return new Set(Array.isArray(parsed) ? parsed : []);
  } catch {
    return new Set();
  }
}

export function markStableIdsImported(stableIds, storage = globalThis.localStorage) {
  if (!storage || !Array.isArray(stableIds) || stableIds.length === 0) return [];
  const merged = getImportedIdSet(storage);
  stableIds.forEach((id) => {
    if (id) merged.add(String(id));
  });
  const list = Array.from(merged);
  storage.setItem(IMPORTED_IDS_KEY, JSON.stringify(list));
  return list;
}

export function scanLocalImportCandidates(storage = globalThis.localStorage) {
  const countsByType = {};
  const records = [];
  let skippedSeededCount = 0;
  let alreadyImportedCount = 0;

  if (!storage) {
    return { records, countsByType, totalCount: 0, skippedSeededCount, alreadyImportedCount };
  }

  const importedIds = getImportedIdSet(storage);

  for (const source of STORAGE_SOURCES) {
    let parsed;
    try {
      const raw = storage.getItem(source.key);
      if (!raw) continue;
      parsed = JSON.parse(raw);
    } catch {
      continue;
    }

    const items = source.nestedField ? parsed?.[source.nestedField] : parsed;
    if (!Array.isArray(items)) continue;

    for (const item of items) {
      if (isSeededRecord(source.recordType, item)) {
        skippedSeededCount += 1;
        continue;
      }
      const cleanPayload = stripOwnerFields(item);
      const stableId = computeStableId(source.recordType, cleanPayload);
      if (importedIds.has(stableId)) {
        alreadyImportedCount += 1;
        continue;
      }
      records.push({
        record_type: source.recordType,
        stable_id: stableId,
        seeded: false,
        payload: cleanPayload,
      });
      countsByType[source.recordType] = (countsByType[source.recordType] || 0) + 1;
    }
  }

  return {
    records,
    countsByType,
    totalCount: records.length,
    skippedSeededCount,
    alreadyImportedCount,
  };
}

export async function runLocalImport({
  storage = globalThis.localStorage,
  fetchImpl,
  source = 'web',
} = {}) {
  if (typeof fetchImpl !== 'function') {
    throw new Error('Backend fetch function is required.');
  }
  const scan = scanLocalImportCandidates(storage);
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
      source,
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
    throw new Error('Server did not confirm local data import.');
  }

  markStableIdsImported(scan.records.map((r) => r.stable_id), storage);

  return {
    ...body,
    countsByType: scan.countsByType,
    skippedSeededCount: scan.skippedSeededCount,
  };
}
