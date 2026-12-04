import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import * as SecureStore from 'expo-secure-store';
import * as Crypto from 'expo-crypto';
import { api } from '../api/client';
import type { User } from '../api/types';
import { game } from '../game/store';

const SESSION_KEY = 'clueless.session';
const DEVICE_KEY = 'clueless.deviceId';

type Session = { token: string; user: User };

type SessionContextValue = {
  ready: boolean;
  session: Session | null;
  // Saves a fresh sign-in; returns whether the user still needs a username.
  completeSignIn(token: string, user: User, needsUsername: boolean): Promise<boolean>;
  setUsername(username: string): Promise<void>;
  signOut(): Promise<void>;
};

const SessionContext = createContext<SessionContextValue | null>(null);

// The keychain survives reinstalls on iOS, so a reinstalled app gets its tickets back.
async function deviceId(): Promise<string> {
  let id = await SecureStore.getItemAsync(DEVICE_KEY);
  if (!id) {
    id = Crypto.randomUUID();
    await SecureStore.setItemAsync(DEVICE_KEY, id);
  }
  return id;
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);

  const clear = useCallback(async () => {
    await SecureStore.deleteItemAsync(SESSION_KEY);
    setSession(null);
    game.signOut();
    game.useGuest();
  }, []);

  const activate = useCallback(
    async (s: Session) => {
      setSession(s);
      game.useAccount({ token: s.token, deviceId: await deviceId(), onUnauthorized: () => void clear() }, s.user);
    },
    [clear],
  );

  useEffect(() => {
    (async () => {
      const saved = await SecureStore.getItemAsync(SESSION_KEY);
      const s: Session | null = saved ? JSON.parse(saved) : null;
      if (s?.user.username) await activate(s);
      else game.useGuest();
      setReady(true);
    })();
  }, [activate]);

  const save = async (s: Session) => {
    await SecureStore.setItemAsync(SESSION_KEY, JSON.stringify(s));
  };

  const completeSignIn = useCallback(
    async (token: string, user: User, needsUsername: boolean) => {
      const s = { token, user };
      await save(s);
      if (needsUsername) {
        setSession(s);
        return true;
      }
      await activate(s);
      return false;
    },
    [activate],
  );

  const setUsername = useCallback(
    async (username: string) => {
      if (!session) throw new Error('not signed in');
      const user = await api.setUsername(session.token, username);
      const s = { token: session.token, user };
      await save(s);
      await activate(s);
    },
    [session, activate],
  );

  const signOut = useCallback(async () => {
    if (session) {
      await game.sync();
      api.logout(session.token).catch(() => {});
    }
    await clear();
  }, [session, clear]);

  const value = useMemo(
    () => ({ ready, session, completeSignIn, setUsername, signOut }),
    [ready, session, completeSignIn, setUsername, signOut],
  );
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession outside SessionProvider');
  return ctx;
}

// Signed in with a username picked; anything else plays as a guest.
export function useIsSignedIn(): boolean {
  const { session } = useSession();
  return !!session?.user.username;
}
