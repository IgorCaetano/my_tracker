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
    reopened.close();
  });
});

