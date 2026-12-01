import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { TrackerDatabase } from '../src/main/db/database';
import { migrateLegacyData } from '../src/main/db/legacyMigrator';

const tempDirs: string[] = [];

function makeTempDbPath(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'my-tracker-test-'));
  tempDirs.push(dir);
  return path.join(dir, 'test.db');
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('migrateLegacyData', () => {
  it('imports all legacy CSV projects, labels, work and move sessions without errors and is idempotent', async () => {
    const legacyRoot = path.resolve(process.cwd(), 'legacy_python');
    expect(fs.existsSync(legacyRoot)).toBe(true);

    const db = await TrackerDatabase.open(makeTempDbPath());

    const first = migrateLegacyData(db, legacyRoot);
    expect(first.errors).toEqual([]);
    expect(first.labelsImported).toBeGreaterThanOrEqual(2);
    expect(first.projectsImported).toBeGreaterThanOrEqual(8);
    expect(first.workSessionsImported).toBeGreaterThan(200);
    expect(first.moveSessionsImported).toBeGreaterThan(10);

    const projects = db.listProjects(true);
    expect(projects.some((p) => p.name === 'Busca de Aprovados - Jornalismo')).toBe(true);

    const sessions = db.listSessions({ viewMode: 'year', year: 2026 });
    expect(sessions.length).toBe(first.workSessionsImported + first.moveSessionsImported);

    // Second run must skip all duplicates
    const second = migrateLegacyData(db, legacyRoot);
    expect(second.errors).toEqual([]);
    expect(second.workSessionsImported).toBe(0);
    expect(second.moveSessionsImported).toBe(0);
    expect(second.skippedDuplicates).toBe(first.workSessionsImported + first.moveSessionsImported);

    db.close();
  });
});

