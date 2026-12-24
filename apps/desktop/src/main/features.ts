import { app } from 'electron';

/**
 * The Evully Coach stays hidden until it is tested with a real OpenAI key, the
 * last task of the project (README §21.5). Turning it on for everyone is this
 * constant; outside the installed app, `EVULLY_COACH=1` shows it for
 * `npm run dev` and the end-to-end tests.
 */
const COACH_RELEASED = false;

export function coachAvailable(): boolean {
  if (COACH_RELEASED) return true;
  return !app.isPackaged && process.env['EVULLY_COACH'] === '1';
}

/**
 * The Evully API for accounts (README §29.3). Until there is a public server
 * (alpha.7), only `npm run dev` with `EVULLY_API_URL` shows the section; the
 * installed app ignores the variable.
 */
export function accountApiUrl(): string | null {
  if (app.isPackaged) return null;
  const url = process.env['EVULLY_API_URL'];
  return url && /^https?:\/\/[^\s]+$/.test(url) ? url : null;
}

/**
 * The Google "Desktop app" client (BACKEND.md §6), from `EVULLY_GOOGLE_CLIENT_ID`
 * and `EVULLY_GOOGLE_CLIENT_SECRET` in development only, like the API URL;
 * how the installed app gets it is decided with the public server (alpha.7).
 */
export function googleClient(): { clientId: string; clientSecret: string } | null {
  if (app.isPackaged) return null;
  const clientId = process.env['EVULLY_GOOGLE_CLIENT_ID'];
  const clientSecret = process.env['EVULLY_GOOGLE_CLIENT_SECRET'];
  if (!clientId || !clientSecret) return null;
  return /\.apps\.googleusercontent\.com$/.test(clientId) ? { clientId, clientSecret } : null;
}
