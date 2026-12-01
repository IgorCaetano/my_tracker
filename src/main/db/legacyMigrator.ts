import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { parse } from 'csv-parse/sync';
import type { LegacyMigrationResult } from '../../shared/types';
import { DEFAULT_PALETTE, normalizeLegacyTimestamp } from '../../shared/datetime';
import type { TrackerDatabase } from './database';

function collectCsvFiles(dirPath: string): string[] {
  if (!fs.existsSync(dirPath)) return [];
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  const results: string[] = [];
  for (const entry of entries) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectCsvFiles(full));
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.csv')) {
      results.push(full);
    }
  }
  return results;
}

function parseSemicolonCsv(filePath: string): Record<string, string>[] {
  const raw = fs.readFileSync(filePath, 'utf-8');
  return parse(raw, {
    delimiter: ';',
    columns: true,
    bom: true,
    skip_empty_lines: true,
    relax_quotes: true,
    relax_column_count: true,
  }) as Record<string, string>[];
}

function computeLegacyHash(parts: string[]): string {
  return crypto.createHash('sha256').update(parts.join('|'), 'utf-8').digest('hex');
}

export function migrateLegacyData(db: TrackerDatabase, legacyRootPath: string): LegacyMigrationResult {
  const result: LegacyMigrationResult = {
    labelsImported: 0,
    projectsImported: 0,
    workSessionsImported: 0,
    moveSessionsImported: 0,
    skippedDuplicates: 0,
    errors: [],
  };

  if (!fs.existsSync(legacyRootPath)) {
    result.errors.push(`Pasta não encontrada: ${legacyRootPath}`);
    return result;
  }

  // 1. Labels: assets/available_project_labels.csv
  const labelsFile = path.join(legacyRootPath, 'assets', 'available_project_labels.csv');
  if (fs.existsSync(labelsFile)) {
    try {
      const existingBefore = new Set(db.listLabels().map((l) => l.name.toLowerCase()));
      const rows = parseSemicolonCsv(labelsFile);
      for (const row of rows) {
        const name = (row.label_name ?? '').trim();
        const color = (row.label_color ?? '').trim() || DEFAULT_PALETTE[0];
        if (!name) continue;
        if (!existingBefore.has(name.toLowerCase())) {
          db.createLabel(name, color);
          existingBefore.add(name.toLowerCase());
          result.labelsImported += 1;
        }
      }
    } catch (err) {
      result.errors.push(`Erro ao ler etiquetas (${labelsFile}): ${(err as Error).message}`);
    }
  }

  // 2. Projects: assets/available_projects.csv
  const projectsFile = path.join(legacyRootPath, 'assets', 'available_projects.csv');
  if (fs.existsSync(projectsFile)) {
    try {
      const rows = parseSemicolonCsv(projectsFile);
      for (const row of rows) {
        const name = (row.name ?? '').trim();
        if (!name) continue;
        const description = (row.description ?? '').trim();
        const color = (row.color ?? '').trim() || DEFAULT_PALETTE[0];
        const rawLabels = (row.project_label ?? '')
          .split('|')
          .map((s) => s.trim())
          .filter(Boolean);

        const existing = db.getProjectByName(name);
        if (!existing) {
          db.createProject(
            {
              name,
              description,
              color,
              labelNames: rawLabels,
            },
            true
          );
          result.projectsImported += 1;
        }
      }
    } catch (err) {
      result.errors.push(`Erro ao ler projetos (${projectsFile}): ${(err as Error).message}`);
    }
  }

  // 3. History CSVs: data/**/*.csv
  const dataDir = path.join(legacyRootPath, 'data');
  const csvFiles = collectCsvFiles(dataDir);

  for (const csvFile of csvFiles) {
    const fileName = path.basename(csvFile).toLowerCase();
    if (!fileName.endsWith('_work.csv') && !fileName.endsWith('_move.csv')) {
      continue;
    }

    try {
      const rows = parseSemicolonCsv(csvFile);
      for (let idx = 0; idx < rows.length; idx++) {
        const row = rows[idx];
        const rawStart = (row.start ?? '').trim();
        const rawEnd = (row.end ?? '').trim();
        if (!rawStart || !rawEnd) continue;

        let startedAt: string;
        let endedAt: string;
        try {
          startedAt = normalizeLegacyTimestamp(rawStart);
          endedAt = normalizeLegacyTimestamp(rawEnd);
        } catch (err) {
          result.errors.push(`${path.basename(csvFile)} linha ${idx + 2}: ${(err as Error).message}`);
          continue;
        }

        const durationParsed = Number.parseFloat((row.duration_min ?? '').replace(',', '.'));
        const durationMin = Number.isFinite(durationParsed) ? durationParsed : undefined;

        if (fileName.endsWith('_work.csv')) {
          const activityType = (row.activity ?? 'Trabalho').trim() || 'Trabalho';
          const projectName = (row.project ?? '').trim() || 'Geral';
          const summary = row.summary ?? '';

          let proj = db.getProjectByName(projectName);
          if (!proj) {
            proj = db.createProject(
              {
                name: projectName,
                description: 'Importado automaticamente do histórico legado.',
                color: DEFAULT_PALETTE[Math.floor(Math.random() * DEFAULT_PALETTE.length)],
              },
              true
            );
            result.projectsImported += 1;
          }

          const legacyHash = computeLegacyHash([activityType, projectName, startedAt, endedAt]);
          const created = db.createSession(
            {
              activityType,
              projectId: proj.id,
              projectNameSnapshot: proj.name,
              startedAt,
              endedAt,
              durationMin,
              summary,
              tasks: [],
              recoveredFromCrash: summary.includes('RECUPERADO AUTOMATICAMENTE'),
              legacyHash,
            },
            true
          );

          if (created) {
            result.workSessionsImported += 1;
          } else {
            result.skippedDuplicates += 1;
          }
        } else {
          // history_move.csv
          const activityType = (row.activity ?? 'Movimento').trim() || 'Movimento';
          const legacyHash = computeLegacyHash([activityType, '', startedAt, endedAt]);
          const created = db.createSession(
            {
              activityType,
              projectId: null,
              projectNameSnapshot: null,
              startedAt,
              endedAt,
              durationMin,
              summary: '',
              tasks: [],
              recoveredFromCrash: false,
              legacyHash,
            },
            true
          );

          if (created) {
            result.moveSessionsImported += 1;
          } else {
            result.skippedDuplicates += 1;
          }
        }
      }
    } catch (err) {
      result.errors.push(`Erro ao processar ${csvFile}: ${(err as Error).message}`);
    }
  }

  db.persistIfDirty();
  return result;
}

