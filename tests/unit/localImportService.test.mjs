import assert from 'node:assert/strict';
import test from 'node:test';

import {
  IMPORTED_IDS_KEY,
  runLocalImport,
  scanLocalImportCandidates,
} from '../../src/lib/localImportCore.js';

function createMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial).map(([k, v]) => [k, JSON.stringify(v)]));
  return {
    getItem(key) { return map.has(key) ? map.get(key) : null; },
    setItem(key, value) { map.set(key, String(value)); },
    removeItem(key) { map.delete(key); },
    get length() { return map.size; },
    key(index) { return Array.from(map.keys())[index] ?? null; },
  };
}

test('scanLocalImportCandidates counts user records and skips seeded defaults', () => {
  const storage = createMemoryStorage({
    crowdiq_quotes_data: [
      { id: 'QT-2026-081', eventName: 'Seeded Demo' },
      { id: 'QT-USER-1', eventName: 'User Gala', org_id: 'spoof-org', user_id: 'spoof-user' },
    ],
    crowdiq_event_schedule_v1: [
      { id: 'sch-demo-1', title: 'Seeded Schedule' },
      { id: 'sch-user-1', title: 'User Opening', seeded: false },
      { id: 'sch-seed-flag', title: 'Flagged Seed', seeded: true },
    ],
    crowdiq_saved_reports: [
      { id: 'REP-99', title: 'Final Report' },
    ],
  });

  const scan = scanLocalImportCandidates(storage);

  assert.equal(scan.totalCount, 3);
  assert.equal(scan.skippedSeededCount, 3);
  assert.deepEqual(scan.countsByType, {
    quote: 1,
    schedule_session: 1,
    saved_report: 1,
  });

  const quoteRecord = scan.records.find((r) => r.record_type === 'quote');
  assert.equal(quoteRecord.stable_id, 'quote:QT-USER-1');
  assert.equal(quoteRecord.seeded, false);
  assert.equal('org_id' in quoteRecord.payload, false);
  assert.equal('user_id' in quoteRecord.payload, false);
});

test('confirmAndImportLocalRecords keeps local data intact on failure and marks imported only on server confirmation', async () => {
  const storage = createMemoryStorage({
    crowdiq_quotes_data: [{ id: 'QT-USER-2', eventName: 'Confirmed Gala' }],
  });

  await assert.rejects(
    runLocalImport({
      storage,
      fetchImpl: async () => ({
        ok: false,
        status: 503,
        json: async () => ({ detail: 'Unavailable' }),
      }),
    }),
    /Unavailable/,
  );

  // Local copy kept and NOT marked imported after failure.
  assert.equal(storage.getItem(IMPORTED_IDS_KEY), null);
  assert.equal(scanLocalImportCandidates(storage).totalCount, 1);

  let sentBody;
  const result = await runLocalImport({
    storage,
    fetchImpl: async (path, init) => {
      assert.equal(path, '/api/import/local');
      sentBody = JSON.parse(init.body);
      return {
        ok: true,
        status: 200,
        json: async () => ({ ok: true, batch_id: 'b-1', imported: 1, duplicates: 0, received: 1 }),
      };
    },
  });

  assert.equal(result.imported, 1);
  assert.equal(sentBody.source, 'web');
  assert.equal(sentBody.records.length, 1);

  // Local copy still retained, while re-scan detects 0 unimported items (idempotent).
  assert.ok(storage.getItem('crowdiq_quotes_data').includes('QT-USER-2'));
  const rescan = scanLocalImportCandidates(storage);
  assert.equal(rescan.totalCount, 0);
  assert.equal(rescan.alreadyImportedCount, 1);
});
