import fs from 'node:fs';
import ExcelJS from 'exceljs';
import type { WorkSession } from '../../shared/types';
import { formatDateTimeBR, formatDurationCompact, toLocalIsoString } from '../../shared/datetime';

interface ProjectSummaryRow {
  projectName: string;
  labels: string;
  sessionCount: number;
  totalMinutes: number;
}

function aggregateByProject(sessions: WorkSession[]): ProjectSummaryRow[] {
  const map = new Map<string, ProjectSummaryRow>();
  for (const s of sessions) {
    const projectName = s.projectName ?? (s.activityType === 'Trabalho' ? 'Sem Projeto' : s.activityType);
    const existing = map.get(projectName);
    const labelsStr = s.projectLabels.join(' | ');
    if (existing) {
      existing.sessionCount += 1;
      existing.totalMinutes += s.durationMin;
      if (!existing.labels && labelsStr) existing.labels = labelsStr;
    } else {
      map.set(projectName, {
        projectName,
        labels: labelsStr,
        sessionCount: 1,
        totalMinutes: s.durationMin,
      });
    }
  }
  return Array.from(map.values()).sort((a, b) => b.totalMinutes - a.totalMinutes);
}

function formatTasksText(session: WorkSession): string {
  if (!session.tasks || session.tasks.length === 0) return '';
  return session.tasks.map((t) => `${t.done ? '[x]' : '[ ]'} ${t.text}`).join('\n');
}

export async function exportXlsxReport(
  filePath: string,
  sessions: WorkSession[],
  filterDescription: string
): Promise<void> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Gestão Home Office';
  workbook.created = new Date();

  const summaryRows = aggregateByProject(sessions);
  const grandTotalMin = summaryRows.reduce((acc, r) => acc + r.totalMinutes, 0);

  // =========================================================
  // Aba 1: Resumo por Projeto
  // =========================================================
  const wsSummary = workbook.addWorksheet('Resumo por Projeto');
  wsSummary.views = [{ state: 'frozen', ySplit: 3 }];

  wsSummary.mergeCells('A1:G1');
  const titleCell = wsSummary.getCell('A1');
  titleCell.value = 'Relatório de Horas Trabalhadas — Resumo por Projeto';
  titleCell.font = { bold: true, size: 14, color: { argb: 'FF8A05BE' } };

  wsSummary.mergeCells('A2:G2');
  const subCell = wsSummary.getCell('A2');
  subCell.value = `Período / Filtros: ${filterDescription}  •  Gerado em: ${formatDateTimeBR(toLocalIsoString())}`;
  subCell.font = { italic: true, size: 10, color: { argb: 'FF555555' } };

  const summaryHeaders = [
    'Projeto',
    'Etiquetas',
    'Sessões',
    'Duração (min)',
    'Total (Xh Ym)',
    'Horas (Decimal)',
    '% do Total',
  ];
  const headerRow1 = wsSummary.addRow(summaryHeaders);
  headerRow1.height = 24;
  headerRow1.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF8A05BE' } };
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFCCCCCC' } },
      bottom: { style: 'thin', color: { argb: 'FFCCCCCC' } },
    };
  });

  for (const r of summaryRows) {
    const pct = grandTotalMin > 0 ? r.totalMinutes / grandTotalMin : 0;
    const row = wsSummary.addRow([
      r.projectName,
      r.labels || '-',
      r.sessionCount,
      Number(r.totalMinutes.toFixed(2)),
      formatDurationCompact(r.totalMinutes),
      Number((r.totalMinutes / 60).toFixed(2)),
      pct,
    ]);
    row.getCell(4).numFmt = '#,##0.00';
    row.getCell(6).numFmt = '#,##0.00';
    row.getCell(7).numFmt = '0.0%';
    row.eachCell((cell) => {
      cell.border = {
        bottom: { style: 'thin', color: { argb: 'FFEEEEEE' } },
      };
    });
  }

  const totalRow = wsSummary.addRow([
    'TOTAL GERAL',
    '',
    sessions.length,
    Number(grandTotalMin.toFixed(2)),
    formatDurationCompact(grandTotalMin),
    Number((grandTotalMin / 60).toFixed(2)),
    grandTotalMin > 0 ? 1 : 0,
  ]);
  totalRow.font = { bold: true };
  totalRow.getCell(4).numFmt = '#,##0.00';
  totalRow.getCell(6).numFmt = '#,##0.00';
  totalRow.getCell(7).numFmt = '0.0%';
  totalRow.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF3E8FF' } };
    cell.border = {
      top: { style: 'medium', color: { argb: 'FF8A05BE' } },
      bottom: { style: 'medium', color: { argb: 'FF8A05BE' } },
    };
  });

  wsSummary.columns = [
    { width: 38 },
    { width: 28 },
    { width: 12 },
    { width: 16 },
    { width: 16 },
    { width: 16 },
    { width: 14 },
  ];

  // =========================================================
  // Aba 2: Detalhamento
  // =========================================================
  const wsDetail = workbook.addWorksheet('Detalhamento');
  wsDetail.views = [{ state: 'frozen', ySplit: 1 }];

  const detailHeaders = [
    'Projeto',
    'Etiquetas',
    'Atividade',
    'Início',
    'Fim',
    'Duração (min)',
    'Duração Formatada',
    'Tarefas',
    'Descrição / Anotações',
  ];
  const headerRow2 = wsDetail.addRow(detailHeaders);
  headerRow2.height = 24;
  headerRow2.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF8A05BE' } };
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
  });

  const sortedSessions = [...sessions].sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  for (const s of sortedSessions) {
    const row = wsDetail.addRow([
      s.projectName ?? (s.activityType === 'Trabalho' ? 'Sem Projeto' : s.activityType),
      s.projectLabels.join(' | ') || '-',
      s.activityType,
      formatDateTimeBR(s.startedAt),
      formatDateTimeBR(s.endedAt),
      Number(s.durationMin.toFixed(2)),
      formatDurationCompact(s.durationMin),
      formatTasksText(s),
      s.summary || '',
    ]);
    row.getCell(6).numFmt = '#,##0.00';
    row.getCell(8).alignment = { wrapText: true, vertical: 'top' };
    row.getCell(9).alignment = { wrapText: true, vertical: 'top' };
  }

  wsDetail.columns = [
    { width: 32 },
    { width: 22 },
    { width: 14 },
    { width: 20 },
    { width: 20 },
    { width: 15 },
    { width: 18 },
    { width: 34 },
    { width: 65 },
  ];

  await workbook.xlsx.writeFile(filePath);
}

