import { app, BrowserWindow, dialog, ipcMain, Notification, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type {
  ActiveSessionHeartbeat,
  AiGenerateRequest,
  AiModelId,
  AiThinkingLevel,
  AppSettings,
  CreateProjectInput,
  CreateSessionInput,
  HistoryFilter,
  TimerPreset,
  UpdateProjectInput,
  UpdateSessionInput,
} from '../shared/types';
import { toLocalIsoString } from '../shared/datetime';
import { TrackerDatabase } from './db/database';
import { migrateLegacyData } from './db/legacyMigrator';
import { exportTxtReport, exportXlsxReport } from './services/reports';
import {
  callGeminiGenerateContent,
  clearApiKey,
  deleteSavedSummary,
  generateAndSaveSummary,
  getApiKeyStatus,
  getStoredApiKey,
  getSummariesDir,
  listSavedSummaries,
  saveApiKey,
} from './services/gemini';

let mainWindow: BrowserWindow | null = null;
let db: TrackerDatabase;
let allowClose = false;

const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

function resolveIconPath(): string | undefined {
  const candidates = [
    path.join(app.getAppPath(), 'build', 'icon.ico'),
    path.join(app.getAppPath(), 'dist', 'renderer', 'icon.ico'),
    path.resolve(process.cwd(), 'build', 'icon.ico'),
    path.join(process.resourcesPath, 'icon.ico'),
  ];
  return candidates.find((p) => fs.existsSync(p));
}

function findLegacyFolder(): string | null {
  const candidates = [
    path.resolve(process.cwd(), 'legacy_python'),
    path.resolve(app.getAppPath(), '..', 'legacy_python'),
    path.resolve(path.dirname(app.getPath('exe')), 'legacy_python'),
    path.resolve(path.dirname(app.getPath('exe')), '..', 'legacy_python'),
  ];
  for (const c of candidates) {
    if (fs.existsSync(path.join(c, 'data')) || fs.existsSync(path.join(c, 'assets'))) {
      return c;
    }
  }
  return null;
}

function registerIpcHandlers(): void {
  // Projects
  ipcMain.handle('projects:list', (_e, includeArchived = true) => db.listProjects(includeArchived));
  ipcMain.handle('projects:create', (_e, input: CreateProjectInput) => db.createProject(input));
  ipcMain.handle('projects:update', (_e, input: UpdateProjectInput) => db.updateProject(input));
  ipcMain.handle('projects:toggleArchive', (_e, id: number) => db.toggleProjectArchive(id));
  ipcMain.handle('projects:delete', (_e, id: number) => db.deleteProject(id));

  // Labels
  ipcMain.handle('labels:list', () => db.listLabels());
  ipcMain.handle('labels:create', (_e, name: string, color?: string) => db.createLabel(name, color));
  ipcMain.handle('labels:update', (_e, id: number, name: string, color: string) => db.updateLabel(id, name, color));
  ipcMain.handle('labels:delete', (_e, id: number) => db.deleteLabel(id));

  // Sessions
  ipcMain.handle('sessions:list', (_e, filter?: HistoryFilter) => db.listSessions(filter));
  ipcMain.handle('sessions:getById', (_e, id: number) => db.getSessionById(id));
  ipcMain.handle('sessions:create', (_e, input: CreateSessionInput) => db.createSession(input));
  ipcMain.handle('sessions:update', (_e, input: UpdateSessionInput) => db.updateSession(input));
  ipcMain.handle('sessions:delete', (_e, id: number) => db.deleteSession(id));
  ipcMain.handle('sessions:getAnalytics', (_e, filter: HistoryFilter) => db.getAnalytics(filter));

  // Heartbeat
  ipcMain.handle('heartbeat:get', () => db.getHeartbeat());
  ipcMain.handle('heartbeat:save', (_e, hb: Omit<ActiveSessionHeartbeat, 'id'>) => db.saveHeartbeat(hb));
  ipcMain.handle('heartbeat:clear', () => db.clearHeartbeat());

  // Timer Presets
  ipcMain.handle('timers:listPresets', () => db.listTimerPresets());
  ipcMain.handle('timers:savePreset', (_e, preset: TimerPreset) => db.saveTimerPreset(preset));
  ipcMain.handle('timers:deletePreset', (_e, id: string) => db.deleteTimerPreset(id));

  // Settings & Data
  ipcMain.handle('settings:get', () => db.getSettings());
  ipcMain.handle('settings:update', (_e, partial: Partial<AppSettings>) => db.updateSettings(partial));
  ipcMain.handle('settings:getDbPath', () => db.getPath());
  ipcMain.handle('settings:openDataFolder', async () => {
    await shell.openPath(path.dirname(db.getPath()));
  });
  ipcMain.handle('settings:backupDatabase', async () => {
    if (!mainWindow) return { saved: false };
    db.persist();
    const stamp = toLocalIsoString().slice(0, 10);
    const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
      title: 'Salvar Backup do Banco de Dados',
      defaultPath: `my_tracker_backup_${stamp}.db`,
      filters: [{ name: 'SQLite Database', extensions: ['db'] }],
    });
    if (canceled || !filePath) return { saved: false };
    fs.copyFileSync(db.getPath(), filePath);
    return { saved: true, path: filePath };
  });
  ipcMain.handle('settings:importLegacyFolder', async () => {
    if (!mainWindow) return { canceled: true };
    const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
      title: 'Selecione a pasta com dados legados (contendo data/ e assets/)',
      properties: ['openDirectory'],
    });
    if (canceled || filePaths.length === 0) return { canceled: true };
    const result = migrateLegacyData(db, filePaths[0]);
    db.updateSettings({ legacyMigrated: true });
    return { canceled: false, result };
  });

  // Reports
  ipcMain.handle('reports:exportXlsx', async (_e, filter: HistoryFilter, filterDescription: string) => {
    if (!mainWindow) return { saved: false };
    const sessions = db.listSessions(filter);
    const stamp = toLocalIsoString().slice(0, 10);
    const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
      title: 'Salvar Relatório Excel (.xlsx)',
      defaultPath: `relatorio_horas_${stamp}.xlsx`,
      filters: [{ name: 'Planilha Excel', extensions: ['xlsx'] }],
    });
    if (canceled || !filePath) return { saved: false };
    await exportXlsxReport(filePath, sessions, filterDescription);
    return { saved: true, path: filePath, count: sessions.length };
  });

  ipcMain.handle(
    'reports:exportTxt',
    async (_e, filter: HistoryFilter, options: { periodLabel: string; includeSummaries: boolean }) => {
      if (!mainWindow) return { saved: false };
      const sessions = db.listSessions(filter);
      const stamp = toLocalIsoString().slice(0, 10);
      const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
        title: 'Salvar Relatório em Texto (.txt)',
        defaultPath: `resumo_horas_${stamp}.txt`,
        filters: [{ name: 'Arquivo de Texto', extensions: ['txt'] }],
      });
      if (canceled || !filePath) return { saved: false };
      exportTxtReport(filePath, sessions, options);
      return { saved: true, path: filePath, count: sessions.length };
    }
  );

  // App & Notifications & Safe Close
  ipcMain.handle('app:notify', (_e, title: string, body: string) => {
    if (Notification.isSupported()) {
      const notif = new Notification({
        title,
        body,
        icon: resolveIconPath(),
      });
      notif.on('click', () => {
        if (mainWindow) {
          if (mainWindow.isMinimized()) mainWindow.restore();
          mainWindow.focus();
        }
      });
      notif.show();
    }
  });

  ipcMain.on('app:confirm-close-response', (_e, allow: boolean) => {
    if (allow && mainWindow) {
      allowClose = true;
      mainWindow.close();
    }
  });

  // AI / Google AI Studio (Gemini)
  ipcMain.handle('ai:getApiKeyStatus', () => getApiKeyStatus(app.getPath('userData')));
  ipcMain.handle('ai:saveApiKey', (_e, apiKey: string) => saveApiKey(app.getPath('userData'), apiKey));
  ipcMain.handle('ai:clearApiKey', () => clearApiKey(app.getPath('userData')));

  ipcMain.handle(
    'ai:testConnection',
    async (_e, model: AiModelId = 'gemini-4-hydrogen', thinkingLevel: AiThinkingLevel = 'low') => {
      const { key } = getStoredApiKey(app.getPath('userData'));
      if (!key) {
        return {
          ok: false,
          error: 'Configure a chave de API do Google AI Studio na página de Configurações.',
        };
      }
      try {
        const res = await callGeminiGenerateContent({
          apiKey: key,
          model,
          thinkingLevel,
          promptText: 'Responda apenas "oi" em uma linha para confirmar conexão.',
        });
        return {
          ok: true,
          reply: res.text,
          usage: res.usage,
          estimatedCostUsd: res.estimatedCostUsd,
        };
      } catch (err) {
        return {
          ok: false,
          error: (err as Error).message,
        };
      }
    }
  );

  ipcMain.handle('ai:generateSummary', (_e, req: AiGenerateRequest) =>
    generateAndSaveSummary(app.getPath('userData'), req)
  );

  ipcMain.handle('ai:listSavedSummaries', () => listSavedSummaries(app.getPath('userData')));
  ipcMain.handle('ai:deleteSavedSummary', (_e, id: string) => deleteSavedSummary(app.getPath('userData'), id));
  ipcMain.handle('ai:openSummariesFolder', async () => {
    const dir = getSummariesDir(app.getPath('userData'));
    fs.mkdirSync(dir, { recursive: true });
    await shell.openPath(dir);
  });
  ipcMain.handle('ai:exportSummaryTxt', async (_e, content: string, defaultName?: string) => {
    if (!mainWindow) return { saved: false };
    const stamp = toLocalIsoString().slice(0, 10);
    const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
      title: 'Exportar Resumo com IA',
      defaultPath: defaultName || `resumo_ia_${stamp}.md`,
      filters: [
        { name: 'Markdown', extensions: ['md'] },
        { name: 'Texto', extensions: ['txt'] },
      ],
    });
    if (canceled || !filePath) return { saved: false };
    fs.writeFileSync(filePath, content, 'utf-8');
    return { saved: true, path: filePath };
  });
}

