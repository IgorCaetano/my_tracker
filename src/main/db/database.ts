import fs from 'node:fs';
import path from 'node:path';
import initSqlJs, { Database, SqlJsStatic } from 'sql.js';
import type {
  ActiveSessionHeartbeat,
  AnalyticsBucket,
  AnalyticsSummary,
  AppSettings,
  CreateProjectInput,
  CreateSessionInput,
  HistoryFilter,
  Label,
  Project,
  SessionSegment,
  SessionTask,
  TimerPreset,
  UpdateProjectInput,
  UpdateSessionInput,
  WorkSession,
} from '../../shared/types';
import { DEFAULT_PALETTE, pad2, parseLocalIsoString, toLocalIsoString } from '../../shared/datetime';
import { DEFAULT_AI_PROMPT } from '../../shared/ai';

let sqlJsPromise: Promise<SqlJsStatic> | null = null;

function resolveWasmPath(): string {
  const candidates = [
    path.join(__dirname, 'sql-wasm.wasm'),
    path.resolve(process.cwd(), 'dist', 'main', 'sql-wasm.wasm'),
    path.resolve(process.cwd(), 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm'),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error(`sql-wasm.wasm not found. Checked: ${candidates.join(', ')}`);
}

async function getSqlJs(): Promise<SqlJsStatic> {
  if (!sqlJsPromise) {
    const wasmPath = resolveWasmPath();
    const wasmBinary = fs.readFileSync(wasmPath);
    sqlJsPromise = initSqlJs({ wasmBinary: wasmBinary.buffer.slice(wasmBinary.byteOffset, wasmBinary.byteOffset + wasmBinary.byteLength) });
  }
  return sqlJsPromise;
}

const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  heartbeatIntervalMin: 5,
  defaultSnoozeMin: 5,
  soundEnabled: true,
  soundVolume: 0.8,
  soundDurationSec: 30,
  legacyMigrated: false,
  aiModel: 'gemini-4-hydrogen',
  aiThinkingLevel: 'low',
  aiPrompt: DEFAULT_AI_PROMPT,
};

const DEFAULT_TIMER_PRESETS: TimerPreset[] = [
  {
    id: 'focus-default',
    name: 'Foco',
    kind: 'focus',
    mode: 'countdown',
    durationSec: 35 * 60,
    color: '#8A05BE',
    sound: 'alert',
    recordActivity: false,
    activityType: 'Trabalho',
    autoChainToId: 'break-default',
    autoStartNext: false,
    pauseWorkDuring: false,
    snoozeMinutes: 5,
    sortOrder: 0,
  },
  {
    id: 'break-default',
    name: 'Relaxamento / Movimento',
    kind: 'break',
    mode: 'countdown',
    durationSec: 5 * 60,
    color: '#22c55e',
    sound: 'success',
    recordActivity: true,
    activityType: 'Movimento',
    autoChainToId: 'focus-default',
    autoStartNext: false,
    pauseWorkDuring: true,
    snoozeMinutes: 5,
    sortOrder: 1,
  },
  {
    id: 'stretch-default',
    name: 'Alongamento',
    kind: 'stretch',
    mode: 'countdown',
    durationSec: 10 * 60,
    color: '#f59e0b',
    sound: 'success',
    recordActivity: true,
    activityType: 'Alongamento',
    autoChainToId: null,
    autoStartNext: false,
    pauseWorkDuring: false,
    snoozeMinutes: 5,
    sortOrder: 2,
  },
];

export class TrackerDatabase {
  private db!: Database;
  private readonly dbPath: string;
  private dirty = false;

  private constructor(dbPath: string) {
    this.dbPath = dbPath;
  }

  static async open(dbPath: string): Promise<TrackerDatabase> {
    const instance = new TrackerDatabase(dbPath);
    await instance.init();
    return instance;
  }

  getPath(): string {
    return this.dbPath;
  }

  private async init(): Promise<void> {
    const SQL = await getSqlJs();
    const dir = path.dirname(this.dbPath);
    fs.mkdirSync(dir, { recursive: true });

    if (fs.existsSync(this.dbPath)) {
      const fileBytes = fs.readFileSync(this.dbPath);
      this.db = new SQL.Database(fileBytes);
    } else {
      this.db = new SQL.Database();
    }

    this.createSchema();
    this.seedDefaults();
    this.persist();
  }

  private createSchema(): void {
    this.db.run(`
      PRAGMA foreign_keys = ON;

      CREATE TABLE IF NOT EXISTS labels (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT UNIQUE NOT NULL,
        color TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS projects (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT UNIQUE NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        color TEXT NOT NULL,
        archived INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS project_labels (
        project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        label_id INTEGER NOT NULL REFERENCES labels(id) ON DELETE CASCADE,
        PRIMARY KEY (project_id, label_id)
      );

      CREATE TABLE IF NOT EXISTS sessions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        activity_type TEXT NOT NULL,
        project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL,
        project_name_snapshot TEXT,
        started_at TEXT NOT NULL,
        ended_at TEXT NOT NULL,
        duration_min REAL NOT NULL,
        active_segments_json TEXT NOT NULL DEFAULT '[]',
        summary TEXT NOT NULL DEFAULT '',
        tasks_json TEXT NOT NULL DEFAULT '[]',
        recovered_from_crash INTEGER NOT NULL DEFAULT 0,
        legacy_hash TEXT UNIQUE,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS active_heartbeat (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        project_id INTEGER,
        project_name TEXT NOT NULL,
        started_at TEXT NOT NULL,
        last_heartbeat_at TEXT NOT NULL,
        elapsed_ms INTEGER NOT NULL,
        is_paused INTEGER NOT NULL DEFAULT 0,
        paused_at TEXT,
        active_segments_json TEXT NOT NULL DEFAULT '[]',
        summary_draft TEXT NOT NULL DEFAULT '',
        tasks_json TEXT NOT NULL DEFAULT '[]'
      );

      CREATE TABLE IF NOT EXISTS timer_presets (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        kind TEXT NOT NULL,
        mode TEXT NOT NULL,
        duration_sec INTEGER NOT NULL,
        color TEXT NOT NULL,
        sound TEXT NOT NULL,
        record_activity INTEGER NOT NULL DEFAULT 0,
        activity_type TEXT NOT NULL DEFAULT 'Movimento',
        auto_chain_to_id TEXT,
        auto_start_next INTEGER NOT NULL DEFAULT 0,
        pause_work_during INTEGER NOT NULL DEFAULT 0,
        snooze_minutes INTEGER NOT NULL DEFAULT 5,
        sort_order INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_sessions_started_at ON sessions(started_at);
      CREATE INDEX IF NOT EXISTS idx_sessions_activity_type ON sessions(activity_type);
      CREATE INDEX IF NOT EXISTS idx_sessions_project_id ON sessions(project_id);
    `);

    this.ensureColumn('sessions', 'active_segments_json', "TEXT NOT NULL DEFAULT '[]'");
    this.ensureColumn('active_heartbeat', 'active_segments_json', "TEXT NOT NULL DEFAULT '[]'");
  }

  private ensureColumn(table: string, column: string, definition: string): void {
    const cols = this.queryAll<{ name: string }>(`PRAGMA table_info(${table})`);
    if (!cols.some((c) => c.name === column)) {
      this.db.run(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
      this.dirty = true;
    }
  }

  private parseSegmentsJson(raw: string | null | undefined): SessionSegment[] {
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(
        (seg): seg is SessionSegment =>
          Boolean(seg) && typeof seg.startedAt === 'string' && typeof seg.endedAt === 'string'
      );
    } catch {
      return [];
    }
  }

  private sanitizeSegments(segments?: SessionSegment[]): SessionSegment[] {
    if (!segments || segments.length === 0) return [];
    return segments.filter((seg) => {
      if (!seg?.startedAt || !seg?.endedAt) return false;
      const s = parseLocalIsoString(seg.startedAt).getTime();
      const e = parseLocalIsoString(seg.endedAt).getTime();
      return !Number.isNaN(s) && !Number.isNaN(e) && e > s;
    });
  }

  private computeSegmentsDurationMin(segments: SessionSegment[]): number {
    let totalMs = 0;
    for (const seg of segments) {
      const s = parseLocalIsoString(seg.startedAt).getTime();
      const e = parseLocalIsoString(seg.endedAt).getTime();
      if (!Number.isNaN(s) && !Number.isNaN(e) && e > s) {
        totalMs += e - s;
      }
    }
    return totalMs / 60000;
  }

  private seedDefaults(): void {
    const presetCount = this.queryScalar<number>('SELECT COUNT(*) AS cnt FROM timer_presets') ?? 0;
    if (presetCount === 0) {
      for (const preset of DEFAULT_TIMER_PRESETS) {
        this.upsertTimerPresetInternal(preset);
      }
      this.dirty = true;
    }

    const existingSettings = this.getSettings();
    const stmt = this.db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
    for (const [k, v] of Object.entries(existingSettings)) {
      stmt.run([k, JSON.stringify(v)]);
    }
    stmt.free();
  }

  persist(): void {
    const data = this.db.export();
    const tmpPath = `${this.dbPath}.tmp`;
    fs.writeFileSync(tmpPath, Buffer.from(data));
    fs.renameSync(tmpPath, this.dbPath);
    this.dirty = false;
  }

  persistIfDirty(): void {
    if (this.dirty) {
      this.persist();
    }
  }

  close(): void {
    this.persist();
    this.db.close();
  }

  private queryAll<T = Record<string, unknown>>(sql: string, params: (string | number | null)[] = []): T[] {
    const stmt = this.db.prepare(sql);
    stmt.bind(params);
    const rows: T[] = [];
    while (stmt.step()) {
      rows.push(stmt.getAsObject() as T);
    }
    stmt.free();
    return rows;
  }

  private queryOne<T = Record<string, unknown>>(sql: string, params: (string | number | null)[] = []): T | null {
    const rows = this.queryAll<T>(sql, params);
    return rows.length > 0 ? rows[0] : null;
  }

  private queryScalar<T>(sql: string, params: (string | number | null)[] = []): T | null {
    const row = this.queryOne<Record<string, T>>(sql, params);
    if (!row) return null;
    const keys = Object.keys(row);
    return keys.length > 0 ? row[keys[0]] : null;
  }

  private run(sql: string, params: (string | number | null)[] = []): void {
    this.db.run(sql, params);
    this.dirty = true;
  }

  // =========================================================
  // Labels
  // =========================================================
  listLabels(): Label[] {
    const rows = this.queryAll<{
      id: number;
      name: string;
      color: string;
      created_at: string;
    }>('SELECT id, name, color, created_at FROM labels ORDER BY name COLLATE NOCASE ASC');
    return rows.map((r) => ({
      id: Number(r.id),
      name: r.name,
      color: r.color,
      createdAt: r.created_at,
    }));
  }

  createLabel(name: string, color?: string): Label {
    const trimmed = name.trim();
    if (!trimmed) throw new Error('Nome da etiqueta é obrigatório.');

    const existing = this.queryOne<{ id: number; name: string; color: string; created_at: string }>(
      'SELECT id, name, color, created_at FROM labels WHERE LOWER(name) = LOWER(?)',
      [trimmed]
    );
    if (existing) {
      return {
        id: Number(existing.id),
        name: existing.name,
        color: existing.color,
        createdAt: existing.created_at,
      };
    }

    const now = toLocalIsoString();
    const chosenColor = color || DEFAULT_PALETTE[Math.floor(Math.random() * DEFAULT_PALETTE.length)];
    this.run('INSERT INTO labels (name, color, created_at) VALUES (?, ?, ?)', [trimmed, chosenColor, now]);
    const id = this.queryScalar<number>('SELECT last_insert_rowid()')!;
    this.persist();
    return { id: Number(id), name: trimmed, color: chosenColor, createdAt: now };
  }

  updateLabel(id: number, name: string, color: string): Label {
    const trimmed = name.trim();
    if (!trimmed) throw new Error('Nome da etiqueta é obrigatório.');
    this.run('UPDATE labels SET name = ?, color = ? WHERE id = ?', [trimmed, color, id]);
    this.persist();
    const row = this.queryOne<{ id: number; name: string; color: string; created_at: string }>(
      'SELECT id, name, color, created_at FROM labels WHERE id = ?',
      [id]
    );
    if (!row) throw new Error('Etiqueta não encontrada.');
    return { id: Number(row.id), name: row.name, color: row.color, createdAt: row.created_at };
  }

  deleteLabel(id: number): void {
    this.run('DELETE FROM labels WHERE id = ?', [id]);
    this.persist();
  }

  // =========================================================
  // Projects
  // =========================================================
  listProjects(includeArchived = true): Project[] {
    const whereClause = includeArchived ? '' : 'WHERE p.archived = 0';
    const projectRows = this.queryAll<{
      id: number;
      name: string;
      description: string;
      color: string;
      archived: number;
      created_at: string;
      updated_at: string;
      total_min: number | null;
      session_count: number | null;
    }>(`
      SELECT p.id, p.name, p.description, p.color, p.archived, p.created_at, p.updated_at,
             COALESCE(SUM(s.duration_min), 0) AS total_min,
             COUNT(s.id) AS session_count
      FROM projects p
      LEFT JOIN sessions s ON s.project_id = p.id
      ${whereClause}
      GROUP BY p.id
      ORDER BY p.archived ASC, p.name COLLATE NOCASE ASC
    `);

    const labelMappings = this.queryAll<{
      project_id: number;
      id: number;
      name: string;
      color: string;
      created_at: string;
    }>(`
      SELECT pl.project_id, l.id, l.name, l.color, l.created_at
      FROM project_labels pl
      JOIN labels l ON l.id = pl.label_id
      ORDER BY l.name COLLATE NOCASE ASC
    `);

    const labelsByProj = new Map<number, Label[]>();
    for (const m of labelMappings) {
      const pid = Number(m.project_id);
      if (!labelsByProj.has(pid)) labelsByProj.set(pid, []);
      labelsByProj.get(pid)!.push({
        id: Number(m.id),
        name: m.name,
        color: m.color,
        createdAt: m.created_at,
      });
    }

    return projectRows.map((p) => ({
      id: Number(p.id),
      name: p.name,
      description: p.description,
      color: p.color,
      archived: Boolean(p.archived),
      labels: labelsByProj.get(Number(p.id)) ?? [],
      createdAt: p.created_at,
      updatedAt: p.updated_at,
      totalMinutes: Number(p.total_min ?? 0),
      sessionCount: Number(p.session_count ?? 0),
    }));
  }

  getProjectById(id: number): Project | null {
    return this.listProjects(true).find((p) => p.id === id) ?? null;
  }

  getProjectByName(name: string): Project | null {
    const trimmed = name.trim();
    return this.listProjects(true).find((p) => p.name.toLowerCase() === trimmed.toLowerCase()) ?? null;
  }

  private resolveLabelIds(labelIds?: number[], labelNames?: string[]): number[] {
    const ids = new Set<number>(labelIds ?? []);
    if (labelNames) {
      for (const rawName of labelNames) {
        const clean = rawName.trim();
        if (!clean) continue;
        const lbl = this.createLabel(clean);
        ids.add(lbl.id);
      }
    }
    return Array.from(ids);
  }

  createProject(input: CreateProjectInput, skipPersist = false): Project {
    const trimmed = input.name.trim();
    if (!trimmed) throw new Error('Nome do projeto é obrigatório.');
    const existing = this.getProjectByName(trimmed);
    if (existing) throw new Error(`Já existe um projeto chamado "${trimmed}".`);

    const now = toLocalIsoString();
    const color = input.color || DEFAULT_PALETTE[Math.floor(Math.random() * DEFAULT_PALETTE.length)];
    this.run(
      'INSERT INTO projects (name, description, color, archived, created_at, updated_at) VALUES (?, ?, ?, 0, ?, ?)',
      [trimmed, input.description ?? '', color, now, now]
    );
    const id = Number(this.queryScalar<number>('SELECT last_insert_rowid()')!);

    const resolvedLabels = this.resolveLabelIds(input.labelIds, input.labelNames);
    for (const labelId of resolvedLabels) {
      this.run('INSERT OR IGNORE INTO project_labels (project_id, label_id) VALUES (?, ?)', [id, labelId]);
    }

    if (!skipPersist) this.persist();
    return this.getProjectById(id)!;
  }

  updateProject(input: UpdateProjectInput): Project {
    const existing = this.getProjectById(input.id);
    if (!existing) throw new Error('Projeto não encontrado.');
    const trimmed = input.name.trim();
    if (!trimmed) throw new Error('Nome do projeto é obrigatório.');

    const conflict = this.queryOne<{ id: number }>(
      'SELECT id FROM projects WHERE LOWER(name) = LOWER(?) AND id != ?',
      [trimmed, input.id]
    );
    if (conflict) throw new Error(`Já existe outro projeto chamado "${trimmed}".`);

    const now = toLocalIsoString();
    const archivedVal = input.archived !== undefined ? (input.archived ? 1 : 0) : existing.archived ? 1 : 0;

    this.run(
      'UPDATE projects SET name = ?, description = ?, color = ?, archived = ?, updated_at = ? WHERE id = ?',
      [trimmed, input.description ?? '', input.color, archivedVal, now, input.id]
    );

    if (input.labelIds !== undefined || input.labelNames !== undefined) {
      this.run('DELETE FROM project_labels WHERE project_id = ?', [input.id]);
      const resolvedLabels = this.resolveLabelIds(input.labelIds, input.labelNames);
      for (const labelId of resolvedLabels) {
        this.run('INSERT OR IGNORE INTO project_labels (project_id, label_id) VALUES (?, ?)', [input.id, labelId]);
      }
    }

    // Keep project_name_snapshot synced for linked sessions
    this.run('UPDATE sessions SET project_name_snapshot = ? WHERE project_id = ?', [trimmed, input.id]);

    this.persist();
    return this.getProjectById(input.id)!;
  }

  toggleProjectArchive(id: number): Project {
    const proj = this.getProjectById(id);
    if (!proj) throw new Error('Projeto não encontrado.');
    this.run('UPDATE projects SET archived = ?, updated_at = ? WHERE id = ?', [
      proj.archived ? 0 : 1,
      toLocalIsoString(),
      id,
    ]);
    this.persist();
    return this.getProjectById(id)!;
  }

  deleteProject(id: number): void {
    this.run('DELETE FROM projects WHERE id = ?', [id]);
    this.persist();
  }

  // =========================================================
  // Sessions
  // =========================================================
  private computeDateRange(filter?: HistoryFilter): { startIso?: string; endIso?: string } {
    if (!filter) return {};

    if (filter.viewMode === 'custom') {
      return {
        startIso: filter.startDate ? `${filter.startDate}T00:00:00.000` : undefined,
        endIso: filter.endDate ? `${filter.endDate}T23:59:59.999` : undefined,
      };
    }

    const now = new Date();
    const year = filter.year ?? now.getFullYear();

    if (filter.viewMode === 'year') {
      return {
        startIso: `${year}-01-01T00:00:00.000`,
        endIso: `${year}-12-31T23:59:59.999`,
      };
    }

    const month = filter.month ?? now.getMonth() + 1;
    const daysInMonth = new Date(year, month, 0).getDate();

    if (filter.viewMode === 'month') {
      return {
        startIso: `${year}-${pad2(month)}-01T00:00:00.000`,
        endIso: `${year}-${pad2(month)}-${pad2(daysInMonth)}T23:59:59.999`,
      };
    }

    if (filter.viewMode === 'week') {
      const week = filter.week ?? Math.floor((now.getDate() - 1) / 7) + 1;
      const startDay = (week - 1) * 7 + 1;
      const endDay = Math.min(week * 7, daysInMonth);
      return {
        startIso: `${year}-${pad2(month)}-${pad2(startDay)}T00:00:00.000`,
        endIso: `${year}-${pad2(month)}-${pad2(endDay)}T23:59:59.999`,
      };
    }

    if (filter.viewMode === 'day') {
      const day = Math.min(filter.day ?? now.getDate(), daysInMonth);
      return {
        startIso: `${year}-${pad2(month)}-${pad2(day)}T00:00:00.000`,
        endIso: `${year}-${pad2(month)}-${pad2(day)}T23:59:59.999`,
      };
    }

    return {};
  }

  listSessions(filter?: HistoryFilter): WorkSession[] {
    const conditions: string[] = [];
    const params: (string | number | null)[] = [];

    const { startIso, endIso } = this.computeDateRange(filter);
    if (startIso) {
      conditions.push('s.started_at >= ?');
      params.push(startIso);
    }
    if (endIso) {
      conditions.push('s.started_at <= ?');
      params.push(endIso);
    }

    if (filter?.activityTypes && filter.activityTypes.length > 0) {
      const placeholders = filter.activityTypes.map(() => '?').join(', ');
      conditions.push(`s.activity_type IN (${placeholders})`);
      params.push(...filter.activityTypes);
    }

    if (filter?.projectIds && filter.projectIds.length > 0) {
      const placeholders = filter.projectIds.map(() => '?').join(', ');
      conditions.push(`s.project_id IN (${placeholders})`);
      params.push(...filter.projectIds);
    }

    if (filter?.labelIds && filter.labelIds.length > 0) {
      const placeholders = filter.labelIds.map(() => '?').join(', ');
      conditions.push(
        `EXISTS (SELECT 1 FROM project_labels pl WHERE pl.project_id = s.project_id AND pl.label_id IN (${placeholders}))`
      );
      params.push(...filter.labelIds);
    }

    if (filter?.search && filter.search.trim()) {
      const q = `%${filter.search.trim().toLowerCase()}%`;
      conditions.push(
        `(LOWER(s.summary) LIKE ? OR LOWER(COALESCE(p.name, s.project_name_snapshot, '')) LIKE ? OR LOWER(s.tasks_json) LIKE ?)`
      );
      params.push(q, q, q);
    }

    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const rows = this.queryAll<{
      id: number;
      activity_type: string;
      project_id: number | null;
      project_name: string | null;
      project_color: string | null;
      project_name_snapshot: string | null;
      started_at: string;
      ended_at: string;
      duration_min: number;
      active_segments_json: string;
      summary: string;
      tasks_json: string;
      recovered_from_crash: number;
      created_at: string;
      updated_at: string;
    }>(
      `
      SELECT s.id, s.activity_type, s.project_id,
             p.name AS project_name, p.color AS project_color,
             s.project_name_snapshot,
             s.started_at, s.ended_at, s.duration_min,
             s.active_segments_json,
             s.summary, s.tasks_json, s.recovered_from_crash,
             s.created_at, s.updated_at
      FROM sessions s
      LEFT JOIN projects p ON p.id = s.project_id
      ${whereSql}
      ORDER BY s.started_at DESC
    `,
      params
    );

    // Map project labels in bulk
    const projLabelRows = this.queryAll<{ project_id: number; label_name: string }>(`
      SELECT pl.project_id, l.name AS label_name
      FROM project_labels pl
      JOIN labels l ON l.id = pl.label_id
      ORDER BY l.name COLLATE NOCASE ASC
    `);
    const labelsMap = new Map<number, string[]>();
    for (const r of projLabelRows) {
      const pid = Number(r.project_id);
      if (!labelsMap.has(pid)) labelsMap.set(pid, []);
      labelsMap.get(pid)!.push(r.label_name);
    }

    return rows.map((r) => {
      let tasks: SessionTask[] = [];
      try {
        tasks = JSON.parse(r.tasks_json || '[]');
      } catch {
        tasks = [];
      }
      const pid = r.project_id !== null && r.project_id !== undefined ? Number(r.project_id) : null;
      return {
        id: Number(r.id),
        activityType: r.activity_type,
        projectId: pid,
        projectName: r.project_name ?? r.project_name_snapshot ?? null,
        projectColor: r.project_color ?? null,
        projectLabels: pid !== null ? labelsMap.get(pid) ?? [] : [],
        startedAt: r.started_at,
        endedAt: r.ended_at,
        durationMin: Number(r.duration_min),
        activeSegments: this.parseSegmentsJson(r.active_segments_json),
        summary: r.summary ?? '',
        tasks,
        recoveredFromCrash: Boolean(r.recovered_from_crash),
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      };
    });
  }

  getSessionById(id: number): WorkSession | null {
    const rows = this.listSessions();
    return rows.find((s) => s.id === id) ?? null;
  }

  createSession(input: CreateSessionInput, skipPersist = false): WorkSession | null {
    if (input.legacyHash) {
      const exists = this.queryScalar<number>('SELECT id FROM sessions WHERE legacy_hash = ?', [input.legacyHash]);
      if (exists !== null) {
        return null; // Idempotent duplicate skip
      }
    }

    const activeSegments = this.sanitizeSegments(input.activeSegments);
    const startDt = parseLocalIsoString(input.startedAt);
    const endDt = parseLocalIsoString(input.endedAt);
    const computedDuration =
      input.durationMin !== undefined
        ? Math.max(0, input.durationMin)
        : activeSegments.length > 0
        ? this.computeSegmentsDurationMin(activeSegments)
        : Math.max(0, (endDt.getTime() - startDt.getTime()) / 60000);

    let snapshotName = input.projectNameSnapshot ?? null;
    if (input.projectId !== null && input.projectId !== undefined && !snapshotName) {
      const proj = this.queryOne<{ name: string }>('SELECT name FROM projects WHERE id = ?', [input.projectId]);
      snapshotName = proj?.name ?? null;
    }

    const now = toLocalIsoString();
    this.run(
      `INSERT INTO sessions (
        activity_type, project_id, project_name_snapshot,
        started_at, ended_at, duration_min, active_segments_json,
        summary, tasks_json, recovered_from_crash, legacy_hash,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        input.activityType,
        input.projectId,
        snapshotName,
        input.startedAt,
        input.endedAt,
        computedDuration,
        JSON.stringify(activeSegments),
        input.summary ?? '',
        JSON.stringify(input.tasks ?? []),
        input.recoveredFromCrash ? 1 : 0,
        input.legacyHash ?? null,
        now,
        now,
      ]
    );
    const id = Number(this.queryScalar<number>('SELECT last_insert_rowid()')!);
    if (!skipPersist) this.persist();
    return this.getSessionById(id);
  }

  updateSession(input: UpdateSessionInput): WorkSession {
    const existing = this.getSessionById(input.id);
    if (!existing) throw new Error('Sessão não encontrada.');

    const activityType = input.activityType ?? existing.activityType;
    const projectId = input.projectId !== undefined ? input.projectId : existing.projectId;
    const startedAt = input.startedAt ?? existing.startedAt;
    const endedAt = input.endedAt ?? existing.endedAt;
    const summary = input.summary !== undefined ? input.summary : existing.summary;
    const tasks = input.tasks !== undefined ? input.tasks : existing.tasks;
    const activeSegments =
      input.activeSegments !== undefined
        ? this.sanitizeSegments(input.activeSegments)
        : existing.activeSegments ?? [];

    let durationMin = input.durationMin;
    if (durationMin !== undefined) {
      durationMin = Math.max(0, durationMin);
    } else if (input.activeSegments !== undefined && activeSegments.length > 0) {
      durationMin = this.computeSegmentsDurationMin(activeSegments);
    } else {
      const timestampsChanged =
        (input.startedAt !== undefined && input.startedAt !== existing.startedAt) ||
        (input.endedAt !== undefined && input.endedAt !== existing.endedAt);
      if (timestampsChanged) {
        const s = parseLocalIsoString(startedAt).getTime();
        const e = parseLocalIsoString(endedAt).getTime();
        durationMin = !Number.isNaN(s) && !Number.isNaN(e) && e >= s ? (e - s) / 60000 : existing.durationMin;
      } else {
        durationMin = existing.durationMin;
      }
    }

    let snapshotName = existing.projectName;
    if (projectId !== null && projectId !== undefined) {
      const proj = this.queryOne<{ name: string }>('SELECT name FROM projects WHERE id = ?', [projectId]);
      snapshotName = proj?.name ?? snapshotName;
    } else {
      snapshotName = null;
    }

    const now = toLocalIsoString();
    this.run(
      `UPDATE sessions SET
        activity_type = ?, project_id = ?, project_name_snapshot = ?,
        started_at = ?, ended_at = ?, duration_min = ?, active_segments_json = ?,
        summary = ?, tasks_json = ?, updated_at = ?
      WHERE id = ?`,
      [
        activityType,
        projectId,
        snapshotName,
        startedAt,
        endedAt,
        durationMin,
        JSON.stringify(activeSegments),
        summary,
        JSON.stringify(tasks),
        now,
        input.id,
      ]
    );
    this.persist();
    return this.getSessionById(input.id)!;
  }

  deleteSession(id: number): void {
    this.run('DELETE FROM sessions WHERE id = ?', [id]);
    this.persist();
  }

  // =========================================================
  // Analytics
  // =========================================================
  getAnalytics(filter: HistoryFilter): AnalyticsSummary {
    const sessions = this.listSessions(filter);
    let totalMinutes = 0;
    let workMinutes = 0;
    let breakMinutes = 0;
    const activeDates = new Set<string>();

    const projectAgg = new Map<
      string,
      { projectId: number | null; projectName: string; color: string; minutes: number; sessions: number }
    >();
    const activityAgg = new Map<string, { activityType: string; minutes: number; sessions: number }>();

    // Prepare bucket skeleton
    const bucketsMap = new Map<string, AnalyticsBucket>();
    const ensureBucket = (key: string, label: string): AnalyticsBucket => {
      let b = bucketsMap.get(key);
      if (!b) {
        b = { key, label, byActivity: {}, byProject: {}, totalMinutes: 0 };
        bucketsMap.set(key, b);
      }
      return b;
    };

    const now = new Date();
    const year = filter.year ?? now.getFullYear();
    const month = filter.month ?? now.getMonth() + 1;

    if (filter.viewMode === 'day') {
      for (let h = 0; h < 24; h++) {
        const k = pad2(h);
        ensureBucket(k, `${k}h`);
      }
    } else if (filter.viewMode === 'month') {
      const daysInMonth = new Date(year, month, 0).getDate();
      for (let d = 1; d <= daysInMonth; d++) {
        const k = pad2(d);
        ensureBucket(k, String(d));
      }
    } else if (filter.viewMode === 'year') {
      const monthNames = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
      for (let m = 1; m <= 12; m++) {
        ensureBucket(pad2(m), monthNames[m - 1]);
      }
    } else if (filter.viewMode === 'week') {
      const week = filter.week ?? Math.floor((now.getDate() - 1) / 7) + 1;
      const daysInMonth = new Date(year, month, 0).getDate();
      const startDay = (week - 1) * 7 + 1;
      const endDay = Math.min(week * 7, daysInMonth);
      const dayNames = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
      for (let d = startDay; d <= endDay; d++) {
        const dt = new Date(year, month - 1, d);
        const k = `${year}-${pad2(month)}-${pad2(d)}`;
        ensureBucket(k, `${pad2(d)}-${dayNames[dt.getDay()]}`);
      }
    }

    for (const s of sessions) {
      totalMinutes += s.durationMin;
      if (s.activityType === 'Trabalho') {
        workMinutes += s.durationMin;
      } else {
        breakMinutes += s.durationMin;
      }

      const startDt = parseLocalIsoString(s.startedAt);
      const endDt = parseLocalIsoString(s.endedAt);
      if (!Number.isNaN(startDt.getTime())) {
        activeDates.add(`${startDt.getFullYear()}-${pad2(startDt.getMonth() + 1)}-${pad2(startDt.getDate())}`);
      }

      const projName = s.projectName ?? (s.activityType === 'Trabalho' ? 'Sem Projeto' : s.activityType);
      const projKey = `${s.projectId ?? 'none'}::${projName}`;
      const pEntry = projectAgg.get(projKey) ?? {
        projectId: s.projectId,
        projectName: projName,
        color: s.projectColor ?? (s.activityType === 'Movimento' ? '#22c55e' : s.activityType === 'Alongamento' ? '#f59e0b' : '#64748b'),
        minutes: 0,
        sessions: 0,
      };
      pEntry.minutes += s.durationMin;
      pEntry.sessions += 1;
      projectAgg.set(projKey, pEntry);

      const aEntry = activityAgg.get(s.activityType) ?? {
        activityType: s.activityType,
        minutes: 0,
        sessions: 0,
      };
      aEntry.minutes += s.durationMin;
      aEntry.sessions += 1;
      activityAgg.set(s.activityType, aEntry);

      // Distribute across hour buckets in day mode, or assign to start bucket in other modes
      const validSegs = (s.activeSegments ?? [])
        .map((seg) => ({
          start: parseLocalIsoString(seg.startedAt),
          end: parseLocalIsoString(seg.endedAt),
        }))
        .filter((seg) => !Number.isNaN(seg.start.getTime()) && !Number.isNaN(seg.end.getTime()) && seg.end > seg.start);

      if (filter.viewMode === 'day' && validSegs.length > 0) {
        const totalSegMin = validSegs.reduce(
          (acc, seg) => acc + (seg.end.getTime() - seg.start.getTime()) / 60000,
          0
        );
        const scale = totalSegMin > 0 ? s.durationMin / totalSegMin : 1;
        const targetDateStr = `${year}-${pad2(month)}-${pad2(filter.day ?? startDt.getDate())}`;

        for (const seg of validSegs) {
          let cursor = new Date(seg.start.getTime());
          while (cursor < seg.end) {
            const nextHour = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate(), cursor.getHours() + 1, 0, 0, 0);
            const sliceEnd = seg.end < nextHour ? seg.end : nextHour;
            const sliceMin = ((sliceEnd.getTime() - cursor.getTime()) / 60000) * scale;
            const cursorDateStr = `${cursor.getFullYear()}-${pad2(cursor.getMonth() + 1)}-${pad2(cursor.getDate())}`;
            if (sliceMin > 0 && cursorDateStr === targetDateStr) {
              const hk = pad2(cursor.getHours());
              const b = ensureBucket(hk, `${hk}h`);
              b.byActivity[s.activityType] = (b.byActivity[s.activityType] ?? 0) + sliceMin;
              b.byProject[projName] = (b.byProject[projName] ?? 0) + sliceMin;
              b.totalMinutes += sliceMin;
            }
            cursor = nextHour;
          }
        }
      } else if (filter.viewMode === 'day' && !Number.isNaN(startDt.getTime()) && !Number.isNaN(endDt.getTime()) && endDt > startDt) {
        const wallSpanMin = (endDt.getTime() - startDt.getTime()) / 60000;
        const scale = wallSpanMin > 0 ? s.durationMin / wallSpanMin : 1;
        let cursor = new Date(startDt.getTime());
        const targetDateStr = `${year}-${pad2(month)}-${pad2(filter.day ?? startDt.getDate())}`;
        while (cursor < endDt) {
          const nextHour = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate(), cursor.getHours() + 1, 0, 0, 0);
          const sliceEnd = endDt < nextHour ? endDt : nextHour;
          const rawSliceMin = (sliceEnd.getTime() - cursor.getTime()) / 60000;
          const sliceMin = rawSliceMin * scale;
          const cursorDateStr = `${cursor.getFullYear()}-${pad2(cursor.getMonth() + 1)}-${pad2(cursor.getDate())}`;
          if (sliceMin > 0 && cursorDateStr === targetDateStr) {
            const hk = pad2(cursor.getHours());
            const b = ensureBucket(hk, `${hk}h`);
            b.byActivity[s.activityType] = (b.byActivity[s.activityType] ?? 0) + sliceMin;
            b.byProject[projName] = (b.byProject[projName] ?? 0) + sliceMin;
            b.totalMinutes += sliceMin;
          }
          cursor = nextHour;
        }
      } else if (!Number.isNaN(startDt.getTime())) {
        let bKey: string;
        let bLabel: string;
        if (filter.viewMode === 'day') {
          bKey = pad2(startDt.getHours());
          bLabel = `${bKey}h`;
        } else if (filter.viewMode === 'month') {
          bKey = pad2(startDt.getDate());
          bLabel = String(startDt.getDate());
        } else if (filter.viewMode === 'year') {
          const monthNames = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
          bKey = pad2(startDt.getMonth() + 1);
          bLabel = monthNames[startDt.getMonth()];
        } else if (filter.viewMode === 'week') {
          const dayNames = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
          bKey = `${startDt.getFullYear()}-${pad2(startDt.getMonth() + 1)}-${pad2(startDt.getDate())}`;
          bLabel = `${pad2(startDt.getDate())}-${dayNames[startDt.getDay()]}`;
        } else {
          // custom or fallback
          bKey = `${startDt.getFullYear()}-${pad2(startDt.getMonth() + 1)}-${pad2(startDt.getDate())}`;
          bLabel = `${pad2(startDt.getDate())}/${pad2(startDt.getMonth() + 1)}`;
        }
        const b = ensureBucket(bKey, bLabel);
        b.byActivity[s.activityType] = (b.byActivity[s.activityType] ?? 0) + s.durationMin;
        b.byProject[projName] = (b.byProject[projName] ?? 0) + s.durationMin;
        b.totalMinutes += s.durationMin;
      }
    }

    const buckets = Array.from(bucketsMap.values()).sort((a, b) => a.key.localeCompare(b.key));
    const activeDays = activeDates.size;

    return {
      totalMinutes,
      workMinutes,
      breakMinutes,
      sessionCount: sessions.length,
      activeDays,
      avgMinutesPerActiveDay: activeDays > 0 ? totalMinutes / activeDays : 0,
      buckets,
      byProject: Array.from(projectAgg.values()).sort((a, b) => b.minutes - a.minutes),
      byActivity: Array.from(activityAgg.values()).sort((a, b) => b.minutes - a.minutes),
    };
  }

  // =========================================================
  // Active Session Heartbeat
  // =========================================================
  getHeartbeat(): ActiveSessionHeartbeat | null {
    const row = this.queryOne<{
      id: number;
      project_id: number | null;
      project_name: string;
      started_at: string;
      last_heartbeat_at: string;
      elapsed_ms: number;
      is_paused: number;
      paused_at: string | null;
      active_segments_json: string;
      summary_draft: string;
      tasks_json: string;
    }>('SELECT * FROM active_heartbeat WHERE id = 1');

    if (!row) return null;
    let tasks: SessionTask[] = [];
    try {
      tasks = JSON.parse(row.tasks_json || '[]');
    } catch {
      tasks = [];
    }
    return {
      id: 1,
      projectId: row.project_id !== null && row.project_id !== undefined ? Number(row.project_id) : null,
      projectName: row.project_name,
      startedAt: row.started_at,
      lastHeartbeatAt: row.last_heartbeat_at,
      elapsedMs: Number(row.elapsed_ms),
      isPaused: Boolean(row.is_paused),
      pausedAt: row.paused_at ?? null,
      activeSegments: this.parseSegmentsJson(row.active_segments_json),
      summaryDraft: row.summary_draft ?? '',
      tasks,
    };
  }

  saveHeartbeat(hb: Omit<ActiveSessionHeartbeat, 'id'>): ActiveSessionHeartbeat {
    const activeSegments = this.sanitizeSegments(hb.activeSegments);
    this.run(
      `INSERT INTO active_heartbeat (
        id, project_id, project_name, started_at, last_heartbeat_at,
        elapsed_ms, is_paused, paused_at, active_segments_json, summary_draft, tasks_json
      ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        project_id = excluded.project_id,
        project_name = excluded.project_name,
        started_at = excluded.started_at,
        last_heartbeat_at = excluded.last_heartbeat_at,
        elapsed_ms = excluded.elapsed_ms,
        is_paused = excluded.is_paused,
        paused_at = excluded.paused_at,
        active_segments_json = excluded.active_segments_json,
        summary_draft = excluded.summary_draft,
        tasks_json = excluded.tasks_json`,
      [
        hb.projectId,
        hb.projectName,
        hb.startedAt,
        hb.lastHeartbeatAt,
        Math.max(0, Math.round(hb.elapsedMs)),
        hb.isPaused ? 1 : 0,
        hb.pausedAt,
        JSON.stringify(activeSegments),
        hb.summaryDraft ?? '',
        JSON.stringify(hb.tasks ?? []),
      ]
    );
    this.persist();
    return this.getHeartbeat()!;
  }

  clearHeartbeat(): void {
    this.run('DELETE FROM active_heartbeat WHERE id = 1');
    this.persist();
  }

  // =========================================================
  // Timer Presets
  // =========================================================
  listTimerPresets(): TimerPreset[] {
    const rows = this.queryAll<{
      id: string;
      name: string;
      kind: TimerPreset['kind'];
      mode: TimerPreset['mode'];
      duration_sec: number;
      color: string;
      sound: TimerPreset['sound'];
      record_activity: number;
      activity_type: string;
      auto_chain_to_id: string | null;
      auto_start_next: number;
      pause_work_during: number;
      snooze_minutes: number;
      sort_order: number;
    }>('SELECT * FROM timer_presets ORDER BY sort_order ASC, name COLLATE NOCASE ASC');

    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      kind: r.kind,
      mode: r.mode,
      durationSec: Number(r.duration_sec),
      color: r.color,
      sound: r.sound,
      recordActivity: Boolean(r.record_activity),
      activityType: r.activity_type,
      autoChainToId: r.auto_chain_to_id ?? null,
      autoStartNext: Boolean(r.auto_start_next),
      pauseWorkDuring: Boolean(r.pause_work_during),
      snoozeMinutes: Number(r.snooze_minutes),
      sortOrder: Number(r.sort_order),
    }));
  }

  private upsertTimerPresetInternal(preset: TimerPreset): void {
    this.run(
      `INSERT INTO timer_presets (
        id, name, kind, mode, duration_sec, color, sound,
        record_activity, activity_type, auto_chain_to_id,
        auto_start_next, pause_work_during, snooze_minutes, sort_order
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        kind = excluded.kind,
        mode = excluded.mode,
        duration_sec = excluded.duration_sec,
        color = excluded.color,
        sound = excluded.sound,
        record_activity = excluded.record_activity,
        activity_type = excluded.activity_type,
        auto_chain_to_id = excluded.auto_chain_to_id,
        auto_start_next = excluded.auto_start_next,
        pause_work_during = excluded.pause_work_during,
        snooze_minutes = excluded.snooze_minutes,
        sort_order = excluded.sort_order`,
      [
        preset.id,
        preset.name.trim(),
        preset.kind,
        preset.mode,
        Math.max(5, Math.round(preset.durationSec)),
        preset.color,
        preset.sound,
        preset.recordActivity ? 1 : 0,
        preset.activityType || 'Movimento',
        preset.autoChainToId || null,
        preset.autoStartNext ? 1 : 0,
        preset.pauseWorkDuring ? 1 : 0,
        Math.max(1, Math.round(preset.snoozeMinutes)),
        preset.sortOrder,
      ]
    );
  }

  saveTimerPreset(preset: TimerPreset): TimerPreset[] {
    this.upsertTimerPresetInternal(preset);
    this.persist();
    return this.listTimerPresets();
  }

  deleteTimerPreset(id: string): TimerPreset[] {
    this.run('UPDATE timer_presets SET auto_chain_to_id = NULL WHERE auto_chain_to_id = ?', [id]);
    this.run('DELETE FROM timer_presets WHERE id = ?', [id]);
    this.persist();
    return this.listTimerPresets();
  }

  // =========================================================
  // Settings
  // =========================================================
  getSettings(): AppSettings {
    const rows = this.queryAll<{ key: string; value: string }>('SELECT key, value FROM settings');
    const result: AppSettings = { ...DEFAULT_SETTINGS };
    for (const r of rows) {
      if (r.key in result) {
        try {
          (result as unknown as Record<string, unknown>)[r.key] = JSON.parse(r.value);
        } catch {
          // ignore malformed setting
        }
      }
    }
    return result;
  }

  updateSettings(partial: Partial<AppSettings>): AppSettings {
    const merged = { ...this.getSettings(), ...partial };
    for (const [k, v] of Object.entries(merged)) {
      this.run(
        'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
        [k, JSON.stringify(v)]
      );
    }
    this.persist();
    return merged;
  }
}

