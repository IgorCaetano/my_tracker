import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type {
  ActiveSessionHeartbeat,
  AppSettings,
  CreateProjectInput,
  Label,
  Project,
  SessionSegment,
  SessionTask,
  TimerPreset,
  UpdateProjectInput,
  UpdateSessionInput,
  WorkSession,
} from '../../../shared/types';
import { toLocalIsoString } from '../../../shared/datetime';
import { DEFAULT_AI_PROMPT } from '../../../shared/ai';
import { playTimerSound, stopSound } from '../utils/sound';

export type NavPage = 'dashboard' | 'work' | 'timers' | 'projects' | 'ai_summary' | 'settings';

export interface WorkEngineState {
  status: 'idle' | 'running' | 'paused';
  projectId: number | null;
  projectName: string;
  startedAt: string | null;
  segmentStartEpochMs: number | null;
  currentSegmentStartedAt: string | null;
  completedSegments: SessionSegment[];
  accumulatedMs: number;
  tasks: SessionTask[];
  summaryDraft: string;
  lastHeartbeatAt: string | null;
}

export interface RunningTimerState {
  presetId: string;
  status: 'idle' | 'running' | 'paused' | 'completed';
  startedAt: string | null;
  segmentStartEpochMs: number | null;
  currentSegmentStartedAt: string | null;
  completedSegments: SessionSegment[];
  accumulatedMs: number;
  targetDurationSec: number; // can differ during snooze
  isSnooze: boolean;
}

export interface TimerAlertPayload {
  preset: TimerPreset;
  nextPreset: TimerPreset | null;
  elapsedSec: number;
  startedAt: string | null;
  activeSegments: SessionSegment[];
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info' | 'warning';
  text: string;
}

interface AppStoreContextValue {
  // Navigation & UI
  activePage: NavPage;
  setActivePage: (page: NavPage) => void;
  nowMs: number;
  toasts: ToastMessage[];
  pushToast: (text: string, type?: ToastMessage['type']) => void;
  dismissToast: (id: string) => void;

  // Data
  projects: Project[];
  labels: Label[];
  presets: TimerPreset[];
  settings: AppSettings;
  dataVersion: number;
  refreshMetadata: () => Promise<void>;
  bumpDataVersion: () => void;

  // Project & Label actions
  createProject: (input: CreateProjectInput) => Promise<Project>;
  updateProject: (input: UpdateProjectInput) => Promise<Project>;
  toggleProjectArchive: (id: number) => Promise<void>;
  deleteProject: (id: number) => Promise<void>;
  createLabel: (name: string, color?: string) => Promise<Label>;
  updateLabel: (id: number, name: string, color: string) => Promise<void>;
  deleteLabel: (id: number) => Promise<void>;

  // Session actions
  updateSession: (input: UpdateSessionInput) => Promise<WorkSession>;
  deleteSession: (id: number) => Promise<void>;

  // Settings & Presets
  updateSettings: (partial: Partial<AppSettings>) => Promise<void>;
  savePreset: (preset: TimerPreset) => Promise<void>;
  deletePreset: (id: string) => Promise<void>;

  // Work session engine
  work: WorkEngineState;
  workElapsedMs: number;
  getWorkActiveSegments: () => SessionSegment[];
  isWorkBlockedByTimer: string | null;
  selectWorkProject: (projectId: number | null) => void;
  startWork: (projectId?: number | null) => void;
  pauseWork: () => number;
  resumeWork: () => void;
  addWorkTask: (text: string) => void;
  toggleWorkTask: (taskId: string) => void;
  editWorkTask: (taskId: string, text: string) => void;
  removeWorkTask: (taskId: string) => void;
  setWorkSummaryDraft: (draft: string) => void;
  finishWorkSession: (opts: {
    summary: string;
    tasks: SessionTask[];
    startedAt?: string;
    endedAt?: string;
    durationMin?: number;
    activeSegments?: SessionSegment[];
    projectId?: number | null;
    recoveredFromCrash?: boolean;
  }) => Promise<WorkSession | null>;
  discardWorkSession: () => Promise<void>;
  openFinishModalSignal: number;
  triggerOpenFinishModal: () => void;
  clearOpenFinishModalSignal: () => void;

  // Crash recovery
  pendingRecovery: ActiveSessionHeartbeat | null;
  resolveRecoveryContinue: (addOfflineTime: boolean) => Promise<void>;
  resolveRecoveryFinishNow: (addOfflineTime: boolean) => Promise<void>;
  resolveRecoveryDiscard: () => Promise<void>;

  // Multi-timer engine
  runningTimers: Record<string, RunningTimerState>;
  getTimerMetrics: (preset: TimerPreset) => {
    status: RunningTimerState['status'];
    elapsedMs: number;
    remainingMs: number;
    progress: number;
    isSnooze: boolean;
  };
  startTimer: (presetId: string) => void;
  pauseTimer: (presetId: string) => void;
  resetTimer: (presetId: string) => void;
  snoozeTimer: (presetId: string, minutes?: number) => void;
  completeTimerAndRecord: (presetId: string) => Promise<void>;

