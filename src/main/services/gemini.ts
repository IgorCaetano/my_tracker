import fs from 'node:fs';
import path from 'node:path';
import type {
  AiApiKeyStatus,
  AiGenerateRequest,
  AiGenerateResponse,
  AiModelId,
  AiSummaryRecord,
  AiThinkingLevel,
  AiTokenUsage,
} from '../../shared/types';
import {
  AI_MODELS,
  estimateGeminiCostUsd,
  isLevelSupportedForModel,
  maskApiKey,
} from '../../shared/ai';
import { formatDateTimeBR, pad2, toLocalIsoString } from '../../shared/datetime';

const ENV_KEY_NAME = 'GEMINI_API_KEY';

export function parseEnvKey(content: string, keyName = ENV_KEY_NAME): string | null {
  const lines = content.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;
    const k = line.slice(0, eqIndex).trim();
    if (k !== keyName) continue;
    let val = line.slice(eqIndex + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"') && val.length >= 2) ||
      (val.startsWith("'") && val.endsWith("'") && val.length >= 2)
    ) {
      val = val.slice(1, -1).trim();
    }
    return val.length > 0 ? val : null;
  }
  return null;
}

export function upsertEnvKey(filePath: string, keyName: string, value: string | null): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  let lines: string[] = [];
  if (fs.existsSync(filePath)) {
    lines = fs.readFileSync(filePath, 'utf-8').split(/\r?\n/);
  }

  let updated = false;
  const nextLines: string[] = [];

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    const eqIdx = trimmed.indexOf('=');
    const isTarget = !trimmed.startsWith('#') && eqIdx > 0 && trimmed.slice(0, eqIdx).trim() === keyName;
    if (isTarget) {
      if (value && value.trim()) {
        nextLines.push(`${keyName}=${value.trim()}`);
      }
      updated = true;
    } else {
      nextLines.push(rawLine);
    }
  }

  if (!updated && value && value.trim()) {
    if (nextLines.length > 0 && nextLines[nextLines.length - 1] !== '') {
      nextLines.push('');
    }
    nextLines.push(`${keyName}=${value.trim()}`);
  }

  const finalText = nextLines.join('\n').replace(/\n+$/, '\n');
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, finalText, 'utf-8');
  fs.renameSync(tmpPath, filePath);
}

export function resolveEnvPaths(userDataDir: string, cwdDir?: string): { primary: string; fallback: string | null } {
  const primary = path.join(userDataDir, '.env');
  const cwd = cwdDir ?? process.cwd();
  const fallbackCandidate = path.join(cwd, '.env');
  const fallback = path.resolve(fallbackCandidate) !== path.resolve(primary) ? fallbackCandidate : null;
  return { primary, fallback };
}

export function getStoredApiKey(userDataDir: string, cwdDir?: string): { key: string | null; envPath: string } {
  const { primary, fallback } = resolveEnvPaths(userDataDir, cwdDir);

  if (fs.existsSync(primary)) {
    const parsed = parseEnvKey(fs.readFileSync(primary, 'utf-8'));
    if (parsed) return { key: parsed, envPath: primary };
  }

  if (fallback && fs.existsSync(fallback)) {
    const parsed = parseEnvKey(fs.readFileSync(fallback, 'utf-8'));
    if (parsed) return { key: parsed, envPath: fallback };
  }

  return { key: null, envPath: primary };
}

export function getApiKeyStatus(userDataDir: string, cwdDir?: string): AiApiKeyStatus {
  const { key, envPath } = getStoredApiKey(userDataDir, cwdDir);
  return {
    configured: Boolean(key),
    maskedKey: maskApiKey(key),
    envPath,
  };
}

export function saveApiKey(userDataDir: string, apiKey: string, cwdDir?: string): AiApiKeyStatus {
  const clean = apiKey.trim();
  if (!clean) {
    throw new Error('Cole uma chave de API válida do Google AI Studio.');
  }
  const { primary, fallback } = resolveEnvPaths(userDataDir, cwdDir);
  upsertEnvKey(primary, ENV_KEY_NAME, clean);
  if (fallback && fs.existsSync(fallback)) {
    upsertEnvKey(fallback, ENV_KEY_NAME, clean);
  }
  return getApiKeyStatus(userDataDir, cwdDir);
}

export function clearApiKey(userDataDir: string, cwdDir?: string): AiApiKeyStatus {
  const { primary, fallback } = resolveEnvPaths(userDataDir, cwdDir);
  if (fs.existsSync(primary)) {
    upsertEnvKey(primary, ENV_KEY_NAME, null);
  }
  if (fallback && fs.existsSync(fallback)) {
    upsertEnvKey(fallback, ENV_KEY_NAME, null);
  }
  return getApiKeyStatus(userDataDir, cwdDir);
}