function createWindow(): void {
  const iconPath = resolveIconPath();
  mainWindow = new BrowserWindow({
    width: 1380,
    height: 860,
    minWidth: 1024,
    minHeight: 680,
    title: 'Gestão Home Office',
    icon: iconPath,
    autoHideMenuBar: true,
    backgroundColor: '#09090b',
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'index.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow.on('close', (event) => {
    if (!allowClose && mainWindow) {
      event.preventDefault();
      mainWindow.webContents.send('app:before-close');
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  const isDev = !app.isPackaged && Boolean(process.env.VITE_DEV_SERVER_URL || process.argv.includes('--dev'));
  if (isDev || !fs.existsSync(path.join(__dirname, '..', 'renderer', 'index.html'))) {
    const devUrl = process.env.VITE_DEV_SERVER_URL || 'http://localhost:5173';
    void mainWindow.loadURL(devUrl);
  } else {
    void mainWindow.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  }
}

app.whenReady().then(async () => {
  if (process.platform === 'win32') {
    app.setAppUserModelId('com.mytracker.gestaohomeoffice');
  }

  const dbPath = path.join(app.getPath('userData'), 'my_tracker.db');
  db = await TrackerDatabase.open(dbPath);

  const settings = db.getSettings();
  if (!settings.legacyMigrated) {
    const legacyFolder = findLegacyFolder();
    if (legacyFolder) {
      const summary = migrateLegacyData(db, legacyFolder);
      console.log('Legacy migration completed:', summary);
      db.updateSettings({ legacyMigrated: true });
    }
  }

  registerIpcHandlers();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      allowClose = false;
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (db) {
    db.close();
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

