import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FolderOpen,
  History,
  KeyRound,
  Loader2,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AiApiKeyStatus,
  AiModelId,
  AiSummaryRecord,
  AiThinkingLevel,
  HistoryFilter,
  WorkSession,
} from '../../../shared/types';
import {
  AI_MODELS,
  DEFAULT_AI_PROMPT,
  THINKING_LEVEL_LABELS,
  buildTasksDraftText,
  coerceLevelForModel,
  injectTasksIntoPrompt,
} from '../../../shared/ai';
import { formatDateTimeBR, formatDurationCompact } from '../../../shared/datetime';
import { useAppStore } from '../stores/AppStoreContext';
import { createDefaultFilter, describeFilter, FilterBar } from '../components/common/FilterBar';

export const AiSummaryPage: React.FC = () => {
  const {
    projects,
    labels,
    settings,
    dataVersion,
    updateSettings,
    setActivePage,
    pushToast,
  } = useAppStore();

  const [apiKeyStatus, setApiKeyStatus] = useState<AiApiKeyStatus | null>(null);
  const [promptExpanded, setPromptExpanded] = useState(false);
  const [promptDraft, setPromptDraft] = useState(settings.aiPrompt || DEFAULT_AI_PROMPT);

  const [filter, setFilter] = useState<HistoryFilter>(() => ({
    ...createDefaultFilter('month'),
    activityTypes: ['Trabalho'],
  }));
  const [filteredSessions, setFilteredSessions] = useState<WorkSession[]>([]);
  const [showSessionsPreview, setShowSessionsPreview] = useState(false);

  // Confirm modal state
  const [confirmModalOpen, setConfirmModalOpen] = useState(false);
  const [finalPromptToSend, setFinalPromptToSend] = useState('');

  // Generation & Results state
  const [generating, setGenerating] = useState(false);
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [currentResult, setCurrentResult] = useState<AiSummaryRecord | null>(null);
  const [savedSummaries, setSavedSummaries] = useState<AiSummaryRecord[]>([]);

  useEffect(() => {
    setPromptDraft(settings.aiPrompt || DEFAULT_AI_PROMPT);
  }, [settings.aiPrompt]);

  useEffect(() => {
    window.api.ai.getApiKeyStatus().then(setApiKeyStatus).catch(console.error);
    window.api.ai
      .listSavedSummaries()
      .then((list) => {
        setSavedSummaries(list);
        if (list.length > 0 && !currentResult) {
          setCurrentResult(list[0]);
        }
      })
      .catch(console.error);
  }, []);

  useEffect(() => {
    let active = true;
    const effectiveFilter: HistoryFilter = {
      ...filter,
      activityTypes: ['Trabalho'],
    };
    window.api.sessions
      .list(effectiveFilter)
      .then((list) => {
        if (active) setFilteredSessions(list);
      })
      .catch(console.error);
    return () => {
      active = false;
    };
  }, [filter, dataVersion]);

  const annotatedSessions = useMemo(
    () => filteredSessions.filter((s) => s.summary && s.summary.trim().length > 0),
    [filteredSessions]
  );

  const totalFilteredMinutes = useMemo(
    () => annotatedSessions.reduce((acc, s) => acc + s.durationMin, 0),
    [annotatedSessions]
  );

  const selectedModel = settings.aiModel || 'gemini-4-hydrogen';
  const modelInfo = AI_MODELS[selectedModel] ?? AI_MODELS['gemini-4-hydrogen'];
  const selectedLevel = coerceLevelForModel(selectedModel, settings.aiThinkingLevel || 'low');

  const handleModelChange = (nextModel: AiModelId) => {
    const coercedLevel = coerceLevelForModel(nextModel, selectedLevel);
    void updateSettings({
      aiModel: nextModel,
      aiThinkingLevel: coercedLevel,
    });
  };

  const handleLevelChange = (nextLevel: AiThinkingLevel) => {
    void updateSettings({ aiThinkingLevel: nextLevel });
  };

  const handleSavePrompt = async () => {
    await updateSettings({ aiPrompt: promptDraft });
    pushToast('Prompt salvo como padrão atual!', 'success');
  };

  const handleResetPrompt = async () => {
    setPromptDraft(DEFAULT_AI_PROMPT);
    await updateSettings({ aiPrompt: DEFAULT_AI_PROMPT });
    pushToast('Prompt restaurado para o modelo padrão.', 'info');
  };

  const handleClickSummarize = () => {
    if (!apiKeyStatus?.configured) {
      pushToast('Configure a chave de API do Google AI Studio na página de Configurações', 'warning');
      return;
    }
    if (annotatedSessions.length === 0) {
      pushToast('Nenhuma carga de trabalho com anotações encontrada para os filtros atuais.', 'warning');
      return;
    }

    const tasksText = buildTasksDraftText(annotatedSessions);
    const composed = injectTasksIntoPrompt(promptDraft, tasksText);
    setFinalPromptToSend(composed);
    setConfirmModalOpen(true);
  };

  const handleConfirmSend = async () => {
    setConfirmModalOpen(false);
    setGenerating(true);
    setGenerationError(null);

    if (promptDraft !== settings.aiPrompt) {
      await updateSettings({ aiPrompt: promptDraft });
    }

    const filterDesc = describeFilter({ ...filter, activityTypes: ['Trabalho'] }, projects, labels);

    try {
      const res = await window.api.ai.generateSummary({
        model: selectedModel,
        thinkingLevel: selectedLevel,
        promptText: finalPromptToSend,
        filterDescription: filterDesc,
        sessionCount: annotatedSessions.length,
      });

      if (res.ok) {
        setCurrentResult(res.record);
        const list = await window.api.ai.listSavedSummaries();
        setSavedSummaries(list);
        pushToast('Resumo gerado e salvo com sucesso!', 'success');
      } else {
        setGenerationError(res.error);
        pushToast(res.error, 'error');
      }
    } catch (err) {
      const msg = (err as Error).message || 'Erro inesperado ao chamar o Gemini.';
      setGenerationError(msg);
      pushToast(msg, 'error');
    } finally {
      setGenerating(false);
    }
  };

  const handleCopyResult = async () => {
    if (!currentResult) return;
    await navigator.clipboard.writeText(currentResult.responseText);
    pushToast('Resumo copiado para a área de transferência!', 'success');
  };

  const handleExportResult = async () => {
    if (!currentResult) return;
    const res = await window.api.ai.exportSummaryTxt(currentResult.responseText);
    if (res.saved) {
      pushToast('Resumo exportado com sucesso!', 'success');
    }
  };

  const handleDeleteSaved = async (id: string) => {
    await window.api.ai.deleteSavedSummary(id);
    const list = await window.api.ai.listSavedSummaries();
    setSavedSummaries(list);
    if (currentResult?.id === id) {
      setCurrentResult(list[0] ?? null);
    }
    pushToast('Resumo removido do histórico.', 'info');
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
          <Sparkles className="w-6 h-6 text-purple-500" />
          Resumo com IA
        </h1>
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          Consolide suas anotações de carga de trabalho em relatórios executivos usando Google AI Studio (Gemini).
        </p>
      </div>

      {/* Missing API Key Banner */}
      {apiKeyStatus && !apiKeyStatus.configured && (
        <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0" />
            <span className="text-sm font-medium">
              Configure a chave de API do Google AI Studio na página de Configurações
            </span>
          </div>
          <button
            type="button"
            onClick={() => setActivePage('settings')}
            className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold cursor-pointer"
          >
            Ir para Configurações
          </button>
        </div>
      )}

      {/* Top Bar: Model, Thinking Level, Masked API Key */}
      <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 shadow-sm">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-zinc-500 dark:text-zinc-400 mb-1">
              Modelo Gemini
            </label>
            <select
              value={selectedModel}
              onChange={(e) => handleModelChange(e.target.value as AiModelId)}
              className="w-full rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-purple-500"
            >
              {Object.values(AI_MODELS).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label} ({m.id})
                </option>
              ))}
            </select>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1">{modelInfo.description}</p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-zinc-500 dark:text-zinc-400 mb-1">
              Nível de Raciocínio
            </label>
            <select
              value={selectedLevel}
              onChange={(e) => handleLevelChange(e.target.value as AiThinkingLevel)}
              className="w-full rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-purple-500"
            >
              {modelInfo.supportedLevels.map((lvl) => (
                <option key={lvl} value={lvl}>
                  {THINKING_LEVEL_LABELS[lvl]}
                </option>
              ))}
            </select>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1">
              {selectedModel === 'gemini-4-hydrogen'
                ? 'O nível minimal não é suportado no Gemini 4 Hydrogen.'
                : 'Nível minimal habilitado para máxima velocidade.'}
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-zinc-500 dark:text-zinc-400 mb-1">
              Chave de API (Google AI Studio)
            </label>
            <div className="flex items-center gap-2">
              <div className="flex-1 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-sm font-mono flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-purple-500 shrink-0" />
                <span className={apiKeyStatus?.configured ? '' : 'text-amber-500 font-sans text-xs font-semibold'}>
                  {apiKeyStatus?.configured ? apiKeyStatus.maskedKey : 'Não configurada'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setActivePage('settings')}
                className="px-3 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-semibold cursor-pointer"
              >
                Editar
              </button>
            </div>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1">
              Lida de <code className="font-mono">.env</code> no backend (aceita Nível Gratuito).
            </p>
          </div>
        </div>
      </div>

      {/* Collapsible Prompt Editor (Hidden by Default) */}
      <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-sm overflow-hidden">
        <button
          type="button"
          onClick={() => setPromptExpanded((v) => !v)}
          className="w-full px-5 py-3.5 flex items-center justify-between text-left hover:bg-zinc-50 dark:hover:bg-zinc-800/50 transition-colors cursor-pointer"
        >
          <div>
            <span className="text-sm font-bold">Prompt de Envio para o LLM</span>
            <span className="ml-2 text-xs text-zinc-500 dark:text-zinc-400">
              (oculto por padrão — clique para visualizar ou editar)
            </span>
          </div>
          {promptExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>

        {promptExpanded && (
          <div className="p-5 pt-2 border-t border-zinc-200 dark:border-zinc-800 space-y-3">
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Use o placeholder <code className="font-mono text-purple-500">{'{texto_das_tarefas_realizadas}'}</code>{' '}
              no local onde as anotações filtradas devem ser inseridas. O último estado editado fica salvo automaticamente.
            </p>
            <textarea
              rows={14}
              value={promptDraft}
              onChange={(e) => setPromptDraft(e.target.value)}
              className="w-full rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 p-3.5 text-xs font-mono leading-relaxed focus:outline-none focus:ring-2 focus:ring-purple-500"
            />
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => void handleResetPrompt()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-semibold cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Restaurar padrão
              </button>
              <button
                type="button"
                onClick={() => void handleSavePrompt()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                Salvar prompt
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Filters + Action Button */}
      <FilterBar
        filter={filter}
        onChange={setFilter}
        projects={projects}
        labels={labels}
        showActivityFilter={false}
      />

      <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-sm font-bold">
            {annotatedSessions.length} carga(s) de trabalho com anotações no filtro atual
          </div>
          <div className="text-xs text-zinc-500 dark:text-zinc-400">
            Total acumulado: {formatDurationCompact(totalFilteredMinutes)} •{' '}
            <button
              type="button"
              onClick={() => setShowSessionsPreview((v) => !v)}
              className="text-purple-600 dark:text-purple-400 hover:underline cursor-pointer"
            >
              {showSessionsPreview ? 'Ocultar anotações filtradas' : 'Visualizar anotações filtradas'}
            </button>
          </div>
        </div>

        <button
          type="button"
          disabled={generating}
          onClick={handleClickSummarize}
          className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white font-bold text-sm shadow-lg cursor-pointer"
        >
          {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
          Resumir tarefas realizadas
        </button>
      </div>

      {showSessionsPreview && (
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-2 max-h-64 overflow-y-auto">
          {annotatedSessions.length === 0 ? (
            <div className="text-xs text-zinc-400 italic text-center py-4">
              Nenhuma anotação encontrada para este período/filtro.
            </div>
          ) : (
            annotatedSessions.map((s) => (
              <div
                key={s.id}
                className="text-xs rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 p-3 space-y-1"
              >
                <div className="font-semibold flex items-center justify-between">
                  <span>{s.projectName ?? 'Sem Projeto'}</span>
                  <span className="font-mono text-zinc-500">{formatDateTimeBR(s.startedAt)}</span>
                </div>
                <p className="text-zinc-600 dark:text-zinc-300 whitespace-pre-wrap">{s.summary}</p>
              </div>
            ))
          )}
        </div>
      )}

      {/* Result & Loading Area */}
      <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-6 shadow-sm space-y-4 min-h-[220px]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold">Resposta do Gemini</h2>
          {currentResult && !generating && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopyResult()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-semibold cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                Copiar
              </button>
              <button
                type="button"
                onClick={() => void handleExportResult()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-semibold cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Exportar
              </button>
              <button
                type="button"
                onClick={() => void window.api.ai.openSummariesFolder()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-semibold cursor-pointer"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                Pasta salva
              </button>
            </div>
          )}
        </div>

        {generating ? (
          <div className="py-16 flex flex-col items-center justify-center gap-3 text-center">
            <Loader2 className="w-10 h-10 text-purple-500 animate-spin" />
            <div className="text-sm font-semibold">
              Gerando resumo com {modelInfo.label} (nível {selectedLevel})...
            </div>
            <div className="text-xs text-zinc-500 dark:text-zinc-400">
              Aguardando resposta da API do Google AI Studio
            </div>
          </div>
        ) : generationError ? (
          <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-600 dark:text-red-400">
            <strong>Erro na chamada ao Gemini:</strong> {generationError}
          </div>
        ) : currentResult ? (
          <>
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/70 p-5 text-sm leading-relaxed whitespace-pre-wrap">
              {currentResult.responseText}
            </div>

            {/* Usage & Cost Footer */}
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/50 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-zinc-600 dark:text-zinc-400">
              <div className="flex flex-wrap items-center gap-3">
                <span>
                  <strong>Modelo:</strong> {currentResult.model} ({currentResult.thinkingLevel})
                </span>
                <span>
                  <strong>Tokens:</strong> {currentResult.usage.totalTokens} (entrada: {currentResult.usage.promptTokens}{' '}
                  • saída: {currentResult.usage.outputTokens}
                  {currentResult.usage.thoughtsTokens > 0 ? ` • raciocínio: ${currentResult.usage.thoughtsTokens}` : ''})
                </span>
              </div>
              <div className="font-semibold text-purple-600 dark:text-purple-400">
                Custo estimado (tier pago): US$ {currentResult.estimatedCostUsd.toFixed(6)} • Nível Gratuito: US$ 0,00
              </div>
            </div>

            <div className="text-[11px] text-zinc-500 dark:text-zinc-400 font-mono truncate">
              Salvo internamente em: {currentResult.filePath}
            </div>
          </>
        ) : (
          <div className="py-12 text-center text-sm text-zinc-400 italic">
            Filtre as cargas de trabalho acima e clique em "Resumir tarefas realizadas" para gerar seu relatório.
          </div>
        )}
      </div>

      {/* Saved Summaries History */}
      {savedSummaries.length > 0 && (
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 shadow-sm space-y-3">
          <h3 className="text-sm font-bold flex items-center gap-2">
            <History className="w-4 h-4 text-purple-500" />
            Resumos Salvos Internamente ({savedSummaries.length})
          </h3>
          <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
            {savedSummaries.map((item) => {
              const active = currentResult?.id === item.id;
              return (
                <div
                  key={item.id}
                  className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-xs transition-colors ${
                    active
                      ? 'border-purple-500 bg-purple-500/10'
                      : 'border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-800/60'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setGenerationError(null);
                      setCurrentResult(item);
                    }}
                    className="flex-1 text-left min-w-0 cursor-pointer"
                  >
                    <div className="font-semibold truncate">
                      {formatDateTimeBR(item.createdAt)} — {item.model} ({item.thinkingLevel})
                    </div>
                    <div className="text-zinc-500 dark:text-zinc-400 truncate">
                      {item.filterDescription} • {item.sessionCount} carga(s) • US$ {item.estimatedCostUsd.toFixed(6)}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteSaved(item.id)}
                    className="p-1.5 rounded-lg text-zinc-400 hover:text-red-500 hover:bg-red-500/10 cursor-pointer"
                    title="Excluir resumo salvo"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Confirmation Pop-up with full editable prompt */}
      {confirmModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-3xl rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold">Revisar Texto Enviado ao Gemini</h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Modelo: <strong>{modelInfo.label}</strong> • Nível: <strong>{selectedLevel}</strong> •{' '}
                  {annotatedSessions.length} carga(s) injetada(s)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConfirmModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-3 overflow-y-auto flex-1">
              <textarea
                rows={18}
                value={finalPromptToSend}
                onChange={(e) => setFinalPromptToSend(e.target.value)}
                className="w-full rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 p-3.5 text-xs font-mono leading-relaxed focus:outline-none focus:ring-2 focus:ring-purple-500"
              />
              <div className="text-xs text-zinc-500 dark:text-zinc-400 flex justify-between">
                <span>Você pode editar o texto livremente antes de confirmar o envio.</span>
                <span>{finalPromptToSend.length} caracteres</span>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-zinc-200 dark:border-zinc-800 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 text-sm font-medium cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmSend()}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-sm font-semibold cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                Confirmar e Enviar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