export function exportTxtReport(
  filePath: string,
  sessions: WorkSession[],
  options: { periodLabel: string; includeSummaries: boolean }
): void {
  const summaryRows = aggregateByProject(sessions);
  const grandTotalMin = summaryRows.reduce((acc, r) => acc + r.totalMinutes, 0);

  const lines: string[] = [];
  lines.push('RELATÓRIO DE HORAS TRABALHADAS');
  lines.push('='.repeat(50));
  lines.push(`Período / Filtros: ${options.periodLabel}`);
  lines.push(`Gerado em: ${formatDateTimeBR(toLocalIsoString())}`);
  lines.push(`Total Geral: ${formatDurationCompact(grandTotalMin)} (${(grandTotalMin / 60).toFixed(2)}h) em ${sessions.length} sessões`);
  lines.push('='.repeat(50));
  lines.push('');

  if (summaryRows.length === 0) {
    lines.push('Nenhuma sessão registrada para os filtros selecionados.');
  } else {
    for (const proj of summaryRows) {
      lines.push(`# Projeto: ${proj.projectName}`);
      if (proj.labels) {
        lines.push(`  Etiquetas: ${proj.labels}`);
      }
      lines.push(
        `  Total Horas: ${formatDurationCompact(proj.totalMinutes)} (${(proj.totalMinutes / 60).toFixed(2)}h | ${proj.sessionCount} sessões)`
      );

      if (options.includeSummaries) {
        const projSessions = sessions
          .filter((s) => (s.projectName ?? (s.activityType === 'Trabalho' ? 'Sem Projeto' : s.activityType)) === proj.projectName)
          .sort((a, b) => a.startedAt.localeCompare(b.startedAt));

        lines.push('  Sessões:');
        for (const s of projSessions) {
          lines.push(
            `    • ${formatDateTimeBR(s.startedAt)} → ${formatDateTimeBR(s.endedAt)} (${formatDurationCompact(s.durationMin)})`
          );
          if (s.tasks && s.tasks.length > 0) {
            for (const t of s.tasks) {
              lines.push(`      ${t.done ? '[x]' : '[ ]'} ${t.text}`);
            }
          }
          if (s.summary && s.summary.trim()) {
            const indented = s.summary
              .trim()
              .split(/\r?\n/)
              .map((l) => `      ${l}`)
              .join('\n');
            lines.push(indented);
          }
        }
      }

      lines.push('-'.repeat(40));
      lines.push('');
    }
  }

  fs.writeFileSync(filePath, lines.join('\n'), 'utf-8');
}

