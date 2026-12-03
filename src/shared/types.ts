export type ActivityType = 'Trabalho' | 'Movimento' | 'Alongamento' | 'Pausa' | string;

export interface Label {
  id: number;
  name: string;
  color: string;
  createdAt: string;
}

export interface Project {
  id: number;
  name: string;
  description: string;
  color: string;
  archived: boolean;
  labels: Label[];
  createdAt: string;
  updatedAt: string;
  totalMinutes?: number;
  sessionCount?: number;
}

export interface SessionTask {
  id: string;
  text: string;
  done: boolean;
  createdAt: string;
}

export interface SessionSegment {
  startedAt: string; // Local ISO YYYY-MM-DDTHH:mm:ss.SSS
  endedAt: string;   // Local ISO YYYY-MM-DDTHH:mm:ss.SSS
}

export interface WorkSession {
  id: number;
  activityType: ActivityType;
  projectId: number | null;
  projectName: string | null;
  projectColor: string | null;
  projectLabels: string[];
  startedAt: string; // Local ISO YYYY-MM-DDTHH:mm:ss.SSS
  endedAt: string;   // Local ISO YYYY-MM-DDTHH:mm:ss.SSS
  durationMin: number;
  activeSegments?: SessionSegment[];
  summary: string;
  tasks: SessionTask[];
  recoveredFromCrash: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ActiveSessionHeartbeat {
  id: 1;
  projectId: number | null;
  projectName: string;
  startedAt: string;
  lastHeartbeatAt: string;
  elapsedMs: number;
  isPaused: boolean;
  pausedAt: string | null;
  activeSegments?: SessionSegment[];
  summaryDraft: string;
  tasks: SessionTask[];
}

export type TimerKind = 'focus' | 'break' | 'stretch' | 'custom';
export type TimerMode = 'countdown' | 'stopwatch';
export type TimerSound = 'alert' | 'success' | 'none';

export interface TimerPreset {
  id: string;
  name: string;
  kind: TimerKind;
  mode: TimerMode;
  durationSec: number;
  color: string;
  sound: TimerSound;
  recordActivity: boolean;
  activityType: string;
  autoChainToId: string | null;
  autoStartNext: boolean;
  pauseWorkDuring: boolean;
  snoozeMinutes: number;
  sortOrder: number;
}

export type AiModelId = 'gemini-4-hydrogen' | 'gemini-3.5-flash-lite';
export type AiThinkingLevel = 'minimal' | 'low' | 'medium' | 'high' | 'xhigh';

export interface AiApiKeyStatus {
  configured: boolean;
  maskedKey: string | null;
  envPath: string;
}

export interface AiTokenUsage {
  promptTokens: number;
  outputTokens: number;
  thoughtsTokens: number;
  totalTokens: number;
}

export interface AiSummaryRecord {
  id: string;
  createdAt: string;
  model: AiModelId;
  thinkingLevel: AiThinkingLevel;
  filterDescription: string;
  sessionCount: number;
  responseText: string;
  usage: AiTokenUsage;
  estimatedCostUsd: number;
  filePath: string;
}

export interface AiGenerateRequest {
  model: AiModelId;
  thinkingLevel: AiThinkingLevel;
  promptText: string;
  filterDescription: string;
  sessionCount: number;
}

export type AiGenerateResponse =
  | { ok: true; record: AiSummaryRecord }
  | { ok: false; error: string; statusCode?: number };

export interface AppSettings {
  theme: 'dark' | 'light';
  heartbeatIntervalMin: number;
  defaultSnoozeMin: number;
  soundEnabled: boolean;
  soundVolume: number;
  soundDurationSec: number;
  legacyMigrated: boolean;
  aiModel: AiModelId;
  aiThinkingLevel: AiThinkingLevel;
  aiPrompt: string;
}

export type ViewMode = 'day' | 'week' | 'month' | 'year' | 'custom';

export interface HistoryFilter {
  viewMode: ViewMode;
  year?: number;
  month?: number; // 1..12
  week?: number;  // 1..5 (week of month)
  day?: number;   // 1..31
  startDate?: string; // YYYY-MM-DD
  endDate?: string;   // YYYY-MM-DD
  projectIds?: number[];
  labelIds?: number[];
  activityTypes?: string[];
  search?: string;
}

export interface LegacyMigrationResult {
  labelsImported: number;
  projectsImported: number;
  workSessionsImported: number;
  moveSessionsImported: number;
  skippedDuplicates: number;
  errors: string[];
}

export interface AnalyticsBucket {
  key: string;
  label: string;
  byActivity: Record<string, number>; // minutes or hours depending on consumer
  byProject: Record<string, number>;
  totalMinutes: number;
}

export interface AnalyticsSummary {
  totalMinutes: number;
  workMinutes: number;
  breakMinutes: number;
  sessionCount: number;
  activeDays: number;
  avgMinutesPerActiveDay: number;
  buckets: AnalyticsBucket[];
  byProject: Array<{
    projectId: number | null;
    projectName: string;
    color: string;
    minutes: number;
    sessions: number;
  }>;
  byActivity: Array<{
    activityType: string;
    minutes: number;
    sessions: number;
  }>;
}

export interface CreateProjectInput {
  name: string;
  description: string;
  color: string;
  labelIds?: number[];
  labelNames?: string[];
}

export interface UpdateProjectInput {
  id: number;
  name: string;
  description: string;
  color: string;
  archived?: boolean;
  labelIds?: number[];
  labelNames?: string[];
}

export interface CreateSessionInput {
  activityType: ActivityType;
  projectId: number | null;
  projectNameSnapshot?: string | null;
  startedAt: string;
  endedAt: string;
  durationMin?: number;
  activeSegments?: SessionSegment[];
  summary: string;
  tasks?: SessionTask[];
  recoveredFromCrash?: boolean;
  legacyHash?: string | null;
}

export interface UpdateSessionInput {
  id: number;
  activityType?: ActivityType;
  projectId?: number | null;
  startedAt?: string;
  endedAt?: string;
  durationMin?: number;
  activeSegments?: SessionSegment[];
  summary?: string;
  tasks?: SessionTask[];
}

