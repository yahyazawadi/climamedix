import { useState, useEffect } from 'preact/hooks';
import { supabase } from '../../utils/supabaseClient';

const STORAGE_KEY = 'cm_site_content_cache_v1';

let memoryItems = null;
let fetchPromise = null;
let hasFetchedThisSession = false;
const listeners = new Set();

function readCache() {
  if (memoryItems) return memoryItems;
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.items === 'object' && parsed.items !== null) {
        memoryItems = parsed.items;
        return memoryItems;
      }
    }
  } catch {
    // ignore corrupted cache
  }
  memoryItems = {};
  return memoryItems;
}

function writeCache(items) {
  memoryItems = items;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ items, cached_at: Date.now() }));
    }
  } catch {
    // ignore storage quota errors
  }
  for (const fn of listeners) {
    try {
      fn(memoryItems);
    } catch {
      // ignore listener errors
    }
  }
}

export function loadSiteContentOnce(force = false) {
  if (hasFetchedThisSession && !force) return Promise.resolve(readCache());
  if (fetchPromise && !force) return fetchPromise;

  fetchPromise = fetch('/api/site-content', { cache: 'default' })
    .then(async (res) => {
      if (res.status === 304) {
        hasFetchedThisSession = true;
        return readCache();
      }
      if (!res.ok) return readCache();
      const ct = res.headers.get('content-type') || '';
      if (!ct.includes('application/json')) return readCache();
      const body = await res.json();
      if (body && typeof body.items === 'object' && body.items !== null) {
        hasFetchedThisSession = true;
        writeCache(body.items);
        return body.items;
      }
      return readCache();
    })
    .catch(() => readCache())
    .finally(() => {
      fetchPromise = null;
    });

  return fetchPromise;
}

export function useSiteContentItem(key) {
  const [items, setItems] = useState(() => readCache());

  useEffect(() => {
    listeners.add(setItems);
    loadSiteContentOnce(false);
    return () => {
      listeners.delete(setItems);
    };
  }, []);

  return items?.[key] || null;
}

async function authHeaders() {
  const { data } = await supabase.auth.getSession();
  const token = data?.session?.access_token;
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

export async function saveSiteContent(payload) {
  const headers = await authHeaders();
  const res = await fetch('/api/site-content', {
    method: 'PUT',
    headers,
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Save failed (${res.status})`);
  if (data.item?.key) {
    const next = { ...readCache(), [data.item.key]: data.item };
    writeCache(next);
  }
  return data.item;
}

export async function resetSiteContent(key) {
  const headers = await authHeaders();
  const res = await fetch(`/api/site-content?key=${encodeURIComponent(key)}`, {
    method: 'DELETE',
    headers,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Reset failed (${res.status})`);
  const next = { ...readCache() };
  delete next[key];
  writeCache(next);
  return data;
}

