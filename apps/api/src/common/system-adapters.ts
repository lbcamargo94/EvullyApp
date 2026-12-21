import { v7 as uuidv7 } from 'uuid';
import type { Clock, IdGenerator } from './ports';

export const systemClock: Clock = { nowIso: () => new Date().toISOString() };

export const uuidV7Generator: IdGenerator = { next: () => uuidv7() };
