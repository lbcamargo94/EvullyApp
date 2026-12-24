import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';

const GOOGLE_ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];
const GOOGLE_KEYS_URL = 'https://www.googleapis.com/oauth2/v3/certs';

/** Checks a Google ID token; false for any failure, never throws or logs the token. */
export type GoogleIdTokenVerifier = (token: string, nonce?: string) => Promise<boolean>;

/**
 * Verifies a Google ID token sent by the desktop (BACKEND.md §6): RS256
 * signature with Google's keys, issuer, audience (our client id), expiry, at
 * most one hour old and, always, the nonce the app generated for this sign-in.
 */
export function googleIdTokenVerifier(
  clientId: string,
  keys: JWTVerifyGetKey = createRemoteJWKSet(new URL(GOOGLE_KEYS_URL)),
): GoogleIdTokenVerifier {
  return async (token, nonce) => {
    if (!nonce) return false;
    try {
      const { payload } = await jwtVerify(token, keys, {
        issuer: GOOGLE_ISSUERS,
        audience: clientId,
        algorithms: ['RS256'],
        maxTokenAge: '1h',
      });
      return payload.nonce === nonce;
    } catch {
      return false;
    }
  };
}
