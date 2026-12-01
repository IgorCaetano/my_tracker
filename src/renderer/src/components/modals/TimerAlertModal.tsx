import React from 'react';
import { Bell, AlarmClock, ArrowRight, Check } from 'lucide-react';
import { useAppStore } from '../../stores/AppStoreContext';

export const TimerAlertModal: React.FC = () => {
  const { timerAlert, handleAlertStartNext, handleAlertSnooze, handleAlertFinishOnly } = useAppStore();

  if (!timerAlert) return null;

  const { preset, nextPreset } = timerAlert;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="w-full max-w-md rounded-2xl border border-purple-500/40 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-2xl overflow-hidden">
        <div className="p-6 text-center space-y-4">
          <div
            className="w-16 h-16 mx-auto rounded-2xl flex items-center justify-center shadow-lg"
            style={{ backgroundColor: `${preset.color}25`, color: preset.color }}
          >
            <Bell className="w-8 h-8 animate-bounce" />
          </div>

          <div>
            <span className="text-xs font-bold uppercase tracking-widest text-zinc-500 dark:text-zinc-400">
              Timer Finalizado
            </span>
            <h2 className="text-2xl font-bold mt-1">{preset.name}</h2>
            <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-1">
              {nextPreset
                ? `Ciclo concluído! Deseja iniciar "${nextPreset.name}" agora?`
                : 'O tempo configurado foi concluído.'}
            </p>
          </div>

          <div className="flex flex-col gap-2.5 pt-2">
            {nextPreset && (
              <button
                type="button"
                onClick={() => void handleAlertStartNext()}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-white font-semibold text-sm shadow-md transition-opacity hover:opacity-90 cursor-pointer"
                style={{ backgroundColor: nextPreset.color }}
              >
                <span>Iniciar {nextPreset.name}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}

            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={handleAlertSnooze}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-amber-500/40 text-amber-600 dark:text-amber-400 hover:bg-amber-500/10 font-medium text-sm transition-colors cursor-pointer"
              >
                <AlarmClock className="w-4 h-4" />
                Adiar (+{preset.snoozeMinutes}m)
              </button>

              <button
                type="button"
                onClick={() => void handleAlertFinishOnly()}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 font-medium text-sm transition-colors cursor-pointer"
              >
                <Check className="w-4 h-4" />
                Concluir
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

