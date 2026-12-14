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
