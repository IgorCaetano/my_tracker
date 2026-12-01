import React, { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  FileText,
  Filter,
  RotateCcw,
} from 'lucide-react';
import type { HistoryFilter, Label, Project, ViewMode } from '../../../../shared/types';
import { toDateInputValue } from '../../../../shared/datetime';

const MONTH_NAMES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

const ACTIVITY_OPTIONS = ['Trabalho', 'Movimento', 'Alongamento', 'Pausa'];

export function createDefaultFilter(viewMode: ViewMode = 'month'): HistoryFilter {
  const now = new Date();
  return {
    viewMode,
    year: now.getFullYear(),
    month: now.getMonth() + 1,
    week: Math.floor((now.getDate() - 1) / 7) + 1,
    day: now.getDate(),
    startDate: toDateInputValue(new Date(now.getFullYear(), now.getMonth(), 1)),
    endDate: toDateInputValue(now),
    projectIds: [],
    labelIds: [],
    activityTypes: [],
  };
}

export function describeFilter(filter: HistoryFilter, projects: Project[], labels: Label[]): string {
  const parts: string[] = [];
  if (filter.viewMode === 'day') {
    parts.push(`Dia ${String(filter.day ?? 1).padStart(2, '0')}/${String(filter.month ?? 1).padStart(2, '0')}/${filter.year}`);
  } else if (filter.viewMode === 'week') {
    parts.push(`Semana ${filter.week ?? 1} de ${MONTH_NAMES[(filter.month ?? 1) - 1]}/${filter.year}`);
  } else if (filter.viewMode === 'month') {
    parts.push(`${MONTH_NAMES[(filter.month ?? 1) - 1]}/${filter.year}`);
  } else if (filter.viewMode === 'year') {
    parts.push(`Ano ${filter.year}`);
  } else {
    parts.push(`${filter.startDate ?? '...'} até ${filter.endDate ?? '...'}`);
  }

  if (filter.projectIds && filter.projectIds.length > 0) {
    const names = filter.projectIds
      .map((id) => projects.find((p) => p.id === id)?.name)
      .filter(Boolean)
      .join(', ');
    if (names) parts.push(`Projetos: ${names}`);
  }
  if (filter.labelIds && filter.labelIds.length > 0) {
    const names = filter.labelIds
      .map((id) => labels.find((l) => l.id === id)?.name)
      .filter(Boolean)
      .join(', ');
    if (names) parts.push(`Etiquetas: ${names}`);
  }
  if (filter.activityTypes && filter.activityTypes.length > 0) {
    parts.push(`Atividades: ${filter.activityTypes.join(', ')}`);
  }
  return parts.join(' | ');
}

interface FilterBarProps {
  filter: HistoryFilter;
  onChange: (next: HistoryFilter) => void;
  projects: Project[];
  labels: Label[];
  showActivityFilter?: boolean;
  onExportXlsx?: () => void;
  onExportTxt?: (includeSummaries: boolean) => void;
}

