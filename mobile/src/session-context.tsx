import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  CheckSession,
  goBack,
  pushAction,
  startSession
} from './engine/session';
import { loadSession, saveSession } from './engine/storage';
import type { HistoryAction } from './engine/types';

type SessionContextValue = {
  ready: boolean;
  session: CheckSession | null;
  start: (mode?: 'real' | 'test', pendingSystem?: string) => void;
  act: (action: HistoryAction) => string | null;
  back: () => boolean;
  clear: () => void;
  clearPending: () => void;
};

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<CheckSession | null>(null);

  useEffect(() => {
    loadSession()
      .then(saved => {
        if (saved) setSession(saved);
      })
      .finally(() => setReady(true));
  }, []);

  useEffect(() => {
    if (!ready) return;
    saveSession(session).catch(() => undefined);
  }, [ready, session]);

  const start = useCallback((mode: 'real' | 'test' = 'real', pendingSystem = '') => {
    setSession(startSession(mode, pendingSystem));
  }, []);

  const act = useCallback((action: HistoryAction) => {
    if (!session) return 'No check is open.';
    try {
      setSession(pushAction(session, action));
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : 'That answer could not be used.';
    }
  }, [session]);

  const back = useCallback(() => {
    if (!session) return false;
    const previous = goBack(session);
    if (!previous) return false;
    setSession(previous);
    return true;
  }, [session]);

  const clear = useCallback(() => setSession(null), []);

  const clearPending = useCallback(() => {
    setSession(current => (current ? { ...current, pendingSystem: '' } : current));
  }, []);

  const value = useMemo(
    () => ({ ready, session, start, act, back, clear, clearPending }),
    [ready, session, start, act, back, clear, clearPending]
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const value = useContext(SessionContext);
  if (!value) throw new Error('SessionProvider is missing.');
  return value;
}
