import { net, safeStorage } from 'electron';
import { EncryptedFileStore } from '../modules/shared/encrypted-file-store';
import { HttpAccountApi } from '../modules/sync/adapters/http-account-api';

/**
 * Account in main (README §29.3): the session token is encrypted with
 * `safeStorage` (Windows DPAPI) next to the Coach keys, and the API is called
 * with `net.fetch` from main only; the renderer never sees the token.
 */
export function electronAccount(secretsDirectory: string, apiUrl: string | null) {
  return {
    available: apiUrl !== null,
    // Without a URL nothing is called: every use case checks `available` first.
    api: new HttpAccountApi(apiUrl ?? 'http://127.0.0.1:9', (url, init) => net.fetch(url, init)),
    tokens: new EncryptedFileStore(secretsDirectory, 'account', safeStorage),
  };
}
