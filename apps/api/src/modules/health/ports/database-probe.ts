/** Answers whether the database accepts queries. */
export interface DatabaseProbe {
  ping(): Promise<boolean>;
}

export const DATABASE_PROBE = Symbol('DatabaseProbe');
