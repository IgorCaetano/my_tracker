import React from 'react';
import {
  Clock,
  FolderKanban,
  LayoutDashboard,
  Moon,
  Pause,
  Play,
  Settings,
  Sparkles,
  Square,
  Sun,
  Timer,
  X,
} from 'lucide-react';
import { NavPage, useAppStore } from '../../stores/AppStoreContext';
import { formatClockMs, formatShortClockSec } from '../../../../shared/datetime';

const NAV_ITEMS: Array<{ id: NavPage; label: string; icon: React.FC<{ className?: string }> }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'work', label: 'Carga de Trabalho', icon: Clock },
  { id: 'timers', label: 'Timers & Foco', icon: Timer },
  { id: 'projects', label: 'Projetos & Histórico', icon: FolderKanban },
  { id: 'ai_summary', label: 'Resumo com IA', icon: Sparkles },
  { id: 'settings', label: 'Configurações', icon: Settings },
];

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    activePage,
    setActivePage,
    settings,
    updateSettings,
    work,
    workElapsedMs,
    pauseWork,
    resumeWork,
    triggerOpenFinishModal,
    presets,
    getTimerMetrics,
    toasts,
    dismissToast,
  } = useAppStore();

  const activeTimers = presets
    .map((p) => ({ preset: p, metrics: getTimerMetrics(p) }))
    .filter((item) => item.metrics.status === 'running' || item.metrics.status === 'paused');

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-zinc-100 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100">
      {/* Sidebar */}
      <aside className="w-60 shrink-0 flex flex-col bg-gradient-to-b from-[#4c056e] via-[#3a0456] to-[#26023a] text-white border-r border-purple-900/50">
        <div className="px-5 py-5 flex items-center gap-3 border-b border-white/10">
          <img src="./icon.ico" alt="Logo" className="w-9 h-9 rounded-xl shadow-md bg-white/10 p-0.5" />
          <div className="min-w-0">
            <h1 className="font-bold text-sm leading-tight truncate">Gestão Home Office</h1>
            <p className="text-[11px] text-purple-200/75 truncate">Produtividade & Foco</p>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActivePage(item.id)}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all cursor-pointer ${
                  isActive
                    ? 'bg-white/20 text-white shadow-sm'
                    : 'text-purple-100/80 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {item.id === 'work' && work.status !== 'idle' && (
                  <span
                    className={`w-2.5 h-2.5 rounded-full ${
                      work.status === 'running' ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
                    }`}
                  />
                )}
                {item.id === 'timers' && activeTimers.length > 0 && (
                  <span className="px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-purple-400/30 text-white">
                    {activeTimers.length}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 text-[11px] text-purple-200/70 space-y-1">
          <div>Heartbeat: a cada {settings.heartbeatIntervalMin} min</div>
          {work.lastHeartbeatAt && work.status !== 'idle' && (
            <div className="text-emerald-300">Auto-save ativo</div>
          )}
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Global Status Topbar */}
        <header className="h-14 shrink-0 px-6 border-b border-zinc-200 dark:border-zinc-800/80 bg-white/90 dark:bg-zinc-900/90 backdrop-blur flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0 overflow-x-auto">
            {work.status !== 'idle' ? (
              <div className="inline-flex items-center gap-2.5 px-3 py-1.5 rounded-xl bg-purple-500/10 border border-purple-500/30 shrink-0">
                <span
                  className={`w-2 h-2 rounded-full ${
                    work.status === 'running' ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setActivePage('work')}
                  className="text-xs font-semibold truncate max-w-[180px] hover:underline cursor-pointer"
                >
                  {work.projectName}
                </button>
                <span className="font-mono tabular-nums text-sm font-bold text-purple-600 dark:text-purple-400">
                  {formatClockMs(workElapsedMs)}
                </span>
                {work.status === 'running' ? (
                  <button
                    type="button"
                    onClick={pauseWork}
                    title="Pausar trabalho"
                    className="p-1 rounded-lg hover:bg-purple-500/20 text-amber-500 cursor-pointer"
                  >
                    <Pause className="w-3.5 h-3.5" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={resumeWork}
                    title="Retomar trabalho"
                    className="p-1 rounded-lg hover:bg-purple-500/20 text-emerald-500 cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setActivePage('work');
                    triggerOpenFinishModal();
                  }}
                  title="Encerrar e anotar"
                  className="p-1 rounded-lg hover:bg-red-500/20 text-red-500 cursor-pointer"
                >
                  <Square className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setActivePage('work')}
                className="text-xs text-zinc-500 dark:text-zinc-400 hover:text-purple-600 dark:hover:text-purple-400 cursor-pointer"
              >
                Nenhuma carga de trabalho ativa • Clique para iniciar
              </button>
            )}

            {/* Active Timers Pills */}
            {activeTimers.map(({ preset, metrics }) => {
              const displaySec =
                preset.mode === 'countdown' ? metrics.remainingMs / 1000 : metrics.elapsedMs / 1000;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setActivePage('timers')}
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-semibold shrink-0 cursor-pointer transition-colors hover:opacity-90"
                  style={{
                    borderColor: `${preset.color}60`,
                    backgroundColor: `${preset.color}18`,
                  }}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${metrics.status === 'running' ? 'animate-pulse' : ''}`}
                    style={{ backgroundColor: preset.color }}
                  />
                  <span>{preset.name}</span>
                  <span className="font-mono tabular-nums">{formatShortClockSec(displaySec)}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => void updateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' })}
            className="p-2 rounded-xl border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors shrink-0 cursor-pointer"
            title={settings.theme === 'dark' ? 'Mudar para Tema Claro' : 'Mudar para Tema Escuro'}
          >
            {settings.theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-purple-600" />}
          </button>
        </header>

        {/* Main Content */}
        <main className="flex-1 overflow-y-auto p-6">{children}</main>
      </div>

      {/* Toast Notifications */}
      {toasts.length > 0 && (
        <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm">
          {toasts.map((t) => {
            const colorMap = {
              success: 'border-emerald-500/40 bg-emerald-950/90 text-emerald-100',
              error: 'border-red-500/40 bg-red-950/90 text-red-100',
              warning: 'border-amber-500/40 bg-amber-950/90 text-amber-100',
              info: 'border-purple-500/40 bg-zinc-900/95 text-zinc-100',
            };
            return (
              <div
                key={t.id}
                className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border shadow-xl text-sm ${colorMap[t.type]}`}
              >
                <span>{t.text}</span>
                <button type="button" onClick={() => dismissToast(t.id)} className="opacity-70 hover:opacity-100 cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
