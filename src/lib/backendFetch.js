import { supabase } from './supabase';

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL
  || (import.meta.env.DEV ? 'http://localhost:4000' : '');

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