export const FilterBar: React.FC<FilterBarProps> = ({
  filter,
  onChange,
  projects,
  labels,
  showActivityFilter = true,
  onExportXlsx,
  onExportTxt,
}) => {
  const [includeSummariesTxt, setIncludeSummariesTxt] = useState(true);
  const [showMultiDropdown, setShowMultiDropdown] = useState<'projects' | 'labels' | 'activities' | null>(null);

  const years = useMemo(() => {
    const current = new Date().getFullYear();
    return [current - 2, current - 1, current, current + 1];
  }, []);

  const daysInSelectedMonth = useMemo(() => {
    const y = filter.year ?? new Date().getFullYear();
    const m = filter.month ?? new Date().getMonth() + 1;
    return new Date(y, m, 0).getDate();
  }, [filter.year, filter.month]);

  const shiftPeriod = (delta: number) => {
    const y = filter.year ?? new Date().getFullYear();
    const m = filter.month ?? new Date().getMonth() + 1;
    const d = filter.day ?? new Date().getDate();
    const w = filter.week ?? 1;

    if (filter.viewMode === 'year') {
      onChange({ ...filter, year: y + delta });
    } else if (filter.viewMode === 'month') {
      const dt = new Date(y, m - 1 + delta, 1);
      onChange({ ...filter, year: dt.getFullYear(), month: dt.getMonth() + 1 });
    } else if (filter.viewMode === 'week') {
      let nextW = w + delta;
      let nextY = y;
      let nextM = m;
      if (nextW < 1) {
        const prevDt = new Date(y, m - 2, 1);
        nextY = prevDt.getFullYear();
        nextM = prevDt.getMonth() + 1;
        nextW = Math.ceil(new Date(nextY, nextM, 0).getDate() / 7);
      } else if (nextW > Math.ceil(daysInSelectedMonth / 7)) {
        const nextDt = new Date(y, m, 1);
        nextY = nextDt.getFullYear();
        nextM = nextDt.getMonth() + 1;
        nextW = 1;
      }
      onChange({ ...filter, year: nextY, month: nextM, week: nextW });
    } else if (filter.viewMode === 'day') {
      const dt = new Date(y, m - 1, d + delta);
      onChange({
        ...filter,
        year: dt.getFullYear(),
        month: dt.getMonth() + 1,
        day: dt.getDate(),
        week: Math.floor((dt.getDate() - 1) / 7) + 1,
      });
    }
  };

  const toggleSelection = (key: 'projectIds' | 'labelIds' | 'activityTypes', value: number | string) => {
    const current = (filter[key] ?? []) as Array<number | string>;
    const exists = current.includes(value);
    const updated = exists ? current.filter((v) => v !== value) : [...current, value];
    onChange({ ...filter, [key]: updated });
  };

  return (
    <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/80 p-4 space-y-3 shadow-sm">
      {/* Row 1: View Mode + Date Navigation */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="inline-flex rounded-xl bg-zinc-100 dark:bg-zinc-950 p-1 border border-zinc-200 dark:border-zinc-800">
          {(
            [
              ['day', 'Dia'],
              ['week', 'Semana'],
              ['month', 'Mês'],
              ['year', 'Ano'],
              ['custom', 'Personalizado'],
            ] as Array<[ViewMode, string]>
          ).map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              onClick={() => onChange({ ...filter, viewMode: mode })}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                filter.viewMode === mode
                  ? 'bg-purple-600 text-white shadow-sm'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {filter.viewMode !== 'custom' ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => shiftPeriod(-1)}
              className="p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              title="Período anterior"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <select
              value={filter.year}
              onChange={(e) => onChange({ ...filter, year: Number(e.target.value) })}
              className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-2.5 py-1.5 text-xs font-medium"
            >
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>

            {filter.viewMode !== 'year' && (
              <select
                value={filter.month}
                onChange={(e) => onChange({ ...filter, month: Number(e.target.value) })}
                className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-2.5 py-1.5 text-xs font-medium"
              >
                {MONTH_NAMES.map((m, idx) => (
                  <option key={m} value={idx + 1}>
                    {m}
                  </option>
                ))}
              </select>
            )}

            {filter.viewMode === 'week' && (
              <select
                value={filter.week}
                onChange={(e) => onChange({ ...filter, week: Number(e.target.value) })}
                className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-2.5 py-1.5 text-xs font-medium"
              >
                {[1, 2, 3, 4, 5].map((w) => (
                  <option key={w} value={w}>
                    Semana {w}
                  </option>
                ))}
              </select>
            )}

            {filter.viewMode === 'day' && (
              <select
                value={filter.day}
                onChange={(e) => onChange({ ...filter, day: Number(e.target.value) })}
                className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-2.5 py-1.5 text-xs font-medium"
              >
                {Array.from({ length: daysInSelectedMonth }, (_, i) => i + 1).map((d) => (
                  <option key={d} value={d}>
                    Dia {d}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() => shiftPeriod(1)}
              className="p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              title="Próximo período"
            >
              <ChevronRight className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() =>
                onChange({
                  ...createDefaultFilter(filter.viewMode),
                  projectIds: filter.projectIds,
                  labelIds: filter.labelIds,
                  activityTypes: filter.activityTypes,
                })
              }
              className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-purple-600 dark:text-purple-400 hover:bg-purple-500/10 cursor-pointer"
            >
              Hoje
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2 text-xs">
            <input
              type="date"
              value={filter.startDate ?? ''}
              onChange={(e) => onChange({ ...filter, startDate: e.target.value })}
              className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-2.5 py-1.5"
            />
            <span className="text-zinc-400">até</span>
            <input
              type="date"
              value={filter.endDate ?? ''}
              onChange={(e) => onChange({ ...filter, endDate: e.target.value })}
              className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-2.5 py-1.5"
            />
          </div>
        )}

        <div className="ml-auto flex flex-wrap items-center gap-2">
          {onExportXlsx && (
            <button
              type="button"
              onClick={onExportXlsx}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Exportar .xlsx
            </button>
          )}
          {onExportTxt && (
            <div className="inline-flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onExportTxt(includeSummariesTxt)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                Exportar .txt
              </button>
              <label
                className="inline-flex items-center gap-1 text-[11px] text-zinc-500 dark:text-zinc-400 cursor-pointer select-none"
                title="Incluir descrições e tarefas detalhadas no arquivo .txt"
              >
                <input
                  type="checkbox"
                  checked={includeSummariesTxt}
                  onChange={(e) => setIncludeSummariesTxt(e.target.checked)}
                  className="rounded border-zinc-400 text-blue-600"
                />
                c/ detalhes
              </label>
            </div>
          )}
        </div>
      </div>

      {/* Row 2: Multi-select Context Filters */}
      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-zinc-100 dark:border-zinc-800/80 relative">
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-500 dark:text-zinc-400 mr-1">
          <Filter className="w-3.5 h-3.5" />
          Filtros:
        </span>

        {/* Projects Dropdown */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setShowMultiDropdown((cur) => (cur === 'projects' ? null : 'projects'))}
            className={`px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer ${
              (filter.projectIds?.length ?? 0) > 0
                ? 'border-purple-500 bg-purple-500/10 text-purple-600 dark:text-purple-300'
                : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950'
            }`}
          >
            Projetos {(filter.projectIds?.length ?? 0) > 0 ? `(${filter.projectIds!.length})` : '(Todos)'}
          </button>
          {showMultiDropdown === 'projects' && (
            <div className="absolute left-0 mt-1.5 w-72 max-h-64 overflow-y-auto z-30 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-xl p-2 space-y-1">
              {projects.map((p) => {
                const checked = filter.projectIds?.includes(p.id) ?? false;
                return (
                  <label
                    key={p.id}
                    className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleSelection('projectIds', p.id)}
                      className="rounded text-purple-600"
                    />
                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: p.color }} />
                    <span className="truncate">{p.name}</span>
                  </label>
                );
              })}
            </div>
          )}
        </div>

        {/* Labels Dropdown */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setShowMultiDropdown((cur) => (cur === 'labels' ? null : 'labels'))}
            className={`px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer ${
              (filter.labelIds?.length ?? 0) > 0
                ? 'border-purple-500 bg-purple-500/10 text-purple-600 dark:text-purple-300'
                : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950'
            }`}
          >
            Etiquetas {(filter.labelIds?.length ?? 0) > 0 ? `(${filter.labelIds!.length})` : '(Todas)'}
          </button>
          {showMultiDropdown === 'labels' && (
            <div className="absolute left-0 mt-1.5 w-56 max-h-60 overflow-y-auto z-30 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-xl p-2 space-y-1">
              {labels.map((l) => {
                const checked = filter.labelIds?.includes(l.id) ?? false;
                return (
                  <label
                    key={l.id}
                    className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleSelection('labelIds', l.id)}
                      className="rounded text-purple-600"
                    />
                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: l.color }} />
                    <span className="truncate">{l.name}</span>
                  </label>
                );
              })}
            </div>
          )}
        </div>

        {/* Activities Dropdown */}
        {showActivityFilter && (
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowMultiDropdown((cur) => (cur === 'activities' ? null : 'activities'))}
              className={`px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer ${
                (filter.activityTypes?.length ?? 0) > 0
                  ? 'border-purple-500 bg-purple-500/10 text-purple-600 dark:text-purple-300'
                  : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950'
              }`}
            >
              Atividades {(filter.activityTypes?.length ?? 0) > 0 ? `(${filter.activityTypes!.length})` : '(Todas)'}
            </button>
            {showMultiDropdown === 'activities' && (
              <div className="absolute left-0 mt-1.5 w-48 z-30 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-xl p-2 space-y-1">
                {ACTIVITY_OPTIONS.map((act) => {
                  const checked = filter.activityTypes?.includes(act) ?? false;
                  return (
                    <label
                      key={act}
                      className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleSelection('activityTypes', act)}
                        className="rounded text-purple-600"
                      />
                      <span>{act}</span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {((filter.projectIds?.length ?? 0) > 0 ||
          (filter.labelIds?.length ?? 0) > 0 ||
          (filter.activityTypes?.length ?? 0) > 0) && (
          <button
            type="button"
            onClick={() => {
              setShowMultiDropdown(null);
              onChange({ ...filter, projectIds: [], labelIds: [], activityTypes: [] });
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            Limpar filtros
          </button>
        )}

        {showMultiDropdown && (
          <button
            type="button"
            aria-label="Fechar menu"
            onClick={() => setShowMultiDropdown(null)}
            className="fixed inset-0 z-20 cursor-default"
          />
        )}
      </div>
    </div>
  );
};