  // Active Timer Alert Modal
  timerAlert: TimerAlertPayload | null;
  handleAlertStartNext: () => Promise<void>;
  handleAlertSnooze: () => void;
  handleAlertFinishOnly: () => Promise<void>;

  // Safe Close Modal
  closeModalOpen: boolean;
  cancelCloseModal: () => void;
  closeModalFinishAndAnnotate: () => void;
  closeModalSaveSnapshotAndExit: () => Promise<void>;
}

const AppStoreContext = createContext<AppStoreContextValue | null>(null);

const INITIAL_WORK: WorkEngineState = {
  status: 'idle',
  projectId: null,
  projectName: '',
  startedAt: null,
  segmentStartEpochMs: null,
  currentSegmentStartedAt: null,
  completedSegments: [],
  accumulatedMs: 0,
  tasks: [],
  summaryDraft: '',
  lastHeartbeatAt: null,
};

const INITIAL_SETTINGS: AppSettings = {
  theme: 'dark',
  heartbeatIntervalMin: 5,
  defaultSnoozeMin: 5,
  soundEnabled: true,
  soundVolume: 0.8,
  soundDurationSec: 30,
  legacyMigrated: true,
  aiModel: 'gemini-4-hydrogen',
  aiThinkingLevel: 'low',
  aiPrompt: DEFAULT_AI_PROMPT,
};

