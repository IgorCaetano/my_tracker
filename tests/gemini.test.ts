import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_AI_PROMPT,
  buildTasksDraftText,
  coerceLevelForModel,
  estimateGeminiCostUsd,
  injectTasksIntoPrompt,
  isLevelSupportedForModel,
  maskApiKey,
} from '../src/shared/ai';
import {
  callGeminiGenerateContent,
  clearApiKey,
  deleteSavedSummary,
  getApiKeyStatus,
  listSavedSummaries,
  parseEnvKey,
  saveApiKey,
  saveSummaryRecord,
  upsertEnvKey,
} from '../src/main/services/gemini';
import type { WorkSession } from '../src/shared/types';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'my-tracker-ai-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('AI shared helpers', () => {
  it('masks API keys showing only first 4 and last 4 chars', () => {
    expect(maskApiKey('AIzaSyD1234567890WXYZ')).toBe('AIza...WXYZ');
    expect(maskApiKey('')).toBeNull();
    expect(maskApiKey(null)).toBeNull();
  });

  it('enforces supported thinking levels per model', () => {
    expect(isLevelSupportedForModel('gemini-4-hydrogen', 'minimal')).toBe(false);
    expect(isLevelSupportedForModel('gemini-4-hydrogen', 'low')).toBe(true);
    expect(isLevelSupportedForModel('gemini-3.5-flash-lite', 'minimal')).toBe(true);

    expect(coerceLevelForModel('gemini-4-hydrogen', 'minimal')).toBe('low');
    expect(coerceLevelForModel('gemini-3.5-flash-lite', 'xhigh')).toBe('minimal');
  });

  it('formats filtered sessions and injects them into prompt template', () => {
    const sessions: WorkSession[] = [
      {
        id: 1,
        activityType: 'Trabalho',
        projectId: 1,
        projectName: 'ETL AWS',
        projectColor: '#8A05BE',
        projectLabels: [],
        startedAt: '2026-12-01T10:00:00.000',
        endedAt: '2026-12-01T11:00:00.000',
        durationMin: 60,
        summary: 'Configurado DAG no Airflow',
        tasks: [],
        recoveredFromCrash: false,
        createdAt: '2026-12-01T11:00:00.000',
        updatedAt: '2026-12-01T11:00:00.000',
      },
      {
        id: 2,
        activityType: 'Trabalho',
        projectId: 1,
        projectName: 'ETL AWS',
        projectColor: '#8A05BE',
        projectLabels: [],
        startedAt: '2026-12-01T12:00:00.000',
        endedAt: '2026-12-01T12:30:00.000',
        durationMin: 30,
        summary: '   ',
        tasks: [],
        recoveredFromCrash: false,
        createdAt: '2026-12-01T12:30:00.000',
        updatedAt: '2026-12-01T12:30:00.000',
      },
    ];

    const draft = buildTasksDraftText(sessions);
    expect(draft).toBe('- [01/12/2026 | ETL AWS] Configurado DAG no Airflow');

    const prompt = injectTasksIntoPrompt(DEFAULT_AI_PROMPT, draft);
    expect(prompt).toContain('- [01/12/2026 | ETL AWS] Configurado DAG no Airflow');
    expect(prompt).not.toContain('{texto_das_tarefas_realizadas}');
  });

  it('calculates estimated cost in USD correctly', () => {
    const cost = estimateGeminiCostUsd('gemini-4-hydrogen', {
      promptTokens: 1_000_000,
      outputTokens: 500_000,
      thoughtsTokens: 500_000,
      totalTokens: 2_000_000,
    });
    expect(cost).toBeCloseTo(1.5 + 7.5, 6);
  });
});

describe('Gemini service & .env persistence', () => {
  it('reads, updates and clears GEMINI_API_KEY in .env preserving other variables', () => {
    const dir = makeTempDir();
    const envPath = path.join(dir, '.env');
    fs.writeFileSync(envPath, 'OTHER_VAR=abc\nGEMINI_API_KEY="AIzaOldKey9999"\n', 'utf-8');
    expect(parseEnvKey(fs.readFileSync(envPath, 'utf-8'))).toBe('AIzaOldKey9999');

    upsertEnvKey(envPath, 'GEMINI_API_KEY', 'AIzaNewKey1234');
    const content = fs.readFileSync(envPath, 'utf-8');
    expect(content).toContain('OTHER_VAR=abc');
    expect(parseEnvKey(content)).toBe('AIzaNewKey1234');

    const status = saveApiKey(dir, 'AIzaSavedKey8888', dir);
    expect(status.configured).toBe(true);
    expect(status.maskedKey).toBe('AIza...8888');

    const cleared = clearApiKey(dir, dir);
    expect(cleared.configured).toBe(false);
    expect(getApiKeyStatus(dir, dir).maskedKey).toBeNull();
  });

  it('calls Gemini REST API, extracts answer skipping thought parts, and handles errors', async () => {
    const mockFetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [
          {
            content: {
              parts: [
                { text: 'internal reasoning...', thought: true },
                { text: '• Entrega concluída com sucesso.' },
              ],
            },
          },
        ],
        usageMetadata: {
          promptTokenCount: 1200,
          candidatesTokenCount: 300,
          thoughtsTokenCount: 100,
          totalTokenCount: 1600,
        },
      }),
    })) as unknown as typeof fetch;

    const res = await callGeminiGenerateContent({
      apiKey: 'AIzaTestKey1234',
      model: 'gemini-4-hydrogen',
      thinkingLevel: 'low',
      promptText: 'oi',
      fetchImpl: mockFetch,
    });

    expect(res.text).toBe('• Entrega concluída com sucesso.');
    expect(res.usage.totalTokens).toBe(1600);
    expect(res.estimatedCostUsd).toBeGreaterThan(0);

    await expect(
      callGeminiGenerateContent({
        apiKey: 'AIzaTestKey1234',
        model: 'gemini-4-hydrogen',
        thinkingLevel: 'minimal',
        promptText: 'oi',
        fetchImpl: mockFetch,
      })
    ).rejects.toThrow(/minimal/i);

    const errFetch = vi.fn(async () => ({
      ok: false,
      status: 401,
      json: async () => ({ error: { message: 'API key not valid' } }),
    })) as unknown as typeof fetch;

    await expect(
      callGeminiGenerateContent({
        apiKey: 'AIzaInvalidKey',
        model: 'gemini-3.5-flash-lite',
        thinkingLevel: 'minimal',
        promptText: 'oi',
        fetchImpl: errFetch,
      })
    ).rejects.toThrow(/HTTP 401/);
  });

  it('saves, lists, and deletes internal summary records', () => {
    const dir = makeTempDir();
    const rec = saveSummaryRecord(dir, {
      model: 'gemini-4-hydrogen',
      thinkingLevel: 'low',
      filterDescription: 'Dezembro/2026',
      sessionCount: 4,
      responseText: '- Item 1\n- Item 2',
      usage: { promptTokens: 100, outputTokens: 50, thoughtsTokens: 20, totalTokens: 170 },
      estimatedCostUsd: 0.000675,
    });

    expect(fs.existsSync(rec.filePath)).toBe(true);
    const list = listSavedSummaries(dir);
    expect(list).toHaveLength(1);
    expect(list[0].responseText).toBe('- Item 1\n- Item 2');

    deleteSavedSummary(dir, rec.id);
    expect(listSavedSummaries(dir)).toHaveLength(0);
    expect(fs.existsSync(rec.filePath)).toBe(false);
  });
});

