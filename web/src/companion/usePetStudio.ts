import { useCallback, useEffect, useRef, useState } from 'react';
import { accountRequest, type AccountSession } from '../protocol/accountSession';
import { type PetProfile } from './petAppearance';

export function usePetStudio(session: AccountSession, enabled: boolean) {
  const [profile, setProfile] = useState<PetProfile | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const scope = useRef<AbortController | null>(null);
  const sequence = useRef(0);
  const writing = useRef(false);
  const channel = useRef<BroadcastChannel | null>(null);
  const refresh = useCallback(
    async (visit = false) => {
      const signal = scope.current?.signal;
      if (!signal || signal.aborted || writing.current) return;
      const order = ++sequence.current;
      try {
        const value = await accountRequest<PetProfile>(
          '/api',
          visit ? '/pets?visit=1' : '/pets',
          session,
          undefined,
          signal,
        );
        if (!signal.aborted && sequence.current === order) {
          setProfile(value);
          setError('');
        }
      } catch (cause) {
        if (!signal.aborted && sequence.current === order)
          setError(cause instanceof Error ? cause.message : '无法读取宠物。');
      }
    },
    [session],
  );
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    scope.current = controller;
    const updates =
      typeof BroadcastChannel === 'function' ? new BroadcastChannel('dot-pet:' + session.user.id) : null;
    channel.current = updates;
    if (updates) updates.onmessage = () => void refresh();
    const visible = () => {
      if (!document.hidden) void refresh(true);
    };
    void refresh(true);
    document.addEventListener('visibilitychange', visible);
    window.addEventListener('focus', visible);
    window.addEventListener('dot:pets', visible);
    return () => {
      controller.abort();
      updates?.close();
      channel.current = null;
      window.removeEventListener('focus', visible);
      window.removeEventListener('dot:pets', visible);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [enabled, refresh, session.user.id]);
  const pending = [profile?.active.phase, profile?.draft?.phase].some(
    (phase) => phase && ['queued', 'drawing', 'extra_queued', 'extra_drawing'].includes(phase),
  );
  useEffect(() => {
    if (!enabled || !pending) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) void refresh();
    }, 1000);
    return () => window.clearInterval(timer);
  }, [enabled, pending, refresh]);
  async function apply(input: Record<string, unknown>) {
    const signal = scope.current?.signal;
    if (!profile || !signal || signal.aborted || writing.current) return false;
    writing.current = true;
    ++sequence.current;
    setSaving(true);
    setError('');
    try {
      const value = await accountRequest<PetProfile>(
        '/api',
        '/pets',
        session,
        { ...input, revision: profile.revision },
        signal,
      );
      if (signal.aborted) return false;
      setProfile(value);
      channel.current?.postMessage('updated');
      return true;
    } catch (cause) {
      if (!signal.aborted) {
        try {
          const latest = await accountRequest<PetProfile>('/api', '/pets', session, undefined, signal);
          if (!signal.aborted) setProfile(latest);
        } catch {}
        if (!signal.aborted) setError(cause instanceof Error ? cause.message : '宠物操作尚未确认。');
      }
      return false;
    } finally {
      writing.current = false;
      if (!signal.aborted) setSaving(false);
    }
  }
  return { profile, error, saving, refresh, apply };
}
