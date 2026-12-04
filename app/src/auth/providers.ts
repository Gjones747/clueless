import { Platform } from 'react-native';
import * as AppleAuthentication from 'expo-apple-authentication';
import { api, isMockApi } from '../api/client';
import type { SignInResponse } from '../api/types';

export class SignInCancelled extends Error {}

export async function signInWithApple(): Promise<SignInResponse> {
  if (isMockApi) return api.signIn('apple', 'mock');
  try {
    const cred = await AppleAuthentication.signInAsync({
      requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME, AppleAuthentication.AppleAuthenticationScope.EMAIL],
    });
    if (!cred.identityToken) throw new Error('Apple returned no identity token');
    const name = [cred.fullName?.givenName, cred.fullName?.familyName].filter(Boolean).join(' ');
    return api.signIn('apple', cred.identityToken, name || undefined);
  } catch (e) {
    if ((e as { code?: string }).code === 'ERR_REQUEST_CANCELED') throw new SignInCancelled();
    throw e;
  }
}

let googleConfigured = false;

export async function signInWithGoogle(): Promise<SignInResponse> {
  if (isMockApi) return api.signIn('google', 'mock');
  // Loaded lazily so the app still runs in builds without the native module.
  const { GoogleSignin, isSuccessResponse } = await import('@react-native-google-signin/google-signin');
  if (!googleConfigured) {
    GoogleSignin.configure({
      iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
      webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
    });
    googleConfigured = true;
  }
  if (Platform.OS === 'android') await GoogleSignin.hasPlayServices();
  const res = await GoogleSignin.signIn();
  if (!isSuccessResponse(res)) throw new SignInCancelled();
  if (!res.data.idToken) throw new Error('Google returned no ID token');
  return api.signIn('google', res.data.idToken);
}
