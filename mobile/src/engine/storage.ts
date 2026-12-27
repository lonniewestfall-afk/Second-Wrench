import AsyncStorage from '@react-native-async-storage/async-storage';
import type { CheckSession } from './session';
import { replay } from './session';

const KEY = 'sw.check.session.v1';

export async function saveSession(session: CheckSession | null): Promise<void> {
  if (!session) {
    await AsyncStorage.removeItem(KEY);
    return;
  }
  await AsyncStorage.setItem(
    KEY,
    JSON.stringify({
      mode: session.mode,
      pendingSystem: session.pendingSystem,
      history: session.history
    })
  );
}

export async function loadSession(): Promise<CheckSession | null> {
  const raw = await AsyncStorage.getItem(KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { mode?: 'real' | 'test'; pendingSystem?: string; history?: CheckSession['history'] };
    if (!parsed || !Array.isArray(parsed.history)) return null;
    return replay(parsed.mode === 'test' ? 'test' : 'real', parsed.history, parsed.pendingSystem || '');
  } catch {
    return null;
  }
}
