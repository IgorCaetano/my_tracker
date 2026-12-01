import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { afterEach, describe, expect, it } from 'vitest';
import { exportTxtReport, exportXlsxReport } from '../src/main/services/reports';
import type { WorkSession } from '../src/shared/types';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'my-tracker-rep-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('reports exporter', () => {
  const sampleSessions: WorkSession[] = [
    {
      id: 1,
      activityType: 'Trabalho',
      projectId: 10,
      projectName: 'Projeto Alpha',
      projectColor: '#8A05BE',
      projectLabels: ['TRABALHO'],
      startedAt: '2026-12-01T08:00:00.000',
      endedAt: '2026-12-01T09:30:00.000',
      durationMin: 90,
      summary: 'Implementação do módulo principal',
      tasks: [{ id: '1', text: 'Setup', done: true, createdAt: '2026-12-01T08:00:00.000' }],
      recoveredFromCrash: false,
      createdAt: '2026-12-01T09:30:00.000',
      updatedAt: '2026-12-01T09:30:00.000',
    },
  ];

  it('exports valid XLSX with summary and detail sheets and formatted TXT', async () => {
    const dir = makeTempDir();
    const xlsxPath = path.join(dir, 'report.xlsx');
    const txtPath = path.join(dir, 'report.txt');

    await exportXlsxReport(xlsxPath, sampleSessions, 'Dezembro/2026');
    expect(fs.existsSync(xlsxPath)).toBe(true);

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(xlsxPath);
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Resumo por Projeto', 'Detalhamento']);
    const wsSummary = wb.getWorksheet('Resumo por Projeto')!;
    expect(wsSummary.getCell('A4').value).toBe('Projeto Alpha');
    expect(wsSummary.getCell('A5').value).toBe('TOTAL GERAL');

    exportTxtReport(txtPath, sampleSessions, { periodLabel: 'Dezembro/2026', includeSummaries: true });
    const txtContent = fs.readFileSync(txtPath, 'utf-8');
    expect(txtContent).toContain('# Projeto: Projeto Alpha');
    expect(txtContent).toContain('Total Horas: 1h 30m');
    expect(txtContent).toContain('Implementação do módulo principal');
  });
});
