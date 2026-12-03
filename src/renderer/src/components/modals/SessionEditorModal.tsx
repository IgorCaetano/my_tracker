import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Clock,
  Plus,
  Square,
  Trash2,
  X,
  ClipboardList,
  Save,
} from 'lucide-react';
import type { Project, SessionSegment, SessionTask, WorkSession } from '../../../../shared/types';
import {
  formatDurationCompact,
  parseLocalIsoString,
  toLocalDateTimeInputValue,
  toLocalIsoString,
} from '../../../../shared/datetime';

interface EditableSegment {
  id: string;
  startInput: string;
  endInput: string;
  initialStartInput: string;
  initialEndInput: string;
  initialStartIso: string;
  initialEndIso: string;
}

function toEditableSegment(seg: SessionSegment, idx: number): EditableSegment {
  const startInput = toLocalDateTimeInputValue(seg.startedAt);
  const endInput = toLocalDateTimeInputValue(seg.endedAt);
  return {
    id: `seg-${idx}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    startInput,
    endInput,
    initialStartInput: startInput,
    initialEndInput: endInput,
    initialStartIso: seg.startedAt,
    initialEndIso: seg.endedAt,
  };
}

function resolveSegmentIso(seg: EditableSegment): SessionSegment {
  const startedAt =
    seg.startInput && seg.startInput !== seg.initialStartInput
      ? `${seg.startInput}:00.000`
      : seg.initialStartIso;
  const endedAt =
    seg.endInput && seg.endInput !== seg.initialEndInput
      ? `${seg.endInput}:00.000`
      : seg.initialEndIso;
  return { startedAt, endedAt };
}

function computeResolvedSegmentsMin(segs: SessionSegment[]): number {
  let totalMs = 0;
  for (const s of segs) {
    const start = parseLocalIsoString(s.startedAt).getTime();
    const end = parseLocalIsoString(s.endedAt).getTime();
    if (!Number.isNaN(start) && !Number.isNaN(end) && end > start) {
      totalMs += end - start;
    }
  }
  return totalMs / 60000;
}

interface SessionEditorModalProps {
  isOpen: boolean;
  mode: 'finish' | 'edit';
  projects: Project[];
  initialProjectId: number | null;
  initialStartedAt: string;
  initialEndedAt: string;
  initialDurationMin: number;
  initialActiveSegments?: SessionSegment[];
  initialSummary: string;
  initialTasks: SessionTask[];
  initialActivityType?: string;
  onClose: () => void;
  onSave: (payload: {
    projectId: number | null;
    startedAt: string;
    endedAt: string;
    durationMin: number;
    activeSegments: SessionSegment[];
    summary: string;
    tasks: SessionTask[];
    activityType?: string;
  }) => Promise<void>;
}

export const SessionEditorModal: React.FC<SessionEditorModalProps> = ({
  isOpen,
  mode,
  projects,
  initialProjectId,
  initialStartedAt,
  initialEndedAt,
  initialDurationMin,
  initialActiveSegments = [],
  initialSummary,
  initialTasks,
  initialActivityType = 'Trabalho',
  onClose,
  onSave,
}) => {
  const [projectId, setProjectId] = useState<number | null>(initialProjectId);
  const [startedInput, setStartedInput] = useState('');
  const [endedInput, setEndedInput] = useState('');
  const [durationHours, setDurationHours] = useState('0');
  const [durationMinutes, setDurationMinutes] = useState('0');
  const [durationSource, setDurationSource] = useState<'initial' | 'segments' | 'manual' | 'wall'>('initial');
  const [segments, setSegments] = useState<EditableSegment[]>([]);
  const [segmentsExpanded, setSegmentsExpanded] = useState(false);
  const [summary, setSummary] = useState('');
  const [tasks, setTasks] = useState<SessionTask[]>([]);
  const [newTaskText, setNewTaskText] = useState('');
  const [saving, setSaving] = useState(false);
  const wasOpenRef = useRef(false);
  const initialStartedInputRef = useRef('');
  const initialEndedInputRef = useRef('');

  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      const startVal = toLocalDateTimeInputValue(initialStartedAt);
      const endVal = toLocalDateTimeInputValue(initialEndedAt);
      const roundedMin = Math.max(0, Math.round(initialDurationMin));
      initialStartedInputRef.current = startVal;
      initialEndedInputRef.current = endVal;
      setProjectId(initialProjectId);
      setStartedInput(startVal);
      setEndedInput(endVal);
      setDurationHours(String(Math.floor(roundedMin / 60)));
      setDurationMinutes(String(roundedMin % 60));
      setDurationSource('initial');
      setSegments((initialActiveSegments ?? []).map((s, idx) => toEditableSegment(s, idx)));
      setSegmentsExpanded(false);
      setSummary(initialSummary);
      setTasks(initialTasks.map((t) => ({ ...t })));
      setNewTaskText('');
    }
    wasOpenRef.current = isOpen;
  }, [
    isOpen,
    initialProjectId,
    initialStartedAt,
    initialEndedAt,
    initialDurationMin,
    initialActiveSegments,
    initialSummary,
    initialTasks,
  ]);

  const resolvedSegments = useMemo(() => segments.map(resolveSegmentIso), [segments]);

  const wallSpanMin = useMemo(() => {
    const startIso =
      startedInput && startedInput !== initialStartedInputRef.current
        ? `${startedInput}:00.000`
        : initialStartedAt;
    const endIso =
      endedInput && endedInput !== initialEndedInputRef.current
        ? `${endedInput}:00.000`
        : initialEndedAt;
    const s = parseLocalIsoString(startIso).getTime();
    const e = parseLocalIsoString(endIso).getTime();
    if (Number.isNaN(s) || Number.isNaN(e) || e <= s) return 0;
    return (e - s) / 60000;
  }, [startedInput, endedInput, initialStartedAt, initialEndedAt]);

  const parsedDurationMin = useMemo(() => {
    if (durationSource === 'initial') {
      return Math.max(0, initialDurationMin);
    }
    if (durationSource === 'segments') {
      return Math.max(0, computeResolvedSegmentsMin(resolvedSegments));
    }
    if (durationSource === 'wall') {
      return Math.max(0, wallSpanMin);
    }
    const h = Math.max(0, Number.parseInt(durationHours, 10) || 0);
    const m = Math.max(0, Number.parseInt(durationMinutes, 10) || 0);
    return h * 60 + m;
  }, [durationSource, initialDurationMin, resolvedSegments, wallSpanMin, durationHours, durationMinutes]);

  const pausedMin = Math.max(0, wallSpanMin - parsedDurationMin);

  if (!isOpen) return null;

  const applySegmentsUpdate = (nextSegs: EditableSegment[]) => {
    setSegments(nextSegs);
    if (nextSegs.length > 0) {
      const resolved = nextSegs.map(resolveSegmentIso);
      const totalMin = Math.max(0, computeResolvedSegmentsMin(resolved));
      const rounded = Math.round(totalMin);
      setDurationHours(String(Math.floor(rounded / 60)));
      setDurationMinutes(String(rounded % 60));
      setDurationSource('segments');

      const validStarts = nextSegs.map((s) => s.startInput).filter(Boolean).sort();
      const validEnds = nextSegs.map((s) => s.endInput).filter(Boolean).sort();
      if (validStarts.length > 0) setStartedInput(validStarts[0]);
      if (validEnds.length > 0) setEndedInput(validEnds[validEnds.length - 1]);
    } else {
      setDurationSource('manual');
    }
  };

  const handleAddSegment = () => {
    const defaultStart =
      segments.length > 0
        ? segments[segments.length - 1].endInput || startedInput
        : startedInput;
    const defaultEnd = endedInput || defaultStart;
    const newSeg: EditableSegment = {
      id: `seg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      startInput: defaultStart,
      endInput: defaultEnd,
      initialStartInput: '',
      initialEndInput: '',
      initialStartIso: defaultStart ? `${defaultStart}:00.000` : initialStartedAt,
      initialEndIso: defaultEnd ? `${defaultEnd}:00.000` : initialEndedAt,
    };
    applySegmentsUpdate([...segments, newSeg]);
    setSegmentsExpanded(true);
  };

  const handleAddTask = () => {
    const clean = newTaskText.trim();
    if (!clean) return;
    setTasks((prev) => [
      ...prev,
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        text: clean,
        done: true,
        createdAt: toLocalIsoString(),
      },
    ]);
    setNewTaskText('');
  };

  const handleCopyTasksToSummary = () => {
    if (tasks.length === 0) return;
    const block = tasks.map((t) => `- [${t.done ? 'x' : ' '}] ${t.text}`).join('\n');
    setSummary((prev) => (prev.trim() ? `${prev.trim()}\n\n${block}` : block));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const validActiveSegments = resolvedSegments.filter((seg) => {
        const s = parseLocalIsoString(seg.startedAt).getTime();
        const e = parseLocalIsoString(seg.endedAt).getTime();
        return !Number.isNaN(s) && !Number.isNaN(e) && e > s;
      });
      let startIso =
        startedInput && startedInput !== initialStartedInputRef.current
          ? `${startedInput}:00.000`
          : initialStartedAt;
      let endIso =
        endedInput && endedInput !== initialEndedInputRef.current
          ? `${endedInput}:00.000`
          : initialEndedAt;
      if (durationSource === 'segments' && validActiveSegments.length > 0) {
        const sortedStarts = [...validActiveSegments].sort((a, b) => a.startedAt.localeCompare(b.startedAt));
        const sortedEnds = [...validActiveSegments].sort((a, b) => b.endedAt.localeCompare(a.endedAt));
        startIso = sortedStarts[0].startedAt;
        endIso = sortedEnds[0].endedAt;
      }
      await onSave({
        projectId,
        startedAt: startIso,
        endedAt: endIso,
        durationMin: parsedDurationMin,
        activeSegments: validActiveSegments,
        summary,
        tasks,
        activityType: initialActivityType,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="w-full max-w-2xl rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
        <div className="px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold">
              {mode === 'finish' ? 'Finalizar e Anotar Carga de Trabalho' : 'Editar Sessão Registrada'}
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Revise tarefas realizadas, projeto, horários e anotações antes de salvar.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-6 space-y-4 overflow-y-auto flex-1">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-zinc-500 dark:text-zinc-400 mb-1">Projeto</label>
              <select
                value={projectId ?? ''}
                onChange={(e) => setProjectId(e.target.value ? Number(e.target.value) : null)}
                className="w-full rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-purple-500"
              >
                <option value="">Sem Projeto</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-500 dark:text-zinc-400 mb-1">
                Duração Ativa (sem pausas)
              </label>
              <div className="flex items-center gap-2">
                <div className="flex-1 flex items-center gap-1.5 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 focus-within:ring-2 focus-within:ring-purple-500">
                  <input
                    type="number"
                    min={0}
                    value={durationHours}
                    onChange={(e) => {
                      setDurationHours(e.target.value);
                      setDurationSource('manual');
                    }}
                    aria-label="Horas ativas"
                    className="w-full bg-transparent text-sm font-mono focus:outline-none"
                  />
                  <span className="text-xs text-zinc-500 dark:text-zinc-400 font-semibold">h</span>
                </div>
                <div className="flex-1 flex items-center gap-1.5 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 focus-within:ring-2 focus-within:ring-purple-500">
                  <input
                    type="number"
                    min={0}
                    max={59}
                    value={durationMinutes}
                    onChange={(e) => {
                      setDurationMinutes(e.target.value);
                      setDurationSource('manual');
                    }}
                    aria-label="Minutos ativos"
                    className="w-full bg-transparent text-sm font-mono focus:outline-none"
                  />
                  <span className="text-xs text-zinc-500 dark:text-zinc-400 font-semibold">min</span>
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-500 dark:text-zinc-400 mb-1">Início</label>
              <input
                type="datetime-local"
                value={startedInput}
                onChange={(e) => {
                  const val = e.target.value;
                  setStartedInput(val);
                  if (segments.length === 1 && segments[0].startInput === startedInput) {
                    setSegments([{ ...segments[0], startInput: val }]);
                  }
                }}
                className="w-full rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-purple-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-500 dark:text-zinc-400 mb-1">Fim</label>
              <input
                type="datetime-local"
                value={endedInput}
                onChange={(e) => {
                  const val = e.target.value;
                  setEndedInput(val);
                  if (segments.length === 1 && segments[0].endInput === endedInput) {
                    setSegments([{ ...segments[0], endInput: val }]);
                  }
                }}
                className="w-full rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-purple-500"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 px-3.5 py-2 text-xs">
            <div className="flex flex-wrap items-center gap-2 text-zinc-600 dark:text-zinc-300">
              <span>
                Tempo ativo contabilizado:{' '}
                <strong className="font-mono text-purple-600 dark:text-purple-400">
                  {formatDurationCompact(parsedDurationMin)}
                </strong>
              </span>
              {pausedMin >= 1 && (
                <span className="text-zinc-500 dark:text-zinc-400">
                  • Pausado (descontado): <strong className="font-mono">{formatDurationCompact(pausedMin)}</strong>
                </span>
              )}
            </div>
            {wallSpanMin > 0 && Math.abs(wallSpanMin - parsedDurationMin) >= 1 && (
              <button
                type="button"
                onClick={() => {
                  const total = Math.max(0, Math.round(wallSpanMin));
                  setDurationHours(String(Math.floor(total / 60)));
                  setDurationMinutes(String(total % 60));
                  setDurationSource('wall');
                  const startIso =
                    startedInput && startedInput !== initialStartedInputRef.current
                      ? `${startedInput}:00.000`
                      : initialStartedAt;
                  const endIso =
                    endedInput && endedInput !== initialEndedInputRef.current
                      ? `${endedInput}:00.000`
                      : initialEndedAt;
                  setSegments([
                    {
                      id: `seg-wall-${Date.now()}`,
                      startInput: startedInput,
                      endInput: endedInput,
                      initialStartInput: startedInput,
                      initialEndInput: endedInput,
                      initialStartIso: startIso,
                      initialEndIso: endIso,
                    },
                  ]);
                }}
                className="text-purple-600 dark:text-purple-400 hover:underline font-medium cursor-pointer"
              >
                Usar intervalo Início→Fim ({formatDurationCompact(wallSpanMin)})
              </button>
            )}
          </div>

          {/* Períodos Ativos por Horário (para precisão do gráfico por hora/Dia) */}
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 overflow-hidden">
            <button
              type="button"
              onClick={() => setSegmentsExpanded((v) => !v)}
              className="w-full flex items-center justify-between px-3.5 py-2.5 text-xs hover:bg-zinc-100 dark:hover:bg-zinc-900/60 transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2 font-semibold text-zinc-700 dark:text-zinc-300">
                {segmentsExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                <Clock className="w-3.5 h-3.5 text-purple-500" />
                {segments.length > 0
                  ? `Blocos ativos por horário (${segments.length} ${segments.length === 1 ? 'período' : 'períodos'})`
                  : 'Detalhar períodos ativos por horário (opcional)'}
              </span>
              <span className="text-purple-600 dark:text-purple-400 font-medium">
                {segmentsExpanded ? 'Ocultar' : 'Editar horários'}
              </span>
            </button>

            {segmentsExpanded && (
              <div className="px-3.5 pb-3.5 pt-1 space-y-2.5 border-t border-zinc-200 dark:border-zinc-800">
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Define os horários exatos em que o cronômetro esteve ativo (intervalos pausados ficam zerados no gráfico por hora).
                </p>

                {segments.length > 0 && (
                  <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
                    {segments.map((seg, idx) => {
                      const resolved = resolveSegmentIso(seg);
                      const segMin = computeResolvedSegmentsMin([resolved]);
                      return (
                        <div key={seg.id} className="flex flex-wrap items-center gap-2">
                          <span className="text-[11px] font-mono text-zinc-400 w-5">#{idx + 1}</span>
                          <input
                            type="datetime-local"
                            value={seg.startInput}
                            onChange={(e) => {
                              const next = segments.map((s) =>
                                s.id === seg.id ? { ...s, startInput: e.target.value } : s
                              );
                              applySegmentsUpdate(next);
                            }}
                            className="flex-1 min-w-[165px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 py-1 text-xs"
                          />
                          <span className="text-xs text-zinc-400">→</span>
                          <input
                            type="datetime-local"
                            value={seg.endInput}
                            onChange={(e) => {
                              const next = segments.map((s) =>
                                s.id === seg.id ? { ...s, endInput: e.target.value } : s
                              );
                              applySegmentsUpdate(next);
                            }}
                            className="flex-1 min-w-[165px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 py-1 text-xs"
                          />
                          <span className="text-xs font-mono font-semibold text-purple-600 dark:text-purple-400 min-w-[52px] text-right">
                            {formatDurationCompact(segMin)}
                          </span>
                          <button
                            type="button"
                            onClick={() => applySegmentsUpdate(segments.filter((s) => s.id !== seg.id))}
                            className="p-1 text-zinc-400 hover:text-red-500 cursor-pointer"
                            title="Remover bloco"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleAddSegment}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-purple-600 dark:text-purple-400 hover:underline cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Adicionar bloco ativo
                </button>
              </div>
            )}
          </div>

          {/* Checklist de Tarefas */}
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Checklist de Tarefas ({tasks.filter((t) => t.done).length}/{tasks.length})
              </span>
              {tasks.length > 0 && (
                <button
                  type="button"
                  onClick={handleCopyTasksToSummary}
                  className="inline-flex items-center gap-1 text-xs text-purple-600 dark:text-purple-400 hover:underline cursor-pointer"
                >
                  <ClipboardList className="w-3.5 h-3.5" />
                  Copiar tarefas para o resumo
                </button>
              )}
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
                placeholder="Adicionar tarefa realizada..."
                className="flex-1 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-purple-500"
              />
              <button
                type="button"
                onClick={handleAddTask}
                className="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-sm font-medium inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Adicionar
              </button>
            </div>

            {tasks.length > 0 && (
              <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                {tasks.map((task) => (
                  <div
                    key={task.id}
                    className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setTasks((prev) => prev.map((t) => (t.id === task.id ? { ...t, done: !t.done } : t)))
                      }
                      className="text-purple-600 dark:text-purple-400 cursor-pointer"
                    >
                      {task.done ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4" />}
                    </button>
                    <input
                      type="text"
                      value={task.text}
                      onChange={(e) =>
                        setTasks((prev) => prev.map((t) => (t.id === task.id ? { ...t, text: e.target.value } : t)))
                      }
                      className={`flex-1 bg-transparent text-sm focus:outline-none ${
                        task.done ? 'line-through text-zinc-400' : ''
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => setTasks((prev) => prev.filter((t) => t.id !== task.id))}
                      className="text-zinc-400 hover:text-red-500 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-zinc-500 dark:text-zinc-400 mb-1">
              Resumo / Anotações Detalhadas
            </label>
            <textarea
              rows={6}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="Descreva o que foi desenvolvido, decisões tomadas, próximos passos..."
              className="w-full rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-purple-500"
            />
          </div>

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 text-sm font-medium cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Salvando...' : 'Salvar Sessão'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export function sessionToEditorProps(session: WorkSession) {
  return {
    initialProjectId: session.projectId,
    initialStartedAt: session.startedAt,
    initialEndedAt: session.endedAt,
    initialDurationMin: session.durationMin,
    initialActiveSegments: session.activeSegments ?? [],
    initialSummary: session.summary,
    initialTasks: session.tasks ?? [],
    initialActivityType: session.activityType,
  };
}
