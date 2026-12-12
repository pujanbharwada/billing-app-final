import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import type { PropsWithChildren } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithCustomToken,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut as firebaseSignOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { isFirebaseConfigured, WEB_APP_URL } from '../config/firebase';
import { auth, googleProvider } from '../lib/firebase';
import { apiFetch } from '../lib/api';
import { getMyProfile, type Profile } from '../services/profileService';

export type AuthUser = {
  id: string;
  email: string | null;
};

type AuthResult = { error: string | null };

type AuthContextValue = {
  user: AuthUser | null;
  initializing: boolean;
  profile: Profile | null;
  isAdmin: boolean;
  profileLoading: boolean;
  signUp: (email: string, password: string) => Promise<AuthResult>;
  signIn: (email: string, password: string) => Promise<AuthResult>;
  signInWithGoogle: () => Promise<AuthResult>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function mapUser(u: FirebaseUser | null): AuthUser | null {
  if (!u) return null;
  return { id: u.uid, email: u.email ?? null };
}

function formatAuthError(err: any, fallback: string): string {
  const code = String(err?.code || '');
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email or password.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Please log in.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters.';
    case 'auth/too-many-requests':
      return 'Too many failed attempts. Please wait a few minutes and try again.';
    case 'auth/network-request-failed':
      return 'Network error. Please check your internet connection.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Google sign-in was cancelled.';
    case 'auth/user-disabled':
      return 'This account has been disabled.';
    case 'auth/operation-not-allowed':
      return 'This sign-in method is not enabled.';
    default: {
      const msg = String(err?.message || '');
      if (msg && !msg.includes('Firebase:')) return msg;
      return fallback;
    }
  }
}

export function AuthProvider({ children }: PropsWithChildren) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);

  useEffect(() => {
    if (!isFirebaseConfigured || !auth) {
      setInitializing(false);
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, fbUser => {
      setUser(mapUser(fbUser));
      setInitializing(false);
    });

    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!Capacitor.isNativePlatform() || !isFirebaseConfigured || !auth) return;

    const handleAppUrl = async ({ url }: { url: string }) => {
      await Browser.close().catch(() => {});
      const query = url.split('?')[1] || url.split('#')[1] || '';
      const params = new URLSearchParams(query);
      const token = params.get('token');
      if (token) {
        await signInWithCustomToken(auth, token).catch(err => {
          console.error('Mobile custom token sign-in failed:', err);
        });
      }
    };

    const sub = App.addListener('appUrlOpen', handleAppUrl);
    App.getLaunchUrl().then(launchUrl => {
      if (launchUrl?.url) handleAppUrl({ url: launchUrl.url });
    });

    return () => {
      sub.then(h => h.remove()).catch(() => {});
    };
  }, []);

  useEffect(() => {
    const userId = user?.id;
    if (!userId) {
      setProfile(null);
      return;
    }

    let active = true;
    setProfileLoading(true);

    async function loadOrBootstrap() {
      try {
        const res = await apiFetch<{ profile: Profile }>('/api/auth/bootstrap', {
          method: 'POST',
        });
        if (active) {
          setProfile(res.profile ?? null);
        }
      } catch {
        const existing = await getMyProfile(userId!).catch(() => null);
        if (active) {
          if (!existing) {
            await firebaseSignOut(auth).catch(() => {});
            setUser(null);
            setProfile(null);
          } else {
            setProfile(existing);
          }
        }
      } finally {
        if (active) setProfileLoading(false);
      }
    }

    loadOrBootstrap();

    return () => {
      active = false;
    };
  }, [user?.id]);

  useEffect(() => {
    const userId = user?.id;
    if (!userId || !auth) return;

    let failCount = 0;
    const MAX_FAILS = 3;

    const heartbeat = setInterval(async () => {
      try {
        const p = await getMyProfile(userId);
        if (!p) {
          failCount++;
          if (failCount >= MAX_FAILS) {
            await firebaseSignOut(auth).catch(() => {});
            setUser(null);
            setProfile(null);
          }
        } else {
          failCount = 0;
        }
      } catch {
        failCount++;
        if (failCount >= MAX_FAILS) {
          await firebaseSignOut(auth).catch(() => {});
          setUser(null);
          setProfile(null);
        }
      }
    }, 6000);

    return () => clearInterval(heartbeat);
  }, [user?.id]);

  const signUp = useCallback(
    async (email: string, password: string): Promise<AuthResult> => {
      try {
        await createUserWithEmailAndPassword(auth, email.trim(), password);
        return { error: null };
      } catch (e: any) {
        return { error: formatAuthError(e, 'Could not create account.') };
      }
    },
    [],
  );

  const signIn = useCallback(
    async (email: string, password: string): Promise<AuthResult> => {
      try {
        await signInWithEmailAndPassword(auth, email.trim(), password);
        return { error: null };
      } catch (e: any) {
        return { error: formatAuthError(e, 'Incorrect email or password.') };
      }
    },
    [],
  );

  const signInWithGoogle = useCallback(async (): Promise<AuthResult> => {
    try {
      if (Capacitor.isNativePlatform()) {
        await Browser.open({
          url: `${WEB_APP_URL}/mobile-auth`,
          windowName: '_self',
        });
        return { error: null };
      }

      try {
        await signInWithPopup(auth, googleProvider);
      } catch (popupErr: any) {
        if (popupErr?.code === 'auth/popup-blocked') {
          await signInWithRedirect(auth, googleProvider);
        } else {
          throw popupErr;
        }
      }
      return { error: null };
    } catch (e: any) {
      return { error: formatAuthError(e, 'Google sign-in failed.') };
    }
  }, []);

  const signOut = useCallback(async () => {
    if (auth) {
      await firebaseSignOut(auth);
    }
    setUser(null);
    setProfile(null);
  }, []);

  const value: AuthContextValue = {
    user,
    initializing,
    profile,
    isAdmin: profile?.role === 'admin',
    profileLoading,
    signUp,
    signIn,
    signInWithGoogle,
    signOut,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside an <AuthProvider>');
  }
  return ctx;
}
