import React, { useMemo, useState } from 'react';
import { AlertTriangle, Clock, Play, CheckCircle2, Trash2 } from 'lucide-react';
import { useAppStore } from '../../stores/AppStoreContext';
import { formatClockMs, formatDateTimeBR, formatDurationCompact } from '../../../../shared/datetime';

export const CrashRecoveryModal: React.FC = () => {
  const {
    pendingRecovery,
    resolveRecoveryContinue,
    resolveRecoveryFinishNow,
    resolveRecoveryDiscard,
  } = useAppStore();

  const [addOfflineTime, setAddOfflineTime] = useState(false);

  const offlineMinutes = useMemo(() => {
    if (!pendingRecovery) return 0;
    const lastHb = new Date(pendingRecovery.lastHeartbeatAt.replace('T', ' ')).getTime();
    if (Number.isNaN(lastHb)) return 0;
    return Math.max(0, Math.round((Date.now() - lastHb) / 60000));
  }, [pendingRecovery]);

  if (!pendingRecovery) return null;

  const doneCount = pendingRecovery.tasks?.filter((t) => t.done).length ?? 0;
  const totalTasks = pendingRecovery.tasks?.length ?? 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg rounded-2xl border border-amber-500/40 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-2xl overflow-hidden">
        <div className="bg-amber-500/15 border-b border-amber-500/30 px-6 py-4 flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-amber-500/20 text-amber-600 dark:text-amber-400">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-lg font-bold">Sessão interrompida detectada</h2>
            <p className="text-xs text-zinc-600 dark:text-zinc-400">
              O aplicativo foi encerrado antes da finalização da carga de trabalho.
            </p>
          </div>
        </div>

        <div className="p-6 space-y-4">
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 p-4 space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-zinc-500 dark:text-zinc-400">Projeto:</span>
              <span className="font-semibold">{pendingRecovery.projectName || 'Sem Projeto'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-zinc-500 dark:text-zinc-400">Início:</span>
              <span className="font-mono text-xs">{formatDateTimeBR(pendingRecovery.startedAt)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-zinc-500 dark:text-zinc-400">Último auto-save (Heartbeat):</span>
              <span className="font-mono text-xs">{formatDateTimeBR(pendingRecovery.lastHeartbeatAt)}</span>
            </div>
            <div className="flex justify-between items-center pt-1 border-t border-zinc-200 dark:border-zinc-800">
              <span className="text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-purple-500" />
                Tempo salvo no snapshot:
              </span>
              <span className="font-mono text-base font-bold text-purple-600 dark:text-purple-400">
                {formatClockMs(pendingRecovery.elapsedMs)} ({formatDurationCompact(pendingRecovery.elapsedMs / 60000)})
              </span>
            </div>
            {totalTasks > 0 && (
              <div className="flex justify-between text-xs text-zinc-500 dark:text-zinc-400">
                <span>Tarefas anotadas:</span>
                <span>
                  {doneCount}/{totalTasks} concluídas
                </span>
              </div>
            )}
          </div>

          {!pendingRecovery.isPaused && offlineMinutes > 0 && (
            <label className="flex items-start gap-2.5 text-sm cursor-pointer rounded-xl border border-zinc-200 dark:border-zinc-800 p-3 hover:bg-zinc-50 dark:hover:bg-zinc-800/50 transition-colors">
              <input
                type="checkbox"
                checked={addOfflineTime}
                onChange={(e) => setAddOfflineTime(e.target.checked)}
                className="mt-1 rounded border-zinc-400 text-purple-600 focus:ring-purple-500"
              />
              <div>
                <div className="font-medium">
                  Somar tempo decorrido desde o último heartbeat (+{formatDurationCompact(offlineMinutes)})
                </div>
                <div className="text-xs text-zinc-500 dark:text-zinc-400">
                  Marque apenas se você continuou trabalhando depois que o programa fechou por acidente.
                </div>
              </div>
            </label>
          )}

          <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => void resolveRecoveryContinue(addOfflineTime)}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-semibold text-sm transition-colors cursor-pointer"
            >
              <Play className="w-4 h-4" />
              Continuar de onde parou
            </button>
            <button
              type="button"
              onClick={() => void resolveRecoveryFinishNow(addOfflineTime)}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm transition-colors cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              Anotar e Encerrar
            </button>
          </div>

          <button
            type="button"
            onClick={() => void resolveRecoveryDiscard()}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs text-red-600 dark:text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Descartar snapshot pendente
          </button>
        </div>
      </div>
    </div>
  );
};
