import React, { useEffect, useRef, useState } from 'react';
import { CheckSquare, Plus, Square, Trash2, X, ClipboardList, Save } from 'lucide-react';
import type { Project, SessionTask, WorkSession } from '../../../../shared/types';
import { toLocalDateTimeInputValue, toLocalIsoString } from '../../../../shared/datetime';

interface SessionEditorModalProps {
  isOpen: boolean;
  mode: 'finish' | 'edit';
  projects: Project[];
  initialProjectId: number | null;
  initialStartedAt: string;
  initialEndedAt: string;
  initialSummary: string;
  initialTasks: SessionTask[];
  initialActivityType?: string;
  onClose: () => void;
  onSave: (payload: {
    projectId: number | null;
    startedAt: string;
    endedAt: string;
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
  initialSummary,
  initialTasks,
  initialActivityType = 'Trabalho',
  onClose,
  onSave,
}) => {
  const [projectId, setProjectId] = useState<number | null>(initialProjectId);
  const [startedInput, setStartedInput] = useState('');
  const [endedInput, setEndedInput] = useState('');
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
      initialStartedInputRef.current = startVal;
      initialEndedInputRef.current = endVal;
      setProjectId(initialProjectId);
      setStartedInput(startVal);
      setEndedInput(endVal);
      setSummary(initialSummary);
      setTasks(initialTasks.map((t) => ({ ...t })));
      setNewTaskText('');
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, initialProjectId, initialStartedAt, initialEndedAt, initialSummary, initialTasks]);

  if (!isOpen) return null;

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
      const startIso =
        startedInput && startedInput !== initialStartedInputRef.current
          ? `${startedInput}:00.000`
          : initialStartedAt;
      const endIso =
        endedInput && endedInput !== initialEndedInputRef.current
          ? `${endedInput}:00.000`
          : initialEndedAt;
      await onSave({
        projectId,
        startedAt: startIso,
        endedAt: endIso,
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
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="md:col-span-1">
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
              <label className="block text-xs font-semibold text-zinc-500 dark:text-zinc-400 mb-1">Início</label>
              <input
                type="datetime-local"
                value={startedInput}
                onChange={(e) => setStartedInput(e.target.value)}
                className="w-full rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-purple-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-500 dark:text-zinc-400 mb-1">Fim</label>
              <input
                type="datetime-local"
                value={endedInput}
                onChange={(e) => setEndedInput(e.target.value)}
                className="w-full rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-purple-500"
              />
            </div>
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
    initialSummary: session.summary,
    initialTasks: session.tasks ?? [],
    initialActivityType: session.activityType,
  };
}
