import type {
  ActiveSessionHeartbeat,
  AiApiKeyStatus,
  AiGenerateRequest,
  AiGenerateResponse,
  AiModelId,
  AiSummaryRecord,
  AiThinkingLevel,
  AiTokenUsage,
  AnalyticsSummary,
  AppSettings,
  CreateProjectInput,
  CreateSessionInput,
  HistoryFilter,
  Label,
  LegacyMigrationResult,
  Project,
  TimerPreset,
  UpdateProjectInput,
  UpdateSessionInput,
  WorkSession,
} from './types';

export interface DesktopApi {
  projects: {
    list: (includeArchived?: boolean) => Promise<Project[]>;
    create: (input: CreateProjectInput) => Promise<Project>;
    update: (input: UpdateProjectInput) => Promise<Project>;
    toggleArchive: (id: number) => Promise<Project>;
    delete: (id: number) => Promise<void>;
  };
  labels: {
    list: () => Promise<Label[]>;
    create: (name: string, color?: string) => Promise<Label>;
    update: (id: number, name: string, color: string) => Promise<Label>;
    delete: (id: number) => Promise<void>;
  };
  sessions: {
    list: (filter?: HistoryFilter) => Promise<WorkSession[]>;
    getById: (id: number) => Promise<WorkSession | null>;
    create: (input: CreateSessionInput) => Promise<WorkSession | null>;
    update: (input: UpdateSessionInput) => Promise<WorkSession>;
    delete: (id: number) => Promise<void>;
    getAnalytics: (filter: HistoryFilter) => Promise<AnalyticsSummary>;
  };
  heartbeat: {
    get: () => Promise<ActiveSessionHeartbeat | null>;
    save: (hb: Omit<ActiveSessionHeartbeat, 'id'>) => Promise<ActiveSessionHeartbeat>;
    clear: () => Promise<void>;
  };
  timers: {
    listPresets: () => Promise<TimerPreset[]>;
    savePreset: (preset: TimerPreset) => Promise<TimerPreset[]>;
    deletePreset: (id: string) => Promise<TimerPreset[]>;
  };
  settings: {
    get: () => Promise<AppSettings>;
    update: (partial: Partial<AppSettings>) => Promise<AppSettings>;
    getDbPath: () => Promise<string>;
    openDataFolder: () => Promise<void>;
    backupDatabase: () => Promise<{ saved: boolean; path?: string }>;
    importLegacyFolder: () => Promise<{ canceled: boolean; result?: LegacyMigrationResult }>;
  };
  reports: {
    exportXlsx: (
      filter: HistoryFilter,
      filterDescription: string
    ) => Promise<{ saved: boolean; path?: string; count?: number }>;
    exportTxt: (
      filter: HistoryFilter,
      options: { periodLabel: string; includeSummaries: boolean }
    ) => Promise<{ saved: boolean; path?: string; count?: number }>;
  };
  app: {
    notify: (title: string, body: string) => Promise<void>;
    onBeforeClose: (callback: () => void) => () => void;
    confirmCloseResponse: (allow: boolean) => void;
  };
  ai: {
    getApiKeyStatus: () => Promise<AiApiKeyStatus>;
    saveApiKey: (apiKey: string) => Promise<AiApiKeyStatus>;
    clearApiKey: () => Promise<AiApiKeyStatus>;
    testConnection: (
      model?: AiModelId,
      thinkingLevel?: AiThinkingLevel
    ) => Promise<{
      ok: boolean;
      reply?: string;
      error?: string;
      usage?: AiTokenUsage;
      estimatedCostUsd?: number;
    }>;
    generateSummary: (req: AiGenerateRequest) => Promise<AiGenerateResponse>;
    listSavedSummaries: () => Promise<AiSummaryRecord[]>;
    deleteSavedSummary: (id: string) => Promise<void>;
    openSummariesFolder: () => Promise<void>;
    exportSummaryTxt: (content: string, defaultName?: string) => Promise<{ saved: boolean; path?: string }>;
  };
}

