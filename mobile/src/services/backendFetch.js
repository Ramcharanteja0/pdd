import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { supabase } from './supabase';

const ORG_ID_KEY = 'crowdiq_org_id';
const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL
  || (__DEV__ ? 'http://localhost:4000' : '');

export async function getOrganizationId() {
  if (Platform.OS === 'web') {
    return globalThis.sessionStorage?.getItem(ORG_ID_KEY) ?? null;
  }
  return await SecureStore.getItemAsync(ORG_ID_KEY);
}

export async function setOrganizationId(orgId) {
  if (Platform.OS === 'web') {
    if (orgId) globalThis.sessionStorage?.setItem(ORG_ID_KEY, String(orgId));
    else globalThis.sessionStorage?.removeItem(ORG_ID_KEY);
    return;
  }
  if (orgId) await SecureStore.setItemAsync(ORG_ID_KEY, String(orgId));
  else await SecureStore.deleteItemAsync(ORG_ID_KEY);
}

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
  const organizationId = await getOrganizationId();
  if (organizationId) headers['X-Organization-Id'] = organizationId;
  return fetch(`${BACKEND_URL.replace(/\/$/, '')}${path}`, {
    ...options,
    headers,
  });
}
