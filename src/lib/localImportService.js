import { fetchBackend } from './backendFetch';
import {
  IMPORTED_IDS_KEY,
  computeStableId,
  isSeededRecord,
  markStableIdsImported,
  runLocalImport,
  scanLocalImportCandidates,
  stripOwnerFields,
} from './localImportCore';

export {
  IMPORTED_IDS_KEY,
  computeStableId,
  isSeededRecord,
  markStableIdsImported,
  scanLocalImportCandidates,
  stripOwnerFields,
};

export function confirmAndImportLocalRecords({
  storage = globalThis.localStorage,
  fetchImpl = fetchBackend,
} = {}) {
  return runLocalImport({ storage, fetchImpl, source: 'web' });
}
