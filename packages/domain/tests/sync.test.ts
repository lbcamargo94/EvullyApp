import { describe, expect, it } from 'vitest';
import {
  keepsOldestRecord,
  LOCAL_ONLY_TABLES,
  resolveSyncChange,
  SYNC_HISTORY_TABLES,
  SYNC_RECORD_TABLES,
  SYNC_RECORD_TABLES_BODY,
  SYNC_RECORD_TABLES_ROUTINE,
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

  it('sends every routine table, template items inside their template', () => {
    expect([...SYNC_RECORD_TABLES_ROUTINE].sort()).toEqual(
      SYNC_TABLES_ROUTINE.filter((table) => table !== 'meal_template_items').sort(),
    );
    const order: readonly string[] = SYNC_RECORD_TABLES;
    const before = (parent: string, child: string) =>
      expect(order.indexOf(parent)).toBeLessThan(order.indexOf(child));
    before('exercises', 'workout_plan_exercises');
    before('workout_plans', 'workout_days');
    before('workout_days', 'workout_plan_exercises');
    before('workout_plan_exercises', 'exercise_performances');
    before('workout_sessions', 'exercise_performances');
    before('exercise_performances', 'exercise_sets');
    before('habit_definitions', 'habit_logs');
    expect(SYNC_RECORD_TABLES).toEqual([...SYNC_RECORD_TABLES_BODY, ...SYNC_RECORD_TABLES_ROUTINE]);
  });

  it('treats targets as insert-only history', () => {
    expect(SYNC_HISTORY_TABLES).toEqual(
      expect.arrayContaining(['nutrition_targets', 'cardio_targets', 'sleep_targets']),
    );
  });

  it('keeps the record with the oldest id on every device', () => {
    const older = '0190a000-0000-7000-8000-000000000001';
    const newer = '0190a000-0000-7000-8000-000000000002';
    expect(keepsOldestRecord(older, newer)).toBe(true);
    expect(keepsOldestRecord(newer, older)).toBe(false);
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
