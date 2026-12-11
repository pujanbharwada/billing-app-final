import { useEffect, useState } from 'react';
import { signInWithPopup, signInWithRedirect, getRedirectResult } from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';
import { apiFetch } from '../lib/api';
import { Card, Spinner } from '../components/UI';

export function MobileAuthPage() {
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState('Connecting to Google…');

  useEffect(() => {
    let active = true;

    async function completeMobileAuth() {
      try {
        const redirectRes = await getRedirectResult(auth).catch(() => null);
        if (!redirectRes?.user && !auth.currentUser) {
          try {
            await signInWithPopup(auth, googleProvider);
          } catch (err: any) {
            if (err?.code === 'auth/popup-blocked') {
              await signInWithRedirect(auth, googleProvider);
              return;
            }
            throw err;
          }
        }

        if (!active) return;
        setStatus('Returning to BusinessSathi app…');
        const { customToken } = await apiFetch<{ customToken: string }>(
          '/api/auth/mobile-token',
          { method: 'POST' },
        );
        window.location.href = `com.billingapp.app://login-callback?token=${encodeURIComponent(customToken)}`;
      } catch (e: any) {
        if (active) {
          setError(e?.message || 'Google sign-in failed.');
        }
      }
    }

    completeMobileAuth();
    return () => {
      active = false;
    };
  }, []);

  return (
    <div style={{ maxWidth: 420, margin: '60px auto', padding: 20 }}>
      <Card style={{ textAlign: 'center', padding: 24 }}>
        {error ? (
          <>
            <h2 style={{ marginTop: 0 }}>Sign-in Failed</h2>
            <p className="field-error">{error}</p>
          </>
        ) : (
          <Spinner text={status} />
        )}
      </Card>
    </div>
  );
}