interface GeminiPart {
  text?: string;
  thought?: boolean;
}

interface GeminiCandidate {
  content?: {
    parts?: GeminiPart[];
  };
  finishReason?: string;
}

interface GeminiApiSuccessBody {
  candidates?: GeminiCandidate[];
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    thoughtsTokenCount?: number;
    totalTokenCount?: number;
  };
}

interface GeminiApiErrorBody {
  error?: {
    code?: number;
    message?: string;
    status?: string;
  };
}

export async function callGeminiGenerateContent(params: {
  apiKey: string;
  model: AiModelId;
  thinkingLevel: AiThinkingLevel;
  promptText: string;
  fetchImpl?: typeof fetch;
}): Promise<{
  text: string;
  usage: AiTokenUsage;
  estimatedCostUsd: number;
}> {
  const { apiKey, model, thinkingLevel, promptText } = params;
  const fetchFn = params.fetchImpl ?? fetch;

  if (!apiKey.trim()) {
    throw new Error('Configure a chave de API do Google AI Studio na página de Configurações.');
  }

  if (!AI_MODELS[model]) {
    throw new Error(`Modelo "${model}" não suportado.`);
  }

  if (!isLevelSupportedForModel(model, thinkingLevel)) {
    throw new Error(
      `O nível de raciocínio "${thinkingLevel}" não é suportado pelo modelo ${AI_MODELS[model].label}.`
    );
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 90_000);

  let response: Response;
  try {
    response = await fetchFn(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey.trim(),
      },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [{ text: promptText }],
          },
        ],
        generationConfig: {
          thinkingConfig: {
            thinkingLevel,
          },
        },
      }),
      signal: controller.signal,
    });
  } catch (err) {
    if ((err as Error).name === 'AbortError') {
      throw new Error('Tempo limite excedido ao aguardar resposta da API do Gemini (90s).');
    }
    throw new Error(`Falha de conexão com a API do Google AI Studio: ${(err as Error).message}`);
  } finally {
    clearTimeout(timeoutId);
  }

  let jsonBody: unknown = null;
  try {
    jsonBody = await response.json();
  } catch {
    jsonBody = null;
  }

  if (!response.ok) {
    const apiErr = (jsonBody as GeminiApiErrorBody | null)?.error;
    const detail = apiErr?.message ? ` (${apiErr.message})` : '';
    const status = response.status;

    const err = new Error(
      status === 401 || status === 403
        ? `Chave de API inválida ou sem permissão no Google AI Studio (HTTP ${status})${detail}`
        : status === 429
        ? `Limite de cota/requisições atingido na API do Gemini (HTTP 429)${detail}`
        : status === 404
        ? `Modelo "${model}" não encontrado ou indisponível para sua chave (HTTP 404)${detail}`
        : status === 400
        ? `Requisição inválida para o Gemini (HTTP 400)${detail}`
        : `Erro na API do Gemini (HTTP ${status})${detail}`
    ) as Error & { statusCode?: number };
    err.statusCode = status;
    throw err;
  }

  const data = (jsonBody ?? {}) as GeminiApiSuccessBody;
  const candidate = data.candidates?.[0];
  const parts = candidate?.content?.parts ?? [];
  const answerText = parts
    .filter((p) => p.thought !== true && typeof p.text === 'string')
    .map((p) => p.text ?? '')
    .join('')
    .trim();

  if (!answerText) {
    const reason = candidate?.finishReason ? ` (motivo: ${candidate.finishReason})` : '';
    throw new Error(`O modelo retornou uma resposta vazia${reason}.`);
  }

  const promptTokens = Number(data.usageMetadata?.promptTokenCount ?? 0);
  const outputTokens = Number(data.usageMetadata?.candidatesTokenCount ?? 0);
  const thoughtsTokens = Number(data.usageMetadata?.thoughtsTokenCount ?? 0);
  const totalTokens = Number(
    data.usageMetadata?.totalTokenCount ?? promptTokens + outputTokens + thoughtsTokens
  );

  const usage: AiTokenUsage = {
    promptTokens,
    outputTokens,
    thoughtsTokens,
    totalTokens,
  };

  return {
    text: answerText,
    usage,
    estimatedCostUsd: estimateGeminiCostUsd(model, usage),
  };
}

// =========================================================
// Saved Summaries Persistence (<userData>/ai_summaries)
// =========================================================
export function getSummariesDir(userDataDir: string): string {
  return path.join(userDataDir, 'ai_summaries');
}

