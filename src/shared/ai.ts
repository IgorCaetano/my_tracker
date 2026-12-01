import type { AiModelId, AiThinkingLevel, AiTokenUsage, WorkSession } from './types';
import { formatDateBR } from './datetime';

export interface AiModelInfo {
  id: AiModelId;
  label: string;
  description: string;
  supportedLevels: AiThinkingLevel[];
  defaultLevel: AiThinkingLevel;
  inputPricePer1M: number;
  outputPricePer1M: number;
  freeTierSupported: boolean;
}

export const AI_MODELS: Record<AiModelId, AiModelInfo> = {
  'gemini-4-hydrogen': {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen',
    description: 'Equilíbrio ideal entre qualidade executiva, velocidade e raciocínio.',
    supportedLevels: ['low', 'medium', 'high', 'xhigh'],
    defaultLevel: 'low',
    inputPricePer1M: 1.5,
    outputPricePer1M: 7.5,
    freeTierSupported: true,
  },
  'gemini-3.5-flash-lite': {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash-Lite',
    description: 'Modelo ultra rápido e econômico, ideal para resumos diretos.',
    supportedLevels: ['minimal', 'low', 'medium', 'high'],
    defaultLevel: 'minimal',
    inputPricePer1M: 0.3,
    outputPricePer1M: 2.5,
    freeTierSupported: true,
  },
};

export const THINKING_LEVEL_LABELS: Record<AiThinkingLevel, string> = {
  minimal: 'Minimal (Quase zero raciocínio)',
  low: 'Low (Rápido / Baixo custo)',
  medium: 'Medium (Equilibrado)',
  high: 'High (Raciocínio profundo)',
  xhigh: 'XHigh (Máximo)',
};

export const DEFAULT_AI_PROMPT = `# PAPEL E OBJETIVO
Você é um assistente de comunicação executiva especializado em traduzir registros operacionais e rascunhos técnicos em relatórios concisos, claros e profissionais para gestores e lideranças.
Sua tarefa é analisar uma lista bruta de tarefas realizadas e consolidá-la em bullet points objetivos, cobrindo todo o trabalho feito sem perder nenhum item relevante.

# DIRETRIZES DE LINGUAGEM E NÍVEL TÉCNICO
- **Tom:** Profissional, claro, detalhado na medida certa e orientado a valor/entrega.
- **Nível técnico:** Superficial/alto nível. Cite apenas ferramentas, sistemas, plataformas e ambientes envolvidos (ex.: APIs, banco de dados, filas, painéis, ambientes de homologação/produção) quando fizer sentido para o contexto. Evite jargões excessivos, detalhes de implementação, nomes de funções/variáveis ou explicações internas profundas.
- **Fidelidade:** Baseie-se estritamente nas tarefas fornecidas. Não invente métricas, prazos ou resultados que não estejam no texto. Se algo estiver ambíguo no rascunho, redija com cautela sem criar suposições falsas.

# O QUE IDENTIFICAR E CONSOLIDAR
Ao ler o conjunto de tarefas, agrupe e sintetize de forma que fique claro:
1. **Áreas, ambientes e plataformas:** quais frentes, sistemas, ferramentas ou ambientes foram utilizados, impactados ou aprimorados.
2. **Entregas e objetivos alcançados:** o que foi concluído ou destravado na prática.
3. **Melhorias consideradas / ganhos:** estabilidade, automação, organização, confiabilidade, ganho de tempo, clareza de dados ou prevenção de problemas (quando presentes ou implícitas no rascunho).

# FORMATO DE SAÍDA
- Organize por **frentes/áreas ou temas principais** (apenas se houver mais de um tema claro; se forem poucas tarefas, use uma lista direta).
- Cada item deve ser um **bullet point conciso**, mas informativo o suficiente para o gestor entender *o que* foi feito, *onde/com qual ferramenta* e *qual o resultado/melhoria*.
- Evite parágrafos longos. Priorize frases diretas e fáceis de ler em poucos segundos.
- Ao final, inclua uma seção curta **"Pontos de atenção / Próximos passos"** *apenas* se houver pendências, bloqueios ou encaminhamentos mencionados no rascunho.

# RASCUNHO DE TAREFAS
{texto_das_tarefas_realizadas}`;

export function maskApiKey(key: string | null | undefined): string | null {
  const clean = (key ?? '').trim();
  if (!clean) return null;
  if (clean.length >= 8) {
    return `${clean.slice(0, 4)}...${clean.slice(-4)}`;
  }
  return `${clean.slice(0, 2)}...`;
}

export function isLevelSupportedForModel(model: AiModelId, level: AiThinkingLevel): boolean {
  const info = AI_MODELS[model];
  if (!info) return false;
  return info.supportedLevels.includes(level);
}

export function coerceLevelForModel(model: AiModelId, level: AiThinkingLevel): AiThinkingLevel {
  const info = AI_MODELS[model];
  if (!info) return 'low';
  if (info.supportedLevels.includes(level)) return level;
  return info.defaultLevel;
}

export function estimateGeminiCostUsd(model: AiModelId, usage: AiTokenUsage): number {
  const info = AI_MODELS[model];
  if (!info) return 0;
  const inputCost = (Math.max(0, usage.promptTokens) / 1_000_000) * info.inputPricePer1M;
  const totalOut = Math.max(0, usage.outputTokens) + Math.max(0, usage.thoughtsTokens);
  const outputCost = (totalOut / 1_000_000) * info.outputPricePer1M;
  return inputCost + outputCost;
}

export function buildTasksDraftText(sessions: WorkSession[]): string {
  const annotated = [...sessions]
    .filter((s) => s.summary && s.summary.trim().length > 0)
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt));

  if (annotated.length === 0) return '';

  return annotated
    .map((s) => {
      const dateStr = formatDateBR(s.startedAt);
      const projPart = s.projectName ? ` | ${s.projectName}` : '';
      const cleanSummary = s.summary.trim();
      return `- [${dateStr}${projPart}] ${cleanSummary}`;
    })
    .join('\n');
}

export function injectTasksIntoPrompt(template: string, tasksText: string): string {
  const placeholder = '{texto_das_tarefas_realizadas}';
  if (template.includes(placeholder)) {
    return template.split(placeholder).join(tasksText);
  }
  const base = template.trimEnd();
  return base ? `${base}\n\n${tasksText}` : tasksText;
}

