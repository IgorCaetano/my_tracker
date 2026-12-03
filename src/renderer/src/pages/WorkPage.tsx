import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
import {
  CheckSquare,
  Edit3,
  HeartPulse,
  Pause,
  Play,
  Plus,
  Square,
  SquareCheck,
  Trash2,
} from 'lucide-react';
import type { AnalyticsSummary, HistoryFilter, SessionSegment, WorkSession } from '../../../shared/types';
import {
  formatClockMs,
  formatDateTimeBR,
  formatDurationCompact,
  toLocalIsoString,
} from '../../../shared/datetime';
import { useAppStore } from '../stores/AppStoreContext';
import { createDefaultFilter, describeFilter, FilterBar } from '../components/common/FilterBar';
import { PieChartTooltip } from '../components/common/PieChartTooltip';
import { SessionEditorModal, sessionToEditorProps } from '../components/modals/SessionEditorModal';

export const WorkPage: React.FC = () => {
  const {
    projects,
    labels,
    settings,
    dataVersion,
    pushToast,
    createProject,
    updateSession,
    deleteSession,
    work,
    workElapsedMs,
    getWorkActiveSegments,
    isWorkBlockedByTimer,
    selectWorkProject,
    startWork,
    pauseWork,
    resumeWork,
    addWorkTask,
    toggleWorkTask,
    editWorkTask,
    removeWorkTask,
    setWorkSummaryDraft,
    finishWorkSession,
    discardWorkSession,
    openFinishModalSignal,
    clearOpenFinishModalSignal,
  } = useAppStore();

  const [newTaskText, setNewTaskText] = useState('');
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editingTaskValue, setEditingTaskValue] = useState('');

  const [finishModalOpen, setFinishModalOpen] = useState(false);
  const [finishSnapshot, setFinishSnapshot] = useState<{
    startedAt: string;
    endedAt: string;
    durationMin: number;
    activeSegments: SessionSegment[];
  } | null>(null);
  const [editingSession, setEditingSession] = useState<WorkSession | null>(null);

  const openFinishModal = useCallback(() => {
    const exactMs = work.status === 'running' ? pauseWork() : workElapsedMs;
    const nowIso = toLocalIsoString();
    const startIso = work.startedAt ?? toLocalIsoString(new Date(Date.now() - exactMs));
    const activeSegments = getWorkActiveSegments();
    setFinishSnapshot({
      startedAt: startIso,
      endedAt: nowIso,
      durationMin: Math.max(0, exactMs / 60000),
      activeSegments,
    });
    setFinishModalOpen(true);
  }, [work.status, work.startedAt, workElapsedMs, pauseWork, getWorkActiveSegments]);

  // Quick New Project inline modal
  const [quickProjectOpen, setQuickProjectOpen] = useState(false);
  const [quickProjName, setQuickProjName] = useState('');
  const [quickProjDesc, setQuickProjDesc] = useState('');

  // Analytics & recent sessions
  const [filter, setFilter] = useState<HistoryFilter>(() => ({
    ...createDefaultFilter('month'),
    activityTypes: ['Trabalho'],
  }));
  const [analytics, setAnalytics] = useState<AnalyticsSummary | null>(null);
  const [recentSessions, setRecentSessions] = useState<WorkSession[]>([]);

  // Open finish modal when signaled globally (e.g. from Topbar or Recovery or SafeClose)
  useEffect(() => {
    if (openFinishModalSignal > 0 && work.status !== 'idle') {
      clearOpenFinishModalSignal();
      openFinishModal();
    }
  }, [openFinishModalSignal, work.status, clearOpenFinishModalSignal, openFinishModal]);

  useEffect(() => {
    let active = true;
    const effectiveFilter: HistoryFilter = {
      ...filter,
      activityTypes: ['Trabalho'],
    };
    Promise.all([
      window.api.sessions.getAnalytics(effectiveFilter),
      window.api.sessions.list(effectiveFilter),
    ])
      .then(([an, list]) => {
        if (!active) return;
        setAnalytics(an);
        setRecentSessions(list.slice(0, 15));
      })
      .catch(console.error);
    return () => {
      active = false;
    };
  }, [filter, dataVersion]);

  const activeProjects = useMemo(() => projects.filter((p) => !p.archived), [projects]);

  const isMinutesMode = filter.viewMode === 'day';

  const { chartData, projectSeries } = useMemo(() => {
    if (!analytics) return { chartData: [], projectSeries: [] as Array<{ name: string; color: string }> };
    const namesSet = new Set<string>();
    for (const b of analytics.buckets) {
      for (const pName of Object.keys(b.byProject)) {
        namesSet.add(pName);
      }
    }
    const series = Array.from(namesSet).map((name) => {
      const match = analytics.byProject.find((p) => p.projectName === name);
      return { name, color: match?.color ?? '#8A05BE' };
    });

    const rows = analytics.buckets.map((b) => {
      const row: Record<string, string | number> = { label: b.label };
      for (const s of series) {
        const minVal = b.byProject[s.name] ?? 0;
        row[s.name] = isMinutesMode ? Number(minVal.toFixed(1)) : Number((minVal / 60).toFixed(2));
      }
      return row;
    });

    return { chartData: rows, projectSeries: series };
  }, [analytics, isMinutesMode]);

  const handleAddTask = () => {
    if (!newTaskText.trim()) return;
    addWorkTask(newTaskText);
    setNewTaskText('');
  };

  const handleQuickCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickProjName.trim()) return;
    try {
      const created = await createProject({
        name: quickProjName.trim(),
        description: quickProjDesc.trim(),
        color: '#8A05BE',
      });
      selectWorkProject(created.id);
      setQuickProjName('');
      setQuickProjDesc('');
      setQuickProjectOpen(false);
      pushToast(`Projeto "${created.name}" criado!`, 'success');
    } catch (err) {
      pushToast((err as Error).message, 'error');
    }
  };

  const handleExportXlsx = async () => {
    const effective = { ...filter, activityTypes: ['Trabalho'] };
    const desc = describeFilter(effective, projects, labels);
    const res = await window.api.reports.exportXlsx(effective, desc);
    if (res.saved) pushToast(`Relatório Excel salvo (${res.count ?? 0} registros)!`, 'success');
  };

  const handleExportTxt = async (includeSummaries: boolean) => {
    const effective = { ...filter, activityTypes: ['Trabalho'] };
    const desc = describeFilter(effective, projects, labels);
    const res = await window.api.reports.exportTxt(effective, { periodLabel: desc, includeSummaries });
    if (res.saved) pushToast(`Relatório TXT salvo (${res.count ?? 0} registros)!`, 'success');
  };

  const selectedProjectObj = projects.find((p) => p.id === work.projectId);

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Carga de Trabalho</h1>
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          Gerencie sua sessão atual, tarefas planejadas, auto-save (heartbeat) e relatórios por projeto.
        </p>
      </div>

      {/* Timer + Tasks Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        {/* Main Work Clock Card */}
        <div className="lg:col-span-3 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-6 shadow-sm flex flex-col justify-between space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-2">
              <span
                className={`px-3 py-1 rounded-full text-xs font-bold tracking-wider uppercase ${
                  isWorkBlockedByTimer
                    ? 'bg-amber-500/15 text-amber-500'
                    : work.status === 'running'
                    ? 'bg-emerald-500/15 text-emerald-500'
                    : work.status === 'paused'
                    ? 'bg-amber-500/15 text-amber-500'
                    : 'bg-zinc-500/15 text-zinc-500 dark:text-zinc-400'
                }`}
              >
                {isWorkBlockedByTimer
                  ? `Bloqueado (${isWorkBlockedByTimer})`
                  : work.status === 'running'
                  ? 'Em Foco'
                  : work.status === 'paused'
                  ? 'Pausado'
                  : 'Pronto'}
              </span>
            </div>

            <div className="inline-flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
              <HeartPulse className={`w-3.5 h-3.5 ${work.status !== 'idle' ? 'text-emerald-500 animate-pulse' : ''}`} />
              {work.status !== 'idle' && work.lastHeartbeatAt
                ? `Auto-save (${settings.heartbeatIntervalMin}m) • salvo ${formatDateTimeBR(work.lastHeartbeatAt).slice(11, 16)}`
                : `Heartbeat a cada ${settings.heartbeatIntervalMin} min`}
            </div>
          </div>

          {/* Project selector */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-zinc-500 dark:text-zinc-400">Projeto da Sessão</label>
            <div className="flex gap-2">
              <select
                value={work.projectId ?? ''}
                disabled={work.status !== 'idle'}
                onChange={(e) => selectWorkProject(e.target.value ? Number(e.target.value) : null)}
                className="flex-1 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3.5 py-2.5 text-sm font-medium disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-purple-500"
              >
                <option value="">Selecione um projeto...</option>
                {activeProjects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              {work.status === 'idle' && (
                <button
                  type="button"
                  onClick={() => setQuickProjectOpen(true)}
                  className="px-3.5 py-2 rounded-xl border border-purple-500/40 text-purple-600 dark:text-purple-400 hover:bg-purple-500/10 text-sm font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Novo
                </button>
              )}
            </div>
            {selectedProjectObj && selectedProjectObj.labels.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {selectedProjectObj.labels.map((lbl) => (
                  <span
                    key={lbl.id}
                    className="px-2 py-0.5 rounded-md text-[11px] font-semibold text-white"
                    style={{ backgroundColor: lbl.color }}
                  >
                    {lbl.name}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Big Clock */}
          <div className="text-center py-4">
            <div className="font-mono tabular-nums text-6xl sm:text-7xl font-extrabold tracking-tight text-zinc-900 dark:text-white">
              {formatClockMs(workElapsedMs)}
            </div>
            {work.startedAt && (
              <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-2">
                Iniciado em {formatDateTimeBR(work.startedAt)}
              </div>
            )}
          </div>

          {/* Controls */}
          <div className="flex flex-wrap items-center justify-center gap-3">
            {work.status === 'idle' && (
              <button
                type="button"
                onClick={() => startWork()}
                disabled={Boolean(isWorkBlockedByTimer)}
                className="inline-flex items-center gap-2 px-7 py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-base shadow-lg cursor-pointer"
              >
                <Play className="w-5 h-5 fill-current" />
                Iniciar Trabalho
              </button>
            )}

            {work.status === 'running' && (
              <button
                type="button"
                onClick={pauseWork}
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-2xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-base shadow-lg cursor-pointer"
              >
                <Pause className="w-5 h-5 fill-current" />
                Pausar
              </button>
            )}

            {work.status === 'paused' && (
              <button
                type="button"
                onClick={resumeWork}
                disabled={Boolean(isWorkBlockedByTimer)}
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-base shadow-lg cursor-pointer"
              >
                <Play className="w-5 h-5 fill-current" />
                Retomar
              </button>
            )}

            {work.status !== 'idle' && (
              <>
                <button
                  type="button"
                  onClick={openFinishModal}
                  className="inline-flex items-center gap-2 px-6 py-3.5 rounded-2xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-base shadow-lg cursor-pointer"
                >
                  <Square className="w-5 h-5 fill-current" />
                  Encerrar & Anotar
                </button>
                <button
                  type="button"
                  onClick={() => void discardWorkSession()}
                  title="Descartar sessão atual sem salvar"
                  className="p-3.5 rounded-2xl border border-red-500/30 text-red-500 hover:bg-red-500/10 cursor-pointer"
                >
                  <Trash2 className="w-5 h-5" />
                </button>
              </>
            )}
          </div>
        </div>

        {/* Live Tasks & Quick Notes Panel */}
        <div className="lg:col-span-2 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 shadow-sm flex flex-col space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Tarefas desta Carga ({work.tasks.filter((t) => t.done).length}/{work.tasks.length})
            </h2>
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              value={newTaskText}
              onChange={(e) => setNewTaskText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddTask();
                }
              }}
              placeholder="O que vai fazer agora? (Enter)"
              className="flex-1 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-purple-500"
            />
            <button
              type="button"
              onClick={handleAddTask}
              className="px-3 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-sm font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 space-y-1.5 max-h-52 overflow-y-auto pr-1">
            {work.tasks.length === 0 ? (
              <div className="text-xs text-zinc-400 italic py-6 text-center">
                Liste as tarefas desta carga de trabalho para acompanhar e incluir no resumo final.
              </div>
            ) : (
              work.tasks.map((task) => (
                <div
                  key={task.id}
                  className="flex items-center gap-2 rounded-xl px-2.5 py-2 bg-zinc-50 dark:bg-zinc-950/70 border border-zinc-200 dark:border-zinc-800"
                >
                  <button
                    type="button"
                    onClick={() => toggleWorkTask(task.id)}
                    className="text-purple-600 dark:text-purple-400 shrink-0 cursor-pointer"
                  >
                    {task.done ? <CheckSquare className="w-4 h-4" /> : <SquareCheck className="w-4 h-4 opacity-40" />}
                  </button>

                  {editingTaskId === task.id ? (
                    <input
                      type="text"
                      autoFocus
                      value={editingTaskValue}
                      onChange={(e) => setEditingTaskValue(e.target.value)}
                      onBlur={() => {
                        editWorkTask(task.id, editingTaskValue);
                        setEditingTaskId(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          editWorkTask(task.id, editingTaskValue);
                          setEditingTaskId(null);
                        }
                      }}
                      className="flex-1 bg-transparent text-sm focus:outline-none border-b border-purple-500"
                    />
                  ) : (
                    <span
                      onDoubleClick={() => {
                        setEditingTaskId(task.id);
                        setEditingTaskValue(task.text);
                      }}
                      className={`flex-1 text-sm cursor-text ${task.done ? 'line-through text-zinc-400' : ''}`}
                    >
                      {task.text}
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={() => removeWorkTask(task.id)}
                    className="text-zinc-400 hover:text-red-500 shrink-0 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-zinc-500 dark:text-zinc-400 mb-1">
              Rascunho de Anotação (salvo no Heartbeat)
            </label>
            <textarea
              rows={3}
              value={work.summaryDraft}
              onChange={(e) => setWorkSummaryDraft(e.target.value)}
              placeholder="Anotações rápidas durante o trabalho..."
              className="w-full rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-purple-500"
            />
          </div>
        </div>
      </div>

      {/* Filters + Charts + Reports */}
      <FilterBar
        filter={filter}
        onChange={setFilter}
        projects={projects}
        labels={labels}
        showActivityFilter={false}
        onExportXlsx={() => void handleExportXlsx()}
        onExportTxt={(inc) => void handleExportTxt(inc)}
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Stacked Project Bar Chart */}
        <div className="lg:col-span-2 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold">
              Horas por Projeto ({isMinutesMode ? 'Minutos' : 'Horas'})
            </h2>
            {analytics && (
              <span className="text-xs font-semibold text-purple-600 dark:text-purple-400">
                Total no filtro: {formatDurationCompact(analytics.totalMinutes)} ({analytics.sessionCount} sessões)
              </span>
            )}
          </div>

          {!analytics || analytics.sessionCount === 0 ? (
            <div className="h-72 flex items-center justify-center text-sm text-zinc-400 italic">
              Nenhuma sessão de trabalho encontrada para este filtro.
            </div>
          ) : (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 10, right: 16, left: 0, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} unit={isMinutesMode ? 'm' : 'h'} />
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
                  {projectSeries.map((s) => (
                    <Bar key={s.name} dataKey={s.name} stackId="p" fill={s.color} radius={[3, 3, 0, 0]} />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Project Breakdown Pie Chart */}
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 shadow-sm flex flex-col">
          <h2 className="text-base font-bold mb-4">Por Projeto</h2>
          {!analytics || analytics.byProject.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-sm text-zinc-400 italic">
              Sem registros no período.
            </div>
          ) : (
            <>
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={analytics.byProject}
                      dataKey="minutes"
                      nameKey="projectName"
                      innerRadius={45}
                      outerRadius={75}
                      paddingAngle={2}
                    >
                      {analytics.byProject.map((entry, idx) => (
                        <Cell key={`${entry.projectName}-${idx}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip content={<PieChartTooltip totalMinutes={analytics.totalMinutes} />} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-2 mt-2 max-h-40 overflow-y-auto pr-1">
                {analytics.byProject.map((item) => (
                  <div key={item.projectName} className="flex items-center justify-between text-xs gap-2">
                    <span className="flex items-center gap-2 min-w-0">
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
                      <span className="truncate">{item.projectName}</span>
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

      {/* Recent Filtered Work Sessions (Editable) */}
      <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 shadow-sm space-y-4">
        <h2 className="text-base font-bold">Sessões no Período (clique em Editar para ajustar após concluir)</h2>
        {recentSessions.length === 0 ? (
          <p className="text-sm text-zinc-400 italic">Sem sessões registradas neste filtro.</p>
        ) : (
          <div className="space-y-3">
            {recentSessions.map((s) => (
              <div
                key={s.id}
                className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 p-4 border-l-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                style={{ borderLeftColor: s.projectColor ?? '#8A05BE' }}
              >
                <div className="space-y-1.5 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-sm">{s.projectName ?? 'Sem Projeto'}</span>
                    <span className="px-2 py-0.5 rounded-md bg-purple-500/15 text-purple-600 dark:text-purple-400 text-xs font-mono font-semibold">
                      {formatDurationCompact(s.durationMin)}
                    </span>
                    <span className="text-xs text-zinc-500 dark:text-zinc-400 font-mono">
                      {formatDateTimeBR(s.startedAt)} → {formatDateTimeBR(s.endedAt).slice(11)}
                    </span>
                  </div>
                  {s.tasks.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {s.tasks.map((t) => (
                        <span
                          key={t.id}
                          className={`text-[11px] px-2 py-0.5 rounded-md border ${
                            t.done
                              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300'
                              : 'border-zinc-300 dark:border-zinc-700 text-zinc-500'
                          }`}
                        >
                          {t.done ? '✓ ' : '○ '}
                          {t.text}
                        </span>
                      ))}
                    </div>
                  )}
                  {s.summary && (
                    <p className="text-xs text-zinc-600 dark:text-zinc-300 whitespace-pre-wrap line-clamp-4">
                      {s.summary}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setEditingSession(s)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-200 dark:hover:bg-zinc-800 text-xs font-medium cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    Editar
                  </button>
                  <button
                    type="button"
                    onClick={() => void deleteSession(s.id)}
                    className="p-1.5 rounded-lg text-zinc-400 hover:text-red-500 hover:bg-red-500/10 cursor-pointer"
                    title="Excluir sessão"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Finish Current Work Modal */}
      {finishSnapshot && (
        <SessionEditorModal
          isOpen={finishModalOpen}
          mode="finish"
          projects={activeProjects}
          initialProjectId={work.projectId}
          initialStartedAt={finishSnapshot.startedAt}
          initialEndedAt={finishSnapshot.endedAt}
          initialDurationMin={finishSnapshot.durationMin}
          initialActiveSegments={finishSnapshot.activeSegments}
          initialSummary={work.summaryDraft}
          initialTasks={work.tasks}
          onClose={() => setFinishModalOpen(false)}
          onSave={async (payload) => {
            await finishWorkSession({
              projectId: payload.projectId,
              startedAt: payload.startedAt,
              endedAt: payload.endedAt,
              durationMin: payload.durationMin,
              activeSegments: payload.activeSegments,
              summary: payload.summary,
              tasks: payload.tasks,
            });
          }}
        />
      )}

      {/* Edit Existing Session Modal */}
      {editingSession && (
        <SessionEditorModal
          isOpen={Boolean(editingSession)}
          mode="edit"
          projects={projects}
          {...sessionToEditorProps(editingSession)}
          onClose={() => setEditingSession(null)}
          onSave={async (payload) => {
            await updateSession({
              id: editingSession.id,
              projectId: payload.projectId,
              startedAt: payload.startedAt,
              endedAt: payload.endedAt,
              durationMin: payload.durationMin,
              activeSegments: payload.activeSegments,
              summary: payload.summary,
              tasks: payload.tasks,
            });
            pushToast('Sessão atualizada!', 'success');
          }}
        />
      )}

      {/* Quick Create Project Modal */}
      {quickProjectOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <form
            onSubmit={(e) => void handleQuickCreateProject(e)}
            className="w-full max-w-md rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-6 space-y-4 shadow-2xl"
          >
            <h3 className="text-lg font-bold">Novo Projeto Rápido</h3>
            <input
              type="text"
              required
              autoFocus
              value={quickProjName}
              onChange={(e) => setQuickProjName(e.target.value)}
              placeholder="Nome do projeto"
              className="w-full rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-sm"
            />
            <textarea
              rows={3}
              value={quickProjDesc}
              onChange={(e) => setQuickProjDesc(e.target.value)}
              placeholder="Descrição opcional"
              className="w-full rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setQuickProjectOpen(false)}
                className="px-4 py-2 rounded-xl bg-zinc-200 dark:bg-zinc-800 text-sm cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-purple-600 text-white text-sm font-semibold cursor-pointer"
              >
                Criar Projeto
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

