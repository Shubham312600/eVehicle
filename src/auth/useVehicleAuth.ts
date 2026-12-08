import { useCallback, useEffect, useState } from 'react';
import * as AuthSession from 'expo-auth-session';
import * as SecureStore from 'expo-secure-store';
import * as WebBrowser from 'expo-web-browser';

WebBrowser.maybeCompleteAuthSession();

type StoredSession = { accessToken: string; expiresAt: number; refreshToken?: string };
const SESSION_KEY = 'evehicle.oidc.session.v1';

export function useVehicleAuth() {
  const issuer = process.env.EXPO_PUBLIC_OIDC_ISSUER ?? '';
  const clientId = process.env.EXPO_PUBLIC_OIDC_CLIENT_ID ?? '';
  const configured = issuer.startsWith('https://') && clientId.trim().length > 0;
  const redirectUri = AuthSession.makeRedirectUri({ scheme: 'evehicle' });
  const [session, setSession] = useState<StoredSession | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let current = true;
    void SecureStore.getItemAsync(SESSION_KEY).then((raw) => {
      if (!current || !raw) return;
      try {
        const restored = JSON.parse(raw) as StoredSession;
        if (restored.accessToken && (restored.expiresAt > Date.now() + 30_000 || restored.refreshToken)) setSession(restored);
        else void SecureStore.deleteItemAsync(SESSION_KEY);
      } catch { void SecureStore.deleteItemAsync(SESSION_KEY); }
    }).catch(() => { if (current) setError('Secure sign-in storage is unavailable on this device.'); });
    return () => { current = false; };
  }, []);

  const getAccessToken = useCallback(async () => {
    const raw = await SecureStore.getItemAsync(SESSION_KEY);
    if (!raw) return null;
    try {
      const restored = JSON.parse(raw) as StoredSession;
      if (!restored.accessToken) {
        await SecureStore.deleteItemAsync(SESSION_KEY);
        setSession(null);
        return null;
      }
      if (restored.expiresAt > Date.now() + 30_000) return restored.accessToken;
      if (!restored.refreshToken || !configured) {
        await SecureStore.deleteItemAsync(SESSION_KEY);
        setSession(null);
        return null;
      }
      const discovery = await AuthSession.fetchDiscoveryAsync(issuer);
      const refreshed = await AuthSession.refreshAsync({ clientId, refreshToken: restored.refreshToken }, discovery);
      const next: StoredSession = {
        accessToken: refreshed.accessToken,
        refreshToken: refreshed.refreshToken ?? restored.refreshToken,
        expiresAt: Date.now() + (refreshed.expiresIn ?? 300) * 1000,
      };
      await SecureStore.setItemAsync(SESSION_KEY, JSON.stringify(next));
      setSession(next);
      return next.accessToken;
    } catch {
      await SecureStore.deleteItemAsync(SESSION_KEY);
      setSession(null);
      return null;
    }
  }, [clientId, configured, issuer]);

  const signIn = useCallback(async () => {
    if (!configured) {
      setError('Sign-in is not configured yet. No registration data will be sent.');
      return;
    }
    setBusy(true); setError('');
    try {
      const discovery = await AuthSession.fetchDiscoveryAsync(issuer);
      const request = await AuthSession.loadAsync({
        clientId,
        redirectUri,
        responseType: AuthSession.ResponseType.Code,
        scopes: ['openid', 'profile', 'vehicle_lookup', 'offline_access'],
        usePKCE: true,
      }, discovery);
      const result = await request.promptAsync(discovery);
      if (result.type !== 'success') {
        if (result.type === 'error') throw new Error('Sign-in was declined or could not be completed.');
        return;
      }
      const code = result.params.code;
      if (!code || !request.codeVerifier || !discovery.tokenEndpoint) throw new Error('The sign-in provider returned an incomplete authorization response.');
      const tokenResult = await AuthSession.exchangeCodeAsync({
        clientId,
        code,
        redirectUri,
        extraParams: { code_verifier: request.codeVerifier },
      }, discovery);
      const stored: StoredSession = {
        accessToken: tokenResult.accessToken,
        refreshToken: tokenResult.refreshToken,
        expiresAt: Date.now() + (tokenResult.expiresIn ?? 300) * 1000,
      };
      await SecureStore.setItemAsync(SESSION_KEY, JSON.stringify(stored));
      setSession(stored);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Sign-in could not be completed.');
    } finally { setBusy(false); }
  }, [clientId, configured, issuer, redirectUri]);

  const signOut = useCallback(async () => {
    setError('');
    try { await SecureStore.deleteItemAsync(SESSION_KEY); setSession(null); }
    catch { setError('Could not clear the saved sign-in.'); }
  }, []);

  return { configured, signedIn: Boolean(session && (session.expiresAt > Date.now() || session.refreshToken)), busy, error, signIn, signOut, getAccessToken };
}