function getSummariesIndexPath(userDataDir: string): string {
  return path.join(getSummariesDir(userDataDir), 'index.json');
}

export function listSavedSummaries(userDataDir: string): AiSummaryRecord[] {
  const idxPath = getSummariesIndexPath(userDataDir);
  if (!fs.existsSync(idxPath)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(idxPath, 'utf-8')) as AiSummaryRecord[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveSummaryRecord(
  userDataDir: string,
  payload: {
    model: AiModelId;
    thinkingLevel: AiThinkingLevel;
    filterDescription: string;
    sessionCount: number;
    responseText: string;
    usage: AiTokenUsage;
    estimatedCostUsd: number;
  }
): AiSummaryRecord {
  const dir = getSummariesDir(userDataDir);
  fs.mkdirSync(dir, { recursive: true });

  const now = new Date();
  const createdAt = toLocalIsoString(now);
  const id = `${now.getTime()}-${Math.random().toString(36).slice(2, 7)}`;
  const stamp = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}_${pad2(
    now.getHours()
  )}-${pad2(now.getMinutes())}-${pad2(now.getSeconds())}`;
  const filePath = path.join(dir, `resumo_${stamp}_${id.slice(-5)}.md`);

  const mdContent = [
    `# Resumo Executivo com IA`,
    ``,
    `- **Data:** ${formatDateTimeBR(createdAt)}`,
    `- **Modelo:** ${payload.model} (nível \`${payload.thinkingLevel}\`)`,
    `- **Filtro:** ${payload.filterDescription || 'Todos os registros'}`,
    `- **Cargas analisadas:** ${payload.sessionCount}`,
    `- **Tokens:** ${payload.usage.totalTokens} (entrada: ${payload.usage.promptTokens}, saída: ${payload.usage.outputTokens}, raciocínio: ${payload.usage.thoughtsTokens})`,
    `- **Custo estimado (tier pago):** US$ ${payload.estimatedCostUsd.toFixed(6)}`,
    ``,
    `---`,
    ``,
    payload.responseText,
    ``,
  ].join('\n');

  fs.writeFileSync(filePath, mdContent, 'utf-8');

  const record: AiSummaryRecord = {
    id,
    createdAt,
    model: payload.model,
    thinkingLevel: payload.thinkingLevel,
    filterDescription: payload.filterDescription,
    sessionCount: payload.sessionCount,
    responseText: payload.responseText,
    usage: payload.usage,
    estimatedCostUsd: payload.estimatedCostUsd,
    filePath,
  };

  const existing = listSavedSummaries(userDataDir);
  const updated = [record, ...existing];
  const idxPath = getSummariesIndexPath(userDataDir);
  const tmpPath = `${idxPath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(updated, null, 2), 'utf-8');
  fs.renameSync(tmpPath, idxPath);

  return record;
}

export function deleteSavedSummary(userDataDir: string, id: string): void {
  const existing = listSavedSummaries(userDataDir);
  const target = existing.find((r) => r.id === id);
  if (target?.filePath && fs.existsSync(target.filePath)) {
    try {
      fs.unlinkSync(target.filePath);
    } catch {
      // ignore file removal error
    }
  }
  const filtered = existing.filter((r) => r.id !== id);
  const idxPath = getSummariesIndexPath(userDataDir);
  fs.mkdirSync(path.dirname(idxPath), { recursive: true });
  const tmpPath = `${idxPath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(filtered, null, 2), 'utf-8');
  fs.renameSync(tmpPath, idxPath);
}

export async function generateAndSaveSummary(
  userDataDir: string,
  req: AiGenerateRequest,
  cwdDir?: string
): Promise<AiGenerateResponse> {
  const { key } = getStoredApiKey(userDataDir, cwdDir);
  if (!key) {
    return {
      ok: false,
      error: 'Configure a chave de API do Google AI Studio na página de Configurações.',
    };
  }

  try {
    const result = await callGeminiGenerateContent({
      apiKey: key,
      model: req.model,
      thinkingLevel: req.thinkingLevel,
      promptText: req.promptText,
    });

    const record = saveSummaryRecord(userDataDir, {
      model: req.model,
      thinkingLevel: req.thinkingLevel,
      filterDescription: req.filterDescription,
      sessionCount: req.sessionCount,
      responseText: result.text,
      usage: result.usage,
      estimatedCostUsd: result.estimatedCostUsd,
    });

    return { ok: true, record };
  } catch (err) {
    const typed = err as Error & { statusCode?: number };
    return {
      ok: false,
      error: typed.message || 'Erro desconhecido ao chamar a API do Gemini.',
      statusCode: typed.statusCode,
    };
  }
}