export const AppStoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activePage, setActivePage] = useState<NavPage>('dashboard');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const [projects, setProjects] = useState<Project[]>([]);
  const [labels, setLabels] = useState<Label[]>([]);
  const [presets, setPresets] = useState<TimerPreset[]>([]);
  const [settings, setSettings] = useState<AppSettings>(INITIAL_SETTINGS);
  const [dataVersion, setDataVersion] = useState(0);

  const [work, setWork] = useState<WorkEngineState>(INITIAL_WORK);
  const [pendingRecovery, setPendingRecovery] = useState<ActiveSessionHeartbeat | null>(null);
  const [openFinishModalSignal, setOpenFinishModalSignal] = useState(0);

  const [runningTimers, setRunningTimers] = useState<Record<string, RunningTimerState>>({});
  const [timerAlert, setTimerAlert] = useState<TimerAlertPayload | null>(null);
  const [closeModalOpen, setCloseModalOpen] = useState(false);

  // Refs for stable access inside intervals and event handlers
  const workRef = useRef(work);
  workRef.current = work;
  const presetsRef = useRef(presets);
  presetsRef.current = presets;
  const runningTimersRef = useRef(runningTimers);
  runningTimersRef.current = runningTimers;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const timerAlertRef = useRef(timerAlert);
  timerAlertRef.current = timerAlert;

  const pushToast = useCallback((text: string, type: ToastMessage['type'] = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev, { id, type, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const bumpDataVersion = useCallback(() => {
    setDataVersion((v) => v + 1);
  }, []);

  const refreshMetadata = useCallback(async () => {
    const [projs, lbls, prs, cfg] = await Promise.all([
      window.api.projects.list(true),
      window.api.labels.list(),
      window.api.timers.listPresets(),
      window.api.settings.get(),
    ]);
    setProjects(projs);
    setLabels(lbls);
    setPresets(prs);
    setSettings(cfg);
  }, []);

  // Apply theme class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [settings.theme]);

  // Initial load + crash recovery check
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        await refreshMetadata();
        const hb = await window.api.heartbeat.get();
        if (mounted && hb) {
          setPendingRecovery(hb);
        }
      } catch (err) {
        console.error('Failed initial load:', err);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [refreshMetadata]);

  // Helper to compute exact work elapsed ms
  const computeWorkElapsedMs = useCallback((w: WorkEngineState, refNow: number): number => {
    if (w.status === 'running' && w.segmentStartEpochMs !== null) {
      return w.accumulatedMs + Math.max(0, refNow - w.segmentStartEpochMs);
    }
    return w.accumulatedMs;
  }, []);

  const workElapsedMs = useMemo(() => computeWorkElapsedMs(work, nowMs), [work, nowMs, computeWorkElapsedMs]);

  const buildSegmentsForWork = useCallback((w: WorkEngineState, refNow = Date.now()): SessionSegment[] => {
    const segs = [...w.completedSegments];
    if (w.status === 'running' && w.segmentStartEpochMs !== null && refNow > w.segmentStartEpochMs) {
      const segStartIso = w.currentSegmentStartedAt ?? toLocalIsoString(new Date(w.segmentStartEpochMs));
      segs.push({
        startedAt: segStartIso,
        endedAt: toLocalIsoString(new Date(refNow)),
      });
    }
    return segs;
  }, []);

  const getWorkActiveSegments = useCallback((): SessionSegment[] => {
    return buildSegmentsForWork(workRef.current, Date.now());
  }, [buildSegmentsForWork]);

  // Persist heartbeat snapshot
  const persistHeartbeatNow = useCallback(async (w: WorkEngineState, refNow = Date.now()) => {
    if (w.status === 'idle' || !w.startedAt) return;
    const elapsedMs =
      w.status === 'running' && w.segmentStartEpochMs !== null
        ? w.accumulatedMs + Math.max(0, refNow - w.segmentStartEpochMs)
        : w.accumulatedMs;
    const nowIso = toLocalIsoString(new Date(refNow));
    const activeSegments = buildSegmentsForWork(w, refNow);
    await window.api.heartbeat.save({
      projectId: w.projectId,
      projectName: w.projectName || 'Sem Projeto',
      startedAt: w.startedAt,
      lastHeartbeatAt: nowIso,
      elapsedMs,
      isPaused: w.status === 'paused',
      pausedAt: w.status === 'paused' ? nowIso : null,
      activeSegments,
      summaryDraft: w.summaryDraft,
      tasks: w.tasks,
    });
    setWork((prev) => (prev.status === 'idle' ? prev : { ...prev, lastHeartbeatAt: nowIso }));
  }, [buildSegmentsForWork]);

  // Periodic Heartbeat interval (every settings.heartbeatIntervalMin minutes)
  useEffect(() => {
    const intervalMs = Math.max(1, settings.heartbeatIntervalMin) * 60 * 1000;
    const id = setInterval(() => {
      const w = workRef.current;
      if (w.status !== 'idle') {
        void persistHeartbeatNow(w);
      }
    }, intervalMs);
    return () => clearInterval(id);
  }, [settings.heartbeatIntervalMin, persistHeartbeatNow]);

  // Debounced auto-save when tasks or summaryDraft change during active session
  const draftSaveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (work.status === 'idle') return;
    if (draftSaveTimeoutRef.current) clearTimeout(draftSaveTimeoutRef.current);
    draftSaveTimeoutRef.current = setTimeout(() => {
      void persistHeartbeatNow(workRef.current);
    }, 1500);
    return () => {
      if (draftSaveTimeoutRef.current) clearTimeout(draftSaveTimeoutRef.current);
    };
  }, [work.tasks, work.summaryDraft, work.status, persistHeartbeatNow]);

  // Safe Close Listener from Main Process
  useEffect(() => {
    const unsub = window.api.app.onBeforeClose(() => {
      const w = workRef.current;
      const anyTimerRunning = Object.values(runningTimersRef.current).some((t) => t.status === 'running');
      const hasActiveWork = w.status === 'running' || (w.status === 'paused' && computeWorkElapsedMs(w, Date.now()) > 1000);

      if (!hasActiveWork && !anyTimerRunning) {
        window.api.app.confirmCloseResponse(true);
      } else {
        setCloseModalOpen(true);
      }
    });
    return unsub;
  }, [computeWorkElapsedMs]);

  // Check if any running timer blocks work
  const isWorkBlockedByTimer = useMemo(() => {
    for (const [id, rt] of Object.entries(runningTimers)) {
      if (rt.status === 'running') {
        const preset = presets.find((p) => p.id === id);
        if (preset?.pauseWorkDuring) return preset.name;
      }
    }
    return null;
  }, [runningTimers, presets]);

  // =========================================================
  // Work Session Actions
  // =========================================================
  const selectWorkProject = useCallback(
    (projectId: number | null) => {
      const proj = projects.find((p) => p.id === projectId);
      setWork((prev) => ({
        ...prev,
        projectId,
        projectName: proj?.name ?? '',
      }));
    },
    [projects]
  );

  const startWork = useCallback(
    (explicitProjectId?: number | null) => {
      if (isWorkBlockedByTimer) {
        pushToast(`Trabalho bloqueado durante "${isWorkBlockedByTimer}". Conclua ou pause o timer primeiro.`, 'warning');
        return;
      }
      const now = Date.now();
      const nowIso = toLocalIsoString(new Date(now));
      const targetProjId = explicitProjectId !== undefined ? explicitProjectId : workRef.current.projectId;
      const proj = projects.find((p) => p.id === targetProjId);
      if (!proj) {
        pushToast('Selecione um projeto antes de iniciar a carga de trabalho.', 'warning');
        return;
      }
      const next: WorkEngineState = {
        ...workRef.current,
        status: 'running',
        projectId: proj.id,
        projectName: proj.name,
        startedAt: workRef.current.startedAt ?? nowIso,
        segmentStartEpochMs: now,
        currentSegmentStartedAt: workRef.current.currentSegmentStartedAt ?? nowIso,
        lastHeartbeatAt: nowIso,
      };
      workRef.current = next;
      setWork(next);
      void persistHeartbeatNow(next, now);
    },
    [isWorkBlockedByTimer, projects, pushToast, persistHeartbeatNow]
  );

  const pauseWork = useCallback((): number => {
    const w = workRef.current;
    if (w.status !== 'running' || w.segmentStartEpochMs === null) {
      return w.accumulatedMs;
    }
    const now = Date.now();
    const nowIso = toLocalIsoString(new Date(now));
    const accumulatedMs = w.accumulatedMs + Math.max(0, now - w.segmentStartEpochMs);
    const completedSegments = [...w.completedSegments];
    if (now > w.segmentStartEpochMs) {
      completedSegments.push({
        startedAt: w.currentSegmentStartedAt ?? toLocalIsoString(new Date(w.segmentStartEpochMs)),
        endedAt: nowIso,
      });
    }
    const next: WorkEngineState = {
      ...w,
      status: 'paused',
      segmentStartEpochMs: null,
      currentSegmentStartedAt: null,
      completedSegments,
      accumulatedMs,
    };
    workRef.current = next;
    setWork(next);
    void persistHeartbeatNow(next, now);
    return accumulatedMs;
  }, [persistHeartbeatNow]);

  const resumeWork = useCallback(() => {
    if (isWorkBlockedByTimer) {
      pushToast(`Trabalho bloqueado durante "${isWorkBlockedByTimer}".`, 'warning');
      return;
    }
    const w = workRef.current;
    if (w.status !== 'paused') return;
    const now = Date.now();
    const nowIso = toLocalIsoString(new Date(now));
    const next: WorkEngineState = {
      ...w,
      status: 'running',
      segmentStartEpochMs: now,
      currentSegmentStartedAt: nowIso,
    };
    workRef.current = next;
    setWork(next);
    void persistHeartbeatNow(next, now);
  }, [isWorkBlockedByTimer, pushToast, persistHeartbeatNow]);

  const addWorkTask = useCallback((text: string) => {
    const clean = text.trim();
    if (!clean) return;
    const task: SessionTask = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      text: clean,
      done: false,
      createdAt: toLocalIsoString(),
    };
    setWork((prev) => ({ ...prev, tasks: [...prev.tasks, task] }));
  }, []);

  const toggleWorkTask = useCallback((taskId: string) => {
    setWork((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => (t.id === taskId ? { ...t, done: !t.done } : t)),
    }));
  }, []);

  const editWorkTask = useCallback((taskId: string, text: string) => {
    const clean = text.trim();
    if (!clean) return;
    setWork((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => (t.id === taskId ? { ...t, text: clean } : t)),
    }));
  }, []);

  const removeWorkTask = useCallback((taskId: string) => {
    setWork((prev) => ({
      ...prev,
      tasks: prev.tasks.filter((t) => t.id !== taskId),
    }));
  }, []);

  const setWorkSummaryDraft = useCallback((draft: string) => {
    setWork((prev) => ({ ...prev, summaryDraft: draft }));
  }, []);

  const finishWorkSession = useCallback(
    async (opts: {
      summary: string;
      tasks: SessionTask[];
      startedAt?: string;
      endedAt?: string;
      durationMin?: number;
      activeSegments?: SessionSegment[];
      projectId?: number | null;
      recoveredFromCrash?: boolean;
    }): Promise<WorkSession | null> => {
      const w = workRef.current;
      const now = Date.now();
      const totalMs = computeWorkElapsedMs(w, now);
      const startedAt = opts.startedAt ?? w.startedAt ?? toLocalIsoString(new Date(now - totalMs));
      const endedAt = opts.endedAt ?? toLocalIsoString(new Date(now));
      const durationMin =
        opts.durationMin !== undefined
          ? Math.max(0, opts.durationMin)
          : Math.max(0, totalMs / 60000);
      const activeSegments = opts.activeSegments ?? buildSegmentsForWork(w, now);
      const projectId = opts.projectId !== undefined ? opts.projectId : w.projectId;
      const proj = projects.find((p) => p.id === projectId);

      const created = await window.api.sessions.create({
        activityType: 'Trabalho',
        projectId,
        projectNameSnapshot: proj?.name ?? (w.projectName || 'Sem Projeto'),
        startedAt,
        endedAt,
        durationMin,
        activeSegments,
        summary: opts.summary,
        tasks: opts.tasks,
        recoveredFromCrash: opts.recoveredFromCrash ?? false,
      });

      await window.api.heartbeat.clear();
      workRef.current = INITIAL_WORK;
      setWork(INITIAL_WORK);
      await refreshMetadata();
      bumpDataVersion();
      pushToast('Carga de trabalho salva com sucesso!', 'success');
      return created;
    },
    [computeWorkElapsedMs, buildSegmentsForWork, projects, refreshMetadata, bumpDataVersion, pushToast]
  );

  const discardWorkSession = useCallback(async () => {
    await window.api.heartbeat.clear();
    workRef.current = INITIAL_WORK;
    setWork(INITIAL_WORK);
    pushToast('Sessão atual descartada.', 'info');
  }, [pushToast]);

  const triggerOpenFinishModal = useCallback(() => {
    setOpenFinishModalSignal((s) => s + 1);
  }, []);

  const clearOpenFinishModalSignal = useCallback(() => {
    setOpenFinishModalSignal(0);
  }, []);

  // =========================================================
  // Crash Recovery Actions
  // =========================================================
  const resolveRecoveryContinue = useCallback(
    async (addOfflineTime: boolean) => {
      const hb = pendingRecovery;
      if (!hb) return;
      const now = Date.now();
      const nowIso = toLocalIsoString(new Date(now));
      const lastHbEpoch = new Date(hb.lastHeartbeatAt.replace('T', ' ')).getTime();
      const offlineMs = !hb.isPaused && addOfflineTime && !Number.isNaN(lastHbEpoch) ? Math.max(0, now - lastHbEpoch) : 0;
      const totalElapsed = hb.elapsedMs + offlineMs;
      const recoveredSegments = [...(hb.activeSegments ?? [])];
      if (!hb.isPaused && addOfflineTime && offlineMs > 0 && recoveredSegments.length > 0) {
        recoveredSegments[recoveredSegments.length - 1] = {
          ...recoveredSegments[recoveredSegments.length - 1],
          endedAt: nowIso,
        };
      }

      const next: WorkEngineState = {
        status: 'running',
        projectId: hb.projectId,
        projectName: hb.projectName,
        startedAt: hb.startedAt,
        segmentStartEpochMs: now,
        currentSegmentStartedAt: nowIso,
        completedSegments: recoveredSegments,
        accumulatedMs: totalElapsed,
        tasks: hb.tasks ?? [],
        summaryDraft: hb.summaryDraft ?? '',
        lastHeartbeatAt: nowIso,
      };
      workRef.current = next;
      setWork(next);
      setPendingRecovery(null);
      setActivePage('work');
      await persistHeartbeatNow(next, now);
      pushToast('Sessão retomada a partir do último heartbeat!', 'success');
    },
    [pendingRecovery, persistHeartbeatNow, pushToast]
  );

  const resolveRecoveryFinishNow = useCallback(
    async (addOfflineTime: boolean) => {
      const hb = pendingRecovery;
      if (!hb) return;
      const now = Date.now();
      const nowIso = toLocalIsoString(new Date(now));
      const lastHbEpoch = new Date(hb.lastHeartbeatAt.replace('T', ' ')).getTime();
      const offlineMs = !hb.isPaused && addOfflineTime && !Number.isNaN(lastHbEpoch) ? Math.max(0, now - lastHbEpoch) : 0;
      const totalElapsed = hb.elapsedMs + offlineMs;
      const recoveredSegments = [...(hb.activeSegments ?? [])];
      if (!hb.isPaused && addOfflineTime && offlineMs > 0 && recoveredSegments.length > 0) {
        recoveredSegments[recoveredSegments.length - 1] = {
          ...recoveredSegments[recoveredSegments.length - 1],
          endedAt: nowIso,
        };
      }

      const next: WorkEngineState = {
        status: 'paused',
        projectId: hb.projectId,
        projectName: hb.projectName,
        startedAt: hb.startedAt,
        segmentStartEpochMs: null,
        currentSegmentStartedAt: null,
        completedSegments: recoveredSegments,
        accumulatedMs: totalElapsed,
        tasks: hb.tasks ?? [],
        summaryDraft: hb.summaryDraft ?? '',
        lastHeartbeatAt: hb.lastHeartbeatAt,
      };
      workRef.current = next;
      setWork(next);
      setPendingRecovery(null);
      setActivePage('work');
      setOpenFinishModalSignal((s) => s + 1);
    },
    [pendingRecovery]
  );

  const resolveRecoveryDiscard = useCallback(async () => {
    await window.api.heartbeat.clear();
    setPendingRecovery(null);
    pushToast('Snapshot recuperado descartado.', 'info');
  }, [pushToast]);

  // =========================================================
  // Multi-Timer Engine
  // =========================================================
  const recordTimerSessionIfNeeded = useCallback(
    async (
      preset: TimerPreset,
      elapsedMs: number,
      startedAt: string | null,
      activeSegments?: SessionSegment[]
    ) => {
      if (!preset.recordActivity) return;
      const seconds = elapsedMs / 1000;
      if (seconds < 5) return;
      const nowIso =
        activeSegments && activeSegments.length > 0
          ? activeSegments[activeSegments.length - 1].endedAt
          : toLocalIsoString();
      const startIso =
        activeSegments && activeSegments.length > 0
          ? activeSegments[0].startedAt
          : startedAt ?? toLocalIsoString(new Date(Date.now() - elapsedMs));
      await window.api.sessions.create({
        activityType: preset.activityType || 'Movimento',
        projectId: null,
        projectNameSnapshot: null,
        startedAt: startIso,
        endedAt: nowIso,
        durationMin: seconds / 60,
        activeSegments,
        summary: `Timer: ${preset.name}`,
        tasks: [],
      });
      bumpDataVersion();
    },
    [bumpDataVersion]
  );

  const startTimer = useCallback(
    (presetId: string) => {
      const preset = presetsRef.current.find((p) => p.id === presetId);
      if (!preset) return;
      const now = Date.now();
      const nowIso = toLocalIsoString(new Date(now));
      if (preset.pauseWorkDuring && workRef.current.status === 'running') {
        pauseWork();
      }
      setRunningTimers((prev) => {
        const cur = prev[presetId];
        if (cur && cur.status === 'paused') {
          return {
            ...prev,
            [presetId]: {
              ...cur,
              status: 'running',
              segmentStartEpochMs: now,
              currentSegmentStartedAt: nowIso,
            },
          };
        }
        return {
          ...prev,
          [presetId]: {
            presetId,
            status: 'running',
            startedAt: nowIso,
            segmentStartEpochMs: now,
            currentSegmentStartedAt: nowIso,
            completedSegments: [],
            accumulatedMs: 0,
            targetDurationSec: preset.durationSec,
            isSnooze: false,
          },
        };
      });
    },
    [pauseWork]
  );

  const pauseTimer = useCallback((presetId: string) => {
    const now = Date.now();
    const nowIso = toLocalIsoString(new Date(now));
    setRunningTimers((prev) => {
      const cur = prev[presetId];
      if (!cur || cur.status !== 'running' || cur.segmentStartEpochMs === null) return prev;
      const completedSegments = [...cur.completedSegments];
      if (now > cur.segmentStartEpochMs) {
        completedSegments.push({
          startedAt: cur.currentSegmentStartedAt ?? toLocalIsoString(new Date(cur.segmentStartEpochMs)),
          endedAt: nowIso,
        });
      }
      return {
        ...prev,
        [presetId]: {
          ...cur,
          status: 'paused',
          accumulatedMs: cur.accumulatedMs + Math.max(0, now - cur.segmentStartEpochMs),
          segmentStartEpochMs: null,
          currentSegmentStartedAt: null,
          completedSegments,
        },
      };
    });
  }, []);

  const resetTimer = useCallback((presetId: string) => {
    stopSound();
    setRunningTimers((prev) => {
      const next = { ...prev };
      delete next[presetId];
      return next;
    });
  }, []);

  const snoozeTimer = useCallback((presetId: string, minutes?: number) => {
    stopSound();
    const preset = presetsRef.current.find((p) => p.id === presetId);
    if (!preset) return;
    const snoozeMin = minutes ?? preset.snoozeMinutes ?? settingsRef.current.defaultSnoozeMin;
    const now = Date.now();
    const nowIso = toLocalIsoString(new Date(now));
    setRunningTimers((prev) => ({
      ...prev,
      [presetId]: {
        presetId,
        status: 'running',
        startedAt: nowIso,
        segmentStartEpochMs: now,
        currentSegmentStartedAt: nowIso,
        completedSegments: [],
        accumulatedMs: 0,
        targetDurationSec: Math.max(1, snoozeMin) * 60,
        isSnooze: true,
      },
    }));
  }, []);

  const completeTimerAndRecord = useCallback(
    async (presetId: string) => {
      stopSound();
      const preset = presetsRef.current.find((p) => p.id === presetId);
      const cur = runningTimersRef.current[presetId];
      if (preset && cur) {
        const now = Date.now();
        const nowIso = toLocalIsoString(new Date(now));
        const elapsedMs =
          cur.status === 'running' && cur.segmentStartEpochMs !== null
            ? cur.accumulatedMs + Math.max(0, now - cur.segmentStartEpochMs)
            : cur.accumulatedMs;
        const segments = [...cur.completedSegments];
        if (cur.status === 'running' && cur.segmentStartEpochMs !== null && now > cur.segmentStartEpochMs) {
          segments.push({
            startedAt: cur.currentSegmentStartedAt ?? toLocalIsoString(new Date(cur.segmentStartEpochMs)),
            endedAt: nowIso,
          });
        }
        await recordTimerSessionIfNeeded(preset, elapsedMs, cur.startedAt, segments);
      }
      resetTimer(presetId);
    },
    [recordTimerSessionIfNeeded, resetTimer]
  );

  // Global high-precision 100ms scheduler (updates clocks & triggers countdown completions)
  useEffect(() => {
    const id = setInterval(() => {
      const now = Date.now();
      const nowIso = toLocalIsoString(new Date(now));
      setNowMs(now);

      const curTimers = runningTimersRef.current;
      const curPresets = presetsRef.current;
      const cfg = settingsRef.current;

      for (const [presetId, rt] of Object.entries(curTimers)) {
        if (rt.status !== 'running' || rt.segmentStartEpochMs === null) continue;
        const preset = curPresets.find((p) => p.id === presetId);
        if (!preset || preset.mode !== 'countdown') continue;

        const elapsedMs = rt.accumulatedMs + Math.max(0, now - rt.segmentStartEpochMs);
        if (elapsedMs >= rt.targetDurationSec * 1000) {
          const nextPreset = preset.autoChainToId
            ? curPresets.find((p) => p.id === preset.autoChainToId) ?? null
            : null;
          const completedSegments = [...rt.completedSegments];
          const remainingBeforeSegMs = Math.max(0, rt.targetDurationSec * 1000 - rt.accumulatedMs);
          const segEndMs = Math.min(now, rt.segmentStartEpochMs + remainingBeforeSegMs);
          if (segEndMs > rt.segmentStartEpochMs) {
            completedSegments.push({
              startedAt: rt.currentSegmentStartedAt ?? toLocalIsoString(new Date(rt.segmentStartEpochMs)),
              endedAt: toLocalIsoString(new Date(segEndMs)),
            });
          }

          // Mark completed immediately to prevent re-triggering
          setRunningTimers((prev) => ({
            ...prev,
            [presetId]: {
              ...rt,
              status: 'completed',
              accumulatedMs: rt.targetDurationSec * 1000,
              segmentStartEpochMs: null,
              currentSegmentStartedAt: null,
              completedSegments,
            },
          }));

          // Notify + Sound
          if (cfg.soundEnabled) {
            const waitModalShown = !(nextPreset && preset.autoStartNext);
            const soundDurationSec = waitModalShown ? Math.max(0, cfg.soundDurationSec ?? 30) : 0;
            playTimerSound(preset.sound, cfg.soundVolume, soundDurationSec);
          }
          void window.api.app.notify(
            `Timer "${preset.name}" finalizado!`,
            nextPreset ? `Próximo sugerido: ${nextPreset.name}` : 'Ciclo concluído.'
          );

          if (nextPreset && preset.autoStartNext) {
            // Auto-record & chain automatically
            void (async () => {
              await recordTimerSessionIfNeeded(
                preset,
                rt.targetDurationSec * 1000,
                rt.startedAt,
                completedSegments
              );
              setRunningTimers((prev) => {
                const copy = { ...prev };
                delete copy[presetId];
                return copy;
              });
              startTimer(nextPreset.id);
              pushToast(`"${preset.name}" concluído → iniciando "${nextPreset.name}"`, 'info');
            })();
          } else {
            // Show interactive modal over any page
            setTimerAlert({
              preset,
              nextPreset,
              elapsedSec: rt.targetDurationSec,
              startedAt: rt.startedAt,
              activeSegments: completedSegments,
            });
          }
        }
      }
    }, 100);

    return () => clearInterval(id);
  }, [recordTimerSessionIfNeeded, startTimer, pushToast]);

  const getTimerMetrics = useCallback(
    (preset: TimerPreset) => {
      const rt = runningTimers[preset.id];
      if (!rt) {
        return {
          status: 'idle' as const,
          elapsedMs: 0,
          remainingMs: preset.durationSec * 1000,
          progress: preset.mode === 'countdown' ? 1 : 0,
          isSnooze: false,
        };
      }
      const elapsedMs =
        rt.status === 'running' && rt.segmentStartEpochMs !== null
          ? rt.accumulatedMs + Math.max(0, nowMs - rt.segmentStartEpochMs)
          : rt.accumulatedMs;
      const targetMs = rt.targetDurationSec * 1000;
      const remainingMs = Math.max(0, targetMs - elapsedMs);
      const progress =
        preset.mode === 'countdown'
          ? targetMs > 0
            ? Math.max(0, Math.min(1, remainingMs / targetMs))
            : 0
          : targetMs > 0
          ? Math.min(1, (elapsedMs % targetMs) / targetMs)
          : 0;

      return {
        status: rt.status,
        elapsedMs,
        remainingMs,
        progress,
        isSnooze: rt.isSnooze,
      };
    },
    [runningTimers, nowMs]
  );

  // Alert Modal handlers
  const handleAlertStartNext = useCallback(async () => {
    stopSound();
    const alert = timerAlertRef.current;
    if (!alert) return;
    setTimerAlert(null);
    await recordTimerSessionIfNeeded(
      alert.preset,
      alert.elapsedSec * 1000,
      alert.startedAt,
      alert.activeSegments
    );
    resetTimer(alert.preset.id);
    if (alert.nextPreset) {
      startTimer(alert.nextPreset.id);
      if (alert.nextPreset.kind === 'focus' && workRef.current.status === 'paused' && workRef.current.projectId) {
        resumeWork();
      }
    }
  }, [recordTimerSessionIfNeeded, resetTimer, startTimer, resumeWork]);

  const handleAlertSnooze = useCallback(() => {
    stopSound();
    const alert = timerAlertRef.current;
    if (!alert) return;
    setTimerAlert(null);
    snoozeTimer(alert.preset.id, alert.preset.snoozeMinutes);
  }, [snoozeTimer]);

  const handleAlertFinishOnly = useCallback(async () => {
    stopSound();
    const alert = timerAlertRef.current;
    if (!alert) return;
    setTimerAlert(null);
    await recordTimerSessionIfNeeded(
      alert.preset,
      alert.elapsedSec * 1000,
      alert.startedAt,
      alert.activeSegments
    );
    resetTimer(alert.preset.id);
  }, [recordTimerSessionIfNeeded, resetTimer]);

  // =========================================================
  // Safe Close Modal Handlers
  // =========================================================
  const cancelCloseModal = useCallback(() => {
    setCloseModalOpen(false);
    window.api.app.confirmCloseResponse(false);
  }, []);

  const closeModalFinishAndAnnotate = useCallback(() => {
    setCloseModalOpen(false);
    window.api.app.confirmCloseResponse(false);
    setActivePage('work');
    setOpenFinishModalSignal((s) => s + 1);
  }, []);

  const closeModalSaveSnapshotAndExit = useCallback(async () => {
    if (workRef.current.status !== 'idle') {
      await persistHeartbeatNow(workRef.current, Date.now());
    }
    setCloseModalOpen(false);
    window.api.app.confirmCloseResponse(true);
  }, [persistHeartbeatNow]);

  // =========================================================
  // Metadata & CRUD wrappers
  // =========================================================
  const createProject = useCallback(
    async (input: CreateProjectInput) => {
      const created = await window.api.projects.create(input);
      await refreshMetadata();
      return created;
    },
    [refreshMetadata]
  );

  const updateProject = useCallback(
    async (input: UpdateProjectInput) => {
      const updated = await window.api.projects.update(input);
      await refreshMetadata();
      bumpDataVersion();
      return updated;
    },
    [refreshMetadata, bumpDataVersion]
  );

  const toggleProjectArchive = useCallback(
    async (id: number) => {
      await window.api.projects.toggleArchive(id);
      await refreshMetadata();
    },
    [refreshMetadata]
  );

  const deleteProject = useCallback(
    async (id: number) => {
      await window.api.projects.delete(id);
      await refreshMetadata();
      bumpDataVersion();
    },
    [refreshMetadata, bumpDataVersion]
  );

  const createLabel = useCallback(
    async (name: string, color?: string) => {
      const lbl = await window.api.labels.create(name, color);
      await refreshMetadata();
      return lbl;
    },
    [refreshMetadata]
  );

  const updateLabel = useCallback(
    async (id: number, name: string, color: string) => {
      await window.api.labels.update(id, name, color);
      await refreshMetadata();
      bumpDataVersion();
    },
    [refreshMetadata, bumpDataVersion]
  );

  const deleteLabel = useCallback(
    async (id: number) => {
      await window.api.labels.delete(id);
      await refreshMetadata();
      bumpDataVersion();
    },
    [refreshMetadata, bumpDataVersion]
  );

  const updateSession = useCallback(
    async (input: UpdateSessionInput) => {
      const updated = await window.api.sessions.update(input);
      await refreshMetadata();
      bumpDataVersion();
      return updated;
    },
    [refreshMetadata, bumpDataVersion]
  );

  const deleteSession = useCallback(
    async (id: number) => {
      await window.api.sessions.delete(id);
      await refreshMetadata();
      bumpDataVersion();
    },
    [refreshMetadata, bumpDataVersion]
  );

  const updateSettings = useCallback(async (partial: Partial<AppSettings>) => {
    const updated = await window.api.settings.update(partial);
    setSettings(updated);
  }, []);

  const savePreset = useCallback(async (preset: TimerPreset) => {
    const updated = await window.api.timers.savePreset(preset);
    setPresets(updated);
  }, []);

  const deletePreset = useCallback(
    async (id: string) => {
      resetTimer(id);
      const updated = await window.api.timers.deletePreset(id);
      setPresets(updated);
    },
    [resetTimer]
  );

  const value: AppStoreContextValue = {
    activePage,
    setActivePage,
    nowMs,
    toasts,
    pushToast,
    dismissToast,
    projects,
    labels,
    presets,
    settings,
    dataVersion,
    refreshMetadata,
    bumpDataVersion,
    createProject,
    updateProject,
    toggleProjectArchive,
    deleteProject,
    createLabel,
    updateLabel,
    deleteLabel,
    updateSession,
    deleteSession,
    updateSettings,
    savePreset,
    deletePreset,
    work,
    workElapsedMs,
    getWorkActiveSegments,
    isWorkBlockedByTimer,
    selectWorkProject,
    startWork,
    pauseWork,
    resumeWork,
    addWorkTask,
    toggleWorkTask,
    editWorkTask,
    removeWorkTask,
    setWorkSummaryDraft,
    finishWorkSession,
    discardWorkSession,
    openFinishModalSignal,
    triggerOpenFinishModal,
    clearOpenFinishModalSignal,
    pendingRecovery,
    resolveRecoveryContinue,
    resolveRecoveryFinishNow,
    resolveRecoveryDiscard,
    runningTimers,
    getTimerMetrics,
    startTimer,
    pauseTimer,
    resetTimer,
    snoozeTimer,
    completeTimerAndRecord,
    timerAlert,
    handleAlertStartNext,
    handleAlertSnooze,
    handleAlertFinishOnly,
    closeModalOpen,
    cancelCloseModal,
    closeModalFinishAndAnnotate,
    closeModalSaveSnapshotAndExit,
  };

  return <AppStoreContext.Provider value={value}>{children}</AppStoreContext.Provider>;
};

export function useAppStore(): AppStoreContextValue {
  const ctx = useContext(AppStoreContext);
  if (!ctx) throw new Error('useAppStore must be used inside AppStoreProvider');
  return ctx;
}

