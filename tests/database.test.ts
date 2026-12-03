import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { TrackerDatabase } from '../src/main/db/database';

const tempDirs: string[] = [];

function makeTempDbPath(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'my-tracker-db-'));
  tempDirs.push(dir);
  return path.join(dir, 'test.db');
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('TrackerDatabase', () => {
  it('handles projects, labels, sessions with tasks, post-completion editing, heartbeat and analytics', async () => {
    const dbPath = makeTempDbPath();
    const db = await TrackerDatabase.open(dbPath);

    const lbl = db.createLabel('Backend', '#3b82f6');
    const proj = db.createProject({
      name: 'Refatoração App',
      description: 'Electron + React',
      color: '#8A05BE',
      labelIds: [lbl.id],
    });
    expect(proj.labels.map((l) => l.name)).toContain('Backend');

    const session = db.createSession({
      activityType: 'Trabalho',
      projectId: proj.id,
      startedAt: '2026-12-01T09:00:00.000',
      endedAt: '2026-12-01T10:30:00.000',
      summary: 'Implementado banco SQLite',
      tasks: [{ id: 't1', text: 'Criar schema', done: true, createdAt: '2026-12-01T09:05:00.000' }],
    });
    expect(session).not.toBeNull();
    expect(session!.durationMin).toBeCloseTo(90, 2);

    // Edit session after completion
    const updated = db.updateSession({
      id: session!.id,
      summary: 'Implementado banco SQLite e testes',
      tasks: [
        { id: 't1', text: 'Criar schema', done: true, createdAt: '2026-12-01T09:05:00.000' },
        { id: 't2', text: 'Rodar testes', done: true, createdAt: '2026-12-01T10:00:00.000' },
      ],
    });
    expect(updated.tasks).toHaveLength(2);
    expect(updated.summary).toContain('testes');

    // Heartbeat save/recover/clear
    db.saveHeartbeat({
      projectId: proj.id,
      projectName: proj.name,
      startedAt: '2026-12-01T11:00:00.000',
      lastHeartbeatAt: '2026-12-01T11:15:00.000',
      elapsedMs: 15 * 60 * 1000,
      isPaused: false,
      pausedAt: null,
      summaryDraft: 'Em andamento',
      tasks: [{ id: 't3', text: 'UI', done: false, createdAt: '2026-12-01T11:01:00.000' }],
    });

    const recovered = db.getHeartbeat();
    expect(recovered).not.toBeNull();
    expect(recovered!.elapsedMs).toBe(900000);
    expect(recovered!.tasks).toHaveLength(1);

    db.clearHeartbeat();
    expect(db.getHeartbeat()).toBeNull();

    // Analytics day & month
    const dayAnalytics = db.getAnalytics({
      viewMode: 'day',
      year: 2026,
      month: 12,
      day: 1,
    });
    expect(dayAnalytics.workMinutes).toBeCloseTo(90, 2);
    expect(dayAnalytics.buckets.find((b) => b.key === '09')?.totalMinutes).toBeCloseTo(60, 2);
    expect(dayAnalytics.buckets.find((b) => b.key === '10')?.totalMinutes).toBeCloseTo(30, 2);

    db.close();

    // Reopen persisted DB from disk
    const reopened = await TrackerDatabase.open(dbPath);
    expect(reopened.listProjects(true)).toHaveLength(1);
    expect(reopened.listTimerPresets().length).toBeGreaterThanOrEqual(3);
    expect(reopened.getSettings().soundDurationSec).toBe(30);
    reopened.updateSettings({ soundDurationSec: 600 });
    expect(reopened.getSettings().soundDurationSec).toBe(600);
    reopened.close();
  });

  it('preserves active duration on paused sessions, edits, and day analytics buckets', async () => {
    const dbPath = makeTempDbPath();
    const db = await TrackerDatabase.open(dbPath);

    const proj = db.createProject({
      name: 'Projeto Pausado',
      description: 'Teste de pausa',
      color: '#8A05BE',
    });

    // Session spanning 6h wall clock (14:00 -> 20:00) with only 72m active time
    const created = db.createSession({
      activityType: 'Trabalho',
      projectId: proj.id,
      startedAt: '2026-12-02T14:00:00.000',
      endedAt: '2026-12-02T20:00:00.000',
      durationMin: 72,
      summary: 'Sessão com pausas longas',
      tasks: [],
    });
    expect(created).not.toBeNull();
    expect(created!.durationMin).toBeCloseTo(72, 4);

    // Updating only summary & tasks without passing durationMin must preserve 72m
    const editedNotesOnly = db.updateSession({
      id: created!.id,
      summary: 'Sessão com pausas longas - revisada',
      tasks: [{ id: 't1', text: 'Ajuste', done: true, createdAt: '2026-12-02T14:10:00.000' }],
    });
    expect(editedNotesOnly.durationMin).toBeCloseTo(72, 4);

    // Explicitly updating durationMin without changing timestamps persists new active duration
    const editedDuration = db.updateSession({
      id: created!.id,
      durationMin: 80,
    });
    expect(editedDuration.durationMin).toBeCloseTo(80, 4);

    // Day analytics must scale hourly buckets to active durationMin (80m), not 360m wall span
    const dayAnalytics = db.getAnalytics({
      viewMode: 'day',
      year: 2026,
      month: 12,
      day: 2,
    });
    expect(dayAnalytics.workMinutes).toBeCloseTo(80, 4);
    expect(dayAnalytics.byActivity.find((a) => a.activityType === 'Trabalho')?.minutes).toBeCloseTo(80, 4);
    const bucketSum = dayAnalytics.buckets.reduce((acc, b) => acc + b.totalMinutes, 0);
    expect(bucketSum).toBeCloseTo(80, 4);

    db.close();
  });

  it('distributes day analytics accurately across hours using activeSegments and zeroing pauses', async () => {
    const dbPath = makeTempDbPath();
    const db = await TrackerDatabase.open(dbPath);

    const proj = db.createProject({
      name: 'Projeto Segmentado',
      description: 'Teste por hora exata',
      color: '#3b82f6',
    });

    // Worked 17:00->17:15 (15m), paused 17:15->19:00 (1h45m), worked 19:00->19:15 (15m)
    const created = db.createSession({
      activityType: 'Trabalho',
      projectId: proj.id,
      startedAt: '2026-12-02T17:00:00.000',
      endedAt: '2026-12-02T19:15:00.000',
      activeSegments: [
        { startedAt: '2026-12-02T17:00:00.000', endedAt: '2026-12-02T17:15:00.000' },
        { startedAt: '2026-12-02T19:00:00.000', endedAt: '2026-12-02T19:15:00.000' },
      ],
      summary: 'Com pausa longa no meio',
      tasks: [],
    });

    expect(created).not.toBeNull();
    expect(created!.durationMin).toBeCloseTo(30, 4);
    expect(created!.activeSegments).toHaveLength(2);

    const dayAnalytics = db.getAnalytics({
      viewMode: 'day',
      year: 2026,
      month: 12,
      day: 2,
    });

    expect(dayAnalytics.buckets.find((b) => b.key === '17')?.totalMinutes).toBeCloseTo(15, 4);
    expect(dayAnalytics.buckets.find((b) => b.key === '18')?.totalMinutes).toBeCloseTo(0, 4);
    expect(dayAnalytics.buckets.find((b) => b.key === '19')?.totalMinutes).toBeCloseTo(15, 4);

    // Updating segments via updateSession recomputes duration and hourly buckets
    const updated = db.updateSession({
      id: created!.id,
      startedAt: '2026-12-02T17:00:00.000',
      endedAt: '2026-12-02T19:15:00.000',
      activeSegments: [
        { startedAt: '2026-12-02T17:00:00.000', endedAt: '2026-12-02T17:15:00.000' },
        { startedAt: '2026-12-02T18:45:00.000', endedAt: '2026-12-02T19:15:00.000' },
      ],
    });
    expect(updated.durationMin).toBeCloseTo(45, 4);

    const updatedDay = db.getAnalytics({
      viewMode: 'day',
      year: 2026,
      month: 12,
      day: 2,
    });
    expect(updatedDay.buckets.find((b) => b.key === '17')?.totalMinutes).toBeCloseTo(15, 4);
    expect(updatedDay.buckets.find((b) => b.key === '18')?.totalMinutes).toBeCloseTo(15, 4);
    expect(updatedDay.buckets.find((b) => b.key === '19')?.totalMinutes).toBeCloseTo(15, 4);

    // Heartbeat preserves activeSegments
    db.saveHeartbeat({
      projectId: proj.id,
      projectName: proj.name,
      startedAt: '2026-12-02T20:00:00.000',
      lastHeartbeatAt: '2026-12-02T20:20:00.000',
      elapsedMs: 10 * 60 * 1000,
      isPaused: true,
      pausedAt: '2026-12-02T20:20:00.000',
      activeSegments: [{ startedAt: '2026-12-02T20:00:00.000', endedAt: '2026-12-02T20:10:00.000' }],
      summaryDraft: '',
      tasks: [],
    });
    const hb = db.getHeartbeat();
    expect(hb?.activeSegments).toHaveLength(1);
    expect(hb?.activeSegments?.[0].endedAt).toBe('2026-12-02T20:10:00.000');

    db.close();
  });
});

