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
