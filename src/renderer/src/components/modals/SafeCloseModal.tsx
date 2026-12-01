import React from 'react';
import { ShieldAlert, CheckCircle2, Save, ArrowLeft } from 'lucide-react';
import { useAppStore } from '../../stores/AppStoreContext';
import { formatClockMs } from '../../../../shared/datetime';

export const SafeCloseModal: React.FC = () => {
  const {
    closeModalOpen,
    work,
    workElapsedMs,
    runningTimers,
    cancelCloseModal,
    closeModalFinishAndAnnotate,
    closeModalSaveSnapshotAndExit,
  } = useAppStore();

  if (!closeModalOpen) return null;

  const activeTimersCount = Object.values(runningTimers).filter((t) => t.status === 'running').length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="w-full max-w-md rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-2xl overflow-hidden">
        <div className="p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-purple-500/15 text-purple-600 dark:text-purple-400">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg font-bold">Deseja realmente sair?</h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Existem atividades em andamento nesta sessão.
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 p-3.5 text-sm space-y-1">
            {work.status !== 'idle' && (
              <div className="flex justify-between">
                <span className="text-zinc-500 dark:text-zinc-400">Trabalho ({work.projectName}):</span>
                <span className="font-mono font-bold text-purple-600 dark:text-purple-400">
                  {formatClockMs(workElapsedMs)}
                </span>
              </div>
            )}
            {activeTimersCount > 0 && (
              <div className="flex justify-between">
                <span className="text-zinc-500 dark:text-zinc-400">Timers ativos:</span>
                <span className="font-semibold">{activeTimersCount}</span>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-2">
            {work.status !== 'idle' && (
              <button
                type="button"
                onClick={closeModalFinishAndAnnotate}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm transition-colors cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                Finalizar e anotar carga agora
              </button>
            )}

            <button
              type="button"
              onClick={() => void closeModalSaveSnapshotAndExit()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-semibold text-sm transition-colors cursor-pointer"
            >
              <Save className="w-4 h-4" />
              Sair e salvar snapshot (recuperar ao reabrir)
            </button>

            <button
              type="button"
              onClick={cancelCloseModal}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 font-medium text-sm transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              Continuar trabalhando
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
