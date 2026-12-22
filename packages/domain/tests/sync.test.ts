import { describe, expect, it } from 'vitest';
import {
  LOCAL_ONLY_TABLES,
  SYNC_TABLES,
  SYNC_TABLES_BODY,
  SYNC_TABLES_ROUTINE,
} from '../src/sync/sync';

describe('sync tables (README §29.3)', () => {
  it('puts each table in one list only', () => {
    const all = [...SYNC_TABLES_BODY, ...SYNC_TABLES_ROUTINE, ...LOCAL_ONLY_TABLES];
    expect(new Set(all).size).toBe(all.length);
    expect(SYNC_TABLES).toEqual([...SYNC_TABLES_BODY, ...SYNC_TABLES_ROUTINE]);
  });

  it('keeps exams and the Coach on the computer', () => {
    const synced: readonly string[] = SYNC_TABLES;
    for (const table of synced) expect(table).not.toMatch(/^(health_|coach_|ai_)/);
    expect(LOCAL_ONLY_TABLES).toEqual(
      expect.arrayContaining(['health_exams', 'health_documents', 'coach_messages']),
    );
  });
});
