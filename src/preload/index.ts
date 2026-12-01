import { contextBridge, ipcRenderer } from 'electron';
import type { DesktopApi } from '../shared/ipc';

const api: DesktopApi = {
  projects: {
    list: (includeArchived = true) => ipcRenderer.invoke('projects:list', includeArchived),
    create: (input) => ipcRenderer.invoke('projects:create', input),
    update: (input) => ipcRenderer.invoke('projects:update', input),
    toggleArchive: (id) => ipcRenderer.invoke('projects:toggleArchive', id),
    delete: (id) => ipcRenderer.invoke('projects:delete', id),
  },
  labels: {
    list: () => ipcRenderer.invoke('labels:list'),
    create: (name, color) => ipcRenderer.invoke('labels:create', name, color),
    update: (id, name, color) => ipcRenderer.invoke('labels:update', id, name, color),
    delete: (id) => ipcRenderer.invoke('labels:delete', id),
  },
  sessions: {
    list: (filter) => ipcRenderer.invoke('sessions:list', filter),
    getById: (id) => ipcRenderer.invoke('sessions:getById', id),
    create: (input) => ipcRenderer.invoke('sessions:create', input),
    update: (input) => ipcRenderer.invoke('sessions:update', input),
    delete: (id) => ipcRenderer.invoke('sessions:delete', id),
    getAnalytics: (filter) => ipcRenderer.invoke('sessions:getAnalytics', filter),
  },
  heartbeat: {
    get: () => ipcRenderer.invoke('heartbeat:get'),
    save: (hb) => ipcRenderer.invoke('heartbeat:save', hb),
    clear: () => ipcRenderer.invoke('heartbeat:clear'),
  },
  timers: {
    listPresets: () => ipcRenderer.invoke('timers:listPresets'),
    savePreset: (preset) => ipcRenderer.invoke('timers:savePreset', preset),
    deletePreset: (id) => ipcRenderer.invoke('timers:deletePreset', id),
  },
  settings: {
    get: () => ipcRenderer.invoke('settings:get'),
    update: (partial) => ipcRenderer.invoke('settings:update', partial),
    getDbPath: () => ipcRenderer.invoke('settings:getDbPath'),
    openDataFolder: () => ipcRenderer.invoke('settings:openDataFolder'),
    backupDatabase: () => ipcRenderer.invoke('settings:backupDatabase'),
    importLegacyFolder: () => ipcRenderer.invoke('settings:importLegacyFolder'),
  },
  reports: {
    exportXlsx: (filter, filterDescription) => ipcRenderer.invoke('reports:exportXlsx', filter, filterDescription),
    exportTxt: (filter, options) => ipcRenderer.invoke('reports:exportTxt', filter, options),
  },
  app: {
    notify: (title, body) => ipcRenderer.invoke('app:notify', title, body),
    onBeforeClose: (callback) => {
      const listener = () => callback();
      ipcRenderer.on('app:before-close', listener);
      return () => ipcRenderer.removeListener('app:before-close', listener);
    },
    confirmCloseResponse: (allow) => ipcRenderer.send('app:confirm-close-response', allow),
  },
  ai: {
    getApiKeyStatus: () => ipcRenderer.invoke('ai:getApiKeyStatus'),
    saveApiKey: (apiKey) => ipcRenderer.invoke('ai:saveApiKey', apiKey),
    clearApiKey: () => ipcRenderer.invoke('ai:clearApiKey'),
    testConnection: (model, thinkingLevel) => ipcRenderer.invoke('ai:testConnection', model, thinkingLevel),
    generateSummary: (req) => ipcRenderer.invoke('ai:generateSummary', req),
    listSavedSummaries: () => ipcRenderer.invoke('ai:listSavedSummaries'),
    deleteSavedSummary: (id) => ipcRenderer.invoke('ai:deleteSavedSummary', id),
    openSummariesFolder: () => ipcRenderer.invoke('ai:openSummariesFolder'),
    exportSummaryTxt: (content, defaultName) => ipcRenderer.invoke('ai:exportSummaryTxt', content, defaultName),
  },
};

contextBridge.exposeInMainWorld('api', api);

