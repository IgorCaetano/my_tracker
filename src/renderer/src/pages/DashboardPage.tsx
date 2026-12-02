import React, { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Activity, Calendar, Clock, Layers } from 'lucide-react';
import type { AnalyticsSummary, HistoryFilter } from '../../../shared/types';
import { DEFAULT_PALETTE, formatDurationCompact } from '../../../shared/datetime';
import { useAppStore } from '../stores/AppStoreContext';
import { createDefaultFilter, describeFilter, FilterBar } from '../components/common/FilterBar';
import { PieChartTooltip } from '../components/common/PieChartTooltip';

const ACTIVITY_COLORS: Record<string, string> = {
  Trabalho: '#8A05BE',
  Movimento: '#22c55e',
  Alongamento: '#f59e0b',
  Pausa: '#64748b',
};

function getActivityColor(activityType: string, fallbackIndex = 0): string {
  if (ACTIVITY_COLORS[activityType]) return ACTIVITY_COLORS[activityType];
  return DEFAULT_PALETTE[(fallbackIndex + 1) % DEFAULT_PALETTE.length];
}

export const DashboardPage: React.FC = () => {
  const { projects, labels, dataVersion, pushToast } = useAppStore();
  const [filter, setFilter] = useState<HistoryFilter>(() => createDefaultFilter('month'));
  const [analytics, setAnalytics] = useState<AnalyticsSummary | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    window.api.sessions
      .getAnalytics(filter)
      .then((res) => {
        if (active) setAnalytics(res);
      })
      .catch((err) => {
        console.error(err);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [filter, dataVersion]);

  const isMinutesMode = filter.viewMode === 'day';

  const { chartData, activityKeys } = useMemo(() => {
    if (!analytics) return { chartData: [], activityKeys: [] as string[] };
    const foundActivities = new Set<string>();
    for (const b of analytics.buckets) {
      for (const act of Object.keys(b.byActivity)) {
        foundActivities.add(act);
      }
    }
    const ordered = ['Trabalho', 'Movimento', 'Alongamento', 'Pausa'].filter((a) => foundActivities.has(a));
    for (const a of foundActivities) {
      if (!ordered.includes(a)) ordered.push(a);
    }

    const rows = analytics.buckets.map((b) => {
      const row: Record<string, string | number> = { label: b.label };
      for (const act of ordered) {
        const minVal = b.byActivity[act] ?? 0;
        row[act] = isMinutesMode ? Number(minVal.toFixed(1)) : Number((minVal / 60).toFixed(2));
      }
      return row;
    });

    return { chartData: rows, activityKeys: ordered };
  }, [analytics, isMinutesMode]);

  const activityPieData = useMemo(() => {
    if (!analytics) return [];
    return analytics.byActivity.map((item, idx) => ({
      ...item,
      color: getActivityColor(item.activityType, idx),
    }));
  }, [analytics]);

  const handleExportXlsx = async () => {
    const desc = describeFilter(filter, projects, labels);
    const res = await window.api.reports.exportXlsx(filter, desc);
    if (res.saved) {
      pushToast(`Relatório Excel salvo (${res.count ?? 0} registros)!`, 'success');
    }
  };

  const handleExportTxt = async (includeSummaries: boolean) => {
    const desc = describeFilter(filter, projects, labels);
    const res = await window.api.reports.exportTxt(filter, { periodLabel: desc, includeSummaries });
    if (res.saved) {
      pushToast(`Relatório TXT salvo (${res.count ?? 0} registros)!`, 'success');
    }
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Dashboard Geral</h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            Visão consolidada de horas trabalhadas, pausas e distribuição por tipo de atividade.
          </p>
        </div>
      </div>

      <FilterBar
        filter={filter}
        onChange={setFilter}
        projects={projects}
        labels={labels}
        showActivityFilter={true}
        onExportXlsx={() => void handleExportXlsx()}
        onExportTxt={(inc) => void handleExportTxt(inc)}
      />

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-zinc-500 dark:text-zinc-400">
            <span>HORAS TRABALHADAS</span>
            <Clock className="w-4 h-4 text-purple-500" />
          </div>
          <div className="text-2xl font-bold mt-2">
            {analytics ? formatDurationCompact(analytics.workMinutes) : '...'}
          </div>
          <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
            {analytics ? `${(analytics.workMinutes / 60).toFixed(2)}h decimais` : ''}
          </div>
        </div>

        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-zinc-500 dark:text-zinc-400">
            <span>MOVIMENTO & PAUSAS</span>
            <Activity className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-bold mt-2">
            {analytics ? formatDurationCompact(analytics.breakMinutes) : '...'}
          </div>
          <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
            Pausas e alongamentos registrados
          </div>
        </div>

        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-zinc-500 dark:text-zinc-400">
            <span>SESSÕES NO PERÍODO</span>
            <Layers className="w-4 h-4 text-blue-500" />
          </div>
          <div className="text-2xl font-bold mt-2">{analytics ? analytics.sessionCount : '...'}</div>
          <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
            {analytics ? `${analytics.activeDays} dia(s) ativo(s)` : ''}
          </div>
        </div>

        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-zinc-500 dark:text-zinc-400">
            <span>MÉDIA POR DIA ATIVO</span>
            <Calendar className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl font-bold mt-2">
            {analytics ? formatDurationCompact(analytics.avgMinutesPerActiveDay) : '...'}
          </div>
          <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">Considerando todas atividades</div>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Stacked Activity Bar Chart */}
        <div className="lg:col-span-2 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold">
              Distribuição Temporal ({isMinutesMode ? 'Minutos' : 'Horas'})
            </h2>
            {loading && <span className="text-xs text-zinc-400">Atualizando...</span>}
          </div>

          {!analytics || analytics.sessionCount === 0 ? (
            <div className="h-80 flex items-center justify-center text-sm text-zinc-400 italic">
              Sem dados registrados para o período e filtros selecionados.
            </div>
          ) : (
            <div className="h-80 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 10, right: 16, left: 0, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                  <YAxis
                    tick={{ fontSize: 11 }}
                    unit={isMinutesMode ? 'm' : 'h'}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#18181b',
                      borderColor: '#3f3f46',
                      borderRadius: '12px',
                      color: '#f4f4f5',
                      fontSize: '12px',
                    }}
                    labelStyle={{ color: '#f4f4f5', fontWeight: 600 }}
                    formatter={(val: number, name: string) => [
                      isMinutesMode ? `${val} min` : `${val} h`,
                      name,
                    ]}
                  />
                  <Legend />
                  {activityKeys.map((act, idx) => (
                    <Bar
                      key={act}
                      dataKey={act}
                      stackId="a"
                      fill={getActivityColor(act, idx)}
                      radius={[3, 3, 0, 0]}
                    />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Activity Type Breakdown */}
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 shadow-sm flex flex-col">
          <h2 className="text-base font-bold mb-4">Por Tipo de Atividade</h2>
          {!analytics || activityPieData.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-sm text-zinc-400 italic">
              Sem registros no período.
            </div>
          ) : (
            <>
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={activityPieData}
                      dataKey="minutes"
                      nameKey="activityType"
                      innerRadius={45}
                      outerRadius={75}
                      paddingAngle={2}
                    >
                      {activityPieData.map((entry, idx) => (
                        <Cell key={`${entry.activityType}-${idx}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip content={<PieChartTooltip totalMinutes={analytics.totalMinutes} />} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-2 mt-2 max-h-40 overflow-y-auto pr-1">
                {activityPieData.map((item) => (
                  <div key={item.activityType} className="flex items-center justify-between text-xs gap-2">
                    <span className="flex items-center gap-2 min-w-0">
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
                      <span className="truncate">{item.activityType}</span>
                    </span>
                    <span className="font-mono font-semibold shrink-0">
                      {formatDurationCompact(item.minutes)}
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

