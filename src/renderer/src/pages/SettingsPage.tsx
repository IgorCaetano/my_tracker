import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Database,
  FolderOpen,
  HardDriveDownload,
  HeartPulse,
  KeyRound,
  Loader2,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import type { AiApiKeyStatus, LegacyMigrationResult } from '../../../shared/types';
import { useAppStore } from '../stores/AppStoreContext';
import { playTimerSound, stopSound } from '../utils/sound';

const SOUND_DURATION_PRESETS = [
  { label: '1x', sec: 0 },
  { label: '15s', sec: 15 },
  { label: '30s (Padrão)', sec: 30 },
  { label: '1 min', sec: 60 },
  { label: '5 min', sec: 300 },
  { label: '10 min', sec: 600 },
];

function formatSoundDurationLabel(sec: number): string {
  if (sec <= 0) return 'Tocar apenas 1 vez';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  if (m > 0 && s > 0) return `${m} min ${s}s`;
  if (m > 0) return `${m} min`;
  return `${s}s`;
}

export const SettingsPage: React.FC = () => {
  const { settings, updateSettings, refreshMetadata, bumpDataVersion, pushToast } = useAppStore();
  const [dbPath, setDbPath] = useState('');
  const [migrationReport, setMigrationReport] = useState<LegacyMigrationResult | null>(null);

  const [apiKeyInput, setApiKeyInput] = useState('');
  const [apiKeyStatus, setApiKeyStatus] = useState<AiApiKeyStatus | null>(null);
  const [savingKey, setSavingKey] = useState(false);
  const [testingKey, setTestingKey] = useState(false);

  useEffect(() => {
    window.api.settings.getDbPath().then(setDbPath).catch(console.error);
    window.api.ai.getApiKeyStatus().then(setApiKeyStatus).catch(console.error);
  }, []);

  const handleSaveApiKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!apiKeyInput.trim()) {
      pushToast('Cole uma chave de API válida do Google AI Studio.', 'warning');
      return;
    }
    setSavingKey(true);
    try {
      const next = await window.api.ai.saveApiKey(apiKeyInput);
      setApiKeyStatus(next);
      setApiKeyInput('');
      pushToast('Chave de API salva com segurança no arquivo .env!', 'success');
    } catch (err) {
      pushToast((err as Error).message, 'error');
    } finally {
      setSavingKey(false);
    }
  };

  const handleClearApiKey = async () => {
    const next = await window.api.ai.clearApiKey();
    setApiKeyStatus(next);
    setApiKeyInput('');
    pushToast('Chave de API removida do arquivo .env.', 'info');
  };

  const handleTestConnection = async () => {
    setTestingKey(true);
    try {
      const res = await window.api.ai.testConnection(settings.aiModel, settings.aiThinkingLevel);
      if (res.ok) {
        pushToast(`Conexão OK (${settings.aiModel}): "${res.reply}"`, 'success');
      } else {
        pushToast(res.error || 'Falha ao testar conexão com o Gemini.', 'error');
      }
    } catch (err) {
      pushToast((err as Error).message, 'error');
    } finally {
      setTestingKey(false);
    }
  };

  const handleBackup = async () => {
    const res = await window.api.settings.backupDatabase();
    if (res.saved) {
      pushToast(`Backup salvo em ${res.path}`, 'success');
    }
  };

  const handleImportLegacy = async () => {
    const res = await window.api.settings.importLegacyFolder();
    if (!res.canceled && res.result) {
      setMigrationReport(res.result);
      await refreshMetadata();
      bumpDataVersion();
      pushToast('Importação concluída!', 'success');
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Configurações & Dados</h1>
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          Ajuste o comportamento do heartbeat, áudio, tema e gerencie seu banco SQLite local.
        </p>
      </div>

      {/* Google AI Studio / Gemini Integration */}
      <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-6 space-y-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-purple-500" />
            Integração IA (Google AI Studio / Gemini)
          </h2>

          {apiKeyStatus?.configured ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Configurada ({apiKeyStatus.maskedKey})
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-500/15 text-amber-600 dark:text-amber-400">
              <KeyRound className="w-3.5 h-3.5" />
              Nenhuma chave configurada
            </span>
          )}
        </div>

        <form onSubmit={(e) => void handleSaveApiKey(e)} className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="password"
            autoComplete="off"
            value={apiKeyInput}
            onChange={(e) => setApiKeyInput(e.target.value)}
            placeholder="Colar chave de API do Google AI Studio"
            className="flex-1 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-purple-500"
          />
          <button
            type="submit"
            disabled={savingKey}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
          >
            <KeyRound className="w-3.5 h-3.5" />
            {savingKey ? 'Salvando...' : 'Salvar Chave'}
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={testingKey}
            onClick={() => void handleTestConnection()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-50 text-xs font-semibold cursor-pointer"
          >
            {testingKey ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5 text-purple-500" />}
            {testingKey ? 'Testando...' : 'Testar Conexão ("oi")'}
          </button>

          {apiKeyStatus?.configured && (
            <button
              type="button"
              onClick={() => void handleClearApiKey()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-500/10 text-xs font-semibold cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Remover Chave
            </button>
          )}
        </div>

        <div className="text-[11px] text-zinc-500 dark:text-zinc-400 space-y-1">
          <p>
            A chave fica salva exclusivamente no arquivo <code className="font-mono">.env</code> local (
            <span className="font-mono break-all">{apiKeyStatus?.envPath || '...'}</span>) e nunca é armazenada no frontend.
          </p>
          <p>
            Chaves de <strong>Nível Gratuito</strong> do Google AI Studio são aceitas nos modelos{' '}
            <code className="font-mono">gemini-4-hydrogen</code> e <code className="font-mono">gemini-3.5-flash-lite</code>.
          </p>
        </div>
      </div>

      {/* Appearance & Heartbeat */}
      <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-6 space-y-5 shadow-sm">
        <h2 className="text-base font-bold flex items-center gap-2">
          <HeartPulse className="w-4 h-4 text-purple-500" />
          Aparência & Heartbeat
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-zinc-500 dark:text-zinc-400 mb-1">Tema Visual</label>
            <select
              value={settings.theme}
              onChange={(e) => void updateSettings({ theme: e.target.value as 'dark' | 'light' })}
              className="w-full rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-sm"
            >
              <option value="dark">Escuro (Padrão)</option>
              <option value="light">Claro</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-zinc-500 dark:text-zinc-400 mb-1">
              Intervalo do Heartbeat (minutos)
            </label>
            <input
              type="number"
              min={1}
              max={30}
              value={settings.heartbeatIntervalMin}
              onChange={(e) =>
                void updateSettings({ heartbeatIntervalMin: Math.max(1, Math.min(30, Number(e.target.value))) })
              }
              className="w-full rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-sm"
            />
            <p className="text-[11px] text-zinc-500 mt-1">
              Salva snapshot no disco a cada {settings.heartbeatIntervalMin} min (e também ao pausar ou editar tarefas).
            </p>
          </div>
        </div>
      </div>

      {/* Audio */}
      <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-6 space-y-4 shadow-sm">
        <h2 className="text-base font-bold flex items-center gap-2">
          <Volume2 className="w-4 h-4 text-purple-500" />
          Sons & Notificações
        </h2>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <label className="inline-flex items-center gap-2 text-sm cursor-pointer">
            <input
              type="checkbox"
              checked={settings.soundEnabled}
              onChange={(e) => void updateSettings({ soundEnabled: e.target.checked })}
              className="rounded text-purple-600"
            />
            Reproduzir alertas sonoros ao finalizar timers
          </label>

          <div className="flex items-center gap-3">
            <span className="text-xs text-zinc-500">Volume: {Math.round(settings.soundVolume * 100)}%</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.soundVolume}
              onChange={(e) => void updateSettings({ soundVolume: Number(e.target.value) })}
              className="accent-purple-600"
            />
          </div>
        </div>

        <div className="space-y-2 pt-1 border-t border-zinc-200 dark:border-zinc-800">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
              Duração máxima do alerta sonoro ao concluir timer
            </label>
            <span className="text-xs font-mono font-semibold text-purple-600 dark:text-purple-400">
              {formatSoundDurationLabel(settings.soundDurationSec ?? 30)}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {SOUND_DURATION_PRESETS.map((opt) => {
              const active = (settings.soundDurationSec ?? 30) === opt.sec;
              return (
                <button
                  key={opt.sec}
                  type="button"
                  onClick={() => void updateSettings({ soundDurationSec: opt.sec })}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                    active
                      ? 'bg-purple-600 text-white border-purple-600'
                      : 'border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}

            <div className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-2.5 py-1">
              <input
                type="number"
                min={0}
                max={3600}
                value={settings.soundDurationSec ?? 30}
                onChange={(e) =>
                  void updateSettings({
                    soundDurationSec: Math.max(0, Math.min(3600, Math.round(Number(e.target.value) || 0))),
                  })
                }
                aria-label="Duração personalizada em segundos"
                className="w-16 bg-transparent text-xs font-mono focus:outline-none"
              />
              <span className="text-[11px] text-zinc-500 dark:text-zinc-400">seg</span>
            </div>
          </div>
          <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
            O som toca em repetição até atingir esse limite (ou até você responder ao pop-up). Use 0s para tocar uma única vez.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => playTimerSound('alert', settings.soundVolume, settings.soundDurationSec ?? 30)}
            className="px-3.5 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-semibold cursor-pointer"
          >
            Testar som de Alerta
          </button>
          <button
            type="button"
            onClick={() => playTimerSound('success', settings.soundVolume, settings.soundDurationSec ?? 30)}
            className="px-3.5 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-semibold cursor-pointer"
          >
            Testar som de Sucesso
          </button>
          <button
            type="button"
            onClick={stopSound}
            className="px-3.5 py-2 rounded-xl border border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-500/10 text-xs font-semibold cursor-pointer"
          >
            Parar som
          </button>
        </div>
      </div>

      {/* Database & Legacy Import */}
      <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-6 space-y-4 shadow-sm">
        <h2 className="text-base font-bold flex items-center gap-2">
          <Database className="w-4 h-4 text-purple-500" />
          Banco de Dados SQLite & Migração Legada
        </h2>

        <div className="rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 p-3 text-xs font-mono break-all">
          {dbPath || 'Carregando...'}
        </div>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => void window.api.settings.openDataFolder()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-semibold cursor-pointer"
          >
            <FolderOpen className="w-4 h-4" />
            Abrir pasta de dados
          </button>

          <button
            type="button"
            onClick={() => void handleBackup()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
          >
            <HardDriveDownload className="w-4 h-4" />
            Fazer Backup (.db)
          </button>

          <button
            type="button"
            onClick={() => void handleImportLegacy()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            Importar pasta CSV legada
          </button>
        </div>

        {migrationReport && (
          <div className="rounded-xl border border-purple-500/30 bg-purple-500/10 p-4 text-xs space-y-1">
            <div className="font-bold text-sm">Resultado da Importação:</div>
            <div>Etiquetas importadas: {migrationReport.labelsImported}</div>
            <div>Projetos importados: {migrationReport.projectsImported}</div>
            <div>Sessões de trabalho importadas: {migrationReport.workSessionsImported}</div>
            <div>Sessões de movimento importadas: {migrationReport.moveSessionsImported}</div>
            <div>Duplicatas ignoradas: {migrationReport.skippedDuplicates}</div>
            {migrationReport.errors.length > 0 && (
              <div className="text-red-400 pt-1">Erros: {migrationReport.errors.join('; ')}</div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

