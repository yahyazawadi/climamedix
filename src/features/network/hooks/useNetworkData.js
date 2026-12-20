import { useEffect, useState, useCallback } from 'preact/hooks';
import { useAuth } from '../../auth/hooks/useAuth';
import { networkApi, fetchCmsSections } from '../services/networkApi';
import { mergeSection } from '../networkContent';

// Module-level cache so moving between Network pages does not refetch CMS copy.
let cmsCache = null;
let cmsPromise = null;

export function invalidateNetworkCms() {
  cmsCache = null;
  cmsPromise = null;
}

export function useNetworkCms() {
  const [rows, setRows] = useState(cmsCache || {});
  useEffect(() => {
    if (cmsCache) return undefined;
    let alive = true;
    if (!cmsPromise) cmsPromise = fetchCmsSections().catch(() => null);
    cmsPromise.then((r) => {
      cmsPromise = null;
      if (r && Object.keys(r).length > 0) {
        cmsCache = r;
        if (alive) setRows(r);
      } else if (alive) {
        setRows({});
      }
    });
    return () => {
      alive = false;
    };
  }, []);
  return useCallback((sectionKey, lang) => mergeSection(sectionKey, lang, rows[sectionKey]), [rows]);
}

/**
 * The signed-in user's Network membership.
 * state: 'anonymous' | 'loading' | 'ready' | 'error'
 * status: 'not_member' | 'pending' | 'approved' | 'rejected' | 'inactive' | 'needs_info'
 */
export function useNetworkMembership() {
  const { user, loading: authLoading } = useAuth();
  const [result, setResult] = useState({ state: 'loading', status: 'not_member', membership: null });

  const load = useCallback(async () => {
    if (!user) {
      setResult({ state: 'anonymous', status: 'not_member', membership: null });
      return;
    }
    setResult((r) => ({ ...r, state: 'loading' }));
    const res = await networkApi.getMyMembership();
    if (res.ok) {
      setResult({ state: 'ready', status: res.data.status || 'not_member', membership: res.data.membership || null });
    } else {
      setResult({ state: 'error', status: 'not_member', membership: null });
    }
  }, [user?.id]);

  useEffect(() => {
    if (authLoading) return;
    load();
  }, [authLoading, load]);

  return {
    ...result,
    isMember: result.status === 'approved',
    reload: load,
    setMembership: (membership) =>
      setResult({ state: 'ready', status: membership?.status || 'not_member', membership }),
  };
}
