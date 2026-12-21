/** Source of "now"; nothing else may read the system clock (README §5.5). */
export interface Clock {
  /** Current instant, ISO 8601 UTC. */
  nowIso(): string;
}

export interface IdGenerator {
  /** New UUID v7 (README §6.1). */
  next(): string;
}

export const CLOCK = Symbol('Clock');
export const ID_GENERATOR = Symbol('IdGenerator');
