import { describe, expect, it } from 'vitest';
import {
  LOCAL_ONLY_TABLES,
  resolveSyncChange,
  SYNC_RECORD_TABLES_BODY,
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

describe('sync records (BACKEND.md §7.3)', () => {
  it('sends every body table, children inside their parent', () => {
    const children = ['body_weight_tags', 'body_measurement_values'];
    expect([...SYNC_RECORD_TABLES_BODY].sort()).toEqual(
      SYNC_TABLES_BODY.filter((table) => !children.includes(table)).sort(),
    );
    const order: readonly string[] = SYNC_RECORD_TABLES_BODY;
    expect(order.indexOf('tags')).toBeLessThan(order.indexOf('body_weights'));
    expect(order[0]).toBe('profiles');
  });
});

describe('resolveSyncChange (BACKEND.md §7.4)', () => {
  const edit = (baseVersion: number | null) => ({ baseVersion, deleted: false });
  const del = (baseVersion: number | null) => ({ baseVersion, deleted: true });
  const live = { serverVersion: 7, deleted: false };
  const gone = { serverVersion: 7, deleted: true };

  it('applies a new record', () => {
    expect(resolveSyncChange(null, edit(null), false)).toEqual({ apply: true, conflict: null });
  });

  it('applies an edit made from the current version', () => {
    expect(resolveSyncChange(live, edit(7), false)).toEqual({ apply: true, conflict: null });
  });

  it('lets the last edit win and records the conflict', () => {
    expect(resolveSyncChange(live, edit(3), false)).toEqual({ apply: true, conflict: 'edit' });
  });

  it('accepts a record sent again after reconnecting without a conflict', () => {
    expect(resolveSyncChange(live, edit(null), false)).toEqual({ apply: true, conflict: null });
  });

  it('lets a deletion win over an edit made elsewhere', () => {
    expect(resolveSyncChange(live, del(3), false)).toEqual({ apply: true, conflict: 'delete' });
    expect(resolveSyncChange(live, del(7), false)).toEqual({ apply: true, conflict: null });
  });

  it('keeps a deleted record deleted', () => {
    expect(resolveSyncChange(gone, edit(7), false)).toEqual({ apply: false, conflict: 'delete' });
    expect(resolveSyncChange(gone, del(3), false)).toEqual({ apply: false, conflict: null });
  });

  it('never reports a conflict on insert-only history', () => {
    expect(resolveSyncChange(live, edit(3), true)).toEqual({ apply: true, conflict: null });
  });
});
