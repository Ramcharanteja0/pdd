import { supabase } from './supabase';

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL
  || (import.meta.env.DEV ? 'http://localhost:4000' : '');

export function asArray(value) {
  return Array.isArray(value) ? value : [];
}

export function normalizeListResponse(payload) {
  if (Array.isArray(payload)) return payload;
  if (payload && Array.isArray(payload.items)) return payload.items;
  if (payload && Array.isArray(payload.data)) return payload.data;
  return [];
}

export async function buildBackendError(response, actionLabel, table) {
  let code = '';
  let message = '';
  try {
    const body = await response.json();
    code = body?.code ? String(body.code) : '';
    const rawDetail = body?.detail ?? body?.error ?? body?.message ?? '';
    message = typeof rawDetail === 'string' ? rawDetail : JSON.stringify(rawDetail);
  } catch { /* ignore non-JSON body */ }
  const parts = [`HTTP ${response.status}`];
  if (code) parts.push(`code ${code}`);
  if (message) parts.push(message);
  return new Error(`Failed to ${actionLabel} ${table} (${parts.join(' - ')})`);
}

export async function fetchBackend(path, options = {}) {
  if (!BACKEND_URL) throw new Error('Backend URL is not configured.');
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  const accessToken = data?.session?.access_token;
  if (!accessToken) throw new Error('Sign in before accessing backend data.');

  const headers = {
    ...(options.headers || {}),
    Authorization: `Bearer ${accessToken}`,
  };
  const organizationId = globalThis.localStorage?.getItem('crowdiq_org_id');
  if (organizationId) headers['X-Organization-Id'] = organizationId;
  return fetch(`${BACKEND_URL.replace(/\/$/, '')}${path}`, {
    ...options,
    headers,
  });
}
