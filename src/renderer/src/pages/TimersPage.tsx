import React, { useState } from 'react';
import {
  AlarmClock,
  ArrowRight,
  Check,
  Edit3,
  Link2,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import type { TimerKind, TimerMode, TimerPreset, TimerSound } from '../../../shared/types';
import { DEFAULT_PALETTE, formatShortClockSec } from '../../../shared/datetime';
import { useAppStore } from '../stores/AppStoreContext';

const KIND_LABELS: Record<TimerKind, string> = {
  focus: 'Foco',
  break: 'Relaxamento',
  stretch: 'Alongamento',
  custom: 'Personalizado',
};

export const TimersPage: React.FC = () => {
  const {
    presets,
    getTimerMetrics,
    startTimer,
    pauseTimer,
    resetTimer,
    snoozeTimer,
    completeTimerAndRecord,
    savePreset,
    deletePreset,
    pushToast,
  } = useAppStore();

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<TimerKind>('focus');
  const [mode, setMode] = useState<TimerMode>('countdown');
  const [minutes, setMinutes] = useState(25);
  const [seconds, setSeconds] = useState(0);
  const [color, setColor] = useState('#8A05BE');
  const [sound, setSound] = useState<TimerSound>('alert');
  const [recordActivity, setRecordActivity] = useState(false);
  const [activityType, setActivityType] = useState('Movimento');
  const [autoChainToId, setAutoChainToId] = useState<string>('');
  const [autoStartNext, setAutoStartNext] = useState(false);
  const [pauseWorkDuring, setPauseWorkDuring] = useState(false);
  const [snoozeMinutes, setSnoozeMinutes] = useState(5);

  const openCreateModal = () => {
    setEditingId(null);
    setName('');
    setKind('custom');
    setMode('countdown');
    setMinutes(15);
    setSeconds(0);
    setColor(DEFAULT_PALETTE[presets.length % DEFAULT_PALETTE.length]);
    setSound('alert');
    setRecordActivity(true);
    setActivityType('Pausa');
    setAutoChainToId('');
    setAutoStartNext(false);
    setPauseWorkDuring(false);
    setSnoozeMinutes(5);
    setModalOpen(true);
  };

  const openEditModal = (preset: TimerPreset) => {
    setEditingId(preset.id);
    setName(preset.name);
    setKind(preset.kind);
    setMode(preset.mode);
    setMinutes(Math.floor(preset.durationSec / 60));
    setSeconds(preset.durationSec % 60);
    setColor(preset.color);
    setSound(preset.sound);
    setRecordActivity(preset.recordActivity);
    setActivityType(preset.activityType);
    setAutoChainToId(preset.autoChainToId ?? '');
    setAutoStartNext(preset.autoStartNext);
    setPauseWorkDuring(preset.pauseWorkDuring);
    setSnoozeMinutes(preset.snoozeMinutes);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const totalSec = Math.max(5, minutes * 60 + seconds);
    const preset: TimerPreset = {
      id: editingId ?? `timer-${Date.now()}`,
      name: name.trim(),
      kind,
      mode,
      durationSec: totalSec,
      color,
      sound,
      recordActivity,
      activityType: activityType || 'Movimento',
      autoChainToId: autoChainToId || null,
      autoStartNext,
      pauseWorkDuring,
      snoozeMinutes: Math.max(1, snoozeMinutes),
      sortOrder: editingId ? presets.find((p) => p.id === editingId)?.sortOrder ?? presets.length : presets.length,
    };
    await savePreset(preset);
    setModalOpen(false);
    pushToast(editingId ? 'Timer atualizado!' : 'Novo timer criado!', 'success');
  };

  const chains = presets.filter((p) => p.autoChainToId);

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Timers de Foco & Relaxamento</h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            Execute múltiplos cronômetros ao mesmo tempo, personalize durações e configure sequências automáticas.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-sm font-semibold shadow-sm cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Criar Novo Timer
        </button>
      </div>

      {/* Active Chains Summary */}
      {chains.length > 0 && (
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 p-4 flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            <Link2 className="w-4 h-4 text-purple-500" />
            Encadeamentos configurados:
          </span>
          {chains.map((src) => {
            const target = presets.find((p) => p.id === src.autoChainToId);
            if (!target) return null;
            return (
              <span
                key={src.id}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700"
              >
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: src.color }} />
                <span>{src.name}</span>
                <ArrowRight className="w-3 h-3 text-zinc-400" />
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: target.color }} />
                <span>{target.name}</span>
                <span className="text-[10px] text-zinc-400">
                  ({src.autoStartNext ? 'auto' : 'perguntar'})
                </span>
              </span>
            );
          })}
        </div>
      )}

      {/* Multi-Timer Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
        {presets.map((preset) => {
          const metrics = getTimerMetrics(preset);
          const displaySec =
            preset.mode === 'countdown' ? metrics.remainingMs / 1000 : metrics.elapsedMs / 1000;
          const chainTarget = preset.autoChainToId
            ? presets.find((p) => p.id === preset.autoChainToId)
            : null;

          const radius = 78;
          const circumference = 2 * Math.PI * radius;
          const dashOffset = circumference * (1 - metrics.progress);

          return (
            <div
              key={preset.id}
              className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 shadow-sm flex flex-col justify-between space-y-4 relative overflow-hidden"
            >
              {/* Header */}
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: preset.color }} />
                    <h2 className="font-bold text-base">{preset.name}</h2>
                  </div>
                  <div className="flex flex-wrap gap-1.5 mt-1.5">
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300">
                      {KIND_LABELS[preset.kind]}
                    </span>
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300">
                      {preset.mode === 'countdown'
                        ? `${Math.floor(preset.durationSec / 60)}m${preset.durationSec % 60 ? ` ${preset.durationSec % 60}s` : ''}`
                        : 'Cronômetro'}
                    </span>
                    {preset.recordActivity && (
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                        Salva: {preset.activityType}
                      </span>
                    )}
                    {preset.pauseWorkDuring && (
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-amber-500/15 text-amber-600 dark:text-amber-400">
                        Pausa Trabalho
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => openEditModal(preset)}
                    className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                    title="Editar timer"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                  {presets.length > 1 && (
                    <button
                      type="button"
                      onClick={() => void deletePreset(preset.id)}
                      className="p-1.5 rounded-lg text-zinc-400 hover:text-red-500 hover:bg-red-500/10 cursor-pointer"
                      title="Excluir timer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              {/* Circular SVG Progress */}
              <div className="relative w-44 h-44 mx-auto flex items-center justify-center">
                <svg className="w-44 h-44 -rotate-90" viewBox="0 0 180 180">
                  <circle
                    cx="90"
                    cy="90"
                    r={radius}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="10"
                    className="text-zinc-200 dark:text-zinc-800"
                  />
                  <circle
                    cx="90"
                    cy="90"
                    r={radius}
                    fill="none"
                    stroke={preset.color}
                    strokeWidth="10"
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={dashOffset}
                    className="transition-[stroke-dashoffset] duration-100 ease-linear"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="font-mono tabular-nums text-3xl font-extrabold">
                    {formatShortClockSec(displaySec)}
                  </span>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mt-1">
                    {metrics.isSnooze
                      ? 'Soneca'
                      : metrics.status === 'running'
                      ? 'Rodando'
                      : metrics.status === 'paused'
                      ? 'Pausado'
                      : 'Pronto'}
                  </span>
                </div>
              </div>

              {chainTarget && (
                <div className="text-center text-xs text-zinc-500 dark:text-zinc-400">
                  Ao finalizar → <span className="font-semibold">{chainTarget.name}</span>{' '}
                  ({preset.autoStartNext ? 'inicia automático' : 'pergunta antes'})
                </div>
              )}

              {/* Controls */}
              <div className="flex items-center justify-center gap-2 pt-1">
                {metrics.status === 'running' ? (
                  <button
                    type="button"
                    onClick={() => pauseTimer(preset.id)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-sm font-semibold cursor-pointer"
                  >
                    <Pause className="w-4 h-4 fill-current" />
                    Pausar
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => startTimer(preset.id)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl text-white text-sm font-semibold cursor-pointer hover:opacity-90"
                    style={{ backgroundColor: preset.color }}
                  >
                    <Play className="w-4 h-4 fill-current" />
                    {metrics.status === 'paused' ? 'Retomar' : 'Iniciar'}
                  </button>
                )}

                {metrics.status !== 'idle' && (
                  <>
                    <button
                      type="button"
                      onClick={() => snoozeTimer(preset.id)}
                      title={`Adiar (+${preset.snoozeMinutes}m)`}
                      className="p-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                    >
                      <AlarmClock className="w-4 h-4 text-amber-500" />
                    </button>
                    {preset.recordActivity && metrics.elapsedMs >= 5000 && (
                      <button
                        type="button"
                        onClick={() => void completeTimerAndRecord(preset.id)}
                        title="Concluir agora e salvar no histórico"
                        className="p-2.5 rounded-xl border border-emerald-500/40 text-emerald-500 hover:bg-emerald-500/10 cursor-pointer"
                      >
                        <Check className="w-4 h-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => resetTimer(preset.id)}
                      title="Zerar timer"
                      className="p-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500 cursor-pointer"
                    >
                      <RotateCcw className="w-4 h-4" />
                    </button>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Create / Edit Timer Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
              <h2 className="text-lg font-bold">{editingId ? 'Editar Timer' : 'Criar Novo Timer'}</h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSave(e)} className="p-6 space-y-4 overflow-y-auto">
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2">
                  <label className="block text-xs font-semibold text-zinc-500 dark:text-zinc-400 mb-1">
                    Nome do Timer
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ex: Pomodoro Profundo, Pausa Café..."
                    className="w-full rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-zinc-500 dark:text-zinc-400 mb-1">Categoria</label>
                  <select
                    value={kind}
                    onChange={(e) => setKind(e.target.value as TimerKind)}
                    className="w-full rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-sm"
                  >
                    <option value="focus">Foco</option>
                    <option value="break">Relaxamento</option>
                    <option value="stretch">Alongamento</option>
                    <option value="custom">Personalizado</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-zinc-500 dark:text-zinc-400 mb-1">Modo</label>
                  <select
                    value={mode}
                    onChange={(e) => setMode(e.target.value as TimerMode)}
                    className="w-full rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-sm"
                  >
                    <option value="countdown">Contagem Regressiva</option>
                    <option value="stopwatch">Cronômetro Progressivo</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-zinc-500 dark:text-zinc-400 mb-1">Minutos</label>
                  <input
                    type="number"
                    min={0}
                    max={600}
                    value={minutes}
                    onChange={(e) => setMinutes(Number(e.target.value))}
                    className="w-full rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-zinc-500 dark:text-zinc-400 mb-1">Segundos</label>
                  <input
                    type="number"
                    min={0}
                    max={59}
                    value={seconds}
                    onChange={(e) => setSeconds(Number(e.target.value))}
                    className="w-full rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-zinc-500 dark:text-zinc-400 mb-1">
                    <span className="inline-flex items-center gap-1">
                      <Volume2 className="w-3.5 h-3.5" /> Som ao finalizar
                    </span>
                  </label>
                  <select
                    value={sound}
                    onChange={(e) => setSound(e.target.value as TimerSound)}
                    className="w-full rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-sm"
                  >
                    <option value="alert">Alerta</option>
                    <option value="success">Sucesso</option>
                    <option value="none">Silencioso</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-zinc-500 dark:text-zinc-400 mb-1">
                    Soneca (min)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={snoozeMinutes}
                    onChange={(e) => setSnoozeMinutes(Number(e.target.value))}
                    className="w-full rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-500 dark:text-zinc-400 mb-1.5">Cor</label>
                <div className="flex flex-wrap gap-2">
                  {DEFAULT_PALETTE.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setColor(c)}
                      className={`w-7 h-7 rounded-full cursor-pointer transition-transform ${
                        color === c ? 'scale-110 ring-2 ring-offset-2 ring-purple-500 dark:ring-offset-zinc-900' : ''
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>

              {/* Encadeamento */}
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 p-3.5 space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-zinc-500 dark:text-zinc-400 mb-1">
                    Ao terminar, encadear com (um após o outro):
                  </label>
                  <select
                    value={autoChainToId}
                    onChange={(e) => setAutoChainToId(e.target.value)}
                    className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-1.5 text-sm"
                  >
                    <option value="">Nenhum (independente)</option>
                    {presets
                      .filter((p) => p.id !== editingId)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                  </select>
                </div>

                {autoChainToId && (
                  <label className="flex items-center gap-2 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoStartNext}
                      onChange={(e) => setAutoStartNext(e.target.checked)}
                      className="rounded text-purple-600"
                    />
                    <span>Iniciar próximo timer automaticamente (sem pedir confirmação)</span>
                  </label>
                )}

                <label className="flex items-center gap-2 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pauseWorkDuring}
                    onChange={(e) => setPauseWorkDuring(e.target.checked)}
                    className="rounded text-purple-600"
                  />
                  <span>Pausar carga de trabalho enquanto este timer estiver rodando</span>
                </label>

                <div className="space-y-2">
                  <label className="flex items-center gap-2 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={recordActivity}
                      onChange={(e) => setRecordActivity(e.target.checked)}
                      className="rounded text-purple-600"
                    />
                    <span>Registrar tempo concluído no histórico / Dashboard</span>
                  </label>
                  {recordActivity && (
                    <select
                      value={activityType}
                      onChange={(e) => setActivityType(e.target.value)}
                      className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-1.5 text-xs"
                    >
                      <option value="Movimento">Movimento</option>
                      <option value="Alongamento">Alongamento</option>
                      <option value="Pausa">Pausa</option>
                    </select>
                  )}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-zinc-200 dark:bg-zinc-800 text-sm cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-sm font-semibold cursor-pointer"
                >
                  Salvar Timer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

